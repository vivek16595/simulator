/**
 * Browser-side Panasonic CSV helpers matching backend/src/services/csv-writer.ts
 * (which follows robotsimulator-main/backend/src/csv/*).
 *
 * Header strings are copied verbatim from backend/src/services/csv-writer.ts
 * so frontend and backend outputs cannot diverge.
 */

export type OpLogEvent =
  | 'First time program start'
  | 'Called program start'
  | 'Called program normal termination'
  | 'Program normal termination'
  | 'Program forced termination';

export interface OprevlogRowOptions {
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
  timestamp?: Date;
}

export interface WaveformBeadInput {
  beadNumber: number;
  subProgramName?: string;
  programName?: string;
  targetCurrent: number;
  targetVoltage: number;
  actualCurrent?: number;
  actualVoltage?: number;
  travelSpeed?: number;
  wireFeedRate: number;
  durationSeconds?: number;
}

export const OPREVLOG_HEADER =
  'Year(log timing),Month(log timing),Day(log timing),Hour(log timing),Minute(log timing),Second(log timing),Work S/N,Log event,Error,Error subcode,Program,Program comment,Recent running output ON position,Recent running output ON position comment,Log position,Log position comment,RT average load factor [%],UA average load factor [%],FA average load factor [%],RW average load factor [%],BW average load factor [%],TW average load factor [%],G1 average load factor [%],G2 average load factor [%],G3 average load factor [%],G4 average load factor [%],G5 average load factor [%],G6 average load factor [%],G7 average load factor [%],G8 average load factor [%],G9 average load factor [%],G10 average load factor [%],G11 average load factor [%],G12 average load factor [%],G13 average load factor [%],G14 average load factor [%],G15 average load factor [%],G16 average load factor [%],G17 average load factor [%],G18 average load factor [%],G19 average load factor [%],G20 average load factor [%],G21 average load factor [%],RT peak load factor [%],UA peak load factor [%],FA peak load factor [%],RW peak load factor [%],BW peak load factor [%],TW peak load factor [%],G1 peak load factor [%],G2 peak load factor [%],G3 peak load factor [%],G4 peak load factor [%],G5 peak load factor [%],G6 peak load factor [%],G7 peak load factor [%],G8 peak load factor [%],G9 peak load factor [%],G10 peak load factor [%],G11 peak load factor [%],G12 peak load factor [%],G13 peak load factor [%],G14 peak load factor [%],G15 peak load factor [%],G16 peak load factor [%],G17 peak load factor [%],G18 peak load factor [%],G19 peak load factor [%],G20 peak load factor [%],G21 peak load factor [%],RT Collision torque [%],UA Collision torque [%],FA Collision torque [%],RW Collision torque [%],BW Collision torque [%],TW Collision torque [%],Power ON time [s],Running time [s],Arc ON time [s],Hold time [s],Error hold time [s],Servo OFF time [s],Idle time [s],Teaching time [s],Downtime [s],Wait time [s],Air cut time [s],GI0003,GI0004,None,None,None,None,None,None,None,None,User ID';

export const WAVEFORM_ARC_MONITOR_LINE =
  'Arc monitor number 1, ,Deviation items 1, ,Deviation limit 1, ,Monitor output 1, ,Arc monitor number 2, ,Deviation items 2, ,Deviation limit 2, ,Monitor output 2, ,Arc monitor time [s],3.0';

export const WAVEFORM_WELDCHAR_LINE =
  'Weld char. No.,1,AC/DC,DC,Tip,STD,Material,Steel,Weld method,SP-MAG2(80:20),Pulse,Invalid,Start Control,STD,Wire diameter,1.0mm,Extension,15mm,Version,000,Special weld method,None';

export const WAVEFORM_SAMPLE_HEADER =
  'Program,Position,Weld error,Command current [A],Command voltage [V],Weld speed [m/min],Current output [A],Voltage output [V],Short count,Instant arc-lack time [ms],Motor current [A],Wire speed [m/min],Pulse frequency [Hz]';

export function buildOprevlogTitleLine(controllerSN: string): string {
  return `Panasonic Operation Event Log,2,Controller S/N,${controllerSN}`;
}

export function formatDateYYYYMMDD(d: Date = new Date()): string {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}${mm}${dd}`;
}

export function formatCompactTimestamp14(d: Date = new Date()): string {
  const pad2 = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}${pad2(d.getHours())}${pad2(d.getMinutes())}${pad2(d.getSeconds())}`;
}

