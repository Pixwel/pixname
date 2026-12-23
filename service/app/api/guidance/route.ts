// GET /api/guidance                                       → { builtIn: { role, answer, defaultGuidance }, notes: [...] }
// PUT /api/guidance { scope, targetId, targetName, text }  anyone: set the AI's guidance for every file, a studio
//                                                          or a project ("" clears it; for every file, back to the default)
import { body, handler, json } from "@/lib/http";
import { ANSWER, DEFAULT_GUIDANCE, listNotes, ROLE, SetRequest, setNote } from "@/lib/guidance";

export const GET = handler(async (_request, caller) =>
  json({ builtIn: { role: ROLE, answer: ANSWER, defaultGuidance: DEFAULT_GUIDANCE }, notes: await listNotes(caller) }),
);

export const PUT = handler(async (request, caller) => {
  await setNote(caller, await body(request, (v) => SetRequest.parse(v)));
  return json({ ok: true });
});
