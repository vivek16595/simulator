import fs from 'fs';
import path from 'path';
import { config } from '../config/index.js';
import { CsvFileMetadata, WeldBead } from '../models/types.js';

export class PathTraversalError extends Error {
  constructor(message: string = 'Path traversal detected') {
    super(message);
    this.name = 'PathTraversalError';
  }
}

export class PanasonicCsvWriter {
  private outputBaseDir: string;
  private fileMetadataStore: CsvFileMetadata[] = [];
  private wireUsageOdometer: Map<string, number> = new Map();
  private stateManager?: { getCellById(cellId: string): { robots?: { controllerSerialNumber?: string }[] } | undefined };

  constructor(
    outputDir?: string,
    stateManager?: { getCellById(cellId: string): { robots?: { controllerSerialNumber?: string }[] } | undefined }
  ) {
    this.outputBaseDir = outputDir || config.csvOutputDir;
    this.stateManager = stateManager;
    this.ensureDirectory(this.outputBaseDir);
    this.scanExistingFilesFromDisk();
  }

  public setStateManager(stateManager: { getCellById(cellId: string): { robots?: { controllerSerialNumber?: string }[] } | undefined }) {
    this.stateManager = stateManager;
  }

  public getOutputBaseDir(): string {
    return this.outputBaseDir;
  }

  public rescanDisk() {
    this.scanExistingFilesFromDisk();
  }

  private scanExistingFilesFromDisk() {
    try {
      if (!fs.existsSync(this.outputBaseDir)) return;
      const controllerDirs = fs.readdirSync(this.outputBaseDir, { withFileTypes: true });
      for (const cDir of controllerDirs) {
        if (!cDir.isDirectory()) continue;
        const controllerSN = cDir.name;
        const cPath = path.join(this.outputBaseDir, controllerSN);
        const files = fs.readdirSync(cPath);
        for (const fileName of files) {
          if (!fileName.endsWith('.csv')) continue;
          const fullPath = path.join(cPath, fileName);
          const stats = fs.statSync(fullPath);
          let fileType: 'WELDEVLOG' | 'OPREVLOG' | 'WAVEFORM' = 'WAVEFORM';
          if (fileName.includes('WELDEVLOG')) fileType = 'WELDEVLOG';
          else if (fileName.includes('OPREVLOG')) fileType = 'OPREVLOG';

          let workSN: string | undefined;
          let workSNs: string[] | undefined;

          if (fileType === 'WAVEFORM') {
            const match = fileName.match(/^W(\d{10})(?:00000)?\d{14}(?:_\d+)*\.csv$/);
            if (match) workSN = match[1];
          } else if (fileType === 'WELDEVLOG') {
            try {
              const content = fs.readFileSync(fullPath, 'utf-8');
              const lines = content.split(/\r?\n/).filter(line => line.trim().length > 0);
              const found = new Set<string>();
              for (let i = 2; i < lines.length; i++) {
                const cols = lines[i].split(',');
                if (cols[6]?.trim()) {
                  found.add(cols[6].trim());
                }
              }
              if (found.size > 0) {
                workSNs = Array.from(found);
                workSN = workSNs[workSNs.length - 1];
              }
            } catch {}
          }

          this.recordFileMetadata({
            id: `${controllerSN}-${fileName}`,
            fileName,
            fileType,
            controllerSN,
            cellId: '',
            workSN,
            workSNs,
            createdAt: stats.mtime.toISOString(),
            path: fullPath,
            sizeBytes: stats.size
          });
        }
      }
    } catch (err) {
      // Ignore scan errors on fresh empty startup
    }
  }

  private ensureDirectory(dirPath: string) {
    if (!fs.existsSync(dirPath)) {
      fs.mkdirSync(dirPath, { recursive: true });
    }
  }

  private formatDateForFileName(date: Date): string {
    const yyyy = date.getFullYear();
    const mm = String(date.getMonth() + 1).padStart(2, '0');
    const dd = String(date.getDate()).padStart(2, '0');
    return `${yyyy}${mm}${dd}`;
  }

