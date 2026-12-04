# DEAD CODE, DUPLICATE AND UNUSED DATA AUDIT

**Audit Date:** 2026-12-03  
**Mode:** STRICT READ-ONLY (`Verification method`: recursive import/route/DI/decorator analysis across `backend/`, `expo/`, and `backend/prisma/schema.prisma`)

---

## 1. Dead / Legacy Expo Screens, Modules, Stores & Assets (`INFO` / `LOW`)

### A. Unreachable or Legacy Expo Routes (`expo/src/app/`)

| File Path | Symbol(s) | Evidence | Dynamically Used? | Safe to Remove? |
|---|---|---|---|---|
| `expo/src/app/staff/dashboard.tsx`, `tasks.tsx`, `completed.tsx`, `profile.tsx` | `Staff*Route` | Redirect to `/(tabs)/*`; zero callers (comments only in `StaffPortal.tsx`). | File-based URL only; zero internal refs | **Yes** |
| `expo/src/app/admin.tsx`, `owner.tsx`, `staff.tsx`, `tenant.tsx` | `*Route` | Redirect stubs setting `roleStore` if unauthenticated. Never navigated to; only cited as string metadata in `login.tsx:52,63,74,85,96`. | String display metadata only | **Yes** (after updating `login.tsx` `primaryUrl` strings) |
| `expo/src/app/ai-assistant.tsx` | `AIAssistantScreen` | Wraps mock `AIAssistantContent`; drawer item at `GlobalNavigationDrawer.tsx:142-150` is commented out. | Declared in `_layout.tsx:49`, zero callers | **Yes** (with `_layout.tsx:49`) |
| `expo/src/app/invoices.tsx`, `payments.tsx`, `rent-ledger.tsx` | `*Route` | Legacy billing routes referencing each other circularly; never linked from any active tab/drawer. | Circular among 3 dead modules only | **Yes** |
| `expo/src/app/property/[id].tsx` | `PropertyDetailsScreen` | Declared in `_layout.tsx:47`; zero `router.push('/property/...')` callers. | None | **Conditional** (wire cards or remove) |
| `expo/src/app/splash.tsx`, `onboarding.tsx` | `BrandSplashScreen`, `OnboardingScreen` | Declared in `_layout.tsx:56-57`; `index.tsx` skips straight to `/(auth)/login`. Zero callers. | None | **Yes** |

### B. Dead Expo Components, Stores, Hooks & Assets

| Exact Path | Symbol(s) | Evidence | Safe to Remove? |
|---|---|---|---|
| `expo/src/components/wll/CollectionPaymentsModule.tsx` | `CollectionPaymentsModule` | 1,953 lines; imported only by unused `payments.tsx`. | **Yes** |
| `expo/src/components/wll/TenantInvoicesModule.tsx` | `TenantInvoicesModule` | 2,807 lines; imported only by unused `invoices.tsx`. | **Yes** |
| `expo/src/components/wll/RentLedgerModule.tsx` | `RentLedgerModule` | 2,306 lines; imported only by unused `rent-ledger.tsx`. | **Yes** |
| `expo/src/components/wll/AIAssistant.tsx` | `AIAssistantContent` | 311 lines mock Q&A; imported only by unused `ai-assistant.tsx`. | **Yes** |
| `expo/src/components/wll/TenantDashboard.tsx` | `TenantDashboardView` | 1,679 lines hardcoded mock; imported unused at `(tabs)/dashboard.tsx:20` & re-exported in `AllDashboards.tsx:16`. | **Yes** (clean imports first) |
| `expo/src/components/wll/FooterSection.tsx` | `FooterSection` | 192 lines; 0 imports across repo. | **Yes** |
| `expo/src/components/animated-icon*.tsx`, `animated-icon.module.css`, `external-link.tsx`, `hint-row.tsx`, `web-badge.tsx`, `ui/collapsible.tsx`, `themed-text.tsx`, `themed-view.tsx` | Expo starter template components | Zero imports from active screens; only self-referenced among starter files. | **Yes** |
| `expo/src/hooks/use-color-scheme*.ts`, `expo/src/hooks/use-theme.ts` | Theme starter hooks | Only imported by starter files above. | **Yes** |
| `expo/src/data/invoicesStore.ts`, `paymentsStore.ts`, `ledgerStore.ts`, `mockData.ts`, `expo/src/types/index.ts` | Legacy stores & mock datasets | Only consumed by dead billing modules / `FooterSection.tsx`. | **Yes** |
| `expo/src/constants/theme.ts` | `Colors`, `ThemeColor`, `CardShadow`, `Typography`, `Fonts`, `Spacing`, `BottomTabInset`, `MaxContentWidth` | Unused by WLL UI (only `FontFamilies` and `WLLColors` are active). | **Yes** (after starter removal) |
| `expo/src/assets/fonts/Nohemi-*.ttf` (4 files) | Duplicate fonts | `_layout.tsx` loads `../../assets/fonts/*` (`expo/assets/fonts/`); `src/assets/fonts/` is never loaded. | **Yes** |
| `expo/assets/images/` (17 starter/unused images) | `realestate-login-hero.jpg`, `skyscraper-login-hero.jpg`, `react-logo*.png`, `tabIcons/*.png`, `expo-*.png`, `logo-glow.png`, `tutorial-web.png` | Zero `require()` outside dead starter components. | **Yes** |
| `expo/whatslandlordapp.apk`, `expo/whatslandlordapp-latest.apk`, `expo/scripts/reset-project.js` | Build artifacts & template script | Checked-in APKs and scaffold wipe script. | **Yes** (gitignore APKs) |

