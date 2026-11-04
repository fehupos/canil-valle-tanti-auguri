// Inclua com <script defer src="/marketing-tracker.js"></script> no SITE PÚBLICO.
// Sem CPF, telefone, nome, email ou dados de saúde. UTMs guardadas somente na sessão.
(() => {
  const STORAGE_KEY = 'valle_mkt_session_v1';
  const TRACK_ENDPOINT = '/api/marketing-event';
  const short = (v, max=120) => String(v || '').slice(0, max);
  const params = new URLSearchParams(location.search);
  let session;
  try { session = JSON.parse(sessionStorage.getItem(STORAGE_KEY) || 'null'); } catch { session = null; }
  if (!session || !session.id || !session.reference) {
    const id = crypto.randomUUID();
    session = { id, reference: 'VT-' + id.split('-')[0].toUpperCase(), landing_path: location.pathname, utm: {} };
  }
  // Último clique etiquetado da sessão; não apagar origem ao navegar sem UTMs.
  for (const key of ['utm_source','utm_medium','utm_campaign','utm_content','utm_term']) {
    if (params.has(key)) session.utm[key] = short(params.get(key));
  }
  // Se o Instagram trouxer uma visita sem UTMs, utilizar a origem de referência
  // sem pressupor que seja tráfego pago. UTMs explícitas têm prioridade.
  if (!session.utm.utm_source && document.referrer) {
    try {
      const host = new URL(document.referrer).hostname.toLowerCase();
      if (/(^|\.)(instagram\.com|l\.instagram\.com)$/.test(host)) {
        session.utm.utm_source = 'instagram';
        session.utm.utm_medium = 'referral';
      } else if (/(^|\.)(facebook\.com|l\.facebook\.com|m\.facebook\.com)$/.test(host)) {
        session.utm.utm_source = 'facebook';
        session.utm.utm_medium = 'referral';
      }
    } catch {}
  }
  try { sessionStorage.setItem(STORAGE_KEY, JSON.stringify(session)); } catch {}
  function emit(event_name, extra = {}) {
    const payload = {
      event_name, session_id: session.id, lead_reference: session.reference,
      landing_path: session.landing_path, page_path: location.pathname,
      ...session.utm, ...extra,
    };
    try {
      fetch(TRACK_ENDPOINT, { method: 'POST', headers: {'Content-Type':'text/plain;charset=UTF-8'},
        body: JSON.stringify(payload), keepalive: true, credentials:'same-origin' }).catch(()=>{});
    } catch {}
  }
  // Detecta links declarativos WhatsApp. Para botões onclick, chame trackWhatsApp explicitamente.
  function isWhatsApp(url) {
    return /(^|\.)wa\.me$|(^|\.)api\.whatsapp\.com$|(^|\.)web\.whatsapp\.com$/i.test(url.hostname);
  }
  function trackWhatsApp({ seller = null, puppyId = null, linkElement = null } = {}) {
    const cleanSeller = seller === 'Geni' || seller === 'Caio' ? seller : null;
    emit('whatsapp_click', {seller: cleanSeller, puppy_id: puppyId ? short(puppyId,80) : null});
    if (typeof window.gtag === 'function') window.gtag('event', 'whatsapp_click', {seller: cleanSeller || 'indefinido'});
    // Acrescenta a referência à mensagem predefinida sem mudar o telefone.
    if (linkElement?.href) {
      try {
        const url = new URL(linkElement.href, location.href);
        if (isWhatsApp(url)) {
          const text = url.searchParams.get('text') || '';
          const suffix = `Ref. de atendimento: ${session.reference}`;
          if (!text.includes(session.reference)) url.searchParams.set('text', (text ? text + '\n' : '') + suffix);
          linkElement.href = url.toString();
        }
      } catch {}
    }
    return session.reference;
  }
  document.addEventListener('click', (event) => {
    const a = event.target.closest?.('a[href]');
    if (!a) return;
    try {
      const url = new URL(a.href, location.href);
      if (!isWhatsApp(url)) return;
      const phone = url.hostname.toLowerCase() === 'wa.me' ? url.pathname.replace(/\D/g, '') : (url.searchParams.get('phone') || '').replace(/\D/g, '');
      const seller = phone === '5511913153403' ? 'Caio' : (a.dataset.seller || null);
      trackWhatsApp({ seller, puppyId: a.dataset.puppyId || null, linkElement: a });
    } catch {}
  }, true);
  window.ValleMarketing = {trackWhatsApp, getReference: () => session.reference};
  emit('site_visit');
})();
