---
name: watch-video
description: "Transcribe or analyze a video from YouTube, Loom, Vimeo, X, a local file, or anything else yt-dlp reads. Three depths: transcript, visual (frames plus vision pass), multimodal. Use for /watch-video <url>, \"watch this video\", \"transcribe this\", \"summarize this recording\", \"key moments from this\"."
metadata:
  harness: [claude, codex, cursor, antigravity]
  usage: [private, work]
  system: [mac]
  tools: [yt-dlp, ffmpeg, ffprobe, mlx_whisper]
---

# watch-video

## Setup (macOS, Apple Silicon)

```bash
brew install yt-dlp ffmpeg uv    # yt-dlp pulls in deno, which YouTube downloads need
uv tool install mlx-whisper      # or: pipx install mlx-whisper; puts mlx_whisper on PATH
```

The first `mlx_whisper` run downloads the model (about 1.5 GB, a few minutes).

## 1. Input and mode

Input is a URL yt-dlp supports or a local video or audio path.

| Mode | Output |
|---|---|
| `transcript` (default) | Clean text plus metadata |
| `visual` | Transcript, frames, your own vision pass over the frames, `moments.md`, `summary.md` |
| `multimodal` | Like `visual` with denser frames and observations on delivery, pacing and style; optionally Gemini |

When the user names no mode and the video runs over 10 minutes, ask before picking `visual` or `multimodal`: they cost far more.

## 2. Metadata and workdir

```bash
yt-dlp --skip-download --print "%(title)s|%(uploader)s|%(duration_string)s|%(upload_date>%Y-%m-%d)s|%(language)s" \
  --print "%(chapters)j" "<url>"
ffprobe -v error -show_entries format=duration -of default=noprint_wrappers=1:nokey=1 "<file>"   # local files
```

Workdir: `~/Documents/videos/<source>-<slug>-<date>/`, with `source` the platform (`youtube`, `loom`, `local`, ...), `slug` the first words of the title in kebab case (max 50 chars), `date` today as `YYYY-MM-DD`. Write `metadata.json` there.

In `visual` and `multimodal` mode, get `<workdir>/video.mp4` now. Download at 720p or lower, preferring H.264: YouTube often serves AV1, which Homebrew's ffmpeg cannot decode on every Mac. For a local file, use its path wherever later steps say `<workdir>/video.mp4`.

```bash
yt-dlp -S "res:720,vcodec:h264" --merge-output-format mp4 -o "<workdir>/video.%(ext)s" "<url>"
```

## 3. Transcript

Platform captions first: they are free and instant. Use the video's language code in place of `en` (when metadata says `NA`, read the codes from `yt-dlp --list-subs "<url>"`); a wildcard such as `en.*` also pulls auto-translated tracks and trips YouTube's rate limit (HTTP 429).

```bash
yt-dlp --skip-download --write-subs --write-auto-subs --sub-langs en --sub-format vtt \
  -o "<workdir>/transcript.%(ext)s" "<url>"
```

yt-dlp prefers manual captions over auto captions. It exits 0 even when no track matches, so check for `transcript.<lang>.vtt`; if it is missing, retry once with an exact code from `--list-subs` (such as `en-US`), else use Whisper below. Clean the VTT; this joins multi-line cues, drops cue numbers and collapses the repeated lines of rolling auto captions:

```bash
sed -E '/^(WEBVTT|Kind:|Language:|NOTE)/d; /-->/d; /^[0-9]+$/d; s/<[^>]*>//g; s/&amp;/\&/g; s/&gt;/>/g; s/&lt;/</g; s/^[[:space:]]+//; s/[[:space:]]+$//' \
  "<workdir>/transcript.<lang>.vtt" | awk 'NF && $0 != prev { print; prev = $0 }' > "<workdir>/transcript.txt"
```

No captions: transcribe with local Whisper. Input is `<workdir>/video.mp4` when step 2 got one, the local file, or the audio of the URL:

```bash
yt-dlp -f ba -x --audio-format m4a -o "<workdir>/audio.%(ext)s" "<url>"
mlx_whisper "<input>" --model mlx-community/whisper-large-v3-turbo \
  --output-dir "<workdir>" --output-name transcript --output-format txt --verbose False
```

In `visual` and `multimodal` mode, use `--output-format all` to get `transcript.vtt` with timestamps next to `transcript.txt`.

In `transcript` mode, stop here and go to step 6.

## 4. Visual

