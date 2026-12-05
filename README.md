<div align="center">

<img src="public/belding_logo.png" alt="Belding" width="360" />

# Belding BMS Modbus

**Configure and monitor JBD battery management systems over Modbus RTU (RS-485), with no server or cloud involved.**

![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![TanStack Start](https://img.shields.io/badge/TanStack-Start-FF4154)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?logo=tailwindcss&logoColor=white)
![Electron](https://img.shields.io/badge/Electron-Windows-47848F?logo=electron&logoColor=white)
![Vitest](https://img.shields.io/badge/tested_with-Vitest-6E9F18?logo=vitest&logoColor=white)

[Features](#-features) ·
[Quick start](#-quick-start) ·
[Using the app](#-using-the-app) ·
[Development](#-development) ·
[Desktop app](#-desktop-app-windows) ·
[Troubleshooting](#-troubleshooting)

</div>

---

## Overview

Belding BMS Modbus is a technician's tool for **JBD battery management systems** that speak
**JBD protocol A11**. It reads live pack health, shows warnings and protections, and lets you read and
write every configuration parameter. You can use it in two ways:

| | Web app | Desktop app |
| --- | --- | --- |
| **Runs in** | Chrome or Edge | Windows 10/11 (x64), installer or portable `.exe` |
| **Serial access** | Web Serial API | Web Serial API with a built-in COM-port picker |
| **Install** | None | One `.exe` |

The BMS connects to your PC through a **USB-RS485 adapter**. All serial traffic stays on your own
machine; the app has **no backend**.

> **No hardware yet?** Choose **Simulated BMS (demo)** as the port. It emulates a bus of three modules
> that answer real Modbus frames, so you can try every feature.

---

## ✨ Features

### 🔌 Connection and bus control
*Shown in the header on every page.*

- **Connect / Disconnect**, with the port and settings shown next to it (e.g. `ID 0x10 · 9600 8N1`).
- **OK / ERR counters** for Modbus transactions in the current connection.
- **Automatic bus scan** on connect: probes every address from **0x10 to 0x2F** (input register `0x1000`,
  ≤300 ms each) and lists the modules that answer, with live progress (`Scanning n/32 · k found`).
- **Rescan bus** at any time.
- **Query modules** checklist: tick or untick any address to add it to or remove it from the query list.
  Your changes survive rescans and last until you disconnect.
- **Active module** selector: `0x10` is the **host**, `0x11`–`0x2F` are **slave packs** (Pack 1–31).
- **Safe by design:** reads and writes to an address that isn't in the query list are refused, and each
  module keeps its own values, so data never gets mixed between packs.

### ⚙️ Configuration (`/`)
- **COM port**: pick a port, **Add port…** to give the app access to a new adapter, or **Refresh**.
- **Serial settings**: baud rate (1200–115200), data bits (7/8), parity (none/even/odd), stop bits (1/2),
  flow control (none / RTS-CTS). These are locked while the port is open.
- **Response timeout**: 200, 500, 1000, 2000 or 5000 ms.
- **Reset to protocol defaults**: 9600 baud, 8N1, no flow control, address `0x10`, 1000 ms timeout.
- **Traffic log**: the last 300 raw frames in hex, with time and direction (`TX` / `RX` / `ERR`).

### 📈 Monitoring (`/monitor`): input registers, function `0x04`
- **Live polling** every 500, 1000, 2000 or 5000 ms. Polling continues on every page until you
  disconnect. **Read once** does a single read.
- **Summary tiles**: total voltage, current (signed), SOC, SOH, remaining and full capacity, highest and
  lowest cell voltage, highest, lowest and MOS temperature, cycle count.
- **Serial number**, **running status** (Sleep, Self-check, Run, Upgrade, Preparing to sleep) and the time
  of the last update.
- **Status flags**: system status, 18 warning bits and 27 protection bits, highlighted when active.
- **Cell voltages** (up to 16) with the highest and lowest cell marked and the spread (Δ mV).
- **Temperature sensors** (up to 4).
- **All input registers** table: address, name, raw hex, scaled value and unit.

### 🛠️ Parameters (`/parameters`): holding registers, read `0x03` / write `0x10`
- **Read all** loads 118 parameters in two blocks (`0x1800`–`0x1864` and `0x1A00`–`0x1A10`).
- **Filter by group**: Cell voltage, Pack voltage, Current, Temperature, Difference & SOC, System & control.
- **Edit in real units.** The value is converted to its raw register value, written with function `0x10`,
  then **read back** to confirm. Registers documented in hex accept `0x…` input.
- Status for each row: `Writing…`, `✓ Written`, or the exact error.

### 🛡️ Error handling
- Checks the CRC, slave address and byte count of every response.
- Decodes Modbus exceptions: illegal function, illegal data address, illegal data value, device failure,
  device busy.
- Clear messages for timeouts, incomplete responses and buses where no module answers.

### 🧪 Simulated BMS
Three modules (`0x10`, `0x11`, `0x12`) with changing cell voltages, temperatures and current, a serial
number, and holding registers you can write to. Useful for demos, training and development.

---

## 🚀 Quick start

### Requirements

| What | Details |
| --- | --- |
| **Browser** | Chrome or Edge on a desktop computer. Firefox, Safari and mobile browsers have no Web Serial, but they can still run the simulator. |
| **Hardware** | A USB-RS485 adapter wired to the BMS RS-485 port |
| **Desktop app** | Windows 10/11 x64 |
| **To build** | Node.js (22 LTS recommended) and npm |

### Run it locally

```sh
git clone https://github.com/kdkaushikdalvi/Battery-Management-System.git
cd Battery-Management-System
npm install
npm run dev
```

Open **http://localhost:8080** in Chrome or Edge.

---

## 🧭 Using the app

1. **Plug in** the USB-RS485 adapter.
2. On **Configuration**, click **Add port…** and choose the adapter. In the desktop app a
   *Select COM port* dialog appears. Check the serial settings (the default is **9600 8N1**).
3. Click **Open port**, or **Connect** in the header. The bus is scanned automatically.
4. Pick the **Active module**, then:
   - open **Monitoring** for live data, or
   - open **Parameters** to read and change settings.

```mermaid
flowchart LR
    A[Plug in adapter] --> B[Add port and check settings]
    B --> C[Connect]
    C --> D[Automatic bus scan<br/>0x10 to 0x2F]
    D --> E[Choose active module]
    E --> F[Monitoring<br/>live data]
    E --> G[Parameters<br/>read and write]
```

---

## 🏗️ How it works

```mermaid
flowchart LR
    UI["Pages<br/>Configuration · Monitoring · Parameters"] --> CTX["BmsProvider<br/>connection · scan · query list · polling"]
    CTX --> MB["modbus.ts<br/>framing · CRC16 · scaling"]
    MB --> TR["transport.ts"]
    TR -->|Web Serial| HW["USB-RS485 adapter → BMS"]
    TR -->|demo| SIM["Simulated BMS"]
```

- **`modbus.ts`** contains only pure functions (CRC16, request builders, response parsing, scaling), which
  makes it easy to unit-test.
- **`transport.ts`** sends frames either over the Web Serial API or to the simulated BMS.
- **`BmsProvider`** owns the query list. It combines automatic discovery with the changes you make during
  the connection, and blocks reads and writes to any address that isn't on the list.

### Protocol reference

| Operation | Function | Registers |
| --- | --- | --- |
| Read live data | `0x04` Read Input Registers | from `0x1000` |
| Read parameters | `0x03` Read Holding Registers | `0x1800`–`0x1864`, `0x1A00`–`0x1A10` |
| Write parameters | `0x10` Write Multiple Registers | any holding register |
| Bus scan | `0x04` | `0x1000` on each address `0x10`–`0x2F` |

Register maps come from **JBD protocol A11** ([`src/lib/registers.ts`](src/lib/registers.ts) and
[`src/lib/holding-registers.json`](src/lib/holding-registers.json)).

📘 **Full protocol reference:** [`docs/PROTOCOL.md`](docs/PROTOCOL.md) covers frame formats with worked
examples, the CRC, error codes, value scaling, every input and holding register, and all status, warning
and protection bits.

---

## 💻 Development

```sh
npm install
npm run dev        # dev server at http://localhost:8080
npm test           # unit tests (Vitest)
npm run test:watch # tests in watch mode
npm run lint       # ESLint
npm run format     # Prettier
npm run build      # production build into .output/
```

### Project layout

```text
├── src/
│   ├── lib/
│   │   ├── modbus.ts               # Modbus RTU: CRC16, requests, parsing, scaling
│   │   ├── transport.ts            # Web Serial transport, serial settings, simulated BMS
│   │   ├── registers.ts            # Input registers, status / warning / protection bits
│   │   ├── holding-registers.json  # Holding register (parameter) map, protocol A11
│   │   ├── modules.ts              # Addresses 0x10–0x2F, labels, query-list rules
│   │   └── bms-context.tsx         # BmsProvider: connection, scan, polling, traffic log
│   ├── components/bms/
│   │   └── AppHeader.tsx           # Connect, module selector, query checklist, rescan
│   ├── routes/
│   │   ├── index.tsx               # Configuration page
│   │   ├── monitor.tsx             # Monitoring page
│   │   └── parameters.tsx          # Parameters page
│   └── test/                       # Tests for Modbus framing, modules and routing
├── docs/
│   └── PROTOCOL.md                 # Modbus protocol reference
├── electron/                       # Windows desktop app
└── public/                         # Logo and favicon
```

### Tech stack

[TanStack Start](https://tanstack.com/start) · [React 19](https://react.dev) ·
[TypeScript](https://www.typescriptlang.org) · [Tailwind CSS 4](https://tailwindcss.com) ·
[Radix UI](https://www.radix-ui.com) · [Vitest](https://vitest.dev) ·
[Electron](https://www.electronjs.org)

---

## 🖥️ Desktop app (Windows)

The Electron app lives in [`electron/`](electron/) and has its own dependencies, separate from the web app.

```sh
cd electron
npm install
npm start      # build the web app and open it in an Electron window
npm run dist   # build the installer and portable exe into electron/release/
```

`npm run dist` produces:

| File | Description |
| --- | --- |
| `Belding BMS Modbus Setup 1.0.0.exe` | Installer, lets you choose the install folder |
| `Belding BMS Modbus-1.0.0-portable.exe` | Runs without installing |

**How it works:** `prepare.cjs` runs the web build and copies `.output/` into `electron/dist/`.
`main.cjs` serves that build on a local `127.0.0.1` port and shows a COM-port picker whenever the app asks
for a serial port.

---

## 🩺 Troubleshooting

<details>
<summary><b>No COM ports appear, or "Add port…" does nothing</b></summary>

Use Chrome or Edge on a desktop computer; other browsers have no Web Serial. Check that the adapter's
driver is installed and that it shows up in Windows Device Manager under *Ports (COM & LPT)*.
</details>

<details>
<summary><b>The bus scan finds no modules</b></summary>

Check the RS-485 wiring (A/B may be swapped), that the BMS is awake, and that the baud rate and parity match
the BMS (the default is 9600 8N1). Try a longer response timeout. The **Traffic log** shows exactly what
was sent and received.
</details>

<details>
<summary><b>Windows SmartScreen warns when I start the desktop app</b></summary>

The executables are not code-signed. Click **More info → Run anyway**.
</details>

<details>
<summary><b>Electron won't start after <code>npm install</code></b></summary>

This has been seen with Node 26: the Electron binary downloads but isn't unpacked. Use **Node 22 LTS**, or
unzip `%LOCALAPPDATA%\electron\Cache\…\electron-v39.8.10-win32-x64.zip` into
`electron/node_modules/electron/dist/` and write `electron.exe` into
`electron/node_modules/electron/path.txt`.
</details>

---

<div align="center">
<sub>Built for battery technicians by <b>Belding</b>.</sub>
</div>
