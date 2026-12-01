import { NextResponse, type NextRequest } from 'next/server';

const SESSION_COOKIE_NAME = 'fh_session';

/**
 * Edge-compatible session check (zero external network calls).
 * Verifies token structure and expiration; full HMAC & DB role checks run in Server Components / Actions.
 */
export function hasValidSessionCookie(request: NextRequest): boolean {
  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  if (!token || !token.includes('.')) return false;
  try {
    const [encodedPayload, sig] = token.split('.');
    if (!encodedPayload || !sig || sig.length < 20) return false;
    // base64url decode in Edge runtime
    const base64 = encodedPayload.replace(/-/g, '+').replace(/_/g, '/');
    const json = atob(base64);
    const payload = JSON.parse(json) as { uid?: string; exp?: number };
    if (!payload.uid || !payload.exp) return false;
    return payload.exp > Math.floor(Date.now() / 1000);
  } catch {
    return false;
  }
}

export async function updateSession(request: NextRequest) {
  return NextResponse.next({ request });
}
