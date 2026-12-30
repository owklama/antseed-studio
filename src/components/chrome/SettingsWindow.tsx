import { Settings } from 'lucide-react'
import { useEffect, useId, useState, type ReactNode } from 'react'
import { useUi } from '../../app/ui'
import { useCreate } from '../../create'
import { allowSaveFolder, chooseSaveFolder, forgetSaveFolder, startLibrary, useSaveFolder, type SaveFolderState } from '../../library'
import { useLive } from '../../live'
import { Button, IconButton } from '../../ui/Button'
import { Dialog } from '../../ui/Dialog'
import { Segmented } from '../../ui/Segmented'
import { Switch } from '../../ui/Switch'
import { useCoach } from '../timeline/coach'
import { showNoticeAgain } from './samplesNotice'
import { payFromOffered, payFromOptions } from './walletView'

/** The gear on the top bar, and the settings window it opens. Any region may open the window through `useUi`. */
export function SettingsControl() {
  const open = useUi((s) => s.settingsOpen)
  return (
    <>
      <IconButton label="Settings" shape="round" size="lg" aria-haspopup="dialog" className="size-10!" onClick={() => useUi.getState().openSettings()}>
        <Settings size={18} aria-hidden="true" />
      </IconButton>
      <Dialog open={open} onClose={() => useUi.getState().closeSettings()} title="Settings" anchor="top">
        {/* Only while it shows: what it reads (the library, the Antseed app) is looked up when it opens. */}
        {open ? <SettingsBody /> : null}
      </Dialog>
    </>
  )
}

/**
 * What can be set, a group at a time. Every row changes something the app
 * already keeps in this browser; a change takes hold at once, so the window
 * has no Save button.
 */
function SettingsBody() {
  const showAdult = useCreate((s) => s.showAdult)
  const payFrom = useLive((s) => s.payFrom)
  const appFound = useLive((s) => s.appFound)
  const appSeen = useLive((s) => s.appSeen)
  const payFromLocked = useLive((s) => s.busy !== null || s.client === 'opening')
  const folder = useSaveFolder()
  const [tipsBack, setTipsBack] = useState(false)

  useEffect(() => {
    // The save folder is known once the library is open, and the Antseed app may have been started since it was last looked for.
    startLibrary()
    void useLive.getState().findApp()
  }, [])

  return (
    <div className="flex flex-col gap-6 pt-1">
      <Group title="Models">
        <Row title="Show adult models" note="Lists the models their sellers mark as adult content on the Image and Video pages.">
          {(titleId) => <Switch aria-labelledby={titleId} checked={showAdult} onChange={(on) => useCreate.getState().setShowAdult(on)} />}
        </Row>
      </Group>

      {payFromOffered(payFrom, appFound, appSeen) ? (
        <Group title="Payment">
          <Row title="Pay from" note="The studio's own deposit, or the Antseed app running on this computer." stacked>
            {() => (
              <Segmented
                label="Pay from"
                size="sm"
                fill
                value={payFrom}
                options={payFromOptions(appFound)}
                onChange={(next) => {
                  if (payFromLocked || (next === 'app' && !appFound)) return
                  void useLive.getState().setPayFrom(next)
                }}
              />
            )}
          </Row>
        </Group>
      ) : null}

      <Group title="Files">
        <SaveFolderRow folder={folder} />
      </Group>

      <Group title="Tips">
        <Row title="Show tips again" note={tipsBack ? 'Done. Tips you closed will show again.' : 'Brings back the one-time tips you have closed.'} status={tipsBack}>
          {() => (
            <Button
              size="sm"
              shape="pill"
              disabled={tipsBack}
              onClick={() => {
                useCoach.getState().showAgain()
                showNoticeAgain()
                setTipsBack(true)
              }}
            >
              Show again
            </Button>
          )}
        </Row>
      </Group>
    </div>
  )
}

/** The folder on disk that gets a copy of every file: the same folder the Assets page shows. */
function SaveFolderRow({ folder }: { folder: SaveFolderState }) {
  if (!folder.supported) {
    return <Row title="Save folder" note="This browser cannot save to a folder on disk. Chrome and Edge can. Your files stay in this browser." />
  }
  if (folder.name === null) {
    return (
      <Row title="Save folder" note={folder.problem ?? 'Copy every picture and video you make to a folder on this computer.'} status>
        {() => (
          <Button size="sm" shape="pill" onClick={() => void chooseSaveFolder()}>
            Choose folder
          </Button>
        )}
      </Row>
    )
  }
  const asking = folder.access === 'ask'
  const note = folder.problem ?? (asking ? `The browser needs your leave to save to ${folder.name} again.` : folder.busy ? `Copying files to ${folder.name}…` : `Every file is copied to ${folder.name}.`)
  return (
    <Row title="Save folder" note={note} status stacked>
      {() => (
        <div className="flex gap-2">
          {asking ? (
            <Button size="sm" shape="pill" variant="primary" onClick={() => void allowSaveFolder()}>
              Allow
            </Button>
          ) : null}
          <Button size="sm" shape="pill" onClick={() => void chooseSaveFolder()}>
            Change folder
          </Button>
          <Button size="sm" shape="pill" variant="ghost" onClick={() => void forgetSaveFolder()}>
            Stop saving
          </Button>
        </div>
      )}
    </Row>
  )
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  const titleId = useId()
  return (
    <section aria-labelledby={titleId}>
      <h3 id={titleId} className="pb-2 text-xs leading-4 font-medium text-ink-3">
        {title}
      </h3>
      <div className="flex flex-col divide-y divide-white/5 rounded-card bg-raised/60 px-4">{children}</div>
    </section>
  )
}

interface RowProps {
  title: string
  note: string
  /** The row's control, given the id of the title so it can be named by it. Left out, the row only tells. */
  children?: (titleId: string) => ReactNode
  /** The control goes under the words instead of beside them: for one too wide to share the line. */
  stacked?: boolean
  /** The note is read out when it changes. */
  status?: boolean
}

function Row({ title, note, children, stacked = false, status = false }: RowProps) {
  const titleId = useId()
  return (
    <div className={`flex py-3.5 ${stacked ? 'flex-col gap-3' : 'items-center gap-4'}`}>
      <div className="min-w-0 flex-1">
        <p id={titleId} className="text-sm leading-5 font-medium text-ink">
          {title}
        </p>
        <p role={status ? 'status' : undefined} className="mt-0.5 text-[0.8125rem] leading-5 text-ink-3">
          {note}
        </p>
      </div>
      {children ? children(titleId) : null}
    </div>
  )
}
