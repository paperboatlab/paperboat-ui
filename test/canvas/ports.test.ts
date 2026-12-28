import assert from "node:assert/strict";
import { test } from "node:test";
import {
  connectError,
  connectorHint,
  hasIconPorts,
  iconEnd,
  iconPortPoint,
  inForm,
  netWireType,
  placeIconPorts,
  placePorts,
  portOffset,
  shown,
  sideLength,
  signalEnd,
  wireMismatch,
} from "../../src/canvas/ports.ts";
import type { BlockDef, IconDef, ParamValue } from "../../src/canvas/types.ts";
import { connectors, Ground, Inertia, Resistor } from "./fixtures/icons.ts";

const end = (icon: IconDef, id: string) => iconEnd(icon.ports!.find((p) => p.id === id)!, connectors)!;

test("ports sit on their side and at, on every plate size", () => {
  for (const icon of [Resistor, Ground, Inertia]) {
    for (const p of placeIconPorts(icon, {})) {
      assert.equal(p.at, p.port.at);
      assert.equal(p.at % 5, 0);
    }
  }
  assert.deepEqual(
    placeIconPorts(Resistor, {}).map((p) => [p.port.id, p.port.side]),
    [
      ["p", "left"],
      ["n", "right"],
    ],
  );
  assert.equal(placeIconPorts(Ground, {})[0].port.side, "top");
});

test("validity: acausal joins the same class family, with words", () => {
  assert.equal(connectError(end(Resistor, "p"), end(Resistor, "n")), null); // Pin <-> Pin
  assert.equal(connectError(end(Ground, "p"), end(Resistor, "n")), null);
  assert.equal(connectError(end(Inertia, "flange_a"), end(Inertia, "flange_b")), null);
  const refused = connectError(end(Resistor, "p"), end(Inertia, "flange_a"));
  assert.match(refused ?? "", /PositivePin.*Flange_a/);
  assert.ok(connectError(end(Resistor, "p"), signalEnd("in")), "acausal to a signal port");
});

test("validity: causal goes output to input only", () => {
  const out = { kind: "output", cls: "RealOutput" } as const;
  const inp = { kind: "input", cls: "RealInput" } as const;
  assert.equal(connectError(out, inp), null);
  assert.equal(connectError(signalEnd("out"), signalEnd("in")), null);
  assert.match(connectError(inp, inp) ?? "", /input.*input/);
  assert.match(connectError(out, out) ?? "", /output.*output/);
  assert.equal(connectError(out, end(Resistor, "n")), "an output joins only an input");
  assert.equal(connectError(signalEnd("out"), end(Resistor, "n")), "an output joins only an input");
  assert.equal(connectError({ ...inp, inside: true }, inp), null, "a composite's inside connector connects through");
  assert.ok(connectError({ kind: "expandable", cls: "X" }, inp));
});

test("a port of another type is refused with words", () => {
  const port = (type: string) => ({ id: type, type });
  assert.equal(wireMismatch(port("signal"), port("image")), "joins a signal port to an image port");
  assert.equal(wireMismatch(port("step"), port("any")), "joins a step port to a port of any type");
  assert.equal(wireMismatch(port("any"), port("step")), "joins a port of any type to a step port");
  assert.equal(wireMismatch(port("any"), port("image")), null);
});

test("an if port is hidden when false, the rest re-spread, and it stays listed for its wires", () => {
  const icon: IconDef = {
    g: [],
    ports: [
      { id: "a", class: "Pin", side: "left", at: 25 },
      { id: "b", class: "Pin", side: "left", at: 50, if: "useB" },
      { id: "c", class: "Pin", side: "left", at: 75 },
    ],
  };
  const on = placeIconPorts(icon, { useB: true });
  assert.deepEqual(
    on.map((p) => [p.at, p.hidden]),
    [
      [25, false],
      [50, false],
      [75, false],
    ],
  );
  const off = placeIconPorts(icon, { useB: false });
  assert.deepEqual(
    off.map((p) => p.hidden),
    [false, true, false],
  );
  assert.ok(Math.abs(off[0].at - 100 / 3) < 1e-9 && Math.abs(off[2].at - 200 / 3) < 1e-9);
  assert.equal(off[1].port.id, "b", "still there, so its wires can stay as missing");
});

test("an array port is one port with a count badge, the vector port model", () => {
  const icon: IconDef = { g: [], ports: [{ id: "p", class: "Pin", side: "left", at: 50, array: "n" }] };
  const [p] = placeIconPorts(icon, { n: 3 });
  assert.equal(p.count, 3);
  assert.equal(placeIconPorts(icon, {}).length, 1);
  assert.equal(placeIconPorts(icon, {})[0].count, undefined);
});

