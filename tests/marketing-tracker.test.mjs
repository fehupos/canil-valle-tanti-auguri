import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {webcrypto} from 'node:crypto';
import vm from 'node:vm';
const tracker=readFileSync(new URL('../marketing-tracker.js',import.meta.url),'utf8');
const cfg=readFileSync(new URL('../marketing-config.js',import.meta.url),'utf8');
class Storage {
  constructor(obj={}){this.data=new Map(Object.entries(obj));}
  getItem(k){return this.data.get(k)??null;}
  setItem(k,v){this.data.set(k,String(v));}
  removeItem(k){this.data.delete(k);}
}
function setup({url='https://valletantiauguri.com.br/?utm_source=instagram&utm_medium=paid_social&utm_campaign=teste&fbclid=f-test&gclid=g-test',local=new Storage(),session=new Storage(),enable=true,referrer=''}={}){
  const sent=[],scripts=[],handlers={},customEvents=[];
  let reloads=0,assigned=null;
  const location=new URL(url);
  location.reload=()=>reloads++;
  location.assign=v=>{assigned=v;};
  const document={
    referrer,cookie:'',head:{append(s){scripts.push(s.src);}},
    createElement(){return {};},
    addEventListener(n,f){(handlers[n]??=[]).push(f);},
    dispatchEvent(e){customEvents.push(e);}
  };
  const sandbox={localStorage:local,sessionStorage:session,location,document,crypto:webcrypto,URL,URLSearchParams,
    CustomEvent:class{constructor(type,opts){this.type=type;this.detail=opts.detail;}},
    fetch:(url,options)=>{sent.push(JSON.parse(options.body));return Promise.resolve({ok:true,status:204});},
    addEventListener(){},console};
  sandbox.window=sandbox;
  vm.createContext(sandbox);
  vm.runInContext(enable?cfg.replaceAll('Enabled: false','Enabled: true'):cfg,sandbox);
  vm.runInContext(tracker,sandbox);
  function click(href,puppyId){
    const a={href,dataset:{puppyId},closest(){return a;}};
    for(const f of handlers.click??[])f({target:a});
    return a;
  }
  return {sandbox,sent,scripts,local,session,click,get reloads(){return reloads;},get assigned(){return assigned;}};
}
test('no tracking before consent or after rejection, and no share reference',()=>{
  const a=setup();assert.equal(a.sent.length,0);assert.equal(a.scripts.length,0);assert.equal(a.session.getItem('valle_mkt_session_v2'),null);
  a.sandbox.ValleMarketing.setConsent({analytics:false,ads:false});
  const link=a.click('https://wa.me/5511913153403?text=Oi','dog-1');
  assert.equal(a.sent.length,0);assert.equal(a.scripts.length,0);assert.ok(!link.href.includes('VT-'));
});
test('analytics only: one own visit, view, contact; no pixel or click IDs, no duplicates/share',()=>{
  const a=setup();
  const api=a.sandbox.ValleMarketing;api.setConsent({analytics:true,ads:false});
  assert.equal(a.sent.length,1);assert.equal(a.scripts.length,1);assert.match(a.scripts[0],/googletagmanager/);
  assert.equal(a.sent[0].gclid,null);assert.equal(a.sent[0].fbclid,null);
  api.trackPuppyView('dog-1');api.trackPuppyView('dog-1');
  const link=a.click('https://wa.me/5511913153403?text=Oi','dog-1');
  a.click(link.href,'dog-1');a.click('https://wa.me/?text=article');
  assert.equal(a.sent.length,3);
  assert.equal(a.sent[2].seller,'Caio');assert.equal(a.sent[2].puppy_id,'dog-1');assert.ok(link.href.includes('VT-'));
  assert.equal(a.sandbox.dataLayer.filter(x=>x.event==='valle_whatsapp_click').length,1);
  assert.equal(new Set(a.sent.map(x=>x.event_id)).size,3);
});
test('ads only: no internal session/row, standard Meta events + Google dataLayer',()=>{
  const a=setup();a.sandbox.ValleMarketing.setConsent({analytics:false,ads:true});
  a.sandbox.ValleMarketing.trackPuppyView('dog-1');
  a.click('https://wa.me/5511913153403','dog-1');
  assert.equal(a.sent.length,0);assert.equal(a.session.getItem('valle_mkt_session_v2'),null);
  assert.equal(a.scripts.length,2);
  const events=Array.from(a.sandbox.fbq.queue).map(x=>Array.from(x)).filter(x=>x[0]==='trackSingle');
  assert.deepEqual(events.map(x=>x[2]),['PageView','ViewContent','Contact']);
});
test('both permissions: common event IDs, attribution reset and persistent session',()=>{
  const a=setup();a.sandbox.ValleMarketing.setConsent({analytics:true,ads:true});
  a.click('https://wa.me/5511913153403','dog-1');
  const events=Array.from(a.sandbox.fbq.queue).map(x=>Array.from(x)).filter(x=>x[0]==='trackSingle');
  assert.equal(events.at(-1)[4].eventID,a.sent.at(-1).event_id);
  assert.equal(a.sent[0].gclid,'g-test');
  const b=setup({url:'https://valletantiauguri.com.br/blog',local:a.local,session:a.session,referrer:'https://valletantiauguri.com.br/'});
  assert.equal(b.sent[0].session_id,a.sent[0].session_id);assert.equal(b.sent[0].utm_campaign,'teste');
  const c=setup({url:'https://valletantiauguri.com.br/?utm_source=google&utm_medium=cpc&utm_campaign=novo',local:a.local,session:a.session});
  assert.equal(c.sent[0].utm_campaign,'novo');assert.equal(c.sent[0].gclid,null);assert.equal(c.sent[0].fbclid,null);
});
test('revocation clears session and suppresses later events, local/preview never load tags',()=>{
  const a=setup();a.sandbox.ValleMarketing.setConsent({analytics:true,ads:true});
  a.sandbox.ValleMarketing.setConsent({analytics:false,ads:false});
  const n=a.sent.length;a.click('https://wa.me/5511913153403','dog-1');
  assert.equal(a.sent.length,n);assert.equal(a.reloads,1);assert.equal(a.session.getItem('valle_mkt_session_v2'),null);
  for(const url of ['http://localhost:8787/','https://preview.example.invalid/']){
    const b=setup({url});b.sandbox.ValleMarketing.setConsent({analytics:true,ads:true});
    assert.equal(b.scripts.length,0);assert.equal(b.sent.length,1);
  }
});
test('legacy admin access and private cache suppress tags and events',()=>{
  const a=setup();a.sandbox.ValleMarketing.setConsent({analytics:true,ads:true});
  assert.equal(a.sandbox.ValleMarketing.prepareAdminMode(),true);assert.match(a.assigned,/valle_admin=1/);
  const b=setup({url:a.assigned,local:a.local,session:a.session});
  assert.equal(b.scripts.length,0);assert.equal(b.sent.length,0);assert.equal(b.sandbox.ValleMarketing.prepareAdminMode(),false);
  const local=new Storage({'vt_vendas':'[{"private":true}]','valle_mkt_consent_v2':JSON.stringify({version:2,at:Date.now(),analytics:true,ads:true})});
  const c=setup({local});assert.equal(c.scripts.length,0);assert.equal(c.sent.length,0);
});
test('configuration remains off by default; no external scripts loaded',()=>{
  const a=setup({enable:false});a.sandbox.ValleMarketing.setConsent({analytics:true,ads:true});
  assert.equal(a.scripts.length,0);
});
