import { backupFilename, cstimerFilename, csvFilename, videoFilename } from "./filenames";

describe("export filenames", () => {
  const at = new Date(2026, 11, 17, 9, 5, 7);

  it("names the cstimer export the way cstimer does", () => {
    expect(cstimerFilename(at)).toBe("cstimer_20261217_090507.txt");
  });

  it("names a full backup after the app", () => {
    expect(backupFilename(at)).toBe("cubemetrics_backup_20261217_090507.json");
  });

  it("names the CSV export the way cstimer does", () => {
    expect(csvFilename(at)).toBe("csTimerExport_20261217_090507.csv");
  });

  it("names a saved video after its solve, with the extension of its format", () => {
    expect(videoFilename(12, at, "video/webm;codecs=vp9")).toBe("cubemetrics_solve12_20261217_090507.webm");
    expect(videoFilename(3, at, "video/quicktime")).toBe("cubemetrics_solve3_20261217_090507.mov");
    expect(videoFilename(3, at, "video/x-matroska")).toBe("cubemetrics_solve3_20261217_090507.mkv");
    expect(videoFilename(3, at, "video/mp4")).toBe("cubemetrics_solve3_20261217_090507.mp4");
    expect(videoFilename(3, at, "")).toBe("cubemetrics_solve3_20261217_090507.webm");
  });
});
