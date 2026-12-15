"""Extension pages for Edge, Opera, Opera GX and Firefox at 1100x640, drawn from real screenshots of each browser
(browser logos left out). Element ids used by render.py: #dev, #load, #card, #gear, #installfile, #pick, #confirm, #addbtn, #okbtn."""

ICON = 'icon48.png'
DESC = 'Detects and downloads video and audio on the pages you visit. Built by Molla Music Group.'
FONT = "font-family:Inter,'Segoe UI',sans-serif"

SVG = {
    'search': '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l5 5"/></svg>',
    'box': '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="3" y="4" width="18" height="5" rx="1"/><path d="M5 9v10h14V9M10 13h4"/></svg>',
    'pack': '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="3" y="6" width="14" height="13" rx="1"/><path d="M7 6V4h14v13h-4M8 11h4"/></svg>',
    'update': '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M20 12a8 8 0 1 1-2.3-5.7M20 4v5h-5"/></svg>',
    'reload': '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 12a8 8 0 1 1-2.3-5.7M20 4v5h-5"/></svg>',
    'x': '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 5l14 14M19 5L5 19"/></svg>',
    'puzzle': '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M9 4a2 2 0 1 1 4 0v2h4v4h-1a2 2 0 1 0 0 4h1v5H5v-5h1a2 2 0 1 0 0-4H5V6h4z"/></svg>',
    'keyboard': '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="2" y="6" width="20" height="12" rx="1.5"/><path d="M6 10h1M10 10h1M14 10h1M18 10h1M7 14h10"/></svg>',
}

def check(label, fg, line):
    return f'<label style="display:flex;gap:12px;align-items:center;font-size:13.5px;color:{fg};margin-top:10px"><span style="width:15px;height:15px;border:1.5px solid {line};border-radius:3px;display:inline-block"></span>{label}</label>'

# ───────────────────────── Microsoft Edge (edge://extensions) ─────────────────────────
def edge_toggle(on, id_=''):
    idattr = f'id="{id_}"' if id_ else ''
    if on:
        return f'<span {idattr} style="position:relative;display:inline-block;width:40px;height:20px;border-radius:10px;background:#0f6cbd"><i style="position:absolute;top:4px;right:4px;width:12px;height:12px;border-radius:50%;background:#fff"></i></span>'
    return f'<span {idattr} style="position:relative;display:inline-block;width:40px;height:20px;border-radius:10px;border:1px solid #616161;background:#fff;box-sizing:border-box"><i style="position:absolute;top:3px;left:4px;width:12px;height:12px;border-radius:50%;background:#242424"></i></span>'

