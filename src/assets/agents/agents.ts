/*
  The logos of the agents the MCP page has a tab for, in their own colours.

  Sources, with nothing redrawn:
  - openclaw.svg: `ui/public/favicon-still.svg` of github.com/openclaw/openclaw
  - hermes.svg: `apps/docs/public/img/favicon.svg` of github.com/NousResearch/hermes-agent
  - cursor.svg: the drawing of @lobehub/icons-static-svg 1.107.0 (MIT licence,
    LobeHub), set to white for a dark page

  Each logo is a trademark of its owner. It is shown only to say which agent a
  tab is for, next to that agent's name, and never as a sign of partnership.
*/
import cursor from './cursor.svg'
import hermes from './hermes.svg'
import openclaw from './openclaw.svg'

export const AGENT_LOGOS = { openclaw, hermes, cursor } as const
