// The view after an Arrange is the user's: fitted only where the Arrange pushed a drawing that was all in view out of
// it. An app puts the new places on the canvas its own way, so it says when they are there.
import { useReactFlow, useStoreApi, type FitViewOptions } from "@xyflow/react";
import { useCallback } from "react";

/** Called as new places are about to be applied, it returns what to call once they are on the canvas: that fits the view
 *  the app's way (`fit`) only where all of the drawing showed before and no longer does. Hidden blocks don't count. */
export function useFitAfterArrange() {
  const { getNodes, getNodesBounds, fitView } = useReactFlow();
  const store = useStoreApi();
  return useCallback(() => {
    const allInView = () => {
      const { width, height, transform } = store.getState();
      const [left, top, zoom] = transform;
      const box = getNodesBounds(getNodes().filter((n) => !n.hidden));
      const [x, y] = [left + box.x * zoom, top + box.y * zoom];
      // a px of slack, for places that don't come out whole
      return x >= -1 && y >= -1 && x + box.width * zoom <= width + 1 && y + box.height * zoom <= height + 1;
    };
    const whole = allInView();
    return (fit: FitViewOptions) => {
      if (whole && !allInView()) void fitView({ duration: 200, ...fit });
    };
  }, [store, getNodes, getNodesBounds, fitView]);
}
