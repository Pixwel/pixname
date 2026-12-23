// What words in vendors' file names mean, taught by the team for every file, a studio or a project:
// "VT" means "Vertical", "8ChSplits" is ignored, "OnlyITThisFri" is kept as a tag. Names are
// translated once, before anything reads them, so matching and tags need no special cases.
import { studioIdOf, type Project } from "./types";

export type WordScope = "global" | "studio" | "project";
export type WordKind = "means" | "ignore" | "tag";

export interface VocabularyWord {
  scope: WordScope;
  /** Studio or project id; empty for every file. */
  targetId: string;
  targetName: string;
  /** As written in file names; compared without case or punctuation. */
  word: string;
  kind: WordKind;
  /** For "means": the words it stands for, as Pixwel spells them. */
  meaning: string;
  updatedBy: string;
  at: number;
}

export type Word = Pick<VocabularyWord, "word" | "kind" | "meaning">;

/** Where the vocabulary starts; the team's own entry for a word replaces these. */
export const BUILT_IN_WORDS: Word[] = [
  { word: "PT", kind: "means", meaning: "Portrait" },
  { word: "SQ", kind: "means", meaning: "Square" },
];

export const wordKey = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, "");

/** The words that apply to a project's files (or to every file): project over studio over everyone. */
export function wordsFor(project: Project | undefined, all: VocabularyWord[]): Word[] {
  const studioId = project && studioIdOf(project);
  const levels: Word[][] = [
    BUILT_IN_WORDS,
    all.filter((w) => w.scope === "global"),
    all.filter((w) => w.scope === "studio" && !!studioId && w.targetId === studioId),
    all.filter((w) => w.scope === "project" && w.targetId === project?._id),
  ];
  return [...new Map(levels.flat().map((w) => [wordKey(w.word), w])).values()];
}

export interface Translated {
  /** The name to match on: meanings written out, ignored words and tags gone. */
  name: string;
  /** What the vocabulary says nothing about. */
  rest: string;
  /** Words to keep as tags, as written. */
  tags: string[];
}

/** Read a file name (or, with `isFolder`, a folder name) through the vocabulary. */
export function translate(text: string, words: Word[], isFolder = false): Translated {
  const byKey = new Map(words.map((w) => [wordKey(w.word), w]));
  const dot = isFolder ? -1 : text.lastIndexOf(".");
  const [stem, ext] = dot > 0 ? [text.slice(0, dot), text.slice(dot)] : [text, ""];
  const tags: string[] = [];
  const name: string[] = [];
  const rest: string[] = [];
  // Odd entries are the separators; a dropped word takes the one before it along.
  const parts = stem.split(/([_\s.]+)/);
  for (let i = 0; i < parts.length; i += 2) {
    const piece = parts[i];
    const separator = i ? parts[i - 1] : "";
    const put = (out: string[], value: string) => value && out.push(out.length ? separator : "", value);
    const entry = byKey.get(wordKey(piece));
    if (entry) {
      if (entry.kind === "means") put(name, entry.meaning);
      if (entry.kind === "tag") tags.push(piece);
      continue;
    }
    // Meanings also apply inside a piece ("30VT", "Digital-VT"), but not in a leading ID ("FFPT26").
    const isId = i === 0 && /^[A-Z]{2,}\d/.test(piece);
    const meaningOf = (run: string) => {
      const w = isId ? undefined : byKey.get(run.toLowerCase());
      return w?.kind === "means" ? w.meaning : undefined;
    };
    put(name, piece.replace(/[A-Za-z]+/g, (run) => meaningOf(run) ?? run));
    put(rest, piece.replace(/[A-Za-z]+/g, (run) => (meaningOf(run) === undefined ? run : "")));
  }
  return { name: name.join("") + ext, rest: rest.join("") + ext, tags };
}

/** A file's name and folders as matching should read them. */
export function translateFacts<T extends { name: string; dirs: string[] }>(facts: T, words: Word[]): T {
  return { ...facts, name: translate(facts.name, words).name, dirs: facts.dirs.map((d) => translate(d, words, true).name || d) };
}
