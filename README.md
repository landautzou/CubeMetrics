# CubeMetrics

A 3x3 speedcubing timer in the style of csTimer: hold-and-release timing with WCA inspection, solves and averages saved in the browser, and csTimer-compatible exports. What comes next is in [the plan](docs/superpowers/plans/2026-12-25-public-app.md).

## Where data is kept

- **Solves** and each solve's timing record (solve start, inspection start, time, penalty, and room for phase and move data) live in IndexedDB, database `cubemetrics`. The first start after the update moves solves from the old `cubemetrics.solves` local-storage key, checks the count and total time, and only then removes the old key. If that fails, the times stay in local storage and keep working there.
- **Import and export:** ☰ → Your data → Export writes a cstimer file of the times, and ☰ → Your data → Import reads one, from here or from cstimer. Its 3x3 sessions join the list by date, solves already in the list are skipped, and other puzzles are left out. The file holds times, penalties, scrambles and comments, not steps or video.
- **Full backup:** ☰ → Your data → Full backup writes one JSON file with every solve, its analysis and the settings, but no video. Import takes it back: exactly as it was into an empty list, or only what is missing into a list with solves. The settings are replaced only after a second question.
- **Offline:** a production build keeps a copy of itself in the browser through a service worker (`tools/offline/`), so the timer opens without internet after one visit. The cube reader's models and runtime are kept once a visit has loaded them through that copy, so from the second visit with the camera on. A new version is stored beside the old one and takes over when no tab uses the old one. ☰ → Help → Install app shows when the browser can install it.
- **Appearance:** Settings → appearance sets light or dark mode, the accent colour, the text font, the timer digits and a background picture. `src/settings/look.ts` turns the choices into the CSS variables that `app.css` uses. Your own picture (made at most 2,560 px wide) and font are kept in the private file system and never leave the computer, so a full backup does not hold them.
- **Phone as the camera:** ☰ → Camera → Set up camera → Use your phone shows a QR code. It opens `phone.html` on the phone, which sends its camera to the computer over WebRTC. Supabase Realtime only passes the few messages that connect the two; the picture never goes through it. The code is random, is kept in local storage and stays the same, so a phone paired once finds the computer again. This needs a Supabase project: see [docs/server.md](docs/server.md). Without one, the page leaves the QR code out.
- **Saved video** lives in the origin-private file system (OPFS), folder `videos/`, written by a worker. Nothing is saved unless you press Save. Webcam footage of each solve is held in memory, with a "Keep this solve's video?" bar over the feed, and is dropped when the next solve starts. A solve's popup can attach a video file: once it passes the 30 / 60 fps check it gets the same Save bar, and is dropped the same way if not saved. The popup also downloads or deletes a saved video. Saved video is capped by Settings → video (default 5 GB).
- **Settings** stay in local storage.
- **Training** (☰ → Practice) keeps the picked cases, the "learning" and "known" marks, the practice times, the Show moves switch and the moves of your last tries at each case in local storage, `cubemetrics.training`. The marks and those moves are in a full backup too. A case solved the same way twice, in solves or in training, shows your moves instead of the listed ones. Training times are not solves: they are gone when the page closes.
- **The recap** (the Recap button under the mean) keeps nothing. It works out its page from the saved solves and their analysis each time it opens. What it says is decided in `src/training/recap.ts`. Lost time is worked out in `src/analysis/stepCost.ts`, for the recap, "Fix first" in the solve window and the gain under the timer alike: it is looking longer than 0.3 s, pauses of half a second or more, and unnecessary turns. Turns that line up the top layer, and an algorithm of your own, do not count as unnecessary. "Your usual" is the mean of the 100 solves before the ones shown.
- **Cameras** have an entry of their own in local storage, `cubemetrics.cameras`: which camera was chosen in ☰ → Camera → Set up camera, and for each camera the learned position and the hands-free wrist places (two boxes and six small grey pictures of the wrists). It stays in this browser and is not in a full backup, because a camera's id means nothing on another computer. If the chosen camera is not connected, the default one is used and a notice says so.
- **Progress** (beside Recap, under the mean) keeps nothing either. It shows the open session's average for each day, week or month, and cross, F2L, OLL and PLL in the solves the camera read. Its headline compares the last 50 solves with the first 50 in the chosen time, or half of them when there are fewer. The rules are in `src/training/overTime.ts`.
- **Sessions:** the box above the statistics switches between lists of solves. Each has its own averages, records and recap. The session is a name on the solve itself (`src/stats/sessions.ts`), so backups, csTimer files and accounts carry it. A solve without a name is in Main. The trainer uses the solves of all sessions.
- **Accounts:** ☰ → Your data → Account signs in with Google. Solves, their analysis, settings and practice are then the same on every computer. The first sync saves a full backup to Downloads. Videos never leave the computer. `public/privacy.html` says what is stored. This needs a Supabase project with `supabase/schema.sql`: see [docs/server.md](docs/server.md). Without one, the menu leaves Account out.
- **First visit:** with no solves yet, a line under the time opens ☰ → Camera → Set up camera. It lists the cameras, says how to use a phone as one, turns the camera on, waits for the cube reader, times it, and checks how the cube is held. ☰ → Camera → Solve analysis has the same check with the files and speed figures.
- **Setup files** (reader and detector models, habits, J Perm list) load by themselves with `npm run dev` and `npm run preview`, on any port and from any worktree beside the main folder. They come from `../cubemetrics-files`, next to the repo and outside git: `reader.onnx`, `detector.onnx`, `habits.json` and `jperm.json`. To use another folder, set the `CUBEMETRICS_FILES` environment variable to its path. A file in `public/` is used before the folder's, and a file picked in ☰ → Camera → Solve analysis is used before both, on that port only. That window says where each file came from. The folder is never part of a build, so that list stays off the public site. The moves the trainer shows are in the app itself, in `src/training/algorithms.ts`.
- The app asks the browser for persistent storage once, and warns only if that first answer is no; Settings → video shows the current answer. Real quota and eviction behaviour need a manual check in each browser.

