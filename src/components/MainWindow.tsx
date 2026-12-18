import { Commands, Trash } from "./LibraryDialogs";
import { Command, Trash2 } from "lucide-react";
import { Collection, collectEntries } from "../utils/entries";
import SyncIndicator from "./SyncIndicator";
import { searchEntries } from "../utils/entries";
import { useEffect, useMemo, useRef, useState } from "react";
import { useBackups } from "./Backups";
import { tagsOf } from "../utils/entries";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { Plus, Lock, Settings, ShieldCheck, ArrowLeft, ChevronLeft, KeyRound } from "lucide-react";
import { useIsMobile } from "../utils/platform";
import { useAutoLock } from "../utils/useAutoLock";
import { useBackLayer } from "../utils/useBackLayer";
import { listEntries, listFolders, lock, isAutostartEnabled, setLockOnSystemEvents, quickUnlockAvailable, quickUnlockArmed, armQuickUnlock, disarmQuickUnlock, addFolder, renameFolder, deleteFolder, changeEntry } from "../api";
import { Entry, Folder } from "../types";
import EntryList from "./EntryList";
import EntryDetail from "./EntryDetail";
import AddEntryModal from "./AddEntryModal";
import { useUpdateGuard } from "./Updates";
import SettingsModal from "./SettingsModal";
import SecurityView from "./SecurityView";
import UndoToast from "./UndoToast";
import VaultPicker from "./VaultPicker";
import { useVaultList } from "../utils/useVaultList";

const UNDO_WINDOW_MS = 5000;

/** A delete that has been applied to the UI but not yet to the vault. */
interface PendingDelete {
  timer: number;
  commit: () => Promise<void>;
  restore: () => void;
}

const LOCK_ON_SYSTEM_KEY = "vault.lockOnSystemEvents";
const QUICK_UNLOCK_KEY = "vault.quickUnlock";

interface Props {
  onLocked: () => void;
  timeoutMs: number;
  onTimeoutChange: (ms: number) => void;
  themeId: string;
  onThemeChange: (id: string) => void;
  styleId: string;
  onStyleChange: (id: string) => void;
  shortcut: string;
  onShortcutChange: (s: string) => Promise<void>;
}

