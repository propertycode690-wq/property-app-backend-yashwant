# Phase 3.1 — Five-Role Drawer, Route Guard & Settings Security Report

---

## 1. Global Navigation Drawer Permission Matrix Fix

**Files:**
- `expo/src/utils/accessControl.ts`
- `expo/src/store/permissionsStore.ts`
- `expo/src/components/wll/GlobalNavigationDrawer.tsx`

### Original Issue
In `GlobalNavigationDrawer.tsx:82-84`, `canViewDrawerItem` executed:
```ts
if (id === 'Settings' || id === 'Communications') {
  return true;
}
```
This short-circuited before checking `ROLE_ALLOWED_MENUS[role]`, allowing `SUPER_ADMIN` to see `Communications` (not in `ROLE_ALLOWED_MENUS.super_admin`) and allowing `OWNER`, `TENANT`, and `STAFF` to see `Settings` (not in their `ROLE_ALLOWED_MENUS`). Additionally, `permissionsStore.ts` omitted `'Communication'` (`VIEW`) from default `Owner` and `Maintenance Staff` permissions, which originally motivated the bypass.

### Fix Applied
1. Added `'Communication'` (`VIEW`) to `Owner` and `Maintenance Staff` defaults in `permissionsStore.ts` (and repaired stale cached AsyncStorage matrices missing `Communication` for those roles).
2. Replaced inline drawer filtering with pure `canViewDrawerMenu(role, menuId, hasPermission)` in `expo/src/utils/accessControl.ts`, removing all label bypasses and enumerating all 5 roles in `ROLE_ALLOWED_DRAWER_MENUS`:
   - `SUPER_ADMIN`: `['Overview', 'Owners', 'Settings']`
   - `OWNER`: `['Overview', 'Properties', 'Owners', 'Communications', 'Documents', 'Reports']`
   - `PROPERTY_MANAGER`: `['Overview', 'Properties', 'Tenants', 'Leasing', 'Maintenance', 'Rent & Payments', 'Accounting', 'Communications', 'Documents', 'Reports', 'Settings']`
   - `STAFF`: `['Overview', 'Maintenance', 'Communications']`
   - `TENANT`: `['Overview', 'Rent & Payments', 'Maintenance', 'Documents', 'Communications']`

---

## 2. Session-Based Frontend Route Guards

**Files:**
- `expo/src/hooks/useRequireAuthRole.ts` (`readPersistedSession`, `useRequireAuthRole`)
- `expo/src/components/wll/AuthRouteGate.tsx`
- Guarded screens: `expo/src/app/leasing.tsx`, `documents.tsx`, `reports.tsx`, `settings.tsx`, `communications.tsx`, `property/[id].tsx`, plus async session preference in `expo/src/app/(tabs)/dashboard.tsx`

### Security Design
- **Real Persisted Session Only:** `readPersistedSession()` reads `@whatslandlord_access_token` and `@whatslandlord_user` via `AsyncStorage.multiGet` (with `window.localStorage` fallback on web), parses JSON safely, and validates `user.role` against the exact 5 active roles (`SUPER_ADMIN`, `OWNER`, `PROPERTY_MANAGER`, `STAFF`, `TENANT`). Query parameters (`?role=`) and synchronous fallback roles cannot grant access to guarded screens.
- **No Content Flash / No Unauthorized API Fire:** While `status === 'checking'`, `<AuthRouteGate>` displays a neutral `<ActivityIndicator>` without mounting the inner screen component or executing its `useEffect` API fetches.
- **Deterministic Redirects:**
  - Unauthenticated / missing token / malformed user JSON / unknown role -> `<Redirect href="/(auth)/login" />`
  - Authenticated wrong role -> `<Redirect href="/(tabs)/dashboard" />` (and syncs `roleStore` to the verified session role)

### Enforced Route Matrix

| Route | Allowed Frontend Roles | Backend Guard Alignment |
|---|---|---|
| `/leasing` | `['property_manager']` | `LeasingController` `GET /leasing/screenings` requires `PROPERTY_MANAGER` |
| `/documents` | `['property_manager', 'owner', 'tenant']` | `DocumentsController` `@Roles('PROPERTY_MANAGER', 'OWNER', 'TENANT')` |
| `/reports` | `['property_manager', 'owner']` | Uses `/properties`, `/tenants`, `/payments`, `/maintenance`, `/expenses` (accessible to PM & OWNER; denied to TENANT/STAFF) |
| `/settings` | `['super_admin', 'property_manager']` | Matches drawer visibility; `CompanySettings` renders `Profile`/`Notifications` only for `super_admin` and `Company Profile` for PM |
| `/communications` | `['property_manager', 'owner', 'tenant', 'staff']` | Matches drawer visibility (`SUPER_ADMIN` platform-only) |
| `/property/[id]` | `['super_admin', 'property_manager', 'owner']` | `PropertiesController.findOne` `@Roles('SUPER_ADMIN', 'PROPERTY_MANAGER', 'OWNER')` |

---

## 3. Backend Settings Permission Policy (`settings.controller.ts`)

**File:** `backend/src/modules/settings/settings.controller.ts`  
**Regression Spec:** `backend/src/modules/p09-phase3-1-settings-security.spec.ts`

### Change Implemented
- Moved `@Roles(...)` from class level to method level:
  - `@Get()` -> `@Roles('SUPER_ADMIN', 'OWNER', 'PROPERTY_MANAGER')` (platform oversight read + company admins).
  - `@Put()` -> `@Roles('OWNER', 'PROPERTY_MANAGER')` (**`SUPER_ADMIN`, `STAFF`, `TENANT`, and legacy `ADMIN` are denied with `403 Forbidden`**).
- `resolveCompanyId` enforces `user.companyId` for `OWNER` and `PROPERTY_MANAGER`, ignoring `?companyId=` query parameter spoofing.

### Explicit Business Decision Still Required
- **Who owns `PUT /api/v1/settings` (`companyName`, `lateFeeType`, `lateFeeAmount`, `gracePeriodDays`, `mgmtFeePct`)?**
  - **Current State:** Both `OWNER` and `PROPERTY_MANAGER` (within their verified `companyId`) are permitted to call `PUT /api/v1/settings`. Notice also that `/settings` is currently hidden from `OWNER` in the frontend navigation drawer.
  - **Decision Required From Product/Business Owner:** Confirm whether `PUT /api/v1/settings` should remain `(OWNER + PROPERTY_MANAGER)`, be restricted to **`OWNER` only** (owners set fee policy; PM read-only), or **`PROPERTY_MANAGER` only** (company operators configure company profile & billing rules). Until explicitly decided, neither `OWNER` nor `PROPERTY_MANAGER` was silently blocked from `PUT /api/v1/settings`, while `SUPER_ADMIN` write access has been blocked per Phase 2.1 / Phase 3.1 oversight rules.
