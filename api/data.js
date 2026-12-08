import { isAdminRequest } from '../lib/admin-auth.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (!['GET','PUT'].includes(req.method)) { res.setHeader('Allow','GET, PUT'); return res.status(405).json({error:'Method not allowed'}); }
  const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env;
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) return res.status(503).json({error:'Shared database is not configured yet.'});
  if (req.method === 'GET' && req.query?.status === '1') return res.status(200).json({configured:true});
  const base=SUPABASE_URL.replace(/\/$/,'');
  const endpoint=base+'/rest/v1/center_data';
  const headers={apikey:SUPABASE_SERVICE_ROLE_KEY,'Content-Type':'application/json'};
  const token=String(req.headers.authorization||'').replace(/^Bearer\s+/i,'');
  const isAdmin=isAdminRequest(req);
  if(token && !isAdmin)return res.status(401).json({error:'Administrator session is invalid or expired.'});
  try{
    if(req.method==='GET'){
      const response=await fetch(endpoint+'?id=eq.main&select=data',{headers});
      if(!response.ok)throw new Error('Database read failed');
      const rows=await response.json();
      return res.status(200).json({data:rows[0]?.data??{children:[],records:[],deletedChildIds:[],teachersByRoom:{},weeklyGroups:Array.from({length:10},(_,i)=>({id:i+1,teacher:'',children:[]}))}});
    }
    const body=typeof req.body==='string'?JSON.parse(req.body):req.body;
    const read=await fetch(endpoint+'?id=eq.main&select=data',{headers});
    if(!read.ok)throw new Error('Database read failed');
    const rows=await read.json();
    const current=rows[0]?.data??{children:[],records:[],deletedChildIds:[],teachersByRoom:{},weeklyGroups:Array.from({length:10},(_,i)=>({id:i+1,teacher:'',children:[]}))};
    let next;
    if(isAdmin){
      if(!body||!Array.isArray(body.children)||!Array.isArray(body.records)||(body.deletedChildIds!==undefined&&!Array.isArray(body.deletedChildIds)))return res.status(400).json({error:'Invalid data format.'});
      if(body.children.length>100||body.records.length>20000)return res.status(413).json({error:'Data limit exceeded.'});
      const weeklyGroups=Array.isArray(body.weeklyGroups)&&body.weeklyGroups.length===10?body.weeklyGroups:(current.weeklyGroups||Array.from({length:10},(_,i)=>({id:i+1,teacher:'',children:[]})));\n      if(weeklyGroups.some(g=>!g||typeof g.teacher!=='string'||!Array.isArray(g.children)||g.children.length>200||g.children.some(n=>typeof n!=='string'||n.length>100)))return res.status(400).json({error:'Invalid weekly group data.'});\n      next={children:body.children,records:body.records,deletedChildIds:body.deletedChildIds||[],teachersByRoom:body.teachersByRoom||current.teachersByRoom||{},weeklyGroups};
    }else{
      if(!body||!Array.isArray(body.records)||Object.keys(body).some(k=>k!=='records'))return res.status(403).json({error:'Staff can only record attendance.'});
      const allowed=new Set((current.children||[]).map(c=>String(c.id)));
      const merged=[...(current.records||[])];
      for(const r of body.records){
        if(!r||!allowed.has(String(r.childId))||!/^\d{4}-\d{2}-\d{2}$/.test(String(r.date))||!['string','undefined'].includes(typeof r.arrival)||!['string','undefined'].includes(typeof r.departure))return res.status(400).json({error:'Invalid attendance record.'});
        const i=merged.findIndex(x=>x.childId===r.childId&&x.date===r.date);
        if(i<0)merged.push({childId:r.childId,date:r.date,arrival:r.arrival||'',departure:r.departure||''});
        else merged[i]={...merged[i],arrival:r.arrival||merged[i].arrival||'',departure:r.departure||merged[i].departure||''};
      }
      if(merged.length>20000)return res.status(413).json({error:'Data limit exceeded.'});
      next={...current,records:merged};
    }
    const saved=await fetch(endpoint+'?on_conflict=id',{method:'POST',headers:{...headers,Prefer:'resolution=merge-duplicates,return=minimal'},body:JSON.stringify({id:'main',data:next,updated_at:new Date().toISOString()})});
    if(!saved.ok)throw new Error('Database write failed');
    return res.status(200).json({ok:true});
  }catch(error){console.error(error);return res.status(500).json({error:'Database operation failed.'});}
}