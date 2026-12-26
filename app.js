/* MCAT Mastery Tracker — app logic.
   Data model: every resource (UWorld, AAMC, other question banks, Anki) writes against the same topic id,
   and one engine (stats) turns those records into self-assessed, evidence-based and overall mastery. */
(()=>{
'use strict';
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pct=x=>x==null||isNaN(x)?'—':Math.round(x*100)+'%';
const iso=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
const today=()=>iso(new Date());
const DAY=864e5;
const pd=s=>{const [y,m,d]=s.split('-').map(Number);return new Date(y,m-1,d)};
const dayDiff=(a,b)=>Math.round((pd(b)-pd(a))/DAY);
const addDays=(s,n)=>{const d=pd(s);d.setDate(d.getDate()+n);return iso(d)};
const weekStart=s=>{const d=pd(s);const k=(d.getDay()+6)%7;d.setDate(d.getDate()-k);return iso(d)};
const fmt=d=>pd(d).toLocaleDateString('en-US',{month:'short',day:'numeric'});
const fmtW=d=>pd(d).toLocaleDateString('en-US',{weekday:'short'});
const isDate=s=>/^\d{4}-\d\d-\d\d$/.test(s||'');
const uid=()=>Math.random().toString(36).slice(2,10);
const num=v=>v===''||v==null||isNaN(+v)?null:+v;
const LV=['Not started','Significant gap','Weak','Developing','Proficient','Mastered'];
const SL=['Not started','Introduced','Learning','Developing','Proficient','Mastered'];
const TAGS={gap:'Content gap',misread:'Misread question',calc:'Calculation',data:'Figure / data',time:'Timing',second:'Second-guessed'};
const APP_V='3.4.0';
const SRC={uw:'UWorld',aamc:'AAMC',other:'Other bank',toll:'Scroll Toll'};
const W=src=>src==='aamc'?2:1;
const TYPES={content:'Content review',uw:'UWorld block',anki:'Anki',cars:'CARS',aamc:'AAMC practice',fl:'Full-length exam',review:'Review',other:'Other'};
const SECKEYS=[['cp','Chem/Phys'],['cars','CARS'],['bb','Bio/Biochem'],['ps','Psych/Soc']];
const AAMC_NAMES=['Official Guide questions','Section Bank: Chem/Phys','Section Bank: Bio/Biochem','Section Bank: Psych/Soc','Question Pack: Biology 1','Question Pack: Biology 2','Question Pack: Chemistry','Question Pack: Physics','Question Pack: CARS 1','Question Pack: CARS 2','CARS Diagnostic Tool','Sample Test (unscored)'];

/* ---------- outline ---------- */
const slug=s=>s.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
const TOPICS=[];
const SECS=window.OUTLINE.map(s=>({id:s.id,name:s.name,short:s.short,subjects:s.subjects.map(([nm,txt])=>{
  const sid=s.id+'.'+slug(nm);
  const topics=txt.trim().split('\n').map(line=>{const i=line.indexOf(':');const n=line.slice(0,i).trim();
    const t={id:sid+'.'+slug(n),name:n,subs:line.slice(i+1).split(',').map(x=>x.trim()).filter(Boolean),sec:s.id,secShort:s.short,subj:nm,sid};TOPICS.push(t);return t});
  return {id:sid,name:nm,topics};})}));
const T=Object.fromEntries(TOPICS.map(t=>[t.id,t]));
const SUBJ={};SECS.forEach(s=>s.subjects.forEach(b=>SUBJ[b.id]=b));

/* ---------- topic matching (imports) ---------- */
const STOP=new Set('and the of vs in to a an with for on by its from at as or into mcat uworld aamc review question questions general basic intro introduction'.split(' '));
const stem=w=>w.replace(/ies$/,'y').replace(/(ss)$/,'ss').replace(/([^s])s$/,'$1').replace(/ing$/,'');
const tok=s=>String(s||'').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/[^a-z0-9]+/g,' ').split(' ').filter(w=>w.length>2&&!STOP.has(w)).map(stem);
const MIDX=TOPICS.map(t=>{const m={};const add=(s,w)=>tok(s).forEach(k=>{m[k]=Math.max(m[k]||0,w)});add(t.subj,1);t.subs.forEach(x=>add(x,2));add(t.name,3);return {id:t.id,m}});
const normKey=s=>tok(s).join(' ');
function matchTopic(text){
  const key=normKey(text);if(!key)return null;
  if(S.aliases[key])return T[S.aliases[key]]?S.aliases[key]:null;
  const words=[...new Set(key.split(' '))];let best=null,bs=0,second=0;
  MIDX.forEach(x=>{let sc=0;words.forEach(w=>{if(x.m[w])sc+=x.m[w]});if(sc>bs){second=bs;bs=sc;best=x.id}else if(sc>second)second=sc});
  return bs>=3&&bs>second?best:null;
}

/* ---------- storage: IndexedDB + localStorage mirror ---------- */
const LSKEY='mcat-mastery-v2', V1KEY='mcat-mastery-v1';
const IDB={db:null,
  open(){return new Promise(res=>{try{const r=indexedDB.open('mcat-tracker',1);r.onupgradeneeded=()=>r.result.createObjectStore('kv');r.onsuccess=()=>{this.db=r.result;res(true)};r.onerror=()=>res(false);setTimeout(()=>res(false),1500)}catch(e){res(false)}})},
  get(k){return new Promise(res=>{try{const q=this.db.transaction('kv').objectStore('kv').get(k);q.onsuccess=()=>res(q.result||null);q.onerror=()=>res(null)}catch(e){res(null)}})},
  put(k,v){return new Promise(res=>{try{const tx=this.db.transaction('kv','readwrite');tx.objectStore('kv').put(v,k);tx.oncomplete=()=>res(true);tx.onerror=()=>res(false)}catch(e){res(false)}})}};
const blank=()=>({v:2,onboarded:false,savedAt:0,
  settings:{target:'',testDate:'',currentEst:'',stage:'',hoursDay:'',daysWeek:'',uwBank:2356,goalQ:'',goalNew:'',goalJW:'',goalMin:'',gcalUrl:'',gcalKey:'',latest:{label:'Official MCAT, June 2026',total:492,cp:122,cars:123,bb:124,ps:123}},
  self:{},selfSample:{},selfHist:[],records:[],anki:{},ankiDeck:{},ankiDaily:[],exams:[],
  aamc:AAMC_NAMES.map(n=>({id:uid(),name:n,done:'',total:'',correct:''})),
  sessions:[],sync:{dev:uid(),since:0,sig:{}},gcache:{},gdone:{},notes:{},aliases:{},seenQ:{},lastImport:null,sample:false,view:{sort:'strength',dir:'weak'}});
let S=blank(), saveOK={ls:true,idb:false}, persisted=false, dirty=true, saveT=null;
const isFL=r=>!!(r.fl||String(r.id||'').startsWith('pk1-uwfl'));
const qbankDone=()=>S.records.reduce((a,r)=>a+(r.src==='uw'&&!r.s&&!isFL(r)?r.n:0),0);
function normalize(o){const b=blank();for(const k in b)if(o[k]==null)o[k]=b[k];o.settings=Object.assign(b.settings,o.settings||{});o.settings.latest=Object.assign({},o.settings.latest||{});o.view=Object.assign(b.view,o.view||{});
  o.records=(o.records||[]).filter(r=>r&&T[r.t]&&(+r.n>0||r.src==='toll'&&+r.rp>0)&&+r.c>=0&&+r.c<=+r.n&&isDate(r.d)).map(r=>({...r,id:r.id||uid(),n:+r.n,c:+r.c,src:SRC[r.src]?r.src:'uw'}));
  o.exams=(o.exams||[]).filter(x=>x&&isDate(x.d));o.sessions=(o.sessions||[]).filter(x=>x&&isDate(x.d));o.ankiDaily=(o.ankiDaily||[]).filter(x=>x&&isDate(x.d));
  for(const k in o.anki)if(!T[k])delete o.anki[k];o.v=2;return o}
async function load(){
  const ok=await IDB.open();saveOK.idb=ok;
  let a=ok?await IDB.get('state'):null,b=null;
  try{b=JSON.parse(localStorage.getItem(LSKEY)||'null')}catch(e){saveOK.ls=false}
  let o=a&&b?((a.savedAt||0)>=(b.savedAt||0)?a:b):(a||b);
  if(!o){try{const v1=JSON.parse(localStorage.getItem(V1KEY)||'null');if(v1&&v1.v===1){o=Object.assign(blank(),{self:v1.self||{},selfSample:v1.selfSample||{},selfHist:v1.selfHist||[],records:v1.records||[],anki:v1.anki||{},sample:!!v1.sample,onboarded:true});o.settings=Object.assign(blank().settings,v1.settings||{})}}catch(e){}}
  S=o?normalize(o):blank();
  try{if(navigator.storage&&navigator.storage.persist)persisted=await navigator.storage.persist()}catch(e){}
}
function save(){dirty=true;S.savedAt=Date.now();clearTimeout(saveT);saveT=setTimeout(flush,250);if(typeof syncSoon==='function')syncSoon()}
/* several open tabs: whoever saves tells the others, and they reload instead of writing an old copy back */
const TAB=Math.random().toString(36).slice(2);let BC=null;try{BC=new BroadcastChannel('mcat-state')}catch(e){}
const storedAt=()=>{try{const t=localStorage.getItem(LSKEY);if(!t)return 0;const m=t.match(/"savedAt":(\d+)/);return m?+m[1]:0}catch(e){return 0}};
async function reloadState(){let a=IDB.db?await IDB.get('state'):null,b=null;try{b=JSON.parse(localStorage.getItem(LSKEY)||'null')}catch(e){}
  const o=a&&b?((a.savedAt||0)>=(b.savedAt||0)?a:b):(a||b);if(o&&(o.savedAt||0)>(S.savedAt||0)){clearTimeout(saveT);saveT=null;S=normalize(o);dirty=false;if(typeof render==='function')render();if(sheet&&typeof renderSheet==='function'&&!/^(ankiConnect|add|uwpdf|pack)$/.test(sheet.mode))renderSheet()}}
if(BC)BC.onmessage=e=>{if(e.data&&e.data.tab!==TAB&&(e.data.at||0)>(S.savedAt||0))reloadState()};
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&storedAt()>(S.savedAt||0))reloadState()});
async function flush(){if(storedAt()>(S.savedAt||0)){return reloadState()}const txt=JSON.stringify(S);try{localStorage.setItem(LSKEY,txt);saveOK.ls=true}catch(e){saveOK.ls=false}
  if(IDB.db)saveOK.idb=await IDB.put('state',JSON.parse(txt));
  try{BC&&BC.postMessage({tab:TAB,at:S.savedAt})}catch(e){}
  const el=$('#savestate');if(el)el.textContent=saveOK.ls||saveOK.idb?'· saved':'· not saved';}
window.addEventListener('pagehide',()=>{if(saveT){clearTimeout(saveT);try{localStorage.setItem(LSKEY,JSON.stringify(S))}catch(e){}}});

/* ---------- sample data (clearly flagged s:1, removable) ---------- */
function rng(a){return()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
function loadSample(){
  const r=rng(528),td=today(),ago=k=>addDays(td,-k);
  const tags=w=>{const o={};const keys=Object.keys(TAGS);for(let i=0;i<w;i++){const k=r()<.45?'gap':keys[Math.floor(r()*keys.length)];o[k]=(o[k]||0)+1}return o};
  S.selfSample={};
  TOPICS.forEach(t=>{
    const base=.33+r()*.6,cars=t.sec==='cars';
    if(r()<.72)S.selfSample[t.id]=Math.max(1,Math.min(5,Math.round(base*5+(r()-.4)*2.2)));
    if(!cars&&r()<.55){const k=1+Math.floor(r()*4),dir=r()<.35?-1:1;
      for(let i=0;i<k;i++){const n=4+Math.floor(r()*10);const p=Math.min(.97,Math.max(.15,base+dir*.06*i+(r()-.5)*.14));const c=Math.round(n*p);
        S.records.push({id:uid(),t:t.id,src:'uw',d:ago(Math.max(0,Math.floor(70-i*(60/k)-r()*8))),n,c,tags:tags(n-c),flag:r()<.3?1:0,s:1})}}
    if(r()<(cars?.55:.15)){const n=3+Math.floor(r()*6);const c=Math.round(n*Math.min(.95,Math.max(.2,base+(r()-.5)*.2)));S.records.push({id:uid(),t:t.id,src:cars?'other':'aamc',d:ago(Math.floor(r()*40)),n,c,tags:tags(n-c),s:1})}
    if(!cars&&r()<.6){const cards=5+Math.floor(r()*55);S.anki[t.id]={cards,mature:Math.floor(cards*r()*.7),reviews:cards*(2+Math.floor(r()*5)),ret:+Math.min(.97,Math.max(.62,base+.15+(r()-.5)*.1)).toFixed(2),s:1}}
  });
  [[62,'aamc','AAMC Sample FL A',[124,124,125,124]],[34,'aamc','AAMC Sample FL B',[125,126,126,125]],[48,'tp','Third-party Sample FL',[123,125,124,126]],[9,'aamc','AAMC Sample FL C',[126,125,127,127]]]
    .forEach(([k,src,name,sc])=>S.exams.push({id:uid(),d:ago(k),src,name,cp:sc[0],cars:sc[1],bb:sc[2],ps:sc[3],total:sc.reduce((a,b)=>a+b,0),notes:'',s:1}));
  for(let k=13;k>=0;k--){const rev=60+Math.floor(r()*140),ag=Math.floor(rev*(.08+r()*.12));S.ankiDaily.push({d:ago(k),reviews:rev,newCards:Math.floor(r()*75),again:ag,hard:Math.floor(rev*.1),good:rev-ag-Math.floor(rev*.1)-Math.floor(rev*.05),easy:Math.floor(rev*.05),s:1})}
  S.ankiDeck={total:7001,newC:5900,young:620,mature:430,suspended:51,d:td,s:1};
  [['anki','Anki reviews',60,1],['uw','UWorld block: Enzymes','bb.biochemistry.enzymes',0],['cars','CARS passages',30,0]].forEach(([type,title,x,done])=>S.sessions.push({id:uid(),d:td,type,title,topic:typeof x==='string'?x:'',min:typeof x==='number'?x:45,done:!!done,actual:done?60:'',notes:'',s:1}));
  S.sample=true;
}
function clearSample(){S.records=S.records.filter(x=>!x.s);for(const k in S.anki)if(S.anki[k].s)delete S.anki[k];S.selfSample={};S.exams=S.exams.filter(x=>!x.s);S.ankiDaily=S.ankiDaily.filter(x=>!x.s);S.sessions=S.sessions.filter(x=>!x.s);if(S.ankiDeck.s)S.ankiDeck={};S.sample=false}

/* ---------- mastery engine ---------- */
let IDX={},CACHE={};
function reindex(){if(!dirty)return;IDX={};CACHE={};S.records.forEach(r=>{if(r.n>0)(IDX[r.t]||(IDX[r.t]=[])).push(r)});dirty=false}
const selfOf=id=>S.self[id]!=null?S.self[id]:(S.sample&&S.selfSample[id]!=null?S.selfSample[id]:0);
function stats(id){
  reindex();if(CACHE[id])return CACHE[id];
  const recs=(IDX[id]||[]).slice().sort((a,b)=>a.d<b.d?-1:a.d>b.d?1:0);
  const n={uw:0,aamc:0,other:0,toll:0},c={uw:0,aamc:0,other:0,toll:0};const tags={};let flags=0,missSessions=0;
  recs.forEach(x=>{n[x.src]+=x.n;c[x.src]+=x.c;flags+=+x.flag||0;if(x.n>x.c)missSessions++;for(const k in x.tags||{})tags[k]=(tags[k]||0)+x.tags[k]});
  const effN=n.uw+n.other+n.toll+2*n.aamc, acc=effN?(c.uw+c.other+c.toll+2*c.aamc)/effN:null;
  const anki=S.anki[id]||null, ret=anki&&anki.reviews>=20&&anki.ret!=null?anki.ret:null;
  const last=recs.length?recs[recs.length-1].d:null, daysSince=last?dayDiff(last,today()):null;
  let trend=null;
  if(recs.length>=3){const h=Math.floor(recs.length/2);const a=arr=>{let nn=0,cc=0;arr.forEach(x=>{nn+=x.n*W(x.src);cc+=x.c*W(x.src)});return cc/nn};trend=a(recs.slice(h))-a(recs.slice(0,h))}
  const self=selfOf(id), sufficient=effN>=10;
  let score=null,ev=null,capped=false,stale=false;
  if(sufficient){score=ret!=null?.7*acc+.3*ret:acc;ev=score<.5?1:score<.65?2:score<.75?3:score<.85?4:5;
    if(ev===5&&(effN<25||(ret!=null&&ret<.85))){ev=4;capped=true}
    if(daysSince>45&&ev>1){ev--;stale=true}}
  let lvl;
  if(ev==null)lvl=self?Math.min(self,3):0;
  else{lvl=self?Math.round(.75*ev+.25*self):ev;if(ev<5)lvl=Math.min(lvl,4);lvl=Math.max(1,lvl)}
  return CACHE[id]={id,t:T[id],recs,uwN:n.uw,uwC:c.uw,aaN:n.aamc,aaC:c.aamc,otN:n.other,otC:c.other,tlN:n.toll,tlC:c.toll,qN:n.uw+n.aamc+n.other+n.toll,effN,acc,anki,ret,last,daysSince,trend,self,sufficient,score,ev,capped,stale,lvl,flags,missSessions,
    verified:ev!=null,over:ev!=null&&self>=4&&ev<=2,wrong:(n.uw-c.uw)+(n.aamc-c.aamc)+(n.other-c.other)+(n.toll-c.toll),tags};
}
function priority(s){
  if(!s.verified)return null;
  let p=(5-s.ev)*2;const why=[];
  if(s.ev<=3)why.push(`${pct(s.acc)} weighted accuracy over ${s.qN} questions`);
  if(s.over){p+=3;why.push(`you rate it ${s.self}/5 but performance is low`)}
  if(s.trend!=null&&s.trend<-.08){p+=2;why.push(`accuracy down ${Math.round(-s.trend*100)} points in recent sessions`)}
  if(s.ret!=null&&s.ret<.8){p+=1.5;why.push(`Anki retention ${pct(s.ret)}`)}
  if(s.daysSince>21){p+=1.5;why.push(`not practiced in ${s.daysSince} days`)}
  if(s.wrong>=8){p+=1;why.push(`${s.wrong} missed questions logged`)}
  if(!why.length)why.push(`${pct(s.acc)} accuracy, consistently strong`);
  return {p,band:p>=8?'High':p>=5?'Medium':'Low',why};
}
function nextAction(s){
  if(!s.verified){
    if(!s.effN&&!s.anki)return s.self?'Your rating is unverified. Do a 10-question UWorld block on this topic so the app has evidence to grade it.':'Not started. Cover the content, then do a short UWorld block to start collecting evidence.';
    if(!s.effN)return 'Anki cards are tracked, but no questions yet. Do a 10-question block to test whether recall turns into correct answers.';
    return `Only ${s.effN} weighted question${s.effN===1?'':'s'} logged. About ${10-s.effN} more (AAMC questions count double) before this topic can be graded.`;}
  const top=Object.entries(s.tags).sort((a,b)=>b[1]-a[1])[0];
  if(s.ev<=2)return `Re-learn the core content${top?` (most misses: ${TAGS[top[0]].toLowerCase()})`:''}, then a 10–15 question UWorld block and review every incorrect.`;
  if(s.over)return 'Your confidence is ahead of your results. Do a timed block before rating this topic higher.';
  if(s.ret!=null&&s.ret<.8)return 'Accuracy is fine but recall is slipping. Clear due Anki cards for this topic and unsuspend related cards.';
  if(s.trend!=null&&s.trend<-.08)return 'Recent sessions are worse than earlier ones. Review your last incorrects before the next block.';
  if(s.daysSince>21)return 'Maintenance: a short mixed block to confirm you still have it.';
  if(s.ev===3)return 'Developing. Another block aiming for 75%+ moves this to proficient.';
  if(s.ev===4)return s.capped&&s.effN<25?`Scoring at mastery level; ${25-s.effN} more weighted questions would confirm it.`:s.capped?'Accuracy is at mastery level but Anki retention is under 85%. Tighten recall to confirm mastery.':'Proficient. Push accuracy above 85% to reach mastery.';
  return 'Mastered. Keep it in spaced review only.';
}
function math(s){
  if(!s.effN)return 'No questions logged yet, so there is no evidence score. The color shown comes from your self-rating alone (striped, capped at Developing).';
  let m=`Weighted accuracy = (${s.uwC+s.otC+s.tlC} + 2×${s.aaC}) ÷ (${s.uwN+s.otN+s.tlN} + 2×${s.aaN}) = ${pct(s.acc)}.`;
  if(s.ret!=null)m+=` Evidence score = 0.7 × ${pct(s.acc)} + 0.3 × ${pct(s.ret)} Anki retention = ${pct(s.score)}.`;
  else if(s.anki)m+=' Anki retention isn\'t used until 20+ reviews are recorded.';
  if(!s.sufficient)return m+` That is ${s.effN} weighted questions; 10 are needed before grading.`;
  m+=` Evidence level: ${LV[s.ev]}`;
  if(s.capped)m+=' (mastery needs 25+ weighted questions and Anki retention ≥85% if tracked)';
  if(s.stale)m+=' (lowered one level: not practiced in 45+ days)';
  return m+`. Overall = 0.75 × evidence ${s.ev}${s.self?` + 0.25 × your rating ${s.self}`:''}, rounded → ${LV[s.lvl]}.`;
}
function all(){const M={};TOPICS.forEach(t=>M[t.id]=stats(t.id));return M}
function agg(M){
  const L=Object.values(M),sec={};
  SECS.forEach(s=>{const ts=L.filter(x=>x.t.sec===s.id);const avg=f=>ts.reduce((a,x)=>a+f(x),0)/ts.length/5;
    let n=0,c=0;ts.forEach(x=>{n+=x.effN;c+=x.acc!=null?x.acc*x.effN:0});
    sec[s.id]={demo:avg(x=>x.ev||0),self:avg(x=>x.self),overall:avg(x=>x.lvl),acc:n?c/n:null,qN:ts.reduce((a,x)=>a+x.qN,0)}});
  const mean=k=>SECS.reduce((a,s)=>a+sec[s.id][k],0)/SECS.length;
  const counts=[0,0,0,0,0,0];L.forEach(x=>counts[x.lvl]++);
  let uwN=0,uwC=0,aaN=0,aaC=0,otN=0,otC=0,cards=0,rc=0,rw=0,covered=0,flags=0;
  L.forEach(x=>{uwN+=x.uwN;uwC+=x.uwC;aaN+=x.aaN;aaC+=x.aaC;otN+=x.otN;otC+=x.otC;flags+=x.flags;if(x.anki&&x.anki.cards){cards+=x.anki.cards;covered++;if(x.anki.ret!=null){rc+=x.anki.cards;rw+=x.anki.ret*x.anki.cards}}});
  return {sec,demo:mean('demo'),self:mean('self'),overall:mean('overall'),counts,uwN,uwC,aaN,aaC,otN,otC,flags,cards,ret:rc?rw/rc:null,covered,
    nonCars:L.filter(x=>x.t.sec!=='cars').length,mastered:counts[5],noData:L.filter(x=>!x.verified).length,
    pri:L.map(x=>({x,p:priority(x)})).filter(o=>o.p).sort((a,b)=>b.p.p-a.p.p),
    weak:L.filter(x=>x.verified&&x.ev<=2).sort((a,b)=>a.score-b.score),
    review:L.filter(x=>x.verified&&x.ev>=3&&((x.daysSince!=null&&x.daysSince>21)||(x.ret!=null&&x.ret<.8)))};
}
const aamcFLs=()=>S.exams.filter(x=>x.src==='aamc'&&num(x.total)).sort((a,b)=>a.d<b.d?-1:1);
function readiness(){
  const fl=aamcFLs(),tg=num(S.settings.target);if(!fl.length)return {n:0,tg};
  const last3=fl.slice(-3),avg=last3.reduce((a,x)=>a+ +x.total,0)/last3.length;
  const lo=Math.min(...last3.map(x=>+x.total)),hi=Math.max(...last3.map(x=>+x.total));
  let slope=null;if(fl.length>=3){const xs=fl.map(x=>pd(x.d)/DAY),ys=fl.map(x=>+x.total),mx=xs.reduce((a,b)=>a+b)/xs.length,my=ys.reduce((a,b)=>a+b)/ys.length;
    const den=xs.reduce((a,x)=>a+(x-mx)**2,0);slope=den?xs.reduce((a,x,i)=>a+(x-mx)*(ys[i]-my),0)/den:0}
  let proj=null;if(slope!=null&&isDate(S.settings.testDate)){const xs=fl.map(x=>pd(x.d)/DAY),ys=fl.map(x=>+x.total),mx=xs.reduce((a,b)=>a+b)/xs.length,my=ys.reduce((a,b)=>a+b)/ys.length;proj=Math.round(Math.min(528,Math.max(472,my+slope*(pd(S.settings.testDate)/DAY-mx))))}
  return {n:fl.length,latest:fl[fl.length-1],avg,lo,hi,slope,proj,tg,gap:tg?tg-avg:null,status:!tg?null:avg>=tg?'At or above target':tg-avg<=3?'Within 3 points of target':`${Math.round(tg-avg)} points below target`};
}
function plan(){
  const st=S.settings;if(!isDate(st.testDate))return null;const td=today(),days=dayDiff(td,st.testDate);if(days<=0)return {days};
  const uwDone=qbankDone();
  const contentBy=addDays(td,Math.round(days*.45)),uwBy=addDays(td,Math.round(days*.8));
  const flWeeks=Math.max(1,Math.min(8,Math.floor(days/7*.4)));const fls=[];
  for(let i=flWeeks;i>=1;i--){const d=addDays(st.testDate,-7*i);if(d>td)fls.push(d)}
  const uwLeft=Math.max(0,(num(st.uwBank)||0)-uwDone),uwWeeks=Math.max(1,dayDiff(td,uwBy)/7);
  return {days,contentBy,uwBy,fls,uwLeft,uwPerWeek:Math.ceil(uwLeft/uwWeeks),hoursWeek:(num(st.hoursDay)||0)*(num(st.daysWeek)||0)};
}

/* ---------- shared UI ---------- */
const tile=s=>`<span class="tile b${s.lvl}${!s.verified&&s.lvl?' uv':''}" title="${esc(s.t.name)}: ${LV[s.lvl]}"></span>`;
const dot=(s,cls='dot')=>`<span class="${cls} b${s.lvl}${!s.verified&&s.lvl?' uv':''}"></span>`;
const distBar=(c,cls='')=>{const n=c.reduce((a,b)=>a+b,0)||1;return `<div class="dist ${cls}">${c.map((v,i)=>v?`<span class="b${i}" style="width:${v/n*100}%"></span>`:'').join('')}</div>`};
const legend=c=>`<div class="lg">${LV.map((l,i)=>`<span><i class="sw b${i}"></i>${l}${c?` <b>${c[i]}</b>`:''}</span>`).join('')}<span><i class="sw b3 uv"></i>Striped = self-rated only</span></div>`;
const chev='<svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="m9 6 6 6-6 6"/></svg>';
const topicChip=s=>`<button class="chip" data-topic="${s.id}">${dot(s,'sw')}${esc(s.t.name)}</button>`;
const chips=(arr,empty,max=10)=>arr.length?`<div class="chips">${arr.slice(0,max).map(topicChip).join('')}${arr.length>max?`<span class="note" style="align-self:center">+${arr.length-max} more</span>`:''}</div>`:`<p class="empty">${empty}</p>`;
const hbar=(label,v,meta,cls='',attr='')=>`<div class="hrow" ${attr}><span class="hl">${label}</span><div class="bar ${cls}"><i style="width:${Math.max(0,Math.min(100,(v||0)*100))}%"></i></div><em>${meta}</em></div>`;
function animate(root){requestAnimationFrame(()=>requestAnimationFrame(()=>root.querySelectorAll('[data-w]').forEach(el=>{el.style.width=el.dataset.w+'%'})))}
const CH=new Map();
function chart(id,cfg){
  const svg=document.getElementById(id);if(!svg)return;
  const draw=()=>{const Wd=svg.clientWidth,H=svg.clientHeight;if(!Wd)return;const L=38,R=14,Tp=12,B=24;
    const pts=cfg.series.flatMap(s=>s.pts);if(!pts.length){svg.innerHTML='';return}
    let x0=Math.min(...pts.map(p=>p[0])),x1=Math.max(...pts.map(p=>p[0]));if(x0===x1){x0-=3*DAY;x1+=3*DAY}
    const [y0,y1]=cfg.y;const x=v=>L+(Wd-L-R)*(v-x0)/(x1-x0),y=v=>Tp+(H-Tp-B)*(1-(v-y0)/(y1-y0));
    let g='';cfg.ticks.forEach(v=>{g+=`<line x1="${L}" x2="${Wd-R}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)"/><text x="${L-6}" y="${y(v)+4}" text-anchor="end" font-size="11" fill="var(--mute)">${cfg.tf?cfg.tf(v):v}</text>`});
    (cfg.refs||[]).forEach(r=>{g+=`<line x1="${L}" x2="${Wd-R}" y1="${y(r.y)}" y2="${y(r.y)}" stroke="${r.c}" stroke-dasharray="5 4"/>${Wd>420?`<text x="${Wd-R}" y="${y(r.y)-5}" text-anchor="end" font-size="11" fill="${r.c}">${esc(r.l)}</text>`:''}`});
    cfg.series.forEach(s=>{if(s.pts.length>1)g+=`<polyline fill="none" stroke="${s.c}" stroke-width="${s.w||2.5}" ${s.dash?'stroke-dasharray="6 5"':''} stroke-linejoin="round" points="${s.pts.map(p=>x(p[0])+','+y(p[1])).join(' ')}"/>`;
      s.pts.forEach(p=>{const cx=x(p[0]),cy=y(p[1]);g+=s.m==='sq'?`<rect x="${cx-5}" y="${cy-5}" width="10" height="10" fill="var(--bg)" stroke="${s.c}" stroke-width="2.5"/>`:s.m==='ho'?`<circle cx="${cx}" cy="${cy}" r="4.5" fill="var(--bg)" stroke="${s.c}" stroke-width="2"/>`:s.m==='faint'?`<circle cx="${cx}" cy="${cy}" r="3" fill="${s.c}" opacity=".4"/>`:`<circle cx="${cx}" cy="${cy}" r="4.5" fill="${s.c}"/>`})});
    const xl=v=>fmt(iso(new Date(v)));g+=`<text x="${L}" y="${H-6}" font-size="11" fill="var(--mute)">${xl(x0)}</text><text x="${Wd-R}" y="${H-6}" font-size="11" text-anchor="end" fill="var(--mute)">${xl(x1)}</text>`;
    svg.innerHTML=g};
  if(CH.has(id))CH.get(id).disconnect();const o=new ResizeObserver(draw);o.observe(svg);CH.set(id,o);draw();
}
const ms=d=>pd(d).getTime();
function weekly(recs,filter){const m={};recs.filter(r=>r.n>0&&filter(r)).forEach(r=>{const k=weekStart(r.d);(m[k]||(m[k]={n:0,c:0}));m[k].n+=r.n;m[k].c+=r.c});return Object.keys(m).sort().map(k=>[ms(k),m[k].c/m[k].n])}
const topicOptions=sel=>SECS.map(s=>`<optgroup label="${s.short}">${s.subjects.map(b=>b.topics.map(t=>`<option value="${t.id}"${t.id===sel?' selected':''}>${esc(b.name)} › ${esc(t.name)}</option>`).join('')).join('')}</optgroup>`).join('');
let tt=null;function toast(m){const e=$('#toast');e.textContent=m;e.classList.add('on');clearTimeout(tt);tt=setTimeout(()=>e.classList.remove('on'),2400)}
function download(name,text,type){try{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([text],{type}));a.download=name;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},800);return true}catch(e){return false}}
const head=(title='')=>`<div class="shh"><span class="lbl">${title}</span><button class="iconbtn" data-close aria-label="Close"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>`;
const field=(id,l,v,type='number',ex='')=>`<div class="field"><label for="${id}">${l}</label><input id="${id}" type="${type}" value="${esc(v??'')}" ${ex}></div>`;
const val=id=>{const e=document.getElementById(id);return e?e.value.trim():''};

