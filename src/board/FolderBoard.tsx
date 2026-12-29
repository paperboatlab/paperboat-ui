// The Board view: one Board of the folder's in place of the app's work, moved from Julix's client/board/BoardView.tsx
// (julix#224 stages 5 to 7, paperboat-ui#378). Its head: the Boards as tabs when there are several (else its name),
// Arrange, and its ⋯ (New board, Rename…, the app's own, Remove board). Every card has its ×, its pin and its ⋯ on hover
// or focus (Delete removes it too); in Arrange it moves, takes a size, or its corner is dragged to any span. Each change
// is written to the Board's file, and a removal leaves a note to Undo.
//
// While something is dragged out of the app's panel (useBoardDrag.ts), every Board is a tab, with "New board" last:
// passing over one shows it, and letting go on it adds the card there. The Board is a drop target, the cells the card
// will take lit under the pointer; a strip above it cancels. What a card shows is the app's (`face`).
import { type DragEvent, type KeyboardEvent, memo, type ReactNode, useMemo, useState } from "react";
import { commandKey } from "../commands/keys.ts";
import { Key } from "../controls/Key.tsx";
import { kitToast } from "../feedback/catalogue.ts";
import { Icon } from "../icons/Icon.tsx";
import { type MenuEntry, MenuKey } from "../menus/Menu.tsx";
import { tilde } from "../workspace/workspaceModel.ts";
import { ArrangeKey, Board, type BoardDrop } from "./Board.tsx";
import type { BoardFile, KeptCard } from "./boardFile.js";
import { usePinned } from "./boardPins.ts";
import { BoardTabs } from "./BoardTabs.tsx";
import { keptLayout, KIT_SIZE, kitCards, layoutChange } from "./folderBoardModel.ts";
import type { Placed } from "./layout.ts";
import type { FolderBoards } from "./useFolderBoards.ts";
import { composing } from "../controls/composing.ts";

/** "New board"'s tab while dragging (no Board's file can be called this). */
const NEW = "/new";

/** What a card's face is drawn with, beside the card. */
export type CardAt<P> = {
  /** Its name as the Board shows it, told apart from a card of the same name. */
  name: string;
  /** What it keeps of its run: undefined while that is read (or for a card that isn't pinned), null when it is gone. */
  pin: P | null | undefined;
  /** Its cells and the size they read as. */
  place: Placed;
};

export type FolderBoardProps<C extends KeptCard, D, P> = {
  boards: FolderBoards<C, D, P>;
  /** What a card shows, in the kit's Instrument frame. */
  face: (card: C, at: CardAt<P>) => ReactNode;
  /** Whether a card that isn't pinned has a run to keep now. */
  canPin: (card: C) => boolean;
  /** The words of its pin key: what it follows and which run it keeps are the app's to say. `can`: as `canPin`. */
  pinTitle: (card: C, name: string, can: boolean) => string;
  /** The app's own entries in a card's ⋯: before its pin, and before Remove. */
  cardMenu?: (card: C, at: Omit<CardAt<P>, "place">) => { first?: MenuEntry[]; last?: MenuEntry[] };
  /** The app's own entries in the Board's ⋯, after Rename…. */
  boardMenu?: MenuEntry[];
  /** Where the folder's Boards are kept, as the folder says it (".julix/boards"). */
  keptIn: string;
  /** The home folder, said as ~. */
  home?: string;
  /** Said of the Boards of a read-only folder, which the system may clear: how to keep a copy. */
  copyHint?: string;
  /** What going back shows, for the strip's words: a script's name, a model's. */
  backTo: string;
  /** The view's help id. */
  help?: string;
};

/** The Board on view of a folder's (`useFolderBoards`), in the kit's BoardSwitch; nothing while there is none. */
export const FolderBoard = memo(function FolderBoard<C extends KeptCard, D, P>(props: FolderBoardProps<C, D, P>) {
  const { shown } = props.boards;
  return shown ? <Shown {...props} shown={shown} /> : null;
}) as <C extends KeptCard, D, P>(props: FolderBoardProps<C, D, P>) => ReactNode;

