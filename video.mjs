#!/usr/bin/env node
import {parseArgs} from 'node:util'
import {resolve} from 'node:path'
import {createInterface} from 'node:readline/promises'
import {inspect} from './src/media.mjs'
import {operations} from './src/operations.mjs'

const [cmd,...args]=process.argv.slice(2)
const actions={
  shorts:['[--draft] [--fit] [--plan]','draft','fit','plan'],
  remux:['[--mkv] [--plan]','mkv','plan'],
  'extract-audio':['--track 1 [--wav]','track','wav'],
  mute:[''],
  cut:['--from 2.5 --to 00:12 [--exact]','from','to','exact'],
  join:[''],
  compress:['--mb 25','mb'],
  frames:['--at 3.5 | --every 2 | --all','at','every','all'],
  'contact-sheet':['']
}
function help(){
  console.log('CLI Video Tools\nnode video.mjs <команда> [параметры] "файл" ...')
  for (const [command,[usage]] of Object.entries(actions)) console.log('  '+command.padEnd(17)+usage)
  console.log('Результаты сохраняются рядом с исходниками. Для join важен порядок файлов.')
}

async function ask(options) {
  const rl=createInterface({input:process.stdin,output:process.stdout})
  const lines=rl[Symbol.asyncIterator]()
  async function answer(prompt) {
    process.stdout.write(prompt)
    const {value,done}=await lines.next()
    if (done) throw Error('Ввод отменён')
    return value.trim()
  }
  try {
    if (cmd==='cut') {
      options.from=await answer('Начало в секундах или ММ:СС [0] > ')||'0'
      options.to=await answer('Конец [до конца ролика] > ')||undefined
    }
    if (cmd==='compress') options.mb=await answer('Максимальный размер в МБ [25] > ')||'25'
    if (cmd==='frames') {
      const step=await answer('Интервал в секундах [1], @3.5 для одного кадра, all для всех > ')
      if (step.startsWith('@')) options.at=step.slice(1)
      else if (step==='all') options.all=true
      else options.every=step||'1'
    }
  } finally { rl.close() }
}

async function main(){
  if (!cmd || cmd==='--help' || cmd==='-h') return help()
  if (!Object.hasOwn(actions,cmd)) throw Error('Неизвестная команда '+cmd+'. См. --help')
  const options={help:{type:'boolean',short:'h'},ask:{type:'boolean'}}
  for (const key of actions[cmd].slice(1)) options[key]={type:['all','exact','wav','draft','fit','mkv','plan'].includes(key)?'boolean':'string'}
  const {values,positionals}=parseArgs({args,options,allowPositionals:true})
  if (values.help || !positionals.length) return help()
  if (values.ask) await ask(values)
  const paths=positionals.map(p=>resolve(p))
  if (cmd==='join') return operations.join(paths.map(inspect))
  for (const path of paths) {
    try {
      console.log(path)
      const file=inspect(path)
      if (cmd!=='extract-audio' && !file.video) throw Error('Нет видеодорожки')
      await operations[cmd](file,values)
    } catch (error) {
      console.error(error.message)
      process.exitCode=1
    }
  }
}
main().catch(error=>{console.error(error.message);process.exitCode=1})
