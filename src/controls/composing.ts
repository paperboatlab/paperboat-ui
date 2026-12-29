// A word written with an input method (Japanese, Chinese, Korean) is typed by its sound, its spelling picked with the
// arrows, taken with Enter or Tab and given up with Escape: while it is written those keys are the input method's.

/** Whether this key belongs to a word still being written: nothing else is done with it. A DOM event or React's. */
export const composing = (e: {
  isComposing?: boolean;
  keyCode?: number;
  nativeEvent?: { isComposing?: boolean };
}): boolean =>
  // Safari says the Enter that takes a word by its key code alone: it comes after the word has ended
  !!(e.nativeEvent ?? e).isComposing || e.keyCode === 229;