function Shown<C extends KeptCard, D, P>({
  boards,
  shown: { file, board },
  face,
  canPin,
  pinTitle,
  cardMenu,
  boardMenu = [],
  keptIn,
  home,
  copyHint,
  backTo,
  help,
}: FolderBoardProps<C, D, P> & { shown: BoardFile<C> }) {
  const { app, cards: is, list, where, unsaved, bad, dragging, undo } = boards;
  const [arrange, setArrange] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const cards = useMemo(() => kitCards(board, is), [board, is]);
  const layout = useMemo(() => keptLayout(board), [board]);
  const pinOf = usePinned(boards.pins, file, board.cards);
  // where this Board's file is, said when it isn't in the folder opened (a read-only example's scratch folder)
  const scratch = where.scratch && tilde(`${where.dir ?? ""}/${file}.toml`, home);
  const ours = (e: DragEvent) => e.dataTransfer.types.includes(is.drag.type);

  /** Ctrl Z (Cmd Z) on the Board: the last card removed from it comes back. */
  const onKey = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key.toLowerCase() !== "z" || !commandKey(e) || e.shiftKey || e.altKey || !undo) return;
    if ((e.target as HTMLElement).closest("input, textarea, select, [contenteditable='true'], [data-own-keys]")) return;
    e.preventDefault();
    undo();
  };

  const more: MenuEntry[] = [
    { id: "board.new", label: "New board", icon: "add", run: () => boards.view(boards.create()) },
    { id: "board.rename", label: "Rename…", icon: "rename", run: () => setRenaming(true) },
    ...boardMenu,
    "-",
    {
      id: "board.remove",
      label: "Remove board",
      icon: "trash",
      disabled: !list.some((b) => b.file === file),
      why: "this Board isn't kept yet",
      run: boards.removeBoard,
    },
  ];

  const target = useMemo<BoardDrop | undefined>(
    () =>
      dragging
        ? {
            accepts: (e) => (e.dataTransfer.types.includes(is.drag.type) ? KIT_SIZE[dragging.size] : null),
            onDrop: ({ col, row }) => dragging.drop(file, { col, row }),
          }
        : undefined,
    [dragging, file, is],
  );
  // while dragging, every Board is a tab (the one shown, even if not yet in a file), and "New board" last
  const spare = boards.spare?.file === file;
  const tabbed = dragging || list.length > 1;
  const tab = (icon: "a-board" | "add", name: string) => (
    <>
      <Icon name={icon} />
      {name}
    </>
  );
  const tabs: { value: string; label: ReactNode; count?: number }[] = [
    ...list,
    ...(!spare && !list.some((b) => b.file === file) ? [{ file, board }] : []),
  ].map((b) => ({ value: b.file, label: tab("a-board", b.board.name), count: b.board.cards.length }));
  if (dragging)
    tabs.push({ value: NEW, label: tab("add", spare ? board.name : "New board"), ...(spare ? { count: 0 } : {}) });
  const onTabs = dragging && {
    onDragOver: (e: DragEvent) => {
      if (!ours(e)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "copy";
    },
    onDrop: (e: DragEvent) => {
      if (!ours(e)) return;
      e.preventDefault();
      dragging.drop(file);
    },
  };

  const finish = (name: string | null) => {
    setRenaming(false);
    if (name !== null) boards.rename(file, name);
  };

  return (
    <section className="panel board-view" data-help={help} aria-label="Board" tabIndex={-1} onKeyDown={onKey}>
      <div className="panel-head board-head">
        {renaming ? (
          <input
            className="well board-name"
            aria-label="The Board's name"
            defaultValue={board.name}
            // biome-ignore lint/a11y/noAutofocus: opened by Rename…, to be typed in
            autoFocus
            onFocus={(e) => e.currentTarget.select()}
            onBlur={(e) => finish(e.currentTarget.value)}
            onKeyDown={(e: KeyboardEvent<HTMLInputElement>) => {
              e.stopPropagation();
              if (composing(e)) return;
              if (e.key === "Enter") finish(e.currentTarget.value);
              if (e.key === "Escape") finish(null);
            }}
          />
        ) : tabbed ? (
          // biome-ignore lint/a11y/noStaticElementInteractions: a drop on a tab adds the card to its Board; the keyboard has no drag
          <span className="board-tabs-drop" {...onTabs}>
            <BoardTabs
              label="Boards"
              value={spare ? NEW : file}
              onChange={(v) => v !== NEW && boards.view(v)}
              onDragOver={dragging ? (v) => dragging.peek(v === NEW ? null : v) : undefined}
              tabs={tabs}
            />
          </span>
        ) : (
          <span className="board-title">
            <Icon name="a-board" />
            <b>{board.name}</b>
            <small>{board.cards.length}</small>
          </span>
        )}
        <span className="tools">
          <ArrangeKey on={arrange} onClick={() => setArrange((a) => !a)} />
          <MenuKey
            size="sm"
            kind="quiet"
            round
            icon="kebab-vertical"
            label="More on this Board"
            menu="Board"
            items={more}
            gap={4}
            align="end"
          />
        </span>
      </div>
      {dragging && <CancelStrip backTo={backTo} ours={ours} onCancel={dragging.cancel} />}
      {scratch && (
        <p className="board-where">
          <Icon name="info" />
          <span>
            This example is read-only, so its Boards are kept in a scratch folder outside it: <code>{scratch}</code>.
            The system may clear it{copyHint ? `; ${copyHint}` : ""}.
          </span>
        </p>
      )}
      {unsaved.has(file) && (
        // the write's note leaves after a while; this says it for as long as the Board isn't written
        <p className="board-unsaved" role="status">
          <Icon name="warning" />
          <span>
            <b>
              {kitToast("kit.msg.board-write-failed", { board: board.name, why: unsaved.get(file) ?? "", app }).title}
            </b>{" "}
            {app} keeps the change and tries again until it is written.
          </span>
        </p>
      )}
      {bad.length > 0 && (
        <ul className="board-bad" aria-label="Files that aren't Boards">
          {bad.map((b) => (
            <li key={b.file} role="alert">
              <Icon name="warning" />
              <span>{kitToast("kit.msg.board-file-bad", { file: b.file, why: b.error, app }).title}</span>
            </li>
          ))}
        </ul>
      )}
      <Board
        touch
        cards={cards}
        layout={layout}
        onLayout={(next) => boards.change(file, layoutChange(board, next))}
        face={(place, { card, name = card.id }) => face(card, { name, pin: pinOf(card), place })}
        tools={(_place, { card, name = card.id }) => {
          const can = !!card.pinned || canPin(card);
          const own = cardMenu?.(card, { name, pin: pinOf(card) });
          return (
            <CardKeys
              name={name}
              pinned={!!card.pinned}
              canPin={can}
              title={pinTitle(card, name, can)}
              first={own?.first}
              last={own?.last}
              onPin={() => void boards.pin(card)}
              onRemove={() => boards.removeCard(card, name)}
            />
          );
        }}
        arrange={arrange}
        tab=""
        onTab={() => {}}
        add={[]}
        removable
        onRemove={({ id, card }) => boards.removeCard(card.card, card.name ?? id)}
        drop={target}
        landed={boards.landed}
        words={{
          hint: "Drag a card to a cell (or focus it and use the arrow keys); pick its size, or drag its corner.",
          reset: "Back to the automatic order",
          given: "The cards are in the automatic order",
        }}
        empty={
          boards.loaded ? (
            <>
              <b>Nothing on this Board yet.</b>
              <br />
              {scratch ? (
                <>Its cards are kept in a scratch folder, in {scratch}.</>
              ) : (
                <>
                  Its cards are kept in the folder, in {keptIn}/{file}.toml.
                </>
              )}
            </>
          ) : (
            <>
              <b>The folder's Boards aren't read yet.</b>
              <br />
              They show here as soon as they are.
            </>
          )
        }
      />
    </section>
  );
}

