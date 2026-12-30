import { usePage } from '../../app/page'
import { useLive } from '../../live'
import { useStudio } from '../../studio/store'

/** Shows the running edit's strip in the editor, from whichever page the bar is on. */
export function openRunningEdit() {
  const job = useLive.getState().job
  if (!job) return
  usePage.getState().goTo('edit')
  if (job.layerId) useStudio.getState().selectLayer(job.layerId)
}
