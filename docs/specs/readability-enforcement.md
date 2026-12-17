# Spec: enforce readability with standard tooling, finish the layout, and deepen modules

Status: implemented, with three departures. The linter is oxlint, not ESLint: typescript-eslint cannot load TypeScript 7, and the maintainer chose oxlint over a second compiler. The layering rule lives in the local plugin, not in restricted-import rules, because those cannot see dynamic imports or name the importing folder. Tests now use only the vitest globals, enforced by a lint rule, after a second instance of the vitest module broke test files a second time. Follows `codebase-readability.md` in this folder, which is mostly implemented (folders by concern, layering check, no-comments rule, solve and timer hooks pulled out of the screen).

## Problem Statement

CubeMetrics is a small personal timer (about 1,900 lines of app code, 1,600 of tests). The earlier readability pass gave it folders by concern and two custom checks. Reading it is still harder than it should be, and the rules that keep it readable are not enforced everywhere:

- **No standard tooling and no CI.** There is no formatter and no linter. The only gate is `npm run typecheck`, which someone has to remember to run. A push that breaks the type check, the layering rule or the comment rule is not caught by anything.
- **Formatting varies by file.** Line lengths range from 80 to 160 characters, and wrapping depends on whoever wrote the file. Diffs mix formatting with logic.
- **The rules live in a custom script.** Layering and comments are checked by a hand-written script with its own import regex. Editors don't show its errors, and every new rule means more custom parsing.
- **One folder is misnamed and one is not checked.** `parsing/` contains no parsers. It holds three exporters: cstimer JSON, CSV, and round-stats text. `settings/` is pure logic, but the layering rule does not list it, so nothing stops it importing screen code.
- **There is no README.** A new reader gets no project layout and no list of the rules the checks enforce.
- **Saving data is split across three places.** The solve keys and validation are in the app folder. Settings loading and the old-key migration are in the settings module. The screen calls a generic save function with the settings key itself. There are three storage types, one for each of these places.
- **The screen does statistics work.** It works out round windows from the stats module's window table, computes personal bests from per-solve stat times, and builds an export filename that repeats the CSV filename's date stamp. The round-stats text builder calls the trimming helper directly. Because of this, the stats module has to export its internals.
- **Platform adapters are shallow.** There are five files of 4–18 lines, each exporting one function. The entry file then wraps five more browser calls in lambdas. The interface (all the files plus the entry file) is about as big as the implementation behind it.
- **Internals are exported.** Timer constants, the default stats options, effective time, the stat value type and the theme names are all exported, but nothing outside their module uses them.
- **The screen bypasses the injected clock.** The CSV export calls `new Date()` directly instead of using the clock passed in through the dependency object, so tests can't control its timestamp.

## Solution

Four stages, in order, each a run of small commits with every check green. Nothing visible to the user changes.

1. **Tooling as enforcement.** Prettier formats the code, ESLint lints it, and `tsc` keeps strict type checking. One `npm run check` command runs format-check, lint, type check and tests, and a GitHub Actions workflow runs that same command on every push and pull request. The whole codebase is reformatted once, in a single commit that `git blame` ignores.
2. **Clear layout.** Rename the exporters folder so its name says what it holds. Add settings to the layering rule. Remove the custom script by moving its rules into ESLint. Add a README with a short project layout and a table of the enforced rules.
3. **Self-documenting code.** `src/` already has no comments. Bring the remaining code outside `src/` to the same standard, keeping only comments that explain why. Split the remaining large screen function into named parts. Move the custom rules into ESLint with the same fix-naming messages, so editors show them as you type.
4. **Deep modules.** One module owns saved data, the stats module owns rounds and personal bests, one platform module returns every browser adapter, and every export that no other module uses becomes private.

## User Stories

