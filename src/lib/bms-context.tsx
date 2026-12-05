import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  buildReadRequest, buildWriteMultipleRequest, expectedReadLength, parseReadResponse, parseWriteResponse, toHex,
} from "./modbus";
import {
  DEFAULT_SETTINGS, SerialTransport, SimulatedTransport, getSerial, type SerialPortLike, type SerialSettings, type Transport,
} from "./transport";
import { INPUT_BLOCKS } from "./registers";
import { HOST_ADDRESS, MODULE_ADDRESSES, formatModuleAddress, queryModules, requireQueryModule } from "./modules";

export type LogEntry = { id: number; time: string; dir: "TX" | "RX" | "ERR"; text: string };
export type PortOption = { id: string; label: string; port: SerialPortLike | null };
export type ScanProgress = { checked: number; total: number; found: number };

type ModuleValues = Record<number, Map<number, number>>;

const SIM_ID = "sim";
const EMPTY_VALUES = new Map<number, number>();

type Ctx = {
  settings: SerialSettings;
  setSettings: (s: Partial<SerialSettings>) => void;
  ports: PortOption[];
  portId: string;
  setPortId: (id: string) => void;
  addPort: () => Promise<void>;
  refreshPorts: () => Promise<void>;
  serialSupported: boolean;
  connected: boolean;
  connecting: boolean;
  connect: () => Promise<void>;
  disconnect: () => Promise<void>;
  error: string | null;
  modules: number[];
  scanning: boolean;
  scanProgress: ScanProgress;
  scanModules: () => Promise<void>;
  addModule: (address: number) => void;
  removeModule: (address: number) => void;
  read: (fn: 3 | 4, start: number, count: number, moduleAddress?: number) => Promise<number[]>;
  write: (start: number, values: number[], moduleAddress?: number) => Promise<void>;
  log: LogEntry[];
  clearLog: () => void;
  inputValues: Map<number, number>;
  holdingValues: Map<number, number>;
  setInputValues: (m: Map<number, number>, moduleAddress?: number) => void;
  setHoldingValues: (m: Map<number, number>, moduleAddress?: number) => void;
  stats: { ok: number; fail: number };
  polling: boolean;
  intervalMs: number;
  setIntervalMs: (ms: number) => void;
  readInputsOnce: () => Promise<void>;
  pollError: string | null;
  lastUpdate: string | null;
};

const BmsContext = createContext<Ctx | null>(null);
let logId = 0;

function portLabel(p: SerialPortLike, i: number) {
  const info = p.getInfo();
  const vid = info.usbVendorId?.toString(16).padStart(4, "0");
  const pid = info.usbProductId?.toString(16).padStart(4, "0");
  return `Port ${i + 1}${vid ? ` · USB ${vid.toUpperCase()}:${(pid ?? "").toUpperCase()}` : ""}`;
}

