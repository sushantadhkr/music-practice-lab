import React, { useEffect, useRef, useState } from "react";
import { Check, Ellipsis, Plus, Trash2 } from "lucide-react";

function workspaceShortcut(index) {
  if (index < 9) return String(index + 1);
  if (index === 9) return "0";
  return null;
}

export default function WorkspaceBar({
  workspaces = [],
  activeId,
  onSwitch,
  onAdd,
  onRename,
  onDelete,
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [draftName, setDraftName] = useState("");
  const menuWrapRef = useRef(null);
  const inputRef = useRef(null);

  const activeWorkspace =
    workspaces.find((workspace) => workspace.id === activeId) || workspaces[0];
  const activeName = activeWorkspace?.name || "";

  useEffect(() => {
    if (!menuOpen) return undefined;
    setDraftName(activeName);
    const onPointerDown = (event) => {
      if (menuWrapRef.current?.contains(event.target)) return;
      setMenuOpen(false);
    };
    const onKeyDown = (event) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("keydown", onKeyDown);
    const focusTimer = setTimeout(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    }, 0);
    return () => {
      clearTimeout(focusTimer);
      document.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [menuOpen, activeId, activeName]);

  useEffect(() => {
    setMenuOpen(false);
  }, [activeId]);

  const submitRename = (event) => {
    event.preventDefault();
    const nextName = draftName.trim();
    if (nextName && activeWorkspace) {
      onRename?.(activeWorkspace.id, nextName);
    }
    setMenuOpen(false);
  };

  const handleDelete = () => {
    if (!activeWorkspace || workspaces.length <= 1) return;
    onDelete?.(activeWorkspace.id);
    setMenuOpen(false);
  };

  return (
    <nav className="workspace-bar" aria-label="Workspaces">
      <div className="ws-list" role="tablist" aria-label="Switch workspace">
        {workspaces.map((workspace, index) => {
          const active = workspace.id === activeId;
          const shortcut = workspaceShortcut(index);
          return (
            <button
              key={workspace.id}
              type="button"
              role="tab"
              aria-selected={active}
              className={`ws-tab ${active ? "active" : ""}`}
              onClick={() => onSwitch?.(workspace.id)}
              title={
                shortcut
                  ? `${workspace.name} · press ${shortcut}`
                  : workspace.name
              }
            >
              {shortcut ? <kbd className="ws-key">{shortcut}</kbd> : null}
              <span className="ws-name">{workspace.name}</span>
              <span className="ws-count" aria-hidden="true">
                {workspace.widgets?.length || 0}
              </span>
            </button>
          );
        })}
      </div>

      <span className="ws-sep" aria-hidden="true" />

      <button
        type="button"
        className="ws-icon-btn"
        onClick={onAdd}
        aria-label="Add workspace"
        title="Add workspace"
      >
        <Plus size={16} strokeWidth={2.4} />
      </button>

      <div className="ws-menu-wrap" ref={menuWrapRef}>
        <button
          type="button"
          className={`ws-icon-btn ${menuOpen ? "active" : ""}`}
          onClick={() => setMenuOpen((open) => !open)}
          aria-label="Manage current workspace"
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          title="Rename or delete current workspace"
        >
          <Ellipsis size={16} />
        </button>

        {menuOpen ? (
          <div className="ws-pop" role="menu">
            <form className="ws-rename" onSubmit={submitRename}>
              <label htmlFor="ws-rename-input">Workspace name</label>
              <div className="ws-rename-row">
                <input
                  id="ws-rename-input"
                  ref={inputRef}
                  className="mpl-input"
                  type="text"
                  maxLength={40}
                  value={draftName}
                  onChange={(event) => setDraftName(event.target.value)}
                />
                <button
                  type="submit"
                  className="ws-icon-btn solid"
                  aria-label="Save workspace name"
                  title="Save name"
                  disabled={!draftName.trim()}
                >
                  <Check size={15} />
                </button>
              </div>
            </form>
            <button
              type="button"
              role="menuitem"
              className="ws-delete"
              onClick={handleDelete}
              disabled={workspaces.length <= 1}
              title={
                workspaces.length <= 1
                  ? "At least one workspace is required"
                  : "Delete this workspace"
              }
            >
              <Trash2 size={14} />
              Delete workspace
            </button>
          </div>
        ) : null}
      </div>
    </nav>
  );
}
