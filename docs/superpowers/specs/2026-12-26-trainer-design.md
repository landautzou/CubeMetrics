# Trainer

Step 5 of [the public app plan](../plans/2026-12-25-public-app.md). The owner picked version B of the clickable draft on 2026-12-26 and decided the three points marked "owner".

**Why:** analysis shows which cases are slow. The trainer lets the user practise exactly those, and shows whether the practice is faster than in solves.

## What the user sees

- ☰ → Practice → Train changes the page: a case list on the left, the timer in the middle, the case on the right. "Back to the timer" returns to the solves.
- The lists are Slowest for you, PLL (21), OLL (57), F2L last pair (41) and Cross (5 to 8 turns or fewer). Any number of cases can be picked. Each can be marked Learning or Known, and the list can be filtered by the mark.
- The scramble leads to a random picked case, seen from a random side. Every picked case comes once before one comes again.
- The case and its moves stay hidden until the user asks for them or finishes the try. The right side then shows the case, the listed moves, the moves the camera saw and the comparison.
- The timer starts and stops as in solves, with the spacebar or hands-free.
- **Owner:** training is done with yellow on top and green in front, both for the scramble and for the case. The pictures use those colours, and the cross is white. Solves are still scrambled with white on top.
- **Owner:** a try is compared with the same case in solves by turning time, from the first turn to the last. The recognition before the first turn is left out on both sides.
- **Owner:** the camera reads the tries too. Without a camera the timer's whole time is compared, and the page says so.
- Training times are not solves. They are not in the list, the averages, the analysis history or the backup, and no video of them is kept. The marks are in the backup.

## How a try is read

- The camera sees real colours and names faces with white on top, so the scramble is turned over (U and D swap, L and R swap) before it goes to the scramble check and the move search.
- A PLL try ends solved, so it is read like a solve.
- A cross, a last pair or an OLL does not. For these the search only goes forward from the known start, and the try counts as solved if the moves reach that step. The time stops there, as it does in a solve, so a U turn after it is not counted.
- Tested on recorded solves cut into steps: see the research note, "Reading one step at a time".

## Approaches

1. **Reuse the solve reading with a goal (chosen).** The session, the reader and the search stay the same, and one value says which step ends the try.
2. **A search that is made to end on the step.** It can take the best guess in which the step is done. Tested: it found nothing the plain search missed, and it called tries done that were stopped a turn early.
3. **Time only.** The owner wants the turning time compared, and the timer alone cannot tell recognition from turning.

## Times in solves

- F2L cases count from all four pairs.
- An OLL done in two looks counts for its one-look case, as the turning of both parts together. So do two-look PLLs.
- Steps that the camera did not see in full are left out.
- "Slowest for you" ranks cases by time against the average of their own group, so that PLLs do not fill the list only because they are longer.

## Not in this step

- An animated cube for the moves. It would use the graphics card while the reader needs it.
- Other holds than yellow on top.
