// Pure helpers for the push function (no network), tested in lib_test.ts.

// "/functions/v1/push/vapid/" -> "vapid"
export const routeOf = (pathname: string) => pathname.replace(/\/+$/, "").split("/").pop() || "";

// The VAPID pair is usable only when both halves are stored; a public key alone cannot sign.
export function vapidPair(pub: string | null, prv: string | null): { publicKey: string; privateKey: string } | null {
  return pub && prv ? { publicKey: pub, privateKey: prv } : null;
}

export function safeEqual(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a), y = new TextEncoder().encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0 && a.length > 0;
}
