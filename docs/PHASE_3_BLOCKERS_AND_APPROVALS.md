# Phase 3 Blockers & Explicit Approval Checklist — WhatsLandlord

**Date:** 2026-12-03  
**Current Go / No-Go Verdict:** **NO-GO — DO NOT START PHASE 3 YET**

---

## 1. Hard Blockers (Must Be Resolved Before Phase 3 Starts)

### Blocker 1 — Broken Expo Compilation on `HEAD` (`FAILED`)
- **Evidence:** `cd expo; npx tsc --noEmit` exits with code **`2`** (`TS1185: Merge conflict marker encountered` at `expo/src/components/wll/GlobalNavigationDrawer.tsx` lines `76`, `79`, `82`).
- **Git State Proof:** `git ls-files -u` is now empty, meaning the index is no longer in an unmerged (`UU`) state, **because merge commit `b9bbb5f` (`ppp`) committed the raw conflict markers directly into `main` / `origin/main`**.
- **Required Fix Before Proceeding:**
  1. Confirm which `ROLE_ALLOWED_MENUS` configuration to keep for `tenant` and `staff`:
     - `ccd2993` side: `tenant: ['Overview', 'Documents', 'Communications']`, `staff: ['Overview', 'Communications']` (relies on inline portal tabs inside `Overview`), OR
     - `04a090a` side: `tenant: ['Overview', 'Rent & Payments', 'Maintenance', 'Documents', 'Communications']`, `staff: ['Overview', 'Maintenance', 'Communications']`.
  2. Resolve lines 76–82 in `expo/src/components/wll/GlobalNavigationDrawer.tsx`, rerun `cd expo; npx tsc --noEmit` until **EXIT 0**, refresh `PHASE_2_TEST_RESULTS.md` / `PHASE_2_REMAINING_GAPS.md`, and commit/push the clean resolution.

### Blocker 2 — Unverified Live Runtime Integration (`NOT VERIFIED`)
- Authenticated end-to-end HTTP CRUD requests across the 5 roles (`SUPER_ADMIN`, `OWNER`, `PROPERTY_MANAGER`, `STAFF`, `TENANT`) and interactive Expo runtime verification (login, portal loading, multipart uploads, notification read sync) have **not** been executed against live Railway MySQL.

---

## 2. Security & Role-Policy Decisions Requiring Confirmation (Partially Verified Items)

1. **`SUPER_ADMIN` Communications & Settings Writes:**
   - Decide whether to remove `'SUPER_ADMIN'` from write routes in `communications.controller.ts` (`POST /conversations`, `POST /conversations/:id/messages`, `PATCH /conversations/:id/read`) and from `PUT /settings` in `settings.controller.ts` (if `SUPER_ADMIN` should be strictly read-only on company operational settings/messaging).
2. **`PROPERTY_MANAGER` Property Lifecycle & Self-Signup:**
   - Confirm whether `PROPERTY_MANAGER` should retain `POST /properties` and `DELETE /properties/:id` in `properties.controller.ts`, and whether `PROPERTY_MANAGER` should remain in `ALLOWED_PUBLIC_REGISTRATION_ROLES` (`auth.service.ts:17-21`) and `expo/src/app/(auth)/signup.tsx:28`.
3. **Login Screen Demo Quick-Role Autofill:**
   - Decide whether `handleQuickRole` (`expo/src/app/(auth)/login.tsx:202-207`) should be gated behind `__DEV__` or removed prior to production release.

---

## 3. Mandatory User Approvals Before Any Phase 3 Railway Database Action

> **Live Railway DB Snapshot (Read-Only Observed State):**
> - All 25 Prisma models/tables exist (`missingTables: []`, `missingCols: []`), including `property_staff` (`0` rows).
> - `users.role` enum is already `enum('SUPER_ADMIN','PROPERTY_MANAGER','OWNER','TENANT','STAFF')` (`10` users: `1 SUPER_ADMIN`, `1 PROPERTY_MANAGER`, `2 OWNER`, `5 TENANT`, `1 STAFF`).
> - `properties`: `2` rows (`1` with `owner_id IS NULL`).
> - `chat_conversations`: `24` rows (`0` with `participant_a_id IS NULL`).
> - `_prisma_migrations` table does **not** exist (`hasPrismaMigrationsTable: false`), and `backend/prisma/migrations/` directory does **not** exist.

Explicit written user approval is required for each of the following before Phase 3 begins:

1. **Production Database Backup Confirmation:** Confirm a full Railway MySQL dump/snapshot is taken and verified prior to any Phase 3 data cleanup or DDL operation.
2. **Prisma Migrate Baseline Approval:** Approve establishing a `backend/prisma/migrations/` baseline and `_prisma_migrations` tracking table on Railway (`prisma migrate resolve --applied`) instead of ad-hoc `db push` / manual DDL.
3. **Orphaned Property Disposition (`properties` where `owner_id IS NULL`):** Approve either assigning the `1` ownerless property row to a valid `OWNER` account or deleting it cleanly.
4. **`property_staff` Operational Assignment (`0` rows currently):** Approve assigning the active `STAFF` user (or seeded staff users) in `property_staff`, because Phase 2 authorization scopes `STAFF` packages, tasks, inspections, and communications via `property_staff` (`staffAssignments`).
5. **Phase 3 Test-Data Cleanup Approval:** Explicitly confirm which rows/companies from `backend/docs/DATABASE_DATA_CLEANUP_PLAN.md` (including co-located `comp-default-001` test records, unleased test tenants, and test chats) are approved for deletion or tenant re-scoping.

---

## 4. Recommended Gate Sequence to Unblock Phase 3

1. Resolve `GlobalNavigationDrawer.tsx` merge conflict on `main` and confirm `cd expo; npx tsc --noEmit` returns `EXIT 0`.
2. Decide items in Section 2 (if any tightens controller/auth policies before Phase 3).
3. Take Railway MySQL backup and approve Section 3 database baseline + cleanup scope.
4. Execute Phase 3 DB baseline/cleanup and run an authenticated live smoke test across all 5 active roles.

---

## UPDATE � Phase 2.1 (2026-12-03)

- **Blocker 1 (merge conflict): RESOLVED in the working tree**, not yet committed or pushed. Expo `tsc` exit 0. A developer must commit/push the fix.
- **Blocker 2 (live runtime smoke test): still open.**
- **Policy decisions now documented with risk and recommendation** in `PHASE_2_1_CORRECTION_REPORT.md`; all still need explicit approval:
  1. Public `/auth/register` for OWNER/PM/TENANT (**High**, conflicts with the creation hierarchy).
  2. `PUT /settings` access for SUPER_ADMIN and PM (**Medium**).
  3. PM `POST`/`DELETE` on properties (**Medium**).
  4. SUPER_ADMIN on communications writes (Low).
  5. Gate `handleQuickRole` behind `__DEV__` (Low).
- Railway approvals (backup, Prisma baseline, orphan property, `property_staff` assignments, cleanup scope) are unchanged and still required.

**Updated verdict: CONDITIONAL NO-GO.** Code build/test gates are green. Phase 3 should not start until (a) the fix is committed and pushed, (b) item 1 above is decided, and (c) the Railway backup and approvals are given.
