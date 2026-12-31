import { codeFrom, fromComputer, fromPhone, isCode, newCode, roomOf, sharpFromTheStart, turnedByPhone } from "./phone";

const SDP = [
  "v=0",
  "m=video 9 UDP/TLS/RTP/SAVPF 96 97 98",
  "a=extmap:3 urn:3gpp:video-orientation",
  "a=extmap:4 urn:ietf:params:rtp-hdrext:sdes:mid",
  "a=rtpmap:96 H264/90000",
  "a=fmtp:96 level-asymmetry-allowed=1;packetization-mode=1;profile-level-id=42e01f",
  "a=rtpmap:97 rtx/90000",
  "a=fmtp:97 apt=96",
  "a=rtpmap:98 VP8/90000",
  "",
].join("\r\n");

describe("the code a phone scans", () => {
  it("is long, safe in a link, and read back from the link's end", () => {
    const code = newCode(new Uint8Array(16).fill(255));
    expect(isCode(code)).toBe(true);
    expect(encodeURIComponent(code)).toBe(code);
    expect(codeFrom(`#${code}`)).toBe(code);
    expect(roomOf(code)).toContain(code);
    expect(newCode(new Uint8Array(16).fill(1))).not.toBe(code);
  });

  it("is refused when it is missing or cut short", () => {
    for (const hash of ["", "#", "#abc", `#${"a".repeat(23)}`, `#${"a".repeat(21)}/`])
      expect(codeFrom(hash)).toBeNull();
  });
});

describe("messages between the phone and the computer", () => {
  it("are taken when whole and dropped when not", () => {
    expect(fromPhone({ type: "here" })).toEqual({ type: "here" });
    expect(fromPhone({ type: "offer", session: "a", sdp: "v=0" })).toEqual({ type: "offer", session: "a", sdp: "v=0" });
    expect(fromComputer({ type: "ready", session: "a", more: 1 })).toEqual({ type: "ready", session: "a" });
    expect(fromComputer({ type: "answer", session: "a", sdp: "v=0" })).not.toBeNull();
    for (const bad of [
      null,
      "here",
      {},
      { type: "offer", session: "a" },
      { type: "ready" },
      { type: "answer", session: "a" },
    ]) {
      expect(fromPhone(bad)).toBeNull();
      expect(fromComputer(bad)).toBeNull();
    }
  });
});

describe("the connection text", () => {
  it("makes the phone turn its pictures itself, and leaves the rest alone", () => {
    expect(turnedByPhone(SDP)).not.toContain("video-orientation");
    expect(turnedByPhone(SDP).split("\r\n")).toHaveLength(SDP.split("\r\n").length - 1);
  });

  it("allows 60 pictures a second and a high data rate for each video format, but not for repairs", () => {
    const lines = sharpFromTheStart(SDP).split("\r\n");
    const about = (format: number) => lines.filter((line) => line.startsWith(`a=fmtp:${format} `));
    expect(about(96)).toHaveLength(1);
    expect(about(96)[0]).toMatch(/profile-level-id=42e034;x-google-start-bitrate=6000;x-google-max-bitrate=12000$/);
    expect(about(97)).toEqual(["a=fmtp:97 apt=96"]);
    expect(about(98)).toEqual(["a=fmtp:98 x-google-start-bitrate=6000;x-google-max-bitrate=12000"]);
  });
});
