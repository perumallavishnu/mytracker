# Lifeboard

A personal life dashboard for one person. It covers work, study, fitness, food, sleep and mind, with habits and streaks, tasks with timers and reminders, a focus timer, a study plan, year goals, a health log, email reminders, and a Figma-style vision board.

Built with Next.js 16 (App Router), React 19, Tailwind v4, Drizzle ORM on **Neon Postgres**, SWR (optimistic updates), GSAP, and [Hairline](https://github.com/lucasmarkes/hairline) isometric figures. It deploys to **Vercel** on the free tier.

## What's inside

| Page | What it does |
| --- | --- |
| **Today** | KPI tiles (XP, completion, streak, habits done), a life-balance radar (8 areas, this week vs last week vs 30 days), progress rings, today's checklist, streak calendar, monthly heatmap, tasks, upcoming items, year goals vs pace |
| **Habits** | Check-offs and counters (glasses, meals…), per-area grouping, a 26-week heatmap per habit, week grid, reminders per habit |
| **Tasks** | List and board views (drag between columns), priority, due time, timer length, reminder offset (in-app and/or email), sub-checklists, one-click focus timer |
| **Focus timer** | Pomodoro, countdown and stopwatch. Linked to a task or study track; survives reloads; every session is logged |
| **Study plan** | Tracks with topics (todo → learning → review → done), weekly hours, a spaced review queue |
| **Year goals** | Goals per area with quarterly milestones, progress vs the year's pace |
| **Health** | Sleep, water, steps, workout, meals and protein, mood and energy. Autosaves; 14-day charts |
| **Vision board** | Infinite canvas: notes, text, images (drop, paste or upload), stickers, drawn shapes (sections, circles, diamonds), bound arrows, freehand pen; zoom, pan, multi-select, undo. Double-tap (or double-click) a note, text or shape to write in it, or empty space for a new note. Sections carry what's inside them when moved; double-tap a section's header to rename it, or its body to add a note inside. Everything is saved to the database |
| **Reminders** | One-off, daily, weekday, weekly and hourly reminders, delivered by in-app toast, desktop notification and email |
| **Playbook** | A research-based weekday routine for a software engineer (adds blocks as reminders in one click) and a weekly review |
| **Settings** | Profile, timezone, email and morning digest, targets, themes, export and reset |

### Themes and charms

Six themes, picked in Settings or from the sidebar, saved to your profile so every device follows:

| Theme | Look |
| --- | --- |
| Midnight / Daylight | The original dark and light themes |
| Strawberry milk | Pastel pink with hearts, bows and sparkles |
| Lavender dream | Soft lilac with stars, moons and clouds |
| Matcha garden | Sage and cream (cottagecore) with leaves and daisies |
| Mocha night | A cosy dark palette after [Catppuccin Mocha](https://github.com/catppuccin/catppuccin), with cups, cats and paws |

The four new themes use rounder corners and the Nunito font, small charms float in the page margins, and finishing a habit or a task releases a little burst of charms (skipped with reduced motion). Every theme keeps text contrast at WCAG AA (4.5:1) or better.

### Export and reset

**Settings → Your data**:

- **Export to Excel + board image** downloads `Lifeboard export <date>.xlsx`: a *Dashboard* sheet (KPIs, life wheel, habit rates with data bars, weekly focus hours, study tracks, goals), one filterable sheet per section (habits, habit log, tasks, focus sessions, study topics, goals, milestones, health log, weekly reviews, reminders, reminder history) and a *Vision board* sheet. Each vision board is also downloaded as a PNG of the whole board at up to 3x resolution.
- **Reset all progress** deletes every habit, log, task, session, topic, goal, health entry, reminder, review and board (one empty board is left). Your name, email, timezone, theme and targets stay. Choose *Export first* (the default; if the export fails nothing is deleted) or *Reset without exporting*, then type `RESET` to confirm.

Press `⌘K` / `Ctrl K` anywhere for the command palette. The board has Figma-style shortcuts: `V H N T A P S I`, `R`/`O`/`D` for section, circle and diamond (drag to draw; hold `Shift` for equal sides), `Enter` to write in the selected item, `Space`-drag, `Ctrl`+scroll to zoom, `Ctrl Z/Y/D`, and `[`/`]` to change order.

## Run locally

```bash
npm install
```

```bash
npm run dev
```

Open http://localhost:3000. No database or keys are needed locally: an embedded Postgres (PGlite) is created in `./.pglite` and seeded with starter habits, tasks, goals and a board. Sign-in is off while `APP_PASSWORD` is empty.

To see the charts filled in, load 45 days of sample history (development only):

```bash
curl -X POST http://localhost:3000/api/dev/demo
```

## Deploy (Neon + Vercel)

1. **Neon.** Create a project at [neon.tech](https://neon.tech), then copy the **pooled** connection string.
2. **GitHub.** Push this folder to your repository.
3. **Vercel.** Import the repository at [vercel.com/new](https://vercel.com/new) and add the environment variables from [`.env.example`](./.env.example). At minimum set `DATABASE_URL`, `APP_PASSWORD`, `AUTH_SECRET`, `CRON_SECRET`, `APP_URL` and one email provider.
4. **Deploy.** `npm run build` runs the database migrations (`scripts/migrate.mjs`) before `next build`, so the tables are created on the first deploy.
5. Open the site, sign in with your passcode, go to **Settings**, set your email and timezone, and press **Send test email**.

## Email reminders (free)

**Every reminder is emailed.** That covers scheduled reminders, task reminders (N minutes before the due time) and habit reminders (only if the habit isn't done yet). Emails go to the address in **Settings → Send reminders to**. If that's empty, they go to the `REMINDER_EMAIL` environment variable.

- If a send fails, the email is queued and retried up to 5 times (at least a minute apart, for up to 6 hours).
- Each send is locked while in flight, so overlapping scheduler runs never send the same email twice.
- **Reminders → Recent reminder emails** shows every email as sent, retrying or failed, with the reason.

Choose one provider:

- **Resend**: free for 3,000 emails a month. Create an API key and set `RESEND_API_KEY`. Without a verified domain, Resend only delivers to the address you signed up to Resend with, sent from `onboarding@resend.dev`. So sign up with the address that should receive reminders, or verify a domain.
- **Gmail SMTP** (sends to any address): turn on 2-step verification, create an [App Password](https://myaccount.google.com/apppasswords), then set:
  - `SMTP_HOST=smtp.gmail.com`
  - `SMTP_PORT=465`
  - `SMTP_USER=you@gmail.com`
  - `SMTP_PASS=<app password>`

### Making reminders fire on time

**With Resend (the default), there is nothing to set up.** Saving a reminder, a task with a reminder, a habit with a reminder time, or a habit check-in refreshes a plan of the emails due in the next 48 hours, and each one is booked with Resend's scheduled sending for its exact minute (`lib/server/planner.ts`, table `email_jobs`). Resend sends it at that time even if no tab is open and no cron runs. Editing, deleting, finishing a task, ticking off the habit, switching email off or resetting cancels the booked email. The scheduler (`/api/cron/tick`) refreshes the plan as well, so it always looks 48 hours ahead, and it never sends a booked email a second time.

The scheduler endpoint is idempotent and still runs from:

1. **Vercel Cron**, daily (see `vercel.json`): the morning digest, and a plan refresh.
2. **Any open tab**, once a minute: in-app toasts, desktop notifications, and a plan refresh.
3. **Optional, needed only with SMTP instead of Resend:** call it every 5 minutes from the included GitHub Actions workflow (repository secrets `APP_URL` and `CRON_SECRET`) or from a free cron-job.org job (`POST https://your-app.vercel.app/api/cron/tick`, header `Authorization: Bearer <CRON_SECRET>`). GitHub may delay or skip 5-minute schedules on free repositories, so cron-job.org is more punctual.

## Project layout

```
app/(app)/*          pages (dashboard, habits, tasks, focus, study, goals, health, board, reminders, playbook, settings)
app/api/*            bootstrap, generic CRUD (/api/data/[resource]), habit logs, boards, assets, notifications, cron, auth
components/          shell, UI kit, charts (radar, heatmap, rings, bars), timer, vision board canvas and stickers
lib/db/              Drizzle schema and client (Neon over HTTP, PGlite fallback)
lib/server/          auth, email, scheduler engine, seed data, CRUD registry
lib/stats.ts         streaks, XP, area scores, heatmaps, goal pace
drizzle/             SQL migrations
.claude/skills/      design and animation skills used to build this (ui-ux-pro-max, impeccable, gsap-*, hairline-*)
```

After changing `lib/db/schema.ts`, generate a migration:

```bash
npm run db:generate
```

## Notes

- **Single user.** One passcode protects the whole app. The session is a signed cookie that lasts 90 days.
- **Images.** Uploaded images are compressed in the browser to WebP (at most 1,600 px) and stored in Postgres (`assets` table, 4 MB limit each), so there is no extra storage service to set up.
- **Streaks.** A day counts toward your streak when at least 70% of that day's scheduled habits are done.
- See [RESEARCH.md](./RESEARCH.md) for the research behind the routine, habits and defaults.
