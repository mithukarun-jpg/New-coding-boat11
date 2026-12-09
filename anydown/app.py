"""AnyDown - a small web app that downloads videos from (almost) any website.

The heavy lifting is done by yt-dlp, which understands 1,800+ sites
(YouTube, Vimeo, X/Twitter, Instagram, TikTok, Facebook, Reddit, Twitch clips,
plain .mp4 links and many more). FFmpeg is used to merge video+audio streams
and to convert audio to MP3.

Run:  python app.py   then open http://localhost:5000
"""

import hmac
import ipaddress
import os
import re
import shutil
import socket
import tempfile
import threading
import time
import uuid
from urllib.parse import urlparse

from flask import Flask, Response, abort, jsonify, request, send_file, send_from_directory
import yt_dlp

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DOWNLOAD_ROOT = os.environ.get("ANYDOWN_DOWNLOAD_DIR") or os.path.join(
    tempfile.gettempdir(), "anydown-downloads"
)
JOB_TTL_SECONDS = int(os.environ.get("ANYDOWN_JOB_TTL", 3600))  # files kept 1 hour
MAX_CONCURRENT_JOBS = int(os.environ.get("ANYDOWN_MAX_JOBS", 3))
PASSWORD = os.environ.get("ANYDOWN_PASSWORD", "")  # set this when the site is public
HAS_FFMPEG = shutil.which("ffmpeg") is not None

os.makedirs(DOWNLOAD_ROOT, exist_ok=True)

app = Flask(__name__, static_folder=None)

jobs = {}
jobs_lock = threading.Lock()
job_slots = threading.BoundedSemaphore(MAX_CONCURRENT_JOBS)

QUALITIES = {"best", "2160", "1440", "1080", "720", "480", "360", "audio"}


# ---------------------------------------------------------------- helpers

class BadURL(ValueError):
    pass


def validate_url(raw):
    """Accept only public http(s) URLs, so the server can't be used to probe
    its own network (localhost, 192.168.x.x, cloud metadata, ...)."""
    url = (raw or "").strip()
    if not url:
        raise BadURL("Paste a video link first.")
    if re.match(r"^[a-z][a-z0-9+.-]*://", url, re.I):
        if not re.match(r"^https?://", url, re.I):
            raise BadURL("Only http:// and https:// links are supported.")
    else:
        url = "https://" + url
    parsed = urlparse(url)
    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        raise BadURL("That doesn't look like a web link.")
    host = parsed.hostname.lower()
    if host == "localhost" or host.endswith((".localhost", ".local", ".internal")):
        raise BadURL("Links to private or local addresses aren't allowed.")
    try:
        addresses = [info[4][0] for info in socket.getaddrinfo(host, None)]
    except socket.gaierror:
        # No local DNS answer (e.g. the server reaches the web only through a
        # proxy). yt-dlp will report it if the site really can't be reached.
        addresses = []
    for addr in addresses:
        if not ipaddress.ip_address(addr.split("%")[0]).is_global:
            raise BadURL("Links to private or local addresses aren't allowed.")
    return url


def base_opts():
    opts = {
        "quiet": True,
        "no_warnings": True,
        "noprogress": True,
        "noplaylist": True,
        "socket_timeout": 30,
        "retries": 3,
    }
    if os.environ.get("ANYDOWN_SYSTEM_CA") == "1":
        # Trust the system certificate store (and SSL_CERT_FILE) instead of
        # yt-dlp's bundled one - needed behind HTTPS-inspecting proxies.
        opts["compat_opts"] = {"no-certifi"}
    return opts