export function formatWaveformTimestamp(d: Date): string {
  const pad2 = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()},${pad2(d.getMonth() + 1)},${pad2(d.getDate())},${pad2(d.getHours())},${pad2(d.getMinutes())},${pad2(d.getSeconds())}`;
}

export function buildOprevlogFilename(date: Date = new Date()): string {
  return `${formatDateYYYYMMDD(date)}OPREVLOG00.csv`;
}

export function buildOprevlogRow(
  eventCode: OpLogEvent,
  opts: OprevlogRowOptions = {}
): string {
  const now = opts.timestamp ?? new Date();
  const sanitize = (v?: string) => (v ?? '').replace(/[\r\n,]+/g, ' ').trim();
  const workSNVal = String(opts.workSN ?? 2510);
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

  return [
    opTs,               // 0-5
    workSNVal,          // 6
    eventCode,          // 7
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
  ].join(',');
}

export function buildOprevlogCsv(
  controllerSN: string,
  events: Array<{ eventCode: OpLogEvent; opts?: OprevlogRowOptions }>
): string {
  const titleLine = buildOprevlogTitleLine(controllerSN);
  const rows = events.map(e => buildOprevlogRow(e.eventCode, e.opts));
  return [titleLine, OPREVLOG_HEADER, ...rows].join('\r\n') + '\r\n';
}

export function computeWeldSpeedMMin(travelSpeed?: number): string {
  const raw = travelSpeed && travelSpeed > 0 ? travelSpeed : 45;
  const mPerMin = raw >= 100 ? raw / 1000 : raw / 100;
  return mPerMin.toFixed(2);
}

export function buildWaveformFilename(workSN: string | number, startTime: Date): string {
  const digitsOnly = String(workSN).replace(/\D/g, '');
  const paddedWorkSN = (digitsOnly || '2510').padStart(10, '0').slice(-10);
  const tsStr = formatCompactTimestamp14(startTime);
  return `W${paddedWorkSN}00000${tsStr}.csv`;
}

export function buildWaveformCsv(
  controllerSN: string,
  workSN: string | number,
  bead: WaveformBeadInput,
  startTime: Date,
  endTime?: Date
): { fileName: string; content: string; rowCount: number } {
  const logStart = startTime;
  const logEnd = endTime ?? new Date(logStart.getTime() + Math.round((bead.durationSeconds || 1) * 1000));
  const digitsOnly = String(workSN).replace(/\D/g, '');
  const numericWorkSN = digitsOnly ? String(parseInt(digitsOnly, 10)) : '2510';
  const fileName = buildWaveformFilename(workSN, logStart);

  const headerLines = [
    `Panasonic Weld Waveform,2,Controller S/N,${controllerSN}`,
    `Log start,${formatWaveformTimestamp(logStart)},Log end,${formatWaveformTimestamp(logEnd)}`,
    'Sampling [ms],100',
    'None,,None,,None,,None,,None,',
    WAVEFORM_ARC_MONITOR_LINE,
    `Work S/N,${numericWorkSN},Weld line ID,${bead.beadNumber},User ID,robot,Cooperative mode,N/A`,
    WAVEFORM_WELDCHAR_LINE,
    WAVEFORM_SAMPLE_HEADER
  ];

  const rows: string[] = [];
  const elapsedMs = Math.max(100, logEnd.getTime() - logStart.getTime());
  const totalSamples = Math.max(1, Math.round(elapsedMs / 100));

  const cmdCurrent = Math.round(bead.targetCurrent || 140);
  const cmdVoltage = Number((bead.targetVoltage || 18.0).toFixed(1));
  const weldSpeed = computeWeldSpeedMMin(bead.travelSpeed);
  const baseCurrent = bead.actualCurrent ?? bead.targetCurrent;
  const baseVoltage = bead.actualVoltage ?? bead.targetVoltage;
  const baseWire = bead.wireFeedRate;
  const progLabel = bead.subProgramName || bead.programName || 'SUB_1';
  const posLabel = `P${String((bead.beadNumber || 1) * 2 + 3).padStart(3, '0')}`;

  for (let i = 0; i < totalSamples; i++) {
    const noiseI = Math.sin(i * 0.5) * 2.2 + (Math.random() - 0.5) * 1.5;
    const noiseV = Math.cos(i * 0.5) * 0.4 + (Math.random() - 0.5) * 0.3;
    const curOut = Math.round(Math.max(0, baseCurrent + noiseI));
    const voltOut = Math.max(0, baseVoltage + noiseV).toFixed(1);
    const shortCount = Math.floor(2 + Math.random() * 4);
    const instantArcLack = '0.0';
    const motorCurrent = (0.30 + Math.random() * 0.04).toFixed(2);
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

  return {
    fileName,
    content: [...headerLines, ...rows].join('\r\n') + '\r\n',
    rowCount: rows.length
  };
}
