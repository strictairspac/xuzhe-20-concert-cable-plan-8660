import { useState } from 'react'
import type { LedgerSegment, RulingInput, ShiftReport, ShiftRuling } from '../domain/shiftReconciliation'
import { formatMeters, getSegmentClaims } from '../domain/shiftReconciliation'
import { rowTime } from '../core/workspace'
import type { Role } from '../core/types'
import { Button, StatusPill } from '../library'
import { shiftColor } from './shiftUi'

type BoardProps = {
  segments: LedgerSegment[]
  reports: ShiftReport[]
  rulings: ShiftRuling[]
  role: Role
  reviewer: string
  onRuling: (input: RulingInput) => Promise<string>
}

function SegmentRow({ segment, reports, rulings, role, reviewer, onRuling }: Omit<BoardProps, 'segments'> & { segment: LedgerSegment }) {
  const [note, setNote] = useState('')
  const [busyShift, setBusyShift] = useState<string | null>(null)
  const [message, setMessage] = useState('')
  const claims = getSegmentClaims(segment, reports)
  const appliedRuling = rulings.find(ruling => ruling.id === segment.rulingId)
  const disputed = segment.status === 'disputed'

  async function choose(shift: string) {
    if (busyShift) return
    setBusyShift(shift)
    setMessage('')
    const error = await onRuling({ segmentId: segment.id, chooseShift: shift, reviewer, note, baseRevision: segment.revision })
    setBusyShift(null)
    if (error) setMessage(error)
    else setNote('')
  }

  return <article className={'shift-segment-card' + (disputed ? ' is-disputed' : '')}>
    <div className="shift-segment-head">
      <div>
        <h3>{formatMeters(segment.start)}–{formatMeters(segment.end)} m <small>（{formatMeters(segment.length)} m）</small></h3>
        <p className="shift-segment-coords">线段编号 {segment.id}</p>
      </div>
      {disputed
        ? <StatusPill tone="warn">两班重叠 · 挂起</StatusPill>
        : <StatusPill tone="good">已确认 · {segment.ownerShift}</StatusPill>}
    </div>

    <div className="shift-claim-list">
      {claims.map(claim => <span key={claim.id} className="shift-claim-chip" style={{ borderColor: shiftColor(claim.shift), color: shiftColor(claim.shift) }}
        title={claim.note || `${claim.reporter} 提交于 ${rowTime(claim.submittedAt)}`}>
        <strong>{claim.shift}</strong>
        <span>报工 #{claim.sequence} · {formatMeters(claim.length)} m</span>
      </span>)}
    </div>

    {disputed && <p className="shift-preserve">晚到记录碰到已认区段时，现行归属暂保留为 <strong style={{ color: shiftColor(segment.ownerShift ?? '') }}>{segment.ownerShift ?? '无'}</strong>；裁定前该重叠米数不计入任何班的确认量。</p>}

    {!disputed && segment.origin === 'ruling' && appliedRuling && <p className="shift-ruling-note">
      复核裁定留痕：{appliedRuling.reviewer} 于 {rowTime(appliedRuling.at)} 裁定给 {appliedRuling.targetShift}
      {appliedRuling.beforeOwner && appliedRuling.beforeOwner !== appliedRuling.targetShift ? `（原归属 ${appliedRuling.beforeOwner}）` : ''}
      {appliedRuling.note ? `；${appliedRuling.note}` : ''}
    </p>}
    {!disputed && segment.origin === 'auto' && <p className="shift-ruling-note">该段只有一个班组覆盖，按报工自动确认；同班多次覆盖已按并集去重。</p>}

    {disputed && role === 'reviewer' && <div className="shift-ruling-box">
      <label className="field"><span>复核说明（可选）</span>
        <input value={note} onChange={event => setNote(event.target.value)} placeholder="裁定依据、补报编号或现场核实情况" />
      </label>
      <div className="actions action-row">
        {segment.shifts.map(shift => <Button key={shift} primary={shift === segment.ownerShift}
          disabled={Boolean(busyShift)}
          onClick={() => void choose(shift)}>
          {busyShift === shift ? '裁定提交中…' : `裁定归 ${shift}`}
        </Button>)}
      </div>
    </div>}
    {disputed && role !== 'reviewer' && <p className="shift-permission">请切换到复核员后对该受影响区段作出裁定。</p>}
    {message && <p className="feedback shift-row-feedback" role="alert">{message}</p>}
  </article>
}

export default function ShiftSegmentBoard({ segments, reports, rulings, role, reviewer, onRuling }: BoardProps) {
  const [onlyPending, setOnlyPending] = useState(false)
  const visibleSegments = onlyPending ? segments.filter(segment => segment.status === 'disputed') : segments
  const pendingCount = segments.filter(segment => segment.status === 'disputed').length
  if (!segments.length) return <section className="panel shift-empty"><h2>尚无核米区段</h2><p>提交第一条报工后，系统会沿同一线头切分线路；唯一覆盖的区段立即确认，跨班重叠进入待裁定列表。</p></section>
  return <section className="panel shift-board">
    <div className="actions shift-board-toolbar">
      <h2>区段归属与复核</h2>
      <StatusPill tone="warn">{pendingCount} 段待裁定</StatusPill>
      <label className="shift-filter-check"><input type="checkbox" checked={onlyPending} onChange={event => setOnlyPending(event.target.checked)} />只看受影响待裁段</label>
    </div>
    <div className="shift-segment-list">
      {visibleSegments.map(segment => <SegmentRow key={segment.id} segment={segment} reports={reports} rulings={rulings} role={role} reviewer={reviewer} onRuling={onRuling} />)}
      {visibleSegments.length === 0 && <p className="shift-empty-inline">当前线路没有待裁定区段；其他已确认归属和旧认定可在取消筛选后查看。</p>}
    </div>
  </section>
}
