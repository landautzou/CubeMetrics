/**
 * Loaded lazily so cubing.js sits in its own chunk. Its scramble worker
 * imports that chunk; if cubing.js shared the entry chunk, the worker would
 * also run the entry file's startup code and crash.
 */
export async function nextScramble(): Promise<string> {
  const { randomScrambleForEvent } = await import("cubing/scramble");
  return (await randomScrambleForEvent("333")).toString();
}
