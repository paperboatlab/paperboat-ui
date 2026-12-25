// The library's parts as rows of a search: a part is found by its name and its other words (PART_WORDS); its package
// stands beside its name, and its sentence is its library's (KNOWN_METADATA).
import type { SearchItem } from "../commands/Search.tsx";

export type ComponentPortSummary = {
  id: string;
  side?: string;
  class?: string;
  kind?: "input" | "output" | "acausal";
};

/** Built-in curated catalog of common MSL components with descriptions and ports. */
export const KNOWN_METADATA: Record<string, { comment: string; ports: ComponentPortSummary[] }> = {
  "Modelica.Electrical.Analog.Basic.Resistor": {
    comment: "Ideal electrical resistor",
    ports: [
      { id: "p", class: "PositivePin", kind: "acausal" },
      { id: "n", class: "NegativePin", kind: "acausal" },
    ],
  },
  "Modelica.Electrical.Analog.Basic.Capacitor": {
    comment: "Ideal electrical capacitor",
    ports: [
      { id: "p", class: "PositivePin", kind: "acausal" },
      { id: "n", class: "NegativePin", kind: "acausal" },
    ],
  },
  "Modelica.Electrical.Analog.Basic.Inductor": {
    comment: "Ideal electrical inductor",
    ports: [
      { id: "p", class: "PositivePin", kind: "acausal" },
      { id: "n", class: "NegativePin", kind: "acausal" },
    ],
  },
  "Modelica.Electrical.Analog.Basic.Ground": {
    comment: "Ground node (potential = 0 V)",
    ports: [{ id: "p", class: "Pin", kind: "acausal" }],
  },
  "Modelica.Electrical.Analog.Basic.VariableResistor": {
    comment: "Electrical resistor with variable resistance input",
    ports: [
      { id: "p", class: "PositivePin", kind: "acausal" },
      { id: "n", class: "NegativePin", kind: "acausal" },
      { id: "R", class: "RealInput", kind: "input" },
    ],
  },
  "Modelica.Electrical.Analog.Sources.ConstantVoltage": {
    comment: "Source for constant voltage",
    ports: [
      { id: "p", class: "PositivePin", kind: "acausal" },
      { id: "n", class: "NegativePin", kind: "acausal" },
    ],
  },
  "Modelica.Electrical.Analog.Sources.SineVoltage": {
    comment: "Sine voltage source",
    ports: [
      { id: "p", class: "PositivePin", kind: "acausal" },
      { id: "n", class: "NegativePin", kind: "acausal" },
    ],
  },
  "Modelica.Electrical.Analog.Sources.StepVoltage": {
    comment: "Step voltage source",
    ports: [
      { id: "p", class: "PositivePin", kind: "acausal" },
      { id: "n", class: "NegativePin", kind: "acausal" },
    ],
  },
  "Modelica.Mechanics.Rotational.Components.Inertia": {
    comment: "1D-rotational component with inertia",
    ports: [
      { id: "flange_a", class: "Flange_a", kind: "acausal" },
      { id: "flange_b", class: "Flange_b", kind: "acausal" },
    ],
  },
  "Modelica.Mechanics.Rotational.Components.Damper": {
    comment: "Ideal rotational damper",
    ports: [
      { id: "flange_a", class: "Flange_a", kind: "acausal" },
      { id: "flange_b", class: "Flange_b", kind: "acausal" },
    ],
  },
  "Modelica.Mechanics.Rotational.Components.Spring": {
    comment: "Linear 1D rotational spring",
    ports: [
      { id: "flange_a", class: "Flange_a", kind: "acausal" },
      { id: "flange_b", class: "Flange_b", kind: "acausal" },
    ],
  },
  "Modelica.Mechanics.Rotational.Sources.Torque": {
    comment: "Input torque driving a flange",
    ports: [
      { id: "flange", class: "Flange_b", kind: "acausal" },
      { id: "tau", class: "RealInput", kind: "input" },
    ],
  },
  "Modelica.Mechanics.Translational.Components.Mass": {
    comment: "Sliding mass with inertia",
    ports: [
      { id: "flange_a", class: "Flange_a", kind: "acausal" },
      { id: "flange_b", class: "Flange_b", kind: "acausal" },
    ],
  },
  "Modelica.Thermal.HeatTransfer.Components.HeatCapacitor": {
    comment: "Lumped thermal capacitor",
    ports: [{ id: "port", class: "HeatPort_a", kind: "acausal" }],
  },
  "Modelica.Thermal.HeatTransfer.Components.ThermalConductor": {
    comment: "Lumped thermal conductor",
    ports: [
      { id: "port_a", class: "HeatPort_a", kind: "acausal" },
      { id: "port_b", class: "HeatPort_b", kind: "acausal" },
    ],
  },
  "Modelica.Fluid.Pipes.StaticPipe": {
    comment: "Basic pipe component for single-phase incompressible fluid",
    ports: [
      { id: "port_a", class: "FluidPort_a", kind: "acausal" },
      { id: "port_b", class: "FluidPort_b", kind: "acausal" },
    ],
  },
  "Modelica.Fluid.Valves.ValveLinear": {
    comment: "Valve with linear pressure drop characteristic",
    ports: [
      { id: "port_a", class: "FluidPort_a", kind: "acausal" },
      { id: "port_b", class: "FluidPort_b", kind: "acausal" },
      { id: "opening", class: "RealInput", kind: "input" },
    ],
  },
  "Modelica.Fluid.Sources.MassFlowSource_T": {
    comment: "Ideal mass flow source with fixed temperature",
    ports: [{ id: "ports", class: "FluidPort_b", kind: "acausal" }],
  },
  "Modelica.Blocks.Continuous.Integrator": {
    comment: "Continuous-time integrator",
    ports: [
      { id: "u", class: "RealInput", kind: "input" },
      { id: "y", class: "RealOutput", kind: "output" },
    ],
  },
  "Modelica.Blocks.Continuous.Derivative": {
    comment: "Continuous-time derivative block",
    ports: [
      { id: "u", class: "RealInput", kind: "input" },
      { id: "y", class: "RealOutput", kind: "output" },
    ],
  },
  "Modelica.Blocks.Continuous.FirstOrder": {
    comment: "First-order transfer function filter (PT1)",
    ports: [
      { id: "u", class: "RealInput", kind: "input" },
      { id: "y", class: "RealOutput", kind: "output" },
    ],
  },
  "Modelica.Blocks.Math.Add": {
    comment: "Output the sum of two inputs",
    ports: [
      { id: "u1", class: "RealInput", kind: "input" },
      { id: "u2", class: "RealInput", kind: "input" },
      { id: "y", class: "RealOutput", kind: "output" },
    ],
  },
  "Modelica.Blocks.Math.Feedback": {
    comment: "Output difference between command and feedback",
    ports: [
      { id: "u1", class: "RealInput", kind: "input" },
      { id: "u2", class: "RealInput", kind: "input" },
      { id: "y", class: "RealOutput", kind: "output" },
    ],
  },
  "Modelica.Blocks.Math.Gain": {
    comment: "Output product of input with gain factor",
    ports: [
      { id: "u", class: "RealInput", kind: "input" },
      { id: "y", class: "RealOutput", kind: "output" },
    ],
  },
  "Modelica.Blocks.Math.Product": {
    comment: "Output product of two inputs",
    ports: [
      { id: "u1", class: "RealInput", kind: "input" },
      { id: "u2", class: "RealInput", kind: "input" },
      { id: "y", class: "RealOutput", kind: "output" },
    ],
  },
  "Modelica.Blocks.Sources.Constant": {
    comment: "Generate constant real signal",
    ports: [{ id: "y", class: "RealOutput", kind: "output" }],
  },
  "Modelica.Blocks.Sources.Step": {
    comment: "Generate step real signal",
    ports: [{ id: "y", class: "RealOutput", kind: "output" }],
  },
  "Modelica.Blocks.Sources.Sine": {
    comment: "Generate sine real signal",
    ports: [{ id: "y", class: "RealOutput", kind: "output" }],
  },
  "Modelica.Blocks.Sources.Ramp": {
    comment: "Generate ramp real signal",
    ports: [{ id: "y", class: "RealOutput", kind: "output" }],
  },
  "Modelica.Blocks.Interfaces.RealInput": {
    comment: "Causal Real input connector",
    ports: [{ id: "y", class: "RealOutput", kind: "output" }],
  },
  "Modelica.Blocks.Interfaces.RealOutput": {
    comment: "Causal Real output connector",
    ports: [{ id: "u", class: "RealInput", kind: "input" }],
  },
};

