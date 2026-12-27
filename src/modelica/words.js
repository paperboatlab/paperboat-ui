// The words of the Modelica language (the specification, 2.3.3), none of which can name anything: one list for the
// editor's colours and for an app that reads a name out of a text or checks one that is typed. Plain JavaScript with
// its types in words.d.ts, so a Node program run without a bundle takes it as a page does
// (`@paperboatlab/ui/modelica/words`).

/** Modelica's reserved words. */
export const RESERVED_WORDS = new Set(
  (
    "algorithm and annotation block break class connect connector constant constrainedby der discrete each else " +
    "elseif elsewhen encapsulated end enumeration equation expandable extends external false final flow for function " +
    "if import impure in initial inner input loop model not operator or outer output package parameter partial " +
    "protected public pure record redeclare replaceable return stream then true type when while within"
  ).split(" "),
);
