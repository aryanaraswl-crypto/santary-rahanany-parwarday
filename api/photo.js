export const config={api:{bodyParser:{sizeLimit:'1mb'}}};
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store');
 const {SUPABASE_URL,SUPABASE_SERVICE_ROLE_KEY}=process.env;
 if(!SUPABASE_URL||!SUPABASE_SERVICE_ROLE_KEY)return res.status(503).json({error:'Shared storage is not configured.'});
 const base=SUPABASE_URL.replace(/\/$/,'');
 const headers={apikey:SUPABASE_SERVICE_ROLE_KEY};
 let isAdmin=false;
 const token=String(req.headers.authorization||'').replace(/^Bearer\s+/i,'');
 if(token){
  const check=await fetch(base+'/auth/v1/user',{headers:{apikey:SUPABASE_SERVICE_ROLE_KEY,Authorization:'Bearer '+token}});
  if(!check.ok)return res.status(401).json({error:'Session is invalid.'});
  const user=await check.json();isAdmin=String(user.email||'').toLowerCase()==='aryan.a.raswl@gmail.com';
  if(!isAdmin)return res.status(403).json({error:'This account is not authorized.'});
 }
 try{
  if(req.method==='GET'){
   const id=String(req.query?.childId||'');if(!/^[a-zA-Z0-9_-]{1,80}$/.test(id))return res.status(400).json({error:'Invalid child ID.'});
   const signed=await fetch(base+'/storage/v1/object/sign/child-photos/'+id+'.jpg',{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify({expiresIn:900})});
   if(!signed.ok)return res.status(404).json({error:'Photo not found.'});
   const d=await signed.json(),p=d.signedURL||d.signedUrl;if(!p)return res.status(502).json({error:'Could not create photo link.'});
   return res.status(200).json({url:p.startsWith('http')?p:base+'/storage/v1'+p});
  }
  if(!isAdmin)return res.status(403).json({error:'Only the center administrator can change photos.'});
  if(req.method==='POST'){
   const body=typeof req.body==='string'?JSON.parse(req.body):req.body;
   const id=String(body?.childId||''),m=/^([a-zA-Z0-9_-]{1,80})$/.exec(id),im=/^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(String(body?.image||''));
   if(!m||!im)return res.status(400).json({error:'Invalid photo data.'});
   const bytes=Buffer.from(im[1],'base64');if(!bytes.length||bytes.length>500000)return res.status(413).json({error:'Photo is too large.'});
   const up=await fetch(base+'/storage/v1/object/child-photos/'+id+'.jpg',{method:'POST',headers:{...headers,'Content-Type':'image/jpeg','x-upsert':'true'},body:bytes});
   if(!up.ok)return res.status(502).json({error:'Photo upload failed.'});return res.status(200).json({ok:true,photoPath:id+'.jpg'});
  }
  if(req.method==='DELETE'){
   const id=String(req.query?.childId||'');if(!/^[a-zA-Z0-9_-]{1,80}$/.test(id))return res.status(400).json({error:'Invalid child ID.'});
   const del=await fetch(base+'/storage/v1/object/child-photos',{method:'DELETE',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify({prefixes:[id+'.jpg']})});
   if(!del.ok)return res.status(502).json({error:'Photo delete failed.'});return res.status(200).json({ok:true});
  }
  res.setHeader('Allow','GET, POST, DELETE');return res.status(405).json({error:'Method not allowed.'});
 }catch(e){console.error(e);return res.status(500).json({error:'Photo operation failed.'});}
}