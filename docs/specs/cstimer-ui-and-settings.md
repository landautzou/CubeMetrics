# Spec: cstimer look, menu and settings, solve and round popups, list search and sort

Status: built 2026-12-17. The frontend prototypes were approved with three changes (see Further Notes), and the working app now follows them.

The colours, colour themes, timer fonts and monospaced scramble described here were replaced on 2026-12-23. See [one-look.md](one-look.md).

## Problem Statement

The timer works, but it still doesn't look or behave like cstimer, the timer I practise on every day:

- **Fonts are close but not cstimer's.** The timer uses a stand-in LCD font. The popups use different fonts from cstimer's.
- **Top bar.** The scramble sits too high in its bar. Export looks like a button. Export and the inspection switch take up the bar with no room for anything I add later.
- **Inspection.** Holding space during inspection hides the countdown, so I can't see how much inspection time I have left before I start.
- **Timer layout.** The time isn't centred in the space between the solve list and the cube net. The comparison with the last solve doesn't sit to the right of the time the way cstimer's does. There is no ao5/ao12 under the time.
- **Left column.** It is wider than cstimer's. The table has no cell borders. I can't search my solves or sort them by time, ao5 or ao12.
- **Current vs best.** Clicking a value there does nothing. In cstimer it opens the solves behind that number as text I can copy or export.
- **Solve popup.** Clicking a solve doesn't give me cstimer's solve popup (comment, scramble, date, 1-solve stat., Retry). On my machine clicking a row seems broken.
- **No settings.** Inspection is the only option, and every other behaviour is fixed. cstimer has an OPTION dialog, and I want its look and my own cstimer defaults.

## Solution

The main screen, both popups and a new settings dialog are rebuilt to match the cstimer screenshots, using cstimer's actual fonts and Style 1 colours.

**Menu (☰).**

- A three-bar menu sits at the top left of the page. For now it holds two entries: Export and Settings. More can be added later.
- Export is just its tray icon and label, with no button frame.
- Settings opens an OPTION dialog laid out like cstimer's, with tabs global, display, color, timer, scramble and statistics.
- The inspection setting lives under the timer tab.
- Every setting that makes sense for a single-session 3x3 timer works. Its default is the value shown in my cstimer screenshots.

**Timer screen.**

- The time sits centred between the left column and the cube net, with equal space on each side.
- The comparison with the last solve, "(-0.78)", hangs off the right of the time.
- "ao5: …" and "ao12: …" sit below, centred under the time and comparison together.
- Inspection keeps counting down while I hold space. Only letting go starts the solve.

**Left column.**

- It is narrower, about cstimer's width. The solve table has subtle borders on every cell.
- A blue magnifying glass in the table's top-left corner opens a search box. It filters solves by number, time, scramble, comment or date.
- The "time", "ao5" and "ao12" headers are blue and bold. Clicking one switches the list between fastest-first by that column and most-recent-first.

**Popups.**

- Clicking any value in current vs best opens cstimer's "Current Round Statistics" popup. It holds read-only, pre-selected text of those solves, with OK, Export CSV and Copy.
- Clicking a solve row opens cstimer's solve popup:
  - the title "Solves No. N" and the time;
  - a copy icon, then OK | +2 | DNF, then the X that deletes the solve;
  - a comment box, the scramble and the date;
  - the buttons OK, 1-solve stat. and Retry scramble.
- The solve popup has three sizes:
  - a solve timed without the camera keeps cstimer's small popup;
  - a solve with turns or steps to show opens at full size, with the analysis described in `analysis-screen.md`;
  - a solve with only a failure message or a saved video opens in a compact, centred popup that fits its content. The reason and the advice sit in one centred box. A saved video sits beside the solve's details, above that box, with Download video and Hide video under it.

## User Stories

### Menu and export

1. As a cuber, I want a three-bar (☰) menu icon at the top left of the page, so that the page has one place for tools and room for features I add later.
2. As a cuber, I want the ☰ menu to open a short list when clicked and close when I click outside it or press Escape, so that it never gets in the way of timing.
3. As a cuber, I want "Export" in the menu as the tray icon plus its label, with no button frame, so that it looks like a clickable icon rather than a form button.
4. As a cuber, I want Export to download my solves in exactly cstimer's file format, as it does now, so that I can import them into cstimer.
5. As a cuber, I want "Settings" in the menu to open the OPTION dialog, so that I can change how the timer behaves.
6. As a cuber, I want the inspection switch removed from the top bar, so that the bar only shows the scramble.
7. As a cuber, I want the space bar to do nothing to the timer while the menu or any dialog is open, so that I don't start a solve by accident.

