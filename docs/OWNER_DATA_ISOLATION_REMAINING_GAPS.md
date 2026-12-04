# OWNER DATA ISOLATION — REMAINING GAPS & DEPLOYMENT NOTES

## Honest Assessment of Boundaries Without Database Migration

All application-layer TypeScript/Prisma query isolation, guard checks, user creation hierarchy rules, and regression tests have been implemented and verified (`25/25` Jest suites / `145/145` tests passed). Per mandatory safety rules, **no database migrations, `prisma db push`, or production database queries/writes were executed**.

The following structural/deployment items remain outside application-code scope and require DBA/migration execution or production verification:

### 1. Explicit `User.ownerId` / `User.createdById` Column (Requires Prisma Migration)
- **Current Behavior:**
  - Every **new** `OWNER` created via `SUPER_ADMIN` (`POST /api/v1/users`) or public registration (`POST /api/v1/auth/register`) automatically receives an isolated `Company` + `CompanySetting`, providing strict 1:1 `companyId` + `ownerId` separation.
  - When multiple `OWNER`s share a **legacy single `companyId`**, `UsersService.buildActorVisibilityWhere()` restricts an `OWNER`'s `PROPERTY_MANAGER` / `STAFF` / `TENANT` queries strictly to users already linked to properties where `Property.ownerId === actorId`.
- **Remaining Edge Case in Shared Legacy Companies Only:**
  - Because `User` in `backend/prisma/schema.prisma` has no `ownerId` or `createdById` foreign key column, a brand-new `PROPERTY_MANAGER` created inside a **legacy shared `companyId`** (where `otherOwnerCount > 0`) who has **not yet been assigned** to any `Property` cannot be attributed to `OWNER A` vs `OWNER B` at query time, so `GET /api/v1/users?role=PROPERTY_MANAGER` conservatively hides unassigned PMs in shared-company mode (returning them only in the `POST /api/v1/users` creation response until assigned, or immediately upon migrating owners into dedicated companies).
- **Recommended Follow-up:** Add optional `ownerId` / `createdById` to `User` in a future scheduled Prisma migration, or migrate legacy multi-owner rows into dedicated `Company` records per `OWNER`.

### 2. Per-Company `CompanySetting` & Broadcast Isolation in Shared Legacy Companies
- `SettingsService` (`GET/PUT /api/v1/settings`) and `BroadcastRecord` (`CommunicationsService`) are keyed by `companyId` (no `ownerId` column on `CompanySetting` or `BroadcastRecord`).
- For newly created `OWNER`s (each given their own `Company`), `CompanySetting` and broadcasts are 100% isolated.
- For two legacy `OWNER`s still sharing the same `companyId` row, updating `/api/v1/settings` updates that shared `CompanySetting` row until those owners are split into separate `Company` records.

### 3. Pending Database Enum Migration (`ADMIN` / `COLLECTION`)
- Application code (backend + Expo) enforces only the 5 active roles (`SUPER_ADMIN`, `OWNER`, `PROPERTY_MANAGER`, `STAFF`, `TENANT`), and `AuthService` / `JwtStrategy` actively reject any legacy `ADMIN` or `COLLECTION` DB row.
- The database-level enum cleanup migration removing `ADMIN` and `COLLECTION` from the MySQL `User.role` enum in local/Railway MySQL remains intentionally unexecuted per database safety rules.

### 4. Unverified Against Live Railway Production & Interactive Mobile Runtime
- Unit and security suites verified all controller/service logic using mocked Prisma clients alongside `test:e2e` foundation checks (`app.e2e-spec.ts`), `tsc --noEmit`, `prisma validate`, ESLint, and `nest build`.
- Live end-to-end HTTP requests against a running MySQL/Railway database and interactive Expo device UI testing were not executed in this step and should be smoke-tested after scheduled migration deployment.
