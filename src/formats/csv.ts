import type { Solve } from "../stats/stats";
import { formatDate, formatSingle, formatStatSolve, type TimeFormat } from "../stats/format";

const field = (value: string) => (/[;\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value);

export function exportCsv(solves: Solve[], format: TimeFormat): string {
  const rows = solves.map((s, i) =>
    [
      String(i + 1),
      formatStatSolve(s, format),
      s.comment ?? "",
      s.scramble,
      formatDate(s.date),
      formatSingle(s.ms, format),
    ]
      .map(field)
      .join(";"),
  );
  return ["No.;Time;Comment;Scramble;Date;P.1", ...rows].join("\r\n");
}
