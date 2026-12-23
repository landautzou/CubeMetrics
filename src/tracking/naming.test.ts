import {
  CAMERA,
  cameraFromHold,
  firstTurn,
  followHolds,
  learnCamera,
  nameErrors,
  nameMoves,
  type Camera,
  type NamedMove,
} from "./naming";
import { findTurns } from "./reconstruct";
import { unpackClip, type Reading } from "./readings";
import { simulateMoves } from "./simulate";
import type { FaceTurn } from "./search";
import { scrambleToFacelets } from "../cube/cube";
import { MOVES, applyMoves, parseMoves, recentre, type Move } from "../cube/moves";
import camera60 from "../fixtures/readings/camera-60.json";
import slices from "../fixtures/readings/slices.json";
import solve2 from "../fixtures/readings/solve-2.json";
import solve2at60 from "../fixtures/readings/solve-2-60.json";
import solve3at60 from "../fixtures/readings/solve-3-60.json";

const SOLVED = scrambleToFacelets("");

const namesOf = ([turns, readings]: readonly [FaceTurn[], Reading[]]) => nameMoves(turns, readings).map((m) => m.move);

const withoutPose = ([turns, readings]: readonly [FaceTurn[], Reading[]]): [FaceTurn[], Reading[]] => [
  turns,
  readings.map((r) => ({ ...r, pose: new Float32Array(9) })),
];

describe("nameMoves", () => {
  it.each([
    ["r U r'", "r U r'"],
    ["L x U", "L x U"],
    ["M U M'", "M U M'"],
    ["R L' U", "R L' U"],
    ["y R U R'", "y R U R'"],
    ["u R E2 S' U z f", "u R E2 S' U z f"],
  ])("names %s as it was made", (made, expected) => {
    expect(namesOf(simulateMoves(made, { pauseMs: 400 }))).toEqual(parseMoves(expected));
  });

  it("marks every move it can see clearly as sure", () => {
    const [turns, readings] = simulateMoves("r U M' y R", { pauseMs: 400 });
    expect(nameMoves(turns, readings).every((m) => m.sure)).toBe(true);
  });

  it("gives each move the time it was made", () => {
    const [turns, readings] = simulateMoves("R y U", { pauseMs: 400 });
    const times = nameMoves(turns, readings).map((m) => m.at);
    expect(times[0]).toBeCloseTo(500, -2);
    expect(times[1]).toBeCloseTo(900, -2);
    expect(times[2]).toBeCloseTo(1300, -2);
  });

  it("names the moves after the hold the solve starts in", () => {
    const [turns, readings] = simulateMoves("R U", { pauseMs: 400, startHold: parseMoves("z y") });
    expect(nameMoves(turns, readings, { startHold: parseMoves("z y") }).map((m) => m.move)).toEqual(parseMoves("R U"));
  });

  it("never changes the cube by naming it", () => {
    const clip = unpackClip(solve2);
    const { turns } = findTurns(clip.readings, clip.scramble, { expectSolved: true });
    const named = nameMoves(turns, clip.readings).map((m) => m.move);
    expect(recentre(applyMoves(scrambleToFacelets(clip.scramble), named))).toBe(SOLVED);
  }, 60_000);

  it("uses a known algorithm to choose between names, and marks it unsure", () => {
    const [turns, readings] = withoutPose(simulateMoves("x R2 F R F' R U2 r' U r U2", { pauseMs: 150 }));
    const named = nameMoves(turns, readings, { algorithms: ["x R2 F R F' R U2 r' U r U2"] });
    expect(named.map((m) => m.move)).toEqual(parseMoves("x R2 F R F' R U2 r' U r U2"));
    expect(named.filter((m) => m.move.startsWith("r")).every((m) => !m.sure)).toBe(true);
  });

  it("never lets an algorithm change which layers turned", () => {
    const [turns, readings] = simulateMoves("R U R' U'", { pauseMs: 400 });
    const named = nameMoves(turns, readings, { algorithms: ["R U R' U2"] });
    expect(named.map((m) => m.move)).toEqual(parseMoves("R U R' U'"));
  });

  it("never lets an algorithm override names the video shows clearly", () => {
    const [turns, readings] = simulateMoves("L' U L", { pauseMs: 400 });
    const named = nameMoves(turns, readings, { algorithms: ["r' U r"] });
    expect(named.map((m) => m.move)).toEqual(parseMoves("L' U L"));
  });

  it("marks a name it cannot tell as unsure", () => {
    const [turns, readings] = withoutPose(simulateMoves("r U", { pauseMs: 400 }));
    expect(nameMoves(turns, readings).some((m) => !m.sure)).toBe(true);
  });
});

