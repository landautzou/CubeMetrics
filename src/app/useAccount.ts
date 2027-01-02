import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { AccountPlatform, Person } from "../platform/account";
import type { Settings } from "../settings/settings";
import type { Solve } from "../stats/stats";
import type { Store } from "../storage/solveStore";
import { keyOf } from "../sync/content";
import {
  bothKept,
  keptFrom,
  settingsFromAccount,
  sharedSettings,
  syncDocument,
  type Kept,
  type LocalDocument,
  type SharedSettings,
} from "../sync/documents";
import { newJournal, type Journal } from "../sync/journal";
import { syncSolves, type Changes, type LocalSolves } from "../sync/solves";
import { forgetJournal, loadJournal, loadToDelete, saveJournal, saveToDelete } from "./savedData";
import type { Notify } from "./useNotices";

const SETTLE_MS = 4_000;
const AGAIN_MS = 5 * 60_000;

const reason = (error: unknown) => (error instanceof Error ? error.message : String(error));

export interface SyncState {
  busy: boolean;
  at: Date | null;
  problem: string | null;
  left: number;
}

const NOT_YET: SyncState = { busy: false, at: null, problem: null, left: 0 };

export function useAccount(options: {
  account: AccountPlatform | undefined;
  storage: Store;
  today: () => Date;
  confirm: (question: string) => boolean;
  notify: Notify;
  local: LocalSolves;
  stuck: boolean;
  idle: boolean;
  solves: readonly Solve[];
  saved: number;
  settings: Settings;
  onSettings: (theirs: SharedSettings) => void;
  kept: Kept;
  onKept: (kept: Kept) => void;
  backUp: () => Promise<boolean>;
}) {
  const { account, storage, notify, idle, solves, saved, settings, kept } = options;
  const [person, setPerson] = useState<Person | null>(null);
  const [state, setState] = useState(NOT_YET);
  const latest = useRef({ ...options, person });
  useLayoutEffect(() => {
    latest.current = { ...options, person };
  });
  const running = useRef(false);
  const late = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const id = person?.id ?? null;

  useEffect(() => {
    if (!account) return;
    if (account.problem) notify(`You are not signed in: ${account.problem}`);
    return account.watch((next) =>
      setPerson((was) => (was?.id === next?.id && was?.email === next?.email ? was : next)),
    );
  }, [account, notify]);

  const begin = useCallback(
    async (user: Person): Promise<Journal | null> => {
      const now = latest.current;
      const before = loadJournal(storage);
      if (before?.user === user.id) return before;
      const count = now.solves.length;
      if (count > 0) {
        const question = `The ${count.toLocaleString("en-US")} solves on this computer were synced with another account. Add them to ${user.email} too? Cancel signs you out.`;
        if (before && !now.confirm(question)) {
          await account?.signOut();
          return null;
        }
        if (!(await now.backUp())) throw new Error("the backup made before the first sync failed.");
        notify(
          "Your solves are being added to your account. A full backup of them is in your downloads, just in case.",
        );
      }
      const journal = newJournal(user.id, account!.newDevice());
      saveToDelete(storage, []);
      saveJournal(storage, journal);
      return journal;
    },
    [account, storage, notify],
  );

  const sync = useCallback(async () => {
    const user = latest.current.person;
    if (!account || !user || running.current) return;
    running.current = true;
    setState((was) => ({ ...was, busy: true }));
    const { server, newDevice } = account;
    try {
      if (latest.current.stuck) throw new Error("your times are kept in local storage, which can't be synced.");
      await account.alone(async () => {
        const first = await begin(user);
        if (!first) return;
        const { local } = latest.current;
        let sent: string[] = [];
        const stillThere = (key: string) => !loadToDelete(storage).includes(key);
        const done = await syncSolves({
          server,
          journal: first,
          newDevice,
          deleted: () => (sent = loadToDelete(storage)),
          onJournal: (journal) => saveJournal(storage, journal),
          local: {
            ...local,
            take: (changes: Changes) =>
              local.take({ ...changes, update: changes.update.filter(({ was }) => stillThere(keyOf(was))) }),
          },
        });
        saveToDelete(
          storage,
          loadToDelete(storage).filter((key) => !sent.includes(key)),
        );
        const documents = await server.documents();
        const forSettings: LocalDocument<SharedSettings> = {
          name: "settings",
          mine: () => sharedSettings(latest.current.settings),
          read: settingsFromAccount,
          both: null,
          take: (theirs) => latest.current.onSettings(theirs),
        };
        const forTraining: LocalDocument<Kept> = {
          name: "training",
          mine: () => latest.current.kept,
          read: keptFrom,
          both: bothKept,
          take: (theirs) => latest.current.onKept(theirs),
        };
        const withSettings = await syncDocument(server, forSettings, documents, done.journal);
        saveJournal(storage, withSettings);
        saveJournal(storage, await syncDocument(server, forTraining, documents, withSettings));
        setState({ busy: false, at: latest.current.today(), problem: null, left: done.left });
      });
      setState((was) => ({ ...was, busy: false }));
    } catch (error) {
      setState((was) => ({ ...was, busy: false, problem: reason(error) }));
    } finally {
      running.current = false;
    }
  }, [account, storage, begin]);

  const syncIn = useCallback(
    (ms: number) => {
      clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        if (latest.current.idle && !document.hidden && !running.current) void sync();
        else late.current = true;
      }, ms);
    },
    [sync],
  );
  useEffect(() => {
    if (id === null) return;
    syncIn(0);
    const again = () => syncIn(0);
    const every = setInterval(again, AGAIN_MS);
    window.addEventListener("online", again);
    document.addEventListener("visibilitychange", again);
    return () => {
      clearInterval(every);
      clearTimeout(timer.current);
      window.removeEventListener("online", again);
      document.removeEventListener("visibilitychange", again);
    };
  }, [id, syncIn]);
  const settled = useRef(false);
  useEffect(() => {
    if (id === null) settled.current = false;
    else if (settled.current) syncIn(SETTLE_MS);
    else settled.current = true;
  }, [id, solves, saved, settings, kept, syncIn]);
  useEffect(() => {
    if (!idle || state.busy || !late.current) return;
    late.current = false;
    syncIn(SETTLE_MS);
  }, [idle, state.busy, syncIn]);

  const tell = (what: string) => (error: unknown) => notify(`${what}: ${reason(error)}`, { keep: true });
  return {
    person,
    state,
    sync: () => void sync(),
    onDeleted: (gone: readonly Solve[]) => {
      if (account && loadJournal(storage)) saveToDelete(storage, [...loadToDelete(storage), ...gone.map(keyOf)]);
    },
    signIn: () => void account?.signIn().catch(tell("The sign-in could not start")),
    signOut: () => {
      setState(NOT_YET);
      account?.signOut().catch(tell("You could not be signed out"));
    },
    deleteEverything: () => {
      account?.deleteEverything().then(() => {
        forgetJournal(storage);
        setState(NOT_YET);
        notify("Your account and everything in it are deleted. The solves on this computer are still here.");
      }, tell("Your account could not be deleted"));
    },
  };
}
