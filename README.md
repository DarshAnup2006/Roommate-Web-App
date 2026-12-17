# Nest – Roommate Web App

Nest makes shared living easier. Roommates join a **house** and use it to:

- **Chores:** split chores fairly, with assignments that rotate every week.
- **Expenses:** track who owes whom, in any currency, including expenses split across a group.
- **Agreement:** store the house's housing agreement as a PDF.
- **House:** manage members, admins and invites.

The whole app lives in [`next-app/`](next-app/). It's a single **Next.js 14 + TypeScript** project: the frontend is React, the backend is Next.js API routes, and data is stored in **PostgreSQL** through **Prisma**.

---

## How it works

```
Browser (components/NestApp.tsx)
   │  fetch("/api/...")  with a session cookie
   ▼
Next.js API routes (app/api/**/route.ts)
   │  check the session (lib/auth.ts) and house permissions (lib/houseAuth.ts)
   ▼
Prisma client (lib/prisma.ts)  ──►  PostgreSQL (prisma/schema.prisma)
```

1. **One-page frontend.** The site has one page (`/`), which renders the `NestApp` component. That component holds all the app's state. It shows the login screen until a user is signed in, then the main app with four tabs: Chores, Expenses, Agreement and House.
2. **Logging in.** Users sign up or log in with an email and password, or with Google. On success the server sets a signed, HTTP-only `nest.session` cookie. Every later request sends that cookie automatically, so the frontend never handles tokens.
3. **API routes.** Each route reads the cookie to find the current user. It then checks that the user belongs to the house (and is an admin, if the action needs it) before reading or writing the database.
4. **Responses.** Routes return JSON. Errors come back as `{ error: "..." }`, and the frontend shows that message to the user.

### Key concepts
- **House roles:** every member is either an `ADMIN` or a `MEMBER`. The person who creates a house becomes its creator and an admin. A house must always have at least one admin. If the creator leaves, the role passes to another admin.
- **Chore rotation:** chores are sorted by difficulty (1–5) and handed out round-robin to members. The starting point shifts by one each week, so everyone rotates through the harder chores. A house shows a set number of weeks (`choreWeeks`, default 3). Members tick off a chore each week it's done.
- **Expenses:** a transaction says that one member owes another an amount in a given currency. Balances are netted per currency between each pair of members. Settling up takes two steps: the payer marks it paid, then the receiver confirms. Deleting a paid transaction only hides it for you, not for the other person.
- **Invites:** an admin invites someone by email. The invite appears inside the app for whoever signs in with that email, and expires after 7 days.

---

## File guide

### Root
| File | Purpose |
|---|---|
| `README.md` | This document. |

### `next-app/`: config and setup
| File | Purpose |
|---|---|
| `package.json` | Lists dependencies and scripts. `dev` runs the local server. `build` generates the Prisma client, applies migrations, then builds Next.js. `prisma:*` scripts run Prisma using `.env.local`. |
| `package-lock.json` | Locks exact dependency versions. Managed by npm, so don't edit it by hand. |
| `next.config.mjs` | Next.js config. Makes sure the Prisma and Postgres driver files are bundled with the API routes when deployed. |
| `tsconfig.json` | TypeScript settings. Sets up the `@/` import alias, so `@/lib/auth` means `next-app/lib/auth.ts`. |
| `next-env.d.ts` | Next.js type declarations. Generated automatically, so don't edit it. |
| `.env.example` | Template for `.env.local`. Lists the environment variables the app needs: `DATABASE_URL`, `SESSION_SECRET`, Google OAuth keys and the Google Analytics ID. |
| `.gitignore` | Keeps `node_modules`, build output and `.env` files out of git. |
| `README.md` | Quick local setup and deploy steps for the Next app. |

