"""Local regression test. No external network is forwarded. Usage in abnahme-pruefliste.md."""
import functools, http.server, os, threading, json, subprocess, sys, traceback
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright

root=Path(os.getenv('DIST','dist')).resolve()
out=Path(sys.argv[1] if len(sys.argv)>1 else '../evidence').resolve()
shots=out/'screens'
shots.mkdir(parents=True,exist_ok=True)
fixture=out/'synthetic.fit'
subprocess.run(['node','scripts/qa/fixture.mjs',fixture],check=True)
class Server(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*a):pass
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Server,directory=str(root)))
threading.Thread(target=server.serve_forever,daemon=True).start()
url=f'http://127.0.0.1:{server.server_port}/'
net=set()
errors=[]
def init(browser,width=360,lang='de',mode='day',sw=False):
    global ctx,pg,view
    ctx=browser.new_context(viewport=dict(width=width,height=800 if width==360 else 932),
        device_scale_factor=1,is_mobile=True,has_touch=True,service_workers='allow' if sw else 'block')
    ctx.set_default_timeout(18000)
    ctx.add_init_script(f"""localStorage.setItem('marine:lang','{lang}')
        localStorage.setItem('marine:mode','{mode}')
        localStorage.setItem('marine-mv-favorites-v1','["mv-sa-fish-head","mv-sa-maaya-thila"]')""")
    view='start'
    pg=ctx.new_page()
    pg.on('pageerror',lambda e: errors.append(str(e)))
    def intercept(route):
        u=urlsplit(route.request.url)
        if u.hostname=='127.0.0.1' or u.scheme in ['blob','data']:
            return route.continue_()
        net.add((view,route.request.method,u.hostname,u.path))
        if 'indive' in u.hostname or route.request.method!='GET':
            errors.append(view+' unexpected request '+u.hostname)
        if u.hostname=='tiles.openfreemap.org' and u.path.startswith('/styles/'):
            return route.fulfill(json={'version':8,'sources':{},'layers':[{'id':'base','type':'background','paint':{'background-color':'#1a5366'}}]})
        return route.fulfill(status=503,body='')
    ctx.route('**/*',intercept)
def txt(t):return pg.get_by_text(t,exact=True).first
def content():return pg.locator('body').inner_text()
def check(s):
    assert s in content(),(s,content()[:320])
def shot(name):
    pg.wait_for_timeout(140)
    width=pg.evaluate("()=>[document.documentElement.scrollWidth,innerWidth]")
    assert width[0]==width[1],(name,width)
    pg.screenshot(path=shots/(name+'.png'))
