export interface Notice {
  id: number;
  text: string;
}

export function Notices({ notices, onDismiss }: { notices: Notice[]; onDismiss: (id: number) => void }) {
  if (!notices.length) return null;
  return (
    <div className="cm-notices">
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
