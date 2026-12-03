"""aion system of record

Aion (Anika workplace) is this system: the API's Postgres is the record and the staff
workspace reads it through the staff API. External Aion delivery is removed.

- drop webhook_events, applications.aion_*, sections.sync_* / aion_revision
- outbox (delivery to Aion) → jobs (internal job queue)
- credit queue: applications.stage / stage_changed_at / assignee / assigned_at
- application_notes (internal staff notes); parties.sections_sealed
- data: status 'submitting' → 'submitted'; submitted applications enter stage 'new'

Revision ID: 0003
Revises: 0002
Create Date: 2026-10-05 12:00:00

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0003"
down_revision: str | Sequence[str] | None = "0002"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # ── applications: credit queue ──────────────────────────────────────────
    op.add_column("applications", sa.Column("stage", sa.String(length=16), nullable=True))
    op.add_column("applications", sa.Column("stage_changed_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("applications", sa.Column("assignee", sa.String(length=128), nullable=True))
    op.add_column("applications", sa.Column("assigned_at", sa.DateTime(timezone=True), nullable=True))
    op.create_index(op.f("ix_applications_stage"), "applications", ["stage"], unique=False)
    op.execute("UPDATE applications SET status = 'submitted' WHERE status = 'submitting'")
    op.execute("UPDATE applications SET stage = 'new', stage_changed_at = coalesce(submitted_at, updated_at) WHERE status = 'submitted'")
    op.execute(
        "UPDATE applications SET stage = 'withdrawn', stage_changed_at = updated_at WHERE status = 'withdrawn' AND submitted_at IS NOT NULL"
    )
    op.execute("UPDATE applications SET assignee = aion_assignee, assigned_at = updated_at WHERE aion_assignee IS NOT NULL")
    op.drop_index(op.f("ix_applications_aion_id"), table_name="applications")
    op.drop_column("applications", "aion_assignee")
    op.drop_column("applications", "aion_status")
    op.drop_column("applications", "aion_workspace_url")
    op.drop_column("applications", "aion_id")

    # ── sections: no external sync state ────────────────────────────────────
    op.drop_column("sections", "aion_revision")
    op.drop_column("sections", "sync_error")
    op.drop_column("sections", "synced_at")
    op.drop_column("sections", "synced_version")
    op.drop_column("sections", "sync_status")

    # ── parties: their own sections, kept as the record ─────────────────────
    op.add_column("parties", sa.Column("sections_sealed", sa.Text(), nullable=True))

    # ── webhooks from Aion: gone ────────────────────────────────────────────
    op.drop_table("webhook_events")

    # ── outbox → jobs (pre-production: undelivered Aion items are dropped) ──
    op.drop_index(op.f("ix_outbox_seq"), table_name="outbox")
    op.drop_index("ix_outbox_due", table_name="outbox")
    op.drop_index(op.f("ix_outbox_application_id"), table_name="outbox")
    op.drop_table("outbox")
    op.create_table(
        "jobs",
        sa.Column("id", sa.String(length=32), nullable=False),
        sa.Column("kind", sa.String(length=32), nullable=False),
        sa.Column("application_id", sa.String(length=32), nullable=True),
        sa.Column("ref", sa.String(length=64), nullable=True),
        sa.Column("payload_sealed", sa.Text(), nullable=False),
        sa.Column("status", sa.String(length=12), nullable=False),
        sa.Column("attempts", sa.Integer(), nullable=False),
        sa.Column("max_attempts", sa.Integer(), nullable=False),
        sa.Column("next_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("last_error", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("done_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["application_id"], ["applications.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_jobs_application_id"), "jobs", ["application_id"], unique=False)
    op.create_index("ix_jobs_due", "jobs", ["status", "next_at"], unique=False)

    # ── internal notes ──────────────────────────────────────────────────────
    op.create_table(
        "application_notes",
        sa.Column("id", sa.BigInteger(), autoincrement=True, nullable=False),
        sa.Column("application_id", sa.String(length=32), nullable=False),
        sa.Column("author", sa.String(length=128), nullable=False),
        sa.Column("body_sealed", sa.Text(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["application_id"], ["applications.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_application_notes_application_id"), "application_notes", ["application_id"], unique=False)


def downgrade() -> None:
    op.drop_index(op.f("ix_application_notes_application_id"), table_name="application_notes")
    op.drop_table("application_notes")

    # jobs → outbox (jobs are internal and are not carried back)
    op.drop_index("ix_jobs_due", table_name="jobs")
    op.drop_index(op.f("ix_jobs_application_id"), table_name="jobs")
    op.drop_table("jobs")
    op.create_table(
        "outbox",
        sa.Column("id", sa.String(length=32), nullable=False),
        sa.Column("application_id", sa.String(length=32), nullable=False),
        sa.Column("op", sa.String(length=24), nullable=False),
        sa.Column("ref", sa.String(length=64), nullable=True),
        sa.Column("seq", sa.BigInteger(), sa.Identity(always=False), nullable=False),
        sa.Column("payload_sealed", sa.Text(), nullable=False),
        sa.Column("status", sa.String(length=12), nullable=False),
        sa.Column("attempts", sa.Integer(), nullable=False),
        sa.Column("next_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("last_error", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("done_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["application_id"], ["applications.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_outbox_application_id"), "outbox", ["application_id"], unique=False)
    op.create_index("ix_outbox_due", "outbox", ["status", "next_at"], unique=False)
    op.create_index(op.f("ix_outbox_seq"), "outbox", ["seq"], unique=False)

    op.create_table(
        "webhook_events",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("type", sa.String(length=64), nullable=False),
        sa.Column("received_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )

    op.drop_column("parties", "sections_sealed")

    # Existing sections were saved but never delivered: they come back as 'queued'.
    op.add_column("sections", sa.Column("sync_status", sa.String(length=16), server_default="queued", nullable=False))
    op.alter_column("sections", "sync_status", server_default=None)
    op.add_column("sections", sa.Column("synced_version", sa.Integer(), nullable=True))
    op.add_column("sections", sa.Column("synced_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("sections", sa.Column("sync_error", sa.Text(), nullable=True))
    op.add_column("sections", sa.Column("aion_revision", sa.Integer(), nullable=True))

    op.add_column("applications", sa.Column("aion_id", sa.String(length=64), nullable=True))
    op.add_column("applications", sa.Column("aion_workspace_url", sa.Text(), nullable=True))
    op.add_column("applications", sa.Column("aion_status", sa.String(length=32), nullable=True))
    op.add_column("applications", sa.Column("aion_assignee", sa.String(length=128), nullable=True))
    op.create_index(op.f("ix_applications_aion_id"), "applications", ["aion_id"], unique=False)
    op.execute("UPDATE applications SET aion_assignee = assignee, aion_status = stage WHERE stage IS NOT NULL OR assignee IS NOT NULL")
    op.drop_index(op.f("ix_applications_stage"), table_name="applications")
    op.drop_column("applications", "assigned_at")
    op.drop_column("applications", "assignee")
    op.drop_column("applications", "stage_changed_at")
    op.drop_column("applications", "stage")
