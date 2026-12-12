import asyncio
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.access import SCHOOL_ROLES, SUPER_ROLES, CurrentUser, get_current_user, school_roles
from app.db import get_db
from app.models import User
from app.credential_cipher import CredentialCipher
from app.integrations.school_id.client import SchoolIdClient
from app.job_queue import enqueue
from app.models_multitenant import SCHOOL_CATEGORIES, AuditLog, School, SchoolConnection, SyncRun, UserDiknasScope, UserSchoolAccess
from app.security import hash_password

router = APIRouter(prefix="/api/admin/users", tags=["admin"])
# school_admin/operator/viewer: akses ke sekolah tertentu (UserSchoolAccess, dengan peran per sekolah).
# diknas: akses baca ke semua sekolah aktif dalam kategori yang di-assign (UserDiknasScope).
# cluster: akses baca ke semua sekolah aktif terdaftar di skul.id, tanpa batas kategori.
ALLOWED_ROLES = {"super_admin", "cluster", "diknas"} | SCHOOL_ROLES
# Peran yang boleh diberikan Admin Sekolah kepada user di sekolahnya.
DELEGABLE_ROLES = {"viewer", "operator"}


class UserCreate(BaseModel):
    username: str = Field(min_length=3, max_length=64)
    password: str = Field(min_length=10, max_length=128)
    role: str = "viewer"
    school_ids: list[str] = []


class AccessGrant(BaseModel):
    school_id: str
    role: str = "viewer"


class PasswordReset(BaseModel):
    password: str = Field(min_length=10, max_length=128)


class DiknasScopeSet(BaseModel):
    categories: list[str]


class Manager:
    """Siapa yang memanggil endpoint kelola user, dan sekolah mana yang ia kelola."""

    def __init__(self, user: CurrentUser, admin_school_ids: set[str]):
        self.user = user
        self.is_super = user.role in SUPER_ROLES
        self.school_ids = admin_school_ids

    def check_role(self, role: str) -> None:
        allowed = ALLOWED_ROLES if self.is_super else DELEGABLE_ROLES
        if role not in allowed:
            raise HTTPException(status_code=403 if role in ALLOWED_ROLES else 400, detail="Role tidak valid atau tidak boleh Anda berikan")

    def check_school(self, school_id: str) -> None:
        if not self.is_super and school_id not in self.school_ids:
            raise HTTPException(status_code=403, detail="Anda bukan Admin Sekolah untuk sekolah ini")


async def require_manager(user: CurrentUser = Depends(get_current_user), db: AsyncSession = Depends(get_db)) -> Manager:
    if user.role in SUPER_ROLES:
        return Manager(user, set())
    admin_schools = {school_id for school_id, role in (await school_roles(db, user)).items() if role == "school_admin"}
    if not admin_schools:
        raise HTTPException(status_code=403, detail="Akses administrator diperlukan")
    return Manager(user, admin_schools)


def require_admin(user: CurrentUser = Depends(get_current_user)) -> CurrentUser:
    if user.role not in SUPER_ROLES:
        raise HTTPException(status_code=403, detail="Akses administrator diperlukan")
    return user


async def _grants(db: AsyncSession, user_id: int) -> dict[str, str]:
    return dict((await db.execute(select(UserSchoolAccess.school_id, UserSchoolAccess.role).where(
        UserSchoolAccess.user_id == user_id
    ))).all())


async def _manageable_target(db: AsyncSession, manager: Manager, user_id: int) -> User:
    target = await db.get(User, user_id)
    if target is None:
        raise HTTPException(status_code=404, detail="User tidak ditemukan")
    if manager.is_super:
        return target
    grants = await _grants(db, user_id)
    if (
        target.id == manager.user.id
        or target.role not in DELEGABLE_ROLES
        or not grants
        or not set(grants) <= manager.school_ids
        or any(role not in DELEGABLE_ROLES for role in grants.values())
    ):
        raise HTTPException(status_code=403, detail="User ini tidak dapat Anda kelola")
    return target


