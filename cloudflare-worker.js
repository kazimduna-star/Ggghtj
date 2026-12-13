// MB UNIVERSE — Free Cloudflare Worker Relay for Ad-Free VIP Playback on GitHub Pages
// Deploy in 1 minute: Cloudflare Dashboard -> Workers & Pages -> Create Worker -> Paste & Deploy
// Free tier: 100,000 requests/day (zero sleep, fast edge HTTPS).

const KODIK_PUBLIC_TOKEN = '447d179e875efe44217f20d1ee2146be';

function isAllowedOrigin(origin) {
  if (!origin) return false;
  try {
    const parsed = new URL(origin);
    const host = parsed.hostname.toLowerCase();
    if (host === 'localhost' || host === '127.0.0.1') {
      return parsed.protocol === 'http:' || parsed.protocol === 'https:';
    }
    return (
      parsed.protocol === 'https:' &&
      (host.endsWith('.github.io') || host.endsWith('.pages.dev') || host.endsWith('.workers.dev'))
    );
  } catch {
    return false;
  }
}

function buildCorsHeaders(request) {
  const origin = request.headers.get('Origin') || '';
  const headers = {
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Requested-With',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
  if (isAllowedOrigin(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
  } else {
    headers['Access-Control-Allow-Origin'] = '*';
  }
  return headers;
}

function jsonResponse(data, status = 200, request) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...buildCorsHeaders(request),
    },
  });
}

function isAllowedKodikMediaUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    const host = parsed.hostname.toLowerCase();
    return (
      host === 'solodcdn.com' ||
      host.endsWith('.solodcdn.com') ||
      host === 'kodik-cdn.com' ||
      host.endsWith('.kodik-cdn.com')
    );
  } catch {
    return false;
  }
}

function isDirectCorsMediaHost(rawUrl) {
  try {
    const host = new URL(rawUrl).hostname.toLowerCase();
    return host === 'solodcdn.com' || host.endsWith('.solodcdn.com');
  } catch {
    return false;
  }
}

