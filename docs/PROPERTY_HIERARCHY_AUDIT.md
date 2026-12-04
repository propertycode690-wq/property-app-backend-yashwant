# Property Hierarchy Architecture & Gap Audit (Phase 1 — Read-Only)

**Date:** 2026-12-03  
**Project:** WhatsLandlord (`backend/` & `expo/`)  
**Target Hierarchy:** `ADMIN / PROPERTY OWNER → PROPERTY MANAGER → TENANTS + STAFF`

---

## 1. Current Role Model Audit (`ADMIN` vs `OWNER`)

- **`ADMIN` and `OWNER` are currently separate `UserRole` enum values:**
  - `ADMIN`: Company-level administrator with company-wide CRUD across properties, units, tenants, leases, billing, expenses, maintenance, documents, communications, settings, and users (except `SUPER_ADMIN`).
  - `OWNER`: Property-level owner scoped by `Property.ownerId === user.id`. Currently has **read-only** access to owned properties, leases, billing, expenses, leads/applications, and maintenance, plus write access to documents and communications.
- **Recommendation:** Keep `ADMIN` and `OWNER` as **distinct roles** for backward compatibility, and grant `OWNER` property-scoped ownership controls (create own property, assign/change/remove `managerId` on owned properties, view tenants of owned properties, view company managers/staff to assign).

---

## 2. Property Ownership & Manager Assignment Gaps

Inspected `backend/prisma/schema.prisma` (`Property` `L171-209`), `properties.controller.ts`, and `properties.service.ts`:
1. **`Property` Schema (`L171-209`):** Already has `companyId` (required), `ownerId` (`String?`), and `managerId` (`String?`), with `@@index([companyId])` and `@@index([managerId])`.
2. **Gap 1 — `OWNER` Excluded from Property Creation & Manager Assignment:**
   - `PropertiesController` (`POST /properties`, `PATCH /properties/:id`) excludes `OWNER`.
   - `PropertiesService.update()` and `delete()` do not accept `ownerId`, so an `OWNER` could not safely be allowed on `PATCH /properties/:id` without adding `ownerId` scoping to `findOne`/`update`/`delete`.
3. **Gap 2 — No Dedicated Manager Assignment Endpoint:**
   - There is no explicit `PATCH /properties/:id/assign-manager` endpoint validating that the target `managerId` belongs to the same company **and** has role `PROPERTY_MANAGER` (currently `PropertiesService.update()` checks `companyId` only, not `role: UserRole.PROPERTY_MANAGER`).
4. **Gap 3 — `OWNER` Cannot List Managers or Tenants of Owned Properties:**
   - `UsersController` (`GET /users`) excludes `OWNER`, preventing `OWNER` from listing `PROPERTY_MANAGER` users to assign.
   - `TenantsController` (`GET /tenants`, `GET /tenants/:id`) excludes `OWNER`, preventing `OWNER` from viewing tenants of their owned properties (even though `TenantsService` already has `ownerId` filtering in `buildServiceTenantFilter`).
5. **Gap 4 — `OWNER` Property Creation Ownership Lock:**
   - When an `OWNER` creates a property, `ownerId` must be locked to `user.id` (cannot set `ownerId` to another user).

---

## 3. Manager, Tenant, Staff & `COLLECTION` Status

- **`PROPERTY_MANAGER`:** Already scoped by `companyId` + `managerId` across properties, units, tenants, leases, leasing, billing, expenses, maintenance, documents, inspections, and packages; blocked from changing/clearing `ownerId` (`properties.service.ts:193-220`) and from creating `ADMIN`/`SUPER_ADMIN` accounts (`users.service.ts:117-122`).
- **`TENANT`:** Strictly self-scoped (`userId` / own `tenantId`) across profile, leases, invoices/payments, quote, maintenance, documents, gate passes, packages, and communications.
- **`STAFF`:** `MaintenanceService.findAll()` was fixed in P0.4 (`where.workOrders = { some: { assignedUserId: staffUserId } }`), matching `findOne`, `update`, `listWorkOrders`, `updateWorkOrder`, `listInspections`, and `updateInspection`.
- **`COLLECTION`:** Already removed from backend application code, `schema.prisma`, and Expo frontend in P0.4 (production DB migration remains pending production DB check & approval).

---

## 4. Ambiguities Documented
- **`Property.ownerId` Nullable Legacy Rows:** Existing properties in production may have `ownerId = null` (created by `ADMIN`). Making `ownerId` non-null in `schema.prisma` would break existing rows without a backfill; therefore, keep `ownerId` nullable in DB while defaulting `ownerId` to `user.id` when `OWNER` creates a property (and allowing `ADMIN` to specify `ownerId`).
- **Staff <-> Property Assignment:** Currently Staff are company-scoped (`User.companyId`) and assigned per `WorkOrder` (`assignedUserId`) or `PropertyInspection` (`inspectorId`). No separate `PropertyStaff` join table exists in `schema.prisma`; adding one would require a DB migration (which is gated on approval), so operational staff assignment continues through `WorkOrder` and `PropertyInspection` on `managerId`-scoped properties.
