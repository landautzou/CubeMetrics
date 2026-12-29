# Public app plan

**Goal:** make CubeMetrics ready for other people. Each step is one pull request that the owner merges.

The decisions come from the owner's interview on 2026-12-25. The drafts are on the "CubeMetrics menu and digits draft" canvas.

Steps 1 to 6 are built. Step 7 is next. Before you build a step, add its task list to this file: the files, the names other code will use, and the tests.

## Steps

| Step | What                                     | State                                                                          |
| ---- | ---------------------------------------- | ------------------------------------------------------------------------------ |
| 1    | Menu, digits, licence and Credits        | Built in PR 42                                                                 |
| 2    | Full backup, offline use and install     | Built in PR 43                                                                 |
| 3    | Appearance tab                           | Built in PR 44. Glass was rebuilt twice on 2026-12-28                          |
| 4    | Camera picker                            | Built in PR 47. The Mac steps wait for the owner's Mac, around 2027-01-15      |
| 5    | Trainer                                  | Built in PR 49, changed after use in PR 52 and on 2026-12-28                   |
| 6    | Recap                                    | Built in PR 55                                                                 |
| 7    | Phone camera by QR code                  | Needs a video quality test, a clickable draft and the owner's Supabase project |
| 8    | Accounts and sync                        | Needs the owner's Supabase project                                             |
| 9    | "How does this work"                     | Needs steps 5 to 8, so that it shows the final screens                         |
| 10   | Friends test it, then solves can be sent | Needs step 8                                                                   |
| 11   | Timer for phones and tablets             | Needs the computer version to be finished                                      |
| -    | Colour-blind support                     | Later, no date                                                                 |
| -    | Slow cameras, around 20 fps              | Later, no date. The owner put it off on 2026-12-28                             |

The owner dropped WCA linking and Bluetooth cubes. Other languages are not planned for now.

## Rules for every step

- The owner merges the pull requests in order. Every pull request targets `main`.
- `npm run check` passes on GitHub before a merge.
- With untouched settings, the page keeps its current look.
- Corners are square in the Flat style. Do not use Inter, IBM Plex or another font the owner called AI-looking.
- The menu lists only items that work.
- Nothing new uses the graphics card while the reader is reading the cube.
- Credits lists every borrowed font, icon set, model, library and algorithm list.

## Still to try on steps 1 to 6

The tests do not cover these. The owner tries them at the desk.

- [x] Pick your own colours and fonts in Settings → Appearance.
- [ ] Use the new Glass with the real camera on, and check that solves are still read.
- [ ] Analyse a solve with the internet off, after two visits with the camera on.
- [ ] Install the app from ☰ → Help → Install app.
- [x] Pick another camera in ☰ → Camera → Set up camera, then pull its cable out.
- [ ] Use an Android phone as the camera, both ways. The owner has no Android phone, so this needs a tester.
- [ ] Train a PLL, an OLL, a last pair and a cross with the camera on, scrambled with yellow on top and green in front. After each try the page shows the turns the camera saw.
- [ ] Train with the hands-free timer.
- [x] Open the recap after a day of solves with the camera on, and check its losses against the solves it links to.
- [x] Scramble with the camera on, and see whether the scramble check is right.
- [ ] Practice one list, then open another, and mark and undo cases there.

## Next steps

### Step 7: phone camera by QR code

- `docs/research/iphone-to-windows.md` compares the ways to use an iPhone with Windows. It suggests a first test on a real iPhone with VDO.Ninja, which needs no code.
- Test the video quality first. Send old recordings through the same kind of video link and count how many solves are still read correctly.
- The user scans a QR code, and the phone sends its video straight to the computer.
- Supabase connects the two devices. The video does not pass through it.

### Step 8: accounts and sync

- The timer works without an account. Google sign-in, through Supabase, syncs solves, analysis and settings. Videos stay on the computer.
- At the first sign-in, the solves on the computer join the account and duplicates are skipped.
- The app saves a backup file before the first sync.
- A deleted solve is deleted on every computer.
- This step adds a privacy page and a "delete my data" button.

### Step 9: "How does this work"

A short tour in the menu shows one of the owner's solves. It uses the moves and times, with no video.

### Step 10: friends test it

- The owner finds the testers.
- After the test, add "Send this solve to improve the reader". It sends cropped pictures of the cube, and only when the user presses it.

### Step 11: phones and tablets

Build a timer layout for small screens.

### Later: colour-blind support

Put letters on the cube net, and add cues that do not depend on red and green.

## What steps 1 to 6 built

### Step 1: menu, digits, licence and Credits

