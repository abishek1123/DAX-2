import { Bell, BellOff, Mail, MonitorSmartphone } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useStore } from '../../core/store'
import { toast } from '../../shared/ui'
import { askDesktopPermission, desktopPermission, loadDesktopPermission, showDesktop } from './desktop'
import { GROUPS, prefsFor, useNotifyPrefs, type EmailMode } from './prefs'

const MODES: { key: EmailMode; label: string; hint: string }[] = [
  { key: 'instant', label: 'Right away', hint: 'At most one email per kind every 30 minutes' },
  { key: 'digest', label: 'Once a day', hint: 'One summary at 7 PM' },
  { key: 'off', label: 'Off', hint: 'No emails, not even the weekly digest' },
]

/** Profile section: email, weekly digest and desktop alerts. */
export function NotificationSettings() {
  const meId = useStore((s) => s.meId)!
  const communities = useStore((s) => s.communities)
  const memberships = useStore((s) => s.memberships)
  const p = useNotifyPrefs((s) => prefsFor(s.byUser, meId))
  const set = (v: Partial<typeof p>) => useNotifyPrefs.getState().set(meId, v)
  const [perm, setPerm] = useState(desktopPermission)
  useEffect(() => { void loadDesktopPermission().then(setPerm) }, [])
  const mine = communities.filter((c) => memberships.some((m) => m.communityId === c.id && m.userId === meId))

  const enableDesktop = async () => {
    const r = await askDesktopPermission()
    setPerm(r)
    if (r === 'granted') { set({ desktop: true }); toast('Desktop alerts are on') }
    else if (r === 'denied') toast('Your browser blocked alerts. Allow them in the site settings next to the address bar.', 'bad')
  }

  return (
    <section className="card glass" id="notify-settings">
      <h3 className="row"><Bell size={18} /> Notifications</h3>

      <div className="field"><span className="row" style={{ gap: 6 }}><Mail size={15} /> Email me</span>
        <div className="seg-row" role="radiogroup" aria-label="Email">
          {MODES.map((m) => (
            <button key={m.key} role="radio" aria-checked={p.email_mode === m.key} className={'chip' + (p.email_mode === m.key ? ' on' : '')} onClick={() => set({ email_mode: m.key })} title={m.hint}>{m.label}</button>
          ))}
        </div>
        <div className="faint">{MODES.find((m) => m.key === p.email_mode)!.hint}</div>
      </div>

      {p.email_mode !== 'off' && (
        <div className="notify-groups">
          {GROUPS.map((g) => {
            const on = p.email_groups.includes(g.key)
            return (
              <label key={g.key} className="notify-check">
                <input type="checkbox" checked={on} onChange={() => set({ email_groups: on ? p.email_groups.filter((x) => x !== g.key) : [...p.email_groups, g.key] })} />
                <div><div>{g.label}</div><div className="faint">{g.hint}</div></div>
              </label>
            )
          })}
          <label className="notify-check">
            <input type="checkbox" checked={p.weekly_digest} onChange={() => set({ weekly_digest: !p.weekly_digest })} />
            <div><div>Weekly digest</div><div className="faint">Monday 8 AM: what's due, what's coming up, and for heads, what needs the club</div></div>
          </label>
        </div>
      )}

      <div className="spread" style={{ gap: 12, flexWrap: 'wrap' }}>
        <div className="row" style={{ gap: 8 }}><MonitorSmartphone size={16} />
          <div><div>Desktop alerts</div><div className="faint">{
            perm === 'unsupported' ? 'This browser can\'t show them.'
              : perm === 'denied' ? 'Blocked in your browser\'s site settings.'
                : perm === 'granted' ? (p.desktop ? 'On while dax is in the background.' : 'Off.')
                  : 'Pop up on your computer while dax is in the background.'}</div></div>
        </div>
        {perm === 'granted'
          ? <div className="row" style={{ gap: 8 }}>
              <button className="btn sm" onClick={() => { if (!showDesktop('dax', 'This is how alerts will look.', undefined, 'test')) toast('Switch to another window to see it', 'info') }}>Test</button>
              <button className={'btn sm' + (p.desktop ? '' : ' primary')} onClick={() => set({ desktop: !p.desktop })}>{p.desktop ? 'Turn off' : 'Turn on'}</button>
            </div>
          : perm === 'default' && <button className="btn sm primary" onClick={enableDesktop} id="desktop-allow">Allow</button>}
      </div>

      {mine.length > 0 && (
        <div className="field"><span className="row" style={{ gap: 6 }}><BellOff size={15} /> Mute a club</span>
          <div className="chips">{mine.map((c) => {
            const muted = p.muted_communities.includes(c.id)
            return <button key={c.id} className={'chip' + (muted ? ' on' : '')} aria-pressed={muted} onClick={() => set({ muted_communities: muted ? p.muted_communities.filter((x) => x !== c.id) : [...p.muted_communities, c.id] })}>{c.name}</button>
          })}</div>
          <div className="faint">Muted clubs still show in the bell, but don't email you or pop up.</div>
        </div>
      )}
    </section>
  )
}
