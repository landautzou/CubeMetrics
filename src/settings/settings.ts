export type Tab = "global" | "display" | "color" | "timer" | "scramble" | "statistics" | "video";

export const DEFAULTS = {
  hideAll: false,
  useMilli: false,
  timeFormat: "h" as "h" | "m" | "s",
  showAvg: true,
  showDiff: "rg" as "rg" | "gr" | "b" | "n",
  zoom: "1",
  font: "lcd",
  timerSize: 20,
  smallADP: true,
  theme: "0",
  cFont: "#000000",
  cBg: "#eeffcc",
  cBoard: "#ffdddd",
  cButton: "#ffbbbb",
  cLink: "#0000ff",
  cPb: "#ff4400",
  cTimer: ["#ff0000", "#00dd00", "#dddd00", "#008800", "#ff0000"],
  useIns: "n" as "n" | "down" | "up",
  showIns: true,
  voice: "male" as "none" | "male" | "female",
  volume: 100,
  timeU: "c" as "u" | "c" | "s" | "i" | "n",
  holdTime: "0.3",
  stopKey: "any" as "any" | "letters" | "space",
  scrSize: 15,
  scrASize: true,
  scrMono: true,
  scrAlign: "c" as "c" | "l" | "r",
  scrWrap: "b" as "b" | "n",
  scrCheck: true,
  trimBetter: "5%",
  trimWorse: "auto",
  statSum: true,
  printScr: true,
  printComment: true,
  printDate: false,
  camera: true,
  videoCapGb: 5,
};
export type Settings = typeof DEFAULTS;
type SettingKey = keyof Settings;

export type OptionRow =
  | { kind: "check"; key: SettingKey; label: string; help?: string }
  | { kind: "select"; key: SettingKey; label: string; choices: [value: string, label: string][]; help?: string }
  | { kind: "stepper"; key: SettingKey; label: string; min: number; max: number; help?: string }
  | { kind: "color"; key: SettingKey; label: string; help?: string }
  | { kind: "colors"; key: "cTimer"; label: string; help?: string };