1. As the maintainer, I want one command that runs every check, so that I don't have to remember four.
2. As the maintainer, I want CI to run that same command on every push and pull request, so that a broken rule is caught even when I forget to run it.
3. As the maintainer, I want CI and my machine to run identical checks, so that "passes locally" means "passes in CI".
4. As the maintainer, I want CI to install from the lockfile, so that a dependency update can't silently change the result.
5. As the maintainer, I want CI to use a pinned Node version that I can also select locally, so that tooling behaves the same in both places.
6. As the maintainer, I want an auto-formatter, so that I never review or argue about whitespace.
7. As the maintainer, I want a format-check step that fails on unformatted code, so that formatting can't drift.
8. As the maintainer, I want the formatter's line width close to the code's current style, so that the one-time reformat changes as few lines as possible.
9. As the maintainer, I want the one-time reformat in its own commit with no logic changes, so that I can review it by skimming and skip it in blame.
10. As the maintainer, I want `git blame` to skip the reformat commit, so that each line still shows the commit that last changed its meaning.
11. As the maintainer, I want the formatter not to fight the linter, so that formatting never causes a lint error.
12. As the maintainer, I want a linter with the recommended JavaScript, TypeScript and React-hooks rules, so that common bugs such as missing hook dependencies are caught.
13. As the maintainer, I want strict TypeScript to stay on, including unchecked index access, so that the type check keeps catching what it catches today.
14. As the maintainer, I want the vite config and test files checked too, so that no part of the repo is outside the gate.
15. As the maintainer, I want the layering rule enforced by the linter, so that my editor shows a bad import as I type it.
16. As the maintainer, I want each layering error to name the folder to use instead, so that I can fix it without reading the rule.
17. As the maintainer, I want the settings module covered by the layering rule, so that it can't start importing screen or browser code.
18. As the maintainer, I want the no-comments rule enforced by the linter with the current message, so that I'm told to rename or extract right where I typed the comment.
19. As the maintainer, I want the rule that the scramble library loads only through the one lazy import kept, with its current message, so that nobody can break the scramble worker by adding a static import.
20. As the maintainer, I want the custom structure script deleted once the linter carries its rules, so that I only have one tool to read and maintain.
21. As the maintainer, I want every custom rule tested against a bad example, so that I know it fails on a real mistake and not only passes on good code.
22. As the maintainer, I want lint exceptions written on the offending line with a reason, so that every exception is visible in review.
23. As the maintainer, I want the exporters folder named for what it holds, so that I don't look in a folder called parsing and find no parsers.
24. As the maintainer, I want the folder name to also cover importing cstimer files later, so that the name stays right when that work lands.
25. As the maintainer, I want a README with a one-line purpose for each folder, so that a new reader knows where code goes without opening files.
26. As the maintainer, I want the README to list each enforced rule next to the check that enforces it, so that I know what the checks will catch.
27. As the maintainer, I want the README to list the commands to run, test and check, so that setup takes one read.
28. As the maintainer, I want the build-info file ignored by git, so that the working tree is clean after a type check.
29. As the maintainer, I want the comments outside `src/` to be only "why" comments, so that the build config explains its chunking workaround and nothing else.
30. As the maintainer, I want the screen's keyboard handling in its own named hook, so that the screen function reads as a list of parts.
31. As the maintainer, I want the screen's round-stats dialog handling in one named place, so that opening a round, showing its text and exporting it read together.
32. As the maintainer, I want all saved data (solves and settings) handled by one module, so that storage keys, JSON, validation and write-failure handling are written once.
33. As the maintainer, I want the storage keys private to that module, so that the screen never touches a raw key.
34. As the maintainer, I want the old inspection setting's migration hidden inside that module, so that the settings definitions don't know about storage.
35. As the maintainer, I want one storage type used by the platform, the saved-data module and the screen, so that I don't compare three versions of the same type.
36. As a cuber, I want my existing saved solves and settings to load after the refactor, so that I lose nothing.
37. As the maintainer, I want the stats module to answer "which solves make up this round, and which are trimmed", so that the screen and the round-stats text don't each work it out.
38. As the maintainer, I want personal bests computed in the stats module, so that the screen does no time arithmetic.
39. As the maintainer, I want the stats module's helpers (window sizes, stat time, trimming, effective time, defaults) private, so that its public surface is computing stats and rounds plus the types.
40. As the maintainer, I want the timer's timing constants private, so that the timer's public surface is its state machine, its view and their types.
41. As the maintainer, I want the theme names private to the settings module, so that its exports are the ones the option dialog and screen actually use.
42. As the maintainer, I want the penalty values defined once, so that validation, statistics and the popup can't disagree.
43. As the maintainer, I want the export filenames (cstimer and CSV) built by the module that writes those formats, sharing one date stamp, so that the date stamp code isn't repeated in two places.
44. As the maintainer, I want every timestamp to come from the injected clock, so that tests control every date the app writes.
45. As the maintainer, I want one platform module that builds every browser adapter, so that the entry file just creates the platform and renders the app.
46. As the maintainer, I want the platform contract defined in the platform folder and used by the screen, so that the dependency points from the screen to the platform and the layering rule stays simple.
47. As the maintainer, I want the voice list to load only when the platform is created, so that importing a module has no side effects.
48. As the maintainer, I want any module whose interface is as large as its implementation flagged and either merged or deepened, so that each file I open does real work.
49. As the maintainer, I want every structural step to be its own commit with tests unchanged, so that I review structure separately from behaviour.
50. As the maintainer, I want the plan shown before any structural change, so that I can redirect it before files move.
51. As a future agent working in this repo, I want lint errors that name the fix, so that I take the right path without being told twice.
52. As a future agent, I want the README's layout and rules table, so that I put new code in the right folder on the first try.

