import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { OPTION_TABS, themeColors, type OptionRow, type Settings, type Tab } from "../settings/settings";

const COLOR_KEYS = new Set(["cFont", "cBg", "cBoard", "cButton", "cLink", "cPb", "cTimer"]);

export interface StorageInfo {
  saved: string;
  persistence: "granted" | "not granted" | "checking";
  onPersist: () => void;
}

function StorageRows({ info, limitGb }: { info: StorageInfo; limitGb: number }) {
  return (
    <>
      <tr>
        <td>
          Saved video: {info.saved} of your {limitGb} GB limit
        </td>
      </tr>
      <tr className="cm-shade">
        <td>
          <span>Persistent storage: {info.persistence}</span>
          {info.persistence === "not granted" && (
            <>
              {" "}
              <input type="button" value="Ask again" onClick={info.onPersist} />
            </>
          )}
        </td>
      </tr>
    </>
  );
}

export function OptionDialog(props: {
  settings: Settings;
  storage: StorageInfo;
  onChange: (patch: Partial<Settings>) => void;
  onReset: () => void;
  onExport: () => void;
  onFullscreen: () => void;
  onClose: () => void;
}) {
  const { settings } = props;
  const [active, setActive] = useState<Tab>("global");
  const [help, setHelp] = useState<string | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const heads = useRef<Partial<Record<Tab, HTMLTableRowElement | null>>>({});
  const jumping = useRef(false);

  const headTop = (tab: Tab) => {
    const p = panel.current!;
    return heads.current[tab]!.getBoundingClientRect().top - p.getBoundingClientRect().top + p.scrollTop;
  };
  const jump = (tab: Tab) => {
    jumping.current = true;
    setTimeout(() => (jumping.current = false), 1000);
    panel.current?.scrollTo?.({ top: headTop(tab), behavior: "smooth" });
    setActive(tab);
  };
  useLayoutEffect(() => {
    panel.current?.scrollTo?.({ top: 0 });
  }, []);
  const onScroll = () => {
    if (jumping.current) return;
    const p = panel.current!;
    let current: Tab = "global";
    for (const { tab } of OPTION_TABS) if (headTop(tab) <= p.scrollTop + 4) current = tab;
    if (p.scrollTop > 0 && p.scrollTop + p.clientHeight >= p.scrollHeight - 2) current = OPTION_TABS.at(-1)!.tab;
    setActive(current);
  };

  const set = (key: keyof Settings, value: unknown) =>
    props.onChange({ [key]: value, ...(COLOR_KEYS.has(key) ? { theme: "manual" } : {}) } as Partial<Settings>);

  const control = (row: OptionRow): ReactNode => {
    const value = settings[row.key];
    switch (row.kind) {
      case "check":
        return (
          <label>
            <input type="checkbox" checked={value as boolean} onChange={(e) => set(row.key, e.target.checked)} />
            {row.label}
          </label>
        );
      case "select":
        return (
          <label>
            {row.label}{" "}
            <select
              value={String(value)}
              onChange={(e) =>
                row.key === "theme" && e.target.value !== "manual"
                  ? props.onChange({ theme: e.target.value, ...themeColors(Number(e.target.value)) })
                  : set(row.key, e.target.value)
              }
            >
              {row.choices.map(([v, label]) => (
                <option key={v} value={v}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        );
      case "stepper":
        return <Stepper row={row} value={value as number} onChange={(n) => set(row.key, n)} />;
      case "color":
        return (
          <label>
            {row.label} <input type="color" value={value as string} onChange={(e) => set(row.key, e.target.value)} />
          </label>
        );
      case "colors":
        return (
          <>
            {row.label}{" "}
            {settings.cTimer.map((c, i) => (
              <input
                key={i}
                type="color"
                aria-label={`Timer colour ${i + 1}`}
                value={c}
                onChange={(e) =>
                  set(
                    "cTimer",
                    settings.cTimer.map((x, j) => (j === i ? e.target.value : x)),
                  )
                }
              />
            ))}
          </>
        );
    }
  };

  return (
    <div className="cm-dialog cm-dialog-option" role="dialog" aria-modal="true" aria-label="OPTION">
      <button
        type="button"
        className="cm-corner cm-linkbtn"
        aria-label="Fullscreen"
        title="Fullscreen"
        onClick={props.onFullscreen}
      >
        ⇱
      </button>
      <div className="cm-title">OPTION</div>
      <div className="cm-option-body">
        <div className="cm-tabs">
          {OPTION_TABS.map(({ tab }) => (
            <div key={tab} className={`cm-tab${active === tab ? " cm-tab-on" : ""}`} onClick={() => jump(tab)}>
              {tab}
            </div>
          ))}
        </div>
        <div
          className="cm-tab-value"
          ref={panel}
          onScroll={onScroll}
          onScrollEnd={() => (jumping.current = false)}
          onWheel={() => (jumping.current = false)}
        >
          <table className="cm-opttable">
            {OPTION_TABS.map(({ tab, icon, title, rows }) => (
              <tbody key={tab}>
                <tr ref={(el) => void (heads.current[tab] = el)}>
                  <th>
                    <span className="icon" aria-hidden="true">
                      {icon}
                    </span>{" "}
                    {title}
                  </th>
                </tr>
                {rows.map((row, i) => {
                  const id = `${tab}-${i}`;
                  return (
                    <tr key={id} className={i % 2 ? "" : "cm-shade"}>
                      <td>
                        {control(row)}
                        {row.help && (
                          <>
                            {" "}
                            <button
                              type="button"
                              className="cm-linkbtn cm-link"
                              onClick={() => setHelp(help === id ? null : id)}
                            >
                              [?]
                            </button>
                          </>
                        )}
                        {help === id && <div className="cm-help">{row.help}</div>}
                      </td>
                    </tr>
                  );
                })}
                {tab === "video" && <StorageRows info={props.storage} limitGb={settings.videoCapGb} />}
              </tbody>
            ))}
          </table>
        </div>
      </div>
      <div className="cm-buttons">
        <input type="button" value="OK" onClick={props.onClose} />
        <input type="button" value="Reset" onClick={props.onReset} />
        <input type="button" value="EXPORT" onClick={props.onExport} />
      </div>
    </div>
  );
}

function Stepper({
  row,
  value,
  onChange,
}: {
  row: Extract<OptionRow, { kind: "stepper" }>;
  value: number;
  onChange: (n: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const clamp = (x: number) => Math.min(row.max, Math.max(row.min, Math.round(x)));
  const commit = () => {
    if (draft === null) return;
    const n = Number(draft);
    if (draft.trim() && Number.isFinite(n)) onChange(clamp(n));
    setDraft(null);
  };
  return (
    <>
      {row.label}{" "}
      <input type="button" value="-" aria-label={`${row.label} -`} onClick={() => onChange(clamp(value - 1))} />
      <input
        type="text"
        aria-label={row.label}
        value={draft ?? String(value)}
        onChange={(e) => {
          setDraft(e.target.value);
          const n = Number(e.target.value);
          if (e.target.value.trim() && Number.isInteger(n) && n >= row.min && n <= row.max) onChange(n);
        }}
        onBlur={commit}
        onKeyDown={(e) => e.key === "Enter" && commit()}
      />
      <input type="button" value="+" aria-label={`${row.label} +`} onClick={() => onChange(clamp(value + 1))} />
    </>
  );
}
