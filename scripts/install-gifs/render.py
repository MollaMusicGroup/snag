"""Renders docs/install/*.gif. Run cap_chrome.py first (needs dist/chrome and Chrome for Testing), then: python3 render.py [chrome edge opera opera-gx firefox]"""
import asyncio, json, os, shutil, subprocess, sys
from pathlib import Path
from playwright.async_api import async_playwright
import mocks as M

HERE = Path(__file__).parent
ROOT = HERE.parent.parent
OUT = ROOT / 'docs' / 'install'
WORK = Path(os.environ.get('GIF_WORK', '/tmp/snag-gifs'))
CHROME = os.environ.get('CHROME') or shutil.which('google-chrome') or 'google-chrome'
FPS = 12

def ease(t): return t * t * (3 - 2 * t)

async def render(page, name, steps):
    frames = WORK / f'frames_{name}'
    shutil.rmtree(frames, ignore_errors=True); frames.mkdir()
    n = 0; cx, cy = 560, 380
    canvas = page.locator('#canvas')

    async def snap(count=1):
        nonlocal n
        path = frames / f'f{n:04d}.png'
        await canvas.screenshot(path=str(path))
        for _ in range(count - 1):                     # holds: duplicate the file instead of re-rendering
            n += 1; shutil.copy(path, frames / f'f{n:04d}.png')
        n += 1

    for st in steps:
        await page.evaluate('s => setScene(s)', st['scene'])
        await page.wait_for_timeout(60)
        acts = st.get('actions') or [{}]
        for act in acts:
            if act.get('after_scene_first'):
                await page.evaluate('s => setScene(s)', {**st['scene'], **act['after_scene_first']}); await page.wait_for_timeout(60)
            rect = act.get('rect') or (await page.evaluate('s => rectOf(s)', act['sel']) if act.get('sel') else None)
            hl = rect if act.get('hl', True) else None
            if rect:
                tx, ty = rect['x'] + rect['w'] / 2, rect['y'] + rect['h'] / 2
                sx, sy = cx, cy
                for i in range(1, 11):                 # move the cursor
                    t = ease(i / 10); cx, cy = sx + (tx - sx) * t, sy + (ty - sy) * t
                    await page.evaluate('o => setOverlay(o)', {'hl': hl, 'cx': cx, 'cy': cy}); await snap()
                await snap(4)
                if act.get('click', True):
                    for r in (0.3, 0.6, 0.9, 1.1):
                        await page.evaluate('o => setOverlay(o)', {'hl': hl, 'cx': cx, 'cy': cy, 'ripple': r}); await snap()
                if act.get('after'):
                    await page.evaluate('s => setScene(s)', {**st['scene'], **act['after']}); await page.wait_for_timeout(60)
                    nhl = None
                    if act.get('after_hl'):
                        nhl = await page.evaluate('s => rectOf(s)', act['after_hl'])
                    await page.evaluate('o => setOverlay(o)', {'hl': nhl, 'cx': cx, 'cy': cy, 'hideCursor': bool(nhl)}); await snap(act.get('hold', 14))
                else:
                    await page.evaluate('o => setOverlay(o)', {'hl': hl, 'cx': cx, 'cy': cy, 'hideCursor': not act.get('click', True)}); await snap(act.get('hold', 8))
            else:
                await page.evaluate('o => setOverlay(o)', {'hl': None, 'cx': cx, 'cy': cy, 'hideCursor': act.get('hideCursor', False)}); await snap(act.get('hold', 18))
    # make the GIF: 880 px wide, shared palette
    OUT.mkdir(parents=True, exist_ok=True)
    gif = OUT / f'{name}.gif'
    pal = frames / 'palette.png'
    vf = 'scale=880:-1:flags=lanczos'
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-framerate', str(FPS), '-i', str(frames / 'f%04d.png'), '-vf', f'{vf},palettegen=max_colors=192:stats_mode=full', str(pal)], check=True)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-framerate', str(FPS), '-i', str(frames / 'f%04d.png'), '-i', str(pal),
                    '-lavfi', f'{vf}[x];[x][1:v]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle', '-loop', '0', str(gif)], check=True)
    # first and last frames as PNGs for review
    shutil.copy(frames / 'f0000.png', WORK / f'{name}_first.png'); shutil.copy(frames / f'f{n-1:04d}.png', WORK / f'{name}_last.png')
    print(f'{gif.name}: {n} frames, {n / FPS:.1f}s, {gif.stat().st_size / 1e6:.2f} MB')

