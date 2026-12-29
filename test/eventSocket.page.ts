// What eventSocketBrowser.test.ts drives: the kit's event streams as a page has them.
import { pbrClient } from "../src/pbr/client.ts";
import { eventSocket } from "../src/workspace/eventSocket.ts";
import { eventStream, onServerReplaced } from "../src/workspace/server.ts";

Object.assign(window, { kit: { eventSocket, eventStream, onServerReplaced, pbrClient } });
