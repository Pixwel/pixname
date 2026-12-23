// Drops each delivery's files into the app's real store, with only the Tauri backend, Pixwel and the
// Pixname service faked in memory: project guessing, team memory, vocabulary and naming all run.
import { mockIPC } from "@tauri-apps/api/mocks";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DELIVERIES, type Delivery } from "./deliveries";

const slugOf = (name: string) => name.toLowerCase().replace(/'/g, "").replace(/[^a-z0-9]+/g, "-");

function probeOf({ media, seconds }: Delivery["files"][number]) {
  const [codec, size] = media.split(" ");
  const [width, height] = size.split("x").map(Number);
  const rate = "24000/1001";
  return {
    errors: [],
    ffprobe: {
      streams: [{ codec_type: "video", codec_name: codec, width, height, sample_aspect_ratio: "1:1", avg_frame_rate: rate, r_frame_rate: rate, field_order: "progressive" }],
      format: { format_name: "mov,mp4", duration: String(seconds) },
    },
  };
}

function fakeBackend(d: Delivery) {
  const target = { scope: "studio", targetId: "studio", targetName: d.studio, updatedBy: "x", at: 0 };
  const assets = d.assets.map(([name, type, length]) => ({ _id: name, name, slug: slugOf(name), type, length, mediaType: "video", project: "project" }));
  let words = (d.words ?? []).map((w) => ({ ...target, ...w }));
  const settings = { environment: "staging", token: "t", serviceUrl: "https://service.example", aiMatching: true };

  const service: Record<string, (body: any, method: string) => unknown> = {
    "api/health": () => ({ ok: true, env: "staging", ai: false, model: "" }),
    "api/codes": () => ({ codes: {} }),
    "api/rules": () => ({ rules: [] }),
    "api/expected": () => ({ assets: [] }),
    "api/conventions": () => ({ conventions: d.conventions ? [{ ...target, values: d.conventions }] : [] }),
    "api/vocabulary": (body, method) => {
      if (method === "PUT") words = [...words, { ...target, ...body }];
      return { words };
    },
    "api/resolutions/lookup": ({ names }: { names: string[] }) => ({
      matches: names.map((name) => (d.team ? { name, projectId: "project", assetId: d.team.asset, similarity: d.team.similarity, votes: 3, people: 1, example: null } : null)),
    }),
    "api/activity/seen": ({ files }: { files: unknown[] }) => ({ matches: files.map(() => null) }),
  };
  const pixwel: Record<string, unknown> = {
    projects: [
      { _id: "project", slug: slugOf(d.project.name), studio: "studio", ...d.project },
      { _id: "other", name: "Moonlit Harbor", slug: "moonlit-harbor", filePrefix: "MOONLITHARBOR", studio: "studio" },
    ],
    studios: [{ _id: "studio", name: d.studio }],
  };

  mockIPC((cmd, args: any) => {
    if (cmd === "plugin:store|load") return 1;
    if (cmd === "plugin:store|get") return args.key === "settings" ? [settings, true] : [null, false];
    if (cmd === "api_get") {
      if (args.path !== "assets") return pixwel[args.path] ?? [];
      const { q, project } = Object.fromEntries(args.query);
      return assets.filter((a) => (q ? a.name.toLowerCase().includes(q.toLowerCase()) : project === "project"));
    }
    if (cmd === "service_request") {
      if (!service[args.path]) throw new Error(`Unexpected service call: ${args.path}`);
      return service[args.path](args.body, args.method);
    }
    if (cmd === "expand_paths") return args.paths.map((path: string) => ({ path, name: path.slice(3), dir: "/x", size: 1, relDirs: [] }));
    if (cmd === "probe_file") return probeOf(d.files.find((f) => `/x/${f.name}` === args.path)!);
    if (cmd === "tool_status") return {};
    return null;
  });
}

/** A fresh app connected to the fake backend. */
async function start(d: Delivery) {
  fakeBackend(d);
  const { useStore } = await import("../../store");
  const { buildRows } = await import("../../useProposals");
  await useStore.getState().init();
  await vi.waitFor(() => {
    const s = useStore.getState();
    expect(s.service.status).toBe("ready");
    expect(s.vocabulary).toHaveLength(d.words?.length ?? 0);
    expect(s.conventions).toHaveLength(d.conventions ? 1 : 0);
  });
  const names = () => Object.fromEntries(buildRows(useStore.getState()).map((r) => [r.item.file.name, r.proposal.error ?? r.proposal.name]));
  return { app: useStore, names, drop: () => useStore.getState().addPaths(d.files.map((f) => `/x/${f.name}`), {}) };
}

const wanted = (d: Delivery) => Object.fromEntries(d.files.map((f) => [f.name, f.want]));

describe("deliveries", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubGlobal("window", globalThis);
    vi.spyOn(console, "info").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  it.each(DELIVERIES.map((d) => [`${d.project.name}: ${d.about}`, d] as const))("%s", async (_, d) => {
    const { names, drop } = await start(d);
    await drop();
    expect(names()).toEqual(wanted(d));
  });

  it("fixes files already in the list when a word is taught", async () => {
    const d = DELIVERIES[0];
    const { app, names, drop } = await start({ ...d, words: [] });
    await drop();
    expect(names()).not.toEqual(wanted(d));
    for (const w of d.words!) await app.getState().setWord({ scope: "studio", targetId: "studio", targetName: d.studio, ...w });
    await vi.waitFor(() => expect(names()).toEqual(wanted(d)));
  });
});
