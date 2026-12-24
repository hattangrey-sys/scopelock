import "server-only";
import type { Ctx } from "@/services/core";
import { requireSession, tenant, tenantWrite, type Session } from "./auth";

const ctxOf = (tx: Ctx["tx"], s: Session): Ctx => ({ tx, business: s.business, actor: s.user.name });
/** Reads as the signed-in business. */
export const read = <T>(fn: (ctx: Ctx, s: Session) => Promise<T>) => tenant((tx, s) => fn(ctxOf(tx, s), s));
/** Changes as the signed-in business. View-only members are refused. */
export const write = <T>(fn: (ctx: Ctx, s: Session) => Promise<T>) => tenantWrite((tx, s) => fn(ctxOf(tx, s), s));
export { requireSession };
