# Spec: make the CubeMetrics codebase readable by structure, names and enforced rules

Status: draft, not yet published to an issue tracker (none is configured for this repo; run `/setup-matt-pocock-skills`, then publish with the `ready-for-agent` label).

## Problem Statement

CubeMetrics is small (about 2,000 lines of app code outside the prototype), but reading it still takes hunting. From the maintainer's side:

- **Where things live is not obvious.** Modules are grouped by accident: the cstimer file format lives in `export/`, the stats maths is in `stats/`, the cube net drawing sits inside `app/`, and browser glue (audio, file download, storage) is spread across `main.tsx` and `App.tsx`. A new reader has to open files to learn what they do.
- **One component does too much.** `App` is about 360 lines. It holds persistence, scramble fetching, global keyboard handling, the stats table, the solve list, the export button, the solve popup and two helper components. Reading any one behaviour means reading all of them.
- **Comments rot.** About 98 comment lines sit in the non-prototype code. Several explain workarounds that the structure should already prevent, such as the note that the scramble worker must not share a chunk with the entry file, or the note that a space released in another window never reaches the page. Comments like these go stale, and once they are stale nobody trusts the rest of them.
- **Mistakes repeat.** The same explanations get re-given to agents and to the maintainer. Each one is a sign that the rule should be enforced by a check or a better structure, not written down again.
- **Internals leak.** Timing constants and helper functions are exported from modules, so a reader cannot tell which parts are the public contract.
- **The prototype is inside the product source.** The throwaway prototype is about 1,100 lines under the app folder and is wired into the entry file behind a dev-only query flag.

## Solution

Make the layout and the rules carry the context, so a reader can predict where to look:

- A small set of conventional top-level folders, one per concern, with a rule that domain code cannot depend on screen or browser code. A dependency check fails the build when a bad import appears, and the error says which folder to use instead.
- Almost no comments. Names and small functions say what the code does. Each "why" comment that remains is replaced by a lint rule whose error message is the explanation, so the guidance sits where it is enforced.
- A narrow public surface for each module. Small well-named exports; the messy parts stay private behind them.
- The screen is split into named components and hooks, so `App` reads as a composition of parts.
- A standing practice: whenever the same explanation is given twice, it becomes a check, a type, or a structure change. It is not added as more prose.

## User Stories

