import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const SESSION_COOKIE_NAME = "attendex_session";
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

declare global {
  var __attendex_ephemeral_secret: string | undefined;
}

function getSessionSecret(): string {
  const envSecret = process.env.SESSION_SECRET || process.env.AUTH_SECRET_SALT;
  if (envSecret) return envSecret;
  if (!globalThis.__attendex_ephemeral_secret) {
    globalThis.__attendex_ephemeral_secret = randomBytes(32).toString("hex");
  }
  return globalThis.__attendex_ephemeral_secret;
}

export function signSessionToken(role: string): string {
  const cleanRole = role.trim().toUpperCase();
  const exp = Date.now() + SESSION_TTL_MS;
  const payload = `${cleanRole}.${exp}`;
  const sig = createHmac("sha256", getSessionSecret()).update(payload).digest("hex");
  return `${payload}.${sig}`;
}

export function verifySessionToken(token: string | undefined | null): string | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;

  const [role, expStr, sig] = parts;
  const exp = Number(expStr);
  if (!role || !Number.isFinite(exp) || Date.now() > exp) return null;

  const expectedSig = createHmac("sha256", getSessionSecret())
    .update(`${role}.${expStr}`)
    .digest("hex");

  const sigBuf = Buffer.from(sig, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");
  if (sigBuf.length !== expectedBuf.length || !timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }
  return role.toUpperCase();
}
