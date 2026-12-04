# Phase 3.2 — Final Production Readiness Decision

**Overall Production Readiness Status:** **FAIL (`NOT PRODUCTION READY`)**  
**Phase 3.1 Regression Delta Status:** **PASS** (Recent cleanup & Phase 3.1 fixes verified; zero regressions introduced)

---

## 1. Rationale for Decision (Per Section 11 Criteria)

> *"Do not mark the application production-ready if live authentication, role isolation, financial integrity, or core business workflows have not been adequately verified."*  
> *"FAIL: Critical security, data integrity, or core workflow issues remain."*

While **Phase 3.1** cleanly resolved drawer visibility bypasses, frontend session route guards, `PUT /api/v1/settings` `SUPER_ADMIN` protection, dashboard/reports hardcoded sample data, and cleanup leftovers, **end-to-end verification proves the full application still carries Critical and High production blockers** that require targeted remediation and live staging CRUD testing before launch.

---

## 2. Prioritized Remaining Production Blockers

| # | Severity | Area / Location | Issue Summary | Recommended Next Action |
|---|---|---|---|---|
| 1 | **CRITICAL** | `expo/src/components/wll/TenantPortal.tsx:1154-1236` & `BillingController` | Tenant rent payment (`handlePayRentSubmit`) is 100% fake UI (`setTimeout` generating mock `RCP-...-ZTR` receipt in local state). `POST /api/v1/payments` blocks `TENANT` with `403`. | Integrate real payment intent / tenant checkout endpoint or remove fake checkout & clarify PM-recorded offline payments. |
| 2 | **HIGH** | `expo/src/app/(tabs)/rent.tsx:655-680` & `(tabs)/properties.tsx:490-560` & `(tabs)/tenants.tsx:513` | `rent.tsx` commits optimistic local receipts before API response, swallows errors via `.catch(() => {})`, and sends `'WIRE_TRANSFER'` (invalid Prisma `PaymentMethod` enum). `properties.tsx` alerts `"Property Updated"` without checking `res.ok`. | Require `await` + `res.ok` error checking before local state updates/success alerts; map Wire Transfer to `ACH_BANK_TRANSFER` or add enum via approved migration. |
| 3 | **HIGH** | `backend/src/modules/auth/auth.service.ts:17-21, 95-145` | Public unauthenticated `POST /api/v1/auth/register` accepts `PROPERTY_MANAGER`, `OWNER`, and `TENANT`, conflicting with strict role-creation hierarchy (`SUPER_ADMIN -> OWNER only`, `OWNER -> PM only`, `PM -> TENANT/STAFF only`). | Obtain business approval to disable public PM/OWNER/TENANT registration (or enforce invite/company verification). |
| 4 | **HIGH** | `backend/src/modules/properties/properties.service.ts:95-114` | `PropertiesService.findOne` returns raw `tenant: true` KYC fields via active unit leases to `OWNER`, whereas `TenantsService.findOne` redacts `idNumber`, `govIdFile`, `incomeProofFile`, `monthlyIncome`. | Apply the same KYC redaction or explicit `select` projection in `PropertiesService.findOne` when `ownerId` is present. |
| 5 | **HIGH** | `BillingController`, `UsersController`, `PropertiesController`, `DocumentsController` | Unvalidated inline `@Body()` types (`BillingController`, `UsersController`), `Partial<CreateDto>` on `PATCH` (`PropertiesController`), and disk upload before service auth checks (`DocumentsController`). | Create strict `class-validator` DTO classes (`PartialType`, `CreateInvoiceDto`, `RecordPaymentDto`, `CreateUserDto`, etc.) and clean orphan uploads on failed auth. |
| 6 | **HIGH** | `expo/src/store/roleStore.ts:132-150` | `logout()` leaves `@wll_pm_store_v2`, `@whatslandlord_company_profile_v1`, and `@whatslandlord_rbac_matrix_v1` in storage across sessions. | Clear all app-scoped storage keys on `roleStore.logout()`. |
| 7 | **HIGH** | `backend/src/modules/notifications/notifications.service.ts` | Zero `prisma.notification.create` producers exist (`notifications` table has `0` rows). | Emit notification records on rent invoices, payments, maintenance assignments, leases, and broadcasts. |
| 8 | **HIGH** | Live Multi-Role Verification & Railway DB Baseline | `0` live authenticated CRUD tests run against staging DB; Railway DB lacks `_prisma_migrations` (`nullOwnerProperties: 1`, `unleasedTenants: 5` invisible to PM due to `leases: { some }`, `property_staff: 0`). | Backup Railway DB, approve Prisma baseline + data cleanup, fix PM tenant listing visibility for unleased company tenants, and run staging E2E across all 5 roles. |
| 9 | **MEDIUM** | `backend/src/modules/settings/settings.controller.ts` & `communications.controller.ts` | Explicit policy confirmation needed: whether `OWNER` shares `PUT /api/v1/settings` with `PROPERTY_MANAGER`, whether `SUPER_ADMIN` stays blocked/removed from `CommunicationsController` write endpoints, and whether PM retains `POST/DELETE /properties`. | Confirm policy decisions with product owner. |
| 10 | **MEDIUM** | `expo/src/config/api.ts` (native download) & `expo/` ESLint (`87` errors) | Native `downloadBackendFile` omits `Authorization` header (`401` on native); `expo lint` has `87` pre-existing React Compiler / unescaped-entity errors in untouched files; `login.tsx` `handleQuickRole` not `__DEV__`-gated. | Fix native file download auth header, gate demo prefill behind `__DEV__`, and resolve remaining ESLint errors. |
