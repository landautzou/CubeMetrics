# Start and stop the timer with your hands on camera

**Goal:** rest both wrists beside the cube and the timer gets ready. Lift both hands, pick the cube up, and it starts. Put the cube and both hands back down and it stops. The spacebar keeps working.

**First idea, since replaced:** `step()` in `src/timer/timer.ts` already runs on `down` and `up` events that carry their own time. The camera becomes a second sender of those events. The timer's rules, inspection, hold time and colours do not change.

**Status (2026-12-23):** built and merged, off by default. No method passed all of H0's marks, and the owner chose the same day to go ahead with the two recordings already made and no new one. H1's rules were replaced, and H2, H3 and H4 were replaced by what is under "What was built". The owner has since used it at the desk: it works, and it is no longer a trial. The clock used to run on for 0.35 to 0.8 s after the hands landed. It now holds as soon as both wrists are back or the cube is down, and runs on if they leave again. On the two recordings it holds 0.04 s after the landing at the middle, 0.35 s at worst.

## Order and dependencies

| Id  | Change                                              | Waits for | Files                                            |
| --- | --------------------------------------------------- | --------- | ------------------------------------------------ |
| H0  | Recording, and a test of how to recognise a hand    | none      | scratch only, recording in `clips/` (not in git) |
| H1  | Rules that turn hand sightings into `down` and `up` | none      | `src/hands/switch.ts`, since replaced            |

E1, the +2 and DNF check, is described under its own heading. It works with the spacebar and does not wait for the hands.

## What was measured on 2026-12-23

- **The desk is barely in view.** The two project recordings left in Camera Roll (96 s and 22 s, 2560x1440 at 60 fps) show a thin strip of desk along the bottom edge. The solver's forearm covers much of its right side. The camera probably has to tilt down.
- **There is no example of the gesture.** Neither recording shows hands resting on the desk. The other solve recordings were deleted after training. An earlier suggestion to test on saved solve videos therefore does not work.
- **A pixel check looks possible, but is unproven.** The rule "both desk patches changed and still for 150 ms" fired once in each recording. Both times were in the last second, when an arm reached across to stop the recording. It never fired during the turning. The right patch was often covered by the forearm, so this is weak evidence.
- **Checking two patches is cheap.** Copying two patches of about 200x65 pixels out of each 1280x720 frame took 0.3 ms at the median, 0.9 ms at the 99th percentile and 1.5 ms at worst (600 frames, one run, headless Edge, fake camera). It has not been timed on the real camera with the cube reader running.

## Design

### Data

```ts
type PadSight = "hand" | "clear" | "unsure";
interface HandSight {
  at: number;
  left: PadSight;
  right: PadSight;
}

type HandState =
  { phase: "away" } | { phase: "landing"; since: number } | { phase: "resting" } | { phase: "lifting"; since: number };
```

`switch.ts` is a pure function from a state and a `HandSight` to a state and an optional `down` or `up` event. `lifting` exists only after `resting`, so a lift without a rest cannot be expressed.

### Rules

- **Down:** both pads show a still hand for 100 ms. The event carries the time of the first of those frames.
- **Up:** either pad stops showing the hand for 2 frames. The event carries the time of the first of those frames.
- **Unsure:** never causes an event by itself.
- **Hold time:** stays in the timer, using the existing `holdTime` setting.

The clock may run up to 100 ms past the stop on screen before it settles on the saved time. The saved time does not include the wait.

### Time

Use the camera's frame time for both ends, not the time the code ran. Convert it to the app's clock with the smallest gap seen between capture and arrival, as `src/analysis/session.ts` does. The camera's fixed delay then cancels when hands do both the start and the stop. It does not cancel when hands start the solve and a key stops it.

At 60 fps each end can be off by up to one frame (17 ms). At 30 fps it is 33 ms.

### Choosing how to recognise a hand

1. **Learned pads (try first).** Setup stores how each pad looks clear and with a hand on it. Each frame is compared with both. It adds no download and no graphics card work.
2. **MediaPipe Hand Landmarker (only if 1 fails).** `@mediapipe/tasks-vision` 1.5.0 is Apache-2.0 and finds 21 points on a hand. It adds a download and competes with the cube reader for the graphics card. Its speed here has not been measured.

## H0: recording and recogniser test

**Owner's part**

