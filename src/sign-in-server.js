// Server code, Node only, in plain JavaScript (its types are sign-in-server.d.ts): no React, no DOM, never imported
// by a browser page (`@paperboatlab/ui/sign-in-server`). Renders the self-contained Paperboat Launcher developer-code
// sign-in page (and companion status card) shared across hubs and apps:
// - Paperboat Launcher visual identity (horizontal sail + lowercase `paperboat` wordmark, slate light/dark tokens);
// - shows only the intended shared hub's escaped display name before sign-in (never paths, files, contents or people);
// - no <script>, no inline event handlers, and no external network requests (fonts and wordmark SVG are inlined);
// - strictly presentation: authentication, verification, cookies, rate limits and sessions stay in the server.
import fs from "node:fs";
import path from "node:path";

const KIT_SRC = import.meta.dirname;

/** Default form submission path for developer-code sign-in. */
export const SIGN_IN_PATH = "/share/sign-in";

/** Content-Security-Policy for the self-contained sign-in page: no scripts, no framing, only inline style and data: assets. */
export const SIGN_IN_CSP =
  "default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; form-action 'self'; frame-ancestors 'none'; base-uri 'none'";

/** Placeholder markers emitted by `renderSignInTemplate` for non-Node servers that substitute per-request values. */
export const SIGN_IN_PLACEHOLDERS = Object.freeze({
  title: "{{PB_TITLE}}",
  hubName: "{{PB_HUB_NAME}}",
  returnToField: "{{PB_RETURN_TO_FIELD}}",
  codeAttrs: "{{PB_CODE_ATTRS}}",
  codeError: "{{PB_CODE_ERROR}}",
  nameValue: "{{PB_NAME_VALUE}}",
  nameAttrs: "{{PB_NAME_ATTRS}}",
  nameError: "{{PB_NAME_ERROR}}",
});

const PLACEHOLDER_RE =
  /\{\{PB_(?:TITLE|HUB_NAME|RETURN_TO_FIELD|CODE_ATTRS|CODE_ERROR|NAME_VALUE|NAME_ATTRS|NAME_ERROR)\}\}/g;

// Paperboat Launcher (data-app="paperboat") tokens from src/tokens.css; test/signInServer.test.ts holds every value to tokens.css.
const THEME_LIGHT = {
  "--surface-ground": "#dcdcd8",
  "--surface-panel": "#eaeae6",
  "--surface-raised": "#f2f2ef",
  "--surface-well": "#dcdcd7",
  "--well-shadow": "inset 0 1px 2px rgb(0 0 0 / 0.08)",
  "--line": "#cfcfca",
  "--text": "#161616",
  "--text-muted": "#4f4f4a",
  "--focus": "#161616",
  "--accent": "#38383d",
  "--accent-text": "#38383d",
  "--tint": "14%",
  "--danger": "#d92d20",
  "--danger-text": "#b42318",
  "--shadow-key": "0 1px 0 rgb(0 0 0 / 0.06)",
  "--logo": "#0b0b0c",
};

const THEME_DARK = {
  "--surface-ground": "#111111",
  "--surface-panel": "#1a1a1a",
  "--surface-raised": "#222222",
  "--surface-well": "#111111",
  "--well-shadow": "inset 0 1px 2px rgb(0 0 0 / 0.5)",
  "--line": "#2e2e2e",
  "--text": "#e3e3de",
  "--text-muted": "#bdbdb8",
  "--focus": "#e3e3de",
  "--accent": "#c9c9ce",
  "--accent-text": "#c9c9ce",
  "--tint": "20%",
  "--danger": "#ff5c4d",
  "--danger-text": "#ff5c4d",
  "--shadow-key": "0 1px 0 rgb(0 0 0 / 0.4)",
  "--logo": "#f4f4f5",
};

const FIELD_NAME_RE = /^[A-Za-z_][A-Za-z0-9_-]*$/;
// biome-ignore lint/suspicious/noControlCharactersInRegex: rejects ASCII control bytes in relative paths
const CTRL_RE = /[\u0000-\u001f\u007f]/;

/** Escape text for HTML element content (`&`, `<`, `>`). */
const escText = (s) => s.replace(/[&<>]/g, (c) => (c === "&" ? "&amp;" : c === "<" ? "&lt;" : "&gt;"));

