import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { Minus, Plus, Maximize } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  CELL,
  PLAN_H,
  PLAN_W,
  ROOMS,
  WALLS,
  type Cell,
  type DeadZone,
  type Point,
  type Reading,
} from "@/lib/wifi";

const RATIO = PLAN_H / PLAN_W;
const MIN_W = PLAN_W / 6;

type View = { x: number; y: number; w: number };

function clampView(v: View): View {
  const w = Math.min(PLAN_W, Math.max(MIN_W, v.w));
  return {
    w,
    x: Math.min(PLAN_W - w, Math.max(0, v.x)),
    y: Math.min(PLAN_H - w * RATIO, Math.max(0, v.y)),
  };
}

// Zoom to width `nextW` while keeping the point at fraction (fx, fy) of the viewport still.
function zoomAt(v: View, fx: number, fy: number, nextW: number): View {
  const w = Math.min(PLAN_W, Math.max(MIN_W, nextW));
  const sx = v.x + fx * v.w;
  const sy = v.y + fy * v.w * RATIO;
  return clampView({ w, x: sx - fx * w, y: sy - fy * w * RATIO });
}

const STOPS: [number, string][] = [
  [-90, "var(--signal-dead)"],
  [-80, "var(--signal-weak)"],
  [-70, "var(--signal-fair)"],
  [-60, "var(--signal-good)"],
  [-50, "var(--signal-excellent)"],
];

export function signalColor(dbm: number): string {
  const first = STOPS[0];
  const last = STOPS[STOPS.length - 1];
  if (!first || !last) return "currentColor";
  if (dbm <= first[0]) return first[1];
  if (dbm >= last[0]) return last[1];
  for (let i = 1; i < STOPS.length; i++) {
    const a = STOPS[i - 1];
    const b = STOPS[i];
    if (a && b && dbm <= b[0]) {
      const t = Math.round(((dbm - a[0]) / (b[0] - a[0])) * 100);
      return `color-mix(in oklch, ${b[1]} ${t}%, ${a[1]})`;
    }
  }
  return last[1];
}

type Props = {
  cells: Cell[];
  readings: Reading[];
  zones: DeadZone[];
  router: Point;
  suggestedRouter: Point | null;
  suggestedExtender: Point | null;
  selectedId: string | null;
  onAdd: (p: Point) => void;
  onSelect: (id: string | null) => void;
  onMoveRouter: (p: Point) => void;
};

type Gesture = {
  mode: "idle" | "tap" | "pan" | "router" | "pinch";
  startX: number;
  startY: number;
  readingId: string | null;
  lastDist: number;
};