export default function MainWindow({ onLocked, timeoutMs, onTimeoutChange, themeId, onThemeChange, styleId, onStyleChange, shortcut, onShortcutChange }: Props) {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [selected, setSelected] = useState<Entry | null>(null);
  const [search, setSearch] = useState("");
  const [activeFolder, setActiveFolder] = useState<string | null>(null);
  const [showAdd, setShowAdd] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showSecurity, setShowSecurity] = useState(false);
  const [autostart, setAutostart] = useState(false);
  const [lockOnSystem, setLockOnSystem] = useState(
    () => localStorage.getItem(LOCK_ON_SYSTEM_KEY) === "true"
  );
  const [helloAvailable, setHelloAvailable] = useState(false);
  const [helloEnabled, setHelloEnabled] = useState(
    () => localStorage.getItem(QUICK_UNLOCK_KEY) === "true"
  );
  const [editTrigger, setEditTrigger] = useState(0);
  const [undoToast, setUndoToast] = useState<{ message: string; deadline: number } | null>(null);
  const pendingDelete = useRef<PendingDelete | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const isMobile = useIsMobile();
  const vaults = useVaultList();

  const [collection, setCollection] = useState<Collection>("all");
  const [sheet, setSheet] = useState<"commands" | "trash" | null>(null);
  const [notice, setNotice] = useState("");
  useBackups(isMobile ? undefined : vaults?.active, setNotice);
  const [typeFilter, setTypeFilter] = useState("");
  const [tagFilter, setTagFilter] = useState("");
  const clearFilters = () => { setTypeFilter(""); setTagFilter(""); };
  const [loadFailed, setLoadFailed] = useState(false);
  const reload = async () => {
    try {
      const [fresh, groups] = await Promise.all([listEntries(), listFolders()]);
      setEntries(fresh);
      setFolders(groups);
      setSelected(cur => fresh.find(e => e.id === cur?.id) ?? null);
      setActiveFolder(cur => groups.some(f => f.id === cur) ? cur : null);
      setLoadFailed(false);
    } catch {
      setLoadFailed(true);
    }
  };
  const [addDirty, setAddDirty] = useState(false);
  const [editDirty, setEditDirty] = useState(false);
  const [pending, setPending] = useState<(() => void) | null>(null);
  useUpdateGuard(Boolean(editDirty || showAdd || pending || sheet || undoToast));
  const discardDialog = useRef<HTMLDialogElement>(null);
  const guard = (action: () => void) => {
    if (showAdd ? addDirty : editDirty) {
      setPending(() => action);
      discardDialog.current?.showModal();
    } else action();
  };
  const closeAdd = () => guard(() => setShowAdd(false));
  const selectEntry = (entry: Entry | null) => {
    if (selected?.id !== entry?.id) guard(() => setSelected(entry));
  };

  // Android's back button dismisses one layer at a time, innermost first,
  // rather than dropping the user out of the app.
  useBackLayer(isMobile && showAdd && !pending, closeAdd);
  useBackLayer(isMobile && showSettings, () => setShowSettings(false));
  useBackLayer(isMobile && showSecurity, () => setShowSecurity(false));
  useBackLayer(isMobile && !showAdd && !showSettings && !showSecurity && !!selected && !pending, () => selectEntry(null));
  useBackLayer(isMobile && !!pending, () => discardDialog.current?.close());

  const [lookup, setLookup] = useState("");
  useEffect(() => {
    const receive = async () => {
      const host = await invoke<string | null>("take_lookup");
      if (host) setLookup(host);
    };
    const off = listen("site-lookup", receive);
    void off.then(receive);
    return () => { void off.then(stop => stop()); };
  }, []);
  useEffect(() => {
    if (!lookup || editDirty || showAdd || showSettings || sheet || pending) return;
    setSelected(null);
    setShowSecurity(false);
    setActiveFolder(null);
    setCollection("all");
    clearFilters();
    setSearch("site:" + lookup);
    setLookup("");
  }, [lookup, editDirty, showAdd, showSettings, sheet, pending]);

  const filteredEntries = useMemo(
    () => collectEntries(searchEntries(entries, folders, search, activeFolder), collection)
      .filter(e => (!typeFilter || (e.category || "Login") === typeFilter) && (!tagFilter || tagsOf(e).includes(tagFilter))),
    [entries, folders, search, activeFolder, collection, typeFilter, tagFilter]
  );

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (sheet || pending || showAdd || showSettings) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSheet("commands");
        return;
      }
      const target = e.target as HTMLElement;
      const inInput = target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT";

      if (e.ctrlKey && e.key === "f") {
        e.preventDefault();
        searchInputRef.current?.focus();
        return;
      }
      if (inInput) return;

      if (showSecurity) {
        if (e.key === "Escape") setShowSecurity(false);
        return;
      }

      if (e.key === "/" ) { e.preventDefault(); searchInputRef.current?.focus(); return; }
      if (e.key === "e" && selected) { setEditTrigger(t => t + 1); return; }

      if (e.key === "j" || e.key === "ArrowDown") {
        e.preventDefault();
        if (filteredEntries.length === 0) return;
        const idx = selected ? filteredEntries.findIndex(e => e.id === selected.id) : -1;
        const next = filteredEntries[Math.min(idx + 1, filteredEntries.length - 1)];
        if (next) selectEntry(next);
        return;
      }
      if (e.key === "k" || e.key === "ArrowUp") {
        e.preventDefault();
        if (filteredEntries.length === 0) return;
        const idx = selected ? filteredEntries.findIndex(e => e.id === selected.id) : filteredEntries.length;
        const prev = filteredEntries[Math.max(idx - 1, 0)];
        if (prev) selectEntry(prev);
        return;
      }
      if (e.key === "Escape" && selected) { e.preventDefault(); selectEntry(null); return; }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [filteredEntries, selected, showAdd, showSettings, showSecurity, pending, editDirty, sheet]);

  useEffect(() => {
    void reload();
    isAutostartEnabled().then(setAutostart).catch(() => {});
    // The backend watcher starts disabled, so tell it the stored preference
    setLockOnSystemEvents(lockOnSystem).catch(() => {});

    quickUnlockAvailable().then(setHelloAvailable).catch(() => {});
    // Wrapping the key needs one Hello gesture while the vault is open, so it
    // happens here, right after unlocking, rather than when the vault locks
    // and the user has walked away.
    if (helloEnabled) {
      quickUnlockArmed()
        .then((armed) => (armed ? null : armQuickUnlock()))
        .catch(() => {});
    }
  }, []);

  // ── Deferred deletion with Undo ──────────────────────────────────────────
  // The item leaves the UI immediately; the vault write happens after the
  // undo window closes (or right away if another delete/lock supersedes it).

  const commitPendingDelete = () => {
    const p = pendingDelete.current;
    if (!p) return Promise.resolve();
    pendingDelete.current = null;
    clearTimeout(p.timer);
    setUndoToast(null);
    return p.commit().catch(() => {
      p.restore();
      setNotice("Could not save the deletion. The item was restored.");
    });
  };

  const scheduleDelete = (message: string, commit: () => Promise<void>, restore: () => void) => {
    commitPendingDelete();
    const timer = window.setTimeout(() => { commitPendingDelete(); }, UNDO_WINDOW_MS);
    pendingDelete.current = { timer, commit, restore };
    setUndoToast({ message, deadline: Date.now() + UNDO_WINDOW_MS });
  };

  const undoDelete = () => {
    const p = pendingDelete.current;
    if (!p) return;
    pendingDelete.current = null;
    clearTimeout(p.timer);
    setUndoToast(null);
    p.restore();
  };

  // Don't let a pending delete evaporate when this view goes away
  useEffect(() => () => { commitPendingDelete(); }, []);

  // Another device's changes arrived through the sync folder. A pending
  // delete is written first so the reload can't bring the item back.
  useEffect(() => {
    const unlisten = listen("vault-changed", async () => {
      await commitPendingDelete();
      await reload();
    });
    return () => { unlisten.then((f) => f()); };
  }, []);

  const handleLock = async () => {
    await commitPendingDelete();
    await lock();
    onLocked();
  };

  // Lives here rather than in App so a pending delete is flushed before locking
  useAutoLock(timeoutMs, handleLock, true);

  const handleAdded = (entry: Entry) => {
    setEntries((prev) => [...prev, entry]);
    if (!editDirty) {
      setCollection("all");
      setSearch(""); clearFilters();
      setActiveFolder(entry.folder_id ?? null);
      setSelected(entry);
    }
    setShowAdd(false);
    setShowSecurity(false);
  };

  // Jump from an audit finding to the entry itself
  const handleAuditSelect = (entry: Entry) => {
    setCollection("all");
    setActiveFolder(null);
    setSearch(""); clearFilters();
    setSelected(entry);
    setShowSecurity(false);
  };

  const handleLockOnSystemChange = async (enabled: boolean) => {
    await setLockOnSystemEvents(enabled);
    localStorage.setItem(LOCK_ON_SYSTEM_KEY, String(enabled));
    setLockOnSystem(enabled);
  };

  const handleHelloChange = async (enabled: boolean) => {
    if (enabled) {
      // Throws if the gesture is cancelled, leaving the setting off
      await armQuickUnlock();
    } else {
      await disarmQuickUnlock();
    }
    localStorage.setItem(QUICK_UNLOCK_KEY, String(enabled));
    setHelloEnabled(enabled);
  };

  useEffect(() => {
    const listener = listen<string>("entry-used", ({ payload }) => {
      const used = Math.floor(Date.now() / 1000);
      setEntries(prev => prev.map(e => e.id === payload ? { ...e, last_used_at: used } : e));
      setSelected(cur => cur?.id === payload ? { ...cur, last_used_at: used } : cur);
    });
    return () => { listener.then(remove => remove()); };
  }, []);

  const toggleFavorite = async (entry: Entry) => {
    try {
      await changeEntry(entry.id, entry.favorite ? "unfavorite" : "favorite");
      const favorite = !entry.favorite;
      setEntries(prev => prev.map(e => e.id === entry.id ? { ...e, favorite } : e));
      setSelected(cur => cur?.id === entry.id ? { ...cur, favorite } : cur);
    } catch { setNotice("Could not update favorites. Try again."); }
  };

  const handleUpdated = (updated: Entry) => {
    updated = { ...updated, favorite: selected?.favorite };
    setEntries((prev) => prev.map((e) => (e.id === updated.id ? updated : e)));
    setSelected(updated);
  };

  const handleDeleted = (id: string) => {
    const index = entries.findIndex((e) => e.id === id);
    if (index === -1) return;
    const entry = entries[index];
    setEntries((prev) => prev.filter((e) => e.id !== id));
    setSelected(null);
    scheduleDelete(
      `Moved to trash: “${entry.name}”`,
      () => changeEntry(id, "trash"),
      () => {
        setEntries((prev) => {
          const next = [...prev];
          next.splice(Math.min(index, next.length), 0, entry);
          return next;
        });
        setSelected(current => current ?? entry);
      }
    );
  };

  const handleFolderAdded = async (name: string) => {
    const folder = await addFolder(name);
    setFolders((prev) => [...prev, folder]);
    return folder;
  };

  const handleFolderRenamed = async (id: string, name: string) => {
    await renameFolder(id, name);
    setFolders((prev) => prev.map((f) => (f.id === id ? { ...f, name } : f)));
  };

  const handleFolderDeleted = (id: string) => {
    const folder = folders.find((f) => f.id === id);
    if (!folder) return;
    const memberIds = new Set(entries.filter((e) => e.folder_id === id).map((e) => e.id));
    const wasActive = activeFolder === id;
    setFolders((prev) => prev.filter((f) => f.id !== id));
    setEntries((prev) => prev.map((e) => e.folder_id === id ? { ...e, folder_id: undefined } : e));
    if (wasActive) setActiveFolder(null);
    scheduleDelete(
      `Deleted folder “${folder.name}”`,
      () => deleteFolder(id),
      () => {
        setFolders((prev) => [...prev, folder]);
        setEntries((prev) => prev.map((e) => memberIds.has(e.id) ? { ...e, folder_id: id } : e));
        if (wasActive) setActiveFolder(id);
      }
    );
  };

  const feedback = (
    <>
      <SyncIndicator settingsOpen={showSettings} />
      {loadFailed && <div role="alert" className="vault-notice">
        Could not load entries and folders.
        <button className="btn-ghost" onClick={reload}>Retry</button>
      </div>}
      {notice && <div role="alert" className="vault-notice">
        {notice}
        <button className="btn-ghost" onClick={() => setNotice("")}>Dismiss</button>
      </div>}
    </>
  );

  const chooseCollection = (value: Collection) => guard(() => {
    setShowSecurity(false);
    setSelected(null);
    setCollection(value);
    setSearch(""); clearFilters();
    setActiveFolder(null);
  });
  const openTrash = async () => {
    await commitPendingDelete();
    setSheet("trash");
  };
  const empty = search || typeFilter || tagFilter ? "No matches. Try another search."
    : activeFolder ? "No matching entries in this folder."
    : collection === "favorites" ? "Star an item to see it here."
    : collection === "recent" ? "Items appear here after you copy a credential."
    : entries.length ? "No matching entries." : "Add your first login to get started.";
  const tools = (<>
    <div className="collection-tools">
      <select aria-label="View entries" value={collection} onChange={e => chooseCollection(e.target.value as Collection)}>
        <option value="all">All entries</option>
        <option value="favorites">Favorites</option>
        <option value="recent">Recently used</option>
      </select>
      <button className="btn-icon" title="Trash" onClick={openTrash}><Trash2 size={16}/></button>
      <button className="btn-icon" title="Commands (Ctrl+K)" onClick={() => setSheet("commands")}><Command size={16}/></button>
    </div>
    <div className="collection-tools">
      <select aria-label="Filter by type" value={typeFilter} onChange={e => setTypeFilter(e.target.value)}>
        <option value="">All types</option>
        {[...new Set(entries.map(e => e.category || "Login").concat(typeFilter).filter(Boolean))].sort().map(t => <option key={t}>{t}</option>)}
      </select>
      <select aria-label="Filter by tag" value={tagFilter} onChange={e => setTagFilter(e.target.value)}>
        <option value="">All tags</option>
        {[...new Set(entries.flatMap(tagsOf).concat(tagFilter).filter(Boolean))].sort().map(t => <option key={t} value={t}>#{t}</option>)}
      </select>
    </div>
  </>);
  const overlays = (
    <>
        {sheet === "trash" && <Trash close={() => setSheet(null)} refresh={reload} />}
        {sheet === "commands" && <Commands close={() => setSheet(null)} actions={[
          { label: "Add entry", run: () => setShowAdd(true) },
          { label: "All entries", run: () => chooseCollection("all") },
          { label: "Favorites", run: () => chooseCollection("favorites") },
          { label: "Recently used", run: () => chooseCollection("recent") },
          { label: "Trash", run: openTrash },
          { label: "Password health", run: () => guard(() => setShowSecurity(true)) },
          { label: "Settings", run: () => setShowSettings(true) },
          { label: "Lock vault", run: handleLock },
        ]} />}
        <dialog ref={discardDialog} className="panel discard-dialog" aria-label="Discard changes?"
          onClose={() => setPending(null)}>
          <strong>Discard unsaved changes?</strong>
          <p>Your changes to this entry will be lost.</p>
          <button className="btn-primary" onClick={() => discardDialog.current?.close()}>Keep editing</button>
          <button className="btn-ghost" onClick={() => {
            discardDialog.current?.close();
            pending?.();
          }}>Discard changes</button>
        </dialog>
        {showAdd && (
          <AddEntryModal
            folders={folders}
            entries={entries}
            defaultFolderId={activeFolder ?? undefined}
            onAdded={handleAdded}
            onDirty={setAddDirty}
            onClose={closeAdd}
          />
        )}

        {undoToast && (
          <UndoToast message={undoToast.message} deadline={undoToast.deadline} onUndo={undoDelete} />
        )}

        {showSettings && (
          <SettingsModal
            themeId={themeId}
            onThemeChange={onThemeChange}
            styleId={styleId}
            onStyleChange={onStyleChange}
            timeoutMs={timeoutMs}
            onTimeoutChange={onTimeoutChange}
            autostart={autostart}
            onAutostartChange={setAutostart}
            lockOnSystem={lockOnSystem}
            onLockOnSystemChange={handleLockOnSystemChange}
            helloAvailable={helloAvailable}
            helloEnabled={helloEnabled}
            onHelloChange={handleHelloChange}
            shortcut={shortcut}
            onShortcutChange={onShortcutChange}
            onImported={() => { setShowSettings(false); onLocked(); }}
            onBeforeVaultChange={commitPendingDelete}
            onCsvImported={reload}
            onClose={() => setShowSettings(false)}
          />
        )}
    </>
  );

  // ── Phone layout ────────────────────────────────────────────────────────
  // Native-style navigation: a large title on the root screens, a back bar on
  // the entry screen, and a bottom tab bar instead of a crowded titlebar.
  if (isMobile) {
    const tab = showSettings ? "settings" : showSecurity ? "health" : "passwords";
    const goPasswords = () => {
      setShowSettings(false);
      setShowSecurity(false);
      // Tapping the active tab again pops back to the list, as on iOS
      if (tab === "passwords") selectEntry(null);
    };
    const goHealth = () => guard(() => { setShowSettings(false); setShowSecurity(true); });

    return (
      <div className="m-shell">
        <header className="m-nav">
          {selected && !showSecurity ? (
            <button className="m-nav-back" onClick={() => selectEntry(null)}>
              <ChevronLeft size={26} strokeWidth={2.25} />
              Passwords
            </button>
          ) : (
            <>
              <h1 className="m-large-title">{showSecurity ? "Health" : "Passwords"}</h1>
              <button className="m-nav-btn" onClick={handleLock} aria-label="Lock vault">
                <Lock size={20} strokeWidth={2} />
              </button>
              {!showSecurity && (
                <button className="m-nav-btn" onClick={() => setShowAdd(true)} aria-label="Add entry">
                  <Plus size={24} strokeWidth={2.25} />
                </button>
              )}
            </>
          )}
        </header>
        {feedback}

        <main className="m-body">
          {showSecurity ? (
            <SecurityView entries={entries} onSelect={handleAuditSelect} />
          ) : selected ? (
            <EntryDetail onFavorite={toggleFavorite} guard={guard} onDirty={setEditDirty} entry={selected} folders={folders} onUpdated={handleUpdated} onDeleted={handleDeleted} editTrigger={editTrigger} />
          ) : (
            <EntryList filtered={filteredEntries} tools={tools} empty={empty}
              entries={entries}
              folders={folders}
              activeFolder={activeFolder}
              onFolderChange={setActiveFolder}
              onFolderAdded={handleFolderAdded}
              onFolderRenamed={handleFolderRenamed}
              onFolderDeleted={handleFolderDeleted}
              selectedId={null}
              onSelect={selectEntry}
              search={search}
              onSearchChange={setSearch}
              searchInputRef={searchInputRef}
              fullWidth
              onAdd={() => setShowAdd(true)}
            />
          )}
        </main>

        <nav className="m-tabbar">
          <button className={`m-tab${tab === "passwords" ? " active" : ""}`} onClick={goPasswords}>
            <KeyRound size={22} strokeWidth={tab === "passwords" ? 2.25 : 1.75} />
            Passwords
          </button>
          <button className={`m-tab${tab === "health" ? " active" : ""}`} onClick={goHealth}>
            <ShieldCheck size={22} strokeWidth={tab === "health" ? 2.25 : 1.75} />
            Health
          </button>
          <button className={`m-tab${tab === "settings" ? " active" : ""}`} onClick={() => setShowSettings(true)}>
            <Settings size={22} strokeWidth={tab === "settings" ? 2.25 : 1.75} />
            Settings
          </button>
        </nav>

        {overlays}
      </div>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%" }}>
      {/* Titlebar */}
      <div className="panel titlebar" style={{
        display: "flex", alignItems: "center", justifyContent: "space-between",
        padding: "0 14px", height: "48px",
        borderLeft: "none", borderRight: "none", borderTop: "none",
        flexShrink: 0,
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          {isMobile && selected && (
            <button className="btn-icon" onClick={() => selectEntry(null)} title="Back">
              <ArrowLeft size={16} strokeWidth={2} />
            </button>
          )}
          <div className="wordmark-logo">
            <svg width="13" height="14" viewBox="0 0 13 14" fill="none">
              <path d="M6.5 1.2L1.5 3.2V7C1.5 9.8 3.7 12.2 6.5 12.8C9.3 12.2 11.5 9.8 11.5 7V3.2L6.5 1.2Z" fill="white" fillOpacity="0.95"/>
              <path d="M4.5 7L6 8.5L9 5.5" style={{ stroke: "var(--accent-dark)" }} strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/>
            </svg>
          </div>
          <span style={{ fontWeight: 700, fontSize: "14px", letterSpacing: "-0.025em", color: "var(--text)" }}>
            Vault
          </span>
          {/* Which vault is open, once there is more than one to mix up */}
          {vaults && vaults.vaults.length > 1 && (
            <VaultPicker
              list={vaults}
              placement="titlebar"
              beforeChange={commitPendingDelete}
              onError={(m) => window.alert(m)}
            />
          )}
        </div>
        <div style={{ display: "flex", gap: "6px", alignItems: "center" }}>
          <button
            className="btn-primary"
            style={{ padding: "6px 12px", fontSize: "13px", display: "flex", alignItems: "center", gap: "5px" }}
            onClick={() => setShowAdd(true)}
          >
            <Plus size={14} strokeWidth={2.5} />
            Add entry
          </button>
          <button
            className="btn-icon"
            onClick={() => guard(() => setShowSecurity((s) => !s))}
            title="Password health"
            style={showSecurity ? { color: "var(--accent)", background: "var(--accent-tint)" } : undefined}
          >
            <ShieldCheck size={15} strokeWidth={2} />
          </button>
          <button
            className="btn-icon"
            onClick={handleLock}
            title="Lock vault"
          >
            <Lock size={15} strokeWidth={2} />
          </button>
          <button
            className="btn-icon"
            onClick={() => setShowSettings(true)}
            title="Settings"
          >
            <Settings size={15} strokeWidth={2} />
          </button>
        </div>
      </div>

      {feedback}
      {/* Body */}
      {showSecurity ? (
        <div style={{ display: "flex", flex: 1, overflow: "hidden" }}>
          <SecurityView entries={entries} onSelect={handleAuditSelect} />
        </div>
      ) : (
      <div style={{ display: "flex", flex: 1, overflow: "hidden" }}>
        {/* Mobile: list and detail are separate screens; desktop: side by side */}
        {(!isMobile || !selected) && (
          <EntryList filtered={filteredEntries} tools={tools} empty={empty}
            entries={entries}
            folders={folders}
            activeFolder={activeFolder}
            onFolderChange={setActiveFolder}
            onFolderAdded={handleFolderAdded}
            onFolderRenamed={handleFolderRenamed}
            onFolderDeleted={handleFolderDeleted}
            selectedId={selected?.id ?? null}
            onSelect={selectEntry}
            search={search}
            onSearchChange={setSearch}
            searchInputRef={searchInputRef}
            fullWidth={isMobile}
          />
        )}
        {(!isMobile || selected) && (
        <div style={{ flex: 1, overflow: "hidden", display: "flex", flexDirection: "column" }}>
          {selected
            ? <EntryDetail onFavorite={toggleFavorite} guard={guard} onDirty={setEditDirty} entry={selected} folders={folders} onUpdated={handleUpdated} onDeleted={handleDeleted} editTrigger={editTrigger} />
            : (
              <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", height: "100%", gap: "10px" }}>
                {entries.length === 0 && !loadFailed ? (
                  <div className="welcome-vault">
                    <KeyRound size={30} />
                    <h2>Save your first login</h2>
                    <p>Add an account or import a CSV file from Settings. Star your most used logins for quick access.</p>
                    <button className="btn-primary" onClick={() => setShowAdd(true)}>Add entry</button>
                    <button className="btn-ghost" onClick={() => setShowSettings(true)}>Open Settings</button>
                  </div>
                ) : <p style={{ color: "var(--muted)" }}>Select an entry or press Ctrl+K for commands.</p>}
              </div>
            )
          }
        </div>
        )}
      </div>
      )}

      {overlays}
    </div>
  );
}