- [ ] Tilt the camera down until both flat hands on the desk and the cube at solving height are all in the picture.
- [ ] Run **Check camera** again, because the learned cube position changes with the camera.
- [ ] Record one video with the Windows Camera app, about 6 minutes, in this order:
  1. The empty desk for 5 seconds.
  2. Both hands down for 1 second, then lift. Repeat 20 times, some of them fast.
  3. Five full solves, each started and stopped with the hands.
  4. Two minutes of scrambling, typing and using the mouse.
  5. The empty desk again, with the room light changed.

**Build (throwaway, in the scratch folder)**

- [ ] Step through the frames and write down the true first frame of every lift and landing.
- [ ] Run learned pads against those labels. Learn from the first 5 touches and score on everything after them.
- [ ] Run MediaPipe on the same frames only if learned pads miss a number below.

**Pass, on the scored part**

- [ ] Every lift and landing is found: 15 test touches and 5 solves.
- [ ] Every edge is within 2 frames of its label.
- [ ] No stop fires during the 5 solves.
- [ ] No more than 1 start fires in the 2 minutes of ordinary use.

**If neither recogniser passes, stop here.** The fallback was a two-key start. The owner refused it on 2026-12-23, so it must not be built.

## H0 results

Two desk recordings were made on 2026-12-23: five solves in the first and three in the second. Settings were chosen on the first recording and scored on the second without changes. The true times are by eye. There is no filmed inspection, and no cube was in view while the owner typed or used the mouse.

**Marks for the methods that use the cube, written before scoring:**

1. All eight solves found.
2. Every start and stop within 34 ms.
3. No stop during a solve.
4. At most one false start in two minutes outside solves, and none from looking at the cube, moving it aside or finishing a scramble.

**Second recording:**

| Method                               | Solves with both ends found | Start error, ms | Stop error, ms | Stops during a solve | Result              |
| ------------------------------------ | --------------------------- | --------------- | -------------- | -------------------- | ------------------- |
| A. Learned pads on the fingers       | 1 of 3                      | -6              | 96             | 0                    | Fails               |
| B. A, with stops moved 67 ms earlier | 1 of 3                      | -6              | 29             | 0                    | Fails               |
| C. MediaPipe hands, corrected        | 1 of 3                      | 8, 8            | -6, 9          | 1                    | Fails               |
| Cube alone, corrected                | 3 of 3                      | 122, -86, 10    | -16, -32, -16  | 0                    | Fails marks 2 and 4 |
| Learned pads on the wrists           | 3 of 3                      | -6, -6, -6      | 0, 0, 32       | 0                    | 10 false readies    |
| Cube and wrist pads together         | 3 of 3                      | -6, -6, -6      | -16, -32, -16  | 0                    | Fails mark 4 only   |

- **Cube rule:** a scrambled cube lying still on the desk is ready. Lifting it 15 pixels starts the clock. Lying still again stops it. If it is put down still scrambled within 3 seconds, the start is cancelled.
- **Why mark 4 fails:** at 46.2 s and 48.5 s the owner slid the cube to another place, and the clock started for 0.5 s each time before it was cancelled. No false time would have been saved. A 25-pixel lift removes one of the two. That was tried after seeing the second recording, so it is not a result.
- **The wrist settings matter.** Two settings were carried over from the first recording. The table shows the one that found every lift there. The other missed one start on the second recording, and that start fell back to the cube, 122 ms late.
- **The second recording is weak evidence.** It had been looked at many times before the cube and wrist methods were scored.
- **Lift labels were corrected.** The second recording's lifts were marked 42 ms later than the first's, and were moved. A, B and C are rescored with the fix.

**From cube to hands.** Over all eight solves the cube leaves the desk 325 ms after the hands do (median, 234 to 442). The hands land 64 ms after the cube (median, 32 to 80). With the first recording's figures, 320 and 48 ms, the time was at most 138 ms wrong. With no correction it was up to 506 ms wrong, and with 0.1 s at each end up to 306 ms. The start gap varies too much for one fixed figure, which is why the wrists are needed.

**What did not help**

- MediaPipe's pose model cannot place the wrists at this camera angle, because the head and upper shoulders are out of view.
- The wrist point of MediaPipe's hand model is lost when the cube hides the hand. It timed 1 of 3 solves.
- Stopping when the cube looks solved is worse than stopping when it lies still. The last unsolved look came 320 to 544 ms before the hands landed.
- In the eight solves filmed with the keyboard, the cube is held the whole time, so there is nothing to start or stop on.

