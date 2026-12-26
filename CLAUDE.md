# inKD, offline edition

State on 2026-12-26: version 1.9.0. This file is the starting point for anyone, or any Claude session, continuing the work.

## What the app does

inKD is a Windows desktop app for an orthodontic teacher. It creates courses, presents them in a 3D space,
plays them as a podcast and answers questions from them. Everything runs on the laptop, without internet.
It began as a Lovable / Google AI Studio web app and was rebuilt to run offline.

Four sections, plus Users and Admin inside the settings menu:

- **Create**: courses, topics and pages; templates, undo, Tidy pages, podcast script, own voice.
- **Library**: pictures, video, sound, 3D models, 3D lessons, documents, albums.
- **Present**: course covers, "Continue where you left off", the 3D space with drawing, laser and spotlight.
- **Listen**: podcast in a computer voice or the author's own recorded voice.
- **Ask KD**: answers only from the person's own pages and shows which pages it used.

## How to run it

To use it: run `inKD-Setup-1.9.0.exe` with a `models` folder holding `Qwen3-4B-Q4_K_M.gguf` beside it.
The installer and model are not in this repository (see "Not in this repository").

To develop it (Windows x64, Git, Node.js; last used with Node 26.15.1):

```sh
npm ci          # exact versions from package-lock.json; bun.lock is a leftover, do not use bun
npm run app     # build and open the desktop app
npm run dist    # build the installer into release/
```

- Put `Qwen3-4B-Q4_K_M.gguf` in `models/` for the AI features. Without it everything else works.
- `INKD_DATA_DIR` points the app at another library. **Always set it to a test folder while developing**;
  without it the app opens the real library in `%USERPROFILE%\inKD Data`.
- `INKD_MODEL_DIR` and `PORT` override the other defaults. The installed app uses port 47615.
- Use a short folder path such as `C:\inkd`; Windows still has trouble with very long paths.

### Tests

```sh
npm test                               # everything that runs in vitest
npx tsc --noEmit -p tsconfig.app.json  # 14 known errors; more than 14 means something new broke
```

Five files use Node's own test runner, so `npm test` lists them as failed with "No test suite found".
That is expected. Run them like this:

```sh
node --test src/lib/uxCraft.test.ts src/server/accessCode.test.ts src/server/rbac.test.ts
npx esbuild src/lib/authFetchGuard.test.ts --bundle --platform=node --format=esm --alias:@=./src --outfile=release/t1.mjs && node --test release/t1.mjs
npx esbuild src/lib/mediaOptimize.test.ts --bundle --platform=node --format=esm --alias:@=./src --outfile=release/t2.mjs && node --test release/t2.mjs
```

`e2e/offline-api.ts` and `e2e/offline-ai.ts` test a running copy; use them only with an empty `INKD_DATA_DIR`.

## Where things are

| Path | What |
| --- | --- |
| `electron/main.mjs` | Window, menu, backup and restore, microphone permission (never the camera) |
| `server.ts`, `src/server/` | Local Express server: accounts, database, files, AI, visibility rules |
| `src/db/`, `drizzle/` | Database schema and its migrations, applied at start-up (PGlite) |
| `src/components/space/`, `src/lib/space/` | 3D space: drawing and data |
| `src/components/podcast/`, `src/lib/podcast/`, `src/hooks/useNarration.ts` | Listening and own voice |
| `src/lib/ask/passages.ts`, `src/server/functionsRouter.ts` | Ask KD |
| `src/lib/transfer/courseTransfer.ts` | Import and export of courses |
| `src/lib/teach/`, `src/components/handout/`, `src/lib/privacy/` | Teaching tools, PDF handout, names and faces |
| `scripts/skies/` | Makes the painted skies in `public/skies/` |
| `3D lessons/`, `Showcase course/` | Finished lessons, their source, and a sample course (see `docs/WORKSHOP-LESSONS.md`) |

Page settings live in `topics.extras`: `{reveal, minutes, voice}`. Teaching blocks are plain HTML with the
classes `inkd-quiz` and `inkd-compare`. A recording is a library file with `metadata.voice_of`.

`README.md` describes the offline edition. `docs/HANDOVER.md`, `roadmap.md`, `.lovable/` and `supabase/` describe
the **old online version**; keep them for the future cloud work, but do not trust them for how the app works now.

## Finished

