// The team's vocabulary: what words in vendors' file names mean, for every file, a studio's projects
// or one project. The app reads names through it (src/lib/vocabulary.ts) and the AI is told about it.
import { z } from "zod";
import { database } from "./db";
import type { Caller } from "./pixwel";

const Target = z.object({
  scope: z.enum(["global", "studio", "project"]),
  /** Studio or project id; empty for global. */
  targetId: z.string().max(64).default(""),
  word: z.string().trim().min(1).max(60).regex(/^[^_\s.]*[A-Za-z0-9][^_\s.]*$/, "One word, as it's written between underscores"),
});
const targeted = (r: { scope: string; targetId: string }) => (r.scope === "global") === !r.targetId;
const TARGET_ERROR = "A studio or project needs an id; global takes none";

export const WordRequest = Target.extend({
  /** Shown in the app and to the AI ("Focus Features"). */
  targetName: z.string().max(200).default(""),
  kind: z.enum(["means", "ignore", "tag"]),
  meaning: z.string().trim().max(100).default(""),
})
  .refine(targeted, TARGET_ERROR)
  .refine((r) => (r.kind === "means") === /[a-z0-9]/i.test(r.meaning), "Only a word that means something takes a meaning");

export const RemoveRequest = Target.refine(targeted, TARGET_ERROR);

export interface VocabularyWord {
  scope: "global" | "studio" | "project";
  targetId: string;
  targetName: string;
  word: string;
  kind: "means" | "ignore" | "tag";
  meaning: string;
  updatedBy: string;
  at: number;
}

export interface VocabularyChange extends VocabularyWord {
  id: number;
  removed: boolean;
}

/** Words are compared without case or punctuation. */
const keyOf = (word: string) => word.toLowerCase().replace(/[^a-z0-9]/g, "");

const toWord = (r: Record<string, unknown>): VocabularyWord => ({
  scope: String(r.scope) as VocabularyWord["scope"],
  targetId: String(r.target_id),
  targetName: String(r.target_name),
  word: String(r.word),
  kind: String(r.kind) as VocabularyWord["kind"],
  meaning: String(r.meaning),
  updatedBy: String(r.updated_by_name || "Unknown"),
  at: Number(r.updated_at),
});

const COLUMNS = "env, scope, target_id, target_name, word_key, word, kind, meaning, updated_by, updated_by_name, updated_at";

export async function listWords(caller: Caller): Promise<VocabularyWord[]> {
  const db = await database();
  const { rows } = await db.execute({
    sql: `SELECT * FROM vocabulary WHERE env = ? ORDER BY CASE scope WHEN 'global' THEN 0 WHEN 'studio' THEN 1 ELSE 2 END, target_name, word_key`,
    args: [caller.env],
  });
  return rows.map(toWord);
}

/** Anyone signed in can teach a word; every change is kept with who made it. */
export async function setWord(caller: Caller, r: z.infer<typeof WordRequest>) {
  const db = await database();
  const args = [
    caller.env, r.scope, r.targetId, r.targetName, keyOf(r.word), r.word, r.kind, r.meaning,
    caller.userId, caller.userName, Math.floor(Date.now() / 1000),
  ];
  await db.batch(
    [
      { sql: `INSERT OR REPLACE INTO vocabulary (${COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, args },
      { sql: `INSERT INTO vocabulary_history (${COLUMNS}, removed) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`, args },
    ],
    "write",
  );
}

export async function removeWord(caller: Caller, r: z.infer<typeof RemoveRequest>) {
  const db = await database();
  const target = [caller.env, r.scope, r.targetId, keyOf(r.word)];
  const where = "env = ? AND scope = ? AND target_id = ? AND word_key = ?";
  await db.batch(
    [
      {
        sql: `INSERT INTO vocabulary_history (${COLUMNS}, removed)
              SELECT env, scope, target_id, target_name, word_key, word, kind, meaning, ?, ?, ?, 1 FROM vocabulary WHERE ${where}`,
        args: [caller.userId, caller.userName, Math.floor(Date.now() / 1000), ...target],
      },
      { sql: `DELETE FROM vocabulary WHERE ${where}`, args: target },
    ],
    "write",
  );
}

/** Recent changes, newest first. */
export async function wordHistory(caller: Caller): Promise<VocabularyChange[]> {
  const db = await database();
  const { rows } = await db.execute({ sql: `SELECT * FROM vocabulary_history WHERE env = ? ORDER BY id DESC LIMIT 100`, args: [caller.env] });
  return rows.map((r) => ({ ...toWord(r), id: Number(r.id), removed: !!Number(r.removed) }));
}

/** The vocabulary as notes for the AI: everyone's, and that of the candidate projects and their studios. */
export function vocabularyNotes(words: VocabularyWord[], candidates: { _id: string; studio?: string }[]): string[] {
  const groups = new Map<string, VocabularyWord[]>();
  for (const w of words) {
    const applies =
      w.scope === "global" || candidates.some((p) => (w.scope === "studio" ? p.studio === w.targetId : p._id === w.targetId));
    if (!applies) continue;
    const label = w.scope === "global" ? "every file" : w.scope === "studio" ? `files of ${w.targetName || "this studio"}'s projects` : `files of ${w.targetName || "this project"}`;
    groups.set(label, [...(groups.get(label) ?? []), w]);
  }
  return [...groups].map(([label, list]) => {
    const lines = list.map((w) =>
      w.kind === "means" ? `- "${w.word}" means "${w.meaning}"` : `- "${w.word}" says nothing about which asset it is`,
    );
    return `Words in the names of ${label}:\n${lines.join("\n")}`;
  });
}
