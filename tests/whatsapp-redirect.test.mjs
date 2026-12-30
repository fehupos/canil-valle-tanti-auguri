import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import vm from 'node:vm';
import worker from '../src/worker.js';
import { handleMarketingEvent } from '../src/marketing-event.js';

const site = 'https://valletantiauguri.com.br';
const destination = 'https://wa.me/5511913153403';
const greeting = 'Olá! Vim do Instagram';
const consent = { version:2, analytics:true, ads:false, at:Date.now() };
const getPage = (suffix = '', headers = {}, host = site) =>
  worker.fetch(new Request(host + '/w/caio' + suffix, {headers}), {});

async function emulate(response, storage = {}, options = {}) {
  const match = (await response.text()).match(/<script nonce="([^"]+)">([\s\S]+)<\/script>/);
  assert.ok(match);
  assert.ok(response.headers.get('Content-Security-Policy').includes("'nonce-" + match[1] + "'"));
  const requests = [];
  const redirects = [];
  const callbacks = {};
  const manualLink = {};
  const session = {...options.session};
  const document = {
    visibilityState: options.hidden ? 'hidden' : 'visible',
    querySelector: selector => selector === '.manual' ? manualLink : null,
    addEventListener: (name, callback) => { callbacks[name] = callback; },
    removeEventListener: name => { delete callbacks[name]; },
  };
  vm.runInNewContext(match[2], {
    document, Blob, URL, crypto:{ randomUUID },
    localStorage:{getItem:key => storage[key] === undefined ? null : JSON.stringify(storage[key])},
    sessionStorage:{
      getItem: key => session[key] === undefined ? null : JSON.stringify(session[key]),
      setItem: (key, value) => { session[key] = JSON.parse(value); },
    },
    navigator:{sendBeacon:(url, body) => {
      if (options.rejectBeacon) return false;
      requests.push({url, body});
      return true;
    }},
    fetch:async (url, init) => { requests.push({url,body:init.body,keepalive:init.keepalive}); },
    location:{replace:url => { redirects.push(url); }},
  });
  if (options.hidden) {
    assert.deepEqual(redirects, []);
    assert.deepEqual(requests, []);
    document.visibilityState = 'visible';
    callbacks.visibilitychange();
  }
  assert.equal(redirects.length, 1);
  const url = new URL(redirects[0]);
  assert.equal(url.origin + url.pathname, destination);
  assert.equal(manualLink.href, url.href);
  return { requests, message:url.searchParams.get('text'), session:session.valle_mkt_session_v2 };
}

test('redirects and records a valid click on production when analytics consent exists', async () => {
  const page = await getPage('?url=https://example.invalid');
  assert.equal(page.headers.get('Cache-Control'), 'no-store');
  const {requests:[beacon], message, session} = await emulate(page, {valle_mkt_consent_v2:consent}, {hidden:true});
  assert.equal(beacon.url, '/api/marketing-event');
  const payload = JSON.parse(await beacon.body.text());
  assert.equal(payload.seller, 'Caio');
  assert.equal(payload.event_name, 'whatsapp_click');
  assert.equal(payload.utm_source, 'instagram');
  assert.equal(payload.utm_medium, 'direct');
  assert.equal(payload.utm_campaign, undefined);
  assert.match(payload.lead_reference, /^VT-[0-9A-F]{8}$/);
  assert.equal(message, greeting + '\nRef. de atendimento: ' + payload.lead_reference);
  assert.equal(session.reference, payload.lead_reference);
  const request = new Request('https://preview.example.invalid' + beacon.url, {
    method:'POST', headers:{Origin:'https://preview.example.invalid'}, body:beacon.body,
  });
  const validated = await handleMarketingEvent(request, {});
  assert.equal(validated.status, 204);
  assert.equal(validated.headers.get('X-Valle-Marketing-Mode'), 'test-no-write');
});

test('uses a keepalive POST if the beacon is unavailable', async () => {
  const {requests:records} = await emulate(await getPage(), {valle_mkt_consent_v2:consent}, {rejectBeacon:true});
  assert.equal(records.length, 1);
  assert.equal(records[0].keepalive, true);
});

