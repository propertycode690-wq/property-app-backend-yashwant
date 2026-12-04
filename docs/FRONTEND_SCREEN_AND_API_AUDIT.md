# FRONTEND SCREEN AND API AUDIT — Expo (`expo/`)

**Audit Date:** 2026-12-03  
**Mode:** STRICT READ-ONLY (`Verification method`: static inspection of all files under `expo/src/` and `expo/.env`, `npx tsc --noEmit`, `expo lint`, and live `http://localhost:8081` + CORS probe)

---

## 1. Environment, Networking & Auth Foundation Findings

### Finding FE-01 — Malformed `expo/.env`, Duplicate `EXPO_PUBLIC_API_URL`, and LAN CORS Mismatch (`HIGH` / `CONFIRMED`)
- **Path / Route:** `expo/.env:1-6`, `expo/src/config/api.ts:18-28`, `backend/.env`, `backend/src/config/cors.config.ts:45-72`
- **Evidence:** `expo/.env` line 1 is `Local Backend (Active)` without `#`; line 2 sets `EXPO_PUBLIC_API_URL=http://localhost:3000` and line 3 overwrites it with `EXPO_PUBLIC_API_URL=http://192.168.1.137:3000`. Meanwhile `backend/.env` sets `CORS_ORIGINS=http://localhost:8081,http://localhost:19006`. Live probe `GET http://localhost:3000/api/v1/health` with `Origin: http://192.168.1.137:8081` returned `CORS_LAN=200 ALLOW=` (no `Access-Control-Allow-Origin` header).
- **Expected Behavior:** Single clean comment-prefixed `.env`, matching API URL per platform/environment, and aligned `CORS_ORIGINS`.
- **Actual Behavior:** Expo Web opened at `http://192.168.1.137:8081` is blocked by browser CORS; any machine/network where LAN IP != `192.168.1.137` fails all API calls.
- **Business Impact:** App fails to reach backend API across non-localhost web origins or changed DHCP leases.
- **Recommended Fix:** Fix `#` on line 1, standardize `EXPO_PUBLIC_API_URL=http://localhost:3000` for web or include `http://192.168.1.137:8081` in local dev `CORS_ORIGINS`.

### Finding FE-02 — Root & Role-Redirect Unauthenticated Access & Native Role Bypass (`CRITICAL` / `CONFIRMED`)
- **Path / Route:** `expo/src/app/_layout.tsx`, `expo/src/store/roleStore.ts:50-63`, `expo/src/app/admin.tsx:5-13`, `owner.tsx:5-13`, `staff.tsx:5-13`, `tenant.tsx:5-13`, `expo/src/app/staff/*.tsx`, `expo/src/app/(tabs)/dashboard.tsx:1765-1793`
- **Evidence:** `_layout.tsx` has no session/JWT gate; `getAuthenticatedRoleSync()` reads only `window.localStorage` (`typeof window !== 'undefined'`), returning `null` on all iOS/Android native builds and unauthenticated web sessions. `/admin`, `/owner`, `/staff`, `/tenant`, `/staff/*`, and `/(tabs)/dashboard?role=...` set `roleStore` unconditionally when `getAuthenticatedRoleSync()` is `null`.
- **Expected Behavior:** Unauthenticated users should be redirected to `/(auth)/login` across all protected routes, and UI role state must derive strictly from the verified JWT session in `AsyncStorage`.
- **Actual Behavior:** Any user opening `/admin`, `/owner`, `/staff/*`, or `/(tabs)/dashboard?role=super_admin` enters that portal UI without logging in (API calls fail with `401`, leaving mock/fallback UI exposed).
- **Business Impact:** Unauthorized UI access and role-context corruption on native & web.
- **Recommended Fix:** Hydrate authenticated session on startup in `_layout.tsx` from `@whatslandlord_access_token` + `@whatslandlord_user`, redirect unauthenticated traffic to `/(auth)/login`, and remove role-override query/redirect hacks.

