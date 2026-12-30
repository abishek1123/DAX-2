import { Sparkles } from 'lucide-react'
import { useState } from 'react'
import { createPortal } from 'react-dom'
import { AssistantPanel } from './AssistantPanel'
import { demoAi } from './demo'
import { supabaseAi, type AiClient } from './client'
import { REMOTE, supabase } from '../../core/backend'

/** Real assistant on Supabase; the in-browser demo only when no server is configured. */
const ai: AiClient = REMOTE ? supabaseAi((name, opts) => supabase.functions.invoke(name, { body: opts.body as Record<string, unknown> })) : demoAi

/** Top bar button. */
export function AssistantButton() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button className="icon-btn" onClick={() => setOpen(true)} aria-label="Assistant" id="ai-btn" title="Assistant"><Sparkles size={19} /></button>
      {/* portal: the glass top bar's backdrop-filter would otherwise trap the fixed modal inside it */}
      {open && createPortal(<AssistantPanel ai={ai} onClose={() => setOpen(false)} />, document.body)}
    </>
  )
}
