import { startAnalysis } from "./analyse";
import type { FromSearch, ToSearch } from "./protocol";

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<ToSearch>) => void) | null;
  postMessage: (message: FromSearch) => void;
};

let analysis: ReturnType<typeof startAnalysis> | null = null;

scope.onmessage = ({ data }) => {
  try {
    if (data.type === "start") analysis = startAnalysis(data.scramble, data.kit);
    else if (!analysis) throw new Error("The turn search got readings before a scramble.");
    else if (data.type === "readings") {
      for (const reading of data.readings) analysis.push(reading);
      scope.postMessage({ type: "cube", moves: analysis.cube() });
    } else {
      const ending = analysis.ending(data.stop);
      scope.postMessage({ type: "ending", ending });
      scope.postMessage({ type: "analysed", result: analysis.finish(data.start, ending) });
      analysis = null;
    }
  } catch (error) {
    scope.postMessage({ type: "failed", reason: error instanceof Error ? error.message : String(error) });
  }
};
