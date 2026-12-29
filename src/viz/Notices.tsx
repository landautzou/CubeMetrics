import { useEffect, type CSSProperties } from "react";

export interface Notice {
  id: number;
  text: string;
  keep: boolean;
}

const SHOWN_FOR = 3 * 60_000;

function NoticeBox({ notice, onDismiss }: { notice: Notice; onDismiss: (id: number) => void }) {
  const { id, text, keep } = notice;
  useEffect(() => {
    if (keep) return;
    const timer = setTimeout(() => onDismiss(id), SHOWN_FOR);
    return () => clearTimeout(timer);
  }, [id, keep, onDismiss]);
  return (
    <div className="cm-notice cm-board" role="alert">
      <span>{text}</span>
      <button type="button" className="cm-linkbtn" aria-label="Dismiss" onClick={() => onDismiss(id)}>
        ×
      </button>
    </div>
  );
}

export function Notices(props: {
  notices: Notice[];
  style: CSSProperties | undefined;
  onDismiss: (id: number) => void;
}) {
  const { notices, onDismiss } = props;
  if (!notices.length) return null;
  return (
    <div className="cm-notices" style={props.style}>
      {notices.map((notice) => (
        <NoticeBox key={notice.id} notice={notice} onDismiss={onDismiss} />
      ))}
    </div>
  );
}
