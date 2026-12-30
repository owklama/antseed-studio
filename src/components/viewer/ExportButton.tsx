import { Download } from 'lucide-react'
import { useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { liveMoneyFacts, moneyFacts, useLive } from '../../live'
import { formatClock } from '../../studio/format'
import { useStudio } from '../../studio/store'
import { Button } from '../../ui/Button'
import { Dialog } from '../../ui/Dialog'
import { Fact } from '../../ui/Fact'
import { canDownload, editCountLabel } from './editList'
import { parseSpent, spentKey } from './spent'
import { EXPORT_BUTTON } from './toolbarStyles'

/**
 * The Export button and its window. The studio cannot yet join the video and
 * its edits into one file, and the window says so in its first line instead
 * of offering a button that would do nothing. What can be saved today is each
 * finished edit's own video, from the edits list.
 */
export function ExportButton() {
  const hasClip = useStudio((s) => s.clip !== null)
  const opening = useStudio((s) => s.opening !== null)
  const name = useStudio((s) => s.clip?.name ?? '')
  const duration = useStudio((s) => s.clip?.duration ?? 0)
  // Counts and a string, not the layers themselves, so an edit's progress ticking by does not re-render this.
  const edits = useStudio((s) => s.layers.length)
  const downloadable = useStudio((s) => s.layers.filter(canDownload).length)
  const live = useLive(useShallow(liveMoneyFacts))
  const spent = parseSpent(useStudio((s) => spentKey(moneyFacts(s), live)))

  const [open, setOpen] = useState(false)
  const close = () => setOpen(false)

  return (
    <>
      <button
        type="button"
        className={EXPORT_BUTTON}
        aria-haspopup="dialog"
        disabled={!hasClip || opening}
        onClick={() => setOpen(true)}
      >
        <Download size={16} aria-hidden="true" />
        Export
      </button>

      <Dialog
        open={open}
        onClose={close}
        title="Export video"
        footer={
          <Button variant="light" onClick={close}>
            Close
          </Button>
        }
      >
        <p className="rounded-ctl bg-raised px-3 py-3 text-ink">
          Export cannot join the video and its edits into one file yet. To save a finished edit, download its video
          from the edits list.
        </p>

        <dl className="mt-4 space-y-1.5">
          <Fact label="Video">
            <span title={name}>{name}</span>
          </Fact>
          <Fact label="Length">{formatClock(duration)}</Fact>
          <Fact label="Edits">{edits === 0 ? 'None' : editCountLabel(edits)}</Fact>
          <Fact label="Ready to download">{downloadable}</Fact>
          {spent ? (
            <Fact label="Spent on this video">
              {/* To the cent here; the exact amount for whoever wants it. */}
              <span title={spent.exactLabel}>{spent.label}</span>
            </Fact>
          ) : null}
        </dl>
      </Dialog>
    </>
  )
}
