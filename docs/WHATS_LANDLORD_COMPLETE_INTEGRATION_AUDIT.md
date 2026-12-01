# WHATS LANDLORD — COMPLETE FRONTEND, BACKEND & DATABASE INTEGRATION AUDIT

**Date:** 2026-11-30  
**Mode:** STRICT READ-ONLY END-TO-END SYSTEM AUDIT (No code, dependencies, schemas, DB records, or Git state modified)  
**Verdict:** **`B. PARTIALLY INTEGRATED — MAJOR GAPS REMAIN`**

---

## 1. Executive Summary

WhatsLandlord now has a running **NestJS + Prisma + MySQL/MariaDB** backend on port `3000` (`GET /api/v1/health` → `200 OK`, `database.status: "connected"`) and an **Expo** frontend (`expo/`) with 7 screens partially or fully wired to `/api/v1/*`. However, the system is **partially integrated** with major security, data-isolation, and module gaps:

- **What is Working:** Health check, JWT login/register (`bcryptjs`), Properties & Units CRUD, Tenants CRUD, Documents list/upload, Notifications feed/read-all, and Payments list hydration, plus server-side integer-cents financial helpers (`financial-calculator.ts`).
- **Critical Gaps Found:**
  1. **Multi-Tenant Isolation Bypass (P0):** `TenantsService.findAll(companyId)` declares `companyId` as an unused parameter (`tenants.service.ts:14`) and returns **all tenants across all companies**. Furthermore, `RolesGuard` and `CompanyScopeGuard` remain placeholders (`return true`), and several controllers trust `@Query('companyId')` before `user.companyId`.
  2. **Public Privilege Escalation (P0):** `POST /api/v1/auth/register` (`register.dto.ts:17-19`) accepts any `UserRole` (including `SUPER_ADMIN` / `ADMIN`) from unauthenticated callers.
  3. **Hardcoded JWT Fallback Secret & Missing Token Lifecycle (P0):** `auth.module.ts:21-22` and `jwt.strategy.ts:23` fall back to a hardcoded string literal `'whatslandlord_dev_jwt_secret_key_2026_super_secure'`, use `7d` tokens instead of `15m` access + rotated refresh tokens, store tokens in unencrypted `AsyncStorage`, and use `bcryptjs` instead of approved `Argon2id`.
  4. **Failing E2E & Lint Suites (P1):** `npm run test:e2e` fails (`@nestjs/jwt` ESM transform error), and `npm run lint:check` fails with `188` problems (`8` errors, `180` warnings).
  5. **15+ Frontend Screens Still Mock/Local (P2):** `leasing.tsx`, `maintenance.tsx`, `settings.tsx`, `reports.tsx`, `communications.tsx`, `OwnerPortal`, `TenantPortal`, `StaffPortal`, `CollectionPortal`, and all 6 legacy stores (`pmStore`, `mockData`, `invoicesStore`, `ledgerStore`, `paymentsStore`, `collectionProfileService`) still operate on local/mock data.

---

## 2. Git Safety Findings

| Item | Verified State |
|---|---|
| **Root Branch & Remote** | `main` → `origin` `https://github.com/choudharyyashu/property-app.git` |
| **Recent Commits** | `a254fa7 uiidd`, `528f9a4 uii`, `58c0575 feat: complete technical audit, MySQL integration, auth, properties, units, and tenants modules`, `2440938 Add Expo frontend source code to monorepo`, `ae9743d ii` |
| **Nested `expo/.git`** | `False` (Expo was merged into the root monorepo in `2440938`) |
| **Merge / Rebase / Lock State** | All `False` (no active merge, rebase, cherry-pick, or `index.lock`) |
| **Uncommitted / Untracked Files** | `M backend/src/modules/billing/billing.controller.ts`, `M backend/src/modules/billing/billing.service.ts`, `?? backend/src/modules/billing/financial-calculator.ts`, `?? backend/src/modules/billing/financial-calculator.spec.ts` |

