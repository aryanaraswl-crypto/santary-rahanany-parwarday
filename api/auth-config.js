export default function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed.' });
  const { SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY } = process.env;
  if (!SUPABASE_URL || !NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    return res.status(503).json({ error: 'Supabase Auth is not configured.' });
  }
  return res.status(200).json({ url: SUPABASE_URL, anonKey: NEXT_PUBLIC_SUPABASE_ANON_KEY });
}