/* ---------- dashboard ---------- */
function renderDash(){
  const M=all(),A=agg(M),st=S.settings,lt=st.latest||{};
  const d=Math.round(A.demo*1000)/10,sf=Math.round(A.self*1000)/10,tx=d<12?0:d>88?100:50;
  let cd='<div class="big">—</div><div class="lbl">No test date set</div><button class="linkbtn" data-open-settings>Set test date</button>';
  if(isDate(st.testDate)){const days=dayDiff(today(),st.testDate);cd=days>=0?`<div class="big">${days}</div><div class="lbl">days to test day · ${fmt(st.testDate)}${days>=7?` · ${Math.floor(days/7)} wk`:''}</div>`:`<div class="big">Done</div><div class="lbl">Test date ${fmt(st.testDate)} has passed</div>`}
  const R=readiness(),latestTotal=R.n?R.latest.total:lt.total,latestLbl=R.n?esc(R.latest.name||'AAMC FL')+', '+fmt(R.latest.d):esc(lt.label);
  const gap=st.target&&latestTotal?st.target-latestTotal:null,top=A.pri.slice(0,3);
  const tod=S.sessions.filter(x=>x.d===today()),doneMin=tod.filter(x=>x.done).reduce((a,x)=>a+(+x.actual||+x.min||0),0),goal=(num(st.hoursDay)||0)*60;
  const nextFL=S.sessions.filter(x=>x.type==='fl'&&!x.done&&x.d>=today()).sort((a,b)=>a.d<b.d?-1:1)[0];
  $('#v-dashboard').innerHTML=`
  ${syncOn()&&SY.ok===false?`<div class="banner"><span><b>Not synced.</b> ${esc(SY.err)}</span><button class="linkbtn" data-a="syncNow">Retry</button></div>`:''}
  ${gameHTML()}
  <h2 class="part">Your numbers</h2>
  <p class="sub">${pct(A.demo)} of the outline shown with evidence · self-rated ${pct(A.self)} · ${A.mastered} of ${TOPICS.length} topics mastered · ${A.noData} still need data</p>
  <section class="card" aria-label="Finish line">
    <div class="track" role="img" aria-label="Demonstrated mastery ${pct(A.demo)}, self-rated ${pct(A.self)}">
      <div class="fill" data-w="${d}"></div><div class="flag"></div>
      <span class="ghost" style="left:${sf}%"></span><span class="me" style="left:${d}%"></span>
      <span class="meLbl" style="left:${d}%;transform:translateX(-${tx}%)">You · ${pct(A.demo)}</span></div>
    <div class="ends"><span>Start</span><span>Finish · 100% demonstrated mastery</span></div>
    <div class="keyline"><span><i class="kme"></i>Demonstrated (evidence only)</span><span><i class="kgh"></i>Self-rated ${pct(A.self)}</span></div>
    ${distBar(A.counts)}${legend(A.counts)}
  </section>
  <div class="row2">
    <section class="card">${cd}${nextFL?`<div class="lbl">Next full-length: ${fmt(nextFL.d)}</div>`:''}</section>
    <section class="card"><div class="big">${esc(st.target)||'—'}<span style="font-size:.5em;color:var(--mute)"> / ${esc(latestTotal)||'—'}</span></div>
      <div class="lbl">Target / latest (${latestLbl||'none'})</div>
      ${gap!=null?`<div class="lbl">${gap>0?`${gap} points to go`:'At or above target'}</div>`:'<button class="linkbtn" data-open-settings>Set target score</button>'}</section>
  </div>
  <section class="card"><div class="cardh"><h2>Today</h2><button class="linkbtn" data-nav="planner">Planner</button></div>
    ${goal?`<div class="srh"><span class="lbl">${doneMin} of ${goal} min</span><span class="lbl">${pct(doneMin/goal)}</span></div><div class="bar"><i data-w="${Math.min(100,doneMin/goal*100)}"></i></div>`:''}
    ${tod.length?`<ul class="checks">${tod.map(sessionRow).join('')}</ul>`:'<p class="empty" style="margin-top:8px">Nothing planned today. <button class="linkbtn" data-a="suggest" data-d="'+today()+'">Suggest a plan from my data</button></p>'}
  </section>
  <section class="card"><h2>Progress by section</h2>
    ${SECS.map(s=>{const v=A.sec[s.id];return `<button class="secrow" data-go-sec="${s.id}"><div class="srh"><b>${s.short}</b><span>${pct(v.demo)} <em>· self ${pct(v.self)}</em></span></div><div class="bar"><i data-w="${v.demo*100}"></i><u style="left:${v.self*100}%"></u></div></button>`}).join('')}
    <p class="note" style="margin:8px 0 0">Bar = demonstrated · tick = self-rated.</p>
  </section>
  <section class="res row3">
    <button class="card" data-pt="uworld"><b>${A.uwN.toLocaleString()}</b><small>UWorld questions · ${pct(A.uwN?A.uwC/A.uwN:null)} correct${num(st.uwBank)?` · ${Math.max(0,st.uwBank-qbankDone()).toLocaleString()} QBank left`:''}</small></button>
    <button class="card" data-pt="aamc"><b>${A.aaN.toLocaleString()}</b><small>AAMC questions · ${pct(A.aaN?A.aaC/A.aaN:null)} correct · ${aamcFLs().length} FLs</small></button>
    <button class="card" data-pt="anki"><b>${pct(ankiRecentRet()??A.ret)}</b><small>Anki retention · ${A.cards.toLocaleString()} cards mapped to ${A.covered}/${A.nonCars} topics</small></button>
  </section>
  <section class="card"><h2>Today's priorities</h2>
    ${top.length?`<ol class="pri">${top.map(({x,p})=>`<li><span class="pill p${p.band[0]}">${p.band}</span><button class="tlink" data-topic="${x.id}">${esc(x.t.name)}</button><p class="why">${p.why.join(' · ')}</p><p class="act">${nextAction(x)}</p></li>`).join('')}</ol>`
      :'<p class="empty">Not enough recorded performance to rank topics yet. Log or import UWorld or AAMC questions and priorities appear here.</p>'}
  </section>
  <section class="card"><h2>Weak topics <span class="lbl">(${A.weak.length})</span></h2>
    ${chips(A.weak,'No topics with enough evidence are graded weak.')}
    <h3>Needs review <span class="lbl">(${A.review.length})</span></h3>
    ${chips(A.review,'Nothing overdue: no solid topic is past 21 days or under 80% Anki retention.')}
    <h3>Insufficient data <span class="lbl">(${A.noData})</span></h3>
    <p class="empty">Not assumed weak or strong. <button class="linkbtn" data-go-filter="nodata">See them on the map</button></p>
  </section>`;
  animate($('#v-dashboard'));
}
const sessionRow=x=>`<li class="chk${x.done?' done':''}"><button class="box" data-a="toggleSession" data-id="${x.id}" aria-pressed="${!!x.done}" aria-label="${x.done?'Mark not done':'Mark done'}">${x.done?'✓':''}</button>
  <button class="chkb" data-a="editSession" data-id="${x.id}"><b>${esc(x.title||TYPES[x.type])}</b><small>${TYPES[x.type]||'Session'} · ${x.done&&x.actual?esc(x.actual)+' of ':''}${esc(x.min)} min${x.topic&&T[x.topic]?' · '+esc(T[x.topic].name):''}${x.notes?' · note':''}</small></button></li>`;
function ankiRecentRet(){const d=S.ankiDaily.filter(x=>dayDiff(x.d,today())<7&&+x.reviews>0);const rv=d.reduce((a,x)=>a+ +x.reviews,0),ag=d.reduce((a,x)=>a+(+x.again||0),0);return rv&&d.some(x=>x.again!==''&&x.again!=null)?1-ag/rv:null}

/* ---------- content: mastery map ---------- */
const openSec=new Set(),openSubj=new Set();let F={q:'',f:'all'};
const FILTERS=[['all','All'],['weak','Weak'],['nodata','Needs data'],['uv','Self-rated only'],['over','Overconfident'],['mastered','Mastered']];
function matches(s){const f=F.f,q=F.q.trim().toLowerCase();
  if(f==='weak'&&!(s.verified&&s.ev<=2))return false;if(f==='nodata'&&s.verified)return false;if(f==='uv'&&!(!s.verified&&s.self>0))return false;
  if(f==='over'&&!s.over)return false;if(f==='mastered'&&s.lvl!==5)return false;
  if(q&&!(s.t.name+' '+s.t.subj+' '+s.t.subs.join(' ')).toLowerCase().includes(q))return false;return true}
function topicRow(s,showSubj){
  const st=s.verified?`${LV[s.lvl]} · ${s.qN} Qs · ${pct(s.acc)}`:s.self?`Self-rated ${SL[s.self]} · unverified`:(s.effN?`${s.qN} Qs logged · insufficient data`:'Not started');
  return `<button class="trow" data-topic="${s.id}">${dot(s)}<span><b>${esc(s.t.name)}</b><small>${showSubj?esc(s.t.subj)+' · ':''}${st}</small></span>${chev}</button>`}
const GROUPS={l1:LV[1],l2:LV[2],l3:LV[3],l4:LV[4],l5:LV[5],uv:'Self-rated only (not yet verified)',none:'Not started or insufficient data'};
const grp=s=>s.verified?'l'+s.lvl:s.self>0?'uv':'none';
function strengthOrder(list){const weak=S.view.dir!=='strong';const order=weak?['l1','l2','l3','l4','l5','uv','none']:['l5','l4','l3','l2','l1','uv','none'];
  const k=s=>s.verified?s.score:s.self;return list.slice().sort((a,b)=>{const ga=order.indexOf(grp(a)),gb=order.indexOf(grp(b));if(ga!==gb)return ga-gb;const d=k(a)-k(b);return (weak?d:-d)||a.t.name.localeCompare(b.t.name)}).map(s=>({s,g:grp(s)}))}
function renderContent(){
  const M=all(),A=agg(M),filtering=F.q.trim()||F.f!=='all',byStr=S.view.sort==='strength';let hits=0;
  const secs=SECS.map(sec=>{
    const v=A.sec[sec.id],ss=sec.subjects.flatMap(b=>b.topics.map(t=>M[t.id])),open=filtering||openSec.has(sec.id);let body='';
    if(byStr){const ord=strengthOrder(ss.filter(x=>!filtering||matches(x)));hits+=filtering?ord.length:0;if(filtering&&!ord.length)return '';
      if(open){let lastG=null;body=ord.map(({s,g})=>{let h='';if(g!==lastG){h=`<div class="ghd"><span class="sw ${g[0]==='l'?'b'+g[1]:g==='uv'?'b3 uv':'b0'}"></span>${GROUPS[g]} <span class="lbl">${ord.filter(o=>o.g===g).length}</span></div>`;lastG=g}return h+topicRow(s,true)}).join('')}}
    else{body=sec.subjects.map(sb=>{const sl=sb.topics.map(t=>M[t.id]),shown=filtering?sl.filter(matches):sl;hits+=filtering?shown.length:0;if(filtering&&!shown.length)return '';
        const c=[0,0,0,0,0,0];sl.forEach(x=>c[x.lvl]++);const so=filtering||openSubj.has(sb.id),sp=sl.reduce((a,x)=>a+(x.ev||0),0)/sl.length/5;
        return `<div class="subj"><button class="subh" data-subj="${sb.id}" aria-expanded="${so}"><span class="subn">${esc(sb.name)}</span><span class="subm">${sl.length} · ${pct(sp)}</span>${distBar(c,'sm')}${chev}</button>${so?shown.map(x=>topicRow(x,false)).join(''):''}</div>`}).join('');
      if(filtering&&!body)return '';if(!open)body=''}
    const heat=byStr?`<span class="g">${strengthOrder(ss).map(o=>tile(o.s)).join('')}</span>`:sec.subjects.map(sb=>`<span class="g">${sb.topics.map(t=>tile(M[t.id])).join('')}</span>`).join('');
    return `<section class="card" id="sec-${sec.id}"><button class="sech" data-sec="${sec.id}" aria-expanded="${open}">
      <div class="sect"><b>${sec.name}</b><span>${pct(v.demo)}</span></div><div class="bar"><i data-w="${v.demo*100}"></i><u style="left:${v.self*100}%"></u></div>
      <div class="heat">${heat}</div><div class="lbl" style="margin-top:8px">${open?'Tap to collapse':`Tap to open ${ss.length} topics`}</div></button>${open?`<div class="secbody">${body}</div>`:''}</section>`}).join('');
  $('#v-content').innerHTML=`
  <h1>Mastery map</h1>
  <p class="sub">${TOPICS.length} topics in the AAMC outline · ${pct(A.demo)} demonstrated, ${pct(A.overall)} overall · <button class="linkbtn" data-open-calc>How it's calculated</button></p>
  ${legend()}
  <div class="tools"><input class="search" id="q" type="search" placeholder="Search topics, e.g. enzyme, Doppler, Piaget" value="${esc(F.q)}" aria-label="Search topics" autocomplete="off">
  <div class="filters"><div class="seg2" role="group" aria-label="Order"><button class="${byStr?'on':''}" data-a="sort" data-v="strength">By strength</button><button class="${!byStr?'on':''}" data-a="sort" data-v="subject">By subject</button></div>
  ${byStr?`<div class="seg2" role="group" aria-label="Direction"><button class="${S.view.dir!=='strong'?'on':''}" data-a="dir" data-v="weak">Weakest first</button><button class="${S.view.dir==='strong'?'on':''}" data-a="dir" data-v="strong">Strongest first</button></div>`:''}</div>
  <div class="filters">${FILTERS.map(([k,l])=>`<button class="chip${F.f===k?' on':''}" data-filter="${k}">${l}</button>`).join('')}</div></div>
  ${filtering?`<p class="note">${hits} matching topic${hits===1?'':'s'}</p>`:''}
  <div id="secs">${secs||'<p class="empty">No topics match.</p>'}</div>`;
  animate($('#v-content'));
}

/* ---------- practice ---------- */
let PT='uworld';
function renderPractice(){
  const tabs=[['uworld','UWorld'],['aamc','AAMC'],['anki','Anki'],['exams','Full-lengths']];
  const M=all(),A=agg(M);let body='';
  if(PT==='uworld')body=pUWorld(M,A);else if(PT==='aamc')body=pAAMC(M,A);else if(PT==='anki')body=pAnki(M,A);else body=pExams();
  $('#v-practice').innerHTML=`<h1>Practice</h1><div class="seg2 wide" role="tablist">${tabs.map(([k,l])=>`<button role="tab" aria-selected="${PT===k}" class="${PT===k?'on':''}" data-pt="${k}">${l}</button>`).join('')}</div>${body}`;
  animate($('#v-practice'));
  if(PT==='uworld'){const w=weekly(S.records,r=>r.src==='uw');if(w.length)chart('uwchart',{series:[{pts:w,c:'var(--acc)'}],y:[0,1],ticks:[0,.25,.5,.75,1],tf:v=>v*100,refs:[{y:.85,c:'var(--l5)',l:'85%'}]})}
  if(PT==='exams')examChart('exchart');
}
function subjAcc(M,src){return Object.values(SUBJ).map(b=>{let n=0,c=0;b.topics.forEach(t=>{const s=M[t.id];if(src==='uw'){n+=s.uwN;c+=s.uwC}else if(src==='aamc'){n+=s.aaN;c+=s.aaC}else{n+=s.effN;c+=s.acc!=null?s.acc*s.effN:0}});return {b,n,acc:n?c/n:null}}).filter(x=>x.n>0).sort((a,b)=>a.acc-b.acc)}
function repeated(src){const m={};S.records.filter(r=>!src||r.src===src).forEach(r=>(r.qids||[]).forEach(q=>{if(!q.ok){(m[q.q]||(m[q.q]={q:q.q,t:r.t,n:0})).n++}}));return Object.values(m).filter(x=>x.n>=2).sort((a,b)=>b.n-a.n)}
function recentList(src,max=15){const r=S.records.filter(x=>x.src===src).sort((a,b)=>a.d<b.d?1:-1).slice(0,max);
  return r.length?`<ul class="log">${r.map(x=>`<li><span><button class="tlink" data-topic="${x.t}">${esc(T[x.t].name)}</button><br><span class="note">${fmt(x.d)} · ${x.c}/${x.n} · ${pct(x.c/x.n)}${x.flag?` · ${x.flag} flagged`:''}${x.s?' · sample':''}${x.imp?' · imported':''}</span></span><button data-a="delRec" data-id="${x.id}" aria-label="Remove">Remove</button></li>`).join('')}</ul>`:'<p class="empty">No sessions logged yet.</p>'}
