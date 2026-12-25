// Writes the small mesh files the tests read (test/fixtures/meshSamples.ts) into a folder, one of each kind the stage
// shows, and a large one of 360,000 triangles: node scripts/mesh-samples.ts <folder>
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { largeStl, meshSamples } from "../test/fixtures/meshSamples.ts";

const folder = process.argv[2];
if (!folder) throw new Error("usage: node scripts/mesh-samples.ts <folder>");
mkdirSync(folder, { recursive: true });
for (const [name, bytes] of Object.entries({ ...meshSamples(), "ball.stl": largeStl(300) }))
  writeFileSync(join(folder, name), bytes);
