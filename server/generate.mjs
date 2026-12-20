/**
 * Node/Vite local handler for /api/generate.
 * DashScope is called on the server so the API key never reaches the browser.
 */

import { generateWithDashScope, validateGenerateBody } from './dashscopeCore.mjs';
import { consumeRateLimit } from './rateLimit.mjs';

export function isAllowedStateChange(req) {
  const site = req.headers['sec-fetch-site'];
  if (site === undefined) return true;
  return site === 'same-origin' || site === 'none';
}

function callerKey(req) {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return req.socket?.remoteAddress || 'anonymous';
}

export async function readJsonBody(req, limitBytes = 8 * 1024 * 1024) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > limitBytes) {
      throw Object.assign(new Error('Request body too large'), { statusCode: 413 });
    }
    chunks.push(chunk);
  }
  if (chunks.length === 0) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw Object.assign(new Error('invalid JSON body'), { statusCode: 400 });
  }
}

function json(res, statusCode, payload) {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'private, no-store');
  res.end(JSON.stringify(payload));
}

export async function handleGenerateRequest(req, res) {
  if (req.method !== 'POST') {
    json(res, 405, { error: 'Method not allowed' });
    return;
  }

  if (!isAllowedStateChange(req)) {
    json(res, 403, { error: 'Forbidden' });
    return;
  }

  if (!consumeRateLimit(callerKey(req))) {
    json(res, 429, { error: 'Too many synthesis requests. Try again later.' });
    return;
  }

  try {
    const body = await readJsonBody(req);
    const validated = validateGenerateBody(body);
    const imageUrl = await generateWithDashScope(validated);
    json(res, 200, { imageUrl });
  } catch (error) {
    const statusCode = error.statusCode || 500;
    json(res, statusCode, { error: error.message || 'Generation failed' });
  }
}