**Cost.** Wrist pads take about 2 ms a frame and need no second model. The cube reader would have to run whenever the timer waits, not only during a solve. That has not been measured.

**What a build would still need**

- A new recording that has not been used for tuning, with inspections, sliding the cube aside, and typing with the cube in view.
- A rule that sliding the cube does not start the clock.
- The clock would first show about 0.35 s plus the reader's delay, and would settle back by 0.2 to 0.45 s plus the same delay after the stop.
- Both corrections as settings, never applied to spacebar solves.

## H1: the rules

Replaced on 2026-12-23 by `src/hands/handsFree.ts`. `switch.ts` was never used and is gone.

- [x] Build `src/hands/switch.ts` test first.
- [x] Unit: a touch and lift gives one `down` and one `up` with the first frame's times. A one-frame flicker gives nothing. One hand alone gives no `down`. `unsure` gives nothing. A gap in the frames gives no `up`.

The live check waits for H0. The code does not.

## E1: +2 or DNF after the stop

Built on 2026-12-23. When the timer stops, the app compares the cube on camera with solved, with every state one turn from solved, and with the state the tracked turns lead to.

- **One turn from solved, half turns included:** the solve becomes a +2.
- **More than one turn:** the solve becomes a DNF.
- **Unsure:** the time is left alone, and one line says "Couldn't tell if this was solved". The check is unsure when the picture is unclear, or when the picture and the tracked turns disagree.
- A notice says what changed. The owner can change the penalty back in the solve's window. A penalty the owner has already changed is never overwritten.
- A solve that already has a +2 from inspection keeps one +2, because the app cannot store a +4. The notice says so.

The rule is `judgeEnding` in `src/tracking/ending.ts`. It uses frames from 50 ms before the stop to 300 ms after it.

**Measured on the 17 recorded solves, with the real turn tracking.** Each solve was scored as solved, as a +2 and as a DNF. The last two were made by relabelling the sticker colours in the readings, so no real +2 or DNF has been filmed.

| Stop after the last turn | Solved           | +2                   | DNF                  |
| ------------------------ | ---------------- | -------------------- | -------------------- |
| 50 ms                    | 17 of 17 correct | 14 correct, 3 unsure | 14 correct, 3 unsure |
| 150 ms                   | 17 of 17 correct | 17 of 17 correct     | 17 of 17 correct     |
| 400 ms                   | 17 of 17 correct | 17 of 17 correct     | 17 of 17 correct     |

These solves were also used to train the cube reader, so new solves may do worse.

**Measured on eight filmed endings (2026-12-23, Windows Camera app).** The stop is the frame where the hand reaches the spacebar. Two solved cubes read as solved, three +2s as +2, and a stop after F2L as a DNF. Two DNFs stay unsure: one where the tracked turns were lost, and one stopped halfway through a middle-slice turn.

The picture had to favour an ending by 1.5 a frame. Real +2s favour theirs by only 1.0 to 5, so a +2 now needs 0.75 when the tracked turns end on the same state. On 17 solved cubes at 404 stop times, no state one turn from solved came closer than 3.4 behind solved. A DNF still needs 1.5. The new figure was chosen after seeing filmed solves 3 and 5.

- [ ] Live: film 3 solves stopped one turn short and 3 stopped several turns short. Each gets the right penalty or none.
- [ ] Live: 20 ordinary solves get no penalty.

## What was built

**The owner's rules.** Ready needs both wrists inside their boxes and still for 0.5 s, with the cube lying still in view. Not ready is the default. The cube moving, a wrist leaving, or either out of view drops ready and restarts the 0.5 s, with a little patience since 2026-12-26 (see "Ready that lets go too easily"). Escape undoes ready until both hands have left and come back.

