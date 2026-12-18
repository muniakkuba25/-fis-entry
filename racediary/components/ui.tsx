'use client';
import * as Dialog from '@radix-ui/react-dialog';
import * as RSlider from '@radix-ui/react-slider';
import * as RSwitch from '@radix-ui/react-switch';
import * as RTabs from '@radix-ui/react-tabs';
import * as DM from '@radix-ui/react-dropdown-menu';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Check, ChevronDown, LoaderCircle as Loader2, Ellipsis as MoreHorizontal, X } from 'lucide-react';
import {
  Children, cloneElement, createContext, forwardRef, isValidElement, useCallback, useContext, useEffect, useId, useRef, useState,
  type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes,
} from 'react';
import { cn, num } from '@/lib/util';
import { usePrefs } from '@/lib/i18n';

/* ---------------- buttons ---------------- */
type BtnVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'gold' | 'outline';
type BtnSize = 'sm' | 'md' | 'lg' | 'icon' | 'icon-sm';
const btnBase = 'inline-flex items-center justify-center gap-2 rounded-full font-semibold transition-[transform,background-color,color,filter] duration-150 active:scale-[.97] disabled:opacity-40 disabled:pointer-events-none select-none whitespace-nowrap';
const btnV: Record<BtnVariant, string> = {
  primary: 'bg-accent text-accent-ink hover:brightness-110',
  secondary: 'bg-card-2 text-text hover:bg-card-3',
  ghost: 'text-text-2 hover:text-text hover:bg-card-2',
  danger: 'bg-bad-soft text-bad hover:bg-bad hover:text-white',
  gold: 'bg-gold text-black hover:brightness-110',
  outline: 'border border-line-strong text-text hover:bg-card-2',
};
const btnS: Record<BtnSize, string> = {
  sm: 'h-8 px-3 text-[13px]',
  md: 'h-10 px-4 text-sm',
  lg: 'h-12 px-6 text-[15px]',
  icon: 'h-10 w-10 shrink-0',
  'icon-sm': 'h-8 w-8 shrink-0',
};
export const btnClass = (variant: BtnVariant = 'secondary', size: BtnSize = 'md', extra?: string) => cn(btnBase, btnV[variant], btnS[size], extra);

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: BtnVariant; size?: BtnSize; loading?: boolean };
export const Button = forwardRef<HTMLButtonElement, BtnProps>(function Button({ variant = 'secondary', size = 'md', loading, className, children, disabled, type, ...rest }, ref) {
  return (
    <button ref={ref} type={type || 'button'} className={btnClass(variant, size, className)} disabled={disabled || loading} {...rest}>
      {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
      {children}
    </button>
  );
});
export function LinkButton({ href, variant = 'secondary', size = 'md', className, children, ...rest }: { href: string; variant?: BtnVariant; size?: BtnSize; className?: string; children: ReactNode; title?: string; 'aria-label'?: string }) {
  return <Link href={href} className={btnClass(variant, size, className)} {...rest}>{children}</Link>;
}

/* ---------------- layout ---------------- */
export function Card({ className, children, as: As = 'div', ...rest }: { className?: string; children?: ReactNode; as?: 'div' | 'section' | 'article' } & Record<string, unknown>) {
  return <As className={cn('card p-4 sm:p-5', className)} {...rest}>{children}</As>;
}
export function CardTitle({ icon, title, action, sub, className }: { icon?: ReactNode; title: ReactNode; action?: ReactNode; sub?: ReactNode; className?: string }) {
  return (
    <div className={cn('mb-3 flex items-start justify-between gap-3', className)}>
      <div className="min-w-0">
        <h2 className="flex items-center gap-2 text-[15px] font-semibold tracking-tight">{icon ? <span className="text-accent [&>svg]:h-4 [&>svg]:w-4">{icon}</span> : null}{title}</h2>
        {sub ? <p className="mt-0.5 text-[13px] text-text-3">{sub}</p> : null}
      </div>
      {action}
    </div>
  );
}
export function PageHeader({ title, subtitle, actions, back, eyebrow }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode; back?: string | boolean; eyebrow?: ReactNode }) {
  const router = useRouter();
  const { t } = usePrefs();
  return (
    <header className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        {back ? (
          <button type="button" onClick={() => (typeof back === 'string' ? router.push(back) : router.back())} className="mb-2 -ml-1 inline-flex items-center gap-1 rounded-full px-1 py-0.5 text-sm text-accent hover:underline">
            <ArrowLeft className="h-4 w-4" aria-hidden />{t('Back', 'Wstecz')}
          </button>
        ) : null}
        {eyebrow ? <div className="mb-1 text-[12px] font-semibold uppercase tracking-[.08em] text-text-3">{eyebrow}</div> : null}
        <h1 className="h-display text-[28px] leading-tight sm:text-[34px]">{title}</h1>
        {subtitle ? <p className="mt-1 text-[15px] text-text-2">{subtitle}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  );
}
export function Section({ title, children, action, className }: { title?: ReactNode; children: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <section className={cn('mb-6', className)}>
      {title ? <div className="mb-2.5 flex items-center justify-between gap-2 px-1"><h2 className="text-[13px] font-semibold uppercase tracking-[.07em] text-text-3">{title}</h2>{action}</div> : null}
      {children}
    </section>
  );
}
export function Empty({ icon, title, text, action, className }: { icon?: ReactNode; title: ReactNode; text?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn('flex flex-col items-center justify-center rounded-[20px] border border-dashed border-line-strong px-6 py-10 text-center', className)}>
      {icon ? <div className="mb-3 text-text-3">{icon}</div> : null}
      <div className="text-[15px] font-semibold">{title}</div>
      {text ? <p className="mt-1 max-w-sm text-sm text-text-2">{text}</p> : null}
      {action ? <div className="mt-4 flex flex-wrap justify-center gap-2">{action}</div> : null}
    </div>
  );
}
export function Spinner({ className }: { className?: string }) { return <Loader2 className={cn('h-5 w-5 animate-spin text-text-3', className)} aria-label="Loading" />; }
export function Skeleton({ className }: { className?: string }) { return <div className={cn('animate-pulse rounded-xl bg-card-2', className)} />; }

