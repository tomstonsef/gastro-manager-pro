# Gastro Manager Pro 2.0

A multi-location operations platform for hospitality businesses.

## Stack
- Next.js 15 / React 19 / TypeScript
- PostgreSQL + Prisma
- PIN-based employee authentication
- Signed, HTTP-only session cookie

## Local development
1. Install Node.js 20.9+.
2. Copy `.env.example` to `.env`.
3. Set `DATABASE_URL` to a PostgreSQL database.
4. Generate a strong random `AUTH_SECRET` (32+ characters).
5. Run `npm install`.
6. Run `npx prisma generate` and `npx prisma db push`.
7. Run `npm run dev`.

Open `/setup` once to create the company, first location, and owner PIN. Initial setup is closed after the first user is created.

## Deployment
Deploy the repository to a Node-compatible host such as Vercel. Configure `DATABASE_URL` and `AUTH_SECRET` as production environment variables, then run Prisma schema deployment before serving traffic.

## Current implementation
- Initial multi-company data model and company locations
- User membership and role model
- One-time owner/company setup
- PIN login endpoint and logout endpoint
- Session token hashing and database-backed revocation checks
- Responsive dashboard shell

## Production hardening still required
Before real staff use: add rate limiting and lockout to PIN login, complete authorization guards for every protected route, add audit logs, backups, automated tests, and deployment verification.