---

## 3. Frontend Architecture Findings (`expo/`)

- **Runtime & Navigation:** Expo `~58.0.20`, Expo Router `~58.0.27`, React `19.3.0`, React Native `^0.88.1`, TypeScript `~6.0.3`, NativeWind `^4.1.23`.
- **API Client (`expo/src/config/api.ts`):** Centralized `getApiBaseUrl()`, `apiUrl()`, `apiFetch()`, and `isNetworkOrTimeoutError()`. Reads `EXPO_PUBLIC_API_URL` or `Constants.expoConfig.hostUri` (`192.168.x.x:3000` on LAN, `10.0.2.2:3000` on Android emulator), attaches `Authorization: Bearer <token>` from `AsyncStorage` (`@whatslandlord_access_token`), and enforces an `8000ms` timeout.
- **Legacy Disconnected Stores (Verified Current Status — 0 `fetch` / `apiFetch` / `axios` calls):**
  - `src/store/pmStore.ts` (`@wll_pm_store_v1`) — still local/AsyncStorage pub/sub store; hydrated on mount only by `properties.tsx` and `tenants.tsx`.
  - `src/data/mockData.ts` — static mock arrays.
  - `src/data/invoicesStore.ts` — in-memory mock store.
  - `src/data/ledgerStore.ts` — in-memory mock store.
  - `src/data/paymentsStore.ts` (`@whatslandlord_payments_records_v1`) — local AsyncStorage store.
  - `src/services/collectionProfileService.ts` — local SHA-256 + hardcoded password backdoors (`password123`, `admin123`, `collection123`).
- **Token Storage:** Uses `@react-native-async-storage/async-storage` (unencrypted). `expo-secure-store` is **not** installed.

---

## 4. Backend Architecture Findings (`backend/`)

- **Core:** NestJS `11`, Prisma `6.19.3` (`provider = "mysql"`), `helmet`, strict `ValidationPipe`, `GlobalExceptionFilter` (`APP_FILTER`), `LoggingInterceptor` (`APP_INTERCEPTOR`), `createCorsOptions()`.
- **Active Modules in `AppModule`:** `DatabaseModule`, `HealthModule`, `UsersModule`, `AuthModule`, `PropertiesModule`, `TenantsModule`, `LeasesModule`, `MaintenanceModule`, `DocumentsModule`, `NotificationsModule`, `SettingsModule`, `BillingModule`.

### Backend API Inventory

| Module | Endpoint(s) | Methods | Controller | Service | Prisma Query | Status |
|---|---|---|---|---|---|---|
| **Health** | `/api/v1/health` | `GET` | Yes | `PrismaService` | `SELECT 1` | **Fully Implemented** |
| **Auth** | `/api/v1/auth/{login,register,me}` | `POST`, `GET` | Yes | Yes | `user`, `company` | **Partially Implemented** (`bcryptjs`, no refresh/logout/reset) |
| **Properties** | `/api/v1/properties`, `/properties/:id`, `/properties/:id/units`, `/properties/units/:unitId` | `GET, POST, PATCH, DELETE` | Yes | Yes | `property`, `propertyUnit`, `company` | **Partially Implemented** (missing `RolesGuard` & `:id` company check) |
| **Tenants** | `/api/v1/tenants`, `/tenants/:id` | `GET, POST, PATCH, DELETE` | Yes | Yes | `tenant`, `user`, `lease` | **Partially Implemented** (`findAll` ignores `companyId`!) |
| **Leases** | `/api/v1/leases`, `/leases/:id` | `GET, POST, PATCH, DELETE` | Yes | Yes | `lease`, `propertyUnit`, `tenant` | **Implemented (No E2E/Frontend)** |
| **Maintenance** | `/api/v1/maintenance`, `/maintenance/:id`, `/maintenance/:id/work-orders` | `GET, POST, PATCH` | Yes | Yes | `maintenanceRequest`, `workOrder` | **Implemented (No E2E/Frontend)** |
| **Documents** | `/api/v1/documents`, `/documents/:id` | `GET, POST, DELETE` | Yes | Yes | `storedDocument` | **Partially Implemented** (metadata only, no S3/R2 presigned upload) |
| **Notifications** | `/api/v1/notifications`, `/notifications/read-all`, `/notifications/:id/read` | `GET, PATCH` | Yes | Yes | `notification` | **Implemented (No Push/Email)** |
| **Settings** | `/api/v1/settings` | `GET, PUT` | Yes | Yes | `company`, `companySetting` | **Implemented (No Frontend)** |
| **Billing** | `/api/v1/invoices`, `/invoices/:id/late-fee-preview`, `/payments`, `/payments/quote`, `/billing/owner-summary` | `GET, POST` | Yes | Yes | `rentInvoice`, `rentPayment`, `workOrder`, `companySetting` | **Partially Implemented** (pending 15 client financial rules & Stripe) |

