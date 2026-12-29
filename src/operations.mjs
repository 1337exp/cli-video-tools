import {shorts} from './shorts.mjs'
import {remux} from './remux.mjs'
import {existsSync, mkdirSync, readdirSync, statSync, unlinkSync, writeFileSync} from 'node:fs'
import {join as pathJoin} from 'node:path'
import {ff, inspect, number, seconds, container, requireDuration, publish} from './media.mjs'

const av=['-map','0:V:0','-map','0:a?']
const copy=['-c','copy']
const faststart=['-movflags','+faststart']
const encode=['-vf','pad=ceil(iw/2)*2:ceil(ih/2)*2','-c:v','libx264','-preset','fast','-pix_fmt','yuv420p']

function extract(file,{track='1',wav}) {
  const index=Number(track)-1
  const audio=file.audio[index]
  if (!Number.isInteger(index)||!audio) throw Error('Нет дорожки '+track+'. Доступно: '+file.audio.length)
  const extensions={aac:'.m4a',alac:'.m4a',mp3:'.mp3',flac:'.flac',opus:'.opus',vorbis:'.ogg',ac3:'.ac3'}
  const ext=wav?'.wav':extensions[audio.codec_name]??(audio.codec_name.startsWith('pcm_')?'.wav':'.mka')
  publish(file,'-audio'+(index?'-'+(index+1):''),ext,out=>{
    ff(['-i',file.path,'-map','0:'+audio.index,'-c:a',wav?'pcm_s24le':'copy',out])
  })
}

function mute(file) {
  publish(file,'-mute',container(file),out=>{
    ff(['-i',file.path,'-map','0:V','-an',...copy,out])
  })
}

function cut(file,{from,to,exact}) {
  if (from==null && to==null) throw Error('Укажи --from или --to')
  const start=seconds(from??0), end=to==null?null:seconds(to)
  if (file.duration && start>=file.duration) throw Error('Начало за пределами ролика')
  if (end!=null && end<=start) throw Error('Конец должен быть позже начала')
  publish(file,'-cut',exact?'.mp4':container(file),out=>{
    const length=end==null?[]:['-t',String(end-start)]
    const codecs=exact?[...encode,'-crf','16','-c:a','aac','-b:a','224k',...faststart]:copy
    ff(['-ss',String(start),'-i',file.path,...length,...av,...codecs,out])
  })
}

// Concat demuxer matches streams by position. Reject differing layouts before writing.
// Для склейки важны порядок потоков, параметры кодеков и шкала времени.
function layout(file) {
  if (!file.video) throw Error('Нет видео: '+file.path)
  const keys=['index','codec_name','codec_type','time_base','profile','width','height','pix_fmt',
    'sample_aspect_ratio','sample_rate','channels','channel_layout','extradata_hash']
  return JSON.stringify([file.video,...file.audio].map(s=>[
    ...keys.map(k=>s[k]),s.side_data_list?.find(d=>d.rotation!=null)?.rotation??0
  ]))
}

function join(files) {
  if (files.length<2) throw Error('Для склейки нужны минимум два файла')
  const first=files[0], expected=layout(first)
  for (const [i,file] of files.entries()) {
    console.log((i+1)+'. '+file.path)
    if (expected!==layout(file)) throw Error('Дорожки несовместимы для склейки без перекодирования: '+file.base)
    if (/[\r\n]/.test(file.path)) throw Error('Перенос строки в имени файла')
  }
  publish(first,'-joined',container(first),(out,tmp)=>{
    const manifest=pathJoin(tmp,'join.ffconcat')
    const entries=files.map(f=>"file 'file:"+f.path.replaceAll('\\','/').replaceAll("'","'\\''")+"'")
    writeFileSync(manifest,entries.join('\n')+'\n')
    ff(['-f','concat','-safe','0','-protocol_whitelist','file','-i',manifest,...av,...copy,out],undefined,{concat:true})
    const result=inspect(out)
    if (!result.video || result.audio.length!==first.audio.length) throw Error('Неполная склейка')
  })
}

