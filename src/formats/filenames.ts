const pad = (n: number) => String(n).padStart(2, "0");

function stamp(d: Date): string {
  const day = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
  return `${day}_${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
}

export function cstimerFilename(d: Date): string {
  return `cstimer_${stamp(d)}.txt`;
}

export function backupFilename(d: Date): string {
  return `cubemetrics_backup_${stamp(d)}.json`;
}

export function csvFilename(d: Date): string {
  return `csTimerExport_${stamp(d)}.csv`;
}

const VIDEO_EXTENSIONS: Record<string, string> = { quicktime: "mov", "x-matroska": "mkv" };

export function videoFilename(solveNumber: number, d: Date, type: string): string {
  const subtype = /^video\/([\w.+-]+)/.exec(type)?.[1] ?? "webm";
  return `cubemetrics_solve${solveNumber}_${stamp(d)}.${VIDEO_EXTENSIONS[subtype] ?? subtype}`;
}
