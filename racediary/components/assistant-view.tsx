'use client';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Bot, FileText, Film, KeyRound, Send, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { usePrefs } from '@/lib/i18n';
import { useData, type Data } from '@/lib/stats';
import { answerQuestion, diaryContext, report, type Answer, type ReportKind } from '@/lib/assistant';
import { AI_MODEL, aiErrorText, askClaude, assistantSystem, getAiKey, grabFrames, looksLikeAnthropicKey, setAiKey, videoSystem } from '@/lib/ai';
import { db, now, save } from '@/lib/db';
import { useVideoSrc } from '@/lib/hooks';
import type { Video } from '@/lib/types';
import { fmtDateTime } from '@/lib/util';
import { Badge, Button, Card, CardTitle, Empty, Field, Input, PageHeader, Segmented, Spinner, TabList, TabPanel, Tabs, btnClass } from './ui';
import { VideoThumb } from './fields';

const EXAMPLES: [string, string][] = [
  ['What is my most common GS mistake?', 'Jaki jest mój najczęstszy błąd w GS?'],
  ['How many days have I trained on ice this season?', 'Ile dni trenowałem na lodzie w tym sezonie?'],
  ['Which skis have I rated highest on hard snow?', 'Które narty oceniłem najwyżej na twardym śniegu?'],
  ['Show me my best five slalom runs.', 'Pokaż moje 5 najlepszych przejazdów slalomu.'],
  ['What did my coach tell me during my last training in Pitztal?', 'Co mówił trener na ostatnim treningu w Pitztal?'],
  ['Compare my technique ratings from November and December.', 'Porównaj moje oceny techniki z listopada i grudnia.'],
  ['Show me all my GS videos recorded in Austria.', 'Pokaż wszystkie moje filmy GS nagrane w Austrii.'],
  ['How many gates have I completed this season?', 'Ile bramek ukończyłem w tym sezonie?'],
];

interface Turn { id: number; q: string; a?: Answer; ai?: { text: string; done: boolean; model?: string; error?: string }; none?: boolean }

export function AssistantView() {
  const { t } = usePrefs();
  const sp = useSearchParams();
  const videoId = sp.get('video');
  const data = useData();
  const key = useLiveQuery(getAiKey, [], '');
  const [tab, setTab] = useState(videoId ? 'video' : 'ask');
  useEffect(() => { if (videoId) setTab('video'); }, [videoId]);
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <PageHeader title={t('AI assistant', 'Asystent AI')} subtitle={t('Answers come from your own diary. Nothing is made up.', 'Odpowiedzi pochodzą z Twojego dziennika. Nic nie jest zmyślone.')} back="/" />
      <Tabs value={tab} onValueChange={setTab}>
        <TabList items={[
          { value: 'ask', label: t('Ask', 'Zapytaj') },
          { value: 'reports', label: t('Reports', 'Raporty') },
          { value: 'video', label: t('Video', 'Film') },
          { value: 'claude', label: key ? t('Claude ✓', 'Claude ✓') : t('Connect Claude', 'Połącz z Claude') },
        ]} />
        <TabPanel value="ask" className="mt-4">{data ? <Ask data={data} aiKey={key} goConnect={() => setTab('claude')} /> : <Loading />}</TabPanel>
        <TabPanel value="reports" className="mt-4">{data ? <Reports data={data} aiKey={key} /> : <Loading />}</TabPanel>
        <TabPanel value="video" className="mt-4"><VideoAnalysis videoId={videoId} aiKey={key} goConnect={() => setTab('claude')} /></TabPanel>
        <TabPanel value="claude" className="mt-4"><ConnectClaude aiKey={key} /></TabPanel>
      </Tabs>
    </div>
  );
}

const Loading = () => <div className="flex justify-center py-10"><Spinner /></div>;

function AnswerCard({ a }: { a: Answer }) {
  const { t } = usePrefs();
  return (
    <div className="rounded-2xl bg-card-2 p-4">
      <div className="mb-1 flex items-center gap-2 text-[12px] font-semibold uppercase tracking-wide text-accent"><FileText className="h-3.5 w-3.5" />{t('From your diary', 'Z Twojego dziennika')}</div>
      <div className="text-[16px] font-semibold">{a.title}</div>
      {a.items.length ? (
        <ul className="mt-2 space-y-1.5">
          {a.items.map((x, i) => {
            const body = <><div className="text-[14.5px]">{x.text}</div>{x.sub ? <div className="text-[12.5px] text-text-3">{x.sub}</div> : null}</>;
            return <li key={i}>{x.href ? <Link href={x.href} className="block rounded-xl px-2 py-1 -mx-2 hover:bg-card-3">{body}</Link> : <div>{body}</div>}</li>;
          })}
        </ul>
      ) : null}
      {a.note ? <p className="mt-2 text-[12.5px] text-text-3">{a.note}</p> : null}
    </div>
  );
}

