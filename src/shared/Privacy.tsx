import { Modal } from './ui'

/**
 * Plain-language privacy notice shown at sign-up and from Profile.
 * Written for India's DPDP Act 2023 and Rules 2025: say what is collected, why, who sees it,
 * how to export or delete it, and that people under 18 need a parent's consent.
 * Have it checked by someone qualified before a public launch.
 */
export function PrivacyNotice({ onClose }: { onClose: () => void }) {
  return (
    <Modal title="Privacy notice" onClose={onClose} footer={<button className="btn primary" onClick={onClose}>Got it</button>}>
      <div style={{ display: 'grid', gap: 10, lineHeight: 1.55 }}>
        <p><strong>What we collect.</strong> Your name, a nickname, your email, the interests and languages you pick, and what you post in clubs (messages, tasks, files, posts, event check-ins). When you apply to a club we also keep your answers to that club's questions.</p>
        <p><strong>Why.</strong> Only to run dax for you: signing in, showing your clubs, letting club heads approve members, assign tasks and take attendance. We do not sell your data or show ads.</p>
        <p><strong>Who sees what.</strong> People see your nickname. Your real name follows your privacy setting, and heads of clubs you are in can see it. Your answers to a club's questions are seen only by you and that club's people who approve members. Direct messages are seen only by the two of you.</p>
        <p><strong>Where it is kept.</strong> On Supabase servers in Mumbai, India. Files you upload are private to the club, except club pictures and post images.</p>
        <p><strong>Your rights.</strong> From Profile you can download all your data or delete your account at any time. Deleting removes your profile, memberships and messages.</p>
        <p><strong>Under 18?</strong> You need your parent or guardian's permission to use dax.</p>
        <p className="faint">Questions or complaints: write to the dax team from your Profile page.</p>
      </div>
    </Modal>
  )
}
