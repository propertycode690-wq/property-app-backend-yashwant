# Property Hierarchy Database Migration Plan (Phase 7 & 8)

**Date:** 2026-12-03  
**Status:** **NOT EXECUTED (Pending Production DB Verification & Explicit Approval)**

---

## 1. Hierarchy Schema Compatibility
- `Property` (`companyId`, `ownerId`, `managerId`), `WorkOrder` (`assignedUserId`), and `PropertyInspection` (`inspectorId`) already exist in `backend/prisma/schema.prisma` and live MySQL.
- Existing `managerId` and `ownerId` assignments on `properties` are **100% preserved** without any schema alteration.

## 2. Pending `UserRole` Enum Migration (`COLLECTION` Removal)
- **Pre-Check Required on Production Railway MySQL (Not Run Locally):**
  ```sql
  SELECT id, email, full_name, company_id, is_verified
  FROM users
  WHERE role = 'COLLECTION';
  ```
- **If any `COLLECTION` users exist in production:** Do not delete them or auto-promote to `ADMIN`; with explicit approval, reassign to `PROPERTY_MANAGER`:
  ```sql
  UPDATE users SET role = 'PROPERTY_MANAGER' WHERE role = 'COLLECTION';
  ```
- **Apply Migration & Regenerate Prisma Client (Only After Approval):**
  ```sql
  ALTER TABLE users
  MODIFY COLUMN role ENUM('SUPER_ADMIN','PROPERTY_MANAGER','OWNER','TENANT','STAFF','ADMIN')
  NOT NULL DEFAULT 'PROPERTY_MANAGER';
  ```
  Followed by `npx prisma migrate deploy` (if using Prisma migrations) and `npx prisma generate`.

## 3. Rollback Considerations
- Re-add `'COLLECTION'` to `enum UserRole` in `schema.prisma` and run `ALTER TABLE users MODIFY COLUMN role ENUM('SUPER_ADMIN','PROPERTY_MANAGER','OWNER','TENANT','STAFF','COLLECTION','ADMIN') NOT NULL DEFAULT 'PROPERTY_MANAGER';` if rollback is required.