const PALETTES = (
  "#000#efc#fdd#fbb#00f#ff0#000 #000#ffe#ff9#ff0#00f#fa0#000 #fff#600#668#408#ccf#0ff#000 #fff#000#555#888#aaa#000#aaa " +
  "#000#fff#ccc#ddd#555#fff#888 #fff#227#9c3#563#580#dad#000 #9aa#023#034#b80#28d#678#034 #678#ffe#eed#ffe#28d#678#eed"
)
  .split(" ")
  .map((p) => p.match(/#[0-9a-f]{3}/gi)!.map((c) => "#" + c.slice(1).replace(/./g, "$&$&")));
const THEME_NAMES = ["Style 1", "Style 2", "Style 3", "Black", "White", "Style 6", "Solarized Dark", "Solarized Light"];

export function themeColors(index: number): Pick<Settings, "cFont" | "cBg" | "cBoard" | "cButton" | "cLink"> {
  const [cFont, cBg, cBoard, cButton, cLink] = PALETTES[index]! as [string, string, string, string, string];
  return { cFont, cBg, cBoard, cButton, cLink };
}

const choices = (labels: string, values?: string[]): [string, string][] =>
  labels.split("|").map((label, i) => [values?.[i] ?? label, label]);
const TRIM = choices("0|1|1%|5%|10%|20%|50%/median", ["0", "1", "1%", "5%", "10%", "20%", "50%"]);

export const OPTION_TABS: { tab: Tab; icon: string; title: string; rows: OptionRow[] }[] = [
  {
    tab: "global",
    icon: "",
    title: "Global",
    rows: [
      {
        kind: "check",
        key: "hideAll",
        label: "Hide all elements when timing",
        help: "Only the time stays on screen while a solve runs.",
      },
      { kind: "check", key: "useMilli", label: "Use milliseconds", help: "Show three decimals everywhere." },
      {
        kind: "select",
        key: "timeFormat",
        label: "Time format:",
        choices: choices("hh:mm:ss.XX(X)|mm:ss.XX(X)|ss.XX(X)", ["h", "m", "s"]),
        help: "How times over a minute are written.",
      },
      { kind: "check", key: "showAvg", label: "show average label", help: "The ao5 / ao12 lines under the time." },
      {
        kind: "select",
        key: "showDiff",
        label: "show difference label:",
        choices: choices("-Green+Red|-Red+Green|Normal|None", ["rg", "gr", "b", "n"]),
        help: "The (-0.78) after the time: the change from the solve before.",
      },
    ],
  },
  {
    tab: "display",
    icon: "",
    title: "Display",
    rows: [
      {
        kind: "select",
        key: "zoom",
        label: "Zoom:",
        choices: choices("70%|80%|90%|100%|110%|125%|150%", ["0.7", "0.8", "0.9", "1", "1.1", "1.25", "1.5"]),
        help: "Scale the whole page.",
      },
      {
        kind: "select",
        key: "font",
        label: "Select timer's font:",
        choices: choices("Random digital|Normal|Digital 1|Digital 2|Digital 3|Digital 4|Digital 5", [
          "random",
          "normal",
          "lcd",
          "lcd2",
          "lcd3",
          "lcd4",
          "lcd5",
        ]),
        help: "cstimer's own LCD fonts. Random picks one each time the page loads.",
      },
      {
        kind: "stepper",
        key: "timerSize",
        label: "Timer size(1~100)",
        min: 1,
        max: 100,
        help: "Digit size. The time stays centred between the list and the net.",
      },
      {
        kind: "check",
        key: "smallADP",
        label: "Use small font after decimal point",
        help: "Draw the digits after the point smaller.",
      },
    ],
  },
  {
    tab: "color",
    icon: "",
    title: "Color",
    rows: [
      {
        kind: "select",
        key: "theme",
        label: "Select color theme:",
        choices: [["manual", "Manual"], ...THEME_NAMES.map((n, i): [string, string] => [String(i), n])],
        help: "Built-in cstimer colour themes. Picking a colour by hand switches to Manual.",
      },
      { kind: "color", key: "cFont", label: "Font color:" },
      { kind: "color", key: "cBg", label: "Background color:" },
      { kind: "color", key: "cBoard", label: "Board color:" },
      { kind: "color", key: "cButton", label: "Button color:" },
      { kind: "color", key: "cLink", label: "Link color:" },
      { kind: "color", key: "cPb", label: "PBs:", help: "Times that set a new best." },
      { kind: "colors", key: "cTimer", label: "Timer:", help: "Holding, ready, (unused), faster and slower." },
    ],
  },
  {
    tab: "timer",
    icon: "",
    title: "Timer",
    rows: [
      {
        kind: "select",
        key: "useIns",
        label: "Use WCA inspection:",
        choices: choices("Never|Always (down)|Always (up)", ["n", "down", "up"]),
        help: "15 s inspection before each solve; it starts when space goes down or when it comes back up.",
      },
      { kind: "check", key: "showIns", label: "Show an icon when inspection is enabled" },
      {
        kind: "select",
        key: "voice",
        label: "Voice alert of WCA inspection:",
        choices: choices("None|Male voice|Female voice", ["none", "male", "female"]),
        help: 'Says "8 seconds" and "12 seconds" during inspection.',
      },
      {
        kind: "stepper",
        key: "volume",
        label: "Voice volume(1~100)",
        min: 1,
        max: 100,
        help: "Volume of the inspection voice.",
      },
      {
        kind: "select",
        key: "timeU",
        label: "Timer update is:",
        choices: choices("Update|0.1s|Seconds|Inspection|None", ["u", "c", "s", "i", "n"]),
        help: 'What the clock shows while a solve runs. Inspection and None show "solve".',
      },
      {
        kind: "select",
        key: "holdTime",
        label: "Time to hold the space bar (seconds):",
        choices: choices("0|0.3|0.55|1"),
        help: "How long to hold space before the timer is ready.",
      },
      {
        kind: "select",
        key: "stopKey",
        label: "Stop/step timer by:",
        choices: choices("Any key|Spacebar or letters|Spacebar", ["any", "letters", "space"]),
      },
    ],
  },
  {
    tab: "scramble",
    icon: "",
    title: "Scramble",
    rows: [
      {
        kind: "stepper",
        key: "scrSize",
        label: "Scramble size(5~50)",
        min: 5,
        max: 50,
        help: "Font size of the scramble.",
      },
      { kind: "check", key: "scrASize", label: "Auto scramble size", help: "Shrink long scrambles to fit." },
      { kind: "check", key: "scrMono", label: "Monospaced scramble", help: "Draw the scramble in a monospaced font." },
      {
        kind: "select",
        key: "scrAlign",
        label: "Alignment of scramble area:",
        choices: choices("Center|Left|Right", ["c", "l", "r"]),
        help: "Where the scramble sits in its bar.",
      },
      { kind: "select", key: "scrWrap", label: "Scramble wrap:", choices: choices("Balanced|Normal", ["b", "n"]) },
      {
        kind: "check",
        key: "scrCheck",
        label: "Check my scramble with the camera",
        help: "Follows the cube while you scramble and warns when a move goes wrong. Uses the graphics card between solves.",
      },
    ],
  },
  {
    tab: "statistics",
    icon: "",
    title: "Statistics",
    rows: [
      {
        kind: "select",
        key: "trimBetter",
        label: "Number of solves trimmed from the better side:",
        choices: TRIM,
        help: "How many of the fastest solves an average drops.",
      },
      {
        kind: "select",
        key: "trimWorse",
        label: "Number of solves trimmed from the worse side:",
        choices: [["auto", "auto"], ...TRIM],
      },
      {
        kind: "check",
        key: "statSum",
        label: "Show summary before time list",
        help: "The current / best table above the solve list.",
      },
      {
        kind: "check",
        key: "printScr",
        label: "Print scramble(s) in statistics",
        help: "Scrambles in the Current Round Statistics text.",
      },
      { kind: "check", key: "printComment", label: "Print comment(s) in statistics" },
      {
        kind: "check",
        key: "printDate",
        label: "Print solving date in statistics",
        help: "Dates in the Current Round Statistics text.",
      },
    ],
  },
  {
    tab: "video",
    icon: "\ue90f",
    title: "Video",
    rows: [
      {
        kind: "stepper",
        key: "videoCapGb",
        label: "Saved video limit (GB)",
        min: 1,
        max: 10_000,
        help: "Saving a solve's video is refused once saved video would pass this size. Times and timing records don't count.",
      },
    ],
  },
];

const MENU_ROWS: OptionRow[] = [{ kind: "check", key: "camera", label: "Camera on" }];

const ROWS = new Map([...OPTION_TABS.flatMap((t) => t.rows), ...MENU_ROWS].map((r) => [r.key, r] as const));
const isColor = (v: unknown): v is string => typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v);

function valid(row: OptionRow, v: unknown): boolean {
  switch (row.kind) {
    case "check":
      return typeof v === "boolean";
    case "select":
      return row.choices.some(([value]) => value === v);
    case "stepper":
      return Number.isInteger(v) && (v as number) >= row.min && (v as number) <= row.max;
    case "color":
      return isColor(v);
    case "colors":
      return Array.isArray(v) && v.length === DEFAULTS.cTimer.length && v.every(isColor);
  }
}

export function settingsFrom(saved: unknown): Settings {
  const record = typeof saved === "object" && saved !== null ? (saved as Record<string, unknown>) : {};
  const settings = { ...DEFAULTS } as Record<SettingKey, unknown>;
  for (const [key, row] of ROWS) if (valid(row, record[key])) settings[key] = record[key];
  return settings as Settings;
}
