import { describe, expect, it } from "vitest";
import { spectreSpiritFor1_0 } from "./reprice-spectres.mjs";

describe("PoE2 1.0 Spectre reservation", () => {
  it("uses the client threshold, discount clamp, and minimum reservation", () => {
    expect([0, 100, 180, 200].map(spectreSpiritFor1_0)).toEqual([10, 32, 77, 84]);
  });

  it("truncates the signed discount before rounding down the final Spirit cost", () => {
    expect([160, 135, 115].map(spectreSpiritFor1_0)).toEqual([65, 50, 39]);
  });
});
