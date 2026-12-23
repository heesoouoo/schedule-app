'use strict';
{
const $=i=>document.getElementById(i),esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const when=s=>{const d=new Date(s);return isNaN(d)?'':`${d.getMonth()+1}/${d.getDate()} ${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`};
const clone=o=>JSON.parse(JSON.stringify(o)),same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
// 같은 코드를 일정 화면(index.html)과 관리 화면(admin.html)이 함께 씀
const ADM=document.body.dataset.page==='admin',TABS=ADM?['log','note','key']:['gantt','check'],APP='KOSAC DP WBS';
// ===== 날짜 =====
const dn=s=>{const[y,m,d]=s.split('-').map(Number);return Date.UTC(y,m-1,d)/864e5},ds=n=>new Date(n*864e5).toISOString().slice(0,10),dow=n=>(n+4)%7;
const md=s=>+s.slice(5,7)+'/'+ +s.slice(8),rng=g=>g.map(([a,b])=>md(a)+'~'+md(b)).join(', ');
const today=()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')};
let hol=new Map();
const off=n=>dow(n)%6===0||hol.has(ds(n)),wds=(a,b)=>{let c=0;for(let i=a;i<=b;i++)if(!off(i))c++;return c};
const step=(n,k)=>{const s=Math.sign(k);while(k){n+=s;if(!off(n))k-=s}return n},fwd=n=>{while(off(n))n++;return n},back=n=>{while(off(n))n--;return n};
const moveSeg=([a,b],k)=>{const A=dn(a),L=Math.max(1,wds(A,dn(b))),s=k?step(k>0?back(A):fwd(A),k):A;return[ds(s),ds(step(fwd(s),L-1))]};
const wdiff=(a,b)=>{const x=dn(a),y=dn(b);return y>=x?wds(x+1,y):-wds(y+1,x)};
// ===== 상태 =====
let srv=null,sha='',cur=null,queue=[],undo=[],be=null,ro=false,me='',commits=[],T=[],M=[],G=[],F=[],tab=TABS[0],draft=null,first=true,noteEd=false,drag=null,px=5.2,x0=0,W=0;
const ls={get(k){try{return localStorage.getItem('sched-'+k)??sessionStorage.getItem('sched-'+k)}catch{return null}},set(k,v,s){try{(s?sessionStorage:localStorage).setItem('sched-'+k,v)}catch{}},del(k){try{localStorage.removeItem('sched-'+k);sessionStorage.removeItem('sched-'+k)}catch{}}};
// 화면 상태(접힘, 탭, 필터, 배율, 위치)는 브라우저별로 기억
const view=(()=>{try{return JSON.parse(ls.get('view'))||null}catch{return null}})();
let shut=Array.isArray(view?.shut)?new Set(view.shut):null,pos=view?.pos||null;
const grp=id=>G.find(g=>g.id===id),gi=id=>G.findIndex(g=>g.id===id);
const ocol=o=>{const c=cur?.orgColors?.[o];return/^#[0-9a-f]{6}$/i.test(c||'')?c:''};
const isF=t=>t.org.startsWith('재단'),isB=t=>t.org==='구축사',col=t=>isF(t)?'#A6A6A6':ocol(t.org)?ocol(t.org):isB(t)?grp(t.cat)?.color||'#595959':'#2F9C95';
const nm=t=>`[${t.cat}] ${t.name}`,st=t=>t.segs[0][0],en=t=>t.segs[t.segs.length-1][1],moved=t=>!t.isNew&&!same(t.segs,t.plan),live=t=>t.st!=='완료'&&t.st!=='대체';
const auto=t=>{const e=wdiff(t.plan[t.plan.length-1][1],en(t)),s=wdiff(t.plan[0][0],st(t)),w=(n,x)=>Math.abs(n)+'일 '+x;return e?w(e,e>0?'연기':'당김'):s?'시작 '+w(s,s>0?'연기':'당김'):'구간 조정'};
const adj=t=>t.isNew?t.adj||'추가':t.adj!==t.adj0?t.adj:moved(t)?auto(t):t.adj;
const need=(t,D=today())=>!live(t)?'':en(t)<D?'완료 확인':t.st==='예정'&&st(t)<=D?'착수 확인':'';
const rep=t=>live(t)&&/(회신|결정|처리) 필요/.test(adj(t));
const linked=t=>t.cc?T.filter(x=>x.id!==t.id&&x.cc===t.cc&&same(x.segs,t.segs)):[],twins=t=>t.cc?T.filter(x=>x.id!==t.id&&x.cc===t.cc&&x.name===t.name):[];
const sorted=d=>d.tasks.filter(t=>!t.del).sort((a,b)=>d.groups.findIndex(g=>g.id===a.cat)-d.groups.findIndex(g=>g.id===b.cat)||a.ord-b.ord);
// ===== 변경 연산: 작업 필드 단위로 저장해 여러 사람의 수정을 합침 =====
// {c:'tasks',id,set,was} | {c:'tasks',add} | {c:'notes',set,was} | {c:'acks',id,set,was}
const pick=(o,ks)=>Object.fromEntries(ks.map(k=>[k,o[k]??null]));
const edOp=(c,o,set)=>({c,id:o.id,set,was:pick(o,Object.keys(set))});
function apply(d,ops,strict){const bad=[];for(const o of ops){
  if(o.c==='hist'){if(!d.hist.some(h=>h.id===o.add.id))d.hist.push(clone(o.add));if(d.hist.length>1000)d.hist=d.hist.slice(-1000);continue}
  if(o.c==='comments'){const i=d.comments.findIndex(x=>x.id===(o.add||o.del).id);if(o.add){if(i<0)d.comments.push(clone(o.add))}else if(i>=0)d.comments.splice(i,1);continue}
  if(o.add){const i=d.tasks.findIndex(t=>t.id===o.add.id);if(i<0)d.tasks.push(clone(o.add));continue}
  if(o.c==='notes'){if(strict&&!same(d.notes,o.was)&&!same(d.notes,o.set))bad.push('기준·가정');else d.notes=clone(o.set);continue}
  if(o.c==='acks'){if(o.set)d.acks[o.id]=o.set;else delete d.acks[o.id];continue}
  const x=d[o.c].find(x=>x.id===o.id);if(!x){bad.push(o.id);continue}
  if(strict&&Object.keys(o.set).some(k=>!same(x[k]??null,o.was[k]??null)&&!same(x[k]??null,o.set[k]??null))){bad.push(x.name||x.title);continue}
  Object.assign(x,clone(o.set))}return bad}
const invert=ops=>ops.filter(o=>o.c!=='hist').map(o=>o.c==='comments'?{c:'comments',...(o.add?{del:o.add}:{add:o.del})}:o.add?{c:'tasks',id:o.add.id,set:{del:true},was:{del:null}}:{...o,set:o.was,was:o.set}).reverse();
const rebuild=()=>{cur=clone(srv);for(const q of queue)apply(cur,q.ops);render()};
let tm;const toast=s=>{const e=$('toast');e.textContent=s;e.hidden=false;clearTimeout(tm);tm=setTimeout(()=>e.hidden=true,5000)};
const sync=s=>$('sync').textContent=s;
function save(ops,msg,opt={}){if(ro){toast('보기 전용입니다. 수정하려면 오른쪽 위에서 접속 키를 넣으세요.');return false}if(!ops.length)return true;
 ops=[...ops,...histOf(ops,opt.undo)];queue.push({ops:clone(ops),msg,undo:!opt.undo});rebuild();if(!opt.quiet)toast(msg);pump();return true}
// ===== 수정 기록: 저장할 때 무엇이 어떻게 바뀌었는지 항목별로 남김 (최근 1000건, 전체는 GitHub 커밋) =====
const FN={name:'작업명',cat:'카테고리',org:'업체',adj:'조정',st:'상태',memo:'메모',date:'날짜'};
const stn=v=>v==='대체'?'재계획됨':v||'없음';
function histOf(ops,un){const at=new Date().toISOString(),mk=(on,name,text)=>({c:'hist',add:{id:'h'+Date.now().toString(36)+Math.random().toString(36).slice(2,8),at,by:me,on,name,text:(un?'되돌림: ':'')+text}}),out=[];
 for(const o of ops){if(o.add&&o.c==='tasks'){out.push(mk(o.add.id,nm(o.add),`작업 추가 (${rng(o.add.segs)})`));continue}
  if(o.c==='comments'){const c=o.add||o.del;out.push(mk(c.on,cmTitle(c.on)||(ops.find(x=>x.add?.id===c.on)?nm(ops.find(x=>x.add?.id===c.on).add):''),`비고 ${o.add?'남김':'삭제'} “${brief(c.text)}”`));continue}
  if(o.c==='notes'){const p=o.set.filter(x=>!o.was.includes(x)),q=o.was.filter(x=>!o.set.includes(x));out.push(mk('notes','기준·가정',[p.length?`추가 ${p.length}줄 “${brief(p[0])}”`:'',q.length?`삭제 ${q.length}줄 “${brief(q[0])}”`:''].filter(Boolean).join(', ')||'순서 변경'));continue}
  if(o.c==='acks'){const f=F.find(f=>f.k===o.id);out.push(mk(f?.id||'',f?nm(f.t):o.id,`점검 ${o.set?'문제없음':'다시 보기'}${f?`: ${RULES[f.r][0]}`:''}`));continue}
  const x=cur[o.c].find(x=>x.id===o.id);if(!x)continue;const l=[];for(const k in o.set){const a=o.was[k],b=o.set[k];if(same(a??'',b??''))continue;
   if(k==='del')l.push(b?'작업 삭제':'작업 복원');else if(k==='segs')l.push(`기간 ${rng(a)} → ${rng(b)}`);else if(k==='date')l.push(`날짜 ${md(a)} → ${md(b)}`);else if(k==='st')l.push(`상태 ${stn(a)} → ${stn(b)}`);else if(k==='done'){if(!('st'in o.set))l.push(`완료 확인일 ${a?md(a):'없음'} → ${b?md(b):'없음'}`)}else if(FN[k])l.push(`${k==='name'&&o.c==='milestones'?'이름':FN[k]} “${brief(String(a??''))}” → “${brief(String(b??''))}”`)}
  if(l.length)out.push(mk(o.id,o.c==='milestones'?'마일스톤 '+x.name:nm(x),l.join(', ')))}
 return out}
const hs=on=>cur.hist.filter(h=>h.on===on).reverse(),hList=on=>{const l=be.kind==='view'?[]:hs(on);return l.length?`<details class="hx"><summary>수정 기록 ${l.length}건</summary><ul class="cl">${l.slice(0,30).map(h=>`<li><div>${esc(h.text)}</div><small>${esc(h.by)} · ${when(h.at)}</small></li>`).join('')}</ul></details>`:''};
let pumping=false;
async function pump(){if(pumping)return;pumping=true;
 while(queue.length){const q=queue[0];sync('저장 중');try{
   for(let n=0;;n++){const d=clone(srv),bad=apply(d,q.ops,true);
    if(bad.length){queue.shift();rebuild();toast(`다른 사람이 먼저 고친 항목이라 저장하지 않았습니다: ${bad.slice(0,3).join(', ')}. 최신 내용을 확인하고 다시 수정하세요.`);break}
    try{const s=await be.put(d,sha,q.msg);srv=d;sha=s;queue.shift();if(q.undo){undo.push(q);$('undo').disabled=false}rebuild();break}
    catch(e){if((e.status===409||e.status===422)&&n<5){await new Promise(r=>setTimeout(r,200+Math.random()*500*(n+1)));await pull(true);continue}throw e}}
  }catch(e){queue=[];rebuild();toast(errText(e));sync('저장 실패');pumping=false;if(e.status===401)expired();return}}
 pumping=false;sync(stamp());share()}
const hm=()=>new Date().toLocaleTimeString('ko-KR',{hour:'numeric',minute:'2-digit'});
const stamp=()=>be?.kind==='view'?`보기 전용 · ${hm()} 확인`:`${me} · ${hm()} 동기화${ro?' · 읽기 전용':''}`;
const errText=e=>e.status===403?(/rate limit/i.test(e.message)?'GitHub 요청 한도를 넘었습니다. 잠시 뒤 다시 시도하세요.':'저장 권한이 없습니다. 관리자에게 토큰 권한(Contents: Read and write)을 확인해 달라고 하세요.'):e.status===404?'일정 파일을 찾지 못했습니다. 관리자에게 토큰의 저장소 선택을 확인해 달라고 하세요.':e.status===401?'연결용 토큰이 만료됐거나 취소됐습니다. 관리자가 토큰을 새로 등록하면 같은 키로 다시 들어올 수 있습니다.':e.status===409||e.status===422?'동시에 저장하는 사람이 많아 저장하지 못했습니다. 다시 시도하세요.':e.status?`GitHub 오류 ${e.status}: ${e.message}`:e.message&&e.name!=='TypeError'?e.message:'GitHub에 연결하지 못했습니다. 네트워크를 확인하세요. 저장되지 않은 수정은 취소됐습니다.';
async function pull(force){if(!be||(pumping&&!force))return;const r=await be.load();if(!force&&(pumping||queue.length))return;if(r.sha!==sha){srv=r.doc;sha=r.sha;rebuild()}else if(force)srv=r.doc}
$('undo').onclick=()=>{const u=undo.pop();$('undo').disabled=!undo.length;if(u)save(invert(u.ops),'되돌림: '+u.msg,{undo:true})};
// ===== GitHub =====
// 작업 하나를 한 줄에 적어 커밋 diff를 읽기 쉽게 함
const dump=d=>'{\n'+Object.entries(d).map(([k,v])=>JSON.stringify(k)+':'+(Array.isArray(v)&&v.length?'[\n'+v.map(x=>JSON.stringify(x)).join(',\n')+'\n]':JSON.stringify(v))).join(',\n')+'\n}\n';
const b64=s=>{const b=new TextEncoder().encode(s);let r='';for(let i=0;i<b.length;i+=8192)r+=String.fromCharCode(...b.subarray(i,i+8192));return btoa(r)};
const unb=s=>new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\s/g,'')),c=>c.charCodeAt(0)));
function valid(d){const D=/^\d{4}-\d\d-\d\d$/;if(d?.schema!==1||!Array.isArray(d.tasks)||!Array.isArray(d.groups)||!Array.isArray(d.milestones)||!Array.isArray(d.notes))throw Error('일정 파일 형식이 아닙니다.');
 const g=new Set(d.groups.map(g=>g.id));if(d.groups.some(g=>!/^#[0-9a-f]{6}$/i.test(g.color)||!/^#[0-9a-f]{6}$/i.test(g.light)))throw Error('그룹 색상 값이 잘못됐습니다.');
 for(const t of d.tasks)if(!t.id||!g.has(t.cat)||!Array.isArray(t.segs)||!t.segs.length||!Array.isArray(t.base)||[...t.segs,...t.base,...(t.plan||[])].flat().some(x=>!D.test(x)))throw Error(`일정 파일의 작업 ${t.id||'?'}에 잘못된 값이 있습니다.`);
 if(d.milestones.some(m=>!D.test(m.date)))throw Error('마일스톤 날짜가 잘못됐습니다.');d.acks??={};d.holidays??={};d.hist=Array.isArray(d.hist)?d.hist.filter(h=>h&&h.id):[];d.comments=Array.isArray(d.comments)?d.comments.filter(c=>c&&c.id&&c.on):[];return d}
const enc=p=>p.split('/').map(encodeURIComponent).join('/');
function github(c){const R=`/repos/${encodeURIComponent(c.owner)}/${encodeURIComponent(c.repo)}`,call=async(p,o={})=>{const r=await fetch('https://api.github.com'+p,{cache:'no-cache',...o,headers:{Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28',Authorization:'Bearer '+c.token}});const j=await r.json().catch(()=>({}));if(!r.ok)throw Object.assign(Error(j.message||r.statusText),{status:r.status});return j};
 return{kind:'github',call,repo:()=>call(R),
  async load(){const j=await call(`${R}/contents/${enc(c.path)}?ref=${encodeURIComponent(c.branch)}`);return{doc:valid(JSON.parse(unb(j.content))),sha:j.sha}},
  async put(d,s,m){const j=await call(`${R}/contents/${enc(c.path)}`,{method:'PUT',body:JSON.stringify({message:m.length>180?m.slice(0,177)+'...\n\n'+m:m,content:b64(dump(d)),sha:s,branch:c.branch,author:{name:me,email:'noreply@schedule.invalid'}})});return j.content.sha},
  commits:()=>call(`${R}/commits?path=${encodeURIComponent(c.path)}&sha=${encodeURIComponent(c.branch)}&per_page=50`)}}
// ===== 공개용 사본 =====
// 누구나 보는 저장소에는 비고와 작성자, 수정 기록, 비고(근거), 기준·가정, 공통코드 상세, 수정자 이름을 빼고 올림
const strip=(d,rev)=>{const o=clone(d);delete o.commonCodes;delete o.comments;delete o.hist;delete o.commonNote;o.notes=[];o.rev=rev;o.tasks=o.tasks.filter(t=>!t.del).map(({basis,memo,...t})=>t);for(const g of o.groups)g.memo='';for(const k in o.acks)o.acks[k]={sig:o.acks[k].sig};return o};
let shared='',sharing=false,warned=false;
async function share(){if(sharing||pumping||be?.kind!=='github'||ro||!CFG.publicRepo||shared===sha)return;sharing=true;const b=be,P=`/repos/${encodeURIComponent(CFG.owner)}/${encodeURIComponent(CFG.publicRepo)}/contents/schedule.json`;
 try{for(let n=0;n<4&&be===b;n++){const j=await b.call(P+'?ref=main');let rev='';try{rev=JSON.parse(unb(j.content)).rev}catch{}if(rev===sha){shared=sha;break}
  await pull();const at=sha;try{await b.call(P,{method:'PUT',body:JSON.stringify({message:'일정 반영',content:b64(dump(strip(srv,at))),sha:j.sha,branch:'main',author:{name:'KOSAC DP WBS',email:'noreply@schedule.invalid'}})});shared=at;if(at===sha)break}
  catch(e){if(e.status!==409&&e.status!==422)throw e;await new Promise(r=>setTimeout(r,400+Math.random()*800))}}}
 catch(e){if(!warned&&(e.status===403||e.status===404)){warned=true;toast(`저장은 됐지만 공개 화면에는 반영되지 않았습니다. 관리자가 토큰의 저장소 목록에 ${CFG.publicRepo}를 추가해야 합니다.`)}}
 sharing=false}
const viewer=()=>({kind:'view',async load(){const r=await fetch(`https://raw.githubusercontent.com/${encodeURIComponent(CFG.owner)}/${encodeURIComponent(CFG.publicRepo)}/main/schedule.json`,{cache:'no-cache'});if(!r.ok)throw Object.assign(Error(r.statusText),{status:r.status});const d=valid(await r.json());for(const t of d.tasks){t.memo??='';t.basis??=''}return{doc:d,sha:d.rev||'v'}}});
async function look(){if(ADM)return connect();$('conn').hidden=false;$('conn').innerHTML='<p>일정을 불러오는 중입니다.</p>';try{const v=viewer(),l=await v.load();be=v;me='';ro=true;srv=l.doc;sha=l.sha;seen=Date.now();start()}catch(e){$('conn').innerHTML=`<h2>일정을 불러오지 못했습니다</h2><p>네트워크를 확인하고 잠시 뒤 다시 시도하세요.</p><button class="b p" id="c-re">다시 시도</button> <button class="b" id="c-ed">접속 키로 들어가기</button>`;$('c-re').onclick=look;$('c-ed').onclick=()=>connect()}}
const saveFile=(name,data,type)=>{const a=document.createElement('a'),u=URL.createObjectURL(new Blob([data],{type}));a.href=u;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),2e4)};
// ===== 접속 =====
// access.js에는 접속 키로 암호화한 토큰만 들어 있음 (PBKDF2-SHA256 → AES-256-GCM)
const CFG={branch:'main',path:'schedule.json',...window.SCHEDULE_CONFIG},ACC=window.SCHEDULE_ACCESS;
const NAME=/^[가-힣]{2,10}( [가-힣]{1,10}){0,2}$/,tidy=k=>k.normalize('NFKC').replace(/\s/g,'');
const bin=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
async function unlock(key){if(!crypto.subtle)throw Error('이 주소에서는 접속 키를 쓸 수 없습니다. https 주소로 접속하세요.');
 const m=await crypto.subtle.importKey('raw',new TextEncoder().encode(key),'PBKDF2',false,['deriveKey']),k=await crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt:bin(ACC.salt),iterations:ACC.iter},m,{name:'AES-GCM',length:256},false,['decrypt']);
 try{return new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:bin(ACC.iv)},k,bin(ACC.data)))}catch{throw Object.assign(Error('접속 키가 맞지 않습니다. 받은 키를 빠짐없이 넣었는지 확인하세요.'),{key:true})}}