describe("nameMoves keeps the cube as it was made", () => {
  const cubeOf = (moves: readonly Move[]) => recentre(applyMoves(SOLVED, moves));
  const named = (moves: readonly NamedMove[]) => cubeOf(moves.map((m) => m.move));

  it("never pairs a slice's layers across a turn on another axis", () => {
    const [, readings] = simulateMoves("M", { pauseMs: 400 });
    const turns: FaceTurn[] = [
      { face: "R", quarters: 1, at: 440 },
      { face: "U", quarters: 1, at: 500 },
      { face: "L", quarters: 3, at: 560 },
    ];
    expect(named(nameMoves(turns, readings))).toBe(cubeOf(parseMoves("R U L'")));
  });

  it.each(["U y U", "U y' U'", "U2 y U2", "R x' R"])("keeps the turns on either side of a rotation in %s", (made) => {
    expect(namesOf(simulateMoves(made, { pauseMs: 400 }))).toEqual(parseMoves(made));
  });

  it.each(["R L R'", "R L R", "U D U"])("keeps same-face turns made far apart in %s", (made) => {
    expect(namesOf(simulateMoves(made, { pauseMs: 1500 }))).toEqual(parseMoves(made));
  });

  it("never changes the cube, over random moves of every kind", () => {
    let seed = 7;
    const next = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed / 2147483648;
    };
    for (let round = 0; round < 24; round++) {
      const made = Array.from({ length: 8 }, () => MOVES[Math.floor(next() * MOVES.length)]!).join(" ");
      const [turns, readings] = simulateMoves(made, { pauseMs: round % 2 === 0 ? 400 : 150 });
      const options = round % 3 === 0 ? { algorithms: [made, "R U R' U'"] } : {};
      expect(named(nameMoves(turns, readings, options))).toBe(cubeOf(parseMoves(made)));
      expect(named(nameMoves(...withoutPose([turns, readings])))).toBe(cubeOf(parseMoves(made)));
    }
  }, 60_000);
});

describe("learnCamera", () => {
  it("learns where the camera looks from from a clip whose moves are known", () => {
    const [c, s] = [Math.cos(0.5), Math.sin(0.5)];
    const turn = [c, 0, s, 0, 1, 0, -s, 0, c];
    const matrix = CAMERA.matrix.map((_, i) =>
      [0, 1, 2].reduce((sum, k) => sum + turn[3 * Math.floor(i / 3) + k]! * CAMERA.matrix[3 * k + (i % 3)]!, 0),
    );
    const tilted = { ...CAMERA, matrix };
    const known = "R y U x' F z L y' B";
    const [knownTurns, knownReadings] = simulateMoves(known, { pauseMs: 400, camera: tilted });
    const camera = learnCamera(knownReadings, knownTurns, parseMoves(known));
    const [turns, readings] = simulateMoves("y R x U", { pauseMs: 400, camera: tilted });
    expect(nameMoves(turns, readings, { camera }).map((m) => m.move)).toEqual(parseMoves("y R x U"));
  });
});

describe("cameraFromHold", () => {
  const degreesBetween = (a: readonly number[], b: readonly number[]) => {
    const trace = [0, 1, 2].reduce(
      (sum, i) => sum + [0, 1, 2].reduce((t, k) => t + a[3 * k + i]! * b[3 * k + i]!, 0),
      0,
    );
    return (Math.acos(Math.min(1, Math.max(-1, (trace - 1) / 2))) * 180) / Math.PI;
  };
  const held = unpackClip(solve2at60).readings.filter((r) => r.at < 2000);

  it("learns where the camera looks from two seconds of the cube held white on top, green facing the solver", () => {
    const learned = cameraFromHold(held, 0);
    const matrix = learned.ok ? learned.camera.matrix : [];
    expect(degreesBetween(matrix, camera60.matrix)).toBeLessThan(15);
  });

  it("asks for a longer hold when too few readings show the cube's turn", () => {
    expect(cameraFromHold(held.slice(0, 20), 0)).toEqual({ ok: false, why: "short" });
  });

  it("refuses a hold that moves", () => {
    const [, readings] = simulateMoves("y R x U z y'", { pauseMs: 400, camera: camera60 as Camera });
    expect(cameraFromHold(readings, 0)).toEqual({ ok: false, why: "moving" });
  });

  it("refuses the cube held with green toward the camera, which would mirror every turn", () => {
    const [green, blue] = [2, 5];
    const turned = held.map((r) => {
      const present = Float32Array.from(r.present);
      [present[green], present[blue]] = [r.present[blue]!, r.present[green]!];
      return { ...r, present };
    });
    expect(cameraFromHold(turned, 0)).toEqual({ ok: false, why: "turned" });
  });
});