### Finding FE-03 — 12 Standalone Expo Routes Lack Role Access Guards (`HIGH` / `CONFIRMED`)
- **Path / Route:** `leasing.tsx`, `reports.tsx`, `documents.tsx`, `communications.tsx`, `notifications.tsx`, `profile.tsx`, `settings.tsx`, `ai-assistant.tsx`, `invoices.tsx`, `payments.tsx`, `rent-ledger.tsx`, `property/[id].tsx`, plus PM view in `properties.tsx` / `tenants.tsx` / `rent.tsx` for `super_admin`.
- **Evidence:** Only `owners.tsx` (`role !== 'super_admin'`), `expenses.tsx` (`role !== 'property_manager'`), and `maintenance.tsx` (`super_admin` redirect + role views) implement route guards. All 12 listed standalone routes render directly for any `role`. Furthermore, `GlobalNavigationDrawer.tsx:83-85` returns `true` for `'Settings'` and `'Communications'` for all roles, and `communications.tsx:848-916` renders the Broadcast composer to `TENANT`/`STAFF`/`OWNER` (which fails 403 on submit).
- **Expected Behavior:** Role-restricted screens must enforce `<Redirect>` guards matching the 5-role hierarchy.
- **Actual Behavior:** Direct navigation exposes PM screens, mock financial figures, and forms to unauthorized roles.
- **Business Impact:** Client-side UI leakage and confusing 403 errors.
- **Recommended Fix:** Add role guards on every restricted route and remove dead/deprecated standalone routes (`invoices.tsx`, `payments.tsx`, `rent-ledger.tsx`, `ai-assistant.tsx`).

### Finding FE-04 — Native Document & Lease PDF Downloads Fail with `401` (`HIGH` / `CONFIRMED`)
- **Path / Route:** `expo/src/config/api.ts:96-135`, `expo/src/app/documents.tsx:361,372`, `expo/src/app/(tabs)/tenants.tsx:2724`, `expo/src/components/wll/LeasingModule.tsx:1436`
- **Evidence:** `downloadBackendFile` uses `fetch` + `Authorization: Bearer ...` on Web (`L108-127`), **but** on iOS/Android (`L132-134`) calls `WebBrowser.openBrowserAsync(targetUrl)` with zero auth headers. Additionally, `documents.tsx:115` native file selection only shows `Alert.alert`, and `L127-129` appends `.pdf` even when uploading PNG/JPG images.
- **Expected Behavior:** Mobile downloads use `expo-file-system` authenticated download (`headers: { Authorization }`) + `expo-sharing`, and native uploads pick files cleanly preserving real extensions/MIME types.
- **Actual Behavior:** Mobile downloads receive HTTP `401 Unauthorized`; native document upload picker is non-functional.
- **Business Impact:** Document vault and lease PDF download are broken on iOS/Android.
- **Recommended Fix:** Switch mobile downloads to authenticated `FileSystem.downloadAsync` + `Sharing.shareAsync` and wire `expo-document-picker` for native uploads.

### Finding FE-05 — Incomplete Logout & Cross-Session Local Cache Leakage (`CRITICAL` / `CONFIRMED`)
- **Path / Route:** `expo/src/store/roleStore.ts:132-150`, `OwnerPortal.tsx:499,13297`, `TenantPortal.tsx:538,9140,9155`, `StaffPortal.tsx:1025-1037`
- **Evidence:**
  1. `OwnerPortal.tsx` and `TenantPortal.tsx` have `signOut` i18n keys and `signOutBtn` styles, **but no Sign Out button/handler is rendered**.
  2. `StaffPortal.tsx:1025-1037` calls `Alert.alert` with button callbacks only (no `Platform.OS === 'web'` `window.confirm` branch), which is a no-op on Expo Web.
  3. `roleStore.logout()` removes only `@whatslandlord_access_token` and `@whatslandlord_user`, leaving `@wll_pm_store_v2` (`pmStore.ts`), `@whatslandlord_payments_records_v1` (`paymentsStore.ts`), and `@whatslandlord_rbac_matrix_v1` (`permissionsStore.ts`) in storage across logins.
- **Expected Behavior:** Every portal has a working Web + Native Sign Out clearing auth tokens, in-memory stores, and all persisted session caches.
- **Actual Behavior:** Owner/Tenant cannot sign out from portal UI; Staff cannot sign out on Web; prior company's cached properties/tenants/payments linger in AsyncStorage for the next user.
- **Business Impact:** Multi-user/shared-device session and data contamination.
- **Recommended Fix:** Wire Sign Out buttons in `OwnerPortal`/`TenantPortal`, add Web `window.confirm` in `StaffPortal`, and wipe `pmStore`/`paymentsStore`/portal caches inside `roleStore.logout()`.

---

## 2. Silent Failures, Fake Success Alerts & Screen-Level Findings

