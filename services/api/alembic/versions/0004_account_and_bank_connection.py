"""account verification and open banking connection

- applications.contact_sealed / contact_verified_at: the email and mobile verified on Create account
- applications.bank_sealed: the open banking consent behind bank_connected (provider, ref, institutions)

Revision ID: 0004_account
Revises: 0003
Create Date: 2026-10-13 12:00:00

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0004_account"
down_revision: str | Sequence[str] | None = "0003"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("applications", sa.Column("bank_sealed", sa.Text(), nullable=True))
    op.add_column("applications", sa.Column("contact_sealed", sa.Text(), nullable=True))
    op.add_column("applications", sa.Column("contact_verified_at", sa.DateTime(timezone=True), nullable=True))


def downgrade() -> None:
    op.drop_column("applications", "contact_verified_at")
    op.drop_column("applications", "contact_sealed")
    op.drop_column("applications", "bank_sealed")
