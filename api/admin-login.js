import { timingSafeEqual } from 'crypto';
import { issueAdminToken } from '../lib/admin-auth.js';

export default function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).json({error:'Method not allowed.'}); }
  const { CENTER_APP_PIN, APP_AUTH_SECRET } = process.env;
  if (!CENTER_APP_PIN || !/^\\d{4,12}$/.test(CENTER_APP_PIN) || !APP_AUTH_SECRET || APP_AUTH_SECRET.length < 32) {
    return res.status(503).json({error:'Administrator PIN login is not configured.'});
  }
  const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
  const supplied = String(body?.pin || '');
  const a = Buffer.from(supplied);
  const b = Buffer.from(CENTER_APP_PIN);
  const valid = a.length === b.length && timingSafeEqual(a, b);
  if (!valid) return res.status(401).json({error:'PIN ـەکە هەڵەیە.'});
  return res.status(200).json({token:issueAdminToken(APP_AUTH_SECRET), expiresIn:43200});
}