describe("measuring names", () => {
  it.each([
    ["R U R'", "R U R'", 0],
    ["R U R'", "R U2 R'", 1],
    ["M2 M2", "M2 M2 M2 M2", 2],
    ["", "R U", 2],
  ])("counts %s against the key %s as %i edits", (named, key, edits) => {
    expect(nameErrors(parseMoves(named), parseMoves(key))).toBe(edits);
  });

  it.each([
    ["y x' R U", 2],
    ["M' U", 0],
    ["y y'", 2],
  ])("starts the list of %s at move %i", (moves, first) => {
    expect(firstTurn(parseMoves(moves))).toBe(first);
  });
});

describe("following the hold while the solve is read", () => {
  const follow = (turns: FaceTurn[], readings: Reading[], camera: Camera = CAMERA) => {
    const holds = followHolds(camera);
    for (const reading of readings) holds.push(reading);
    return holds.name(turns);
  };

  it("names each turn by where its face is in the hand, and each change of hold as a rotation", () => {
    const [turns, readings] = simulateMoves("R y U x' R", { pauseMs: 600 });
    expect(follow(turns, readings)).toEqual(parseMoves("R y U x' R"));
  });

  it("starts with the rotation to the hold the cube is in", () => {
    const [turns, readings] = simulateMoves("R U", { pauseMs: 600, startHold: parseMoves("x2") });
    expect(follow(turns, readings)).toEqual(parseMoves("x2 R U"));
  });

  it("leaves a real solve in the same position and hold as the full naming", () => {
    const clip = unpackClip(solve2at60);
    const turns = solve2at60.turns as FaceTurn[];
    const named = nameMoves(turns, clip.readings, { camera: camera60 as Camera, startHold: clip.startHold });
    const start = scrambleToFacelets(clip.scramble);
    const live = follow(turns, clip.readings, camera60 as Camera);
    expect(applyMoves(start, live)).toBe(applyMoves(start, [...clip.startHold, ...named.map((m) => m.move)]));
  });
});

describe("naming real clips move for move", () => {
  it("names every move in the slice video", () => {
    const clip = unpackClip(slices);
    const found = findTurns(clip.readings, clip.scramble, { expectSolved: clip.endsSolved });
    const moves = nameMoves(found.turns, clip.readings, {
      camera: camera60 as Camera,
      startHold: clip.startHold,
    }).map((m) => m.move);
    expect(moves.slice(firstTurn(moves))).toEqual(clip.moves.slice(firstTurn(clip.moves)));
  }, 120_000);

  const corrected = [solve2at60, solve3at60];
  const uses = new Set(corrected.flatMap((solve) => solve.key.map((move) => move[0]!)));
  const named = (solve: (typeof corrected)[number]) => {
    const clip = unpackClip(solve);
    const moves = nameMoves(solve.turns as FaceTurn[], clip.readings, {
      camera: camera60 as Camera,
      startHold: clip.startHold,
      uses,
    }).map((m) => m.move);
    return moves.slice(firstTurn(moves));
  };

  it("joins quick quarter turns between slices in a corrected solve", () => {
    const moves = named(solve3at60).join(" ");
    expect(moves).toContain("L2 M2 U2 M2 R'");
    expect(moves).toContain("M2 U' M U2 M' U' M2");
  });

  it("names a wide move whose cube turn passed through other holds on the way", () => {
    expect(named(solve2at60).join(" ")).toContain("F' f R U R' U' f'");
  });
});

