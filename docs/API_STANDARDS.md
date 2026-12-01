# API Standards (`/api/v1`)

## 1. Base Prefix

All endpoints are served under `/api/v1`.

---

## 2. Validation Rules

Global `ValidationPipe` is configured in `src/main.ts`:
- `whitelist: true` — strips unknown properties from request payloads.
- `forbidNonWhitelisted: true` — rejects requests containing unexpected fields with `400 Bad Request`.
- `transform: true` — transforms plain JSON payloads into typed DTO class instances.

---

## 3. Standard Error Response Format

Handled by `GlobalExceptionFilter` (`src/common/filters/global-exception.filter.ts`):

```json
{
  "error": {
    "code": "BAD_REQUEST",
    "message": ["Validation failed"],
    "timestamp": "2026-11-27T13:15:00.000Z",
    "path": "/api/v1/example"
  }
}
```

- Stack traces, SQL errors, and connection strings are **never** returned to clients.

---

## 4. Phase 1 Endpoint: Health Check

`GET /api/v1/health`

Response (`200 OK`):
```json
{
  "status": "ok",
  "timestamp": "2026-11-27T13:15:00.000Z",
  "application": "WhatsLandlord API",
  "version": "0.1.0",
  "database": {
    "status": "connected",
    "type": "MySQL 8.0+ (InnoDB)"
  }
}
```
If MySQL is unreachable, `status` returns `"degraded"` and `database.status` returns `"disconnected"` without exposing credentials or error details.
