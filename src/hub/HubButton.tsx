// Top-bar Hub pill (Launcher and shared app bars): centered 28px pill showing the connected hub
// (or "connect"), local missing-folder warning or remote availability status after a hairline divider,
// and a hover/focus peek of recently connected hubs.
import { useEffect, useId, useRef, useState, type CSSProperties, type FocusEvent, type KeyboardEvent } from "react";
import { useInWindow } from "../dialogs/inWindow.ts";
import { Icon } from "../icons/Icon.tsx";
import { Spinner } from "../icons/Spinner.tsx";
import { shortWhen } from "../values/when.ts";
import {
  describeHubButton,
  hubTrouble,
  MISSING_FOLDER,
  recentHubPlaceLabel,
  type Hub,
  type RecentHubItem,
} from "./hubModel.ts";

/** Props for HubButton. */
export type HubButtonProps = {
  /** Currently connected hub, or null/undefined when disconnected. */
  hub?: Hub | null;
  /** Say the hub can't be used (defaults to what the hub says: `missing`, `notHub` or `problem`). The words are the hub's own
   *  ("isn't a hub", the problem), else "can't find the folder". */
  missing?: boolean;
  /** Recently connected hubs listed in the hover/focus peek popover. */
  recentHubs?: readonly RecentHubItem[];
  /** Whether the Hub Manager surface the pill opens is open, which the pill says to a screen reader (`aria-expanded`);
   *  while it is, no peek popover and no focus restore peek. Left out: the pill opens none. */
  managerOpen?: boolean;
  /** Reference time for relative formatting of recent connections. */
  now?: Date;
  /** The page is a server hub's own, in a browser: its pill says the name only, not "· server". */
  nameOnly?: boolean;
  /** Invoked when the pill is clicked. */
  onClick?: () => void;
  /** Optional callback when a recent hub in the peek popover is chosen. */
  onSelectRecent?: (hub: RecentHubItem) => void;
  /** Its place among the app's parts of the bar that fold before the kit's icons only (`data-bar-fold`, useBarFit): the
   *  place or address goes first, then the name gives up its width; the glyph and a status stay. */
  barFold?: number;
  className?: string;
};

/**
 * Top-bar Hub pill: `<Icon name="hub" />` + `connect` | `<name> · local` | `<name> · server` |
 * `<name> · <address> | <status>`,
 * with local missing-folder warning state, narrow-viewport address truncation, and a hover/focus
 * "Recently connected hubs" peek popover.
 */
