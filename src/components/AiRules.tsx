import { useEffect, useState } from "react";
import { useStore } from "../store";
import { service, type Guidance, type GuidanceChange, type GuidanceNote, type GuidanceScope } from "../lib/service";

interface Level {
  scope: GuidanceScope;
  targetId: string;
  targetName: string;
}

const keyOf = (l: Level) => `${l.scope}:${l.targetId}`;
const when = (at: number) => new Date(at * 1000).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

/**
 * What Pixname tells the AI, in one place: guidance for every file, then notes for a studio's
 * projects or one project. Anyone can edit; every change is kept and can be brought back.
 */
export function AiRules() {
  const settings = useStore((s) => s.settings);
  const studios = useStore((s) => s.studios);
  const projects = useStore((s) => (s.projects.status === "ready" ? s.projects.data : []));
  const [guidance, setGuidance] = useState<Guidance | null>(null);
  const [error, setError] = useState<string>();
  /** Levels picked from "Add notes for…" that haven't been saved yet. */
  const [adding, setAdding] = useState<Level[]>([]);

  const load = () =>
    service
      .guidance(settings)
      .then((g) => {
        setGuidance(g);
        setAdding((a) => a.filter((l) => !g.notes.some((n) => keyOf(n) === keyOf(l))));
      })
      .catch((e) => setError(String(e)));
  useEffect(() => {
    load();
  }, []);

  if (error) return <div className="msg err">Couldn't load the AI instructions: {error}</div>;
  if (!guidance) return <div className="muted">Loading the AI instructions…</div>;

  const global = guidance.notes.find((n) => n.scope === "global");
  const scoped: (Level & { note?: GuidanceNote })[] = [
    ...guidance.notes.filter((n) => n.scope !== "global").map((n) => ({ ...n, note: n })),
    ...adding,
  ];
  const taken = new Set(scoped.map(keyOf));
  const studioOptions = Object.entries(studios)
    .filter(([id]) => !taken.has(`studio:${id}`))
    .sort((a, b) => a[1].localeCompare(b[1]));
  const projectOptions = projects.filter((p) => !p.archived && !taken.has(`project:${p._id}`)).sort((a, b) => a.name.localeCompare(b.name));

  const add = (value: string) => {
    const [scope, id] = value.split(":") as ["studio" | "project", string];
    const targetName = scope === "studio" ? studios[id] : projects.find((p) => p._id === id)?.name;
    if (targetName) setAdding((a) => [...a, { scope, targetId: id, targetName }]);
  };

  return (
    <div className="guidance">
      <h3>AI instructions</h3>
      <p className="muted">
        What Pixname tells the AI about files the rules and the team's earlier renames can't place. Anyone can edit them, and every
        change is kept, so an earlier version can always be brought back. Studio and project notes are added only for files that look
        like they belong there.
      </p>

      <details className="guidance-builtin">
        <summary>Built in, always included</summary>
        <div className="muted">First:</div>
        <pre>{guidance.builtIn.role}</pre>
        <div className="muted">Then the instructions below, and last, how the AI must answer:</div>
        <pre>{guidance.builtIn.answer}</pre>
      </details>

      <NoteEditor
        level={{ scope: "global", targetId: "", targetName: "" }}
        label="Every file"
        note={global}
        fallback={guidance.builtIn.defaultGuidance}
        onSaved={load}
      />

      <h3>Studios and projects</h3>
      {!scoped.length && <div className="empty-note muted">No notes yet. Add some for a studio's projects or a single project.</div>}
      {scoped.map((level) => (
        <NoteEditor
          key={keyOf(level)}
          level={level}
          label={level.scope === "studio" ? `All ${level.targetName} projects` : level.targetName}
          note={level.note}
          onSaved={load}
          onDiscard={level.note ? undefined : () => setAdding((a) => a.filter((l) => keyOf(l) !== keyOf(level)))}
        />
      ))}
      <select className="field guidance-add" value="" onChange={(e) => e.target.value && add(e.target.value)}>
        <option value="">Add notes for…</option>
        <optgroup label="Studios (all their projects)">
          {studioOptions.map(([id, name]) => (
            <option key={id} value={`studio:${id}`}>{name}</option>
          ))}
        </optgroup>
        <optgroup label="Projects">
          {projectOptions.map((p) => (
            <option key={p._id} value={`project:${p._id}`}>{p.name}</option>
          ))}
        </optgroup>
      </select>
    </div>
  );
}

function NoteEditor({
  level,
  label,
  note,
  fallback = "",
  onSaved,
  onDiscard,
}: {
  level: Level;
  label: string;
  note?: GuidanceNote;
  /** What applies with no saved note: the default guidance for every file. */
  fallback?: string;
  onSaved: () => Promise<unknown>;
  /** For a level added but not saved yet. */
  onDiscard?: () => void;
}) {
  const settings = useStore((s) => s.settings);
  const current = note?.text ?? fallback;
  const [text, setText] = useState(current);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [history, setHistory] = useState<GuidanceChange[] | null>(null);
  const [showHistory, setShowHistory] = useState(false);

  // Someone (maybe this person) saved: show what's stored now.
  useEffect(() => setText(current), [note?.at, current]);

  const dirty = text.trim() !== current.trim();
  const loadHistory = () =>
    service
      .guidanceHistory(settings, level.scope, level.targetId)
      .then(setHistory)
      .catch((e) => setError(String(e)));

  const save = async (value: string) => {
    setBusy(true);
    setError(undefined);
    try {
      await service.setGuidance(settings, { ...level, text: value });
      await onSaved();
      if (showHistory) await loadHistory();
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  };

  const rows = Math.min(28, Math.max(4, text.split("\n").length + 1));
  return (
    <div className="guidance-note">
      <div className="guidance-head">
        <b>{label}</b>
        <span className="muted">
          {note ? `Edited by ${note.updatedBy}, ${when(note.at)}` : level.scope === "global" ? "The default" : "Not saved yet"}
        </span>
      </div>
      <textarea
        className="field guidance-text"
        rows={rows}
        value={text}
        spellCheck={false}
        placeholder={level.scope === "studio" ? "e.g. Names start with an ID like FFWW26_5074. PT means Portrait." : "Notes for the AI"}
        onChange={(e) => setText(e.target.value)}
      />
      {error && <div className="msg err">{error}</div>}
      <div className="guidance-actions">
        <button className="btn small primary" disabled={busy || !dirty || (!text.trim() && level.scope !== "global")} onClick={() => save(text)}>
          {busy ? "Saving…" : "Save"}
        </button>
        {dirty && (
          <button className="btn small" disabled={busy} onClick={() => setText(current)}>
            Undo changes
          </button>
        )}
        {note && level.scope === "global" && (
          <button className="btn small" disabled={busy} onClick={() => save("")} title="Go back to the built-in default (kept in history)">
            Reset to default
          </button>
        )}
        {note && level.scope !== "global" && (
          <button className="btn small" disabled={busy} onClick={() => save("")} title="Remove these notes (kept in history)">
            Remove
          </button>
        )}
        {onDiscard && (
          <button className="btn small" onClick={onDiscard}>
            Cancel
          </button>
        )}
        <span className="spacer" />
        {(note || level.scope === "global") && (
          <button
            className="btn small ghost"
            onClick={() => {
              setShowHistory((v) => !v);
              if (!showHistory) loadHistory();
            }}
          >
            {showHistory ? "Hide history" : "History"}
          </button>
        )}
      </div>
      {showHistory && (
        <div className="guidance-history">
          {history === null ? (
            <div className="muted">Loading…</div>
          ) : !history.length ? (
            <div className="muted">No changes yet.</div>
          ) : (
            history.map((c) => (
              <div key={c.id} className="guidance-change">
                <span className="muted">
                  {c.updatedBy}, {when(c.at)}
                </span>
                <span className="mono preview">{c.text ? c.text.split("\n")[0] : level.scope === "global" ? "(reset to the default)" : "(removed)"}</span>
                <button
                  className="btn small ghost"
                  title="Put this version in the editor; Save to use it"
                  onClick={() => setText(c.text || (level.scope === "global" ? fallback : ""))}
                >
                  Use this
                </button>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
