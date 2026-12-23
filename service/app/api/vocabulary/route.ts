// GET    /api/vocabulary                                                        → { words: [...] }
// PUT    /api/vocabulary { scope, targetId, targetName, word, kind, meaning }  anyone: teach or change a word
// DELETE /api/vocabulary { scope, targetId, word }                             anyone: forget it
import { body, handler, json } from "@/lib/http";
import { listWords, RemoveRequest, removeWord, setWord, WordRequest } from "@/lib/vocabulary";

export const GET = handler(async (_request, caller) => json({ words: await listWords(caller) }));

export const PUT = handler(async (request, caller) => {
  await setWord(caller, await body(request, (v) => WordRequest.parse(v)));
  return json({ ok: true });
});

export const DELETE = handler(async (request, caller) => {
  await removeWord(caller, await body(request, (v) => RemoveRequest.parse(v)));
  return json({ ok: true });
});
