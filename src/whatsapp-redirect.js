const CAIO_WHATSAPP = 'https://wa.me/5511913153403';
const CAIO_MESSAGE = 'Olá! Vim do Instagram';
const TEST_REFERENCE = 'VT-00000000';
const CAIO_SHARE_IMAGE = 'https://valletantiauguri.com.br/og/caio-whatsapp.png';
const ROUTE = '/w/caio';
const ATTRIBUTION = { utm_source:'instagram', utm_medium:'direct', utm_content:'caio' };
const LIVE_HOSTS = new Set(['valletantiauguri.com.br', 'www.valletantiauguri.com.br']);
const PREVIEW_AGENTS = /facebookexternalhit|facebot|meta-externalagent|meta-externalfetcher|^whatsapp\/|bot\b|crawler|spider|preview/i;

function isLinkPreview(request) {
  const purpose = [request.headers.get('Sec-Purpose'), request.headers.get('Purpose')].join(' ');
  return /prefetch|prerender|preview/i.test(purpose) ||
    (request.headers.get('Sec-Fetch-User') !== '?1' && PREVIEW_AGENTS.test(request.headers.get('User-Agent') || ''));
}

function whatsappDestination(reference = null) {
  const url = new URL(CAIO_WHATSAPP);
  const message = reference ? CAIO_MESSAGE + '\nRef. de atendimento: ' + reference : CAIO_MESSAGE;
  url.searchParams.set('text', message);
  return url.toString();
}

function redirectScript(measurementEnabled, initialDestination) {
  return `
    (() => {
      const attribution = ${JSON.stringify(ATTRIBUTION)};
      const sessionKey = 'valle_mkt_session_v2';
      const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
      const leadReference = id => 'VT-' + id.split('-')[0].toUpperCase();
      function trackingSession() {
        if (!${measurementEnabled}) return;
        if (localStorage.getItem('vt_supabase_session') ||
            JSON.parse(localStorage.getItem('vt_vendas') || '[]')?.length) return;
        const consent = JSON.parse(localStorage.getItem('valle_mkt_consent_v2') || 'null');
        const age = Date.now() - consent?.at;
        if (consent?.version !== 2 || consent.analytics !== true || typeof consent.ads !== 'boolean' ||
            !Number.isFinite(consent.at) || age < 0 || age >= 180 * 86400000) return;
        let previous;
        try {
          previous = JSON.parse(sessionStorage.getItem(sessionKey) || 'null');
        } catch { /* O armazenamento da sessão pode estar indisponível. */ }
        if (uuid.test(previous?.id || '') && previous.reference === leadReference(previous.id) &&
            previous.attribution && typeof previous.attribution === 'object') {
          return { id:previous.id, reference:previous.reference, consent };
        }
        const id = crypto.randomUUID();
        const reference = leadReference(id);
        try {
          sessionStorage.setItem(sessionKey, JSON.stringify({
            id, reference, landing_path:${JSON.stringify(ROUTE)}, referrer_domain:null, attribution,
          }));
        } catch { /* A referência continua disponível para esta abertura. */ }
        return { id, reference, consent };
      }
      function recordClick(session) {
        const body = new Blob([JSON.stringify({
          event_name: 'whatsapp_click',
          event_id: crypto.randomUUID(),
          session_id: session.id,
          lead_reference: session.reference,
          landing_path: ${JSON.stringify(ROUTE)},
          page_path: ${JSON.stringify(ROUTE)},
          seller: 'Caio',
          ...attribution,
          consent_version: 2,
          consent_analytics: true,
          consent_ads: session.consent.ads,
        })], {type:'application/json'});
        const endpoint = '/api/marketing-event';
        if (!navigator.sendBeacon?.(endpoint, body)) {
          fetch(endpoint, {method:'POST', body, keepalive:true, credentials:'same-origin'}).catch(() => {});
        }
      }
      function continueWhenVisible() {
        if (document.prerendering || document.visibilityState === 'hidden') return;
        document.removeEventListener('visibilitychange', continueWhenVisible);
        document.removeEventListener('prerenderingchange', continueWhenVisible);
        const destination = new URL(${JSON.stringify(initialDestination)});
        try {
          const session = trackingSession();
          if (session) {
            destination.searchParams.set('text', destination.searchParams.get('text') +
              '\\nRef. de atendimento: ' + session.reference);
            recordClick(session);
          }
        } catch { /* Abre o WhatsApp mesmo se a medição falhar. */ }
        const manualLink = document.querySelector('.manual');
        if (manualLink) manualLink.href = destination.href;
        location.replace(destination.href);
      }
      document.addEventListener('visibilitychange', continueWhenVisible);
      document.addEventListener('prerenderingchange', continueWhenVisible);
      continueWhenVisible();
    })();
  `;
}