function AiCard({ text, done, model, error }: { text: string; done: boolean; model?: string; error?: string }) {
  const { t } = usePrefs();
  return (
    <div className="rounded-2xl border border-[#bf5af2]/40 bg-[#bf5af2]/10 p-4">
      <div className="mb-1 flex items-center gap-2 text-[12px] font-semibold uppercase tracking-wide text-[#bf5af2]"><Sparkles className="h-3.5 w-3.5" />{t('AI answer · Claude', 'Odpowiedź AI · Claude')}{!done && !error ? <Spinner className="h-3.5 w-3.5" /> : null}</div>
      {error ? <p className="text-[14px] text-bad">{error}</p> : <p className="whitespace-pre-wrap text-[14.5px]">{text || t('Thinking…', 'Myślę…')}</p>}
      {done && !error ? <p className="mt-2 text-[12px] text-text-3">{t('Written by AI from your diary data. Check anything important; it is not your coach’s opinion.', 'Napisane przez AI na podstawie Twojego dziennika. Sprawdź ważne rzeczy; to nie jest opinia trenera.')}{model ? ` (${model})` : ''}</p> : null}
    </div>
  );
}

function Ask({ data, aiKey, goConnect }: { data: Data; aiKey: string; goConnect: () => void }) {
  const { t, lang, locale } = usePrefs();
  const [q, setQ] = useState('');
  const [turns, setTurns] = useState<Turn[]>([]);
  const n = useRef(0);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, [turns.length]);
  const update = (id: number, p: Partial<Turn>) => setTurns((x) => x.map((y) => (y.id === id ? { ...y, ...p } : y)));
  const viaClaude = async (id: number, question: string) => {
    update(id, { ai: { text: '', done: false } });
    try {
      const ctx = JSON.stringify(diaryContext(data));
      const r = await askClaude({
        key: aiKey, system: assistantSystem(lang),
        content: [{ type: 'text', text: `Diary data (JSON):\n${ctx}` }, { type: 'text', text: `Question: ${question}` }],
        onText: (s) => update(id, { ai: { text: s, done: false } }),
      });
      update(id, { ai: { text: r.text, done: true, model: r.model } });
    } catch (e) { update(id, { ai: { text: '', done: true, error: aiErrorText(e, t) } }); }
  };
  const ask = (question: string, forceAi = false) => {
    const text = question.trim();
    if (!text) return;
    const id = ++n.current;
    const a = forceAi ? null : answerQuestion(text, data, lang, locale);
    setTurns((x) => [...x, { id, q: text, a: a || undefined, none: !a && !aiKey }]);
    setQ('');
    if (!a && aiKey) void viaClaude(id, text);
  };
  return (
    <div className="space-y-4">
      {!data.sessions.length ? <Empty icon={<Bot />} title={t('Your diary is empty', 'Dziennik jest pusty')} text={t('Add trainings first. The assistant answers from what you record.', 'Najpierw dodaj treningi. Asystent odpowiada na podstawie wpisów.')} /> : null}
      {turns.map((x) => (
        <div key={x.id} className="space-y-2">
          <div className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-md bg-accent px-3.5 py-2 text-[15px] text-black">{x.q}</div>
          {x.a ? <AnswerCard a={x.a} /> : null}
          {x.ai ? <AiCard {...x.ai} /> : null}
          {x.a && aiKey && !x.ai ? <button type="button" className="text-[13px] text-text-2 underline" onClick={() => void viaClaude(x.id, x.q)}>{t('Ask Claude for more detail', 'Zapytaj Claude o więcej')}</button> : null}
          {x.none ? (
            <div className="rounded-2xl bg-card-2 p-4 text-[14px]">
              <p>{t('I can’t answer that from the built-in questions yet. Try one of the examples below, or connect Claude to ask anything about your diary.', 'Nie umiem odpowiedzieć na to wbudowanymi pytaniami. Spróbuj przykładów poniżej albo połącz Claude, by pytać o wszystko.')}</p>
              <Button size="sm" className="mt-2" onClick={goConnect}><KeyRound className="h-4 w-4" />{t('Connect Claude', 'Połącz z Claude')}</Button>
            </div>
          ) : null}
        </div>
      ))}
      <div ref={end} />
      <form onSubmit={(e) => { e.preventDefault(); ask(q); }} className="flex gap-2">
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('Ask about your training…', 'Zapytaj o swoje treningi…')} aria-label={t('Question', 'Pytanie')} />
        <Button type="submit" variant="primary" disabled={!q.trim()} aria-label={t('Ask', 'Zapytaj')}><Send className="h-4 w-4" /></Button>
      </form>
      <div className="flex flex-wrap gap-2">
        {EXAMPLES.map(([en, pl]) => <button key={en} type="button" onClick={() => ask(lang === 'pl' ? pl : en)} className="rounded-full bg-card-2 px-3 py-1.5 text-left text-[13px] text-text-2 hover:bg-card-3">{lang === 'pl' ? pl : en}</button>)}
      </div>
      <p className="text-[12px] text-text-3">{aiKey ? t('Questions the built-in assistant can’t answer go to Claude with a summary of your diary.', 'Pytania, na które wbudowany asystent nie zna odpowiedzi, trafiają do Claude razem z podsumowaniem dziennika.') : t('Built-in answers work offline and never leave your device.', 'Wbudowane odpowiedzi działają offline i nie opuszczają urządzenia.')}</p>
    </div>
  );
}

