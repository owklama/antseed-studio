/*
  The asset library: every file a person brings in or pays for, kept in this
  browser on this device. Nothing here is uploaded anywhere. Clearing the
  site's data deletes the files. Keeping them across devices (IPFS, or a host)
  is a later, separate step.
*/

export type AssetKind = 'image' | 'video'

/** Where a file came from: brought in, made from a prompt, or made by editing another file. */
export type AssetOrigin = 'uploaded' | 'generated' | 'edited'

/** What is known about how a file was made. Every field is null for an upload. */
export interface AssetMade {
  prompt: string | null
  /** The model family, as the studio names it: "Seedance 2.5". */
  model: string | null
  seller: string | null
  /** What it cost, in USDC base units (6 decimals) as a string: "159250". "0" when it was free. */
  priceUsdc: string | null
  /** The tool or page that made it: "Edit with prompt", "Image page". */
  madeWith: string | null
  /** The asset it was made from: an edit's source video, an animated picture's picture. */
  madeFrom: string | null
}

/** One file in the library, without its bytes. */
export interface Asset extends AssetMade {
  id: string
  kind: AssetKind
  origin: AssetOrigin
  name: string
  mime: string
  /** Size of the file. */
  bytes: number
  /** Pixels. 0 when the browser could not read the file's size. */
  width: number
  height: number
  /** Seconds, for a video the browser could read. Null for an image. */
  duration: number | null
  createdAt: number
  /** A small JPEG of the picture or of the video's first usable frame, as a data URL. Null when none could be made. */
  poster: string | null
  /** Names the content, so the same upload is not stored twice. */
  hash: string
}

/** What a file is, as far as the browser can tell by looking at it. */
export interface Described {
  width: number
  height: number
  duration: number | null
  poster: string | null
}

export interface NewAsset {
  origin: AssetOrigin
  kind: AssetKind
  blob: Blob
  name: string
  /**
   * How it was made, and anything already known about the file. Size, length
   * and poster given here are trusted and the file is not opened to find them.
   */
  meta?: Partial<AssetMade> & Partial<Described> & { createdAt?: number }
}

export interface AssetFilter {
  origin?: AssetOrigin | 'all'
  kind?: AssetKind | 'all'
  /** Matched against the name and the prompt, any case. */
  search?: string
}

export type AssetSort = 'newest' | 'oldest' | 'largest'

/** How much room this browser gives the site, in bytes. */
export interface Space {
  used: number
  quota: number
}

/** Why a file was not added. `code` is for code, `message` is for the person. */
export class LibraryError extends Error {
  readonly code: 'no-room' | 'unsupported' | 'empty' | 'write-failed' | 'not-found' | 'bad-name'
  constructor(code: LibraryError['code'], message: string) {
    super(message)
    this.name = 'LibraryError'
    this.code = code
  }
}
