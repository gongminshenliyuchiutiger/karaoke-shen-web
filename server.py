"""跨平台卡拉OK神 Web 後端伺服器（選用，支援 Windows / macOS / Linux）。

提供靜態網頁服務與 yt-dlp YouTube 搜尋 / 串流代理 API，
讓純網頁版在任何作業系統上都能搭配本機或雲端後端取得最穩定的串流與升降 Key 體驗。
"""

import json
import os
import socket
import threading
import time
import webbrowser

import requests
import yt_dlp
from bottle import Bottle, HTTPResponse, request, response, static_file

base_dir = os.path.dirname(os.path.abspath(__file__))
web_dir = base_dir

app = Bottle()

SEARCH_OPTS = {
    'quiet': True,
    'no_warnings': True,
    'extract_flat': True,
}

STREAM_OPTS = {
    'format': '18/22/best[vcodec!=none][acodec!=none]/best',
    'quiet': True,
    'no_warnings': True,
    'nocheckcertificate': True,
    'noplaylist': True,
    'extractor_args': {
        'youtube': {
            'player_client': ['android', 'ios', 'android_vr', 'mweb']
        }
    },
}

STREAM_CACHE = {}
STREAM_CACHE_TTL = 1800  # 30 分鐘


def json_response(data, status=200):
    """回傳 UTF-8 編碼與允許 CORS 的 JSON 回應。"""
    body = json.dumps(data, ensure_ascii=False).encode('utf-8')
    return HTTPResponse(
        body=body,
        status=status,
        headers={
            'Content-Type': 'application/json; charset=utf-8',
            'Access-Control-Allow-Origin': '*',
        },
    )


def resolve_stream(video_id, force_refresh=False):
    """透過 yt-dlp 解析可由瀏覽器播放的影片串流 URL。"""
    now = time.time()
    if not force_refresh and video_id in STREAM_CACHE:
        entry = STREAM_CACHE[video_id]
        if now - entry['time'] < STREAM_CACHE_TTL:
            return entry['url'], entry['headers'], entry['content_type']

    url = f"https://www.youtube.com/watch?v={video_id}"
    with yt_dlp.YoutubeDL(STREAM_OPTS) as ydl:
        info = ydl.extract_info(url, download=False)
        formats = info.get('formats', [])

        combined = [
            f for f in formats
            if f.get('vcodec') != 'none' and f.get('acodec') != 'none' and f.get('url')
        ]

        best_f = None
        for fid in ['22', '18']:
            best_f = next((f for f in combined if f.get('format_id') == fid), None)
            if best_f:
                break

        if not best_f and combined:
            best_f = combined[-1]

        if not best_f:
            for f in formats:
                if f.get('url') and (f.get('vcodec') != 'none' or f.get('ext') in ['mp4', 'webm']):
                    best_f = f
                    break

        if not best_f or not best_f.get('url'):
            raise ValueError(f"找不到可播放的格式 (video_id: {video_id})")

        stream_url = best_f['url']
        headers = dict(best_f.get('http_headers', {}))
        ext = best_f.get('ext', 'mp4')
        ctype = f"video/{ext}" if ext in ['mp4', 'webm'] else 'video/mp4'

        STREAM_CACHE[video_id] = {
            'url': stream_url,
            'headers': headers,
            'content_type': ctype,
            'time': now,
        }
        return stream_url, headers, ctype


def get_local_ip():
    """偵測本機區域網路 IP。"""
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect(('10.255.255.255', 1))
        ip = s.getsockname()[0]
    except Exception:
        ip = '127.0.0.1'
    finally:
        s.close()

    if ip == '0.0.0.0' or ip.startswith('169.254.'):
        try:
            ip = socket.gethostbyname(socket.gethostname())
        except Exception:
            ip = '127.0.0.1'

    return '127.0.0.1' if ip == '0.0.0.0' else ip


@app.route('/api/ping')
def api_ping():
    return json_response({'status': 'ok', 'backend': 'yt-dlp'})


@app.route('/api/local_ip')
def api_local_ip():
    return json_response({'ip': get_local_ip()})


