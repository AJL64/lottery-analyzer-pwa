'use strict';
const $ = id => document.getElementById(id);
const ALGORITHMS = ['Most Popular','Longest Overdue','Balanced','Gap Ratio','Random'];
const num = (value, digits=0) => value == null ? '—' : new Intl.NumberFormat('en-US', {
  minimumFractionDigits: digits, maximumFractionDigits: digits
}).format(value);
const rate = value => value == null ? '—' : num(value*100,1)+'%';
const distinct = values => new Set(values).size === values.length;
const validNumbers = values => Array.isArray(values) && values.length === 6 &&
  distinct(values) && values.every(n => Number.isInteger(n) && n>=1 && n<=37);
const validExtra = n => Number.isInteger(n) && n>=1 && n<=7;
function node(tag, cls, text) {
  const el = document.createElement(tag);
  if(cls) el.className=cls;
  if(text !== undefined) el.textContent=text;
  return el;
}
function add(parent, ...children) { parent.append(...children); return parent; }
function assert(ok, message) { if(!ok) throw new Error(message); }
function validate(data) {
  assert(data && data.schemaVersion===1 && data.scope==='Automatic', 'Unsupported performance data format');
  assert(Array.isArray(data.forms)&&Array.isArray(data.algorithms)&&data.summary&&data.randomReference,'Incomplete performance file');
  const s = data.summary, f = data.forms;
  assert(f.length===s.savedForms && f.filter(x=>x.status==='PENDING').length===s.pendingForms &&
    f.filter(x=>x.status==='EVALUATED').length===s.evaluatedForms &&
    s.evaluatedForms*10===s.evaluatedBlocks && s.pendingForms+s.evaluatedForms===s.savedForms,
    'Form totals are inconsistent');
  const metricsOk=x=>x && Number.isInteger(x.evaluatedBlocks)&&x.evaluatedBlocks>=0 &&
    Array.isArray(x.regularMatchDistribution)&&x.regularMatchDistribution.length===7 &&
    x.regularMatchDistribution.every(n=>Number.isInteger(n)&&n>=0) &&
    x.regularMatchDistribution.reduce((a,b)=>a+b,0)===x.evaluatedBlocks &&
    (x.evaluatedBlocks ? Number.isFinite(x.averageRegularMatches)&&x.averageRegularMatches>=0&&x.averageRegularMatches<=6 &&
      Number.isFinite(x.strongMatchRate)&&x.strongMatchRate>=0&&x.strongMatchRate<=1 :
      x.averageRegularMatches===null&&x.strongMatchRate===null);
  assert(metricsOk(s),'Invalid performance totals');
  assert(data.algorithms.every(a=>ALGORITHMS.includes(a.algorithm)&&typeof a.algorithmVersion==='string'&&metricsOk(a)),'Invalid algorithm statistics');
  assert(distinct(f.map(x=>x.targetDraw)),'Duplicate draw in archive');
  for(const form of f) {
    assert(form.formId==='AUTO-'+form.targetDraw && Number.isInteger(form.targetDraw) && form.type==='Automatic' &&
      typeof form.drawDate==='string'&&typeof form.deadlineIsrael==='string'&&typeof form.algorithmVersion==='string' &&
      Array.isArray(form.blocks)&&form.blocks.length===10 && form.coverage &&
      form.coverage.regular===37&&form.coverage.strong===7&&form.coverage.maxOverlap<=3,'Invalid automatic form');
    const done=form.status==='EVALUATED';
    assert(done ? form.actual&&form.actual.draw===form.targetDraw&&validNumbers(form.actual.regular)&&validExtra(form.actual.extra)&&metricsOk(form.evaluation)
      : form.status==='PENDING'&&form.actual===null&&form.evaluation===null,'Invalid archived result');
    form.blocks.forEach((b,i)=>{
      assert(b.block===i+1&&b.algorithm===ALGORITHMS[Math.floor(i/2)]&&validNumbers(b.regular)&&validExtra(b.extra),'Invalid saved block');
      if(done) {
        const matched=b.regular.filter(n=>form.actual.regular.includes(n));
        assert(b.result&&b.result.regularMatches===matched.length&&b.result.regularGap===6-matched.length &&
          b.result.strongMatch===(b.extra===form.actual.extra)&&Array.isArray(b.result.matchedNumbers)&&
          b.result.matchedNumbers.length===matched.length&&matched.every(n=>b.result.matchedNumbers.includes(n)),
          'Invalid block comparison');
      } else assert(b.result===null,'Pending block has a result');
    });
  }
  return data;
}
const empty = text => node('div','empty',text);

