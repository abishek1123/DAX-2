import { Sparkles } from 'lucide-react'
import { useState } from 'react'
import { createPortal } from 'react-dom'
import { AssistantPanel } from './AssistantPanel'
import { demoAi } from './demo'

/** Top bar button. Swap demoAi for supabaseAi(supabase.functions.invoke) when the backend lands. */
export function AssistantButton() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button className="icon-btn" onClick={() => setOpen(true)} aria-label="Assistant" id="ai-btn" title="Assistant"><Sparkles size={19} /></button>
      {/* portal: the glass top bar's backdrop-filter would otherwise trap the fixed modal inside it */}
      {open && createPortal(<AssistantPanel ai={demoAi} onClose={() => setOpen(false)} />, document.body)}
    </>
  )
}
