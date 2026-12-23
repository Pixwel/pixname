// AI matching: given badly named files and the Pixwel projects/assets the caller can see,
// suggest a project and asset for each. Only used for files the app's own matcher can't place.
import { generateText, Output } from "ai";
import { z } from "zod";
import { aiAvailable, languageModel } from "./model";
import { listNotes, scopedNotes, systemPrompt } from "./guidance";
import { listWords, vocabularyNotes } from "./vocabulary";
import { HttpError, pixwelGet, type Caller } from "./pixwel";

export const MAX_FILES = 25;
export const MAX_CANDIDATE_PROJECTS = 8;
export const MAX_EXPECTED_ASSETS = 500;

export const MatchRequest = z.object({
  files: z
    .array(
      z.object({
        name: z.string().min(1).max(400),
        /** Folder names from the dropped folder down to the file (outermost first). */
        dirs: z.array(z.string().max(200)).max(12).default([]),
        durationSec: z.number().nonnegative().optional(),
        /** Display aspect, e.g. "16x9", "9x16", "2.39". */
        aspect: z.string().max(16).optional(),
        mediaType: z.enum(["video", "image", "audio", "document"]).optional(),
      }),
    )
    .min(1)
    .max(MAX_FILES),
  /** The app's own best guesses; their assets are what the model chooses from. */
  candidateProjectIds: z.array(z.string().min(1).max(64)).max(MAX_CANDIDATE_PROJECTS).default([]),
  /** Assets the team expects but Pixwel doesn't have yet (pasted from a delivery list in the app). */
  expectedAssets: z
    .array(z.object({ id: z.string().min(1).max(200), name: z.string().min(1).max(300), type: z.string().max(64), project: z.string().max(64) }))
    .max(MAX_EXPECTED_ASSETS)
    .default([]),
});
export type MatchRequest = z.infer<typeof MatchRequest>;

export interface Project {
  _id: string;
  name: string;
  filePrefix?: string;
  created?: number;
  archived?: boolean;
  studio?: string | { _id?: string };
}

export interface Asset {
  _id: string;
  name: string;
  type?: string;
  length?: number;
  mediaType?: string;
  project?: string | { _id: string };
}

export interface Match {
  file: number;
  projectId: string | null;
  assetId: string | null;
  confidence: number;
  reason: string;
}

const ModelOutput = z.object({
  matches: z.array(
    z.object({
      file: z.number().int().describe("Index of the file in the list"),
      projectId: z.string().nullable().describe("A project reference from the list (P1, P2…), or null when unsure"),
      assetId: z.string().nullable().describe("An asset reference from the list (A1, A2…), or null when no asset fits"),
      confidence: z.number().min(0).max(1).describe("0..1; below 0.5 means a guess"),
      reason: z.string().describe("One short sentence a person can check"),
    }),
  ),
});

const studioOf = (project: Project) => (typeof project.studio === "string" ? project.studio : project.studio?._id);

export const projectOf = (asset: Asset) => (typeof asset.project === "string" ? asset.project : asset.project?._id);

const month = (seconds?: number) => (seconds ? new Date(seconds * 1000).toISOString().slice(0, 7) : "?");

/**
 * Short references (P1, A12) stand in for Pixwel's 24-character ids in the prompt: models copy short
 * labels reliably, but can slip on long hex ids and land on a real-but-wrong record.
 */
export function references(projects: Project[], assets: Asset[]) {
  const project = new Map(projects.map((p, i) => [p._id, `P${i + 1}`]));
  const asset = new Map(assets.map((a, i) => [a._id, `A${i + 1}`]));
  return {
    project,
    asset,
    projectFor: new Map(projects.map((p, i) => [`P${i + 1}`, p])),
    assetFor: new Map(assets.map((a, i) => [`A${i + 1}`, a])),
  };
}

