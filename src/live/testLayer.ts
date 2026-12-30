/** A real edit's layer, for tests. */
import type { EditLayer, LiveEdit } from '../studio/types'

export function liveLayer(id: string, live: Partial<LiveEdit> = {}, layer: Partial<EditLayer> = {}): EditLayer {
  const facts: LiveEdit = { priceUsdc: '162500', phase: 'delivered', resultId: id, resultUrl: null, bytes: 16, failure: null, source: 'v1:source', ...live }
  return {
    id,
    kind: 'prompt',
    start: 2,
    end: 7,
    fullStart: 2,
    fullEnd: 7,
    track: 0,
    prompt: 'pencil sketch',
    preset: null,
    references: [],
    settings: [],
    mask: [],
    modelId: 'seller:venice-video:example-video-to-video',
    modelName: 'Example Video To Video',
    sellerName: 'Example Seller A',
    resolution: '480p',
    priceUsd: 0.1625,
    status: facts.phase === 'delivered' ? 'ready' : facts.phase === 'failed' ? 'failed' : 'rendering',
    progress: facts.phase === 'delivered' ? 1 : 0.5,
    enabled: true,
    createdAt: 1_000,
    live: facts,
    ...layer,
  }
}