function pUWorld(M,A){
  const sa=subjAcc(M,'uw'),wt=Object.values(M).filter(s=>s.uwN>=5).sort((a,b)=>a.uwC/a.uwN-b.uwC/b.uwN).slice(0,8),rep=repeated('uw'),rt=Object.values(M).filter(s=>s.missSessions>=3).sort((a,b)=>b.missSessions-a.missSessions);
  return `<div class="statrow">
    <div><b>${qbankDone().toLocaleString()}</b><span>QBank done</span></div><div><b>${num(S.settings.uwBank)?Math.max(0,S.settings.uwBank-qbankDone()).toLocaleString():'—'}</b><span>QBank left of ${(+S.settings.uwBank).toLocaleString()}</span></div>
    <div><b>${pct(A.uwN?A.uwC/A.uwN:null)}</b><span>accuracy</span></div><div><b>${A.uwC.toLocaleString()} / ${(A.uwN-A.uwC).toLocaleString()}</b><span>correct / incorrect</span></div><div><b>${A.flags}</b><span>flagged</span></div></div>
  <div class="btns" style="margin:12px 0"><button class="btn" data-a="addOpen" data-v="uw">Paste test results</button><button class="btn ghost" data-a="pdfOpen">Import PDFs</button><button class="btn ghost" data-a="log" data-src="uw">Log a block</button><button class="btn ghost" data-a="import" data-kind="uw">Import CSV / Excel</button>${S.lastImport?'<button class="btn ghost" data-a="undoImport">Undo last import</button>':''}</div>
  <section class="card"><h2>Accuracy over time <span class="lbl">(weekly)</span></h2>${S.records.some(r=>r.src==='uw')?'<div class="fig sm"><svg id="uwchart" aria-label="Weekly UWorld accuracy"></svg></div>':'<p class="empty">Log or import UWorld blocks to see your trend.</p>'}</section>
  <section class="card"><h2>Weakest subjects</h2>${sa.length?sa.map(x=>hbar(esc(x.b.name),x.acc,`${pct(x.acc)} · ${x.n}`,x.acc<.6?'bad':'')).join(''):'<p class="empty">No UWorld data yet.</p>'}</section>
  <section class="card"><h2>Weakest topics <span class="lbl">(5+ questions)</span></h2>${wt.length?wt.map(s=>hbar(`<button class="tlink" data-topic="${s.id}">${esc(s.t.name)}</button>`,s.uwC/s.uwN,`${pct(s.uwC/s.uwN)} · ${s.uwN}`,s.uwC/s.uwN<.6?'bad':'')).join(''):'<p class="empty">Not enough questions on any one topic yet.</p>'}</section>
  <section class="card"><h2>Repeated mistakes</h2>
    <p class="note" style="margin-top:0">Topics with misses in 3+ separate sessions:</p>${chips(rt,'None yet.')}
    ${rep.length?`<p class="note">Questions missed more than once (from imports with question IDs): ${rep.slice(0,12).map(x=>`#${esc(x.q)} (${esc(T[x.t].name)}, ${x.n}×)`).join(', ')}</p>`:''}</section>
  <section class="card"><h2>Recent blocks</h2>${recentList('uw')}</section>`;
}
function pAAMC(M,A){
  const sa=subjAcc(M,'aamc');
  return `<div class="statrow"><div><b>${A.aaN}</b><span>questions by topic</span></div><div><b>${pct(A.aaN?A.aaC/A.aaN:null)}</b><span>accuracy</span></div><div><b>${aamcFLs().length}</b><span>AAMC full-lengths</span></div></div>
  <div class="btns" style="margin:12px 0"><button class="btn" data-a="addOpen" data-v="aamc">Paste AAMC results</button><button class="btn ghost" data-a="log" data-src="aamc">Log by topic</button><button class="btn ghost" data-a="import" data-kind="aamc">Import CSV / Excel</button><button class="btn ghost" data-pt="exams">Full-length scores</button></div>
  <section class="card"><h2>Materials</h2><p class="note" style="margin-top:0">Enter what you've done; totals are left blank because counts vary by product version. Pack-level scores don't say which topics you missed, so to move topic mastery also log missed questions by topic.</p>
    <div class="mats">${S.aamc.map(m=>{const d=num(m.done),t=num(m.total),c=num(m.correct);return `<div class="mat"><div class="matn"><b>${esc(m.name)}</b><small>${t?pct((d||0)/t)+' complete':'—'}${d&&c!=null?' · '+pct(c/d)+' correct':''}</small></div>
      <div class="matf"><label>Done<input type="number" min="0" inputmode="numeric" value="${esc(m.done)}" data-mat="${m.id}" data-k="done"></label><label>Total<input type="number" min="0" inputmode="numeric" value="${esc(m.total)}" data-mat="${m.id}" data-k="total"></label><label>Correct<input type="number" min="0" inputmode="numeric" value="${esc(m.correct)}" data-mat="${m.id}" data-k="correct"></label><button class="x" data-a="delMat" data-id="${m.id}" aria-label="Remove ${esc(m.name)}">×</button></div></div>`}).join('')}</div>
    <form class="inline" id="matf"><input id="matn" placeholder="Add another material" maxlength="60" aria-label="Material name"><button class="btn ghost" type="submit">Add</button></form></section>
  <section class="card"><h2>AAMC accuracy by subject</h2>${sa.length?sa.map(x=>hbar(esc(x.b.name),x.acc,`${pct(x.acc)} · ${x.n}`,x.acc<.6?'bad':'')).join(''):'<p class="empty">No AAMC questions logged by topic yet.</p>'}</section>
  <section class="card"><h2>Recent AAMC sets</h2>${recentList('aamc')}</section>`;
}
function pAnki(M,A){
  const dk=S.ankiDeck||{},days=[];for(let k=13;k>=0;k--){const d=addDays(today(),-k);days.push(S.ankiDaily.find(x=>x.d===d)||{d})}
  const mx=Math.max(1,...days.map(x=>+x.reviews||0)),wk=S.ankiDaily.filter(x=>dayDiff(x.d,today())<7),wr=wk.reduce((a,x)=>a+(+x.reviews||0),0),wn=wk.reduce((a,x)=>a+(+x.newCards||0),0);
  const ans=['again','hard','good','easy'].map(k=>wk.reduce((a,x)=>a+(+x[k]||0),0)),at=ans.reduce((a,b)=>a+b,0);
  const L=Object.values(M).filter(s=>s.t.sec!=='cars'),cov=L.filter(s=>s.anki&&s.anki.cards).sort((a,b)=>b.anki.cards-a.anki.cards),need=L.filter(s=>!s.anki||!s.anki.cards||(s.ret!=null&&s.ret<.8)).sort((a,b)=>(a.anki?a.anki.cards:0)-(b.anki?b.anki.cards:0));
  return `<div class="statrow"><div><b>${dk.total?(+dk.total).toLocaleString():'—'}</b><span>cards in deck</span></div><div><b>${dk.newC!=null&&dk.newC!==''?(+dk.newC).toLocaleString():'—'}</b><span>new (unseen)</span></div><div><b>${dk.mature!=null&&dk.mature!==''?(+dk.mature).toLocaleString():'—'}</b><span>mature</span></div><div><b>${dk.suspended!=null&&dk.suspended!==''?(+dk.suspended).toLocaleString():'—'}</b><span>suspended</span></div><div><b>${pct(ankiRecentRet())}</b><span>7-day retention</span></div></div>
  <div class="btns" style="margin:12px 0"><button class="btn" data-a="addOpen" data-v="anki">Log today's reviews</button><button class="btn ghost" data-a="ankiDeck">Update deck counts</button><button class="btn ghost" data-a="import" data-kind="anki">Import card CSV</button><button class="btn ghost" data-a="ankiConnect">AnkiConnect sync</button></div>
  <section class="card"><h2>Last 14 days</h2><div class="bars">${days.map(x=>`<div class="bcol" title="${fmt(x.d)}: ${+x.reviews||0} reviews"><i style="height:${(+x.reviews||0)/mx*100}%"></i><span>${pd(x.d).getDate()}</span></div>`).join('')}</div>
    <p class="note">This week: ${wr.toLocaleString()} reviews · ${wn} new cards${at?` · Again ${pct(ans[0]/at)} · Hard ${pct(ans[1]/at)} · Good ${pct(ans[2]/at)} · Easy ${pct(ans[3]/at)}`:''}. Retention here = 1 − Again ÷ reviews.</p></section>
  <section class="card"><h2>Topic coverage <span class="lbl">${cov.length}/${L.length} topics have mapped cards</span></h2>
    ${cov.length?cov.slice(0,10).map(s=>hbar(`<button class="tlink" data-topic="${s.id}">${esc(s.t.name)}</button>`,s.anki.ret,`${s.anki.cards} cards · ${pct(s.anki.ret)}`,s.anki.ret!=null&&s.anki.ret<.8?'bad':'')).join(''):'<p class="empty">No cards mapped to topics yet. Import a card CSV with tags, sync with AnkiConnect, or enter per-topic stats on any topic.</p>'}
    <h3>Needs more reinforcement <span class="lbl">(${need.length})</span></h3><p class="note" style="margin-top:0">No mapped cards, or retention under 80%.</p>${chips(need,'Every topic has healthy card coverage.',14)}</section>
  <p class="note">Reviewing a card doesn't count as mastering its topic. Anki only feeds 30% of a topic's evidence score, and only after 20+ reviews.</p>`;
}
function pExams(){
  const ex=S.exams.slice().sort((a,b)=>a.d<b.d?1:-1);
  const prevOf=x=>S.exams.filter(y=>y.src===x.src&&y.d<x.d&&num(y.total)).sort((a,b)=>a.d<b.d?1:-1)[0];
  return `<div class="btns" style="margin:12px 0"><button class="btn" data-a="exam">Add a full-length</button></div>
  <section class="card"><h2>Score trend</h2>${S.exams.length?`<div class="fig"><svg id="exchart" aria-label="Full-length scores over time"></svg></div><p class="note">■ AAMC official (solid line) · ○ third-party (dashed, not used for readiness)${S.settings.target?' · dashed green = target':''}</p>`:'<p class="empty">No full-lengths logged yet.</p>'}</section>
  <section class="card"><h2>All full-lengths</h2>${ex.length?`<ul class="log exl">${ex.map(x=>{const p=prevOf(x),secs=SECKEYS.filter(([k])=>num(x[k])).map(([k,l])=>[l,+x[k]]),hi=secs.length?secs.reduce((a,b)=>b[1]>a[1]?b:a):null,lo=secs.length?secs.reduce((a,b)=>b[1]<a[1]?b:a):null;
    return `<li><span><b>${esc(x.name||'Full-length')}</b> <span class="pill ${x.src==='aamc'?'pA':'pT'}">${x.src==='aamc'?'AAMC':'Third-party'}</span>${x.s?' <span class="note">sample</span>':''}<br>
    <span class="note">${fmt(x.d)} · <b class="sc">${esc(x.total)||'—'}</b>${p&&num(x.total)?` (${x.total-p.total>=0?'+':''}${x.total-p.total} vs previous)`:''} · ${SECKEYS.map(([k,l])=>`${l} ${esc(x[k])||'—'}`).join(' · ')}${hi&&hi!==lo?` · strongest ${hi[0]}, weakest ${lo[0]}`:''}</span>${x.notes?`<br><span class="note">${esc(x.notes)}</span>`:''}</span>
    <button data-a="exam" data-id="${x.id}">Edit</button></li>`}).join('')}</ul>`:'<p class="empty">None yet.</p>'}</section>`;
}
function examChart(id){const a=S.exams.filter(x=>x.src==='aamc'&&num(x.total)).sort((p,q)=>p.d<q.d?-1:1),t=S.exams.filter(x=>x.src!=='aamc'&&num(x.total)).sort((p,q)=>p.d<q.d?-1:1),tg=num(S.settings.target);
  if(!a.length&&!t.length)return;const all=[...a,...t].map(x=>+x.total).concat(tg?[tg]:[]);const lo=Math.max(472,Math.floor((Math.min(...all)-4)/5)*5),hi=Math.min(528,Math.ceil((Math.max(...all)+4)/5)*5);const ticks=[];for(let v=lo;v<=hi;v+=5)ticks.push(v);
  chart(id,{series:[{pts:t.map(x=>[ms(x.d),+x.total]),c:'var(--mute)',m:'ho',dash:1,w:1.5},{pts:a.map(x=>[ms(x.d),+x.total]),c:'var(--acc)',m:'sq'}],y:[lo,hi],ticks,refs:tg?[{y:tg,c:'var(--l5)',l:'Target '+tg}]:[]})}

/* ---------- analytics ---------- */
function renderAnalytics(){
  const M=all(),A=agg(M),R=readiness(),L=Object.values(M);
  const wkUW=weekly(S.records,()=>true),ret=S.ankiDaily.filter(x=>+x.reviews>0&&x.again!==''&&x.again!=null).sort((a,b)=>a.d<b.d?-1:1).map(x=>[ms(x.d),1-x.again/x.reviews]);
  const lowSubj=subjAcc(M,'all').filter(x=>x.n>=20&&x.acc<.6),repT=L.filter(s=>s.missSessions>=3),dec=L.filter(s=>s.trend!=null&&s.trend<-.08),poor=L.filter(s=>s.ret!=null&&s.ret<.8),stale=L.filter(s=>s.verified&&s.daysSince>21),over=L.filter(s=>s.over);
  const title=R.n?`AAMC average ${Math.round(R.avg)}${R.tg?` vs target ${R.tg}`:''}`:'No AAMC full-length logged yet';
  $('#v-analytics').innerHTML=`<h1>${title}</h1><p class="sub">${R.n?`${R.status||'Set a target to compare'} · based on your last ${Math.min(3,R.n)} AAMC full-length${R.n>1?'s':''}`:'Readiness leans on official AAMC full-lengths. Third-party exams are shown but not counted.'}</p>
  <section class="card"><h2>Readiness</h2>
    <div class="statrow in"><div><b>${R.n?esc(R.latest.total):'—'}</b><span>latest AAMC (actual)</span></div><div><b>${R.n?Math.round(R.avg):'—'}</b><span>avg of last ${Math.min(3,R.n)||3} (actual)</span></div><div><b>${R.n?R.lo+'–'+R.hi:'—'}</b><span>range of those exams</span></div><div><b>${R.slope!=null?(R.slope*7>=0?'+':'')+(R.slope*7).toFixed(1):'—'}</b><span>points / week trend</span></div></div>
    ${R.proj!=null?`<p class="note">Estimate, not a prediction: if your AAMC trend line simply continued, it would reach about ${R.proj} by test day. Real scores rarely move in straight lines.</p>`:`<p class="note">A trend estimate appears after 3 AAMC full-lengths${isDate(S.settings.testDate)?'':' and a test date'}.</p>`}
    ${S.exams.length?'<div class="fig"><svg id="anchart" aria-label="Full-length trajectory"></svg></div><p class="note">■ AAMC actual scores · ○ third-party (dashed, excluded)</p>':''}</section>
  <section class="card"><h2>Content mastery</h2>
    <div class="statrow in"><div><b>${pct(A.demo)}</b><span>demonstrated</span></div><div><b>${pct(A.overall)}</b><span>overall (with ratings)</span></div><div><b>${pct(A.mastered/TOPICS.length)}</b><span>of topics mastered</span></div><div><b>${A.weak.length}</b><span>unresolved weak topics</span></div><div><b>${A.noData}</b><span>insufficient data</span></div></div>
    ${SECS.map(s=>{const v=A.sec[s.id],lt=S.settings.latest||{},k={cp:'cp',cars:'cars',bb:'bb',ps:'ps'}[s.id],lastFL=aamcFLs().slice(-1)[0];
      return hbar(s.short,v.demo,`${pct(v.demo)} · acc ${pct(v.acc)}${lastFL&&num(lastFL[k])?' · FL '+lastFL[k]:lt[k]?' · '+lt[k]:''}`)}).join('')}</section>
  <section class="card"><h2>Question accuracy <span class="lbl">(all banks, weekly)</span></h2>${wkUW.length?'<div class="fig sm"><svg id="accchart"></svg></div>':'<p class="empty">No questions logged yet.</p>'}</section>
  <section class="card"><h2>Anki retention <span class="lbl">(daily)</span></h2>${ret.length?'<div class="fig sm"><svg id="retchart"></svg></div>':'<p class="empty">Log daily reviews with Again counts to see retention.</p>'}</section>
  <section class="card"><h2>Weakness detection</h2>
    <h3 style="margin-top:0">Subjects with consistently low accuracy <span class="lbl">(20+ Qs, under 60%)</span></h3>${lowSubj.length?lowSubj.map(x=>hbar(esc(x.b.name),x.acc,`${pct(x.acc)} · ${x.n}`,'bad')).join(''):'<p class="empty">None.</p>'}
    <h3>Repeated incorrect answers <span class="lbl">(misses in 3+ sessions)</span></h3>${chips(repT,'None.')}
    <h3>Declining performance</h3>${chips(dec,'None detected.')}
    <h3>Poor Anki retention</h3>${chips(poor,'None.')}
    <h3>Not reviewed in 21+ days</h3>${chips(stale,'None.')}
    <h3>High confidence, low performance</h3>${chips(over,'None.')}</section>
  <section class="card"><h2>Priority ranking</h2>${A.pri.length?`<ol class="pri">${A.pri.slice(0,15).map(({x,p},i)=>`<li><span class="pill p${p.band[0]}">${i+1}. ${p.band}</span><button class="tlink" data-topic="${x.id}">${esc(x.t.name)}</button><p class="why">${p.why.join(' · ')}</p></li>`).join('')}</ol>${A.pri.length>15?`<p class="note">${A.pri.length-15} more graded topics ranked lower.</p>`:''}`:'<p class="empty">No graded topics yet.</p>'}
    <p class="note">${A.noData} topics are labeled insufficient data and aren't ranked.</p></section>`;
  if(S.exams.length)examChart('anchart');
  if(wkUW.length)chart('accchart',{series:[{pts:wkUW,c:'var(--acc)'}],y:[0,1],ticks:[0,.25,.5,.75,1],tf:v=>v*100,refs:[{y:.85,c:'var(--l5)',l:'85%'}]});
  if(ret.length)chart('retchart',{series:[{pts:ret,c:'var(--l5)'}],y:[.5,1],ticks:[.5,.75,1],tf:v=>Math.round(v*100),refs:[{y:.85,c:'var(--acc)',l:'85%'}]});
}

/* ---------- planner ---------- */
let PD=null;
function renderPlanner(){
  PD=PD||today();const ws=weekStart(PD),days=[...Array(7)].map((_,i)=>addDays(ws,i)),P=plan(),st=S.settings;
  gcalFetch(ws);const dayEv=gEvents(PD),stM=e=>isStudy(e)?evMin(e):0,wEv=[...new Map(days.flatMap(gEvents).map(e=>[gKey(e),e])).values()].filter(isStudy);
  const daySess=S.sessions.filter(x=>x.d===PD),goal=(num(st.hoursDay)||0)*60,doneMin=daySess.filter(x=>x.done).reduce((a,x)=>a+(+x.actual||+x.min||0),0)+dayEv.filter(e=>S.gdone[gKey(e)]).reduce((a,e)=>a+stM(e),0);
  const wSess=S.sessions.filter(x=>x.d>=ws&&x.d<=days[6]),wPlan=wSess.reduce((a,x)=>a+(+x.min||0),0)+wEv.reduce((a,e)=>a+evMin(e),0),wDone=wSess.filter(x=>x.done).reduce((a,x)=>a+(+x.actual||+x.min||0),0)+wEv.filter(e=>S.gdone[gKey(e)]).reduce((a,e)=>a+evMin(e),0);
  const wRec=S.records.filter(r=>r.d>=ws&&r.d<=days[6]),wq=wRec.reduce((a,r)=>a+r.n,0),wc=wRec.reduce((a,r)=>a+r.c,0),wAnki=S.ankiDaily.filter(x=>x.d>=ws&&x.d<=days[6]).reduce((a,x)=>a+(+x.reviews||0),0);
  const notes=[...S.sessions.filter(x=>x.notes).map(x=>({d:x.d,t:x.title||TYPES[x.type],n:x.notes,topic:x.topic})),...Object.entries(S.notes).filter(([k,v])=>v&&T[k]).map(([k,v])=>({d:'',t:T[k].name,n:v,topic:k}))].slice(-8).reverse();
  $('#v-planner').innerHTML=`<h1>${P&&P.days>0?`${P.days} days to test day`:'Planner'}</h1>
  <p class="sub">${P&&P.days>0?`${fmt(st.testDate)} · ${P.hoursWeek?P.hoursWeek+' study hours a week':'set hours in Settings'}`:'<button class="linkbtn" data-open-settings>Set a test date</button> to get a schedule.'}</p>
  ${P&&P.days>0?`<section class="card"><h2>Plan to test day <span class="lbl">rule of thumb, adjust freely</span></h2>
    <div class="tl"><div><b>${fmt(P.contentBy)}</b><span>Finish first content pass (45% of time left)</span></div><div><b>${fmt(P.uwBy)}</b><span>Finish UWorld: ${P.uwLeft.toLocaleString()} left ≈ ${P.uwPerWeek} / week</span></div>
    <div><b>${P.fls.length?P.fls.map(fmt).join(', '):'—'}</b><span>Full-length dates: weekly in the final stretch, last one a week out</span></div><div><b>${fmt(st.testDate)}</b><span>Test day</span></div></div>
    ${P.fls.length?`<button class="btn ghost" data-a="schedFL">Add these full-lengths to the planner</button>`:''}</section>`:''}
  <section class="card"><div class="cardh"><button class="iconbtn" data-a="week" data-v="-7" aria-label="Previous week">‹</button><h2 style="margin:0">Week of ${fmt(ws)}</h2><button class="iconbtn" data-a="week" data-v="7" aria-label="Next week">›</button></div>
    <div class="week">${days.map(d=>{const ev=gEvents(d),ss=S.sessions.filter(x=>x.d===d),dn=ss.filter(x=>x.done).length+ev.filter(e=>S.gdone[gKey(e)]).length,tot=ss.length+ev.length;return `<button class="wd${d===PD?' on':''}${d===today()?' td':''}" data-a="pickDay" data-d="${d}"><span>${fmtW(d)}</span><b>${pd(d).getDate()}</b><small>${tot?dn+'/'+tot:'·'}</small></button>`}).join('')}</div></section>
  <section class="card"><div class="cardh"><h2 style="margin:0">${PD===today()?'Today':pd(PD).toLocaleDateString('en-US',{weekday:'long',month:'short',day:'numeric'})}</h2></div>
    ${goal?`<div class="srh" style="margin-top:10px"><span class="lbl">${doneMin} of ${goal} min goal</span><span class="lbl">${pct(doneMin/goal)}</span></div><div class="bar"><i data-w="${Math.min(100,doneMin/goal*100)}"></i></div>`:''}
    ${dayEv.length?`<ul class="checks">${dayEv.map(gRow).join('')}</ul>`:''}
    ${daySess.length?`<ul class="checks">${daySess.map(sessionRow).join('')}</ul>`:''}
    ${!dayEv.length&&!daySess.length?`<p class="empty" style="margin-top:10px">${st.gcalUrl?(S.gcache[ws]?'Nothing on your Google Calendar or planned in the app.':'Loading Google Calendar…'):'No sessions planned.'}</p>`:''}
    ${st.gcalUrl?`<p class="note">${GC.err?`<span class="err">${esc(GC.err)}</span> `:''}Google Calendar${S.gcache[ws]?` · updated ${new Date(S.gcache[ws].at).toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'})}`:''} · <button class="linkbtn" data-a="gRefresh">Refresh</button> · <button class="linkbtn" data-a="gcalSetup">Settings</button></p>`:''}
    <div class="btns" style="margin-top:12px"><button class="btn${st.gcalUrl?' ghost':''}" data-a="editSession" data-d="${PD}">Add app-only session</button><button class="btn ghost" data-a="suggest" data-d="${PD}">Suggest from my data</button></div></section>
  ${gcalCard()}<section class="card"><h2>This week</h2><div class="statrow in"><div><b>${Math.round(wDone/60*10)/10}h</b><span>done of ${Math.round(wPlan/60*10)/10}h planned</span></div><div><b>${wSess.filter(x=>x.done).length+wEv.filter(e=>S.gdone[gKey(e)]).length}/${wSess.length+wEv.length}</b><span>${st.gcalUrl?'sessions + study events done':'sessions done'}</span></div>
    <div><b>${wq}</b><span>questions · ${pct(wq?wc/wq:null)}</span></div><div><b>${wAnki.toLocaleString()}</b><span>Anki reviews</span></div>${goal&&num(st.daysWeek)?`<div><b>${pct(wDone/(goal*st.daysWeek))}</b><span>of weekly time goal</span></div>`:''}</div></section>
  <section class="card"><h2>Difficult concepts</h2>${notes.length?`<ul class="log">${notes.map(n=>`<li><span>${n.topic&&T[n.topic]?`<button class="tlink" data-topic="${n.topic}">${esc(n.t)}</button>`:`<b>${esc(n.t)}</b>`}${n.d?` <span class="note">${fmt(n.d)}</span>`:''}<br><span class="note">${esc(n.n)}</span></span></li>`).join('')}</ul>`:'<p class="empty">Notes you add to sessions or topics collect here.</p>'}</section>`;
  animate($('#v-planner'));
}
function suggestFor(d){
  const M=all(),A=agg(M),mins=(num(S.settings.hoursDay)||3)*60,out=[];let left=mins;
  const add=(type,title,min,topic='',why='')=>{if(left<15)return;min=Math.min(min,left);out.push({type,title,min,topic,why});left-=min};
  add('anki','Anki: due reviews + new cards',Math.max(30,Math.min(90,Math.round(mins*.25/15)*15)),'','Daily retention keeps earlier topics from decaying.');
  add('cars','CARS passages',30,'','CARS improves with steady daily reps.');
  A.pri.filter(o=>o.p.band!=='Low').slice(0,3).forEach(({x,p})=>add('uw',`UWorld block: ${x.t.name}`,45,x.id,p.why.join(' · ')));
  if(A.review[0])add('review',`Review: ${A.review[0].t.name}`,20,A.review[0].id,'Solid topic due for maintenance.');
  if(left>=30){const nd=Object.values(M).filter(s=>!s.verified&&s.t.sec!=='cars').sort((a,b)=>b.self-a.self)[0];if(nd)add('uw',`Get evidence: ${nd.t.name}`,30,nd.id,'Insufficient data: a short block lets the app grade it.')}
  return out.map(o=>({...o,d}));
}

