# OWNER DATA ISOLATION — SECURITY TEST MATRIX (P0.7)

## Automated Test & Build Verification Runs

| Verification Command | Scope | Outcome | Details |
|---|---|---|---|
| `cd backend && npx tsc --noEmit` | Backend TypeScript compilation | **PASS** | Exit code `0` |
| `cd backend && npx prisma validate` | Prisma schema syntax & relations | **PASS** | Exit code `0` |
| `cd backend && npm run build` | NestJS production build | **PASS** | Exit code `0` |
| `cd backend && npm test -- --no-coverage` | All 25 Jest unit & security suites | **PASS** | **25/25 suites passed, 145/145 tests passed** |
| `cd backend && npm run test:e2e` | End-to-end foundation suite | **PASS** | **1/1 suite passed, 3/3 tests passed** |
| `cd backend && npx eslint ...` (all modified files) | Static lint analysis | **PASS** | `0 errors` on all modified source and test files |
| `cd expo && npx tsc --noEmit` | Expo frontend TypeScript check | **PASS** | Exit code `0` |

---

## 12-Scenario Isolation Matrix (`backend/src/modules/p07-owner-isolation-security.spec.ts`)

| # | Security Scenario Verified | Result | Verification Mechanism |
|---|---|---|---|
| 1 | `OWNER A` creates property & unit; `OWNER B` cannot view, update, add units to, or delete `OWNER A`'s property | **PASS** | `PropertiesController` / `PropertiesService` (`ownerId` + `companyId` enforcement + anti-spoof check) |
| 2 | `OWNER A` creates `PROPERTY_MANAGER`; `OWNER B` cannot list, view, update, suspend, delete, or assign `OWNER A`'s PM (even in shared legacy company) | **PASS** | `UsersService.buildActorVisibilityWhere()` (`otherOwnerCount` guard) & `PropertiesService.assignManager()` cross-owner conflict check |
| 3 | `OWNER A` cannot access `OWNER B`'s tenants, leases, invoices, payments, monthly rent, or monthly expenses (including tampered `companyId`) | **PASS** | `BillingController.getMonthlyExpensesSummary()`, `TenantsController.findAll()`, `BillingService` `ownerId` filters |
| 4 | `OWNER A` cannot view `OWNER B`'s maintenance requests, work orders, overview metrics, or staff list — and cannot assign `OWNER B`'s staff | **PASS** | `MaintenanceController` / `MaintenanceService` (`getOverview`, `listWorkOrders`, `listStaff`, `assignStaffToProperty`) |
| 5 | `OWNER A` cannot list, upload/attach against, or download `OWNER B`'s documents (even by UUID in shared company) | **PASS** | `DocumentsService.findAll()`, `getDownloadStream()`, `validateDocumentRefs()`, `remove()` |
| 6 | `OWNER A` cannot see `OWNER B` or `OWNER B`'s PMs/staff/tenants in Chat / Communications Hub | **PASS** | `CommunicationsService.getHubData()` role-scoped `realUsers` filter |
| 7 | Strict User Creation Hierarchy: `SUPER_ADMIN`->`OWNER` (+ isolated Company), `OWNER`->`PROPERTY_MANAGER`, `PROPERTY_MANAGER`->`TENANT`/`STAFF`, `STAFF`/`TENANT`->blocked | **PASS** | `UsersService.assertCanCreateTargetRole()` + `RolesGuard` across all active & legacy roles |
| 8 | `PROPERTY_MANAGER` accesses only assigned properties and immediately loses access after `OWNER` unassigns them | **PASS** | `PropertiesService.findOne()` & `assignManager(..., null)` |
| 9 | `STAFF` accesses only assigned work orders and scoped maintenance overview | **PASS** | `MaintenanceController` / `MaintenanceService` (`assignedUserId` filtering on `listWorkOrders` & `getOverview`) |
| 10 | `TENANT` accesses only own or permitted `Notice`/`Policy` documents and cannot download another tenant's files | **PASS** | `DocumentsService.getDownloadStream()` `TENANT` ownership check |
| 11 | `SUPER_ADMIN` `getSuperAdminSummary()` returns aggregated `ownerPortfolios` (`propertiesCount`, `assignedManagersCount`, `tenantsCount`) without secrets | **PASS** | `BillingService.getSuperAdminSummary()` + no `passwordHash`/tokens check |
| 12 | `CompanyScopeGuard` blocks `OWNER A` from injecting `OWNER B`'s `companyId` via `query`, `params`, or `body` | **PASS** | `CompanyScopeGuard` verification across `PropertiesController`, `DocumentsController`, `BillingController` |
