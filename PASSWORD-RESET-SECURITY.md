# DriveEasy password-reset security notes

This document describes the implemented local account-recovery flow. It is not a substitute for a security review before a public production launch.

## Credential and session storage

- Customer passwords are never stored as plaintext. The API uses a per-password random salt and Node.js `scrypt` (`N=32768`, `r=8`, `p=1`, 64-byte derived key).
- Login creates a 256-bit random opaque session token. MongoDB stores its SHA-256 hash; the raw token is sent only in an `HttpOnly`, `SameSite=Lax` cookie.
- Session records expire after the configured lifetime. Password reset increments the user's `sessionVersion`; the `/me` endpoint rejects any session carrying an older version. Session deletion is also attempted as cleanup.

## Reset-token lifecycle

1. `POST /api/auth/forgot-password` accepts an email address. When SMTP is configured, the API returns the same generic acknowledgement for an existing and non-existing account, applies a per-IP rate limit, and pads normal response time to reduce simple timing differences.
2. For an existing account, the API generates 32 random bytes and encodes them as a 43-character base64url token.
3. The raw token is included only in the reset email URL. MongoDB stores only the token's SHA-256 hash and a 30-minute expiry on the user record. A new request replaces the old active token.
4. The browser reads the token once, removes the token fragment from the visible URL, and sends the token in the reset POST body. The app also sets a `no-referrer` policy.
5. The API validates the token and expiry, hashes the new password, and atomically updates the same user document only when the stored token hash still matches and has not expired. The update removes the reset-token fields and increments `sessionVersion`. This makes a token single-use even when two reset submissions race.
6. The API invalidates existing sessions and sends a password-changed notification. If reset email delivery fails, the token fields are cleared only if they still refer to the failed message.

## Abuse controls

- Forgot-password requests are limited to 5 per IP per 15 minutes.
- Reset submissions are limited to 10 per IP per 15 minutes.
- Login and registration have separate rate limits.
- Unknown and known email addresses receive the same normal reset acknowledgement while SMTP is configured.
- Request bodies are size-limited; email and password fields are validated server-side.
- Helmet security headers, exact configured Origin checks on state-changing API requests, CORS allow-listing and JSON-only API requests are enabled.

The Express rate-limit package uses its default in-memory store. That is suitable for local development and a single API process; multiple production instances need a shared rate-limit store.

## Email configuration

The API uses Nodemailer SMTP. `server/.env` contains `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS` and `SMTP_FROM`. Use provider-issued SMTP credentials/app passwords rather than a normal mailbox password. Run `npm run api:smtp-check` before trying a reset in the UI.

The API deliberately returns HTTP 503 from the forgot-password endpoint when SMTP is not configured. When SMTP is configured but delivery later fails, the user still receives the generic acknowledgement; the API logs the delivery failure and clears that token. Check server logs and SMTP connectivity if the email does not arrive.

## Deployment requirements

- Use HTTPS for both `APP_ORIGIN` and `APP_PUBLIC_URL`.
- Use `COOKIE_NAME=__Host-driveeasy_session`; production cookies are Secure, HttpOnly, SameSite=Lax, Path=/ and have no Domain attribute.
- Keep MongoDB and SMTP credentials in the hosting provider's secret/environment manager. Never commit `server/.env`.
- Use a trusted reverse proxy and set `TRUST_PROXY=true` only when the proxy topology is correctly configured.
- Use a shared rate-limit store for multiple API instances.
- Configure MongoDB backups, monitoring, alerting, email delivery monitoring and an operational process for support requests.

## Scope limitations

DriveEasy's sample vehicle fleet and bookings remain browser-local demo data. This backend does not provide server-side booking storage, inventory locks, payment processing, refunds, verified customer email at registration, or real vehicle availability. Do not represent it as a live commercial rental platform without implementing and reviewing those systems separately.
