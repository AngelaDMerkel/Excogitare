/* The right history fades at the measured lower edge of the menu. */
(() => {
  const panel=document.querySelector('.panel'),workspace=document.querySelector('.workspace');
  function align(){
    if(document.body.dataset.historyLayout!=='right'||!panel.offsetHeight)return;
    const p=panel.getBoundingClientRect(),w=workspace.getBoundingClientRect(),scale=workspace.clientHeight/w.height;
    const end=Math.max(96,Math.min(workspace.clientHeight-16,(p.bottom-w.top)*scale));
    const value=`${end}px`;if(document.body.style.getPropertyValue('--history-menu-end')!==value){document.body.style.setProperty('--history-menu-end',value);document.querySelector('#world-list .current')?.scrollIntoView({block:'nearest',inline:'nearest'});}
  }
  new ResizeObserver(align).observe(panel);window.addEventListener('resize',align);window.addEventListener('v3:sidebar-fit',align);align();
})();

// Identify similar revisions without adding permanent captions to the carousel.
(() => {
  const tip=document.getElementById('snapshot-tip'),list=document.getElementById('world-list');
  if(!tip)return;
  let timer;
  function hide(){clearTimeout(timer);tip.hidden=true;}
  function show(event){
    const card=event.target.closest('.world-card');
    if(!card||card.contains(event.relatedTarget))return;
    hide();
    timer=setTimeout(()=>{
      if(!card.isConnected||!card.getClientRects().length)return;
      const rect=card.getBoundingClientRect(),bounds=list.getBoundingClientRect();
      if(rect.top>=bounds.bottom||rect.bottom<=bounds.top)return;
      tip.querySelector('strong').textContent=card.dataset.name;
      tip.querySelector('span').textContent=card.dataset.detail;
      tip.hidden=false;
      tip.style.right=`${innerWidth-rect.left+12}px`;
      tip.style.top=`${Math.max(8,Math.min(innerHeight-tip.offsetHeight-8,rect.top+(rect.height-tip.offsetHeight)/2))}px`;
    },event.type==='focusin'?0:420);
  }
  list.addEventListener('pointerover',show);
  list.addEventListener('pointerout',event=>{if(!event.target.closest('.world-card')?.contains(event.relatedTarget))hide();});
  list.addEventListener('focusin',show);
  list.addEventListener('focusout',hide);
  list.addEventListener('scroll',hide);
  list.addEventListener('click',hide);
  window.addEventListener('resize',hide);
  window.addEventListener('blur',hide);
  document.addEventListener('keydown',event=>{if(event.key==='Escape')hide();});
})();