---

## 5. Frontend-to-Backend Connectivity Findings

| Frontend Feature | API Endpoint | Method | Backend Route Exists? | DB Connected? | Status |
|---|---|---|---|---|---|
| Login (`(auth)/login.tsx`) | `/api/v1/auth/login` | `POST` | Yes | Yes (`users`) | **Working** (with offline demo fallback) |
| Signup (`(auth)/signup.tsx`) | `/api/v1/auth/register` | `POST` | Yes | Yes (`users`, `companies`) | **Working** (with offline demo fallback) |
| Properties & Units (`(tabs)/properties.tsx`) | `/api/v1/properties/*` | `GET, POST, PATCH, DELETE` | Yes | Yes (`properties`, `property_units`) | **Working** |
| Tenants (`(tabs)/tenants.tsx`) | `/api/v1/tenants/*` | `GET, POST, PATCH, DELETE` | Yes | Yes (`tenants`, `leases`) | **Working** *(cross-company leak in `findAll`)* |
| Rent Payments List (`(tabs)/rent.tsx`) | `/api/v1/payments` | `GET` | Yes | Yes (`rent_payments`) | **Partially Working** (read hydration only; invoice/payment creation still local) |
| Documents (`documents.tsx`) | `/api/v1/documents` | `GET, POST` | Yes | Yes (`stored_documents`) | **Working** (metadata only; mock file URL) |
| Notifications (`notifications.tsx`) | `/api/v1/notifications`, `/read-all` | `GET, PATCH` | Yes | Yes (`notifications`) | **Working** |
| All Other Screens (`leasing`, `maintenance`, `settings`, `reports`, `communications`, `Owner/Tenant/Staff/Collection Portals`, `forgot-password`) | — | — | Partial (`leases`, `maintenance`, `settings`) / Missing | No | **Not Connected (Local/Mock)** |

---

## 6. MySQL Connectivity Findings

- **Prisma Provider:** `provider = "mysql"` in `backend/prisma/schema.prisma:9` (13 models + `_health_checks`).
- **Live Non-Destructive Verification:** `GET http://localhost:3000/api/v1/health` returned `200 OK` with `{"status":"ok","database":{"status":"connected","type":"MySQL 8.0+ (InnoDB)"}}`.
- **Financial Precision:** `DECIMAL(10,2)` / `DECIMAL(12,2)` used on monetary columns; integer-cents math implemented in `financial-calculator.ts`.
- **Isolation Readiness:** `company_id` exists on `users`, `properties`, `company_settings`, `stored_documents`, but `tenants` lacks a direct `company_id` column and relies on `leases` (so unleased tenants cannot be company-scoped!).

---

## 7. Module-Wise Integration Matrix

