import { Check, Clock, FolderOpen, Monitor, Sparkles } from 'lucide-react'
import type { ReactNode } from 'react'
import { Badge } from '../../ui/Badge'
import { BaseMark } from '../../ui/BaseMark'
import { Ant } from '../chrome/Ant'
import { SectionTitle } from './SectionTitle'
import { STEPS } from './steps'

const BASE = import.meta.env.BASE_URL
const ART = 'relative m-2 mb-0 flex h-44 items-center justify-center overflow-hidden rounded-2xl bg-[#131416]'
const GLOW = 'pointer-events-none absolute size-56 rounded-full bg-seed/15 blur-3xl'
const CHIP = 'flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[0.8125rem] font-medium'
const SHOT = 'absolute rounded-xl border-2 border-white/25 object-cover shadow-[0_14px_34px_rgb(0_0_0/0.6)]'

/** A small scene for each step, drawn from the app's own parts. Decoration only: the words under it say the step. */
const SCENES: readonly ReactNode[] = [
  <>
    <span className={`${GLOW} -top-24 -left-16`} />
    <div className="relative flex flex-col items-center gap-3">
      {/* The top bar's own wallet pill: the logo's ant on its mint, the live dot on the edge, and the network said quietly. */}
      <div className="flex h-11 items-center gap-2.5 rounded-full border border-white/10 bg-well pr-2 pl-1.5 shadow-[0_12px_30px_rgb(0_0_0/0.5)]">
        <span className="relative inline-flex size-8 shrink-0">
          <span className="flex size-8 items-center justify-center rounded-full bg-linear-to-br from-seed-bright to-seed text-on-seed">
            <Ant className="size-5.5" />
          </span>
          <span className="absolute -right-0.5 -bottom-0.5 size-3 rounded-full border-2 border-well bg-seed" />
        </span>
        <span className="text-sm font-semibold text-ink">Your wallet</span>
        <Badge tone="plain" size="md" className="gap-1.5 pl-1">
          <BaseMark />
          Base
        </Badge>
      </div>
      <span className="h-5 w-px bg-linear-to-b from-seed/60 to-transparent" />
      <div className="flex h-10 items-center gap-2 rounded-full bg-white/8 pr-4 pl-2 text-sm font-medium text-ink">
        <img src={`${BASE}brand/usdc.svg`} alt="" className="size-6" />
        USDC deposit
      </div>
    </div>
  </>,
  <>
    <span className={`${GLOW} -right-20 -bottom-28`} />
    <div className="relative flex w-[78%] flex-col gap-2 rounded-2xl border border-white/10 bg-[#1c1e21] p-2 shadow-[0_14px_34px_rgb(0_0_0/0.5)]">
      <div className="flex gap-1 text-ink-2">
        <span className={`${CHIP} bg-white/5`}>
          <Clock size={14} />
          Seconds
        </span>
        <span className={`${CHIP} bg-white/10 text-ink`}>
          <Monitor size={14} className="text-seed" />
          Quality
        </span>
      </div>
      <div className="flex h-11 items-center justify-between rounded-xl bg-seed pr-1.5 pl-4 text-sm font-semibold text-on-seed shadow-[inset_0_-3px_0_rgb(0_0_0/0.18)]">
        <span className="flex items-center gap-1.5">
          <Sparkles size={15} />
          Generate
        </span>
        <span className="rounded-lg bg-black/15 px-2.5 py-1.5 text-xs">Exact price</span>
      </div>
    </div>
  </>,
  <>
    <span className={`${GLOW} -top-28 right-0`} />
    <img src={`${BASE}demo/home/image.jpg`} alt="" className={`${SHOT} top-7 left-[12%] h-24 w-32 -rotate-6`} />
    <img src={`${BASE}demo/home/video.jpg`} alt="" className={`${SHOT} right-[10%] bottom-6 h-28 w-44 rotate-3`} />
    <span className="absolute bottom-4 left-[14%] flex h-8 items-center gap-1.5 rounded-full border border-white/10 bg-[#1c1e21] pr-3 pl-1.5 text-xs font-medium text-ink shadow-[0_8px_24px_rgb(0_0_0/0.6)]">
      <span className="flex size-5 items-center justify-center rounded-full bg-seed text-on-seed">
        <Check size={12} strokeWidth={3} />
      </span>
      <FolderOpen size={13} className="text-ink-2" />
      In Assets
    </span>
  </>,
]

/** Three numbered steps, side by side, each under a small scene of what it looks like. */
export function HowItWorks() {
  return (
    <section aria-labelledby="home-how-title">
      <SectionTitle id="home-how-title">How it works</SectionTitle>
      <ol className="mt-4 grid grid-cols-3 gap-4">
        {STEPS.map((step, index) => (
          <li key={step.title} className="flex flex-col overflow-hidden rounded-[20px] bg-white/5">
            <div className={ART} aria-hidden="true">
              {SCENES[index]}
            </div>
            <div className="flex items-start gap-3.5 px-5 pt-5 pb-6">
              <span
                className="tnum flex size-8 shrink-0 items-center justify-center rounded-full bg-white/8 font-mono text-sm font-semibold text-seed"
                aria-hidden="true"
              >
                {index + 1}
              </span>
              <div className="min-w-0">
                <h3 className="text-xl leading-6 font-semibold tracking-[-0.4px] text-white">{step.title}</h3>
                <p className="mt-1.5 max-w-[26rem] text-sm leading-5 text-ink-2">{step.text}</p>
              </div>
            </div>
          </li>
        ))}
      </ol>
    </section>
  )
}
