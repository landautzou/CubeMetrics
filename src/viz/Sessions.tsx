import { useState } from "react";
import type { Session } from "../stats/sessions";

const NEW = "new";
const OTHER = "session:";

export function SessionPicker({
  sessions,
  current,
  onPick,
  onEdit,
}: {
  sessions: readonly Session[];
  current: string;
  onPick: (name: string) => void;
  onEdit: () => void;
}) {
  return (
    <div className="cm-session">
      <select
        aria-label="Session"
        value={OTHER + current}
        onChange={(e) => {
          const { value } = e.currentTarget;
          e.currentTarget.blur();
          if (value === NEW) onEdit();
          else onPick(value.slice(OTHER.length));
        }}
      >
        {sessions.map(({ name, count }) => (
          <option key={name} value={OTHER + name}>
            {name} ({count.toLocaleString("en-US")})
          </option>
        ))}
        <option value={NEW}>New or edit…</option>
      </select>
    </div>
  );
}

function SessionRow({
  session,
  current,
  onPick,
  onRename,
  onDelete,
}: {
  session: Session;
  current: boolean;
  onPick: () => void;
  onRename: (typed: string) => void;
  onDelete: () => void;
}) {
  const { name, count } = session;
  const [typed, setTyped] = useState(name);
  const changed = typed.trim() !== name && typed.trim() !== "";
  return (
    <tr className={current ? "cm-shade" : undefined}>
      <td>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (changed) onRename(typed);
          }}
        >
          <input
            type="text"
            aria-label={`Name of ${name}`}
            maxLength={40}
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
          />
          {changed && <input type="submit" value="Rename" />}
        </form>
      </td>
      <td>
        {count.toLocaleString("en-US")} solve{count === 1 ? "" : "s"}
      </td>
      <td>
        {current ? (
          "Open"
        ) : (
          <button type="button" className="cm-linkbtn cm-link" aria-label={`Open ${name}`} onClick={onPick}>
            Open
          </button>
        )}
      </td>
      <td>
        <button type="button" className="cm-linkbtn cm-link" aria-label={`Delete ${name}`} onClick={onDelete}>
          Delete
        </button>
      </td>
    </tr>
  );
}

export function Sessions(props: {
  sessions: readonly Session[];
  current: string;
  onPick: (name: string) => void;
  onRename: (from: string, typed: string) => void;
  onDelete: (name: string) => void;
  onClose: () => void;
}) {
  const [typed, setTyped] = useState("");
  return (
    <div className="cm-dialog cm-dialog-sessions" role="dialog" aria-modal="true" aria-label="Sessions">
      <div className="cm-title">Sessions</div>
      <p>
        Each session has its own list, averages and records. Use them for one-handed, slow practice or a competition.
      </p>
      <form
        className="cm-session-new"
        onSubmit={(e) => {
          e.preventDefault();
          if (typed.trim()) props.onPick(typed);
        }}
      >
        <input
          type="text"
          autoFocus
          aria-label="New session"
          placeholder="New session"
          maxLength={40}
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
        />
        <input type="submit" value="Start" disabled={!typed.trim()} />
      </form>
      <table className="cm-opttable">
        <tbody>
          {props.sessions.map((session) => (
            <SessionRow
              key={session.name}
              session={session}
              current={session.name === props.current}
              onPick={() => props.onPick(session.name)}
              onRename={(to) => props.onRename(session.name, to)}
              onDelete={() => props.onDelete(session.name)}
            />
          ))}
        </tbody>
      </table>
      <div className="cm-buttons">
        <input type="button" value="OK" onClick={props.onClose} />
      </div>
    </div>
  );
}
