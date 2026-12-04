# Phase 3.2 — Read-Only Railway Database Verification

**Target:** Railway MySQL (via `backend/.env`, `NODE_ENV=development`)  
**Connection Host / Schema:** `DATABASE() = "railway"`, `@@hostname = "b3e2a90fe9a7"`, MySQL `8.4.13`  
**Mode:** Strictly Read-Only (`SELECT`, `INFORMATION_SCHEMA`, `npx prisma validate` only; **0** writes, **0** credentials/PII printed)

---

## 1. Schema & Enum Compatibility

| Check | Result |
|---|---|
| `npx prisma validate` | **PASS** (`schema.prisma` valid) |
| Tables present in Railway DB vs Prisma models | **`25 / 25` tables present** |
| Foreign key constraints (`INFORMATION_SCHEMA`) | **`41` foreign keys active** |
| `_prisma_migrations` table present? | **`false` (Missing)** — `backend/prisma/migrations/` does not exist (`HIGH` operational risk) |
| `users.role` MySQL column enum | `enum('SUPER_ADMIN','PROPERTY_MANAGER','OWNER','TENANT','STAFF')` — **exact 5 active roles (`ADMIN`/`COLLECTION` absent)** |

---

## 2. Exact Read-Only Row Counts (`25` Tables)

| Table | Exact Rows | Notes |
|---|---:|---|
| `users` | `10` | `1 SUPER_ADMIN`, `1 PROPERTY_MANAGER`, `2 OWNER`, `5 TENANT`, `1 STAFF` |
| `companies` | `1` | Both `OWNER` accounts share 1 company (`ownerDistinctCompanies = 1`) |
| `company_settings` | `1` | Exists for the seeded company |
| `properties` | `2` | **`1` property has `owner_id IS NULL`** (`nullOwnerProperties = 1`); `0` with `manager_id IS NULL` |
| `property_units` | `4` | Linked to properties |
| `tenants` | `5` | **`5` of `5` tenants have 0 leases** (`unleasedTenants = 5`) |
| `chat_conversations` | `24` | `0` rows in `chat_messages` |
| Remaining `18` tables | `0` | `_health_checks`, `broadcast_records`, `chat_messages`, `expenses`, `leads`, `lease_applications`, `leases`, `maintenance_requests`, `notifications`, `package_deliveries`, `property_inspections`, `property_staff`, `rent_invoices`, `rent_payments`, `stored_documents`, `tenant_screenings`, `visitor_passes`, `work_orders` |

---

## 3. Data Integrity & Functional Side-Effects Observed

1. **`properties` with `owner_id = NULL` (`1` row) [MEDIUM]:** Ownerless property created prior to Phase 2 isolation; excluded from any `OWNER` account query.
2. **`unleasedTenants = 5` (`5/5` rows) [HIGH Impact with Current Scope]:** Because `TenantsService.buildCompanyScopeWhere` (`L26-39`) filters `PROPERTY_MANAGER` via `leases: { some: ... }`, newly created or unleased tenants (`5/5`) do not appear in PM `GET /api/v1/tenants`.
3. **`property_staff = 0` rows [MEDIUM Operational Prerequisite]:** Active `STAFF` user has `0` property assignments, resulting in empty assigned-property/package/work-order queues until assigned.
4. **No Prisma Migration History (`_prisma_migrations = false`) [HIGH]:** Schema changes cannot be safely rolled forward via `prisma migrate deploy` without establishing a verified baseline first (requires Railway backup + explicit approval).
5. **Dual `OWNER` Accounts Under Single Company (`1` company) [INFO]:** Good natural fixture for verifying `OWNER A` vs `OWNER B` same-company isolation once staging data/credentials are tested safely.
