# Phase 3.3 — Property KYC Redaction & PM Tenant Scoping Analysis

## 1. Fixed: Tenant KYC PII Exposure in `PropertiesService.findOne`

- **Finding:** [properties.service.ts](file:///c:/Users/abc/Desktop/yashwant%20projects/property-app/backend/src/modules/properties/properties.service.ts) previously returned `units -> leases -> tenant: true`, exposing full `Tenant` columns including `idNumber`, `dob`, `govIdFile`, `incomeProofFile`, `monthlyIncome`, `employerName`, `jobPosition`, `emergencyContact`, `emergencyPhone`, `currentAddress`, `previousAddress`, and `photoFile` to `OWNER` callers on `GET /api/v1/properties/:id`.
- **Implemented Fix:**
  - Updated `PropertiesService.findOne` Prisma query to project `tenant` strictly to `{ id: true, name: true, email: true, phone: true, status: true }`.
  - Added response-level sanitization mapping `units[].leases[].tenant` strictly to those 5 non-KYC fields, preserving `OWNER A` vs `OWNER B` and `companyId`/`managerId` `WHERE` isolation checks.
  - Verified with automated unit tests in [p10-phase3-3-remediation.spec.ts](file:///c:/Users/abc/Desktop/yashwant%20projects/property-app/backend/src/modules/p10-phase3-3-remediation.spec.ts).

---

## 2. Stopped for Approval: Property Manager Unleased Tenant Visibility (`TenantsService`)

- **Observed Schema Constraint ([schema.prisma](file:///c:/Users/abc/Desktop/yashwant%20projects/property-app/backend/prisma/schema.prisma)):**
  - `model Tenant` defines only `companyId` and `userId` foreign keys. It has **no `propertyId`, `managerId`, `ownerId`, or `createdByUserId` column**.
  - Railway MySQL currently contains `5/5` unleased `tenants` rows (`0` rows in `leases`) and `2` distinct `OWNER` accounts sharing `1` company, with **no `_prisma_migrations` table**.
- **Why Widening `TenantsService.buildCompanyScopeWhere` Without Schema Migration Would Break Isolation:**
  - Right now `TenantsService.buildCompanyScopeWhere(companyId, managerId, ownerId)` scopes `managerId` via `leases: { some: { unit: { property: { companyId, managerId } } } }`. Any tenant with at least one lease (active or historical) on the PM's assigned property is already returned.
  - If an unleased tenant (`leases: none`) exists in a shared company, there is currently no database link identifying whether that unleased tenant belongs to PM A's assigned property, PM B's assigned property, Owner A, or Owner B. Relaxing the filter to `{ companyId, leases: { none: {} } }` would leak prospective/unleased tenants across separate owners/managers sharing one company.
- **Decision (Strict Rule Compliance):** Stopped making any unapproved DB schema change or relaxing cross-owner/cross-PM isolation. Documented required schema migration (`tenants.property_id` and/or `tenants.manager_id` + backfill plan) in [PHASE_3_3_UNRESOLVED_OR_SKIPPED_BLOCKERS.md](./PHASE_3_3_UNRESOLVED_OR_SKIPPED_BLOCKERS.md).