def run(browser):
    global view
    init(browser)
    pg.goto(url)
    pg.get_by_test_id('home-card-dive').click()
    txt('Liste').click()  # v48: Standardansicht ist die Karte
    txt('Fish Head').wait_for()
    view='Liste'
    search=pg.get_by_role('searchbox')
    for term,want in [('Haa Dhaalu','Haa Dhaalu'),('Haa Alifu','Haa Alifu'),('Mayaa','Maaya Thila'),('Ari','Fish Head'),('Baa','Hanifaru Bay'),('Fuvahmulah','Tiger Harbour'),('Addu','British Loyalty Wreck')]:
        search.fill(term)
        check(want)
        if term=='Haa Dhaalu': assert 'Haa Alifu' not in content()
    search.fill('Fuvahmulah')
    txt('Tiger Harbour (Fuvahmulah)').click()
    check('0.3095° S, 73.4355° E')
    txt('Zurück').click()
    search.fill('Manta Point')
    check('Rangali Madivaru')
    check('Lankan Finolhu')
    search.fill('Hanifaru')
    txt('Hanifaru Bay').click()
    view='Detail'
    assert pg.get_by_role('alert').count()==0
    assert 'Planung' not in content() and 'Schnorcheln' not in content()
    txt('Merken').click()
    txt('Zurück').click()
    assert search.input_value()=='Hanifaru'
    search.fill('')
    pg.get_by_title('Nur Favoriten').click()
    check('Fish Head')
    txt('Hanifaru Bay').click()
    check('5.1794° N, 73.1465° E')
    txt('Zurück').click()
    pg.get_by_title('Nur Favoriten').click()
    assert 'mv-sa-maaya-thila' in pg.evaluate("localStorage.getItem('marine-mv-unresolved-legacy-v2')")
    view='Karte ohne WebGL'
    txt('Karte').click()
    check('WebGL')
    txt('Zur Tauchplatz-Liste').click()
    view='Weltweit'
    pg.get_by_test_id('open-world').click()
    field=pg.get_by_test_id('dive-spots-search')
    field.fill('Hanifaru')
    pg.wait_for_timeout(430)
    assert 'Hanifaru Bay' not in content()
    field.fill('Bali')
    pg.wait_for_timeout(250)
    check('Bali')
    pg.get_by_test_id('open-mv-pilot').click()
    txt('Liste').click()  # v48: Standardansicht ist die Karte
    txt('Fish Head').wait_for()
    print('PASS list, alias, north, Ari, Baa, Fuvahmulah, Addu, Manta ×2, favorites, no WebGL, world and back')
    view='Kudarah'
    txt('Kudarah Thila').click()
    check('3.5582° N, 72.9122° E')
    assert '±300' not in content()
    shot('de-360-kudarah')
    txt('Zurück').click()
    view='Fish Head'
    txt('Fish Head').click()
    check('10–15')
    check('10–30')
    assert 'Planung' not in content()
    # v49: Tab «Tierwelt» auf Wunsch von Markus aus dem Detail entfernt; stattdessen Satelliten-Nahaufnahme und Strömung im Tab «Tauchplatz».
    view='Tauchplatz v49'
    assert txt('Tierwelt').count()==0
    pg.get_by_test_id('mv-site-satellite').wait_for()
    pg.get_by_test_id('mv-site-current').wait_for()
    shot('de-360-tauchplatz-v49')
    view='Wetter'
    txt('Bedingungen').click()
    pg.wait_for_timeout(220)
    view='Logbuch'
    txt('Meine Tauchgänge').click()
    inp=pg.locator('input[type=file]').first
    save=txt('Zuordnung bestätigen & speichern')
    for run in [1,2]:
        inp.set_input_files(fixture)
        save.wait_for()
        for expected in ['28.6 m','14.3 m','24 °C','40 min']:check(expected)
        if run==1:shot('de-360-vorschau')
        save.click()
        pg.get_by_test_id('saved-profile').wait_for()
        if run==1:
            pg.get_by_test_id('saved-profile').scroll_into_view_if_needed()
            check('17.5 m')
            shot('de-360-profil')
        else:
            pg.get_by_text('Dublette erkannt',exact=False).wait_for()
            assert pg.get_by_test_id('saved-profile').count()==1
    with pg.expect_download() as event:txt('JSON-Export').click()
    saved=json.loads(event.value.path().read_text())
    assert len(saved['dives'])==1 and len(saved['dives'][0]['profileSamples'])==3
    assert any(x['legacyId']=='mv-sa-maaya-thila' for x in saved['unresolvedFavorites'])
    pg.get_by_label('Tauchgang löschen').click()
    pg.get_by_test_id('saved-profile').wait_for(state='detached')
    inp.set_input_files({'name':'short.fit','mimeType':'application/octet-stream','buffer':fixture.read_bytes()[:-14]})
    pg.get_by_text('unvollständig oder beschädigt',exact=False).wait_for()
    assert save.count()==0
    print('PASS integrity, summary vs samples, duplicate, local export and deletion')
    ctx.close()
    for width in [360,430]:
        for lang in ['de','en']:
            for mode in ['day','dusk','night']:
                view='Direktlink '+lang
                init(browser,width,lang,mode)
                pg.goto(url+'?mvSite=mv-b-hanifaru-bay')
                txt('Hanifaru Bay').wait_for()
                check('Hanifaru Bay')
                assert pg.get_by_role('alert').count()==0
                assert pg.locator('html').get_attribute('data-mode')==mode
                assert '5–18' not in content()
                if lang=='en':
                    for word in ['Ungeklärt','Beleg','Zugang','Stand ','Schnorcheln','Tauchen','Gültigkeit','Abgerufen']:assert word not in content(),word
                shot(f'{lang}-{width}-{mode}-bay')
                txt('Zurück' if lang=='de' else 'Back').click()
                shot(f'{lang}-{width}-{mode}-list')
                if mode=='day' and lang=='en':
                    txt('Fish Head').click()
                    # v49: kein Tab «Wildlife» mehr; Nahaufnahme und Strömung vorhanden.
                    assert txt('Wildlife').count()==0
                    pg.get_by_test_id('mv-site-satellite').wait_for()
                    pg.get_by_test_id('mv-site-current').wait_for()
                    for word in ['Maldives comparison','Observation days']:assert word not in content(),word
                    shot(f'{lang}-{width}-tauchplatz-v49')
                ctx.close()
                print('PASS',lang,width,mode)
