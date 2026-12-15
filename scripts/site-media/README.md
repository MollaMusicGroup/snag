# Website media

Real recordings and screenshots of Snag for `site/img/`. Demo pages in `demo/` (titles and cover art are made up).

```sh
node scripts/build.mjs chrome                      # the extension being recorded
python3 scripts/site-media/make_thumbs.py          # cover art for the demo pages (only if changed)
python3 scripts/site-media/slow_server.py &        # serves demo/ on :8798, slowing stream segments
python3 scripts/site-media/record_demo.py          # → site/img/demo.mp4, demo.webm, demo-poster.png
(cd scripts/site-media/demo && python3 -m http.server 8799 &)
python3 scripts/site-media/cap_site.py             # → site/img/panel-*.png (crop the bottom white space afterwards)
```

Needs Playwright for Python, Chrome for Testing (`CHROME=/path/to/chrome`), ffmpeg with libx264 and libvpx, and copies of `tests/fixtures/clip.mp4`, `song.ogg` and `hls/` in `demo/` (not committed twice: `cp -r tests/fixtures/{clip.mp4,song.ogg,hls} scripts/site-media/demo/`).

## Share image

`og.html` is the picture link previews show (WhatsApp, Discord, X, Slack…): the home page hero without its buttons. Render it to `site/img/og.png` with the site served on :8765: `(cd site && python3 -m http.server 8765) & python3 scripts/site-media/make_og.py`. The page tags add `?v=<version>` to its URL so apps fetch the new picture after each release.
