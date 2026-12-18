from alembic import op

revision = "0005"
down_revision = "0004"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("""
        CREATE FUNCTION guard_active_admin() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
            IF TG_OP = 'UPDATE' AND NEW.role = 'ADMIN' AND NEW.status = 'ACTIVE' THEN
                RETURN NEW;
            END IF;
            -- Serialize with bootstrap and other direct changes under READ COMMITTED.
            PERFORM pg_advisory_xact_lock(81273001);
            IF NOT EXISTS (SELECT 1 FROM users WHERE role = 'ADMIN'
                           AND status = 'ACTIVE' AND id <> OLD.id) THEN
                RAISE EXCEPTION 'At least one active administrator is required'
                    USING ERRCODE = '23514', CONSTRAINT = 'ck_last_active_admin';
            END IF;
            IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
            RETURN NEW;
        END
        $$
    """)
    op.execute("""
        CREATE TRIGGER preserve_active_admin BEFORE DELETE OR UPDATE OF role, status ON users
        FOR EACH ROW WHEN (OLD.role = 'ADMIN' AND OLD.status = 'ACTIVE')
        EXECUTE FUNCTION guard_active_admin()
    """)


def downgrade() -> None:
    op.execute("DROP TRIGGER preserve_active_admin ON users")
    op.execute("DROP FUNCTION guard_active_admin()")
