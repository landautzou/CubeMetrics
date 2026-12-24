import { browserAnalysis } from "./analysis";

afterEach(() => vi.unstubAllGlobals());

const answer = (body: string, init: ResponseInit) =>
  vi.fn<() => Promise<Response>>(async () => new Response(body, init));

describe("files that come with the site", () => {
  it("fetches the site's reader model from under the app's base", async () => {
    const fetch = answer("model", { headers: { "content-type": "application/octet-stream" } });
    vi.stubGlobal("fetch", fetch);
    const file = await browserAnalysis().siteFile("reader");
    expect(await file?.blob.text()).toBe("model");
    expect(file?.from).toBe("site");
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

  it("says when a file came from the setup folder on this computer", async () => {
    vi.stubGlobal("fetch", answer("model", { headers: { "x-setup-folder": "1" } }));
    expect((await browserAnalysis().siteFile("reader"))?.from).toBe("folder");
  });

  it("asks for the J Perm list and the setup folder only on this computer, never on the public site", async () => {
    const fetch = answer(JSON.stringify({ path: "C:/files", found: true }), {
      headers: { "content-type": "application/json" },
    });
    vi.stubGlobal("fetch", fetch);
    expect(await browserAnalysis().setupFolder()).toEqual({ path: "C:/files", found: true });
    expect(await browserAnalysis().siteFile("algorithms")).not.toBeNull();
    fetch.mockClear();
    vi.stubGlobal("location", new URL("https://someone.github.io/CubeMetrics/"));
    expect(await browserAnalysis().setupFolder()).toBeNull();
    expect(await browserAnalysis().siteFile("algorithms")).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("knows no setup folder when the server does not answer about one", async () => {
    vi.stubGlobal("fetch", answer("<!DOCTYPE html>", { headers: { "content-type": "text/html" } }));
    expect(await browserAnalysis().setupFolder()).toBeNull();
  });
});
