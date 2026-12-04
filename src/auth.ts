const enc = new TextEncoder();

function safeEqual(a: string, b: string): boolean {
  const x = enc.encode(a);
  const y = enc.encode(b);
  if (x.byteLength !== y.byteLength) return false;
  return crypto.subtle.timingSafeEqual(x, y);
}

/** Vapi custom credential: `Authorization: Bearer <secret>` (standard) or `X-Vapi-Secret: <secret>` (legacy). */
export function isAuthorized(req: Request, secret: string): boolean {
  if (!secret) return false;
  const auth = req.headers.get("authorization");
  if (auth?.startsWith("Bearer ") && safeEqual(auth.slice(7), secret)) return true;
  const legacy = req.headers.get("x-vapi-secret");
  return legacy !== null && safeEqual(legacy, secret);
}
