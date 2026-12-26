# Spec: one look

Status: built 2026-12-23. Replaces the colours, themes and fonts in [cstimer-ui-and-settings.md](cstimer-ui-and-settings.md). Its layout, labels and settings otherwise still apply.

> **Changed on 2026-12-25.** The owner asked for choices again, for other people's sake: Settings → appearance. The look described here is still what everyone starts with, and what Reset goes back to. The cstimer themes and colour pickers stay gone, and old settings that hold them are still ignored.

## Problem

The app copied cstimer's look: Arial text, LCD timer digits, Impact titles, rounded pink and green panels, and eight colour themes. Next to the analysis screens it looked like two apps. The owner picked one look from prototypes on the design board, and asked for the themes to go so the site has only that look.

## The look

- **Fonts.** The time on the main screen and in the solve window uses digital-clock digits: DSEG7 Classic Bold, narrowed to the size and spacing of cstimer's "Digital 1", which they replaced on 2026-12-25 because that font's licence is unknown. The file is `src/app/fonts/digits.woff2`, under the SIL Open Font License. That font has only the digits, "." and ":", so "DNF", "+2" and the like on the timer fall back to the text font. All other text uses Schibsted Grotesk. Its file is `src/app/fonts/schibsted-grotesk-latin.woff2`: Latin characters only, weights 400 to 900, 47 KB. It is under the SIL Open Font License, and the licence is next to it in `SchibstedGrotesk-OFL.txt`. The site serves its own copies of both fonts, so it never loads fonts from Google.
- **Why these fonts.** The owner first picked Anybody, a blocky font, then found it too thick. From a second set of cards they chose cstimer's digits for the numbers and Schibsted Grotesk for the text: it is not blocky, and AI-made sites rarely use it.
- **Colours.** These are the light colours in `src/settings/look.ts`:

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

- **Shapes.** Corners are square. Borders are 1 px solid lines. The lines of the scramble net are a twenty-third of a sticker wide, about 1 px, and all the same width. Dialogs and menus have no drop shadow and no outset border. Round shapes stay round: the camera's status dot is one.

## What was removed

- The Color tab in Settings: the colour theme, the seven colour pickers, and the PB and timer colours.
- The timer font choice in Settings → Display, and four of the five LCD font files. "Digital 1" stayed as the only timer font until DSEG replaced it.
- "Monospaced scramble" in Settings → Scramble. The scramble is now in Schibsted Grotesk, like the rest of the page.

Saved settings that still hold these keys load as before. The app ignores keys it no longer knows, so an old theme or colour has no effect, and no migration is needed.

## Checks

- Settings loads without the removed keys and drops them from a saved object.
- Settings shows no colour tab or timer font choice.
- The page sets no colours from settings.
