import type { Snapshot } from '../core/types'

export const SHIFT_OPTIONS = ['甲班', '乙班', '丙班', '丁班'] as const
export const RECONCILIATION_VERSION = 1

export type HandoverLine = {
  lineId: string
  lineName: string
  from?: string
  to?: string
  length: number
}

export type ShiftReportInput = {
  id?: string
  handoffId: string
  lineId: string
  shift: string
  start: number | string
  end: number | string
  submittedAt?: string
  reporter?: string
  note?: string
}

export type ShiftReport = {
  id: string
  handoffId: string
  lineId: string
  shift: string
  requestedStart: number
  requestedEnd: number
  start: number
  end: number
  length: number
  returnedMeters: number
  sequence: number
  submittedAt: string
  reporter: string
  note: string
}

export type SegmentStatus = 'confirmed' | 'disputed'
export type SegmentOrigin = 'auto' | 'ruling'

export type LedgerSegment = {
  id: string
  handoffId: string
  lineId: string
  start: number
  end: number
  length: number
  status: SegmentStatus
  /** Current attribution. A disputed late segment keeps the previously recognized shift. */
  ownerShift: string | null
  origin: SegmentOrigin
  reportIds: string[]
  shifts: string[]
  rulingId?: string
  revision: number
  createdAt: string
  updatedAt: string
}

export type RulingOutcome = 'applied' | 'conflict'

export type ShiftRuling = {
  id: string
  handoffId: string
  segmentId: string
  lineId: string
  start: number
  end: number
  at: string
  reviewer: string
  targetShift: string
  baseRevision: number | null
  outcome: RulingOutcome
  beforeOwner: string | null
  afterOwner: string | null
  note: string
}

export type ReconciliationBook = {
  version: number
  sequence: number
  revision: number
  reports: ShiftReport[]
  segments: LedgerSegment[]
  rulings: ShiftRuling[]
}

export type RulingInput = {
  segmentId: string
  chooseShift: string
  reviewer?: string
  note?: string
  baseRevision?: number | null
}

export const METER_EPSILON = 1e-7

export function roundMeters(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100
}

export function formatMeters(value: number): string {
  return new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2 }).format(roundMeters(value))
}

function makeId(prefix: string): string {
  const uuid = globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
  return `${prefix}_${uuid}`
}

export function createReconciliationBook(): ReconciliationBook {
  return { version: RECONCILIATION_VERSION, sequence: 0, revision: 0, reports: [], segments: [], rulings: [] }
}

export function normalizeReconciliationBook(book: ReconciliationBook | undefined | null): ReconciliationBook {
  if (!book || typeof book !== 'object') return createReconciliationBook()
  return {
    version: RECONCILIATION_VERSION,
    sequence: Number(book.sequence) || 0,
    revision: Number(book.revision) || 0,
    reports: Array.isArray(book.reports) ? book.reports : [],
    segments: Array.isArray(book.segments) ? book.segments : [],
    rulings: Array.isArray(book.rulings) ? book.rulings : [],
  }
}

export function segmentId(handoffId: string, lineId: string, start: number, end: number): string {
  return `${handoffId}::${lineId}::${roundMeters(start).toFixed(2)}-${roundMeters(end).toFixed(2)}`
}

/** Signed snapshots created before structured routes existed can still expose the parsed result value. */
export function getHandoverLines(run: Snapshot): HandoverLine[] {
  const routes = run.result.routes
  if (routes && routes.length > 0) {
    return routes.map(route => ({
      lineId: route.lineId,
      lineName: route.lineName,
      from: route.from,
      to: route.to,
      length: roundMeters(route.meters),
    }))
  }
  return run.result.findings
    .filter(finding => finding.tone === 'good')
    .flatMap(finding => {
      const match = finding.value.match(/(\d+(?:\.\d+)?)/)
      const length = match ? Number(match[1]) : 0
      return length > 0 ? [{ lineId: finding.id, lineName: finding.title, length: roundMeters(length) }] : []
    })
}

