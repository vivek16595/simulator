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

export type OpLogEvent =
  | 'First time program start'
  | 'Called program start'
  | 'Called program normal termination'
  | 'Program normal termination'
  | 'Program forced termination';

export interface OprevlogOptions {
  workSN?: string | number;
  program?: string;
  error?: string;
  runningOnPosition?: string;
  runningOnComment?: string;
  logPosition?: string;
  logPositionComment?: string;
  runningTime?: number;
  arcOnTime?: number;
  powerOnTime?: number;
}

const OPREVLOG_HEADER =
  'Year(log timing),Month(log timing),Day(log timing),Hour(log timing),Minute(log timing),Second(log timing),Work S/N,Log event,Error,Error subcode,Program,Program comment,Recent running output ON position,Recent running output ON position comment,Log position,Log position comment,RT average load factor [%],UA average load factor [%],FA average load factor [%],RW average load factor [%],BW average load factor [%],TW average load factor [%],G1 average load factor [%],G2 average load factor [%],G3 average load factor [%],G4 average load factor [%],G5 average load factor [%],G6 average load factor [%],G7 average load factor [%],G8 average load factor [%],G9 average load factor [%],G10 average load factor [%],G11 average load factor [%],G12 average load factor [%],G13 average load factor [%],G14 average load factor [%],G15 average load factor [%],G16 average load factor [%],G17 average load factor [%],G18 average load factor [%],G19 average load factor [%],G20 average load factor [%],G21 average load factor [%],RT peak load factor [%],UA peak load factor [%],FA peak load factor [%],RW peak load factor [%],BW peak load factor [%],TW peak load factor [%],G1 peak load factor [%],G2 peak load factor [%],G3 peak load factor [%],G4 peak load factor [%],G5 peak load factor [%],G6 peak load factor [%],G7 peak load factor [%],G8 peak load factor [%],G9 peak load factor [%],G10 peak load factor [%],G11 peak load factor [%],G12 peak load factor [%],G13 peak load factor [%],G14 peak load factor [%],G15 peak load factor [%],G16 peak load factor [%],G17 peak load factor [%],G18 peak load factor [%],G19 peak load factor [%],G20 peak load factor [%],G21 peak load factor [%],RT Collision torque [%],UA Collision torque [%],FA Collision torque [%],RW Collision torque [%],BW Collision torque [%],TW Collision torque [%],Power ON time [s],Running time [s],Arc ON time [s],Hold time [s],Error hold time [s],Servo OFF time [s],Idle time [s],Teaching time [s],Downtime [s],Wait time [s],Air cut time [s],GI0003,GI0004,None,None,None,None,None,None,None,None,User ID';

const WAVEFORM_ARC_MONITOR_LINE =
  'Arc monitor number 1, ,Deviation items 1, ,Deviation limit 1, ,Monitor output 1, ,Arc monitor number 2, ,Deviation items 2, ,Deviation limit 2, ,Monitor output 2, ,Arc monitor time [s],3.0';

const WAVEFORM_WELDCHAR_LINE =
  'Weld char. No.,1,AC/DC,DC,Tip,STD,Material,Steel,Weld method,SP-MAG2(80:20),Pulse,Invalid,Start Control,STD,Wire diameter,1.0mm,Extension,15mm,Version,000,Special weld method,None';

const WAVEFORM_SAMPLE_HEADER =
  'Program,Position,Weld error,Command current [A],Command voltage [V],Weld speed [m/min],Current output [A],Voltage output [V],Short count,Instant arc-lack time [ms],Motor current [A],Wire speed [m/min],Pulse frequency [Hz]';

export class PanasonicCsvWriter {
  private outputBaseDir: string;
  private fileMetadataStore: CsvFileMetadata[] = [];
  private wireUsageOdometer: Map<string, number> = new Map();
  private workSnStorePath: string;
  private workSnMap: Map<string, number> = new Map();
  private stateManager?: { getCellById(cellId: string): { robots?: { controllerSerialNumber?: string }[] } | undefined };

