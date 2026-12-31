import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { hasCloud, joinRoom } from "../platform/cloud";
import { openPhoneCamera, stayAwake } from "../platform/phoneCamera";
import { sendToComputer } from "../platform/phoneLink";
import { codeFrom } from "../video/phone";
import { PhonePage, type PhoneDeps } from "./PhonePage";
import "./phone.css";

const deps: PhoneDeps = {
  code: codeFrom(location.hash),
  openCamera: openPhoneCamera,
  send: hasCloud ? (options) => sendToComputer({ ...options, join: joinRoom }) : null,
  stayAwake,
};

window.addEventListener("hashchange", () => location.reload());

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <PhonePage deps={deps} />
  </StrictMode>,
);
