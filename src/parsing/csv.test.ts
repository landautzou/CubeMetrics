import { exportCsv, csvFilename } from "./csv";
import { formatDate } from "../stats/format";
import type { Solve } from "../stats/stats";

const solves: Solve[] = [
  { ms: 1319, penalty: "+2", scramble: "F D' L'", date: 1797484805, comment: "lockup" },
  { ms: 897, penalty: "DNF", scramble: "R2 U2", date: 1797484817 },
  { ms: 61_234, penalty: "OK", scramble: "U", date: 1797484825, comment: 'said "nice"; then\nslipped' },
];

describe("exportCsv", () => {
  // Built from cstimer's own export code: semicolons, CRLF, the raw time again under P.1.
  it("writes cstimer's CSV layout", () => {
    expect(exportCsv(solves, { milli: false, format: "h" })).toBe(
      [
        "No.;Time;Comment;Scramble;Date;P.1",
        `1;3.31+;lockup;F D' L';${formatDate(1797484805)};1.31`,
        `2;DNF(0.89);;R2 U2;${formatDate(1797484817)};0.89`,
        `3;1:01.23;"said ""nice""; then\nslipped";U;${formatDate(1797484825)};1:01.23`,
      ].join("\r\n"),
    );
  });

  it("names the file the way cstimer does", () => {
    expect(csvFilename(new Date(2026, 11, 17, 9, 5, 7))).toBe("csTimerExport_20261217_090507.csv");
  });
});
