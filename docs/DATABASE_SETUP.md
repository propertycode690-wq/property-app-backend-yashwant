# Database Setup — MySQL 8.0+ (InnoDB) & Prisma

## 1. Approved Database Stack

- **Database Engine:** MySQL 8.0+ (minimum `8.0.16` for enforced `CHECK` constraints)
- **Storage Engine:** InnoDB (ACID transactions, row-level locking via `SELECT ... FOR UPDATE`, foreign keys)
- **ORM:** Prisma ORM with `provider = "mysql"`

---

## 2. Local MySQL Setup

1. Install **MySQL 8.0+** locally or run via Docker:
   ```bash
   docker run --name whatslandlord-mysql \
     -e MYSQL_ROOT_PASSWORD=your_root_password \
     -e MYSQL_DATABASE=whatslandlord_dev \
     -p 3306:3306 \
     -d mysql:8.0
   ```
2. Verify InnoDB is the default storage engine:
   ```sql
   SHOW ENGINES;
   ```
3. Configure `DATABASE_URL` in `backend/.env` (see `ENVIRONMENT_CONFIGURATION.md`).

---

## 3. Prisma Configuration

`prisma/schema.prisma` uses:
```prisma
datasource db {
  provider = "mysql"
  url      = env("DATABASE_URL")
}
```

### Phase 1 Schema Scope
- Only a minimal `_health_checks` model is included in Phase 1 so `prisma validate` and `prisma generate` work cleanly.
- **Do NOT** run `prisma db push`, `prisma migrate`, or seed scripts in Phase 1.

---

## 4. MySQL Design Considerations for Future Phases

- **Monetary Precision:** Use `DECIMAL(12, 2)` (never JavaScript floating-point math for financial totals).
- **Transactions:** Wrap multi-step financial mutations in `prisma.$transaction(...)` with row locking where required.
- **Idempotency:** Payment endpoints will require a unique `idempotency_key`.
- **JSON Fields:** Use MySQL `JSON` (`@db.Json` in Prisma) instead of PostgreSQL `JSONB`.
- **IP Addresses:** Use `VARCHAR(45)` instead of PostgreSQL `INET`.
- **Soft-Delete Uniqueness:** MySQL does not support partial unique indexes (`WHERE deleted_at IS NULL`); enforce via generated columns or application-level Prisma middleware.
- **Multi-Company Isolation:** MySQL does not support Row-Level Security (RLS); enforce `company_id` filtering via `CompanyScopeGuard` and Prisma `$extends` middleware.
