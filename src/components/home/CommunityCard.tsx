import { ArrowRight } from 'lucide-react'
import './home.css'

/** Antseed's Telegram groups. One today; another added here gets its own button. */
const GROUPS: readonly { label: string; href: string }[] = [{ label: 'Join on Telegram', href: 'https://t.me/antseed' }]

/** Telegram's own mark: the white paper plane on its blue disc. */
function TelegramMark() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="size-7 shrink-0">
      <circle cx="12" cy="12" r="11" fill="#fff" />
      <path fill="#26a5e4" d="M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z" />
    </svg>
  )
}

/**
 * The invitation between "How it works" and the footer, made as the payment
 * card is: Antseed green, a few words, one dark button, and one of Antseed's
 * ants looking over the far edge.
 */
export function CommunityCard() {
  return (
    <section
      aria-labelledby="home-community-title"
      className="relative isolate flex min-h-[13.25rem] flex-col justify-center overflow-hidden rounded-[20px] bg-seed bg-[radial-gradient(120%_140%_at_0%_0%,#8dffc8_0%,transparent_55%),linear-gradient(135deg,#3dffa2,#12c477)] p-6 text-on-seed shadow-[inset_0_1px_0_rgb(255_255_255/0.45),inset_0_-4px_0_rgb(0_0_0/0.12)]"
    >
      {/* Antseed's own ant, as on its site, rising from the card's floor in a pool of light. */}
      <div className="home-hero -z-10" aria-hidden="true">
        <span className="home-hero-light" />
        <img src={`${import.meta.env.BASE_URL}brand/ant-glasses.webp`} alt="" width={315} height={370} className="home-hero-ant home-hero-ant-seated" />
      </div>
      <h2 id="home-community-title" className="max-w-[60%] font-display text-[2rem] leading-9 font-bold tracking-[-0.03em] uppercase">
        Join the colony on Telegram.
      </h2>
      <p className="mt-2 max-w-[60%] text-[0.9375rem] leading-6 text-on-seed/75">Ask questions, share what you make, hear about new models first.</p>
      <ul className="mt-5 flex flex-wrap items-center gap-2">
        {GROUPS.map((group) => (
          <li key={group.href}>
            <a
              href={group.href}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-11 shrink-0 items-center gap-2 rounded-full bg-on-seed pr-4 pl-2 text-[0.9375rem] leading-5 font-semibold whitespace-nowrap text-seed shadow-[0_6px_18px_rgb(4_20_12/0.3)] transition-colors hover:bg-black focus-visible:outline-on-seed"
            >
              <TelegramMark />
              {group.label}
              <ArrowRight size={16} aria-hidden="true" />
            </a>
          </li>
        ))}
      </ul>
    </section>
  )
}