  private formatTimestamp(date: Date): string {
    const yyyy = date.getFullYear();
    const mm = String(date.getMonth() + 1).padStart(2, '0');
    const dd = String(date.getDate()).padStart(2, '0');
    const hh = String(date.getHours()).padStart(2, '0');
    const min = String(date.getMinutes()).padStart(2, '0');
    const ss = String(date.getSeconds()).padStart(2, '0');
    return `${yyyy}${mm}${dd}${hh}${min}${ss}`;
  }

  public formatLocalDateTime(date: Date = new Date()): string {
    const yyyy = date.getFullYear();
    const mm = String(date.getMonth() + 1).padStart(2, '0');
    const dd = String(date.getDate()).padStart(2, '0');
    const hh = String(date.getHours()).padStart(2, '0');
    const min = String(date.getMinutes()).padStart(2, '0');
    const ss = String(date.getSeconds()).padStart(2, '0');
    const sss = String(date.getMilliseconds()).padStart(3, '0');
    return `${yyyy}-${mm}-${dd} ${hh}:${min}:${ss}.${sss}`;
  }

  /**
   * Appends a record to the daily WELDEVLOG for the specified controller.
   * File format: YYYYMMDDWELDEVLOG00.csv
   */
  public async writeWeldevlog(
    controllerSN: string,
    cellId: string,
    workSN: string,
    programNo: string,
    subProgramNo: string,
    bead: WeldBead,
    status: 'OK' | 'FAULT' = 'OK',
    errorCode: string = '0000'
  ): Promise<string> {
    const now = new Date();
    const dateStr = this.formatDateForFileName(now);
    const fileName = `${dateStr}WELDEVLOG00.csv`;
    const controllerDir = path.join(this.outputBaseDir, controllerSN);
    this.ensureDirectory(controllerDir);

    const filePath = path.join(controllerDir, fileName);
    let isNew = !fs.existsSync(filePath);

    // If file exists, verify line 2 is the correct 109-column Panasonic header.
    // If the header is old/wrong, rename to a .legacy file and start fresh.
    if (!isNew) {
      try {
        const existingContent = await fs.promises.readFile(filePath, 'utf-8');
        const lines = existingContent.split(/\r?\n/);
        const secondLine = lines[1] ?? '';
        const expectedHeaderStart = 'Year(log timing),Month(log timing)';
        if (!secondLine.startsWith(expectedHeaderStart)) {
          const legacyName = fileName.replace('.csv', `.legacy-${Date.now()}.csv`);
          const legacyPath = path.join(controllerDir, legacyName);
          await fs.promises.rename(filePath, legacyPath);
          isNew = true;
        }
      } catch {
        // If we cannot read the file, treat it as new and overwrite
        isNew = true;
      }
    }

    // Official Panasonic Weld Event Log Header (Exact OEM Format)
    const headerRow1 = `Panasonic Weld Event Log,2,Controller S/N,${controllerSN}` + ','.repeat(105) + '\r\n';
    const headerRow2 = 'Year(log timing),Month(log timing),Day(log timing),Hour(log timing),Minute(log timing),Second(log timing),Work S/N,Weld line ID,Year(recent torch ON),Month(recent torch ON),Day(recent torch ON),Hour(recent torch ON),Minute(recent torch ON),Second(recent torch ON),Year(recent torch OFF),Month(recent torch OFF),Day(recent torch OFF),Hour(recent torch OFF),Minute(recent torch OFF),Second(recent torch OFF),Status,Program,Program comment,Weld start position,Weld start position comment,Log position,Log position comment,Weld error,Command current [A],Command Ip [A],Command voltage [V],Weld speed [m/min],Current output [A],Voltage output [V],Short count,Instant arc lack time [ms],Motor current [A],Wire speed [m/min],TCH start,Arc time [s],Arc monitor time [s],Wire usage A of char.1(log start) [m],Wire usage A of char.2(log start) [m],Wire usage A of char.3(log start) [m],Wire usage A of char.4(log start) [m],Wire usage A of char.5(log start) [m],Wire usage A of char.1(log end) [m],Wire usage A of char.2(log end) [m],Wire usage A of char.3(log end) [m],Wire usage A of char.4(log end) [m],Wire usage A of char.5(log end) [m],Wire usage B of char.1(log start) [m],Wire usage B of char.2(log start) [m],Wire usage B of char.3(log start) [m],Wire usage B of char.4(log start) [m],Wire usage B of char.5(log start) [m],Wire usage B of char.1(log end) [m],Wire usage B of char.2(log end) [m],Wire usage B of char.3(log end) [m],Wire usage B of char.4(log end) [m],Wire usage B of char.5(log end) [m],Arc retry count,Stick release count,None,None,None,None,None,Current deviation,Voltage deviation,Short deviation,Instant arc lack time deviation,Motor current deviation,Variable deviation,Current deviation 2,Voltage deviation 2,Short deviation 2,Instant arc lack time deviation 2,Motor current deviation 2,Variable deviation 2,Current Upper deviation,Current Lower deviation,Voltage Upper deviation,Voltage Lower deviation,Short Upper deviation,Short Lower deviation,Variable Upper deviation,Variable Lower deviation,Current Upper deviation 2,Current Lower deviation 2,Voltage Upper deviation 2,Voltage Lower deviation 2,Short Upper deviation 2,Short Lower deviation 2,Variable Upper deviation 2,Variable Lower deviation 2,User ID,Cooperative mode,Weld char. No.,AC/DC,Tip,Material,Weld method,Pulse,Start Control,Wire diameter,Extension,Version,Special weld method\r\n';

    const beadNo = bead.beadNumber || 1;
    const isFault = status === 'FAULT';
    const arcDuration = isFault ? 0.7 : (bead.durationSeconds || 4.0);
    const torchOnDate = new Date(now.getTime() - Math.round(arcDuration * 1000));
    const torchOffDate = isFault ? null : now;

    // Track cumulative wire usage
    const currentWire = this.wireUsageOdometer.get(controllerSN) ?? 6322.46;
    const wireSpeedVal = bead.wireFeedRate || 5.5;
    const consumedMeters = Number(((arcDuration * wireSpeedVal) / 60).toFixed(2));
    const endWire = Number((currentWire + consumedMeters).toFixed(2));
    this.wireUsageOdometer.set(controllerSN, endWire);

    const cmdCurrent = Math.round(bead.targetCurrent || 140);
    const cmdVoltage = Number((bead.targetVoltage || 18.0).toFixed(1));
    const currentOut = isFault ? 136 : Math.round((bead.actualCurrent ?? bead.targetCurrent ?? 140) + (Math.random() * 4 - 2));
    const voltOut = isFault ? 17.2 : Number(((bead.actualVoltage ?? bead.targetVoltage ?? 18.0) + (Math.random() * 0.4 - 0.2)).toFixed(1));
    const shortCount = Math.floor(64 + Math.random() * 6);
    const motorCurrent = 0.32;
    const tchStart = beadNo === 1 ? 'Touch start' : 'None';
    const startPoint = `P${String(beadNo * 2 + 3).padStart(3, '0')}`;
    const endPoint = `P${String(beadNo * 2 + 4).padStart(3, '0')}`;
    const weldError = isFault ? (errorCode !== '0000' ? errorCode : 'E-1002') : 'None';
    const curDev = Number((Math.abs(currentOut - cmdCurrent) + 0.4).toFixed(1));
    const voltDev = Number((Math.abs(voltOut - cmdVoltage) + 0.1).toFixed(1));

    const rowValues = [
      now.getFullYear(), now.getMonth() + 1, now.getDate(), now.getHours(), now.getMinutes(), now.getSeconds(),
      workSN,
      beadNo,
      torchOnDate.getFullYear(), torchOnDate.getMonth() + 1, torchOnDate.getDate(), torchOnDate.getHours(), torchOnDate.getMinutes(), torchOnDate.getSeconds(),
      torchOffDate ? torchOffDate.getFullYear() : 0,
      torchOffDate ? torchOffDate.getMonth() + 1 : 0,
      torchOffDate ? torchOffDate.getDate() : 0,
      torchOffDate ? torchOffDate.getHours() : 0,
      torchOffDate ? torchOffDate.getMinutes() : 0,
      torchOffDate ? torchOffDate.getSeconds() : 0,
      isFault ? 1 : 0,
      subProgramNo || 'SUB_1',
      `Seam Weld Pass #${beadNo}`,
      startPoint, 'Torch In', endPoint, 'Torch Out',
      weldError,
      cmdCurrent, 0, cmdVoltage, 0.5,
      currentOut, voltOut, shortCount, 0, motorCurrent, wireSpeedVal,
      tchStart, arcDuration.toFixed(1), arcDuration.toFixed(1),
      currentWire, 0.00, 0.00, 0.00, 0.00,
      endWire, 0.00, 0.00, 0.00, 0.00,
      currentWire, 0.00, 0.00, 0.00, 0.00,
      endWire, 0.00, 0.00, 0.00, 0.00,
      0, 0,
      'None', 'None', 'None', 'None', 'None',
      curDev, voltDev, 2, 0, 0.02, 0.0,
      Number((curDev * 0.9).toFixed(1)), Number((voltDev * 0.9).toFixed(1)), 1, 0, 0.01, 0.0,
      15.0, -15.0, 2.0, -2.0, 10, -10, 0.0, 0.0,
      15.0, -15.0, 2.0, -2.0, 10, -10, 0.0, 0.0,
      'robot', 'N/A', 1, 'DC', 'STD', 'Steel', 'SP-MAG2(80:20)', 'Invalid', 'STD', '1.0mm', '15mm', 0, 'None'
    ];

    const row = rowValues.join(',') + '\r\n';

    if (isNew) {
      await fs.promises.writeFile(filePath, headerRow1 + headerRow2 + row, 'utf-8');
    } else {
      await fs.promises.appendFile(filePath, row, 'utf-8');
    }

    const stats = await fs.promises.stat(filePath);
    this.recordFileMetadata({
      id: `${controllerSN}-${fileName}`,
      fileName,
      fileType: 'WELDEVLOG',
      controllerSN,
      cellId,
      workSN,
      beadNumber: bead.beadNumber,
      createdAt: now.toISOString(),
      path: filePath,
      sizeBytes: stats.size
    });

    return filePath;
  }

