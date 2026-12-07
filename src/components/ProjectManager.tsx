import { useState } from 'react';
import { Archive, ArchiveRestore, Check, Pencil, Plus, Trash2, X } from 'lucide-react';
import { createProject, deleteProject, updateProject } from '../shared/storage';
import { formatDurationHuman } from '../shared/timerLogic';
import { PROJECT_COLORS, type PomodoroSession, type Project } from '../shared/types';

interface ProjectManagerProps {
  projects: Project[];
  sessions: PomodoroSession[];
  onChanged: () => void;
  compact?: boolean;
}

export function ProjectManager({
  projects,
  sessions,
  onChanged,
  compact = false,
}: ProjectManagerProps) {
  const [newName, setNewName] = useState('');
  const [newColor, setNewColor] = useState<string>(PROJECT_COLORS[0].hex);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editColor, setEditColor] = useState<string>(PROJECT_COLORS[0].hex);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const statsByProject = new Map<string, { count: number; minutes: number }>();
  for (const s of sessions) {
    const cur = statsByProject.get(s.projectId) ?? { count: 0, minutes: 0 };
    cur.count += 1;
    cur.minutes += s.durationMinutes;
    statsByProject.set(s.projectId, cur);
  }

  const activeProjects = projects.filter((p) => !p.archived);
  const archivedProjects = projects.filter((p) => p.archived);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const trimmed = newName.trim();
    if (!trimmed) {
      setError('Enter a project name.');
      return;
    }
    try {
      await createProject(trimmed, newColor);
      setNewName('');
      const nextColorIdx =
        (PROJECT_COLORS.findIndex((c) => c.hex === newColor) + 1) % PROJECT_COLORS.length;
      setNewColor(PROJECT_COLORS[nextColorIdx].hex);
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create project.');
    }
  };

  const startEdit = (p: Project) => {
    setEditingId(p.id);
    setEditName(p.name);
    setEditColor(p.color);
    setConfirmDeleteId(null);
  };

  const handleSaveEdit = async (projectId: string) => {
    const trimmed = editName.trim();
    if (!trimmed) return;
    await updateProject(projectId, { name: trimmed, color: editColor });
    setEditingId(null);
    onChanged();
  };

  const handleToggleArchive = async (p: Project) => {
    await updateProject(p.id, { archived: !p.archived });
    onChanged();
  };

  const handleDelete = async (projectId: string) => {
    await deleteProject(projectId);
    setConfirmDeleteId(null);
    onChanged();
  };

  const renderProjectRow = (p: Project) => {
    const stats = statsByProject.get(p.id);
    const isEditing = editingId === p.id;
    const isConfirmingDelete = confirmDeleteId === p.id;

    if (isEditing) {
      return (
        <div key={p.id} className="project-item" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
          <div style={{ display: 'flex', gap: 8 }}>
            <input
              className="input"
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              maxLength={60}
              autoFocus
              onKeyDown={(e) => {
                if (e.key === 'Enter') void handleSaveEdit(p.id);
                if (e.key === 'Escape') setEditingId(null);
              }}
            />
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => void handleSaveEdit(p.id)}
              aria-label="Save project"
            >
              <Check size={14} />
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setEditingId(null)}
              aria-label="Cancel edit"
            >
              <X size={14} />
            </button>
          </div>
          <div className="swatch-grid">
            {PROJECT_COLORS.map((c) => (
              <button
                key={c.hex}
                type="button"
                className={`swatch-btn ${editColor === c.hex ? 'selected' : ''}`}
                style={{ background: c.hex }}
                title={c.name}
                aria-label={c.name}
                onClick={() => setEditColor(c.hex)}
              />
            ))}
          </div>
        </div>
      );
    }

    return (
      <div key={p.id} className="project-item">
        <div className="project-item-left">
          <span className="color-dot" style={{ background: p.color, width: 11, height: 11 }} />
          <div style={{ minWidth: 0 }}>
            <div
              style={{
                fontWeight: 600,
                fontSize: 13.5,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {p.name}
            </div>
            {!compact && (
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                {stats
                  ? `${stats.count} ${stats.count === 1 ? 'pomodoro' : 'pomodoros'} · ${formatDurationHuman(stats.minutes)}`
                  : 'No completed sessions yet'}
              </div>
            )}
          </div>
        </div>

        <div className="project-item-actions">
          {isConfirmingDelete ? (
            <>
              <button
                type="button"
                className="btn btn-danger btn-sm"
                onClick={() => void handleDelete(p.id)}
              >
                Delete
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setConfirmDeleteId(null)}
              >
                Cancel
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className="btn btn-ghost btn-icon"
                title="Rename or recolor"
                aria-label={`Edit ${p.name}`}
                onClick={() => startEdit(p)}
              >
                <Pencil size={14} />
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-icon"
                title={p.archived ? 'Restore project' : 'Archive project'}
                aria-label={p.archived ? `Restore ${p.name}` : `Archive ${p.name}`}
                onClick={() => void handleToggleArchive(p)}
              >
                {p.archived ? <ArchiveRestore size={14} /> : <Archive size={14} />}
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-icon"
                title="Delete project"
                aria-label={`Delete ${p.name}`}
                onClick={() => setConfirmDeleteId(p.id)}
              >
                <Trash2 size={14} />
              </button>
            </>
          )}
        </div>
      </div>
    );
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <form
        onSubmit={(e) => void handleCreate(e)}
        className="card card-pad"
        style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
      >
        <div style={{ display: 'flex', gap: 8 }}>
          <input
            className="input"
            placeholder="New project name (e.g., AI, Reading, Backend)..."
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            maxLength={60}
          />
          <button type="submit" className="btn btn-primary" style={{ flexShrink: 0 }}>
            <Plus size={15} />
            Add
          </button>
        </div>

        <div className="swatch-grid">
          {PROJECT_COLORS.map((c) => (
            <button
              key={c.hex}
              type="button"
              className={`swatch-btn ${newColor === c.hex ? 'selected' : ''}`}
              style={{ background: c.hex }}
              title={c.name}
              aria-label={`Select color ${c.name}`}
              onClick={() => setNewColor(c.hex)}
            />
          ))}
        </div>

        {error && <div className="alert alert-error">{error}</div>}
      </form>

      <div>
        <div
          style={{
            fontSize: 12,
            fontWeight: 600,
            color: 'var(--text-muted)',
            textTransform: 'uppercase',
            letterSpacing: '0.04em',
            marginBottom: 8,
          }}
        >
          Active Projects ({activeProjects.length})
        </div>
        {activeProjects.length === 0 ? (
          <div className="card card-pad" style={{ color: 'var(--text-muted)', fontSize: 13 }}>
            No active projects. Add one above to tag your focus sessions.
          </div>
        ) : (
          <div className="project-list">{activeProjects.map(renderProjectRow)}</div>
        )}
      </div>

      {archivedProjects.length > 0 && (
        <div>
          <div
            style={{
              fontSize: 12,
              fontWeight: 600,
              color: 'var(--text-muted)',
              textTransform: 'uppercase',
              letterSpacing: '0.04em',
              marginBottom: 8,
            }}
          >
            Archived ({archivedProjects.length})
          </div>
          <div className="project-list">{archivedProjects.map(renderProjectRow)}</div>
        </div>
      )}
    </div>
  );
}