function connect(err='',keyOk=false){document.body.className='off';for(const i of TABS)$(i).hidden=true;$('conn').hidden=false;$('ttl').textContent=ADM?APP+' 관리':APP;const nm0=ls.get('name')||'',E=err?`<p class="err" role="alert">${esc(err)}</p>`:'';
 if(!ACC?.data){$('conn').innerHTML=`<h2>아직 접속 키가 없습니다</h2>${E}<p>관리자가 접속 키를 등록하면 이 화면에서 키와 이름을 넣고 들어올 수 있습니다.</p>${ADM?'':'<p><a href="admin.html">관리 화면에서 접속 키 만들기</a></p>'}`;if(ADM)$('key').hidden=false;return}
 if(keyOk){$('conn').innerHTML=`<h2>일정을 열지 못했습니다</h2>${E}<button class="b p" id="c-re">다시 시도</button> <button class="b" id="c-new">접속 키 다시 넣기</button> ${ADM?'':'<button class="b" id="c-back">보기만 하기</button>'}`;if(ADM)$('key').hidden=false;else $('c-back').onclick=look;$('c-re').onclick=()=>location.reload();$('c-new').onclick=()=>{ls.del('key');connect()};return}
 $('conn').innerHTML=`<h2>${ADM?'관리 화면 들어가기':'일정 수정하기'}</h2><p>담당자에게 받은 접속 키와 이름을 넣으세요. 이 브라우저에서는 다음부터 바로 수정할 수 있습니다.</p>${E}<form id="cf"><label class="f"><span>접속 키</span><input id="c-key" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" required></label><label class="ck"><input type="checkbox" id="c-show"><span>키 보기</span></label>
 <label class="f"><span>계정명 (한글)</span><input id="c-name" value="${esc(nm0)}" maxlength="32" autocomplete="name" placeholder="예: 홍길동 재단" required><small>수정 기록에 이 이름이 남습니다. 뒤에 소속을 붙이면 구분하기 쉽습니다.</small></label><button class="b p" id="c-go">들어가기</button> ${ADM?'':'<button type="button" class="b" id="c-back">보기만 하기</button>'}</form>${ADM?'<hr><p>접속 키를 새로 만들거나 만료된 토큰을 바꿀 때는 아래를 누르세요.</p><button class="b" id="c-adm">접속 키 만들기</button>':''}`;if(ADM)$('c-adm').onclick=()=>{$('key').hidden=false;$('key').scrollIntoView()};else $('c-back').onclick=look;
 $('c-show').onchange=e=>$('c-key').type=e.target.checked?'text':'password';
 $('cf').onsubmit=e=>{e.preventDefault();const n=$('c-name').value.normalize('NFC').trim().replace(/\s+/g,' ');if(!NAME.test(n))return toast('계정명은 한글 2~10자로 적으세요. 소속은 띄어쓰고 한글로 붙일 수 있습니다.');enter(tidy($('c-key').value),n)}}
