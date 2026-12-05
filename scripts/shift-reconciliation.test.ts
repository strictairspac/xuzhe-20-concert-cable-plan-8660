import assert from 'node:assert/strict'
import {
  addShiftReport,
  buildDemoReconciliation,
  createReconciliationBook,
  submitRuling,
  summarizeHandoff,
  getLineSegments,
} from '../src/domain/shiftReconciliation.ts'

const H = 'handoff-1'
const L1 = 'line-1'
const L2 = 'line-2'
const lines = [
  { lineId: L1, lineName: '返送监听', from: 'FOH', to: '台口', length: 12 },
  { lineId: L2, lineName: '字幕联络', from: 'FOH', to: '字幕位', length: 33 },
]

let count = 0
function test(name: string, fn: () => void) {
  fn()
  count += 1
  console.log(`ok - ${name}`)
}

test('超出交接长度的尾部退回，起点越界整段退回', () => {
  let book = createReconciliationBook()
  const result = addShiftReport(book, lines, { handoffId: H, lineId: L1, shift: '丁班', start: 8, end: 15 })
  assert.equal(result.error, undefined)
  assert.equal(result.report?.start, 8)
  assert.equal(result.report?.end, 12)
  assert.equal(result.report?.returnedMeters, 3)
  book = result.book

  const wholeOutside = addShiftReport(book, lines, { handoffId: H, lineId: L1, shift: '丁班', start: 12, end: 14 })
  assert.match(wholeOutside.error ?? '', /整段退回/)
  assert.equal(wholeOutside.book, book)
})

test('同班重叠按并集只计一次，且不影响同线路无关区段', () => {
  let book = createReconciliationBook()
  book = addShiftReport(book, lines, { handoffId: H, lineId: L1, shift: '甲班', start: 0, end: 5 }).book
  book = addShiftReport(book, lines, { handoffId: H, lineId: L1, shift: '甲班', start: 4, end: 10 }).book
  book = addShiftReport(book, lines, { handoffId: H, lineId: L1, shift: '丙班', start: 11, end: 12 }).book
  const unrelatedBeforeSupplement = book.segments.find(segment => segment.id === `${H}::${L1}::11.00-12.00`)
  assert.ok(unrelatedBeforeSupplement)

  book = addShiftReport(book, lines, { handoffId: H, lineId: L1, shift: '甲班', start: 2, end: 3 }).book
  const summary = summarizeHandoff(book, H)
  assert.equal(summary.confirmedMeters, 11)
  assert.equal(summary.disputedMeters, 0)
  const jia = summary.byShift.find(row => row.shift === '甲班')
  const bing = summary.byShift.find(row => row.shift === '丙班')
  assert.equal(jia?.confirmedMeters, 10)
  assert.equal(bing?.confirmedMeters, 1)
  const unrelatedAfter = book.segments.find(segment => segment.id === `${H}::${L1}::11.00-12.00`)
  assert.equal(unrelatedAfter, unrelatedBeforeSupplement)
})

test('两班重叠挂起，晚到碰撞先保留原归属', () => {
  let book = createReconciliationBook()
  book = addShiftReport(book, lines, { handoffId: H, lineId: L1, shift: '甲班', start: 0, end: 10 }).book
  book = addShiftReport(book, lines, { handoffId: H, lineId: L1, shift: '乙班', start: 8, end: 12 }).book

  const overlap = book.segments.find(segment => segment.id === `${H}::${L1}::8.00-10.00`)
  assert.ok(overlap)
  assert.equal(overlap.status, 'disputed')
  assert.equal(overlap.ownerShift, '甲班')
  assert.deepEqual(overlap.shifts, ['甲班', '乙班'])

  const summary = summarizeHandoff(book, H)
  assert.equal(summary.confirmedMeters, 10)
  assert.equal(summary.disputedMeters, 2)
  assert.equal(summary.pendingSegments, 1)
})

