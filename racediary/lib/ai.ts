'use client';
import Anthropic from '@anthropic-ai/sdk';
import type { BetaContentBlockParam } from '@anthropic-ai/sdk/resources/beta/messages/messages';
import { getKv, setKv } from './db';

/**
 * Optional Claude connection. The athlete pastes their own Anthropic API key; it stays on this device
 * (not synced, not in backups) and diary data is sent to Anthropic only when they ask a question.
 */
export const AI_MODEL = 'claude-opus-5-5';
const KEY = 'ai.key';
export const getAiKey = () => getKv<string>(KEY, '');
export const setAiKey = (k: string) => setKv(KEY, k.trim());
export const looksLikeAnthropicKey = (k: string) => /^sk-ant-[A-Za-z0-9_-]{20,}$/.test(k.trim());

export class AiError extends Error {
  constructor(public code: 'refusal' | 'auth' | 'rate' | 'overloaded' | 'network' | 'other', message?: string) { super(message || code); }
}

/** One streamed request; returns the final text. Refusals fall back to another model on the server (fallbacks: "default"). */
export async function askClaude(opts: {
  key: string; system: string; content: BetaContentBlockParam[]; maxTokens?: number;
  onText?: (soFar: string) => void; signal?: AbortSignal;
}): Promise<{ text: string; model: string }> {
  const client = new Anthropic({ apiKey: opts.key, dangerouslyAllowBrowser: true });
  try {
    const stream = client.beta.messages.stream({
      model: AI_MODEL,
      max_tokens: opts.maxTokens ?? 4000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'medium' },
      system: opts.system,
      messages: [{ role: 'user', content: opts.content }],
    }, { signal: opts.signal });
    let soFar = '';
    stream.on('text', (delta) => { soFar += delta; opts.onText?.(soFar); });
    const msg = await stream.finalMessage();
    if (msg.stop_reason === 'refusal') throw new AiError('refusal');
    const text = msg.content.filter((b) => b.type === 'text').map((b) => (b as { text: string }).text).join('').trim();
    return { text: text || soFar.trim(), model: msg.model };
  } catch (e) {
    if (e instanceof AiError) throw e;
    if (e instanceof Anthropic.APIError) {
      if (e.status === 401 || e.status === 403) throw new AiError('auth', e.message);
      if (e.status === 429) throw new AiError('rate', e.message);
      if (e.status === 529 || e.status === 503) throw new AiError('overloaded', e.message);
      if (e.status == null) throw new AiError('network', e.message);
    }
    throw new AiError('other', e instanceof Error ? e.message : String(e));
  }
}

export function aiErrorText(e: unknown, t: (en: string, pl: string) => string) {
  const code = e instanceof AiError ? e.code : 'other';
  if (code === 'refusal') return t('Claude declined to answer this. Try asking differently.', 'Claude odmówił odpowiedzi. Spróbuj zapytać inaczej.');
  if (code === 'auth') return t('The API key was not accepted. Check it in “Connect Claude”.', 'Klucz API nie został przyjęty. Sprawdź go w „Połącz z Claude”.');
  if (code === 'rate') return t('Too many requests right now. Wait a minute and try again.', 'Za dużo zapytań. Odczekaj minutę i spróbuj ponownie.');
  if (code === 'overloaded') return t('Claude is busy right now. Try again in a moment.', 'Claude jest teraz zajęty. Spróbuj za chwilę.');
  if (code === 'network') return t('No connection. Check your internet.', 'Brak połączenia. Sprawdź internet.');
  return t('Something went wrong: ', 'Coś poszło nie tak: ') + (e instanceof Error ? e.message : String(e));
}

const lang = (l: 'en' | 'pl') => (l === 'pl' ? 'Polish' : 'English');

export const assistantSystem = (l: 'en' | 'pl') =>
  `You are the training assistant inside RaceDiary, an alpine ski racing training diary. Answer the athlete's question using only the diary data given as JSON. ` +
  `If the data does not contain the answer, say so plainly and say what they could record to get it. Mention dates and places when you refer to sessions. ` +
  `Never invent sessions, numbers, results, times or coach comments. Times from different courses are not comparable. You are not their coach and not a doctor: ` +
  `summarise what the diary shows; do not diagnose injuries. Write in ${lang(l)}, in plain words, at most about 200 words, short paragraphs or a short list.`;

export const videoSystem = (l: 'en' | 'pl') =>
  `You look at still frames taken in order from one alpine ski racing training video. Describe only what is clearly visible: body position, upper-body stability, ` +
  `hands, hip position, the line relative to gates when gates are visible, and changes between frames. Say what you cannot see (distance, blur, angle, cut-off frames). ` +
  `Never claim to measure forces, pressure, edge angles in degrees, speed or exact biomechanics: these cannot be known from these frames. ` +
  `This is an AI observation, not a coach's assessment, so be careful and concrete. Write in ${lang(l)}: 3 to 6 short bullet points, then one sentence on what to check with the coach.`;

/** Evenly spaced JPEG frames from a video URL (local blob or signed cloud link). */
export async function grabFrames(src: string, n = 8, maxW = 768): Promise<{ t: number; data: string }[]> {
  const v = document.createElement('video');
  v.muted = true; v.playsInline = true; v.preload = 'auto';
  if (/^https?:/.test(src)) v.crossOrigin = 'anonymous';
  const wait = (ev: 'loadeddata' | 'seeked', ms = 10000) => new Promise<void>((res, rej) => {
    const to = setTimeout(() => { cleanup(); rej(new Error('video-timeout')); }, ms);
    const ok = () => { cleanup(); res(); };
    const bad = () => { cleanup(); rej(new Error('video-error')); };
    const cleanup = () => { clearTimeout(to); v.removeEventListener(ev, ok); v.removeEventListener('error', bad); };
    v.addEventListener(ev, ok); v.addEventListener('error', bad);
  });
  const loaded = wait('loadeddata', 20000);
  v.src = src;
  v.load();
  await loaded;
  const dur = v.duration;
  if (!isFinite(dur) || dur <= 0 || !v.videoWidth) throw new Error('video-error');
  const s = Math.min(1, maxW / Math.max(v.videoWidth, v.videoHeight));
  const c = document.createElement('canvas');
  c.width = Math.round(v.videoWidth * s); c.height = Math.round(v.videoHeight * s);
  const ctx = c.getContext('2d')!;
  const out: { t: number; data: string }[] = [];
  for (let i = 0; i < n; i++) {
    const t = Math.min(dur - 0.05, (dur * (i + 0.5)) / n);
    const seeked = wait('seeked');
    v.currentTime = t;
    await seeked;
    ctx.drawImage(v, 0, 0, c.width, c.height);
    out.push({ t, data: c.toDataURL('image/jpeg', 0.8).split(',')[1] });
  }
  v.removeAttribute('src'); v.load();
  return out;
}
