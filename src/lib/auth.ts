import crypto from "crypto";
import { cookies } from "next/headers";
import type { SessionUser } from "./types";

const COOKIE_NAME = "potrack_session";

interface AccountConfig {
  username: string;
  password: string;
  displayName: string;
  role: string;
}

function getAccounts(): AccountConfig[] {
  return [
    {
      username: (process.env.USER1_USERNAME || "chagiya").trim().toLowerCase(),
      password: process.env.USER1_PASSWORD || "chagiya123",
      displayName: process.env.USER1_NAME || "Chagiya",
      role: "Purchasing",
    },
    {
      username: (process.env.USER2_USERNAME || "syarif").trim().toLowerCase(),
      password: process.env.USER2_PASSWORD || "syarif123",
      displayName: process.env.USER2_NAME || "Syarif",
      role: "Partner",
    },
  ];
}

function getSecret(): string {
  return (
    process.env.SESSION_SECRET ||
    "hanedapride-potrack-default-secret-change-in-production"
  );
}

function signPayload(payloadB64: string): string {
  return crypto
    .createHmac("sha256", getSecret())
    .update(payloadB64)
    .digest("base64url");
}

export function authenticateCredentials(
  username: string,
  password: string
): SessionUser | null {
  const normalized = username.trim().toLowerCase();
  const accounts = getAccounts();
  const match = accounts.find(
    (acc) => acc.username === normalized && acc.password === password
  );

  if (!match) return null;

  return {
    username: match.username,
    displayName: match.displayName,
    role: match.role,
  };
}

export function createSessionToken(user: SessionUser): string {
  const payload = {
    ...user,
    exp: Date.now() + 1000 * 60 * 60 * 24 * 14, // 14 hari
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url"
  );
  const sig = signPayload(payloadB64);
  return `${payloadB64}.${sig}`;
}

export function verifySessionToken(token: string): SessionUser | null {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [payloadB64, sig] = parts;
  const expectedSig = signPayload(payloadB64);

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (
    sigBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(sigBuf, expectedBuf)
  ) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(payloadB64, "base64url").toString("utf8")
    ) as SessionUser & { exp?: number };

    if (!parsed.exp || parsed.exp < Date.now()) {
      return null;
    }

    return {
      username: parsed.username,
      displayName: parsed.displayName,
      role: parsed.role,
    };
  } catch {
    return null;
  }
}

export async function getSession(): Promise<SessionUser | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;
  if (!token) return null;
  return verifySessionToken(token);
}

export async function setSessionCookie(user: SessionUser): Promise<void> {
  const token = createSessionToken(user);
  const cookieStore = await cookies();
  cookieStore.set(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 14,
  });
}

export async function clearSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(COOKIE_NAME);
}
