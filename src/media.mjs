import {execFileSync} from 'node:child_process'
import {existsSync, mkdtempSync, renameSync, rmSync, statSync} from 'node:fs'
import {join, parse} from 'node:path'

// Inspect the primary video and all audio streams, excluding cover art.
// Читаем основное видео и все аудиодорожки, пропускаем обложки.
export function inspect(path) {
  const stat=statSync(path)
  if (!stat.isFile()) throw Error('Нужен файл')
  const {streams,format}=JSON.parse(execFileSync('ffprobe',[
    '-v','error','-show_format','-show_streams','-show_data_hash','sha256','-of','json',path
  ],{encoding:'utf8',stdio:['ignore','pipe','inherit']}))
  const video=streams.find(s=>s.codec_type==='video' && !s.disposition?.attached_pic)
  const audio=streams.filter(s=>s.codec_type==='audio')
  const duration=Number(video?.duration)||Number(format.duration)||0
  return {path,video,audio,duration,streams,format,size:stat.size,...parse(path)}
}

export function ff(args,input,{concat=false}={}) {
  // The muxer can correct overlapping AAC priming timestamps at a join.
  // На стыке разрешаем FFmpeg исправить наложение стартовых меток AAC.
  const errors=concat?['-v','warning']:['-v','error','-xerror']
  return execFileSync('ffmpeg',['-hide_banner','-nostdin',...errors,'-n',...args],
    {input,stdio:['pipe','pipe','inherit'],maxBuffer:32*1024*1024})
}

// Preview and export share the same collision-free name.
// Предпросмотр и экспорт выбирают имя по одним правилам.
export function destination(file,suffix,extension) {
  const root=join(file.dir,file.name+suffix)
  let dest=root+extension
  for (let i=2;existsSync(dest);i++) dest=root+'-'+i+extension
  return dest
}

// Every operation writes into a private directory on the destination volume.
// Работаем во временной папке рядом с результатом, сохраняем только готовый файл.
export function publish(file,suffix,extension,write) {
  const scratch=mkdtempSync(join(file.dir,'.video-tools-'))
  const temp=join(scratch,'result'+extension)
  try {
    write(temp,scratch)
    if (extension && (!existsSync(temp)||!statSync(temp).size)) throw Error('Пустой результат')
    const dest=destination(file,suffix,extension)
    renameSync(temp,dest)
    console.log('→ '+dest)
  } finally {
    rmSync(scratch,{recursive:true,force:true})
  }
}

export function number(text,label) {
  const value=Number(String(text).trim().replace(',','.'))
  if (!Number.isFinite(value)||value<=0) throw Error(label+' должно быть больше нуля')
  return value
}

export function seconds(value) {
  const text=String(value).trim().replace(',','.')
  if (!/^(?:\d+:){0,2}\d+(?:\.\d+)?$/.test(text)) throw Error('Укажи секунды или ЧЧ:ММ:СС.ммм')
  const parts=text.split(':').map(Number)
  if (parts.some((x,i)=>!Number.isFinite(x)||(i>0 && x>=60))) throw Error('Неверное время '+text)
  return parts.reduce((total,x)=>total*60+x,0)
}

export function requireDuration(file) {
  if (!(file.duration>0)) throw Error('Не удалось определить длительность')
  return file.duration
}

export function container(file) {
  const ext=file.ext.toLowerCase()
  return ['.mp4','.mkv','.mov','.webm','.ts','.avi','.m4v'].includes(ext)
    ? (ext==='.m4v'?'.mp4':ext) : '.mkv'
}