### Scramble bar

8. As a cuber, I want the scramble centred vertically in its bar, not sitting near the top, so that it reads like cstimer's.
9. As a cuber, I want the scramble in a monospaced font by default, like cstimer's "Monospaced scramble", so that the moves line up the way I'm used to.
10. As a cuber, I want the scramble's size, auto-sizing, alignment and wrapping to follow my scramble settings, so that long scrambles fit the bar.

### Timer display

11. As a cuber, I want the time drawn in cstimer's own "Digital 1" LCD font, so that it looks exactly like cstimer.
12. As a cuber, I want the digits after the decimal point in a smaller font, cstimer's "Use small font after decimal point", so that the whole seconds stand out.
13. As a cuber, I want words on the timer ("solve", "+2", "DNF") drawn the way cstimer draws them, so that nothing renders as garbled segments.
14. As a cuber, I want the time centred between the right edge of the left column and the left edge of the cube net, with equal space on both sides, so that it sits in the middle of the free space.
    14a. As a cuber, I want to make the time bigger or smaller with the "Timer size" setting while it stays centred, so that I can pick a size that suits my screen.
15. As a cuber, I want the comparison with my last solve shown as "(-0.78)" or "(+0.78)" just after the time, so that it matches cstimer.
16. As a cuber, I want that comparison to extend to the right without pushing the time off-centre, so that the time never jumps sideways.
17. As a cuber, I want faster shown in green and slower in red by default ("-Green+Red"), so that I can tell at a glance.
18. As a cuber, I want "ao5: x" and "ao12: y" in large blue text under the time, so that I see my current averages while I practise.
19. As a cuber, I want those average lines centred under the time and comparison taken together, so that the block looks balanced like cstimer's.
20. As a cuber, I want an average line left out until I have enough solves for it, so that I don't see an empty "ao12:" after three solves.
21. As a cuber, I want the hold colours (red while holding, green when ready) to come from my timer colour settings, so that I can change them.
22. As a cuber, I want a small inspection icon near the timer whenever inspection is on, so that I know a press will start inspection, not the clock.

### Timer behaviour

23. As a cuber, I want the inspection countdown to keep showing and counting while I hold space, so that I always see how much inspection time is left.
24. As a cuber, I want the countdown to turn into the hold colour while I hold, so that I can still tell when the timer is ready.
25. As a cuber, I want the solve to start only when I release space after the hold time, as now, so that a short tap doesn't start it.
26. As a cuber, I want the hold time to follow my setting (default 0.3 s), so that I can tune it.
27. As a cuber, I want inspection off by default ("Never"), matching my cstimer, and to turn it on under Settings → timer, so that it's where cstimer keeps it.
28. As a cuber, I want to choose whether inspection starts when space goes down or when it comes back up ("Always (down)" or "Always (up)"), so that it matches the cstimer option I know.
29. As a cuber, I want to choose which keys stop the timer (Any key, Spacebar or letters, Spacebar), defaulting to Any key, so that I can avoid accidental stops.
30. As a cuber, I want the clock to run on screen in 0.1 s steps while I solve by default ("Timer update is: 0.1s"), with Update, Seconds, Inspection and None ("solve") also available, so that I can see my time as it goes.
31. As a cuber, I want a voice to call out "8 seconds" and "12 seconds" during inspection, like a WCA judge, at a volume I can set, so that I know how much inspection time I've used.
32. As a cuber, I want everything except the time to disappear from the moment I hold to start until I stop, so that I can practise without distraction. The time shows 0.00 while I hold, red and then green, with a green bar on each side once it is ready. During inspection the held time stays the countdown. (Changed 2026-12-23. It replaces "Hide all elements when timing", which was off by default and only cleared the screen once a solve ran.)

### Left column: current vs best

33. As a cuber, I want the left column about as narrow as cstimer's, so that the timer gets more room.
34. As a cuber, I want to click any value in the current vs best table and see the solves behind it, so that I can look at a good or recent average in detail.
35. As a cuber, I want "current time" and "best time" to open a one-solve statistics popup, so that single solves work the same way as averages.
36. As a cuber, I want a value of "–" (not enough solves yet) to be unclickable, so that I don't open an empty popup.
37. As a cuber, I want the summary to read "solve: 1502/1504" (finished solves out of all solves) and "mean: 20.21" in bold, centred, like cstimer, so that the counts match what I'm used to.

