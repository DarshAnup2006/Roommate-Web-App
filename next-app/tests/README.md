# Nest tests

```
tests/
├── unit/                     No database, no network. Run in about 1 second.
│   ├── black-box/            Inputs -> outputs only, based on expected behaviour
│   ├── white-box/            Written from the source code to cover every branch
│   └── gray-box/             Real API route handlers with a fake database
├── helpers/                  Shared test utilities (fake database, test data, request helpers)
└── vitest.unit.config.ts
```

## Running

Run this from the `next-app` folder:

```bash
npm test
```

`npm run test:unit` does the same thing. No database or setup is needed.

## How the database is handled

Unit tests never connect to a database. Each test file replaces `@/lib/prisma` with the fake in `helpers/prismaMock.ts`, and the test programs what it returns. As an extra safety net, `vitest.unit.config.ts` points `DATABASE_URL` at an address where nothing listens, so an accidental real database call fails at once.

- **Requests at the same moment:** `simulateAdvisoryLocks` in `helpers/prismaMock.ts` makes the fake database wait on locks the way Postgres's `pg_advisory_xact_lock` does. The tests in `white-box/lock.test.ts` and the "at the same moment" tests for expenses and invites use it. They check that identical requests sent together save only one row.
- **What unit tests can't check:** the real SQL running on Postgres. That includes the `RevokedSession` table migration and the lock statement. These run for the first time on deploy, so check logout and adding an expense after deploying.

## Notes

- **"KNOWN ISSUE" tests:** there are none at the moment. If you add one, use `it.fails(...)` to describe correct behaviour that the current code doesn't have yet. The test is then *expected* to fail and the suite stays green. Once the code is fixed, Vitest reports that test as unexpectedly passing. Then remove `.fails` and the "KNOWN ISSUE" prefix.
