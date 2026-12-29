// The Rover Mk2, a board that does not exist: what the pinout's tests and demo draw.
import type { PinoutPicture } from "../../src/pinout/index.ts";

export const ROVER: PinoutPicture = {
  size: [300, 200],
  light: [40, 170],
  shapes: [
    {
      path: "M10 0H290A10 10 0 0 1 300 10V190A10 10 0 0 1 290 200H10A10 10 0 0 1 0 190V10A10 10 0 0 1 10 0Z",
      look: "board",
    },
    { rect: [262, 68, 58, 44], round: 3, look: "metal" },
    { rect: [108, 92, 84, 40], round: 3, look: "chip" },
    { rect: [30, 2, 240, 13], round: 2, look: "header" },
    { rect: [2, 50, 13, 80], round: 2, look: "header" },
    { text: "RV48", at: [150, 116], look: "part", align: "middle" },
    { text: "Rover Mk2", at: [150, 70], look: "name", align: "middle" },
    { text: "ON", at: [50, 174], look: "small" },
  ],
  pins: [
    ...Array.from({ length: 12 }, (_, i) => ({ pin: `D${i + 1}`, at: [40 + 20 * i, 8] as [number, number] })),
    { pin: "IN1", at: [8, 60] },
    { pin: "IN2", at: [8, 90] },
    { pin: "IN3", at: [8, 120] },
    { pin: "5V", at: [292, 140] },
    { pin: "GND", at: [292, 165] },
  ],
};
