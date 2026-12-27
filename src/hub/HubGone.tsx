// What stands in a hub's place for somebody the host took out of it (paperboat-ui#822): the People tab and the
// Launcher draw it in a box of their own.
import { hubGoneWords } from "./goneWords.js";

export function HubGone({ by }: { by: string }) {
  return hubGoneWords(by).map((words) => <p key={words}>{words}</p>);
}