- **Start:** both wrists lift, then the cube is picked up and turned. The clock shows only once that is certain, counted from the lift. If it is not certain, nothing is shown or saved. Certain means at least 0.5 s after the lift, the cube 15 pixels up, and three readings in a row that say it is being turned, or 2 s in the air.
- **Stop:** the cube lies still and both wrists are back. The time is the wrists' landing. If the wrists are not seen, it is the cube's landing plus 64 ms, once the cube has looked solved and lain still for 1 s, and a notice says the time may be 0.05 s off. A cube that does not look solved takes longer: 0.7 s with both wrists back, 3 s without (see "Stops in the middle of a solve"). A solved cube picked up again straight away still ends the solve if both hands were seen touching (2026-12-24, narrowed 2026-12-30): the timer waits for the camera's readings to catch up before it lets the clock run on. In the eight recorded solves the cube was never low before the last 0.11 s. With a pick-up spliced in 0.1 to 0.8 s after each landing, the clock used to run on in nearly every pick-up under 0.4 s; now all stop, within 48 ms of the true time.
- **Gaps:** the cube may be missing from the readings for up to 0.5 s without dropping ready, as long as it is in the same place afterwards.
- **A wrist that stops being recognised without moving is not a lift.** Ready drops and no clock starts. Without this, one lesson started a solve 208 ms early.
- **A solved-looking cube never gets ready.**
- **The scramble check does not stop it.** A cube with a wrong scramble gets ready and starts, as with the spacebar, and the solve is saved and marked the same way. A cube put down halfway through a scramble can get ready too.
- **Inspection:** the first ready starts the countdown as a press of space does. With inspection counting up, it starts at the lift. The next ready is for the solve. The countdown runs on through ready and Escape, and a second Escape does what Escape did before.
- **Spacebar:** takes over at once. Its times are never adjusted.
- **Inactive** while a window, the menu or a text box is open, while the page is hidden, or without the camera. A running solve can always be stopped.
- **If the camera is lost during a hands-free solve,** the clock keeps running and a key stops it.

**Files.** `src/hands/` (rules, wrists, cube, setup), `src/platform/smallPicture.ts`, `src/reading/sight.ts`, `src/app/useHandsFree.ts`, `src/viz/HandsSetup.tsx`.

**Sharing the reader.** The scramble check reads the camera between solves, and the hands need to know where the cube is. Each frame goes to the reader once: to the solve, else to the scramble check, else for the cube's place alone. Every frame read gives the cube's place. "Finished" now holds a place in the reader's line, so a steady stream of frames cannot put it off. The readings of a ready that came to nothing are handed to the scramble check afterwards, so it misses no moves.

**Setup.** ☰, then **Hands-free setup**, shown when the setting is on. Two boxes are dragged onto the wrists, then **Learn** asks for three rests with a lift after each. One rest was not enough: some single rests found none of the solves. The lesson is refused, naming the wrist and which rest, unless each rest is recognised from each of the others and from the other two together. Afterwards the window shows live whether each wrist and the cube are seen as resting. The places are kept per browser address, so per port.

### Results in the real app

The recordings were played into the app at normal speed in Edge, with the real cube reader and the scramble check on. Settings were chosen on the first recording. The second is weak evidence, because it had been looked at many times before.

|                                      | First recording      | Second recording |
| ------------------------------------ | -------------------- | ---------------- |
| Solves found                         | 5 of 5               | 3 of 3           |
| Start error, ms                      | 0, 0, 0, -16, 0      | -7, -6, -6       |
| Stop error, ms                       | -32, 16, 16, 16, -16 | -32, -32, -32    |
| False starts shown                   | 0                    | 0                |
| Stops during a solve                 | 0                    | 0                |
| Ready outside a solve                | 2                    | 9                |
| The same without the 0.5 s, replayed | 5                    | 15               |
| Clock appears after the lift, s      | 0.68 to 0.85         | 0.74 to 1.08     |
| Time settles after the landing, s    | 0.36 to 0.52         | 0.49 to 0.67     |

- The two in the first recording came while the cube was being put down just before a solve. The screen was cleared for 0.5 s and 0.9 s. The nine in the second are deliberate rests, filmed as practice touches.
- Sliding the cube aside at 46.2 s and 48.5 s starts nothing.
- The rests before the solves lasted 0.98, 0.96, 1.01, 1.79 and 0.78 s, and 2.37, 1.27 and 1.22 s. None was under 0.5 s. The green bars came 0.16 to 0.64 s after the 0.5 s was up, so a 0.78 s rest shows them for a moment only.
- **Setup was the weak point.** Of eight lessons taken from each recording, setup at first accepted all sixteen, and one then found none of five solves because the left wrist had rested differently. With the rests compared, it accepts eleven (four and seven), and all eleven find every solve. Over all 49 lessons of three rests in a row it accepts 32, and 31 find every solve. The other finds four of five: the timer does not get ready for one, which is visible. No lesson, accepted or refused, gives a start more than 16 ms wrong.
- The learner first refused a box when it looked over 0.5 alike without the hand. That refused most real lessons, because a dark sleeve and a dark jacket look alike. The limit is now 0.9, chosen on the first recording: boxes that worked stayed at 0.82 or below, and a box with no wrist in it was 0.98.

