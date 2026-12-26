import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./app/App";
import "./app/app.css";
import { createBrowserPlatform } from "./platform/browser";
import { keepOffline } from "./platform/install";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App deps={createBrowserPlatform()} />
  </StrictMode>,
);
keepOffline();
