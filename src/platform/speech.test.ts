import { afterEach, describe, expect, it, vi } from "vitest";

type Voice = { lang: string; name: string };

class FakeUtterance {
  voice: Voice | null = null;
  volume = 1;
  constructor(public text: string) {}
}

describe("speak", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it("uses the voices that arrive after the module loaded, when the browser reports them", async () => {
    let voices: Voice[] = [];
    let onVoicesChanged: () => void = () => {};
    const synth = {
      getVoices: () => voices,
      addEventListener: (_: string, handler: () => void) => (onVoicesChanged = handler),
      cancel: vi.fn<() => void>(),
      speak: vi.fn<(u: FakeUtterance) => void>(),
    };
    vi.stubGlobal("speechSynthesis", synth);
    vi.stubGlobal("SpeechSynthesisUtterance", FakeUtterance);

    const { speak } = await import("./speech");
    voices = [
      { lang: "en-GB", name: "Hazel" },
      { lang: "fr-FR", name: "Amelie" },
    ];
    onVoicesChanged();
    speak("20 seconds", "female", 50);

    const utterance = synth.speak.mock.calls[0]![0];
    expect(utterance.voice?.name).toBe("Hazel");
    expect(utterance.volume).toBe(0.5);
  });
});
