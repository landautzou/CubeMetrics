# Scramble check

The camera follows the scramble as it is made and says when it goes wrong, so a solve is not timed on a scramble the app does not know.

## Decided by the owner (2026-12-23)

- It follows live, move by move, between solves.
- A wrong scramble gives a warning only; the timer still starts.
- Enter ignores the warning. That solve is not analysed, gets no reconstruction, keeps the app's scramble as its label, still counts in averages, and is marked in the list.
- The warning says which move went wrong and the few moves that fix it. Past 4 moves it says to solve the cube and scramble again.
- When the camera cannot tell, a small "not checked" note shows. A right scramble shows nothing.
- They scramble white on top, green in front, and hold the cube in view for at least a second before starting.

## Calls made while building

- Only Enter skips the analysis. A solve started with the warning up is analysed as usual, so a false alarm costs nothing.
- A setting (Scramble tab, on by default) turns the check off, since the reader then runs between solves and uses the graphics card. It also rests while the page is hidden.
- The reader is shared. The solve and the camera check come first; the scramble gets the frames neither of them wants.

## Approaches

1. **Follow the known scramble (built).** Score every state on the scramble, every state one slip off it, and those states with the rest of the scramble made after the slip. Memory stays fixed however long the cube sits.
2. The solve's turn search. It knows nothing of the expected moves and keeps every step, so it cannot run for a whole session.
3. Only check the held cube at the end. Simplest, but the owner chose live.

## Measured (17 recorded solves, trained reader)

No scrambles are recorded, so stretches of 20 turns from real solves stood in for them, with slips planted in the expected moves.

- No false alarms in 52 right stretches.
- 101 of 156 slips caught, typically 1.4 s after the slip. Six of those named a neighbouring move instead. The rest were missed because the stretch ended soon after: all but two of them within 2.5 s, and the last within 3.6 s.
- It warns when a wrong position leads by 20 for 0.8 s. A lead of 12 for 0.5 s caught 128 but gave 2 false alarms.
- Some slips change one visible sticker (F for F' from above), and that lead never builds up. So it also warns when the cube has stayed in the same wrong position for 1.5 s and fits it better by 0.7 a frame.

It has not been tried on a real scramble, or on two separate slips.
