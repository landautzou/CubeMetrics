# Recap

**Goal:** one page that says how a set of solves went: what went well, where the time was lost, and what to practice next.

**Why:** the analysis explains one solve at a time. The recap shows what comes back in many solves, and turns it into a drill.

## What the owner decided

- The recap takes the whole page under the scramble. A Recap button sits under the mean.
- It opens on today's solves. Last 25 and Last 50 are one click away.
- It shows one graph: the time lost in each step, one bar for each step, with the two biggest in red. An earlier draft put looking, turning, lost time and the usual time in one bar, and that was hard to read. A graph answers one question.
- Lost time is slow recognition, pauses and unnecessary turns.
- Without the camera there is no drill, because the app cannot see which step was slow.
- Fixed rules choose what it says. It uses no AI.
- The spelling is American: practice, recognize.

## The rules

They are in `src/training/recap.ts`. The time lost in one step of one solve comes from `stepCosts` in `src/analysis/stepCost.ts`. "Fix first" in the solve window and the gain under the timer use the same figure, so a step shows the same loss everywhere (owner, 2026-12-26).

**Lost time in a step**, averaged over the solves in which the camera saw the whole step:

| Cause             | What counts                                                                          |
| ----------------- | ------------------------------------------------------------------------------------ |
| Recognition       | The look before the first turn, beyond 0.3 s                                         |
| Pauses            | Each stop of 0.5 s or more inside the step, beyond 0.3 s                             |
| Unnecessary turns | The step's turning time, without the pauses, times the share of its turns not needed |

- Unnecessary turns are those beyond the algorithm for the case. If the user solves the case their own way, that way is the measure, as in the trainer.
- Turns that line up the top layer before or after an algorithm are needed, unless they cancel.
- With no known algorithm, as in the cross, only turns that cancel are unnecessary.
- The two looks of a two-look OLL or PLL are one step here.

**The two biggest losses** are the steps that lost the most, from 0.05 s. Each links to the solve where its main cause was worst.

**The drill** comes from the biggest loss: up to 3 cases from that part of the solve, chosen by the same cause. A loss in the cross gives the cross. Start opens the trainer with only those cases picked.

**Went well** takes the first 3 that are true:

1. The fastest solve so far, if there are at least 12 earlier solves.
2. The best average of 100, 12 or 5 so far, the longest of them, if there was an earlier one to beat.
3. The step that got the most faster than in the solves before, from 0.1 s, with at least 5 solves on each side.
4. Getting faster: the last third of the solves is at least 1% faster than the first third, from 12 solves.
5. No +2 or DNF, from 12 solves.

If none is true, it names the fastest solve.

**Your usual** is the mean of up to 100 solves before the ones shown. It needs at least 12.

**Without the camera** the losses come from the times, at most two: solves far slower than the rest (more than one standard deviation above the mean), getting slower, and +2 penalties.
