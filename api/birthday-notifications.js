import webpush from 'web-push';

function baghdadToday() {
  const parts=new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Baghdad',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
  const value=Object.fromEntries(parts.map(p=>[p.type,p.value]));
  return new Date(Date.UTC(Number(value.year),Number(value.month)-1,Number(value.day)));
}
function birthdayIn15thYear(birthDate) {
  if(!/^\d{4}-\d{2}-\d{2}$/.test(String(birthDate||'')))return null;
  const [y,m,d]=birthDate.split('-').map(Number);
  const date=new Date(Date.UTC(y+15,m-1,d));
  if(date.getUTCMonth()!==m-1 && m===2 && d===29) return new Date(Date.UTC(y+15,1,28));
  return date;
}
async function dbFetch(url,headers,options={}) {
  const response=await fetch(url,{...options,headers:{...headers,...options.headers}});
  if(!response.ok)throw new Error('Supabase request failed: '+response.status);
  return response;
}
export default async function handler(req,res) {
  res.setHeader('Cache-Control','no-store');
  if(req.method!=='GET'){res.setHeader('Allow','GET');return res.status(405).json({error:'Method not allowed'});}
  const secret=process.env.CRON_SECRET;
  const supplied=String(req.headers.authorization||'');
  if(!secret || supplied!=='Bearer '+secret)return res.status(401).json({error:'Unauthorized'});
  const {SUPABASE_URL,SUPABASE_SERVICE_ROLE_KEY,VAPID_PUBLIC_KEY,VAPID_PRIVATE_KEY}=process.env;
  if(!SUPABASE_URL||!SUPABASE_SERVICE_ROLE_KEY||!VAPID_PUBLIC_KEY||!VAPID_PRIVATE_KEY)return res.status(503).json({error:'Birthday notifications are not configured.'});
  const base=SUPABASE_URL.replace(/\/$/,'');
  const headers={apikey:SUPABASE_SERVICE_ROLE_KEY,Authorization:'Bearer '+SUPABASE_SERVICE_ROLE_KEY,'Content-Type':'application/json'};
  try {
    const dataResponse=await dbFetch(base+'/rest/v1/center_data?id=eq.main&select=data',headers);
    const dataRows=await dataResponse.json();
    const children=dataRows[0]?.data?.children||[];
    const subResponse=await dbFetch(base+'/rest/v1/center_push_subscriptions?select=endpoint,subscription',headers);
    const subscriptions=await subResponse.json();
    if(!subscriptions.length)return res.status(200).json({ok:true,sent:0,devices:0});
    webpush.setVapidDetails('mailto:notifications@center-attendance.invalid',VAPID_PUBLIC_KEY,VAPID_PRIVATE_KEY);
    const today=baghdadToday();
    let sent=0,eligible=0;
    for(const child of children){
      const birthday=birthdayIn15thYear(child.birthDate);
      if(!birthday)continue;
      const days=Math.round((birthday.getTime()-today.getTime())/86400000);
      if(days!==2)continue;
      eligible++;
      const birthdayYear=birthday.getUTCFullYear();
      const noticeUrl=base+'/rest/v1/center_birthday_notices?child_id=eq.'+encodeURIComponent(String(child.id))+'&birthday_year=eq.'+birthdayYear+'&select=child_id';
      const prior=await dbFetch(noticeUrl,headers);
      if((await prior.json()).length)continue;
      const payload=JSON.stringify({title:'ئاگاداری تەمەنی منداڵ',body:'٢ ڕۆژی ماوە تا '+String(child.name||'منداڵ')+' تەمەنی ١٥ ساڵی تەواو بکات.',tag:'age15-'+child.id+'-'+birthdayYear,url:'/'});
      await Promise.all(subscriptions.map(async row=>{
        try { await webpush.sendNotification(row.subscription,payload); sent++; }
        catch(error) {
          if(error.statusCode===404||error.statusCode===410) {
            await fetch(base+'/rest/v1/center_push_subscriptions?endpoint=eq.'+encodeURIComponent(row.endpoint),{method:'DELETE',headers});
          } else { console.error('Push delivery failed:',error.statusCode||error.message); }
        }
      }));
      await dbFetch(base+'/rest/v1/center_birthday_notices?on_conflict=child_id,birthday_year',headers,{method:'POST',headers:{Prefer:'resolution=ignore-duplicates,return=minimal'},body:JSON.stringify({child_id:String(child.id),birthday_year:birthdayYear,sent_at:new Date().toISOString()})});
    }
    return res.status(200).json({ok:true,eligible,sent,devices:subscriptions.length});
  } catch(error) { console.error(error); return res.status(500).json({error:'Birthday notification job failed.'}); }
}