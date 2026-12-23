import type { CSSProperties } from "react";

export interface Notice {
  id: number;
  text: string;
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
        <div key={notice.id} className="cm-notice cm-board" role="alert">
          <span>{notice.text}</span>
          <button type="button" className="cm-linkbtn" aria-label="Dismiss" onClick={() => onDismiss(notice.id)}>
            ×
          </button>
        </div>
      ))}
    </div>
  );
}
