import {test,after} from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync,spawnSync} from 'node:child_process'
import {mkdtempSync,statSync,readdirSync,rmSync,readFileSync,existsSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {inspect,seconds} from '../src/media.mjs'

const dir=mkdtempSync(join(tmpdir(),'video-tools-'))
after(()=>rmSync(dir,{recursive:true,force:true}))
const cli=fileURLToPath(new URL('../video.mjs',import.meta.url))
const file=name=>join(dir,name)
const stem="Тест №1 [a] O'Neil"
const source=file(stem+'.mp4')
const out=suffix=>file(stem+suffix)
const run=(...args)=>execFileSync(process.execPath,[cli,...args],{cwd:dir,encoding:'utf8',stdio:'pipe'})
const ff=(...args)=>execFileSync('ffmpeg',['-v','error','-n',...args],{encoding:'utf8'})
const hash=(path,stream)=>ff('-i',path,'-map',stream,'-c','copy','-f','hash','-')
ff('-f','lavfi','-i','testsrc2=s=320x180:r=30:d=3','-f','lavfi','-i','anullsrc=r=48000:cl=stereo',
  '-t','3','-c:v','libx264','-preset','veryfast','-crf','12','-g','30','-c:a','aac',source)
const original=readFileSync(source)

test('time parsing',()=>{
  assert.equal(seconds('1:02:03,5'),3723.5)
  for (const bad of ['1:61','-1','abc','']) assert.throws(()=>seconds(bad))
})
test('extract and mute copy packets, duplicate names are safe',()=>{
  run('extract-audio',source)
  assert.equal(hash(out('-audio.m4a'),'0:a'),hash(source,'0:a'))
  run('mute',source,source)
  assert.equal(inspect(out('-mute.mp4')).audio.length,0)
  assert.equal(hash(out('-mute-2.mp4'),'0:v'),hash(source,'0:v'))
  assert.deepEqual(readFileSync(source),original)
})
test('fast and accurate cuts, invalid range',()=>{
  run('cut','--from','1','--to','2',source)
  assert.ok(Math.abs(inspect(out('-cut.mp4')).duration-1)<.12)
  run('cut','--from','0.4','--to','1.6','--exact',source)
  assert.equal(Number(inspect(out('-cut-2.mp4')).video.nb_frames),36)
  assert.throws(()=>run('cut','--from','2','--to','1',source))
})
test('join video and audio, reject incompatible tracks',()=>{
  run('join',source,source)
  const joined=inspect(out('-joined.mp4'))
  assert.equal(Number(joined.video.nb_frames),180)
  assert.equal(joined.audio.length,1)
  assert.ok(Math.abs(joined.duration-6)<.08)
  const different=file('other.mp4')
  ff('-i',source,'-an','-vcodec','copy',different)
  assert.throws(()=>run('join',source,different))
  assert.equal(existsSync(out('-joined-2.mp4')),false)
})
test('two-pass size cap and audio',()=>{
  run('compress','--mb','0.1',source)
  const compressed=inspect(out('-compressed.mp4'))
  assert.ok(compressed.size<=100000)
  assert.equal(compressed.video.codec_name,'h264')
  assert.equal(compressed.audio.length,1)
})
test('PNG series, single frame, contact sheet',()=>{
  run('frames','--every','0.5',source)
  assert.equal(readdirSync(out('-frames')).length,6)
  run('frames','--at','0,3',source)
  assert.equal(inspect(out('-frame-0.3.png')).video.codec_name,'png')
  run('contact-sheet',source)
  const {video}=inspect(out('-sheet.jpg'))
  assert.deepEqual([video.width,video.height],[1556,884])
})
test('launcher groups, documentation and CLI routing',()=>{
  const root=fileURLToPath(new URL('../',import.meta.url))
  const bin=join(root,'bin')
  const names=readdirSync(bin).filter(name=>name.endsWith('.cmd'))
  assert.equal(names.length,13)
  const docs=['README.md','README.ru.md'].map(name=>readFileSync(join(root,name),'utf8'))
  for (const name of names) {
    const launcher=readFileSync(join(bin,name),'utf8')
    const command=launcher.match(/video\.mjs" (\S+)/)?.[1]
    assert.ok(command,name)
    const prefix=command==='shorts'?'Shorts-':command==='remux'?'Remux-':'Video-'
    assert.ok(name.startsWith(prefix),name)
    for (const doc of docs) assert.ok(doc.includes(name),name)
  }
})
test('planning does not create media files',()=>{
  const before=readdirSync(dir)
  assert.match(run('shorts','--plan','--fit',source),/1080×608/)
  assert.match(run('remux','--plan','--mkv',source),/\.mkv/)
  assert.deepEqual(readdirSync(dir),before)
})
test('shorts, remux and batch failure handling',()=>{
  run('shorts','--draft',source)
  assert.equal(inspect(out('-shorts-draft.mp4')).video.height,640)
  run('remux','--mkv',source)
  assert.equal(inspect(out('.mkv')).audio.length,1)
  const r=spawnSync(process.execPath,[cli,'extract-audio','--wav',file('missing.mp4'),source])
  assert.equal(r.status,1)
  assert.ok(statSync(out('-audio.wav')).size>44)
  assert.equal(readdirSync(dir).some(name=>name.startsWith('.video-tools-')),false)
})
