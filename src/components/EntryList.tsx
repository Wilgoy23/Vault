import { useRef, useState, RefObject } from "react";
import { Folder, FolderOpen, Plus, ChevronRight, Trash2, KeyRound } from "lucide-react";
import { Entry, Folder as FolderType } from "../types";

const AV_CLASSES = [
  "av-blue", "av-purple", "av-green", "av-red", "av-orange",
  "av-cyan", "av-pink", "av-yellow", "av-teal", "av-indigo",
];

function avatarClass(name: string): string {
  const code = (name.charCodeAt(0) || 0) + (name.charCodeAt(1) || 0);
  return AV_CLASSES[code % AV_CLASSES.length];
}

interface Props {
  filtered: Entry[];
  tools: React.ReactNode;
  empty: string;
  entries: Entry[];
  folders: FolderType[];
  activeFolder: string | null;
  onFolderChange: (id: string | null) => void;
  onFolderAdded: (name: string) => Promise<FolderType>;
  onFolderRenamed: (id: string, name: string) => Promise<void>;
  onFolderDeleted: (id: string) => void;
  selectedId: string | null;
  onSelect: (entry: Entry) => void;
  search: string;
  onSearchChange: (v: string) => void;
  searchInputRef?: RefObject<HTMLInputElement | null>;
  /** Mobile: the list is the whole screen instead of a 240px sidebar. */
  fullWidth?: boolean;
  /** Mobile: the empty state offers to add the first entry. */
  onAdd?: () => void;
}

