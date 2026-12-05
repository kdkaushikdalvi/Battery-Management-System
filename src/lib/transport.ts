import { isFrameComplete } from "./modbus";
import { HOLDING_REGISTERS } from "./registers";
import { crc16 } from "./modbus";

// Minimal Web Serial typings (not in the TS DOM lib).
export interface SerialPortLike {
  open(o: { baudRate: number; dataBits?: number; stopBits?: number; parity?: string; flowControl?: string }): Promise<void>;
  close(): Promise<void>;
  readable: ReadableStream<Uint8Array> | null;
  writable: WritableStream<Uint8Array> | null;
  getInfo(): { usbVendorId?: number; usbProductId?: number };
}
interface SerialLike {
  requestPort(): Promise<SerialPortLike>;
  getPorts(): Promise<SerialPortLike[]>;
}
export function getSerial(): SerialLike | null {
  const s = (navigator as unknown as { serial?: SerialLike }).serial;
  return s ?? null;
}

export type SerialSettings = {
  baudRate: number;
  dataBits: 7 | 8;
  stopBits: 1 | 2;
  parity: "none" | "even" | "odd";
  flowControl: "none" | "hardware";
  slave: number;
  timeoutMs: number;
};

export const DEFAULT_SETTINGS: SerialSettings = {
  baudRate: 9600, dataBits: 8, stopBits: 1, parity: "none", flowControl: "none", slave: 0x10, timeoutMs: 1000,
};

export interface Transport {
  transact(frame: Uint8Array, expected: number, timeoutMs: number): Promise<Uint8Array>;
  close(): Promise<void>;
}

export class SerialTransport implements Transport {
  private buf: number[] = [];
  private reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
  private closed = false;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private port: SerialPortLike) {}

  static async open(port: SerialPortLike, s: SerialSettings) {
    await port.open({ baudRate: s.baudRate, dataBits: s.dataBits, stopBits: s.stopBits, parity: s.parity, flowControl: s.flowControl });
    const t = new SerialTransport(port);
    void t.readLoop();
    return t;
  }

  private async readLoop() {
    while (!this.closed && this.port.readable) {
      this.reader = this.port.readable.getReader();
      try {
        for (;;) {
          const { value, done } = await this.reader.read();
          if (done) break;
          if (value) for (const b of value) this.buf.push(b);
        }
      } catch {
        // port lost or cancelled
      } finally {
        this.reader.releaseLock();
      }
    }
  }

  transact(frame: Uint8Array, expected: number, timeoutMs: number): Promise<Uint8Array> {
    const run = async () => {
      this.buf = [];
      const w = this.port.writable!.getWriter();
      try { await w.write(frame); } finally { w.releaseLock(); }
      const t0 = performance.now();
      while (!isFrameComplete(this.buf, expected)) {
        if (performance.now() - t0 > timeoutMs) {
          throw new Error(this.buf.length ? `Incomplete response (${this.buf.length}/${expected} bytes)` : "No response (timeout)");
        }
        await new Promise((r) => setTimeout(r, 10));
      }
      const isExc = ((this.buf[1] ?? 0) & 0x80) !== 0;
      return Uint8Array.from(this.buf.slice(0, isExc ? 5 : expected));
    };
    const p = this.queue.then(run, run);
    this.queue = p.catch(() => undefined);
    return p;
  }

  async close() {
    this.closed = true;
    try { await this.reader?.cancel(); } catch { /* ignore */ }
    try { await this.port.close(); } catch { /* ignore */ }
  }
}

/** A three-module fake BMS bus answering real Modbus frames, for trying the app without hardware. */
export class SimulatedTransport implements Transport {
  private holding = new Map<number, Map<number, number>>();
  private t = 0;

  constructor(private slave = 0x10) {
    for (const slaveAddress of [0x10, 0x11, 0x12]) this.holding.set(slaveAddress, this.initialHolding(slaveAddress));
  }

