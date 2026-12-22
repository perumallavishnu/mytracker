"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import useSWR from "swr";
import { toast } from "sonner";
import { ChevronDown, Plus, Pencil, Trash2 } from "lucide-react";
import { useStore, fetcher, db, uid } from "@/lib/client/store";
import { BoardCanvas, type Item } from "@/components/board/canvas";
import type { Board } from "@/lib/db/schema";

const LAST = "lb.board.last";

export default function BoardPage() {
  const { data } = useStore();
  const [id, setId] = useState<string | null>(null);
  const [menu, setMenu] = useState(false);
  const boards = data?.boards ?? [];

  useEffect(() => {
    if (!boards.length || (id && boards.some((b) => b.id === id))) return;
    const last = localStorage.getItem(LAST);
    setId(boards.find((b) => b.id === last)?.id ?? boards[0].id);
  }, [boards, id]);
  useEffect(() => {
    if (id) localStorage.setItem(LAST, id);
  }, [id]);

  const create = async () => {
    const name = prompt("Name the new board", "New board");
    if (!name?.trim()) return;
    const nb = { id: uid(), name: name.trim(), sort: boards.length, updatedAt: new Date().toISOString() };
    await db.create("boards", nb as never);
    setId(nb.id);
    setMenu(false);
  };
  const rename = (bid: string, cur: string) => {
    const name = prompt("Rename board", cur);
    if (name?.trim()) db.update("boards", bid, { name: name.trim() });
  };
  const remove = (bid: string) => {
    if (boards.length <= 1) return toast.error("Keep at least one board");
    if (!confirm("Delete this board? Its notes and images go with it.")) return;
    db.remove("boards", bid);
    setId(boards.find((b) => b.id !== bid)!.id);
  };

  if (!data) return <div className="skeleton h-[calc(100dvh-64px)] !rounded-none" />;
  if (!boards.length) {
    return (
      <div className="grid place-items-center h-[calc(100dvh-64px)]">
        <button className="btn btn-primary" onClick={create}><Plus size={16} /> Create your first board</button>
      </div>
    );
  }
  const current = boards.find((b) => b.id === id);
  return (
    <div className="relative">
      <h1 className="sr-only">Vision board</h1>
      <div data-ui className="absolute top-4 left-4 z-30">
        <button className="card h-10 px-3 flex items-center gap-2 font-semibold text-sm shadow-lg cursor-pointer" onClick={() => setMenu((m) => !m)} aria-expanded={menu}>
          {current?.name ?? "Board"} <ChevronDown size={15} className="faint" />
        </button>
        {menu && (
          <div className="card mt-2 w-64 p-1.5 shadow-lg">
            {boards.map((b) => (
              <div key={b.id} className="flex items-center gap-1 rounded-lg row-hover pr-1">
                <button className="flex-1 text-left text-sm px-3 py-2 truncate cursor-pointer" aria-current={b.id === id} onClick={() => { setId(b.id); setMenu(false); }}>
                  <span className={b.id === id ? "font-semibold" : ""}>{b.name}</span>
                </button>
                <button className="btn btn-ghost btn-sm btn-icon" aria-label={`Rename ${b.name}`} onClick={() => rename(b.id, b.name)}><Pencil size={13} /></button>
                <button className="btn btn-ghost btn-sm btn-icon btn-danger" aria-label={`Delete ${b.name}`} onClick={() => remove(b.id)}><Trash2 size={13} /></button>
              </div>
            ))}
            <button className="w-full flex items-center gap-2 text-sm px-3 py-2 rounded-lg row-hover text-accent cursor-pointer" onClick={create}><Plus size={15} /> New board</button>
          </div>
        )}
      </div>
      {id && <BoardLoader key={id} id={id} />}
    </div>
  );
}

function BoardLoader({ id }: { id: string }) {
  const { data, error } = useSWR<Board>(`/api/boards/${id}`, fetcher, { revalidateOnFocus: false });
  const version = useRef<number | null>(null);
  const pending = useRef<Item[] | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inFlight = useRef(false);
  const [saving, setSaving] = useState<"saved" | "saving" | "error">("saved");

  if (data && version.current == null) version.current = data.version;

  const flush = useCallback(async () => {
    if (inFlight.current || !pending.current || version.current == null) return;
    inFlight.current = true;
    const items = pending.current;
    pending.current = null;
    try {
      const res = await fetch(`/api/boards/${id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ doc: { items }, version: version.current }) });
      const out = await res.json();
      if (res.status === 409) {
        version.current = out.current.version;
        toast.warning("This board changed in another tab", { description: "Your latest edit was kept and saved on top." });
        pending.current = pending.current ?? items;
      } else if (!res.ok) throw new Error(out.error);
      else version.current = out.version;
      setSaving(pending.current ? "saving" : "saved");
    } catch {
      pending.current = pending.current ?? items;
      setSaving("error");
      setTimeout(flush, 4000);
    } finally {
      inFlight.current = false;
      if (pending.current) timer.current = setTimeout(flush, 300);
    }
  }, [id]);

  const onChange = useCallback((items: Item[]) => {
    pending.current = items;
    setSaving("saving");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(flush, 700);
  }, [flush]);

  // Save on tab close
  useEffect(() => {
    const before = () => {
      if (pending.current && version.current != null) navigator.sendBeacon?.(`/api/boards/${id}/beacon`, JSON.stringify({ doc: { items: pending.current }, version: version.current }));
    };
    window.addEventListener("pagehide", before);
    return () => { window.removeEventListener("pagehide", before); flush(); };
  }, [id, flush]);

  if (error) return <div className="grid place-items-center h-[calc(100dvh-64px)] text-sm muted">Couldn&apos;t open this board: {error.message}</div>;
  if (!data) return <div className="skeleton h-[calc(100dvh-64px)] !rounded-none" />;
  return <BoardCanvas initial={(data.doc.items ?? []) as Item[]} onChange={onChange} saving={saving} />;
}
