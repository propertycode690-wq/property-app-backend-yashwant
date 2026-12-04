# Property Hierarchy Database Impact Analysis

**Date:** 2026-12-03  
**Project:** WhatsLandlord (`backend/prisma/schema.prisma`)

---

## 1. Existing Schema Readiness
- `Property` (`backend/prisma/schema.prisma:171-209`) already defines:
  - `companyId String @map("company_id") @db.VarChar(36)` (with `@@index([companyId])`)
  - `ownerId String? @map("owner_id") @db.VarChar(36)` (`@relation("OwnedProperties")`)
  - `managerId String? @map("manager_id") @db.VarChar(36)` (`@relation("ManagedProperties")`, with `@@index([managerId])`)
- `WorkOrder` (`assignedUserId`) and `PropertyInspection` (`inspectorId`) already link `STAFF` users to operational tasks on `Property`.
- **Conclusion:** **Zero new database tables or column migrations are required** to implement `ADMIN / OWNER → PROPERTY_MANAGER → TENANTS + STAFF` in Phase 3!

## 2. Optional Future Index Optimization (Non-Blocking)
- Adding `@@index([ownerId])` on `Property` can be bundled with the next approved migration if query volume grows, but is not required for functional correctness.

## 3. Existing `COLLECTION` Enum Migration (Still Held)
- Removing `COLLECTION` from `enum UserRole` in `schema.prisma` remains **pending production DB verification** (`SELECT id, email, company_id FROM users WHERE role = 'COLLECTION'`) and **explicit user approval** (see `P0_4_DATABASE_MIGRATION_PLAN.md`).
- No `prisma migrate deploy` or `prisma db push` will be executed in this task.
