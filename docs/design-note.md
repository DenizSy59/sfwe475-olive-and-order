# Olive & Order — design note

## Problem
A customer wants to send back items. The shop must never accept more than was ordered, must
apply a return window the customer cannot fake, and must show where each request is.

## Architecture
UI → Server Action or route handler → Zod → service → repository → Prisma → PostgreSQL.

**One path, start to finish (start a return):** `ReturnForm` posts FormData to
`startReturn`; Zod checks the shape; `createReturn` opens a transaction, locks the order
row, checks owner, lines, quantities and window from database values; the repository saves
the request, its lines and the first history row; `revalidatePath` refreshes the pages and
the customer is sent to the status page.

**Rendering:** every screen with data is rendered on the server for each request, because it is
private and differs per user. Only the forms are Client Components.

## Tables
`users`, `orders`, `order_lines`, `return_requests`, `return_lines`, `notes`,
`status_history`, `special_decisions`, `settings`, `sessions`.
Added to the SRS list: `sessions` and `users.password_hash` (login),
`return_requests.reason_category` (the monthly report must count something fixed; the free
text is kept in `reason`), `return_requests.rejected_at` (decision 3), `return_lines.order_id`
(decision 1) and `orders.lookup_code_hash` (the SRS says `lookupCode`; only its hash is kept).
Migrations 007 to 009 were added later, as new files, to improve the model.

## Key decisions
1. **The database enforces R1.** `return_lines` carries `order_id` and has two composite
   foreign keys, so a line from another order cannot be saved. Rejected: checking only in
   TypeScript, where one bug would save bad data.
2. **Lock the order row while creating a return.** Two simultaneous requests are handled one
   after the other, so they cannot both take the last item. Rejected: check, then insert,
   without a lock.
3. **"Already returned" is calculated, not stored.** Rejected requests are skipped, also after
   they are closed. A closed request no longer says "Rejected", so `rejected_at` keeps it, and a
   `CHECK` makes the database refuse a Rejected request without that date. Rejected: searching
   the history for a "Rejected" row.
4. **One list of status changes** (`lib/domain/status.ts`), used by both the buttons and the
   server check.
5. **Notes cannot leak:** the customer view is built field by field. The escalation note is
   left out too; the customer sees only the final decision and its reason.
6. **One waiting request per order.** While a request is Requested or Escalated, no second one
   can be started. The customer can edit it while it is Requested. A decision made on a staff
   page from before an edit is refused. Rejected: several open requests, which staff could
   confuse with each other.

## Trade-offs I accepted
- `return_lines.order_id` repeats what `return_requests` already knows. It exists only so that
  the two composite foreign keys can prove the line belongs to the order (decision 1).
- The current status is stored in `return_requests.status` and also as the last row of
  `status_history`. They change in one transaction, and a test checks that they stay equal.

## How data is protected
Every service call checks role and owner. Passwords are hashed with scrypt; the session
cookie is httpOnly and SameSite=Lax; only a hash of the token is stored. Database errors are
logged on the server and replaced by a general message.

## Risks and limits
- Login and lookup-code attempts are limited to 5 per minute for each account or order. The
  count is kept in memory, so it restarts with the server, and someone could make a real user
  wait a minute on purpose.
- Lookup codes are stored as SHA-256 hashes, which only protects random codes. The sample ones
  (`OLIVE-<order number>`) are easy to guess; real ones must be random.
- Rule R3 as written means one approved special case lets the customer return other items of
  the same order later, also outside the window.
- Pages show "not allowed" as a screen with HTTP 200; the exact status codes come from the API.
- Not deployed. Over HTTPS set `COOKIE_SECURE=true`.
