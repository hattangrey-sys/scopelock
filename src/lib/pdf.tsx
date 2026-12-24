import path from "node:path";
import { Document, Font, Image, Page, StyleSheet, Text, View, renderToBuffer } from "@react-pdf/renderer";
import { day, money } from "./format";
import type { DocumentSnapshot } from "./snapshot";

const dir = path.join(process.cwd(), "src/assets/fonts");
Font.register({ family: "Archivo", fonts: [
  { src: path.join(dir, "Archivo_400Regular.ttf"), fontWeight: 400 }, { src: path.join(dir, "Archivo_600SemiBold.ttf"), fontWeight: 600 }, { src: path.join(dir, "Archivo_700Bold.ttf"), fontWeight: 700 },
] });
Font.registerHyphenationCallback((w) => (w.length > 40 ? w.match(/.{1,40}/g)! : [w]));

const s = StyleSheet.create({
  page: { fontFamily: "Archivo", fontSize: 9.5, color: "#1b1e1c", paddingTop: 44, paddingBottom: 64, paddingHorizontal: 48, lineHeight: 1.45 },
  row: { flexDirection: "row" }, between: { flexDirection: "row", justifyContent: "space-between" },
  h1: { fontSize: 22, fontWeight: 700, lineHeight: 1.15 }, h2: { fontSize: 11, fontWeight: 700, marginTop: 20, marginBottom: 6 },
  muted: { color: "#5c645f" }, bold: { fontWeight: 600 }, right: { textAlign: "right" },
  line: { flexDirection: "row", paddingVertical: 5, borderBottomWidth: 0.5, borderBottomColor: "#d9ddda" },
  foot: { position: "absolute", bottom: 28, left: 48, right: 48, fontSize: 7.5, color: "#5c645f" },
});

const TITLE = { quote: "Quote", change_order: "Change order", invoice: "Invoice" };
const UNIT: Record<string, string> = { hr: "hours", ea: "", job: "", gal: "gal", sqft: "sq ft", m2: "m²", day: "days" };
const KINDS = [["included", "Included"], ["excluded", "Not included"], ["condition", "Conditions"], ["assumption", "Assumptions"]] as const;

export type PdfExtras = {
  logo?: { data: Buffer; mime: string } | null; sha256: string;
  approval?: { action: string; signerName: string | null; at: string; statement: string | null; comment: string | null } | null;
  paid?: { paidCents: number; dueCents: number } | null;
};

