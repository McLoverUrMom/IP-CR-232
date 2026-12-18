from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = '0001'
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table('users',
        sa.Column('id', sa.Uuid(), server_default=sa.text('gen_random_uuid()'), nullable=False),
        sa.Column('username', sa.String(), nullable=False),
        sa.Column('email', sa.String(), nullable=False),
        sa.Column('password_hash', sa.Text(), nullable=False),
        sa.Column('role', sa.Enum('BUYER', 'MANUFACTURER', 'ADMIN', name='userrole', native_enum=False, create_constraint=True), server_default='BUYER', nullable=False),
        sa.Column('status', sa.Enum('ACTIVE', 'BLOCKED', name='userstatus', native_enum=False, create_constraint=True), server_default='ACTIVE', nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('email')
    )
    op.create_table('manufacturers',
        sa.Column('id', sa.Uuid(), server_default=sa.text('gen_random_uuid()'), nullable=False),
        sa.Column('user_id', sa.Uuid(), nullable=False),
        sa.Column('company_name', sa.String(), nullable=False),
        sa.Column('description', sa.Text(), nullable=False),
        sa.Column('country', sa.String(), nullable=False),
        sa.Column('website', sa.String(), nullable=True),
        sa.Column('contact_info', sa.Text(), nullable=False),
        sa.Column('registration_info', sa.Text(), nullable=False),
        sa.Column('status', sa.Enum('PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED', name='manufacturerstatus', native_enum=False, create_constraint=True), server_default='PENDING', nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.Column('verified_at', sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='RESTRICT'),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('user_id')
    )
    op.create_table('products',
        sa.Column('id', sa.Uuid(), server_default=sa.text('gen_random_uuid()'), nullable=False),
        sa.Column('manufacturer_id', sa.Uuid(), nullable=False),
        sa.Column('name', sa.String(), nullable=False),
        sa.Column('brand', sa.String(), nullable=False),
        sa.Column('category', sa.String(), nullable=False),
        sa.Column('barcode', sa.String(length=13), nullable=False),
        sa.Column('description', sa.Text(), nullable=False),
        sa.Column('image_url', sa.Text(), nullable=False),
        sa.Column('amount', sa.Numeric(), nullable=True),
        sa.Column('unit', sa.String(), nullable=True),
        sa.Column('country', sa.String(), nullable=False),
        sa.Column('status', sa.Enum('ACTIVE', 'ARCHIVED', name='productstatus', native_enum=False, create_constraint=True), server_default='ACTIVE', nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.CheckConstraint("(amount IS NULL AND unit IS NULL) OR (amount IS NOT NULL AND amount > 0 AND amount < 'Infinity'::numeric AND unit IS NOT NULL AND unit ~ '\\S')", name='ck_products_amount_unit'),
        sa.CheckConstraint("barcode ~ '^[0-9]{13}$'", name='ck_products_barcode'),
        sa.ForeignKeyConstraint(['manufacturer_id'], ['manufacturers.id'], ondelete='RESTRICT'),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('barcode')
    )
    op.create_index(op.f('ix_products_manufacturer_id'), 'products', ['manufacturer_id'], unique=False)
    op.create_table('product_batches',
        sa.Column('id', sa.Uuid(), server_default=sa.text('gen_random_uuid()'), nullable=False),
        sa.Column('product_id', sa.Uuid(), nullable=False),
        sa.Column('batch_number', sa.String(), nullable=False),
        sa.Column('quantity', sa.Integer(), nullable=False),
        sa.Column('production_date', sa.Date(), nullable=False),
        sa.Column('expiration_date', sa.Date(), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.CheckConstraint('expiration_date >= production_date', name='ck_batches_dates'),
        sa.CheckConstraint('quantity > 0', name='ck_batches_quantity'),
        sa.ForeignKeyConstraint(['product_id'], ['products.id'], ondelete='RESTRICT'),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('product_id', 'batch_number', name='uq_batches_product_number')
    )
    op.create_table('product_codes',
        sa.Column('id', sa.Uuid(), server_default=sa.text('gen_random_uuid()'), nullable=False),
        sa.Column('batch_id', sa.Uuid(), nullable=False),
        sa.Column('code_hash', postgresql.BYTEA(), nullable=False),
        sa.Column('status', sa.Enum('ACTIVE', 'REVOKED', name='codestatus', native_enum=False, create_constraint=True), server_default='ACTIVE', nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.Column('revoked_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('revocation_reason', sa.Text(), nullable=True),
        sa.CheckConstraint("(status = 'ACTIVE' AND revoked_at IS NULL AND revocation_reason IS NULL) OR (status = 'REVOKED' AND revoked_at IS NOT NULL AND revocation_reason IS NOT NULL AND revocation_reason ~ '\\S')", name='ck_codes_revocation'),
        sa.CheckConstraint('octet_length(code_hash) = 32', name='ck_codes_sha256'),
        sa.ForeignKeyConstraint(['batch_id'], ['product_batches.id'], ondelete='RESTRICT'),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('code_hash')
    )
    op.create_index(op.f('ix_product_codes_batch_id'), 'product_codes', ['batch_id'], unique=False)
    op.create_table('verification_history',
        sa.Column('id', sa.Uuid(), server_default=sa.text('gen_random_uuid()'), nullable=False),
        sa.Column('user_id', sa.Uuid(), nullable=False),
        sa.Column('code_id', sa.Uuid(), nullable=True),
        sa.Column('result', sa.Enum('VALID', 'REPEATED', 'SUSPICIOUS', 'NOT_FOUND', 'REVOKED', 'INVALID_FORMAT', name='verificationresult', native_enum=False, create_constraint=True), nullable=False),
        sa.Column('input_method', sa.Enum('MANUAL', 'SIMULATED', name='inputmethod', native_enum=False, create_constraint=True), nullable=False),
        sa.Column('risk_level', sa.Enum('LOW', 'MEDIUM', 'HIGH', name='risklevel', native_enum=False, create_constraint=True), nullable=True),
        sa.Column('risk_reason', sa.Text(), nullable=True),
        sa.Column('checked_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.CheckConstraint("(code_id IS NULL) = (result IN ('NOT_FOUND', 'INVALID_FORMAT'))", name='ck_history_code'),
        sa.CheckConstraint("(result IN ('NOT_FOUND', 'INVALID_FORMAT', 'REVOKED') AND risk_level IS NULL) OR (result IN ('VALID', 'REPEATED') AND risk_level IS NOT NULL AND risk_level = 'LOW') OR (result = 'SUSPICIOUS' AND risk_level IS NOT NULL AND risk_level IN ('MEDIUM', 'HIGH') AND risk_reason IS NOT NULL AND risk_reason ~ '\\S')", name='ck_history_risk'),
        sa.ForeignKeyConstraint(['code_id'], ['product_codes.id'], ondelete='RESTRICT'),
        sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='RESTRICT'),
        sa.PrimaryKeyConstraint('id')
    )
    op.create_index('ix_history_code_time', 'verification_history', ['code_id', 'checked_at'], unique=False)
    op.create_index('ix_history_result_time', 'verification_history', ['result', 'checked_at'], unique=False)
    op.create_index('ix_history_time', 'verification_history', ['checked_at'], unique=False)
    op.create_index('ix_history_user_time', 'verification_history', ['user_id', 'checked_at'], unique=False)


def downgrade() -> None:
    op.drop_index('ix_history_user_time', table_name='verification_history')
    op.drop_index('ix_history_time', table_name='verification_history')
    op.drop_index('ix_history_result_time', table_name='verification_history')
    op.drop_index('ix_history_code_time', table_name='verification_history')
    op.drop_table('verification_history')
    op.drop_index(op.f('ix_product_codes_batch_id'), table_name='product_codes')
    op.drop_table('product_codes')
    op.drop_table('product_batches')
    op.drop_index(op.f('ix_products_manufacturer_id'), table_name='products')
    op.drop_table('products')
    op.drop_table('manufacturers')
    op.drop_table('users')