## Commands

| Command          | What it does                                              |
| ---------------- | --------------------------------------------------------- |
| `npm run dev`    | Start the dev server                                      |
| `npm test`       | Run the tests once                                        |
| `npm run check`  | Format check, lint, type check and tests (the CI command) |
| `npm run format` | Format every file with Prettier                           |
| `npm run build`  | Lint, type check and build to `dist/`                     |

Node 24 (see `.nvmrc`).

## Project layout

Everything lives in `src/`, one folder per concern. Tests sit next to the code they test.

| Folder               | Holds                                                                                                                                                                                                 | May import     |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- |
| `src/timer/`         | Timer state machine and its view. Pure.                                                                                                                                                               | domain folders |
| `src/cube/`          | Cube model: every face, wide, slice and rotation move, pasted-move parsing, recentring, scramble to facelets. Pure.                                                                                   | domain folders |
| `src/stats/`         | Solves, penalties, averages, rounds, personal bests, time formatting, list query. Pure.                                                                                                               | domain folders |
| `src/settings/`      | Setting definitions, defaults, validation, and the look: colours, fonts and readable accents. Pure.                                                                                                   | domain folders |
| `src/formats/`       | csTimer and CSV file formats, round-stats text, export filenames. Pure.                                                                                                                               | domain folders |
| `src/video/`         | Frame-rate measurement, the 30 / 60 fps standard for captured footage, and what is kept for each camera. Pure.                                                                                        | domain folders |
| `src/storage/`       | The `SolveStore` contract, moving old local-storage solves, the saved-video limit, persistence check, and the in-memory store tests use. Pure.                                                        | domain folders |
| `src/sync/`          | What an account sends, takes and deletes, so that all of a person's computers end up alike. Pure.                                                                                                     | domain folders |
| `src/tracking/`      | Recorded sticker readings and the move search that turns them into a solve's moves. Pure.                                                                                                             | domain folders |
| `src/analysis/`      | The live solve analysis: the session state machine from the arm to the saved analysis, the turn-search worker, and the setup files (habits, J Perm list, reader timing).                              | domain folders |
| `src/hands/`         | The hands-free timer (off by default): when a wrist rests in its zone, when the cube lies still, the rules that turn both into ready, start and stop, and learning the zones. Pure.                   | domain folders |
| `src/training/`      | The trainer: the PLL, OLL and last-pair cases with their moves, a scramble for each, the times of the same cases in solves, the marks, what a try is compared with, and the rules of the recap. Pure. | domain folders |
| `src/platform/`      | The `Platform` contract and `createBrowserPlatform()`: clock, storage, scrambles, speech, download, clipboard, fullscreen, camera, video files, recording, and the IndexedDB + OPFS solve store.      | domain folders |
| `src/viz/`           | React components that draw what they are given.                                                                                                                                                       | domain folders |
| `src/app/`           | Screen composition, hooks, saved data (`savedData.ts`), key handling, what the camera panel shows (`cameraView.ts`), fonts.                                                                           | anything       |
| `src/fixtures/`      | Test data copied from csTimer, and sticker readings recorded from the owner's clips (numbers only, no pictures).                                                                                      | —              |
| `src/main.tsx`       | Entry file: creates the browser platform and renders the screen.                                                                                                                                      | anything       |
| `lint/`              | The local oxlint plugin that enforces this layout, and its tests.                                                                                                                                     | —              |
| `tools/readings/`    | Offline Python script that records a clip's sticker readings with cubevision v7 (models not in this repo).                                                                                            | —              |
| `tools/algorithms/`  | Node scripts that fetch the OLL and PLL lists from jperm.net and the F2L list from speedcubedb.com into `clips/` (kept out of git), and write the names and moves the trainer uses.                   | —              |
| `tools/digits-font/` | Python script that makes the timer's digit font from DSEG.                                                                                                                                            | —              |
| `tools/setup-files/` | Vite plugin that serves the setup files to the dev and preview servers from a folder outside the repo.                                                                                                | —              |
| `tools/offline/`     | The service worker, and the Vite plugin that writes it into a build with the list of files to keep.                                                                                                   | —              |
| `tools/training/`    | Offline pipeline that labels frames of exactly recovered solves and fine-tunes a copy of the reader on them, judged on a held-back solve. Everything it writes stays in `clips/`.                     | —              |

