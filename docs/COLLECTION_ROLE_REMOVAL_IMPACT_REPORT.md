# COLLECTION Role Removal Impact Report (Read-Only Analysis)

**Date:** 2026-12-03  
**Project:** WhatsLandlord (`backend/` & `expo/`)  
**Objective:** Complete removal impact analysis for the `COLLECTION` role without breaking existing workflows or modifying any files yet.

---

## 1. Current Database User Impact

- **Local MySQL DB Check (Read-Only):**
  - `User` records with `role = 'COLLECTION'`: **`0`**
  - Active role counts: `SUPER_ADMIN: 1`, `PROPERTY_MANAGER: 1`, `OWNER: 1`, `TENANT: 3`, `STAFF: 1`.
- **Production / Railway DB Note:** Before running any schema migration removing `COLLECTION` from `UserRole`, verify `SELECT id, email, company_id FROM users WHERE role = 'COLLECTION'` on the live Railway DB. If any exist, **do not auto-convert them to `ADMIN` or delete them** — review with the admin and reassign explicitly (recommended replacement: `PROPERTY_MANAGER`, which already has full invoice/payment/tenant permissions without company-wide `ADMIN` privileges).

---

## 2. Every `COLLECTION` Reference Found

### A. Backend (`backend/`)
1. **Prisma & Seed:**
   - `backend/prisma/schema.prisma:27` — `UserRole` enum includes `COLLECTION`.
   - `backend/prisma/seed.ts:85` — seeds a default `UserRole.COLLECTION` user (`collection@gmail.com`).
2. **Decorators & Users Service:**
   - `backend/src/common/decorators/roles.decorator.ts:17` — comment referencing `COLLECTION_MANAGER`.
   - `backend/src/modules/users/users.service.ts:102, 131-132` — `mapRoleInput()` (`if (r.includes('COLLECTION')) return UserRole.COLLECTION;`) and `formatRoleLabel()` (`'Collection Manager'`).
3. **Controllers (`@Roles` decorators granting `COLLECTION` access):**
   - `backend/src/modules/billing/billing.controller.ts:25, 43, 53, 63, 81, 87, 112, 125, 147, 163, 179, 188, 208, 229` (14 endpoints: invoices CRUD/quote, payments list/create/get, owner-summary, dashboard, audit-ledger, monthly-rent, monthly-expenses).
   - `backend/src/modules/tenants/tenants.controller.ts:48, 60, 74, 80, 119, 158` (6 endpoints: list/create/get tenants, list gate-passes, list packages, `/tenants/me`).
   - `backend/src/modules/properties/properties.controller.ts:46, 102, 132` (3 endpoints: list properties, get property, get units).
   - `backend/src/modules/leases/leases.controller.ts:39, 78, 98` (3 endpoints: list leases, get lease, get lease PDF).
   - `backend/src/modules/expenses/expenses.controller.ts:39, 75` (2 endpoints: list expenses, get expense).
   - `backend/src/modules/documents/documents.controller.ts:70, 119` (2 endpoints: list documents, download document).
   - `backend/src/modules/communications/communications.controller.ts:29` (1 endpoint: list conversations).
   - **Total Backend Endpoints Granting `COLLECTION`:** **31 endpoints** across **7 controllers**.
4. **Tests:**
   - `backend/src/modules/auth/auth.service.spec.ts:40-41` — tests that public registration rejects `UserRole.COLLECTION`.

### B. Frontend (`expo/src/`)
1. **Role Store & Auth:**
   - `expo/src/store/roleStore.ts:10, 41, 54, 85, 91, 142-150, 223-233` — `'collection'` role union, `CollectionPortalMenu`, `normalizeRole`, menu state & `useCollectionMenu` hook.
   - `expo/src/app/(auth)/login.tsx:33, 142-143` — `'collection'` type and redirect to `/collection-dashboard`.
   - `expo/src/app/(auth)/signup.tsx:62` — `collection: 'COLLECTION'` mapping.
   - `expo/src/hooks/useActiveUserBadge.ts:11` — `collection: 'Collection'` badge.
2. **Routes & Navigation:**
   - `expo/src/app/(tabs)/_layout.tsx:15` (`isCollection`)
   - `expo/src/app/(tabs)/dashboard.tsx:29, 1731, 1735` (`CollectionPortalContent`)
   - `expo/src/app/collection-dashboard.tsx` (dedicated route)
   - `expo/src/app/invoices.tsx:10`, `expo/src/app/payments.tsx:10`, `expo/src/app/rent-ledger.tsx:10` (call `roleStore.setRole('collection')`)
   - `expo/src/app/profile.tsx:218` (`role === 'collection'` branch)
   - `expo/src/components/wll/GlobalNavigationDrawer.tsx:87, 362, 370, 536-537`
   - `expo/src/components/wll/dashboards/AllDashboards.tsx:30, 45`