@app.route('/api/search')
def api_search():
    query = request.query.getunicode('q') or ''
    try:
        count = int(request.query.get('count', 20))
    except ValueError:
        count = 20

    if not query.strip():
        return json_response({'results': []})

    try:
        with yt_dlp.YoutubeDL(SEARCH_OPTS) as ydl:
            search_results = ydl.extract_info(f"ytsearch{count}:{query}", download=False)
            if not search_results:
                return json_response({'results': []})

            results = []
            for entry in search_results.get('entries', []):
                if not entry:
                    continue
                thumb = entry.get('thumbnail')
                if not thumb and entry.get('thumbnails'):
                    thumb = entry.get('thumbnails')[-1].get('url')
                vid = entry.get('id')
                results.append({
                    'id': vid,
                    'title': entry.get('title'),
                    'thumbnail': thumb or f"https://i.ytimg.com/vi/{vid}/hqdefault.jpg",
                    'url': f"https://www.youtube.com/watch?v={vid}",
                })
            return json_response({'results': results})
    except Exception as e:
        return json_response({'results': [], 'error': str(e)}, status=500)


@app.route('/api/video_info')
def api_video_info():
    url = request.query.getunicode('url') or ''
    if not url.strip():
        return json_response({'video': None}, status=400)

    try:
        with yt_dlp.YoutubeDL(SEARCH_OPTS) as ydl:
            info = ydl.extract_info(url, download=False)
            if not info:
                return json_response({'video': None}, status=404)

            thumb = info.get('thumbnail')
            if not thumb and info.get('thumbnails'):
                thumb = info.get('thumbnails')[-1].get('url')
            vid = info.get('id')
            return json_response({
                'video': {
                    'id': vid,
                    'title': info.get('title'),
                    'thumbnail': thumb or f"https://i.ytimg.com/vi/{vid}/hqdefault.jpg",
                    'url': url,
                }
            })
    except Exception as e:
        return json_response({'video': None, 'error': str(e)}, status=500)


@app.route('/api/proxy_stream')
@app.route('/proxy_stream')
def proxy_stream():
    video_id = request.query.getunicode('v') or request.query.getunicode('video_id')
    if not video_id:
        return HTTPResponse(status=400, body="Missing video id")

    try:
        stream_url, upstream_headers, content_type = resolve_stream(video_id)
        headers = dict(upstream_headers)
        if 'Range' in request.headers:
            headers['Range'] = request.headers['Range']

        req = requests.get(stream_url, headers=headers, stream=True, timeout=15)

        if req.status_code == 403:
            stream_url, upstream_headers, content_type = resolve_stream(video_id, force_refresh=True)
            headers = dict(upstream_headers)
            if 'Range' in request.headers:
                headers['Range'] = request.headers['Range']
            req = requests.get(stream_url, headers=headers, stream=True, timeout=15)

        if req.status_code >= 400:
            return HTTPResponse(status=req.status_code, body=f"Upstream HTTP error {req.status_code}")

        response.status = req.status_code
        response.set_header('Content-Type', req.headers.get('Content-Type', content_type or 'video/mp4'))
        response.set_header('Accept-Ranges', 'bytes')
        response.set_header('Access-Control-Allow-Origin', '*')

        if 'Content-Range' in req.headers:
            response.set_header('Content-Range', req.headers['Content-Range'])
        if 'Content-Length' in req.headers:
            response.set_header('Content-Length', req.headers['Content-Length'])

        return req.iter_content(chunk_size=64 * 1024)
    except Exception as e:
        return HTTPResponse(status=500, body=f"Proxy error: {e}")


@app.route('/')
def index_page():
    return static_file('index.html', root=web_dir)


@app.route('/mobile')
def mobile_page():
    return static_file('mobile.html', root=web_dir)


@app.route('/<filepath:path>')
def serve_static(filepath):
    if filepath.endswith('.py') or filepath.startswith('.'):
        return HTTPResponse(status=404, body="Not Found")
    return static_file(filepath, root=web_dir)


def main():
    port = int(os.environ.get('PORT', 8000))
    host = os.environ.get('HOST', '0.0.0.0')
    local_ip = get_local_ip()

    print("=" * 55)
    print("  卡拉OK神歡唱系統 - 跨平台網頁伺服器已啟動")
    print(f"  本機瀏覽器開啟: http://localhost:{port}")
    print(f"  區網連線網址:   http://{local_ip}:{port}")
    print("  (手機掃描網頁右下角 QR Code 或輸入房號即可跨網路遠端點歌)")
    print("=" * 55)

    # 非雲端環境時自動開啟系統預設瀏覽器
    if os.environ.get('NO_BROWSER') != '1':
        threading.Timer(1.0, lambda: webbrowser.open(f"http://localhost:{port}")).start()

    app.run(host=host, port=port, server='wsgiref', quiet=False)


if __name__ == '__main__':
    main()