**Cost.** Copying the wrist area takes 1.7 ms a frame (99th percentile 3 ms) with the reader running. With the scramble check on, the reader already runs between solves, and the hands add nothing to it. With the check off, it runs only while both wrists rest and during a solve. Inside the solves the reader read 5,806 frames of the first recording, the same as when they were timed with the spacebar, and 3,833 of the second against 3,822.

### Dull light, a moved camera and grain (measured, 2026-12-24)

The owner reported that starts and stops had become inaccurate. The reader that went live that evening is not the cause: on the second recording its signals and all six times are the same as the older reader's. The picture had changed. In the owner's videos of that evening the right wrist's box had about half the contrast of these recordings (27 against 56), though with other things in the box, because the hands never rest in them.

A wrist counted as moving, or as landed, by fixed steps of brightness. In a dull picture the same movement makes smaller steps, so stops came early and starts late. Grain alone changes a still picture by about 2.5 a frame, which was also the limit for lying still, so a little more of it kept the timer from ever getting ready. The pictures are now smoothed before they are compared, and the limits for moving and landed follow the contrast of the landed wrist. The limits themselves did not change: of 18 sets tried on the first recording, the old one is best.

Both recordings, replayed as filmed, and with the contrast halved and grain added (2 or 2.5 grey levels):

| Recording and light | Before: solves, start and stop error, ms | After                        |
| ------------------- | ---------------------------------------- | ---------------------------- |
| First, as filmed    | 5 of 5, -16 to 0, -48 to 16              | 5 of 5, -16 to 16, -16 to 32 |
| First, dull, 2      | 5 of 5, 0 to 16, -96 to -48              | 5 of 5, -16 to 0, -16 to 16  |
| First, dull, 2.5    | 0 of 5                                   | 5 of 5, -16 to 0, -16 to 16  |
| Second, as filmed   | 3 of 3, -6, -32                          | 3 of 3, -6 to 26, -32        |
| Second, dull, 2     | 3 of 3, -6 to 26, -96 to 32              | 3 of 3, -6 to 26, -80 to -48 |
| Second, dull, 2.5   | 0 of 3                                   | 3 of 3, -6 to 26, -80 to -48 |

The second recording was not used to choose anything. As filmed, two of its three starts are now 16 and 32 ms later than before. Its stops in dull light are still up to 80 ms early. A lesson taught as filmed works in the dull pictures too.

A moved camera needs setup again. With the picture moved 6 of its 320 pixels nothing changes; moved 8 both ways or 12 sideways, one to two of three solves are missed.

### A quicker hold (measured, 2026-12-25)

The owner found the end slow. The time was right, but on the first recording the clock ran on for 0.22 to 0.29 s after the hands landed (0.32 to 0.40 s before the dull light change). The quick check for wrists back in place asked for a likeness of 0.7 to the lesson, and on that recording the right wrist reaches only 0.61 to 0.68 at rest, so the clock waited for both wrists to be quite still.

Each wrist is now compared with how alike it was in the rest before that solve, and is back at three quarters of that. Landed wrists score 0.79 or more by 33 ms after landing, and wrists in a solve 0.69 at most. The clock now holds between 0.11 s before and 0.03 s after the landing in all eight solves, filmed and dull, with the reader 130 to 400 ms late. Lowering the fixed limit was not safe: in a solve both wrists reach 0.59. Asking for the cube to be down as well was safe, but had to wait for the reader.

Only a rest of 0.4 s or more before the solve counts for this, so a hand that hovers after the lift does not lower the mark. Wrists that rest without matching that well still count towards the stop, but the pause is no longer shown for them: in the second recording, made dull, both hands paused in the air 3.5 s into a solve and the clock stood still for 0.3 s.

The start had a fault of its own when the reader was late: the pick-up was judged against where the wrists were by then, not when the frame was taken. With the reader 300 ms late, one start of eight was lost. None is now.

