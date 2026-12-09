// The container's CSV dialect (paperboat docs/pbr/container.md 3.1 and 3.4): RFC 4180 with `\n` line ends, a cell
// quoted only when it must be, the empty string quoted, an empty unquoted cell missing. Writing is a line at a time;
// reading is a parser fed text in chunks, so a table of any size is read row by row, never whole.
import { PbrError } from "./error.ts";

/** A cell as read: its text, or null when it was missing (an empty unquoted cell). `""` is the empty string. */
export type CsvCell = string | null;

const MUST_QUOTE = /[,"\r\n]/;

/** One cell as written: quoted when it holds a `,`, `"`, `\r` or `\n`, starts or ends with a space, or is empty. */
export function csvCell(text: string): string {
  if (text === "" || MUST_QUOTE.test(text) || text[0] === " " || text[text.length - 1] === " ")
    return `"${text.replaceAll('"', '""')}"`;
  return text;
}

/** One row as written, with its `\n`; a null cell is missing (written empty). */
export function csvLine(cells: readonly CsvCell[]): string {
  return `${cells.map((c) => (c === null ? "" : csvCell(c))).join(",")}\n`;
}

/** Reads rows from text given in chunks. `push` returns the rows each chunk completes; `end` returns the last one.
 * `\r\n` reads as `\n`. A row is whole when its `\n` (outside quotes) has come; `end(false)` drops a last row cut short
 * (a `writing` container's), `end(true)` keeps it (a `complete` one's last line without its newline). */
export class CsvParser {
  #cells: CsvCell[] = [];
  #cell = "";
  #quoted = false; // the cell began with a quote
  #inQuotes = false;
  #afterQuote = false; // a quote inside a quoted cell: either the end or the first of `""`
  #started = false; // the row has begun (a character after the last `\n`)
  #cr = false; // a `\r` held back, in case a `\n` follows
  #line = 1;
  /** Rows the parser has returned. */
  rows = 0;
  /** Lines read so far, for an error's message. */
  get line() {
    return this.#line;
  }

  push(text: string): CsvCell[][] {
    const out: CsvCell[][] = [];
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (this.#cr) {
        this.#cr = false;
        if (ch !== "\n") this.#char("\r", out);
      }
      if (ch === "\r") {
        this.#cr = true;
        continue;
      }
      if (ch === "\n") this.#line++;
      // a plain run of cell text is taken in one slice: the common case of a table's numbers
      if (!this.#inQuotes && !this.#afterQuote && ch !== "," && ch !== "\n" && ch !== '"') {
        let j = i + 1;
        while (j < text.length) {
          const c = text.charCodeAt(j);
          if (c === 44 || c === 10 || c === 13 || c === 34) break;
          j++;
        }
        if (this.#quoted) this.#bad("text after a closing quote");
        this.#cell += text.slice(i, j);
        this.#started = true;
        i = j - 1;
        continue;
      }
      this.#char(ch, out);
    }
    return out;
  }

  /** The last row, if the text ended without its `\n`: kept when `whole`, else dropped (cut short). */
  end(whole: boolean): CsvCell[][] {
    const out: CsvCell[][] = [];
    if (this.#cr) {
      this.#cr = false;
      this.#char("\r", out);
    }
    if (!this.#started) return out;
    if (!whole) {
      this.#reset();
      return out;
    }
    if (this.#inQuotes) this.#bad("a quoted cell not closed");
    this.#endCell();
    out.push(this.#endRow());
    return out;
  }

  #char(ch: string, out: CsvCell[][]) {
    this.#started = true;
    if (this.#inQuotes) {
      if (ch === '"') {
        this.#inQuotes = false;
        this.#afterQuote = true;
      } else this.#cell += ch;
      return;
    }
    if (this.#afterQuote) {
      this.#afterQuote = false;
      if (ch === '"') {
        this.#cell += '"';
        this.#inQuotes = true;
        return;
      }
      if (ch !== "," && ch !== "\n") this.#bad("text after a closing quote");
    }
    if (ch === ",") this.#endCell();
    else if (ch === "\n") {
      this.#endCell();
      out.push(this.#endRow());
    } else if (ch === '"') {
      if (this.#cell !== "" || this.#quoted) this.#bad("a quote inside an unquoted cell");
      this.#quoted = true;
      this.#inQuotes = true;
    } else {
      if (this.#quoted) this.#bad("text after a closing quote");
      this.#cell += ch;
    }
  }

  #endCell() {
    this.#cells.push(this.#quoted || this.#cell !== "" ? this.#cell : null);
    this.#cell = "";
    this.#quoted = false;
  }

  #endRow(): CsvCell[] {
    const row = this.#cells;
    this.#reset();
    this.rows++;
    return row;
  }

  #reset() {
    this.#cells = [];
    this.#cell = "";
    this.#quoted = this.#inQuotes = this.#afterQuote = this.#started = false;
  }

  #bad(what: string): never {
    throw new PbrError("csv", `${what}, line ${this.#line}`);
  }
}

/** Every row of a whole CSV text (a small part, or a test's): the header first. */
export function parseCsv(text: string, whole = true): CsvCell[][] {
  const p = new CsvParser();
  return [...p.push(text), ...p.end(whole)];
}