function ball(n, strong=false, state='') {
  const b=node('span','ball'+(strong?' strong':'')+(state?' '+state:''),String(n).padStart(2,'0'));
  b.setAttribute('aria-label',(strong?'Strong number ':'Number ')+n+(state==='matched'?', match':state==='missed'?', not matched':''));
  return b;
}
function ballRow(regular, extra, result=null, actual=false) {
  const wrap=node('div',actual?'actual-balls':'balls');
  for(const n of regular) wrap.append(ball(n,false,result?(result.matchedNumbers.includes(n)?'matched':'missed'):''));
  wrap.append(ball(extra,true,result?(result.strongMatch?'matched':'missed'):''));
  return wrap;
}
function covItem(label,value) { const el=node('span');return add(el,node('b','',value),document.createTextNode(' '+label)); }
function legend(done) {
  const wrap=node('div','legend');
  const item=(cls,label)=>add(node('span'),node('i',cls),document.createTextNode(label));
  if(done) add(wrap,item('legend-match','Matched'),item('legend-miss','Not matched'),item('legend-strong','Strong number (last ball)'));
  else add(wrap,item('','Regular'),item('legend-strong','Strong'));
  return wrap;
}
function renderForm(data) {
  const root=$('formArea');root.replaceChildren();
  const f=data.forms.find(x=>String(x.targetDraw)===$('drawSelect').value);
  if(!f) { root.append(empty('No automatic recommendations have been saved yet.'));return; }
  const done=f.status==='EVALUATED';
  const context=node('div','draw-context');
  const title=add(node('div'),node('div','draw-number','Draw #'+f.targetDraw),node('div','draw-date',f.drawDate+' · '+f.deadlineIsrael.slice(11,16)+' Israel time'));
  const pill=node('span','status-pill'+(done?' done':''),done?'EVALUATED':'AWAITING RESULTS');
  context.append(add(node('div','draw-main'),title,pill));
  context.append(node('p','context-line',f.formId+' · Based on draw #'+f.basedOnDraw+' · '+f.algorithmVersion));
  if(done) {
    context.append(node('div','actual-label','Official winning numbers'),ballRow(f.actual.regular,f.actual.extra,null,true));
  } else {
    context.append(node('p','context-line','The permanent form is saved. Match scores will appear after the official result is compared.'));
  }
  root.append(context);
  const cov=node('div','coverage');
  add(cov,covItem('regular coverage',f.coverage.regular+'/37'),covItem('strong coverage',f.coverage.strong+'/7'),covItem('max. overlap',f.coverage.maxOverlap+'/6'));
  root.append(cov,legend(done));
  for(const b of f.blocks) {
    const row=node('div','block-row');
    const label=add(node('div','block-name'),node('span','block-no',b.block),node('span','',b.algorithm));
    const score=node('div','block-score'+(done?'':' pending'));
    if(done) {
      add(score,node('b','',b.result.regularMatches+'/6'),node('span',b.result.strongMatch?'yes':'','Gap '+b.result.regularGap+' · '+(b.result.strongMatch?'Strong ✓':'Strong —')));
      score.title='Gap: '+b.result.regularGap+' regular numbers';
      score.setAttribute('aria-label',b.result.regularMatches+' regular matches, gap '+b.result.regularGap+', strong '+(b.result.strongMatch?'matched':'not matched'));
    } else { score.textContent='Pending'; }
    row.append(label,ballRow(b.regular,b.extra,b.result),score);
    root.append(row);
  }
  if(done) {
    const e=f.evaluation;
    const box=node('div','block-summary');
    for(const [value,label] of [[e.bestRegularMatches+'/6','Best regular match'],[num(e.averageRegularMatches,2),'Avg. matches / block'],[e.strongMatches+'/10','Strong matches']]){
      box.append(add(node('div'),node('strong','',value),node('span','',label)));
    }
    root.append(box);
  }
}
function renderAlgorithms(data) {
  const box=$('algorithmChart');box.replaceChildren();
  const selected=$('versionSelect').value;
  const groups=data.algorithms.filter(a=>a.algorithmVersion===selected);
  if(!groups.length) { box.append(empty('No algorithm data yet.'));return; }
  const ref=Number(data.randomReference.expectedRegularMatchesPerBlock);
  // Common six-match scale, not relative to the best observed bar.
  for(const alg of ALGORITHMS) {
    const g=groups.find(a=>a.algorithm===alg);
    if(!g) continue;
    const row=node('div','algo-row');
    const header=add(node('div','algo-top'),node('span','algo-name',alg),node('span','algo-value',num(g.averageRegularMatches,2)));
    const track=node('div','algo-track');
    if(g.evaluatedBlocks) {
      const fill=node('div','algo-fill');fill.style.width=(g.averageRegularMatches/6*100)+'%';track.append(fill);
    }
    if(Number.isFinite(ref)&&ref>=0&&ref<=6) {
      const line=node('div','ref-line');line.style.left=(ref/6*100)+'%';track.append(line);
    }
    track.setAttribute('aria-label',alg+': '+(g.evaluatedBlocks?num(g.averageRegularMatches,2)+' average matches':'no evaluated blocks')+'; maximum scale 6');
    const details=add(node('div','algo-details'),node('span','',num(g.evaluatedBlocks)+' evaluated blocks'),node('span','',g.evaluatedBlocks?'Strong: '+g.strongMatches+' / '+g.evaluatedBlocks:'Strong: —'));
    row.append(header,track,details);box.append(row);
  }
  if(groups.every(g=>!g.evaluatedBlocks)) box.append(node('p','footnote','No outcomes evaluated for this version yet.'));
}
function renderDistribution(data) {
  const box=$('distribution');box.replaceChildren();
  const {evaluatedBlocks,regularMatchDistribution:counts}=data.summary;
  $('distributionSubtitle').textContent='All evaluated blocks · '+num(evaluatedBlocks)+' blocks';
  if(!evaluatedBlocks) {box.append(empty('The distribution will appear once the first official comparison is complete.'));return;}
  const chart=node('div','histogram');
  const max=Math.max(1,...counts);
  counts.forEach((count,i)=>{
    const fill=node('div','hist-fill');fill.style.height=(count/max*100)+'%';
    const col=add(node('div','hist-col'),node('div','hist-count',count),add(node('div','hist-track'),fill),node('div','hist-label',i));
    col.setAttribute('aria-label',i+' regular matches: '+count+' blocks');
    chart.append(col);
  });
  box.append(chart,node('div','hist-caption','Number of regular matches per block'));
}
function populateSelect(select, choices, previous) {
  select.replaceChildren();
  for(const [value,label] of choices) {const opt=node('option','',label);opt.value=value;select.append(opt);}
  select.disabled=!choices.length;
  if(choices.some(([v])=>v===previous)) select.value=previous;
}
let current=null;
function render(data) {
  const draw=$('drawSelect').value, version=$('versionSelect').value;
  const s=data.summary;
  $('savedForms').textContent=num(s.savedForms);
  $('pendingForms').textContent=num(s.pendingForms);
  $('evaluatedForms').textContent=num(s.evaluatedForms);
  $('evaluatedBlocks').textContent=num(s.evaluatedBlocks)+' evaluated blocks';
  $('average').textContent=num(s.averageRegularMatches,2);
  $('strongRate').textContent='Strong match rate: '+rate(s.strongMatchRate);
  $('regularReference').textContent='Random reference: '+num(data.randomReference.expectedRegularMatchesPerBlock,3)+' regular matches per block · scale 0–6';
  $('strongReference').textContent='Random strong-match reference: '+rate(data.randomReference.expectedStrongMatchRate)+'.';
  populateSelect($('drawSelect'),[...data.forms].sort((a,b)=>b.targetDraw-a.targetDraw).map(f=>[String(f.targetDraw),'#'+f.targetDraw]),draw);
  populateSelect($('versionSelect'),[...new Set(data.algorithms.map(g=>g.algorithmVersion))].reverse().map(v=>[v,v]),version);
  renderForm(data);renderAlgorithms(data);renderDistribution(data);
  $('content').hidden=false;
}
async function refresh() {
  const button=$('refresh'), notice=$('message');
  button.disabled=true;
  notice.className='notice';
  notice.textContent='Loading archived recommendations…';
  try {
    const response=await fetch('performance.json',{cache:'no-store'});
    if(!response.ok) throw new Error('performance.json could not be loaded (HTTP '+response.status+')');
    const data=validate(await response.json());
    render(data);current=data;
    notice.textContent='Archive snapshot loaded · Automatic recommendations only · Not live lottery results';
  } catch(error) {
    notice.className='notice error';
    notice.textContent='Unable to load performance data: '+error.message+
      (current?' · Showing the previous loaded snapshot.':' · Run export_performance.py --export and reload.');
    if(!current) $('content').hidden=true;
  } finally {button.disabled=false;}
}
$('drawSelect').addEventListener('change',()=>{if(current)renderForm(current);});
$('versionSelect').addEventListener('change',()=>{if(current)renderAlgorithms(current);});
$('refresh').addEventListener('click',refresh);
refresh();
