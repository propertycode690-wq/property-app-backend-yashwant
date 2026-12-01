# WhatsLandlord Backend Architecture

**Phase:** Phase 1 — Backend Foundation  
**Framework:** NestJS + TypeScript  
**Database:** MySQL 8.0+ (InnoDB) via Prisma ORM (`provider = "mysql"`)  
**API Prefix:** `/api/v1`

---

## 1. Architectural Style

WhatsLandlord's backend is structured as a **modular monolith** in NestJS:
- Each domain area (`auth`, `users`, `companies`, `properties`, `units`, `tenants`, `leases`, `invoices`, `payments`, `ledger`, `maintenance`, `documents`, `notifications`, `reports`) will live in its own NestJS module under `src/modules/`.
- Cross-cutting concerns (guards, filters, interceptors, decorators, pipes) live in `src/common/`.
- Configuration and environment validation live in `src/config/`.
- Database access (`PrismaService`) is provided globally by `DatabaseModule` under `src/database/`.

---

## 2. Request Lifecycle

1. **Helmet** sets secure HTTP headers.
2. **CORS** restricts origins based on `CORS_ORIGINS`.
3. **Global Prefix** routes all endpoints under `/api/v1`.
4. **Global ValidationPipe** (`whitelist: true`, `forbidNonWhitelisted: true`, `transform: true`) validates and strips unexpected properties from DTOs.
5. **Guards** *(Phase 2+)*: `JwtAuthGuard` → `RolesGuard` → `CompanyScopeGuard`.
6. **Interceptors**: `LoggingInterceptor` logs method, URL, and duration without leaking credentials or request bodies.
7. **Exception Filter**: `GlobalExceptionFilter` normalizes all errors into `{ error: { code, message, timestamp, path } }` without exposing stack traces or DB internals.

---

## 3. Phase Boundaries

- **Phase 1 (Current):** NestJS setup, `@nestjs/config` validation, Prisma + MySQL connection lifecycle, `/api/v1/health`, global exception filter, logging interceptor, placeholder security guards, and documentation.
- **Phase 2+ (Pending Approval):** Authentication, RBAC, core domain modules, and financial/ledger modules (blocked pending client sign-off on the 15 financial business rules).
