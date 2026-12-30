import { useState } from 'react'
import { LIVE_TOOLS, useLive } from '../../live'
import { TOOLS, type Tool } from '../../studio/catalog'
import { toolPreview } from '../../studio/demo'
import { openTool } from './actions'
import { TOOL_BADGE_WORDS, toolBadge } from './facts'
import { Loop } from './Loop'
import { PageLink } from './PageLink'
import { SectionTitle } from './SectionTitle'
import { Slider } from './Slider'
import { Badge } from '../../ui/Badge'

function ToolLink({ tool }: { tool: Tool }) {
  const available = useLive((s) => s.tools[tool.kind].available)
  const live = useLive((s) => s.mode === 'live')
  const [over, setOver] = useState(false)
  const [focused, setFocused] = useState(false)
  const preview = toolPreview(tool.kind)
  const badge = toolBadge({ wired: tool.kind in LIVE_TOOLS, available, live })

  return (
    <li className="w-60 shrink-0 snap-start">
      <PageLink
        page="edit"
        onOpen={() => openTool(tool.kind)}
        onPointer={setOver}
        onFocusChange={setFocused}
        className="group block rounded-ctl outline-offset-4"
      >
        {/* The clips are 480 by 300: the box keeps that shape before any of them has arrived. */}
        <span className="relative block aspect-[8/5] overflow-hidden rounded-ctl border border-white/10 bg-well transition-colors group-hover:border-white/25">
          <Loop src={preview.url} poster={preview.posterUrl} playing={over || focused} restart />
          <Badge tone={badge === 'live' ? 'seed' : 'quiet'} onPicture className="absolute top-2 left-2">
            {TOOL_BADGE_WORDS[badge]}
          </Badge>
        </span>
        <span className="mt-2.5 block text-[0.9375rem] leading-5 font-semibold text-white">{tool.label}</span>
        <span className="mt-0.5 line-clamp-2 block text-[0.8125rem] leading-[1.125rem] text-[#8a8a8a]">{tool.description}</span>
      </PageLink>
    </li>
  )
}

/**
 * The editing room's eight tools in a row that scrolls sideways, each with
 * its sample clip (which plays under the pointer or keyboard focus) and a
 * word on whether it makes real edits over the network yet.
 */
export function ToolRow() {
  return (
    <section aria-labelledby="home-tools-title">
      <SectionTitle id="home-tools-title">Edit tools</SectionTitle>
      <div className="mt-4">
        {/* A card is 240 wide and its picture 150 tall, under 8 of padding: the arrows sit on the pictures' middle. */}
        <Slider arrowTop="83px" things="tools">
          {TOOLS.map((tool) => (
            <ToolLink key={tool.kind} tool={tool} />
          ))}
        </Slider>
      </div>
    </section>
  )
}