## Implementation Decisions

### Stage 1: tooling

- **Formatter: Prettier.** Print width is 120, chosen to match the code's current wrapping and keep the one-time diff small. Everything else stays at Prettier's defaults, which already match the code (double quotes, semicolons, trailing commas). The formatter ignores the build output, the lockfile, fonts and the JSON/text fixtures, since fixtures are copied byte for byte from cstimer.
- **Linter: ESLint with a flat config.** Presets: the recommended JavaScript rules, typescript-eslint's `strict` and `stylistic` sets, React-hooks recommended, and the Prettier compatibility preset last so that formatting rules never conflict.
- **Type-aware linting depends on the TypeScript version.** The repo uses TypeScript 7 (the native compiler), which has no JavaScript compiler API. If typescript-eslint supports TypeScript 7 when this lands, turn on its type-checked presets. If not, use the presets that need no type information, leave typing to `tsc`, and do not install a second TypeScript just for linting. Note which case applied in the commit message.
- **Type check: keep the current strict settings unchanged.** Widen what the type check covers so that every TypeScript file in the repo is checked, including the custom lint rules and their tests.
- **Scripts:** `format` writes formatting; `check` runs, in order, format-check, lint, type check and tests. It stops at the first failure and prints each stage's own output. The build keeps its type check. The structure script step comes out of the build when stage 2 deletes that script.
- **CI:** a single GitHub Actions workflow that runs on `push` and `pull_request` for all branches. Steps: check out, set up Node from the version file in the repo with the npm cache on, `npm ci`, `npm run check`. Tests are included even though the request named only three checks, because CI and local should run the same command and the tests are fast.
- **Node version:** pin the current LTS major line in a version file at the repo root, and add a matching `engines` field.
- **One-time reformat:** a dedicated commit that contains only the Prettier output. Its hash goes into a blame-ignore file at the repo root, committed separately, since the hash exists only after the reformat commit.
- **Housekeeping:** ignore the TypeScript build-info file.

### Stage 2: layout

Target layout, with each folder's job (this is the README's layout section):

| Folder     | Holds                                                                                             | May import     |
| ---------- | ------------------------------------------------------------------------------------------------- | -------------- |
| `timer`    | Timer state machine and its view. Pure.                                                           | domain folders |
| `cube`     | Cube model: scramble to facelets. Pure.                                                           | domain folders |
| `stats`    | Solves, penalties, averages, rounds, personal bests, time formatting, list query. Pure.           | domain folders |
| `settings` | Setting definitions, defaults, themes, validation. Pure.                                          | domain folders |
| `formats`  | cstimer and CSV file formats, round-stats text, export filenames. Pure.                           | domain folders |
| `platform` | Browser adapters behind one platform contract.                                                    | domain folders |
| `viz`      | React components that draw what they are given.                                                   | domain folders |
| `app`      | Screen composition, hooks, saved data, key handling. The only folder that imports all the others. | anything       |
| `fixtures` | Test data copied from cstimer.                                                                    | —              |

- **Rename `parsing` to `formats`.** This reverses the earlier rename from `export`. Both names fail the "obvious from where it lives" test: the folder holds only exporters today, and an importer is planned. `formats` describes both.
- **Domain folders:** `timer`, `cube`, `stats`, `settings` and `formats`. Adding `settings` closes the current gap.
- **Layering rules carried into ESLint:**
  - Domain folders may not import from `app`, `viz` or `platform`, and may not import React.
  - `platform` may not import from `app` or `viz`.
  - `viz` may not import from `app` or `platform`.
  - The scramble library may be imported only by the platform module, and only with a dynamic import.
  - Each error message stays the current message, updated for the new folder names.
