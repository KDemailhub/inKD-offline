# inKD

inKD is a multi-tenant course creation, presentation, podcast and knowledge platform.
It combines a 3D space of courses, planets and pages, a media library with tagging and albums,
podcast narration, an AI knowledge assistant, and role-based administration.

## Modules

- **Course editor** — courses, topics, rich text content, templates, revisions and undo/redo.
- **3D Space** — courses as galaxies, topics as slides placed freely in 3D around models and media.
- **Media library** — uploads, folders, tags, albums, deduplication, EXIF metadata, soft delete.
- **Presenter** — flies through a course in 3D, with drawing, spotlight, laser and a stand-alone file for any browser. The older flat formats (regular slides, cinematic canvas) are put away and can be switched on again by an administrator.
- **Podcast** — narrated topic playback with linked media and watermarking.
- **Gallery** — album slideshows and media browsing.
- **Administration** — tenants, users, roles, access scopes, watermarks, email templates, telemetry.

## Offline edition

This branch runs as a Windows desktop application. The interface, server, database,
media storage and AI all run on the computer. No internet connection is needed.

| Part | Runs as |
| --- | --- |
| Window | Electron |
| Server | The Express app in `server.ts`, reachable from this computer only |
| Database | PGlite (Postgres stored in a folder) |
| Media | Ordinary files on disk |
| AI | Qwen3-4B through node-llama-cpp |
| Scanned PDFs | Windows' built-in text recognition |
| Narration | Voices installed in Windows |

### 3D lessons

Upload a `.zip` with an `index.html` inside (or a single `.html` file) in the Media Library
and it becomes a 3D lesson. Everything the lesson needs must be in the file; one that loads
code from the internet is refused. An optional `cover.png` becomes its picture. A lesson runs
sealed off from inKD, your data and the internet, and holds still while you draw over it.

### File types

`src/lib/media/acceptedFiles.ts` is the one list of accepted files and refusal messages; every upload
button and drop area uses it. Pictures, video and sound are opened once before they are stored, so a
file this computer cannot play is refused at import. Compressed GLB files (Draco, Meshopt, KTX2) are
unpacked by decoders built into the app (`src/lib/media/loadGltf.ts`).

### 3D Space

The space is stored in the existing `canvas_elements` table (kinds `space-galaxy`, `space-planet`,
`space-slide`, `space-star`, `space-note`), so courses, topics and media keep working as before.
A topic without a stored place gets one automatically. The code is in `src/lib/space` (data) and
`src/components/space` (drawing). Slides close enough to read are live HTML; the rest are pictures.
The offline ZIP export of a presentation stays two-dimensional.

## Access model

The first launch creates the owner account. Everyone signs in with an email address and
an access code issued by the owner or an administrator. Authorisation is role-based
(`super_admin`, `editor`, `media`, `uploader`, `presenter`, `podcast`). Every record
belongs to a tenant, and the local server enforces this.

If the owner's code is lost, close inKD and run `inKD.exe --reset-owner-code`.
Anyone who can use this Windows account can do the same and can read the data folder.

## Your data

Everything is in `%USERPROFILE%\inKD Data`. Uninstalling inKD leaves it in place.
Use **File → Back up all data** for a full copy and **File → Restore from backup** to
return to one. Export Data in the account menu saves records only, without media files.

## What still needs the internet

Link previews and embedded web videos or images. Emails are saved in the outbox and
are not sent. Machine translations need review before they are marked ready, Hindi above all.

## Development

```sh
npm install
npm run app    # build and open the desktop app
npm run dist   # build the installer into release/
npm test       # unit tests
```

Put `Qwen3-4B-Q4_K_M.gguf` in `models/` for the AI features. To install on a
computer, keep a `models` folder with that file next to the setup program.
`INKD_DATA_DIR`, `INKD_MODEL_DIR` and `PORT` override the defaults.
`e2e/offline-api.ts` and `e2e/offline-ai.ts` test a running copy. Use them only with
an empty `INKD_DATA_DIR`.
