# Spec: the last solve's steps under the time

Status: built 2026-12-23, from layout 3 on the design board. Redrawn the same day from the owner's prototype (graph A, strip S3).

## Problem

After a solve, the analysis was only in the solve window, two clicks away. Its graph showed the steps as coloured bands, and the owner found it hard to see where one step ended and the next began. Nothing said which step to work on.

## What the owner sees

When the last solve has been analysed and the timer is idle, a strip sits under the time, centred, four fifths as wide as the space between the solve list and the net:

```
 Cross    Pair 1    Pair 2    Pair 3  | Pair 4  |  OLL      PLL
 2.35      2.75      2.50      2.65   |  3.80   |  2.15     4.02      <- a thin line under each step's name
 -------  --------  --------  ------- |---------| -------  --------
 ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~|~~~~~~~~~|~~~~~~~~~~~~~~~~     <- turns a second, with the average dotted across it
            Pair 4 (F2L 24): 3.80 s · 1.82 s recognition · gain 1.70 s                                  3.0 TPS
```

- Each name spans the same stretch of time as its step on the graph. The picked step has a light blue tint, an edge on each side, and a dark blue name, rule and line. Only the picked step has edges.
- The strip opens on the step that cost the most time. Clicking a name or the graph picks that step instead. The next solve opens on its own costliest step again.
- The line under the graph gives the picked step's time, its recognition (the time from the step's start to its first turn) and what it could gain. The cross has no recognition, because it is planned before the solve starts. TPS is the whole solve's average turns a second, from its first turn to its last.
- "gain 1.70 s" is a link. It opens the solve window and hands it the picked step, so the window can open there with Better chosen and nothing playing. When the step has nothing to gain, the link reads "open analysis".
- A name too long for its step is shortened (P4, EO), then the time is dropped, then the name. Hovering shows both in full.
- Where the camera did not see the cube, the line stops, and that time and its turns are left out of the TPS.
- The strip disappears when the timer leaves idle, and comes back when it returns. Its room stays free while the camera is on or a strip is showing, so the time does not move. In a window too short for the time, the averages and the strip, the time's digits get a little smaller.

The graph is `SpeedGraph` in `src/viz/SpeedGraph.tsx`, which the solve window can use too, with numbers on both axes. The strip leaves the numbers out and uses thinner lines. Straight lines are borders, because a browser gives a border a whole number of screen pixels. Drawn in the SVG, they came out blurred and up to three times as thick at 125 and 150% scaling.

## How a step's cost is worked out

`stepCosts` in `src/analysis/stepCost.ts` gives each step a cost in milliseconds: the time a better step would have saved.

- **Looking.** Time from the step's start to its first turn, beyond 0.3 s. Rotating the cube before that turn counts as looking. A 1.17 s look costs 0.87 s.
- **Turning.** Extra turns, charged at the step's own pace: turning time × extra turns ÷ turns made.
  - When J Perm's list has an algorithm for the step's case, extra turns are the turns made beyond the algorithm's.
  - Otherwise, extra turns are the turns that undid each other. A run of turns of one face counts what a single turn would have done: `U' U' U'` is one `U`, so 2 extra. `R R'` and `U2 U2` do nothing, so 2 extra. A half turn made as two quarter turns, `U U`, counts as no extra, because that is how a U2 is often done.
- Rotations are never counted as turns.

The costliest step is the one with the largest cost. If no step has any cost, it is the longest step.

A step's moves are the moves after the previous step's last move, up to and including its own last move, which is the move that finishes it.

On solve 2 (21.99 s) with J Perm's list, pair 3 costs 2.40 s (0.32 s looking, 6 turns beyond `F' U' F`), PLL 1.00 s, pair 1 0.87 s, and pair 4 0.85 s.

## Checks

- `src/analysis/stepCost.test.ts`: looking beyond 0.3 s, turns beyond J Perm's, undone turns without J Perm's list, rotations, steps whose moves share a time, the costliest pick and its fallback.
- `src/analysis/speed.test.ts`: turns seen, the average over the time seen, and the speed beside a stretch that was not seen.
- `src/viz/SpeedGraph.test.tsx`: names over their steps, picking from a name and from the graph, the picked step's marks, the numbers, the breaks where the cube was not seen, the replay's position, and shortened names.
- `src/viz/Splits.test.tsx`: opens on the costliest step, switches on click, picks again for a new solve, the wording for each kind of case, and the link always giving the step shown.
- `src/app/App.test.tsx`: the strip appears once the solve's analysis is saved, opens on the costliest step, hides while the timer runs, and opens the solve window.
- In a headless browser at 1920x950, 1536x730 and 1366x650, and at 100, 125 and 150% scaling: nothing is cut off, the time keeps its height when the timer is held, and the strip's straight lines are one screen pixel thick.