/* ---------- sheets ---------- */
let sheet=null;
function openSheet(mode,arg){sheet={mode,arg,state:{}};renderSheet();$('#sheet').scrollTop=0;$('#scrim').classList.add('on');$('#sheet').classList.add('on')}
function closeSheet(){$('#scrim').classList.remove('on');$('#sheet').classList.remove('on');sheet=null;['tsvg'].forEach(id=>{if(CH.has(id)){CH.get(id).disconnect();CH.delete(id)}})}
function renderSheet(){if(!sheet)return;const f={topic:shTopic,settings:shSettings,calc:shCalc,log:shLog,exam:shExam,session:shSession,suggest:shSuggest,import:shImport,ankiDay:shAnkiDay,ankiDeck:shAnkiDeck,ankiConnect:shAnkiConnect,onboard:shOnboard,uwpaste:shUwPaste,add:shAdd,badges:shBadges,goals:shGoals,uwpdf:shUwPdf,pack:shPack,gcal:shGcal}[sheet.mode];if(f)f(sheet.arg)}
function shTopic(id){
  const s=stats(id),t=s.t,a=s.anki,p=priority(s),tagE=Object.entries(s.tags).sort((x,y)=>y[1]-x[1]),tmax=tagE.length?tagE[0][1]:1,sec=SECS.find(x=>x.id===t.sec);
  $('#sheet').innerHTML=head()+`
  <p class="crumb">${sec.short} › ${esc(t.subj)}</p><h2 class="tt">${esc(t.name)}</h2>
  <div class="lvlbig">${dot(s)}<div><b>${LV[s.lvl]}</b><small>${s.verified?`Evidence-backed${p?` · ${p.band} priority`:''}`:s.lvl?'Self-rated only, not verified':s.effN?'Insufficient data':'No rating or evidence yet'}</small></div></div>
  <div class="tri"><div><span>Self-assessed</span><b>${s.self}/5 · ${SL[s.self]}</b></div><div><span>Evidence</span><b>${s.ev?`<span class="dot b${s.ev}"></span>${LV[s.ev]}`:'Insufficient data'}</b></div><div><span>Overall</span><b>${dot(s)}${LV[s.lvl]}</b></div></div>
  ${s.over?'<p class="err" style="margin:0 0 10px">High confidence, low performance: this topic is flagged.</p>':''}
  <div class="next"><b>Recommended next</b><p>${nextAction(s)}</p></div>
  <h3>Your self-assessment</h3>
  <div class="seg" role="group" aria-label="Self rating">${SL.map((l,i)=>`<button class="${s.self===i?'on':''}" data-rate="${i}" aria-pressed="${s.self===i}">${i}<small>${l}</small></button>`).join('')}</div>
  <p class="note">Your rating moves the color by 25% at most and can never mark a topic Mastered on its own.</p>
  <h3>Performance</h3>
  <div class="kv"><div><b>${s.uwN}</b><span>UWorld questions</span></div><div><b>${pct(s.uwN?s.uwC/s.uwN:null)}</b><span>UWorld accuracy</span></div>
    <div><b>${s.aaN}</b><span>AAMC questions</span></div><div><b>${pct(s.aaN?s.aaC/s.aaN:null)}</b><span>AAMC accuracy</span></div>
    ${s.otN?`<div><b>${s.otN}</b><span>Other bank questions</span></div><div><b>${pct(s.otC/s.otN)}</b><span>Other bank accuracy</span></div>`:''}${s.tlN?`<div><b>${s.tlN}</b><span>Scroll Toll questions (first tries)</span></div><div><b>${pct(s.tlC/s.tlN)}</b><span>Scroll Toll accuracy</span></div>`:''}
    <div><b>${a?a.cards:0}</b><span>Anki cards${a&&a.mature!=null?` · ${a.mature} mature`:''}</span></div><div><b>${pct(a?a.ret:null)}</b><span>Anki retention${a&&a.reviews?` · ${a.reviews} reviews`:''}</span></div>
    <div><b>${s.last?fmt(s.last):'—'}</b><span>Last studied${s.daysSince!=null?` · ${s.daysSince}d ago`:''}</span></div><div><b>${s.wrong}</b><span>Incorrect${s.flags?` · ${s.flags} flagged`:''}</span></div></div>
  <h3>Recurring error patterns</h3>
  ${tagE.length?tagE.map(([k,v])=>`<div class="tagrow"><span>${TAGS[k]||esc(k)}</span><div class="bar"><i style="width:${v/tmax*100}%"></i></div><em>${v}</em></div>`).join(''):'<p class="empty">No tagged misses yet. Tag the main reason when you log a block.</p>'}
  ${s.missSessions>=3?`<p class="note">Misses in ${s.missSessions} separate sessions.</p>`:''}
  <h3>Performance over time</h3>
  ${s.recs.length>=2?'<div class="fig sm"><svg id="tsvg" aria-label="Cumulative weighted accuracy over sessions"></svg></div><p class="note">Line = cumulative weighted accuracy · faint dots = single-session accuracy · dashed = 85%</p>':'<p class="empty">Log at least two sessions to see a trend.</p>'}
  ${S.selfHist.some(h=>h.t===id)?`<p class="note">Rating history: ${S.selfHist.filter(h=>h.t===id).slice(-6).map(h=>`${fmt(h.d)} → ${h.r}`).join(' · ')}</p>`:''}
  <h3>How this topic is scored</h3><p class="math">${math(s)}</p>
  <h3>Notes on difficult concepts</h3><textarea id="tnote" class="notes" placeholder="What keeps tripping you up here?" data-note="${id}">${esc(S.notes[id]||'')}</textarea>
  <h3>Log practice</h3>${logForm(id)}
  <h3>Anki for this topic</h3>
  <form class="form" id="ankf"><div class="fgrid">${field('ac','Cards',a?a.cards:'','number','min="0" inputmode="numeric"')}${field('am','Mature',a&&a.mature!=null?a.mature:'','number','min="0" inputmode="numeric"')}${field('ar','Reviews',a?a.reviews:'','number','min="0" inputmode="numeric"')}${field('art','Retention %',a&&a.ret!=null?Math.round(a.ret*100):'','number','min="0" max="100" inputmode="decimal"')}</div>
    <p class="note">Card imports and AnkiConnect sync fill this automatically from your deck's tags.</p><p class="err" id="aerr"></p><div class="btns"><button class="btn ghost" type="submit">Save Anki stats</button></div></form>
  <h3>Logged sessions</h3>
  ${s.recs.length?`<ul class="log">${s.recs.slice().reverse().map(r=>`<li><span>${fmt(r.d)} · ${SRC[r.src]} · ${r.c}/${r.n}${r.flag?` · ${r.flag} flagged`:''}${r.s?' · <em class="note">sample</em>':''}</span>${r.src==='toll'?'':`<button data-a="delRec" data-id="${r.id}" aria-label="Remove session">Remove</button>`}</li>`).join('')}</ul>`:'<p class="empty">None yet.</p>'}
  <h3>Covers</h3><div class="chips">${t.subs.map(x=>`<span class="chip">${esc(x)}</span>`).join('')}</div>`;
  if(s.recs.length>=2){const pts=[];let n=0,c=0;s.recs.forEach(r=>{n+=r.n*W(r.src);c+=r.c*W(r.src);pts.push([ms(r.d),c/n,r.c/r.n])});
    chart('tsvg',{series:[{pts:pts.map(p=>[p[0],p[2]]),c:'var(--mute)',m:'faint',w:0},{pts:pts.map(p=>[p[0],p[1]]),c:'var(--acc)'}],y:[0,1],ticks:[0,.25,.5,.75,1],tf:v=>v*100,refs:[{y:.85,c:'var(--l5)',l:'85%'}]})}
}
const logForm=(id,src='uw')=>`<form class="form" id="logf" data-topic="${id||''}"><div class="fgrid">
  <div class="field"><label for="lsrc">Source</label><select id="lsrc">${Object.entries(SRC).map(([k,v])=>`<option value="${k}"${k===src?' selected':''}>${k==='other'?'Other (e.g. Jack Westin)':v}</option>`).join('')}</select></div>
  ${field('ld','Date',today(),'date',`max="${today()}"`)}${field('ln','Questions','','number','min="1" max="500" inputmode="numeric"')}${field('lc','Correct','','number','min="0" max="500" inputmode="numeric"')}${field('lf','Flagged (optional)','','number','min="0" inputmode="numeric"')}
  <div class="field"><label for="lt">Main reason for misses</label><select id="lt"><option value="">None / not sure</option>${Object.entries(TAGS).map(([k,v])=>`<option value="${k}">${v}</option>`).join('')}</select></div></div>
  <p class="err" id="lerr"></p><div class="btns"><button class="btn" type="submit">Add session</button></div></form>`;
function shLog(src){const id=sheet.state.topic||'';
  $('#sheet').innerHTML=head('Log practice')+`<h2 class="tt">Log ${SRC[src]||'practice'} questions</h2>
  <div class="field"><label for="lpick">Topic</label><select id="lpick" data-a2="pickTopic"><option value="">Choose a topic…</option>${topicOptions(id)}</select></div>
  <p class="note">One topic per entry. For a mixed block, log each topic you missed questions on, or import the block's export.</p>${logForm(id,src)}`}
function shExam(id){const x=S.exams.find(e=>e.id===id)||{src:'aamc',d:today()};
  $('#sheet').innerHTML=head(id?'Edit full-length':'New full-length')+`<h2 class="tt">${id?'Edit':'Add'} a full-length</h2><form class="form" id="examf" data-id="${id||''}">
  <div class="fgrid"><div class="field"><label for="esrc">Type</label><select id="esrc"><option value="aamc"${x.src==='aamc'?' selected':''}>AAMC official</option><option value="tp"${x.src!=='aamc'?' selected':''}>Third-party</option></select></div>${field('ed','Date',x.d,'date',`max="${today()}"`)}</div>
  ${field('ename','Name',x.name||'','text','maxlength="60" placeholder="e.g. AAMC FL 6, Blueprint FL 3"')}
  <div class="fgrid">${SECKEYS.map(([k,l])=>field('e'+k,l+' (118–132)',x[k]??'','number','min="118" max="132" inputmode="numeric"')).join('')}</div>
  <p class="note">Total is the sum of the four sections.</p>${field('enotes','Notes','' +(x.notes||''),'text','maxlength="200" placeholder="Timing, fatigue, what went wrong"')}
  <p class="err" id="eerr"></p><div class="btns"><button class="btn" type="submit">Save</button>${id?`<button class="btn ghost" type="button" data-a="delExam" data-id="${id}">Delete</button>`:''}</div></form>`}
function shSession(arg){const x=S.sessions.find(s=>s.id===arg.id)||{d:arg.d||today(),type:'uw',min:45,title:'',topic:''};
  $('#sheet').innerHTML=head(arg.id?'Edit session':'New session')+`<h2 class="tt">${arg.id?'Edit':'Add'} a study session</h2><form class="form" id="sessf" data-id="${arg.id||''}">
  <div class="fgrid"><div class="field"><label for="stype">Type</label><select id="stype">${Object.entries(TYPES).map(([k,v])=>`<option value="${k}"${x.type===k?' selected':''}>${v}</option>`).join('')}</select></div>${field('sd','Date',x.d,'date')}</div>
  ${field('stitle','Title',x.title,'text','maxlength="80" placeholder="e.g. UWorld block: electrochemistry"')}
  <div class="field"><label for="stopic">Topic (optional)</label><select id="stopic"><option value="">None</option>${topicOptions(x.topic)}</select></div>
  <div class="fgrid">${field('smin','Planned minutes',x.min,'number','min="5" max="600" inputmode="numeric"')}${field('sact','Actual minutes',x.actual||'','number','min="0" max="900" inputmode="numeric"')}</div>
  <label class="cb"><input type="checkbox" id="sdone"${x.done?' checked':''}> Completed</label>
  <div class="field"><label for="snotes">Notes on difficult concepts</label><textarea id="snotes" class="notes" maxlength="1000">${esc(x.notes||'')}</textarea></div>
  <p class="err" id="serr2"></p><div class="btns"><button class="btn" type="submit">Save</button>${arg.id?`<button class="btn ghost" type="button" data-a="delSession" data-id="${arg.id}">Delete</button>`:''}</div></form>`}
function shSuggest(d){const list=sheet.state.list||(sheet.state.list=suggestFor(d));
  $('#sheet').innerHTML=head('Suggested plan')+`<h2 class="tt">Suggested plan for ${d===today()?'today':fmt(d)}</h2>
  <p class="note">Built from your recorded performance and your ${num(S.settings.hoursDay)||3}-hour daily goal. Untick anything you don't want.</p>
  <ul class="checks">${list.map((o,i)=>`<li class="chk"><label class="cb"><input type="checkbox" data-sug="${i}" checked> <span><b>${esc(o.title)}</b><small>${TYPES[o.type]} · ${o.min} min${o.why?' · '+esc(o.why):''}</small></span></label></li>`).join('')}</ul>
  <div class="btns" style="margin-top:12px"><button class="btn" data-a="addSuggested" data-d="${d}">Add to planner</button></div>`}
function shAnkiDay(){const x=S.ankiDaily.find(a=>a.d===today())||{};
  $('#sheet').innerHTML=head('Anki')+`<h2 class="tt">Log a day of reviews</h2><p class="note">Copy these from Anki's Stats screen (Today section, or the Answer Buttons chart).</p>
  <form class="form" id="ankdf"><div class="fgrid">${field('kd','Date',today(),'date',`max="${today()}"`)}${field('kr','Reviews',x.reviews??'','number','min="0" inputmode="numeric"')}${field('kn','New cards',x.newCards??'','number','min="0" inputmode="numeric"')}${field('ka','Again',x.again??'','number','min="0" inputmode="numeric"')}${field('kh','Hard',x.hard??'','number','min="0" inputmode="numeric"')}${field('kg','Good',x.good??'','number','min="0" inputmode="numeric"')}${field('ke','Easy',x.easy??'','number','min="0" inputmode="numeric"')}</div>
  <p class="err" id="kerr"></p><div class="btns"><button class="btn" type="submit">Save day</button></div></form>`}
function shAnkiDeck(){const x=S.ankiDeck||{};
  $('#sheet').innerHTML=head('Anki')+`<h2 class="tt">Deck counts</h2><p class="note">From Anki's Browse screen or Stats › Card Counts.</p>
  <form class="form" id="ankkf"><div class="fgrid">${[['kt','Total cards','total'],['knw','New (unseen)','newC'],['ky','Young','young'],['km','Mature','mature'],['ks','Suspended','suspended']].map(([i,l,k])=>field(i,l,x[k]??'','number','min="0" inputmode="numeric"')).join('')}</div>
  <p class="err" id="kkerr"></p><div class="btns"><button class="btn" type="submit">Save</button></div></form>`}
function shCalc(){
  $('#sheet').innerHTML=head()+`<h2 class="tt">How mastery is calculated</h2><div class="calc">
  <p><b>Every resource feeds one topic record.</b> UWorld blocks, AAMC sets, other question banks and Anki stats are all saved against the same topic, so they combine in one place.</p>
  <h3>1 · Self-assessed mastery</h3><p>Your 0–5 rating: Not started, Introduced, Learning, Developing, Proficient, Mastered.</p>
  <h3>2 · Evidence-based mastery</h3><ul>
  <li>Weighted accuracy = (UWorld + other correct + 2 × AAMC correct) ÷ (UWorld + other questions + 2 × AAMC questions). AAMC counts double because it is official material; third-party banks count once.</li>
  <li>If 20+ Anki reviews are recorded for the topic: evidence score = 70% accuracy + 30% Anki retention.</li>
  <li>At least 10 weighted questions are needed; below that the topic is <b>insufficient data</b>, never assumed weak or strong.</li>
  <li>Under 50% Significant gap · 50–64% Weak · 65–74% Developing · 75–84% Proficient · 85%+ Mastered, but only with 25+ weighted questions and Anki retention ≥85% when tracked.</li>
  <li>Not practiced in 45+ days: drops one level until you practice it again.</li></ul>
  <h3>3 · Overall (the map color)</h3><ul><li>With evidence: 0.75 × evidence level + 0.25 × your rating, rounded. Dark green only when the evidence itself is at mastery.</li><li>Without evidence: your rating is shown striped and capped at Developing.</li></ul>
  <h3>Percentages</h3><ul><li>Each topic counts as level ÷ 5. A section's % is the average of its topics; the whole outline is the average of the four sections, since each is a quarter of your score.</li><li>The <b>finish line</b> uses evidence only. Topics without enough data count as 0.</li></ul>
  <h3>Priority</h3><p>Graded topics rank by (5 − evidence level) × 2, plus: +3 high confidence with low results, +2 declining accuracy, +1.5 Anki retention under 80%, +1.5 not practiced in 21+ days, +1 for 8+ misses. 8+ is High, 5+ Medium.</p>
  <h3>Readiness</h3><p>Uses official AAMC full-lengths only: latest score, average and range of the last three. A straight-line trend estimate appears after three exams, labeled as an estimate. Third-party exams are shown but excluded.</p>
  <p class="note">These thresholds are starting points and can be tuned once you've seen them against your own data.</p></div>`}
function onboardFields(st){return `<div class="fgrid">${field('sTarget','Target score (472–528)',st.target,'number','min="472" max="528" inputmode="numeric"')}${field('sDate','Expected test date',st.testDate,'date')}
  ${field('sEst','Current estimated score',st.currentEst,'number','min="472" max="528" inputmode="numeric"')}${field('sH','Study hours / day',st.hoursDay,'number','min="0" max="16" step="0.5" inputmode="decimal"')}${field('sD','Study days / week',st.daysWeek,'number','min="0" max="7" inputmode="numeric"')}
  <div class="field"><label for="sStage">Preparation stage</label><select id="sStage">${['','Content review','Practice questions','Full-length phase','Final review'].map(x=>`<option${st.stage===x?' selected':''}>${x}</option>`).join('')}</select></div></div>`}
function readSettings(){const g=x=>num(val(x)),tg=g('sTarget'),est=g('sEst');
  if(tg!=null&&!(tg>=472&&tg<=528))return 'Target must be between 472 and 528.';if(est!=null&&!(est>=472&&est<=528))return 'Estimated score must be between 472 and 528.';
  const h=g('sH'),dw=g('sD');if(h!=null&&!(h>=0&&h<=16))return 'Hours per day must be 0–16.';if(dw!=null&&!(dw>=0&&dw<=7))return 'Days per week must be 0–7.';
  Object.assign(S.settings,{target:tg??'',testDate:val('sDate'),currentEst:est??'',hoursDay:h??'',daysWeek:dw??'',stage:val('sStage')});return null}
function shOnboard(){
  $('#sheet').innerHTML=`<div class="shh"><span class="lbl">Welcome</span></div><h2 class="tt">Set your finish line</h2>
  <p>Your target and test date drive the countdown, weekly targets and schedule. You can change any of this later in Settings.</p>
  <form class="form" id="onbf">${onboardFields(S.settings)}<p class="err" id="oerr"></p>
  <div class="btns"><button class="btn" type="submit" data-start="fresh">Start with my real data</button><button class="btn ghost" type="submit" data-start="sample">Explore with sample data first</button></div>
  <p class="note">Sample data is clearly labeled and removable with one tap.</p></form>`}