| # | Module | Frontend Screen | Frontend Data Source | Backend Endpoint | Prisma Model | Status |
|---|---|---|---|---|---|---|
| 1 | Authentication | `(auth)/login.tsx`, `signup.tsx`, `forgot-password.tsx` | `apiFetch` + demo fallback | `/auth/login`, `/register`, `/me` | `User`, `Company` | **Partially Integrated** |
| 2 | User Management | `profile.tsx`, `settings.tsx` | Local state / `roleStore` | `UsersService` (internal only) | `User` | **Missing Endpoints** |
| 3 | Company Management | `(tabs)/dashboard.tsx` (SuperAdmin) | Local `INITIAL_SAAS_COMPANIES` | None | `Company` | **UI/Mock Only** |
| 4 | Role & Permissions | `GlobalNavigationDrawer.tsx`, `CompanySettings.tsx` | `roleStore` (client-side) | Placeholder `RolesGuard` | None (`UserRole` enum) | **Placeholder / Insecure** |
| 5 | Properties | `(tabs)/properties.tsx`, `property/[id].tsx` | `apiFetch` + `pmStore` (`property/[id]` uses `mockData`) | `/properties` | `Property` | **Partially Integrated** |
| 6 | Buildings | `(tabs)/properties.tsx` | Merged into `Property` | None separate | `Property` | **Merged into Properties** |
| 7 | Units | `(tabs)/properties.tsx` | `apiFetch` + `pmStore` | `/properties/:id/units`, `/units/:unitId` | `PropertyUnit` | **Connected** |
| 8 | Owners | `OwnerPortal.tsx`, `owner.tsx` | Local state + `pmStore` | `/billing/owner-summary` (partial) | None (`UserRole.OWNER` only) | **UI/Mock Only** |
| 9 | Tenants | `(tabs)/tenants.tsx` | `apiFetch` + `pmStore` | `/tenants` | `Tenant` | **Connected (Isolation Bug)** |
| 10 | Leases | `leasing.tsx`, `LeasingModule.tsx` | Local state | `/leases` | `Lease` | **Backend Ready / UI Mock** |
| 11 | Leasing Applications | `leasing.tsx`, `LeasingModule.tsx` | Local state | None | None | **UI/Mock Only** |
| 12 | Rent Collection | `(tabs)/rent.tsx`, `CollectionPortal.tsx` | `pmStore` + `paymentsStore` | `/payments` (GET wired) | `RentPayment` | **Partially Integrated** |
| 13 | Invoices | `(tabs)/rent.tsx`, `invoices.tsx`, `TenantInvoicesModule` | `pmStore` + `invoicesStore` | `/invoices` | `RentInvoice` | **Backend Ready / UI Mock** |
| 14 | Payments | `(tabs)/rent.tsx`, `payments.tsx`, `CollectionPaymentsModule` | `paymentsStore` + `apiFetch` (GET) | `/payments`, `/payments/quote` | `RentPayment` | **Partially Integrated** |
| 15 | Financial Ledger | `(tabs)/rent.tsx`, `rent-ledger.tsx`, `RentLedgerModule` | `pmStore` + `ledgerStore` | None | None | **UI/Mock Only** |
| 16 | Owner Disbursements | `OwnerPortal.tsx` | Local state (`12%` hardcoded) | `/billing/owner-summary` | None | **Partial Backend / UI Mock** |
| 17 | Maintenance | `maintenance.tsx`, `TenantPortal.tsx` | Local state | `/maintenance` | `MaintenanceRequest` | **Backend Ready / UI Mock** |
| 18 | Work Orders | `maintenance.tsx`, `StaffPortal.tsx` | Local state | `/maintenance/:id/work-orders` | `WorkOrder` | **Backend Ready / UI Mock** |
| 19 | Inspections | `maintenance.tsx`, `LeasingModule.tsx` | Local state | None | None | **UI/Mock Only** |
| 20 | Documents | `documents.tsx` | `apiFetch` + local fallback | `/documents` | `StoredDocument` | **Partially Integrated (No S3)** |
| 21 | Notifications | `notifications.tsx`, `BrandHeader.tsx` | `apiFetch` + local (`BrandHeader` static) | `/notifications` | `Notification` | **Partially Integrated** |
| 22 | Reports | `reports.tsx` | `mockData.ts` | None | None | **UI/Mock Only** |
| 23 | Tenant Communication | `communications.tsx` | Local state | None | None | **UI/Mock Only** |
| 24 | Dashboard & Analytics | `(tabs)/dashboard.tsx`, `collection-dashboard.tsx` | Hardcoded KPIs + `pmStore` | None | — | **UI/Mock Only** |

