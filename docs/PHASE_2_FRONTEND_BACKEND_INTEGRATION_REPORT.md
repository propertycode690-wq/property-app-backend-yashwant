# Phase 2 Frontend-Backend Integration Report — WhatsLandlord

**Date:** 2026-12-03  
**Scope:** Expo mobile/web client (`expo/src/`) and matching NestJS APIs (`backend/src/`)

---

## Integration Failures Fixed

### 1. Property Unit Extraction (`p.unitsList` vs `p.units`) & SuperAdmin Endpoint Gating
- **Original Finding:** Dashboards, tenant unit dropdowns, reports, and OwnerPortal failed to render unit counts/options or threw `.reduce` runtime exceptions; `/api/v1/billing/superadmin-summary` was requested by non-`super_admin` dashboards (`403` error noise).
- **Actual Root Cause:** Backend `/api/v1/properties` returns unit arrays under `unitsList` alongside numeric `units` counts in several serializers; `dashboard.tsx` called `p.units.reduce(...)` directly and fetched `superadmin-summary` unconditionally inside `PropertyManagerDashboardView`.
- **Files Modified:**
  - `expo/src/app/(tabs)/dashboard.tsx`
  - `expo/src/app/(tabs)/tenants.tsx`
  - `expo/src/app/reports.tsx`
  - `expo/src/components/wll/OwnerPortal.tsx`
- **Fix Implemented:** Normalized unit extraction (`Array.isArray(p.unitsList) ? p.unitsList : Array.isArray(p.units) ? p.units : []`), gated `/api/v1/billing/superadmin-summary` strictly on `activeDashboard === 'super_admin'`, populated `pmStore.setUnits()` from `unitsList` in `OwnerPortal.tsx`, and replaced placeholder `"ADMIN"` display labels.
- **Tests Executed:** `cd expo && npx tsc --noEmit` (EXIT 0).
- **Verification Result:** **PASS** (TypeScript static compilation). Interactive runtime **NOT TESTED**.
- **Remaining Limitation:** Live Railway rendering requires populated property/unit rows.

### 2. Maintenance Dispatch, Staff List & Role Portals
- **Original Finding:**
  - `maintenance.tsx` dispatch staff dropdown appeared empty (`st.status === 'Active'` failed because backend `User` objects return `isVerified: boolean`, not `status: 'Active'`).
  - Accessing `maintenance.tsx` as `staff`, `owner`, or `super_admin` rendered PM dispatch UI instead of role-appropriate portal/redirect.
  - `reports.tsx` queried non-existent `/api/v1/maintenance/requests` (`404`).
- **Actual Root Cause:** Field mismatch (`isVerified` vs `status`), wrong API path (`/maintenance/requests` instead of `/maintenance`), missing role guard inside `maintenance.tsx`, and uppercase vs title-case status mapping (`SCHEDULED`/`DISPATCHED`).
- **Files Modified:**
  - `expo/src/app/maintenance.tsx`
  - `expo/src/app/reports.tsx`
- **Fix Implemented:** Added role views/redirects in `maintenance.tsx` (`staff -> StaffPortalContent`, `owner -> OwnerPortalContent`, `super_admin -> dashboard`), mapped `status: st.isVerified === false ? 'Suspended' : 'Active'`, mapped `WorkOrder['status']` cleanly (`Pending | In Progress | Completed`), normalized uppercase API enums, removed `"SuperAdmin" / "Company Admin"` toggle, and updated `reports.tsx` to query `/api/v1/maintenance` with flexible hyphen/underscore report ID matching.
- **Tests Executed:** `cd expo && npx tsc --noEmit` (EXIT 0).
- **Verification Result:** **PASS** (TypeScript). Runtime click-through **NOT TESTED**.
- **Remaining Limitation:** Report CSV/PDF formatting relies on live backend response fields.

### 3. Document Multipart Upload & FormData Header Handling
- **Original Finding:** `documents.tsx` posted synthetic URLs to `POST /api/v1/documents` instead of uploading files via `POST /api/v1/documents/upload`, and `apiFetch` forced `Content-Type: application/json`, breaking multipart boundaries.
- **Actual Root Cause:** `expo/src/config/api.ts` always merged `'Content-Type': 'application/json'`, and `documents.tsx` used fake file URL strings.
- **Files Modified:**
  - `expo/src/config/api.ts`
  - `expo/src/app/documents.tsx`
- **Fix Implemented:** Updated `getAuthHeaders` / `apiFetch` in `api.ts` to skip `'Content-Type': 'application/json'` whenever `body instanceof FormData`; wired `documents.tsx` to send multipart `FormData` to `POST /api/v1/documents/upload` with explicit `!res.ok` error feedback.
- **Tests Executed:** `cd expo && npx tsc --noEmit` (EXIT 0).
- **Verification Result:** **PASS** (TypeScript). Binary upload over RN Web/Mobile **NOT TESTED** live.
- **Remaining Limitation:** Cross-platform `DocumentPicker` MIME handling on native iOS/Android builds not executed.