function Reports({ data, aiKey }: { data: Data; aiKey: string }) {
  const { t, lang, locale } = usePrefs();
  const [kind, setKind] = useState<ReportKind>('weekly');
  const r = useMemo(() => report(kind, data, lang, locale), [kind, data, lang, locale]);
  const [ai, setAi] = useState<{ text: string; done: boolean; model?: string; error?: string } | null>(null);
  useEffect(() => setAi(null), [kind]);
  const write = async () => {
    setAi({ text: '', done: false });
    try {
      const res = await askClaude({
        key: aiKey, system: assistantSystem(lang),
        content: [{ type: 'text', text: `Diary data (JSON):\n${JSON.stringify(diaryContext(data))}` }, { type: 'text', text: `Facts already computed for this ${kind} report:\n${JSON.stringify(r)}\n\nWrite a short ${kind} training report for the athlete from these facts: what went well, what to work on, and one focus for the next session. Do not add numbers that are not in the data.` }],
        onText: (s) => setAi({ text: s, done: false }),
      });
      setAi({ text: res.text, done: true, model: res.model });
    } catch (e) { setAi({ text: '', done: true, error: aiErrorText(e, t) }); }
  };
  return (
    <div className="space-y-3">
      <Segmented value={kind} onChange={setKind} options={[
        { value: 'daily', label: t('Day', 'Dzień') }, { value: 'weekly', label: t('Week', 'Tydzień') },
        { value: 'monthly', label: t('Month', 'Miesiąc') }, { value: 'season', label: t('Season', 'Sezon') },
      ]} />
      <AnswerCard a={r} />
      {aiKey && r.items.length ? (ai ? <AiCard {...ai} /> : <Button onClick={write}><Sparkles className="h-4 w-4" />{t('Write it up with Claude', 'Opisz z Claude')}</Button>) : null}
      <Link href="/report/" className={btnClass('ghost', 'sm')}>{t('Printable season report', 'Raport sezonu do druku')}</Link>
    </div>
  );
}

