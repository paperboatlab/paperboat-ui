import { Component, type ReactNode } from "react";

/** A figure that throws while it is drawn fails here, alone: the page stays. (A 3D axis without WebGL doesn't throw:
 *  SceneView says so in its place, and the figure's other axes draw.) */
export class FigureBoundary extends Component<{ children: ReactNode }, { error: string }> {
  state = { error: "" };
  static getDerivedStateFromError(e: unknown) {
    return { error: String((e as Error)?.message ?? e) };
  }
  render() {
    return this.state.error ? (
      <p className="empty-state">This figure couldn't be drawn: {this.state.error}</p>
    ) : (
      this.props.children
    );
  }
}
