import { WINDOW, type Solve, type StatsOptions } from "../stats/stats";
import type { TimeFormat } from "../stats/format";
import type { Settings } from "../settings/settings";
import { csvFilename, exportCsv } from "../formats/csv";
import { roundStatsText, type RoundKind } from "../formats/roundStats";
import { RoundStatsDialog } from "../viz/RoundStatsDialog";
import type { AppDeps } from "./App";

export interface OpenRound {
  kind: RoundKind;
  start: number;
}

export function RoundDialog(props: {
  round: OpenRound;
  solves: Solve[];
  settings: Settings;
  statsOptions: StatsOptions;
  format: TimeFormat;
  deps: Pick<AppDeps, "download" | "today">;
  onCopy: (text: string) => void;
  onClose: () => void;
}) {
  const { round, settings, format, deps } = props;
  const solves = props.solves.slice(round.start, round.start + WINDOW[round.kind]);
  const text = roundStatsText(solves, round.kind, {
    stats: props.statsOptions,
    format,
    printScr: settings.printScr,
    printComment: settings.printComment,
    printDate: settings.printDate,
    today: deps.today(),
  });
  return (
    <RoundStatsDialog
      text={text}
      onCopy={props.onCopy}
      onExportCsv={() => deps.download(csvFilename(deps.today()), exportCsv(solves, format))}
      onClose={props.onClose}
    />
  );
}
