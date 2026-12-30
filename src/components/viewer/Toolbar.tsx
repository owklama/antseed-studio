import { Info, Keyboard, Pencil, Redo2, Undo2, type LucideIcon } from 'lucide-react'
import { useStudio } from '../../studio/store'
import type { StageView } from '../../studio/types'
import { IconButton } from '../../ui/Button'
import { EditsButton } from './EditsButton'
import { ExportButton } from './ExportButton'
import { TAB_CURRENT, TAB_QUIET, TAB_WORD } from './toolbarStyles'

const VIEWS: readonly { view: StageView; label: string; icon: LucideIcon }[] = [
  { view: 'edit', label: 'Edit', icon: Pencil },
  { view: 'how-it-works', label: 'How it works', icon: Info },
  { view: 'shortcuts', label: 'Shortcuts', icon: Keyboard },
]

/** The stage's own bar: what the stage is showing at the left, and the editor's undo, edits and export at the right. */
export function Toolbar() {
  const stageView = useStudio((s) => s.stageView)
  const setStageView = useStudio((s) => s.setStageView)
  const canUndo = useStudio((s) => s.past.length > 0)
  const canRedo = useStudio((s) => s.future.length > 0)
  const undo = useStudio((s) => s.undo)
  const redo = useStudio((s) => s.redo)

  return (
    // 56px: 12px above and below the 32px controls, and 12px between its parts.
    <div className="flex h-14 shrink-0 items-center gap-3 px-3">
      <div className="flex items-center gap-1">
        {VIEWS.map(({ view, label, icon: Icon }) => (
          <button
            key={view}
            type="button"
            className={stageView === view ? TAB_CURRENT : TAB_QUIET}
            aria-current={stageView === view ? 'page' : undefined}
            onClick={() => setStageView(view)}
          >
            <Icon size={16} aria-hidden="true" />
            <span className={TAB_WORD}>{label}</span>
          </button>
        ))}
      </div>

      {/* These act on the edit, which the other views put out of sight. */}
      {stageView === 'edit' ? (
        <div className="ml-auto flex items-center gap-3">
          <div className="flex items-center gap-1">
            <IconButton label="Undo" size="sm" disabled={!canUndo} onClick={undo}>
              <Undo2 size={16} aria-hidden="true" />
            </IconButton>
            <IconButton label="Redo" size="sm" disabled={!canRedo} onClick={redo}>
              <Redo2 size={16} aria-hidden="true" />
            </IconButton>
          </div>
          <EditsButton />
          <ExportButton />
        </div>
      ) : null}
    </div>
  )
}
