import { read } from "@/lib/ctx";
import { handle, send } from "@/lib/http";
import { invoicesCsv } from "@/services/exports";

export const GET = () => handle(async () => send("\ufeff" + (await read(invoicesCsv)), "invoices.csv", "text/csv; charset=utf-8"));
