export type ID = string

export type Perm =
  | 'assign_tasks'
  | 'manage_tasks'
  | 'remove_members'
  | 'approve_members'
  | 'manage_roles'
  | 'post_announcements'
  | 'pin_posts'
  | 'moderate_chat'
  | 'manage_channels'
  | 'manage_docs'
  | 'manage_events'
  | 'start_calls'
  | 'edit_community'

export type Privacy = 'heads' | 'friends' | 'everyone'

export interface User {
  id: ID
  name: string
  nickname: string
  email: string
  pass: string // hashed in the mock; real auth comes from Supabase later
  isAdmin?: boolean // dax team: reviews verification requests
  hue: number
  bio: string
  interests: string[]
  privacy: Privacy // who can see the real name
  languages: string[]
  age: number | null
  gender: string
  college: string
  year: string
  createdAt: number
}

export interface Role {
  id: ID
  name: string
  color: string
  rank: number // 0 = head (highest)
  perms: Perm[]
  locked?: boolean // head role cannot be deleted or stripped
}

export type ChannelKind = 'text' | 'voice'
export interface Channel {
  id: ID
  name: string
  kind: ChannelKind
  topic?: string
  headsOnly?: boolean // only people with post_announcements can write
  domainId?: ID | null
}

export interface Domain {
  id: ID
  name: string
  color: string
  description: string
}

export type VerifyStatus = 'none' | 'pending' | 'verified' | 'rejected'
export interface Verification {
  status: VerifyStatus
  institution: string
  officialName: string
  contact: string
  note: string
  requestedAt: number | null
  reviewedAt: number | null
  reason: string
}

export type CommunityKind = 'club' | 'hangout'
export type JoinPolicy = 'open' | 'approval'

/** One question a club asks everyone who applies. Answers become the member's club profile. */
export type QuestionKind = 'short' | 'long' | 'single' | 'multi' | 'number'
export interface JoinQuestion {
  id: ID
  label: string
  kind: QuestionKind
  options: string[] // for single / multi choice, set by the heads
  required: boolean
  hint?: string
}
export type Answers = Record<ID, string | string[]>

/** Domain add-ons a club can switch on: review queue (tech), gallery (design/photo), setlists (music). */
export type Addon = 'code_review' | 'portfolio' | 'setlists'

export interface Community {
  id: ID
  name: string
  kind: CommunityKind
  tagline: string
  description: string
  tags: string[]
  color: string
  joinPolicy: JoinPolicy
  inviteCode: string
  roles: Role[]
  channels: Channel[]
  folders: string[]
  domains: Domain[]
  verification: Verification
  avatar?: string | null // club picture (data URL)
  wallpaper?: string | null // 'p:<preset>' or an image data URL
  questions?: JoinQuestion[]
  addons?: Addon[] // domain add-ons switched on in Settings
  listed?: boolean // shows in Discover (default true)
  emailDomain?: string | null // e.g. vitstudent.ac.in: joiners need a confirmed email there
  memberCount?: number // from the server; locally we count memberships
  createdBy: ID
  createdAt: number
}

/** An invite link/code. It skips approval, so only people who approve members see or make them, and it expires. */
export interface Invite {
  code: string
  communityId: ID
  expiresAt: number
  maxUses: number | null
  uses: number
  createdBy: ID
}

export interface Membership {
  communityId: ID
  userId: ID
  roleId: ID
  alias: string // the member name used inside this community
  domainIds: ID[]
  joinedAt: number
  answers?: Answers // club profile, seen by the member and the people who approve members
  points?: number // kept by the server from awards
}

export interface JoinRequest {
  id: ID
  communityId: ID
  userId: ID
  note: string
  at: number
  answers?: Answers
  status?: 'pending' | 'declined'
  reason?: string
}

export type TaskStatus = 'todo' | 'doing' | 'review' | 'done'
export type Priority = 'low' | 'medium' | 'high'

export interface TaskComment {
  id: ID
  authorId: ID
  text: string
  at: number
  edited?: boolean
}

export interface FileRef {
  name: string
  mime: string
  size: number
  content: string // data URL while files live in the browser
}

export interface Submission {
  id: ID
  userId: ID
  note: string
  files: FileRef[]
  at: number
  status: 'pending' | 'approved' | 'changes'
  feedback: string
  reviewedBy: ID | null
}

export interface Award {
  id: ID
  userId: ID
  communityId: ID
  taskId: ID
  points: number
  at: number
}

export interface Task {
  id: ID
  communityId: ID
  title: string
  description: string
  status: TaskStatus
  priority: Priority
  assigneeIds: ID[]
  createdBy: ID
  due: string | null // yyyy-mm-dd
  labels: string[]
  checklist: { id: ID; text: string; done: boolean }[]
  comments: TaskComment[]
  domainId: ID | null
  points: number
  submissions: Submission[]
  createdAt: number
}

export interface Message {
  id: ID
  channelId: ID // community channel id, or dm:<a>:<b>
  authorId: ID
  text: string
  at: number
  reactions: Record<string, ID[]>
  edited?: boolean
  deleted?: boolean
  deletedBy?: ID | null
  files?: FileRef[]
  sticker?: string // sticker id
}

export interface PostComment {
  id: ID
  authorId: ID
  text: string
  at: number
}

export interface Post {
  id: ID
  communityId: ID
  authorId: ID
  kind: 'post' | 'announcement'
  text: string
  at: number
  likes: ID[]
  comments: PostComment[]
  pinned: boolean
  images?: string[]
  poll?: { options: { id: ID; text: string; votes: ID[] }[] }
  edited?: boolean
  reads?: { userId: ID; at: number; ack: boolean }[] // announcement read receipts
  readCount?: number
}

export interface Doc {
  id: ID
  communityId: ID
  name: string
  folder: string
  kind: 'note' | 'file' | 'link'
  mime: string
  size: number
  content: string // note text, data URL for files, URL for links
  uploadedBy: ID
  domainId: ID | null
  at: number
}

export interface ClubEvent {
  id: ID
  communityId: ID
  title: string
  description: string
  start: number
  end?: number | null
  place: string
  capacity?: number | null
  going: ID[]
  attended?: ID[] // checked in at the venue
  checkinCode?: string // organisers only
  createdBy: ID
}

export interface Notice {
  id: ID
  userId: ID
  text: string
  at: number
  read: boolean
  kind?: string
  link?: { communityId?: ID; view?: string; taskId?: ID; postId?: ID; eventId?: ID; channelId?: ID; dm?: ID }
}

export interface FriendRequest {
  id: ID
  from: ID
  to: ID
  at: number
}

export type View =
  | 'home'
  | 'mytasks'
  | 'friends'
  | 'discover'
  | 'profile'
  | 'review'
  | 'c:about'
  | 'c:posts'
  | 'c:tasks'
  | 'c:chat'
  | 'c:calls'
  | 'c:docs'
  | 'c:events'
  | 'c:budget'
  | 'c:recruit'
  | 'c:reviews'
  | 'c:gallery'
  | 'c:setlists'
  | 'c:members'
  | 'c:settings'

export type Screen = 'login' | 'register' | 'onboarding' | 'app' | 'reset' | 'loading'