### Left column: solve list

38. As a cuber, I want subtle borders between every cell of the solve table, so that rows and columns are easy to follow.
39. As a cuber, I want the "time", "ao5" and "ao12" headers in bold blue, so that I can see they're clickable.
40. As a cuber, I want clicking a header to sort the list by that column, fastest first, so that I can find my best solves and averages.
41. As a cuber, I want clicking the same header again to go back to most-recent-first, so that the header switches between the two orders.
42. As a cuber, I want clicking a different header to sort by that column fastest first, so that I can move straight between orders.
43. As a cuber, I want DNFs and missing averages at the bottom of a fastest-first sort, so that the top of the list is always real times.
44. As a cuber, I want the active sort column marked, so that I know how the list is ordered.
45. As a cuber, I want each row to keep its real solve number and its real ao5/ao12 when sorted or filtered, so that the numbers still mean the same thing.
46. As a cuber, I want a blue magnifying glass in the table's top-left header cell, so that I can search my solves.
47. As a cuber, I want clicking the magnifying glass to show a search box and put the cursor in it, so that I can type straight away.
48. As a cuber, I want to find a solve by its number (e.g. "1504"), so that I can jump to a solve I remember.
49. As a cuber, I want to find solves by time (e.g. "20.9" shows every 20.9x), so that I can find solves near a time.
50. As a cuber, I want to find solves by penalty ("DNF", "+2"), so that I can review my penalties.
51. As a cuber, I want to find solves by part of a scramble (e.g. "R2 U'"), so that I can find a scramble I saw before.
52. As a cuber, I want to find solves by comment text, so that I can find the solves I annotated.
53. As a cuber, I want to find solves by date (e.g. "2026-12-16" or "2026-12-16 19:3"), so that I can review one session of practice.
54. As a cuber, I want search and sort to work together, so that I can, for example, see my fastest solves from one day.
55. As a cuber, I want Escape, or clearing the box, to close the search and show every solve again, so that it's easy to get back.
56. As a cuber, I want the summary and current vs best to stay based on all my solves while I search, so that filtering never changes my statistics.
57. As a cuber, I want the space bar to type into the search box rather than start the timer while the box has focus, so that I can search for scrambles with spaces.
58. As a cuber, I want only the list to scroll, as now, so that the stats stay in view.
59. As a cuber, I want times that set a new best shown in my PB colour, so that my progress stands out.

### Solve popup

60. As a cuber, I want clicking anywhere on a solve row to open that solve's popup every time, so that I can check and change it.
61. As a cuber, I want clicking a row to work even while I'm holding or in inspection, cancelling that hold or inspection; only a solve in progress ignores clicks, so that the list never silently stops responding.
62. As a cuber, I want the popup title "Solves No. 1504" in Impact, so that it matches cstimer.
63. As a cuber, I want the solve's time shown large under the title, so that I see the result straight away.
64. As a cuber, I want a clipboard icon that copies this solve's details, so that I can paste it elsewhere.
65. As a cuber, I want "OK | +2 | DNF" as blue clickable text that sets the penalty at once, so that fixing a penalty is one click.
66. As a cuber, I want the current penalty marked, so that I know which one is set.
67. As a cuber, I want the boxed X after DNF to delete the solve and close the popup, so that I can remove a bad solve.
68. As a cuber, I want a Comment box that saves what I type, so that I can note what happened in a solve.
69. As a cuber, I want comments included in the cstimer export, so that importing into cstimer keeps them.
70. As a cuber, I want the scramble shown in a read-only box, so that I can read or select it but not change it by accident.
71. As a cuber, I want the "scramble" label to be a blue link that opens the scramble on alg.cubing.net, as cstimer does, so that I can view it as an animation.
72. As a cuber, I want the date shown in a read-only box as "YYYY-MM-DD HH:MM:SS", so that I know when the solve happened.
73. As a cuber, I want an OK button that closes the popup, so that I can leave without changing anything.
74. As a cuber, I want a "1-solve stat." button that opens the statistics popup for this one solve, so that I can copy it as text.
75. As a cuber, I want a highlighted "Retry scramble" button that makes this scramble the next one to solve and closes the popup, so that I can try it again. The retry is timed, analysed and saved as a new solve; the old one is unchanged.
76. As a cuber, I want Escape or clicking outside the popup to close it, so that it's quick to dismiss.
77. As a cuber, I want the popup's buttons, links and fonts to look like the cstimer screenshot, so that it feels familiar.

