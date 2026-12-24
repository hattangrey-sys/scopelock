"use client";
import { X } from "lucide-react";
import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, useTransition, type ReactNode } from "react";
import type { Result } from "@/lib/action";

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

// ---- Messages ---------------------------------------------------------------------------------------------------
type Toast = { id: number; text: string; bad?: boolean };
const ToastContext = createContext<(text: string, bad?: boolean) => void>(() => {});
export const useToast = () => useContext(ToastContext);

export function Toasts({ children }: { children: ReactNode }) {
  const [list, setList] = useState<Toast[]>([]);
  const add = useCallback((text: string, bad?: boolean) => {
    const id = Date.now() + Math.random();
    // A new confirmation replaces the last one. Problems stay until they time out or are dismissed.
    setList((l) => [...l.filter((t) => t.bad).slice(-1), { id, text, bad }]);
    setTimeout(() => setList((l) => l.filter((t) => t.id !== id)), bad ? 8000 : 3500);
  }, []);
  return (
    <ToastContext value={add}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-3 top-3 z-[60] flex flex-col items-center gap-2">
        {list.map((t) => (
          <div key={t.id} role={t.bad ? "alert" : "status"} className={cx("pointer-events-auto flex max-w-md items-start gap-3 rounded-lg border bg-raised px-4 py-3 text-sm shadow-panel", t.bad ? "border-red" : "border-line-strong")}>
            <span className={cx("mt-1.5 size-2 shrink-0 rounded-full", t.bad ? "bg-red" : "bg-lime-text")} />
            <span>{t.text}</span>
            <button aria-label="Dismiss" className="-m-1 p-1 text-muted hover:text-ink" onClick={() => setList((l) => l.filter((x) => x.id !== t.id))}><X size={15} /></button>
          </div>
        ))}
      </div>
    </ToastContext>
  );
}

/** Runs a server action: shows errors, then moves on if asked. The action itself refreshes the data on screen. */
export function useAct() {
  const router = useRouter(), toast = useToast();
  const [busy, setBusy] = useState(false), [pending, start] = useTransition();
  const run = useCallback(async <T,>(call: () => Promise<Result<T>>, opts?: { done?: string; to?: string | ((d: T) => string); stay?: boolean }): Promise<T | undefined> => {
    setBusy(true);
    try {
      const r = await call();
      if (!r.ok) { toast(r.error, true); return undefined; }
      if (opts?.done) toast(opts.done);
      const to = typeof opts?.to === "function" ? opts.to(r.data) : opts?.to;
      if (to && !opts?.stay) start(() => router.push(to));
      return (r.data ?? (true as unknown)) as T;
    } catch (e) {
      if (typeof (e as { digest?: string })?.digest === "string" && (e as { digest: string }).digest.startsWith("NEXT_")) throw e;
      toast("Couldn't reach ScopeLock. Check your connection and try again. Nothing was lost on this screen.", true);
      return undefined;
    } finally { setBusy(false); }
  }, [router, toast]);
  return { busy: busy || pending, run };
}

// ---- Form fields --------------------------------------------------------------------------------------------------
export function Field({ label, hint, children, className }: { label: ReactNode; hint?: ReactNode; children: (id: string) => ReactNode; className?: string }) {
  const id = useId();
  return <div className={className}><label htmlFor={id} className="mb-1.5 block text-sm font-medium text-soft">{label}</label>{children(id)}{hint ? <p className="mt-1.5 text-[0.82rem] text-muted">{hint}</p> : null}</div>;
}

type InputProps = Omit<React.InputHTMLAttributes<HTMLInputElement>, "onChange" | "value"> & { label: ReactNode; hint?: ReactNode; value: string; onChange: (v: string) => void; box?: string };
export function TextField({ label, hint, value, onChange, box, className, ...rest }: InputProps) {
  return <Field label={label} hint={hint} className={className}>{(id) => <input id={id} className={cx("field", box)} value={value} onChange={(e) => onChange(e.target.value)} {...rest} />}</Field>;
}
export function Area({ label, hint, value, onChange, className, rows = 3, ...rest }: Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, "onChange" | "value"> & { label: ReactNode; hint?: ReactNode; value: string; onChange: (v: string) => void }) {
  return <Field label={label} hint={hint} className={className}>{(id) => <textarea id={id} rows={rows} className="field resize-y" value={value} onChange={(e) => onChange(e.target.value)} {...rest} />}</Field>;
}
export function Choice({ label, hint, value, onChange, options, className, ...rest }: Omit<React.SelectHTMLAttributes<HTMLSelectElement>, "onChange" | "value"> & { label: ReactNode; hint?: ReactNode; value: string; onChange: (v: string) => void; options: [string, string][] }) {
  return <Field label={label} hint={hint} className={className}>{(id) => <select id={id} className="field" value={value} onChange={(e) => onChange(e.target.value)} {...rest}>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>}</Field>;
}

