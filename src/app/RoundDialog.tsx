import type { Round } from "../stats/stats";
import type { TimeFormat } from "../stats/format";
import type { Settings } from "../settings/settings";
import { exportCsv } from "../formats/csv";
import { csvFilename } from "../formats/filenames";
import { roundStatsText } from "../formats/roundStats";
import { RoundStatsDialog } from "../viz/RoundStatsDialog";
import type { Platform } from "../platform/browser";

export function RoundDialog(props: {
  round: Round;
  settings: Settings;
  format: TimeFormat;
  deps: Pick<Platform, "download" | "today">;
  onCopy: (text: string) => void;
  onClose: () => void;
}) {
  const { round, settings, format, deps } = props;
  const text = roundStatsText(round, {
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
      onExportCsv={() => deps.download(csvFilename(deps.today()), exportCsv(round.solves, format))}
      onClose={props.onClose}
    />
  );
}
