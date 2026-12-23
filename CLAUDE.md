@AGENTS.md

# Lifeboard: project notes

- Next.js 16 App Router: `proxy.ts` (not middleware), async route `params`, `RouteContext<"/path">` types (run `npx next typegen` if tsc can't find them).
- Data flow: one SWR store from `/api/bootstrap` (`lib/client/store.ts`). Mutate only via `db.create/update/remove/upsert/settings/logHabit`: they write to the cache first (UI updates in the same frame), then save in the background through a per-row queue with retries; revalidation pauses while saves are in flight, and a rejected save reloads from the server with a toast. The last store is cached in localStorage for instant start. Server CRUD is the registry in `lib/server/crud.ts`; add a resource there and whitelist its columns.
- DB: Drizzle schema in `lib/db/schema.ts`. After changing it, run `npm run db:generate` and commit the SQL in `drizzle/`. Without `DATABASE_URL`, local dev uses PGlite in `./.pglite`.
- Times: store UTC ISO strings, compute "today" in the user's timezone with `lib/time.ts` (`today(tz)`, `zonedToUtc`, `nextFire`). The server runs in UTC.
- Scheduler: `lib/server/engine.ts` `tick()` must stay idempotent (conditional UPDATE claims), because several callers run it. Reminder emails are booked ahead with Resend (`lib/server/planner.ts`, `email_jobs`): any write that changes reminders/tasks/habits/settings calls `replanSoon`; the tick skips emailing a firing whose slot is booked. Test with a fake Resend via `RESEND_API_URL`.
- UI: tokens and component classes in `app/globals.css`; shared pieces in `components/ui.tsx`. Use lucide icons (no emoji), 150–250 ms transitions, and GSAP via `useGSAP` with a reduced-motion branch.
- Design skills live in `.claude/skills/` (ui-ux-pro-max, impeccable, gsap-*, hairline-*).
- Themes: `lib/client/themes.ts` (list + boot script) and `[data-theme=…]` blocks in `app/globals.css`; charms in `components/charms.tsx`. Use `text-on-accent` (not `text-white`) on `bg-accent`. Keep text contrast ≥ 4.5:1 in every theme.
- Export/reset: `/api/export` (all rows), `/api/reset` (TRUNCATE progress tables, needs `{confirm:"RESET"}`); the workbook and board PNGs are built in the browser in `lib/client/export.ts` (exceljs and html-to-image load on demand). A new table must be added to both routes and to the workbook.
- Check with `npx tsc --noEmit` and `npm run build`.
