// Real vendor deliveries: the names we received and the names we want. When someone reports a file
// Pixname got wrong, add it here; deliveries.test.ts runs each one through the app's own flow.
import type { Conventions } from "../conventions";
import type { Word } from "../vocabulary";

/** What the file itself says: codec and frame size (23.976p unless noted). */
type Media = "h264 1920x1080" | "h264 1080x1920" | "prores 1920x1080" | "prores 1080x1920";

export interface Delivery {
  about: string;
  studio: string;
  project: { name: string; filePrefix: string };
  /** The project's assets in Pixwel: name, type, length in seconds. */
  assets: [name: string, type: string, length: number][];
  conventions?: Conventions;
  /** What the team has taught Pixname for this studio. */
  words?: Word[];
  /** What team memory answers for every file, e.g. an earlier mistake on a similar name. */
  team?: { asset: string; similarity: number };
  files: { name: string; media: Media; seconds: number; want: string }[];
}

export const DELIVERIES: Delivery[] = [
  {
    about: "TV, digital and vertical spots with nearly the same name",
    studio: "Focus Features",
    project: { name: "Obsession", filePrefix: "OBSESSION" },
    assets: [
      ["Little Toni's Review GG Nom BP Inde REV 30", "tv-spot.us", 30],
      ["Little Toni's Review GG Nom BP Inde Digital REV 30", "digital-spots", 30],
      ["Little Toni's Review GG Nom BP Inde Digital REV 30 Vertical", "digital-spots", 30],
    ],
    conventions: { zipCollect: true, idCodeTag: true, leftoverTags: true },
    words: [
      { word: "VT", kind: "means", meaning: "Vertical" },
      { word: "8ChSplits", kind: "ignore", meaning: "" },
    ],
    team: { asset: "Little Toni's Review GG Nom BP Inde REV 30", similarity: 0.92 },
    files: [
      {
        name: "FFOB26_5261_LittleTonisReviewGGNomBPIndeREV_Digital_30_Texted_Stereo_2398_H264.mov",
        media: "h264 1920x1080",
        seconds: 30,
        want: "OBSESSION_DIGITAL-SPOTS_LITTLE-TONIS-REVIEW-GG-NOM-BP-INDE-DIGITAL-REV-30_ENG_TXTD_FFOB265261_H264_1080p2398.mov",
      },
      {
        name: "FFOB26_5261_LittleTonisReviewGGNomBPIndeREV_Digital_30_Texted_Stereo_2398_ProRes422HQ.mov",
        media: "prores 1920x1080",
        seconds: 30,
        want: "OBSESSION_DIGITAL-SPOTS_LITTLE-TONIS-REVIEW-GG-NOM-BP-INDE-DIGITAL-REV-30_ENG_TXTD_FFOB265261_PRORES_1080p2398.mov",
      },
      {
        name: "FFOB26_5261_LittleTonisReviewGGNomBPIndeREV_Digital_30_Textless_8ChSplits_2398_ProRes422HQ.mov",
        media: "prores 1920x1080",
        seconds: 30,
        want: "OBSESSION_DIGITAL-SPOTS_LITTLE-TONIS-REVIEW-GG-NOM-BP-INDE-DIGITAL-REV-30_ENG_TXTL_FFOB265261_PRORES_1080p2398.mov",
      },
      {
        name: "FFOB26_5263_LittleTonisReviewGGNomBPIndeREV_Digital_30_VT_Texted_Stereo_2398_H264.mov",
        media: "h264 1080x1920",
        seconds: 30,
        want: "OBSESSION_DIGITAL-SPOTS_LITTLE-TONIS-REVIEW-GG-NOM-BP-INDE-DIGITAL-REV-30-VERTICAL_ENG_TXTD_FFOB265263_H264_1920p2398.mov",
      },
      {
        name: "FFOB26_5263_LittleTonisReviewGGNomBPIndeREV_Digital_30_VT_Texted_Stereo_2398_ProRes422HQ.mov",
        media: "prores 1080x1920",
        seconds: 30,
        want: "OBSESSION_DIGITAL-SPOTS_LITTLE-TONIS-REVIEW-GG-NOM-BP-INDE-DIGITAL-REV-30-VERTICAL_ENG_TXTD_FFOB265263_PRORES_1920p2398.mov",
      },
      {
        name: "FFOB26_5263_LittleTonisReviewGGNomBPIndeREV_Digital_30_VT_Textless_8ChSplits_2398_ProRes422HQ.mov",
        media: "prores 1080x1920",
        seconds: 30,
        want: "OBSESSION_DIGITAL-SPOTS_LITTLE-TONIS-REVIEW-GG-NOM-BP-INDE-DIGITAL-REV-30-VERTICAL_ENG_TXTL_FFOB265263_PRORES_1920p2398.mov",
      },
    ],
  },
  {
    about: "an endcard line kept as a tag",
    studio: "Focus Features",
    project: { name: "Sense and Sensibility", filePrefix: "SENSEANDSENSIBILITY" },
    assets: [
      ["For Love Review Digital 30", "digital-spots", 30],
      ["Ambition Digital 53 Vertical", "digital-spots", 53],
      ["Ambition TV 30", "tv-spot.us", 30],
    ],
    conventions: { idCodeTag: true, leftoverTags: true },
    files: [
      {
        name: "FFSS26_5083_ForLoveReview_Digital_30_OnlyITThisFri_Texted_Stereo_2398_ProRes422HQ.mov",
        media: "prores 1920x1080",
        seconds: 30,
        want: "SENSEANDSENSIBILITY_DIGITAL-SPOTS_FOR-LOVE-REVIEW-DIGITAL-30_ENG_TXTD_FFSS265083_ONLYITTHISFRI_PRORES_1080p2398.mov",
      },
    ],
  },
];
