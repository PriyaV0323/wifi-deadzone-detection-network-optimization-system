// Signal maths for the WiFi survey: classification, interpolation between
// readings, dead zone detection and placement suggestions.

export const PLAN_W = 1000;
export const PLAN_H = 600;
export const UNITS_PER_M = 50; // plan is 20 m x 12 m
export const CELL = 25; // heatmap cell, 0.5 m
const COARSE = 50; // optimisation cell, 1 m

export const DEAD_BELOW = -80; // dBm: below this a spot counts as a dead zone
export const USABLE_FROM = -70; // dBm: at or above this a spot counts as covered

export type Point = { x: number; y: number };
export type Reading = Point & { id: string; dbm: number };
export type Room = { id: string; name: string; x: number; y: number; w: number; h: number };
export type Wall = { x1: number; y1: number; x2: number; y2: number };
export type Cell = Point & { dbm: number };
export type SignalLevel = "excellent" | "good" | "fair" | "weak" | "dead";

export const ROOMS: Room[] = [
  { id: "living", name: "Living room", x: 0, y: 0, w: 450, h: 350 },
  { id: "kitchen", name: "Kitchen", x: 450, y: 0, w: 250, h: 250 },
  { id: "hall", name: "Hallway", x: 450, y: 250, w: 250, h: 100 },
  { id: "bed1", name: "Bedroom 1", x: 700, y: 0, w: 300, h: 300 },
  { id: "bath", name: "Bathroom", x: 700, y: 300, w: 300, h: 300 },
  { id: "study", name: "Study", x: 0, y: 350, w: 300, h: 250 },
  { id: "bed2", name: "Bedroom 2", x: 300, y: 350, w: 400, h: 250 },
];

export const WALLS: Wall[] = [
  { x1: 450, y1: 0, x2: 450, y2: 100 },
  { x1: 450, y1: 160, x2: 450, y2: 250 },
  { x1: 450, y1: 250, x2: 540, y2: 250 },
  { x1: 600, y1: 250, x2: 700, y2: 250 },
  { x1: 700, y1: 0, x2: 700, y2: 255 },
  { x1: 700, y1: 295, x2: 700, y2: 310 },
  { x1: 700, y1: 345, x2: 700, y2: 600 },
  { x1: 700, y1: 300, x2: 1000, y2: 300 },
  { x1: 0, y1: 350, x2: 200, y2: 350 },
  { x1: 260, y1: 350, x2: 520, y2: 350 },
  { x1: 580, y1: 350, x2: 700, y2: 350 },
  { x1: 300, y1: 350, x2: 300, y2: 600 },
];

export const DEFAULT_ROUTER: Point = { x: 110, y: 110 };

export function classifySignal(dbm: number): SignalLevel {
  if (dbm >= -50) return "excellent";
  if (dbm >= -60) return "good";
  if (dbm >= USABLE_FROM) return "fair";
  if (dbm >= DEAD_BELOW) return "weak";
  return "dead";
}

export const LEVEL_LABEL: Record<SignalLevel, string> = {
  excellent: "Excellent",
  good: "Good",
  fair: "Fair",
  weak: "Weak",
  dead: "Dead zone",
};

export function roomAt(p: Point): Room | undefined {
  return ROOMS.find((r) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h);
}

function orient(ax: number, ay: number, bx: number, by: number, cx: number, cy: number) {
  return Math.sign((bx - ax) * (cy - ay) - (by - ay) * (cx - ax));
}

export function wallsBetween(a: Point, b: Point): number {
  let n = 0;
  for (const w of WALLS) {
    const o1 = orient(a.x, a.y, b.x, b.y, w.x1, w.y1);
    const o2 = orient(a.x, a.y, b.x, b.y, w.x2, w.y2);
    const o3 = orient(w.x1, w.y1, w.x2, w.y2, a.x, a.y);
    const o4 = orient(w.x1, w.y1, w.x2, w.y2, b.x, b.y);
    if (o1 !== o2 && o3 !== o4) n++;
  }
  return n;
}

/** Expected signal at `p` from an access point at `ap` (distance loss plus 6 dB per wall). */
export function predictSignal(ap: Point, p: Point, offset = 0): number {
  const metres = Math.max(0.5, Math.hypot(ap.x - p.x, ap.y - p.y) / UNITS_PER_M);
  return -38 + offset - 28 * Math.log10(metres) - 6 * wallsBetween(ap, p);
}

/** Inverse-distance-weighted estimate from the measured readings. */
export function interpolate(readings: Reading[], p: Point): number | null {
  if (readings.length === 0) return null;
  let sum = 0;
  let weights = 0;
  for (const r of readings) {
    const d2 = (r.x - p.x) ** 2 + (r.y - p.y) ** 2;
    if (d2 < 1) return r.dbm;
    const w = 1 / d2;
    sum += w * r.dbm;
    weights += w;
  }
  return sum / weights;
}

/** How far the real readings sit above or below the model, in dB. */
export function calibrate(router: Point, readings: Reading[]): number {
  if (readings.length === 0) return 0;
  const mean =
    readings.reduce((s, r) => s + (r.dbm - predictSignal(router, r)), 0) / readings.length;
  return Math.max(-15, Math.min(15, mean));
}

