'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Archive, Camera, Pencil, Plus, Trash2, Warehouse, Wrench } from 'lucide-react';
import { toast } from 'sonner';
import { usePrefs } from '@/lib/i18n';
import { db, now, save, uid } from '@/lib/db';
import { useData, type Data } from '@/lib/stats';
import { equipmentStats } from '@/lib/analysis';
import { storePhoto } from '@/lib/media';
import { useBlobUrl } from '@/lib/hooks';
import { discName, EQUIP, label, SNOW } from '@/lib/labels';
import { EQUIP_KINDS, RACE_DISCIPLINES, type Discipline, type EquipKind, type Equipment, type Service } from '@/lib/types';
import { cn, fmtDate, today } from '@/lib/util';
import { Badge, Button, Card, Chips, Empty, Field, Input, KV, NumInput, PageHeader, Select, Sheet, Spinner, Switch, Textarea, useConfirm } from './ui';
import { EquipThumb } from './fields';

export function EquipmentView() {
  const { t, lang } = usePrefs();
  const data = useData();
  const [kind, setKind] = useState<EquipKind | undefined>();
  const [retired, setRetired] = useState(false);
  const [edit, setEdit] = useState<Partial<Equipment> | null>(null);
  const [open, setOpen] = useState<string | null>(null);

  const items = useMemo(() => {
    if (!data) return [];
    return data.equipment.filter((e) => (!kind || e.kind === kind) && (retired || !e.retired))
      .map((e) => ({ e, st: equipmentStats(data, e) }))
      .sort((a, b) => EQUIP_KINDS.indexOf(a.e.kind) - EQUIP_KINDS.indexOf(b.e.kind) || (b.st.lastUsed || '').localeCompare(a.st.lastUsed || '') || a.e.brand.localeCompare(b.e.brand));
  }, [data, kind, retired]);
  if (!data) return <div className="flex justify-center py-20"><Spinner /></div>;
  const kinds = EQUIP_KINDS.filter((k) => data.equipment.some((e) => e.kind === k));
  const current = open ? data.equipment.find((e) => e.id === open) : undefined;

  return (
    <div className="space-y-5">
      <PageHeader title={t('Equipment', 'Sprzęt')} subtitle={t('Your ski garage: usage, service history and how each pair performs.', 'Twój garaż: użycie, serwis i to, jak sprawuje się każda para.')}
        actions={<Button variant="primary" onClick={() => setEdit({ kind: kind || 'skis' })}><Plus className="h-4 w-4" />{t('Add equipment', 'Dodaj sprzęt')}</Button>} />
      {data.equipment.length ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Chips size="sm" options={kinds.map((k) => ({ value: k, label: label(lang, EQUIP[k]) }))} value={kind} onChange={setKind} />
          {data.equipment.some((e) => e.retired) ? <div className="w-[230px]"><Switch checked={retired} onChange={setRetired} label={t('Show retired', 'Pokaż wycofany')} /></div> : null}
        </div>
      ) : null}
      {!items.length ? (
        <Empty icon={<Warehouse />} title={data.equipment.length ? t('Nothing here', 'Nic tu nie ma') : t('Your garage is empty', 'Twój garaż jest pusty')} text={t('Add your skis, boots and the rest. Pick them in your sessions and the diary works out days used, runs, gates and ratings.', 'Dodaj narty, buty i resztę. Wybieraj je w treningach, a dziennik policzy dni, przejazdy, bramki i oceny.')}
          action={<Button variant="primary" onClick={() => setEdit({ kind: 'skis' })}><Plus className="h-4 w-4" />{t('Add equipment', 'Dodaj sprzęt')}</Button>} />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {items.map(({ e, st }) => (
            <button key={e.id} type="button" onClick={() => setOpen(e.id)} className="card flex gap-3 p-3.5 text-left transition hover:bg-card-2 active:scale-[0.99]">
              <EquipThumb e={e} size={64} />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="truncate text-[15px] font-semibold">{`${e.brand} ${e.model}`.trim() || label(lang, EQUIP[e.kind])}</span>
                  {e.discipline ? <Badge tone="blue">{e.discipline}</Badge> : null}
                  {e.retired ? <Badge>{t('Retired', 'Wycofane')}</Badge> : null}
                  {e.demo ? <Badge tone="demo">Demo</Badge> : null}
                </div>
                <div className="truncate text-[12.5px] text-text-3">{label(lang, EQUIP[e.kind])}{e.length ? ` · ${e.length} cm` : ''}{e.radius ? ` · R ${e.radius} m` : ''}{e.skiNo ? ` · #${e.skiNo}` : ''}</div>
                <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[12.5px] text-text-2">
                  <span><b className="num">{st.days}</b> {t('days', 'dni')}</span>
                  <span><b className="num">{st.runs}</b> {t('runs', 'przejazdów')}</span>
                  {e.kind === 'skis' ? <span><b className="num">{st.gates.toLocaleString()}</b> {t('gates', 'bramek')}</span> : null}
                  {st.avgRating != null ? <span>★ <b className="num">{st.avgRating.toFixed(1)}</b> <span className="text-text-3">n = {st.ratedN}</span></span> : null}
                </div>
                {e.kind === 'skis' ? <div className={cn('mt-1 text-[12px]', st.daysSinceService != null && st.usedSinceService >= 5 ? 'text-gold' : 'text-text-3')}>
                  <Wrench className="mr-1 inline h-3 w-3" />{st.lastService ? t(`Serviced ${st.daysSinceService} days ago · used ${st.usedSinceService} days since`, `Serwis ${st.daysSinceService} dni temu · ${st.usedSinceService} dni użycia od tego czasu`) : t('No service recorded', 'Brak zapisanego serwisu')}
                </div> : null}
              </div>
            </button>
          ))}
        </div>
      )}
      {current ? <EquipmentDetail e={current} data={data} onClose={() => setOpen(null)} onEdit={() => setEdit(current)} /> : null}
      <EquipmentForm value={edit} onClose={() => setEdit(null)} />
    </div>
  );
}

