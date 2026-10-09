/* Compact visibility study over prepared, session-only history. */
(() => {
  const original=current;original.change='Original';original.kept=true;
  const all=original.map.tiles.map((_,i)=>i),versions=[['woodland','More woodland'],['pass','Lower mountains'],['redistribute','New resources']];
  history=[original,...versions.map(([action,label])=>({...original,uid:++serial,kept:action==='redistribute',change:label,map:window.V3ExistingRules.refineLocal(original.map,action,all,'moderate').map}))];
  let mode='all';
  const shelf=document.querySelector('.shelf'),list=$('world-list'),control=document.createElement('details');control.className='history-mode';
  const summary=document.createElement('summary');summary.className='paper';summary.title='History visibility';summary.setAttribute('aria-haspopup','menu');summary.setAttribute('aria-expanded','false');summary.setAttribute('aria-controls','history-mode-menu');
  const label=document.createElement('span');summary.append(label);const arrow=document.createElement('span');arrow.dataset.icon='chevron';summary.append(arrow);
  const menu=document.createElement('div');menu.className='history-mode-menu paper';menu.id='history-mode-menu';menu.setAttribute('role','menu');menu.setAttribute('aria-label','History visibility');
  const choices=[['all','All','Show all snapshots'],['bookmarked','Bookmarked','Show only bookmarked snapshots'],['hidden','Hidden','Hide snapshots']];
  for(const [value,text,description] of choices){const button=document.createElement('button');button.type='button';button.dataset.historyMode=value;button.setAttribute('role','menuitemradio');button.title=description;button.append(document.createTextNode(text));const check=document.createElement('span');check.dataset.icon='check';button.append(check);button.onclick=()=>{mode=value;applyMode();control.open=false;summary.focus({preventScroll:true});};menu.append(button);}
  control.append(summary,menu);shelf.prepend(control);icons(control);
  const empty=document.createElement('small');empty.className='history-empty';empty.textContent='No bookmarks';empty.hidden=true;shelf.append(empty);
  const note=document.createElement('small');note.className='iteration-note';note.textContent='Design mockup · session history';document.querySelector('.workspace').append(note);
  function applyMode(){
    const selected=choices.find(([value])=>value===mode);label.textContent=selected[1];summary.setAttribute('aria-label',`History: ${selected[1]}`);summary.title=selected[2];
    for(const button of menu.querySelectorAll('button'))button.setAttribute('aria-checked',String(button.dataset.historyMode===mode));
    const worlds=new Map(history.map(world=>[world.historyId||String(world.uid),world]));let visible=0;const focused=document.activeElement;
    for(const row of list.querySelectorAll('.history-snapshot')){const world=worlds.get(row.dataset.snapshotId);row.hidden=mode==='bookmarked'&&!world?.kept;if(!row.hidden)visible++;if(row.hidden&&row.contains(focused))summary.focus({preventScroll:true});}
    list.hidden=mode==='hidden'||visible===0;empty.hidden=mode!=='bookmarked'||visible>0;
  }
  const baseShelf=renderShelf;renderShelf=function(){baseShelf();applyMode();};
  new MutationObserver(applyMode).observe(list,{attributes:true,subtree:true,attributeFilter:['aria-description']});
  control.addEventListener('toggle',()=>{summary.setAttribute('aria-expanded',String(control.open));if(control.open)menu.querySelector('[aria-checked=true]')?.focus({preventScroll:true});});
  control.addEventListener('keydown',event=>{
    if(event.key==='Escape'){event.preventDefault();control.open=false;summary.focus({preventScroll:true});return;}
    if(event.key==='Tab'&&control.open){control.open=false;summary.focus({preventScroll:true});return;}
    if(!['ArrowDown','ArrowUp','Home','End'].includes(event.key))return;
    event.preventDefault();const buttons=[...menu.querySelectorAll('button')],index=buttons.indexOf(document.activeElement);
    if(!control.open){control.open=true;return;}
    buttons[event.key==='Home'?0:event.key==='End'?buttons.length-1:(index+(event.key==='ArrowUp'?-1:1)+buttons.length)%buttons.length].focus();
  });
  document.addEventListener('pointerdown',event=>{if(control.open&&!control.contains(event.target))control.open=false;});
  setCurrent(original);applyMode();
})();
