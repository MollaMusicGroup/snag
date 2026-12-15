#!/usr/bin/env python3
"""Smoke test for a Chromium build of Snag (dist/<target> or src/).

  python tests/smoke_chromium.py dist/chrome
  python tests/smoke_chromium.py dist/chrome-webstore

Needs: pip install playwright, and Google Chrome (or set CHROME=/path/to/chrome).
Checks: the extension loads, finds a plain file, an HLS stream and an audio file on the fixture pages,
downloads a file to completion, and the build flags (YouTube, updater) match build-info.js.
"""
import asyncio, functools, http.server, json, os, re, shutil, sys, tempfile, threading
from pathlib import Path
from playwright.async_api import async_playwright

ROOT = Path(__file__).resolve().parent
EXT = Path(sys.argv[1] if len(sys.argv) > 1 else ROOT.parent / 'src').resolve()
CHROME = os.environ.get('CHROME') or shutil.which('google-chrome') or shutil.which('google-chrome-stable') or shutil.which('chromium')
def read_build(ext):
    """build-info.js is JSON in dist/ builds and a commented JS object in src/."""
    body = re.search(r'BUILD = (\{.*?\});', (ext / 'build-info.js').read_text(), re.S).group(1)
    body = re.sub(r'//[^\n]*', '', body).replace("'", '"')
    body = re.sub(r'([{,]\s*)(\w+)\s*:', r'\1"\2":', body)
    return json.loads(re.sub(r',\s*}', '}', body))
BUILD = read_build(EXT)
failures = []

def check(ok, what):
    print(('  ✓ ' if ok else '  ✗ ') + what)
    if not ok: failures.append(what)

def serve(directory):
    class Quiet(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a): pass
    handler = functools.partial(Quiet, directory=str(directory))
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv.server_address[1]

async def main():
    port = serve(ROOT / 'fixtures')
    site = f'http://127.0.0.1:{port}'
    profile = tempfile.mkdtemp(prefix='snag-smoke-')
    downloads = tempfile.mkdtemp(prefix='snag-dl-')
    print(f'Snag smoke test · {EXT} · build {BUILD}')
    async with async_playwright() as p:
        ctx = await p.chromium.launch_persistent_context(profile, executable_path=CHROME, headless=False, accept_downloads=True,
            downloads_path=downloads,
            args=['--headless=new', f'--disable-extensions-except={EXT}', f'--load-extension={EXT}',
                  '--no-proxy-server', '--autoplay-policy=no-user-gesture-required', '--no-first-run'],
            viewport={'width': 420, 'height': 760})
        sw = None
        for _ in range(100):
            sw = next((w for w in ctx.service_workers if w.url.startswith('chrome-extension://')), None)
            if sw: break
            await asyncio.sleep(0.1)
        check(sw is not None, 'service worker started')
        if not sw: return
        eid = sw.url.split('/')[2]
        errors = []
        await asyncio.sleep(2)                                # let the background finish starting (slow CI machines)

        page = await ctx.new_page(); await page.goto(f'{site}/index.html')
        audio = await ctx.new_page(); await audio.goto(f'{site}/audio.html')
        await asyncio.sleep(4)
        tid = await sw.evaluate(f"chrome.tabs.query({{url: '{site}/index.html'}}).then(t => t[0].id)")

        panel = await ctx.new_page()
        panel.on('pageerror', lambda e: errors.append(str(e)))
        panel.on('console', lambda m: m.type == 'error' and errors.append(m.text))
        await panel.goto(f'chrome-extension://{eid}/ui/panel.html?mode=tab&tab={tid}')
        for attempt in range(2):                              # detection can take a few seconds on slow runners
            for _ in range(30):
                if await panel.locator('#media-list .item').count() >= 2: break
                await asyncio.sleep(0.5)
            if await panel.locator('#media-list .item').count() >= 2 or attempt: break
            await page.reload(); await audio.reload()          # a user would reload too; requests before startup are missed
            await asyncio.sleep(3)
        kinds = await panel.locator('#media-list .item .src').all_text_contents()
        check(await panel.locator('#media-list .item').count() >= 2, f'current tab lists the file and the stream ({kinds})')

        await panel.click('#scope [data-scope=all]')
        for _ in range(30):
            if await panel.locator('#media-list .item').count() >= 3: break
            await asyncio.sleep(0.5)
        check(await panel.locator('.tab-group').count() >= 2, 'All tabs groups items by tab')
        check(await panel.locator('#media-list .item').count() >= 3, 'All tabs includes the audio tab')
        await panel.click('#scope [data-scope=current]'); await asyncio.sleep(1)

        file_card = panel.locator('#media-list .item', has_text='Video file').first
        await file_card.locator('.go').click()
        done = False
        for _ in range(60):
            jobs = (await sw.evaluate("chrome.storage.local.get('jobs')")).get('jobs', [])
            if any(j['state'] == 'done' for j in jobs): done = True; break
            if any(j['state'] == 'error' for j in jobs): break
            await asyncio.sleep(0.5)
        check(done, 'file download finishes')

        await panel.locator('#media-list .item', has_text='Stream').first.locator('.go').click()
        state = None
        for _ in range(120):
            jobs = (await sw.evaluate("chrome.storage.local.get('jobs')")).get('jobs', [])
            j = next((j for j in jobs if j['kind'] == 'hls'), None)
            if j and j['state'] in ('done', 'error'): state = j['state'] + (': ' + j.get('error', '') if j.get('error') else ''); break
            await asyncio.sleep(0.5)
        check(state == 'done', f'HLS stream download finishes (state: {state})')

        await panel.click('.tab-icon'); await panel.click('.subtabs [data-stab=about]'); await asyncio.sleep(0.3)
        upd = BUILD.get('updateCheck', BUILD['selfUpdate'])
        check(await panel.locator('#grp-updates').is_visible() == bool(upd), f"updates section {'shown' if upd else 'hidden'}")
        check(await panel.locator('#upd-auto-row').is_visible() == bool(upd and BUILD['selfUpdate']), 'self-install switch only in self-updating builds')
        yt_blocked = await panel.evaluate("import('../shared.js').then(m => m.hostBlocked('www.youtube.com', []))")
        check(yt_blocked == (not BUILD['youtube']), f"YouTube {'allowed' if BUILD['youtube'] else 'blocked'}")
        await panel.click('.subtabs [data-stab=features]'); await asyncio.sleep(0.2)
        check((await panel.locator('[data-feat=featYouTube]').count() > 0) == bool(BUILD['youtube']), 'YouTube feature toggle matches build')

        manifest = json.loads((EXT / 'manifest.json').read_text())
        check(('sandbox' in manifest) == bool(BUILD['solver']), 'sandbox page only when the solver is built in')
        check(not errors, f'no errors in the panel {errors[:3]}')
        await ctx.close()
    shutil.rmtree(profile, ignore_errors=True); shutil.rmtree(downloads, ignore_errors=True)

asyncio.run(main())
print('FAILED: ' + '; '.join(failures) if failures else 'All checks passed.')
sys.exit(1 if failures else 0)