- `src/viz/Menu.tsx` draws Practice, the groups Camera, Your data and Help, and Settings. One group is open at a time.
- The digits are DSEG7 Classic Bold, narrowed by `tools/digits-font/make_digits.py` to the size of the old ones. The licence of the old digits is unknown.
- CubeMetrics is under GPL-3.0. `src/viz/Credits.tsx` lists the borrowed work.
- ☰ → Camera → Set up camera has two tabs, Camera and Hands-free. If the hands-free timer is off, its tab has a "Turn on" button.
- A notice goes away after three minutes. One that says something was not saved stays until it is closed.

### Step 2: full backup, offline use and install

- `src/formats/backup.ts` writes and reads the file. It holds solves, analysis and settings, with no video.
- `src/app/useTransfer.ts` imports it. An empty list gets everything back unchanged. A list with solves gets only the missing ones, and nothing in it is overwritten.
- A solve without an analysis gets the one from the file. The app asks before it replaces the settings.
- `tools/offline/` writes a service worker into the build. The timer opens offline after one visit. The reader's files are kept from the second visit with the camera on.
- A new version waits until no tab uses the old one.

### Step 3: Appearance tab

- `src/settings/look.ts` turns the settings into the CSS variables that `src/app/app.css` uses.
- Links and averages have a contrast of at least 4.5 to 1, or 7 to 1 over a picture. The app makes an accent colour lighter or darker until it reaches that.
- `src/app/useLook.ts` keeps the user's own picture and font in the browser's private file storage. They are not in a backup. If one is missing, the app returns to the built-in look and says so.
- Glass was rebuilt again after the owner chose a prototype on 2026-12-28. The first two versions were too white, over a pale pattern, with panels from edge to edge.
- `src/platform/glass.ts` gives each panel its own SVG filter, used as a `backdrop-filter`. The filter bends whatever is really behind the panel, so menus and windows bend the page under them. The look follows [Liquid Glass JS](https://github.com/dashersw/liquid-glass-js), which the owner chose.
- Only Chrome, Edge and Brave can use such a filter. Other browsers blur instead.
- Glass always has a photo behind it and white text. Each panel, and the place behind the time, is darkened only as far as white text needs there.
- Pieces over 40,000 pixels bend all colours together. Splitting the colours there as well made dragging drop from 100 to about 33 frames a second.
- Measured on 2026-12-28 with a test camera on Intel Arc graphics: waiting used 15% of the graphics chip with Glass and 12% without. While solving there was no difference, because the panels are hidden.

### Step 4: camera picker

- `src/video/cameras.ts` holds what is kept for each camera: the learned position and the wrist places. `src/app/useCameras.ts` saves it.
- What was learned before this step goes to the first default camera that opens.
- `src/app/useCapture.ts` opens the chosen camera. If it is missing or unplugged, it opens the default one, and a notice says so.
- `src/viz/PhoneSteps.tsx` has the steps for Android. They come from Microsoft's and Google's help pages, and nobody has tried them.
- For iPhone it says "Not yet". The Mac steps, for Continuity Camera, are still to be written.

### Step 5: trainer

- The design and the owner's decisions are in [the trainer note](../specs/2026-12-26-trainer-design.md).
- `src/training/` holds the cases, the scramble for each case, the times in solves and the marks. `tools/algorithms/trainer-list.mjs` writes its `algorithms.ts` from the J Perm list: names and moves only.
- `src/app/useTraining.ts` deals out the cases and keeps the tries. `src/viz/CaseList.tsx` draws the tabs, the list and the full-screen list, and `src/viz/Trainer.tsx` the panel. `src/training/ways.ts` compares the moves the user makes with the listed ones.
- `src/tracking/drill.ts` says which step ends a try. The session, the reader and the search are those of the solves.
- The list, the picked cases and the marks are in local storage, `cubemetrics.training`. The marks and the practice times are also in the full backup.
- The recap opens a drill by passing its list and cases to `start` in `useTraining`.

### Step 6: recap

- The design, the owner's decisions and the rules are in [the recap note](../specs/2026-12-26-recap-design.md).
- `src/training/recap.ts` holds the rules: `inPeriod`, `stepsSeen` and `recapOf`. The time lost in a step comes from `src/analysis/stepCost.ts`. It returns figures and kinds, never sentences.
- `src/app/useRecap.ts` reads the saved analyses while the page is open. `src/viz/Recap.tsx` writes the sentences and draws the page.
- Tests: the rules in `recap.test.ts`, and the page, its links, the drill and the keys in `App.test.tsx`.
