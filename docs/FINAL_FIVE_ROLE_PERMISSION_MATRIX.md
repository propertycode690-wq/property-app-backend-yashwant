# Final Five-Role Permission Matrix (WhatsLandlord)

**Date:** 2026-12-03  
**Active Roles (5):** `SUPER_ADMIN`, `OWNER`, `PROPERTY_MANAGER`, `STAFF`, `TENANT`  
*(Removed Roles: `ADMIN`, `COLLECTION`)*

| Module / Capability | SUPER_ADMIN | OWNER | PROPERTY_MANAGER | STAFF | TENANT |
|---|---|---|---|---|---|
| **Auth / Login / JWT** | Full (Platform) | Full (Company-scoped) | Full (Company-scoped) | Full (Company-scoped) | Full (Self-scoped) |
| **Users & Roles (`/users`)** | Manage all 5 roles across companies | View & manage `PROPERTY_MANAGER`, `STAFF`, `TENANT` in own company (cannot manage `SUPER_ADMIN` or `OWNER`) | View & manage `PROPERTY_MANAGER`, `STAFF`, `TENANT` in own company (cannot manage `SUPER_ADMIN` or `OWNER`) | Denied (`403`) | Denied (`403`) |
| **Company Settings (`/settings`)** | View & Update (`?companyId=`) | View & Update (own `companyId`) | View & Update (own `companyId`) | Denied (`403`) | Denied (`403`) |
| **Properties & Units (`/properties`)** | Full CRUD + `assign-manager` | Create (`ownerId` locked to self), View, Update (`ownerId` immutable), Delete, Manage Units (`createUnit`, `updateUnit`, `deleteUnit`), `assign-manager` (all scoped to `ownerId`) | Create (`managerId` locked to self), View, Update (`ownerId` immutable), Delete, Manage Units (all scoped to `managerId`; no `assign-manager`) | Denied (`403`) | Denied (`403`) |
| **Tenants (`/tenants`)** | Full CRUD | View tenants of owned properties (`GET /tenants`, `GET /tenants/:id`, scoped to `ownerId`) | Full CRUD + Gate Passes & Packages (scoped to `managerId`) | Create & update Packages (`POST/PATCH /tenants/services/packages`) | View own profile (`/tenants/me`), CRUD own Gate Passes, Update own Packages |
| **Leases (`/leases`)** | Full CRUD + PDF | View + PDF (owned properties) | Full CRUD + PDF (`managerId` properties) | Denied (`403`) | View + PDF (own leases) |
| **Leasing (`/leasing`)** | Full CRUD (leads, apps, screenings) | View leads & applications (owned properties) | Full CRUD (leads, apps, screenings; `managerId` properties) | Denied (`403`) | Denied (`403`) |
| **Billing & Financial (`/invoices`, `/payments`, `/billing/*`)** | Full CRUD + `superadmin-summary` | Read-only (owned properties: invoices, payments, owner-summary, dashboard, audit-ledger, monthly-rent, monthly-expenses) | Full CRUD (create/update/delete invoices, record payments, summaries & ledger; `managerId` scoped, no `superadmin-summary`) | Denied (`403`) | View own invoices/payments + `POST /payments/quote` |
| **Expenses (`/expenses`)** | Full CRUD + payments | Read-only (owned properties) | Full CRUD + payments (`managerId` properties) | Denied (`403`) | Denied (`403`) |
| **Maintenance, Work Orders, Staff & Inspections (`/maintenance`)** | Full CRUD | View maintenance, overview, staff, inspections, work orders (owned properties) + assign/unassign staff to owned properties | Full CRUD (requests, work orders, inspections, create staff, assign staff to `managerId` properties, dispatch work orders to assigned `STAFF`) | View/Update assigned maintenance, work orders (`assignedUserId`), inspections (`inspectorId`), view assigned properties | Create maintenance request + View own requests |
| **Documents (`/documents`)** | View, Upload/Create, Delete | View, Download, Upload/Create (owned properties) | View, Download, Upload/Create, Delete (`managerId` properties) | Denied (`403`) | View, Download, Upload/Create (own non-blocked docs) |
| **Communications (`/communications`)** | Full + Broadcasts | View, Start Conversations, Messages, Read (no broadcasts) | Full + Broadcasts | View, Messages, Read | View, Messages, Read |
