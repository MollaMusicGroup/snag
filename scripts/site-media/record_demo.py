"""Records the home-page demo: Snag finds a stream, the user picks Audio → FLAC, downloads, and watches it finish.
Real extension, demo pages served slowly so progress is visible. Frames come from Chrome's screencast (2x),
then ffmpeg encodes MP4 + WebM with each frame held for its real duration."""
import os, pathlib
HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parent.parent
DEMO = HERE / 'demo'
import asyncio, base64, os, shutil, subprocess
from playwright.async_api import async_playwright

EXT = str(ROOT / 'dist/chrome')
PROF = '/tmp/p-demo'
OUT = str(ROOT / 'site/img')
WORK = '/tmp/demo-frames'
ARGS = ['--headless=new', f'--disable-extensions-except={EXT}', f'--load-extension={EXT}', '--no-proxy-server',
        '--host-resolver-rules=MAP stage.example.com 127.0.0.1:8798, MAP music.example.com 127.0.0.1:8798',
        '--autoplay-policy=no-user-gesture-required']
W, H = 420, 600

CURSOR = """(() => {
  const c = document.createElement('div'); c.id = 'demo-cursor';
  c.innerHTML = '<svg width="22" height="30" viewBox="0 0 22 30"><path d="M2 2 L2 24 L8 18.5 L12.5 28 L16.5 26.2 L12 17 L20 17 Z" fill="#fff" stroke="#000" stroke-width="1.6" stroke-linejoin="round"/></svg>';
  Object.assign(c.style, { position: 'fixed', left: '300px', top: '520px', zIndex: 99999, pointerEvents: 'none',
    transition: 'left .7s cubic-bezier(.4,0,.2,1), top .7s cubic-bezier(.4,0,.2,1)', filter: 'drop-shadow(0 1px 2px rgba(0,0,0,.35))' });
  const r = document.createElement('div'); r.id = 'demo-ripple';
  Object.assign(r.style, { position: 'fixed', width: '40px', height: '40px', margin: '-20px 0 0 -20px', borderRadius: '50%',
    background: 'rgba(63,87,247,.35)', transform: 'scale(0)', opacity: 0, zIndex: 99998, pointerEvents: 'none', transition: 'transform .45s ease-out, opacity .45s ease-out' });
  document.body.append(r, c);
  window.demoMove = (x, y) => { c.style.left = x + 'px'; c.style.top = y + 'px'; };
  window.demoClick = (x, y) => { r.style.transition = 'none'; r.style.left = x + 'px'; r.style.top = y + 'px'; r.style.transform = 'scale(.2)'; r.style.opacity = 1;
    r.offsetWidth; r.style.transition = 'transform .45s ease-out, opacity .45s ease-out'; r.style.transform = 'scale(1.4)'; r.style.opacity = 0; };
})()"""

