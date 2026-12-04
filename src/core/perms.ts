import type { Perm, Role } from './types'

export const PERMS: { key: Perm; label: string; hint: string }[] = [
  { key: 'assign_tasks', label: 'Assign tasks', hint: 'Create tasks and assign them to members' },
  { key: 'manage_tasks', label: 'Manage all tasks', hint: 'Edit, move or delete anyone\'s tasks' },
  { key: 'approve_members', label: 'Approve join requests', hint: 'Let new people in' },
  { key: 'remove_members', label: 'Remove members', hint: 'Kick someone from the community' },
  { key: 'manage_roles', label: 'Manage roles', hint: 'Change roles and what each role can do' },
  { key: 'post_announcements', label: 'Post announcements', hint: 'Write in announcement channels and post announcements' },
  { key: 'pin_posts', label: 'Pin and remove posts', hint: 'Pin posts to the top or remove them' },
  { key: 'manage_channels', label: 'Manage channels', hint: 'Create and delete chat and call channels' },
  { key: 'manage_docs', label: 'Manage documents', hint: 'Delete anyone\'s files and create folders' },
  { key: 'manage_events', label: 'Manage events', hint: 'Create and cancel events' },
  { key: 'start_calls', label: 'Start calls', hint: 'Open a call channel' },
  { key: 'edit_community', label: 'Edit community', hint: 'Change name, description, colour and join rules' },
]

export const ALL_PERMS: Perm[] = PERMS.map((p) => p.key)

export function defaultRoles(kind: 'club' | 'hangout'): Role[] {
  return [
    { id: 'head', name: kind === 'club' ? 'Head' : 'Owner', color: '#f5b544', rank: 0, perms: [...ALL_PERMS], locked: true },
    {
      id: 'core',
      name: kind === 'club' ? 'Senior core' : 'Moderator',
      color: '#6ea8ff',
      rank: 1,
      perms: ['assign_tasks', 'manage_tasks', 'approve_members', 'post_announcements', 'pin_posts', 'manage_docs', 'manage_events', 'start_calls'],
    },
    ...(kind === 'club' ? [{ id: 'junior', name: 'Junior core', color: '#5ec9a8', rank: 2, perms: ['assign_tasks', 'manage_docs', 'manage_events', 'start_calls'] as Perm[] }] : []),
    { id: 'member', name: 'Member', color: '#9aa4b2', rank: kind === 'club' ? 3 : 2, perms: ['start_calls'] },
  ]
}
