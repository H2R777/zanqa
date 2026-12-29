# ZANQA Squad Rooms Security Specification

## 1. Data Invariants
- A `SquadRoom` document ID must be a normalized 4–6 character uppercase alphanumeric code (`^[A-Z0-9]{4,6}$`).
- `hostId` is immutable and must equal `request.auth.uid` on creation.
- `memberIds` is strictly bounded between `1` and `4` entries; a player may only add or remove their own UID.
- `collectedEchoIds` is strictly bounded to at most `12` entries.
- All timestamps (`createdAt`, `updatedAt`, `joinedAt`) must equal `request.time`.
- Subcollections (`members`, `messages`, `pings`) require membership in the parent room (`request.auth.uid in parent.data.memberIds`).
- Non-members may only `get` a specific room document by exact code (never `list` arbitrary rooms).
- Unauthenticated or unverified users (`email_verified != true`) are denied all reads and writes.

## 2. The "Dirty Dozen" Attack Payloads (All Must Fail with PERMISSION_DENIED)
1. **Unauthenticated create**: `{ "code": "ABCD" }` with `auth: null`.
2. **Unverified email spoof**: Authenticated user with `email_verified: false` creating `/rooms/ABCD`.
3. **Invalid ID poisoning**: Creating `/rooms/invalid!id_that_is_way_too_long`.
4. **Shadow field injection**: Creating `/rooms/ABCD` with extra key `"isAdmin": true`.
5. **Host spoofing**: Creating `/rooms/ABCD` with `"hostId": "victim_uid"`.
6. **Over-capacity squad**: Updating `/rooms/ABCD` `memberIds` with 5 UIDs.
7. **Kicking another player**: Non-host updating `memberIds` to remove another member's UID.
8. **Spoofed timestamp**: Creating `/rooms/ABCD` with `"createdAt": "2020-01-01T00:00:00Z"`.
9. **Blanket list scraping**: Running `list` on `/rooms` without `hostId == request.auth.uid`.
10. **Non-member message snooping**: Reading `/rooms/ABCD/messages` when `request.auth.uid` is not in `memberIds`.
11. **Oversized message payload**: Posting a message with `text.length === 500`.
12. **Terminal state mutation**: Updating `/rooms/ABCD` after `status == 'expired'`.
