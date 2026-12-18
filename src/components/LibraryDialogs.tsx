import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { changeEntry, listTrash, TrashItem } from "../api";
import { useBackLayer } from "../utils/useBackLayer";
import { useIsMobile } from "../utils/platform";

function Sheet({ title, close, children }: {
  title: string; close: () => void; children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useBackLayer(useIsMobile(), close);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    dialog?.querySelector("input")?.focus();
    return () => dialog?.close();
  }, []);
  return (
    <dialog className="panel library-sheet" aria-label={title} ref={ref} onCancel={close}>
      <header><strong>{title}</strong>
        <button className="btn-icon" aria-label="Close" onClick={close}><X size={17}/></button>
      </header>
      {children}
    </dialog>
  );
}

export function Commands({ actions, close }: {
  actions: { label: string; run: () => void }[]; close: () => void;
}) {
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const results = actions.filter(action => action.label.toLowerCase().includes(query.trim().toLowerCase()));
  const run = (i: number) => {
    if (!results[i]) return;
    close();
    results[i].run();
  };
  return (
    <Sheet title="Commands" close={close}>
      <input autoFocus aria-label="Find a command" placeholder="Find a command…" value={query}
        onChange={e => { setIndex(0); setQuery(e.target.value); }}
        onKeyDown={e => {
          if (e.key === "Enter") run(index);
          if (results.length && ["ArrowDown", "ArrowUp"].includes(e.key)) {
            e.preventDefault();
            setIndex((index + (e.key === "ArrowDown" ? 1 : -1) + results.length) % results.length);
          }
        }}/>
      {!results.length && <p>No matching commands.</p>}
      {results.map((action, i) => (
        <button key={action.label} className="command-row" data-active={i === index}
          onClick={() => run(i)}>{action.label}</button>
      ))}
    </Sheet>
  );
}

export function Trash({ close, refresh }: { close: () => void; refresh: () => Promise<void> }) {
  const [items, setItems] = useState<TrashItem[]>();
  const [confirm, setConfirm] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const load = async () => {
    setError("");
    try { setItems((await listTrash()).sort((a, b) => b.deleted_at - a.deleted_at)); }
    catch { setError("Could not load trash."); }
  };
  useEffect(() => { void load(); }, []);
  const apply = async (id: string, action: "restore" | "purge") => {
    setBusy(true);
    setError("");
    try {
      await changeEntry(id, action);
      setItems(prev => prev?.filter(item => item.id !== id));
      await refresh();
    } catch { setError("Could not update this item. Reload trash and try again."); }
    finally { setBusy(false); setConfirm(undefined); }
  };
  return (
    <Sheet title="Trash" close={close}>
      <p>Entries stay here until you restore or permanently delete them.</p>
      {error && <div role="alert">{error} <button className="btn-ghost" onClick={load}>Reload</button></div>}
      {items?.length === 0 && <p>Trash is empty.</p>}
      {items?.map(item => (
        <div key={item.id} className="trash-row">
          <strong>{item.name}</strong>
          <p>Moved to trash {new Date(item.deleted_at * 1000).toLocaleString()}</p>
          {confirm === item.id ? <>
            <p>This permanently deletes the entry and its password history across synced devices.</p>
            <button className="btn-ghost" disabled={busy} onClick={() => setConfirm(undefined)}>Cancel</button>
            <button className="btn-ghost" style={{color:"var(--danger)"}} disabled={busy}
              onClick={() => apply(item.id, "purge")}>Confirm permanent deletion</button>
          </> : <>
            <button className="btn-primary" disabled={busy} onClick={() => apply(item.id, "restore")}>Restore</button>
            <button className="btn-ghost" disabled={busy} onClick={() => setConfirm(item.id)}>Delete forever</button>
          </>}
        </div>
      ))}
    </Sheet>
  );
}
