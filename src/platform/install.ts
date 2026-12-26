export interface InstallOffer {
  ready: () => boolean;
  watch: (changed: () => void) => () => void;
  ask: () => void;
}

interface InstallPrompt extends Event {
  prompt: () => Promise<unknown>;
}

export function browserInstall(): InstallOffer {
  let offer: InstallPrompt | null = null;
  const watching = new Set<() => void>();
  const set = (next: InstallPrompt | null) => {
    offer = next;
    for (const changed of watching) changed();
  };
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    set(event as InstallPrompt);
  });
  window.addEventListener("appinstalled", () => set(null));
  return {
    ready: () => offer !== null,
    watch: (changed) => {
      watching.add(changed);
      return () => void watching.delete(changed);
    },
    ask: () => {
      const asked = offer;
      set(null);
      asked?.prompt().catch(() => {});
    },
  };
}

export function keepOffline() {
  if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
  const register = () => void navigator.serviceWorker.register(`${import.meta.env.BASE_URL}offline.js`).catch(() => {});
  if (document.readyState === "complete") register();
  else window.addEventListener("load", register, { once: true });
}
