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

export function csvFilename(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `csTimerExport_${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}.csv`;
}
