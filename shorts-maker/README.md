# Soft Shorts

**English** · [Русский](README.ru.md)

Move this folder anywhere. You need Node.js 22+, FFmpeg with libx264 and FFprobe on PATH. No npm packages or editor required.

## Drop videos onto a launcher

| File | Output |
|---|---|
| **Shorts.cmd** | 1080×1920. Uses the central area of wide videos, matching version E. |
| **Fit.cmd** | 1080×1920. Keeps the full width for titles, scores and game UI at the sides. |
| **Draft.cmd** | Quick 360×640 preview with version E framing. |

Drop multiple files to process them in order. Results appear **beside each source**. For example, `fight.mp4` produces `fight-shorts.mp4`. Existing names get a numeric suffix. A temporary file ending in `.part.mp4` appears during encoding.

## From a terminal in this folder

```powershell
node shorts.mjs "E:\Video\fight.mp4"
node shorts.mjs --draft --fit "first.mkv" "second.mov"
node shorts.mjs --plan "clip.mp4"
```

`--fit` keeps the full width, `--draft` reduces the resolution and `--plan` prints the settings without encoding.

## How it works

For 16:9 footage the default picture area is 1080×900, cropping roughly 16% off each side. The view stays locked throughout. Blur gradually increases toward the top and bottom. Each margin picks up light from the matching edge of the current frame. A 9:16 video has no margins.

The entire video is exported to H.264 MP4. Variable frame rates are normalized using timestamps. The first audio track is copied for AAC or converted to AAC for other codecs. Silent clips stay silent. Intended for standard SDR video. Trim any baked-in black bars first.

## Us

Homepage [666.io](https://666.io). If you want to help, suggest an idea or just talk, come by.
