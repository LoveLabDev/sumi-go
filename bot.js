'use strict';
if(typeof importScripts==='function'&&typeof Go==='undefined')importScripts('go.js','neural.js')
function makeBot(network){
  const {A,side,near,group,groups,play}=Go
  function rough(s,level){
    const choices=[]
    if(!s.left[side(s.turn)])return -1
    for(let p=0;p<A;p++)if(!s.b[p]&&p!==s.ko){
      if(near[p].every(q=>s.b[q]===s.turn))continue
      const t=play(s,p)
      if(!t)continue
      const taken=t.captures[side(s.turn)]-s.captures[side(s.turn)]
      const libs=group(t.b,p).libs.length
      if(libs===1&&!taken)continue
      const x=p%19,y=Math.floor(p/19),edge=Math.min(x,18-x,y,18-y)
      let v=(edge===2||edge===3?2:edge<=1?-1:0)+taken*5
      for(const q of near[p])if(s.b[q]){
        const chain=group(s.b,q)
        if(chain.c===s.turn&&chain.libs.length===1)v+=4
        if(chain.c!==s.turn&&chain.libs.length===2)v+=1.8
      }
      choices.push({p,v:v+Math.random()*(level===1?10:4)})
    }
    if(!choices.length||(s.moves>165&&s.passes&&choices.every(x=>x.v<9)))return -1
    choices.sort((a,b)=>b.v-a.v)
    return choices[Math.floor(Math.random()*Math.min(choices.length,level===1?40:4))].p
  }
  function evaluate(s,temp){
    const {policy,value,ownership}=network.run(s)
    const options=[]
    if(s.left[side(s.turn)])for(let p=0;p<A;p++){
      if(s.b[p]||s.ko===p)continue
      if(!near[p].some(q=>!s.b[q])&&!play(s,p))continue
      options.push({p,logit:policy[p]})
    }
    options.push({p:-1,logit:policy[A]})
    options.sort((a,b)=>b.logit-a.logit)
    const top=options[0].logit
    let total=0
    for(const o of options){
      o.prob=Math.exp((o.logit-top)/temp)
      if(o.p===-1&&o.logit<top-1.6)o.prob=0
      total+=o.prob
    }
    for(const o of options)o.prob/=total
    return {options,value,ownership,visits:1,sum:value,s}
  }
  function sample(list){
    let u=Math.random()
    for(const o of list)if((u-=o.prob)<=0)return o.p
    return list[0].p
  }
  function visit(node){
    const scale=.94*Math.sqrt(node.visits)
    let best=-Infinity,move
    for(const o of node.options){
      const child=o.child
      const q=child?-child.sum/child.visits:node.value-.095
      const score=q+o.prob*scale/(1+(child?child.visits:0))
      if(score>best){best=score;move=o}
      if(!child&&score<best)break
    }
    let val
    if(move.p===-1&&node.s.passes)val=node.value
    else if(!move.child){
      move.child=evaluate(play(node.s,move.p),1.04)
      val=-move.child.value
    }else val=-visit(move.child)
    node.sum+=val
    node.visits++
    return val
  }
  function choose(s,level){
    if(!s.left[side(s.turn)])return -1
    if(!network)return rough(s,level)
    const start=performance.now()
    const root=evaluate(s,[0,2.4,1.82,1.22,.91,.98][level])
    const top=root.options[0]
    if(top.p===-1)return -1
    if(level<4){
      if(level===1&&Math.random()<.54&&s.moves<160)return rough(s,1)
      if(level===2&&Math.random()<.14&&s.moves<130)return rough(s,2)
      if(s.moves>155&&s.passes&&root.options.find(x=>x.p===-1).logit>top.logit-1.55)return -1
      return sample(root.options)
    }
    if(s.moves<2)return sample(root.options)
    const limit=level===5?32:6, wait=level===5?1750:450
    while(network.simd&&root.visits<limit&&performance.now()-start<wait)visit(root)
    const priority=o=>o.child?o.child.visits-o.child.sum/o.child.visits:o.prob
    return root.options.sort((a,b)=>priority(b)-priority(a))[0].p
  }
  function dead(s){
    if(!network||s.moves<25)return []
    const {ownership}=network.run(s)
    return groups(s.b).filter(g=>g.pts.reduce((a,p)=>a+Math.tanh(ownership[p])*s.turn*g.c,0)/g.pts.length<-.66).flatMap(g=>g.pts)
  }
  // Review uses the strongest search, regardless of the opponent setting.
  // Compare the two resulting boards from the same player's perspective.
  function analyse(s,played,previousBest){
    const c=s.turn, k=side(c),name=Go.coord
    let best=previousBest
    if(!Number.isInteger(best)||!play(s,best)){
      if(!network)best=rough(s,5)
      else{
        const start=performance.now(),root=evaluate(s,.98)
        if(root.options[0].p!==-1&&s.moves>0)
          while(network.simd&&root.visits<32&&performance.now()-start<1550)visit(root)
        const rank=o=>o.child?o.child.visits-o.child.sum/o.child.visits:o.prob
        best=root.options.sort((a,b)=>rank(b)-rank(a))[0].p
      }
    }
    const before=groups(s.b)
    const situation=p=>{
      const t=play(s,p)
      const net=network?.run(t)
      const output={p,lead:net?-net.lead:null,value:net?-net.value:null}
      if(p===-1){
        output.reason=!s.left[k]?'В чаше больше нет камней.':s.passes?'Второй пас завершает игру и открывает подсчёт.':'Выгодных продолжений не видно. Ход внутри своей территории может стоить очка.'
        output.risk='Пас отдаёт инициативу, пока на доске есть выгодный ход.'
        return output
      }
      const mine=group(t.b,p),lib=mine.libs.length
      const taken=t.captures[k]-s.captures[k]
      const own=before.filter(g=>g.c===c)
      const joined=own.filter(g=>g.libs.includes(p))
      const rescued=own.filter(g=>g.libs.length===1&&group(t.b,g.pts[0]).libs.length>=2)
      const threatened=before.filter(g=>g.c!==c&&g.libs.length>1&&g.libs.includes(p)&&t.b[g.pts[0]]&&group(t.b,g.pts[0]).libs.length===1)
      const urgent=own.filter(g=>g.libs.length===1&&group(t.b,g.pts[0]).libs.length===1&&g.libs[0]!==t.ko)
        .sort((a,b)=>b.pts.length-a.pts.length)[0]
      const x=p%19,y=Math.floor(p/19),dx=Math.min(x,18-x),dy=Math.min(y,18-y)
      const line=Math.min(dx,dy)+1
      const adjacent=near[p].filter(q=>s.b[q]===-c)
      const dist=q=>Math.abs(q%19-x)+Math.abs(Math.floor(q/19)-y)
      const corner=Math.max(dx,dy)<=4
      const around=before.filter(g=>g.pts.some(q=>dist(q)<=4))
      const support=around.find(g=>g.c===c),other=around.find(g=>g.c!==c)
      const point=g=>name(g.pts.reduce((a,b)=>dist(a)<dist(b)?a:b))
      const area=Go.score(s)
      const nStones=n=>n+' '+(n%10===1&&n%100!==11?'камень':n%10>=2&&n%10<=4&&!(n%100>=12&&n%100<=14)?'камня':'камней')
      output.danger=!!(lib===1&&mine.libs[0]!==t.ko&&play(t,mine.libs[0]))
      output.urgent=urgent?.libs[0]
      if(output.danger)
        output.risk='У группы одна свобода. Соперник может взять '+nStones(mine.pts.length)+' ходом '+name(mine.libs[0])+'.'
      else if(urgent&&play(t,urgent.libs[0]))output.risk='Под угрозой '+point(urgent)+'. Соперник может взять '+nStones(urgent.pts.length)+' на '+name(urgent.libs[0])+'.'
      else if(near[p].every(q=>s.b[q]===c))output.risk='Вы заняли точку внутри своих камней, сократив пространство для глаз.'
      else if(line<=2&&!around.length)output.risk='У самого края мало места для развития. Попробуйте третью или четвёртую линию.'
      else if(!corner&&s.moves<8&&!around.length)output.risk='В начале вокруг центра нужно больше ходов для захвата территории, чем в углу.'
      else if(area.owner[p]===c&&s.moves>30)output.risk='Ход внутри своего окружения может стоить очка территории.'
      else if(lib===2&&adjacent.length)output.risk='У группы осталось только две свободы. Противник может продолжить давление.'
      if(taken)output.reason='Снимает '+nStones(taken)+' соперника.'+(t.ko!==-1?' Правило ко не даёт сразу забрать камень.':' Освобождает соседние точки.')
      else if(rescued.length)output.reason='Спасает группу у '+point(rescued[0])+' из атари. После хода у неё больше одной свободы.'
      else if(threatened.length){
        const h=threatened[0],last=group(t.b,h.pts[0]).libs[0]
        output.reason='Ставит группу у '+point(h)+' в атари. У неё остаётся одна свобода на '+name(last)+'.'
      }
      else if(joined.length>1)output.reason='Соединяет группы у '+point(joined[0])+' и '+point(joined[1])+'. Теперь у них общие свободы.'
      else if(corner&&!around.length&&line===4)output.reason='Четвёртая линия даёт опору в углу и позволяет развиваться вдоль обеих сторон.'
      else if(corner&&!around.length)output.reason='Две стороны доски помогают окружить угол меньшим числом камней.'
      else if(corner&&dx===2&&dy===2&&other)output.reason='Вторжение в точку 3–3 рядом с '+point(other)+' даёт шанс забрать угол.'
      else if(joined.length&&joined[0].libs.length<lib)output.reason='Продлевает группу у '+point(joined[0])+' и увеличивает число её свобод до '+lib+'.'
      else if(adjacent.length)output.reason='Отнимает свободу у группы соперника на '+name(adjacent[0])+' и мешает ей расширяться.'
      else if(support&&other)output.reason='Усиливает позицию около '+point(support)+' со стороны камней соперника у '+point(other)+'.'
      else if(other)output.reason='Мешает сопернику расширить территорию от '+point(other)+' в эту сторону.'
      else if(support)output.reason='Расширяет позицию от '+point(support)+' и оставляет место для развития группы.'
      else if(line<=4)output.reason='Край доски помогает окружить свободный участок меньшим числом камней.'
      else output.reason='Даёт опору в центре, откуда можно развиваться в нескольких направлениях.'
      return output
    }
    const idea=situation(best)
    if(played===undefined)return {p:best,title:'Подсказка · '+name(best),text:idea.reason}
    if(played===best)return {p:played,title:'Сильный ход · '+name(played),text:idea.reason,extra:'Это первый выбор движка в данной позиции.'}
    const actual=situation(played)
    const loss=network?Math.max(0,idea.lead-actual.lead):0
    const weaker=network?(loss>2.2||idea.value-actual.value>.21||(actual.urgent===best&&best>=0&&loss>0)||actual.danger&&loss>1):!!actual.risk
    const missed=best===-1?'Лучше пас.':'Сильнее '+name(best)+'.'
    const verdict=weaker?(loss>5?'Ошибка':'Можно лучше'):'Хороший ход'
    const text=weaker?missed+' '+(actual.risk||idea.reason):actual.reason
    const extra=(weaker&&actual.risk?missed+' '+idea.reason:weaker?'Движок предпочёл этот вариант после сравнения позиций.':'Альтернатива — '+name(best)+'. '+idea.reason)
      +(network&&loss>=1?' Примерная разница в оценке — '+Math.round(loss)+' очк'+(Math.round(loss)%10===1&&Math.round(loss)%100!==11?'о':Math.round(loss)%10>=2&&Math.round(loss)%10<=4&&!(Math.round(loss)%100>=12&&Math.round(loss)%100<=14)?'а':'ов')+'.':'')
    return {p:played,title:verdict+' · '+name(played),text,extra}
  }
  return {choose,dead,analyse}
}
if(typeof self!=='undefined'&&typeof document==='undefined'){
  let ready
  self.onmessage=async({data})=>{
    const {s,level,kind,id}=data
    try{
      if(!ready){
        const get=async f=>{
          if(self.embedded)return self.embedded(f)
          const res=await fetch('./assets/'+f)
          if(!res.ok)throw Error('Asset '+f)
          return res.arrayBuffer()
        }
        ready=Promise.all([get('b6.bin'),get('mix.wasm').catch(()=>null)])
          .then(args=>createNetwork(...args)).catch(()=>null)
      }
      const net=await ready,bot=makeBot(net)
      if(data.review){
        const {before,p,best}=data.review
        const review=bot.analyse(before,p,best)
        self.postMessage({id,kind:'review',review})
      }
      const result=kind==='hint'?bot.analyse(s):kind==='dead'?bot.dead(s):bot.choose(s,level)
      self.postMessage({id,kind,result,reduced:!net})
      if(!net)ready=null
    }catch{self.postMessage({id,kind,result:kind==='hint'?makeBot(null).analyse(s):kind==='dead'?[]:makeBot(null).choose(s,level),reduced:true})}
  }
}
if(typeof module!=='undefined')module.exports=makeBot
