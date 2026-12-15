import os, pathlib
HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parent.parent
DEMO = HERE / 'demo'
import asyncio, shutil
from playwright.async_api import async_playwright
EXT = str(ROOT / 'dist/chrome')
PROF = '/tmp/p-site'
SITE = 'http://stage.example.com'
OUT = str(ROOT / 'site/img')
ARGS = ['--headless=new', '--host-resolver-rules=MAP stage.example.com 127.0.0.1:8799, MAP music.example.com 127.0.0.1:8799, MAP talks.example.com 127.0.0.1:8799', f'--disable-extensions-except={EXT}', f'--load-extension={EXT}', '--no-proxy-server', '--autoplay-policy=no-user-gesture-required']

async def launch(p):
    return await p.chromium.launch_persistent_context(PROF, executable_path=os.environ.get('CHROME', 'google-chrome'), headless=False, args=ARGS,
                                                       viewport={'width': 420, 'height': 640}, device_scale_factor=2)

async def main():
    shutil.rmtree(PROF, ignore_errors=True)
    async with async_playwright() as p:
        ctx = await launch(p)
        sw = None
        for _ in range(60):
            sw = next((w for w in ctx.service_workers if 'chrome-extension' in w.url), None)
            if sw: break
            await asyncio.sleep(.2)
        # dark theme + realistic history, then restart so the background picks the history up
        now = "Date.now()"
        await sw.evaluate("""(async () => { const now = Date.now(), D = 86400000;
          const s = (await chrome.storage.local.get('settings')).settings || {};
          await chrome.storage.local.set({ settings: { ...s, theme: 'light' }, jobs: [
            { id: 'j3', kind: 'file', state: 'done', name: 'Night Drive (Official Audio)', ext: 'flac', quality: '', createdAt: now - 3.6e6, startedAt: now - 3.6e6 - 7000, finishedAt: now - 3.6e6, received: 31.4e6, total: 31.4e6, site: 'music.example.com', folder: 'Snag/Music' },
            { id: 'j4', kind: 'hls', state: 'done', name: 'Studio interview, part 1', ext: 'mp4', quality: '1080p', createdAt: now - D * 1.2, startedAt: now - D * 1.2 - 41000, finishedAt: now - D * 1.2, received: 612e6, total: 612e6, site: 'talks.example.com' },
            { id: 'j5', kind: 'yt', state: 'done', name: 'Rehearsal take 3', ext: 'mp3', quality: '320 kbps', createdAt: now - D * 3, startedAt: now - D * 3 - 9000, finishedAt: now - D * 3, received: 9.1e6, total: 9.1e6, site: 'youtube.com' } ] });
        })()""")
        await ctx.close()
        ctx = await launch(p)
        await asyncio.sleep(1.5)
        a = await ctx.new_page(); await a.goto(f'{SITE}/session.html')
        b = await ctx.new_page(); await b.goto('http://music.example.com/night.html')
        c = await ctx.new_page(); await c.goto('http://talks.example.com/interview.html')
        await asyncio.sleep(5)
        panel = await ctx.new_page()
        await panel.goto('about:blank')
        eid = None
        for _ in range(60):
            sw = next((w for w in ctx.service_workers if 'chrome-extension' in w.url), None)
            if sw: eid = sw.url.split('/')[2]; break
            await asyncio.sleep(.2)
        tid = await sw.evaluate(f"chrome.tabs.query({{url: '{SITE}/session.html'}}).then(t => t[0].id)")
        await panel.goto(f'chrome-extension://{eid}/ui/panel.html?mode=tab&tab={tid}')
        await panel.evaluate("localStorage.setItem('snag-theme', 'light')")
        await sw.evaluate("chrome.storage.local.get('settings').then(r => chrome.storage.local.set({settings: {...r.settings, theme: 'light'}}))")
        await panel.reload()
        await panel.set_viewport_size({'width': 420, 'height': 640})
        await asyncio.sleep(2.5)
        await panel.screenshot(path=f'{OUT}/panel-media.png')
        tid2 = await sw.evaluate("chrome.tabs.query({url: 'http://music.example.com/night.html'}).then(t => t[0].id)")
        await panel.goto(f'chrome-extension://{eid}/ui/panel.html?mode=tab&tab={tid2}'); await asyncio.sleep(2)
        await panel.screenshot(path=f'{OUT}/panel-audio.png')
        await panel.goto(f'chrome-extension://{eid}/ui/panel.html?mode=tab&tab={tid}'); await asyncio.sleep(2)
        # open the options of the stream card
        await panel.locator('#media-list .item', has_text='Stream').first.locator('.caret').click()
        await asyncio.sleep(.8)
        await panel.set_viewport_size({'width': 420, 'height': 760})
        await panel.screenshot(path=f'{OUT}/panel-options.png')
        await panel.locator('#media-list .item', has_text='Stream').first.locator('.caret').click()
        await panel.set_viewport_size({'width': 420, 'height': 640})
        await panel.click('#scope [data-scope=all]'); await asyncio.sleep(1.5)
        await panel.screenshot(path=f'{OUT}/panel-all-tabs.png')
        # start a download so Downloads shows live progress next to the history
        await panel.click('#scope [data-scope=current]'); await asyncio.sleep(1)
        await panel.locator('#media-list .item', has_text='Video file').first.locator('.go').click()
        await asyncio.sleep(2)
        await panel.click('[data-view=jobs]'); await asyncio.sleep(1)
        await panel.screenshot(path=f'{OUT}/panel-downloads.png')
        await ctx.close()

asyncio.run(main())
