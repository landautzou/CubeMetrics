export function Topbar({
  scramble,
  inspection,
  onInspection,
  onExport,
}: {
  scramble: string | null;
  inspection: boolean;
  onInspection: (on: boolean) => void;
  onExport: () => void;
}) {
  return (
    <header className="topbar">
      <div className="scramble">{scramble ?? "generating scramble…"}</div>
      <div className="tools">
        <button type="button" className="tool-button" onClick={onExport}>
          Export
        </button>
        <label className="inspection-toggle">
          <input type="checkbox" checked={inspection} onChange={(e) => onInspection(e.target.checked)} />
          Inspection
        </label>
      </div>
    </header>
  );
}
