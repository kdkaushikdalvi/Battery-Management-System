// Pure Modbus RTU helpers (no I/O) so they can be unit tested.

export function crc16(bytes: ArrayLike<number>): number {
  let crc = 0xffff;
  for (let i = 0; i < bytes.length; i++) {
    crc ^= bytes[i] ?? 0;
    for (let b = 0; b < 8; b++) {
      crc = crc & 1 ? (crc >> 1) ^ 0xa001 : crc >> 1;
    }
  }
  return crc;
}

function withCrc(body: number[]): Uint8Array {
  const crc = crc16(body);
  return Uint8Array.from([...body, crc & 0xff, (crc >> 8) & 0xff]);
}

export function buildReadRequest(slave: number, fn: 3 | 4, start: number, count: number): Uint8Array {
  return withCrc([slave, fn, (start >> 8) & 0xff, start & 0xff, (count >> 8) & 0xff, count & 0xff]);
}

export function buildWriteMultipleRequest(slave: number, start: number, values: number[]): Uint8Array {
  const body = [slave, 0x10, (start >> 8) & 0xff, start & 0xff, 0, values.length, values.length * 2];
  for (const v of values) body.push((v >> 8) & 0xff, v & 0xff);
  return withCrc(body);
}

export function expectedReadLength(count: number): number {
  return 5 + count * 2;
}

export const EXCEPTIONS: Record<number, string> = {
  1: "Illegal function",
  2: "Illegal data address",
  3: "Illegal data value",
  4: "Slave device failure",
  6: "Slave device busy",
};

export class ModbusError extends Error {}

function checkFrame(frame: Uint8Array, slave: number, fn: number) {
  if (frame.length < 5) throw new ModbusError("Response too short");
  const crc = crc16(frame.subarray(0, frame.length - 2));
  const got = (frame[frame.length - 2] ?? 0) | ((frame[frame.length - 1] ?? 0) << 8);
  if (crc !== got) throw new ModbusError("CRC mismatch");
  if (frame[0] !== slave) throw new ModbusError(`Unexpected slave address 0x${(frame[0] ?? 0).toString(16)}`);
  if (frame[1] === (fn | 0x80)) {
    const code = frame[2] ?? 0;
    throw new ModbusError(`Exception ${code}: ${EXCEPTIONS[code] ?? "Unknown"}`);
  }
  if (frame[1] !== fn) throw new ModbusError("Unexpected function code");
}

export function parseReadResponse(frame: Uint8Array, slave: number, fn: 3 | 4, count: number): number[] {
  checkFrame(frame, slave, fn);
  const n = frame[2] ?? 0;
  if (n !== count * 2 || frame.length !== 5 + n) throw new ModbusError("Byte count mismatch");
  const out: number[] = [];
  for (let i = 0; i < count; i++) out.push(((frame[3 + i * 2] ?? 0) << 8) | (frame[4 + i * 2] ?? 0));
  return out;
}

export function parseWriteResponse(frame: Uint8Array, slave: number): void {
  checkFrame(frame, slave, 0x10);
  if (frame.length !== 8) throw new ModbusError("Bad write response length");
}

/** Response is complete when we have the expected bytes, or a full exception frame. */
export function isFrameComplete(buf: number[], expected: number): boolean {
  if (buf.length >= 2 && ((buf[1] ?? 0) & 0x80)) return buf.length >= 5;
  return buf.length >= expected;
}

export function toHex(bytes: ArrayLike<number>): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0").toUpperCase()).join(" ");
}

export function toSigned16(v: number): number {
  return v & 0x8000 ? v - 0x10000 : v;
}

export function scaleValue(raw: number, scale: number, offset: number, signed = false): number {
  const v = signed ? toSigned16(raw) : raw;
  return v * scale + offset;
}

/** Inverse of scaleValue, for writing a holding register from a user-entered real value. */
export function unscaleValue(real: number, scale: number, offset: number): number {
  const raw = Math.round((real - offset) / scale);
  return raw < 0 ? (raw + 0x10000) & 0xffff : raw & 0xffff;
}

export function regsToAscii(regs: number[]): string {
  return regs
    .flatMap((r) => [(r >> 8) & 0xff, r & 0xff])
    .filter((c) => c >= 32 && c < 127)
    .map((c) => String.fromCharCode(c))
    .join("")
    .trim();
}
