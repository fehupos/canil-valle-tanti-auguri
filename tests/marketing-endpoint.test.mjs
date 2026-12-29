import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {handleMarketingEvent} from '../src/marketing-event.js';

const host='https://valletantiauguri.com.br';
const env={SUPABASE_URL:'https://example.invalid',SUPABASE_SERVICE_ROLE_KEY:'fake-test-key'};
function payload(extra={}) {
  const id=randomUUID();
  return {event_name:'whatsapp_click',event_id:randomUUID(),session_id:id,lead_reference:'VT-'+id.split('-')[0].toUpperCase(),
    consent_analytics:true,consent_ads:true,consent_version:2,seller:'Caio',puppy_id:'dog-123',gclid:'test-gclid',...extra};
}
function req(data,base=host,headers={}) {
  return new Request(base+'/api/marketing-event',{method:'POST',headers:{Origin:base,'Content-Type':'application/json',...headers},body:JSON.stringify(data)});
}
test('validates production and uses event_id for idempotent writes',async()=>{
  const save=globalThis.fetch;
  try {
    let rows=new Map(),calls=0;
    globalThis.fetch=async(url,options)=>{
      calls++;
      assert.match(url,/on_conflict=event_id$/);
      assert.match(options.headers.Prefer,/ignore-duplicates/);
      const row=JSON.parse(options.body);
      assert.equal(row.site_hostname,'valletantiauguri.com.br');
      assert.equal(row.seller,'Caio');
      assert.equal(row.puppy_id,'dog-123');
      if(!rows.has(row.event_id)) rows.set(row.event_id,row);
      return new Response(null,{status:201});
    };
    const data=payload();
    assert.equal((await handleMarketingEvent(req(data),env)).status,204);
    assert.equal((await handleMarketingEvent(req(data),env)).status,204);
    assert.equal(calls,2); assert.equal(rows.size,1);
    assert.equal([...rows.values()][0].gclid,'test-gclid');
  } finally {globalThis.fetch=save;}
});
test('local and preview never write to database',async()=>{
  const save=globalThis.fetch;
  globalThis.fetch=async()=>{throw new Error('not permitted');};
  try{
    for(const base of ['http://localhost:8787','https://preview.example.invalid']){
      const r=await handleMarketingEvent(req(payload(),base),env);
      assert.equal(r.status,204);assert.equal(r.headers.get('X-Valle-Marketing-Mode'),'test-no-write');
    }
  }finally{globalThis.fetch=save;}
});
test('rejects missing consent, legacy requests, false origin, invalid identifiers and oversized data',async()=>{
  for(const data of [payload({consent_analytics:false}),payload({consent_version:undefined}),payload({event_id:undefined}),payload({seller:null}),payload({event_name:'purchase'}),payload({lead_reference:'bad'})])
    assert.equal((await handleMarketingEvent(req(data),env)).status,400);
  assert.equal((await handleMarketingEvent(req(payload(),host,{Origin:'https://other.invalid'}),env)).status,403);
  assert.equal((await handleMarketingEvent(req(payload({utm_source:'x'.repeat(9000)})),env)).status,413);
  assert.equal((await handleMarketingEvent(new Request(host+'/api/marketing-event'),env)).status,405);
  assert.equal((await handleMarketingEvent(req(payload(),host,{'Content-Type':'text/plain'}),env)).status,415);
});
test('analytics only excludes ad click identifiers even if submitted by client',async()=>{
  const save=globalThis.fetch;
  try{
    globalThis.fetch=async(url,options)=>{
      const row=JSON.parse(options.body);
      assert.equal(row.gclid,null);assert.equal(row.fbclid,null);assert.equal(row.consent_ads,false);
      assert.equal(row.utm_source,'instagram');assert.equal(row.referrer_domain,'instagram.com');
      return new Response(null,{status:201});
    };
    assert.equal((await handleMarketingEvent(req(payload({consent_ads:false,fbclid:'abc',utm_source:'instagram',referrer_domain:'instagram.com'})),env)).status,204);
  }finally{globalThis.fetch=save;}
});
test('new detail event valid; invalid input and upstream errors fail cleanly',async()=>{
  assert.equal((await handleMarketingEvent(req(payload({event_name:'puppy_view',puppy_id:null})),env)).status,400);
  assert.equal((await handleMarketingEvent(req(payload({event_name:'puppy_view'})),{})).status,503);
  const save=globalThis.fetch;
  try{
    globalThis.fetch=async()=>new Response('fake failure',{status:400});
    assert.equal((await handleMarketingEvent(req(payload({event_name:'puppy_view'})),env)).status,502);
  }finally{globalThis.fetch=save;}
});
