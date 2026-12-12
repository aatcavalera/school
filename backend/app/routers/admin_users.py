from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.access import SCHOOL_ROLES, SUPER_ROLES, CurrentUser, get_current_user, school_roles
from app.db import get_db
from app.models import User
from app.models_multitenant import SCHOOL_CATEGORIES, AuditLog, School, UserDiknasScope, UserSchoolAccess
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
    return [{
        "id": s.id, "code": s.code, "name": s.name, "category": s.category, "is_active": s.is_active,
        "school_start_time": s.school_start_time, "late_cutoff_time": s.late_cutoff_time,
    } for s in schools]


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