  constructor(
    outputDir?: string,
    stateManager?: { getCellById(cellId: string): { robots?: { controllerSerialNumber?: string }[] } | undefined }
  ) {
    this.outputBaseDir = outputDir || config.csvOutputDir;
    this.workSnStorePath = path.join(this.outputBaseDir, 'state', 'work-sn.json');
    this.stateManager = stateManager;
    this.ensureDirectory(this.outputBaseDir);
    this.loadWorkSnStore();
    this.scanExistingFilesFromDisk();
  }

  private loadWorkSnStore() {
    this.workSnMap.clear();
    try {
      if (!fs.existsSync(this.workSnStorePath)) return;
      const raw = fs.readFileSync(this.workSnStorePath, 'utf-8');
      const parsed = JSON.parse(raw) as Record<string, number>;
      if (parsed && typeof parsed === 'object') {
        for (const [k, v] of Object.entries(parsed)) {
          if (typeof v === 'number' && Number.isFinite(v) && v >= 1) {
            this.workSnMap.set(k, v);
          }
        }
      }
    } catch {
      // Ignore corrupt/missing work-sn store
    }
  }

  private saveWorkSnStore() {
    try {
      this.ensureDirectory(path.dirname(this.workSnStorePath));
      const obj: Record<string, number> = {};
      for (const [k, v] of this.workSnMap.entries()) {
        obj[k] = v;
      }
      fs.writeFileSync(this.workSnStorePath, JSON.stringify(obj, null, 2), 'utf-8');
    } catch {
      // Ignore write errors
    }
  }

  private scanHighestWorkSNFromDisk(controllerSN: string): number | null {
    const controllerDir = path.join(this.outputBaseDir, controllerSN);
    if (!fs.existsSync(controllerDir)) return null;

    let highest: number | null = null;
    const consider = (rawVal: string | undefined) => {
      const trimmed = (rawVal ?? '').trim();
      if (!/^\d+$/.test(trimmed)) return;
      const num = parseInt(trimmed, 10);
      if (!Number.isSafeInteger(num) || num < 2510 || num > 999999) return;
      if (highest === null || num > highest) {
        highest = num;
      }
    };

    try {
      const files = fs.readdirSync(controllerDir);
      for (const fileName of files) {
        if (!fileName.endsWith('.csv')) continue;

        const wfMatch = fileName.match(/^W(\d{10})(?:00000)?\d{14}(?:_\d+)*\.csv$/);
        if (wfMatch) {
          consider(wfMatch[1]);
          continue;
        }

        if (fileName.includes('WELDEVLOG') || fileName.includes('OPREVLOG')) {
          try {
            const content = fs.readFileSync(path.join(controllerDir, fileName), 'utf-8');
            const lines = content.split(/\r?\n/);
            let workSnColIdx = -1;
            for (const line of lines) {
              if (!line.trim()) continue;
              const cols = line.split(',');
              if (workSnColIdx === -1) {
                const idx = cols.findIndex(c => c.trim() === 'Work S/N');
                if (idx !== -1) {
                  workSnColIdx = idx;
                }
                continue;
              }
              if (cols.length > workSnColIdx) {
                consider(cols[workSnColIdx]);
              }
            }
          } catch {
            // Ignore unreadable CSV files
          }
        }
      }
    } catch {
      // Ignore directory read errors
    }

    return highest;
  }

  public getCurrentWorkSN(controllerSN: string): number {
    this.loadWorkSnStore();
    const existing = this.workSnMap.get(controllerSN);
    if (existing !== undefined) {
      return existing;
    }
    const highestOnDisk = this.scanHighestWorkSNFromDisk(controllerSN);
    return highestOnDisk !== null ? highestOnDisk + 1 : 2510;
  }

  private computeWeldSpeedMMin(travelSpeed?: number): string {
    const raw = travelSpeed && travelSpeed > 0 ? travelSpeed : 45;
    const mPerMin = raw >= 100 ? raw / 1000 : raw / 100;
    return mPerMin.toFixed(2);
  }