function centres(step: number): Point[] {
  const out: Point[] = [];
  for (let y = step / 2; y < PLAN_H; y += step)
    for (let x = step / 2; x < PLAN_W; x += step) out.push({ x, y });
  return out;
}

/** Signal map: measured readings when there are any, otherwise the model. */
export function buildGrid(router: Point, readings: Reading[]): Cell[] {
  return centres(CELL).map((p) => ({
    ...p,
    dbm: interpolate(readings, p) ?? predictSignal(router, p),
  }));
}

export function coverageShare(cells: { dbm: number }[]): number {
  if (cells.length === 0) return 0;
  return cells.filter((c) => c.dbm >= USABLE_FROM).length / cells.length;
}

export type DeadZone = {
  id: number;
  centre: Point;
  areaM2: number;
  worstDbm: number;
  room: string;
};

/** Groups touching cells below the dead threshold into zones, largest first. */
export function detectDeadZones(cells: Cell[], cell = CELL): DeadZone[] {
  const key = (x: number, y: number) => `${x}|${y}`;
  const dead = new Map<string, Cell>();
  for (const c of cells) if (c.dbm < DEAD_BELOW) dead.set(key(c.x, c.y), c);
  const seen = new Set<string>();
  const zones: DeadZone[] = [];
  for (const [k, start] of dead) {
    if (seen.has(k)) continue;
    seen.add(k);
    const stack = [start];
    const members: Cell[] = [];
    while (stack.length > 0) {
      const c = stack.pop();
      if (!c) break;
      members.push(c);
      for (const [dx, dy] of [
        [cell, 0],
        [-cell, 0],
        [0, cell],
        [0, -cell],
      ] as const) {
        const nk = key(c.x + dx, c.y + dy);
        const n = dead.get(nk);
        if (n && !seen.has(nk)) {
          seen.add(nk);
          stack.push(n);
        }
      }
    }
    const cx = members.reduce((s, m) => s + m.x, 0) / members.length;
    const cy = members.reduce((s, m) => s + m.y, 0) / members.length;
    const counts = new Map<string, number>();
    for (const m of members) {
      const name = roomAt(m)?.name ?? "Outside";
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }
    const room = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "Unknown";
    zones.push({
      id: 0,
      centre: { x: cx, y: cy },
      areaM2: members.length * (cell / UNITS_PER_M) ** 2,
      worstDbm: Math.min(...members.map((m) => m.dbm)),
      room,
    });
  }
  return zones.sort((a, b) => b.areaM2 - a.areaM2).map((z, i) => ({ ...z, id: i + 1 }));
}

export type Suggestion = { pos: Point; coverage: number; room: string };
export type Optimization = {
  currentCoverage: number;
  move: Suggestion | null;
  extender: Suggestion | null;
};

/** Searches the plan for a better router spot and for the best extender spot. */
export function optimize(router: Point, readings: Reading[]): Optimization {
  const offset = calibrate(router, readings);
  const pts = centres(COARSE);
  const fromRouter = pts.map((p) => predictSignal(router, p, offset));
  const currentCoverage = coverageShare(fromRouter.map((dbm) => ({ dbm })));

  let move: Suggestion | null = null;
  let extender: Suggestion | null = null;
  pts.forEach((c, ci) => {
    const fromC = pts.map((p) => predictSignal(c, p, offset));
    const cov = coverageShare(fromC.map((dbm) => ({ dbm })));
    if (!move || cov > move.coverage)
      move = { pos: c, coverage: cov, room: roomAt(c)?.name ?? "Unknown" };
    // An extender only helps where it still hears the router well.
    if ((fromRouter[ci] ?? -100) >= -65) {
      const both = coverageShare(
        fromC.map((dbm, i) => ({ dbm: Math.max(dbm - 3, fromRouter[i] ?? -100) })),
      );
      if (!extender || both > extender.coverage)
        extender = { pos: c, coverage: both, room: roomAt(c)?.name ?? "Unknown" };
    }
  });
  return { currentCoverage, move, extender };
}

/** Example walk-through survey so the plan is not empty on first open. */
export function sampleReadings(): Reading[] {
  const spots: Point[] = [
    { x: 200, y: 90 }, { x: 90, y: 270 }, { x: 350, y: 220 }, { x: 400, y: 60 },
    { x: 540, y: 80 }, { x: 640, y: 190 }, { x: 570, y: 300 }, { x: 670, y: 320 },
    { x: 780, y: 90 }, { x: 930, y: 60 }, { x: 900, y: 240 }, { x: 790, y: 400 },
    { x: 930, y: 520 }, { x: 100, y: 430 }, { x: 220, y: 550 }, { x: 380, y: 430 },
    { x: 530, y: 540 }, { x: 650, y: 440 },
  ];
  return spots.map((p, i) => ({
    ...p,
    id: `sample-${i + 1}`,
    dbm: Math.round(predictSignal(DEFAULT_ROUTER, p) + (((i * 37) % 7) - 3)),
  }));
}
