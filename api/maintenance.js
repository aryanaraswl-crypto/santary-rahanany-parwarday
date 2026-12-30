import { isAdminRequest } from '../lib/admin-auth.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (!isAdminRequest(req)) return res.status(401).json({ error: 'Administrator session is invalid or expired.' });

  const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
  if (!body || body.action !== 'purgeHistory' || body.confirmText !== 'سڕینەوە' ||
      body.backupSaved !== true || body.adminReviewed !== true ||
      !Number.isInteger(body.expectedAttendance) || !Number.isInteger(body.expectedAssessments) || typeof body.expectedUpdatedAt !== 'string' || !body.expectedUpdatedAt) {
    return res.status(400).json({ error: 'Administrator review, backup confirmation, and explicit confirmation are required.' });
  }

  const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env;
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY)
    return res.status(503).json({ error: 'Shared database is not configured.' });

  const base = SUPABASE_URL.replace(/\/$/, '');
  const endpoint = base + '/rest/v1/center_data';
  const headers = { apikey: SUPABASE_SERVICE_ROLE_KEY, 'Content-Type': 'application/json' };

  try {
    const read = await fetch(endpoint + '?id=eq.main&select=data,updated_at', { headers, cache: 'no-store' });
    if (!read.ok) throw new Error('Database read failed');
    const rows = await read.json();
    if (!rows.length || !rows[0]?.data || !rows[0]?.updated_at || !Array.isArray(rows[0].data.children) ||
        !Array.isArray(rows[0].data.records)) {
      return res.status(409).json({ error: 'Database data shape is not valid; nothing was deleted.' });
    }
    const current = rows[0].data;
    const assessments = Array.isArray(current.evaluationRecords) ? current.evaluationRecords : [];
    if (current.records.length !== body.expectedAttendance || assessments.length !== body.expectedAssessments || rows[0].updated_at !== body.expectedUpdatedAt) {
      return res.status(409).json({ error: 'Data changed after the administrator review. Refresh the protection center and review again; nothing was deleted.' });
    }
    const deletedAttendance = current.records.length;
    const deletedAssessments = assessments.length;
    const historyPurgeAt = new Date().toISOString();
    const next = { ...current, records: [], evaluationRecords: [], historyPurgeAt };
    const filter = '?id=eq.main&updated_at=eq.' + encodeURIComponent(rows[0].updated_at);
    const saved = await fetch(endpoint + filter, {
      method: 'PATCH',
      headers: { ...headers, Prefer: 'return=representation' },
      body: JSON.stringify({ data: next, updated_at: new Date().toISOString() })
    });
    if (!saved.ok) throw new Error('Database write failed');
    const savedRows = await saved.json();
    if (!Array.isArray(savedRows) || savedRows.length !== 1)
      return res.status(409).json({ error: 'Data changed during cleanup; refresh and review again. No records were overwritten.' });
    return res.status(200).json({
      ok: true,
      deletedAttendance,
      deletedAssessments,
      historyPurgeAt,
      preservedChildren: current.children.length,
      preservedOtherData: true
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: 'History cleanup failed; check database state before retrying.' });
  }
}
