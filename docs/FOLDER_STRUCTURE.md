# Backend Folder Structure

```text
backend/
├── prisma/
│   └── schema.prisma            # Prisma MySQL datasource + Phase 1 health model
├── src/
│   ├── common/
│   │   ├── decorators/          # @Roles() decorator placeholder
│   │   ├── filters/             # GlobalExceptionFilter
│   │   ├── guards/              # JwtAuthGuard, RolesGuard, CompanyScopeGuard placeholders
│   │   ├── interceptors/        # LoggingInterceptor
│   │   ├── pipes/               # Custom validation pipes (Phase 2+)
│   │   └── index.ts
│   ├── config/
│   │   ├── app.config.ts        # Typed config + startup env validation
│   │   └── index.ts
│   ├── database/
│   │   ├── database.module.ts   # Global DatabaseModule
│   │   ├── prisma.service.ts    # PrismaClient lifecycle + isHealthy()
│   │   └── index.ts
│   ├── health/
│   │   ├── health.controller.ts # GET /api/v1/health
│   │   ├── health.controller.spec.ts
│   │   ├── health.module.ts
│   │   └── index.ts
│   ├── modules/                 # Domain modules (Phase 2+)
│   ├── app.module.ts
│   └── main.ts
├── test/
│   ├── app.e2e-spec.ts
│   └── jest-e2e.json
├── docs/                        # Backend architecture & setup docs
├── .env.example
├── .eslintrc.js
├── .gitignore
├── .prettierrc
├── nest-cli.json
├── package.json
├── README.md
└── tsconfig.json
```
