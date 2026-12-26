import { combine, turnChance } from "./combine";

const series = (n: number, value: (i: number) => number) => Float32Array.from({ length: n }, (_, i) => value(i));

function outputs(present: (i: number) => number, stickers: (i: number) => number) {
  const frame = {
    present: series(18, present),
    stickers: series(3 * 378, stickers),
    orientation: series(27, (i) => Math.sin(i * 0.3) * 1.2),
  };
  const other = {
    present: new Float32Array(18),
    stickers: new Float32Array(3 * 378),
    orientation: new Float32Array(27),
  };
  const join = (a: Float32Array, b: Float32Array) => Float32Array.from([...a, ...b]);
  return {
    present: join(other.present, frame.present),
    stickers: join(other.stickers, frame.stickers),
    orientation: join(other.orientation, frame.orientation),
  };
}

const close = (expected: number[]) => expected.map((value) => expect.closeTo(value, 5));

const STICKERS_AT = Array.from({ length: 14 }, (_, k) => k * 29);

describe("combine", () => {
  it("turns logits for a frame's three views into record.py's reading", () => {
    const reading = combine(
      outputs(
        (i) => Math.cos(i * 0.9) * 4,
        (i) => Math.sin(i * 1.7) * 3,
      ),
      1,
    );

    expect(Array.from(reading.present)).toEqual(
      close([0.7412423, 0.9451432, 0.7295189, 0.405164, 0.1045647, 0.1178021]),
    );
    expect(STICKERS_AT.map((i) => reading.stickers[i])).toEqual(
      close([
        0.2425239, 0.1224895, 0.0811859, 0.0474156, 0.07676, 0.0815909, 0.1491062, 0.1446816, 0.3699345, 0.2883248,
        0.0294292, 0.3523338, 0.3284695, 0.0722674,
      ]),
    );
    expect(reading.stickers).toHaveLength(378);
  });

  it("keeps the 0 degree view's pose, clipped to -1..1 as record.py packs it", () => {
    const reading = combine(
      outputs(
        (i) => Math.cos(i * 0.9) * 4,
        (i) => Math.sin(i * 1.7) * 3,
      ),
      1,
    );

    expect(Array.from(reading.pose)).toEqual(
      close([0.5128558, 0.169344, -0.1892948, -0.5310245, -0.8253194, -1, -1, -1, -1]),
    );
  });

  it("uses outputs that are already chances as they are", () => {
    const reading = combine(
      outputs(
        (i) => (Math.cos(i * 0.9) + 1) / 2,
        (i) => (Math.sin(i * 1.7) + 1) / 2,
      ),
      1,
    );

    expect(Array.from(reading.present)).toEqual(
      close([0.7400605, 0.8781775, 0.7300973, 0.407884, 0.1553823, 0.1636804]),
    );
    expect(STICKERS_AT.map((i) => reading.stickers[i])).toEqual(
      close([
        0.6562858, 0.4971635, 0.3404861, 0.3666608, 0.3769601, 0.3576543, 0.5291435, 0.6974375, 0.8194457, 0.7693507,
        0.4876891, 0.8106623, 0.8166372, 0.5496836,
      ]),
    );
  });

  it("reads a frame looked at once from that look alone, with the look's tilt taken out of the pose", () => {
    const looks = [-20, 0, 20].map((tilt) => {
      const [cos, sin] = [Math.cos((tilt * Math.PI) / 180), Math.sin((tilt * Math.PI) / 180)];
      return [cos, -sin, 0, sin, cos, 0, 0, 0, 1];
    });
    const once = {
      present: series(18, (i) => i / 18),
      stickers: series(3 * 378, (i) => (i % 7 === Math.floor(i / 378) ? 1 : 0)),
      orientation: Float32Array.from(looks.flat()),
    };
    [-20, 0, 20].forEach((tilt, frame) => {
      const reading = combine(once, frame, [tilt]);
      expect(Array.from(reading.present)).toEqual(close([0, 1, 2, 3, 4, 5].map((face) => (6 * frame + face) / 18)));
      expect(Array.from(reading.stickers.subarray(0, 7))).toEqual(
        close([0, 1, 2, 3, 4, 5, 6].map((c) => +(c === frame))),
      );
      expect(Array.from(reading.pose)).toEqual(close([1, 0, 0, 0, 1, 0, 0, 0, 1]));
    });
  });
});

describe("turnChance", () => {
  it("averages a frame's own three views", () => {
    const turning = Float32Array.from([0.9, 0.9, 0.9, 0, 0.3, 0.6, 1, 1, 1]);
    expect([0, 1, 2].map((frame) => turnChance(turning, frame))).toEqual(close([0.9, 0.3, 1]));
  });

  it("takes the only look at a frame looked at once", () => {
    expect([0, 1, 2].map((frame) => turnChance(Float32Array.from([0.9, 0.2, 1]), frame, 1))).toEqual(
      close([0.9, 0.2, 1]),
    );
  });
});