/** The prompt: every project the caller can see, plus the assets of the likely ones. */
export function buildPrompt(request: MatchRequest, projects: Project[], assets: Asset[], notes: string[] = []): string {
  const refs = references(projects, assets);
  const projectLines = projects.map(
    (p) => `${refs.project.get(p._id)} | ${p.name} | prefix ${p.filePrefix ?? "-"} | created ${month(p.created)}`,
  );
  const byProject = new Map<string, Asset[]>();
  for (const a of assets) {
    const id = projectOf(a);
    if (id) byProject.set(id, [...(byProject.get(id) ?? []), a]);
  }
  const assetBlocks = [...byProject].map(([id, list]) => {
    const name = projects.find((p) => p._id === id)?.name ?? id;
    const lines = list.map(
      (a) => `${refs.asset.get(a._id)} | ${a.name} | ${a.type ?? "-"} | ${a.length ? `${a.length}s` : "-"} | ${a.mediaType ?? "-"}`,
    );
    return `Assets of ${name} (${refs.project.get(id) ?? "?"}):\nref | name | type | length | media\n${lines.join("\n")}`;
  });
  const fileLines = request.files.map((f, i) => {
    const facts = [
      f.dirs.length ? `folders ${f.dirs.join(" / ")}` : null,
      f.durationSec !== undefined ? `${Math.round(f.durationSec)}s` : null,
      f.aspect ? `aspect ${f.aspect}` : null,
      f.mediaType ?? null,
    ].filter(Boolean);
    return `${i}. ${f.name}${facts.length ? ` (${facts.join(", ")})` : ""}`;
  });

  return [
    `Projects:\nref | name | file prefix | created\n${projectLines.join("\n")}`,
    assetBlocks.length ? assetBlocks.join("\n\n") : "No candidate assets were loaded; choose projects only.",
    ...(notes.length ? [`The team's notes for these projects:\n\n${notes.join("\n\n")}`] : []),
    `Files:\n${fileLines.join("\n")}`,
  ].join("\n\n");
}

/** Turn references back into Pixwel ids, keeping only real ones with the asset inside the chosen project. */
export function validate(raw: z.infer<typeof ModelOutput>, request: MatchRequest, projects: Project[], assets: Asset[]): Match[] {
  const refs = references(projects, assets);
  const out: Match[] = request.files.map((_, file) => ({ file, projectId: null, assetId: null, confidence: 0, reason: "No suggestion" }));
  for (const m of raw.matches) {
    if (!Number.isInteger(m.file) || m.file < 0 || m.file >= request.files.length) continue;
    const asset = m.assetId ? refs.assetFor.get(m.assetId.trim().toUpperCase()) : undefined;
    // An asset settles the project; otherwise the project must be one we listed.
    const project = m.projectId ? refs.projectFor.get(m.projectId.trim().toUpperCase()) : undefined;
    const projectId = asset ? projectOf(asset) ?? null : project?._id ?? null;
    if (!projectId) continue;
    out[m.file] = {
      file: m.file,
      projectId,
      assetId: asset ? asset._id : null,
      confidence: Math.max(0, Math.min(1, m.confidence)),
      reason: m.reason.slice(0, 300),
    };
  }
  return out;
}

/** Expected assets of the candidate projects, unless Pixwel now has an asset by that name. */
export function expectedOf(request: MatchRequest, candidates: string[], real: Asset[]): Asset[] {
  const names = new Set(real.map((a) => `${projectOf(a)}|${a.name.trim().toLowerCase()}`));
  return request.expectedAssets
    .filter((a) => candidates.includes(a.project) && !names.has(`${a.project}|${a.name.trim().toLowerCase()}`))
    .map((a) => ({ _id: a.id, name: a.name, type: a.type, project: a.project }));
}

export async function match(caller: Caller, request: MatchRequest): Promise<Match[]> {
  if (!aiAvailable()) throw new HttpError(503, "AI matching is off on this service (PIXNAME_AI=off, or no model key)");

  const projects = (await pixwelGet<Project[]>(caller, "projects")).filter((p) => !p.archived);
  const visible = new Set(projects.map((p) => p._id));
  // Only projects the caller can see; their assets come from Pixwel with the caller's own token.
  const candidates = request.candidateProjectIds.filter((id) => visible.has(id));
  const real = (await Promise.all(candidates.map((id) => pixwelGet<Asset[]>(caller, "assets", { project: id })))).flat();
  const assets = [...real, ...expectedOf(request, candidates, real)];

  // The team's guidance (lib/guidance.ts); matching still works on the built-in default if it can't be read.
  const notes = await listNotes(caller).catch((e) => {
    console.error(e);
    return [];
  });
  const words = await listWords(caller).catch((e) => {
    console.error(e);
    return [];
  });
  const refs = references(projects, assets);
  const likely = projects.filter((p) => candidates.includes(p._id)).map((p) => ({ _id: p._id, name: p.name, studio: studioOf(p) }));
  const scoped = [...scopedNotes(notes, likely, (id) => refs.project.get(id)), ...vocabularyNotes(words, likely)];

  const { output } = await generateText({
    model: languageModel(),
    system: systemPrompt(notes),
    prompt: buildPrompt(request, projects, assets, scoped),
    output: Output.object({ schema: ModelOutput }),
  });
  return validate(output, request, projects, assets);
}