function sameHandoffLine(
  item: { handoffId: string; lineId: string },
  handoffId: string,
  lineId: string,
): boolean {
  return item.handoffId === handoffId && item.lineId === lineId
}

function coversCell(report: ShiftReport, start: number, end: number): boolean {
  return report.start <= start + METER_EPSILON && report.end >= end - METER_EPSILON
}

function segmentIntersectsReport(segment: LedgerSegment, report: ShiftReport): boolean {
  return segment.start < report.end - METER_EPSILON && segment.end > report.start + METER_EPSILON
}

function rebuildLineSegments(
  oldSegments: LedgerSegment[],
  allReports: ShiftReport[],
  changedReport: ShiftReport,
  now: string,
): LedgerSegment[] {
  const { handoffId, lineId } = changedReport
  const belongsToLine = (segment: LedgerSegment) => sameHandoffLine(segment, handoffId, lineId)
  const otherSegments = oldSegments.filter(segment => !belongsToLine(segment))
  const oldLineSegments = oldSegments.filter(belongsToLine)
  const untouchedLineSegments = oldLineSegments.filter(segment => !segmentIntersectsReport(segment, changedReport))
  const affectedOldSegments = oldLineSegments.filter(segment => segmentIntersectsReport(segment, changedReport))
  const lineReports = allReports.filter(report => sameHandoffLine(report, handoffId, lineId))

  const boundarySet = new Set<number>([changedReport.start, changedReport.end])
  for (const segment of affectedOldSegments) {
    boundarySet.add(roundMeters(segment.start))
    boundarySet.add(roundMeters(segment.end))
  }
  const boundaries = [...boundarySet].sort((a, b) => a - b)
  const rebuilt: LedgerSegment[] = []

  for (let index = 0; index < boundaries.length - 1; index += 1) {
    const start = roundMeters(boundaries[index])
    const end = roundMeters(boundaries[index + 1])
    if (end - start <= METER_EPSILON) continue

    const coveringReports = lineReports.filter(report => coversCell(report, start, end))
    const shifts = [...new Set(coveringReports.map(report => report.shift))]
    const inherited = oldLineSegments.find(segment =>
      segment.start <= start + METER_EPSILON && segment.end >= end - METER_EPSILON,
    )
    const isChangedReportCell =
      changedReport.start <= start + METER_EPSILON && changedReport.end >= end - METER_EPSILON

    let status: SegmentStatus = inherited?.status ?? 'confirmed'
    let ownerShift: string | null = inherited?.ownerShift ?? null
    let origin: SegmentOrigin = inherited?.origin ?? 'auto'
    let rulingId = inherited?.rulingId
    let revision = inherited?.revision ?? 0
    let createdAt = inherited?.createdAt ?? now
    let updatedAt = inherited?.updatedAt ?? now

    if (shifts.length > 1) {
      if (inherited?.status === 'disputed') {
        // A supplementary report changes the claims on this still-pending cell.
        status = 'disputed'
        ownerShift = inherited.ownerShift ?? shifts[0]
        if (isChangedReportCell) {
          revision += 1
          updatedAt = now
        }
      } else {
        // A later report reaches an already recognized cell: keep the old attribution while opening review.
        status = 'disputed'
        ownerShift = inherited?.ownerShift ?? shifts[0]
        origin = inherited?.origin ?? 'auto'
        rulingId = inherited?.rulingId
        revision = (inherited?.revision ?? 0) + 1
        createdAt = inherited?.createdAt ?? now
        updatedAt = now
      }
    } else {
      const onlyShift = shifts[0] ?? null
      if (!inherited) {
        status = 'confirmed'
        ownerShift = onlyShift
        origin = 'auto'
        rulingId = undefined
        revision = 0
        createdAt = now
        updatedAt = now
      } else if (inherited.status === 'disputed' && onlyShift && inherited.ownerShift === onlyShift) {
        status = 'confirmed'
        ownerShift = onlyShift
        origin = inherited.origin
        rulingId = inherited.rulingId
        updatedAt = now
      } else {
        status = 'confirmed'
        ownerShift = onlyShift ?? inherited.ownerShift
        if (inherited.status !== 'confirmed' || inherited.ownerShift !== ownerShift) {
          updatedAt = now
        }
      }
    }

    rebuilt.push({
      id: segmentId(handoffId, lineId, start, end),
      handoffId,
      lineId,
      start,
      end,
      length: roundMeters(end - start),
      status,
      ownerShift,
      origin,
      reportIds: coveringReports.map(report => report.id),
      shifts,
      rulingId,
      revision,
      createdAt,
      updatedAt,
    })
  }

  return [...otherSegments, ...untouchedLineSegments, ...rebuilt].sort((a, b) =>
    a.handoffId.localeCompare(b.handoffId) ||
    a.lineId.localeCompare(b.lineId) ||
    a.start - b.start ||
    a.end - b.end,
  )
}

