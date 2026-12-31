import { isAdminRequest, issueDeviceToken, verifyDeviceToken } from '../lib/admin-auth.js';

const base = () => String(process.env.SUPABASE_URL||'').replace(/\/$/,'');
const headers = () => ({ apikey: process.env.SUPABASE_SERVICE_ROLE_KEY, 'Content-Type':'application/json' });
async function readData(){
 const response=await fetch(base()+'/rest/v1/center_data?id=eq.main&select=data',{headers:headers()});
 if(!response.ok)throw new Error('Database read failed');
 const rows=await response.json();
 return rows[0]?.data||{children:[],records:[]};
}
async function writeData(data){
 const response=await fetch(base()+'/rest/v1/center_data?on_conflict=id',{method:'POST',headers:{...headers(),Prefer:'resolution=merge-duplicates,return=minimal'},body:JSON.stringify({id:'main',data,updated_at:new Date().toISOString()})});
 if(!response.ok)throw new Error('Database write failed');
}
const validDevice=id=>typeof id==='string'&&/^[a-zA-Z0-9-]{12,100}$/.test(id);
const cleanName=name=>String(name||'').trim().replace(/\s+/g,' ');
const norm=name=>cleanName(name).toLocaleLowerCase();

export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store');
 const {SUPABASE_URL,SUPABASE_SERVICE_ROLE_KEY,APP_AUTH_SECRET}=process.env;
 if(!SUPABASE_URL||!SUPABASE_SERVICE_ROLE_KEY||!APP_AUTH_SECRET||APP_AUTH_SECRET.length<32)return res.status(503).json({error:'ڕێکخستنەکانی دەستڕاگەیشتن ئامادە نین.'});
 const admin=isAdminRequest(req);
 try{
  const data=await readData();
  const users=Array.isArray(data.accessUsers)?data.accessUsers:[];
  if(req.method==='GET'){
   if(req.query?.list==='1'){
    const visibleUsers=users.map(item=>admin?item:{
     name:cleanName(item.name),status:String(item.status||'pending'),
     requestedAt:item.requestedAt||null,approvedAt:item.approvedAt||null
    });
    return res.status(200).json({users:visibleUsers});
   }
   const deviceId=String(req.query?.deviceId||'');
   if(!validDevice(deviceId))return res.status(400).json({error:'ناسنامەی ئامێر دروست نییە.'});
   const user=users.find(item=>item.deviceId===deviceId);
   if(user?.status==='approved'){
    const supplied=String(req.headers.authorization||'').replace(/^Bearer\s+/i,'');
    const validToken=verifyDeviceToken(supplied,APP_AUTH_SECRET)===deviceId;
    return res.status(200).json({status:'approved',accessToken:validToken?supplied:issueDeviceToken(deviceId,APP_AUTH_SECRET)});
   }
   return res.status(200).json({status:user?.status||'none'});
  }
  if(req.method!=='POST'){res.setHeader('Allow','GET, POST');return res.status(405).json({error:'Method not allowed.'});}
  const body=typeof req.body==='string'?JSON.parse(req.body):req.body||{};
  const action=String(body.action||''),deviceId=String(body.deviceId||'');
  if(action==='request'){
   if(!validDevice(deviceId))return res.status(400).json({error:'ناسنامەی ئامێر دروست نییە.'});
   const name=cleanName(body.name);
   if(name.length<5||name.length>160||name.split(' ').length<3)return res.status(400).json({error:'تکایە ناوی سیانی تەواو بنووسە.'});
   const existing=users.find(item=>item.deviceId===deviceId);
   if(existing){
    if(existing.status==='approved')return res.status(200).json({status:'approved',accessToken:issueDeviceToken(deviceId,APP_AUTH_SECRET)});
    return res.status(200).json({status:existing.status});
   }
   if(users.some(item=>['pending','approved'].includes(item.status)&&norm(item.name)===norm(name)))return res.status(409).json({error:'ئەم ناوە پێشتر لە ئامێرێکی تر ڕێگەپێدراوە. تکایە پەیوەندی بە بەڕێوبەرەوە بکە.'});
   if(users.length>=1000)return res.status(413).json({error:'ژمارەی بەکارهێنەران لە سنووری دیاریکراو زیاترە.'});
   users.push({deviceId,name,status:'pending',requestedAt:new Date().toISOString()});
   data.accessUsers=users;await writeData(data);
   return res.status(200).json({status:'pending'});
  }
  if(!admin)return res.status(401).json({error:'ئەم کردارە تەنها بۆ بەڕێوبەرە.'});
  if(!validDevice(deviceId)||!['approve','reject','revoke'].includes(action))return res.status(400).json({error:'داواکارییەکە دروست نییە.'});
  const index=users.findIndex(item=>item.deviceId===deviceId);
  if(index<0)return res.status(404).json({error:'بەکارهێنەر نەدۆزرایەوە.'});
  if(action==='approve'){
   users[index]={...users[index],status:'approved',approvedAt:new Date().toISOString()};
  }else if(action==='reject'){
   users[index]={...users[index],status:'rejected',rejectedAt:new Date().toISOString()};
  }else{
   users[index]={...users[index],status:'revoked',revokedAt:new Date().toISOString()};
  }
  data.accessUsers=users;await writeData(data);
  return res.status(200).json({ok:true,status:users[index].status});
 }catch(error){
  console.error(error);
  return res.status(500).json({error:'کرداری بەڕێوەبردنی بەکارهێنەران سەرکەوتوو نەبوو.'});
 }
}
