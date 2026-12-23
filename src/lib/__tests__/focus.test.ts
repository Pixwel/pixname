// Focus Features delivers spots named by an ID ("FFSS26_5083_…", "FFSS261574XH.mov"):
// studio initials, title initials and year, then the spot number.
import { describe, expect, it } from "vitest";
import { knownCode, studioCodeScore, studioInitials } from "../abbrev";
import { FALLBACK_CATALOG as catalog } from "../api";
import { conventionsFor, type ConventionRow } from "../conventions";
import { rankAssets } from "../fuzzy";
import { chooseProject, nameScores, teamAssetHolds } from "../projectMatch";
import { propose } from "../propose";
import { translateFacts, wordsFor, type VocabularyWord } from "../vocabulary";
import type { Asset, Project, QueueItem } from "../types";

const FOCUS = "focus";
const studios = { [FOCUS]: "Focus Features", para: "Paramount" };
const sense: Project = { _id: "ss", name: "Sense and Sensibility", slug: "sense-and-sensibility", filePrefix: "SENSEANDSENSIBILITY", studio: FOCUS };
const six: Project = { _id: "six", name: "Six: The Musical Live!", slug: "six", filePrefix: "SIX", studio: FOCUS };
const sinners: Project = { _id: "sin", name: "Sinners Sunday", slug: "sinners-sunday", filePrefix: "SINNERS", studio: "para" };
const projects = [sense, six, sinners];

const forLove: Asset = { _id: "a1", name: "For Love Review Digital 30", slug: "for-love-review-digital-30", type: "digital-spots", project: "ss", length: 30 };
const ambition: Asset = { _id: "a2", name: "Ambition Digital 53 Vertical", slug: "ambition-digital-53-vertical", type: "digital-spots", project: "ss", length: 53 };
const ambitionTv: Asset = { _id: "a3", name: "Ambition TV 30", slug: "ambition-tv-30", type: "tv-spot.us", project: "ss", length: 30 };

const hd2398 = {
  streams: [{ codec_type: "video", codec_name: "prores", width: 1920, height: 1080, sample_aspect_ratio: "1:1", avg_frame_rate: "24000/1001", r_frame_rate: "24000/1001", field_order: "progressive" }],
  format: { format_name: "mov", duration: "30.03" },
};
const item = (name: string): QueueItem => {
  const video = !name.endsWith(".zip");
  return {
    id: name,
    file: { path: `/x/${name}`, name, dir: "/x", size: 1, relDirs: [] },
    ext: name.split(".").pop()!,
    mediaType: video ? "video" : undefined,
    probe: video ? { ffprobe: hd2398, errors: [] } : undefined,
    probing: false,
    overrides: {},
    selected: true,
  };
};

const DIGITAL = "FFSS26_5083_ForLoveReview_Digital_30_OnlyITThisFri_Texted_Stereo_2398_ProRes422HQ.mov";

describe("studio codes", () => {
  it("reads studio initials", () => {
    expect(studioInitials("Focus Features")).toBe("FF");
    expect(studioInitials("Amazon MGM Studios")).toBe("AM");
    expect(studioInitials("Paramount")).toBeUndefined();
  });

  it("matches studio + title initials + year, with or without a spot number after", () => {
    for (const name of [DIGITAL, "FFSS261574XH.mov"]) {
      const score = studioCodeScore(name, sense, "Focus Features");
      expect(score).toBeGreaterThan(0.8);
      expect(studioCodeScore(name, six, "Focus Features")).toBeLessThan(score - 0.25);
      expect(studioCodeScore(name, sinners, "Paramount")).toBe(0);
    }
  });

  it("picks the project from the code alone", () => {
    for (const name of [DIGITAL, "FFSS261574XH.mov"]) {
      const names = nameScores({ name, dirs: [] }, projects, studios);
      expect(chooseProject(names, new Map())?.item).toBe("ss");
    }
  });

  it("matches a remembered code at the start of a longer one", () => {
    expect(knownCode("FFSS261574XH.mov", ["FFSS26", "FF"])).toBe("FFSS26");
    expect(knownCode("STF_In_Theater.mov", ["STF"])).toBe("STF");
    expect(knownCode("STFX_In_Theater.mov", ["ST"])).toBeUndefined(); // too short to trust as a prefix
  });
});

