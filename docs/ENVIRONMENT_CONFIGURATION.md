# Environment Configuration

Configuration is managed via `@nestjs/config` in `src/config/app.config.ts` and validated at startup by `validateConfig()`.

---

## 1. Setup

Copy `.env.example` to `.env`:
```bash
cp .env.example .env
```
**Never commit `.env` to version control.**

---

## 2. Environment Variables

| Variable | Required | Default | Description |
|---|---|---|---|
| `NODE_ENV` | No | `development` | Runtime environment (`development`, `staging`, `production`) |
| `APP_NAME` | No | `WhatsLandlord` | Application display name |
| `APP_PORT` | No | `3000` | HTTP server port (`1–65535`) |
| `DB_HOST` | No | `localhost` | MySQL hostname |
| `DB_PORT` | No | `3306` | MySQL port |
| `DB_USERNAME` | No | `""` | MySQL username |
| `DB_PASSWORD` | No | `""` | MySQL password |
| `DB_DATABASE` | No | `whatslandlord_dev` | MySQL database name |
| `DATABASE_URL` | **Yes** | — | Prisma MySQL URL: `mysql://USER:PASSWORD@HOST:PORT/DATABASE` |
| `CORS_ORIGINS` | In `production` | `""` | Explicit comma-separated allowed browser origins (no wildcard `*`; unapproved origins denied) |

---

## 3. Future Phase Variables (Commented in `.env.example`)

- **Phase 2 (Auth):** `JWT_ACCESS_SECRET`, `JWT_ACCESS_EXPIRATION`, `JWT_REFRESH_SECRET`, `JWT_REFRESH_EXPIRATION`, `ARGON2_MEMORY_COST`, `ARGON2_TIME_COST`, `ARGON2_PARALLELISM`
- **Phase 3+ (Storage / Email / Jobs):** `S3_*`, `SMTP_*`, `REDIS_HOST`, `REDIS_PORT`
