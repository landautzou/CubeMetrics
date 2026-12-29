# Trainer

Step 5 of [the public app plan](../plans/2026-12-25-public-app.md). The owner picked version B of the clickable draft on 2026-12-26 and decided the three points marked "owner".

**Why:** analysis shows which cases are slow. The trainer lets the user practice exactly those, and shows whether the practice is faster than in solves.

The owner used it the same day and asked for changes. This note describes the page after them. They picked the layout and the tab icons from drafts.

## What the user sees

- ☰ → Practice changes the page: tabs on the far left, a case list beside them, the timer in the middle, the case on the right above the camera. The Timer tab returns to the solves, and My times opens the practice times.
- The other tabs are Slowest for you, PLL (21), OLL (57), F2L last pair (41) and Cross (5 to 8 turns or fewer).
- **Owner:** any number of cases can be picked, from one to all, and a picked case moves to the top. One button selects everything shown, and clears it when everything is picked. **Owner, 2026-12-28:** the scramble always belongs to the open list, so opening OLL after F2L gives an OLL scramble at once. If nothing is picked in the open list, all of it comes up. Each list keeps its own picks.
- **Owner:** each row has two small marks, Learning and Known, and the list can be filtered by them. The double arrow opens the list full screen, sorted into Learning, Not marked and Known.
- **Owner, 2026-12-28:** one press marks everything shown as Learning, as Known, or takes the marks off. Ctrl+Z or Undo takes back the last change.
- **Owner, 2026-12-28:** every try is kept, up to 3,000. My times shows the number of tries, the best, the mean and the last five for each case, and each time can be deleted. A try the camera saw fail counts as DNF.
- The scramble leads to a random picked case, seen from a random side. Every picked case comes once before one comes again. Arrows beside the scramble skip to the next one or go back, here and on the normal timer.
- **Owner:** the Show moves switch stays as it was left. On, the case coming up and its moves are shown before the try. Off, they show after it.
- **Owner:** this is not a learning app. A link opens J Perm's page for the set, and he is in the credits.
- The timer starts and stops as in solves, with the spacebar or hands-free.
- **Owner:** training is done with yellow on top and green in front, both for the scramble and for the case. The pictures use those colours, and the cross is white. Solves are still scrambled with white on top.
- **Owner:** a try is compared with the same case in solves by turning time, from the first turn to the last. The recognition before the first turn is left out on both sides.
- **Owner:** the camera reads the tries too. Without a camera the timer's whole time is compared, and the page says so.
- Training times are not solves. They are not in the list, the averages, the analysis history or the backup, and no video of them is kept. The marks and the user's own moves are in the backup.

## Whose moves are shown

- **Owner:** the listed moves are shown until the user has solved the case the same way twice, in solves or in tries. After that their own moves are shown, as "Your moves". Doing the listed moves twice brings those back.
- Two ways are the same if they turn the same layers of the cube in the same order. The names of the turns, the side the user starts from and the turns that line up the top do not matter. A way counts only if the camera saw the step in full and the moves really solve the case.
- Turns that undo each other are left out of the moves shown, and the shortest writing of the same way is used.
- **Owner:** the listed moves come back as "Suggested", with the reason, when they have fewer rotations, fewer regrips or at least three turns fewer, and are not worse in rotations or regrips. Regrips are estimated from the moves, because the camera does not follow the fingers. ZBLL is left out for now.
- **Owner:** when a try is not solved, the moves made are shown with the first wrong turn in red. It is judged against the user's own way and the listed one, whichever the try followed longer.
- Checked on recorded solves: 25 last-layer steps were recognised and 20 matched the listed moves. The owner's own V perm was found in two solves.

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

- Stages, reviews or lessons for learning a case. The owner wants a link only.
- An animated cube for the moves. It would use the graphics card while the reader needs it.
- Other holds than yellow on top.
