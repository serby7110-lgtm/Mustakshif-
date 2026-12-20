# Security Specification for Firestore & Storage Rules

## 1. Data Invariants
1. **Default Deny (Last Rule)**: Unspecified paths in both `firestore.rules` and `storage.rules` are denied by the final catch-all rule `allow read, write: if false;`.
2. **Admin Allowlist (Zero Email Checks)**: `isAdmin()` is true **only** when `request.auth != null` and `admins/{request.auth.uid}` exists in Firestore. Clients can never list or write `admins/*` (a signed-in user may only `get` their own `admins/{uid}` document). Legacy `/config/*` is completely locked down.
3. **Strict Owner Isolation & Read-Only Entitlements**: Only `request.auth.uid == userId` can read/write `/users/{userId}` and its subcollections, except `subscription` and `entitlement` which are strictly **read-only** for the owner (writes restricted to `isAdmin()` / trusted server Admin SDK).
4. **Image Validation & Abuse Prevention**:
   - `/images/{imageId}`: IDs strictly match `^[a-z0-9-]+$`, `mime` is only `image/webp` or `image/png`, decoded `size < 921,600` bytes (under 900 KB), `dataBase64 <= 1,228,800` chars, `width/height <= 1200`. Public `get`, non-admin `list` denied, admin writes only.
   - `/imageThumbs/{imageId}`: IDs strictly match `^[a-z0-9-]+$`, `mime` is only `image/webp` or `image/png`, `size < 204,800` bytes (under 200 KB), `dataBase64 <= 273,068` chars, `width/height <= 320`. Public `get`, non-admin `list` denied, admin writes only.
   - `/imageIndex/catalog`: single compact public `get` document (`list` denied, admin writes only, `entries <= 500`).
5. **Bounded User Documents & Schema Guards**: Every `create` uses `hasAll`/`hasOnly`; every `update` starts with `isValid*()` and enforces `affectedKeys().hasOnly(...)`; immutable fields (`uid`, `storyId`, `id`, `createdAt`) cannot change; no unbounded strings or arrays.

## 2. Dirty Dozen Attack Vectors
1. Unauthenticated read of `/users/user_a` -> DENIED.
2. Unauthenticated write to `/images/yarub-hero` -> DENIED.
3. Non-admin write to `/images/yarub-hero` or `/imageIndex/catalog` -> DENIED.
4. Client write or list on `/admins/{uid}` -> DENIED.
5. Email spoof (`email: 'serby7110@gmail.com'` with or without `email_verified`) not in `/admins/{uid}` -> DENIED.
6. Owner writing own `/users/user_a/subscription/current` or `/users/user_a/entitlement/current` -> DENIED.
7. Invalid image ID (`Bad_ID`, `a/b`, uppercase `Hero-1`) -> DENIED.
8. Oversized image (`size >= 921600`, `dataBase64 > 1228800`) or invalid mime (`image/svg+xml`, `image/jpeg`) -> DENIED.
9. Non-admin `list` query on `/images`, `/imageThumbs`, `/audioManifest`, or `/users` -> DENIED.
10. Shadow field injection (`isAdmin: true`, `subscription: { active: true }`) in `/users/{uid}` -> DENIED.
11. Cross-user read/write on `/users/user_b/**` -> DENIED.
12. Access to `/config/admins`, `/subscriptions/{tokenId}`, or any unspecified path -> DENIED.
