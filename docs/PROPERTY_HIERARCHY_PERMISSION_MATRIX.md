# Property Hierarchy Permission Matrix (Target & Verified)

**Date:** 2026-12-03  
**Hierarchy:** `SUPER_ADMIN` (Platform) | `ADMIN` (Company) / `OWNER` (Owned Properties) → `PROPERTY_MANAGER` (Assigned Properties) → `TENANT` + `STAFF`

| Capability | SUPER_ADMIN | ADMIN | OWNER | PROPERTY_MANAGER | STAFF | TENANT |
|---|---|---|---|---|---|---|
| Create Property | Yes (any company) | Yes (own company) | Yes (own company, `ownerId` locked to self) | Yes (own company, `managerId` locked to self) | No | No |
| View Properties | All | Company | Owned (`ownerId`) | Assigned (`managerId`) | No | No |
| Assign / Change / Remove Manager | Yes | Yes (company) | Yes (owned properties only) | No (cannot reassign other managers) | No | No |
| Reassign / Clear Property `ownerId` | Yes | Yes (company) | No (`ForbiddenException`) | No (`ForbiddenException`) | No | No |
| Manage Units | Yes | Company | Owned properties | Assigned properties (`managerId`) | No | No |
| View Tenants | All | Company | Owned properties (`ownerId`) | Assigned properties (`managerId`) | No | Self (`/tenants/me`) |
| Create / Update Tenants & Leases | Yes | Company | No (read-only) | Assigned properties (`managerId`) | No | No |
| Create / List Staff | Yes | Company | View company staff (`GET /maintenance/staff`, `GET /users`) | Create & list company staff | No | No |
| Assign Work Orders / Inspections | Yes | Company | No (view only) | Assigned properties (`managerId`) | No | No |
| View / Update Maintenance & Work Orders | All | Company | Owned properties (view) | Assigned properties (`managerId`) | Assigned only (`assignedUserId` / `inspectorId`) | Own requests (`POST` + `GET`) |
| Billing (Invoices & Payments) | All (+ platform summary) | Company | Owned properties (view) | Assigned properties (`managerId`) | No | Own invoices/payments (view) + quote |
| Documents | All | Company | Owned properties (view + upload) | Assigned properties (`managerId`) | No | Own non-blocked (view + upload) |
| Communications | All | Company (+ broadcasts) | Company (+ start conversations) | Company (+ broadcasts) | Participant messages | Participant messages |
