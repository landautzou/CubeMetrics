# Camera picker

Step 4 of [the public app plan](../plans/2026-12-25-public-app.md). The owner approved this design on 2026-12-25.

**Why:** other people have more than one camera, or want to use their phone as one. The app only ever opens the browser's default camera, and it keeps one learned camera position and one set of wrist places, which are wrong for any other camera.

## What the user sees

- ☰ → Camera → Set up camera starts with a list of the cameras. Picking one switches to it at once.
- The picture shows the camera's real name instead of "Webcam".
- The choice is kept. If that camera is not connected, or is unplugged while it is on, the default camera is used and a notice says so. The choice stays, so the camera is used again on the next visit it is there.
- Each camera has its own learned position and wrist places. A camera without them gets one notice that says what to set up. What was learned before this change goes to the camera in use.
- "Use your phone" under the list asks which phone it is. Android shows two ways, Phone Link on Windows 11 and USB webcam mode. iPhone says "Not yet. Use a webcam for now."
- A phone that stands upright is told to lie sideways.
- The camera can't be changed during a solve, because no window opens during one, nor during the two-second check.

## Approaches

1. **A record of its own for cameras, in local storage (chosen).** One entry holds the choice, the positions and the wrist places, by the browser's device id. The id means nothing on another computer, and a full backup holds only settings, so the choice stays out of it without a special case.
2. **The choice as a setting.** Every setting must be in the OPTION window and goes into the backup, so this needs two exceptions.
3. **One position file per camera beside `habits.json`.** The wrist places are in local storage already, so one camera's data would sit in two places.

## Not in this step

- iPhone with Mac: the steps wait for the owner's Mac, around 2027-01-15.
- iPhone with Windows: step 7. The ways to do it are in `docs/research/iphone-to-windows.md`.
- Nobody has tried the Android steps. They come from Microsoft's and Google's help pages.
