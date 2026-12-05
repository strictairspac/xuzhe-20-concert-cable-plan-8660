import type { HandoverLine, LedgerSegment } from '../domain/shiftReconciliation'
import { formatMeters } from '../domain/shiftReconciliation'
import { shiftColor } from './shiftUi'

export default function ShiftLineRail({ line, segments }: { line: HandoverLine; segments: LedgerSegment[] }) {
  const length = Math.max(line.length, 0.01)
  return <div className="shift-rail-wrap">
    <div className="shift-rail-caption">
      <span>同一线头（0 m）</span>
      <strong>{line.lineName} · 交接长度 {formatMeters(line.length)} m</strong>
      <span>线路终点（{formatMeters(line.length)} m）</span>
    </div>
    <div className="shift-rail" aria-label={`${line.lineName}铺线区段示意图，总长度${line.length}米`}>
      <div className="shift-rail-base" />
      {segments.map(segment => {
        const left = (segment.start / length) * 100
        const width = Math.max((segment.length / length) * 100, 0.4)
        const color = segment.status === 'disputed' ? 'repeating-linear-gradient(45deg, var(--warn) 0 5px, color-mix(in srgb, var(--warn) 35%, var(--panel)) 5px 10px)' : shiftColor(segment.ownerShift ?? '#666')
        return <div key={segment.id}
          className={'shift-rail-segment' + (segment.status === 'disputed' ? ' disputed' : '')}
          style={{ left: `${left}%`, width: `${width}%`, background: color }}
          title={`${formatMeters(segment.start)}–${formatMeters(segment.end)} m：${segment.status === 'disputed' ? '重叠挂起，暂留 ' + (segment.ownerShift ?? '无') : segment.ownerShift}`}
        />
      })}
      <span className="shift-rail-tick" style={{ left: '0%' }} />
      <span className="shift-rail-tick" style={{ left: '100%' }} />
    </div>
    <div className="shift-rail-scale"><span>0</span><span>{formatMeters(line.length / 2)} m</span><span>{formatMeters(line.length)} m</span></div>
  </div>
}
