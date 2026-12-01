# Security Architecture

## 1. Phase 1 Foundation

- **HTTP Security Headers:** `helmet` middleware enabled in `src/main.ts`.
- **CORS:** Controlled via `CORS_ORIGINS` environment variable.
- **Input Sanitization:** Strict `ValidationPipe` rejects unknown fields.
- **Error Hardening:** `GlobalExceptionFilter` suppresses stack traces and internal database errors.
- **Guard Placeholders:** `JwtAuthGuard`, `RolesGuard`, `CompanyScopeGuard`, and `@Roles()` decorator are scaffolded in `src/common/` for Phase 2.

---

## 2. Target Auth & RBAC Design (Phase 2+)

- **Password Hashing:** `argon2id` (`memoryCost: 65536`, `timeCost: 3`, `parallelism: 1`).
- **Tokens:** Short-lived JWT Access Token (`15m`) + opaque Refresh Token (`30d`, rotated on use, stored hashed in DB).
- **Roles:** `SUPER_ADMIN`, `COMPANY_ADMIN`, `PROPERTY_MANAGER`, `OWNER`, `TENANT`, `STAFF`, `COLLECTION_MANAGER`.
- **Multi-Company Isolation:** `CompanyScopeGuard` + Prisma `$extends` middleware enforcing `entity.company_id === req.user.companyId` (bypassed only for `SUPER_ADMIN` on SaaS endpoints).
