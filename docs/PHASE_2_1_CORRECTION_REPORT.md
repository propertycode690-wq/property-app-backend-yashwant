# Phase 2.1 Correction Report

**Date:** 2026-12-03 · **HEAD at start:** `be9941d` (`b9bbb5f` introduced the markers) · **Git actions:** none mutating (no stage/commit/push/reset). Working tree before edit: only untracked `backend/docs/*` reports.

## 1. Merge conflict fix — `expo/src/components/wll/GlobalNavigationDrawer.tsx`

**History:** Both parents were inspected with `git show`.
- `ccd2993` (HEAD side): `tenant: ['Overview','Documents','Communications']`, `staff: ['Overview','Communications']`.
- `04a090a` (merged side): `tenant: ['Overview','Rent & Payments','Maintenance','Documents','Communications']`, `staff: ['Overview','Maintenance','Communications']`.
- `b9bbb5f` committed the raw markers (lines 76–82).

**Decision (not a blind side pick):** I checked how the extra entries resolve for each role:
- `app/(tabs)/rent.tsx:3041` renders `TenantPortalContent initialMenu="payments"` for `tenant`.
- `app/maintenance.tsx:2317-2330` renders `TenantPortalContent initialMenu="maintenance"` for tenant and `StaffPortalContent initialMenu="tasks"` for staff.
- Both entries therefore open role-correct portal screens, not PM screens. They are valid and are part of the Phase 2 wiring.
- `Documents` stays for tenant only (the documents controller does not allow STAFF).
- Result: the union of the two sides, i.e. `04a090a`'s lists. PM-only modules (Properties, Tenants, Leasing, Accounting, Reports, Owners) stay hidden from tenant and staff. `super_admin` and `owner` lines are untouched. A short comment was added. No other lines changed.

## 2. Remaining permission review (no policy changes implemented)

| # | Item | Current behavior | Risk | Recommendation | Approval needed |
|---|---|---|---|---|---|
| 1 | `communications.controller.ts` `POST /conversations`, `/conversations/:id/messages`, `PATCH .../read` include `SUPER_ADMIN` | SUPER_ADMIN has no `companyId` in its token and the service calls `requireCompanyId`, so it likely gets 403 or must pass a company. Messaging is also limited to conversation participants. | Low. Possible platform-staff impersonation in tenant company chats if a companyId is supplied. | Remove `SUPER_ADMIN` from the three write routes; keep `GET`. | **Yes** (is platform support chat intended?) |
| 2 | `settings.controller.ts` class-level `@Roles('SUPER_ADMIN','OWNER','PROPERTY_MANAGER')` covers `PUT /settings`; SUPER_ADMIN may pass `?companyId=` | SUPER_ADMIN can edit any company's fees and name. PROPERTY_MANAGER can edit company fee settings. | Medium. Violates the "SUPER_ADMIN is oversight only" principle. PM changing owner fee policy is a business question. | Make `PUT` OWNER-only (and optionally PM); keep SUPER_ADMIN `GET` only. | **Yes** (affects who controls fees) |
| 3 | `properties.controller.ts` PM may `POST` and `DELETE` properties | PM can create properties (the `ownerId` spoof is blocked) and delete properties. | Medium. Hierarchy says OWNER owns properties. A PM-created property has no owner (`owner_id` NULL), which is one live orphan row. | PM may update assigned properties but not create or delete; OWNER creates and deletes. | **Yes** |
| 4 | `auth.service.ts` public `/auth/register` allows `PROPERTY_MANAGER`, `OWNER` and `TENANT` | Anyone can self-register as OWNER (gets a new company) or PM. This conflicts with "SUPER_ADMIN creates OWNER accounts only" and "PM creates TENANT". | **High** for production. It bypasses the approved creation hierarchy. | Restrict public registration (e.g. disable, or OWNER only after review), or document it as an intentional SaaS signup. Remove PM/TENANT self-signup. | **Yes**, a business decision |
| 5 | `login.tsx` `handleQuickRole` fills demo email and `123456` | Convenience only. It does not bypass backend auth, and it is not gated by `__DEV__`. | Medium. Exposes demo credentials in production builds. | Wrap in `__DEV__`. | Low-risk; still not changed, as requested |

Phase 2 checks that still hold: no `ADMIN`/`COLLECTION` anywhere in guards, auth, or the DB enum; login has no offline bypass; logout clears the token.

## 3. Verification (post-edit)
See the final results table in `PHASE_2_INDEPENDENT_VERIFICATION.md` (section 6). Railway DB was not touched.
