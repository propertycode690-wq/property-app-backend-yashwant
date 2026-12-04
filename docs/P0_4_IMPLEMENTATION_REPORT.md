# P0.4 Implementation Report — COLLECTION Role Removal & STAFF Maintenance Scoping Fix

**Date:** 2026-12-03  
**Project:** WhatsLandlord (`backend/` & `expo/`)  
**Branch:** `main` (`4cc4567`)  
**Scope:**
1. Complete removal of the `COLLECTION` role from backend and Expo frontend.
2. Fix `STAFF` access scoping in `GET /api/v1/maintenance` (`MaintenanceController.findAll` & `MaintenanceService.findAll`).
3. Preserve all existing business workflows, the remaining 6 roles (`SUPER_ADMIN`, `ADMIN`, `PROPERTY_MANAGER`, `OWNER`, `TENANT`, `STAFF`), and existing uncommitted `expo/eas.json` changes.

---

## 1. Exact Files Modified & Deleted

### Backend Modified (`14` files)
- `backend/prisma/schema.prisma` — removed `COLLECTION` from `enum UserRole`.
- `backend/prisma/seed.ts` — removed `usr-collection-001` (`UserRole.COLLECTION`) demo seed user.
- `backend/src/common/decorators/roles.decorator.ts` — removed `COLLECTION_MANAGER` from JSDoc comment.
- `backend/src/modules/users/users.service.ts` — removed `COLLECTION` branches from `mapRoleInput()` and `formatRoleLabel()`.
- `backend/src/modules/auth/auth.service.spec.ts` — removed `UserRole.COLLECTION` from privileged registration test loop.
- `backend/src/modules/billing/billing.controller.ts` — removed `'COLLECTION'` from 14 `@Roles(...)` decorators.
- `backend/src/modules/tenants/tenants.controller.ts` — removed `'COLLECTION'` from 6 `@Roles(...)` decorators.
- `backend/src/modules/properties/properties.controller.ts` — removed `'COLLECTION'` from 3 `@Roles(...)` decorators.
- `backend/src/modules/leases/leases.controller.ts` — removed `'COLLECTION'` from 3 `@Roles(...)` decorators.
- `backend/src/modules/expenses/expenses.controller.ts` — removed `'COLLECTION'` from 2 `@Roles(...)` decorators.
- `backend/src/modules/documents/documents.controller.ts` — removed `'COLLECTION'` from 2 `@Roles(...)` decorators.
- `backend/src/modules/communications/communications.controller.ts` — removed `'COLLECTION'` from `@Roles(...)`.
- `backend/src/modules/maintenance/maintenance.controller.ts` — passed `staffUserId` (`role === 'STAFF' ? user?.id : undefined`) to `MaintenanceService.findAll()`.
- `backend/src/modules/maintenance/maintenance.service.ts` — added `staffUserId` parameter and `where.workOrders = { some: { assignedUserId: staffUserId } }` filter in `findAll()`.

### Backend Created (`1` test file + `3` docs)
- `backend/src/modules/p04-security.spec.ts` (5 new tests covering `STAFF` maintenance scoping, `COLLECTION` rejection, 6-role preservation, and `UsersService` role mapping).
- `backend/docs/P0_4_IMPLEMENTATION_REPORT.md`
- `backend/docs/P0_4_VERIFICATION_MATRIX.md`
- `backend/docs/P0_4_DATABASE_MIGRATION_PLAN.md`

### Expo Frontend Modified (`14` files) & Deleted (`5` files)
- **Modified:**
  - `expo/src/store/roleStore.ts` — removed `'collection'` from `AppUserRole`, `CollectionPortalMenu`, `mapUserRoleToAppRole`, and `useCollectionMenu`.
  - `expo/src/hooks/useActiveUserBadge.ts` — removed `collection` label.
  - `expo/src/app/(auth)/login.tsx` — removed `'collection'` from `DemoLoginRole` and `/collection-dashboard` redirect.
  - `expo/src/app/(auth)/signup.tsx` — removed `collection: 'COLLECTION'` mapping.
  - `expo/src/app/(tabs)/_layout.tsx` — removed `isCollection` tab bar hiding.
  - `expo/src/app/(tabs)/dashboard.tsx` — removed `CollectionPortalContent` import and render branch.
  - `expo/src/app/profile.tsx` — removed `CollectionProfileModule` import and `role === 'collection'` branch.
  - `expo/src/components/wll/GlobalNavigationDrawer.tsx` — removed `Accounting` collection-only menu and `Collection Manager` role label.
  - `expo/src/components/wll/dashboards/AllDashboards.tsx` — removed `'collection'` from `DashboardId` and `ALL_DASHBOARDS`.
  - **Shared financial routes & modules decoupled (preserved for remaining roles):**
    - `expo/src/app/invoices.tsx` — removed `roleStore.setRole('collection')`.
    - `expo/src/app/payments.tsx` — removed `roleStore.setRole('collection')`.
    - `expo/src/app/rent-ledger.tsx` — removed `roleStore.setRole('collection')`.
    - `expo/src/components/wll/CollectionPaymentsModule.tsx` — decoupled `CollectionMoreDrawer` -> `drawerStore.open()`, `/collection-dashboard` -> `/(tabs)/dashboard`.
    - `expo/src/components/wll/RentLedgerModule.tsx` — decoupled `CollectionMoreDrawer` -> `drawerStore.open()`, `/collection-dashboard` -> `/(tabs)/dashboard`.
    - `expo/src/components/wll/TenantInvoicesModule.tsx` — decoupled `CollectionMoreDrawer` -> `drawerStore.open()`, `/collection-dashboard` -> `/(tabs)/dashboard`.
- **Deleted (genuinely collection-only):**
  - `expo/src/app/collection-dashboard.tsx`
  - `expo/src/components/wll/CollectionPortal.tsx`
  - `expo/src/components/wll/CollectionMoreDrawer.tsx`
  - `expo/src/components/wll/CollectionProfileModule.tsx`
  - `expo/src/services/collectionProfileService.ts`

---

## 2. Verification Results

| Check | Command | Exit Code | Result |
|---|---|---|---|
| Backend TypeScript | `npx tsc --noEmit` | 0 | Passed (0 errors) |
| Prisma Schema Validation | `npx prisma validate` | 0 | Passed (`prisma\schema.prisma` valid) |
| Targeted ESLint | `npx eslint "src/modules/p04-security.spec.ts" "src/modules/maintenance/*.ts" "src/modules/users/users.service.ts" "src/modules/billing/billing.controller.ts" "src/modules/tenants/tenants.controller.ts" --quiet` | 0 | Passed (0 errors) |
| Backend Build | `npm run build` | 0 | Passed (`nest build` succeeded) |
| Backend Unit Tests | `npm test -- --no-coverage` | 0 | **21/21 suites passed, 112/112 tests passed** |
| Backend E2E Tests | `npm run test:e2e` | 0 | **1/1 suite passed, 3/3 tests passed** |
| Expo TypeScript | `cd expo && npx tsc --noEmit` | 0 | Passed (0 errors) |

---

## 3. Remaining Blockers / Approval Requirements
- **Production DB Verification & Migration Execution:** Local MySQL DB has `0` `COLLECTION` users, **but** live Railway production DB could not be queried from local `.env` without explicit production credentials/authorization. Schema migration (`prisma migrate deploy` / `ALTER TABLE`) remains **BLOCKED** pending production DB check and explicit user approval (see `P0_4_DATABASE_MIGRATION_PLAN.md`).
- **Preserved Developer Work:** `expo/eas.json` (`+6` lines) and all prior `backend/docs/` audit reports remain untouched.
