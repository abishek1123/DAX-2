import { useEffect, useState } from 'react'
import { fileUrl } from '../core/sync'

/**
 * A usable URL for a stored file. Offline files are data URLs and pass straight through;
 * files on the server are private, so they get a short-lived signed link.
 */
export function useFileUrl(content: string | undefined, download?: string): string | null {
  const direct = !content || !content.startsWith('sb:')
  const [url, setUrl] = useState<string | null>(direct ? content ?? null : null)
  useEffect(() => {
    if (!content || !content.startsWith('sb:')) { setUrl(content ?? null); return }
    let live = true
    fileUrl(content, download).then((u) => { if (live) setUrl(u) }, () => { if (live) setUrl(null) })
    return () => { live = false }
  }, [content, download])
  return url
}
