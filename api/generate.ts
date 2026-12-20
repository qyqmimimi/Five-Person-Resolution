import { generateWithDashScope, validateGenerateBody } from '../server/dashscopeCore.mjs';
import { consumeRateLimit } from '../server/rateLimit.mjs';

export const config = {
  maxDuration: 60,
};

function isAllowedStateChange(request: Request): boolean {
  const site = request.headers.get('sec-fetch-site');
  if (site === null) return true;
  return site === 'same-origin' || site === 'none';
}

function callerKey(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0].trim();
  return request.headers.get('x-real-ip') || 'anonymous';
}

export async function POST(request: Request): Promise<Response> {
  if (!isAllowedStateChange(request)) {
    return Response.json({ error: 'Forbidden' }, { status: 403, headers: { 'cache-control': 'private, no-store' } });
  }

  if (!consumeRateLimit(callerKey(request))) {
    return Response.json(
      { error: 'Too many synthesis requests. Try again later.' },
      { status: 429, headers: { 'cache-control': 'private, no-store' } }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'invalid JSON body' }, { status: 400, headers: { 'cache-control': 'private, no-store' } });
  }

  try {
    const validated = validateGenerateBody(body);
    const imageUrl = await generateWithDashScope(validated);
    return Response.json({ imageUrl }, { headers: { 'cache-control': 'private, no-store' } });
  } catch (error: any) {
    const status = error?.statusCode || 500;
    return Response.json(
      { error: error?.message || 'Generation failed' },
      { status, headers: { 'cache-control': 'private, no-store' } }
    );
  }
}