### Finding FE-06 — `properties.tsx` Ignores Backend Errors & Alerts Fake Success (`CRITICAL` / `CONFIRMED`)
- **Path / Route:** `expo/src/app/(tabs)/properties.tsx:479-564, 610-707, 1884-1896, 2001-2029, 2080-2145`
- **Evidence:** Property `POST`/`PATCH`/`DELETE`, Unit `POST`/`PATCH`/`DELETE`, Unit status toggles, and Draft Publish/Delete update `pmStore` first, swallow `!res.ok` / `catch` via `console.warn`, and **always show success alerts** (including `'3-in-1 Smart Onboarding Complete'` at `L698-701` claiming tenant & lease APIs ran when only `POST /properties/:id/units` was called, and `POST /properties` at `L543` sending `ownerId` which `PropertiesService.create` forbids for PMs with 403!).
- **Expected Behavior:** Wait for `res.ok`, parse backend `error.message`, roll back or avoid mutating state on failure, and call real `/tenants` + `/leases` APIs when onboarding an occupied unit.
- **Actual Behavior:** UI shows green success even when backend rejects with `403`/`400`/`500`; data vanishes on reload.
- **Business Impact:** Severe data loss illusion and silent desynchronization from Railway DB.
- **Recommended Fix:** Await backend responses before mutating state and surface error alerts on `!res.ok`.

### Finding FE-07 — `rent.tsx` Fire-and-Forget Mutations, `'WIRE_TRANSFER'` Enum Crash & Wrong Metrics (`CRITICAL` / `CONFIRMED`)
- **Path / Route:** `expo/src/app/(tabs)/rent.tsx:357-519, 682-692, 884-892, 905-918, 1763-1799`
- **Evidence:**
  1. `POST /api/v1/payments` (`L684-692`) omits `invoiceId` and uses `.catch(() => {})` without checking `res.ok`, showing a receipt even if rejected.
  2. `L682` maps `"Wire Transfer"` -> `'WIRE_TRANSFER'`, which is **invalid** in Prisma `PaymentMethod` enum (`ACH_BANK_TRANSFER | CREDIT_CARD | AUTO_PAY | CHECK | CASH`) -> backend HTTP `500`!
  3. `POST /api/v1/invoices` (`L884-892`) ignores `!res.ok` with `.catch(() => {})`.
  4. `collectedTodayTotal` and `monthlyCollectedTotal` (`L905-918`) compute identical `paymentsList.reduce(...)` without filtering by date.
  5. `handleRunAutoBillingCron` & `handleRunLateFeeRulesEngine` (`L357-519`) mutate local UI with hardcoded `'John Doe'` / `$50` without backend calls.
- **Expected Behavior:** Valid `PaymentMethod` enums, checked `res.ok`, `invoiceId` passed on invoice payments, accurate date-filtered metrics, and backend-backed billing actions.
- **Actual Behavior:** Wire transfers 500 silently, invoices stay `PENDING` on backend, and "Collected Today" equals all-time payments.
- **Business Impact:** Corrupted rent ledger and unrecorded failed payments.
- **Recommended Fix:** Replace `'WIRE_TRANSFER'` with `'ACH_BANK_TRANSFER'`, await `res.ok`, send `invoiceId`, and filter KPI sums by date.

### Finding FE-08 — `TenantPortal.tsx` Simulated Rent Payment & Fake Uploads (`CRITICAL` / `CONFIRMED`)
- **Path / Route:** `expo/src/components/wll/TenantPortal.tsx:1154-1235, 1401-1573, 1839-1847, 4155-4382`
- **Evidence:** `handlePayRentSubmit` simulates payment via `setTimeout` (`2.6s`) on hardcoded `1850`, generating fake receipt `RCP-...-ZTR` without calling `POST /api/v1/payments` (which `BillingController` forbids `TENANT` from calling). `handlePickFile`/`handleUploadSubmit` simulate 5 fake files; messages and parking permits are local-only; `renderDashboardPage` hardcodes `'Monthly Rent Notice • Unit 202'` (`$1,850.00`), 6-month chart (`$18,500 YTD`), and `'68%'` lease progress.
- **Expected Behavior:** Tenant rent payments call a dedicated authenticated tenant payment flow (or clearly labeled payment quote/request), uploads post multipart to `/documents/upload`, and dashboard displays `/leases`/`/invoices`/`/payments`.
- **Actual Behavior:** Tenants receive fake payment confirmations that never persist to MySQL.
- **Business Impact:** False rent-paid confirmations with `$0` persisted.
- **Recommended Fix:** Bind Dashboard KPIs to fetched `/leases`/`/invoices`/`/payments`, wire uploads/messages to `/documents/upload` and `/communications`, and add a backend tenant-safe payment endpoint (`@Roles('PROPERTY_MANAGER', 'TENANT')`).

