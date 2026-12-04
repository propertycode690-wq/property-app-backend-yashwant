# DATABASE CONNECTIVITY AND DATA INTEGRITY AUDIT — Railway MySQL

**Audit Date:** 2026-12-03  
**Mode:** STRICT READ-ONLY (`SELECT`, `INFORMATION_SCHEMA`, row counts, join checks, `npx prisma validate` only)  
**Target Instance:** Host `turntable.proxy.rlwy.net:38299` (internal `@@hostname`: `b3e2a90fe9a7`), Schema `railway`, Engine MySQL `8.4.13`.

---

## 1. Connectivity, Schema & Table Alignment

- **Database Connectivity (`PASS`):** `GET /api/v1/health` -> `200 OK` (`database.status: "connected"`, `"MySQL 8.0+ (InnoDB)"`). Prisma `validate` -> `EXIT 0`.
- **Table & Column Sync (`PASS`):** All **25** Prisma models match actual tables in `railway` (`missingTables: []`, `missingCols: []`, `41` foreign key constraints). Notably, `property_staff` (previously missing in earlier audits) **now exists** (`id`, `company_id`, `property_id`, `staff_id`, `assigned_at`).
- **Enum Alignment (`PASS`):** All **12** MySQL enums match `backend/prisma/schema.prisma`, including `users.role`: `enum('SUPER_ADMIN','PROPERTY_MANAGER','OWNER','TENANT','STAFF')` — legacy `ADMIN` and `COLLECTION` are completely absent from the database enum.

### Current Table Row Counts (Observed 2026-12-03)

| Table | Rows | Status / Observation |
|---|---:|---|
| `companies` | `1` | Single company (`comp-default-001`) |
| `company_settings` | `1` | Single settings row |
| `users` | `10` | `1 SUPER_ADMIN`, `2 OWNER`, `1 PROPERTY_MANAGER`, `5 TENANT`, `1 STAFF` (all `is_verified = 1`) |
| `properties` | `2` | `1` owned by an `OWNER`; **`1` has `owner_id = NULL`** (`PMtest1`) |
| `property_units` | `4` | Linked to properties (`2` `OCCUPIED`, `2` `VACANT` in UI display) |
| `tenants` | `5` | Linked to `users` (`0` orphan `user_id`), **all `5` have `0` leases** |
| `chat_conversations` | `24` | `0` rows have `participant_a_id IS NULL` or `participant_b_id IS NULL` (`3` scoped to PM) |
| `_health_checks`, `leases`, `leads`, `lease_applications`, `tenant_screenings`, `maintenance_requests`, `work_orders`, `property_inspections`, `property_staff`, `rent_invoices`, `rent_payments`, `expenses`, `stored_documents`, `visitor_passes`, `package_deliveries`, `notifications`, `chat_messages`, `broadcast_records` | **`0`** | **18 tables currently contain zero rows.** |

---

## 2. Database Integrity, Schema Governance & Data Findings

### Finding DB-01 — No Prisma Migration History (`_prisma_migrations` & `prisma/migrations/` Absent) (`MEDIUM` / `CONFIRMED`)
- **Path / Table:** `backend/prisma/` (contains only `schema.prisma` and `seed.ts`; no `migrations/` folder), Railway `information_schema.TABLES` (`_prisma_migrations` absent)
- **Evidence:** Direct `INFORMATION_SCHEMA` query confirms `_prisma_migrations` does not exist. Schema changes were pushed directly without migration files.
- **Expected Behavior:** Version-controlled Prisma migrations tracked via `_prisma_migrations`.
- **Actual Behavior:** Production DDL history is untracked; future `prisma migrate deploy` cannot run safely without first establishing a baseline.
- **Business Impact:** Risk of drift or destructive DDL mistakes during Phase 3 deployments.
- **Recommended Fix:** Establish a baseline migration via `prisma migrate diff` + `prisma migrate resolve --applied` (only after explicit approval and backup).

