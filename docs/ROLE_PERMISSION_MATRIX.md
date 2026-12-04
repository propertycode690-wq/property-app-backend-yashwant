# Role Permission Matrix (Actual Verified Implementation)

**Date:** 2026-12-03  
**Note:** Reflects the **6 remaining roles** (`SUPER_ADMIN`, `ADMIN`, `PROPERTY_MANAGER`, `OWNER`, `TENANT`, `STAFF`). `COLLECTION` is listed separately at the bottom as **scheduled for removal**.

| Role | Module | View | Create | Update | Delete | Scope | Evidence |
|---|---|---|---|---|---|---|---|
| SUPER_ADMIN | Auth / Profile | Yes | Yes (self/register) | Yes (self) | No | Global | `auth.controller.ts` |
| SUPER_ADMIN | Users & Roles | Yes | Yes (all roles) | Yes (all roles) | Yes | Multi-company / `companyId` | `users.controller.ts:20-105`, `users.service.ts:114` |
| SUPER_ADMIN | Settings | Yes (`?companyId=`) | No | Yes (`?companyId=`) | No | Explicit `companyId` | `settings.controller.ts:11-41` |
| SUPER_ADMIN | Properties & Units | Yes | Yes | Yes | Yes | Multi-company | `properties.controller.ts:46-162` |
| SUPER_ADMIN | Tenants / Gate Passes / Packages | Yes | Yes | Yes | Yes | Multi-company | `tenants.controller.ts:48-187` |
| SUPER_ADMIN | Leases & Leasing (Leads/Apps/Screenings) | Yes | Yes | Yes (+ approve/reject) | Yes | Multi-company | `leases.controller.ts`, `leasing.controller.ts` |
| SUPER_ADMIN | Billing (Invoices, Payments, Summaries) | Yes (+ `superadmin-summary`) | Yes | Yes | Yes | Multi-company | `billing.controller.ts:25-230` |
| SUPER_ADMIN | Expenses | Yes | Yes | Yes (+ payments) | Yes | Multi-company | `expenses.controller.ts:39-120` |
| SUPER_ADMIN | Maintenance / Work Orders / Inspections / Staff | Yes | Yes | Yes | Yes | Multi-company | `maintenance.controller.ts:40-255` |
| SUPER_ADMIN | Documents | Yes | Yes | No | Yes | Multi-company | `documents.controller.ts:70-161` |
| SUPER_ADMIN | Communications | Yes | Yes (+ broadcasts) | Yes (read) | No | Multi-company | `communications.controller.ts:29-87` |
| ADMIN | Users & Roles | Yes | Yes (except `SUPER_ADMIN`) | Yes (except `SUPER_ADMIN`) | Yes (except self/`SUPER_ADMIN`) | `user.companyId` | `users.controller.ts`, `users.service.ts:117-122` |
| ADMIN | Settings | Yes | No | Yes | No | `user.companyId` | `settings.controller.ts` |
| ADMIN | Properties & Units | Yes | Yes | Yes | Yes | `user.companyId` | `properties.controller.ts` |
| ADMIN | Tenants / Gate Passes / Packages | Yes | Yes | Yes | Yes | `user.companyId` | `tenants.controller.ts` |
| ADMIN | Leases & Leasing | Yes | Yes | Yes (+ approve/reject) | Yes | `user.companyId` | `leases.controller.ts`, `leasing.controller.ts` |
| ADMIN | Billing (Invoices & Payments) | Yes (no `superadmin-summary`) | Yes | Yes | Yes | `user.companyId` | `billing.controller.ts` |
| ADMIN | Expenses | Yes | Yes | Yes (+ payments) | Yes | `user.companyId` | `expenses.controller.ts` |
| ADMIN | Maintenance / Work Orders / Inspections / Staff | Yes | Yes | Yes | Yes | `user.companyId` | `maintenance.controller.ts` |
| ADMIN | Documents | Yes | Yes | No | Yes | `user.companyId` | `documents.controller.ts` |
| ADMIN | Communications | Yes | Yes (+ broadcasts) | Yes (read) | No | `user.companyId` | `communications.controller.ts` |
| PROPERTY_MANAGER | Users & Roles | Yes | Yes (except `ADMIN`/`SUPER_ADMIN`) | Yes (except `ADMIN`/`SUPER_ADMIN`) | Yes (except `ADMIN`/`SUPER_ADMIN`) | `user.companyId` | `users.service.ts:117-122` |
| PROPERTY_MANAGER | Settings | Yes | No | Yes | No | `user.companyId` | `settings.controller.ts` |
| PROPERTY_MANAGER | Properties & Units | Yes | Yes | Yes (cannot change/clear `ownerId`) | Yes | `companyId` + `managerId` | `properties.controller.ts`, `properties.service.ts:193-220` |
| PROPERTY_MANAGER | Tenants / Gate Passes / Packages | Yes | Yes | Yes | Yes | `companyId` + `managerId` | `tenants.controller.ts`, `tenants.service.ts` |
| PROPERTY_MANAGER | Leases & Leasing | Yes | Yes | Yes (+ approve/reject) | Yes | `companyId` + `managerId` | `leases.controller.ts`, `leasing.controller.ts` |
| PROPERTY_MANAGER | Billing (Invoices & Payments) | Yes (no `superadmin-summary`) | Yes | Yes | Yes | `companyId` + `managerId` | `billing.controller.ts` |
| PROPERTY_MANAGER | Expenses | Yes | Yes | Yes (+ payments) | Yes | `companyId` + `managerId` | `expenses.controller.ts` |
| PROPERTY_MANAGER | Maintenance / Work Orders / Inspections / Staff | Yes | Yes | Yes | Yes | `companyId` + `managerId` | `maintenance.controller.ts` |
| PROPERTY_MANAGER | Documents | Yes | Yes | No | Yes | `companyId` + `managerId` | `documents.controller.ts` |
| PROPERTY_MANAGER | Communications | Yes | Yes (+ broadcasts) | Yes (read) | No | `companyId` | `communications.controller.ts` |
| OWNER | Properties & Units | Yes | No | No | No | `companyId` + `ownerId` | `properties.controller.ts:46,102,132` |
| OWNER | Tenants / Users / Settings | No | No | No | No | Denied (`403`) | `tenants.controller.ts`, `users.controller.ts`, `settings.controller.ts` |
| OWNER | Leases | Yes (+ PDF) | No | No | No | `companyId` + `ownerId` | `leases.controller.ts:39,78,98` |
| OWNER | Leasing (Leads / Apps) | Yes (no screenings) | No | No | No | `companyId` + `ownerId` | `leasing.controller.ts:45,67,112,132` |
| OWNER | Billing | Yes | No | No | No | `companyId` + `ownerId` | `billing.controller.ts` |
| OWNER | Expenses | Yes | No | No | No | `companyId` + `ownerId` | `expenses.controller.ts:39,75` |
| OWNER | Maintenance / Work Orders / Inspections / Staff | Yes | No | No | No | `companyId` + `ownerId` | `maintenance.controller.ts` |
| OWNER | Documents | Yes | Yes (upload/create) | No | No | `companyId` + `ownerId` | `documents.controller.ts:70,79,119,144` |
| OWNER | Communications | Yes | Yes (conversations/messages; no broadcasts) | Yes (read) | No | `companyId` + participant | `communications.controller.ts:29-73` |
| TENANT | Tenants (`me`, Gate Passes, Packages) | Yes (`me`, passes, packages) | Yes (gate passes) | Yes (gate passes, packages) | Yes (gate passes) | `userId` / own `tenantId` | `tenants.controller.ts:74-140`, `tenants.service.ts` |
| TENANT | Leases | Yes (+ PDF) | No | No | No | `tenant.userId` | `leases.controller.ts:39,78,98` |
| TENANT | Billing | Yes (own invoices/payments) + `payments/quote` | No | No | No | `tenant.userId` | `billing.controller.ts:25,63,81,188,229` |
| TENANT | Maintenance | Yes (own requests) | Yes | No | No | `tenant.userId` | `maintenance.controller.ts:40,195,226` |
| TENANT | Documents | Yes (own/non-blocked) | Yes (upload/create) | No | No | `tenant.userId` | `documents.controller.ts:70-145` |
| TENANT | Communications | Yes | Yes (messages only) | Yes (read) | No | Participant | `communications.controller.ts:29,56,72` |
| TENANT | Properties / Expenses / Leasing / Users / Settings | No | No | No | No | Denied (`403`) | `@Roles` exclusions |
| STAFF | Packages (`tenants/services/packages`) | No | Yes | Yes | No | `companyId` | `tenants.controller.ts:129,139` |
| STAFF | Maintenance / Work Orders / Inspections | Yes (**Gap:** `findAll` unfiltered by `staffUserId`) | No | Yes (assigned only) | No | `assignedUserId` / `inspectorId` (except `findAll`) | `maintenance.controller.ts:40-236`, `maintenance.service.ts:10-491` |
| STAFF | Communications | Yes | Yes (messages only) | Yes (read) | No | Participant | `communications.controller.ts:29,56,72` |
| STAFF | Properties / Leases / Billing / Expenses / Documents / Users / Settings | No | No | No | No | Denied (`403`) | `@Roles` exclusions |

### Role Scheduled for Removal: `COLLECTION`
- Currently granted `@Roles` access in: `billing.controller.ts` (create/update invoices, quote/record payments, view summaries/ledger), `tenants.controller.ts` (list/create/view tenants, view gate passes/packages), `properties.controller.ts` (view), `leases.controller.ts` (view), `expenses.controller.ts` (view), `documents.controller.ts` (view/download), `communications.controller.ts` (list).
- See `COLLECTION_ROLE_REMOVAL_IMPACT_REPORT.md` for full removal plan.