function decodeKodikLink(encoded) {
  if (!encoded || typeof encoded !== 'string') return undefined;
  const trimmed = encoded.trim();
  if (!trimmed) return undefined;
  let decoded = trimmed;
  if (!trimmed.includes('//')) {
    try {
      const shifted = trimmed.replace(/[a-zA-Z]/g, (ch) => {
        const code = ch.charCodeAt(0) + 18;
        return String.fromCharCode((ch <= 'Z' ? 90 : 122) >= code ? code : code - 26);
      });
      decoded = atob(shifted);
    } catch {
      return undefined;
    }
  }
  if (decoded.startsWith('//')) return `https:${decoded}`;
  if (decoded.startsWith('http://')) return decoded.replace(/^http:\/\//i, 'https://');
  return decoded.startsWith('https://') ? decoded : undefined;
}

function extractHtmlAttr(tag, attrName) {
  const m = tag.match(new RegExp(`${attrName}=["']([^"']*)["']`, 'i'));
  return m ? m[1] : '';
}

function decodeHtmlEntities(str) {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

function parseKodikTimeToSec(t) {
  const parts = t
    .trim()
    .split(':')
    .map((n) => parseInt(n, 10));
  if (parts.some((n) => Number.isNaN(n))) return 0;
  if (parts.length === 1) return parts[0];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return 0;
}

function parseKodikSkipRanges(rawSkipStr) {
  if (!rawSkipStr) return {};
  const ranges = [];
  for (const seg of rawSkipStr.split(',')) {
    const clean = seg.replace(/^\[[^\]]+\]/, '').trim();
    const parts = clean.split('-');
    if (parts.length !== 2) continue;
    const start = parseKodikTimeToSec(parts[0]);
    const stop = parseKodikTimeToSec(parts[1]);
    if (stop > start) ranges.push({ start, stop });
  }
  const out = {};
  if (ranges[0] && ranges[0].start <= 360) out.opening = ranges[0];
  if (ranges.length > 1) out.ending = ranges[ranges.length - 1];
  return out;
}

async function resolvePlayerUrl(shikimoriId, title) {
  if (shikimoriId && /^\d+$/.test(shikimoriId)) {
    try {
      const apiUrl = `https://kodik-api.com/get-player?token=${KODIK_PUBLIC_TOKEN}&shikimoriID=${encodeURIComponent(
        shikimoriId
      )}&url=https://shikimori.one`;
      const res = await fetch(apiUrl);
      if (res.ok) {
        const data = await res.json();
        if (data?.found && data?.link) {
          return data.link.startsWith('http') ? data.link : `https:${data.link}`;
        }
      }
    } catch {
      // fall through
    }
  }
  return shikimoriId
    ? `https://kodikplayer.com/find-player?shikimoriID=${encodeURIComponent(shikimoriId)}`
    : `https://kodikplayer.com/find-player?title=${encodeURIComponent(title || 'Anime')}`;
}

async function parseKodikPage(pageUrl) {
  const normalizedUrl = pageUrl.startsWith('//') ? `https:${pageUrl}` : pageUrl;
  const res = await fetch(normalizedUrl, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      Referer: 'https://shikimori.one/',
    },
  });
  if (!res.ok) return null;
  const html = await res.text();

  const getVar = (name) => {
    const m = html.match(new RegExp(`var\\s+${name}\\s*=\\s*["']([^"']+)["']`));
    return m ? m[1] : '';
  };

  const vType = html.match(/vInfo\.type\s*=\s*'([^']+)'/)?.[1] || '';
  const vHash = html.match(/vInfo\.hash\s*=\s*'([^']+)'/)?.[1] || '';
  const vId = html.match(/vInfo\.id\s*=\s*'([^']+)'/)?.[1] || '';
  if (!vType || !vHash || !vId) return null;

  const activeTranslationId = getVar('translationId') || '';
  const activeTranslationTitle = decodeHtmlEntities(getVar('translationTitle') || 'Озвучка');
  const rawSkip = html.match(/parseSkipButton\("([^"]+)"/)?.[1] || '';
  const skipParsed = parseKodikSkipRanges(rawSkip);

  const translationsMap = new Map();
  const transBoxMatch = html.match(
    /<div class="(?:serial|movie)-translations-box">[\s\S]*?<select[^>]*>([\s\S]*?)<\/select>/i
  );
  if (transBoxMatch) {
    const optTags = transBoxMatch[1].match(/<option\b[^>]*>/gi) || [];
    for (const tag of optTags) {
      const id = extractHtmlAttr(tag, 'data-id') || extractHtmlAttr(tag, 'value');
      const mediaId = extractHtmlAttr(tag, 'data-media-id');
      const mediaHash = extractHtmlAttr(tag, 'data-media-hash');
      const mediaType = extractHtmlAttr(tag, 'data-media-type') || 'serial';
      const title = decodeHtmlEntities(extractHtmlAttr(tag, 'data-title') || `Озвучка ${id}`);
      const episodesCount = parseInt(extractHtmlAttr(tag, 'data-episode-count') || '1', 10) || 1;
      const tType = extractHtmlAttr(tag, 'data-translation-type');
      if (id && mediaId && mediaHash && !translationsMap.has(id)) {
        translationsMap.set(id, {
          id,
          title,
          mediaId,
          mediaHash,
          mediaType,
          episodesCount,
          isSubtitles: tType === 'subtitles' || /субтитр|subtitles/i.test(title),
        });
      }
    }
  }

  if (translationsMap.size === 0 && activeTranslationId) {
    const urlParts = normalizedUrl.match(/\/(serial|video)\/(\d+)\/([a-f0-9]+)/i);
    if (urlParts) {
      translationsMap.set(activeTranslationId, {
        id: activeTranslationId,
        title: activeTranslationTitle,
        mediaType: urlParts[1],
        mediaId: urlParts[2],
        mediaHash: urlParts[3],
        episodesCount: 1,
        isSubtitles: /субтитр|subtitles/i.test(activeTranslationTitle),
      });
    }
  }

  const episodesMap = new Map();
  const seriesBoxMatch = html.match(
    /<div class="serial-series-box">[\s\S]*?<select[^>]*>([\s\S]*?)<\/select>/i
  );
  if (seriesBoxMatch) {
    const epTags = seriesBoxMatch[1].match(/<option\b[^>]*>/gi) || [];
    for (const tag of epTags) {
      const epNum = parseInt(extractHtmlAttr(tag, 'value'), 10);
      const epId = extractHtmlAttr(tag, 'data-id');
      const epHash = extractHtmlAttr(tag, 'data-hash');
      const epTitle = decodeHtmlEntities(extractHtmlAttr(tag, 'data-title') || `Серия ${epNum}`);
      if (epNum >= 1 && epId && epHash && !episodesMap.has(epNum)) {
        episodesMap.set(epNum, {
          number: epNum,
          id: epId,
          hash: epHash,
          title: epTitle || `Серия ${epNum}`,
        });
      }
    }
  }

  if (episodesMap.size === 0) {
    episodesMap.set(1, {
      number: 1,
      id: vId,
      hash: vHash,
      title: vType === 'video' ? 'Полный фильм' : 'Серия 1',
    });
  }

  return {
    pageUrl: normalizedUrl,
    domain: getVar('domain') || 'shikimori.one',
    d_sign: getVar('d_sign'),
    pd: getVar('pd') || 'kodikplayer.com',
    pd_sign: getVar('pd_sign'),
    ref: getVar('ref') || 'https://shikimori.one/',
    ref_sign: getVar('ref_sign'),
    vType,
    vId,
    vHash,
    activeTranslationId,
    skipOpening: skipParsed.opening,
    skipEnding: skipParsed.ending,
    translations: Array.from(translationsMap.values()),
    episodes: Array.from(episodesMap.values()).sort((a, b) => a.number - b.number),
  };
}