export const toCents = (s: string) => { const n = Number(s.replace(/[^\d.-]/g, "")); return Number.isFinite(n) ? Math.round(n * 100) : 0; };
export const fromCents = (c: number) => (c ? (c / 100).toFixed(2).replace(/\.00$/, "") : "");

/** Keeps what was typed while editing, and passes cents up. */
export function useMoneyText(cents: number, onChange: (c: number) => void) {
  const [text, setText] = useState(fromCents(cents));
  const last = useRef(cents);
  useEffect(() => { if (cents !== last.current) { last.current = cents; setText(fromCents(cents)); } }, [cents]);
  return { value: text, inputMode: "decimal" as const, onChange: (v: string) => { setText(v); last.current = toCents(v); onChange(last.current); } };
}
export function MoneyField({ label, hint, cents, onChange, className, ...rest }: { label: ReactNode; hint?: ReactNode; cents: number; onChange: (c: number) => void; className?: string; placeholder?: string }) {
  const m = useMoneyText(cents, onChange);
  return <Field label={label} hint={hint} className={className}>{(id) => (
    <div className="relative"><span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-muted">$</span>
      <input id={id} className="field pl-7" inputMode="decimal" value={m.value} onChange={(e) => m.onChange(e.target.value)} placeholder="0" {...rest} /></div>)}</Field>;
}

export function Toggle({ label, detail, on, onChange }: { label: string; detail?: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex min-h-11 cursor-pointer items-start justify-between gap-4 py-2">
      <span><span className="block font-medium">{label}</span>{detail ? <span className="block text-sm text-muted">{detail}</span> : null}</span>
      <input type="checkbox" role="switch" checked={on} onChange={(e) => onChange(e.target.checked)} className="peer sr-only" />
      <span aria-hidden className="relative mt-0.5 h-7 w-12 shrink-0 rounded-full border border-line-strong bg-well transition-colors after:absolute after:top-1 after:left-1 after:size-[1.1rem] after:rounded-full after:bg-muted after:transition-transform peer-checked:border-transparent peer-checked:bg-lime peer-checked:after:translate-x-5 peer-checked:after:bg-lime-ink peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-lime-text" />
    </label>
  );
}

// ---- Dialogs --------------------------------------------------------------------------------------------------------
export function Sheet({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null), id = useId();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} className="sheet" style={wide ? { width: "min(46rem, calc(100vw - 1.5rem))" } : undefined} aria-labelledby={id} onClose={onClose} onMouseDown={(e) => e.target === ref.current && onClose()}>
      {open ? <div className="flex max-h-[inherit] flex-col">
        <div className="flex items-center justify-between gap-4 border-b px-5 py-3.5"><h2 id={id}>{title}</h2><button aria-label="Close" className="-mr-2 grid size-10 place-items-center rounded-lg text-muted hover:bg-raised hover:text-ink" onClick={onClose}><X size={19} /></button></div>
        <div className="overflow-y-auto px-5 py-5">{children}</div>
      </div> : null}
    </dialog>
  );
}

/** Anything that can't be undone, or that a customer will see, asks first and says what will happen. */
export function Confirm({ label, title, body, confirm, onConfirm, className = "btn btn-line", tone = "lime", disabled, children }: {
  label: ReactNode; title: string; body: ReactNode; confirm: string; onConfirm: () => Promise<unknown>; className?: string; tone?: "lime" | "red"; disabled?: boolean; children?: ReactNode;
}) {
  const [open, setOpen] = useState(false), [busy, setBusy] = useState(false);
  return (
    <>
      <button type="button" className={className} disabled={disabled} onClick={() => setOpen(true)}>{label}</button>
      <Sheet open={open} onClose={() => setOpen(false)} title={title}>
        <div className="text-soft">{body}</div>{children}
        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button className="btn btn-line" onClick={() => setOpen(false)}>Go back</button>
          <button className={cx("btn", tone === "red" ? "btn-red" : "btn-lime")} disabled={busy} onClick={async () => { setBusy(true); try { if ((await onConfirm()) !== undefined) setOpen(false); } finally { setBusy(false); } }}>{busy ? "Working..." : confirm}</button>
        </div>
      </Sheet>
    </>
  );
}

export function Copy({ text, label = "Copy", className = "btn btn-line btn-sm", done = "Copied" }: { text: string; label?: ReactNode; className?: string; done?: string }) {
  const toast = useToast();
  return <button type="button" className={className} onClick={async () => { try { await navigator.clipboard.writeText(text); toast(done); } catch { toast("Your browser blocked copying. Select the text and copy it instead.", true); } }}>{label}</button>;
}
