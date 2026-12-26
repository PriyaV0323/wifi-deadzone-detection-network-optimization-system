import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { MapPin, RotateCcw, Trash2, Wifi } from "lucide-react";

import { FloorPlan, signalColor } from "@/components/FloorPlan";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  DEFAULT_ROUTER,
  LEVEL_LABEL,
  UNITS_PER_M,
  buildGrid,
  classifySignal,
  coverageShare,
  detectDeadZones,
  optimize,
  roomAt,
  sampleReadings,
  type Point,
  type Reading,
} from "@/lib/wifi";

const TITLE = "WiFi Deadzone Detection & Network Optimization System";
const DESCRIPTION =
  "Map WiFi signal strength on a floor plan, find dead zones and get router and extender placement suggestions.";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

const pct = (n: number) => `${Math.round(n * 100)}%`;

const LEGEND = [
  { label: "Excellent", range: "-50 or better", dbm: -45 },
  { label: "Good", range: "-60 to -50", dbm: -60 },
  { label: "Fair", range: "-70 to -60", dbm: -70 },
  { label: "Weak", range: "-80 to -70", dbm: -80 },
  { label: "Dead zone", range: "below -80", dbm: -95 },
];

function Index() {
  const [readings, setReadings] = useState<Reading[]>(sampleReadings);
  const [router, setRouter] = useState<Point>(DEFAULT_ROUTER);
  const [nextDbm, setNextDbm] = useState(-65);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const cells = useMemo(() => buildGrid(router, readings), [router, readings]);
  const zones = useMemo(() => detectDeadZones(cells), [cells]);
  const plan = useMemo(() => optimize(router, readings), [router, readings]);

  const coverage = coverageShare(cells);
  const deadArea = zones.reduce((s, z) => s + z.areaM2, 0);
  const avg =
    readings.length > 0 ? readings.reduce((s, r) => s + r.dbm, 0) / readings.length : null;

  const moveGain = plan.move ? plan.move.coverage - plan.currentCoverage : 0;
  const extGain = plan.extender ? plan.extender.coverage - plan.currentCoverage : 0;
  const showMove = plan.move !== null && moveGain >= 0.03;
  const showExt = plan.extender !== null && extGain >= 0.03;

  const addReading = (p: Point) => {
    const id = crypto.randomUUID();
    setReadings((rs) => [...rs, { id, x: Math.round(p.x), y: Math.round(p.y), dbm: nextDbm }]);
    setSelectedId(id);
  };
  const removeReading = (id: string) => {
    setReadings((rs) => rs.filter((r) => r.id !== id));
    setSelectedId((s) => (s === id ? null : s));
  };

  const stats = [
    { label: "Coverage", value: pct(coverage), hint: "area at -70 dBm or better" },
    { label: "Dead zones", value: String(zones.length), hint: `${deadArea.toFixed(1)} m² affected` },
    { label: "Average signal", value: avg === null ? "—" : `${Math.round(avg)} dBm`, hint: "across your readings" },
    { label: "Readings", value: String(readings.length), hint: "spots measured" },
  ];

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b">
        <div className="mx-auto grid max-w-[1400px] grid-cols-[minmax(0,1fr)_auto] items-center gap-4 px-4 py-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex size-10 shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground">
              <Wifi className="size-5" />
            </div>
            <div className="min-w-0">
              <h1 className="truncate text-lg font-semibold tracking-tight sm:text-xl">
                WiFi Deadzone Detection
              </h1>
              <p className="truncate text-sm text-muted-foreground">Network Optimization System</p>
            </div>
          </div>
          <div className="flex shrink-0 gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setReadings(sampleReadings());
                setRouter(DEFAULT_ROUTER);
                setSelectedId(null);
              }}
            >
              <RotateCcw /> <span className="hidden sm:inline">Load sample survey</span>
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setReadings([]);
                setSelectedId(null);
              }}
            >
              <Trash2 /> <span className="hidden sm:inline">Clear readings</span>
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1400px] space-y-4 px-4 py-5 sm:px-6">
        <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {stats.map((s) => (
            <div key={s.label} className="rounded-lg border bg-card p-4">
              <p className="text-xs uppercase tracking-widest text-muted-foreground">{s.label}</p>
              <p className="mt-1 font-mono text-2xl font-bold" data-testid={`stat-${s.label}`}>
                {s.value}
              </p>
              <p className="text-xs text-muted-foreground">{s.hint}</p>
            </div>
          ))}
        </section>

        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
          <section className="min-w-0 space-y-3">
            <div className="rounded-lg border bg-card p-4">
              <div className="flex items-center justify-between gap-4">
                <label htmlFor="next-dbm" className="text-sm font-medium">
                  Signal for the next reading
                </label>
                <span
                  className="rounded-md px-2 py-0.5 font-mono text-sm font-bold text-background"
                  style={{ backgroundColor: signalColor(nextDbm) }}
                >
                  {nextDbm} dBm · {LEVEL_LABEL[classifySignal(nextDbm)]}
                </span>
              </div>
              <Slider
                id="next-dbm"
                aria-label="Signal for the next reading"
                className="mt-3"
                min={-95}
                max={-30}
                step={1}
                value={[nextDbm]}
                onValueChange={(v) => setNextDbm(v[0] ?? nextDbm)}
              />
              <p className="mt-3 text-sm text-muted-foreground">
                Set the strength your phone or laptop shows, then click that spot on the plan. Drag
                the round <span className="font-mono text-primary">R</span> marker to where your
                router sits. Scroll to zoom, drag to move around.
              </p>
            </div>

            <FloorPlan
              cells={cells}
              readings={readings}
              zones={zones}
              router={router}
              suggestedRouter={showMove && plan.move ? plan.move.pos : null}
              suggestedExtender={showExt && plan.extender ? plan.extender.pos : null}
              selectedId={selectedId}
              onAdd={addReading}
              onSelect={setSelectedId}
              onMoveRouter={setRouter}
            />

            <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-muted-foreground">
              {LEGEND.map((l) => (
                <span key={l.label} className="flex items-center gap-2">
                  <span
                    className="size-3 rounded-sm"
                    style={{ backgroundColor: signalColor(l.dbm) }}
                  />
                  <span className="text-foreground">{l.label}</span>
                  <span className="font-mono">{l.range}</span>
                </span>
              ))}
            </div>
            {readings.length === 0 && (
              <p className="text-sm text-muted-foreground">
                No readings yet — the colours show an estimate from the router position alone.
              </p>
            )}
          </section>

          <aside className="min-w-0">
            <Tabs defaultValue="zones" className="rounded-lg border bg-card p-4">
              <TabsList className="grid w-full grid-cols-3">
                <TabsTrigger value="zones">Dead zones</TabsTrigger>
                <TabsTrigger value="optimize">Optimize</TabsTrigger>
                <TabsTrigger value="readings">Readings</TabsTrigger>
              </TabsList>

              <TabsContent value="zones" className="space-y-2 pt-2">
                {zones.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    No dead zones found. Every measured area is at -80 dBm or better.
                  </p>
                ) : (
                  zones.map((z) => (
                    <div key={z.id} className="rounded-md border bg-background/50 p-3">
                      <div className="flex items-center justify-between gap-2">
                        <p className="font-medium">
                          <span className="mr-2 font-mono text-signal-dead">DZ{z.id}</span>
                          {z.room}
                        </p>
                        <span className="font-mono text-sm text-muted-foreground">
                          {z.areaM2.toFixed(1)} m²
                        </span>
                      </div>
                      <p className="mt-1 text-sm text-muted-foreground">
                        Weakest point {Math.round(z.worstDbm)} dBm,{" "}
                        {(
                          Math.hypot(z.centre.x - router.x, z.centre.y - router.y) / UNITS_PER_M
                        ).toFixed(1)}{" "}
                        m from the router.
                      </p>
                    </div>
                  ))
                )}
              </TabsContent>

              <TabsContent value="optimize" className="space-y-3 pt-2">
                <p className="text-sm text-muted-foreground">
                  Estimates from distance and walls, adjusted to match your readings. Today's router
                  spot is expected to cover{" "}
                  <span className="font-mono text-foreground">{pct(plan.currentCoverage)}</span> of
                  the floor.
                </p>
                {showMove && plan.move && (
                  <div className="rounded-md border border-primary/50 bg-background/50 p-3">
                    <p className="font-medium">
                      <span className="mr-2 font-mono text-primary">R*</span>Move the router to the{" "}
                      {plan.move.room}
                    </p>
                    <p className="mt-1 text-sm text-muted-foreground">
                      Expected coverage {pct(plan.move.coverage)} (+{Math.round(moveGain * 100)}{" "}
                      points).
                    </p>
                    <Button
                      size="sm"
                      className="mt-3"
                      onClick={() => plan.move && setRouter(plan.move.pos)}
                    >
                      <MapPin /> Try this position
                    </Button>
                  </div>
                )}
                {showExt && plan.extender && (
                  <div className="rounded-md border border-signal-good/50 bg-background/50 p-3">
                    <p className="font-medium">
                      <span className="mr-2 font-mono text-signal-good">E*</span>Add an extender in
                      the {plan.extender.room}
                    </p>
                    <p className="mt-1 text-sm text-muted-foreground">
                      Keeps the router where it is. Expected coverage {pct(plan.extender.coverage)}{" "}
                      (+{Math.round(extGain * 100)} points).
                    </p>
                  </div>
                )}
                {!showMove && !showExt && (
                  <p className="text-sm text-muted-foreground">
                    The router is already close to its best position — no change would add
                    meaningful coverage.
                  </p>
                )}
                <p className="text-xs text-muted-foreground">
                  The map keeps showing what you measured. After moving the router for real, clear
                  the readings and measure again.
                </p>
              </TabsContent>

              <TabsContent value="readings" className="pt-2">
                {readings.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    Click anywhere on the plan to add your first reading.
                  </p>
                ) : (
                  <ul className="max-h-[520px] space-y-1 overflow-y-auto pr-1">
                    {readings.map((r) => (
                      <li
                        key={r.id}
                        className={`grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-md border px-3 py-1.5 ${
                          selectedId === r.id ? "border-primary bg-accent" : "bg-background/50"
                        }`}
                      >
                        <span
                          className="size-3 rounded-full"
                          style={{ backgroundColor: signalColor(r.dbm) }}
                        />
                        <button
                          type="button"
                          className="min-w-0 text-left"
                          onClick={() => setSelectedId(r.id)}
                        >
                          <span className="block truncate text-sm">
                            {roomAt(r)?.name ?? "Outside"}
                          </span>
                          <span className="font-mono text-xs text-muted-foreground">
                            {r.dbm} dBm · {LEVEL_LABEL[classifySignal(r.dbm)]}
                          </span>
                        </button>
                        <Button
                          size="icon"
                          variant="ghost"
                          aria-label={`Delete reading ${r.dbm} dBm`}
                          onClick={() => removeReading(r.id)}
                        >
                          <Trash2 />
                        </Button>
                      </li>
                    ))}
                  </ul>
                )}
              </TabsContent>
            </Tabs>
          </aside>
        </div>
      </main>
    </div>
  );
}