async function enter(key,name){const b=$('c-go');if(b){b.disabled=true;b.textContent='확인하는 중'}let ok=false;
 try{const token=await unlock(key);ok=true;ls.set('key',key);ls.set('name',name);const g=github({...CFG,token}),[r,l]=await Promise.all([g.repo(),g.load()]);be=g;me=name;ro=r.permissions?.push===false||!!r.archived;srv=l.doc;sha=l.sha;start()}
 catch(e){const typed=b&&{k:$('c-key').value,n:$('c-name').value};if(e.key)ls.del('key');connect(errText(e),ok);if(typed&&!ok&&$('c-key')){$('c-key').value=typed.k;$('c-name').value=typed.n;$('c-key').focus()}}}
let restored=false;
const start=()=>{queue=[];undo=[];commits=[];first=true;$('undo').disabled=true;$('conn').hidden=true;$('conn').innerHTML='';document.body.className='';$('out').textContent=be.kind==='view'?'수정하기':'나가기';shared='';warned=false;sync(stamp());share();
 if(!shut)shut=new Set(['g:ms',...srv.groups.flatMap((g,i)=>i?['g:'+g.id,'c:'+g.id]:['c:'+g.id])]);
 if(ADM&&!restored){restored=true;const t=ls.get('adm-tab');if(TABS.includes(t))tab=t}
 if(view&&!restored){restored=true;const o=(i,v)=>{if(v){const e=document.createElement('option');e.value=v;$(i).append(e);$(i).value=v}};if(TABS.includes(view.tab))tab=view.tab;$('q').value=view.q||'';o('fc',view.fc);o('fo',view.fo);if([...$('fs').options].some(x=>x.value===view.fs))$('fs').value=view.fs;if(['5.2','8','13'].includes(view.zm)){$('zm').value=view.zm;px=+view.zm}}
 rebuild();saveView()};
const leave=()=>{saveView();be=null;srv=cur=null;queue=[];close()};
const expired=()=>{leave();connect(errText({status:401}),true)};
$('out').onclick=()=>{const b=$('out');if(be?.kind==='view'){leave();return connect()}if(pumping)return toast('저장이 끝난 뒤 다시 누르세요.');if(!b.dataset.y){b.dataset.y=1;b.textContent='한 번 더 누르면 나감';setTimeout(()=>{delete b.dataset.y;if(be?.kind==='github')b.textContent='나가기'},4000);return}ls.del('key');delete b.dataset.y;leave();look()};
let seen=0;
const poll=()=>{if(document.hidden||!be||pumping||drag||be.kind==='view'&&Date.now()-seen<12e4)return;seen=Date.now();pull().then(()=>{if(!pumping)sync(stamp());share()}).catch(e=>e.status===401?expired():sync('동기화 실패, 다시 시도하는 중'))};
setInterval(poll,3e4);addEventListener('focus',poll);addEventListener('beforeunload',e=>{if(queue.length)e.preventDefault()});
// ===== 점검 규칙 =====
const RULES={over:['종료일이 지났는데 완료 확인이 안 된 작업','실제로 끝났으면 완료로 체크하고, 아니면 날짜를 고치세요.'],start:['시작일이 됐는데 착수 확인이 안 된 작업','상태를 ‘진행 중’으로 바꾸거나 시작일을 고치세요.'],reply:['회신·결정·처리를 기다리는 작업','조정 열이 ‘회신 필요’, ‘결정 필요’, ‘처리 필요’인 작업입니다. 처리되면 완료로 체크하세요.'],late:['그룹의 오픈일 뒤에 끝나는 작업','그룹마다 연결된 마일스톤 날짜와 비교합니다.'],dev:['통합테스트 시작 뒤까지 남는 개발·적재 작업','①~⑦ 단계와 개발·구현·연계·적재 작업을 1·2차와 3차 통합테스트 시작일에 비교합니다.'],unit:['품질진단이 끝나기 전에 닫히는 단위테스트','⑦에서 나온 결함을 단위테스트가 받아주지 못할 수 있습니다.'],src:['원천 제공이 끝나기 전에 시작하는 ODS 적재','제공·변환·업로드 작업의 종료일을 ③의 시작일과 비교합니다.'],order:['앞 단계보다 먼저 시작하거나 끝나는 단계','①→②→③→⑥→⑦→⑧, ④→⑤→⑥ 순서로 봅니다. 기간이 겹치는 것은 교차 모델이라 문제로 보지 않습니다.'],cc:['카테고리마다 기간이 달라진 공통코드 작업','공통코드 작업은 모든 카테고리가 같은 기간을 씁니다.'],test:['2주에 못 미치는 통합테스트','휴일을 뺀 근무일 10일을 기준으로 봅니다.'],mile:['마일스톤과 날짜가 다른 작업',''],hol:['휴일에 시작하거나 끝나는 작업','아직 시작하지 않은 작업만 봅니다.']};
function checks(d,D=today()){const T=sorted(d),M=d.milestones,o=[],ix={},add=(r,t,m)=>{const q=t.cc?r+t.cc+t.name+m:'';if(q&&ix[q]){ix[q].cats.push(t.cat);return}const f={r,id:t.id,t,name:t.name,cats:[t.cat],org:t.org,m,k:r+'-'+t.id,sig:m+'|'+rng(t.segs)};if(q)ix[q]=f;o.push(f)};
 const by={},test={};for(const t of T){const n=t.parent||t.cc?0:'①②③④⑤⑥⑦⑧'.indexOf(t.name[0])+1,b=by[t.cat]??={};if(n)b[n]??=t;if(/^단위테스트/.test(t.name))b.u??=t;if(/^3차 통합테스트/.test(t.name))test.m4=t;else if(/통합테스트/.test(t.name)&&t.cat==='공통')test.m3??=t}
 for(const t of T){if(!live(t))continue;const s=st(t),e=en(t),q=need(t,D),g=d.groups.find(g=>g.id===t.cat),due=M.find(m=>m.id===g?.due),ts=test[g?.due];
  if(q==='완료 확인')add('over',t,`${md(e)} 종료 예정이었음`);else if(q)add('start',t,`${md(s)} 시작, ${md(e)} 종료 예정`);
  if(/(회신|결정|처리) 필요/.test(t.adj))add('reply',t,`${t.adj}, ${rng(t.segs)}`);
  if(due&&e>due.date)add('late',t,`${md(e)} 종료, ${due.name} ${md(due.date)}`);
  else if(ts&&live(ts)&&e>=st(ts)&&!isF(t)&&!/오픈/.test(t.name)&&(/^[①-⑦]/.test(t.name)||/개발|구현|연계|적재|임베딩|결합/.test(t.name)))add('dev',t,`${md(e)} 종료, ‘${ts.name}’는 ${md(st(ts))} 시작`);
  if(/통합테스트/.test(t.name)){const w=t.segs.reduce((a,[x,y])=>a+wds(dn(x),dn(y)),0);if(w<10)add('test',t,`${rng(t.segs)} 중 실제 근무일 ${w}일`)}
  if(s>=D){const h=[...new Set(t.segs.flat())].filter(x=>off(dn(x)));if(h.length)add('hol',t,h.map(x=>md(x)+' '+(hol.get(x)||'주말')).join(', '))}}
 for(const c in by){const b=by[c];if(b.u&&b[7]&&live(b.u)&&en(b.u)<en(b[7]))add('unit',b.u,`${md(en(b.u))} 종료, ⑦ 품질진단은 ${md(en(b[7]))} 종료`);
  if(b[3]&&live(b[3])){const p=T.filter(p=>p.cat===c&&!p.cc&&!isB(p)&&/제공|변환|업로드$/.test(p.name)&&!/샘플|확정/.test(p.name)&&live(p)&&en(p)>=st(b[3]));if(p.length)add('src',b[3],`${md(st(b[3]))} 적재 시작, ${p.map(p=>`‘${p.name}’ ${md(en(p))} 종료`).join(', ')}`)}
  for(const[x,y]of[[1,2],[2,3],[3,6],[6,7],[7,8],[4,5],[5,6]])if(b[x]&&b[y]&&live(b[y])&&(st(b[y])<st(b[x])||en(b[y])<en(b[x])))add('order',b[y],`${rng(b[y].segs)}, 앞 단계 ‘${b[x].name}’은 ${rng(b[x].segs)}`)}
 for(let i=1;i<7;i++){const a=T.filter(t=>t.cc===i),c={};a.forEach(t=>(c[rng(t.segs)]??=[]).push(t));const k=Object.keys(c);if(k.length>1)add('cc',a[0],k.map(x=>`${x} (${c[x].map(t=>t.cat).join(', ')})`).join(' / '))}
 for(const m of M){if(!m.match)continue;let re;try{re=new RegExp(m.match)}catch{continue}for(const t of T)if(re.test(t.name)&&en(t)!==m.date)add('mile',t,`${md(en(t))} 종료, 마일스톤 ‘${m.name}’은 ${md(m.date)}`)}
 return o}
