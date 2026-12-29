import { fireEvent, render, screen, within } from "@testing-library/react";
import { Menu, type MenuEntry } from "./Menu";

function setup(open: string | null = "camera") {
  const onOpen = vi.fn<(id: string | null) => void>();
  const onSettings = vi.fn<() => void>();
  const onPicked = vi.fn<() => void>();
  const onCamera = vi.fn<() => void>();
  const onPractice = vi.fn<() => void>();
  const entries: MenuEntry[] = [
    { icon: "practice", name: "Practice", onPick: onPractice },
    {
      id: "camera",
      name: "Camera",
      icon: "camera",
      items: [
        { icon: "power", name: "Camera is on", state: "Turn off", onPick: onCamera },
        { icon: "film", name: "Upload video", onPick: () => {} },
      ],
    },
    {
      id: "data",
      name: "Your data",
      icon: "data",
      items: [{ icon: "export", name: "Export", onPick: () => {} }],
    },
  ];
  render(<Menu entries={entries} open={open} onOpen={onOpen} onPicked={onPicked} onSettings={onSettings} />);
  return { onOpen, onPicked, onSettings, onCamera, onPractice };
}

const names = () => within(screen.getByRole("navigation", { name: "Menu" })).getAllByRole("button");

describe("Menu", () => {
  it("shows every group, and the items of the open one only", () => {
    setup();
    expect(names().map((b) => b.textContent)).toEqual([
      "Practice",
      "Camera",
      "Camera is on Turn off",
      "Upload video ",
      "Your data",
      "Settings",
    ]);
    expect(screen.getByRole("button", { name: "Camera" })).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("button", { name: "Your data" })).toHaveAttribute("aria-expanded", "false");
  });

  it("opens another group, and closes the open one when it is pressed again", () => {
    const { onOpen } = setup();
    fireEvent.click(screen.getByRole("button", { name: "Your data" }));
    expect(onOpen).toHaveBeenLastCalledWith("data");
    fireEvent.click(screen.getByRole("button", { name: "Camera" }));
    expect(onOpen).toHaveBeenLastCalledWith(null);
  });

  it("picks an item, and opens Practice and Settings directly, saying each time that something was picked", () => {
    const { onCamera, onPractice, onPicked, onSettings } = setup();
    fireEvent.click(screen.getByRole("button", { name: "Practice" }));
    expect(onPractice).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Camera is on Turn off" }));
    expect(onCamera).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    expect(onSettings).toHaveBeenCalledTimes(1);
    expect(onPicked).toHaveBeenCalledTimes(3);
  });
});
