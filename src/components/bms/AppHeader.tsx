import { Link } from "@tanstack/react-router";
import { ListChecks } from "lucide-react";
import { useBms } from "@/lib/bms-context";
import { MODULE_ADDRESSES, formatModuleAddress, moduleLabel } from "@/lib/modules";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

const tabs = [
  { to: "/", label: "Configuration" },
  { to: "/monitor", label: "Monitoring (Input Registers)" },
  { to: "/parameters", label: "Parameters (Holding Registers)" },
] as const;

export function AppHeader() {
  const {
    connected, connecting, connect, disconnect, settings, setSettings, ports, portId, stats,
    modules, scanning, scanProgress, scanModules, addModule, removeModule,
  } = useBms();
  const port = ports.find((p) => p.id === portId);
  return (
    <header className="border-b border-border bg-card">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-6 gap-y-3 px-4 py-3">
        <div className="flex items-center gap-2">
          <img src="/belding_logo.png" alt="Belding" className="h-9 w-auto rounded bg-white px-2 py-1" />
          <div className="leading-tight">
            <div className="font-mono text-[11px] text-muted-foreground">Protocol A11 · RTU</div>
          </div>
        </div>
        <nav className="flex flex-wrap gap-1 rounded-lg border border-border bg-secondary/40 p-1">
          {tabs.map((t) => (
            <Link
              key={t.to}
              to={t.to}
              className="relative rounded-md px-3 py-1.5 text-sm font-medium text-muted-foreground transition-all duration-150 hover:bg-accent/60 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring after:absolute after:inset-x-3 after:-bottom-px after:h-0.5 after:rounded-full after:bg-primary after:opacity-0 after:transition-opacity"
              activeProps={{
                className: "bg-primary/15 !text-primary shadow-sm ring-1 ring-primary/40 hover:!bg-primary/20 after:opacity-100",
              }}
              activeOptions={{ exact: true }}
            >
              {t.label}
            </Link>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-3">
          <div className="text-right font-mono text-[11px] leading-tight text-muted-foreground">
            <div>
              <span className={connected ? "text-success" : "text-muted-foreground"}>●</span>{" "}
              {connected ? `${port?.label ?? ""}` : "Disconnected"}
            </div>
            <div>
              ID {formatModuleAddress(settings.slave)} · {settings.baudRate} {settings.dataBits}
              {settings.parity.charAt(0).toUpperCase()}{settings.stopBits} · OK {stats.ok} / ERR {stats.fail}
            </div>
          </div>
          {connected ? (
            <Button size="sm" variant="secondary" onClick={() => void disconnect()}>Disconnect</Button>
          ) : (
            <Button size="sm" onClick={() => void connect()} disabled={connecting}>{connecting ? "Opening…" : "Connect"}</Button>
          )}
        </div>
      </div>
      <div className="border-t border-border bg-secondary/30">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-3 px-4 py-2.5">
          <label htmlFor="active-module" className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Active module</label>
          <select
            id="active-module"
            className="field w-64 max-w-full"
            value={settings.slave}
            disabled={!connected || scanning || modules.length === 0}
            onChange={(e) => setSettings({ slave: Number(e.target.value) })}
          >
            {modules.length === 0 && <option value={settings.slave}>No query modules</option>}
            {modules.map((address) => <option key={address} value={address}>{moduleLabel(address)}</option>)}
          </select>
          <Popover>
            <PopoverTrigger asChild>
              <Button size="sm" variant="secondary" disabled={!connected || scanning}>
                <ListChecks className="size-4" /> Query modules
              </Button>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-80 max-w-[calc(100vw-2rem)] p-3" aria-label="Query module checklist">
              <div className="mb-2 flex items-center justify-between gap-2 border-b border-border pb-2">
                <h2 className="text-sm font-semibold">Query modules</h2>
                <span className="font-mono text-xs text-muted-foreground">{modules.length} selected</span>
              </div>
              <div className="max-h-80 overflow-y-auto">
                {MODULE_ADDRESSES.map((address) => (
                  <label key={address} className="flex cursor-pointer items-center gap-3 rounded px-2 py-2 text-sm hover:bg-accent">
                    <Checkbox
                      aria-label={moduleLabel(address)}
                      checked={modules.includes(address)}
                      disabled={!connected || scanning}
                      onCheckedChange={(checked) => checked === true ? addModule(address) : removeModule(address)}
                    />
                    <span>{moduleLabel(address)}</span>
                  </label>
                ))}
              </div>
            </PopoverContent>
          </Popover>
          <span className="font-mono text-xs text-muted-foreground" role="status">
            {scanning
              ? `Scanning ${scanProgress.checked}/${scanProgress.total} · ${scanProgress.found} found`
              : `${modules.length} query module${modules.length === 1 ? "" : "s"}`}
          </span>
          <Button size="sm" variant="secondary" disabled={!connected || scanning} onClick={() => void scanModules()}>
            {scanning ? "Scanning…" : "Rescan bus"}
          </Button>
          <span className="ml-auto text-xs text-muted-foreground">0x10 = host · 0x11–0x2F = slave packs</span>
        </div>
      </div>
    </header>
  );
}