async function fetchCleanStreams(pageMeta, itemType, itemId, itemHash, workerOrigin) {
  const form = new URLSearchParams({
    d: pageMeta.domain,
    d_sign: pageMeta.d_sign,
    pd: pageMeta.pd,
    pd_sign: pageMeta.pd_sign,
    ref: pageMeta.ref,
    ref_sign: pageMeta.ref_sign,
    bad_user: 'false',
    cdn_is_working: 'true',
    type: itemType,
    id: itemId,
    hash: itemHash,
  });

  const ftorRes = await fetch('https://kodikplayer.com/ftor', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
      'X-Requested-With': 'XMLHttpRequest',
      Referer: pageMeta.pageUrl,
      Origin: 'https://kodikplayer.com',
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
    },
    body: form.toString(),
  });
  if (!ftorRes.ok) return null;

  const ftor = await ftorRes.json();
  const links = ftor?.links || {};
  const raw720 = decodeKodikLink(links['720']?.[0]?.src);
  const raw480 = decodeKodikLink(links['480']?.[0]?.src);
  const raw360 = decodeKodikLink(links['360']?.[0]?.src);

  const toPlayable = (raw) => {
    if (!raw || !isAllowedKodikMediaUrl(raw)) return undefined;
    if (isDirectCorsMediaHost(raw)) return raw;
    return `${workerOrigin}/api/player/hls?u=${encodeURIComponent(raw)}`;
  };

  return {
    hls_720: toPlayable(raw720),
    hls_480: toPlayable(raw480),
    hls_360: toPlayable(raw360),
  };
}

