const TABS = [
  ["camera", "Camera"],
  ["hands", "Hands-free"],
] as const;

export function SetupTabs({ open, onOther }: { open: "camera" | "hands"; onOther: () => void }) {
  return (
    <div className="cm-title cm-setup-tabs" role="tablist" aria-label="Set up">
      {TABS.map(([id, name]) => (
        <button
          key={id}
          type="button"
          role="tab"
          aria-selected={id === open}
          onClick={() => {
            if (id !== open) onOther();
          }}
        >
          {name}
        </button>
      ))}
    </div>
  );
}
