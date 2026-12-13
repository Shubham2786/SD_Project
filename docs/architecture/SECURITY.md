# Security & Privacy Architecture

## 1. Authentication
- **Password Hashing**: Argon2id (`argon2` Node library with explicit memoryCost/timeCost/parallelism).
- **Access Tokens**: Short-lived JWT (`15m` default) signed with HS256/RS256 secret from validated config.
- **Refresh Tokens**: Cryptographically random opaque tokens; stored hashed (SHA-256) in `refresh_sessions`.
- **Rotation & Reuse Detection**: Every refresh rotates the token family; presenting an already-rotated token revokes the entire session family and emits an `AuditEvent`.
- **Client Storage**:
  - Web (`apps/web`): `HttpOnly`, `SameSite=Lax`, `Secure` (in HTTPS) cookies + double-submit/header CSRF protection on cookie-authenticated mutations. No tokens in `localStorage`.
  - Mobile (`apps/mobile`): `expo-secure-store` for refresh/access tokens.
- **Rate Limiting**: Strict per-IP/account throttling on `/auth/login` and `/auth/refresh` without dropping valid authenticated SOS commands.

## 2. Authorization (RBAC + Resource Ownership)
Every REST endpoint and Socket.IO room subscription enforces both role (`@Roles(...)`) and resource ownership (`AuthorizationPolicyService`):
- `PATIENT`: Only emergencies where `callerId === user.id` or `patientProfile.userId === user.id`.
- `CREW`: Only ambulances assigned to them via active `CrewAssignment` and emergencies actively assigned to that ambulance.
- `HOSPITAL_STAFF`: Only their affiliated hospital's capacity and reservations (`user.hospitalId === hospitalId`).
- `DISPATCHER`: Active emergencies, escalations, ambulances, and audit views within their configured operational scope.
- `ADMIN`: User/ambulance/hospital/config administration; **restricted** from unrestricted clinical observation payloads unless explicitly authorized for audit scope.

## 3. Family Tracking Links
- Generated via `crypto.randomBytes(32).toString('base64url')`.
- Only `SHA-256(token)` is persisted in `tracking_tokens`; plaintext token is returned once at creation.
- Scoped strictly to one `emergencyId`, limited status + ambulance location fields, with `expiresAt` and `revokedAt`.
- Public endpoint sets `Referrer-Policy: no-referrer` and never logs tokens.

## 4. Data Minimization & Logging
- Pino logger redacts `authorization`, `cookie`, `password`, `token`, `refreshToken`, `patientNotes`, and full location histories.
- Push notifications and SMS previews contain zero sensitive medical descriptions.
- Academic disclaimer: Does not claim formal HIPAA/GDPR certification.

