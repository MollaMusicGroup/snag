"""Captures real chrome://extensions screenshots (c1-c3.png + chrome_meta.json) into $GIF_WORK for render.py."""
import asyncio, json, os, shutil
from pathlib import Path
from playwright.async_api import async_playwright
ROOT = Path(__file__).resolve().parent.parent.parent
EXT = str(ROOT / 'dist/chrome')
WORK = Path(os.environ.get('GIF_WORK', '/tmp/snag-gifs')); WORK.mkdir(parents=True, exist_ok=True); os.chdir(WORK)
CHROME = os.environ.get('CHROME') or shutil.which('google-chrome') or 'google-chrome'
PROF='/tmp/gifprof'
W,H=1100,640
async def boxes(page, sels):
    out={}
    for k,s in sels.items():
        try:
            b=await page.locator(s).first.bounding_box(timeout=3000); out[k]=b
        except Exception as e: out[k]=None
    return out

async def clean(pg):
    try:
        await pg.get_by_text('by your organization').first.evaluate("e => { let n = e; while (n && !(n.offsetHeight > 20 && n.offsetWidth > 300)) n = n.parentNode instanceof ShadowRoot ? n.parentNode.host : n.parentNode; (n || e).style.visibility = 'hidden'; }")
    except Exception as ex: print('banner', ex)
    await pg.mouse.click(700, 600); await asyncio.sleep(0.3)
async def main():
    shutil.rmtree(PROF, ignore_errors=True)
    meta={}
    async with async_playwright() as p:
        args=['--headless=new','--no-proxy-server','--no-first-run','--force-color-profile=srgb','--hide-scrollbars']
        ctx=await p.chromium.launch_persistent_context(PROF, executable_path=CHROME, headless=False, args=args, viewport={'width':W,'height':H}, device_scale_factor=1)
        pg=await ctx.new_page(); await pg.goto('chrome://extensions'); await asyncio.sleep(1.2); await clean(pg)
        await pg.screenshot(path='c1.png')
        meta['c1']=await boxes(pg,{'dev':'extensions-manager >> extensions-toolbar >> #devMode'})
        await pg.locator('extensions-manager >> extensions-toolbar >> #devMode').click(); await asyncio.sleep(1); await clean(pg)
        await pg.screenshot(path='c2.png')
        meta['c2']=await boxes(pg,{'load':'extensions-manager >> extensions-toolbar >> #loadUnpacked'})
        await ctx.close()
        ctx=await p.chromium.launch_persistent_context(PROF, executable_path=CHROME, headless=False, args=args+[f'--disable-extensions-except={EXT}',f'--load-extension={EXT}'], viewport={'width':W,'height':H}, device_scale_factor=1)
        pg=await ctx.new_page(); await pg.goto('chrome://extensions'); await asyncio.sleep(1.5); await clean(pg)
        await pg.screenshot(path='c3.png')
        meta['c3']=await boxes(pg,{'card':'extensions-manager >> extensions-item-list >> extensions-item'})
        await ctx.close()
    json.dump(meta,open('chrome_meta.json','w'),indent=1); print(meta)
asyncio.run(main())