  private initialHolding(slave: number): Map<number, number> {
    const values = new Map<number, number>();
    const pack = slave - 0x10;
    for (const r of HOLDING_REGISTERS) {
      const sample = r.unit === "mV" ? 3650 + pack * 10 : r.unit === "V" ? 5840 + pack * 10 : r.unit === "A" ? 1000 + pack * 10 : r.unit === "℃" ? 1050 + pack * 10 : r.unit.toLowerCase() === "ms" ? 2000 : 0;
      values.set(r.address, sample);
    }
    values.set(0x1a00, 2026);
    return values;
  }

  private input(a: number, slave: number): number {
    const t = this.t;
    const pack = slave - 0x10;
    const cells = 16;
    const cell = (i: number) => 3300 + pack * 15 + Math.round(20 * Math.sin(t / 5 + i)) + i;
    const sn = `JBD-SIM-${slave.toString(16).toUpperCase()}-DEMO24`;
    if (a >= 0x102a && a < 0x102a + 16) return cell(a - 0x102a);
    if (a >= 0x103b && a < 0x103f) return 750 + pack * 10 + ((a - 0x103b) * 7) + Math.round(5 * Math.sin(t / 7));
    if (a >= 0x1015 && a < 0x101f) { const i = (a - 0x1015) * 2; return ((sn.charCodeAt(i) || 32) << 8) | (sn.charCodeAt(i + 1) || 32); }
    const v: Record<number, number> = {
      0x1000: Array.from({ length: cells }, (_, i) => cell(i)).reduce((x, y) => x + y, 0) / 10 | 0,
      0x1001: (Math.round(1250 + pack * 100 + 300 * Math.sin(t / 9)) & 0xffff),
      0x1002: 78 - pack * 3, 0x1003: 99 - pack, 0x1004: 0x0105, 0x1005: 3321 + pack * 15, 0x1006: 0x010c, 0x1007: 3284 + pack * 15,
      0x1008: 2, 0x1009: 780 + pack * 10, 0x100a: 1, 0x100b: 752 + pack * 10, 0x100c: 760, 0x100d: 790,
      0x100e: 0b10000111, 0x100f: 10000, 0x1010: 7800 - pack * 300, 0x1011: 0, 0x1012: 0, 0x1013: 0, 0x1014: 1 << 13,
      0x101f: 568, 0x1020: 500, 0x1021: 480, 0x1022: 1000, 0x1023: 95, 0x1024: 410,
      0x1025: 1, 0x1026: 1, 0x1027: 132 + pack, 0x1028: 2, 0x1029: cells, 0x103a: 4,
      0x1050: 1, 0x1051: 3, 0x1052: 2, 0x1053: 11, 0x1054: 0, 0x1055: 11,
    };
    return v[a] ?? 0;
  }

  async transact(frame: Uint8Array): Promise<Uint8Array> {
    await new Promise((r) => setTimeout(r, 40));
    this.t++;
    const slave = frame[0] ?? this.slave;
    if (!this.holding.has(slave)) throw new Error("No response (timeout)");
    const fn = frame[1] ?? 0;
    const start = ((frame[2] ?? 0) << 8) | (frame[3] ?? 0);
    const count = ((frame[4] ?? 0) << 8) | (frame[5] ?? 0);
    let body: number[];
    if (fn === 3 || fn === 4) {
      body = [slave, fn, count * 2];
      for (let i = 0; i < count; i++) {
        const v = fn === 4 ? this.input(start + i, slave) : (this.holding.get(slave)?.get(start + i) ?? 0);
        body.push((v >> 8) & 0xff, v & 0xff);
      }
    } else if (fn === 0x10) {
      for (let i = 0; i < count; i++) this.holding.get(slave)?.set(start + i, ((frame[7 + i * 2] ?? 0) << 8) | (frame[8 + i * 2] ?? 0));
      body = Array.from(frame.subarray(0, 6));
    } else {
      body = [slave, fn | 0x80, 1];
    }
    const c = crc16(body);
    return Uint8Array.from([...body, c & 0xff, c >> 8]);
  }

  async close() {}
}
