import { BATCH } from "./gate";
import { CATCH_UP, createLine } from "./line";

const frames = (from: number, count: number) => Array.from({ length: count }, (_, i) => from + i);

function line(...items: (number | "finish")[]) {
  const made = createLine<number>();
  for (const item of items)
    if (item === "finish") made.finish();
    else made.push(item);
  return made;
}

describe("the reader's line of waiting frames", () => {
  it("waits for a full batch, then takes what is there up to the most it can read at once", () => {
    const made = line(...frames(0, BATCH - 1));
    expect(made.next()).toBeNull();
    made.push(7);
    expect(made.next()).toEqual(frames(0, BATCH));
    expect(line(...frames(0, 13)).next()).toEqual(frames(0, 13));
    expect(line(...frames(0, 100)).next()).toEqual(frames(0, CATCH_UP));
  });

  it("takes whole batches of a longer line, so that few sizes are read, and all that is left before a finish", () => {
    expect(line(...frames(0, 31)).next()).toEqual(frames(0, 24));
    expect(line(...frames(0, 31), "finish").next()).toEqual(frames(0, 31));
  });

  it("reads the last few frames before a finish, then says finished once", () => {
    const made = line(0, 1, 2, "finish");
    expect(made.next()).toEqual([0, 1, 2]);
    expect(made.next()).toBe("finished");
    expect(made.next()).toBeNull();
    expect(line("finish").next()).toBe("finished");
  });

  it("finishes even if frames keep coming, and never reads frames from both sides of a finish together", () => {
    const made = line(0, 1, "finish", ...frames(2, 20));
    expect(made.next()).toEqual([0, 1]);
    made.push(22);
    expect(made.next()).toBe("finished");
    expect(made.next()).toEqual(frames(2, 2 * BATCH));
  });

  it("keeps two finishes apart, and counts only frames as waiting", () => {
    const made = line(0, "finish", 1, "finish");
    expect(made.waiting()).toBe(2);
    expect([made.next(), made.next(), made.next(), made.next()]).toEqual([[0], "finished", [1], "finished"]);
    expect(made.waiting()).toBe(0);
  });

  describe("when the hands land while many frames wait", () => {
    const landing = (before: number, since: number) => {
      const made = line(...frames(0, before));
      for (const frame of frames(before, since)) made.push(frame, true);
      return made;
    };

    it("looks ahead from just before the landing, and still gives every frame in order", () => {
      const made = landing(40, 6);
      expect(made.ahead()).toEqual({ look: frames(32, 14), passed: frames(0, 32) });
      expect(made.ahead()).toBeNull();
      expect([made.next(), made.next()]).toEqual([frames(0, 40), null]);
    });

    it("goes on where it stopped looking, once another batch has come", () => {
      const made = landing(40, 6);
      made.ahead();
      for (const frame of frames(46, BATCH - 1)) made.push(frame, true);
      expect(made.ahead()).toBeNull();
      made.push(53, true);
      expect(made.ahead()).toEqual({ look: frames(46, BATCH), passed: [] });
    });

    it("does not look ahead while it keeps up, before the hands land, or past a finish", () => {
      expect(landing(4, 6).ahead()).toBeNull();
      expect(line(...frames(0, 60)).ahead()).toBeNull();
      const made = landing(40, 6);
      made.finish();
      for (const frame of frames(46, 20)) made.push(frame);
      expect(made.ahead()!.look).toEqual(frames(32, 14));
    });
  });
});
