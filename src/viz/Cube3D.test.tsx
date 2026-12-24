import { render } from "@testing-library/react";
import { Cube3D } from "./Cube3D";
import type { CubeView } from "../cube/view";

function fakeCube() {
  const calls: string[] = [];
  const view: CubeView = {
    jump: (alg) => void calls.push(`jump ${alg}`),
    turn: (move) => void calls.push(`turn ${move}`),
    stop: () => void calls.push("stop"),
  };
  return { calls, show: () => view };
}

describe("3D cube", () => {
  it("animates up to 12 new moves, and jumps when there are more or the moves are not a continuation", () => {
    const { calls, show } = fakeCube();
    const cube = (moves: string[]) => <Cube3D show={show} setup="F2 D" moves={moves} label="Cube" />;
    const { rerender, unmount } = render(cube(["x2"]));
    rerender(cube(["x2", "R"]));
    rerender(cube(["x2", "R", "U", "R'"]));
    rerender(cube(["x2", "L"]));
    rerender(cube(["x2", "L", "U", "R", "F", "B"]));
    const many = Array.from({ length: 13 }, (_, i) => ["R", "U", "R'", "U'"][i % 4]!);
    rerender(cube(["x2", "L", "U", "R", "F", "B", ...many]));
    unmount();
    expect(calls).toEqual([
      "jump F2 D x2",
      "turn R",
      "turn U",
      "turn R'",
      "jump F2 D x2 L",
      "turn U",
      "turn R",
      "turn F",
      "turn B",
      `jump F2 D x2 L U R F B ${many.join(" ")}`,
      "stop",
    ]);
  });
});