### Round statistics popup

78. As a cuber, I want clicking a current or best value to open a popup titled "Current Round Statistics", so that it matches cstimer.
79. As a cuber, I want the popup body to be text I can select and copy but not edit, so that I can't spoil it by accident.
80. As a cuber, I want all the text selected when the popup opens, so that Ctrl+C copies it straight away.
81. As a cuber, I want the text laid out exactly as cstimer lays it out, so that I can paste it where I paste cstimer's:
    - the "Generated by … on YYYY-MM-DD" line;
    - the average line ("avg of 12: 20.86", "mean of 3: …", "avg of 5: …");
    - a blank line, then "Time List:";
    - one numbered line per solve.
82. As a cuber, I want the trimmed best and worst solves in parentheses, as in "1. (17.28)", so that I can see which ones were dropped.
83. As a cuber, I want each line to show the scramble, its comment and its date according to my statistics settings, so that the report has what I need.
84. As a cuber, I want "Show summary before time list" to show or hide the current / best table above the solve list, as it does in cstimer, so that I can give the list more room.
85. As a cuber, I want an Export CSV button that downloads those solves in cstimer's CSV layout, so that I can open them in a spreadsheet.
86. As a cuber, I want a Copy button that puts the text on my clipboard, so that I don't need to select it myself.
87. As a cuber, I want an OK button, Escape or clicking outside to close it, so that it behaves like the other popups.

### Settings (OPTION) dialog

88. As a cuber, I want the settings dialog titled "OPTION" in Impact, with a blue corner arrow that puts the app in fullscreen (and back), so that it looks and works like cstimer's.
89. As a cuber, I want tabs on the left (global, display, color, timer, scramble, statistics) in Impact with outset borders, the active tab pink, so that I can jump to a section.
90. As a cuber, I want all sections in one scrolling panel with pink rounded section headers (icon plus name), the tabs jumping to and following my scroll position, so that it works like cstimer's.
91. As a cuber, I want rows with alternating shading, checkboxes, dropdowns and − / + steppers as in the screenshots, so that it looks familiar.
92. As a cuber, I want a blue "[?]" after each setting that shows a short explanation, so that I know what it does.
93. As a cuber, I want a change to take effect and be saved as soon as I make it, so that I see the result immediately.
94. As a cuber, I want OK to close the dialog, so that I can get back to timing.
95. As a cuber, I want Reset to put every setting back to my defaults after I confirm, so that I can undo experiments.
96. As a cuber, I want EXPORT at the bottom of the dialog to do the same export as the menu, so that the dialog matches cstimer.
97. As a cuber, I want my settings kept across reloads, so that I set them once.
98. As a cuber, I want a damaged or unknown saved setting to fall back to its default, without breaking the others, so that the app always loads.
99. As a cuber, I want my existing inspection on/off choice carried into the new setting, so that the upgrade doesn't change my timer.

### Settings: global tab

100. As a cuber, I want "Clear the screen while timing" (default on), so that I can turn it off to watch the live cube.
101. As a cuber, I want "Use milliseconds" (default off) to show three decimals everywhere, so that I can see full precision.
102. As a cuber, I want "Time format" with hh:mm:ss.XX(X), mm:ss.XX(X) and ss.XX(X) (default hh:mm:ss.XX(X)).
103. As a cuber, I want "show average label" (default on) to show or hide the ao5/ao12 lines under the timer.
104. As a cuber, I want "show difference label" with -Green+Red, -Red+Green, Normal and None (default -Green+Red).

### Settings: display tab

105. As a cuber, I want "Zoom" with cstimer's steps from 70% to 150% (default 100%).
106. As a cuber, I want "Select timer's font" with Random digital, Normal and Digital 1–5 (default Digital 1), using cstimer's own fonts.
107. As a cuber, I want "Use small font after decimal point" (default on).
     107a. As a cuber, I want "Timer size (1~100)" with − / + (default 20), which scales the time while keeping it centred between the left column and the net.

### Settings: color tab

108. As a cuber, I want "Select color theme" with cstimer's built-in themes (Style 1, Style 2, Style 3, Black, White, Style 6, Solarized Dark, Solarized Light) and Manual (default Style 1).
109. As a cuber, I want colour pickers for font, background, board, button, link and PBs, and the five timer colours, so that I can fine-tune a theme.
110. As a cuber, I want picking any colour by hand to switch the theme to Manual, so that the dropdown is honest about what I'm using.

### Settings: timer tab

