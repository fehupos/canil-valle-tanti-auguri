import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import vm from 'node:vm';
import worker from '../src/worker.js';
import { handleMarketingEvent } from '../src/marketing-event.js';

const site = 'https://valletantiauguri.com.br';
const destination = 'https://wa.me/5511913153403';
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
  const document = {
    visibilityState: options.hidden ? 'hidden' : 'visible',
    addEventListener: (name, callback) => { callbacks[name] = callback; },
    removeEventListener: name => { delete callbacks[name]; },
  };
  vm.runInNewContext(match[2], {
    document, Blob, crypto:{ randomUUID },
    localStorage:{getItem:key => storage[key] === undefined ? null : JSON.stringify(storage[key])},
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
  assert.deepEqual(redirects, [destination]);
  return requests;
}

test('redirects and records a valid click on production when analytics consent exists', async () => {
  const page = await getPage('?url=https://example.invalid');
  assert.equal(page.headers.get('Cache-Control'), 'no-store');
  const [beacon] = await emulate(page, {valle_mkt_consent_v2:consent}, {hidden:true});
  assert.equal(beacon.url, '/api/marketing-event');
  const payload = JSON.parse(await beacon.body.text());
  assert.equal(payload.seller, 'Caio');
  assert.equal(payload.event_name, 'whatsapp_click');
  assert.equal(payload.utm_source, 'instagram');
  assert.equal(payload.utm_medium, 'direct');
  assert.equal(payload.utm_campaign, undefined);
  const request = new Request('https://preview.example.invalid' + beacon.url, {
    method:'POST', headers:{Origin:'https://preview.example.invalid'}, body:beacon.body,
  });
  const validated = await handleMarketingEvent(request, {});
  assert.equal(validated.status, 204);
  assert.equal(validated.headers.get('X-Valle-Marketing-Mode'), 'test-no-write');
});

test('uses a keepalive POST if the beacon is unavailable', async () => {
  const records = await emulate(await getPage(), {valle_mkt_consent_v2:consent}, {rejectBeacon:true});
  assert.equal(records.length, 1);
  assert.equal(records[0].keepalive, true);
});

test('test and preview hosts redirect without recording, even with consent', async () => {
  assert.deepEqual(await emulate(await getPage('?teste=1'), {valle_mkt_consent_v2:consent}), []);
  assert.deepEqual(await emulate(await getPage('',{},'https://preview.example.invalid'), {valle_mkt_consent_v2:consent}), []);
});

test('no measurement with unknown, declined, expired or admin consent', async () => {
  for (const storage of [
    {},
    {valle_mkt_consent_v2:{...consent,analytics:false}},
    {valle_mkt_consent_v2:{...consent,at:Date.now()-181*86400000}},
    {valle_mkt_consent_v2:consent,vt_supabase_session:'session'},
  ]) assert.deepEqual(await emulate(await getPage(), storage), []);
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
  assert.deepEqual(await emulate(navigated), []);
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
  assert.match(html, /href="https:\/\/wa.me\/5511913153403"/);
  const head = await worker.fetch(new Request(site+'/w/caio',{method:'HEAD'}),{});
  assert.equal(head.status, 200);
  assert.equal(await head.text(), '');
  const post = await worker.fetch(new Request(site+'/w/caio',{method:'POST'}),{});
  assert.equal(post.status, 405);
});
