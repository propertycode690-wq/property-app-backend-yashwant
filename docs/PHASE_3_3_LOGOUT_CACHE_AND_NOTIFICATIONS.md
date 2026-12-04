# Phase 3.3 — Logout Cache Cleanup & Notification Producers

## 1. Session & Cache Cleanup on Logout

- **Previous Blocker:** [roleStore.ts](file:///c:/Users/abc/Desktop/yashwant%20projects/property-app/expo/src/store/roleStore.ts) removed `@whatslandlord_access_token` and `@whatslandlord_user`, leaving cached user/company/RBAC state in `@wll_pm_store_v2`, `@whatslandlord_company_profile_v1`, `@whatslandlord_rbac_matrix_v1`, and in-memory stores.
- **Implemented Fix:**
  - Defined `SESSION_STORAGE_KEYS_TO_CLEAR` in [roleStore.ts](file:///c:/Users/abc/Desktop/yashwant%20projects/property-app/expo/src/store/roleStore.ts) covering:
    - `@whatslandlord_access_token`
    - `@whatslandlord_user`
    - `@wll_pm_store_v2`
    - `@whatslandlord_company_profile_v1`
    - `@whatslandlord_rbac_matrix_v1`
  - Cleared all keys across both `AsyncStorage.multiRemove` and `window.localStorage.removeItem`.
  - Added `pmStore.clearSessionCache()` in [pmStore.ts](file:///c:/Users/abc/Desktop/yashwant%20projects/property-app/expo/src/store/pmStore.ts) and `permissionsStore.reset()` in [permissionsStore.ts](file:///c:/Users/abc/Desktop/yashwant%20projects/property-app/expo/src/store/permissionsStore.ts) invoked during `roleStore.logout()`.
  - Explicitly preserved app-level non-sensitive preferences (`@whatslandlord_language`, `@whatslandlord_currency_v1`, `@whatslandlord_fx_rates_v1`).

---

## 2. Database-Backed Notification Producers & Recipient Isolation

- **Previous Blocker:** Backend contained `NotificationsService` read/mark-read routes only (`0` notification creators).
- **Implemented Fixes:**
  - Added `NotificationsService.createNotification()` in [notifications.service.ts](file:///c:/Users/abc/Desktop/yashwant%20projects/property-app/backend/src/modules/notifications/notifications.service.ts) with unread-window deduplication (`dedupeWindowMs`, default `60,000 ms`) so repeated triggers do not flood the inbox.
  - Exported and imported `NotificationsModule` into [billing.module.ts](file:///c:/Users/abc/Desktop/yashwant%20projects/property-app/backend/src/modules/billing/billing.module.ts), [leases.module.ts](file:///c:/Users/abc/Desktop/yashwant%20projects/property-app/backend/src/modules/leases/leases.module.ts), and [maintenance.module.ts](file:///c:/Users/abc/Desktop/yashwant%20projects/property-app/backend/src/modules/maintenance/maintenance.module.ts).
  - Wired optional `@Optional() NotificationsService` injection into:
    1. `MaintenanceService.dispatchWorkOrder` -> notifies `dto.assignedUserId` (`WORK_ORDER_ASSIGNED`).
    2. `BillingService.recordPayment` -> notifies `tenant.userId` when linked (`RENT_PAYMENT_RECORDED`).
    3. `LeasesService.create` -> notifies `tenant.userId` when linked (`LEASE_CREATED`).
  - Existing `findAllForUser(userId)` and `markAsRead(id, userId)` scope strictly by `userId`. Notification delivery failures remain non-fatal to primary financial/lease/work-order transactions, and no external email/SMS provider was fabricated.
