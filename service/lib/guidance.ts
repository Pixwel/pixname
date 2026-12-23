// The AI's matching guidance, editable by the team at three levels: every file, a studio's projects,
// one project. The parts that say what the AI is and how it must answer stay built in, so an edit
// can't break reading its answers. Every change is kept, so any earlier text can be restored.
import { z } from "zod";
import { database } from "./db";
import type { Caller } from "./pixwel";

/** Always first: what the AI is doing. */
export const ROLE = `You match media files delivered by vendors to projects and assets in Pixwel, a film-marketing asset platform.
The goal is to find where each file belongs so it can be renamed to Pixwel's standard. Most files do NOT follow
that standard: vendors name files however they like, so expect abbreviations, typos, run-together words,
their own codes and numbering, and missing information.`;

/** The guidance for every file until someone edits it. */
export const DEFAULT_GUIDANCE = `Clues that work on messy names:
- A short code at the start often abbreviates the title ("STF" Street Fighter, "PP3" a third PAW Patrol film),
  but it can also be the vendor's own code or a sequence number ("0080") unrelated to the title.
- Asset names often appear whole, abbreviated or misspelled in the file name or folders
  ("Tug of War", "AvaMaxCallout" = "Ava Max Callout", "Ettiquette" = "Etiquette").
- Folder names often carry the project or asset.
- 9x16 means a vertical version, 1x1 square, 16x9 the regular one; prefer an asset whose name says "Vertical" for 9x16 files.
- Running time should be close to the asset's length when both are known.
- When titles tie, prefer the more recently created project.
- Delivery details describe how the file was exported, not which asset it is, and should be ignored for matching:
  codecs and formats (ProRes, ProRes422HQ, H264), text versions (Texted, Textless, TXTD, TXTL, Clean, NoGFX/WithGFX),
  language or region (INTL, ENG, LAS, PFR, GER-AT), audio (Stereo, 5.1, Split Audio, Narr/Dx/Mx/Fx),
  frame rates and resolutions (2398, 1080p, 2K, FLAT, SCOPE), and words like Final, v2, REV.
- Words that tell versions of the same asset apart (Green Box / White Box ONLY, With GFX / No GFX) are variants,
  not different assets.

Occasionally a file is already (partly) in the Pixwel standard, which is the format Pixname renames to:
  PROJECTPREFIX_ASSETTYPE_TITLE_LANG[-CC]_TEXT_CUSTTAG_VERSION_CODEC_ENCODE.ext
  e.g. PAWPATROL3_SOCIAL_TUG-OF-WAR_ENG_TXTD_GREEN-BOX_PRORES_1920p2398.mov
  Only when the first part exactly equals a project's file prefix does it identify the project. TITLE is the
  asset name in caps with dashes (TUG-OF-WAR = "Tug of War"); ASSETTYPE (SOCIAL, TV-SPOT-INTL, FEATURETTE, EPK,
  B-ROLL, TOOLKIT, ITR-ONLINE1…) should agree with the asset's type; CUSTTAG (GREEN-BOX) marks a variant.`;

/** Always last: how to answer, which the service relies on to read the result. */
export const ANSWER = `Only use references from the lists (P… for projects, A… for assets). Return null rather than guessing wildly, and keep confidence honest: 0.9+ only
when the name clearly identifies it. Return one match per file, using the file's index.`;

export type Scope = "global" | "studio" | "project";

export const SetRequest = z
  .object({
    scope: z.enum(["global", "studio", "project"]),
    /** Studio or project id; empty for global. */
    targetId: z.string().max(64).default(""),
    /** Shown in the prompt and the app ("Focus Features", "Werwulf"). */
    targetName: z.string().max(200).default(""),
    /** Empty clears the notes (for global: back to the default). */
    text: z.string().max(12_000),
  })
  .refine((r) => (r.scope === "global") === !r.targetId, "A studio or project needs an id; global takes none");

export interface Note {
  scope: Scope;
  targetId: string;
  targetName: string;
  text: string;
  updatedBy: string;
  at: number;
}

