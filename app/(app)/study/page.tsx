"use client";
import { useState } from "react";
import clsx from "clsx";
import { Plus, Play, Pencil, Trash2, ExternalLink, RotateCcw, Link2 } from "lucide-react";
import { useStore, db, uid } from "@/lib/client/store";
import { areaVar, trackProgress } from "@/lib/stats";
import { today as todayStr, startOfWeek, addDays } from "@/lib/time";
import { Card, PageHeader, Sheet, Field, Bar, Empty, Ring } from "@/components/ui";
import { useTimer } from "@/components/timer";
import type { StudyTrack, StudyTopic } from "@/lib/db/schema";

const STATUS: { v: StudyTopic["status"]; label: string; color: string }[] = [
  { v: "todo", label: "To learn", color: "var(--text-3)" },
  { v: "learning", label: "Learning", color: "var(--area-study)" },
  { v: "review", label: "Review", color: "var(--area-food)" },
  { v: "done", label: "Done", color: "var(--success)" },
];
const COLORS = ["study", "skills", "work", "fitness", "food", "mind", "life", "sleep"];

export default function StudyPage() {
  const { data } = useStore();
  const timer = useTimer();
  const [edit, setEdit] = useState<StudyTrack | "new" | null>(null);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const today = todayStr();
  if (!data) return <div className="skeleton h-96" />;
  const ws = startOfWeek(today);
  const tracks = data.tracks.filter((t) => !t.archived);
  const minutesFor = (trackId: string, from: string) => data.focus.filter((f) => f.trackId === trackId && f.date >= from).reduce((a, f) => a + f.minutes, 0);
  const weekTotal = tracks.reduce((a, t) => a + minutesFor(t.id, ws), 0);
  const weekTarget = tracks.reduce((a, t) => a + t.weeklyHours * 60, 0);
  const reviewQueue = data.topics.filter((t) => t.status === "review");
  const cycle = (t: StudyTopic) => {
    const i = STATUS.findIndex((s) => s.v === t.status);
    db.update("topics", t.id, { status: STATUS[(i + 1) % STATUS.length].v });
  };
  const addTopic = (trackId: string) => {
    const title = draft[trackId]?.trim();
    if (!title) return;
    db.create("topics", { id: uid(), trackId, title, status: "todo", resource: "", dueDate: null, sort: data.topics.filter((x) => x.trackId === trackId).length, createdAt: new Date().toISOString() });
    setDraft((d) => ({ ...d, [trackId]: "" }));
  };

  return (
    <>
      <PageHeader title="Study plan" figure="branches" sub="Tracks with weekly hour targets. Click a topic's status to move it along: to learn → learning → review → done." actions={<button className="btn btn-primary" onClick={() => setEdit("new")}><Plus size={16} /> New track</button>} />
      <div className="grid lg:grid-cols-12 gap-4 mb-4">
        <Card className="lg:col-span-8" title="This week's hours" action={<span className="chip num">{(weekTotal / 60).toFixed(1)} / {(weekTarget / 60).toFixed(1)} h</span>}>
          <div className="space-y-3">
            {tracks.map((t) => {
              const m = minutesFor(t.id, ws);
              return (
                <div key={t.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1">
                  <span className="text-sm truncate">{t.name}</span>
                  <span className="text-xs num muted">{(m / 60).toFixed(1)} / {t.weeklyHours} h</span>
                  <Bar value={m / (t.weeklyHours * 60)} color={areaVar(t.color)} className="col-span-2" />
                </div>
              );
            })}
            {tracks.length === 0 && <p className="text-sm muted">Add a track to plan your week.</p>}
          </div>
          <p className="text-xs faint mt-4">Hours come from focus sessions linked to a track. Start one with the play button on a track, or pick the track on the Focus page.</p>
        </Card>
        <Card className="lg:col-span-4" title="Review queue" action={<span className="chip num">{reviewQueue.length}</span>} bodyClass="px-2">
          {reviewQueue.length === 0 ? <p className="text-sm muted px-3">Topics you mark “Review” wait here, so revisiting them is never forgotten.</p> : (
            <ul>
              {reviewQueue.map((t) => (
                <li key={t.id} className="flex items-center gap-2 px-3 py-2 rounded-xl row-hover">
                  <RotateCcw size={14} className="text-food shrink-0" />
                  <span className="flex-1 text-sm truncate">{t.title}</span>
                  <button className="btn btn-ghost btn-sm" onClick={() => db.update("topics", t.id, { status: "done" })}>Mark done</button>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      {tracks.length === 0 ? (
        <Card><Empty figure="branches" title="No study tracks yet" body="A track is a subject with a weekly hour budget, e.g. System design · 2 h/week." action={<button className="btn btn-primary" onClick={() => setEdit("new")}>Create a track</button>} /></Card>
      ) : (
        <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
          {tracks.map((tr) => {
            const topics = data.topics.filter((t) => t.trackId === tr.id);
            const p = trackProgress(tr.id, data);
            const total = minutesFor(tr.id, addDays(today, -120));
            return (
              <Card key={tr.id} className="min-h-80">
                <div className="flex items-start gap-4">
                  <Ring value={p / 100} size={60} stroke={6} color={areaVar(tr.color)}><span className="num text-xs font-semibold">{p}%</span></Ring>
                  <div className="flex-1 min-w-0">
                    <h2 className="font-semibold leading-snug">{tr.name}</h2>
                    {tr.description && <p className="text-xs muted mt-0.5 line-clamp-2">{tr.description}</p>}
                    <p className="text-[11px] faint num mt-1">{topics.filter((t) => t.status === "done").length}/{topics.length} topics · {(total / 60).toFixed(1)} h logged</p>
                  </div>
                  <div className="flex gap-0.5">
                    <button className="btn btn-sm btn-icon btn-primary" aria-label={`Start a study session for ${tr.name}`} disabled={timer.t.status !== "idle"} onClick={() => timer.start({ mode: "pomodoro", minutes: 45, breakMinutes: 10, label: tr.name, area: "study", trackId: tr.id })}><Play size={14} /></button>
                    <button className="btn btn-sm btn-icon btn-ghost" aria-label={`Edit ${tr.name}`} onClick={() => setEdit(tr)}><Pencil size={14} /></button>
                  </div>
                </div>
                <ul className="mt-4 -mx-2 space-y-0.5">
                  {topics.map((t) => {
                    const st = STATUS.find((s) => s.v === t.status)!;
                    return (
                      <li key={t.id} className="flex items-center gap-2 px-2 py-1.5 rounded-lg row-hover group">
                        <button onClick={() => cycle(t)} className="chip cursor-pointer !h-6 shrink-0 min-w-[74px] justify-center" style={{ color: st.color, background: `color-mix(in srgb, ${st.color} 14%, transparent)` }} title="Click to change status">{st.label}</button>
                        <span className={clsx("flex-1 text-sm truncate", t.status === "done" && "line-through faint")}>{t.title}</span>
                        {t.resource && <a href={t.resource} target="_blank" rel="noreferrer" className="btn btn-ghost btn-sm btn-icon" aria-label="Open resource"><ExternalLink size={13} /></a>}
                        <button className="btn btn-ghost btn-sm btn-icon opacity-0 group-hover:opacity-100 focus:opacity-100" aria-label="Add resource link" onClick={() => { const url = prompt("Resource link (course, article, video)", t.resource); if (url != null) db.update("topics", t.id, { resource: url.trim() }); }}><Link2 size={13} /></button>
                        <button className="btn btn-ghost btn-sm btn-icon opacity-0 group-hover:opacity-100 focus:opacity-100" aria-label={`Delete ${t.title}`} onClick={() => db.remove("topics", t.id)}><Trash2 size={13} /></button>
                      </li>
                    );
                  })}
                </ul>
                <form className="mt-2" onSubmit={(e) => { e.preventDefault(); addTopic(tr.id); }}>
                  <input className="input h-9" placeholder="Add a topic and press Enter" value={draft[tr.id] ?? ""} onChange={(e) => setDraft((d) => ({ ...d, [tr.id]: e.target.value }))} aria-label={`New topic for ${tr.name}`} />
                </form>
              </Card>
            );
          })}
        </div>
      )}
      <TrackEditor track={edit} onClose={() => setEdit(null)} count={data.tracks.length} />
    </>
  );
}

function TrackEditor({ track, onClose, count }: { track: StudyTrack | "new" | null; onClose: () => void; count: number }) {
  const blank: StudyTrack = { id: "", name: "", description: "", color: "study", weeklyHours: 2, archived: false, sort: count, createdAt: new Date().toISOString() };
  const [f, setF] = useState<StudyTrack>(blank);
  const [key, setKey] = useState<string | null>(null);
  const cur = track === "new" ? "new" : track?.id ?? null;
  if (track && key !== cur) { setKey(cur); setF(track === "new" ? blank : { ...track }); }
  if (!track && key !== null) setKey(null);
  const save = () => {
    if (!f.name.trim()) return;
    if (track === "new") db.create("tracks", { ...f, id: uid(), name: f.name.trim() });
    else db.update("tracks", f.id, { name: f.name.trim(), description: f.description, color: f.color, weeklyHours: f.weeklyHours });
    onClose();
  };
  return (
    <Sheet open={track != null} onClose={onClose} title={track === "new" ? "New study track" : "Edit track"} footer={<>
      {track !== "new" && track && <button className="btn btn-ghost btn-danger mr-auto" onClick={() => { if (confirm("Delete this track and its topics?")) { db.remove("tracks", f.id); onClose(); } }}>Delete</button>}
      {track !== "new" && track && <button className="btn btn-ghost" onClick={() => { db.update("tracks", f.id, { archived: true }); onClose(); }}>Archive</button>}
      <button className="btn btn-primary" onClick={save} disabled={!f.name.trim()}>Save</button>
    </>}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <Field label="Name"><input className="input" autoFocus value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="e.g. System design" /></Field>
        <Field label="How you'll study it"><textarea className="input" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} placeholder="One building block a week, then one full design on Sunday." /></Field>
        <Field label="Hours per week"><input className="input num" type="number" min={0.5} step={0.5} value={f.weeklyHours} onChange={(e) => setF({ ...f, weeklyHours: Number(e.target.value) || 1 })} /></Field>
        <div className="field">
          <span className="label">Colour</span>
          <div className="flex gap-2">{COLORS.map((c) => <button key={c} type="button" aria-label={c} aria-pressed={f.color === c} onClick={() => setF({ ...f, color: c })} className={clsx("size-8 rounded-full cursor-pointer", f.color === c && "ring-2 ring-offset-2 ring-offset-surface ring-ink")} style={{ background: areaVar(c) }} />)}</div>
        </div>
      </form>
    </Sheet>
  );
}