The domain folders are `timer`, `cube`, `stats`, `settings`, `formats`, `analysis`, `video`, `storage`, `tracking`, `hands` and `training`.

## Enforced rules

Each rule is enforced by a check, and each check's error message names the fix. When you add a rule, add a row here.

| Rule                                                                                             | Enforced by                                                                   |
| ------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------- |
| Code is formatted by Prettier (print width 120)                                                  | `npm run format:check`                                                        |
| No likely bugs; React hooks follow the rules of hooks and list their dependencies                | oxlint `correctness` category and `react-hooks/*`                             |
| No `any`, consistent type imports and array types, reasoned `@ts-expect-error` only              | oxlint `typescript/*` rules in `.oxlintrc.json`                               |
| Strict types, including unchecked index access; no Node globals in browser code                  | `tsc` with `tsconfig.json` (src) and `tsconfig.node.json` (lint, vite config) |
| Domain folders import no screen, drawing or browser code, and no React                           | `cubemetrics/layering`                                                        |
| `platform/` imports no screen or drawing code; `viz/` imports no screen or browser code          | `cubemetrics/layering`                                                        |
| cubing.js loads only through `import()` in `src/platform/browser.ts`                             | `cubemetrics/scramble-import`                                                 |
| No comments in `src/` or `lint/`, except suppressions that state their reason                    | `cubemetrics/no-comments`                                                     |
| Tests use the globals (`describe`, `it`, `expect`, `vi`) and never import from `vitest`          | oxlint `no-restricted-imports`                                                |
| Saved solves and settings that fail validation are dropped, and the stored format stays readable | `src/app/savedData.test.ts`, `src/storage/library.test.ts`                    |
| Every setting is in the OPTION dialog, except the camera switch that the ☰ menu sets            | `src/settings/settings.test.ts`                                               |

Exceptions go on the offending line with a reason: `// oxlint-disable-next-line <rule> -- <reason>`.

## Licence and credits

CubeMetrics is under the [GPL-3.0](LICENSE). ☰ → Help → Credits lists the work it is built on, and a new font, icon set, model or library is added there when it is added to the app.

The timer's digits are [DSEG7 Classic Bold](https://github.com/keshikan/DSEG) by keshikan, narrowed by `tools/digits-font/make_digits.py` and under the SIL Open Font License (`src/app/fonts/digits-OFL.txt`). The iconfont is [csTimer](https://github.com/cs0x7f/cstimer)'s, under the GPL-3.0. The camera and film icons in `src/app/fonts/icomoon-camera.woff` are from [IcoMoon Free](https://github.com/Keyamoon/IcoMoon-Free) by Keyamoon, licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
