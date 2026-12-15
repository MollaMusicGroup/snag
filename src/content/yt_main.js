/*! Snag — Media Downloader · © 2026 Molla Music Group. All rights reserved. Built by Molla Music Group. */
// Runs in YouTube's page context. Reads video details + stream formats and hands them to the extension.
// Strategy: 1) ask YouTube's own player API for a client that returns direct (un-ciphered) stream URLs,
//           2) fall back to any direct URLs in the web player's response.
(() => {
  let lastId = null, busy = false;

  const videoIdFromUrl = () => {
    const u = new URL(location.href);
    return u.searchParams.get('v') || (u.pathname.match(/^\/(?:shorts|live|embed)\/([\w-]{11})/) || [])[1] || null;
  };

  function cfg(k) { try { return window.ytcfg?.get?.(k); } catch { return undefined; } }

  // Parse adaptive formats. Direct `url`, or `signatureCipher` (s/sp/url) that needs yt-dlp's JS challenge solver.
  function pickFormats(sd) {
    const out = { video: [], audio: [] };
    for (const f of sd?.adaptiveFormats || []) {
      if (f.drmFamilies) continue;
      let url = f.url, s = null, sp = null;
      if (!url && f.signatureCipher) {
        const sc = new URLSearchParams(f.signatureCipher);
        url = sc.get('url'); s = sc.get('s'); sp = sc.get('sp') || 'signature';
      }
      if (!url) continue; // SABR-only format
      const n = new URL(url).searchParams.get('n');
      const base = { itag: f.itag, url, s, sp, n, mime: f.mimeType.split(';')[0], codecs: (f.mimeType.match(/codecs="([^"]+)"/) || [])[1] || '',
        bitrate: f.averageBitrate || f.bitrate || 0, size: Number(f.contentLength) || null };
      if (f.mimeType?.startsWith('video/')) out.video.push({ ...base,
        height: f.height || 0, width: f.width || 0, fps: f.fps || 0, label: f.qualityLabel || (f.height + 'p'), hdr: /HDR/i.test(f.qualityLabel || '') });
      else if (f.mimeType?.startsWith('audio/')) out.audio.push({ ...base,
        sampleRate: Number(f.audioSampleRate) || 0, channels: f.audioChannels || 2,
        lang: f.audioTrack?.displayName || '', isDefault: f.audioTrack ? !!f.audioTrack.audioIsDefault : true, drc: !!f.isDrc });
    }
    return out;
  }

  // Same client set yt-dlp uses (2026.12): signed in → tv_downgraded (+cookies); otherwise visionos, tv_samsung.
  const CLIENTS = {
    tv_downgraded: { name: 'TVHTML5', id: 7, version: '5.20260707', cookies: true, player: 'player_ias_tcl.vflset/en_US/base.js',
      client: { userAgent: 'Mozilla/5.0 (ChromiumStylePlatform) Cobalt/Version' } },
    visionos: { name: 'VISIONOS', id: 101, version: '1.02', cookies: false, player: null,
      client: { deviceMake: 'Apple', deviceModel: 'RealityDevice17,1', osName: 'visionOS', osVersion: '26.5.23O471',
        userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 15_7_3) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15' } },
    tv_samsung: { name: 'TVHTML5', id: 7, version: '5.20260707', cookies: false, player: 'tv-player-ias.vflset/tv-player-ias.js',
      client: { deviceMake: 'Samsung', deviceModel: 'UKS9800', osName: 'Tizen', osVersion: '2.4.0',
        userAgent: 'Mozilla/5.0 (SMART-TV; Linux; Tizen 2.4.0) AppleWebKit/538.1 (KHTML, like Gecko) Version/2.4.0 TV Safari/538.1' } }
  };

  const readCookie = name => (document.cookie.match(new RegExp('(?:^|;\\s*)' + name.replace(/[-[\]]/g, '\\$&') + '=([^;]+)')) || [])[1];
  const loggedIn = () => !!(cfg('LOGGED_IN') || readCookie('SAPISID') || readCookie('__Secure-3PAPISID'));

  // yt-dlp _get_sid_authorization_header: SAPISIDHASH + SAPISID1PHASH + SAPISID3PHASH, optional "u" (user session id)
  async function sidAuthorization(origin) {
    const sapisid = readCookie('SAPISID') || readCookie('__Secure-3PAPISID');
    const p1 = readCookie('__Secure-1PAPISID'), p3 = readCookie('__Secure-3PAPISID');
    const userSession = cfg('USER_SESSION_ID') || (cfg('DATASYNC_ID') || '').split('||')[0] || null;
    const ts = String(Math.round(Date.now() / 1000));
    const make = async (scheme, sid) => {
      const parts = [...(userSession ? [userSession] : []), ts, sid, origin];
      const buf = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(parts.join(' ')));
      const hex = [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
      return `${scheme} ${[ts, hex, ...(userSession ? ['u'] : [])].join('_')}`;
    };
    const out = [];
    for (const [scheme, sid] of [['SAPISIDHASH', sapisid], ['SAPISID1PHASH', p1], ['SAPISID3PHASH', p3]]) if (sid) out.push(await make(scheme, sid));
    return out.join(' ') || null;
  }

  function playerId() {
    const u = cfg('PLAYER_JS_URL') || cfg('WEB_PLAYER_CONTEXT_CONFIGS')?.WEB_PLAYER_CONTEXT_CONFIG_ID_KEVLAR_WATCH?.jsUrl
      || document.querySelector('script[src*="/s/player/"]')?.src || '';
    return (u.match(/\/s\/player\/([a-fA-F0-9]{8,})\//) || [])[1] || null;
  }
  const stsCache = new Map();
  async function signatureTimestamp(playerUrl) {
    if (!stsCache.has(playerUrl)) stsCache.set(playerUrl, (async () => {
      const r = await fetch(playerUrl);
      if (!r.ok) throw new Error('player JS ' + r.status);
      const m = (await r.text()).match(/(?:signatureTimestamp|sts)\s*:\s*([0-9]{5,8})/);
      if (!m) throw new Error('no signatureTimestamp in player');
      return Number(m[1]);
    })());
    return stsCache.get(playerUrl);
  }

  async function innertube(videoId, tag) {
    const c = CLIENTS[tag];
    const key = cfg('INNERTUBE_API_KEY');
    const visitorData = cfg('VISITOR_DATA') || cfg('INNERTUBE_CONTEXT')?.client?.visitorData;
    let playerUrl = null, sts;
    if (c.player) {
      const pid = playerId();
      if (!pid) throw new Error('player id not found');
      playerUrl = `${location.origin}/s/player/${pid}/${c.player}`;
      sts = await signatureTimestamp(playerUrl);
    }
    const body = {
      context: { client: { clientName: c.name, clientVersion: c.version, hl: 'en', gl: 'US', ...c.client, ...(visitorData ? { visitorData } : {}) } },
      videoId,
      playbackContext: { contentPlaybackContext: { html5Preference: 'HTML5_PREF_WANTS', ...(sts ? { signatureTimestamp: sts } : {}) } },
      contentCheckOk: true, racyCheckOk: true
    };
    const headers = { 'Content-Type': 'application/json', 'X-YouTube-Client-Name': String(c.id), 'X-YouTube-Client-Version': c.version,
      ...(visitorData ? { 'X-Goog-Visitor-Id': visitorData } : {}) };
    if (c.cookies) {
      const auth = await sidAuthorization(location.origin);
      if (!auth) throw new Error('not signed in');
      headers.Authorization = auth; headers['X-Origin'] = location.origin;
      const delegated = cfg('DELEGATED_SESSION_ID');
      const idx = cfg('SESSION_INDEX');
      if (delegated) headers['X-Goog-PageId'] = delegated;
      if (delegated || idx != null) headers['X-Goog-AuthUser'] = String(idx ?? 0);
      if (cfg('LOGGED_IN')) headers['X-Youtube-Bootstrap-Logged-In'] = 'true';
    }
    // snag_client lets the extension give this request the client's User-Agent (browsers can't set it from JS)
    const r = await fetch(`/youtubei/v1/player?prettyPrint=false${key ? '&key=' + key : ''}&snag_client=${tag}`, {
      method: 'POST', credentials: c.cookies ? 'include' : 'omit', headers, body: JSON.stringify(body)
    });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return { res: await r.json(), playerUrl };
  }

  function webResponse(videoId) {
    let pr = null;
    try { pr = document.getElementById('movie_player')?.getPlayerResponse?.(); } catch {}
    if (pr?.videoDetails?.videoId !== videoId) pr = window.ytInitialPlayerResponse;
    return pr?.videoDetails?.videoId === videoId ? pr : null;
  }

  // Everything Snag needs for one video. `web` is the page's own player response when available.
  async function collect(id, web) {
    const vd = { ...(web?.videoDetails || {}) };
    let source = 'none', hlsUrl = null;
    const attempts = [], candidates = [];
    let candidatesCaptions = null, mfAlt = null;
    // ask every client at once (sequential lookups made switching videos slow); keep yt-dlp's preference order for the results
    const order = loggedIn() ? ['tv_downgraded', 'visionos', 'tv_samsung'] : ['visionos', 'tv_samsung'];
    const answers = await Promise.all(order.map(tag => innertube(id, tag).then(r => ({ tag, ...r }), e => ({ tag, error: e }))));
    for (const { tag, res: it, playerUrl: pu, error } of answers) {
      if (error) { attempts.push(`${tag}: ${error.message}`); continue; }
      const st = it?.playabilityStatus;
      if (!vd.title && it?.videoDetails) Object.assign(vd, it.videoDetails);
      if (!candidatesCaptions && it?.captions) candidatesCaptions = it.captions;
      if (!mfAlt && it?.microformat) mfAlt = it.microformat.playerMicroformatRenderer;
      if (st?.status !== 'OK') { attempts.push(`${tag}: ${st?.reason || st?.status || 'no answer'}`); continue; }
      const f = pickFormats(it.streamingData);
      if (f.audio.length || f.video.length) {
        let pl = pu;
        if (!pl && [...f.video, ...f.audio].some(x => x.n || x.s)) { const pid = playerId(); if (pid) pl = `${location.origin}/s/player/${pid}/player_ias.vflset/en_US/base.js`; }
        candidates.push({ source: tag, playerUrl: pl, ...f });
        continue;
      }
      if (!hlsUrl && it.streamingData?.hlsManifestUrl && !new URL(it.streamingData.hlsManifestUrl).pathname.includes('/n/')) {
        hlsUrl = it.streamingData.hlsManifestUrl; source = tag + ' (HLS)'; continue;
      }
      attempts.push(`${tag}: only SABR streams`);
    }
    if (!candidates.length && !hlsUrl && web?.streamingData?.hlsManifestUrl) { hlsUrl = web.streamingData.hlsManifestUrl; source = 'web (HLS)'; }
    if (!candidates.length && web) {
      const f = pickFormats(web.streamingData);
      if (f.audio.length || f.video.length) candidates.push({ source: 'web', playerUrl: null, ...f });
    }
    const thumbs = vd.thumbnail?.thumbnails || [];
    const mf = web?.microformat?.playerMicroformatRenderer || mfAlt || {};
    const capTracks = (web?.captions || candidatesCaptions)?.playerCaptionsTracklistRenderer?.captionTracks || [];
    return {
      videoId: id, title: vd.title || (web ? document.title.replace(/ - YouTube$/, '') : id), author: vd.author || '',
      duration: Number(vd.lengthSeconds) || 0, live: !!vd.isLiveContent && !vd.lengthSeconds,
      thumbnail: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`, thumbnailHi: thumbs[thumbs.length - 1]?.url || '',
      pageUrl: web ? location.href : `${location.origin}/watch?v=${id}`, source, reason: attempts.join(' · '), hlsUrl, candidates, video: [], audio: [],
      publishDate: mf.publishDate || mf.uploadDate || '',
      captions: capTracks.map(t => ({ url: t.baseUrl, lang: t.languageCode, name: t.name?.simpleText || t.name?.runs?.map(r => r.text).join('') || t.languageCode, auto: t.kind === 'asr' })),
      description: vd.shortDescription || mf.description?.simpleText || ''
    };
  }

  async function extract(force) {
    const id = videoIdFromUrl();
    if (!id) { if (lastId) { lastId = null; window.postMessage({ __snag: 'yt-clear' }, location.origin); } return; }
    if (busy || (id === lastId && !force)) return;
    busy = true; lastId = id;
    try {
      let web = null;
      for (let i = 0; i < 4 && !(web = webResponse(id)); i++) await new Promise(r => setTimeout(r, 250));
      const data = await Promise.race([collect(id, web), new Promise((_, rej) => setTimeout(() => rej(new Error('lookup timed out')), 60000))]);
      window.postMessage({ __snag: 'yt-info', data }, location.origin);
    } catch (e) { lastId = null; } finally {
      busy = false;
      if (videoIdFromUrl() !== id) extract();   // user moved on while we were busy
    }
  }

  /* ───── playlists and channels ───── */

  function listInfo() {
    const u = new URL(location.href);
    const list = u.searchParams.get('list');
    if (list && !/^(RD|WL$|LL$)/.test(list)) return { kind: 'playlist', listId: list };   // skip auto-mixes / watch later / likes
    if (/^\/(@[^/]+|channel\/UC[\w-]+|c\/[^/]+|user\/[^/]+)/.test(u.pathname)) {
      const d = window.ytInitialData;
      const cid = d?.metadata?.channelMetadataRenderer?.externalId || document.querySelector('meta[itemprop="identifier"], meta[itemprop="channelId"]')?.content;
      if (cid?.startsWith('UC')) return { kind: 'channel', listId: 'UU' + cid.slice(2), channelId: cid, title: d?.metadata?.channelMetadataRenderer?.title || '' };
    }
    return null;
  }

  function* walk(o) { if (o && typeof o === 'object') { yield o; for (const k in o) yield* walk(o[k]); } }
  const txt = t => t?.simpleText || t?.runs?.map(r => r.text).join('') || t?.content || '';

  function parseVideos(data) {
    const out = [];
    let cont = null;
    for (const o of walk(data)) {
      if (o.playlistVideoRenderer?.videoId) {
        const r = o.playlistVideoRenderer;
        if (r.isPlayable === false) continue;
        out.push({ videoId: r.videoId, title: txt(r.title), author: txt(r.shortBylineText), duration: Number(r.lengthSeconds) || 0 });
      } else if (o.lockupViewModel?.contentId && o.lockupViewModel.contentType === 'LOCKUP_CONTENT_TYPE_VIDEO') {
        const m = o.lockupViewModel.metadata?.lockupMetadataViewModel;
        out.push({ videoId: o.lockupViewModel.contentId, title: txt(m?.title), author: '', duration: 0 });
      } else if (o.continuationCommand?.token && !cont) cont = o.continuationCommand.token;
    }
    return { videos: out, cont };
  }

  async function browse(body) {
    const key = cfg('INNERTUBE_API_KEY');
    const context = cfg('INNERTUBE_CONTEXT') || { client: { clientName: 'WEB', clientVersion: cfg('INNERTUBE_CLIENT_VERSION') || '2.20260708.00.00', hl: 'en' } };
    const headers = { 'Content-Type': 'application/json', 'X-YouTube-Client-Name': '1', 'X-YouTube-Client-Version': context.client.clientVersion };
    const auth = loggedIn() ? await sidAuthorization(location.origin) : null;
    if (auth) { headers.Authorization = auth; headers['X-Origin'] = location.origin; if (cfg('SESSION_INDEX') != null) headers['X-Goog-AuthUser'] = String(cfg('SESSION_INDEX')); }
    const r = await fetch(`/youtubei/v1/browse?prettyPrint=false${key ? '&key=' + key : ''}`, { method: 'POST', credentials: 'include', headers, body: JSON.stringify({ context, ...body }) });
    if (!r.ok) throw new Error('browse HTTP ' + r.status);
    return r.json();
  }

  async function listVideos(listId, limit = 2000) {
    let res = await browse({ browseId: 'VL' + listId });
    const title = txt(res?.header?.playlistHeaderRenderer?.title) || res?.metadata?.playlistMetadataRenderer?.title
      || txt([...walk(res?.header)].find(o => o.dynamicTextViewModel)?.dynamicTextViewModel?.text) || '';
    const seen = new Set(), videos = [];
    for (let page = 0; page < 60 && res; page++) {
      const { videos: v, cont } = parseVideos(page === 0 ? (res.contents || res) : (res.onResponseReceivedActions || res));
      for (const x of v) if (!seen.has(x.videoId)) { seen.add(x.videoId); videos.push(x); }
      if (!cont || videos.length >= limit) break;
      res = await browse({ continuation: cont });
    }
    return { title, videos };
  }

  function announceList() {
    const li = listInfo();
    if (!li) { window.postMessage({ __snag: 'yt-list-available', data: null }, location.origin); return; }
    const d = window.ytInitialData;
    const t = li.title || txt(d?.header?.playlistHeaderRenderer?.title) || d?.metadata?.playlistMetadataRenderer?.title || document.title.replace(/ - YouTube$/, '');
    window.postMessage({ __snag: 'yt-list-available', data: { ...li, title: t, pageUrl: location.href } }, location.origin);
  }

  window.addEventListener('message', async e => {
    if (e.source !== window) return;
    const m = e.data || {};
    if (m.__snag === 'yt-resolve') {
      let data; try { data = await collect(m.videoId, null); } catch (err) { data = { error: err.message }; }
      window.postMessage({ __snag: 'yt-resolved', reqId: m.reqId, data }, location.origin);
    } else if (m.__snag === 'yt-list-load') {
      let data; try { data = await listVideos(m.listId); } catch (err) { data = { error: err.message }; }
      window.postMessage({ __snag: 'yt-list-loaded', reqId: m.reqId, data }, location.origin);
    }
  });

  window.addEventListener('yt-navigate-finish', () => { extract(); setTimeout(announceList, 500); });
  window.addEventListener('message', e => { if (e.source === window && e.data?.__snag === 'yt-refresh') extract(true); });
  let lastHref = location.href;
  setInterval(() => {
    if (location.href === lastHref) return;
    lastHref = location.href;
    setTimeout(() => { extract(); announceList(); }, 300);
  }, 700);
  const boot = () => { extract(); setTimeout(announceList, 800); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