test('test and preview hosts redirect without recording, even with consent', async () => {
  const demo = await emulate(await getPage('?teste=1'), {valle_mkt_consent_v2:consent});
  assert.deepEqual(demo.requests, []);
  assert.equal(demo.message, greeting + '\nRef. de atendimento: VT-00000000');
  assert.equal(demo.session, undefined);
  const preview = await emulate(await getPage('',{},'https://preview.example.invalid'), {valle_mkt_consent_v2:consent});
  assert.deepEqual(preview.requests, []);
  assert.equal(preview.message, greeting);
});

test('keeps an existing website reference without overwriting its prior campaign', async () => {
  const previous = {id:'abcdef12-1111-4111-8111-111111111111',reference:'VT-ABCDEF12',
    attribution:{utm_source:'google',utm_campaign:'previous'}};
  const result = await emulate(await getPage(), {valle_mkt_consent_v2:consent}, {
    session:{valle_mkt_session_v2:previous},
  });
  assert.deepEqual(result.session, previous);
  const payload = JSON.parse(await result.requests[0].body.text());
  assert.equal(payload.lead_reference, previous.reference);
  assert.equal(payload.utm_source, 'instagram');
  assert.equal(result.message, greeting + '\nRef. de atendimento: VT-ABCDEF12');
});

test('legacy links redirect to the official path without losing test mode', async () => {
  for (const [suffix, location] of [
    ['?v=2', '/w/caio'], ['?teste=1&v=2', '/w/caio?teste=1'], ['/?v=2', '/w/caio'],
  ]) {
    const response = await getPage(suffix);
    assert.equal(response.status, 308);
    assert.equal(response.headers.get('Location'), location);
    assert.equal(await response.text(), '');
  }
  assert.equal((await getPage()).status, 200);
});

test('no measurement with unknown, declined, expired or admin consent', async () => {
  for (const storage of [
    {},
    {valle_mkt_consent_v2:{...consent,analytics:false}},
    {valle_mkt_consent_v2:{...consent,at:Date.now()-181*86400000}},
    {valle_mkt_consent_v2:consent,vt_supabase_session:'session'},
  ]) {
    const result = await emulate(await getPage(), storage);
    assert.deepEqual(result.requests, []);
    assert.equal(result.message, greeting);
    assert.equal(result.session, undefined);
  }
});

test('previews and prefetches receive metadata without navigation or counting', async () => {
  for (const headers of [{'User-Agent':'facebookexternalhit/1.1'},{'Sec-Purpose':'prefetch'}]) {
    for (const suffix of ['', '?teste=1']) {
      const html = await (await getPage(suffix,headers)).text();
      assert.match(html,/og:title/);
      assert.match(html,/<meta property="og:image" content="https:\/\/valletantiauguri\.com\.br\/og\/caio-whatsapp\.png">/);
      assert.match(html,/<meta property="og:image:width" content="1200">/);
      assert.match(html,/<meta property="og:image:height" content="630">/);
      assert.doesNotMatch(html,/<script|http-equiv="refresh"/);
    }
  }
  const navigated = await getPage('',{'User-Agent':'WhatsApp/2.0','Sec-Fetch-User':'?1'});
  assert.deepEqual((await emulate(navigated)).requests, []);
});

test('GET has a delayed status and fallback, HEAD no body and POST is rejected', async () => {
  const response = await getPage();
  const html = await response.text();
  const nonce = html.match(/<style nonce="([^"]+)">/)[1];
  assert.ok(response.headers.get('Content-Security-Policy').includes("style-src 'nonce-" + nonce + "'"));
  assert.match(html, /Aguarde, estamos abrindo o WhatsApp…/);
  assert.match(html, /\.waiting \{ animation:show 0s 220ms/);
  assert.match(html, /\.manual \{ animation:show 0s 2400ms/);
  assert.doesNotMatch(html, /Abrir WhatsApp do Caio/);
  const link = new URL(html.match(/class="manual" href="([^"]+)"/)[1]);
  assert.equal(link.searchParams.get('text'), greeting);
  const head = await worker.fetch(new Request(site+'/w/caio',{method:'HEAD'}),{});
  assert.equal(head.status, 200);
  assert.equal(await head.text(), '');
  const post = await worker.fetch(new Request(site+'/w/caio',{method:'POST'}),{});
  assert.equal(post.status, 405);
});