function shSettings(){const st=S.settings,lt=st.latest||{};
  $('#sheet').innerHTML=head('Settings')+`<h2 class="tt">Settings and data</h2>
  <form class="form" id="setf">${onboardFields(st)}
    <h3 style="margin-bottom:0">Latest official score</h3>${field('sLabel','Label',lt.label,'text','maxlength="60"')}
    <div class="fgrid">${field('sTot','Total',lt.total,'number','min="472" max="528"')}${SECKEYS.map(([k,l])=>field('sl'+k,l,lt[k],'number','min="118" max="132"')).join('')}${field('sBank','UWorld bank size (questions you plan to use)',st.uwBank,'number','min="0"')}</div>
    <p class="err" id="serr"></p><div class="btns"><button class="btn" type="submit">Save settings</button></div></form>
  <h3>Sync between devices</h3>${syncOn()?`<p class="note" style="margin-top:0">${SY.err?`<span class="err">${esc(SY.err)}</span><br>`:''}Results, Anki stats, scores and self-ratings sync through your Google script to every device where you've connected Google Calendar with the same link and phrase.${S.sync.at?` Last synced ${new Date(S.sync.at).toLocaleString('en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})}.`:''}</p><div class="btns"><button class="btn ghost" data-a="syncNow">Sync now</button><button class="btn ghost" data-a="gcalSetup">Connection</button></div>`:`<p class="note" style="margin-top:0">Off. Connect Google Calendar (Planner) on each device to turn it on.</p>`}
  <h3>Scroll Toll</h3>${syncOn()?`<p class="note" style="margin-top:0">Questions you answer to unlock apps show up here by topic. In Safari, open Scroll Toll, tap Connect to MCAT tracker and paste this link. It contains your secret phrase, so don't share it.</p><div class="btns"><button class="btn ghost" data-a="tollLink">Copy connection link</button></div><p class="note" id="tolllink" hidden style="overflow-wrap:anywhere;user-select:all;-webkit-user-select:all"></p>`:`<p class="note" style="margin-top:0">Connect Google Calendar (Planner) first. Scroll Toll shares results through the same Google script.</p>`}
  <p class="note">App version ${APP_V}</p>
  <h3>Sample data</h3><p class="note">${S.sample?'Sample performance data is loaded to demonstrate the interface. None of it is yours.':'No sample data loaded. Everything shown is what you entered or imported.'}</p>
  <div class="btns">${S.sample?'<button class="btn warn" data-clear-sample>Remove sample data</button>':'<button class="btn ghost" data-load-sample>Load sample data</button>'}</div>
  <h3>Your data</h3>
  <p class="note">Saved automatically on this device (${saveOK.idb?'database':''}${saveOK.idb&&saveOK.ls?' + ':''}${saveOK.ls?'local storage':''}${!saveOK.idb&&!saveOK.ls?'storage is blocked here, so copy a backup':''})${persisted?', protected from automatic cleanup':''}. Back up weekly: data lives only on this device until accounts and sync are added.</p>
  <div class="btns"><button class="btn ghost" data-a="packOpen">Import update file</button><button class="btn ghost" data-a="exportFile">Download backup</button><button class="btn ghost" data-copy>Copy backup</button><button class="btn ghost" data-a="exportCSV">Download mastery table (CSV)</button></div>
  <h3>Restore</h3><label class="btn ghost filebtn">Choose backup file<input type="file" accept=".json,application/json" id="rfile" hidden></label>
  <textarea id="rs" placeholder="…or paste backup text here" aria-label="Restore JSON" style="margin-top:8px"></textarea><p class="err" id="rerr"></p>
  <div class="btns" style="margin-top:8px"><button class="btn ghost" data-restore>Restore pasted backup</button><button class="btn ghost" data-reset>Erase all data</button></div>
  <h3>Install on iPhone</h3><p class="note">Open the hosted app in Safari, tap Share, then Add to Home Screen. It then opens full-screen, works offline, and keeps its own saved data. See the setup guide for hosting it free on GitHub Pages.</p>`}

/* ---------- import wizard ---------- */
const QFIELDS=[['date','Date',/date|time|created|completed/i],['topic','Topic / subtopic',/topic|concept|subtopic|category|tags?/i],['subject','Subject / system',/subject|system|discipline|section/i],['result','Result per question',/result|status|outcome|correct\??$|is.?correct/i],['total','Total questions (summary rows)',/total|attempted|count|#\s*q/i],['correct','Number correct (summary rows)',/num.*correct|#\s*correct|correct\s*(count|#)|^correct$/i],['qid','Question ID',/question.?id|^q.?id$|^id$|question\s*#/i],['flag','Flagged / marked',/flag|mark/i]];
const AFIELDS=[['tags','Tags',/tag/i],['deck','Deck (fallback)',/deck/i],['interval','Interval (days)',/ivl|interval/i],['lapses','Lapses',/lapse/i],['reviews','Reviews',/review|reps/i],['queue','Status / queue',/queue|suspend|status/i]];
function parseCSV(text){text=text.replace(/^﻿/,'');const lines=text.split(/\r?\n/);let skip=0;while(skip<lines.length&&/^#\w[\w ]*:/.test(lines[skip]))skip++;
  const sepLine=lines.slice(0,skip).find(l=>/^#separator:/i.test(l));text=lines.slice(skip).join('\n');const first=text.split('\n')[0]||'';
  const cnt=ch=>(first.match(new RegExp(ch==='\t'?'\t':'\\'+ch,'g'))||[]).length;let delim=sepLine?(/tab/i.test(sepLine)?'\t':/semicolon/i.test(sepLine)?';':/comma/i.test(sepLine)?',':/pipe/i.test(sepLine)?'|':' '):[',','\t',';'].sort((a,b)=>cnt(b)-cnt(a))[0];
  const rows=[];let row=[],f='',q=false;for(let i=0;i<text.length;i++){const ch=text[i];if(q){if(ch==='"'){if(text[i+1]==='"'){f+='"';i++}else q=false}else f+=ch}else if(ch==='"'&&f==='')q=true;else if(ch===delim){row.push(f);f=''}else if(ch==='\n'||ch==='\r'){if(ch==='\r'&&text[i+1]==='\n')i++;row.push(f);rows.push(row);row=[];f=''}else f+=ch}
  if(f!==''||row.length){row.push(f);rows.push(row)}const tc=lines.slice(0,skip).map(l=>l.match(/^#tags column:(\d+)/i)).find(Boolean);return {rows:rows.filter(r=>r.some(c=>String(c).trim()!=='')),headerless:!!sepLine,tagsCol:tc?+tc[1]-1:null}}
function loadXLSX(){return window.XLSX?Promise.resolve():new Promise((res,rej)=>{const s=document.createElement('script');s.src='https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js';s.onload=()=>res();s.onerror=()=>rej(new Error('Could not load the Excel reader (needs internet once). Save the sheet as CSV instead.'));document.head.appendChild(s)})}
async function readFile(file){const ext=(file.name.split('.').pop()||'').toLowerCase();
  if(ext==='xlsx'||ext==='xls'){await loadXLSX();const wb=window.XLSX.read(await file.arrayBuffer(),{type:'array',cellDates:true});const sh=wb.Sheets[wb.SheetNames[0]];return {rows:window.XLSX.utils.sheet_to_json(sh,{header:1,raw:false,defval:''}).filter(r=>r.some(c=>String(c).trim()!=='')),headerless:false}}
  return parseCSV(await file.text())}
function toDate(v){v=String(v||'').trim();if(!v)return null;let m=v.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);if(m)return iso(new Date(+m[1],m[2]-1,+m[3]));m=v.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})/);if(m){const y=+m[3]<100?2000+ +m[3]:+m[3];return iso(new Date(y,m[1]-1,+m[2]))}const d=new Date(v);return isNaN(d)?null:iso(d)}
const isYes=v=>/^(1|y|yes|true|correct|right|✓|✔|c)$/i.test(String(v).trim()),isNo=v=>/^(0|n|no|false|incorrect|wrong|x|✗|i|omitted|omit|skipped|unanswered|blank)$/i.test(String(v).trim());
function shImport(kind){const st=sheet.state,F2=kind==='anki'?AFIELDS:QFIELDS;
  let h=head('Import')+`<h2 class="tt">Import ${kind==='anki'?'Anki cards':SRC[kind]+' results'}</h2>`;
  if(!st.rows){h+=`<p>${kind==='anki'?'In Anki: Browse, select your MCAT deck, then Notes › Export Notes (Notes in Plain Text, include tags), or a card-stats export from an add-on. Columns for interval, lapses and reviews make retention estimates possible; tags alone give card coverage.':'Upload a CSV or Excel export of your results. Any layout works: one row per question (with a correct/incorrect column) or one row per topic (with total and correct columns). UWorld\'s performance pages may not offer a file export; you can copy a table into a spreadsheet and save it as CSV.'}</p>
    <label class="btn filebtn">Choose file<input type="file" id="ifile" accept=".csv,.tsv,.txt,.xlsx,.xls" hidden></label><p class="err" id="ierr">${esc(st.err||'')}</p>`;$('#sheet').innerHTML=h;return}
  const hdr=st.header;h+=`<p class="note">${esc(st.name)} · ${st.rows.length} rows. Match your columns:</p><label class="cb"><input type="checkbox" id="ihdr"${st.hasHeader?' checked':''}> First row is column names</label>
  <div class="fgrid">${F2.map(([k,l])=>`<div class="field"><label for="im-${k}">${l}</label><select id="im-${k}" data-map="${k}"><option value="">—</option>${hdr.map((c,i)=>`<option value="${i}"${st.map[k]===i?' selected':''}>${esc(c||'Column '+(i+1))}</option>`).join('')}</select></div>`).join('')}</div>`;
  const P=importPreview(kind);st.preview=P;
  h+=`<p class="err">${esc(P.err||'')}</p>`;
  if(!P.err){h+=`<div class="statrow in"><div><b>${P.used}</b><span>rows usable</span></div><div><b>${P.matched}</b><span>matched to topics</span></div><div><b>${P.unk.length}</b><span>labels to assign</span></div>${P.dupes?`<div><b>${P.dupes}</b><span>already imported, skipped</span></div>`:''}</div>
    ${P.unk.length?`<h3>Assign unmatched labels</h3><p class="note" style="margin-top:0">Your choices are remembered for future imports. Leave as Skip to ignore.</p>${P.unk.slice(0,40).map(u=>`<div class="field"><label>${esc(u.text)} <span class="lbl">(${u.n} rows)</span></label><select data-alias="${esc(u.key)}"><option value="">Skip</option>${topicOptions(S.aliases[u.key]||'')}</select></div>`).join('')}${P.unk.length>40?`<p class="note">${P.unk.length-40} more labels; assign these first and re-check.</p>`:''}`:''}
    ${P.top.length?`<p class="note">Matched to: ${P.top.slice(0,8).map(x=>`${esc(T[x[0]].name)} (${x[1]})`).join(', ')}${P.top.length>8?'…':''}</p>`:''}
    <div class="btns" style="margin-top:12px"><button class="btn" data-a="doImport" data-kind="${kind}"${P.matched?'':' disabled'}>Import ${P.matched} row${P.matched===1?'':'s'}</button><button class="btn ghost" data-a="resetImport" data-kind="${kind}">Different file</button></div>`}
  $('#sheet').innerHTML=h}
function setupImport(st,raw,name){if(!raw.rows.length)throw new Error('That file has no rows.');st.raw=raw.rows;st.name=name;st.hasHeader=!raw.headerless;st.tagsCol=raw.tagsCol;applyHeader(st);st.err=''}
function applyHeader(st){const kind=sheet.arg,F2=kind==='anki'?AFIELDS:QFIELDS,w=Math.max(...st.raw.slice(0,50).map(r=>r.length));
  st.header=st.hasHeader?st.raw[0].map(String).concat(Array(Math.max(0,w-st.raw[0].length)).fill('')):[...Array(w)].map((_,i)=>'Column '+(i+1));st.rows=st.hasHeader?st.raw.slice(1):st.raw;st.map={};
  if(st.hasHeader){const order=kind==='anki'?F2.map(f=>f[0]):['date','topic','subject','total','correct','qid','flag','result'];
    order.forEach(k=>{const re=F2.find(f=>f[0]===k)[2];if(k==='result'&&st.map.total!=null&&st.map.correct!=null)return;
      const i=st.header.findIndex((c,j)=>re.test(c)&&!Object.values(st.map).includes(j)&&!(k==='result'&&st.rows.slice(0,20).some(r=>num(r[j])>1)));if(i>=0)st.map[k]=i});
    if(kind!=='anki'&&st.map.topic==null){const re=F2.find(f=>f[0]==='subject')[2];const i=st.header.findIndex((c,j)=>re.test(c)&&!Object.values(st.map).includes(j));if(i>=0)st.map.topic=i}}
  else if(kind==='anki'&&st.tagsCol!=null)st.map.tags=st.tagsCol;else if(kind==='anki'){const i=st.rows[0]?st.rows[0].findIndex(c=>/::|#\w/.test(c)):-1;st.map.tags=i>=0?i:st.header.length-1}}
function importPreview(kind){const st=sheet.state,m=st.map,g=(r,k)=>m[k]!=null?String(r[m[k]]??'').trim():'';
  const out={used:0,matched:0,unk:[],top:[],items:[],dupes:0,err:''},unk={},top={};
  if(kind==='anki'){if(m.tags==null&&m.deck==null){out.err='Choose the Tags column (or Deck).';return out}}
  else{if(m.topic==null&&m.subject==null){out.err='Choose a Topic or Subject column so rows can be matched to topics.';return out}if(m.result==null&&!(m.total!=null&&m.correct!=null)){out.err='Choose a Result column, or both Total and Correct columns.';return out}}
  st.rows.forEach(r=>{const text=kind==='anki'?[g(r,'tags').replace(/::|_/g,' '),g(r,'deck').replace(/::|_/g,' ')].join(' '):[g(r,'topic'),g(r,'subject')].join(' ');
    let item;if(kind==='anki'){item={ivl:num(g(r,'interval')),lapses:num(g(r,'lapses')),reviews:num(g(r,'reviews')),queue:g(r,'queue')}}
    else{const d=m.date!=null?toDate(g(r,'date')):today();if(!d)return;let n,c;if(!(m.total!=null&&m.correct!=null)){const v=g(r,'result');if(isYes(v)){n=1;c=1}else if(isNo(v)){n=1;c=0}else return}else{n=num(g(r,'total'));c=num(g(r,'correct'));if(!(n>0)||c==null||c<0||c>n)return}
      item={d,n,c,qid:g(r,'qid'),flag:g(r,'flag')&&isYes(g(r,'flag'))?1:0};if(item.qid&&S.seenQ[kind+'|'+item.qid+'|'+d]){out.dupes++;return}}
    out.used++;let tid=null;if(kind==='anki'){const parts=g(r,'tags').split(/\s+/).filter(Boolean);for(const p of parts){tid=matchTopic(p.replace(/::|_/g,' '));if(tid)break}if(!tid)tid=matchTopic(text)}else tid=matchTopic(text);
    if(tid){out.matched++;top[tid]=(top[tid]||0)+1;out.items.push({...item,t:tid})}else{const key=normKey(text)||'(blank)';if(!unk[key])unk[key]={key,text:text.trim().slice(0,80)||'(blank)',n:0};unk[key].n++}});
  out.unk=Object.values(unk).sort((a,b)=>b.n-a.n);out.top=Object.entries(top).sort((a,b)=>b[1]-a[1]);return out}
function doImport(kind){const P=importPreview(kind),batch=uid();if(!P.items.length)return toast('Nothing matched to import.');
  if(kind==='anki'){const agg2={};P.items.forEach(x=>{const a=agg2[x.t]||(agg2[x.t]={cards:0,mature:0,suspended:0,reviews:0,lapses:0,hasRev:false});a.cards++;if(x.ivl>=21)a.mature++;if(/^-1$|susp/i.test(x.queue))a.suspended++;if(x.reviews!=null){a.reviews+=x.reviews;a.hasRev=true}if(x.lapses!=null)a.lapses+=x.lapses});
    Object.entries(agg2).forEach(([t,a])=>{S.anki[t]={cards:a.cards,mature:a.mature,suspended:a.suspended,reviews:a.hasRev?a.reviews:0,ret:a.hasRev&&a.reviews?Math.max(0,+(1-a.lapses/a.reviews).toFixed(2)):(S.anki[t]?S.anki[t].ret:null),src:'import',d:today()}});
    toast(`Mapped cards to ${Object.keys(agg2).length} topics`)}
  else{const g={};P.items.forEach(x=>{const k=x.t+'|'+x.d;const r=g[k]||(g[k]={id:uid(),t:x.t,src:kind,d:x.d,n:0,c:0,flag:0,qids:[],tags:{},imp:batch});r.n+=x.n;r.c+=x.c;r.flag+=x.flag;if(x.qid){r.qids.push({q:x.qid,ok:x.c===x.n});S.seenQ[kind+'|'+x.qid+'|'+x.d]=1}});
    const recs=Object.values(g);recs.forEach(r=>{if(!r.qids.length)delete r.qids});S.records.push(...recs);S.lastImport={batch,kind,n:recs.length,d:today()};toast(`Imported ${P.matched} rows into ${recs.length} topic sessions`)}
  closeSheet();refresh()}

/* ---------- UWorld paste: copy a test's Subjects table (or type "Category total correct" lines) ---------- */
const UW_SUBJ=new Set(['biology','biochemistry','general chemistry','organic chemistry','physics','psychology','sociology','behavioral sciences','critical analysis and reasoning skills','cars']);
const uwKey=s=>String(s||'').toLowerCase().replace(/&/g,' and ').replace(/[^a-z]+/g,' ').replace(/\s+/g,' ').trim();
const ux=(sid,list)=>list.split(' ').map(t=>sid+'.'+t);
const UW_MAP={
  'molecular biology':ux('bb.molecular-biology-and-genetics','dna-replication transcription-and-rna-processing translation gene-regulation mutations-and-dna-repair'),
  'genetics and evolution':ux('bb.molecular-biology-and-genetics','mendelian-genetics meiosis-and-genetic-variation evolution-and-population-genetics'),
  'cell biology':ux('bb.cell-biology','membranes-and-transport organelles-and-cytoskeleton cell-cycle-and-cancer cell-signaling tissues-and-stem-cells'),
  'cellular biology':ux('bb.cell-biology','membranes-and-transport organelles-and-cytoskeleton cell-cycle-and-cancer cell-signaling tissues-and-stem-cells'),
  'microbiology':ux('bb.cell-biology','prokaryotes-and-viruses'),
  'circulation and respiration':ux('bb.organ-systems','cardiovascular-system respiratory-system'),
  'skin and immune systems':ux('bb.organ-systems','immune-and-lymphatic-systems integumentary-system'),
  'endocrine and nervous systems':ux('bb.organ-systems','nervous-system endocrine-system'),
  'digestion and excretion':ux('bb.organ-systems','digestive-system renal-system'),
  'muscle and skeletal systems':ux('bb.organ-systems','musculoskeletal-system'),
  'reproduction':ux('bb.organ-systems','reproduction-and-development'),
  'amino acids and proteins':ux('bb.biochemistry','amino-acids protein-structure protein-function-and-analysis'),
  'enzymes':ux('bb.biochemistry','enzymes'),
  'carbohydrates nucleotides and lipids':ux('bb.biochemistry','carbohydrates nucleic-acids lipids'),
  'metabolic reactions':ux('bb.biochemistry','bioenergetics glycolysis-and-gluconeogenesis citric-acid-cycle oxidative-phosphorylation glycogen-and-pentose-phosphate-pathway lipid-and-protein-metabolism metabolic-regulation'),
  'atomic theory and chemical composition':ux('cp.general-chemistry','atomic-structure periodic-trends chemical-bonding stoichiometry'),
  'interactions of chemical substances':ux('cp.general-chemistry','intermolecular-forces kinetics equilibrium'),
  'thermodynamics kinetics and gas laws':ux('cp.general-chemistry','gas-phase thermochemistry kinetics'),
  'solutions and electrochemistry':ux('cp.general-chemistry','solutions acids-and-bases electrochemistry redox-reactions'),
  'introduction to organic chemistry':ux('cp.organic-chemistry','nomenclature-and-functional-groups isomerism-and-stereochemistry reactivity-principles'),
  'functional groups and their reactions':ux('cp.organic-chemistry','substitution-and-elimination alcohols-and-ethers aldehydes-and-ketones carboxylic-acids-and-derivatives amines aromatic-compounds'),
  'separation techniques spectroscopy and analytical methods':ux('cp.organic-chemistry','separation-and-purification spectroscopy'),
  'mechanics and energy':ux('cp.physics','kinematics-and-vectors forces-and-newton-s-laws equilibrium-and-torque work-energy-and-power momentum'),
  'fluids':ux('cp.physics','fluids'),
  'musculoskeletal system':ux('bb.organ-systems','musculoskeletal-system'),
  'identity and social interaction':ux('ps.social-psychology','self-concept-and-identity social-perception-and-bias social-interaction social-influence socialization'),
  'sensation perception and consciousness':ux('ps.psychology','sensation perception attention-and-consciousness psychoactive-drugs-and-addiction'),
  'learning memory and cognition':ux('ps.psychology','learning memory cognition-language-and-intelligence'),
  'motivation emotion attitudes personality and stress':ux('ps.psychology','motivation-and-attitudes emotion personality stress'),
  'psychological disorders and treatment':ux('ps.psychology','psychological-disorders biological-bases-of-behavior'),
  'demographics and social structure':ux('ps.sociology','sociological-theories social-institutions culture demographics social-stratification-and-inequality'),
  'electrostatics and circuits':ux('cp.physics','electrostatics circuits'),
  'light and sound':ux('cp.physics','sound light-and-em-radiation geometric-optics waves-and-periodic-motion'),
  'thermodynamics':ux('cp.physics','thermodynamics'),
  'atomic and nuclear phenomena':ux('cp.physics','atomic-and-nuclear-phenomena'),
};
function uwParse(text){
  const flat=String(text||'').replace(/about:blank(\s*\d+\s*\/\s*\d+)?/gi,' ').replace(/\d{1,3}\s*%\s*Correct\b/gi,' ').replace(/\d{1,2}\/\d{1,2}\/\d{2,4},?\s*\d{1,2}:\d{2}\s*[AP]M/gi,' ').replace(/\b(name|total q|correct q|incorrect q|omitted q)\b/gi,' ').replace(/[ \t\r\n]+/g,' ');
  const re=/([A-Za-z][A-Za-z0-9 ,&'’\/.\-]*?)\s+(\d+)\s+(\d+)\s*\(\s*\d+\s*%\s*\)\s+(\d+)\s*\(\s*\d+\s*%\s*\)(?:\s+(\d+)\s*\(\s*\d+\s*%\s*\))?/g;
  let rows=[],m;while((m=re.exec(flat)))rows.push({name:m[1].replace(/^.*\b(subjects|show|all|correct only|incorrect only|omitted only)\b[\s:]*/i,'').trim(),n:+m[2],c:+m[3]});
  if(!rows.length)String(text||'').split(/\r?\n/).forEach(l=>{const x=l.trim().match(/^(.*?[A-Za-z].*?)[\s,;\t]+(\d+)[\s,;\t]+(\d+)\s*$/);if(x)rows.push({name:x[1].replace(/[,;\t]+$/,'').trim(),n:+x[2],c:+x[3]})});
  rows=rows.filter(r=>r.n>0&&r.c<=r.n);
  // a subject row (e.g. "Biology") is a total of the rows under it: drop it when its subtopics are present
  return rows.filter((r,i)=>{if(!UW_SUBJ.has(uwKey(r.name)))return true;let s=0;for(let j=i+1;j<rows.length&&!UW_SUBJ.has(uwKey(rows[j].name));j++)s+=rows[j].n;return s!==r.n})}
function uwSplit(ids,n,c){ // whole questions only; leftovers go to the topics with the fewest UWorld questions so far
  const seen=t=>S.records.filter(r=>r.t===t&&r.src==='uw').reduce((a,r)=>a+r.n,0);
  const order=ids.map((t,i)=>({t,i,s:seen(t)})).sort((a,b)=>a.s-b.s||a.i-b.i),k=ids.length;
  order.forEach((o,j)=>{o.n=Math.floor(n/k)+(j<n%k?1:0)});const live=order.filter(o=>o.n>0);
  live.forEach(o=>{o.ex=c*o.n/n;o.c=Math.floor(o.ex)});let left=c-live.reduce((a,o)=>a+o.c,0);
  live.slice().sort((a,b)=>(b.ex-b.c)-(a.ex-a.c)).forEach(o=>{if(left>0&&o.c<o.n){o.c++;left--}});
  return live.map(o=>({t:o.t,n:o.n,c:o.c}))}

/* ---------- Add results: one sheet for UWorld, AAMC, Jack Westin, Anki ---------- */
const AAMC_CAT={
  '1A':ux('bb.biochemistry','amino-acids protein-structure protein-function-and-analysis enzymes'),
  '1B':ux('bb.molecular-biology-and-genetics','dna-replication transcription-and-rna-processing translation gene-regulation biotechnology mutations-and-dna-repair'),
  '1C':ux('bb.molecular-biology-and-genetics','mendelian-genetics meiosis-and-genetic-variation evolution-and-population-genetics'),
  '1D':ux('bb.biochemistry','bioenergetics glycolysis-and-gluconeogenesis citric-acid-cycle oxidative-phosphorylation glycogen-and-pentose-phosphate-pathway lipid-and-protein-metabolism metabolic-regulation'),
  '2A':ux('bb.cell-biology','membranes-and-transport organelles-and-cytoskeleton tissues-and-stem-cells'),
  '2B':ux('bb.cell-biology','prokaryotes-and-viruses'),
  '2C':[...ux('bb.cell-biology','cell-cycle-and-cancer'),...ux('bb.organ-systems','reproduction-and-development')],
  '3A':[...ux('bb.organ-systems','nervous-system endocrine-system'),...ux('bb.cell-biology','cell-signaling')],
  '3B':ux('bb.organ-systems','cardiovascular-system respiratory-system immune-and-lymphatic-systems digestive-system renal-system musculoskeletal-system integumentary-system'),
  '4A':ux('cp.physics','kinematics-and-vectors forces-and-newton-s-laws equilibrium-and-torque work-energy-and-power momentum'),
  '4B':[...ux('cp.physics','fluids'),...ux('cp.general-chemistry','gas-phase')],
  '4C':[...ux('cp.physics','electrostatics circuits magnetism'),...ux('cp.general-chemistry','electrochemistry')],
  '4D':[...ux('cp.physics','waves-and-periodic-motion sound light-and-em-radiation geometric-optics'),...ux('cp.organic-chemistry','spectroscopy')],
  '4E':[...ux('cp.general-chemistry','atomic-structure periodic-trends'),...ux('cp.physics','atomic-and-nuclear-phenomena')],
  '5A':ux('cp.general-chemistry','solutions acids-and-bases'),
  '5B':[...ux('cp.general-chemistry','chemical-bonding intermolecular-forces'),...ux('cp.organic-chemistry','isomerism-and-stereochemistry')],
  '5C':ux('cp.organic-chemistry','separation-and-purification'),
  '5D':ux('cp.organic-chemistry','nomenclature-and-functional-groups reactivity-principles substitution-and-elimination alcohols-and-ethers aldehydes-and-ketones carboxylic-acids-and-derivatives amines aromatic-compounds'),
  '5E':[...ux('cp.general-chemistry','thermochemistry kinetics equilibrium phases-and-phase-diagrams'),...ux('cp.physics','thermodynamics')],
  '6A':ux('ps.psychology','sensation perception'),
  '6B':ux('ps.psychology','attention-and-consciousness psychoactive-drugs-and-addiction memory cognition-language-and-intelligence'),
  '6C':ux('ps.psychology','emotion stress'),
  '7A':ux('ps.psychology','biological-bases-of-behavior personality psychological-disorders motivation-and-attitudes'),
  '7B':ux('ps.social-psychology','social-influence socialization'),
  '7C':ux('ps.psychology','learning motivation-and-attitudes'),
  '8A':[...ux('ps.social-psychology','self-concept-and-identity'),...ux('ps.psychology','developmental-psychology')],
  '8B':ux('ps.social-psychology','social-perception-and-bias'),
  '8C':ux('ps.social-psychology','social-interaction'),
  '9A':ux('ps.sociology','sociological-theories social-institutions culture'),
  '9B':ux('ps.sociology','demographics'),
  '10A':ux('ps.sociology','social-stratification-and-inequality'),
  'foundations of comprehension':ux('cars.foundations-of-comprehension','main-idea-and-purpose tone-and-attitude meaning-in-context passage-structure'),
  'reasoning within the text':ux('cars.reasoning-within-the-text','argument-structure evaluating-evidence assumptions-and-implications'),
  'reasoning beyond the text':ux('cars.reasoning-beyond-the-text','applying-to-new-contexts integrating-new-information'),
};
const CATRE=/(?:^|[^A-Za-z0-9])(10A|[1-9][A-E])(?![A-Za-z0-9])/;
function parseResults(text,src){text=String(text||'');
  if(src==='aamc'){const ag={},order=[];text.split(/\r?\n/).forEach(l=>{const m=l.match(CATRE);if(!m)return;const bad=/\bincorrect\b|\bwrong\b|✗|✘|❌/i.test(l),good=!bad&&/\bcorrect\b|\bright\b|✓|✔|✅/i.test(l);if(!bad&&!good)return;
      const k=m[1].toUpperCase();if(!ag[k]){ag[k]={name:k,n:0,c:0};order.push(k)}ag[k].n++;if(good)ag[k].c++});if(order.length)return order.map(k=>ag[k])}
  return uwParse(text)}
function resTopics(name,src){const a=S.aliases[normKey(name)];if(a&&T[a])return [a];
  if(src==='aamc'){const m=String(name).trim().match(/^(10A|[1-9][A-E])\b/i);const v=m?AAMC_CAT[m[1].toUpperCase()]:AAMC_CAT[uwKey(name)];if(v)return v.filter(t=>T[t])}
  else{const m=UW_MAP[uwKey(name)];if(m)return m.filter(t=>T[t])}
  const t=matchTopic(name);return t?[t]:[]}
function uwTopics(name){return resTopics(name,'uw')}
const ADD_TABS=[['uw','UWorld'],['aamc','AAMC'],['jw','Jack Westin'],['anki','Anki']];
function shAdd(src){const st=sheet.state;st.src=st.src||src||S.view.addSrc||'uw';st.d=st.d||today();const s=st.src;
  let h=head('Add results')+`<div class="seg2 wide" role="tablist" style="margin-bottom:12px">${ADD_TABS.map(([k,l])=>`<button class="${k===s?'on':''}" data-a="addTab" data-v="${k}" role="tab" aria-selected="${k===s}">${l}</button>`).join('')}</div>`;
  const date=field('add-d','Date',st.d,'date',`max="${today()}"`);
  if(s==='uw'||s==='aamc'){const rows=st.text?parseResults(st.text,s):[];
    h+=s==='uw'?`<p class="note" style="margin-top:0">Results page › <b>Subjects</b> › tap + on each subject › select the table and copy. Paste below.</p>`
      :`<p class="note" style="margin-top:0">Section Bank / Question Pack review page: select the question list (it shows each question's content category, like 1A or 5D, and whether you got it right) and copy. Or type one line per category: <code>5D 8 6</code>.</p>`;
    h+=`<div class="fgrid">${date}${s==='aamc'?`<div class="field"><label for="add-m">Material (optional)</label><select id="add-m"><option value="">—</option>${S.aamc.map(m=>`<option value="${m.id}"${st.mat===m.id?' selected':''}>${esc(m.name)}</option>`).join('')}</select></div>`:''}</div>
      <textarea id="add-text" placeholder="Paste results here" aria-label="Results">${esc(st.text||'')}</textarea><p class="err">${esc(st.err||'')}</p>`;
    if(st.text&&!rows.length)h+=`<p class="err">${s==='aamc'?'No content categories found. Make sure the copy includes the category codes (1A–10A) and correct/incorrect for each question, or type lines like 5D 8 6.':'No results found. Include the rows with Total Q and Correct Q numbers.'}</p>`;
    if(rows.length){let N=0,C=0,ok=0;h+=`<ul class="log">${rows.map(r=>{const ids=resTopics(r.name,s);N+=r.n;C+=r.c;if(ids.length)ok+=r.n;return `<li><span><b>${esc(r.name)}</b> · ${r.c}/${r.n}<br><span class="note">${ids.length?ids.map(t=>esc(T[t].name)).join(', '):'Not matched: assign it below'}</span></span></li>`}).join('')}</ul>`;
      const unk=rows.filter(r=>!resTopics(r.name,s).length);if(unk.length)h+=`<h3>Assign unmatched</h3>${unk.map(r=>`<div class="field"><label>${esc(r.name)}</label><select data-alias="${esc(normKey(r.name))}"><option value="">Skip</option>${topicOptions('')}</select></div>`).join('')}`;
      h+=`<p class="note">${C}/${N} (${pct(N?C/N:null)}). Categories that cover several topics are split across them in whole questions.</p><div class="btns"><button class="btn" data-a="addSave"${ok?'':' disabled'}>Add ${ok} question${ok===1?'':'s'}</button></div>`}}
  else if(s==='jw'){h+=`<p class="note" style="margin-top:0">From Jack Westin's results screen. Takes about 10 seconds.</p><form class="form" id="jwf"><div class="fgrid">${date}
      <div class="field"><label for="jw-t">Passage type</label><select id="jw-t">${[['hum','Humanities'],['soc','Social sciences'],['mix','Mixed / both'],['sci','Science passage (pick topic)']].map(([k,l])=>`<option value="${k}"${(st.jwt||S.view.jwt||'mix')===k?' selected':''}>${l}</option>`).join('')}</select></div>
      ${field('jw-p','Passages',st.jwp??1,'number','min="1" max="50" inputmode="numeric"')}${field('jw-n','Questions',st.jwn??'','number','min="1" max="300" inputmode="numeric"')}${field('jw-c','Correct',st.jwc??'','number','min="0" max="300" inputmode="numeric"')}${field('jw-min','Minutes (optional)',st.jwmin??'','number','min="0" inputmode="numeric"')}</div>
      <div class="field" id="jw-topic"${(st.jwt||S.view.jwt)==='sci'?'':' hidden'}><label for="jw-tp">Topic</label><select id="jw-tp"><option value="">Choose…</option>${topicOptions(st.jwtp||'')}</select></div>
      <p class="err" id="jwerr"></p><div class="btns"><button class="btn" type="submit">Add</button></div></form>`}
  else{const x=S.ankiDaily.find(a=>a.d===st.d)||{};h+=`<p class="note" style="margin-top:0">AnkiMobile: the deck list shows "Studied N cards… today". Desktop: Stats › Today. Again is optional (it gives a daily retention estimate).</p>
    <form class="form" id="ankqf"><div class="fgrid">${date}${field('aq-r','Cards reviewed',x.reviews??'','number','min="0" inputmode="numeric"')}${field('aq-a','Again (optional)',x.again??'','number','min="0" inputmode="numeric"')}${field('aq-n','New cards (optional)',x.newCards??'','number','min="0" inputmode="numeric"')}</div>
    <p class="err" id="aqerr"></p><div class="btns"><button class="btn" type="submit">Save</button></div></form>
    <p class="note">Topic-level card stats come from <b>AnkiConnect sync</b> in the app on your computer (Practice › Anki). With Google sync on, they show up on your phone automatically.</p>`}
  $('#sheet').innerHTML=h}
function addRecs(src,d,parts,label,mat){const batch=uid(),g={};parts.forEach(p=>{const x=g[p.t]||(g[p.t]={id:uid(),t:p.t,src,d,n:0,c:0,flag:0,tags:{},imp:batch});x.n+=p.n;x.c+=p.c});
  const recs=Object.values(g);if(!recs.length)return 0;S.records.push(...recs);S.lastImport={batch,kind:src,n:recs.length,d:today()};return recs}
