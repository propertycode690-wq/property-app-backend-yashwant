# Property Hierarchy Implementation Report (Phase 8)

**Date:** 2026-12-03  
**Project:** WhatsLandlord (`backend/` & `expo/`)  
**Branch:** `main` (`8e444fa`)  
**Hierarchy Implemented:** `SUPER_ADMIN` (Platform) | `ADMIN` / `OWNER` → `PROPERTY_MANAGER` → `TENANT` + `STAFF`

---

## 1. Implemented Features
- **Admin / Owner Property Ownership & Manager Assignment:**
  - `PropertiesController` (`POST /properties`, `PATCH /properties/:id`, `DELETE /properties/:id`) now supports `OWNER` alongside `SUPER_ADMIN`, `ADMIN`, and `PROPERTY_MANAGER`.
  - `PropertiesService.create()` locks `ownerId` to the authenticated `OWNER` (`actingOwnerId`) and rejects attempts to create a property for another owner (`ForbiddenException`).
  - `PropertiesService.update()` and `delete()` enforce `ownerId` scoping when called by `OWNER` and block both `PROPERTY_MANAGER` and `OWNER` from reassigning or clearing `ownerId`.
  - Added `PATCH /api/v1/properties/:id/assign-manager` (`@Roles('SUPER_ADMIN', 'ADMIN', 'OWNER')`) backed by `PropertiesService.assignManager()`, validating ownership (`ownerId` for `OWNER`, `companyId` for `ADMIN`) and verifying that the target user is a `PROPERTY_MANAGER` in the same company before updating `managerId` and `manager` (or clearing both when `managerId` is `null`).
- **Owner Visibility of Managers & Owned-Property Tenants:**
  - `UsersController.listUsers()` (`GET /api/v1/users`) now allows `OWNER` (read-only, company-scoped) with optional `?role=` filtering (`UsersService.listForCompany()`), while keeping all user mutations (`POST`, `PATCH`, `DELETE`) restricted to `SUPER_ADMIN`, `ADMIN`, `PROPERTY_MANAGER`.
  - `TenantsController.findAll()` & `findOne()` now allow `OWNER` (read-only), passing `resolveOwnerId(user)` to `TenantsService.buildCompanyScopeWhere()` (`leases.some.unit.property.ownerId`).
- **Expo Frontend (`OwnerPortal.tsx`):**
  - Added **Manager** assignment button & modal on each property card in `My Properties`, fetching `GET /api/v1/users?role=PROPERTY_MANAGER` and calling `PATCH /api/v1/properties/:id/assign-manager` (with loading, empty, error, and remove-manager states).
- **Previously Completed Foundations Preserved:**
  - `COLLECTION` role removal across backend & Expo frontend (P0.4).
  - `STAFF` scoping in `MaintenanceService.findAll()` (`workOrders: { some: { assignedUserId: staffUserId } }`).
  - Uncommitted `expo/eas.json` (`+6` lines) preserved untouched.

## 2. Verified Features (Automated Checks)
- `cd backend && npx tsc --noEmit`: exit 0
- `cd backend && npx prisma validate`: exit 0
- `cd backend && npx eslint ... --quiet`: exit 0
- `cd backend && npm run build`: exit 0
- `cd backend && npm test -- --no-coverage`: **22/22 suites passed, 119/119 tests passed** (including 7 new hierarchy tests in `src/modules/p05-hierarchy-security.spec.ts`)
- `cd backend && npm run test:e2e`: **1/1 suite passed, 3/3 tests passed**
- `cd expo && npx tsc --noEmit`: exit 0

## 3. Pending Features / Database Changes Not Executed
- **Database Migration Not Executed:** `backend/prisma/schema.prisma` removes `COLLECTION` from `enum UserRole`, and `PROPERTY_HIERARCHY_DATABASE_IMPACT.md` notes optional `@@index([ownerId])` on `Property`. Neither `prisma migrate deploy` nor `prisma db push` was executed.
- **Production Risks & Unresolved Assumptions:**
  - Production Railway MySQL has **not** been queried for existing `COLLECTION` users (blocked pending production authorization).
  - Unit tests (`p05-hierarchy-security.spec.ts`, `p04-security.spec.ts`, etc.) assert exact Prisma `where` and `data` arguments against mocked `PrismaService` rather than executing against a live MySQL instance; live interactive Expo UI login/navigation was not re-run against a live server in this turn.
