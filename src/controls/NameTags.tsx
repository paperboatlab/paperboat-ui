// A head's name with its tags in a hint: the tags that only describe stay out of the head until the pointer rests on
// the name or the keyboard's focus is on it. The hint lies over the page and moves nothing; Esc puts it away. What must
// stay in view (a warning) stands beside the name. Styles in ui.css (.pb-name-tags).
import { useId, useState, type ReactNode } from "react";

/** `name` in an element of `className`; `tags` in its hint (none: the name is plain); `keep` beside the name. */
export function NameTags({
  name,
  className,
  tags,
  keep,
}: {
  name: ReactNode;
  className?: string;
  tags?: ReactNode;
  keep?: ReactNode;
}) {
  const id = useId();
  const [away, setAway] = useState(false); // put away with Esc, until the pointer or the focus leaves
  return (
    <div className="pb-name-tags">
      {/* biome-ignore lint/a11y/noStaticElementInteractions: a name with a hint takes the keyboard's focus to show it */}
      <div
        className={`pb-name-tags-name${className ? ` ${className}` : ""}`}
        tabIndex={tags ? 0 : undefined}
        aria-describedby={tags ? id : undefined}
        data-away={away || undefined}
        onKeyDown={(e) => {
          if (e.key !== "Escape" || away || !tags) return;
          e.stopPropagation();
          setAway(true);
        }}
        onBlur={() => setAway(false)}
        onPointerLeave={() => setAway(false)}
      >
        {name}
      </div>
      {tags && (
        <div className="pb-name-tags-pop" id={id} role="tooltip">
          {tags}
        </div>
      )}
      {keep}
    </div>
  );
}