function Doc({ d, x }: { d: DocumentSnapshot; x: PdfExtras }) {
  const m = (c: number) => money(c, d);
  const date = (v: string) => day(v, { locale: d.locale, timezone: "UTC" });
  const groups = [...new Set(d.lines.map((l) => l.group))];
  const total = (label: string, value: string, strong?: boolean) => (
    <View style={[s.between, { paddingVertical: strong ? 6 : 2 }, strong ? { borderTopWidth: 1, borderTopColor: "#1b1e1c", marginTop: 4 } : {}]} key={label}>
      <Text style={strong ? { fontWeight: 700, fontSize: 12 } : s.muted}>{label}</Text><Text style={strong ? { fontWeight: 700, fontSize: 12 } : {}}>{value}</Text>
    </View>);
  return (
    <Document title={`${TITLE[d.type]} ${d.number}`} author={d.business.name}>
      <Page size={d.locale === "en-CA" || d.locale === "en-US" ? "LETTER" : "A4"} style={s.page}>
        <View style={{ height: 4, backgroundColor: d.business.brandColor, marginBottom: 22, width: 56 }} />
        <View style={s.between}>
          <View style={{ maxWidth: 290 }}>
            {x.logo ? <Image src={{ data: x.logo.data, format: x.logo.mime === "image/png" ? "png" : "jpg" }} style={{ height: 40, objectFit: "contain", objectPosition: "left", marginBottom: 8, alignSelf: "flex-start" }} /> : null}
            <Text style={{ fontWeight: 700, fontSize: 12 }}>{d.business.name}</Text>
            {[d.business.address, d.business.phone, d.business.email, d.business.taxNumber ? `Tax number ${d.business.taxNumber}` : ""].filter(Boolean).map((t) => <Text key={t} style={s.muted}>{t}</Text>)}
          </View>
          <View>
            <Text style={[s.h1, s.right]}>{TITLE[d.type]}</Text>
            <Text style={[s.right, s.bold]}>{d.number}{d.version > 1 ? `, version ${d.version}` : ""}</Text>
            <Text style={[s.right, s.muted]}>Dated {date(d.issuedOn)}</Text>
            {d.validUntil ? <Text style={[s.right, s.muted]}>Valid until {date(d.validUntil)}</Text> : null}
            {d.dueDate ? <Text style={[s.right, s.bold]}>Due {date(d.dueDate)}</Text> : null}
          </View>
        </View>
        <View style={[s.row, { marginTop: 22, gap: 24 }]}>
          <View style={{ flex: 1 }}><Text style={s.muted}>For</Text><Text style={s.bold}>{d.customer.name}</Text>
            {[d.customer.address, d.customer.phone, d.customer.email].filter(Boolean).map((t) => <Text key={t} style={s.muted}>{t}</Text>)}</View>
          <View style={{ flex: 1 }}><Text style={s.muted}>Job</Text><Text style={s.bold}>{d.job.name} ({d.job.number})</Text>{d.job.siteAddress ? <Text style={s.muted}>{d.job.siteAddress}</Text> : null}</View>
        </View>

        {d.type === "change_order" ? <View>
          <Text style={s.h2}>{d.title}</Text>{d.reason ? <Text>{d.reason}</Text> : null}
          <Text style={[s.muted, { marginTop: 4 }]}>Changes the agreement in {d.original!.number} version {d.original!.version}{d.original!.approvedOn ? `, approved ${date(d.original!.approvedOn)}` : ""}.
            {d.daysImpact ? ` Adds ${d.daysImpact} working ${d.daysImpact === 1 ? "day" : "days"}.` : " No change to the schedule."}</Text>
        </View> : null}

        {KINDS.map(([k, label]) => {
          const items = d.scope.filter((i) => i.kind === k);
          return items.length ? <View key={k}><Text style={s.h2}>{d.type === "change_order" ? "Work added" : label}</Text>
            {items.map((i, n) => <View key={n} style={[s.row, { gap: 6, marginBottom: 2 }]} wrap={false}><Text style={s.muted}>•</Text><Text style={{ flex: 1 }}>{i.text}</Text></View>)}</View> : null;
        })}

        <Text style={s.h2} minPresenceAhead={60}>Price</Text>
        {groups.map((g) => <View key={g ?? "all"}>
          {g ? <Text style={[s.bold, { marginTop: 8 }]} minPresenceAhead={30}>{g}</Text> : null}
          {d.lines.filter((l) => l.group === g).map((l) => (
            <View key={l.id} style={s.line} wrap={false}>
              <Text style={{ flex: 1, paddingRight: 12 }}>{l.description}{l.optional ? (l.selected ? " (optional, chosen)" : " (optional, not in total)") : ""}</Text>
              <Text style={[s.muted, { width: 130, textAlign: "right" }]}>{l.quantity === 1 && !UNIT[l.unit] ? "" : `${l.quantity} ${l.quantity === 1 && l.unit === "hr" ? "hour" : UNIT[l.unit] ?? l.unit} x ${m(l.unitPriceCents)}`}</Text>
              <Text style={{ width: 80, textAlign: "right" }}>{m(l.amountCents)}</Text>
            </View>))}
        </View>)}
        <View style={{ width: 240, alignSelf: "flex-end", marginTop: 10 }} wrap={false}>
          {d.discountCents ? total("Discount", `-${m(d.discountCents)}`) : null}
          {total("Subtotal", m(d.subtotalCents))}
          {d.taxLines.map((t) => total(`${t.name} ${t.rate / 1000}%`, m(t.amountCents)))}
          {total("Total", m(d.totalCents), true)}
          {d.depositCents ? total("Deposit to book", m(d.depositCents)) : null}
          {d.type === "change_order" ? <>{total("Project total before", m(d.previousTotalCents!))}{total("New project total", m(d.revisedTotalCents!), true)}</> : null}
          {x.paid && x.paid.paidCents !== 0 ? <>{total("Paid", `-${m(x.paid.paidCents)}`)}{total("Balance due", m(x.paid.dueCents), true)}</> : null}
        </View>
        {d.notes ? <View><Text style={s.h2}>Notes</Text><Text>{d.notes}</Text></View> : null}
        {d.terms ? <View><Text style={s.h2}>Terms</Text><Text style={s.muted}>{d.terms}</Text></View> : null}
        {x.approval ? <View wrap={false} style={{ marginTop: 20, padding: 12, borderWidth: 1, borderColor: d.business.brandColor }}>
          <Text style={{ fontWeight: 700 }}>{x.approval.action === "approved" ? "Approved" : "Declined"} by {x.approval.signerName} on {x.approval.at}</Text>
          {x.approval.statement ? <Text style={s.muted}>“{x.approval.statement}”</Text> : null}
          {x.approval.comment ? <Text>Comment: {x.approval.comment}</Text> : null}
        </View> : null}
        <View style={s.foot} fixed><Text>{d.number} version {d.version}. Content fingerprint {x.sha256}</Text>
          <Text render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`} /></View>
      </Page>
    </Document>
  );
}

export const renderPdf = (d: DocumentSnapshot, x: PdfExtras) => renderToBuffer(<Doc d={d} x={x} />);
