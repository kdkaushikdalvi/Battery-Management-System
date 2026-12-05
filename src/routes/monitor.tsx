import { createFileRoute } from "@tanstack/react-router";
import { useBms } from "@/lib/bms-context";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  INPUT_REGISTERS, CELL_BASE, CELL_MAX, TEMP_BASE, TEMP_MAX, SN_BASE, SN_LEN,
  SYSTEM_STATUS_BITS, RUNNING_STATUS, WARNING_BITS, PROTECTION_BITS, flags32,
} from "@/lib/registers";
import { scaleValue, regsToAscii } from "@/lib/modbus";

export const Route = createFileRoute("/monitor")({
  head: () => ({
    meta: [
      { title: "Live monitoring · JBD BMS Modbus" },
      { name: "description", content: "Live BMS values read with Modbus function 0x04 (input registers)." },
      { property: "og:title", content: "Live monitoring · JBD BMS Modbus" },
      { property: "og:description", content: "Live BMS values read with Modbus function 0x04." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: MonitorPage,
});

function Stat({ label, value, unit }: { label: string; value: string; unit?: string }) {
  return (
    <div className="rounded border border-border bg-card p-3">
      <div className="text-[11px] uppercase tracking-wide text-muted-foreground">{label}</div>
      <div className="mt-1 font-mono text-2xl font-semibold">{value}<span className="ml-1 text-sm text-muted-foreground">{unit}</span></div>
    </div>
  );
}

function Flags({ title, names, word, tone }: { title: string; names: string[]; word: number; tone: "warn" | "bad" | "ok" }) {
  const on = tone === "bad" ? "bg-destructive/20 text-destructive border-destructive/50" : tone === "warn" ? "bg-warning/20 text-warning border-warning/50" : "bg-success/20 text-success border-success/50";
  return (
    <Card>
      <CardHeader className="pb-2"><CardTitle className="text-sm">{title}</CardTitle></CardHeader>
      <CardContent className="flex flex-wrap gap-1.5">
        {names.map((n, i) => {
          const active = Math.floor(word / 2 ** i) % 2 === 1;
          return <span key={n + i} className={`rounded border px-2 py-0.5 text-xs ${active ? on : "border-border text-muted-foreground"}`}>{n}</span>;
        })}
      </CardContent>
    </Card>
  );
}

function MonitorPage() {
  const b = useBms();
  const { polling, intervalMs, setIntervalMs, pollError: lastError, lastUpdate } = b;
  const v = b.inputValues;
  const hasModule = b.modules.includes(b.settings.slave);
  const g = (a: number) => v.get(a);

  const fmt = (a: number, digits: number, scale = 1, offset = 0, signed = false) => {
    const raw = g(a);
    return raw === undefined ? "—" : scaleValue(raw, scale, offset, signed).toFixed(digits);
  };
  const nCells = Math.min(g(0x1029) ?? 0, CELL_MAX);
  const nTemps = Math.min(g(0x103a) ?? 0, TEMP_MAX);
  const cells = Array.from({ length: nCells }, (_, i) => g(CELL_BASE + i) ?? 0);
  const maxC = Math.max(...cells, 0), minC = Math.min(...cells, 99999);
  const sn = regsToAscii(Array.from({ length: SN_LEN }, (_, i) => g(SN_BASE + i) ?? 0));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="mr-auto text-xl font-semibold">Monitoring · Read Input Registers (0x04)</h1>
        <label htmlFor="interval" className="text-xs text-muted-foreground">Poll every</label>
        <select id="interval" className="field w-28" value={intervalMs} onChange={(e) => setIntervalMs(Number(e.target.value))}>
          {[500, 1000, 2000, 5000].map((x) => <option key={x} value={x}>{x} ms</option>)}
        </select>
        <Button variant="secondary" disabled={!b.connected || b.scanning || !hasModule} onClick={() => void b.readInputsOnce()}>Read once</Button>
        <span className="font-mono text-xs" role="status">
          <span className={polling ? "text-success" : "text-muted-foreground"}>●</span> {polling ? "Polling live — stops on Disconnect" : "Not polling"}
        </span>
      </div>
      {!b.connected && <p className="rounded border border-border bg-card p-3 text-sm text-muted-foreground">Open a port on the Configuration page (or use the Connect button) to start reading.</p>}
      {lastError && <p className="rounded border border-destructive/50 bg-destructive/10 p-3 text-sm">{lastError}</p>}
      {lastUpdate && <p className="font-mono text-xs text-muted-foreground">Last update {lastUpdate} · SN {sn || "—"} · Running: {RUNNING_STATUS[g(0x1028) ?? -1] ?? "—"}</p>}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 lg:grid-cols-6">
        <Stat label="Total voltage" value={fmt(0x1000, 2, 0.01)} unit="V" />
        <Stat label="Total current" value={fmt(0x1001, 2, 0.01, 0, true)} unit="A" />
        <Stat label="SOC" value={fmt(0x1002, 0)} unit="%" />
        <Stat label="SOH" value={fmt(0x1003, 0)} unit="%" />
        <Stat label="Remaining" value={fmt(0x1010, 2, 0.01)} unit="Ah" />
        <Stat label="Full capacity" value={fmt(0x100f, 2, 0.01)} unit="Ah" />
        <Stat label="Max cell" value={fmt(0x1005, 0)} unit="mV" />
        <Stat label="Min cell" value={fmt(0x1007, 0)} unit="mV" />
        <Stat label="Max temp" value={fmt(0x1009, 1, 0.1, -50)} unit="℃" />
        <Stat label="Min temp" value={fmt(0x100b, 1, 0.1, -50)} unit="℃" />
        <Stat label="MOS temp" value={fmt(0x100d, 1, 0.1, -50)} unit="℃" />
        <Stat label="Cycles" value={fmt(0x1027, 0)} />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Flags title="System status (0x100E)" names={SYSTEM_STATUS_BITS} word={g(0x100e) ?? 0} tone="ok" />
        <Flags title="Warnings (0x1013–0x1014)" names={WARNING_BITS} word={flags32(g(0x1013) ?? 0, g(0x1014) ?? 0)} tone="warn" />
        <Flags title="Protections (0x1011–0x1012)" names={PROTECTION_BITS} word={flags32(g(0x1011) ?? 0, g(0x1012) ?? 0)} tone="bad" />
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-sm">Cell voltages (mV) · Δ {nCells ? maxC - minC : 0} mV</CardTitle></CardHeader>
          <CardContent className="grid grid-cols-4 gap-2 sm:grid-cols-8">
            {cells.length === 0 && <p className="col-span-full text-sm text-muted-foreground">No data</p>}
            {cells.map((c, i) => (
              <div key={i} className={`rounded border p-2 text-center ${c === maxC ? "border-primary" : c === minC ? "border-chart-3" : "border-border"}`}>
                <div className="text-[10px] text-muted-foreground">#{i + 1}</div>
                <div className="font-mono text-sm">{c}</div>
              </div>
            ))}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-sm">Temperature sensors (℃)</CardTitle></CardHeader>
          <CardContent className="grid grid-cols-2 gap-2">
            {nTemps === 0 && <p className="col-span-full text-sm text-muted-foreground">No data</p>}
            {Array.from({ length: nTemps }, (_, i) => (
              <div key={i} className="rounded border border-border p-2 text-center">
                <div className="text-[10px] text-muted-foreground">T{i + 1}</div>
                <div className="font-mono text-sm">{fmt(TEMP_BASE + i, 1, 0.1, -50)}</div>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="pb-2"><CardTitle className="text-sm">All input registers</CardTitle></CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs uppercase text-muted-foreground">
              <tr><th className="py-2">Address</th><th>Name</th><th>Raw</th><th>Value</th><th>Unit</th></tr>
            </thead>
            <tbody className="font-mono">
              {INPUT_REGISTERS.map((r) => {
                const raw = g(r.address);
                return (
                  <tr key={r.address} className="border-t border-border">
                    <td className="py-1.5 text-primary">0x{r.address.toString(16).toUpperCase()}</td>
                    <td className="font-sans">{r.name}</td>
                    <td>{raw === undefined ? "—" : `0x${raw.toString(16).toUpperCase().padStart(4, "0")}`}</td>
                    <td>{raw === undefined ? "—" : +scaleValue(raw, r.scale, r.offset, r.signed).toFixed(3)}</td>
                    <td className="text-muted-foreground">{r.unit}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}
