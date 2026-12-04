# P0.4 Database Migration Plan — Removing `COLLECTION` from `UserRole`

**Date:** 2026-12-03  
**Status:** **PENDING / BLOCKED ON PRODUCTION VERIFICATION & EXPLICIT APPROVAL**  
**Schema Change Prepared (Not Yet Applied to DB):** `backend/prisma/schema.prisma` (`enum UserRole` now contains `SUPER_ADMIN`, `PROPERTY_MANAGER`, `OWNER`, `TENANT`, `STAFF`, `ADMIN`).

---

## 1. Existing Enum Values
- **Previous DB Enum (`users.role`):** `'SUPER_ADMIN'`, `'PROPERTY_MANAGER'`, `'OWNER'`, `'TENANT'`, `'STAFF'`, `'COLLECTION'`, `'ADMIN'`
- **Target DB Enum (`users.role`):** `'SUPER_ADMIN'`, `'PROPERTY_MANAGER'`, `'OWNER'`, `'TENANT'`, `'STAFF'`, `'ADMIN'`

---

## 2. Existing `COLLECTION` User Impact & Production Verification Requirement
- **Local MySQL (`127.0.0.1:3306/propertyappdb`):** Verified `0` users with `role = 'COLLECTION'`.
- **Production Railway MySQL:** **NOT VERIFIED** (local `.env` does not contain production Railway credentials, and no production DB query was executed).
- **Mandatory Pre-Migration Check on Production:**
  ```sql
  SELECT id, email, full_name, company_id, is_verified
  FROM users
  WHERE role = 'COLLECTION';
  ```
- **Policy if Production Rows Exist:**
  - Do **NOT** delete user accounts.
  - Do **NOT** auto-promote to `ADMIN`.
  - With explicit admin approval, reassign any existing `COLLECTION` users to `PROPERTY_MANAGER` (least-privilege role that retains invoice/payment/tenant workflows) **before** altering the enum:
    ```sql
    UPDATE users SET role = 'PROPERTY_MANAGER' WHERE role = 'COLLECTION';
    ```

---

## 3. Safe Deployment Order
1. **Verify Production DB:** Run the read-only `SELECT` above on Railway MySQL; explicitly reassign any `COLLECTION` users if present.
2. **Deploy Backend Code First (or alongside migration once 0 `COLLECTION` rows exist):** Updated `@Roles` decorators already reject `COLLECTION` tokens cleanly.
3. **Apply Database Migration:**
   - Generate/apply Prisma migration (`npx prisma migrate dev --name remove_collection_role` locally, then `npx prisma migrate deploy` in production) **or** execute:
     ```sql
     ALTER TABLE users
     MODIFY COLUMN role ENUM('SUPER_ADMIN','PROPERTY_MANAGER','OWNER','TENANT','STAFF','ADMIN')
     NOT NULL DEFAULT 'PROPERTY_MANAGER';
     ```
4. **Regenerate Prisma Client:**
   - Run `npx prisma generate` in `backend/` (and in CI/Railway build) so `@prisma/client` `UserRole` matches the updated schema.
5. **Deploy Updated Expo Frontend / Rebuild APK:** Deploy web/APK with `COLLECTION` routes/UI removed.

---

## 4. Rollback Considerations
- If rollback is needed after enum removal, re-add `'COLLECTION'` to `enum UserRole` in `schema.prisma` and run:
  ```sql
  ALTER TABLE users
  MODIFY COLUMN role ENUM('SUPER_ADMIN','PROPERTY_MANAGER','OWNER','TENANT','STAFF','COLLECTION','ADMIN')
  NOT NULL DEFAULT 'PROPERTY_MANAGER';
  ```
- Note any user IDs that were reassigned from `COLLECTION` to `PROPERTY_MANAGER` prior to migration if you ever need to restore them.