export default function EntryList({
  entries, filtered, tools, empty, folders, activeFolder, onFolderChange,
  onFolderAdded, onFolderRenamed, onFolderDeleted,
  selectedId, onSelect, search, onSearchChange, searchInputRef, fullWidth, onAdd,
}: Props) {
  const [newFolderMode, setNewFolderMode] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [hoveredTab, setHoveredTab] = useState<string | null>(null);
  const newInputRef = useRef<HTMLInputElement>(null);
  const renameInputRef = useRef<HTMLInputElement>(null);


  const startNewFolder = () => {
    setNewFolderMode(true);
    setNewFolderName("");
    setTimeout(() => newInputRef.current?.focus(), 0);
  };

  const commitNewFolder = async () => {
    const name = newFolderName.trim();
    if (name) {
      const folder = await onFolderAdded(name);
      onFolderChange(folder.id);
    }
    setNewFolderMode(false);
    setNewFolderName("");
  };

  const startRename = (folder: FolderType, e: React.MouseEvent) => {
    e.stopPropagation();
    setRenamingId(folder.id);
    setRenameValue(folder.name);
    setTimeout(() => renameInputRef.current?.focus(), 0);
  };

  const commitRename = async () => {
    if (!renamingId) return;
    const name = renameValue.trim();
    if (name) await onFolderRenamed(renamingId, name);
    setRenamingId(null);
  };

  // No confirm dialog — the parent shows an Undo toast instead
  const handleDeleteFolder = (folder: FolderType, e: React.MouseEvent) => {
    e.stopPropagation();
    onFolderDeleted(folder.id);
  };

  if (fullWidth) {
    return (
      <MobileList tools={tools} empty={empty}
        entries={entries} filtered={filtered} folders={folders}
        activeFolder={activeFolder} onFolderChange={onFolderChange}
        onFolderAdded={onFolderAdded} onFolderRenamed={onFolderRenamed} onFolderDeleted={onFolderDeleted}
        onSelect={onSelect} search={search} onSearchChange={onSearchChange}
        searchInputRef={searchInputRef} onAdd={onAdd}
      />
    );
  }

  return (
    <div className="sidebar" style={{
      width: fullWidth ? "100%" : "240px",
      flex: fullWidth ? 1 : undefined,
      flexShrink: 0,
      display: "flex", flexDirection: "column", height: "100%",
      borderRight: fullWidth ? "none" : "1px solid var(--border-dim)",
    }}>
      {tools}
      {/* Folder tabs */}
      <div style={{
        display: "flex", alignItems: "flex-end",
        padding: "10px 10px 0", gap: "0",
        flexShrink: 0,
      }}>
        <TabBtn
          label="All"
          active={activeFolder === null}
          onClick={() => onFolderChange(null)}
        />
        {folders.map((folder) => {
          const isActive = activeFolder === folder.id;
          return (
            <div
              key={folder.id}
              onClick={() => onFolderChange(folder.id)}
              onDoubleClick={(e) => startRename(folder, e)}
              onMouseEnter={() => setHoveredTab(folder.id)}
              onMouseLeave={() => setHoveredTab(null)}
              style={{
                display: "flex", alignItems: "center", gap: "4px",
                fontSize: "11.5px", fontWeight: 500,
                color: isActive ? "var(--accent)" : "var(--muted-dim)",
                padding: "5px 9px 7px",
                cursor: "pointer",
                borderBottom: isActive ? "2px solid var(--accent)" : "2px solid transparent",
                borderRadius: "max(0px, calc(var(--r-sm) - 1px)) max(0px, calc(var(--r-sm) - 1px)) 0 0",
                background: isActive ? "var(--selected)" : "transparent",
                letterSpacing: "0.01em",
                whiteSpace: "nowrap",
                transition: "color 0.12s, border-color 0.12s, background 0.12s",
                userSelect: "none",
              }}
            >
              {renamingId === folder.id ? (
                <input
                  ref={renameInputRef}
                  value={renameValue}
                  onChange={(e) => setRenameValue(e.target.value)}
                  onBlur={commitRename}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") commitRename();
                    if (e.key === "Escape") setRenamingId(null);
                    e.stopPropagation();
                  }}
                  onClick={(e) => e.stopPropagation()}
                  style={{ width: "72px", fontSize: "11.5px", padding: "1px 4px", background: "var(--surface-hi)", border: "1px solid var(--accent)", borderRadius: "max(0px, calc(var(--r-sm) - 3px))", boxShadow: "none", color: "inherit" }}
                />
              ) : (
                <>
                  {isActive
                    ? <FolderOpen size={10} strokeWidth={2} style={{ flexShrink: 0 }} />
                    : <Folder size={10} strokeWidth={2} style={{ flexShrink: 0 }} />
                  }
                  <span style={{ maxWidth: "64px", overflow: "hidden", textOverflow: "ellipsis" }}>
                    {folder.name}
                  </span>
                  {(hoveredTab === folder.id || isActive) && (
                    <span
                      onClick={(e) => handleDeleteFolder(folder, e)}
                      style={{ fontSize: "11px", lineHeight: 1, opacity: 0.5, padding: "1px 2px", cursor: "pointer" }}
                      title="Delete folder"
                    >×</span>
                  )}
                </>
              )}
            </div>
          );
        })}

        {newFolderMode && (
          <div style={{ display: "flex", alignItems: "center", padding: "4px 8px 6px", background: "var(--surface)", border: "1px solid var(--border-dim)", borderBottom: "none", borderRadius: "max(0px, calc(var(--r-sm) - 1px)) max(0px, calc(var(--r-sm) - 1px)) 0 0" }}>
            <input
              ref={newInputRef}
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              onBlur={commitNewFolder}
              onKeyDown={(e) => {
                if (e.key === "Enter") commitNewFolder();
                if (e.key === "Escape") setNewFolderMode(false);
              }}
              placeholder="Name…"
              style={{ width: "72px", fontSize: "11.5px", padding: "1px 4px", background: "transparent", border: "1px solid var(--accent)", borderRadius: "max(0px, calc(var(--r-sm) - 3px))", boxShadow: "none", color: "var(--text)" }}
            />
          </div>
        )}

        {!newFolderMode && (
          <div
            onClick={startNewFolder}
            title="New folder"
            style={{
              display: "flex", alignItems: "center", justifyContent: "center",
              padding: "4px 7px 7px",
              color: "var(--muted-dim)", cursor: "pointer",
              borderBottom: "2px solid transparent",
              borderRadius: "5px 5px 0 0",
              transition: "color 0.12s",
              userSelect: "none",
            }}
          >
            <Plus size={11} strokeWidth={2.5} />
          </div>
        )}
      </div>

      {/* Tab rule */}
      <div style={{ height: "1px", margin: "0 10px", background: "var(--border-dim)", flexShrink: 0 }} />

      {/* Search */}
      <div style={{ padding: "9px 10px 5px", flexShrink: 0 }}>
        <div className="search-box">
          <svg className="search-icon" width="13" height="13" viewBox="0 0 13 13" fill="none">
            <circle cx="5.5" cy="5.5" r="3.75" stroke="currentColor" strokeWidth="1.3"/>
            <path d="M8.75 8.75L11.25 11.25" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/>
          </svg>
          <input
            ref={searchInputRef}
            placeholder="Search entries…"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
          />
        </div>
      </div>

      {/* Entry list */}
      <div style={{ overflowY: "auto", flex: 1, padding: "4px 7px 8px", minHeight: 0 }}>
        {filtered.length === 0 && (
          <p style={{ padding: "16px 8px", color: "var(--muted-dim)", fontSize: "12.5px" }}>
            {empty}
          </p>
        )}
        {filtered.map((entry) => {
          const isSelected = selectedId === entry.id;
          const avClass = avatarClass(entry.name);
          return (
            <div
              key={entry.id}
              onClick={() => onSelect(entry)}
              className={isSelected ? "entry-row selected" : "entry-row"}
              style={{
                display: "flex", alignItems: "center", gap: "10px",
                padding: "7px 8px 7px 9px",
                borderRadius: "var(--r-md)",
                borderLeft: isSelected ? "2px solid var(--accent)" : "2px solid transparent",
                background: isSelected ? "var(--accent-tint)" : "transparent",
                cursor: "pointer",
                transition: "background 0.11s, border-color 0.11s",
                marginBottom: "1px",
                userSelect: "none",
              }}
              onMouseEnter={(e) => { if (!isSelected) (e.currentTarget as HTMLElement).style.background = "var(--hover)"; }}
              onMouseLeave={(e) => { if (!isSelected) (e.currentTarget as HTMLElement).style.background = "transparent"; }}
            >
              <div className={`avatar ${avClass}`}>
                {entry.name.charAt(0).toUpperCase()}
              </div>
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{
                  fontWeight: 500, fontSize: "13px",
                  color: isSelected ? "var(--fg-mid)" : "var(--list-fg)",
                  letterSpacing: "-0.008em",
                  whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis",
                  lineHeight: 1.2,
                }}>
                  {entry.favorite && <span aria-label="Favorite" style={{ color: "var(--accent)" }}>&#9733; </span>}{entry.name}
                </div>
                <div style={{
                  color: "var(--muted-dim)", fontSize: "11px",
                  whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis",
                  marginTop: "2px", lineHeight: 1.2,
                }}>
                  {/(?:^|\s)site:/i.test(search) && !entry.url?.trim() && !entry.category && "Name only · "}
                  {entry.category || entry.email || entry.username}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function TabBtn({ label, active, onClick }: { label: string; active: boolean; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      style={{
        background: active ? "var(--selected)" : "transparent",
        border: "none",
        borderBottom: active ? "2px solid var(--accent)" : "2px solid transparent",
        borderRadius: "max(0px, calc(var(--r-sm) - 1px)) max(0px, calc(var(--r-sm) - 1px)) 0 0",
        boxShadow: "none",
        color: active ? "var(--accent)" : "var(--muted-dim)",
        cursor: "pointer",
        fontSize: "11.5px",
        fontWeight: 500,
        letterSpacing: "0.01em",
        padding: "5px 9px 7px",
        transition: "color 0.12s, border-color 0.12s, background 0.12s",
        whiteSpace: "nowrap",
        userSelect: "none",
      }}
    >
      {label}
    </button>
  );
}

// ── Phone list ────────────────────────────────────────────────────────────────
// Touch-sized rows, folder chips that scroll sideways, and a long-press on a
// chip to rename or delete it (there is no hover or double-click on a phone).

const LONG_PRESS_MS = 500;

function MobileList({
  entries, filtered, tools, empty, folders, activeFolder, onFolderChange,
  onFolderAdded, onFolderRenamed, onFolderDeleted,
  onSelect, search, onSearchChange, searchInputRef, onAdd,
}: {
  tools: React.ReactNode;
  empty: string;
  entries: Entry[];
  filtered: Entry[];
  folders: FolderType[];
  activeFolder: string | null;
  onFolderChange: (id: string | null) => void;
  onFolderAdded: (name: string) => Promise<FolderType>;
  onFolderRenamed: (id: string, name: string) => Promise<void>;
  onFolderDeleted: (id: string) => void;
  onSelect: (entry: Entry) => void;
  search: string;
  onSearchChange: (v: string) => void;
  searchInputRef?: RefObject<HTMLInputElement | null>;
  onAdd?: () => void;
}) {
  const [editing, setEditing] = useState<string | null>(null); // folder id, or "new"
  const [name, setName] = useState("");
  const pressTimer = useRef<number | null>(null);
  const longPressed = useRef(false);

  const startEdit = (id: string, initial: string) => {
    setEditing(id);
    setName(initial);
  };

  const commit = async () => {
    const value = name.trim();
    const target = editing;
    setEditing(null);
    if (!value || !target) return;
    if (target === "new") {
      const folder = await onFolderAdded(value);
      onFolderChange(folder.id);
    } else {
      const current = folders.find((f) => f.id === target);
      if (current && current.name !== value) await onFolderRenamed(target, value);
    }
  };

  const pressStart = (folder: FolderType) => {
    longPressed.current = false;
    pressTimer.current = window.setTimeout(() => {
      longPressed.current = true;
      startEdit(folder.id, folder.name);
    }, LONG_PRESS_MS);
  };
  const pressEnd = () => {
    if (pressTimer.current !== null) clearTimeout(pressTimer.current);
    pressTimer.current = null;
  };

  const editingFolder = editing && editing !== "new" ? folders.find((f) => f.id === editing) : null;

  return (
    <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}>
      {tools}
      {/* Search */}
      <div style={{ padding: "2px 16px 10px", flexShrink: 0 }}>
        <div className="search-box m-search">
          <svg className="search-icon" width="16" height="16" viewBox="0 0 13 13" fill="none">
            <circle cx="5.5" cy="5.5" r="3.75" stroke="currentColor" strokeWidth="1.3"/>
            <path d="M8.75 8.75L11.25 11.25" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/>
          </svg>
          <input
            ref={searchInputRef}
            type="search"
            enterKeyHint="search"
            placeholder="Search"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
          />
        </div>
      </div>

      {/* Folder chips, or the rename/new-folder editor in their place */}
      {editing ? (
        <div style={{ display: "flex", alignItems: "center", gap: "8px", padding: "0 16px 12px", flexShrink: 0 }}>
          <input
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") commit(); }}
            enterKeyHint="done"
            placeholder="Folder name"
            style={{ flex: 1, height: "40px" }}
          />
          {editingFolder && (
            <button
              className="m-chip-action danger"
              onClick={() => { setEditing(null); onFolderDeleted(editingFolder.id); }}
              aria-label={`Delete folder ${editingFolder.name}`}
            >
              <Trash2 size={18} strokeWidth={2} />
            </button>
          )}
          <button className="btn-primary" onClick={commit} style={{ height: "40px", padding: "0 16px" }}>
            Done
          </button>
        </div>
      ) : (
        <div className="m-chips">
          <button className={`m-chip${activeFolder === null ? " active" : ""}`} onClick={() => onFolderChange(null)}>
            All
          </button>
          {folders.map((folder) => (
            <button
              key={folder.id}
              className={`m-chip${activeFolder === folder.id ? " active" : ""}`}
              onPointerDown={() => pressStart(folder)}
              onPointerUp={pressEnd}
              onPointerLeave={pressEnd}
              onPointerCancel={pressEnd}
              onContextMenu={(e) => e.preventDefault()}
              onClick={() => { if (!longPressed.current) onFolderChange(folder.id); }}
            >
              {folder.name}
            </button>
          ))}
          <button className="m-chip m-chip-add" onClick={() => startEdit("new", "")} aria-label="New folder">
            <Plus size={16} strokeWidth={2.25} />
          </button>
        </div>
      )}

      {/* Entries */}
      <div className="m-list">
        {entries.length === 0 ? (
          <div className="m-empty">
            <div className="m-empty-icon"><KeyRound size={28} strokeWidth={1.75} /></div>
            <div style={{ fontSize: "17px", fontWeight: 600, color: "var(--text)" }}>No passwords yet</div>
            <div style={{ fontSize: "14px", color: "var(--muted)" }}>Add a login, then tap its star to keep it in Favorites.</div>
            {onAdd && (
              <button className="btn-primary" onClick={onAdd} style={{ marginTop: "8px", height: "44px", padding: "0 22px" }}>
                Add password
              </button>
            )}
          </div>
        ) : filtered.length === 0 ? (
          <div className="m-empty">
            <div style={{ fontSize: "15px", color: "var(--muted)" }}>
              {empty}
            </div>
          </div>
        ) : (
          filtered.map((entry) => (
            <button key={entry.id} className="m-row" onClick={() => onSelect(entry)}>
              <div className={`avatar m-avatar ${avatarClass(entry.name)}`}>
                {entry.name.charAt(0).toUpperCase()}
              </div>
              <div className="m-row-text">
                <div className="m-row-title">{entry.favorite && <span aria-label="Favorite" style={{ color: "var(--accent)" }}>&#9733; </span>}{entry.name}</div>
                {(entry.category || entry.email || entry.username) && (
                  <div className="m-row-sub">
                    {/(?:^|\s)site:/i.test(search) && !entry.url?.trim() && !entry.category && "Name only · "}
                    {entry.category || entry.email || entry.username}</div>
                )}
              </div>
              <ChevronRight size={18} strokeWidth={2} className="m-row-chevron" />
            </button>
          ))
        )}
      </div>
    </div>
  );
}