/** By a part's name after "Modelica." (Electrical.Analog.Basic.Resistor). */
const PARTS: Readonly<Record<string, readonly string[]>> = {
  "Electrical.Analog.Basic.Resistor": ["resistance", "electric resistor", "ohm", "R", "load"],
  "Electrical.Analog.Basic.VariableResistor": ["potentiometer", "rheostat", "adjustable resistor", "pot"],
  "Electrical.Analog.Basic.Capacitor": ["capacitance", "farad", "condenser", "C"],
  "Electrical.Analog.Basic.Inductor": ["inductance", "coil", "henry", "choke", "L"],
  "Electrical.Analog.Basic.Ground": ["earth", "zero volt", "gnd", "reference"],
  "Electrical.Analog.Ideal.IdealDiode": ["rectifier", "one way", "valve", "diode"],
  "Electrical.Analog.Ideal.IdealClosingSwitch": ["switch", "contact", "relay", "button"],
  "Electrical.Analog.Sources.ConstantVoltage": ["battery", "dc source", "voltage source", "power supply"],
  "Electrical.Analog.Sources.SineVoltage": ["ac source", "alternating", "mains", "voltage source"],
  "Electrical.Analog.Sources.StepVoltage": ["voltage step", "switch on", "jump", "voltage source"],
  "Electrical.Analog.Sources.SignalVoltage": ["controlled voltage", "amplifier", "voltage source", "driver"],
  "Electrical.Analog.Sensors.VoltageSensor": ["voltmeter", "measure voltage", "probe", "volt meter"],
  "Electrical.Analog.Sensors.CurrentSensor": ["ammeter", "measure current", "probe", "ampere meter"],
  "Mechanics.Rotational.Components.Inertia": ["rotor", "flywheel", "turning mass", "moment of inertia"],
  "Mechanics.Rotational.Components.Spring": ["torsion spring", "stiffness", "elastic", "shaft"],
  "Mechanics.Rotational.Components.Damper": ["friction", "shock absorber", "dashpot", "viscous"],
  "Mechanics.Rotational.Components.Fixed": ["wall", "housing", "clamp", "ground"],
  "Mechanics.Rotational.Components.IdealGear": ["gearbox", "gear ratio", "transmission", "reducer"],
  "Mechanics.Rotational.Sources.Torque": ["motor", "drive", "actuator", "moment"],
  "Mechanics.Translational.Components.Mass": ["body", "weight", "slider", "block"],
  "Mechanics.Translational.Components.Spring": ["stiffness", "elastic", "coil spring", "suspension"],
  "Mechanics.Translational.Components.Damper": ["friction", "shock absorber", "dashpot", "viscous"],
  "Mechanics.Translational.Components.Fixed": ["wall", "ground", "clamp", "anchor"],
  "Mechanics.Translational.Sources.Force": ["push", "pull", "actuator", "load"],
  "Mechanics.MultiBody.World": ["gravity", "coordinate system", "3d world", "ground"],
  "Mechanics.MultiBody.Joints.Revolute": ["hinge", "pivot", "rotary joint", "pin"],
  "Mechanics.MultiBody.Joints.Prismatic": ["slider", "rail", "linear joint", "cart"],
  "Mechanics.MultiBody.Parts.Body": ["mass", "rigid body", "weight", "link"],
  "Thermal.HeatTransfer.Components.HeatCapacitor": ["thermal mass", "heat storage", "warm body", "heat capacity"],
  "Thermal.HeatTransfer.Components.ThermalConductor": ["conduction", "insulation", "wall", "heat flow"],
  "Fluid.Pipes.StaticPipe": ["tube", "duct", "hose", "pressure loss"],
  "Fluid.Valves.ValveLinear": ["tap", "throttle", "flow control", "restriction"],
  "Fluid.Sources.MassFlowSource_T": ["pump", "inflow", "supply", "flow source"],
  "Blocks.Continuous.Integrator": ["integral", "1/s", "accumulate", "sum over time"],
  "Blocks.Continuous.Derivative": ["differentiate", "rate of change", "slope", "d/dt"],
  "Blocks.Continuous.FirstOrder": ["low pass", "lag", "filter", "pt1"],
  "Blocks.Continuous.PID": ["controller", "regulator", "feedback control", "tuning"],
  "Blocks.Continuous.LimPID": ["pid controller", "anti windup", "regulator", "limited pid"],
  "Blocks.Continuous.TransferFunction": ["tf", "laplace", "num den", "filter"],
  "Blocks.Continuous.StateSpace": ["matrices", "linear system", "abcd", "plant"],
  "Blocks.Math.Add": ["sum", "plus", "adder", "combine signals"],
  "Blocks.Math.Feedback": ["error", "minus", "subtract", "difference"],
  "Blocks.Math.Gain": ["multiply", "scale", "amplify", "factor"],
  "Blocks.Math.Product": ["multiply", "times", "multiplication", "mixer"],
  "Blocks.Nonlinear.Limiter": ["saturation", "clamp", "min max", "limit"],
  "Blocks.Nonlinear.FixedDelay": ["delay", "dead time", "transport delay", "shift"],
  "Blocks.Sources.Constant": ["number", "value", "setpoint", "fixed"],
  "Blocks.Sources.Step": ["jump", "step input", "switch on", "setpoint"],
  "Blocks.Sources.Sine": ["sine wave", "oscillator", "signal generator", "wave"],
  "Blocks.Sources.Ramp": ["slope", "linear rise", "increase", "sweep"],
};
export const PART_WORDS = new Map(Object.entries(PARTS).map(([name, alias]) => [`Modelica.${name}`, alias]));

/** `add` puts one in the model; `off` is why none can be added now, and the row that comes first. */
export const partItems = (
  classes: readonly string[],
  add: (cls: string) => void,
  off?: { why: string; first?: string },
): SearchItem[] =>
  classes.map((cls) => {
    const dot = cls.lastIndexOf(".");
    return {
      id: cls,
      label: cls.slice(dot + 1),
      alias: PART_WORDS.get(cls),
      description: KNOWN_METADATA[cls]?.comment,
      detail: cls.slice(0, dot).replace(/^Modelica\./, ""),
      group: "Parts",
      icon: "a-library",
      disabled: !!off,
      ...off,
      run: () => add(cls),
    };
  });
