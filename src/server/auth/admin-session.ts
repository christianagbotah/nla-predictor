export interface AdminSecrets {
  previewToken: string;
  sessionSecret: string;
}

interface SessionPayload {
  exp: number;
  nonce: string;
}

const DEFAULT_TTL_MS = 8 * 60 * 60 * 1000;
const encoder = new TextEncoder();

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64UrlToBytes(value: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) return null;
  try {
    const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, "=");
    const binary = atob(padded);
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    // Reject alternate encodings (including nonzero unused trailing bits).
    return bytesToBase64Url(bytes) === value ? bytes : null;
  } catch {
    return null;
  }
}

function utf8ToBase64Url(value: string): string {
  return bytesToBase64Url(encoder.encode(value));
}

function base64UrlToUtf8(value: string): string | null {
  const bytes = base64UrlToBytes(value);
  if (!bytes) return null;
  try {
    return new TextDecoder().decode(bytes);
  } catch {
    return null;
  }
}

function constantTimeEqual(left: Uint8Array, right: Uint8Array): boolean {
  const maxLength = Math.max(left.length, right.length);
  let difference = left.length ^ right.length;
  for (let index = 0; index < maxLength; index += 1) {
    difference |= (left[index] ?? 0) ^ (right[index] ?? 0);
  }
  return difference === 0;
}

async function hmac(payload: string, secret: string): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(payload));
  return new Uint8Array(signature);
}

export async function createAdminSessionValue(
  submittedToken: string,
  secrets: AdminSecrets,
  nowMs = Date.now(),
  ttlMs = DEFAULT_TTL_MS,
): Promise<string | null> {
  const submitted = encoder.encode(submittedToken);
  const expected = encoder.encode(secrets.previewToken);
  if (!constantTimeEqual(submitted, expected)) return null;
  if (!secrets.sessionSecret) return null;

  const payload: SessionPayload = {
    exp: nowMs + ttlMs,
    nonce: crypto.randomUUID(),
  };
  const encodedPayload = utf8ToBase64Url(JSON.stringify(payload));
  const signature = await hmac(encodedPayload, secrets.sessionSecret);
  return `${encodedPayload}.${bytesToBase64Url(signature)}`;
}

export async function verifyAdminSessionValue(
  value: string,
  sessionSecret: string,
  nowMs = Date.now(),
): Promise<boolean> {
  if (!sessionSecret) return false;
  const [encodedPayload, encodedSignature, ...extra] = value.split(".");
  if (!encodedPayload || !encodedSignature || extra.length > 0) return false;

  const suppliedSignature = base64UrlToBytes(encodedSignature);
  if (!suppliedSignature) return false;
  const expectedSignature = await hmac(encodedPayload, sessionSecret);
  if (!constantTimeEqual(suppliedSignature, expectedSignature)) return false;

  const decoded = base64UrlToUtf8(encodedPayload);
  if (!decoded) return false;
  try {
    const payload = JSON.parse(decoded) as Partial<SessionPayload>;
    return typeof payload.exp === "number" && payload.exp >= nowMs && typeof payload.nonce === "string";
  } catch {
    return false;
  }
}
