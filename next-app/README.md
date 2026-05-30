# Roommate Next App

Full-stack Next.js + TypeScript rebuild of the roommate app. This app replaces the Render/Spring Boot backend with Next.js API routes and a Postgres database.

## Local setup

1. Install Node.js 20+.
2. Create `.env.local` from `.env.example`.
3. Set `DATABASE_URL` to Neon or Supabase Postgres.
4. Set `SESSION_SECRET` to a long random string.
5. Run:

```bash
npm install
npm run prisma:migrate
npm run dev
```

## Deploy

Deploy `next-app` to Vercel. Add `DATABASE_URL` and `SESSION_SECRET` in Vercel project environment variables, then run Prisma migrations against the production database.
