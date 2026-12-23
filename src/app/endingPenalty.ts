import type { Fault } from "../analysis/session";
import type { Penalty } from "../stats/stats";

const CHANGE = "If that is wrong, click the solve to change it.";

export function penaltyFor({ was, ending }: Fault, time: string): { penalty: Penalty; text: string | null } {
  if (was === "DNF") return { penalty: "DNF", text: null };
  if (ending === "unsure") return { penalty: was, text: "Couldn't tell if this was solved" };
  if (ending === "DNF")
    return {
      penalty: "DNF",
      text: `${time} is now a DNF: the cube was more than one turn from solved when the timer stopped. ${CHANGE}`,
    };
  if (was === "+2")
    return {
      penalty: "+2",
      text: `${time} already had a +2, and the cube was also one turn from solved when the timer stopped. The rules add both, but only one +2 can be kept here.`,
    };
  return {
    penalty: "+2",
    text: `${time} is now a +2: the cube was one turn from solved when the timer stopped. ${CHANGE}`,
  };
}
