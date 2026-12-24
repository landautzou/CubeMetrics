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

| The video ended | The edit agrees when |
| --- | --- |
| Solved | the solve's moves take the edited scramble to a solved cube |
| +2 or DNF | the solve's moves take it to the same cube the camera tracked |
| Unsure, or lost partway | it can't be compared, and the window says so |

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

@@TABLE@@

Not measured: scrambles really made wrong, and the second recording, whose scrambles are not known.
