# Property Hierarchy Implementation Plan (Phase 2)

**Date:** 2026-12-03  
**Project:** WhatsLandlord (`backend/` & `expo/`)

---

## 1. Existing Architecture & Role Behavior
- Backend: NestJS + Prisma + MySQL (`/api/v1`), guarded by `JwtAuthGuard`, `CompanyScopeGuard`, and `RolesGuard`.
- Frontend: Expo Router (`expo/src/`) with `roleStore` (`super_admin`, `admin`, `property_manager`, `owner`, `tenant`, `staff`).

## 2. Required Backend Permission & API Changes
1. **`PropertiesController` & `PropertiesService`:**
   - Allow `OWNER` on `POST /properties` (locking `ownerId = user.id` and validating optional `managerId` is a `PROPERTY_MANAGER` in the same company).
   - Pass `ownerId` (`this.resolveOwnerId(user)`) to `PropertiesService.update()` and `delete()` so `OWNER` can only update/delete their own properties (`where: { id, companyId, ownerId }`) and cannot reassign `ownerId` (`ForbiddenException`).
   - Add `PATCH /properties/:id/assign-manager` (`@Roles('SUPER_ADMIN', 'ADMIN', 'OWNER')`) accepting `{ managerId: string | null }`:
     - Validates property ownership (`ownerId` for `OWNER`, `companyId` for `ADMIN`).
     - If `managerId` is non-null, validates target user exists in `targetCompanyId` with `role: UserRole.PROPERTY_MANAGER`.
     - Updates `property.managerId` and `property.manager` display name atomically (clearing both when `managerId` is `null` / `""`).
   - Validate `managerId` has `role: UserRole.PROPERTY_MANAGER` on `create()` and `update()` as well.
2. **`UsersController` & `UsersService`:**
   - Allow `OWNER` on `GET /users` (read-only, scoped to `companyId`, and optionally filterable by `?role=PROPERTY_MANAGER` or `STAFF`) so `OWNER` can select a `PROPERTY_MANAGER` to assign and view company staff. Keep `POST/PATCH/DELETE /users` restricted to `SUPER_ADMIN`, `ADMIN`, `PROPERTY_MANAGER`.
3. **`TenantsController` & `TenantsService`:**
   - Allow `OWNER` on `GET /tenants` and `GET /tenants/:id` (read-only), passing `this.resolveOwnerId(user)` so `TenantsService.buildCompanyScopeWhere()` filters by `leases.some.unit.property.ownerId`.
4. **Preserve `PROPERTY_MANAGER`, `STAFF`, `TENANT`, `SUPER_ADMIN`:**
   - `PROPERTY_MANAGER` remains scoped to `managerId`; `STAFF` remains scoped to `assignedUserId`/`inspectorId`; `TENANT` remains self-scoped.

## 3. Required Expo Frontend Changes
1. **`OwnerPortal.tsx` (Owner Dashboard):**
   - In `My Properties` section, add **Assign / Change / Remove Manager** modal/controls calling `PATCH /api/v1/properties/:id/assign-manager` using live `GET /api/v1/users?role=PROPERTY_MANAGER` data (with loading, empty, success, and error states).
2. **`StaffPortal.tsx` & `dashboard.tsx`:**
   - Verify `StaffPortal` loads only assigned maintenance/work-orders/inspections from authorized endpoints (`GET /maintenance`, `GET /maintenance/work-orders`, `GET /maintenance/inspections`).
   - Verify `Property Manager` dashboard and `Owner` dashboard expose their permitted sections without `COLLECTION` references.

## 4. Database & Migration Requirements
- No schema change is required for the hierarchy (`Property.ownerId` and `Property.managerId` already exist).
- The pending P0.4 `UserRole.COLLECTION` enum migration remains documented and **not executed** without production verification and explicit approval.

## 5. Test Cases Planned (`p05-hierarchy-security.spec.ts`)
1. `ADMIN` creates a property and assigns a `PROPERTY_MANAGER`.
2. `OWNER` creates a property (`ownerId` locked to `user.id`) and assigns/changes/removes a `PROPERTY_MANAGER` via `assign-manager`.
3. `OWNER` cannot assign a manager to another owner's property (`NotFoundException`) or reassign `ownerId` (`ForbiddenException`).
4. `assign-manager` rejects non-`PROPERTY_MANAGER` users or cross-company managers.
5. `PROPERTY_MANAGER` sees assigned property, creates tenant + assigns unit, creates staff, and loses access after `managerId` is cleared.
6. `OWNER` sees only tenants of owned properties (`TenantsService.findAll` / `findOne` with `ownerId`).
7. `STAFF` sees only assigned maintenance requests (`MaintenanceService.findAll`), `TENANT` sees only personal records, and cross-company/cross-property IDOR is rejected.