### `next-app/app/`: pages and layout
| File | Purpose |
|---|---|
| `layout.tsx` | Root HTML wrapper for every page. Sets the page title, loads `globals.css`, and adds Google Analytics if `NEXT_PUBLIC_GA_MEASUREMENT_ID` is set. |
| `page.tsx` | The home page (`/`). It only renders `<NestApp />`. |
| `globals.css` | All the app's styles: color variables, the login page, tabs, cards, modals, chore grid, expense chips and responsive layout. |

### `next-app/components/`
| File | Purpose |
|---|---|
| `NestApp.tsx` | The entire frontend. It handles the login screen, loads the user's houses, chores, transactions and invites, and renders the four tabs (Chores, Expenses, Agreement, House) plus every modal (create house, add chore, add expense, remove member, delete account, and so on). All server calls go through a small `api()` helper that calls `fetch` and raises the error message returned by the server. It also calculates chore rotation and per-currency balances on the client. |

### `next-app/lib/`: shared server helpers
| File | Purpose |
|---|---|
| `prisma.ts` | Creates one shared Prisma client, connected to Postgres through the `pg` adapter. In development it reuses the same client across hot reloads so connections don't pile up. |
| `auth.ts` | Session handling. Creates and checks HMAC-signed session tokens (signed with `SESSION_SECRET`, valid for 7 days), sets and clears the `nest.session` cookie, provides `getCurrentUser()`, which throws if no one is logged in, and `endCurrentSession()`, which logs out the current device. |
| `googleAuth.ts` | Google sign-in helpers. Reads the Google client ID and secret, builds the OAuth redirect URL, and in `findOrCreateGoogleUser()` verifies Google's ID token, then finds the user by email or creates a new account. |
| `houseAuth.ts` | House permission checks. `getMembership()` makes sure the user is an active member, and `requireAdmin()` makes sure they're an admin. `cleanupMemberHouseData()` deletes a member's transactions and chore check-offs when they leave a house. |
| `api.ts` | Response helpers (`ok`, `message`, and so on) plus `route()`, a wrapper that catches any error thrown in a handler and turns it into a JSON error (401 for auth problems, otherwise 400). |
| `serializers.ts` | Turns database records (user, house, invite, chore, transaction) into the JSON the frontend expects. For example, it groups chore completions by week. |
| `validation.ts` | Checks amounts, week numbers and chore difficulty. Throws a clear error if a value isn't allowed. |
| `lock.ts` | `withLock()` makes identical requests run one at a time, so duplicate expenses or invites can't be created at the same moment. |
| `currencies.ts` | List of world currencies, plus helpers to validate a currency code, format labels and sort currencies. Used by both the expense form and the transactions API. |

### `next-app/app/api/`: backend endpoints
Each `route.ts` exports functions named after HTTP methods (`GET`, `POST`, `PATCH`, `DELETE`). A folder in square brackets, like `[houseId]`, is a variable part of the URL.

**Auth**
| Route file | Endpoints |
|---|---|
| `auth/logout/route.ts` | `POST`: clear the session cookie and record that session as logged out, so a copy of the cookie stops working. |
| `auth/me/route.ts` | `GET`: return the logged-in user. The frontend calls this on load to restore the session. |
| `auth/account/route.ts` | `DELETE`: delete your account. Hands off creator/admin roles in each house first, and deletes any house you were the last member of. |
| `auth/google/start/route.ts` | `GET`: start Google sign-in. Saves a random `state` value in a cookie and redirects to Google. |
| `auth/google/callback/route.ts` | `GET`: where Google sends the user back. Checks `state`, exchanges the code for an ID token, logs the user in and redirects to `/`. |

