// Valle Tanti Auguri — vitrine pública. Nenhuma credencial privada aqui.
(() => {
  if (window.ValleMarketing) return;
  const config = window.ValleMarketingConfig;
  if (!config) return;
  const production = location.protocol === 'https:' && config.productionHosts.includes(location.hostname);
  const adminMode = (() => {
    if (new URLSearchParams(location.search).get('valle_admin') === '1') return true;
    try {
      // The legacy storefront also contains an administrative module and sales cache.
      // Do not load marketing scripts in browsers with these private records.
      return Boolean(localStorage.getItem('vt_supabase_session')) ||
        Boolean(JSON.parse(localStorage.getItem('vt_vendas') || '[]')?.length);
    } catch { return true; }
  })();
  let suspended = adminMode;
  const CONSENT_KEY = 'valle_mkt_consent_v2';
  const SESSION_KEY = 'valle_mkt_session_v2';
  const CONSENT_VERSION = 2;
  const MAX_AGE = 180 * 86400000;
  const UTM = ['utm_source','utm_medium','utm_campaign','utm_content','utm_term','utm_id'];
  const CLICK = ['gclid','fbclid','gbraid','wbraid'];
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  const denied = () => ({analytics:false, ads:false});
  const read = (storage, key) => { try { return JSON.parse(window[storage].getItem(key) || 'null'); } catch { return null; } };
  const write = (storage, key, value) => { try { window[storage].setItem(key, JSON.stringify(value)); return true; } catch { return false; } };
  const remove = (storage, key) => { try { window[storage].removeItem(key); } catch {} };
  const clean = (v, max=120) => {
    if (typeof v !== 'string') return null;
    const s = v.trim().slice(0,max);
    return s && !/[@\r\n<>]/.test(s) && !/https?:\/\//i.test(s) ? s : null;
  };
  const clickId = v => typeof v === 'string' && /^[A-Za-z0-9_.-]{1,256}$/.test(v) ? v : null;
  const stored = read('localStorage', CONSENT_KEY);
  const valid = o => o?.version === CONSENT_VERSION && typeof o.analytics === 'boolean' && typeof o.ads === 'boolean' &&
    Number.isFinite(o.at) && Date.now() >= o.at && Date.now() - o.at < MAX_AGE;
  let consent = valid(stored) ? {analytics:stored.analytics, ads:stored.ads} : denied();
  let decided = valid(stored);
  let session = null, googleStarted = false, metaStarted = false;
  let ownPage = false, googlePage = false, metaPage = false;
  let analyticsReady = false, adsReady = false;
  const pageId = crypto.randomUUID();
  const recent = new Map();
  window.dataLayer = window.dataLayer || [];
  window.gtag = window.gtag || function(){ window.dataLayer.push(arguments); };
  const googleConsent = c => ({
    analytics_storage: c.analytics ? 'granted' : 'denied',
    ad_storage: c.ads ? 'granted' : 'denied',
    ad_user_data: c.ads ? 'granted' : 'denied',
    ad_personalization: c.ads ? 'granted' : 'denied'
  });
  window.gtag('consent','default',googleConsent(denied()));
  window.gtag('set','ads_data_redaction',true);
  // Do not keep identifiers collected by the old, pre-consent tracker.
  remove('sessionStorage','valle_mkt_session_v1');
  function clearCookies(analytics, ads) {
    try {
      for (const raw of document.cookie.split(';')) {
        const name = raw.split('=')[0].trim();
        if ((analytics && /^(_ga(?:_|$)|_gid$|_gat(?:_|$))/.test(name)) ||
            (ads && /^(_gcl(?:_|$)|_fbp$|_fbc$|_gac(?:_|$))/.test(name))) {
          for (const domain of ['',location.hostname, ...config.productionHosts.filter(h => !h.startsWith('www.'))]) {
            document.cookie = name + '=; Max-Age=0; path=/' + (domain ? '; domain=' + domain : '');
          }
        }
      }
    } catch {}
  }
  function clearAttribution() {
    session = null;
    remove('sessionStorage',SESSION_KEY);
  }
  if (!consent.analytics) clearAttribution();
  if (!consent.analytics || !consent.ads) clearCookies(!consent.analytics,!consent.ads);
  const referrer = (() => { try { return new URL(document.referrer).hostname.toLowerCase().slice(0,253); } catch { return null; } })();
  function attribution() {
    const p = new URLSearchParams(location.search);
    const googlePaidHint = ['gclid','gbraid','wbraid'].some(k=>p.has(k));
    const tagged = UTM.some(k=>p.has(k)) || googlePaidHint || (consent.ads && CLICK.some(k=>p.has(k)));
    const values = {};
    for (const k of UTM) values[k] = clean(p.get(k));
    if (consent.ads) for (const k of CLICK) values[k] = clickId(p.get(k));
    if (!values.utm_source) {
      if (googlePaidHint) {
        values.utm_source='google'; values.utm_medium ||= 'cpc';
      } else if (referrer && !config.productionHosts.includes(referrer) && referrer !== location.hostname) {
        if (/(^|\.)instagram\.com$/.test(referrer)) { values.utm_source='instagram'; values.utm_medium ||= 'referral'; }
        else if (/(^|\.)facebook\.com$/.test(referrer)) { values.utm_source='facebook'; values.utm_medium ||= 'referral'; }
        else if (/(^|\.)google\.(com(?:\.br)?|[a-z]{2})$/.test(referrer)) { values.utm_source='google'; values.utm_medium ||= 'organic'; }
        else { values.utm_source=clean(referrer); values.utm_medium ||= 'referral'; }
      } else if (!tagged && !values.utm_medium) {
        values.utm_source='direct'; values.utm_medium='none';
      }
    }
    return {tagged,values,referrer_domain:referrer};
  }
  function ensureSession() {
    if (suspended || !consent.analytics) return null;
    if (!session) {
      const old = read('sessionStorage',SESSION_KEY);
      session = old && UUID.test(old.id || '') && old.reference === 'VT-' + old.id.split('-')[0].toUpperCase() &&
        old.attribution && typeof old.attribution === 'object' ? old : null;
      const a = attribution();
      if (!session || a.tagged) {
        // Replace the whole attribution group on a tagged entry, never mix campaigns.
        const id = session?.id || crypto.randomUUID();
        session = {id, reference:'VT-' + id.split('-')[0].toUpperCase(), landing_path:location.pathname,
          referrer_domain:a.referrer_domain, attribution:a.values};
      }
    }
    if (!consent.ads) for (const k of CLICK) delete session.attribution[k];
    write('sessionStorage',SESSION_KEY,session);
    return session;
  }
  function safePageUrl() {
    const src=new URL(location.href);
    const dst=new URL(src.origin+src.pathname);
    for (const k of UTM) { const v=clean(src.searchParams.get(k)); if(v) dst.searchParams.set(k,v); }
    if(consent.ads) for (const k of CLICK) { const v=clickId(src.searchParams.get(k)); if(v) dst.searchParams.set(k,v); }
    for(const k of ['cat','page']) {
      const v=src.searchParams.get(k);
      if(v && /^[A-Za-z0-9_-]{1,60}$/.test(v)) dst.searchParams.set(k,v);
    }
    return dst.toString();
  }
  function protectTagUrl() {
    // On approved live deployments only: limit arbitrary query data visible to third-party scripts.
    // Keep permitted campaign and blog inputs; preserve Google's linker only with ad consent.
    if (!production || !(config.googleEnabled || config.metaEnabled)) return;
    try {
      const original=new URL(location.href), dest=new URL(safePageUrl());
      if(consent.ads) for(const k of ['_gl','gclsrc','dclid']) {
        const v=original.searchParams.get(k);
        if(v && /^[A-Za-z0-9_*.-]{1,1024}$/.test(v)) dest.searchParams.set(k,v);
      }
      dest.hash=original.hash;
      if(dest.href!==original.href) history.replaceState(history.state,'',dest.href);
    } catch {}
  }
  function googlePush(event, data={}) {
    if (suspended || (!consent.analytics && !consent.ads)) return;
    window.dataLayer.push({event, valle_analytics:consent.analytics, valle_ads:consent.ads,
      valle_site:location.hostname, valle_event_id:null, valle_seller:null, valle_puppy_id:null, valle_items:null,
      valle_page_location:safePageUrl(), ...data});
  }
  function startGoogle() {
    if (suspended || (!consent.analytics && !consent.ads)) return;
    if (production && config.googleEnabled && !googleStarted) {
      googleStarted = true;
      window.dataLayer.push({'gtm.start':Date.now(),event:'gtm.js'});
      const s = document.createElement('script');
      s.async=true; s.src='https://www.googletagmanager.com/gtm.js?id='+encodeURIComponent(config.googleContainer);
      document.head.append(s);
    }
    // These events are also observable in local tests, without loading GTM.
    if (consent.analytics && !analyticsReady) { analyticsReady=true; googlePush('valle_analytics_ready'); }
    if (consent.ads && !adsReady) { adsReady=true; googlePush('valle_ads_ready'); }
  }
  function startMeta() {
    if (suspended || !consent.ads || !production || !config.metaEnabled || metaStarted) return;
    if (window.fbq) return; // Another installation must not initialize/fire the pixel again.
    metaStarted=true;
    const f = function(){ f.callMethod ? f.callMethod.apply(f,arguments) : f.queue.push(arguments); };
    f.queue=[]; f.push=f; f.loaded=true; f.version='2.0';
    window.fbq=window._fbq=f;
    f('consent','grant');
    f('set','autoConfig',false,config.metaPixel);
    f('init',config.metaPixel);
    const s=document.createElement('script');
    s.async=true; s.src='https://connect.facebook.net/en_US/fbevents.js';
    document.head.append(s);
  }
  function ownEmit(name,id,seller,puppyId) {
    const s=ensureSession();
    if (!s) return;
    const payload={
      event_name:name,event_id:id,session_id:s.id,lead_reference:s.reference,
      landing_path:s.landing_path,page_path:location.pathname,
      referrer_domain:s.referrer_domain,seller,puppy_id:puppyId,
      consent_analytics:true,consent_ads:consent.ads,consent_version:CONSENT_VERSION,
      ...Object.fromEntries(UTM.map(k=>[k,clean(s.attribution[k])])),
      ...Object.fromEntries(CLICK.map(k=>[k,consent.ads ? clickId(s.attribution[k]) : null]))
    };
    try {
      fetch('/api/marketing-event',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify(payload),keepalive:true,credentials:'same-origin'}).catch(()=>{});
    } catch {}
  }
  function metaEmit(name,id,seller,puppyId) {
    if (!consent.ads || !metaStarted) return;
    const data={...(seller ? {seller} : {}),...(puppyId ? {content_ids:[puppyId],content_type:'product'} : {})};
    const standard={site_visit:'PageView',puppy_view:'ViewContent',whatsapp_click:'Contact'}[name];
    if (standard) window.fbq('trackSingle',config.metaPixel,standard,data,{eventID:id});
  }
  function page() {
    if (consent.analytics && !ownPage) { ownPage=true; ownEmit('site_visit',pageId,null,null); }
    if ((consent.analytics || consent.ads) && !googlePage) {
      googlePage=true; googlePush('valle_site_visit',{valle_event_id:pageId});
    }
    if (consent.ads && !metaPage) { metaPage=true; metaEmit('site_visit',pageId,null,null); }
  }
  function activate() {
    if (suspended) return;
    window.gtag('consent','update',googleConsent(consent));
    ensureSession();
    if (consent.analytics || consent.ads) protectTagUrl();
    startGoogle(); startMeta(); page();
  }
  function emit(name,seller,puppyId) {
    if (suspended || (!consent.analytics && !consent.ads)) return null;
    const key=[name,seller,puppyId].join('|');
    const now=Date.now();
    if (recent.has(key) && now-recent.get(key)<800) return null;
    recent.set(key,now);
    if (recent.size>100) for (const [k,t] of recent) if (now-t>800) recent.delete(k);
    const id=crypto.randomUUID();
    if (consent.analytics) ownEmit(name,id,seller,puppyId);
    googlePush('valle_'+name,{valle_event_id:id,valle_seller:seller,valle_puppy_id:puppyId,
      valle_items:name==='puppy_view' && puppyId ? [{item_id:puppyId,item_name:'Filhote Chihuahua'}] : null});
    metaEmit(name,id,seller,puppyId);
    return id;
  }
  function resolveWhatsApp(href) {
    try {
      const url=new URL(href,location.href);
      if (url.protocol!=='https:') return null;
      const phone=url.hostname==='wa.me' ? url.pathname.replace(/\D/g,'') :
        ['api.whatsapp.com','web.whatsapp.com'].includes(url.hostname) ? (url.searchParams.get('phone')||'').replace(/\D/g,'') : '';
      const seller=Object.hasOwn(config.sellers,phone) ? config.sellers[phone] : null;
      return seller ? {url,seller} : null; // Excludes blog share and unrelated WhatsApp numbers.
    } catch { return null; }
  }
  function trackWhatsApp({seller=null,puppyId=null,linkElement=null}={}) {
    const target=linkElement ? resolveWhatsApp(linkElement.href) : null;
    if (linkElement && !target) return null;
    const actual=target?.seller || (Object.values(config.sellers).includes(seller) ? seller : null);
    if (!actual) return null;
    const ref=ensureSession()?.reference || null;
    if (target) {
      // Only append our own reference with analytics consent; do not change recipient.
      const text=(target.url.searchParams.get('text')||'').replace(/(?:\n|^)Ref\. de atendimento: VT-[0-9A-F]{8}(?=\n|$)/g,'').trim();
      const newText=ref ? [text,'Ref. de atendimento: '+ref].filter(Boolean).join('\n') : text;
      if (newText) target.url.searchParams.set('text',newText);
      else target.url.searchParams.delete('text');
      linkElement.href=target.url.toString();
    }
    emit('whatsapp_click',actual,clean(puppyId,80));
    return ref;
  }
  document.addEventListener('click',e=>{
    const a=e.target.closest?.('a[href]');
    if (a && resolveWhatsApp(a.href)) trackWhatsApp({linkElement:a,puppyId:a.dataset.puppyId});
  },true);
  document.addEventListener('auxclick',e=>{
    const a=e.target.closest?.('a[href]');
    if (e.button===1 && a && resolveWhatsApp(a.href)) trackWhatsApp({linkElement:a,puppyId:a.dataset.puppyId});
  },true);
  function setConsent(next) {
    const prev=consent, hadDecision=decided;
    consent={analytics:next.analytics===true,ads:next.ads===true}; decided=true;
    const changed=prev.analytics!==consent.analytics || prev.ads!==consent.ads;
    const saved=write('localStorage',CONSENT_KEY,{version:CONSENT_VERSION,at:Date.now(),...consent});
    if (!consent.analytics) clearAttribution();
    if (!consent.ads && session) { for (const k of CLICK) delete session.attribution[k]; write('sessionStorage',SESSION_KEY,session); }
    if (!consent.ads && metaStarted) window.fbq('consent','revoke');
    if (!consent.analytics || !consent.ads) clearCookies(!consent.analytics,!consent.ads);
    window.gtag('consent','update',googleConsent(suspended ? denied() : consent));
    document.dispatchEvent(new CustomEvent('valle:consent',{detail:{...consent,decided,saved}}));
    // Reinitialize on changes after a prior accepted category to stop loaded tags and stale queues.
    if (changed && hadDecision && (prev.analytics || prev.ads) && saved) {
      location.reload(); return;
    }
    if (changed && hadDecision && (prev.analytics || prev.ads) && !saved) {
      // Storage unavailable: fail closed, do not re-enable tags in this document.
      consent=denied(); decided=false; clearAttribution(); clearCookies(true,true);
      window.gtag('consent','update',googleConsent(consent));
      if (metaStarted) window.fbq('consent','revoke');
      document.dispatchEvent(new CustomEvent('valle:consent',{detail:{...consent,decided,saved:false}}));
      return;
    }
    activate();
  }
  window.ValleMarketing={
    trackWhatsApp,
    trackPuppyView(puppyId) { const id=clean(puppyId,80); return id ? emit('puppy_view',config.defaultSeller,id) : null; },
    getReference:()=>ensureSession()?.reference || null,
    getConsent:()=>({...consent,decided}),
    prepareAdminMode() {
      const url = new URL(location.href);
      if (url.searchParams.get('valle_admin') === '1') return false;
      suspended=true;
      if (metaStarted) window.fbq('consent','revoke');
      window.gtag('consent','update',googleConsent(denied()));
      // Reload before credentials or sales data are entered, without marketing scripts.
      url.searchParams.set('valle_admin','1');
      location.assign(url.toString());
      return true;
    },
    setConsent
  };
  window.addEventListener('storage',e=>{
    if (e.key===CONSENT_KEY || e.key===null) {
      const next=read('localStorage',CONSENT_KEY);
      if (!valid(next) || next.analytics!==consent.analytics || next.ads!==consent.ads) {
        if (metaStarted) window.fbq('consent','revoke');
        consent=denied(); window.gtag('consent','update',googleConsent(consent));
        location.reload();
      }
    }
  });
  if (decided) activate();
})();
