# Remux

**English** · [Русский](README.ru.md)

Change a local video's container without re-encoding. This folder works on its own. You need Node.js 22+, FFmpeg and FFprobe on PATH. No npm dependencies.

## Drop files onto a launcher

- **ToMP4.cmd** writes MP4 beside the source. It works for MPEG-TS with H.264 and AAC, for example.
- **ToMKV.cmd** writes MKV. Try it if MP4 rejects one of the codecs.

Each input gets its own output. Multiple files are processed in order. The script keeps the originals and picks an unused output name such as `fight.mp4` or `fight-2.mp4`. Stream segments are processed separately.

## From a terminal in this folder

```powershell
node remux.mjs "E:\Video\fight.ts" "another.m2ts"
node remux.mjs --mkv "fight.ts"
node remux.mjs --plan "fight.ts"
```

`--plan` shows the container, codecs and destination without writing files. Container compatibility is checked during remuxing.

The script copies every video and audio track using FFmpeg with `-c copy`. It skips separate subtitles, cover art and data streams. If the container rejects a track, the script reports an error and continues with the next file. The exit code is 1 if any file failed.

## Us

Homepage [666.io](https://666.io). If you want to help, suggest an idea or just talk, come by.
