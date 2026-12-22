# Bug notes

Week 7 method: reproduce → find the boundary → check both sides → fix the cause → re-test.

| Symptom (what you saw) | Boundary | Cause | Fix | Commit message |
|---|---|---|---|---|
| A return is refused and "Reason" jumps back to "Choose a reason", while the text stays | Store to screen | React 19 resets a form after its `action`; the controlled `<select>` lost its selection | Submit in `onSubmit` with `preventDefault` and a transition | Keep the chosen reason when a return is refused (React 19 resets forms after an action) |
| Right after that fix, an early click put the form fields in the address bar | Browser to server | Before the page had loaded there was no `onSubmit`, and without `action` the browser did a plain GET | Keep `action` as well as `onSubmit` | Keep the form action so an early click does not put form fields in the URL |
| Messages said "18 Sept 2026" instead of "18 Sep 2026" | Store to screen | The `en-GB` locale abbreviates September as "Sept" | `formatDate` uses its own month names | fixed before the first commit of the rules |

## Test plan

| Bug | Exact action to run | Expected result |
|---|---|---|
| Reason is lost | Order 1901: ask for 3 bowls with a reason chosen | "at most 2"; the reason is still chosen (Playwright "2-3") |
| Fields in the address bar | Open an order and submit the form | The address stays `/orders/1901` |
| Month name | Unit test "says when the order was placed" | "18 Sep 2026" |

## From my labs

Errors I met or caused on purpose during the course labs, taken from my lab notes.

| Symptom (what I saw) | Boundary | Cause | Fix or result | Lab |
|---|---|---|---|---|
| Next.js: "You're importing a module that depends on `useEffect` into a React Server Component module" | Server to client | Pages are Server Components by default, and `useState`/`useEffect` only work in the browser | Mark the component with `"use client"` | Week 5, Next.js App Router |
| `TS2322: Type 'unknown' is not assignable to type '{ title: string; }'` | Outside data to typed code | Unchecked data cannot be used as a typed object | Check it with Zod (`safeParse`) before trusting it | Week 3 |
| "We could not find that item" after changing the task id to 999 | Action to database | Prisma `P2025`: the record does not exist | Mapped to `NOT_FOUND`, a friendly message | Week 10 |
| "A related item is missing" after changing the project to 999 | Action to database | Prisma `P2003`: foreign key broken | Mapped to `BAD_REFERENCE` | Week 10 |
| "Title is required" when the title was empty | Input to schema | Zod stopped it before the database | Shown under the title box | Week 10 |

## Found by attack tests (22 December 2026)

| Symptom (what was seen) | Boundary | Cause | Fix |
|---|---|---|---|
| `/staff?page=99` showed "Page 99 of 2" and an empty list | Browser to server | The page number was not compared with the page count | Redirect to the last page |
| A zero byte or half a surrogate pair in a text gave status 500 | Input to schema | Zod accepted text that PostgreSQL cannot store | Refuse it in the schema (400) |
| Passwords and lookup codes could be guessed without limit | Browser to server | No count of attempts | 5 tries per account or order, then wait a minute (429) |
| No protective response headers; `X-Powered-By` shown | Server to browser | Not configured | Headers in `next.config.ts` |
| A broken database rule would have given 500 | Action to database | Prisma error codes were not mapped | 409 or 404 |