async def main():
    shutil.rmtree(PROF, ignore_errors=True); shutil.rmtree(WORK, ignore_errors=True); os.makedirs(WORK)
    async with async_playwright() as p:
        launch = lambda: p.chromium.launch_persistent_context(PROF, executable_path=os.environ.get('CHROME', 'google-chrome'), headless=False, args=ARGS,
                                                              viewport={'width': W, 'height': H}, device_scale_factor=2)
        ctx = await launch()
        sw = None
        for _ in range(60):
            sw = next((w for w in ctx.service_workers if 'chrome-extension' in w.url), None)
            if sw: break
            await asyncio.sleep(.2)
        await sw.evaluate("""(async () => { const s = (await chrome.storage.local.get('settings')).settings || {};
          await chrome.storage.local.set({ settings: { ...s, theme: 'light', concurrency: 2 }, jobs: [] }); })()""")
        await ctx.close()
        ctx = await launch()
        await asyncio.sleep(2)
        for _ in range(60):
            sw = next((w for w in ctx.service_workers if 'chrome-extension' in w.url), None)
            if sw: break
            await asyncio.sleep(.2)
        eid = sw.url.split('/')[2]
        page = await ctx.new_page(); await page.goto('http://stage.example.com/session.html')
        await asyncio.sleep(5)
        tid = await sw.evaluate("chrome.tabs.query({url: 'http://stage.example.com/session.html'}).then(t => t[0].id)")
        panel = await ctx.new_page()
        await panel.goto(f'chrome-extension://{eid}/ui/panel.html?mode=tab&tab={tid}')
        await panel.evaluate("localStorage.setItem('snag-theme', 'light')"); await panel.reload()
        await panel.set_viewport_size({'width': W, 'height': H})
        await asyncio.sleep(2.5)
        await panel.evaluate(CURSOR)
        await asyncio.sleep(.3)

        # screencast
        cdp = await ctx.new_cdp_session(panel)
        frames = []
        def on_frame(ev):
            frames.append((ev['metadata']['timestamp'], ev['data']))
            asyncio.ensure_future(cdp.send('Page.screencastFrameAck', {'sessionId': ev['sessionId']}))
        cdp.on('Page.screencastFrame', on_frame)
        await cdp.send('Page.startScreencast', {'format': 'png', 'everyNthFrame': 1, 'maxWidth': W * 2, 'maxHeight': H * 2})

        async def click(locator, pause=.9):
            box = await locator.bounding_box()
            x, y = box['x'] + box['width'] / 2, box['y'] + box['height'] / 2
            await panel.evaluate(f'demoMove({x - 3}, {y - 3})'); await asyncio.sleep(.85)
            await panel.evaluate(f'demoClick({x}, {y})'); await locator.click(); await asyncio.sleep(pause)

        await asyncio.sleep(1.4)
        card = panel.locator('#media-list .item', has_text='Stream').first
        await click(card.locator('.caret'), 1.0)
        await click(card.locator('.mode [data-mode="audio"]'), .8)
        await click(card.locator('.fmt [data-fmt="flac"]'), 1.0)
        await click(card.locator('.go'), 1.2)
        await click(panel.locator('[data-view=jobs]'), .5)
        await panel.evaluate('demoMove(390, 560)')
        for _ in range(80):
            jobs = (await sw.evaluate("chrome.storage.local.get('jobs')")).get('jobs', [])
            if jobs and all(j['state'] in ('done', 'error') for j in jobs): break
            await asyncio.sleep(.25)
        await asyncio.sleep(2.2)
        await cdp.send('Page.stopScreencast')
        print('jobs:', [(j['name'], j['ext'], j['state']) for j in jobs])
        await ctx.close()

    # write frames + ffmpeg concat list with real durations
    lst = []
    for i, (ts, data) in enumerate(frames):
        fn = f'{WORK}/f{i:05d}.png'; open(fn, 'wb').write(base64.b64decode(data))
        dur = (frames[i + 1][0] - ts) if i + 1 < len(frames) else 1.0
        lst.append(f"file '{fn}'\nduration {max(dur, 0.01):.4f}")
    lst.append(f"file '{WORK}/f{len(frames) - 1:05d}.png'")
    open(f'{WORK}/list.txt', 'w').write('\n'.join(lst) + '\n')
    shutil.copy(f'{WORK}/f00000.png', f'{OUT}/demo-poster.png')
    common = ['ffmpeg', '-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', f'{WORK}/list.txt', '-vf', 'fps=30,format=yuv420p']
    subprocess.run(common + ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '24', '-movflags', '+faststart', '-an', f'{OUT}/demo.mp4'], check=True)
    subprocess.run(common + ['-c:v', 'libvpx-vp9', '-b:v', '0', '-crf', '38', '-deadline', 'good', '-cpu-used', '5', '-row-mt', '1', '-an', f'{OUT}/demo.webm'], check=True)
    print(len(frames), 'frames', round(frames[-1][0] - frames[0][0], 1), 's')

asyncio.run(main())
