import { createCubeRest, type CubeSight } from "./cube";
import { around, cut, smallSize, type Places } from "./places";
import { createWrist, SEARCH, type Patch } from "./wrists";

const CUBE_LOST_MS = 1000;

export interface SeenNow {
  left: boolean;
  right: boolean;
  cube: "still" | "solved" | "away";
}

export const NOTHING_SEEN: SeenNow = { left: false, right: false, cube: "away" };

export function wristsOf({ zones, upright, looks }: Places) {
  const area = around(zones, smallSize(upright ?? false));
  const left = createWrist(looks.left);
  const right = createWrist(looks.right);
  return {
    area,
    see: (at: number, picture: Patch, landing = false) => ({
      left: left(at, cut(picture, area, zones.left, SEARCH), landing),
      right: right(at, cut(picture, area, zones.right, SEARCH), landing),
    }),
  };
}

export function watch(places: Places) {
  const wrists = wristsOf(places);
  const rest = createCubeRest();
  let now = NOTHING_SEEN;
  let cubeAt = -Infinity;
  return {
    area: wrists.area,
    see(at: number, picture: Patch): SeenNow {
      const { left, right } = wrists.see(at, picture);
      const cube = at - cubeAt > CUBE_LOST_MS ? "away" : now.cube;
      return (now = { left: left.resting, right: right.resting, cube });
    },
    cube(sight: CubeSight) {
      const { still, solved } = rest(sight);
      cubeAt = sight.at;
      now = { ...now, cube: !still ? "away" : solved ? "solved" : "still" };
    },
  };
}