/* ---------------- badges ---------------- */
type Tone = 'blue' | 'gold' | 'gray' | 'green' | 'red' | 'demo' | 'outline';
const toneCls: Record<Tone, string> = {
  blue: 'bg-accent-soft text-accent',
  gold: 'bg-gold-soft text-gold',
  gray: 'bg-card-2 text-text-2',
  green: 'bg-good-soft text-good',
  red: 'bg-bad-soft text-bad',
  demo: 'bg-[repeating-linear-gradient(45deg,var(--card-2),var(--card-2)_4px,var(--card-3)_4px,var(--card-3)_8px)] text-text-2',
  outline: 'border border-line-strong text-text-2',
};
export function Badge({ tone = 'gray', children, className, title }: { tone?: Tone; children: ReactNode; className?: string; title?: string }) {
  return <span title={title} className={cn('inline-flex h-[22px] items-center gap-1 rounded-full px-2 text-[11.5px] font-semibold leading-none whitespace-nowrap', toneCls[tone], className)}>{children}</span>;
}
export function Dot({ color, className }: { color: string; className?: string }) {
  return <span aria-hidden className={cn('inline-block h-2.5 w-2.5 shrink-0 rounded-full', className)} style={{ background: color }} />;
}

/* ---------------- form controls ---------------- */
export function Field({ label, hint, children, className, htmlFor, optional }: { label?: ReactNode; hint?: ReactNode; children: ReactNode; className?: string; htmlFor?: string; optional?: boolean }) {
  const { t } = usePrefs();
  const auto = useId();
  // Link the label to a single text control so tapping the label focuses it and screen readers announce it.
  if (label && !htmlFor && Children.count(children) === 1 && isValidElement(children)) {
    const el = children as React.ReactElement<{ id?: string }>;
    const labelable = el.type === Input || el.type === Textarea || el.type === Select || el.type === NumInput || el.type === 'input' || el.type === 'select' || el.type === 'textarea';
    if (labelable) {
      htmlFor = el.props.id || auto;
      if (!el.props.id) children = cloneElement(el, { id: auto });
    }
  }
  return (
    <div className={cn('flex min-w-0 flex-col gap-1.5', className)}>
      {label ? (
        <label htmlFor={htmlFor} className="text-[13px] font-medium text-text-2">
          {label}{optional ? <span className="ml-1 font-normal text-text-3">({t('optional', 'opcjonalnie')})</span> : null}
        </label>
      ) : null}
      {children}
      {hint ? <p className="text-[12px] text-text-3">{hint}</p> : null}
    </div>
  );
}
export const inputCls = 'h-11 w-full min-w-0 rounded-xl border border-transparent bg-card-2 px-3.5 text-[15px] text-text placeholder:text-text-3 outline-none transition focus:border-accent focus:bg-card';
export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...rest }, ref) {
  return <input ref={ref} className={cn(inputCls, className)} {...rest} />;
});
export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea({ className, ...rest }, ref) {
  return <textarea ref={ref} className={cn(inputCls, 'h-auto min-h-[88px] py-2.5 leading-relaxed', className)} {...rest} />;
});
export function Select({ className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <div className={cn('relative', className)}>
      <select className={cn(inputCls, 'appearance-none pr-9')} {...rest}>{children}</select>
      <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-3" aria-hidden />
    </div>
  );
}
/** Number input that keeps the user's typing (comma or dot) and reports a number or undefined. */
export function NumInput({ value, onChange, unit, className, placeholder, id, min, max, step, ...rest }: { value?: number; onChange: (v: number | undefined) => void; unit?: string; className?: string; placeholder?: string; id?: string; min?: number; max?: number; step?: number; 'aria-label'?: string }) {
  const [text, setText] = useState(value == null ? '' : String(value));
  const last = useRef(value);
  useEffect(() => {
    if (value !== last.current) { last.current = value; setText(value == null ? '' : String(value)); }
  }, [value]);
  return (
    <div className={cn('relative', className)}>
      <input
        id={id}
        inputMode="decimal"
        className={cn(inputCls, unit ? 'pr-12' : '', 'num')}
        value={text}
        placeholder={placeholder}
        onChange={(e) => {
          setText(e.target.value);
          let n = num(e.target.value);
          if (n != null && min != null && n < min) n = min;
          if (n != null && max != null && n > max) n = max;
          last.current = n;
          onChange(n);
        }}
        data-step={step}
        {...rest}
      />
      {unit ? <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-[13px] text-text-3">{unit}</span> : null}
    </div>
  );
}

export interface Opt<T extends string> { value: T; label: ReactNode; icon?: ReactNode; desc?: ReactNode; color?: string }
/** Chips: single choice (value) or multi (values). Tapping a selected single chip clears it when `clearable`. */
export function Chips<T extends string>({ options, value, values, onChange, onChangeMulti, clearable = true, size = 'md', className }: {
  options: Opt<T>[]; value?: T; values?: T[]; onChange?: (v: T | undefined) => void; onChangeMulti?: (v: T[]) => void; clearable?: boolean; size?: 'sm' | 'md'; className?: string;
}) {
  const multi = !!onChangeMulti;
  return (
    <div className={cn('flex flex-wrap gap-2', className)} role={multi ? 'group' : 'radiogroup'}>
      {options.map((o) => {
        const on = multi ? !!values?.includes(o.value) : value === o.value;
        return (
          <button
            key={o.value}
            type="button"
            role={multi ? 'checkbox' : 'radio'}
            aria-checked={on}
            onClick={() => {
              if (multi) onChangeMulti!(on ? values!.filter((x) => x !== o.value) : [...(values || []), o.value]);
              else onChange?.(on && clearable ? undefined : o.value);
            }}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full border font-medium transition active:scale-[.97]',
              size === 'sm' ? 'h-8 px-3 text-[13px]' : 'h-10 px-3.5 text-sm',
              on ? 'border-accent bg-accent-soft text-text' : 'border-line bg-card-2 text-text-2 hover:text-text',
            )}
          >
            {o.color ? <Dot color={o.color} /> : null}
            {o.icon}
            {o.label}
            {on && multi ? <Check className="h-3.5 w-3.5 text-accent" aria-hidden /> : null}
          </button>
        );
      })}
    </div>
  );
}
/** Big selectable cards with an icon and a description (one tap per answer). */
export function ChoiceCards<T extends string>({ options, value, values, onChange, onChangeMulti, cols = 2, className }: {
  options: Opt<T>[]; value?: T; values?: T[]; onChange?: (v: T | undefined) => void; onChangeMulti?: (v: T[]) => void; cols?: 2 | 3 | 4 | 5; className?: string;
}) {
  const multi = !!onChangeMulti;
  const grid = { 2: 'grid-cols-2', 3: 'grid-cols-2 sm:grid-cols-3', 4: 'grid-cols-2 sm:grid-cols-4', 5: 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-5' }[cols];
  return (
    <div className={cn('grid gap-2.5', grid, className)} role={multi ? 'group' : 'radiogroup'}>
      {options.map((o) => {
        const on = multi ? !!values?.includes(o.value) : value === o.value;
        return (
          <button
            key={o.value}
            type="button"
            role={multi ? 'checkbox' : 'radio'}
            aria-checked={on}
            onClick={() => (multi ? onChangeMulti!(on ? values!.filter((x) => x !== o.value) : [...(values || []), o.value]) : onChange?.(on ? undefined : o.value))}
            className={cn(
              'relative flex min-h-[84px] flex-col items-start gap-1.5 rounded-2xl border p-3.5 text-left transition active:scale-[.98]',
              on ? 'border-accent bg-accent-soft' : 'border-line bg-card-2 hover:border-line-strong',
            )}
          >
            <div className="flex w-full items-center justify-between gap-2">
              <span className={cn('text-[22px] leading-none', on ? 'text-accent' : 'text-text-2')} style={o.color ? { color: o.color } : undefined}>{o.icon}</span>
              <span className={cn('flex h-5 w-5 items-center justify-center rounded-full border', on ? 'border-accent bg-accent text-accent-ink' : 'border-line-strong')}>{on ? <Check className="h-3 w-3" aria-hidden /> : null}</span>
            </div>
            <span className="text-[15px] font-semibold leading-tight">{o.label}</span>
            {o.desc ? <span className="text-[12.5px] leading-snug text-text-2">{o.desc}</span> : null}
          </button>
        );
      })}
    </div>
  );
}
export function Segmented<T extends string>({ options, value, onChange, className, size = 'md' }: { options: Opt<T>[]; value: T; onChange: (v: T) => void; className?: string; size?: 'sm' | 'md' }) {
  return (
    <div className={cn('inline-flex max-w-full overflow-x-auto rounded-full bg-card-2 p-1 no-scrollbar', className)} role="tablist">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="tab"
          aria-selected={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn('inline-flex shrink-0 items-center gap-1.5 rounded-full font-semibold transition', size === 'sm' ? 'h-7 px-3 text-[12.5px]' : 'h-8 px-3.5 text-[13px]', value === o.value ? 'bg-card text-text shadow-sm' : 'text-text-2 hover:text-text')}
        >
          {o.color ? <Dot color={o.color} /> : null}{o.icon}{o.label}
        </button>
      ))}
    </div>
  );
}
/** 1–10 slider with a visible value; undefined = not answered. */
export function Rating10({ value, onChange, label, low, high, id }: { value?: number; onChange: (v: number | undefined) => void; label?: ReactNode; low?: string; high?: string; id?: string }) {
  const { t } = usePrefs();
  return (
    <div className="rounded-2xl bg-card-2 p-3.5">
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="text-sm font-medium" id={id}>{label}</span>
        <span className="flex items-center gap-2">
          {value != null ? <button type="button" className="text-[12px] text-text-3 hover:text-text" onClick={() => onChange(undefined)}>{t('Clear', 'Wyczyść')}</button> : null}
          <span className={cn('num min-w-[44px] rounded-full px-2 py-0.5 text-center text-sm font-bold', value != null ? 'bg-accent text-accent-ink' : 'bg-card-3 text-text-3')}>{value != null ? `${value}/10` : '–'}</span>
        </span>
      </div>
      <RSlider.Root className="relative flex h-7 w-full touch-none select-none items-center" min={1} max={10} step={1} value={[value ?? 5]} onValueChange={(v) => onChange(v[0])} aria-labelledby={id}>
        <RSlider.Track className="relative h-1.5 grow rounded-full bg-card-3">
          <RSlider.Range className={cn('absolute h-full rounded-full', value != null ? 'bg-accent' : 'bg-transparent')} />
        </RSlider.Track>
        <RSlider.Thumb className={cn('block h-6 w-6 rounded-full border-2 shadow-md transition', value != null ? 'border-accent bg-white' : 'border-line-strong bg-card')} aria-label={typeof label === 'string' ? label : 'rating'} />
      </RSlider.Root>
      {low || high ? <div className="mt-1 flex justify-between text-[11px] text-text-3"><span>{low}</span><span>{high}</span></div> : null}
    </div>
  );
}
export function RangeSlider({ value, onChange, min, max, step = 1, className, label }: { value: number; onChange: (v: number) => void; min: number; max: number; step?: number; className?: string; label?: string }) {
  return (
    <RSlider.Root className={cn('relative flex h-6 w-full touch-none select-none items-center', className)} min={min} max={max} step={step} value={[value]} onValueChange={(v) => onChange(v[0])}>
      <RSlider.Track className="relative h-1.5 grow rounded-full bg-card-3"><RSlider.Range className="absolute h-full rounded-full bg-accent" /></RSlider.Track>
      <RSlider.Thumb className="block h-5 w-5 rounded-full border-2 border-accent bg-white shadow" aria-label={label || 'value'} />
    </RSlider.Root>
  );
}
export function Switch({ checked, onChange, label, desc, id }: { checked: boolean; onChange: (v: boolean) => void; label?: ReactNode; desc?: ReactNode; id?: string }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-4 py-1.5" htmlFor={id}>
      <span className="min-w-0"><span className="block text-[15px]">{label}</span>{desc ? <span className="block text-[12.5px] text-text-3">{desc}</span> : null}</span>
      <RSwitch.Root id={id} checked={checked} onCheckedChange={onChange} className={cn('relative h-[30px] w-[50px] shrink-0 rounded-full transition', checked ? 'bg-good' : 'bg-card-3')}>
        <RSwitch.Thumb className={cn('block h-[26px] w-[26px] translate-x-[2px] rounded-full bg-white shadow transition-transform', checked && 'translate-x-[22px]')} />
      </RSwitch.Root>
    </label>
  );
}

