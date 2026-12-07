export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (!['POST','DELETE'].includes(req.method)) { res.setHeader('Allow','POST, DELETE'); return res.status(405).json({error:'Method not allowed'}); }
  const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env;
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) return res.status(503).json({error:'Shared database is not configured.'});
  const base=SUPABASE_URL.replace(/\/$/,'');
  const endpoint=base+'/rest/v1/center_push_subscriptions';
  const headers={apikey:SUPABASE_SERVICE_ROLE_KEY,Authorization:'Bearer '+SUPABASE_SERVICE_ROLE_KEY,'Content-Type':'application/json'};
  try {
    const body=typeof req.body==='string'?JSON.parse(req.body):req.body;
    if(req.method==='POST'){
      const subscription=body?.subscription;
      if(!subscription?.endpoint || !subscription?.keys?.p256dh || !subscription?.keys?.auth || String(subscription.endpoint).length>2048) return res.status(400).json({error:'Invalid push subscription.'});
      const saved=await fetch(endpoint+'?on_conflict=endpoint',{method:'POST',headers:{...headers,Prefer:'resolution=merge-duplicates,return=minimal'},body:JSON.stringify({endpoint:subscription.endpoint,subscription,updated_at:new Date().toISOString()})});
      if(!saved.ok){const detail=await saved.text();console.error('Subscription save failed:',saved.status,detail);return res.status(502).json({error:'Supabase '+saved.status+': '+detail.slice(0,500)});}
      return res.status(200).json({ok:true});
    }
    const subscription=body?.subscription;
    if(!subscription?.endpoint)return res.status(400).json({error:'Missing subscription endpoint.'});
    const removed=await fetch(endpoint+'?endpoint=eq.'+encodeURIComponent(subscription.endpoint),{method:'DELETE',headers});
    if(!removed.ok)throw new Error('Subscription delete failed');
    return res.status(200).json({ok:true});
  } catch(error) { console.error(error); return res.status(500).json({error:'Push subscription could not be saved.'}); }
}