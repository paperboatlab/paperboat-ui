// An icon from the registry (iconSet.ts, generated from agent-docs/rebrand/icons.toml): one icon, one
// meaning. An icon that isn't registered can't be named here; register it first (GUIDELINES §4). It is drawn at 16 px
// (ui.css .pb-icon); a part that needs another size sets it in its own styles (`.tag .pb-icon`).
import { ICONS, type IconName } from "./iconSet.ts";

export function Icon({ name, label, className = "" }: { name: IconName; label?: string; className?: string }) {
  const [box, body, line] = ICONS[name] as readonly [string, string, true?];
  return (
    <svg
      className={`pb-icon${line ? " line" : ""}${className ? ` ${className}` : ""}`}
      viewBox={box}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      dangerouslySetInnerHTML={{ __html: body }}
    />
  );
}