@router.get("")
async def list_users(manager: Manager = Depends(require_manager), db: AsyncSession = Depends(get_db)):
    users = (await db.execute(select(User).order_by(User.username))).scalars().all()
    access_rows = (await db.execute(select(UserSchoolAccess))).scalars().all()
    access_by_user: dict[int, list[dict]] = {}
    for row in access_rows:
        access_by_user.setdefault(row.user_id, []).append({"school_id": row.school_id, "role": row.role})
    diknas_rows = (await db.execute(select(UserDiknasScope))).scalars().all()
    diknas_by_user: dict[int, list[str]] = {}
    for row in diknas_rows:
        diknas_by_user.setdefault(row.user_id, []).append(row.category)
    result = []
    for user in users:
        grants = access_by_user.get(user.id, [])
        if not manager.is_super:
            # Admin Sekolah hanya melihat user viewer/operator yang seluruh aksesnya di sekolahnya.
            if (
                user.id == manager.user.id or user.role not in DELEGABLE_ROLES or not grants
                or not {g["school_id"] for g in grants} <= manager.school_ids
                or any(g["role"] not in DELEGABLE_ROLES for g in grants)
            ):
                continue
        result.append({
            "id": user.id, "username": user.username, "role": user.role,
            "schools": grants, "diknas_categories": diknas_by_user.get(user.id, []),
            "is_self": user.id == manager.user.id,
        })
    return result


@router.post("")
async def create_user(payload: UserCreate, manager: Manager = Depends(require_manager), db: AsyncSession = Depends(get_db)):
    manager.check_role(payload.role)
    school_ids = list(dict.fromkeys(payload.school_ids))
    if payload.role in SCHOOL_ROLES:
        if not school_ids:
            raise HTTPException(status_code=400, detail="Pilih minimal satu sekolah untuk user ini")
        for school_id in school_ids:
            manager.check_school(school_id)
            if await db.get(School, school_id) is None:
                raise HTTPException(status_code=404, detail="Sekolah tidak ditemukan")
    elif school_ids:
        raise HTTPException(status_code=400, detail="Role ini tidak memakai pilihan sekolah")
    if (await db.execute(select(User.id).where(User.username == payload.username))).scalar_one_or_none():
        raise HTTPException(status_code=409, detail="Username sudah digunakan")
    user = User(username=payload.username, password_hash=hash_password(payload.password), role=payload.role)
    db.add(user); await db.flush()
    for school_id in school_ids:
        db.add(UserSchoolAccess(user_id=user.id, school_id=school_id, role=payload.role))
    db.add(AuditLog(
        user_id=manager.user.id, action="user.create",
        details={"target_user_id": user.id, "role": payload.role, "school_ids": school_ids},
    ))
    await db.commit()
    return {"id": user.id, "username": user.username, "role": user.role}


@router.put("/{user_id}/schools")
async def grant_school(
    user_id: int, payload: AccessGrant, manager: Manager = Depends(require_manager), db: AsyncSession = Depends(get_db)
):
    if payload.role not in SCHOOL_ROLES:
        raise HTTPException(status_code=400, detail="Role sekolah tidak valid")
    manager.check_role(payload.role)
    manager.check_school(payload.school_id)
    target = await _manageable_target(db, manager, user_id)
    if target.role not in SCHOOL_ROLES:
        raise HTTPException(status_code=400, detail="Akses per sekolah hanya untuk Admin Sekolah, Operator, atau Viewer")
    if await db.get(School, payload.school_id) is None:
        raise HTTPException(status_code=404, detail="Sekolah tidak ditemukan")
    stmt = pg_insert(UserSchoolAccess).values(user_id=user_id, school_id=payload.school_id, role=payload.role)
    stmt = stmt.on_conflict_do_update(constraint="uq_user_school_access", set_={"role": payload.role})
    await db.execute(stmt)
    db.add(AuditLog(user_id=manager.user.id, school_id=payload.school_id, action="user.school.grant", details={"target_user_id": user_id, "role": payload.role}))
    await db.commit()
    return {"ok": True}


