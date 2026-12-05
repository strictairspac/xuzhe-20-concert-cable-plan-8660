import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import SectionHead from '../components/SectionHead'
import ShiftReconciliation from '../components/ShiftReconciliation'
import { useWorkspace } from '../store'
import { rowTime } from '../core/workspace'

export default function ShiftCheck() {
  const { runs, handoffs } = useWorkspace()
  const signedRuns = useMemo(
    () => runs.filter(run => handoffs.some(handoff => handoff.runId === run.id)),
    [runs, handoffs],
  )
  const [selectedId, setSelectedId] = useState('')

  useEffect(() => {
    if (!signedRuns.some(run => run.id === selectedId)) {
      setSelectedId(signedRuns[0]?.id ?? '')
    }
  }, [signedRuns, selectedId])

  const run = signedRuns.find(item => item.id === selectedId) ?? signedRuns[0]
  const handoff = run ? handoffs.find(item => item.runId === run.id) : undefined

  return <main>
    <SectionHead title="各班铺线核米" hint="收工后按已签交接核对各班铺线米数：统一线头起算、重叠去重挂起、复核分段裁定。" />
    {run && handoff ? <>
      <section className="panel shift-handoff-picker">
        <label className="field"><span>选择已签交接</span>
          <select value={run.id} onChange={event => setSelectedId(event.target.value)}>
            {signedRuns.map(item => {
              const signed = handoffs.find(value => value.runId === item.id)
              return <option key={item.id} value={item.id}>{item.scenario} · {rowTime(signed?.at ?? item.at)} · {item.id.slice(0, 8)}</option>
            })}
          </select>
        </label>
      </section>
      <ShiftReconciliation key={run.id} run={run} handoff={handoff} />
    </> : <section className="empty shift-empty-page">
      <h2>还没有已签交接</h2>
      <p>请先在“路径分配”运行演算，并切换复核员在“布线交接”填写说明、签发交接。签发后才能按交接线路长度核各班报工米数。</p>
      <div className="actions action-row">
        <Link className="app-link" to="/workbench">前往路径分配</Link>
        <Link className="app-link" to="/handoff">前往布线交接</Link>
      </div>
    </section>}
  </main>
}
