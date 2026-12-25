import Link from "next/link";
import { ago } from "@/lib/format";
import type { Said } from "@/services/messages";

export const Asked = ({ x, jobId, what }: { x: Said | undefined; jobId: string; what: string }) => x ? <div role="status" className="mb-6 rounded-xl border border-amber/50 bg-amber-wash px-5 py-4"><p className="font-semibold">{x.name ?? "Your customer"} asked for a change, {ago(x.at)}</p><p className="mt-1 break-words whitespace-pre-line">“{x.text}”</p><p className="mt-2 text-sm text-soft">Use “Revise it” to change the {what} and send a new version, or <Link className="link" href={`/app/jobs/${jobId}?tab=timeline`}>reply to them</Link>.</p></div> : null;