export interface NoteChange {
  id: number;
  text: string;
  updatedBy: string;
  at: number;
}

const toNote = (r: Record<string, unknown>): Note => ({
  scope: String(r.scope) as Scope,
  targetId: String(r.target_id),
  targetName: String(r.target_name),
  text: String(r.text),
  updatedBy: String(r.updated_by_name || "Unknown"),
  at: Number(r.updated_at),
});

/** Everyone's AI matching uses them, so everyone can read them. */
export async function listNotes(caller: Caller): Promise<Note[]> {
  const db = await database();
  const { rows } = await db.execute({
    sql: `SELECT * FROM ai_notes WHERE env = ? ORDER BY CASE scope WHEN 'global' THEN 0 WHEN 'studio' THEN 1 ELSE 2 END, target_name`,
    args: [caller.env],
  });
  return rows.map(toNote);
}

/** An internal tool: anyone signed in can edit, and every change is kept with who made it. */
export async function setNote(caller: Caller, request: z.infer<typeof SetRequest>) {
  const { scope, targetId, targetName } = request;
  const text = request.text.trim();
  const at = Math.floor(Date.now() / 1000);
  const db = await database();
  await db.batch(
    [
      text
        ? {
            sql: `INSERT INTO ai_notes (env, scope, target_id, target_name, text, updated_by, updated_by_name, updated_at)
                  VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                  ON CONFLICT (env, scope, target_id) DO UPDATE SET target_name = excluded.target_name, text = excluded.text,
                    updated_by = excluded.updated_by, updated_by_name = excluded.updated_by_name, updated_at = excluded.updated_at`,
            args: [caller.env, scope, targetId, targetName, text, caller.userId, caller.userName, at],
          }
        : { sql: `DELETE FROM ai_notes WHERE env = ? AND scope = ? AND target_id = ?`, args: [caller.env, scope, targetId] },
      {
        sql: `INSERT INTO ai_notes_history (env, scope, target_id, text, updated_by, updated_by_name, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        args: [caller.env, scope, targetId, text, caller.userId, caller.userName, at],
      },
    ],
    "write",
  );
}

/** Earlier versions of one level's notes, newest first. An empty text means it was cleared. */
export async function noteHistory(caller: Caller, scope: Scope, targetId: string): Promise<NoteChange[]> {
  const db = await database();
  const { rows } = await db.execute({
    sql: `SELECT * FROM ai_notes_history WHERE env = ? AND scope = ? AND target_id = ? ORDER BY id DESC LIMIT 50`,
    args: [caller.env, scope, targetId],
  });
  return rows.map((r) => ({ id: Number(r.id), text: String(r.text), updatedBy: String(r.updated_by_name || "Unknown"), at: Number(r.updated_at) }));
}

/** The system prompt: built-in role, the team's guidance for every file (or the default), built-in answer rules. */
export function systemPrompt(notes: Note[]): string {
  const global = notes.find((n) => n.scope === "global")?.text || DEFAULT_GUIDANCE;
  return [ROLE, global, ANSWER].join("\n\n");
}

/**
 * Studio and project notes that bear on these files: those of the candidate projects and their studios.
 * `refOf` gives a project's prompt reference (P3).
 */
export function scopedNotes(
  notes: Note[],
  candidates: { _id: string; name: string; studio?: string }[],
  refOf: (projectId: string) => string | undefined,
): string[] {
  const lines: string[] = [];
  for (const note of notes.filter((n) => n.scope === "studio")) {
    const projects = candidates.filter((p) => p.studio === note.targetId);
    if (!projects.length) continue;
    const refs = projects.map((p) => refOf(p._id)).filter(Boolean).join(", ");
    lines.push(`For files of projects from ${note.targetName || "this studio"} (${refs}):\n${note.text}`);
  }
  for (const note of notes.filter((n) => n.scope === "project")) {
    const project = candidates.find((p) => p._id === note.targetId);
    if (project) lines.push(`For files of ${project.name} (${refOf(project._id) ?? "?"}):\n${note.text}`);
  }
  return lines;
}
