import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { byMenu, isEnabled, type Command, type Menu } from "../commands/commands.ts";
import { commandsHeld } from "./holdKeys.ts";
import { dialogOpen } from "../dialogs/modal.ts";

type MenuId = string;
import { useDismiss } from "../dialogs/dismiss.tsx";
import { useInWindow } from "../dialogs/inWindow.ts";
import { Icon } from "../icons/Icon.tsx";
import { itemSide, MenuKey, SubMenu, type MenuEntry } from "./Menu.tsx";

/**
 * The menu bar (#78): one menu per `MenuId` that has commands. An ARIA menubar: Tab enters it once,
 * ←/→ move between menus, ↓ or Enter opens one, ↑/↓ move in it, Esc closes. Disabled items stay and say
 * why in their tooltip. Keys here are the menu's own, never forwarded to the station (`data-own-keys`).
 *
 * In a bar too narrow for its keys (useBarFit, `data-fit` on the bar) the menus become one Menu key, each menu a submenu
 * of it; Alt alone or F10 then opens it, its first item focused.
 */
export function MenuBar({
  commands,
  menus: own,
  groupTitles = {},
  menuLabels,
}: {
  commands: Command[];
  /** The app's menus, in order (File, Edit, View…). */
  menus: Menu[];
  /** A heading above a group of items, where the group needs one ("Theme"). */
  groupTitles?: Record<string, string>;
  menuLabels?: Partial<Record<MenuId, string>>;
}) {
  const menus = byMenu(commands, own);
  const [open, setOpen] = useState<MenuId | null>(null);
  const [rover, setRover] = useState(0); // the one title Tab lands on
  const root = useRef<HTMLDivElement>(null);
  const shown = useRef<HTMLDivElement>(null); // the open menu
  useInWindow(shown, "title", open);
  const focusFirst = useRef(false); // opened with the keyboard: move into the menu

  const titles = () => [...(root.current?.querySelectorAll<HTMLButtonElement>(".menu-title") ?? [])];
  // the enabled items of the menu the focus is in (a submenu's own, or the open menu's)
  const items = () => {
    const here =
      (document.activeElement as HTMLElement | null)?.closest(".menu") ??
      root.current?.querySelector(".menu-wrap > .menu");
    return [...(here?.querySelectorAll<HTMLElement>('.menu-item:not([aria-disabled="true"])') ?? [])].filter(
      (i) => i.closest(".menu") === here,
    );
  };

  useEffect(() => {
    if (open && focusFirst.current) {
      focusFirst.current = false;
      items()[0]?.focus();
    }
  }, [open]);

  // A press outside closes.
  useDismiss(
    root,
    (reason) => {
      setOpen(null);
      if (reason === "escape") titles()[menus.findIndex((m) => m.id === open)]?.focus();
    },
    { enabled: open !== null },
  );

  const openMenu = (id: MenuId, byKey: boolean) => {
    focusFirst.current = byKey;
    setOpen(id);
  };

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const ids = menus.map((m) => m.id);
    const target = e.target as HTMLElement;
    const onTitle = target.classList.contains("menu-title");
    const here = onTitle ? (target.dataset.menu as MenuId) : open;
    if (!here) return;
    const step = (d: number) => {
      const list = items();
      const i = list.indexOf(document.activeElement as HTMLElement);
      list[(i + d + list.length) % list.length]?.focus();
    };
    switch (e.key) {
      case "ArrowRight":
      case "ArrowLeft": {
        e.preventDefault();
        const next = ids[(ids.indexOf(here) + (e.key === "ArrowRight" ? 1 : -1) + ids.length) % ids.length];
        if (open) openMenu(next, true);
        else titles()[ids.indexOf(next)]?.focus();
        break;
      }
      case "ArrowDown":
        e.preventDefault();
        if (onTitle) openMenu(here, true);
        else step(1);
        break;
      case "ArrowUp":
        e.preventDefault();
        if (onTitle) openMenu(here, true);
        else step(-1);
        break;
      case "Home":
      case "End":
        if (open && !onTitle) {
          e.preventDefault();
          const list = items();
          list[e.key === "Home" ? 0 : list.length - 1]?.focus();
        }
        break;
      case "Tab":
        setOpen(null);
        break;
    }
  };

  const pick = (run: () => void) => {
    setOpen(null);
    (document.activeElement as HTMLElement | null)?.blur(); // the keys go back to the page
    run();
  };
  const activate = (c: Command) => !commandsHeld() && isEnabled(c) && pick(c.run);

  return (
    <>
      <div className="menubar" role="menubar" aria-label="Menus" data-own-keys ref={root} onKeyDown={onKey}>
        {menus.map((m, i) => (
          <div className="menu-wrap" key={m.id}>
            <button
              className="menu-title"
              role="menuitem"
              aria-haspopup="menu"
              aria-expanded={open === m.id}
              data-menu={m.id}
              tabIndex={i === rover ? 0 : -1}
              onFocus={() => setRover(i)}
              onClick={(e) => (open === m.id ? setOpen(null) : openMenu(m.id, e.detail === 0))}
              onPointerEnter={() => open && open !== m.id && setOpen(m.id)}
            >
              {menuLabels?.[m.id] ?? m.label}
            </button>
            {open === m.id && (
              <div ref={shown} className="menu" role="menu" aria-label={m.label}>
                {m.items.map((c, j) => {
                  const first = j === 0 || m.items[j - 1].group !== c.group;
                  const on = isEnabled(c);
                  const radio = c.group in groupTitles;
                  const slot = m.items.some((x) => x.checked !== undefined);
                  const icon = c.icon ? (
                    <Icon name={c.icon} size={14} />
                  ) : (
                    m.items.some((x) => x.icon) && <span className="menu-icon-slot" />
                  );
                  return (
                    <div key={c.id} role="none">
                      {first && j > 0 && <hr />}
                      {first && groupTitles[c.group] && (
                        <div className="menu-note" role="presentation">
                          {groupTitles[c.group]}
                        </div>
                      )}
                      {c.sub ? (
                        <SubMenu label={c.label} icon={icon} slot={slot} items={c.sub} onPick={pick} />
                      ) : (
                        <button
                          className="menu-item"
                          role={c.checked === undefined ? "menuitem" : radio ? "menuitemradio" : "menuitemcheckbox"}
                          aria-checked={c.checked}
                          aria-disabled={on ? undefined : true}
                          tabIndex={-1}
                          title={on ? undefined : c.why}
                          onClick={() => activate(c)}
                        >
                          <span className="menu-label">
                            {slot && <Icon name="chosen" className="check" size={14} />}
                            {icon}
                            {c.label}
                          </span>
                          <span className="menu-side">
                            {c.meta && c.shortcut && <span className="menu-meta">{c.meta}</span>}
                            {itemSide({ ...c, disabled: !on })}
                          </span>
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ))}
      </div>
      <MenusKey menus={menus} groupTitles={groupTitles} menuLabels={menuLabels} />
    </>
  );
}

/** The menus as one menu's entries, each menu a submenu of its items in their groups (a group's title over it). */
export function menuEntries(
  menus: { id: string; label: string; items: Command[] }[],
  groupTitles: Record<string, string> = {},
  menuLabels?: Record<string, string | undefined>,
): MenuEntry[] {
  return menus.map((m) => ({
    id: `menu.${m.id}`,
    label: menuLabels?.[m.id] ?? m.label,
    run: () => {},
    sub: m.items.flatMap((c, j): MenuEntry[] => {
      const first = j === 0 || m.items[j - 1].group !== c.group;
      const on = isEnabled(c);
      return [
        ...(first && j > 0 ? ["-" as const] : []),
        ...(first && groupTitles[c.group] ? [{ note: groupTitles[c.group] }] : []),
        {
          id: c.id,
          label: c.label,
          icon: c.icon,
          shortcut: c.shortcut,
          checked: c.checked,
          meta: c.meta,
          disabled: !on,
          why: c.why,
          sub: c.sub,
          run: c.run,
        },
      ];
    }),
  }));
}

/** The folded menus' key (shown only in a fitted bar, ui.css), and Alt alone or F10 to open it while it shows. */
function MenusKey({
  menus,
  groupTitles,
  menuLabels,
}: {
  menus: { id: string; label: string; items: Command[] }[];
  groupTitles: Record<string, string>;
  menuLabels?: Record<string, string | undefined>;
}) {
  const wrap = useRef<HTMLSpanElement>(null);
  const [, read] = useState(0); // the items again as it opens: a command's `enabled` is read then
  useEffect(() => {
    const key = () => wrap.current?.querySelector<HTMLButtonElement>("button");
    const open = () => {
      const k = key();
      if (
        dialogOpen() ||
        !k ||
        !(k.checkVisibility?.() ?? k.offsetParent !== null) ||
        k.getAttribute("aria-expanded") === "true"
      )
        return false;
      k.focus();
      k.click(); // a click with no pointer: the menu opens with its first item focused (MenuKey)
      return true;
    };
    let alone = false; // Alt went down with nothing else
    const down = (e: globalThis.KeyboardEvent) => {
      alone = e.key === "Alt" && !e.repeat && !e.ctrlKey && !e.shiftKey && !e.metaKey;
      // F10 after the page has had it: an app's own F10 (Julix's Step over, while paused) keeps it
      if (e.key === "F10" && !e.ctrlKey && !e.altKey && !e.shiftKey && !e.metaKey && !e.repeat)
        setTimeout(() => {
          if (!e.defaultPrevented) open();
        });
    };
    const up = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Alt" && alone && !e.defaultPrevented && open()) e.preventDefault();
      alone = false;
    };
    const cancel = () => {
      alone = false;
    };
    addEventListener("keydown", down);
    addEventListener("keyup", up);
    addEventListener("pointerdown", cancel, true);
    addEventListener("blur", cancel);
    return () => {
      removeEventListener("keydown", down);
      removeEventListener("keyup", up);
      removeEventListener("pointerdown", cancel, true);
      removeEventListener("blur", cancel);
    };
  }, []);
  return (
    <span ref={wrap} className="menubar-key">
      <MenuKey
        menu="Menu"
        round
        icon="menu"
        label="Menu"
        data-tip="Menu"
        data-tip-keys="Alt"
        aria-keyshortcuts="Alt F10"
        align="start"
        onClick={() => read((n) => n + 1)}
        items={menuEntries(menus, groupTitles, menuLabels)}
      />
    </span>
  );
}
