// Cloudflare Pages Function. No Cloudflare Pages do SITE PÚBLICO, em functions/api/marketing-event.js
// Configure secrets SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY no projeto Pages do site público.
const MAX_LENGTH = 4096;
const trim = (value, max = 120) => typeof value === 'string' ? value.trim().slice(0, max) : null;
export async function handleMarketingEvent(request, env) {
  if (request.method !== 'POST') return new Response('Method Not Allowed', { status: 405 });
  const sameOrigin = new URL(request.url).origin;
  const origin = request.headers.get('Origin');
  if (origin && origin !== sameOrigin) return new Response('Forbidden', { status: 403 });
  if (Number(request.headers.get('content-length') || 0) > MAX_LENGTH) return new Response('Too large', { status: 413 });
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return new Response('Backend not configured', { status: 503 });
  let raw;
  try { raw = await request.text(); } catch { return new Response('Invalid', { status: 400 }); }
  if (raw.length > MAX_LENGTH) return new Response('Too large', { status: 413 });
  let data;
  try { data = JSON.parse(raw); } catch { return new Response('Invalid JSON', { status: 400 }); }
  if (!['site_visit', 'whatsapp_click'].includes(data.event_name)) return new Response('Unknown event', { status: 400 });
  if (typeof data.session_id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(data.session_id)) return new Response('Invalid session', { status: 400 });
  const path = v => { const s = trim(v, 200); return s && s.startsWith('/') && !s.startsWith('//') && !s.includes('?') && !s.includes('#') ? s : '/'; };
  const row = {
    event_name: data.event_name,
    session_id: data.session_id,
    lead_reference: trim(data.lead_reference, 24),
    utm_source: trim(data.utm_source),
    utm_medium: trim(data.utm_medium),
    utm_campaign: trim(data.utm_campaign),
    utm_content: trim(data.utm_content),
    utm_term: trim(data.utm_term),
    landing_path: path(data.landing_path),
    page_path: path(data.page_path),
    seller: ['Geni', 'Caio'].includes(data.seller) ? data.seller : null,
    puppy_id: trim(data.puppy_id, 80),
  };
  const endpoint = `${env.SUPABASE_URL.replace(/\/$/, '')}/rest/v1/marketing_events`;
  let response;
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        apikey: env.SUPABASE_SERVICE_ROLE_KEY,
        Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
        'Content-Type': 'application/json',
        Prefer: 'return=minimal'
      },
      body: JSON.stringify(row),
    });
  } catch { return new Response('Upstream unavailable', { status: 502 }); }
  if (!response.ok) return new Response('Upstream rejected', { status: 502 });
  return new Response(null, { status: 204 });
}
