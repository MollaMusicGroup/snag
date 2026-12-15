#!/usr/bin/env python3
"""Smoke test for the Firefox build (dist/firefox).

  python tests/smoke_firefox.py dist/snag-firefox-<version>.zip

Needs: pip install selenium, Firefox 140+ and geckodriver (both preinstalled on GitHub's ubuntu runners).
Installs the package as a temporary add-on, then checks the panel finds a file, a stream and an audio file
and that a file download finishes.
"""
import functools, http.server, json, os, shutil, sys, tempfile, threading, time, uuid
from pathlib import Path
from selenium import webdriver
from selenium.webdriver.common.by import By
from selenium.webdriver.firefox.options import Options

ROOT = Path(__file__).resolve().parent
PKG = Path(sys.argv[1]).resolve()
GECKO_ID = 'snag@molla.me'
EXT_UUID = str(uuid.uuid4())
failures = []

def check(ok, what):
    print(('  ✓ ' if ok else '  ✗ ') + what)
    if not ok: failures.append(what)

def serve(directory):
    class Quiet(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a): pass
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=str(directory)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv.server_address[1]

def wait(fn, timeout=20, step=0.5):
    end = time.time() + timeout
    while time.time() < end:
        try:
            v = fn()
            if v: return v
        except Exception:
            pass
        time.sleep(step)
    return None

site = f'http://127.0.0.1:{serve(ROOT / "fixtures")}'
downloads = tempfile.mkdtemp(prefix='snag-dl-')
opts = Options()
opts.add_argument('-headless')
opts.set_preference('extensions.webextensions.uuids', json.dumps({GECKO_ID: EXT_UUID}))  # fixed moz-extension:// host
opts.set_preference('media.autoplay.default', 0)
opts.set_preference('browser.download.folderList', 2)
opts.set_preference('browser.download.dir', downloads)
opts.set_preference('browser.download.useDownloadDir', True)
opts.set_preference('browser.download.always_ask_before_handling_new_types', False)
from selenium.webdriver.firefox.service import Service
# geckodriver's flag lets the test open moz-extension:// pages from the browser's own context
driver = webdriver.Firefox(options=opts, service=Service(service_args=['--allow-system-access']))
print(f'Snag Firefox smoke test · {PKG.name} · Firefox {driver.capabilities.get("browserVersion")}')
try:
    driver.install_addon(str(PKG), temporary=True)
    time.sleep(2)
    base = f'moz-extension://{EXT_UUID}'

    driver.get(f'{site}/index.html')
    page = driver.current_window_handle
    driver.switch_to.new_window('tab'); driver.get(f'{site}/audio.html')
    time.sleep(4)

    def open_ext(url):
        # Firefox refuses WebDriver navigation to moz-extension:// pages, so open them as the browser itself would
        before = set(driver.window_handles)
        with driver.context(driver.CONTEXT_CHROME):
            driver.execute_script(
                "gBrowser.selectedTab = gBrowser.addTab(arguments[0], { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() });", url)
        handle = wait(lambda: next(iter(set(driver.window_handles) - before), None), timeout=10)
        driver.switch_to.window(handle)
        wait(lambda: driver.execute_script('return document.readyState') == 'complete', timeout=10)

    open_ext(f'{base}/ui/panel.html?mode=tab')
    time.sleep(1)
    tid = driver.execute_async_script(
        f"const done = arguments[arguments.length - 1]; chrome.tabs.query({{url: '{site}/index.html'}}).then(t => done(t[0]?.id));")
    check(bool(tid), 'panel can query tabs')
    driver.close()
    open_ext(f'{base}/ui/panel.html?mode=tab&tab={tid}')

    items = wait(lambda: len(driver.find_elements(By.CSS_SELECTOR, '#media-list .item')) >= 2 and driver.find_elements(By.CSS_SELECTOR, '#media-list .item'))
    check(bool(items), 'current tab lists the file and the stream')

    driver.find_element(By.CSS_SELECTOR, '#scope [data-scope=all]').click()
    check(bool(wait(lambda: len(driver.find_elements(By.CSS_SELECTOR, '#media-list .item')) >= 3)), 'All tabs includes the audio tab')
    driver.find_element(By.CSS_SELECTOR, '#scope [data-scope=current]').click()
    time.sleep(1)

    cards = [c for c in driver.find_elements(By.CSS_SELECTOR, '#media-list .item') if 'Video file' in c.text]
    if cards:
        cards[0].find_element(By.CSS_SELECTOR, '.go').click()
        state = wait(lambda: driver.execute_async_script(
            "const done = arguments[arguments.length - 1]; chrome.storage.local.get('jobs').then(r => done((r.jobs || []).map(j => j.state).find(s => s === 'done' || s === 'error')));"), timeout=40)
        check(state == 'done', f'file download finishes (state: {state})')
    else:
        check(False, 'found the video file card')

    # the HLS stream goes through the offscreen iframe + FFmpeg path
    stream = [c for c in driver.find_elements(By.CSS_SELECTOR, '#media-list .item') if 'Stream' in c.text]
    if stream:
        stream[0].find_element(By.CSS_SELECTOR, '.go').click()
        state = wait(lambda: driver.execute_async_script(
            "const done = arguments[arguments.length - 1]; chrome.storage.local.get('jobs').then(r => { const j = (r.jobs || []).find(j => j.kind === 'hls'); done(j && ['done', 'error'].includes(j.state) ? j.state + (j.error ? ': ' + j.error : '') : null); });"), timeout=90)
        check(state == 'done', f'HLS stream download finishes (state: {state})')

finally:
    driver.quit()
    shutil.rmtree(downloads, ignore_errors=True)

print('FAILED: ' + '; '.join(failures) if failures else 'All checks passed.')
sys.exit(1 if failures else 0)