function addSave(){const st=sheet.state,s=st.src,d=st.d,rows=parseResults(st.text,s);
  if(!isDate(d)||d>today()){st.err='Pick a date that isn\'t in the future.';return renderSheet()}
  const sig=(s==='uw'?'uwpaste|':'aamcpaste|')+d+'|'+rows.map(r=>uwKey(r.name)+':'+r.n+':'+r.c).sort().join(',');
  if(S.seenQ[sig]){st.err='Already added for that date. Use Undo last import first to redo it.';return renderSheet()}
  const parts=[];rows.forEach(r=>{const ids=resTopics(r.name,s);if(ids.length)parts.push(...uwSplit(ids,r.n,r.c))});
  const recs=addRecs(s==='aamc'?'aamc':'uw',d,parts);if(!recs)return;S.seenQ[sig]=1;
  const n=recs.reduce((a,r)=>a+r.n,0),c=recs.reduce((a,r)=>a+r.c,0);
  if(s==='aamc'&&st.mat){const m=S.aamc.find(x=>x.id===st.mat);if(m){m.done=(+m.done||0)+n;m.correct=(+m.correct||0)+c}}
  S.view.addSrc=s;closeSheet();refresh();toast(`Added ${c}/${n} across ${recs.length} topics`)}
function shUwPaste(){sheet.state.src='uw';shAdd('uw')}

/* ---------- Sync between devices through the same Google Apps Script (additions, edits, deletions of results) ---------- */
const SYNC_SET=['uwBank','goalQ','goalNew','goalJW','goalMin','hoursDay','daysWeek','target','testDate','latest','ankiDecks'];
const SY={busy:false,err:'',at:0,timer:null,ok:null};
function syncOn(){return !!(S.settings.gcalUrl&&S.settings.gcalKey)}
function syncItems(){const o={};
  S.records.forEach(r=>{if(!r.s&&r.src!=='toll')o['r:'+r.id]=r});S.exams.forEach(x=>{if(!x.s)o['e:'+x.id]=x});
  Object.entries(S.anki).forEach(([t,a])=>{if(a&&!a.s)o['a:'+t]=a});S.ankiDaily.forEach(x=>{if(!x.s)o['d:'+x.d]=x});
  if(S.ankiDeck&&Object.keys(S.ankiDeck).length)o['k:deck']=S.ankiDeck;
  S.aamc.forEach(m=>{if(m.done!==''||m.total!==''||m.correct!=='')o['m:'+m.name]={name:m.name,done:m.done,total:m.total,correct:m.correct}});
  Object.entries(S.self).forEach(([t,v])=>{o['s:'+t]=v});SYNC_SET.forEach(k=>{o['g:'+k]=S.settings[k]});Object.entries(S.aliases).forEach(([k,v])=>{o['l:'+k]=v});Object.keys(S.seenQ).forEach(k=>{o['q:'+k]=1});return o}
/* Scroll Toll (/toll/) sends one text per day and device: "code n c r|…" = topic, first tries, correct first tries, repeats.
   Only Scroll Toll writes these; the tracker shows them as src 'toll' and never sends them back. */
const tollCode=id=>{let h=2166136261;for(let i=0;i<id.length;i++)h=Math.imul(h^id.charCodeAt(i),16777619);return (h>>>0).toString(36).slice(-5)};
const TOLL=Object.fromEntries(TOPICS.map(t=>[tollCode(t.id),t.id]));
function tollDay(id,v){const imp='toll:'+id,d=String(id).slice(0,10);S.records=S.records.filter(r=>r.imp!==imp);if(!isDate(d))return;
  String(v||'').split('|').forEach(s=>{const [code,...x]=s.split(' '),[n,c,rp]=x.map(Number),t=TOLL[code];
    if(t&&[n,c,rp].every(q=>Number.isInteger(q)&&q>=0&&q<1e4)&&c<=n&&n+rp>0)S.records.push({id:imp+':'+code,t,src:'toll',d,n,c,rp,flag:0,tags:{},imp})})}
function applyItem(k,v){const i=k.indexOf(':'),p=k.slice(0,i),id=k.slice(i+1);
  if(p==='r'){if(!v||!T[v.t])return;const j=S.records.findIndex(r=>r.id===id);if(j>=0)S.records[j]=v;else S.records.push(v)}
  else if(p==='e'){const j=S.exams.findIndex(x=>x.id===id);if(j>=0)S.exams[j]=v;else S.exams.push(v)}
  else if(p==='a'){if(T[id])S.anki[id]=v}else if(p==='d'){S.ankiDaily=S.ankiDaily.filter(x=>x.d!==id);S.ankiDaily.push(v)}
  else if(p==='k')S.ankiDeck=v;else if(p==='m'){if(!v||(v.done===''&&v.total===''&&v.correct===''))return;const m=S.aamc.find(x=>x.name===id);if(m)Object.assign(m,{done:v.done,total:v.total,correct:v.correct});else S.aamc.push({id:uid(),...v})}
  else if(p==='s'){if(T[id])S.self[id]=v}else if(p==='g'){if(SYNC_SET.includes(id))S.settings[id]=v}else if(p==='x')tollDay(id,v);else if(p==='l')S.aliases[id]=v;else if(p==='q')S.seenQ[id]=1}
function removeItem(k){const i=k.indexOf(':'),p=k.slice(0,i),id=k.slice(i+1);
  if(p==='r')S.records=S.records.filter(r=>r.id!==id);else if(p==='e')S.exams=S.exams.filter(x=>x.id!==id);else if(p==='x')tollDay(id,'');else if(p==='a')delete S.anki[id];else if(p==='d')S.ankiDaily=S.ankiDaily.filter(x=>x.d!==id)}
const sUrl=extra=>{const u=S.settings.gcalUrl;return u+(u.includes('?')?'&':'?')+'key='+encodeURIComponent(S.settings.gcalKey)+extra};
async function syncNow(manual){if(!syncOn()||SY.busy||!navigator.onLine&&!manual)return;if(storedAt()>(S.savedAt||0))await reloadState();if(document.visibilityState==='hidden'&&!manual)return;SY.busy=true;const Y=S.sync;
  try{// pull first so we don't send back what we just received
    const r=await fetch(sUrl('&action=pull&dev='+encodeURIComponent(Y.dev)+'&since='+Y.since));const t=await r.text();let j;try{j=JSON.parse(t)}catch(e){throw new Error('OLD')}
    if(j.error)throw new Error(/date range|wrong/i.test(j.error)&&!/phrase/i.test(j.error)?'OLD':j.error);
    let got=0;(j.batches||[]).forEach(b=>{Object.entries(b.set||{}).forEach(([k,v])=>{applyItem(k,v);Y.sig[k]=JSON.stringify(v);got++});(b.del||[]).forEach(k=>{removeItem(k);delete Y.sig[k];got++})});
    if(j.now)Y.since=j.now;
    if(!Y.toll){// first sync with this version: an older version may already have skipped past Scroll Toll days
      const q=await(await fetch(sUrl('&action=pull&dev='+encodeURIComponent(Y.dev)+'&since=0'))).json();if(q.error)throw new Error(q.error);
      (q.batches||[]).forEach(b=>Object.entries(b.set||{}).forEach(([k,v])=>{if(k.startsWith('x:'))applyItem(k,v)}));Y.toll=1}
    const cur=syncItems(),set={},del=[];Object.entries(cur).forEach(([k,v])=>{const s=JSON.stringify(v);if(Y.sig[k]!==s)set[k]=v});
    Object.keys(Y.sig).forEach(k=>{if(/^[rea]:/.test(k)&&!(k in cur))del.push(k)});
    if(Object.keys(set).length||del.length){const pr=await fetch(sUrl(''),{method:'POST',body:JSON.stringify({key:S.settings.gcalKey,dev:Y.dev,set,del})});const pj=JSON.parse(await pr.text());if(pj.error)throw new Error(pj.error);
      Object.entries(set).forEach(([k,v])=>{Y.sig[k]=JSON.stringify(v)});del.forEach(k=>delete Y.sig[k]);SY.sent=Object.keys(set).length+del.length}
    SY.err='';SY.ok=true;SY.at=Date.now();Y.at=SY.at;save();const sent=SY.sent||0;SY.sent=0;if(got){render();if(sheet)renderSheet();toast(`Synced ${got} change${got===1?'':'s'} from your other device`)}else if(manual)toast(sent?`Sent ${sent} item${sent===1?'':'s'} to your other devices`:'Up to date');if(!got)render()}
  catch(e){SY.ok=false;SY.err=e.message==='OLD'?'Your Google script needs the sync update (see Settings › Sync).':/fetch|network|load/i.test(e.message)?'Offline: will sync when you\'re back online.':e.message;if(manual)toast(SY.err)}
  finally{SY.busy=false;const el=$('#savestate');if(el&&syncOn())el.textContent=SY.ok?'· synced':SY.ok===false?'· not synced':el.textContent;if(sheet&&sheet.mode==='settings')renderSheet()}}
function syncSoon(){if(!syncOn())return;clearTimeout(SY.timer);SY.timer=setTimeout(()=>syncNow(false),4000)}

/* ---------- UWorld PDF import: pick saved results PDFs; date comes from the filename (e.g. "30 Chem Phys 11.10.26.pdf") ---------- */
let PDFJS=null;async function pdfLib(){if(!PDFJS){PDFJS=await import('./lib/pdf.min.mjs');PDFJS.GlobalWorkerOptions.workerSrc='./lib/pdf.worker.min.mjs'}return PDFJS}
async function pdfText(file){const lib=await pdfLib(),doc=await lib.getDocument({data:new Uint8Array(await file.arrayBuffer())}).promise;let t='';
  for(let i=1;i<=doc.numPages;i++){const c=await (await doc.getPage(i)).getTextContent();t+=c.items.map(it=>it.str+(it.hasEOL?'\n':' ')).join('')+'\n'}return t}
function fileDate(name){const m=String(name).match(/(\d{1,2})[.\-_ ](\d{1,2})[.\-_ ](\d{2,4})(?!\d)/);if(!m)return '';let [_,mo,da,y]=m;y=y.length===2?'20'+y:y;const d=`${y}-${mo.padStart(2,'0')}-${da.padStart(2,'0')}`;return isDate(d)&&d<=today()?d:''}
const uwSig=(d,rows)=>'uwpaste|'+d+'|'+rows.map(r=>uwKey(r.name)+':'+r.n+':'+r.c).sort().join(',');
function uwOld(through){return S.records.filter(r=>r.src==='uw'&&!r.pdf&&r.d<=through)}
function shUwPdf(){const st=sheet.state,F=st.files||[];
  let h=head('UWorld PDFs')+`<h2 class="tt">Import UWorld PDFs</h2><p class="note" style="margin-top:0">On a computer: on a block's results page, print › Save as PDF, named with the date (like <code>30 Chem Phys 12.08.26.pdf</code>). Then pick one or many PDFs here. Blocks already in the app are skipped automatically.</p>
  <label class="btn" style="display:inline-flex">Choose PDFs<input type="file" id="pdffile" accept="application/pdf,.pdf" multiple hidden></label>
  <p class="err">${esc(st.err||'')}</p>${st.msg?`<p class="note">${esc(st.msg)}</p>`:''}`;
  if(F.length){let N=0,C=0,ok=0,unk=new Set();
    h+=`<ul class="log">${F.map((f,i)=>{const dup=f.d&&S.seenQ[uwSig(f.d,f.rows)];f.rows.forEach(r=>{if(!resTopics(r.name,'uw').length)unk.add(r.name)});const n=f.rows.reduce((a,r)=>a+r.n,0),c=f.rows.reduce((a,r)=>a+r.c,0);
      const use=!dup&&f.d&&f.rows.length;if(use){N+=n;C+=c;ok++}
      return `<li><span><b>${esc(f.name)}</b><br><span class="note">${f.rows.length?`${c}/${n} · ${f.rows.length} categories`:'No results table found'}${dup?' · already in the app':''}</span></span><input type="date" data-pdfd="${i}" value="${f.d||''}" max="${today()}" aria-label="Date for ${esc(f.name)}" style="width:150px"></li>`}).join('')}</ul>`;
    if(unk.size)h+=`<h3>Assign unmatched categories</h3>${[...unk].map(nm=>`<div class="field"><label>${esc(nm)}</label><select data-alias="${esc(normKey(nm))}"><option value="">Skip</option>${topicOptions('')}</select></div>`).join('')}`;
    const lastD=F.map(f=>f.d).filter(Boolean).sort().pop(),old=lastD?uwOld(lastD):[],oldN=old.reduce((a,r)=>a+r.n,0);
    if(old.length)h+=`<label class="ck" style="margin-top:10px"><input type="checkbox" id="pdfrep"${st.rep?' checked':''}> <span>These files are my full UWorld history through ${fmt(lastD)}. Replace the ${oldN} UWorld questions already logged up to that date (earlier estimates and manual entries).</span></label>`;
    if(F.some(f=>!f.d))h+='<p class="err">Set a date for files without one in the name.</p>';
    h+=`<p class="note">${ok} block${ok===1?'':'s'} to add: ${C}/${N} (${pct(N?C/N:null)}).</p><div class="btns"><button class="btn" data-a="pdfSave"${ok?'':' disabled'}>Add ${ok} block${ok===1?'':'s'}</button></div>`}
  $('#sheet').innerHTML=h}
function pdfSave(){const st=sheet.state,F=(st.files||[]).filter(f=>f.d&&f.rows.length&&!S.seenQ[uwSig(f.d,f.rows)]);if(!F.length)return;
  const lastD=F.map(f=>f.d).sort().pop();let removed=0;if(st.rep){const old=new Set(uwOld(lastD).map(r=>r.id));removed=old.size;S.records=S.records.filter(r=>!old.has(r.id))}
  const batch=uid();let n=0,c=0,k=0;F.sort((a,b)=>a.d<b.d?-1:1).forEach(f=>{const g={};f.rows.forEach(r=>{const ids=resTopics(r.name,'uw');if(!ids.length)return;uwSplit(ids,r.n,r.c).forEach(p=>{const x=g[p.t]||(g[p.t]={id:uid(),t:p.t,src:'uw',d:f.d,n:0,c:0,flag:0,tags:{},imp:batch,pdf:1});x.n+=p.n;x.c+=p.c})});
    const recs=Object.values(g);S.records.push(...recs);recs.forEach(r=>{n+=r.n;c+=r.c;k++});S.seenQ[uwSig(f.d,f.rows)]=1});
  if(!removed)S.lastImport={batch,kind:'uw',n:k,d:today()};else{S.lastImport=null;S.view.uwRepDone=1}
  closeSheet();refresh();toast(`Added ${F.length} block${F.length===1?'':'s'} (${c}/${n})${removed?`, replaced ${removed} older entries`:''}`)}

/* ---------- Update file: a .json Claude prepares from the MCAT Stats folder (records, exams, optional replace rule) ---------- */
function shPack(){const st=sheet.state,P=st.pack;let h=head('Update file')+`<h2 class="tt">Import an update file</h2><p class="note" style="margin-top:0">For files Claude prepares from your MCAT Stats folder (they end in <code>.mcat-update.json</code>). Anything already in the app is skipped.</p>
  <label class="btn" style="display:inline-flex">Choose file<input type="file" id="packfile" accept=".json,application/json" hidden></label><p class="err">${esc(st.err||'')}</p>`;
  if(P){const nr=(P.records||[]).filter(r=>!S.records.some(x=>x.id===r.id)&&T[r.t]&&!(r.qk&&S.seenQ[r.qk])),ne=(P.exams||[]).filter(e=>!S.exams.some(x=>x.id===e.id)),old=P.replaceUw?uwOld(P.replaceUw).filter(r=>!(P.records||[]).some(x=>x.id===r.id)):[];
    h+=`${P.note?`<p>${esc(P.note)}</p>`:''}<ul class="log"><li><span><b>${nr.length}</b> topic records to add (${nr.reduce((a,r)=>a+r.c,0)}/${nr.reduce((a,r)=>a+r.n,0)} questions)</span></li>
      ${ne.map(e=>`<li><span><b>${esc(e.name)}</b> · ${fmt(e.d)} · ${e.total} (${e.cp}/${e.cars}/${e.bb}/${e.ps})</span></li>`).join('')}
      ${old.length?`<li><span>Replaces <b>${old.reduce((a,r)=>a+r.n,0)}</b> older UWorld questions logged through ${fmt(P.replaceUw)} (the earlier estimate and manual entries), so nothing is counted twice.</span></li>`:''}</ul>
      <div class="btns"><button class="btn" data-a="packSave"${nr.length||ne.length||old.length?'':' disabled'}>Import</button></div>`}
  $('#sheet').innerHTML=h}
function packSave(){const P=sheet.state.pack;if(!P)return;const ids=new Set((P.records||[]).map(r=>r.id));
  if(P.replaceUw){const old=new Set(uwOld(P.replaceUw).filter(r=>!ids.has(r.id)).map(r=>r.id));S.records=S.records.filter(r=>!old.has(r.id))}
  let n=0;(P.records||[]).forEach(r=>{if(T[r.t]&&!S.records.some(x=>x.id===r.id)&&!(r.qk&&S.seenQ[r.qk])){const{qk,...x}=r;S.records.push({flag:0,tags:{},...x});if(qk)S.seenQ[qk]=1;n++}});
  (P.exams||[]).forEach(e=>{if(!S.exams.some(x=>x.id===e.id))S.exams.push(e)});(P.seen||[]).forEach(k=>{S.seenQ[k]=1});S.lastImport=null;
  closeSheet();refresh();toast(`Update imported: ${n} records${(P.exams||[]).length?`, ${(P.exams||[]).length} exam`:''}`)}

/* ---------- Game layer: XP, ranks, pulse (streak), daily rounds, badges. Everything is derived from synced data. ---------- */
const RANKS=[['Pre-med',0],['Applicant',600],['Interviewee',1500],['MS1',3000],['MS2',5000],['MS3',7500],['MS4',10500],['Intern',14000],['Resident',18500],['Chief resident',24000],['Fellow',31000],['Attending',40000]];
const GOALS=()=>({q:num(S.settings.goalQ)||30,nw:num(S.settings.goalNew)||75,jw:num(S.settings.goalJW)||1,min:num(S.settings.goalMin)||((num(S.settings.hoursDay)||0)*60)||120});
function dayStats(){const D={},g=d=>D[d]||(D[d]={q:0,c:0,aq:0,jw:0,jwq:0,rev:0,nw:0,min:0,fl:0,xp:0});
  S.records.forEach(r=>{if(r.s)return;const x=g(r.d);if(r.src==='other'&&String(r.t).startsWith('cars.')){x.jwq+=r.n}else if(r.src==='aamc')x.aq+=r.n;const n=r.n+(+r.rp||0);x.q+=n;x.rp=(x.rp||0)+n-r.n;x.c+=r.c;x.xp+=(r.src==='aamc'?2:1)*(2*n+r.c)});
  // Jack Westin passages: logged sessions carry the passage count in the title; otherwise ~5 questions per passage
  const pp={};S.records.forEach(r=>{if(r.src==='other'&&String(r.t).startsWith('cars.')){const k=r.imp||r.id;if(!pp[k])pp[k]={d:r.d,n:0,p:0};pp[k].n+=r.n;pp[k].p=Math.max(pp[k].p,+r.pp||0)}});Object.values(pp).forEach(b=>{g(b.d).jw+=b.p||Math.max(1,Math.round(b.n/5))});
  S.ankiDaily.forEach(a=>{if(a.s)return;const x=g(a.d);x.rev+=+a.reviews||0;x.nw+=+a.newCards||0;x.xp+=Math.round((+a.reviews||0)/4+(+a.newCards||0)/2)});
  S.sessions.forEach(s=>{if(!s.done)return;const x=g(s.d),m=+s.actual||+s.min||0;x.min+=m;x.xp+=Math.round(m/6)});
  Object.entries(S.gcache||{}).forEach(([,w])=>(w.events||[]).forEach(e=>{if(!S.gdone[gKey(e)]||!isStudy(e))return;const x=g(evDate(e.start,e.allDay)),m=evMin(e);x.min+=m;x.xp+=Math.round(m/6)}));
  S.exams.forEach(e=>{if(e.s)return;const x=g(e.d);x.fl++;x.xp+=250});
  const G=GOALS();Object.values(D).forEach(x=>{x.done=[x.q>=G.q,x.nw>=G.nw,x.jw>=G.jw,x.min>=G.min];if(x.done.every(Boolean))x.xp+=50});return D}
const active=x=>x&&(x.q||x.rev||x.min||x.fl);
function pulse(D){ // consecutive active days; one missed day per 7 is forgiven (shift work); today counts once you log something
  let n=0,rest=[],d=today();if(!active(D[d]))d=addDays(d,-1);
  for(let k=0;k<400;k++){if(active(D[d])){n++;d=addDays(d,-1);continue}
    const prev=addDays(d,-1);if(active(D[prev])&&!rest.some(r=>dayDiff(d,r)<7)){rest.push(d);d=prev;continue}break}
  return {n,alive:active(D[today()]),rest:rest.length}}
function rankOf(xp){let i=0;RANKS.forEach((r,j)=>{if(xp>=r[1])i=j});const cur=RANKS[i],nx=RANKS[i+1];return {i,name:cur[0],at:cur[1],next:nx?nx[0]:null,to:nx?nx[1]:null,p:nx?(xp-cur[1])/(nx[1]-cur[1]):1}}
function badges(D,P){const days=Object.keys(D).sort(),tot=days.reduce((a,d)=>({q:a.q+D[d].q,rev:a.rev+D[d].rev,jwq:a.jwq+D[d].jwq}),{q:0,rev:0,jwq:0});
  const M=all(),lv=Object.values(M),best=Math.max(0,...days.map(d=>D[d].nw)),bestDay=Math.max(0,...days.map(d=>D[d].q-(D[d].rp||0)>=20?D[d].c/(D[d].q-(D[d].rp||0)):0));
  const ex=S.exams.filter(e=>!e.s).sort((a,b)=>a.d<b.d?-1:1),pr=ex.some((e,i)=>i>0&&e.total>Math.max(...ex.slice(0,i).map(x=>x.total)));
  const retDay=S.ankiDaily.some(a=>+a.reviews>=100&&a.again!==''&&(1-a.again/a.reviews)>=.9);
  const B=(id,name,how,v,goal)=>({id,name,how,got:v>=goal,p:Math.min(1,v/goal),v,goal});
  return [B('q100','Hundred club','Answer 100 practice questions',tot.q,100),B('q500','Question machine','Answer 500 practice questions',tot.q,500),B('q1000','Four-digit grind','Answer 1,000 practice questions',tot.q,1000),
    B('p7','Steady pulse','Keep your pulse going 7 days',P.n,7),B('p30','Iron pulse','Keep your pulse going 30 days',P.n,30),
    B('new75','Daily 75','Learn 75 new Anki cards in a day',best,75),B('rev5k','Spaced out','Do 5,000 Anki reviews',tot.rev,5000),B('ret90','Sharp recall','90%+ Anki retention on a 100-review day',retDay?1:0,1),
    B('blk80','Clean block','Score 80%+ on a day with 20+ questions',Math.round(bestDay*100),80),B('jw100','CARS regular','Answer 100 Jack Westin questions',tot.jwq,100),
    B('fl1','Full send','Take a full-length exam',ex.length,1),B('pr','New high','Beat your best full-length score',pr?1:0,1),
    B('prof10','Solid ground','Reach Proficient on 10 topics',lv.filter(s=>s.lvl>=4).length,10),B('mast1','Mastered','Master your first topic',lv.filter(s=>s.lvl>=5).length,1)]}
function ring(p,col,label,val,goal){const r=26,c=2*Math.PI*r,o=c*(1-Math.min(1,p));return `<div class="rnd${p>=1?' ok':''}"><svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="${r}" class="rbg"/><circle cx="32" cy="32" r="${r}" class="rfg" style="stroke:${col};stroke-dasharray:${c.toFixed(1)};stroke-dashoffset:${o.toFixed(1)}"/></svg><b>${p>=1?'✓':val}</b><span>${label}</span><small>${p>=1?'done':`of ${goal}`}</small></div>`}
function ecg(D){const W=320,H=92,days=[...Array(7)].map((_,k)=>addDays(today(),k-6)),mx=Math.max(80,...days.map(d=>(D[d]||{}).xp||0)),seg=W/7;let path=`M0 ${H-26}`;
  days.forEach((d,i)=>{const x0=i*seg,xp=(D[d]||{}).xp||0,h=xp?Math.max(10,(xp/mx)*(H-36)):0,base=H-26,m=x0+seg/2;
    path+=` L${(m-12).toFixed(1)} ${base} L${(m-7).toFixed(1)} ${base+ (h?5:0)} L${(m-2).toFixed(1)} ${(base-h).toFixed(1)} L${(m+4).toFixed(1)} ${base+(h?8:0)} L${(m+8).toFixed(1)} ${base} L${(x0+seg).toFixed(1)} ${base}`});
  return `<svg class="ecg" viewBox="0 0 ${W} ${H}" role="img" aria-label="XP over the last 7 days: ${days.map(d=>fmtW(d)+' '+((D[d]||{}).xp||0)).join(', ')}"><path d="${path}"/>${days.map((d,i)=>`<text x="${(i*seg+seg/2).toFixed(1)}" y="${H-4}" class="${d===today()?'td':''}">${d===today()?'Today':fmtW(d).slice(0,2)}</text>`).join('')}</svg>`}
