/** Settings → Add-ons: switch domain tools on for this club. */
import { Puzzle } from 'lucide-react'
import { can, useStore } from '../../core/store'
import type { Addon, Community } from '../../core/types'
import { Switch, toast } from '../../shared/ui'
import { ADDONS, suggestedAddons } from './model'

export function AddonsCard({ c }: { c: Community }) {
  const canEdit = useStore((s) => can(s, c.id, s.meId, 'edit_community'))
  const on = c.addons ?? []
  const suggested = suggestedAddons(c.tags)
  const toggle = (k: Addon) => {
    const next = on.includes(k) ? on.filter((x) => x !== k) : [...on, k]
    useStore.getState().updateCommunity(c.id, { addons: next })
    toast(`${ADDONS.find((a) => a.key === k)!.label} ${on.includes(k) ? 'turned off' : 'turned on'}`)
  }
  return (
    <section className="card glass" id="addons-card">
      <div className="card-head"><h3 className="row"><Puzzle size={18} /> Add-ons</h3></div>
      <div className="list">
        {ADDONS.map((a) => (
          <div key={a.key} className="li">
            <div className="grow">
              <div className="li-title">{a.label}{suggested.includes(a.key) && !on.includes(a.key) && <span className="tag" style={{ marginLeft: 8 }}>Suggested</span>}</div>
              <div className="faint">{a.hint}</div>
            </div>
            <Switch on={on.includes(a.key)} disabled={!canEdit} label={a.label} onChange={() => toggle(a.key)} />
          </div>
        ))}
      </div>
      <div className="faint">Each add-on gets its own page in the sidebar. Turning one off hides it but keeps what's in it.</div>
    </section>
  )
}
