# Security Specification — Veiffy Memory Tutor

## 1. Data Invariants

1. **Strict Owner Isolation**: Every document under `/users/{userId}` and its subcollections (`memories`, `conversations`, `messages`) is readable, listable, creatable, updatable, and deletable strictly by the authenticated, email-verified user whose `request.auth.uid` equals both the path `userId` and the document's `uid` / `userId` field.
2. **No User Directory Enumeration**: `/users/{userId}` forbids `list` queries entirely so student emails (PII) cannot be scraped.
3. **Referential Parent Integrity**: Creating a `memory` or `conversation` requires `/users/{userId}` to exist. Creating a `message` requires `/users/{userId}/conversations/{conversationId}` to exist.
4. **Immutable Ownership & Timestamps**: `uid` / `userId` and `createdAt` can never be mutated after creation. `createdAt` must equal `request.time` on create; `updatedAt` must equal `request.time` on create and update.
5. **Bounded Payloads & Strict Schemas**: Every string field enforces `.size()` bounds matching `firebase-blueprint.json`, every enum field enforces an allowlist, and bounded lists (`usedMemoryIds`, `usedMemorySummaries`) cap length at 10 items with string element type checks.

## 2. The "Dirty Dozen" Adversarial Payloads

| # | Target Path | Adversarial Payload / Action | Expected Result |
|---|-------------|------------------------------|-----------------|
| 1 | `/users/alice` | Unauthenticated `get` | `PERMISSION_DENIED` |
| 2 | `/users` | Signed-in `bob` attempts `list` to enumerate student emails | `PERMISSION_DENIED` |
| 3 | `/users/alice` | Signed-in `bob` attempts `get` on Alice's PII profile | `PERMISSION_DENIED` |
| 4 | `/users/alice/memories/m1` | Signed-in `alice` (`email_verified: false`) attempts `create` | `PERMISSION_DENIED` |
| 5 | `/users/alice/memories/m1` | Signed-in `bob` attempts `create` with `userId: "alice"` | `PERMISSION_DENIED` |
| 6 | `/users/alice/memories/m1` | Signed-in `alice` attempts `create` with shadow field `isAdmin: true` | `PERMISSION_DENIED` |
| 7 | `/users/alice/memories/m1` | Signed-in `alice` attempts `create` with invalid category `"secrets"` | `PERMISSION_DENIED` |
| 8 | `/users/alice/memories/m1` | Signed-in `alice` attempts `create` with 600-char `content` (> 500 max) | `PERMISSION_DENIED` |
| 9 | `/users/alice/memories/m1` | Signed-in `alice` attempts `update` changing `userId` to `"bob"` | `PERMISSION_DENIED` |
| 10 | `/users/alice/memories/bad..id!` | Signed-in `alice` attempts `create` with poisoned path ID | `PERMISSION_DENIED` |
| 11 | `/users/alice/conversations/c1/messages/msg1` | Signed-in `alice` attempts `create` with 12-item `usedMemoryIds` (> 10 max) | `PERMISSION_DENIED` |
| 12 | `/users/alice/conversations/c1/messages/msg1` | Signed-in `alice` attempts `update` rewriting `content` or `role` | `PERMISSION_DENIED` |

## 3. Verification Note

All 12 adversarial cases are blocked statically by:
- Default-deny catch-all at the top of `firestore.rules`.
- `isOwner(userId)` requiring `request.auth != null && request.auth.token.email_verified == true && request.auth.uid == userId`.
- `isValidId()` regex guard on all single-document paths.
- `isValidUserProfile`, `isValidMemory`, `isValidConversation`, and `isValidMessage` validation helpers called on every `create` and `update`.
- Action-based `affectedKeys().hasOnly(...)` branches on every `update` rule.
- Strict `request.time` timestamp checks and immutable `userId` / `createdAt` comparisons.
