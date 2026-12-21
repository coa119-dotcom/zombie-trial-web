(() => {
  // 역 목록과 주석 화면이 같은 바깥 틀을 쓴다. 안쪽 게임에는 가로 크기만 전달한다.
  const nav = document.querySelector('body > nav');
  const style = document.createElement('style');
  style.textContent = `
    html,body {margin:0;overflow:hidden;overscroll-behavior:none;touch-action:pan-x pan-y}
    body {position:fixed;box-sizing:border-box;container-type:size;width:100vw;height:100dvh;
      transform:translate(-50%,-50%);-webkit-text-size-adjust:none;text-size-adjust:none;
      padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)}
    body[data-rotated] {transform:translate(-50%,-50%) rotate(90deg);
      padding:env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left) env(safe-area-inset-top)}
  `;
  document.head.append(style);
  const body = document.body;
  let stroke, pointer;
  function fitStage() {
    const view = window.visualViewport;
    const width = view?.width ?? innerWidth, height = view?.height ?? innerHeight;
    const rotated = innerHeight > innerWidth && matchMedia('(pointer: coarse)').matches;
    if (rotated !== body.hasAttribute('data-rotated')) {
      if (stroke) canvas.onpointercancel();
      const win = document.querySelector('iframe')?.contentWindow;
      if (win) win.dispatchEvent(new Event('orientationchange'));
    }
    body.toggleAttribute('data-rotated', rotated);
    body.style.left = (view?.offsetLeft ?? 0) + width/2 + 'px';
    body.style.top = (view?.offsetTop ?? 0) + height/2 + 'px';
    body.style.width = (rotated ? height : width) + 'px';
    body.style.height = (rotated ? width : height) + 'px';
    if (document.activeElement instanceof HTMLInputElement)
      document.activeElement.scrollIntoView({block:'center',inline:'nearest'});
  }
  fitStage();
  window.addEventListener('resize', fitStage);
  window.visualViewport?.addEventListener('resize', fitStage);
  window.visualViewport?.addEventListener('scroll', fitStage);
  if (!nav) return;
  style.textContent += `
    nav {align-items:center;height:58px;white-space:nowrap}
    nav button {padding:6px 9px}
    #pen, #tools button:last-child {background:#edc583;color:#211906;font-weight:bold}
    #tools:not([hidden]) {display:flex;align-items:center;gap:6px}
    #tools span {font-size:13px;color:#ead9ba}
    #tools input {width:min(28cqw,320px);font-size:16px;padding:7px;background:#191b1c;border:1px solid #cbac79;color:white;border-radius:5px}
    #tools button {background:#26282a;color:white}
    nav [hidden], nav.edit > button {display:none}
    #ink {position:absolute;touch-action:none;cursor:crosshair;z-index:5}
    @container (max-width:700px){nav, #tools{gap:2px;font-size:12px}nav button{padding:6px 4px}#tools span{max-width:100px;white-space:normal;font-size:11px}}
  `;
  nav.insertAdjacentHTML('beforeend', `<button id="pen">✎ 주석</button><div id="tools" hidden>
    <span role="status">클릭해서 메모 · 드래그로 그리기</span>
    <input hidden maxlength="60" placeholder="메모 입력 후 Enter">
    <button title="Ctrl+Z">실행 취소</button><button>저장</button><button>복사</button><button>닫기</button></div>`);
  const tools = nav.querySelector('#tools'), input = tools.querySelector('input'), status = tools.querySelector('span');
  const [undo, save, copy, close] = tools.querySelectorAll('button');
  const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d');
  canvas.id = 'ink';
  const hint = status.textContent;
  let paths = [], anchor, targets, bounds;
  const resize = new ResizeObserver(layout);
  function landscapeRect(target) {
    return {left:target.offsetLeft, top:target.offsetTop, width:target.offsetWidth, height:target.offsetHeight};
  }
  function layout() {
    const rects = targets.map(landscapeRect);
    const left = rects[0].left, top = rects[0].top;
    bounds = {left,top,width:rects.at(-1).left+rects.at(-1).width-left,height:rects[0].height};
    for(const key in bounds) canvas.style[key]=bounds[key]+'px';
    canvas.width = Math.round(bounds.width*2);
    canvas.height = Math.round(bounds.height*2);
    paint();
  }
  function paint() {
    const w=canvas.width/2,h=canvas.height/2;
    ctx.setTransform(2,0,0,2,0,0);
    ctx.clearRect(0,0,w,h);
    ctx.lineCap=ctx.lineJoin='round';
    ctx.font='bold 16px Malgun Gothic, sans-serif';
    for(const path of [...paths,stroke,anchor].filter(Boolean)){
      const [x,y]=[path[0][0]*w,path[0][1]*h];
      ctx.beginPath();ctx.moveTo(x,y);
      for(const [u,v] of path) ctx.lineTo(u*w,v*h);
      if(path.length===1) ctx.lineTo(x+.1,y);
      ctx.lineWidth=path.length===1?13:6;ctx.strokeStyle='#180900cc';ctx.stroke();
      ctx.lineWidth-=3;ctx.strokeStyle='#ff5a43';ctx.stroke();
      const label=path===anchor?input.value:path.label;
      if(label){
        const size=Math.min(w,ctx.measureText(label).width+18);
        const l=Math.max(0,Math.min(w-size,x+9)),t=y<36?y+6:y-34;
        ctx.fillStyle='#151210f5';ctx.fillRect(l,t,size,30);
        ctx.fillStyle='#fff3d6';ctx.fillText(label,l+9,t+21,size-18);
      }
    }
    undo.disabled=!paths.length&&!anchor;
  }
  function commit(){
    if(!anchor)return;
    anchor.label=input.value.trim(); paths.push(anchor);anchor=null;
    input.hidden=true;input.value='';status.hidden=false;paint();
  }
  const point=e=>{
    const r=canvas.getBoundingClientRect();
    const x=(e.clientX-r.left)/r.width, y=(e.clientY-r.top)/r.height;
    return body.hasAttribute('data-rotated') ? [y,1-x] : [x,y];
  };
  canvas.onpointerdown=e=>{
    if(!e.isPrimary||e.button!==0)return;
    commit();status.textContent=hint;
    pointer=e.pointerId;canvas.setPointerCapture(pointer);stroke=[point(e)];paint();
  };
  canvas.onpointermove=e=>{
    if(!stroke||!canvas.hasPointerCapture(e.pointerId))return;
    const p=point(e),last=stroke.at(-1);
    if(Math.hypot((p[0]-last[0])*bounds.width,(p[1]-last[1])*bounds.height)<3)return;
    stroke.push(p);paint();
  };
  canvas.onpointercancel=()=>{
    if(canvas.hasPointerCapture(pointer))canvas.releasePointerCapture(pointer);
    stroke=null;paint();
  };
  canvas.onpointerup=e=>{
    if(!stroke||!e.isPrimary)return;
    if(stroke.length===1){
      anchor=stroke;status.hidden=true;input.hidden=false;input.focus();
    } else paths.push(stroke);
    stroke=null;paint();
  };
  input.oninput=paint;
  undo.onclick=()=>{if(anchor)commit();paths.pop();paint();status.textContent=hint};
  nav.querySelector('#pen').onclick=()=>{
    targets=[...document.querySelectorAll('section:not([hidden]) :is(iframe,img)')];
    nav.classList.add('edit');tools.hidden=false;status.textContent=hint;
    document.body.append(canvas);layout();resize.observe(targets[0]);
    close.focus();
  };
  close.onclick=()=>{
    commit();stroke=null;paths=[];canvas.remove();tools.hidden=true;
    nav.classList.remove('edit');resize.disconnect();
  };
  window.addEventListener('keydown',e=>{
    if(tools.hidden||e.isComposing)return;
    if(e.key==='Escape'){if(anchor)undo.click();else close.click()}
    if(e.key==='Enter'&&anchor){e.preventDefault();commit()}
    if(e.ctrlKey&&e.key==='z'&&!anchor){e.preventDefault();undo.click()}
  });
  async function capture(){
    const out=document.createElement('canvas');
    out.width=canvas.width;out.height=canvas.height;
    const c=out.getContext('2d');c.fillStyle='#0b0d0e';c.fillRect(0,0,out.width,out.height);
    for(const target of targets){
      const r=landscapeRect(target);
      let pic=target;
      if(target.contentDocument){
        const doc=target.contentDocument,win=target.contentWindow;
        if(!win.htmlToImage)await new Promise((resolve,reject)=>{
          const s=doc.createElement('script');s.src=new URL('package/dist/html-to-image.js',location.href);
          s.onload=resolve;s.onerror=reject;doc.head.append(s);
        });
        pic=await win.htmlToImage.toCanvas(doc.body,{width:win.innerWidth,height:win.innerHeight,pixelRatio:2,skipFonts:true,
          style:{transform:'none',top:'0',left:'0',position:'relative'}});
      }
      c.drawImage(pic,(r.left-bounds.left)*2,0,r.width*2,r.height*2);
    }
    c.drawImage(canvas,0,0);
    return new Promise((resolve,reject)=>out.toBlob(blob=>blob?resolve(blob):reject()));
  }
  async function send(write){
    commit();status.textContent='이미지 만드는 중…';save.disabled=copy.disabled=true;
    try{
      const blob=await capture();
      if(write){
        await navigator.clipboard.write([new ClipboardItem({'image/png':blob})]);
        status.textContent='복사됨 · 채팅에 Ctrl+V';
      }else{
        const link=document.createElement('a');link.download='시험판-주석.png';link.href=URL.createObjectURL(blob);link.click();
        setTimeout(()=>URL.revokeObjectURL(link.href),30000);status.textContent='PNG 저장 요청 완료';
      }
    }catch(e){console.error(e);status.textContent=write?'복사 실패 · 저장을 눌러 주세요':'저장 실패 · 화면 캡처를 이용해 주세요'}
    finally{save.disabled=copy.disabled=false}
  }
  copy.onclick=()=>send(true);save.onclick=()=>send(false);
})();
