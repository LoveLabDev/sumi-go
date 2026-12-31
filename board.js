'use strict';
function makeBoard(select,zoomChanged){
  const el=document.querySelector('#board'),lens=document.querySelector('#lens')
  const ctx=el.getContext('2d',{alpha:false}),lc=lens.getContext('2d')
  const bounded=(x,a,b)=>Math.max(a,Math.min(x,b))
  let size=0,ratio=1,scale=1,x=0,y=0,view,hover=-1,motion=0
  let grain
  const gap=()=>size*scale/(view.coords?20:19.5)
  const margin=()=>gap()*(view.coords?1:.75)
  const X=p=>x+margin()+p%19*gap(),Y=p=>y+margin()+Math.floor(p/19)*gap()
  function pick(q){
    const i=Math.round((q.x-x-margin())/gap()),j=Math.round((q.y-y-margin())/gap())
    return Math.max(i,j)>18||Math.min(i,j)<0?-1:j*19+i
  }
  function wood(dark){
    const c=document.createElement('canvas'),len=1280
    c.width=c.height=len
    const g=c.getContext('2d'),img=g.createImageData(len,len)
    let seed=90
    const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)-.5
    const [red,green,blue]=dark?[172,128,89]:[233,188,128]
    const bands=Array.from({length:len+40},()=>rand()*5)
    for(let i=0;i<len;i++){
      const bend=4*Math.sin(i*.004)+3*Math.sin(i*.012)
      for(let j=0;j<len;j++){
        const a=j+12+bend*Math.sin(j/78)+1.4*Math.cos(j*.05+i*.009)
        const v=rand()*6+bands[Math.floor(a)]+Math.sin(a*.37)*1.25+Math.cos(a*.052)*2+Math.cos(a*.84)*1.4
          +6*(1-(i+j)/len)+Math.sin(a*.013)*2.5
        const off=(i*len+j)*4
        img.data[off]=red+v*.78;img.data[off+1]=green+v;img.data[off+2]=blue+v*1.17;img.data[off+3]=255
      }
    }
    g.putImageData(img,0,0)
    return c
  }
  function ball(white){
    const c=document.createElement('canvas')
    c.width=c.height=160
    const g=c.getContext('2d')
    const grad=g.createRadialGradient(57,42,2,80,74,63)
    const shades=white?['#ffffff','#fffefa','#f5f3ed','#ded9cd','#bbb5a9']:['#747474','#4a4948','#252424','#131312','#070706']
    shades.forEach((v,i)=>grad.addColorStop([0,.18,.44,.79,1][i],v))
    g.fillStyle=grad
    g.shadowColor='#29190983';g.shadowBlur=8;g.shadowOffsetX=3;g.shadowOffsetY=8
    g.beginPath();g.arc(80,74,62.5,0,Math.PI*2);g.fill()
    g.shadowColor='transparent'
    g.strokeStyle=white?'#665b473a':'#16130f99';g.lineWidth=1.5;g.stroke()
    return c
  }
  const stones=[ball(false),ball(true)]
  function drawStone(p,c,faint=false){
    const d=gap()*.963
    ctx.globalAlpha=faint?.55:1
    ctx.drawImage(stones[Go.side(c)],X(p)-d*.64,Y(p)-d*.592,d*1.28,d*1.28)
    ctx.globalAlpha=1
  }
  function paint(){
    if(!size||!view)return
    const dark=view.dark,aimColor=dark?'#840f07':'#b72919'
    if(!grain)grain=wood(dark)
    const {s,selected,coords,dead,score,aim}=view,b=s.b,d=gap()
    ctx.setTransform(ratio,0,0,ratio,0,0)
    ctx.drawImage(grain,x,y,size*scale,size*scale)
    ctx.strokeStyle=dark?'#301d10':'#4b3119';ctx.lineWidth=Math.max(.82,d*.031)
    ctx.beginPath()
    for(let i=0;i<19;i++){
      ctx.moveTo(X(i),Y(0));ctx.lineTo(X(i),Y(360))
      ctx.moveTo(X(0),Y(i*19));ctx.lineTo(X(360),Y(i*19))
    }
    ctx.stroke()
    ctx.lineWidth=Math.max(1,d*.05)
    ctx.strokeRect(X(0),Y(0),d*18,d*18)
    ctx.fillStyle=dark?'#21140b':'#372414'
    for(let i=3;i<19;i+=6)for(let j=3;j<19;j+=6){
      ctx.beginPath();ctx.arc(X(i),Y(j*19),Math.max(2.15,d*.118),0,Math.PI*2);ctx.fill()
    }
    if(coords){
      ctx.fillStyle=dark?'#211409':'#714a28';ctx.font='500 '+Math.max(9,d*.41)+'px -apple-system,Arial';ctx.textBaseline='middle';ctx.textAlign='center'
      for(let i=0;i<19;i++){
        const letter=Go.coord(i)[0]
        for(const z of [-.68,18.68]){
          ctx.fillText(letter,X(i),Y(0)+d*z)
          ctx.fillText(String(19-i),X(0)+d*z,Y(i*19))
        }
      }
    }
    const cursor=view.tip>=0?view.tip:hover>=0?hover:selected
    if(cursor>=0&&aim){
      ctx.strokeStyle=aimColor;ctx.lineWidth=Math.max(1.6,d*.054)
      ctx.beginPath()
      ctx.moveTo(X(cursor),Y(0));ctx.lineTo(X(cursor),Y(360))
      ctx.moveTo(X(0),Y(cursor));ctx.lineTo(X(360),Y(cursor))
      ctx.stroke()
    }
    for(let p=0;p<361;p++){
      if(X(p)<-d||X(p)>size+d||Y(p)<-d||Y(p)>size+d)continue
      if(b[p])drawStone(p,b[p],dead.has(p))
      if(score){
        if(dead.has(p)){
          const a=d*.21
          ctx.beginPath();ctx.strokeStyle=dark?'#850d05':'#b52d1a';ctx.lineWidth=Math.max(2,d*.083)
          ctx.moveTo(X(p)-a,Y(p)-a);ctx.lineTo(X(p)+a,Y(p)+a)
          ctx.moveTo(X(p)+a,Y(p)-a);ctx.lineTo(X(p)-a,Y(p)+a);ctx.stroke()
        }else if(score.owner[p]){
          const a=d*.38
          ctx.fillStyle=score.owner[p]===1?'#26231d':'#fffdf9'
          ctx.fillRect(X(p)-a/2,Y(p)-a/2,a,a)
        }
      }
    }
    const last=s.recent[0]
    if(!score&&last>=0){
      ctx.beginPath();ctx.arc(X(last),Y(last),d*.167,0,Math.PI*2)
      ctx.lineWidth=Math.max(1.35,d*.064);ctx.strokeStyle=b[last]===1?'#f8f2e7':'#9e3020';ctx.stroke()
    }
    if(aim&&cursor>=0){
      if(!b[cursor])drawStone(cursor,s.turn,true)
      if(view.tip>=0){
        ctx.fillStyle='#be3720'
        ctx.beginPath();ctx.arc(X(cursor),Y(cursor),d*.2,0,Math.PI*2);ctx.fill()
        ctx.strokeStyle='#fffcf5';ctx.lineWidth=Math.max(1.25,d*.06);ctx.stroke()
      }
      ctx.beginPath();ctx.arc(X(cursor),Y(cursor),d*.5,0,Math.PI*2);ctx.strokeStyle=aimColor
      ctx.lineWidth=Math.max(1.65,d*.062);ctx.stroke()
    }
    if(!lens.hidden&&hover>=0){
      const w=Math.min(d*3.35,104)*ratio
      lc.clearRect(0,0,256,256);lc.drawImage(el,X(hover)*ratio-w/2,Y(hover)*ratio-w/2,w,w,0,0,256,256)
    }
  }
  function redraw(){
    if(!motion)motion=requestAnimationFrame(()=>{motion=0;paint()})
  }
  function adjust(){
    x=bounded(x,size*(1-scale),0);y=bounded(y,size*(1-scale),0)
    zoomChanged(scale)
    redraw()
  }
  function resize(){
    const n=el.getBoundingClientRect().width
    if(!n)return
    if(size){x*=n/size;y*=n/size}
    size=n
    const res=Math.round(size*Math.min(3,window.devicePixelRatio||1))
    ratio=res/size
    if(el.width!==res)el.width=el.height=res
    adjust()
  }
  new ResizeObserver(resize).observe(el)
  lens.width=lens.height=256
  function zoom(z,q){
    const p=q||(view.selected>=0?{x:X(view.selected),y:Y(view.selected)}:{x:size/2,y:size/2})
    const after=bounded(z,1,4)
    x=p.x-(p.x-x)*after/scale
    y=p.y-(p.y-y)*after/scale
    scale=after
    adjust()
  }
  function point(e){
    const rect=el.getBoundingClientRect()
    return {x:e.clientX-rect.left,y:e.clientY-rect.top}
  }
  const contacts=new Map()
  const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y)
  const mid=(a,b)=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2})
  let mode='',initial,base,delay,canSelect=false
  function hide(){clearTimeout(delay);lens.hidden=true;hover=-1;redraw()}
  function aim(q){
    hover=pick(q)
    lens.hidden=hover<0||gap()>38||!view.aim
    lens.style.left=bounded(q.x-54,2,size-110)+'px'
    lens.style.top=(q.y<118?q.y+48:q.y-147)+'px'
    redraw()
  }
  el.addEventListener('pointerdown',e=>{
    if(e.button!==0)return
    e.preventDefault()
    el.setPointerCapture(e.pointerId)
    contacts.set(e.pointerId,point(e));hide()
    if(contacts.size>=2){
      mode='pinch'
      const [a,b]=contacts.values()
      initial=mid(a,b);base={x,y,scale,d:Math.max(1,dist(a,b))}
      return
    }
    canSelect=view.aim||view.mark
    initial=point(e);base={x,y}
    const pan=e.shiftKey||e.button===1
    mode=pan?'pan':'tap'
    if(!pan&&view.aim){
      if(e.pointerType==='mouse'&&scale===1)aim(initial)
      else delay=setTimeout(()=>{if(mode==='tap'){mode='aim';aim(initial)}},155)
    }
  })
  el.addEventListener('pointermove',e=>{
    const q=point(e)
    if(!contacts.has(e.pointerId)){
      if(e.pointerType==='mouse'&&!contacts.size&&view?.aim){hover=pick(q);redraw()}
      return
    }
    contacts.set(e.pointerId,q)
    if(mode==='pinch'&&contacts.size>=2){
      const [a,b]=contacts.values(),center=mid(a,b)
      scale=bounded(base.scale*dist(a,b)/base.d,1,4)
      x=center.x-(initial.x-base.x)*scale/base.scale
      y=center.y-(initial.y-base.y)*scale/base.scale
      adjust()
    }else if(contacts.size===1&&mode!=='pinch'){
      if(mode==='tap'&&dist(initial,q)>6){
        clearTimeout(delay)
        mode=scale>1?'pan':view.aim?'aim':'skip'
      }
      if(mode==='pan'){x=base.x+q.x-initial.x;y=base.y+q.y-initial.y;adjust()}
      if(mode==='aim')aim(q)
    }
  })
  function end(e){
    if(!contacts.has(e.pointerId))return
    const commit=canSelect&&(mode==='tap'||mode==='aim')&&e.type==='pointerup'
    const p=pick(point(e))
    contacts.delete(e.pointerId)
    hide()
    if(!contacts.size)mode=''
    if(commit&&p>=0)select(p)
  }
  for(const name of ['pointerup','pointercancel','lostpointercapture'])el.addEventListener(name,end)
  el.addEventListener('pointerleave',()=>{if(!contacts.size)hide()})
  el.addEventListener('wheel',e=>{e.preventDefault();zoom(scale*Math.exp(-e.deltaY*.003),point(e))},{passive:false})
  el.addEventListener('keydown',e=>{
    const d={ArrowLeft:-1,ArrowRight:1,ArrowUp:-19,ArrowDown:19}[e.key]
    if(d){
      e.preventDefault()
      const old=hover<0?180:hover,n=old+d
      hover=n>=0&&n<361&&Math.abs(n%19-old%19)<=1?n:old;redraw()
    }else if(['Enter',' '].includes(e.key)&&hover>=0){e.preventDefault();select(hover)}
  })
  return {update(v){
    if(view?.dark!==v.dark)grain=null
    if(view?.s!==v.s||!v.aim)hover=-1
    view=v;resize()
  },reveal(p){
    hide()
    if(p>=0&&scale>1){
      x+=size/2-X(p);y+=size/2-Y(p);adjust()
    }
  },reset(){scale=1;x=y=0;hide();adjust()},zoom(step){zoom(scale*step)}}
}
