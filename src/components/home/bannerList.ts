import type { Page } from '../../app/page'

const BASE = `${import.meta.env.BASE_URL}demo/home/`

export interface Banner {
  page: Extract<Page, 'edit' | 'video' | 'image'>
  /** Set over the picture. */
  title: string
  /** Set under it, in capitals. */
  caption: string
  /** A short silent loop cut from the Antseed trailer, 768 by 432, and its first frame. */
  clip: string
  poster: string
}

/** The three things the studio does, in the order a newcomer is likely to want them. */
export const BANNERS: readonly Banner[] = [
  {
    page: 'edit',
    title: 'Editing room',
    caption: 'Editing room: change any part of a video',
    clip: `${BASE}edit.mp4`,
    poster: `${BASE}edit.jpg`,
  },
  {
    page: 'video',
    title: 'Create video',
    caption: 'Create video: text or a picture to a clip',
    clip: `${BASE}video.mp4`,
    poster: `${BASE}video.jpg`,
  },
  {
    page: 'image',
    title: 'Create image',
    caption: 'Create image: pictures from a prompt',
    clip: `${BASE}image.mp4`,
    poster: `${BASE}image.jpg`,
  },
]
