import { createHmac, timingSafeEqual } from 'crypto';

const b64 = value => Buffer.from(value).toString('base64url');
const signature = (payload, secret) => createHmac('sha256', secret).update(payload).digest();

export function issueAdminToken(secret) {
  const payload = b64(JSON.stringify({ role: 'admin', exp: Math.floor(Date.now()/1000) + 12*60*60 }));
  return payload + '.' + signature(payload, secret).toString('base64url');
}

export function verifyAdminToken(token, secret) {
  if (!secret || typeof token !== 'string') return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const expected = signature(parts[0], secret);
  let supplied;
  try { supplied = Buffer.from(parts[1], 'base64url'); } catch { return false; }
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) return false;
  try {
    const payload = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
    return payload.role === 'admin' && Number.isInteger(payload.exp) && payload.exp > Math.floor(Date.now()/1000);
  } catch { return false; }
}

export function issueDeviceToken(deviceId, secret) {
  const payload = b64(JSON.stringify({ role: 'device', deviceId, exp: Math.floor(Date.now()/1000) + 365*24*60*60 }));
  return payload + '.' + signature(payload, secret).toString('base64url');
}

export function verifyDeviceToken(token, secret) {
  if (!secret || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const expected = signature(parts[0], secret);
  let supplied;
  try { supplied = Buffer.from(parts[1], 'base64url'); } catch { return null; }
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) return null;
  try {
    const payload = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
    return payload.role === 'device' && typeof payload.deviceId === 'string' && Number.isInteger(payload.exp) && payload.exp > Math.floor(Date.now()/1000) ? payload.deviceId : null;
  } catch { return null; }
}

export function isAdminRequest(req) {
  const token = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  return verifyAdminToken(token, process.env.APP_AUTH_SECRET);
}
