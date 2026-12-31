import { isAdminRequest, verifyDeviceToken } from '../lib/admin-auth.js';

const emptyWeeklyGroups = () => Array.from({length:10},(_,i)=>({
  id:i+1, teacher:'', days:{sun:[],mon:[],tue:[],wed:[],thu:[]}
}));
const emptyNaturalTrainers = () => ['', '', ''];
const emptyEvaluationControls = () => [false, false, false];
const validEvaluationControls = value => Array.isArray(value) && value.length === 3 && value.every(x => typeof x === 'boolean');
const naturalDayKeys = ['sun','mon','tue','wed','thu'];
const emptyNaturalSchedule = () => Array.from({length:3},()=>Object.fromEntries(naturalDayKeys.map(key=>[key,[]])));
const validNaturalSchedule = (value) => Array.isArray(value) && value.length === 3 && value.every(window => window && naturalDayKeys.every(key => Array.isArray(window[key]) && window[key].length <= 5 && window[key].every(item => item === null || (typeof item === 'string' && item.trim().length > 0 && item.length <= 100) || (item && typeof item.name === 'string' && item.name.trim().length > 0 && item.name.length <= 100 && typeof item.arrival === 'string' && (item.arrival === '' || /^([01]\d|2[0-3]):[0-5]\d$/.test(item.arrival))))));
const naturalEntries = (value) => value.map(window => Object.fromEntries(naturalDayKeys.map(key => [key,(window[key]||[]).map(item => typeof item === 'string' ? {name:item,arrival:''} : item)])));
const validNaturalTrainers = (value) => Array.isArray(value) && value.length === 3 &&
  value.every((name) => typeof name === 'string' && name.length <= 100);
