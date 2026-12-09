import { describe, expect, it } from 'vitest'
import { appLink, render } from '../supabase/functions/send-emails/render'

const base = 'https://dax.example'
describe('emails', () => {
  it('links into the right screen', () => {
    expect(appLink(base, { communityId: 'c1', view: 'c:tasks', taskId: 't1' })).toBe('https://dax.example/?go=c%3Atasks&c=c1&task=t1')
    expect(appLink(base, undefined)).toBe(base)
  })
  it('renders a single notification, escaped', () => {
    const m = render({ id: '1', email: 'a@x.in', name: 'Asha Rao', kind: 'mention', subject: 'Kabir mentioned you in #general',
      payload: { text: 'Kabir <b>mentioned</b> you', link: { view: 'c:chat', communityId: 'c1' }, community: 'Robotics' } }, base)
    expect(m.subject).toBe('Kabir mentioned you in #general')
    expect(m.html).toContain('Hi Asha,')
    expect(m.html).toContain('Kabir &lt;b&gt;mentioned&lt;/b&gt; you')
    expect(m.html).toContain('?go=c%3Achat&amp;c=c1')
    expect(m.text).toContain('Kabir <b>mentioned</b> you')
  })
  it('renders the weekly digest with head summary, tasks and events', () => {
    const m = render({ id: '2', email: 'a@x.in', name: 'Aarav', kind: 'digest', subject: 'Your week on dax', payload: {
      clubs: [{ club: 'Robotics', requests: 2, review: 1, overdue: 0, new_members: 3, done_this_week: 5 }],
      tasks: [{ title: 'Sponsor deck', due: '2026-12-10', club: 'Robotics' }],
      events: [{ title: 'Build night', at: '2026-12-11T12:30:00Z', club: 'Robotics', place: 'TT lab' }],
      unread: 4,
    } }, base)
    expect(m.text).toContain("Robotics (you're head): 2 join requests, 1 task waiting for review, 3 new members, 5 done this week")
    expect(m.text).toContain('- Sponsor deck (Robotics, Thu, 10 Dec)')
    expect(m.text).toContain('Build night (Fri, 11 Dec, 6:00 pm)')
    expect(m.text).toContain('4 unread notifications')
    expect(m.html).not.toContain('overdue')
  })
})
