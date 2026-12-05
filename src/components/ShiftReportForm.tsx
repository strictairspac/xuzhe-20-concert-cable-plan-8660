import { useState } from 'react'
import type { HandoverLine, ShiftReportInput } from '../domain/shiftReconciliation'
import { SHIFT_OPTIONS } from '../domain/shiftReconciliation'
import type { Role } from '../core/types'
import { Button } from '../library'

type ReportFormValues = Omit<ShiftReportInput, 'handoffId'>

type Props = {
  lines: HandoverLine[]
  lineId: string
  role: Role
  onLineChange: (lineId: string) => void
  onSubmit: (values: ReportFormValues) => Promise<boolean>
}

export default function ShiftReportForm({ lines, lineId, role, onLineChange, onSubmit }: Props) {
  const [shift, setShift] = useState<string>(SHIFT_OPTIONS[0])
  const [start, setStart] = useState('')
  const [end, setEnd] = useState('')
  const [reporter, setReporter] = useState('')
  const [note, setNote] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const editable = role === 'operator'
  const selectedLine = lines.find(line => line.lineId === lineId)

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting) return
    setSubmitting(true)
    const accepted = await onSubmit({ lineId, shift, start, end, reporter, note })
    setSubmitting(false)
    if (accepted) {
      setStart('')
      setEnd('')
      setNote('')
    }
  }

  return <form className="panel shift-form" noValidate onSubmit={handleSubmit}>
    <div className="editor-title"><h2>班组报工</h2><span className="muted">统一从线路线头 0 m 起算</span></div>
    <div className="form-grid">
      <label className="field form-wide"><span>已签线路</span>
        <select value={lineId} disabled={!editable || lines.length === 0} onChange={event => onLineChange(event.target.value)}>
          {lines.map(line => <option key={line.lineId} value={line.lineId}>
            {line.lineName}（{line.from ?? '线头'} → {line.to ?? '终点'} · 交接 {line.length} m）
          </option>)}
        </select>
      </label>
      <label className="field"><span>报工班组</span>
        <input list="shift-options" value={shift} disabled={!editable} onChange={event => setShift(event.target.value)} placeholder="选择或输入班组" />
        <datalist id="shift-options">{SHIFT_OPTIONS.map(option => <option key={option} value={option} />)}</datalist>
      </label>
      <label className="field"><span>填报人</span><input value={reporter} disabled={!editable} onChange={event => setReporter(event.target.value)} placeholder="可选" /></label>
      <label className="field"><span>起算位置 <small>距同一线头</small></span>
        <input type="number" min="0" step="0.01" inputMode="decimal" value={start} disabled={!editable} onChange={event => setStart(event.target.value)} placeholder="如 0" />
      </label>
      <label className="field"><span>终点位置 <small>距同一线头</small></span>
        <input type="number" min="0" step="0.01" inputMode="decimal" value={end} disabled={!editable} onChange={event => setEnd(event.target.value)} placeholder={selectedLine ? `交接上限 ${selectedLine.length} m` : '如 12'} />
      </label>
      <label className="field form-wide"><span>报工备注</span><textarea rows={2} value={note} disabled={!editable} onChange={event => setNote(event.target.value)} placeholder="接头、补报原因或现场说明" /></label>
    </div>
    <div className="actions action-row">
      <Button primary type="submit" disabled={!editable || submitting || lines.length === 0}>{submitting ? '提交中…' : '提交报工'}</Button>
      {!editable && <small>当前身份仅可查看核米台账，切换录入员可报工。</small>}
    </div>
    <p className="shift-rule-hint">超过交接长度的尾部会退回；同班多报重叠只计一次；不同班重叠自动挂起，等待复核裁定。</p>
  </form>
}
