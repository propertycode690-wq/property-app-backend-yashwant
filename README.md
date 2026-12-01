# WhatsLandlord Backend API

NestJS + TypeScript + Prisma + MySQL 8.0+ (InnoDB) backend for the WhatsLandlord property management platform.

> **Current Phase:** Phase 1 — Backend Foundation only.  
> Authentication, RBAC, domain modules, and financial/ledger endpoints are intentionally deferred to later phases.

---

## Prerequisites

- **Node.js** 20+ LTS
- **npm** 10+
- **MySQL** 8.0+ (InnoDB engine)

---

## Installation

```bash
cd backend
npm install
cp .env.example .env
# Edit .env with your local MySQL credentials
npx prisma generate
```

---

## Available Scripts

| Command | Description |
|---|---|
| `npm run start:dev` | Run NestJS in watch mode |
| `npm run build` | Compile TypeScript to `dist/` |
| `npm run start:prod` | Run compiled production build (`node dist/main`) |
| `npm run lint:check` | Run ESLint check |
| `npm run test` | Run Jest unit tests |
| `npm run test:e2e` | Run Jest E2E tests |
| `npm run prisma:validate` | Validate `prisma/schema.prisma` |
| `npm run prisma:generate` | Generate Prisma Client |

---

## Health Endpoint

Once running (`npm run start:dev`):

- `GET http://localhost:3000/api/v1/health`

Returns application status, timestamp, version, and MySQL connectivity status (`connected` or `disconnected`).

---

## Documentation

- [Backend Architecture](docs/BACKEND_ARCHITECTURE.md)
- [Database Setup](docs/DATABASE_SETUP.md)
- [Environment Configuration](docs/ENVIRONMENT_CONFIGURATION.md)
- [API Standards](docs/API_STANDARDS.md)
- [Security Architecture](docs/SECURITY_ARCHITECTURE.md)
- [Folder Structure](docs/FOLDER_STRUCTURE.md)