@router.delete("/{user_id}/schools/{school_id}")
async def revoke_school(
    user_id: int, school_id: str, manager: Manager = Depends(require_manager), db: AsyncSession = Depends(get_db)
):
    manager.check_school(school_id)
    await _manageable_target(db, manager, user_id)
    if not manager.is_super and len(await _grants(db, user_id)) <= 1:
        raise HTTPException(status_code=400, detail="Akses sekolah terakhir tidak bisa dicabut; hapus user bila tidak dipakai lagi")
    await db.execute(UserSchoolAccess.__table__.delete().where(
        UserSchoolAccess.user_id == user_id, UserSchoolAccess.school_id == school_id
    ))
    db.add(AuditLog(user_id=manager.user.id, school_id=school_id, action="user.school.revoke", details={"target_user_id": user_id}))
    await db.commit()
    return {"ok": True}


@router.put("/{user_id}/password")
async def reset_password(
    user_id: int, payload: PasswordReset, manager: Manager = Depends(require_manager), db: AsyncSession = Depends(get_db)
):
    target = await _manageable_target(db, manager, user_id)
    target.password_hash = hash_password(payload.password)
    db.add(AuditLog(user_id=manager.user.id, action="user.password.reset", details={"target_user_id": user_id}))
    await db.commit()
    return {"ok": True}


@router.delete("/{user_id}")
async def delete_user(user_id: int, manager: Manager = Depends(require_manager), db: AsyncSession = Depends(get_db)):
    if user_id == manager.user.id:
        raise HTTPException(status_code=400, detail="Tidak bisa menghapus akun sendiri")
    target = await _manageable_target(db, manager, user_id)
    if target.role in SUPER_ROLES:
        remaining = (await db.execute(select(User.id).where(User.role.in_(SUPER_ROLES), User.id != user_id))).scalars().all()
        if not remaining:
            raise HTTPException(status_code=400, detail="Administrator terakhir tidak bisa dihapus")
    username = target.username
    await db.delete(target)
    db.add(AuditLog(user_id=manager.user.id, action="user.delete", details={"target_user_id": user_id, "username": username}))
    await db.commit()
    return {"ok": True}


@router.put("/{user_id}/diknas-scope")
async def set_diknas_scope(
    user_id: int, payload: DiknasScopeSet, admin: CurrentUser = Depends(require_admin), db: AsyncSession = Depends(get_db)
):
    """Replace the full set of categories a diknas user oversees."""
    target = await db.get(User, user_id)
    if target is None:
        raise HTTPException(status_code=404, detail="User tidak ditemukan")
    invalid = [c for c in payload.categories if c not in SCHOOL_CATEGORIES]
    if invalid:
        raise HTTPException(status_code=400, detail=f"Kategori tidak valid: {', '.join(invalid)}")
    await db.execute(UserDiknasScope.__table__.delete().where(UserDiknasScope.user_id == user_id))
    for category in set(payload.categories):
        db.add(UserDiknasScope(user_id=user_id, category=category))
    db.add(AuditLog(
        user_id=admin.id, action="user.diknas_scope.set",
        details={"target_user_id": user_id, "categories": payload.categories},
    ))
    await db.commit()
    return {"ok": True, "categories": sorted(set(payload.categories))}


