/**
 * What the app needs from the assistant. With Supabase this is supabase.functions.invoke('ai', { body }).
 * Until the backend wiring lands, `demoAi` answers from the in-browser store without any AI, so the screens work.
 */
export type Tone = 'friendly' | 'formal' | 'hype'
export interface Summary { summary: string; decisions: string[]; action_items: { who: string; what: string; when: string }[]; open_questions: string[] }
export interface AiClient {
  summarize(communityId: string, channelId: string): Promise<{ summary: Summary; covered: number }>
  draft(communityId: string, notes: string, tone: Tone): Promise<string>
  ask(question: string): Promise<string>
  /** true while answers come from the demo adapter, not a model */
  demo?: boolean
}

/** Supabase-backed client: one line to plug in once the overhaul's backend.ts exports the client. */
export function supabaseAi(invoke: (name: string, opts: { body: unknown }) => Promise<{ data: unknown; error: { message: string; context?: Response } | null }>): AiClient {
  const call = async <T>(body: unknown): Promise<T> => {
    const { data, error } = await invoke('ai', { body })
    if (error) {
      const msg = await error.context?.json?.().then((j: { error?: string }) => j.error).catch(() => null)
      throw new Error(msg || error.message)
    }
    return data as T
  }
  return {
    summarize: (community_id, channel_id) => call({ action: 'summarize_chat', community_id, channel_id }),
    draft: (community_id, notes, tone) => call<{ text: string }>({ action: 'draft_announcement', community_id, notes, tone }).then((r) => r.text),
    ask: (question) => call<{ text: string }>({ action: 'ask', question }).then((r) => r.text),
  }
}
