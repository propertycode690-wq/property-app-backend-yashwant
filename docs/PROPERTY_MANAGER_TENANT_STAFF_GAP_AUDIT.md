# Final Gap Audit — Property Manager Tenant & Staff Creation Workflow (Strict Read-Only)

**Date:** 2026-12-03  
**Project:** WhatsLandlord (`backend/` & `expo/`)  
**Audit Mode:** Strictly Read-Only (zero source, schema, test, or database modifications)

---

## Summary Table (12 Workflows)

| # | Workflow | Classification | Key Finding |
|---|---|---|---|
| 1 | `PROPERTY_MANAGER` creates a new tenant for an assigned property | **PARTIALLY IMPLEMENTED** | Backend `POST /api/v1/tenants` supports `unitId`/`propertyId`+`unitNumber` with `managerId` check, **but** Expo `tenants.tsx` `tenantPayload` (`L383-412`) omits `unitId`/`propertyId`/`unitNumber`, creating an unleased tenant that vanishes from `PM`'s `GET /tenants` list (`leases.some...managerId`). |
| 2 | `PROPERTY_MANAGER` assigns that tenant to a unit belonging to the same assigned property | **PARTIALLY IMPLEMENTED** | Backend `TenantsService.create()` (`unitId` path) & `LeasesService.create()` enforce `managerId`, **but** `TenantsService.create()` `propertyId`+`unitNumber` path (`L230-248`) silently skips lease creation if unit is not found, and Expo `tenants.tsx` does not send `unitId`/`propertyId`/`unitNumber`. |
| 3 | `PROPERTY_MANAGER` updates tenant details within authorized scope | **VERIFIED WORKING** | `TenantsController.update()` + `TenantsService.update()` (`L300-339`) call `findOne(id, companyId, managerId)` before `tenant.update`. |
| 4 | `PROPERTY_MANAGER` creates a `STAFF` account | **VERIFIED WORKING** | Both `POST /api/v1/maintenance/staff` (`maintenance.controller.ts:78-85`, `maintenance.service.ts:379-405`) and `POST /api/v1/users` (`users.controller.ts:43-64`, `users.service.ts:172-213`) allow `PROPERTY_MANAGER` and create `UserRole.STAFF`. |
| 5 | Created `STAFF` account is restricted to the correct company | **VERIFIED WORKING** | Both `MaintenanceService.createStaff()` and `UsersService.createForCompany()` resolve `companyId` from `user.companyId` via `resolveCompanyId(user)` and persist it on `prisma.user.create`. |
| 6 | `PROPERTY_MANAGER` assigns `STAFF` to an assigned property | **NOT IMPLEMENTED** | `Property` (`schema.prisma:171-209`) has `ownerId` and `managerId` only — there is no `staffId` or `PropertyStaff` join table, and `createStaff()` / `UsersController` has no property assignment endpoint. Staff are only linked to properties indirectly via `WorkOrder` or `PropertyInspection`. |
| 7 | `PROPERTY_MANAGER` assigns maintenance/work orders to that `STAFF` member | **SECURITY ISSUE** | `MaintenanceController.dispatchWorkOrder()` (`POST /api/v1/maintenance/:id/work-orders`, `L256-264`) does **NOT** pass `managerId`, and `MaintenanceService.dispatchWorkOrder()` (`L145-163`) only checks `property: { companyId }`, allowing a `PROPERTY_MANAGER` to dispatch work orders on another manager's property in the same company. Also `assignedUserId` lookup (`L157`) checks `companyId` only, not `role: UserRole.STAFF`. |
| 8 | `STAFF` accesses only their assigned work | **VERIFIED WORKING** | `MaintenanceService.findAll()` (`L23-25`), `findOne()` (`L220-221`), `updateStatus()` (`L125`), `listWorkOrders()` (`L244`), `updateWorkOrder()` (`L295`), `listInspections()` (`L419`), and `updateInspection()` (`L491`) all filter by `assignedUserId: staffUserId` / `inspectorId: staffUserId`. |
| 9 | `PROPERTY_MANAGER` accesses only their assigned properties | **VERIFIED WORKING** | `PropertiesController` passes `resolveManagerId(user)` on `findAll`, `findOne`, `update`, `delete`, `getUnits`, `createUnit`, `updateUnit`, `deleteUnit`; `PropertiesService` filters `where.managerId`. |
| 10 | After `OWNER` removes a manager assignment, manager immediately loses access | **VERIFIED WORKING** | `PropertiesService.assignManager(id, null, companyId, ownerId)` sets `managerId: null`. Subsequent `findAll`/`findOne`/`update`/`delete` queries with `managerId` no longer match (`NotFoundException`). Verified in `p05-hierarchy-security.spec.ts`. |
| 11 | Manager cannot manipulate `propertyId`, `companyId`, `ownerId`, or `userId` to bypass restrictions | **PARTIALLY IMPLEMENTED** | `CompanyScopeGuard` + `resolveCompanyId` block `companyId` spoofing; `PropertiesService.update()` blocks `ownerId` reassignment/clearing; `TenantsService.create()` checks `managerId` on `unitId`. **Gap:** `dispatchWorkOrder()` (`L150-153`) accepts any `requestId` in the company without checking `property.managerId`. |
| 12 | Operations have backend service-level authorization, not just frontend restrictions | **PARTIALLY IMPLEMENTED** | `PropertiesService`, `TenantsService`, `LeasesService`, `BillingService`, `ExpensesService`, `DocumentsService`, and most `MaintenanceService` methods enforce scope in Prisma `where` clauses — **except** `MaintenanceService.dispatchWorkOrder()` (`POST /maintenance/:id/work-orders`), which lacks `managerId` filtering. |

