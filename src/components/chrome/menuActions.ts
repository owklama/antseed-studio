import { usePage } from '../../app/page'
import { useStudio } from '../../studio/store'
import type { MenuAction } from './menus'
import type { ModelFamily } from '../../network/modelFamilies'

/** Show the editing room itself, whichever page or guide was in front of it. */
export function openEditor() {
  usePage.getState().goTo('edit')
  // The walkthrough or the shortcuts page may be covering the editor.
  useStudio.getState().setStageView('edit')
}

/** Go to the page that makes what this family makes, and start it on this family. */
export function openModel(family: Pick<ModelFamily, 'kind' | 'name'>) {
  usePage.getState().goTo(family.kind, family.name)
}

/**
 * Do what a menu item stands for. Returns false for an item with no screen
 * yet, so the menu knows to stay open: nothing happened that it should make
 * way for.
 */
export function runMenuAction(action: MenuAction): boolean {
  if (action.type === 'soon') return false
  if (action.type === 'page') {
    usePage.getState().goTo(action.page)
    return true
  }
  openEditor()
  // With no video on the stage there are no seconds for a tool to work on; the store leaves it closed.
  if (action.type === 'tool') useStudio.getState().openTool(action.kind)
  return true
}
