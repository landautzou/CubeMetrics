const pad = (n: number) => String(n).padStart(2, "0");

function stamp(d: Date): string {
  const day = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
  return `${day}_${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
}

export function cstimerFilename(d: Date): string {
  return `cstimer_${stamp(d)}.txt`;
}

export function csvFilename(d: Date): string {
  return `csTimerExport_${stamp(d)}.csv`;
}