def friendly_error(exc):
    msg = re.sub(r"\x1b\[[0-9;]*m", "", str(exc))
    msg = re.sub(r"^ERROR:\s*", "", msg)
    msg = re.sub(r"^\[[\w:]+\]\s*[^:]*:\s*", "", msg)   # "[generic] id: " prefix
    msg = re.sub(r"\s*\(caused by .*$", "", msg, flags=re.S)
    msg = re.sub(r";?\s*please report this issue.*$", "", msg, flags=re.S | re.I)
    low = msg.lower()
    if "http error 404" in low:
        return "That link is broken (page not found). Check the link."
    if "http error 403" in low or "http error 401" in low:
        return "The website refused the download (access denied)."
    if "http error 429" in low:
        return "The website is limiting requests. Wait a few minutes and try again."
    if "unsupported url" in low:
        return "This site isn't supported, or no video was found on that page."
    if "private" in low or "login" in low or "sign in" in low:
        return "This video is private or needs a login, so it can't be downloaded."
    if "unavailable" in low:
        return "This video is unavailable (removed, region-locked or private)."
    if "unable to connect" in low or "timed out" in low or "name resolution" in low or "getaddrinfo" in low:
        return "Couldn't reach that website. Check the link or try again later."
    if "drm" in low:
        return "This video is DRM-protected and can't be downloaded."
    return msg[:300] or "Something went wrong."


def format_selector(quality):
    if quality == "audio":
        return "bestaudio/best"
    if quality == "best":
        return "bv*+ba/b" if HAS_FFMPEG else "b"
    h = int(quality)
    if HAS_FFMPEG:
        return f"bv*[height<={h}]+ba/b[height<={h}]/bv*+ba/b"
    return f"b[height<={h}]/b"


def safe_filename(name, ext):
    name = re.sub(r'[\\/:*?"<>|\r\n\t]+', " ", name or "video").strip()
    name = re.sub(r"\s+", " ", name)[:120] or "video"
    return f"{name}.{ext}"


# ---------------------------------------------------------------- jobs

def update_job(job_id, **fields):
    with jobs_lock:
        if job_id in jobs:
            jobs[job_id].update(fields)


def run_download(job_id, url, quality):
    job_dir = os.path.join(DOWNLOAD_ROOT, job_id)
    os.makedirs(job_dir, exist_ok=True)

    def progress_hook(d):
        if d["status"] == "downloading":
            total = d.get("total_bytes") or d.get("total_bytes_estimate") or 0
            done = d.get("downloaded_bytes") or 0
            update_job(
                job_id,
                status="downloading",
                downloaded=done,
                total=total,
                percent=round(done * 100 / total, 1) if total else None,
                speed=d.get("speed"),
                eta=d.get("eta"),
            )
        elif d["status"] == "finished":
            update_job(job_id, status="processing", percent=100)

    opts = base_opts()
    opts.update(
        {
            "format": format_selector(quality),
            "outtmpl": os.path.join(job_dir, "%(id)s.%(ext)s"),
            "progress_hooks": [progress_hook],
            "restrictfilenames": True,
        }
    )
    if quality == "audio" and HAS_FFMPEG:
        opts["postprocessors"] = [
            {"key": "FFmpegExtractAudio", "preferredcodec": "mp3", "preferredquality": "192"}
        ]
    elif HAS_FFMPEG:
        opts["merge_output_format"] = "mp4"

    update_job(job_id, status="queued")
    with job_slots:
        update_job(job_id, status="starting")
        try:
            with yt_dlp.YoutubeDL(opts) as ydl:
                info = ydl.extract_info(url, download=True)
            files = [
                f for f in os.listdir(job_dir)
                if not f.endswith((".part", ".ytdl")) and not f.startswith(".")
            ]
            if not files:
                raise RuntimeError("Download finished but no file was produced.")
            path = max((os.path.join(job_dir, f) for f in files), key=os.path.getsize)
            ext = path.rsplit(".", 1)[-1]
            update_job(
                job_id,
                status="done",
                percent=100,
                path=path,
                filename=safe_filename(info.get("title"), ext),
                size=os.path.getsize(path),
            )
        except Exception as exc:  # noqa: BLE001 - report any failure to the user
            update_job(job_id, status="error", error=friendly_error(exc))
            shutil.rmtree(job_dir, ignore_errors=True)


def sweeper():
    """Delete finished jobs and their files after JOB_TTL_SECONDS."""
    while True:
        time.sleep(60)
        cutoff = time.time() - JOB_TTL_SECONDS
        with jobs_lock:
            old = [jid for jid, j in jobs.items() if j["created"] < cutoff]
            for jid in old:
                jobs.pop(jid, None)
        for jid in old:
            shutil.rmtree(os.path.join(DOWNLOAD_ROOT, jid), ignore_errors=True)


