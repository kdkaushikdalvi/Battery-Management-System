# Belding BMS Modbus

A tool for configuring and monitoring JBD battery management systems (BMS) over **Modbus RTU** (RS-485),
based on JBD protocol **A11**. It runs in Chrome/Edge or as a Windows desktop app (Electron). The BMS
connects to the PC through a USB-RS485 adapter. There is no backend: all serial communication happens
on the user's machine through the **Web Serial API**.

A built-in **Simulated BMS** lets you try every feature without hardware.

## Features

### Connection and bus (header, on every page)
- **Connect / Disconnect** button, with the port name and serial settings shown next to it
  (e.g. `ID 0x10 · 9600 8N1`).
- **OK / ERR counters** for Modbus transactions in the current connection.
- **Automatic bus scan** on connect: probes every address from **0x10 to 0x2F** (input register 0x1000,
  ≤300 ms timeout each) and lists the modules that answer. Progress shows as
  `Scanning n/32 · k found`.
- **Rescan bus** at any time.
- **Query modules** checklist: tick or untick any address from 0x10 to 0x2F to add or remove it from the
  query list. Manual changes survive rescans and last until disconnect.
- **Active module** selector: choose which module the pages read from and write to.
  0x10 is the **host**; 0x11–0x2F are **slave packs** (Pack 1–31).
- Reads and writes are **refused for addresses not in the query list**, so a removed module receives no
  new requests.
- Each module keeps its own values, so switching modules never mixes data.

### Configuration page (`/`)
- **COM port**: pick a port, **Add port…** (grant the browser access to a new adapter), **Refresh**.
- **Serial settings**: baud rate (1200–115200), data bits (7/8), parity (none/even/odd), stop bits (1/2),
  flow control (none / RTS-CTS). Start bit is fixed at 1.
- **Response timeout**: 200, 500, 1000, 2000 or 5000 ms.
- **Reset to protocol defaults**: 9600 baud, 8N1, no flow control, address 0x10, 1000 ms timeout.
- Serial settings are locked while the port is open.
- **Traffic log**: the last 300 raw Modbus frames in hex, with time and direction (TX / RX / ERR). Can be
  cleared.

### Monitoring page (`/monitor`): input registers, function 0x04
- **Live polling** of the active module every 500, 1000, 2000 or 5000 ms. Polling continues on every page
  and stops only on disconnect (or pauses during a bus scan). **Read once** triggers a single read.
- **Summary tiles**: total voltage, current (signed), SOC, SOH, remaining and full capacity, max/min cell
  voltage, max/min/MOS temperature, cycle count.
- **Serial number**, **running status** (Sleep / Self-check / Run / Upgrade / Preparing to sleep) and time of
  the last update.
- **Status flags**: system status (MOS states, charging/discharging, dry contacts…), 18 warning bits and
  27 protection bits, highlighted when active.
- **Cell voltages** (up to 16) with the highest and lowest cell marked and the spread (Δ mV).
- **Temperature sensors** (up to 4).
- **All input registers** table: address, name, raw hex, scaled value, unit.

### Parameters page (`/parameters`): holding registers, read 0x03 / write 0x10
- **Read all** reads 118 parameters in two blocks (0x1800–0x1864, 0x1A00–0x1A10).
- Parameters are grouped and can be filtered by **group**: Cell voltage, Pack voltage, Current, Temperature,
  Difference & SOC, System & control.
- **Edit and write** any parameter in real units. The value is scaled to the raw register value, written
  with function 0x10, then **read back** to confirm. Registers documented as hex accept `0x…` input.
- Per-row status: `Writing…`, `✓ Written`, or the error (e.g. Modbus exception, timeout).

### Error handling
- CRC check, slave-address check, byte-count check and Modbus exception decoding (illegal function, illegal
  data address, illegal data value, device failure, device busy).
- Clear messages for timeouts and incomplete responses, and when no modules answer the scan.

### Simulated BMS
Select **Simulated BMS (demo)** as the port. It emulates a bus with three modules (0x10, 0x11, 0x12) that
answer real Modbus frames: live-changing cell voltages, temperatures and current, a serial number, and
writable holding registers.

## Requirements
- **Browser:** Chrome or Edge on a desktop computer (Web Serial is not available in Firefox, Safari or on
  mobile). Other browsers can still use the simulator.
- **Hardware:** USB-RS485 adapter wired to the BMS RS-485 port.
- **Desktop app:** Windows 10/11 x64.

## Using it
1. Plug in the USB-RS485 adapter.
2. On **Configuration**, click **Add port…** and choose the adapter (in the desktop app, a "Select COM port"
   dialog appears). Check the serial settings (default 9600 8N1).
3. Click **Open port** (or **Connect** in the header). The bus is scanned automatically.
4. Pick the **Active module**, then open **Monitoring** for live data or **Parameters** to read and write
   settings.

## Development

Needs Node.js and npm.

```sh
npm i
npm run dev        # dev server at http://localhost:8080
npm test           # unit tests (Vitest)
npm run lint
npm run build      # production build into .output/
```

### Project layout
| Path | Purpose |
| --- | --- |
| `src/lib/modbus.ts` | Pure Modbus RTU code: CRC16, request builders, response parsing, scaling |
| `src/lib/transport.ts` | Web Serial transport, serial settings, simulated BMS |
| `src/lib/registers.ts` | Input register map, status/warning/protection bits, read blocks |
| `src/lib/holding-registers.json` | Holding register (parameter) map from protocol A11 |
| `src/lib/modules.ts` | Module addresses 0x10–0x2F, labels, query-list merge and guard |
| `src/lib/bms-context.tsx` | `BmsProvider`: connection, bus scan, query list, polling, traffic log |
| `src/components/bms/AppHeader.tsx` | Header: connect, module selector, query checklist, rescan |
| `src/routes/` | Pages: `index.tsx` (Configuration), `monitor.tsx`, `parameters.tsx` |
| `src/test/` | Tests for Modbus framing, module handling and routing |
| `electron/` | Windows desktop app |

Built with TanStack Start, React, TypeScript and Tailwind CSS.

## Desktop app (Electron, Windows)

The Electron shell lives in `electron/` and keeps its own dependencies, separate from the web app.

```sh
cd electron
npm install
npm start      # build the web app and open it in an Electron window
npm run dist   # build installer + portable exe into electron/release/
```

`npm run dist` produces:
- `Belding BMS Modbus Setup 1.0.0.exe`: installer (choose install folder)
- `Belding BMS Modbus-1.0.0-portable.exe`: runs without installing

How it works: `npm start` / `npm run dist` run the root `vite build` and copy `.output/` into `electron/dist/`
(`prepare.cjs`). `main.cjs` serves that build on a local `127.0.0.1` port and shows a COM-port picker when the
app requests a serial port.

Notes:
- The executables are not code-signed, so Windows SmartScreen warns on first run (**More info → Run anyway**).
- If `npm install` leaves Electron unable to start (seen with Node 26: the binary is downloaded but not
  unpacked), unzip `%LOCALAPPDATA%\electron\Cache\…\electron-v39.8.10-win32-x64.zip` into
  `electron/node_modules/electron/dist/` and write `electron.exe` into
  `electron/node_modules/electron/path.txt`. Node 22 LTS avoids the issue.
