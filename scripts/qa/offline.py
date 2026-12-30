"""Run with a local production build, Python Playwright and Chromium."""
import functools, http.server, os, threading, sys
from pathlib import Path
from playwright.sync_api import sync_playwright

root=Path(sys.argv[1] if len(sys.argv)>1 else 'dist').resolve()
class Server(http.server.SimpleHTTPRequestHandler):
    interrupt=False
    def log_message(self,*a):pass
    def end_headers(self):
        if self.headers.get('X-Marine-Refresh')=='1':self.send_header('X-QA-Origin','live')
        super().end_headers()
    def do_GET(self):
        if Server.interrupt and self.path=='/sw.js':
            code=(root/'sw.js').read_text().replace('marine-shell-v','marine-shell-interrupted-v').replace('/index.html','/missing.html')
            self.send_response(200)
            self.send_header('Content-Type','text/javascript')
            self.end_headers()
            self.wfile.write(code.encode())
        else:super().do_GET()
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Server,directory=str(root)))
threading.Thread(target=server.serve_forever,daemon=True).start()
url=f'http://127.0.0.1:{server.server_port}/'
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=os.getenv('CHROMIUM'),args=['--disable-webgl','--disable-dev-shm-usage'])
    ctx=b.new_context(viewport=dict(width=360,height=800))
    ctx.route('https://**/*',lambda r:r.fulfill(status=503))
    pg=ctx.new_page()
    pg.set_default_timeout(6000)
    pg.goto(url)
    pg.wait_for_function('!!navigator.serviceWorker.controller')
    assets=pg.evaluate("""async()=> (await Promise.all((await caches.keys()).map(async k=>
        (await (await caches.open(k)).keys()).map(r=>new URL(r.url).pathname)))).flat()""")
    missing=[x.name for x in (root/'assets').iterdir() if x.suffix in ['.js','.css'] and '/assets/'+x.name not in assets]
    print('Shell:',len(assets),'missing JS/CSS:',missing,flush=True)
    pg.evaluate("""()=>{localStorage.setItem('qa','preserve');localStorage.setItem('marine-mv-favorites-v2','["mv-b-hanifaru-bay"]')}""")
    if not missing:
        Server.interrupt=True
        state=pg.evaluate("""async()=>{const reg=await navigator.serviceWorker.ready
          const failed=new Promise(resolve=>reg.addEventListener('updatefound',()=>{
            const sw=reg.installing
            sw.addEventListener('statechange',()=>{if(['redundant','installed','activated'].includes(sw.state))resolve(sw.state)})
          }))
          await reg.update()
          return Promise.race([failed,new Promise(r=>setTimeout(()=>r('timeout'),4000))])}""")
        print('Interrupted new installation:',state,flush=True)
        assert state=='redundant'
    if (root/'data/mv').exists():
        # Verify that a refresh can reach the origin even with the app worker installed.
        assert pg.evaluate('''async()=>{const r=await fetch('/data/mv/manifest.json',{cache:'no-store',headers:{'X-Marine-Refresh':'1'}});return r.headers.get('X-QA-Origin')}''')=='live'
    devtools=ctx.new_cdp_session(pg)
    devtools.send('Network.enable')
    devtools.send('Network.clearBrowserCache')
    server.shutdown()
    server.server_close()
    print('Local origin stopped before the offline reload')
    ctx.set_offline(True)
    pg.reload(wait_until='domcontentloaded')
    pg.wait_for_timeout(750)
    print('Offline body:',len(pg.locator('body').inner_text()),flush=True)
    assert pg.get_by_test_id('home-card-dive').count()==1 and not missing
    assert pg.evaluate("localStorage.getItem('qa')")=='preserve'
    assert pg.evaluate("""async()=>{try{const r=await fetch('/assets/missing.js');return !r.ok && !r.headers.get('content-type')?.includes('html')}catch{return true}}""")
    if (root/'data/mv').exists():
        pg.get_by_test_id('home-card-dive').click()
        pg.get_by_text('Hanifaru Bay',exact=True).first.wait_for()
        pg.get_by_text('Gespeicherter Stand',exact=False).wait_for()
        if os.getenv('SHOTS'):pg.screenshot(path=Path(os.environ['SHOTS'])/'de-360-offline.png')
        pg.get_by_text('Hanifaru Bay',exact=True).first.click()
        pg.get_by_test_id('mv-position-summary').wait_for()
        assert 'hanifaru' in pg.evaluate("localStorage.getItem('marine-mv-favorites-v2')")
        print('Offline Hanifaru & favorites OK')
    print('PASS. HTTP cache cleared. App storage retained. Missing JS never gets HTML.')
    b.close()
server.shutdown()
