"use client";
import { useEffect, useMemo, useState } from "react";
import clsx from "clsx";
import { toast } from "sonner";
import { BellPlus, Sunrise, Brain, Users, Coffee, Moon, BookOpen, Dumbbell, LogOut, Check, Save } from "lucide-react";
import { useStore, db, uid } from "@/lib/client/store";
import { today as todayStr, startOfWeek, addDays } from "@/lib/time";
import { Card, PageHeader, Field, Figure } from "@/components/ui";
import type { Review } from "@/lib/db/schema";

type Block = { time: string; end: string; title: string; why: string; kind: "body" | "deep" | "people" | "shallow" | "rest" | "learn"; remind?: boolean };

const DAY: Block[] = [
  { time: "06:30", end: "06:45", title: "Wake, water, daylight", why: "A fixed wake time anchors your body clock more than a fixed bedtime does.", kind: "body", remind: false },
  { time: "06:45", end: "07:30", title: "Move: run, gym or yoga", why: "Exercise before work is the slot meetings can't steal.", kind: "body", remind: true },
  { time: "07:30", end: "08:30", title: "Meditate 10 min, protein breakfast, commute", why: "Calm start, steady energy until lunch.", kind: "rest" },
  { time: "08:45", end: "09:00", title: "Plan the day: pick the top 3", why: "Decide before the inbox decides for you.", kind: "shallow", remind: true },
  { time: "09:00", end: "11:00", title: "Deep work block 1", why: "Peak alertness for most people. Notifications off, one problem.", kind: "deep", remind: true },
  { time: "11:00", end: "12:30", title: "Stand-up, reviews, meetings", why: "Batch collaboration after your best hours, not before.", kind: "people" },
  { time: "12:30", end: "13:30", title: "Lunch and a 10-minute walk", why: "A walk blunts the post-lunch dip better than coffee.", kind: "rest", remind: true },
  { time: "13:30", end: "15:00", title: "Shallow work: PRs, email, Slack, tickets", why: "Low-focus tasks fit the afternoon trough.", kind: "shallow" },
  { time: "15:00", end: "16:30", title: "Deep work block 2", why: "A second, shorter block of focus to finish the day's main task.", kind: "deep", remind: true },
  { time: "16:30", end: "18:00", title: "Pairing, meetings, mentoring", why: "People time is real work. Schedule it on purpose.", kind: "people" },
  { time: "18:00", end: "18:15", title: "Shutdown ritual", why: "Close loops, write tomorrow's top 3, then actually stop.", kind: "shallow", remind: true },
  { time: "18:30", end: "20:00", title: "Family, friends, life", why: "Recovery is what makes tomorrow's focus possible.", kind: "rest" },
  { time: "20:00", end: "20:45", title: "Study session (DSA / system design)", why: "45 focused minutes a day beats a weekend cram.", kind: "learn", remind: true },
  { time: "21:00", end: "21:30", title: "Read 20 pages", why: "Half technical, half not.", kind: "learn" },
  { time: "22:30", end: "23:00", title: "Screens off, wind down", why: "Light and scrolling push sleep later.", kind: "rest", remind: true },
];

const KIND = {
  body: { icon: Dumbbell, color: "var(--area-fitness)", label: "Body" },
  deep: { icon: Brain, color: "var(--area-work)", label: "Deep work" },
  people: { icon: Users, color: "var(--area-life)", label: "People" },
  shallow: { icon: LogOut, color: "var(--area-skills)", label: "Shallow" },
  rest: { icon: Coffee, color: "var(--area-mind)", label: "Recovery" },
  learn: { icon: BookOpen, color: "var(--area-study)", label: "Learning" },
};

const FINDINGS = [
  { title: "Protect two deep-work blocks", body: "After an interruption it takes about 23 minutes on average to return to the original task (Gloria Mark, UC Irvine). Paul Graham's “maker's schedule” argues one meeting can wreck an afternoon. Guard 90–120 minute blocks, ideally before your meetings start." },
  { title: "Use your energy curve", body: "Alertness for most people peaks in the late morning and dips in the early afternoon. Put problem-solving in the morning, and reviews, email and tickets in the post-lunch trough." },
  { title: "Break up sitting, rest your eyes", body: "Long unbroken sitting is linked to poorer health even in people who exercise. Stand and move every 30–60 minutes. For screen fatigue, use the 20-20-20 rule: every 20 minutes, look at something 20 feet away for 20 seconds." },
  { title: "Sleep is the multiplier", body: "Adults need 7 or more hours (AASM / CDC). A consistent wake time and screens off 30–60 minutes before bed do most of the work. Short sleep shows up as slower debugging and worse judgement the next day." },
  { title: "Move 150 minutes a week", body: "WHO guidance for adults is 150–300 minutes of moderate activity a week plus strength training on 2 days. Five 30-minute sessions, or three runs and two gym days." },
  { title: "Learn like an engineer", body: "Retrieval practice (solving without looking) and spacing (coming back after days) beat rereading. Small daily sessions plus one project you ship beat binge courses. Mark topics “Review” so they return." },
  { title: "Make habits tiny and specific", body: "Implementation intentions (“when I close my laptop, I'll write tomorrow's top 3”) had a medium-to-large effect on follow-through across 94 studies (Gollwitzer & Sheeran, 2006). Start small enough to do on a bad day, and never miss twice." },
  { title: "Run a weekly review", body: "Fifteen minutes on Sunday: what went well, what blocked you, what you learned, and the one focus for next week. It turns a streak tracker into a feedback loop." },
];