### C. Dead Code Inside Active Files
- **`expo/src/components/wll/CompanySettings.tsx` (`MEDIUM`):** Retains ~25 unused state hooks, `SAAS_PLANS`, `TIER_FEATURES`, `TIERS`, `APPS`, `Usage`, `authorizeDelete` Master Password modal, `persistLateFeePolicy`, RBAC matrix states, and Payment/QuickBooks states from 6 retired tabs (`SETTINGS_TABS` now only renders 3 tabs), plus unused `SafeAreaView` import.
- **`expo/src/components/wll/dashboards/AllDashboards.tsx` (`LOW`):** `DashboardsHub` renders empty `<View />` because `dashboard.tsx:775` passes `hideSwitcher={true}` and renders portals directly.
- **`expo/src/app/(tabs)/more.tsx` (`MEDIUM`):** Contains 17+ static mock modals (`42` units, `148` tenants, `$7,000`) duplicating real backend screens.
- **`expo/src/app/(tabs)/rent.tsx` (`LOW`):** Unused `RESIDENT_OPTIONS` (`L55-64`) and `INITIAL_LEDGER_ENTRIES` (`L75`).
- **`expo/src/app/(tabs)/dashboard.tsx` (`LOW`):** Unused `TenantDashboardView` import (`L20`), `roleStore`/`pmStore` unused imports (`L22,29`), `INITIAL_SAAS_COMPANIES` (`L49-92` fake orgs).

---

## 2. Backend Dead Code, Unused DTOs & Unwired Endpoints

| Exact Path | Symbol / Scope | Evidence | Safe to Remove? |
|---|---|---|---|
| `backend/src/modules/billing/dto/create-invoice.dto.ts` | `CreateInvoiceDto` | Zero imports anywhere; stale field names (`tenant`, `totalAmount`); `BillingController` uses inline types. | **Yes** (replace inline controller types with proper DTOs) |
| `backend/src/modules/billing/dto/create-payment.dto.ts` | `CreatePaymentDto` | Zero imports anywhere; stale fields (`tenantName`, `paymentAmount`). | **Yes** (same as above) |
| `backend/src/modules/billing/financial-calculator.ts:134-147` | `calculateMoveOutSettlement` | Tested in `financial-calculator.spec.ts` only; never called by `BillingService`. | Hold if move-out feature is planned |
| `backend/src/common/pipes/index.ts`, `backend/src/modules/.gitkeep` | Placeholder files | Empty/comment-only. | **Yes** |
| `backend/src/app.module.ts:52-66` | Commented `Future Phase Modules` block | Modules already live under `BillingModule`, `LeasesModule`, etc. | **Yes** |
| **~30 Controller Endpoints Uncalled by Expo** | `packages` CRUD (4), `inspections` CRUD (4), `leasing/applications` write/approve/reject (6), `leasing/leads/:id` (2), `leasing/screenings/:id` (3), `invoices/:id/late-fee-preview`, `payments/quote`, `billing/dashboard`, `invoices/:id` (3), `payments/:id`, `tenants/:id`, `tenants/services/gate-passes/:id` (2), `maintenance/overview`, `maintenance/staff/assign` (`DELETE`), `maintenance/work-orders/:id` (`DELETE`), `maintenance/:id` (2), `properties/:id/units`, `leases/:id` (`GET`/`PATCH`), `documents` (`POST`/`DELETE`), `expenses/:id` (`GET`/`PATCH`), `communications/conversations` (`POST`) | Verified across all 114 Expo `apiFetch` calls. Tested in `p02`–`p08` Jest specs. | **Keep / Wire** (`packages`, `inspections`, `applications` approve/reject); remove `billing/dashboard` only alongside test updates |

