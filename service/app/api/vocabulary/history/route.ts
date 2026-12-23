// GET /api/vocabulary/history → { changes: [{ id, word, kind, meaning, removed, updatedBy, at, … }] }, newest first
import { handler, json } from "@/lib/http";
import { wordHistory } from "@/lib/vocabulary";

export const GET = handler(async (_request, caller) => json({ changes: await wordHistory(caller) }));