const acked=f=>cur.acks[f.k]?.sig===f.sig,opened=()=>F.filter(f=>!acked(f));
const doneSet=(t,on)=>on?{st:'완료',done:today()}:{st:st(t)<=today()?'진행 중':'예정',done:''};
const tickOps=(t,set)=>[t,...twins(t)].map(x=>edOp('tasks',x,set));
// ===== 비고: 작업, 그룹, 마일스톤마다 여러 사람이 이름과 함께 남김 =====
const cms=on=>cur.comments.filter(c=>c.on===on).sort((a,b)=>a.at<b.at?1:-1),cmText=on=>cms(on).map(c=>`${c.text} (${c.by}, ${when(c.at)})`).join('\n');
const brief=s=>{s=s.replace(/\s+/g,' ');return s.length>40?s.slice(0,40)+'…':s};
const cmNew=(on,text)=>({c:'comments',add:{id:'c'+Date.now().toString(36)+Math.random().toString(36).slice(2,7),on,by:me,at:new Date().toISOString(),text}});
const cmTitle=on=>on.startsWith('g:')?(g=>g?`${g.no}. ${g.title}`:'')(grp(on.slice(2))):(M.find(m=>m.id===on)?.name)||(t=>t?nm(t):'')(T.find(t=>t.id===on));
const cmCell=on=>{if(be.kind==='view')return'';const l=cms(on),c=l[0];return`<button class="nt${c?'':' no'}" data-n="${esc(on)}" ${c?`title="${esc(cmText(on))}"`:''}>${c?`<b>${esc(c.text)}</b><small>${esc(c.by)} · ${when(c.at)}${l.length>1?` · 외 ${l.length-1}건`:''}</small>`:ro?'':'비고 남기기'}</button>`};
const cmList=on=>cms(on).map(c=>`<li><div>${esc(c.text)}</div><small>${esc(c.by)} · ${when(c.at)}${!ro&&c.by===me?` <button type="button" class="lk" data-cd="${esc(c.id)}">삭제</button>`:''}</small></li>`).join('');
let cmOn=null,cmDraft='';
function cmPanel(on){if(on!==cmOn)cmDraft='';cmOn=on;draft=null;const l=cmList(on);$('pn').hidden=false;$('pn').innerHTML=`<form data-cm="${esc(on)}"><div id="pb"><h2 style="margin-bottom:14px">비고: ${esc(cmTitle(on))}</h2>${ro?'':`<label class="f"><span>${esc(me)} 이름으로 남깁니다</span><textarea id="n-t" rows="4" maxlength="1000" placeholder="의견이나 확인할 내용을 적으세요">${esc(cmDraft)}</textarea></label>`}<ul class="cl">${l||'<li class="none">아직 남긴 비고가 없습니다.</li>'}</ul></div><footer>${ro?'':'<button class="b p">비고 저장</button>'}<button type="button" class="b" id="p-x">닫기</button></footer></form>`;$(ro?'p-x':'n-t').focus()}
// ===== 간트 =====
const filt=()=>$('q').value.trim()||$('fc').value||$('fo').value||$('fs').value;
const vis=()=>{const q=$('q').value.trim().toLowerCase(),c=$('fc').value,o=$('fo').value,s=$('fs').value;return T.filter(t=>(!q||(t.name+' '+t.org+' '+(t.memo||'')+' '+cms(t.id).map(c=>c.text+' '+c.by).join(' ')+' '+t.no).toLowerCase().includes(q))&&(!c||t.cat===c)&&(!o||(o==='재단*'?isF(t):t.org===o))&&(!s||(s==='need'?need(t):s==='rep'?rep(t):s==='cm'?cms(t.id).length:s==='mv'?moved(t)||t.isNew:t.st===s)))};
function range(){const a=[...T.flatMap(t=>[...t.segs.flat(),...t.base.flat()]),...M.map(m=>m.date)].map(dn);let x=Math.min(...a),y=Math.max(...a);return[x-(dow(x)+6)%7,y+7-(dow(y)+6)%7]}
const uniq=l=>{const s=new Set;return l.filter(t=>!t.cc||!s.has(t.cc+t.name)&&s.add(t.cc+t.name))};
const saveView=()=>{if(!cur||!shut)return;if(ADM)return ls.set('adm-tab',tab);if(tab==='gantt'&&!$('gantt').hidden)pos=[$('main').scrollLeft,$('main').scrollTop];ls.set('view',JSON.stringify({shut:[...shut],tab,q:$('q').value,fc:$('fc').value,fo:$('fo').value,fs:$('fs').value,zm:$('zm').value,pos}))};
let vt;const saveSoon=()=>{clearTimeout(vt);vt=setTimeout(saveView,250)};
function gantt(){const D=today(),dd=dn(D),V=vis(),all=!!filt();let b;[x0,b]=range();W=(b-x0)*px;const X=s=>(dn(s)-x0)*px,w=(a,e)=>(dn(e)-dn(a)+1)*px,isShut=k=>!all&&shut.has(k),PAD=be.kind==='view'?360:110;
 let h='';const U=uniq(V.filter(t=>t.st!=='대체'));for(let i=x0,lm='';i<b;i+=7){const s=ds(i),m=s.slice(0,7);if(m!==lm){const one=i+7<b&&ds(i+7).slice(0,7)!==m;h+=`<span class="mo" style="left:${(i-x0)*px}px">${one?'':s.slice(2,4)+'년 '}${+m.slice(5)}월</span>`;lm=m}
  const n=U.filter(t=>t.segs.some(([p,q])=>dn(p)<i+7&&dn(q)>=i)).length;h+=`<span class="wk${dd>=i&&dd<i+7?' now':''}" style="left:${(i-x0)*px}px;width:${7*px}px">${md(s)}</span><span class="ct" title="${md(s)} 주 ${n}건" style="left:${(i-x0)*px}px;width:${7*px-1}px;background:color-mix(in srgb,#005ca1 ${Math.min(40,n)}%,var(--bg))">${n||''}</span>`}
 let L='';for(const[d]of hol)if(dn(d)>=x0&&dn(d)<b)L+=`<div class="ly ho" style="left:calc(var(--L) + ${X(d)}px);width:${px}px"></div>`;
 if(dd>=x0&&dd<b)L+=`<div class="ly td" style="left:calc(var(--L) + ${(dd-x0+.5)*px}px)"></div>`;for(const id of['m3','m4']){const m=M.find(m=>m.id===id);if(m)L+=`<div class="ly gl" style="left:calc(var(--L) + ${X(m.date)+px}px);${id==='m4'?'opacity:.45':''}"></div>`}
 const grid=`width:${W}px;background-image:linear-gradient(90deg,var(--line) 1px,transparent 1px);background-size:${7*px}px 100%`,ms=isShut('g:ms');
 let R=`<div class="row cat${ms?' shutg':''}" data-c="g:ms" style="--c:#33414e"><div class="l"><button class="tg" aria-expanded="${!ms}"><span class="cv"></span><div><b>마일스톤</b></div><i>${M.length}건</i></button></div><div class="tr" style="width:${W+PAD}px"></div></div>`;
 if(!ms)for(const m of[...M].sort((a,b)=>a.date<b.date?-1:1))R+=`<div class="row ms"><div class="l"><button data-m="${esc(m.id)}">${esc(m.name)}${m.scope?` (${esc(m.scope)})`:''}</button></div><div class="tr" style="${grid}"><button data-m="${esc(m.id)}" aria-label="${esc(m.name)} ${md(m.date)}" style="left:${X(m.date)+px/2-6}px">${md(m.date)}${m.date!==m.plan?` (v2안 ${md(m.plan)})`:''}</button></div>${cmCell(m.id)}</div>`;
 const row=(t,kid,kids)=>{const q=need(t,D),e=Math.max(...[...t.segs,...t.base].map(g=>dn(g[1])))+1,k='p:'+t.id;return`<div class="row${t.st==='완료'?' done':t.st==='대체'?' sup':q==='완료 확인'?' late':''}${kid?' kid':''}" data-id="${esc(t.id)}"><div class="l"><label><input type="checkbox" data-k ${t.st==='완료'?'checked':''} ${ro||t.st==='대체'?'disabled':''} aria-label="${esc(t.name)} 완료"></label><button class="nm" data-o title="${esc(t.name)}"><b>${esc(t.name)}</b><small>${q?`<i>${q}</i> · `:rep(t)?`<i>${esc(adj(t))}</i> · `:t.st==='진행 중'?'진행 중 · ':t.st==='대체'?'재계획됨 · ':''}${esc(t.org)}${cms(t.id).length?` · 비고 ${cms(t.id).length}`:''}</small></button>${kids?`<button class="pc" data-c="${esc(k)}" aria-expanded="${!isShut(k)}" aria-label="세부 작업 ${kids}건 접기/펼치기" title="세부 작업 ${kids}건"><span class="cv"></span></button>`:''}</div><div class="tr" style="${grid}">`
  +t.base.filter(g=>!t.segs.some(x=>same(x,g))).map(([p,z])=>`<div class="ba" title="기존 WBS v1.7 ${md(p)}~${md(z)}" style="left:${X(p)}px;width:${w(p,z)}px"></div>`).join('')
  +t.segs.map(([p,z],i)=>`<button class="br" data-s="${i}" aria-label="${esc(t.name)} ${md(p)}~${md(z)}" style="--c:${col(t)};left:${X(p)}px;width:${w(p,z)}px">${t.st==='완료'?'✓':''}</button>`).join('')
  +`<span class="tx" style="left:${(e-x0)*px+7}px">${rng(t.segs)}${moved(t)||t.isNew?` <b>${esc(adj(t))}</b>`:''}</span></div>${cmCell(t.id)}</div>`};
 const bar=l=>{const s=l.map(st).sort()[0],e=l.map(en).sort().at(-1),n=l.filter(t=>t.st!=='대체'),p=n.length?n.filter(t=>t.st==='완료').length/n.length*100:0;return[`<div class="sm" style="left:${X(s)}px;width:${w(s,e)}px"><u style="width:${p}%"></u></div>`,X(e)+px+8,`${md(s)}~${md(e)}`]};
 for(const g of G){const a=V.filter(t=>t.cat===g.id);if(!a.length)continue;const k='g:'+g.id,sh=isShut(k),n=a.filter(t=>t.st!=='대체'),[B,x,tx]=bar(a);
  R+=`<div class="row cat${sh?' shutg':''}" data-c="${esc(k)}" style="--c:${g.color}"><div class="l"><button class="tg" aria-expanded="${!sh}"><span class="cv"></span><div><b>${g.no}. ${esc(g.title)}</b><small>${esc(g.desc)}</small></div><i>완료 ${n.filter(t=>t.st==='완료').length}/${n.length}</i></button></div><div class="tr" style="width:${W+PAD}px">${B}<span class="gt" style="left:${x}px">${sh?tx:''}${g.memo?`${sh?' · ':''}메모: ${esc(g.memo.replace(/\n/g,', '))}`:''}</span></div>${cmCell(k)}</div>`;
  if(sh)continue;const main=a.filter(t=>!t.cc),cc=a.filter(t=>t.cc);
  for(const t of main){if(t.parent&&main.some(p=>p.id===t.parent)&&isShut('p:'+t.parent))continue;R+=row(t,!!t.parent,main.filter(x=>x.parent===t.id).length)}
  if(cc.length){const k='c:'+g.id,s=isShut(k),[B,x,tx]=bar(cc);R+=`<div class="row cat sub${s?' shutg':''}" data-c="${esc(k)}" style="--c:${g.color}"><div class="l"><button class="tg" aria-expanded="${!s}"><span class="cv"></span><div>공통코드 작업 (모든 카테고리 같은 기간)</div><i>${cc.filter(t=>t.st==='완료').length}/${cc.length}</i></button></div><div class="tr" style="width:${W+PAD}px">${s?B+`<span class="gt" style="left:${x}px;top:8px">${tx}</span>`:''}</div></div>`;if(!s)for(const t of cc)R+=row(t,true,0)}}
 if(!V.length)R+='<p class="empty">조건에 맞는 작업이 없습니다.</p>';
 const ae=document.activeElement,fr=ae?.closest?.('#gantt .row'),fi=fr?.dataset.id,fn=ae?.dataset?.n,fc=ae?.closest?.('#gantt [data-c]')?.dataset.c,fk=ae?.matches?.('[data-k]')?'[data-k]':ae?.matches?.('.br')?'.br':'[data-o]';
 $('gantt').innerHTML=`<div class="in${be.kind==='view'?'':' wn'}" style="width:calc(var(--L) + ${W+PAD+(be.kind==='view'?0:340)}px)"><div class="hd"><div class="hl"><span style="font-weight:600">${V.length}건</span><span>주차별 동시 작업 (공통코드 중복 제외)</span></div><div class="ht2" style="width:${W}px">${h}</div>${be.kind==='view'?'':'<div class="nh">비고</div>'}</div>${R}${L}</div>`;
 $('fold').disabled=all;$('fold').textContent=G.some(g=>!shut.has('g:'+g.id))?'모두 접기':'모두 펼치기';
 if($('pn').hidden){const q=s=>$('gantt').querySelector(s);(fn?q(`[data-n="${CSS.escape(fn)}"]`):fc?q(`button[data-c="${CSS.escape(fc)}"],[data-c="${CSS.escape(fc)}"] .tg`):fi?q(`[data-id="${CSS.escape(fi)}"] ${fk}`):null)?.focus({preventScroll:true})}}