def edge(dev=False, installed=False):
    blue, line, sub = '#0f6cbd', '#d1d1d1', '#616161'
    link = lambda t: f'<span style="color:{blue};text-decoration:underline;text-underline-offset:3px">{t}</span>'
    actions = (f'<div style="display:flex;gap:24px;font-size:14px;color:#242424">'
               f'<span id="load" style="display:flex;gap:8px;align-items:center;padding:4px 6px">{SVG["box"]}Load unpacked</span>'
               f'<span style="display:flex;gap:8px;align-items:center;padding:4px 6px">{SVG["pack"]}Pack extension</span>'
               f'<span style="display:flex;gap:8px;align-items:center;padding:4px 6px">{SVG["update"]}Update</span></div>') if dev else ''
    if installed:
        body = f'''<div style="font-size:14px;margin:16px 0 10px">From other sources</div>
        <div id="card" style="border:1px solid #e0e0e0;border-radius:6px;background:#fff;padding:14px 16px;display:flex;gap:12px;box-shadow:0 1px 2px rgba(0,0,0,.06)">
          <img src="{ICON}" width="28" height="28" style="border-radius:5px">
          <div style="flex:1;font-size:13px;line-height:1.55"><b style="font-size:13.5px">Snag — Media Downloader</b> <span style="color:{sub}">1.9.0</span>
            <div style="color:{sub}">{DESC}</div><div><b>ID</b> goemppjgbhalphhopakblbijnfpjnfjl</div><div><b>Inspect views</b> {link("service worker")}</div>
            <div style="display:flex;gap:18px;margin-top:6px;color:{blue}"><span>Details</span><span>Remove</span><span>Reload</span></div></div>
          {edge_toggle(True)}</div>
        <div style="font-size:22px;font-weight:600;margin:26px 0 14px">Find new extensions</div>
        <span style="display:inline-block;background:{blue};color:#fff;padding:9px 24px;border-radius:4px;font-size:14px">Get extensions for Microsoft Edge</span>'''
    else:
        body = f'''<div style="color:{sub};font-size:14px;margin:16px 0 14px">You haven't installed any extensions</div>
        <span style="display:inline-block;background:{blue};color:#fff;padding:9px 24px;border-radius:4px;font-size:14px">Get extensions for Microsoft Edge</span>
        <p style="font-size:14px;margin:14px 0 0">Can't find what you're looking for? You can also get extensions from the {link("Chrome Web Store")}.</p>'''
    return f'''<div style="display:flex;height:100%;{FONT};color:#242424;background:#f7f7f7">
      <div style="width:330px;border-right:1px solid {line};padding:30px 26px 0 40px;display:flex;flex-direction:column">
        <div style="font-size:26px;font-weight:600;margin-bottom:18px">Extensions</div>
        <div style="display:flex;gap:10px;align-items:center;border:1px solid {line};background:#fff;border-radius:4px;padding:8px 12px;color:{sub};font-size:14px">{SVG["search"]}Search installed extensions</div>
        <div style="margin-top:14px;display:flex;gap:12px;align-items:center;padding:8px 12px;background:#e6e6e6;border-radius:4px;font-size:14.5px;box-shadow:inset 3px 0 0 {blue}">{SVG["puzzle"]}My extensions</div>
        <div style="display:flex;gap:12px;align-items:center;padding:8px 12px;font-size:14.5px">{SVG["keyboard"]}Keyboard shortcuts</div>
        <div style="border-top:1px solid {line};margin:12px 0;padding-top:12px;font-size:14px">{link("Get extensions for Microsoft Edge")}</div>
        <div style="flex:1"></div>
        <div style="border-top:1px solid {line};padding:14px 0 6px;display:flex;justify-content:space-between;align-items:center;font-size:14.5px">Developer mode {edge_toggle(dev, "dev")}</div>
        <div style="padding:8px 0 24px;display:flex;justify-content:space-between;align-items:center;font-size:14px">
          <span>Allow extensions from other<br>stores. {link("Learn more")}</span>{edge_toggle(False)}</div>
      </div>
      <div style="flex:1;padding:34px 50px">
        <div style="display:flex;gap:20px;align-items:center;margin-bottom:34px">
          <div style="width:118px;height:70px;border-radius:12px;background:linear-gradient(135deg,#e8f1fb,#fdeef0)"></div>
          <div style="font-size:14px;line-height:1.5"><b style="font-size:16px">Personalize your browser with extensions</b><br>Extensions are simple tools that customize your browser experience and offer you more control. {link("Learn more")}</div></div>
        <div style="display:flex;align-items:center;justify-content:space-between"><span style="font-size:22px;font-weight:600">Installed extensions</span>{actions}</div>
        {body}
      </div></div>'''

