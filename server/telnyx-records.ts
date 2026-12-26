import { env } from "void/env";
import { z } from "zod";
import { canadianNumber, hostPhone } from "./booking-profiles";

export const pageSize = 20;
const record = z.looseObject({
  uuid: z.string(),
  cli: z.string(),
  cld: z.string(),
  direction: z.string(),
  message_type: z.string(),
  created_at: z.string(),
  carrier: z.string().nullish(),
  parts: z.union([z.string(), z.number()]).nullish(),
  cost: z.union([z.string(), z.number()]).nullish(),
  currency: z.string().nullish(),
  status: z.string().nullish(),
});
const history = z.object({
  data: z.array(record),
  meta: z.object({ total_pages: z.number() }),
});
const endpoint = z.looseObject({ phone_number: z.string(), status: z.string().nullish() });
const message = z.looseObject({
  id: z.string(),
  type: z.string(),
  direction: z.string(),
  from: endpoint,
  to: z.array(endpoint).length(1),
  text: z.string().nullish(),
});
export type Delivery = z.infer<typeof record>;

function recipient(from: string, to: string) {
  if (canadianNumber(from) !== env.TELNYX_FROM_NUMBER) return;
  const number = canadianNumber(to);
  if (!number) return;
  if (number === hostPhone("MJ")) return "MJ";
  if (number === hostPhone("Yan")) return "Yan";
}

export class TelnyxError extends Error {}

async function read(path: string) {
  if (!env.TELNYX_API_KEY || import.meta.env.DEV)
    throw new TelnyxError("La consultation de Telnyx est désactivée dans cet environnement.");
  const response = await fetch("https://api.telnyx.com/v2/" + path, {
    headers: { Authorization: "Bearer " + env.TELNYX_API_KEY },
    redirect: "error",
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok)
    throw new TelnyxError(
      `Telnyx n’a pas pu fournir les données demandées (HTTP ${response.status}).`,
    );
  return response.json();
}

export async function deliveries(page: number, days: number) {
  const query = new URLSearchParams({
    "filter[record_type]": "messaging",
    "filter[date_range]": `last_${days}_days`,
    "filter[direction]": "outbound",
    "filter[cli]": env.TELNYX_FROM_NUMBER,
    "page[number]": String(page),
    "page[size]": String(pageSize),
    sort: "-created_at",
  });
  const report = history.parse(await read("detail_records?" + query));
  const rows = report.data.flatMap((item) => {
    if (item.direction !== "outbound" || item.message_type !== "SMS") return [];
    const name = recipient(item.cli, item.cld);
    return name ? [{ name, item }] : [];
  });
  return { rows, hasMore: page < report.meta.total_pages };
}

export async function messageDetails(id: string) {
  const { data } = z.object({ data: message }).parse(await read("messages/" + id));
  if (data.id !== id || data.direction !== "outbound" || data.type !== "SMS") return;
  const name = recipient(data.from.phone_number, data.to[0].phone_number);
  return name ? { name, data } : undefined;
}
