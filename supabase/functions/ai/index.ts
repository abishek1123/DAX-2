// ai: the dax assistant. POST { action, community_id?, channel_id?, notes?, tone?, question? } with the user's JWT.
// Reads data with the caller's own token (RLS), so it can't see anything the person couldn't open in the app.
// Free providers, tried in order (see providers.ts). Secrets: GROQ_API_KEY, GEMINI_API_KEY
// (optional: GROQ_MODEL, GEMINI_MODEL, OLLAMA_URL, or AI_PROVIDERS as a JSON list to replace them all).
import { createClient } from 'npm:@supabase/supabase-js@2'
import { askPrompt, draftPrompt, fitChat, MAX_TOKENS, summarizePrompt, SYSTEM, toSummary, type Action, type ChatLine, type Tone, type WeekData } from './prompts.ts'
import { AllProvidersBusy, complete, extractJson, providersFromEnv } from './providers.ts'

const env = (k: string) => Deno.env.get(k) ?? ''
const providers = providersFromEnv(env)
const admin = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } })
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, content-type, apikey, x-client-info' }
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: cors })

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors })
  const db = createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'), {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } }, auth: { persistSession: false },
  })
  const { data: { user } } = await db.auth.getUser()
  if (!user) return reply({ error: 'Sign in first.' }, 401)
  if (!providers.length) return reply({ error: 'The assistant is not set up yet.' }, 503)

  let body: { action?: Action; community_id?: string; channel_id?: string; notes?: string; tone?: Tone; question?: string }
  try { body = await req.json() } catch { return reply({ error: 'Bad request.' }, 400) }
  const action = body.action
  if (action !== 'summarize_chat' && action !== 'draft_announcement' && action !== 'ask') return reply({ error: 'Unknown action.' }, 400)

  // permission + quota check, as the user
  const begin = await db.rpc('ai_begin', { action, cid: action === 'ask' ? null : body.community_id ?? null })
  if (begin.error) return reply({ error: begin.error.message }, 403)
  const usageId = begin.data as string
  const finish = (ok: boolean, model = '', tin = 0, tout = 0) =>
    admin.rpc('ai_finish', { usage_id: usageId, ok, used_model: model, tokens_in: tin, tokens_out: tout })

  try {
    let prompt: string
    let extra: Record<string, unknown> = {}
    if (action === 'summarize_chat') {
      if (!body.channel_id) throw new Error('Pick a channel.')
      const [{ data: ch }, { data: club }, { data: msgs }, { data: members }] = await Promise.all([
        db.from('channels').select('name, community_id').eq('id', body.channel_id).single(),
        db.from('communities').select('name').eq('id', body.community_id!).single(),
        db.from('messages').select('author_id, text, files, created_at').eq('channel_id', body.channel_id).is('deleted_at', null)
          .order('created_at', { ascending: false }).limit(400),
        db.from('memberships').select('user_id, alias').eq('community_id', body.community_id!),
      ])
      if (!ch || ch.community_id !== body.community_id) throw new Error('Channel not found.')
      const alias = new Map((members ?? []).map((m) => [m.user_id as string, m.alias as string]))
      const lines: ChatLine[] = (msgs ?? []).reverse().filter((m) => (m.text as string).trim())
        .map((m) => ({ alias: alias.get(m.author_id) ?? 'Former member', text: m.text, at: m.created_at, files: (m.files as unknown[]).length }))
      if (lines.length < 3) throw new Error('There isn\'t enough chat to summarise yet.')
      const kept = fitChat(lines, 24_000) // free tiers allow ~8K tokens a minute
      prompt = summarizePrompt(club?.name ?? '', ch.name, kept, alias.get(user.id) ?? 'you')
      extra = { covered: kept.length, from: kept[0]?.at }
    } else if (action === 'draft_announcement') {
      if (!body.notes?.trim()) throw new Error('Write a few notes first.')
      const { data: club } = await db.from('communities').select('name').eq('id', body.community_id!).single()
      prompt = draftPrompt(club?.name ?? '', body.notes, body.tone ?? 'friendly')
    } else {
      if (!body.question?.trim()) throw new Error('Ask a question.')
      const { data: week, error } = await db.rpc('ai_my_week', { days: 7 })
      if (error) throw error
      prompt = askPrompt(body.question, week as WeekData)
    }
    const json = action === 'summarize_chat'
    const out = await complete(providers, { system: SYSTEM, prompt, max_tokens: MAX_TOKENS[action], json }, fetch)
    await finish(true, `${out.provider}:${out.model}`, out.input_tokens, out.output_tokens)
    return reply(json ? { summary: toSummary(extractJson(out.text)), ...extra } : { text: out.text })
  } catch (e) {
    await finish(false)
    if (e instanceof AllProvidersBusy) return reply({ error: e.message }, 503)
    return reply({ error: e instanceof Error ? e.message : 'Something went wrong.' }, 500)
  }
})
