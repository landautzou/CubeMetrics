import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App, type AppDeps } from "./app/App";
import "./app/app.css";
import { browserStorage } from "./platform/storage";
import { download } from "./platform/download";
import { nextScramble } from "./platform/scrambles";
import { speak } from "./platform/speech";
import { toggleFullscreen } from "./platform/fullscreen";

const deps: AppDeps = {
  now: () => performance.now(),
  nextScramble,
  storage: browserStorage(),
  speak,
  download,
  clipboard: (text) => navigator.clipboard.writeText(text),
  openUrl: (url) => void window.open(url, "_blank", "noopener"),
  confirm: (message) => window.confirm(message),
  toggleFullscreen,
  today: () => new Date(),
};

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App deps={deps} />
  </StrictMode>,
);