---

## 8. Authentication & Security Audit

| Control | Classification | Verified Evidence |
|---|---|---|
| Registration | **PARTIALLY IMPLEMENTED** | `POST /api/v1/auth/register` hashes password, but `register.dto.ts:17-19` allows arbitrary `UserRole` (including `SUPER_ADMIN`). |
| Login | **IMPLEMENTED AND VERIFIED** | `POST /api/v1/auth/login` verifies password hash and returns JWT. |
| Argon2id Hashing | **MISSING** | `auth.service.ts:9` uses `bcryptjs` (`saltRounds: 10`), not `argon2id`. |
| JWT Access Token Validation | **IMPLEMENTED AND VERIFIED** | `JwtAuthGuard` + `JwtStrategy` validate Bearer token on all non-`@Public()` routes (`401` verified). |
| Refresh Token Rotation | **MISSING** | Only single `7d` JWT issued (`auth.module.ts:25`); no refresh table/endpoint. |
| Logout & Revocation | **MISSING** | No `/auth/logout` or token revocation list. |
| Session Expiry / Refresh | **MISSING** | Frontend `apiFetch` does not handle `401` token refresh or auto-logout. |
| Password Reset | **MISSING** | `forgot-password.tsx` is UI-only; no backend endpoint. |
| Role-Based Access Control | **PLACEHOLDER** | `roles.guard.ts:16,26` logs warning and returns `true`. |
| Company-Level Isolation | **PLACEHOLDER / BROKEN** | `company-scope.guard.ts` returns `true`; `TenantsService.findAll` ignores `companyId`; `:id` endpoints lack ownership checks. |
| Input Validation | **IMPLEMENTED AND VERIFIED** | Global `ValidationPipe` (`whitelist: true`, `forbidNonWhitelisted: true`). |
| Rate Limiting | **MISSING** | `@nestjs/throttler` not installed. |
| CORS & Helmet | **IMPLEMENTED AND VERIFIED** | `helmet()` + strict `createCorsOptions()` in `main.ts` (`4` unit tests pass). |
| Error Sanitization | **IMPLEMENTED AND VERIFIED** | `GlobalExceptionFilter` registered via `APP_FILTER` (`2` unit tests pass). |
| Secret Management | **PARTIALLY IMPLEMENTED** | `.env` gitignored, but `auth.module.ts:22` & `jwt.strategy.ts:23` contain hardcoded fallback JWT secret. |

---

## 9. Data Flow & Consistency Analysis

- **Login / Signup:** `Form -> apiFetch('/api/v1/auth/login') -> AuthController -> AuthService -> Prisma -> MySQL -> JWT saved in AsyncStorage -> roleStore -> Dashboard`. *(Works; falls back to demo mode on timeout/network failure).*
- **Create Property / Unit:** `Form -> apiFetch('/api/v1/properties') -> PropertiesController (JwtAuthGuard) -> PropertiesService -> Prisma -> MySQL -> pmStore`. *(Works when authenticated; `property/[id].tsx` still reads `mockData.ts`).*
- **Add Tenant:** `Form -> apiFetch('/api/v1/tenants') -> TenantsController (JwtAuthGuard) -> TenantsService -> Prisma -> MySQL -> pmStore`. *(Works, but `GET /tenants` leaks across companies).*
- **Create Lease / Maintenance / Record Payment / Upload Document:** Backend endpoints exist, but frontend `leasing.tsx`, `maintenance.tsx`, and `(tabs)/rent.tsx` mutations still stop at local `useState` / `pmStore` instead of calling `POST` APIs (except `documents.tsx` metadata `POST`).