  public incrementWorkSN(controllerSN: string): number {
    const next = this.getCurrentWorkSN(controllerSN) + 1;
    this.workSnMap.set(controllerSN, next);
    this.saveWorkSnStore();
    return next;
  }

  /**
   * Atomically allocates the next Work S/N for a controller (starting at 2510),
   * persists the incremented value in state/work-sn.json, and returns the allocated number.
   */
  public allocateNextWorkSN(controllerSN: string): number {
    const allocated = this.getCurrentWorkSN(controllerSN);
    this.workSnMap.set(controllerSN, allocated + 1);
    this.saveWorkSnStore();
    return allocated;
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
          } else if (fileType === 'WELDEVLOG' || fileType === 'OPREVLOG') {
            try {
              const content = fs.readFileSync(fullPath, 'utf-8');
              const lines = content.split(/\r?\n/).filter(line => line.trim().length > 0);
              if (lines[1]?.startsWith('Year(log timing),Month(log timing)')) {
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
      cmdCurrent, 0, cmdVoltage, this.computeWeldSpeedMMin(bead.travelSpeed),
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

  private mapOpLogEvent(eventCode: string): OpLogEvent {
    switch (eventCode) {
      case 'EVT_AUTO_START':
      case 'First time program start':
        return 'First time program start';
      case 'Called program start':
        return 'Called program start';
      case 'Called program normal termination':
        return 'Called program normal termination';
      case 'EVT_AUTO_COMPLETE':
      case 'Program normal termination':
        return 'Program normal termination';
      case 'EVT_AUTO_STOP':
      case 'EVT_ALARM_FAULT':
      case 'Program forced termination':
        return 'Program forced termination';
      default:
        return 'First time program start';
    }
  }

  private formatWaveformTimestamp(d: Date): string {
    const pad2 = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()},${pad2(d.getMonth() + 1)},${pad2(d.getDate())},${pad2(d.getHours())},${pad2(d.getMinutes())},${pad2(d.getSeconds())}`;
  }

  /**
   * Appends an event to the daily OPREVLOG for the specified controller.
   * File format: YYYYMMDDOPREVLOG00.csv (98-column Panasonic OEM format)
   */
  public async writeOprevlog(
    controllerSN: string,
    cellId: string,
    eventCode: OpLogEvent | string,
    eventDescription: string = '',
    details: string = '',
    operatorIdOrOptions: string | OprevlogOptions = 'robot'
  ): Promise<string> {
    const now = new Date();
    const dateStr = this.formatDateForFileName(now);
    const fileName = `${dateStr}OPREVLOG00.csv`;
    const controllerDir = path.join(this.outputBaseDir, controllerSN);
    this.ensureDirectory(controllerDir);

    const filePath = path.join(controllerDir, fileName);
    let isNew = !fs.existsSync(filePath);

    // If an older 5-column OPREVLOG exists on disk, archive it and start fresh with the 98-column header.
    if (!isNew) {
      try {
        const existingContent = await fs.promises.readFile(filePath, 'utf-8');
        const lines = existingContent.split(/\r?\n/);
        if (
          !lines[0]?.startsWith('Panasonic Operation Event Log') ||
          !lines[1]?.startsWith('Year(log timing),Month(log timing)')
        ) {
          const legacyName = fileName.replace('.csv', `.legacy-${Date.now()}.csv`);
          await fs.promises.rename(filePath, path.join(controllerDir, legacyName));
          isNew = true;
        }
      } catch {
        isNew = true;
      }
    }

    const opts: OprevlogOptions = typeof operatorIdOrOptions === 'object' ? operatorIdOrOptions : {};
    const logEvent = this.mapOpLogEvent(eventCode);
    const workSNVal = String(opts.workSN ?? this.getCurrentWorkSN(controllerSN));
    const sanitize = (v?: string) => (v ?? '').replace(/[\r\n,]+/g, ' ').trim();
    const errorField = sanitize(opts.error);
    const program = sanitize(opts.program) || 'MASTER';
    const runningOnPosition = sanitize(opts.runningOnPosition) || 'Begin';
    const runningOnComment = sanitize(opts.runningOnComment);
    const logPosition = sanitize(opts.logPosition) || 'End';
    const logPositionComment = sanitize(opts.logPositionComment);

    const avgLoad = ['31', '61', '66', '33', '29', '30', '16', '16', ...new Array(19).fill('')].join(',');
    const peakLoad = ['100', '123', '190', '84', '54', '50', '46', '46', ...new Array(19).fill('')].join(',');
    const collisionTorque = ['27.2', '28.0', '28.0', '35.2', '50.4', '3.2'].join(',');
    const timers = [
      (opts.powerOnTime ?? 0).toFixed(1),
      (opts.runningTime ?? 0).toFixed(1),
      (opts.arcOnTime ?? 0).toFixed(1),
      '0.0', '0.0', '0.0', '0.0', '0.0', '0.0', '0.0', '0.0'
    ].join(',');

    const opTs = [
      now.getFullYear(),
      now.getMonth() + 1,
      now.getDate(),
      now.getHours(),
      now.getMinutes(),
      now.getSeconds()
    ].join(',');

    void eventDescription;
    void details;

    const row = [
      opTs,               // 0-5
      workSNVal,          // 6
      logEvent,           // 7
      errorField,         // 8 Error
      '',                 // 9 Error subcode
      program,            // 10 Program
      '',                 // 11 Program comment
      runningOnPosition,  // 12
      runningOnComment,   // 13
      logPosition,        // 14
      logPositionComment, // 15
      avgLoad,            // 16-42
      peakLoad,           // 43-69
      collisionTorque,    // 70-75
      timers,             // 76-86
      '1615',             // 87 GI0003
      '1725',             // 88 GI0004
      ',,,,,,,',          // 89-96 (8 empty None fields)
      'robot'             // 97 User ID
    ].join(',') + '\r\n';

    const titleLine = `Panasonic Operation Event Log,2,Controller S/N,${controllerSN}\r\n`;
    const headerLine = OPREVLOG_HEADER + '\r\n';

    if (isNew) {
      await fs.promises.writeFile(filePath, titleLine + headerLine + row, 'utf-8');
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
      workSN: workSNVal,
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
   * Sampling: 100 ms physical intervals, 13-column rows
   */
  public async writeWaveform(
    controllerSN: string,
    cellId: string,
    robotModel: string,
    workSN: string,
    programNo: string,
    subProgramNo: string,
    bead: WeldBead,
    startTime?: Date,
    endTime?: Date
  ): Promise<string> {
    void robotModel;
    const logStart = startTime ?? new Date();
    const logEnd = endTime ?? new Date(logStart.getTime() + Math.round((bead.durationSeconds || 1) * 1000));
    const tsStr = this.formatTimestamp(logStart);
    // 10-digit WorkSN: strip non-digits, then padStart(10, '0')
    const digitsOnly = workSN.replace(/\D/g, '');
    const numericWorkSN = digitsOnly ? String(parseInt(digitsOnly, 10)) : String(this.getCurrentWorkSN(controllerSN));
    const paddedWorkSN = (digitsOnly || numericWorkSN).padStart(10, '0').slice(-10);
    let fileName = `W${paddedWorkSN}00000${tsStr}.csv`;
    const controllerDir = path.join(this.outputBaseDir, controllerSN);
    this.ensureDirectory(controllerDir);

    let filePath = path.join(controllerDir, fileName);
    if (fs.existsSync(filePath)) {
      const ms = String(logStart.getMilliseconds()).padStart(3, '0');
      fileName = `W${paddedWorkSN}00000${tsStr}_${ms}.csv`;
      filePath = path.join(controllerDir, fileName);
      let counter = 1;
      while (fs.existsSync(filePath)) {
        fileName = `W${paddedWorkSN}00000${tsStr}_${ms}_${counter}.csv`;
        filePath = path.join(controllerDir, fileName);
        counter++;
      }
    }

    // EXACT 8-line Panasonic controller header matching reference waveform.ts:
    const headerLines = [
      `Panasonic Weld Waveform,2,Controller S/N,${controllerSN}`,
      `Log start,${this.formatWaveformTimestamp(logStart)},Log end,${this.formatWaveformTimestamp(logEnd)}`,
      'Sampling [ms],100',
      'None,,None,,None,,None,,None,',
      WAVEFORM_ARC_MONITOR_LINE,
      `Work S/N,${numericWorkSN},Weld line ID,${bead.beadNumber},User ID,robot,Cooperative mode,N/A`,
      WAVEFORM_WELDCHAR_LINE,
      WAVEFORM_SAMPLE_HEADER
    ];

    // Generate 100 ms time-series points from logStart to logEnd (13-column rows)
    const rows: string[] = [];
    const elapsedMs = Math.max(100, logEnd.getTime() - logStart.getTime());
    const totalSamples = Math.max(1, Math.round(elapsedMs / 100));

    const cmdCurrent = Math.round(bead.targetCurrent || 140);
    const cmdVoltage = Number((bead.targetVoltage || 18.0).toFixed(1));
    const weldSpeed = this.computeWeldSpeedMMin(bead.travelSpeed);
    const baseCurrent = bead.actualCurrent ?? bead.targetCurrent;
    const baseVoltage = bead.actualVoltage ?? bead.targetVoltage;
    const baseWire = bead.wireFeedRate;
    const progLabel = subProgramNo || programNo || 'SUB_1';
    const posLabel = `P${String((bead.beadNumber || 1) * 2 + 3).padStart(3, '0')}`;

    for (let i = 0; i < totalSamples; i++) {
      const noiseI = (Math.sin(i * 0.5) * 2.2) + ((Math.random() - 0.5) * 1.5);
      const noiseV = (Math.cos(i * 0.5) * 0.4) + ((Math.random() - 0.5) * 0.3);
      const curOut = Math.round(Math.max(0, baseCurrent + noiseI));
      const voltOut = Math.max(0, baseVoltage + noiseV).toFixed(1);
      const shortCount = Math.floor(2 + Math.random() * 4);
      const instantArcLack = '0.0';
      const motorCurrent = (0.30 + (Math.random() * 0.04)).toFixed(2);
      const wire = Math.max(0, baseWire + (Math.random() - 0.5) * 0.2).toFixed(2);
      const pulseFreq = 0;

      rows.push([
        progLabel,
        posLabel,
        '',
        cmdCurrent,
        cmdVoltage.toFixed(1),
        weldSpeed,
        curOut,
        voltOut,
        shortCount,
        instantArcLack,
        motorCurrent,
        wire,
        pulseFreq
      ].join(','));
    }

    const fileContent = [...headerLines, ...rows].join('\r\n') + '\r\n';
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
      createdAt: logStart.toISOString(),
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

  /**
   * Saves or appends a designer-generated OPREVLOG or Waveform CSV file into
   * <outputBaseDir>/<controllerSN>/<fileName>, enforcing strict path containment
   * and registering metadata so CSV Outputs and Traceability list it.
   */
  public async saveRawCsvFile(
    controllerSN: string,
    fileName: string,
    content: string,
    cellId: string = 'CELL-01'
  ): Promise<string> {
    const controllerDir = path.join(this.outputBaseDir, controllerSN);
    const relDir = path.relative(this.outputBaseDir, controllerDir);
    if (relDir.startsWith('..') || path.isAbsolute(relDir) || relDir === '') {
      throw new PathTraversalError(`Invalid controllerSN: path traversal detected for '${controllerSN}'`);
    }

    const isOprevlog = /^\d{8}OPREVLOG00\.csv$/.test(fileName);
    const isWaveform = /^W\d{10}00000\d{14}\.csv$/.test(fileName);
    if (!isOprevlog && !isWaveform) {
      throw new PathTraversalError(`Invalid fileName '${fileName}'`);
    }

    this.ensureDirectory(controllerDir);
    const filePath = path.join(controllerDir, fileName);
    const relFile = path.relative(controllerDir, filePath);
    if (relFile !== fileName || relFile.includes('..') || path.isAbsolute(relFile)) {
      throw new PathTraversalError(`Invalid fileName: path traversal detected for '${fileName}'`);
    }

    const now = new Date();
    const lines = content.split(/\r?\n/).filter(l => l.trim().length > 0);

    if (isOprevlog) {
      let isNew = !fs.existsSync(filePath);
      if (!isNew) {
        try {
          const existingContent = await fs.promises.readFile(filePath, 'utf-8');
          const existingLines = existingContent.split(/\r?\n/);
          if (
            !existingLines[0]?.startsWith('Panasonic Operation Event Log') ||
            !existingLines[1]?.startsWith('Year(log timing),Month(log timing)')
          ) {
            const legacyName = fileName.replace('.csv', `.legacy-${Date.now()}.csv`);
            await fs.promises.rename(filePath, path.join(controllerDir, legacyName));
            isNew = true;
          }
        } catch {
          isNew = true;
        }
      }

      // Extract event rows only (strip title + 98-column header if present)
      let eventRows = lines;
      if (lines[0]?.startsWith('Panasonic Operation Event Log') && lines[1]?.startsWith('Year(log timing),Month(log timing)')) {
        eventRows = lines.slice(2);
      } else if (lines[0]?.startsWith('Year(log timing),Month(log timing)')) {
        eventRows = lines.slice(1);
      }

      const bodyText = eventRows.length > 0 ? eventRows.join('\r\n') + '\r\n' : '';
      if (isNew) {
        const titleLine = `Panasonic Operation Event Log,2,Controller S/N,${controllerSN}\r\n`;
        const headerLine = OPREVLOG_HEADER + '\r\n';
        await fs.promises.writeFile(filePath, titleLine + headerLine + bodyText, 'utf-8');
      } else if (bodyText.length > 0) {
        await fs.promises.appendFile(filePath, bodyText, 'utf-8');
      }

      const workSNSet = new Set<string>();
      for (const r of eventRows) {
        const col6 = r.split(',')[6]?.trim();
        if (col6) workSNSet.add(col6);
      }
      const workSNs = Array.from(workSNSet);
      const stats = await fs.promises.stat(filePath);
      this.recordFileMetadata({
        id: `${controllerSN}-${fileName}`,
        fileName,
        fileType: 'OPREVLOG',
        controllerSN,
        cellId,
        workSN: workSNs[workSNs.length - 1],
        workSNs: workSNs.length > 0 ? workSNs : undefined,
        createdAt: now.toISOString(),
        path: filePath,
        sizeBytes: stats.size
      });
      return filePath;
    }

    // WAVEFORM
    const normalized = lines.join('\r\n') + '\r\n';
    await fs.promises.writeFile(filePath, normalized, 'utf-8');

    const wfMatch = fileName.match(/^W(\d{10})00000\d{14}\.csv$/);
    const workSN = wfMatch ? wfMatch[1] : undefined;
    let beadNumber: number | undefined;
    for (const l of lines.slice(0, 8)) {
      const m = l.match(/Weld line ID,(\d+)/);
      if (m) {
        beadNumber = parseInt(m[1], 10);
        break;
      }
    }

    const stats = await fs.promises.stat(filePath);
    this.recordFileMetadata({
      id: `${controllerSN}-${fileName}`,
      fileName,
      fileType: 'WAVEFORM',
      controllerSN,
      cellId,
      workSN,
      beadNumber,
      createdAt: now.toISOString(),
      path: filePath,
      sizeBytes: stats.size,
      previewRows: lines.slice(8, 18)
    });
    return filePath;
  }
}