function VideoAnalysis({ videoId, aiKey, goConnect }: { videoId: string | null; aiKey: string; goConnect: () => void }) {
  const { t, locale } = usePrefs();
  const [pick, setPick] = useState<string | null>(videoId);
  useEffect(() => { if (videoId) setPick(videoId); }, [videoId]);
  const recent = useLiveQuery(async () => (await db.videos.toArray()).filter((v) => v.hasBlob || v.cloud?.state === 'done').sort((a, b) => (b.recordedAt || b.createdAt) - (a.recordedAt || a.createdAt)).slice(0, 24), [], [] as Video[]);
  const v = useLiveQuery(async () => (pick ? (await db.videos.get(pick)) ?? null : null), [pick], null);
  return (
    <div className="space-y-4">
      <Card>
        <CardTitle icon={<Film />} title={t('AI look at a video', 'AI ogląda film')} sub={t('Claude looks at 8 still frames from one run and writes what it can see. It is labelled as an AI observation, separate from your coach’s feedback.', 'Claude ogląda 8 klatek z przejazdu i opisuje, co widać. Jest to oznaczone jako obserwacja AI, osobno od uwag trenera.')} />
        {!aiKey ? <div className="rounded-xl bg-card-2 p-3 text-[14px]">{t('This needs Claude. Connect it first.', 'To wymaga Claude. Najpierw go połącz.')} <Button size="sm" className="ml-2" onClick={goConnect}>{t('Connect Claude', 'Połącz z Claude')}</Button></div> : null}
      </Card>
      {v ? <AnalyseOne v={v} aiKey={aiKey} onChange={() => setPick(null)} /> : (
        recent.length ? (
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {recent.map((x) => (
              <button key={x.id} type="button" onClick={() => setPick(x.id)} className="text-left">
                <VideoThumb v={x} className="aspect-video w-full" />
                <div className="mt-1 truncate text-[12px] text-text-2">{x.name}</div>
                {x.recordedAt ? <div className="text-[11px] text-text-3">{fmtDateTime(x.recordedAt, locale)}</div> : null}
              </button>
            ))}
          </div>
        ) : <Empty icon={<Film />} title={t('No videos yet', 'Brak filmów')} text={t('Import videos on the Videos page.', 'Zaimportuj filmy na stronie Filmy.')} />
      )}
    </div>
  );
}

function AnalyseOne({ v, aiKey, onChange }: { v: Video; aiKey: string; onChange: () => void }) {
  const { t, lang, locale } = usePrefs();
  const { src, where } = useVideoSrc(v);
  const [state, setState] = useState<{ text: string; done: boolean; model?: string; error?: string } | null>(null);
  const [step, setStep] = useState('');
  const run = async () => {
    if (!src) return;
    setState({ text: '', done: false });
    try {
      setStep(t('Taking frames from the video…', 'Pobieram klatki z filmu…'));
      const frames = await grabFrames(src, 8);
      setStep(t('Claude is looking…', 'Claude ogląda…'));
      const res = await askClaude({
        key: aiKey, system: videoSystem(lang), maxTokens: 2000,
        content: [
          ...frames.map((f) => ({ type: 'image' as const, source: { type: 'base64' as const, media_type: 'image/jpeg' as const, data: f.data } })),
          { type: 'text', text: `${frames.length} frames in order, at ${frames.map((f) => f.t.toFixed(1) + ' s').join(', ')} of a ${v.duration ? v.duration.toFixed(1) + ' s' : ''} video.` },
        ],
        onText: (s) => setState({ text: s, done: false }),
      });
      setState({ text: res.text, done: true, model: res.model });
      await save(db.videos, { ...v, ai: [...(v.ai || []), { kind: 'video', text: res.text, at: now(), model: res.model || AI_MODEL }] });
      toast.success(t('Saved with the video', 'Zapisano przy filmie'));
    } catch (e) {
      const msg = e instanceof Error && e.message.startsWith('video') ? t('Frames could not be taken from this video in this browser.', 'Nie udało się pobrać klatek z filmu w tej przeglądarce.') : aiErrorText(e, t);
      setState({ text: '', done: true, error: msg });
    } finally { setStep(''); }
  };
  return (
    <Card>
      <div className="flex gap-3">
        <VideoThumb v={v} className="aspect-video w-36 shrink-0" />
        <div className="min-w-0 flex-1">
          <div className="truncate font-semibold">{v.name}</div>
          <div className="text-[12.5px] text-text-3">{v.recordedAt ? fmtDateTime(v.recordedAt, locale) : ''}</div>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button size="sm" variant="primary" disabled={!aiKey || !src || (!!state && !state.done)} onClick={run}><Sparkles className="h-4 w-4" />{t('Analyse with Claude', 'Analizuj z Claude')}</Button>
            <Link href={`/player/?v=${v.id}`} className={btnClass('secondary', 'sm')}>{t('Open video', 'Otwórz film')}</Link>
            <Button size="sm" variant="ghost" onClick={onChange}>{t('Other video', 'Inny film')}</Button>
          </div>
          {where === 'none' ? <p className="mt-2 text-[13px] text-text-2">{t('The video file is not on this device or in your cloud.', 'Pliku filmu nie ma na tym urządzeniu ani w chmurze.')}</p> : null}
          {step ? <p className="mt-2 text-[13px] text-text-2">{step}</p> : null}
        </div>
      </div>
      {state ? <div className="mt-3"><AiCard {...state} /></div> : null}
      {v.ai?.filter((n) => n.kind === 'video').length ? (
        <div className="mt-4">
          <div className="mb-2 text-[13px] font-semibold text-text-2">{t('Earlier AI observations', 'Wcześniejsze obserwacje AI')}</div>
          <ul className="space-y-2">
            {v.ai.filter((n) => n.kind === 'video').map((n, i) => (
              <li key={i} className="rounded-xl bg-card-2 p-3 text-[14px]"><Badge tone="blue">AI</Badge> <span className="text-[12px] text-text-3">{fmtDateTime(n.at, locale)}</span><p className="mt-1 whitespace-pre-wrap">{n.text}</p></li>
            ))}
          </ul>
        </div>
      ) : null}
    </Card>
  );
}