- Full offline app: local sign-in, database, media, AI, scanned-PDF reading, narration, backup and restore.
- Import of Lovable exports (course file plus media ZIP), Word files, 3D models and 3D lessons.
- 3D space with planets, weather, painted skies, free placement, museum view, second screen, clicker keys.
- Automatic daily backup, undo for pages, courses, albums, folders and tags.
- 1.9.0, four groups the user approved on 2026-12-26:
  1. Room-ready: cover names and faces, warning before presenting, exporting or printing; full-size pictures.
  2. Teaching tools: point by point, before and after, question with answer, page time, PDF handout.
  3. One simpler app: four sections, editing inside the 3D space, course covers.
  4. Own voice: record page by page, with the computer voice always available.
- Ask KD rewritten: it used to search only part of the pages and could give a wrong clinical answer.

## Pending, in this order

1. **The user tries 1.9.0 and reports what feels wrong. Fix that; add nothing new.** Fix lost work or a
   stopped presentation first, then look and feel.
2. Never tried on real equipment: the 1.9.0 installer itself, a real microphone (only a sound file), a clicker, a projector.
3. Library scrolling speed was slow in 1.8.1 (about 43 ms a frame) and has not been measured again.
4. The user has not yet confirmed the intrusion-bend settings in the wire-length lesson.
5. Optional, only if asked: a stronger offline AI (Gemma 4 was discussed; not tested, the chat format in
   `src/server/localAi.ts` is Qwen's, and reading pictures needs extra work).
6. **Cloud version, last**, only once the user says the laptop version feels finished. It should suit Google
   AI Studio. The Windows name-and-face finder and the local AI need replacing there, and patient pictures
   would leave the laptop, so that has to be decided first.

## Rules the user set

- Simple, premium, swift, never cartoon-like, no clutter. Every addition must keep creating content easy.
- "Tidy pages" must never change words. PowerPoint import stays out.
- Regular slides, Cinematic and the flat podcast stay hidden; Admin has the switch "Older formats".
- Deleting media keeps its Access Code question; everything else uses Undo.
- Up and Down jump to the next page on purpose; right arrow, Space and clicker keys go point by point.
- Patient material stays on the laptop. Never commit it, never put a patient's name in a reply, log or test.
- Never commit passwords, keys, `.env` files, the library, or its `secret.key`. `.gitignore` blocks these.
- Ask before downloading models or pictures (file, source, size), and before publishing anything.
- This project is the app only; workshop content is made in a separate thread.
- Interface standard, two private pages in the user's Claude account:
  https://claude.ai/artifact/RTeSLXYJRZKvpmTY95616a and https://claude.ai/artifact/Qz1kTq3aRQnS2MDQK3AXTL

## Lessons that cost time

- **Speed:** the old laptop has Intel UHD graphics. Live CSS blur or frosted glass above the moving sky drops it
  to about 10 fps. Skies are painted beforehand and only sampled. Measure fps after every visual change.
- **Keys:** a window key listener registered anew on each render loses key presses. Use `useWindowKeys`, and
  check `shouldIgnoreShortcut` in every key handler.
- **Lessons in frames:** an iframe that is moved in the page restarts, so waiting lessons keep a fixed order.
- **Windows folders:** a folder cannot be moved while a file in it is open; see `electron/moveWhenFree.mjs`.
- **First flight:** `src/components/space/warm.ts` prepares 3D effects in pauses. Measure with an empty graphics
  cache, or the hitch hides.
- **Ask KD:** search every page the person may see and answer only from those passages.

## Not in this repository

- The library: `%USERPROFILE%\inKD Data` and any backups. It may hold patient material.
- The Lovable export: `courseminds-export-2026-12-24.json` and `bucket-media-files-20261225T060256Z-1-001.zip`.
  Import both together with settings menu → Import Data.
- `inKD-Setup-1.9.0.exe` (can be rebuilt with `npm run dist`) and `Qwen3-4B-Q4_K_M.gguf` (2.5 GB).
- `public/samples/Dr_Kartik_Voice.mp3` and four old screenshots in `public/assets/aistudio/`: not used by the app;
  one screenshot shows a preview token and nobody has listened through the recording.
- The earlier history, which stays in the public repository `KDemailhub/AISedukdprez`. It contains a Google
  (Firebase) key in `firebase-applet-config.json`, so this repository starts with a clean history. Do not merge the two.
