# ADMIN & COLLECTION Role Removal Database Migration Plan

**Date:** 2026-12-03  
**Status:** **NOT EXECUTED (Awaiting Production User Decision & Explicit Approval)**  
**Schema State:** `backend/prisma/schema.prisma` `enum UserRole` contains the **5 active roles**: `SUPER_ADMIN`, `PROPERTY_MANAGER`, `OWNER`, `TENANT`, `STAFF`.

---

## 1. Combined `ADMIN` + `COLLECTION` Enum Impact
- Both `COLLECTION` (P0.4) and `ADMIN` (P0.6) have been removed from `enum UserRole` in `backend/prisma/schema.prisma`.
- Removing both enum values from MySQL `users.role` can safely be handled in **one single `ALTER TABLE`** statement *after* verifying `0` rows have `role IN ('ADMIN', 'COLLECTION')`.
- **Foreign Keys & Relations:** `users.role` is a non-FK `ENUM` column; `properties`, `tenants`, `leases`, `work_orders`, `property_staff`, `rent_invoices`, `rent_payments`, `expenses`, and `documents` reference `users.id`, **not** `users.role`. Therefore, no foreign key constraints are affected.

---

## 2. Mandatory Production Pre-Check & Reassignment Decision
- **Local MySQL (`127.0.0.1:3306/propertyappdb`):** Verified `0` `ADMIN` and `0` `COLLECTION` users (`SUPER_ADMIN: 1`, `PROPERTY_MANAGER: 1`, `OWNER: 1`, `TENANT: 5`, `STAFF: 1`).
- **Production Railway MySQL:** **NOT VERIFIED / NOT QUERIED.** Never assume production has zero `ADMIN` or `COLLECTION` users.
- **Step 1 (Read-Only Pre-Check on Production):**
  ```sql
  SELECT id, email, full_name, role, company_id, is_verified
  FROM users
  WHERE role IN ('ADMIN', 'COLLECTION');
  ```
- **Step 2 (Explicit User Decision Required If Any Rows Are Found):**
  - Do **NOT** delete existing user accounts.
  - Recommended mapping (only execute with explicit approval after reviewing the accounts):
    - Legacy `ADMIN` users -> reassign to `OWNER` (company/property owner level) or `SUPER_ADMIN` (only if platform master):
      ```sql
      UPDATE users SET role = 'OWNER' WHERE role = 'ADMIN';
      ```
    - Legacy `COLLECTION` users -> reassign to `PROPERTY_MANAGER`:
      ```sql
      UPDATE users SET role = 'PROPERTY_MANAGER' WHERE role = 'COLLECTION';
      ```

---

## 3. Schema Migration Execution Steps (Only After Approval)
1. Stop any running local Node/NestJS process holding `backend/node_modules/.prisma/client/query_engine-windows.dll.node`.
2. Apply the `property_staff` table creation (from `P0_5_DATABASE_MIGRATION_PLAN.md`) and alter `users.role` on the target DB:
   ```sql
   ALTER TABLE users
   MODIFY COLUMN role ENUM('SUPER_ADMIN','PROPERTY_MANAGER','OWNER','TENANT','STAFF')
   NOT NULL DEFAULT 'PROPERTY_MANAGER';
   ```
3. Regenerate Prisma Client:
   ```powershell
   cd backend
   npx prisma generate
   ```

---

## 4. Rollback Plan
If rollback is required, restore the enum values before rolling back application code:
```sql
ALTER TABLE users
MODIFY COLUMN role ENUM('SUPER_ADMIN','PROPERTY_MANAGER','OWNER','TENANT','STAFF','COLLECTION','ADMIN')
NOT NULL DEFAULT 'PROPERTY_MANAGER';
```
*(Log the `id`s of any reassigned users before running `UPDATE` so they can be restored if needed.)*