111. As a cuber, I want "Use WCA inspection" with Never, Always (down) and Always (up) (default Never).
112. As a cuber, I want "Show an icon when inspection is enabled" (default on).
113. As a cuber, I want "Voice alert of WCA inspection" with None, Male voice and Female voice (default Male voice). The voice says "8 seconds" and "12 seconds" as inspection reaches those points.
114. As a cuber, I want "Voice volume" from 1 to 100 with − / + (default 100).
115. As a cuber, I want "Timer update is" with Update, 0.1s, Seconds, Inspection and None (default 0.1s).
116. As a cuber, I want "Time to hold the space bar (seconds)" with cstimer's choices 0, 0.3, 0.55 and 1 (default 0.3).
117. As a cuber, I want "Stop/step timer by" with Any key, Spacebar or letters and Spacebar (default Any key).

### Settings: scramble tab

118. As a cuber, I want "Scramble size" from 5 to 50 with − / + (default 15).
119. As a cuber, I want "Auto scramble size" (default on) to shrink a long scramble so that it fits the bar.
120. As a cuber, I want "Monospaced scramble" (default on).
121. As a cuber, I want "Alignment of scramble area" with Center, Left and Right (default Center).
122. As a cuber, I want "Scramble wrap" with Balanced and Normal (default Balanced).

### Settings: statistics tab

123. As a cuber, I want "Number of solves trimmed from the better side" (default 5%) and "…from the worse side" (default auto, meaning the same as the better side), with cstimer's choices 0, 1, 1%, 5%, 10%, 20% and 50%/median, so that averages follow my trimming rule.
124. As a cuber, I want "Show summary before time list" (default on).
125. As a cuber, I want "Print scramble(s) in statistics" (default on).
126. As a cuber, I want "Print comment(s) in statistics" (default on).
127. As a cuber, I want "Print solving date in statistics" (default off).

### Cube net and colours

128. As a cuber, I want the cube net on a pink board panel in the bottom-right corner, as in cstimer, so that it looks the same.
129. As a cuber, I want the page to use cstimer's Style 1 colours by default: light green background, pink boards, pink buttons, blue links, so that it looks like my cstimer.

## Implementation Decisions

### Where things live

- **One settings model.**
  - One pure module holds every setting: its key, its tab, its label and help text, its kind (checkbox, choice, number with a range, colour, colour list) and its default.
  - The same module reads saved settings, checking each value on its own; an invalid or unknown value falls back to that setting's default.
  - The OPTION dialog is drawn from this list. Nothing else in the app hard-codes a setting's default.
- **Saved under one key.** All settings are stored as one JSON object in local storage, under a new key next to the existing solves key. The old inspection key ("on"/"off") is read once, becomes "Always (up)" or "Never", and is then removed.
- **Settings reach the timer reducer as arguments.** The reducer takes them through the options it already has, which grow from just "inspection" to:
  - the inspection mode: off, on key down, or on key up;
  - the hold time in ms;
  - the stop-key rule.

  The reducer keeps no settings state of its own.

- **Inspection display while holding.** `view` goes back to showing the countdown during an inspection hold, in the hold or ready colour. This reverses the round-2 "Hide countdown while held" choice, as now requested.
- **Timer update modes are display-only.**
  - "0.1s" (the default) shows the running time in tenths while a solve runs. This replaces the original "solve while running" rule.
  - "Update" shows the running time to 0.01 s.
  - "Seconds" shows whole seconds.
  - "Inspection" shows only the inspection countdown and then "solve".
  - "None" shows "solve" while a solve runs.
  - The stored and final displayed time is always exact to the hundredth (or millisecond with "Use milliseconds").
- **Inspection voice replaces the ding.**
  - The reducer's ding effect at 10 s elapsed is removed.
  - In its place, the reducer emits a voice effect at 8 s and 12 s of inspection, each once, and only if the solve hasn't started.
  - The App speaks it through a new injected `speak` dependency, which replaces `ding`. In the browser this uses speech synthesis: "8 seconds" and "12 seconds", with a male or female voice picked from the voices Windows has installed, at the "Voice volume" setting.
  - "None" makes no sound.
- **Timer size.**
  - "Timer size (1~100)" sets the digit height; 20 is the default and gives about the current size on a typical window.
  - Whatever the size, the time stays centred between the left column and the net, with equal gaps.
  - If a size would make the time wider than that gap, it shrinks to fit. It also shrinks in a short window, so the last solve's strip fits under it ([last-solve-strip.md](last-solve-strip.md)).
