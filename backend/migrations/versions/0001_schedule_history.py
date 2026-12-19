"""Create generation job and timetable version tables."""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "0001_schedule_history"
down_revision = None
branch_labels = None
depends_on = None

json_type = sa.JSON().with_variant(postgresql.JSONB(), "postgresql")


def upgrade():
    op.create_table(
        "generation_jobs",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("status", sa.String(24), nullable=False, index=True),
        sa.Column("stage", sa.String(80), nullable=False),
        sa.Column("progress", sa.Integer(), nullable=False),
        sa.Column("request_payload", json_type, nullable=False),
        sa.Column("result_payload", json_type),
        sa.Column("error", sa.Text()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("completed_at", sa.DateTime(timezone=True)),
    )
    op.create_index("ix_generation_jobs_created_at", "generation_jobs", ["created_at"])
    op.create_table(
        "timetable_versions",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("cycle_name", sa.String(180), nullable=False),
        sa.Column("status", sa.String(24), nullable=False, index=True),
        sa.Column("exams", json_type, nullable=False),
        sa.Column("validation", json_type, nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("approved_at", sa.DateTime(timezone=True)),
    )
    op.create_index("ix_timetable_versions_status_created", "timetable_versions", ["status", "created_at"])


def downgrade():
    op.drop_index("ix_timetable_versions_status_created", table_name="timetable_versions")
    op.drop_table("timetable_versions")
    op.drop_index("ix_generation_jobs_created_at", table_name="generation_jobs")
    op.drop_table("generation_jobs")
