import { createClient, type SupabaseClient } from '@supabase/supabase-js'

/**
 * Which backend the app talks to.
 * - With VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY set (see .env.example) it uses Supabase: real accounts,
 *   shared data, live updates and file storage.
 * - Without them it runs the offline demo: sample data kept in this browser only. Handy for design work
 *   and the single-file preview.
 */
const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

export const REMOTE = !!(url && key) && import.meta.env.MODE !== 'single'

export const supabase: SupabaseClient = REMOTE
  ? createClient(url!, key!, {
      // the desktop app finishes Google sign-in through a dax:// link, which needs the PKCE code flow
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, ...('__TAURI_INTERNALS__' in globalThis ? { flowType: 'pkce' as const } : {}) },
    })
  : (null as unknown as SupabaseClient)

/** Turn a Supabase/Postgres error into a sentence people can act on. */
export function friendly(e: unknown): string {
  const m = (e as { message?: string })?.message ?? String(e)
  if (/Failed to fetch|NetworkError|network/i.test(m)) return 'You seem to be offline. Your change will need to be redone.'
  if (/row-level security|permission denied|42501/i.test(m)) return 'You are not allowed to do that here.'
  if (/duplicate key/i.test(m)) return 'That already exists.'
  if (/JWT|session/i.test(m)) return 'Your session ended. Please sign in again.'
  if (/Invalid login credentials/i.test(m)) return 'That email and password do not match.'
  if (/Email not confirmed/i.test(m)) return 'Confirm your email first: we sent you a link.'
  if (/User already registered/i.test(m)) return 'An account with that email already exists. Sign in instead.'
  return m.length > 160 ? m.slice(0, 157) + '…' : m
}