test('相反裁定并发时先确认生效，陈旧提交记录冲突并看到现行归属', () => {
  let book = createReconciliationBook()
  book = addShiftReport(book, lines, { handoffId: H, lineId: L1, shift: '甲班', start: 0, end: 10 }).book
  book = addShiftReport(book, lines, { handoffId: H, lineId: L1, shift: '乙班', start: 8, end: 12 }).book
  const overlap = book.segments.find(segment => segment.id === `${H}::${L1}::8.00-10.00`)!

  const first = submitRuling(book, {
    segmentId: overlap.id, chooseShift: '乙班', reviewer: '复核员 A', baseRevision: overlap.revision,
  })
  assert.equal(first.error, undefined)
  assert.equal(first.ruling?.outcome, 'applied')
  book = first.book
  let ruled = book.segments.find(segment => segment.id === overlap.id)!
  assert.equal(ruled.status, 'confirmed')
  assert.equal(ruled.ownerShift, '乙班')
  assert.equal(ruled.revision, overlap.revision + 1)

  const second = submitRuling(book, {
    segmentId: overlap.id, chooseShift: '甲班', reviewer: '复核员 B', baseRevision: overlap.revision,
  })
  assert.match(second.error ?? '', /先行裁定/)
  assert.equal(second.ruling?.outcome, 'conflict')
  book = second.book
  ruled = book.segments.find(segment => segment.id === overlap.id)!
  assert.equal(ruled.ownerShift, '乙班')
  assert.equal(ruled.status, 'confirmed')

  const summary = summarizeHandoff(book, H)
  assert.equal(summary.disputedMeters, 0)
  assert.equal(summary.confirmedMeters, 12)
  assert.equal(summary.byShift.find(row => row.shift === '乙班')?.confirmedMeters, 4)
  assert.equal(summary.byShift.find(row => row.shift === '甲班')?.confirmedMeters, 8)
  assert.equal(book.rulings[0].outcome, 'conflict')
  assert.equal(book.rulings[1].outcome, 'applied')
})

test('补报只改变受影响区段，其他线路和无关区段保持不动', () => {
  let book = createReconciliationBook()
  book = addShiftReport(book, lines, { handoffId: H, lineId: L2, shift: '甲班', start: 0, end: 33 }).book
  const l2Segment = book.segments.find(segment => segment.lineId === L2)!

  book = addShiftReport(book, lines, { handoffId: H, lineId: L1, shift: '甲班', start: 0, end: 10 }).book
  book = addShiftReport(book, lines, { handoffId: H, lineId: L1, shift: '乙班', start: 8, end: 12 }).book
  const beforeSupplement = getLineSegments(book, H, L1)
  const unaffected = beforeSupplement.find(segment => segment.id === `${H}::${L1}::0.00-8.00`)!
  const unaffectedRevision = unaffected.revision

  book = addShiftReport(book, lines, { handoffId: H, lineId: L1, shift: '甲班', start: 9, end: 11 }).book
  const after = getLineSegments(book, H, L1)
  assert.ok(after.some(segment => segment.status === 'disputed' && segment.start === 9 && segment.end === 10))
  assert.ok(after.some(segment => segment.status === 'disputed' && segment.start === 10 && segment.end === 11 && segment.ownerShift === '乙班'))
  const unchanged = after.find(segment => segment.id === `${H}::${L1}::0.00-8.00`)
  assert.equal(unchanged?.revision, unaffectedRevision)
  assert.equal(book.segments.find(segment => segment.id === l2Segment.id), l2Segment)
})

test('示例台账覆盖去重、重叠挂起和超界退回', () => {
  const result = buildDemoReconciliation(createReconciliationBook(), H, lines)
  assert.equal(result.error, undefined)
  const book = result.book
  const summary = summarizeHandoff(book, H)
  assert.ok(summary.reportCount >= 7)
  assert.ok(summary.pendingSegments >= 2)
  assert.ok(summary.returnedMeters > 0)
  for (const segment of book.segments) {
    if (segment.status === 'confirmed') assert.ok(segment.ownerShift)
  }
})

console.log(`\n${count} shift reconciliation checks passed`)
