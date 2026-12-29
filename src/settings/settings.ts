export type Tab = "global" | "appearance" | "display" | "timer" | "scramble" | "statistics" | "video";

export const DEFAULTS = {
  clearScreen: true,
  useMilli: false,
  timeFormat: "h" as "h" | "m" | "s",
  showAvg: true,
  showDiff: "rg" as "rg" | "gr" | "b" | "n",
  mode: "light" as "light" | "dark" | "system",
  accent: "#1e5bc6",
  textFont: "schibsted" as "schibsted" | "hyperlegible" | "zilla" | "overpass" | "own",
  timerFont: "digits" as "digits" | "text",
  background: "none" as "none" | "island" | "sunset" | "mist" | "own",
  dim: 60,
  surface: "flat" as "flat" | "glass",
  frost: 12,
  bend: 65,
  zoom: "1",
  timerSize: 20,
  smallADP: true,
  useIns: "n" as "n" | "down" | "up",
  showIns: true,
  voice: "male" as "none" | "male" | "female",
  volume: 100,
  timeU: "c" as "u" | "c" | "s" | "i" | "n",
  holdTime: "0.3",
  stopKey: "any" as "any" | "letters" | "space",
  handsFree: false,
  scrSize: 15,
  scrASize: true,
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
  betterTps: 5,
};
export type Settings = typeof DEFAULTS;
type SettingKey = keyof Settings;

export type OptionRow =
  | { kind: "check"; key: SettingKey; label: string; help?: string }
  | { kind: "select"; key: SettingKey; label: string; choices: [value: string, label: string][]; help?: string }
  | { kind: "buttons"; key: SettingKey; label: string; choices: [value: string, label: string][]; help?: string }
  | { kind: "colour"; key: SettingKey; label: string; help?: string }
  | { kind: "slider"; key: SettingKey; label: string; min: number; max: number; help?: string }
  | { kind: "stepper"; key: SettingKey; label: string; min: number; max: number; help?: string };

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
        key: "clearScreen",
        label: "Clear the screen while timing",
        help: "Only the time stays, from the moment you hold to start until you stop. Turn it off to keep the scramble and your times in view.",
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
    tab: "appearance",
    icon: "",
    title: "Appearance",
    rows: [
      {
        kind: "buttons",
        key: "mode",
        label: "Mode",
        choices: choices("Light|Dark|Match computer", ["light", "dark", "system"]),
        help: "Glass has one look of its own, with white text, so this is for Flat only.",
      },
      {
        kind: "colour",
        key: "accent",
        label: "Accent colour",
        help: "Used for links, averages and graphs. A colour that is hard to read on the page is made lighter or darker until it reads.",
      },
      {
        kind: "buttons",
        key: "textFont",
        label: "Text font",
        choices: choices("Schibsted|Hyperlegible|Zilla|Overpass|Your own", [
          "schibsted",
          "hyperlegible",
          "zilla",
          "overpass",
          "own",
        ]),
        help: "Your own font is a .woff2, .woff, .ttf or .otf file. It stays on this computer.",
      },
      {
        kind: "buttons",
        key: "timerFont",
        label: "Timer digits",
        choices: choices("Digital|Same as text", ["digits", "text"]),
      },
      {
        kind: "buttons",
        key: "background",
        label: "Background",
        choices: choices("None|Island|Sunset|Misty lake|Your picture", ["none", "island", "sunset", "mist", "own"]),
        help: "Your picture stays on this computer. Glass needs something behind it, so with None it shows the island.",
      },
      {
        kind: "slider",
        key: "dim",
        label: "Fade the picture",
        min: 0,
        max: 90,
        help: "How far the picture fades into the page, so the time stays easy to read. Glass does this by itself, only where text needs it.",
      },
      {
        kind: "buttons",
        key: "surface",
        label: "Style",
        choices: choices("Flat|Glass", ["flat", "glass"]),
        help: "Glass panels are clear and bend the picture behind them. Chrome, Edge and Brave can bend it; other browsers blur it.",
      },
      {
        kind: "slider",
        key: "frost",
        label: "Glass frost",
        min: 0,
        max: 100,
        help: "How blurry the picture is through the glass.",
      },
      {
        kind: "slider",
        key: "bend",
        label: "Glass bend",
        min: 0,
        max: 100,
        help: "How far the edges of the glass bend the picture.",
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
      {
        kind: "check",
        key: "handsFree",
        label: "Hands-free timer",
        help: "The camera starts and stops the timer. Show it once where your wrists rest: ☰ → Camera → Set up camera → Hands-free. Then put the scrambled cube down and rest both wrists for half a second. The green bars mean ready. Lift both hands to start; put the cube down and rest them again to stop. Escape undoes ready. The spacebar always works.",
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

const PLACED_ELSEWHERE: OptionRow[] = [
  { kind: "check", key: "camera", label: "Camera on" },
  { kind: "stepper", key: "betterTps", label: "Speed of Better", min: 1, max: 9 },
];

const ROWS = new Map([...OPTION_TABS.flatMap((t) => t.rows), ...PLACED_ELSEWHERE].map((r) => [r.key, r] as const));

function valid(row: OptionRow, v: unknown): boolean {
  switch (row.kind) {
    case "check":
      return typeof v === "boolean";
    case "select":
    case "buttons":
      return row.choices.some(([value]) => value === v);
    case "colour":
      return typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v);
    case "slider":
    case "stepper":
      return Number.isInteger(v) && (v as number) >= row.min && (v as number) <= row.max;
  }
}

export function settingsFrom(saved: unknown): Settings {
  const record = typeof saved === "object" && saved !== null ? (saved as Record<string, unknown>) : {};
  const settings = { ...DEFAULTS } as Record<SettingKey, unknown>;
  for (const [key, row] of ROWS) if (valid(row, record[key])) settings[key] = record[key];
  return settings as Settings;
}
