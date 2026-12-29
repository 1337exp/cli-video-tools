# CLI Video Tools

**English** · [Русский](README.ru.md)

Nine tools for local video files. On Windows, open [bin](bin) and drop files onto a `.cmd` launcher. Copy the **entire folder** to move the toolbox to another machine.

## Setup

Install Node.js 22+ and FFmpeg with FFprobe, libx264 and AAC on PATH. Windows thumbnail timestamps use the drawtext filter and Consolas Bold. No npm dependencies or build step.

```powershell
node --version
ffmpeg -version
ffprobe -version
node video.mjs --help
```

## Quick start

The [bin](bin) launchers are grouped by name. Code lives in [src](src), checks in [tests](tests). Use [video.mjs](video.mjs) for terminal commands.

- **Shorts-** makes portrait videos. Center crops to the middle (1080×900 from 16:9). Fit keeps the full width. Both export 1080×1920. Draft previews Center at 360×640. Combine both flags below to preview Fit. Blur increases toward the edges with fixed framing. The first audio track is used, AAC is copied, and frame rate is normalized from timestamps.
- **Remux-** changes containers without transcoding. Try MKV if MP4 rejects a codec. Each input becomes one output. Use Video-Join to combine segments.
- **Video-** handles general video tasks without converting to Shorts.

Shorts and Remux accept `--plan` to print settings and file names without writing.

| File in bin | Action |
|---|---|
| Shorts-Center.cmd, Shorts-Fit.cmd, Shorts-Draft.cmd | Soft-edged 9:16 video with a centered crop, full width or 360×640 preview |
| Remux-ToMP4.cmd, Remux-ToMKV.cmd | Change containers by copying video and audio streams |
| Video-ExtractAudio.cmd | Extract the first audio track in its original codec |
| Video-Mute.cmd | Remove audio and copy video |
| Video-Cut.cmd | Prompt for the start and end, then cut quickly using keyframes |
| Video-CutExact.cmd | Cut precisely by re-encoding to H.264 and AAC |
| Video-Join.cmd | Concatenate compatible files in argument order without re-encoding |
| Video-Compress.cmd | Prompt for a size limit in MB, encode in two passes and check the size |
| Video-Frames.cmd | Save PNGs at intervals in seconds, one frame (`@3.5`) or all frames (`all`) |
| Video-ContactSheet.cmd | Make a 4×4 JPEG with 16 samples across the video |

Results appear beside the source with a numeric suffix if the name is taken. Join writes beside the first file. Explorer may pass files in an unexpected order, so list them in a terminal when order matters. Other commands process each input separately. Failures return exit code 1.

## Examples from the project root

```powershell
node video.mjs shorts --draft --fit "match.mp4"
node video.mjs remux "stream.ts" "second.ts"
node video.mjs extract-audio --track 2 --wav "stream.mkv"
node video.mjs mute "match.mp4"
node video.mjs cut --from 01:12.5 --to 01:18 "match.mp4"
node video.mjs cut --exact --from 4.07 --to 6.35 "match.mp4"
node video.mjs join "part 1.mp4" "part 2.mp4"
node video.mjs compress --mb 25 "stream.mkv"
node video.mjs frames --at 9.5 "match.mp4"
node video.mjs frames --every 2 "match.mp4"
node video.mjs contact-sheet "match.mp4"
```

You can substitute `npm run video --` for `node video.mjs`. Use seconds, MM:SS or HH:MM:SS with optional fractions. Cut accepts either boundary or both. `--to` specifies an end time. Audio tracks start at 1. `--wav` outputs 24-bit PCM. Frames defaults to one image per second. `--all` can use substantial disk space.

## Design and limitations

Commands run local FFmpeg and FFprobe processes. Shared operations live in [src](src). Run `npm run check` and `npm test` to validate the tools. Tests generate short synthetic clips in a temporary directory.

- Fast cuts depend on keyframes. Use `--exact` for precise boundaries.
- Join checks codecs, track settings and time bases. AAC timestamps may need adjustment at joins. No automatic conversion between incompatible formats.
- Compression uses the first video and audio tracks. The default cap is 25 MB (1 MB = 1,000,000 bytes). Already-small files are skipped. Unattainable limits result in an error.
- Designed for standard SDR footage. Subtitles, attachments and data streams are omitted.

## License

[MIT](LICENSE). Install FFmpeg separately.

## Us

Homepage [666.io](https://666.io). If you want to help, suggest an idea or just talk, come by.
