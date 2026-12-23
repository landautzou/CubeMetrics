# Spec: the last solve's steps under the time

Status: built 2026-12-23, from layout 3 on the design board.

## Problem

After a solve, the analysis was only in the solve window, two clicks away. Its graph showed the steps as coloured bands, and the owner found it hard to see where one step ended and the next began. Nothing said which step to work on.

## What the owner sees

When the last solve has been analysed and the timer is idle, a strip sits under the time:

```
 Cross | P1  | P2 |  P3  | P4  | EO  | OLL | PLL
 3.72  | 2.46|1.62| 3.74 | 2.13| 2.34| 2.21| 3.78     <- one box per step, as wide as the step took
 ~~~~~~|~~~~~|~~~~|░░░░░░|~~~~~|~~~~~|~~~~~|~~~~~     <- turns a second, a dark line where each step starts
 Pair 3 F2L 3 3.74 s  2.40 s to gain · Looked 0.62 s before turning · 9 turns, J Perm's F' U' F takes 3 · Undone: U' U' U', R R'
                                                        4.1 turns a second   [Open analysis]
```

- Each box spans the same stretch of time as its step on the graph below. A 2 px line runs from the box's left edge down through the graph, so the start and end of each step line up.
- The strip opens on the step that cost the most time, shown dark, with its band on the graph shaded. Clicking another box shows that step instead. The next solve opens on its own costliest step again.
- A dashed line on the graph marks the solve's average turns a second.
- Open analysis opens the solve window.
- The strip disappears the moment the timer leaves idle, and comes back when it returns.
- A box too narrow for its text shows the name only, or nothing. Hovering shows the full name and time.

## How a step's cost is worked out

`stepCosts` in `src/analysis/stepCost.ts` gives each step a cost in milliseconds: the time a better step would have saved.

- **Looking.** Time from the step's start to its first turn, beyond 0.3 s. A 1.17 s look costs 0.87 s.
- **Turning.** Extra turns, charged at the step's own pace: turning time × extra turns ÷ turns made.
  - When J Perm's list has an algorithm for the step's case, extra turns are the turns made beyond the algorithm's.
  - Otherwise, extra turns are the turns that undid each other. A run of turns of one face counts what a single turn would have done: `U' U' U'` is one `U`, so 2 extra. `R R'` and `U2 U2` do nothing, so 2 extra. A half turn made as two quarter turns, `U U`, counts as no extra, because that is how a U2 is often done.
- Rotations are never counted as turns.

The costliest step is the one with the largest cost. If no step has any cost, it is the longest step.

A step's moves are the moves after the previous step's last move, up to and including its own last move, which is the move that finishes it.

On solve 2 (21.99 s) with J Perm's list, pair 3 costs 2.40 s (0.32 s looking, 6 turns beyond `F' U' F`), PLL 1.00 s, pair 1 0.87 s, and pair 4 0.85 s.

## Checks

- `src/analysis/stepCost.test.ts`: looking beyond 0.3 s, turns beyond J Perm's, undone turns without J Perm's list, rotations, steps whose moves share a time, the costliest pick and its fallback.
- `src/viz/Splits.test.tsx`: opens on the costliest step with the reason, switches on click, picks again for a new solve, boxes line up with the graph's step lines, Open analysis, a solve with nothing to gain.
- `src/app/App.test.tsx`: the strip appears once the solve's analysis is saved, opens on the costliest step, hides while the timer runs, and opens the solve window.
