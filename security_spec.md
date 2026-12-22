# Security Specification — เรือนเวชแผนไทย (Thai Traditional Medicine Clinic System)

## 1. Data Invariants
1. **Strict Multi-Tenant PII Isolation**: All collections (`visits`, `appointments`, `hisImportLogs`, `clinicSettings`) contain sensitive patient/clinic PII (`patientName`, `phone`, `hn`, `diagnosis`). Every document MUST carry an immutable `ownerId` matching `request.auth.uid`, and reads (`get`, `list`) are strictly restricted to `resource.data.ownerId == request.auth.uid` (or a verified bootstrapped admin).
2. **Email-Verified Authentication Only**: Every read and write operation requires `request.auth != null && request.auth.token.email_verified == true`.
3. **Strict Schema & Volumetric Bounds**: No unknown/shadow fields are allowed (`keys().hasOnly(...)` on create, `affectedKeys().hasOnly(...)` on update). Every string and array is strictly bounded in size, and procedure arrays are strictly allowlisted via `.hasOnly(...)`.
4. **Path Variable Hardening**: Every single-document operation (`get`, `create`, `update`, `delete`) validates document IDs via `isValidId(id)` (`^[a-zA-Z0-9_\-]+$`, max 128 chars).
5. **Temporal Integrity**: `createdAt` must equal `request.time` on creation and remain immutable on update; `updatedAt` must equal `request.time` on create and update.
6. **Terminal State Locking**: Once a visit or appointment transitions to `status == 'cancelled'`, non-admin users cannot perform further updates on that record.
7. **Immutable Audit Logs**: `hisImportLogs` documents are append-only (`update` denied) so import history cannot be tampered with.

## 2. The "Dirty Dozen" Payloads (Must Return PERMISSION_DENIED)
1. **Unauthenticated Read/Write**: Reading `/visits` or creating a visit without `request.auth`.
2. **Unverified Email Spoofing**: Authenticated user claiming admin email with `email_verified: false`.
3. **Cross-Tenant PII Snooping (`get`)**: User B attempting `get` on User A's `/visits/{visitId}` or `/appointments/{appointmentId}`.
4. **Unscoped List Scraping (`list`)**: User B attempting `list` on `/visits` without `where('ownerId', '==', uid)` or querying User A's `ownerId`.
5. **Identity Spoofing on Create**: User A creating a visit with `ownerId: "user_B"`.
6. **Shadow Field Injection**: Creating or updating a visit with extra ghost field `isVerified: true` or `role: "admin"`.
7. **ID Poisoning**: Creating `/visits/../../evil$id!` or a 200-character document ID.
8. **Resource Exhaustion / String Overflow**: Setting `notes` to a 5,000-character string (> 1000 maxLength) or `patientName` > 120 chars.
9. **Procedure Array Poisoning**: Setting `procedures: ["INVALID_PROC"]` or an array of 15 items (> 10 max) or empty array `[]`.
10. **Client Timestamp Forgery**: Setting `createdAt` to a backdated client timestamp instead of `serverTimestamp()` (`request.time`).
11. **Immutable Field Tampering**: Updating a visit's `ownerId`, `createdAt`, or `source` after creation.
12. **Terminal State Violation & Audit Log Tampering**: Updating a visit/appointment whose `existing().status == 'cancelled'` (as non-admin), or attempting `update` on `/hisImportLogs/{logId}`.