/* ---------------- tabs & menus ---------------- */
export const Tabs = RTabs.Root;
export function TabList({ items, className }: { items: { value: string; label: ReactNode }[]; className?: string }) {
  return (
    <RTabs.List className={cn('mb-4 inline-flex max-w-full overflow-x-auto rounded-full bg-card-2 p-1 no-scrollbar', className)}>
      {items.map((i) => (
        <RTabs.Trigger key={i.value} value={i.value} className="h-8 shrink-0 rounded-full px-3.5 text-[13px] font-semibold text-text-2 transition data-[state=active]:bg-card data-[state=active]:text-text data-[state=active]:shadow-sm">{i.label}</RTabs.Trigger>
      ))}
    </RTabs.List>
  );
}
export const TabPanel = RTabs.Content;

export interface MenuItem { label: ReactNode; icon?: ReactNode; onSelect: () => void; danger?: boolean; disabled?: boolean }
export function Menu({ items, trigger, label, align = 'end' }: { items: (MenuItem | null | false)[]; trigger?: ReactNode; label?: string; align?: 'start' | 'end' }) {
  return (
    <DM.Root>
      <DM.Trigger asChild>
        {trigger ? trigger as React.ReactElement : <button type="button" className={btnClass('ghost', 'icon-sm')} aria-label={label || 'More'}><MoreHorizontal className="h-5 w-5" aria-hidden /></button>}
      </DM.Trigger>
      <DM.Portal>
        <DM.Content align={align} sideOffset={6} className="z-[70] min-w-[200px] rounded-2xl border border-line bg-card p-1.5 shadow-2xl">
          {items.filter(Boolean).map((it, i) => {
            const m = it as MenuItem;
            return (
              <DM.Item key={i} disabled={m.disabled} onSelect={() => m.onSelect()} className={cn('flex cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2.5 text-[14px] outline-none data-[disabled]:opacity-40 data-[highlighted]:bg-card-2', m.danger ? 'text-bad' : 'text-text')}>
                {m.icon ? <span className="text-text-3 [&>svg]:h-4 [&>svg]:w-4">{m.icon}</span> : null}{m.label}
              </DM.Item>
            );
          })}
        </DM.Content>
      </DM.Portal>
    </DM.Root>
  );
}

