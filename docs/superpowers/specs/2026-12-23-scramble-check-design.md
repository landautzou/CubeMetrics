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

- It reads about 15 frames a second, so that the graphics card is not kept busy between solves. While the hands-free timer needs the cube, it reads every frame.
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

Now it searches round every likely wrong position, further while the cube is covered, and can come back to the last wrong position it was sure of. Memory stays fixed: at 12,000 positions it drops the least likely and keeps 8,000. A scramble of more than about 25 moves starts with more positions than usual (14,222 for one of 51 moves), so there it keeps 4,000 on top of those it started with. Until 2026-12-25 the limit was the same for every scramble, and the check stopped with an error on long ones.

It says it lost track after 3 s of clearly seeing a cube that fits nothing it knows. Time when hands or blur make the stickers hard to read does not count. Until 2026-12-24 it did, so reading the fix off the screen with the cube tilted away was enough to lose it. The note then says to solve the cube and scramble again, which starts the check over.

## Measured on real scrambles

Eight scrambles from the owner's recording of 2026-12-23, from the last solve's stop to the next start, read with the trained reader. All eight were made right. Slips were planted by changing the expected moves instead: 1 to 8 moves in a row changed, one skipped, one extra, and 2 or 3 slips apart. Each is judged at the moment the timer started: does the listed fix really lead back?

**False warnings: none** on the eight right scrambles, reading every frame, every second or every third. The version before warned in three of them (5, 7 and 8), about the unfinished cube of the solve before.

**Slips with a right way back**, on 144 slips that were not used while tuning. The scrambles themselves were used.

| Scramble | Before   | Now        |
| -------- | -------- | ---------- |
| 1        | 0 of 18  | 18 of 18   |
| 2        | 2 of 18  | 17 of 18   |
| 3        | 2 of 18  | 18 of 18   |
| 4        | 0 of 18  | 14 of 18   |
| 5        | 1 of 18  | 17 of 18   |
| 6        | 1 of 18  | 17 of 18   |
| 7        | 1 of 18  | 15 of 18   |
| 8        | 2 of 18  | 18 of 18   |
| All      | 9 of 144 | 134 of 144 |

- Before, 124 of the 144 were told to solve the cube and scramble again. The longest right way back was 4 moves, and is now 21.
- Of the 10 it still gets wrong, 8 raise no warning, so only "Saw 3 of 20 moves" shows when holding. One says it lost track. One lists wrong moves.
- On the 144 slips used while tuning: 132 right, 6 wrong lists, 5 without a warning, 1 lost.
- Scramble 2 lost every slip in one version. Turning the cube about after the scramble counted as losing track, and getting back needed a clearer view than the camera gave. The last wrong position it was sure of now needs no more evidence than before.

**Fixing a slip** (2026-12-24), on three real scrambles from solved, filmed by the owner. A slip is planted, the footage runs on, 6 s of the clip's least readable half second follow, then the same footage plays backwards at half speed as the fix.

|                                      | Before   | Now      |
| ------------------------------------ | -------- | -------- |
| Said it lost track                   | 23 of 24 | 0 of 24  |
| Listed the right fix before the wait | 22 of 24 | 22 of 24 |
| Followed the scramble again after    | 24 of 24 | 24 of 24 |

The 17 clips of that evening raise no warning in either version. One of them, solve 71, should have: see "A finished scramble on the wrong cube". Turning a state and looking it up are also faster: alone, the worst case stays within 0.05 s of the camera.

**A finished scramble on the wrong cube** (2026-12-25). In solve 71 every move seemed right, yet 12 stickers of the held cube were not the scramble's. A slip the camera misses does that. So once the last move is seen, the held cube is compared with the scramble sticker by sticker. A sticker counts as wrong when the reader is sure of another colour over 1.5 s. With 3 wrong stickers, or 2 for 3 s in all, the note says the scramble is wrong and to solve the cube and scramble again, since nothing tells which move it was. It goes once no sticker is wrong.

It catches solve 71, and `mat-3`, which had looked fine too. The other 29 holds raise no false warning. Planted slips come out as before: 48 of 51 with the right fix, 50 of 51 followed again after it. The limits were chosen on these same holds.

Not measured: scrambles really made and fixed wrong on camera, and the second recording, whose scrambles are not known.
