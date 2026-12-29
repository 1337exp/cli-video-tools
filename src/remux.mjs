import {execFileSync} from 'node:child_process'
import {destination,inspect,publish} from './media.mjs'

function mediaTracks({streams}) {
  const tracks=streams.filter(s=>s.codec_type==='audio' ||
    (s.codec_type==='video' && !s.disposition?.attached_pic))
  return tracks
}

// Copy all video and audio tracks without transcoding.
// Переносим все дорожки видео и аудио без перекодирования.
export function remux(source,{mkv,plan}) {
  const ext=mkv?'mkv':'mp4'
  const file=source.path,container=source.format.format_name
  const tracks=mediaTracks(source),skipped=source.streams.length-tracks.length
  console.log(container+' → '+ext+'   '+tracks.map(s=>'#'+s.index+' '+s.codec_name).join(', '))
  if (skipped) console.log('Пропущено потоков вне видео и аудио: '+skipped)
  if (plan) return console.log('→ '+destination(source,'','.'+ext))
  publish(source,'','.'+ext,temp=>{
    execFileSync('ffmpeg',['-hide_banner','-nostdin','-n','-loglevel','warning','-stats',
      '-fflags','+genpts','-i',file,...tracks.flatMap(s=>['-map','0:'+s.index]),
      '-c','copy',...(ext==='mp4'?['-movflags','+faststart']:[]),temp],{stdio:'inherit'})
    const result=mediaTracks(inspect(temp))
    if (result.length!==tracks.length || tracks.some((s,i)=>
      result[i].codec_type!==s.codec_type || result[i].codec_name!==s.codec_name ||
      result[i].nb_frames==='0')) throw Error('Проверка дорожек не прошла')
  })
}
