# Research and plan

This is why Lifeboard looks and behaves the way it does: who it's for, what the evidence says about a software engineer's day, and how each finding became a feature or a default.

## 1. Who this is for: the mindset behind the request

The brief asks for one place to track work, life, fitness, food, sleep and study, with checklists, timers, reminders, streaks, year goals and a vision board. That points to:

- **High ambition across many areas at once.** Career skills, studies and health all matter. The risk is spreading effort thin and feeling behind everywhere.
- **Wanting visible progress.** The radar wheel, rings, heatmaps and streaks show that effort is adding up.
- **External structure.** Reminders, timers and email nudges stand in for willpower on tired days.
- **A visual, aspirational streak.** The vision board keeps the *why* in view, not just the to-do list.

The usual failure mode for this profile is **all-or-nothing tracking**: one missed day breaks the streak, the streak breaks motivation, and the tracker is abandoned in week three. Much of Lifeboard's design exists to absorb bad days instead of punishing them.

| Risk | What Lifeboard does |
| --- | --- |
| One bad day kills the streak | A day counts when **70%** of scheduled habits are done. Counters give partial credit. |
| Too many goals | The dashboard names your **weakest area this week** so you fix one thing, not eight. |
| Planning instead of doing | Every task has a **timer length** and a play button. Starting is one click. |
| Forgetting the why | The vision board sits one click from Today. Year goals show **pace vs the calendar**. |
| No feedback loop | A 15-minute **weekly review** (wins, blockers, lessons, next focus) on the Playbook page. |
| Reminder fatigue | Reminders are opt-in per item, the morning digest is a single email, and done habits don't nag. |

## 2. A software engineer's day: what the evidence says

| Finding | Source | Used as |
| --- | --- | --- |
| After an interruption, getting back to the original task takes about 23 minutes on average. | Gloria Mark et al., *The Cost of Interrupted Work*, CHI 2008; Mark's later talks | Two protected 90–120 min **deep-work blocks** in the routine; the focus timer links to one task |
| One meeting can break a maker's afternoon. | Paul Graham, *Maker's Schedule, Manager's Schedule*, 2009 | Meetings batched after the morning block |
| Alertness peaks late morning and dips after lunch for most people. | Circadian performance research (e.g. Schmidt et al., 2007, *Cognitive Neuropsychology*) | Hard problems in the morning; PRs, email and tickets in the afternoon trough |
| Adults need 7 or more hours of sleep. | AASM / Sleep Research Society consensus, 2015 | Sleep target **7.5 h**; "screens off by 23:00" habit; sleep on the radar |
| 150–300 min/week of moderate activity, plus muscle strengthening on 2+ days. | WHO Guidelines on Physical Activity, 2020 | Daily "workout or run (30 min)" habit; fitness on the radar |
| Mortality benefit levels off around 6,000–8,000 steps (60+) and 8,000–10,000 (under 60). | Paluch et al., *Lancet Public Health*, 2022 | Steps target **8,000** |
| About 1.6 g/kg/day of protein maximises gains from resistance training. | Morton et al., *Br J Sports Med*, 2018 | Protein target 100 g (edit to your weight); "protein in every meal" counter |
| Total water intake of about 2.0–2.5 L/day (food included). | EFSA Dietary Reference Values, 2010 | Water target 2.5 L, logged in glasses |
| Long uninterrupted sitting is linked to worse health even with exercise. Screen work strains the eyes. | Biswas et al., *Ann Intern Med*, 2015; AAO 20-20-20 guidance | "Stand, stretch, look away" reminder |
| Practice testing and spaced practice are the highest-utility study techniques. | Dunlosky et al., *Psychological Science in the Public Interest*, 2013 | Study topics move through todo → learning → **review**; a review queue |
| Habits took a median of 66 days to become automatic (range 18–254). Missing one day did not derail the process. | Lally et al., *Eur J Soc Psychol*, 2010 | Streak history over 26 weeks; partial credit; "never miss twice" |
| If-then plans have a medium-to-large effect on goal attainment. | Gollwitzer & Sheeran, meta-analysis of 94 studies, 2006 | Each habit has a cue (time/reminder); the routine is phrased as when/then |
| Regular reflection improves performance on learning tasks. | Di Stefano et al., HBS Working Paper 14-093, 2014 | Weekly review |