**Houses and members**
| Route file | Endpoints |
|---|---|
| `houses/route.ts` | `GET`: list your houses. `POST`: create a house, with you as creator and admin. |
| `houses/[houseId]/route.ts` | `PATCH`: rename the house (admins only) or change the number of chore weeks (any member). `DELETE`: delete the house (admins only). |
| `houses/[houseId]/members/route.ts` | `POST`: invite someone by email (admins only). Blocks existing members and duplicate pending invites. |
| `houses/[houseId]/members/[memberId]/route.ts` | `PATCH`: make a member an admin or a regular member (only the creator can demote an admin). `DELETE`: remove a member or leave the house, keeping at least one admin and passing on the creator role if needed. |
| `houses/[houseId]/invites/route.ts` | `GET`: list the house's pending invites, shown on the House tab. |

**Invites (from the invited person's side)**
| Route file | Endpoints |
|---|---|
| `invites/route.ts` | `GET`: list unexpired invites sent to your email. |
| `invites/[inviteId]/accept/route.ts` | `POST`: join the house as a member. |
| `invites/[inviteId]/decline/route.ts` | `POST`: delete the invite. |

**Chores**
| Route file | Endpoints |
|---|---|
| `houses/[houseId]/chores/route.ts` | `GET`: list the house's chores with their completions. `POST`: add a chore with a name and difficulty. |
| `chores/[choreId]/complete/route.ts` | `POST`: mark a chore done or not done for a given week. |
| `chores/[choreId]/route.ts` | `DELETE`: delete a chore. Only allowed once it's marked complete for the week being viewed. |

**Expenses**
| Route file | Endpoints |
|---|---|
| `houses/[houseId]/transactions/route.ts` | `GET`: list your transactions in the house (minus ones you've hidden). `POST`: add a transaction after checking the currency, date, both members, and that it isn't a duplicate from the same day. |
| `transactions/[transactionId]/paid/route.ts` | `PATCH`: settle up. When the payer calls it, it requests confirmation; when the receiver calls it, it marks the transaction paid. |
| `transactions/[transactionId]/route.ts` | `DELETE`: hide a **paid** transaction from your own list (stored in `TransactionHidden`). |

**Housing agreement**
| Route file | Endpoints |
|---|---|
| `houses/[houseId]/agreement/route.ts` | `GET`: return the house's PDF details, including a signed, short-lived `viewUrl`. With `?view=1&token=...` it streams the PDF itself so it can open in a new tab. `POST`: upload or replace the PDF (PDF only, 8 MB max, sent as base64). `DELETE`: remove it (only the uploader, or the next most senior member if the uploader has left). |

### `next-app/prisma/`: database
| File | Purpose |
|---|---|
| `schema.prisma` | The database schema. Models: `User`, `House`, `HouseMember` (role and status), `HouseInvite`, `Chore`, `ChoreCompletion` (per user, per week), `Transaction`, `TransactionHidden`, `HouseAgreement` (the PDF, stored as bytes) and `RevokedSession` (logged-out sessions). Deleting a house or user cascades to its related records. |
| `migrations/*/migration.sql` | The SQL history of schema changes, in date order: the initial tables, house admins, payment confirmation, hiding transactions, agreement PDFs, chore weeks, transaction currency and logged-out sessions. Prisma applies these with `prisma migrate deploy`. Never edit or delete past migrations. |
| `migrations/migration_lock.toml` | Records that the migrations target PostgreSQL. |

---

## Running locally

1. Install Node.js 20+.
2. `cd next-app` and copy `.env.example` to `.env.local`, then fill in:
   - `DATABASE_URL`: a Postgres connection string (e.g. Neon or Supabase).
   - `SESSION_SECRET`: a random string of 24+ characters.
   - `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` / `NEXT_PUBLIC_GOOGLE_CLIENT_ID`: optional. These turn on "Sign in with Google".
   - `NEXT_PUBLIC_GA_MEASUREMENT_ID`: optional. This turns on Google Analytics.
3. Run:
   ```bash
   npm install
   npm run prisma:migrate
   npm run dev
   ```
4. Open http://localhost:3000.

## Deploying

Deploy the `next-app` folder (e.g. to Vercel) and set the same environment variables there. The `build` script applies any pending database migrations before building.
