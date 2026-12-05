# BMS Modbus Protocol Reference

This document describes the Modbus RTU protocol that **Belding BMS Modbus** uses to talk to JBD battery
management systems. It is based on **JBD protocol A11** and covers exactly what the app implements:
the registers it reads and writes, how frames are built and checked, and how raw values become real units.

> **Source of truth.** Every address, scale and bit below comes from the app's own code:
> [`src/lib/modbus.ts`](../src/lib/modbus.ts), [`src/lib/registers.ts`](../src/lib/registers.ts) and
> [`src/lib/holding-registers.json`](../src/lib/holding-registers.json). If you change those files,
> update this document as well.

## Contents

1. [Physical layer](#1-physical-layer)
2. [Addressing](#2-addressing)
3. [Frame format](#3-frame-format)
4. [CRC16](#4-crc16)
5. [Exceptions and error checks](#5-exceptions-and-error-checks)
6. [Value scaling](#6-value-scaling)
7. [Input registers (live data)](#7-input-registers-live-data)
8. [Status, warning and protection bits](#8-status-warning-and-protection-bits)
9. [Holding registers (parameters)](#9-holding-registers-parameters)
10. [Bus scan and polling](#10-bus-scan-and-polling)

---

## 1. Physical layer

| Setting | Default | Supported by the app |
| --- | --- | --- |
| Interface | RS-485 (half duplex) via a USB-RS485 adapter | — |
| Baud rate | **9600** | 1200 – 115200 |
| Data bits | **8** | 7, 8 |
| Parity | **None** | None, even, odd |
| Stop bits | **1** | 1, 2 |
| Flow control | **None** | None, RTS/CTS |
| Response timeout | **1000 ms** | 200, 500, 1000, 2000, 5000 ms |

All multi-byte register values are **big-endian** (high byte first). The CRC is the only field sent
**low byte first**.

## 2. Addressing

| Address | Role |
| --- | --- |
| `0x10` | Host module |
| `0x11` – `0x2F` | Slave packs 1 – 31 (pack number = address − `0x10`) |

The app only talks to addresses `0x10`–`0x2F`, and only to the addresses in its current query list.

## 3. Frame format

Three function codes are used.

| Function | Name | Used for |
| --- | --- | --- |
| `0x04` | Read Input Registers | Live data (section 7) |
| `0x03` | Read Holding Registers | Parameters (section 9) |
| `0x10` | Write Multiple Registers | Changing parameters |

### 3.1 Read request (`0x03` / `0x04`)

| Byte | Field |
| --- | --- |
| 0 | Slave address |
| 1 | Function code (`0x03` or `0x04`) |
| 2 – 3 | Start address (high, low) |
| 4 – 5 | Number of registers *N* (high, low) |
| 6 – 7 | CRC16 (low, high) |

### 3.2 Read response

| Byte | Field |
| --- | --- |
| 0 | Slave address |
| 1 | Function code |
| 2 | Byte count = 2 × *N* |
| 3 … | *N* register values, 2 bytes each (high, low) |
| last 2 | CRC16 (low, high) |

Expected length: **5 + 2 × *N*** bytes.

### 3.3 Write request (`0x10`)

| Byte | Field |
| --- | --- |
| 0 | Slave address |
| 1 | `0x10` |
| 2 – 3 | Start address (high, low) |
| 4 – 5 | Number of registers *N* (high, low) |
| 6 | Byte count = 2 × *N* |
| 7 … | *N* values, 2 bytes each (high, low) |
| last 2 | CRC16 (low, high) |

The response echoes bytes 0–5 of the request followed by a CRC: **8 bytes** in total.

### 3.4 Examples

All examples address the host (`0x10`). CRCs are real and can be used for testing.

**Read the total voltage** (input register `0x1000`, 1 register):

```text
TX  10 04 10 00 00 01 36 4B
RX  10 04 02 14 B4 4A 44          0x14B4 = 5300 → 5300 × 0.01 = 53.00 V
```

**Read the cell overvoltage alarm value** (holding register `0x1800`):

```text
TX  10 03 18 00 00 01 81 EB
RX  10 03 02 0E 74 40 00          0x0E74 = 3700 → 3700 mV
```

**Write 3700 mV to `0x1800`:**

```text
TX  10 10 18 00 00 01 02 0E 74 FA 46
RX  10 10 18 00 00 01 04 28
```

**Exception response** (illegal data address on a `0x04` read):

```text
RX  10 84 02 92 C4                function | 0x80, exception code 2
```

## 4. CRC16

Standard **Modbus CRC16**: initial value `0xFFFF`, reflected polynomial `0xA001`, computed over every byte
before the CRC, then sent **low byte first**.

```ts
function crc16(bytes: number[]): number {
  let crc = 0xffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) {
      crc = crc & 1 ? (crc >> 1) ^ 0xa001 : crc >> 1;
    }
  }
  return crc; // append crc & 0xFF, then crc >> 8
}
```

## 5. Exceptions and error checks

If the BMS rejects a request, it answers with the function code plus `0x80` and a one-byte exception code
(5 bytes in total).

| Code | Meaning |
| --- | --- |
| `1` | Illegal function |
| `2` | Illegal data address |
| `3` | Illegal data value |
| `4` | Slave device failure |
| `6` | Slave device busy |

The app checks every response in this order and reports the first problem it finds:

1. **Length:** at least 5 bytes, otherwise *Response too short*.
2. **CRC** matches, otherwise *CRC mismatch*.
3. **Slave address** matches the request.
4. **Exception:** function code with bit 7 set is decoded using the table above.
5. **Function code** matches the request.
6. **Byte count** is 2 × *N* and the frame is 5 + 2 × *N* bytes (reads), or exactly 8 bytes (writes).

No answer within the response timeout is reported as a **timeout**.

## 6. Value scaling

Each register has a **scale** and an **offset**. Converting between the raw 16-bit value and the real
value:

```text
read:   real = raw × scale + offset
write:  raw  = round((real − offset) / scale)
```

- **Signed registers** (only *Total current*, `0x1001`) are read as 16-bit two's complement:
  raw values ≥ `0x8000` are negative. A negative current means discharging.
- When writing, a negative raw result is stored as two's complement (`raw + 0x10000`).
- **Temperatures** use scale 0.1 and offset −50, so raw `0` = −50.0 ℃ and raw `750` = 25.0 ℃.
- **Text** (serial number) is stored as ASCII, two characters per register, high byte first.
  Non-printable characters are ignored.

---

## 7. Input registers (live data)

Read with function **`0x04`**. The app reads two blocks per poll:

| Block | Start | Count | Contents |
| --- | --- | --- | --- |
| 1 | `0x1000` | 63 (`0x3F`) | Live data, serial number, cells, temperatures (`0x1000`–`0x103E`) |
| 2 | `0x1050` | 22 (`0x16`) | Firmware versions and names (`0x1050`–`0x1065`) |

### 7.1 Live data

| Address | Name | Unit | Scale / offset | Notes |
| --- | --- | --- | --- | --- |
| `0x1000` | Total voltage | V | 0.01 | |
| `0x1001` | Total current | A | 0.01 | **Signed** |
| `0x1002` | SOC | % | 1 | State of charge |
| `0x1003` | SOH | % | 1 | State of health |
| `0x1004` | Highest cell number | — | 1 | High byte group, low byte cell |
| `0x1005` | Max cell voltage | mV | 1 | |
| `0x1006` | Lowest cell number | — | 1 | |
| `0x1007` | Min cell voltage | mV | 1 | |
| `0x1008` | Max temperature sensor no. | — | 1 | |
| `0x1009` | Max temperature | ℃ | 0.1 / −50 | |
| `0x100A` | Min temperature sensor no. | — | 1 | |
| `0x100B` | Min temperature | ℃ | 0.1 / −50 | |
| `0x100C` | Ambient temperature | ℃ | 0.1 / −50 | |
| `0x100D` | MOS temperature | ℃ | 0.1 / −50 | |
| `0x100E` | System status | — | 1 | Bit flags, see 8.1 |
| `0x100F` | Full charge capacity | Ah | 0.01 | |
| `0x1010` | Remaining capacity | Ah | 0.01 | |
| `0x1011` | Protection info (high) | — | 1 | See 8.3 |
| `0x1012` | Protection info (low) | — | 1 | See 8.3 |
| `0x1013` | Warning info (high) | — | 1 | See 8.2 |
| `0x1014` | Warning info (low) | — | 1 | See 8.2 |
| `0x1015` – `0x101E` | Serial number | — | ASCII | 10 registers, 20 characters |
| `0x101F` | Charge request voltage | V | 0.1 | |
| `0x1020` | Charge request current | A | 0.1 | |
| `0x1021` | Discharge request voltage | V | 0.1 | |
| `0x1022` | Discharge request current | A | 0.1 | |
| `0x1023` | Estimated time to full | min | 1 | |
| `0x1024` | Estimated time to empty | min | 1 | |
| `0x1025` | Parallel units | — | 1 | |
| `0x1026` | Parallel status | — | 1 | Bit *n* = unit *n*+1 online |
| `0x1027` | Cycle count | — | 1 | |
| `0x1028` | Running status | — | 1 | See 8.4 |
| `0x1029` | Number of cells *N* | — | 1 | |
| `0x102A` – `0x1039` | Cell 1 – 16 voltage | mV | 1 | Only the first *N* (`0x1029`) are valid |
| `0x103A` | Number of temperature sensors *T* | — | 1 | |
| `0x103B` – `0x103E` | Temperature sensor 1 – 4 | ℃ | 0.1 / −50 | Only the first *T* (`0x103A`) are valid |

### 7.2 Firmware information

| Address | Name |
| --- | --- |
| `0x1050` | Boot version |
| `0x1051` | Hardware version |
| `0x1052` | App major version |
| `0x1053` | App minor version |
| `0x1054` | Test version |
| `0x1055` | Protocol version |

`0x1056`–`0x1065` are read as part of block 2 but not decoded by the app.

---

## 8. Status, warning and protection bits

Bit 0 is the least significant bit. Warnings and protections are each a **32-bit word** made from two
registers: `word = (high << 16) | low`, so bits 0–15 are in the *low* register and bits 16–31 in the
*high* register.

### 8.1 System status (`0x100E`)

| Bit | Meaning |
| --- | --- |
| 0 | Discharge MOS on |
| 1 | Charge MOS on |
| 2 | Charging |
| 3 | Discharging |
| 4 | Current limiting |
| 5 | Dry contact 1 |
| 6 | Dry contact 2 |
| 7 | Fully charged |
| 8 | Heating MOS on |

### 8.2 Warnings (`0x1013` high, `0x1014` low)

| Bit | Warning | Bit | Warning |
| --- | --- | --- | --- |
| 0 | Cell overvoltage | 9 | Discharge low temperature |
| 1 | Cell undervoltage | 10 | MOS high temperature |
| 2 | Pack overvoltage | 11 | Ambient high temperature |
| 3 | Pack undervoltage | 12 | Ambient low temperature |
| 4 | Charge overcurrent | 13 | Cell voltage difference |
| 5 | Discharge overcurrent | 14 | Temperature difference |
| 6 | Charge high temperature | 15 | SOC low |
| 7 | Charge low temperature | 16 | EEPROM failure |
| 8 | Discharge high temperature | 17 | RTC abnormal |

### 8.3 Protections (`0x1011` high, `0x1012` low)

| Bit | Protection | Bit | Protection |
| --- | --- | --- | --- |
| 0 | Cell overvoltage | 14 | Ambient low temperature |
| 1 | Cell undervoltage | 15 | Cell voltage difference |
| 2 | Pack overvoltage | 16 | Temperature difference |
| 3 | Pack undervoltage | 17 | SOC low |
| 4 | Charge overcurrent | 18 | Short circuit |
| 5 | Charge overcurrent 2 | 19 | Cell offline |
| 6 | Discharge overcurrent 1 | 20 | Temperature sensor drop |
| 7 | Discharge overcurrent 2 | 21 | Charge MOS failure |
| 8 | Charge high temperature | 22 | Discharge MOS failure |
| 9 | Charge low temperature | 23 | Current limit fault |
| 10 | Discharge high temperature | 24 | Aerosol failure |
| 11 | Discharge low temperature | 25 | Full charge protection |
| 12 | MOS high temperature | 26 | AFE communication failure |
| 13 | Ambient high temperature | | |

### 8.4 Running status (`0x1028`)

| Value | State |
| --- | --- |
| 0 | Sleep |
| 1 | Self-check |
| 2 | Run |
| 3 | Upgrade |
| 4 | Preparing to sleep |

---

## 9. Holding registers (parameters)

Read with function **`0x03`**, written with function **`0x10`**. The app reads all 118 parameters in two
blocks:

| Block | Start | Count | Range |
| --- | --- | --- | --- |
| 1 | `0x1800` | 101 (`0x65`) | `0x1800`–`0x1864` |
| 2 | `0x1A00` | 17 (`0x11`) | `0x1A00`–`0x1A10` |

After each write the app reads the register back to confirm the new value. Delays are in milliseconds
(`mS`/`ms`) or seconds (`S`) as listed. Names are given as they appear in the app; some are literal
translations from the protocol (for example, *total pressure* means *total voltage*, and *pressure
difference* means *cell voltage difference*).

### Cell voltage

Range 0x1800–0x180B · 12 registers

| Address | Parameter | Unit | Scale / offset | Notes |
| --- | --- | --- | --- | --- |
| `0x1800` | Single cell overvoltage alarm value | mV | 1 |  |
| `0x1801` | Single cell overvoltage alarm recovery value | mV | 1 |  |
| `0x1802` | Single cell overvoltage alarm delay | mS | 1 |  |
| `0x1803` | Single overvoltage protection value | mV | 1 |  |
| `0x1804` | Single overvoltage protection recovery value | mV | 1 |  |
| `0x1805` | Single overvoltage protection delay | mS | 1 |  |
| `0x1806` | Single cell undervoltage alarm value | mV | 1 |  |
| `0x1807` | Single cell undervoltage alarm recovery value | mV | 1 |  |
| `0x1808` | Single cell undervoltage alarm delay | mS | 1 |  |
| `0x1809` | Single undervoltage protection value | mV | 1 |  |
| `0x180A` | Single undervoltage protection recovery value | mV | 1 |  |
| `0x180B` | Single cell undervoltage protection delay | mS | 1 |  |

### Pack voltage

Range 0x180C–0x1817 · 12 registers

| Address | Parameter | Unit | Scale / offset | Notes |
| --- | --- | --- | --- | --- |
| `0x180C` | Total pressure overpressure alarm value | V | 0.01 |  |
| `0x180D` | Total pressure overpressure alarm recovery value | V | 0.01 |  |
| `0x180E` | Total pressure overpressure alarm delay | mS | 1 |  |
| `0x180F` | Total voltage overvoltage protection value | V | 0.01 |  |
| `0x1810` | Total pressure overvoltage protection recovery value | V | 0.01 |  |
| `0x1811` | Total voltage overvoltage protection delay | mS | 1 |  |
| `0x1812` | Total voltage undervoltage alarm value | V | 0.01 |  |
| `0x1813` | Total voltage undervoltage alarm recovery value | V | 0.01 |  |
| `0x1814` | Total voltage undervoltage alarm delay | mS | 1 |  |
| `0x1815` | Total voltage undervoltage protection value | V | 0.01 |  |
| `0x1816` | Total voltage undervoltage protection recovery value | V | 0.01 |  |
| `0x1817` | Total voltage undervoltage protection delay | mS | 1 |  |

### Current

Range 0x1818–0x182B · 20 registers

| Address | Parameter | Unit | Scale / offset | Notes |
| --- | --- | --- | --- | --- |
| `0x1818` | Charging overcurrent alarm value | A | 0.1 |  |
| `0x1819` | Charging overcurrent alarm recovery value | A | 0.1 |  |
| `0x181A` | Charging overcurrent alarm delay | mS | 1 |  |
| `0x181B` | Charge overcurrent protection value | A | 0.1 |  |
| `0x181C` | Charging overcurrent protection delay | mS | 1 |  |
| `0x181D` | Charge overcurrent recovery delay | S | 1 |  |
| `0x181E` | Charge overcurrent lock times | Times | 1 |  |
| `0x181F` | Charge overcurrent 2 protection value | A | 0.1 |  |
| `0x1820` | Charge overcurrent 2 protection delay | ms | 1 |  |
| `0x1821` | Charge overcurrent 2 recovery delay | S | 1 |  |
| `0x1822` | Discharge overcurrent alarm value | A | 0.1 |  |
| `0x1823` | Discharge overcurrent alarm recovery value | A | 0.1 |  |
| `0x1824` | Discharge overcurrent alarm delay | mS | 1 |  |
| `0x1825` | Discharge overcurrent protection value | A | 0.1 |  |
| `0x1826` | Discharge overcurrent protection delay | ms | 1 |  |
| `0x1827` | Discharge overcurrent recovery delay | S | 1 |  |
| `0x1828` | Discharge overcurrent lock times | Times | 1 |  |
| `0x1829` | Discharge overcurrent 2 protection value | A | 0.1 |  |
| `0x182A` | Discharge overcurrent 2 protection delay | ms | 1 |  |
| `0x182B` | Discharge overcurrent 2 recovery delay | S | 1 |  |

### Temperature

Range 0x182C–0x1855 · 42 registers

| Address | Parameter | Unit | Scale / offset | Notes |
| --- | --- | --- | --- | --- |
| `0x182C` | Charging high temperature warning value | ℃ | 0.1 / -50 |  |
| `0x182D` | Charging high temperature alarm recovery value | ℃ | 0.1 / -50 |  |
| `0x182E` | Charging high temperature alarm delay | ms | 1 |  |
| `0x182F` | Charging high temperature protection value | ℃ | 0.1 / -50 |  |
| `0x1830` | Charging high temperature protection recovery value | ℃ | 0.1 / -50 |  |
| `0x1831` | Charging high temperature protection delay | ms | 1 |  |
| `0x1832` | Charging under-temperature warning value | ℃ | 0.1 / -50 |  |
| `0x1833` | Charging under-temperature alarm recovery value | ℃ | 0.1 / -50 |  |
| `0x1834` | Charging under-temperature alarm delay | ms | 1 |  |
| `0x1835` | Charging under-temperature protection value | ℃ | 0.1 / -50 |  |
| `0x1836` | Charging under-temperature protection recovery value | ℃ | 0.1 / -50 |  |
| `0x1837` | Charging under-temperature protection delay | ms | 1 |  |
| `0x1838` | Discharge high temperature warning value | ℃ | 0.1 / -50 |  |
| `0x1839` | Discharge high temperature alarm recovery value | ℃ | 0.1 / -50 |  |
| `0x183A` | Discharge high temperature alarm delay | ms | 1 |  |
| `0x183B` | Discharge high temperature protection value | ℃ | 0.1 / -50 |  |
| `0x183C` | Discharge high temperature protection recovery value | ℃ | 0.1 / -50 |  |
| `0x183D` | Discharge high temperature protection delay | ms | 1 |  |
| `0x183E` | Discharge undertemperature alarm value | ℃ | 0.1 / -50 |  |
| `0x183F` | Discharge undertemperature alarm recovery value | ℃ | 0.1 / -50 |  |
| `0x1840` | Discharge undertemperature alarm delay | ms | 1 |  |
| `0x1841` | Discharge under-temperature protection value | ℃ | 0.1 / -50 |  |
| `0x1842` | Discharge under-temperature protection recovery value | ℃ | 0.1 / -50 |  |
| `0x1843` | Discharge under-temperature protection delay | ms | 1 |  |
| `0x1844` | MOS high temperature warning value | ℃ | 0.1 / -50 |  |
| `0x1845` | MOS high temperature alarm recovery value | ℃ | 0.1 / -50 |  |
| `0x1846` | MOS high temperature alarm delay | ms | 1 |  |
| `0x1847` | MOS high temperature protection value | ℃ | 0.1 / -50 |  |
| `0x1848` | MOS high temperature protection recovery value | ℃ | 0.1 / -50 |  |
| `0x1849` | MOS high temperature protection delay | ms | 1 |  |
| `0x184A` | Ambient high temperature alarm value | ℃ | 0.1 / -50 |  |
| `0x184B` | Ambient high temperature alarm recovery value | ℃ | 0.1 / -50 |  |
| `0x184C` | Ambient high temperature alarm delay | ms | 1 |  |
| `0x184D` | Ambient high temperature protection value | ℃ | 0.1 / -50 |  |
| `0x184E` | Ambient high temperature protection recovery value | ℃ | 0.1 / -50 |  |
| `0x184F` | Ambient high temperature protection delay | ms | 1 |  |
| `0x1850` | Low ambient temperature warning value | ℃ | 0.1 / -50 |  |
| `0x1851` | Ambient low temperature alarm recovery value | ℃ | 0.1 / -50 |  |
| `0x1852` | Ambient low temperature alarm delay | ms | 1 |  |
| `0x1853` | Ambient low temperature protection value | ℃ | 0.1 / -50 |  |
| `0x1854` | Ambient low temperature protection recovery value | ℃ | 0.1 / -50 |  |
| `0x1855` | Ambient low temperature protection delay | ms | 1 |  |

### Difference & SOC

Range 0x1856–0x1864 · 15 registers

| Address | Parameter | Unit | Scale / offset | Notes |
| --- | --- | --- | --- | --- |
| `0x1856` | Temperature difference too large alarm value | ℃ | 0.1 |  |
| `0x1857` | Temperature difference too large alarm recovery value | ℃ | 0.1 |  |
| `0x1858` | Excessive temperature difference alarm delay | mS | 1 |  |
| `0x1859` | Temperature difference protection value | ℃ | 0.1 |  |
| `0x185A` | Temperature difference protection recovery value | ℃ | 0.1 |  |
| `0x185B` | Temperature difference too large protection delay | mS | 1 |  |
| `0x185C` | Pressure difference too large alarm value | mV | 1 |  |
| `0x185D` | Overpressure alarm recovery value | mV | 1 |  |
| `0x185E` | Excessive pressure difference alarm delay | mS | 1 |  |
| `0x185F` | Over-voltage protection value | mV | 1 |  |
| `0x1860` | Overpressure protection recovery value | mV | 1 |  |
| `0x1861` | Overvoltage protection delay | mS | 1 |  |
| `0x1862` | SOC low warning value | % | 1 |  |
| `0x1863` | SOC low alarm recovery value | % | 1 |  |
| `0x1864` | SOC low warning delay | mS | 1 |  |

### System & control

Range 0x1A00–0x1A10 · 17 registers

| Address | Parameter | Unit | Scale / offset | Notes |
| --- | --- | --- | --- | --- |
| `0x1A00` | Year | — | 1 |  |
| `0x1A01` | Month-Day | — | 1 | Month - high 8 bits |
| `0x1A02` | Hour-Minute | — | 1 | hour - high 8 bits |
| `0x1A03` | Seconds-weeks | — | 1 | Seconds - high 8 bits |
| `0x1A04` | MOS Control | — | 1 | 0xA5XX: Enable / XX indicates the location. / BIT0: indicates discharge MOS / BIT1: indicates charging MOS / For example, 0xA501: turn on discharge and turn off |
| `0x1A05` | RS485 inverter protocol configuration | — | 1 | 0:Pylon / 1: Growatt / 2:Voltronic / 3: LXP / 4: Deye / 5: INVT / 6: SRNE / 7: IY / 8:SMK |
| `0x1A06` | CAN inverter protocol configuration | — | 1 | 0:Pylon / 1: Growatt / 2: GoodWe / 3: Sofor / 4: Victron / 5: Voltronic / 6: LXP / 7: Deye / 8: Ginlong / 9: SMA / 10: VMII / 11: SRNE / 12: INVT / 13: SOROUPS / 14: MUST / 15: Solar |
| `0x1A07` | RS485 Baud Rate | — | 1 | 0:9600 / 1:19200 / 2:38400 / 3:115200 |
| `0x1A08` | CAN baud rate | — | 1 | 0:500K / 1:100K / 2:125K / 3:250K |
| `0x1A09` | Charging requirement voltage | V | 0.1 |  |
| `0x1A0A` | Charging demand current | A | 0.1 |  |
| `0x1A0B` | Charging requirement voltage | V | 0.1 |  |
| `0x1A0C` | Charging demand current | A | 0.1 |  |
| `0x1A0D` | Balanced mode | — | 1 | 0: Charge |
| `0x1A0E` | Control Commands | — | 1 | 0xA510: Turn off the ambient light / 0xA5A5: Shutdown and hibernation |
| `0x1A0F` | Master control commands | — | 1 | 0x1111: Disable shutdown by pressing key / Other buttons to shut down |
| `0x1A10` | BMS Power Consumption | — | 1 | mA, maximum setting 500mA |

#### Notes on the system and control registers

- **Date and time** (`0x1A00`–`0x1A03`): registers that hold two fields keep the first field in the high
  byte and the second in the low byte. For example, `0x1A01` = month in the high byte, day in the low byte.
- **`0x1A04` MOS control** is written as `0xA5XX`. `0xA5` enables the command and `XX` is a bit field:
  bit 0 = discharge MOS, bit 1 = charge MOS. For example, `0xA501` turns the discharge MOS on and the
  charge MOS off.
- **`0x1A09`–`0x1A0C`:** the app labels `0x1A0B` and `0x1A0C` with the same names as `0x1A09` and
  `0x1A0A`. Going by the input registers `0x101F`–`0x1022`, they are most likely the *discharge* request
  voltage and current. Check against the official A11 document before relying on them.
- **`0x1A10` BMS power consumption** is in mA, up to 500 mA.

---

## 10. Bus scan and polling

**Bus scan.** On connect, and when *Rescan bus* is clicked, the app sends a `0x04` read of one register
at `0x1000` to every address from `0x10` to `0x2F` in turn. Each probe waits for the shorter of the
configured timeout and **300 ms**. Every address that returns a valid frame is added to the query list.

**Query list.** The automatically discovered addresses are merged with the addresses ticked or unticked
by hand during the connection. Manual changes survive a rescan and are cleared on disconnect. Requests to
any address outside the list are refused before they reach the bus.

**Polling.** The active module's input register blocks (section 7) are read every 500, 1000, 2000 or
5000 ms until disconnect. Polling pauses while a bus scan is running.