@router.get("/schools")
async def list_schools_for_admin(manager: Manager = Depends(require_manager), db: AsyncSession = Depends(get_db)):
    stmt = select(School).order_by(School.name)
    if not manager.is_super:
        stmt = stmt.where(School.id.in_(manager.school_ids))
    schools = (await db.execute(stmt)).scalars().all()
    ids = [s.id for s in schools]
    connections = {c.school_id: c for c in (await db.execute(select(SchoolConnection).where(SchoolConnection.school_id.in_(ids)))).scalars()}
    last_success = dict((await db.execute(select(SyncRun.school_id, func.max(SyncRun.finished_at)).where(
        SyncRun.school_id.in_(ids), SyncRun.status == "success"
    ).group_by(SyncRun.school_id))).all())
    cipher = CredentialCipher() if manager.is_super else None
    result = []
    for s in schools:
        conn = connections.get(s.id)
        row = {
            "id": s.id, "code": s.code, "name": s.name, "category": s.category, "is_active": s.is_active,
            "school_start_time": s.school_start_time, "late_cutoff_time": s.late_cutoff_time,
            "last_sync_at": last_success[s.id].isoformat() if last_success.get(s.id) else None,
        }
        if manager.is_super:
            row["connection"] = None if conn is None else {
                "enabled": conn.enabled, "last_error": conn.last_error,
                "last_verified_at": conn.last_verified_at.isoformat() if conn.last_verified_at else None,
                # Username boleh tampil untuk Super Admin; password tidak pernah dikirim.
                "username": _safe_decrypt(cipher, conn.username_ciphertext),
            }
        result.append(row)
    return result


DEFAULT_SCHOOL_ID_URL = "https://dashboard.skul.id/school/login/"
INITIAL_SYNC_DOMAINS = ("school_years", "classes", "subjects", "teachers", "students")


def _safe_decrypt(cipher: CredentialCipher | None, value: str) -> str | None:
    try:
        return cipher.decrypt(value) if cipher else None
    except Exception:
        return None


async def _verify_school_id_login(base_url: str, username: str, password: str) -> str:
    """Login ke School ID dan kembalikan nama sekolah; HTTPException 400 bila gagal."""
    def run() -> str:
        with SchoolIdClient(base_url, username, password) as client:
            client.login()
            return client.school_name()
    try:
        return (await asyncio.wait_for(asyncio.to_thread(run), timeout=90)).strip()
    except asyncio.TimeoutError:
        raise HTTPException(status_code=504, detail="School ID tidak merespons, coba lagi beberapa saat")
    except Exception:
        raise HTTPException(status_code=400, detail="Login ke School ID gagal - periksa username dan password akun sekolah")


async def _find_school_by_username(db: AsyncSession, username: str, exclude_school_id: str | None = None) -> School | None:
    cipher = CredentialCipher()
    for conn in (await db.execute(select(SchoolConnection))).scalars():
        if conn.school_id != exclude_school_id and (_safe_decrypt(cipher, conn.username_ciphertext) or "").lower() == username.lower():
            return await db.get(School, conn.school_id)
    return None


async def _next_school_code(db: AsyncSession) -> str:
    existing = set((await db.execute(select(School.code))).scalars())
    n = len(existing) + 1
    while f"school-{n:03d}" in existing:
        n += 1
    return f"school-{n:03d}"


class SchoolCreate(BaseModel):
    username: str = Field(min_length=1, max_length=255)
    password: str = Field(min_length=1, max_length=255)
    category: str | None = None
    base_url: str = DEFAULT_SCHOOL_ID_URL


class SchoolCredentialUpdate(BaseModel):
    username: str = Field(min_length=1, max_length=255)
    password: str = Field(min_length=1, max_length=255)


class SchoolActiveUpdate(BaseModel):
    is_active: bool


@router.post("/schools")
async def create_school(payload: SchoolCreate, admin: CurrentUser = Depends(require_admin), db: AsyncSession = Depends(get_db)):
    """Daftarkan sekolah baru dari akun School ID-nya, lalu mulai sinkronisasi awal."""
    if payload.category and payload.category not in SCHOOL_CATEGORIES:
        raise HTTPException(status_code=400, detail=f"Kategori harus salah satu dari: {', '.join(SCHOOL_CATEGORIES)}")
    if not payload.base_url.startswith("https://"):
        raise HTTPException(status_code=400, detail="URL School ID harus diawali https://")
    username = payload.username.strip()
    if existing := await _find_school_by_username(db, username):
        raise HTTPException(status_code=409, detail=f"Akun School ID ini sudah terdaftar untuk {existing.name}")
    name = await _verify_school_id_login(payload.base_url, username, payload.password)
    if (await db.execute(select(School.id).where(func.lower(School.name) == name.lower()))).first():
        raise HTTPException(status_code=409, detail=f"Sekolah \"{name}\" sudah terdaftar")

    cipher = CredentialCipher()
    school = School(code=await _next_school_code(db), name=name, category=payload.category, is_active=True)
    db.add(school)
    await db.flush()
    db.add(SchoolConnection(
        school_id=school.id, base_url=payload.base_url,
        username_ciphertext=cipher.encrypt(username), password_ciphertext=cipher.encrypt(payload.password),
        enabled=True, last_verified_at=datetime.now(timezone.utc),
    ))
    db.add(AuditLog(user_id=admin.id, school_id=school.id, action="school.create", details={"code": school.code, "name": name}))
    await db.commit()
    for priority, domain in enumerate(INITIAL_SYNC_DOMAINS, start=1):
        await enqueue(school.id, domain, priority=priority)
    return {"id": school.id, "code": school.code, "name": name}


