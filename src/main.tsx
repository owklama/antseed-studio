import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { startSellerWatch } from './app/sellerWatch'
import { refuseStrayDrops } from './app/strayDrops'
import { rememberWorkspace } from './app/rememberLive'
import { startWiring } from './app/wire'
import { useLive } from './live'
import { LiveProviders } from './live/Providers.tsx'

// The room opens empty, asking for a video. The sample project is one press away from there.
// Watch the wallet and the open video. Until a wallet connects on Base nothing can be bought; real edits made on
// this video in an earlier visit are put back either way.
useLive.getState().start()
// The Image and Video pages buy over the same buyer as the editor.
startWiring()
// A relay that has just started has no sellers yet: the pages fill in when it finds them.
startSellerWatch()
// A file dropped beside a drop zone is refused, not opened by the browser over the studio.
refuseStrayDrops()

// A reload gives back the prompt, the settings, the attached files and the open video.
rememberWorkspace()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <LiveProviders>
      <App />
    </LiveProviders>
  </StrictMode>,
)
