'use strict';
{
const $=i=>document.getElementById(i),C={branch:'main',path:'schedule.json',...window.SCHEDULE_CONFIG};
const AB='ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789'; // 헷갈리는 0 O 1 l I 제외
const rnd=()=>{let s='';while(s.length<30){for(const b of crypto.getRandomValues(new Uint8Array(40)))if(b<AB.length*4&&s.length<30)s+=AB[b%AB.length]}return s.match(/.{5}/g).join('-')};
const b64=u=>btoa(String.fromCharCode(...new Uint8Array(u))),tidy=k=>k.normalize('NFKC').replace(/\s/g,'');
let tm;const toast=s=>{$('toast').textContent=s;$('toast').hidden=false;clearTimeout(tm);tm=setTimeout(()=>$('toast').hidden=true,4000)};
const copy=async(el,m)=>{try{await navigator.clipboard.writeText(el.value);toast(m)}catch{el.focus();el.select();toast('선택된 내용을 Ctrl+C로 복사하세요.')}};
$('a-repo').textContent=`${C.repo}, ${C.publicRepo} 두 저장소만 선택하고 Contents를 Read and write로 준 fine-grained 토큰`;
$('a-key').value=rnd();$('a-new').onclick=()=>{$('a-key').value=rnd();$('a-out').hidden=true};$('a-key').oninput=$('a-token').oninput=()=>$('a-out').hidden=true;
$('a-copy').onclick=()=>copy($('a-key'),'접속 키를 복사했습니다.');$('a-cc').onclick=()=>copy($('a-code'),'등록 코드를 복사했습니다.');
$('a-link').href=`https://github.com/${encodeURIComponent(C.owner)}/schedule-app/edit/main/access.js`;
async function call(token,p,o={},repo=C.repo){const r=await fetch(`https://api.github.com/repos/${encodeURIComponent(C.owner)}/${encodeURIComponent(repo)}${p}`,{cache:'no-store',...o,headers:{Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28',Authorization:'Bearer '+token}});if(!r.ok)throw Object.assign(Error(),{status:r.status});return r.json()}
$('af').onsubmit=async e=>{e.preventDefault();const token=$('a-token').value.trim(),key=tidy($('a-key').value),b=$('a-go');$('a-err').textContent='';$('a-out').hidden=true;
 if(!crypto.subtle)return $('a-err').textContent='https 주소에서 열어야 합니다.';
 if(key.length<24)return $('a-err').textContent='접속 키가 너무 짧습니다. 암호화된 토큰이 공개되므로 24자 이상이어야 합니다. 자동으로 만든 키를 쓰세요.';
 if(!/^github_pat_/.test(token))return $('a-err').textContent='github_pat_로 시작하는 fine-grained 토큰을 넣으세요. 저장소를 제한할 수 없는 classic 토큰은 쓰지 않습니다.';
 b.disabled=true;b.textContent='확인하는 중';let step=0;
 try{await call(token,`/contents/${C.path.split('/').map(encodeURIComponent).join('/')}?ref=${encodeURIComponent(C.branch)}`);step=1;
  await call(token,'/git/blobs',{method:'POST',body:JSON.stringify({content:'',encoding:'utf-8'})}); // 쓰기 권한 확인. 일정 파일은 바뀌지 않음
  step=2;if(C.publicRepo)await call(token,'/git/blobs',{method:'POST',body:JSON.stringify({content:'',encoding:'utf-8'})},C.publicRepo);
  const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12)),iter=600000,m=await crypto.subtle.importKey('raw',new TextEncoder().encode(key),'PBKDF2',false,['deriveKey']),k=await crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt,iterations:iter},m,{name:'AES-GCM',length:256},false,['encrypt']),data=await crypto.subtle.encrypt({name:'AES-GCM',iv},k,new TextEncoder().encode(token));
  $('a-key').value=key;$('a-code').value=`// 접속 키로 암호화한 토큰. admin.html에서 만든 내용으로 통째로 바꾸세요.\nwindow.SCHEDULE_ACCESS = ${JSON.stringify({v:1,iter,salt:b64(salt),iv:b64(iv),data:b64(data)},null,1)};\n`;$('a-token').value='';$('a-out').hidden=false;$('a-out').scrollIntoView({block:'start'})}
 catch(x){$('a-err').textContent=x.status===401?'토큰이 맞지 않거나 만료됐습니다.':x.status===404&&!step?'일정 파일을 찾지 못했습니다. 토큰의 Repository access에서 저장소를 선택했는지, Contents 권한을 줬는지 확인하세요.':step===2&&(x.status===403||x.status===404)?`토큰의 저장소 목록에 ${C.publicRepo}를 추가하세요.`:x.status===403||x.status===404?'쓰기 권한이 없습니다. Contents를 Read and write로 바꾸세요.':x.status?`GitHub 오류 ${x.status}`:'GitHub에 연결하지 못했습니다. 네트워크를 확인하세요.'}
 b.disabled=false;b.textContent='토큰 확인하고 등록 코드 만들기'};
}
