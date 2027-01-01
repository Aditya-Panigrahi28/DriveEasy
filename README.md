# DriveEasy — Customer Car Rental Demo

DriveEasy is a customer-facing Angular 22 application with an Express authentication API and MongoDB-backed customer accounts. The UI supports browsing a sample fleet, comparing sample rates, previewing a rental estimate, registering and signing in, and reviewing/cancelling demo bookings.

The authentication service includes real email-based password recovery. A customer requests a reset link, receives it at their registered email address, and uses the one-time link to choose a new password.

## Project scope and important limitations

- **Customer accounts and authentication are server-backed.** Passwords are salted and hashed with Node.js `scrypt`; browser local storage is not used for credentials or sessions. Sessions use random opaque tokens stored as hashes in MongoDB and sent to the browser in `HttpOnly` cookies.
- **Password recovery sends real email** through an SMTP provider. A reset token is generated with Node.js cryptographic randomness; only its SHA-256 hash is stored on the user record. The token expires after 30 minutes, only one reset token can be active for an account, and token consumption plus password update occur in one atomic MongoDB document update. A successful reset invalidates existing sessions.
- **The fleet and booking flow remain a portfolio demonstration.** Vehicle inventory and booking records are sample data; bookings are kept in the current browser's `localStorage`, not in MongoDB. They are not shared across browsers/devices and are not protected by server-side inventory locks. Do not treat them as real reservations.
- No real cash, card, UPI or other payment is collected. Cancellation/refund values are illustrative. Do not enter real driving licence, payment or other sensitive customer details.
- Customer email addresses are not verified at registration in this demo. A production service should verify ownership before allowing an account to be used. The optional public demo account is only for local testing; it uses a known password and a placeholder email that cannot receive password-reset mail. Register a test account using an email address you control to test real email delivery. Never reuse a personal password.

## Requirements

- Node.js `^22.22.3`, `^24.15.0` or `^26.0.0`; Node.js 24.24.0 is suitable.
- npm 10+
- MongoDB Community Server running locally, or a MongoDB Atlas connection string.
- An SMTP account/provider for real password-reset email.

Angular 22's supported Node.js and TypeScript ranges are documented in the [Angular version compatibility table](https://angular.dev/reference/versions). The checked-in frontend package pins Angular 22.3.x and TypeScript 6.0.x.

## Local setup on Windows / PowerShell

### 1. Start MongoDB

For a local MongoDB Community Server installation, start its Windows service from an elevated PowerShell terminal if it is not already running:

```powershell
Get-Service MongoDB
Start-Service MongoDB
```

This standalone local-server URI deliberately omits retryable-write options. If you use MongoDB Atlas instead, keep its URI private and put it only in `server/.env`; Atlas connection strings commonly use `mongodb+srv://.../?retryWrites=true&w=majority`. URL-encode special characters in the URI username/password. Configure the Atlas database user with access only to the `driveeasy` database and allow-list your current IP address.

### 2. Create the server environment file

From the project root:

```powershell
Copy-Item .\server\.env.example .\server\.env
```

Open `server/.env` and set the MongoDB connection and SMTP values. Do not paste secrets into source files or commit `server/.env`.

Example local MongoDB settings:

```env
NODE_ENV=development
HOST=127.0.0.1
PORT=4000
APP_ORIGIN=http://localhost:4200
APP_PUBLIC_URL=http://localhost:4200
TRUST_PROXY=false
MONGODB_URI=mongodb://127.0.0.1:27017/
MONGODB_DB=driveeasy
COOKIE_NAME=driveeasy_session
COOKIE_SECURE=false
SESSION_TTL_DAYS=7
RESET_TOKEN_TTL_MINUTES=30
```

Example SMTP settings (replace every placeholder):

```env
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=your-mailbox@gmail.com
SMTP_PASS=your-provider-app-password
SMTP_FROM="DriveEasy <your-mailbox@gmail.com>"
```

