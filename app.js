'use strict';
(()=>{
const $=id=>document.getElementById(id)
const levels=['','Новичок','Любитель','Знаток','Мастер','Профи']
const key='sumi-go.v1'
const number=n=>String(n).replace('.',',')
let prefs={level:2,color:1,sound:true,coords:false,mentor:false,theme:'auto'},game=null,stack=[],s,selected=-1,score,open=false
let showTip=false,tip=null,searching=false
let pending=false,worker,task=0,waiting,watch,toastTimer,context,storage=true,offline=false,offlineInfo="Подготовка офлайн-версии…"
try{
  const saved=JSON.parse(localStorage.getItem(key))
  if(saved){
    Object.assign(prefs,saved.prefs)
    game=saved.game
    if(game)restore()
  }
}catch{game=null;stack=[]}
function restore(){
  s=Go.fresh();stack=[s]
  for(const p of game.record){
    if(p===null){s={...s,turn:-game.color,passes:0,ko:-1,recent:[],prev:[]}}
    else s=Go.play(s,p)
    if(!s)throw Error('Invalid position')
    stack.push(s)
  }
}
function save(){
  try{localStorage.setItem(key,JSON.stringify({prefs,game}));storage=true}
  catch{if(storage)toast('Не удалось сохранить партию на устройстве');storage=false}
}
function toast(msg){
  $('toast').textContent=msg;$('toast').hidden=false
  clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').hidden=true,2600)
}
function button(label,fn,style){
  const btn=document.createElement('button')
  btn.type='button';btn.className=style;btn.textContent=label
  btn.onclick=()=>{$('modal').close();fn?.()}
  $('buttons').append(btn)
}
function modal(title,content,actions=[]){
  $('modalTitle').textContent=title
  $('contents').innerHTML=content
  $('buttons').replaceChildren()
  for(const action of actions)button(...action)
  if(!$('modal').open)$('modal').showModal()
  $('modal').scrollTop=0
}
$('close').onclick=()=>$('modal').close()
$('modal').addEventListener('click',e=>{
  if(e.target!==$('modal'))return
  const r=e.target.getBoundingClientRect()
  if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)e.target.close()
})
function unlock(){
  if(!prefs.sound)return
  try{
    if(!context)context=new (window.AudioContext||window.webkitAudioContext)()
    if(context.state!=='running')context.resume().catch(()=>{})
  }catch{}
}
document.addEventListener('pointerdown',unlock,{passive:true})
function clickStone(c){
  if(!prefs.sound||!context)return
  const ac=context,rate=ac.sampleRate
  const b=ac.createBuffer(1,Math.floor(rate*.115),rate)
  const data=b.getChannelData(0),freq=(c===1?1010:1200)+Math.random()*65
  for(let i=0;i<data.length;i++){
    const t=i/rate,z=2*Math.PI*freq*t
    data[i]=.21*Math.sin(z)*Math.exp(-62*t)+(.13*Math.sin(.53*z)+.12*Math.sin(1.59*z))*Math.exp(-108*t)+.27*(Math.random()-.5)*Math.exp(-195*t)
  }
  const src=ac.createBufferSource();src.buffer=b;src.connect(ac.destination);src.start()
}
function soundIcon(){
  $('sound').querySelector('use').setAttribute('href',prefs.sound?'#i-volume':'#i-muted')
  $('sound').setAttribute('aria-label',prefs.sound?'Выключить звук':'Включить звук')
}
$('sound').onclick=()=>{prefs.sound=!prefs.sound;save();soundIcon();unlock();clickStone(1)}
function rules(){
  modal('Как играть',
    '<p><b>Ход.</b> Чёрные начинают. Коснитесь пересечения и нажмите «Поставить». Удерживайте палец для точного прицела. Сведите или разведите два пальца для изменения масштаба. При увеличении сдвигайте доску одним пальцем.</p>'+
    '<p><b>Подсказка.</b> Красный прицел показывает лучший найденный ход. Нажмите «Выбрать» или сыграйте по-своему. В настройках можно включить «Наставника». Коснитесь комментария, чтобы увидеть подробности.</p>'+
    '<p><b>Ход назад</b> отменяет ваш ход и ответ бота. Повторяйте до начала партии. Если вы выбрали белые, первый чёрный камень останется на доске. Кнопка «Заново» очищает доску и сохраняет цвет и уровень.</p>'+
    '<p><b>Взятие.</b> Камни одного цвета, соединённые по линиям, образуют группу. Если занять все соседние свободные точки группы, её камни станут пленными. Самоубийство и немедленный возврат позиции в ко запрещены.</p>'+
    '<p><b>Чаши.</b> У чёрных 181 камень, у белых 180. Число рядом с именем показывает запас. Пленные учитываются отдельно. Когда чаша пуста, остаётся пас.</p>'+
    '<p><b>Японский подсчёт.</b> После двух пасов проверьте мёртвые группы. Касание группы меняет её статус. Касание пустой области исключает её из счёта или возвращает обратно. В сэки глаза не приносят очков. Если позиция спорная, продолжите игру.</p>'+
    '<p>Каждый пункт территории и каждый пленный дают одно очко. Мёртвые камни добавляются к пленным противника, а свободные точки под ними могут стать территорией. Белые получают коми 6,5.</p>'+
    '<p class="notice">Sumi Go · '+(offline?'Офлайн-версия сохранена. ':location.protocol==='file:'?'Локальная версия. ':'<span id="offlineState"></span> ')+'Бот использует компактную нейросеть KataGo b6c96. Уровни сложности условные.</p>',
    [['Понятно',null,'primary']])
  if($('offlineState'))$('offlineState').textContent=offlineInfo
}
$('help').onclick=$('meta').onclick=rules
function setting(id,title){
  return '<button class="setting" id="'+id+'" aria-pressed="'+prefs[id]+'">'+title+'<i></i></button>'
}
function applyTheme(){
  applySumiTheme(prefs.theme)
  for(const button of document.querySelectorAll('#themes button')){
    button.setAttribute('aria-pressed',String(button.dataset.mode===prefs.theme))
  }
  render()
}
sumiScheme.addEventListener('change',()=>{if(prefs.theme==='auto')applyTheme()})
function options(){
  const actions=[]
  if(open&&game.phase==='play')actions.push(['Перейти к подсчёту',()=>{
    modal('Завершить игру?','<p>Можно перейти к разметке без двух пасов. На незаконченной доске счёт будет неточным.</p>',
      [['Перейти к разметке',()=>startScoring(false),'primary'],['Отмена',null,'secondary']])
  },'secondary'])
  if(open&&game.phase!=='play'){
    if(previousTurn()>=0)actions.push(['Ход назад',undo,'secondary'])
    actions.push(['Заново',restart,'secondary'])
  }
  if(open&&game.phase==='end'&&!game.resigned)actions.push(['Результат',summary,'secondary'])
  if(open)actions.push(['В главное меню',homePage,'secondary'])
  else actions.push(['Готово',null,'primary'])
  modal('Настройки',(open?'<p>19 × 19 · '+levels[game.level]+' · Коми 6,5</p>':'')+
    '<section class="appearance"><h3 id="appearanceTitle">Тема</h3>'+
    '<div id="themes" role="group" aria-labelledby="appearanceTitle">'+
      '<button data-mode="auto">Системная</button>'+
      '<button data-mode="light">Светлая</button>'+
      '<button data-mode="dark">Тёмная</button></div></section>'+
    setting('mentor','<span>Наставник<small>Оценивать каждый ваш ход и объяснять, как можно сыграть сильнее</small></span>')+
    setting('coords','Координаты доски')+
    '<p class="notice">'+(storage?'Партия сохраняется на этом устройстве.':'Сохранение на устройстве недоступно.')+'</p>',actions)
  for(const button of $('themes').children){
    button.setAttribute('aria-pressed',String(button.dataset.mode===prefs.theme))
    button.onclick=()=>{prefs.theme=button.dataset.mode;applyTheme();save()}
  }
  $('mentor').setAttribute('aria-label','Наставник')
  $('mentor').onclick=()=>{
    prefs.mentor=!prefs.mentor
    $('mentor').setAttribute('aria-pressed',String(prefs.mentor))
    if(game&&!prefs.mentor){delete game.lesson;delete game.review}
    save();render()
  }
  $('coords').onclick=()=>{
    prefs.coords=!prefs.coords;$('coords').setAttribute('aria-pressed',String(prefs.coords));save();render()
  }
}
$('settings').onclick=options
function setup(){
  document.querySelectorAll('#colors button').forEach(el=>el.setAttribute('aria-pressed',String(Number(el.dataset.color)===prefs.color)))
  document.querySelectorAll('#levels button').forEach(el=>el.setAttribute('aria-pressed',String(Number(el.textContent)===prefs.level)))
  $('levelName').textContent=levels[prefs.level]
  const has=!!game&&game.phase!=='end'
  $('home').classList.toggle('hasSave',has)
  $('resume').hidden=!has
  if(has)$('resume').textContent=game.phase==='mark'?'К подсчёту':'Продолжить · '+(game.color===1?'Чёрные':'Белые')
  $('start').textContent=has?'Заново':'Начать игру'
  $('start').className=has?'secondary':'primary'
}
for(const btn of document.querySelectorAll('#colors button'))btn.onclick=()=>{prefs.color=Number(btn.dataset.color);setup();save()}
for(const btn of document.querySelectorAll('#levels button'))btn.onclick=()=>{prefs.level=Number(btn.textContent);setup();save()}
function screen(show){
  open=show
  $('home').hidden=show;$('game').hidden=!show
  $('leave').hidden=!show
  document.body.classList.toggle('playing',show)
  window.scrollTo(0,0)
}
function homePage(){
  stopBot();board.reset();screen(false);setup();save()
}
function enter(){
  tip=null;showTip=false;selected=-1;screen(true);board.reset();render()
  if(game.phase==='mark'&&game.estimate)request('dead')
  else think()
}
function newGame(config=prefs){
  stopBot()
  prefs.color=config.color;prefs.level=config.level
  game={level:config.level,color:config.color,record:[],phase:'play',dead:[],neutral:[]}
  restore();save();enter()
}
$('start').onclick=()=>{
  if(game&&game.phase!=='end')modal('Новая партия','<p>Текущая партия будет заменена новой.</p>',[['Начать заново',newGame,'primary'],['Отмена',null,'secondary']])
  else newGame()
}
$('leave').onclick=homePage
$('resume').onclick=enter
const board=makeBoard(select,z=>{
  $('minus').disabled=z<=1.001;$('plus').disabled=z>=3.999;$('fit').disabled=z<=1.001
})
$('plus').onclick=()=>board.zoom(1.6)
$('minus').onclick=()=>board.zoom(.625)
$('fit').onclick=()=>board.reset()
$('suggest').onclick=()=>{
  if(game.phase!=='play'||s.turn!==game.color||pending)return
  selected=-1;showTip=!showTip
  if(showTip&&!tip){searching=true;request('hint')}
  if(showTip&&tip)board.reveal(tip.p)
  render()
}
function chooseTip(){
  if(!tip||!showTip)return
  const p=tip.p
  showTip=false
  if(p===-1){render();$('pass').click()}
  else select(p)
}
$('useTip').onclick=chooseTip
$('readAdvice').onclick=()=>{
  if(showTip)return chooseTip()
  const a=game.lesson
  if(!a)return
  modal(a.title,'<p id="reason"></p><p id="further"></p><p class="notice">Наставник сравнивает позиции при помощи нейросети. Оценка приблизительная.</p>',[['Понятно',null,'primary']])
  $('reason').textContent=a.text
  $('further').textContent=a.extra
}
function showLesson(play,mine){
  const lesson=play&&selected<0&&(showTip?tip:prefs.mentor&&game.lesson)
  $('suggest').hidden=!play
  $('suggest').disabled=!mine||searching
  $('suggest').setAttribute('aria-pressed',String(showTip))
  $('suggest').querySelector('span').textContent=searching?'Ищу…':showTip?'Скрыть':'Подсказка'
  $('advice').hidden=!lesson
  $('move').hidden=!!lesson
  $('game').classList.toggle('teaching',play&&!!(prefs.mentor||tip||searching))
  if(lesson){
    $('readAdvice').querySelector('strong').textContent=lesson.title
    $('readAdvice').querySelector('span').textContent=lesson.text
    $('readAdvice').title=showTip?'Выбрать ход':'Подробнее'
    $('useTip').hidden=!showTip
    $('useTip').textContent=lesson.p===-1?'Пас':'Выбрать'
  }
}
function render(){
  if(!open)return
  const play=game.phase==='play',mark=game.phase==='mark',me=s.turn===game.color
  const mine=play&&me
  const can=mine&&!!s.left[Go.side(s.turn)]
  const isScore=!play&&!game.resigned
  score=isScore?Go.score(s,game.dead,game.neutral):null
  $('playControls').hidden=!play;$('scoreControls').hidden=play
  $('gameTitle').textContent=play?'Партия с ботом':mark?'Подсчёт очков':'Итог партии'
  $('subtitle').textContent=levels[game.level]+' · 19 × 19'
  for(const [i,id] of ['black','white'].entries()){
    const color=i?-1:1, player=$(id)
    const name=game.color===color?'Вы':levels[game.level]
    player.classList.toggle('turn',play&&s.turn===color)
    player.querySelector('h3').textContent=name+(isScore?' · '+number(score.total[i]):' · '+s.left[i])
    player.querySelector('.count').textContent='Пленные · '+(s.captures[i]+(isScore?score.removed[i]:0))
  }
  let title=me?'Ваш ход':'Бот думает…',note='Ход '+(s.moves+1)
  if(s.passes&&play)note=me?'Бот пасует':'Вы пасовали'
  if(!s.left[Go.side(s.turn)]&&mine)title='Чаша пуста'
  showLesson(play,mine)
  if(play){
    $('place').disabled=selected<0||!can
    $('place').textContent=selected>=0?'Поставить · '+Go.coord(selected):can?'Выберите точку':mine?'Нажмите «Пас»':'Ход соперника'
    if(searching)$('place').textContent='Ищу лучший ход…'
    else if(!mine&&game.review&&prefs.mentor)$('place').textContent='Наставник оценивает ход…'
    $('cancel').hidden=selected<0
    $('undo').disabled=previousTurn()<0
    $('pass').disabled=!mine
  }else{
    title=mark?'Подсчёт':winner()
    note=mark?'Проверьте группы':game.resigned?'Вы сдались':'Разница · '+number(Math.abs(score.total[0]-score.total[1]))
    $('hint').textContent=mark?(game.estimate?'Оцениваю группы…':'Коснитесь мёртвой группы или области сэки, чтобы изменить разметку.'):game.resigned?'Партия завершена.':'Территория отмечена квадратами, мёртвые камни — крестиками.'
    if(mark&&prefs.mentor&&game.lesson&&game.lesson.p===-1&&!game.estimate)
      $('hint').textContent=game.lesson.title+'. '+game.lesson.text+' Проверьте разметку.'
    $('again').hidden=!!game.resigned
    $('again').textContent=mark?'Играть дальше':'Результат'
    $('finish').textContent=mark?'Проверить счёт':'Новая партия'
    $('finish').disabled=mark&&game.estimate
  }
  $('status').querySelector('strong').textContent=title
  $('status').querySelector('span').textContent=note
  board.update({s,dark:document.documentElement.dataset.theme==='dark',coords:prefs.coords,selected,tip:showTip&&tip&&mine?tip.p:-1,aim:can,dead:new Set(game.dead),score,mark:mark&&!game.estimate})
}
function select(p){
  if(!open||$('modal').open)return
  if(game.phase==='mark'&&!game.estimate){
    if(s.b[p]){
      const group=Go.group(s.b,p).pts
      game.dead=game.dead.includes(p)?game.dead.filter(q=>!group.includes(q)):game.dead.concat(group)
      game.neutral=Go.seki(s,game.dead)
    }else{
      const region=score.regions.find(r=>r.cells.includes(p))
      if(!region?.c)return toast('Общая область уже нейтральна')
      game.neutral=score.owner[p]?game.neutral.concat(region.cells):game.neutral.filter(q=>!region.cells.includes(q))
    }
    save();render();return
  }
  if(game.phase!=='play'||s.turn!==game.color||!s.left[Go.side(s.turn)])return
  if(searching)stopBot()
  showTip=false
  if(!Go.play(s,p)){
    selected=-1;render()
    return toast(s.b[p]?'Точка занята':s.ko===p?'Ко · сначала сыграйте в другом месте':'У группы не останется свободных точек')
  }
  selected=p;render()
}
$('cancel').onclick=()=>{selected=-1;render()}
$('place').onclick=()=>{if(selected>=0&&s.turn===game.color)move(selected)}
$('pass').onclick=()=>{
  if(s.turn!==game.color||game.phase!=='play')return
  if(s.passes||!s.left[Go.side(s.turn)])move(-1)
  else modal('Пас','<p>Передать ход боту? Два паса подряд переводят игру к подсчёту очков.</p>',
    [['Пас',()=>{if(s.turn===game.color)move(-1)},'primary'],['Отмена',null,'secondary']])
}
function previousTurn(){
  // Record entry i is the move made FROM stack[i]. Null is a resumption,
  // not a move, so it must never become the target of an undo.
  for(let i=game.record.length-1;i>=0;i--)
    if(game.record[i]!==null&&stack[i].turn===game.color)return i
  return -1
}
function undo(){
  const target=previousTurn()
  if(target<0)return
  stopBot()
  delete game.lesson;delete game.review
  game.record.length=target
  stack.length=target+1
  s=stack[target]
  game.phase='play';game.dead=[];game.neutral=[]
  game.estimate=false;game.resigned=false;game.natural=false
  selected=-1
  if(target===Go.side(game.color))board.reset()
  save();render()
}
function restart(){
  const {color,level}=game
  modal('Начать заново?',
    '<p>Текущая партия будет сброшена. Вы играете '+(color===1?'чёрными':'белыми')+', уровень «'+levels[level]+'».</p>',
    [['Начать заново',()=>newGame({color,level}),'primary'],['Отмена',null,'secondary']])
}
$('undo').onclick=undo
$('restart').onclick=restart
$('resign').onclick=()=>modal('Сдаться?','<p>Победа будет засчитана боту.</p>',[
  ['Сдаться',()=>{stopBot();selected=-1;game.phase='end';game.resigned=true;save();render()},'primary'],['Продолжить игру',null,'secondary']])
function move(p){
  if(!open||game.phase!=='play')return
  const next=Go.play(s,p)
  if(!next)return
  if(s.turn===game.color){
    const best=tip?.p
    if(searching)stopBot()
    delete game.lesson
    if(prefs.mentor)game.review={index:game.record.length,p,best}
  }
  tip=null;showTip=false
  if(p!==-1)clickStone(s.turn)
  stack.push(next);game.record.push(p);s=next;selected=-1
  if(s.passes>=2){startScoring(true);return}
  save();render();think()
}
function stopBot(){
  task++;pending=false;showTip=false;searching=false;tip=null;clearTimeout(waiting);clearTimeout(watch)
  if(worker){worker.terminate();worker=null}
}
function think(){
  if(open&&game.phase==='play'&&s.turn!==game.color&&!pending)request('move')
}
function request(kind){
  const id=++task, start=performance.now()
  pending=true
  const review=game.review&&prefs.mentor?{...game.review,before:stack[game.review.index]}:null
  function reviewed(a){
    if(task!==id||!prefs.mentor||!review||!game.review)return
    game.lesson=a;delete game.review;save();render()
  }
  let settled=false
  const complete=({result,reduced})=>{
    if(task!==id||settled)return
    settled=true;clearTimeout(watch)
    if(reduced)toast('Нейросеть недоступна · упрощённый бот')
    if(kind==='hint'){
      searching=false;pending=false;tip=result;board.reveal(tip.p);render()
    }else if(kind==='dead'){
      game.dead=result;game.estimate=false;game.neutral=Go.seki(s,result);pending=false;save();render()
    }else{
      waiting=setTimeout(()=>{
        if(task!==id)return
        pending=false;move(Go.play(s,result)?result:-1)
      },Math.max(0,520+game.level*60-(performance.now()-start)))
    }
  }
  const fallback=()=>{
    if(task!==id||settled)return
    worker?.terminate();worker=null
    const local=makeBot(null)
    if(review)reviewed(local.analyse(review.before,review.p,review.best))
    complete({result:kind==='hint'?local.analyse(s):kind==='dead'?[]:local.choose(s,game.level),reduced:true})
  }
  watch=setTimeout(fallback,12500)
  try{
    if(!worker)worker=new Worker('bot.js')
    worker.onmessage=e=>{
      if(e.data.id!==id)return
      if(e.data.kind==='review')reviewed(e.data.review)
      else complete(e.data)
    }
    worker.onerror=fallback
    worker.postMessage({id,kind,s,level:game.level,review})
  }catch{fallback()}
}
function startScoring(natural){
  stopBot();selected=-1;game.phase='mark';game.natural=natural
  game.estimate=true;game.dead=[];game.neutral=[];save();render();request('dead')
}
function winner(){
  if(game.resigned)return 'Победил бот'
  return (score.total[0]>score.total[1]?1:-1)===game.color?'Вы выиграли':'Победил бот'
}
function summary(){
  const mark=game.phase==='mark'
  const row=(name,a,tag='td')=>'<tr>'+[name,...a.map(number)].map(v=>'<'+tag+'>'+v+'</'+tag+'>').join('')+'</tr>'
  const text='<table><tr><th></th><th>Чёрные</th><th>Белые</th></tr>'+
    row('Территория',score.territory)+row('Пленные в игре',score.taken)+row('Снято в конце',score.removed)+row('Коми',[0,Go.KOMI])+row('Итого',score.total,'th')+'</table>'+
    '<p>'+(score.total[0]>score.total[1]?'Чёрные':'Белые')+' +'+number(Math.abs(score.total[0]-score.total[1]))+'</p>'
  modal(mark?'Подсчёт очков':winner(),text,mark?[
    ['Подтвердить счёт',()=>{game.phase='end';save();render();summary()},'primary'],['К разметке',null,'secondary']
  ]:[['Новая партия',homePage,'primary'],['Посмотреть доску',null,'secondary']])
}
$('finish').onclick=()=>game.phase==='mark'?summary():homePage()
$('again').onclick=()=>{
  if(game.phase==='end')return summary()
  stopBot()
  if(game.natural){
    game.record.push(null);s={...s,turn:-game.color,passes:0,ko:-1,recent:[],prev:[]};stack.push(s)
  }
  game.phase='play';game.dead=[];game.neutral=[];game.estimate=false
  save();render();think()
}
for(const event of ['contextmenu','selectstart','dragstart','dblclick','gesturestart','gesturechange','gestureend'])
  document.addEventListener(event,e=>e.preventDefault(),{passive:false})
let lastPress=0,lastTarget=null
document.addEventListener('click',e=>{
  const btn=e.target.closest('button')
  if(!btn||!e.detail||btn.closest('#zoom'))return
  const now=performance.now()
  if(btn===lastTarget&&now-lastPress<240){e.preventDefault();e.stopImmediatePropagation();return}
  lastTarget=btn;lastPress=now
},true)
document.addEventListener('touchmove',e=>{if(e.touches.length>1||e.target===$('board'))e.preventDefault()},{passive:false})
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')think()})
window.addEventListener('pageshow',()=>{if(open){render();think()}})
soundIcon();setup()
function cacheNote(message){
  offlineInfo=message
  if($('offlineState'))$('offlineState').textContent=message
}
if('serviceWorker' in navigator&&location.protocol!=='file:'){
  navigator.serviceWorker.addEventListener('message',e=>{
    if(e.data?.cacheFailed)cacheNote('Не удалось сохранить '+e.data.cacheFailed+'.')
  })
  navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'})
    .then(()=>navigator.serviceWorker.ready)
    .then(()=>{offline=true;cacheNote('Офлайн-версия сохранена.')})
    .catch(e=>{cacheNote('Браузер не включил офлайн-режим ('+e.name+').');console.warn(e.message)})
}else cacheNote('Офлайн-режим недоступен в этом браузере.')
})()