- **Stats take trimming as a parameter.** `computeStats` takes the trimming settings, still defaulting to the WCA 5%, so mo3/ao5/ao12/ao100, best values and the per-row values all follow the settings. "Auto" on the worse side means "same as the better side".
- **Solves gain an optional comment.**
  - The `Solve` shape gets an optional `comment` string. Older saved solves without one load as having none.
  - The cstimer export writes the comment into the slot it already fills with "".
- **New pure functions, with no React in them:**
  - **The solve list query.** Given the solves, their per-row stats, a search string and a sort, it returns the rows to show, in order, each keeping its real index. Search rules:
    - A query of only digits matches a solve number exactly, or the start of a shown time.
    - A query with "." or ":" and no letters matches the start of a shown time.
    - A query containing "-" matches the start of the shown date.
    - Anything with letters matches DNF or +2 penalties, a substring of the scramble (ignoring case and repeated spaces), or a substring of the comment.
    - Sorting is by time, ao5 or ao12, fastest first, with DNFs and missing values last and the newer solve first on ties. The other order is most recent first.
  - **The round statistics text.** Given a run of solves, its kind (single, mo3, ao5, ao12, ao100), the trimming settings, the print settings and the "generated on" date, it returns the popup's text. It copies cstimer's builder line for line, including the parentheses around trimmed solves.
  - **The CSV export.** Given a run of solves, it returns cstimer's CSV:
    - a header `No.;Time;Comment;Scramble;Date;P.1`;
    - then one row per solve, joined with semicolons, laid out the way cstimer's own export function builds them.
  - **Time formatting** takes the global display settings: milliseconds and the time format. The existing format functions keep their current output under the default settings.
- **Which solves a current/best value means.**
  - "Current" is the last N solves.
  - "Best" is the window of N solves that gave the best value; for single, it's the best solve. The stats module already finds the best window, so it should return that window, not just its value.
  - A value of "–" (not enough solves) can't be clicked.
- **Clicking a solve row.**
  - The click works in every timer phase except a running solve.
  - A click during a hold, arming or inspection first cancels them, sending the same event as Escape, then opens the popup.
  - The current handler ignores the click unless the timer is idle. That is the most likely cause of rows that "don't respond". Rows did open every time in Edge, though: dev server, a current production build, with and without inspection, after Retry and after OK. So this change should be seen as a guard, not a confirmed fix. If it still fails for me afterwards, I need the exact steps.
- **Popups and menus share one "something is open" rule.** While the menu, solve popup, round statistics popup, settings dialog or search box has focus, keys go to it and never to the timer. Escape closes the topmost one.
- **Fonts: cstimer's own, taken from its stylesheet.**
  - **Timer:** the embedded 'lcd' to 'lcd5' WOFF fonts for "Digital 1" to "Digital 5". These fonts only contain the digits, "." and ":". As in cstimer, everything else on the timer ("solve", "DNF", "+2", "(-0.78)") is drawn in Arial. This replaces DSEG7 and DSEG14, and the dseg package is removed.
  - **Icons:** cstimer's iconfont is used for the menu icon, the export tray, the magnifying glass and the inspection icon, or close look-alikes if a glyph isn't in it.
  - **Body text:** Arial.
  - **Dialog titles and settings tabs:** Impact.
  - **Solve popup body:** serif, which is what the screenshot shows.
  - **Statistics text area:** the browser's monospace.
  - **Scramble:** monospace when "Monospaced scramble" is on, Arial when it is off.
- **Colours are CSS variables set from the colour settings.** The variables are font, background, board, button, link and PB, plus five timer colours. Style 1 is:

  | Colour     | Value                    |
  | ---------- | ------------------------ |
  | font       | #000                     |
  | background | #efc                     |
  | board      | #fdd                     |
  | button     | #fbb                     |
  | link       | #00f                     |
  | PB         | #ff4400                  |
  | timer      | #f00 #0d0 #dd0 #080 #f00 |

  The other themes' values come from cstimer's palette table. cstimer's source shows two of the five timer colours: the 4th and 5th colour the comparison label (#080 for faster and #f00 for slower, under -Green+Red). The 1st and 2nd are taken to be the hold and ready colours. The 3rd's use is confirmed in the backend prototype. The logo colours are not offered, because there is no logo.

