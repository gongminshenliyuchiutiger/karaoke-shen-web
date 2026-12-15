/**
 * 跨平台 YouTube 搜尋與串流解析模組（雙模自動偵測）：
 * 1. 若同源後端 (server.py) 可用，優先使用 /api/* (yt-dlp)，畫質最穩且 100% 支援 Web Audio 升降 Key 與去人聲。
 * 2. 若為純靜態網頁模式（如 GitHub Pages / Vercel），自動透過公開 Piped / Invidious API 與 oEmbed 搜尋並取得串流，
 *    若公開串流節點暫時受限，主機端會自動降級為 YouTube IFrame Player 確保跨作業系統皆可播放。
 */
(function (global) {
    const PIPED_INSTANCES = [
        'https://pipedapi.kavin.rocks',
        'https://pipedapi.tokhmi.xyz',
        'https://pipedapi.moomoo.me',
        'https://api.piped.private.coffee',
        'https://pipedapi.adminforge.de',
    ];

    const INVIDIOUS_INSTANCES = [
        'https://inv.nadeko.net',
        'https://invidious.nerdvpn.de',
        'https://yewtu.be',
    ];

    let backendAvailable = null; // null = 未檢查, true = 有後端, false = 純靜態網頁

    async function fetchWithTimeout(url, options = {}, timeoutMs = 4500) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeoutMs);
        try {
            const res = await fetch(url, { ...options, signal: controller.signal });
            return res;
        } finally {
            clearTimeout(timer);
        }
    }

    async function checkBackend() {
        if (backendAvailable !== null) return backendAvailable;
        const host = location.hostname || '';
        if (
            location.protocol === 'file:' ||
            host.endsWith('.github.io') ||
            host.endsWith('.vercel.app') ||
            host.endsWith('.netlify.app') ||
            host.endsWith('.pages.dev')
        ) {
            backendAvailable = false;
            return false;
        }
        try {
            const res = await fetchWithTimeout('/api/ping', {}, 1500);
            if (res.ok) {
                const data = await res.json();
                backendAvailable = (data && data.status === 'ok');
                return backendAvailable;
            }
        } catch (e) {
            // 純靜態環境無 /api/ping
        }
        backendAvailable = false;
        return false;
    }

    function extractYouTubeId(input) {
        if (!input) return null;
        const trimmed = input.trim();
        if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) return trimmed;
        const patterns = [
            /[?&]v=([a-zA-Z0-9_-]{11})/,
            /youtu\.be\/([a-zA-Z0-9_-]{11})/,
            /youtube\.com\/shorts\/([a-zA-Z0-9_-]{11})/,
            /youtube\.com\/embed\/([a-zA-Z0-9_-]{11})/,
            /youtube\.com\/live\/([a-zA-Z0-9_-]{11})/,
        ];
        for (const p of patterns) {
            const m = trimmed.match(p);
            if (m && m[1]) return m[1];
        }
        return null;
    }

    async function searchViaPiped(query) {
        for (const base of PIPED_INSTANCES) {
            try {
                const res = await fetchWithTimeout(
                    `${base}/search?q=${encodeURIComponent(query)}&filter=videos`,
                    {},
                    4500
                );
                if (!res.ok) continue;
                const data = await res.json();
                const items = (data && data.items) || [];
                const mapped = items
                    .map((item) => {
                        const vid = extractYouTubeId(item.url || '');
                        if (!vid) return null;
                        return {
                            id: vid,
                            title: item.title || `YouTube 影片 (${vid})`,
                            thumbnail: item.thumbnail || `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
                            url: `https://www.youtube.com/watch?v=${vid}`,
                        };
                    })
                    .filter(Boolean);
                if (mapped.length > 0) return mapped;
            } catch (e) {
                // 換下一個實例
            }
        }
        return null;
    }

    async function searchViaInvidious(query) {
        for (const base of INVIDIOUS_INSTANCES) {
            try {
                const res = await fetchWithTimeout(
                    `${base}/api/v1/search?q=${encodeURIComponent(query)}&type=video`,
                    {},
                    4500
                );
                if (!res.ok) continue;
                const data = await res.json();
                if (!Array.isArray(data)) continue;
                const mapped = data
                    .filter((item) => item && item.videoId)
                    .map((item) => {
                        const vid = item.videoId;
                        const thumbs = item.videoThumbnails || [];
                        const thumbObj = thumbs.find((t) => t.quality === 'high') || thumbs[0];
                        return {
                            id: vid,
                            title: item.title || `YouTube 影片 (${vid})`,
                            thumbnail: (thumbObj && thumbObj.url) || `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
                            url: `https://www.youtube.com/watch?v=${vid}`,
                        };
                    });
                if (mapped.length > 0) return mapped;
            } catch (e) {
                // 換下一個實例
            }
        }
        return null;
    }

    async function searchYouTube(query, count = 20) {
        const hasBackend = await checkBackend();
        if (hasBackend) {
            const res = await fetch(`/api/search?q=${encodeURIComponent(query)}&count=${count}`);
            if (res.ok) {
                const data = await res.json();
                return data.results || [];
            }
        }

        const pipedRes = await searchViaPiped(query);
        if (pipedRes && pipedRes.length > 0) return pipedRes;

        const invRes = await searchViaInvidious(query);
        if (invRes && invRes.length > 0) return invRes;

        return [];
    }

    async function getVideoInfo(url) {
        const hasBackend = await checkBackend();
        if (hasBackend) {
            try {
                const res = await fetch(`/api/video_info?url=${encodeURIComponent(url)}`);
                if (res.ok) {
                    const data = await res.json();
                    if (data && data.video) return data.video;
                }
            } catch (e) {
                // 繼續走純前端解析
            }
        }

        const vid = extractYouTubeId(url);
        if (!vid) return null;

        const watchUrl = `https://www.youtube.com/watch?v=${vid}`;
        // 使用公開 oEmbed 取得標題與縮圖
        const oembedEndpoints = [
            `https://www.youtube.com/oembed?url=${encodeURIComponent(watchUrl)}&format=json`,
            `https://noembed.com/embed?url=${encodeURIComponent(watchUrl)}`,
        ];

        for (const ep of oembedEndpoints) {
            try {
                const res = await fetchWithTimeout(ep, {}, 3500);
                if (res.ok) {
                    const data = await res.json();
                    if (data && data.title) {
                        return {
                            id: vid,
                            title: data.title,
                            thumbnail: data.thumbnail_url || `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
                            url: watchUrl,
                        };
                    }
                }
            } catch (e) {
                // 嘗試下一個
            }
        }

        // 即使 oEmbed 失敗，只要有 videoId 就能建立基本資訊並播放
        return {
            id: vid,
            title: `YouTube 歌曲 (${vid})`,
            thumbnail: `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
            url: watchUrl,
        };
    }

    async function resolveStream(videoId) {
        const hasBackend = await checkBackend();
        if (hasBackend) {
            return {
                mode: 'video',
                url: `/api/proxy_stream?v=${encodeURIComponent(videoId)}`,
            };
        }

        // 純網頁模式：嘗試透過公開 Piped API 取得含有音視訊的直連串流
        for (const base of PIPED_INSTANCES) {
            try {
                const res = await fetchWithTimeout(`${base}/streams/${encodeURIComponent(videoId)}`, {}, 4500);
                if (!res.ok) continue;
                const data = await res.json();
                const streams = (data && data.videoStreams) || [];
                // 找同時有音訊與視訊的 mp4/webm 串流（videoOnly === false）
                const progressive = streams.filter((s) => !s.videoOnly && s.url);
                const preferred =
                    progressive.find((s) => s.quality === '720p' && s.format === 'MPEG_4') ||
                    progressive.find((s) => s.quality === '360p' && s.format === 'MPEG_4') ||
                    progressive[0];
                if (preferred && preferred.url) {
                    return {
                        mode: 'video',
                        url: preferred.url,
                    };
                }
            } catch (e) {
                // 換下一個實例
            }
        }

        // 備援：回退至 YouTube IFrame Player API（100% 跨平台可播）
        return {
            mode: 'iframe',
            videoId: videoId,
        };
    }

    global.YouTubeClient = {
        checkBackend,
        extractYouTubeId,
        searchYouTube,
        getVideoInfo,
        resolveStream,
    };
})(window);