export function HubButton({
  hub,
  missing,
  recentHubs = [],
  managerOpen,
  now,
  nameOnly,
  onClick,
  onSelectRecent,
  barFold,
  className = "",
}: HubButtonProps) {
  const [peekOpen, setPeekOpen] = useState(false);
  const [suppressed, setSuppressed] = useState(false);
  const peekId = useId();
  const wrapRef = useRef<HTMLSpanElement>(null);
  const peekRef = useRef<HTMLElement>(null);
  const prevManagerOpenRef = useRef(managerOpen);
  const suppressFocusRef = useRef(false);

  // Set synchronously during render so focus restoration inside a closing dialog's unmount cleanup
  // (which runs before HubButton's effects) does not re-open the focus-triggered peek.
  if (prevManagerOpenRef.current && !managerOpen) {
    suppressFocusRef.current = true;
  }
  prevManagerOpenRef.current = managerOpen;

  const model = describeHubButton(hub, missing);
  const showPeek = peekOpen && !managerOpen && !suppressed && recentHubs.length > 0;

  useEffect(() => {
    if (managerOpen) {
      setPeekOpen(false);
      return;
    }
    if (suppressFocusRef.current) {
      setSuppressed(true);
      setPeekOpen(false);
    }
  }, [managerOpen]);

  useInWindow(peekRef, "title", showPeek);

  const handleMouseEnter = () => {
    if (!managerOpen && !suppressed && !suppressFocusRef.current && recentHubs.length > 0) setPeekOpen(true);
  };

  const handleMouseLeave = () => {
    setPeekOpen(false);
    if (!managerOpen) {
      setSuppressed(false);
      suppressFocusRef.current = false;
    }
  };

  const handleFocus = () => {
    if (suppressFocusRef.current) {
      suppressFocusRef.current = false;
      setSuppressed(true);
      setPeekOpen(false);
      return;
    }
    if (!managerOpen && !suppressed && recentHubs.length > 0) setPeekOpen(true);
  };

  const handleBlur = (e: FocusEvent<HTMLSpanElement>) => {
    const next = e.relatedTarget as Node | null;
    if (next && wrapRef.current?.contains(next)) return;
    setPeekOpen(false);
    if (!managerOpen) {
      setSuppressed(false);
      suppressFocusRef.current = false;
    }
  };

  // Escape is the peek's only while the focus is in the pill or its peek (a key goes to the focused element and
  // bubbles up to here); with the focus elsewhere it is the page's, whatever the pointer rests on.
  const handleKeyDown = (e: KeyboardEvent<HTMLSpanElement>) => {
    if (e.key === "Escape" && showPeek) {
      e.preventDefault();
      e.stopPropagation();
      setSuppressed(true);
      setPeekOpen(false);
    }
  };

  const handlePillClick = () => {
    setSuppressed(true);
    setPeekOpen(false);
    onClick?.();
  };

  const handleRecentClick = (item: RecentHubItem) => {
    setSuppressed(true);
    setPeekOpen(false);
    onSelectRecent?.(item);
  };

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: wrapper coordinates hover/focus peek and Escape dismissal across trigger and popover
    <span
      ref={wrapRef}
      className={`pb-hub-pill-wrap${className ? ` ${className}` : ""}`}
      data-bar-fold={barFold}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      onFocus={handleFocus}
      onBlur={handleBlur}
      onKeyDown={handleKeyDown}
    >
      <button
        type="button"
        className={`pb-hub-pill is-${model.kind}${model.status ? ` status-${model.status}` : ""}${model.missing ? " is-missing" : ""}`}
        aria-label={model.title}
        title={model.title}
        aria-expanded={managerOpen}
        // the recent hubs while they show: tied to the pill, and named after it
        aria-controls={showPeek ? peekId : undefined}
        aria-describedby={showPeek ? `${peekId}-head` : undefined}
        onClick={handlePillClick}
      >
        <Icon name="hub" className="pb-hub-pill-icon" />
        {!model.connected ? (
          <span className="pb-hub-pill-connect">connect</span>
        ) : model.kind === "server" ? (
          <>
            <span className="pb-hub-pill-name">{model.name}</span>
            {!nameOnly && (
              <>
                <span className="pb-hub-pill-sep" aria-hidden="true">
                  ·
                </span>
                <span className="pb-hub-pill-place">{model.placeLabel}</span>
              </>
            )}
            {model.status !== "available" && (
              <>
                <span className="pb-hub-pill-divider" aria-hidden="true" />
                <span className={`pb-hub-pill-status is-${model.status}`}>
                  {model.status === "connecting" ? <Spinner size={12} /> : <span className="pb-hub-pill-bad">!</span>}
                  <span>{model.status}</span>
                </span>
              </>
            )}
          </>
        ) : model.kind === "local" ? (
          <>
            {/* its first letters always show, however little room a missing folder's words leave */}
            <span
              className="pb-hub-pill-name"
              style={
                model.missing
                  ? ({ "--least": `${Math.min(5, model.name?.length ?? 0)}ch` } as CSSProperties)
                  : undefined
              }
            >
              {model.name}
            </span>
            <span className="pb-hub-pill-sep" aria-hidden="true">
              ·
            </span>
            <span className="pb-hub-pill-place">{model.placeLabel}</span>
            {model.missing && (
              <>
                <span className="pb-hub-pill-divider" aria-hidden="true" />
                <span className="pb-hub-pill-status is-missing">
                  <Icon name="warning" />
                  <span>{(hub && hubTrouble(hub)) || MISSING_FOLDER}</span>
                </span>
              </>
            )}
          </>
        ) : (
          <>
            <span className="pb-hub-pill-name">{model.name}</span>
            {model.address && (
              <>
                <span className="pb-hub-pill-sep" aria-hidden="true">
                  ·
                </span>
                <span className="pb-hub-pill-address">{model.address}</span>
              </>
            )}
            <span className="pb-hub-pill-divider" aria-hidden="true" />
            <span className={`pb-hub-pill-status is-${model.status}`}>
              {model.status === "connecting" && <Spinner size={12} />}
              {model.status === "unavailable" && (
                <span className="pb-hub-pill-bad" aria-hidden="true">
                  !
                </span>
              )}
              {model.status === "available" && <span className="pb-hub-pill-dot" aria-hidden="true" />}
              <span>{model.status}</span>
            </span>
          </>
        )}
      </button>

      {showPeek && (
        <section ref={peekRef} id={peekId} className="popover pb-hub-peek" aria-label="Recently connected hubs">
          <div className="pb-hub-peek-head">
            <b id={`${peekId}-head`}>Recently connected hubs</b>
          </div>
          <ul className="pb-hub-peek-list">
            {recentHubs.map((item) => {
              const place = recentHubPlaceLabel(item);
              const recency = item.connectedAt === undefined ? "" : shortWhen(item.connectedAt, { now });
              const content = (
                <>
                  <Icon name="hub" className="pb-hub-peek-icon" />
                  <span className="pb-hub-peek-main">
                    <span className="pb-hub-peek-name">{item.name}</span>
                    <span className="pb-hub-peek-sep" aria-hidden="true">
                      ·
                    </span>
                    <span className="pb-hub-peek-place">{place}</span>
                  </span>
                  {recency && <span className="pb-hub-peek-when">{recency}</span>}
                </>
              );
              return (
                <li key={item.id} className="pb-hub-peek-item">
                  {onSelectRecent ? (
                    <button
                      type="button"
                      className="pb-hub-peek-row is-interactive"
                      title={`${item.name} · ${place}`}
                      onClick={() => handleRecentClick(item)}
                    >
                      {content}
                    </button>
                  ) : (
                    <div className="pb-hub-peek-row" title={`${item.name} · ${place}`}>
                      {content}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </span>
  );
}