def comparisons(browser):
    global view
    init(browser,430,'de')
    view='Vorhersage mit Testdaten'
    def weather(route):
        u=urlsplit(route.request.url)
        net.add((view,route.request.method,u.hostname,u.path))
        hours={'time':[1798480800,1798484400]}
        units={'time':'unixtime'}
        if u.hostname.startswith('marine'):
            hours.update(ocean_current_velocity=[1.852,None],ocean_current_direction=[90,None])
            units.update(ocean_current_velocity='km/h',ocean_current_direction='°')
        else:
            for model,kn in [('gfs_seamless',12),('ecmwf_ifs025',8)]:
                for field,values,unit in [('wind_speed_10m',[kn,None],'kn'),('wind_direction_10m',[270,None],'°'),('wind_gusts_10m',[kn+3,None],'kn'),('precipitation',[0,None],'mm')]:
                    hours[field+'_'+model]=values
                    units[field+'_'+model]=unit
        route.fulfill(json=dict(hourly=hours,hourly_units=units))
    ctx.route('https://*.open-meteo.com/**',weather)
    pg.goto(url+'?mvSite=mv-aa-fish-head')
    txt('Bedingungen').click()
    slider=pg.get_by_label('Stunde wählen')
    slider.wait_for()
    slider.evaluate("e=>e.scrollIntoView({block:'center'})")
    check('1.0 kn nach Osten')
    check('12.0 kn')
    check('8.0 kn')
    shot('de-430-vergleich')
    txt('ECMWF IFS').click()
    check('8.0 kn')
    assert '12.0 kn' not in content()
    shot('de-430-ecmwf')
    slider.press('ArrowRight')
    check('+1 h')
    check('Keine Strömungsdaten')
    check('00.00 Uhr')
    shot('de-430-datenluecke')
    txt('Zurück').click()
    # v48: Ansicht «Prüfbericht» aus der App entfernt, nur noch in docs/pruefbericht/ dokumentiert.
    assert pg.get_by_role('button',name='Prüfbericht',exact=False).count()==0
    ctx.close()
    print('PASS model switch, time, local midnight and missing values, unresolved record')

def webgl(browser):
    global view
    init(browser,430,'en')
    pg.goto(url)
    pg.get_by_test_id('home-card-dive').click()
    txt('Map').wait_for()
    view='Karte mit WebGL'
    pg.get_by_role('searchbox').fill('Hanifaru')
    txt('Map').click()
    check('Satellite: EOxCloudless')  # v48: Satellit ist Standard
    marker=pg.locator('button[aria-label*="Hanifaru Bay"]')
    marker.wait_for()
    assert 'Snorkel' not in marker.inner_text()
    shot('en-430-marker-test')
    marker.dispatch_event("click")
    check('Hanifaru Bay')
    assert pg.get_by_role('alert').count()==0
    print('PASS WebGL with synthetic base style, marker, attribution and access block')
    ctx.close()
with sync_playwright() as p:
    try:
        flags=['--disable-dev-shm-usage']
        browser=p.chromium.launch(executable_path=os.getenv('CHROMIUM'),args=flags+['--disable-webgl'])
        if not os.getenv('ONLY_GL'):
            comparisons(browser)
            if not os.getenv('ONLY_COMPARISON'):run(browser)
        browser.close()
        gl=p.chromium.launch(executable_path=os.getenv('CHROMIUM'),args=flags+['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
        if not os.getenv('ONLY_COMPARISON'):webgl(gl)
        gl.close()
        assert not errors,errors
    except BaseException:
        try: print('STOP',view,content()[-640:]);pg.screenshot(path=out/'failure.png')
        except Exception:pass
        raise
    finally:
        (out/'requests.tsv').write_text('\n'.join('\t'.join(x) for x in sorted(net))+'\n')
        server.shutdown()
