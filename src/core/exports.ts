import type { Handoff, Snapshot } from './types'
import type { ReconciliationBook } from '../domain/shiftReconciliation'
import { getHandoverLines } from '../domain/shiftReconciliation'
import { meta } from './workspace'

function downloadJson(filename: string, payload: unknown) {
  const text = JSON.stringify(payload, null, 2)
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json;charset=utf-8' }))
  const anchor = Object.assign(document.createElement('a'), {
    href: url,
    download: filename,
  })
  document.body.append(anchor)
  anchor.click()
  anchor.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function exportHandoff(run: Snapshot, handoff?: Handoff) {
  downloadJson(meta.slug + '-' + run.id.slice(0, 8) + '.json', { workspace: meta.title, run, handoff: handoff ?? null })
}

export function exportShiftLedger(run: Snapshot, handoff: Handoff, book: ReconciliationBook) {
  downloadJson(
    meta.slug + '-shift-ledger-' + run.id.slice(0, 8) + '.json',
    {
      workspace: meta.title,
      type: 'shift-meter-reconciliation',
      exportedAt: new Date().toISOString(),
      handoff,
      handoverLines: getHandoverLines(run),
      reconciliation: book,
    },
  )
}
