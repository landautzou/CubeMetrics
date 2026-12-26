# Public app: roadmap, and plan for steps 1 to 3

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make CubeMetrics ready for other people, one merged pull request at a time.

**Architecture:** Everything stays in the browser until step 8. Pure rules go in the domain folders, browser access in `platform/`, drawing in `viz/`, and `app/` joins them, as the README's layout rules ask.

**Tech stack:** React 19, Vite 8, TypeScript 7, Vitest 5. No new runtime dependency in steps 1 to 3.

**Spec:** the owner's interview of 2026-12-25, recorded in the roadmap below. Drafts: the "CubeMetrics menu and digits draft" canvas.

## Roadmap

| Step  | What                                                              | Decided                                                                                                                                                                                                               | Waits on                                                                                                                                         |
| ----- | ----------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1     | New ☰ menu, free digits, GPL-3.0, Credits                        | Menu A; digits A                                                                                                                                                                                                      |                                                                                                                                                  |
| 2     | Full backup file; install and offline use                         | One file with times, analysis and settings, no video                                                                                                                                                                  |                                                                                                                                                  |
| 3     | Appearance tab                                                    | Light, dark or match the computer; accent; 4 text fonts or your own; background picture with dimming; Flat or Glass. No colour-blind support yet                                                                      |                                                                                                                                                  |
| 4     | Camera picker, with instructions for each phone and computer pair | iPhone and Mac: Continuity Camera. Android and Windows 11: Phone Link. Android as a USB webcam where the phone offers it. iPhone and Windows: step 7                                                                  | The owner's Mac, about 2027-01-15, for the Mac part only                                                                                         |
| 5     | Trainer                                                           | OLL and PLL cases, last F2L pair, cross in 8 turns or fewer, weak cases, "learning" and "known" marks. Moves only from the J Perm and SpeedCubeDB lists, with credit                                                  | Draft first                                                                                                                                      |
| 6     | Recap button                                                      | Up to 3 things that went well, the 2 biggest time losses, 1 drill that opens in Train. Fixed rules, no AI. Times only without a camera                                                                                | Step 5; draft first                                                                                                                              |
| 7     | Phone camera by QR code                                           | Video goes straight from phone to computer; the phone stands where the webcam would                                                                                                                                   | A quality test: old recordings through the same kind of video link, counting solves still read right; draft first; Supabase for the introduction |
| 8     | Accounts and sync                                                 | Supabase, Google sign-in, timer works without it. Existing solves join the account, duplicates skipped; a backup file is saved before the first sync; deletes reach every computer. Privacy page and "delete my data" | The owner creates the Supabase project                                                                                                           |
| 9     | "How does this work"                                              | Short tour with one of the owner's solves, moves and times only                                                                                                                                                       | Steps 5 to 8, so it shows final screens                                                                                                          |
| 10    | Friends test it, then "Send this solve to improve the reader"     | Cropped cube pictures only; nothing is sent unless pressed                                                                                                                                                            | Step 8                                                                                                                                           |
| 11    | Timer for phones and tablets                                      | After the computer version is done                                                                                                                                                                                    | Step 10                                                                                                                                          |
| Later | Colour-blind support                                              | Letters on the net, cues that do not rely on red and green                                                                                                                                                            |                                                                                                                                                  |

Dropped: WCA linking, Bluetooth cubes, other languages.

## Global constraints

- Each step is its own pull request into `main`, merged in order by the owner.
- `npm run check` passes at every commit that is pushed. No comments in `src/`.
- The page with untouched settings looks as it does today, apart from the menu and the digits.
- Square corners in Flat. No Inter, IBM Plex or other fonts the owner called AI-looking.
- The menu lists only items that work. Practice, Full backup, Account and "How does this work" appear with the step that builds them.
- Nothing new may load the graphics card while the camera is read.

## Review focus

- A backup restored into a browser that already has some of its solves: nothing doubled, nothing overwritten.
- A damaged or foreign file chosen for Import: a clear message, no change.
- A new version published while an old tab is open, or no internet at all: the page still opens and still works.
- An accent colour that would vanish on the chosen background, such as yellow in light mode: the app shifts it until it reads.
- A font or picture file that can't be read, or a browser with no private file storage: a message, and the look stays as it was.

---

## Step 1: menu, digits, licence, Credits (branch `new-menu`)

### Task 1: digits and licence

**Files:** create `LICENSE`, `src/app/fonts/digits.woff2`, `src/app/fonts/digits-OFL.txt`, `tools/digits-font/make_digits.py`; delete `src/app/fonts/lcd.woff`; modify `app.css`, `package.json`, `README.md`, `docs/specs/one-look.md`, `docs/specs/cstimer-ui-and-settings.md`.

**Produces:** the CSS font family `digits`.

- [ ] Make `digits.woff2` from DSEG7 Classic Bold: digits 0.72 em tall from -0.01 em, 0.51 em apart, the same ascent and descent as the old font, named "CubeMetrics Digits" because DSEG is a reserved name.
- [ ] Replace family `lcd` with `digits`; `"license": "GPL-3.0-only"`; remove the "Personal use only" note.
- [ ] Look at the timer, a DNF, a +2, a time over a minute and the solve window in a real browser, before and after.

