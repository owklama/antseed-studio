/*
  Where the home page's links lead. Each calls the same store actions the top
  bar's menus call (chrome/menuActions.ts), so a card here and a menu item
  there land on the same screen.
*/
import { pathForPage, usePage, type Page } from '../../app/page'
import { useUi } from '../../app/ui'
import { useStudio } from '../../studio/store'
import type { EditKind } from '../../studio/types'
import type { FundingAction } from './facts'

/** Show a page. For the editing room, also bring the editor itself to the front of its stage. */
export function openPage(page: Page, model?: string) {
  usePage.getState().goTo(page, model)
  // The walkthrough or the shortcuts page may be covering the editor.
  if (page === 'edit') useStudio.getState().setStageView('edit')
}

/** Go to the editing room with this tool open. With no video on the stage the store leaves the tool closed. */
export function openTool(kind: EditKind) {
  openPage('edit')
  useStudio.getState().openTool(kind)
}

/** The payment card's button. Connecting and funding are windows the top bar owns; this only asks for them. */
export function runFundingAction(action: FundingAction) {
  if (action === 'connect') useUi.getState().requestConnect()
  else if (action === 'fund') useUi.getState().openFunding()
  else openPage('edit')
}

/** The address a page answers to, for a link's `href`: a reload or a new tab opened from the link lands on the page. */
export function pageHref(page: Page): string {
  return pathForPage(page)
}