- **Layout.**
  - The left column is fixed at about cstimer's width, about 240 px instead of 290 px. I read "the right column should be narrower" as meaning this stats and solve-list column, since that's the narrow one in the screenshot.
  - The time is centred in the box between that column's right edge and the cube net panel's left edge.
  - The comparison label is positioned outside the time's box, so it doesn't move the centre.
  - The ao5 and ao12 sit close under the time, centred on it, as one block: names in the text font in one column, times in the lcd font in another, so the digits line up.
  - The lcd font has no letters and no plus, so those come from the text font, which looks far larger at the same size. The "+" of a +2 is about a third of the digits' size and hangs beside them, so the digits stay centred. "DNF" is under half the digits' height. The same holds for the "+2" and "DNF" of the inspection, and "DNF" in an average is made smaller to match its digits.
  - A time of eight characters or more, such as 1:04.34+, is drawn smaller, so its comparison stays clear of the camera.
- **Notices.**
  - Every notice is a small box at the top right, in the empty corner above the camera, newest first. They never cover the scramble or the time, and never move the layout. Each has a × that closes it, and screen readers read each one out when it appears.
  - At most three show at once. A fourth pushes the oldest out for good.
  - A notice about times, changes or videos that were not saved, or that may be lost, is not pushed out. It keeps its place ahead of the others until it is closed. If there are more than three of these, the rest wait and appear as places open up.
  - They are hidden while the screen is cleared for timing, and come back after.
  - The ☰ icon sits in the top-left corner, over the left column.
  - The scramble is centred vertically in the bar. A quarter of a letter's height is added between moves. The longest scrambles, 21 moves, still fit on one line in a window 1366 px wide.
- **Settings not shown, because they don't apply to a single-session 3x3 timer or need things this app doesn't have:**
  - **Global:** Language, Show advertisements, Auto export (it needs a cstimer account), Import non-latest data, hint messages in logo.
  - **Display:** UI design, UI style, the three panel display styles, and background image and opacity.
  - **Timer:** Use mouse timer, Add solves by, Unit when entering an integer, Multi-phase.
  - **Scramble:** Limit the height of scramble area, pre-scramble, training pre-scramble, Color neutral, Probabilities for training-scramble states, fast 4x4x4 scramble.
  - **Statistics:** target time for session best, BPA, WPA, rename session, new session when switching scramble type.
  - **Dialog:** the "With session" column, and the tools and virtual&bluetooth tabs.

## Testing Decisions

- **What makes a good test here.**
  - It drives the app the way I do: keys, clicks and typing. It then checks what I can see: text, which popup is open, row order, the downloaded file, the copied text.
  - It doesn't check component structure or CSS classes, except where a class is the only thing that shows a state, such as the hold cue.
  - Exact-format outputs (stats text, CSV, cstimer export) are compared against real cstimer output, character for character, as the existing export test does with my session file.
- **Seams, highest first. I'm proposing three, plus a browser check for layout, and asking you to confirm them:**
  1. **The App, rendered with injected dependencies (existing seam).** It covers:
     - the menu, the settings dialog and every working setting's visible effect;
     - saved settings and the old-key migration;
     - the solve popup (all controls, comment saving, the "1-solve stat." button, Retry);
     - the round statistics popup (opens from each current/best value, OK/Copy/Export CSV);
     - search, sort, row clicks in every timer phase, and keys never leaking from open dialogs.

     The dependencies gain `clipboard`, `openUrl` and `speak` fakes. `speak` replaces the `ding` fake; `download` stays.

  2. **The timer reducer (existing seam).** It covers:
     - the countdown visible while holding during inspection;
     - inspection on down vs on up;
     - the hold time setting;
     - the stop-key rules;
     - the timer update display modes, including the running 0.1 s display;
     - the voice alerts at 8 s and 12 s, once each, and none after the solve starts.

     Tests stay in the style of the current timer tests, using run/down/up/tick.

  3. **The pure text builders (existing style, as in the export test).**
     - The round statistics text and the CSV are checked against fixtures copied from real cstimer for the same solves.
     - I'll need you to export, from cstimer:
       - the "Current Round Statistics" text for one ao5 with a +2 and a DNF in it;
       - the Export CSV file for that same ao5;
       - one solve's "1-solve stat." text.

       These become the fixtures, the same way your session file did.

     - Received 2026-12-17: the ao5 "Current Round Statistics" text (+2 and DNF), saved as the `cstimer-round-stats-ao5.txt` fixture. It confirms a +2 is listed as "3.31+", a trimmed DNF as "(DNF(0.89))", and three spaces before the scramble. The CSV and the 1-solve text are still to come.
     - The solve list query and trimming get table-style tests at this level too, because their combinations are too many to cover through clicks.
  - **Layout proof in a real browser.** jsdom can't measure layout. A scripted Edge check measures:
    - the gap between the time and the left column against the gap between the time and the net (equal within 1 px);
    - that the comparison label leaves the time's centre where it was;
    - that the averages are centred under time plus comparison;
    - that the scramble is vertically centred in its bar;
    - the left column's width;
    - that the time stays centred at a small, the default and a large timer size.

    It runs at two window sizes and saves screenshots for you to compare against the cstimer ones.