  /**
   * Appends a pre-formatted 109-column OEM WELDEVLOG row to the daily file
   * in the robot controller's designated directory (<outputBaseDir>/<controllerSN>/).
   */
  public async appendRawWeldevlogRow(
    controllerSN: string,
    cellId: string = 'CELL-01',
    workSN: string = '2510',
    rawRow: string = ''
  ): Promise<string> {
    const now = new Date();
    const dateStr = this.formatDateForFileName(now);
    const fileName = `${dateStr}WELDEVLOG00.csv`;
    const controllerDir = path.join(this.outputBaseDir, controllerSN);
    const rel = path.relative(this.outputBaseDir, controllerDir);
    if (rel.startsWith('..') || path.isAbsolute(rel)) {
      throw new PathTraversalError(`Invalid controllerSN: path traversal detected for '${controllerSN}'`);
    }
    this.ensureDirectory(controllerDir);

    const filePath = path.join(controllerDir, fileName);
    let isNew = !fs.existsSync(filePath);

    // If file exists, verify line 2 is the correct 109-column Panasonic header.
    // If the header is old/wrong, rename to a .legacy file and start fresh.
    if (!isNew) {
      try {
        const existingContent = await fs.promises.readFile(filePath, 'utf-8');
        const lines = existingContent.split(/\r?\n/);
        const secondLine = lines[1] ?? '';
        const expectedHeaderStart = 'Year(log timing),Month(log timing)';
        if (!secondLine.startsWith(expectedHeaderStart)) {
          const legacyName = fileName.replace('.csv', `.legacy-${Date.now()}.csv`);
          const legacyPath = path.join(controllerDir, legacyName);
          await fs.promises.rename(filePath, legacyPath);
          isNew = true;
        }
      } catch {
        // If we cannot read the file, treat it as new and overwrite
        isNew = true;
      }
    }

    const headerRow1 = `Panasonic Weld Event Log,2,Controller S/N,${controllerSN}` + ','.repeat(105) + '\r\n';
    const headerRow2 = 'Year(log timing),Month(log timing),Day(log timing),Hour(log timing),Minute(log timing),Second(log timing),Work S/N,Weld line ID,Year(recent torch ON),Month(recent torch ON),Day(recent torch ON),Hour(recent torch ON),Minute(recent torch ON),Second(recent torch ON),Year(recent torch OFF),Month(recent torch OFF),Day(recent torch OFF),Hour(recent torch OFF),Minute(recent torch OFF),Second(recent torch OFF),Status,Program,Program comment,Weld start position,Weld start position comment,Log position,Log position comment,Weld error,Command current [A],Command Ip [A],Command voltage [V],Weld speed [m/min],Current output [A],Voltage output [V],Short count,Instant arc lack time [ms],Motor current [A],Wire speed [m/min],TCH start,Arc time [s],Arc monitor time [s],Wire usage A of char.1(log start) [m],Wire usage A of char.2(log start) [m],Wire usage A of char.3(log start) [m],Wire usage A of char.4(log start) [m],Wire usage A of char.5(log start) [m],Wire usage A of char.1(log end) [m],Wire usage A of char.2(log end) [m],Wire usage A of char.3(log end) [m],Wire usage A of char.4(log end) [m],Wire usage A of char.5(log end) [m],Wire usage B of char.1(log start) [m],Wire usage B of char.2(log start) [m],Wire usage B of char.3(log start) [m],Wire usage B of char.4(log start) [m],Wire usage B of char.5(log start) [m],Wire usage B of char.1(log end) [m],Wire usage B of char.2(log end) [m],Wire usage B of char.3(log end) [m],Wire usage B of char.4(log end) [m],Wire usage B of char.5(log end) [m],Arc retry count,Stick release count,None,None,None,None,None,Current deviation,Voltage deviation,Short deviation,Instant arc lack time deviation,Motor current deviation,Variable deviation,Current deviation 2,Voltage deviation 2,Short deviation 2,Instant arc lack time deviation 2,Motor current deviation 2,Variable deviation 2,Current Upper deviation,Current Lower deviation,Voltage Upper deviation,Voltage Lower deviation,Short Upper deviation,Short Lower deviation,Variable Upper deviation,Variable Lower deviation,Current Upper deviation 2,Current Lower deviation 2,Voltage Upper deviation 2,Voltage Lower deviation 2,Short Upper deviation 2,Short Lower deviation 2,Variable Upper deviation 2,Variable Lower deviation 2,User ID,Cooperative mode,Weld char. No.,AC/DC,Tip,Material,Weld method,Pulse,Start Control,Wire diameter,Extension,Version,Special weld method\r\n';

    const normalizedRow = rawRow.endsWith('\r\n') ? rawRow : (rawRow.endsWith('\n') ? rawRow.replace(/\n$/, '\r\n') : rawRow + '\r\n');

    if (isNew) {
      await fs.promises.writeFile(filePath, headerRow1 + headerRow2 + normalizedRow, 'utf-8');
    } else {
      await fs.promises.appendFile(filePath, normalizedRow, 'utf-8');
    }

    const stats = await fs.promises.stat(filePath);
    this.recordFileMetadata({
      id: `${controllerSN}-${fileName}`,
      fileName,
      fileType: 'WELDEVLOG',
      controllerSN,
      cellId,
      workSN,
      createdAt: now.toISOString(),
      path: filePath,
      sizeBytes: stats.size
    });

    return filePath;
  }

