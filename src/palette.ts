// The tokens as hex, for what can't read tokens.css: a terminal (the paperboat CLI's Ink TUI, paperboat-ui#170). The
// dark theme's values, a terminal being a screen. Imports nothing; test/terminal.test.ts holds each to tokens.css.

/** Each colour's token in tokens.css. */
export const TERMINAL_TOKENS = {
  /** Words, and the mark's big sail (the same paper white). */
  text: "--text-on-screen",
  muted: "--text-on-screen-muted",
  /** The screen's black: the cursor's text. */
  screen: "--surface-screen",
  /** Box lines. */
  line: "--night-500",
  /** The chosen row's band. */
  band: "--night-50",
  /** Red, only for what failed. */
  danger: "--danger-on-screen",
  /** The mark's small sail and hull. */
  shade: "--grey-500",
} as const;

export const TERMINAL: Record<keyof typeof TERMINAL_TOKENS, string> = {
  text: "#f2f2ee",
  muted: "#8a8a84",
  screen: "#050505",
  line: "#6b6b66",
  band: "#2a2a2a",
  danger: "#ff5c4d",
  shade: "#9d9d97",
};

/** Each app's accent in the dark theme (`--accent` with its `data-app`), Paperboat's slate for the platform. */
export const TERMINAL_ACCENTS = {
  paperboat: "#c9c9ce",
  simplicial: "#f3b78b",
  articula: "#abc6ed",
  julix: "#cdbbf6",
  malachite: "#99d0ba",
} as const;
