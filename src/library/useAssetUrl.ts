import { useEffect, useState } from 'react'
import { assetUrl } from './store.ts'

/**
 * The object URL of a stored file, once it is wanted: a tile shows its small
 * poster and asks for the file itself only when it is needed. The library
 * makes one URL per file and takes it back when the file is deleted, so
 * nothing is revoked here. A file that cannot be read gives null.
 */
export function useAssetUrl(id: string | null, wanted = true): string | null {
  const [made, setMade] = useState<{ id: string; url: string } | null>(null)

  useEffect(() => {
    if (id === null || !wanted) return
    let current = true
    void assetUrl(id)
      .then((url) => {
        if (current && url) setMade({ id, url })
      })
      .catch(() => {})
    return () => {
      current = false
    }
  }, [id, wanted])

  return made !== null && made.id === id ? made.url : null
}