---

## 10. Role-Wise Access Matrix & Gaps

- **Client-Side Role Switching:** `GlobalNavigationDrawer.tsx` and `profile.tsx` still allow `roleStore.setRole(...)` switching in the UI without re-authentication.
- **Backend Enforcement:** `JwtAuthGuard` verifies authentication, **but `RolesGuard` is a placeholder (`return true`)**, meaning any authenticated `TENANT` or `STAFF` JWT can currently call `POST/DELETE /api/v1/properties`, `/tenants`, `/leases`, `/settings`, `/invoices`, `/payments`.

---

## 11. Environment & Deployment Readiness

- **Frontend Reachability:**
  - Web (`localhost:8081` → `localhost:3000`): Works (CORS configured in `.env.example`).
  - Android Emulator (`10.0.2.2:3000`): Works via `getApiBaseUrl()`.
  - Physical Android Device: Works on same LAN via `Constants.expoConfig.hostUri` **only if Windows Firewall allows port `3000`** (fails with timeout under `--tunnel` unless `EXPO_PUBLIC_API_URL` is set).
  - Production: Requires `EXPO_PUBLIC_API_URL` (HTTPS) and `NODE_ENV=production` + explicit `CORS_ORIGINS`.

---

## 12. Verification & Test Results

| Suite / Check | Command | Result | Details |
|---|---|---|---|
| Backend TypeScript | `npx tsc --noEmit` | **PASSED** | `exit 0` |
| Backend Build | `npm run build` | **PASSED** | `exit 0` |
| Prisma Validate | `npx prisma validate` | **PASSED** | `exit 0` (`mysql` provider) |
| Backend Unit Tests | `npm test -- --no-coverage` | **PASSED** | `5 suites, 17 tests passed` |
| Backend E2E Tests | `npm run test:e2e` | **FAILED** | `exit 1` — Jest failed parsing `@nestjs/jwt/dist/index.js` (`SyntaxError: Cannot use import statement outside a module`) |
| Backend ESLint | `npm run lint:check` | **FAILED** | `exit 1` — `188 problems (8 errors, 180 warnings)` |
| Expo TypeScript | `npx tsc --noEmit` | **PASSED** | `exit 0` |
| Live HTTP + MySQL | `GET http://localhost:3000/api/v1/health` | **PASSED** | `200 OK` (`MySQL 8.0+ (InnoDB)` connected) |

---

## 13. Missing Items & Priority Classification