describe("Focus names", () => {
  it("finds the asset despite the code", () => {
    const [best, next] = rankAssets({ name: DIGITAL, dirs: [], duration: 30, mediaType: "video" }, [forLove, ambition, ambitionTv], catalog.types, catalog, sense);
    expect(best.item._id).toBe("a1");
    // Enough to pick it on its own (the app's ASSET_THRESHOLD is 0.45).
    expect(best.score).toBeGreaterThan(0.5);
    expect(best.score - (next?.score ?? 0)).toBeGreaterThan(0.2);
  });

  it("finds the asset through an endcard line and PT for Portrait", () => {
    const werwulf: Project = { _id: "ww", name: "Werwulf", slug: "werwulf", filePrefix: "WERWULF", studio: FOCUS };
    const portrait: Asset = { _id: "b1", name: "Bloodshed TOS Digital 18 Portrait", slug: "bloodshed-tos-digital-18-portrait", type: "digital-spots", project: "ww" };
    const square: Asset = { _id: "b2", name: "Bloodshed TOS Digital 18 Square", slug: "bloodshed-tos-digital-18-square", type: "digital-spots", project: "ww" };
    const other: Asset = { _id: "b3", name: "Moonrise Digital 30", slug: "moonrise-digital-30", type: "digital-spots", project: "ww" };
    for (const name of [
      "FFWW26_5074_BloodshedTOS_Digital_18_PT_OnlyITXmasDay_Texted_Stereo_2398_H264.mov",
      "FFWW26_5074_BloodshedTOS_Digital_18_PT_OnlyITXmasDay_Texted_Stereo_2398_ProRes422HQ.mov",
      "FFWW26_5074_BloodshedTOS_Digital_18_PT_Textless_8ChSplits_2398_ProRes422HQ.mov",
    ]) {
      const [best, next] = rankAssets(translateFacts({ name, dirs: [], mediaType: "video" }, wordsFor(werwulf, [])), [square, other, portrait], catalog.types, catalog, werwulf);
      expect(best.item._id, name).toBe("b1");
      expect(best.score, name).toBeGreaterThan(0.6); // the app picks at 0.45
      expect(best.score - next.score, name).toBeGreaterThan(0.1);
    }
  });

  it("names a digital spot ENG", () => {
    const p = propose(item(DIGITAL), { catalog, projects, project: sense, asset: forLove });
    expect(p.name).toMatch(/^SENSEANDSENSIBILITY_DIGITAL-SPOTS_FOR-LOVE-REVIEW-DIGITAL-30_ENG_TXTD_.*PRORES/);
  });

  it("names a US TV spot ENG-US", () => {
    const p = propose(item("FFSS261574XH.mov"), { catalog, projects, project: sense, asset: ambitionTv });
    expect(p.name).toMatch(/_ENG-US_/);
  });

  it("names zips as collects only where the convention is on", () => {
    const zip = item("FFSS26_Ambition_Digital_53_Vertical.zip");
    const rows: ConventionRow[] = [{ scope: "studio", targetId: FOCUS, values: { zipCollect: true }, updatedBy: "x", at: 0 }];
    expect(propose(zip, { catalog, projects, project: sense, asset: ambition, conventions: conventionsFor(sense, rows) }).name).toBe(
      "SENSEANDSENSIBILITY_DIGITAL-SPOTS_AMBITION-DIGITAL-53-VERTICAL_ENG_COLLECT.zip",
    );
    expect(propose(zip, { catalog, projects, project: sense, asset: ambition }).name).not.toMatch(/COLLECT/);
  });

  it("keeps the ID code and endcard as tags where the conventions are on", () => {
    const conventions = { idCodeTag: true, leftoverTags: true };
    expect(propose(item(DIGITAL), { catalog, projects, project: sense, asset: forLove, conventions }).name).toBe(
      "SENSEANDSENSIBILITY_DIGITAL-SPOTS_FOR-LOVE-REVIEW-DIGITAL-30_ENG_TXTD_FFSS265083_ONLYITTHISFRI_PRORES_1080p2398.mov",
    );
    expect(propose(item("FFSS261574XH.mov"), { catalog, projects, project: sense, asset: ambitionTv, conventions }).name).toMatch(
      /_ENG-US_TXTD_FFSS261574XH_PRORES_/,
    );
    expect(propose(item(DIGITAL), { catalog, projects, project: sense, asset: forLove, conventions: { idCodeTag: true } }).name).not.toMatch(
      /ONLYITTHISFRI/,
    );
    expect(propose(item(DIGITAL), { catalog, projects, project: sense, asset: forLove }).name).not.toMatch(/FFSS|ONLYIT/);
  });

  describe("a spot that exists for TV, digital and digital vertical", () => {
    const obsession: Project = { _id: "ob", name: "Obsession", slug: "obsession", filePrefix: "OBSESSION", studio: FOCUS };
    const spot = (_id: string, rest: string, type: string): Asset => {
      const name = `Little Toni's Review GG Nom BP Inde ${rest}`;
      return { _id, name, slug: name.toLowerCase().replace(/'/g, "").replace(/ /g, "-"), type, project: "ob", length: 30, mediaType: "video" };
    };
    const tv = spot("tv", "REV 30", "tv-spot.us");
    const digital = spot("digital", "Digital REV 30", "digital-spots");
    const vertical = spot("vertical", "Digital REV 30 Vertical", "digital-spots");
    const taught = (word: string, kind: VocabularyWord["kind"], meaning = ""): VocabularyWord => ({
      scope: "studio", targetId: FOCUS, targetName: "Focus Features", word, kind, meaning, updatedBy: "x", at: 0,
    });
    const words = wordsFor(obsession, [taught("VT", "means", "Vertical"), taught("8chsplits", "ignore")]);
    const rank = (name: string, assets: Asset[]) =>
      rankAssets(translateFacts({ name, dirs: [], duration: 30, mediaType: "video" }, words), assets, catalog.types, catalog, obsession);
    const best = (name: string, assets: Asset[]) => rank(name, assets)[0].item._id;
    const orders = [[tv, digital, vertical], [vertical, digital, tv], [digital, tv, vertical]];
    const H = "FFOB26_5261_LittleTonisReviewGGNomBPIndeREV_Digital_30";
    const V = "FFOB26_5263_LittleTonisReviewGGNomBPIndeREV_Digital_30_VT";
    const TAILS = ["Texted_Stereo_2398_H264.mov", "Texted_Stereo_2398_ProRes422HQ.mov", "Textless_8ChSplits_2398_ProRes422HQ.mov"];

    it("picks by Digital and VT, whatever order the assets come in", () => {
      for (const assets of orders)
        for (const tail of TAILS) {
          expect(best(`${H}_${tail}`, assets), tail).toBe("digital");
          expect(best(`${V}_${tail}`, assets), tail).toBe("vertical");
          expect(best(`FFOB26_5260_LittleTonisReviewGGNomBPIndeREV_TV_30_${tail}`, assets), tail).toBe("tv");
        }
    });

    it("doesn't take a sibling's asset from team memory", () => {
      const ranked = rank(`${V}_${TAILS[0]}`, orders[0]);
      expect(teamAssetHolds({ assetId: "digital", similarity: 0.92 }, ranked)).toBe(false);
      expect(teamAssetHolds({ assetId: "vertical", similarity: 0.92 }, ranked)).toBe(true);
      expect(teamAssetHolds({ assetId: "digital", similarity: 1 }, ranked)).toBe(true);
    });

    it("keeps none of Digital, VT and 8ChSplits as tags", () => {
      const conventions = { idCodeTag: true, leftoverTags: true };
      const nameOf = (name: string, asset: Asset) => propose(item(name), { catalog, projects: [obsession], project: obsession, asset, conventions, words }).name;
      const title = "OBSESSION_DIGITAL-SPOTS_LITTLE-TONIS-REVIEW-GG-NOM-BP-INDE-DIGITAL-REV-30";
      expect(nameOf(`${H}_${TAILS[2]}`, digital)).toBe(`${title}_ENG_TXTL_FFOB265261_PRORES_1080p2398.mov`);
      expect(nameOf(`${V}_${TAILS[2]}`, vertical)).toBe(`${title}-VERTICAL_ENG_TXTL_FFOB265263_PRORES_1080p2398.mov`);
    });
  });

  it("tells siblings apart by any words, not just known ones", () => {
    const make = (name: string): Asset => ({ _id: name, name, slug: name.toLowerCase().replace(/ /g, "-"), type: "social", project: "ss" });
    const siblings = ["Moonrise Green Box", "Moonrise White Box", "Moonrise"].map(make);
    for (const assets of [siblings, [...siblings].reverse()]) {
      const best = (name: string) => rankAssets({ name, dirs: [] }, assets, catalog.types, catalog, sense)[0].item._id;
      expect(best("0080_Moonrise_WhiteBox_ProRes.mov")).toBe("Moonrise White Box");
      expect(best("0080_Moonrise_GreenBox_ProRes.mov")).toBe("Moonrise Green Box");
      expect(best("0080_Moonrise_ProRes.mov")).toBe("Moonrise");
    }
  });

  it("lets a project override its studio", () => {
    const rows: ConventionRow[] = [
      { scope: "studio", targetId: FOCUS, values: { zipCollect: true }, updatedBy: "x", at: 0 },
      { scope: "project", targetId: "ss", values: { zipCollect: false }, updatedBy: "x", at: 0 },
    ];
    expect(conventionsFor(sense, rows).zipCollect).toBe(false);
    expect(conventionsFor(six, rows).zipCollect).toBe(true);
  });
});
