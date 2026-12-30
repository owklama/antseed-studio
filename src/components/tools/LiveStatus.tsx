import { Download } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { usePage } from '../../app/page'
import { layerPriceLabel, useLive, type LiveJob } from '../../live'
import { getTool } from '../../studio/catalog'
import { useStudio } from '../../studio/store'
import { exact } from '../../network/usdc'
import type { EditLayer, LiveEdit, LiveFailure } from '../../studio/types'
import { Button } from '../../ui/Button'
import { Dialog } from '../../ui/Dialog'
import { edgeFade, useScrollEdges } from '../../ui/useScrollEdges'
import {
  CLEAR_REQUEST,
  chargedLine,
  elapsedLabel,
  forgetCopy,
  isRunning,
  jobOf,
  liveActs,
  phaseLine,
  priceCheck,
  resultFileName,
  resumeLine,
  runAct,
  type ConfirmCopy,
  type LiveAct,
} from './liveEdit'

const CARD = 'flex flex-col gap-3 rounded-ctl bg-white/5 p-3'
const LINE = 'px-1 text-sm leading-5'
const QUIET = 'px-1 text-xs leading-4 text-ink-2'

/**
 * Where a real edit stands and what can be done about it: its phase in words,
 * how long it has run, what happened so far, and the actions its phase allows.
 * Every action here acts on the live store's one job.
 */
export function LiveStatus({ layer }: { layer: EditLayer & { live: LiveEdit } }) {
  const job = useLive((s) => s.job)
  const clipName = useStudio((s) => s.clip?.name ?? null)

  const { live } = layer
  const own = jobOf(job, layer.id)
  const acts = liveActs(live.phase, layer.id, job)
  const price = layerPriceLabel(layer)
  const running = isRunning(live.phase)
  // Set once a video has arrived and been charged without being stored: the job is kept to fetch it again.
  const charged = (own?.failure ?? live.failure)?.charged

  return (
    <section aria-label="Status" className={CARD}>
      <p className={LINE}>
        {live.phase === 'delivered' && live.missing
          ? 'This edit was made and paid for, but its file was deleted from Assets, so there is nothing to play or download.'
          : phaseLine(live.phase, own)}
      </p>

      {live.phase === 'preparing' && own ? (
        <div
          role="progressbar"
          aria-label="Cutting the selected seconds"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(own.prepared * 100)}
          className="mx-1 h-1 overflow-hidden rounded-full bg-white/10"
        >
          <div className="h-full bg-seed" style={{ width: `${Math.min(100, Math.max(0, own.prepared * 100))}%` }} />
        </div>
      ) : null}

      {running ? (
        <p className={`tnum ${QUIET}`}>
          {own ? <Elapsed since={own.startedAt} /> : null}
          You pay {price} only when the finished video arrives.
        </p>
      ) : null}

      {live.phase === 'failed' ? (
        <>
          <p className={`${LINE} text-danger`}>{live.failure?.reason ?? 'The seller gave no reason.'}</p>
          <p className={`${LINE} font-medium`}>{chargedLine(live.failure?.charged ?? 'unknown')}</p>
          <p className={QUIET}>To try again, make a new edit. Its price is on the button before anything is sent.</p>
        </>
      ) : null}

      {(live.phase === 'kept' || live.phase === 'no-answer') && live.failure ? (
        <p className={`${LINE} text-ink-2`}>{live.failure.reason}</p>
      ) : null}

      {live.phase === 'price-check' ? <PriceCheck job={own} priceUsdc={live.priceUsdc} /> : null}

      <JobControls acts={acts} job={own} price={price} priceUsdc={live.priceUsdc} charged={charged} />

      {/* The job belongs to the live store, which only has it while the wallet is connected and the network is up. */}
      {(live.phase === 'kept' || live.phase === 'price-check' || live.phase === 'no-answer') && acts.length === 0 ? (
        <p className={QUIET}>This can be dealt with once the wallet is connected and the network is reached.</p>
      ) : null}

      {live.phase === 'delivered' && !live.missing ? (
        live.resultUrl ? (
          <a
            href={live.resultUrl}
            download={resultFileName(clipName, getTool(layer.kind).label, layer.fullStart, layer.fullEnd)}
            className="inline-flex h-9 w-full items-center justify-center gap-2 rounded-ctl bg-paper px-4 text-sm font-medium whitespace-nowrap text-on-paper transition-colors hover:bg-ink"
          >
            <Download size={16} aria-hidden />
            Download MP4
          </a>
        ) : (
          <>
            <p className={QUIET}>The file is kept in Assets. Download it from there.</p>
            <Button className="w-full" onClick={() => usePage.getState().goTo('assets')}>
              Open Assets
            </Button>
          </>
        )
      ) : null}

      {own && own.log.length > 0 ? <JobLog job={own} /> : null}
    </section>
  )
}