# ───────────────────────── Opera / Opera GX (opera://extensions) ─────────────────────────
def opera(dev=False, installed=False, gx=False):
    if gx:
        bg, head, fg, sub, line, accent, btnbg, cardbg, chipbg = '#16141c', '#1b1922', '#f4f2f8', '#a9a5b6', '#3a3646', '#fa1e4e', '#2a2733', '#1b1922', '#24212d'
        chip_on_fg = '#fff'
    else:
        bg, head, fg, sub, line, accent, btnbg, cardbg, chipbg = '#eef2f6', '#ffffff', '#1d1d1f', '#5f6368', '#d9dde3', '#0a84ff', '#ffffff', '#ffffff', '#ffffff'
        chip_on_fg = '#fff'
    def toggle(on, id_=''):
        idattr = f'id="{id_}"' if id_ else ''
        trk = accent if on else ('#4a4656' if gx else '#c9ccd1')
        pos = 'right:3px' if on else 'left:3px'
        return f'<span {idattr} style="position:relative;display:inline-block;width:42px;height:22px;border-radius:11px;background:{trk}"><i style="position:absolute;top:3px;{pos};width:16px;height:16px;border-radius:50%;background:#fff"></i></span>'
    box = lambda t, id_='': f'<span {f"id={id_}" if id_ else ""} style="display:inline-block;padding:8px 13px;background:{btnbg};border:1px solid {line};border-radius:3px;font-size:13.5px;color:{fg}">{t}</span>'
    chip = lambda t, on=False: f'<span style="display:inline-block;padding:7px 18px;border-radius:16px;font-size:13.5px;font-weight:600;{"background:"+accent+";color:"+chip_on_fg if on else "background:"+chipbg+";border:1px solid "+line+";color:"+fg}">{t}</span>'
    chips = ['All', 'Updates', 'Under development', 'Enabled', 'Disabled'] if dev else ['All', 'Enabled', 'Disabled']
    devrow = f'<div style="display:flex;gap:8px;margin-bottom:22px">{box("Load unpacked","load")}{box("Pack extension")}<span style="flex:1"></span>{box("Update")}</div>' if dev else ''
    if installed:
        content = f'''<div id="card" style="position:relative;background:{cardbg};border:1px solid {line};border-radius:{2 if gx else 6}px;padding:20px 22px 18px 24px;display:flex;gap:26px">
          <span style="position:absolute;right:14px;top:12px;color:{sub}">{SVG["x"]}</span>
          <img src="{ICON}" width="48" height="48" style="border-radius:9px">
          <div style="flex:1"><b style="font-size:15px">Snag — Media Downloader</b><div style="color:{sub};font-size:13.5px;margin-top:2px">Version 1.9.0</div>
            <div style="font-size:13.5px;margin:12px 0 14px;color:{fg}">{DESC}</div>
            <div style="display:flex;gap:6px;align-items:center">{box("Details")}{box("Disable")}{box("Remove")}<span style="flex:1"></span>
              <span style="color:{sub};margin-right:10px">{SVG["reload"]}</span>{toggle(True)}</div>
            {check("Allow in Incognito", fg, sub)}{check("Allow access to search page results", fg, sub)}</div></div>'''
    else:
        content = f'<p style="color:{sub};font-size:14px;margin:6px 0">No extensions installed yet.</p>'
    navlink = lambda t, strong=False: f'<div style="font-size:14px;margin-bottom:20px;text-decoration:underline;text-underline-offset:3px;color:{fg if strong else sub}">{t}</div>'
    return f'''<div style="height:100%;display:flex;flex-direction:column;{FONT};color:{fg};background:{bg}">
      <div style="height:78px;flex:none;background:{head};border-bottom:1px solid {line};display:flex;align-items:center;padding:0 36px 0 40px">
        <span style="font-size:22px;font-weight:{600 if gx else 500}">Extensions</span><span style="flex:1"></span>
        <span style="display:flex;align-items:center;gap:60px;width:290px;justify-content:space-between;border:1px solid {line};border-radius:18px;padding:8px 16px;font-size:14px;color:{sub};background:{bg if gx else '#fff'}">Search extensions {SVG["search"]}</span>
        <span style="margin:0 12px 0 16px;font-size:14px">Developer mode</span>{toggle(dev, "dev")}</div>
      <div style="display:flex;flex:1;min-height:0">
        <div style="width:250px;flex:none;padding:30px 0 0 40px;{"" if gx else "background:#f6f8fa;border-right:1px solid "+line}">
          {navlink("My extensions" if gx else "Extensions", gx)}{navlink("Keyboard shortcuts")}{navlink("Get more extensions")}</div>
        <div style="flex:1;padding:28px 40px 0 46px;overflow:hidden">{devrow}
          <div style="display:flex;gap:8px;margin-bottom:22px">{"".join(chip(c, c == "All") for c in chips)}</div>{content}</div>
      </div></div>'''

# ───────────────────────── Firefox (about:addons) ─────────────────────────
def firefox(menu=False, installed=False):
    blue, line, sub = '#0a84ff', '#d7d7db', '#4a4a4f'
    def cat(t, sel=False, icon=''):
        return f'<div style="display:flex;gap:14px;align-items:center;padding:10px 0 10px 30px;font-size:17px;{"color:"+blue if sel else "color:#0c0c0d"}">{icon or SVG["puzzle"]}{t}</div>'
    items = ['Check for Updates', 'View Recent Updates', 'Install Add-on From File…', 'Debug Add-ons']
    menu_html = ''
    if menu:
        rows = ''.join(f'<div {"id=installfile" if t.startswith("Install") else ""} style="padding:5px 22px;font-size:14px">{t}</div>' for t in items)
        menu_html = f'''<div style="position:absolute;left:356px;top:70px;width:330px;background:#fff;border:1px solid #b1b1b3;box-shadow:0 4px 12px rgba(0,0,0,.18);padding:4px 0;font-size:14px">
          {rows}<div style="border-top:1px solid #d7d7db;margin:4px 0"></div>
          <div style="padding:5px 22px 5px 6px"><span style="display:inline-block;width:16px">✓</span>Update Add-ons Automatically</div>
          <div style="padding:5px 22px">Reset All Add-ons to Update Automatically</div></div>'''
    if installed:
        body = f'''<div id="card" style="background:#fff;border:1px solid {line};border-radius:4px;padding:16px 18px;display:flex;gap:16px;align-items:center;width:600px">
          <img src="{ICON}" width="40" height="40" style="border-radius:8px">
          <div style="flex:1"><b style="font-size:15px">Snag — Media Downloader</b> <span style="color:{sub};font-size:13px">1.9.0</span>
            <div style="color:{sub};font-size:13px;margin-top:3px">{DESC}</div></div>
          <div style="display:flex;gap:6px">{''.join(f'<span style="padding:6px 12px;border:1px solid #b1b1b3;background:#fbfbfb;border-radius:2px;font-size:13px">{b}</span>' for b in ("Options", "Disable", "Remove"))}</div></div>'''
    else:
        body = f'<div style="background:#fff;border:1px solid {line};border-radius:2px;padding:14px 18px;width:600px;font-size:15px;color:{sub}">You don’t have any add-ons of this type installed</div>'
    return f'''<div style="display:flex;height:100%;{FONT};color:#0c0c0d;background:#f9f9fa;position:relative">
      <div style="width:250px;padding-top:30px">{cat("Get Add-ons")}{cat("Extensions", True)}{cat("Themes")}{cat("Plugins")}</div>
      <div style="flex:1;padding:22px 40px 0 60px">
        <div style="display:flex;gap:14px;align-items:center;margin-bottom:30px">
          <span id="gear" style="display:flex;gap:4px;align-items:center;padding:6px 10px;border:1px solid #b1b1b3;border-radius:2px;background:#fbfbfb;font-size:17px">⚙<span style="font-size:10px">▾</span></span>
          <span style="display:flex;justify-content:space-between;align-items:center;width:340px;border:1px solid #b1b1b3;border-radius:2px;background:#fff;padding:7px 10px;font-size:14px;color:#737373">Search on addons.mozilla.org {SVG["search"]}</span></div>
        {body}</div>{menu_html}</div>'''

