/**
 * Free-first AI providers behind one call. Every provider here speaks the OpenAI-style /chat/completions format
 * (Groq, Google Gemini's OpenAI endpoint, Ollama on our own machine, OpenRouter...), so adding or swapping one is
 * config, not code. They are tried in order; a full or failing provider falls through to the next.
 * Pure apart from the injected fetch, so tests/ai-providers.test.ts runs it with a fake.
 */

export interface Provider { name: string; base_url: string; model: string; api_key?: string; json?: boolean }
export interface Ask { system: string; prompt: string; max_tokens: number; json: boolean }
export interface Answer { text: string; provider: string; model: string; input_tokens: number; output_tokens: number }

/** Defaults: Groq's free open models, then Gemini's free tier. Override with AI_PROVIDERS (JSON array). */
export function providersFromEnv(env: (k: string) => string): Provider[] {
  if (env('AI_PROVIDERS')) {
    const list = JSON.parse(env('AI_PROVIDERS')) as (Provider & { api_key_env?: string })[]
    return list.map((p) => ({ ...p, api_key: p.api_key ?? (p.api_key_env ? env(p.api_key_env) : '') }))
  }
  const out: Provider[] = []
  if (env('GROQ_API_KEY')) out.push({ name: 'groq', base_url: 'https://api.groq.com/openai/v1', model: env('GROQ_MODEL') || 'openai/gpt-oss-120b', api_key: env('GROQ_API_KEY') })
  if (env('GEMINI_API_KEY')) out.push({ name: 'gemini', base_url: 'https://generativelanguage.googleapis.com/v1beta/openai', model: env('GEMINI_MODEL') || 'gemini-flash-latest', api_key: env('GEMINI_API_KEY') })
  if (env('OLLAMA_URL')) out.push({ name: 'ollama', base_url: env('OLLAMA_URL').replace(/\/$/, '') + '/v1', model: env('OLLAMA_MODEL') || 'gemma3:12b' })
  return out
}

export class AllProvidersBusy extends Error {
  constructor(public tried: string[]) { super('The assistant has used today\'s free allowance. Try again tomorrow.') }
}

type Fetch = (url: string, init: { method: string; headers: Record<string, string>; body: string; signal?: AbortSignal }) => Promise<{ ok: boolean; status: number; json(): Promise<unknown>; text(): Promise<string> }>

export async function complete(providers: Provider[], ask: Ask, fetcher: Fetch, timeoutMs = 45_000): Promise<Answer> {
  const tried: string[] = []
  for (const p of providers) {
    tried.push(p.name)
    try {
      const ctrl = new AbortController()
      const timer = setTimeout(() => ctrl.abort(), timeoutMs)
      const r = await fetcher(`${p.base_url}/chat/completions`, {
        method: 'POST',
        signal: ctrl.signal,
        headers: { 'Content-Type': 'application/json', ...(p.api_key ? { Authorization: `Bearer ${p.api_key}` } : {}) },
        body: JSON.stringify({
          model: p.model,
          max_tokens: ask.max_tokens,
          temperature: 0.3,
          messages: [{ role: 'system', content: ask.system }, { role: 'user', content: ask.prompt }],
          ...(ask.json && p.json !== false ? { response_format: { type: 'json_object' } } : {}),
        }),
      }).finally(() => clearTimeout(timer))
      if (!r.ok) continue // 429 (free limit reached), 5xx, bad key: try the next one
      const data = await r.json() as { choices?: { message?: { content?: string } }[]; usage?: { prompt_tokens?: number; completion_tokens?: number } }
      const text = data.choices?.[0]?.message?.content?.trim()
      if (!text) continue
      if (ask.json && !looksLikeJson(text)) continue
      return { text, provider: p.name, model: p.model, input_tokens: data.usage?.prompt_tokens ?? 0, output_tokens: data.usage?.completion_tokens ?? 0 }
    } catch {
      continue // network error or timeout
    }
  }
  throw new AllProvidersBusy(tried)
}

/** Some models wrap JSON in ``` fences; strip them before parsing. */
export function extractJson(text: string): unknown {
  const m = text.match(/```(?:json)?\s*([\s\S]*?)```/)
  return JSON.parse((m ? m[1] : text).trim())
}
const looksLikeJson = (t: string) => { try { extractJson(t); return true } catch { return false } }
