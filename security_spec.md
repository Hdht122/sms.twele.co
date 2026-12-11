# Firestore Security Specification (`security_spec.md`)

## 1. Data Invariants
1. User profiles (`/users/{userId}`) contain PII (`email`) and financial credit state (`balanceCents`); reads and writes are strictly isolated to `request.auth.uid == userId` with `email_verified == true`.
2. Channels (`/users/{userId}/channels/{channelId}`), verification messages (`/users/{userId}/messages/{messageId}`), and orders (`/users/{userId}/orders/{orderId}`) cannot exist without a verified parent `/users/{userId}` document and `ownerId == request.auth.uid`.
3. Verification messages cannot be created unless their referenced `channelId` exists under `/users/{userId}/channels/{channelId}`.
4. Document IDs (`userId`, `channelId`, `messageId`, `orderId`) must match `^[a-zA-Z0-9_\-]+$` and be at most 128 characters.
5. `createdAt`, `updatedAt`, and `receivedAt` timestamps must match server `request.time`.
6. Once a channel or order reaches a terminal status (`completed` or `expired` or `refunded`), subsequent updates are blocked.
7. Every create and update enforces strict key allowlists (`keys().hasAll(...) && keys().hasOnly(...)`) and `affectedKeys().hasOnly(...)` on update.

## 2. Adversarial "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Cross-User Profile Read**: User B attempts `get` on `/users/userA`.
2. **Unverified Email Write**: User A with `email_verified == false` attempts `create` on `/users/userA`.
3. **Shadow Field Injection on Profile**: User A creates `/users/userA` with extra field `isAdmin: true`.
4. **Identity Spoofing on Channel**: User A creates `/users/userA/channels/ch1` with `ownerId: "userB"`.
5. **Orphan Channel Creation**: User A creates `/users/userA/channels/ch1` before `/users/userA` exists.
6. **ID Poisoning**: User A attempts `create` on `/users/userA/channels/invalid$id..1500chars`.
7. **Orphan Message Injection**: User A creates `/users/userA/messages/m1` referencing non-existent `channelId: "missing"`.
8. **Payload Size Overflow**: User A creates a message with `body` exceeding 4,000 characters.
9. **Client Timestamp Forgery**: User A creates a message with `receivedAt` set to a past timestamp instead of `request.time`.
10. **Immutable Field Mutation**: User A updates `/users/userA` attempting to change `uid` or `createdAt`.
11. **Terminal State Mutation**: User A updates a channel whose `status` is already `"completed"` or `"expired"`.
12. **Blanket Collection List**: User B runs `list` on `/users/userA/messages` or `/users`.