$('fold').onclick=()=>{if(G.some(g=>!shut.has('g:'+g.id)))for(const g of G)shut.add('g:'+g.id);else shut.clear();gantt();$('main').scrollTop=0;saveView()};
const toNow=()=>{$('main').scrollLeft=(dn(today())-x0-10)*px};$('now').onclick=toNow;
$('gantt').onchange=e=>{const r=e.target.closest('[data-id]');if(!r||!e.target.matches('[data-k]'))return;const t=T.find(t=>t.id===r.dataset.id),on=e.target.checked,o=tickOps(t,doneSet(t,on));if(!save(o,`${nm(t)}: ${on?'완료로 체크':'완료 체크 해제'}${o.length>1?` (같은 공통코드 작업 ${o.length}건)`:''}`))render()};
let skip=false;
$('gantt').onclick=e=>{if(skip)return skip=false;const n=e.target.closest('[data-n]');if(n){if(!ro||cms(n.dataset.n).length)cmPanel(n.dataset.n);return}const m=e.target.closest('[data-m]');if(m)return mileEdit(m.dataset.m);
 const c=e.target.closest('[data-c]');if(c){if(filt())return toast('검색이나 필터를 쓰는 동안에는 모두 펼쳐서 보여줍니다.');const k=c.dataset.c;shut.has(k)?shut.delete(k):shut.add(k);gantt();return saveView()}
 const r=e.target.closest('[data-id]');if(r&&e.target.closest('.nm,.br'))edit(r.dataset.id)};
$('gantt').onpointerdown=e=>{const b=e.target.closest('.br');if(!b||ro||e.pointerType==='touch'||e.button)return;const r=b.getBoundingClientRect(),o=e.clientX-r.left,z=Math.min(8,r.width/4),t=T.find(t=>t.id===b.closest('[data-id]').dataset.id);drag={b,t,i:+b.dataset.s,x:e.clientX,m:o<z?'l':o>r.width-z?'r':'m'};b.setPointerCapture(e.pointerId);skip=false};
$('gantt').onpointermove=e=>{if(!drag)return;const{b,t,i,m}=drag,k=Math.round((e.clientX-drag.x)/px);if(!k&&!drag.on)return;drag.on=true;let[a,z]=t.segs[i],A=dn(a),Z=dn(z);
 if(m==='m'){const L=Math.max(1,wds(A,Z));if(k){A=k>0?fwd(A+k):back(A+k);Z=step(A,L-1)}}else if(m==='l')A=Math.min(k>0?fwd(A+k):back(A+k),Z);else Z=Math.max(k>0?fwd(Z+k):back(Z+k),A);
 drag.n=[ds(A),ds(Z)];b.style.left=(A-x0)*px+'px';b.style.width=(Z-A+1)*px+'px';const p=$('tip');p.hidden=false;p.textContent=`${md(ds(A))}~${md(ds(Z))} · 근무일 ${wds(A,Z)}일`;p.style.left=Math.min(e.clientX+12,innerWidth-170)+'px';p.style.top=e.clientY-34+'px'};
$('gantt').onpointerup=$('gantt').onpointercancel=e=>{if(!drag)return;const{t,i,n,on}=drag;drag=null;$('tip').hidden=true;if(!on)return;skip=true;setTimeout(()=>skip=false,50);
 if(e.type==='pointercancel'||!n||same(n,t.segs[i]))return render();const g=clone(t.segs);g[i]=n;if(i&&g[i-1][1]>=n[0]||g[i+1]&&g[i+1][0]<=n[1])return toast('같은 작업의 다른 구간과 겹칩니다.'),render();
 const l=linked(t);save([t,...l].map(x=>edOp('tasks',x,{segs:g})),`${nm(t)}: ${rng(t.segs)} → ${rng(g)}${l.length?` (공통코드라 ${l.length+1}개 카테고리 함께 변경)`:''}`)};
// ===== 편집 패널 =====
const FLD=['name','cat','org','adj','segs','st','memo','done'];
function edit(id){const t=T.find(t=>t.id===id);if(!t)return;draft={id,t:clone(t),old:clone(t),rip:false,link:linked(t).length>0};panel()}
$('add').onclick=()=>{const s=ds(fwd(dn(today()))),t={name:'',cat:$('fc').value||G[0].id,org:'구축사',adj:'추가',st:'예정',memo:'',done:'',segs:[[s,ds(step(dn(s),4))]]};draft={id:null,nid:'n'+Date.now().toString(36)+Math.random().toString(36).slice(2,6),t,old:clone(t)};panel()};
const shift=()=>draft.id&&en(draft.t)!==en(draft.old)?wdiff(en(draft.old),en(draft.t)):0;
const followers=()=>draft.id&&!draft.old.cc?T.filter(x=>x.id!==draft.id&&!x.cc&&x.cat===draft.old.cat&&live(x)&&st(x)>st(draft.old)):[];
const links=()=>draft.id?linked(draft.old):[];
function plan(){const{id,t,old,rip,link}=draft;if(!id)return[{c:'tasks',add:{...t,name:t.name.trim(),id:draft.nid,isNew:true,no:Math.max(...cur.tasks.map(t=>t.no||0))+1,ord:1e5+Math.max(...cur.tasks.map(t=>t.no||0)),parent:'',cc:0,plan:[],base:[],prev:'(없음)',adj0:'',diff:'',basis:''}}];
 const p={},ops=[];for(const k of FLD)if(!same(t[k]??'',old[k]??''))p[k]=t[k];if(Object.keys(p).length)ops.push(edOp('tasks',old,p));if(p.segs&&link)for(const x of links())ops.push(edOp('tasks',x,{segs:t.segs}));
 if(p.st&&t.cc)for(const x of twins(old))ops.push({c:'tasks',id:x.id,set:{...ops.find(o=>o.id===x.id)?.set,st:t.st,done:t.done},was:pick(x,['segs','st','done'])});const k=shift();if(rip&&k)for(const x of followers())ops.push(edOp('tasks',x,{segs:x.segs.map(g=>moveSeg(g,k))}));return ops}
const bad=()=>{const g=draft.t.segs;if(!draft.t.name.trim())return'작업명을 입력하세요.';if(!draft.t.org.trim())return'업체를 입력하세요.';for(let i=0;i<g.length;i++){if(!g[i][0]||!g[i][1])return'시작일과 종료일을 입력하세요.';if(g[i][0]<'2020'||g[i][1]>'2040')return'날짜의 연도를 확인하세요.';if(g[i][0]>g[i][1])return'종료일이 시작일보다 빠릅니다.';if(i&&g[i-1][1]>=g[i][0])return'두 구간이 겹치거나 순서가 바뀌었습니다.'}return''};
const f_=(l,h)=>`<label class="f"><span>${l}</span>${h}</label>`;
function panel(){const{t,id,old}=draft,P=$('pn'),dis=ro?'disabled':'';P.hidden=false;const sel=(k,a)=>`<select id="p-${k}" data-f="${k}" ${dis}>${a.map(([v,l])=>`<option value="${esc(v)}" ${v===t[k]?'selected':''}>${esc(l)}</option>`).join('')}</select>`;
 P.innerHTML=`<form><div id="pb"><h2 style="margin-bottom:14px">${id?esc(`${t.no}. ${t.name}`):'작업 추가'}</h2>
 ${f_('작업명',`<input id="p-name" data-f="name" value="${esc(t.name)}" ${dis}>`)}<div class="two">${f_('카테고리',t.cc?`<input value="${esc(t.cat)}" disabled>`:sel('cat',G.map(g=>[g.id,g.id])))}${f_('업체',`<input id="p-org" data-f="org" list="orgs" value="${esc(t.org)}" ${dis}>`)}</div><datalist id="orgs">${[...new Set(T.map(t=>t.org))].map(o=>`<option value="${esc(o)}">`).join('')}</datalist>
 ${t.segs.map((g,i)=>`<div class="two">${f_(i?'시작일 (2차 구간)':'시작일',`<input type="date" id="p-a${i}" data-g="${i},0" value="${esc(g[0])}" ${dis}>`)}${f_(i?'종료일 (2차 구간)':'종료일',`<input type="date" id="p-b${i}" data-g="${i},1" value="${esc(g[1])}" ${dis}>`)}</div>`).join('')}
 <p class="ed" style="margin:-4px 0 14px"><button type="button" class="b" id="p-seg">${t.segs.length<2?'구간 나누기':'2차 구간 삭제'}</button></p><div id="p-rip"></div><div id="p-imp"></div>
 <div class="two">${f_('상태',sel('st',[['예정','예정'],['진행 중','진행 중'],['완료','완료'],['대체','재계획됨']]))}${f_('완료 확인일',`<input type="date" id="p-done" data-f="done" value="${esc(t.done)}" ${dis}>`)}</div>
 ${f_('조정 (엑셀의 조정 열)',`<input id="p-adj" data-f="adj" value="${esc(t.adj)}" ${dis}>`)}${t.memo?f_('메모',`<textarea id="p-memo" data-f="memo" rows="2" ${dis}>${esc(t.memo)}</textarea>`):''}${be.kind==='view'?'':`${ro?'':f_(`비고 (${esc(me)} 이름으로 남김)`,`<textarea id="p-note" rows="2" maxlength="1000">${esc(draft.note||'')}</textarea>`)}${id&&cms(id).length?`<ul class="cl">${cmList(id)}</ul>`:''}`}
 ${id&&!t.isNew?`<dl class="bs"><dt>기존 WBS v1.7</dt><dd>${old.base.length?rng(old.base):'없음'}</dd><dt>직전안</dt><dd>${esc(old.prev)}</dd><dt>v2안</dt><dd>${rng(old.plan)}${old.diff&&old.diff!=='유지'?` (${esc(old.diff)})`:''}</dd>${old.basis?`<dt>비고(근거)</dt><dd>${esc(old.basis)}</dd>`:''}</dl>`:''}${id?hList(id):''}</div>
 <footer>${ro?'':'<button class="b p" id="p-save">저장</button>'}<button type="button" class="b" id="p-x">닫기</button><span class="sp"></span>${id?'<button type="button" class="b d ed" id="p-del">삭제</button>':''}</footer></form>`;impact();(t.name?$('p-x'):$('p-name')).focus()}
