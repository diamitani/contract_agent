# ArtispreneurContracts Security Specification

## 1. Data Invariants
1. **Strict PII Isolation**: `/users/{userId}` documents contain user email and profile metadata; only the authenticated owner (`request.auth.uid == userId`) can read or write them. Blanket `list` on `/users` is denied.
2. **Contract Ownership Integrity**: Every `/contracts/{contractId}` document requires `ownerUid == request.auth.uid` on creation, prevents `ownerUid` and `createdAt` mutation on update, and enforces `resource.data.ownerUid == request.auth.uid` on `get`, `list`, `update`, and `delete`.
3. **E-Signature Envelope Integrity & Terminal State Locking**:
   - `/signatureRequests/{token}` requires an unguessable alphanumeric/hyphen token (`size >= 16 && size <= 128`) as the document ID matching `data.token`.
   - `list` is strictly scoped to `resource.data.ownerUid == request.auth.uid` (no public listing of envelopes).
   - Single-document `get` is permitted by exact unguessable token so external signers can load their contract signing room.
   - Signer completion updates may ONLY mutate `['signers', 'status', 'auditLog', 'updatedAt', 'completedAt']` and are rejected once `existing().status == 'completed'` (terminal state lock). `contractContent`, `contentHash`, `ownerUid`, `token`, and `createdAt` are strictly immutable.
4. **Temporal Integrity**: `createdAt == request.time` on creation and `updatedAt == request.time` on creation and update.
5. **Bounded Sizes & Anti-Shadow Fields**: Every string field enforces `.size()` limits, bounded arrays (`signers.size() <= 10`, `auditLog.size() <= 50`), and strict `hasAll` / `hasOnly` key allowlists.

## 2. Dirty Dozen Adversarial Payloads
1. **Unauthenticated User Profile Read**: `GET /users/user123` without auth -> `PERMISSION_DENIED`.
2. **Cross-User PII Read**: `GET /users/victimUid` as `attackerUid` -> `PERMISSION_DENIED`.
3. **Shadow Field Injection on Profile**: `CREATE /users/uid` with `isAdmin: true` -> `PERMISSION_DENIED`.
4. **Spoofed Owner on Contract Create**: `CREATE /contracts/c1` with `ownerUid: "victim"` -> `PERMISSION_DENIED`.
5. **Unscoped Contract List Scraping**: `LIST /contracts` without `where('ownerUid', '==', uid)` -> `PERMISSION_DENIED`.
6. **Immutable Field Hijack on Contract Update**: `UPDATE /contracts/c1` changing `ownerUid` or `createdAt` -> `PERMISSION_DENIED`.
7. **Oversized Payload DoW**: `CREATE /contracts/c1` with 200KB `content` (> 150,000 chars) -> `PERMISSION_DENIED`.
8. **ID Poisoning**: `CREATE /contracts/invalid$$id` -> `PERMISSION_DENIED`.
9. **Public Envelope Enumeration**: `LIST /signatureRequests` as unauthenticated or non-owner -> `PERMISSION_DENIED`.
10. **Contract Tampering During Signing**: `UPDATE /signatureRequests/{token}` mutating `contractContent` or `contentHash` -> `PERMISSION_DENIED`.
11. **Post-Completion Replay**: `UPDATE /signatureRequests/{token}` when `existing().status == 'completed'` -> `PERMISSION_DENIED`.
12. **Client-Spoofed Timestamp**: `CREATE /contracts/c1` with arbitrary `createdAt` != `request.time` -> `PERMISSION_DENIED`.