L = lambda t: f'<bdi dir="ltr">{t}</bdi>'   # keeps Latin names and addresses left-to-right inside Arabic captions

TEXT = {
    'en': {
        'open': lambda url: f'Open <code>{url}</code>',
        'dev': 'Turn on <b>Developer mode</b>',
        'load': 'Click <b>Load unpacked</b>',
        'pick_folder': lambda pkg: f'Pick the unzipped <b>{pkg}</b> folder',
        'done_pin': lambda where: f'Snag is installed. Pin it from {where}',
        'pin_chrome': 'the puzzle-piece menu', 'pin_edge': 'the Extensions menu', 'pin_opera': 'the extensions menu',
        'gear': 'Click the gear button',
        'install_file': 'Choose <b>Install Add-on From File…</b>',
        'pick_file': lambda f: f'Pick <b>{f}</b>',
        'add': 'Click <b>Add</b>',
        'done': 'Snag is installed',
        'recorded': 'recorded', 'illustration': 'illustration',
    },
    'ar': {
        'open': lambda url: f'افتح <code>{L(url)}</code>',
        'dev': f'فعّل <b>{L("Developer mode")}</b> (وضع المطوّر)',
        'load': f'اضغط <b>{L("Load unpacked")}</b>',
        'pick_folder': lambda pkg: f'اختر مجلد <b>{L(pkg)}</b> بعد فك الضغط',
        'done_pin': lambda where: f'تم تثبيت {L("Snag")}. ثبّته في شريط الأدوات من {where}',
        'pin_chrome': 'زر الإضافات (قطعة البازل)', 'pin_edge': 'قائمة الإضافات', 'pin_opera': 'قائمة الإضافات',
        'gear': 'اضغط زر الترس ⚙',
        'install_file': f'اختر <b>{L("Install Add-on From File…")}</b>',
        'pick_file': lambda f: f'اختر الملف <b>{L(f)}</b>',
        'add': f'اضغط <b>{L("Add")}</b>',
        'done': f'تم تثبيت {L("Snag")}',
        'recorded': 'تسجيل حقيقي', 'illustration': 'رسم توضيحي',
    },
}

def chromium_steps(T, url, label, page_fn, pkg='snag-chrome', dark=False, rects=None, shots=None, pin='pin_opera'):
    """Load unpacked flow shared by Chrome (real screenshots) and the illustrated Chromium browsers."""
    S = lambda step, cap, **kw: {'step': step, 'caption': cap, 'url': url, 'label': label, 'dark': dark, **kw}
    content = (lambda key: {'shot': shots[key]}) if shots else (lambda key: {'mock': page_fn(**key)})
    k0, k1, k2 = ({'dev': False}, {'dev': True}, {'dev': True, 'installed': True}) if not shots else ('c1', 'c2', 'c3')
    sel = (lambda s, key: {'rect': rects[key]}) if rects else (lambda s, key: {'sel': s})
    picker = M.picker(f'{pkg}-1.9.0')
    return [
        {'scene': S(1, T['open'](url), **content(k0)), 'actions': [{'hold': 16}]},
        {'scene': S(2, T['dev'], **content(k0)), 'actions': [{**sel('#dev', 'dev'), 'after': content(k1), 'hold': 10}]},
        {'scene': S(3, T['load'], **content(k1)), 'actions': [{**sel('#load', 'load'), 'hold': 4}]},
        {'scene': S(4, T['pick_folder'](pkg), **content(k1), dialog=picker, dialogPos={'x': 320, 'y': 140}),
         'actions': [{'sel': '#pick', 'hold': 4}, {'sel': '#confirm', 'after': {'dialog': None}, 'hold': 2}]},
        {'scene': S(5, T['done_pin'](T[pin]), **content(k2)), 'actions': [{**sel('#card', 'card'), 'click': False, 'hold': 30}]},
    ]