function impact(){const e=bad(),k=e?0:shift(),fo=k?followers():[],li=!e&&draft.id&&!same(draft.t.segs,draft.old.segs)?links():[];
 $('p-rip').innerHTML=(li.length?`<label class="ck"><input type="checkbox" id="p-l" ${draft.link?'checked':''}><span>다른 카테고리의 같은 공통코드 작업 ${li.length}건도 같은 기간으로 변경</span></label>`:'')+(fo.length?`<label class="ck"><input type="checkbox" id="p-r" ${draft.rip?'checked':''}><span>이 작업보다 늦게 시작하는 ${esc(draft.old.cat)} 작업 ${fo.length}건도 근무일 ${Math.abs(k)}일 ${k>0?'뒤로':'앞으로'} 이동 (공통코드 제외)</span></label>`:'');
 if(ro)return;let h;if(e)h=`<span class="bad">${e}</span>`;else{const d=clone(cur);apply(d,plan());const was=new Set(F.map(f=>f.k)),now=checks(d),nk=new Set(now.map(f=>f.k)),a=now.filter(f=>!was.has(f.k)),z=F.filter(f=>!nk.has(f.k));
  h=`근무일 ${draft.t.segs.reduce((s,[a,b])=>s+wds(dn(a),dn(b)),0)}일`;if(a.length)h+=`<br><span class="bad">저장하면 새로 생기는 점검 항목 ${a.length}건</span><ul>${a.slice(0,6).map(f=>`<li>${esc(f.name)}: ${esc(RULES[f.r][0])}</li>`).join('')}${a.length>6?`<li>외 ${a.length-6}건</li>`:''}</ul>`;if(z.length)h+=`<br>해소되는 점검 항목 ${z.length}건`}
 $('p-imp').innerHTML=`<div class="imp">${h}</div>`}
function close(){$('pn').hidden=true;$('pn').innerHTML='';draft=null;cmOn=null}
$('pn').oninput=e=>{const x=e.target;if(x.id==='n-t'){cmDraft=x.value;return}if(!draft)return;if(x.id==='p-note'){draft.note=x.value;return}if(x.id==='p-r'){draft.rip=x.checked;return impact()}if(x.id==='p-l'){draft.link=x.checked;return impact()}
 if(x.dataset.g){const[i,j]=x.dataset.g.split(',');draft.t.segs[i][j]=x.value}else if(x.dataset.f){const k=x.dataset.f;draft.t[k]=x.value;if(k==='st'){draft.t.done=x.value==='완료'?draft.t.done||today():'';$('p-done').value=draft.t.done}}else return;impact()};
$('pn').onclick=e=>{const i=e.target.id,cd=e.target.dataset.cd;if(cd){const c=cur.comments.find(c=>c.id===cd);if(!e.target.dataset.y){e.target.dataset.y=1;e.target.textContent='한 번 더 누르면 삭제';return}if(c&&save([{c:'comments',del:c}],`${cmTitle(c.on)}: 비고 삭제`))draft?panel():cmPanel(c.on);return}
 if(i==='p-x')close();else if(i==='p-seg'){const g=draft.t.segs;if(g.length>1)g.pop();else{const s=step(dn(g[0][1]||today()),6);g.push([ds(s),ds(step(s,4))])}panel()}
 else if(i==='p-del'){if(e.target.dataset.y){if(save([edOp('tasks',draft.old,{del:true})],`${nm(draft.old)}: 작업 삭제`))close()}else{e.target.dataset.y=1;e.target.textContent='한 번 더 누르면 삭제'}}};
$('pn').onsubmit=e=>{e.preventDefault();if(e.target.dataset.cm){const on=e.target.dataset.cm,x=$('n-t').value.trim();if(!x)return toast('비고 내용을 적으세요.');if(save([cmNew(on,x)],`${cmTitle(on)}: 비고 “${brief(x)}”`)){cmDraft='';close()}return}if(e.target.dataset.m){const m=M.find(m=>m.id===e.target.dataset.m),name=$('m-n').value.trim(),date=$('m-d').value;if(!name||!date)return toast('이름과 날짜를 입력하세요.');const s={};if(name!==m.name)s.name=name;if(date!==m.date)s.date=date;if(!Object.keys(s).length||save([edOp('milestones',m,s)],`마일스톤 ${m.name}: ${s.name?`이름을 ${name}(으)로 `:''}${s.date?`${md(m.date)} → ${md(date)}`:''}`))close();return}
 const b=bad();if(b)return toast(b);const ops=plan(),nt=(draft.note||'').trim(),{old,t,id}=draft,rel=ops.length-1;if(nt)ops.push(cmNew(id||draft.nid,nt));if(!ops.length)return close();const l=[];if(!same(old.segs,t.segs))l.push(rng(old.segs)+' → '+rng(t.segs));if(old.st!==t.st)l.push(old.st+' → '+t.st);if(old.name!==t.name)l.push('작업명 변경');if(old.org!==t.org)l.push('업체 변경');if(old.cat!==t.cat)l.push('카테고리 변경');if(old.memo!==t.memo)l.push('메모 수정');if(rel>0)l.push(`관련 작업 ${rel}건 함께 변경`);if(nt)l.push(`비고 “${brief(nt)}”`);
 if(save(ops,id?`${nm(t)}: ${l.join(', ')||'항목 수정'}`:`${nm(t)}: 작업 추가 (${rng(t.segs)})`))close()};
function mileEdit(id){const m=M.find(m=>m.id===id);draft=null;$('pn').hidden=false;$('pn').innerHTML=`<form data-m="${esc(id)}"><div id="pb"><h2 style="margin-bottom:14px">마일스톤</h2>${f_('이름',`<input id="m-n" value="${esc(m.name)}" ${ro?'disabled':''}>`)}${f_('날짜',`<input type="date" id="m-d" value="${esc(m.date)}" ${ro?'disabled':''}>`)}<p class="bs">v2안 ${md(m.plan)}${m.scope?` · ${esc(m.scope)}`:''}</p>${hList(m.id)}</div><footer>${ro?'':'<button class="b p">저장</button>'}<button type="button" class="b" id="p-x">닫기</button></footer></form>`;$('p-x').focus()}
addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('pn').hidden)close()});
// ===== 점검 화면 =====
function check(){const o=opened(),hid=F.filter(acked),[a,b]=range(),wk=[],B=uniq(T.filter(t=>isB(t)&&t.st!=='대체'));for(let i=a;i<b;i+=7)wk.push([i,B.filter(t=>t.segs.some(([p,q])=>dn(p)<i+7&&dn(q)>=i)).length]);const mx=Math.max(...wk.map(w=>w[1]),1),pk=wk.filter(w=>w[1]===mx).map(w=>md(ds(w[0])));
 let h=`<section><h2>구축사 작업은 ${pk.join(', ')} 주에 ${mx}건으로 가장 많이 겹칩니다</h2><p>그 주에 걸쳐 있는 구축사 작업 수입니다. 카테고리마다 반복 표기된 공통코드 작업은 한 번만 셉니다.</p><div style="padding-top:22px"><div class="ch">${wk.map(([i,n])=>`<div class="${n===mx?'hot':''}" style="height:${n/mx*100}%" title="${md(ds(i))} 주 ${n}건">${n===mx?`<span>${n}</span>`:''}</div>`).join('')}</div><div class="cx">${wk.map(([i],j)=>`<span>${j%5===0?md(ds(i)):''}</span>`).join('')}</div></div></section>`;
 const mg=G.filter(g=>g.memo);if(mg.length)h+=`<section><h2>엑셀 셀 메모의 목표 시점과 현재 일정</h2><p>메모와 일정 중 어느 쪽이 맞는지는 담당자 판단이 필요합니다.</p><div class="scroll"><table><thead><tr><th>카테고리</th><th>메모</th><th>오픈·최종 완료</th></tr></thead><tbody>${mg.map(g=>{const l=T.filter(t=>t.cat===g.id&&!t.cc&&t.st!=='대체'),e=l.map(en).sort().at(-1);return`<tr><td>${g.no}. ${esc(g.title)}</td><td>${esc(g.memo.replace(/\n/g,', '))}</td><td>${e?md(e):''} ${esc(l.filter(t=>en(t)===e).map(t=>t.name).slice(0,2).join(', '))}</td></tr>`}).join('')}</tbody></table></div></section>`;
 for(const r in RULES){const l=o.filter(f=>f.r===r);if(!l.length)continue;const bk=r==='over'||r==='start';h+=`<section><div class="sh"><h2>${RULES[r][0]} <span>${l.length}건</span></h2>${bk?`<button class="b ed" data-bulk="${r}">선택 항목 ${r==='over'?'완료':'진행 중'} 처리</button>`:''}</div>${RULES[r][1]?`<p>${RULES[r][1]}</p>`:''}${l.map(f=>`<div class="it">${bk?`<input type="checkbox" class="ed" data-pick="${r}" value="${esc(f.id)}" aria-label="${esc(f.name)} 선택">`:''}<button class="g" data-e="${esc(f.id)}"><b>${esc(f.name)}</b><small>${esc(f.cats.join(', '))} · ${esc(f.org)} · ${esc(f.m)}</small></button>${bk||r==='reply'?'':`<button class="b ed" data-ack="${esc(f.k)}">문제없음</button>`}</div>`).join('')}</section>`}
 if(!o.length)h+='<section><h2>남은 점검 항목이 없습니다</h2></section>';
 if(hid.length)h+=`<section><h2>‘문제없음’으로 넘긴 항목 ${hid.length}건</h2><p>해당 날짜가 바뀌면 다시 점검 목록에 나타납니다.</p>${hid.map(f=>`<div class="it"><div class="g"><b>${esc(f.name)}</b><small>${esc(RULES[f.r][0])} · ${esc(f.m)}${cur.acks[f.k].by?' · '+esc(cur.acks[f.k].by):''}</small></div><button class="b ed" data-un="${esc(f.k)}">다시 보기</button></div>`).join('')}</section>`;
 const p=new Set([...$('check').querySelectorAll('[data-pick]:checked')].map(x=>x.value));$('check').innerHTML=h;for(const x of $('check').querySelectorAll('[data-pick]'))x.checked=p.has(x.value)}
