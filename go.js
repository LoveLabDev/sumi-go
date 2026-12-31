'use strict';
// Black is 1, White is -1. Intersections run from A19 to T1, omitting I.
const Go = (() => {
  const N=19, A=N*N, KOMI=6.5, PASS=-1, letters='ABCDEFGHJKLMNOPQRST'
  const near=Array.from({length:A},(_,p)=>[p-N,p+1,p+N,p-1].filter(q=>
    q>=0&&q<A&&Math.abs(q%N-p%N)<=1))
  const coord=p=>p===PASS?'Пас':letters[p%N]+(N-Math.floor(p/N))
  const side=c=>c===1?0:1
  const fresh=()=>({b:new Int8Array(A),turn:1,ko:-1,captures:[0,0],left:[181,180],
    moves:0,passes:0,recent:[],prev:[],offset:0})
  function group(b,p){
    const c=b[p], pts=[p],seen=new Uint8Array(A),libs=[]
    seen[p]=1
    for(let i=0;i<pts.length;i++){
      for(const q of near[pts[i]]){
        if(seen[q])continue
        seen[q]=1
        if(b[q]===c)pts.push(q)
        else if(!b[q])libs.push(q)
      }
    }
    return {c,pts,libs}
  }
  function groups(b){
    const used=new Uint8Array(A),out=[]
    for(let p=0;p<A;p++)if(b[p]&&!used[p]){
      const g=group(b,p)
      for(const q of g.pts)used[q]=1
      out.push(g)
    }
    return out
  }
  function play(s,p){
    const c=s.turn, k=side(c)
    if(p!==PASS&&(!Number.isInteger(p)||p<0||p>=A||s.b[p]||s.ko===p||!s.left[k]))return null
    const t={...s,turn:-c,ko:-1,passes:p===PASS?s.passes+1:0,moves:s.moves+1,
      recent:[p,...s.recent.slice(0,4)],prev:[s.b,...s.prev.slice(0,1)]}
    if(p===PASS)return t
    const b=t.b=s.b.slice()
    b[p]=c
    let count=0,single=-1
    for(const q of near[p])if(b[q]===-c){
      const g=group(b,q)
      if(!g.libs.length){
        for(const z of g.pts)b[z]=0
        count+=g.pts.length
        single=q
      }
    }
    const mine=group(b,p)
    if(!mine.libs.length)return null
    if(count===1&&mine.pts.length===1&&mine.libs.length===1)t.ko=single
    t.captures=s.captures.slice()
    t.captures[k]+=count
    t.left=s.left.slice()
    t.left[k]--
    t.offset+=c
    return t
  }
  // Japanese counting: remove the marked strings, credit prisoners, then flood
  // the empty regions. A shared liberty is neutral. Private eyes in mutual life
  // may also be excluded by tapping them at confirmation.
  function score(s,dead=[],neutral=[]){
    const b=s.b.slice(), taken=s.captures.slice(),removed=[0,0]
    for(const p of dead)if(b[p]){
      removed[side(-b[p])]++
      b[p]=0
    }
    const owner=new Int8Array(A),territory=[0,0],regions=[],visited=new Uint8Array(A)
    const excluded=new Set(neutral)
    for(let p=0;p<A;p++)if(!b[p]&&!visited[p]){
      const cells=[p],border=new Set()
      visited[p]=1
      for(let i=0;i<cells.length;i++){
        for(const q of near[cells[i]]){
          if(b[q])border.add(b[q])
          else if(!visited[q]){cells.push(q);visited[q]=1}
        }
      }
      const c=border.size===1?[...border][0]:0
      if(c&&!cells.some(q=>excluded.has(q))){
        territory[side(c)]+=cells.length
        for(const q of cells)owner[q]=c
      }
      regions.push({cells,c})
    }
    const total=territory.map((v,i)=>v+taken[i]+removed[i]+(i?KOMI:0))
    return {owner,territory,taken,removed,total,regions}
  }
  // Once a group on each side has no escape other than shared liberties
  // and at most one small private eye, leave those eyes neutral by default.
  function seki(s,dead){
    const b=s.b.slice()
    for(const q of dead)b[q]=0
    const {regions}=score(s,dead),byPoint=[]
    for(const r of regions)for(const p of r.cells)byPoint[p]=r
    const candidates=[]
    for(const g of groups(b)){
      const eyes=[...new Set(g.libs.map(p=>byPoint[p]).filter(r=>r.c))]
      const shared=g.libs.filter(p=>!byPoint[p].c)
      if(!shared.length||eyes.length>1||eyes.some(r=>r.cells.length>2))continue
      if(shared.length>3||shared.some(p=>!near[p].some(q=>b[q]===-g.c)))continue
      candidates.push({...g,eyes,shared})
    }
    const excluded=[]
    for(const g of candidates)if(g.eyes.length&&candidates.some(h=>g.c!==h.c&&h.shared.some(q=>g.shared.includes(q))))
      excluded.push(...g.eyes[0].cells)
    return excluded
  }
  return {N,A,PASS,KOMI,near,side,coord,fresh,group,groups,play,score,seki}
})()
if(typeof module!=='undefined')module.exports=Go