---

## 3. Duplicate Workflows & Legacy Role Copy (`MEDIUM` / `INFO`)

- **Duplicate Workflows:**
  1. **Billing System Duplication:** Active `(tabs)/rent.tsx` + `pmStore` vs. orphaned `CollectionPaymentsModule` + `TenantInvoicesModule` + `RentLedgerModule` + `invoicesStore`/`paymentsStore`/`ledgerStore` (separate AsyncStorage caches, contradictory FIFO logic).
  2. **Leasing & Tenant Creation (3 paths):** `TenantsService.create` (creates User + Tenant + optional Lease), `LeasesService.create` (`POST /leases`), and local-only `pmStore` (`addUnit` / `assignTenantToUnit` / `more.tsx` stubs).
  3. **Staff Creation (2 backend paths):** `POST /api/v1/maintenance/staff` (called by Expo) vs `POST /api/v1/users` (`role: 'STAFF'`).
  4. **Tenant Dashboards & AI Assistants:** Active `TenantPortal.tsx` vs dead `TenantDashboard.tsx`; 3 separate local mock AI assistants (`AIAssistant.tsx`, `more.tsx` Modal 3, Resident AI Concierge).
- **Removed Role References (`ADMIN` / `COLLECTION`) & Stale UI Strings:**
  - Prisma schema & backend auth/guards are clean (`ADMIN`/`COLLECTION` appear **only** in defensive rejection checks in `auth.service.ts`, `jwt.strategy.ts`, `users.service.ts`, and security unit specs `p02`–`p08`, plus historical docs).
  - **Stale Expo copy needing cleanup (`LOW`):** `login.tsx:72` (`'Office Manager'`), `login.tsx:52,63,85,96` (`/admin`, `/owner`, `/staff`, `/tenant`), `maintenance.tsx` (`'SuperAdmin'`, `'Company Admin'`, `'Admin / Manager Dispatch'`, `'Tenant ➔ Admin ➔ Staff ➔ Owner'`), `dashboard.tsx:56,95,498` (`admin@divinerealestate.com`), `CompanySettings.tsx:266` (`master admin password`), `permissionsStore.ts:25` (`'AI Assistant'`), `more.tsx` comments (`ADMIN`).

---

## 4. Unused Dependencies, Scripts & Prisma Schema Elements

- **Unused `expo/package.json` dependencies:** `@expo/ui`, `expo-glass-effect`, `expo-device`, `expo-system-ui`, `caniuse-lite` (0 imports); `expo-symbols`, `react-native-reanimated`, `react-native-worklets` (starter components only); `nativewind` / `tailwindcss` (used on 1 element only); `expo/scripts/reset-project.js` script.
- **Unread / Unwritten Prisma Schema Elements:** `HealthCheck` (`_health_checks` model), `User.twoFactorActive`, `Property.amenities`, `PropertyUnit.floor`, `PropertyUnit.rentDueDay`, `Tenant.avatar` (0 src references); `Property.occupiedUnits` (fallback read only, never synced on lease CRUD); `User.avatar` (read on login, never written). `TODO`/`FIXME` scan across `backend/` & `expo/src/` returned **`0` matches**.
