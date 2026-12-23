# Pixname

Desktop app (Tauri 2, `src/` and `src-tauri/`) that renames vendors' media files to the Pixwel standard, and its
team service (`service/`, Next.js on Vercel). See `README.md` and `service/README.md`.

## Checks

- App: `npm test` and `npx tsc --noEmit`
- Service, in `service/`: `npm test` and `npm run typecheck`

## Every fix leaves a test

- **A file named or matched wrong:** first add its real name and the name we want to
  `src/lib/__tests__/deliveries.ts`, and see it fail. Those cases run through the app's real store in memory; no media
  files are needed, only the codec, frame size and length.
- **Anything else:** a small test next to the code that broke.
- Don't change a delivery's wanted name to make a test pass, unless the person who asked for it wants it different.

## General rules over special cases

- What a vendor's word means ("VT" is Vertical) is vocabulary, taught in the app (`src/lib/vocabulary.ts`), not code.
- Matching code should work from the names and assets it's given, never from one studio's or title's words.
