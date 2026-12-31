'use strict';
// Inference for KataGo's CC0 g170 6-block network. Tensor order is point,
// channel. All buffers are private to the worker. Use a scalar path when
// WebAssembly SIMD is unavailable or prohibited by the browser.
function createNetwork(binary,wasm){
  const {A,N,near,group,groups}=Go
  let kernel
  try {kernel=new WebAssembly.Instance(new WebAssembly.Module(wasm)).exports}catch{}
  const mem=new Float32Array(kernel?kernel.memory.buffer:new ArrayBuffer(8*1024*1024))
  const halves=new Uint16Array(binary)
  const lut=Float32Array.from({length:65536},(_,h)=>{
    const exp=h>>10&31,frac=h&1023
    return (h&32768?-1:1)*(exp?2**(exp-15)*(1+frac/1024):frac*2**-24)
  })
  for(let i=0;i<halves.length;i++)mem[i]=lut[halves[i]]
  let pos=0
  function tensor(size){pos+=size;return mem.subarray(pos-size,pos)}
  function bn(d){return [tensor(d),tensor(d)]}
  const initial=tensor(25*22*96),gb=tensor(19*96)
  const blocks=[]
  for(let i=0;i<6;i++){
    const pool=i===2||i===4,w=pool?64:96
    const block={w,pre:bn(96),first:tensor(9*96*w)}
    if(pool){block.pool=tensor(9*96*32);block.norm=bn(32);block.reduce=tensor(96*64)}
    block.post=bn(w)
    block.second=tensor(9*w*96)
    blocks.push(block)
  }
  const last=bn(96),p1=tensor(96*32),g1=tensor(96*32),gn=bn(32),g2=tensor(96*32),pn=bn(32)
  const p2=tensor(32),pass=tensor(96),v1=tensor(96*32),vn=bn(32),v2=tensor(96*64),bias=tensor(64)
  const v3=tensor(64*3),vb=tensor(3),sv=tensor(64*4),sb=tensor(4),own=tensor(32)
  if(pos!==halves.length)throw Error('Network length')
  pos=(pos+15)&~15
  const rows=tensor(364*9*96),out=tensor(364*96)
  const trunk=new Float32Array(A*96),active=new Float32Array(A*96),mid=new Float32Array(A*96)
  function conv(x,weight,k,cin,cout){
    const len=k*k*cin,margin=k>>1
    if(k===1)rows.set(x.subarray(0,A*cin))
    else{
      rows.fill(0,0,A*len)
      for(let y=0;y<N;y++)for(let u=0;u<N;u++){
        const count=cin*(Math.min(N,u+margin+1)-Math.max(0,u-margin))
        const src=Math.max(0,u-margin)*cin, dst=Math.max(0,margin-u)*cin+(y*N+u)*len
        for(let v=Math.max(0,y-margin);v<=Math.min(N-1,y+margin);v++){
          const a=v*N*cin+src
          rows.set(x.subarray(a,a+count),dst+(v-y+margin)*k*cin)
        }
      }
    }
    if(kernel)kernel.mix(rows.byteOffset,weight.byteOffset,out.byteOffset,len*4,cout*4,A)
    else{
      out.fill(0,0,A*cout)
      for(let r=0;r<A;r++)for(let j=0;j<cout;j+=16){
        const start=r*cout+j
        for(let a=r*len,t=j*len;a<(r+1)*len;a++,t+=16){
          const z=rows[a]
          if(z>0)for(let f=0;f<16;f++)out[start+f]+=z*weight[t+f]
        }
      }
    }
    return out
  }
  function norm(x,y,[m,b],add){
    const c=m.length
    if(add)for(let j=0;j<c;j++)add[j]=add[j]*m[j]+b[j]
    const bias=add||b
    for(let i=0;i<A*c;i+=c)for(let j=0;j<c;j++)y[i+j]=Math.max(0,x[i+j]*m[j]+bias[j])
    return y
  }
  function dense(x,w,b){
    const d=w.length/x.length,res=b?b.slice():new Float32Array(d)
    for(let i=0;i<x.length;i++)for(let j=0;j<d;j++)res[j]+=x[i]*w[i*d+j]
    return res
  }
  function proj(x,w){
    const res=new Float32Array(A+1)
    for(let i=0;i<A;i++)for(let j=0;j<32;j++)res[i]+=x[i*32+j]*w[j]
    return res
  }
  function pool(x,value=false){
    const z=new Float32Array(96),size=(N-14)*.1
    for(let j=0;j<32;j++){
      let m=0,sum=0
      for(let i=j;i<A*32;i+=32){sum+=x[i];m=Math.max(m,x[i])}
      z[j]=sum/A;z[j+32]=z[j]*size;z[j+64]=value?z[j]*(size*size-.1):m
    }
    return z
  }
  function run(s){
    const [planes,global]=features(s)
    conv(planes,initial,5,22,96)
    const firstBias=dense(global,gb)
    for(let i=0;i<A*96;i++)trunk[i]=out[i]+firstBias[i%96]
    for(const block of blocks){
      const {pre,pool:gp,first,post,second,w}=block
      norm(trunk,active,pre)
      let add
      if(gp)add=dense(pool(norm(conv(active,gp,3,96,32),out,block.norm)),block.reduce)
      norm(conv(active,first,3,96,w),mid,post,add)
      conv(mid,second,3,w,96)
      for(let i=0;i<A*96;i++)trunk[i]+=out[i]
    }
    norm(trunk,active,last)
    const p=pool(norm(conv(active,g1,1,96,32),out,gn))
    const policy=proj(norm(conv(active,p1,1,96,32),out,pn,dense(p,g2)),p2)
    policy[A]=dense(p,pass)[0]
    norm(conv(active,v1,1,96,32),out,vn)
    const ownership=proj(out,own)
    const h=dense(pool(out,true),v2,bias).map(x=>Math.max(0,x))
    const win=dense(h,v3,vb), lead=dense(h,sv,sb)[0]*20
    const value=.76*Math.tanh((win[0]-win[1])*.5)+.24*Math.tanh(lead/16)
    return {policy,ownership,value,lead}
  }
  const ladderCache=new WeakMap()
  function ladders(b){
    if(ladderCache.has(b))return ladderCache.get(b)
    const caught=[],working=[],chains=groups(b)
    for(const g of chains){
      if(g.libs.length>2)continue
      const target=g.pts[0],victim=g.c
      let budget=65
      // An escaping group can run or take a neighbouring chain in atari.
      function capture(board,attack,ko=-1){
        if(!board[target])return true
        if(--budget<0)return false
        const a=group(board,target)
        if(a.libs.length>=3)return false
        if(attack&&a.libs.length===1)return ko!==a.libs[0]
        if(!attack){
          const threats=new Set()
          for(const p of a.pts)for(const q of near[p])if(board[q]===-victim)threats.add(q)
          for(const q of threats){
            const h=group(board,q)
            if(h.libs.length===1&&!a.libs.includes(h.libs[0]))a.libs.push(h.libs[0])
          }
        }
        for(const p of a.libs){
          const t=Go.play({b:board,ko,turn:attack?-victim:victim,left:[1,1],captures:[0,0],recent:[],prev:[]},p)
          if(t&&capture(t.b,!attack,t.ko)===attack)return attack
        }
        return !attack
      }
      if(g.libs.length===1){
        if(capture(b,false))caught.push(...g.pts)
      }else{
        let hit=false
        for(const p of g.libs){
          const t=Go.play({b,ko:-1,turn:-victim,left:[1,1],captures:[0,0],recent:[],prev:[]},p)
          if(t&&capture(t.b,false,t.ko)){working.push([p,victim]);hit=true}
        }
        if(hit)caught.push(...g.pts)
      }
    }
    const result={caught,working,chains}
    ladderCache.set(b,result)
    return result
  }
  function features(s){
    const x=new Float32Array(A*22),g=new Float32Array(19)
    for(let p=0;p<A;p++)x[p*22]=1
    const a=ladders(s.b)
    for(const chain of a.chains)for(const p of chain.pts){
      x[p*22+(chain.c===s.turn?1:2)]=1
      if(chain.libs.length<=3)x[p*22+2+chain.libs.length]=1
    }
    if(s.ko!==-1)x[s.ko*22+6]=1
    s.recent.forEach((p,i)=>{if(p===-1)g[i]=1;else x[p*22+9+i]=1})
    for(const p of a.caught)x[p*22+14]=1
    for(const [p,c] of a.working)if(s.turn!==c)x[p*22+17]=1
    s.prev.forEach((b,i)=>{for(const p of ladders(b).caught)x[p*22+15+i]=1})
    g[5]=-s.turn*(Go.KOMI+s.offset)/20
    g[9]=g[10]=1
    g[14]=s.passes?1:0
    return [x,g]
  }
  return {run,simd:!!kernel}
}
if(typeof module!=='undefined')module.exports=createNetwork
