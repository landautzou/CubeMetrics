export function toggleFullscreen() {
  // Refused (e.g. not allowed in this frame): stay as we are.
  const done = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
  done.catch(() => {});
}
