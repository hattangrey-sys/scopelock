import { createHash, createHmac, randomBytes, randomInt, scrypt, timingSafeEqual, type ScryptOptions } from "node:crypto";

/** Each hash needs about 128 MB, so they take turns: a few people logging in at once can't use up a small server's memory. */
let turn: Promise<unknown> = Promise.resolve();
const derive = (password: string, salt: Buffer, keylen: number, options: ScryptOptions) => {
  const mine = turn.then(() => new Promise<Buffer>((resolve, reject) =>
    scrypt(password.normalize("NFKC"), salt, keylen, options, (err, key) => (err ? reject(err) : resolve(key)))));
  turn = mine.catch(() => {});
  return mine;
};

// OWASP-recommended scrypt cost: N=2^17, r=8, p=1 (about 128 MB per hash).
const COST = { N: 2 ** 17, r: 8, p: 1, maxmem: 256 * 1024 * 1024 };

export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  const key = await derive(password, salt, 32, COST);
  return `scrypt$${COST.N}$${COST.r}$${COST.p}$${salt.toString("base64url")}$${key.toString("base64url")}`;
}

export async function verifyPassword(password: string, stored: string) {
  const [scheme, n, r, p, salt, key] = stored.split("$");
  if (scheme !== "scrypt" || !key) return false;
  const expected = Buffer.from(key, "base64url");
  const actual = await derive(password, Buffer.from(salt, "base64url"), expected.length, { N: +n, r: +r, p: +p, maxmem: COST.maxmem });
  return timingSafeEqual(expected, actual);
}

export const randomToken = () => randomBytes(32).toString("base64url");
// No I, L, O, U, 0 or 1, which are easy to misread on paper. 12 characters is about 58 bits.
const LETTERS = "ABCDEFGHJKMNPQRSTVWXYZ23456789";
export const recoveryCode = () => Array.from({ length: 12 }, () => LETTERS[randomInt(LETTERS.length)]).join("").replace(/(.{4})(.{4})(.{4})/, "$1-$2-$3");
export const tidyCode = (c: string) => c.toUpperCase().replace(/[^A-Z0-9]/g, "");
export const sha256 = (data: string | Buffer) => createHash("sha256").update(data).digest("hex");

function secret() {
  const s = process.env.APP_SECRET;
  if (!s || s.length < 32) throw new Error("APP_SECRET must be set to at least 32 characters");
  return s;
}

const linkMac = (id: string) => createHmac("sha256", secret()).update(`share-link:${id}`).digest("base64url");

/**
 * Customer link token = link id + MAC. The database never holds a working link, so a leaked backup can't open
 * customer pages, yet the contractor can copy the same link again later.
 */
export const shareToken = (linkId: string) => `${linkId.replaceAll("-", "")}${linkMac(linkId)}`;

export function parseShareToken(token: string): string | null {
  if (!/^[0-9a-f]{32}[A-Za-z0-9_-]{43}$/.test(token)) return null;
  const h = token.slice(0, 32);
  const id = `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
  return timingSafeEqual(Buffer.from(token.slice(32)), Buffer.from(linkMac(id))) ? id : null;
}
