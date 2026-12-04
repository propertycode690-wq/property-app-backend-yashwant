# Phase 3.3 — Production Readiness Decision

**Overall Decision:** **CONDITIONAL HOLD (`CODE REMEDIATION COMPLETE — EXTERNAL / SCHEMA / STAGING PREREQUISITES REMAIN`)**

---

## 1. What Phase 3.3 Completed Cleanly

All **code-level** Critical and High defects flagged in Phase 3.2 are resolved and regression-tested:

1. Eliminated fake client-side `setTimeout` rent payments and fake `RCP-...-ZTR` receipts in `TenantPortal.tsx`, replacing them with honest `POST /api/v1/payments/quote` previews and clear `Online Checkout Not Enabled` messaging.
2. Fixed Property Manager payment recording and invoice creation in `rent.tsx` + `BillingService` (removed invalid `WIRE_TRANSFER` enum, added `isSubmittingPayment` double-submit lock, eliminated silent `.catch(() => {})` blocks, enforced `response.ok` server confirmation, and blocked duplicate `referenceNo`).
3. Fixed optimistic property create/update alerts in `properties.tsx` to verify `response.ok`.
4. Locked down unauthenticated `POST /api/v1/auth/register` strictly to `TENANT` accounts without company creation, and updated `login.tsx` / `signup.tsx` accordingly.
5. Replaced inline controller body types and `Partial<CreateDto>` with strict `class-validator` DTO classes across Billing, Users, and Properties, and ensured `DocumentsService.uploadFile` removes orphaned disk files on failed uploads.
6. Stripped tenant KYC PII from `PropertiesService.findOne` (`Units -> Leases -> Tenant`).
7. Expanded `roleStore.logout()` to wipe user/company/RBAC caches (`@wll_pm_store_v2`, `@whatslandlord_company_profile_v1`, `@whatslandlord_rbac_matrix_v1`) and reset in-memory stores while preserving language/currency/FX preferences.
8. Added deduped, recipient-scoped DB notification producers for maintenance work-order assignment, rent payments, and lease activation.

---

## 2. Explicit Prerequisites Required Before Production Sign-Off

Per strict Phase 3.3 rules, no unapproved DB migrations, production data edits, external gateway keys, or product policy overrides were fabricated. Production go-live requires completion of these approved items:

1. **Merchant Gateway Setup (if Tenant online checkout is required at launch):** Configure Stripe/ACH keys, payment intent initialization, signed webhooks, and server reconciliation before enabling `TENANT` online settlements. (Without it, `TenantPortal` honestly states checkout is offline.)
2. **PM Unleased Tenant Schema Migration & Data Cleanup:** Add `preferred_property_id` / `manager_id` on `tenants` (establishing a Prisma migration baseline on Railway first), backfill the `1` `owner_id = NULL` property and existing unleased tenants, and assign active `STAFF` users in `property_staff`.
3. **Staging End-to-End Integration Run:** Provision a non-production staging MySQL DB seeded with `SUPER_ADMIN`, `OWNER A`, `OWNER B`, `PROPERTY_MANAGER`, `STAFF`, and `TENANT` fixtures to execute live HTTP multi-role CRUD tests.
4. **Pending Product Policy & Legacy Lint Decisions:** Sign off on `CommunicationsController` (`SUPER_ADMIN` write scope) and `SettingsController` (`OWNER` vs `PROPERTY_MANAGER` fee edit scope), plus optional cleanup of pre-existing Expo ESLint errors (`86` untouched legacy errors).

---

## 3. Deliverable Index (`backend/docs/`)

1. [PHASE_3_3_REMEDIATION_SUMMARY.md](./PHASE_3_3_REMEDIATION_SUMMARY.md)
2. [PHASE_3_3_PAYMENT_WORKFLOW_FIXES.md](./PHASE_3_3_PAYMENT_WORKFLOW_FIXES.md)
3. [PHASE_3_3_SECURITY_AND_DTO_VALIDATION.md](./PHASE_3_3_SECURITY_AND_DTO_VALIDATION.md)
4. [PHASE_3_3_KYC_AND_PM_TENANT_SCOPING.md](./PHASE_3_3_KYC_AND_PM_TENANT_SCOPING.md)
5. [PHASE_3_3_LOGOUT_CACHE_AND_NOTIFICATIONS.md](./PHASE_3_3_LOGOUT_CACHE_AND_NOTIFICATIONS.md)
6. [PHASE_3_3_REGRESSION_TEST_RESULTS.md](./PHASE_3_3_REGRESSION_TEST_RESULTS.md)
7. [PHASE_3_3_UNRESOLVED_OR_SKIPPED_BLOCKERS.md](./PHASE_3_3_UNRESOLVED_OR_SKIPPED_BLOCKERS.md)
8. [PHASE_3_3_PRODUCTION_READINESS_DECISION.md](./PHASE_3_3_PRODUCTION_READINESS_DECISION.md)
