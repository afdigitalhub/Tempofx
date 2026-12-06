# TEMPOFX — MTF Intelligent Trading System

A private trading platform for phone and laptop (installable as an app). Phase 1: interface, sign-in,
profile, dashboard, light/dark mode, database. Trading figures shown today are **clearly labelled demo data**
until the MT5 bridge (Phase 2) is connected.

## Stack
- **Frontend:** plain HTML/CSS/JavaScript in `public/` (no build step), installable PWA (`manifest.webmanifest`, `sw.js`).
- **Backend:** Node.js 20+ (`server.js`), no framework; one dependency, `pg`.
- **Database:** PostgreSQL on Neon. Migrations in `db/migrations/` run automatically at start-up.
- **Hosting:** Render web service (`npm install` → `npm start`), HTTPS by Render.

## Environment variables
| Name | What it is |
|---|---|
| `DATABASE_URL` | Neon connection string (secret — set on Render only, never in GitHub) |
| `FOUNDER_EMAIL` | The email that becomes the founder/admin account when it registers |
| `PORT` | Set by Render automatically |

See `.env.example`.

## Security in Phase 1
- Passwords hashed with scrypt (salted); sessions are random tokens in HttpOnly, Secure, SameSite cookies; only a SHA-256 of each token is stored.
- Every private endpoint checks the session; users only ever read their own rows. Admins see names/emails, never other users' settings or trading data.
- Cross-site requests blocked by Origin check; rate limits on sign-in, sign-up and password change; strict Content-Security-Policy and security headers.
- TEMPOFX never accepts broker, bank or card passwords. Trading accounts are stored as account number + server only.

## API (all JSON)
`POST /api/auth/register|login|logout|password` · `GET /api/me` · `PUT /api/settings` · `PUT /api/profile` ·
`GET /api/activity` · `POST /api/accounts` · `DELETE /api/accounts/:id` · `GET /api/referrals` ·
`GET /api/admin/overview` · `POST /api/admin/users/:id/status` · `GET /api/health`

## Roadmap
1. ✅ Interface, sign-in, profile, dashboard, dark mode, database
2. MT5 bridge Expert Advisor (runs on Windows PC/VPS), bridge tokens, ownership check
3. Account sync, trade history import, reports, notifications
4. Rules-based bot (H1 → M15 → M5, MA 50 / RSI 14 / ATR 14), backtesting, demo forward testing
5. Wallet records, referral programme rules
6. Security review, tests, custom domain, documentation

Trading involves risk of loss. TEMPOFX never promises profits.

## Trading schedule & Command Center (shared with AF Trading Journal)
- **Account → Schedule & alarms**: paste the `afl_` link key from AF Trading Journal (Settings → Schedule & alarms). Both apps then use one saved timetable; edits in either app are saved in the journal (`src/schedule.js` → `/api/link/schedule`).
- **Today's Trading Command Center** on the Overview page: session status and countdowns, next high-impact announcement, upcoming news (MetaTrader 5 calendar), alarm settings and the preparation checklist.
- **Alarms**: audible in-app alarms (6 sounds, volume, test, snooze, dismiss) and, when "Phone notifications from" is TEMPOFX or Both, push notifications sent once each by the server.
- TEMPOFX shares its MT5 calendar (with actual figures) with the journal at most every 2 hours.
- `JOURNAL_URL` (optional): journal address, default https://af-trading-journal.onrender.com.
- Alarms and news alerts never place, change or close a trade.