```bash
mkdir -p "<workdir>/frames"
ffmpeg -v error -i "<workdir>/video.mp4" -vf "fps=1/<interval>" "<workdir>/frames/frame-%04d.png"
```

Interval in seconds: 5 for screen shares and demos, 10 for slides, 30 for talking heads, 15 when unsure. `frame-NNNN` shows second `(NNNN - 1) × interval`. For slide decks also capture each scene change; line n of `scene-times.txt` is the second of `scene-n`, and zero scene frames is a valid result:

```bash
ffmpeg -i "<workdir>/video.mp4" -vf "select='gt(scene,0.3)',showinfo" -fps_mode vfr "<workdir>/frames/scene-%04d.png" 2>&1 |
  grep -o 'pts_time:[0-9.]*' | cut -d: -f2 > "<workdir>/frames/scene-times.txt"
```

Read the frames with your own vision in batches of about 10, each paired with the transcript lines for its time window. For each frame note what is on screen, visible text, what changed from the previous frame, and any decision, action or notable event. Write `<workdir>/moments.md`:

```markdown
## 00:00:30 (frame-0003.png)
**On screen**: Dashboard with 4 cards
**Transcript**: "And here's where you see all your projects."
**Note**: First appearance of the dashboard
```

Then write `<workdir>/summary.md` with: source, duration, mode, a 2 to 4 sentence TL;DR, key moments, action items, decisions, quotes worth keeping, and open questions, each with a timestamp.

## 5. Multimodal

Same as `visual`, with a 3s interval, plus a section in `summary.md` on body language and delivery, pacing, visual style, and audio atmosphere, chosen to fit what the user wants (talk review, ad review, brand audit, client call).

**Optional Gemini path**, only when `$GEMINI_API_KEY` is set: Gemini watches `video.mp4` itself, replacing the frame extraction and vision pass of step 4. It is cheaper for long videos. Default model `gemini-3.5-flash`; if the API rejects it, pick a current Flash model from `https://generativelanguage.googleapis.com/v1beta/models?key=$GEMINI_API_KEY`.

```bash
V="<workdir>/video.mp4"; API=https://generativelanguage.googleapis.com
UPLOAD_URL=$(curl -s -D - -o /dev/null "$API/upload/v1beta/files?key=$GEMINI_API_KEY" \
  -H "X-Goog-Upload-Protocol: resumable" -H "X-Goog-Upload-Command: start" \
  -H "X-Goog-Upload-Header-Content-Length: $(stat -f%z "$V")" -H "X-Goog-Upload-Header-Content-Type: video/mp4" \
  -H "Content-Type: application/json" -d '{"file": {"display_name": "video"}}' | grep -i '^x-goog-upload-url:' | cut -d' ' -f2 | tr -d '\r')
FILE_URI=$(curl -s "$UPLOAD_URL" -H "X-Goog-Upload-Offset: 0" -H "X-Goog-Upload-Command: upload, finalize" \
  --data-binary "@$V" | jq -r '.file.uri')
[ "$FILE_URI" != null ] && [ -n "$FILE_URI" ] || { echo "upload failed"; exit 1; }
while STATE=$(curl -s "$FILE_URI?key=$GEMINI_API_KEY" | jq -r '.state'); [ "$STATE" = PROCESSING ]; do sleep 3; done
[ "$STATE" = ACTIVE ] || { echo "processing ended in $STATE"; exit 1; }
jq -n --arg uri "$FILE_URI" --arg prompt "<analysis prompt built from the summary.md sections>" \
  '{contents: [{parts: [{file_data: {mime_type: "video/mp4", file_uri: $uri}}, {text: $prompt}]}]}' |
  curl -s "$API/v1beta/models/gemini-3.5-flash:generateContent?key=$GEMINI_API_KEY" \
    -H "Content-Type: application/json" -d @- | jq -r '.candidates[0].content.parts[].text' > "<workdir>/gemini.md"
```

Build `summary.md` from `gemini.md` and the transcript.

## 6. Report

- Headline: `<source> · <title> · <duration> · <mode> · <word count of transcript.txt> words`
- Workdir path
- For `visual` and `multimodal`: the top 3 moments
- Action items and decisions found

## Errors

| Failure | Response |
|---|---|
| Video private, removed or region-locked | Report and stop |
| A tool from Setup is missing | Give the user its install command from Setup |
| HTTP 429 from YouTube | Request fewer subtitle languages, wait, retry once |
| ffmpeg cannot decode the video (AV1) | Download again with the step 2 command |
| Vision pass unclear | Use fewer frames and retry, or fall back to transcript with a note |
