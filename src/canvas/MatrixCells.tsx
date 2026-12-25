// A matrix param's cells, a well for each, under its rows as text: a small matrix (up to eight rows and columns) is
// read and changed in place. The text stays the param's value; a larger matrix, or a text that isn't one yet, has no
// cells.
import { NumberField } from "../controls/NumberField.tsx";
import { matrixLiteral, parseMatrixCells, PEEK_MAX } from "../values/matrix.ts";
import { isRef } from "./bindings.ts";
import type { ParamValue } from "./types.ts";

/** `cells` as the text of a matrix param: "1 0; 0 1". */
export const matrixText = (cells: readonly (readonly number[])[]) => cells.map((row) => row.join(" ")).join("; ");

export function MatrixCells({
  value,
  onChange,
  disabled,
  readOnly,
  label,
}: {
  value: ParamValue | undefined;
  onChange: (text: string) => void;
  disabled?: boolean;
  readOnly?: boolean;
  /** The param's name, for a screen reader: "value, row 1, column 2". */
  label: string;
}) {
  const m = isRef(value) ? undefined : parseMatrixCells(matrixLiteral(value));
  if (!m || "error" in m || !m.rows || m.rows > PEEK_MAX || m.cols > PEEK_MAX) return null;
  return (
    <div className="matrix-cells nodrag nowheel" style={{ gridTemplateColumns: `repeat(${m.cols}, 44px)` }}>
      {m.cells.flatMap((row, i) =>
        row.map((v, j) => (
          <NumberField
            key={`${i},${j}`}
            className="param-well"
            aria-label={`${label}, row ${i + 1}, column ${j + 1}`}
            value={v}
            disabled={disabled}
            readOnly={readOnly}
            onChange={(n) =>
              onChange(matrixText(m.cells.map((r, a) => (a === i ? r.map((c, b) => (b === j ? n : c)) : r))))
            }
          />
        )),
      )}
    </div>
  );
}