### Finding FE-09 — `OwnerPortal.tsx` Mock Statements, Charts & Hardcoded `0` Maintenance (`HIGH` / `CONFIRMED`)
- **Path / Route:** `expo/src/components/wll/OwnerPortal.tsx:149-451, 912-921, 1014-1035, 1115-1155, 2695, 2978-3097, 7114+`
- **Evidence:** Line `2695` hardcodes `activeMaintenanceOrders = 0`; `INITIAL_STATEMENTS` (`$7,000`), `INITIAL_DISTRIBUTIONS` (`DIST-2026-001`), `INITIAL_MAINTENANCE`, `INITIAL_DOCUMENTS`, `CHART_DATA_6M`/`1Y`/`YTD`, and `channelMessages` are static mocks; `filteredStoreProps` (`1014-1035`) falls back to **all** `storeProperties` if name match returns empty; `POST /properties` (`2328`) sends space-separated enums (`'MULTI FAMILY'`) relying on backend normalization.
- **Expected Behavior:** Owner maintenance, statements, documents, and messages fetch from scoped APIs (`/maintenance`, `/billing/owner-summary`, `/documents`, `/communications`) with zero cross-portfolio fallback.
- **Actual Behavior:** Owner sees zero active maintenance and hardcoded financial charts/statements regardless of DB data.
- **Recommended Fix:** Remove hardcoded datasets, wire `/maintenance` and `/documents` calls, and drop unrestricted `storeProperties` fallback.

### Finding FE-10 — Mock & Silent-Fail Gaps in `tenants.tsx`, `dashboard.tsx`, `maintenance.tsx`, `communications.tsx`, `reports.tsx`, `profile.tsx`, `more.tsx`, `forgot-password.tsx` (`HIGH` / `CONFIRMED`)
- **Paths & Evidence:**
  - `tenants.tsx:511-524`: `DELETE /tenants/:id` swallows errors & deletes locally; `L2794-2815` Resident Portal service request is local-only.
  - `dashboard.tsx:49-92, 140-290, 491-552, 1050, 1289, 1316, 1339-1479`: SuperAdmin `createCompany`/`toggleCompanyStatus`/`cascadeDelete` are local-only; PM bottom KPIs (`$135,000`, `93%`, `+4.2%`, `92% Active`, `DRILLDOWN_DATASETS`) and WhatsApp/Renewal reminders are hardcoded mocks.
  - `maintenance.tsx:225-262, 626-640, 919-924, 1307`: `Violations & Code` uses `INITIAL_VIOLATIONS` (never fetches `/maintenance/inspections`); `handleSyncDob`, staff status toggle, and ticket delete are local-only.
  - `communications.tsx:53, 231, 519, 594`: `L231` skips `setConversations` when `data.conversations` is `[]`, leaving fake `INITIAL_CONVERSATIONS` ("Sarah Jenkins") visible; call/attachment buttons are fake alerts.
  - `reports.tsx:40-185, 283-285, 745-765, 1149-1220, 1363`: Report card headers (`$8,000.00`, `100% On-Time`) are hardcoded; `catch` is silent; Export History download button is a fake alert.
  - `profile.tsx:152-154`: Saves new profile to `AsyncStorage` **before** `PATCH /auth/me` responds; `more.tsx`: 17+ stub modals (`42` units, `148` tenants) with fake alerts; `forgot-password.tsx`: mock stub; `signup.tsx:262`: collects `unitCode` without sending it.

---

## 3. Complete Screen & API Coverage Inventory

All 114+ active/legacy API invocations across `expo/src/` resolve to existing `/api/v1/...` backend endpoints **except**:
- Mock-only features with zero backend calls (`forgot-password.tsx`, `ai-assistant.tsx`, `more.tsx` 17 modals, `TenantPortal.tsx` rent payment simulator & native file upload, `maintenance.tsx` `Violations & Code` & DOB sync, `notifications.tsx` single-item toggle/delete).
- Runtime mismatch (`rent.tsx:682` `'WIRE_TRANSFER'` enum; `properties.tsx:109` PM calling `/users` expecting owners/PMs; `properties.tsx:543` PM sending `ownerId` on `POST /properties`; `StaffPortal.tsx:793` sending `'CANCELLED'` work-order status; `api.ts:132` mobile `WebBrowser` missing Bearer auth).

For the full line-by-line API request/response matrix, see [FRONTEND_BACKEND_DATABASE_FLOW_MATRIX.md](file:///c:/Users/abc/Desktop/yashwant%20projects/property-app/backend/docs/FRONTEND_BACKEND_DATABASE_FLOW_MATRIX.md).
