const CAIO_WHATSAPP = 'https://wa.me/5511913153403';
const CAIO_SHARE_IMAGE = 'https://valletantiauguri.com.br/og/caio-whatsapp.png';
const ROUTE = '/w/caio';
const LIVE_HOSTS = new Set(['valletantiauguri.com.br', 'www.valletantiauguri.com.br']);
const PREVIEW_AGENTS = /facebookexternalhit|facebot|meta-externalagent|meta-externalfetcher|^whatsapp\/|bot\b|crawler|spider|preview/i;

function isLinkPreview(request) {
  const purpose = [request.headers.get('Sec-Purpose'), request.headers.get('Purpose')].join(' ');
  return /prefetch|prerender|preview/i.test(purpose) ||
    (request.headers.get('Sec-Fetch-User') !== '?1' && PREVIEW_AGENTS.test(request.headers.get('User-Agent') || ''));
}

function redirectScript(measurementEnabled) {
  return `
    (() => {
      const destination = ${JSON.stringify(CAIO_WHATSAPP)};
      function recordClick() {
        if (!${measurementEnabled}) return;
        if (localStorage.getItem('vt_supabase_session') ||
            JSON.parse(localStorage.getItem('vt_vendas') || '[]')?.length) return;
        const consent = JSON.parse(localStorage.getItem('valle_mkt_consent_v2') || 'null');
        const age = Date.now() - consent?.at;
        if (consent?.version !== 2 || consent.analytics !== true || typeof consent.ads !== 'boolean' ||
            !Number.isFinite(consent.at) || age < 0 || age >= 180 * 86400000) return;
        const session = crypto.randomUUID();
        const body = new Blob([JSON.stringify({
          event_name: 'whatsapp_click',
          event_id: crypto.randomUUID(),
          session_id: session,
          lead_reference: 'VT-' + session.split('-')[0].toUpperCase(),
          landing_path: ${JSON.stringify(ROUTE)},
          page_path: ${JSON.stringify(ROUTE)},
          seller: 'Caio',
          utm_source: 'instagram',
          utm_medium: 'direct',
          utm_content: 'caio',
          consent_version: 2,
          consent_analytics: true,
          consent_ads: consent.ads,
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
        try { recordClick(); } catch { /* Abre o WhatsApp mesmo se a medição falhar. */ }
        location.replace(destination);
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
  const linkPreview = isLinkPreview(request);
  const canMeasure = url.protocol === 'https:' && LIVE_HOSTS.has(url.hostname) &&
    !url.searchParams.has('teste') && url.searchParams.get('valle_admin') !== '1';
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
${linkPreview ? '' : '<noscript><meta http-equiv="refresh" content="0;url=' + CAIO_WHATSAPP + '"></noscript>'}
</head><body>
${linkPreview ? '' : `<main>
  <p class="waiting" role="status">Aguarde, estamos abrindo o WhatsApp…</p>
  <a class="manual" href="${CAIO_WHATSAPP}">Continuar pelo WhatsApp</a>
</main>`}
${linkPreview ? '' : '<script nonce="' + nonce + '">' + redirectScript(canMeasure) + '</script>'}
</body></html>`, {headers});
}