function gameHTML(){const D=dayStats(),P=pulse(D),xp=Object.values(D).reduce((a,x)=>a+x.xp,0),R=rankOf(xp),T0=D[today()]||{q:0,nw:0,jw:0,min:0,xp:0,done:[]},G=GOALS(),Bs=badges(D,P),got=Bs.filter(b=>b.got),next=Bs.filter(b=>!b.got).sort((a,b)=>b.p-a.p);
  const allDone=(T0.done||[]).length&&T0.done.every(Boolean);
  return `<section class="hero" aria-label="Your rank">
    <div class="rk"><div class="rkb" aria-hidden="true">${R.i+1}</div><div><div class="rkn">${R.name}</div><div class="rkx">${xp.toLocaleString()} XP${R.next?` · ${(R.to-xp).toLocaleString()} to ${R.next}`:' · top rank'}</div></div>
      <div class="pl${P.alive?'':' dim'}" title="Pulse: days in a row you've studied"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-7.5-4.6-9.4-9.3C1.2 8.2 3.4 4.5 7 4.5c2 0 3.6 1.1 5 2.9 1.4-1.8 3-2.9 5-2.9 3.6 0 5.8 3.7 4.4 7.2C19.5 16.4 12 21 12 21z"/></svg><b>${P.n}</b><span>day pulse</span></div></div>
    <div class="xpbar" role="progressbar" aria-valuenow="${Math.round(R.p*100)}" aria-valuemin="0" aria-valuemax="100" aria-label="Progress to ${R.next||'top rank'}"><i style="width:${(R.p*100).toFixed(1)}%"></i></div>
    ${ecg(D)}
    <p class="hint">${P.alive?`${T0.xp} XP today. Pulse is going.`:P.n?`Log anything today to keep your ${P.n}-day pulse.`:'Log a block, Anki reviews or a passage to start your pulse.'}${P.rest?' One rest day a week never breaks it.':''}</p></section>
  <section class="card rounds" aria-label="Today's rounds"><div class="hd"><h2>Today's rounds</h2><span class="note">${allDone?'All done: +50 XP':'+50 XP for all four'}</span></div>
    <div class="rgrid">${ring(T0.q/G.q,'var(--g-uw)','Questions',T0.q,G.q)}${ring(T0.nw/G.nw,'var(--g-anki)','New cards',T0.nw,G.nw)}${ring(T0.jw/G.jw,'var(--g-jw)','Passages',T0.jw,G.jw)}${ring(T0.min/G.min,'var(--g-min)','Study min',T0.min,G.min)}</div>
    <button class="linkbtn" data-a="goals">Change targets</button></section>
  <div class="addbar">${ADD_TABS.map(([k,l])=>`<button class="btn${k==='uw'?'':' ghost'}" data-a="addOpen" data-v="${k}">+ ${l}</button>`).join('')}</div>
  <section class="card" aria-label="Badges"><div class="hd"><h2>Badges</h2><span class="note">${got.length} of ${Bs.length}</span></div>
    <div class="bdg">${[...got.slice(-4).reverse(),...next.slice(0,Math.max(2,6-Math.min(4,got.length)))].map(b=>`<div class="bd${b.got?' got':''}"><div class="bdi" aria-hidden="true">${b.got?'★':Math.round(b.p*100)+'%'}</div><b>${esc(b.name)}</b><small>${esc(b.how)}</small></div>`).join('')}</div>
    <button class="linkbtn" data-a="allBadges">See all badges</button></section>`}
function shBadges(){const D=dayStats(),Bs=badges(D,pulse(D)),xp=Object.values(D).reduce((a,x)=>a+x.xp,0),R=rankOf(xp);
  $('#sheet').innerHTML=head('Badges')+`<h2 class="tt">Badges and ranks</h2><div class="bdg all">${Bs.map(b=>`<div class="bd${b.got?' got':''}"><div class="bdi" aria-hidden="true">${b.got?'★':Math.round(b.p*100)+'%'}</div><b>${esc(b.name)}</b><small>${esc(b.how)}${b.got?'':` · ${Math.min(b.v,b.goal).toLocaleString()} / ${b.goal.toLocaleString()}`}</small></div>`).join('')}</div>
  <h3>Ranks</h3><ul class="log">${RANKS.map((r,i)=>`<li><span${i===R.i?' style="font-weight:700"':''}>${i+1}. ${r[0]}${i===R.i?' (you)':''}</span><span class="note">${r[1].toLocaleString()} XP</span></li>`).join('')}</ul>
  <h3>How XP works</h3><p class="note" style="margin-top:0">Each practice question 2 XP, +1 if correct (AAMC questions count double). Anki: 1 XP per 4 reviews, +1 per 2 new cards. Checked-off study time: 1 XP per 6 minutes. Full-length exam: 250 XP. Finishing all four rounds in a day: +50.</p>`}
function shGoals(){const G=GOALS();$('#sheet').innerHTML=head('Daily targets')+`<h2 class="tt">Daily rounds targets</h2><form class="form" id="goalf"><div class="fgrid">
  ${field('g-q','UWorld / practice questions',G.q,'number','min="1" inputmode="numeric"')}${field('g-nw','New Anki cards',G.nw,'number','min="1" inputmode="numeric"')}${field('g-jw','Jack Westin passages',G.jw,'number','min="1" inputmode="numeric"')}${field('g-min','Study minutes (checked off in Planner)',G.min,'number','min="10" step="10" inputmode="numeric"')}</div>
  <div class="btns"><button class="btn" type="submit">Save targets</button></div></form>`}

/* ---------- Google Calendar (read-only, via the user's own Apps Script web app) ---------- */
const GC={busy:{},tried:{},err:''},GSCRIPT_URL='https://github.com/pehrman18-cpu/mcat/blob/main/gcal-script.gs';
const STUDY_RE=/mcat|uworld|u-world|anki|aamc|cars|jack westin|kaplan|khan|full.?length|\bfl\s?\d|study|biochem|orgo|o-chem|physics|psych|soc\b|section bank|q-?pack/i;
const isStudy=e=>(e.color||'').toLowerCase()==='#8e24aa'||STUDY_RE.test(e.title||'');
const gKey=e=>e.id+'|'+e.start;
const evDate=(s,allDay,isEnd)=>{if(allDay)return isEnd?addDays(s,-1):s;const d=new Date(isEnd?new Date(s).getTime()-1:s);return iso(d)};
const evMin=e=>e.allDay?0:Math.max(0,Math.round((new Date(e.end)-new Date(e.start))/6e4));
const tm=s=>new Date(s).toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'});
function gEvents(d){const c=S.gcache[weekStart(d)];if(!c)return [];return c.events.filter(e=>{const a=evDate(e.start,e.allDay),b=evDate(e.end,e.allDay,true);return a<=d&&d<=(b<a?a:b)}).sort((x,y)=>(y.allDay-x.allDay)||(new Date(x.start)-new Date(y.start)))}
async function gcalFetch(ws,force){const u=S.settings.gcalUrl;if(!u||!S.settings.gcalKey)return;const c=S.gcache[ws];
  if(!force&&((c&&Date.now()-c.at<5*6e4)||(GC.tried[ws]&&Date.now()-GC.tried[ws]<6e4)))return;if(GC.busy[ws])return;GC.busy[ws]=1;GC.tried[ws]=Date.now();
  try{const url=u+(u.includes('?')?'&':'?')+'key='+encodeURIComponent(S.settings.gcalKey)+'&start='+ws+'&end='+addDays(ws,6);
    const r=await fetch(url);const j=await r.json();if(j.error)throw new Error(j.error);
    S.gcache[ws]={at:Date.now(),events:Array.isArray(j.events)?j.events:[]};const old=addDays(weekStart(today()),-42);Object.keys(S.gcache).forEach(k=>{if(k<old)delete S.gcache[k]});GC.err='';save()}
  catch(e){GC.err=/json|unexpected token/i.test(e.message)?'Google sent back a web page instead of events. Check the deployment is set to "Anyone" and the link ends in /exec.':/fetch|network|load/i.test(e.message)?'Couldn\'t reach Google (offline?). Showing the last saved copy.':e.message}
  finally{delete GC.busy[ws];if(view==='planner')renderPlanner();if(sheet&&sheet.mode==='gcal')renderSheet()}}
function gcalCard(){const st=S.settings;if(!st.gcalUrl)return `<section class="card"><h2>Google Calendar</h2><p class="note" style="margin-top:0">Show your Google Calendar events here instead of re-entering them. One-time setup, about 5 minutes on a computer.</p><div class="btns"><button class="btn" data-a="gcalSetup">Connect Google Calendar</button></div></section>`;return ''}
function gRow(e){const k=gKey(e),dn=!!S.gdone[k],st=isStudy(e);const span=e.allDay?'All day':evDate(e.start,false)!==evDate(e.end,false,true)&&evDate(e.end,false,true)===PD&&evDate(e.start,false)!==PD?`Until ${tm(e.end)}`:`${tm(e.start)} – ${tm(e.end)}`;
  return `<li class="chk${dn?' done':''}"><button class="box" data-a="gToggle" data-k="${esc(k)}" aria-pressed="${dn}" aria-label="${dn?'Mark not done':'Mark done'}">${dn?'✓':''}</button>
  <div class="chkb"><b><span class="gdot" style="background:${esc(e.color||'var(--mute)')}"></span>${esc(e.title||'(No title)')}</b><small>${span}${!e.allDay?` · ${evMin(e)<60?evMin(e)+' min':Math.round(evMin(e)/30)/2+'h'}`:''}${st?' · counts as study':''} · ${esc(e.cal||'')}</small></div></li>`}
function shGcal(){const st=S.settings,s=sheet.state;if(s.key==null)s.key=st.gcalKey||[...crypto.getRandomValues(new Uint8Array(4))].map(b=>['mito','ribo','krebs','atp','nadh','helix','sn2','ohm','pka','vmax','km','bohr'][b%12]).join('-')+'-'+(100+crypto.getRandomValues(new Uint8Array(1))[0]);
  $('#sheet').innerHTML=head('Google Calendar')+`<h2 class="tt">Connect Google Calendar</h2>
  <p>The Planner reads your calendars through a small script that runs in <b>your</b> Google account. Nothing goes through Claude or any other server. It's read-only: edit events in Google Calendar as usual.</p>
  <h3>On a computer</h3><ol class="steps">
  <li>Open the script file: <a href="${GSCRIPT_URL}" target="_blank" rel="noopener">gcal-script.gs</a> and copy all of it (or tap <b>Copy script</b> below).</li>
  <li>Go to <b>script.google.com</b>, click <b>New project</b>, delete what's there and paste.</li>
  <li>Change the KEY line to your secret phrase (below), then <b>Save</b>.</li>
  <li><b>Deploy → New deployment</b> → gear icon → <b>Web app</b>. Execute as <b>Me</b>, Who has access <b>Anyone</b>. Click <b>Deploy</b>.</li>
  <li>Approve access. Google warns the app isn't verified because it's your own script: <b>Advanced → Go to project (unsafe) → Allow</b>.</li>
  <li>Copy the <b>Web app URL</b> (ends in <code>/exec</code>) and paste it below.</li></ol>
  <form class="form" id="gcalf">${field('gKey','Secret phrase (must match KEY in the script)',s.key,'text','autocomplete="off" autocapitalize="off" spellcheck="false"')}
  ${field('gUrl','Web app URL',st.gcalUrl||'','url','placeholder="https://script.google.com/macros/s/…/exec" autocapitalize="off"')}
  <p class="err" id="gerr">${esc(GC.err||'')}</p>${s.msg?`<p class="note">${esc(s.msg)}</p>`:''}
  <div class="btns"><button class="btn" type="submit">Save and test</button><button class="btn ghost" type="button" data-a="gCopy">Copy script</button>${st.gcalUrl?'<button class="btn ghost warn" type="button" data-a="gDisconnect">Disconnect</button>':''}</div></form>
  <p class="note">Events colored Grape, or with study words in the title (MCAT, UWorld, Anki, CARS…), count toward your daily study goal when you check them off. Anyone with both the URL and the phrase could see event titles and times, so keep them private.</p>`}

