import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useBms } from "@/lib/bms-context";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { HOLDING_REGISTERS, HOLDING_BLOCKS, type RegisterDef } from "@/lib/registers";
import { scaleValue, unscaleValue } from "@/lib/modbus";

export const Route = createFileRoute("/parameters")({
  head: () => ({
    meta: [
      { title: "BMS parameters · JBD BMS Modbus" },
      { name: "description", content: "Read (0x03) and write (0x10) BMS holding register parameters." },
      { property: "og:title", content: "BMS parameters · JBD BMS Modbus" },
      { property: "og:description", content: "Read and write BMS holding register parameters." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ParametersPage,
});

const groups = Array.from(new Set(HOLDING_REGISTERS.map((r) => r.group ?? "Other")));
const decimals = (s: number) => (s >= 1 ? 0 : Math.round(-Math.log10(s)));

function Row({ r }: { r: RegisterDef }) {
  const b = useBms();
  const raw = b.holdingValues.get(r.address);
  const current = raw === undefined ? "" : scaleValue(raw, r.scale, r.offset).toFixed(decimals(r.scale));
  const [edit, setEdit] = useState<string | null>(null);
  const [status, setStatus] = useState<string>("");
  const hex = r.note?.includes("0x");

  const write = async () => {
    const text = (edit ?? current).trim();
    const val = hex && /^0x/i.test(text) ? parseInt(text, 16) : Number(text);
    if (text === "" || Number.isNaN(val)) { setStatus("Invalid"); return; }
    const rawOut = hex && /^0x/i.test(text) ? val & 0xffff : unscaleValue(val, r.scale, r.offset);
    const moduleAddress = b.settings.slave;
    setStatus("Writing…");
    try {
      await b.write(r.address, [rawOut], moduleAddress);
      const [back] = await b.read(3, r.address, 1, moduleAddress);
      const m = new Map(b.holdingValues);
      if (back !== undefined) m.set(r.address, back);
      b.setHoldingValues(m, moduleAddress);
      setEdit(null);
      setStatus("✓ Written");
    } catch (e) {
      setStatus(e instanceof Error ? e.message : "Failed");
    }
  };

  return (
    <tr className="border-t border-border align-top">
      <td className="py-1.5 font-mono text-primary">0x{r.address.toString(16).toUpperCase()}</td>
      <td className="py-1.5 pr-2">
        {r.name}
        {r.note && <div className="text-[11px] text-muted-foreground">{r.note}</div>}
      </td>
      <td className="py-1.5 font-mono">{raw === undefined ? "—" : current}</td>
      <td className="py-1.5 text-muted-foreground">{r.unit}</td>
      <td className="py-1">
        <input
          aria-label={`New value for ${r.name}`}
          className="field w-28"
          value={edit ?? current}
          onChange={(e) => setEdit(e.target.value)}
          disabled={!b.connected || b.scanning || !b.modules.includes(b.settings.slave)}
        />
      </td>
      <td className="py-1">
        <Button size="sm" variant="secondary" disabled={!b.connected || b.scanning || !b.modules.includes(b.settings.slave)} onClick={() => void write()}>Write</Button>
      </td>
      <td className="py-1.5 pl-2 text-xs text-muted-foreground">{status}</td>
    </tr>
  );
}

function ParametersPage() {
  const b = useBms();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [group, setGroup] = useState("All");

  const readAll = async () => {
    setBusy(true); setErr(null);
    const moduleAddress = b.settings.slave;
    try {
      const m = new Map(b.holdingValues);
      for (const [start, count] of HOLDING_BLOCKS) {
        const regs = await b.read(3, start, count, moduleAddress);
        regs.forEach((v, i) => m.set(start + i, v));
      }
      b.setHoldingValues(m, moduleAddress);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => setErr(null), [b.settings.slave]);

  const shown = group === "All" ? groups : [group];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="mr-auto text-xl font-semibold">Parameters · Holding Registers (0x03 read / 0x10 write)</h1>
        <label htmlFor="group" className="text-xs text-muted-foreground">Group</label>
        <select id="group" className="field w-48" value={group} onChange={(e) => setGroup(e.target.value)}>
          <option>All</option>
          {groups.map((g) => <option key={g}>{g}</option>)}
        </select>
        <Button disabled={!b.connected || b.scanning || busy || !b.modules.includes(b.settings.slave)} onClick={() => void readAll()}>{busy ? "Reading…" : "Read all"}</Button>
      </div>
      {!b.connected && <p className="rounded border border-border bg-card p-3 text-sm text-muted-foreground">Open a port first to read or write parameters.</p>}
      {err && <p className="rounded border border-destructive/50 bg-destructive/10 p-3 text-sm">{err}</p>}
      {shown.map((g) => (
        <Card key={g}>
          <CardHeader className="pb-2"><CardTitle className="text-sm">{g}</CardTitle></CardHeader>
          <CardContent className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs uppercase text-muted-foreground">
                <tr><th className="py-2">Address</th><th>Name</th><th>Current</th><th>Unit</th><th>New value</th><th></th><th></th></tr>
              </thead>
              <tbody>
                {HOLDING_REGISTERS.filter((r) => (r.group ?? "Other") === g).map((r) => <Row key={`${b.settings.slave}-${r.address}`} r={r} />)}
              </tbody>
            </table>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