/* ---------------- sheet / dialog ---------------- */
export function Sheet({ open, onOpenChange, title, description, children, footer, size = 'md' }: { open: boolean; onOpenChange: (v: boolean) => void; title: ReactNode; description?: ReactNode; children: ReactNode; footer?: ReactNode; size?: 'sm' | 'md' | 'lg' | 'xl' }) {
  const { t } = usePrefs();
  const w = { sm: 'md:max-w-md', md: 'md:max-w-lg', lg: 'md:max-w-2xl', xl: 'md:max-w-4xl' }[size];
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="rd-overlay fixed inset-0 z-[60] bg-black/55 backdrop-blur-[2px]" />
        <Dialog.Content className={cn('rd-sheet fixed inset-x-0 bottom-0 z-[61] flex max-h-[92dvh] flex-col rounded-t-[28px] border border-line bg-card shadow-2xl outline-none md:inset-x-auto md:bottom-auto md:left-1/2 md:top-1/2 md:w-[calc(100vw-48px)] md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-[28px]', w)}>
          <div className="mx-auto mt-2 h-1.5 w-10 rounded-full bg-card-3 md:hidden" aria-hidden />
          <div className="flex items-start justify-between gap-3 px-5 pb-2 pt-3 md:pt-5">
            <div className="min-w-0">
              <Dialog.Title className="text-[19px] font-bold tracking-tight">{title}</Dialog.Title>
              {description ? <Dialog.Description className="mt-0.5 text-sm text-text-2">{description}</Dialog.Description> : <Dialog.Description className="sr-only">{typeof title === 'string' ? title : ''}</Dialog.Description>}
            </div>
            <Dialog.Close className={btnClass('secondary', 'icon-sm')} aria-label={t('Close', 'Zamknij')}><X className="h-4 w-4" aria-hidden /></Dialog.Close>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5">{children}</div>
          {footer ? <div className="safe-b flex flex-wrap justify-end gap-2 border-t border-line px-5 py-3.5">{footer}</div> : <div className="safe-b" />}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

interface ConfirmOpts { title: ReactNode; body?: ReactNode; confirm?: string; cancel?: string; danger?: boolean }
const ConfirmCtx = createContext<(o: ConfirmOpts) => Promise<boolean>>(async () => false);
export function ConfirmProvider({ children }: { children: ReactNode }) {
  const { t } = usePrefs();
  const [opts, setOpts] = useState<ConfirmOpts | null>(null);
  const resolver = useRef<((v: boolean) => void) | null>(null);
  const confirm = useCallback((o: ConfirmOpts) => new Promise<boolean>((res) => { resolver.current = res; setOpts(o); }), []);
  const done = (v: boolean) => { resolver.current?.(v); resolver.current = null; setOpts(null); };
  return (
    <ConfirmCtx.Provider value={confirm}>
      {children}
      <Sheet open={!!opts} onOpenChange={(o) => { if (!o) done(false); }} title={opts?.title} size="sm"
        footer={<>
          <Button onClick={() => done(false)}>{opts?.cancel || t('Cancel', 'Anuluj')}</Button>
          <Button variant={opts?.danger ? 'danger' : 'primary'} onClick={() => done(true)} autoFocus>{opts?.confirm || 'OK'}</Button>
        </>}
      >
        {opts?.body ? <div className="text-[15px] text-text-2">{opts.body}</div> : null}
      </Sheet>
    </ConfirmCtx.Provider>
  );
}
export const useConfirm = () => useContext(ConfirmCtx);

/* ---------------- small data displays ---------------- */
export function Stat({ label, value, sub, icon, className, tone }: { label: ReactNode; value: ReactNode; sub?: ReactNode; icon?: ReactNode; className?: string; tone?: 'gold' | 'accent' }) {
  return (
    <div className={cn('card flex min-w-0 flex-col gap-1 p-3.5', className)}>
      <div className="flex items-center gap-1.5 text-[12px] font-medium text-text-3">{icon ? <span className={cn('[&>svg]:h-3.5 [&>svg]:w-3.5', tone === 'gold' ? 'text-gold' : 'text-accent')}>{icon}</span> : null}<span className="truncate">{label}</span></div>
      <div className="num truncate text-[24px] font-bold leading-tight tracking-tight">{value}</div>
      {sub ? <div className="truncate text-[12px] text-text-3">{sub}</div> : null}
    </div>
  );
}
export function KV({ k, v }: { k: ReactNode; v: ReactNode }) {
  return <div className="flex items-baseline justify-between gap-3 border-b border-line py-2 text-sm last:border-0"><span className="text-text-2">{k}</span><span className="num text-right font-medium">{v}</span></div>;
}
export function Progress({ value, className, tone = 'accent' }: { value: number; className?: string; tone?: 'accent' | 'gold' | 'good' | 'bad' }) {
  const c = { accent: 'bg-accent', gold: 'bg-gold', good: 'bg-good', bad: 'bg-bad' }[tone];
  return <div className={cn('h-2 w-full overflow-hidden rounded-full bg-card-3', className)} role="progressbar" aria-valuenow={Math.round(value * 100)} aria-valuemin={0} aria-valuemax={100}><div className={cn('h-full rounded-full transition-[width] duration-500', c)} style={{ width: `${Math.max(0, Math.min(1, value)) * 100}%` }} /></div>;
}
