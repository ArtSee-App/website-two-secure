// netlify/lib/backend.js
// Shared by the three functions. Lives outside netlify/functions on purpose:
// every file in that folder is deployed as its own public endpoint.
const fetch = require('node-fetch');

// Origins allowed to call the functions from a browser. The site itself calls
// them same-origin; ALLOWED_ORIGINS (comma separated) can add more.
const SITE_ORIGINS = ['https://artvista.app', 'https://www.artvista.app'];

const TOKEN_FALLBACK_TTL_MS = 50 * 60 * 1000; // ID tokens live 60 minutes
const TOKEN_SAFETY_MARGIN_MS = 5 * 60 * 1000;
const UPSTREAM_TIMEOUT_MS = 25000;

class HttpError extends Error {
  constructor(statusCode, publicMessage) {
    super(publicMessage);
    this.statusCode = statusCode;
    this.publicMessage = publicMessage;
  }
}

// Thrown instead of the original node-fetch error, whose message contains the
// full request URL (and with it the token in the query string).
class UpstreamError extends Error {
  constructor(step, detail) {
    super(`${step}: ${detail}`);
    this.step = step;
  }
}

function allowedOrigins() {
  const extra = (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((o) => o.trim().replace(/\/$/, ''))
    .filter(Boolean);
  return [...SITE_ORIGINS, ...extra];
}

function header(event, name) {
  const headers = event.headers || {};
  const key = Object.keys(headers).find((k) => k.toLowerCase() === name);
  return key ? headers[key] : undefined;
}

// A browser sends Origin on every cross-origin request and on same-origin POSTs.
// Accepted: no Origin (non-browser client), the origin the function itself is
// served from (covers deploy previews and `netlify dev`), or the allow-list.
function originAllowed(event) {
  const origin = header(event, 'origin');
  if (!origin) return true;
  if (allowedOrigins().includes(origin)) return true;
  try {
    return new URL(origin).host === header(event, 'host');
  } catch (_err) {
    return false;
  }
}

function corsHeaders(event) {
  const origin = header(event, 'origin');
  const headers = { Vary: 'Origin' };
  if (origin && originAllowed(event)) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Access-Control-Allow-Methods'] = 'POST, OPTIONS';
    headers['Access-Control-Allow-Headers'] = 'Content-Type';
  }
  return headers;
}

function json(event, statusCode, body, extraHeaders) {
  return {
    statusCode,
    headers: {
      ...corsHeaders(event),
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...extraHeaders
    },
    body: JSON.stringify(body)
  };
}

// POST only, known origins only. Returns a response to send, or null to go on.
function preflight(event) {
  if (!originAllowed(event)) return json(event, 403, { error: 'Origin not allowed' });
  if (event.httpMethod === 'OPTIONS') return { statusCode: 204, headers: corsHeaders(event), body: '' };
  if (event.httpMethod !== 'POST') return json(event, 405, { error: 'Method not allowed' }, { Allow: 'POST, OPTIONS' });
  return null;
}

// Request body as a Buffer, refused when larger than maxBytes.
function bodyBuffer(event, maxBytes) {
  if (!event.body) throw new HttpError(400, 'Missing request body');
  const buffer = event.isBase64Encoded ? Buffer.from(event.body, 'base64') : Buffer.from(event.body);
  if (buffer.length > maxBytes) throw new HttpError(413, 'Request body too large');
  return buffer;
}

function baseUrl() {
  const base = (process.env.ARTVISTA_API_BASE_URL || '').replace(/\/+$/, '');
  if (!/^https:\/\/[^/?#\s]+$/.test(base)) throw new UpstreamError('config', 'ARTVISTA_API_BASE_URL is not an https origin');
  return base;
}

// fetch() that never lets the request URL escape: a network failure is rethrown
// with the step name and node-fetch's error type/code only.
async function upstream(step, path, query, init) {
  const url = `${baseUrl()}${path}?${new URLSearchParams(query).toString()}`;
  try {
    return await fetch(url, { timeout: UPSTREAM_TIMEOUT_MS, ...init });
  } catch (err) {
    throw new UpstreamError(step, `${err.type || err.name || 'error'} ${err.code || ''}`.trim());
  }
}

function tokenExpiry(idToken) {
  try {
    const payload = JSON.parse(Buffer.from(idToken.split('.')[1], 'base64').toString('utf8'));
    if (typeof payload.exp === 'number') return payload.exp * 1000 - TOKEN_SAFETY_MARGIN_MS;
  } catch (_err) {
    // not a readable JWT: use the fallback lifetime
  }
  return Date.now() + TOKEN_FALLBACK_TTL_MS;
}

// The ID token is minted once per warm function instance and reused until it is
// about to expire, instead of spending the long-lived secret on every call.
let cached = null; // { token, expiresAt }
let pending = null;

async function mintToken() {
  const secret = process.env.ARTVISTA_SECRET_TOKEN;
  if (!secret) throw new UpstreamError('config', 'ARTVISTA_SECRET_TOKEN is not set');
  // The backend reads this value from the query string only (no header form).
  const res = await upstream('token', '/get_custom_token/', { token: secret });
  if (!res.ok) throw new UpstreamError('token', `status ${res.status}`);
  const data = await res.json().catch(() => null);
  if (!data || typeof data.id_token !== 'string' || !data.id_token) throw new UpstreamError('token', 'no id_token in response');
  return { token: data.id_token, expiresAt: tokenExpiry(data.id_token) };
}

async function getIdToken() {
  if (cached && cached.expiresAt > Date.now()) return cached.token;
  if (!pending) {
    pending = mintToken()
      .then((fresh) => {
        cached = fresh;
        return fresh.token;
      })
      .finally(() => {
        pending = null;
      });
  }
  return pending;
}

// Calls a backend route with the cached ID token; if the backend refuses it
// (expired or revoked early) the token is minted again, once.
// `makeInit` builds the request options and is called per attempt because a
// multipart stream cannot be sent twice.
async function callBackend(step, path, query, makeInit) {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const token = await getIdToken();
    const res = await upstream(step, path, { token, ...query }, makeInit ? makeInit() : undefined);
    if (res.status !== 401 || attempt === 1) return res;
    cached = null;
  }
  throw new UpstreamError(step, 'unreachable');
}

// Turns anything thrown into a response with a constant body. Logs the step and
// error class only: no URL, no query string, no upstream text.
function failure(event, name, err) {
  if (err instanceof HttpError) return json(event, err.statusCode, { error: err.publicMessage });
  const detail = err instanceof UpstreamError ? err.message : `${(err && err.name) || 'Error'}`;
  console.error(`[${name}] request failed: ${detail}`);
  return json(event, 502, { error: 'Upstream request failed' });
}

module.exports = { HttpError, UpstreamError, preflight, json, header, bodyBuffer, callBackend, failure };