| ID | Priority | Module / File | Current Behavior | Expected Behavior & Fix |
|---|---|---|---|---|
| **INT-01** | **P0** | `TenantsService.findAll` (`tenants.service.ts:14`) & `Tenant` model | Ignores `companyId` and returns all tenants globally. | Add `companyId` to `Tenant` model and filter all tenant queries by `req.user.companyId`. |
| **INT-02** | **P0** | `RolesGuard` & `CompanyScopeGuard` (`src/common/guards/*.ts`) | Return `true` (placeholders); any authenticated user can mutate any resource. | Implement real role metadata checking (`@Roles()`) and `companyId` ownership verification on all `:id` routes. |
| **INT-03** | **P0** | `AuthService.register` (`register.dto.ts:17-19`) | Public `/auth/register` accepts any `UserRole` (`SUPER_ADMIN`, `ADMIN`). | Restrict public signup to `PROPERTY_MANAGER` (or invite-validated `OWNER`/`TENANT`). |
| **INT-04** | **P0** | `auth.module.ts:22`, `jwt.strategy.ts:23`, `auth.service.ts:9` | Hardcoded fallback JWT secret, `7d` token, `bcryptjs`, no refresh/logout, `AsyncStorage` token storage. | Require `JWT_SECRET` in env validation, switch to `Argon2id` + `15m` JWT + rotated refresh tokens + `expo-secure-store`. |
| **INT-05** | **P1** | `test/jest-e2e.json` & `npm run lint:check` | `test:e2e` fails on `@nestjs/jwt` ESM import; `lint:check` fails with 8 errors. | Fix Jest `transformIgnorePatterns` / module mapping and resolve all 8 ESLint errors. |
| **INT-06** | **P1** | `GlobalNavigationDrawer.tsx` & `profile.tsx` | Client-side `roleStore.setRole()` allows switching roles without re-auth. | Disable/hide role switcher in production builds; drive role solely from verified `/auth/me`. |
| **INT-07** | **P2** | `leasing.tsx`, `maintenance.tsx`, `settings.tsx`, `(tabs)/rent.tsx`, `Owner/Tenant/Staff/Collection` | Still use local state / 6 disconnected mock stores (`pmStore`, `mockData`, etc.). | Wire screens to `/leases`, `/maintenance`, `/settings`, `/invoices`, `/payments`, and remove duplicate stores. |
| **INT-08** | **P2** | Financial Ledger, Stripe, S3/R2, Forgot Password, Rate Limiting | Missing `financial_ledger_entries`, Stripe webhooks, presigned file uploads, password reset, `@nestjs/throttler`. | Implement after client sign-off on the 15 financial business rules. |
| **INT-09** | **P3** | `Reports`, `Communications`, `Inspections`, `Expo Push` | UI-only mock screens. | Implement backend modules and push notification pipeline. |

---

## 14. Recommended Implementation Sequence

1. **Immediate Security & Test Fix (P0/P1):** Fix `TenantsService` `companyId` filtering, implement `RolesGuard` + `CompanyScopeGuard`, lock down `register.dto.ts` role assignment, remove hardcoded JWT secret fallback, and fix `test:e2e` + ESLint errors.
2. **Auth Hardening (P0):** Upgrade to `Argon2id`, `15m` access + rotated refresh tokens, `/auth/logout`, `/auth/forgot-password`, `@nestjs/throttler`, and `expo-secure-store`.
3. **Wire Existing Backend Modules to Expo (P2):** Connect `leasing.tsx`, `maintenance.tsx`, `settings.tsx`, and `(tabs)/rent.tsx` mutations to the already-built backend endpoints.
4. **Financial & Ledger Rollout (P2 — After Client Sign-Off):** Finalize the 15 financial rules, add `financial_ledger_entries`, Stripe/ACH, and Owner disbursements.
5. **Remaining Modules & Production Hardening (P3):** S3/R2 presigned documents, Expo Push, Reports, Communications, and CI/CD.

---

## 15. Final Readiness Verdict

**Verdict: `B. PARTIALLY INTEGRATED — MAJOR GAPS REMAIN`**

**Evidence:** MySQL (`propertyappdb`), Prisma (`provider = "mysql"`), and NestJS `/api/v1` are live and verified (`GET /health` → `200 OK`), and `login`, `signup`, `properties`, `tenants`, `documents`, `notifications`, and `payments` (`GET`) are wired in `expo/`. However, **P0 security gaps** (placeholder `RolesGuard` & `CompanyScopeGuard`, cross-company tenant leak in `TenantsService.findAll`, public role escalation in `register`, hardcoded JWT fallback secret), **failing `test:e2e` & `lint:check`**, and **15+ mock-only frontend screens** prevent classifying the system as production-ready.

---

**STOPPED — Read-only audit complete. No code, dependencies, schemas, DB records, or Git state were modified. Waiting for your explicit approval before fixing any issues.**