  /**
   * Appends an event to the daily OPREVLOG for the specified controller.
   * File format: YYYYMMDDOPREVLOG00.csv
   */
  public async writeOprevlog(
    controllerSN: string,
    cellId: string,
    eventCode: string,
    eventDescription: string,
    details: string = '',
    operatorId: string = 'AUTO_OP_01'
  ): Promise<string> {
    const now = new Date();
    const dateStr = this.formatDateForFileName(now);
    const fileName = `${dateStr}OPREVLOG00.csv`;
    const controllerDir = path.join(this.outputBaseDir, controllerSN);
    this.ensureDirectory(controllerDir);

    const filePath = path.join(controllerDir, fileName);
    const isNew = !fs.existsSync(filePath);

    // Standard Panasonic Operational Event Log Header: row DateTime formatted as local YYYY-MM-DD HH:mm:ss.SSS
    const header = 'DateTime,EventCode,EventDescription,OperatorId,Details\r\n';
    const localDateTimeStr = this.formatLocalDateTime(now);
    const row = `${localDateTimeStr},${eventCode},"${eventDescription}",${operatorId},"${details.replace(/"/g, '""')}"\r\n`;

    if (isNew) {
      await fs.promises.writeFile(filePath, header + row, 'utf-8');
    } else {
      await fs.promises.appendFile(filePath, row, 'utf-8');
    }

    const stats = await fs.promises.stat(filePath);
    this.recordFileMetadata({
      id: `${controllerSN}-${fileName}`,
      fileName,
      fileType: 'OPREVLOG',
      controllerSN,
      cellId,
      createdAt: now.toISOString(),
      path: filePath,
      sizeBytes: stats.size
    });

    return filePath;
  }

