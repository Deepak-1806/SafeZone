# SafeZone Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Strict PII Isolation**: `/users/{userId}` and `/users/{userId}/contacts/{contactId}` contain PII (emails, phone numbers, personal notes) and are strictly readable, listable, and writable ONLY by the verified owning UID (`request.auth.uid == userId && request.auth.token.email_verified == true`).
2. **Parent Existence & Ownership Sync**: Creating a contact or SOS alert under `/users/{userId}/...` requires the parent `/users/{userId}` document to exist and `ownerId == request.auth.uid == userId`.
3. **Immutable Identity & Timestamps**: `uid`, `ownerId`, `id`, `shareId`, `triggerType`, and `createdAt` can never be changed after creation. `createdAt` and `updatedAt` must strictly equal `request.time`.
4. **Terminal State Locking**: Once an `sosAlerts` document reaches `status == 'resolved'` or `status == 'cancelled'`, no further updates are permitted.
5. **Non-PII Capability Live Shares**: `/liveShares/{shareId}` strictly denies all `list` operations (zero scraping/enumeration), requires unguessable `shareId` length `>= 20`, stores zero email/phone fields, and denies non-owner `get` immediately once `isActive` becomes `false`.
6. **Strict Schema Enforcement**: Every `create` verifies `keys().hasAll(...) && keys().hasOnly(...)`. Every `update` is wrapped in the entity validation helper and explicitly gates `incoming().diff(existing()).affectedKeys().hasOnly(...)`.

## 2. Adversarial "Dirty Dozen" Test Payloads (Must All Return PERMISSION_DENIED)
1. **Identity Spoof (Profile)**: User A creates `/users/userB` with `{ uid: "userB", ... }`.
2. **Shadow Field Injection (Profile)**: Owner creates `/users/userA` with extra `{ isAdmin: true }`.
3. **Unverified Email Write (Contact)**: User A (`email_verified: false`) creates `/users/userA/contacts/c1`.
4. **Cross-User Read (Contact)**: User B attempts `get` or `list` on `/users/userA/contacts`.
5. **Orphaned Contact Creation**: User A creates `/users/userA/contacts/c1` before `/users/userA` exists.
6. **Owner Immutability Tamper (Contact)**: User A updates `/users/userA/contacts/c1` changing `ownerId` to `"userB"`.
7. **Invalid Phone Format / Poisoning (Contact)**: User A creates contact with `phone: "DROP TABLE; 123"` or `name` of 5,000 characters.
8. **Terminal State Re-Open (SOS Alert)**: User A updates a `resolved` SOS alert back to `status: "active"`.
9. **Client Timestamp Forgery (SOS Alert)**: User A creates alert with client-provided `createdAt` != `request.time`.
10. **Out-of-Bounds Coordinates (LiveShare)**: User A sets `lat: 120.5` or `lng: -250.0` on `/liveShares/{shareId}`.
11. **LiveShare Enumeration Attack**: Any user runs `list` query on `/liveShares`.
12. **Revoked Share Snooping**: Non-owner executes `get` on `/liveShares/{shareId}` after owner sets `isActive: false`.
