# Scramble check

The camera follows the scramble as it is made and says when it goes wrong, so a solve is not timed on a scramble the app does not know.

## Decided by the owner (2026-12-23)

- It follows live, move by move, between solves.
- A wrong scramble gives a warning only. Starting the timer, by whatever means, ignores it. There is no key for it.
- The warning is one line of plain red text under the scramble: which move went wrong, and every move needed to get back, however many. It stops listing only when the camera loses track.
- When holding to start: "Scramble not checked" if nothing was seen, "Saw 12 of 20 moves" if some of it was. A right scramble shows nothing.
- A solve started on a wrong scramble is saved with the moves really made as its scramble, tidied, and is analysed from there. If the camera is not sure what was made, the solve keeps the scramble it was given and is marked "Wrong scramble".
- The scramble can be edited in the solve window. The steps and times stay. The scramble picture and the cube replay start from the edit.
- They scramble white on top, green in front, and hold the cube in view for at least a second before starting.

## Calls made while building

- A solve whose scramble was never seen is not marked: nobody saw anything go wrong. One where only part was seen is marked. This is a reading of the owner's answer, not their words.
- Each solve gets one explanation of its scramble:
  - The analysis can also find that the cube did not start from its scramble. It then says so in the solve window, the solve gets the same mark in the list, and the window does not repeat "Wrong scramble".
  - When the analysis follows the solve from its scramble to a solved cube, the scramble was right, so the mark is taken back.
  - Once the scramble is edited, only the comparison with the video shows.
- The red line stays up while the rest of the screen clears for holding. It goes when the timer starts.
- No warning until the cube has been seen solved, or three moves into the scramble. Without this, the cube of an unfinished solve was read as a wrong first move.
- A setting (Scramble tab, on by default) turns the check off, since the reader then runs between solves and uses the graphics card. It also rests while the page is hidden.
- The reader is shared. The solve and the camera check come first; the scramble gets the frames neither of them wants.

## Editing the scramble

- Only face turns are accepted. A rotation, slice or wide move would change which way up the solve's moves are read.
- The first scramble is kept, so one button puts it back.
- The edit is compared with what the camera recorded, the solve's moves and its ending:

| The video ended         | The edit agrees when                                          |
| ----------------------- | ------------------------------------------------------------- |
| Solved                  | the solve's moves take the edited scramble to a solved cube   |
| +2 or DNF               | the solve's moves take it to the same cube the camera tracked |
| Unsure, or lost partway | it can't be compared, and the window says so                  |

- When they do not agree: "Analysis failed: this scramble doesn't match the video."

## How it follows

1. **Follow the known scramble (built).** Score every position on the scramble, every position one slip off it, and those with the rest of the scramble made after the slip. From the likeliest wrong positions it keeps adding the next turns, so it can follow moves that have nothing to do with the scramble.
2. The solve's turn search. It knows nothing of the expected moves and keeps every step, so it cannot run for a whole session.
3. Only check the held cube at the end. Simplest, but the owner chose live.

Why it used to lose track after 4 or 5 wrong moves:

- The list of moves back was cut off at 4 on purpose.
- Past the first slip, it added turns only round the single likeliest position, so two turns made while a hand covered the cube left it behind for good.
- After the cube was turned about or covered, it could come back to a position on the scramble but not to a wrong one.
- Its memory was full after some hundreds of wrong turns, and then nothing new was added.

Now it searches round every likely wrong position, further while the cube is covered, and can come back to the last wrong position it was sure of. Memory stays fixed: at 12,000 positions it drops the least likely and keeps 8,000.

It says it lost track after 3 s of seeing a cube that fits nothing it knows.

## Measured on real scrambles

Eight scrambles from the owner's recording of 2026-12-23, from the last solve's stop to the next start, read with the trained reader. All eight were made right. Slips were planted by changing the expected moves instead: 1 to 8 moves in a row changed, one skipped, one extra, and 2 or 3 slips apart. Each is judged at the moment the timer started: does the listed fix really lead back?

- **False warnings: none** on the eight right scrambles, reading every frame, every second or every third. The version before warned in three of them, about the unfinished cube of the solve before.
- **Slips, version before** (scrambles 1 to 3, 108 slips): 4 got a right way back. 91 were told to solve the cube and scramble again.
- **Slips, one step before the current code** (all eight scrambles, 144 slips): 114 got a right way back, up to 21 moves long. 24 got a wrong one, 18 of those from scramble 1, where turning the cube after the scramble was read as more moves.
- **Slips, current code: not finished.** It asks for clearer evidence before the listed moves change. Scramble 1 went from 0 of 18 right to 18 of 18, and scramble 3 has 17 of 18. Scramble 2 got worse, from 17 of 18 to 0: the check says it lost track while the cube is turned about after the scramble, and does not come back. Scrambles 4 to 8 have not been run.

**To do:** let it come back from "lost track" to the last wrong position it was sure of on ordinary evidence, and ask for the stronger evidence only for new positions. Then run all eight again.

Not measured: scrambles really made wrong, and the second recording, whose scrambles are not known.