---

## Detailed Evidence by Workflow

### 1 & 2. `PROPERTY_MANAGER` Creates Tenant & Assigns Unit
- **Controller:** `backend/src/modules/tenants/tenants.controller.ts:60-72` (`@Roles('SUPER_ADMIN', 'ADMIN', 'PROPERTY_MANAGER')`, passes `resolveCompanyId(user)` and `resolveManagerId(user)`).
- **DTO:** `backend/src/modules/tenants/dto/create-tenant.dto.ts:118-133` (`propertyId?`, `propertyName?`, `unitId?`, `unitNumber?`).
- **Service:** `backend/src/modules/tenants/tenants.service.ts:150-298`:
  - `unitId` path (`L250-269`) enforces `property: { companyId: resolvedCompanyId, ...(managerId ? { managerId } : {}) }` and throws `NotFoundException` if not found.
  - `propertyId`+`unitNumber` path (`L230-248`) filters `propertyUnit.findFirst` by `managerId`, but if `unit` is null (`L247`), `targetUnitId` stays `undefined` and creates an unleased tenant without error.
- **Frontend (`expo/src/app/(tabs)/tenants.tsx:383-504`):** `tenantPayload` omits `unitId`, `propertyId`, `propertyName`, and `unitNumber`, and `fetch` does not check `res.ok`. Consequently, tenants created from the Expo `tenants.tsx` form have no lease and are filtered out of `PM`'s `GET /api/v1/tenants` response (`tenants.service.ts:24-37`).
- **Tests:** `p03-1-security.spec.ts` tests 1–3 verify `TenantsService.create()` `companyId` persistence and `unitId` `managerId` rejection.

### 3. `PROPERTY_MANAGER` Updates Tenant Details
- **Controller & Service:** `tenants.controller.ts:171-184`, `tenants.service.ts:300-339` (`await this.findOne(id, companyId, managerId)`).
- **Status:** **VERIFIED WORKING**.

### 4 & 5. `PROPERTY_MANAGER` Creates Company-Scoped `STAFF` Account
- **Endpoints:**
  - `POST /api/v1/maintenance/staff` (`maintenance.controller.ts:78-85`, `maintenance.service.ts:379-405`)
  - `POST /api/v1/users` (`users.controller.ts:43-64`, `users.service.ts:172-213`)