export function FloorPlan(props: Props) {
  const { cells, readings, zones, router, suggestedRouter, suggestedExtender, selectedId } = props;
  const svgRef = useRef<SVGSVGElement>(null);
  const [view, setView] = useState<View>({ x: 0, y: 0, w: PLAN_W });
  const viewRef = useRef(view);
  useEffect(() => {
    viewRef.current = view;
  }, [view]);

  const pointers = useRef(new Map<number, Point>());
  const gesture = useRef<Gesture>({ mode: "idle", startX: 0, startY: 0, readingId: null, lastDist: 0 });

  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const dy = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 100 : 1);
      const fx = (e.clientX - rect.left) / rect.width;
      const fy = (e.clientY - rect.top) / rect.height;
      setView((v) => zoomAt(v, fx, fy, v.w * Math.exp(dy * 0.0015)));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  const toPlan = (clientX: number, clientY: number): Point => {
    const el = svgRef.current;
    const v = viewRef.current;
    if (!el) return { x: 0, y: 0 };
    const rect = el.getBoundingClientRect();
    return {
      x: Math.min(PLAN_W, Math.max(0, v.x + ((clientX - rect.left) / rect.width) * v.w)),
      y: Math.min(PLAN_H, Math.max(0, v.y + ((clientY - rect.top) / rect.height) * v.w * RATIO)),
    };
  };

  const pinchInfo = () => {
    const [a, b] = [...pointers.current.values()];
    if (!a || !b) return null;
    return { dist: Math.hypot(a.x - b.x, a.y - b.y), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
  };

  const onPointerDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gesture.current;
    if (pointers.current.size === 2) {
      g.mode = "pinch";
      g.lastDist = pinchInfo()?.dist ?? 0;
      return;
    }
    const target = e.target as Element;
    g.startX = e.clientX;
    g.startY = e.clientY;
    if (target.closest("[data-router]")) {
      g.mode = "router";
    } else {
      g.mode = "tap";
      g.readingId = target.closest("[data-reading-id]")?.getAttribute("data-reading-id") ?? null;
    }
  };

  const onPointerMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    const prev = pointers.current.get(e.pointerId);
    if (!prev) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gesture.current;
    const rect = e.currentTarget.getBoundingClientRect();
    if (g.mode === "router") {
      props.onMoveRouter(toPlan(e.clientX, e.clientY));
    } else if (g.mode === "pinch") {
      const p = pinchInfo();
      if (!p || p.dist === 0 || g.lastDist === 0) return;
      const k = g.lastDist / p.dist;
      const fx = (p.mx - rect.left) / rect.width;
      const fy = (p.my - rect.top) / rect.height;
      setView((v) => zoomAt(v, fx, fy, v.w * k));
      g.lastDist = p.dist;
    } else {
      if (g.mode === "tap" && Math.hypot(e.clientX - g.startX, e.clientY - g.startY) > 5)
        g.mode = "pan";
      if (g.mode === "pan") {
        const dx = e.clientX - prev.x;
        const dy = e.clientY - prev.y;
        setView((v) =>
          clampView({ ...v, x: v.x - (dx / rect.width) * v.w, y: v.y - (dy / rect.width) * v.w }),
        );
      }
    }
  };

  const onPointerUp = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.delete(e.pointerId);
    const g = gesture.current;
    if (g.mode === "tap" && e.type === "pointerup") {
      if (g.readingId) props.onSelect(g.readingId);
      else props.onAdd(toPlan(e.clientX, e.clientY));
    }
    g.mode = "idle";
    g.readingId = null;
  };

  const heat = useMemo(
    () =>
      cells.map((c) => (
        <rect
          key={`${c.x}-${c.y}`}
          x={c.x - CELL / 2}
          y={c.y - CELL / 2}
          width={CELL + 0.5}
          height={CELL + 0.5}
          style={{ fill: signalColor(c.dbm) }}
        />
      )),
    [cells],
  );

  const zoomBy = (k: number) => setView((v) => zoomAt(v, 0.5, 0.5, v.w * k));

  return (
    <div className="relative overflow-hidden rounded-lg border bg-plan">
      <svg
        ref={svgRef}
        role="application"
        aria-label="Floor plan signal map"
        viewBox={`${view.x} ${view.y} ${view.w} ${view.w * RATIO}`}
        className="block aspect-[5/3] w-full cursor-crosshair touch-none select-none"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        <g opacity={0.6}>{heat}</g>

        {ROOMS.map((r) => (
          <text
            key={r.id}
            x={r.x + 14}
            y={r.y + 28}
            className="pointer-events-none fill-foreground/80 font-sans text-[15px] font-medium uppercase tracking-widest"
          >
            {r.name}
          </text>
        ))}

        <g className="pointer-events-none stroke-plan-line" strokeLinecap="square">
          <rect x={2} y={2} width={PLAN_W - 4} height={PLAN_H - 4} fill="none" strokeWidth={6} />
          {WALLS.map((w, i) => (
            <line key={i} x1={w.x1} y1={w.y1} x2={w.x2} y2={w.y2} strokeWidth={5} />
          ))}
        </g>

        {zones.map((z) => (
          <g key={z.id} className="pointer-events-none">
            <circle
              cx={z.centre.x}
              cy={z.centre.y}
              r={Math.max(22, Math.sqrt(z.areaM2) * 14)}
              className="fill-none stroke-foreground"
              strokeWidth={2}
              strokeDasharray="6 6"
            />
            <text
              x={z.centre.x}
              y={z.centre.y + 5}
              textAnchor="middle"
              className="fill-foreground font-mono text-[14px] font-bold"
            >
              DZ{z.id}
            </text>
          </g>
        ))}

        {suggestedRouter && (
          <g className="pointer-events-none">
            <line
              x1={router.x}
              y1={router.y}
              x2={suggestedRouter.x}
              y2={suggestedRouter.y}
              className="stroke-primary"
              strokeWidth={2}
              strokeDasharray="4 8"
            />
            <circle
              cx={suggestedRouter.x}
              cy={suggestedRouter.y}
              r={18}
              className="fill-background/70 stroke-primary"
              strokeWidth={3}
              strokeDasharray="5 4"
            />
            <text
              x={suggestedRouter.x}
              y={suggestedRouter.y + 5}
              textAnchor="middle"
              className="fill-primary font-mono text-[13px] font-bold"
            >
              R*
            </text>
          </g>
        )}

        {suggestedExtender && (
          <g className="pointer-events-none">
            <rect
              x={suggestedExtender.x - 16}
              y={suggestedExtender.y - 16}
              width={32}
              height={32}
              rx={6}
              className="fill-background/70 stroke-signal-good"
              strokeWidth={3}
              strokeDasharray="5 4"
            />
            <text
              x={suggestedExtender.x}
              y={suggestedExtender.y + 5}
              textAnchor="middle"
              className="fill-signal-good font-mono text-[13px] font-bold"
            >
              E*
            </text>
          </g>
        )}

        {readings.map((r) => (
          <g key={r.id} data-reading-id={r.id} className="cursor-pointer">
            <circle
              cx={r.x}
              cy={r.y}
              r={selectedId === r.id ? 15 : 11}
              className={selectedId === r.id ? "stroke-foreground" : "stroke-background"}
              strokeWidth={3}
              style={{ fill: signalColor(r.dbm) }}
            />
            <text
              x={r.x}
              y={r.y - 18}
              textAnchor="middle"
              className="fill-foreground stroke-background font-mono text-[13px] font-bold [paint-order:stroke]"
              strokeWidth={4}
            >
              {r.dbm}
            </text>
          </g>
        ))}

        <g data-router className="cursor-grab">
          <circle cx={router.x} cy={router.y} r={30} className="fill-primary/15" />
          <circle
            cx={router.x}
            cy={router.y}
            r={19}
            className="fill-primary stroke-background"
            strokeWidth={3}
          />
          <text
            x={router.x}
            y={router.y + 5}
            textAnchor="middle"
            className="pointer-events-none fill-primary-foreground font-mono text-[14px] font-bold"
          >
            R
          </text>
        </g>
      </svg>

      <div className="absolute right-3 top-3 flex flex-col gap-1">
        <Button size="icon" variant="secondary" aria-label="Zoom in" onClick={() => zoomBy(0.7)}>
          <Plus />
        </Button>
        <Button size="icon" variant="secondary" aria-label="Zoom out" onClick={() => zoomBy(1 / 0.7)}>
          <Minus />
        </Button>
        <Button
          size="icon"
          variant="secondary"
          aria-label="Fit plan"
          onClick={() => setView({ x: 0, y: 0, w: PLAN_W })}
        >
          <Maximize />
        </Button>
      </div>
    </div>
  );
}
