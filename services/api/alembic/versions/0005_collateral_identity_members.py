"""digital currency security, identity checks and customer dashboard accounts

- applications.collateral_sealed: digital currency connections, pledges and declaration
- applications.identity_sealed: OrigoID KYC per person and KYB for the business
- members, member_sessions: the customer dashboard's accounts (contact sealed, keyed-hash lookups)
- applications.member_id: the account that owns the application

Revision ID: 0005_members
Revises: 0004_account
Create Date: 2026-11-29 12:00:00

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0005_members"
down_revision: str | Sequence[str] | None = "0004_account"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "members",
        sa.Column("id", sa.String(32), primary_key=True),
        sa.Column("email_hash", sa.String(64), nullable=True, unique=True),
        sa.Column("mobile_hash", sa.String(64), nullable=True, unique=True),
        sa.Column("contact_sealed", sa.Text(), nullable=False),
        sa.Column("status", sa.String(16), nullable=False, server_default="active"),
        sa.Column("last_sign_in_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_table(
        "member_sessions",
        sa.Column("id", sa.String(32), primary_key=True),
        sa.Column("member_id", sa.String(32), sa.ForeignKey("members.id", ondelete="CASCADE"), nullable=False),
        sa.Column("token_hash", sa.String(64), nullable=False, unique=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index("ix_member_sessions_member_id", "member_sessions", ["member_id"])
    op.add_column("applications", sa.Column("collateral_sealed", sa.Text(), nullable=True))
    op.add_column("applications", sa.Column("identity_sealed", sa.Text(), nullable=True))
    op.add_column("applications", sa.Column("member_id", sa.String(32), sa.ForeignKey("members.id", ondelete="SET NULL"), nullable=True))
    op.create_index("ix_applications_member_id", "applications", ["member_id"])


def downgrade() -> None:
    op.drop_index("ix_applications_member_id", table_name="applications")
    op.drop_column("applications", "member_id")
    op.drop_column("applications", "identity_sealed")
    op.drop_column("applications", "collateral_sealed")
    op.drop_index("ix_member_sessions_member_id", table_name="member_sessions")
    op.drop_table("member_sessions")
    op.drop_table("members")