def ff_prompt():
    perms = ['Access your data for all websites', 'Download files and read and modify the browser’s download history', 'Display notifications to you', 'Access browser tabs']
    li = ''.join(f'<li style="margin:4px 0">{p}</li>' for p in perms)
    btn = lambda t, id_='', primary=False: f'<span {f"id={id_}" if id_ else ""} style="padding:7px 18px;border-radius:2px;font-size:13.5px;{"background:#0a84ff;color:#fff" if primary else "background:#ededf0;color:#0c0c0d"}">{t}</span>'
    return f'''<div style="width:440px;background:#fff;border:1px solid #b1b1b3;box-shadow:0 6px 20px rgba(0,0,0,.25);padding:18px 20px;{FONT};color:#0c0c0d">
      <div style="display:flex;gap:12px;align-items:center"><img src="{ICON}" width="32" height="32" style="border-radius:7px"><b style="font-size:15px">Add Snag — Media Downloader?</b></div>
      <p style="font-size:13.5px;margin:12px 0 4px">It requires your permission to:</p><ul style="font-size:13.5px;margin:0;padding-left:20px;color:{'#4a4a4f'}">{li}</ul>
      <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:16px">{btn("Cancel")}{btn("Add","addbtn",True)}</div></div>'''

def ff_added():
    return f'''<div style="width:420px;background:#fff;border:1px solid #b1b1b3;box-shadow:0 6px 20px rgba(0,0,0,.25);padding:18px 20px;{FONT};color:#0c0c0d">
      <div style="display:flex;gap:12px;align-items:center"><img src="{ICON}" width="32" height="32" style="border-radius:7px"><b style="font-size:15px">Snag — Media Downloader has been added</b></div>
      <p style="font-size:13.5px;margin:12px 0">Manage your add-ons and themes through the application menu.</p>
      <div style="display:flex;justify-content:flex-end"><span id="okbtn" style="padding:7px 22px;border-radius:2px;font-size:13.5px;background:#0a84ff;color:#fff">Okay</span></div></div>'''

def picker(entry, kind='folder', action='Select Folder'):
    """Generic OS file picker (the real one depends on the operating system)."""
    ico = '📁' if kind == 'folder' else '📦'
    rows = [('📁', 'Desktop'), ('📁', 'Documents'), (ico, entry), ('📄', 'notes.txt')]
    html = ''.join(f'<div {"id=pick" if n == entry else ""} style="padding:8px 14px;font-size:14px;display:flex;gap:10px;{"background:#dbe4ff" if n == entry else ""}"><span>{i}</span>{n}</div>' for i, n in rows)
    b = lambda t, id_='', fill=False: f'<span {f"id={id_}" if id_ else ""} style="display:inline-block;padding:7px 16px;border-radius:6px;font-size:14px;font-weight:600;{"background:#3F57F7;color:#fff" if fill else "border:1px solid #1d1d1f;color:#1d1d1f"}">{t}</span>'
    return f'''<div style="width:460px;background:#fff;border-radius:10px;box-shadow:0 10px 30px rgba(0,0,0,.35);{FONT};color:#1d1d1f;overflow:hidden">
      <div style="padding:12px 16px;font-weight:600;border-bottom:1px solid #e5e5e5">{"Select the extension directory" if kind == "folder" else "Select a file"} · Downloads</div>
      <div style="padding:6px 0">{html}</div>
      <div style="display:flex;justify-content:flex-end;gap:10px;padding:12px 16px;border-top:1px solid #e5e5e5">{b("Cancel")}{b(action,"confirm",True)}</div></div>'''
