import sqlalchemy as sa
from alembic import op

revision = "0003"
down_revision = "0002"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("manufacturers", sa.Column("rejection_reason", sa.Text(), nullable=True))
    op.create_check_constraint(
        "ck_manufacturers_rejection_reason",
        "manufacturers",
        "(status = 'REJECTED' AND rejection_reason IS NOT NULL "
        r"AND rejection_reason ~ '\S' AND char_length(rejection_reason) <= 1000) OR "
        "(status <> 'REJECTED' AND rejection_reason IS NULL)",
    )


def downgrade() -> None:
    op.drop_constraint("ck_manufacturers_rejection_reason", "manufacturers", type_="check")
    op.drop_column("manufacturers", "rejection_reason")