/* ---------- AnkiConnect: chosen decks only, topic mapping you approve, true retention from review history ---------- */
async function ac(action,params={}){const r=await fetch('http://127.0.0.1:8765',{method:'POST',body:JSON.stringify({action,version:6,params})});const j=await r.json();if(j.error)throw new Error(j.error);return j.result}
const akClean=s=>String(s||'').replace(/^#+/,'').replace(/[_]+/g,' ').replace(/#/g,'').trim();
const akIdSeg=s=>/^\d+$/.test(s)||/^(uworld|uw|kaplan|aamc|q?id|anking|ak mcat.*|mcat|captain ?hook.*|milesdown.*|jack ?sparrow.*|pankow.*|v\d+)$/i.test(akClean(s));
function akLabelFromPath(p){const seg=p.split('::').map(akClean).filter(s=>s&&!akIdSeg(s));return seg.slice(-2).join(' › ')}
function akGroup(c,root,tags){ // the most specific subdeck if the deck has subdecks, else the best content tag
  const sub=c.deckName.length>root.length?c.deckName.slice(root.length+2):'';
  if(sub){const l=akLabelFromPath(sub);if(l)return l}
  let best='',bestT=null;for(const tg of tags){const l=akLabelFromPath(tg);if(!l)continue;const t=matchTopic(l.replace(' › ',' '));if(t&&!bestT){best=l;bestT=t}else if(!best)best=l}
  return best||'(no subdeck or tag)'}
let AKNAMES=null;function akByName(seg){if(!AKNAMES){AKNAMES={};const cnt={};TOPICS.forEach(t=>{const k=normKey(t.name);cnt[k]=(cnt[k]||0)+1;AKNAMES[k]=t.id});Object.keys(cnt).forEach(k=>{if(cnt[k]>1)delete AKNAMES[k]})}
  const k=normKey(seg.replace(/^(ch(apter)?\s*)?\d+[\s.:-]*/i,''));return AKNAMES[k]||AKNAMES[k.replace(/s$/,'')]||AKNAMES[k+'s']||null}
function akTopic(label){const a=S.aliases['ak:'+normKey(label)];if(a==='-')return null;if(a&&T[a])return a;const last=label.split(' › ').pop();return akByName(last)||matchTopic(label.replace(' › ',' '))}
function matchIn(text,prefix){const key=normKey(text);if(!key)return null;const words=[...new Set(key.split(' '))].filter(w=>w.length>2);let best=null,bs=0,second=0;
  MIDX.forEach(x=>{if(prefix&&!x.id.startsWith(prefix))return;let sc=0;words.forEach(w=>{if(x.m[w])sc+=x.m[w]});if(sc>bs){second=bs;bs=sc;best=x.id}else if(sc>second)second=sc});return bs>=3&&bs>second?best:null}
const AK_SEC=[[/biochem/i,'bb.'],[/biolog|organ|cell|genetic/i,'bb.'],[/general chem|organic|ochem|physics|equation|math/i,'cp.'],[/psych|soc|behavior|pankow/i,'ps.'],[/cars/i,'cars.']];
const akSec=s=>{for(const [re,p] of AK_SEC)if(re.test(s))return p;return ''};
const akChap=s=>s.replace(/^(ch(apter)?|f\d*)?[\s\-_.]*\d+(\.\d+)?[\s\-_.:]*/i,'').replace(/[-_]+/g,' ').replace(/&/g,' and ').trim();
const akText=h=>String(h||'').replace(/\{\{c\d+::(.*?)(::.*?)?\}\}/g,'$1').replace(/<[^>]+>/g,' ').replace(/&[a-z]+;/g,' ').slice(0,400);
function akResolve(c,root,tags,text){ // → {g: group label, cand: candidate topic ids, how}
  const sub=c.deckName.length>root.length?c.deckName.slice(root.length+2):'',sec=akSec(sub||root);
  for(const tg of tags){const segs=tg.split('::').map(akClean).filter(Boolean);for(const s of segs){const m=s.match(/^(10A|[1-9][A-E])(?![A-Za-z0-9])[\s\-_:]*(.*)$/);if(m&&AAMC_CAT[m[1]])return {g:'AAMC '+m[1]+(m[2]?' '+m[2]:''),cand:AAMC_CAT[m[1]].filter(t=>T[t]),how:'tag'}}}
  for(const tg of tags){const segs=tg.split('::').map(akClean).filter(s=>s&&!akIdSeg(s));for(let i=segs.length-1;i>=0;i--){if(!/^(ch(apter)?|f\d*)?[\s\-_.]*\d+/i.test(segs[i]))continue;const nm=akChap(segs[i]);if(!nm)continue;
    const t=akByName(nm)||matchIn(nm,akSec(segs.slice(0,i).join(' '))||sec)||matchTopic(nm);if(t)return {g:(segs[i-1]?segs[i-1]+' › ':'')+nm,cand:[t],how:'tag'}}}
  if(sub){const last=akLabelFromPath(sub).split(' › ').pop(),t=last&&akByName(last);if(t)return {g:akLabelFromPath(sub),cand:[t],how:'deck'}}
  const t=matchIn(text,sec);if(t)return {g:'Card text › '+T[t].name,cand:[t],how:'text'};
  return {g:(sub?akLabelFromPath(sub):root)+' (no match)',cand:[],how:'none'}}
function akTopicOf(c){const a=S.aliases['ak:'+normKey(c.g)];if(a==='-')return null;if(a&&T[a])return a;return c.cand&&c.cand.length?c.cand[c.id%c.cand.length]:null}
async function ankiFetch(decks){
  const query=decks.map(d=>`deck:"${d.replace(/"/g,'\\"')}"`).join(' OR ');
  const ids=await ac('findCards',{query});if(!ids.length)throw new Error('No cards in those decks.');
  const cards=[];for(let i=0;i<ids.length;i+=500)cards.push(...await ac('cardsInfo',{cards:ids.slice(i,i+500)}));
  const nids=[...new Set(cards.map(c=>c.note))],tags={},txt={};for(let i=0;i<nids.length;i+=500)(await ac('notesInfo',{notes:nids.slice(i,i+500)})).forEach(n=>{tags[n.noteId]=n.tags||[];const f=Object.values(n.fields||{}).sort((a,b)=>a.order-b.order);txt[n.noteId]=akText((f[0]||{}).value)+' '+akText((f[1]||{}).value).slice(0,150)});
  const revs={};for(let i=0;i<ids.length;i+=500)Object.assign(revs,await ac('getReviewsOfCards',{cards:ids.slice(i,i+500).map(String)}));
  const rootOf=dn=>decks.filter(d=>dn===d||dn.startsWith(d+'::')).sort((a,b)=>b.length-a.length)[0]||dn.split('::')[0];
  return cards.map(c=>{const root=rootOf(c.deckName);const R=akResolve(c,root,tags[c.note]||[],txt[c.note]||'');return {id:c.cardId,root,deck:c.deckName,type:c.type,queue:c.queue,ivl:c.interval,reps:c.reps||0,lapses:c.lapses||0,g:R.g,cand:R.cand,how:R.how,rv:(revs[String(c.cardId)]||[]).map(r=>[r.id,r.ease,r.type])}})}
function akGroups(cards){const g={};cards.forEach(c=>{const x=g[c.g]||(g[c.g]={label:c.g,n:0,roots:new Set(),cand:c.cand||[],how:c.how});x.n++;x.roots.add(c.root)});return Object.values(g).sort((a,b)=>b.n-a.n)}
function akGroupTopic(g){const a=S.aliases['ak:'+normKey(g.label)];if(a==='-')return null;if(a&&T[a])return a;return g.cand&&g.cand.length?g.cand[0]:null}
async function akStoreMap(cards){try{const topics=[],ix={},m={};cards.forEach(c=>{const t=akTopicOf(c);if(!t)return;if(!(t in ix)){ix[t]=topics.length;topics.push(t)}m[c.id]=ix[t]});
  const json=JSON.stringify({v:1,made:new Date().toISOString(),topics,cards:m});const data=btoa(unescape(encodeURIComponent(json)));await ac('storeMediaFile',{filename:'_mcat_tracker_map.json',data})}catch(e){}}
function akApply(cards,decks){const per={},cut=Date.now()-90*864e5,since=addDays(today(),-29),day={};let mapped=0;const deck={total:cards.length,newC:0,young:0,mature:0,suspended:0,d:today(),decks:{}};
  cards.forEach(c=>{const dk=deck.decks[c.root]||(deck.decks[c.root]={total:0,newC:0,young:0,mature:0,suspended:0});
    const st=c.queue===-1?'suspended':c.type===0?'newC':c.ivl>=21?'mature':'young';deck[st]++;dk[st]++;dk.total++;
    let first=null;c.rv.forEach(([ts,ease,ty])=>{if(ty!==4&&(first==null||ts<first[0]))first=[ts,ty];const d=iso(new Date(ts));if(d<since||ty===4)return;const x=day[d]||(day[d]={reviews:0,again:0,newCards:0});x.reviews++;if(ease===1)x.again++});
    if(first){const d=iso(new Date(first[0]));if(d>=since)(day[d]||(day[d]={reviews:0,again:0,newCards:0})).newCards++}
    const t=akTopicOf(c);if(!t)return;mapped++;const a=per[t]||(per[t]={cards:0,mature:0,suspended:0,reviews:0,lapses:0,rN:0,rP:0});a.cards++;if(c.ivl>=21)a.mature++;if(c.queue===-1)a.suspended++;a.reviews+=c.reps;a.lapses+=c.lapses;
    c.rv.forEach(([ts,ease,ty])=>{if(ty===1&&ts>=cut){a.rN++;if(ease>1)a.rP++}})});
  S.anki={};Object.entries(per).forEach(([t,a])=>{S.anki[t]={cards:a.cards,mature:a.mature,suspended:a.suspended,reviews:a.reviews,recent:a.rN,ret:a.rN>=10?+(a.rP/a.rN).toFixed(2):a.reviews?Math.max(0,+(1-a.lapses/a.reviews).toFixed(2)):null,src:'ankiconnect',d:today()}});
  S.ankiDeck=deck;for(let k=0;k<30;k++){const d=addDays(today(),-k),x=day[d]||{reviews:0,again:0,newCards:0};const e=S.ankiDaily.find(a=>a.d===d);if(e)Object.assign(e,x);else if(x.reviews)S.ankiDaily.push({d,...x,hard:'',good:'',easy:''})}
  S.settings.ankiDecks=decks;return {mapped,topics:Object.keys(per).length}}
function shAnkiConnect(){const st=sheet.state,sel=st.sel||S.settings.ankiDecks||[];st.sel=sel;
  let h=head('AnkiConnect')+`<h2 class="tt">Sync from Anki (computer)</h2>
  <p class="note" style="margin-top:0">Reads your chosen decks from Anki on this computer. Results sync to your phone. Needs Anki open with AnkiConnect, in Chrome.</p>
  <details class="howto"><summary>One-time setup</summary><ol><li>Anki: Tools › Add-ons › Get Add-ons, code <b>2055492159</b>. Restart Anki.</li><li>AnkiConnect › Config: add <code>${esc(location.origin)}</code> to <code>webCorsOriginList</code>. Restart Anki.</li></ol></details>
  <p class="err">${esc(st.err||'')}</p>${st.msg?`<p class="note">${esc(st.msg)}</p>`:''}`;
  if(!st.decks)h+=`<div class="btns">${sel.length?`<button class="btn" data-a="akQuick">Sync ${sel.length} saved deck${sel.length===1?'':'s'}</button><button class="btn ghost" data-a="akDecks">Change decks</button>`:'<button class="btn" data-a="akDecks">Choose decks</button>'}</div>${sel.length?`<p class="note">Saved: ${sel.map(esc).join(', ')}</p>`:''}`;
  else if(!st.cards){h+=`<h3>Which decks should the app track?</h3><div class="checks2">${st.decks.map((d,i)=>`<label class="ck"><input type="checkbox" data-akdeck="${i}"${sel.includes(d)?' checked':''}> ${esc(d)}</label>`).join('')}</div>
    <div class="btns"><button class="btn" data-a="akFetch">Read these decks</button></div>`}
  else{const gs=akGroups(st.cards),un=gs.filter(g=>!akGroupTopic(g)),ma=gs.filter(g=>akGroupTopic(g)),mc=ma.reduce((a,g)=>a+g.n,0),tot=st.cards.length;
    const D={};st.cards.forEach(c=>{const x=D[c.root]||(D[c.root]={n:0,seen:0,m:0});x.n++;if(c.type!==0)x.seen++;if(c.ivl>=21)x.m++});
    h+=`<ul class="log">${Object.entries(D).map(([d,x])=>`<li><span><b>${esc(d)}</b><br><span class="note">${x.n.toLocaleString()} cards · ${x.seen.toLocaleString()} seen (${pct(x.seen/x.n)}) · ${x.m.toLocaleString()} mature</span></span></li>`).join('')}</ul>
    <p class="note"><b>${pct(mc/tot)}</b> of cards matched to topics (${mc.toLocaleString()} of ${tot.toLocaleString()}). Only matched cards feed topic mastery; review counts and retention by day use every card in these decks.</p>
    ${(()=>{const H={tag:0,deck:0,text:0};st.cards.forEach(c=>{const t=akTopicOf(c);if(t&&c.how in H)H[c.how]++});return `<p class="note">Matched by tag (AAMC category or chapter): ${H.tag.toLocaleString()} · by subdeck name: ${H.deck.toLocaleString()} · by card text: ${H.text.toLocaleString()}. Card-text matches are a best guess; change any group below.</p>`})()}
    ${un.length?`<h3>Not matched yet (${un.length})</h3><p class="note" style="margin-top:0">Biggest groups first. Pick a topic, or "Don't count". Choices are remembered.</p>${un.slice(0,40).map(g=>akSel(g)).join('')}${un.length>40?`<p class="note">${un.length-40} smaller groups not shown.</p>`:''}`:''}
    <details class="howto"><summary>Matched groups (${ma.length})</summary>${ma.map(g=>akSel(g)).join('')}</details>
    <div class="btns"><button class="btn" data-a="akSave">Save to app</button><button class="btn ghost" data-a="akBack">Change decks</button></div>`}
  $('#sheet').innerHTML=h}
function akSel(g){const k='ak:'+normKey(g.label),a=S.aliases[k],t=g.cand&&g.cand.length?g.cand[0]:null;
  return `<div class="field"><label>${esc(g.label)} <span class="note">· ${g.n} card${g.n===1?'':'s'}</span></label><select data-alias="${esc(k)}"><option value="">${t&&!a?'Auto: '+esc(g.cand.length>1?g.cand.length+' topics in this category':T[t].name):'Choose topic…'}</option><option value="-"${a==='-'?' selected':''}>Don't count</option>${topicOptions(a&&T[a]?a:'')}</select></div>`}
/* automatic Anki sync on a computer: when the app is open and Anki is running, refresh at most once an hour */
let AKAUTO=false;
async function ankiAuto(force){const decks=S.settings.ankiDecks||[];if(AKAUTO||!decks.length||/iPhone|iPad|iPod|Android/i.test(navigator.userAgent)||document.visibilityState==='hidden')return;
  let last=0;try{last=+localStorage.getItem('mcat-anki-at')||0}catch(e){}if(!force&&Date.now()-last<36e5)return;
  AKAUTO=true;try{const ctl=new AbortController(),tm=setTimeout(()=>ctl.abort(),1500);const r=await fetch('http://127.0.0.1:8765',{method:'POST',body:JSON.stringify({action:'version',version:6}),signal:ctl.signal});clearTimeout(tm);if(!r.ok)throw 0;
    const cards=await ankiFetch(decks);const res=akApply(cards,decks);akStoreMap(cards);try{localStorage.setItem('mcat-anki-at',String(Date.now()))}catch(e){}save();refresh();toast(`Anki synced: ${res.mapped.toLocaleString()} cards across ${res.topics} topics`)}
  catch(e){}finally{AKAUTO=false}}
const AKERR=e=>/fetch|network|load/i.test(e.message)?'Couldn\'t reach Anki. Open Anki on this computer (AnkiConnect installed, this site in webCorsOriginList), and use Chrome.':'Anki said: '+e.message;

/* ---------- routing + render ---------- */
const VIEWS=['dashboard','content','practice','analytics','planner'];let view=null;
function render(){
  $('#banner').innerHTML=S.sample?`<div class="banner"><span><b>Sample data.</b> These numbers are made up to show the design, not your performance.</span><button class="linkbtn" data-clear-sample>Remove and start fresh</button></div>`:'';
  ({dashboard:renderDash,content:renderContent,practice:renderPractice,analytics:renderAnalytics,planner:renderPlanner})[view]()}
function go(v){if(!VIEWS.includes(v))v='dashboard';const changed=v!==view;view=v;VIEWS.forEach(x=>{$('#v-'+x).hidden=x!==v});
  $$('.tab').forEach(b=>{const on=b.dataset.nav===v;b.classList.toggle('on',on);on?b.setAttribute('aria-current','page'):b.removeAttribute('aria-current')});
  render();if(changed)window.scrollTo(0,0)}
function navTo(v){if(location.hash!=='#'+v)location.hash=v;go(v)}
function refresh(){save();dirty=true;const y=$('#sheet').scrollTop;render();if(sheet){renderSheet();$('#sheet').scrollTop=y}}

const ACT={
  toggleSession:el=>{const x=S.sessions.find(s=>s.id===el.dataset.id);if(!x)return;x.done=!x.done;if(x.done&&!x.actual)x.actual=x.min;refresh()},
  editSession:el=>openSheet('session',{id:el.dataset.id,d:el.dataset.d}),
  delSession:el=>{S.sessions=S.sessions.filter(s=>s.id!==el.dataset.id);closeSheet();refresh();toast('Session deleted')},
  suggest:el=>openSheet('suggest',el.dataset.d),
  addSuggested:el=>{const list=sheet.state.list||[];const keep=$$('[data-sug]').filter(c=>c.checked).map(c=>list[+c.dataset.sug]);keep.forEach(o=>S.sessions.push({id:uid(),d:el.dataset.d,type:o.type,title:o.title,topic:o.topic,min:o.min,done:false,actual:'',notes:''}));closeSheet();refresh();toast(`Added ${keep.length} sessions`)},
  pickDay:el=>{PD=el.dataset.d;renderPlanner()},
  week:el=>{PD=addDays(PD||today(),+el.dataset.v);renderPlanner()},
  schedFL:()=>{const P=plan();let n=0;(P&&P.fls||[]).forEach(d=>{if(!S.sessions.some(s=>s.type==='fl'&&s.d===d)){S.sessions.push({id:uid(),d,type:'fl',title:'Full-length exam',topic:'',min:450,done:false,actual:'',notes:''});n++}});refresh();toast(n?`Scheduled ${n} full-lengths`:'Already scheduled')},
  sort:el=>{S.view.sort=el.dataset.v;save();renderContent()},
  dir:el=>{S.view.dir=el.dataset.v;save();renderContent()},
  log:el=>openSheet('log',el.dataset.src),
  delRec:el=>{S.records=S.records.filter(x=>x.id!==el.dataset.id);refresh();toast('Session removed')},
  import:el=>openSheet('import',el.dataset.kind),
  uwPaste:()=>openSheet('add','uw'),pdfOpen:()=>openSheet('uwpdf'),allBadges:()=>openSheet('badges'),goals:()=>openSheet('goals'),pdfSave:()=>pdfSave(),packOpen:()=>openSheet('pack'),packSave:()=>packSave(),addOpen:el=>openSheet('add',el.dataset.v||''),addSave:()=>addSave(),
  addTab:el=>{const st=sheet.state;st.src=el.dataset.v;st.text='';st.err='';S.view.addSrc=st.src;save();renderSheet()},syncNow:()=>syncNow(true),tollLink:async()=>{const l=new URL('toll/',location.href.split(/[?#]/)[0]).href+'#connect='+btoa(unescape(encodeURIComponent(JSON.stringify({u:S.settings.gcalUrl,k:S.settings.gcalKey})))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');try{await navigator.clipboard.writeText(l);toast('Connection link copied')}catch(e){const p=$('#tolllink');p.textContent=l;p.hidden=false;toast('Select and copy the link below')}},gcalSetup:()=>openSheet('gcal'),
  gToggle:el=>{const k=el.dataset.k;if(S.gdone[k])delete S.gdone[k];else S.gdone[k]=1;refresh()},
  gRefresh:()=>{gcalFetch(weekStart(PD||today()),true);toast('Refreshing calendar…')},
  gDisconnect:()=>{S.settings.gcalUrl='';S.gcache={};GC.err='';closeSheet();refresh();toast('Google Calendar disconnected')},
  gCopy:async()=>{const k=val('gKey')||sheet.state.key;try{const t=await (await fetch('gcal-script.gs')).text();await navigator.clipboard.writeText(t.replace('PUT-YOUR-SECRET-PHRASE-HERE',k));toast('Script copied with your phrase filled in')}catch(e){toast('Couldn\'t copy here. Open the gcal-script.gs link instead.')}},
  resetImport:el=>{sheet.state={};renderSheet()},
  doImport:el=>doImport(el.dataset.kind),
  undoImport:()=>{const L=S.lastImport;if(!L)return;S.records=S.records.filter(r=>r.imp!==L.batch);S.lastImport=null;refresh();toast('Last import removed')},
  exam:el=>openSheet('exam',el.dataset.id),
  delExam:el=>{S.exams=S.exams.filter(x=>x.id!==el.dataset.id);closeSheet();refresh();toast('Exam deleted')},
  delMat:el=>{S.aamc=S.aamc.filter(m=>m.id!==el.dataset.id);refresh()},
  ankiDay:()=>openSheet('ankiDay'),ankiDeck:()=>openSheet('ankiDeck'),ankiConnect:()=>openSheet('ankiConnect'),
  akDecks:async()=>{const st=sheet.state;st.err='';st.msg='Connecting to Anki…';renderSheet();try{const all=await ac('deckNames');st.decks=all.filter(d=>!d.includes('::')).sort();st.msg='';renderSheet()}catch(e){st.msg='';st.err=AKERR(e);renderSheet()}},
  akFetch:async()=>{const st=sheet.state;st.sel=$$('[data-akdeck]').filter(c=>c.checked).map(c=>st.decks[+c.dataset.akdeck]);if(!st.sel.length){st.err='Pick at least one deck.';return renderSheet()}
    st.err='';st.msg='Reading cards and review history… (a few seconds for big decks)';renderSheet();try{st.cards=await ankiFetch(st.sel);st.msg='';renderSheet()}catch(e){st.msg='';st.err=AKERR(e);renderSheet()}},
  akQuick:async()=>{const st=sheet.state;st.decks=st.sel.slice();st.err='';st.msg='Reading cards and review history… (a few seconds for big decks)';renderSheet();try{st.cards=await ankiFetch(st.sel);st.msg='';renderSheet()}catch(e){st.msg='';st.decks=null;st.err=AKERR(e);renderSheet()}},
  akBack:async()=>{const st=sheet.state;st.cards=null;st.decks=null;await ACT.akDecks()},
  akSave:()=>{const st=sheet.state,r=akApply(st.cards,st.sel);akStoreMap(st.cards);try{localStorage.setItem('mcat-anki-at',String(Date.now()))}catch(e){}closeSheet();refresh();toast(`Anki saved: ${r.mapped.toLocaleString()} cards across ${r.topics} topics`)},
  exportFile:()=>{download(`mcat-backup-${today()}.json`,JSON.stringify(S),'application/json');toast('Backup downloaded (if your browser allows downloads here)')},
  exportCSV:()=>{const M=all(),rows=[['Section','Subject','Topic','Overall','Evidence','Self (0-5)','Questions','Weighted accuracy','Questions','UWorld acc','AAMC Qs','AAMC acc','Anki cards','Anki retention','Last studied']];
    TOPICS.forEach(t=>{const s=M[t.id];rows.push([t.secShort,t.subj,t.name,LV[s.lvl],s.ev?LV[s.ev]:'Insufficient data',s.self,s.qN,s.acc!=null?Math.round(s.acc*100)+'%':'',s.uwN,s.uwN?Math.round(s.uwC/s.uwN*100)+'%':'',s.aaN,s.aaN?Math.round(s.aaC/s.aaN*100)+'%':'',s.anki?s.anki.cards:'',s.anki&&s.anki.ret!=null?Math.round(s.anki.ret*100)+'%':'',s.last||''])});
    download(`mcat-mastery-${today()}.csv`,rows.map(r=>r.map(c=>`"${String(c).replace(/"/g,'""')}"`).join(',')).join('\n'),'text/csv');toast('Mastery table downloaded')},
};
document.addEventListener('click',e=>{
  const b=e.target.closest('button,[data-close],a[data-nav]');if(!b)return;const D=b.dataset;
  if(D.a&&ACT[D.a]){e.preventDefault();ACT[D.a](b);return}
  if(D.nav!=null){navTo(D.nav);return}
  if(D.close!=null){closeSheet();return}
  if(D.topic){openSheet('topic',D.topic);return}
  if(D.pt){PT=D.pt;if(view!=='practice')navTo('practice');else renderPractice();return}
  if(D.openSettings!=null){openSheet('settings');return}
  if(D.openCalc!=null){openSheet('calc');return}
  if(D.sec){openSec.has(D.sec)?openSec.delete(D.sec):openSec.add(D.sec);renderContent();return}
  if(D.subj){openSubj.has(D.subj)?openSubj.delete(D.subj):openSubj.add(D.subj);renderContent();return}
  if(D.filter){F.f=D.filter;renderContent();return}
  if(D.goSec){F={q:'',f:'all'};openSec.add(D.goSec);navTo('content');const el=$('#sec-'+D.goSec);if(el)el.scrollIntoView({block:'start'});return}
  if(D.goFilter){F={q:'',f:D.goFilter};navTo('content');return}
  if(D.rate!=null){const r=+D.rate,id=sheet.arg;S.self[id]=r;S.selfHist.push({t:id,d:today(),r});refresh();toast('Self-rating saved');return}
  if(D.clearSample!=null){clearSample();refresh();toast('Sample data removed. Everything now shown is yours.');return}
  if(D.loadSample!=null){loadSample();refresh();toast('Sample data loaded');return}
  if(D.copy!=null){const t=JSON.stringify(S);navigator.clipboard.writeText(t).then(()=>toast('Backup copied')).catch(()=>{const ta=$('#rs');ta.value=t;ta.select();toast('Copy blocked here. The backup text is selected: copy it manually.')});return}
  if(D.restore!=null){restore($('#rs').value);return}
  if(D.reset!=null){if(D.armed){S=blank();S.onboarded=true;refresh();toast('All data erased')}else{D.armed='1';b.textContent='Tap again to erase everything';b.classList.add('warn')}return}
});
function restore(text){const er=$('#rerr');try{const o=JSON.parse(text);if(!o||(o.v!==1&&o.v!==2)||!Array.isArray(o.records))throw new Error('That isn\'t a backup from this app.');S=normalize(Object.assign(blank(),o,{onboarded:true}));S.sync={dev:uid(),since:0,sig:{}};refresh();toast('Backup restored')}catch(x){if(er)er.textContent='Could not restore: '+(x.message||'invalid file')}}
let noteT=null;
document.addEventListener('input',e=>{const t=e.target;
  if(t.id==='q'){F.q=t.value;const pos=t.selectionStart;renderContent();const q=$('#q');q.focus();try{q.setSelectionRange(pos,pos)}catch(_){};return}
  if(t.id==='add-text'){sheet.state.text=t.value;clearTimeout(noteT);noteT=setTimeout(()=>{const y=$('#sheet').scrollTop,pos=t.selectionStart;renderSheet();const a=$('#add-text');if(a){a.focus();try{a.setSelectionRange(pos,pos)}catch(_){}}$('#sheet').scrollTop=y},500);return}
  if(t.id==='add-d'){sheet.state.d=t.value;return}
  if(t.id&&t.id.startsWith('jw-')&&sheet){const m={'jw-p':'jwp','jw-n':'jwn','jw-c':'jwc','jw-min':'jwmin'}[t.id];if(m)sheet.state[m]=t.value;return}
  if(t.dataset.note){S.notes[t.dataset.note]=t.value;clearTimeout(noteT);noteT=setTimeout(save,400);return}});
document.addEventListener('change',async e=>{const t=e.target;
  if(t.dataset.mat){const m=S.aamc.find(x=>x.id===t.dataset.mat);if(m){const v=t.value===''?'':Math.max(0,+t.value);m[t.dataset.k]=v;const d=num(m.done),tot=num(m.total),c=num(m.correct);if(tot!=null&&d!=null&&d>tot){m.done=tot;toast('Done can\'t exceed total')}if(c!=null&&d!=null&&c>d){m.correct=d;toast('Correct can\'t exceed done')}refresh()}return}
  if(t.id==='add-d'&&sheet&&sheet.state.src==='anki'){sheet.state.d=t.value;renderSheet();return}
  if(t.id==='pdffile'){const st=sheet.state,fs=[...t.files];if(!fs.length)return;st.err='';st.msg='Reading '+fs.length+' PDF'+(fs.length===1?'':'s')+'…';renderSheet();
    try{const out=[];for(const f of fs){out.push({name:f.name,d:fileDate(f.name),rows:uwParse(await pdfText(f))})}st.files=out.sort((a,b)=>(a.d||'')<(b.d||'')?-1:1);st.msg='';
      if(st.rep==null){const lastD=st.files.map(f=>f.d).filter(Boolean).sort().pop();st.rep=!S.view.uwRepDone&&out.length>=5&&!!lastD&&uwOld(lastD).length>0}}catch(x){st.msg='';st.err='Couldn\'t read those PDFs: '+x.message}renderSheet();return}
  if(t.dataset.pdfd!=null){const f=sheet.state.files[+t.dataset.pdfd];if(f){f.d=t.value;renderSheet()}return}
  if(t.id==='pdfrep'){sheet.state.rep=t.checked;return}
  if(t.id==='packfile'){const st=sheet.state,f=t.files[0];if(!f)return;try{const o=JSON.parse(await f.text());if(!o||o.type!=='mcat-update')throw new Error('Not an update file.');st.pack=o;st.err=''}catch(x){st.pack=null;st.err=x.message}renderSheet();return}
  if(t.id==='add-m'){sheet.state.mat=t.value;return}
  if(t.id==='jw-t'){sheet.state.jwt=t.value;S.view.jwt=t.value;save();$('#jw-topic').hidden=t.value!=='sci';return}
  if(t.id==='jw-tp'){sheet.state.jwtp=t.value;return}
  if(t.id==='lpick'){sheet.state.topic=t.value;$('#logf').dataset.topic=t.value;return}
  if(t.id==='ifile'&&t.files[0]){const st=sheet.state;try{setupImport(st,await readFile(t.files[0]),t.files[0].name)}catch(x){st.err=x.message||'Could not read that file.'}renderSheet();return}
  if(t.id==='ihdr'){sheet.state.hasHeader=t.checked;applyHeader(sheet.state);renderSheet();return}
  if(t.dataset.map){sheet.state.map[t.dataset.map]=t.value===''?undefined:+t.value;renderSheet();return}
  if(t.dataset.alias!=null){if(t.value)S.aliases[t.dataset.alias]=t.value;else delete S.aliases[t.dataset.alias];save();renderSheet();return}
  if(t.id==='rfile'&&t.files[0]){restore(await t.files[0].text());return}});
document.addEventListener('submit',e=>{e.preventDefault();const id=e.target.id,f=e.target;
  if(id==='logf'){const tid=f.dataset.topic||(sheet&&sheet.mode==='topic'?sheet.arg:''),er=$('#lerr'),n=parseInt(val('ln'),10),c=parseInt(val('lc'),10),d=val('ld'),tag=val('lt'),fl=parseInt(val('lf')||'0',10);
    if(!T[tid])return er.textContent='Choose a topic first.';if(!(n>0))return er.textContent='Enter how many questions you did.';if(!(c>=0)||c>n)return er.textContent='Correct must be between 0 and the number of questions.';
    if(!isDate(d)||d>today())return er.textContent='Pick a date that isn\'t in the future.';if(fl<0||fl>n)return er.textContent='Flagged must be between 0 and the number of questions.';
    const tags={};if(tag&&n-c>0)tags[tag]=n-c;S.records.push({id:uid(),t:tid,src:SRC[val('lsrc')]?val('lsrc'):'uw',d,n,c,tags,flag:fl||0});
    if(sheet.mode==='log'){$('#ln').value='';$('#lc').value='';$('#lf').value='';er.textContent=''}refresh();toast(`Logged ${c}/${n} · ${T[tid].name}`);return}
  if(id==='ankf'){const er=$('#aerr'),cards=parseInt(val('ac'),10),mature=val('am')===''?null:parseInt(val('am'),10),rev=parseInt(val('ar')||'0',10),ret=val('art')===''?null:parseFloat(val('art'));
    if(!(cards>=0))return er.textContent='Enter the number of cards for this topic.';if(ret!=null&&!(ret>=0&&ret<=100))return er.textContent='Retention must be 0–100.';if(mature!=null&&mature>cards)return er.textContent='Mature cards can\'t exceed total cards.';
    S.anki[sheet.arg]={cards,mature,reviews:rev||0,ret:ret==null?null:ret/100,d:today()};refresh();toast('Anki stats saved');return}
  if(id==='examf'){const er=$('#eerr'),src=val('esrc'),d=val('ed'),sc={};for(const [k,l] of SECKEYS){const v=num(val('e'+k));if(v==null)return er.textContent=`Enter the ${l} score.`;if(v<118||v>132)return er.textContent=`${l} must be 118–132.`;sc[k]=v}
    if(!isDate(d)||d>today())return er.textContent='Pick a date that isn\'t in the future.';
    const rec={src:src==='aamc'?'aamc':'tp',d,name:val('ename'),notes:val('enotes'),...sc,total:sc.cp+sc.cars+sc.bb+sc.ps};const ex=S.exams.find(x=>x.id===f.dataset.id);if(ex)Object.assign(ex,rec,{s:undefined});else S.exams.push({id:uid(),...rec});
    closeSheet();refresh();toast('Full-length saved');return}
  if(id==='sessf'){const er=$('#serr2'),d=val('sd'),min=num(val('smin')),act=num(val('sact'));if(!isDate(d))return er.textContent='Pick a date.';if(!(min>0))return er.textContent='Enter planned minutes.';if(act!=null&&act<0)return er.textContent='Actual minutes can\'t be negative.';
    const type=val('stype'),rec={d,type,title:val('stitle')||TYPES[type],topic:val('stopic'),min,actual:act??'',done:$('#sdone').checked,notes:$('#snotes').value.trim()};const x=S.sessions.find(s=>s.id===f.dataset.id);if(x)Object.assign(x,rec);else S.sessions.push({id:uid(),...rec});
    closeSheet();refresh();toast('Session saved');return}
  if(id==='ankdf'){const er=$('#kerr'),d=val('kd');if(!isDate(d)||d>today())return er.textContent='Pick a date that isn\'t in the future.';const g=x=>{const v=num(val(x));return v==null?'':Math.max(0,Math.round(v))};
    const rec={d,reviews:g('kr'),newCards:g('kn'),again:g('ka'),hard:g('kh'),good:g('kg'),easy:g('ke')};if(rec.reviews===''){const s=['again','hard','good','easy'].reduce((a,k)=>a+(+rec[k]||0),0);if(s)rec.reviews=s;else return er.textContent='Enter reviews (or the answer-button counts).'}
    if(rec.again!==''&&rec.again>rec.reviews)return er.textContent='Again can\'t exceed reviews.';S.ankiDaily=S.ankiDaily.filter(x=>x.d!==d);S.ankiDaily.push(rec);closeSheet();refresh();toast('Anki day saved');return}
  if(id==='ankkf'){const g=x=>{const v=num(val(x));return v==null?'':Math.max(0,Math.round(v))};S.ankiDeck={total:g('kt'),newC:g('knw'),young:g('ky'),mature:g('km'),suspended:g('ks'),d:today()};closeSheet();refresh();toast('Deck counts saved');return}
  if(id==='goalf'){const g=x=>{const v=parseInt(val(x),10);return v>0?v:''};Object.assign(S.settings,{goalQ:g('g-q'),goalNew:g('g-nw'),goalJW:g('g-jw'),goalMin:g('g-min')});closeSheet();refresh();toast('Targets saved');return}
  if(id==='jwf'){const er=$('#jwerr'),d=val('add-d'),ty=val('jw-t'),p=parseInt(val('jw-p'),10),n=parseInt(val('jw-n'),10),c=parseInt(val('jw-c'),10),mn=num(val('jw-min'));
    if(!isDate(d)||d>today())return er.textContent='Pick a date that isn\'t in the future.';if(!(n>0))return er.textContent='Enter the number of questions.';if(!(c>=0)||c>n)return er.textContent='Correct must be between 0 and the number of questions.';
    const ids=ty==='sci'?(T[val('jw-tp')]?[val('jw-tp')]:[]):ty==='hum'?['cars.passage-types-and-strategy.humanities-passages']:ty==='soc'?['cars.passage-types-and-strategy.social-science-passages']:['cars.passage-types-and-strategy.humanities-passages','cars.passage-types-and-strategy.social-science-passages'];
    if(!ids.length)return er.textContent='Choose the topic for this science passage.';const jr=addRecs('other',d,uwSplit(ids,n,c));if(jr&&p>0)jr[0].pp=p;
    if(mn>0)S.sessions.push({id:uid(),d,type:'cars',title:'Jack Westin'+(p>0?': '+p+' passage'+(p===1?'':'s'):''),topic:'',min:mn,actual:mn,done:true,notes:''});
    S.view.addSrc='jw';closeSheet();refresh();toast(`Added Jack Westin ${c}/${n}`);return}
  if(id==='ankqf'){const er=$('#aqerr'),d=val('add-d'),g=x=>{const v=num(val(x));return v==null?'':Math.max(0,Math.round(v))},rv=g('aq-r'),ag=g('aq-a'),nw=g('aq-n');
    if(!isDate(d)||d>today())return er.textContent='Pick a date that isn\'t in the future.';if(rv==='')return er.textContent='Enter cards reviewed.';if(ag!==''&&ag>rv)return er.textContent='Again can\'t exceed reviews.';
    const x=S.ankiDaily.find(a=>a.d===d)||{d,hard:'',good:'',easy:''};Object.assign(x,{reviews:rv,again:ag,newCards:nw});S.ankiDaily=S.ankiDaily.filter(a=>a.d!==d);S.ankiDaily.push(x);
    S.view.addSrc='anki';closeSheet();refresh();toast(`Saved ${rv} Anki reviews`);return}
  if(id==='gcalf'){const er=$('#gerr'),k=val('gKey'),u=val('gUrl');sheet.state.key=k;if(k.length<8)return er.textContent='Use a secret phrase of at least 8 characters.';if(!/^https:\/\/script\.google(usercontent)?\.com\/.+/.test(u))return er.textContent='Paste the Web app URL from Apps Script (starts with https://script.google.com/).';
    S.settings.gcalKey=k;S.settings.gcalUrl=u;S.gcache={};GC.tried={};GC.err='';save();sheet.state.msg='Testing…';renderSheet();
    gcalFetch(weekStart(PD||today()),true).then(()=>{if(!sheet||sheet.mode!=='gcal')return;if(GC.err){sheet.state.msg='';renderSheet()}else{const n=(S.gcache[weekStart(PD||today())]||{events:[]}).events.length;closeSheet();refresh();toast(`Connected: ${n} events this week`)}});return}
  if(id==='matf'){const n=val('matn');if(n){S.aamc.push({id:uid(),name:n,done:'',total:'',correct:''});refresh()}return}
  if(id==='setf'){const er=$('#serr'),msg=readSettings();if(msg)return er.textContent=msg;const g=x=>num(val(x));const tot=g('sTot');if(tot!=null&&!(tot>=472&&tot<=528))return er.textContent='Total must be 472–528.';
    const lt={label:val('sLabel'),total:tot??''};for(const [k] of SECKEYS){const v=g('sl'+k);if(v!=null&&!(v>=118&&v<=132))return er.textContent='Section scores must be 118–132.';lt[k]=v??''}S.settings.latest=lt;S.settings.uwBank=g('sBank')??'';refresh();toast('Settings saved');return}
  if(id==='onbf'){const er=$('#oerr'),msg=readSettings();if(msg)return er.textContent=msg;S.onboarded=true;if(e.submitter&&e.submitter.dataset.start==='sample'&&!S.sample)loadSample();closeSheet();refresh();toast('All set');return}
});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&sheet&&sheet.mode!=='onboard')closeSheet()});
window.addEventListener('hashchange',()=>go(location.hash.slice(1)));
window.MCAT={get S(){return S},ankiAuto,qbankDone,syncNow,parseResults,resTopics,gEvents,gcalFetch,stats,matchTopic,parseCSV,flush,uwParse,uwTopics,uwSplit};

(async()=>{await load();go(location.hash.slice(1)||'dashboard');if(!S.onboarded)openSheet('onboard');flush();syncNow(false);setTimeout(()=>ankiAuto(false),4000);document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'){syncNow(false);setTimeout(()=>ankiAuto(false),2000)}});setInterval(()=>ankiAuto(false),15*6e4);window.addEventListener('online',()=>syncNow(false));
  if('serviceWorker' in navigator&&location.protocol==='https:'&&!/claude\.ai|claudeusercontent/.test(location.host)){const had=!!navigator.serviceWorker.controller;let reloaded=false;
    navigator.serviceWorker.addEventListener('controllerchange',()=>{if(!had||reloaded)return;reloaded=true;flush();setTimeout(()=>location.reload(),150)});
    navigator.serviceWorker.register('sw.js',{updateViaCache:'none'}).then(reg=>{reg.update().catch(()=>{});document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')reg.update().catch(()=>{})})}).catch(()=>{})}})();
})();
