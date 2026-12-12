"""Add synced_teacher_attendances and align per-school roles.

- synced_teacher_attendances: presensi harian guru dari School ID.
- user_school_access.role menjadi sumber hak akses per sekolah
  (school_admin / operator / viewer). Baris lama dibuat default "viewer"
  oleh UI walaupun user dibuat sebagai admin sekolah, jadi diselaraskan
  dengan users.role untuk user yang memang berperan per sekolah.

Revision ID: 0009_teacher_att_roles
Revises: 0008_schedules
"""

from alembic import op
from app.db import Base
from app import models, models_multitenant  # noqa: F401

revision = "0009_teacher_att_roles"
down_revision = "0008_schedules"
branch_labels = None
depends_on = None


def upgrade() -> None:
    Base.metadata.create_all(bind=op.get_bind(), checkfirst=True)
    op.execute(
        """
        UPDATE user_school_access a SET role = u.role
        FROM users u
        WHERE a.user_id = u.id AND u.role IN ('school_admin', 'operator', 'viewer') AND a.role <> u.role
        """
    )


def downgrade() -> None:
    op.drop_table("synced_teacher_attendances")
