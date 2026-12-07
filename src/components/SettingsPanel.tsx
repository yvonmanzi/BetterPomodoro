import { useEffect, useRef, useState } from 'react';
import { Download, RotateCcw, Save, Upload } from 'lucide-react';
import {
  createExportPayload,
  mergeImportedData,
  parseImportPayload,
} from '../shared/analytics';
import {
  replaceAllData,
  sendBackgroundMessage,
} from '../shared/storage';
import { sanitizeSettings } from '../shared/timerLogic';
import {
  DEFAULT_SETTINGS,
  type PomodoroSession,
  type Project,
  type TimerSettings,
} from '../shared/types';

interface SettingsPanelProps {
  settings: TimerSettings;
  projects: Project[];
  sessions: PomodoroSession[];
  onChanged: () => void;
  showDataTransfer?: boolean;
}

export function SettingsPanel({
  settings,
  projects,
  sessions,
  onChanged,
  showDataTransfer = true,
}: SettingsPanelProps) {
  const [draft, setDraft] = useState<TimerSettings>(settings);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [importMode, setImportMode] = useState<'merge' | 'replace'>('merge');
  const [transferNotice, setTransferNotice] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setDraft(settings);
  }, [settings]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = sanitizeSettings(draft);
    setDraft(cleaned);
    await sendBackgroundMessage({ type: 'SETTINGS_UPDATE', settings: cleaned });
    onChanged();
    setSavedNotice('Timer settings saved.');
    window.setTimeout(() => setSavedNotice(null), 2500);
  };

  const handleResetDefaults = async () => {
    setDraft({ ...DEFAULT_SETTINGS });
    await sendBackgroundMessage({ type: 'SETTINGS_UPDATE', settings: { ...DEFAULT_SETTINGS } });
    onChanged();
    setSavedNotice('Restored default durations (25 / 5 / 15 min).');
    window.setTimeout(() => setSavedNotice(null), 2500);
  };

  const handleExport = () => {
    const payload = createExportPayload({ projects, sessions, settings });
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const stamp = new Date().toISOString().slice(0, 10);
    const a = document.createElement('a');
    a.href = url;
    a.download = `betterpomo-backup-${stamp}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setTransferNotice({
      type: 'success',
      text: `Exported ${projects.length} projects and ${sessions.length} sessions.`,
    });
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const text = await file.text();
    const parsed = parseImportPayload(text);
    if (!parsed.ok) {
      setTransferNotice({ type: 'error', text: parsed.error });
      return;
    }

    const merged = mergeImportedData(
      { projects, sessions, settings },
      parsed.payload,
      importMode,
    );
    await replaceAllData(merged);
    await sendBackgroundMessage({ type: 'TIMER_SYNC' });
    onChanged();
    setTransferNotice({
      type: 'success',
      text:
        importMode === 'replace'
          ? `Replaced local data with ${merged.projects.length} projects and ${merged.sessions.length} sessions.`
          : `Merged backup. You now have ${merged.projects.length} projects and ${merged.sessions.length} sessions.`,
    });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <form onSubmit={(e) => void handleSave(e)} className="card card-pad-lg">
        <div className="section-header">
          <div>
            <h3 className="section-title">Timer Durations</h3>
            <p className="section-subtitle">
              Changes apply immediately when the timer is idle (active sessions keep running uninterrupted).
            </p>
          </div>
        </div>

        <div className="settings-grid">
          <label className="field">
            <span className="field-label">Focus Duration (minutes)</span>
            <input
              type="number"
              className="input"
              min={1}
              max={180}
              value={draft.focusMinutes}
              onChange={(e) =>
                setDraft({ ...draft, focusMinutes: Number(e.target.value) })
              }
            />
          </label>

          <label className="field">
            <span className="field-label">Short Break (minutes)</span>
            <input
              type="number"
              className="input"
              min={1}
              max={60}
              value={draft.shortBreakMinutes}
              onChange={(e) =>
                setDraft({ ...draft, shortBreakMinutes: Number(e.target.value) })
              }
            />
          </label>

          <label className="field">
            <span className="field-label">Long Break (minutes)</span>
            <input
              type="number"
              className="input"
              min={1}
              max={90}
              value={draft.longBreakMinutes}
              onChange={(e) =>
                setDraft({ ...draft, longBreakMinutes: Number(e.target.value) })
              }
            />
          </label>

          <label className="field">
            <span className="field-label">Long Break Interval (sessions)</span>
            <input
              type="number"
              className="input"
              min={2}
              max={12}
              value={draft.longBreakInterval}
              onChange={(e) =>
                setDraft({ ...draft, longBreakInterval: Number(e.target.value) })
              }
            />
            <span className="field-hint">
              Take a long break after every {draft.longBreakInterval} completed focus sessions.
            </span>
          </label>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 16 }}>
          <button type="submit" className="btn btn-primary">
            <Save size={14} />
            Save Settings
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => void handleResetDefaults()}
          >
            <RotateCcw size={14} />
            Defaults
          </button>
        </div>

        {savedNotice && (
          <div className="alert alert-success" style={{ marginTop: 12 }}>
            {savedNotice}
          </div>
        )}
      </form>

      {showDataTransfer && (
        <div className="card card-pad-lg">
          <div className="section-header">
            <div>
              <h3 className="section-title">Backup &amp; Restore (JSON)</h3>
              <p className="section-subtitle">
                All data is stored locally in Chrome on this device. Export regularly or transfer between browsers.
              </p>
            </div>
          </div>

          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
            }}
          >
            <button type="button" className="btn" onClick={handleExport}>
              <Download size={14} />
              Export JSON Backup
            </button>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <div className="segmented" aria-label="Import mode">
                <button
                  type="button"
                  className={`segmented-item ${importMode === 'merge' ? 'active' : ''}`}
                  onClick={() => setImportMode('merge')}
                >
                  Merge
                </button>
                <button
                  type="button"
                  className={`segmented-item ${importMode === 'replace' ? 'active' : ''}`}
                  onClick={() => setImportMode('replace')}
                >
                  Replace
                </button>
              </div>

              <button
                type="button"
                className="btn"
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload size={14} />
                Import JSON
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/json,.json"
                style={{ display: 'none' }}
                onChange={(e) => void handleImportFile(e)}
              />
            </div>
          </div>

          {transferNotice && (
            <div
              className={`alert ${
                transferNotice.type === 'success' ? 'alert-success' : 'alert-error'
              }`}
              style={{ marginTop: 12 }}
            >
              <span>{transferNotice.text}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
