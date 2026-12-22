# Olive & Order

A returns management web app (SFWE475 final project, workplace #11). Orders already exist;
a customer asks to return items, staff decide, the warehouse inspects, and the customer
follows the status. No payments and no couriers: "refund" is only a decision.

**Rule it keeps:** you can return only what was ordered, inside a window the server checks.

## Run it

Needs Node 24 and Docker.

```bash
npm ci
cp .env.example .env
npm run db:up        # PostgreSQL in Docker, port 5434
npm run db:migrate   # applies db/migrations/*.sql in order
npm run db:seed      # sample data, safe to run again
npm run dev          # http://localhost:3000
```

Look inside the database, or run the queries from `db/queries.sql`:

```bash
docker compose exec db psql -U postgres -d olive
docker compose exec db psql -U postgres -d olive -f /db/queries.sql
```

Schema changes go in a new numbered file in `db/migrations/`; old files are never edited.
After a change, update `prisma/schema.prisma` to match and run `npx prisma generate`
(`npm ci` runs it for you). Do not use `prisma migrate` or `prisma db push`: the Prisma
file cannot express the CHECK constraints.

Start from nothing (deletes this project's database): `docker compose down -v`, then the steps above.

## Sample data

Open an order with its lookup code on the start page (the database keeps only a hash of each code):

| Order | Lookup code | Customer | Age |
|---|---|---|---|
| 1842 | OLIVE-1842 | Ayse | 31 days (just outside the window) |
| 1901 | OLIVE-1901 | Ayse | 5 days |
| 1902 | OLIVE-1902 | Ayse | 12 days |
| 1950 | OLIVE-1950 | Mehmet | 3 days |
| 1700 | OLIVE-1700 | Mehmet | 90 days |

Accounts (`ayse@`, `mehmet@`, `support@`, `warehouse@`, `admin@example.com`) share the
demo password written at the top of `db/seed.sql`. These are local test values only.

## How it is built

```
UI (Server + Client Components)
  → Server Actions (app/**/actions.ts)  or  route handlers (app/api/**)
  → Zod validation (lib/schemas.ts)
  → services: roles, ownership, business rules (lib/services)
  → repositories (lib/repositories)  ← the only code that uses the database client
  → Prisma ORM → PostgreSQL
```

- Status changes: `lib/domain/status.ts` (the only list of allowed changes)
- Return window: `lib/domain/eligibility.ts`
- Error shape `{ ok: false, status, message, errors? }`: `lib/errors.ts`

## API

JSON in, JSON out, same session cookie and same checks as the pages.

| Method and path | Who |
|---|---|
| `POST /api/lookup` | anyone with an order number and code |
| `GET /api/orders/:id` | owner |
| `POST /api/returns` | owner |
| `GET /api/returns/:id` | owner (never contains notes) |
| `PATCH /api/returns/:id/status` | staff, by role |
| `PUT /api/returns/:id/inspection` | warehouse |
| `POST /api/returns/:id/notes` | support |
| `PUT /api/settings` | admin |

Errors: 400 invalid input, 401 not logged in or wrong code, 403 wrong owner or role,
404 missing, 409 outside the window or illegal status change, 429 too many login or code attempts.

## Tests

```bash
npm run lint
npm run typecheck
npm test              # Vitest: rules, repositories, services (database olive_test)
npm run test:e2e      # Playwright smoke tests; uses installed Google Chrome, reseeds olive_test
```

GitHub Actions runs all of them on every pull request.

## Docs

- [Design note](docs/design-note.md)
- [Bug notes](docs/bugs.md)
- [Progress presentation](docs/slides.pdf)

## Sources

The interface uses [AdminLTE](https://github.com/ColorlibHQ/AdminLTE) 2.4.18 and
[Bootstrap](https://github.com/twbs/bootstrap) 3.4.1, both from 2019 and MIT licensed. Their
stylesheets and licences are in `vendor/`; only the web-font lines were removed. None of their
JavaScript is used.

Built from the SFWE475 lecture notes and labs (weeks 1–9) and my SRS. The code and documents were
written with the help of Claude Code (an AI coding assistant).