- **Prior art.**
  - The App tests use a fake clock, a scramble list, a storage Map, and fake ding and download, set up with `setup(overrides, saved)`.
  - The timer tests use the run/down/up/tick helpers.
  - The exact cstimer export test uses the `?raw` fixture.
  - The net is checked against cubing.js, and that check is unchanged.

## Out of Scope

- Sessions, other puzzles, the WCA/3x3x3 selectors and the scramble settings gear.
- The "last/next scramble" links in the top bar. They're easy to add later through the ☰ menu or the bar.
- The cstimer logo and its hint messages.
- The donate, tools-list and other left-bar buttons. Only ☰ exists for now.
- Typing in times by hand, the mouse or touch timer, multi-phase timing, and Bluetooth or virtual cubes.
- Importing data. Export is the only data operation.
- The "Function: draw scramble" selector under the net. The net is the only tool.
- Cloud or account export.

## Further Notes

**Build order (updated 2026-12-17).**

1. **Frontend prototypes: done and approved.** They cover:
   - the main screen;
   - the ☰ menu open;
   - the search box open, with a sorted list;
   - the solve popup;
   - the round statistics popup;
   - the OPTION dialog on each tab.

   The approved prototypes are the visual standard. The implementation matches them rather than being redesigned, and the cstimer screenshots remain the reference for anything they don't show.

2. **Working backend: done 2026-12-17.** It covers the settings model, reducer changes, list query, statistics text and CSV, comment field, click rules, and the `speak`, `clipboard` and `openUrl` seams. Every setting must have its visible effect, built test-first at the seams above. The unstyled backend prototype page is no longer a separate step: the working backend replaces it.
3. **Approved frontend connected: done 2026-12-17.** In Edge, at 1916×916 and 1366×768 and timer sizes 10, 20 and 40, the gaps either side of the time were equal to within 0.1 px. The averages sat centred under the time and comparison, and the scramble within 1.6 px of its bar's centre.

**Changes asked for when the prototype was approved (2026-12-17):**

- Popups are fully opaque: the dialog has no transparency and the page behind it is completely covered.
- The settings panel ends at its last row: no extra space to scroll past the statistics section.
- The OPTION dialog's blue corner arrow toggles fullscreen.

**Found in cstimer's source while building:**

- cstimer cuts every time to hundredths (to milliseconds with "Use milliseconds") before taking any average or mean. The ao5 fixture shows it: "avg of 5: 2.14", where the raw milliseconds would give 2.15.
- "Show summary before time list" hides the current / best table. It does not change the statistics text, which always has its summary lines.
- In the statistics text, a comment goes inside a trimmed solve's parentheses ("(0.93[pop])"). With neither scrambles nor dates printed, the list is one comma-separated line.
- Escape always stops a running solve, even with "Stop/step timer by: Spacebar", because Escape was asked for as a way to stop.

**Decisions that replace earlier requests (confirmed 2026-12-17):**

- **Timer update defaults to 0.1s.** The clock runs on screen during a solve. "solve" is still available as the "None" choice. This replaces the original "show solve while running" rule.
- **The voice replaces the ding.** By default a male voice calls "8 seconds" and "12 seconds". The ding with 5 seconds left is removed and isn't offered as a choice. The voices come from the browser's speech engine, so how they sound depends on what Windows has installed.
- **Timer size is a setting** (default 20). The time stays centred between the list and the net at any size.

**Other choices:**

- **"Generated by csTimer on …".** The statistics text will say "Generated by CubeMetrics on …". Everything else in that text matches cstimer exactly.
- **"Solves No. 1504".** This is cstimer's exact (if odd) title wording. It is kept to match the screenshot.

**Personal use only.** CubeMetrics won't be published, so cstimer's own fonts are used as they are, without licence concerns.

**Unreproduced bug.** I couldn't make "clicking a solve is broken" happen in Edge. If it still happens after this work, I'll need the exact steps that lead to it.