const validWeeklyGroups = (groups) => {
  if (!Array.isArray(groups) || groups.length !== 10) return false;
  const keys = ['sun','mon','tue','wed','thu'];
  return groups.every((g) => g && typeof g.teacher === 'string' &&
    keys.every((key) => Array.isArray(g.days?.[key]) && g.days[key].length <= 200 &&
      g.days[key].every((item) => item === null || (item && typeof item.id === 'string' &&
        typeof item.name === 'string' && item.name.trim().length > 0 &&
        item.name.length <= 100 && typeof item.present === 'boolean'))));
};

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (!['GET','PUT'].includes(req.method)) {
    res.setHeader('Allow','GET, PUT');
    return res.status(405).json({error:'Method not allowed'});
  }
  const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env;
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY)
    return res.status(503).json({error:'Shared database is not configured yet.'});
  if (req.method === 'GET' && req.query?.status === '1')
    return res.status(200).json({configured:true});

  const base=SUPABASE_URL.replace(/\/$/,'');
  const endpoint=base+'/rest/v1/center_data';
  const headers={apikey:SUPABASE_SERVICE_ROLE_KEY,'Content-Type':'application/json'};
  const token=String(req.headers.authorization||'').replace(/^Bearer\s+/i,'');
  const isAdmin=isAdminRequest(req);
  const deviceId=isAdmin?null:verifyDeviceToken(token,process.env.APP_AUTH_SECRET);
  if(!isAdmin && !deviceId)
    return res.status(401).json({error:'Device access is missing or expired.'});

  try {
    if(req.method==='GET') {
      const response=await fetch(endpoint+'?id=eq.main&select=data,updated_at',{headers});
      if(!response.ok) throw new Error('Database read failed');
      const rows=await response.json();
      const data=rows[0]?.data??{children:[],records:[],deletedChildIds:[],teachersByRoom:{},weeklyGroups:emptyWeeklyGroups(),naturalTrainers:emptyNaturalTrainers(),naturalSchedule:emptyNaturalSchedule(),evaluationRecords:[],evaluationControls:emptyEvaluationControls()};
      if(!isAdmin && !(Array.isArray(data.accessUsers)&&data.accessUsers.some(user=>user.deviceId===deviceId&&user.status==='approved')))
        return res.status(403).json({error:'ئەم ئامێرە ڕێگەپێدانی چالاکی نییە.'});
      if(!Array.isArray(data.evaluationRecords)) data.evaluationRecords=[];
      if(!validEvaluationControls(data.evaluationControls)) data.evaluationControls=emptyEvaluationControls();
      if(!Array.isArray(data.weeklyGroups)) data.weeklyGroups=emptyWeeklyGroups();
      if(!Array.isArray(data.naturalTrainers) || data.naturalTrainers.length !== 3) data.naturalTrainers=emptyNaturalTrainers();
      if(!validNaturalSchedule(data.naturalSchedule)) data.naturalSchedule=emptyNaturalSchedule();
      return res.status(200).json({data,updatedAt:rows[0]?.updated_at||null});
    }

    const body=typeof req.body==='string'?JSON.parse(req.body):req.body;
    const read=await fetch(endpoint+'?id=eq.main&select=data',{headers});
    if(!read.ok) throw new Error('Database read failed');
    const rows=await read.json();
    const current=rows[0]?.data??{children:[],records:[],deletedChildIds:[],teachersByRoom:{},weeklyGroups:emptyWeeklyGroups(),naturalTrainers:emptyNaturalTrainers(),naturalSchedule:emptyNaturalSchedule(),evaluationRecords:[],evaluationControls:emptyEvaluationControls()};
    if(!isAdmin && !(Array.isArray(current.accessUsers)&&current.accessUsers.some(user=>user.deviceId===deviceId&&user.status==='approved')))
      return res.status(403).json({error:'ڕێگەپێدانی ئەم ئامێرە هەڵوەشێنراوەتەوە.'});
    if(!Array.isArray(current.evaluationRecords)) current.evaluationRecords=[];
    if(!validEvaluationControls(current.evaluationControls)) current.evaluationControls=emptyEvaluationControls();
    if(!Array.isArray(current.weeklyGroups)) current.weeklyGroups=emptyWeeklyGroups();
    if(!validNaturalSchedule(current.naturalSchedule)) current.naturalSchedule=emptyNaturalSchedule();
    let next;
    let skippedRecords=0;

    if(isAdmin) {
      if(!body||!Array.isArray(body.children)||!Array.isArray(body.records)||
        (body.deletedChildIds!==undefined&&!Array.isArray(body.deletedChildIds)))
        return res.status(400).json({error:'Invalid data format.'});
      if(body.children.length>100||body.records.length>20000)
        return res.status(413).json({error:'Data limit exceeded.'});
      const evaluationRecords=body.evaluationRecords===undefined?current.evaluationRecords:body.evaluationRecords;
      const evaluationControls=body.evaluationControls===undefined?current.evaluationControls:body.evaluationControls;
      if(!validEvaluationControls(evaluationControls)) return res.status(400).json({error:'Invalid evaluation controls.'});
      if(!Array.isArray(evaluationRecords)||evaluationRecords.length>5000||evaluationRecords.some(r=>!r||typeof r.id!=='string'||r.id.length>120||typeof r.childId!=='string'||r.childId.length>120||typeof r.childName!=='string'||r.childName.length>120||!Array.isArray(r.evaluationDates)||r.evaluationDates.length!==3||!r.ratings||typeof r.ratings!=='object'||Array.isArray(r.ratings)))
        return res.status(400).json({error:'Invalid child evaluation data.'});
      const weeklyGroups=body.weeklyGroups===undefined?current.weeklyGroups:body.weeklyGroups;
      const naturalTrainers=body.naturalTrainers===undefined?(current.naturalTrainers||emptyNaturalTrainers()):body.naturalTrainers;
      if(!validWeeklyGroups(weeklyGroups))
        return res.status(400).json({error:'Invalid weekly group data.'});
      if(!validNaturalTrainers(naturalTrainers))
        return res.status(400).json({error:'Invalid natural trainer data.'});
      const naturalSchedule=body.naturalSchedule===undefined?current.naturalSchedule:body.naturalSchedule;
      if(!validNaturalSchedule(naturalSchedule))
        return res.status(400).json({error:'Invalid natural therapy schedule.'});
      next={children:body.children,records:body.records,deletedChildIds:body.deletedChildIds||[],
        teachersByRoom:body.teachersByRoom||current.teachersByRoom||{},weeklyGroups,naturalTrainers,naturalSchedule,evaluationRecords,evaluationControls,accessUsers:Array.isArray(current.accessUsers)?current.accessUsers:[],
        ...(current.historyPurgeAt?{historyPurgeAt:current.historyPurgeAt}:{})};
    } else {
      if(!body||!Array.isArray(body.records)||
        Object.keys(body).some(k=>!['records','weeklyGroups','naturalSchedule','evaluationRecords'].includes(k)))
        return res.status(403).json({error:'Staff can only record attendance.'});

      const allowed=new Set((current.children||[]).map(c=>String(c.id)));
      const merged=[...(current.records||[])];
      let acceptedRecords=0;
      for(const r of body.records) {
        // Ignore stale local-only records so they cannot block valid attendance updates.
        if(!r||!allowed.has(String(r.childId))||!/^\d{4}-\d{2}-\d{2}$/.test(String(r.date))||
          !['string','undefined'].includes(typeof r.arrival)||
          !['string','undefined'].includes(typeof r.departure)) {
          skippedRecords++;
          continue;
        }
        acceptedRecords++;
        const i=merged.findIndex(x=>String(x.childId)===String(r.childId)&&x.date===r.date);
        if(i<0) merged.push({childId:String(r.childId),date:r.date,arrival:r.arrival||'',departure:r.departure||''});
        else merged[i]={...merged[i],arrival:r.arrival||merged[i].arrival||'',departure:r.departure||merged[i].departure||''};
      }
      if(acceptedRecords===0 && body.records.length>0)
        return res.status(400).json({error:'No attendance records match the shared child list. Sign in as administrator to sync the child list first.'});
      if(merged.length>20000) return res.status(413).json({error:'Data limit exceeded.'});

      let evaluationRecords=current.evaluationRecords||[];
      if(body.evaluationRecords!==undefined) {
        if(!Array.isArray(body.evaluationRecords)||body.evaluationRecords.length>5000)
          return res.status(400).json({error:'Invalid child evaluation data.'});
        const mergedEvaluations=[...evaluationRecords];
        for(const item of body.evaluationRecords) {
          if(!item||typeof item.id!=='string'||item.id.length>120||typeof item.childId!=='string'||item.childId.length>120||
            typeof item.childName!=='string'||item.childName.length>120||!Array.isArray(item.evaluationDates)||item.evaluationDates.length!==3||
            !item.ratings||typeof item.ratings!=='object'||Array.isArray(item.ratings))
            return res.status(400).json({error:'Invalid child evaluation data.'});
          const index=mergedEvaluations.findIndex(existing=>existing.id===item.id);
          if(index<0&&!allowed.has(String(item.childId)))
            return res.status(403).json({error:'Assessment must belong to a child in the shared center list.'});
          if(index>=0&&String(mergedEvaluations[index].childId)!==String(item.childId))
            return res.status(403).json({error:'An assessment cannot be reassigned to another child.'});
          for(let round=0;round<3;round++) if(!current.evaluationControls[round]) {
            const before=index>=0?mergedEvaluations[index]:null;
            const beforeDate=before?.evaluationDates?.[round]||'';
            const afterDate=item.evaluationDates?.[round]||'';
            const beforeSigner=before?.signers?.[round]||'';
            const afterSigner=item.signers?.[round]||'';
            if(beforeDate!==afterDate || beforeSigner!==afterSigner)
              return res.status(403).json({error:'This assessment round is locked by the administrator.'});
            const keys=new Set([...Object.keys(before?.ratings||{}),...Object.keys(item.ratings||{})]);
            for(const key of keys) if(String(before?.ratings?.[key]?.[round]??'')!==String(item.ratings?.[key]?.[round]??''))
              return res.status(403).json({error:'This assessment round is locked by the administrator.'});
          }
          if(index<0) mergedEvaluations.push(item);
          else if(String(item.updatedAt||'')>=String(mergedEvaluations[index].updatedAt||'')) mergedEvaluations[index]=item;
        }
        evaluationRecords=mergedEvaluations;
      }

      let naturalSchedule=current.naturalSchedule;
      if(body.naturalSchedule!==undefined) {
        if(!validNaturalSchedule(body.naturalSchedule))
          return res.status(400).json({error:'Invalid natural therapy attendance data.'});
        const submitted=naturalEntries(body.naturalSchedule);
        const existing=naturalEntries(current.naturalSchedule);
        for(let i=0;i<3;i++) for(const key of naturalDayKeys) {
          if(submitted[i][key].length!==existing[i][key].length)
            return res.status(403).json({error:'Only the administrator can change natural therapy child lists.'});
          for(let j=0;j<existing[i][key].length;j++) {
            const before=existing[i][key][j], after=submitted[i][key][j];
            // Empty schedule slots are valid and must not break attendance sync.
            if(before===null || after===null) {
              if(before!==after) return res.status(403).json({error:'Only the administrator can change natural therapy child lists.'});
              continue;
            }
            if(after.name!==before.name || (before.arrival && after.arrival!==before.arrival) || (after.arrival!=='' && !/^([01]\d|2[0-3]):[0-5]\d$/.test(after.arrival)))
              return res.status(403).json({error:'Staff can only record natural therapy arrival times.'});
          }
        }
        naturalSchedule=submitted;
      }
      let weeklyGroups=current.weeklyGroups;
      if(body.weeklyGroups!==undefined) {
        if(!validWeeklyGroups(body.weeklyGroups))
          return res.status(400).json({error:'Invalid weekly group data.'});
        const submitted=body.weeklyGroups;
        const existing=current.weeklyGroups;
        if(submitted.some((g,i)=>g.teacher!==String(existing[i]?.teacher||'')))
          return res.status(403).json({error:'Only the administrator can change teacher names.'});
        weeklyGroups=submitted.map((g,i)=>({...g,teacher:String(existing[i]?.teacher||'')}));
      }
      next={...current,records:merged,weeklyGroups,naturalSchedule,evaluationRecords,evaluationControls:current.evaluationControls};
    }

    const saved=await fetch(endpoint+'?on_conflict=id',{
      method:'POST',
      headers:{...headers,Prefer:'resolution=merge-duplicates,return=minimal'},
      body:JSON.stringify({id:'main',data:next,updated_at:new Date().toISOString()})
    });
    if(!saved.ok) throw new Error('Database write failed');
    return res.status(200).json({ok:true,skippedRecords:typeof skippedRecords==='number'?skippedRecords:0});
  } catch(error) {
    console.error(error);
    return res.status(500).json({error:'Database operation failed.'});
  }
}
