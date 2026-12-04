# Phase 3.1 — Remaining Blockers & Decisions Requiring Approval

**Current Status:** **CONDITIONAL PASS** (All targeted Phase 3.1 post-cleanup fixes implemented and verified; production launch still gated on the items below.)

---

## 1. Business-Policy Decisions Requiring Explicit User Approval

| # | Area | Exact Decision Required | Current Safe State |
|---|---|---|---|
| 1 | **Settings Write Policy (`backend/src/modules/settings/settings.controller.ts`)** | Confirm whether `PUT /api/v1/settings` should remain shared between `OWNER` and `PROPERTY_MANAGER`, be restricted to **`OWNER` only**, or **`PROPERTY_MANAGER` only**. | `SUPER_ADMIN` write access is now blocked (`403 Forbidden`); both `OWNER` and `PROPERTY_MANAGER` remain permitted within their own `companyId`. |
| 2 | **Previously Escalated Phase 2.1 Policies (`PHASE_3_BLOCKERS_AND_APPROVALS.md`)** | 1) Restrict public `POST /auth/register` (`OWNER`/`PROPERTY_MANAGER`/`TENANT` self-signup vs invite/admin-only creation); 2) Confirm whether `PROPERTY_MANAGER` retains `POST /properties` & `DELETE /properties/:id`; 3) Remove `SUPER_ADMIN` from `CommunicationsController` write endpoints; 4) Gate `login.tsx` `handleQuickRole` behind `__DEV__`. | Unchanged awaiting approval. |

---

## 2. Technical Blockers & Operational Gaps Outside Phase 3.1 Scope

| # | Severity | Area | Evidence & Next Action Needed |
|---|---|---|---|
| 1 | **HIGH (Production Readiness)** | Live Runtime End-to-End Verification | Authenticated 5-role interactive UI/CRUD flows (login, property/unit creation, lease creation, invoice/payment, maintenance dispatch, multipart document upload) against staging/Railway MySQL have not been run due to strict read-only DB rules. |
| 2 | **HIGH (Database Hygiene)** | Railway MySQL Approvals (`PHASE_3_BLOCKERS_AND_APPROVALS.md`) | Pending explicit backup + approval for Prisma migrate baseline (`backend/prisma/migrations/`), orphan property (`owner_id IS NULL`), empty `property_staff` assignments, and co-located test data cleanup. |
| 3 | **MEDIUM (CI Gate)** | Remaining Expo ESLint Errors (`87` errors) | Untouched files (`properties.tsx`, `rent.tsx`, `tenants.tsx`, `OwnerPortal.tsx`, `StaffPortal.tsx`, `TenantPortal.tsx`, `LeasingModule.tsx`, `maintenance.tsx`, `expenses.tsx`, `notifications.tsx`, `owners.tsx`) still fail `expo lint` on pre-existing `react/no-unescaped-entities` (`46`) and React Compiler hook rules (`41`). Does not break TypeScript (`npx tsc --noEmit` exits `0`). |
| 4 | **MEDIUM (Remaining Non-Phase-3.1 Static/Mock UI)** | Secondary Screens (`OwnerPortal.tsx`, `TenantPortal.tsx`, `StaffPortal.tsx`, `more.tsx`, `properties.tsx`, `rent.tsx`) | Pre-existing hardcoded/offline flows documented in `COMPLETE_APPLICATION_HEALTH_AUDIT.md` (e.g. Tenant fake payment `setTimeout`, missing backend notification producers, offline `pmStore` error handling in `properties.tsx`/`rent.tsx`) remain outside Phase 3.1's `dashboard.tsx`/`reports.tsx` scope and require dedicated remediation before production launch. |
| 5 | **INFO** | Unused Orphan Route `expo/src/app/property/[id].tsx` | Now protected with `<AuthRouteGate>`, `0` ESLint errors, and `0` inbound callers across the app. Confirm whether to wire property cards to it or remove it. |
