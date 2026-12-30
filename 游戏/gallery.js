'use strict'
// 卡通角色独立展示。旋转展厅相机不影响牌桌视角。
const PokerGallery=(()=>{
  const style=`
    :host{display:block;background:#091714;color:#f2e7cc;font:500 16px/1.4 "PingFang SC","Microsoft YaHei",sans-serif;--gold:#e4c28a;--line:#a0c5af35}
    *,*:before,*:after{box-sizing:border-box}
    button{font:inherit;color:inherit;cursor:pointer;background:transparent;border:1px solid var(--line);padding:.65em 1em;border-radius:8px}
    button:hover{background:#e4c28a0d;border-color:#dbc39789}
    button:focus-visible,input:focus-visible,canvas:focus-visible{outline:2px solid var(--gold);outline-offset:1px}
    button[aria-pressed=true]{color:#fff5d9;border-color:var(--gold);background:#e4c28a14}
    header,.transport,.modes,.views,.row{display:flex;align-items:center;gap:10px}
    header{height:66px;padding:0 3vw;border-bottom:1px solid var(--line);letter-spacing:.08em;background:#0a1815}
    .brand{font:30px Georgia;color:var(--gold);padding-right:.25em}
    header b{font-size:18px}header i{font:13px Georgia;letter-spacing:.18em;color:var(--gold);padding:3px 0 2px 18px;border-left:1px solid var(--line)}
    header button{margin-left:auto;font-size:14px}
    main{display:grid;grid-template-columns:1fr clamp(326px,31vw,460px);height:calc(100dvh - 66px)}
    article{position:relative;min-width:0;isolation:isolate;overflow:hidden;background:radial-gradient(ellipse at 50% 43%,#466459 0,#203e36 39%,#0a201b 88%)}
    article:before{content:"";position:absolute;inset:0;opacity:.5;pointer-events:none;
      background:repeating-linear-gradient(90deg,#ffffff02 0 1px,transparent 1px 4px),linear-gradient(transparent 78%,#07171288)}
    .floor{position:absolute;bottom:5.8%;width:76%;height:15%;left:12%;border-radius:50%;border:1px solid #baceaa20;background:radial-gradient(ellipse,#05080695,#05110c50 40%,transparent 69%);pointer-events:none}
    .floor:before{content:"";position:absolute;inset:12% 6%;border:1px dashed #ddbf8136;border-radius:50%}
    #actor{position:absolute;display:block;inset:0;width:100%;height:100%;touch-action:none;cursor:grab}
    #actor:active{cursor:grabbing}
    h1{font:500 clamp(26px,3vw,56px) Georgia,"Songti SC",serif;margin:0}
    .caption{position:absolute;left:4.6%;top:6%;pointer-events:none}
    .caption small{color:#d2bd94;margin-bottom:8px;display:block;font-size:13px;letter-spacing:.17em}
    .views{position:absolute;right:3.5%;top:5%;gap:4px;flex-direction:column;background:#07151299;border-radius:9px;padding:5px}
    .views button{border-color:transparent;padding:.52em .75em;font-size:14px}
    .help{position:absolute;bottom:2.2%;left:50%;transform:translateX(-50%);white-space:nowrap;text-align:center;color:#e1ece2;font-size:13px;pointer-events:none;background:#0a1916c9;border-radius:8px;padding:.36em 1.1em}
    aside{padding:clamp(16px,2.45vw,40px);overflow:auto;border-left:1px solid var(--line);background:linear-gradient(162deg,#10241f,#0a1815)}
    h2{font-size:16px;font-weight:600;letter-spacing:.08em;margin:0 0 16px}
    .seats{display:grid;grid-template-columns:repeat(3,1fr);gap:9px}
    .seats button{font:16px Georgia,"PingFang SC",sans-serif;padding:0 0 9px;overflow:hidden;min-width:0}
    .seats canvas{height:clamp(54px,10.5vh,105px);width:100%;object-fit:contain;background:radial-gradient(ellipse at 50% 40%,#415448,#253932 66%,#1c3029);display:block;margin-bottom:8px}
    .seats button[aria-pressed=true] canvas{background:radial-gradient(ellipse,#8d7951,#473e31)}
    section{padding:clamp(17px,3vh,30px) 0 0;margin-top:clamp(17px,3vh,30px);border-top:1px solid var(--line)}
    .modes{gap:6px}.modes button{flex:1;padding:.63em 0;font-size:15px;white-space:nowrap}
    .transport{margin-top:16px;font-size:13px;color:#c7dfd2;gap:12px}
    .transport button{border-radius:50%;min-width:36px;height:36px;background:var(--gold);color:#09231b;border:0;padding:0}
    input{accent-color:var(--gold);width:100%;min-width:0;cursor:pointer}
    output{font:14px Georgia;font-variant-numeric:tabular-nums}
    .row{justify-content:space-between}
    .row button{font-size:14px;padding:.56em .9em}
    p{font-size:13px;line-height:1.7;color:#a7bdb4;margin:14px 0 0}
    .notice{position:absolute;inset:40% 10% auto;text-align:center;line-height:1.8;background:#091c16df;padding:1.5em;border-radius:12px}
    main.pending article{grid-column:1/-1}
    main.pending :is(aside,.views,.caption,.help,.floor,#actor){display:none}
    @media(max-width:780px) and (orientation:portrait){
      header{height:54px}header i{font-size:10px}main{display:block;height:calc(100dvh - 54px);overflow:auto}article{height:54dvh}
      .seats{grid-template-columns:repeat(6,minmax(0,1fr));gap:4px}.seats button{font-size:clamp(10px,2.6vw,14px)}
      .seats canvas{height:12vw}h2{margin-bottom:8px}.help{font-size:11px}
    }
    @media(max-height:590px) and (orientation:landscape){header{height:42px}header b{font-size:14px}header button{padding:.3em .6em}main{height:calc(100dvh - 42px);grid-template-columns:1fr 280px}aside{padding:12px}h2{font-size:14px;margin-bottom:6px}.seats button{font-size:13px}.seats canvas{height:46px;margin-bottom:4px}section{margin-top:12px;padding-top:12px}.views button{font-size:12px}.caption small{display:none}}
  `
  // 检视专用椅子，独立于导出的角色。四腿落地，椅面贴合坐骨。
  function chair(){
    const model=PokerFigure.skeleton(0),g=PokerFigure.geometry(model)
    const oval=(p,r,color)=>g.oval('Chair',color,p,r,'pelvis',36,16)
    const pipe=(p,r,c)=>g.tube('Frame',c,p,r,'pelvis',14)
    const dark='#34231d',leather='#50332b',trim='#b48e54'
    oval([0,-11,14],[28,5,29],leather)
    oval([0,-14.5,14],[27,2.6,28],dark)
    oval([0,10,-15.5],[24,28,4.3],leather)
    for(const s of [-1,1]){
      for(const z of [-5,32]){
        const end=[20*s,-47,z+(z>0?4:-4)]
        pipe([[18*s,-13,z],end],[2.25,1.46],dark)
        pipe([end,[20*s,-47.7,end[2]]],1.52,trim)
      }
      pipe([[18*s,-13,-5],[20*s,3,-15],[16*s,21,-15.6]],[2.6,2.4,2],dark)
    }
    const seam=Array.from({length:81},(_,i)=>[27.9*Math.sin(i*Math.PI/40),-11,14+29*Math.cos(i*Math.PI/40)])
    pipe(seam,.16,trim)
    return g.finish()
  }
  function mount(host,close){
    const root=host.attachShadow({mode:'open'}),F=PokerFigure
    root.innerHTML='<style>'+style+'</style><header><span class="brand">♠</span><b>松影会所</b><i>3D · 人物展厅</i>'+
      (close?'<button id="exit">返回设置　×</button>':'')+'</header>'+
      '<main><article><div class="floor"></div><canvas id="actor" tabindex="0" aria-label="拖动旋转人物，方向键调整视角"></canvas>'+
      '<div class="caption"><small></small><h1></h1></div><div class="views">'+
      ['全身','半身','面部'].map((n,i)=>'<button data-shot="'+i+'">'+n+'</button>').join('')+
      '</div><div class="help">拖动旋转　·　滚轮缩放　·　双击复位</div></article>'+
      '<aside><h2>选择人物</h2><div class="seats">'+F.names.map((name,i)=>'<button data-id="'+i+'"><canvas width="204" height="188"></canvas>'+name+'</button>').join('')+
      '</div><section><h2>动作预览</h2><div class="modes"><button data-mode="look">转头</button><button data-mode="talk">说话</button><button data-mode="reach">伸手</button></div>'+
      '<div class="transport"><button id="play"></button><input id="time" aria-label="动作进度" type="range" min="0" max="1000" value="0"><output></output></div></section>'+
      '<section><div class="row"><button id="orbit">自动旋转</button><button id="reset">恢复视角</button></div><p>拖动进度条可逐帧看动作。展厅仅供预览，返回后仍使用原画牌桌。</p></section></aside></main>'
    const q=s=>root.querySelector(s),canvas=q('#actor'),main=q('main')
    const notice=document.createElement('div')
    notice.className='notice'
    notice.setAttribute('role','status')
    q('article').append(notice)
    const message=text=>{
      main.classList.add('pending')
      notice.hidden=false
      notice.textContent=text
    }
    message('正在准备六个卡通角色…')
    let disposed=false,release,started=false
    function dispose(){
      if(disposed)return
      disposed=true
      canvas.removeEventListener('webglcontextlost',lost)
      release?.()
      if(started){
        // 有的浏览器在图形加速被禁用时会直接拒绝获取上下文。
        try{canvas.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext()}catch{}
      }
    }
    if(close)q('#exit').onclick=()=>{dispose();close()}
    function lost(){
      started=false
      dispose()
      message('图形加速已中断，请重新打开展厅。')
    }
    function failed(){
      if(disposed||!host.isConnected)return
      message(started?'无法绘制人物，请开启图形加速后重新打开展厅。':'无法准备角色，请重新打开完整的离线文件。')
      dispose()
    }
    function start(){
      try{
        if(disposed||!host.isConnected||host.closest('dialog')?.open===false)return
        started=true
        const renderer=PokerSpotlight.create(canvas,false)
        if(!renderer){
          started=false
          message('当前浏览器未提供 WebGL 2，无法旋转查看模型。请开启浏览器图形加速后重试。原画牌桌不需要图形加速。')
          return
        }
        canvas.addEventListener('webglcontextlost',lost)
        release=preview(host,root,canvas,renderer,failed)
        notice.hidden=true
        main.classList.remove('pending')
      }catch{failed()}
    }
    start()
    return dispose
  }
  function preview(host,root,canvas,renderer,failed){
    const F=PokerFigure,q=s=>root.querySelector(s),all=s=>[...root.querySelectorAll(s)]
    const models=F.names.map((_,i)=>F.build(i)),draws=models.map(m=>renderer.attach(m))
    const seat=chair(),seatView=renderer.attach(seat),fixed=F.pose(seat)
    canvas.width=408;canvas.height=376
    all('[data-id]').forEach((button,i)=>{
      const m=models[i]
      renderer.clear()
      draws[i](F.pose(m),{yaw:i%2?-.24:.24,pitch:.04,size:18.2,target:[0,m.b.head[1]+.7,8]})
      button.querySelector('canvas').getContext('2d').drawImage(canvas,0,0,204,188)
    })
    let id=0,kind='look',t=0,shot=0,raf,last=0,moving=!matchMedia('(prefers-reduced-motion: reduce)').matches
    let orbit=false,drag,zoom=1,yaw=-.46,pitch=.105
    const time=q('#time')
    const lengths={look:3.6,talk:2.8,reach:2.2}
    function select(attr,choice){
      for(const b of all('[data-'+attr+']'))b.setAttribute('aria-pressed',String(b.dataset[attr]===String(choice)))
    }
    function sync(){
      select('id',id);select('mode',kind);select('shot',shot)
      q('h1').textContent=F.names[id]
      q('.caption small').textContent=id?'对手　/　0'+id:'发牌席　/　DEALER'
      q('#play').textContent=moving?'Ⅱ':'▶'
      q('#play').setAttribute('aria-label',moving?'暂停动作':'播放动作')
      q('#orbit').setAttribute('aria-pressed',String(orbit))
      q('.floor').hidden=!!shot||zoom>1.1
      request()
    }
    let stopped=false
    function request(){if(!stopped&&!raf)raf=requestAnimationFrame(render)}
    function render(now){
      raf=0
      if(stopped||!host.isConnected)return
      try{draw(now)}catch{failed()}
    }
    function draw(now){
      const dt=last?Math.min(60,now-last)*.001:0
      last=now
      if(moving)t=(t+dt/lengths[kind])%1
      if(orbit)yaw+=dt*.48
      time.value=Math.round(t*1000)
      q('output').textContent=(lengths[kind]*t).toFixed(1)+'s'
      const w=canvas.clientWidth,h=canvas.clientHeight,k=Math.min(2,devicePixelRatio||1)
      if(!w||!h)return
      if(canvas.width!==Math.round(w*k)||canvas.height!==Math.round(h*k)){
        canvas.width=Math.round(w*k);canvas.height=Math.round(h*k)
      }
      const m=models[id],pose=F.pose(m,F.demo(id,kind,t))
      const camera={yaw,pitch,size:[82,43,20][shot]*Math.max(1,[.68,.91,1][shot]*h/w)/zoom,
        target:shot===0?[0,9,16]:shot===1?[0,39,14]:[0,m.b.head[1]+.5,8]}
      renderer.stage(()=>{
        if(!shot)seatView(fixed,camera)
        draws[id](pose,camera)
      })
      if(moving||orbit)request()
    }
    const stopSpin=()=>{orbit=false;sync()}
    const reset=()=>{zoom=1;yaw=-.46;pitch=.105;stopSpin()}
    all('[data-id]').forEach(b=>b.onclick=()=>{id=+b.dataset.id;t=0;sync()})
    all('[data-mode]').forEach(b=>b.onclick=()=>{kind=b.dataset.mode;t=0;moving=true;sync()})
    all('[data-shot]').forEach(b=>b.onclick=()=>{shot=+b.dataset.shot;zoom=1;sync()})
    time.oninput=()=>{t=+time.value/1000;moving=false;sync()}
    q('#play').onclick=()=>{moving=!moving;sync()}
    q('#orbit').onclick=()=>{orbit=!orbit;sync()}
    q('#reset').onclick=canvas.ondblclick=reset
    canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);drag=e;stopSpin()}
    const rotate=(x,y)=>{yaw+=x;pitch=Math.max(-1.27,Math.min(1.27,pitch+y));request()}
    canvas.onpointermove=e=>{
      if(drag){rotate((e.clientX-drag.clientX)*.011,(e.clientY-drag.clientY)*.009);drag=e}
    }
    canvas.onlostpointercapture=canvas.onpointercancel=canvas.onpointerup=()=>{drag=null}
    canvas.onkeydown=e=>{
      if(e.key.startsWith('Arrow')){
        e.preventDefault();stopSpin()
        rotate(e.key==='ArrowLeft'?-.15:e.key==='ArrowRight'?.15:0,e.key==='ArrowUp'?-.12:e.key==='ArrowDown'?.12:0)
      }
    }
    canvas.onwheel=e=>{e.preventDefault();zoom=Math.max(.55,Math.min(2.6,zoom*Math.exp(-.001*e.deltaY)));sync()}
    const resize=new ResizeObserver(request)
    resize.observe(canvas)
    sync()
    return ()=>{stopped=true;cancelAnimationFrame(raf);resize.disconnect()}
  }
  function open(){
    const dialog=document.createElement('dialog')
    dialog.id='sculptures'
    dialog.setAttribute('aria-label','3D 人物展厅')
    dialog.style.cssText='padding:0;border:0;margin:0;width:100vw;height:100dvh;max-width:100%;max-height:100%;background:#091714'
    const host=document.createElement('div')
    dialog.append(host)
    document.body.append(dialog)
    dialog.showModal()
    const dispose=mount(host,()=>dialog.close())
    dialog.onclose=()=>{dispose?.();dialog.remove()}
    dialog.addEventListener('keydown',e=>e.stopPropagation())
    host.shadowRoot.querySelector('#exit').focus()
  }
  return {open,mount}
})()
