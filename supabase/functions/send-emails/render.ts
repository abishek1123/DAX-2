/**
 * Turns an email_outbox row into a subject + HTML + text email. Pure: no Deno or Node APIs, so it is unit tested
 * with vitest (tests/emails.test.ts) and imported by the edge function as is.
 */

export interface OutboxRow {
  id: string
  email: string
  name: string
  kind: string
  subject: string
  payload: Record<string, unknown>
}
export interface Rendered { subject: string; html: string; text: string }

type Link = { communityId?: string; view?: string; taskId?: string } | undefined
type Task = { title: string; due: string | null; club: string }
type Ev = { title: string; at: string; club: string; place: string }
type Club = { club: string; requests: number; review: number; overdue: number; new_members: number; done_this_week: number }
type Item = { text: string; link?: Link; at: string }

const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`

/** Deep link into the app. The app reads ?go= on load (community, view, task). */
export function appLink(base: string, link: Link) {
  if (!link?.view) return base
  const q = new URLSearchParams({ go: link.view })
  if (link.communityId) q.set('c', link.communityId)
  if (link.taskId) q.set('task', link.taskId)
  return `${base}/?${q}`
}

const day = (iso: string, tz: string) => new Date(iso).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: tz })
const time = (iso: string, tz: string) => new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: tz })

function shell(title: string, body: string, base: string, first: string) {
  // inline styles only: email clients drop <style> blocks. Light cream + brown, the app's day palette.
  return `<!DOCTYPE html><html><body style="margin:0;background:#F4EBE2;font-family:Segoe UI,Arial,sans-serif;color:#431F0E">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:24px 12px"><tr><td align="center">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fffaf5;border-radius:16px;border:1px solid #e6d6c6">
<tr><td style="padding:24px 28px 8px"><div style="font-weight:800;font-size:20px;letter-spacing:.5px">dax</div></td></tr>
<tr><td style="padding:4px 28px 24px;font-size:15px;line-height:1.5">
<p style="margin:0 0 12px">Hi ${esc(first)},</p>
<h2 style="font-size:18px;margin:0 0 12px">${esc(title)}</h2>
${body}
<p style="margin:24px 0 0"><a href="${esc(base)}" style="background:#431F0E;color:#F4EBE2;text-decoration:none;padding:10px 18px;border-radius:10px;font-weight:600;display:inline-block">Open dax</a></p>
</td></tr>
<tr><td style="padding:14px 28px;border-top:1px solid #e6d6c6;font-size:12px;color:#8a6a58">You get this because of your notification settings. Change them in dax under Profile, Notifications.</td></tr>
</table></td></tr></table></body></html>`
}

const list = (items: string[]) => items.length ? `<ul style="padding-left:18px;margin:4px 0 14px">${items.map((i) => `<li style="margin:3px 0">${i}</li>`).join('')}</ul>` : ''

export function render(row: OutboxRow, base: string, tz = 'Asia/Kolkata'): Rendered {
  const first = (row.name || 'there').split(/\s+/)[0]
  const p = row.payload

  if (row.kind === 'digest') {
    const tasks = (p.tasks as Task[]) ?? []
    const events = (p.events as Ev[]) ?? []
    const clubs = (p.clubs as Club[]) ?? []
    const unread = Number(p.unread ?? 0)
    const parts: string[] = []
    const txt: string[] = []
    for (const c of clubs) {
      const bits = [
        c.requests && plural(c.requests, 'join request'), c.review && `${plural(c.review, 'task')} waiting for review`,
        c.overdue && `${plural(c.overdue, 'task')} overdue`, c.new_members && plural(c.new_members, 'new member'),
        `${c.done_this_week} done this week`,
      ].filter(Boolean) as string[]
      parts.push(`<p style="margin:0 0 4px"><b>${esc(c.club)}</b> (you're head)</p>${list(bits.map(esc))}`)
      txt.push(`${c.club} (you're head): ${bits.join(', ')}`)
    }
    if (tasks.length) {
      parts.push(`<p style="margin:0 0 4px"><b>Due this week</b></p>${list(tasks.map((t) => `${esc(t.title)} <span style="color:#8a6a58">· ${esc(t.club)}${t.due ? ` · ${esc(day(t.due + 'T12:00:00Z', tz))}` : ''}</span>`))}`)
      txt.push('Due this week:', ...tasks.map((t) => `- ${t.title} (${t.club}${t.due ? `, ${day(t.due + 'T12:00:00Z', tz)}` : ''})`))
    }
    if (events.length) {
      parts.push(`<p style="margin:0 0 4px"><b>Coming up</b></p>${list(events.map((e) => `${esc(e.title)} <span style="color:#8a6a58">· ${esc(day(e.at, tz))}, ${esc(time(e.at, tz))}${e.place ? ` · ${esc(e.place)}` : ''}</span>`))}`)
      txt.push('Coming up:', ...events.map((e) => `- ${e.title} (${day(e.at, tz)}, ${time(e.at, tz)})`))
    }
    if (unread) { parts.push(`<p>You have ${plural(unread, 'unread notification')}.</p>`); txt.push(`You have ${plural(unread, 'unread notification')}.`) }
    return { subject: 'Your week on dax', html: shell('Your week', parts.join(''), base, first), text: `Hi ${first},\n\n${txt.join('\n')}\n\n${base}` }
  }

  if (row.kind === 'daily') {
    const items = ((p.items as Item[]) ?? []).slice(0, 15)
    return {
      subject: row.subject,
      html: shell(row.subject, list(items.map((i) => `<a href="${esc(appLink(base, i.link))}" style="color:#431F0E">${esc(i.text)}</a>`)), base, first),
      text: `Hi ${first},\n\n${items.map((i) => `- ${i.text}`).join('\n')}\n\n${base}`,
    }
  }

  // single notification
  const href = appLink(base, p.link as Link)
  const club = p.community ? `<p style="margin:0;color:#8a6a58">${esc(p.community)}</p>` : ''
  return {
    subject: row.subject,
    html: shell(String(p.text ?? row.subject), `${club}<p style="margin:12px 0 0"><a href="${esc(href)}" style="color:#431F0E;font-weight:600">See it in dax</a></p>`, base, first),
    text: `Hi ${first},\n\n${p.text ?? row.subject}\n\n${href}`,
  }
}
