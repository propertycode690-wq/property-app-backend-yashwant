# Five-Role Navigation, Security & Isolation Regression Report

**Roles Covered:** `SUPER_ADMIN`, `OWNER`, `PROPERTY_MANAGER`, `STAFF`, `TENANT`  
**Legacy Routes Removed:** `/admin`, `/owner`, `/staff`, `/tenant`, `/staff/*`, `/invoices`, `/payments`, `/rent-ledger`

---

## 1. Login & Demo Portal Verification

In [login.tsx](file:///c:/Users/abc/Desktop/yashwant%20projects/property-app/expo/src/app/(auth)/login.tsx#L46-L102):
- **Role Order Verified:** `super_admin` -> `owner` -> `property_manager` -> `tenant` -> `staff`.
- **Route Target:** All `primaryUrl` fields resolve to `'/(tabs)/dashboard'` and `handleSignIn` navigates using `{ pathname: '/(tabs)/dashboard', params: { role: roleToUse } }`. Deleted legacy redirect wrappers (`/admin`, `/owner`, `/staff`, `/tenant`) are no longer needed or called.
- **Logout Verified:** [GlobalNavigationDrawer.tsx](file:///c:/Users/abc/Desktop/yashwant%20projects/property-app/expo/src/components/wll/GlobalNavigationDrawer.tsx#L107-L114) calls `roleStore.logout()` ([roleStore.ts](file:///c:/Users/abc/Desktop/yashwant%20projects/property-app/expo/src/store/roleStore.ts#L132-L150)), clearing `@whatslandlord_access_token` and `@whatslandlord_user` from both `AsyncStorage` and `window.localStorage`, resetting portal menus, and replacing navigation to `/(auth)/login`.

---

## 2. Five-Role UI Navigation & Backend Guard Matrix

| Role | Tabs Visible (`(tabs)/_layout.tsx`) | Drawer Menus (`ROLE_ALLOWED_MENUS` vs Actual `canViewDrawerItem`) | Portal Component / Primary APIs | Backend Security & Owner Isolation |
|---|---|---|---|---|
| **SUPER_ADMIN** | `Dashboard`, `More` (`properties`, `rent`, `tenants` hidden via `href: null`) | Intended: `Overview`, `Owners`, `Settings`. **Actual:** Also sees `Communications` due to `L82-84` bypass! | `SuperAdminDashboardView`, `/owners` (`GET/POST/PATCH/DELETE /api/v1/users`), `/settings` | Platform aggregate (`billing/superadmin-summary`) + `OWNER` management (`UsersController` + `UsersService` enforces `SUPER_ADMIN -> OWNER` creation only). |
| **OWNER** | `Home` (`dashboard`), `Properties`, `Rent`, `Tenants` (`OwnerPortalContent`), `More` | Intended: `Overview`, `Properties`, `Owners`, `Communications`, `Documents`, `Reports`. **Actual:** Also sees `Settings` (`L82-84`). `Owners` menu switches to `'My Payouts'` | `OwnerPortalContent` (`/billing/owner-summary`, `/properties`, `/billing/audit-ledger`, `/properties/:id/assign-manager`) | Strict Owner Isolation verified in backend Jest suites (`p07-owner-isolation-security.spec.ts` & `p08-phase2-security-regression.spec.ts`): OWNER A cannot read/mutate OWNER B properties, units, leases, invoices, payments, expenses, maintenance, or documents. `OWNER` can only create `PROPERTY_MANAGER` in own company. Note: `SettingsController` permits `OWNER` on `PUT /api/v1/settings`. |
| **PROPERTY_MANAGER** | `Dashboard`, `Properties`, `Rent`, `Tenants`, `More` | All RBAC-permitted operational modules including `Expenses & Bills` (`/expenses`) | Full PM suite across tabs + `/leasing`, `/maintenance`, `/expenses`, `/documents`, `/reports`, `/communications`, `/settings` | Scoped by company & assigned properties; creates `TENANT` and `STAFF` only. Cannot access `/owners` (redirected to dashboard). |
| **STAFF** | `Dashboard`, `My Tasks` (`properties`), `Completed` (`rent`), `Profile` (`tenants`), `More` | Intended: `Overview`, `Maintenance`, `Communications`. **Actual:** Also sees `Settings` (`L82-84`). | `StaffPortalContent` (`/maintenance/work-orders`, `/maintenance/assigned-properties`, `/auth/me`) | Restricted to assigned properties & work orders (`MaintenanceController` + service scoping); blocked from financial, leasing, tenant CRUD, and user management endpoints (`HTTP 403`). |
| **TENANT** | `Home` (`dashboard`), `Lease` (`properties`), `Payments` (`rent`), `Profile` (`tenants`), `More` | Intended: `Overview`, `Rent & Payments`, `Maintenance`, `Documents`, `Communications`. **Actual:** Also sees `Settings` (`L82-84`). | `TenantPortalContent` (`/leases`, `/invoices`, `/payments`, `/maintenance`, `/tenants/me`, `/tenants/services/gate-passes`) | Restricted to own tenancy (`tenantId`/user scoping on leases, invoices, payments, gate passes, maintenance, documents). Blocked from PM/Owner/Staff operational routes (`HTTP 403`). |

---

## 3. Navigation & Access Control Gaps Identified

1. **`GlobalNavigationDrawer.tsx:82-84` — Early return bypasses `ROLE_ALLOWED_MENUS` [MEDIUM]:**
   - `if (id === 'Settings' || id === 'Communications') { return true; }` runs BEFORE `const allowedForRole = ROLE_ALLOWED_MENUS[role];`.
   - Impact: `SUPER_ADMIN` sees `Communications` in the drawer even though `ROLE_ALLOWED_MENUS.super_admin` is `['Overview', 'Owners', 'Settings']`. Likewise `OWNER`, `TENANT`, and `STAFF` see `Settings` in the drawer despite `'Settings'` being omitted from their `ROLE_ALLOWED_MENUS`.
2. **Missing Frontend Direct-URL Role Guards on Standalone Screens [MEDIUM]:**
   - Protected cleanly: `/owners` (`owners.tsx:138-140` redirects non-`super_admin`), `/expenses` (`expenses.tsx:168-170` redirects non-`property_manager`), `/maintenance` (`maintenance.tsx:2314-2349` redirects `super_admin` and switches portals for `tenant`/`staff`/`owner`).
   - **Unprotected by frontend `<Redirect>` if visited directly via URL:** `/leasing` (`leasing.tsx`), `/documents` (`documents.tsx`), `/reports` (`reports.tsx`), `/settings` (`settings.tsx`), `/communications` (`communications.tsx`), and `/property/[id]` (`property/[id].tsx`). Backend `@Roles` guards still return `HTTP 403` to prevent unauthorized API data exposure, but the UI mounts unauthorized screen shells first.
3. **Deleted Legacy Routes Verification:** All `14` deleted routes (`admin`, `owner`, `staff`, `tenant`, `staff/*`, `invoices`, `payments`, `rent-ledger`, `ai-assistant`, `splash`, `onboarding`) have **0** remaining callers in tabs, drawer, `more.tsx`, `OwnerPortal.tsx`, `StaffPortal.tsx`, or `TenantPortal.tsx`.
