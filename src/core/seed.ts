import { defaultRoles } from './perms'
import { defaultQuestions } from './questions'
import type { Answers, Award, ClubEvent, Community, Doc, Domain, Verification, FriendRequest, JoinRequest, Membership, Message, Notice, Post, Task, User } from './types'
import { addDays } from './util'

export const DEMO_PASS_HASH = 'ed30ceaae3215468c80ad367ac52266e6d83c5a8197abd253e471f5fb8128a99' // "demo1234"
export const DEMO_LOGIN = { id: 'aarav', pass: 'demo1234' }
export const ADMIN_PASS_HASH = 'b7938eb2c2e778aa759d084bb8c73811859cc07e0a14c1435d3ae49da542e9e3' // "admin1234"

export const noVerification = (): Verification => ({ status: 'none', institution: '', officialName: '', contact: '', note: '', requestedAt: null, reviewedAt: null, reason: '' })

/** Base topics. The full list also includes every topic a community has added, see allInterests(). */

export const INTERESTS = [
  'Robotics', 'Coding', 'AI / ML', 'Photography', 'Film', 'Music', 'Dance', 'Debate', 'Writing',
  'Art', 'Design', 'Gaming', 'Startups', 'Sports', 'Social impact', 'Quizzing',
]

/** Every topic on offer: the base list plus any topic a community has added. Grows as communities are created. */
export function allInterests(communities: { tags: string[] }[]) {
  const seen = new Map<string, string>()
  for (const t of [...INTERESTS, ...communities.flatMap((c) => c.tags)]) {
    const k = t.trim().toLowerCase()
    if (k && !seen.has(k)) seen.set(k, t.trim())
  }
  return [...seen.values()]
}

export const LANGUAGES = ['English', 'Hindi', 'Tamil', 'Telugu', 'Malayalam', 'Kannada', 'Bengali', 'Marathi', 'Gujarati', 'Urdu']

export interface SeedState {
  users: User[]
  communities: Community[]
  memberships: Membership[]
  joinRequests: JoinRequest[]
  tasks: Task[]
  messages: Message[]
  posts: Post[]
  docs: Doc[]
  events: ClubEvent[]
  notices: Notice[]
  friends: [string, string][]
  friendRequests: FriendRequest[]
  awards: Award[]
}

const H = 3600_000
const M = 60_000
const D = 24 * H