describe("naming every move made", () => {
  const at = (made: string, pauseMs: number, turns: FaceTurn[]) =>
    nameMoves(turns, simulateMoves(made, { pauseMs, fps: 60 })[1]).map((m) => m.move);

  it("joins two quarter turns with no stop between them into one half turn", () => {
    const turns: FaceTurn[] = [
      { face: "U", quarters: 1, at: 500 },
      { face: "U", quarters: 1, at: 580 },
    ];
    expect(at("U2", 400, turns)).toEqual(parseMoves("U2"));
  });

  it("keeps two quarter turns with a stop between them as two moves", () => {
    expect(namesOf(simulateMoves("U U", { pauseMs: 300, fps: 60 }))).toEqual(parseMoves("U U"));
  });

  it("names opposite layers turning together over a slow slice as the slice", () => {
    const turns: FaceTurn[] = [
      { face: "R", quarters: 1, at: 440 },
      { face: "L", quarters: 3, at: 840 },
    ];
    expect(at("M", 400, turns)).toEqual(parseMoves("M"));
  });

  it("joins two quick quarter turns between two slices into one half turn", () => {
    const [made, readings] = simulateMoves("M2 U2 M2", { pauseMs: 200, fps: 60 });
    const turns = made.flatMap((t): FaceTurn[] =>
      t.at === 700
        ? [
            { face: t.face, quarters: 3, at: 644 },
            { face: t.face, quarters: 3, at: 756 },
          ]
        : [t],
    );
    expect(nameMoves(turns, readings).map((m) => m.move)).toEqual(parseMoves("M2 U2 M2"));
  });

  it("names a turn with a cube turn as a wide move only when the solver is known to use it", () => {
    const [turns, readings] = simulateMoves("R d' R", { pauseMs: 400, fps: 60 });
    expect(nameMoves(turns, readings).map((m) => m.move)).toEqual(parseMoves("R d' R"));
    const rare = nameMoves(turns, readings, { uses: new Set(["r", "M"]) }).map((m) => m.move);
    expect(["R U' y R", "R y U' R"]).toContain(rare.join(" "));
    expect(nameMoves(turns, readings, { uses: new Set(["d"]) }).map((m) => m.move)).toEqual(parseMoves("R d' R"));
  });

  it("joins a half turn made just before a cube turn when the solver does not use wide moves there", () => {
    const [turns, readings] = simulateMoves("R U' d' R", { pauseMs: 192, fps: 60 });
    expect(nameMoves(turns, readings).map((m) => m.move)).toEqual(parseMoves("R U' d' R"));
    const rare = nameMoves(turns, readings, { uses: new Set(["r"]) }).map((m) => m.move);
    expect(["R U2 y R", "R y U2 R"]).toContain(rare.join(" "));
  });

  it("names quick slices whose half turns were seen as two quarter turns", () => {
    const [made, readings] = simulateMoves("M2 U2 M2", { pauseMs: 220, fps: 60 });
    const turns = made.flatMap((t): FaceTurn[] =>
      t.quarters === 2 && t.at !== 720
        ? [
            { face: t.face, quarters: 1, at: t.at - 48 },
            { face: t.face, quarters: 1, at: t.at + 48 },
          ]
        : [t],
    );
    expect(nameMoves(turns, readings).map((m) => m.move)).toEqual(parseMoves("M2 U2 M2"));
  });

  it("does not join a slice's own layer with the next turn of that layer", () => {
    expect(namesOf(simulateMoves("R M L' R", { pauseMs: 240, fps: 60 }))).toEqual(parseMoves("R M L' R"));
  });

  it("keeps opposite layers as two moves when the centres clearly stay put", () => {
    expect(namesOf(simulateMoves("R L'", { pauseMs: 400, fps: 60 }))).toEqual(parseMoves("R L'"));
  });

  it("does not list a wobble towards another hold as a rotation", () => {
    const [turns, readings] = simulateMoves("U R", { pauseMs: 400, fps: 60 });
    const [, turned] = simulateMoves("y", { pauseMs: 400, fps: 60 });
    const wobble = readings.map((r) => {
      const like = turned.find((t) => t.at === r.at);
      return like && r.at >= 680 && r.at <= 740 ? { ...r, present: like.present, pose: like.pose } : r;
    });
    expect(nameMoves(turns, wobble).map((m) => m.move)).toEqual(parseMoves("U R"));
  });

  it("treats a layer turned and back within a few frames of a slow camera as a wobble", () => {
    const [, readings] = simulateMoves("U", { pauseMs: 400, fps: 25 });
    const turns: FaceTurn[] = [
      { face: "U", quarters: 1, at: 500 },
      { face: "R", quarters: 1, at: 1000 },
      { face: "R", quarters: 3, at: 1200 },
    ];
    expect(nameMoves(turns, readings).map((m) => m.move)).toEqual(parseMoves("U"));
  });

  it("keeps the same turn and undo as two moves at the frame rate that can tell them apart", () => {
    const [, readings] = simulateMoves("U", { pauseMs: 400, fps: 60 });
    const turns: FaceTurn[] = [
      { face: "U", quarters: 1, at: 500 },
      { face: "R", quarters: 1, at: 1000 },
      { face: "R", quarters: 3, at: 1200 },
    ];
    expect(nameMoves(turns, readings).map((m) => m.move)).toEqual(parseMoves("U R R'"));
  });

  it("marks a quick move and its undo as unsure, so a person can check them", () => {
    const named = nameMoves(...simulateMoves("U R R' F", { pauseMs: 400, fps: 60 }));
    expect(named.map((m) => m.sure)).toEqual([true, false, false, true]);
  });

  it("leaves a move and its undo sure when they are far apart", () => {
    const named = nameMoves(...simulateMoves("U R R' F", { pauseMs: 900, fps: 60 }));
    expect(named.every((m) => m.sure)).toBe(true);
  });

  it("lists a look at another side and back as two rotations", () => {
    expect(namesOf(simulateMoves("U y y' R", { pauseMs: 400, fps: 60 }))).toEqual(parseMoves("U y y' R"));
  });
  it.each(["R R' U", "U U' R", "M2 M2 U", "R U y y' R", "R y R' y' U"])(
    "keeps a move and its undo as two moves in %s",
    (made) => {
      expect(namesOf(simulateMoves(made, { pauseMs: 400, fps: 60 }))).toEqual(parseMoves(made));
    },
  );
});
