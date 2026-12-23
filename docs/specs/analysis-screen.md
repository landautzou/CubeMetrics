# Spec: the analysis in the solve window

Status: built 2026-12-23, from prototype C on the design board.

## Problem

The solve window drew each step as a coloured band and listed every step in rows. It did not say which step to work on, when the solver held still, or which turns undid each other. The Download button wrapped under the file size. Hide video and Hide cube sat together under the cube, away from the video. A Play button sat with the video, apart from the cube it moved. The 3D cube was seen from an angle no solver sees.

## What the owner sees

Below the time and the fields, a full-size solve window shows:

```
 Fix first [Pair 3 −2.4 s] [PLL −1.0 s] [Pair 1 −0.9 s] [Holding still 4.4 s] [Undone turns 10]

 4.1             7
 turns a second  rotations
 | Cross | P1 | P2 |  P3  | P4 | EO | OLL | PLL |   <- one box per step, on the graph's time line
  ▬       ▬▬        ▬  ▬               ▬  ▬         <- each time the solver held still
 ~~~~~~~~|~~~~|~~~~|░░░░░░|~~~~|~~~~|~~~~~|~~~~~   <- turns a second, the picked step shaded

 +-----------------------+   Pair 3 F2L 3                          3.74
 |        3D cube        |   Look        0.62
 +-----------+-----+-----+   Turning     3.12 · 9 turns, 2 rotations
 |Whole solve|Yours|J Perm's Held still  0.66 before the third U'
 [Hide cube]     Undone      U' U' U' is one U · R R' cancel
                 You         y' U' U' U' R R' U y' R' U' R
                 J Perm      F' U' F
                 At your pace: 1.0 instead of 3.1, 2.1 s faster

 Holding still                 4.4 s   Turns that undid each other   10
 1.17  Start of Pair 1                 Cross   L L' cancel
 0.80  Start of PLL                    Pair 2  B' B cancel
 0.66  Pair 3, before the third U'     Pair 3  U' U' U' is one U
 ...                                   ...
```

- Turns a second and the number of rotations sit above the graph in cstimer's digits, like the time. Their labels are in the text font (see `one-look.md`).
- A saved video sits beside the time and the fields. Download video and Hide video sit centred under it. The fields keep the video's size and Delete video.
- The graph keeps its speed line, ticks, a tick per move, the hover readout, the playhead, and clicking or the arrow keys to move the video. A 2 px line marks where each step starts. A dashed line marks the solve's average turns a second.
- The video has its own play controls. Whole solve, under the cube, plays the solve on the cube with or without a video.
- A failed solve still shows why it failed, as before.

## The rules

**Picked step.** The window opens on the step that cost the most, worked out as for the strip under the time (see `last-solve-strip.md`). Clicking a step's box picks it and moves the video and the cube to the step's start without playing. A Fix first chip picks its step and leaves the video where it is. Each solve opens on its own costliest step.

**Held still.** A pause is a gap of 0.5 s or more before a move. It is timed from the move before, or from the timer's start for the first move. A rotation is a move, so it ends a pause. A pause belongs to the step of the move that ends it.

- When that move is the step's first, the pause is the start of the step: "Start of Pair 1".
- Otherwise it is named by the move, counted among the step's own moves: "Pair 3, before the third U'". When the step makes that move once, it is "before U'".

**Undone turns.** A run of turns of one face adds up to one turn, or to none. `U' U' U'` is one `U`, so 2 turns are wasted. `R R'` and `U2 U2` cancel, so 2 are wasted. `U U` is a half turn and wastes nothing. Rotations are left out.

**Fix first.** Up to three steps come first, most costly first, each with the time it cost. Then the time held still in all pauses, then the turns wasted in all runs. A chip that would read zero is left out. Holding still and Undone turns scroll their list into view.

**Turns a second and rotations.** Turns a second counts turns, not rotations, from the first step's start to the last step's end. Rotations count the x, y and z moves made in the solve, not how the cube was held when the timer started.

**The picked step.** Look is the time before its first turn. Turning is the time from its first turn to its last, with the turns and rotations made. Held still is its longest pause that is not at its start. Undone lists its runs. When J Perm's algorithm has fewer turns, "At your pace" gives his turns at this step's seconds a turn, against this step's turning time. Averages over earlier solves with the same step and case sit at the bottom, as the step rows had them.

**The lists.** Pauses are listed longest first. Runs of undone turns are listed most wasted first, and in solve order when they waste the same.

**Yours and J Perm's.** Yours plays the step's own moves, rotations included, from where the cube was when the step began: the scramble, the hold at the timer's start, then every move before the step. J Perm's plays his algorithm for the step's case, set up so the last layer is on top. It is greyed out when his list has no algorithm for the case. Playing or moving the video brings the cube back to the solve.

**Whole solve.** Whole solve plays the solve on the cube at the speed it was solved, and the graph's playhead moves with it. It starts where the playhead is, or from the scramble when the playhead is at the end or not yet shown. Clicking it again pauses. Clicking the graph while it plays goes on from the clicked time. Yours, J Perm's and Hide cube stop it. When the solve has a video, Whole solve plays and pauses the video instead, so the cube and the video stay together. A solve whose video was not kept can still be replayed in full from its moves.

**The cube's view.** Every 3D cube is seen from straight in front of its front face, 35° above it, as a solver sees the cube in their hands. While the video plays, a rotation turns the cube. Moving the video back, or forward by more than 12 moves, jumps the cube to the new position, rotations included. A shorter move forward turns the cube through its last few moves.

**Download.** Download stays in the fields only while the video is not shown, for instance while it loads.

## On a real solve

On solve 2 (21.99 s): 90 turns and 7 rotations, 4.1 turns a second. The solver held still for 4.4 s in 6 pauses, the longest 1.17 s at the start of pair 1. Turns that undid each other wasted 10 turns in 5 runs. With J Perm's list, pair 3 costs 2.40 s and is picked first.

## Checks

- `src/analysis/stepCost.test.ts`: the 0.5 s rule, the first move timed from the start, rotations ending a pause, which occurrence of a move, the start of a step, what a run of undone turns adds up to, turns a second and rotations.
- `src/viz/Analysis.test.tsx`: the costliest step first and what its panel says, pace, the Fix first chips and their order, picking from a box or a chip, the graph's step lines, shading, pauses and average, Yours and J Perm's on the cube, the video and cube buttons, Whole solve with and without a video, the two lists, the averages.
- `src/viz/SolvePopup.test.tsx`: Download moves under the video once the video shows.
- `src/platform/browser.test.ts`: the cube's view.
- `src/app/App.test.tsx`: a saved solve opens on its costliest step with its average, J Perm's algorithm once his list is kept, and Download video.