/** Escape text for double-quoted HTML attribute values. */
const escAttr = (s) =>
  s.replace(/[&<>"']/g, (c) =>
    c === "&" ? "&amp;" : c === "<" ? "&lt;" : c === ">" ? "&gt;" : c === '"' ? "&quot;" : "&#39;",
  );

/** Require a same-origin relative path starting with `/` (never protocol-relative `//`, `/\`, or control bytes). */
function safePath(value, label) {
  if (
    typeof value !== "string" ||
    !value.startsWith("/") ||
    value.startsWith("//") ||
    value.startsWith("/\\") ||
    CTRL_RE.test(value)
  )
    throw new RangeError(`${label} must be a same-origin path starting with "/"`);
  return value;
}

function safeFieldName(value, label) {
  if (typeof value !== "string" || !FIELD_NAME_RE.test(value))
    throw new RangeError(`${label} must be a valid HTML form field name`);
  return value;
}

const resolveTheme = (theme) => (theme === "light" || theme === "dark" ? theme : "auto");

function resolveMaxLength(n) {
  if (n === undefined) return 60;
  if (!Number.isInteger(n) || n <= 0) throw new RangeError("nameMaxLength must be a positive integer");
  return n;
}

// Per-process cache of inlined fonts and wordmark SVG by absolute file path so repeated requests avoid disk I/O.
const assetCache = new Map();

function readCached(file, read) {
  const cached = assetCache.get(file);
  if (cached !== undefined) return cached;
  const value = read(file);
  assetCache.set(file, value);
  return value;
}

function findFile(dirs, subdir, pattern) {
  for (const base of dirs) {
    if (!base) continue;
    const dir = path.join(base, subdir);
    try {
      const name = fs.readdirSync(dir).find((entry) => pattern.test(entry));
      if (name) return path.join(dir, name);
    } catch {
      /* folder missing (unbuilt app or stripped assets): try fallback */
    }
  }
  return null;
}

function fontFace(dirs, family, weight, pattern) {
  const file = findFile(dirs, "fonts", pattern);
  if (!file) return "";
  const url = readCached(file, (f) => `data:font/woff2;base64,${fs.readFileSync(f).toString("base64")}`);
  return `@font-face{font-family:"${family}";font-weight:${weight};src:url(${url}) format("woff2")}`;
}

function inlineWordmark(dirs) {
  const file = findFile(dirs, path.join("marks", "paperboat"), /^horizontal\.svg$/);
  if (!file) return '<span class="pb-logo-fallback">paperboat</span>';
  return readCached(file, (f) => fs.readFileSync(f, "utf8").trim());
}

const varsCss = (tokens) =>
  Object.entries(tokens)
    .map(([k, v]) => `${k}:${v}`)
    .join(";");

function buildStyles(assetsDir) {
  const dirs = assetsDir ? [assetsDir, KIT_SRC] : [KIT_SRC];
  const fonts =
    fontFace(dirs, "Schibsted Grotesk", "400 900", /^schibsted-grotesk(?:-[\w-]+)?\.woff2$/) +
    fontFace(dirs, "IBM Plex Mono", "500", /^ibm-plex-mono-500(?:-[\w-]+)?\.woff2$/);
  const lightVars = varsCss(THEME_LIGHT);
  const darkVars = varsCss(THEME_DARK);
  return `${fonts}
:root{color-scheme:light dark;${lightVars}}
:root[data-theme="light"]{color-scheme:light}
:root[data-theme="dark"]{color-scheme:dark;${darkVars}}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]){color-scheme:dark;${darkVars}}}
*{box-sizing:border-box}
body{margin:0;min-height:100vh;display:grid;place-items:center;padding:16px;background:var(--surface-ground);color:var(--text);font:14px/1.5 "Schibsted Grotesk",system-ui,sans-serif}
main{width:100%;max-width:360px;padding:28px 28px 24px;border:1px solid var(--line);border-radius:16px;background:var(--surface-panel)}
main,form{display:grid;gap:16px}
header{display:grid;gap:14px}
.pb-logo{display:flex;align-items:center;min-height:24px}
.pb-logo svg{display:block;width:auto;height:24px;max-width:100%;color:var(--logo)}
.pb-logo-fallback{font-size:20px;font-weight:600;line-height:1;color:var(--logo);letter-spacing:-.02em}
h1{margin:0;font-size:22px;font-weight:600;line-height:1.25;overflow-wrap:anywhere;word-break:break-word}
p{margin:0;color:var(--text-muted);font-size:13px}
.field{display:grid;gap:6px}label{font-weight:500;font-size:13px}
input{width:100%;height:38px;padding:0 12px;border:0;border-radius:8px;background:var(--surface-well);box-shadow:var(--well-shadow);color:inherit;font:inherit}
#code{font:500 15px "IBM Plex Mono",ui-monospace,monospace;letter-spacing:.02em}
input[aria-invalid="true"]{outline:1.5px solid var(--danger)}.err{color:var(--danger-text)}
button,.go{display:grid;place-items:center;width:100%;height:38px;border-radius:8px;font:inherit;font-weight:600;cursor:pointer;background:color-mix(in srgb,var(--accent) var(--tint),var(--surface-raised));border:1px solid color-mix(in srgb,var(--accent) 40%,var(--surface-raised));color:var(--accent-text);box-shadow:var(--shadow-key);text-decoration:none}
button:hover,.go:hover{background:color-mix(in srgb,var(--accent) calc(var(--tint) + 6%),var(--surface-raised));border-color:var(--accent)}
button:active,.go:active{background:color-mix(in srgb,var(--accent) calc(var(--tint) + 12%),var(--surface-raised));box-shadow:none}
:focus-visible,input[aria-invalid="true"]:focus-visible{outline:2px solid var(--focus);outline-offset:2px}`;
}

function renderShell(options, titleHtml, headingHtml, bodyHtml) {
  const dirs = options.assetsDir ? [options.assetsDir, KIT_SRC] : [KIT_SRC];
  const lang = options.lang ?? "en";
  const theme = resolveTheme(options.theme);
  const themeAttr = theme === "auto" ? "" : ` data-theme="${theme}"`;
  const styles = buildStyles(options.assetsDir);
  const logo = inlineWordmark(dirs);
  const mainAttr = headingHtml ? ' aria-labelledby="sign-in-title"' : ' aria-label="paperboat"';
  return `<!doctype html>\n<html lang="${escAttr(lang)}" data-app="paperboat"${themeAttr}><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${titleHtml}</title><style>${styles}</style></head><body><main${mainAttr}><header><div class="pb-logo">${logo}</div>${headingHtml}</header>${bodyHtml}</main></body></html>\n`;
}

/** Build security headers for the self-contained sign-in or status page, with optional `Retry-After` seconds. */
export function signInHeaders(options = {}) {
  const out = {
    "content-type": "text/html; charset=utf-8",
    "cache-control": "no-store",
    "content-security-policy": SIGN_IN_CSP,
    "x-content-type-options": "nosniff",
    "referrer-policy": "no-referrer",
  };
  if (typeof options.retryAfter === "number" && Number.isFinite(options.retryAfter) && options.retryAfter > 0)
    out["retry-after"] = String(Math.ceil(options.retryAfter));
  if (options.headers) Object.assign(out, options.headers);
  return out;
}

/** Render a self-contained Paperboat Launcher developer-code sign-in HTML template with `SIGN_IN_PLACEHOLDERS`. */
export function renderSignInTemplate(options = {}) {
  const action = safePath(options.action ?? SIGN_IN_PATH, "action");
  const intro = options.intro === undefined ? "Enter the developer code for this shared hub." : options.intro;
  const codeLabel = options.codeLabel ?? "Code";
  const nameLabel = options.nameLabel ?? "Your name";
  const submitLabel = options.submitLabel ?? "Continue";
  const notice =
    options.notice !== undefined
      ? options.notice
      : options.encrypted
        ? ""
        : "The connection isn't encrypted. Use it on a network you trust.";
  const maxLength = resolveMaxLength(options.nameMaxLength);
  const p = SIGN_IN_PLACEHOLDERS;
  const body = [
    intro ? `<p>${escText(intro)}</p>` : "",
    `<form method="post" action="${escAttr(action)}">`,
    p.returnToField,
    `<div class="field"><label for="code">${escText(codeLabel)}</label><input id="code" name="code" type="text" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" required${p.codeAttrs}>${p.codeError}</div>`,
    `<div class="field"><label for="name">${escText(nameLabel)}</label><input id="name" name="name" type="text" autocomplete="name" maxlength="${maxLength}" required value="${p.nameValue}"${p.nameAttrs}>${p.nameError}</div>`,
    `<button type="submit">${escText(submitLabel)}</button></form>`,
    notice ? `<p>${escText(notice)}</p>` : "",
  ]
    .filter(Boolean)
    .join("\n");
  return {
    html: renderShell(options, p.title, `<h1 id="sign-in-title">${p.hubName}</h1>`, body),
    csp: SIGN_IN_CSP,
    placeholders: SIGN_IN_PLACEHOLDERS,
  };
}

/** Render the self-contained Paperboat Launcher developer-code sign-in HTML page. Never echoes a submitted code back. */
export function renderSignInPage(options = {}) {
  const { html } = renderSignInTemplate(options);
  const trimmedHub = typeof options.hubName === "string" ? options.hubName.trim() : "";
  const hubName = trimmedHub || "Shared hub";
  const title = options.title ?? (trimmedHub ? `${trimmedHub} — paperboat` : "paperboat");
  const returnField = safeFieldName(options.returnField ?? "next", "returnField");
  const target = options.next ?? options.returnTo ?? "";
  const returnTo = target ? safePath(target, options.next !== undefined ? "next" : "returnTo") : "";
  const codeError = options.codeError ?? "";
  const nameError = options.nameError ?? "";
  const focusName = Boolean(nameError && !codeError);
  const values = {
    [SIGN_IN_PLACEHOLDERS.title]: escText(title),
    [SIGN_IN_PLACEHOLDERS.hubName]: escText(hubName),
    [SIGN_IN_PLACEHOLDERS.returnToField]: returnTo
      ? `<input type="hidden" name="${returnField}" value="${escAttr(returnTo)}">`
      : "",
    [SIGN_IN_PLACEHOLDERS.codeAttrs]: `${focusName ? "" : " autofocus"}${codeError ? ' aria-invalid="true" aria-describedby="code-why"' : ""}`,
    [SIGN_IN_PLACEHOLDERS.codeError]: codeError
      ? `<p class="err" id="code-why" role="alert">${escText(codeError)}</p>`
      : "",
    [SIGN_IN_PLACEHOLDERS.nameValue]: escAttr(options.displayName ?? ""),
    [SIGN_IN_PLACEHOLDERS.nameAttrs]: `${focusName ? " autofocus" : ""}${nameError ? ' aria-invalid="true" aria-describedby="name-why"' : ""}`,
    [SIGN_IN_PLACEHOLDERS.nameError]: nameError
      ? `<p class="err" id="name-why" role="alert">${escText(nameError)}</p>`
      : "",
  };
  return html.replace(PLACEHOLDER_RE, (token) => values[token]);
}

/** Render a self-contained Paperboat Launcher status card (for example, when a shared hub is closed or unavailable). */
export function renderSignInStatusPage(options) {
  const trimmedHub = typeof options?.hubName === "string" ? options.hubName.trim() : "";
  const title = options?.title ?? (trimmedHub ? `${trimmedHub} — paperboat` : "paperboat");
  const headingHtml = trimmedHub ? `<h1 id="sign-in-title">${escText(trimmedHub)}</h1>` : "";
  const message = options?.message ?? "";
  const action = options?.action
    ? `<a class="go" href="${escAttr(safePath(options.action.href, "action.href"))}">${escText(options.action.label)}</a>`
    : "";
  return renderShell(options ?? {}, escText(title), headingHtml, `<p>${escText(message)}</p>${action}`);
}

/** Write the self-contained developer-code sign-in page to a Node HTTP response (default status 401). */
export function sendSignInPage(res, options = {}) {
  const status = options.status ?? 401;
  res.writeHead(status, signInHeaders({ retryAfter: options.retryAfter, headers: options.headers }));
  res.end(renderSignInPage(options));
}

/** Write a self-contained status card to a Node HTTP response (default status 503). */
export function sendSignInStatusPage(res, options) {
  const status = options.status ?? 503;
  res.writeHead(status, signInHeaders({ retryAfter: options.retryAfter, headers: options.headers }));
  res.end(renderSignInStatusPage(options));
}
