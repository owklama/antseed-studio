import { usePage } from '../../app/page'
import { Logo } from './Logo'
import { openEditor } from './menuActions'
import { NavBubble } from './NavBubble'
import { NavMenus } from './NavMenus'
import { NavWord } from './NavWord'
import { SettingsControl } from './SettingsWindow'
import { WalletControl } from './WalletControl'

export function TopBar() {
  const page = usePage((s) => s.page)
  return (
    // 16px at the left lines the mark up with the tool column; 10px at the right lines the wallet up with the stage.
    <header className="group/bar flex items-center pr-2.5 pl-4">
      <Logo />

      {/* 10px here and 8px inside the first word: the word starts 18px from the mark. */}
      <nav
        aria-label="Workspaces"
        // Above the backdrop while a menu is open. It drops back only once the backdrop has faded, or the words would blink dark.
        className="relative isolate z-0 ml-2.5 flex items-center gap-1 transition-[z-index] delay-200 duration-0 has-[[aria-expanded=true]]:z-[76] has-[[aria-expanded=true]]:delay-0"
      >
        <NavBubble />
        <NavWord page="home" label="Home" current={page === 'home'} onClick={() => usePage.getState().goTo('home')} />
        <NavMenus />
        <NavWord page="edit" label="Studio" current={page === 'edit'} onClick={openEditor} />
        {/* A plain word: it has a page and no menu. */}
        <NavWord
          page="assets"
          label="Assets"
          current={page === 'assets'}
          onClick={() => usePage.getState().goTo('assets')}
        />
        <NavWord page="mcp" label="MCP" current={page === 'mcp'} onClick={() => usePage.getState().goTo('mcp')} />
      </nav>

      {/*
        Dims the whole page behind an open menu, the mark and the wallet included; only the words and the menu stay lit.
        Presses go through it: the menu closes itself on any press outside.
      */}
      <div
        data-menu-backdrop=""
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-[75] bg-black/60 opacity-0 transition-opacity duration-200 ease-out group-has-[nav_[aria-expanded=true]]/bar:opacity-100 motion-reduce:transition-none"
      />

      <div className="ml-auto flex items-center gap-2">
        <SettingsControl />
        <WalletControl />
      </div>
    </header>
  )
}
