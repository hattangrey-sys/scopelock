"use client";
import { Clock } from "lucide-react";
import { snooze } from "@/app/app/actions";
import { useAct } from "@/components/ui";
export function Snooze({ k }: { k: string }) {
  const { run, busy } = useAct();
  return <button className="grid size-9 place-items-center rounded-lg text-muted hover:bg-raised hover:text-ink" disabled={busy} aria-label="Hide for 3 days" title="Hide for 3 days" onClick={() => run(() => snooze({ key: k, days: 3 }), { done: "Hidden for 3 days" })}><Clock size={17} /></button>;
}