threading.Thread(target=sweeper, daemon=True).start()


# ---------------------------------------------------------------- routes

@app.before_request
def require_password():
    """When ANYDOWN_PASSWORD is set, the browser asks for it before showing the
    site (any username works). The health check stays open for the host."""
    if not PASSWORD or request.path == "/api/health":
        return None
    auth = request.authorization
    given = (auth.password or "") if auth else ""
    if hmac.compare_digest(given.encode(), PASSWORD.encode()):
        return None
    return Response(
        "Password required.", 401, {"WWW-Authenticate": 'Basic realm="AnyDown"'}
    )


@app.get("/")
def index():
    return send_from_directory(os.path.join(BASE_DIR, "static"), "index.html")


@app.get("/static/<path:name>")
def static_files(name):
    return send_from_directory(os.path.join(BASE_DIR, "static"), name)


@app.post("/api/info")
def api_info():
    try:
        url = validate_url((request.get_json(silent=True) or {}).get("url"))
    except BadURL as exc:
        return jsonify(error=str(exc)), 400
    try:
        with yt_dlp.YoutubeDL(base_opts()) as ydl:
            info = ydl.extract_info(url, download=False)
    except Exception as exc:  # noqa: BLE001
        return jsonify(error=friendly_error(exc)), 422

    if info.get("_type") == "playlist" and info.get("entries"):
        first = next((e for e in info["entries"] if e), None)
        if first:
            info = first

    formats = info.get("formats") or []
    heights = sorted(
        {f["height"] for f in formats if f.get("height") and f.get("vcodec") != "none"},
        reverse=True,
    )
    if not formats and info.get("height"):
        heights = [info["height"]]
    has_video = bool(heights) or any(f.get("vcodec") != "none" for f in formats)

    options = [{"id": "best", "label": "Best quality"}]
    for h in (2160, 1440, 1080, 720, 480, 360):
        if heights and h <= heights[0]:
            options.append({"id": str(h), "label": f"{h}p"})
    options.append({"id": "audio", "label": "Audio only (MP3)" if HAS_FFMPEG else "Audio only"})

    return jsonify(
        url=info.get("webpage_url") or url,
        title=info.get("title") or "Untitled video",
        thumbnail=info.get("thumbnail"),
        duration=info.get("duration"),
        uploader=info.get("uploader") or info.get("channel"),
        site=info.get("extractor_key") or info.get("extractor"),
        max_height=heights[0] if heights else None,
        has_video=has_video,
        options=options,
    )


@app.post("/api/download")
def api_download():
    data = request.get_json(silent=True) or {}
    try:
        url = validate_url(data.get("url"))
    except BadURL as exc:
        return jsonify(error=str(exc)), 400
    quality = str(data.get("quality") or "best")
    if quality not in QUALITIES:
        return jsonify(error="Unknown quality option."), 400

    job_id = uuid.uuid4().hex
    with jobs_lock:
        jobs[job_id] = {"status": "queued", "percent": 0, "created": time.time()}
    threading.Thread(target=run_download, args=(job_id, url, quality), daemon=True).start()
    return jsonify(job=job_id)


@app.get("/api/progress/<job_id>")
def api_progress(job_id):
    with jobs_lock:
        job = jobs.get(job_id)
        if not job:
            return jsonify(error="This download has expired. Start it again."), 404
        public = {k: v for k, v in job.items() if k != "path"}
    return jsonify(public)


@app.get("/api/file/<job_id>")
def api_file(job_id):
    with jobs_lock:
        job = dict(jobs.get(job_id) or {})
    if job.get("status") != "done" or not os.path.exists(job.get("path", "")):
        abort(404)
    return send_file(job["path"], as_attachment=True, download_name=job["filename"])


@app.get("/api/health")
def health():
    return jsonify(ok=True, ffmpeg=HAS_FFMPEG, yt_dlp=yt_dlp.version.__version__)


if __name__ == "__main__":
    port = int(os.environ.get("PORT", 5000))
    print(f"AnyDown running on http://localhost:{port}  (ffmpeg: {'yes' if HAS_FFMPEG else 'no'})")
    app.run(host=os.environ.get("HOST", "127.0.0.1"), port=port, threaded=True)
