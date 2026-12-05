import { createFileRoute } from "@tanstack/react-router";
import { useBms } from "@/lib/bms-context";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { DEFAULT_SETTINGS, type SerialSettings } from "@/lib/transport";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Serial configuration · JBD BMS Modbus" },
      { name: "description", content: "Choose the COM port, baud rate, data bits, parity, stop bits and BMS address." },
      { property: "og:title", content: "Serial configuration · JBD BMS Modbus" },
      { property: "og:description", content: "Choose the COM port, baud rate, parity, stop bits and BMS address." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ConfigPage,
});

const BAUDS = [1200, 2400, 4800, 9600, 19200, 38400, 57600, 115200];

function Field({ label, htmlFor, children, hint }: { label: string; htmlFor: string; children: React.ReactNode; hint?: string }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={htmlFor} className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</label>
      {children}
      {hint && <p className="text-[11px] text-muted-foreground">{hint}</p>}
    </div>
  );
}

function ConfigPage() {
  const b = useBms();
  const s = b.settings;
  const lock = b.connected;
  const set = <K extends keyof SerialSettings>(k: K, v: SerialSettings[K]) => b.setSettings({ [k]: v } as Partial<SerialSettings>);

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <Card>
        <CardHeader>
          <CardTitle>Serial port</CardTitle>
          <CardDescription>Protocol default: 9600 baud, 8 data bits, no parity, 1 stop bit.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          {!b.serialSupported && (
            <p className="rounded border border-warning/40 bg-warning/10 p-3 text-sm">
              This browser can't open serial ports. Use Chrome or Edge on a computer. The simulated BMS still works.
            </p>
          )}
          <Field label="COM port" htmlFor="port" hint="Start bit is always 1 in serial UART framing.">
            <div className="flex gap-2">
              <select id="port" className="field" value={b.portId} disabled={lock} onChange={(e) => b.setPortId(e.target.value)}>
                {b.ports.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
              </select>
              <Button variant="secondary" disabled={lock || !b.serialSupported} onClick={() => void b.addPort()}>Add port…</Button>
              <Button variant="ghost" disabled={lock} onClick={() => void b.refreshPorts()}>Refresh</Button>
            </div>
          </Field>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Baud rate" htmlFor="baud">
              <select id="baud" className="field" value={s.baudRate} disabled={lock} onChange={(e) => set("baudRate", Number(e.target.value))}>
                {BAUDS.map((x) => <option key={x} value={x}>{x}</option>)}
              </select>
            </Field>
            <Field label="Data bits" htmlFor="databits">
              <select id="databits" className="field" value={s.dataBits} disabled={lock} onChange={(e) => set("dataBits", Number(e.target.value) as 7 | 8)}>
                <option value={8}>8</option><option value={7}>7</option>
              </select>
            </Field>
            <Field label="Parity" htmlFor="parity">
              <select id="parity" className="field" value={s.parity} disabled={lock} onChange={(e) => set("parity", e.target.value as SerialSettings["parity"])}>
                <option value="none">None</option><option value="even">Even</option><option value="odd">Odd</option>
              </select>
            </Field>
            <Field label="Stop bits" htmlFor="stopbits">
              <select id="stopbits" className="field" value={s.stopBits} disabled={lock} onChange={(e) => set("stopBits", Number(e.target.value) as 1 | 2)}>
                <option value={1}>1</option><option value={2}>2</option>
              </select>
            </Field>
            <Field label="Start bits" htmlFor="startbits">
              <select id="startbits" className="field" value={1} disabled><option value={1}>1 (fixed)</option></select>
            </Field>
            <Field label="Flow control" htmlFor="flow">
              <select id="flow" className="field" value={s.flowControl} disabled={lock} onChange={(e) => set("flowControl", e.target.value as SerialSettings["flowControl"])}>
                <option value="none">None</option><option value="hardware">Hardware (RTS/CTS)</option>
              </select>
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-4 border-t border-border pt-5">
            <Field label="Active BMS module" htmlFor="slave">
              <select id="slave" className="field" value={s.slave} disabled={!b.connected || b.scanning || b.modules.length === 0} onChange={(e) => set("slave", Number(e.target.value))}>
                {b.modules.length === 0 && <option value={s.slave}>No query modules</option>}
                {b.modules.map((x) => (
                  <option key={x} value={x}>0x{x.toString(16).toUpperCase()} {x === 0x10 ? "· Host" : `· Pack ${x - 0x10}`}</option>
                ))}
              </select>
            </Field>
            <Field label="Response timeout (ms)" htmlFor="timeout">
              <select id="timeout" className="field" value={s.timeoutMs} onChange={(e) => set("timeoutMs", Number(e.target.value))}>
                {[200, 500, 1000, 2000, 5000].map((x) => <option key={x} value={x}>{x}</option>)}
              </select>
            </Field>
          </div>
          {b.error && <p className="rounded border border-destructive/50 bg-destructive/10 p-3 text-sm">{b.error}</p>}
          <div className="flex flex-wrap gap-2">
            {b.connected ? (
              <Button variant="secondary" onClick={() => void b.disconnect()}>Close port</Button>
            ) : (
              <Button onClick={() => void b.connect()} disabled={b.connecting}>Open port</Button>
            )}
            <Button variant="ghost" disabled={lock} onClick={() => b.setSettings({ ...DEFAULT_SETTINGS })}>Reset to protocol defaults</Button>
          </div>
        </CardContent>
      </Card>

      <Card className="flex flex-col">
        <CardHeader className="flex-row items-center justify-between space-y-0">
          <div>
            <CardTitle>Traffic log</CardTitle>
            <CardDescription>Raw Modbus RTU frames (hex)</CardDescription>
          </div>
          <Button size="sm" variant="ghost" onClick={b.clearLog}>Clear</Button>
        </CardHeader>
        <CardContent className="flex-1">
          <div className="h-[520px] overflow-auto rounded border border-border bg-background p-2 font-mono text-xs">
            {b.log.length === 0 && <p className="p-2 text-muted-foreground">No traffic yet. Open a port and start monitoring.</p>}
            {b.log.map((l) => (
              <div key={l.id} className="grid grid-cols-[90px_36px_minmax(0,1fr)] gap-2 py-0.5">
                <span className="text-muted-foreground">{l.time}</span>
                <span className={l.dir === "TX" ? "text-primary" : l.dir === "RX" ? "text-success" : "text-destructive"}>{l.dir}</span>
                <span className="break-all">{l.text}</span>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