### Task 2: the menu

**Files:** create `src/viz/Menu.tsx`, `src/viz/Menu.test.tsx`; modify `Topbar.tsx`, `App.tsx`, `App.test.tsx`, `HandsSetup.tsx`, `app.css`.

**Produces:** `Menu({ groups, open, onOpen, onSettings })`, `interface MenuItem { icon: MenuIcon; name: string; state?: string; onPick: () => void }`, `interface MenuGroup { id: string; name: string; icon: MenuIcon; items: MenuItem[] }`.

- [ ] Tests: one group opens at a time and its button says so with `aria-expanded`; a second press closes it; picking an item closes the menu; the camera row reads "Camera is on" with "Turn off"; the menu reopens on the group used last; Hands-free setup is always listed and offers "Turn on hands-free timer" when it is off.
- [ ] Build it from Menu A, starting on Camera.

### Task 3: Credits

**Files:** create `src/viz/Credits.tsx`, `src/viz/Credits.test.tsx`; modify `App.tsx`.

- [ ] Test: Help → Credits names csTimer, DSEG, Schibsted Grotesk, IcoMoon Free, cubing.js, cubevision, ONNX Runtime and React, each with its licence and a link, and links to CubeMetrics' own source.

## Step 2: backup, install, offline (branch `backup-offline`)

### Task 4: the backup file

**Files:** create `src/formats/backup.ts`, `src/formats/backup.test.ts`; modify `filenames.ts`, `localSolves.ts` (export the solve check), `useSolves.ts`, `App.tsx`, `App.test.tsx`.

**Produces:** `writeBackup(b: { savedAt: Date; settings: Settings; solves: StoredSolve[] }): string`, `readBackup(text: string): Backup | null` with `Backup = { settings: Settings | null; solves: { solve: SavedSolve; analysis: AnalysisRecord | null }[]; unreadable: number }`, `backupFilename(d: Date)` giving `cubemetrics_backup_YYYYMMDD_HHMMSS.json`.

- [ ] Tests: a round trip keeps solves, order, comments, marks, analysis and settings; the video reference is left out; one bad solve is counted and skipped; bad analysis keeps its solve; anything else gives `null`.
- [ ] Tests in the app: Your data → Full backup downloads the file; Import accepts it; into an empty browser it comes back exactly; into one with some of the solves only the missing ones are added, and a solve without analysis gets the file's; settings are replaced only after a yes, and only asked about when they differ; a failed write changes nothing.

### Task 5: install and offline

**Files:** create `public/manifest.webmanifest`, `public/icons/*`, `tools/offline/offline.ts`, `tools/offline/worker.js`, `tools/offline/*.test.ts`, `src/platform/install.ts`; modify `vite.config.ts`, `index.html`, `main.tsx`, `App.tsx`.

- [ ] The build writes `offline.js` with the list of built files. It answers `/assets/` files from its copy first, and pages, models and habits from the internet first with its copy as the fallback. It never forces itself on open tabs.
- [ ] Test the worker's rules with a fake cache and network; then, in a real browser on the built site, load once, cut the network, reload, and time a solve with a scramble.
- [ ] Help → Install app, shown only while the browser offers it.

## Step 3: Appearance (branch `appearance`)

### Task 6: the colours

**Files:** create `src/settings/look.ts`, `src/settings/look.test.ts`; modify `settings.ts`, `app.css`.

**Produces:** settings `mode: "light" | "dark" | "system"`, `accent: string`, `textFont: "schibsted" | "hyperlegible" | "zilla" | "overpass" | "own"`, `timerFont: "digits" | "text"`, `background: "none" | "own"`, `dim: number` (0 to 90, 60 to start), `surface: "flat" | "glass"`; `contrast(a, b)`, `readable(accent, ground, need)`.

- [ ] Tests: every offered accent reaches 4.5 to 1 on both grounds after `readable`; yellow on white and navy on the dark ground are shifted; an accent that already reads is left alone; saved values that are not valid fall back one by one; the old `theme` and `cBg` keys are still dropped.
- [ ] Every colour in `app.css` that belongs to the page goes through a variable with a light and a dark value. Colours drawn over video stay.

### Task 7: pictures and fonts of your own

**Files:** create `src/platform/lookFiles.ts`, `src/app/useLook.ts`, `src/app/useLook.test.tsx`; modify `browser.ts`.

- [ ] Tests: a chosen picture or font is kept and is there after a reload; one that can't be read changes nothing and says so; removing it goes back to the built-in look.

### Task 8: the Appearance tab

**Files:** create `src/viz/AppearanceRows.tsx`, `src/viz/AppearanceRows.test.tsx`; modify `OptionDialog.tsx`, `App.tsx`, `app.css`, `README.md`, `docs/specs/one-look.md`.

- [ ] Tests: each control changes its setting; Reset goes back to today's look; Glass has no blur while the camera is on.
- [ ] Look at every screen in light, dark, Glass and with a picture in a real browser.