const MINDSET = [
  "Systems over motivation: the board shows the system, not your mood.",
  "Identity first: “I'm someone who ships and trains,” then the habits that prove it.",
  "Progress, not perfection: a 70% day still counts toward the streak.",
  "One thing at a time: the timer is a promise to a single task.",
  "Rest is part of the plan, not a reward for finishing it.",
];

export default function PlaybookPage() {
  const { data } = useStore();
  const [picked, setPicked] = useState<Set<number>>(() => new Set(DAY.map((b, i) => (b.remind ? i : -1)).filter((i) => i >= 0)));
  const [adding, setAdding] = useState(false);
  const today = todayStr();
  const weekKey = addDays(startOfWeek(today), 6); // the Sunday of this week
  const existing = data?.reviews.find((r) => r.date === weekKey);
  const [rev, setRev] = useState<Omit<Review, "updatedAt">>({ date: weekKey, wins: "", blockers: "", lessons: "", nextFocus: "", score: null });
  useEffect(() => {
    if (existing) setRev({ ...existing });
  }, [existing?.date]); // eslint-disable-line react-hooks/exhaustive-deps
  const past = useMemo(() => (data?.reviews ?? []).filter((r) => r.date !== weekKey).slice(0, 6), [data, weekKey]);

  const applyReminders = async () => {
    if (!data) return;
    setAdding(true);
    const have = new Set(data.reminders.map((r) => `${r.title}|${r.time}`));
    let n = 0;
    for (const i of picked) {
      const b = DAY[i];
      if (have.has(`${b.title}|${b.time}`)) continue;
      await db.create("reminders", { id: uid(), title: b.title, body: b.why, repeat: "weekdays", time: b.time, days: [1, 2, 3, 4, 5], onDate: null, untilTime: null, email: true, browser: true, active: true, nextAt: null, lastSentAt: null, href: b.kind === "deep" ? "/focus" : b.kind === "learn" ? "/study" : null, createdAt: new Date().toISOString() });
      n++;
    }
    setAdding(false);
    toast.success(n ? `Added ${n} weekday reminders` : "Those reminders already exist");
  };
  const saveReview = () => {
    db.upsert("reviews", rev);
    toast.success("Weekly review saved");
  };

  return (
    <>
      <PageHeader title="Playbook" figure="hub" sub="What research says about a sustainable engineering day, turned into a routine you can switch on, and the weekly review that keeps it honest." />
      <div className="grid lg:grid-cols-12 gap-4">
        <Card className="lg:col-span-7" title={<h2 className="card-title flex items-center gap-2"><Sunrise size={16} className="text-food" />A weekday that compounds</h2>} action={<button className="btn btn-sm btn-primary" onClick={applyReminders} disabled={adding || picked.size === 0}><BellPlus size={14} /> {adding ? "Adding…" : `Add ${picked.size} as reminders`}</button>}>
          <p className="text-sm muted mb-4">Tick the blocks you want a nudge for. They&apos;re added as weekday reminders you can edit any time. Shift the times to fit your office hours.</p>
          <ol className="relative">
            <span className="absolute left-[52px] top-2 bottom-2 w-px bg-line" aria-hidden />
            {DAY.map((b, i) => {
              const K = KIND[b.kind];
              return (
                <li key={i} className="relative flex gap-3 py-2">
                  <span className="num text-xs faint w-10 pt-2 text-right shrink-0">{b.time}</span>
                  <span className="relative z-10 grid place-items-center size-6 mt-1 rounded-full shrink-0 border-2 border-surface" style={{ background: K.color }}><K.icon size={12} className="text-white" /></span>
                  <label className={clsx("flex-1 flex items-start gap-3 rounded-xl px-3 py-2 cursor-pointer transition-colors", picked.has(i) ? "bg-surface-2" : "hover:bg-surface-2")}>
                    <span className="flex-1 min-w-0">
                      <span className="block text-sm font-medium">{b.title} <span className="faint num font-normal text-xs">– {b.end}</span></span>
                      <span className="block text-xs muted mt-0.5">{b.why}</span>
                    </span>
                    <input type="checkbox" className="size-4 mt-1 accent-[var(--accent)]" checked={picked.has(i)} onChange={() => setPicked((p) => { const x = new Set(p); if (x.has(i)) x.delete(i); else x.add(i); return x; })} aria-label={`Remind me: ${b.title}`} />
                  </label>
                </li>
              );
            })}
          </ol>
          <div className="flex flex-wrap gap-3 mt-4 text-xs muted">
            {Object.values(KIND).map((k) => <span key={k.label} className="flex items-center gap-1.5"><span className="size-2.5 rounded-full" style={{ background: k.color }} />{k.label}</span>)}
          </div>
        </Card>

        <div className="lg:col-span-5 space-y-4">
          <Card title="Weekly review" action={<span className="text-xs muted">week ending {new Date(`${weekKey}T12:00`).toLocaleDateString(undefined, { day: "numeric", month: "short" })}</span>}>
            <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); saveReview(); }}>
              <Field label="Wins: what went well?"><textarea className="input" rows={2} value={rev.wins} onChange={(e) => setRev({ ...rev, wins: e.target.value })} /></Field>
              <Field label="Blockers: what got in the way?"><textarea className="input" rows={2} value={rev.blockers} onChange={(e) => setRev({ ...rev, blockers: e.target.value })} /></Field>
              <Field label="Lessons"><textarea className="input" rows={2} value={rev.lessons} onChange={(e) => setRev({ ...rev, lessons: e.target.value })} /></Field>
              <Field label="One focus for next week"><input className="input" value={rev.nextFocus} onChange={(e) => setRev({ ...rev, nextFocus: e.target.value })} /></Field>
              <div className="field">
                <span className="label">How was the week? (1–10)</span>
                <div className="flex gap-1">{Array.from({ length: 10 }, (_, i) => i + 1).map((n) => <button key={n} type="button" aria-pressed={rev.score === n} onClick={() => setRev({ ...rev, score: n })} className={clsx("flex-1 h-8 rounded-md text-xs num font-medium cursor-pointer", rev.score != null && n <= rev.score ? "bg-accent text-on-accent" : "bg-surface-3 text-ink-2")}>{n}</button>)}</div>
              </div>
              <button className="btn btn-primary w-full"><Save size={15} /> Save review</button>
            </form>
            {past.length > 0 && (
              <details className="mt-4">
                <summary className="text-sm font-medium cursor-pointer">Past reviews ({past.length})</summary>
                <ul className="mt-2 space-y-3">
                  {past.map((r) => (
                    <li key={r.date} className="rounded-xl bg-surface-2 p-3 text-sm">
                      <div className="flex justify-between text-xs mb-1"><span className="font-semibold">{r.date}</span>{r.score != null && <span className="num">{r.score}/10</span>}</div>
                      {r.nextFocus && <p className="muted">Focus: {r.nextFocus}</p>}
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </Card>
          <Card title="Operating principles">
            <ul className="space-y-2.5">
              {MINDSET.map((m) => <li key={m} className="flex gap-2.5 text-sm"><Check size={15} className="text-success mt-0.5 shrink-0" />{m}</li>)}
            </ul>
          </Card>
        </div>

        <Card className="lg:col-span-12" title="What the research says">
          <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-x-6 gap-y-5">
            {FINDINGS.map((f) => (
              <article key={f.title}>
                <h3 className="text-sm font-semibold">{f.title}</h3>
                <p className="text-sm muted mt-1 leading-relaxed">{f.body}</p>
              </article>
            ))}
          </div>
          <div className="mt-6 grid md:grid-cols-[200px_1fr] gap-6 items-center rounded-2xl bg-surface-2 p-5" style={{ ["--hairline-plate" as string]: "var(--surface-2)" }}>
            <Figure name="settle" label="Tiles that settle into a tree" intensity={0.8} />
            <div>
              <h3 className="font-semibold flex items-center gap-2"><Moon size={16} className="text-sleep" />Weekends</h3>
              <p className="text-sm muted mt-1">Keep the wake time within an hour of weekdays. One long workout, one system-design session, a weekly review on Sunday evening, and at least half a day with no screens. Recovery is what makes Monday&apos;s focus possible.</p>
            </div>
          </div>
        </Card>
      </div>
    </>
  );
}
