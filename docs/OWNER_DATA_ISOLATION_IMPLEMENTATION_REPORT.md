# OWNER DATA ISOLATION — IMPLEMENTATION REPORT (P0.7)

## Overview
Implemented strict **OWNER A vs OWNER B** data isolation across all vulnerable backend modules and enforced the strict 5-role user creation hierarchy across backend authorization and the Expo client UI without altering database schema or running migrations.

---

## 1. Strict 5-Role Hierarchy & User Creation Rules Implemented
File: `backend/src/modules/users/users.service.ts`, `backend/src/modules/users/users.controller.ts`, `backend/src/modules/auth/auth.service.ts`

1. **`assertCanCreateTargetRole(actorRole, targetRole)`** enforces on `POST /api/v1/users`:
   - `SUPER_ADMIN` -> `OWNER` accounts only (automatically provisions a dedicated `Company` + `CompanySetting` row named `<FullName> Portfolio` for each newly created `OWNER`, isolating them at both `companyId` and `ownerId` levels).
   - `OWNER` -> `PROPERTY_MANAGER` accounts only.
   - `PROPERTY_MANAGER` -> `TENANT` and `STAFF` accounts only.
   - `STAFF` & `TENANT` -> rejected (`403 ForbiddenException` at `@Roles` + service guard).
   - Legacy `ADMIN` / `COLLECTION` -> rejected (`403 ForbiddenException`).
2. **`AuthService.register()`**:
   - Self-registering as `OWNER` automatically creates an isolated `Company` + `CompanySetting` even if `companyName` is omitted.
3. **`UsersService.buildActorVisibilityWhere()`**:
   - Applied to `GET /api/v1/users`, `PATCH /api/v1/users/:id`, `PATCH /api/v1/users/:id/status`, and `DELETE /api/v1/users/:id`.
   - `OWNER` visibility is strictly restricted to users linked to that owner's owned properties (`PROPERTY_MANAGER` managing owner's properties when sharing a legacy company or isolated single-owner company PMs; `STAFF` assigned to owner's properties or work orders; `TENANT` leased on owner's properties). Other `OWNER`s and `SUPER_ADMIN` are never visible or mutable.
   - `PROPERTY_MANAGER` visibility is strictly restricted to `STAFF` and `TENANT` linked to that manager's assigned properties (cannot view/edit/delete other managers, owners, or super admins).

---

## 2. Module-by-Module Backend Isolation Fixes

### Documents (`backend/src/modules/documents/documents.controller.ts`, `documents.service.ts`)
- Added `buildOwnerOrManagerScope(companyId, user)` applied to `findAll()`, `getDownloadStream()`, and `remove()` so `OWNER` and `PROPERTY_MANAGER` only list/download/delete documents linked to their own `ownerId` / `managerId` properties, leases, tenants, or uploaded by themselves.
- Updated `validateDocumentRefs()` to verify `propertyId`, `tenantId`, and `leaseId` against `ownerId` (for `OWNER`) and `managerId` (for `PROPERTY_MANAGER`), blocking cross-owner/cross-manager document attachment.

### Maintenance (`backend/src/modules/maintenance/maintenance.controller.ts`, `maintenance.service.ts`)
- `GET /maintenance/overview`: Controller now forwards `managerId`, `ownerId`, and `staffUserId` to `MaintenanceService.getOverview()`, scoping both `maintenanceRequest.count` and `workOrder.count` to authorized portfolio/assignments.
- `GET /maintenance/work-orders`: Controller forwards `managerId` and `ownerId` alongside `staffUserId` to `listWorkOrders()`, filtering `request.property` by `ownerId` / `managerId`.
- `GET /maintenance/staff`: Controller forwards `ownerId` alongside `managerId` to `listStaff()`, filtering staff to `staffAssignments` or `assignedTasks` on authorized properties.
- `POST /maintenance/staff/assign`: When called by `OWNER`, rejects with `ForbiddenException` if target `staffId` is already assigned to another owner's property.

### Billing & SuperAdmin Portfolio Overview (`backend/src/modules/billing/billing.controller.ts`, `billing.service.ts`)
- `GET /billing/monthly-expenses`: Controller forwards `managerId` and `ownerId`; `getMonthlyExpensesSummary()` scopes both `expense` and completed `workOrder` queries by `property.{ ownerId, managerId }`.
- `GET /billing/superadmin-summary`: Added `ownerPortfolios` array containing per-owner aggregated counts (`ownerId`, `fullName`, `email`, `companyId`, `status`, `propertiesCount`, `assignedManagersCount`, `tenantsCount`) without exposing passwords, hashes, tokens, or private tenant PII.

### Properties (`backend/src/modules/properties/properties.service.ts`)
- `create()`, `update()`, `assignManager()` enforce `UserRole.PROPERTY_MANAGER` for manager assignments and reject (`403 ForbiddenException`) assigning a manager who manages another owner's property.

### Communications (`backend/src/modules/communications/communications.service.ts`)
- `getHubData()` restricts `realUsers` when `viewerRole === 'OWNER'` to `SUPER_ADMIN` and only the `PROPERTY_MANAGER` / `STAFF` / `TENANT` accounts linked to `currentUserId`'s owned properties (blocking `OWNER A` from seeing `OWNER B` or `OWNER B`'s team/tenants).
- Restricts `viewerRole === 'PROPERTY_MANAGER'` similarly to `OWNER`, `STAFF`, and `TENANT` accounts linked to `currentUserId`'s managed properties.

### Leasing Screenings (`backend/src/modules/leases/leasing.controller.ts`, `leasing.service.ts`)
- Forwarded `managerId` across `listScreenings`, `getScreening`, `createScreening`, `updateScreening`, and `deleteScreening` so `PROPERTY_MANAGER` access is scoped to screenings tied to their managed properties.

---

## 3. Expo Frontend Alignment
- `expo/src/components/wll/CompanySettings.tsx`: Role picker for user creation dynamically restricts selectable roles to the authenticated role's hierarchy (`SuperAdmin -> Owner`, `Owner -> Property Manager`, `PropertyManager -> Tenant / Staff`, `Staff / Tenant -> none`), hiding user creation UI when empty.
- `expo/src/app/(tabs)/dashboard.tsx`: Extended `superAdminStats` state type and rendered an **Owner Portfolios** summary card displaying each owner's aggregated properties, assigned PMs, and tenant counts.