export type AddReportResult = {
  book: ReconciliationBook
  report?: ShiftReport
  error?: string
}

export function addShiftReport(
  book: ReconciliationBook,
  lines: HandoverLine[],
  input: ShiftReportInput,
  now: string = new Date().toISOString(),
): AddReportResult {
  const handoffId = input.handoffId.trim()
  const lineId = input.lineId.trim()
  const shift = input.shift.trim()
  if (!handoffId || !lineId) return { book, error: '请选择已签交接和需要报工的线路。' }
  if (!shift) return { book, error: '请填写报工班组。' }

  const line = lines.find(item => item.lineId === lineId)
  if (!line) return { book, error: '该线路不在所选已签交接的线路清单中，不能按这份交接核米。' }

  const requestedStart = roundMeters(Number(input.start))
  const requestedEnd = roundMeters(Number(input.end))
  if (!Number.isFinite(requestedStart) || !Number.isFinite(requestedEnd)) {
    return { book, error: '请填写有效的起点和终点米数。' }
  }
  if (requestedStart < 0) return { book, error: '起算点不能小于线路同一线头（0 m）。' }
  if (requestedEnd <= requestedStart) return { book, error: '终点必须大于起点。' }

  const handoffLength = roundMeters(line.length)
  if (handoffLength <= 0) return { book, error: '已签交接中该线路长度无效，无法核米。' }
  if (requestedStart >= handoffLength) {
    return {
      book,
      error: `报工起点 ${formatMeters(requestedStart)} m 已到或超过交接长度 ${formatMeters(handoffLength)} m；超出交接的区段整段退回。`,
    }
  }

  const start = requestedStart
  const end = Math.min(requestedEnd, handoffLength)
  if (end <= start) return { book, error: '报工有效区段为空，请检查起止米数。' }
  const returnedMeters = roundMeters(Math.max(0, requestedEnd - handoffLength))
  const sequence = book.sequence + 1
  const submittedAt = input.submittedAt?.trim() || now
  const report: ShiftReport = {
    id: input.id?.trim() || makeId('rep'),
    handoffId,
    lineId,
    shift,
    requestedStart,
    requestedEnd,
    start,
    end,
    length: roundMeters(end - start),
    returnedMeters,
    sequence,
    submittedAt,
    reporter: input.reporter?.trim() || '录入员',
    note: input.note?.trim() || '',
  }

  const reports = [...book.reports, report]
  const segments = rebuildLineSegments(book.segments, reports, report, now)
  return {
    book: { ...book, sequence, revision: book.revision + 1, reports, segments, rulings: book.rulings },
    report,
  }
}

export type RulingResult = { book: ReconciliationBook; error?: string; ruling?: ShiftRuling }