### A reader that falls behind (measured, 2026-12-26)

The owner still found the stop slow at the desk. With a game running, the reader falls a second or more behind the camera, and the measurements above stopped at 0.4 s. Past one second three things went wrong:

- The held clock gave up waiting for the cube after a second and ran on, with the hands still down.
- The stop was as late as the reader, and once its time was 0.69 s too long.
- After the lift, a start was dropped because the last news of the cube was over a second old.

The wait is now counted in frames the reader has read, not in time on the clock, with a limit of 4 s for a reader that says nothing at all. When both wrists are back, the page marks its frames as a landing. The reader then looks for the cube from just before the landing first, and reads the stickers of every fourth of those frames, enough to see that the cube is solved. The frames that waited are still read afterwards, in order, for the move list.

Seven solves of the two recordings, replayed with the app's own queue and a made-up time for each batch:

| Card                        | Time settles after landing, before | After          | Clock ran on while the hands were down, before and after |
| --------------------------- | ---------------------------------- | -------------- | -------------------------------------------------------- |
| Quiet                       | 0.29 to 0.38 s                     | the same       | 0, 0                                                     |
| Busy, 0.15 s a batch and up | 0.80 to 1.34 s                     | 0.30 to 0.93 s | 5, 0                                                     |
| Very busy, 0.3 s and up     | 1.54 s to more than 6 s            | 0.43 to 1.42 s | 7, 0                                                     |

In the real app, beside a page that keeps the graphics card full, one filmed solve never started before. It now starts, the clock holds as the hands land, and the time settles 0.6 s later.

If only one wrist is recognised, the clock still holds only once the reader has seen the cube come down, so it is as late as the reader.

### Ready that lets go too easily (measured, 2026-12-26)

The owner reported that ready was sometimes cancelled with the hands still in place, and that the timer sometimes stopped right after a solve began.

**Ready.** One bad reading was enough to cancel it, and real rests come close to every limit: the cube's box moved up to 13.6 pixels with the hands still (limit 14), a wrist's picture changed by 4.8 (limit 4.5, twice in a row), and a match fell to 0.62 (limit 0.5). A gap of more than 0.1 s between readings of the cube also cancelled it. In the app beside a page that keeps the graphics card full, gaps reached 0.077 s. Now:

- The cube may go unseen for 0.5 s, if it is in the same place afterwards, and may look unsteady for 0.25 s.
- A resting wrist has to match badly (below 0.4) three times in a row before it counts as gone. After a frozen camera it still counts as resting if it still matches.
- Hands that lift for less than 0.5 s and come back, with the cube still on the desk, are ready again at once. The green goes off meanwhile, and the screen stays clear.

**The start.** After the lift, a cube that lay still for 0.19 s before the first sure turns counted as put down again, even high in the air, and the start was thrown away. In the filmed solves the cube is held that still every second or two. It now counts as put down only within 130 pixels of where it lay, and after 0.3 s; in the eight solves it is never nearer than 155 pixels until the end. Hands held still in the air can also pass for resting, so they count as back only once the cube was seen on the desk at that moment.

Seven filmed solves, frozen just after the pick-up as if the solver took a look. A frozen picture is stiller than a real hand, so this is the worst case:

| Look  | Timed right before | After  |
| ----- | ------------------ | ------ |
| None  | 7 of 7             | 7 of 7 |
| 0.3 s | 1 of 7             | 7 of 7 |
| 0.6 s | 1 of 7             | 7 of 7 |
| 1.2 s | 1 of 7             | 7 of 7 |

With the 1.2 s look, three of the seven started 1.6 to 1.8 s late and then stopped 4.6 to 16.7 s early, because the timer had got ready with the cube in the air.

Both recordings, replayed three times each with the picture made worse at random:

| Made worse by                      | Ready cancelled, before and after | Solves started, before and after |
| ---------------------------------- | --------------------------------- | -------------------------------- |
| Camera gaps of 0.11 to 0.23 s      | 21, 0                             | 12, 21 of 21                     |
| Light jumping by up to a quarter   | 25, 0                             | 20, 20 of 21                     |
| Gaps, light, grain and a busy card | 18, 0                             | 9, 21 of 21                      |