  /**
   * Generates a Panasonic-format Waveform file for a completed bead.
   * File format: W<10-digit WorkSN>00000<YYYYMMDDHHMMSS>.csv
   * Header: Exactly 8 lines
   * Sampling: 100 ms physical intervals
   */
  public async writeWaveform(
    controllerSN: string,
    cellId: string,
    robotModel: string,
    workSN: string,
    programNo: string,
    subProgramNo: string,
    bead: WeldBead,
    startTime?: Date
  ): Promise<string> {
    const timestamp = startTime ?? new Date();
    const tsStr = this.formatTimestamp(timestamp);
    // 10-digit WorkSN: strip non-digits, then padStart(10, '0')
    const digitsOnly = workSN.replace(/\D/g, '');
    const paddedWorkSN = digitsOnly.padStart(10, '0').slice(-10);
    let fileName = `W${paddedWorkSN}00000${tsStr}.csv`;
    const controllerDir = path.join(this.outputBaseDir, controllerSN);
    this.ensureDirectory(controllerDir);

    let filePath = path.join(controllerDir, fileName);
    if (fs.existsSync(filePath)) {
      const ms = String(timestamp.getMilliseconds()).padStart(3, '0');
      fileName = `W${paddedWorkSN}00000${tsStr}_${ms}.csv`;
      filePath = path.join(controllerDir, fileName);
      let counter = 1;
      while (fs.existsSync(filePath)) {
        fileName = `W${paddedWorkSN}00000${tsStr}_${ms}_${counter}.csv`;
        filePath = path.join(controllerDir, fileName);
        counter++;
      }
    }

    // EXACT 8-line Panasonic controller header:
    const headerLines = [
      '[HEADER]',
      'FILE_FORMAT=PANASONIC_WAVEFORM_V2',
      `ROBOT_MODEL=${robotModel}`,
      `CONTROLLER_SN=${controllerSN}`,
      `PROGRAM_NO=${programNo}`,
      `BEAD_NO=${bead.beadNumber}`,
      'SAMPLING_INTERVAL_MS=100',
      `TIMESTAMP=${this.formatLocalDateTime(timestamp)}`
    ];

    // Data table header
    const dataHeader = 'Time_s,Current_A,Voltage_V,WireFeed_m_min,GasFlow_L_min';

    // Generate 100 ms time-series points
    const rows: string[] = [];
    const totalSamples = Math.max(10, Math.round((bead.durationSeconds * 1000) / 100));

    const baseCurrent = bead.actualCurrent ?? bead.targetCurrent;
    const baseVoltage = bead.actualVoltage ?? bead.targetVoltage;
    const baseWire = bead.wireFeedRate;
    const baseGas = bead.gasFlowRate;

    for (let i = 0; i <= totalSamples; i++) {
      const timeS = (i * 0.1).toFixed(2);
      // Realistic minor physical fluctuations
      const noiseI = (Math.sin(i * 0.5) * 2.2) + ((Math.random() - 0.5) * 1.5);
      const noiseV = (Math.cos(i * 0.5) * 0.4) + ((Math.random() - 0.5) * 0.3);
      const cur = Math.max(0, baseCurrent + noiseI).toFixed(1);
      const volt = Math.max(0, baseVoltage + noiseV).toFixed(1);
      const wire = Math.max(0, baseWire + (Math.random() - 0.5) * 0.2).toFixed(1);
      const gas = Math.max(0, baseGas + (Math.random() - 0.5) * 0.1).toFixed(1);

      rows.push(`${timeS},${cur},${volt},${wire},${gas}`);
    }

    const fileContent = [...headerLines, dataHeader, ...rows].join('\r\n') + '\r\n';
    await fs.promises.writeFile(filePath, fileContent, 'utf-8');

    const stats = await fs.promises.stat(filePath);
    this.recordFileMetadata({
      id: `${controllerSN}-${fileName}`,
      fileName,
      fileType: 'WAVEFORM',
      controllerSN,
      cellId,
      workSN: paddedWorkSN,
      beadNumber: bead.beadNumber,
      createdAt: timestamp.toISOString(),
      path: filePath,
      sizeBytes: stats.size,
      previewRows: rows.slice(0, 10)
    });

    return fileName;
  }

