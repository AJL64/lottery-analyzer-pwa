/* Step 11.2: export the exact displayed full form for private Drive import. */
(() => {
  'use strict';
  const button = document.getElementById('saveManualFormBtn');
  const status = document.getElementById('manualFormStatus');
  const blocksEl = document.getElementById('formBlocks');
  const summaryEl = document.getElementById('formSummary');
  if (!button || !status || !blocksEl || !summaryEl) return;

  const VERSION = 'v1.2.0';
  const algorithms = ['Most Popular','Longest Overdue','Balanced','Gap Ratio','Random'];
  const requests = new WeakMap();
  let busy = false;

  function preview() {
    if (typeof displayedForm === 'undefined' || typeof formSource === 'undefined') return null;
    if (!displayedForm || !formSource || displayedForm.basedOnDraw !== formSource.lastDraw.drawId)
      return null;
    if (blocksEl.querySelectorAll('.form-row').length !== 10) return null;
    return displayedForm;
  }

  function setStatus(text, error=false) {
    status.textContent = text;
    status.style.color = error ? '#a82626' : '#475569';
  }

  function updateButton() {
    button.disabled = busy || !preview();
    button.style.opacity = button.disabled ? '.52' : '1';
    button.style.cursor = button.disabled ? 'default' : 'pointer';
  }

  function copyForm(form) {
    if (!Number.isInteger(form.basedOnDraw) || form.basedOnDraw<=0 ||
        !Array.isArray(form.blocks) || form.blocks.length !== 10)
      throw new Error('The displayed form is invalid.');
    const blocks = form.blocks.map((b,i) => {
      if(b.block !== i+1 || b.algorithm !== algorithms[Math.floor(i/2)] ||
          !Array.isArray(b.regular) || b.regular.length !== 6 ||
          new Set(b.regular).size !== 6 || b.regular.some(n=>!Number.isInteger(n)||n<1||n>37) ||
          !Number.isInteger(b.extra)||b.extra<1||b.extra>7)
        throw new Error('Invalid displayed block '+(i+1));
      return {block:b.block,algorithm:b.algorithm,regular:[...b.regular],extra:b.extra};
    });
    const regular = new Set(blocks.flatMap(b=>b.regular)).size;
    const strong = new Set(blocks.map(b=>b.extra)).size;
    let maxOverlap = 0;
    for (let i=0;i<blocks.length;i++) for(let j=0;j<i;j++)
      maxOverlap=Math.max(maxOverlap,blocks[i].regular.filter(n=>blocks[j].regular.includes(n)).length);
    if (regular!==37||strong!==7||maxOverlap>3 ||
        form.coverage?.regular!==regular||form.coverage?.strong!==strong||form.coverage?.maxOverlap!==maxOverlap)
      throw new Error('Displayed full form failed diversification checks.');
    return {basedOnDraw:form.basedOnDraw,blocks,coverage:{regular,strong,maxOverlap}};
  }

  function requestId() {
    if (typeof crypto.randomUUID==='function') return crypto.randomUUID();
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    bytes[6]=(bytes[6]&15)|64;bytes[8]=(bytes[8]&63)|128;
    const hex=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
    return [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-');
  }

  async function pendingTarget(base) {
    // Performance snapshot contains the official target verified by the home PC.
    // The importer MUST check the official source again; this snapshot isn't proof of freshness.
    const response = await fetch('performance.json',{cache:'no-store'});
    if(!response.ok) throw new Error('Performance snapshot unavailable (HTTP '+response.status+').');
    const data=await response.json();
    if(data.schemaVersion!==1||data.scope!=='Automatic'||!Array.isArray(data.forms))
      throw new Error('Invalid performance snapshot.');
    const matching=data.forms.filter(f=>f.status==='PENDING'&&f.type==='Automatic'&&
      f.basedOnDraw===base&&f.targetDraw===base+1&&f.formId==='AUTO-'+f.targetDraw);
    if(matching.length!==1)
      throw new Error('No verified upcoming draw matches this preview. Synchronize history and refresh the performance export first.');
    const target=matching[0];
    const deadline=Date.parse(target.deadlineUtc);
    if(!Number.isFinite(deadline)||Date.now()>=deadline)
      throw new Error('The archived draw time has passed. Refresh the history and generate a new form.');
    if(!/^\d{2}\/\d{2}\/\d{4}$/.test(target.drawDate))
      throw new Error('Invalid verified draw date.');
    return target;
  }

  function download(payload) {
    const name='manual_'+payload.targetDraw+'_'+payload.requestId+'.json';
    const file=new Blob([JSON.stringify(payload,null,2)+'\n'],{type:'application/json'});
    const url=URL.createObjectURL(file);
    try {
      const link=document.createElement('a');
      link.href=url;link.download=name;link.style.display='none';
      document.body.appendChild(link);
      link.click();
      link.remove();
    } finally {
      // Give the browser time to start the download before releasing the URL.
      setTimeout(()=>URL.revokeObjectURL(url),30000);
    }
    return name;
  }

  button.addEventListener('click',async () => {
    if(busy) return;
    const form=preview();
    if(!form) {setStatus('Generate a full form first.',true);updateButton();return;}
    busy=true;updateButton();
    setStatus('Checking the archived upcoming draw…');
    try {
      const copy=copyForm(form);
      const target=await pendingTarget(copy.basedOnDraw);
      if(preview()!==form)
        throw new Error('The displayed form changed during the check. Please try again.');
      // Copy again to ensure an in-place mutation cannot alter the exported form.
      if(JSON.stringify(copy)!==JSON.stringify(copyForm(form)))
        throw new Error('The displayed form changed during the check. Please try again.');
      let id=requests.get(form);
      if(!id){id=requestId();requests.set(form,id);}
      const payload={
        schemaVersion:1,type:'Manual',requestId:id,algorithmVersion:VERSION,
        exportedAtUtc:new Date().toISOString(),targetDraw:target.targetDraw,
        drawDate:target.drawDate,deadlineUtc:target.deadlineUtc,...copy
      };
      if(Date.now()>=Date.parse(payload.deadlineUtc))
        throw new Error('The archived draw time has passed.');
      const name=download(payload);
      setStatus('Download requested: '+name+' | Draw #'+target.targetDraw+
        ' ('+target.drawDate+'). Move the JSON file into the private Google Drive Inbox. It is not yet archived.');
    } catch(error) {
      setStatus('Manual export stopped: '+error.message,true);
    } finally {
      busy=false;updateButton();
    }
  });
  // Existing app.js controls the preview; watch its visible output without changing its engine.
  const watcher=new MutationObserver(updateButton);
  watcher.observe(blocksEl,{childList:true,subtree:true});
  watcher.observe(summaryEl,{childList:true,subtree:true,characterData:true});
  updateButton();
})();