Use an SMTP credential or app password issued by your mail provider; do **not** use your normal mailbox password. For Gmail App Passwords, paste the 16-character value without spaces. For Gmail, App Passwords require 2-Step Verification and may not be available for every account; see [Google's App Password guidance](https://support.google.com/mail/answer/185833). Other SMTP providers may require a different host, port, TLS mode and credential.

### 3. Install both dependency sets

Run these commands from the project root:

```powershell
npm install
npm run setup:api
```

The first command installs Angular dependencies. The second installs the separate Express/MongoDB API dependencies. Each command generates its own lockfile (`package-lock.json` and `server/package-lock.json`). Commit both generated lockfiles after verifying the install; do not commit `server/.env`.

### 4. Verify SMTP before testing recovery

```powershell
npm run api:smtp-check
```

This checks that the configured SMTP server accepts the credentials. If it fails, fix the provider settings before testing the Forgot Password page. The API can run in development without SMTP, but password recovery returns a configuration error until SMTP is configured.

### 5. (Optional) Seed a local demo account

```powershell
npm run api:seed-demo
```

This creates `customer@driveeasy.com` with the public local-demo password `customer123` if the account does not already exist. The seed script refuses to run when `NODE_ENV=production`. This placeholder mailbox cannot receive email; use an account registered with an email address you control to test password reset.

### 6. Start the API and Angular frontend

Use **two VS Code terminals** from the project root.

Terminal 1 — API server:

```powershell
npm run api:dev
```

The API listens at `http://127.0.0.1:4000`. Check its health endpoint at [http://127.0.0.1:4000/api/health](http://127.0.0.1:4000/api/health). A successful response reports `database: "connected"` and `emailConfigured: true`.

Terminal 2 — Angular frontend:

```powershell
npm start
```

Open [http://localhost:4200](http://localhost:4200). The Angular development server proxies `/api` requests to the API server on port 4000. Keep both terminals running.

## Test the real password-reset flow

1. Open **Register** and create a customer account using an email address you can access. Use a password of 10–72 characters and a valid 10-digit Indian mobile number.
2. Sign out if necessary, then open **Login** and select **Forgot Password?**.
3. Enter the same registered email address and submit the request. The UI deliberately shows a generic acknowledgement that does not reveal whether an account exists.
4. Check the inbox (and spam/junk folder) for the DriveEasy message. The reset link expires after 30 minutes.
5. Open the link. The Reset Password page asks for a new password and confirmation. Submit it once.
6. Return to Login and sign in using the new password. The previous password and previous reset link must no longer work. Existing sessions are invalidated.

A repeated reset request invalidates the older link. A link can be used only once. If an email does not arrive, run `npm run api:smtp-check`, inspect the API terminal for an SMTP delivery error, and confirm that the provider allows the configured SMTP connection.

## Test accounts

The optional local seed account is:

| Email | Password |
|---|---|
| `customer@driveeasy.com` | `customer123` |

Do not use this public demo account to test email delivery. Its address is intentionally a placeholder. Register a separate account with an email address you control.

## Scripts

```bash
npm install                  # Install Angular dependencies
npm run setup:api            # Install Express/MongoDB API dependencies
npm start                    # Start Angular development server (port 4200)
npm run api:dev              # Start API server (port 4000)
npm run api:start            # Start API server without watch mode
npm run api:smtp-check       # Verify SMTP connectivity and credentials
npm run api:seed-demo        # Seed optional local demo customer
npm test                     # Frontend logic/client tests plus API/security tests
npm run check                # Angular production build
npm audit                    # Audit frontend dependency tree
npm --prefix server audit    # Audit API dependency tree
```

## API endpoints

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/health` | API/database/SMTP configuration health |
| POST | `/api/auth/register` | Create a customer account |
| POST | `/api/auth/login` | Verify credentials and issue an HttpOnly session cookie |
| GET | `/api/auth/me` | Restore the current server session |
| POST | `/api/auth/logout` | Revoke the current session |
| POST | `/api/auth/forgot-password` | Request a one-time reset email |
| POST | `/api/auth/reset-password` | Consume the reset token and update the password |

## Security design

- Passwords are hashed with salted Node.js `scrypt`; plaintext passwords are not stored.
- Session and reset tokens are generated with cryptographic randomness. Only SHA-256 token hashes are stored in MongoDB.
- Session cookies are `HttpOnly` and `SameSite=Lax`; `Secure` is enabled in production.
- Reset tokens are time-limited, one-use, replaced when a new request is made, and consumed atomically with the password update.
- Reset responses do not disclose whether an email address is registered. Reset and login routes are rate-limited.
- Password reset revokes sessions and increments a server-side session version, so previously issued cookies are rejected.
- Password reset email delivery errors are logged on the server without logging the reset token.
- The app sets a `no-referrer` policy so the reset URL-fragment token is not sent as a referrer to third-party resources.

Read [PASSWORD-RESET-SECURITY.md](PASSWORD-RESET-SECURITY.md) for details and deployment considerations.

## Production configuration notes

The API intentionally refuses to start in `NODE_ENV=production` unless `APP_ORIGIN` and `APP_PUBLIC_URL` use HTTPS, SMTP is configured, and `COOKIE_NAME` uses a `__Host-` prefix. Set `COOKIE_NAME=__Host-driveeasy_session`; production cookies are Secure, HttpOnly, Path=/ and do not set a Domain attribute. Configure a real MongoDB deployment, SMTP provider, TLS reverse proxy and correct `HOST` value for your hosting platform. Set `TRUST_PROXY=true` only behind a correctly configured trusted reverse proxy. The built-in rate-limit store is in-memory and is intended for a single API instance; use a shared rate-limit store when horizontally scaling.

The frontend uses relative `/api` URLs. In production, serve the Angular app and proxy `/api` to the Express API on the same site/origin, or configure an equivalent credentialed CORS and cookie arrangement deliberately. Never expose MongoDB or SMTP credentials to the browser.

## Images

Vehicle photos are loaded from Wikimedia Commons using model-specific file links. They require an internet connection. If a remote image fails, the local neutral vehicle placeholder is displayed. See [IMAGE-CREDITS.md](IMAGE-CREDITS.md) for attribution and licence details.

## Browser data migration and booking storage

The first server-authenticated app load removes legacy plaintext demo credentials and old browser booking records from the previous frontend-only version. This prevents old browser account IDs from being mixed with database customer IDs. After migration, new demo bookings remain in that browser's `localStorage`; they are not saved to MongoDB.

## Project structure

```text
src/app/components/        Customer pages (Home, Cars, Rent, Bookings, Login, Register, Forgot, Reset)
src/app/services/          Angular API authentication client and sample booking/fleet data
src/app/models/            TypeScript models
src/app/guards/             Customer sign-in guard
src/app/utils/              Rental date and conflict rules
server/src/                 Express API, MongoDB connection, auth routes, mailer and security helpers
server/test/                API integration and security tests
server/.env.example         Safe server configuration template
scripts/                    Frontend and authentication-client tests
.github/workflows/          GitHub Actions CI
```
