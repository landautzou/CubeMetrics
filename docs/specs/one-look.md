# Spec: one look

Status: built 2026-12-23. Replaces the colours, themes and fonts in [cstimer-ui-and-settings.md](cstimer-ui-and-settings.md). Its layout, labels and settings otherwise still apply.

## Problem

The app copied cstimer's look: Arial text, LCD timer digits, Impact titles, rounded pink and green panels, and eight colour themes. Next to the analysis screens it looked like two apps. The owner picked one look from prototypes on the design board, and asked for the themes to go so the site has only that look.

## The look

- **Font.** Anybody, for all text. The time uses it at 150% width and weight 800. Everything else uses normal width. The font file is in `src/app/fonts/anybody-latin.woff2`, Latin characters only, 57 KB. It is under the SIL Open Font License, and the licence is next to it in `Anybody-OFL.txt`. The site serves its own copy, so it never loads fonts from Google.
- **Colours.** These are fixed in `.cm` in `src/app/app.css`:

  | Variable              | Value     | Used for                                       |
  | --------------------- | --------- | ---------------------------------------------- |
  | `--font`              | `#0c1b33` | text, lines of the speed graph, the picked tab |
  | `--muted`             | `#51627e` | secondary text                                 |
  | `--bg`                | `#f4f7fb` | page ground                                    |
  | `--board`             | `#ffffff` | panels and dialogs                             |
  | `--button`, `--field` | `#eaf0f9` | buttons, inputs, headers                       |
  | `--line`              | `#c9d4e3` | borders                                        |
  | `--link`, `--pb`      | `#1e5bc6` | links and personal bests                       |
  | `--t1`, `--t5`        | `#c62828` | holding the timer, a slower time               |
  | `--t2`, `--t4`        | `#1b7f3b` | ready to start, a faster time                  |

  The solve window's graph colours its four stages in blues, from light (cross) to navy (PLL).

- **Shapes.** Corners are square. Borders are 1 px solid lines. Dialogs and menus have no drop shadow and no outset border. Round shapes stay round: the camera's status dot is one.

## What was removed

- The Color tab in Settings: the colour theme, the seven colour pickers, and the PB and timer colours.
- The timer font choice in Settings → Display, and the five LCD font files.
- "Monospaced scramble" in Settings → Scramble. The scramble is now in Anybody, like the rest of the page.

Saved settings that still hold these keys load as before. The app ignores keys it no longer knows, so an old theme or colour has no effect, and no migration is needed.

## Checks

- Settings loads without the removed keys and drops them from a saved object.
- Settings shows no colour tab or timer font choice.
- The page sets no colours from settings.