$('check').onclick=e=>{const d=e.target.closest('button')?.dataset;if(!d)return;if(d.e)return edit(d.e);const f=F.find(f=>f.k===(d.ack||d.un)),was=f&&cur.acks[f.k]||null;
 if(d.ack)save([{c:'acks',id:f.k,set:{sig:f.sig,by:me},was}],`점검 문제없음: ${nm(f.t)} (${RULES[f.r][0]})`);if(d.un)save([{c:'acks',id:f.k,set:null,was}],`점검 다시 보기: ${nm(f.t)}`);
 if(d.bulk){const s=[...$('check').querySelectorAll(`[data-pick="${d.bulk}"]:checked`)].map(x=>T.find(t=>t.id===x.value)).filter(Boolean);if(!s.length)return toast('처리할 작업을 먼저 선택하세요.');const ov=d.bulk==='over';save(s.flatMap(t=>tickOps(t,ov?doneSet(t,true):{st:'진행 중'})),`${s.length}건 ${ov?'완료':'진행 중'} 처리: ${s.map(nm).join(', ')}`)}};
// ===== 변경 내역 =====
let logAt='';
function logs(){const mv=T.filter(t=>moved(t)||t.isNew),mm=M.filter(m=>m.date!==m.plan),del=cur.tasks.filter(t=>t.del),n=mv.length+mm.length+del.length,btn=(id,s)=>`<td><button class="b ed" data-rv="${esc(id)}">${s}</button></td>`,v2=T.filter(t=>t.diff&&t.diff!=='유지'),op=$('log').querySelector('#vx')?.open,gcOpen=$('gc')?.open,hf=document.activeElement?.id==='hq',hq=$('hq')?.value||'';
 $('log').innerHTML=`<section><h2>v2안(12/23) 이후 바뀐 일정 ${n}건</h2>${n?`<div class="scroll"><table><thead><tr><th>작업</th><th>기존 WBS v1.7</th><th>v2안</th><th>현재</th><th>변경</th><th></th></tr></thead><tbody>${mm.map(m=>`<tr><td>마일스톤 ${esc(m.name)}</td><td></td><td class="n">${md(m.plan)}</td><td class="n">${md(m.date)}</td><td class="n">${m.date>m.plan?'연기':'당김'}</td>${btn(m.id,'v2안으로')}</tr>`).join('')}${mv.map(t=>`<tr><td>${esc(t.name)}<br><small>${esc(t.cat)} · ${esc(t.org)}</small></td><td class="n">${t.base.length?rng(t.base):'없음'}</td><td class="n">${t.isNew?'없음':rng(t.plan)}</td><td class="n">${rng(t.segs)}</td><td class="n">${esc(adj(t))}</td>${t.isNew?'<td></td>':btn(t.id,'v2안으로')}</tr>`).join('')}${del.map(t=>`<tr><td>${esc(nm(t))}</td><td></td><td class="n">${t.isNew?'없음':rng(t.plan)}</td><td>삭제됨</td><td>삭제</td>${btn(t.id,'복원')}</tr>`).join('')}</tbody></table></div>`:'<p>아직 옮긴 일정이 없습니다. 간트에서 막대를 끌거나 작업을 눌러 날짜를 고치면 여기에 모입니다.</p>'}</section>
 <section><div class="sh"><h2>수정 기록 ${cur.hist.length}건</h2><input id="hq" type="search" placeholder="이름, 작업, 내용 검색" aria-label="수정 기록 검색" value="${esc(hq)}" style="width:240px"></div><div class="scroll"><table class="ht3"><thead><tr><th>일시</th><th>수정한 사람</th><th>대상</th><th>수정 내용</th></tr></thead><tbody id="hb"></tbody></table></div><p id="hn"></p></section>
 <section><details id="gc" ${gcOpen?'open':''}><summary>GitHub 커밋 (최근 50건, 이전 기록 포함)</summary><div id="cm">${commits.map(c=>{const u=/^https:\/\/github\.com\//.test(c.html_url||'')?c.html_url:'';return`<div class="it"><div class="g"><b>${esc(c.commit.message.split('\n')[0])}</b><small>${when(c.commit.author.date)} · ${esc(c.commit.author.name)}${u?` · <a href="${esc(u)}" target="_blank" rel="noopener noreferrer">GitHub에서 보기</a>`:''}</small></div></div>`}).join('')||'<p>불러오는 중이거나 기록이 없습니다.</p>'}</div></details></section>
 <section><details id="vx" ${op?'open':''}><summary>직전안에서 v2안으로 바뀐 항목${be.kind==='view'?'':'과 근거'} ${v2.length}건</summary><div class="scroll"><table><thead><tr><th>작업</th><th>직전안</th><th>v2안</th><th>변경</th>${be.kind==='view'?'':'<th>비고(근거)</th>'}</tr></thead><tbody>${v2.map(t=>`<tr><td>${esc(t.name)}<br><small>${esc(t.cat)} · ${esc(t.org)}</small></td><td>${esc(t.prev)}</td><td class="n">${rng(t.plan)}</td><td>${esc(t.diff)}</td>${be.kind==='view'?'':`<td style="min-width:260px">${esc(t.basis)}</td>`}</tr>`).join('')}</tbody></table></div></details></section>`;
 histRows();if(hf){$('hq').focus();$('hq').setSelectionRange(9e3,9e3)}
 if(logAt!==sha){logAt=sha;be.commits().then(c=>{commits=c;if(tab==='log'&&be)logs()}).catch(()=>{logAt='';toast('수정 기록을 불러오지 못했습니다.')})}}
function histRows(){const q=$('hq').value.trim().toLowerCase(),l=[...cur.hist].reverse().filter(h=>!q||(h.by+' '+h.name+' '+h.text).toLowerCase().includes(q));$('hb').innerHTML=l.slice(0,300).map(h=>`<tr><td class="n">${when(h.at)}</td><td class="n">${esc(h.by)}</td><td>${esc(h.name)}</td><td>${esc(h.text)}</td></tr>`).join('')||`<tr><td colspan="4">${q?'검색 결과가 없습니다.':'아직 기록이 없습니다. 이제부터 일정, 상태, 비고, 기준·가정을 고치면 여기에 남습니다.'}</td></tr>`;$('hn').textContent=l.length>300?`최근 300건만 보여줍니다. 검색하면 나머지에서도 찾습니다.`:''}
if(ADM)$('log').oninput=e=>{if(e.target.id==='hq')histRows()};
if(ADM)$('log').onclick=e=>{const id=e.target.closest('[data-rv]')?.dataset.rv;if(!id)return;const m=M.find(m=>m.id===id);if(m)return save([edOp('milestones',m,{date:m.plan})],`마일스톤 ${m.name}: v2안으로 복귀`);const t=cur.tasks.find(t=>t.id===id);t.del?save([edOp('tasks',t,{del:null})],`${nm(t)}: 작업 복원`):save([edOp('tasks',t,{segs:t.plan,adj:t.adj0})],`${nm(t)}: v2안 일정으로 복귀`)};
// ===== 기준·가정 =====
function note(){if(noteEd)return;const c=cur.commonCodes;$('note').innerHTML=`<section><div class="sh"><h2>기준·가정</h2><button class="b ed" data-ne>편집</button></div><ul>${cur.notes.map(n=>`<li>${esc(n)}</li>`).join('')}</ul></section>${c?.length?`<section><h2>공통코드 작업 (모든 카테고리 같은 기간)</h2><p>${esc(cur.commonNote)}</p><div class="scroll"><table style="min-width:1500px"><thead><tr>${c[0].map(x=>`<th>${esc(x)}</th>`).join('')}</tr></thead><tbody>${c.slice(1).map(r=>`<tr>${r.map(x=>`<td>${esc(x)}</td>`).join('')}</tr>`).join('')}</tbody></table></div></section>`:''}`}
if(ADM)$('note').onclick=e=>{const t=e.target;if(t.matches('[data-ne]')){noteEd=clone(cur.notes);$('note').innerHTML=`<h2>기준·가정</h2><p>한 줄에 한 항목씩 적습니다.</p><textarea id="nt" aria-label="기준·가정">${esc(noteEd.join('\n'))}</textarea><p style="margin-top:12px"><button class="b p" data-ns>저장</button> <button class="b" data-nx>취소</button></p>`;$('nt').focus()}
 else if(t.matches('[data-ns]')){const l=$('nt').value.split('\n').map(s=>s.trim()).filter(Boolean),was=noteEd;noteEd=false;if(!same(l,was))save([{c:'notes',set:l,was}],'기준·가정 수정');note()}else if(t.matches('[data-nx]')){noteEd=false;note()}};