export function BmsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettingsState] = useState<SerialSettings>(DEFAULT_SETTINGS);
  const [ports, setPorts] = useState<PortOption[]>([{ id: SIM_ID, label: "Simulated BMS (demo)", port: null }]);
  const [portId, setPortId] = useState(SIM_ID);
  const [serialSupported, setSerialSupported] = useState(false);
  const [connected, setConnected] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [modules, setModules] = useState<number[]>([HOST_ADDRESS]);
  const [scanning, setScanning] = useState(false);
  const [scanProgress, setScanProgress] = useState<ScanProgress>({ checked: 0, total: MODULE_ADDRESSES.length, found: 0 });
  const [log, setLog] = useState<LogEntry[]>([]);
  const [inputByModule, setInputByModule] = useState<ModuleValues>({});
  const [holdingByModule, setHoldingByModule] = useState<ModuleValues>({});
  const [stats, setStats] = useState({ ok: 0, fail: 0 });
  const [intervalMs, setIntervalMs] = useState(1000);
  const [pollError, setPollError] = useState<string | null>(null);
  const [lastUpdate, setLastUpdate] = useState<string | null>(null);
  const pollBusy = useRef(false);
  const inputByModuleRef = useRef<ModuleValues>({});
  inputByModuleRef.current = inputByModule;
  const transport = useRef<Transport | null>(null);
  const settingsRef = useRef(settings);
  const scanId = useRef(0);
  const scanningRef = useRef(false);
  const detectedModules = useRef<number[]>([HOST_ADDRESS]);
  const addedModules = useRef<number[]>([]);
  const removedModules = useRef<number[]>([]);
  const modulesRef = useRef(modules);
  modulesRef.current = modules;
  settingsRef.current = settings;

  const addLog = useCallback((dir: LogEntry["dir"], text: string) => {
    const time = new Date().toLocaleTimeString(undefined, { hour12: false }) + "." + String(Date.now() % 1000).padStart(3, "0");
    setLog((l) => [{ id: ++logId, time, dir, text }, ...l].slice(0, 300));
  }, []);

  const refreshPorts = useCallback(async () => {
    const serial = getSerial();
    const list: PortOption[] = [{ id: SIM_ID, label: "Simulated BMS (demo)", port: null }];
    if (serial) {
      try {
        const granted = await serial.getPorts();
        granted.forEach((p, i) => list.push({ id: `p${i}`, label: portLabel(p, i), port: p }));
      } catch { /* blocked by permissions policy */ }
    }
    setPorts(list);
    return;
  }, []);

  useEffect(() => {
    setSerialSupported(getSerial() !== null);
    void refreshPorts();
  }, [refreshPorts]);

  const addPort = useCallback(async () => {
    const serial = getSerial();
    if (!serial) { setError("This browser can't open serial ports. Use Chrome or Edge on a computer."); return; }
    try {
      const p = await serial.requestPort();
      const granted = await serial.getPorts();
      await refreshPorts();
      const idx = granted.indexOf(p);
      setPortId(`p${idx >= 0 ? idx : granted.length - 1}`);
      setError(null);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (!/No port selected/i.test(msg)) setError(`Could not select port: ${msg}. If you're inside the editor preview, open the app in its own tab.`);
    }
  }, [refreshPorts]);

  const connect = useCallback(async () => {
    setConnecting(true); setError(null);
    scanId.current += 1;
    try {
      const opt = ports.find((p) => p.id === portId);
      if (!opt) throw new Error("Select a port first");
      transport.current = opt.port
        ? await SerialTransport.open(opt.port, settingsRef.current)
        : new SimulatedTransport(settingsRef.current.slave);
      setConnected(true);
      addedModules.current = [];
      removedModules.current = [];
      setStats({ ok: 0, fail: 0 });
      const s = settingsRef.current;
      addLog("RX", `Opened ${opt.label} @ ${s.baudRate} ${s.dataBits}${s.parity.charAt(0).toUpperCase()}${s.stopBits}`);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(`Could not open port: ${msg}`);
      addLog("ERR", msg);
    } finally {
      setConnecting(false);
    }
  }, [ports, portId, addLog]);

  const disconnect = useCallback(async () => {
    scanId.current += 1;
    scanningRef.current = false;
    setScanning(false);
    const t = transport.current;
    transport.current = null;
    setConnected(false);
    await t?.close();
    addLog("RX", "Port closed");
  }, [addLog]);

  const exchange = useCallback(async (frame: Uint8Array, expected: number, timeoutMs = settingsRef.current.timeoutMs) => {
    const t = transport.current;
    if (!t) throw new Error("Not connected");
    addLog("TX", toHex(frame));
    try {
      const res = await t.transact(frame, expected, timeoutMs);
      addLog("RX", toHex(res));
      return res;
    } catch (e) {
      addLog("ERR", e instanceof Error ? e.message : String(e));
      throw e;
    }
  }, [addLog]);

  const readFrom = useCallback(async (slave: number, fn: 3 | 4, start: number, count: number) => {
    try {
      const res = await exchange(buildReadRequest(slave, fn, start, count), expectedReadLength(count));
      const v = parseReadResponse(res, slave, fn, count);
      setStats((s) => ({ ...s, ok: s.ok + 1 }));
      return v;
    } catch (e) {
      setStats((s) => ({ ...s, fail: s.fail + 1 }));
      if (!(e instanceof Error && /timeout|Not connected/.test(e.message))) addLog("ERR", e instanceof Error ? e.message : String(e));
      throw e;
    }
  }, [exchange, addLog]);

  const read = useCallback(async (fn: 3 | 4, start: number, count: number, moduleAddress?: number) => {
    const slave = moduleAddress ?? settingsRef.current.slave;
    requireQueryModule(modulesRef.current, slave);
    return readFrom(slave, fn, start, count);
  }, [readFrom]);

  const write = useCallback(async (start: number, values: number[], moduleAddress?: number) => {
    const slave = moduleAddress ?? settingsRef.current.slave;
    requireQueryModule(modulesRef.current, slave);
    const res = await exchange(buildWriteMultipleRequest(slave, start, values), 8);
    parseWriteResponse(res, slave);
  }, [exchange]);

  const scanModules = useCallback(async () => {
    if (!transport.current || scanningRef.current) return;
    const id = ++scanId.current;
    const found: number[] = [];
    scanningRef.current = true;
    setScanning(true);
    setError(null);
    setScanProgress({ checked: 0, total: MODULE_ADDRESSES.length, found: 0 });
    addLog("RX", `Scanning ${formatModuleAddress(HOST_ADDRESS)}–${formatModuleAddress(MODULE_ADDRESSES.at(-1) ?? HOST_ADDRESS)} for BMS modules`);
    try {
      for (let i = 0; i < MODULE_ADDRESSES.length; i++) {
        const slave = MODULE_ADDRESSES[i];
        if (slave === undefined) continue;
        if (id !== scanId.current || !transport.current) break;
        try {
          const res = await exchange(
            buildReadRequest(slave, 4, 0x1000, 1),
            expectedReadLength(1),
            Math.min(settingsRef.current.timeoutMs, 300),
          );
          parseReadResponse(res, slave, 4, 1);
          found.push(slave);
          setModules(queryModules(found, addedModules.current, removedModules.current));
        } catch {
          // An address that does not answer simply is not part of this bus.
        }
        if (id === scanId.current) setScanProgress({ checked: i + 1, total: MODULE_ADDRESSES.length, found: found.length });
      }
      if (id !== scanId.current) return;
      detectedModules.current = found;
      const next = queryModules(found, addedModules.current, removedModules.current);
      setModules(next);
      const first = next[0];
      if (first !== undefined && !next.includes(settingsRef.current.slave)) {
        setSettingsState((s) => ({ ...s, slave: first }));
      }
      if (found.length === 0) setError("No BMS modules answered at addresses 0x10–0x2F. Check the bus wiring and serial settings, then rescan.");
      addLog("RX", `Bus scan complete: ${found.length} module${found.length === 1 ? "" : "s"} found`);
    } finally {
      if (id === scanId.current) {
        scanningRef.current = false;
        setScanning(false);
      }
    }
  }, [exchange, addLog]);

  const addModule = useCallback((address: number) => {
    if (!transport.current || scanningRef.current || !MODULE_ADDRESSES.includes(address)) return;
    addedModules.current = [...new Set([...addedModules.current, address])];
    removedModules.current = removedModules.current.filter((a) => a !== address);
    const next = queryModules(detectedModules.current, addedModules.current, removedModules.current);
    modulesRef.current = next;
    setModules(next);
    setSettingsState((s) => ({ ...s, slave: address }));
    setError(null);
    addLog("RX", `Added ${formatModuleAddress(address)} to query list manually`);
  }, [addLog]);

  const removeModule = useCallback((address: number) => {
    if (!transport.current || scanningRef.current) return;
    addedModules.current = addedModules.current.filter((a) => a !== address);
    removedModules.current = [...new Set([...removedModules.current, address])];
    const next = queryModules(detectedModules.current, addedModules.current, removedModules.current);
    modulesRef.current = next;
    setModules(next);
    setSettingsState((s) => ({ ...s, slave: next.includes(s.slave) ? s.slave : (next[0] ?? HOST_ADDRESS) }));
    addLog("RX", `Removed ${formatModuleAddress(address)} from query list`);
  }, [addLog]);

  useEffect(() => {
    if (connected) void scanModules();
  }, [connected, scanModules]);

  const setSettings = useCallback((s: Partial<SerialSettings>) => setSettingsState((p) => ({ ...p, ...s })), []);
  const setInputValues = useCallback((m: Map<number, number>, moduleAddress = settings.slave) => {
    setInputByModule((all) => ({ ...all, [moduleAddress]: m }));
  }, [settings.slave]);
  const setHoldingValues = useCallback((m: Map<number, number>, moduleAddress = settings.slave) => {
    setHoldingByModule((all) => ({ ...all, [moduleAddress]: m }));
  }, [settings.slave]);

  // Input-register polling lives here so it keeps running on every page; only disconnect stops it.
  const readInputsOnce = useCallback(async () => {
    if (pollBusy.current || !transport.current || scanningRef.current) return;
    const moduleAddress = settingsRef.current.slave;
    if (!modulesRef.current.includes(moduleAddress)) return;
    pollBusy.current = true;
    try {
      const m = new Map(inputByModuleRef.current[moduleAddress] ?? EMPTY_VALUES);
      for (const [start, count] of INPUT_BLOCKS) {
        const regs = await read(4, start, count, moduleAddress);
        regs.forEach((r, i) => m.set(start + i, r));
      }
      setInputByModule((all) => ({ ...all, [moduleAddress]: m }));
      setPollError(null);
      setLastUpdate(new Date().toLocaleTimeString());
    } catch (e) {
      setPollError(e instanceof Error ? e.message : String(e));
    } finally {
      pollBusy.current = false;
    }
  }, [read]);

  useEffect(() => { setPollError(null); setLastUpdate(null); }, [settings.slave]);

  const polling = connected;
  useEffect(() => {
    if (!connected || scanning) return;
    void readInputsOnce();
    const id = setInterval(() => void readInputsOnce(), intervalMs);
    return () => clearInterval(id);
  }, [connected, scanning, intervalMs, settings.slave, modules, readInputsOnce]);

  const inputValues = modules.includes(settings.slave) ? inputByModule[settings.slave] ?? EMPTY_VALUES : EMPTY_VALUES;
  const holdingValues = modules.includes(settings.slave) ? holdingByModule[settings.slave] ?? EMPTY_VALUES : EMPTY_VALUES;

  const value = useMemo<Ctx>(() => ({
    settings, setSettings, ports, portId, setPortId, addPort, refreshPorts, serialSupported,
    connected, connecting, connect, disconnect, error, modules, scanning, scanProgress, scanModules, addModule, removeModule,
    read, write, log, clearLog: () => setLog([]), inputValues, holdingValues, setInputValues, setHoldingValues, stats,
    polling, intervalMs, setIntervalMs, readInputsOnce, pollError, lastUpdate,
  }), [polling, intervalMs, readInputsOnce, pollError, lastUpdate, settings, setSettings, ports, portId, addPort, refreshPorts, serialSupported, connected, connecting, connect, disconnect, error, modules, scanning, scanProgress, scanModules, addModule, removeModule, read, write, log, inputValues, holdingValues, setInputValues, setHoldingValues, stats]);

  return <BmsContext.Provider value={value}>{children}</BmsContext.Provider>;
}

export function useBms() {
  const c = useContext(BmsContext);
  if (!c) throw new Error("useBms outside BmsProvider");
  return c;
}