- **Implementing the rules:** use ESLint's restricted-import rules, scoped by file pattern, for every rule they can express. Use a small local ESLint plugin, kept in the repo, for the two they can't: the no-comments rule, and "the scramble library only via dynamic import". The custom structure script and its test are deleted in the same commit that adds the replacement rules and their tests.
- **Tests stay colocated** with the code they test. This is the existing convention and was decided in the earlier spec.
- **README:** a short purpose line, commands (dev, test, check, build), the layout table above, and a rules table that pairs each rule with what enforces it (formatter, ESLint rule name, type check, test). The rules table is the place to update when a new rule is added.

### Stage 3: comments and names

- `src/` already has no comments, and the lint rule keeps it that way. The rule's scope is `src/` plus the local lint plugin.
- Outside `src/`, the vite config's comments explain the worker-chunk workaround. They are "why" comments and stay. The other comments outside `src/` go with the deleted custom script.
- Split the screen function into named parts:
  - A global-keys hook that owns the key-down and key-up listeners, key routing and the "are you typing" read.
  - A round-dialog piece that owns opening a round and the round text and CSV export it triggers.
  - The screen becomes state, these hooks and the component tree.
- Replace the CSV export's direct `new Date()` with the injected clock. This is the only code-path change, and it is invisible to users.

### Stage 4: deep modules

- **Saved data (in the app folder).** Its interface: load solves, save solves, load settings, save settings, each taking the single storage type.
  - Hidden behind it: the storage keys, JSON encoding, the saved-solve validator, swallowing write failures, and migrating the old inspection key.
  - The settings module gives up its loader and instead exposes one pure function that turns an unknown value into valid settings, filling defaults and dropping invalid values.
  - The solves hook stays: it owns React state. It calls save solves instead of a generic save with a key.
- **Single storage type.** Defined by the platform contract as get, set and remove item. The saved-data module and the screen use that same type.
- **Stats rounds and personal bests.** The stats module exposes a round lookup. Given the solves, a measure (single, mo3, ao5, ao12, ao100) and "current" or "best", it returns the round's solves, its start position and which of them are trimmed, or nothing if there is no round. It also exposes personal-best positions.
  - The round-stats text builder takes a round instead of recomputing trimming.
  - The screen stops reading window sizes and stat times.
  - Window sizes, stat time, trimmed indices, effective time, the default options constant and the stat value type become private.
- **Penalties defined once.** The stats module exposes a constant list of penalties and derives the penalty type from it. Validation and the popup read from that list.
- **Timer surface:** the step function, the view function, the initial state, and the state, event, effect, options, view and display types. The two timing constants become private.
- **Settings surface:** drop the theme-names export.
- **Format surface:** add an export filename function, one for each format, sharing a private date stamp. The screen's own filename helper is deleted.
- **Platform contract.** The dependency-object interface moves from the screen to the platform folder, named as the platform contract. The screen's props take it.
  - One platform module exposes a single function that creates the browser platform. It holds the five current adapters plus the lambdas now in the entry file: clipboard, open URL, confirm, clock and today.
  - The voice list starts loading when that function is called, not when the module is imported.
  - The lazy scramble import stays as a dynamic import inside the platform folder. The scramble-library lint rule points at its new location.
  - The entry file becomes: create the platform, render the app.
- **Shallow modules found, and what happens to each:**
  - The five single-function platform files and the entry file's lambdas: merge into the platform module.
  - The app folder's generic save function: removed, since saved data owns writing.
  - The screen's filename helper: moves to formats.
  - The screen's personal-bests helper: moves to stats.
  - The key helpers file: stays. Its functions each make a decision and are tested directly.

### Commit sequence

All checks pass after every commit. The checks that exist from commit 1 run on every later commit.