1. As a maintainer, I want to know which folder holds a given kind of code from its name alone, so that I don't have to open files to find it.
2. As a maintainer, I want the timer's rules to live in one folder with no screen code, so that I can read and test them without a browser.
3. As a maintainer, I want the statistics code in its own folder, so that the averages are easy to find and check.
4. As a maintainer, I want the cstimer file format (read and write) in one folder, so that every format rule is in one place.
5. As a maintainer, I want the cube net drawing in a visualisation folder, so that drawing code is separate from the cube model.
6. As a maintainer, I want browser glue (audio, download, storage, scramble loading) in a platform folder, so that the entry file only wires things together.
7. As a maintainer, I want a dependency check to fail when domain code imports screen or browser code, so that the layering cannot quietly erode.
8. As a maintainer, I want the dependency-check error to say which folder the import should come from instead, so that I can fix it without reading the rule's documentation.
9. As a maintainer, I want the entry file to contain only wiring, so that I can see the whole app's dependencies in one short file.
10. As a maintainer, I want the top-level screen component to be a short composition of named parts, so that I can see the layout of the screen at a glance.
11. As a maintainer, I want the top bar, stats panel, solve list, time display and solve popup to be separate named components, so that I can change one without reading the others.
12. As a maintainer, I want the solve-saving logic (load, save, add, change penalty, delete) in one hook, so that persistence rules are not mixed into the screen.
13. As a maintainer, I want the timer's keyboard handling in one hook with a clearly named key-to-event mapping, so that I can see every key the app responds to in one place.
14. As a maintainer, I want the popup's key handling to be decided in one visible place, so that the rule "keys belong to the popup while it is open" is not spread across handlers.
15. As a maintainer, I want the "current time" redraw trigger to have a descriptive name, so that I know why the screen re-renders every 30 ms.
16. As a maintainer, I want the penalty choices defined once, so that the popup buttons, the stored data check and the statistics cannot disagree.
17. As a maintainer, I want the solve list rows to carry their own solve reference, so that I don't need non-null assertions that depend on two arrays lining up.
18. As a maintainer, I want exported functions to be the only public surface of a module, so that I can tell at a glance what other code may depend on.
19. As a maintainer, I want timing constants to stay private to the timer module, so that changing one does not require changing the screen.
20. As a maintainer, I want the codebase to contain no ordinary comments, so that I never have to decide whether a comment is still true.
21. As a maintainer, I want a lint check that flags comments and tells me to rename or extract instead, so that the rule is enforced where I write code.
22. As a maintainer, I want the few legitimate exceptions (such as type-checker directives that must carry a reason) to be listed in the lint configuration, so that the exceptions are visible and reviewed.
23. As a maintainer, I want the reason the scramble loader is loaded lazily to be enforced by structure (its own platform module plus a dependency rule), so that nobody can remove the lazy load without the check failing.
24. As a maintainer, I want the reason a page blur drops a held key to be captured by the timer's event names and tests, so that the explanation is not needed in a comment.
25. As a maintainer, I want the reason the download link is added to the page before clicking to be captured by a named helper and its test, so that the explanation is not needed in a comment.
26. As a maintainer, I want the prototype out of the product source, so that the app folder contains only shipping code.
27. As a maintainer, I want the approved prototype kept as a reference (not deleted) until the cstimer look is finished, so that approved design work is not lost.
28. As a maintainer, I want the tests to keep passing at every step of the refactor, so that each change is verified before the next one.
29. As a maintainer, I want each refactor step to be a separate reviewable change with no behaviour change, so that review is about structure only.
30. As a maintainer, I want the tests to describe behaviour (what a user sees and does) rather than internal call paths, so that the refactor does not require rewriting them.
31. As a future contributor (human or agent), I want to find the right folder for new code from the folder names and the layering rule, so that I don't copy the nearest example into the wrong place.
32. As a future contributor, I want a lint message to tell me the fix when I break a rule, so that I don't need to ask how the codebase is organised.
33. As a future contributor, I want a short list of the enforced rules that I can read in one sitting, so that I know what the checks will catch before I run them.
34. As a future contributor, I want new behaviour to be added by extending a named module rather than the screen component, so that the screen stays short.
35. As a maintainer, I want a record of the layout decisions (folder meanings and the layering rule) kept next to the code, so that the decisions survive without re-explaining them.

## Implementation Decisions

### Layout

- Keep the existing domain modules as top-level folders: the timer module, the cube model module and the statistics module. They hold pure logic with no screen or browser imports.
- Rename the cstimer format module's folder to a parsing folder, which holds the cstimer file format in both directions. Reading (import) support is expected to follow, so the name should cover both.
- Move the cube net drawing and the screen components into a visualisation folder, with the screen composition kept in the app folder. The app folder becomes the only place that imports from all the others.
- Add a platform folder for browser adapters: audio, file download, storage with its in-memory fallback, and the lazily loaded scramble source.
- Keep tests next to the code they test. The codebase already does this, and a separate tests folder would make a reader jump between two trees. (This departs from the suggestion to use a tests folder; the reasoning is that colocated tests are already the convention in every module.)
- Move the throwaway prototype out of the product source into a folder at the repository root, only after the cstimer look work in the other spec is finished. It is the approved design reference, so it is not deleted in this work.

### Layering rule

- Domain modules (timer, cube, statistics, parsing) must not import from the visualisation, app or platform folders, and must not import React.
- The platform folder must not import from the app or visualisation folders.
- The app folder may import from any folder.
- Enforced by a dependency-check tool added as a development dependency, configured with these rules. Each rule's error message names the folder the import should come from instead. Exact tool choice (for example a dependency-graph checker or an ESLint import-restriction rule) is left to the implementer; the rule set above is the decision.
- The dependency check runs in the same command as the type check and tests, so it is part of the normal build gate.

### Comments

- No comments in the codebase. The only exceptions are type-checker suppression directives, and each must carry a reason in its own text.
- Enforced by a lint rule that reports any comment (including documentation blocks) with a message of the form: rename the thing or extract a function so the code states what the comment would have said; if a rule genuinely needs explaining, the explanation belongs in the lint message, not in the code.
- Existing "why" comments are removed in the same change that makes their point true by structure (see the decisions below). A comment is only deleted when the structure or check that replaces it exists.

### Behaviour that must be captured by structure, not comments

