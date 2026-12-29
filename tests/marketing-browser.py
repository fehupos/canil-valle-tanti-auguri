"""Optional isolated Chromium smoke tests. No requests leave the test browser."""
from pathlib import Path
import os
from playwright.sync_api import sync_playwright

ROOT=Path(__file__).resolve().parent.parent
HOST='https://valletantiauguri.com.br'

def run(browser, base, choice, advertising=False, width=390):
    context=browser.new_context(viewport={"width":width,"height":844})
    page=context.new_page()
    events=[]; external=[]
    def handle(route):
        url=route.request.url
        if url.startswith(base+'/api/marketing-event'):
            events.append(route.request.post_data_json)
            return route.fulfill(status=204,headers={'X-Valle-Marketing-Mode':'test-no-write'})
        if url.startswith(base+'/'):
            path=url.split('?',1)[0][len(base):].strip('/')
            path={'':'index.html','blog':'blog.html','privacidade':'privacidade.html'}.get(path,path)
            f=ROOT/path
            if f.is_file():
                body=f.read_bytes()
                if path=='marketing-config.js' and advertising:
                    body=body.replace(b'googleEnabled: false',b'googleEnabled: true').replace(b'metaEnabled: false',b'metaEnabled: true')
                kind='text/javascript' if path.endswith('.js') else 'text/css' if path.endswith('.css') else 'text/html'
                return route.fulfill(status=200,content_type=kind,body=body)
            return route.fulfill(status=404,body='')
        if 'googletagmanager.com/gtm.js' in url or 'connect.facebook.net/en_US/fbevents.js' in url:
            external.append(url);return route.fulfill(status=200,content_type='text/javascript',body='// isolated stub')
        if 'cdn.tailwindcss.com' in url:
            return route.fulfill(status=200,content_type='text/javascript',body='window.tailwind={};')
        if 'supabase.co/rest/v1/' in url:
            return route.fulfill(status=200,content_type='application/json',body='[]')
        return route.abort()
    context.route('**/*',handle)
    page.goto(base+'/?utm_source=instagram&utm_medium=paid_social&utm_campaign=teste&fbclid=fb-test&gclid=g-test',wait_until='domcontentloaded')
    page.locator('#valle-privacy-banner').wait_for()
    assert not events and not external
    assert page.evaluate("localStorage.getItem('valle_mkt_consent_v2')===null && sessionStorage.getItem('valle_mkt_session_v2')===null")
    panel=page.locator('#valle-privacy-banner')
    bounds=panel.bounding_box()
    assert bounds['x']==0 and bounds['width']==width and abs(bounds['y']+bounds['height']-844)<1,bounds
    assert not panel.get_by_role('button',name='Rejeitar opcionais').is_visible()
    assert panel.get_by_role('button',name='Aceitar todos').is_visible()
    assert panel.get_by_role('button',name='Personalizar').is_visible()
    if choice=='reject':
        panel.get_by_role('button',name='Personalizar').click()
        assert panel.get_by_role('button',name='Rejeitar opcionais').is_visible()
        panel.get_by_role('button',name='Rejeitar opcionais').click()
    elif choice in ('analytics','ads'):
        panel.get_by_role('button',name='Personalizar').click()
        panel.locator('input[name="'+choice+'"]').check()
        panel.get_by_role('button',name='Salvar preferências').click()
    else:
        panel.get_by_role('button',name='Aceitar todos').click()
    page.wait_for_timeout(250)
    expect_analytics=choice in ('analytics','all')
    expect_ads=choice in ('ads','all')
    assert len(events)==int(expect_analytics),events
    real_tags=advertising and base==HOST
    assert len(external)==(int(expect_analytics or expect_ads)+int(expect_ads) if real_tags else 0),external
    if events:
        assert events[0]['event_name']=='site_visit'
        assert events[0]['utm_campaign']=='teste'
        assert events[0]['gclid']==('g-test' if expect_ads else None)
    page.evaluate("""() => {
      window.ValleMarketing.trackPuppyView('test-puppy');
      window.ValleMarketing.trackPuppyView('test-puppy');
      let a=document.createElement('a'); a.href='https://wa.me/5511913153403?text=Oi'; a.dataset.puppyId='test-puppy';
      document.body.append(a); a.addEventListener('click',e=>e.preventDefault());
      a.click(); a.click(); window.testLink=a;
      let share=document.createElement('a'); share.href='https://wa.me/?text=share';
      document.body.append(share); share.addEventListener('click',e=>e.preventDefault());
      share.click();
    }""")
    page.wait_for_timeout(200)
    assert len(events)==(3 if expect_analytics else 0),events
    dl=page.evaluate("window.dataLayer.filter(x=>x.event?.startsWith('valle_')).map(x=>x.event)")
    if expect_analytics or expect_ads:
        assert dl.count('valle_puppy_view')==1 and dl.count('valle_whatsapp_click')==1,dl
    else:
        assert not dl
    assert page.evaluate("window.testLink.href.includes('Ref.')")==expect_analytics
    if expect_analytics:
        assert events[2]['seller']=='Caio' and events[2]['puppy_id']=='test-puppy'
        assert len(set(e['event_id'] for e in events))==3
    if real_tags and expect_ads:
        q=page.evaluate("window.fbq.queue.map(a=>Array.from(a))")
        tracks=[a for a in q if a[0]=='trackSingle']
        assert [a[2] for a in tracks]==['PageView','ViewContent','Contact'],tracks
        if expect_analytics: assert tracks[-1][4]['eventID']==events[-1]['event_id']
    # Blog page uses the same session; share link is not trackable.
    if expect_analytics:
        page.goto(base+'/blog',wait_until='domcontentloaded');page.wait_for_timeout(200)
        assert events[-1]['event_name']=='site_visit' and events[-1]['session_id']==events[0]['session_id']
        # New tagged visit must replace old campaign values, not retain a stale click ID.
        page.goto(base+'/?utm_source=google&utm_medium=cpc&utm_campaign=segunda',wait_until='domcontentloaded');page.wait_for_timeout(200)
        assert events[-1]['utm_campaign']=='segunda' and events[-1]['fbclid'] is None
        # Revoke permissions and verify later clicks are ignored.
        page.locator('[data-valle-privacy]').first.evaluate('(el)=>el.click()')
        page.locator('#valle-privacy-banner').get_by_role('button',name='Rejeitar opcionais').click()
        page.wait_for_timeout(400)
        before=len(events)
        page.evaluate("window.ValleMarketing.trackWhatsApp({seller:'Caio',puppyId:'test-two'})")
        page.wait_for_timeout(150)
        assert len(events)==before and page.evaluate("sessionStorage.getItem('valle_mkt_session_v2')===null")
    context.close()
    print('PASS',base,choice,'mocked-external' if advertising else 'safe-local')

with sync_playwright() as p:
    binary=os.environ.get('CHROMIUM_PATH')
    browser=p.chromium.launch(**({'executable_path':binary} if binary else {}),headless=True)
    for choice in ['reject','analytics','ads','all']:
        run(browser,HOST,choice,True)
    run(browser,'http://localhost:8787','all',True)
    run(browser,HOST,'reject',True,width=1440)
    browser.close()
