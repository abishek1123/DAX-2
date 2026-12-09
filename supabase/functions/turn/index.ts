// turn: short-lived relay credentials for voice calls. POST with the user's JWT, body { room }.
// Only members of the room's club get credentials. Uses Cloudflare's TURN service (free up to 1,000 GB).
// Secrets: CF_TURN_KEY_ID, CF_TURN_API_TOKEN. Without them it returns public STUN only, which works on most
// home networks but not on strict college Wi-Fi.
import { createClient } from 'npm:@supabase/supabase-js@2'

const env = (k: string) => Deno.env.get(k) ?? ''
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, content-type, apikey, x-client-info' }
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: cors })
const STUN_ONLY = [{ urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.l.google.com:19302'] }]
const TTL = 6 * 3600   // longer than any club call

type Ice = { urls: string | string[]; username?: string; credential?: string }

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors })
  if (req.method !== 'POST') return reply({ error: 'POST only.' }, 405)
  const db = createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'), {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } }, auth: { persistSession: false },
  })
  const { data: { user } } = await db.auth.getUser()
  if (!user) return reply({ error: 'Sign in first.' }, 401)
  let room = ''
  try { room = String((await req.json()).room ?? '') } catch { /* empty body */ }
  // RLS: the channel row is only visible to members of its club
  const { data: ch } = await db.from('channels').select('id, kind').eq('id', room).maybeSingle()
  if (!ch || ch.kind !== 'voice') return reply({ error: 'Room not found.' }, 404)

  const keyId = env('CF_TURN_KEY_ID'), token = env('CF_TURN_API_TOKEN')
  if (!keyId || !token) return reply({ iceServers: STUN_ONLY, relay: false })
  try {
    const r = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(keyId)}/credentials/generate-ice-servers`, {
      method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ ttl: TTL }),
    })
    if (!r.ok) throw new Error(`TURN ${r.status}`)
    const { iceServers } = await r.json() as { iceServers: Ice[] }
    // browsers reject or stall on port 53 relay URLs; drop them
    const clean = iceServers.map((s) => ({ ...s, urls: ([] as string[]).concat(s.urls).filter((u) => !/:53(\?|$)/.test(u)) }))
    return reply({ iceServers: clean, relay: true, ttl: TTL })
  } catch (e) {
    console.error('turn', e)
    return reply({ iceServers: STUN_ONLY, relay: false })
  }
})