test("wire look follows the connector class; thermal is dashed, never red", () => {
  assert.equal(netWireType(connectors.Pin), "net-12");
  assert.equal(netWireType(connectors.Flange_a), "net-18");
  assert.equal(netWireType(connectors.HeatPort_a), "net-12d");
  assert.equal(netWireType(connectors.RealInput), "signal");
  assert.match(
    connectorHint("p", { ...connectors.Pin, potential: [{ id: "v", unit: "V" }], flow: [{ id: "i", unit: "A" }] }),
    /^p\npotential: v \(V\)\nflow: i \(A\)$/,
  );
});

test("inForm with ports_from inputs allows 1 input port (pb#189)", () => {
  const scopeDef: BlockDef = {
    type: "scope",
    label: "Scope",
    kind: "monitor",
    inputs: [
      { id: "a", type: "any" },
      { id: "b", type: "any" },
    ],
    outputs: [],
    params: [{ id: "inputs", type: "number", default: 2 }],
    ports_from: "inputs",
  };
  const resolved1 = inForm(scopeDef, { inputs: 1 });
  assert.deepEqual(
    resolved1.inputs.map((p) => p.id),
    ["a"],
  );
  const resolved3 = inForm(scopeDef, { inputs: 3 });
  assert.deepEqual(
    resolved3.inputs.map((p) => p.id),
    ["a", "b", "c"],
  );
});

test("a param that sets the number of inputs leaves the port a path comes in by, as the engine does", () => {
  const signal = (id: string) => ({ id, type: "signal" });
  const step = (id: string) => ({ id, type: "step" });
  const def = (ports_from: string, form: BlockDef["inputs"]): BlockDef => ({
    type: "and",
    label: "And",
    kind: "function",
    inputs: [signal("a"), signal("b")],
    outputs: [signal("y")],
    params: [{ id: "inputs", type: "number", default: 2 }],
    forms: [
      { name: "signal", inputs: [signal("a"), signal("b")], outputs: [signal("y")] },
      { name: "step", inputs: form, outputs: [step("yes"), step("no")] },
    ],
    ports_from,
  });
  const inputs = (d: BlockDef, params: Parameters<typeof inForm>[1]) =>
    inForm(d, { form: "step", ...params }).inputs.map((p) => `${p.id}:${p.type}`);
  const and = def("inputs", [step("in"), signal("a"), signal("b")]);
  assert.deepEqual(inputs(and, { inputs: 3 }), ["in:step", "a:signal", "b:signal", "c:signal"]);
  assert.deepEqual(inputs(and, {}), ["in:step", "a:signal", "b:signal"]);
  assert.deepEqual(inputs(and, { form: "signal", inputs: 3 }), ["a:signal", "b:signal", "c:signal"]);
  // the ports of signs and of a template's names, too
  assert.deepEqual(inputs(def("signs", and.forms![1].inputs), { signs: "+-+" }), [
    "in:step",
    "a:signal",
    "b:signal",
    "c:signal",
  ]);
  assert.deepEqual(inputs(def("template", and.forms![1].inputs), { template: "{x} of {n}" }), [
    "in:step",
    "x:any",
    "n:any",
  ]);
  // each is like the form's first port for a value; a form with ports for paths alone has that many of those
  assert.deepEqual(inputs(def("inputs", [step("in"), { id: "a", type: "any" }]), { inputs: 2 }), [
    "in:step",
    "a:any",
    "b:any",
  ]);
  assert.deepEqual(inputs(def("inputs", [step("a"), step("b")]), { inputs: 3 }), ["a:step", "b:step", "c:step"]);
});

test("hasIconPorts distinguishes icons with connector ports from curve icons without ports (pb#195)", () => {
  assert.equal(hasIconPorts(Resistor), true);
  assert.equal(hasIconPorts(Ground), true);
  assert.equal(hasIconPorts(Inertia), true);
  const curveIcon: IconDef = {
    g: [
      {
        p: [
          [20, 50],
          [80, 50],
        ],
        stroke: "ink",
        t: "line",
        weight: "normal",
      },
    ],
  };
  assert.equal(hasIconPorts(curveIcon), false);
  assert.equal(hasIconPorts({ g: [], ports: [] }), false);
  assert.equal(hasIconPorts(undefined), false);
});

