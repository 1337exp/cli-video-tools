import {execFileSync} from 'node:child_process'
import {existsSync, renameSync, statSync, unlinkSync} from 'node:fs'
import {join, parse, resolve} from 'node:path'
import {randomUUID} from 'node:crypto'
import {parseArgs} from 'node:util'

const {values, positionals} = parseArgs({allowPositionals:true, options:{
  mkv:{type:'boolean'}, plan:{type:'boolean'}, help:{type:'boolean',short:'h'}
}})
const ext = values.mkv ? 'mkv' : 'mp4'
if (values.help || !positionals.length) {
  console.log('node remux.mjs [--mkv] [--plan] "video.ts" ["video2.ts" ...]')
  console.log('Каждый файл → отдельный MP4 рядом с исходником. Видео и звук без перекодирования.')
  console.log('--mkv   контейнер MKV     --plan   показать дорожки без записи')
  process.exit(0)
}

function inspect(file) {
  const json=execFileSync('ffprobe',['-v','error','-show_entries',
    'stream=index,codec_type,codec_name,nb_frames:stream_disposition=attached_pic:format=format_name',
    '-of','json',file],{encoding:'utf8',stdio:['ignore','pipe','inherit']})
  const {streams,format}=JSON.parse(json)
  const tracks=streams.filter(s=>s.codec_type==='audio' ||
    (s.codec_type==='video' && !s.disposition?.attached_pic))
  if (!tracks.some(s=>s.codec_type==='video')) throw Error('Нет видеодорожки')
  return {tracks, skipped:streams.length-tracks.length, container:format.format_name}
}

function destination(file) {
  const {dir,name}=parse(file)
  const base=join(dir,name)
  let out=base+'.'+ext
  for (let i=2;existsSync(out);i++) out=base+'-'+i+'.'+ext
  return out
}

function remux(file) {
  if (!statSync(file).isFile()) throw Error('Нужен локальный видеофайл')
  const {tracks,skipped,container}=inspect(file)
  const out=destination(file)
  console.log(container+' → '+ext+'   '+tracks.map(s=>'#'+s.index+' '+s.codec_name).join(', '))
  if (skipped) console.log('Пропущено потоков вне видео и аудио: '+skipped)
  console.log('→ '+out)
  if (values.plan) return

  // Keep the extension so FFmpeg picks the right muxer. Only publish a
  // complete, checked file. A failed operation never removes the source.
  const temp=join(parse(file).dir,'.remux-'+randomUUID()+'.part.'+ext)
  try {
    execFileSync('ffmpeg',['-hide_banner','-nostdin','-n','-loglevel','warning','-stats',
      '-fflags','+genpts','-i',file,...tracks.flatMap(s=>['-map','0:'+s.index]),
      '-c','copy',...(ext==='mp4'?['-movflags','+faststart']:[]),temp],{stdio:'inherit'})
    const result=inspect(temp).tracks
    if (result.length!==tracks.length || tracks.some((s,i)=>
      result[i].codec_type!==s.codec_type || result[i].codec_name!==s.codec_name ||
      result[i].nb_frames==='0')) throw Error('Проверка дорожек не прошла')
    if (existsSync(out)) throw Error('Имя результата уже занято. Запусти ещё раз.')
    renameSync(temp,out)
    console.log('Готово')
  } finally {
    if (existsSync(temp)) unlinkSync(temp)
  }
}

for (const path of positionals) {
  console.log('\n'+path)
  try {
    remux(resolve(path))
  } catch (error) {
    const missing=error.code==='ENOENT' && error.syscall?.startsWith('spawn')
    if (missing) console.error('Проверь наличие ffmpeg и ffprobe в PATH.')
    else if (error.status) console.error('Ошибка FFmpeg/FFprobe. Подробности выше.'+
      (ext==='mp4'?' Если кодек не совместим с MP4, попробуй --mkv.':''))
    else console.error(error.message)
    process.exitCode=1
  }
}