- **Service & Prisma:** Both resolve `companyId` from `user.companyId` (ignoring client-supplied `companyId` for non-`SUPER_ADMIN`) and persist `companyId` and `role: UserRole.STAFF`.
- **Frontend (`expo/src/app/maintenance.tsx:633-645`):** Calls `POST /api/v1/maintenance/staff` and checks `res.ok`.
- **Tests:** `p05-hierarchy-security.spec.ts` verifies `PROPERTY_MANAGER` creating `STAFF` scoped to `companyId: 'comp-a'`.
- **Status:** **VERIFIED WORKING**.

### 6. `PROPERTY_MANAGER` Assigns `STAFF` to an Assigned Property
- **Schema (`backend/prisma/schema.prisma:171-209`):** `Property` has no `staffId` or `PropertyStaff` relation.
- **API & UI:** Neither `PropertiesController`, `MaintenanceController`, nor `expo/src/app/maintenance.tsx` has a `Property ↔ Staff` assignment endpoint or persistence.
- **Status:** **NOT IMPLEMENTED**.

### 7. `PROPERTY_MANAGER` Assigns Maintenance / Work Orders to `STAFF`
- **Controller (`maintenance.controller.ts:256-264`):** `dispatchWorkOrder(@Param('id') id, @Body() body, @CurrentUser() user)` passes only `this.resolveCompanyId(user)` — **omits `managerId`**.
- **Service (`maintenance.service.ts:145-163`):** `maintenanceRequest.findFirst` filters only by `property: { companyId }`, **not** `property: { companyId, managerId }`. Additionally, `assignee` lookup (`L156-160`) checks `{ id: dto.assignedUserId, companyId }` without `role: UserRole.STAFF`.
- **Frontend (`expo/src/app/maintenance.tsx:755-767`):** Calls `POST /api/v1/maintenance/${tkt.id}/work-orders` and checks `res.ok`.
- **Status:** **SECURITY ISSUE** (cross-manager work-order dispatch within the same company is not blocked by `dispatchWorkOrder`).

### 8. `STAFF` Accesses Only Assigned Work
- **Controller & Service:** `maintenance.controller.ts:40-254`, `maintenance.service.ts:10-495` (`findAll`, `findOne`, `updateStatus`, `listWorkOrders`, `updateWorkOrder`, `listInspections`, `updateInspection`).
- **Tests:** `p04-security.spec.ts`, `p05-hierarchy-security.spec.ts`, `p02-security.spec.ts`.
- **Status:** **VERIFIED WORKING**.

### 9 & 10. `PROPERTY_MANAGER` Property Scoping & Immediate Access Loss on Removal
- **Controller & Service:** `properties.controller.ts:46-178`, `properties.service.ts:13-279`.
- **Tests:** `p03-security.spec.ts`, `p03-2-security.spec.ts`, `p05-hierarchy-security.spec.ts` (verifies `NotFoundException` after `managerId` removal).
- **Status:** **VERIFIED WORKING**.

### 11 & 12. ID Manipulation & Service-Level Authorization
- `companyId`, `ownerId`, and `Property.managerId` are enforced at the service/Prisma layer, **except** `MaintenanceService.dispatchWorkOrder()` (`POST /api/v1/maintenance/:id/work-orders`) which lacks `managerId` filtering.
- **Status:** **PARTIALLY IMPLEMENTED**.

---

## Recommended Next Fixes (For Future Approved Task — Not Applied Here)
1. Pass `managerId` from `MaintenanceController.dispatchWorkOrder()` to `MaintenanceService.dispatchWorkOrder()`, filter `maintenanceRequest.findFirst` by `property: { companyId, ...(managerId ? { managerId } : {}) }`, and validate `assignee` has `role: UserRole.STAFF`.
2. Update `expo/src/app/(tabs)/tenants.tsx` `handleSaveTenant()` to include selected `propertyId` and `unitId` in `tenantPayload` and check `res.ok` before closing/alerting success.
3. Decide whether `STAFF` should also have an explicit `PropertyStaff` assignment table or remain `WorkOrder`/`PropertyInspection`-scoped.