test("placePorts respects custom PortSides for rotated and flipped compact blocks", () => {
  const blockDef: BlockDef = {
    type: "number",
    label: "Number",
    kind: "function",
    inputs: [{ id: "in", type: "signal" }],
    outputs: [{ id: "out", type: "signal" }],
    params: [],
  };

  // Default placement
  const defPlacement = placePorts(blockDef, undefined);
  assert.deepEqual(
    defPlacement.left.map((e) => e.port.id),
    ["in"],
  );
  assert.deepEqual(
    defPlacement.right.map((e) => e.port.id),
    ["out"],
  );
  assert.deepEqual(defPlacement.top, []);
  assert.deepEqual(defPlacement.bottom, []);

  // Flipped horizontal (left and right swapped)
  const flippedH = placePorts(blockDef, { right: ["in"], left: ["out"] });
  assert.deepEqual(
    flippedH.left.map((e) => e.port.id),
    ["out"],
  );
  assert.deepEqual(
    flippedH.right.map((e) => e.port.id),
    ["in"],
  );

  // Rotated 90° CW (left -> top, right -> bottom)
  const rotatedCW = placePorts(blockDef, { top: ["in"], bottom: ["out"] });
  assert.deepEqual(
    rotatedCW.top.map((e) => e.port.id),
    ["in"],
  );
  assert.deepEqual(
    rotatedCW.bottom.map((e) => e.port.id),
    ["out"],
  );
  assert.deepEqual(rotatedCW.left, []);
  assert.deepEqual(rotatedCW.right, []);
});

test("ports sit 16px apart, centred, on a side as long as they need", () => {
  assert.equal(sideLength(1, 54), 54);
  assert.equal(sideLength(3, 54), 56);
  assert.equal(sideLength(10, 54), 168);
  assert.equal(portOffset(1, 0, 54), 27);
  const L = sideLength(10, 54);
  assert.deepEqual([portOffset(10, 0, L), portOffset(10, 9, L)], [12, 156]);
});

test("iconPortPoint: a port's centre on its plate, from the plate's outer corner, on the inner edge of its 1 px border", () => {
  const plate = { w: 64, h: 56 }; // inside the border: 66 × 58 on screen
  assert.deepEqual(iconPortPoint(plate, "left", 50), { x: 1, y: 29 });
  assert.deepEqual(iconPortPoint(plate, "right", 50), { x: 65, y: 29 });
  assert.deepEqual(iconPortPoint(plate, "top", 25), { x: 17, y: 1 });
  assert.deepEqual(iconPortPoint(plate, "bottom", 100), { x: 65, y: 57 });
  assert.deepEqual(iconPortPoint({ w: 128, h: 56 }, "top", 0), { x: 1, y: 1 });
});

test("rows_from: the first output is a list where its matrix has several rows, one for each number", () => {
  const def: BlockDef = {
    type: "state_space",
    label: "State space",
    kind: "function",
    inputs: [{ id: "u", type: "signal", broadcast: true }],
    outputs: [
      { id: "y", type: "signal", broadcast: true },
      { id: "x", type: "numbers" },
    ],
    params: [{ id: "C", type: "matrix", default: "1" }],
    rows_from: "C",
  };
  const y = (C?: ParamValue) => inForm(def, C === undefined ? {} : { C }).outputs[0];
  const one = { id: "a", type: "signal" }; // a port that takes one number, Compare's
  for (const C of [undefined, "1 0 2", "[[1, 0]]", "[]", "not a matrix", { var: "C" }]) {
    assert.deepEqual(y(C), def.outputs[0], `${JSON.stringify(C)}: as declared`);
    assert.equal(wireMismatch(y(C), one), null);
  }
  for (const C of ["1 0; 0 1", "[[1], [0]]", "1\n2"]) {
    assert.deepEqual(y(C), { id: "y", type: "numbers" }, JSON.stringify(C));
    assert.equal(wireMismatch(y(C), one), "joins a numbers port to a signal port");
    assert.equal(wireMismatch(y(C), def.inputs[0]!), null, "an element-wise input still takes the list");
  }
  assert.deepEqual(inForm(def, { C: "1; 2" }).outputs[1], def.outputs[1], "only the first output");
});