function ConnectClaude({ aiKey }: { aiKey: string }) {
  const { t } = usePrefs();
  const [k, setK] = useState('');
  const saveKey = async () => {
    if (!looksLikeAnthropicKey(k)) { toast.error(t('That does not look like an Anthropic API key (it starts with sk-ant-).', 'To nie wygląda na klucz API Anthropic (zaczyna się od sk-ant-).')); return; }
    await setAiKey(k); setK(''); toast.success(t('Claude connected on this device', 'Claude połączony na tym urządzeniu'));
  };
  return (
    <Card>
      <CardTitle icon={<KeyRound />} title={t('Connect Claude (optional)', 'Połącz z Claude (opcjonalnie)')} />
      <div className="space-y-3 text-[14.5px] text-text-2">
        <p>{t('The built-in assistant answers common questions and makes reports without any AI service. To ask anything else, or to get an AI look at a video, connect Claude with your own Anthropic API key.', 'Wbudowany asystent odpowiada na typowe pytania i robi raporty bez usług AI. Aby pytać o wszystko albo dać AI obejrzeć film, połącz Claude własnym kluczem API Anthropic.')}</p>
        <ul className="list-disc space-y-1 pl-5">
          <li>{t('Get a key at console.anthropic.com under “API keys”. Use is billed to your Anthropic account.', 'Klucz utworzysz na console.anthropic.com w „API keys”. Opłaty nalicza Twoje konto Anthropic.')}</li>
          <li>{t('The key is kept only on this device. It is not synced to your cloud or saved in backups.', 'Klucz jest tylko na tym urządzeniu. Nie trafia do chmury ani do kopii zapasowych.')}</li>
          <li>{t('Only when you ask Claude: a summary of your diary (sessions, runs, notes, last 30 days of wellness, goals) or 8 frames of the chosen video are sent to Anthropic.', 'Tylko gdy pytasz Claude: podsumowanie dziennika (treningi, przejazdy, notatki, 30 dni samopoczucia, cele) albo 8 klatek wybranego filmu trafia do Anthropic.')}</li>
          <li>{t(`Model: Claude Opus 5.5. If it declines a request, another Claude model answers automatically.`, `Model: Claude Opus 5.5. Jeśli odmówi, automatycznie odpowie inny model Claude.`)}</li>
        </ul>
        {aiKey ? (
          <div className="flex flex-wrap items-center gap-2 rounded-xl bg-card-2 p-3">
            <Badge tone="green">{t('Connected', 'Połączono')}</Badge>
            <span className="num text-[13px]">sk-ant-…{aiKey.slice(-4)}</span>
            <Button size="sm" variant="ghost" onClick={async () => { await setAiKey(''); toast.success(t('Claude disconnected', 'Claude odłączony')); }}>{t('Remove key', 'Usuń klucz')}</Button>
          </div>
        ) : (
          <form onSubmit={(e) => { e.preventDefault(); void saveKey(); }} className="space-y-2">
            <Field label={t('Anthropic API key', 'Klucz API Anthropic')}><Input type="password" autoComplete="off" value={k} onChange={(e) => setK(e.target.value)} placeholder="sk-ant-…" /></Field>
            <Button type="submit" variant="primary" disabled={!k.trim()}>{t('Connect', 'Połącz')}</Button>
          </form>
        )}
      </div>
    </Card>
  );
}