export default {
  async fetch(request) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: buildCorsHeaders(request) });
    }

    const url = new URL(request.url);
    const path = url.pathname;
    const workerOrigin = url.origin;

    if (path === '/' || path === '/api/health') {
      return jsonResponse(
        { status: 'ok', mode: 'worker', brand: 'MB UNIVERSE', adFreeReady: true },
        200,
        request
      );
    }

    if (path === '/api/player/hls') {
      const targetUrl = (url.searchParams.get('u') || '').trim();
      if (!isAllowedKodikMediaUrl(targetUrl)) {
        return new Response('Forbidden media host', { status: 403, headers: buildCorsHeaders(request) });
      }
      const upstream = await fetch(targetUrl, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
          Referer: 'https://kodikplayer.com/',
        },
      });
      if (!upstream.ok) {
        return new Response('Stream unavailable', { status: 502, headers: buildCorsHeaders(request) });
      }
      const rawText = await upstream.text();
      const rewritten = rawText
        .split(/\r?\n/)
        .map((line) => {
          const trimmed = line.trim();
          if (!trimmed) return line;
          if (trimmed.startsWith('#')) {
            return line.replace(/URI="([^"]+)"/g, (_m, relUri) => {
              try {
                const abs = new URL(relUri, targetUrl).toString();
                if (!isAllowedKodikMediaUrl(abs)) return `URI="${relUri}"`;
                const route = /\.m3u8(\?|$)/i.test(abs) ? '/api/player/hls' : '/api/player/seg';
                return `URI="${workerOrigin}${route}?u=${encodeURIComponent(abs)}"`;
              } catch {
                return `URI="${relUri}"`;
              }
            });
          }
          try {
            const abs = new URL(trimmed, targetUrl).toString();
            if (!isAllowedKodikMediaUrl(abs)) return line;
            const route = /\.m3u8(\?|$)/i.test(abs) ? '/api/player/hls' : '/api/player/seg';
            return `${workerOrigin}${route}?u=${encodeURIComponent(abs)}`;
          } catch {
            return line;
          }
        })
        .join('\n');

      return new Response(rewritten, {
        status: 200,
        headers: {
          'Content-Type': 'application/vnd.apple.mpegurl; charset=utf-8',
          'Cache-Control': 'private, max-age=300',
          ...buildCorsHeaders(request),
        },
      });
    }

    if (path === '/api/player/seg') {
      const targetUrl = (url.searchParams.get('u') || '').trim();
      if (!isAllowedKodikMediaUrl(targetUrl)) {
        return new Response('Forbidden media host', { status: 403, headers: buildCorsHeaders(request) });
      }
      const upstream = await fetch(targetUrl, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
          Referer: 'https://kodikplayer.com/',
        },
      });
      if (!upstream.ok || !upstream.body) {
        return new Response('Segment unavailable', { status: 502, headers: buildCorsHeaders(request) });
      }
      return new Response(upstream.body, {
        status: 200,
        headers: {
          'Content-Type': upstream.headers.get('content-type') || 'video/mp2t',
          'Cache-Control': 'private, max-age=3600',
          ...buildCorsHeaders(request),
        },
      });
    }

    if (path === '/api/player/resolve') {
      const shikimoriId = (url.searchParams.get('shikimoriId') || '').trim();
      const title = (url.searchParams.get('title') || 'Аниме').trim();
      const episodeNum = Math.max(1, parseInt(url.searchParams.get('episode') || '1', 10) || 1);
      const isVip = url.searchParams.get('vip') === '1' || url.searchParams.get('vip') === 'true';

      const reqMediaId = (url.searchParams.get('translationMediaId') || '').trim();
      const reqMediaHash = (url.searchParams.get('translationMediaHash') || '').trim();
      const reqMediaType = /^(serial|video)$/i.test(url.searchParams.get('translationMediaType') || '')
        ? url.searchParams.get('translationMediaType').toLowerCase()
        : 'serial';

      const kodikUrl =
        /^\d+$/.test(reqMediaId) && /^[a-f0-9]+$/i.test(reqMediaHash)
          ? `https://kodikplayer.com/${reqMediaType}/${reqMediaId}/${reqMediaHash}/720p`
          : await resolvePlayerUrl(shikimoriId, title);

      const pageMeta =
        kodikUrl.includes('/serial/') || kodikUrl.includes('/video/')
          ? await parseKodikPage(kodikUrl)
          : null;

      let activeStreams = null;
      let activeEpObj = pageMeta?.episodes.find((ep) => ep.number === episodeNum);
      if (!activeEpObj && pageMeta && pageMeta.vType === 'video') {
        activeEpObj = pageMeta.episodes[0];
      }

      if (isVip && pageMeta && activeEpObj) {
        const itemType = pageMeta.vType === 'video' ? 'video' : 'seria';
        activeStreams = await fetchCleanStreams(
          pageMeta,
          itemType,
          activeEpObj.id,
          activeEpObj.hash,
          workerOrigin
        );
      }

      const totalEpisodes = Math.max(
        1,
        pageMeta ? pageMeta.episodes.reduce((m, ep) => Math.max(m, ep.number), 0) : 12
      );
      const pageEpMap = new Map();
      if (pageMeta) {
        for (const ep of pageMeta.episodes) pageEpMap.set(ep.number, ep);
      }

      const episodes = Array.from({ length: Math.min(totalEpisodes, 1500) }, (_, idx) => {
        const num = idx + 1;
        const pEp = pageEpMap.get(num);
        const isRequested = num === episodeNum || (pageMeta?.vType === 'video' && num === 1);
        return {
          number: num,
          title: pEp?.title || `Серия ${num}`,
          duration: '24 мин.',
          ...(isVip && isRequested && activeStreams?.hls_720 ? { hls_720: activeStreams.hls_720 } : {}),
          ...(isVip && isRequested && activeStreams?.hls_480 ? { hls_480: activeStreams.hls_480 } : {}),
          ...(isVip && isRequested && activeStreams?.hls_360 ? { hls_360: activeStreams.hls_360 } : {}),
          ...(isVip && pageMeta?.skipOpening ? { opening: pageMeta.skipOpening } : {}),
          ...(isVip && pageMeta?.skipEnding ? { ending: pageMeta.skipEnding } : {}),
        };
      });

      const hasCleanStream = Boolean(
        isVip && (activeStreams?.hls_720 || activeStreams?.hls_480 || activeStreams?.hls_360)
      );

      return jsonResponse(
        {
          shikimoriId,
          title,
          currentEpisode: episodeNum,
          totalEpisodes,
          isPremium: isVip,
          canDownload720: false,
          activeTranslationId: pageMeta?.activeTranslationId || '',
          translations: pageMeta?.translations || [],
          sources: [
            {
              id: 'main',
              name: hasCleanStream
                ? '🛡️ VIP Плеер (Все озвучки • Без рекламы)'
                : 'HD Плеер (Все озвучки)',
              type: hasCleanStream ? 'vip_hls' : 'kodik',
              embedUrl: kodikUrl,
              quality: '720p HD',
              isDefault: true,
              description: hasCleanStream
                ? 'Чистый видеопоток без рекламы для VIP'
                : 'Стандартный плеер с выбором озвучек',
            },
          ],
          episodes,
        },
        200,
        request
      );
    }

    return jsonResponse({ error: 'Not found' }, 404, request);
  },
};
