import { followScramble, type ScrambleState } from "../tracking/follow";
import type { FromFollow, ToFollow } from "./followProtocol";

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<ToFollow>) => void) | null;
  postMessage: (message: FromFollow) => void;
};

let scramble = "";
let follower: ReturnType<typeof followScramble> | null = null;

scope.onmessage = ({ data }) => {
  try {
    if (data.type === "start") {
      follower = null;
      scramble = data.scramble;
      follower = followScramble(scramble);
      return;
    }
    if (!follower) return;
    let state: ScrambleState | null = null;
    for (const reading of data.readings) state = follower.push(reading);
    if (state) scope.postMessage({ type: "scramble", scramble, state });
  } catch (error) {
    follower = null;
    scope.postMessage({ type: "failed", scramble, reason: error instanceof Error ? error.message : String(error) });
  }
};
