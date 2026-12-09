# AnyDown — video downloader website

Paste a link from (almost) any website, pick a quality, and download the video as MP4 or the audio as MP3.

It is built on [yt-dlp](https://github.com/yt-dlp/yt-dlp), which supports 1,800+ sites: YouTube, Vimeo,
X/Twitter, Instagram, TikTok, Facebook, Reddit, Dailymotion, Twitch clips, direct `.mp4` links and more.

## Run it

You need **Python 3.9+** and **FFmpeg** (FFmpeg merges HD video with audio and makes MP3s).

```bash
# 1. Install FFmpeg
#    Windows: winget install ffmpeg     macOS: brew install ffmpeg     Ubuntu: sudo apt install ffmpeg

# 2. Install the Python packages
cd anydown
python -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -r requirements.txt

# 3. Start the site
python app.py
```

Open **http://localhost:5000**, paste a link, click **Fetch**, choose a quality and click **Download**.

## Put it online (free public link with Render)

This gives you a link like `https://anydown-xxxx.onrender.com` that works from any phone or computer.

1. Go to **https://dashboard.render.com** and sign up with your **GitHub** account.
2. Click **New +** → **Blueprint**.
3. Connect the **New-coding-boat11** repository (allow Render access to it when GitHub asks).
4. Pick the branch that has AnyDown (`claude/dreamy-goodall-9phrnx`, or `main` once it's merged).
   Render finds `render.yaml` and shows a service called **anydown**.
5. It asks for **ANYDOWN_PASSWORD**: type a password only you know. Click **Apply** / **Deploy**.
6. Wait about 5 minutes for the first build. Your link appears at the top of the **anydown** service page.
7. Open the link. Your browser asks for a username and password: type anything as the username and your password.

Good to know:

- **Free servers fall asleep** after ~15 minutes without visitors; the next visit takes ~30–60 seconds to wake up.
- **YouTube often blocks cloud servers**, so YouTube links may fail online while most other sites work.
  YouTube works best when you run AnyDown on your own computer.
- **Updating yt-dlp:** in Render, open the service → **Manual Deploy** → **Clear build cache & deploy**.
  That reinstalls the newest yt-dlp, which fixes most "site stopped working" problems.
- Keep the password set. Without it, anyone who finds the link can use your server.

## Keep it working

Video sites change often. If a site stops working, update yt-dlp first:

```bash
pip install -U yt-dlp
```

## Settings (environment variables)

| Variable | Default | What it does |
|---|---|---|
| `ANYDOWN_PASSWORD` | none | If set, the site asks for this password (any username) |
| `PORT` | `5000` | Port to listen on |
| `HOST` | `127.0.0.1` | Use `0.0.0.0` to open it to other devices on your network (e.g. your phone) |
| `ANYDOWN_DOWNLOAD_DIR` | system temp folder | Where files are stored while you download them |
| `ANYDOWN_JOB_TTL` | `3600` | Seconds before finished files are deleted from the server |
| `ANYDOWN_MAX_JOBS` | `3` | How many downloads run at the same time |
| `ANYDOWN_SYSTEM_CA` | off | Set to `1` to use the system's certificates (needed behind HTTPS-inspecting proxies) |

## How it works

1. `POST /api/info` — reads the video's title, thumbnail, length and available qualities.
2. `POST /api/download` — starts the download on the server and returns a job id.
3. `GET /api/progress/<job>` — the page polls this to show the progress bar.
4. `GET /api/file/<job>` — sends the finished file to your browser.

Links to private or local network addresses are refused, so the server can't be used to reach your own network.

## Limits

- DRM-protected streaming services (Netflix, Prime Video, Disney+, Spotify …) can't be downloaded.
- Private videos and videos behind a login don't work.
- Only download videos you own or have permission to save, and respect each site's terms of service.
