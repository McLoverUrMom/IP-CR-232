from alembic import op

revision = "0004"
down_revision = "0003"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_index("ix_history_risk_time", "verification_history", ["risk_level", "checked_at", "id"])


def downgrade() -> None:
    op.drop_index("ix_history_risk_time", table_name="verification_history")
