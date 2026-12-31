import type { AuthError } from "@supabase/supabase-js";
import type { DocumentServer } from "../sync/documents";
import type { Row, SolveServer } from "../sync/solves";
import { cloud, SESSION_KEY } from "./cloud";

export interface Person {
  id: string;
  email: string;
}

export interface AccountPlatform {
  problem: string | null;
  privacyPage: string;
  watch: (changed: (person: Person | null) => void) => () => void;
  signIn: () => Promise<void>;
  signOut: () => Promise<void>;
  deleteEverything: () => Promise<void>;
  alone: (work: () => Promise<void>) => Promise<void>;
  newDevice: () => string;
  server: SolveServer & DocumentServer;
}

const PAGE = 200;
const NO_CONNECTION = "the server could not be reached. It tries again by itself.";

const DELETED = "this account was deleted. Sign out here too. Your solves stay on this computer.";

function wordsFor(message: string): string {
  if (/fetch|network/i.test(message)) return NO_CONNECTION;
  return /foreign key/.test(message) ? DELETED : message;
}

interface Answer<T> {
  data: T;
  error: { message: string } | AuthError | null;
}

function answered<T>({ data, error }: Answer<T>): T {
  if (error) throw new Error(wordsFor(error.message));
  return data;
}

const server: AccountPlatform["server"] = {
  changes: async (after, notFrom) => {
    const table = (await cloud()).from("solves").select("key, seq, deleted, solve, analysis");
    return answered<Row[] | null>(await table.gt("seq", after).neq("device", notFrom).order("seq").limit(PAGE)) ?? [];
  },
  save: async (rows) => {
    answered(await (await cloud()).from("solves").upsert(rows, { onConflict: "user_id,key" }));
  },
  documents: async () => answered(await (await cloud()).from("documents").select("name, data")) ?? [],
  saveDocument: async (name, data) => {
    answered(await (await cloud()).from("documents").upsert({ name, data }, { onConflict: "user_id,name" }));
  },
};

function mayBeSignedIn(asked: URLSearchParams): boolean {
  try {
    return asked.has("code") || localStorage.getItem(SESSION_KEY) !== null;
  } catch {
    return false;
  }
}

function takeProblem(asked: URLSearchParams): string | null {
  const problem = asked.get("error_description") ?? asked.get("error");
  if (problem !== null) history.replaceState(history.state, "", location.pathname);
  return problem;
}

export function browserAccount(): AccountPlatform {
  const asked = new URLSearchParams(location.search);
  const problem = takeProblem(asked);
  const signOut = async () => {
    const { error } = await (await cloud()).auth.signOut({ scope: "local" });
    answered({ data: null, error });
  };
  return {
    problem,
    privacyPage: `${import.meta.env.BASE_URL}privacy.html`,
    watch: (changed) => {
      let stop = () => {};
      let stopped = false;
      if (mayBeSignedIn(asked))
        void cloud().then(
          ({ auth }) => {
            if (stopped) return;
            const { data } = auth.onAuthStateChange((_event, session) =>
              changed(session && { id: session.user.id, email: session.user.email ?? "" }),
            );
            stop = () => data.subscription.unsubscribe();
          },
          () => {},
        );
      return () => {
        stopped = true;
        stop();
      };
    },
    signIn: async () => {
      const redirectTo = location.origin + location.pathname;
      const { error } = await (await cloud()).auth.signInWithOAuth({ provider: "google", options: { redirectTo } });
      answered({ data: null, error });
    },
    signOut,
    deleteEverything: async () => {
      answered(await (await cloud()).rpc("delete_my_data"));
      await signOut();
    },
    alone: async (work) => {
      if (!("locks" in navigator)) return work();
      await navigator.locks.request("cubemetrics.sync", { ifAvailable: true }, async (lock) => {
        if (lock) await work();
      });
    },
    newDevice: () => crypto.randomUUID(),
    server,
  };
}