export function handleCaioWhatsappRedirect(request) {
  const headers = new Headers({
    'Cache-Control': 'no-store',
    'Referrer-Policy': 'no-referrer',
    'X-Robots-Tag': 'noindex, nofollow',
  });
  if (!['GET','HEAD'].includes(request.method)) {
    headers.set('Allow', 'GET, HEAD');
    return new Response(null, {status:405, headers});
  }
  const url = new URL(request.url);
  if (url.pathname !== ROUTE || url.searchParams.has('v')) {
    url.searchParams.delete('v');
    headers.set('Location', ROUTE + url.search);
    return new Response(null, {status:308, headers});
  }
  const linkPreview = isLinkPreview(request);
  const isTest = url.searchParams.has('teste');
  const canMeasure = url.protocol === 'https:' && LIVE_HOSTS.has(url.hostname) &&
    !isTest && url.searchParams.get('valle_admin') !== '1';
  const destination = whatsappDestination(isTest ? TEST_REFERENCE : null);
  const nonce = crypto.randomUUID();
  headers.set('Content-Type', 'text/html; charset=utf-8');
  headers.set('Content-Security-Policy', "default-src 'none'; script-src 'nonce-" + nonce +
    "'; style-src 'nonce-" + nonce + "'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'");
  if (request.method === 'HEAD') return new Response(null, {headers});

  return new Response(`<!doctype html>
<html lang="pt-BR"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Atendimento com Caio | Valle Tanti Auguri</title>
<meta property="og:title" content="Atendimento com Caio | Valle Tanti Auguri">
<meta property="og:description" content="Continue seu atendimento pelo WhatsApp.">
<meta property="og:image" content="${CAIO_SHARE_IMAGE}">
<meta property="og:image:type" content="image/png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="Atendimento com Caio, com as marcas WhatsApp e Canil Valle Tanti Auguri">
<style nonce="${nonce}">
  body { margin:0; min-height:100svh; display:grid; place-items:center; background:#fff; color:#243a42; font:1rem/1.5 system-ui,sans-serif; }
  main { position:relative; display:grid; justify-items:center; text-align:center; padding:1.25rem; }
  .waiting,.manual { grid-area:1 / 1; margin:0; visibility:hidden; }
  .waiting { animation:show 0s 220ms forwards, hide 0s 2400ms forwards; }
  .manual { animation:show 0s 2400ms forwards; color:#146149; }
  @keyframes show { to { visibility:visible; } }
  @keyframes hide { to { visibility:hidden; } }
</style>
${linkPreview ? '' : '<noscript><meta http-equiv="refresh" content="0;url=' + destination + '"></noscript>'}
</head><body>
${linkPreview ? '' : `<main>
  <p class="waiting" role="status">Aguarde, estamos abrindo o WhatsApp…</p>
  <a class="manual" href="${destination}">Continuar pelo WhatsApp</a>
</main>`}
${linkPreview ? '' : '<script nonce="' + nonce + '">' + redirectScript(canMeasure, destination) + '</script>'}
</body></html>`, {headers});
}