### 4. OwnerPortal, StaffPortal & TenantPortal API Wiring
- **Original Finding:**
  - `OwnerPortal.tsx`: Property creation did not call `POST /api/v1/properties`, property delete ignored HTTP failures, unauthorized `Record Payment` button appeared for Owners, and `BillingController.getOwnerSummary` ignored `PROPERTY_MANAGER` context / `Expense` rows.
  - `StaffPortal.tsx`: Fetched non-existent `/maintenance/requests` (`404`); Accept/Reject/Start/Complete, Profile edit, and Password change were local-only state mutations; Logout did not clear storage.
  - `TenantPortal.tsx`: Fetched non-existent `/maintenance/requests` (`404`) and unauthorized `/tenants` (`403`); didn't parse `{ items, unreadCount }` notifications; Repair request, Gate Pass, Profile edit, Password change, and Notification Read actions updated local state only without backend calls.
- **Actual Root Cause:** Portal components were still partially mocked from UI prototype phase and referenced legacy/PM routes.
- **Files Modified:**
  - `expo/src/components/wll/OwnerPortal.tsx`
  - `expo/src/components/wll/StaffPortal.tsx`
  - `expo/src/components/wll/TenantPortal.tsx`
  - `expo/src/components/wll/BrandHeader.tsx`
  - `expo/src/components/wll/RentLedgerModule.tsx`
  - `backend/src/modules/billing/billing.controller.ts`
  - `backend/src/modules/billing/billing.service.ts`
  - `backend/src/modules/billing/financial-calculator.ts`
  - `backend/src/modules/settings/dto/update-settings.dto.ts`
  - `backend/src/modules/settings/settings.service.ts`
- **Fix Implemented:**
  - **OwnerPortal:** Wired property creation (`POST /api/v1/properties`), checked `res.ok` on property delete, fixed `p.manager || 'Unassigned'`, removed unauthorized `Record Payment` action; updated backend `getOwnerFinancialSummary` to accept `managerId`, deduct `Expense` rows + unlinked `WorkOrder` costs, and aligned `FLAT`/`FIXED` late fee handling in `financial-calculator.ts` & `SettingsService`.
  - **StaffPortal:** Wired `GET /maintenance/work-orders`, `GET /maintenance/assigned-properties`, `GET /auth/me`, `PATCH /maintenance/work-orders/:id` (Accept/Reject/Start/Complete), `PATCH /auth/me`, `POST /auth/change-password`, and `roleStore.logout()`.
  - **TenantPortal:** Wired `/api/v1/maintenance`, `/api/v1/tenants/me`, `/api/v1/leases`, `POST /api/v1/maintenance`, `POST /api/v1/tenants/services/gate-passes`, `PATCH /api/v1/auth/me`, `POST /api/v1/auth/change-password`, notification `{ items }` parsing, and `PATCH /api/v1/notifications/:id/read` + `PATCH /api/v1/notifications/read-all` with optimistic rollback on error.
  - **Header & Ledger:** Fixed `{ items, unreadCount }` parsing in `BrandHeader.tsx` and field names (`tenantName`, `refNumber`, `runningBalance`) in `RentLedgerModule.tsx`.
- **Tests Executed:** Backend Jest `p08-phase2-security-regression.spec.ts` & `billing.service.spec.ts` (PASS); `cd expo && npx tsc --noEmit` (EXIT 0).
- **Verification Result:** **PASS** (static typecheck & backend unit tests). End-to-end interactive mobile UI verification **NOT TESTED**.
- **Remaining Limitation:** Secondary tabs inside `LeasingModule` (4 tabs) and `OwnerPortal` statements tab retain local fallback displays when backend aggregates return empty arrays.

### 5. Navigation, Settings, Profile & Legacy Labels Cleanup
- **Original Finding:** `GlobalNavigationDrawer` had wrong menu scopes for `super_admin`/`tenant`/`staff` and later contained a merge conflict marker block; `CompanySettings.tsx` used `'FLAT'` instead of `'FIXED'`, leaked `/settings` fetches to `super_admin`, exposed `"admin master password"` copy, and showed mismatched roles in Edit User; `profile.tsx`, `more.tsx`, and `paymentsStore.ts` had `"Platform Business Admin"`, `"demo collection user"`, and fake Alert success inside `catch`.
- **Files Modified:**
  - `expo/src/components/wll/GlobalNavigationDrawer.tsx`
  - `expo/src/app/(tabs)/_layout.tsx`
  - `expo/src/components/wll/CompanySettings.tsx`
  - `expo/src/app/profile.tsx`
  - `expo/src/app/(tabs)/more.tsx`
  - `expo/src/store/paymentsStore.ts`
- **Fix Implemented:** Enforced `ROLE_ALLOWED_MENUS`, hid PM tabs (`properties`, `rent`, `tenants`) for `super_admin` in `(tabs)/_layout.tsx`, removed conflict markers in `GlobalNavigationDrawer.tsx`, aligned Edit User roles with `creatableRoles`, gated `/settings` fetches, normalized `'FIXED'` late fee policy, cleaned all legacy `ADMIN`/`COLLECTION` labels, removed fake success alerts, and wired `roleStore.logout()` across `GlobalNavigationDrawer.tsx`, `more.tsx`, and `StaffPortal.tsx`.
- **Tests Executed:** `cd expo && npx tsc --noEmit` (EXIT 0); repo conflict-marker scan (`Count: 0`).
- **Verification Result:** **PASS**.
