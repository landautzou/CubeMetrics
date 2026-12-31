import type { SupabaseClient } from "@supabase/supabase-js";

const { VITE_SUPABASE_URL: url, VITE_SUPABASE_KEY: key } = import.meta.env;

export const hasCloud = Boolean(url && key);

export const SESSION_KEY = "cubemetrics.account";

let client: Promise<SupabaseClient> | null = null;

export function cloud(): Promise<SupabaseClient> {
  if (!url || !key) return Promise.reject(new Error("this copy of CubeMetrics has no server."));
  return (client ??= import("@supabase/supabase-js").then(({ createClient }) =>
    createClient(url, key, { auth: { flowType: "pkce", storageKey: SESSION_KEY } }),
  ));
}

export interface Room {
  say: (message: object) => void;
  leave: () => void;
}

export type JoinRoom = (name: string, heard: (message: unknown) => void) => Promise<Room>;

const MESSAGE = "message";

export const joinRoom: JoinRoom = async (name, heard) => {
  const supabase = await cloud();
  const channel = supabase.channel(name, { config: { broadcast: { self: false } } });
  channel.on("broadcast", { event: MESSAGE }, ({ payload }) => heard(payload));
  const leave = () => void supabase.removeChannel(channel);
  await new Promise<void>((resolve, reject) => {
    channel.subscribe((status) => {
      if (status === "SUBSCRIBED") resolve();
      else if (status !== "CLOSED") reject(new Error("the server that connects the phone could not be reached."));
    });
  }).catch((error: unknown) => {
    leave();
    throw error;
  });
  return { say: (payload) => void channel.send({ type: "broadcast", event: MESSAGE, payload }), leave };
};