function EquipmentDetail({ e, data, onClose, onEdit }: { e: Equipment; data: Data; onClose: () => void; onEdit: () => void }) {
  const { t, lang, locale } = usePrefs();
  const confirm = useConfirm();
  const st = equipmentStats(data, e);
  const services = data.services.filter((s) => s.equipmentId === e.id).sort((a, b) => b.date.localeCompare(a.date));
  const [svc, setSvc] = useState<Partial<Service> | null>(null);
  const photo = useBlobUrl(e.photoId);
  return (
    <Sheet open onOpenChange={(o) => { if (!o) onClose(); }} size="lg" title={`${e.brand} ${e.model}`.trim() || label(lang, EQUIP[e.kind])} description={`${label(lang, EQUIP[e.kind])}${e.discipline ? ` · ${discName(lang, e.discipline)}` : ''}`}
      footer={<>
        <Button variant="ghost" className="mr-auto text-bad" onClick={async () => { if (await confirm({ title: t('Delete this equipment?', 'Usunąć ten sprzęt?'), body: t('Its service history is deleted too. Sessions keep their other details.', 'Historia serwisu też zostanie usunięta. Treningi zachowają pozostałe dane.'), danger: true, confirm: t('Delete', 'Usuń') })) { await db.services.where('equipmentId').equals(e.id).delete(); if (e.photoId) await db.blobs.delete(e.photoId); await db.equipment.delete(e.id); onClose(); toast.success(t('Deleted.', 'Usunięto.')); } }}><Trash2 className="h-4 w-4" />{t('Delete', 'Usuń')}</Button>
        <Button onClick={() => save(db.equipment, { ...e, retired: !e.retired })}><Archive className="h-4 w-4" />{e.retired ? t('Back in use', 'Przywróć') : t('Retire', 'Wycofaj')}</Button>
        <Button variant="primary" onClick={onEdit}><Pencil className="h-4 w-4" />{t('Edit', 'Edytuj')}</Button>
      </>}>
      <div className="grid gap-4 md:grid-cols-[200px_1fr]">
        <div>
          {photo ? <img src={photo} alt="" className="max-h-72 w-full rounded-2xl object-cover md:aspect-square md:max-h-none" /> : <div className="flex h-20 w-full items-center justify-center gap-2 rounded-2xl bg-card-2 text-[13px] text-text-3 md:aspect-square md:h-auto md:flex-col"><Camera className="h-6 w-6" />{t('No photo yet. Add one with Edit.', 'Brak zdjęcia. Dodaj je przez Edytuj.')}</div>}
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          <Mini label={t('Days used', 'Dni użycia')} value={st.days} />
          <Mini label={t('Runs completed', 'Przejazdy')} value={st.runs} />
          <Mini label={t('Gates completed', 'Bramki')} value={st.gates.toLocaleString(locale)} />
          <Mini label={t('Since last service', 'Od serwisu')} value={st.lastService ? t(`${st.daysSinceService} days`, `${st.daysSinceService} dni`) : '–'} sub={st.lastService ? t(`${st.usedSinceService} days on snow`, `${st.usedSinceService} dni na śniegu`) : t('no service yet', 'brak serwisu')} />
          <Mini label={t('Session rating', 'Ocena treningów')} value={st.avgRating != null ? st.avgRating.toFixed(1) : '–'} sub={`n = ${st.ratedN}`} />
          <Mini label={t('Run rating', 'Ocena przejazdów')} value={st.avgRunRating != null ? st.avgRunRating.toFixed(1) : '–'} sub={`n = ${st.runRatedN}`} />
          <Mini label={t('Best-rated snow', 'Najlepszy śnieg')} value={st.preferredSnow ? label(lang, SNOW[st.preferredSnow.snow].name) : '–'} sub={st.preferredSnow ? `★ ${st.preferredSnow.avg.toFixed(1)} · n = ${st.preferredSnow.n}` : t('needs 2+ rated sessions per snow', 'potrzeba 2+ ocen na rodzaj śniegu')} />
          <Mini label={t('Most used on', 'Najczęściej na')} value={st.mostSnow ? label(lang, SNOW[st.mostSnow.snow].name) : '–'} sub={st.mostSnow ? t(`${st.mostSnow.n} sessions`, `${st.mostSnow.n} treningów`) : undefined} />
          <Mini label={t('Last used', 'Ostatnio')} value={st.lastUsed ? fmtDate(st.lastUsed, locale, { day: 'numeric', month: 'short' }) : '–'} />
        </div>
      </div>
      <div className="mt-4 grid gap-x-6 sm:grid-cols-2">
        <div>
          {e.length ? <KV k={t('Length', 'Długość')} v={`${e.length} cm`} /> : null}
          {e.radius ? <KV k={t('Radius', 'Promień')} v={`${e.radius} m`} /> : null}
          {e.serial ? <KV k={t('Serial number', 'Numer seryjny')} v={e.serial} /> : null}
          {e.skiNo ? <KV k={t('Ski number', 'Numer nart')} v={e.skiNo} /> : null}
          {e.purchaseDate ? <KV k={t('Bought', 'Zakup')} v={fmtDate(e.purchaseDate, locale)} /> : null}
        </div>
        <div>
          {e.binding ? <KV k={t('Binding', 'Wiązanie')} v={e.binding} /> : null}
          {e.structure ? <KV k={t('Base structure', 'Struktura ślizgu')} v={e.structure} /> : null}
          {e.sideEdge != null ? <KV k={t('Side edge angle', 'Kąt krawędzi bocznej')} v={`${e.sideEdge}°`} /> : null}
          {e.baseEdge != null ? <KV k={t('Base edge angle', 'Kąt krawędzi dolnej')} v={`${e.baseEdge}°`} /> : null}
        </div>
      </div>
      {e.notes ? <p className="mt-3 whitespace-pre-wrap rounded-xl bg-card-2 p-3 text-[14px]">{e.notes}</p> : null}

      <div className="mt-5 flex items-center justify-between">
        <h3 className="flex items-center gap-1.5 text-[15px] font-bold"><Wrench className="h-4 w-4" />{t('Service history', 'Historia serwisu')}</h3>
        <Button size="sm" onClick={() => setSvc({ date: today(), equipmentId: e.id })}><Plus className="h-4 w-4" />{t('Add service', 'Dodaj serwis')}</Button>
      </div>
      {services.length ? (
        <ul className="mt-2 space-y-2">
          {services.map((s) => (
            <li key={s.id} className="rounded-xl border border-line p-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[14px] font-semibold">{fmtDate(s.date, locale)}{s.technician ? <span className="font-normal text-text-3"> · {s.technician}</span> : null}</div>
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    {s.wax ? <Badge tone="blue">{t('Wax', 'Wosk')}: {s.wax}</Badge> : null}
                    {s.edges ? <Badge>{t('Edges sharpened', 'Ostrzenie krawędzi')}</Badge> : null}
                    {s.grind ? <Badge>{t('Base grind', 'Szlif ślizgu')}</Badge> : null}
                    {s.structure ? <Badge>{t('Structure', 'Struktura')}: {s.structure}</Badge> : null}
                    {s.repairs ? <Badge tone="gold">{t('Repair', 'Naprawa')}: {s.repairs}</Badge> : null}
                  </div>
                  {s.notes ? <p className="mt-1 text-[13px] text-text-2">{s.notes}</p> : null}
                </div>
                <div className="flex shrink-0">
                  <Button size="icon-sm" variant="ghost" aria-label={t('Edit', 'Edytuj')} onClick={() => setSvc(s)}><Pencil className="h-4 w-4" /></Button>
                  <Button size="icon-sm" variant="ghost" aria-label={t('Delete', 'Usuń')} onClick={async () => { if (await confirm({ title: t('Delete this service?', 'Usunąć ten serwis?'), danger: true, confirm: t('Delete', 'Usuń') })) await db.services.delete(s.id); }}><Trash2 className="h-4 w-4" /></Button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      ) : <p className="mt-2 text-sm text-text-2">{t('No service recorded yet.', 'Brak zapisanego serwisu.')}</p>}
      <ServiceForm value={svc} onClose={() => setSvc(null)} />
    </Sheet>
  );
}

function Mini({ label: l, value, sub }: { label: string; value: React.ReactNode; sub?: React.ReactNode }) {
  return <div className="rounded-xl bg-card-2 p-2.5"><div className="truncate text-[11.5px] text-text-3">{l}</div><div className="num truncate text-[16px] font-bold">{value}</div>{sub ? <div className="truncate text-[11px] text-text-3">{sub}</div> : null}</div>;
}

function ServiceForm({ value, onClose }: { value: Partial<Service> | null; onClose: () => void }) {
  const { t } = usePrefs();
  const [s, setS] = useState<Partial<Service>>({});
  useEffect(() => { if (value) setS(value); }, [value]);
  return (
    <Sheet open={!!value} onOpenChange={(o) => { if (!o) onClose(); }} title={s.id ? t('Edit service', 'Edytuj serwis') : t('Add service', 'Dodaj serwis')}
      footer={<Button variant="primary" onClick={async () => {
        await save(db.services, { id: s.id || uid(), equipmentId: s.equipmentId!, date: s.date || today(), wax: s.wax?.trim() || undefined, edges: !!s.edges, grind: !!s.grind, structure: s.structure?.trim() || undefined, repairs: s.repairs?.trim() || undefined, technician: s.technician?.trim() || undefined, notes: s.notes?.trim() || undefined, createdAt: s.createdAt ?? now(), updatedAt: now() } as Service);
        toast.success(t('Service saved.', 'Zapisano serwis.'));
        onClose();
      }}>{t('Save', 'Zapisz')}</Button>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('Date', 'Data')}><Input type="date" value={s.date || ''} onChange={(e) => setS({ ...s, date: e.target.value })} /></Field>
        <Field label={t('Technician', 'Serwisant')} optional><Input value={s.technician || ''} onChange={(e) => setS({ ...s, technician: e.target.value })} /></Field>
        <Field label={t('Wax used', 'Użyty wosk')} optional><Input value={s.wax || ''} onChange={(e) => setS({ ...s, wax: e.target.value })} placeholder={t('e.g. cold racing wax', 'np. zimny wosk startowy')} /></Field>
        <Field label={t('Structure change', 'Zmiana struktury')} optional><Input value={s.structure || ''} onChange={(e) => setS({ ...s, structure: e.target.value })} /></Field>
        <div className="sm:col-span-2"><Switch checked={!!s.edges} onChange={(v) => setS({ ...s, edges: v })} label={t('Edges sharpened', 'Ostrzenie krawędzi')} /><Switch checked={!!s.grind} onChange={(v) => setS({ ...s, grind: v })} label={t('Base grinding', 'Szlif ślizgu')} /></div>
        <Field label={t('Repairs', 'Naprawy')} optional className="sm:col-span-2"><Input value={s.repairs || ''} onChange={(e) => setS({ ...s, repairs: e.target.value })} /></Field>
        <Field label={t('Notes', 'Notatki')} optional className="sm:col-span-2"><Textarea rows={2} value={s.notes || ''} onChange={(e) => setS({ ...s, notes: e.target.value })} /></Field>
      </div>
    </Sheet>
  );
}

function EquipmentForm({ value, onClose }: { value: Partial<Equipment> | null; onClose: () => void }) {
  const { t, lang } = usePrefs();
  const [e, setE] = useState<Partial<Equipment>>({});
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => { if (value) setE(value); }, [value]);
  const photo = useBlobUrl(e.photoId);
  const skis = e.kind === 'skis';
  const set = (p: Partial<Equipment>) => setE((x) => ({ ...x, ...p }));
  return (
    <Sheet open={!!value} onOpenChange={(o) => { if (!o) onClose(); }} size="lg" title={e.id ? t('Edit equipment', 'Edytuj sprzęt') : t('Add equipment', 'Dodaj sprzęt')}
      footer={<Button variant="primary" loading={busy} disabled={!e.brand?.trim() && !e.model?.trim()} onClick={async () => {
        setBusy(true);
        await save(db.equipment, { ...e, id: e.id || uid(), kind: (e.kind || 'skis') as EquipKind, brand: e.brand?.trim() || '', model: e.model?.trim() || '', createdAt: e.createdAt ?? now(), updatedAt: now() } as Equipment);
        setBusy(false);
        toast.success(t('Saved to your garage.', 'Zapisano w garażu.'));
        onClose();
      }}>{t('Save', 'Zapisz')}</Button>}>
      <div className="mb-3 flex items-center gap-3">
        <div className="h-20 w-20 overflow-hidden rounded-2xl bg-card-2">{photo ? <img src={photo} alt="" className="h-full w-full object-cover" /> : <div className="flex h-full w-full items-center justify-center text-text-3"><Camera className="h-6 w-6" /></div>}</div>
        <div className="flex flex-col gap-1.5">
          <Button size="sm" onClick={() => file.current?.click()}><Camera className="h-4 w-4" />{photo ? t('Change photo', 'Zmień zdjęcie') : t('Add a photo', 'Dodaj zdjęcie')}</Button>
          {photo ? <Button size="sm" variant="ghost" onClick={() => set({ photoId: undefined })}>{t('Remove photo', 'Usuń zdjęcie')}</Button> : null}
        </div>
        <input ref={file} type="file" accept="image/*" className="hidden" onChange={async (ev) => { const f = ev.target.files?.[0]; ev.target.value = ''; if (!f) return; const id = await storePhoto(f, 900); set({ photoId: id }); }} />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('Type', 'Rodzaj')}><Select value={e.kind || 'skis'} onChange={(ev) => set({ kind: ev.target.value as EquipKind })}>{EQUIP_KINDS.map((k) => <option key={k} value={k}>{label(lang, EQUIP[k])}</option>)}</Select></Field>
        <Field label={t('Discipline', 'Konkurencja')} optional><Select value={e.discipline || ''} onChange={(ev) => set({ discipline: (ev.target.value || undefined) as Discipline })}><option value="">—</option>{RACE_DISCIPLINES.map((d) => <option key={d} value={d}>{d} · {discName(lang, d)}</option>)}</Select></Field>
        <Field label={t('Brand', 'Marka')}><Input value={e.brand || ''} onChange={(ev) => set({ brand: ev.target.value })} /></Field>
        <Field label={t('Model', 'Model')}><Input value={e.model || ''} onChange={(ev) => set({ model: ev.target.value })} /></Field>
        {skis ? <>
          <Field label={t('Length', 'Długość')} optional><NumInput value={e.length} onChange={(v) => set({ length: v })} unit="cm" /></Field>
          <Field label={t('Radius', 'Promień')} optional><NumInput value={e.radius} onChange={(v) => set({ radius: v })} unit="m" step={0.1} /></Field>
          <Field label={t('Ski identification number', 'Numer identyfikacyjny nart')} optional><Input value={e.skiNo || ''} onChange={(ev) => set({ skiNo: ev.target.value })} /></Field>
          <Field label={t('Binding model', 'Model wiązania')} optional><Input value={e.binding || ''} onChange={(ev) => set({ binding: ev.target.value })} /></Field>
          <Field label={t('Base structure', 'Struktura ślizgu')} optional><Input value={e.structure || ''} onChange={(ev) => set({ structure: ev.target.value })} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t('Side edge', 'Krawędź boczna')} optional><NumInput value={e.sideEdge} onChange={(v) => set({ sideEdge: v })} unit="°" step={0.5} /></Field>
            <Field label={t('Base edge', 'Krawędź dolna')} optional><NumInput value={e.baseEdge} onChange={(v) => set({ baseEdge: v })} unit="°" step={0.1} /></Field>
          </div>
        </> : null}
        <Field label={t('Serial number', 'Numer seryjny')} optional><Input value={e.serial || ''} onChange={(ev) => set({ serial: ev.target.value })} /></Field>
        <Field label={t('Purchase date', 'Data zakupu')} optional><Input type="date" value={e.purchaseDate || ''} onChange={(ev) => set({ purchaseDate: ev.target.value || undefined })} /></Field>
        <Field label={t('Notes', 'Notatki')} optional className="sm:col-span-2"><Textarea rows={3} value={e.notes || ''} onChange={(ev) => set({ notes: ev.target.value })} /></Field>
      </div>
    </Sheet>
  );
}
