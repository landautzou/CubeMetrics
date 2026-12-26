import { browserInstall } from "./install";

describe("browserInstall", () => {
  it("is ready once the browser offers it, asks once, and says each time that changes", () => {
    const offer = browserInstall();
    const changed = vi.fn<() => void>();
    const stop = offer.watch(changed);
    expect(offer.ready()).toBe(false);
    const prompt = vi.fn<() => Promise<void>>(async () => {});
    const event = Object.assign(new Event("beforeinstallprompt", { cancelable: true }), { prompt });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(offer.ready()).toBe(true);
    offer.ask();
    expect(prompt).toHaveBeenCalledTimes(1);
    expect(offer.ready()).toBe(false);
    expect(changed).toHaveBeenCalledTimes(2);
    stop();
    window.dispatchEvent(event);
    expect(changed).toHaveBeenCalledTimes(2);
    window.dispatchEvent(new Event("appinstalled"));
    expect(offer.ready()).toBe(false);
  });
});
