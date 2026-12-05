import { useEffect, useMemo, useState } from 'react'
import { exportShiftLedger } from '../core/exports'
import { rowTime } from '../core/workspace'
import type { Handoff, Snapshot } from '../core/types'
import { useWorkspace, workspace } from '../store'
import { Button, StatusPill } from '../library'
import MetricsStrip from './MetricsStrip'
import ShiftReportForm from './ShiftReportForm'
import ShiftSegmentBoard from './ShiftSegmentBoard'
import ShiftLineRail from './ShiftLineRail'
import { shiftColor } from './shiftUi'
import {
  createReconciliationBook,
  formatMeters,
  getHandoverLines,
  getHandoffReports,
  getHandoffSegments,
  getLineSegments,
  summarizeHandoff,
  type RulingInput,
  type ShiftReportInput,
} from '../domain/shiftReconciliation'

type Feedback = { tone: 'error' | 'success'; text: string }

const REVIEWER_NAME_KEY = 'xuzhe-shift-reviewer-name'

export default function ShiftReconciliation({ run, handoff }: { run: Snapshot; handoff: Handoff }) {
  const { role, reconciliation } = useWorkspace()
  const book = reconciliation ?? createReconciliationBook()
  const handoffId = run.id
  const lines = useMemo(() => getHandoverLines(run), [run])
  const summary = useMemo(() => summarizeHandoff(book, handoffId), [book, handoffId])
  const reports = useMemo(() => getHandoffReports(book, handoffId), [book, handoffId])
  const segments = useMemo(() => getHandoffSegments(book, handoffId), [book, handoffId])
  const rulings = useMemo(
    () => book.rulings.filter(ruling => ruling.handoffId === handoffId),
    [book.rulings, handoffId],
  )

  const [lineId, setLineId] = useState(lines[0]?.lineId ?? '')
  const [feedback, setFeedback] = useState<Feedback | null>(null)
  const [demoBusy, setDemoBusy] = useState(false)
  const [reviewer, setReviewer] = useState(() => {
    try { return localStorage.getItem(REVIEWER_NAME_KEY) || '复核员' } catch { return '复核员' }
  })

  useEffect(() => {
    if (!lines.some(line => line.lineId === lineId)) setLineId(lines[0]?.lineId ?? '')
  }, [lines, lineId])

  const line = lines.find(item => item.lineId === lineId) ?? lines[0]
  const activeLineId = line?.lineId ?? ''
  const lineSegments = useMemo(
    () => (line ? getLineSegments(book, handoffId, line.lineId) : []),
    [book, handoffId, line],
  )
  const lineReports = useMemo(
    () => reports.filter(report => report.lineId === activeLineId),
    [reports, activeLineId],
  )
  const pendingCountByLine = useMemo(() => {
    const counts = new Map<string, number>()
    for (const segment of segments) {
      if (segment.status === 'disputed') counts.set(segment.lineId, (counts.get(segment.lineId) ?? 0) + 1)
    }
    return counts
  }, [segments])

  const metrics = [
    { label: '已确认米数', value: `${formatMeters(summary.confirmedMeters)} m`, detail: '每段线只计给一个班' },
    { label: '重叠挂起', value: `${formatMeters(summary.disputedMeters)} m`, detail: `${summary.pendingSegments} 个待裁区段` },
    { label: '报工记录', value: String(summary.reportCount), detail: `超交接退回 ${formatMeters(summary.returnedMeters)} m` },
    { label: '已签线路', value: String(lines.length), detail: '长度来自签发快照' },
  ]

  function changeReviewerName(value: string) {
    setReviewer(value)
    try { localStorage.setItem(REVIEWER_NAME_KEY, value) } catch { /* 隐私模式下仍可在当前页面使用 */ }
  }

  async function handleReport(values: Omit<ShiftReportInput, 'handoffId'>): Promise<boolean> {
    const message = await workspace.addShiftReport({ ...values, handoffId })
    if (message) {
      setFeedback({ tone: 'error', text: message })
      return false
    }
    setFeedback({ tone: 'success', text: '报工已入账：同班重叠只合并一次；跨班重叠已挂起，晚到碰撞段保留原归属等待复核。' })
    return true
  }

  async function handleRuling(input: RulingInput): Promise<string> {
    return workspace.ruleShiftSegment({ ...input, reviewer })
  }

  async function loadDemo() {
    setDemoBusy(true)
    setFeedback(null)
    const message = await workspace.loadDemoShiftReports(handoffId)
    setDemoBusy(false)
    setFeedback(message
      ? { tone: 'error', text: message }
      : { tone: 'success', text: '示例报工已载入：包含同班重叠、两班交叉、晚到碰撞和超交接长度退回。' })
  }

  return <section className="shift-reconciliation" aria-labelledby="shift-reconciliation-title">
    <header className="panel shift-hero-panel">
      <div className="shift-hero-copy">
        <span className="hero-kicker">按已签交接核米 · {rowTime(handoff.at)} 签发</span>
        <h2 id="shift-reconciliation-title">各班铺线米数核对</h2>
        <p>{handoff.note}</p>
        <p className="shift-flow-note">报工统一从每条线路的同一线头起算；交接长度之外的区段退回。同班重叠去重，两班重叠挂起；晚到记录先保留原归属，复核只重看受影响区段。</p>
      </div>
      <div className="shift-hero-actions">
        <label className="field reviewer-field"><span>当前复核署名</span>
          <input value={reviewer} disabled={role !== 'reviewer'} onChange={event => changeReviewerName(event.target.value)} placeholder="复核员姓名" />
        </label>
        <div className="actions">
          <Button onClick={() => void loadDemo()} disabled={role !== 'operator' || demoBusy || lines.length === 0}>
            {demoBusy ? '载入中…' : '载入示例报工'}
          </Button>
          <Button onClick={() => exportShiftLedger(run, handoff, book)} disabled={role === 'reader' || summary.reportCount === 0}>导出核米台账</Button>
        </div>
        {role === 'reader' && <p className="shift-permission">访客可查看归属、挂起和备查记录，不能录入或裁定。</p>}
      </div>
    </header>

    {feedback && <p className={`feedback shift-feedback ${feedback.tone}`} role="alert">{feedback.text}</p>}

    <MetricsStrip metrics={metrics} />

    <div className="shift-work-grid">
      <ShiftReportForm lines={lines} lineId={activeLineId} role={role} onLineChange={setLineId} onSubmit={handleReport} />
      <div className="shift-right-stack">
        <section className="panel">
          <div className="actions shift-line-toolbar">
            <h2>线路坐标与现行归属</h2>
            <label className="field shift-line-select-field"><span className="sr-only">选择线路</span>
              <select value={activeLineId} onChange={event => setLineId(event.target.value)} aria-label="选择要核对的线路">
                {lines.map(item => <option key={item.lineId} value={item.lineId}>{item.lineName} · {formatMeters(item.length)} m{pendingCountByLine.get(item.lineId) ? ` · ${pendingCountByLine.get(item.lineId)} 段待裁` : ''}</option>)}
              </select>
            </label>
          </div>
          {line
            ? <ShiftLineRail line={line} segments={lineSegments} />
            : <p>这份签发交接中没有成功分配的线路，无法生成核米坐标。</p>}
          <div className="shift-shift-summary">
            {summary.byShift.map(row => <div key={row.shift} className="shift-meter-card" style={{ borderTopColor: shiftColor(row.shift) }}>
              <div className="shift-meter-name"><span className="shift-dot" style={{ background: shiftColor(row.shift) }} />{row.shift}</div>
              <strong>{formatMeters(row.confirmedMeters)} <small>m 已确认</small></strong>
              <span className="muted">挂起涉及 {formatMeters(row.disputedMeters)} m · {row.reportCount} 条报工 · 退回 {formatMeters(row.returnedMeters)} m</span>
            </div>)}
            {summary.byShift.length === 0 && <p className="muted">还没有班组报工。</p>}
          </div>
        </section>
        <ShiftSegmentBoard segments={lineSegments} reports={reports} rulings={rulings} role={role} reviewer={reviewer} onRuling={handleRuling} />
      </div>
    </div>

    <section className="panel">
      <div className="actions"><h2>报工明细</h2><StatusPill tone="neutral">{lineReports.length} 条 · {line?.lineName ?? '未选择线路'}</StatusPill></div>
      <div className="table-scroll">
        <table className="shift-report-table">
          <thead><tr><th>提交时间</th><th>班组</th><th>线头起算区间</th><th>入账长度</th><th>超交接退回</th><th>填报与备注</th></tr></thead>
          <tbody>
            {[...lineReports].reverse().map(report => <tr key={report.id}>
              <td>{rowTime(report.submittedAt)}</td>
              <td><span className="shift-dot" style={{ background: shiftColor(report.shift) }} />{report.shift}</td>
              <td>{formatMeters(report.start)}–{formatMeters(report.end)} m
                {report.returnedMeters > 0 && <small className="shift-original-range">原报 {formatMeters(report.requestedStart)}–{formatMeters(report.requestedEnd)} m</small>}
              </td>
              <td className="shift-number">{formatMeters(report.length)} m</td>
              <td>{report.returnedMeters > 0 ? <StatusPill tone="warn">退回 {formatMeters(report.returnedMeters)} m</StatusPill> : '—'}</td>
              <td className="shift-note-cell">{report.reporter}{report.note ? ` · ${report.note}` : ''}</td>
            </tr>)}
            {lineReports.length === 0 && <tr><td colSpan={6} className="shift-table-empty">当前线路还没有报工记录。</td></tr>}
          </tbody>
        </table>
      </div>
    </section>

    <section className="panel">
      <div className="actions"><h2>复核裁定与旧认定备查</h2><StatusPill tone="neutral">{rulings.length} 条裁定痕迹</StatusPill></div>
      {rulings.length === 0
        ? <p>暂无裁定。系统会保留每次生效裁定、并发冲突和原归属，供收工复核与导出台账使用。</p>
        : <ol className="shift-audit-list">
          {rulings.map(ruling => <li key={ruling.id} className={'shift-audit-item ' + ruling.outcome}>
            <div className="shift-audit-head">
              <strong>{ruling.reviewer}</strong>
              <StatusPill tone={ruling.outcome === 'applied' ? 'good' : 'warn'}>
                {ruling.outcome === 'applied' ? '裁定生效' : '相反提交冲突 · 先确认者生效'}
              </StatusPill>
              <small>{rowTime(ruling.at)}</small>
            </div>
            <p>
              {ruling.lineId} · {formatMeters(ruling.start)}–{formatMeters(ruling.end)} m：
              {ruling.outcome === 'applied'
                ? <>归属 <strong>{ruling.beforeOwner ?? '无'}</strong> → <strong style={{ color: shiftColor(ruling.targetShift) }}>{ruling.targetShift}</strong></>
                : <>尝试裁定给 <strong style={{ color: shiftColor(ruling.targetShift) }}>{ruling.targetShift}</strong>；现行归属仍为 <strong style={{ color: shiftColor(ruling.afterOwner ?? '') }}>{ruling.afterOwner ?? '待复核'}</strong></>}
              {ruling.note ? `；说明：${ruling.note}` : ''}
            </p>
          </li>)}
        </ol>}
    </section>
  </section>
}