// ===== 화면 =====
function render(){if(!cur||drag)return;hol=new Map(Object.entries(cur.holidays));G=cur.groups;T=sorted(cur);M=cur.milestones;F=checks(cur);const o=opened(),D=today(),nx=[...M].sort((a,b)=>a.date<b.date?-1:1).find(m=>m.date>=D),n=T.filter(t=>t.st!=='대체');
 document.body.classList.toggle('ro',ro);$('ttl').textContent=ADM?APP+' 관리':cur.title;
 $('kp').innerHTML=[...(nx?[[`${md(nx.date)} ${nx.name.split(' · ')[0]}까지`,dn(nx.date)-dn(D)+'일']]:[]),['완료 확인',`${n.filter(t=>t.st==='완료').length}/${n.length}`],['점검 항목',o.length]].map(([a,b])=>`<div><dt>${esc(a)}</dt><dd>${b}</dd></div>`).join('');if($('cn'))$('cn').textContent=o.length||'';
 for(const[i,l,a]of[['fc','전체 카테고리',G.map(g=>[g.id,g.id])],['fo','전체 업체',[['재단*','재단 전체'],...[...new Set(T.map(t=>t.org))].map(x=>[x,x])]]]){const v=$(i).value;$(i).innerHTML=`<option value="">${l}</option>`+a.map(([x,y])=>`<option value="${esc(x)}" ${x===v?'selected':''}>${esc(y)}</option>`).join('')}
 for(const b of $('tabs').querySelectorAll('[data-t]')){b.setAttribute('aria-selected',b.dataset.t===tab);if(b.dataset.t===tab)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current')}for(const i of TABS)$(i).hidden=i!==tab;if(ADM)$('add').hidden=true;$('tools').querySelectorAll('input,select,#now,#fold').forEach(x=>x.hidden=tab!=='gantt');
 ({gantt,check,log:logs,note,key(){}})[tab]();if(first&&tab==='gantt'){first=false;pos?$('main').scrollTo(...pos):toNow()}}
$('tabs').onclick=e=>{const b=e.target.closest('[data-t]');if(!b||!cur)return;if(noteEd)return toast('기준·가정 편집을 저장하거나 취소한 뒤 옮기세요.');saveView();tab=b.dataset.t;$('main').scrollTo(0,0);render();if(tab==='gantt'&&pos)$('main').scrollTo(...pos);saveView()};
for(const i of['q','fc','fo','fs'])$(i).addEventListener('input',()=>{if(cur){gantt();saveSoon()}});
$('zm').onchange=()=>{px=+$('zm').value;if(cur){gantt();toNow();saveView()}};
$('main').addEventListener('scroll',()=>{if(tab==='gantt')saveSoon()},{passive:true});addEventListener('pagehide',saveView);
let day=today();setInterval(()=>{if(day!==today()){day=today();if($('pn').hidden)render()}},6e4);
// ===== 엑셀 =====
const lib=()=>window.ExcelJS?Promise.resolve():new Promise((r,j)=>{const s=document.createElement('script');s.src='exceljs.min.js?v=7';s.onload=r;s.onerror=j;document.head.append(s)});
function book(){const wb=new ExcelJS.Workbook(),ws=wb.addWorksheet('간트차트',{properties:{outlineLevelRow:2,outlineProperties:{summaryBelow:false}},views:[{state:'frozen',xSplit:5,ySplit:5}],pageSetup:{orientation:'landscape',paperSize:8,fitToPage:true,fitToWidth:1,fitToHeight:0,printTitlesRow:'3:5'}}),D=today(),[a,b]=range(),wk=[];for(let i=a;i<b;i+=7)wk.push(i);const LC=5+wk.length,m3=M.find(m=>m.id==='m3'),m4=M.find(m=>m.id==='m4');
 const ar=c=>'FF'+c.slice(1).toUpperCase(),fill=c=>({type:'pattern',pattern:'solid',fgColor:{argb:ar(c)}}),hat={type:'pattern',pattern:'lightUp',fgColor:{argb:'FF9E9E9E'},bgColor:{argb:'FFFFFFFF'}},font=(o={})=>({name:'맑은 고딕',size:9,...o}),thin={style:'thin',color:{argb:'FFD9D9D9'}};
 const set=(r,c,v,o={})=>{const x=ws.getCell(r,c);if(v!==undefined)x.value=v;x.font=font(o.f);if(o.bg)x.fill=fill(o.bg);x.alignment={vertical:'middle',horizontal:o.h||'center'};return x};
 [4,9,16,47,12].forEach((w,i)=>ws.getColumn(i+1).width=w);wk.forEach((_,i)=>ws.getColumn(6+i).width=4.2);const NC=be.kind==='view'?0:LC+1;if(NC)ws.getColumn(NC).width=60;ws.mergeCells(1,1,1,LC);ws.mergeCells(2,1,2,LC);
 set(1,1,`${cur.title} · ${cur.subtitle}`,{h:'left',f:{size:14,bold:true}});set(2,1,`기준일 ${D} | ${cur.legend||''}  ▨ 기존 WBS v1.7에만 있던 구간  ◆ 마일스톤 | 빨간 선 = 오늘 주차, 굵은 선 = ${m3?md(m3.date)+' '+m3.name:''}, 점선 = ${m4?md(m4.date)+' '+m4.name:''} | └ = 바로 위 단계의 세부 Task`,{h:'left'});ws.getRow(1).height=24;
 const H={bg:'#1F4E79',f:{bold:true,color:{argb:'FFFFFFFF'}}};['No','카테고리','업체','주요 Task','조정'].forEach((v,i)=>{ws.mergeCells(3,i+1,5,i+1);set(3,i+1,v,H)});if(NC){ws.mergeCells(3,NC,5,NC);set(3,NC,'비고',H)}
 const nc=on=>{if(!NC)return;const x=set(r,NC,cmText(on)||undefined,{h:'left'});x.alignment={vertical:'middle',wrapText:true};x.border={top:thin,bottom:thin,left:thin,right:thin};const n=cms(on).reduce((a,c)=>a+Math.max(1,Math.ceil((c.text.length+18)/46))+(c.text.match(/\n/g)||[]).length,0);if(n>1)ws.getRow(r).height=Math.min(400,13*n+4)};
 let s=0;const mk=i=>ds(wk[i]).slice(0,7);for(let i=1;i<=wk.length;i++)if(i===wk.length||mk(i)!==mk(s)){if(i-1>s)ws.mergeCells(3,6+s,3,5+i);set(3,6+s,(i-s<2?'':mk(s).slice(2,4)+'.')+ +mk(s).slice(5)+'월',H);s=i}
 const inW=(d,i)=>{const n=dn(d);return n>=wk[i]&&n<wk[i]+7};wk.forEach((w,i)=>{set(4,6+i,md(ds(w)),{...H,f:{...H.f,size:7}});const h=[...hol].find(([d])=>inW(d,i));set(5,6+i,inW(D,i)?'오늘':m3&&inW(m3.date,i)?'2차 오픈':m4&&inW(m4.date,i)?'3차 오픈':h?h[1]:'W'+(i+1),{bg:'#F2F2F2',f:{size:7}})});
 let r=6;const line=lv=>{for(let c=1;c<=LC;c++)ws.getCell(r,c).border={top:thin,bottom:thin,left:thin,right:thin};ws.getRow(r).height=17;if(lv)ws.getRow(r).outlineLevel=lv};
 const head=(t,c,f,memo,lv,on)=>{line(lv);if(on)nc(on);ws.mergeCells(r,1,r,5);const x=set(r,1,t,{h:'left',bg:c,f:{bold:true,...f}});if(memo)x.note={texts:[{text:memo}]};for(let i=6;i<=LC;i++)ws.getCell(r,i).fill=fill('#F2F2F2');r++};
 head('◆ 마일스톤','#D9E1F2');for(const m of M){line(1);nc(m.id);set(r,4,`${m.name} (${m.scope?m.scope+', ':''}${md(m.date)})`,{h:'left'});const i=wk.findIndex((_,i)=>inW(m.date,i));if(i>=0)set(r,6+i,'◆',{f:{size:11,color:{argb:'FFC00000'}}});r++}
 const row=(t,g,lv)=>{line(lv);nc(t.id);[t.no,t.cat,t.org,(t.parent?'└ ':'')+t.name,adj(t)].forEach((v,i)=>set(r,i+1,v,{h:i===3?'left':'center',bg:g.light}));const hit=(z,i)=>dn(z[0])<wk[i]+7&&dn(z[1])>=wk[i],k=col(t);wk.forEach((_,i)=>{if(t.segs.some(z=>hit(z,i)))ws.getCell(r,6+i).fill=fill(k);else if(t.base.some(z=>hit(z,i)))ws.getCell(r,6+i).fill=hat});
  for(const z of t.segs){const i=wk.findIndex((_,i)=>hit(z,i)),n=wk.filter((_,i)=>hit(z,i)).length;let q=6+i;if(n<2){q++;while(q<LC&&t.segs.some(y=>hit(y,q-6)))q++}const x=ws.getCell(r,Math.min(q,LC));x.value=rng([z]);x.font=font({size:7,color:{argb:n>1?'FFFFFFFF':'FF404040'}});x.alignment={vertical:'middle',horizontal:'left'}}r++};
 for(const g of G){const l=T.filter(t=>t.cat===g.id),cc=l.filter(t=>t.cc);if(!l.length)continue;head(`${g.no}. ${g.title}  (${g.desc})`,g.color,{color:{argb:'FFFFFFFF'}},g.memo,0,'g:'+g.id);for(const t of l)if(!t.cc)row(t,g,1);if(cc.length){head('   ▸ 공통코드 Task (모든 카테고리 같은 기간)',g.light,{},'',1);for(const t of cc)row(t,g,2)}}
 const ed=(d,side,style,c)=>{const j=d?wk.findIndex((_,i)=>inW(d,i)):-1;if(j>=0)for(let i=4;i<r;i++){const x=ws.getCell(i,6+j);x.border={...x.border,[side]:{style,color:{argb:c}}}}};ed(D,'left','medium','FFFF0000');ed(m3?.date,'right','thick','FF000000');ed(m4?.date,'right','mediumDashed','FF000000');
 const tbl=(n,h,rows,w)=>{const s=wb.addWorksheet(n,{views:[{state:'frozen',ySplit:1}]});s.addRow(h).eachCell(c=>{c.fill=fill('#1F4E79');c.font=font({bold:true,color:{argb:'FFFFFFFF'}});c.alignment={horizontal:'center'}});for(const[c,v]of rows)s.addRow(v).eachCell({includeEmpty:true},x=>{x.font=font();x.alignment={vertical:'top',wrapText:true};x.fill=fill(grp(c)?.light||'#FFFFFF');x.border={bottom:thin}});w.forEach((v,i)=>s.getColumn(i+1).width=v);if(h.length)s.autoFilter={from:{row:1,column:1},to:{row:1,column:h.length}}};
 const nn=t=>(t.parent?'└ ':'')+t.name,bs=t=>t.base.length?rng(t.base):'(없음)';
 tbl('변경 내역',['카테고리','업체','주요 Task','기존 WBS v1.7','직전안(12/23)','v2안','현재','변경','직전안 대비','비고(근거)'],[...T.filter(t=>t.isNew||moved(t)||!same(t.base,t.segs)||t.diff!=='유지').map(t=>[t.cat,[t.cat,t.org,nn(t),bs(t),t.prev,t.isNew?'(없음)':rng(t.plan),rng(t.segs),adj(t),t.diff,t.basis]]),...cur.tasks.filter(t=>t.del).map(t=>[t.cat,[t.cat,t.org,nn(t),bs(t),t.prev,t.isNew?'(없음)':rng(t.plan),'(삭제)','삭제',t.diff,t.basis]])],[10,18,42,18,18,20,20,14,22,70]);
 tbl('진행 점검',['No','카테고리','업체','주요 Task','시작일','종료일','상태','완료 확인일','확인 필요','비고'],T.map(t=>[t.cat,[t.no,t.cat,t.org,nn(t),st(t),en(t),t.st==='대체'?'재계획됨':t.st,t.done,need(t),[t.memo,cmText(t.id)].filter(Boolean).join('\n')]]),[5,10,18,45,12,12,10,12,11,40]);
 tbl('점검 항목',['점검 내용','카테고리','업체','주요 Task','근거','처리'],F.map(f=>[f.cats[0],[RULES[f.r][0],f.cats.join(', '),f.org,f.name,f.m,acked(f)?'문제없음':'']]),[44,16,18,42,60,10]);
 if(be.kind!=='view')tbl('수정 기록',['일시','수정한 사람','대상','수정 내용'],[...cur.hist].reverse().map(h=>['',[when(h.at),h.by,h.name,h.text]]),[14,18,46,80]);
 if(cur.commonCodes?.length){tbl('공통코드 Task(동일 기간)',cur.commonCodes[0],cur.commonCodes.slice(1).map(v=>['',v]),[30,24,10,34,34,34,34,34,34,44]);wb.getWorksheet('공통코드 Task(동일 기간)').addRow([]).worksheet.addRow([cur.commonNote])}
 if(!cur.notes.length)return wb;const n=wb.addWorksheet('기준·가정');n.getColumn(1).width=130;cur.notes.forEach(x=>{const c=n.addRow(['■ '+x]).getCell(1);c.font=font({size:10});c.alignment={wrapText:true,vertical:'top'}});return wb}
$('xl').onclick=async()=>{const b=$('xl');b.disabled=true;b.textContent='만드는 중';try{await lib();saveFile(`${cur.fileName||'구축일정_간트'}_${today().replaceAll('-','')}.xlsx`,await book().xlsx.writeBuffer(),'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')}catch(e){console.error(e);toast('엑셀을 만들지 못했습니다. 다시 시도하세요.')}b.disabled=false;b.textContent='엑셀 내려받기'};
// ===== 시작 =====
for(const k of['token','conn','shut','zm'])ls.del(k); // 이전 버전이 남긴 값 정리
{const k=ls.get('key'),n=ls.get('name');if(ACC?.data&&k&&n){$('conn').innerHTML='<p>일정을 불러오는 중입니다.</p>';enter(k,n)}else look()}
}
