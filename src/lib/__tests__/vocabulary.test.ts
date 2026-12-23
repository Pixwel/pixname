import { describe, expect, it } from "vitest";
import { translate, wordsFor, type VocabularyWord, type Word } from "../vocabulary";
import type { Project } from "../types";

const words: Word[] = [
  { word: "VT", kind: "means", meaning: "Vertical" },
  { word: "8ChSplits", kind: "ignore", meaning: "" },
  { word: "OnlyITThisFri", kind: "tag", meaning: "" },
];

describe("vocabulary", () => {
  it("writes out meanings, drops ignored words and sets tags aside", () => {
    expect(translate("FF26_Moon_30_VT_OnlyITThisFri_8CHSPLITS_H264.mov", words)).toEqual({
      name: "FF26_Moon_30_Vertical_H264.mov",
      rest: "FF26_Moon_30_H264.mov",
      tags: ["OnlyITThisFri"],
    });
  });

  it("reads meanings inside a piece, but not inside words or a leading ID", () => {
    expect(translate("Moon-30VT.mov", words).name).toBe("Moon-30Vertical.mov");
    expect(translate("FFVT26_MVTV_Moon.mov", words).name).toBe("FFVT26_MVTV_Moon.mov");
    expect(translate("Spots VT", words, true).name).toBe("Spots Vertical");
    expect(translate("VT_Moon.mov", [{ word: "VT", kind: "ignore", meaning: "" }]).name).toBe("Moon.mov");
  });

  it("prefers a project's words to its studio's, and those to everyone's", () => {
    const project = { _id: "p", studio: "s" } as Project;
    const entry = (scope: VocabularyWord["scope"], targetId: string, meaning: string, word = "PT"): VocabularyWord => ({
      scope, targetId, targetName: "", word, kind: "means", meaning, updatedBy: "x", at: 0,
    });
    const meaning = (p: Project | undefined, all: VocabularyWord[]) => wordsFor(p, all).find((w) => w.word.toLowerCase() === "pt")?.meaning;
    const all = [entry("project", "p", "Part"), entry("studio", "s", "Point"), entry("global", "", "Pint", "pt")];
    expect(meaning(project, all)).toBe("Part");
    expect(meaning(project, all.slice(1))).toBe("Point");
    expect(meaning({ _id: "q", studio: "other" } as Project, all)).toBe("Pint");
    expect(meaning(undefined, [])).toBe("Portrait");
  });
});
