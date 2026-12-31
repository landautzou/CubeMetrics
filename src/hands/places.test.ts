import { around, moveZone, packPlaces, placesFrom, smallSize, UPRIGHT_ZONES, type Places } from "./places";

const look = ({ width, height }: { width: number; height: number }) => ({
  width,
  height,
  values: new Uint8Array(width * height).fill(7),
});
const UPRIGHT: Places = {
  zones: UPRIGHT_ZONES,
  upright: true,
  looks: { left: [look(UPRIGHT_ZONES.left)], right: [look(UPRIGHT_ZONES.right)] },
};

describe("wrist places in an upright picture", () => {
  const size = smallSize(true);

  it("lie inside the picture, and stay there however far a box is dragged", () => {
    const area = around(UPRIGHT_ZONES, size);
    expect(area.x + area.width).toBeLessThanOrEqual(size.width);
    expect(area.y + area.height).toBeLessThanOrEqual(size.height);
    const dragged = moveZone(UPRIGHT_ZONES.right, 999, 999, size);
    expect(dragged.x + dragged.width).toBe(size.width);
    expect(dragged.y + dragged.height).toBe(size.height);
  });

  it("come back from storage as upright, and are dropped when they are said to be from a wide picture", () => {
    const kept = JSON.parse(JSON.stringify(packPlaces(UPRIGHT)));
    expect(placesFrom(kept)).toEqual(UPRIGHT);
    expect(placesFrom({ ...kept, upright: undefined })).toBeNull();
  });
});