interface JobControlsProps {
  /** What the job's phase allows, from `liveActs`. */
  acts: readonly LiveAct[]
  job: LiveJob | null
  /** The edit's price, exact: "0.1625 USDC". */
  price: string
  /** The same price in USDC base units, for the price check. */
  priceUsdc: string
  /** Whether the job's video was already charged (it arrived, but could not be stored). */
  charged: LiveFailure['charged'] | undefined
}

/** The buttons a job's phase allows, each with what pressing it means, and the questions asked before the two that lose a video. */
function JobControls({ acts, job, price, priceUsdc, charged }: JobControlsProps) {
  const [asking, setAsking] = useState<'forget' | 'clear' | null>(null)
  const act = (which: LiveAct) => runAct(which, useLive.getState())
  return (
    <>
      {acts.includes('stop') ? (
        <>
          <Button className="w-full" onClick={() => act('stop')}>
            Stop waiting
          </Button>
          <p className={QUIET}>Stopping keeps the job. You can resume it later, and nothing is lost or charged by stopping.</p>
        </>
      ) : null}

      {acts.includes('resume') ? (
        <>
          <div className="grid grid-cols-2 gap-2">
            <Button variant="light" onClick={() => act('resume')}>
              Resume
            </Button>
            <Button variant="danger" onClick={() => setAsking('forget')}>
              Forget this job
            </Button>
          </div>
          <p className={QUIET}>{resumeLine(charged, price)}</p>
        </>
      ) : null}

      {acts.includes('accept') ? (
        <>
          <Button variant="primary" className="tnum w-full" onClick={() => act('accept')}>
            Accept {priceCheck(job, priceUsdc).accept}
          </Button>
          <Button className="w-full" onClick={() => act('decline')}>
            Decline
          </Button>
          <p className={QUIET}>Declining ends the job. Nothing is downloaded or charged.</p>
          {job?.error ? (
            <p role="alert" className={`${QUIET} text-danger`}>
              {job.error}
            </p>
          ) : null}
        </>
      ) : null}

      {acts.includes('clear') ? (
        <Button variant="danger" className="w-full" onClick={() => setAsking('clear')}>
          Clear and allow new edits
        </Button>
      ) : null}

      {acts.includes('forget') ? (
        <Confirm
          copy={forgetCopy(charged)}
          open={asking === 'forget'}
          onClose={() => setAsking(null)}
          onGo={() => act('forget')}
        />
      ) : null}
      {acts.includes('clear') ? (
        <Confirm
          copy={CLEAR_REQUEST}
          open={asking === 'clear'}
          onClose={() => setAsking(null)}
          onGo={() => act('clear')}
        />
      ) : null}
    </>
  )
}

/**
 * The open job when its edit is not on the timeline in view: it belongs to
 * another video, to no open video (after a reload), or its strip was removed.
 * A job that waits on an answer holds every new edit back, so the answer must
 * be reachable from here, not only from a strip that may never come back.
 */
