import { useId, useState } from "react";
import { useStore } from "../store";
import { service, type VocabularyChange } from "../lib/service";
import { studioIdOf, type Project } from "../lib/types";
import { BUILT_IN_WORDS, wordKey, type VocabularyWord, type Word, type WordKind, type WordScope } from "../lib/vocabulary";

const when = (at: number) => new Date(at * 1000).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
const says = (w: Word) => (w.kind === "means" ? `means “${w.meaning}”` : w.kind === "ignore" ? "is ignored" : "is kept as a tag");
const appliesTo = (w: Pick<VocabularyWord, "scope" | "targetName">) =>
  w.scope === "global" ? "Every file" : w.scope === "studio" ? `All ${w.targetName} projects` : w.targetName;

/**
 * Teach Pixname one word. For a file in review, `project` offers just its levels (its studio first)
 * and `pieces` the words in its name.
 */
export function TeachWord({ project, pieces = [] }: { project?: Project; pieces?: string[] }) {
  const studios = useStore((s) => s.studios);
  const projects = useStore((s) => (s.projects.status === "ready" ? s.projects.data : undefined));
  const setWord = useStore((s) => s.setWord);
  const studioId = project && studioIdOf(project);
  const [target, setTarget] = useState(studioId && studios[studioId] ? `studio:${studioId}` : project ? `project:${project._id}` : "global:");
  const [word, setWordText] = useState("");
  const [kind, setKind] = useState<WordKind>("means");
  const [meaning, setMeaning] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const listId = useId();

  const studioOptions = Object.entries(studios)
    .filter(([id]) => !project || id === studioId)
    .sort((a, b) => a[1].localeCompare(b[1]));
  const projectOptions = project ? [project] : (projects ?? []).filter((p) => !p.archived);
  const ready = !!wordKey(word) && (kind !== "means" || !!wordKey(meaning));

  async function submit() {
    if (!ready || busy) return;
    const [scope, targetId] = target.split(":") as [WordScope, string];
    const targetName = scope === "studio" ? studios[targetId] : scope === "project" ? (projectOptions.find((p) => p._id === targetId)?.name ?? "") : "";
    setBusy(true);
    setError(undefined);
    try {
      await setWord({ scope, targetId, targetName, word: word.trim(), kind, meaning: kind === "means" ? meaning.trim() : "" });
      setWordText("");
      setMeaning("");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className="teach"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <input className="field mono" aria-label="Word in file names" placeholder="e.g. VT" list={listId} value={word} onChange={(e) => setWordText(e.target.value)} />
      <datalist id={listId}>
        {pieces.map((p) => (
          <option key={p} value={p} />
        ))}
      </datalist>
      <select className="field" aria-label="What to do with it" value={kind} onChange={(e) => setKind(e.target.value as WordKind)}>
        <option value="means">means</option>
        <option value="ignore">is ignored</option>
        <option value="tag">is kept as a tag</option>
      </select>
      {kind === "means" && (
        <input className="field" aria-label="Meaning" placeholder="e.g. Vertical" value={meaning} onChange={(e) => setMeaning(e.target.value)} />
      )}
      <span className="muted">for</span>
      <select className="field" aria-label="Which files" value={target} onChange={(e) => setTarget(e.target.value)}>
        {studioOptions.map(([id, name]) => (
          <option key={id} value={`studio:${id}`}>All {name} projects</option>
        ))}
        {projectOptions.map((p) => (
          <option key={p._id} value={`project:${p._id}`}>{p.name}</option>
        ))}
        <option value="global:">Every file</option>
      </select>
      <button className="btn small primary" type="submit" disabled={!ready || busy}>{busy ? "Saving…" : "Teach"}</button>
      {error && <div className="msg err">{error}</div>}
    </form>
  );
}

/** Everything the team has taught Pixname about words in file names (Activity → Rules). */
export function Vocabulary() {
  const words = useStore((s) => s.vocabulary);
  const settings = useStore((s) => s.settings);
  const removeWord = useStore((s) => s.removeWord);
  const [history, setHistory] = useState<VocabularyChange[]>();
  const [error, setError] = useState<string>();
  const run = (work: Promise<unknown>) => {
    setError(undefined);
    work.catch((e) => setError(e instanceof Error ? e.message : String(e)));
  };
  const everyone = new Set(words.filter((w) => w.scope === "global").map((w) => wordKey(w.word)));

  return (
    <div className="guidance">
      <h3>Vocabulary</h3>
      <p className="muted">
        What words in vendors' file names mean. Pixname reads every name through this list, so it affects which asset a file gets and
        which tags are kept. A project's words win over its studio's, and a studio's over everyone's.
      </p>
      <TeachWord />
      {error && <div className="msg err">{error}</div>}
      <div className="words">
        {words.map((w) => (
          <div className="word" key={`${w.scope}:${w.targetId}:${w.word}`}>
            <span><span className="code mono">{w.word}</span> {says(w)}</span>
            <span className="muted" title={`${w.updatedBy}, ${when(w.at)}`}>{appliesTo(w)} · {w.updatedBy}</span>
            <button className="btn small ghost" aria-label={`Remove ${w.word}`} onClick={() => run(removeWord(w))}>Remove</button>
          </div>
        ))}
        {BUILT_IN_WORDS.filter((w) => !everyone.has(wordKey(w.word))).map((w) => (
          <div className="word" key={w.word}>
            <span><span className="code mono">{w.word}</span> {says(w)}</span>
            <span className="muted">Every file · built in</span>
          </div>
        ))}
      </div>
      <button
        className="btn small ghost"
        onClick={() => (history ? setHistory(undefined) : run(service.vocabularyHistory(settings).then(setHistory)))}
      >
        {history ? "Hide history" : "History"}
      </button>
      {history && (
        <div className="guidance-history">
          {!history.length && <div className="muted">No changes yet.</div>}
          {history.map((c) => (
            <div key={c.id} className="guidance-change">
              <span className="muted">{c.updatedBy}, {when(c.at)}</span>
              <span className="preview">{c.removed ? "Removed: " : ""}<span className="mono">{c.word}</span> {says(c)} ({appliesTo(c)})</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