1. Ignore the build-info file; add the Node version file and `engines`.
2. Add Prettier, its config and its ignore file, plus the `format` script. No files are reformatted yet.
3. Reformat the whole codebase, Prettier output only.
4. Add the blame-ignore file naming commit 3.
5. Add ESLint with the presets, the `check` script, and fixes for any findings. If there are many findings, use one commit per rule family.
6. Add the CI workflow.
7. Rename `parsing` to `formats`. Only the move and import paths change.
8. Add the local ESLint plugin and the restricted-import config, with tests. Add `settings` to the domain folders. Delete the custom structure script and its test. Update the build script.
9. Add the README with layout and rules tables.
10. Pull the global-keys hook out of the screen.
11. Pull the round-dialog piece out of the screen; use the injected clock for the CSV filename.
12. Add the saved-data module and the settings value parser; remove the generic save and the settings loader's storage access.
13. Add the stats round lookup and personal bests; make the stats internals private; point the round-stats text at rounds.
14. Define penalties once.
15. Make the timer constants and theme names private; move the filename functions to formats.
16. Add the platform contract and the single platform module; slim the entry file to create-and-render.
17. Update the README tables for anything that moved in stages 3 and 4.

## Testing Decisions

- **A good test** checks behaviour through a module's public interface: what a user sees and does on the screen, what a pure function returns, or what the linter reports for a piece of code. It does not assert which internal helper ran. Moves and renames must not change any test's expectations. If one has to change, either the move changed behaviour or the test was reading an internal detail, which should then be tested through the interface instead.
- **Seams, from highest to lowest; no new seams beyond these:**
  1. **The `check` command.** Stage 1 is verified by running it locally and seeing it pass. It must fail on a deliberately unformatted file, a lint error and a type error, each tried once by hand and reverted before committing. CI is verified by its first green run on the pushed branch.
  2. **The screen through the platform contract.** The existing app-level test renders the full screen with a fake dependency object; after stage 4 that object is a fake platform. It stays the only place UI behaviour is tested. Stage 3 and 4 refactors are verified by this test passing unchanged, apart from the dependency object's type name. Add one test showing the CSV export filename uses the injected clock.
  3. **The lint rules, run through ESLint's programmatic API on small source strings.** These are the existing structure-check tests ported over. Every layering rule, the comment rule and its two allowed forms, and the scramble-import rule each get a failing case. The test asserts the message names the fix. Each rule is also shown to fail on a real past mistake from history, such as a static scramble import.
  4. **Public functions of the domain modules.**
     - Saved data: round-trips solves and settings; drops invalid saved solves; migrates the old inspection key; survives storage that throws on write.
     - Stats: the round lookup for current and best rounds, trimmed solves, and no round when there are too few solves; personal bests.
     - Formats: each export filename for a fixed date.
     - The existing timer, cube, settings, format and query tests stay as they are.
- **Pinning the saved-data format:** one saved-data test writes through the module and reads the raw stored value back for each key. Changing the stored format would lose a user's solves, so this test makes any such change deliberate.
- **Platform adapters:** the existing download, storage, fullscreen and speech tests move to the single platform module and test each adapter through the created platform.
- **Prior art:** the app-level test (fake dependency object, user events), the structure-check test (rules run on fake source trees), and the persistence and storage tests (bad data, storage that throws).

## Out of Scope

- Changing any visible behaviour, styling, fonts or layout.
- Building the cstimer importer. The folder is named for it, but the importer is separate work.
- Size limits on files or functions enforced by lint. ESLint's built-in size rules can't carry a message that names the fix. If the screen grows back, add a rule then.
- Moving tests out of their modules into a separate tests tree.
- Pre-commit hooks. CI and the `check` command are the gate, and a hook would duplicate them.
- A second TypeScript install just for type-aware lint rules.
- Coverage thresholds, release automation, deployment.
- Reformatting or restructuring the CSS beyond what Prettier does.

## Further Notes

- **Terms** match the code: solve, penalty, scramble, round (a window of solves behind one ao5/ao12 entry), measure (single, mo3, ao5, ao12, ao100), settings, platform. No glossary or decision records exist yet.
- **This reverses an earlier decision.** The earlier spec renamed `export` to `parsing`, expecting an importer to arrive. This spec renames it again, to `formats`, because the folder holds only exporters. Revisit the name if the importer turns out to belong elsewhere.
- **Enforce, don't explain.** Each rule in the README table must name its enforcer. A rule that only prose enforces gets a check the second time it is broken (see the repo's `correct` skill).
- **What success looks like:**
  - `npm run check` and CI are green.
  - The custom structure script is gone.
  - The entry file only creates the platform and renders the app.
  - The screen does no time arithmetic and touches no storage key.
  - Each domain module exports only what another module uses.
  - A new reader can find the folder for any feature using only the README table.
