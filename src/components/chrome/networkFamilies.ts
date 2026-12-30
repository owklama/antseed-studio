import type { ModelFamily } from '../../network/modelFamilies'

/*
  The model families live on the Antseed network, most offered first, as they
  stood on 25 December 2026. Made by running `collapseFamilies` over a
  snapshot of the network's catalog; when the studio reads the catalog live,
  the same function gives this list from the live data and this file goes.

  Nothing here says who sells a model, how many do, or at what price: seller
  counts go stale and many prices in the snapshot were test values.
*/
// prettier-ignore
export const NETWORK_FAMILIES: readonly ModelFamily[] = [
  { name: 'Seedance 2.5', kind: 'video', monogram: 'Sd', fromText: true, fromImage: true, firstAndLastFrame: true, referenceImages: true, audioInput: true, maxSeconds: 30, topResolution: '4K' },
  { name: 'GPT Image 2', kind: 'image', monogram: 'Gp', fromText: true, fromImage: true, firstAndLastFrame: false, referenceImages: false, audioInput: false, maxSeconds: null, topResolution: null },
  { name: 'Seedance 2.0', kind: 'video', monogram: 'Sd', fromText: true, fromImage: true, firstAndLastFrame: true, referenceImages: true, audioInput: false, maxSeconds: 15, topResolution: '4K' },
  { name: 'Wan 3.0', kind: 'video', monogram: 'W', fromText: true, fromImage: true, firstAndLastFrame: true, referenceImages: true, audioInput: false, maxSeconds: 30, topResolution: '4K' },
  { name: 'Nano Banana 2', kind: 'image', monogram: 'Nb', fromText: true, fromImage: true, firstAndLastFrame: false, referenceImages: false, audioInput: false, maxSeconds: null, topResolution: null },
  { name: 'Nano Banana Pro', kind: 'image', monogram: 'Nb', fromText: true, fromImage: true, firstAndLastFrame: false, referenceImages: false, audioInput: false, maxSeconds: null, topResolution: null },
  { name: 'Kling 3', kind: 'video', monogram: 'K', fromText: true, fromImage: true, firstAndLastFrame: true, referenceImages: true, audioInput: false, maxSeconds: 30, topResolution: '4K' },
  { name: 'Nano Banana 3', kind: 'image', monogram: 'Nb', fromText: true, fromImage: true, firstAndLastFrame: false, referenceImages: false, audioInput: false, maxSeconds: null, topResolution: null },
  { name: 'MiniMax H3', kind: 'video', monogram: 'Mm', fromText: true, fromImage: true, firstAndLastFrame: true, referenceImages: true, audioInput: false, maxSeconds: 30, topResolution: '4K' },
  { name: 'Grok Imagine Video', kind: 'video', monogram: 'Gi', fromText: true, fromImage: true, firstAndLastFrame: true, referenceImages: true, audioInput: false, maxSeconds: 15, topResolution: '1080p' },
  { name: 'Gemini Omni Flash', kind: 'video', monogram: 'Go', fromText: true, fromImage: true, firstAndLastFrame: true, referenceImages: true, audioInput: false, maxSeconds: 15, topResolution: '4K' },
  { name: 'HappyWan', kind: 'video', monogram: 'Hw', fromText: true, fromImage: true, firstAndLastFrame: true, referenceImages: true, audioInput: true, maxSeconds: 45, topResolution: '1080p' },
  { name: 'Veo 3.1', kind: 'video', monogram: 'V', fromText: true, fromImage: true, firstAndLastFrame: true, referenceImages: false, audioInput: false, maxSeconds: 10, topResolution: '4K' },
  { name: 'GPT Image 2.5', kind: 'image', monogram: 'Gp', fromText: true, fromImage: true, firstAndLastFrame: false, referenceImages: false, audioInput: false, maxSeconds: null, topResolution: null },
  { name: 'GPT Image 2.6', kind: 'image', monogram: 'Gp', fromText: true, fromImage: true, firstAndLastFrame: false, referenceImages: false, audioInput: false, maxSeconds: null, topResolution: null },
  { name: 'Kling 4', kind: 'video', monogram: 'K', fromText: true, fromImage: true, firstAndLastFrame: true, referenceImages: true, audioInput: false, maxSeconds: 30, topResolution: '4K' },
  { name: 'Z-Image Turbo', kind: 'image', monogram: 'Z', fromText: true, fromImage: false, firstAndLastFrame: false, referenceImages: false, audioInput: false, maxSeconds: null, topResolution: null },
  { name: 'Seedance 2.6', kind: 'video', monogram: 'Sd', fromText: true, fromImage: true, firstAndLastFrame: true, referenceImages: true, audioInput: true, maxSeconds: 30, topResolution: '4K' },
  { name: 'Grok Imagine Image', kind: 'image', monogram: 'Gi', fromText: true, fromImage: true, firstAndLastFrame: false, referenceImages: false, audioInput: false, maxSeconds: null, topResolution: null },
  { name: 'MiniMax H3 Image', kind: 'image', monogram: 'Mm', fromText: true, fromImage: true, firstAndLastFrame: false, referenceImages: false, audioInput: false, maxSeconds: null, topResolution: null },
  { name: 'Seedream 5', kind: 'image', monogram: 'Sr', fromText: true, fromImage: true, firstAndLastFrame: false, referenceImages: false, audioInput: false, maxSeconds: null, topResolution: null },
  { name: 'FLUX 2', kind: 'image', monogram: 'F', fromText: true, fromImage: true, firstAndLastFrame: false, referenceImages: false, audioInput: false, maxSeconds: null, topResolution: null },
  { name: 'MAGI-2', kind: 'video', monogram: 'M', fromText: true, fromImage: true, firstAndLastFrame: false, referenceImages: true, audioInput: false, maxSeconds: 30, topResolution: '1080p' },
  { name: 'Krea 2', kind: 'image', monogram: 'Kr', fromText: true, fromImage: false, firstAndLastFrame: false, referenceImages: false, audioInput: false, maxSeconds: null, topResolution: null },
  { name: 'Qwen Image 2', kind: 'image', monogram: 'Q', fromText: true, fromImage: true, firstAndLastFrame: false, referenceImages: false, audioInput: false, maxSeconds: null, topResolution: null },
  { name: 'Qwen Image 3', kind: 'image', monogram: 'Q', fromText: true, fromImage: true, firstAndLastFrame: false, referenceImages: false, audioInput: false, maxSeconds: null, topResolution: null },
  { name: 'Seedream 5.5', kind: 'image', monogram: 'Sr', fromText: true, fromImage: true, firstAndLastFrame: false, referenceImages: false, audioInput: false, maxSeconds: null, topResolution: null },
  { name: 'FLUX 3', kind: 'image', monogram: 'F', fromText: true, fromImage: true, firstAndLastFrame: false, referenceImages: false, audioInput: false, maxSeconds: null, topResolution: null },
  { name: 'Muse Image', kind: 'image', monogram: 'Mu', fromText: true, fromImage: false, firstAndLastFrame: false, referenceImages: false, audioInput: false, maxSeconds: null, topResolution: null },
  { name: 'Hunyuan Image 3', kind: 'image', monogram: 'H', fromText: true, fromImage: false, firstAndLastFrame: false, referenceImages: false, audioInput: false, maxSeconds: null, topResolution: null },
  { name: 'Ideogram 4.5', kind: 'image', monogram: 'I', fromText: true, fromImage: true, firstAndLastFrame: false, referenceImages: false, audioInput: false, maxSeconds: null, topResolution: null },
  { name: 'Ideogram 4.6', kind: 'image', monogram: 'I', fromText: true, fromImage: false, firstAndLastFrame: false, referenceImages: false, audioInput: false, maxSeconds: null, topResolution: null },
]