def firefox_steps(T, label):
    url = 'about:addons'
    S = lambda step, cap, **kw: {'step': step, 'caption': cap, 'url': url, 'label': label, **kw}
    xpi = 'snag-firefox-1.9.0.xpi'
    return [
        {'scene': S(1, T['open'](url), mock=M.firefox()), 'actions': [{'hold': 16}]},
        {'scene': S(2, T['gear'], mock=M.firefox()), 'actions': [{'sel': '#gear', 'after': {'mock': M.firefox(menu=True)}, 'hold': 6}]},
        {'scene': S(3, T['install_file'], mock=M.firefox(menu=True)), 'actions': [{'sel': '#installfile', 'after': {'mock': M.firefox()}, 'hold': 2}]},
        {'scene': S(4, T['pick_file'](xpi), mock=M.firefox(), dialog=M.picker(xpi, 'file', 'Open'), dialogPos={'x': 320, 'y': 140}),
         'actions': [{'sel': '#pick', 'hold': 4}, {'sel': '#confirm', 'after': {'dialog': None}, 'hold': 2}]},
        {'scene': S(5, T['add'], mock=M.firefox(), dialog=M.ff_prompt(), dialogPos={'x': 24, 'y': 8}), 'actions': [{'sel': '#addbtn', 'hold': 4}]},
        {'scene': S(6, T['done'], mock=M.firefox(installed=True), dialog=M.ff_added(), dialogPos={'x': 24, 'y': 8}),
         'actions': [{'sel': '#okbtn', 'after': {'dialog': None, 'mock': M.firefox(installed=True)}, 'after_hl': '#card', 'hold': 28}]},
    ]

async def main(args):
    langs = [a.split('=', 1)[1] for a in args if a.startswith('--lang=')] or ['en', 'ar']
    which = [a for a in args if not a.startswith('--')]
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=['--no-proxy-server', '--force-color-profile=srgb', '--allow-file-access-from-files'])
        page = await b.new_page(viewport={'width': 1148, 'height': 812}, device_scale_factor=1)
        WORK.mkdir(parents=True, exist_ok=True)
        shutil.copy(HERE / 'stage.html', WORK / 'stage.html')
        for f in HERE.glob('*.woff2'): shutil.copy(f, WORK)
        shutil.copy(ROOT / 'src/ui/fonts/dm-sans-latin-wght-normal.woff2', WORK); shutil.copy(ROOT / 'src/icons/icon48.png', WORK)
        os.chdir(WORK)
        meta = json.load(open(WORK / 'chrome_meta.json'))
        R = lambda r: {'x': r['x'], 'y': r['y'], 'w': r['width'], 'h': r['height']}
        for lang in langs:
            T = TEXT[lang]
            await page.goto(f'file://{WORK}/stage.html?lang={lang}'); await page.evaluate('document.fonts.ready')
            lab = lambda name, kind: ''   # no browser/recorded labels in the caption bar
            jobs = {
                'chrome': lambda: chromium_steps(T, 'chrome://extensions', lab('Chrome', 'recorded'), None, pin='pin_chrome',
                                                 rects={'dev': R(meta['c1']['dev']), 'load': R(meta['c2']['load']), 'card': R(meta['c3']['card'])},
                                                 shots={'c1': 'c1.png', 'c2': 'c2.png', 'c3': 'c3.png'}),
                'edge': lambda: chromium_steps(T, 'edge://extensions', lab('Microsoft Edge', 'illustration'), M.edge, pkg='snag-edge', pin='pin_edge'),
                'opera': lambda: chromium_steps(T, 'opera://extensions', lab('Opera', 'illustration'), M.opera),
                'opera-gx': lambda: chromium_steps(T, 'opera://extensions', lab('Opera GX', 'illustration'), lambda **k: M.opera(gx=True, **k), dark=True),
                'firefox': lambda: firefox_steps(T, lab('Firefox', 'illustration')),
            }
            for name in which or jobs:
                await render(page, name if lang == 'en' else f'{name}.{lang}', jobs[name]())
        await b.close()

asyncio.run(main(sys.argv[1:]))