function compress(file,{mb='25'}) {
  const seconds=requireDuration(file), bytes=Math.floor(number(mb,'МБ')*1e6)
  if (file.size<=bytes) {
    console.log('Исходник уже укладывается в лимит. Копия не нужна.')
    return
  }
  const budget=Math.floor(bytes*8*.95/seconds)
  const audioRate=file.audio.length?Math.min(160000,Math.max(48000,Math.floor(budget*.13))):0
  let bitrate=budget-audioRate
  if (bitrate<50000) throw Error('Слишком маленький лимит для такой длительности')
  publish(file,'-compressed','.mp4',(out,tmp)=>{
    const audio=audioRate?['-map','0:a:0','-c:a','aac','-ac','2','-b:a',String(audioRate)]:['-an']
    for (let attempt=0;attempt<3;attempt++) {
      const base=['-i',file.path,'-map','0:V:0',...encode,'-b:v',String(bitrate),
        '-passlogfile',pathJoin(tmp,'pass'+attempt)]
      console.log('Два прохода, видео '+Math.round(bitrate/1000)+' кбит/с')
      ff([...base,'-pass','1','-an','-f','null','-'])
      ff([...base,'-pass','2',...audio,...faststart,out])
      const actual=statSync(out).size
      if (actual<=bytes) {
        console.log((actual/1e6).toFixed(3)+' МБ')
        return
      }
      unlinkSync(out)
      bitrate=Math.floor((bitrate+audioRate)*bytes/actual*.93-audioRate)
      if (bitrate<50000) break
    }
    throw Error('Лимит не достигнут. Попробуй увеличить --mb.')
  })
}

function frames(file,{at,every,all}) {
  if ([at,every,all].filter(x=>x!=null).length>1) throw Error('Выбери один режим: --at, --every или --all')
  if (at!=null) {
    const t=seconds(at)
    if (file.duration && t>=file.duration) throw Error('Кадр за пределами ролика')
    return publish(file,'-frame-'+t,'.png',out=>{
      ff(['-ss',String(t),'-i',file.path,'-map','0:V:0','-frames:v','1','-update','1',out])
    })
  }
  const filter=all?[]:['-vf','select=gte(t-start_t\\,selected_n*'+number(every??1,'Значение --every')+')']
  publish(file,'-frames','',out=>{
    mkdirSync(out)
    const pattern=pathJoin(out.replaceAll('%','%%'),'frame-%06d.png')
    ff(['-i',file.path,'-map','0:V:0',...filter,'-fps_mode','passthrough',pattern])
    if (!readdirSync(out).length) throw Error('Не удалось извлечь кадры')
  })
}

// Seek directly to each sample so a contact sheet need not decode an entire film.
// Для миниатюр перемещаемся по времени, не декодируя весь фильм подряд.
function sheet(file) {
  const duration=requireDuration(file)
  const font='C:/Windows/Fonts/consolab.ttf'
  const tiles=[]
  const rate=file.video.avg_frame_rate.split('/').map(Number)
  const interval=rate[0]>0?rate[1]/rate[0]:.1
  const last=Math.max(0,duration-interval*1.1)
  for (let i=0;i<16;i++) {
    const t=Math.min(last,duration*(i+.5)/16)
    const stamp=[Math.floor(t/3600),Math.floor(t/60)%60,Math.floor(t)%60]
      .map(x=>String(x).padStart(2,'0')).join('\\:')+'.'+Math.floor(t*10)%10
    const scale='scale=384:216:force_original_aspect_ratio=decrease,pad=384:216:(ow-iw)/2:(oh-ih)/2,setsar=1'
    const label=existsSync(font)?",drawtext=fontfile='C\\:/Windows/Fonts/consolab.ttf':text='"+stamp+
      "':fontcolor=white:fontsize=16:box=1:boxborderw=5:boxcolor=black@0.72:x=10:y=h-th-9":''
    const buf=ff(['-ss',String(t),'-i',file.path,'-map','0:V:0','-frames:v','1','-vf',scale+label,
      '-pix_fmt','rgb24','-f','rawvideo','-'])
    if (buf.length!==384*216*3) throw Error('Нет кадра на '+t.toFixed(2)+' с')
    tiles.push(buf)
  }
  publish(file,'-sheet','.jpg',out=>{
    ff(['-f','rawvideo','-pixel_format','rgb24','-video_size','384x216','-i','-',
      '-vf','tile=4x4:padding=4:margin=4:color=0x141820','-frames:v','1','-q:v','2','-update','1',out],Buffer.concat(tiles))
  })
}

export const operations={shorts,remux,'extract-audio':extract,mute,cut,join,compress,frames,'contact-sheet':sheet}
