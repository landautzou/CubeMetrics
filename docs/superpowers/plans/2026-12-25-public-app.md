# Public app plan

**Goal:** make CubeMetrics ready for other people. Each step is one pull request that the owner merges.

The decisions come from the owner's interview on 2026-12-25. The drafts are on the "CubeMetrics menu and digits draft" canvas.

Steps 1 to 7 are built. Step 8 is next. Before you build a step, add its task list to this file: the files, the names other code will use, and the tests.

## Steps

| Step | What                                     | State                                                                     |
| ---- | ---------------------------------------- | ------------------------------------------------------------------------- |
| 1    | Menu, digits, licence and Credits        | Built in PR 42                                                            |
| 2    | Full backup, offline use and install     | Built in PR 43                                                            |
| 3    | Appearance tab                           | Built in PR 44. Glass was removed on 2026-12-31                           |
| 4    | Camera picker                            | Built in PR 47. The Mac steps wait for the owner's Mac, around 2027-01-15 |
| 5    | Trainer                                  | Built in PR 49, changed after use in PR 52 and on 2026-12-28              |
| 6    | Recap                                    | Built in PR 55                                                            |
| 7    | Phone camera by QR code                  | Built on 2026-12-31. Shows once the owner's Supabase project is set up    |
| 8    | Accounts and sync                        | Built on 2026-12-31. Shows once the owner's Supabase project is set up    |
| 9    | "How does this work"                     | Needs steps 5 to 8, so that it shows the final screens                    |
| 10   | Friends test it, then solves can be sent | Needs step 8                                                              |
| 11   | Timer for phones and tablets             | Needs the computer version to be finished                                 |
| 12   | 1v1 races against people who are online  | Needs step 8. Best after step 10, when there are people to race           |
| -    | Colour-blind support                     | Later, no date                                                            |
| -    | Slow cameras, around 20 fps              | Later, no date. The owner put it off on 2026-12-28                        |

The owner dropped WCA linking and Bluetooth cubes. Other languages are not planned for now.

## Rules for every step

- The owner merges the pull requests in order. Every pull request targets `main`.
- `npm run check` passes on GitHub before a merge.
- With untouched settings, the page keeps its current look.
- Corners are square. The owner had the Glass style removed, so do not bring it back. Do not use Inter, IBM Plex or another font the owner called AI-looking.
- The menu lists only items that work.
- Nothing new uses the graphics card while the reader is reading the cube.
- Credits lists every borrowed font, icon set, model, library and algorithm list.

## Still to try on steps 1 to 7

The tests do not cover these. The owner tries them at the desk.

- [x] Pick your own colours and fonts in Settings → Appearance.
- [ ] Analyse a solve with the internet off, after two visits with the camera on.
- [ ] Install the app from ☰ → Help → Install app.
- [x] Pick another camera in ☰ → Camera → Set up camera, then pull its cable out.
- [ ] Use an Android phone as the camera, both ways. The owner has no Android phone, so this needs a tester.
- [ ] Train a PLL, an OLL, a last pair and a cross with the camera on, scrambled with yellow on top and green in front. After each try the page shows the turns the camera saw.
- [ ] Train with the hands-free timer.
- [x] Open the recap after a day of solves with the camera on, and check its losses against the solves it links to.
- [x] Scramble with the camera on, and see whether the scramble check is right.
- [ ] Set up the Supabase project from `docs/server.md`, then use an iPhone as the camera: connect it, check the camera, and time a solve.
- [ ] Sign in with Google on two computers, and see the same solves, settings and practice on both.
- [ ] Lock the phone in the middle, open its page again, and see that the picture comes back.
- [ ] Teach the hands-free timer with the phone standing upright.
- [ ] Practice one list, then open another, and mark and undo cases there.

## Next steps

### Step 8: accounts and sync

- The timer works without an account. Google sign-in, through Supabase, syncs solves, analysis and settings. Videos stay on the computer.
- At the first sign-in, the solves on the computer join the account and duplicates are skipped.
- The app saves a backup file before the first sync.
- A deleted solve is deleted on every computer.
- This step adds a privacy page and a "delete my data" button.

How it is built:

- `supabase/schema.sql` makes the tables and the rules that show people only their own rows. `tools/server/schema.test.ts` runs it in a small Postgres (PGlite) and tries to break those rules.
- `src/sync/` decides what to send, take and delete. It is pure, and its tests let three computers change solves in random order and end up alike.
- `src/app/useAccount.ts` syncs on sign-in, 4 seconds after a change, when the window comes back, and every 5 minutes. It never starts while the timer runs.
- `src/platform/account.ts` talks to Supabase. Without the two settings from `docs/server.md`, the menu does not show Account.
- Settings about the camera, the background picture and the text font stay on each computer.
- `docs/server.md` says how two changes to the same solve are settled.

### Step 9: "How does this work"

A short tour in the menu shows one of the owner's solves. It uses the moves and times, with no video.

### Step 10: friends test it

- The owner finds the testers.
- After the test, add "Send this solve to improve the reader". It sends cropped pictures of the cube, and only when the user presses it.

### Step 11: phones and tablets

Build a timer layout for small screens.

### Step 12: 1v1 races

The owner asked for this on 2026-12-31: two people who are online race each other in the app.

- ☰ gets a "1v1" item. It shows how many people are online and looking for a race.
- Two people who are looking are paired. Both get the same scramble, both say they are ready, and each solves on their own timer. The app then shows both times and who won.
- If nobody is online, the page says so and offers a link to send to a friend.
- Supabase Realtime already connects the phone and the computer in step 7. It can also show who is online and pass the times between two people.

The owner still has to decide:

- Does a race need an account, or is a nickname enough?
- Is a race one solve, or the best of several?
- Are people paired with someone of about their own speed, or with whoever is there?
- Do race solves go into the normal solve list?
- Must the camera see the solve, so that a typed or faked time does not count?

### Later: colour-blind support

Put letters on the cube net, and add cues that do not depend on red and green.

## What steps 1 to 7 built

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

### Step 7: phone camera

- `phone.html` is a second page of the site. `src/phone/PhonePage.tsx` draws it, and `src/platform/phoneCamera.ts` opens the camera and keeps the screen on.
- `src/platform/phoneLink.ts` holds both ends of the connection. The phone says it is here every 2 seconds while it is free, and only a computer that wants it answers, so a second window can't take a phone that is in use. `src/video/phone.ts` holds the messages.
- `src/platform/cloud.ts` opens Supabase, only when it is needed. Without the two settings from `docs/server.md` the QR code is not shown.
- The phone turns its pictures itself, because the reader does not look at the turn mark that comes with a video. It asks for 1280×720 at 60 fps and at most 12 Mbit/s.
- The phone is the camera `phone` in the list of cameras. `src/app/usePhone.ts` waits for it when it is chosen and not there. If the phone is found and its picture does not arrive, the app says so and stops trying until the user opens "Use your phone" again.
- A phone stands upright, so the camera check accepts an upright picture, and the wrist boxes have places of their own for it.
- Tested by sending six old 60 fps solves through the page between two browsers on one computer, then reading the recordings. All six read with no wrong turns, the same as the originals. One of three tries of one solve was lost; that recording started blurry and stopped before the last turns. When the browser may shrink the picture to keep its speed, four of the six were lost, so the page tells it to keep the full size.
