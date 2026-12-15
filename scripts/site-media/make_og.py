#!/usr/bin/env python3
"""Render scripts/site-media/og.html to site/img/og.png (1200x630). Serve site/ on :8765 first:
   (cd site && python3 -m http.server 8765) & python3 scripts/site-media/make_og.py"""
import asyncio, pathlib, shutil
from playwright.async_api import async_playwright
ROOT = pathlib.Path(__file__).resolve().parents[2]
async def main():
    shutil.copy(ROOT / 'scripts/site-media/og.html', ROOT / 'site/_og.html')
    try:
        async with async_playwright() as p:
            b = await p.chromium.launch(executable_path='/usr/bin/google-chrome')
            pg = await b.new_page(viewport={'width': 1200, 'height': 630}, device_scale_factor=1)
            await pg.goto('http://localhost:8765/_og.html'); await pg.wait_for_timeout(600)
            await pg.screenshot(path=str(ROOT / 'site/img/og.png'))
            await b.close()
    finally:
        (ROOT / 'site/_og.html').unlink()
asyncio.run(main())
