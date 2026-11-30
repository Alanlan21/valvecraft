import { describe, expect, it } from "vitest";
import {
  ALL_VALVES,
  OPEN,
  formatValves,
  fromBooleans,
  lowering,
  parseValves,
  toBooleans,
  valves,
} from "./valves";

describe("valves", () => {
  it("monta a bitmask (1 = bit 0, 2 = bit 1, 3 = bit 2)", () => {
    expect(valves()).toBe(OPEN);
    expect(valves(1, 3)).toBe(5);
    expect(valves(3, 1)).toBe(valves(1, 3));
    expect(valves(1, 2, 3)).toBe(7);
  });

  it("formata e lê", () => {
    expect(formatValves(OPEN)).toBe("0");
    expect(formatValves(valves(1, 3))).toBe("1-3");
    expect(parseValves("1-2-3")).toBe(7);
    expect(parseValves("13")).toBe(5);
    expect(parseValves("2, 3")).toBe(6);
    expect(parseValves("0")).toBe(OPEN);
    expect(parseValves("4")).toBeNull();
  });

  it("ida e volta com o formato da v1 ([b1, b2, b3])", () => {
    for (const v of ALL_VALVES) expect(fromBooleans(toBooleans(v))).toBe(v);
  });

  it("abaixamento: 1 = 2 st, 2 = 1 st, 3 = 3 st (somam)", () => {
    expect(ALL_VALVES.map(lowering)).toEqual([0, 2, 1, 3, 3, 5, 4, 6]);
  });
});