export function makeSeed(now = Date.now()): SeedState {
  const u = (id: string, name: string, nickname: string, hue: number, interests: string[], bio = '', daysAgo = 60): User => ({
    id, name, nickname, email: `${nickname.replace(/\./g, '')}@example.com`, pass: DEMO_PASS_HASH, hue, bio, interests,
    privacy: 'friends', languages: ['English', 'Tamil'], age: 20, gender: '', college: 'VIT Vellore', year: '3rd year', createdAt: now - daysAgo * D,
  })
  const users: User[] = [
    u('aarav', 'Aarav Menon', 'aarav', 210, ['Robotics', 'Coding', 'Photography'], 'Third year ECE. Builds line followers for fun.'),
    u('diya', 'Diya Raghavan', 'diya.r', 330, ['Robotics', 'Design', 'Art'], 'Mech design lead. CAD all day.'),
    u('kabir', 'Kabir Shah', 'kabir', 30, ['Coding', 'AI / ML', 'Gaming'], 'Firmware and bad puns.'),
    u('meera', 'Meera Iyer', 'meera_i', 280, ['Photography', 'Film', 'Writing']),
    u('rohan', 'Rohan Pillai', 'rohanp', 160, ['Robotics', 'Sports']),
    u('ananya', 'Ananya Gupta', 'ananya', 0, ['Debate', 'Writing', 'Quizzing'], 'Debate society president.'),
    u('vikram', 'Vikram Nair', 'vik', 120, ['Music', 'Coding']),
    u('sara', 'Sara Thomas', 'sarat', 190, ['Photography', 'Art', 'Design']),
    u('arjun', 'Arjun Reddy', 'arjun.r', 45, ['Gaming', 'Coding']),
    u('ishita', 'Ishita Bose', 'ishi', 300, ['Music', 'Dance']),
    u('nikhil', 'Nikhil Varma', 'nikhilv', 95, ['Startups', 'Coding', 'AI / ML']),
    u('tanvi', 'Tanvi Kulkarni', 'tanvi', 350, ['Art', 'Design', 'Film']),
    u('farhan', 'Farhan Ali', 'farhan', 15, ['Robotics', 'AI / ML']),
    u('priya', 'Priya Sundaram', 'priya.s', 260, ['Social impact', 'Writing', 'Debate']),
    { ...u('dax', 'dax team', 'dax_team', 225, [], 'Reviews verification requests from clubs.'), pass: ADMIN_PASS_HASH, isAdmin: true, email: 'team@dax.example.com' },
  ]
  const dom = (id: string, name: string, color: string, description: string): Domain => ({ id, name, color, description })
  const verified = (institution: string, officialName: string, daysAgo: number): Verification => ({
    status: 'verified', institution, officialName, contact: '', note: '', requestedAt: now - (daysAgo + 2) * D, reviewedAt: now - daysAgo * D, reason: '',
  })

  const C = (c: Partial<Community> & Pick<Community, 'id' | 'name' | 'kind' | 'tagline' | 'color' | 'tags' | 'createdBy'>): Community => ({
    description: '', joinPolicy: c.kind === 'club' ? 'approval' : 'open', inviteCode: c.id.slice(0, 3).toUpperCase() + '7K2',
    roles: defaultRoles(c.kind), folders: ['General'], domains: [], verification: noVerification(), createdAt: now - 200 * D,
    channels: [
      { id: c.id + '-ann', name: 'announcements', kind: 'text', topic: 'Only heads and core can post here', headsOnly: true },
      { id: c.id + '-gen', name: 'general', kind: 'text', topic: 'Anything goes' },
      { id: c.id + '-v1', name: 'Lounge', kind: 'voice' },
    ],
    ...c,
  })

  const communities: Community[] = [
    C({ id: 'robotics', name: 'VIT Robotics Club', kind: 'club', color: '#4f8cff', tags: ['Robotics', 'Coding', 'AI / ML'], createdBy: 'aarav', addons: ['code_review'],
      tagline: 'We build robots that (mostly) work.',
      description: 'Line followers, rovers and the annual combat bot. Weekly build nights in TT 4th floor lab.',
      folders: ['General', 'Meeting notes', 'Designs', 'Finance'],
      verification: verified('VIT Vellore', 'Robotics Club, VIT Vellore', 120),
      domains: [
        dom('mech', 'Mechanical', '#f59e0b', 'Chassis, CAD and fabrication.'),
        dom('elec', 'Electronics', '#22c55e', 'Power, motors and PCBs.'),
        dom('fw', 'Firmware', '#a78bfa', 'Code on the robots: ESP32, ROS, PID.'),
        dom('outreach', 'Outreach', '#f472b6', 'Recruitment, sponsors and social media.'),
      ],
      channels: [
        { id: 'robotics-ann', name: 'announcements', kind: 'text', topic: 'Only heads and core can post here', headsOnly: true },
        { id: 'robotics-gen', name: 'general', kind: 'text', topic: 'Club chatter' },
        { id: 'robotics-mech', name: 'mech-team', kind: 'text', topic: 'Chassis, CAD and 3D prints', domainId: 'mech' },
        { id: 'robotics-code', name: 'firmware', kind: 'text', topic: 'ESP32, ROS and pain', domainId: 'fw' },
        { id: 'robotics-elec', name: 'power-lab', kind: 'text', topic: 'Batteries, ESCs and PCBs', domainId: 'elec' },
        { id: 'robotics-out', name: 'outreach', kind: 'text', topic: 'Posters, sponsors and socials', domainId: 'outreach' },
        { id: 'robotics-v1', name: 'Build night', kind: 'voice' },
        { id: 'robotics-v2', name: 'Core sync', kind: 'voice' },
      ] }),
    C({ id: 'photo', name: 'Shutterbugs', kind: 'club', color: '#ff7a59', tags: ['Photography', 'Film', 'Art'], createdBy: 'meera', addons: ['portfolio'],
      tagline: 'The photography club of VIT.', description: 'Photo walks every Sunday, editing workshops and the Riviera coverage team.', verification: verified('VIT Vellore', 'Photography Club, VIT Vellore', 90) }),
    C({ id: 'debate', name: 'Debate Society', kind: 'club', color: '#a78bfa', tags: ['Debate', 'Writing', 'Quizzing'], createdBy: 'ananya',
      tagline: 'Argue better.', description: 'British Parliamentary practice twice a week and inter-college tournaments.', verification: verified('VIT Vellore', 'Debate Society, VIT Vellore', 60) }),
    C({ id: 'riff', name: 'Riff Music Club', kind: 'club', color: '#22c55e', tags: ['Music', 'Dance'], createdBy: 'ishita', addons: ['setlists'], joinPolicy: 'open',
      tagline: 'Jam room, open mics, band nights.', description: 'Bring an instrument or just your voice. Jam room bookings happen here.',
      verification: { ...noVerification(), status: 'pending', institution: 'VIT Vellore', officialName: 'Music Club, VIT Vellore', contact: 'ishita (club head)', note: 'We are the official music club under the Office of Students Welfare.', requestedAt: now - 20 * H } }),
    C({ id: 'arts', name: 'Fine Arts Club', kind: 'club', color: '#f5b544', tags: ['Art', 'Design'], createdBy: 'tanvi',
      tagline: 'Murals, sketches and late-night canvases.', description: 'Live sketching, mural projects around campus and an annual exhibition.' }),
    C({ id: 'ecell', name: 'E-Cell VIT', kind: 'club', color: '#14b8a6', tags: ['Startups', 'AI / ML', 'Coding'], createdBy: 'nikhil',
      tagline: 'Ideas to companies.', description: 'Founder talks, pitch nights and a pre-incubation program.', verification: verified('VIT Vellore', 'Entrepreneurship Cell, VIT Vellore', 30) }),
    C({ id: 'coders', name: 'Late-night Coders', kind: 'hangout', color: '#f472b6', tags: ['Coding', 'AI / ML', 'Gaming'], createdBy: 'kabir', addons: ['code_review'],
      tagline: 'Leetcode at 2am. Vibes.', description: 'An open hangout for anyone who codes after midnight.',
      domains: [
        dom('ml', 'ML', '#22c55e', 'Models, Kaggle and paper reading.'),
        dom('ai', 'AI', '#a78bfa', 'LLMs, agents and prompts.'),
        dom('dev', 'Development', '#4f8cff', 'Web, apps and side projects.'),
        dom('fin', 'Finance', '#f59e0b', 'Fintech, quant and markets.'),
      ],
      channels: [
        { id: 'coders-ann', name: 'announcements', kind: 'text', headsOnly: true, topic: 'Owner and mods only' },
        { id: 'coders-gen', name: 'general', kind: 'text', topic: 'Talk code, or not' },
        { id: 'coders-help', name: 'help-me', kind: 'text', topic: 'Stuck? Paste the error' },
        { id: 'coders-ml', name: 'ml-papers', kind: 'text', topic: 'One paper a week', domainId: 'ml' },
        { id: 'coders-ai', name: 'llm-lab', kind: 'text', topic: 'Prompts, agents, evals', domainId: 'ai' },
        { id: 'coders-dev', name: 'ship-it', kind: 'text', topic: 'Show what you built', domainId: 'dev' },
        { id: 'coders-fin', name: 'markets', kind: 'text', topic: 'Charts and quant', domainId: 'fin' },
        { id: 'coders-v1', name: 'Pair programming', kind: 'voice' },
      ] }),
    C({ id: 'lounge', name: 'Midnight Gaming Lounge', kind: 'hangout', color: '#ef4444', tags: ['Gaming'], createdBy: 'arjun',
      tagline: 'Squad up after classes.', description: 'Find a team, plan LAN nights and argue about tier lists.' }),
  ]

  const mem = (communityId: string, userId: string, roleId: string, alias: string, d = 90, domainIds: string[] = []): Membership => ({ communityId, userId, roleId, alias, domainIds, joinedAt: now - d * D })
  const memberships: Membership[] = [
    mem('robotics', 'aarav', 'head', 'Aarav (Head)', 400, ['outreach', 'elec']), mem('robotics', 'diya', 'core', 'Diya', 300, ['mech']), mem('robotics', 'kabir', 'core', 'Kabir', 250, ['fw']),
    mem('robotics', 'rohan', 'junior', 'Rohan', 90, ['elec', 'fw']), mem('robotics', 'farhan', 'member', 'Farhan', 40, ['outreach']), mem('robotics', 'nikhil', 'member', 'Nikhil', 20, ['mech']),
    mem('photo', 'meera', 'head', 'Meera'), mem('photo', 'sara', 'core', 'Sara'), mem('photo', 'aarav', 'member', 'aarav.clicks'), mem('photo', 'tanvi', 'junior', 'Tanvi'),
    mem('debate', 'ananya', 'head', 'Ananya'), mem('debate', 'priya', 'core', 'Priya'),
    mem('riff', 'ishita', 'head', 'Ishi'), mem('riff', 'vikram', 'core', 'Vik'),
    mem('arts', 'tanvi', 'head', 'Tanvi'), mem('arts', 'sara', 'member', 'Sara'), mem('arts', 'diya', 'member', 'Diya'),
    mem('ecell', 'nikhil', 'head', 'Nikhil'), mem('ecell', 'kabir', 'member', 'Kabir'),
    mem('coders', 'kabir', 'head', 'segfault', 120, ['ai', 'dev']), mem('coders', 'aarav', 'member', 'byte_aarav', 60, ['ml']), mem('coders', 'arjun', 'core', 'arjun_dev', 90, ['dev']),
    mem('coders', 'vikram', 'member', 'vik404', 90, ['dev']), mem('coders', 'nikhil', 'member', 'nikhil.exe', 90, ['fin', 'ai']),
    mem('lounge', 'arjun', 'head', 'ArjunGG'), mem('lounge', 'kabir', 'member', 'kab'),
  ]

  // join questions: every community starts with the default set, with skills to match the club
  const SKILLS: Record<string, string[]> = {
    robotics: ['CAD / SolidWorks', 'Electronics', 'Embedded C', 'Python', 'ROS', '3D printing', 'Fabrication', 'Graphic design', 'Writing', 'Sponsorship'],
    photo: ['Photography', 'Video editing', 'Lightroom', 'Drone flying', 'Writing', 'Graphic design'],
    debate: ['Public speaking', 'Research', 'Writing', 'Quizzing', 'Event management'],
    riff: ['Vocals', 'Guitar', 'Keys', 'Drums', 'Dance', 'Sound engineering'],
    arts: ['Sketching', 'Painting', 'Digital art', 'Calligraphy', 'Crafts', 'Graphic design'],
    ecell: ['Pitching', 'Finance', 'Marketing', 'Programming', 'Design', 'Event management'],
  }
  for (const c of communities) c.questions = defaultQuestions(c.kind, SKILLS[c.id])
  const prof = (year: string, branch: string, reg: string, stay: 'Hosteller' | 'Day scholar', room: string, skills: string[], free: string[], hours: string, why: string): Answers => ({
    q_year: year, q_branch: branch, q_reg: reg, q_stay: stay, ...(room ? { q_room: room } : {}), q_skills: skills, q_free: free, q_hours: hours, q_why: why,
  })
  const PROFILES: Record<string, Answers> = {
    'robotics:aarav': prof('3rd year', 'B.Tech ECE', '22BEC1042', 'Hosteller', 'Q-block 512', ['Electronics', 'Embedded C', 'Python'], ['Weekday evenings', 'Saturday'], '10', 'Started the club, still here for the robots.'),
    'robotics:diya': prof('3rd year', 'B.Tech Mechanical', '22BME0311', 'Hosteller', 'G-block 208', ['CAD / SolidWorks', 'Fabrication', '3D printing'], ['Weekday evenings', 'Sunday'], '8', 'I want to build the combat bot chassis.'),
    'robotics:kabir': prof('3rd year', 'B.Tech CSE', '22BCE2210', 'Day scholar', '', ['Embedded C', 'Python', 'ROS'], ['Weekday nights', 'Saturday', 'Sunday'], '6', 'Firmware is fun when it works.'),
    'robotics:rohan': prof('2nd year', 'B.Tech EEE', '23BEE0412', 'Hosteller', 'K-block 114', ['Electronics', 'Fabrication'], ['Weekday evenings', 'Saturday'], '6', 'Want to learn PCB design.'),
    'robotics:farhan': prof('2nd year', 'B.Des', '23BDS0055', 'Day scholar', '', ['Graphic design', 'Writing', 'Sponsorship'], ['Saturday', 'Sunday'], '4', 'Posters and sponsors, I got you.'),
    'robotics:nikhil': prof('4th year', 'B.Tech CSE', '21BCE0990', 'Hosteller', 'Q-block 307', ['Python', 'Sponsorship'], ['Weekday nights'], '3', 'Helping out with the mech team in my final year.'),
  }
  for (const m of memberships) { const a = PROFILES[m.communityId + ':' + m.userId]; if (a) m.answers = a }
  const joinRequests: JoinRequest[] = [
    { id: 'jr1', communityId: 'robotics', userId: 'sara', note: 'Want to help with the design side of the combat bot.', at: now - 5 * H,
      answers: prof('2nd year', 'B.Des Industrial', '23BDS0102', 'Hosteller', 'G-block 415', ['CAD / SolidWorks', 'Graphic design', '3D printing'], ['Weekday evenings', 'Sunday'], '6', 'I design products and want to see one fight.') },
    { id: 'jr2', communityId: 'robotics', userId: 'priya', note: 'First year, no experience but really keen to learn.', at: now - 26 * H,
      answers: prof('1st year', 'B.Tech ECE', '24BEC0877', 'Day scholar', '', ['Python', 'Writing'], ['Weekday evenings', 'Saturday', 'Sunday'], '8', 'Robots look fun and I learn fast.') },
  ]

  const t = (id: string, communityId: string, title: string, status: Task['status'], priority: Task['priority'], assigneeIds: string[], due: number | null, labels: string[], extra: Partial<Task> = {}): Task => ({
    id, communityId, title, description: '', status, priority, assigneeIds, createdBy: 'aarav', due: due === null ? null : addDays(due), labels,
    checklist: [], comments: [], domainId: null, points: priority === 'high' ? 30 : priority === 'medium' ? 20 : 10, submissions: [], createdAt: now - 3 * D, ...extra,
  })
  const tasks: Task[] = [
    t('t1', 'robotics', 'Finalise chassis CAD for combat bot', 'doing', 'high', ['diya'], 2, ['Mech'], {
      description: 'Weight limit is 8 kg. Keep the weapon mount modular so we can swap the spinner.',
      checklist: [{ id: 'c1', text: 'Base plate', done: true }, { id: 'c2', text: 'Weapon mount', done: false }, { id: 'c3', text: 'Battery bay', done: false }],
      comments: [{ id: 'tc1', authorId: 'diya', text: 'Base plate done, uploading the STEP file to Designs.', at: now - 4 * H }] }),
    t('t2', 'robotics', 'Order ESC and brushless motors', 'todo', 'high', ['aarav'], 1, ['Finance'], { description: 'Get two quotes. Budget sheet is in Finance.' }),
    t('t3', 'robotics', 'Flash new firmware on line follower', 'review', 'medium', ['kabir'], 0, ['Firmware']),
    t('t4', 'robotics', 'Book TT lab for Saturday build night', 'done', 'low', ['rohan'], -1, ['Ops']),
    t('t5', 'robotics', 'Write recruitment post for first years', 'todo', 'medium', ['farhan', 'aarav'], 5, ['Outreach']),
    t('t6', 'robotics', 'PID tuning on the rover', 'doing', 'medium', ['kabir', 'rohan'], 4, ['Firmware']),
    t('t7', 'robotics', 'Inventory of sensors in the cupboard', 'todo', 'low', ['nikhil'], 9, ['Ops']),
    t('t8', 'robotics', 'Sponsor deck for Riviera', 'review', 'high', ['aarav'], 3, ['Outreach'], { createdBy: 'diya' }),
    t('t9', 'photo', 'Edit Sunday photo walk set', 'doing', 'medium', ['aarav'], 2, ['Editing'], { createdBy: 'meera' }),
    t('t10', 'photo', 'Plan Riviera coverage roster', 'todo', 'high', ['sara'], 6, ['Events'], { createdBy: 'meera' }),
    t('t11', 'coders', 'Set up weekly contest bot', 'todo', 'low', ['arjun'], 7, ['Bot'], { createdBy: 'kabir' }),
    t('t12', 'robotics', 'Wire the power distribution board', 'todo', 'medium', ['aarav', 'rohan'], 6, ['Power'], { createdBy: 'diya' }),
    t('t13', 'coders', 'Summarise the attention paper for #ml-papers', 'doing', 'low', ['aarav'], 4, ['Reading'], { createdBy: 'kabir' }),
  ]
  const taskDomain: Record<string, string> = { t1: 'mech', t2: 'elec', t3: 'fw', t5: 'outreach', t6: 'fw', t7: 'mech', t8: 'outreach', t12: 'elec', t13: 'ml', t11: 'dev' }
  for (const tk of tasks) tk.domainId = taskDomain[tk.id] ?? null
  const sampleFile = (name: string, text: string) => ({ name, mime: 'text/plain', size: text.length, content: 'data:text/plain;base64,' + btoa(text) })
  tasks.find((x) => x.id === 't3')!.submissions.push({
    id: 's1', userId: 'kabir', note: 'v0.4 flashed and tested on the practice track. Log attached.', files: [sampleFile('line-follower-v0.4-log.txt', 'lap 1: 11.4s\nlap 2: 11.2s\nlap 3: 11.3s\nno missed turns')],
    at: now - 3 * H, status: 'pending', feedback: '', reviewedBy: null,
  })
  tasks.find((x) => x.id === 't4')!.submissions.push({ id: 's0', userId: 'rohan', note: 'Booked, confirmation below.', files: [], at: now - 2 * D, status: 'approved', feedback: 'Thanks!', reviewedBy: 'aarav' })

  let mi = 0
  const msg = (channelId: string, authorId: string, text: string, ago: number): Message => ({ id: 'm' + mi++, channelId, authorId, text, at: now - ago, reactions: {} })
  const messages: Message[] = [
    msg('robotics-ann', 'aarav', 'Build night this Saturday, 6 PM, TT 4th floor. Bring your laptops charged.', 20 * H),
    msg('robotics-ann', 'diya', 'Reminder: CAD reviews are on Thursday. Upload drafts to Designs before that.', 3 * H),
    msg('robotics-gen', 'rohan', 'Anyone know where the hot glue gun went?', 5 * H),
    msg('robotics-gen', 'kabir', 'Last seen with the mech team, as always', 5 * H - 4 * M),
    msg('robotics-gen', 'diya', 'It is in the second drawer. And it was used for a good cause.', 5 * H - 9 * M),
    msg('robotics-gen', 'farhan', 'Is the Saturday session open to first years?', 2 * H),
    msg('robotics-gen', 'aarav', 'Yes! Everyone is welcome, we will pair you with someone from core.', 2 * H - 6 * M),
    msg('robotics-elec', 'rohan', 'The 12V rail browns out when both drive motors stall. Thinking a bigger cap bank.', 5 * H),
    msg('robotics-elec', 'aarav', 'Do it. Also fuse each motor branch separately.', 4.5 * H),
    msg('robotics-out', 'farhan', 'Recruitment poster draft is in Documents. Feedback by Friday please.', 7 * H),
    msg('robotics-mech', 'diya', 'Base plate STEP is up. Please check hole spacing for the motor mounts.', 4 * H),
    msg('robotics-code', 'kabir', 'Line follower firmware v0.4 is ready for review. Turns are much smoother now.', 6 * H),
    msg('coders-gen', 'kabir', 'Contest tonight at 11 PM, same link as last week', 7 * H),
    msg('coders-gen', 'arjun', 'I am in. Losing my rating again, let us go', 6 * H),
    msg('coders-gen', 'vikram', 'Does anyone have a good DP playlist?', 50 * M),
    msg('coders-help', 'nikhil', 'Getting "cannot read properties of undefined" when the list is empty. Ideas?', 30 * M),
    msg('photo-gen', 'meera', 'Photo walk at Katpadi this Sunday 6 AM. Golden hour or bust.', 9 * H),
    msg('photo-gen', 'sara', 'I can bring the spare 50mm for anyone who needs it', 8 * H),
    msg('dm:aarav:diya', 'diya', 'Can you check the sponsor deck before I send it?', 3 * H),
    msg('dm:aarav:diya', 'aarav', 'Yep, will do it after class.', 3 * H - 10 * M),
    msg('dm:aarav:kabir', 'kabir', 'Firmware review is waiting on you btw', 90 * M),
  ]

  let pi = 0
  const post = (communityId: string, authorId: string, text: string, ago: number, extra: Partial<Post> = {}): Post => ({
    id: 'p' + pi++, communityId, authorId, kind: 'post', text, at: now - ago, likes: [], comments: [], pinned: false, ...extra,
  })
  const posts: Post[] = [
    post('robotics', 'aarav', 'Recruitment for first years opens on Monday. Core team, please share the form in your class groups.', 4 * H, { kind: 'announcement', pinned: true, likes: ['diya', 'kabir', 'rohan'] }),
    post('robotics', 'diya', 'First look at the combat bot chassis. 7.4 kg with the battery, so we have a little room for armour.', 9 * H, {
      likes: ['aarav', 'kabir', 'farhan', 'rohan'],
      comments: [{ id: 'pc1', authorId: 'kabir', text: 'This looks mean. Love it.', at: now - 8 * H }, { id: 'pc2', authorId: 'aarav', text: 'Can we fit a second battery?', at: now - 7 * H }] }),
    post('coders', 'kabir', 'Weekly contest results: arjun_dev took first with 4/4. Next one is Friday.', 12 * H, { likes: ['arjun', 'vikram'] }),
    post('photo', 'meera', 'Sunday walk is on. Which spot should we pick?', 15 * H, {
      poll: { options: [{ id: 'o1', text: 'Katpadi station', votes: ['sara', 'tanvi'] }, { id: 'o2', text: 'Amirthi forest', votes: ['aarav'] }, { id: 'o3', text: 'Campus lake', votes: [] }] } }),
    post('robotics', 'kabir', 'Line follower now does the full track in 11.2 s. Last semester\'s best was 14.8 s.', 26 * H, { likes: ['aarav', 'diya'] }),
    post('debate', 'ananya', 'Motion for Thursday practice: This House would ban homework in schools.', 30 * H),
    post('riff', 'ishita', 'Open mic this Friday at the Anna Auditorium foyer, 7 PM. Sign up in #general.', 32 * H, { kind: 'announcement' }),
    post('ecell', 'nikhil', 'Pitch night applications close in 3 days. You need a 5 slide deck, nothing more.', 40 * H),
    post('photo', 'sara', 'Editing workshop slides are in the Docs tab now.', 50 * H, { likes: ['meera'] }),
    post('lounge', 'arjun', 'LAN night next Saturday in the SJT lab, need 10 people', 55 * H),
    post('coders', 'vikram', 'Built a tiny CLI that reminds you to drink water every 40 minutes. Repo link in #general.', 60 * H, { likes: ['kabir'] }),
  ]

  const doc = (id: string, communityId: string, name: string, folder: string, kind: Doc['kind'], content: string, uploadedBy: string, ago: number, mime = 'text/plain', size = 0): Doc => ({
    id, communityId, name, folder, kind, mime, size: size || content.length, content, uploadedBy, domainId: null, at: now - ago,
  })
  const docs: Doc[] = [
    doc('d1', 'robotics', 'Club constitution', 'General', 'note', 'VIT Robotics Club constitution\n\n1. The club is open to all students.\n2. Core team is chosen every April.\n3. Heads can assign tasks and manage members.\n4. Every member attends at least one build night a month.', 'aarav', 40 * D),
    doc('d2', 'robotics', 'Meeting notes 24 Nov', 'Meeting notes', 'note', 'Attendees: Aarav, Diya, Kabir, Rohan\n\n- Combat bot weight target: 8 kg\n- Order motors by Friday (Aarav)\n- Firmware review on Thursday (Kabir)\n- Recruitment post (Farhan)', 'diya', 7 * D),
    doc('d3', 'robotics', 'Budget 2026-27', 'Finance', 'note', 'Motors: 6,400\nESC: 3,200\nBatteries: 4,800\nPrinting: 1,500\nTotal: 15,900 INR', 'aarav', 10 * D),
    doc('d4', 'robotics', 'Chassis reference (sample)', 'Designs', 'link', 'https://example.com/chassis-reference', 'diya', 4 * H),
    doc('d5', 'photo', 'Editing workshop notes', 'General', 'note', 'Lightroom basics: exposure, white balance, then crop. Keep a consistent preset for the club feed.', 'sara', 50 * H),
    doc('d6', 'coders', 'Contest rules', 'General', 'note', '1. No AI help during contests.\n2. Share solutions only after the timer ends.\n3. Be kind in #help-me.', 'kabir', 20 * D),
  ]

  // events land on round local times: `days` from today at `hour`:`min`
  const at = (days: number, hour: number, min = 0) => { const d = new Date(now); d.setDate(d.getDate() + days); d.setHours(hour, min, 0, 0); return d.getTime() }
  const ev = (id: string, communityId: string, title: string, start: number, place: string, going: string[], description = ''): ClubEvent => ({
    id, communityId, title, description, start, place, going, createdBy: 'aarav',
  })
  const events: ClubEvent[] = [
    ev('e1', 'robotics', 'Saturday build night', at(3, 18), 'TT 4th floor lab', ['aarav', 'diya', 'kabir', 'rohan'], 'Combat bot assembly and firmware testing.'),
    ev('e2', 'robotics', 'Recruitment orientation', at(6, 16, 30), 'SJT 101', ['aarav', 'farhan']),
    ev('e3', 'photo', 'Sunday photo walk', at(4, 6), 'Katpadi station', ['meera', 'sara']),
    ev('e4', 'coders', 'Weekly contest', at(1, 23), 'Online', ['kabir', 'arjun']),
    ev('e5', 'riff', 'Open mic night', at(5, 19), 'Anna Auditorium foyer', ['ishita', 'vikram']),
    ev('e6', 'robotics', 'Line follower workshop', at(-2, 16), 'SJT 101', ['aarav', 'diya', 'kabir', 'rohan', 'farhan'], 'Hands-on session for first years.'),
  ]

  const notices: Notice[] = [
    { id: 'n1', userId: 'aarav', text: 'Sara asked to join VIT Robotics Club', at: now - 5 * H, read: false, link: { communityId: 'robotics', view: 'c:members' } },
    { id: 'n2', userId: 'aarav', text: 'Diya moved "Sponsor deck for Riviera" to Review', at: now - 6 * H, read: false, link: { communityId: 'robotics', view: 'c:tasks' } },
    { id: 'n3', userId: 'aarav', text: 'Meera assigned you "Edit Sunday photo walk set"', at: now - 20 * H, read: true, link: { communityId: 'photo', view: 'c:tasks' } },
  ]

  return {
    users, communities, memberships, joinRequests, tasks, messages, posts, docs, events, notices,
    friends: [['aarav', 'diya'], ['aarav', 'kabir'], ['aarav', 'meera']],
    friendRequests: [{ id: 'fr1', from: 'farhan', to: 'aarav', at: now - 8 * H }],
    awards: [
      ...([['diya', 120], ['kabir', 95], ['aarav', 80], ['rohan', 40], ['farhan', 25]] as const).map(([userId, points], i): Award => ({ id: 'a' + i, userId, communityId: 'robotics', taskId: 'past', points, at: now - (10 + i) * D })),
      { id: 'a9', userId: 'rohan', communityId: 'robotics', taskId: 't4', points: 10, at: now - 2 * D },
      { id: 'a10', userId: 'arjun', communityId: 'coders', taskId: 'past', points: 60, at: now - 8 * D },
      { id: 'a11', userId: 'aarav', communityId: 'coders', taskId: 'past', points: 30, at: now - 6 * D },
      { id: 'a12', userId: 'meera', communityId: 'photo', taskId: 'past', points: 50, at: now - 9 * D },
      { id: 'a13', userId: 'aarav', communityId: 'photo', taskId: 'past', points: 20, at: now - 9 * D },
    ],
  }
}
