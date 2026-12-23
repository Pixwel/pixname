// GET /api/guidance/history?scope=…&targetId=…  → { changes: [{ id, text, updatedBy, at }] }, newest first
import { z } from "zod";
import { handler, json } from "@/lib/http";
import { HttpError } from "@/lib/pixwel";
import { noteHistory } from "@/lib/guidance";

const Query = z.object({ scope: z.enum(["global", "studio", "project"]), targetId: z.string().max(64).default("") });

export const GET = handler(async (request, caller) => {
  const params = new URL(request.url).searchParams;
  const query = Query.safeParse({ scope: params.get("scope"), targetId: params.get("targetId") ?? "" });
  if (!query.success) throw new HttpError(400, "Expected scope=global|studio|project and a targetId");
  const { scope, targetId } = query.data;
  return json({ changes: await noteHistory(caller, scope, targetId) });
});
