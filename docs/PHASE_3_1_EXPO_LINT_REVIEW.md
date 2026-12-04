# Phase 3.1 — Expo ESLint Audit & Categorization

**Tool Executed:** `cd expo; npm run lint` (`expo lint`, ESLint v9 flat config)  
**Before Phase 3.1:** `282 problems (93 errors, 189 warnings)`  
**After Phase 3.1:** `266 problems (87 errors, 179 warnings)` (`-6 errors, -10 warnings`)

---

## 1. Fixes Applied Safely in Phase 3.1 (0 ESLint Errors in All Touched Files)

| File | Original Lint Issue | Safe Fix Applied |
|---|---|---|
| `expo/src/components/wll/CompanySettings.tsx` | 3 errors (`Cannot create components during render`: `Title`), 4 warnings (`import/first`, `unused-vars`, `exhaustive-deps`) | Hoisted `Title` outside `CompanySettingsContent`, reordered imports above constant declaration, added `isCompanyManager` dependency. (**Now 0 errors, 0 warnings**) |
| `expo/src/components/wll/GlobalNavigationDrawer.tsx` | 1 error (`Calling setState synchronously within an effect`), 6 warnings | Deferred expansion via `queueMicrotask` on `isOpen` and removed unused `RbacModule` type import. (**Now 0 errors**) |
| `expo/src/app/(tabs)/dashboard.tsx` | 1 error (`Calling setState synchronously within an effect`), unused `Alert` warning | Converted `DashboardScreen` session check to async `readPersistedSession()` and removed unused `Alert`. (**Now 0 errors**) |
| `expo/src/app/property/[id].tsx` | 1 error (`Calling setState synchronously within an effect`) | Initialized initial state lazily via `useState(() => buildInitialProperty(id))`. (**Now 0 errors**) |
| `expo/src/app/reports.tsx` | 1 error (`Cannot call impure function during render` at `Date.now()`), 3 warnings | Extracted `buildExportLogItem()` outside component, removed unused `drawerStore` import, changed `Array<Array<unknown>>` to `unknown[][]`. (**Now 0 errors**) |
| `expo/src/constants/theme.ts` | 1 warning (`Platform` unused after dead-code cleanup) | Removed unused `Platform` import. (**Now 0 errors, 0 warnings**) |

---

## 2. Categorization of Remaining `87` Pre-Existing Expo ESLint Errors

Per audit rules (no global rule disabling and no mass refactoring of unrelated files), remaining errors across untouched legacy/portal screens are categorized below:

| Category / ESLint Rule | Count | Affected Files | Classification & Notes |
|---|---:|---|---|
| **Unescaped JSX Entities** (`react/no-unescaped-entities`) | `46` | `(tabs)/properties.tsx` (`14`), `(tabs)/rent.tsx` (`9`), `OwnerPortal.tsx` (`8`), `StaffPortal.tsx` (`8`), `TenantPortal.tsx` (`7`) | Low-risk formatting/copy issue (`"` and `'` inside `<Text>`). Zero runtime failure in React Native; safe for a dedicated copy-cleanup pass if desired. |
| **React Compiler: Synchronous `setState` in `useEffect`** (`react-hooks/set-state-in-effect`) | `17` | `(tabs)/properties.tsx` (`1`), `(tabs)/rent.tsx` (`2`), `(tabs)/tenants.tsx` (`2`), `expenses.tsx` (`1`), `maintenance.tsx` (`2`), `notifications.tsx` (`1`), `owners.tsx` (`1`), `LeasingModule.tsx` (`1`), `OwnerPortal.tsx` (`3`), `StaffPortal.tsx` (`1`), `TenantPortal.tsx` (`2`) | Triggered when `useEffect` invokes `setLoading(true)` synchronously or syncs `params.subMenu` into local tab state. Safe to modernize gradually via async wrappers or derived state. |
| **React Compiler: Variable Accessed Before Declaration** (`react-hooks/immutability` / compiler TDZ) | `21` | `TenantPortal.tsx` (`10`), `StaffPortal.tsx` (`6`), `(tabs)/properties.tsx` (`3`), `OwnerPortal.tsx` (`2`), `(tabs)/tenants.tsx` (`1`) — *subset overlap total* (`21` total instances) | Triggered by `useEffect(() => { void loadData(); }, [])` appearing above `const loadData = async () => ...` inside large portal components. Safe in JS at runtime (called post-render), but violates strict React Compiler static ordering unless helpers are hoisted/moved above `useEffect`. |
| **React Compiler: Impure Function in Component Scope** (`react-hooks/purity`) | `3` | `(tabs)/rent.tsx` (`3` — `Date.now()` / `Math.random()` inside `handleSaveAndSendInvoice` / sub-handlers in 4,000-line component) | Architectural warning caused by large component size and inline ID/timestamp helpers; hoisting generator helpers outside `PropertyManagerRentView` would resolve cleanly when `rent.tsx` is refactored. |

> All `15` Phase 3.1 touched/created frontend files compile with `npx tsc --noEmit` (`0` errors) and pass `expo lint` with **`0` ESLint errors**.
