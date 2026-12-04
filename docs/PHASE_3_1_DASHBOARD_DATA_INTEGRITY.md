# Phase 3.1 — Dashboard & Reports Data Integrity Report

**Files Modified / Created:**
- `expo/src/utils/dashboardMetrics.ts` (new pure aggregation helpers)
- `expo/src/app/(tabs)/dashboard.tsx`
- `expo/src/app/reports.tsx`

---

## 1. Dashboard (`expo/src/app/(tabs)/dashboard.tsx`)

### Removed Hardcoded / Misleading Elements
1. **`INCOME_EXPENSE_DATA` (`0` static template), `REVENUE_GROWTH_DATA` (`0.72`..`0.97` curve + `$135,000`), `OCCUPANCY_TREND_DATA` (`88`..`93` + `93%`)** — deleted completely.
2. **`DRILLDOWN_DATASETS` hardcoded samples** (`"Divyansh Pal 2"`, `"Marcus Vance"`, `"HVAC Seasonal Servicing"`, `"Property Insurance"`, `"INV-2026-104 • Devon Brooks"`, `"WO-809 • Apex Plumbing"`) and fallback spread `...DRILLDOWN_DATASETS` — deleted completely; replaced with real API-backed datasets and `$0` / empty-list fallbacks when no records exist.
3. **Fake `↗ +4.2%` pill on Occupancy Rate card** — replaced with `{occupiedUnitsCount}/{totalUnitsCount} Units`.
4. **Static Operational Summary Pills (`$0` Pending Rent, `1` Open Maintenance, `1` Expiring Soon)** — replaced with live database calculations (`pendingAmount + overdueAmount`, open maintenance request count, active leases expiring within 60 days).
5. **Hardcoded `92% Active` Resident Portal & Autopay Adoption card** — replaced with real **Leased Unit Coverage** (`occupiedUnitsCount` of `totalUnitsCount` units = `{occupancyRate}%`).
6. **Simulated Success Alerts (`Send Rent Reminder`, `Send Renewal Notice` referencing `"Divyansh Pal 2 (Room1)"`)** — replaced with direct navigation to `/communications` (`Message Residents`) and `/leasing` (`Manage Renewals`). No simulated success alerts remain.

### API Wiring Map (Property Manager Dashboard)

| UI Section | Backend Endpoint(s) | Empty / Unavailable Behavior |
|---|---|---|
| Properties & Units / Occupancy | `GET /api/v1/properties` | `0` properties, `0` units, `0%` occupancy |
| Monthly Rent KPI & Breakdown | `GET /api/v1/billing/monthly-rent` | `$0` / empty lease & payment breakdown |
| Monthly Expenses KPI & Breakdown | `GET /api/v1/billing/monthly-expenses` | `$0` / empty category breakdown |
| Income vs Expenses (Trailing 6 Mo) | `GET /api/v1/payments`, `GET /api/v1/expenses` | All 6 months `$0` + `"No payment or expense transactions recorded in the last 6 months."` |
| Revenue Growth (Trailing 6 Mo) | Aggregated from `GET /api/v1/payments` | `$0` collected + flat `0%` bars |
| Occupancy Trend | No historical monthly snapshot API in backend | Displays live current occupancy (`{occupancyRate}%`) + explicit notice: `"Historical monthly occupancy trend is unavailable without snapshot history."` |
| Pending Rent Pill & Drilldown | `GET /api/v1/billing/dashboard`, `GET /api/v1/invoices` | `$0` / empty invoice list |
| Open Maintenance Pill & Drilldown | `GET /api/v1/maintenance` | `0` / empty work queue |
| Expiring Soon Pill & Drilldown | `GET /api/v1/leases` | `0` / empty lease list |

*(Note: Super Admin dashboard already queried live `/api/v1/properties` and `/api/v1/billing/superadmin-summary`.)*

---

## 2. Reports (`expo/src/app/reports.tsx`)

### Removed Static Sample Data
1. Removed hardcoded `$8,000.00` total income, `$400.00` expenses, `$7,600.00` net profit, and static `"Rental Revenue (Property 1 • Room1 & R2)"` / `"Property Maintenance & Repairs"` line items from `REPORTS_CATALOG`.
2. Removed hardcoded `PROPERTY_FILTER_OPTIONS` (`"Oakridge Heights"`), `UNIT_FILTER_OPTIONS` (`"Suite B / 204"`), and `TENANT_FILTER_OPTIONS` (`"Divyansh Pal 2"`, `"Marcus Vance"`, `"Elena Rostova"`); replaced with dynamic unique sets extracted from `liveUnits` and `liveTenants`.
3. Removed `pmStore.getUnits()` / `pmStore.getTenants()` fallback inside report generation so reports strictly reflect API data (`[]` if empty).
4. Fixed hardcoded defaults:
   - `occupancyPercentage`: `0%` when `totalUnitsCount === 0` (was `100%`).
   - `onTimeRate`: computed from `(totalTenants - delinquentTenants.length) / totalTenants` (`0%` when `0` tenants; was hardcoded `100%`).
   - Rent Roll unit cards: removed `'2,000'` fallback rent/deposit and `'2026-10-01 to 2027-09-30'` fallback lease dates.
   - Occupancy unit cards: removed `'1' Beds / '1' Baths / '750' sqft` fallback.
   - Maintenance cards: removed `$150` fallback (`m.estimatedCost || 150` -> `formatCurrency(Number(m.estimatedCost || 0))`).
   - Payment History cards: fixed `p.paidDate` (`undefined` after mapping) -> `p.date || 'Date N/A'` and replaced hardcoded `"Verified"` status with `filteredPayments.length > 0 ? 'Recorded' : 'Empty'`.
   - Export History Logs modal: removed misleading `"Audit File Downloaded"` alert; clarifies session export record must be regenerated cleanly via report CSV/Excel/PDF buttons.
5. Added `GET /api/v1/expenses` alongside existing `/api/v1/properties`, `/api/v1/tenants`, `/api/v1/payments`, and `/api/v1/maintenance` so `TOTAL EXPENSES`, `NET PROFIT`, and P&L breakdown lines reflect real DB expense rows.
