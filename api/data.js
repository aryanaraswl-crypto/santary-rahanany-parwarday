export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET' && req.method !== 'PUT') {
    res.setHeader('Allow', 'GET, PUT');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, SUPABASE_ANON_KEY } = process.env;
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY || !SUPABASE_ANON_KEY) {
    return res.status(503).json({ error: 'Shared database is not configured yet.' });
  }
  if (req.method === 'GET' && req.query?.status === '1') return res.status(200).json({ configured: true });
  const token = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (!token) return res.status(401).json({ error: 'Authentication required.' });
  const authCheck = await fetch(SUPABASE_URL.replace(/\/$/, '') + '/auth/v1/user', {
    headers: { apikey: SUPABASE_SERVICE_ROLE_KEY, Authorization: 'Bearer ' + token }
  });
  if (!authCheck.ok) return res.status(401).json({ error: 'Session is invalid.' });
  const authUser = await authCheck.json();
  if (String(authUser.email || '').toLowerCase() !== 'aryan.a.raswl@gmail.com') {
    return res.status(403).json({ error: 'This account is not authorized.' });
  }

  const endpoint = SUPABASE_URL.replace(/\/$/, '') + '/rest/v1/center_data';
  const headers = {
    apikey: SUPABASE_SERVICE_ROLE_KEY,
    'Content-Type': 'application/json'
  };

  try {
    if (req.method === 'GET') {
      const response = await fetch(endpoint + '?id=eq.main&select=data', { headers });
      if (!response.ok) throw new Error('Database read failed: ' + response.status);
      const rows = await response.json();
      return res.status(200).json({ data: rows[0]?.data ?? null });
    }

    const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
    if (!body || !Array.isArray(body.children) || !Array.isArray(body.records) || (body.deletedChildIds !== undefined && !Array.isArray(body.deletedChildIds))) {
      return res.status(400).json({ error: 'Invalid data format.' });
    }
    if (body.children.length > 500 || body.records.length > 20000) {
      return res.status(413).json({ error: 'Data limit exceeded.' });
    }
    const response = await fetch(endpoint + '?on_conflict=id', {
      method: 'POST',
      headers: { ...headers, Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify({ id: 'main', data: { children: body.children, records: body.records, deletedChildIds: body.deletedChildIds || [] }, updated_at: new Date().toISOString() })
    });
    if (!response.ok) throw new Error('Database write failed: ' + response.status);
    return res.status(200).json({ ok: true });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: 'Database operation failed.' });
  }
}