export function submitRuling(book: ReconciliationBook, input: RulingInput, now: string = new Date().toISOString()): RulingResult {
  const segment = book.segments.find(item => item.id === input.segmentId)
  if (!segment) {
    return { book, error: '现行区段不存在；补报可能已把它拆成更小的受影响区段，请重新选择。' }
  }
  const targetShift = input.chooseShift.trim()
  if (!targetShift || !segment.shifts.includes(targetShift)) {
    return { book, error: '裁定归属必须是该区段的报工班组之一。' }
  }

  const reviewer = input.reviewer?.trim() || '复核员'
  const note = input.note?.trim() || ''
  const baseRevision = input.baseRevision === undefined || input.baseRevision === null
    ? segment.revision
    : Number(input.baseRevision)

  if (baseRevision !== segment.revision) {
    const ruling: ShiftRuling = {
      id: makeId('rul'),
      handoffId: segment.handoffId,
      segmentId: segment.id,
      lineId: segment.lineId,
      start: segment.start,
      end: segment.end,
      at: now,
      reviewer,
      targetShift,
      baseRevision,
      outcome: 'conflict',
      beforeOwner: segment.ownerShift,
      afterOwner: segment.ownerShift,
      note,
    }
    return {
      book: { ...book, revision: book.revision + 1, rulings: [ruling, ...book.rulings] },
      ruling,
      error: `该区段已被另一复核员先行裁定，现行归属为“${segment.ownerShift ?? '待复核'}”。请查看最新归属后再操作。`,
    }
  }

  if (segment.status !== 'disputed') {
    return { book, error: '该区段已经确认，没有待裁定的两班重叠。' }
  }

  const rulingId = makeId('rul')
  const beforeOwner = segment.ownerShift
  const updatedSegment: LedgerSegment = {
    ...segment,
    status: 'confirmed',
    ownerShift: targetShift,
    origin: 'ruling',
    rulingId,
    revision: segment.revision + 1,
    updatedAt: now,
  }
  const ruling: ShiftRuling = {
    id: rulingId,
    handoffId: segment.handoffId,
    segmentId: segment.id,
    lineId: segment.lineId,
    start: segment.start,
    end: segment.end,
    at: now,
    reviewer,
    targetShift,
    baseRevision,
    outcome: 'applied',
    beforeOwner,
    afterOwner: targetShift,
    note,
  }
  return {
    book: {
      ...book,
      revision: book.revision + 1,
      segments: book.segments.map(item => (item.id === segment.id ? updatedSegment : item)),
      rulings: [ruling, ...book.rulings],
    },
    ruling,
  }
}

export function getHandoffReports(book: ReconciliationBook, handoffId: string): ShiftReport[] {
  return book.reports
    .filter(report => report.handoffId === handoffId)
    .sort((a, b) => a.sequence - b.sequence)
}

export function getHandoffSegments(book: ReconciliationBook, handoffId: string): LedgerSegment[] {
  return book.segments
    .filter(segment => segment.handoffId === handoffId)
    .sort((a, b) => a.lineId.localeCompare(b.lineId) || a.start - b.start)
}

export function getLineSegments(book: ReconciliationBook, handoffId: string, lineId: string): LedgerSegment[] {
  return getHandoffSegments(book, handoffId).filter(segment => segment.lineId === lineId)
}

export function getSegmentClaims(segment: LedgerSegment, reports: ShiftReport[]): ShiftReport[] {
  return reports
    .filter(report => sameHandoffLine(report, segment.handoffId, segment.lineId) && coversCell(report, segment.start, segment.end))
    .sort((a, b) => a.sequence - b.sequence)
}

export type ShiftMeterSummary = {
  shift: string
  confirmedMeters: number
  disputedMeters: number
  reportCount: number
  returnedMeters: number
}

export type HandoffReconciliationSummary = {
  reportCount: number
  segmentCount: number
  confirmedMeters: number
  disputedMeters: number
  pendingSegments: number
  returnedMeters: number
  byShift: ShiftMeterSummary[]
}

