# Phase 2 Remaining Gaps & Pending Migrations Report — WhatsLandlord

**Date:** 2026-12-03  
**Purpose:** Transparently record all remaining schema, runtime testing, Git working-tree, and secondary UI limitations deferred beyond Phase 2.

---

## 1. Remote Railway MySQL Database Drift (Pending User Approval for Phase 3)
No database writes, cleanups, `prisma db push`, or destructive `ALTER`/`DROP`/`TRUNCATE` commands were executed in Phase 2 (`backend/.env` points to Railway MySQL `turntable.proxy.rlwy.net:38299/railway`). Live read-only inspection during Phase 1 established the following gaps requiring explicit user approval in Phase 3:

1. **Missing `property_staff` Table (`ERR:P2021`):**
   - **Original Finding:** Prisma schema defines `PropertyStaff` (`property_staff`), and Phase 2 enforces `PropertyStaff` checks for `STAFF` package visibility, staff-to-property assignments, cross-owner staff blocks, and inspection authorization.
   - **Remaining Gap:** The `property_staff` table does not yet exist in the live Railway MySQL database; live HTTP requests hitting `PropertyStaff` queries will fail with Prisma `P2021` until migrated.
2. **Legacy `ADMIN` and `COLLECTION` Values in MySQL `users.role` Enum:**
   - **Original Finding:** Application code and `RolesGuard` allow strictly 5 active roles (`SUPER_ADMIN`, `OWNER`, `PROPERTY_MANAGER`, `STAFF`, `TENANT`).
   - **Remaining Gap:** The remote MySQL `users.role` enum still retains `'ADMIN'` and `'COLLECTION'`. Removing them requires user-approved Phase 3 database migration after backing up and auditing existing user rows.
3. **Unnecessary / Test Data Cleanup Pending Phase 3:**
   - As documented in `backend/docs/DATABASE_DATA_CLEANUP_PLAN.md`, existing test rows (e.g., 2 test properties including `PMtest1` with `owner_id=NULL`, shared `comp-default-001` co-located accounts, 5 unleased tenants, 7 empty `chat_conversations`) remain untouched pending user sign-off.

---

## 2. Unverified Runtime Paths (`NOT TESTED`)
1. **Live Authenticated HTTP CRUD Flows against MySQL:** All 26 backend Jest unit/regression suites (`166/166` passed) use mocked Prisma/JWT layers; end-to-end authenticated API calls against real MySQL constraints/relations remain `NOT TESTED`.
2. **Interactive Expo Mobile/Web Runtime Verification:** Static TypeScript compilation (`cd expo; npx tsc --noEmit`) passed with `0 errors`, and all conflict markers were removed, but live interactive navigation, multipart `FormData` binary document uploads, and API error-banner rendering across devices remain `NOT TESTED`.

---

## 3. Secondary / Out-of-Scope Expo UI Screens Retaining Local State
1. **`LeasingModule` Secondary Tabs:** Four sub-tabs inside `LeasingModule` retain local/demo fallback lists where full interactive backend workflows are incomplete.
2. **`expo/src/app/(auth)/forgot-password.tsx`:** Remains a UI stub because no backend self-service email password-reset token endpoint exists yet.
3. **`OwnerPortal.tsx` Financial Statements Tab:** Owner financial summary uses backend `/billing/owner-summary` calculations when connected, while secondary mock/chart views degrade to fallback data if offline or empty.
4. **Notification Backend Read Endpoint Compatibility Check:** `TenantPortal.tsx` now calls `PATCH /api/v1/notifications/:id/read` and `PATCH /api/v1/notifications/read-all`; runtime HTTP round-trip depends on matching notification IDs returned by `/api/v1/notifications` from live DB.

---

## 4. Git State & Preserved Files
- **Preserved Existing File:** `expo/eas.json` and all pre-existing `backend/docs/*.md` audit reports were preserved untouched.
- **Unmerged Index Entry Notice:** `git status --short --branch` currently reports `## main...origin/main [ahead 1, behind 2]` and `UU expo/src/components/wll/GlobalNavigationDrawer.tsx` from a prior repository merge. The conflict markers (`<<<<<<<`, `=======`, `>>>>>>>`) inside `GlobalNavigationDrawer.tsx` were cleanly resolved so Expo TypeScript compiles (`EXIT 0`), and `git` index/commit state was intentionally left untouched per the strict no-commit / no-reset safety policy.
- **ESLint Warning Backlog:** Backend ESLint reported `0 errors` and `459` pre-existing style warnings (`explicit-function-return-type`, `explicit-module-boundary-types`, `no-explicit-any`).
