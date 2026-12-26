import { describe, expect, it } from "vitest";
import {
  classifySignal,
  coverageShare,
  detectDeadZones,
  interpolate,
  optimize,
  sampleReadings,
  DEFAULT_ROUTER,
  CELL,
} from "@/lib/wifi";

describe("signal classification", () => {
  it("treats anything below -80 dBm as a dead zone", () => {
    expect(classifySignal(-81)).toBe("dead");
    expect(classifySignal(-80)).toBe("weak");
    expect(classifySignal(-70)).toBe("fair");
    expect(classifySignal(-60)).toBe("good");
    expect(classifySignal(-50)).toBe("excellent");
  });
});

describe("dead zone detection", () => {
  it("merges touching dead cells into one zone and keeps separate ones apart", () => {
    const c = CELL / 2;
    const cells = [
      { x: c, y: c, dbm: -85 },
      { x: c + CELL, y: c, dbm: -90 },
      { x: c + 2 * CELL, y: c, dbm: -60 },
      { x: c + 3 * CELL, y: c, dbm: -82 },
    ];
    const zones = detectDeadZones(cells);
    expect(zones).toHaveLength(2);
    expect(zones[0]?.areaM2).toBe(0.5);
    expect(zones[0]?.worstDbm).toBe(-90);
    expect(zones[1]?.areaM2).toBe(0.25);
  });
});

describe("interpolation and coverage", () => {
  it("returns the measured value at a reading and a blend in between", () => {
    const readings = [
      { id: "a", x: 0, y: 0, dbm: -40 },
      { id: "b", x: 100, y: 0, dbm: -80 },
    ];
    expect(interpolate(readings, { x: 0, y: 0 })).toBe(-40);
    expect(interpolate(readings, { x: 50, y: 0 })).toBeCloseTo(-60);
    expect(interpolate([], { x: 5, y: 5 })).toBeNull();
  });

  it("counts -70 dBm and better as covered", () => {
    expect(coverageShare([{ dbm: -70 }, { dbm: -71 }, { dbm: -40 }, { dbm: -90 }])).toBe(0.5);
  });
});

describe("optimisation", () => {
  it("never suggests a spot worse than the current router position", () => {
    const o = optimize(DEFAULT_ROUTER, sampleReadings());
    expect(o.move?.coverage ?? 0).toBeGreaterThanOrEqual(o.currentCoverage);
    expect(o.extender?.coverage ?? 0).toBeGreaterThanOrEqual(o.currentCoverage);
  });
});
