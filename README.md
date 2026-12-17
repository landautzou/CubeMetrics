# CubeMetrics

A personal 3x3 speedcubing timer in the style of csTimer: hold-and-release timing with WCA inspection, solves and averages saved in the browser, and csTimer-compatible exports.

## Commands

| Command          | What it does                                              |
| ---------------- | --------------------------------------------------------- |
| `npm run dev`    | Start the dev server                                      |
| `npm test`       | Run the tests once                                        |
| `npm run check`  | Format check, lint, type check and tests (the CI command) |
| `npm run format` | Format every file with Prettier                           |
| `npm run build`  | Type check and build to `dist/`                           |

Node 24 (see `.nvmrc`).

## Project layout

Everything lives in `src/`, one folder per concern. Tests sit next to the code they test.

| Folder          | Holds                                                                                 | May import     |
| --------------- | ------------------------------------------------------------------------------------- | -------------- |
| `src/timer/`    | Timer state machine and its view. Pure.                                               | domain folders |
| `src/cube/`     | Cube model: scramble to facelets. Pure.                                               | domain folders |
| `src/stats/`    | Solves, penalties, averages, time formatting, list query. Pure.                       | domain folders |
| `src/settings/` | Setting definitions, defaults, themes, validation. Pure.                              | domain folders |
| `src/formats/`  | csTimer and CSV file formats, round-stats text. Pure.                                 | domain folders |
| `src/platform/` | Browser adapters: storage, download, speech, fullscreen, the lazy scramble generator. | domain folders |
| `src/viz/`      | React components that draw what they are given.                                       | domain folders |
| `src/app/`      | Screen composition, hooks, saved data, key handling.                                  | anything       |
| `src/fixtures/` | Test data copied from csTimer.                                                        | —              |
| `src/main.tsx`  | Entry file: wires the browser adapters into the screen.                               | anything       |
| `lint/`         | The local oxlint plugin that enforces this layout, and its tests.                     | —              |

The domain folders are `timer`, `cube`, `stats`, `settings` and `formats`.

## Enforced rules

Each rule is enforced by a check, and each check's error message names the fix. When you add a rule, add a row here.

| Rule                                                                                    | Enforced by                                       |
| --------------------------------------------------------------------------------------- | ------------------------------------------------- |
| Code is formatted by Prettier (print width 120)                                         | `npm run format:check`                            |
| No likely bugs; React hooks follow the rules of hooks and list their dependencies       | oxlint `correctness` category and `react-hooks/*` |
| No `any`, consistent type imports and array types, reasoned `@ts-expect-error` only     | oxlint `typescript/*` rules in `.oxlintrc.json`   |
| Strict types, including unchecked index access                                          | `tsc` with `tsconfig.json`                        |
| Domain folders import no screen, drawing or browser code, and no React                  | `cubemetrics/layering`                            |
| `platform/` imports no screen or drawing code; `viz/` imports no screen or browser code | `cubemetrics/layering`                            |
| cubing.js loads only through `import()` in the scramble loader                          | `cubemetrics/scramble-import`                     |
| No comments in `src/` or `lint/`, except suppressions that state their reason           | `cubemetrics/no-comments`                         |
| Saved solves and settings that fail validation are dropped, not loaded                  | tests in `src/app/` and `src/settings/`           |

Exceptions go on the offending line with a reason: `// oxlint-disable-next-line <rule> -- <reason>`.
