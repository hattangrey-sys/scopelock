"use client";
import { useState } from "react";
import { saveCustomer } from "@/app/app/actions";
import { Area, Sheet, TextField, useAct } from "@/components/ui";

export type CustomerValues = { name: string; phone: string; email: string; address: string; city: string; region: string; postalCode: string; notes: string };
export function CustomerForm({ id, initial, label, className }: { id: string | null; initial?: CustomerValues; label: string; className: string }) {
  const blank = initial ?? { name: "", phone: "", email: "", address: "", city: "", region: "", postalCode: "", notes: "" };
  const [open, setOpen] = useState(false), [v, setV] = useState(blank), { run, busy } = useAct();
  const f = (k: keyof CustomerValues, l: string, more?: Record<string, string>) => <TextField label={l} value={v[k]} onChange={(x) => setV({ ...v, [k]: x })} {...more} />;
  return (
    <>
      <button className={className} onClick={() => { setV(blank); setOpen(true); }}>{label}</button>
      <Sheet open={open} onClose={() => setOpen(false)} title={id ? "Edit customer" : "New customer"}>
        <form className="grid gap-4" onSubmit={async (e) => { e.preventDefault(); const r = await run(() => saveCustomer({ id, customer: v }), { done: "Saved", to: id ? undefined : (x) => `/app/customers/${x}` }); if (r) setOpen(false); }}>
          {f("name", "Name")}<div className="grid gap-4 sm:grid-cols-2">{f("phone", "Phone", { type: "tel" })}{f("email", "Email", { type: "email" })}</div>{f("address", "Street address")}
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">{f("city", "City")}{f("region", "Province or state")}{f("postalCode", "Postal code")}</div>
          <Area label="Notes" value={v.notes} onChange={(notes) => setV({ ...v, notes })} hint="Only you see these." /><button className="btn btn-lime" disabled={busy}>Save</button>
        </form>
      </Sheet>
    </>
  );
}
