import type { CameraChoice } from "./cameras";

export const PHONE: CameraChoice = { id: "phone", name: "Phone" };

export type FromComputer =
  | { type: "ready"; session: string }
  | { type: "answer"; session: string; sdp: string }
  | { type: "bye"; session: string };
export type FromPhone = { type: "here" } | { type: "offer"; session: string; sdp: string } | { type: "gone" };

const CODE = /^[\w-]{22}$/;

export function newCode(random: Uint8Array): string {
  return btoa(String.fromCharCode(...random.subarray(0, 16)))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
}

export const isCode = (value: unknown): value is string => typeof value === "string" && CODE.test(value);

export const codeFrom = (hash: string): string | null => {
  const code = hash.replace(/^#/, "");
  return isCode(code) ? code : null;
};

export const roomOf = (code: string) => `phone-${code}`;

type Fields = Record<string, unknown>;
const isFields = (value: unknown): value is Fields => typeof value === "object" && value !== null;
const isText = (value: unknown): value is string => typeof value === "string" && value.length > 0;

export function fromComputer(raw: unknown): FromComputer | null {
  if (!isFields(raw) || !isText(raw.session)) return null;
  const { type, session, sdp } = raw;
  if (type === "answer") return isText(sdp) ? { type, session, sdp } : null;
  return type === "ready" || type === "bye" ? { type, session } : null;
}

export function fromPhone(raw: unknown): FromPhone | null {
  if (!isFields(raw)) return null;
  const { type, session, sdp } = raw;
  if (type === "offer") return isText(session) && isText(sdp) ? { type, session, sdp } : null;
  return type === "here" || type === "gone" ? { type } : null;
}

const linesOf = (sdp: string) => sdp.split(/\r?\n/);

export const turnedByPhone = (sdp: string) =>
  linesOf(sdp)
    .filter((line) => !line.includes("urn:3gpp:video-orientation"))
    .join("\r\n");

export const MOST_KBPS = 12_000;
const FIRST_KBPS = 6_000;
const LEVEL_FOR_60_FPS = "34";

export function sharpFromTheStart(sdp: string): string {
  const lines = linesOf(sdp).map((line) =>
    line.replace(/(profile-level-id=[0-9a-f]{4})[0-9a-f]{2}/i, `$1${LEVEL_FOR_60_FPS}`),
  );
  const videoFormats = lines
    .filter((line) => /^a=rtpmap:\d+ (H264|H265|VP8|VP9|AV1)\//i.test(line))
    .map((line) => line.match(/\d+/)![0]);
  const rates = `x-google-start-bitrate=${FIRST_KBPS};x-google-max-bitrate=${MOST_KBPS}`;
  return lines
    .flatMap((line) => {
      const described = line.match(/^a=fmtp:(\d+) /)?.[1];
      if (described && videoFormats.includes(described)) return [`${line};${rates}`];
      const named = line.match(/^a=rtpmap:(\d+) /)?.[1];
      const alone = named && videoFormats.includes(named) && !lines.some((l) => l.startsWith(`a=fmtp:${named} `));
      return alone ? [line, `a=fmtp:${named} ${rates}`] : [line];
    })
    .join("\r\n");
}
