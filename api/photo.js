export const config = { api: { bodyParser: { sizeLimit: '1mb' } } };

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, SUPABASE_ANON_KEY } = process.env;
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY || !SUPABASE_ANON_KEY) {
    return res.status(503).json({ error: 'Shared storage is not configured.' });
  }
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
  const base = SUPABASE_URL.replace(/\/$/, '');
  const headers = { apikey: SUPABASE_SERVICE_ROLE_KEY };

  try {
    if (req.method === 'POST') {
      const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
      const childId = String(body?.childId || '');
      const match = /^([a-zA-Z0-9_-]{1,80})$/.exec(childId);
      const imageMatch = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(String(body?.image || ''));
      if (!match || !imageMatch) return res.status(400).json({ error: 'Invalid photo data.' });
      const bytes = Buffer.from(imageMatch[1], 'base64');
      if (!bytes.length || bytes.length > 500000) return res.status(413).json({ error: 'Photo is too large.' });
      const upload = await fetch(base + '/storage/v1/object/child-photos/' + childId + '.jpg', {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'image/jpeg', 'x-upsert': 'true' },
        body: bytes
      });
      if (!upload.ok) {
        const detail = await upload.text();
        console.error('Photo upload failed:', upload.status, detail);
        return res.status(502).json({ error: 'Photo upload failed.' });
      }
      return res.status(200).json({ ok: true, photoPath: childId + '.jpg' });
    }

    if (req.method === 'DELETE') {
      const childId = String(req.query?.childId || '');
      if (!/^[a-zA-Z0-9_-]{1,80}$/.test(childId)) return res.status(400).json({ error: 'Invalid child ID.' });
      const removed = await fetch(base + '/storage/v1/object/child-photos', {
        method: 'DELETE',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ prefixes: [childId + '.jpg'] })
      });
      if (!removed.ok) { const detail = await removed.text(); console.error('Photo delete failed:', removed.status, detail); return res.status(502).json({ error: 'Photo delete failed.' }); }
      return res.status(200).json({ ok: true });
    }

    if (req.method === 'GET') {
      const childId = String(req.query?.childId || '');
      if (!/^[a-zA-Z0-9_-]{1,80}$/.test(childId)) return res.status(400).json({ error: 'Invalid child ID.' });
      const signed = await fetch(base + '/storage/v1/object/sign/child-photos/' + childId + '.jpg', {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ expiresIn: 3600 })
      });
      if (!signed.ok) return res.status(404).json({ error: 'Photo not found.' });
      const data = await signed.json();
      const signedPath = data.signedURL || data.signedUrl;
      if (!signedPath) return res.status(502).json({ error: 'Could not create photo link.' });
      const url = signedPath.startsWith('http') ? signedPath : base + '/storage/v1' + signedPath;
      return res.status(200).json({ url });
    }

    res.setHeader('Allow', 'GET, POST, DELETE');
    return res.status(405).json({ error: 'Method not allowed.' });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: 'Photo operation failed.' });
  }
}
