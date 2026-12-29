import {execFileSync, spawn} from 'node:child_process'
import {existsSync, statSync, renameSync} from 'node:fs'
import {join, parse, resolve} from 'node:path'
import {once} from 'node:events'
import {pipeline} from 'node:stream/promises'
import {makeEdges} from './edges.mjs'

const args = process.argv.slice(2)
const flags = args.filter(arg=>arg.startsWith('--'))
const files = args.filter(arg=>!arg.startsWith('--'))
const draft = flags.includes('--draft'), fit = flags.includes('--fit')
const plan = flags.includes('--plan')
const width = draft ? 360 : 1080, height = width*16/9
const unknown = flags.find(f=>!['--fit','--draft','--plan','--help'].includes(f))
if (unknown) {
  console.error('Неизвестный параметр',unknown)
  process.exit(1)
}
if (!files.length || flags.includes('--help')) {
  console.log('node shorts.mjs [--draft] [--fit] [--plan] "video.mp4" ...')
  console.log('По умолчанию 1080×1920, центр как в варианте E. Результат рядом с исходником.')
  console.log('--draft  360×640     --fit  весь кадр     --plan  проверить без рендера')
  process.exit(0)
}

function probe(file) {
  return JSON.parse(execFileSync('ffprobe',['-v','error','-show_streams','-show_format',
    '-of','json',file],{encoding:'utf8',stdio:['ignore','pipe','inherit']}))
}
function ratio(value) {
  const [a,b]=String(value).split(/[/:]/).map(Number)
  return a>0 && b>0 ? a/b : 0
}
function inspect(file) {
  if (!statSync(file).isFile()) throw Error('Укажи путь к видеофайлу')
  const {streams,format} = probe(file)
  const video=streams.find(s=>s.codec_type==='video' && !s.disposition?.attached_pic)
  const audio=streams.find(s=>s.codec_type==='audio')
  if (!video) throw Error('В файле нет видеодорожки')
  const rotation=video.side_data_list?.find(s=>s.rotation!=null)?.rotation ?? video.tags?.rotate ?? 0
  const dar=video.width*(ratio(video.sample_aspect_ratio)||1)/video.height
  const aspect=Math.abs(rotation)%180===90 ? 1/dar : dar
  // For a landscape clip the E window is 6:5. Keep narrower sources
  // whole; a clip taller than 9:16 gets side bars in either mode.
  const visible=fit ? aspect : Math.min(1.2,aspect)
  const even=x=>2*Math.max(1,Math.round(x/2))
  const win=Math.min(height,even(width/visible))
  if (win<8) throw Error('Слишком широкий исходник')
  const scaledWidth=aspect===visible && win<height ? width : even(win*aspect)
  const filters=['scale='+scaledWidth+':'+win+':flags=lanczos','setsar=1']
  if (scaledWidth>width) filters.push('crop='+width+':'+win+':exact=1')
  if (scaledWidth<width) filters.push('pad='+width+':'+win+':(ow-iw)/2:0')
  const avg=ratio(video.avg_frame_rate), nominal=ratio(video.r_frame_rate)
  const rate=nominal && (!avg || Math.abs(nominal-avg)<.01)
    ? video.r_frame_rate : avg ? video.avg_frame_rate : '30/1'
  // Generate a constant clock from timestamps for variable-rate phone
  // recordings. Honour a delayed picture start relative to the audio.
  filters.unshift('fps=fps='+rate+':start_time=0:round=near')
  const duration=Number(video.duration)||Number(format.duration)||0
  const {dir,name}=parse(file)
  const stem=join(dir,name+'-shorts'+(fit?'-fit':'')+(draft?'-draft':''))
  let output=stem+'.mp4'
  for (let k=2;existsSync(output);k++) output=stem+'-'+k+'.mp4'
  return {video,audio,win,filter:filters.join(','),rate,duration,output}
}

async function convert(file) {
  const {video,audio,win,filter,rate,duration,output}=inspect(file)
  const sound=!audio ? ['-an'] : ['-map','1:'+audio.index,'-c:a',
    ...(audio.codec_name==='aac' ? ['copy'] : ['aac','-b:a','224k'])]
  console.log('\n'+file)
  console.log(width+'×'+height+', окно '+width+'×'+win+', '+Number(ratio(rate).toFixed(3))+' fps, '+
    (!audio?'без звука':audio.codec_name==='aac'?'AAC без перекодирования':'звук в AAC'))
  console.log('→ '+output)
  if (plan) return

  const frame=makeEdges(width,height,win)
  const temp=output+'.'+process.pid+'.part.mp4'
  const ff=['-nostdin','-v','error','-xerror','-n']
  const decoder=spawn('ffmpeg',[...ff,'-i',file,'-map','0:'+video.index,'-vf',filter,
    '-pix_fmt','rgb24','-f','rawvideo','pipe:1'],{stdio:['ignore','pipe','inherit']})
  const encoder=spawn('ffmpeg',[...ff,'-f','rawvideo','-pixel_format','rgb24',
    '-video_size',width+'x'+height,'-framerate',rate,'-i','pipe:0',...(audio?['-i',file]:[]),
    '-map','0:v:0',...sound,'-vf','scale=out_color_matrix=bt709:out_range=tv,setsar=1',
    '-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709',
    '-c:v','libx264','-preset',draft?'veryfast':'fast','-crf',draft?'16':'14',
    '-pix_fmt','yuv420p','-movflags','+faststart',temp],{stdio:['pipe','ignore','inherit']})
  const pixels=Buffer.alloc(width*win*3)
  let pos=0, count=0, last=Date.now()
  async function* transform(chunks) {
    for await (const chunk of chunks) {
      for (let offset=0;offset<chunk.length;) {
        const n=Math.min(pixels.length-pos,chunk.length-offset)
        chunk.copy(pixels,pos,offset,offset+n)
        pos+=n
        offset+=n
        if (pos!==pixels.length) continue
        yield frame(pixels)
        pos=0
        count++
        if (Date.now()-last>3000) {
          const sec=count/ratio(rate)
          console.log(duration ? Math.min(99,Math.floor(100*sec/duration))+'%' : sec.toFixed(1)+' с')
          last=Date.now()
        }
      }
    }
  }
  try {
    const [[readCode],[writeCode]]=await Promise.all([
      once(decoder,'close'),once(encoder,'close'),pipeline(decoder.stdout,transform,encoder.stdin)
    ])
    if (pos || !count || readCode!==0 || writeCode!==0) throw Error('FFmpeg не завершил сборку')
    const result=probe(temp).streams
    const v=result.find(s=>s.codec_type==='video')
    if (v?.width!==width || v.height!==height || Number(v.nb_frames)!==count ||
        (audio && !result.some(s=>s.codec_type==='audio'))) throw Error('Ошибка проверки MP4')
    if (existsSync(output)) throw Error('Путь уже занят. Готовая копия — '+temp)
    renameSync(temp,output)
    console.log('Готово, кадров '+count)
  } finally {
    if (decoder.exitCode===null) decoder.kill()
    if (encoder.exitCode===null) encoder.kill()
  }
}

for (const filename of files) {
  try { await convert(resolve(filename)) }
  catch (error) {
    console.error(filename,'—',error.message)
    process.exitCode=1
  }
}