- **Lazy scramble loading.** The scramble source lives in its own platform module, loaded dynamically from the entry file. The dependency rule forbids the entry file and the worker-facing code from statically importing the scramble library. The lint message for that rule explains the worker-chunk reason.
- **Download.** The download helper is a named function in the platform folder with a test that checks the link is attached and clicked and then removed, and that the object URL is revoked later.
- **Storage fallback.** The fallback logic is a named function with a test for the blocked-storage case.
- **Held key lost on blur.** The timer's blur event and its test express this. The name of the event already says that a release may not arrive.
- **Popup gating.** A single function decides whether a key goes to the popup or to the timer, named for that purpose, with a test.
- **Persisted solves.** The stored-data check is a named validator with tests for bad data, as it is now.

### Module interfaces

- The timer module exposes its state machine entry point, its view function, the initial state, and the event and effect types. Timing constants are private unless a test needs them through the public surface; the tests should use behaviour where they can.
- The statistics module exposes the compute function and the solve and penalty types. Helper functions stay private.
- The parsing module exposes the export function, and the import function when it is added.
- The screen composition takes the same dependency object it takes today. No new injection seams are added.
- Penalties are defined once as a constant with a derived type. The popup buttons, the stored-data check and the statistics read from that constant.
- The solve list receives rows that carry their solve identity, so no index-matching assertion is needed.

### Refactor steps (each a separate change with no behaviour change, all tests green)

1. Pure moves: split the screen's components into their own files under the visualisation and app folders. The prototype is not touched in this step.
2. Extract the solve-saving hook and the timer hook. The screen becomes a composition.
3. Extract the key-to-event mapping and the popup gating function.
4. Rename the cstimer module's folder to the parsing folder; move the cube net and components as planned.
5. Move browser glue into the platform folder and make the entry file wiring only.
6. Add the layering check, then the comment lint rule with the allowlist. Add them in that order so the comment rule can be checked against a tree the layering rule already passes.
7. Remove the comments, replacing each with the structure or check that carries it.

### Sequencing with the open cstimer spec

- The cstimer look spec (in the same docs folder) is in progress and expects to add many components to the screen. Steps 1 and 2 above should land before that backend and connection work, or be coordinated with it, to avoid a large merge conflict in the screen file.

## Testing Decisions

- A good test here checks what a user sees and does, or what a pure function returns for given inputs. It does not check which internal function was called, the order of internal calls, or the exact structure of intermediate state unless that structure is the public contract.
- Refactoring must not change any test's expectations. If a test has to change to fit a move, the change is a bug in the move, not a test update, unless the test was checking an internal detail that is now private.
- The layering check and the comment rule are themselves tested: each is shown to fail on a deliberately bad example, and the fix message is checked to name the right folder or the right replacement.
- Modules and their existing tests:
  - Timer: the state machine and view tests (existing).
  - Statistics: the compute tests (existing).
  - Parsing: the export tests (existing).
  - Cube model: the model and oracle tests (existing).
  - Screen: the app-level tests drive the full screen through the dependency object, with the clock, storage, scramble, download and sound all replaced (existing, extended as the parts are extracted).
- Prior art: the existing test files in each module, and the app-level test that already injects every dependency. The app-level test is the highest seam and is the one place UI behaviour is checked; no new seams are added for the refactor.
- The test setup file registers the component-test matchers and stays as is.

## Out of Scope

- Changing any user-visible behaviour, layout, fonts or colours. Those belong to the cstimer look spec.
- Building the cstimer import (reading files). The parsing folder is named for it, but the import itself is separate work.
- Adding a state management library, a router, or any new runtime dependency.
- Rewriting the prototype or deciding between its variants. It is moved, not changed, and not deleted.
- Reformatting code that is not being moved or changed.
- Auto-generated documentation or a documentation site.

## Further Notes

- Terms used here (timer, solve, penalty, scramble, statistics, parsing, platform, visualisation) should match the names in the code once renamed. No project glossary or architecture decision records exist yet; if they are added later, this spec should link to them.
- Working tree state at the time of writing: uncommitted changes exist in the entry file and the package manifest, and the prototype folder is untracked. Commit or stash those before step 1 so the refactor diffs stay clean.
- The principle is "explain once, then enforce": the first time a rule is needed, add the check; do not add it to a guidance file alone.
- Success looks like: a new reader can name the folder for any feature from the list in the layout section, can read the screen composition in one screen of code, and finds zero ordinary comments in the code.
