// Runs in YouTube's page context. Reads video details + stream formats and hands them to the extension.
// Strategy: 1) ask YouTube's own player API for a client that returns direct (un-ciphered) stream URLs,
//           2) fall back to any direct URLs in the web player's response.
(() => {
  const VR = { name: 'ANDROID_VR', id: 28, version: '1.60.19' };
  let lastId = null, busy = false;

  const videoIdFromUrl = () => {
    const u = new URL(location.href);
    return u.searchParams.get('v') || (u.pathname.match(/^\/(?:shorts|live|embed)\/([\w-]{11})/) || [])[1] || null;
  };

  function cfg(k) { try { return window.ytcfg?.get?.(k); } catch { return undefined; } }

  function pickFormats(sd) {
    const all = (sd?.adaptiveFormats || []).filter(f => f.url && !f.drmFamilies);
    const video = all.filter(f => f.mimeType?.startsWith('video/')).map(f => ({
      itag: f.itag, url: f.url, mime: f.mimeType.split(';')[0], codecs: (f.mimeType.match(/codecs="([^"]+)"/) || [])[1] || '',
      height: f.height || 0, width: f.width || 0, fps: f.fps || 0, bitrate: f.averageBitrate || f.bitrate || 0,
      size: Number(f.contentLength) || null, label: f.qualityLabel || (f.height + 'p'), hdr: /HDR/i.test(f.qualityLabel || '')
    }));
    const audio = all.filter(f => f.mimeType?.startsWith('audio/')).map(f => ({
      itag: f.itag, url: f.url, mime: f.mimeType.split(';')[0], codecs: (f.mimeType.match(/codecs="([^"]+)"/) || [])[1] || '',
      bitrate: f.averageBitrate || f.bitrate || 0, size: Number(f.contentLength) || null,
      sampleRate: Number(f.audioSampleRate) || 0, channels: f.audioChannels || 2,
      lang: f.audioTrack?.displayName || '', isDefault: f.audioTrack ? !!f.audioTrack.audioIsDefault : true, drc: !!f.isDrc
    }));
    return { video, audio };
  }

  async function innertube(videoId) {
    const key = cfg('INNERTUBE_API_KEY');
    const visitorData = cfg('VISITOR_DATA') || cfg('INNERTUBE_CONTEXT')?.client?.visitorData;
    const body = {
      context: { client: { clientName: VR.name, clientVersion: VR.version, deviceMake: 'Oculus', deviceModel: 'Quest 3',
        androidSdkVersion: 32, osName: 'Android', osVersion: '12L', hl: 'en', gl: 'US', visitorData } },
      videoId, contentCheckOk: true, racyCheckOk: true
    };
    const r = await fetch(`/youtubei/v1/player?prettyPrint=false${key ? '&key=' + key : ''}`, {
      method: 'POST', credentials: 'omit',
      headers: { 'Content-Type': 'application/json', 'X-YouTube-Client-Name': String(VR.id), 'X-YouTube-Client-Version': VR.version,
        ...(visitorData ? { 'X-Goog-Visitor-Id': visitorData } : {}) },
      body: JSON.stringify(body)
    });
    if (!r.ok) throw new Error('player ' + r.status);
    return r.json();
  }

  function webResponse(videoId) {
    let pr = null;
    try { pr = document.getElementById('movie_player')?.getPlayerResponse?.(); } catch {}
    if (pr?.videoDetails?.videoId !== videoId) pr = window.ytInitialPlayerResponse;
    return pr?.videoDetails?.videoId === videoId ? pr : null;
  }

  async function extract(force) {
    const id = videoIdFromUrl();
    if (!id || busy || (id === lastId && !force)) return;
    busy = true; lastId = id;
    try {
      let web = null;
      for (let i = 0; i < 20 && !(web = webResponse(id)); i++) await new Promise(r => setTimeout(r, 250));
      const vd = web?.videoDetails || {};
      let formats = { video: [], audio: [] }, source = 'none', reason = '';
      try {
        const it = await innertube(id);
        if (it?.playabilityStatus?.status === 'OK') { formats = pickFormats(it.streamingData); source = 'android_vr'; }
        else reason = it?.playabilityStatus?.reason || it?.playabilityStatus?.status || '';
        if (!vd.title && it?.videoDetails) Object.assign(vd, it.videoDetails);
      } catch (e) { reason = e.message; }
      if (!formats.audio.length && web) {
        const f = pickFormats(web.streamingData);
        if (f.audio.length || f.video.length) { formats = f; source = 'web'; }
      }
      const thumbs = vd.thumbnail?.thumbnails || [];
      window.postMessage({
        __snag: 'yt-info',
        data: {
          videoId: id, title: vd.title || document.title.replace(/ - YouTube$/, ''), author: vd.author || '',
          duration: Number(vd.lengthSeconds) || 0, live: !!vd.isLiveContent && !vd.lengthSeconds,
          thumbnail: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`, thumbnailHi: thumbs[thumbs.length - 1]?.url || '',
          pageUrl: location.href, source, reason, ...formats
        }
      }, location.origin);
    } finally { busy = false; }
  }

  window.addEventListener('yt-navigate-finish', () => extract());
  window.addEventListener('message', e => { if (e.source === window && e.data?.__snag === 'yt-refresh') extract(true); });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => extract());
  else extract();
})();