### Finding DB-02 — Orphaned Ownerless Property (`owner_id IS NULL`) & Multi-Owner Shared `company_id` (`MEDIUM` / `CONFIRMED`)
- **Path / Table:** `properties` (`nullPropOwners = 1`), `users` (`multiOwnerCompanies: comp-default-001 -> ownerCount: 2`)
- **Evidence:** Live join queries show `1` property (`PMtest1`) has `owner_id = NULL` (managed by the PM, invisible to both `OWNER` users) and `2` distinct `OWNER` users share `comp-default-001`, alongside `0` properties on the second `OWNER`.
- **Expected Behavior:** Each production owner owns an isolated `Company` (`1:1` or strict `owner_id` assignment) and every property belongs to a valid `OWNER`.
- **Actual Behavior:** `PMtest1` has no owner; two owners share `comp-default-001`.
- **Business Impact:** Owner portfolio totals exclude `PMtest1`, and co-located `comp-default-001` users rely entirely on service-level `ownerId` filters.
- **Recommended Fix:** In Phase 3 (after backup & approval), assign `PMtest1` to a valid owner or delete test rows, and separate owners into isolated `Company` records (`OWNER -> Company 1:1`).

### Finding DB-03 — Data Disconnect Blocking Live Role Flows (`5/5` Tenants Unleased, `0` `property_staff`, `0` Leases/Invoices) (`HIGH` / `CONFIRMED`)
- **Path / Table:** `tenants` (`unleasedTenants = 5`), `leases` (`0`), `property_staff` (`0`), `rent_invoices` (`0`), `rent_payments` (`0`), `work_orders` (`0`)
- **Evidence:** Read-only counts confirm `5/5` tenants have `0` leases, `1` `STAFF` user has `0` `property_staff` rows, and `properties` still shows unit statuses (`2` occupied) while `leases = 0`!
- **Expected Behavior:** Occupied units correspond to `ACTIVE` leases, active tenants have active leases, and active staff hold `PropertyStaff` assignments.
- **Actual Behavior:** `PropertyUnit.status = OCCUPIED` exists **without any `Lease` rows**; PM's `GET /tenants` returns `[]` (`TenantsService` filters by `leases.some`); PM's `GET /maintenance/staff` returns `[]`; `STAFF` portal sees `0` properties/work orders/chats; `TENANT` portal sees `0` leases/invoices; dashboards show `$0` income.
- **Business Impact:** Live testing with existing DB records displays blank portals and unit-occupancy inconsistency (`2 Rented` units with `0` leases).
- **Recommended Fix:** Fix `TenantsService`/`MaintenanceService` visibility for unleased/unassigned records in code, and in Phase 3 either reconcile test unit statuses or create real test leases + `property_staff` records.

### Finding DB-04 — Unused Schema Objects & Unchecked Foreign-Key / Cascade Risks (`LOW` / `CONFIRMED`)
- **Path / Table:** `backend/prisma/schema.prisma:151,184,188,191,234,239,264,285,591,686-692`, `chat_conversations`
- **Evidence:** Read-only integrity queries confirmed zero broken foreign keys (`orphanPropOwners = 0`, `propBadManagerRole = 0`, `propBadOwnerRole = 0`, `orphanTenantUser = 0`, `badChatConvs = 0`). However, statically:
  - `_health_checks` (`HealthCheck` model) has `0` rows and zero callers.
  - `User.twoFactorActive`, `Property.amenities`, `PropertyUnit.floor`, `PropertyUnit.rentDueDay`, `Tenant.avatar` are never read/written; `Property.occupiedUnits` is never dynamically maintained.
  - `chat_conversations` lacks `@@unique([company_id, participant_a_id, participant_b_id])`, explaining how `24` rows accumulated with `0` `chat_messages` during prior testing.
  - `Lease -> PropertyUnit` (`onDelete: Cascade`) + `RentInvoice -> Lease` (`onDelete: Cascade`) means unguarded unit/lease deletes permanently erase billing history.
- **Recommended Fix:** Add unique index on `chat_conversations`, guard `deleteUnit`/`deleteLease` against existing leases/paid invoices, and schedule unused schema cleanup in a future migration.
