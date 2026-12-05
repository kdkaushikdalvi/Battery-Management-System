import holding from "./holding-registers.json";

export type RegisterDef = {
  address: number;
  name: string;
  scale: number;
  offset: number;
  unit: string;
  note?: string;
  group?: string;
  signed?: boolean;
};

export const HOLDING_REGISTERS = holding as RegisterDef[];

// Read blocks (each ≤ 125 registers) that cover the holding list.
export const HOLDING_BLOCKS: [number, number][] = [
  [0x1800, 0x65],
  [0x1a00, 0x11],
];

const r = (address: number, name: string, scale = 1, offset = 0, unit = "", extra: Partial<RegisterDef> = {}): RegisterDef => ({
  address, name, scale, offset, unit, ...extra,
});

export const INPUT_REGISTERS: RegisterDef[] = [
  r(0x1000, "Total voltage", 0.01, 0, "V"),
  r(0x1001, "Total current", 0.01, 0, "A", { signed: true }),
  r(0x1002, "SOC", 1, 0, "%"),
  r(0x1003, "SOH", 1, 0, "%"),
  r(0x1004, "Highest cell number", 1, 0, "", { note: "High byte group, low byte cell" }),
  r(0x1005, "Max cell voltage", 1, 0, "mV"),
  r(0x1006, "Lowest cell number", 1, 0, ""),
  r(0x1007, "Min cell voltage", 1, 0, "mV"),
  r(0x1008, "Max temperature sensor no.", 1, 0, ""),
  r(0x1009, "Max temperature", 0.1, -50, "℃"),
  r(0x100a, "Min temperature sensor no.", 1, 0, ""),
  r(0x100b, "Min temperature", 0.1, -50, "℃"),
  r(0x100c, "Ambient temperature", 0.1, -50, "℃"),
  r(0x100d, "MOS temperature", 0.1, -50, "℃"),
  r(0x100e, "System status", 1, 0, "", { note: "Bit flags" }),
  r(0x100f, "Full charge capacity", 0.01, 0, "Ah"),
  r(0x1010, "Remaining capacity", 0.01, 0, "Ah"),
  r(0x1011, "Protection info (high)", 1, 0, ""),
  r(0x1012, "Protection info (low)", 1, 0, ""),
  r(0x1013, "Warning info (high)", 1, 0, ""),
  r(0x1014, "Warning info (low)", 1, 0, ""),
  r(0x101f, "Charge request voltage", 0.1, 0, "V"),
  r(0x1020, "Charge request current", 0.1, 0, "A"),
  r(0x1021, "Discharge request voltage", 0.1, 0, "V"),
  r(0x1022, "Discharge request current", 0.1, 0, "A"),
  r(0x1023, "Estimated time to full", 1, 0, "min"),
  r(0x1024, "Estimated time to empty", 1, 0, "min"),
  r(0x1025, "Parallel units", 1, 0, ""),
  r(0x1026, "Parallel status", 1, 0, "", { note: "Bit n = unit n+1 online" }),
  r(0x1027, "Cycle count", 1, 0, ""),
  r(0x1028, "Running status", 1, 0, ""),
  r(0x1029, "Number of cells N", 1, 0, ""),
  r(0x103a, "Number of temp sensors", 1, 0, ""),
  r(0x1050, "Boot version"),
  r(0x1051, "Hardware version"),
  r(0x1052, "App major version"),
  r(0x1053, "App minor version"),
  r(0x1054, "Test version"),
  r(0x1055, "Protocol version"),
];

export const INPUT_BLOCKS: [number, number][] = [
  [0x1000, 0x3f], // 0x1000–0x103E: live data, SN, cells, temps
  [0x1050, 0x16], // 0x1050–0x1065: versions + names
];

export const CELL_BASE = 0x102a;
export const CELL_MAX = 16;
export const TEMP_BASE = 0x103b;
export const TEMP_MAX = 4;
export const SN_BASE = 0x1015;
export const SN_LEN = 10;

export const SYSTEM_STATUS_BITS = [
  "Discharge MOS", "Charge MOS", "Charging", "Discharging", "Current limiting",
  "Dry contact 1", "Dry contact 2", "Fully charged", "Heating MOS",
];

export const RUNNING_STATUS = ["Sleep", "Self-check", "Run", "Upgrade", "Preparing to sleep"];

export const WARNING_BITS = [
  "Cell overvoltage", "Cell undervoltage", "Pack overvoltage", "Pack undervoltage",
  "Charge overcurrent", "Discharge overcurrent", "Charge high temp", "Charge low temp",
  "Discharge high temp", "Discharge low temp", "MOS high temp", "Ambient high temp",
  "Ambient low temp", "Cell voltage difference", "Temperature difference", "SOC low",
  "EEPROM failure", "RTC abnormal",
];

export const PROTECTION_BITS = [
  "Cell overvoltage", "Cell undervoltage", "Pack overvoltage", "Pack undervoltage",
  "Charge overcurrent", "Charge overcurrent 2", "Discharge overcurrent 1", "Discharge overcurrent 2",
  "Charge high temp", "Charge low temp", "Discharge high temp", "Discharge low temp",
  "MOS high temp", "Ambient high temp", "Ambient low temp", "Cell voltage difference",
  "Temperature difference", "SOC low", "Short circuit", "Cell offline", "Temp sensor drop",
  "Charge MOS failure", "Discharge MOS failure", "Current limit fault", "Aerosol failure",
  "Full charge protection", "AFE comm failure",
];

/** Two registers → 32-bit flag word. */
export function flags32(hi: number, lo: number): number {
  return ((hi & 0xffff) * 0x10000 + (lo & 0xffff)) >>> 0;
}
