# Security Specification — Ev Kütüphanem

## 1. Data Invariants
1. Every document in `/books/{bookId}` and `/locations/{locationId}` belongs strictly to a single authenticated user via an immutable `userId` matching `request.auth.uid`.
2. Unauthenticated users or users with unverified emails cannot create, update, or delete books or locations.
3. Users can only `get`, `list`, `update`, and `delete` documents where `resource.data.userId == request.auth.uid`.
4. All document IDs (`bookId`, `locationId`) and `userId` values must match `^[a-zA-Z0-9_\-]+$` with length 1–128.
5. Every string field has strict min/max length boundaries synchronized verbatim with `firebase-blueprint.json` (`title`: 1..200, `author`: 1..150, `location`: 1..100, `notes`: 0..500, `Location.name`: 1..100).
6. `Book.status` must strictly belong to `['okunacak', 'okunuyor', 'okundu']`.
7. No shadow/unknown fields are permitted (`hasAll` + `hasOnly`).
8. `createdAt` is immutable after creation and must equal `request.time` on create; `Book.updatedAt` must equal `request.time` on create and update.

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Unauthenticated Create**: Creating a book or location with `request.auth == null`.
2. **Unverified Email Create**: Creating a book or location where `request.auth.token.email_verified == false`.
3. **Identity Spoofing on Create**: Setting `userId` to `"other-user-uid"` while authenticated as `"user-1"`.
4. **Shadow Field Injection on Create**: Adding `"isAdmin": true` alongside valid Book or Location fields.
5. **Invalid Status Enum**: Creating or updating a book with `status: "odunc-verildi"`.
6. **Oversized String / Resource Poisoning**: Setting `title` to 201+ chars, `notes` to 501+ chars, or `Location.name` to 101+ chars.
7. **Empty Required Fields**: Creating a book with `title: ""` or a location with `name: ""`.
8. **Client-Forged Timestamp**: Setting `createdAt` or `updatedAt` to a client-provided timestamp instead of `request.time`.
9. **Cross-User Read (`get` / `list`)**: Authenticated `"user-2"` reading or listing books or locations owned by `"user-1"`.
10. **Immutable Field Hijack on Update**: Changing `userId` or `createdAt` during an update.
11. **Shadow Field Update**: Updating a book or location with an extra unknown key `"rating": 5`.
12. **Cross-User Delete**: Authenticated `"user-2"` deleting a book or location owned by `"user-1"`.
