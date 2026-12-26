# Spec: the solve window

Status: built 2026-12-23, from layout D of the solve window prototype. It replaces the window of one long page.

## Problem

The solve window put the time, the fields, the video, the graph, the cube and the lists on one page. Things that belong together sat apart, and boxes inside boxes hid what the groups were. The graph's time labels were below the fold. The better algorithm could only be watched from a made-up position, and the solve could only be moved through by its video.

## What the owner sees

The window has two pages, **Analysis** and **Solve**, in that order. An analysed solve opens on Analysis, and any other solve opens on Solve. The gain in the strip under the timer opens Analysis on that step, with Better chosen and nothing playing.

```
            Solve No. 24                                 Solve No. 24
          Solve   Analysis                             Solve   Analysis
 ------------------------------        ------------------------------------------------
                                          [ cube ]            Pair 4 F2L 14        3.88
            19.66                                             Recognition  1.25
                                        Yours  >  Better      Turning      2.63, 10 turns
  Comment   [              ]             ----|---- 5 TPS      Idle         0.86 before R
  Scramble  [ L2 D' F2 ... ]                                  Unnecessary  U' U' U' is one U
  Date      2026-12-23                                        Yours        y U R U' ...
  Video     Show Download Delete                              Better       y U R U' ...

 ------------------------------         Fix first [Pair 4 -1.5 s] [PLL -0.9 s]   3.5 TPS, 2 rotations
   OK   +2|DNF   Retry scramble         | Cross | P1 | P2 | P3 |  P4  | EO | OLL | PLL |
                                         ~~~~~~~~~~~~~~~~~~~~~~|~~~~~~|~~~~~~~~~~~~~~~~
                                         ==================|---------------------------

                                        Idle 7.7 s                 Unnecessary moves 4
```

Groups are told apart by space alone. The buttons along the bottom are on both pages.

## Solve page

- The time is in the lcd font. The space above and below it is equal, and its digits are centred by what is drawn, not by the font's boxes: a 1 leaves its left half blank. A DNF keeps its time. A longer time is drawn smaller in the same height, so the buttons do not move. DNF and the plus of a +2 are small and hang on either side of the digits, so the digits stay centred and do not move when either is set.
- Comment, Scramble (its name opens alg.cubing.net), Reconstruction when the turns were read, Date with Copy and Delete solve, and Video.
- Video has Show, Download and Delete, or Attach video when there is none. Show opens the Analysis page with the video.
- +2 and DNF switch on and off. A solve with neither counts as it is.

## Analysis page

The page is off when there is nothing to show. A failed solve shows why it failed, and its video if it has one.

**What fits.** The cube, the graph and the gaps share the height left by the text and the buttons, so the graph, its time labels and the slider under it show without scrolling at 1920x950, 1536x730 and 1366x650, with and without the video. The lists may need scrolling.

**The video** is hidden until Show or "Show video". It then sits at the top, with the graph under it and the cube below.

**Picked step.** The page opens on the step that cost the most, worked out as for the strip (see `last-solve-strip.md`). Recognition is the time before the step's first turn. Turning is the time from its first turn to its last, with its turns a second when it has three turns or more. Tilting or rotating the cube before that first turn counts as recognition. Idle is its longest pause that is not at its start. Average, and One-look when the case was solved in two looks, come from earlier solves with the same case.

**Fix first** holds up to three steps, most costly first, each with the time it cost. A step that would read 0.0 is left out.

**Idle and Unnecessary moves.** A pause is a gap of 0.5 s or more before a move, timed from the move before, or from the timer's start. It belongs to the step of the move that ends it, and is named by that move: "Pair 3, before the third U'". A run of turns of one face adds up to one turn or none: `U' U' U'` is one `U`, so 2 are unnecessary. `U U` is a half turn and wastes nothing. Rotations are left out. The lists have the longest first.

**Not seen.** Time in which the camera did not see the cube breaks the graph's line. It counts as neither idle nor turning, and TPS leaves it out. A red line on the graph says when it was. A step whose first turn was not seen has no recognition time.

**TPS** runs from the first turn to the last, for a step and for the whole solve, so neither the wait after the timer starts nor a step's recognition slows a step's number. It counts the gaps between turns: 13 turns have 12 gaps, so 13 turns in 2 s is 6.0 TPS. The whole solve's number still includes the recognition between steps. All of this is worked out from the saved moves, so solves saved earlier change too.

**A solve that was not finished** says in red which steps were left.

## Playing

- **Yours** plays the solve from the step's first turn to the end, at the speed it was solved. Pauses after the first turn are kept.
- **Better** plays only that step's better algorithm, from the position the step really started in, and stops. It is greyed out when there is none. For the cross it is one of the shortest ways there is, 8 turns or fewer, preferring turns that are easy to make, after turning the cross colour to the bottom. "Better" is the name everywhere outside the setup of the list.
- Clicking a step, Yours or Better shows the starting position at once, waits 0.3 s, then plays. The play button waits 0.3 s too.
- A half turn is shown as two quick quarter turns.
- **The speed slider** works at once, also while playing. For Yours it starts at the solve's own turns a second, which is real speed, every time a solve is opened. Moving it scales the whole solve, pauses included, so the rhythm is kept, and the video plays at the same rate (a browser allows 1/16 to 16 times). A mark on the track shows real speed, and the handle snaps to it when dragged near. For Better it sets the turns a second, 1 to 9. The app remembers that one, and it starts at 5.
- **The slider under the graph** moves through the solve like a video's. It is on the graph's time axis. Dragging it pauses, chooses Yours, and moves the cube, the video and the picked step. The layers turn with it, forwards and backwards, and stop part way when it stops part way through a turn. A turn ends at its recorded time and is spread over up to 0.4 s before it, or the time since the turn before. Play goes on from there. The arrow keys move it by half a second. Through a stretch that was not seen, the cube keeps its last known position.
- With the video showing, Yours follows the video's own clock, and the video's own controls move the cube too. While Better plays the video stands still at the step.
- **Looking ahead.** During the cross and the pairs, solved pieces and the ones being solved keep their colours. The next pair is at half brightness, and everything else is nearly black. During the last pair the whole last layer is at half brightness. From OLL on every piece has its colours. A step whose pieces cannot be worked out is shown in full colour. The owner picked half brightness on 2026-12-24 from 30 to 90%.
- The cube is seen from the front, a little above and a little to the left, so three faces show. Dragging spins it around its own upright line and tips it, over the top as well, so it never leans to one side. A click turns it back, and never plays or pauses. A drag never counts as a click.

## Checks

- `src/analysis/playback.test.ts`: which turn is being made at a time and how far it is, half turns, the position a better algorithm starts from.
- `src/analysis/lookAhead.test.ts`: which pieces are next and which are hidden at each step.
- `src/analysis/crossSolver.test.ts`: every cross in 8 turns or fewer, and never longer than needed.
- `src/analysis/stepCost.test.ts`: pauses, unnecessary moves, rotations, stretches not seen.
- `src/viz/Analysis.test.tsx`: the picked step, Fix first, the lists, playing, both sliders, the video, stretches not seen, unfinished and failed solves.
- `src/viz/SolvePopup.test.tsx`: the pages, the penalty buttons, the fields and the video buttons.
- `src/platform/browser.test.ts`: the two cubes, turning the solve's cube any way round and back.
- `src/app/App.test.tsx`: a saved solve's window, the link from the strip, and the remembered speed.