3. **Collection-Specific Components & Services:**
   - `expo/src/components/wll/CollectionPortal.tsx`
   - `expo/src/components/wll/CollectionMoreDrawer.tsx`
   - `expo/src/components/wll/CollectionProfileModule.tsx`
   - `expo/src/services/collectionProfileService.ts`
   - `expo/src/components/wll/CollectionPaymentsModule.tsx`, `RentLedgerModule.tsx`, `TenantInvoicesModule.tsx` (import `CollectionMoreDrawer` and route back to `/collection-dashboard` when `role === 'collection'`).
   - `expo/src/data/paymentsStore.ts:131` (`recordedBy: 'demo collection user'`).

---

## 3. Financial & Business Workflow Impact

- **Will removing `COLLECTION` break invoice creation, payment recording, or tenant management?**
  - **No.** All 31 endpoints that include `COLLECTION` also include `SUPER_ADMIN`, `ADMIN`, and `PROPERTY_MANAGER`.
  - Financial workflows (`POST /invoices`, `PATCH /invoices/:id`, `POST /payments`, `POST /payments/quote`) remain fully functional for `SUPER_ADMIN`, `ADMIN`, and `PROPERTY_MANAGER` (and `POST /payments/quote` for `TENANT`).
- **Frontend Shared Module Risk (Important!):**
  - `CollectionPaymentsModule.tsx`, `RentLedgerModule.tsx`, and `TenantInvoicesModule.tsx`, plus routes `expo/src/app/invoices.tsx`, `payments.tsx`, and `rent-ledger.tsx` are **shared** with `ADMIN` / `PROPERTY_MANAGER` or call `roleStore.setRole('collection')` on mount!
  - Removing `CollectionMoreDrawer` or `collection` from `roleStore` without updating those shared modules/routes would break TypeScript compilation and navigation for `PROPERTY_MANAGER` / `ADMIN`.

---

## 4. Database & Prisma Migration Impact

- Removing `COLLECTION` from `enum UserRole` in `backend/prisma/schema.prisma` **requires a Prisma migration** (or `ALTER TABLE users MODIFY COLUMN role ENUM(...)` on MySQL) **after** confirming zero rows in `users` have `role = 'COLLECTION'` (otherwise MySQL will fail the `ALTER TABLE` or truncate data).

---

## 5. Recommended Safe Removal Sequence

1. **Pre-check Live DB:** Verify on Railway MySQL whether any `users` row has `role = 'COLLECTION'`. If any exist, explicitly reassign them (recommended: `PROPERTY_MANAGER`, not `ADMIN`, to preserve least privilege) with user approval.
2. **Backend Code Cleanup:**
   - Remove `'COLLECTION'` from all `@Roles(...)` decorators across the 7 controllers (31 endpoints).
   - Remove `COLLECTION` branches from `users.service.ts` (`mapRoleInput`, `formatRoleLabel`), `roles.decorator.ts` comment, and `prisma/seed.ts`.
   - Update `auth.service.spec.ts` to test `SUPER_ADMIN`, `ADMIN`, `STAFF` (and optionally `PROPERTY_MANAGER` if applicable, or `OWNER`/`STAFF`).
3. **Prisma Schema & Migration:**
   - Remove `COLLECTION` from `enum UserRole` in `backend/prisma/schema.prisma`, generate/apply migration, and run `npx prisma generate`.
4. **Frontend (`expo/`) Cleanup:**
   - Update `invoices.tsx`, `payments.tsx`, `rent-ledger.tsx`, `CollectionPaymentsModule.tsx`, `RentLedgerModule.tsx`, and `TenantInvoicesModule.tsx` to remove `roleStore.setRole('collection')` and `CollectionMoreDrawer` dependencies while preserving the screens for `PROPERTY_MANAGER` / `ADMIN`.
   - Remove `collection` from `roleStore.ts`, `login.tsx`, `signup.tsx`, `useActiveUserBadge.ts`, `GlobalNavigationDrawer.tsx`, `AllDashboards.tsx`, `_layout.tsx`, `dashboard.tsx`, `profile.tsx`, and delete unused `CollectionPortal.tsx`, `CollectionMoreDrawer.tsx`, `CollectionProfileModule.tsx`, `collectionProfileService.ts`, and `collection-dashboard.tsx`.
5. **Full Verification:** Run `npx tsc --noEmit`, `npx prisma validate`, `npm run build`, `npm test -- --no-coverage`, `npm run test:e2e` in `backend/`, and `npx tsc --noEmit` in `expo/`.
