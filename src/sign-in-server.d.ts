// The types of sign-in-server.js (`@paperboatlab/ui/sign-in-server`): server code, Node only, in plain JavaScript.
/// <reference types="node" />

/** Theme mode for the standalone sign-in page: `"auto"` follows `prefers-color-scheme`. */
export type SignInTheme = "auto" | "light" | "dark";

/** Shared document and asset options for the Paperboat Launcher sign-in and status cards. */
export type SignInShellOptions = {
  /** Document `<html lang>` attribute (defaults to `"en"`). */
  lang?: string;
  /** Theme mode: `"auto"` (default) follows `prefers-color-scheme`; `"light"` or `"dark"` pins one. */
  theme?: SignInTheme;
  /** Built app directory checked first for `fonts/` and `marks/paperboat/horizontal.svg` before falling back to the kit's `src/`. */
  assetsDir?: string;
};

/** Options for rendering a self-contained developer-code sign-in template (`renderSignInTemplate`). */
export type SignInTemplateOptions = SignInShellOptions & {
  /** Form POST target path: must be a same-origin path starting with `/` (defaults to `"/share/sign-in"`). */
  action?: string;
  /** Introductory line above the form, or `""` to omit (defaults to `"Enter the developer code for this shared hub."`). */
  intro?: string;
  /** Label for the developer code input (defaults to `"Code"`). */
  codeLabel?: string;
  /** Label for the display name input (defaults to `"Your name"`). */
  nameLabel?: string;
  /** Submit button label (defaults to `"Continue"`). */
  submitLabel?: string;
  /** Set `true` when served over HTTPS/TLS to omit the default unencrypted-connection notice. */
  encrypted?: boolean;
  /** Footer notice below the form, or `""` to omit (overrides `encrypted` when explicitly set). */
  notice?: string;
  /** Maximum character length for the display name input (positive integer, defaults to `60`). */
  nameMaxLength?: number;
};

/** Options for rendering a self-contained developer-code sign-in page (`renderSignInPage`). Never accepts a code value. */
export type SignInPageOptions = SignInTemplateOptions & {
  /** Shared hub display name rendered prominently below the Paperboat wordmark as escaped text. */
  hubName?: string;
  /** Document `<title>` override (defaults to `"<hubName> — Paperboat"` or `"Paperboat"`). */
  title?: string;
  /** Preserved display name from a previous attempt (escaped into `#name`'s `value`). */
  displayName?: string;
  /** Validation or authentication error shown under the developer code field (`role="alert"`). */
  codeError?: string;
  /** Validation error shown under the display name field (`role="alert"`). */
  nameError?: string;
  /** Same-origin relative path/query preserved across sign-in via a hidden form field (never shown visibly). */
  next?: string;
  /** Alias for `next` (same-origin relative path/query starting with `/`). */
  returnTo?: string;
  /** Name attribute of the hidden return-link field when `next`/`returnTo` is set (defaults to `"next"`). */
  returnField?: string;
};

/** Options for rendering a self-contained status/unavailable card (`renderSignInStatusPage`). */
export type SignInStatusPageOptions = SignInShellOptions & {
  /** Optional shared hub display name rendered below the Paperboat wordmark as escaped text. */
  hubName?: string;
  /** Document `<title>` override (defaults to `"<hubName> — Paperboat"` or `"Paperboat"`). */
  title?: string;
  /** Plain-text message shown in the card body. */
  message: string;
  /** Optional link action button at the bottom of the card (`href` must be a same-origin path starting with `/`). */
  action?: { label: string; href: string };
};

/** Extra response header options for `signInHeaders` and `sendSignIn*Page`. */
export type SignInHeaderOptions = {
  /** Seconds until the next attempt is checked (`Retry-After`), omitted unless > 0. */
  retryAfter?: number;
  /** Additional HTTP response headers merged onto the security defaults. */
  headers?: Record<string, string>;
};

/** Options for writing a sign-in page to a Node `http.ServerResponse` (`sendSignInPage`). */
export type SendSignInPageOptions = SignInPageOptions &
  SignInHeaderOptions & {
    /** HTTP status code (defaults to `401`). */
    status?: number;
  };

/** Options for writing a status card to a Node `http.ServerResponse` (`sendSignInStatusPage`). */
export type SendSignInStatusPageOptions = SignInStatusPageOptions &
  SignInHeaderOptions & {
    /** HTTP status code (defaults to `503`). */
    status?: number;
  };

/** Default form submission path (`"/share/sign-in"`). */
export declare const SIGN_IN_PATH: "/share/sign-in";

/** Content-Security-Policy header for self-contained sign-in responses. */
export declare const SIGN_IN_CSP: string;

/** Placeholder markers emitted by `renderSignInTemplate`. */
export declare const SIGN_IN_PLACEHOLDERS: Readonly<{
  title: "{{PB_TITLE}}";
  hubName: "{{PB_HUB_NAME}}";
  returnToField: "{{PB_RETURN_TO_FIELD}}";
  codeAttrs: "{{PB_CODE_ATTRS}}";
  codeError: "{{PB_CODE_ERROR}}";
  nameValue: "{{PB_NAME_VALUE}}";
  nameAttrs: "{{PB_NAME_ATTRS}}";
  nameError: "{{PB_NAME_ERROR}}";
}>;

/** Template output returned by `renderSignInTemplate`. */
export type SignInTemplate = {
  html: string;
  csp: string;
  placeholders: typeof SIGN_IN_PLACEHOLDERS;
};

/** Build security headers for the self-contained sign-in or status page. */
export declare function signInHeaders(options?: SignInHeaderOptions): Record<string, string>;

/** Render a self-contained Paperboat Launcher developer-code sign-in HTML template with `SIGN_IN_PLACEHOLDERS`. */
export declare function renderSignInTemplate(options?: SignInTemplateOptions): SignInTemplate;

/** Render the complete self-contained Paperboat Launcher developer-code sign-in HTML document (Node/SSR-safe). */
export declare function renderSignInPage(options?: SignInPageOptions): string;

/** Render a complete self-contained Paperboat Launcher status card HTML document (Node/SSR-safe). */
export declare function renderSignInStatusPage(options: SignInStatusPageOptions): string;

/** Write the self-contained developer-code sign-in page to a Node HTTP response (default status 401). */
export declare function sendSignInPage(res: import("node:http").ServerResponse, options?: SendSignInPageOptions): void;

/** Write a self-contained status card to a Node HTTP response (default status 503). */
export declare function sendSignInStatusPage(
  res: import("node:http").ServerResponse,
  options: SendSignInStatusPageOptions,
): void;
