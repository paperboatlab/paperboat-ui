// What a Paperboat package brings to the apps is "app packages", named under the app they are for. The owner's list
// (2026-12-15): Simplicial: toolkits, Julix: Julia packages, Articula: Modelica packages. A kind not in it keeps its own
// words; Malachite's are not decided yet. Words only: a kind's id stays the interface. No React: the Packages page, the
// terminal UI (`@paperboatlab/ui/app-packages`) and a plain Node test say them from here.

const APP_PACKAGES: Readonly<Record<string, { app: string; packages: string }>> = {
  toolkit: { app: "Simplicial", packages: "toolkits" },
  "julia-package": { app: "Julix", packages: "Julia packages" },
  "modelica-library": { app: "Articula", packages: "Modelica packages" },
};

/** "Julix: Julia packages" for a kind of the owner's list, else null (the kind keeps its words). */
export function appPackageName(kind: string): string | null {
  const n = APP_PACKAGES[kind];
  return n ? `${n.app}: ${n.packages}` : null;
}
