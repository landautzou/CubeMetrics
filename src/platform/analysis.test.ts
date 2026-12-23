import { browserAnalysis } from "./analysis";

afterEach(() => vi.unstubAllGlobals());

const answer = (body: string, init: ResponseInit) =>
  vi.fn<() => Promise<Response>>(async () => new Response(body, init));

describe("files that come with the site", () => {
  it("fetches the site's reader model from under the app's base", async () => {
    const fetch = answer("model", { headers: { "content-type": "application/octet-stream" } });
    vi.stubGlobal("fetch", fetch);
    const blob = await browserAnalysis().siteFile("reader");
    expect(await blob?.text()).toBe("model");
    expect(fetch).toHaveBeenCalledWith(`${import.meta.env.BASE_URL}models/reader.onnx`);
  });

  it("has none when the site answers with its page instead, as a dev server does", async () => {
    vi.stubGlobal("fetch", answer("<!DOCTYPE html>", { headers: { "content-type": "text/html" } }));
    expect(await browserAnalysis().siteFile("habits")).toBeNull();
  });

  it("has none when the file is missing or the network fails", async () => {
    vi.stubGlobal("fetch", answer("", { status: 404 }));
    expect(await browserAnalysis().siteFile("detector")).toBeNull();
    vi.stubGlobal(
      "fetch",
      vi.fn<() => Promise<Response>>(async () => Promise.reject(new TypeError("offline"))),
    );
    expect(await browserAnalysis().siteFile("detector")).toBeNull();
  });
});