No replay started a clock without a solve or stopped one early. As filmed, start and stop times did not change. With a card so slow that it reads 18 to 30 frames a second, ready still often comes too late to see (9 of 15 rests).

**Not tested:** the real webcam, inspection on film, typing or using the mouse with the cube in view, really changed light, and a bumped camera. In the solves filmed with the keyboard the cube is never put down, so this timer cannot time them.

### Stops in the middle of a solve (measured, 2026-12-30)

The owner reported that the timer often stopped during a solve, which then became a DNF. This was reproduced from the recordings, not at the desk.

Two rules stopped the clock from the cube alone, for when the hands are not seen landing: the cube down and still for 1 s, and the cube low and solved-looking, then gone. Neither asked for a cube that was really finished. The first also counted from the last quick movement down, up to 1.5 s back, so a much shorter pause was enough. In every filmed solve the cube is held still 10 to 24 times. Only its height kept the clock running: down means within 130 pixels of where it lay, and the lowest filmed solve stays 155 above. Holding the cube lower, or moving the camera, uses up those 25 pixels.

Now:

- **The cube alone** stops the clock only if it looks solved and has lain still, with no turn seen, for a full 1 s. If it does not look solved, that takes 3 s. In practice of a step that does not end solved it stays 1 s.
- **Turning the cube** makes the timer forget wrists that seemed to rest and a solved look from before the turn, and a stop from the cube alone is never timed before the last turn.
- **With both wrists back,** a solved-looking cube stops it at once, as before. Otherwise nothing may be turned for 0.7 s, except in practice of a step that does not end solved, such as OLL. The time is still the landing.
- **Looks solved** now means 0.85 of the stickers on each seen face alike, not 0.75. Over 23 filmed solves, both limits hold for the same 91% of the ends, but 0.75 holds for 13.5% of the middle and 0.85 for 7.6%.
- **The clock is not held** for a low cube that does not look solved, unless both hands are near.
- When the reader looks ahead at a landing, it now passes on whether the cube is being turned. It used to say no every time.

Seven filmed solves, replayed with the cube 0 to 125 pixels lower in the solve, and with a look at the cube added at two places. The reader is 0.15 s late; at 0.9 s late the result is the same.

| Added                                | Stopped early, before | After   |
| ------------------------------------ | --------------------- | ------- |
| Nothing                              | 11 of 42              | 0 of 42 |
| A 1.5 s look                         | 24 of 84              | 0 of 84 |
| A 2.5 s look                         | 24 of 84              | 0 of 84 |
| A 1.5 s look, wrists seeming to rest | 24 of 84              | 6 of 84 |

Every other stop is as before: within 32 ms, and settled 0.19 to 0.26 s after the landing. The six that remain have a low, still cube and both wrists at rest for over a second, which is what putting it down looks like. Undoing such a stop when the turning goes on was considered and left out: a real DNF that is finished afterwards looks the same.

**What it costs.** If the hands are not seen at all and the cube is picked up within 1 s, the clock runs on. The same goes for an unsolved cube picked up within 0.7 s.

### Checks still worth making

- [ ] 50 real solves with the spacebar while the hands only write to a log. No false stop is allowed.
- [ ] 10 real solves by hand, with every time within 34 ms of the video, and their move lists still made.
- [ ] Owner reviews the setup window and the ready screen.

## Risks

- **A false stop ruins a solve.** Five solves cannot show it is rare, which is why the 50-solve comparison is still to do. Zero false stops in 50 still allows a true rate of about 6%.
- **Resting your hands may get the timer ready.** It then clears the screen, but only picking up the cube starts it.
- **Recording may hide the lift.** Video recording starts when the timer gets ready, and camera gaps of up to 93 ms were measured around that moment on 2026-12-22. A lift inside a gap is timed late. The 10-solve check covers it. The first fix to try is a longer hold time.
- **Tilting the camera may hurt cube reading.** Run **Check camera** and one analysed solve before recording the rest of H0.
- **Changed light or a bumped camera makes the learned looks wrong.** The empty desk look can be refreshed while the pads are clear. The hand look needs setup again.

## Not in this plan

- Hand start on a phone, or in Firefox or Safari. `MediaStreamTrackProcessor` is needed, and the app already relies on it in Edge and Brave.
- A drawn Stackmat on screen.
- Competition-grade timing. A camera at 60 fps cannot match a touch pad.