export function JobElsewhere() {
  const job = useLive((s) => s.job)
  const layerId = job?.layerId ?? null
  const onTimeline = useStudio((s) => layerId !== null && s.layers.some((layer) => layer.id === layerId))
  if (!job || onTimeline) return null
  if (job.phase !== 'kept' && job.phase !== 'price-check' && job.phase !== 'no-answer') return null
  const priceUsdc = (job.acceptedUsdc ?? job.quotedUsdc).toString()
  // The job is its own here: the actions are the ones its phase allows.
  const acts = liveActs(job.phase, layerId ?? '', { ...job, layerId: layerId ?? '' })
  return (
    <section aria-label="Edit waiting for you" className={CARD}>
      <p className={LINE}>{phaseLine(job.phase, job)}</p>
      {job.failure ? <p className={`${LINE} text-ink-2`}>{job.failure.reason}</p> : null}
      {job.phase === 'price-check' ? <PriceCheck job={job} priceUsdc={priceUsdc} /> : null}
      <JobControls acts={acts} job={job} price={exact(BigInt(priceUsdc))} priceUsdc={priceUsdc} charged={job.failure?.charged} />
    </section>
  )
}

/** "Running for 1 min 15 s. ", counted on from when the edit started. */
function Elapsed({ since }: { since: number }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])
  return <>Running for {elapsedLabel(now - since)}. </>
}

/** The price agreed to and the price the seller took the job at, side by side. */
function PriceCheck({ job, priceUsdc }: { job: LiveJob | null; priceUsdc: string }) {
  const prices = priceCheck(job, priceUsdc)
  return (
    <dl className="tnum grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 px-1 text-sm leading-5">
      <dt className="text-ink/50">You agreed to</dt>
      <dd className="text-right font-medium">{prices.agreed ?? 'Not known'}</dd>
      <dt className="text-ink/50">The seller asks</dt>
      <dd className="text-right font-medium">{prices.asked ?? 'Not stated'}</dd>
    </dl>
  )
}

/** What has happened to the job so far, oldest first, each line with how far into the job it came. */
function JobLog({ job }: { job: LiveJob }) {
  const ref = useRef<HTMLDivElement>(null)
  const lines = job.log.length
  // The box has no scrollbar: an end with lines behind it fades out.
  const fade = edgeFade(useScrollEdges(ref, 'y'), 'y')

  useEffect(() => {
    // The newest line is the one being waited for: keep it in view as lines arrive.
    const box = ref.current
    if (box) box.scrollTop = box.scrollHeight
  }, [lines])

  return (
    <div className="rounded-[10px] bg-black/30 px-3 py-2">
      <p className="text-xs leading-4 font-medium text-ink/50">What has happened</p>
      {/* A log is read out politely as lines are added. It can be focused so the keyboard can scroll it. */}
      <div
        ref={ref}
        role="log"
        aria-label="What has happened"
        tabIndex={0}
        className="scroll-none mt-1 max-h-40 space-y-1 overflow-y-auto text-xs leading-4 text-ink-2"
        style={{ maskImage: fade, WebkitMaskImage: fade }}
      >
        {job.log.map((line, index) => (
          <p key={`${line.at}-${index}`} className="flex gap-2">
            <span className="tnum shrink-0 text-ink-3">{elapsedLabel(line.at - job.startedAt)}</span>
            <span className="min-w-0 break-words">{line.text}</span>
          </p>
        ))}
      </div>
    </div>
  )
}

interface ConfirmProps {
  copy: ConfirmCopy
  open: boolean
  onClose: () => void
  onGo: () => void
}

/** A question asked before something that cannot be taken back. */
export function Confirm({ copy, open, onClose, onGo }: ConfirmProps) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={copy.title}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {copy.keep}
          </Button>
          <Button
            variant="danger"
            onClick={() => {
              onClose()
              onGo()
            }}
          >
            {copy.go}
          </Button>
        </>
      }
    >
      <p>{copy.body}</p>
    </Dialog>
  )
}
