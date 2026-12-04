# P0.5 Database Migration Plan — `PropertyStaff` Table & `UserRole` Cleanup

**Date:** 2026-12-03  
**Status:** **PENDING EXPLICIT APPROVAL (Not Executed on Local or Production DB)**

---

## 1. Schema Changes Ready in `backend/prisma/schema.prisma`
1. **New Join Table `property_staff` (`PropertyStaff`):**
   - Columns: `id` (`VARCHAR(36)` PK), `company_id` (`VARCHAR(36)`), `property_id` (`VARCHAR(36)`), `staff_id` (`VARCHAR(36)`), `assigned_at` (`DATETIME(3)`).
   - Constraints & Indexes: `UNIQUE (property_id, staff_id)`, `INDEX (company_id)`, `INDEX (staff_id)`, `ON DELETE CASCADE` to `companies`, `properties`, `users`.
2. **Existing P0.4 `UserRole` Enum Update (Held):**
   - Removes `COLLECTION` from `enum UserRole`.

---

## 2. Existing Data Compatibility & Preservation
- Existing `users` (`STAFF`, `PROPERTY_MANAGER`, `OWNER`, `TENANT`, `ADMIN`, `SUPER_ADMIN`), `properties`, `work_orders`, and `property_inspections` rows are **100% preserved** — `property_staff` is an additive table.
- **Optional Backfill After Creating `property_staff`:** Any `STAFF` user who already has existing `work_orders` on a property can optionally be backfilled into `property_staff` so existing open tickets remain reassignable:
  ```sql
  INSERT IGNORE INTO property_staff (id, company_id, property_id, staff_id, assigned_at)
  SELECT UUID(), p.company_id, mr.property_id, wo.assigned_user_id, NOW()
  FROM work_orders wo
  JOIN maintenance_requests mr ON mr.id = wo.request_id
  JOIN properties p ON p.id = mr.property_id
  WHERE wo.assigned_user_id IS NOT NULL;
  ```
- **Production `COLLECTION` Pre-Check (Required Before `UserRole` Alter):**
  ```sql
  SELECT id, email, company_id FROM users WHERE role = 'COLLECTION';
  ```

---

## 3. SQL Migration Steps (Execute Only After Approval)
```sql
CREATE TABLE IF NOT EXISTS `property_staff` (
  `id` VARCHAR(36) NOT NULL,
  `company_id` VARCHAR(36) NOT NULL,
  `property_id` VARCHAR(36) NOT NULL,
  `staff_id` VARCHAR(36) NOT NULL,
  `assigned_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE INDEX `property_staff_property_id_staff_id_key` (`property_id`, `staff_id`),
  INDEX `property_staff_company_id_idx` (`company_id`),
  INDEX `property_staff_staff_id_idx` (`staff_id`),
  CONSTRAINT `property_staff_company_id_fkey` FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `property_staff_property_id_fkey` FOREIGN KEY (`property_id`) REFERENCES `properties`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `property_staff_staff_id_fkey` FOREIGN KEY (`staff_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
```
After applying, stop any running backend process locking `query_engine-windows.dll.node` and run `npx prisma generate`.

---

## 4. Rollback Considerations
- To roll back `property_staff`: `DROP TABLE IF EXISTS property_staff;` (no existing `work_orders` or `users` data is lost).
