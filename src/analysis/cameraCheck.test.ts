import { checkCamera, holdFinding, type CameraLook } from "./cameraCheck";
import { CAMERA } from "../tracking/naming";
import type { Reading } from "../tracking/readings";

function reading(at: number, sure: number): Reading {
  const stickers = new Float32Array(54 * 7);
  for (let s = 0; s < 54; s++) {
    stickers[s * 7] = sure;
    for (let c = 1; c < 7; c++) stickers[s * 7 + c] = (1 - sure) / 6;
  }
  return { at, present: Float32Array.from([1, 0, 0, 0, 1, 1]), stickers, pose: new Float32Array(9) };
}

function look(
  change: {
    fps?: number;
    width?: number;
    height?: number;
    found?: number;
    size?: number;
    cx?: number;
    cy?: number;
    sure?: number;
  } = {},
): CameraLook {
  const { fps = 60, width = 1280, height = 720, found = 1, size = 0.25, cx = 0.5, cy = 0.55, sure = 0.85 } = change;
  const frames = Array.from({ length: Math.round(2 * fps) }, (_, i) => (i * 1000) / fps);
  const seen = frames.map((_, i) => i < found * frames.length);
  return {
    frames,
    size: { width, height },
    boxes: seen.map((s) => (s ? { cx: cx * width, cy: cy * height, size: size * width } : null)),
    readings: frames.filter((_, i) => seen[i]).map((at) => reading(at, sure)),
  };
}

const problems = (check: ReturnType<typeof checkCamera>) => check.filter((f) => !f.good).map((f) => f.text);

describe("checkCamera", () => {
  it("passes a 60 fps 1280×720 camera that sees the cube clearly near the middle, and says what it measured", () => {
    const check = checkCamera(look());
    expect(problems(check)).toEqual([]);
    expect(check.map((f) => f.text).join(" ")).toMatch(/60 frames a second.*1280×720.*120 of 120 frames.*85% sure/);
  });

  it("passes a phone that stands upright, where the same cube fills more of the width", () => {
    expect(problems(checkCamera(look({ width: 720, height: 1280, size: 0.7 })))).toEqual([]);
  });

  it.each([
    ["a slow camera", { fps: 24 }, /24 frames a second.*Close games and other programs/],
    ["an upright picture with too few pixels", { width: 412, height: 734 }, /412×734.*1280×720/],
    [
      "a small cube in an upright picture",
      { width: 720, height: 1280, size: 0.18 },
      /18% of the picture's width.*closer/,
    ],
    ["a low resolution", { width: 640, height: 480 }, /640×480.*1280×720/],
    ["a small cube", { size: 0.08 }, /8% of the picture's width.*closer/],
    ["a cube that fills the picture", { size: 0.7 }, /70% of the picture's width.*back/],
    ["a cube off to one side", { cx: 0.9 }, /edge of the picture.*Aim the camera/],
    ["unsure stickers", { sure: 0.5 }, /50% sure.*light/],
  ])("names %s and how to fix it", (_, change, says) => {
    const found = problems(checkCamera(look(change)));
    expect(found).toHaveLength(1);
    expect(found[0]).toMatch(says);
  });

  it("says the cube was not found, and nothing about its size or stickers, when it is rarely seen", () => {
    const check = checkCamera(look({ found: 0.1 }));
    expect(problems(check)).toEqual([
      "The cube was found in 12 of 120 frames. Hold it up in front of the camera, in good light.",
    ]);
    expect(check).toHaveLength(3);
  });

  it("says the camera gave no frames rather than dividing by nothing", () => {
    expect(problems(checkCamera({ frames: [], size: null, boxes: [], readings: [] }))).toEqual([
      "The camera gave no pictures. Check that it is on and that no other program is using it.",
    ]);
  });
});

describe("holdFinding", () => {
  it("says the camera's position was learned", () => {
    expect(holdFinding({ ok: true, camera: CAMERA })).toEqual({
      good: true,
      text: "Camera position learned from this hold, and used to name turns from now on.",
    });
  });

  it.each([
    ["short", /clear in too few pictures/],
    ["moving", /moved/],
    ["turned", /white on top with green facing you/],
  ] as const)("says why the position was not learned when the hold is %s", (why, says) => {
    const finding = holdFinding({ ok: false, why });
    expect(finding.good).toBe(false);
    expect(finding.text).toMatch(says);
  });
});