export function summarizeHandoff(book: ReconciliationBook, handoffId: string): HandoffReconciliationSummary {
  const reports = getHandoffReports(book, handoffId)
  const segments = getHandoffSegments(book, handoffId)
  const rows = new Map<string, ShiftMeterSummary>()
  const ensure = (shift: string): ShiftMeterSummary => {
    let row = rows.get(shift)
    if (!row) {
      row = { shift, confirmedMeters: 0, disputedMeters: 0, reportCount: 0, returnedMeters: 0 }
      rows.set(shift, row)
    }
    return row
  }

  let confirmedMeters = 0
  let disputedMeters = 0
  let pendingSegments = 0
  let returnedMeters = 0
  for (const report of reports) {
    const row = ensure(report.shift)
    row.reportCount += 1
    row.returnedMeters = roundMeters(row.returnedMeters + report.returnedMeters)
    returnedMeters = roundMeters(returnedMeters + report.returnedMeters)
  }

  for (const segment of segments) {
    const meters = roundMeters(segment.length)
    if (segment.status === 'confirmed' && segment.ownerShift) {
      confirmedMeters = roundMeters(confirmedMeters + meters)
      const row = ensure(segment.ownerShift)
      row.confirmedMeters = roundMeters(row.confirmedMeters + meters)
    } else if (segment.status === 'disputed') {
      disputedMeters = roundMeters(disputedMeters + meters)
      pendingSegments += 1
      for (const shift of segment.shifts) {
        const row = ensure(shift)
        row.disputedMeters = roundMeters(row.disputedMeters + meters)
      }
    }
  }

  return {
    reportCount: reports.length,
    segmentCount: segments.length,
    confirmedMeters,
    disputedMeters,
    pendingSegments,
    returnedMeters,
    byShift: [...rows.values()].sort((a, b) => b.confirmedMeters - a.confirmedMeters || a.shift.localeCompare(b.shift, 'zh-CN')),
  }
}

export function buildDemoReconciliation(
  book: ReconciliationBook,
  handoffId: string,
  lines: HandoverLine[],
  now: string = new Date().toISOString(),
): AddReportResult {
  const firstLine = lines[0]
  if (!firstLine) return { book, error: '没有可用于演练的已签线路，请先运行并签发一份演算。' }
  const baseTime = new Date(now).getTime()
  const at = (minutesAgo: number) => new Date(baseTime - minutesAgo * 60_000).toISOString()
  const length = firstLine.length
  const demoInputs: Array<Omit<ShiftReportInput, 'handoffId'> & { minutesAgo: number; reporter: string }> = [
    { lineId: firstLine.lineId, shift: '甲班', start: 0, end: roundMeters(length * 0.38), minutesAgo: 180, reporter: '甲班组长', note: '从线路同一线头开始铺' },
    { lineId: firstLine.lineId, shift: '甲班', start: roundMeters(length * 0.28), end: roundMeters(length * 0.72), minutesAgo: 165, reporter: '甲班组长', note: '同班补铺，重叠段只计一次' },
    { lineId: firstLine.lineId, shift: '乙班', start: roundMeters(length * 0.66), end: roundMeters(length * 0.9), minutesAgo: 150, reporter: '乙班组长', note: '与甲班尾段交叉' },
    { lineId: firstLine.lineId, shift: '丙班', start: roundMeters(length * 0.84), end: length, minutesAgo: 135, reporter: '丙班组长', note: '铺设到线路交接终点' },
    { lineId: firstLine.lineId, shift: '丁班', start: roundMeters(length * 0.92), end: roundMeters(length + Math.max(2, length * 0.1)), minutesAgo: 120, reporter: '丁班组员', note: '多报的超出交接长度部分应退回' },
  ]

  let next = book
  for (const item of demoInputs) {
    const { minutesAgo, reporter, ...input } = item
    const timestamp = at(minutesAgo)
    const result = addShiftReport(next, lines, { ...input, handoffId, reporter, submittedAt: timestamp }, timestamp)
    if (result.error) return { book: next, error: result.error }
    next = result.book
  }

  for (const line of lines.slice(1)) {
    const half = roundMeters(line.length * 0.5)
    const first = addShiftReport(next, lines, {
      handoffId, lineId: line.lineId, shift: '甲班', start: 0, end: half,
      reporter: '甲班组长', submittedAt: at(170), note: '示例：线头半段',
    }, at(170))
    if (first.error) return { book: next, error: first.error }
    next = first.book
    const second = addShiftReport(next, lines, {
      handoffId, lineId: line.lineId, shift: '乙班', start: half, end: line.length,
      reporter: '乙班组长', submittedAt: at(160), note: '示例：终点半段',
    }, at(160))
    if (second.error) return { book: next, error: second.error }
    next = second.book
  }

  return { book: next }
}
