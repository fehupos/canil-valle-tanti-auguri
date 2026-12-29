// The Worker is the only writer. Never expose the service key in static assets.
const MAX_BYTES = 8192;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PRODUCTION = new Set(['valletantiauguri.com.br','www.valletantiauguri.com.br']);
const UTM = ['utm_source','utm_medium','utm_campaign','utm_content','utm_term','utm_id'];
const CLICK = ['gclid','fbclid','gbraid','wbraid'];
const trim = (v,max=120) => {
  if (typeof v !== 'string') return null;
  const s=v.trim().slice(0,max);
  return s && !/[@\r\n<>]/.test(s) && !/https?:\/\//i.test(s) ? s : null;
};
const clickId = v => typeof v === 'string' && /^[A-Za-z0-9_.-]{1,256}$/.test(v) ? v : null;
const uuid = v => typeof v === 'string' && UUID.test(v);
const path = v => {
  const s=trim(v,200);
  return s && s.startsWith('/') && !s.startsWith('//') && !s.includes('?') && !s.includes('#') ? s : '/';
};
const reply = (status,body=null,headers={}) => new Response(body,{status,headers:{'Cache-Control':'no-store',...headers}});
async function readBounded(request) {
  if (!request.body) return '';
  const reader=request.body.getReader();
  const decoder=new TextDecoder();
  let count=0, result='';
  try {
    while(true) {
      const {value,done}=await reader.read();
      if(done) return result+decoder.decode();
      count+=value.byteLength;
      if(count>MAX_BYTES) { await reader.cancel(); return null; }
      result+=decoder.decode(value,{stream:true});
    }
  } finally { reader.releaseLock(); }
}
export async function handleMarketingEvent(request,env) {
  if(request.method!=='POST') return reply(405,'Method Not Allowed',{'Allow':'POST'});
  const url=new URL(request.url);
  const origin=request.headers.get('Origin');
  if(origin!==url.origin || request.headers.get('Sec-Fetch-Site')==='cross-site') return reply(403,'Forbidden');
  if(Number(request.headers.get('content-length')||0)>MAX_BYTES) return reply(413,'Too large');
  if(!/^application\/json(?:;|$)/i.test(request.headers.get('Content-Type')||'')) return reply(415,'Expected JSON');
  let raw;
  try { raw=await readBounded(request); } catch { return reply(400,'Invalid'); }
  if(raw===null) return reply(413,'Too large');
  let d;
  try { d=JSON.parse(raw); } catch { return reply(400,'Invalid JSON'); }
  if(!d || typeof d!=='object' || Array.isArray(d)) return reply(400,'Invalid event');
  if(!['site_visit','puppy_view','whatsapp_click'].includes(d.event_name)) return reply(400,'Unknown event');
  if(!uuid(d.session_id) || !uuid(d.event_id)) return reply(400,'Invalid identifiers');
  if(d.consent_analytics!==true || typeof d.consent_ads!=='boolean' || d.consent_version!==2)
    return reply(400,'Analytics consent required');
  const ref='VT-'+d.session_id.split('-')[0].toUpperCase();
  if(d.lead_reference!==ref) return reply(400,'Invalid reference');
  const seller=['Caio','Geni'].includes(d.seller)?d.seller:null;
  const puppy=trim(d.puppy_id,80);
  if(d.event_name==='whatsapp_click' && !seller) return reply(400,'Invalid seller');
  if(d.event_name==='puppy_view' && !puppy) return reply(400,'Invalid puppy');
  const domain=typeof d.referrer_domain==='string' && /^[a-z0-9.-]{1,253}$/i.test(d.referrer_domain) ? d.referrer_domain.toLowerCase() : null;
  const row={
    event_name:d.event_name,event_id:d.event_id,session_id:d.session_id,lead_reference:ref,
    site_hostname:url.hostname,landing_path:path(d.landing_path),page_path:path(d.page_path),
    seller:d.event_name==='site_visit'?null:seller,puppy_id:d.event_name==='site_visit'?null:puppy,
    referrer_domain:domain,consent_analytics:true,consent_ads:d.consent_ads,consent_version:2,
    ...Object.fromEntries(UTM.map(k=>[k,trim(d[k])])),
    ...Object.fromEntries(CLICK.map(k=>[k,d.consent_ads?clickId(d[k]):null]))
  };
  // Localhost / preview validates the exact payload but NEVER writes to production.
  if(url.protocol!=='https:' || !PRODUCTION.has(url.hostname)) return reply(204,null,{'X-Valle-Marketing-Mode':'test-no-write'});
  if(!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return reply(503,'Backend not configured');
  let response;
  try {
    response=await fetch(env.SUPABASE_URL.replace(/\/$/,'')+'/rest/v1/marketing_events?on_conflict=event_id',{
      method:'POST',headers:{
        apikey:env.SUPABASE_SERVICE_ROLE_KEY,
        Authorization:'Bearer '+env.SUPABASE_SERVICE_ROLE_KEY,
        'Content-Type':'application/json',
        Prefer:'resolution=ignore-duplicates,return=minimal'
      },body:JSON.stringify(row)
    });
  } catch { return reply(502,'Upstream unavailable'); }
  if(!response.ok) return reply(502,'Upstream rejected');
  return reply(204);
}
