import { cstimerFilename, csvFilename } from "./filenames";

describe("export filenames", () => {
  const at = new Date(2026, 11, 17, 9, 5, 7);

  it("names the cstimer export the way cstimer does", () => {
    expect(cstimerFilename(at)).toBe("cstimer_20261217_090507.txt");
  });

  it("names the CSV export the way cstimer does", () => {
    expect(csvFilename(at)).toBe("csTimerExport_20261217_090507.csv");
  });
});
