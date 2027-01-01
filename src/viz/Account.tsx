const Privacy = ({ page }: { page: string }) => (
  <a className="cm-link" href={page} target="_blank" rel="noreferrer">
    Privacy
  </a>
);

const time = (at: Date) => at.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

function progress(state: AccountState): string {
  if (state.busy) return "Syncing…";
  if (state.problem) return `Not synced: ${state.problem}`;
  return state.at ? `Everything is synced. Last sync at ${time(state.at)}.` : "Not synced yet.";
}

interface AccountState {
  busy: boolean;
  at: Date | null;
  problem: string | null;
  left: number;
}

export function Account({
  email,
  state,
  privacyPage,
  onSignIn,
  onSync,
  onSignOut,
  onDelete,
  onClose,
}: {
  email: string | null;
  state: AccountState;
  privacyPage: string;
  onSignIn: () => void;
  onSync: () => void;
  onSignOut: () => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  return (
    <div className="cm-dialog cm-dialog-account" role="dialog" aria-modal="true" aria-label="Account">
      <div className="cm-title">Account</div>
      {email === null ? (
        <>
          <p>
            Sign in to see the same solves on all of your computers. Your solves, their analysis, your settings and your
            practice are stored in your account. Videos stay on this computer.
          </p>
          <p>CubeMetrics works the same without an account.</p>
          <div className="cm-buttons">
            <input type="button" value="Sign in with Google" onClick={onSignIn} />
          </div>
        </>
      ) : (
        <>
          <p>
            Signed in as <b>{email}</b>.
          </p>
          <p role="status">{progress(state)}</p>
          {state.left > 0 && (
            <p>
              {state.left === 1 ? "1 solve stays" : `${state.left} solves stay`} on this computer only: the comment or
              scramble is too long, or has a character that can't be stored.
            </p>
          )}
          <p>A solve you delete is deleted on all of your computers. Videos stay on the computer that made them.</p>
          <div className="cm-buttons">
            <input type="button" value="Sync now" disabled={state.busy} onClick={onSync} />
            <input type="button" value="Sign out" onClick={onSignOut} />
            <input type="button" value="Delete account" onClick={onDelete} />
          </div>
        </>
      )}
      <p>
        <Privacy page={privacyPage} />
      </p>
      <div className="cm-buttons">
        <input type="button" value="OK" onClick={onClose} />
      </div>
    </div>
  );
}
