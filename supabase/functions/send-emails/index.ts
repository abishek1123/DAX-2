// send-emails: drains public.email_outbox through the email provider.
// Called every 5 minutes by pg_cron (see supabase/setup/cron.sql) only when something is queued.
// Secrets (supabase secrets set ...):
//   EMAIL_PROVIDER   brevo | resend
//   EMAIL_API_KEY    the provider's API key
//   EMAIL_FROM       e.g. dax <hello@yourdomain.in>   (must be a sender verified with the provider)
//   APP_URL          e.g. https://dax.vercel.app
//   CRON_SECRET      random string; the cron job sends it so nobody else can trigger sends
import { createClient } from 'npm:@supabase/supabase-js@2'
import { render, type OutboxRow } from './render.ts'

const env = (k: string) => Deno.env.get(k) ?? ''
const db = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } })

function parseFrom(from: string) {
  const m = from.match(/^\s*(.*?)\s*<([^>]+)>\s*$/)
  return m ? { name: m[1] || 'dax', email: m[2] } : { name: 'dax', email: from.trim() }
}

async function send(to: { email: string; name: string }, mail: { subject: string; html: string; text: string }) {
  const provider = env('EMAIL_PROVIDER') || 'brevo'
  const from = parseFrom(env('EMAIL_FROM'))
  const r = provider === 'resend'
    ? await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${env('EMAIL_API_KEY')}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: `${from.name} <${from.email}>`, to: [to.email], subject: mail.subject, html: mail.html, text: mail.text }),
      })
    : await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: { 'api-key': env('EMAIL_API_KEY'), 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ sender: from, to: [to], subject: mail.subject, htmlContent: mail.html, textContent: mail.text }),
      })
  if (!r.ok) throw new Error(`${provider} ${r.status}: ${(await r.text()).slice(0, 300)}`)
}

Deno.serve(async (req) => {
  if (!env('CRON_SECRET') || req.headers.get('x-cron-secret') !== env('CRON_SECRET')) return new Response('forbidden', { status: 403 })
  const { data, error } = await db.rpc('claim_emails', { batch: 40 })
  if (error) return new Response(error.message, { status: 500 })
  let sent = 0, failed = 0
  for (const row of (data ?? []) as OutboxRow[]) {
    try {
      await send({ email: row.email, name: row.name }, render(row, env('APP_URL') || 'https://dax.app'))
      await db.rpc('finish_email', { email_id: row.id, ok: true })
      sent++
    } catch (e) {
      await db.rpc('finish_email', { email_id: row.id, ok: false, err: String(e) })
      failed++
    }
  }
  return Response.json({ sent, failed })
})
