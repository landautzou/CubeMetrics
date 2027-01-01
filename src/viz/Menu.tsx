const ICONS = {
  camera: "M3 7h12v10H3zM15 11l6-3.5v9L15 13",
  practice: "M12 21a9 9 0 1 0 0-18a9 9 0 0 0 0 18zM12 16.5a4.5 4.5 0 1 0 0-9a4.5 4.5 0 0 0 0 9zM12 11v2",
  data: "M4 6c0-4 16-4 16 0v12c0 4-16 4-16 0zM4 6c0 4 16 4 16 0M4 12c0 4 16 4 16 0",
  help: "M12 21a9 9 0 1 0 0-18a9 9 0 0 0 0 18zM9 9.5c0-4 6-4 6 0c0 2-3 2.2-3 4.5M12 16.5v1.5",
  settings: "M4 7h9M17 7h3M4 17h3M11 17h9M13 4.5h4v5h-4zM7 14.5h4v5H7z",
  power: "M12 3v9M7 6.5a8 8 0 1 0 10 0",
  aim: "M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5M9 9h6v6H9z",
  graph: "M4 4v16h16M7 15l4-5l3 3l5-7",
  film: "M3 5h18v14H3zM7 5v14M17 5v14M3 9.5h4M3 14.5h4M17 9.5h4M17 14.5h4",
  import: "M12 3v11M7.5 10l4.5 4.5l4.5-4.5M4 15v5h16v-5",
  export: "M12 15V4M7.5 8L12 3.5L16.5 8M4 15v5h16v-5",
  backup: "M4 4h13l3 3v13H4zM8 4v5h7V4M7 20v-7h10v7",
  install: "M4 4h16v11H4zM12 6v6M9.5 9.5l2.5 2.5l2.5-2.5M8 20h8M12 15v5",
  book: "M12 6c-2-2-5-2-8-2v14c3 0 6 0 8 2c2-2 5-2 8-2V4c-3 0-6 0-8 2zM12 6v14",
  account: "M12 12a4 4 0 1 0 0-8a4 4 0 0 0 0 8zM4 20.5c0-7 16-7 16 0",
  shield: "M12 3l8 3v6c0 5-4 8-8 9c-4-1-8-4-8-9V6z",
  closed: "M5 9l7 7l7-7",
  open: "M5 15l7-7l7 7",
} as const;

export type MenuIcon = keyof typeof ICONS;

export interface MenuItem {
  icon: MenuIcon;
  name: string;
  state?: string;
  onPick: () => void;
}

export interface MenuGroup {
  id: string;
  name: string;
  icon: MenuIcon;
  items: MenuItem[];
}

export type MenuEntry = MenuGroup | MenuItem;

const Icon = ({ name }: { name: MenuIcon }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d={ICONS[name]} />
  </svg>
);

export function Menu({
  entries,
  open,
  onOpen,
  onPicked,
  onSettings,
}: {
  entries: MenuEntry[];
  open: string | null;
  onOpen: (id: string | null) => void;
  onPicked: () => void;
  onSettings: () => void;
}) {
  const pick = (action: () => void) => () => {
    onPicked();
    action();
  };
  return (
    <nav className="cm-menu cm-board" aria-label="Menu" onClick={(e) => e.stopPropagation()}>
      {entries.map((group) => {
        if (!("items" in group))
          return (
            <div key={group.name} className="cm-menu-group">
              <button type="button" className="cm-menu-head" onClick={pick(group.onPick)}>
                <Icon name={group.icon} />
                <span>{group.name}</span>
              </button>
            </div>
          );
        const isOpen = group.id === open;
        return (
          <div key={group.id} className="cm-menu-group">
            <button
              type="button"
              className="cm-menu-head"
              aria-expanded={isOpen}
              onClick={() => onOpen(isOpen ? null : group.id)}
            >
              <Icon name={group.icon} />
              <span>{group.name}</span>
              <Icon name={isOpen ? "open" : "closed"} />
            </button>
            {isOpen &&
              group.items.map(({ icon, name, state, onPick }) => (
                <button key={name} type="button" className="cm-menu-item" onClick={pick(onPick)}>
                  <Icon name={icon} />
                  <span>{name}</span> {state && <span className="cm-menu-state">{state}</span>}
                </button>
              ))}
          </div>
        );
      })}
      <button type="button" className="cm-menu-head" onClick={pick(onSettings)}>
        <Icon name="settings" />
        <span>Settings</span>
      </button>
    </nav>
  );
}