  private recordFileMetadata(meta: CsvFileMetadata) {
    const existingIdx = this.fileMetadataStore.findIndex(f => f.id === meta.id);
    if (existingIdx >= 0) {
      const existing = this.fileMetadataStore[existingIdx];
      // For daily WELDEVLOG/OPREVLOG, accumulate workSNs rather than overwriting
      const mergedWorkSNs = [...(existing.workSNs ?? (existing.workSN ? [existing.workSN] : []))];
      if (meta.workSNs) {
        for (const s of meta.workSNs) {
          if (!mergedWorkSNs.includes(s)) mergedWorkSNs.push(s);
        }
      }
      if (meta.workSN && !mergedWorkSNs.includes(meta.workSN)) {
        mergedWorkSNs.push(meta.workSN);
      }
      this.fileMetadataStore[existingIdx] = {
        ...meta,
        cellId: meta.cellId || existing.cellId || '',
        workSN: meta.workSN ?? existing.workSN,
        workSNs: mergedWorkSNs.length > 0 ? mergedWorkSNs : undefined
      };
    } else {
      const initialWorkSNs = meta.workSNs ? [...meta.workSNs] : (meta.workSN ? [meta.workSN] : undefined);
      this.fileMetadataStore.unshift({
        ...meta,
        cellId: meta.cellId || '',
        workSNs: initialWorkSNs
      });
    }
  }

  public getAllMetadata(): CsvFileMetadata[] {
    return [...this.fileMetadataStore];
  }

  public getMetadataByCell(
    cellId: string,
    cell?: { robots?: { controllerSerialNumber?: string }[] }
  ): CsvFileMetadata[] {
    const targetCell = cell || this.stateManager?.getCellById(cellId);
    const controllerSNs = new Set<string>();
    if (targetCell?.robots) {
      for (const r of targetCell.robots) {
        if (r.controllerSerialNumber) {
          controllerSNs.add(r.controllerSerialNumber);
        }
      }
    }

    return this.fileMetadataStore.filter(f => {
      if (f.cellId === cellId) return true;
      if (!f.cellId && controllerSNs.size > 0 && controllerSNs.has(f.controllerSN)) {
        return true;
      }
      return false;
    });
  }

  public getMetadataByController(controllerSN: string): CsvFileMetadata[] {
    return this.fileMetadataStore.filter(f => f.controllerSN === controllerSN);
  }

  public async getFileContent(filePath: string): Promise<string> {
    if (!fs.existsSync(filePath)) {
      throw new Error(`File not found: ${filePath}`);
    }
    return fs.promises.readFile(filePath, 'utf-8');
  }
}
