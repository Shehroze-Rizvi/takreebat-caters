# Takreebat Caters — Event Catering Management System

CS 341 Database Systems, Fall 2026 project. A web app for Takreebat Caters to book events and catering without venue clashes, price packages and custom menus, track three-stage payments, and report on revenue and per-event profit.

**Stack:** Next.js (App Router, TypeScript, Tailwind CSS) + PostgreSQL, accessed with plain SQL through [`pg`](https://node-postgres.com/). No ORM: the schema, constraints, triggers, stored procedures and views live in SQL files under [`db/`](db/).

Design documents (business scenario, interview, revised schema and ERD) are in [`docs/`](docs/). The **revised schema** (`docs/Takreebat_Revised_Schema_ERD.pdf`) is the source of truth.

## Project layout

```
db/
  migrations/   numbered SQL files (001_..., 002_...), applied once each, in order
  seeds/        sample data, run after migrations
  tests/        constraint tests (npm run db:test)
docs/           milestone documents and ERD
scripts/db.ts   migrate / seed / reset runner
src/
  app/          pages and API routes (Next.js App Router)
  lib/db.ts     PostgreSQL pool + query() and transaction() helpers (server only)
```

## Getting started

1. Install Node.js 20+.
2. Connect to the team database on [Neon](https://neon.tech) (ask a teammate to invite you to the Neon project first):

   ```bash
   npx neonctl@latest auth   # one-time browser login
   npm run db:neon-env       # writes DATABASE_URL into .env.local without printing it
   ```

   Or copy `.env.example` to `.env.local` and paste a connection string by hand (a local PostgreSQL 16+ also works).
3. Never commit `.env.local`; it holds the database password.
4. Install and set up:

   ```bash
   npm install
   npm run db:migrate
   npm run db:seed
   npm run dev
   ```

5. Open http://localhost:3000 and log in with one of the development accounts listed at the top of `db/seeds/001_sample_data.sql`. Check the database connection at http://localhost:3000/api/health.

`.env.local` also needs a `SESSION_SECRET` (see `.env.example`) — it signs the login cookie.

## Database migrations

| File | Contents |
|---|---|
| `001_tables.sql` | 14 tables, primary/foreign keys, UNIQUE and CHECK constraints, venue double-booking index |
| `002_bill_views.sql` | `v_event_bill` (price breakdown) and `v_event_balance` (paid, refunded, outstanding) |
| `003_triggers.sql` | Triggers T1–T13: staff roles, payment flow, prep gate, menu lock, capacity, package counts, event lifecycle |
| `004_procedures.sql` | Stored procedures: `sp_create_booking`, `sp_request_payment`, `sp_submit_payment`, `sp_review_payment`, `sp_confirm_menu`, `sp_confirm_guests`, `sp_change_guest_count`, `sp_change_menu`, `sp_cancel_event`, `sp_daily_job` |
| `005_report_views.sql` | Reports: `v_event_overview`, `v_upcoming_events`, `v_completed_events`, `v_event_profit`, `v_monthly_revenue`, `v_popular_dishes`, `v_due_reminders` |
| `006_app_support.sql` | pgcrypto, Pakistan time zone, `sp_accept_request` / `sp_decline_request` for the event manager |

## The website

One login for everyone; the account's role decides the workspace. Screen numbers match the Figma file.

| Role | Path | Screens |
|---|---|---|
| Client | `/client` | 04 Dashboard · 05–07 New booking wizard (event → menu → price) · 08 Booking details (confirm/change guests and menu, bill, history, feedback) · 09 My payments |
| Event Manager | `/manager` | 11 Dashboard (calendar, next 30 days, requests) · 13B Review request (accept / decline) · 12 Create / edit event · 13 Event details (staff, ratings, guest list, tickets, QR check-in) |
| Catering Manager | `/catering` | 16 Catering orders · 17 Order details (preparation checklist, vendors, expenses) |
| Finance | `/finance` | 20 Payments review (approve / discard, balances, cancellations, refunds, daily job) · 21 Reports |
| Admin | `/finance/reports` | 21 Reports |

Every screen reads the database views and every action calls a stored procedure or a plain SQL statement that the triggers check — business rules live in PostgreSQL, not in the UI. Passwords are hashed and checked inside PostgreSQL (`pgcrypto`, bcrypt).

## Sample data

`db/seeds/001_sample_data.sql` fills an empty database with fictional staff, clients, venues, vendors, the Silver / Gold / Platinum packages, a 25-item menu and 14 events: 7 completed over the last five months (with payments, expenses, ratings and a public festival with ticket sales), 1 cancelled with a refund, and 6 upcoming. Every booking goes through the stored procedures, and dates are relative to the day you seed, so the upcoming events and reminders always look current.

Development logins (staff `@takreebat.pk`, clients `@example.com`) are listed at the top of the seed file. They are for local development only.

## Database scripts

| Command | What it does |
|---|---|
| `npm run db:neon-env` | Writes the Neon project's connection string into `.env.local` |
| `npm run db:migrate` | Applies new files in `db/migrations`, each in its own transaction, recorded in `schema_migrations` |
| `npm run db:test` | Runs every suite in `db/tests`: valid rows and the doc's booking scenarios must pass, rule-breaking rows must be rejected (rolled back, leaves no data) |
| `npm run db:seed` | Runs every file in `db/seeds` |
| `npm run db:reset` | **Drops the whole `public` schema**, then migrates and seeds. Local development only |

## Rules for SQL in the app

- Always pass values as parameters: `query("SELECT * FROM client WHERE client_id = $1", [id])`. Never build SQL by joining strings.
- Business rules belong in the database (constraints, triggers, procedures), not only in the UI.
- Multi-step writes go through `transaction()` or a stored procedure.

## Team

Geeta (30558), Misbah (31535), Syed Shehroze Rizvi (30076)