@router.put("/schools/{school_id}/connection")
async def update_school_connection(
    school_id: str, payload: SchoolCredentialUpdate, admin: CurrentUser = Depends(require_admin), db: AsyncSession = Depends(get_db)
):
    """Ganti akun School ID sekolah (mis. password diganti di School ID)."""
    school = await db.get(School, school_id)
    if school is None:
        raise HTTPException(status_code=404, detail="Sekolah tidak ditemukan")
    username = payload.username.strip()
    if existing := await _find_school_by_username(db, username, exclude_school_id=school_id):
        raise HTTPException(status_code=409, detail=f"Akun School ID ini sudah terdaftar untuk {existing.name}")
    conn = await db.get(SchoolConnection, school_id)
    base_url = conn.base_url if conn else DEFAULT_SCHOOL_ID_URL
    name = await _verify_school_id_login(base_url, username, payload.password)
    if name.lower() != school.name.lower():
        raise HTTPException(status_code=400, detail=f"Akun ini milik \"{name}\", bukan {school.name}")
    cipher = CredentialCipher()
    if conn is None:
        conn = SchoolConnection(school_id=school_id, base_url=base_url, username_ciphertext="", password_ciphertext="")
        db.add(conn)
    conn.username_ciphertext = cipher.encrypt(username)
    conn.password_ciphertext = cipher.encrypt(payload.password)
    conn.enabled = True
    conn.last_error = None
    conn.last_verified_at = datetime.now(timezone.utc)
    db.add(AuditLog(user_id=admin.id, school_id=school_id, action="school.connection.update", details={}))
    await db.commit()
    await enqueue(school_id, "school_years", priority=1)
    return {"ok": True}


@router.put("/schools/{school_id}/active")
async def set_school_active(
    school_id: str, payload: SchoolActiveUpdate, admin: CurrentUser = Depends(require_admin), db: AsyncSession = Depends(get_db)
):
    """Nonaktifkan = berhenti sinkron & disembunyikan dari dashboard; data tidak dihapus."""
    school = await db.get(School, school_id)
    if school is None:
        raise HTTPException(status_code=404, detail="Sekolah tidak ditemukan")
    school.is_active = payload.is_active
    db.add(AuditLog(user_id=admin.id, school_id=school_id, action="school.active.set", details={"is_active": payload.is_active}))
    await db.commit()
    return {"ok": True}


class SchoolCategoryUpdate(BaseModel):
    category: str


@router.put("/schools/{school_id}/category")
async def set_school_category(
    school_id: str, payload: SchoolCategoryUpdate, admin: CurrentUser = Depends(require_admin), db: AsyncSession = Depends(get_db)
):
    if payload.category not in SCHOOL_CATEGORIES:
        raise HTTPException(status_code=400, detail=f"Kategori harus salah satu dari: {', '.join(SCHOOL_CATEGORIES)}")
    school = await db.get(School, school_id)
    if school is None:
        raise HTTPException(status_code=404, detail="Sekolah tidak ditemukan")
    school.category = payload.category
    db.add(AuditLog(user_id=admin.id, school_id=school_id, action="school.category.set", details={"category": payload.category}))
    await db.commit()
    return {"ok": True}
