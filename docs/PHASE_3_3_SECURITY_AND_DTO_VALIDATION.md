# Phase 3.3 — Public Registration Security & Backend DTO Validation

## 1. Public Registration Lock-Down (`POST /api/v1/auth/register`)

- **Previous Blocker:** `AuthService.register` allowed public unauthenticated requests to self-assign `PROPERTY_MANAGER` (even by default when omitted) and `OWNER` (auto-creating companies), while [login.tsx](file:///c:/Users/abc/Desktop/yashwant%20projects/property-app/expo/src/app/(auth)/login.tsx) and [signup.tsx](file:///c:/Users/abc/Desktop/yashwant%20projects/property-app/expo/src/app/(auth)/signup.tsx) exposed self-signup portals for `OWNER` and `PROPERTY_MANAGER`.
- **Implemented Fix:**
  - Updated `ALLOWED_PUBLIC_REGISTRATION_ROLES` in [auth.service.ts](file:///c:/Users/abc/Desktop/yashwant%20projects/property-app/backend/src/modules/auth/auth.service.ts) strictly to `[UserRole.TENANT]` and defaulted omitted `role` to `UserRole.TENANT`.
  - Requests specifying `OWNER`, `PROPERTY_MANAGER`, `STAFF`, or `SUPER_ADMIN` now fail with `403 ForbiddenException`.
  - Removed unauthenticated auto-company creation from `register()` (`companyId` remains `undefined` until provisioned/linked via authorized internal workflow).
  - Updated [login.tsx](file:///c:/Users/abc/Desktop/yashwant%20projects/property-app/expo/src/app/(auth)/login.tsx) to show the `"Create New Account"` CTA strictly when `selectedRole === 'tenant'`, displaying role-provisioning notices for `Owner`, `Property Manager`, `Staff`, and `Super Admin`.
  - Locked [signup.tsx](file:///c:/Users/abc/Desktop/yashwant%20projects/property-app/expo/src/app/(auth)/signup.tsx) to `TENANT` payload submission only.
  - Updated [auth.service.spec.ts](file:///c:/Users/abc/Desktop/yashwant%20projects/property-app/backend/src/modules/auth/auth.service.spec.ts) to enforce all restricted roles.

---

## 2. Backend DTO Validation Enforcement (`ValidationPipe` + `forbidNonWhitelisted`)

NestJS `main.ts` configures `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true, transformOptions: { enableImplicitConversion: false } })`. Inline TypeScript interfaces previously bypassed decorator validation. Replaced them with strict `class-validator` DTO classes:

1. **Billing ([billing.dto.ts](file:///c:/Users/abc/Desktop/yashwant%20projects/property-app/backend/src/modules/billing/dto/billing.dto.ts) & [billing.controller.ts](file:///c:/Users/abc/Desktop/yashwant%20projects/property-app/backend/src/modules/billing/billing.controller.ts)):**
   - `CreateInvoiceDto`, `UpdateInvoiceDto`, `QuotePaymentDto`, `RecordPaymentDto`.
   - Enforces `@IsPositive()` numeric amounts, `@IsDateString()` due dates, `@IsEnum(PaymentMethod)` (rejects `'WIRE_TRANSFER'`), `@IsEnum(PaymentStatus)`, and strips/rejects unexpected fields.
2. **Users ([users.dto.ts](file:///c:/Users/abc/Desktop/yashwant%20projects/property-app/backend/src/modules/users/dto/users.dto.ts) & [users.controller.ts](file:///c:/Users/abc/Desktop/yashwant%20projects/property-app/backend/src/modules/users/dto/users.controller.ts)):**
   - `CreateUserDto`, `UpdateUserDto`, `UpdateUserStatusDto` (`@IsEmail()`, `@MinLength(6)`, `@IsIn(['Active', 'Suspended', 'Revoked'])`).
3. **Properties ([update-property.dto.ts](file:///c:/Users/abc/Desktop/yashwant%20projects/property-app/backend/src/modules/properties/dto/update-property.dto.ts) & [properties.controller.ts](file:///c:/Users/abc/Desktop/yashwant%20projects/property-app/backend/src/modules/properties/properties.controller.ts)):**
   - Replaced `Partial<CreatePropertyDto>`, `Partial<CreateUnitDto>`, and inline `{ managerId }` with `UpdatePropertyDto`, `UpdateUnitDto`, and `AssignManagerDto` so `PATCH /properties/:id` explicitly omits spoofing fields such as `companyId` under `forbidNonWhitelisted`.

---

## 3. Document Upload Orphan Cleanup ([documents.service.ts](file:///c:/Users/abc/Desktop/yashwant%20projects/property-app/backend/src/modules/documents/documents.service.ts))

Added `cleanupOrphanedFile(file)` inside `DocumentsService.uploadFile()` wrapped in `try / catch` so any transient file written to `DOCUMENTS_UPLOAD_DIR` by Multer `diskStorage` is deleted cleanly if company scope validation, property/tenant/lease reference checks, or Prisma persistence fail. Verified with disk-file regression test in `p10-phase3-3-remediation.spec.ts`.
