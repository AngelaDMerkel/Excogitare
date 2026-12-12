/* Share map downloads and preserve the two-action mobile boundary. */
(() => {
  const media=matchMedia('(max-width:600px), (max-width:1000px) and (pointer:coarse)');
  const randomise=document.getElementById('mobile-randomise');
  randomise.onclick=()=>window.V3Mobile.randomise();
  for(const save of [document.getElementById('mobile-save'),document.getElementById('desktop-save')].filter(Boolean)){
  save.onclick=event=>{
    if(document.body.getAttribute('aria-busy')==='true'){event.preventDefault();return;}
    try{
      const file=window.V3Mobile.downloadRecord(),url=URL.createObjectURL(new Blob([file.bytes],{type:'application/octet-stream'}));
      save.href=url;save.download=file.name;setTimeout(()=>URL.revokeObjectURL(url),60000);
      clearSaveError();
    }catch(error){
      event.preventDefault();
      if(media.matches||!document.getElementById('save-error'))window.toast(error.message);
      else showSaveError(error);
    }
  };
  save.onkeydown=event=>{if(event.key===' '){event.preventDefault();save.click();}};
  }
  const notice=document.getElementById('save-error'),review=document.getElementById('review-save');
  function clearSaveError(){if(notice)notice.hidden=true;}
  function showSaveError(error){
    const count=error.placementCount;
    const pending=!!preview;
    document.getElementById('save-message').textContent=count
      ?`${pending?'Original map':'Map'} has ${count} placement issue${count===1?'':'s'}. ${pending?'Apply or discard the preview before reviewing.':'Correct before saving.'}`
      :error.message;
    review.hidden=!count||pending;
    notice.hidden=false;
  }
  if(notice){
    document.getElementById('dismiss-save').onclick=()=>{clearSaveError();document.getElementById('desktop-save').focus();};
    review.onclick=()=>{
      if(guardPreview())return;
      clearSaveError();setMode('refine');checkTerrain();
      document.querySelector('.rf-issue-group summary')?.focus();
    };
    document.addEventListener('v3:save-target',clearSaveError);
  }
  function refresh(){
    clearSaveError();
    document.body.classList.toggle('mobile-simple',media.matches);
    if(media.matches){for(const dialog of document.querySelectorAll('dialog[open]'))dialog.close();document.getElementById('layers-menu').hidden=true;document.getElementById('layers-button').setAttribute('aria-expanded','false');}
    requestAnimationFrame(()=>window.V3Mobile.refresh());
  }
  media.addEventListener('change',refresh);refresh();
})();
