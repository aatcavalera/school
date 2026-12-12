from dataclasses import dataclass

from fastapi import Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import get_db
from app.models import User
from app.models_multitenant import School, UserDiknasScope, UserSchoolAccess
from app.security import get_current_username


# "cluster" = melihat semua sekolah terdaftar di skul.id (hanya baca).
GLOBAL_ROLES = {"admin", "super_admin", "cluster"}
SUPER_ROLES = {"admin", "super_admin"}
# Peran per sekolah (user_school_access.role), dari terendah ke tertinggi:
#   viewer       - lihat dashboard & ekspor
#   operator     - + sinkron manual, koreksi data (gender)
#   school_admin - + atur jam sekolah, kelola user viewer/operator sekolahnya
SCHOOL_ROLE_LEVEL = {"viewer": 1, "operator": 2, "school_admin": 3}
SCHOOL_ROLES = set(SCHOOL_ROLE_LEVEL)


@dataclass(frozen=True)
class CurrentUser:
    id: int
    username: str
    role: str


async def get_current_user(
    username: str = Depends(get_current_username), db: AsyncSession = Depends(get_db)
) -> CurrentUser:
    user = (await db.execute(select(User).where(User.username == username))).scalar_one_or_none()
    if not user:
        raise HTTPException(status_code=401, detail="User tidak ditemukan")
    return CurrentUser(id=user.id, username=user.username, role=user.role)


async def accessible_school_ids(db: AsyncSession, user: CurrentUser) -> list[str]:
    if user.role in GLOBAL_ROLES:
        return list((await db.execute(select(School.id).where(School.is_active.is_(True)))).scalars())
    if user.role == "diknas":
        categories = list((await db.execute(select(UserDiknasScope.category).where(
            UserDiknasScope.user_id == user.id
        ))).scalars())
        if not categories:
            return []
        return list((await db.execute(select(School.id).where(
            School.is_active.is_(True), School.category.in_(categories)
        ))).scalars())
    return list((await db.execute(select(UserSchoolAccess.school_id).where(
        UserSchoolAccess.user_id == user.id
    ))).scalars())


async def require_school_access(db: AsyncSession, user: CurrentUser, school_id: str) -> None:
    if school_id not in await accessible_school_ids(db, user):
        raise HTTPException(status_code=403, detail="Tidak memiliki akses ke sekolah ini")


async def resolve_school_id(db: AsyncSession, user: CurrentUser, requested: str | None) -> str:
    allowed = await accessible_school_ids(db, user)
    if requested:
        if requested not in allowed:
            raise HTTPException(status_code=403, detail="Tidak memiliki akses ke sekolah ini")
        return requested
    if not allowed:
        raise HTTPException(status_code=403, detail="User belum memiliki akses sekolah")
    return allowed[0]


async def school_role(db: AsyncSession, user: CurrentUser, school_id: str) -> str | None:
    """Peran efektif user di satu sekolah; None bila tidak punya akses."""
    if user.role in SUPER_ROLES:
        return "school_admin"
    if school_id not in await accessible_school_ids(db, user):
        return None
    if user.role in {"cluster", "diknas"}:
        return "viewer"
    return (await db.execute(select(UserSchoolAccess.role).where(
        UserSchoolAccess.user_id == user.id, UserSchoolAccess.school_id == school_id
    ))).scalar_one_or_none() or "viewer"


async def school_roles(db: AsyncSession, user: CurrentUser) -> dict[str, str]:
    allowed = await accessible_school_ids(db, user)
    if user.role in SUPER_ROLES:
        return {school_id: "school_admin" for school_id in allowed}
    if user.role in {"cluster", "diknas"}:
        return {school_id: "viewer" for school_id in allowed}
    rows = dict((await db.execute(select(UserSchoolAccess.school_id, UserSchoolAccess.role).where(
        UserSchoolAccess.user_id == user.id
    ))).all())
    return {school_id: rows.get(school_id) or "viewer" for school_id in allowed}


async def require_school_role(db: AsyncSession, user: CurrentUser, school_id: str, minimum: str) -> None:
    role = await school_role(db, user, school_id)
    if role is None:
        raise HTTPException(status_code=403, detail="Tidak memiliki akses ke sekolah ini")
    if SCHOOL_ROLE_LEVEL.get(role, 0) < SCHOOL_ROLE_LEVEL[minimum]:
        label = {"operator": "Operator", "school_admin": "Admin Sekolah"}[minimum]
        raise HTTPException(status_code=403, detail=f"Aksi ini memerlukan peran {label} atau lebih tinggi")


def require_super_admin(user: CurrentUser = Depends(get_current_user)) -> CurrentUser:
    if user.role not in SUPER_ROLES:
        raise HTTPException(status_code=403, detail="Akses administrator diperlukan")
    return user