test("a series' columns make the outputs: a number, a vector, or a port each", () => {
  const def: BlockDef = {
    type: "from_series",
    label: "From series",
    kind: "source",
    inputs: [],
    outputs: [{ id: "y", type: "signal" }],
    params: [
      { id: "columns", type: "text", default: "" },
      { id: "unit", type: "text", default: "" },
    ],
    forms: [
      { name: "port", inputs: [], outputs: [{ id: "y", type: "signal" }] },
      { name: "columns", inputs: [], outputs: [] },
    ],
    series_from: "columns",
  };
  const outputs = (params: Record<string, string>) => inForm(def, params).outputs;
  assert.deepEqual(outputs({ form: "port" }), [{ id: "y", type: "signal" }]);
  assert.deepEqual(outputs({ form: "port", columns: "x v", unit: "m" }), [
    {
      id: "y",
      type: "vector",
      unit: "m",
      dimension: 2,
      components: [
        { id: "x", unit: "m" },
        { id: "v", unit: "m" },
      ],
    },
  ]);
  assert.deepEqual(outputs({ form: "port", columns: "a b; c d" }), [{ id: "y", type: "signal" }]);
  assert.deepEqual(outputs({ form: "columns", columns: "a b; c d", unit: "V" }), [
    { id: "a", type: "signal", unit: "V" },
    { id: "b", type: "signal", unit: "V" },
    { id: "c", type: "signal", unit: "V" },
    { id: "d", type: "signal", unit: "V" },
  ]);
  assert.deepEqual(outputs({ form: "columns" }), [{ id: "y", type: "signal" }]);
});

test("a port behind a switch is there only while it is on, and the plate has room for it", () => {
  const signal = (id: string, port: object = {}) => ({ id, type: "signal", ...port });
  const def: BlockDef = {
    type: "pid",
    label: "PID",
    kind: "function",
    inputs: [signal("e"), signal("kp", { if: "external_gains" }), signal("ki", { if: "external_gains" })],
    outputs: [signal("u")],
    params: [
      { id: "kp", type: "number", default: 1 },
      { id: "external_gains", type: "boolean", default: false },
    ],
    view: { compact: true, value: "{kp} · {ki}", icon: { wide_if: "external_gains", g: [] } },
  };
  const has = (params: Parameters<typeof inForm>[1]) => {
    const d = inForm(def, params);
    return `${d.inputs.map((p) => p.id).join(" ")} / ${d.view!.icon!.w ?? 1}`;
  };
  // the caption: the gains while they are what runs, nothing while they come by wire
  assert.equal(inForm(def, {}).view!.value, "{kp} · {ki}");
  assert.equal(inForm(def, { external_gains: true }).view!.value, undefined);
  const other = { ...def, view: { ...def.view, value: "{n}" } };
  assert.equal(inForm(other, { external_gains: true }).view!.value, "{n}", "a value no wire stands for stays");
  assert.equal(has({}), "e / 1");
  assert.equal(has({ external_gains: false }), "e / 1");
  assert.equal(has({ external_gains: true }), "e kp ki / 2");
  assert.equal(has({ external_gains: 1 }), "e kp ki / 2"); // a file may say 1
  assert.equal(has({ external_gains: { var: "on" } }), "e / 1"); // bound: as its default
  // a block with no switch is the same object, not a copy
  const plain: BlockDef = { ...def, inputs: [signal("e")], view: { compact: true, icon: { g: [] } } };
  assert.equal(shown(plain, {}), plain);
});

test("a setting behind a switch is there only while it is on", () => {
  const def: BlockDef = {
    type: "lqr",
    label: "LQR",
    kind: "source",
    inputs: [],
    outputs: [{ id: "K", type: "signal" }],
    params: [
      { id: "A", type: "matrix", default: "0" },
      { id: "integral_action", type: "boolean", default: false },
      { id: "C", type: "matrix", default: "1", if: "integral_action" },
    ],
  };
  const has = (params: Parameters<typeof inForm>[1]) =>
    inForm(def, params)
      .params.map((p) => p.id)
      .join(" ");
  assert.equal(has({}), "A integral_action");
  assert.equal(has({ integral_action: true }), "A integral_action C");
  assert.equal(has({ integral_action: false, C: "1 0" }), "A integral_action"); // its value stays in the params
  assert.equal(def.params.length, 3, "the block's own definition keeps them all");
});

test("a setting behind a choice is there at every option but the first", () => {
  const def: BlockDef = {
    type: "transfer_fn",
    label: "Transfer function",
    kind: "function",
    inputs: [],
    outputs: [],
    params: [
      { id: "domain", type: "enum", default: "s", options: ["s", "z"] },
      { id: "sample_time", type: "number", default: 0, if: "domain" },
    ],
  };
  const has = (params: Parameters<typeof inForm>[1]) =>
    inForm(def, params)
      .params.map((p) => p.id)
      .join(" ");
  assert.equal(has({}), "domain");
  assert.equal(has({ domain: "s" }), "domain");
  assert.equal(has({ domain: "z" }), "domain sample_time");
});