/** The strip above the Board while dragging: let go over it to cancel (Esc does the same), lit while the drag is on it. */
function CancelStrip({
  backTo,
  ours,
  onCancel,
}: {
  backTo: string;
  ours: (e: DragEvent) => boolean;
  onCancel: () => void;
}) {
  const [on, setOn] = useState(false);
  const over = (e: DragEvent) => {
    if (!ours(e)) return;
    e.preventDefault();
    setOn(true);
  };
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: let go over it to cancel a drag; Esc does the same
    <div
      className={`board-cancel${on ? " over" : ""}`}
      onDragEnter={over}
      onDragOver={over}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOn(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        onCancel();
      }}
    >
      <Icon name="debug-restart" />
      <span>
        Release here, or press <kbd>Esc</kbd>, to cancel and go back to {backTo}
      </span>
    </div>
  );
}

/** A card's own keys, shown with its × on hover or focus: its pin, and its ⋯. */
function CardKeys({
  name,
  pinned,
  canPin,
  title,
  first = [],
  last = [],
  onPin,
  onRemove,
}: {
  name: string;
  pinned: boolean;
  /** There is a run to keep now, or the card is pinned. */
  canPin: boolean;
  /** The pin's words. */
  title: string;
  first?: MenuEntry[];
  last?: MenuEntry[];
  onPin: () => void;
  onRemove: () => void;
}) {
  const items: MenuEntry[] = [
    ...first,
    {
      id: "card.pin",
      label: pinned ? "Unpin" : "Pin this run",
      icon: "pin",
      disabled: !canPin,
      why: "it has nothing to show now",
      run: onPin,
    },
    ...last,
    "-",
    { id: "card.remove", label: "Remove", icon: "trash", meta: "Delete", run: onRemove },
  ];
  return (
    <>
      <Key
        size="sm"
        kind="quiet"
        round
        icon="pin"
        className={`board-pin${pinned ? " on" : ""}`}
        label={title}
        aria-pressed={pinned}
        disabled={!canPin}
        onClick={onPin}
      />
      <MenuKey
        size="sm"
        kind="quiet"
        round
        icon="kebab-vertical"
        label={`More on ${name}`}
        menu={name}
        items={items}
        gap={4}
        align="end"
      />
    </>
  );
}

/** The run a pinned card keeps, for its caption: the pin and its words ("14:02", "Run 3"). */
export function PinnedRun({ children, title }: { children: ReactNode; title?: string }) {
  return (
    <span className="board-pinned" title={title}>
      <Icon name="pin" />
      {children}
    </span>
  );
}

/** The Board key at the end of an app's bar: the Board used last in place of the work, and back. `back`: what going
 *  back shows ("the script"); `keys`: its shortcut, as the app's command has it. */
export function BoardKey({
  on,
  onToggle,
  back,
  keys,
}: {
  on: boolean;
  onToggle: () => void;
  back: string;
  keys?: string;
}) {
  const does = on ? `Back to ${back}` : "Board";
  return (
    <Key
      size="sm"
      kind="quiet"
      icon="a-board"
      className="board-key"
      aria-pressed={on}
      title={keys ? `${does} (${keys})` : does}
      onClick={onToggle}
    >
      <span className="bar-label">Board</span>
    </Key>
  );
}
