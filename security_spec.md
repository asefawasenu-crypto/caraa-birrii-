# CARAA BIRRII — Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Default Deny**: No collection or path is readable or writable unless explicitly matched and authorized.
2. **PII Isolation**: Customer phone numbers, emails, and full legal names never appear inside `/competitions`, `/competitions/{id}/publicTickets`, or `/winners`. They are strictly isolated under `/users/{userId}/private/{docId}` (and server-side encrypted/hashed storage), readable only by the owning UID or a verified admin.
3. **Admin Integrity**: Administrative privilege requires either `request.auth.token.email_verified == true && request.auth.token.email == 'asefawosenu44@gmail.com'` OR existence of a trusted document at `/admins/{request.auth.uid}`. No client can write to `/admins` except the verified owner.
4. **Immutable Audit Logs**: `/auditLogs/{logId}` is strictly append-only. `update` and `delete` are unconditionally denied for everyone, including admins.
5. **Published Winner Protection**: Once a `/winners/{winnerId}` document has `status == 'published'`, non-admins cannot alter it, and admins can only issue a revision increment transitioning to `'corrected'` with a non-empty `correctionReason` (and server-side audit log entry). Deletion is forbidden.
6. **Public Ticket Subcollection Master Gate**: Every `/competitions/{competitionId}/publicTickets/{ticketNumber}` write checks that the parent competition document exists via `exists()` and strictly validates IDs and string lengths.
7. **Strict Validation Blueprints**: Every `create` and `update` calls a standalone `isValid[Entity]` helper with exact `hasAll` / `hasOnly` keys, type checks, size caps, and regex ID guards.

## 2. The "Dirty Dozen" Attack Payloads
1. **Identity Spoofing on User Profile**: Authenticated user `uid_a` writes `/users/uid_b` setting `uid: "uid_b"`. Expected: `PERMISSION_DENIED`.
2. **Self-Assigned Admin Role**: Authenticated user `uid_a` creates `/admins/uid_a` with `{ uid: "uid_a", role: "owner", email: "fake@example.com" }`. Expected: `PERMISSION_DENIED`.
3. **Spoofed Unverified Admin Email**: Caller presents `email: "asefawosenu44@gmail.com"` with `email_verified: false`. Expected: `PERMISSION_DENIED`.
4. **Shadow Field Injection on Competition**: Admin writes `/competitions/comp_1` with an extra field `autoRandomWinner: true`. Expected: `PERMISSION_DENIED`.
5. **PII Leak Read Attempt**: User `uid_a` reads `/users/uid_b/private/info`. Expected: `PERMISSION_DENIED`.
6. **PII Blanket List Scraping**: User `uid_a` lists `/users` or `/auditLogs`. Expected: `PERMISSION_DENIED`.
7. **Orphaned Public Ticket**: Admin writes `/competitions/nonexistent/publicTickets/001`. Expected: `PERMISSION_DENIED`.
8. **Resource Poisoning via Oversized ID**: Caller attempts write to `/competitions/${'a'.repeat(500)}`. Expected: `PERMISSION_DENIED`.
9. **Value Poisoning on Winner Prize Amount**: Admin updates `/winners/w_1` with `prizeAmount: "one million"` (string instead of number). Expected: `PERMISSION_DENIED`.
10. **Silent Deletion of Published Winner**: Admin calls `delete` on `/winners/w_1`. Expected: `PERMISSION_DENIED`.
11. **Tampering with Audit Log**: Admin calls `update` or `delete` on `/auditLogs/log_1`. Expected: `PERMISSION_DENIED`.
12. **Client Timestamp Forgery**: Caller creates `/auditLogs/log_2` with backdated `createdAt` not matching `request.time`. Expected: `PERMISSION_DENIED`.
