# ADR-0015: Authentication and Authorization Strategy

## Status
Accepted

## Context
Six distinct user roles access sensitive emergency, ambulance, hospital, and limited family tracking data across web and mobile apps.

## Problem
How do we provide strong session security across both browser and mobile clients while preventing IDOR (Insecure Direct Object References)?

## Alternatives Considered
1. **Long-lived JWT in `localStorage`**: Vulnerable to XSS exfiltration and cannot be revoked cleanly.
2. **Server sessions only**: Awkward for mobile native apps and Socket.IO handshakes.
3. **Short-lived JWT Access + Rotating Hashed Refresh Tokens + Server RBAC & Ownership Policies**: Best of stateless fast verification and revocable session security.

## Selected Approach
Argon2id password hashing, 15m JWT access tokens, SHA-256 hashed rotating refresh tokens with reuse detection, HttpOnly cookies + CSRF header for web, SecureStore + Bearer for mobile, and server-side resource authorization policies.

## Reasons
- Protects web against XSS token theft (`HttpOnly`) and CSRF (`SameSite=Lax` + CSRF token).
- Detects stolen refresh tokens via token family revocation.
- Enforces resource ownership at the API and Socket.IO gateway layers.

## Benefits & Drawbacks
- **Benefits**: Strong defense-in-depth, zero IDOR trust in UI state.
- **Drawbacks**: Refresh rotation requires careful client retry queuing for concurrent 401 responses.

## Consequences & Implementation References
- `apps/api/src/modules/auth/`, `apps/api/src/modules/authorization/`.

## Reconsideration Conditions
Add OIDC/SAML SSO adapter for hospital/dispatcher enterprise login in future production phases.