## 3. The default weekday routine

This is on the Playbook page; any block can be added as a weekday reminder in one click.

```
06:30  Wake, water, daylight
06:45  Move: run, gym or yoga                 ← body
07:30  Meditate, protein breakfast, commute
08:45  Plan the day: pick the top 3
09:00  Deep work block 1 (2 h)                ← peak alertness
11:00  Stand-up, reviews, meetings
12:30  Lunch + 10-minute walk
13:30  Shallow work: PRs, email, tickets      ← afternoon trough
15:00  Deep work block 2 (1.5 h)
16:30  Pairing, meetings, mentoring
18:00  Shutdown ritual: close loops, write tomorrow's top 3
18:30  Family, friends, life
20:00  Study session (45 min, DSA / system design)
21:00  Read 20 pages
22:30  Screens off, wind down
```

Weekends: one long study or project block, one long run or sport, a 15-minute weekly review on Sunday, and real rest.

## 4. How the product is built

**Areas.** There are eight areas: work, skills, study, fitness, food, sleep, mind, life. Every habit, task, goal and study track belongs to one, and they are the eight axes of the radar wheel (inspired by the octagon chart in the brief).

**Scoring.**
- **XP:**
  - habit done 10; task 20 (urgent 30); focus 1 per minute;
  - study topic finished 25; milestone 60; complete health log 15.
  - Level *n* needs 120 × (n−1)² XP, so levels get further apart.
- **Area score:** completion of that area's habits, blended with its activity (tasks done, focus minutes, health log) over the period.
- **Streak:** consecutive days at or above 70% of scheduled habits. Today doesn't break the streak until it's over.

**Reminder delivery.** One idempotent scheduler (`/api/cron/tick`) is driven by three sources, so it works on Vercel's free plan:
1. Vercel Cron, daily (morning digest);
2. cron-job.org, every 5 minutes (free; punctual emails while the app is closed);
3. every open tab, once a minute (toasts and desktop notifications).

Each reminder is claimed with a conditional `UPDATE … WHERE next_at = <old>`, so parallel callers can't send it twice.

**Speed.**
- One `/api/bootstrap` request loads everything; habit logs are sent as compact tuples.
- Every change is applied optimistically in the UI (SWR) and rolled back if the server rejects it.
- Neon is reached over HTTP, so there is no connection pool to manage on serverless.

**Vision board.**
- One JSON document per board, saved with a version number. A conflicting save from another tab is detected (HTTP 409) instead of being lost.
- Saves are debounced while you work, and the last change is sent with `sendBeacon` when the tab closes.
- Images are compressed in the browser and stored in Postgres.

**Design system.**
- Built with the skills in `.claude/skills/`:
  - **ui-ux-pro-max:** the data-dense dashboard pattern, Fira Sans/Fira Code type, and the accessibility checklist.
  - **impeccable:** craft rules such as 150–250 ms state transitions, no gradient text, and real focus states.
  - **gsap-\*:** scoped `useGSAP` animations, staggered entrances, a radar morph, count-ups, and full `prefers-reduced-motion` support.
  - **hairline-\*:** isometric line figures in page headers and empty states.
- Dark theme by default, with a light theme.

## 5. Next ideas

- Web Push notifications, so alerts arrive while the browser is closed.
- Calendar import (Google Calendar) to plan deep-work blocks around real meetings.
- Monthly report email (trends per area, best streaks, goals at risk).
- Offline mode, so you can check habits on the subway and sync later.
