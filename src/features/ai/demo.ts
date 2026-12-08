/** Demo answers built from the local store, no AI involved. Lets the assistant screens be tried before go-live. */
import { useStore } from '../../core/store'
import type { AiClient, Summary } from './client'

const wait = () => new Promise((r) => setTimeout(r, 450))
const alias = (cid: string, uid: string) => {
  const s = useStore.getState()
  return s.memberships.find((m) => m.communityId === cid && m.userId === uid)?.alias ?? s.users.find((u) => u.id === uid)?.nickname ?? 'Someone'
}

export const demoAi: AiClient = {
  demo: true,
  async summarize(cid, channelId) {
    await wait()
    const s = useStore.getState()
    const msgs = s.messages.filter((m) => m.channelId === channelId && !m.deleted && m.text.trim()).sort((a, b) => a.at - b.at).slice(-60)
    if (msgs.length < 3) throw new Error('There isn\'t enough chat to summarise yet.')
    const people = [...new Set(msgs.map((m) => alias(cid, m.authorId)))]
    const actions = msgs.filter((m) => /\b(i'll|i will|will do|on it|by (mon|tue|wed|thu|fri|sat|sun|tomorrow|tonight))/i.test(m.text))
    const questions = msgs.filter((m) => m.text.trim().endsWith('?')).slice(-3)
    const summary: Summary = {
      summary: `${msgs.length} recent messages from ${people.slice(0, 4).join(', ')}${people.length > 4 ? ` and ${people.length - 4} more` : ''}. Demo summary: the real assistant writes this once the backend is live.`,
      decisions: [],
      action_items: actions.slice(-5).map((m) => ({ who: alias(cid, m.authorId), what: m.text.slice(0, 120), when: '' })),
      open_questions: questions.map((m) => m.text.slice(0, 140)),
    }
    return { summary, covered: msgs.length }
  },
  async draft(cid, notes, tone) {
    await wait()
    const club = useStore.getState().communities.find((c) => c.id === cid)?.name ?? ''
    const lines = notes.split(/\n+/).map((l) => l.trim()).filter(Boolean)
    const head = tone === 'hype' ? `🚀 ${lines[0] ?? 'Big news'}!` : tone === 'formal' ? `Notice: ${lines[0] ?? ''}` : `Hey ${club}! ${lines[0] ?? ''}`
    return [head, '', ...lines.slice(1).map((l) => `• ${l}`), '', '(Demo draft: the real assistant rewrites your notes once the backend is live.)'].join('\n')
  },
  async ask() {
    await wait()
    const s = useStore.getState()
    const today = new Date().toISOString().slice(0, 10)
    const week = new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10)
    const mine = s.tasks.filter((t) => t.assigneeIds.includes(s.meId!) && t.status !== 'done' && t.due && t.due <= week).sort((a, b) => a.due!.localeCompare(b.due!))
    const clubs = new Set(s.memberships.filter((m) => m.userId === s.meId).map((m) => m.communityId))
    const events = s.events.filter((e) => clubs.has(e.communityId) && e.start > Date.now() && e.start < Date.now() + 7 * 864e5).sort((a, b) => a.start - b.start)
    const club = (id: string) => s.communities.find((c) => c.id === id)?.name ?? ''
    const out = [
      mine.length ? 'Due this week:' : 'Nothing of yours is due this week.',
      ...mine.map((t) => `• ${t.title} (${club(t.communityId)}), due ${t.due! < today ? 'already, overdue' : new Date(t.due! + 'T12:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}`),
      ...(events.length ? ['', 'Coming up:', ...events.map((e) => `• ${e.title} (${club(e.communityId)}), ${new Date(e.start).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' })}`)] : []),
    ]
    return out.join('\n')
  },
}
