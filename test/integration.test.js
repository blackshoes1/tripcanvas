// app.js 통합 배선 테스트 — jsdom에 실제 index.html + lib.js + sync.js + routing.js + app.js를 올려 함수 배선을 검증한다.
// 순수 함수 테스트가 못 잡는 'anchor vs carry' 류 배선 회귀를 자동 검출하는 것이 목적.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

let JSDOM = null;
try { ({ JSDOM } = require('jsdom')); } catch (e) { /* jsdom 미설치 → 통합 테스트는 skip */ }
const noJsdom = JSDOM ? false : 'jsdom 미설치 (npm install 필요)';

const root = path.join(__dirname, '..');

// index.html에서 <script> 태그를 모두 제거하고, lib.js·sync.js·routing.js·app.js를 인라인으로 주입해 실행한다.
// 외부 SDK(google/kakao/supabase/Sortable)는 미정의, 네트워크(fetch)는 거부 스텁으로 두고
// 앱의 가드(if(window.google)…, .catch 등)가 처리하게 한다.
/** @param {string} [url] 부팅 주소 — 해시 라우터(#verified=1 등)를 검증할 때만 준다
 *  @param {Record<string,string>} [storage] 앱이 뜨기 전 localStorage — 같은 기기에서 다시 여는 것을 흉내 낼 때만 준다 */
function boot(url = 'http://localhost/', storage = {}) {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8').replace(/<script\b[\s\S]*?<\/script>/gi, '');
  const dom = new JSDOM(html, { url, runScripts: 'dangerously', pretendToBeVisual: true });
  const { window } = dom;
  for (const [k, v] of Object.entries(storage)) window.localStorage.setItem(k, v);
  window.fetch = () => Promise.reject(new Error('no-net'));                          // loadFx 등 네트워크 차단(가드가 catch)
  window.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
  window.HTMLDialogElement.prototype.close=function(){this.open=false;};
  window.TextEncoder = TextEncoder;                                                 // jsdom에 없음 — lib의 크기 검증(_utf8Bytes)이 실제 브라우저처럼 돌게
  window.LZString = { compressToEncodedURIComponent: (x) => x, decompressFromEncodedURIComponent: (x) => x };
  const inject = (file) => {
    const s = window.document.createElement('script');
    s.textContent = fs.readFileSync(path.join(root, file), 'utf8');
    window.document.body.appendChild(s);
  };
  inject('lib.js');
  inject('sync.js');
  inject('routing.js');
  inject('price.js');
  inject('j-copy.js');
  inject('adaptive.js');
  inject('intake.js');
  inject('photo.js');
  inject('collab.js');
  inject('stories.js');
  inject('api.js');
  inject('auth.js');
  inject('app.js');
  // 안전장치: 테스트가 진짜 네트워크를 때리면 즉시 실패한다(가짜를 빠뜨린 것을 조용히 넘기지 않는다)
  const boom = async () => { throw new Error('테스트에서 실제 네트워크 호출'); };
  window.TC_API.configure({ fetchImpl: boom });
  window.TC_AUTH.configure({ fetchImpl: boom });
  return window;
}
// F-7(2026-10-16): 후보를 넣을 날은 prompt()가 아니라 앱 안의 날짜 목록(#modePicker)에서 고른다 — n은 1부터
function pickDayOption(w, n) {
  const opt = [...w.document.querySelectorAll('#modePickerList .modeOpt')].find(b => b.textContent.startsWith(`Day ${n}`));
  assert.ok(opt, `날짜 목록에 Day ${n}이 있어야 한다`);
  opt.click();
}
const tickAsync = async () => { for (let i = 0; i < 4; i++) await new Promise(r => setTimeout(r, 0)); };
// 여행 하나를 store에 넣고 activeId·activeDay 지정
function withTrip(w, daysJson, activeDay = 0) {
  w.eval(`store.trips.push({id:'__it__',name:'T',start:'2026-08-01',days:${daysJson}}); store.activeId='__it__'; activeDay=${activeDay};`);
}

test('UX4: 짧은 자차 구간도 고른 수단으로 계산하고 도보는 선택한 뒤에만 적용한다', {skip:noJsdom}, () => {
  const w=boot();
  try {
    withTrip(w, `[{mode:'car',startAt:'09:00',spots:[{name:'A',lat:40.4169,lng:-3.7035},{name:'B',lat:40.4155,lng:-3.7074}]}]`);
    w.eval(`const [a,b]=trip().days[0].spots; legCache[legKey(a,b,'car')]={sec:420,m:1400,mode:'car',path:'x'}; render();`);
    assert.equal(w.eval('dayContext(0).timeline[1].eta'),547);
    assert.equal(w.eval("legLabel({mode:'car',m:1400,sec:420})"),'↳1.4km · 7분');
    w.eval('openLegModePicker(0,1)');
    assert.match(w.document.getElementById('modePickerHint').textContent,/도보로 바꾸면 약.*분.*추정/);
    assert.equal(w.eval('trip().days[0].spots[1].legMode'),undefined,'창을 열어도 수단을 바꾸지 않는다');
    [...w.document.querySelectorAll('#modePickerList button')].find(b=>/이 구간만.*도보/.test(b.textContent)).click();
    assert.equal(w.eval('trip().days[0].spots[1].legMode'),'walk');
  } finally { w.close(); }
});

test('UX4: 장소 이동 버튼은 변경할 두 날짜를 저장 전에 알린다', {skip:noJsdom}, () => {
  const w=boot();
  try {
    withTrip(w, `[{spots:[]},{spots:[{name:'왕궁',lat:40.4,lng:-3.7}]}]`);
    w.eval("travelClock=()=>({todayISO:'2026-07-01',nowMin:600})");
    const b=w.eval("sgPrimaryButtons({type:'NEXT_ACTIVITY',title:'왕궁',action:{fromDay:1,si:0}},0)[0]");
    assert.equal(b.textContent,'Day 2 → Day 1로 옮기기');
    assert.equal(w.eval('trip().days[1].spots.length'),1);
  } finally { w.close(); }
});

test('AC-17: 장소 이동 버튼의 조사는 도착 날의 받침을 따른다 — Day 2(로) · Day 3(으로)', {skip:noJsdom}, () => {
  const w=boot();
  try {
    withTrip(w, `[{spots:[{name:'왕궁',lat:40.4,lng:-3.7}]},{spots:[]},{spots:[]}]`);
    w.eval("travelClock=()=>({todayISO:'2026-07-01',nowMin:600})");
    const label=(di)=>w.eval(`sgPrimaryButtons({type:'NEXT_ACTIVITY',title:'왕궁',action:{fromDay:0,si:0}},${di})[0]`).textContent;
    assert.equal(label(1),'Day 1 → Day 2로 옮기기');
    assert.equal(label(2),'Day 1 → Day 3으로 옮기기');
    assert.ok(!/\(으\)로|으\(로\)/.test(label(2)));
  } finally { w.close(); }
});

test('UX4: 옛 샘플 업데이트는 원본과 편집 내용을 남기고 최신 샘플로 전환한다', {skip:noJsdom}, () => {
  const w=boot();
  try {
    w.eval("delete trip().sampleVersion; trip().days[0].note='내가 편집한 메모'; render()");
    const old=w.eval('JSON.stringify(trip())');
    const button=w.document.getElementById('sampleUpdate');
    assert.ok(button&&!button.hidden);
    button.click();
    assert.equal(w.eval('trip().sampleVersion===SAMPLE_TRIP_VERSION'),true);
    assert.equal(w.eval('JSON.stringify(store.trips.find(t=>t.id===SAMPLE_TRIP_ID))'),old);
    assert.equal(w.eval('store.trips.filter(isSampleTrip).length'),2);
    assert.ok(w.document.getElementById('sampleUpdate').hidden);
  } finally { w.close(); }
});

function withSplitJourney(w){
  withTrip(w, JSON.stringify([
    {spots:[{name:'출발점',lat:41,lng:2}]},
    {mode:'transit',timeZone:'Europe/Madrid',startAt:'09:00',spots:[
      {name:'A',lat:41.01,lng:2,split:'s1',who:['a'],stayMin:60},
      {name:'B',lat:41,lng:2.02,split:'s1',who:['b'],stayMin:5},
      {name:'합류',lat:41.02,lng:2.02,reunion:true}
    ]}
  ]));
  w.eval(`trip().start='2030-08-01';legMinutes=()=>10; window.routeRequests=[];
    requestLeg=(from,to,mode,when)=>{window.routeRequests.push({from:from.name,to:to.name,mode,when});return {sec:600,m:10000,est:true};};`);
}

// 페이지에 실리는 스크립트는 같은 출처에서 돈다 — localStorage의 세션 토큰(tripcanvas_auth_v1)·여행·키를 읽을 수 있다.
// 그래서 외부 스크립트는 SRI로 내용이 고정된 CDN 라이브러리뿐이고, 스크립트를 다시 끌어오는 인라인 로더는 두지 않는다.
test('통합: index.html은 SRI로 고정한 CDN 라이브러리와 자기 파일만 싣는다', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const tags = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
  assert.ok(tags.length > 0);
  for (const [, attrs, body] of tags) {
    const src = (attrs.match(/\bsrc="([^"]+)"/) || [])[1];
    assert.ok(src, `인라인 스크립트 없음: ${attrs.trim() || body.trim().slice(0, 60)}`);
    // 자기 파일인지는 주소를 풀어서 본다 — `//host/x.js`(프로토콜 상대)는 https:가 아니어도 남의 호스트다
    const host = new URL(src, 'https://self.invalid/').host;
    if (host === 'self.invalid') continue;
    assert.ok(['cdnjs.cloudflare.com', 'cdn.jsdelivr.net'].includes(host), `허용 CDN만: ${host}`);
    assert.match(attrs, /\bintegrity="sha384-[^"]+"/, `SRI 필요: ${src}`);
  }
  assert.doesNotMatch(html, /tp-em\.com/);
});

test('통합 부트: index.html+lib+app 무크래시 로드', { skip: noJsdom }, () => {
  const w = boot();
  ['dayContext', 'startAnchorFor', 'carryStayFor', 'desiredEngine', 'legModeOf', 'normalizeTrip', 'animPath', 'dayEtas']
    .forEach((fn) => assert.equal(w.eval(`typeof ${fn}`), 'function', `${fn} 정의됨`));
});

test('통합: 여행 목록은 예정일 순으로 표시하고 선택한 여행과 저장 순서는 유지한다', { skip: noJsdom }, () => {
  const w=boot();
  try {
    w.eval(`todayISO=()=> '2026-09-26';
      store={activeId:'far',trips:[
        {id:'past',name:'지난 여행',start:'2026-06-18',days:[{spots:[]}]},
        {id:'far',name:'D-300',start:'2027-07-23',days:[{spots:[]}]},
        {id:'near',name:'D-30',start:'2026-10-26',days:[{spots:[]}]}
      ]}; renderTripList();`);
    const rows=[...w.document.querySelectorAll('#tripListBody .tripRow')];
    assert.deepEqual(rows.map(row=>row.querySelector('img').dataset.coverTrip),['near','far','past']);
    assert.equal(rows[1].classList.contains('active'),true);
    assert.equal(w.eval('store.activeId'),'far');
    assert.equal(w.eval('store.trips.map(t=>t.id).join()'),'past,far,near');
  } finally { w.close(); }
});

test('통합: 동기화 실패 상태를 보존하고 명시적 재시도로 회복한다', { skip: noJsdom }, async () => {
  const w=boot();
  w.eval(`user={id:'u1'}; sb={}; TC_API.sync.save=async()=>{ throw new Error('offline'); };`);
  await w.eval(`syncTripCloud({id:'retry1',name:'R',days:[{spots:[]}]})`);
  assert.equal(w.eval(`syncMeta.retry1.status`),'error');
  w.eval(`clearTimeout(cloudRetryT); TC_API.sync.save=async()=>({applied:true,conflict:false,revision:2,data:null,deleted_at:null});`);
  await w.eval(`syncTripCloud({id:'retry1',name:'R',days:[{spots:[]}]})`);
  assert.equal(w.eval(`syncMeta.retry1.status`),'clean');
  assert.equal(w.eval(`syncMeta.retry1.revision`),2);
  w.close();
});

test('통합: 저장 응답 대기 중 편집은 전송본으로 오인하지 않고 최신 revision으로 이어 올린다', { skip: noJsdom }, async () => {
  const w=boot();
  try{
    w.eval(`user={id:'u1'}; sb={}; store={activeId:'save-race',trips:[{id:'save-race',name:'전송본',days:[{spots:[]}]}]};
      syncMeta={}; window.sent=[];
      TC_API.sync.save=(id,t,revision)=>{ window.sent.push({name:t.name,revision});
        if(window.sent.length===1) return new Promise(resolve=>{window.finishSave=resolve;});
        return Promise.resolve({applied:true,revision:2}); };
      cloudSnapshot=()=>{};`);
    const saving=w.eval('syncTripCloud(trip())');
    w.eval(`trip().name='대기 중 편집'; syncTripCloud(trip());`);
    assert.equal(w.sent.length,1,'같은 여행은 앞선 저장 응답 뒤에 올린다');
    w.finishSave({applied:true,revision:1});
    await saving;
    await new Promise(r=>w.setTimeout(r,30));
    assert.deepEqual(JSON.parse(JSON.stringify(w.sent)),[{name:'전송본',revision:null},{name:'대기 중 편집',revision:1}]);
    assert.equal(w.eval(`syncMeta['save-race'].hash===TC_SYNC.hashTrip(trip())`),true);
  }finally{w.close();}
});

test('통합: 최초 업로드 중 삭제하면 생성된 revision을 받은 뒤 삭제한다', { skip: noJsdom }, async () => {
  const w=boot();
  try{
    w.eval(`user={id:'u1'}; sb={}; store={activeId:'delete-race',trips:[{id:'delete-race',name:'T',days:[{spots:[]}]}]};
      syncMeta={}; window.removals=[];
      TC_API.sync.save=()=>new Promise(resolve=>{window.finishSave=resolve;});
      TC_API.sync.tombstone=async(id,revision)=>{window.removals.push(revision); return {applied:true,revision:2};};
      cloudSnapshot=()=>{};`);
    const saving=w.eval('syncTripCloud(trip())');
    w.eval(`const deleted=trip(); store.trips=[{id:'another',name:'Other',days:[{spots:[]}]}]; store.activeId='another'; cloudDelete(deleted.id,deleted);`);
    assert.equal(w.removals.length,0);
    w.finishSave({applied:true,revision:1});
    await saving;
    assert.deepEqual(Array.from(w.removals),[1]);
    assert.equal(w.eval(`syncMeta['delete-race'].status`),'tombstoned');
  }finally{w.close();}
});

test('통합: 계정이 바뀐 뒤 도착한 저장 응답은 새 동기화 메타에 반영하지 않는다', { skip: noJsdom }, async () => {
  const w=boot();
  try{
    w.eval(`user={id:'u1'}; sb={}; syncMeta={};
      TC_API.sync.save=()=>new Promise(resolve=>{window.finishSave=resolve;});`);
    const saving=w.eval(`syncTripCloud({id:'account-race',name:'A',days:[{spots:[]}]})`);
    w.eval(`user={id:'u2'};`);
    w.finishSave({applied:true,revision:12});
    await saving;
    assert.notEqual(w.eval(`syncMeta['account-race'].revision`),12);
  }finally{w.close();}
});

test('통합: 계정이 바뀐 뒤 도착한 삭제 응답도 새 메타를 변경하지 않는다', { skip: noJsdom }, async () => {
  const w=boot();
  try{
    w.eval(`user={id:'u1'}; sb={}; syncMeta={}; TC_SYNC.beginDelete(syncMeta,'account-delete','delete1');
      TC_API.sync.tombstone=()=>new Promise(resolve=>{window.finishDelete=resolve;});`);
    const deleting=w.eval(`performCloudDelete('account-delete','delete1')`);
    w.eval(`user={id:'u2'};`);
    w.finishDelete({applied:true,revision:12});
    await deleting;
    assert.notEqual(w.eval(`syncMeta['account-delete'].revision`),12);
  }finally{w.close();}
});

// 밀린 삭제(재시도·온라인 복귀)는 지운 여행의 사본 없이 다시 지운다 — 그 사이 다른 기기가 고쳤으면 충돌이 local:null로 온다.
// 전에는 어느 쪽을 골라도 syncMeta가 conflict로 남아 이후 편집이 올라가지 않았고, '이 기기 것 유지'는 아무 일도 없다가
// 다음 로그인 병합이 지운 여행을 도로 내려받았다.
//
// 가짜 서버는 **상태를 든다** — tombstone·save가 revision CAS를 지나고, 로그인 병합에는 그 상태에서 만든 행을 넣는다.
// 손으로 만든 '삭제된 행'을 넣으면 재시도가 서버에 닿았는지와 상관없이 병합이 통과한다(mergeForLogin은 지워진 원격 행을 늘 뺀다).
function bootDeleteConflict(opts){
  const w=boot();
  w.eval(`user={id:'u1'}; sb={};
    window.tomb=[]; window.saves=[];
    // 다른 기기(B)가 rev 3 위에 고쳐 rev 5가 됐다
    window.server={gone:{revision:5,data:{id:'gone',name:'지운 여행',start:'',days:[{title:'',drive:'',note:'',spots:[{name:'B가 넣은 곳'}]}]},deleted_at:null}};
    TC_API.sync.tombstone=async(id,rev)=>{ window.tomb.push(rev); const row=window.server[id];
      if(!row||row.deleted_at) return {applied:true,conflict:false,revision:rev||1,data:null,deleted_at:null};
      if(rev!==row.revision) return {applied:false,conflict:true,revision:row.revision,data:row.data,deleted_at:null};
      row.revision++; row.deleted_at='2026-09-01T00:00:00Z'; return {applied:true,conflict:false,revision:row.revision,data:null,deleted_at:null}; };
    TC_API.sync.save=async(id,t,rev,force)=>{ window.saves.push({id,rev,force:!!force}); const row=window.server[id]||(window.server[id]={revision:0,data:null,deleted_at:null});
      if(!force&&rev!==row.revision) return {applied:false,conflict:true,revision:row.revision,data:row.data,deleted_at:row.deleted_at};
      row.revision++; row.data=JSON.parse(JSON.stringify(t)); row.deleted_at=null; return {applied:true,conflict:false,revision:row.revision,data:row.data,deleted_at:null}; };
    window.serverRows=()=>Object.entries(window.server).map(([id,r])=>({client_id:id,data:r.deleted_at?null:r.data,revision:r.revision,deleted_at:r.deleted_at}));
    window.loginMerge=()=>JSON.stringify(TC_SYNC.mergeForLogin(store.trips,window.serverRows(),syncMeta).trips.map(t=>t.id));
    cloudSnapshot=()=>{};`);
  if(opts&&opts.immediate){
    // 바로 지운다(온라인) — deleteTrip이 지운 여행의 사본을 cloudDelete(id,t)로 넘긴다
    w.eval(`store={activeId:'keep',trips:[{id:'keep',name:'K',days:[{spots:[]}]},
        {id:'gone',name:'지운 여행',start:'',days:[{title:'',drive:'',note:'',spots:[]}]}]};
      syncMeta={keep:{revision:1,status:'clean',op:'',hash:TC_SYNC.hashTrip(store.trips[0])},
        gone:{revision:3,status:'clean',op:'',hash:TC_SYNC.hashTrip(store.trips[1])}};
      histStack.length=0; histLast=JSON.stringify(store); window.confirm=()=>true;`);
  }else{
    // 밀린 삭제 — 지운 여행은 이미 store에 없고 syncMeta에 delete-pending만 남았다
    w.eval(`store={activeId:'keep',trips:[{id:'keep',name:'K',days:[{spots:[]}]}]};
      syncMeta={}; TC_SYNC.beginDelete(syncMeta,'gone','op1'); syncMeta.gone.revision=3;`);
  }
  return w;
}
const goneSaves = (w) => JSON.parse(JSON.stringify(w.saves)).filter(s => s.id === 'gone');
test('통합: 사본 없는 삭제 충돌 — 저장된 것을 고르면 여행이 돌아오고 이후 편집도 올라간다', { skip: noJsdom }, async () => {
  const w=bootDeleteConflict();
  try{
    await w.eval(`flushPendingSync()`);
    assert.equal(w.eval(`syncMeta.gone.status`),'conflict');
    assert.equal(w.document.getElementById('syncConflictBg').classList.contains('show'),true);
    assert.match(w.document.getElementById('syncConflictText').textContent,/지운 여행/);
    assert.equal(w.document.getElementById('syncKeepCopy').style.display,'none','남길 사본이 없으면 사본 선택지를 두지 않는다');
    w.document.getElementById('syncUseCloud').click();
    assert.equal(w.eval(`store.trips.some(t=>t.id==='gone')`),true,'다른 기기의 편집이 돌아온다');
    assert.equal(w.eval(`syncMeta.gone.status`),'clean','충돌이 풀린다');
    assert.equal(w.eval(`syncMeta.gone.revision`),5);
    w.eval(`store.trips.find(t=>t.id==='gone').name='돌아온 뒤 편집';`);
    await w.eval(`syncTripCloud(store.trips.find(t=>t.id==='gone'))`);
    assert.deepEqual(goneSaves(w),[{id:'gone',rev:5,force:false}],'이후 편집이 그 revision 위로 올라간다');
  }finally{w.close();}
});

test('통합: 사본 없는 삭제 충돌 — 이 기기 것을 고르면 방금 본 revision으로 다시 지운다', { skip: noJsdom }, async () => {
  const w=bootDeleteConflict();
  try{
    await w.eval(`flushPendingSync()`);
    w.document.getElementById('syncUseDevice').click();
    await new Promise(r=>setTimeout(r,20));
    assert.deepEqual(Array.from(w.tomb),[3,5],'서버가 알려 준 revision 기준으로 삭제를 다시 보낸다');
    assert.equal(w.eval(`syncMeta.gone.status`),'tombstoned');
    assert.equal(w.eval(`store.trips.some(t=>t.id==='gone')`),false);
    assert.equal(w.eval(`window.server.gone.deleted_at!=null`),true,'서버에서도 지워졌다');
    // 다음 로그인 병합이 지운 여행을 도로 내려받지 않는다 — 행은 위 서버 상태에서 만든다
    assert.deepEqual(JSON.parse(w.eval(`loginMerge()`)),['keep']);
  }finally{w.close();}
});

// 바로 지운 경우(온라인)는 지운 여행의 사본이 충돌에 c.local로 실려 온다. 전에는 '이 기기 것 유지'가 그 사본을
// force로 올려 서버에서 되살렸고(B의 편집은 덮였다) syncMeta는 clean이라, 다음 로그인 병합이 지운 여행을 내려받았다.
// 같은 버튼이 언제 지웠느냐에 따라 반대로 동작했다 — '이 기기 것'은 c.local이 아니라 store에 그 여행이 있는가로 가른다.
test('통합: 바로 지운 여행의 충돌 — 이 기기 것을 고르면 지운 사본을 올리지 않고 다시 지운다', { skip: noJsdom }, async () => {
  const w=bootDeleteConflict({immediate:true});
  try{
    assert.equal(w.eval(`deleteTrip('gone')`),true);
    await new Promise(r=>setTimeout(r,20));
    assert.deepEqual(Array.from(w.tomb),[3]);
    assert.equal(w.eval(`currentSyncConflict&&currentSyncConflict.local&&currentSyncConflict.local.id`),'gone','지운 사본이 충돌에 실려 온다');
    assert.match(w.document.getElementById('syncConflictText').textContent,/이 기기에서 지운 “지운 여행”/,'삭제라고 말한다');
    assert.equal(w.document.getElementById('syncKeepCopy').style.display,'none','지운 여행은 사본으로 남길 것이 없다');
    w.document.getElementById('syncUseDevice').click();
    await new Promise(r=>setTimeout(r,20));
    assert.deepEqual(Array.from(w.tomb),[3,5],'서버가 알려 준 revision으로 삭제를 다시 보낸다');
    assert.deepEqual(goneSaves(w),[],'지운 사본을 올리지 않는다');
    assert.equal(w.eval(`syncMeta.gone.status`),'tombstoned');
    assert.equal(w.eval(`window.server.gone.data.days[0].spots[0].name`),'B가 넣은 곳','B의 편집을 덮지 않았다');
    assert.deepEqual(JSON.parse(w.eval(`loginMerge()`)),['keep'],'다음 로그인 병합이 도로 내려받지 않는다');
  }finally{w.close();}
});

// 묻는 동안 되돌리기(Ctrl+Z·토스트)로 여행이 돌아오면 '이 기기 것'은 더 이상 삭제가 아니다. 전에는 문구가 '지워져요'인 채로
// 버튼은 돌아온 여행을 force로 올렸다 — 보이는 것과 하는 일이 갈렸다. 그리는 때와 누르는 때가 같은 기준을 쓴다.
test('통합: 삭제 충돌을 묻는 동안 여행이 돌아오거나 사라지면 질문을 다시 그리고, 버튼은 보인 대로 동작한다', { skip: noJsdom }, async () => {
  const w=bootDeleteConflict({immediate:true});
  try{
    w.eval(`deleteTrip('gone')`);
    await new Promise(r=>setTimeout(r,20));
    assert.match(w.document.getElementById('syncConflictText').textContent,/이 기기에서 지운/);
    // 모달이 떠 있어도 Ctrl+Z는 막히지 않는다
    w.document.body.dispatchEvent(new w.KeyboardEvent('keydown',{key:'z',ctrlKey:true,bubbles:true}));
    assert.equal(w.eval(`store.trips.some(t=>t.id==='gone')`),true,'되돌리기로 여행이 돌아왔다');
    assert.match(w.document.getElementById('syncConflictText').textContent,/어느 버전을 보존할지/,'질문이 바뀐다');
    assert.equal(w.document.getElementById('syncKeepCopy').style.display,'','돌아온 여행은 사본으로 남길 수 있다');
    w.document.getElementById('syncUseDevice').click();
    await new Promise(r=>setTimeout(r,20));
    assert.deepEqual(Array.from(w.tomb),[3],'지우지 않는다');
    assert.deepEqual(goneSaves(w),[{id:'gone',rev:3,force:true}],'돌아온 여행(이 기기 것)을 올린다 — 사용자가 본 대로다');
  }finally{w.close();}

  // 그린 뒤에 store가 바뀌었는데 다시 그려지지 않았어도, 누르는 순간 보인 것과 다르면 하지 않고 다시 묻는다
  const v=bootDeleteConflict({immediate:true});
  try{
    v.eval(`deleteTrip('gone')`);
    await new Promise(r=>setTimeout(r,20));
    v.eval(`store.trips.push(JSON.parse(JSON.stringify(currentSyncConflict.local)));`);   // 다시 그리지 않는 경로로 돌아왔다
    v.document.getElementById('syncUseDevice').click();
    await new Promise(r=>setTimeout(r,20));
    assert.deepEqual(Array.from(v.tomb),[3],'지우지 않는다');
    assert.deepEqual(goneSaves(v),[],'올리지도 않는다');
    assert.equal(v.document.getElementById('syncConflictBg').classList.contains('show'),true,'같은 충돌을 다시 묻는다');
    assert.match(v.document.getElementById('syncConflictText').textContent,/어느 버전을 보존할지/);
    v.document.getElementById('syncUseDevice').click();
    await new Promise(r=>setTimeout(r,20));
    assert.deepEqual(goneSaves(v),[{id:'gone',rev:3,force:true}],'다시 그린 질문에 답하면 그대로 한다');
  }finally{v.close();}
});

test('통합: 충돌 UI는 클라우드·기기·복사본 세 선택지를 제공한다', { skip: noJsdom }, () => {
  const w=boot();
  // 내부 용어('클라우드본')가 아니라 무엇이 되는지를 말한다
  assert.equal(w.document.getElementById('syncUseCloud').textContent,'저장된 것으로 바꾸기');
  assert.equal(w.document.getElementById('syncUseDevice').textContent,'이 기기 것 유지');
  assert.match(w.document.getElementById('syncKeepCopy').textContent,/사본으로 남기기/);
  w.close();
});

test('통합: 지워진 여행을 force로 올려도 삭제 충돌이면 이유를 말하고 같은 버튼을 다시 내밀지 않는다', { skip: noJsdom }, async () => {
  const w=boot();
  try{
    w.eval(`user={id:'u2'}; sb={}; syncMeta={'gone':{revision:3,status:'conflict',op:'',hash:''}};
      store.trips=[{id:'gone',name:'공유 여행',days:[{spots:[]}]}]; store.activeId='gone';
      tripRoles={'gone':{role:'EDITOR',owner:false,count:2}};
      TC_API.sync.save=async()=>({applied:false,conflict:true,revision:5,data:null,deleted_at:'2026-10-01T00:00:00Z'});`);
    // 이 기기에 남은 문서를 원격 삭제와 비교한다 — c.local만 있고 store에 없으면 로컬 삭제다.
    w.eval(`enqueueSyncConflict({kind:'remote-deleted',local:{id:'gone',name:'공유 여행',days:[{spots:[]}]},remote:null,revision:5,deleted_at:'2026-10-01T00:00:00Z'})`);
    assert.notEqual(w.document.getElementById('syncUseDevice').style.display,'none');
    w.document.getElementById('syncUseDevice').click();
    await new Promise(r=>setTimeout(r,0));
    // 서버가 되살리기를 거절했다(편집자) — 카드는 남되 이유를 말하고 '이 기기 것 유지'는 거둔다
    assert.ok(w.document.getElementById('syncConflictBg').classList.contains('show'));
    assert.match(w.document.getElementById('syncConflictText').textContent,/주최자만 되살릴 수 있어요/);
    assert.equal(w.document.getElementById('syncUseDevice').style.display,'none');
    // 다른 충돌에서는 버튼이 돌아온다
    w.document.getElementById('syncUseCloud').click();
    w.eval(`enqueueSyncConflict({kind:'changed-both',local:{id:'other',name:'B',days:[{spots:[]}]},remote:{id:'other',name:'B',days:[{spots:[]}]},revision:2,deleted_at:null})`);
    assert.equal(w.document.getElementById('syncUseDevice').style.display,'');
  }finally{w.close();}
});

test('통합: 대중교통 구간은 각 구간 출발시각과 시간대로 별도 캐시된다', { skip: noJsdom },()=>{
  const w=boot();
  const result=w.eval(`(()=>{
    const day={startAt:'09:00',timeZone:'Asia/Tokyo',mode:'transit',spots:[
      {name:'A',lat:35.1,lng:139.1,bookAt:'12:00',stayMin:30},
      {name:'B',lat:35.2,lng:139.2,stayMin:60},
      {name:'C',lat:35.3,lng:139.3}
    ]};
    const tl=computeTimeline(day,{legMin:()=>30});
    const first=legDepartMinute(day,tl,1),second=legDepartMinute(day,tl,2);
    const w1=planDepartISO('2027-07-15',first,day.timeZone),w2=planDepartISO('2027-07-15',second,day.timeZone);
    return {first,second,w1,w2,k1:legRequestKey(day.spots[0],day.spots[1],'transit',w1,day.timeZone),k2:legRequestKey(day.spots[1],day.spots[2],'transit',w2,day.timeZone)};
  })()`);
  assert.equal(result.first,750); // 예약 12:00까지 대기 + 30분 체류
  assert.equal(result.second,840); // 12:30 출발 + 30분 이동 + 60분 체류
  assert.notEqual(result.w1,result.w2);
  assert.notEqual(result.k1,result.k2);
  w.close();
});

test('통합: 시간대 없는 기존 데이터는 출발시각을 강제 추정하지 않는다', { skip: noJsdom },()=>{
  const w=boot();
  assert.equal(w.eval(`planDepartISO('2027-07-15',540,'')`),null);
  assert.doesNotThrow(()=>w.eval(`dayTimeline({startAt:'09:00',spots:[{name:'A'}]},null,0)`));
  w.close();
});

test('통합: 사이드바·이미지 ETA 동일 + 비숙소 앵커 반영 (anchor 배선 회귀 방지)', { skip: noJsdom }, () => {
  const w = boot();
  // Day1은 숙소 없이 마지막 장소(비숙소)로 끝남 → carry면 ETA 반영 안 됨, anchor면 반영됨
  withTrip(w, `[
    {mode:'car',startAt:'09:00',spots:[{lat:37.50,lng:127.00,name:'A',city:'S'},{lat:37.52,lng:127.03,name:'last',city:'S'}]},
    {mode:'car',startAt:'09:00',spots:[{lat:37.60,lng:127.10,name:'B',city:'S'}]}
  ]`);
  const sidebar = w.eval('dayContext(1).timeline[0].eta');
  const image = w.eval('dayEtas(trip().days[1], startAnchorFor(1))[0]');
  assert.equal(sidebar, image, '사이드바·이미지 ETA가 같아야(둘 다 anchor 기준)');
  assert.ok(sidebar > w.eval('parseHM("09:00")'), '비숙소 전날 마지막 장소가 ETA에 반영');
  assert.equal(w.eval('carryStayFor(1)'), null, '숙소 아님 → 🏠 carry는 null');
});

test('통합: startPolicy none → 앵커·이월·재생 연결 모두 사라짐', { skip: noJsdom }, () => {
  const w = boot();
  withTrip(w, `[
    {mode:'car',startAt:'09:00',spots:[{lat:37.5,lng:127,name:'A',city:'S',stay:true}]},
    {mode:'car',startAt:'09:00',startPolicy:'none',spots:[{lat:37.6,lng:127.1,name:'B',city:'S'}]}
  ]`);
  assert.equal(w.eval('startAnchorFor(1)'), null, 'none → 앵커 없음');
  assert.equal(w.eval('carryStayFor(1)'), null, 'none → carry 없음');
  assert.equal(w.eval('hm(dayContext(1).timeline[0].eta)'), '09:00', 'none → 이월 이동 미반영');
  assert.equal(w.eval('animPath().some(p=>p.di===1)'), false, 'none → 재생에 Day2 이월 구간 없음(단일 장소)');
});

test('통합: 분리 일정의 모든 가지·합류 구간을 각 출발시각으로 실제 조회한다', { skip: noJsdom },()=>{
  const w=boot();
  try{
    withSplitJourney(w);
    w.eval('renderSidebar()');
    const expected=JSON.parse(w.eval(`JSON.stringify(dayContext(1).legs.map(l=>({from:l.from.name,to:l.to.name,mode:'transit',when:planDepartISO(isoDateOf(1),l.depart,'Europe/Madrid')})))`));
    const requested=JSON.parse(JSON.stringify(w.routeRequests));
    expected.forEach(leg=>assert.ok(requested.some(r=>JSON.stringify(r)===JSON.stringify(leg)),JSON.stringify(leg)));
    assert.ok(requested.every(r=>expected.some(l=>l.from===r.from&&l.to===r.to)),'가지 사이의 가짜 이동은 조회하지 않는다');
  }finally{w.close();}
});

test('통합: 여행 모드의 다음·목록도 비숙소 앵커와 분리 가지의 실제 구간을 쓴다', { skip: noJsdom },()=>{
  const w=boot();
  try{
    withSplitJourney(w);
    w.eval(`renderEnergy=()=>{};renderSuggestions=()=>{};renderDayFlow=()=>{};_adapt=null;
      renderTravel(1,{todayISO:'2030-01-01',nowMin:0});`);
    const expected=JSON.parse(w.eval(`JSON.stringify(dayContext(1).legs.map(l=>({from:l.from.name,to:l.to.name,mode:'transit',when:planDepartISO(isoDateOf(1),l.depart,'Europe/Madrid')})))`));
    const requested=JSON.parse(JSON.stringify(w.routeRequests));
    expected.forEach(leg=>assert.ok(requested.some(r=>JSON.stringify(r)===JSON.stringify(leg)),JSON.stringify(leg)));
    assert.ok(requested.every(r=>expected.some(l=>l.from===r.from&&l.to===r.to)),'현재 배열 다음 행으로 임의의 경로를 만들지 않는다');
    assert.equal(w.document.querySelectorAll('#travelList .tLeg').length,4);
  }finally{w.close();}
});

test('통합: 전체 지도는 전날 앵커에서 갈라지는 두 출발 구간을 모두 그린다', { skip: noJsdom },()=>{
  const w=boot();
  try{
    withSplitJourney(w);
    w.eval(`window.drawn=[];ME=()=>({ready:()=>true});setEngine=()=>{};desiredEngine=()=>'google';
      clearOverlays=()=>{};addPin=()=>{};addLegChip=()=>{};addGhostStay=()=>{};
      addLine=(pts,color,opacity,dashed)=>window.drawn.push({pts,dashed});
      for(const l of dayContext(1).legs) legCache[l.key]={sec:600,m:10000,est:true};render();`);
    const carries=JSON.parse(JSON.stringify(w.drawn)).filter(l=>l.dashed);
    assert.equal(carries.length,2);
    assert.deepEqual(carries.map(l=>l.pts[0]),[{lat:41,lng:2},{lat:41,lng:2}]);
    assert.deepEqual(carries.map(l=>l.pts.at(-1)),[{lat:41.01,lng:2},{lat:41,lng:2.02}]);
  }finally{w.close();}
});

test('통합: 재생은 가지를 바꿀 때 가짜 이동 거리를 더하거나 보간하지 않는다', { skip: noJsdom },()=>{
  const w=boot();
  try{
    withSplitJourney(w);
    w.eval(`activeDay=2;window.moved=[];HTMLElement.prototype.animate=()=>({});
      ME=()=>({ready:()=>true,relayout:()=>{},fit:()=>{},waitTiles:()=>new Promise(()=>{}),
        moveMarker:()=>({move:(lat,lng)=>window.moved.push({lat,lng}),remove:()=>{}})});
      playTrip();
      const testLegs=dayContext(1).legs;
      const testDistances=testLegs.map(l=>haversine(l.from,l.to));
      play.seekPreview((testDistances[0]+testDistances[1]/2)/testDistances.reduce((a,b)=>a+b,0));`);
    const point=w.moved.at(-1);
    assert.ok(Math.abs(point.lat-41)<1e-7);
    assert.ok(Math.abs(point.lng-2.01)<1e-7,'두번째 가지 출발점→B의 중간에 있어야 한다');
    w.eval('stopPlay()');
  }finally{w.close();}
});

test('통합: 마지막 분리의 모든 숙소 복귀를 조회·지도·여행 모드·하루 합계에 한 번씩 반영한다', { skip: noJsdom },()=>{
  const w=boot();
  try{
    withSplitJourney(w);
    w.eval(`Object.assign(trip().days[0].spots[0],{stay:true,nights:3});
      trip().days[1].spots.pop();trip().days[1].returnMode='taxi';trip().days.push({spots:[]});
      legMinutes=(from,to)=>to.stay?(from.name==='A'?20:90):10;
      for(const leg of dayContext(1).legs) legCache[leg.key]={sec:legMinutes(leg.from,leg.to)*60,m:10000,taxi:leg.returning?100:0,est:true};
      renderSidebar();`);
    const result=JSON.parse(w.eval(`JSON.stringify((()=>{const ctx=dayContext(1),day=ctx.day;return {
      returns:ctx.backLegs.map(l=>({from:l.from.name,to:l.to.name,mode:l.mode})), representative:ctx.backLeg.from.name,
      route:dayRoute(day),end:dayEndMin(day,ctx.anchor,ctx.backLeg),distance:dayDistance(day),
      expectedDistance:2*(haversine(ctx.anchor,day.spots[0])+haversine(ctx.anchor,day.spots[1]))
    };})())`));
    assert.deepEqual(result.returns,[{from:'A',to:'출발점',mode:'taxi'},{from:'B',to:'출발점',mode:'taxi'}]);
    assert.equal(result.representative,'B','체류가 긴 가지가 아니라 실제 복귀 도착이 늦은 가지가 대표다');
    assert.deepEqual(result.route,{sec:7800,m:40000,taxi:200},'이월 출발·두 복귀를 중복 없이 합산');
    assert.equal(result.end,645);
    assert.ok(Math.abs(result.distance-result.expectedDistance)<1e-7);
    for(const leg of result.returns) assert.ok(w.routeRequests.some(r=>r.from===leg.from&&r.to===leg.to&&r.mode===leg.mode));
    w.eval(`activeDay=2;window.drawn=[];ME=()=>({ready:()=>true});setEngine=()=>{};desiredEngine=()=>'google';
      clearOverlays=()=>{};addPin=()=>{};addLegChip=()=>{};addGhostStay=()=>{};
      addLine=(pts,color,opacity,dashed)=>window.drawn.push({pts,dashed});render();
      renderEnergy=()=>{};renderSuggestions=()=>{};renderDayFlow=()=>{};_adapt=null;
      renderTravel(1,{todayISO:'2030-01-01',nowMin:0});`);
    assert.equal(w.drawn.filter(l=>l.dashed).length,2,'숙소로 향하는 두 복귀선');
    assert.equal(w.document.querySelectorAll('#travelList .tLeg').length,4,'출발 두 구간과 복귀 두 구간');
    const playback=JSON.parse(w.eval(`JSON.stringify(animPath().filter(p=>p.breakBefore).map(p=>({from:p.from,to:p.to,mode:p.mode})))`));
    assert.equal(playback.length,4);
    assert.deepEqual(playback.filter(p=>p.to==='출발점'),result.returns);
  }finally{w.close();}
});

test('통합: 혼합 여행 엔진이 보는 범위 따라 전환 (국내일=카카오 / 해외일=구글 / 전체=구글)', { skip: noJsdom }, () => {
  const w = boot();
  withTrip(w, `[
    {mode:'car',spots:[{lat:37.5665,lng:126.978,name:'Seoul',city:'Seoul'}]},
    {mode:'transit',spots:[{lat:35.68,lng:139.76,name:'Tokyo',city:'Tokyo'}]}
  ]`);
  w.eval('activeDay=0'); assert.equal(w.eval('desiredEngine()'), 'google', '혼합 전체 → 구글');
  w.eval('activeDay=1'); assert.equal(w.eval('desiredEngine()'), 'kakao', '국내 일자 → 카카오');
  w.eval('activeDay=2'); assert.equal(w.eval('desiredEngine()'), 'google', '해외 일자 → 구글');
});

test('통합: 구간별 수단(legMode) 우선, 없거나 무효면 일자 기본/car', { skip: noJsdom }, () => {
  const w = boot();
  assert.equal(w.eval(`legModeOf({mode:'walk',spots:[]}, {legMode:'flight'})`), 'flight');
  assert.equal(w.eval(`legModeOf({mode:'walk',spots:[]}, {})`), 'walk');
  assert.equal(w.eval(`legModeOf({mode:'zzz',spots:[]}, {legMode:'bad'})`), 'car');
});

test('통합: 긴 일정 카드는 주요 정보·메타·이동 행을 분리하고 작업 메뉴를 보존한다', { skip: noJsdom }, () => {
  const w = boot();
  const longName = 'Aeropuerto Adolfo Suárez Madrid-Barajas International Terminal 4S 출국장 매우 긴 장소명';
  withTrip(w, JSON.stringify([{
    title: '마드리드에서 세비야를 거쳐 구시가지까지 이동하는 매우 긴 일정 제목',
    mode: 'transit', startAt: '07:00', timeZone: 'Europe/Madrid',
    spots: [
      { name: 'Madrid 출발 숙소', lat: 40.4168, lng: -3.7038, city: 'Madrid', stay: true, nights: 2, stayMin: 30 },
      { name: longName, lat: 40.4983, lng: -3.5676, city: 'Madrid', at: '08:30', bookAt: '08:00', stayMin: 90,
        cost: 228, cur: 'EUR', bookUrl: 'https://example.com/booking', opt: true, legMode: 'transit' },
      { name: '좌표가 아직 없는 아주 긴 후보 장소 이름과 추가 설명', city: 'Sevilla', opt: true }
    ]
  }]));
  w.eval('renderSidebar()');

  const card = w.document.querySelector('.dayCard');
  assert.ok(card.querySelector('.dayHeadMain .dayTitle'), '일자 제목은 첫 행');
  assert.ok(card.querySelector('.dayHeadMain > .actionMenu'), '일자 메뉴는 첫 행의 고정 열');
  assert.ok(card.querySelector('.dayHeadMeta .date'), '날짜는 두 번째 메타 행');
  assert.ok(card.querySelector('.dayHeadMeta .modeBtn'), '이동수단은 두 번째 메타 행');

  const spot = card.querySelector('.spot[data-si="1"]');
  const main = spot.querySelector(':scope > .spotMain');
  assert.ok(main.querySelector(':scope > .spotTime'), 'ETA 독립 열');
  assert.equal(main.querySelector('.spotName').textContent, longName, '장소명 원문 보존');
  assert.equal(main.querySelector('.spotIdentity').title, longName, '잘린 장소명의 전체 title 제공');
  assert.match(main.querySelector('.spotIdentity').getAttribute('aria-label'), new RegExp(longName), '접근 가능한 전체 이름 제공');
  assert.ok(main.querySelector(':scope > .actionMenu'), '장소 메뉴는 44px 전용 열');

  const meta = spot.querySelector(':scope > .spotMeta');
  assert.ok(meta, '메타데이터 독립 행');
  assert.ok(meta.children.length >= 5, '여러 메타데이터가 개별 항목으로 분리');
  [...meta.children].forEach((item) => assert.ok(item.classList.contains('spotMetaItem'), `${item.outerHTML} 메타 항목 클래스`));
  assert.equal(meta.querySelectorAll('.cost').length, 2, '외화 원금과 원화 환산을 별도 항목으로 분리');
  assert.ok(meta.querySelector('.book[href="https://example.com/booking"]'), '예약 링크 보존');

  const leg = spot.querySelector(':scope > .spotLeg');
  assert.ok(leg.querySelector('.legModeBtn'), '구간 수단 버튼 보존');
  assert.ok(leg.querySelector('.leg'), '거리·시간 구간 정보 보존');
  // 들어오는 구간은 카드 위 — 아래에 있으면 다음 장소로 가는 구간처럼 읽힌다
  assert.equal(spot.firstElementChild, leg, '들어오는 구간은 장소 이름보다 위에 있다');
  assert.match(leg.textContent, /이전 장소에서/, '어디서 오는 길인지 말한다');
  const list = card.querySelector('.spotList');
  assert.equal(list.children.length, list.querySelectorAll(':scope > .spot').length, '.spotList 자식은 장소 행뿐이다(드래그 인덱스)');
  ['위로', '아래로', '편집', '복사', '삭제'].forEach((title) => assert.ok(spot.querySelector(`.actionMenuPanel [title="${title}"]`), `${title} 동작 보존`));

  const noLoc = card.querySelector('.spot[data-si="2"]');
  assert.ok(noLoc.querySelector(':scope > .spotMeta .noloc'), '위치 지정도 메타 행에 배치');
  w.close();
});

test('통합: 예약 가격 추적 — 확정 배지·확정/잠재 분리 요약·필터바 칩 배선', { skip: noJsdom }, () => {
  const w = boot();
  // 해외 좌표(스페인) — render()가 카카오 엔진 로드를 시도하지 않게. 오퍼는 마지막 성공 조회 레코드로 주입
  w.eval(`store.trips.push({id:'__bk__',name:'B',start:'2026-08-01',
      days:[{mode:'car',spots:[{lat:39.5,lng:-0.4,name:'Cap Rocat',city:'Mallorca',stay:true,bookingId:'bk1',placeId:'ChIJtest1234'}]}],
      bookings:[{id:'bk1',type:'hotel',title:'Cap Rocat',price:1350000,track:true,refundable:true,adults:2,rooms:1,start:'2099-10-30',end:'2099-11-01'}]});
    store.activeId='__bk__'; activeDay=0;
    priceStore['bk1']={at:new Date().toISOString(), err:null,
      obs:[{price:1180000,cur:'KRW',seller:'Expedia',quality:'EQUIVALENT',at:new Date().toISOString()}],
      offers:[{seller:'Expedia',price:1180000,cur:'KRW',refundable:true,link:'https://www.expedia.com/x'},
              {seller:'Agoda',price:1160000,cur:'KRW'}]};`);
  w.eval('render()');
  // 숙소 카드에 🔴 확정 절약 배지 (동일 조건 오퍼 기준)
  const badge = w.document.querySelector('.spot .pxBtn .pxBadge.pxSave');
  assert.ok(badge, '확정 절약 배지 표시');
  assert.match(badge.textContent, /170,000.*절약 가능/);
  // 상태 판정 배선 — 확정(Expedia)과 잠재(Agoda, 더 저렴하지만 미확인)를 분리
  const st = JSON.parse(w.eval(`JSON.stringify(hotelStateOf(bookingOf('bk1')))`));
  assert.equal(st.state, 'SAVING_AVAILABLE');
  assert.equal(st.confirmed.saving, 170000);
  assert.equal(st.confirmed.offer.seller, 'Expedia');
  assert.equal(st.potential.offer.seller, 'Agoda');
  assert.equal(st.potential.delta, 190000);
  const sum = JSON.parse(w.eval('JSON.stringify(tripSavingInfo())'));
  assert.equal(sum.booked, 1350000);
  assert.equal(sum.confirmed, 170000);
  assert.equal(sum.potential, 190000);
  // 필터바 칩은 확정 금액을 우선 표기
  assert.match(w.document.querySelector('#filterbar .pxChip').textContent, /170,000/);
  // 목록 모달 — 확정·잠재를 별도 행으로 (§31: 섞지 않는다)
  w.eval('renderBookingList()');
  const summary = w.document.getElementById('bookingSummary').textContent;
  assert.match(summary, /같은 조건으로 지금 아낄 수 있는 돈/);
  assert.match(summary, /조건 확인 필요/);
  assert.match(summary, /190,000/);
  // 상세 박스 — 판매처 비교에 매칭·검증 두 축 구분 표시 (P0-3: 미검증 확정은 '검증 필요'를 함께)
  w.eval(`editingBooking='bk1'; renderBookingStatusBox(bookingOf('bk1'))`);
  const boxText = w.document.getElementById('bkStatus').textContent;
  assert.match(boxText, /조건상 동일해 보임 · 판매처 검증 필요/, '메타서치 확정가는 검증 필요를 명시');
  assert.match(boxText, /조건 확인 필요/);
  assert.match(boxText, /마지막 가격 확인/);
  assert.ok(w.document.querySelector('#bkStatus #bkRebooked'), '[재예약했어요] 액션 제공');
  assert.ok(w.document.querySelector('#bkStatus a[href^="https://www.expedia.com"]'), '판매처 딥링크(https만)');
  w.close();
});

test('통합: checkBookingPrice — 실 프록시 흐름(성공·쿨다운·중복알림 방지·실패 보존)', { skip: noJsdom }, async () => {
  const w = boot();
  w.eval(`store.trips.push({id:'__bk2__',name:'B',days:[{spots:[]}],
      bookings:[{id:'bkx',type:'hotel',title:'Cap Rocat',price:1350000,track:true,refundable:true,start:'2099-10-30',end:'2099-11-01'},
                {id:'bkc',type:'car',title:'렌터카',price:500000,track:true,start:'2099-10-30',end:'2099-11-01'},
                {id:'bko',type:'hotel',title:'추적 끔',price:100000,track:false,start:'2099-10-30',end:'2099-11-01'}]});
    store.activeId='__bk2__';
    window.__alerts=0; onSavingOpportunity(()=>{window.__alerts++;});
    window.__fetchCalls=0;
    window.fetch=async(url,opts)=>{   // 호텔 프록시만 응답 — 부트가 큐잉한 경로 조회 등은 기존처럼 거부
      if(!String(url).includes('/api/hotel-offers')) throw new Error('no-net');
      window.__fetchCalls++;
      return {ok:true, json:async()=>({status:'OK', property:{name:'Cap Rocat', token:'tok_cap', confidence:0.95},
        offers:[{seller:'Expedia', price:1180000, cur:'KRW', refundable:true, link:'https://www.expedia.com/x'},
                {seller:'Agoda', price:1160000, cur:'KRW'}]})}; };`);
  const r1 = await w.eval(`checkBookingPrice('bkx',{force:true})`);
  assert.ok(r1 && r1.ok, '조회 성공');
  assert.equal(w.eval(`priceStore['bkx'].offers.length`), 2, '오퍼 저장');
  assert.equal(w.eval(`priceStore['bkx'].offers[0].quality`), 'EQUIVALENT', '조건 매칭 계산됨');
  assert.equal(w.eval(`priceStore['bkx'].obs.length`), 1, '하루 1점 관측 — 확정 후보 기준');
  assert.equal(w.eval(`priceStore['bkx'].obs[0].price`), 1180000);
  assert.equal(w.eval(`bookingOf('bkx').ptoken`), 'tok_cap', 'property 매핑 캐시 저장(§23)');
  assert.equal(w.eval(`window.__alerts`), 1, '확정 절약 알림 1회');
  // 쿨다운: 방금 확인 → 재조회 없이 저장값 유지 (§27)
  const r2 = await w.eval(`checkBookingPrice('bkx',{force:true})`);
  assert.ok(r2 && r2.cooldown, '쿨다운 반환');
  assert.equal(w.eval(`window.__fetchCalls`), 1, '추가 API 호출 없음');
  // 같은 가격 재발견 → 알림 반복 금지 (§29): 마지막 확인을 과거로 돌리고 재조회
  w.eval(`priceStore['bkx'].at=new Date(Date.now()-3600e3).toISOString()`);
  await w.eval(`checkBookingPrice('bkx',{force:true})`);
  assert.equal(w.eval(`window.__alerts`), 1, '같은 가격은 다시 알리지 않음');
  // 렌터카는 Discovery Provider가 없으므로 조회하지 않는다 (가짜 데이터 금지 §43)
  assert.equal(await w.eval(`checkBookingPrice('bkc',{force:true})`), null);
  assert.equal(await w.eval(`checkBookingPrice('bko',{force:true})`), null, '추적 꺼짐');
  assert.equal(w.eval(`window.__fetchCalls`), 2, '호텔 외 종류는 API 호출 없음');
  w.close();
});

test('통합: 가격 조회 실패 — 기존 관측 보존, 최신 가격으로 오인 금지 (§36)', { skip: noJsdom }, async () => {
  const w = boot();
  w.eval(`store.trips.push({id:'__bk3__',name:'B',days:[{spots:[]}],
      bookings:[{id:'bkf',type:'hotel',title:'H',price:1000000,track:true,refundable:true,start:'2099-10-30',end:'2099-11-01'}]});
    store.activeId='__bk3__';
    priceStore['bkf']={at:'2026-08-20T00:00:00Z', err:null, obs:[{price:990000,cur:'KRW',seller:'X',quality:'EQUIVALENT',at:'2026-08-20T00:00:00Z'}],
      offers:[{seller:'X',price:990000,cur:'KRW',refundable:true}]};
    window.fetch=async()=>{ const e=new Error('down'); throw e; };`);
  assert.equal(await w.eval(`checkBookingPrice('bkf',{force:true})`), null);
  assert.equal(w.eval(`priceStore['bkf'].err.code`), 'NETWORK_ERROR', '실패 원인 기록');
  assert.equal(w.eval(`priceStore['bkf'].obs.length`), 1, '기존 관측 보존');
  assert.equal(w.eval(`priceStore['bkf'].at`), '2026-08-20T00:00:00Z', '마지막 성공 시각 유지');
  // 상세 박스에 실패·마지막 성공 조회를 그대로 안내
  w.eval(`editingBooking='bkf'; renderBookingStatusBox(bookingOf('bkf'))`);
  assert.match(w.document.getElementById('bkStatus').textContent, /최근 재확인 실패/);
  // 프록시가 AUTH_REQUIRED(503)를 주면 성공 이력 없는 예약은 ERROR 상태로 정직하게 표시
  w.eval(`store.trips.find(t=>t.id==='__bk3__').bookings.push({id:'bkn',type:'hotel',title:'N',price:1,track:true,start:'2099-10-30',end:'2099-11-01'});
    window.fetch=async()=>({ok:false, json:async()=>({error:'AUTH_REQUIRED'})});`);
  await w.eval(`checkBookingPrice('bkn',{force:true})`);
  assert.equal(w.eval(`priceStore['bkn'].err.code`), 'AUTH_REQUIRED');
  assert.equal(w.eval(`hotelStateOf(bookingOf('bkn')).state`), 'ERROR');
  w.close();
});

test('통합: 호텔 매칭 후보(UNMATCHED) — 자동 확정하지 않고 사용자가 선택 (§22)', { skip: noJsdom }, async () => {
  const w = boot();
  w.eval(`store.trips.push({id:'__bk4__',name:'B',days:[{spots:[]}],
      bookings:[{id:'bku',type:'hotel',title:'애매한 이름',price:1,track:true,start:'2099-10-30',end:'2099-11-01'}]});
    store.activeId='__bk4__';
    window.fetch=async()=>({ok:true, json:async()=>({status:'UNMATCHED', candidates:[{name:'후보 호텔 A', token:'tok_a'},{name:'후보 호텔 B', token:'tok_b'}]})});`);
  await w.eval(`checkBookingPrice('bku',{force:true})`);
  assert.equal(w.eval(`priceStore['bku'].err.code`), 'UNMATCHED');
  assert.equal(w.eval(`priceStore['bku'].candidates.length`), 2);
  w.eval(`editingBooking='bku'; renderBookingStatusBox(bookingOf('bku'))`);
  assert.equal(w.document.querySelectorAll('#bkStatus .pxPick').length, 2, '후보 선택 버튼 렌더');
  w.close();
});

test('통합: 검색 오류 분류 classifySearchErr (인증/할당량/네트워크/일반)', { skip: noJsdom }, () => {
  const w = boot();
  assert.equal(w.eval(`classifySearchErr(new Error('Failed to fetch'))`), 'network');
  assert.equal(w.eval(`classifySearchErr(new Error('OVER_QUERY_LIMIT: quota exceeded'))`), 'quota');
  assert.equal(w.eval(`classifySearchErr(new Error('This API project is not authorized to use this API'))`), 'auth');
  assert.equal(w.eval(`classifySearchErr(new Error('RefererNotAllowedMapError'))`), 'auth');
  assert.equal(w.eval(`classifySearchErr(new Error('boom'))`), 'error');
  ['auth', 'quota', 'network', 'error'].forEach(k =>
    assert.equal(w.eval(`typeof SEARCH_ERR_MSG['${k}']`), 'string', `${k} 안내문 존재`));
});

test('통합: 재생 탐색 계산 playSeekTarget / playLegIndexAt', { skip: noJsdom }, () => {
  const w = boot();
  // phases [0..100 dur2000][100..300 dur4000], gtotal 300, frac 0.5 → d=150 (두번째 phase)
  const t = JSON.parse(w.eval(`JSON.stringify(playSeekTarget([{a:0,b:100,dur:2000},{a:100,b:300,dur:4000}], 300, 0.5))`));
  assert.equal(t.pIdx, 1);
  assert.equal(t.d, 150);
  assert.ok(Math.abs(t.elapsed - ((150 - 100) / 200 * 4000)) < 1e-6, `elapsed=${t.elapsed}`);   // 1000ms
  assert.equal(w.eval(`playSeekTarget([{a:0,b:100,dur:2000}], 100, 1).pIdx`), 0);                // 끝은 마지막 phase
  // leg 인덱스: legStarts=[0,50,120]
  assert.equal(w.eval(`playLegIndexAt([0,50,120], 0)`), 0);
  assert.equal(w.eval(`playLegIndexAt([0,50,120], 60)`), 1);
  assert.equal(w.eval(`playLegIndexAt([0,50,120], 200)`), 2);
});

test('통합: 장소 선택 상태는 class 기반으로 붙고, 다른 장소를 고르면 이전 선택이 해제된다', { skip: noJsdom }, () => {
  const w = boot();
  withTrip(w, `[{mode:'car',startAt:'09:00',spots:[
    {lat:37.50,lng:127.00,name:'A',city:'S'},
    {lat:37.55,lng:127.05,name:'B',city:'S',cost:228,cur:'EUR',bookAt:'14:00',bookUrl:'https://example.com',opt:true}
  ]}]`);
  w.eval('renderSidebar()');

  // 선택 → .is-selected 가 붙고 Day 카드도 함께 강조
  w.eval('selectSpotCard(0,1)');
  assert.ok(w.document.querySelector('.spot[data-di="0"][data-si="1"].is-selected'), '선택한 장소에 is-selected');
  assert.ok(w.document.querySelector('.dayCard.is-selected'), '해당 Day 카드도 강조');

  // 다른 장소 선택 → 이전 선택 해제(항상 하나만)
  w.eval('selectSpotCard(0,0)');
  assert.equal(w.document.querySelectorAll('.spot.is-selected').length, 1, '선택은 항상 하나');
  assert.ok(w.document.querySelector('.spot[data-di="0"][data-si="0"].is-selected'), '새 선택으로 이동');

  // 재렌더 후에도 선택 유지 (DOM이 새로 만들어져도 상태 복원)
  w.eval('renderSidebar()');
  assert.ok(w.document.querySelector('.spot[data-di="0"][data-si="0"].is-selected'), '재렌더 후 유지');

  // 강조를 inline 배경으로 넣지 않는다 (class 기반 통일) — style 속성은 도시색 토큰(--c) 용도로만 쓴다
  const inline = w.document.querySelector('.spot.is-selected').getAttribute('style') || '';
  assert.ok(!/background/i.test(inline), 'inline 배경 미사용');
  assert.ok(/^--c:/.test(inline) || inline === '', 'style 속성은 도시색 토큰만');

  // 사라진 인덱스를 가리키면 자동 해제
  w.eval('selectSpotCard(0,99); renderSidebar()');
  assert.equal(w.document.querySelectorAll('.spot.is-selected').length, 0, '없는 선택은 해제');

  // 선택 해제
  w.eval('selectSpotCard(0,1); selectSpotCard(null)');
  assert.equal(w.document.querySelectorAll('.spot.is-selected').length, 0, '명시적 해제');
  w.close();
});

test('통합: 선택 상태가 장소 클릭·작업 메뉴 동작을 방해하지 않는다', { skip: noJsdom }, () => {
  const w = boot();
  withTrip(w, `[{mode:'car',startAt:'09:00',spots:[{lat:37.50,lng:127.00,name:'A',city:'S'}]}]`);
  w.eval('renderSidebar(); selectSpotCard(0,0)');
  const spot = w.document.querySelector('.spot.is-selected');

  // 이름 버튼(지도 보기)과 작업 메뉴가 선택 상태에서도 그대로 존재
  assert.ok(spot.querySelector('.spotIdentity'), '이름 버튼 유지');
  const menu = spot.querySelector('.actionMenu');
  assert.ok(menu, '⋮ 작업 메뉴 유지');
  assert.ok(menu.querySelector('summary'), '메뉴 트리거 유지');

  // focusSpot(선택+지도 이동)이 예외 없이 동작
  assert.doesNotThrow(() => w.eval('focusSpot(0,0)'), 'focusSpot 무예외');
  assert.ok(w.document.querySelector('.spot[data-di="0"][data-si="0"].is-selected'), 'focusSpot 후에도 선택');

  // 메뉴 열기(details)가 선택 상태에서도 동작
  menu.setAttribute('open', '');
  assert.ok(menu.hasAttribute('open'), '작업 메뉴 열림');
  w.close();
});

test('통합: 한글 호텔명은 영문으로 변환해 시세를 조회하고 결과를 캐시한다', { skip: noJsdom }, async () => {
  const w = boot();
  // SerpApi는 한글 쿼리로 엉뚱한 숙소를 주므로, Google Places(영문 응답)로 한 번 바꿔 조회한다
  w.eval(`googlePlaces=async()=>({list:[{name:'The Shilla Seoul'}],err:null});`);
  const b = w.eval(`(async()=>{
    const b={id:'bk9', title:'신라호텔'};
    const name=await enNameForBooking(b,{name:'신라호텔', lat:37.5559, lng:127.0054});
    return JSON.stringify({name, cached:b.enName});
  })()`);
  const out = JSON.parse(await b);
  assert.equal(out.name, 'The Shilla Seoul', '영문명으로 조회');
  assert.equal(out.cached, 'The Shilla Seoul', '예약에 캐시되어 재조회하지 않음');

  // 이미 영문이면 그대로 쓰고 Places를 호출하지 않는다
  w.eval(`googlePlaces=async()=>{ throw new Error('called'); };`);
  const en = await w.eval(`enNameForBooking({id:'bk8',title:'Lotte Hotel Seoul'},{name:'Lotte Hotel Seoul'})`);
  assert.equal(en, 'Lotte Hotel Seoul');

  // 변환이 실패해도 원래 이름으로 진행한다(후보 선택 UI가 마지막 안전망)
  const fb = await w.eval(`enNameForBooking({id:'bk7',title:'신라호텔'},{name:'신라호텔'})`);
  assert.equal(fb, '신라호텔');
  w.close();
});

test('통합: 숙소 카드에서 가격 추적을 시작할 수 있고, 예약이 생기면 상태 배지로 바뀐다', { skip: noJsdom }, () => {
  const w = boot();
  withTrip(w, `[{mode:'car',startAt:'09:00',spots:[
    {name:'Lotte Hotel Seoul',lat:37.5651,lng:126.9814,city:'Seoul',stay:true,nights:3},
    {name:'경복궁',lat:37.5796,lng:126.9770,city:'Seoul'}
  ]}]`);
  w.eval('renderSidebar()');

  // 숙소에만 노출된다 — 기능을 ☰ 메뉴에서만 찾을 수 있던 문제를 카드에서 해결
  assert.equal(w.document.querySelectorAll('.pxStart').length, 1, '숙소 1곳에만');
  assert.ok(!w.document.querySelectorAll('.spot')[1].querySelector('.pxStart'), '일반 장소엔 없음');

  // 이름·기간·장소 연결이 미리 채워져 예약가만 넣으면 된다
  w.eval('startHotelTracking(0,0)');
  const val = (id) => w.document.getElementById(id).value;
  assert.ok(w.document.getElementById('bookingModalBg').classList.contains('show'), '예약 모달 열림');
  assert.equal(val('bkTitle'), 'Lotte Hotel Seoul');
  assert.equal(val('bkStart'), '2026-08-01');
  assert.equal(val('bkEnd'), '2026-08-04', '연박(3박)이 체크아웃에 반영');
  assert.notEqual(val('bkSpot'), '', '일정 장소가 연결됨');

  // 예약이 연결되면 시작 버튼 대신 추적 상태가 보인다
  w.eval(`trip().bookings=[{id:'bkZ',type:'hotel',title:'Lotte Hotel Seoul',price:600000,cur:'KRW',start:'2099-10-30',end:'2099-11-02',track:true}];
    trip().days[0].spots[0].bookingId='bkZ'; renderSidebar();`);
  assert.ok(!w.document.querySelector('.pxStart'), '시작 버튼은 사라짐');
  assert.match(w.document.querySelector('.pxBtn').textContent, /가격 추적/);
  w.close();
});

test('통합: 조회 실패는 원인 코드를 함께 보여주고, 잘못된 매물 매핑은 스스로 버린다', { skip: noJsdom }, async () => {
  const w = boot();
  withTrip(w, `[{mode:'car',startAt:'09:00',spots:[{name:'H',lat:37.5,lng:127,city:'S',stay:true,bookingId:'bkE'}]}]`);
  w.eval(`trip().bookings=[{id:'bkE',type:'hotel',title:'H',price:500000,cur:'KRW',start:'2099-10-30',end:'2099-11-01',track:true,ptoken:'STALE_TOKEN'}];`);

  // 매물 관련 실패면 저장된 ptoken을 버려야 다음 조회에서 다시 검색한다(같은 실패 무한반복 방지)
  w.eval(`MetasearchHotelProvider.searchOffers=async()=>{ throw Object.assign(new Error('x'),{code:'PROPERTY_NOT_FOUND'}); };`);
  await w.eval(`checkBookingPrice('bkE',{force:true})`);
  assert.equal(w.eval(`bookingOf('bkE').ptoken`), undefined, '잘못된 매핑 폐기');
  assert.equal(w.eval(`recOf('bkE').err.code`), 'PROPERTY_NOT_FOUND');

  // 네트워크 오류처럼 매물과 무관한 실패는 매핑을 유지한다
  w.eval(`bookingOf('bkE').ptoken='KEEP'; recOf('bkE').err=null; recOf('bkE').at=null;
    MetasearchHotelProvider.searchOffers=async()=>{ throw Object.assign(new Error('x'),{code:'NETWORK_ERROR'}); };`);
  await w.eval(`checkBookingPrice('bkE',{force:true})`);
  assert.equal(w.eval(`bookingOf('bkE').ptoken`), 'KEEP', '네트워크 오류엔 매핑 유지');

  // 화면에 원인 코드가 함께 나온다
  w.eval(`openBookingModal('bkE')`);
  assert.match(w.document.getElementById('bkStatus').textContent, /NETWORK_ERROR/);
  w.close();
});

test('통합: 체크인이 지난 예약은 조회하지 않고 "추적을 마쳤어요"로 안내한다', { skip: noJsdom }, async () => {
  const w = boot();
  const day = (d) => new Date(Date.now() + d * 86400000).toISOString().slice(0, 10);
  withTrip(w, `[{mode:'car',startAt:'09:00',spots:[{name:'H',lat:37.5,lng:127,city:'S',stay:true,bookingId:'bkP'}]}]`);
  // 체크인은 지났고 체크아웃은 아직 — 지금까지 매 조회가 PROVIDER_ERROR로 실패하던 조합
  w.eval(`trip().bookings=[{id:'bkP',type:'hotel',title:'H',price:500000,cur:'KRW',start:'${day(-3)}',end:'${day(2)}',track:true}];
    window.called=0; MetasearchHotelProvider.searchOffers=async()=>{ window.called++; throw new Error('should not be called'); };`);

  const r = await w.eval(`checkBookingPrice('bkP',{force:true})`);
  assert.equal(r, null, '조회를 시도하지 않는다');
  assert.equal(w.eval('called'), 0, 'upstream 호출 없음(유료 호출 낭비 방지)');

  w.eval(`openBookingModal('bkP')`);
  assert.match(w.document.getElementById('bkStatus').textContent, /추적을 마쳤어요/);
  w.close();
});

test('통합: 체크아웃이 체크인보다 앞서면 저장을 막는다(잘못된 날짜가 조회 실패로 이어지던 문제)', { skip: noJsdom }, () => {
  const w = boot();
  withTrip(w, `[{mode:'car',startAt:'09:00',spots:[{name:'H',lat:37.5,lng:127,city:'S',stay:true}]}]`);
  w.eval('openBookingModal(null)');
  const set = (id, v) => { w.document.getElementById(id).value = v; };
  set('bkType', 'STAY'); set('bkTitle', 'H'); set('bkPrice', '500000');
  set('bkStart', '2099-11-05'); set('bkEnd', '2099-11-02');   // 역순
  w.document.getElementById('bkSave').click();
  assert.equal(w.eval('(trip().bookings||[]).length'), 0, '역순 날짜는 저장되지 않는다');

  set('bkEnd', '2099-11-05');                                  // 같은 날
  w.document.getElementById('bkSave').click();
  assert.equal(w.eval('(trip().bookings||[]).length'), 0, '같은 날도 저장되지 않는다');

  set('bkEnd', '2099-11-07');                                  // 정상
  w.document.getElementById('bkSave').click();
  assert.equal(w.eval('(trip().bookings||[]).length'), 1, '정상 날짜는 저장');
  w.close();
});

test('통합: 예약의 결제 상태는 결제함만 저장되고 예약 목록·전체 비용이 그 값을 따른다', { skip: noJsdom }, () => {
  const w = boot();
  withTrip(w, `[{mode:'car',startAt:'09:00',spots:[{name:'H',lat:37.5,lng:127,city:'S',stay:true}]}]`);
  w.eval('openBookingModal(null)');
  const set = (id, v) => { w.document.getElementById(id).value = v; };
  set('bkType', 'FLIGHT'); set('bkTitle', '항공'); set('bkPrice', '300000'); set('bkPayState', 'PAID');
  w.document.getElementById('bkSave').click();
  assert.equal(w.eval('trip().bookings[0].payState'), 'PAID', '결제함은 저장된다');
  w.eval('openBookingList()');
  assert.ok(w.document.getElementById('bookingListBody').textContent.includes('결제 완료'), '목록이 상태를 말한다');
  w.eval(`openBookingModal(trip().bookings[0].id)`);
  assert.equal(w.document.getElementById('bkPayState').value, 'PAID', '다시 열면 그대로다');
  assert.ok(w.document.querySelector('#bkType option[value="FOOD"]').disabled, '저장된 예약은 예약 아닌 분류로 못 옮긴다');
  assert.ok(!w.document.querySelector('#bkType option[value="STAY"]').disabled);
  set('bkPayState', 'RESERVED');
  w.document.getElementById('bkSave').click();
  assert.equal(w.eval('trip().bookings[0].payState'), undefined, '예약은 저장하지 않는다 — 없으면 예약이다');
  w.close();
});

test('통합: 예약이 아닌 결제 항목은 같은 편집기로 여행 단위 비용(trip.costItems)에 저장되고 한 목록에 나온다', { skip: noJsdom }, () => {
  const w = boot();
  withTrip(w, `[{mode:'car',startAt:'09:00',spots:[{name:'H',lat:37.5,lng:127,city:'S',stay:true}]}]`);
  const set = (id, v) => { w.document.getElementById(id).value = v; };
  w.eval('openBookingList()');
  w.document.getElementById('bookingAdd').click();
  assert.equal(w.document.getElementById('bkModalTitle').textContent, '결제 항목 추가');
  assert.equal(w.document.querySelectorAll('#bkType option').length, 9, '분류는 하루 비용·앱과 같은 9가지');
  set('bkType', 'OTHER'); w.eval('toggleBkFields()');
  assert.equal(w.document.getElementById('bkPeriodWrap').style.display, 'none', '예약이 아니면 기간이 없다');
  assert.equal(w.document.getElementById('bkBookingExtra').style.display, 'none', '취소 조건·추적도 없다');
  assert.equal(w.document.getElementById('bkTitleLabel').textContent, '항목 이름 *');
  set('bkTitle', '여행자보험'); set('bkPrice', '30,000'); set('bkPayState', 'PAID');
  w.document.getElementById('bkSave').click();
  assert.deepEqual(w.eval('JSON.stringify(trip().costItems.map(i=>[i.title,i.amount,i.kind,i.payState,i.costBasis]))'),
    JSON.stringify([['여행자보험', 30000, 'OTHER', 'PAID', 'TOTAL']]));
  assert.equal(w.eval('(trip().bookings||[]).length'), 0, '예약으로는 저장되지 않는다');
  assert.equal(w.eval('tripCostBreakdown().prep'), 30000);
  assert.ok(w.document.getElementById('bookingListBody').textContent.includes('여행자보험'), '예약과 한 목록');
  // 원화 소수는 거절한다
  w.document.getElementById('bookingAdd').click();
  set('bkType', 'OTHER'); set('bkTitle', '유심'); set('bkPrice', '12.345');
  w.document.getElementById('bkSave').click();
  assert.equal(w.eval('trip().costItems.length'), 1);
  // 편집 — 예약 분류로는 못 옮기고, 같은 항목을 고친다
  w.eval(`openBookingModal(trip().costItems[0].id)`);
  assert.equal(w.document.getElementById('bkModalTitle').textContent, '결제 항목 편집');
  assert.ok(w.document.querySelector('#bkType option[value="STAY"]').disabled, '저장된 비용은 예약 분류로 못 옮긴다');
  assert.equal(w.document.getElementById('bkPayState').value, 'PAID');
  set('bkType', 'TICKET'); set('bkPrice', '35,000');
  w.document.getElementById('bkSave').click();
  assert.deepEqual(w.eval('JSON.stringify(trip().costItems.map(i=>[i.kind,i.amount]))'), JSON.stringify([['TICKET', 35000]]));
  // 삭제 — 같은 버튼
  w.eval(`window.confirm=()=>true; openBookingModal(trip().costItems[0].id); document.getElementById('bkDelBtn').click(); document.getElementById('costDeleteConfirm').click();`);
  assert.equal(w.eval('trip().costItems'), undefined, '비면 필드째 사라진다');
  w.close();
});

test('통합: 연박 숙소의 비용은 일자 카드에서 하루치로 나뉘고 전체 비용에는 전액이다', { skip: noJsdom }, () => {
  const w = boot();
  withTrip(w, `[{title:'D1',drive:'',note:'',mode:'walk',spots:[{name:'호텔',city:'A',desc:'',lat:1,lng:1,stay:true,nights:3,cost:90000,payState:'PAID'},{name:'점심',city:'A',desc:'',lat:1,lng:1,cost:12000}]},
    {title:'D2',drive:'',note:'',mode:'walk',spots:[{name:'카페',city:'A',desc:'',lat:1,lng:1,cost:5000}]},
    {title:'D3',drive:'',note:'',mode:'walk',spots:[]},
    {title:'D4',drive:'',note:'',mode:'walk',spots:[]}]`);
  w.eval('render()');
  const dayCosts = () => [...w.document.querySelectorAll('.dayCard')].map(c => {
    const el = [...c.querySelectorAll('.dist')].find(x => x.textContent.includes('하루 비용'));
    return el ? +el.textContent.replace(/\s+/g, '').match(/하루비용약₩([\d,]+)/)[1].replace(/,/g, '') : 0;
  });
  assert.deepEqual(dayCosts(), [30000 + 12000, 30000 + 5000, 30000, 0], '3박은 세 날에 3만씩');
  assert.equal(w.eval('dayCostOn(0)'), 42000);
  assert.equal(w.eval('dayCost(trip().days[0])'), 102000, '전액은 그대로 — 전체 비용용');
  assert.equal(w.eval('tripCostBreakdown().spots'), 90000 + 12000 + 5000, '전체 비용은 전액');
  // 결제 상태별 하루치도 하루치를 따른다 — 이월된 밤은 체크인 날 장소의 상태
  assert.deepEqual(w.eval(`JSON.stringify(dayPaySplit(trip().days[2],2,isoDateOf(2)))`), JSON.stringify([['💰 결제 완료', 30000]]));
  w.close();
});

test('통합: 여행 설정의 종료일과 일수는 서로 맞춰지고, 저장하면 그 일수가 된다', { skip: noJsdom }, () => {
  const w = boot();
  withTrip(w, `[{title:'D1',drive:'',note:'',mode:'walk',spots:[]},{title:'D2',drive:'',note:'',mode:'walk',spots:[]}]`);
  w.eval(`document.getElementById('tripEditBtn').onclick()`);
  const get = (id) => w.document.getElementById(id).value;
  assert.equal(get('tripStart'), '2026-08-01');
  assert.equal(get('tripEnd'), '2026-08-02', '이틀이면 종료일은 다음 날');
  // 종료일을 고르면 일수가 따라온다
  w.document.getElementById('tripEnd').value = '2026-08-05';
  w.document.getElementById('tripEnd').onchange();
  assert.equal(get('tripDays'), '5');
  assert.match(w.document.getElementById('tripRange').textContent, /8\/1 → 8\/5 · 5일/);
  // 일수를 적으면 종료일이 따라온다
  w.document.getElementById('tripDays').value = '3';
  w.document.getElementById('tripDays').oninput();
  assert.equal(get('tripEnd'), '2026-08-03');
  // 시작일보다 앞선 종료일은 하루로 가둔다
  w.document.getElementById('tripEnd').value = '2026-07-20';
  w.document.getElementById('tripEnd').onchange();
  assert.equal(get('tripDays'), '1');
  assert.equal(get('tripEnd'), '2026-08-01');
  w.document.getElementById('tripEnd').value = '2026-08-04';
  w.document.getElementById('tripEnd').onchange();
  w.document.getElementById('tripSave').onclick();
  assert.equal(w.eval('trip().days.length'), 4, '저장하면 종료일까지의 일수');
  w.close();
});

test('통합: 날짜가 있어도 결제 상태를 선택하고 저장·재편집·하루 합계에 보존한다', {skip:noJsdom}, () => {
  const w=boot();
  try{
    withTrip(w, `[{mode:'car',spots:[{name:'H',lat:37.5,lng:127,stay:true}]}]`);
    const el=id=>w.document.getElementById(id);
    w.eval('openBookingModal(null)');
    el('bkType').value='FLIGHT'; el('bkTitle').value='항공'; el('bkPrice').value='300000';
    el('bkPayState').value='PAID'; el('bkPaidOn').value='2999-01-01'; w.eval('toggleBkFields()');
    // 상태가 먼저고 날짜는 그 상태의 선택 칸이다(2026-10-04) — 이름이 상태를 따르고 날짜는 상태를 바꾸지 않는다
    assert.equal(el('bkPaidOnWrap').hidden,false);
    assert.equal(el('bkPaidOnLabel').textContent,'결제일 (선택)');
    assert.match(el('bkPayHint').textContent,/이미 낸 돈/);
    el('bkSave').click();
    assert.equal(w.eval('trip().bookings[0].paidOn'),'2999-01-01');
    assert.equal(w.eval('trip().bookings[0].payState'),'PAID');
    w.eval('openBookingList(); openBookingModal(trip().bookings[0].id)');
    assert.equal(el('bkPayState').value,'PAID');
    el('bkPayState').value='RESERVED'; el('bkPaidOn').value='2000-01-01'; el('bkSave').click();
    assert.ok(el('bookingListBody').textContent.includes('결제 예정'));
    assert.ok(!el('bookingListBody').textContent.includes('결제 완료'));
    w.eval(`trip().bookings.push({id:'st',type:'hotel',title:'호텔',price:100000,start:trip().start,end:isoDateOf(1),paidOn:'2000-01-01'}); render();`);
    assert.equal(w.eval(`JSON.stringify(dayPaySplit(trip().days[0],0,trip().start))`),JSON.stringify([['🧾 결제 예정',100000]]));
    w.eval(`trip().bookings[1].payState='PAID'; render();`);
    assert.equal(w.eval(`JSON.stringify(dayPaySplit(trip().days[0],0,trip().start))`),JSON.stringify([['💰 결제 완료',100000]]));
    w.eval('openBookingModal(null)'); el('bkType').value='OTHER'; w.eval('toggleBkFields()');
    assert.equal(el('bkPaidOnWrap').hidden,true,'고르지 않았으면 날짜 칸이 없다');
    el('bkTitle').value='보험'; el('bkPrice').value='20000'; el('bkPayState').value='RESERVED'; el('bkPayState').dispatchEvent(new w.Event('change'));
    assert.equal(el('bkPaidOnLabel').textContent,'결제 예정일 (선택)');
    el('bkPaidOn').value='2000-01-01'; el('bkSave').click();
    assert.equal(w.eval('trip().costItems[0].payState'),'RESERVED');
  }finally{w.close();}
});

test('통합: 렌터카 예약 — 조건 저장·시장 검색·매칭·절약 표시까지 End-to-End', { skip: noJsdom }, async () => {
  const w = boot();
  const day = (d) => new Date(Date.now() + d * 86400000).toISOString().slice(0, 10);
  withTrip(w, `[{mode:'car',startAt:'09:00',spots:[{name:'X',lat:39.5,lng:2.7,city:'Palma'}]}]`);

  // 1) 모달에서 렌터카 조건 저장 (bkCarFields)
  w.eval('openBookingModal(null)');
  const set=(id,v)=>{ w.document.getElementById(id).value=v; };
  set('bkType','RENT'); w.eval('toggleBkFields()');
  assert.equal(w.document.getElementById('bkCarFields').style.display, 'block', '렌터카 필드 노출');
  assert.equal(w.document.getElementById('bkHotelFields').style.display, 'none');
  set('bkTitle','RecordGo Compact'); set('bkPrice','320'); set('bkCur','EUR');
  set('bkStart',day(30)); set('bkEnd',day(34));
  set('bkCarPickup','Palma Airport'); set('bkCarPickupCode','pmi');
  set('bkCarClass','compact'); set('bkCarTrans','automatic'); set('bkCarMileage','UNLIMITED');
  set('bkFreeCancel','1');   // 무료 취소는 셀렉트(모름/가능/불가)다 — 체크박스 시절의 .checked는 아무 일도 하지 않는다
  w.document.getElementById('bkTrack').checked=true;   // 새 항목은 추적이 꺼진 채 시작한다 — 켜야 시세를 본다
  w.document.getElementById('bkSave').click();
  const b=w.eval('JSON.parse(JSON.stringify(trip().bookings[0]))');
  assert.equal(b.refundable, true, '무료 취소 가능으로 저장');
  assert.equal(b.carPickupCode, 'PMI', '공항코드 대문자 저장');
  assert.equal(b.carClass, 'compact');
  assert.equal(b.transmission, 'automatic');

  // 2) 시장 검색(Provider 스텁 — 테스트에서만 mock 허용) → carMatchQuality 디스패치 → 확정 절약
  await new Promise(res=>setTimeout(res,20));   // bkSave가 발사한 자동 조회(no-net 실패) 정리 대기
  w.eval('_pxInflight.clear(); recOf(trip().bookings[0].id).err=null;');
  w.eval(`CarMarketProvider.searchOffers=async()=>({status:'OK',offers:[
    {seller:'Sixt',price:258,total:258,cur:'EUR',pickupCode:'PMI',vehicleClass:'compact',transmission:'automatic',mileage:'UNLIMITED',refundable:true,link:'https://sixt.example.com/x'},
    {seller:'Europcar',price:247,total:247,cur:'EUR',pickupCode:'PMI',vehicleClass:'economy',transmission:'manual',refundable:true}
  ]});`);
  const r=await w.eval(`checkBookingPrice(trip().bookings[0].id,{force:true})`);
  assert.ok(r&&r.ok, '조회 성공');
  const st=w.eval(`JSON.parse(JSON.stringify(hotelStateOf(trip().bookings[0])))`);
  assert.equal(st.state, 'SAVING_AVAILABLE', '동일 조건 Sixt로 확정 절약');
  assert.equal(st.confirmed.saving, 62, '€62 — Europcar €73은 조건이 달라 확정에 포함 안 됨');
  assert.equal(st.potential.delta, 73, 'Europcar는 잠재(조건 확인 필요)로만');

  // 3) 상태 박스: 확정+잠재 구분 표시
  w.eval(`openBookingModal(trip().bookings[0].id)`);
  const boxText=w.document.getElementById('bkStatus').textContent;
  assert.match(boxText, /절약/, '절약 표시');
  assert.match(boxText, /Sixt/);
  assert.match(boxText, /조건 확인 필요/, 'Europcar는 조건 확인 필요로 구분');
  w.close();
});

test('통합: 렌터카 자동 소스 미연결(AUTH_REQUIRED) → 수동 관측 fallback이 동작한다', { skip: noJsdom }, async () => {
  const w = boot();
  const day = (d) => new Date(Date.now() + d * 86400000).toISOString().slice(0, 10);
  withTrip(w, `[{mode:'car',startAt:'09:00',spots:[]}]`);
  w.eval(`trip().bookings=[{id:'car1',type:'car',title:'RecordGo Compact',price:320,cur:'EUR',
    start:'${day(30)}',end:'${day(34)}',carPickupCode:'PMI',carClass:'compact',transmission:'automatic',
    url:'https://www.recordrentacar.com/en/',track:true,refundable:true}];`);

  // 자동 조회가 AUTH_REQUIRED로 실패 (프록시에 연결된 Provider 없음)
  w.eval(`CarMarketProvider.searchOffers=async()=>{ throw Object.assign(new Error('x'),{code:'AUTH_REQUIRED'}); };`);
  await w.eval(`checkBookingPrice('car1',{force:true})`);
  w.eval(`openBookingModal('car1')`);
  const t1=w.document.getElementById('bkStatus').textContent;
  assert.match(t1, /자동 조회 미연결/, '실패가 아니라 미연결로 안내');
  assert.ok(w.document.getElementById('bkManualPrice'), '수동 가격 입력 제공');
  assert.match(w.document.getElementById('bkStatus').innerHTML, /recordrentacar\.com/, '예약 사이트 열기 링크');

  // 수동 가격 기록 → 판단은 자동 (€320→€250 하락 → 확정 절약)
  w.document.getElementById('bkManualPrice').value='250';
  w.document.getElementById('bkManualSave').click();
  const st=w.eval(`JSON.parse(JSON.stringify(hotelStateOf(bookingOf('car1'))))`);
  assert.equal(st.state, 'SAVING_AVAILABLE', '입력만 수동, 판단은 자동');
  assert.equal(st.confirmed.saving, 70);
  const rec=w.eval(`JSON.parse(JSON.stringify(recOf('car1')))`);
  assert.equal(rec.obs.length, 1, 'PriceObservation 기록');
  assert.equal(rec.obs[0].manual, 1, '수동 관측 표식');
  w.close();
});

test('통합: 지도 탭 한 번으로 그 좌표에 장소 추가 모달이 열린다 (폰에 우클릭이 없다)', { skip: noJsdom }, async () => {
  const w = boot();
  withTrip(w, `[{mode:'car',startAt:'09:00',spots:[]},{mode:'car',startAt:'09:00',spots:[]}]`, 2);
  w.eval('reverseSpot=async()=>({name:"탭한 곳",city:"서울"});');

  w.eval('onMapTap(37.5665,126.9780)');
  assert.ok(!w.document.getElementById('spotModalBg').classList.contains('show'), '더블탭 구분을 위해 즉시 열지 않는다');
  await new Promise(r=>setTimeout(r,320));
  assert.ok(w.document.getElementById('spotModalBg').classList.contains('show'), '탭 후 장소 추가 모달');
  assert.equal(w.document.getElementById('spotLat').value, '37.5665');
  assert.equal(w.document.getElementById('spotLng').value, '126.978');
  assert.equal(w.eval('editing.di'), 1, '현재 보고 있는 일자에 추가된다');
  w.close();
});

test('통합: 더블탭 확대·패닝은 장소 추가로 오인하지 않는다', { skip: noJsdom }, async () => {
  const w = boot();
  withTrip(w, `[{mode:'car',startAt:'09:00',spots:[]}]`);
  w.eval('reverseSpot=async()=>({});');

  w.eval('onMapTap(37.5,127.0); cancelMapTap();');     // dblclick/drag 핸들러가 하는 일
  await new Promise(r=>setTimeout(r,320));
  assert.ok(!w.document.getElementById('spotModalBg').classList.contains('show'), '취소되면 모달이 뜨지 않아야');
  w.close();
});

test('통합: 좌표 지정 중(pickMode)에는 탭이 추가가 아니라 좌표 지정으로 간다', { skip: noJsdom }, async () => {
  const w = boot();
  withTrip(w, `[{mode:'car',startAt:'09:00',spots:[]}]`);
  w.eval('reverseSpot=async()=>({});');
  w.eval('openSpotModal(0,-1); document.getElementById("pickOnMap").onclick();');
  assert.equal(w.eval('pickMode'), true);

  w.eval('onMapTap(37.4,127.4)');
  assert.equal(w.eval('pickMode'), false, '탭 즉시 좌표가 지정된다(지연 없음)');
  assert.equal(w.document.getElementById('spotLat').value, '37.4');
  // 날 좌표가 아니라 사람의 말로 — '(37.4000, 127.4000)'으로는 맞는 곳인지 알 수 없다(2026-10-03 P2-24)
  assert.match(w.document.getElementById('coordHint').textContent, /^위치 확인됨/);
  assert.doesNotMatch(w.document.getElementById('coordHint').textContent, /37\.4/);
  w.close();
});

test('통합: 읽기전용(viewMode)에서는 지도 탭으로 추가되지 않는다', { skip: noJsdom }, async () => {
  const w = boot();
  withTrip(w, `[{mode:'car',startAt:'09:00',spots:[]}]`);
  w.eval('viewMode=true; onMapTap(37.5,127.0);');
  await new Promise(r=>setTimeout(r,320));
  assert.ok(!w.document.getElementById('spotModalBg').classList.contains('show'));
  w.close();
});

test('통합: 메뉴가 열려 있을 때의 지도 탭은 닫기일 뿐, 장소를 추가하지 않는다', { skip: noJsdom }, async () => {
  const w = boot();
  withTrip(w, `[{mode:'car',startAt:'09:00',spots:[]}]`);
  w.eval('reverseSpot=async()=>({});');
  w.document.getElementById('hdrMenu').classList.add('open');
  w.eval('onMapTap(37.5,127.0)');
  await new Promise(r=>setTimeout(r,320));
  assert.ok(!w.document.getElementById('spotModalBg').classList.contains('show'), '메뉴 닫기용 탭은 추가로 이어지지 않아야');
  w.close();
});

// 구글 Places 스텁 — 탭한 POI(placeId)와 '주변 검색'을 구분해 무엇이 호출됐는지 기록한다
function stubGooglePlaces(w, { nearbyName='주변에서 제일 유명한 곳', exactName='탭한 식당' } = {}){
  w.eval(`
    window.__calls={fetched:null, nearby:null};
    class FakePlace {
      constructor(o){ this.id=o&&o.id; this.lang=o&&o.requestedLanguage;
        this.displayName={text:'${exactName}'}; this.formattedAddress='x'; this.addressComponents=[]; }
      fetchFields(req){ window.__calls.fetched={id:this.id, lang:this.lang, fields:req&&req.fields}; return Promise.resolve({place:this}); }
      static searchNearby(req){
        window.__calls.nearby=JSON.parse(JSON.stringify({radius:req.locationRestriction.radius, rank:req.rankPreference||null}));
        return Promise.resolve({places:[{displayName:{text:'${nearbyName}'}, formattedAddress:'y', addressComponents:[]}]});
      }
    }
    window.google={maps:{importLibrary:async()=>({Place:FakePlace, SearchNearbyRankPreference:{DISTANCE:'DISTANCE', POPULARITY:'POPULARITY'}})}};
  `);
}

test('통합: POI를 탭하면 주변 추측이 아니라 그 장소를 그대로 쓴다', { skip: noJsdom }, async () => {
  const w = boot();
  withTrip(w, `[{mode:'car',startAt:'09:00',spots:[]}]`);
  stubGooglePlaces(w);

  const got = await w.eval(`reverseSpot(39.5696,2.6502,'PLACE_ID_123')`);   // 해외(팔마) 좌표
  assert.equal(got.name, '탭한 식당', '탭한 POI의 이름');
  const calls = w.eval('JSON.stringify(window.__calls)');
  const c = JSON.parse(calls);
  assert.equal(c.fetched.id, 'PLACE_ID_123', '그 장소를 id로 직접 조회');
  assert.equal(c.nearby, null, 'placeId가 있으면 주변 검색을 하지 않는다 — 추측 금지');
  w.close();
});

test('통합: 빈 자리를 탭하면 가장 가까운 곳만 본다 (예전엔 반경 100m의 최고 인기 장소였다)', { skip: noJsdom }, async () => {
  const w = boot();
  withTrip(w, `[{mode:'car',startAt:'09:00',spots:[]}]`);
  stubGooglePlaces(w);

  const got = await w.eval(`reverseSpot(39.5696,2.6502)`);
  assert.equal(got.name, '주변에서 제일 유명한 곳', 'POI 미특정이면 주변 검색으로 폴백');
  const c = JSON.parse(w.eval('JSON.stringify(window.__calls)'));
  assert.equal(c.rank ?? c.nearby.rank, 'DISTANCE', "'가장 인기'가 아니라 '가장 가까운'");
  assert.ok(c.nearby.radius <= 50, '반경 100m는 너무 넓어 엉뚱한 가게가 잡혔다 — got ' + c.nearby.radius);
  w.close();
});

test('통합: 탭한 POI의 placeId가 모달까지 전달된다', { skip: noJsdom }, async () => {
  const w = boot();
  withTrip(w, `[{mode:'car',startAt:'09:00',spots:[]}]`);
  w.eval('window.__rev=null; reverseSpot=(lat,lng,pid)=>{ window.__rev={lat,lng,pid}; return Promise.resolve({}); };');

  w.eval("onMapTap(39.5696,2.6502,'PLACE_ID_123')");
  await new Promise(r=>setTimeout(r,320));
  assert.equal(w.document.getElementById('placeDetails').open,true,'정보 패널을 먼저 연다');
  assert.equal(w.eval('trip().days[0].spots.length'),0,'조회는 저장하지 않는다');
  Array.from(w.document.querySelectorAll('#placeDetailsActions button')).find(b=>b.textContent==='시간·메모 정하고 담기').click();   // 폼으로 가는 길(주 버튼은 바로 담기)
  assert.equal(w.document.getElementById('spotPlaceId').value, 'PLACE_ID_123', '검색 결과와 동일하게 placeId 보존');
  assert.equal(JSON.parse(w.eval('JSON.stringify(window.__rev)')).pid, 'PLACE_ID_123', '자동채움까지 관통');
  w.close();
});

test('통합: 매장 정보가 없는 저장 장소를 탭하면 내가 적은 메모·시각·비용이 먼저 보인다', { skip: noJsdom }, async () => {
  const w = boot();
  withTrip(w, `[{mode:'car',startAt:'09:00',spots:[{name:'<b>할머니 국숫집</b>',city:'도쿄',desc:'줄 서기 전 도착\\n현금만',bookAt:'12:30',cost:1200,cur:'JPY'}]}]`);
  w.eval('openSavedPlace(0,0)');
  await new Promise(r=>setTimeout(r,0));
  const box = w.document.getElementById('placeDetailsContent');
  const own = box.querySelector('.placeOwn');
  assert.ok(own, '내 일정 칸이 있다');
  assert.equal(box.firstElementChild, own, '매장 정보보다 먼저');
  assert.match(own.textContent, /Day 1/);
  assert.match(own.textContent, /예약·입장 12:30/);
  assert.match(own.textContent, /줄 서기 전 도착/);
  assert.ok(!box.querySelector('b'), '사용자 입력은 마크업으로 해석하지 않는다');
  assert.ok(!/전화번호 정보 없음|주소 정보 없음/.test(box.textContent), '빈 정보 목록을 늘어놓지 않는다');
  assert.equal(w.document.querySelector('#placeDetailsActions .primary').textContent, '일정 편집');
  w.close();
});

test('통합: 국내는 건물명보다 가까운 상호를 우선한다', { skip: noJsdom }, async () => {
  const w = boot();
  withTrip(w, `[{mode:'car',startAt:'09:00',spots:[]}]`);
  w.eval(`
    window.loadKakao=async()=>true;
    window.kakao={maps:{
      LatLng:function(a,b){this.a=a;this.b=b;},
      services:{
        Status:{OK:'OK'}, SortBy:{DISTANCE:'DISTANCE'},
        Geocoder:function(){ this.coord2Address=(lng,lat,cb)=>cb([{address:{region_1depth_name:'서울특별시',region_2depth_name:'중구'},
          road_address:{building_name:'○○빌딩'}}],'OK'); },
        Places:function(){ this.categorySearch=(code,cb,opt)=>{
          if(code==='FD6') cb([{place_name:'탭한 국밥집',distance:'12'}],'OK'); else cb([],'ZERO_RESULT'); }; }
      }}};
  `);
  const got = await w.eval(`reverseSpot(37.5665,126.9780)`);
  assert.equal(got.name, '탭한 국밥집', '건물명(○○빌딩)이 아니라 탭한 가게');
  assert.equal(got.city, '서울', '광역시 접미사 제거');
  w.close();
});

test('통합: 국내에서 가까운 상호가 없으면 건물명으로 폴백한다', { skip: noJsdom }, async () => {
  const w = boot();
  withTrip(w, `[{mode:'car',startAt:'09:00',spots:[]}]`);
  w.eval(`
    window.loadKakao=async()=>true;
    window.kakao={maps:{
      LatLng:function(){},
      services:{
        Status:{OK:'OK'}, SortBy:{DISTANCE:'DISTANCE'},
        Geocoder:function(){ this.coord2Address=(lng,lat,cb)=>cb([{address:{region_1depth_name:'경기도',region_2depth_name:'성남시'},
          road_address:{building_name:'○○빌딩'}}],'OK'); },
        Places:function(){ this.categorySearch=(code,cb)=>cb([],'ZERO_RESULT'); }
      }}};
  `);
  const got = await w.eval(`reverseSpot(37.4,127.1)`);
  assert.equal(got.name, '○○빌딩');
  assert.equal(got.city, '성남');
  w.close();
});

// 카카오 SDK 스텁 — categorySearch가 카테고리별 장소를 돌려주는 것처럼 흉내낸다
function stubKakaoPOI(w, { level=3, places=null } = {}){
  const data = places || [
    { id:'1', place_name:'탭한 국밥집', x:'126.9780', y:'37.5665', address_name:'서울 중구 을지로 12', road_address_name:'서울 중구 을지로 12' },
    { id:'2', place_name:'옆집 카페',   x:'126.9782', y:'37.5666', address_name:'서울 중구 을지로 14' }
  ];
  w.eval(`
    window.__ov=[];
    window.kakao={maps:{
      LatLng:function(a,b){this.a=a;this.b=b;this.getLat=()=>a;this.getLng=()=>b;},
      CustomOverlay:function(o){ this.o=o; window.__ov.push(o); this.setMap=function(m){ this.mapped=!!m; }; },
      event:{addListener:()=>{},removeListener:()=>{}},
      services:{ Status:{OK:'OK'}, SortBy:{DISTANCE:'DISTANCE'},
        Places:function(){ this.categorySearch=(code,cb)=>{ cb(code==='FD6'? ${JSON.stringify(data)} : [], 'OK'); }; } }
    }};
    const _P=(a,b)=>({getLat:()=>a,getLng:()=>b});
    kmap={ getLevel:()=>${level}, relayout(){},
      getCenter:()=>new kakao.maps.LatLng(37.5665,126.9780),
      getBounds:()=>({ getSouthWest:()=>_P(37.560,126.970), getNorthEast:()=>_P(37.572,126.990) }) };
    engine='kakao';
  `);
}

test('통합: 국내 지도에 POI 마커를 깔고, 그걸 누르면 그 장소가 정확히 들어간다', { skip: noJsdom }, async () => {
  const w = boot();
  withTrip(w, `[{mode:'car',startAt:'09:00',spots:[]}]`);
  stubKakaoPOI(w);
  // 역지오코딩이 불리면 실패로 간주 — POI를 눌렀으면 추측할 이유가 없다
  w.eval('window.__reverseCalled=0; reverseSpot=()=>{ window.__reverseCalled++; return Promise.resolve({name:"엉뚱한 곳",city:"엉뚱"}); };');

  w.eval('refreshKakaoPOI()');
  await new Promise(r=>setTimeout(r,20));
  const chips = w.eval('poiOverlays.length');
  assert.equal(chips, 2, '조회된 장소만큼 마커');

  // 첫 칩(국밥집)을 누른다
  const el = w.eval('window.__ov[0].content');
  el.dispatchEvent(new w.Event('click',{bubbles:true,cancelable:true}));
  await new Promise(r=>setTimeout(r,20));
  assert.equal(w.document.getElementById('placeDetails').open,true,'조회 패널을 먼저 연다');
  // 폼으로 가는 길에서 무엇이 채워지는지 본다(주 버튼 'Day N에 담기'는 같은 채움 뒤에 바로 저장한다)
  Array.from(w.document.querySelectorAll('#placeDetailsActions button')).find(b=>b.textContent==='시간·메모 정하고 담기').click();
  await new Promise(r=>setTimeout(r,20));
  assert.equal(w.document.getElementById('spotName').value, '탭한 국밥집', '누른 그 장소');
  assert.equal(w.document.getElementById('spotCity').value, '서울');
  assert.equal(w.eval('window.__reverseCalled'), 0, 'POI를 눌렀으면 좌표 역추적을 하지 않는다');
  w.close();
});

test('통합: POI 칩 이름은 textContent로 넣어 스크립트가 실행되지 않는다', { skip: noJsdom }, async () => {
  const w = boot();
  withTrip(w, `[{mode:'car',startAt:'09:00',spots:[]}]`);
  stubKakaoPOI(w, { places:[{ id:'x', place_name:'<img src=x onerror=alert(1)>가게', x:'126.9', y:'37.5', address_name:'서울 중구' }] });
  w.eval('refreshKakaoPOI()');
  await new Promise(r=>setTimeout(r,20));
  const el = w.eval('window.__ov[0].content');
  assert.equal(el.querySelector('img'), null, '마크업으로 해석되면 안 된다');
  assert.equal(el.textContent, '<img src=x onerror=alert(1)>가게', '문자 그대로 표시');
  w.close();
});

test('통합: 넓게 보면 POI를 숨기지만 읽기전용에서는 정보 조회를 허용한다', { skip: noJsdom }, async () => {
  const w = boot();
  withTrip(w, `[{mode:'car',startAt:'09:00',spots:[]}]`);
  stubKakaoPOI(w, { level:9 });                       // 넓은 범위
  w.eval('refreshKakaoPOI()');
  await new Promise(r=>setTimeout(r,20));
  assert.equal(w.eval('poiOverlays.length'), 0, '축소 상태에선 표시 안 함');

  stubKakaoPOI(w, { level:3 });
  w.eval('viewMode=true; refreshKakaoPOI()');
  await new Promise(r=>setTimeout(r,20));
  assert.equal(w.eval('poiOverlays.length'), 2, '읽기전용에서도 조회 가능');
  w.eval('window.__ov[0].content.click()');
  assert.equal(w.document.querySelectorAll('#placeDetailsActions button').length,0,'편집은 제공하지 않는다');
  w.eval('closePlaceDetails()');
  w.close();
});

test('통합: 해외(구글) 엔진에서는 국내 POI 레이어가 뜨지 않는다', { skip: noJsdom }, async () => {
  const w = boot();
  withTrip(w, `[{mode:'car',startAt:'09:00',spots:[]}]`);
  stubKakaoPOI(w, { level:3 });
  w.eval("engine='google'; refreshKakaoPOI()");
  await new Promise(r=>setTimeout(r,20));
  assert.equal(w.eval('poiOverlays.length'), 0);
  w.close();
});

test('통합: 지도가 크기를 못 잡아 bounds가 한 점이면 중심 반경으로 훑는다', { skip: noJsdom }, async () => {
  const w = boot();
  withTrip(w, `[{mode:'car',startAt:'09:00',spots:[]}]`);
  // 접힌 bounds(sw===ne)를 주는 카카오 스텁 — 실제 브라우저에서 이 상태면 조회가 0건이었다
  w.eval(`
    window.__opt=null;
    const P=(a,b)=>({getLat:()=>a,getLng:()=>b});
    window.kakao={maps:{
      LatLng:function(a,b){this.getLat=()=>a;this.getLng=()=>b;},
      CustomOverlay:function(o){ this.o=o; this.setMap=function(){}; },
      event:{addListener:()=>{},removeListener:()=>{}},
      services:{ Status:{OK:'OK'}, SortBy:{DISTANCE:'DISTANCE'},
        Places:function(){ this.categorySearch=(code,cb,opt)=>{ window.__opt=opt;
          cb(code==='FD6'? [{id:'1',place_name:'독일분식',x:'126.9821',y:'37.5662',address_name:'서울 중구 을지로1가'}] : [], 'OK'); }; } }
    }};
    kmap={ getLevel:()=>3, getCenter:()=>new kakao.maps.LatLng(37.5662,126.9821),
           getBounds:()=>({ getSouthWest:()=>P(37.5662,126.9821), getNorthEast:()=>P(37.5662,126.9821) }) };
    engine='kakao';
  `);
  w.eval('refreshKakaoPOI()');
  await new Promise(r=>setTimeout(r,20));
  const opt = JSON.parse(w.eval('JSON.stringify({hasBounds: !!(window.__opt&&window.__opt.bounds), radius: window.__opt&&window.__opt.radius})'));
  assert.equal(opt.hasBounds, false, '접힌 bounds는 쓰지 않는다');
  assert.ok(opt.radius > 0, '중심 반경으로 폴백 — got ' + opt.radius);
  assert.equal(w.eval('poiOverlays.length'), 1, '폴백으로도 장소가 깔린다');
  w.close();
});

test('통합: 국내 장소는 카카오 장소 id를 물고 저장돼 지도 링크가 바로 길찾기가 된다', { skip: noJsdom }, async () => {
  const w = boot();
  withTrip(w, `[{mode:'car',startAt:'09:00',spots:[]}]`);
  // ── POI 칩: 우리가 깐 것이라 무엇을 눌렀는지 안다
  w.eval(`
    window.kakao={maps:{
      LatLng:function(a,b){this.getLat=()=>a;this.getLng=()=>b;},
      LatLngBounds:function(){this.points=[];this.extend=p=>this.points.push(p);},
      CustomOverlay:function(o){ (window.__chips=window.__chips||[]).push(o.content); this.setMap=function(){}; },
      event:{addListener:()=>{},removeListener:()=>{}},
      services:{ Status:{OK:'OK'}, SortBy:{DISTANCE:'DISTANCE'},
        Places:function(){
          this.categorySearch=(code,cb)=>cb(code==='AT4'
            ? [{id:'13525626',place_name:'성산일출봉',x:'126.9425',y:'33.458',address_name:'제주 서귀포시 성산읍'}] : [], 'OK');
        } }
    }};
    kmap={ relayout:()=>{}, setLevel:()=>{}, setBounds:b=>{window.__fittedPoints=b.points;}, getLevel:()=>3, getCenter:()=>new kakao.maps.LatLng(33.458,126.9425),
           getBounds:()=>({ getSouthWest:()=>({getLat:()=>33.4,getLng:()=>126.9}),
                            getNorthEast:()=>({getLat:()=>33.5,getLng:()=>127.0}) }) };
    engine='kakao';
    refreshKakaoPOI();
  `);
  await new Promise(r=>setTimeout(r,20));
  w.eval(`window.__chips[0].click()`);
  assert.equal(w.document.getElementById('placeDetails').open,true);
  Array.from(w.document.querySelectorAll('#placeDetailsActions button')).find(b=>b.textContent==='시간·메모 정하고 담기').click();   // 폼으로 가는 길(주 버튼은 바로 담기)
  assert.equal(w.document.getElementById('spotKakaoId').value, '13525626', 'POI 칩이 카카오 장소 id를 모달로 넘긴다');
  w.eval(`document.getElementById('spotName').value='성산일출봉'; document.getElementById('spotCity').value='서귀포'; document.getElementById('spotSave').onclick();`);
  const saved = JSON.parse(w.eval(`JSON.stringify(trip().days[0].spots[0])`));
  assert.equal(saved.kakaoId, '13525626', '저장된 장소가 신원을 들고 있다');
  assert.equal(w.eval('window.__fittedPoints[0].getLat()'),33.458,'첫 장소를 저장하면 확인된 위치로 지도를 맞춘다');
  assert.equal(w.eval(`extMapLink(trip().days[0].spots[0]).href`),
    'https://map.kakao.com/link/to/13525626', '검색을 거치지 않고 그 장소로 바로 길찾기');

  // ── 검색 결과를 골라도 같은 신원이 실린다
  w.eval(`openSpotModal(0,-1)`);
  w.eval(`document.getElementById('searchRes').innerHTML='';
    (function(){ const it={name:'광장시장',city:'서울',lat:37.5701,lng:126.9996,kakaoId:'11576725'};
      document.getElementById('spotLat').value=it.lat; document.getElementById('spotLng').value=it.lng;
      document.getElementById('spotPlaceId').value=it.placeId||'';
      document.getElementById('spotKakaoId').value=it.kakaoId||''; })();`);
  assert.equal(w.document.getElementById('spotKakaoId').value, '11576725');

  // ── 지도를 다시 찍으면 예전 신원은 그 장소가 아니다
  w.eval(`pickMode=true; onMapPick(37.5, 127.0, '')`);
  assert.equal(w.document.getElementById('spotKakaoId').value, '', '좌표를 새로 지정하면 신원을 비운다');
  w.close();
});

test('통합: 충돌 응답은 로컬 base revision을 서버 값으로 덮어쓰지 않는다', { skip: noJsdom }, async () => {
  const w=boot();
  w.eval(`user={id:'u1'}; syncMeta.c1={revision:3,status:'clean',op:'',hash:''};
    sb={}; TC_API.sync.save=async()=>({applied:false,conflict:true,revision:9,data:{id:'c1',name:'cloud',days:[{spots:[]}]},deleted_at:null});`);
  await w.eval(`syncTripCloud({id:'c1',name:'local',days:[{spots:[]}]})`);
  assert.equal(w.eval(`syncMeta.c1.status`),'conflict');
  assert.equal(w.eval(`syncMeta.c1.revision`),3,'base revision 유지 — 다음 병합이 조용한 덮어쓰기로 바뀌지 않게');
  assert.equal(w.eval(`currentSyncConflict && currentSyncConflict.revision`),9,'충돌 카드에는 서버 revision을 넘긴다');
  w.close();
});

test('통합: 지금 보고 있지 않은 여행의 편집도 클라우드로 올라간다', { skip: noJsdom }, async () => {
  const w=boot();
  const sent=await w.eval(`(async()=>{
    window.__sent=[];
    store.trips=[{id:'A',name:'A',days:[{spots:[]}]},{id:'B',name:'B',days:[{spots:[]}]}];
    store.activeId='B';
    syncMeta={
      A:{revision:1,status:'clean',op:'',hash:'stale'},
      B:{revision:1,status:'clean',op:'',hash:TC_SYNC.hashTrip(store.trips[1])}
    };
    user={id:'u1'};
    // 성공 경로는 버전 스냅샷까지 타므로 from() 체인도 최소한으로 흉내낸다
    const q={insert:async()=>({error:null}),select(){return this},eq(){return this},order(){return this},range:async()=>({data:[],error:null}),delete(){return this},in:async()=>({error:null})};
    sb={from:()=>q};
    TC_API.sync.save=async(tripId)=>{ window.__sent.push(tripId); return {applied:true,conflict:false,revision:2,data:null,deleted_at:null}; };
    syncStaleTrips();
    await new Promise(r=>setTimeout(r,0));
    return window.__sent.join(',');
  })()`);
  assert.equal(sent,'A','활성 여행(B)이 아니어도 지문이 밀린 A가 올라간다');
  assert.equal(w.eval(`syncMeta.A.hash`),w.eval(`TC_SYNC.hashTrip(store.trips[0])`),'성공 후 지문을 기록해 중복 업로드를 막는다');
  w.close();
});

// 다른 탭이 localStorage에 쓴 상황을 흉내낸다 (storage 이벤트는 쓴 탭 자신에겐 오지 않는다)
function fireStorage(w, key, newValue){
  const e=new w.window.StorageEvent('storage',{key,newValue});
  w.window.dispatchEvent(e);
}

test('통합: 다른 탭의 저장을 감지해 낡은 메모리 store를 갈아끼운다', { skip: noJsdom }, () => {
  const w=boot();
  w.eval(`store.trips=[{id:'T1',name:'옛것',start:'',days:[{title:'',drive:'',note:'',spots:[]}]}]; store.activeId='T1'; histLast=JSON.stringify(store); render();`);
  const fresh=JSON.stringify({trips:[{id:'T1',name:'다른 탭이 고침',start:'',days:[{title:'',drive:'',note:'',spots:[]},{title:'2일차',drive:'',note:'',spots:[]}]}],activeId:'T1'});
  fireStorage(w,'tripcanvas_v1',fresh);
  assert.equal(w.eval(`store.trips[0].name`),'다른 탭이 고침');
  assert.equal(w.eval(`store.trips[0].days.length`),2);
  w.close();
});

test('통합: 다른 탭에서 기간을 줄여도 남아 있는 일자 칩은 하루 밀리지 않는다', { skip: noJsdom }, () => {
  for(const [selected,expected] of [[0,0],[1,1],[2,2],[3,2]]){
    const w=boot();
    w.eval(`store.trips=[{id:'T1',name:'T',start:'',days:[{spots:[]},{spots:[]},{spots:[]}]}];store.activeId='T1';histLast=JSON.stringify(store);activeDay=${selected};render();`);
    const fresh=JSON.stringify({trips:[{id:'T1',name:'T',start:'',days:[{spots:[]},{spots:[]}]}],activeId:'T1'});
    fireStorage(w,'tripcanvas_v1',fresh);
    assert.equal(w.eval('activeDay'),expected,`선택 ${selected} → ${expected}`);
    w.close();
  }
});

test('통합: 다른 탭의 변경을 받아들여도 되쓰기·클라우드 에코가 없다', { skip: noJsdom }, () => {
  const w=boot();
  w.eval(`store.trips=[{id:'T1',name:'옛것',start:'',days:[{title:'',drive:'',note:'',spots:[]}]}]; store.activeId='T1'; histLast=JSON.stringify(store); render();
    window.__wrote=0; window.__synced=0;
    const realSet=localStorage.setItem.bind(localStorage);
    localStorage.setItem=(k,v)=>{ if(k==='tripcanvas_v1') window.__wrote++; return realSet(k,v); };
    user={id:'u1'}; TC_API.sync.save=async()=>{ window.__synced++; return {applied:true,conflict:false,revision:2,data:null,deleted_at:null}; };`);
  const fresh=JSON.stringify({trips:[{id:'T1',name:'다른 탭',start:'',days:[{title:'',drive:'',note:'',spots:[]}]}],activeId:'T1'});
  fireStorage(w,'tripcanvas_v1',fresh);
  assert.equal(w.eval(`store.trips[0].name`),'다른 탭');
  assert.equal(w.eval(`window.__wrote`),0,'받아들인 상태를 다시 쓰지 않는다 (탭 간 핑퐁 방지)');
  assert.equal(w.eval(`window.__synced`),0,'클라우드로도 되쏘지 않는다');
  assert.equal(w.eval(`JSON.stringify(store)===histLast`),true,'histLast를 정규화된 형태로 맞춰 save가 no-op이 된다');
  w.close();
});

test('통합: 입력 중이면 화면을 뺏지 않고 사용자가 불러오기를 고르게 한다', { skip: noJsdom }, () => {
  const w=boot();
  w.eval(`store.trips=[{id:'T1',name:'옛것',start:'',days:[{title:'',drive:'',note:'',spots:[]}]}]; store.activeId='T1'; histLast=JSON.stringify(store); render();
    document.getElementById('spotModalBg').classList.add('show');`);
  const fresh=JSON.stringify({trips:[{id:'T1',name:'다른 탭',start:'',days:[{title:'',drive:'',note:'',spots:[]}]}],activeId:'T1'});
  fireStorage(w,'tripcanvas_v1',fresh);
  assert.equal(w.eval(`store.trips[0].name`),'옛것','편집 중엔 자동으로 바꾸지 않는다');
  assert.match(w.document.getElementById('toast').textContent,/다른 탭/);
  w.eval(`document.querySelector('#toast .toastAct').click()`);
  assert.equal(w.eval(`store.trips[0].name`),'다른 탭','불러오기를 누르면 그때 반영된다');
  w.close();
});

test('통합: 손상된 외부 저장본은 무시하고 현재 store를 지킨다', { skip: noJsdom }, () => {
  const w=boot();
  w.eval(`store.trips=[{id:'T1',name:'멀쩡',start:'',days:[{title:'',drive:'',note:'',spots:[]}]}]; store.activeId='T1'; histLast=JSON.stringify(store); render();`);
  fireStorage(w,'tripcanvas_v1','{"trips":"not-an-array"}');
  assert.equal(w.eval(`store.trips[0].name`),'멀쩡');
  w.close();
});

test('통합: 다른 탭이 갱신한 syncMeta를 메모리로 다시 읽어 헛충돌을 막는다', { skip: noJsdom }, () => {
  const w=boot();
  w.eval(`syncMeta={T1:{revision:3,status:'clean',op:'',hash:'old'}};
    localStorage.setItem('tripcanvas_sync_v2', JSON.stringify({T1:{revision:9,status:'clean',op:'',hash:'new'}}));`);
  fireStorage(w,'tripcanvas_sync_v2',w.eval(`localStorage.getItem('tripcanvas_sync_v2')`));
  assert.equal(w.eval(`syncMeta.T1.revision`),9);
  assert.equal(w.eval(`syncMeta.T1.hash`),'new');
  w.close();
});

test('통합: 사이드바·핀에 카테고리 아이콘이 붙고, 번호(동선 순서)는 그대로다', { skip: noJsdom }, () => {
  const w=boot();
  withTrip(w, `[{title:'D1',drive:'',note:'',spots:[
    {name:'Mediodía Hotel',city:'Madrid',desc:'',lat:40.40,lng:-3.69,stay:true},
    {name:'DABOV Specialty Coffee Spain',city:'Madrid',desc:'',lat:40.41,lng:-3.69},
    {name:'Cháchara',city:'Madrid',desc:'',lat:40.40,lng:-3.69,cat:'food'},
    {name:'무명 장소',city:'Madrid',desc:'',lat:40.42,lng:-3.70}
  ]}]`);
  w.eval('render()');
  const spots=[...w.document.querySelectorAll('.spot[data-si]')];
  const icon=i=>{ const el=spots[i].querySelector('.spotCat'); return el?el.textContent:null; };
  assert.equal(icon(0),'🏠','🏠 숙소 체크만으로 아이콘');
  assert.equal(icon(1),'☕','이름으로 추론(저장값 없음)');
  assert.equal(icon(2),'🍽','명시한 카테고리가 이름 추론을 이긴다');
  assert.equal(icon(3),null,'모르면 아이콘을 붙이지 않는다');
  assert.equal(spots[0].querySelector('.spotOrder').textContent,'1.','번호는 그대로');
  assert.equal(spots[0].querySelector('.spotIdentity').title,'Mediodía Hotel','전체 이름 title은 유지');
  assert.match(spots[1].querySelector('.spotIdentity').getAttribute('aria-label'),/카페/,'카테고리를 접근성 이름에 넣는다');

  // 지도 핀: 숙소도 번호를 유지하고 카테고리는 배지로
  const pin=w.eval(`(()=>{const p=mkPin('#e63946',3,false,spotCat('cafe'));return p.textContent+'|'+(p.querySelector('.pinCat')||{}).textContent;})()`);
  assert.equal(pin,'3☕|☕');
  assert.equal(w.eval(`mkPin('#e63946',2,false,null).querySelector('.pinCat')`),null,'미지정이면 배지 없음');
  w.close();
});

test('통합: 카테고리 선택지는 SPOT_CATS 하나만 보고 만든다', { skip: noJsdom }, () => {
  const w=boot();
  const sel=w.document.getElementById('spotCat');
  assert.equal(sel.options.length, w.eval('SPOT_CATS.length')+1, '미지정 + 카테고리 수');
  assert.equal(sel.options[0].value,'');
  assert.equal(sel.options[1].value,'stay');
  w.close();
});

test('통합: 하루의 끝을 숙소 복귀로 닫고, 이미 닫힌 날엔 덧붙이지 않는다', { skip: noJsdom }, () => {
  const w=boot();
  withTrip(w, `[
    {title:'D1',drive:'',note:'',spots:[
      {name:'공항',city:'M',desc:'',lat:40.49,lng:-3.56},
      {name:'호텔',city:'M',desc:'',lat:40.40,lng:-3.69,stay:true,nights:2},
      {name:'야경',city:'M',desc:'',lat:40.41,lng:-3.70}
    ]},
    {title:'D2',drive:'',note:'',spots:[{name:'박물관',city:'M',desc:'',lat:40.42,lng:-3.71}]},
    {title:'D3',drive:'',note:'',spots:[
      {name:'시내',city:'M',desc:'',lat:40.43,lng:-3.72},
      {name:'다른 호텔',city:'M',desc:'',lat:40.44,lng:-3.73,stay:true,nights:2}
    ]},
    {title:'D4',drive:'',note:'',spots:[
      {name:'공항',city:'M',desc:'',lat:40.49,lng:-3.56}
    ]}
  ]`);
  w.eval('activeDay=0; render()');
  const cards=[...w.document.querySelectorAll('.dayCard')];
  const back=i=>{ const el=cards[i].querySelector('.spot.back .spotName'); return el?el.textContent:null; };
  assert.equal(back(0),'호텔','숙소가 중간에 있으면 그 숙소로 복귀');
  assert.equal(back(1),'호텔','연박이면 그날 숙소가 없어도 전날 숙소로 복귀');
  assert.equal(back(2),null,'이미 숙소로 끝나는 날엔 안 붙인다');
  // 마지막 날은 돌아가는 날이 아니라 떠나는 날이다 — 연박이 그날까지 이어져도 붙이지 않는다
  assert.equal(back(3),null,'일정의 마지막 날엔 숙소 복귀가 없다');
  assert.match(cards[0].querySelector('.spot.back .spotMeta').textContent,/자동/,'자동으로 이어 붙였음을 밝힌다');

  // 복귀는 표시·계산용일 뿐 데이터에 들어가지 않는다
  assert.equal(w.eval(`store.trips.find(t=>t.id==='__it__').days[0].spots.length`),3);
  assert.equal(w.eval(`store.trips.find(t=>t.id==='__it__').days[1].spots.length`),1);

  // 하루 종료시각은 복귀 이동시간까지 포함한다
  const [withBack, withoutBack] = w.eval(`(()=>{const d=trip().days[0], a=startAnchorFor(0);
    return [dayEndMin(d,a,backLegOf(d,0,dayReturnStay(trip().days,0,trip().bookings))), dayEndMin(d,a)];})()`);
  assert.ok(withBack>withoutBack, '복귀 이동시간만큼 종료가 늦어진다');
  w.close();
});

// 호텔 예약에 연결된 숙소는 장소에 nights를 안 적어도 예약 기간만큼 묵는다(예약 연결은 bookingId만 쓴다).
// 웹의 복귀 경로(사이드바·택시비·지도·이미지)가 예약을 넘겨야 숙박 표시(dayLodgings)와 같은 밤을 센다
test('통합: 호텔 예약에 연결된 숙소는 예약 기간 동안 하루 끝에 돌아간다', { skip: noJsdom }, () => {
  const w=boot();
  withTrip(w, `[
    {title:'D1',drive:'',note:'',spots:[
      {name:'공항',city:'M',desc:'',lat:40.49,lng:-3.56},
      {name:'호텔',city:'M',desc:'',lat:40.40,lng:-3.69,stay:true,bookingId:'bk1'}
    ]},
    {title:'D2',drive:'',note:'',spots:[{name:'박물관',city:'M',desc:'',lat:40.42,lng:-3.71}]},
    {title:'D3',drive:'',note:'',spots:[{name:'시장',city:'M',desc:'',lat:40.43,lng:-3.72}]},
    {title:'D4',drive:'',note:'',spots:[{name:'공항',city:'M',desc:'',lat:40.49,lng:-3.56}]}
  ]`);
  w.eval(`trip().bookings=[{id:'bk1',type:'hotel',title:'호텔',start:'2026-08-01',end:'2026-08-03'}]; activeDay=0; render()`);
  const cards=[...w.document.querySelectorAll('.dayCard')];
  const back=i=>{ const el=cards[i].querySelector('.spot.back .spotName'); return el?el.textContent:null; };
  assert.equal(back(1),'호텔','2박 예약의 둘째 밤 — 장소에 nights가 없어도 돌아간다');
  assert.equal(back(2),null,'체크아웃한 날은 돌아가지 않는다');
  assert.equal(w.eval('dayContext(1).back&&dayContext(1).back.name'),'호텔');
  w.close();
});

test('통합: 경로 조회 실패는 잠깐만 기억하고 기기에 남기지 않는다 — 오프라인 한 순간이 영원한 직선이 되지 않게', { skip: noJsdom }, async () => {
  const w=boot();
  const pump=()=>new Promise(r=>w.setTimeout(r,30));
  try{
    // 국내 자차 구간 — 지금은 네트워크가 없다
    w.eval(`window.legCalls=0; window.fetch=(url)=>{ if(String(url).includes('kakao-directions')) window.legCalls++; return Promise.reject(new TypeError('offline')); };
      window.legA={lat:37.5,lng:127}; window.legB={lat:37.51,lng:127.01}; window.legK=legKey(legA,legB,'car');`);
    assert.equal(w.eval(`requestLeg(legA,legB,'car')`),null);
    await pump();
    assert.ok(w.eval('legCache[legK].fail'),'실패를 기억한다');
    assert.ok(!w.eval('legCache[legK].permanent'),'오프라인은 경로 없음이 아니다 — ⚠️(위치를 다시 잡으라)를 띄우지 않는다');
    w.eval(`requestLeg(legA,legB,'car')`); await pump();
    assert.equal(w.legCalls,1,'방금 실패한 구간은 렌더마다 다시 묻지 않는다');

    // 다른 구간이 성공해 캐시가 저장돼도 실패는 기기에 남지 않는다
    w.eval(`legCache['other#car']={sec:60,m:500,path:'x',at:Date.now()}; saveLegCache();`);
    const saved=JSON.parse(w.localStorage.getItem('tripcanvas_legs_v4'));
    assert.ok(saved['other#car']);
    assert.equal(saved[w.legK],undefined,'실패는 저장하지 않는다 — 다음에 열면 다시 묻는다');

    // 10분 넘게 지나고 네트워크가 돌아오면 다시 묻고, 실제 도로를 쓴다
    w.eval(`const realNow=Date.now; Date.now=()=>realNow()+11*60*1000;
      window.fetch=async(url)=>{ if(!String(url).includes('kakao-directions')) throw new TypeError('no-net'); window.legCalls++;
        return {ok:true,json:async()=>({route:{result_code:0,summary:{duration:420,distance:1800,fare:{taxi:5000}},sections:[]}})}; };`);
    assert.equal(w.eval(`requestLeg(legA,legB,'car')`),null,'조회 중에는 아직 직선이다');
    await pump();
    assert.equal(w.legCalls,2,'TTL이 지나면 다시 묻는다');
    assert.equal(w.eval('legCache[legK].sec'),420);
    assert.equal(JSON.parse(w.localStorage.getItem('tripcanvas_legs_v4'))[w.legK].sec,420,'성공한 경로는 기기에 남는다');
  }finally{ w.eval('clearTimeout(legRefreshT)'); w.close(); }
});

// 구간 조회 큐가 빌 때까지 — 부팅 때 견본 여행의 구간이 먼저 큐에 들어가 있다
async function legIdle(w){
  for(let i=0;i<200&&w.eval('legBusy||legQueue.length>0');i++) await new Promise(r=>w.setTimeout(r,10));
}

test('통합: 경로 없음은 기기에 남긴다 — 다시 열어도 인근 도로 탐색을 되풀이하지 않고 ⚠️가 보인다', { skip: noJsdom }, async () => {
  const days=`[{mode:'car',spots:[{name:'산 아래',lat:37.5,lng:127},{name:'산 정상',lat:37.51,lng:127.01}]}]`;
  const w=boot();
  let storage={};
  try{
    await legIdle(w);
    // 카카오가 출발지 둘레 어디서도 도로를 못 찾는다(프록시가 result_code를 422로 싣는다)
    w.eval(`window.legCalls=0; window.fetch=async(url)=>{ if(!String(url).includes('kakao-directions')) throw new TypeError('no-net');
      window.legCalls++; return {ok:false,status:422,json:async()=>({error:'route_unavailable',code:102})}; };
      window.legK=legKey({lat:37.5,lng:127},{lat:37.51,lng:127.01},'car');`);
    withTrip(w, days, 1); w.eval('render()');
    await legIdle(w);
    assert.equal(w.legCalls,33,'처음 한 번은 둘레를 끝까지 찾는다');
    assert.equal(w.eval('legCache[legK].permanent'),1);
    assert.equal(JSON.parse(w.localStorage.getItem('tripcanvas_legs_v4'))[w.legK].permanent,1,'경로 없음은 기기에 남긴다');
    // 다른 일이 없어도 ⚠️가 뜬다 — 실패만으로는 다시 그릴 일이 없어 다음 편집까지 안 보이던 자리
    await new Promise(r=>w.setTimeout(r,600));
    const leg=w.document.querySelector(`[data-leg="${w.legK}"]`);
    assert.ok(leg.classList.contains('legfail')&&leg.textContent.includes('⚠️'),'경로 없음 표시');
    // 이유는 툴팁만이 아니라 보이는 한 줄로 — 터치로는 툴팁을 볼 수 없다(2026-10-03 P2-12)
    assert.match(leg.title,/직선으로 어림/);
    assert.match(leg.closest('.spot').querySelector('.spotWarn').textContent,/차로 가는 길을 못 찾아 직선으로 어림했어요/);
    for(let i=0;i<w.localStorage.length;i++){ const k=w.localStorage.key(i); storage[k]=w.localStorage.getItem(k); }
  }finally{ w.eval('clearTimeout(legRefreshT)'); w.close(); }

  // 같은 기기에서 다시 연다 — 렌더가 그 구간을 큐에 넣지 않고(33번을 되풀이하지 않고) 처음부터 ⚠️를 그린다
  const w2=boot('http://localhost/', storage);
  try{
    w2.eval(`window.legK=legKey({lat:37.5,lng:127},{lat:37.51,lng:127.01},'car');`);
    withTrip(w2, days, 1); w2.eval('render()');
    assert.equal(w2.eval('legQueue.some(q=>q.key===legK)'),false,'다시 묻지 않는다');
    assert.equal(w2.eval('legCache[legK].permanent'),1);
    assert.ok(w2.document.querySelector(`[data-leg="${w2.legK}"]`).classList.contains('legfail'),'다시 열어도 ⚠️');
  }finally{ w2.eval('clearTimeout(legRefreshT)'); w2.close(); }
});

test('통합: 기기 저장 상한은 이 페이지에서 쓴 구간을 지킨다 — 렌더가 다시 쓴 구간과 새로 받은 구간이 지난 세션의 것보다 먼저 남는다', { skip: noJsdom }, async () => {
  const w=boot();
  try{
    await legIdle(w);
    w.eval(`window.fetch=async(url)=>{ if(!String(url).includes('kakao-directions')) throw new TypeError('no-net');
        return {ok:true,status:200,json:async()=>({route:{result_code:0,summary:{duration:420,distance:1800,fare:{taxi:5000}},sections:[]}})}; };
      window.hitA={lat:37.5,lng:127}; window.hitB={lat:37.51,lng:127.01}; window.newB={lat:37.52,lng:127.02};
      window.hitK=legKey(hitA,hitB,'car'); window.newK=legKey(hitB,newB,'car');
      legCache={};
      for(let i=0;i<TC_ROUTING.LEG_CACHE_MAX;i++) legCache['old'+i+'#car']={sec:60,m:500,path:'x',at:i+2};   // 지난 세션들의 구간 — 상한이 꽉 찼다
      legCache[hitK]={sec:300,m:1200,path:'h',at:1};`);                      // 가장 오래 안 쓴 것 — 그런데 지금 여행이 다시 쓴다
    assert.equal(w.eval('requestLeg(hitA,hitB,"car").sec'),300);
    assert.equal(w.eval('requestLeg(hitB,newB,"car")'),null);
    await legIdle(w);
    const saved=JSON.parse(w.localStorage.getItem('tripcanvas_legs_v4'));
    assert.ok(saved[w.hitK],'렌더가 쓴 구간은 오래됐어도 남는다 — at을 안 찍으면 이것부터 버려진다');
    assert.equal(saved[w.newK].sec,420,'새로 받은 구간도 남는다 — at이 없으면 가장 먼저 버려진다');
    assert.equal(Object.keys(saved).length,w.eval('TC_ROUTING.LEG_CACHE_MAX'),'상한은 지킨다');
    assert.equal(saved['old0#car'],undefined,'자리를 내주는 것은 지난 세션에서 가장 오래 안 쓴 것');
    assert.equal(saved['old1#car'],undefined);
    assert.ok(saved['old2#car']);
  }finally{ w.eval('clearTimeout(legRefreshT)'); w.close(); }
});

// 구간 조회를 캐시로 미리 채워 네트워크(=테스트 종료 후 비동기 렌더)를 막는다
function seedLegs(w, di){
  w.eval(`(()=>{
    const d=trip().days[${di}], loc=d.spots.filter(hasLoc);
    for(let i=1;i<loc.length;i++) legCache[legKey(loc[i-1],loc[i],legModeOf(d,loc[i]))]={sec:600,m:4000,est:true};
    const b=backLegOf(d,${di},dayReturnStay(trip().days,${di},trip().bookings));
    if(b) legCache[b.key]={sec:300,m:1500,est:true};
  })()`);
}

test('통합: 비행기 일자의 숙소 복귀는 ✈️가 아니라 근거리 수단으로 잡힌다', { skip: noJsdom }, () => {
  const w=boot();
  withTrip(w, `[{title:'도착일',drive:'',note:'',mode:'flight',startAt:'09:00',spots:[
    {name:'공항',city:'M',desc:'',lat:40.49,lng:-3.56},
    {name:'호텔',city:'M',desc:'',lat:40.40,lng:-3.69,stay:true},
    {name:'식당',city:'M',desc:'',lat:40.41,lng:-3.70}
  ]},{title:'다음날',drive:'',note:'',spots:[]}]`);   // 마지막 날에는 복귀가 없다
  seedLegs(w,0); w.eval('render()');
  assert.equal(w.eval(`backLegOf(trip().days[0],0,dayReturnStay(trip().days,0,trip().bookings)).mode`),'car');
  const meta=w.document.querySelector('.dayCard .spot.back .spotMeta').textContent;
  assert.doesNotMatch(meta,/✈️/,'복귀에 비행기 아이콘이 붙지 않는다');
  assert.match(meta,/🚗/);
  w.close();
});

test('통합: 🏠 아이콘이 붙으면 "숙소" 글자는 빼고 연박 수만 남긴다', { skip: noJsdom }, () => {
  const w=boot();
  withTrip(w, `[{title:'D1',drive:'',note:'',spots:[
    {name:'1박 호텔',city:'M',desc:'',lat:40.40,lng:-3.69,stay:true},
    {name:'연박 호텔',city:'M',desc:'',lat:40.41,lng:-3.70,stay:true,nights:3},
    {name:'명소로 지정한 숙소',city:'M',desc:'',lat:40.42,lng:-3.71,stay:true,cat:'sight'}
  ]}]`);
  seedLegs(w,0); w.eval('render()');
  const spots=[...w.document.querySelectorAll('.spot[data-si]')];
  const meta=i=>{ const el=spots[i].querySelector('.stayMeta'); return el?el.textContent:null; };
  assert.equal(meta(0),null,'1박이면 아이콘만으로 충분 — 칩 자체가 없다');
  assert.equal(meta(1),'3박','연박 수는 아이콘이 못 전달하므로 남긴다');
  assert.equal(meta(2),'🏠 숙소','아이콘이 🏠가 아니면 숙소임을 계속 알려준다');
  assert.equal(spots[2].querySelector('.spotCat').textContent,'🏛');
  w.close();
});

test('통합: 렌터카 예약이 픽업일·반납일 일정에 나타나고, 동선·ETA는 건드리지 않는다', { skip: noJsdom }, () => {
  const w=boot();
  withTrip(w, `[
    {title:'D1',drive:'',note:'',spots:[
      {name:'공항',city:'M',desc:'',lat:40.49,lng:-3.56},
      {name:'호텔',city:'M',desc:'',lat:40.40,lng:-3.69,stay:true,nights:2}
    ]},
    {title:'D2',drive:'',note:'',spots:[{name:'박물관',city:'M',desc:'',lat:40.42,lng:-3.71}]},
    {title:'D3',drive:'',note:'',spots:[{name:'시내',city:'M',desc:'',lat:40.43,lng:-3.72}]}
  ]`);
  // 예약 전 기준값 — 렌터카 항목이 동선·도착 예상을 바꾸지 않는지 비교하기 위해
  w.eval('activeDay=0; render()');
  const etasBefore=w.eval(`JSON.stringify(trip().days.map((d,i)=>dayEtas(d,startAnchorFor(i))))`);

  // 트립 start=2026-08-01 → Day1=08-01, Day2=08-02, Day3=08-03
  w.eval(`trip().bookings=[{id:'car1',type:'car',title:'Fiat 500 · RecordGo',price:300000,
    start:'2026-08-01',end:'2026-08-03',carPickup:'Madrid Airport',carPickupCode:'MAD',
    carPickupTime:'11:30',carReturnTime:'08:00'}]; render()`);
  const cards=[...w.document.querySelectorAll('.dayCard')];
  const rows=i=>[...cards[i].querySelectorAll('.spot.carbk')];

  assert.equal(rows(0).length,1,'픽업일에 한 줄');
  assert.equal(rows(1).length,0,'대여 중인 날엔 아무것도 붙지 않는다');
  assert.equal(rows(2).length,1,'반납일에 한 줄');
  assert.match(rows(0)[0].textContent,/Madrid Airport \(MAD\)/,'장소와 공항코드를 함께 보여준다');
  assert.match(rows(0)[0].textContent,/픽업 · 11:30/,'입력한 픽업 시각을 보여준다');
  // 시각은 ETA 칸(그날 계산된 도착 예상 순서)에 들어가면 안 된다 — 이 항목은 그 순서에 속하지 않는다
  assert.equal(rows(0)[0].querySelector('.spotTime').textContent.trim(),'🚗');
  assert.match(rows(0)[0].textContent,/픽업/);
  assert.match(rows(2)[0].textContent,/반납/);
  assert.match(rows(2)[0].textContent,/Madrid Airport/,'반납 장소를 비우면 픽업과 같은 곳');

  // 읽는 순서: 픽업은 장소 목록 앞, 반납은 뒤 (차를 받고 → 다니고 → 반납)
  const order=el=>[...cards[0].querySelectorAll('.dayBody > *')].indexOf(el);
  assert.ok(order(rows(0)[0]) < order(cards[0].querySelector('.spotList')), '픽업은 장소 목록 앞');
  const order2=el=>[...cards[2].querySelectorAll('.dayBody > *')].indexOf(el);
  assert.ok(order2(rows(2)[0]) > order2(cards[2].querySelector('.spotList')), '반납은 장소 목록 뒤');

  // 표시 전용 — 좌표가 없으므로 장소 데이터·동선·도착 예상에 섞이지 않는다
  assert.equal(w.eval(`trip().days[0].spots.length`),2,'데이터에 장소로 추가되지 않는다');
  assert.equal(w.eval(`JSON.stringify(trip().days.map((d,i)=>dayEtas(d,startAnchorFor(i))))`),etasBefore,'도착 예상이 그대로');
  assert.equal(cards[0].querySelectorAll('.spotList .spot').length,2,'드래그 가능한 장소 목록 밖에 있다');

  // 탭하면 그 예약 상세로
  assert.match(rows(0)[0].querySelector('button.spotIdentity').getAttribute('onclick'),/openBookingModal\('car1'\)/);

  // 읽기전용 공유 보기에서는 편집 진입점을 주지 않는다
  w.eval('viewMode=trip(); render()');   // #v= 읽기전용 보기 — viewMode는 플래그가 아니라 그 여행 객체다
  const ro=w.document.querySelector('.dayCard .spot.carbk');
  assert.ok(ro && !ro.querySelector('button.spotIdentity'), '읽기전용에선 버튼이 아니라 텍스트로');
  assert.match(ro.textContent,/Madrid Airport/,'내용은 그대로 보인다');
  w.close();
});

test('통합: 당일 대여는 한 날에 픽업·반납이 모두 나오고, 편도 반납 장소를 따로 쓴다', { skip: noJsdom }, () => {
  const w=boot();
  withTrip(w, `[{title:'D1',drive:'',note:'',spots:[{name:'시내',city:'M',desc:'',lat:40.43,lng:-3.72}]}]`);
  w.eval(`trip().bookings=[{id:'car1',type:'car',title:'경차',price:80000,
    start:'2026-08-01',end:'2026-08-01',carPickup:'제주공항',carPickupCode:'CJU',
    carReturn:'서귀포점',carPickupTime:'09:00',carReturnTime:'19:00'}]; activeDay=0; render()`);
  const rows=[...w.document.querySelectorAll('.dayCard .spot.carbk')];
  assert.equal(rows.length,2);
  assert.match(rows[0].textContent,/제주공항 \(CJU\)[\s\S]*픽업 · 09:00/);
  assert.match(rows[1].textContent,/서귀포점[\s\S]*반납 · 19:00/);
  assert.doesNotMatch(rows[1].textContent,/CJU/,'반납 장소를 따로 넣었으면 픽업 공항코드를 빌려 쓰지 않는다');
  w.close();
});

test('통합: 편도 반납 시세 조회에 픽업 공항코드를 물려주지 않는다', { skip: noJsdom }, async () => {
  const w=boot();
  const day=(d)=>new Date(Date.now()+d*86400000).toISOString().slice(0,10);
  withTrip(w, `[{mode:'car',startAt:'09:00',spots:[{name:'X',lat:39.5,lng:2.7,city:'Palma'}]}]`);
  // /api/car-offers로 실제로 나가는 본문을 잡아 둔다 (요청 조건이 곧 조회 대상이라 표시보다 중요하다)
  w.eval(`window.__req=[]; window.fetch=(u,o)=>{ window.__req.push({u:String(u), body:JSON.parse(o.body)});
    return Promise.resolve({ok:true, json:async()=>({status:'OK',offers:[]})}); };`);
  const send=async(fields)=>{
    w.eval(`trip().bookings=[Object.assign({id:'c1',type:'car',title:'RecordGo Compact',price:320,
      start:'${day(30)}',end:'${day(34)}',carPickup:'Palma Airport',carPickupCode:'PMI'}, ${JSON.stringify(fields)})];
      window.__req.length=0;`);
    await w.eval(`CarMarketProvider.searchOffers(trip().bookings[0])`);
    return w.eval(`JSON.parse(JSON.stringify(window.__req[0].body))`);
  };

  // 편도 — 반납 장소만 넣었으면 픽업 공항코드(PMI)로 조회하면 안 된다
  const oneWay=await send({carReturn:'Barcelona Airport'});
  assert.equal(oneWay['return'],'Barcelona Airport');
  assert.equal(oneWay.returnCode,'','다른 도시 반납인데 PMI로 조회하면 엉뚱한 곳의 시세가 온다');

  // 편도 — 반납 공항코드만 넣었으면 픽업 장소를 물려주지 않는다
  const codeOnly=await send({carReturnCode:'BCN'});
  assert.equal(codeOnly.returnCode,'BCN');
  assert.equal(codeOnly['return'],'','코드가 있으면 그게 기준 — 픽업 장소명을 얹지 않는다');

  // 왕복(반납 비움) — 지금까지처럼 픽업과 같은 지점으로
  const roundTrip=await send({});
  assert.equal(roundTrip['return'],'Palma Airport');
  assert.equal(roundTrip.returnCode,'PMI');

  // 픽업 장소·코드가 모두 비면 예약 이름으로 폴백 (기존 동작 유지)
  w.eval(`trip().bookings=[{id:'c1',type:'car',title:'RecordGo Compact',price:320,
    start:'${day(30)}',end:'${day(34)}'}]; window.__req.length=0;`);
  await w.eval(`CarMarketProvider.searchOffers(trip().bookings[0])`);
  const bare=w.eval(`JSON.parse(JSON.stringify(window.__req[0].body))`);
  assert.equal(bare.pickup,'RecordGo Compact');
  assert.equal(bare['return'],'RecordGo Compact');
  w.close();
});

test('통합: 픽업을 일정 장소와 연결하면 그 장소 행에 붙고 독립 행은 사라진다', { skip: noJsdom }, async () => {
  const w=boot();
  // "비행기로 도착한 뒤 그 공항에서 렌터카 픽업" — 픽업이 도착보다 위에 오면 안 된다
  withTrip(w, `[
    {title:'D1',drive:'',note:'',mode:'transit',spots:[{name:'Madrid 호텔',city:'M',desc:'',lat:40.42,lng:-3.70,stay:true}]},
    {title:'D2',drive:'',note:'',mode:'car',spots:[
      {name:'Palma Airport',city:'P',desc:'',lat:39.5517,lng:2.7388,legMode:'flight'},
      {name:'팔마 대성당',city:'P',desc:'',lat:39.5674,lng:2.6478},
      {name:'Cap Rocat',city:'P',desc:'',lat:39.5023,lng:2.6957,stay:true}
    ]}
  ]`);
  w.eval(`trip().bookings=[{id:'c1',type:'car',title:'Fiat 500X',price:420000,
    start:'2026-08-02',end:'2026-08-02',carPickup:'Palma Airport',carPickupCode:'PMI',
    carPickupTime:'11:30',carReturnTime:'19:00'}]; activeDay=0; render()`);
  const d2=()=>[...w.document.querySelectorAll('.dayCard')][1];

  // 연결 전 — 날짜 기준 독립 행 (픽업이 목록 앞, 반납이 뒤)
  assert.equal(d2().querySelectorAll('.spot.carbk').length, 2);
  assert.equal(d2().querySelectorAll('.carbkChip').length, 0);

  // 모달에서 픽업을 Day2 공항에, 반납을 Day2 숙소에 연결
  w.eval(`openBookingModal('c1')`);
  const opts=[...w.document.getElementById('bkCarPickupSpot').options].map(o=>o.value);
  assert.ok(opts.includes('1.0'), '일정의 모든 장소가 후보 (숙소가 아니어도)');
  w.document.getElementById('bkCarPickupSpot').value='1.0';
  w.document.getElementById('bkCarReturnSpot').value='1.2';
  w.document.getElementById('bkSave').click();

  // 연결 후 — 독립 행은 사라지고 그 장소 행에 칩으로 붙는다
  assert.equal(d2().querySelectorAll('.spot.carbk').length, 0, '독립 행 제거');
  const spots=[...d2().querySelectorAll('.spotList .spot')];
  assert.match(spots[0].textContent, /Palma Airport[\s\S]*렌터카 픽업 11:30/, '내린 그 자리에 픽업');
  assert.match(spots[2].textContent, /Cap Rocat[\s\S]*렌터카 반납 19:00/);
  assert.doesNotMatch(spots[1].textContent, /렌터카/, '연결 안 한 장소엔 안 붙는다');
  assert.match(spots[0].querySelector('.carbkChip').getAttribute('onclick'), /openBookingModal\('c1'\)/);

  // 연결은 여행 데이터에 저장돼 공유·동기화를 따라간다
  assert.equal(w.eval(`trip().days[1].spots[0].carPickupId`), 'c1');
  assert.equal(w.eval(`trip().days[1].spots[2].carReturnId`), 'c1');

  // 장소 복사가 연결까지 복제하면 픽업 칩이 두 곳에 뜬다
  w.eval(`copySpot(1,0); render()`);
  assert.equal(d2().querySelectorAll('.carbkChip').length, 2, '복사본에는 안 붙는다 (픽업 1 + 반납 1)');

  // 연결 해제하면 다시 독립 행으로
  w.eval(`openBookingModal('c1')`);
  w.document.getElementById('bkCarPickupSpot').value='';
  w.document.getElementById('bkSave').click();
  assert.equal(w.eval(`trip().days[1].spots[0].carPickupId`), undefined);
  assert.equal(d2().querySelectorAll('.spot.carbk').length, 1, '픽업만 독립 행으로 돌아옴');
  await new Promise(res=>setTimeout(res,20));   // 저장이 발사한 자동 시세 조회(no-net 실패) 정리 후 닫기
  w.close();
});

test('통합: 웹 장소 편집에서 iOS 외화 소수·비용 기준·하루 예산을 보존한다', { skip: noJsdom }, async () => {
  const w = boot();
  withTrip(w, `[{title:'D1',drive:'',note:'',mode:'walk',budget:{amount:0},costItems:[{id:'bus',title:'버스',kind:'TRANSPORT',amount:2.5,cur:'USD'}],spots:[{name:'입장',city:'P',desc:'',lat:39.55,lng:2.73,cost:12.55,cur:'EUR',costBasis:'PER_PERSON',costPeople:2,costPartial:true,candidateId:123}]}]`);
  w.eval('activeDay=0; render(); openSpotModal(0,0);');
  assert.match(w.document.getElementById('spotCostBtn').textContent, /12\.55/, '비용은 요약 한 줄로 보인다');
  w.document.getElementById('spotDesc').value = '메모만 변경';
  w.document.getElementById('spotSave').click();
  assert.equal(w.eval('trip().days[0].spots[0].cost'), 12.55);
  assert.equal(w.eval('trip().days[0].spots[0].costPeople'), 2);
  assert.equal(w.eval('trip().days[0].spots[0].costPartial'), true);
  assert.equal(w.eval('trip().days[0].spots[0].candidateId'), 123);
  assert.equal(w.eval('trip().days[0].budget.amount'), 0);
  assert.equal(w.eval('dayCost(trip().days[0])'), 12.55 * 2 * 1500 + 2.5 * 1380);
  await new Promise(resolve => w.setTimeout(resolve, 0));
  w.close();
});

test('통합: 장소를 편집해도 예약·렌터카 연결은 그대로 남는다', { skip: noJsdom }, () => {
  const w=boot();
  withTrip(w, `[{title:'D1',drive:'',note:'',mode:'car',spots:[{name:'공항',city:'P',desc:'',lat:39.55,lng:2.73}]}]`);
  w.eval(`trip().bookings=[
      {id:'c1',type:'car',title:'차',price:1,start:'2026-08-01',end:'2026-08-01',carPickupTime:'11:30',carReturnTime:'19:00'},
      {id:'h1',type:'hotel',title:'호텔',price:1,start:'2026-08-01',end:'2026-08-02'}];
    const s=trip().days[0].spots[0]; s.carPickupId='c1'; s.carReturnId='c1'; s.bookingId='h1';
    activeDay=0; render(); openSpotModal(0,0);`);
  // 메모만 고쳐 저장 — 연결을 건드리는 조작이 아니다
  w.document.getElementById('spotDesc').value='터미널 2';
  w.document.getElementById('spotSave').click();

  const s = () => w.eval(`JSON.stringify(trip().days[0].spots[0])`);
  assert.equal(w.eval(`trip().days[0].spots[0].desc`), '터미널 2', '편집은 반영된다');
  assert.equal(w.eval(`trip().days[0].spots[0].carPickupId`), 'c1', `픽업 연결 유지: ${s()}`);
  assert.equal(w.eval(`trip().days[0].spots[0].carReturnId`), 'c1', '반납 연결 유지');
  assert.equal(w.eval(`trip().days[0].spots[0].bookingId`), 'h1', '숙박 예약 연결 유지');
  // 연결이 살아 있으니 픽업·반납은 독립 행으로 되돌아가지 않는다
  assert.equal(w.document.querySelectorAll('.spot.carbk').length, 0, '독립 행으로 되돌아가면 안 된다');
  assert.equal(w.document.querySelectorAll('.carbkChip').length, 2, '그 장소 행에 픽업·반납 칩이 그대로');
  w.close();
});

test('통합: 예약을 지우면 일정에 남은 픽업·반납 연결도 함께 정리된다', { skip: noJsdom }, () => {
  const w=boot();
  withTrip(w, `[{title:'D1',drive:'',note:'',mode:'car',spots:[{name:'공항',city:'P',desc:'',lat:39.55,lng:2.73}]}]`);
  w.eval(`trip().bookings=[{id:'c1',type:'car',title:'차',price:1,start:'2026-08-01',end:'2026-08-01'}];
    trip().days[0].spots[0].carPickupId='c1'; activeDay=0; render();
    window.confirm=()=>true; openBookingModal('c1'); document.getElementById('bkDelBtn').click(); document.getElementById('costDeleteSource').checked=true; document.getElementById('costDeleteConfirm').click();`);
  assert.equal(w.eval(`trip().days[0].spots.length`), 0, '함께 삭제한 장소가 남으면 안 된다');
  assert.equal(w.document.querySelectorAll('.carbkChip').length, 0);
  w.close();
});

test('통합: 당일 대여를 예약 화면에서 저장할 수 있다 (체크아웃 규칙을 렌터카에 쓰지 않는다)', { skip: noJsdom }, async () => {
  const w=boot();
  withTrip(w, `[{title:'D1',drive:'',note:'',mode:'car',spots:[{name:'공항',city:'P',desc:'',lat:39.55,lng:2.73}]}]`);
  const set=(id,v)=>{ w.document.getElementById(id).value=v; };
  const save=(fields)=>{
    w.eval('openBookingModal(null)'); set('bkType','RENT'); w.eval('toggleBkFields()');
    set('bkTitle','경차'); set('bkPrice','80000');
    Object.keys(fields).forEach(k=>set(k,fields[k]));
    w.document.getElementById('bkSave').click();
    return w.eval(`(trip().bookings||[]).length`);
  };
  // 같은 날 픽업·반납 — 렌터카에선 정상이다
  assert.equal(save({bkStart:'2026-08-01',bkEnd:'2026-08-01',bkCarPickupTime:'09:00',bkCarReturnTime:'19:00'}), 1);
  const b=w.eval(`JSON.parse(JSON.stringify(trip().bookings[0]))`);
  assert.equal(b.start,'2026-08-01'); assert.equal(b.end,'2026-08-01');

  // 같은 날인데 반납이 픽업보다 이르거나 시각이 없으면 막는다 (시세 조회가 거부되는 조건)
  assert.equal(save({bkStart:'2026-08-01',bkEnd:'2026-08-01',bkCarPickupTime:'19:00',bkCarReturnTime:'09:00'}), 1, '역순 거부');
  assert.equal(save({bkStart:'2026-08-01',bkEnd:'2026-08-01',bkCarPickupTime:'',bkCarReturnTime:''}), 1, '시각 없으면 거부');
  assert.equal(save({bkStart:'2026-08-03',bkEnd:'2026-08-01'}), 1, '반납일이 앞서면 거부');

  // 숙박은 지금까지처럼 같은 날을 막는다
  w.eval('openBookingModal(null)'); set('bkType','STAY'); w.eval('toggleBkFields()');
  set('bkTitle','H'); set('bkPrice','100000'); set('bkStart','2026-08-01'); set('bkEnd','2026-08-01');
  w.document.getElementById('bkSave').click();
  assert.equal(w.eval(`trip().bookings.length`), 1, '숙박 당일 체크아웃은 여전히 거부');
  await new Promise(res=>setTimeout(res,20));   // 저장이 발사한 자동 시세 조회 정리 후 닫기
  w.close();
});

test('통합: 새 결제 항목은 가격 추적을 끈 채 시작하고, 켜면 날짜가 필요한 이유를 날짜 칸 곁에서 말한다', { skip: noJsdom }, async () => {
  const w=boot();
  withTrip(w, `[{title:'D1',drive:'',note:'',mode:'car',spots:[{name:'호텔',city:'P',desc:'',lat:39.55,lng:2.73,stay:true}]}]`);
  const set=(id,v)=>{ w.document.getElementById(id).value=v; };
  w.eval('openBookingModal(null)'); set('bkType','STAY'); w.eval('toggleBkFields()');
  assert.equal(w.document.getElementById('bkTrack').checked, false, '새 항목은 추적이 꺼져 있다');
  assert.equal(w.document.getElementById('bkPeriodHint').textContent, '');
  // 날짜 없이도 저장된다 — 추적을 켜지 않았으니 날짜는 필수가 아니다
  set('bkTitle','H'); set('bkPrice','100000');
  w.document.getElementById('bkSave').click();
  assert.equal(w.eval('trip().bookings.length'), 1, '날짜가 숨은 필수값이 아니다');
  assert.equal(w.eval('trip().bookings[0].track'), false);
  // 켜면 날짜 칸 곁에서 이유를 말한다
  w.eval('openBookingModal(null)'); set('bkType','STAY'); w.eval('toggleBkFields()');
  w.document.getElementById('bkTrack').checked=true; w.document.getElementById('bkTrack').onchange();
  assert.match(w.document.getElementById('bkPeriodHint').textContent, /체크인·체크아웃 날짜가 필요해요/);
  // 항공에는 추적 표시 자체가 없다
  set('bkType','FLIGHT'); w.eval('toggleBkFields()');
  assert.equal(w.document.getElementById('bkTrackRow').style.display, 'none');
  // 숙소 카드의 '가격 추적 시작'은 추적하려고 연 것이라 켜져 있다
  w.eval('startHotelTracking(0,0)');
  assert.equal(w.document.getElementById('bkTrack').checked, true);
  await new Promise(res=>setTimeout(res,20));
  w.close();
});

test('통합: 예약 결제 금액 목록의 합계는 필터바의 예약 결제 금액과 같다', { skip: noJsdom }, () => {
  const w=boot();
  withTrip(w, `[{title:'D1',drive:'',note:'',mode:'transit',spots:[{name:'미술관',city:'M',desc:'',lat:40.41,lng:-3.69,cost:18000}]},{title:'D2',drive:'',note:'',mode:'transit',spots:[]}]`);
  w.eval(`trip().bookings=[{id:'h1',type:'hotel',title:'Hotel',price:600000,start:'2026-08-01',end:'2026-08-02',track:false},
    {id:'f1',type:'flight',title:'항공',price:300000,track:false}];
    trip().costItems=[{id:'i1',title:'유심',kind:'OTHER',amount:20000,costBasis:'TOTAL'}]; render(); openBookingList();`);
  const filterPrep = w.eval("'₩'+fmtMoney(costOverviewData().prep.totalKRW)");
  const listTotal = w.document.querySelector('#bookingListBody .bkListTotal b').textContent;
  assert.equal(listTotal, filterPrep);
  assert.equal(listTotal, '₩920,000');
  w.close();
});

test('통합: ☰ 예약은 예약번호·기간·취소 조건·링크를 한곳에서 보여 준다(일정에 적은 예약 포함)', { skip: noJsdom }, () => {
  const w=boot();
  withTrip(w, `[{title:'D1',drive:'',note:'',mode:'car',spots:[{name:'알함브라',city:'G',desc:'',lat:37.17,lng:-3.58,bookAt:'14:30',bookUrl:'https://tickets.example.com/a'}]},{title:'D2',drive:'',note:'',mode:'car',spots:[]}]`);
  w.eval(`trip().bookings=[{id:'h1',type:'hotel',title:'<i>Hotel</i>',price:1,start:'2026-08-01',end:'2026-08-02',confirmation:'ABC123',
    refundable:true,freeCancelUntil:'2026-07-25',url:'javascript:alert(1)',track:false}]; render();`);
  w.document.getElementById('resvMenuBtn').click();
  assert.ok(w.document.getElementById('resvListBg').classList.contains('show'));
  const body = w.document.getElementById('resvListBody');
  assert.match(body.textContent, /예약번호 ABC123/);
  assert.match(body.textContent, /기간 8\/1 \(토\) ~ 8\/2 \(일\)/);
  assert.match(body.textContent, /무료 취소 7\/25 \(토\)까지/);
  assert.ok(!body.querySelector('i'), '예약 이름은 마크업으로 해석하지 않는다');
  assert.ok(!body.querySelector('a[href^="javascript:"]'), 'http(s)가 아닌 링크는 내지 않는다');
  assert.match(body.textContent, /알함브라/, '예약 문서가 없어도 일정에 적은 예약을 함께 보인다');
  assert.match(body.textContent, /예약·입장 14:30/);
  assert.ok(body.querySelector('a[href="https://tickets.example.com/a"]'));
  w.close();
});

test('통합: 하루 비용에 예약 하루치가 들어가고, 하루 합계가 전체 비용과 맞는다', { skip: noJsdom }, () => {
  const w=boot();
  // 트립 start=2026-08-01 → Day1=08-01 … Day4=08-04
  withTrip(w, `[
    {title:'D1',drive:'',note:'',mode:'transit',spots:[{name:'미술관',city:'M',desc:'',lat:40.41,lng:-3.69,cost:18000}]},
    {title:'D2',drive:'',note:'',mode:'transit',spots:[{name:'대성당',city:'P',desc:'',lat:39.56,lng:2.64,cost:12000}]},
    {title:'D3',drive:'',note:'',mode:'transit',spots:[{name:'Valldemossa',city:'S',desc:'',lat:39.70,lng:2.62,cost:9000}]},
    {title:'D4',drive:'',note:'',mode:'transit',spots:[{name:'Es Trenc',city:'P',desc:'',lat:39.34,lng:2.97}]}
  ]`);
  w.eval(`trip().bookings=[
    {id:'c1',type:'car',   title:'Fiat',  price:420000, start:'2026-08-02', end:'2026-08-04'},
    {id:'h1',type:'hotel', title:'Hotel', price:600000, start:'2026-08-02', end:'2026-08-04'},
    {id:'f1',type:'flight',title:'IB3800',price:180000, start:'2026-08-02', end:'2026-08-02'}
  ]; activeDay=0; render()`);

  const dayCosts=()=>[...w.document.querySelectorAll('.dayCard')].map(c=>{
    const el=[...c.querySelectorAll('.dist')].find(x=>x.textContent.includes('하루 비용'));
    return el? +el.textContent.replace(/\s+/g,'').match(/하루비용약₩([\d,]+)/)[1].replace(/,/g,'') : 0;
  });
  // 렌터카 3일(양끝 포함) 140,000/일 · 숙박 2박 300,000/박 · 항공은 출발일에만 전액
  assert.deepEqual(dayCosts(), [18000, 632000, 449000, 140000]);
  assert.equal(dayCosts()[1] - 452000, 180000, '항공비는 출발일의 하루 비용에서 보인다');
  assert.equal(w.eval(`(()=>{const e=[...document.querySelectorAll('.dayCard')][3].querySelectorAll('.dist');
    return [...e].find(x=>x.textContent.includes('하루 비용')).textContent.includes('숙박')})()`), false,
    '체크아웃 날엔 숙박비가 붙지 않는다');

  // 필터바 전체 비용 — 예약은 총액 기준
  const cb=w.eval(`JSON.parse(JSON.stringify(tripCostBreakdown()))`);
  assert.deepEqual(cb, {spots:39000, taxi:0, hotel:600000, car:420000, flight:180000, prep:0, total:1239000});
  // 예약이 아닌 준비 비용(trip.costItems)은 어느 날에도 들어가지 않고 전체에만 더해진다
  w.eval(`trip().costItems=[{id:'ins',title:'여행자보험',kind:'OTHER',amount:30000,payState:'PAID'},{id:'sim',title:'유심',kind:'OTHER',amount:10,cur:'USD'}]; render();`);
  const withPrep=w.eval(`JSON.parse(JSON.stringify(tripCostBreakdown()))`);
  assert.equal(withPrep.prep, 30000 + w.eval(`toKRW(10,'USD')`));
  assert.equal(withPrep.total, 1239000 + withPrep.prep, '준비 비용은 전체에만');
  assert.equal(w.eval(`dayCost(trip().days[0])`), 18000, '하루 비용은 그대로');
  w.eval('openCostDialog()');
  const panel = w.document.getElementById('mobileCostDialog').textContent;
  assert.ok(panel.includes('여행자보험') && panel.includes('유심'), '준비 비용도 전체 목록에 한 줄씩 보인다');
  assert.ok(panel.includes('Hotel') && panel.includes('Fiat'), '예약 전액이 전체 목록에 한 줄씩 보인다');
  w.eval(`delete trip().costItems; render();`);   // 아래 단정은 준비 비용 없는 기준
  assert.match(w.document.querySelector('.costChip').textContent, /₩1,239,000/);
  // F-4(AC-6, 결정 3): 비용 내역의 분류 이름은 원본 COST_KIND다 — 예전 로컬 표의 '렌터카'가 아니라 '렌트'.
  assert.match(w.document.getElementById('mobileCostDialog').textContent, /렌트/);
  assert.doesNotMatch(w.document.getElementById('mobileCostDialog').textContent, /렌터카/);

  // 날짜가 있는 예약은 하루 합계에도 한 번씩 나타나 전체와 일치한다.
  assert.equal(dayCosts().reduce((a,x)=>a+x,0), cb.total);

  // 비용이 없어도 진입점은 남아 신규 사용자가 비용 기능을 찾는다
  w.eval(`trip().bookings=[]; trip().days.forEach(d=>d.spots.forEach(s=>delete s.cost)); render()`);
  assert.match(w.document.querySelector('.costChip').textContent, /비용 ₩0/);
  assert.equal([...w.document.querySelectorAll('.dist')].filter(x=>x.textContent.includes('하루 비용')).length, 0);
  w.close();
});

test('통합: 예약·결제에서 날짜를 고른 입장권은 일정과 비용에 한 번씩 보인다', { skip: noJsdom }, () => {
  const w=boot();
  try{
    withTrip(w, `[{title:'D1',drive:'',note:'',mode:'walk',spots:[]},{title:'D2',drive:'',note:'',mode:'walk',spots:[]}]`);
    w.eval(`openBookingModal(); document.getElementById('bkType').value='TICKET'; toggleBkFields();
      document.getElementById('bkTitle').value='궁전 입장권'; document.getElementById('bkPrice').value='30000';
      document.getElementById('bkScheduledOn').value='2026-08-02'; document.getElementById('bkSave').click();`);
    const item=w.eval(`JSON.parse(JSON.stringify(trip().costItems[0]))`);
    assert.equal(item.scheduledOn, '2026-08-02');
    assert.equal(item.amount, 30000);
    assert.equal(w.eval('tripCostBreakdown().total'), 30000, '원본 한 건만 총액에 센다');
    const cards=[...w.document.querySelectorAll('.dayCard')];
    assert.equal(cards[0].textContent.includes('궁전 입장권'), false);
    assert.match(cards[1].textContent, /궁전 입장권/);
    assert.match(cards[1].textContent, /하루 비용 약 ₩30,000/);
  }finally{ w.close(); }
});

test('통합: 연결된 숙박은 예약 금액이 기준이다 (이중 계산 없음)', { skip: noJsdom }, () => {
  // 제보: 숙소 금액이 일정 카드와 예약 추적 양쪽에 잡혀 예산이 두 배로 보였다.
  // 예약 편집기에서 장소를 고르면 spot.bookingId가 걸리므로 연결된 둘은 같은 숙박이다.
  // 2026-10-04부터 기준은 예약 금액이다 — 전에는 장소 금액이 이겨 예약에서 고친 금액이 합계에 닿지 않았다.
  const w=boot();
  withTrip(w, `[
    {title:'D1',drive:'',note:'',mode:'transit',spots:[
      {name:'호텔',city:'P',desc:'',lat:39.5,lng:2.7,stay:true,bookingId:'h1',cost:180000}]},
    {title:'D2',drive:'',note:'',mode:'transit',spots:[
      {name:'해변',city:'P',desc:'',lat:39.34,lng:2.97,cost:12000}]}
  ]`);
  w.eval(`trip().bookings=[{id:'h1',type:'hotel',title:'호텔',price:200000,
    start:trip().start,end:isoDateOf(1)}]; activeDay=0; render()`);

  const cb=()=>w.eval(`JSON.parse(JSON.stringify(tripCostBreakdown()))`);
  assert.deepEqual(cb(), {spots:12000, taxi:0, hotel:200000, car:0, flight:0, prep:0, total:212000},
    '예약 금액(200,000)이 기준이고 장소에 남은 옛 금액(180,000)은 계산하지 않는다');

  const dayCosts=()=>[...w.document.querySelectorAll('.dayCard')].map(c=>{
    const el=[...c.querySelectorAll('.dist')].find(x=>x.textContent.includes('하루 비용'));
    return el? +el.textContent.replace(/\s+/g,'').match(/하루비용약₩([\d,]+)/)[1].replace(/,/g,'') : 0;
  });
  assert.deepEqual(dayCosts(), [200000, 12000], '하루 비용에서도 두 번 잡히지 않는다');
  assert.ok(!w.document.querySelector('.dayCard .spotMetaItem.cost')?.textContent.includes('180,000'), '옛 장소 금액을 행에 보이지 않는다');

  // 예약 금액이 없을 때만 장소에 적어 둔 금액을 쓴다 — 돈이 사라지지 않게
  w.eval(`trip().bookings[0].price=null; render()`);
  assert.equal(cb().hotel, 0);
  assert.equal(cb().total, 192000);

  // 연결을 떼면 일정에 대응하는 장소가 없으므로 그대로 센다
  w.eval(`trip().bookings[0].price=200000; delete trip().days[0].spots[0].bookingId; render()`);
  assert.equal(cb().hotel, 200000);
  assert.equal(cb().total, 392000, '연결이 없으면 둘 다 센다(같은 숙박인지 알 수 없다)');
  w.close();
});

test('통합: 예약 통화가 달라도 원화로 환산해 합산한다', { skip: noJsdom }, () => {
  const w=boot();
  withTrip(w, `[{title:'D1',drive:'',note:'',mode:'transit',spots:[{name:'A',city:'P',desc:'',lat:39.5,lng:2.7}]}]`);
  w.eval(`fxRates.EUR=1500; trip().bookings=[{id:'c1',type:'car',title:'C',price:300,cur:'EUR',
    start:'2026-08-01',end:'2026-08-01'}]; activeDay=0; render()`);
  assert.equal(w.eval(`tripCostBreakdown().car`), 450000, '€300 × 1500');
  assert.equal(w.eval(`dayBookingCost('2026-08-01')`), 450000);
  w.close();
});

test('통합: 새 장소는 선택한 장소 바로 뒤에 들어간다', { skip: noJsdom }, () => {
  const w=boot();
  withTrip(w, `[
    {title:'D1',drive:'',note:'',mode:'car',spots:[
      {name:'A',city:'S',desc:'',lat:37.5,lng:127.0},
      {name:'B',city:'S',desc:'',lat:37.6,lng:127.1},
      {name:'C',city:'S',desc:'',lat:37.7,lng:127.2}
    ]},
    {title:'D2',drive:'',note:'',mode:'car',spots:[{name:'Z',city:'S',desc:'',lat:37.8,lng:127.3}]}
  ]`);
  w.eval('activeDay=0; render()');
  const names=(di)=>w.eval(`trip().days[${di}].spots.map(s=>s.name)`);
  const addSpot=(di,name)=>{
    w.eval(`openSpotModal(${di},-1)`);
    w.document.getElementById('spotName').value=name;
    w.document.getElementById('spotLat').value='37.9';
    w.document.getElementById('spotLng').value='127.9';
    w.document.getElementById('spotSave').click();
  };

  // 선택이 없으면 지금까지처럼 맨 뒤
  addSpot(0,'끝');
  assert.deepEqual(names(0), ['A','B','C','끝']);

  // A(0번)를 탭해 선택 → 바로 뒤에
  w.eval('selectSpotCard(0,0)');
  addSpot(0,'A뒤');
  assert.deepEqual(names(0), ['A','A뒤','B','C','끝']);

  // 방금 넣은 게 선택되어, 연달아 추가하면 계속 뒤로 이어붙는다
  assert.deepEqual(w.eval('JSON.parse(JSON.stringify(selectedSpot))'), {di:0,si:1});
  addSpot(0,'그다음');
  assert.deepEqual(names(0), ['A','A뒤','그다음','B','C','끝']);

  // 버튼이 어디에 들어갈지 밝힌다 (선택 위치는 눈에 안 보이므로)
  const btn=[...w.document.querySelectorAll('.dayCard')][0].querySelector('.addSpotBtn');
  assert.match(btn.textContent, /3번 뒤에 장소 추가/);

  // 장소를 탭하면 render() 없이 선택만 바뀐다 → 라벨이 그 자리에서 따라와야 한다
  w.eval('selectSpotCard(0,4)');
  assert.match(btn.textContent, /5번 뒤에 장소 추가/, 'render 없이도 갱신');
  w.eval('selectSpotCard(null)');
  assert.equal(btn.textContent.trim(), '＋ 장소 추가', '선택 해제하면 원래대로');
  w.eval('selectSpotCard(0,2)');

  // 다른 날 버튼은 그 날 선택이 없으므로 맨 뒤 (라벨도 그대로)
  const btn2=[...w.document.querySelectorAll('.dayCard')][1].querySelector('.addSpot');
  assert.equal(btn2.textContent.trim(), '＋ 장소 추가');
  addSpot(1,'D2끝');
  assert.deepEqual(names(1), ['Z','D2끝']);
  w.close();
});

test('통합: 모달에서 일자를 바꿔 추가하면 그 날 맨 뒤로 간다', { skip: noJsdom }, () => {
  const w=boot();
  withTrip(w, `[
    {title:'D1',drive:'',note:'',mode:'car',spots:[{name:'A',city:'S',desc:'',lat:37.5,lng:127.0},{name:'B',city:'S',desc:'',lat:37.6,lng:127.1}]},
    {title:'D2',drive:'',note:'',mode:'car',spots:[{name:'Z',city:'S',desc:'',lat:37.8,lng:127.3}]}
  ]`);
  w.eval('activeDay=0; render(); selectSpotCard(0,0)');   // Day1의 A를 선택한 채로
  w.eval('openSpotModal(0,-1)');
  w.document.getElementById('spotName').value='다른날';
  w.document.getElementById('spotLat').value='37.9';
  w.document.getElementById('spotLng').value='127.9';
  w.document.getElementById('spotDay').value='1';        // Day2로 변경
  w.document.getElementById('spotSave').click();
  assert.deepEqual(w.eval(`trip().days[0].spots.map(s=>s.name)`), ['A','B'], 'Day1은 그대로');
  assert.deepEqual(w.eval(`trip().days[1].spots.map(s=>s.name)`), ['Z','다른날'], '옮긴 날의 맨 뒤로');
  w.close();
});

test('통합: 기존 장소 편집은 제자리를 지킨다 (삽입 위치 로직에 휩쓸리지 않는다)', { skip: noJsdom }, () => {
  const w=boot();
  withTrip(w, `[{title:'D1',drive:'',note:'',mode:'car',spots:[
    {name:'A',city:'S',desc:'',lat:37.5,lng:127.0},
    {name:'B',city:'S',desc:'',lat:37.6,lng:127.1},
    {name:'C',city:'S',desc:'',lat:37.7,lng:127.2}]}]`);
  w.eval('activeDay=0; render(); selectSpotCard(0,0)');
  w.eval('openSpotModal(0,2)');                          // C를 편집
  w.document.getElementById('spotName').value='C수정';
  w.document.getElementById('spotSave').click();
  assert.deepEqual(w.eval(`trip().days[0].spots.map(s=>s.name)`), ['A','B','C수정']);
  w.close();
});

// ── Golden: P0-1 다객실 예약 — 1실 기준 시세로 절약을 단정하지 않는다 (배선 검증) ──
test('통합: 2객실 예약은 1실 시세로 🔴 절약을 만들지 않고, 1객실이면 기존대로 만든다', { skip: noJsdom }, async (t) => {
  const w=boot();
  t.after(() => w.close());
  // 응답 관측일에 고정한다 — 실행 날짜가 체크인을 지나도 객실 수 비교를 계속 검증한다.
  const NativeDate=w.Date, now=NativeDate.parse('2026-08-30T00:00:00Z');
  w.Date=class extends NativeDate {
    constructor(...args){ super(...(args.length?args:[now])); }
    static now(){ return now; }
  };
  withTrip(w, `[{title:'D1',drive:'',note:'',mode:'car',spots:[{name:'Cap Rocat',city:'P',desc:'',lat:39.47,lng:2.72}]}]`);
  const resp={status:'OK', property:{name:'Cap Rocat', token:'tok1', confidence:0.95},
    offers:[{seller:'Expedia', price:700000, total:700000, cur:'KRW', refundable:true}],
    basis:{rooms:1, adults:2, requestedRooms:2}, checkedAt:'2026-08-30T00:00:00Z'};
  w.eval(`window.fetch=async()=>({ok:true,status:200,json:async()=>(${JSON.stringify(resp)})})`);
  w.eval(`trip().bookings=[{id:'hb2', type:'hotel', title:'Cap Rocat', price:1400000, cur:'KRW',
    rooms:2, refundable:true, track:true, start:'2099-10-30', end:'2099-11-01'}]`);
  await w.eval(`checkBookingPrice('hb2',{force:true})`);
  assert.equal(w.eval(`priceStore.hb2.offers[0].quality`), 'UNSUPPORTED_BASIS', '기준 불일치 → 등급 강등');
  assert.equal(w.eval(`priceStore.hb2.basis.rooms`), 1, '응답 basis를 기록');
  const badge=w.eval(`bookingBadgeHtml(bookingOf('hb2'))`);
  assert.ok(!badge.includes('절약 가능'), '1실 700,000 vs 2실 1,400,000은 절약이 아니다');
  assert.ok(!badge.includes('조건 확인 필요'), '잠재(최대 차액)로도 단정하지 않는다');
  w.eval(`renderBookingStatusBox(bookingOf('hb2'))`);
  assert.match(w.document.getElementById('bkStatus').textContent, /1객실 기준/, '왜 판단하지 않는지 설명');

  // 대조군: 1객실 예약이면 같은 응답으로 확정 절약이 뜬다 (회귀 방지)
  w.eval(`trip().bookings=[{id:'hb1', type:'hotel', title:'Cap Rocat', price:1400000, cur:'KRW',
    rooms:1, refundable:true, track:true, start:'2099-10-30', end:'2099-11-01'}]`);
  const resp1={...resp, basis:{rooms:1, adults:2, requestedRooms:1}};
  w.eval(`window.fetch=async()=>({ok:true,status:200,json:async()=>(${JSON.stringify(resp1)})})`);
  await w.eval(`checkBookingPrice('hb1',{force:true})`);
  assert.match(w.eval(`bookingBadgeHtml(bookingOf('hb1'))`), /절약 가능/, '기준이 맞으면 기존 판단 유지');
});

// ── Golden: 예약 삭제 — 일정에 남은 참조(bookingId·carPickupId·carReturnId)를 깨끗이 정리한다 ──
test('통합: 예약을 삭제하면 스팟의 예약·렌터카 연결 참조가 모두 정리된다', { skip: noJsdom }, () => {
  const w=boot();
  withTrip(w, `[{title:'D1',drive:'',note:'',mode:'car',spots:[
    {name:'공항',city:'P',desc:'',lat:39.55,lng:2.73},
    {name:'호텔',city:'P',desc:'',lat:39.56,lng:2.74}]}]`);
  w.eval(`
    trip().bookings=[
      {id:'bh', type:'hotel', title:'H', price:100000, start:'2026-10-01', end:'2026-10-02'},
      {id:'bc', type:'car',   title:'C', price:80000,  start:'2026-10-01', end:'2026-10-02'}];
    trip().days[0].spots[1].bookingId='bh';
    trip().days[0].spots[0].carPickupId='bc';
    trip().days[0].spots[1].carReturnId='bc';
    priceStore.bc={obs:[{price:80000,at:'2026-08-30T00:00:00Z'}],offers:[],at:null,err:null};
    window.confirm=()=>true; render();`);
  // 함께 삭제 → 연결 장소·렌터카 예약 제거, 다른 예약은 유지
  w.eval(`editingBooking='bc'`);
  w.document.getElementById('bkDelBtn').click();
  w.document.getElementById('costDeleteSource').checked=true;
  w.document.getElementById('costDeleteConfirm').click();
  assert.deepEqual(w.eval(`trip().bookings.map(b=>b.id)`), ['bh']);
  assert.equal(w.eval(`trip().days[0].spots.some(s=>s.carPickupId||s.carReturnId)`), false, '렌터카 참조 정리');
  assert.equal(w.eval(`trip().days[0].spots.length`), 0, '함께 삭제한 연결 장소도 제거');
  assert.equal(w.eval(`'bc' in priceStore`), false, '가격 관측 기록도 함께 제거');
  // 호텔 예약 삭제 → bookingId 정리, bookings 키 자체 제거
  w.eval(`editingBooking='bh'`);
  w.document.getElementById('bkDelBtn').click();
  w.document.getElementById('costDeleteSource').checked=true;
  w.document.getElementById('costDeleteConfirm').click();
  assert.equal(w.eval(`trip().days[0].spots.some(s=>s.bookingId)`), false);
  assert.equal(w.eval(`trip().bookings`), undefined, '빈 배열 대신 키 제거(기존 규칙)');
  w.close();
});

// ── Adaptive Travel OS 배선 (여행 모드 = 지금 무엇을 할지 답하는 화면) ──
// 판단 자체는 test/adaptive.test.js(순수)가 검증한다. 여기서는 "그 판단이 실제 화면·데이터에 닿는지"만 본다.
// 시각 의존을 없애기 위해 todayISO/nowMinutes를 테스트에서 고정한다.
function withAdaptTrip(w, days, opts) {
  const o = opts || {};
  w.eval(`store.trips.push({id:'__ad__',name:'적응 여행',start:'2026-09-01',days:${JSON.stringify(days)}});`
    + `store.activeId='__ad__'; activeDay=0;`
    + `todayISO=()=>'${o.today || '2026-09-01'}'; nowMinutes=()=>${o.now != null ? o.now : 11 * 60};`);
}
const S = (name, lat, extra) => Object.assign({ name, city: '마드리드', lat, lng: -3.70, stayMin: 60 }, extra || {});
function cardsIn(w) { return Array.from(w.document.querySelectorAll('#travelSuggest .sgCard')); }
function buttonIn(el, label) { return Array.from(el.querySelectorAll('button')).filter((b) => b.textContent === label)[0]; }

test('통합: 여행 모드가 현재 상태로 제안을 만들고 추천 이유를 함께 보여준다', { skip: noJsdom }, () => {
  const w = boot();
  withAdaptTrip(w, [
    { startAt: '09:00', mode: 'car', spots: [S('프라도', 40.41, { stayMin: 120 }), S('저녁 예약', 40.42, { bookAt: '19:30', stayMin: 90 })] },
    { spots: [S('레티로 공원', 40.415, { stayMin: 90 })] }
  ]);
  w.eval('renderTravel(0)');
  const cards = cardsIn(w);
  assert.ok(cards.length >= 1, '제안이 최소 하나는 나온다');
  assert.ok(cards.length <= 4, '검색 결과처럼 쏟아내지 않는다');
  const host = w.document.getElementById('travelSuggest');
  assert.match(host.textContent, /레티로 공원/, '오늘 빈 시간에 넣을 수 있는 다른 날 장소를 제안한다');
  assert.ok(host.querySelectorAll('.sgWhy li').length > 0, '"AI가 추천했습니다"로 끝내지 않고 이유를 적는다');
  assert.equal(w.eval('_adapt.state.nextFixed.title'), '저녁 예약');
  assert.equal(w.eval('_adapt.state.live'), true);
  w.close();
});

test('통합: 거절한 제안은 같은 날 다시 올라오지 않는다', { skip: noJsdom }, () => {
  const w = boot();
  withAdaptTrip(w, [
    { startAt: '09:00', mode: 'car', spots: [S('프라도', 40.41, { stayMin: 120 }), S('저녁 예약', 40.42, { bookAt: '19:30', stayMin: 90 })] },
    { spots: [S('레티로 공원', 40.415, { stayMin: 90 })] }
  ]);
  w.eval('renderTravel(0)');
  const card = cardsIn(w).filter((c) => /레티로 공원/.test(c.textContent))[0];
  assert.ok(card, '레티로 공원 제안이 있다');
  buttonIn(card, '이번엔 건너뛰기').click();
  assert.ok(!/레티로 공원/.test(w.document.getElementById('travelSuggest').textContent), '건너뛴 제안은 사라진다');
  w.eval('renderTravel(0)');
  assert.ok(!/레티로 공원/.test(w.document.getElementById('travelSuggest').textContent), '다시 그려도 올라오지 않는다');
  assert.match(w.localStorage.getItem('tripcanvas_suggest_v1') || '', /2026-09-01/, '거절은 날짜와 함께 기기에 남는다');
  assert.equal(w.eval("(trip().days[1].spots[0].name)"), '레티로 공원', '거절은 여행 데이터를 건드리지 않는다');
  w.close();
});

test('통합: 제안을 수락하면 그 장소가 오늘 일정으로 옮겨온다', { skip: noJsdom }, () => {
  const w = boot();
  withAdaptTrip(w, [
    { startAt: '09:00', mode: 'car', spots: [S('프라도', 40.41, { stayMin: 120 }), S('저녁 예약', 40.42, { bookAt: '19:30', stayMin: 90 })] },
    { spots: [S('레티로 공원', 40.415, { stayMin: 90 })] }
  ]);
  w.eval('renderTravel(0)');
  const card = cardsIn(w).filter((c) => c.dataset.type === 'MOVE_FROM_OTHER_DAY' && /레티로 공원/.test(c.textContent))[0];
  assert.equal(card.dataset.suggestionType, 'NEXT_ACTIVITY');
  assert.equal(card.querySelector('[data-action="ACCEPT"]').textContent, 'Day 2 → Day 1로 옮기기', '표시 문구와 별개로 수락 동작을 식별한다');
  card.querySelector('[data-action="ACCEPT"]').click();
  assert.deepEqual(w.eval("trip().days[0].spots.map(s=>s.name)"), ['프라도', '레티로 공원', '저녁 예약']);
  assert.equal(w.eval('trip().days[1].spots.length'), 0, '원래 있던 날에서는 빠진다');
  w.close();
});

test('통합: 여행 모드의 날짜 선택과 추천은 같은 주입 clock을 사용한다', { skip: noJsdom }, () => {
  const w = boot();
  withAdaptTrip(w, [
    { startAt: '09:00', mode: 'car', spots: [S('오늘 장소', 40.41)] },
    { spots: [S('내일 장소', 40.42)] }
  ], { today: '2026-09-01', now: 13 * 60 });
  w.document.getElementById('travelBtn').click();
  assert.equal(w.document.getElementById('travelDay').value, '0', '호스트 실제 날짜가 아니라 주입 날짜로 오늘을 고른다');
  assert.equal(w.eval('_adapt.state.currentDay'), 0);
  assert.equal(w.eval('_adapt.state.nowMin'), 13 * 60, '같은 스냅샷 시각이 추천 엔진까지 전달된다');
  assert.match(w.document.getElementById('travelCurrent').textContent, /다녀온 곳을 표시해 주세요/, '현재 칸 판정도 같은 주입 날짜·시각을 쓴다(13시면 일정은 시작됐는데 다녀온 표시가 없다 — 먼저 묻는다)');
  w.close();
});

test('통합: 여행 기간 밖에서는 여행 중 화면이 그 사실을 말하고 상태를 바꾸는 버튼을 두지 않는다', { skip: noJsdom }, () => {
  const w = boot();
  const days = [
    { startAt: '09:00', mode: 'car', spots: [S('프라도', 40.41, { stayMin: 120 }), S('저녁 예약', 40.42, { bookAt: '19:30', stayMin: 90 })] },
    { spots: [S('레티로 공원', 40.415, { stayMin: 90 })] }
  ];
  withAdaptTrip(w, days, { today: '2026-08-27' });   // 여행 시작(9/1) 닷새 전
  w.document.getElementById('travelBtn').click();
  const note = w.document.getElementById('travelPeriodNote');
  assert.equal(note.hidden, false);
  assert.match(note.textContent, /여행 전이에요 · D-5/);
  assert.equal(w.document.getElementById('travelDay').value, '0', '여행 전이면 1일차를 보여 준다');
  const list = w.document.getElementById('travelList');
  assert.ok(!buttonIn(list, '다녀왔어요') && !buttonIn(list, '건너뛰기'), '여행 전에 다녀옴을 표시하지 않는다');
  assert.ok(!/오늘 일정에 넣기/.test(w.document.getElementById('travelSuggest').textContent), '오늘 일정에 넣기를 두지 않는다');
  assert.equal(w.document.getElementById('travelListTitle').textContent, '이 날 일정');
  assert.match(w.document.getElementById('travelEnergy').textContent, /이 날 컨디션/);
  assert.ok(!/오늘/.test(w.document.getElementById('travelEnergy').textContent), "'오늘'이라고 말하지 않는다");
  w.eval('buildDayFlow(0)');
  assert.ok(!/이 일정으로 시작/.test(w.document.getElementById('travelPlan').textContent), '하루 제안도 미리보기로만');

  const w2 = boot();
  withAdaptTrip(w2, days, { today: '2026-09-10' });   // 끝난 뒤
  w2.document.getElementById('travelBtn').click();
  assert.match(w2.document.getElementById('travelPeriodNote').textContent, /지난 여행이에요/);
  assert.equal(w2.document.getElementById('travelDay').value, '1', '지난 여행이면 마지막 날');
  assert.ok(!/오늘 일정 완료/.test(w2.document.getElementById('travelNext').textContent));

  const w3 = boot();
  withAdaptTrip(w3, days, { today: '2026-09-01' });
  w3.document.getElementById('travelBtn').click();
  assert.equal(w3.document.getElementById('travelPeriodNote').hidden, true, '여행 중에는 안내가 없다');
  assert.ok(buttonIn(w3.document.getElementById('travelList'), '다녀왔어요'));
  w.close(); w2.close(); w3.close();
});

test('통합: 여행 전 미리보기는 같은 장소를 현재·다음에 두 번 두지 않고, 메모를 사실 줄에 섞지 않는다', { skip: noJsdom }, () => {
  // 2026-10-02 UX 검토: 샘플 Day 1이 '시작 장소'와 '다음 장소' 둘 다 공항이었고, 메모 "07:00 도착"이
  // "09:00 도착 예상" 바로 아래에 사실처럼 붙었고, 다음 칸은 "이동 정보 계산 중"에서 멈췄다.
  const w = boot();
  withAdaptTrip(w, [
    { startAt: '09:00', mode: 'car', spots: [S('공항', 40.47, { desc: '07:00 도착', stayMin: undefined }), S('광장', 40.416, { stayMin: 45 }), S('경기장', 40.436)] },
    { spots: [S('미술관', 40.414)] }
  ], { today: '2026-08-01', now: 14 * 60 });
  w.document.getElementById('travelBtn').click();
  const cur = w.document.getElementById('travelCurrent'), next = w.document.getElementById('travelNext');
  assert.match(cur.textContent, /이 날 첫 장소/);
  assert.match(cur.textContent, /공항/);
  assert.match(next.textContent, /광장/, '다음은 첫 장소의 뒤다');
  assert.ok(!/공항/.test(next.textContent), '같은 장소를 두 번 두지 않는다');
  assert.ok(!cur.querySelector('.travelFacts').textContent.includes('07:00'), '메모의 시각은 사실 줄에 없다');
  assert.match(cur.querySelector('.travelMemo').textContent, /메모\s+07:00 도착/, '메모는 메모라고 밝혀 따로 둔다');
  assert.ok(!/계산 중/.test(next.textContent), '경로를 못 받아도 계산 중에 머물지 않는다');
  assert.match(next.textContent, /거리로 추정/, '거리로 낸 추정이라고 말한다');
  const kickers = Array.from(w.document.querySelectorAll('#travelSuggest .sgKicker')).map((k) => k.textContent);
  assert.ok(kickers.every((k) => !/지금 한 곳 더/.test(k)), '여행 전에 "지금"이라고 말하지 않는다');
  assert.ok(!/광장|공항|경기장/.test(Array.from(w.document.querySelectorAll('#travelSuggest .sgTitle')).map((t) => t.textContent).join(',')),
    '그날 일정의 장소를 "한 곳 더"로 권하지 않는다');
  w.close();
});

test('통합: 여행지 시간대를 정했으면 "오늘"은 그 시간대의 날짜다', { skip: noJsdom }, () => {
  const w = boot();
  withAdaptTrip(w, [{ timeZone: 'Europe/Madrid', spots: [] }, { spots: [] }], { today: '2026-09-02', now: 9 * 60 });
  // 기기 날짜는 9/2로 고정했다. 2026-09-01 22:30 UTC는 마드리드 9/2 00:30, 20:30 UTC는 마드리드 9/1 22:30이다
  w.eval('Date.now=()=>Date.UTC(2026,8,1,22,30)');
  assert.deepEqual(w.eval('travelClock()'), { todayISO: '2026-09-02', nowMin: 30 }, '마드리드는 이미 9/2 00:30');
  w.eval('Date.now=()=>Date.UTC(2026,8,1,20,30)');
  assert.deepEqual(w.eval('travelClock()'), { todayISO: '2026-09-01', nowMin: 22 * 60 + 30 }, '기기 날짜(9/2)가 아니라 여행지 날짜');
  w.eval("trip().days[0].timeZone=''");
  assert.deepEqual(w.eval('travelClock()'), { todayISO: '2026-09-02', nowMin: 9 * 60 }, '시간대가 없으면 기기 시계');
  w.close();
});

test('통합: 여행 당일 첫 장소에 닿기 전에는 "출발 전"이고, 위·아래 칸이 같은 곳이 되지 않는다', { skip: noJsdom }, () => {
  // 2026-10-03 UX 검토: 08:53에 열었더니 09:00 도착 예상인 첫 장소가 '현재 장소'이자 '다음 장소'였고,
  // "출발점이 없어 이동을 계산하지 않아요"와 "지금 출발하면 약 7분 여유"가 한 카드에 같이 나왔다.
  const w = boot();
  withAdaptTrip(w, [{ startAt: '09:00', mode: 'transit', spots: [S('센소지', 40.41, { stayMin: 60 }), S('스카이트리', 40.43), S('츠키지', 40.45)] }],
    { today: '2026-09-01', now: 8 * 60 + 53 });
  w.eval('renderTravel(0)');
  const cur = () => w.document.getElementById('travelCurrent').textContent;
  const next = () => w.document.getElementById('travelNext').textContent;
  assert.match(cur(), /출발 전/);
  assert.ok(!/센소지/.test(cur()), '아직 닿지 않은 곳을 지금 있는 곳이라 하지 않는다');
  assert.match(next(), /다음 장소.*센소지/);
  assert.ok(!/여유/.test(next()), '이동을 모르면 여유 시간을 말하지 않는다');
  assert.ok(w.document.querySelector('#travelNext a.travelGo'), '→는 실제로 그곳 지도를 여는 링크다');
  // 09:20 — 센소지에 머무는 중: 아래 칸이 '지금 일정'으로 맡고, 위 칸은 겹치지 않는다
  w.eval('nowMinutes=()=>9*60+20; renderTravel(0)');
  assert.match(next(), /지금 일정.*센소지/);
  assert.ok(!/센소지/.test(cur()));
  // 10:30 — 센소지를 지나왔을 시각이다. 다녀온 표시가 없으니 지나왔다고 단정하지 않고 먼저 묻는다(2026-10-03 3차 검토)
  w.eval('nowMinutes=()=>10*60+30; renderTravel(0)');
  assert.match(cur(), /다녀온 곳을 표시해 주세요.*센소지/);
  assert.ok(!/센소지/.test(next()));
  w.close();
});

test('통합: 필터바 오늘 칩은 여행 기간이 아니면 흐리고, 누르면 왜인지 말한다(여행 중 화면과 같은 판정)', { skip: noJsdom }, () => {
  // 2026-10-03 UX 검토: 비활성 '오늘'이 활성 칩과 똑같이 보이고 눌러도 반응이 없었다 — 이유는 마우스 툴팁에만 있었다
  const w = boot();
  withAdaptTrip(w, [{ spots: [] }, { spots: [] }], { today: '2026-08-27' });
  w.eval('render()');
  const chip = [...w.document.querySelectorAll('#filterbar .chip')].find((b) => b.textContent === '오늘');
  assert.equal(chip.getAttribute('aria-disabled'), 'true');
  assert.ok(chip.classList.contains('off'), '흐리게 보인다');
  assert.equal(chip.getAttribute('title'), null, "이름은 '오늘' 그대로 — 툴팁이 덮지 않는다");
  assert.ok(!chip.classList.contains('active'), '전체 보기일 때 오늘 칩이 켜져 보이지 않는다');
  const day = w.eval('activeDay');
  chip.click();
  assert.equal(w.eval('activeDay'), day, '보는 범위는 바뀌지 않는다');
  assert.match(w.document.getElementById('toast').textContent, /^D-\d+ · \d+\/\d+ \(.\)에 시작해요$/);
  w.eval("todayISO=()=>'2026-09-02'; render()");
  const chip2 = [...w.document.querySelectorAll('#filterbar .chip')].find((b) => b.textContent === '오늘');
  assert.equal(chip2.getAttribute('aria-disabled'), null);
  assert.ok(!chip2.classList.contains('off'));
  w.close();
});

test('통합: 다녀온 곳을 표시하면 상태가 저장되고 "다음 장소"가 그다음으로 넘어간다', { skip: noJsdom }, () => {
  const w = boot();
  withAdaptTrip(w, [{
    startAt: '09:00', mode: 'car',
    spots: [S('첫 곳', 40.41), S('둘째 곳', 40.42), S('셋째 곳', 40.43)]
  }], { now: 9 * 60 + 30 });
  w.eval('renderTravel(0)');
  const first = w.document.querySelectorAll('#travelList .tSpot')[0];
  buttonIn(first, '다녀왔어요').click();
  assert.equal(w.eval("trip().days[0].spots[0].status"), 'COMPLETED');
  assert.ok(w.document.querySelectorAll('#travelList .tSpot')[0].classList.contains('done'), '다녀온 카드는 시각적으로 구분된다');
  assert.match(w.document.getElementById('travelNext').textContent, /둘째 곳/);
  const second = w.document.querySelectorAll('#travelList .tSpot')[1];
  buttonIn(second, '건너뛰기').click();
  assert.equal(w.eval("trip().days[0].spots[1].status"), 'SKIPPED');
  assert.match(w.document.getElementById('travelNext').textContent, /셋째 곳/, '건너뛴 곳은 "다음"이 아니다');
  w.close();
});

test('통합: 지연이 생기면 재구성 미리보기를 보여주고, 수락해야만 일정이 바뀐다', { skip: noJsdom }, () => {
  const w = boot();
  withAdaptTrip(w, [
    {
      startAt: '09:00', mode: 'car',
      spots: [S('Museum', 40.41, { stayMin: 120 }), S('Cafe', 40.44, { opt: true }), S('Park', 40.47, { stayMin: 90, must: true }),
        S('Dinner', 40.50, { bookAt: '13:00', stayMin: 90 })]
    },
    { spots: [] }
  ], { now: 10 * 60 + 30 });   // Museum에 머무는 중 — 남은 일정을 이어 가면 13:00 예약에 늦는다(지나간 시각의 곳은 다시 굴리지 않는다, 2026-10-03)
  w.eval('renderTravel(0)');
  const card = cardsIn(w).filter((c) => c.dataset.type === 'REPLAN')[0];
  assert.ok(card, '지연 상황에서는 재구성 제안이 가장 먼저 온다');
  assert.match(card.textContent, /기존/, '기존 → 제안을 먼저 보여준다');
  assert.match(card.textContent, /Dinner/, '고정 예약은 제안에도 남아 있다');
  assert.deepEqual(w.eval("trip().days[0].spots.map(s=>s.name)"), ['Museum', 'Cafe', 'Park', 'Dinner'], '미리보기 단계에서는 아직 바뀌지 않는다');
  buttonIn(card, '이대로 조정').click();
  const today = w.eval("trip().days[0].spots.map(s=>s.name)");
  assert.ok(today.indexOf('Dinner') >= 0, '고정 예약은 절대 빠지지 않는다');
  assert.ok(today.indexOf('Park') >= 0, 'mustVisit은 보호한다');
  assert.equal(today.indexOf('Cafe'), -1, '(선택) 일정이 먼저 빠진다');
  assert.ok(w.eval("trip().days[1].spots.map(s=>s.name)").indexOf('Cafe') >= 0, '뺀 일정은 버리지 않고 다음 날로 옮긴다');
  w.close();
});

test('통합: 추천도 전날 숙소(dayContext.anchor)를 출발 기준점으로 공유한다', { skip: noJsdom }, () => {
  const w = boot();
  withAdaptTrip(w, [
    { startAt: '09:00', mode: 'car', spots: [S('호텔', 40.40, { stay: true, stayMin: 0 })] },
    { startAt: '09:00', mode: 'car', spots: [S('아침 일정', 40.41)] }
  ], { today: '2026-09-02', now: 8 * 60 });
  const start = w.eval('JSON.stringify(adaptState(1).startLocation)');
  assert.equal(start, JSON.stringify({ lat: 40.40, lng: -3.70 }), '전날 숙소가 오늘의 출발점이다');
  assert.equal(w.eval('adaptState(1).currentDay'), 1);
  assert.equal(w.eval('adaptState(1).live'), true);
  w.close();
});

test('통합: 남은 시간이 없으면 억지 추천 대신 쉬는 선택지를 남긴다', { skip: noJsdom }, () => {
  const w = boot();
  withAdaptTrip(w, [
    { startAt: '09:00', mode: 'car', spots: [S('호텔', 40.40, { stay: true, stayMin: 0 }), S('저녁 예약', 40.41, { bookAt: '19:00', stayMin: 90 })] },
    { spots: [S('먼 산', 41.40, { stayMin: 180 })] }
  ], { now: 18 * 60 + 40 });
  w.eval('renderTravel(0)');
  const host = w.document.getElementById('travelSuggest');
  assert.ok(!/먼 산/.test(host.textContent), '20분 남은 시간에 3시간짜리를 밀어넣지 않는다');
  assert.ok(/쉬|숙소|없습니다/.test(host.textContent), '대신 쉬거나 그대로 두라고 말한다');
  w.close();
});

test('통합: 컨디션을 낮추면 같은 상황에서도 추천이 달라진다', { skip: noJsdom }, () => {
  const w = boot();
  withAdaptTrip(w, [
    { startAt: '09:00', mode: 'car', spots: [S('호텔', 40.40, { stay: true, stayMin: 0 })] },
    { spots: [S('먼 전망대', 40.75, { stayMin: 60 })] }
  ], { now: 10 * 60 });
  w.eval('renderTravel(0)');
  const before = w.eval("_adapt.res.ranked.map(r=>r.title).join('|')");
  w.document.querySelectorAll('#travelEnergy button').forEach((b) => { if (b.textContent === '좀 지쳤어요') b.click(); });
  assert.equal(w.eval('adaptEnergy'), 'LOW');
  const after = w.eval("_adapt.res.ranked.map(r=>r.title).join('|')");
  assert.notEqual(before, after, '컨디션이 추천 순서에 반영된다');
  assert.match(w.localStorage.getItem('tripcanvas_suggest_v1') || '', /LOW/);
  w.close();
});

// ── 자연어 요청 · 하루 flow · 출발 안내 ──

test('통합: "오늘 좀 피곤해서 많이 걷기 싫어"가 추천 범위를 실제로 좁힌다', { skip: noJsdom }, () => {
  const w = boot();
  withAdaptTrip(w, [
    { startAt: '09:00', mode: 'car', spots: [S('숙소', 40.40, { stay: true, stayMin: 0 }), S('저녁 예약', 40.41, { bookAt: '19:00', stayMin: 90 })] },
    { spots: [S('가까운 골목', 40.405), S('건너편 언덕', 40.75)] }
  ], { now: 13 * 60 });
  w.eval('renderTravel(0)');
  assert.ok(w.eval('_adapt.res.ranked.map(r=>r.title).join(",")').includes('건너편 언덕'), '기본에서는 후보로 남는다');

  w.document.getElementById('travelIntent').value = '오늘 좀 피곤해서 많이 걷기 싫어';
  w.document.getElementById('travelIntentApply').click();
  assert.equal(w.eval('adaptEnergy'), 'LOW');
  assert.equal(w.eval('adaptPrefs.maxTravelMin'), 20);
  assert.equal(w.eval('adaptPrefs.walkAverse'), true);
  const echo = w.document.getElementById('travelIntentEcho');
  assert.match(echo.textContent, /이렇게 이해했어요/, '무엇으로 알아들었는지 되돌려 말한다');
  const ranked = w.eval('_adapt.res.ranked.map(r=>r.title).join(",")');
  assert.ok(ranked.includes('가까운 골목'), '가까운 곳은 남는다');
  assert.ok(!ranked.includes('건너편 언덕'), '많이 걷기 싫다고 하면 먼 곳은 후보에서 빠진다');
  assert.match(w.localStorage.getItem('tripcanvas_suggest_v1') || '', /maxTravelMin/, '선호는 기기에 남는다');
  w.close();
});

test('통합: 못 알아들은 문장은 알아들은 척하지 않는다', { skip: noJsdom }, () => {
  const w = boot();
  withAdaptTrip(w, [{ startAt: '09:00', mode: 'car', spots: [S('A', 40.41)] }], { now: 10 * 60 });
  w.eval('renderTravel(0)');
  w.document.getElementById('travelIntent').value = '음 글쎄';
  w.document.getElementById('travelIntentApply').click();
  const echo = w.document.getElementById('travelIntentEcho');
  assert.match(echo.textContent, /못 알아들었어요/);
  assert.ok(echo.classList.contains('miss'));
  assert.deepEqual(w.eval('JSON.stringify(adaptPrefs)'), '{}', '못 알아들었으면 조건을 만들어내지 않는다');
  w.close();
});

test('통합: 하루 flow를 미리보기로 만들고, 수락해야만 일정에 들어간다', { skip: noJsdom }, () => {
  const w = boot();
  withAdaptTrip(w, [
    { startAt: '09:00', mode: 'car', spots: [S('숙소', 40.40, { stay: true, stayMin: 0 }), S('저녁 예약', 40.41, { bookAt: '19:00', stayMin: 90 })] },
    { spots: [S('공원', 40.405, { stayMin: 90 }), S('미술관', 40.407, { stayMin: 120 })] }
  ], { now: 13 * 60 });
  w.eval('renderTravel(0)');
  const flowBtn = Array.from(w.document.querySelectorAll('#travelEnergy button')).filter((b) => /빈 시간 채우기|오늘 하루 추천받기/.test(b.textContent))[0];
  assert.ok(flowBtn, '하루 flow 버튼이 있다');
  flowBtn.click();

  const card = w.document.querySelector('#travelPlan .sgCard');
  assert.ok(card, '미리보기 카드가 뜬다');
  assert.match(card.textContent, /저녁 예약/, '고정 예약은 흐름에 그대로 남는다');
  assert.ok(card.querySelectorAll('.sgFlowRow').length >= 2);
  assert.match(card.textContent, /오후|점심|저녁/, '시간대 라벨로 하루를 나눈다');
  assert.deepEqual(w.eval('trip().days[1].spots.map(s=>s.name)'), ['공원', '미술관'], '미리보기 단계에서는 아직 옮기지 않는다');

  buttonIn(card, '이 일정으로 시작').click();
  const today = w.eval('trip().days[0].spots.map(s=>s.name)');
  assert.equal(today[0], '숙소');
  assert.equal(today[today.length - 1], '저녁 예약', '고정 예약은 여전히 마지막이다');
  assert.ok(today.indexOf('공원') > 0 && today.indexOf('미술관') > 0, '제안이 그 사이에 들어간다');
  assert.equal(w.eval('trip().days[1].spots.length'), 0, '가져온 날에서는 빠진다');
  assert.equal(w.eval('_dayFlow'), null, '수락하면 미리보기는 닫힌다');
  w.close();
});

test('통합: 하루 flow의 "다른 제안"은 방금 본 후보를 빼고 다시 만든다', { skip: noJsdom }, () => {
  const w = boot();
  withAdaptTrip(w, [
    { startAt: '09:00', mode: 'car', spots: [S('숙소', 40.40, { stay: true, stayMin: 0 }), S('저녁 예약', 40.41, { bookAt: '19:00', stayMin: 90 })] },
    { spots: [S('공원', 40.405, { stayMin: 240 }), S('미술관', 40.407, { stayMin: 240 })] }
  ], { now: 13 * 60 });
  w.eval('renderTravel(0)');
  Array.from(w.document.querySelectorAll('#travelEnergy button')).filter((b) => /빈 시간 채우기|오늘 하루 추천받기/.test(b.textContent))[0].click();
  const first = w.eval("_dayFlow.picks.map(p=>p.title).join(',')");
  assert.ok(first.length > 0);
  buttonIn(w.document.querySelector('#travelPlan .sgCard'), '다른 제안').click();
  const second = w.eval("_dayFlow.picks.map(p=>p.title).join(',')");
  assert.notEqual(first, second, '같은 후보를 다시 내밀지 않는다');
  assert.equal(w.eval('trip().days[1].spots.length'), 2, '데이터는 그대로다');
  w.close();
});

test('통합: 다음 장소에 "언제 나서면 되는지"를 함께 알려준다', { skip: noJsdom }, () => {
  const w = boot();
  withAdaptTrip(w, [{
    startAt: '09:00', mode: 'car',
    spots: [S('숙소', 40.40, { stay: true, stayMin: 0 }), S('저녁 예약', 40.41, { bookAt: '19:00', stayMin: 90 })]
  }], { now: 17 * 60 });
  w.eval('renderTravel(0)');
  const dep = w.document.querySelector('#travelNext .travelDepart');
  assert.ok(dep, '출발 안내가 붙는다');
  assert.match(dep.textContent, /출발/);
  w.eval('nowMinutes=()=>18*60+59; renderTravel(0)');
  const late = w.document.querySelector('#travelNext .travelDepart');
  assert.ok(late.classList.contains('late'), '이미 늦었으면 그렇게 말한다');
  assert.match(late.textContent, /늦어요/);
  // 예약 시각이 지나 그 자리에 있을 시간이면 '떠날 곳'이 아니다 — 머무는 곳에 "지금 출발해도 늦어요"라고 하지 않는다(2026-10-03)
  w.eval('nowMinutes=()=>19*60+30; renderTravel(0)');
  const here = w.document.querySelector('#travelNext .travelDepart');
  assert.ok(!here || !/늦어요/.test(here.textContent), here && here.textContent);
  w.close();
});

// ── 함께하기 (협업) 배선 ──
// 접근 제어는 DB가 하지만, 화면이 서버가 거절할 요청을 만들지 않는지 · 권한 오류가 재시도 루프에 빠지지 않는지는 여기서 본다.

test('통합: 보기 권한(VIEWER) 여행에서는 편집 진입점이 막히고 배지·안내가 뜬다', { skip: noJsdom }, () => {
  const w = boot();
  withTrip(w, `[{title:'',drive:'',note:'',spots:[{name:'A',city:'S',lat:37.5,lng:127}]}]`);
  w.eval(`user={id:'u1',email:'me@example.com'}; tripRoles={__it__:{role:'VIEWER',count:3,owner:false}}; render();`);
  assert.equal(w.eval(`readOnly()`), true);
  assert.equal(w.eval(`myRole()`), 'VIEWER');
  assert.equal(w.document.body.classList.contains('roleViewer'), true, '편집 도구를 감추는 body 클래스');
  assert.equal(w.document.getElementById('roleBar').style.display, 'flex', '보기 권한 안내 바');
  assert.equal(w.document.getElementById('membersBtn').hidden, false);
  assert.equal(w.document.getElementById('membersCount').textContent, '3');
  // 편집 진입점: 모달이 열리지 않는다
  w.eval(`openSpotModal(0,-1)`);
  assert.equal(w.document.getElementById('spotModalBg').classList.contains('show'), false);
  w.eval(`openDayModal(0)`);
  assert.equal(w.document.getElementById('dayModalBg').classList.contains('show'), false);
  const before = w.eval(`JSON.stringify(trip().days[0].spots)`);
  w.eval(`window.confirm=()=>true; deleteSpot(0,0); copySpot(0,0); setDayMode(0,'walk'); setLegMode(0,0,'taxi'); openDayModePicker(0);`);
  assert.equal(w.document.getElementById('modePicker').open, false, '보기 권한에는 수단 선택을 열지 않는다');
  assert.equal(w.eval(`JSON.stringify(trip().days[0].spots)`), before, '장소가 지워지거나 복사되지 않는다');
  assert.equal(w.eval(`trip().days[0].mode||'car'`), 'car');
  w.close();
});

test('통합: 편집자(EDITOR)·로그아웃·로컬 전용 여행은 예전과 똑같이 편집된다(§95)', { skip: noJsdom }, () => {
  const w = boot();
  withTrip(w, `[{title:'',drive:'',note:'',spots:[]}]`);
  assert.equal(w.eval(`readOnly()`), false, '로그아웃: 소유자');
  w.eval(`user={id:'u1'}; tripRoles={};`);
  assert.equal(w.eval(`readOnly()`), false, '로그인했지만 역할 정보 없음(로컬 전용): 소유자');
  w.eval(`tripRoles={__it__:{role:'EDITOR',count:2,owner:false}}; render();`);
  assert.equal(w.eval(`readOnly()`), false);
  assert.equal(w.document.body.classList.contains('roleViewer'), false);
  w.eval(`openSpotModal(0,-1)`);
  assert.equal(w.document.getElementById('spotModalBg').classList.contains('show'), true, '편집자는 장소를 추가할 수 있다');
  w.close();
});

// 여행 모드·버전 이력도 편집 진입점이다. 보기 권한이 누르면 로컬만 바뀌고(올리지는 않는다) 다음 당겨오기 때
// 지문이 어긋나 의미 없는 충돌 모달이 떴고, 거기서 '이 기기 것 유지'를 고르면 403이었다.
test('통합: 보기 권한은 여행 모드·버전 이력에서도 일정을 바꾸지 못하고, 바꾸는 버튼도 없다', { skip: noJsdom }, async () => {
  const w = boot();
  withAdaptTrip(w, [
    { startAt: '09:00', mode: 'car', spots: [S('프라도', 40.41, { stayMin: 120 }), S('저녁 예약', 40.42, { bookAt: '19:30', stayMin: 90 })] },
    { spots: [S('레티로 공원', 40.415, { stayMin: 90 })] }
  ]);
  w.eval(`user={id:'u1'}; sb={}; tripRoles={__ad__:{role:'VIEWER',count:3,owner:false}};`);
  const before = w.eval('JSON.stringify(trip())');
  w.document.getElementById('travelBtn').click();
  const list = w.document.getElementById('travelList');
  assert.ok(!buttonIn(list, '다녀왔어요') && !buttonIn(list, '건너뛰기'), '다녀옴·건너뜀을 표시하는 버튼이 없다');
  const sgText = Array.from(w.document.querySelectorAll('#travelSuggest button')).map(b => b.textContent).join('|');
  assert.ok(cardsIn(w).length >= 1, '제안 자체는 보인다 — 의견을 보는 것은 막지 않는다');
  assert.ok(!/옮기기|오늘 일정에 넣기|이대로 조정|직접 수정|다녀왔어요|식사 장소 추가/.test(sgText), `일정을 바꾸는 제안 버튼이 없다: ${sgText}`);
  w.eval('buildDayFlow(0)');
  assert.ok(!/이 일정으로 시작/.test(w.document.getElementById('travelPlan').textContent), '하루 제안은 미리보기로만');
  assert.ok(w.eval(`_dayFlow.blocks.some(b=>b.kind==='SUGGESTED'&&b.pick&&b.pick.fromDay!=null)`), '수락하면 옮겨질 제안이 있는 상황이다');

  // 이미 그려진 버튼·남은 핸들러로 직접 불러도 막힌다
  w.eval(`setSpotStatus(0,0,'COMPLETED');
    applyReplan({type:'REPLAN',key:'r1',action:{drop:['d0s0']}},0);
    acceptMove({type:'NEXT_ACTIVITY',key:'m1',title:'레티로 공원'},0,{fromDay:1,si:0});
    applyDayFlow(0);`);
  assert.equal(w.eval('JSON.stringify(trip())'), before, '여행 문서가 그대로다');
  assert.equal(w.eval('histStack.length'), 0, '저장도 일어나지 않았다');

  // 위 장면에 없는 갈래도 직접 그려 본다 — 재구성 제안(REPLAN)과 이미 다녀온 장소의 '되돌리기'
  const drawn = () => ({
    replan: w.eval(`sgPrimaryButtons({type:'REPLAN',key:'r0',action:{drop:['d0s0']}},0).map(b=>b.textContent).join('|')`),
    done: w.eval(`Array.from(spotStatusRow(0,0,{status:'COMPLETED'},false).querySelectorAll('button')).map(b=>b.textContent).join('|')`)
  });
  assert.deepEqual(drawn(), { replan: '', done: '' }, '보기 권한에는 조정·직접 수정·되돌리기 버튼이 없다');
  w.eval(`tripRoles.__ad__.role='EDITOR'`);
  assert.deepEqual(drawn(), { replan: '이대로 조정|직접 수정', done: '되돌리기' }, '편집자에게는 같은 자리에 버튼이 있다 — 위 확인이 헛돌지 않는다');
  w.eval(`tripRoles.__ad__.role='VIEWER'`);

  // 버전 이력: 목록은 보이되 복원 버튼은 없다
  w.eval(`TC_API.snapshots.list=async()=>({data:[{id:1,created_at:'2026-09-01T10:00:00Z'}],error:null});
    TC_API.snapshots.load=async()=>({data:{data:JSON.parse(JSON.stringify(trip()))},error:null});`);
  await w.eval('loadSnapList()');
  const snap = w.document.getElementById('snapList');
  assert.equal(snap.querySelectorAll('.snapRow').length, 1);
  assert.ok(!buttonIn(snap, '복원'), '보기 권한에는 복원 버튼이 없다');

  // 편집자일 때 그려 둔 복원 버튼을, 보기 권한으로 바뀐 뒤 눌러도 바뀌지 않는다
  w.eval(`tripRoles.__ad__.role='EDITOR'; window.confirm=()=>true;
    TC_API.snapshots.load=async()=>({data:{data:Object.assign(JSON.parse(JSON.stringify(trip())),{name:'옛 이름'})},error:null});`);
  await w.eval('loadSnapList()');
  const restore = buttonIn(snap, '복원');
  assert.ok(restore, '편집자에게는 복원 버튼이 있다');
  w.eval(`tripRoles.__ad__.role='VIEWER'`);
  await restore.onclick();
  assert.equal(w.eval('trip().name'), '적응 여행', '보기 권한으로 바뀐 뒤에는 복원되지 않는다');
  w.close();
});

// 색상 기준(colorBy)은 여행 문서에 저장된다 — 보기 권한이 바꾸면 로컬만 달라져 다음 당겨오기가 헛충돌을 띄우고,
// 거기서 '이 기기 것 유지'를 고르면 업로드가 막혀 충돌에 갇혔다(일행의 변경을 더 받지 못한다).
test('통합: 보기 권한은 색상 기준(여행 문서)을 바꾸지 못하고, 그 버튼도 없다', { skip: noJsdom }, () => {
  const w = boot();
  withTrip(w, `[{title:'',drive:'',note:'',spots:[]}]`);
  w.eval(`user={id:'u1'}; tripRoles={__it__:{role:'VIEWER',count:3,owner:false}}; render();`);
  assert.equal(w.document.getElementById('colorModeBtn'), null, '보기 권한에는 색상 기준 버튼이 없다');
  assert.ok(w.document.getElementById('playBtn'), '경로 재생(지도 위)은 보기 권한에도 있다');
  // 편집자일 때 그려 둔 버튼을, 보기 권한으로 바뀐 뒤 눌러도 바뀌지 않는다
  w.eval(`tripRoles.__it__.role='EDITOR'; render(); histStack.length=0;`);
  const btn = w.document.getElementById('colorModeBtn');
  assert.ok(btn, '편집자에게는 버튼이 있다');
  const before = w.eval('JSON.stringify(trip())');
  w.eval(`tripRoles.__it__.role='VIEWER'`);
  btn.click();
  assert.equal(w.eval('JSON.stringify(trip())'), before, '여행 문서가 그대로다');
  assert.equal(w.eval('histStack.length'), 0);
  // 편집자는 예전처럼 바꾼다
  w.eval(`tripRoles.__it__.role='EDITOR'`);
  btn.click();
  assert.equal(w.eval('trip().colorBy'), 'city');
  w.close();
});

test('통합: 보기 권한 여행은 클라우드에 올리지 않고, 권한 오류(42501)는 재시도 없이 멈춘다', { skip: noJsdom }, async () => {
  const w = boot();
  let calls = 0;
  w.eval(`user={id:'u1'}; tripRoles={v1:{role:'VIEWER',count:2,owner:false}};`);
  w.sb = { rpc: async () => { calls++; return { data: null, error: { code: '42501', message: 'TRIP_FORBIDDEN' } }; } };
  w.SYNC_SAVE = async () => { calls++; throw Object.assign(new Error('TRIP_FORBIDDEN'), { code: '42501', status: 403 }); };
  w.eval(`sb=window.sb; TC_API.rpc=window.sb.rpc; TC_API.sync.save=window.SYNC_SAVE`);
  await w.eval(`syncTripCloud({id:'v1',name:'V',days:[{spots:[]}]})`);
  assert.equal(calls, 0, '보기 권한은 서버에 요청 자체를 보내지 않는다');
  // 편집자였는데 서버가 거절(나갔거나 내보내진 경우) → forbidden으로 멈추고 재시도 타이머를 걸지 않는다
  w.eval(`tripRoles={e1:{role:'EDITOR',count:2,owner:false}};`);
  await w.eval(`syncTripCloud({id:'e1',name:'E',days:[{spots:[]}]})`);
  assert.equal(calls, 1);
  assert.equal(w.eval(`syncMeta.e1.status`), 'forbidden');
  assert.equal(w.eval(`cloudRetryT`), null, '재시도 타이머 없음');
  await w.eval(`syncTripCloud({id:'e1',name:'E',days:[{spots:[]}]})`);
  assert.equal(calls, 1, 'forbidden 상태에서는 다시 요청하지 않는다');
  // 역할이 편집 가능으로 확인되면 다시 dirty (역할은 이제 GET /api/v1/me가 준다)
  w.TC_API.me = async () => ({
    data: { trips: [{ id: 'e1', role: 'EDITOR', memberCount: 2, owner: false, supabaseTripId: 'row-e1' }], realtime: { provider: 'SUPABASE', url: null } },
    error: null
  });
  await w.eval(`refreshTripRoles()`);
  assert.equal(w.eval(`syncMeta.e1.status`), 'dirty');
  w.close();
});

test('통합: 초대 링크(#join=)로 열면 여행 본문 없이 미리보기만 받아 참여 모달을 띄운다', { skip: noJsdom }, async () => {
  const w = boot();
  const token = 'T'.repeat(32);
  const rpc = [];
  w.sb = { rpc: async (name, args) => { rpc.push([name, args]); return { data: [{ valid: true, reason: 'OK', trip_name: '스페인 여행', start_date: '2026-10-25', day_count: 14, role: 'EDITOR', already_member: false }], error: null }; } };
  w.eval(`sb=window.sb; TC_API.rpc=window.sb.rpc; user=null;`);
  await w.eval(`startJoin(${JSON.stringify(token)})`);
  assert.deepEqual(rpc[0], ['invite_preview', { p_token: token }]);
  assert.equal(w.document.getElementById('joinModalBg').classList.contains('show'), true);
  assert.equal(w.document.getElementById('joinTripName').textContent, '스페인 여행');
  assert.match(w.document.getElementById('joinTripMeta').textContent, /10\/25 ~ 11\/7 · 14일/);
  assert.match(w.document.getElementById('joinTripMeta').textContent, /편집 권한/);
  assert.equal(w.document.getElementById('joinAccept').textContent, '로그인하고 참여하기', '로그인 전에는 먼저 로그인');
  assert.equal(w.eval(`store.trips.some(t=>t.name==='스페인 여행')`), false, '참여 전에는 여행이 내려오지 않는다');
  // 로그인하면 버튼이 참여로 바뀐다. 이름은 이메일에서 채우지 않는다 — 이메일 앞부분이 일행에게 보이면 안 된다
  w.eval(`user={id:'u2',email:'younghee@example.com'}`);
  await w.eval(`completePendingJoin()`);
  assert.equal(w.document.getElementById('joinAccept').textContent, '여행 참여하기');
  assert.equal(w.document.getElementById('joinName').value, '', '비워 두면 서버의 기본 이름으로 보인다');
  assert.match(w.document.getElementById('joinName').placeholder, /비워 두면/);
  w.close();
});

test('통합: 같이 짜기를 열면 미반영 문서를 먼저 저장한 뒤 당겨온다', { skip: noJsdom }, async () => {
  const w = boot();
  try {
    withTrip(w, '[{"title":"","spots":[]}]');
    w.eval(`user={id:'u1'}; sb={}; trip().name='미반영 편집';
      syncMeta.__it__={revision:1,status:'dirty',hash:'',op:''};
      tripRoles.__it__={role:'OWNER',count:2}; renderMembers=async()=>{}; cloudSnapshot=()=>{};`);
    let finishSave, sent, pulls=0;
    w.TC_API.sync.save=async(id,data)=>{ sent=data; return new Promise(resolve=>{ finishSave=resolve; }); };
    w.TC_API.sync.get=async()=>{ pulls++; return {data:{revision:2,data:sent,deleted_at:null},error:null}; };
    w.eval('openMembers()');
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(sent.name,'미반영 편집');
    assert.equal(pulls,0,'저장이 끝나기 전에는 당겨오지 않는다');
    finishSave({applied:true,conflict:false,revision:2,data:sent});
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(pulls,1);
    assert.equal(w.eval('trip().name'),'미반영 편집');
    assert.equal(w.eval('syncMeta.__it__.status'),'clean');
  } finally { w.close(); }
});

test('통합: 같이 짜기 저장 실패·충돌 또는 계정 전환 뒤에는 당겨오지 않는다', { skip: noJsdom }, async () => {
  for (const outcome of ['error','conflict','account']) {
    const w=boot();
    try {
      withTrip(w, '[{"title":"","spots":[]}]');
      w.eval(`user={id:'u1'}; sb={}; trip().name='로컬 보존';
        syncMeta.__it__={revision:1,status:'dirty',hash:'',op:''};
        tripRoles.__it__={role:'OWNER',count:2}; renderMembers=async()=>{}; cloudSnapshot=()=>{};`);
      let pulls=0, finishSave;
      w.TC_API.sync.get=async()=>{ pulls++; return {data:null,error:null}; };
      w.TC_API.sync.save=async()=>{
        if(outcome==='error') throw new Error('offline');
        if(outcome==='conflict') return {conflict:true,revision:2,data:{id:'__it__',name:'다른 편집',start:'2026-08-01',days:[{spots:[]}]}};
        return new Promise(resolve=>{ finishSave=resolve; });
      };
      w.eval('openMembers()');
      await new Promise(resolve=>setImmediate(resolve));
      if(outcome==='account') {
        w.eval(`user={id:'u2'}; syncAccountEpoch++;`);
        finishSave({applied:true,conflict:false,revision:2});
        await new Promise(resolve=>setImmediate(resolve));
      }
      assert.equal(pulls,0,outcome);
      assert.equal(w.eval('trip().name'),'로컬 보존',outcome);
    } finally { w.close(); }
  }
});

test('통합: 같이 짜기 화면은 초대가 긴 취향 양식보다 위에 있다(첫 화면에 보이게)', { skip: noJsdom }, () => {
  const w = boot();
  const inv = w.document.getElementById('inviteSection'), pref = w.document.getElementById('prefSection');
  assert.ok(inv.compareDocumentPosition(pref) & w.Node.DOCUMENT_POSITION_FOLLOWING, '초대가 먼저');
  const members = w.document.getElementById('membersList');
  assert.ok(inv.compareDocumentPosition(members) & w.Node.DOCUMENT_POSITION_FOLLOWING, '멤버 목록보다도 먼저');
  w.close();
});

test('통합: 로그인이 필요한 기능은 이유를 로그인 모달 안에 남기고, 로그인하면 그 기능을 이어서 연다', { skip: noJsdom }, () => {
  const w = boot();
  withTrip(w, '[{"title":"","spots":[]}]');   // 샘플은 같이 짤 수 없어 로그인을 묻지 않는다(ux3:share 절) — 내 여행으로 본다
  w.eval(`user=null; sb={}; pullTrip=async()=>{}; renderMembers=async()=>{};`);
  w.eval('openMembers()');
  const bg = w.document.getElementById('authModalBg');
  assert.equal(bg.classList.contains('show'), true, '로그인 모달이 뜬다');
  const reason = w.document.getElementById('authReason');
  assert.equal(reason.hidden, false);
  assert.match(reason.textContent, /같이 짜기는 로그인이 필요해요/, '이유가 모달 안에 남는다(토스트처럼 사라지지 않는다)');
  assert.equal(w.document.getElementById('membersModalBg').classList.contains('show'), false);
  w.eval(`user={id:'u1',email:'me@example.com'}; runAuthResume();`);
  assert.equal(w.document.getElementById('membersModalBg').classList.contains('show'), true, '로그인하면 같이 짜기로 돌아온다');
  w.eval('runAuthResume()');   // 두 번째 알림(로그인 버튼 + onChange)이 와도 한 번만 연다
  assert.equal(w.eval('authResume'), null);

  // 그냥 로그인 버튼으로 열면 이유가 없다
  w.eval(`user=null; document.getElementById('authModalBg').classList.remove('show'); document.getElementById('authBtn').click();`);
  assert.equal(w.document.getElementById('authReason').hidden, true);
  // 취소하면 기다리던 기능도 잊는다
  w.eval(`openCandidates(); document.getElementById('authCancel').click();`);
  assert.equal(w.eval('authResume'), null);
  w.close();
});

test('통합: 소셜 로그인으로 페이지를 떠났다 와도 기다리던 기능을 이어서 연다(이름만 탭 저장소에)', { skip: noJsdom }, () => {
  const w = boot();
  withTrip(w, '[{"title":"","spots":[]}]');   // 샘플은 같이 짤 수 없어 로그인을 묻지 않는다(ux3:share 절) — 내 여행으로 본다
  w.eval(`user=null; sb={}; pullTrip=async()=>{}; renderMembers=async()=>{}; TC_AUTH.socialProviders=()=>['google']; TC_AUTH.startSocial=async()=>{};`);
  w.eval('openMembers()');
  w.document.querySelector('#authSocial button').click();
  assert.equal(w.sessionStorage.getItem('tripcanvas_auth_resume_v1'), 'members', '떠나기 전에 이름을 남긴다');
  // 돌아온 페이지 — 메모리의 함수는 없다
  w.eval(`authResume=null; document.getElementById('authModalBg').classList.remove('show'); user={id:'u1',email:'me@example.com'}; runAuthResume();`);
  assert.equal(w.document.getElementById('membersModalBg').classList.contains('show'), true, '저장된 이름으로 같이 짜기를 연다');
  assert.equal(w.sessionStorage.getItem('tripcanvas_auth_resume_v1'), null, '읽으면 지운다 — 다음 로그인에 다시 열리지 않는다');
  // 모르는 이름은 아무것도 열지 않는다
  w.sessionStorage.setItem('tripcanvas_auth_resume_v1', 'javascript:alert(1)');
  w.eval('runAuthResume()');
  assert.equal(w.sessionStorage.getItem('tripcanvas_auth_resume_v1'), null);
  w.close();
});

// 서버는 재설정과 함께 그 계정의 세션을 전부 지운다(revokeSessionsOnPasswordReset). 로그인된 탭에서 메일 링크를 열면
// 들고 있던 토큰은 죽었다 — 전에는 로그인 버튼을 눌러 '로그아웃할까요?'가 떴고, 취소하면 죽은 토큰으로 로그인한 척했다.
test('통합: 로그인된 탭에서 비밀번호를 재설정하면 로그아웃되고 로그인 모달이 열린다', { skip: noJsdom }, async () => {
  const w = boot();
  await new Promise(r=>setTimeout(r,0));   // 부팅의 resolveProvider(네트워크 차단 → 실패)가 끝난 뒤에 제공자를 정한다
  const calls = [];
  w.__fakeFetch = async (url) => { calls.push(String(url)); return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({}) }; };
  w.eval(`TC_AUTH.use('TRIPCANVAS'); TC_AUTH.configure({fetchImpl: window.__fakeFetch});
    localStorage.setItem(TC_AUTH.TOKEN_KEY, 'tok-1'); user={id:'u1',email:'me@example.com'};
    window.confirm=()=>{ throw new Error('묻지 않아야 한다'); };
    pendingResetToken='reset-1'; document.getElementById('resetPass').value='newpw123456';`);
  await w.eval(`document.getElementById('resetSubmit').onclick()`);
  assert.ok(calls.some(u => u.endsWith('/api/auth/reset-password')));
  assert.equal(w.eval('user'), null, '죽은 세션으로 로그인한 척하지 않는다');
  assert.equal(w.localStorage.getItem('tripcanvas_auth_v1'), null);
  assert.equal(w.document.getElementById('resetModalBg').classList.contains('show'), false);
  assert.equal(w.document.getElementById('authModalBg').classList.contains('show'), true, '바로 로그인 모달이 열린다');
  assert.equal(w.document.getElementById('authBtn').textContent, '로그인');
  w.close();
});

test('통합: 만료·취소된 초대는 참여 버튼 없이 이유를 보여준다', { skip: noJsdom }, async () => {
  const w = boot();
  w.sb = { rpc: async () => ({ data: [{ valid: false, reason: 'EXPIRED', trip_name: '스페인 여행', role: 'VIEWER' }], error: null }) };
  w.eval(`sb=window.sb; TC_API.rpc=window.sb.rpc; user={id:'u2',email:'a@b.c'};`);
  await w.eval(`startJoin('${'X'.repeat(24)}')`);
  assert.equal(w.document.getElementById('joinAccept').style.display, 'none');
  assert.match(w.document.getElementById('joinHint').textContent, /만료/);
  w.close();
});

test('통합: 형식이 어긋난 #join= 해시는 서버에 보내지 않는다', { skip: noJsdom }, () => {
  assert.equal(require('../collab.js').parseJoinHash('#join=<script>'), null);
  assert.equal(require('../collab.js').parseJoinHash('#join=' + 'a'.repeat(200)), null);
});

test('통합: 공유받은 여행의 "삭제"는 나가기가 되고 주최자만 삭제한다', { skip: noJsdom }, async () => {
  const w = boot();
  withTrip(w, `[{title:'',drive:'',note:'',spots:[]}]`);
  const rpc = [];
  w.sb = { rpc: async (name, args) => { rpc.push([name, args]); return { data: true, error: null }; } };
  w.eval(`sb=window.sb; TC_API.rpc=window.sb.rpc; user={id:'u2'}; tripRoles={__it__:{role:'EDITOR',count:2,owner:false}}; window.confirm=()=>true;`);
  assert.equal(w.eval(`deleteTrip('__it__')`), true);
  await new Promise(r => setTimeout(r, 20));
  assert.deepEqual(rpc[0], ['leave_trip', { p_client_id: '__it__' }], 'tombstone_trip이 아니라 leave_trip');
  assert.equal(w.eval(`store.trips.some(t=>t.id==='__it__')`), false, '이 기기의 사본도 지워진다');
  assert.equal(w.eval(`syncMeta.__it__`), undefined);
  w.close();
});

test('통합: 다른 멤버의 최신본 당겨오기 — 로컬이 깨끗하면 교체, 로컬 편집이 있으면 충돌로', { skip: noJsdom }, async () => {
  const w = boot();
  withTrip(w, `[{title:'',drive:'',note:'',spots:[]}]`);
  const remote = { id: '__it__', name: 'T (영희 편집)', start: '2026-08-01', days: [{ title: '', drive: '', note: '', spots: [] }] };
  w.sb = {};
  w.SYNC_LIST = async () => ({ data: [{ client_id: '__it__', data: remote, revision: 5, deleted_at: null, updated_at: '' }], error: null });
  w.eval(`sb=window.sb; TC_API.sync.list=window.SYNC_LIST; user={id:'u2'}; tripRoles={__it__:{role:'EDITOR',count:2,owner:false}}; TC_API.sync.get=async(id)=>{const r=await TC_API.sync.list(); return {data:((r&&r.data)||[]).find(x=>x&&x.client_id===id)||null,error:r?r.error:null};};
    syncMeta.__it__={revision:4,status:'clean',op:'',hash:TC_SYNC.hashTrip(trip())};`);
  assert.equal(await w.eval(`pullTrip('__it__',{force:true})`), true);
  assert.equal(w.eval(`trip().name`), 'T (영희 편집)');
  assert.equal(w.eval(`syncMeta.__it__.revision`), 5);
  // 로컬에 미반영 편집이 있는 경우: 덮어쓰지 않고 충돌 카드
  w.eval(`trip().name='내가 바꾼 이름'; syncMeta.__it__={revision:5,status:'clean',op:'',hash:'stale-hash'};`);
  remote.name = 'T (철수 편집)';
  w.SYNC_LIST2 = async () => ({ data: [{ client_id: '__it__', data: remote, revision: 6, deleted_at: null, updated_at: '' }], error: null });
  w.eval(`TC_API.sync.list=window.SYNC_LIST2`);
  assert.equal(await w.eval(`pullTrip('__it__',{force:true})`), true);
  assert.equal(w.eval(`trip().name`), '내가 바꾼 이름', '로컬 편집은 보존된다');
  assert.equal(w.eval(`syncMeta.__it__.status`), 'conflict');
  assert.equal(w.document.getElementById('syncConflictBg').classList.contains('show'), true);
  w.close();
});

// 실시간이 붙은 뒤로 일행의 저장이 400ms 만에 도착한다. 그 사이 내 편집이 아직 디바운스(800ms)에
// 걸려 있으면 pullTrip 눈에는 '미반영 편집'으로 보여 모달이 떴다 — 서버는 아무것도 거절하지 않았는데도.
test('통합: 일행의 변경을 당기기 전에 내 편집부터 올린다 — 헛충돌 모달이 뜨지 않는다', { skip: noJsdom }, async () => {
  const w = boot();
  withTrip(w, `[{title:'',drive:'',note:'',spots:[]}]`);
  const order = [];
  const remote = { id: '__it__', name: 'T', start: '2026-08-01', days: [{ title: '', drive: '', note: '', spots: [] }] };
  w.sb = {};
  w.SYNC_SAVE = async (id, t) => { order.push('save'); remote.name = t.name; return { applied: true, conflict: false, revision: 6, data: null, deleted_at: null }; };
  w.SYNC_LIST = async () => { order.push('list'); return { data: [{ client_id: '__it__', data: remote, revision: 6, deleted_at: null, updated_at: '' }], error: null }; };
  w.eval(`sb=window.sb; user={id:'u1'}; TC_API.sync.save=window.SYNC_SAVE; TC_API.sync.list=window.SYNC_LIST; TC_API.sync.get=async(id)=>{const r=await TC_API.sync.list(); return {data:((r&&r.data)||[]).find(x=>x&&x.client_id===id)||null,error:r?r.error:null};};
    TC_API.rpc=async()=>({data:[],error:null});
    tripRoles={__it__:{role:'EDITOR',count:2,owner:false}};
    syncMeta.__it__={revision:5,status:'clean',op:'',hash:TC_SYNC.hashTrip(trip())};
    trip().name='내가 방금 바꾼 이름';`);   // 아직 안 올라간 편집 — 디바운스 중이다
  w.eval(`onLiveEvent('__it__',{kind:'SCHEDULE_CHANGED',actor_id:'u2'})`);
  await new Promise(r => setTimeout(r, 700));
  assert.deepEqual(order, ['save', 'list'], '당기기 전에 내 것부터 올린다');
  assert.equal(w.document.getElementById('syncConflictBg').classList.contains('show'), false, '서버가 거절하지 않았으면 물어보지 않는다');
  assert.equal(w.eval(`syncMeta.__it__.status`), 'clean');
  assert.equal(w.eval(`trip().name`), '내가 방금 바꾼 이름', '내 편집이 살아 있다');
  w.close();
});

test('통합: 서버가 거절한 진짜 충돌은 그대로 물어본다', { skip: noJsdom }, async () => {
  const w = boot();
  withTrip(w, `[{title:'',drive:'',note:'',spots:[]}]`);
  w.sb = {};
  w.SYNC_SAVE = async () => ({ applied: false, conflict: true, revision: 9, data: { id: '__it__', name: 'T (영희 편집)', days: [{ spots: [] }] }, deleted_at: null });
  w.eval(`sb=window.sb; user={id:'u1'}; TC_API.sync.save=window.SYNC_SAVE;
    TC_API.sync.list=async()=>({data:[],error:null}); TC_API.rpc=async()=>({data:[],error:null}); TC_API.sync.get=async(id)=>{const r=await TC_API.sync.list(); return {data:((r&&r.data)||[]).find(x=>x&&x.client_id===id)||null,error:r?r.error:null};};
    tripRoles={__it__:{role:'EDITOR',count:2,owner:false}};
    syncMeta.__it__={revision:5,status:'clean',op:'',hash:'stale-hash'};`);
  w.eval(`onLiveEvent('__it__',{kind:'SCHEDULE_CHANGED',actor_id:'u2'})`);
  await new Promise(r => setTimeout(r, 700));
  assert.equal(w.eval(`syncMeta.__it__.status`), 'conflict');
  assert.equal(w.document.getElementById('syncConflictBg').classList.contains('show'), true, 'CAS가 거절한 것은 물어볼 값어치가 있다');
  w.close();
});

// 지문(hash)이 비는 상태가 실제로 생긴다 — 삭제 되돌리기(undoDelete)·삭제 뒤 재동기화(finishDelete)·권한 회복(forbidden→dirty).
// 그 상태에서 업로드가 실패한 뒤 편집하고 같이 짜기를 열면(openMembers는 먼저 올리지 않고 당긴다) 원격본이 조용히 덮었다.
test('통합: 지문이 비어 있어도 아직 못 올린 편집은 당겨오기가 덮지 않고 충돌로 묻는다', { skip: noJsdom }, async () => {
  for (const status of ['dirty', 'error', 'new']) {
    const w = boot();
    withTrip(w, `[{title:'',drive:'',note:'',spots:[]}]`);
    const remote = { id: '__it__', name: 'T (영희 편집)', start: '2026-08-01', days: [{ title: '', drive: '', note: '', spots: [] }] };
    w.REMOTE = remote;
    w.eval(`user={id:'u1'}; sb={}; tripRoles={__it__:{role:'EDITOR',count:2,owner:false}};
      TC_API.sync.get=async(id)=>({data:{client_id:id,data:window.REMOTE,revision:5,deleted_at:null,updated_at:''},error:null});
      syncMeta.__it__={revision:${status === 'new' ? 'null' : '4'},status:'${status}',op:'',hash:''};
      trip().name='못 올린 편집';`);
    assert.equal(await w.eval(`pullTrip('__it__',{force:true})`), true);
    assert.equal(w.eval(`trip().name`), '못 올린 편집', `${status}: 로컬 편집이 남는다`);
    assert.equal(w.eval(`syncMeta.__it__.status`), 'conflict');
    assert.equal(w.document.getElementById('syncConflictBg').classList.contains('show'), true);
    w.close();
  }
  // 지문이 비어도 올라간 상태(clean)면 예전처럼 조용히 받는다
  const w = boot();
  withTrip(w, `[{title:'',drive:'',note:'',spots:[]}]`);
  w.REMOTE = { id: '__it__', name: 'T (영희 편집)', start: '2026-08-01', days: [{ title: '', drive: '', note: '', spots: [] }] };
  w.eval(`user={id:'u1'}; sb={}; tripRoles={__it__:{role:'EDITOR',count:2,owner:false}};
    TC_API.sync.get=async(id)=>({data:{client_id:id,data:window.REMOTE,revision:5,deleted_at:null,updated_at:''},error:null});
    syncMeta.__it__={revision:4,status:'clean',op:'',hash:''};`);
  assert.equal(await w.eval(`pullTrip('__it__',{force:true})`), true);
  assert.equal(w.eval(`trip().name`), 'T (영희 편집)');
  assert.equal(w.document.getElementById('syncConflictBg').classList.contains('show'), false);
  w.close();
});

// 데이터는 전부 TC_API(NAS)를 지난다. 그런데 동기화가 Supabase SDK(sb)가 있는지로 막혀 있어서, CDN이 막히면
// 자체 Auth 로그인은 되는데 업로드·당겨오기·초대 미리보기가 조용히 멈추고 '같이 짜기'가 다시 로그인을 요구했다.
test('통합: Supabase SDK가 없어도 로그인했으면 업로드·당겨오기·같이 짜기·초대 미리보기·실시간 반영이 돈다', { skip: noJsdom }, async () => {
  const w = boot();
  assert.equal(w.eval('sb'), null, '부팅에 Supabase SDK가 없다(CDN 차단과 같은 상태)');
  withTrip(w, `[{title:'',drive:'',note:'',spots:[]}]`);
  w.REMOTE = { id: '__it__', name: 'T (영희 편집)', start: '2026-08-01', days: [{ title: '', drive: '', note: '', spots: [] }] };
  w.eval(`user={id:'u1',email:'me@example.com'}; tripRoles={__it__:{role:'EDITOR',count:2,owner:false}};
    window.saves=[]; window.rpcs=[];
    TC_API.sync.save=async(id,t,rev)=>{ window.saves.push(rev); return {applied:true,conflict:false,revision:4,data:null,deleted_at:null}; };
    TC_API.sync.get=async(id)=>({data:{client_id:id,data:window.REMOTE,revision:5,deleted_at:null,updated_at:''},error:null});
    TC_API.rpc=async(name,args)=>{ window.rpcs.push(name); return {data:name==='invite_preview'
      ? {valid:true,reason:'OK',trip_name:'스페인 여행',start_date:'2026-10-25',day_count:14,role:'EDITOR',already_member:false} : [],error:null}; };
    cloudSnapshot=()=>{};`);
  // 업로드
  await w.eval(`syncTripCloud(trip())`);
  assert.equal(w.saves.length, 1, '여행을 올린다');
  assert.equal(w.eval(`syncMeta.__it__.status`), 'clean');
  w.eval('updateSaveState()');
  assert.equal(w.document.getElementById('saveState').textContent, '동기화 완료', '저장 상태도 서버 기준으로 말한다');
  // 당겨오기
  assert.equal(await w.eval(`pullTrip('__it__',{force:true})`), true);
  assert.equal(w.eval(`trip().name`), 'T (영희 편집)');
  // 같이 짜기는 로그인을 다시 묻지 않는다
  w.eval(`openMembers()`);
  assert.equal(w.document.getElementById('authModalBg').classList.contains('show'), false, '다시 로그인을 요구하지 않는다');
  assert.equal(w.document.getElementById('membersModalBg').classList.contains('show'), true);
  // 초대 미리보기
  await w.eval(`startJoin(${JSON.stringify('J'.repeat(32))})`);
  assert.ok(w.rpcs.includes('invite_preview'));
  assert.equal(w.document.getElementById('joinTripName').textContent, '스페인 여행');
  // 실시간 이벤트도 버리지 않는다
  w.eval(`pushLocalFirst=async()=>{}; pullTrip=async(id,opts)=>{ window.__pull=(window.__pull||[]); window.__pull.push(id); return true; };
    onLiveEvent('__it__',{kind:'SCHEDULE_CHANGED',actor_id:'u2'});`);
  await new Promise(r => setTimeout(r, 480));
  assert.deepEqual(Array.from(w.eval('window.__pull||[]')), ['__it__']);
  // 밀린 삭제 재시도·버전 이력도 돈다
  w.eval(`window.tomb=[]; TC_API.sync.tombstone=async(id,rev)=>{ window.tomb.push(id); return {applied:true,conflict:false,revision:(rev||1)+1,data:null,deleted_at:null}; };
    TC_SYNC.beginDelete(syncMeta,'old','op9'); syncMeta.old.revision=2;
    TC_API.snapshots.list=async()=>({data:[{id:1,created_at:'2026-09-01T10:00:00Z'}],error:null});`);
  await w.eval('flushPendingSync()');
  assert.deepEqual(Array.from(w.tomb), ['old'], '밀린 삭제를 보낸다');
  assert.equal(w.eval('syncMeta.old.status'), 'tombstoned');
  await w.eval('loadSnapList()');
  assert.equal(w.document.querySelectorAll('#snapList .snapRow').length, 1, '버전 이력을 읽는다');
  w.close();
});

// 위 행동 테스트는 몇 곳만 sb 없이 돌린다 — 나머지 자리가 옛 조건(`!sb||!user`·`user&&sb`…)으로 돌아가도 잡히게 소스를 본다.
// sb는 레거시 실시간 채널(ensureLiveChannel·closeLive)과 TC_AUTH.configure에만 남는다. 데이터 경로는 cloudReady()다.
test('통합: 데이터 경로의 조건이 Supabase SDK(sb)에 다시 묶이지 않는다', () => {
  const src = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
  const hits = src.match(/!sb\s*\|\||\|\|\s*!sb\b|\bsb\s*&&\s*user\b|\buser\s*&&\s*sb\b/g) || [];
  assert.deepEqual(hits, [], 'app.js에 sb를 로그인 조건으로 보는 자리가 남아 있다 — cloudReady()를 쓴다');
});

// render()가 Sortable 인스턴스를 재생성하므로, 끌고 있는 도중에 다시 그리면 목록이 손가락 아래에서 갈린다
// 실시간이 붙으면 일행이 저장할 때마다 이벤트가 온다. 저장마다 토스트를 띄우면
// "다른 멤버의 변경을 불러왔어요"가 익명으로 반복돼 잔소리가 된다(§51의 정신).
test('통합: 일행의 일정 변경은 토스트가 아니라 조용한 줄과 일자 표시로 알린다', { skip: noJsdom }, async () => {
  const w = boot();
  withTrip(w, `[{title:'D1',drive:'',note:'',spots:[]},{title:'D2',drive:'',note:'',spots:[]},{title:'D3',drive:'',note:'',spots:[]}]`);
  const remote = { id: '__it__', name: 'T', start: '2026-08-01', days: [
    { title: 'D1', drive: '', note: '', spots: [] },
    { title: 'D2', drive: '', note: '', spots: [{ name: '영희가 넣은 곳', city: 'M', desc: '', lat: 40.4, lng: -3.7 }] },
    { title: 'D3', drive: '', note: '', spots: [] }
  ] };
  w.sb = {};
  w.SYNC_LIST = async () => ({ data: [{ client_id: '__it__', data: remote, revision: 6, deleted_at: null, updated_at: '' }], error: null });
  w.RPC = async (name) => ({ data: name === 'list_trip_activity'
    ? [{ id: 9, kind: 'SCHEDULE_CHANGED', actor_label: '영희', mine: false, subject: {}, created_at: '2026-09-06T10:00:00Z' },
       { id: 8, kind: 'SCHEDULE_CHANGED', actor_label: '영희', mine: false, subject: {}, created_at: '2026-09-06T09:59:40Z' }]
    : [], error: null });
  w.eval(`sb=window.sb; user={id:'u1'}; TC_API.sync.list=window.SYNC_LIST; TC_API.rpc=window.RPC; TC_API.sync.get=async(id)=>{const r=await TC_API.sync.list(); return {data:((r&&r.data)||[]).find(x=>x&&x.client_id===id)||null,error:r?r.error:null};};
    tripRoles={__it__:{role:'EDITOR',count:2,owner:false}};
    // 앱은 유입 5개 지점 모두에서 normalizeTrip을 지난다 — 여기서도 같은 모양으로 둔다
    (()=>{ const i=store.trips.findIndex(t=>t.id==='__it__'); store.trips[i]=normalizeTrip(store.trips[i]); })();
    syncMeta.__it__={revision:5,status:'clean',op:'',hash:TC_SYNC.hashTrip(trip())};
    pushLocalFirst=async()=>{};
    activeDay=1;                                     // 1일차를 보는 중 — 바뀐 건 2일차다
    window.__toasts=[]; toast=(m)=>{ window.__toasts.push(m); };`);
  w.eval(`onLiveEvent('__it__',{kind:'SCHEDULE_CHANGED',actor_id:'u2'})`);
  await new Promise(r => setTimeout(r, 700));

  assert.deepEqual(w.eval(`window.__toasts`), [], '저장마다 토스트를 띄우지 않는다');
  const line = w.document.getElementById('livePresence');
  assert.equal(line.hidden, false, '누가 바꿨는지는 조용한 줄로 알린다');
  assert.match(line.textContent, /영희님이/, '"다른 멤버"가 아니라 이름으로 말한다');
  assert.match(line.textContent, /\(2번\)/, '연속 저장은 묶어서 한 줄');

  // 변경은 이미 화면에 반영돼 있고, 안 보고 있던 날에는 표시가 남는다
  assert.equal(w.eval(`trip().days[1].spots.length`), 1);
  const cards = [...w.document.querySelectorAll('.dayCard')];
  assert.equal(cards[1].classList.contains('remoteChanged'), true, '바뀐 날에 표시가 남는다');
  assert.equal(cards[0].classList.contains('remoteChanged'), false, '안 바뀐 날은 그대로');

  cards[1].querySelector('.dayHead').click();        // 열어 보면 읽은 것이다
  assert.equal([...w.document.querySelectorAll('.dayCard')][1].classList.contains('remoteChanged'), false);
  w.close();
});

// ⚠️ 확인 링크가 **실패해도** better-auth는 성공과 같은 해시로 돌려보낸다:
//   성공  https://웹/#verified=1
//   실패  https://웹/?error=INVALID_TOKEN#verified=1
// 쿼리를 안 보면 "확인됐어요"라고 말해 놓고 로그인에서 다시 막힌다(2026-09-06 실제 신고).
test('통합: 확인 링크가 실패하면 성공했다고 말하지 않는다', { skip: noJsdom }, async () => {
  const fail = boot('http://localhost/?error=INVALID_TOKEN#verified=1');
  fail.eval(`window.__asked=null; window.prompt=(m)=>{ window.__asked=m; return null; };
    window.__toasts=[]; toast=(m)=>{ window.__toasts.push(m); };`);
  await new Promise(r => setTimeout(r, 500));

  assert.equal(fail.eval(`(window.__toasts||[]).some(t=>/확인됐어요/.test(t))`), false,
               '실패했는데 확인됐다고 말하면 안 된다');
  assert.match(fail.eval(`String(window.__asked||'')`), /만료|유효하지/, '왜 안 됐는지 말한다');
  assert.match(fail.eval(`String(window.__asked||'')`), /다시 보내/, '다시 받는 길을 준다');
  fail.close();

  // 성공 경로는 그대로다
  const ok = boot('http://localhost/#verified=1');
  ok.eval(`window.__toasts=[]; toast=(m)=>{ window.__toasts.push(m); };`);
  await new Promise(r => setTimeout(r, 500));
  assert.equal(ok.eval(`(window.__toasts||[]).some(t=>/확인됐어요/.test(t))`), true);
  ok.close();
});

test('통합: 드래그 중에는 일행의 변경을 미뤘다가 끝난 뒤 반영한다', { skip: noJsdom }, async () => {
  const w = boot();
  withTrip(w, `[{title:'',drive:'',note:'',spots:[]}]`);
  w.sb = {};
  w.eval(`sb=window.sb; user={id:'u1'}; TC_API.rpc=async()=>({data:[],error:null});
    tripRoles={__it__:{role:'EDITOR',count:2,owner:false}};
    pushLocalFirst=async()=>{};
    pullTrip=async()=>{ window.__pulls=(window.__pulls||0)+1; return true; };
    dragActive=true;`);
  w.eval(`onLiveEvent('__it__',{kind:'SCHEDULE_CHANGED',actor_id:'u2'})`);
  await new Promise(r => setTimeout(r, 700));
  assert.equal(w.eval(`window.__pulls||0`), 0, '끌고 있는 동안에는 다시 그리지 않는다');
  assert.equal(w.eval(`livePending.length`), 1, '버리지 않고 들고 있는다');
  w.eval(`dragActive=false;`);
  await new Promise(r => setTimeout(r, 800));
  assert.equal(w.eval(`window.__pulls||0`), 1, '손을 떼면 반영한다');
  w.close();
});

test('통합: 후보 보드 — 보기 권한은 담는 칸이 없고 반응은 되며, 결정 못 한 것이 맨 위에 온다', { skip: noJsdom }, async () => {
  const w = boot();
  const rpc = [];
  const rows = [
    { id: 1, title: '사그라다 파밀리아', status: 'PROPOSED', must_count: 2, ok_count: 0, pass_count: 0,
      my_reaction: null, proposed_by_label: '민수', mine: false, created_at: '2026-01-01',
      reactions: [{ name: '민수', reaction: 'MUST', me: false }, { name: '영희', reaction: 'MUST', me: false }] },
    { id: 2, title: '캄프 누', status: 'PROPOSED', must_count: 1, ok_count: 0, pass_count: 1,
      my_reaction: 'PASS', proposed_by_label: '영희', mine: false, created_at: '2026-01-02',
      reactions: [{ name: '민수', reaction: 'MUST', me: false }, { name: '나', reaction: 'PASS', me: true }] },
    { id: 3, title: '구엘 공원', status: 'SCHEDULED', scheduled_ref: '2', must_count: 1, ok_count: 0, pass_count: 0,
      my_reaction: null, proposed_by_label: '민수', mine: false, created_at: '2026-01-03', reactions: [] }
  ];
  w.eval(`user={id:'u1'}; store.trips=[{id:'t1',name:'스페인',start:'2026-10-25',days:[{spots:[]},{spots:[]}]}]; store.activeId='t1';
    syncMeta={t1:{revision:3,status:'clean'}}; tripRoles={t1:{role:'VIEWER',count:2,owner:false}};`);
  w.__rows = rows;
  w.sb = { rpc: async (name, args) => { rpc.push([name, args]); return { data: name === 'list_trip_candidates' ? w.__rows : true, error: null }; } };
  w.eval(`sb=window.sb; TC_API.rpc=window.sb.rpc; candTripId='t1';`);
  await w.eval(`renderCandidates()`);

  // 보기 권한: 후보를 담는 칸은 감춘다(서버도 42501로 막는다)
  assert.equal(w.document.getElementById('candAddSection').style.display, 'none');
  const groups = [...w.document.querySelectorAll('#candList .candGroup')].map(e => e.textContent);
  assert.equal(groups[0], '의견이 필요해요', '결정 못 한 것이 맨 위 — 보드는 어디에 한마디가 필요한지 가리킨다');
  assert.ok(groups.includes('일정에 넣었어요'));
  // 이미 정한 것은 계속 물어보지 않는다 — 일정에 넣은 후보는 따로 묶인다
  const scheduled = w.document.querySelector('#candList .candCard.scheduled');
  assert.match(scheduled.textContent, /Day 2/);
  // 보기 권한도 반응은 할 수 있다
  const cards = [...w.document.querySelectorAll('#candList .candCard')];
  const campNou = cards.find(c => c.textContent.includes('캄프 누'));
  const pressed = [...campNou.querySelectorAll('.candReact button')].filter(b => b.getAttribute('aria-pressed') === 'true');
  assert.equal(pressed.length, 1, '한 사람 한 표 — 눌린 버튼은 하나');
  assert.match(pressed[0].textContent, /이번엔 패스/);
  // 일정에 넣기·후보에서 빼기는 보기 권한에 없다 — 남는 것은 한마디(코멘트)뿐이다(의견이라 보기 권한도 남긴다)
  const actions = [...campNou.querySelectorAll('.candActions button')].map(b => b.textContent);
  assert.equal(actions.some(t => /일정에 넣기|후보에서 빼기|되돌리기/.test(t)), false);
  assert.equal(campNou.querySelectorAll('.candActions button.candComment').length, 1);
  w.close();
});

test('통합: 반응은 탭 즉시 반영되고 서버가 거절하면 되돌아간다 — 한 사람 한 표라 옛 표는 사라진다', { skip: noJsdom }, async () => {
  const w = boot();
  let fail = false, sent = [];
  w.eval(`user={id:'u1'}; store.trips=[{id:'t1',name:'스페인',days:[{spots:[]}]}]; store.activeId='t1';
    syncMeta={t1:{revision:3,status:'clean'}}; tripRoles={t1:{role:'EDITOR',count:3,owner:false}};
    candTripId='t1';
    candRows=[{id:1,title:'사그라다 파밀리아',status:'PROPOSED',must_count:1,ok_count:0,pass_count:0,
      my_reaction:'MUST',proposed_by_label:'나',mine:true,created_at:'2026-01-01',
      reactions:[{name:'나',reaction:'MUST',me:true}]}];`);
  w.__state = () => ({ fail, sent });
  w.sb = { rpc: async (name, args) => { sent.push([name, args]); return fail ? { data: null, error: { message: 'boom' } } : { data: true, error: null }; } };
  w.eval(`sb=window.sb; TC_API.rpc=window.sb.rpc; drawCandidates();`);

  await w.eval(`reactCandidate(1,'OK')`);
  assert.deepEqual(sent[0], ['react_to_candidate', { p_candidate_id: 1, p_reaction: 'OK' }]);
  assert.equal(w.eval(`candRows[0].my_reaction`), 'OK');
  assert.equal(w.eval(`candRows[0].must_count`), 0, '옛 표는 빠진다');
  assert.equal(w.eval(`candRows[0].ok_count`), 1);
  assert.equal(w.eval(`candRows[0].reactions.filter(x=>x.me).length`), 1, '내 반응은 하나만 남는다');

  // 다시 같은 것을 누르면 의견을 거둔다
  await w.eval(`reactCandidate(1,null)`);
  assert.equal(w.eval(`candRows[0].my_reaction`), null);
  assert.equal(w.eval(`candRows[0].ok_count`), 0);
  assert.equal(w.eval(`candRows[0].reactions.length`), 0);

  // 서버가 거절하면 화면을 원래대로 되돌린다 — 저장되지 않은 것이 저장된 척하지 않는다
  fail = true;
  await w.eval(`reactCandidate(1,'MUST')`);
  assert.equal(w.eval(`candRows[0].my_reaction`), null, '거절되면 눌리기 전으로');
  assert.equal(w.eval(`candRows[0].must_count`), 0);
  w.close();
});

test('통합: 후보를 일정에 넣으면 고른 날의 맨 뒤에 붙고 후보에는 그 날이 표시된다 — 자동 배치는 없다', { skip: noJsdom }, async () => {
  const w = boot();
  const rpc = [];
  w.eval(`user={id:'u1'}; store.trips=[{id:'t1',name:'스페인',start:'2026-10-25',days:[{title:'',spots:[{name:'기존'}]},{title:'',spots:[]}]}];
    store.activeId='t1'; activeDay=0; syncMeta={t1:{revision:3,status:'clean'}};
    tripRoles={t1:{role:'EDITOR',count:2,owner:false}}; candTripId='t1'; candRows=[];`);
  w.sb = { rpc: async (name, args) => { rpc.push([name, args]); return { data: name === 'list_trip_candidates' ? [] : true, error: null }; } };
  w.eval(`sb=window.sb; TC_API.rpc=window.sb.rpc`);
  // F-7(AC-10): prompt()가 아니라 앱 안의 날짜 목록이 열린다 — 날을 누르면 그 날에 들어간다
  let prompted = 0; w.prompt = () => { prompted++; return '2'; };
  await w.eval(`scheduleCandidate({id:7,title:'카사 바트요',note:'가우디',lat:41.39,lng:2.16})`);
  assert.equal(prompted, 0, 'prompt()를 쓰지 않는다');
  assert.equal(w.document.getElementById('modePicker').open, true, '앱 안의 날짜 목록이 열렸다');
  assert.equal(w.eval(`store.trips[0].days.reduce((n,d)=>n+d.spots.length,0)`), 1, '고르기 전에는 아무것도 들어가지 않는다');
  pickDayOption(w, 2); await tickAsync();
  const days = w.eval(`JSON.stringify(store.trips[0].days.map(d=>d.spots.map(s=>s.name)))`);
  assert.deepEqual(JSON.parse(days), [['기존'], ['카사 바트요']], '고른 날의 맨 뒤에만 붙는다');
  assert.equal(w.eval(`store.trips[0].days[1].spots[0].lat`), 41.39);
  assert.deepEqual(rpc.find(r => r[0] === 'manage_trip_candidate')[1],
    { p_candidate_id: 7, p_action: 'SCHEDULE', p_value: '2' });
  // 목록에는 일정에 있는 날만 있다 — 없는 날을 칠 길이 없고, 닫으면 아무것도 바뀌지 않는다
  rpc.length = 0;
  await w.eval(`scheduleCandidate({id:8,title:'몬주익'})`);
  const labels = [...w.document.querySelectorAll('#modePickerList .modeOpt')].map(b => b.textContent);
  assert.equal(labels.length, 2, '일정의 날 수만큼만');
  assert.match(labels[0], /^Day 1 · /); assert.match(labels[1], /^Day 2 · /);
  w.document.getElementById('modePickerCancel').click();
  await tickAsync();
  assert.equal(w.document.getElementById('modePicker').open, false);
  assert.equal(w.eval(`store.trips[0].days.reduce((n,d)=>n+d.spots.length,0)`), 2, '닫으면 넣지 않는다');
  assert.equal(rpc.length, 0, '닫으면 서버도 부르지 않는다');
  w.close();
});

test('통합: 결제 상태 이름은 한 곳에서 나온다 — 고르는 칸과 상수가 갈리지 않는다', { skip: noJsdom }, async () => {
  const w = boot();
  const label = JSON.parse(w.eval('JSON.stringify(PAY_STATE_LABEL)'));
  assert.deepEqual(label, { RESERVED: '결제 예정', PAID: '결제 완료', NONE: '고르지 않음' },
    '세 상태 모두 이름이 있다 — 고르는 칸이 이름 없는 값을 보일 수는 없다');

  // 고르는 칸(#bkPayState)의 글자가 상수와 같아야 한다 — 마크업이 따로 흘러가면 앱과 두 말이 된다
  const options = [...w.document.getElementById('bkPayState').options]
    .map(o => [o.value, o.textContent.trim()]);
  assert.deepEqual(options, [['NONE', label.NONE], ['RESERVED', label.RESERVED], ['PAID', label.PAID]]);
  w.close();
});

test('통합: 고르지 않은 상태는 줄에 적지 않는다 — 어느 쪽으로도 단정하지 않으므로', { skip: noJsdom }, async () => {
  const w = boot();
  w.eval(`store.trips=[{id:'t1',name:'스페인',days:[{spots:[]}],bookings:[
    {id:'bk1',type:'flight',title:'항공',price:300000,cur:'KRW',payState:'PAID'},
    {id:'bk2',type:'hotel',title:'호텔',price:200000,cur:'KRW'}
  ]}]; store.activeId='t1'; renderBookingList();`);
  const rows = [...w.document.querySelectorAll('#bookingListBody .tripRow')].map(r => r.textContent);
  const flight = rows.find(t => t.includes('항공')), hotel = rows.find(t => t.includes('호텔'));
  assert.match(flight, /결제 완료/, '고른 상태는 말한다');
  assert.doesNotMatch(hotel, /고르지 않음|미구분/, '안 고른 상태는 줄에 쓰지 않는다');
  w.close();
});

test('통합: 권한 거절은 서버가 말한 이유를 그대로 전한다 — 화면이 일반 문장으로 뭉개지 않는다', { skip: noJsdom }, async () => {
  const w = boot();
  w.eval(`user={id:'u1'}; store.trips=[{id:'t1',name:'스페인',days:[{spots:[]}]}]; store.activeId='t1';
    syncMeta={t1:{revision:3,status:'clean'}}; tripRoles={t1:{role:'EDITOR',count:2,owner:false}}; candTripId='t1';
    candRows=[{id:1,title:'캄프 누',status:'PROPOSED',must_count:0,ok_count:0,pass_count:0,
      my_reaction:null,proposed_by_label:'지민',mine:false,created_at:'2026-01-01',reactions:[]}];`);
  // 서버(NAS API)는 왜 막았는지를 한국어 문장으로 보낸다 — api.js의 toError는 hint를 싣지 않는다.
  w.sb = { rpc: async () => ({ data: null, error: { code: '42501', apiCode: 'FORBIDDEN', status: 403,
    message: '보기 권한으로는 후보를 추가할 수 없습니다.' } }) };
  w.eval(`sb=window.sb; TC_API.rpc=window.sb.rpc; drawCandidates();`);

  await w.eval(`reactCandidate(1,'MUST')`);
  assert.equal(w.document.getElementById('toast').textContent, '보기 권한으로는 후보를 추가할 수 없습니다.',
    '서버 문장이 그대로 보인다');

  // 서버에 묻기 전의 로컬 판정도 같은 규칙을 쓴다 — 같은 상황에 두 문장을 두지 않는다
  w.eval(`tripRoles={t1:{role:'VIEWER',count:2,owner:false}}`);
  assert.equal(w.eval(`guardEdit()`), false);
  assert.equal(w.document.getElementById('toast').textContent,
    w.eval(`TC_COLLAB.forbiddenText(null,'VIEWER')`));
  w.close();
});

test('통합: 갈린 후보의 "자유시간으로 분리"는 버튼이 서고 그 날 맨 뒤에 세 줄로 들어간다 (§24→§25~§27)', { skip: noJsdom }, async () => {
  const w = boot();
  const rpc = [];
  const U1 = '11111111-1111-4111-8111-111111111111';
  const U2 = '22222222-2222-4222-8222-222222222222';
  w.eval(`user={id:'u1'}; store.trips=[{id:'t1',name:'스페인',start:'2026-10-25',days:[{title:'',spots:[{name:'기존'}]},{title:'',spots:[]}]}];
    store.activeId='t1'; activeDay=0; syncMeta={t1:{revision:3,status:'clean'}};
    tripRoles={t1:{role:'EDITOR',count:2,owner:false}}; candTripId='t1';
    tripMembers=[{user_id:'${U1}',display_name:'민수',me:true,status:'ACTIVE'},
                 {user_id:'${U2}',display_name:'지민',me:false,status:'ACTIVE'}];
    candRows=[{id:9,title:'캄프 누',status:'PROPOSED',must_count:1,ok_count:0,pass_count:1,
      my_reaction:'MUST',proposed_by_label:'나',mine:true,created_at:'2026-01-01',
      reactions:[{user_id:'${U1}',name:'나',reaction:'MUST',me:true},
                 {user_id:'${U2}',name:'지민',reaction:'PASS',me:false}]}];`);
  w.sb = { rpc: async (name, args) => { rpc.push([name, args]); return { data: name === 'list_trip_candidates' ? [] : true, error: null }; } };
  w.eval(`sb=window.sb; TC_API.rpc=window.sb.rpc; drawCandidates();`);

  // 세 선택지가 전부 실제 동작이라 버튼이 셋이다 — 분리만 안내로 남지 않는다
  const opts = [...w.document.querySelectorAll('#candList .candOption')];
  assert.deepEqual(opts.map(o => o.dataset.option), ['TOGETHER', 'SPLIT', 'SKIP']);
  const splitRow = opts[1];
  assert.doesNotMatch(splitRow.textContent, /다음 단계/, '분리는 이제 안내가 아니다');
  const splitBtn = splitRow.querySelector('button');
  assert.ok(splitBtn, '분리에도 버튼이 선다');

  await w.eval(`splitCandidate(candRows[0])`);
  assert.equal(w.document.getElementById('modePicker').open, true, 'prompt()가 아니라 날짜 목록이 열린다');
  pickDayOption(w, 2); await tickAsync();
  const spots = JSON.parse(w.eval(`JSON.stringify(store.trips[0].days[1].spots)`));
  assert.deepEqual(spots.map(s => s.name), ['캄프 누', '자유시간', '다시 만나기'], '고른 날 맨 뒤에 세 줄');
  assert.deepEqual(spots[0].who, [U1], '가고 싶은 사람');
  assert.deepEqual(spots[1].who, [U2], '나머지는 자유시간');
  assert.equal(spots[0].split, spots[1].split, '같은 묶음이라 나란히 일어난다');
  assert.equal(spots[2].reunion, true);
  assert.equal('split' in spots[2], false, '합류는 묶음 밖 — 다 모인 뒤다');
  assert.deepEqual(JSON.parse(w.eval(`JSON.stringify(store.trips[0].days[0].spots.map(s=>s.name))`)), ['기존'], '다른 날은 그대로');
  assert.deepEqual(rpc.find(r => r[0] === 'manage_trip_candidate')[1],
    { p_candidate_id: 9, p_action: 'SCHEDULE', p_value: '2' });
  w.close();
});

test('통합: 방금 누른 내 의견에도 id가 실린다 — 내가 만든 충돌에서 내가 빠지지 않는다', { skip: noJsdom }, async () => {
  const w = boot();
  const U1 = '11111111-1111-4111-8111-111111111111';
  const U2 = '22222222-2222-4222-8222-222222222222';
  w.eval(`user={id:'u1'}; store.trips=[{id:'t1',name:'스페인',days:[{spots:[]}]}]; store.activeId='t1';
    syncMeta={t1:{revision:3,status:'clean'}}; tripRoles={t1:{role:'EDITOR',count:2,owner:false}}; candTripId='t1';
    tripMembers=[{user_id:'${U1}',display_name:'민수',me:true,status:'ACTIVE'},
                 {user_id:'${U2}',display_name:'지민',me:false,status:'ACTIVE'}];
    candRows=[{id:1,title:'캄프 누',status:'PROPOSED',must_count:0,ok_count:0,pass_count:1,
      my_reaction:null,proposed_by_label:'지민',mine:false,created_at:'2026-01-01',
      reactions:[{user_id:'${U2}',name:'지민',reaction:'PASS',me:false}]}];`);
  w.sb = { rpc: async () => ({ data: true, error: null }) };
  w.eval(`sb=window.sb; TC_API.rpc=window.sb.rpc; drawCandidates();`);

  await w.eval(`reactCandidate(1,'MUST')`);
  assert.equal(w.eval(`candRows[0].reactions.find(x=>x.me).user_id`), U1, '내 표에 id가 붙는다');
  // 그래서 서버를 다시 읽기 전에도 분리가 가능한 충돌로 보인다
  const plan = JSON.parse(w.eval(`JSON.stringify(TC_COLLAB.buildSplitPlan(candRows[0], tripMembers))`));
  assert.deepEqual(plan.goers, [U1]);
  assert.deepEqual(plan.others, [U2]);
  assert.equal(w.eval(`TC_COLLAB.conflictOptions(TC_COLLAB.candidateConflict(candRows[0],2))[1].action`), 'SPLIT');
  w.close();
});

test('통합: 후보 한마디 — 펼치면 불러오고, 남기면 수가 오르고, 보기 권한은 제 것만 지우고, 다시 그려도 쓰던 글이 남는다', { skip: noJsdom }, async () => {
  const w = boot();
  const rpc = [];
  const tick = () => new Promise(r => setTimeout(r, 0));
  w.__comments = [
    { id: 1, body: '야경 보고 저녁 먹자', author_label: '민수', mine: false, created_at: '2026-09-02T10:00:00Z' },
    { id: 2, body: '내가 남긴 말', author_label: '나', mine: true, created_at: '2026-09-02T10:05:00Z' }
  ];
  w.eval(`user={id:'u1'}; store.trips=[{id:'t1',name:'스페인',days:[{spots:[]}]}]; store.activeId='t1';
    syncMeta={t1:{revision:3,status:'clean'}}; tripRoles={t1:{role:'VIEWER',count:3,owner:false,serverId:''}};
    candTripId='t1'; candOpen=new Set(); candComments={}; candDraft={};
    candRows=[{id:1,title:'사그라다 파밀리아',status:'PROPOSED',must_count:1,ok_count:0,pass_count:0,comment_count:2,
      my_reaction:null,proposed_by_label:'민수',mine:false,created_at:'2026-01-01',reactions:[]}];`);
  w.sb = { rpc: async (name, args) => { rpc.push([name, args]);
    if (name === 'list_candidate_comments') return { data: w.__comments, error: null };
    if (name === 'add_candidate_comment') { w.__comments = w.__comments.concat([{ id: 3, body: args.p_body, author_label: '나', mine: true, created_at: '2026-09-02T10:06:00Z' }]); return { data: 3, error: null }; }
    if (name === 'delete_candidate_comment') { w.__comments = w.__comments.filter(c => c.id !== args.p_comment_id); return { data: true, error: null }; }
    return { data: null, error: null }; } };
  w.eval(`sb=window.sb; TC_API.rpc=window.sb.rpc; drawCandidates();`);
  const card = () => w.document.querySelector('#candList .candCard');
  const cbtn = () => card().querySelector('.candActions button.candComment .cCount');
  assert.equal(cbtn().textContent, '2');
  assert.equal(card().querySelector('.candComments'), null, '접혀 있으면 불러오지 않는다');
  cbtn().click(); await tick(); await tick();
  assert.deepEqual(rpc[0], ['list_candidate_comments', { p_candidate_id: 1 }]);
  const rows = [...card().querySelectorAll('.commentRow')];
  assert.equal(rows.length, 2);
  assert.match(rows[0].textContent, /민수.*야경 보고 저녁 먹자/);
  assert.equal(rows[0].querySelector('.cx'), null, '남의 한마디는 못 지운다(보기 권한)');
  assert.ok(rows[1].querySelector('.cx'), '내 것은 지운다');
  // 쓰다 만 글은 다시 그려도 남는다(실시간 갱신이 타이핑 중에 와도)
  const inp = () => card().querySelector('.commentForm input');
  inp().value = '쓰는 중'; inp().dispatchEvent(new w.Event('input'));
  w.eval('drawCandidates()');
  assert.equal(inp().value, '쓰는 중');
  // 남기기 → RPC → 수가 오르고 목록을 다시 읽는다
  inp().value = '저녁 예약이랑 가까움'; inp().dispatchEvent(new w.Event('input'));
  card().querySelector('.commentForm').dispatchEvent(new w.Event('submit', { cancelable: true }));
  await tick(); await tick(); await tick();
  assert.deepEqual(rpc.find(r => r[0] === 'add_candidate_comment')[1], { p_candidate_id: 1, p_body: '저녁 예약이랑 가까움' });
  assert.equal(cbtn().textContent, '3');
  assert.equal(card().querySelectorAll('.commentRow').length, 3);
  assert.equal(inp().value, '', '남긴 뒤 입력칸은 비운다');
  // 빈 말은 보내지 않는다
  const before = rpc.length;
  card().querySelector('.commentForm').dispatchEvent(new w.Event('submit', { cancelable: true }));
  await tick();
  assert.equal(rpc.length, before);
  // 내 것 지우기
  card().querySelectorAll('.commentRow')[1].querySelector('.cx').click();
  await tick(); await tick(); await tick();
  assert.deepEqual(rpc.find(r => r[0] === 'delete_candidate_comment')[1], { p_comment_id: 2 });
  assert.equal(cbtn().textContent, '2');
  w.close();
});

test('통합: 최근 활동 — 서버 재료를 문장으로 옮기고, 같은 사람의 연속 저장은 한 줄로 묶는다(§39)', { skip: noJsdom }, async () => {
  const w = boot();
  const at = (m) => new Date(Date.UTC(2026, 8, 2, 10, m)).toISOString();
  w.eval(`user={id:'u1'}; membersTripId='t1';`);
  w.sb = { rpc: async (name) => ({ data: name === 'list_trip_activity' ? [
    { id: 5, kind: 'SCHEDULE_CHANGED', actor_label: '영희', mine: false, subject: {}, created_at: at(30) },
    { id: 4, kind: 'SCHEDULE_CHANGED', actor_label: '영희', mine: false, subject: {}, created_at: at(29) },
    { id: 3, kind: 'REACTION', actor_label: '영희', mine: false, subject: { title: '카사 바트요', candidate_id: 1, reaction: 'MUST' }, created_at: at(20) },
    { id: 2, kind: 'CANDIDATE_PROPOSED', actor_label: '주최자', mine: true, subject: { title: '카사 바트요', candidate_id: 1 }, created_at: at(10) },
    { id: 1, kind: 'MEMBER_JOINED', actor_label: '영희', member_label: '영희', mine: false, subject: {}, created_at: at(0) }
  ] : [], error: null }) };
  w.eval(`sb=window.sb; TC_API.rpc=window.sb.rpc`);
  await w.eval(`renderActivity()`);
  const lines = [...w.document.querySelectorAll('#activityList .activityRow .tx')].map(e => e.textContent);
  assert.deepEqual(lines, [
    '영희님이 일정을 바꿨어요 (2번)',
    '영희님이 카사 바트요를 "꼭 가고 싶어요"로 골랐어요',
    '내가 카사 바트요를 후보로 담았어요',
    '영희님이 함께하게 됐어요'
  ]);
  w.close();
});

test('통합: 실시간은 전달 수단이다 — 이벤트를 받으면 payload가 아니라 RPC로 다시 읽고, 여행을 바꾸거나 로그아웃하면 구독을 끊는다(§40·§41)', { skip: noJsdom }, async () => {
  const w = boot();
  const channels = [], removed = [], calls = { pull: [], cand: 0, roles: 0, toasts: [] };
  let handler = null;
  w.__mk = (name) => { const ch = { name, on: (ev, opts, cb) => { ch.opts = opts; handler = cb; return ch; }, subscribe: (cb) => { cb('SUBSCRIBED'); return ch; } }; channels.push(ch); return ch; };
  w.eval(`user={id:'u1'}; store.trips=[{id:'t1',name:'스페인',days:[{spots:[]}]},{id:'t2',name:'일본',days:[{spots:[]}]}]; store.activeId='t1';
    syncMeta={t1:{revision:3,status:'clean'},t2:{revision:1,status:'clean'}};
    tripRoles={t1:{role:'EDITOR',count:3,owner:false,serverId:'srv-1'},t2:{role:'OWNER',count:1,owner:true,serverId:'srv-2'}};`);
  w.sb = { channel: (name) => w.__mk(name), removeChannel: (ch) => { removed.push(ch.name); },
    rpc: async (name, args) => ({ data: name === 'list_trip_activity'
      ? [{ id: 9, kind: 'CANDIDATE_PROPOSED', actor_label: '영희', mine: false, subject: { title: '구엘 공원' }, created_at: '2026-09-02T10:00:00Z' }]
      : [], error: null }) };
  // 역할·인원과 '어느 실시간을 쓸지'는 GET /api/v1/me가 준다. 협업이 아직 Supabase면 내부 id(supabaseTripId)를 함께 준다
  w.TC_API_ME = async () => ({
    data: {
      trips: [{ id: 't1', role: 'EDITOR', memberCount: 4, owner: false, supabaseTripId: 'srv-1' },
              { id: 't2', role: 'OWNER', memberCount: 1, owner: true, supabaseTripId: 'srv-2' }],
      realtime: { provider: 'SUPABASE', url: null }
    }, error: null
  });
  w.eval(`sb=window.sb; TC_API.rpc=window.sb.rpc; TC_API.me=window.TC_API_ME;
    pushLocalFirst=async()=>{};   // 여기서 보는 것은 이벤트 배선이지 업로드가 아니다
    pullTrip=async(id,opts)=>{ window.__pull=(window.__pull||[]); window.__pull.push([id,!!(opts&&opts.force)]); return true; };
    renderCandidates=async()=>{ window.__cand=(window.__cand||0)+1; };
    toast=(m)=>{ window.__toasts=(window.__toasts||[]); window.__toasts.push(m); };
    updateCollabUI();`);
  assert.equal(channels.length, 1);
  assert.equal(channels[0].name, 'trip-activity-srv-1');
  assert.deepEqual(channels[0].opts, { event: 'INSERT', schema: 'public', table: 'trip_activity', filter: 'trip_id=eq.srv-1' });
  assert.match(w.document.getElementById('liveState').textContent, /실시간/);
  w.eval('updateCollabUI()');
  assert.equal(channels.length, 1, '같은 여행이면 다시 구독하지 않는다');

  const wait = () => new Promise(r => setTimeout(r, 480));
  // 남의 일정 변경 → 문서를 당겨온다(force). 내 저장은 당기지 않는다
  handler({ new: { kind: 'SCHEDULE_CHANGED', actor_id: 'u2' } });
  handler({ new: { kind: 'SCHEDULE_CHANGED', actor_id: 'u2' } });
  await wait();
  assert.deepEqual(w.eval('JSON.stringify(window.__pull||[])'), JSON.stringify([['t1', true]]), '연달아 와도 한 번만');
  handler({ new: { kind: 'SCHEDULE_CHANGED', actor_id: 'u1' } });
  await wait();
  assert.equal(w.eval('(window.__pull||[]).length'), 1, '내 저장은 이미 내 화면이다');
  // 남이 후보를 담음 → 보드가 닫혀 있으면 다시 읽지 않고, 알림 문장은 RPC 행으로 만든다
  handler({ new: { kind: 'CANDIDATE_PROPOSED', actor_id: 'u2' } });
  await wait();
  assert.equal(w.eval('window.__cand||0'), 0);
  assert.deepEqual(w.eval('JSON.stringify(window.__toasts||[])'), JSON.stringify(['영희님이 구엘 공원을 후보로 담았어요']));
  // 보드가 열려 있으면 다시 읽는다. 반응은 조용히(알림 없음)
  w.eval(`candTripId='t1'; document.getElementById('candModalBg').classList.add('show');`);
  handler({ new: { kind: 'REACTION', actor_id: 'u2' } });
  await wait();
  assert.equal(w.eval('window.__cand||0'), 1);
  assert.equal(w.eval('(window.__toasts||[]).length'), 1, '반응은 알리지 않는다(§51)');
  // 새 멤버 → 역할·인원을 다시 읽는다
  handler({ new: { kind: 'MEMBER_JOINED', actor_id: 'u3' } });
  await wait();
  assert.equal(w.eval('tripRoles.t1.count'), 4);
  // 여행을 바꾸면 갈아 끼운다
  w.eval(`store.activeId='t2'; updateCollabUI();`);
  assert.deepEqual(removed, ['trip-activity-srv-1']);
  assert.equal(channels[1].name, 'trip-activity-srv-2');
  // 로그아웃하면 끊는다
  w.eval(`user=null; tripRoles={}; updateCollabUI();`);
  assert.deepEqual(removed, ['trip-activity-srv-1', 'trip-activity-srv-2']);
  assert.equal(channels.length, 2);
  w.close();
});

test('통합: 실시간이 없어도(channel 미지원·서버 id 없음) 앱은 그대로다(§40)', { skip: noJsdom }, async () => {
  const w = boot();
  w.eval(`user={id:'u1'}; store.trips=[{id:'t1',name:'스페인',days:[{spots:[]}]}]; store.activeId='t1';
    tripRoles={t1:{role:'EDITOR',count:2,owner:false,serverId:''}};`);
  w.sb = { rpc: async () => ({ data: [], error: null }) };   // channel 없음
  w.eval(`sb=window.sb; TC_API.rpc=window.sb.rpc; updateCollabUI();`);
  assert.equal(w.eval('liveCh'), null);
  w.eval(`tripRoles.t1.serverId='srv-1'; updateCollabUI();`);
  assert.equal(w.eval('liveCh'), null, 'channel을 모르는 클라이언트면 구독하지 않고 조용히 지나간다');
  assert.match(w.document.getElementById('liveState').textContent, /새로고침으로 갱신/);
  w.close();
});

test('통합: 여행 취향 — 그룹 요약은 문장으로, 내 칩은 한 번의 탭, 저장은 정규화해 보내고 서버 응답이 이긴다(§16~§19)', { skip: noJsdom }, async () => {
  const w = boot();
  const rpc = [];
  const tick = () => new Promise(r => setTimeout(r, 0));
  w.__rows = [
    { user_id: 'u1', label: '민수', role: 'OWNER', mine: true, prefs: { pace: 'RELAXED', interests: ['미술관'] } },
    { user_id: 'u2', label: '영희', role: 'EDITOR', mine: false, prefs: { pace: 'RELAXED', walking: 'LOW', morning: false, interests: ['미술관', '야경'], dislikes: ['쇼핑'] } },
    { user_id: 'u3', label: '철수', role: 'VIEWER', mine: false, prefs: {} }
  ];
  w.eval(`user={id:'u1'}; membersTripId='t1'; tripRoles={t1:{role:'OWNER',count:3,owner:true,serverId:''}};`);
  w.sb = { rpc: async (name, args) => { rpc.push([name, args]);
    if (name === 'list_trip_preferences') return { data: w.__rows, error: null };
    if (name === 'set_trip_preference') { // 서버는 정규화한 결과를 돌려준다 — 모르는 키는 사라지고 note는 잘린다
      const saved = { pace: args.p_prefs.pace, walking: args.p_prefs.walking, interests: args.p_prefs.interests, note: '서버가 돌려준 메모' };
      w.__rows = w.__rows.map(r => r.mine ? Object.assign({}, r, { prefs: saved }) : r);
      return { data: saved, error: null };
    }
    return { data: [], error: null }; } };
  w.eval(`sb=window.sb; TC_API.rpc=window.sb.rpc`);
  await w.eval(`renderPrefs()`);
  const lines = [...w.document.querySelectorAll('#prefGroup .prefLine')].map(e => e.textContent);
  assert.deepEqual(lines, ['3명 중 2명이 취향을 남겼어요', '2명이 "여유롭게"를 원해요', '많이 걷기 싫어요 (영희) — 동선은 이 기준으로', '아침 일찍은 어려워요 (영희)', '함께 관심: 미술관']);
  assert.ok(!/\d{2,}/.test(lines.join(' ')), '점수 같은 숫자는 없다');
  const others = [...w.document.querySelectorAll('#prefOthers .prefLine')].map(e => e.textContent);
  assert.deepEqual(others, ['영희: 여유롭게 · 많이 걷기 싫어요 · 아침 일찍은 어려워요 · 관심: 미술관, 야경 · 별로: 쇼핑', '철수: 아직 안 남겼어요']);
  const chip = (k, text) => [...w.document.querySelectorAll(`#prefSection .prefChips[data-pref="${k}"] button`)].find(b => b.textContent === text);
  assert.equal(chip('pace', '여유롭게').getAttribute('aria-pressed'), 'true', '내 취향이 칩에 반영된다');
  assert.equal(chip('interests', '미술관').getAttribute('aria-pressed'), 'true');
  // 한 번의 탭: 페이스 바꾸기 · 걷기 고르기 · 관심을 별로로 옮기면 관심에서 빠진다
  chip('pace', '빡빡하게').click(); chip('walking', '많이 걷기 싫어요').click(); chip('dislikes', '미술관').click(); chip('interests', '야경').click();
  assert.equal(chip('pace', '빡빡하게').getAttribute('aria-pressed'), 'true');
  assert.equal(chip('pace', '여유롭게').getAttribute('aria-pressed'), 'false', '페이스는 하나만');
  assert.equal(chip('interests', '미술관').getAttribute('aria-pressed'), 'false', '같은 주제가 관심과 별로에 동시에 있을 수 없다');
  assert.equal(chip('dislikes', '미술관').getAttribute('aria-pressed'), 'true');
  w.document.getElementById('prefNote').value = '  이번엔 여유롭게  ';
  w.document.getElementById('prefSave').click();
  await tick(); await tick(); await tick();
  const sent = rpc.find(r => r[0] === 'set_trip_preference')[1];
  assert.deepEqual(sent, { p_client_id: 't1', p_prefs: { pace: 'PACKED', walking: 'LOW', interests: ['야경'], dislikes: ['미술관'], note: '이번엔 여유롭게' } }, '정규화해서 보낸다');
  // 서버가 돌려준 것이 이긴다 — 별로는 사라졌고 메모는 서버 것
  assert.equal(chip('dislikes', '미술관').getAttribute('aria-pressed'), 'false');
  assert.equal(w.document.getElementById('prefNote').value, '서버가 돌려준 메모');
  w.close();
});

test('통합: 후보 배지 — 두 명 이상이 말했으면 합의 문장, 아니면 무엇을 더 하면 되는지. 숫자는 없다(§21·§22)', { skip: noJsdom }, async () => {
  const w = boot();
  w.eval(`user={id:'u1'}; store.trips=[{id:'t1',name:'스페인',days:[{spots:[]}]}]; store.activeId='t1';
    syncMeta={t1:{revision:3,status:'clean'}}; tripRoles={t1:{role:'EDITOR',count:4,owner:false,serverId:''}}; candTripId='t1';
    candRows=[
      {id:1,title:'A',status:'PROPOSED',must_count:2,ok_count:1,pass_count:1,my_reaction:null,proposed_by_label:'민수',mine:false,created_at:'2026-01-01'},
      {id:2,title:'B',status:'PROPOSED',must_count:1,ok_count:3,pass_count:0,my_reaction:null,proposed_by_label:'민수',mine:false,created_at:'2026-01-02'},
      {id:3,title:'C',status:'PROPOSED',must_count:1,ok_count:0,pass_count:0,my_reaction:null,proposed_by_label:'민수',mine:false,created_at:'2026-01-03'},
      {id:4,title:'D',status:'PROPOSED',must_count:2,ok_count:1,pass_count:0,my_reaction:null,proposed_by_label:'민수',mine:false,created_at:'2026-01-04'}];
    sb={rpc:async()=>({data:[],error:null})}; drawCandidates();`);
  const badgeOf = (title) => [...w.document.querySelectorAll('#candList .candCard')].find(c => c.querySelector('.candName').textContent.startsWith(title)).querySelector('.candMood');
  assert.equal(badgeOf('A').textContent, '의견이 갈려 있어요'); assert.ok(badgeOf('A').classList.contains('split'));
  assert.equal(badgeOf('B').textContent, '괜찮아 보여요 — 반대가 없어요'); assert.ok(badgeOf('B').classList.contains('good'));
  assert.equal(badgeOf('C').textContent, '의견이 더 필요해요', '한 명만 말했으면 합의를 말하지 않는다');
  for (const t of ['A', 'B', 'C']) assert.doesNotMatch(badgeOf(t).textContent, /\d/);
  // 묶음이 먼저다 — 결정 못 한 것(A·C·D)이 위, 다들 좋아하는 것(B)이 아래. 정렬은 묶음 안에서만 바뀐다(§12 표시일 뿐 결정이 아니다)
  const order = () => [...w.document.querySelectorAll('#candList .candCard .candName')].map(e => e.textContent[0]);
  assert.deepEqual(order(), ['D', 'C', 'A', 'B'], '최근 순');
  w.document.getElementById('candSort').value = 'interest'; w.eval('drawCandidates()');
  assert.deepEqual(order(), ['D', 'A', 'C', 'B'], '관심 순 — 반대 없는 D가 갈린 A보다 위(§20), 한 명만 말한 C는 아래');
  w.close();
});

test('통합: 갈린 후보 — 자동으로 빼지 않고 선택지를 보여주며, 제외는 상태(REJECT)고 되돌린다(§23·§24)', { skip: noJsdom }, async () => {
  const w = boot();
  const rpc = [];
  const tick = () => new Promise(r => setTimeout(r, 0));
  w.__status = 'PROPOSED';
  const row = () => ({ id: 1, title: '캄프 누', status: w.__status, must_count: 1, ok_count: 0, pass_count: 1, my_reaction: null, proposed_by_label: '민수', mine: false,
    created_at: '2026-01-01', reactions: [{ name: '민수', reaction: 'MUST', me: false }, { name: '영희', reaction: 'PASS', me: false }] });
  w.eval(`user={id:'u1'}; store.trips=[{id:'t1',name:'스페인',days:[{spots:[]}]}]; store.activeId='t1';
    syncMeta={t1:{revision:3,status:'clean'}}; tripRoles={t1:{role:'EDITOR',count:3,owner:false,serverId:''}}; candTripId='t1';`);
  w.sb = { rpc: async (name, args) => { rpc.push([name, args]);
    if (name === 'list_trip_candidates') return { data: [row()], error: null };
    if (name === 'manage_trip_candidate') { w.__status = args.p_action === 'REJECT' ? 'REJECTED' : 'PROPOSED'; return { data: true, error: null }; }
    return { data: [], error: null }; } };
  w.eval(`sb=window.sb; TC_API.rpc=window.sb.rpc`);
  await w.eval(`renderCandidates()`);
  const panel = w.document.querySelector('#candList .candConflict');
  assert.ok(panel, '선택지 패널');
  assert.match(panel.textContent, /의견이 갈려 있어요/);
  const opts = [...panel.querySelectorAll('.candOption')];
  assert.deepEqual(opts.map(o => o.dataset.option), ['TOGETHER', 'SPLIT', 'SKIP']);
  // 반응에 user_id가 없는(옛 서버) 응답은 누가 어느 쪽인지 가릴 수 없어 분리를 만들지 않는다 — 안내만 남는다
  assert.equal(opts[1].querySelector('button'), null, 'id 없이는 갈라 세울 수 없다');
  assert.match(opts[1].textContent, /민수는 캄프 누 · 영희는 다른 곳/);
  assert.equal(w.document.querySelector('#candList .candGroup').textContent, '의견이 필요해요', '갈린 후보는 결정 못 한 묶음에 있다');
  // 제외 → REJECT RPC → '이번엔 뺐어요' 묶음으로, 의견은 그대로, 되돌리기 버튼
  opts[2].querySelector('button').click();
  await tick(); await tick(); await tick();
  assert.deepEqual(rpc.find(r => r[0] === 'manage_trip_candidate')[1], { p_candidate_id: 1, p_action: 'REJECT', p_value: null });
  const groups = [...w.document.querySelectorAll('#candList .candGroup')].map(e => e.textContent);
  assert.deepEqual(groups, ['이번엔 뺐어요']);
  assert.equal(w.document.querySelector('#candList .candMood').textContent, '이번엔 뺐어요');
  assert.equal(w.document.querySelector('#candList .candConflict'), null, '뺀 뒤엔 선택지를 묻지 않는다');
  assert.ok(w.document.querySelector('#candList .candWho'), '의견은 그대로 남는다');
  const back = [...w.document.querySelectorAll('#candList .candActions button')].find(b => b.textContent === '후보로 되돌리기');
  assert.ok(back); back.click();
  await tick(); await tick(); await tick();
  assert.equal(rpc.filter(r => r[0] === 'manage_trip_candidate').pop()[1].p_action, 'REOPEN');
  assert.equal(w.document.querySelector('#candList .candGroup').textContent, '의견이 필요해요');
  // 보기 권한: 선택지는 보이지만 고를 수 없다
  w.eval(`tripRoles.t1.role='VIEWER'; drawCandidates();`);
  assert.ok(w.document.querySelector('#candList .candConflict'));
  assert.equal(w.document.querySelectorAll('#candList .candConflict button').length, 0);
  w.close();
});

test('통합: 그룹 제안 — 반대 없는 후보를 어느 날에 넣을지 미리보기로, 수락하면 그 날 맨 뒤에 붙고 후보에 표시된다(§28·§29·§60)', { skip: noJsdom }, async () => {
  const w = boot();
  const rpc = [];
  const tick = () => new Promise(r => setTimeout(r, 0));
  w.eval(`user={id:'u1'}; store.trips=[{id:'t1',name:'스페인',start:'2026-10-25',days:[
      {title:'',spots:[{name:'광장',lat:41.387,lng:2.170},{name:'대성당',lat:41.384,lng:2.176}]},
      {title:'',spots:[{name:'해변',lat:41.378,lng:2.192}]}]}]; store.activeId='t1';
    syncMeta={t1:{revision:3,status:'clean'}}; tripRoles={t1:{role:'EDITOR',count:3,owner:false,serverId:''}}; candTripId='t1'; proposalDismissed='';
    candRows=[
      {id:1,title:'카사 바트요',status:'PROPOSED',lat:41.392,lng:2.165,must_count:3,ok_count:0,pass_count:0,my_reaction:null,proposed_by_label:'민수',mine:false,created_at:'2026-01-01'},
      {id:2,title:'바르셀로네타',status:'PROPOSED',lat:41.380,lng:2.190,must_count:1,ok_count:1,pass_count:0,my_reaction:null,proposed_by_label:'민수',mine:false,created_at:'2026-01-02'},
      {id:3,title:'갈린 곳',status:'PROPOSED',must_count:1,ok_count:0,pass_count:1,my_reaction:null,proposed_by_label:'민수',mine:false,created_at:'2026-01-03',reactions:[{name:'민수',reaction:'MUST'},{name:'영희',reaction:'PASS'}]}];`);
  w.sb = { rpc: async (name, args) => { rpc.push([name, args]); return { data: name === 'list_trip_candidates' ? w.eval('candRows') : true, error: null }; } };
  w.eval(`sb=window.sb; TC_API.rpc=window.sb.rpc; drawCandidates();`);
  const card = w.document.querySelector('#candList .proposalCard');
  assert.ok(card, '제안 카드');
  assert.match(card.querySelector('.proposalHead').textContent, /이 2곳은 다들 좋아해요/);
  const picks = [...card.querySelectorAll('.proposalPick .pt')].map(e => e.textContent);
  assert.deepEqual(picks, ['Day 1 · 카사 바트요', 'Day 2 · 바르셀로네타'], '각각 가장 가까운 날');
  assert.match(card.querySelector('.proposalPick .pr').textContent, /3명 모두 관심 있어요 · 반대 없음 · Day 1 마지막 장소\(대성당\)에서 약 \d\.\d km/);
  assert.equal(card.textContent.includes('갈린 곳'), false, '갈린 후보는 제안에 넣지 않는다');
  assert.doesNotMatch(card.textContent, /점수/);
  // 수락 → 그 날 맨 뒤에 붙고 SCHEDULE 표시
  [...card.querySelectorAll('button')].find(b => /일정으로 만들기/.test(b.textContent)).click();
  await tick(); await tick(); await tick(); await tick();
  const names = JSON.parse(w.eval(`JSON.stringify(store.trips[0].days.map(d=>d.spots.map(s=>s.name)))`));
  assert.deepEqual(names, [['광장', '대성당', '카사 바트요'], ['해변', '바르셀로네타']]);
  assert.deepEqual(rpc.filter(r => r[0] === 'manage_trip_candidate').map(r => [r[1].p_candidate_id, r[1].p_action, r[1].p_value]), [[1, 'SCHEDULE', '1'], [2, 'SCHEDULE', '2']]);
  // 넘기기: 같은 제안은 다시 보이지 않고, 후보는 그대로
  w.eval(`candRows.forEach(c=>{ c.status='PROPOSED'; }); store.trips[0].days[0].spots.pop(); store.trips[0].days[1].spots.pop(); drawCandidates();`);
  [...w.document.querySelectorAll('#candList .proposalCard button')].find(b => b.textContent === '이번엔 넘기기').click();
  assert.equal(w.document.querySelector('#candList .proposalCard'), null);
  assert.equal(w.document.querySelectorAll('#candList .candCard').length, 3);
  // 보기 권한: 제안은 보이되 수락 버튼은 없다
  w.eval(`proposalDismissed=''; tripRoles.t1.role='VIEWER'; drawCandidates();`);
  const vcard = w.document.querySelector('#candList .proposalCard');
  assert.ok(vcard);
  assert.equal([...vcard.querySelectorAll('button')].some(b => /일정으로 만들기/.test(b.textContent)), false);
  w.close();
});

test('통합: 서버가 자체 실시간을 쓰라고 하면 client_id로 구독하고 mine은 서버 값을 믿는다', { skip: noJsdom }, async () => {
  const w = boot();
  const opened = [];
  w.eval(`user={id:'u1'}; store.trips=[{id:'t1',name:'스페인',days:[{spots:[]}]}]; store.activeId='t1';
    syncMeta={t1:{revision:3,status:'clean'}};`);
  // Supabase 채널이 있어도 서버 선택이 우선이다 — 내부 id(serverId)는 아예 오지 않는다
  w.sb = { channel: () => { throw new Error('Supabase 채널을 쓰면 안 된다'); }, removeChannel: () => {}, rpc: async () => ({ data: [], error: null }) };
  w.TC_API_ME = async () => ({
    data: { trips: [{ id: 't1', role: 'EDITOR', memberCount: 3, owner: false }],
            realtime: { provider: 'TRIPCANVAS', url: 'wss://api.test/ws' } }, error: null
  });
  w.TC_API_CONNECT = (options) => { opened.push(options); options.onState(true); return { close: () => { opened.push('closed'); } }; };
  w.eval(`sb=window.sb; TC_API.me=window.TC_API_ME; TC_API.realtime={connect:window.TC_API_CONNECT};
    pushLocalFirst=async()=>{};   // 여기서 보는 것은 이벤트 배선이지 업로드가 아니다
    pullTrip=async(id,opts)=>{ window.__pull=(window.__pull||[]); window.__pull.push([id,!!(opts&&opts.force)]); return true; };`);
  await w.eval(`refreshTripRoles()`);

  assert.equal(opened.length, 1);
  assert.equal(opened[0].url, 'wss://api.test/ws');
  assert.equal(opened[0].tripId, 't1', '내부 id가 아니라 client_id로 구독한다');
  assert.equal(w.eval(`tripRoles.t1.serverId`), '', '자체 실시간이면 내부 id를 받지 않는다');
  assert.match(w.document.getElementById('liveState').textContent, /실시간/);

  // 서버가 붙여 준 mine을 그대로 믿는다 — 내 저장은 다시 당기지 않는다
  opened[0].onEvent({ type: 'ACTIVITY', tripId: 't1', id: 7, kind: 'SCHEDULE_CHANGED', mine: true });
  await new Promise((r) => setTimeout(r, 480));
  assert.equal(w.eval('(window.__pull||[]).length'), 0);
  opened[0].onEvent({ type: 'ACTIVITY', tripId: 't1', id: 8, kind: 'SCHEDULE_CHANGED', mine: false });
  await new Promise((r) => setTimeout(r, 480));
  assert.deepEqual(w.eval('JSON.stringify(window.__pull||[])'), JSON.stringify([['t1', true]]));

  // 로그아웃하면 끊는다
  w.eval(`user=null; tripRoles={}; updateCollabUI();`);
  assert.equal(opened.at(-1), 'closed');
  w.close();
});

// 실시간은 몇 번만 다시 붙고 멈춘다(api.js). 그리고 같은 여행이면 ensureLiveChannel이 그냥 돌아간다 —
// 그래서 NAS·Tailscale이 40초쯤 끊기면 그 여행은 다른 여행으로 갔다 오기 전까지 실시간이 없었다.
// 다시 붙이는 것은 **스스로 포기한 접속뿐**이다 — 서버가 거절한 접속(내보내짐·세션 무효)을 탭이 보일 때마다 다시 열면
// AUTH·SUBSCRIBE·거절이 끝없이 되풀이되고, 붙는 중인 접속을 갈아 끼우면 함께 오는 online·visibilitychange가 서로를 끊는다.
// 진짜 TC_API.realtime.connect에 가짜 소켓만 꽂는다(재시도 간격만 짧게) — 거절·포기를 흉내 내지 않고 실제로 일으킨다.
function bootLive(){
  const w = boot();
  const made = [];
  class FakeSocket {
    constructor(url) { this.url = url; this.sent = []; this.closed = null; made.push(this); }
    send(raw) { this.sent.push(JSON.parse(raw)); }
    close(code) { if (this.closed) return; this.closed = code || 1000; if (this.onclose) this.onclose({ code: this.closed }); }
    open() { if (this.onopen) this.onopen(); }
    deliver(msg) { if (this.onmessage) this.onmessage({ data: JSON.stringify(msg) }); }
  }
  w.FakeSocket = FakeSocket;
  w.eval(`user={id:'u1'}; store.trips=[{id:'t1',name:'스페인',days:[{spots:[]}]}]; store.activeId='t1';
    syncMeta={t1:{revision:3,status:'clean'}};
    apiToken=async()=>'tok';`);
  w.TC_API_ME = async () => ({
    data: { trips: [{ id: 't1', role: 'EDITOR', memberCount: 3, owner: false }],
            realtime: { provider: 'TRIPCANVAS', url: 'wss://api.test/ws' } }, error: null
  });
  w.eval(`TC_API.me=window.TC_API_ME;
    const realConnect=TC_API.realtime.connect;
    TC_API.realtime={connect:(o)=>realConnect(Object.assign({},o,{socketImpl:window.FakeSocket,retryMs:1}))};
    pullActiveIfShared=()=>{}; flushPendingSync=async()=>{}; cloudSyncActive=()=>{};   // 여기서 보는 것은 실시간 접속뿐이다`);
  const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
  const wake = async () => {   // 휴대폰이 깨어날 때처럼 둘이 함께 온다
    w.document.dispatchEvent(new w.Event('visibilitychange'));
    w.dispatchEvent(new w.Event('online'));
    await tick();
  };
  const subscribe = async (s) => { s.open(); await tick(); s.deliver({ type: 'READY' }); s.deliver({ type: 'SUBSCRIBED', tripId: 't1' }); };
  return { w, made, tick, wake, subscribe };
}

test('통합: 실시간이 포기한 뒤에는 탭이 다시 보이거나 네트워크가 돌아오면 다시 붙는다 — 붙어 있거나 붙는 중이면 그대로', { skip: noJsdom }, async () => {
  const { w, made, tick, wake, subscribe } = bootLive();
  await w.eval(`refreshTripRoles()`);
  await tick();
  assert.equal(made.length, 1);
  // 붙는 중 — online과 visibilitychange가 함께 와도 방금 연 접속을 끊지 않는다
  await wake();
  assert.equal(made.length, 1, '붙는 중인 접속은 그대로 둔다');
  assert.equal(made[0].closed, null);
  await subscribe(made[0]);
  assert.match(w.document.getElementById('liveState').textContent, /실시간/);
  await wake();
  assert.equal(made.length, 1, '살아 있는 접속은 그대로 둔다');
  // 네트워크가 끊겨 재시도를 다 쓰고 멈췄다
  made[0].close(1006);
  for (let i = 1; i <= 5; i++) { while (made.length <= i) await tick(2); made[i].close(1006); }
  await tick(20);
  assert.equal(made.length, 6, '몇 번만 다시 붙고 멈춘다');
  assert.equal(w.eval(`liveConn.state()`), 'gave-up');
  // 탭이 다시 보이면 새로 붙는다 — 함께 온 online은 그 접속을 끊지 않는다
  await wake();
  assert.equal(made.length, 7, '포기한 접속은 다시 붙는다(한 번만)');
  assert.equal(made[6].closed, null);
  await subscribe(made[6]);
  assert.deepEqual(made[6].sent.find(m => m.type === 'SUBSCRIBE'), { type: 'SUBSCRIBE', tripId: 't1' });
  assert.match(w.document.getElementById('liveState').textContent, /실시간/);
  // 볼 여행이 없으면(로그아웃) 아무것도 열지 않는다
  w.eval(`user=null; tripRoles={}; updateCollabUI();`);
  await wake();
  assert.equal(made.length, 7);
  w.close();
});

test('통합: 서버가 거절한 실시간은 탭이 다시 보이거나 네트워크가 돌아와도 다시 열지 않는다', { skip: noJsdom }, async () => {
  // 구독 거절(멤버에서 빠짐) — 서버는 ERROR FORBIDDEN만 보내고 소켓을 닫지 않는다
  {
    const { w, made, tick, wake } = bootLive();
    await w.eval(`refreshTripRoles()`);
    await tick();
    made[0].open(); await tick();
    made[0].deliver({ type: 'READY' });
    made[0].deliver({ type: 'ERROR', code: 'FORBIDDEN', tripId: 't1' });
    assert.equal(made[0].closed, 1000, '거절당한 접속은 닫는다');
    for (let i = 0; i < 3; i++) await wake();
    assert.equal(made.length, 1, '거절은 다시 붙어도 같은 답이다 — 새 소켓을 만들지 않는다');
    w.close();
  }
  // 인증 거절(세션 무효) — 4401로 닫힌다
  {
    const { w, made, tick, wake } = bootLive();
    await w.eval(`refreshTripRoles()`);
    await tick();
    made[0].open(); await tick();
    made[0].close(4401);
    for (let i = 0; i < 3; i++) await wake();
    assert.equal(made.length, 1, '4401도 다시 열지 않는다');
    // 로그아웃했다 다시 들어오면(liveKey가 바뀐다) 그때 새로 붙는다
    w.eval(`user=null; tripRoles={}; updateCollabUI(); user={id:'u1'};`);
    await w.eval(`refreshTripRoles()`);
    await tick();
    assert.equal(made.length, 2, '로그인이 바뀌면 새로 붙는다');
    w.close();
  }
});

// ── 함께 움직이지 않는 시간 (6단계 · §25~§27) ────────────────────────────────

const SU1 = '11111111-1111-4111-8111-111111111111';
const SU2 = '22222222-2222-4222-8222-222222222222';

test('통합: 갈린 후보를 자유시간으로 분리하면 같은 시간에 나란한 일정 두 개와 합류가 생긴다(§25~§27)', { skip: noJsdom }, async () => {
  const w = boot();
  const rpc = [];
  const tick = () => new Promise(r => setTimeout(r, 0));
  const row = () => ({ id: 1, title: '캄프 누', status: 'PROPOSED', lat: 41.38, lng: 2.12,
    must_count: 1, ok_count: 0, pass_count: 1, my_reaction: 'MUST', proposed_by_label: '민수', mine: true,
    created_at: '2026-01-01',
    reactions: [{ user_id: SU1, name: '민수', reaction: 'MUST', me: true },
                { user_id: SU2, name: '영희', reaction: 'PASS', me: false }] });
  w.eval(`user={id:'u1'}; store.trips=[{id:'t1',name:'스페인',days:[{title:'첫날',spots:[]}]}]; store.activeId='t1';
    syncMeta={t1:{revision:3,status:'clean'}}; tripRoles={t1:{role:'EDITOR',count:2,owner:false,serverId:''}}; candTripId='t1';
    tripMembers=[{user_id:'${SU1}',display_name:'민수',me:true},{user_id:'${SU2}',display_name:'영희',me:false}];`);
  w.sb = { rpc: async (name, args) => { rpc.push([name, args]); return { data: name === 'list_trip_candidates' ? [row()] : true, error: null }; } };
  w.eval(`sb=window.sb; TC_API.rpc=window.sb.rpc;`);
  await w.eval(`renderCandidates()`);

  const opts = [...w.document.querySelectorAll('#candList .candOption')];
  const split = opts.find(o => o.dataset.option === 'SPLIT');
  const btn = split.querySelector('button');
  assert.ok(btn, 'user_id가 있으면 분리를 실제로 만들 수 있다');
  btn.click();
  await tick();
  pickDayOption(w, 1);
  await tick(); await tick(); await tick();

  const spots = w.eval(`JSON.stringify(store.trips[0].days[0].spots)`);
  const parsed = JSON.parse(spots);
  assert.equal(parsed.length, 3, '가는 쪽 · 자유시간 · 합류');
  assert.equal(parsed[0].name, '캄프 누');
  assert.deepEqual(parsed[0].who, [SU1], '꼭 가고 싶은 사람');
  assert.equal(parsed[1].name, '자유시간');
  assert.deepEqual(parsed[1].who, [SU2]);
  assert.equal(parsed[0].split, parsed[1].split, '같은 묶음이라 나란히 일어난다');
  assert.ok(parsed[0].split, '묶음 키가 있다');
  assert.equal(parsed[2].reunion, true);
  assert.equal(parsed[2].split, undefined, '합류는 묶음 밖 — 다 모인 뒤다');
  // 후보는 일정에 들어간 것으로 표시된다
  assert.equal(rpc.filter(r => r[0] === 'manage_trip_candidate').pop()[1].p_action, 'SCHEDULE');
  w.close();
});

test('통합: 일자 카드가 참여자와 합류를 보이고, 나란한 줄에 표시를 붙인다', { skip: noJsdom }, async () => {
  const w = boot();
  w.eval(`user={id:'u1'}; tripMembers=[{user_id:'${SU1}',display_name:'민수',me:true},{user_id:'${SU2}',display_name:'영희',me:false}];`);
  withTrip(w, JSON.stringify([{ title: '첫날', spots: [
    { name: '캄프 누', city: 'BCN', lat: 41.38, lng: 2.12, stayMin: 120, split: 'sp1', who: [SU1] },
    { name: '쇼핑', city: 'BCN', lat: 41.39, lng: 2.16, stayMin: 120, split: 'sp1', who: [SU2] },
    { name: '카탈루냐 광장', city: 'BCN', lat: 41.387, lng: 2.17, reunion: true }
  ] }]));
  w.eval(`render()`);
  const rows = [...w.document.querySelectorAll('#sidebar .spotList .spot')];
  assert.equal(rows.length, 3, '나란한 가지도 .spotList의 자식 수는 장소 수와 같다 — 드래그 인덱스가 어긋나면 안 된다');
  assert.ok(rows[0].classList.contains('inSplit'));
  assert.ok(rows[1].classList.contains('inSplit'));
  assert.equal(rows[0].dataset.split, 'sp1');
  assert.ok(rows[2].classList.contains('isReunion'));
  assert.match(rows[0].querySelector('.whoChip').textContent, /나/, '나는 "나"로 부른다');
  assert.match(rows[1].querySelector('.whoChip').textContent, /영희/);
  assert.ok(rows[2].querySelector('.reunionChip'), '합류 배지');
  // 나란한 두 줄은 같은 시각에서 시작한다 — 뒤에 줄서지 않는다
  const etas = rows.slice(0, 2).map(r => r.querySelector('.spotTime').textContent.replace(/[^\d:]/g, ''));
  assert.equal(etas[0], etas[1], '가지는 서로의 시간을 밀지 않는다');
  w.close();
});

test('통합: 참여자를 고르지 않으면 모두이고, 편집해도 분리·합류 표시가 떨어지지 않는다', { skip: noJsdom }, async () => {
  const w = boot();
  w.eval(`user={id:'u1'}; tripRoles={__it__:{role:'EDITOR',count:2,owner:false,serverId:''}};
    syncMeta={__it__:{revision:3,status:'clean'}};
    tripMembers=[{user_id:'${SU1}',display_name:'민수',me:true},{user_id:'${SU2}',display_name:'영희',me:false}];`);
  // 저장은 클라우드 동기화를 부른다 — 통하지 않는 sb를 두면 재시도 타이머가 남아 러너가 끝나지 않는다
  w.sb = { rpc: async () => ({ data: [], error: null }),
    from: () => ({ upsert: async () => ({ data: null, error: null }), select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }) }) };
  w.eval(`sb=window.sb; TC_API.rpc=window.sb.rpc;`);
  withTrip(w, JSON.stringify([{ title: '첫날', spots: [
    { name: '캄프 누', city: 'BCN', lat: 41.38, lng: 2.12, stayMin: 120, split: 'sp1', who: [SU1] }
  ] }]));
  w.eval(`render(); openSpotModal(0,0)`);

  const chips = [...w.document.querySelectorAll('#spotWho .whoChipBtn')];
  assert.equal(w.document.getElementById('spotWhoSection').style.display, 'block', '함께하는 여행에서만 보인다');
  assert.deepEqual(chips.map(c => c.textContent), ['모두', '나', '영희']);
  assert.ok(chips[1].classList.contains('active'), '지금 참여자가 켜져 있다');

  // 메모만 고쳐 저장해도 묶음이 유지된다
  w.document.getElementById('spotDesc').value = '메모만 수정';
  w.document.getElementById('spotSave').click();
  let s = JSON.parse(w.eval(`JSON.stringify(trip().days[0].spots[0])`));
  assert.equal(s.split, 'sp1', '묶음은 이 모달에서 만들지도 지우지도 않는다');
  assert.deepEqual(s.who, [SU1]);

  // '모두'를 누르면 참여자가 비고, 그게 곧 모든 여행자다
  w.eval(`openSpotModal(0,0)`);
  w.document.querySelector('#spotWho .whoChipBtn').click();
  w.document.getElementById('spotSave').click();
  s = JSON.parse(w.eval(`JSON.stringify(trip().days[0].spots[0])`));
  assert.equal('who' in s, false, '기본값은 저장하지 않는다');
  w.eval(`render()`);
  assert.equal(w.document.querySelector('#sidebar .spot .whoChip'), null, '모두일 때는 아무 표시도 하지 않는다');
  w.close();
});

test('통합: 전원을 고르면 모두로 저장되고, 나간 사람의 id는 이름만 고쳐도 사라지지 않는다', { skip: noJsdom }, async () => {
  const w = boot();
  w.eval(`user={id:'u1'}; tripRoles={__it__:{role:'EDITOR',count:2,owner:false,serverId:''}};
    syncMeta={__it__:{revision:3,status:'clean'}};
    tripMembers=[{user_id:'${SU1}',display_name:'민수',me:true},{user_id:'${SU2}',display_name:'영희',me:false}];`);
  w.sb = { rpc: async () => ({ data: [], error: null }),
    from: () => ({ upsert: async () => ({ data: null, error: null }), select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }) }) };
  w.eval(`sb=window.sb; TC_API.rpc=window.sb.rpc;`);
  withTrip(w, JSON.stringify([{ title: '첫날', spots: [
    { name: '캄프 누', city: 'BCN', lat: 41.38, lng: 2.12, stayMin: 120, who: [SU1] },
    { name: '사그라다', city: 'BCN', lat: 41.40, lng: 2.17, stayMin: 60, who: ['left-the-trip'] }
  ] }]));

  // 전원을 고르면 '모두'와 같은 뜻이다 — 두 모양으로 저장하면 whoKey가 갈려 갈라지지 않은 하루가 분리돼 보인다
  w.eval(`render(); openSpotModal(0,0)`);
  const chips = [...w.document.querySelectorAll('#spotWho .whoChipBtn[data-uid]')];
  chips[1].click();                                   // 나 + 영희 = 전원
  w.document.getElementById('spotSave').click();
  let s0 = JSON.parse(w.eval(`JSON.stringify(trip().days[0].spots[0])`));
  assert.equal('who' in s0, false, '전원을 고르면 모두로 되돌아간다');

  // 칩이 없는 id(나간 사람)는 손대지 않은 저장에서 살아남는다 — 이름만 고쳤는데 참여자가 바뀌면 안 된다
  w.eval(`openSpotModal(0,1)`);
  w.document.getElementById('spotName').value = '사그라다 파밀리아';
  w.document.getElementById('spotSave').click();
  const s1 = JSON.parse(w.eval(`JSON.stringify(trip().days[0].spots[1])`));
  assert.equal(s1.name, '사그라다 파밀리아');
  assert.deepEqual(s1.who, ['left-the-trip'], '칩에서 다시 읽으면 조용히 사라진다');
  w.close();
});

// ── 붙여넣기: 확인 전에는 아무것도 저장되지 않는다 ──
//
// 이것이 이 화면의 계약이다(§밖에서 들어온 것은 확인 없이 저장하지 않는다).
// 2026-09-07 이전에는 붙여넣는 즉시 여행이 만들어졌고, 무엇이 어떻게 들어갔는지 볼 방법이 없었다.

const PASTED_TEXT = [
  '[day1] 7월 21일(수) — 가루이자와 도착',
  '',
  '* 오전~오후｜이동',
  '* 오후｜규카루이자와 긴자 거리',
  '늦은 점심을 먹고 산책.',
  '* 08:00~09:00｜아침 식사'
].join('\n');

/** 좌표 조회를 가짜로 — 실제 네트워크·SDK 없이 미리보기 배선만 본다. 어떤 도시로 좁혔는지도 기록한다 */
function stubGeocode(w, results) {
  w.eval(`window.__geo=[]; geocodeCandidates=async(name,city)=>{ window.__geo.push({name,city}); return (${JSON.stringify(results)})[name]||[]; };`);
}
/** 조회한 이름만 (도시까지 볼 때는 window.__geo를 직접 본다) */
function geoNames(w) { return w.eval('JSON.stringify(window.__geo.map(g=>g.name))') && JSON.parse(w.eval('JSON.stringify(window.__geo.map(g=>g.name))')); }

test('붙여넣기: 미리보기가 뜨고, 확인 전에는 여행이 만들어지지 않는다', { skip: noJsdom }, async () => {
  const w = boot();
  stubGeocode(w, {});
  const before = w.eval('store.trips.length');
  w.document.getElementById('pasteText').value = PASTED_TEXT;
  w.document.getElementById('pasteTarget').value = 'new';
  await w.eval('runPaste()');

  assert.ok(w.document.getElementById('pastePvBg').classList.contains('show'), '미리보기가 떠야 한다');
  assert.equal(w.eval('store.trips.length'), before, '아직 아무것도 저장되지 않는다');
  assert.equal(w.eval('pv.rows.length'), 3, '읽은 줄은 전부 목록에 남는다 — 버리지 않는다');
  // 장소로 보이는 줄만 기본 체크. '이동'·'아침 식사'는 사람이 고른다
  assert.deepEqual(w.eval('pv.rows.map(r=>r.include)'), [false, true, false]);
});

test('붙여넣기: 담기로 한 줄만 좌표를 찾는다 (활동·이동은 조회하지 않는다)', { skip: noJsdom }, async () => {
  const w = boot();
  stubGeocode(w, { '규카루이자와 긴자 거리': [{ name: '규카루이자와 긴자', addr: '나가노현', city: '가루이자와', lat: 36.35, lng: 138.6 }] });
  w.document.getElementById('pasteText').value = PASTED_TEXT;
  await w.eval('runPaste()');
  await w.eval('pvGeocodeAll()');

  assert.deepEqual(geoNames(w), ['규카루이자와 긴자 거리'], '체크된 줄만 조회한다');
  assert.equal(w.eval('pv.rows[1].geo.pick.lat'), 36.35);
});

test('붙여넣기: 담은 것만 여행이 되고 담지 않은 줄은 메모로 남는다', { skip: noJsdom }, async () => {
  const w = boot();
  stubGeocode(w, { '규카루이자와 긴자 거리': [{ name: '규카루이자와 긴자', addr: '나가노현', city: '가루이자와', lat: 36.35, lng: 138.6 }] });
  w.document.getElementById('pasteText').value = PASTED_TEXT;
  await w.eval('runPaste()');
  await w.eval('pvGeocodeAll()');
  w.document.getElementById('pvName').value = '가루이자와';
  w.eval('pvCommit()');

  const trip = w.eval('JSON.stringify(store.trips[store.trips.length-1])');
  const t = JSON.parse(trip);
  assert.equal(t.name, '가루이자와');
  assert.equal(t.days[0].spots.length, 1, '담기로 한 한 곳만 일정이 된다');
  assert.equal(t.days[0].spots[0].name, '규카루이자와 긴자 거리', '이름은 내가 본 그대로 들어간다');
  assert.equal(t.days[0].spots[0].lat, 36.35);
  // 담지 않은 줄을 버리지 않는다 — 원문이 그 날 메모에 남는다
  assert.ok(t.days[0].note.includes('이동'));
  assert.ok(t.days[0].note.includes('아침 식사'));
  assert.ok(!w.document.getElementById('pastePvBg').classList.contains('show'));
});

// 자정('밤 12시')을 그 날 맨 앞 00:00으로 못박으면 고정 도착이 시계를 되감아 뒤 장소의 ETA가 전부 틀린다.
// 미리보기는 담는 줄의 모호 이유를 보이지 않으므로(웹·iOS 같다) 경고에 기대지 않고 값으로 막는다 — 시각을 비우고 적힌 그대로를 설명에 남긴다
test('붙여넣기: 자정 시각은 고정 도착이 되지 않고 적힌 그대로 설명에 남는다', { skip: noJsdom }, async () => {
  const w = boot();
  stubGeocode(w, { '돈키호테 시부야': [{ name: '돈키호테 시부야', addr: '도쿄', city: '도쿄', lat: 35.66, lng: 139.7 }] });
  w.document.getElementById('pasteText').value = '[day1] 도착\n- 밤 12시 | 돈키호테 시부야';
  await w.eval('runPaste()');
  await w.eval('pvGeocodeAll()');
  assert.equal(w.eval('pv.rows[0].include'), true, '장소 줄이라 기본으로 담긴다');
  const row = w.document.querySelector('#pvList .pvRow');
  assert.equal(row.querySelector('.pvTime').textContent, '', '미리보기에 00:00을 보이지 않는다');
  assert.ok(row.textContent.includes('밤 12시'), '적힌 시각은 설명으로 보인다');
  w.eval('pvCommit()');
  const spot = JSON.parse(w.eval('JSON.stringify(store.trips[store.trips.length-1].days[0].spots[0])'));
  assert.equal(spot.name, '돈키호테 시부야');
  assert.equal(spot.at, undefined, '고정 도착 시각을 만들지 않는다');
  assert.equal(spot.desc, '밤 12시');
});

test('붙여넣기: 이름을 고치면 그 이름으로 다시 찾는다', { skip: noJsdom }, async () => {
  const w = boot();
  stubGeocode(w, { '하루니레 테라스': [{ name: '하루니레 테라스', addr: '나가노현', city: '가루이자와', lat: 36.35, lng: 138.6 }] });
  w.document.getElementById('pasteText').value = '[day1] 도착\n- 하루니레';
  await w.eval('runPaste()');
  await w.eval('pvGeocodeAll()');
  assert.equal(w.eval('pv.rows[0].geo.pick'), null, '못 찾으면 찾은 척하지 않는다');

  w.eval("pv.rows[0].name='하루니레 테라스'; pv.rows[0].geo={state:'idle',cands:[],pick:null};");
  await w.eval('pvGeocodeAll()');
  assert.equal(w.eval('pv.rows[0].geo.pick.lat'), 36.35);
});

test('붙여넣기: 연도가 없으면 그 사실을 화면이 말한다', { skip: noJsdom }, async () => {
  const w = boot();
  stubGeocode(w, {});
  w.document.getElementById('pasteText').value = '[day1] 7월 21일(수) 도착\n- 어떤 곳';
  await w.eval('runPaste()');
  assert.match(w.document.getElementById('pvStartWarn').textContent, /연도/);
  assert.match(w.document.getElementById('pvStart').value, /^\d{4}-07-21$/);
});

test('붙여넣기: 이미 찾은 장소의 도시로 다음 줄을 좁힌다 (일자 제목을 도시로 찍지 않는다)', { skip: noJsdom }, async () => {
  const w = boot();
  // 첫 줄은 찾히고, 둘째 줄은 도시를 알아야 찾힌다
  stubGeocode(w, { '쿠모바 연못': [{ name: '쿠모바 연못', addr: '나가노', city: '가루이자와', lat: 36.35, lng: 138.6 }] });
  w.document.getElementById('pasteText').value = '[day1] 7월 22일(목) — 쿠모바 연못·하루니레 테라스\n- 쿠모바 연못\n- 하루니레 테라스';
  await w.eval('runPaste()');
  await w.eval('pvGeocodeAll()');

  const calls = JSON.parse(w.eval('JSON.stringify(window.__geo)'));
  // 첫 조회는 앵커가 없다(여행 이름도 비었다). 일자 제목의 '쿠모바'를 도시로 찍으면 안 된다
  assert.equal(calls[0].city, '');
  // 한 곳을 찾은 뒤에는 그 도시로 좁힌다
  assert.equal(calls[1].city, '가루이자와');
  assert.equal(w.eval('pv.learnedCity'), '가루이자와');
});

test('붙여넣기: 앵커를 뒤늦게 알면 못 찾았던 줄을 한 번 더 본다', { skip: noJsdom }, async () => {
  const w = boot();
  stubGeocode(w, {
    '하루니레 테라스': [{ name: '하루니레 테라스', addr: '나가노', city: '가루이자와', lat: 36.35, lng: 138.6 }]
  });
  w.document.getElementById('pasteText').value = '[day1] 도착\n- 톰보노유 온천\n- 하루니레 테라스';
  await w.eval('runPaste()');
  await w.eval('pvGeocodeAll()');

  const calls = JSON.parse(w.eval('JSON.stringify(window.__geo)'));
  const retry = calls.filter(c => c.name === '톰보노유 온천');
  assert.equal(retry.length, 2, '앵커 없이 한 번, 알게 된 도시로 한 번');
  assert.equal(retry[1].city, '가루이자와');
  // 두 번째도 못 찾으면 못 찾은 채로 둔다 — 찾은 척하지 않는다
  assert.equal(w.eval('pv.rows[0].geo.pick'), null);
});

test('붙여넣기: 날짜가 순서와 어긋나면 고치지 않고 말한다', { skip: noJsdom }, async () => {
  const w = boot();
  stubGeocode(w, {});
  // 2일차가 하루 건너뛴다 (7/21 → 7/23)
  w.document.getElementById('pasteText').value = '[day1] 7월 21일 도착\n- 어떤 곳\n[day2] 7월 23일 이튿날\n- 다른 곳';
  await w.eval('runPaste()');
  // 빈 날을 넣지 않고 순서대로 두기로 고르면(2026-10-03 — 기본은 빈 날 넣기) 어긋남을 말한다
  const keep = w.document.querySelector('#pvLayout input[value="keep"]');
  keep.checked = true; keep.dispatchEvent(new w.Event('change'));

  const heads = w.eval("JSON.stringify([...document.querySelectorAll('.pvDay')].map(e=>e.textContent))");
  const [d1, d2] = JSON.parse(heads);
  assert.ok(!d1.includes('⚠️'), '첫날은 어긋날 수 없다');
  assert.match(d2, /글에는 7\/23 \([월화수목금토일]\)인데 순서로는 7\/22 \([월화수목금토일]\)/);
  // 말할 뿐 고치지 않는다 — 읽은 날짜는 그대로다
  assert.equal(w.eval('pv.draft.days[1].date').slice(5), '07-23');
});

test('붙여넣기: 머리글의 요일이 날짜와 다르면 미리보기 머리글 아래에 ⚠️ 한 줄로 말한다', { skip: noJsdom }, async () => {
  const w = boot();
  stubGeocode(w, {});
  w.eval("TC_INTAKE.parseItinerary=((f)=>(t,o)=>f(t,Object.assign({},o,{year:2026})))(TC_INTAKE.parseItinerary);");
  w.document.getElementById('pasteText').value = '## 7월 22일(목) 도착\n- 어떤 곳\n## 7월 23일(목) 이튿날\n- 다른 곳';
  await w.eval('runPaste()');
  const heads = [...w.document.querySelectorAll('.pvDay')].map(e => e.textContent);
  assert.match(heads[0], /^Day 1 · 7\/22 \(수\)/, '일자는 Day N, 날짜는 M/D (요일)');
  const warns = [...w.document.querySelectorAll('.pvDayWarn')].map(e => e.textContent);
  assert.equal(warns.length, 1, '맞는 날(7/23 목)에는 붙지 않는다');
  assert.match(warns[0], /\(목\).*수요일/);
  assert.equal(w.eval('pv.draft.days[0].date'), '2026-07-22', '말할 뿐 날짜를 고치지 않는다');
});

test('붙여넣기: AI에게 시킬 프롬프트를 복사해 준다', { skip: noJsdom }, async () => {
  const w = boot();
  w.eval("window.__copied=null; Object.defineProperty(navigator,'clipboard',{value:{writeText:async(t)=>{window.__copied=t;}},configurable:true});");
  w.document.getElementById('aiPromptCopy').click();
  await new Promise((r) => setTimeout(r, 0));

  const copied = w.eval('window.__copied');
  assert.ok(copied, '복사가 일어난다');
  // 파서가 마크다운·표·'오후 3시'를 읽으므로 형식을 강요하지 않는다 —
  // 대신 **파서가 못 메우는 것**을 부탁한다. 이게 빠지면 좌표를 못 찾아 '위치 지정'으로 남는다.
  assert.match(copied, /지도에서 검색되는 정식 상호/, '지오코딩되는 이름을 달라고 말한다');
  assert.match(copied, /한 줄에 한 곳/, '한 줄에 여러 곳이 있으면 갈라낼 수 없다');
  assert.match(copied, /날짜/, '일자 머리글에 날짜가 있어야 일정에 얹힌다');
  assert.match(copied, /모르는 시각은 비워 둬/, '없는 시각을 지어내게 하지 않는다');
});

test('붙여넣기: 클립보드가 막히면 삼키지 않고 칸에 넣어 준다', { skip: noJsdom }, async () => {
  const w = boot();
  w.eval("Object.defineProperty(navigator,'clipboard',{value:{writeText:async()=>{throw new Error('denied');}},configurable:true});");
  w.document.getElementById('aiPromptCopy').click();
  await new Promise((r) => setTimeout(r, 0));

  assert.match(w.document.getElementById('pasteText').value, /지도에서 검색되는 정식 상호/, '복사가 안 되면 직접 복사할 수 있게 남긴다');
});

// ── 새 여행: 두 가지만 묻는다 ──
//
// 예전에는 이름 하나를 prompt로 묻고 **여행 설정 모달**(버전 기록·삭제 버튼이 있는 화면)을 띄웠다.
// 처음 온 사람을 맞이하는 화면이 아니었고, 며칠짜리인지 묻지 않아 빈 일자 하나로 시작했다.

test('새 여행: 어디로·언제를 묻고, 일자를 그만큼 만든다', { skip: noJsdom }, async () => {
  const w = boot();
  w.eval("store.trips=[]; store.activeId=null;");
  w.document.getElementById('newTripBtn').click();
  assert.ok(w.document.getElementById('newTripBg').classList.contains('show'), '만들기 모달이 뜬다');

  const city = w.document.getElementById('ntCity');
  city.value = '가루이자와';
  city.dispatchEvent(new w.Event('input'));
  assert.equal(w.document.getElementById('ntName').value, '가루이자와 여행', '도시가 이름을 지어 준다');

  w.document.getElementById('ntStart').value = '2026-07-21';
  w.document.getElementById('ntDays').value = '4';
  w.document.getElementById('ntDays').dispatchEvent(new w.Event('input'));
  assert.match(w.document.getElementById('ntRange').textContent, /7\/21 → 7\/24 · 4일/, '끝나는 날을 보여 준다');

  w.document.getElementById('ntRun').click();
  const created = JSON.parse(w.eval('JSON.stringify(store.trips[store.trips.length-1])'));
  assert.equal(created.name, '가루이자와 여행');
  assert.equal(created.start, '2026-07-21');
  assert.equal(created.days.length, 4, '며칠인지 물었으면 그만큼 만든다');
  assert.deepEqual(created.days[0].spots, []);
  // 이동수단은 고른 것으로 — 기본은 대중교통이다(무조건 자차면 도시 여행의 시각이 비현실적이었다, 2026-10-03)
  assert.equal(w.document.getElementById('ntMode').value, 'transit');
  assert.ok(created.days.every((d) => d.mode === 'transit'), '모든 날의 기본 수단이 고른 수단이다');
  assert.ok(!w.document.getElementById('newTripBg').classList.contains('show'));
  // 여행 설정 모달로 맞이하지 않는다
  assert.ok(!w.document.getElementById('tripModalBg').classList.contains('show'));
});

test('새 여행: 빈 여행에서 장소 담기는 첫 걸음 카드 하나가 권한다', { skip: noJsdom }, () => {
  // 2026-10-03 UX 검토 — 지도 '첫 장소 검색', 카드 '장소 담기', '＋ 장소 추가'가 같은 일을 세 번 권했다
  const w = boot();
  w.eval("store.trips.push({id:'empty1',name:'빈 여행',start:'2026-07-21',days:[{spots:[]},{spots:[]}]}); store.activeId='empty1'; render(); updateMapEmpty();");
  const card0 = w.document.querySelectorAll('.dayCard')[0];
  assert.ok(card0.querySelector('.firstStep'), '첫 걸음 카드가 있다');
  assert.equal(card0.querySelector('.addSpotBtn'), null, '같은 날에 ＋ 장소 추가를 또 두지 않는다');
  assert.equal(w.document.getElementById('mapEmptySearch').hidden, true, '지도 빈 화면은 안내만 한다');
  assert.ok(!/🔍/.test(card0.querySelector('.firstStep').textContent), '이모지 대신 선 아이콘');
  w.eval('dismissFirstStep(); updateMapEmpty();');
  assert.ok(w.document.querySelectorAll('.dayCard')[0].querySelector('.addSpotBtn'), '안내를 닫으면 평소 버튼이 돌아온다');
  assert.equal(w.document.getElementById('mapEmptySearch').hidden, false);
  w.close();
});

test('다듬기: 빈 일자 제목·여행 목록의 샘플 표시·장소 추가 화면의 도시 예시와 위치 문구', { skip: noJsdom }, () => {
  // 2026-10-03 UX 검토
  const w = boot();
  w.eval("store.trips=[sampleTrip(),{id:'t2',name:'🇯🇵 도쿄 여행',start:'2026-07-21',days:[{spots:[]}]}]; store.activeId='t2'; render();");
  assert.equal(w.document.querySelector('.dayTitle').textContent.trim().replace(/^⠿\s*/, ''), 'Day 1', '제목이 없으면 점을 남기지 않는다');
  w.eval('openTripList()');
  const rows = Array.from(w.document.querySelectorAll('#tripListBody .tripRow'));
  assert.ok(rows.some((r) => /스페인/.test(r.textContent) && r.querySelector('.sampleTag')), '샘플은 샘플이라고 표시한다');
  assert.ok(!rows.some((r) => /도쿄/.test(r.textContent) && r.querySelector('.sampleTag')));
  assert.ok(!w.document.getElementById('tripListClose').classList.contains('primary'), '닫기는 주 버튼이 아니다');
  w.eval('openSpotModal(0,-1)');
  assert.equal(w.document.getElementById('spotCity').placeholder, '예: 도쿄', '도시 예시는 이 여행의 도시');
  assert.match(w.document.getElementById('coordHint').textContent, /^위치: 아직 없어요/);
  assert.ok(!/좌표/.test(w.document.getElementById('coordHint').textContent));
  w.close();
});

test('새 여행: 이름을 안 적어도 막지 않는다', { skip: noJsdom }, async () => {
  const w = boot();
  w.eval("store.trips=[]; store.activeId=null;");
  w.document.getElementById('newTripBtn').click();
  w.document.getElementById('ntStart').value = '2026-07-21';
  w.document.getElementById('ntRun').click();

  const created = JSON.parse(w.eval('JSON.stringify(store.trips[store.trips.length-1])'));
  assert.equal(created.name, '새 여행');
  assert.equal(created.days.length, 3, '기본 3일');
});

test('새 여행: 이름을 직접 고치면 도시가 덮어쓰지 않는다', { skip: noJsdom }, async () => {
  const w = boot();
  w.document.getElementById('newTripBtn').click();
  const name = w.document.getElementById('ntName');
  name.value = '엄마랑 둘이';
  name.dispatchEvent(new w.Event('input'));
  const city = w.document.getElementById('ntCity');
  city.value = '제주';
  city.dispatchEvent(new w.Event('input'));
  assert.equal(name.value, '엄마랑 둘이');
});

// ── 만든 다음 한 걸음 ──

test('다음 한 걸음: 빈 여행에만, 첫 일자에만 뜬다', { skip: noJsdom }, async () => {
  const w = boot();
  w.eval("store.trips=[]; store.activeId=null;");
  w.document.getElementById('newTripBtn').click();
  w.document.getElementById('ntStart').value = '2026-07-21';
  w.document.getElementById('ntDays').value = '2';
  w.document.getElementById('ntRun').click();

  assert.equal(w.document.querySelectorAll('.firstStep').length, 1, '일자마다 반복하지 않는다');
  assert.match(w.document.querySelector('.firstStep').textContent, /어디부터/);

  // 장소가 하나라도 담기면 사라진다
  w.eval("trip().days[0].spots.push({name:'성산일출봉',city:'제주',lat:33.4,lng:126.9}); render();");
  assert.equal(w.document.querySelectorAll('.firstStep').length, 0);
});

test('빈 여행: "어디부터 가볼까요?"는 한 번만 묻고, 위치 못 찾은 장소가 있으면 지도 쪽이 그 사실을 말한다', { skip: noJsdom }, async () => {
  const w = boot();
  w.eval("store.trips=[]; store.activeId=null;");
  w.document.getElementById('newTripBtn').click();
  w.document.getElementById('ntStart').value = '2026-07-21';
  w.document.getElementById('ntRun').click();
  const asks = ['sidebar', 'mapEmpty'].map((id) => w.document.getElementById(id).textContent.split('어디부터 가볼까요?').length - 1).reduce((a, b) => a + b, 0);
  assert.equal(asks, 1, '일정 카드와 지도 빈 화면이 같은 질문을 두 번 하지 않는다');
  assert.equal(w.document.getElementById('mapEmpty').hidden, false);

  // 담았는데 위치를 못 찾았다 — 새 장소 검색이 아니라 그 장소의 위치 지정으로 간다
  w.eval("commit(()=>{ trip().days[0].spots.push({name:'할머니 국숫집',city:'도쿄'},{name:'어느 카페',city:'도쿄'}); });");
  assert.equal(w.document.getElementById('mapEmptyTitle').textContent, '담은 2곳의 위치를 아직 못 찾았어요');
  const btn = w.document.getElementById('mapEmptySearch');
  assert.equal(btn.textContent, '위치 지정하기');
  btn.click();
  assert.ok(w.document.getElementById('spotModalBg').classList.contains('show'));
  assert.equal(w.document.getElementById('spotName').value, '할머니 국숫집', '위치가 없는 첫 장소를 연다');
  assert.equal(w.document.getElementById('spotSearch').value, '할머니 국숫집', '그 이름으로 바로 검색할 수 있게 채워 둔다');
  w.close();
});

test('샘플 여행: 샘플이라는 사실과 내 여행 만들기가 늘 보인다', { skip: noJsdom }, () => {
  const w = boot();
  w.eval("store={trips:[sampleTrip()],activeId:SAMPLE_TRIP_ID}; render();");
  const bar = w.document.getElementById('sampleBar');
  assert.equal(bar.hidden, false);
  assert.match(bar.textContent, /샘플 여행이에요/);
  w.document.getElementById('sampleNew').click();
  assert.ok(w.document.getElementById('newTripBg').classList.contains('show'), '내 여행 만들기로 간다');
  w.eval("store.trips.push({id:'mine',name:'내 여행',start:'2026-07-21',days:[{spots:[]}]}); store.activeId='mine'; render();");
  assert.equal(bar.hidden, true, '내 여행에서는 보이지 않는다');
  w.close();
});

test('샘플 여행: 이동 메모와 계산값을 가르고, 같은 이동을 두 번 적지 않으며, 저장 상태가 샘플임을 말한다', { skip: noJsdom }, () => {
  // 2026-10-02 UX 검토: Day 5에 메모 "460km · 약 4시간 20분"과 계산 "342.3km · 3시간 25분"이 같은 모양으로 나왔고,
  // 일자 간 이동이 머리글("이전 일정에서")과 첫 장소 행("이전 장소에서")에 두 번 나왔다.
  const w = boot();
  w.eval("store={trips:[sampleTrip()],activeId:SAMPLE_TRIP_ID}; activeDay=0; render();");
  const cards = w.document.querySelectorAll('#sidebar .dayCard');
  const day5 = cards[4];
  const memo = day5.querySelector('.driveMemo');
  assert.ok(memo, '사람이 적은 이동 설명은 메모로 표시한다');
  assert.match(memo.textContent, /^이동 메모.*460km/, '메모라고 밝힌다');
  assert.ok(!/이전 일정에서/.test(w.document.getElementById('sidebar').textContent), '머리글에 일자 간 이동을 또 적지 않는다');
  const firstLeg = day5.querySelector('.spot[data-si="0"] .spotLeg .legFrom');
  assert.equal(firstLeg.textContent, '숙소에서', '전날 숙소에서 오는 길이라고 말한다');
  assert.match(w.document.getElementById('saveState').textContent, /샘플 여행 · 이 기기에만 저장돼요/);
  assert.match(w.document.getElementById('sampleBar').textContent, /이 기기에만 남아요/, '저장 정책은 샘플 띠 한 줄이 말한다');
  assert.ok(w.document.getElementById('saveStateBar').classList.contains('srOnlyBar'), '같은 말을 두 줄로 보이지 않는다');
  assert.equal(w.document.querySelectorAll('.pxStart').length, 0, '예시 숙소에 가격 추적을 권하지 않는다');
  // 마지막 날: 마드리드 숙소에서 출발해 08:30에 공항
  const ctx = w.eval('(()=>{const c=dayContext(trip().days.length-1); return {anchor:c.anchor&&c.anchor.city, eta:c.timeline[0].eta};})()');
  assert.equal(ctx.anchor, '마드리드');
  assert.ok(ctx.eta <= 8 * 60 + 30);
  w.close();
});

test('구간 표시: 자차의 짧은 구간도 고른 수단의 거리·시간을 말한다', { skip: noJsdom }, () => {
  const w = boot();
  assert.equal(w.eval("legLabel({mode:'car',m:1400,sec:300})"), '↳1.4km · 5분');
  assert.match(w.eval("legTitle({mode:'car',m:1400,sec:300})"), /실제 도로 기준/);
  assert.equal(w.eval("legLabel({mode:'car',m:5000,sec:600})"), '↳5.0km · 10분');
  w.close();
});

test('다음 한 걸음: 닫으면 그 여행에서는 다시 뜨지 않는다', { skip: noJsdom }, async () => {
  const w = boot();
  w.eval("store.trips=[]; store.activeId=null;");
  w.document.getElementById('newTripBtn').click();
  w.document.getElementById('ntStart').value = '2026-07-21';
  w.document.getElementById('ntRun').click();
  assert.equal(w.document.querySelectorAll('.firstStep').length, 1);

  w.document.querySelector('.firstStepClose').click();
  assert.equal(w.document.querySelectorAll('.firstStep').length, 0);
  w.eval('render()');
  assert.equal(w.document.querySelectorAll('.firstStep').length, 0, '다시 그려도 뜨지 않는다');
});

// ── 첫 화면 ──
// 처음 온 사람의 말로 말한다. 그리고 한 번 닫으면 끝이 아니어야 한다.

test('첫 화면: 만들기가 먼저고, 붙여넣기가 무엇인지 한 줄로 말한다', { skip: noJsdom }, async () => {
  const w = boot();
  const actions = w.document.querySelector('.onboardingActions');
  const order = [...actions.querySelectorAll('button')].map((b) => b.id);
  assert.deepEqual(order, ['onboardNew', 'onboardPaste', 'onboardSample'], '만들기가 첫 번째다');
  assert.ok(actions.querySelector('#onboardNew').classList.contains('primary'));
  assert.match(actions.querySelector('.onboardNote').textContent, /AI·블로그·메일/);
});

test('첫 화면: 닫아도 다시 볼 수 있다', { skip: noJsdom }, async () => {
  const w = boot();
  w.document.getElementById('onboardSample').click();
  assert.equal(w.document.getElementById('onboarding').hidden, true);

  w.document.getElementById('onboardAgainBtn').click();
  assert.equal(w.document.getElementById('onboarding').hidden, false, '한 번 닫으면 끝이 아니다');
});

test('첫 화면: 만들기를 누르면 새 여행 모달이 뜬다', { skip: noJsdom }, async () => {
  const w = boot();
  w.document.getElementById('onboardNew').click();
  assert.equal(w.document.getElementById('onboarding').hidden, true);
  assert.ok(w.document.getElementById('newTripBg').classList.contains('show'));
});

// ── 여행 준비 메모 (날짜에 붙지 않는 준비 내용) ──

test('통합: 여행 준비 메모를 추가·수정·확인·삭제하면 여행 문서에 남는다', { skip: noJsdom }, () => {
  const w = boot();
  withTrip(w, `[{title:'D1',drive:'',note:'',spots:[]}]`);
  w.eval(`openNotes()`);
  assert.ok(w.document.getElementById('noteModalBg').classList.contains('show'), '모달이 열린다');
  assert.equal(w.eval(`document.getElementById('noteCatInput').options.length`), w.eval(`TRIP_NOTE_CATEGORIES.length`),
    '분류 선택지가 순수 목록에서 채워진다');

  w.eval(`document.getElementById('noteCatInput').value='VISA';
          document.getElementById('noteTitleInput').value='비자';
          document.getElementById('noteBodyInput').value='90일 무비자';
          saveNote();`);
  assert.equal(w.eval(`trip().notes.length`), 1);
  assert.equal(w.eval(`trip().notes[0].cat`), 'VISA');
  assert.equal(w.eval(`trip().notes[0].body`), '90일 무비자');
  assert.equal(w.eval(`document.getElementById('noteTitleInput').value`), '', '저장하면 입력칸이 비워진다');

  // 수정은 같은 폼을 쓴다 — 입력 자리가 두 곳이면 어디에 적었는지 헷갈린다
  const id = w.eval(`trip().notes[0].id`);
  w.eval(`startNoteEdit(${JSON.stringify(id)})`);
  assert.equal(w.eval(`document.getElementById('noteTitleInput').value`), '비자');
  w.eval(`document.getElementById('noteTitleInput').value='비자 (확인함)'; saveNote();`);
  assert.equal(w.eval(`trip().notes.length`), 1, '수정이 새 메모를 만들지 않는다');
  assert.equal(w.eval(`trip().notes[0].title`), '비자 (확인함)');

  w.eval(`toggleNoteDone(${JSON.stringify(id)}, true)`);
  assert.equal(w.eval(`trip().notes[0].done`), true);
  w.eval(`toggleNoteDone(${JSON.stringify(id)}, false)`);
  assert.equal(w.eval(`trip().notes[0].done`), undefined, '기본값은 문서에 남기지 않는다');

  w.eval(`window.confirm=()=>true; removeNote(${JSON.stringify(id)})`);
  assert.equal(w.eval(`trip().notes`), undefined, '마지막 메모를 지우면 필드째 사라진다');
});

test('통합: 메모 본문은 마크업이 되지 않는다', { skip: noJsdom }, () => {
  const w = boot();
  withTrip(w, `[{title:'D1',drive:'',note:'',spots:[]}]`);
  w.eval(`openNotes();
          document.getElementById('noteTitleInput').value='<img src=x onerror=alert(1)>';
          document.getElementById('noteBodyInput').value='<script>bad()<\\/script>';
          saveNote();`);
  const list = w.document.getElementById('noteList');
  assert.equal(list.querySelectorAll('img, script').length, 0, '사용자 글이 요소가 되지 않는다');
  assert.ok(list.textContent.includes('<img src=x onerror=alert(1)>'), '글자 그대로 보인다');
});

// ── 여행 기간 수정 ──

test('통합: 여행 설정에서 기간을 늘리고 줄인다 (앞날은 그대로)', { skip: noJsdom }, () => {
  const w = boot();
  withTrip(w, `[{title:'D1',drive:'',note:'',spots:[{name:'첫날 장소',city:'A',desc:'',lat:1,lng:1}]},{title:'D2',drive:'',note:'',spots:[]}]`);
  w.eval(`document.getElementById('tripEditBtn').onclick()`);
  assert.equal(w.eval(`document.getElementById('tripDays').value`), '2', '지금 일수가 채워진다');
  assert.ok(w.eval(`document.getElementById('tripRange').textContent`).includes('2일'), '끝나는 날을 함께 보여 준다');

  w.eval(`document.getElementById('tripDays').value='4'; document.getElementById('tripSave').onclick()`);
  assert.equal(w.eval(`trip().days.length`), 4);
  assert.equal(w.eval(`trip().days[0].spots.length`), 1, '있던 일정은 그대로다');
  assert.equal(w.eval(`trip().days[0].title`), 'D1', '앞날이 밀리지 않는다');

  // 지워질 날에 장소가 있으면 한 번 더 묻고, 아니라고 하면 아무 일도 없다
  w.eval(`trip().days[2].spots.push({name:'셋째날 장소',city:'B',desc:'',lat:2,lng:2}); activeDay=3;`);   // activeDay는 1부터 센다 — Day 3을 보는 중
  w.eval(`window.confirm=()=>false; document.getElementById('tripEditBtn').onclick();
          document.getElementById('tripDays').value='2'; document.getElementById('tripSave').onclick()`);
  assert.equal(w.eval(`trip().days.length`), 4, '취소하면 그대로다');

  w.eval(`window.confirm=()=>true; document.getElementById('tripDays').value='2'; document.getElementById('tripSave').onclick()`);
  assert.equal(w.eval(`trip().days.length`), 2);
  assert.equal(w.eval(`trip().days[0].spots.length`), 1, '남은 날의 일정은 그대로다');
  assert.equal(w.eval(`activeDay`), 2, '보던 날이 사라지면 남은 마지막 날로 옮긴다');

  // 빈 날만 지울 때는 묻지 않는다 — 잃을 것이 없는데 확인을 요구하면 확인이 무뎌진다
  w.eval(`window.confirm=()=>{ throw new Error('묻지 않아야 한다'); };
          document.getElementById('tripEditBtn').onclick();
          document.getElementById('tripDays').value='1'; document.getElementById('tripSave').onclick()`);
  assert.equal(w.eval(`trip().days.length`), 1);
});

test('통합: 여행 기간은 1일 밑으로도, 저장 한도 위로도 가지 않는다', { skip: noJsdom }, () => {
  const w = boot();
  withTrip(w, `[{title:'D1',drive:'',note:'',spots:[]},{title:'D2',drive:'',note:'',spots:[]}]`);
  w.eval(`window.confirm=()=>true; document.getElementById('tripEditBtn').onclick();
          document.getElementById('tripDays').value='0'; document.getElementById('tripSave').onclick()`);
  assert.equal(w.eval(`trip().days.length`), 1, '0일짜리 여행은 없다');
  w.eval(`document.getElementById('tripEditBtn').onclick();
          document.getElementById('tripDays').value='500'; document.getElementById('tripSave').onclick()`);
  assert.equal(w.eval(`trip().days.length`), w.eval('TC_LIMITS.days'), '저장 한도까지만');
});

test('통합: 시작일을 바꾸면 저장 전에 날짜 이동을 미리 보여 주고, 예약은 옮기지 않으며, 되돌릴 수 있다', { skip: noJsdom }, () => {
  const w = boot();
  withTrip(w, `[{title:'D1',drive:'',note:'',spots:[]},{title:'D2',drive:'',note:'',spots:[]}]`);
  w.eval(`trip().start='2026-08-01'; trip().bookings=[{id:'h1',type:'hotel',title:'H',price:1,start:'2026-08-01',end:'2026-08-02',track:false}]; render();`);
  w.eval(`window.__asked=null; window.confirm=(m)=>{ window.__asked=m; return false; };
          document.getElementById('tripEditBtn').onclick(); document.getElementById('tripStart').value='2026-08-08';
          document.getElementById('tripSave').onclick()`);
  const asked = w.eval('window.__asked');
  assert.match(asked, /일정 2일이 8\/1 \(토\) → 8\/8 \(토\)로 옮겨져요/, '무엇이 어디로 옮겨지는지');
  assert.match(asked, /예약 1건은 날짜가 그대로예요/, '예약은 옮기지 않는다고 말한다');
  assert.match(asked, /1건은 일정 날짜와 어긋나게 돼요/);
  assert.equal(w.eval('trip().start'), '2026-08-01', '취소하면 그대로다');

  w.eval(`window.confirm=()=>true; document.getElementById('tripSave').onclick()`);
  assert.equal(w.eval('trip().start'), '2026-08-08');
  assert.equal(w.eval('trip().bookings[0].start'), '2026-08-01', '예약은 자동으로 옮기지 않는다');
  const undoBtn = w.document.querySelector('#toast .toastAct');
  assert.ok(undoBtn, '되돌리기가 있다');
  undoBtn.click();
  assert.equal(w.eval('trip().start'), '2026-08-01', '되돌리면 원래 날짜');

  // 날짜가 그대로면 묻지 않는다
  w.eval(`window.confirm=()=>{ throw new Error('묻지 않아야 한다'); };
          document.getElementById('tripEditBtn').onclick(); document.getElementById('tripName').value='새 이름';
          document.getElementById('tripSave').onclick()`);
  assert.equal(w.eval('trip().name'), '새 이름');
  w.close();
});

// ── 하루 비용의 예약·결제 구분 ──

test('통합: 일자 카드가 예약과 결제를 나눠 보여 준다', { skip: noJsdom }, () => {
  const w = boot();
  withTrip(w, `[{title:'D1',drive:'',note:'',mode:'walk',spots:[
    {name:'입장료',city:'A',desc:'',lat:1,lng:1,cost:12000,payState:'PAID'},
    {name:'기념품',city:'A',desc:'',lat:1,lng:1,cost:5000}
  ],costItems:[{id:'tr1',title:'기차표',kind:'TRANSIT',amount:30000,payState:'RESERVED'}]}]`);
  w.eval(`render()`);
  const line = w.document.querySelector('.payLine');
  assert.ok(line, '분리 줄이 그려진다');
  assert.ok(line.textContent.includes('결제 예정') && line.textContent.includes('30,000'), '결제 예정 금액');
  assert.ok(line.textContent.includes('결제 완료') && line.textContent.includes('12,000'), '결제 완료 금액');
  assert.equal(line.textContent.includes('5,000'), false, '고르지 않은 비용은 어느 쪽에도 넣지 않는다');
});

test('통합: 결제 상태를 아무도 고르지 않았으면 분리 줄을 그리지 않는다', { skip: noJsdom }, () => {
  const w = boot();
  withTrip(w, `[{title:'D1',drive:'',note:'',mode:'walk',spots:[{name:'카페',city:'A',desc:'',lat:1,lng:1,cost:5000}]}]`);
  w.eval(`render()`);
  assert.equal(w.document.querySelector('.payLine'), null, '말할 것이 없으면 줄을 만들지 않는다');
});

test('통합: 예약(숙박)의 하루치는 예약으로 센다', { skip: noJsdom }, () => {
  const w = boot();
  withTrip(w, `[{title:'D1',drive:'',note:'',mode:'walk',spots:[]},{title:'D2',drive:'',note:'',mode:'walk',spots:[]},{title:'D3',drive:'',note:'',mode:'walk',spots:[]}]`);
  w.eval(`trip().bookings=[{id:'h1',type:'hotel',title:'호텔',price:200000,cur:'KRW',start:'2026-08-01',end:'2026-08-03'}]; render();`);
  const line = w.document.querySelector('.payLine');
  assert.ok(line && line.textContent.includes('결제 예정'), '예약에서 나온 하루치는 결제 예정이다(결제 표시가 없으면)');
  assert.ok(line.textContent.includes('100,000'), '2박이라 하루치는 10만원');
});

// B2 — 협업·여행 데이터는 전부 TC_API(NAS)를 지난다. 2026-09-20에 `ensureMembers`만 옛 Supabase
// (`sb.rpc('list_trip_members')`)를 보고 있어 일행 이름표가 빈 목록으로 뭉개졌다.
// `sb`는 자체 Auth를 감싸는 `TC_AUTH.configure({supabase:sb})`에만 남는다 — 데이터는 여기로 안 온다.
test('통합: 웹이 옛 Supabase 데이터 경로로 돌아가지 않는다', () => {
  const src = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
  const hits = src.match(/\bsb\s*\.\s*(rpc|from)\s*\(/g) || [];
  assert.deepEqual(hits, [], 'app.js에 sb.rpc/sb.from이 남아 있다 — 데이터는 TC_API를 지나야 한다');
});

// B3 — '정하지 않음'과 '0분'은 계산은 같아도 다른 말이라 둘 다 남긴다(CLAUDE.md).
// 웹 모달이 null을 0으로 프리필하고 빈 칸을 0으로 저장해서, 붙여넣기로 들어온 장소를 열었다
// 저장만 해도 미정이 0분으로 굳었다 — 그러면 앱의 "머무는 시간 미정 N곳" 안내에서 사라진다.
test('통합: 장소 모달이 \'체류 미정\'을 0분으로 굳히지 않는다', { skip: noJsdom }, async () => {
  const w = boot();
  const fill = (name) => w.eval(`openSpotModal(0,-1);
    document.getElementById('spotName').value='${name}';
    document.getElementById('spotLat').value='40.41'; document.getElementById('spotLng').value='-3.69';`);

  // ① 체류 칸을 비운 채 저장 → 미정으로 남는다(0으로 굳지 않는다)
  fill('프라도 미술관');
  assert.equal(w.document.getElementById('spotStayMin').value, '', '새 장소의 체류 칸은 비어 있다');
  w.eval(`document.getElementById('spotSave').onclick();`);
  const si = w.eval(`trip().days[0].spots.length-1`);
  const saved = JSON.parse(w.eval(`JSON.stringify(trip().days[0].spots[${si}])`));
  assert.equal(saved.stayMin, undefined, '빈 칸은 0이 아니라 정하지 않음이다');

  // ② 그 장소를 다시 열면 칸이 비어 있고, 이름만 고쳐 저장해도 미정 그대로다
  w.eval(`openSpotModal(0,${si});`);
  assert.equal(w.document.getElementById('spotStayMin').value, '', '미정은 빈 칸으로 연다 — 0을 채우지 않는다');
  w.eval(`document.getElementById('spotName').value='프라도'; document.getElementById('spotSave').onclick();`);
  const again = JSON.parse(w.eval(`JSON.stringify(trip().days[0].spots[${si}])`));
  assert.equal(again.name, '프라도', '이름은 바뀌었다');
  assert.equal(again.stayMin, undefined, '이름만 고쳐 저장해도 미정이 0분으로 굳지 않는다');

  // ③ 0을 직접 넣으면 0으로 저장된다 — '들렀다 바로 이동'은 유효한 값이다
  w.eval(`openSpotModal(0,${si}); document.getElementById('spotStayMin').value='0';
    document.getElementById('spotSave').onclick();`);
  const zero = JSON.parse(w.eval(`JSON.stringify(trip().days[0].spots[${si}])`));
  assert.equal(zero.stayMin, 0, '0은 유효한 값이다(들렀다 바로 이동) — 미정과 구별된다');
  w.close();
});

// 2026-10-02 UX 검토 — 체류 미정은 0분으로 계산돼 뒤 시각이 09:27처럼 정밀하게 보였다. 하루에 한 번 그 사실을
// 말하고 미정 장소의 체류 칸으로 데려간다. 미정 장소가 없어지면 줄도 없어진다.
test('통합: 머무는 시간 미정 N곳을 하루에 한 번 알리고 체류 칸으로 데려간다', { skip: noJsdom }, () => {
  const w = boot();
  withAdaptTrip(w, [{ startAt: '09:00', mode: 'car', spots: [
    S('공항', 40.47, { stayMin: undefined }), S('광장', 40.416, { stayMin: undefined }), S('경기장', 40.436, { stayMin: 0 })] }]);
  w.eval('render()');
  const note = () => w.document.querySelector('.day .estNote, .dayCard .estNote, .estNote');
  assert.ok(note(), '미정 장소가 있으면 안내가 있다');
  assert.match(note().textContent, /미정 2곳/, '0분(바로 이동)은 미정으로 세지 않는다');
  note().click();
  assert.equal(w.document.getElementById('spotModalBg').classList.contains('show'), true);
  assert.equal(w.document.getElementById('spotName').value, '공항', '첫 미정 장소를 연다');
  w.eval(`document.getElementById('spotStayMin').value='30'; document.getElementById('spotSave').onclick();`);
  assert.match(note().textContent, /미정 1곳/);
  w.eval(`trip().days[0].spots[1].stayMin=0; render()`);
  assert.equal(note(), null, '미정이 없으면 안내도 없다');
  w.close();
});

// 2026-10-02 UX 검토 — 동선 최적화가 순서를 바로 바꾸고 뒤늦게 "예약시각 순서 확인!" 토스트로만 알렸다.
// 이제 미리보기를 먼저 열고, 취소하면 문서가 그대로이며, 적용 뒤에는 실행취소로 돌아간다.
test('통합: 동선 최적화는 미리보기를 먼저 열고 취소하면 아무것도 바꾸지 않는다', { skip: noJsdom }, () => {
  const w = boot();
  withAdaptTrip(w, [{ startAt: '09:00', mode: 'walk', spots: [
    S('시작', 40.400), S('C', 40.430), S('A', 40.410), S('B', 40.420),
    S('저녁 예약', 40.440, { bookAt: '19:00' }), S('메모만', null, { lat: undefined, lng: undefined })] }]);
  const names = () => JSON.parse(w.eval('JSON.stringify(trip().days[0].spots.map(s=>s.name))'));
  const before = names();
  w.eval('render(); optimizeDay(0)');
  const bg = w.document.getElementById('optModalBg');
  assert.equal(bg.classList.contains('show'), true, '바로 바꾸지 않고 미리보기를 연다');
  assert.deepEqual(names(), before, '미리보기만으로는 문서가 그대로다');
  const items = Array.from(bg.querySelectorAll('.optList li')).map((li) => li.textContent);
  assert.match(items.join('|'), /^시작\|A.*\|B.*\|C.*\|저녁 예약.*제자리\|메모만.*제자리$/, '예약·위치 없는 장소는 제자리');
  assert.match(bg.textContent, /km → .*km/, '거리 변화를 보여 준다');
  w.document.getElementById('optCancel').click();
  assert.equal(bg.classList.contains('show'), false);
  assert.deepEqual(names(), before, '취소하면 문서가 바뀌지 않는다');

  w.eval('optimizeDay(0)');
  w.document.getElementById('optApply').click();
  assert.deepEqual(names(), ['시작', 'A', 'B', 'C', '저녁 예약', '메모만'], '적용하면 미리보기와 같은 순서');
  const act = w.document.querySelector('#toast .toastAct');
  assert.ok(act, '바꾼 뒤 토스트에 실행취소가 있다');
  act.click();
  assert.deepEqual(names(), before, '실행취소로 돌아간다');
  w.close();
});

test('통합: 동선 최적화 미리보기는 이 순서 때문에 늦어지는 예약만 적용 전에 경고한다', { skip: noJsdom }, () => {
  const w = boot();
  // 예약은 제자리이고 그 앞 구간만 짧아진다 — 바꾸기 전부터 늦은 예약은 '이 순서 때문에' 늦는 것이 아니다.
  withAdaptTrip(w, [{ startAt: '09:00', mode: 'walk', spots: [
    S('시작', 40.400, { stayMin: 0 }), S('C', 40.430, { stayMin: 0 }), S('A', 40.410, { stayMin: 0 }), S('B', 40.420, { stayMin: 0 }),
    S('점심 예약', 40.440, { bookAt: '09:10', stayMin: 0 })] }]);
  w.eval('render(); optimizeDay(0)');
  const bg = w.document.getElementById('optModalBg');
  // 바꾸기 전에도 이미 늦은 예약은 '이 순서 때문에' 늦는 것이 아니다 — 더 늦어질 때만 경고한다
  const warn = bg.querySelector('.optWarn');
  const lateBefore = w.eval("Math.round(dayContext(0).timeline[4].eta - parseHM('09:10'))");
  assert.ok(lateBefore > 5, '이 픽스처는 바꾸기 전부터 늦다');
  assert.equal(warn, null, '바꿔서 더 늦어지지 않으면(거리가 줄면 도착도 당겨진다) 경고하지 않는다');
  w.document.getElementById('optCancel').click();

  // 직선은 짧아져도 실제 길은 길 수 있다 — C에서 예약 장소로 가는 길만 5시간이 걸린다고 하자
  w.eval(`trip().days[0].spots[4].bookAt='12:00';
    const realLeg=legMinutes; legMinutes=(a,b,...r)=>(a.name==='C'&&b.name==='점심 예약')?300:realLeg(a,b,...r);`);
  w.eval('optimizeDay(0)');
  const warn2 = bg.querySelector('.optWarn');
  assert.ok(warn2, '이 순서가 예약을 늦게 만들면 적용 전에 말한다');
  assert.match(warn2.textContent, /12:00 점심 예약 — 약 (\d+시간( \d+분)?|\d+분) 늦어요/);   // 60분이 넘으면 시간으로(fmtDur)
  assert.equal(w.document.getElementById('optApply').textContent, '늦어도 이 순서로 바꾸기', '버튼이 그 사실을 이름에 싣는다');
  w.close();
});

// 2026-10-02 UX 검토 — 수단 아이콘을 누를 때마다 다음 수단으로 넘어갔다(무엇이 있는지·지금 무엇인지 모른 채 순환).
test('통합: 이동수단은 목록에서 고르고, 그날 기본과 이 구간만을 구분한다', { skip: noJsdom }, () => {
  const w = boot();
  withAdaptTrip(w, [{ startAt: '09:00', mode: 'car', spots: [S('A', 40.40), S('B', 40.43)] }]);
  w.eval('render()');
  const legBtn = w.document.querySelector('.spot[data-si="1"] .legModeBtn');
  legBtn.click();
  const dlg = w.document.getElementById('modePicker');
  assert.equal(dlg.open, true, '누르면 바로 바뀌지 않고 고르는 목록이 열린다');
  assert.equal(w.eval('trip().days[0].spots[1].legMode'), undefined, '여는 것만으로는 바뀌지 않는다');
  const opts = Array.from(dlg.querySelectorAll('.modeOpt'));
  assert.match(opts[0].textContent, /그날 기본 따르기 \(🚗 자차\)/);
  assert.equal(opts[0].getAttribute('aria-checked'), 'true', '지금 값이 표시된다');
  assert.match(w.document.getElementById('modePickerTitle').textContent, /B까지 이동수단/);
  opts.find((b) => /대중교통/.test(b.textContent)).click();
  assert.equal(dlg.open, false);
  assert.equal(w.eval('trip().days[0].spots[1].legMode'), 'transit', '이 구간만 바뀐다');
  assert.equal(w.eval("trip().days[0].mode"), 'car', '하루 기본은 그대로');
  w.document.querySelector('.dayHeadMeta .modeBtn').click();
  assert.match(w.document.getElementById('modePickerTitle').textContent, /Day 1 기본 이동수단/);
  Array.from(dlg.querySelectorAll('.modeOpt')).find((b) => /도보/.test(b.textContent)).click();
  assert.equal(w.eval("trip().days[0].mode"), 'walk');
  assert.equal(w.eval('trip().days[0].spots[1].legMode'), 'transit', '구간마다 고른 수단은 그대로');
  w.close();
});

// 2026-10-02 UX 검토 — 검색 → 결과 → 장소 정보 → '이 장소 선택' → 폼 → '저장'으로 같은 확인을 두 번 했다.
test('통합: 검색 결과의 장소 정보에서 바로 그날에 담고, 이어서 하나 더 담으면 그 뒤에 붙는다', { skip: noJsdom }, async () => {
  const w = boot();
  withAdaptTrip(w, [{ startAt: '09:00', mode: 'car', spots: [S('첫 곳', 40.40)] }, { spots: [] }]);
  w.eval(`render(); fetchPlaceDetails=async(s)=>({kind:'saved',name:s.name});
    routedSearch=async(q)=>[{name:q==='a'?'광장':'미술관',city:'마드리드',lat:40.41,lng:-3.70,placeId:'p-'+q}];`);
  const searchAndAdd = async (q) => {
    w.document.getElementById('spotSearch').value = q;
    await w.eval('doSearch()');
    w.document.querySelector('.placeSearchResult').click();
    const btn = Array.from(w.document.querySelectorAll('#placeDetailsActions button')).find((b) => b.textContent === 'Day 1에 담기');
    assert.ok(btn, '장소 정보에 그 날에 담는 버튼이 있다');
    assert.ok(btn.classList.contains('primary'));
    assert.ok(Array.from(w.document.querySelectorAll('#placeDetailsActions button')).some((b) => b.textContent === '시간·메모 정하고 담기'),
      '시간·메모를 먼저 정하는 길도 남는다');
    btn.click();
    await new Promise((r) => setTimeout(r, 0));
  };
  w.eval('openSpotModal(0,-1)');
  await searchAndAdd('a');
  assert.equal(w.document.getElementById('spotModalBg').classList.contains('show'), false, '폼의 저장을 또 누르지 않는다');
  assert.deepEqual(w.eval('trip().days[0].spots.map(s=>s.name)'), ['첫 곳', '광장']);
  assert.equal(w.eval('trip().days[0].spots[1].placeId'), 'p-a', '검색 결과의 식별자를 그대로 담는다');
  const more = w.document.querySelector('#toast .toastAct');
  assert.equal(more.textContent, '하나 더 담기');
  more.click();
  await searchAndAdd('b');
  assert.deepEqual(w.eval('trip().days[0].spots.map(s=>s.name)'), ['첫 곳', '광장', '미술관'], '방금 담은 장소 뒤에 이어 붙는다');
  w.close();
});

// 2026-10-02 UX 검토 — 같은 말이 행마다·날마다 반복돼 정작 다른 것이 묻혔다.
test('통합: 반복되는 기본 정보는 바뀌는 곳에서만 말한다(시간대·이전 장소에서)', { skip: noJsdom }, () => {
  const w = boot();
  withAdaptTrip(w, [
    // 도시를 비운다 — 도시가 있으면 시간대를 일정에서 읽어 '미설정'이 아니다(아래 '추정' 테스트)
    { startAt: '09:00', spots: [S('A', 40.40, { city: '' }), S('B', 40.43, { city: '' })] }, { spots: [S('C', 40.44, { city: '' })] },
    { timeZone: 'Europe/Madrid', spots: [] }, { timeZone: 'Europe/Madrid', spots: [] }, { timeZone: 'Europe/Lisbon', spots: [] }]);
  w.eval('render()');
  const dates = Array.from(w.document.querySelectorAll('.dayHeadMeta .date')).map((d) => d.textContent);
  assert.match(dates[0], /시간대 미설정/, '정하지 않았다는 사실은 첫날 한 번 말한다');
  assert.ok(!/시간대/.test(dates[1]), '같은 상태가 이어지면 다시 말하지 않는다');
  assert.match(dates[2], /Europe\/Madrid/, '바뀌는 날에 말한다');
  assert.ok(!/Europe/.test(dates[3]));
  assert.match(dates[4], /Europe\/Lisbon/);
  const from = w.document.querySelector('.spot[data-si="1"] .legFrom');
  assert.equal(from.textContent, '이전 장소에서');
  assert.ok(from.classList.contains('srOnly'), '기본 출발점은 보조기술에만 말한다');
  const carryFrom = w.document.querySelectorAll('.dayCard')[1].querySelector('.legFrom');
  assert.ok(!carryFrom.classList.contains('srOnly'), '전날에서 이어지는 출발점은 보인다');
  w.close();
});

test('통합: 일정 패널 손잡이는 누르면 무엇이 되는지 말한다', { skip: noJsdom }, () => {
  const w = boot();
  w.eval('render()');
  const h = () => w.document.getElementById('sheetHandle');
  assert.equal(h().getAttribute('aria-label'), '일정 크게 보기');
  w.eval("setSheetSnap('expanded')");
  assert.equal(h().querySelector('.sheetHandleText').textContent, '지도 크게 보기');
  w.eval("setSheetSnap('collapsed')");
  assert.equal(h().getAttribute('aria-label'), '일정 펼치기');
  w.close();
});

// 2026-10-02 UX 검토 — 실행취소가 ☰ 안에만 있었고, 메뉴 14개가 같은 무게의 상자였고, ▧·⌁ 기호는 기기에 따라 깨져 보였다.
test('통합: 되돌릴 것이 있을 때만 헤더에 실행취소가 보이고 누르면 되돌린다', { skip: noJsdom }, () => {
  const w = boot();
  withAdaptTrip(w, [{ startAt: '09:00', mode: 'car', spots: [S('A', 40.40), S('B', 40.43)] }]);
  w.eval('render(); histStack.length=0; histLast=JSON.stringify(store); updateUndoBtn();');
  const q = w.document.getElementById('undoQuick');
  assert.equal(q.hidden, true, '되돌릴 것이 없으면 숨는다');
  w.eval("setDayMode(0,'walk')");
  assert.equal(q.hidden, false, '편집하면 보인다');
  q.click();
  assert.equal(w.eval("trip().days[0].mode"), 'car', '누르면 방금 바꾼 것이 돌아온다');
  w.close();
});

test('통합: 메뉴는 계정 → 여행 → 준비 → 같이 짜기 → 파일 순서로 묶이고, 예약 두 항목은 하는 일을 말한다', { skip: noJsdom }, () => {
  const w = boot();
  const menu = w.document.getElementById('hdrMenu');
  const order = Array.from(menu.children).map((el) => el.id || el.textContent.trim()).filter(Boolean);
  assert.equal(order[0], 'authBtn', '로그인은 맨 위에서 찾는다');
  const at = (x) => order.indexOf(x);
  assert.ok(at('준비') > at('pasteMenuBtn') && at('bookingBtn') > at('준비') && at('noteMenuBtn') > at('bookingBtn'));
  assert.ok(at('같이 짜기') > at('noteMenuBtn'));
  assert.match(w.document.getElementById('resvMenuBtn').textContent, /예약번호·취소 조건/);
  assert.ok(w.document.getElementById('resvMenuBtn').closest('#bookingListBg'), '예약 안에서 조건을 찾는다');
  assert.match(w.document.getElementById('bookingBtn').textContent, /예약·결제.*가격 추적/);
  const onboarding = w.document.getElementById('onboarding').textContent + w.document.querySelector('header').textContent;
  assert.ok(!/[▧⌁]/.test(onboarding), '플랫폼마다 깨져 보이는 기호를 쓰지 않는다');
  assert.match(w.document.getElementById('onboardPaste').textContent, /받은 일정 붙여넣기/);
  w.close();
});

test('통합: 지도에서 누른 장소도 장소 정보에서 바로 그날에 담는다', { skip: noJsdom }, async () => {
  const w = boot();
  withAdaptTrip(w, [{ startAt: '09:00', mode: 'car', spots: [S('첫 곳', 40.40)] }]);
  w.eval(`render(); fetchPlaceDetails=async(s)=>({kind:'saved',name:s.name||'카페 소브리노'});
    reverseSpot=async()=>({name:'카페 소브리노',city:'마드리드'});`);
  w.eval(`openPlaceDetails({lat:40.415,lng:-3.70,placeId:'poi-1'})`);
  const btns = () => Array.from(w.document.querySelectorAll('#placeDetailsActions button'));
  const add = btns().find((b) => b.textContent === 'Day 1에 담기');
  assert.ok(add && add.classList.contains('primary'), '지도에서 누른 장소에도 바로 담는 주 버튼이 있다');
  assert.ok(btns().some((b) => b.textContent === '시간·메모 정하고 담기'), '폼으로 가는 길도 남는다');
  add.click();
  await new Promise((r) => setTimeout(r, 0)); await new Promise((r) => setTimeout(r, 0));
  assert.equal(w.document.getElementById('spotModalBg').classList.contains('show'), false, '폼을 거치지 않는다');
  const added = JSON.parse(w.eval('JSON.stringify(trip().days[0].spots[1]||null)'));
  assert.equal(added && added.name, '카페 소브리노', '좌표로 찾은 이름이 채워진 뒤 저장한다');
  assert.equal(added.placeId, 'poi-1');
  assert.equal(added.city, '마드리드');
  w.close();
});

test('통합: ⋮ 메뉴(details)는 버튼 역할을 덧씌우지 않고, 우선순위 낮은 장소는 "여유 되면"이라고 말한다', { skip: noJsdom }, () => {
  const w = boot();
  withAdaptTrip(w, [{ startAt: '09:00', spots: [S('A', 40.40), S('B', 40.41, { opt: true })] }]);
  w.eval('render()');
  const det = w.document.querySelector('.spot details.actionMenu');
  assert.equal(det.getAttribute('role'), null, 'summary를 품은 details에 role=button을 씌우면 버튼 안에 버튼이 된다');
  assert.ok(det.querySelector('summary').getAttribute('aria-label'), '여닫는 것은 이름 있는 summary다');
  assert.match(w.document.querySelector('.spot[data-si="1"] .spotMetaItem.opt').textContent, /여유 되면/);
  assert.equal(w.document.querySelector('#spotPriority option[value="OPT"]').textContent, '여유 되면');
  w.close();
});

// 2026-10-03 UX 검토 — '센소지'로 찾아 장소 정보(한국어)를 보고 담았는데 'Sensō-ji'·'Tokyo'로 저장됐다.
test('통합: 해외 장소 검색은 한국어 이름으로 받고, 호텔 시세용 영문명 변환만 영어로 받는다', { skip: noJsdom }, async () => {
  const w = boot();
  w.eval(`map={}; window.__reqs=[]; window.google={maps:{importLibrary:async()=>({Place:{searchByText:async(req)=>{
    window.__reqs.push(req.language); return {places:[{id:'p1',displayName:req.language==='ko'?'센소지':'Senso-ji',formattedAddress:'',addressComponents:[],location:{lat:()=>35.7,lng:()=>139.8},types:[]}]};
  }}})}};`);
  const ko = await w.eval(`googlePlaces('센소지', null, 1)`);
  assert.equal(ko.list[0].name, '센소지');
  const en = await w.eval(`enNameForBooking({title:'신주쿠 호텔'}, {name:'신주쿠 호텔'})`);
  assert.equal(en, 'Senso-ji', '가격 추적은 영문명이 필요하다');
  assert.deepEqual(JSON.parse(w.eval('JSON.stringify(window.__reqs)')), ['ko', 'en']);
  w.close();
});

// M1 — 우선순위가 반쪽씩 갈려 있었다. 웹은 `opt`만, iOS는 `must`만 편집할 수 있었는데
// adaptive는 둘 다 읽어(재구성 보호·제거 순서) 화면에 없는 이유로 추천이 갈렸다.
// 이제 웹도 3단 한 컨트롤로 고르고, 저장은 예전 그대로 두 플래그다.
test('통합: 장소 모달의 3단 우선순위가 must/opt로 저장되고 다시 읽힌다', { skip: noJsdom }, async () => {
  const w = boot();
  const open = (name) => w.eval(`openSpotModal(0,-1);
    document.getElementById('spotName').value='${name}';
    document.getElementById('spotLat').value='40.41'; document.getElementById('spotLng').value='-3.69';`);
  const spotAt = (si) => JSON.parse(w.eval(`JSON.stringify(trip().days[0].spots[${si}])`));

  // ① 기본은 '보통' — 아무 플래그도 저장하지 않는다
  open('프라도');
  assert.equal(w.document.getElementById('spotPriority').value, 'NORMAL', '새 장소의 기본은 보통');
  w.eval(`document.getElementById('spotSave').onclick();`);
  const si = w.eval(`trip().days[0].spots.length-1`);
  assert.equal('must' in spotAt(si), false, '기본값은 저장하지 않는다 — 공유 링크 크기');
  assert.equal('opt' in spotAt(si), false);

  // ② 꼭 가기 → must 하나만
  w.eval(`openSpotModal(0,${si}); document.getElementById('spotPriority').value='MUST';
    document.getElementById('spotSave').onclick();`);
  assert.equal(spotAt(si).must, true);
  assert.equal('opt' in spotAt(si), false);
  w.eval(`openSpotModal(0,${si})`);
  assert.equal(w.document.getElementById('spotPriority').value, 'MUST', '다시 열면 그대로 읽힌다');

  // ③ 선택으로 바꾸면 앞의 플래그가 남지 않는다
  w.eval(`openSpotModal(0,${si}); document.getElementById('spotPriority').value='OPT';
    document.getElementById('spotSave').onclick();`);
  assert.equal(spotAt(si).opt, true);
  assert.equal('must' in spotAt(si), false, '바꾸면 must가 남지 않는다 — 둘은 함께 켜질 수 없다');

  // ④ 보통으로 되돌리면 둘 다 사라진다
  w.eval(`openSpotModal(0,${si}); document.getElementById('spotPriority').value='NORMAL';
    document.getElementById('spotSave').onclick();`);
  assert.equal('must' in spotAt(si), false);
  assert.equal('opt' in spotAt(si), false);
  w.close();
});

test('여행 표지: 인증 조회 결과를 표시하고 계정이 바뀐 뒤 도착한 사진은 버린다', { skip: noJsdom }, async () => {
  const w=boot();
    withTrip(w, '[{spots:[]}]');
    w.eval(`user={id:'cover-user'}; TC_API.covers.get=async()=>({data:{revision:1,imageBase64:'/9j/2Q=='},error:null}); renderTripList();`);
    await new Promise(resolve=>setTimeout(resolve,0));
    const first=w.document.querySelector('img[data-cover-trip]');
    assert.equal(first.hidden,false);
    assert.equal(first.src,'data:image/jpeg;base64,/9j/2Q==');
    let finish;
    w.TC_API.covers.get=()=>new Promise(resolve=>{finish=resolve;});
    w.eval('renderTripList()');
    const next=w.document.querySelector('img[data-cover-trip]');
    w.eval(`user={id:'different-user'}`);
    finish({data:{revision:1,imageBase64:'/9j/2Q=='},error:null});
    await new Promise(resolve=>setTimeout(resolve,0));
    assert.equal(next.hidden,true);
    assert.equal(next.getAttribute('src'),null);
});

// ── 여행 기간 상한 (M5) ──────────────────────────────────────────────
// 한계를 정하는 곳은 lib.js의 TC_LIMITS 하나다(검증 자체는 pure.test.js가 본다).
// 마크업은 JS를 못 읽으므로 여기서 둘이 같은 숫자인지 대조한다 — 갈리면 입력 칸은
// 받아 주는데 저장이 거부되거나, 반대로 칸이 저장 가능한 기간을 막는다.
test('통합: 여행 기간 입력 칸의 max가 저장 한도와 같다', { skip: noJsdom }, () => {
  const w = boot();
  const max = w.eval('TC_LIMITS.days');
  assert.equal(max, 90, '상한은 90일 — 늘리려면 일자 카드 가상 스크롤이 먼저다');
  assert.equal(w.document.getElementById('tripDays').getAttribute('max'), String(max));
});

// 연박 상한도 같은 숫자다(lib `stayNights`). 칸이 60에서 막히면 90일 여행의 75박 숙소를 입력할 수 없다.
test('통합: 연박 입력 칸의 max가 여행 기간 상한과 같고, 그만큼 저장된다', { skip: noJsdom }, () => {
  const w = boot();
  const max = w.eval('TC_LIMITS.days');
  assert.equal(w.document.getElementById('spotNights').getAttribute('max'), String(max));
  assert.equal(w.eval(`stayNights({nights:${max - 15}})`), max - 15);
});

// ── 실행취소는 내가 한 것만 되돌린다 (M6) ────────────────────────────────
// 일행의 변경이 도착하면(pullTrip·충돌 카드·로그인 병합) 그 이전 스냅샷은 위험해진다.
// 한 번의 ↩️로 남의 변경이 통째로 사라지고, 그 상태가 **새 revision 위에** 올라가
// 서버 CAS도 막지 못한다. iOS는 `undoRevision == revision`으로 같은 것을 막는다.
function collabBoot(w, remoteRef, saves) {
  w.sb = {}; w.REMOTE = () => remoteRef.doc; w.SAVES = saves;
  w.eval(`store={trips:[{id:'__it__',name:'T',start:'2026-08-01',days:[{title:'내 날',drive:'',note:'',spots:[]}]}],activeId:'__it__'};
    activeDay=0; histStack=[]; histLast=JSON.stringify(store);
    sb=window.sb; user={id:'u2'}; tripRoles={__it__:{role:'EDITOR',count:2,owner:false}};
    TC_API.sync.get=async(id)=>({data:{client_id:id,data:window.REMOTE(),revision:5,deleted_at:null,updated_at:''},error:null});
    TC_API.sync.save=async(id,doc,rev)=>{ window.SAVES.push({rev,day0:doc.days[0].title}); return {applied:true,conflict:false,revision:(rev||0)+1,data:doc,deleted_at:null}; };
    syncMeta.__it__={revision:4,status:'clean',op:'',hash:TC_SYNC.hashTrip(trip())};`);
}

test('통합: 일행의 변경이 도착하면 실행취소로 그것을 지울 수 없다', { skip: noJsdom }, async () => {
  const w = boot();
  const remote = { doc: { id: '__it__', name: 'T', start: '2026-08-01', days: [{ title: '영희가 바꾼 날', drive: '', note: '', spots: [] }] } };
  const saves = [];
  collabBoot(w, remote, saves);

  w.eval(`trip().name='내가 바꾼 이름'; save(); syncMeta.__it__.hash=TC_SYNC.hashTrip(trip());`);
  assert.equal(w.eval(`histStack.length`), 1, '내 편집은 되돌릴 수 있다');

  assert.equal(await w.eval(`pullTrip('__it__',{force:true})`), true);
  assert.equal(w.eval(`trip().days[0].title`), '영희가 바꾼 날');
  assert.equal(w.eval(`histStack.length`), 0, '남의 변경은 되돌릴 거리가 아니다 — 쌓지도 남기지도 않는다');
  assert.equal(w.document.getElementById('undoBtn').disabled, true);

  saves.length = 0;
  w.eval(`undo(); syncStaleTrips();`);
  await new Promise(r => setTimeout(r, 20));
  assert.equal(w.eval(`trip().days[0].title`), '영희가 바꾼 날', '↩️를 눌러도 일행의 변경은 그대로다');
  assert.deepEqual(saves, [], '되돌린 옛 문서를 새 revision 위에 올리지 않는다');
  w.close();
});

test('통합: 다른 탭이 받아 둔 일행의 변경도 실행취소로 지울 수 없다', { skip: noJsdom }, async () => {
  const w = boot();
  const saves = [];
  collabBoot(w, { doc: null }, saves);

  w.eval(`trip().name='내가 바꾼 이름'; save(); syncMeta.__it__.hash=TC_SYNC.hashTrip(trip());`);
  assert.equal(w.eval(`histStack.length`), 1, '내 편집은 되돌릴 수 있다');

  // 탭 B가 pullTrip으로 영희의 변경(revision 5)을 받아 localStorage에 기록했다
  const fresh = w.eval(`(()=>{ const s=JSON.parse(JSON.stringify(store)); s.trips[0].days[0].title='영희가 바꾼 날';
    const raw=JSON.stringify(s), kept=parseStorePayload(raw).value.trips[0];   // 탭 B는 정규화된 문서의 지문을 남긴다
    localStorage.setItem(SYNC_META_KEY, JSON.stringify({__it__:{revision:5,status:'clean',op:'',hash:TC_SYNC.hashTrip(kept)}}));
    return raw; })()`);
  fireStorage(w, 'tripcanvas_v1', fresh);
  assert.equal(w.eval(`trip().days[0].title`), '영희가 바꾼 날');
  assert.equal(w.eval(`histStack.length`), 0, '다른 탭이 들인 것도 남의 변경이다 — 되돌릴 거리로 남기지 않는다');
  assert.equal(w.document.getElementById('undoBtn').disabled, true);

  saves.length = 0;
  w.eval(`undo(); syncStaleTrips();`);
  await new Promise(r => setTimeout(r, 20));
  assert.equal(w.eval(`trip().days[0].title`), '영희가 바꾼 날', '↩️를 눌러도 일행의 변경은 그대로다');
  assert.deepEqual(saves, [], '되돌린 옛 문서를 새 revision 위에 올리지 않는다');
  w.close();
});

test('통합: 충돌 카드에서 클라우드본을 택해도 실행취소로 되돌아가지 않는다', { skip: noJsdom }, () => {
  const w = boot();
  const remote = { doc: { id: '__it__', name: 'T', start: '2026-08-01', days: [{ title: '클라우드 날', drive: '', note: '', spots: [] }] } };
  collabBoot(w, remote, []);
  w.eval(`trip().name='내 이름'; save();`);
  assert.equal(w.eval(`histStack.length`), 1);

  w.eval(`replaceWithRemote({local:trip(),remote:window.REMOTE(),revision:5,deleted_at:null})`);
  assert.equal(w.eval(`trip().days[0].title`), '클라우드 날');
  assert.equal(w.eval(`histStack.length`), 0, '내가 고른 클라우드본을 ↩️ 한 번으로 잃지 않는다');
  w.close();
});

test('통합: 혼자 쓰는 여행의 다단계 실행취소는 그대로다', { skip: noJsdom }, () => {
  const w = boot();
  w.eval(`store={trips:[{id:'__solo__',name:'혼자',start:'2026-08-01',days:[{title:'0',drive:'',note:'',spots:[]}]}],activeId:'__solo__'};
    activeDay=0; histStack=[]; histLast=JSON.stringify(store);`);
  for (let i = 1; i <= 5; i++) w.eval(`trip().days[0].title='${i}'; save();`);
  assert.equal(w.eval(`histStack.length`), 5);
  w.eval(`undo(); undo();`);
  assert.equal(w.eval(`trip().days[0].title`), '3', '두 번 되돌리면 두 단계 전이다');
  assert.equal(w.eval(`histStack.length`), 3);
  w.close();
});

// ── 표시와 저장의 경계 ──────────────────────────────────────────────────────
// ⚠️ 이 테스트들이 보는 것은 "화면을 다시 그렸다"가 아니라 **"기기에 남았다"**이다.
// `render()`가 `save()`를 품고 있던 동안에는 이 사실이 어디에도 고정돼 있지 않았다 —
// 데이터를 바꾸고 `render()`만 부르는 경로가 여럿 있었고, 그 경로들이 저장되는 이유는
// 오직 render의 마지막 줄이었다. 경계를 옮겨도 이 단언들은 그대로여야 한다.

test('통합: commit으로 바꾼 것은 기기에 남는다', { skip: noJsdom }, () => {
  const w = boot();
  withTrip(w, `[{title:'',drive:'',note:'',spots:[]}]`);
  w.eval(`commit(()=>{ trip().name='바뀐 이름'; });`);
  const saved = JSON.parse(w.localStorage.getItem('tripcanvas_v1'));
  assert.equal(saved.trips.find(t => t.id === '__it__').name, '바뀐 이름');
  w.close();
});

test('통합: 일행의 최신본을 당겨 받으면 기기에도 남는다', { skip: noJsdom }, async () => {
  const w = boot();
  withTrip(w, `[{title:'',drive:'',note:'',spots:[]}]`);
  const remote = { id: '__it__', name: 'T (영희 편집)', start: '2026-08-01', days: [{ title: '', drive: '', note: '', spots: [] }] };
  w.sb = {};
  w.SYNC_LIST = async () => ({ data: [{ client_id: '__it__', data: remote, revision: 5, deleted_at: null, updated_at: '' }], error: null });
  w.eval(`sb=window.sb; TC_API.sync.list=window.SYNC_LIST; user={id:'u2'}; tripRoles={__it__:{role:'EDITOR',count:2,owner:false}};
    TC_API.sync.get=async(id)=>{const r=await TC_API.sync.list(); return {data:((r&&r.data)||[]).find(x=>x&&x.client_id===id)||null,error:r?r.error:null};};
    syncMeta.__it__={revision:4,status:'clean',op:'',hash:TC_SYNC.hashTrip(trip())};`);
  assert.equal(await w.eval(`pullTrip('__it__',{force:true})`), true);

  const saved = JSON.parse(w.localStorage.getItem('tripcanvas_v1'));
  assert.equal(saved.trips.find(t => t.id === '__it__').name, 'T (영희 편집)',
    '메모리만 바뀌면 새로고침에서 사라진다');
  w.close();
});

test('통합: 충돌에서 원격을 택하거나 복사본을 남기면 둘 다 기기에 남는다', { skip: noJsdom }, () => {
  const w = boot();
  withTrip(w, `[{title:'',drive:'',note:'',spots:[]}]`);
  const remote = { id: '__it__', name: '원격본', start: '2026-08-01', days: [{ title: '', drive: '', note: '', spots: [] }] };
  w.REMOTE = remote;
  // 원격 채택 — 로컬을 원격으로 갈아끼운다
  w.eval(`replaceWithRemote({kind:'changed-both',local:trip(),remote:window.REMOTE,revision:9,deleted_at:null});`);
  let saved = JSON.parse(w.localStorage.getItem('tripcanvas_v1'));
  assert.equal(saved.trips.find(t => t.id === '__it__').name, '원격본');

  // 복사본 유지 — 원격을 받고 내 것을 새 여행으로 남긴다
  w.eval(`withoutId=null; currentSyncConflict={kind:'changed-both',local:{id:'__it__',name:'내 것',start:'2026-08-01',days:[{title:'',drive:'',note:'',spots:[]}]},remote:window.REMOTE,revision:9,deleted_at:null};`);
  w.document.getElementById('syncKeepCopy').click();
  saved = JSON.parse(w.localStorage.getItem('tripcanvas_v1'));
  assert.ok(saved.trips.some(t => /충돌 복사본/.test(t.name)), '복사본도 기기에 남는다');
  w.close();
});

// ── 명소 예약요건 — 웹에서 보고 고칠 수 있다 ──────────────────────────────────
//
// 2026-09-21 이전에는 `lib.js`가 정규화만 하고 웹에는 화면이 없었다. 앱에서 '예약 필수'로
//표시해 둔 명소가 웹에서는 아무 데도 나타나지 않았고, 정작 공식 예약 페이지를 뒤지는 곳은
// 데스크톱이다.

test('통합: 예약 요건 선택지는 lib의 이름 하나에서 나온다 — 마크업이 따로 흘러가지 않는다', { skip: noJsdom }, () => {
  const w = boot();
  const names = JSON.parse(w.eval('JSON.stringify(ADMISSION_REQUIREMENTS)'));
  const options = [...w.document.getElementById('spotAdmReq').options].map((o) => [o.value, o.textContent.trim()]);
  assert.deepEqual(options, names.map((r) => [r.id, r.label]));
  // 앱(iOS `AdmissionRequirement.label`)과 글자까지 같아야 한다 — 같은 값을 두 말로 부르지 않는다
  assert.deepEqual(options[0], ['REQUIRED', '예약 필수']);
  assert.deepEqual(options[3], ['UNKNOWN', '예약 요건 확인 필요']);
  w.close();
});

test('통합: 예약요건을 편집해 저장하고 다시 열어도 그대로다 — 기본값은 남기지 않는다', { skip: noJsdom }, () => {
  const w = boot();
  withTrip(w, JSON.stringify([{ title: '첫날', spots: [
    { name: '알함브라', city: '그라나다', lat: 37.17, lng: -3.59, stayMin: 120 }
  ] }]));
  w.eval(`render(); openSpotModal(0,0)`);

  // 아무 말도 하지 않은 장소는 빈 껍데기를 남기지 않는다
  w.document.getElementById('spotSave').click();
  assert.equal('admission' in JSON.parse(w.eval(`JSON.stringify(trip().days[0].spots[0])`)), false);

  w.eval(`openSpotModal(0,0)`);
  w.document.getElementById('spotAdmReq').value = 'REQUIRED';
  w.document.getElementById('spotAdmPeople').value = '2';
  w.document.getElementById('spotAdmUrl').value = 'https://tickets.alhambra.test/ko';
  w.document.getElementById('spotAdmNote').value = '성인 2 · 나스르 궁전 입장 시각 지정';
  w.document.getElementById('spotSave').click();

  const saved = JSON.parse(w.eval(`JSON.stringify(trip().days[0].spots[0].admission)`));
  assert.deepEqual(saved, { source: 'USER', requirement: 'REQUIRED', officialURL: 'https://tickets.alhambra.test/ko',
    note: '성인 2 · 나스르 궁전 입장 시각 지정', people: 2 });
  assert.equal('personalStatus' in saved, false, '예약 완료를 누르지 않았으면 적지 않는다');
  assert.equal('checkedAt' in saved, false, '저장은 확인이 아니다 — 시각을 지어내지 않는다');

  // 다시 열면 칸이 그대로 채워진다
  w.eval(`openSpotModal(0,0)`);
  assert.equal(w.document.getElementById('spotAdmReq').value, 'REQUIRED');
  assert.equal(w.document.getElementById('spotAdmPeople').value, '2');
  assert.equal(w.document.getElementById('spotAdmUrl').value, 'https://tickets.alhambra.test/ko');
  assert.equal(w.document.getElementById('spotAdmBooked').checked, false);
  w.close();
});

test('통합: 서버가 거절할 값은 저장 전에 같은 문장으로 막는다', { skip: noJsdom }, () => {
  const w = boot();
  withTrip(w, JSON.stringify([{ title: '첫날', spots: [
    { name: '알함브라', city: '그라나다', lat: 37.17, lng: -3.59 }
  ] }]));
  w.eval(`render(); openSpotModal(0,0)`);
  w.document.getElementById('spotAdmUrl').value = 'http://tickets.alhambra.test';   // https가 아니다
  w.document.getElementById('spotSave').click();
  assert.equal('admission' in JSON.parse(w.eval(`JSON.stringify(trip().days[0].spots[0])`)), false, '저장되지 않는다');
  assert.ok(w.document.getElementById('spotModalBg').classList.contains('show'), '모달이 열린 채 남아 고칠 수 있다');
  // 문구는 lib의 것 그대로다 — 화면이 제 문장을 따로 두면 서버와 두 말이 된다
  assert.equal(w.eval(`admissionError({source:'USER',officialURL:'http://x.test'})`), '공식 페이지는 https URL이어야 해요');
  w.close();
});

test('통합: 일자 카드는 예약이 필요한 곳만 눈에 띄게 말한다', { skip: noJsdom }, () => {
  const w = boot();
  withTrip(w, JSON.stringify([{ title: '첫날', spots: [
    { name: '알함브라', city: '그라나다', lat: 37.17, lng: -3.59,
      admission: { source: 'USER', requirement: 'REQUIRED', officialURL: 'https://tickets.alhambra.test' } },
    { name: '프라도', city: '마드리드', lat: 40.41, lng: -3.69,
      admission: { source: 'USER', requirement: 'REQUIRED', personalStatus: 'BOOKED' } },
    { name: '레티로 공원', city: '마드리드', lat: 40.41, lng: -3.68 }
  ] }]));
  w.eval(`render()`);
  const spots = [...w.document.querySelectorAll('#sidebar .spot')];
  const chip = (i) => spots[i].querySelector('.spotMetaItem.adm');
  assert.ok(chip(0).classList.contains('admNeed'), '예약 필수인데 아직 안 했으면 주의색');
  assert.match(chip(0).textContent, /예약 필수/);
  assert.equal(chip(1).classList.contains('admNeed'), false, '예약을 마쳤으면 경고가 아니다');
  assert.match(chip(1).textContent, /예약 완료/);
  assert.equal(chip(2), null, '아무 말도 없는 장소에는 붙이지 않는다');

  // 공식 예약 페이지는 https만 링크가 된다(safeUrl) — 열어도 예약 완료로 바뀌지 않는다
  const link = spots[0].querySelector('a.spotMetaItem.adm');
  assert.equal(link.getAttribute('href'), 'https://tickets.alhambra.test');
  assert.equal(link.getAttribute('rel'), 'noopener');
  w.close();
});

test('통합: 장소를 복사해도 내 예약 완료는 따라가지 않는다', { skip: noJsdom }, () => {
  const w = boot();
  withTrip(w, JSON.stringify([{ title: '첫날', spots: [
    { name: '알함브라', city: '그라나다', lat: 37.17, lng: -3.59,
      admission: { source: 'USER', requirement: 'REQUIRED', personalStatus: 'BOOKED', officialURL: 'https://tickets.alhambra.test' } }
  ] }]));
  w.eval(`render(); copySpot(0,0)`);
  const copy = JSON.parse(w.eval(`JSON.stringify(trip().days[0].spots[1].admission)`));
  assert.equal(copy.requirement, 'REQUIRED', '예약 요건은 그 장소의 성질이라 따라간다');
  assert.equal(copy.officialURL, 'https://tickets.alhambra.test');
  assert.equal('personalStatus' in copy, false, '예약 완료는 이 방문의 사실이다 — 복사본까지 예약된 것으로 말하지 않는다');
  w.close();
});

// ── 영수증 사진 — 웹은 있다는 사실만 말한다 ──────────────────────────────────
//
// ⚠️ 웹에 붙이기·보기를 만들 수 없다. 문서에 실리는 것은 원본이 아니라 iOS 사진 보관함의
// 식별자뿐이라 브라우저는 그 문자열로 아무것도 열지 못하고, 원본을 문서에 넣는 것은 금지다
// (저장할 때마다 통째로 오가므로 동기화가 무거워지고 공유 링크가 터진다).
// 그래서 웹이 할 수 있는 정직한 일은 개수를 말하는 것과, **조용히 버리지 않는 것**이다.

test('통합: 영수증 사진은 웹에서 개수만 말하고, 웹에서 고쳐도 사라지지 않는다', { skip: noJsdom }, () => {
  const w = boot();
  w.eval(`store.trips.push({id:'__it__',name:'T',start:'2026-08-01',days:[{title:'첫날',spots:[]}],
    bookings:[{id:'bk1',type:'hotel',title:'Cap Rocat',price:400000,start:'2026-08-01',end:'2026-08-03',
               photos:['ph-1','ph-2']}],
    costItems:[{id:'ci1',kind:'OTHER',title:'유심',amount:20000}]});
    store.activeId='__it__'; activeDay=0; renderBookingList();`);

  const rows = [...w.document.querySelectorAll('#bookingListBody .tripRow')].map((r) => r.textContent);
  assert.ok(rows.some((t) => t.includes('사진 2장')), '붙여 둔 사진이 있다는 것은 말한다');
  assert.equal(rows.some((t) => t.includes('사진 0장')), false, '없는 것은 말하지 않는다');

  w.eval(`openBookingModal('bk1')`);
  const note = w.document.getElementById('bkPhotos');
  assert.equal(note.style.display, 'block');
  assert.match(note.textContent, /붙인 기기에서만/, '왜 안 보이는지까지 말한다 — 사라진 줄 알면 다시 붙인다');

  // 웹에서 이름만 고쳐 저장해도 참조는 그대로다(사진을 떼는 화면이 없으니 떼어져서도 안 된다)
  w.document.getElementById('bkTitle').value = 'Cap Rocat 디럭스';
  w.document.getElementById('bkSave').click();
  const saved = JSON.parse(w.eval(`JSON.stringify(trip().bookings[0])`));
  assert.equal(saved.title, 'Cap Rocat 디럭스');
  assert.deepEqual(saved.photos, ['ph-1', 'ph-2']);

  // 사진이 없는 항목에는 아무 줄도 없다
  w.eval(`openBookingModal('ci1')`);
  assert.equal(w.document.getElementById('bkPhotos').style.display, 'none');
  w.close();
});

// ── 덜어내고 한 곳으로 모은 것 ────────────────────────────────────────────────

test('통합: carry 규칙은 한 곳이다 — dayContext와 carryStayFor가 같은 답을 낸다', { skip: noJsdom }, () => {
  const w = boot();
  withTrip(w, JSON.stringify([
    { title: '첫날', spots: [
      { name: '광장', city: 'MAD', lat: 40.41, lng: -3.70 },
      { name: '호텔', city: 'MAD', lat: 40.42, lng: -3.70, stay: true }
    ] },
    { title: '이튿날', spots: [{ name: '공원', city: 'MAD', lat: 40.43, lng: -3.70 }] },
    { title: '사흘째', startPolicy: 'none', spots: [{ name: '공항', city: 'MAD', lat: 40.47, lng: -3.56 }] }
  ]));
  for (const di of [0, 1, 2]) {
    assert.deepEqual(w.eval(`JSON.stringify(dayContext(${di}).carry)`),
                     w.eval(`JSON.stringify(carryStayFor(${di}))`), `Day ${di + 1}`);
  }
  // 둘째 날만 🏠가 붙는다 — 첫날은 이월받을 것이 없고, 셋째 날은 startPolicy:'none'이다
  assert.equal(w.eval('carryStayFor(0)'), null);
  assert.equal(w.eval('dayContext(1).carry.name'), '호텔');
  assert.equal(w.eval('dayContext(2).carry'), null);
  // ⚠️ anchor는 carry가 아니다 — 셋째 날은 이월이 없지만 둘째 날은 숙소가 아닌 마지막 장소를 앵커로 쓴다
  assert.equal(w.eval('dayContext(2).anchor'), null);
  w.close();
});

test('통합: 샘플 여행 판정은 lib 하나를 지난다 — app.js에 id 리터럴이 없다', { skip: noJsdom }, () => {
  const w = boot();
  assert.equal(w.eval('typeof isSampleTrip'), 'function', 'lib의 판정이 전역에 있다');
  assert.equal(w.eval(`isSampleTrip({id:SAMPLE_TRIP_ID})`), true);
  // 첫 방문에 심는 여행은 그 판정을 통과해야 클라우드에 올라가지 않는다
  assert.equal(w.eval('isSampleTrip(store.trips[0])'), true, '부팅 시 심은 것이 샘플이다');
  assert.equal(w.eval('store.activeId'), w.eval('store.trips[0].id'));

  const source = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'app.js'), 'utf8');
  assert.equal(source.includes('spain2026'), false, 'app.js에 샘플 id 리터럴이 남아 있다 — lib 상수를 쓴다');
  w.close();
});

// ── 3장: 옮길 것 ──────────────────────────────────────────────────────────────

test('통합: 여행 목록 진입점은 헤더 피커 하나다', { skip: noJsdom }, () => {
  const w = boot();
  assert.equal(w.document.getElementById('tripListBtn'), null, '☰의 중복 항목이 없다');
  assert.equal(w.eval('typeof openTripList'), 'function', '여는 규칙은 함수 하나다');
  w.document.getElementById('tripPickerBtn').click();
  assert.ok(w.document.getElementById('tripListBg').classList.contains('show'), '피커가 목록을 연다');
  w.close();
});

test('통합: ☰ 안에만 있는 것은 있다는 표시를 바깥에 낸다', { skip: noJsdom }, () => {
  const w = boot();
  withTrip(w, JSON.stringify([{ title: '첫날', spots: [] }]));
  w.eval('render()');
  // 아무것도 없으면 아무 말도 하지 않는다
  assert.equal(w.document.getElementById('menuBadge').hidden, true);
  assert.equal(w.document.getElementById('noteCount').hidden, true);
  assert.equal(w.document.getElementById('moreBtn').getAttribute('aria-label'), '메뉴');

  // 챙긴 메모(done)는 세지 않는다 — 배지는 '아직 볼 것이 남았다'는 뜻이다
  w.eval(`trip().notes=[{id:'n1',cat:'VISA',title:'비자',body:'',done:true},
                        {id:'n2',cat:'ENTRY',title:'입국 신고',body:''}]; render();`);
  assert.equal(w.document.getElementById('noteCount').textContent, '1');
  assert.equal(w.document.getElementById('menuBadge').hidden, false);
  assert.match(w.document.getElementById('moreBtn').getAttribute('aria-label'), /준비 메모 1/);

  // 후보는 이번 세션에서 그 여행의 보드를 받아 본 적이 있을 때만 센다 — 세려고 서버를 묻지 않는다
  assert.equal(w.document.getElementById('candCount').hidden, true, '받아 본 적이 없으면 말하지 않는다');
  w.eval(`candTripId=trip().id; candRows=[{id:1},{id:2},{id:3}]; renderMenuBadges();`);
  assert.equal(w.document.getElementById('candCount').textContent, '3');
  assert.match(w.document.getElementById('moreBtn').getAttribute('aria-label'), /가고 싶은 곳 3/);
  w.close();
});

test('통합: 하루 범위는 필터바와 범례가 같은 규칙을 지난다', { skip: noJsdom }, () => {
  const w = boot();
  withTrip(w, JSON.stringify([
    { title: '첫날', spots: [{ name: '광장', city: 'MAD', lat: 40.41, lng: -3.70 }] },
    { title: '이튿날', spots: [{ name: '공원', city: 'MAD', lat: 40.43, lng: -3.70 }] }
  ]));
  w.eval('render()');
  assert.equal(w.eval('typeof setDayScope'), 'function', '규칙이 한 곳에 있다');

  // 범례에서 고른 날이 필터바 칩과 같은 상태를 만든다
  const legDay = w.document.querySelector('#legend .legDay[data-di="1"]');
  assert.ok(legDay, '범례에 일자 줄이 있다');
  legDay.click();
  assert.equal(w.eval('activeDay'), 2, '범례가 activeDay를 옮긴다');
  const chips = [...w.document.querySelectorAll('#filterbar .chip')];
  assert.ok(chips.find((c) => c.textContent.includes('Day 2')).classList.contains('active'),
            '필터바 칩도 같은 날이 켜진다 — 두 컨트롤이 한 상태를 본다');
  w.close();
});

test('통합: 세 비용 화면이 각자 무슨 기준인지 말한다', { skip: noJsdom }, () => {
  const w = boot();
  w.eval(`store.trips.push({id:'__it__',name:'T',start:'2026-08-01',days:[{title:'첫날',spots:[]}],
    bookings:[{id:'bk1',type:'hotel',title:'호텔',price:400000,start:'2026-08-01',end:'2026-08-03'}]});
    store.activeId='__it__'; activeDay=0; render(); renderBookingList();`);
  // 예약 결제 금액 목록 — 총액이라는 것(필터바와 같은 문장, bookingBasisHint)
  assert.match(w.document.getElementById('bookingListBody').textContent, /예약 금액은 비용에 자동으로 들어가요/);
  // 비용 진입점 — 여행 전체 예상 비용이 같은 원본을 보여 준다.
  w.eval('openCostDialog()');
  assert.match(w.document.getElementById('mobileCostDialog').textContent, /여행 전체 예상 비용/);
  w.close();
});

test('통합: 작은 버튼을 인라인 style로 만들지 않는다', { skip: noJsdom }, () => {
  const fs = require('node:fs'), path = require('node:path');
  for (const f of ['app.js', 'index.html']) {
    const src = fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
    assert.equal(/font-size:11px;padding:2px/.test(src), false,
                 `${f}에 작은 버튼 인라인 스타일이 남아 있다 — .btn.sm을 쓴다`);
  }
});

test('통합: 장소 비용은 장소 편집기의 요약 한 줄에서 열고, 장소를 저장할 때 원본에 들어간다', {skip:noJsdom}, () => {
  // 2026-10-04 — 같은 spot.cost를 장소 편집기(2칸)와 예약 결제 목록 안의 '장소 비용 입력'(8칸)이 따로 받았다. 이제 한 창이다
  const w=boot();
  withTrip(w, `[{spots:[{name:'미술관',lat:40.41,lng:-3.69,cost:12.5,cur:'EUR',payState:'PAID',paidOn:'2026-10-01',costBasis:'PER_PERSON',costPeople:2,photos:['receipt'],custom:'keep',status:'COMPLETED'}]}]`);
  const el=id=>w.document.getElementById(id);
  w.eval('openSpotModal(0,0)');
  assert.match(el('spotCostBtn').textContent,/€12\.50 × 2명|1인/,'요약은 1인 금액 × 인원');
  el('spotCostBtn').click();
  assert.equal(el('placeCostDialog').open,true);
  assert.equal(el('costAmount').value,'12.5');
  assert.equal(el('costCurrency').value,'EUR');
  assert.equal(el('costPayState').value,'PAID');
  assert.equal(el('costPaidOn').value,'2026-10-01');
  assert.equal(el('costPerPerson').checked,true,'1인 금액이에요');
  assert.equal(el('costPeople').value,'2');
  el('costAmount').value='15.25'; el('costPaidOn').value='2026-10-02'; el('costPlaceSave').click();
  assert.equal(el('placeCostDialog').open,false);
  assert.equal(w.eval('trip().days[0].spots[0].cost'),12.5,'장소를 저장하기 전에는 원본이 그대로다');
  el('spotSave').click();
  assert.equal(w.eval('trip().days[0].spots[0].cost'),15.25);
  assert.equal(w.eval('trip().days[0].spots[0].paidOn'),'2026-10-02');
  assert.equal(w.eval('trip().days[0].spots[0].photos[0]'),'receipt');
  assert.equal(w.eval('trip().days[0].spots[0].custom'),'keep','편집기가 모르는 필드를 떨어뜨리지 않는다');
  assert.equal(w.eval('trip().days[0].spots[0].status'),'COMPLETED','다녀옴 표시도 남는다');
  // 비용 지우기 — 장소는 남고 비용 칸만 빠진다
  w.eval('openSpotModal(0,0)'); el('spotCostBtn').click(); el('costPlaceDelete').click();
  assert.match(el('spotCostBtn').textContent,/미정/);
  el('spotSave').click();
  assert.equal(w.eval('trip().days[0].spots.length'),1);
  assert.equal(w.eval('trip().days[0].spots[0].cost'),undefined);
  assert.equal(w.eval('trip().days[0].spots[0].payState'),undefined);
  // 예약 결제 금액 목록에는 이제 장소 비용 버튼이 없다(그 목록의 안내가 '장소 비용은 여기가 아니다'라고 말했다)
  assert.equal(el('costPlaceOpen'),null);
  w.close();
});

test('통합: 보고 있는 일자(1부터 센다, 0=전체)를 일자 인덱스로 옮길 때 하루 밀리지 않는다', {skip:noJsdom}, () => {
  const w=boot();
  try{
    const days=`[{spots:[{name:'A1',lat:37.5,lng:127}]},{spots:[{name:'B1',lat:37.6,lng:127.1}]},{spots:[{name:'C1',lat:37.7,lng:127.2}]}]`;
    const el=id=>w.document.getElementById(id);
    withTrip(w, days, 1);

    // 지도 빈 화면의 '첫 장소 검색' — Day 1을 보는 중이면 Day 1에 넣는다
    el('mapEmptySearch').click();
    assert.equal(w.eval('editing.di'),0,'Day 1 칩에서 Day 2 장소 추가가 열리면 안 된다');
    w.eval('activeDay=3'); el('mapEmptySearch').click();
    assert.equal(w.eval('editing.di'),2,'마지막 날도 그 날이다');
    w.eval('activeDay=0'); el('mapEmptySearch').click();
    assert.equal(w.eval('editing.di'),0,'전체를 보는 중이면 Day 1');

    // 기간 줄이기 — 남는 날을 보고 있었다면 그 날에 머문다
    w.eval('activeDay=2; resizeTripDays(2)');
    assert.equal(w.eval('activeDay'),2,'마지막 날을 보는 중이어도 전날로 튀지 않는다');
    w.eval('activeDay=2; resizeTripDays(1)');
    assert.equal(w.eval('activeDay'),1,'사라진 날을 보고 있었다면 남은 마지막 날로');
    w.eval(`trip().days.push({spots:[]}); activeDay=1; resizeTripDays(1)`);
    assert.equal(w.eval('activeDay'),1,'하루짜리가 되어도 전체로 바뀌지 않는다');
  }finally{ w.close(); }
});

// ── ux3:engine ──
// 여행 중 판단 엔진(adaptive.js)의 결과가 화면에 그대로 닿는지 — 숫자·조사·남은 계획·이동 수단(2026-10-03 3차 UX 검토)

test('통합(ux3): 머무는 동안 제때면 조정 카드가 없고, 늦으면 어느 예약에 늦는지와 받침에 맞는 조사로 말한다', { skip: noJsdom }, () => {
  const w = boot();
  try {
    withAdaptTrip(w, [
      { startAt: '09:00', mode: 'car', spots: [S('경복궁', 40.41, { stayMin: 120 }), S('북촌한옥마을', 40.44, { stayMin: 60 }), S('광장시장', 40.47, { bookAt: '12:30', stayMin: 60 })] },
      { spots: [] }
    ], { now: 10 * 60 + 30 });   // 경복궁에 머무는 중, 12:30 예약에는 제때
    w.eval('renderTravel(0)');
    assert.ok(!cardsIn(w).some((c) => c.dataset.type === 'REPLAN'), '제때 가는 중에 "지연" 조정을 권하지 않는다');
    w.eval(`trip().days[0].spots[2].bookAt='11:45'; renderTravel(0)`);
    const card = cardsIn(w).filter((c) => c.dataset.type === 'REPLAN')[0];
    assert.ok(card, '이대로면 늦는다');
    assert.match(card.textContent, /이대로면 광장시장 11:45 예약에 \d+분 늦어요/);
    assert.ok(!/지연|밀렸|을\(를\)|마을는/.test(card.textContent), card.textContent);
    assert.match(card.textContent, /북촌한옥마을은 다음 날 앞쪽으로 옮겨요/, '뺄 곳은 늦는 예약 앞의 북촌 하나다');
    assert.ok(!cardsIn(w).some((c) => c.dataset.suggestionType === 'NEXT_ACTIVITY'), '빼자는 카드 옆에서 한 곳 더 가자고 하지 않는다');
  } finally { w.close(); }
});

test('통합(ux3): 한 시간이 넘는 예약 대기는 시간으로 말한다', { skip: noJsdom }, () => {
  const w = boot();
  try {
    withAdaptTrip(w, [{ startAt: '09:00', mode: 'car', spots: [S('호텔', 40.40, { stay: true, stayMin: 0 }), S('저녁 예약', 40.41, { bookAt: '19:00', stayMin: 90 })] }]);
    w.eval('render()');
    const text = w.document.getElementById('sidebar').textContent;
    assert.match(text, /⏳ \d+시간( \d+분)? 대기/);
    assert.ok(!/⏳ \d{3,}분/.test(text), '세 자리 분으로 말하지 않는다');
  } finally { w.close(); }
});

test('통합(ux3): 비행기로 도착한 날의 시내 제안은 그 장소의 수단으로 이동 시간을 잰다', { skip: noJsdom }, () => {
  const w = boot();
  try {
    withAdaptTrip(w, [
      { startAt: '07:00', mode: 'flight', spots: [
        { name: '바라하스 공항', city: '마드리드', lat: 40.49, lng: -3.57, stayMin: 30 },
        { name: '호텔', city: '마드리드', lat: 40.42, lng: -3.70, stay: true, legMode: 'taxi', stayMin: 0 }] },
      { startAt: '09:00', mode: 'transit', spots: [S('프라도', 40.45, { stayMin: 60 })] }
    ], { now: 10 * 60 });
    w.eval('renderTravel(0)');
    const r = JSON.parse(w.eval(`JSON.stringify(_adapt.res.ranked.filter(r=>r.title==='프라도')[0]||null)`));
    assert.ok(r, '다른 날 명소를 제안한다');
    assert.ok(r.estimatedTravelTime >= 5, '3km 넘는 시내 이동을 비행기 속도로 재지 않는다: ' + r.estimatedTravelTime);
  } finally { w.close(); }
});

test('통합(ux3): 빈 시간 채우기는 남은 계획을 함께 그리고, 배고프다고 하면 식사 카드가 맨 위다', { skip: noJsdom }, () => {
  const w = boot();
  try {
    withAdaptTrip(w, [
      { startAt: '09:00', mode: 'car', spots: [S('경복궁', 40.41, { stayMin: 120, status: 'COMPLETED' }), S('북촌한옥마을', 40.415, { stayMin: 60 }),
        S('명동교자', 40.42, { bookAt: '19:00', stayMin: 60, desc: '저녁' })] },
      { spots: [S('창덕궁', 40.418, { stayMin: 60 })] }
    ], { now: 11 * 60 });
    w.eval('renderTravel(0); buildDayFlow(0)');
    const rows = Array.from(w.document.querySelectorAll('#travelPlan .sgFlowRow'));
    assert.ok(rows.some((r) => r.classList.contains('planned') && /북촌한옥마을/.test(r.textContent)), '남은 계획(북촌)이 흐름에 있다');
    assert.ok(!rows.some((r) => /경복궁/.test(r.textContent)), '다녀온 곳은 없다');
    assert.ok(!rows.some((r) => r.classList.contains('add') && /저녁 시간이 비어/.test(r.textContent)), '저녁 예약이 있는데 저녁을 또 넣지 않는다');
    assert.ok(!/쉬었다가/.test(w.document.getElementById('travelSuggest').textContent), '남은 곳이 있는데 다음 예약까지 쉬라고 하지 않는다');
    w.eval(`applyIntent('배고파', 0)`);
    assert.equal(w.eval('_adapt.res.suggestions[0].action.kind'), 'EAT', '식사를 먼저 챙기겠다고 했으면 식사 카드가 맨 위다');
  } finally { w.close(); }
});

test('통합(ux3): 제안 카드에서 "다른 제안 보기"로 물린 곳은 열려 있는 하루 흐름에서도 빠진다', { skip: noJsdom }, () => {
  const w = boot();
  try {
    const many = [];
    for (let i = 0; i < 8; i++) many.push(S('후보' + i, 40.41 + i * 0.002, { stayMin: 30 }));
    withAdaptTrip(w, [
      { startAt: '09:00', mode: 'car', spots: [S('프라도', 40.41, { stayMin: 120, status: 'COMPLETED' }), S('저녁 예약', 40.42, { bookAt: '19:30', stayMin: 90 })] },
      { spots: many }
    ], { now: 11 * 60 + 30 });
    w.eval('renderTravel(0); buildDayFlow(0)');
    const addRows = () => Array.from(w.document.querySelectorAll('#travelPlan .sgFlowRow.add')).map((r) => r.textContent);
    const shown = cardsIn(w).filter((c) => c.dataset.suggestionType === 'NEXT_ACTIVITY').map((c) => c.querySelector('.sgTitle').textContent);
    assert.ok(shown.length > 0);
    assert.ok(addRows().some((t) => shown.some((n) => t.indexOf(n) >= 0)), '처음에는 같은 곳이 양쪽에 있다');
    buttonIn(w.document.getElementById('travelSuggest'), '다른 제안 보기').click();
    const after = addRows();
    shown.forEach((n) => assert.ok(!after.some((t) => t.indexOf(n) >= 0), n + '은(는) 물렸는데 흐름에 남았다: ' + after.join(' / ')));
  } finally { w.close(); }
});

test('통합(ux3): 뺄 곳이 없어 조정 카드가 없는 날에는 한 줄로 늦는다고 말하고, 없는 카드를 가리키지 않는다', { skip: noJsdom }, () => {
  const w = boot();
  try {
    withAdaptTrip(w, [
      { startAt: '14:00', mode: 'car', spots: [S('롯데호텔 서울', 40.40, { desc: '숙소' }), S('바라하스 공항 (MAD)', 40.45, { stayMin: 30 }),
        S('Dinner', 40.50, { bookAt: '15:00' })] },
      { spots: [S('레티로 공원', 40.47)] }
    ], { now: 14 * 60 + 10 });
    w.eval('renderTravel(0); buildDayFlow(0)');
    assert.ok(!cardsIn(w).some((c) => c.dataset.type === 'REPLAN'), '기존과 제안이 같은 조정 카드는 없다');
    const notice = w.document.querySelector('#travelSuggest .sgNotice');
    assert.ok(notice && /이대로면 Dinner 15:00 예약에 .+ 늦어요/.test(notice.textContent), '늦는다는 사실은 한 줄로 남는다');
    const flowText = w.document.getElementById('travelPlan').textContent;
    assert.match(flowText, /더 넣지 않았어요/);
    assert.ok(!/일정 조정 제안을 먼저 확인/.test(flowText), '없는 조정 카드를 가리키지 않는다: ' + flowText);
  } finally { w.close(); }
});

// ── ux3:search ──
// 2026-10-03 3차 UX 검토 — 장소 검색·장소 정체성(P0-1 · P1-14 · P2-12 · P2-24~27)

/** 카카오 SDK를 가짜로 — 주변(location이 있는 요청)과 전국에서 다른 결과를 준다. 무엇을 물었는지 남긴다 */
function fakeKakao(w, near, wide) {
  // 지도는 그리지 않는다 — 국내 일정이면 render()가 카카오 지도를 만들려 하는데 가짜 SDK에는 Map이 없다
  w.eval(`window.__kq=[]; _kakaoReady=Promise.resolve(true); ensureKakaoMap=async()=>false;
    window.kakao={maps:{LatLng:function(lat,lng){this.lat=lat;this.lng=lng;},
      services:{Status:{OK:'OK',ZERO_RESULT:'ZERO_RESULT',ERROR:'ERROR'},
        Places:function(){ this.keywordSearch=(q,cb,opts)=>{ const isNear=!!(opts&&opts.location);
          window.__kq.push({q,near:isNear});
          const data=((isNear? ${JSON.stringify(near)} : ${JSON.stringify(wide)})[q])||[];
          cb(data, data.length?'OK':'ZERO_RESULT'); }; }}}};`);
}
const kdoc = (name, lat, lng, extra) => Object.assign({ place_name: name, road_address_name: '', address_name: '제주특별자치도 제주시 연동 1',
  x: String(lng), y: String(lat), category_group_code: '', id: String(Math.round(lat * 1000 + lng)), phone: '', category_name: '' }, extra || {});
const resultNames = (w) => Array.from(w.document.querySelectorAll('.placeSearchResult .psrName')).map((e) => e.textContent);
const tick = (ms) => new Promise((r) => setTimeout(r, ms || 0));

test('ux3 검색: 도시로 좁힌 결과에 같은 이름이 없으면 전국에서 다시 찾고, 그렇다고 말한다(P0-1)', { skip: noJsdom }, async () => {
  const w = boot();
  try {
    withTrip(w, JSON.stringify([{ spots: [
      { name: '제주국제공항', city: '제주', lat: 33.5104, lng: 126.4914, cat: 'transport' },
      { name: '동문시장', city: '제주', lat: 33.5116, lng: 126.5262 }] }, { spots: [] }]));
    fakeKakao(w,
      { 성산일출봉: [kdoc('리리스', 33.50, 126.53, { category_name: '음식점 > 술집 > 칵테일바' })],
        흑돼지: [kdoc('흑돈가 제주본점', 33.49, 126.49)] },
      { 성산일출봉: [kdoc('성산일출봉', 33.4581, 126.9425, { address_name: '제주특별자치도 서귀포시 성산읍 성산리 1', category_name: '여행 > 관광,명소' })],
        흑돼지: [kdoc('흑돼지 강남점', 37.50, 127.03)] });
    w.eval('render(); openSpotModal(0,-1)');
    assert.equal(w.document.getElementById('spotCity').value, '제주', '그날 장소의 도시(공항은 건너뛴다)');
    w.document.getElementById('spotSearch').value = '성산일출봉';
    await w.eval('doSearch()');
    assert.deepEqual(JSON.parse(w.eval('JSON.stringify(window.__kq.map(x=>x.near))')), [true, false], '주변 먼저 — 같은 이름이 없어 전국');
    assert.equal(resultNames(w)[0], '성산일출봉', '반경 안의 칵테일바가 아니다');
    assert.match(w.document.querySelector('#searchRes .searchScope').textContent, /제주 근처에는 같은 이름이 없어 전체에서 찾았어요/);

    // 흔한 이름은 주변 결과 그대로 — 좁혔다는 사실과 넓히는 길을 함께 보인다
    w.document.getElementById('spotSearch').value = '흑돼지';
    await w.eval('doSearch()');
    assert.deepEqual(resultNames(w), ['흑돈가 제주본점']);
    const note = w.document.querySelector('#searchRes .searchScope');
    assert.match(note.textContent, /제주 근처 결과예요/);
    note.querySelector('button').click();
    await tick(20);
    assert.deepEqual(resultNames(w), ['흑돼지 강남점'], '전체에서 찾기');
    assert.equal(w.eval('window.__kq[window.__kq.length-1].near'), false);
  } finally { w.close(); }
});

test('ux3 검색: 해외 여행의 빈 날은 이 여행의 장소를 기준으로 Google에서 찾고, 도시는 이 여행의 표기로 채운다(P0-1·P2-25)', { skip: noJsdom }, async () => {
  const w = boot();
  try {
    withTrip(w, JSON.stringify([{ spots: [{ name: '루브르 박물관', city: '파리', lat: 48.8606, lng: 2.3376, cat: 'sight' }] }, { spots: [] }]));
    fakeKakao(w, {}, { '오르세 미술관': [kdoc('오르세미술관 카페', 36.64, 127.49)] });
    w.eval(`window.__g=[]; fetchPlaceDetails=async(s)=>({kind:'saved',name:s.name});
      googlePlaces=async(q,near)=>{ window.__g.push({q,near}); return {list:[{name:'오르세 미술관',addr:'Rue de Lille, Paris',city:'Paris',lat:48.86,lng:2.3266,placeId:'orsay',cat:'sight'}],err:null}; };`);
    w.eval('render(); openSpotModal(1,-1)');
    assert.equal(w.document.getElementById('spotCity').value, '', '그날 장소가 없으면 도시 칸은 비어 있다');
    w.document.getElementById('spotSearch').value = '오르세 미술관';
    await w.eval('doSearch()');
    assert.equal(w.eval('window.__kq.length'), 0, '한글로 쳐도 국내(청주·수원)로 가지 않는다');
    const g = JSON.parse(w.eval('JSON.stringify(window.__g)'));
    assert.equal(g.length, 1);
    assert.ok(Math.abs(g[0].near.lat - 48.8606) < 1e-6, '이 여행의 다른 날 장소가 기준');
    w.document.querySelector('.placeSearchResult').click();
    await tick();
    Array.from(w.document.querySelectorAll('#placeDetailsActions button')).find((b) => b.textContent === '시간·메모 정하고 담기').click();
    assert.equal(w.document.getElementById('spotCity').value, '파리', "'Paris'가 아니라 이 여행이 쓰는 '파리'");
    assert.match(w.document.getElementById('coordHint').textContent, /위치 확인됨 ✓ · Rue de Lille, Paris/, '좌표 대신 주소');
  } finally { w.close(); }
});

test('ux3 검색: 기준점 없이 한글로 친 해외 고유명은 국내에 같은 이름이 없을 때만 Google에도 묻는다(P0-1)', { skip: noJsdom }, async () => {
  const w = boot();
  try {
    withTrip(w, '[{spots:[]}]');
    fakeKakao(w, {}, { 에펠탑: [kdoc('구에펠탑', 34.74, 127.73, { address_name: '전남 여수시 돌산읍' })],
      성산일출봉: [kdoc('성산일출봉', 33.4581, 126.9425)] });
    w.eval(`window.__g=[]; googlePlaces=async(q,near)=>{ window.__g.push({q,near}); return {list:[{name:'에펠탑',city:'파리',lat:48.8584,lng:2.2945,placeId:'eiffel'}],err:null}; };`);
    w.eval('render(); openSpotModal(0,-1)');
    w.document.getElementById('spotSearch').value = '에펠탑';
    await w.eval('doSearch()');
    assert.equal(resultNames(w)[0], '에펠탑', '여수의 구에펠탑이 아니다');
    w.document.getElementById('spotSearch').value = '성산일출봉';
    await w.eval('doSearch()');
    assert.equal(resultNames(w)[0], '성산일출봉');
    assert.equal(w.eval('window.__g.length'), 1, '국내에 같은 이름이 있으면 Google(과금)을 부르지 않는다');
  } finally { w.close(); }
});

test('ux3 검색: 다른 장소에서 수백 km 떨어진 곳은 결과 줄에서 말하고, 담기 전에 한 번 묻는다(P0-1)', { skip: noJsdom }, async () => {
  const w = boot();
  try {
    withTrip(w, JSON.stringify([{ spots: [{ name: '루브르 박물관', city: '파리', lat: 48.8606, lng: 2.3376 }] }, { spots: [] }]));
    w.eval(`window.__asked=[]; window.__answer=false; confirm=(m)=>{ window.__asked.push(m); return window.__answer; };
      googlePlaces=async()=>({list:[{name:'구에펠탑',addr:'전남 여수시',city:'여수',lat:34.74,lng:127.73}],err:null});`);
    w.eval('render(); openSpotModal(1,-1)');
    w.document.getElementById('spotSearch').value = 'tour eiffel';
    await w.eval('doSearch()');
    assert.match(w.document.querySelector('.placeSearchResult .psrFar').textContent, /약 9,\d{3}km 떨어진 곳이에요/);

    const el = (id) => w.document.getElementById(id);
    el('spotName').value = '구에펠탑'; el('spotCity').value = '여수'; el('spotLat').value = '34.74'; el('spotLng').value = '127.73';
    el('spotSave').onclick();
    assert.equal(w.eval('window.__asked.length'), 1);
    assert.match(w.eval('window.__asked[0]'), /구에펠탑[\s\S]*약 9,\d{3}km/);
    assert.equal(w.eval('trip().days[1].spots.length'), 0, '아니라고 하면 담지 않는다');
    assert.ok(el('spotModalBg').classList.contains('show'), '쓰던 칸으로 돌아간다');
    w.eval('window.__answer=true');
    el('spotSave').onclick();
    assert.equal(w.eval('trip().days[1].spots.length'), 1, '맞다고 하면 담는다');

    // 공항은 원래 멀다 — 묻지 않는다
    w.eval('openSpotModal(1,-1)');
    el('spotName').value = '인천국제공항'; el('spotLat').value = '37.46'; el('spotLng').value = '126.44';
    el('spotSave').onclick();
    assert.equal(w.eval('window.__asked.length'), 2, '공항은 묻지 않는다');
    assert.equal(w.eval('trip().days[1].spots.length'), 2);
  } finally { w.close(); }
});

test('ux3 붙여넣기: 공항의 도시는 다음 줄의 검색 기준이 아니고, 찾은 곳의 이름을 보이며 다르면 확인을 청한다(P0-1·P2-27)', { skip: noJsdom }, async () => {
  const w = boot();
  try {
    stubGeocode(w, {
      '간사이 국제공항': [{ name: '간사이 국제공항', addr: '오사카부 이즈미사노시', city: 'Izumisano', lat: 34.43, lng: 135.23, cat: 'transport' }],
      '쿠로몬 시장': [{ name: '구로몬 시장', addr: '오사카 주오구', city: '오사카', lat: 34.665, lng: 135.506 }],
      '신사이바시': [{ name: '린쿠 프리미엄 아울렛', addr: '이즈미사노', city: 'Izumisano', lat: 34.40, lng: 135.30 },
        { name: '신사이바시스지 상점가', addr: '오사카', city: '오사카', lat: 34.67, lng: 135.50 }],
      '기요미즈데라': [{ name: '기요미즈데라', addr: '교토', city: '교토', lat: 34.99, lng: 135.78 }]
    });
    w.document.getElementById('pasteText').value = [
      '[day1] 11월 12일(목) 오사카', '- 간사이 국제공항', '- 쿠로몬 시장', '- 신사이바시',
      '[day2] 11월 13일(금) 교토', '- 기요미즈데라', '- 카와카미안'].join('\n');
    w.document.getElementById('pasteTarget').value = 'new';
    await w.eval('runPaste()');
    w.eval('pv.rows.forEach(r=>{ r.include=true; }); renderPastePreview()');
    await w.eval('pvGeocodeAll()');
    const calls = JSON.parse(w.eval('JSON.stringify(window.__geo)'));
    const hint = (name) => calls.find((c) => c.name === name).city;
    assert.notEqual(hint('쿠로몬 시장'), 'Izumisano', '공항이 있는 도시로 좁히지 않는다');
    assert.equal(hint('신사이바시'), '오사카', '공항 다음에 찾은 곳의 도시');
    assert.equal(hint('카와카미안'), '교토', '그날 먼저 찾은 곳의 도시가 더 가깝다(당일치기)');
    assert.equal(w.eval('pv.learnedCity'), '오사카');

    const rowOf = (name) => Array.from(w.document.querySelectorAll('#pvList .pvRow')).find((r) => r.querySelector('.pvName').value === name);
    const kuro = rowOf('쿠로몬 시장').querySelector('.pvChip.ok');
    assert.match(kuro.textContent, /구로몬 시장/, '찾은 곳의 이름을 보인다');
    assert.doesNotMatch(kuro.textContent, /확인 필요/, '음역 차이는 같은 곳');
    const shin = rowOf('신사이바시').querySelector('.pvChip.ok');
    assert.match(shin.textContent, /린쿠 프리미엄 아울렛.*확인 필요/, '이름이 다르면 확인을 청한다');
    // 이름 없는 칸이 없다
    assert.equal(rowOf('쿠로몬 시장').querySelector('.pvName').getAttribute('aria-label'), 'Day 1 장소 이름');
    assert.equal(rowOf('신사이바시').querySelector('select.pvPick').getAttribute('aria-label'), '신사이바시 위치 후보');
  } finally { w.close(); }
});

test('ux3 숙소: 종류가 숙소면 숙소로 계산되고, 그 칸은 상세 설정이 아니라 종류 곁에 있다(P1-14)', { skip: noJsdom }, async () => {
  const w = boot();
  try {
    withTrip(w, JSON.stringify([{ spots: [{ name: '동문시장', city: '제주', lat: 33.5116, lng: 126.5262 }] }, { spots: [] },
      { spots: [{ name: '옛 호텔', city: '제주', lat: 33.49, lng: 126.49, cat: 'stay' }] }]));
    w.eval(`fetchPlaceDetails=async(s)=>({kind:'saved',name:s.name});
      routedSearch=async()=>[{name:'신라스테이 제주',addr:'제주시 노연로',city:'제주',lat:33.4887,lng:126.4927,kakaoId:'77',cat:'stay'}];`);
    const el = (id) => w.document.getElementById(id);
    w.eval('render(); openSpotModal(0,-1)');
    assert.equal(el('spotStayRow').style.display, 'none', '숙소가 아니면 보이지 않는다');
    assert.ok(!el('spotAdvanced').contains(el('spotStay')), '상세 설정 안에 숨지 않는다');
    el('spotSearch').value = '신라스테이 제주';
    await w.eval('doSearch()');
    w.document.querySelector('.placeSearchResult').click();
    await tick();
    Array.from(w.document.querySelectorAll('#placeDetailsActions button')).find((b) => b.textContent === 'Day 1에 담기').click();
    await tick();
    const saved = JSON.parse(w.eval('JSON.stringify(trip().days[0].spots[1])'));
    assert.equal(saved.cat, 'stay');
    assert.equal(saved.stay, true, "검색으로 담은 호텔이 '🏠'로 보이면서 숙소로 계산되지 않던 자리");
    assert.equal(w.eval('dayStartAnchor(trip().days,1,[]).name'), '신라스테이 제주', '다음 날 출발점은 식당이 아니라 호텔');

    // 종류를 고르면 같은 규칙 — 숙소면 켜고, 다른 종류면 끈다
    w.eval('openSpotModal(1,-1)');
    el('spotCat').value = 'stay'; el('spotCat').dispatchEvent(new w.Event('change'));
    assert.equal(el('spotStay').checked, true);
    assert.notEqual(el('spotStayRow').style.display, 'none');
    el('spotCat').value = 'food'; el('spotCat').dispatchEvent(new w.Event('change'));
    assert.equal(el('spotStay').checked, false);
    assert.equal(el('spotStayRow').style.display, 'none');

    // 예전에 담긴 '종류만 숙소'는 그대로 보여 준다 — 저장된 뜻을 몰래 바꾸지 않고, 끈 상태의 뜻을 말한다
    w.eval('openSpotModal(2,0)');
    assert.notEqual(el('spotStayRow').style.display, 'none');
    assert.equal(el('spotStay').checked, false);
    assert.match(el('nightsHint').textContent, /들르기만 하는 곳으로 계산해요/);
  } finally { w.close(); }
});

test('ux3 비용: 이 여행이 쓰는 외화로 새 비용 칸이 열리고, 저장된 원화는 그대로다(P2-26)', { skip: noJsdom }, () => {
  const w = boot();
  try {
    withTrip(w, JSON.stringify([{ spots: [
      { name: '루브르', city: '파리', lat: 48.8606, lng: 2.3376, cost: 22, cur: 'EUR' },
      { name: '옛 카페', city: '파리', lat: 48.861, lng: 2.331, cost: 6000 },
      { name: '아직 미정', city: '파리', lat: 48.862, lng: 2.332 }] }]));
    w.eval('render()');
    const cur = (si) => { w.eval(`openSpotModal(0,${si})`); w.document.getElementById('spotCostBtn').click(); const v = w.document.getElementById('costCurrency').value; w.document.getElementById('placeCostDialog').close(); return v; };
    assert.equal(cur(-1), 'EUR', "'60'이 ₩60이 되지 않게");
    assert.equal(cur(1), 'KRW', '금액이 있는데 통화가 없으면 원화다 — 바꾸지 않는다');
    assert.equal(cur(2), 'EUR', '금액이 없는 장소도 이 여행의 통화로');
    w.eval('openBookingModal()'); assert.equal(w.document.getElementById('bkCur').value, 'EUR', '예약 편집기도');
  } finally { w.close(); }
});

test('ux3 영업시간: 쉬는 날·아직 안 연 시각을 보이는 한 줄로 가르고, 쉬는 날은 옮기는 길을 둔다(P2-12)', { skip: noJsdom }, () => {
  const w = boot();
  try {
    const louvre = [1, 3, 4, 5, 6, 0].map((d) => ({ d, o: 540, c: 1080 }));   // 화요일 휴관
    withTrip(w, JSON.stringify([{ startAt: '08:00', spots: [{ name: '루브르', city: '파리', lat: 48.8606, lng: 2.3376, hours: louvre }] }]));
    w.eval("trip().start='2026-08-04'; render()");   // 화요일
    const warn = () => w.document.querySelector('.spot .spotWarn');
    assert.match(warn().textContent, /화요일 휴무예요/);
    assert.ok(!w.document.querySelector('.spotMeta .closed'), "'🚫 영업시간 확인' 한 칩으로 뭉치지 않는다");
    Array.from(warn().querySelectorAll('button')).find((b) => b.textContent === '다른 날로 옮기기').click();
    assert.ok(w.document.getElementById('spotModalBg').classList.contains('show'), '그 장소의 편집(일자 칸)으로');
    w.eval("document.getElementById('spotModalBg').classList.remove('show'); trip().start='2026-08-05'; render()");   // 수요일 08:00 도착
    assert.match(warn().textContent, /09:00에 열어요 — 60분 일찍 도착해요/);
  } finally { w.close(); }
});

test('ux3 장소 정보: 개발 용어·날 좌표·영어 분류 대신 사용자의 말로, 영업시간은 24시간 표기로(P2-24·P2-25·P2-12)', { skip: noJsdom }, async () => {
  const w = boot();
  try {
    withTrip(w, '[{spots:[]}]');
    w.eval("trip().start='2026-08-03'");   // 월요일
    const content = () => w.document.getElementById('placeDetailsContent');
    w.eval(`openPlaceDetails({name:'성산일출봉',kakaoId:'123',addr:'제주 서귀포시 성산읍',phone:'',category:'여행 > 관광,명소'})`);
    await tick(10);
    assert.doesNotMatch(content().textContent, /공개 API|원문 지도/);
    assert.match(content().textContent, /🏛 명소 · 관광,명소/, '분류 경로로 종류를 채운다');
    assert.equal(content().querySelector('a').textContent, '카카오맵에서 사진·리뷰 보기');

    w.eval(`engine='google'; window.google={maps:{importLibrary:async()=>({Place:class{ constructor({id}){this.id=id;}
      async fetchFields(){ Object.assign(this,{displayName:'오르세 미술관',formattedAddress:'Paris',primaryTypeDisplayName:'Art museum',
        primaryType:'art_gallery',types:['art_gallery','museum'],
        regularOpeningHours:{periods:[{open:{day:1,hour:9,minute:30},close:{day:2,hour:0,minute:0}}],weekdayDescriptions:['월요일: 오전 9:30 ~ 오전 12:00']}}); } }})}};
      openPlaceDetails({name:'오르세 미술관',placeId:'orsay',lat:48.86,lng:2.3266})`);
    await tick(10);
    const text = content().textContent;
    assert.doesNotMatch(text, /Art museum/, '영어 분류 대신 앱의 종류');
    assert.match(text, /🏛 명소/);
    assert.doesNotMatch(text, /오전 12:00/, '자정 마감을 정오처럼 쓰지 않는다');
    const mon = Array.from(content().querySelectorAll('li')).find((li) => /^월 /.test(li.textContent));
    assert.equal(mon.textContent, '월 09:30–24:00 · 가는 날');
    assert.ok(mon.classList.contains('visitDay'));
    assert.equal(Array.from(content().querySelectorAll('a')).find((a) => /지도/.test(a.textContent)).textContent, 'Google 지도에서 보기');

    w.eval(`openPlaceDetails({name:'광장'})`);
    await tick(10);
    assert.match(content().textContent, /연결된 장소 정보가 없어요/, "광장에 '매장'이라고 하지 않는다");
  } finally { w.close(); }
});

test('ux3 입력칸: 명소 예약 칸마다 보이는 이름이 있고, 명소가 아닌 종류에서는 접힌다(P2-27)', { skip: noJsdom }, () => {
  const w = boot();
  try {
    const label = (id) => w.document.querySelector(`label[for="${id}"]`);
    ['spotAdmReq', 'spotAdmUrl', 'spotAdmNote', 'spotAdmPeople', 'spotBookUrl'].forEach((id) => assert.ok(label(id) && label(id).textContent.trim(), `${id}에 보이는 이름`));
    assert.notEqual(label('spotBookUrl').textContent, label('spotAdmUrl').textContent, '두 링크 칸이 같은 말을 하지 않는다');
    withTrip(w, JSON.stringify([{ spots: [{ name: '인기 식당', city: '파리', lat: 48.86, lng: 2.33, cat: 'food',
      admission: { source: 'USER', requirement: 'REQUIRED' } }] }]));
    w.eval('render(); openSpotModal(0,-1)');
    const box = w.document.getElementById('spotAdmBox'), cat = w.document.getElementById('spotCat');
    cat.value = 'food'; cat.dispatchEvent(new w.Event('change'));
    assert.equal(box.open, false, '식당은 접는다');
    cat.value = 'sight'; cat.dispatchEvent(new w.Event('change'));
    assert.equal(box.open, true, '명소는 펼친다');
    w.eval('openSpotModal(0,0)');
    assert.equal(box.open, true, '이미 적어 둔 것이 있으면 식당이어도 펼친 채로');
  } finally { w.close(); }
});

test('ux3 검토: 비용 없는 장소는 이 여행의 통화로 열려도 저장할 때 통화가 새로 생기지 않는다(P2-26)', { skip: noJsdom }, () => {
  const w = boot();
  try {
    withTrip(w, JSON.stringify([{ spots: [
      { name: '루브르', city: '파리', lat: 48.8606, lng: 2.3376, cost: 22, cur: 'EUR' },
      { name: '산책', city: '파리', lat: 48.861, lng: 2.331 }] }]));
    w.eval('render(); openSpotModal(0,1)');
    w.document.getElementById('spotName').value = '센강 산책';
    w.document.getElementById('spotSave').onclick();
    const s = JSON.parse(w.eval('JSON.stringify(trip().days[0].spots[1])'));
    assert.equal(s.name, '센강 산책');
    assert.equal(s.cur, undefined, '이름만 고쳤는데 문서에 통화가 생기지 않는다');
    // 금액을 넣으면 그 칸의 통화가 저장된다
    w.eval('openSpotModal(0,1)');
    w.document.getElementById('spotCostBtn').click();
    assert.equal(w.document.getElementById('costCurrency').value, 'EUR', '칸은 이 여행의 통화로 열린다');
    w.document.getElementById('costAmount').value = '12';
    w.document.getElementById('costPlaceSave').click();
    w.document.getElementById('spotSave').onclick();
    assert.equal(w.eval('trip().days[0].spots[1].cur'), 'EUR');
    assert.equal(w.eval('trip().days[0].spots[1].cost'), 12);
  } finally { w.close(); }
});

test('ux3 검토: 기차로 도시를 건너는 날은 먼 결과를 경고하지도, 저장 전에 묻지도 않는다(P0-1)', { skip: noJsdom }, async () => {
  const w = boot();
  try {
    withTrip(w, JSON.stringify([{ spots: [{ name: '프라도 미술관', city: '마드리드', lat: 40.4138, lng: -3.6921 }] },
      { mode: 'train', spots: [{ name: '솔 광장', city: '마드리드', lat: 40.4169, lng: -3.7035 }] }]));
    w.eval(`window.__asked=0; confirm=()=>{ window.__asked++; return false; };
      routedSearch=async()=>[{name:'세비야 대성당',city:'세비야',lat:37.3858,lng:-5.9931,placeId:'sev'}];`);
    w.eval('render(); openSpotModal(1,-1)');
    w.document.getElementById('spotSearch').value = '세비야 대성당';
    await w.eval('doSearch()');
    assert.ok(w.document.querySelector('.placeSearchResult'), '결과가 보인다');
    assert.equal(w.document.querySelector('.placeSearchResult .psrFar'), null, '기차로 가는 날의 390km는 정상이다');
    const el = (id) => w.document.getElementById(id);
    el('spotName').value = '세비야 대성당'; el('spotLat').value = '37.3858'; el('spotLng').value = '-5.9931';
    el('spotSave').onclick();
    assert.equal(w.eval('window.__asked'), 0);
    assert.equal(w.eval('trip().days[1].spots.length'), 2);
    // 같은 거리라도 자차로 가는 날이면 묻는다
    w.eval("trip().days[1].spots.pop(); trip().days[1].mode='car'; openSpotModal(1,-1)");
    el('spotName').value = '알카사르'; el('spotLat').value = '37.3831'; el('spotLng').value = '-5.9902';
    el('spotSave').onclick();
    assert.equal(w.eval('window.__asked'), 1);
    assert.equal(w.eval('trip().days[1].spots.length'), 1, '아니라고 하면 담지 않는다');
    await tick(30);   // 저장 뒤 render가 띄운 경로 조회가 창을 닫기 전에 끝나게
  } finally { w.close(); }
});

// ── ux3:travelui ──
// 3차 UX 검토(2026-10-03)의 '여행 중 안내' 묶음 — 맨 위 '지금' 카드 · 제안 저장소의 초기화 순서 · 다른 날/여행 밖의 말과 버튼 ·
// 쉬기·식사 수락의 흐름 · 길찾기 링크 · 부정 문장의 되짚기. 판단(엔진)은 그대로이고, 화면이 그 판단을 어떻게 말하는지를 본다.
const travelText = (w, id) => w.document.getElementById(id).textContent;
const energyBtn = (w, label) => [...w.document.querySelectorAll('#travelEnergy button')].find((b) => b.textContent === label);

test('통합: 거절한 제안과 고른 컨디션은 다시 열어도 남고, 새 거절이 앞의 거절을 지우지 않는다(P1-6)', { skip: noJsdom }, () => {
  // 2026-10-03 UX 검토: 제안 저장소를 선언보다 먼저 불러 TDZ 오류가 조용히 삼켜졌다 — 다시 열면 같은 3장, 컨디션은 '보통'이었고
  // 그 상태에서 하나를 건너뛰면 저장소의 이전 거절이 통째로 덮였다.
  const days = [
    { startAt: '09:00', mode: 'car', spots: [S('프라도', 40.41, { stayMin: 120 }), S('저녁 예약', 40.42, { bookAt: '19:30', stayMin: 90 })] },
    { spots: [S('레티로 공원', 40.415, { stayMin: 90 }), S('왕궁', 40.418, { stayMin: 60 }), S('솔 광장', 40.4168, { stayMin: 30 })] }
  ];
  const w1 = boot();
  withAdaptTrip(w1, days, { now: 11 * 60 + 30 });
  w1.eval('renderTravel(0)');
  buttonIn(cardsIn(w1).find((c) => /레티로 공원/.test(c.textContent)), '이번엔 건너뛰기').click();
  energyBtn(w1, '좀 지쳤어요').click();
  const saved = w1.localStorage.getItem('tripcanvas_suggest_v1');
  w1.close();

  // 같은 기기에서 같은 날 다시 연다
  const w2 = boot('http://localhost/', { tripcanvas_suggest_v1: saved });
  withAdaptTrip(w2, days, { now: 11 * 60 + 30 });
  w2.eval('renderTravel(0)');
  assert.equal(w2.eval('adaptEnergy'), 'LOW', '고른 컨디션이 남는다');
  assert.equal(energyBtn(w2, '좀 지쳤어요').getAttribute('aria-pressed'), 'true');
  assert.ok(!/레티로 공원/.test(travelText(w2, 'travelSuggest')), '거절한 제안이 다시 올라오지 않는다');
  const other = cardsIn(w2).find((c) => c.dataset.type === 'MOVE_FROM_OTHER_DAY');
  assert.ok(other, '다른 날에서 옮겨올 제안이 남아 있다');
  buttonIn(other, '이번엔 건너뛰기').click();
  const dismissed = Object.keys(JSON.parse(w2.localStorage.getItem('tripcanvas_suggest_v1')).trips.__ad__.dismissed);
  assert.ok(dismissed.some((k) => /레티로 공원/.test(k)), '앞의 거절이 지워지지 않는다');
  assert.ok(dismissed.length >= 2);
  w2.close();

  // 다음 날 열면 '오늘 컨디션'은 보통이다 — 어제 고른 '좀 지쳤어요'가 오늘 추천을 움직이지 않는다
  const w3 = boot('http://localhost/', { tripcanvas_suggest_v1: saved });
  withAdaptTrip(w3, days, { today: '2026-09-02', now: 11 * 60 });
  w3.eval('renderTravel(1)');
  assert.equal(w3.eval('adaptEnergy'), 'NORMAL');
  w3.close();
});

test('통합: "다른 제안 보기"는 물린 제안 대신 다음 후보를 보여 준다 — 빈 목록으로 떨어지지 않는다(P1-6)', { skip: noJsdom }, () => {
  const w = boot();
  withAdaptTrip(w, [
    { startAt: '09:00', mode: 'car', spots: [S('프라도', 40.41, { stayMin: 120 }), S('저녁 예약', 40.42, { bookAt: '19:30', stayMin: 90 })] },
    { spots: ['가', '나', '다', '라', '마', '바'].map((n, i) => S('후보 ' + n, 40.412 + i * 0.001, { stayMin: 30 })) }
  ], { now: 11 * 60 + 30 });
  w.eval('renderTravel(0)');
  const titles = () => cardsIn(w).filter((c) => c.dataset.type === 'MOVE_FROM_OTHER_DAY').map((c) => c.querySelector('.sgTitle').textContent);
  const first = titles();
  assert.equal(first.length, 3);
  [...w.document.querySelectorAll('#travelSuggest button')].find((b) => b.textContent === '다른 제안 보기').click();
  const second = titles();
  assert.ok(second.length >= 1, `물린 만큼 다음 후보가 올라온다: ${second}`);
  assert.ok(second.every((t) => !first.includes(t)), '방금 물린 제안은 다시 나오지 않는다');
  assert.ok(cardsIn(w).length <= 4, '한 번에 보여 주는 수는 그대로다');
  w.close();
});

test('통합: 여행 중 다른 날을 보면 "오늘"이라 하지 않고, 오늘 남은 장소를 그 날로 빼 가지 않는다(P1-8)', { skip: noJsdom }, () => {
  const w = boot();
  withAdaptTrip(w, [
    { startAt: '09:00', mode: 'car', spots: [S('경복궁', 40.41, { stayMin: 60 }), S('북촌', 40.412, { stayMin: 60 })] },
    { startAt: '09:00', mode: 'car', spots: [S('인사동', 40.414, { stayMin: 60 })] },
    { startAt: '09:00', mode: 'car', spots: [] }
  ], { today: '2026-09-01', now: 9 * 60 + 30 });
  w.document.getElementById('travelBtn').click();
  const opts = [...w.document.querySelectorAll('#travelDay option')].map((o) => o.textContent);
  assert.match(opts[0], /\(오늘\)/, '어느 날이 오늘인지 고르는 칸이 말한다');
  assert.ok(opts.slice(1).every((o) => !/오늘/.test(o)));

  const sel = w.document.getElementById('travelDay');
  sel.value = '2'; sel.dispatchEvent(new w.Event('change'));
  assert.equal(travelText(w, 'travelListTitle'), '이 날 일정');
  assert.match(travelText(w, 'travelEnergy'), /이 날 컨디션/);
  assert.ok(!/오늘/.test(travelText(w, 'travelEnergy')), '컨디션·하루 추천 버튼도 "오늘"이라고 하지 않는다');
  const sugText = travelText(w, 'travelSuggest');
  assert.ok(!/경복궁|북촌/.test(sugText), `오늘 남은 장소를 다른 날로 옮기자고 하지 않는다: ${sugText}`);
  const move = cardsIn(w).find((c) => /인사동/.test(c.textContent));
  assert.ok(move, '다른 날의 장소는 옮겨올 수 있다');
  assert.equal(move.querySelector('[data-action="ACCEPT"]').textContent, 'Day 2 → Day 3으로 옮기기', '바뀌는 두 날을 함께 말한다 · Day 3은 받침이 있어 "으로"(AC-17)');
  w.eval('buildDayFlow(2)');
  assert.ok(w.eval(`_dayFlow.picks.every(p=>p.fromDay!==0)`), '하루 채우기도 오늘의 장소를 가져오지 않는다');
  move.querySelector('[data-action="ACCEPT"]').click();
  assert.match(travelText(w, 'toast'), /Day 3/);
  assert.deepEqual(w.eval('trip().days[2].spots.map(s=>s.name)'), ['인사동']);
  assert.deepEqual(w.eval('trip().days[0].spots.map(s=>s.name)'), ['경복궁', '북촌'], '오늘 일정은 그대로다');

  // 내일 장소에는 '다녀왔어요'가 없다 — 아직 오지 않은 날이다
  sel.value = '1'; sel.dispatchEvent(new w.Event('change'));
  assert.ok(!buttonIn(w.document.getElementById('travelList'), '다녀왔어요'));
  w.close();
});

test('통합: 여행 중 맨 위는 "지금" 카드 하나다 — 머무는 곳·언제까지·다음과 다녀왔어요가 함께 있다(P1-2)', { skip: noJsdom }, () => {
  const w = boot();
  withAdaptTrip(w, [{ startAt: '09:00', mode: 'car', spots: [
    S('경복궁', 40.41, { stayMin: 120 }), S('북촌', 40.42, { stayMin: 60 }), S('광장시장', 40.43, { bookAt: '15:30', stayMin: 60 })] }],
  { now: 10 * 60 + 56 });
  w.eval('renderTravel(0)');
  const card = w.document.querySelector('.travelNow');
  assert.ok(card && card.contains(w.document.getElementById('travelCurrent')) && card.contains(w.document.getElementById('travelNext')),
    '위·아래 두 칸이 아니라 한 카드다');
  const now = travelText(w, 'travelNext');
  assert.match(now, /지금 일정.*경복궁/);
  assert.match(now, /11:00까지/, '언제까지 머무는지 말한다');
  assert.match(now, /다음 북촌/, '그다음을 같은 카드에서 말한다');
  assert.ok(!/출발점\(숙소\)을 정하면/.test(card.textContent), '이미 와 있는 곳에 이동 계산 안내를 붙이지 않는다');
  assert.ok(!/출발점을 정하지 않았어요/.test(card.textContent), '쓸 정보가 없는 칸을 두지 않는다');
  const done = buttonIn(w.document.getElementById('travelNext'), '다녀왔어요');
  assert.ok(done, '다녀왔어요가 지금 카드에 있다');
  assert.ok(done.classList.contains('primary'), '머무는 곳의 다녀왔어요가 이 화면의 주 버튼이다');
  assert.ok(card.compareDocumentPosition(w.document.getElementById('travelSuggest')) & w.Node.DOCUMENT_POSITION_FOLLOWING, 'J의 제안보다 위에 있다');
  done.click();
  assert.equal(w.eval('trip().days[0].spots[0].status'), 'COMPLETED');
  assert.match(travelText(w, 'travelCurrent'), /마지막으로 들른 곳.*경복궁/);
  assert.match(travelText(w, 'travelNext'), /북촌/);
  w.close();
});

test('통합: 시각이 지났는데 다녀온 표시가 없으면 다음을 말하기 전에 먼저 묻는다(P1-2)', { skip: noJsdom }, () => {
  // 2026-10-03 UX 검토: 체류 시간을 넣지 않은 날 10:53에 위 칸은 하루의 마지막 장소(숙소)를 '지금쯤 지나왔어요'라 했고
  // 아래 칸은 첫 장소를 '다음'이라 했다 — 서로 다른 가정이다.
  const w = boot();
  withAdaptTrip(w, [
    { startAt: '09:00', mode: 'car', spots: [S('경복궁', 40.41, { stayMin: undefined }), S('북촌', 40.412, { stayMin: undefined }), S('롯데호텔', 40.414, { stay: true, stayMin: undefined })] },
    { spots: [] }
  ], { now: 10 * 60 + 53 });
  w.eval('renderTravel(0)');
  const top = () => travelText(w, 'travelCurrent');
  assert.match(top(), /다녀온 곳을 표시해 주세요/);
  assert.match(top(), /경복궁/, '가장 이른 곳부터 묻는다');
  assert.match(top(), /1곳 더/, '숙소는 다녀온 곳으로 묻지 않는다(2026-10-03) — 남은 것은 북촌 하나');
  assert.ok(!/롯데호텔/.test(top()), '하루의 마지막 장소를 지나온 곳이라 하지 않는다');
  assert.ok(!/오늘 일정 완료/.test(travelText(w, 'travelNext')), '표시하지 않은 곳이 남았는데 완료라고 하지 않는다');
  buttonIn(w.document.getElementById('travelCurrent'), '다녀왔어요').click();
  assert.equal(w.eval('trip().days[0].spots[0].status'), 'COMPLETED');
  assert.match(top(), /북촌/, '다음으로 표시하지 않은 곳을 묻는다');
  buttonIn(w.document.getElementById('travelCurrent'), '건너뛰기').click();
  assert.equal(w.eval('trip().days[0].spots[1].status'), 'SKIPPED');
  w.close();
});

test('통합: 여행 중 길찾기는 이름 검색이 아니라 좌표로 열고, 목록에서는 다녀왔어요가 지도 링크보다 먼저다(P2-49)', { skip: noJsdom }, () => {
  const w = boot();
  withAdaptTrip(w, [{ startAt: '09:00', mode: 'car', spots: [
    Object.assign(S('경복궁', 37.5796, { stayMin: 60 }), { lng: 126.977, city: '서울' }),
    Object.assign(S('북촌', 37.5826, { stayMin: 60 }), { lng: 126.983, city: '서울' })] }], { now: 8 * 60 + 30 });
  w.eval('renderTravel(0)');
  const go = w.document.querySelector('#travelNext a.travelGo');
  assert.ok(go, '다음 장소로 가는 길찾기');
  assert.match(go.getAttribute('href'), /^https:\/\/map\.kakao\.com\/link\/to\/[^/]*,37\.5796,126\.977$/, '이름이 같은 다른 곳이 섞이지 않게 좌표로 간다');
  const spot = w.document.querySelector('#travelList .tSpot');
  const status = spot.querySelector('.tStatus'), map = [...spot.querySelectorAll('a')].find((a) => /카카오맵/.test(a.textContent));
  assert.ok(status && map);
  assert.ok(status.compareDocumentPosition(map) & w.Node.DOCUMENT_POSITION_FOLLOWING, '다녀왔어요가 지도 링크보다 위다');

  const w2 = boot();
  withAdaptTrip(w2, [{ startAt: '09:00', mode: 'car', spots: [S('프라도', 40.41, { stayMin: 60, placeId: 'ChIJabcdef123' })] }], { now: 8 * 60 + 30 });
  w2.eval('renderTravel(0)');
  const go2 = w2.document.querySelector('#travelNext a.travelGo').getAttribute('href');
  assert.match(go2, /^https:\/\/www\.google\.com\/maps\/dir\/\?api=1&destination=40\.41,-3\.7/);
  assert.match(go2, /destination_place_id=ChIJabcdef123/);
  w.close(); w2.close();
});

test('통합: 쉬겠다고 하면 그 카드는 접히고, 식사 추가는 식당 검색으로 열려 취소하면 안내로 돌아온다(P2-48)', { skip: noJsdom }, () => {
  const w = boot();
  withAdaptTrip(w, [
    { startAt: '09:00', mode: 'car', spots: [S('호텔', 40.40, { stay: true, stayMin: 0 }), S('저녁 예약', 40.41, { bookAt: '19:00', stayMin: 90 })] },
    { spots: [] }
  ], { now: 11 * 60 });
  w.document.getElementById('travelBtn').click();
  energyBtn(w, '좀 지쳤어요').click();
  const rest = cardsIn(w).find((c) => buttonIn(c, '그렇게 할게요'));
  assert.ok(rest, '쉬자는 제안이 있다');
  buttonIn(rest, '그렇게 할게요').click();
  assert.ok(!cardsIn(w).some((c) => buttonIn(c, '그렇게 할게요')), '수락한 카드가 그대로 남지 않는다');
  assert.match(travelText(w, 'travelSuggest'), /쉬는 중/);
  w.eval('renderTravel(0)');
  assert.ok(!cardsIn(w).some((c) => buttonIn(c, '그렇게 할게요')), '다시 그려도 같은 날 다시 권하지 않는다');

  energyBtn(w, '보통').click();
  w.eval('window.__searched=0; doSearch=()=>{ window.__searched++; }');
  const eat = cardsIn(w).find((c) => buttonIn(c, '식사 장소 추가'));
  assert.ok(eat, '점심 시간이 빈 날이라 식사 제안이 있다');
  buttonIn(eat, '식사 장소 추가').click();
  const el = (id) => w.document.getElementById(id);
  assert.ok(el('spotModalBg').classList.contains('show'));
  assert.equal(el('spotCat').value, 'food', '종류가 식당으로 정해져 있다');
  assert.equal(el('spotSearch').value, '맛집');
  assert.equal(w.__searched, 1, '식당 검색을 바로 연다');
  assert.equal(el('spotAt').value, '11:30', '식사 시간대의 시작');
  el('spotCancel').click();
  assert.ok(!el('spotModalBg').classList.contains('show'));
  assert.ok(el('travel').classList.contains('show'), '취소하면 여행 중 안내로 돌아온다');
  w.close();
});

test('통합: 여행 전·지난 여행에서는 "지금"이라 하지 않고, 나중의 빈 시간은 그 시각으로 말한다(P2-4)', { skip: noJsdom }, () => {
  const days = [
    { startAt: '09:00', mode: 'car', spots: [S('호텔', 40.40, { stay: true, stayMin: 0 }), S('저녁 예약', 40.41, { bookAt: '19:00', stayMin: 90 })] },
    { spots: [S('레티로 공원', 40.415, { stayMin: 90 })] }
  ];
  // 여행 전 — 지쳤다고 해도 '지금 쉬어도'·'숙소로 가기'가 없다
  const w = boot();
  withAdaptTrip(w, days, { today: '2026-08-20' });
  w.document.getElementById('travelBtn').click();
  energyBtn(w, '좀 지쳤어요').click();
  const before = travelText(w, 'travelSuggest');
  assert.ok(!/지금/.test(before), `여행 전 제안이 '지금'을 말하지 않는다: ${before}`);
  assert.ok(!cardsIn(w).some((c) => buttonIn(c, '숙소로 가기') || buttonIn(c, '그렇게 할게요')));
  w.close();

  // 지난 여행 — 돌아보기용이다. 일정을 바꾸자는 버튼이 없다
  const w2 = boot();
  withAdaptTrip(w2, days, { today: '2026-09-20' });
  w2.document.getElementById('travelBtn').click();
  w2.eval('renderTravel(0)');
  const btns = [...w2.document.querySelectorAll('#travelSuggest button,#travelPlan button,#travelEnergy button')].filter((b) => !b.closest('[hidden]'));
  assert.ok(!btns.some((b) => /넣기|추가|시작|가기|할게요/.test(b.textContent)), `지난 여행에 실행 버튼이 없다: ${btns.map((b) => b.textContent)}`);
  assert.match(travelText(w2, 'travelSuggest'), /지난/);
  w2.close();

  // 여행 중 — 빈 시간이 나중에 시작하면 '지금 한 곳 더'가 아니라 그 시각을 말한다
  const w3 = boot();
  withAdaptTrip(w3, [
    { startAt: '09:00', mode: 'car', spots: [S('경복궁', 40.41, { stayMin: 180 }), S('저녁 예약', 40.42, { bookAt: '19:30', stayMin: 90 })] },
    { spots: [S('창덕궁', 40.415, { stayMin: 90 })] }
  ], { now: 10 * 60 });
  w3.eval('renderTravel(0)');
  const kick = cardsIn(w3).find((c) => /창덕궁/.test(c.textContent)).querySelector('.sgKicker').textContent;
  assert.ok(!/지금 한 곳 더/.test(kick), kick);
  assert.match(kick, /12:00부터 비는 시간/);
  assert.match(kick, /경복궁 다음/);
  w3.close();
});

test('통합: 여행 전 미리보기의 From J 제안도 그 날에 넣을 수 있다(P2-3)', { skip: noJsdom }, () => {
  const w = boot();
  withAdaptTrip(w, [
    { startAt: '09:00', mode: 'car', spots: [S('프라도', 40.41, { stayMin: 120 }), S('저녁 예약', 40.42, { bookAt: '19:30', stayMin: 90 })] },
    { spots: [S('레티로 공원', 40.415, { stayMin: 90 })] }
  ], { today: '2026-08-27' });
  w.document.getElementById('travelBtn').click();
  const move = cardsIn(w).find((c) => /레티로 공원/.test(c.textContent));
  const accept = move && move.querySelector('[data-action="ACCEPT"]');
  assert.ok(accept, '권하는 곳을 담을 길이 있다');
  assert.equal(accept.textContent, 'Day 2 → Day 1로 옮기기');
  w.eval('buildDayFlow(0)');
  assert.ok(buttonIn(w.document.querySelector('#travelPlan .sgCard'), 'Day 1에 넣기'), '하루 채우기도 그 날에 넣을 수 있다');
  accept.click();
  assert.ok(w.eval('trip().days[0].spots.map(s=>s.name)').includes('레티로 공원'));
  assert.match(travelText(w, 'toast'), /Day 1/);
  w.close();
});

test('통합: "하나도 안 피곤해"에는 못 알아들었다고 하지 않고, 남아 있는 컨디션과 바꿀 길을 말한다(BD-1)', { skip: noJsdom }, () => {
  const w = boot();
  withAdaptTrip(w, [{ startAt: '09:00', mode: 'car', spots: [S('A', 40.41)] }], { now: 10 * 60 });
  w.eval('renderTravel(0)');
  energyBtn(w, '좀 지쳤어요').click();
  w.document.getElementById('travelIntent').value = '하나도 안 피곤해';
  w.document.getElementById('travelIntentApply').click();
  const echo = w.document.getElementById('travelIntentEcho');
  assert.ok(!/못 알아들었어요/.test(echo.textContent), echo.textContent);
  assert.match(echo.textContent, /좀 지쳤어요/, '지금 어떤 컨디션으로 보고 있는지 말한다');
  assert.equal(w.eval('adaptEnergy'), 'LOW', '부정은 뒤집지 않는다 — 규칙은 그대로다');
  buttonIn(echo, '보통으로 바꾸기').click();
  assert.equal(w.eval('adaptEnergy'), 'NORMAL');
  assert.equal(energyBtn(w, '보통').getAttribute('aria-pressed'), 'true');
  w.close();
});

// ── ux3:travelui 검토 ──
// 실제 style.css를 jsdom에 얹는다 — hidden 속성이 클래스의 display를 이기는지는 스타일시트가 있어야 드러난다
function withCss(w) {
  const st = w.document.createElement('style');
  st.textContent = fs.readFileSync(path.join(root, 'style.css'), 'utf8');
  w.document.head.appendChild(st);
  return (id) => w.getComputedStyle(w.document.getElementById(id)).display;
}

test('통합: 지난 날·지난 여행에서는 문장 입력과 컨디션 칸이 실제로 사라진다 — hidden이 display:flex에 지지 않는다(P2-4 검토)', { skip: noJsdom }, () => {
  // 검토(2026-10-03): renderEnergy가 hidden을 켰지만 .travelTune·.travelEnergy가 display:flex라 브라우저에서는 그대로 보였다 —
  // 지난 여행에 입력칸과 '반영'이 남아 눌렸다. 앞의 테스트는 [hidden] 조상을 걸러 봐서 이걸 놓쳤다.
  const days = [
    { startAt: '09:00', mode: 'car', spots: [S('경복궁', 40.41, { stayMin: 60 })] },
    { startAt: '09:00', mode: 'car', spots: [S('북촌', 40.412, { stayMin: 60 })] }
  ];
  const w = boot();
  const display = withCss(w);
  withAdaptTrip(w, days, { today: '2026-09-20' });
  w.document.getElementById('travelBtn').click();
  assert.equal(display('travelTune'), 'none', '지난 여행에는 문장 입력이 없다');
  assert.equal(display('travelEnergy'), 'none');
  w.close();

  // 여행 중 — 지나온 날은 숨기고, 오늘로 돌아오면 다시 보인다
  const w2 = boot();
  const display2 = withCss(w2);
  withAdaptTrip(w2, days, { today: '2026-09-02', now: 8 * 60 });
  w2.document.getElementById('travelBtn').click();
  const sel = w2.document.getElementById('travelDay');
  sel.value = '0'; sel.dispatchEvent(new w2.Event('change'));
  assert.equal(display2('travelTune'), 'none', '지나온 날');
  sel.value = '1'; sel.dispatchEvent(new w2.Event('change'));
  assert.notEqual(display2('travelTune'), 'none', '오늘');
  assert.notEqual(display2('travelEnergy'), 'none');
  w2.close();
});

test('통합: 다시 연 여행 중 안내는 되살린 문장을 입력칸에도 보여 주고, 다음 날에는 비운다(P1-6 검토)', { skip: noJsdom }, () => {
  // 초기화 순서를 고치자 문장이 되살아났는데 입력칸은 비어 있어 '이렇게 이해했어요'가 무엇을 두고 하는 말인지 몰랐다
  const days = [{ startAt: '09:00', mode: 'car', spots: [S('A', 40.41)] }, { spots: [S('B', 40.42)] }];
  const saved = JSON.stringify({ v: 1, day: '2026-09-01', energy: 'NORMAL', prefs: { maxTravelMin: 15 }, intent: '가까운 데만', trips: {} });
  const w = boot('http://localhost/', { tripcanvas_suggest_v1: saved });
  withAdaptTrip(w, days, { now: 10 * 60 });
  w.document.getElementById('travelBtn').click();
  assert.equal(w.document.getElementById('travelIntent').value, '가까운 데만');
  assert.match(travelText(w, 'travelIntentEcho'), /가까운 곳만/);
  w.close();

  const w2 = boot('http://localhost/', { tripcanvas_suggest_v1: saved });
  withAdaptTrip(w2, days, { today: '2026-09-02', now: 10 * 60 });
  w2.document.getElementById('travelBtn').click();
  assert.equal(w2.document.getElementById('travelIntent').value, '', '어제 문장은 오늘 입력칸에 남지 않는다');
  assert.equal(travelText(w2, 'travelIntentEcho'), '');
  w2.close();
});

test('통합: 다음이 예약한 곳이면 지금 카드가 도착 예상과 함께 예약 시각을 말한다(P1-2 검토)', { skip: noJsdom }, () => {
  // '12:03 도착 예상' 바로 아래 '18:58쯤 출발하면'만 있으면 두 시각이 서로 다른 말을 한다
  const w = boot();
  withAdaptTrip(w, [{ startAt: '09:00', mode: 'car', spots: [S('경복궁', 40.41, { stayMin: 60 }), S('저녁 예약', 40.42, { bookAt: '19:00', stayMin: 90 })] }],
    { now: 14 * 60 });
  w.eval('renderTravel(0)');
  assert.match(travelText(w, 'travelNext'), /저녁 예약.*예약 19:00/);
  // 여행 중에는 출발 안내가 실제 도착을 말하므로 계획의 '도착 예상'을 나란히 두지 않는다(2026-10-03 — 두 시각이 서로 다른 말을 했다)
  assert.doesNotMatch(travelText(w, 'travelNext'), /도착 예상/);
  w.close();
});

// ── ux3:undo ──
// 2026-10-03 UX 검토 3차 — 실행취소·편집 피드백·포커스 묶음(P1-7 · P1-27 · P2-13 · P2-17 · P2-18 · P2-19 · P2-65).
const UX3_DAY = (title, spots) => ({ title, drive: '', note: '', mode: 'car', spots });
const UX3_SPOT = (name, lat) => ({ name, city: 'S', desc: '', lat, lng: 127 });
function ux3Trip(w, days, activeDay = 0) {
  withTrip(w, JSON.stringify(days), activeDay);
  w.eval('render(); histStack.length=0; redoStack.length=0; histLast=JSON.stringify(store); updateUndoBtn();');
}
const ux3Names = (w, di) => JSON.parse(w.eval(`JSON.stringify(trip().days[${di}].spots.map(s=>s.name))`));
const ux3Row = (w, di, si) => w.document.querySelector(`#sidebar .spot[data-di="${di}"][data-si="${si}"]`);
const ux3Key = (w, key, mods = {}) => (w.document.activeElement || w.document.body)
  .dispatchEvent(new w.KeyboardEvent('keydown', Object.assign({ key, bubbles: true, cancelable: true }, mods)));

test('통합: 앱을 다시 연 뒤 첫 변경도 실행취소할 수 있다', { skip: noJsdom }, () => {
  const w0 = boot();
  withTrip(w0, JSON.stringify([UX3_DAY('D1', [UX3_SPOT('A', 37.5)])]));
  w0.eval('save()');
  const storage = { tripcanvas_v1: w0.localStorage.getItem('tripcanvas_v1'), tripcanvas_onboarded_v1: '1' };
  w0.close();
  const w = boot('http://localhost/', storage);
  try {
    const q = w.document.getElementById('undoQuick');
    assert.equal(q.hidden, true, '열자마자는 되돌릴 것이 없다');
    w.eval("setDayMode(0,'walk')");
    assert.equal(q.hidden, false, '연 뒤 첫 변경부터 헤더에 실행취소가 보인다');
    assert.equal(w.document.getElementById('undoBtn').disabled, false, '☰ 실행취소도 켜진다');
    q.click();
    assert.equal(w.eval('trip().days[0].mode'), 'car', '첫 변경이 되돌아간다');
  } finally { w.close(); }
});

test('통합: 조회 결과를 문서에 캐시해 두는 저장은 실행취소 거리가 아니다', { skip: noJsdom }, () => {
  const w = boot();
  try {
    ux3Trip(w, [UX3_DAY('D1', [UX3_SPOT('A', 37.5)])]);
    w.eval(`trip().bookings=[{id:'h1',type:'hotel',title:'호텔',start:'2026-08-01',end:'2026-08-02'}]; saveQuietly();`);
    assert.equal(w.eval('histStack.length'), 0);
    assert.equal(w.document.getElementById('undoQuick').hidden, true);
    assert.match(w.localStorage.getItem('tripcanvas_v1'), /호텔/, '저장은 된다');
  } finally { w.close(); }
});

test('통합: J가 일정을 바꾼 토스트에는 되돌리기가 붙는다', { skip: noJsdom }, () => {
  const w = boot();
  try {
    withAdaptTrip(w, [{ startAt: '09:00', mode: 'walk', spots: [S('A', 40.40), S('B', 40.41), S('C', 40.42)] }, { spots: [S('D', 40.43)] }]);
    w.eval('render()');
    const all = () => [ux3Names(w, 0), ux3Names(w, 1)];
    const before = all();
    w.eval(`applyReplan({type:'REPLAN',key:'r1',action:{drop:['d0s2']}},0)`);
    assert.deepEqual(all(), [['A', 'B'], ['C', 'D']], '일정 조정이 C를 다음 날로 옮겼다');
    let act = w.document.querySelector('#toast .toastAct');
    assert.equal(act && act.textContent, '되돌리기', '"N곳을 옮겼어요"에 되돌리기가 있다');
    act.click();
    assert.deepEqual(all(), before, '되돌리면 J가 옮기기 전으로');

    w.eval(`acceptMove({type:'NEXT_ACTIVITY',key:'m1',title:'D'},0,{fromDay:1,si:0})`);
    assert.deepEqual(all(), [['A', 'B', 'C', 'D'], []]);
    act = w.document.querySelector('#toast .toastAct');
    assert.equal(act && act.textContent, '되돌리기', '다른 날 장소를 오늘에 넣은 것도 되돌릴 수 있다');
    act.click();
    assert.deepEqual(all(), before);
  } finally { w.close(); }
});

test('통합: 실행취소는 보던 범위를 지키고, 무엇을 되돌렸는지 말하고, 다시 할 수 있다', { skip: noJsdom }, () => {
  const w = boot();
  try {
    ux3Trip(w, [UX3_DAY('D1', [UX3_SPOT('경복궁', 37.5), UX3_SPOT('창덕궁', 37.6)]), UX3_DAY('D2', []),
      UX3_DAY('D3', [UX3_SPOT('X', 37.7), UX3_SPOT('Y', 37.8)])], 3);
    const toastText = () => w.document.getElementById('toast').textContent;
    w.eval('moveSpot(2,1,-1)');
    assert.deepEqual(ux3Names(w, 2), ['Y', 'X']);
    w.eval('undo()');
    assert.deepEqual(ux3Names(w, 2), ['X', 'Y']);
    assert.equal(w.eval('activeDay'), 3, 'Day 3을 보던 채로 되돌린다 — 전체로 튀지 않는다');
    assert.match(toastText(), /장소 순서 바꾸기를 되돌렸어요/, '무엇을 되돌렸는지 말한다');
    const again = w.document.querySelector('#toast .toastAct');
    assert.equal(again && again.textContent, '다시 하기');
    assert.equal(w.document.getElementById('redoBtn').disabled, false, '☰에도 다시 하기가 켜진다');
    again.click();
    assert.deepEqual(ux3Names(w, 2), ['Y', 'X'], '다시 하기로 되돌린 것을 되살린다');
    assert.match(toastText(), /장소 순서 바꾸기를 다시 했어요/);

    // 키보드: ⌘Z / ⇧⌘Z · Ctrl+Y
    ux3Key(w, 'z', { ctrlKey: true });
    assert.deepEqual(ux3Names(w, 2), ['X', 'Y']);
    ux3Key(w, 'z', { ctrlKey: true, shiftKey: true });
    assert.deepEqual(ux3Names(w, 2), ['Y', 'X']);
    ux3Key(w, 'z', { metaKey: true }); ux3Key(w, 'y', { ctrlKey: true });
    assert.deepEqual(ux3Names(w, 2), ['Y', 'X'], 'Ctrl+Y도 다시 하기');

    // 이름은 변경을 비교해서 붙인다 — 편집 진입점마다 달지 않는다
    const label = (code) => { w.eval(code); w.eval('undo()'); return toastText(); };
    assert.match(label('deleteSpot(0,0)'), /장소 삭제를 되돌렸어요/);
    assert.match(label("setDayMode(0,'walk')"), /이동수단 바꾸기를 되돌렸어요/);
    assert.match(label("setLegMode(0,1,'taxi')"), /이동수단 바꾸기를 되돌렸어요/);
    assert.match(label("commit(()=>{ trip().days[0].spots[0].desc='메모'; })"), /장소 수정을 되돌렸어요/);
    assert.match(label("commit(()=>{ trip().days.push({title:'',drive:'',note:'',spots:[]}); })"), /일자 추가를 되돌렸어요/);
    assert.match(label("commit(()=>{ trip().days[1].spots.push(trip().days[0].spots.pop()); })"), /장소 옮기기를 되돌렸어요/);
    assert.match(label("commit(()=>{ trip().name='새 이름'; })"), /여행 설정 수정을 되돌렸어요/);

    // 새 편집이 갈라져 나오면 다시 하기는 사라진다
    w.eval("setDayMode(0,'walk'); undo(); setDayMode(0,'taxi');");
    assert.equal(w.eval('redoStack.length'), 0);
    assert.equal(w.document.getElementById('redoBtn').disabled, true);

    // 여행을 만든 직후 되돌리면 여행이 사라진다 — 그 사실을 말하고, 다시 하기로 되살린다
    w.eval(`commit(()=>{ store.trips.push({id:'n1',name:'새 여행',start:'',days:[{title:'',drive:'',note:'',spots:[]}]}); store.activeId='n1'; activeDay=0; })`);
    w.eval('undo()');
    assert.equal(w.eval("store.trips.some(t=>t.id==='n1')"), false);
    assert.match(toastText(), /여행 추가를 되돌렸어요/);
    w.document.querySelector('#toast .toastAct').click();
    assert.equal(w.eval('store.activeId'), 'n1', '다시 하기로 그 여행이 돌아온다');
  } finally { w.close(); }
});

test('통합: 여행 삭제를 되돌린 뒤에는 다시 하기를 두지 않는다 — 다시 지우는 일은 서버에 알려야 한다', { skip: noJsdom }, () => {
  const w = boot();
  try {
    ux3Trip(w, [UX3_DAY('D1', [])]);
    w.eval(`trip().name='제주 여행'; window.confirm=()=>true; deleteTrip('__it__');`);
    assert.match(w.document.getElementById('toast').textContent, /"제주 여행"을 지웠어요/, '조사는 이름에 맞춘다 — 을(를)이 아니다');
    w.eval('undo()');
    assert.equal(w.eval("store.trips.some(t=>t.id==='__it__')"), true);
    assert.match(w.document.getElementById('toast').textContent, /여행 삭제를 되돌렸어요/);
    assert.equal(w.document.querySelector('#toast .toastAct'), null);
    assert.equal(w.eval('redoStack.length'), 0);
  } finally { w.close(); }
});

test('통합: 장소 선택은 자리 번호가 아니라 장소를 따라간다', { skip: noJsdom }, () => {
  const w = boot();
  try {
    ux3Trip(w, [UX3_DAY('D1', [UX3_SPOT('동문시장', 37.5), UX3_SPOT('협재', 37.6), UX3_SPOT('우도', 37.7)])]);
    const selected = () => { const el = w.document.querySelector('#sidebar .spot.is-selected'); return el && el.querySelector('.spotName').textContent; };
    const addLabel = () => w.document.querySelector('#sidebar .addSpotBtn').textContent;
    w.eval('selectSpotCard(0,1)');
    assert.equal(selected(), '협재');
    w.eval('moveSpot(0,1,-1)');
    assert.deepEqual(ux3Names(w, 0), ['협재', '동문시장', '우도']);
    assert.equal(selected(), '협재', '옮긴 장소에 강조가 따라간다');
    assert.match(addLabel(), /1번 뒤에 장소 추가/, '다음 장소도 옮긴 장소 바로 뒤에 들어간다');
    assert.ok(ux3Row(w, 0, 0).classList.contains('justMoved'), '옮긴 행을 잠깐 강조한다');

    w.eval('selectSpotCard(0,2); deleteSpot(0,0)');
    assert.equal(selected(), '우도', '앞의 장소를 지워도 선택은 그 장소에 남는다');
    assert.match(addLabel(), /2번 뒤에 장소 추가/);
    w.eval('deleteSpot(0,1)');
    assert.equal(selected(), null, '선택한 장소를 지우면 다른 장소로 옮겨 가지 않고 풀린다');
    assert.equal(addLabel(), '＋ 장소 추가');
  } finally { w.close(); }
});

test('통합: 장소 삭제는 묻지 않고 이름을 말하며, 편집으로 다른 날에 옮기면 어디로 갔는지 말한다', { skip: noJsdom }, () => {
  const w = boot();
  try {
    ux3Trip(w, [UX3_DAY('D1', [UX3_SPOT('경복궁', 37.5), UX3_SPOT('창덕궁', 37.6)]), UX3_DAY('D2', [UX3_SPOT('남산', 37.55)])]);
    w.eval(`window.confirm=()=>{ throw new Error('묻지 않아야 한다 — 실행취소가 있다'); }`);
    w.eval('deleteSpot(0,0)');
    const t = w.document.getElementById('toast');
    assert.match(t.textContent, /"경복궁"을 지웠어요/, '어느 장소를 지웠는지 말한다');
    t.querySelector('.toastAct').click();
    assert.deepEqual(ux3Names(w, 0), ['경복궁', '창덕궁']);

    w.eval('openSpotModal(0,0)');
    w.document.getElementById('spotDay').value = '1';
    w.document.getElementById('spotSave').click();
    assert.deepEqual(ux3Names(w, 1), ['남산', '경복궁']);
    assert.match(t.textContent, /Day 2 맨 뒤로 옮겼어요/, "'저장했어요'가 아니라 어디로 갔는지");
    assert.deepEqual(Array.from(t.querySelectorAll('.toastAct')).map((b) => b.textContent), ['보기', '실행취소']);
    t.querySelectorAll('.toastAct')[0].click();
    assert.equal(w.eval('activeDay'), 2, '보기는 그 날로 범위를 옮긴다');

    w.eval('setDayScope(0, ()=>{})');
    w.eval('openSpotModal(1,1)');
    w.document.getElementById('spotDay').value = '0';
    w.document.getElementById('spotSave').click();
    assert.deepEqual(ux3Names(w, 0), ['창덕궁', '경복궁']);
    t.querySelectorAll('.toastAct')[1].click();
    assert.deepEqual([ux3Names(w, 0), ux3Names(w, 1)], [['창덕궁'], ['남산', '경복궁']], '실행취소는 옮기기 전으로');
  } finally { w.close(); }
});

test('통합: 가운데 일자를 지우면 뒤 날짜가 당겨진다는 것을 지우기 전과 뒤에 말한다', { skip: noJsdom }, () => {
  const w = boot();
  try {
    ux3Trip(w, [UX3_DAY('D1', [UX3_SPOT('A', 37.5)]), UX3_DAY('D2', [UX3_SPOT('B', 37.6)]), UX3_DAY('D3', [UX3_SPOT('C', 37.7)]), UX3_DAY('D4', [])]);
    w.eval(`trip().start='2026-10-20'; render(); window.__asked=[]; window.confirm=(m)=>{ window.__asked.push(m); return true; };`);
    const asked = () => w.eval('window.__asked.pop()||""');
    const toastText = () => w.document.getElementById('toast').textContent;

    w.eval('deleteDay(1)');
    const q = asked();
    assert.match(q, /Day 2 · 10\/21 \(수\)의 장소 1곳도 함께 지워져요/);
    assert.match(q, /이후 날짜가 하루씩 당겨져요 — 10\/22 \(목\) → 10\/21 \(수\)/, '뒤 날짜가 어떻게 바뀌는지');
    assert.match(toastText(), /일자를 지웠어요 · 이후 날짜가 하루씩 당겨졌어요 \(10\/22 \(목\) → 10\/21 \(수\)\)/);
    w.document.querySelector('#toast .toastAct').click();
    assert.equal(w.eval('trip().days.length'), 4, '실행취소로 돌아온다');

    // 빈 날은 묻지 않지만 당겨진다는 사실은 말한다
    w.eval(`commit(()=>{ trip().days[1].spots=[]; })`);
    w.eval('deleteDay(1)');
    assert.equal(asked(), '', '빈 날은 묻지 않는다');
    assert.match(toastText(), /이후 날짜가 하루씩 당겨졌어요/);
    w.eval('undo()');

    // 마지막 날은 당겨질 날이 없다
    w.eval(`commit(()=>{ trip().days[3].spots=[{name:'끝',city:'S',lat:37.9,lng:127}]; })`);
    w.eval('deleteDay(3)');
    assert.doesNotMatch(asked(), /당겨져요/);
    assert.equal(w.document.getElementById('toast').firstChild.textContent, '일자를 지웠어요');

    // 날짜 없는 여행은 일자 번호가 당겨진다
    w.eval(`undo(); trip().start=''; render(); deleteDay(0)`);
    assert.match(asked(), /이후 날짜가 하루씩 당겨져요 — Day 2 → Day 1/);
  } finally { w.close(); }
});

test('통합: 담기·수단 바꾸기·저장·삭제·옮기기 뒤에도 키보드 포커스가 갈 곳에 있다', { skip: noJsdom }, async () => {
  const w = boot();
  try {
    ux3Trip(w, [UX3_DAY('D1', [UX3_SPOT('A', 37.5), UX3_SPOT('B', 37.6), UX3_SPOT('C', 37.7)])]);
    const active = () => w.document.activeElement;
    const rowOf = (el) => el && el.closest && el.closest('.spot');
    const nameAt = (el) => { const r = rowOf(el); return r && r.querySelector('.spotName').textContent; };
    const menuBtn = (si, title) => { const r = ux3Row(w, 0, si); r.querySelector('details.actionMenu').open = true; return r.querySelector(`button[title="${title}"]`); };

    // 삭제 → 그 자리에 올라온 다음 행
    let b = menuBtn(1, '삭제'); b.focus(); b.click();
    assert.equal(nameAt(active()), 'C', '지운 행 자리의 다음 장소');
    assert.ok(active().classList.contains('spotIdentity'));
    // 마지막 행을 지우면 앞 행
    b = menuBtn(1, '삭제'); b.focus(); b.click();
    assert.equal(nameAt(active()), 'A');
    w.document.querySelector('#toast .toastAct').click();   // 실행취소 → 되살아난 그 장소로
    assert.equal(nameAt(active()), 'C');

    // 수단 바꾸기 → 같은 날의 새 수단 버튼
    w.document.querySelector('#sidebar .dayCard .modeBtn').focus();
    w.eval('openDayModePicker(0)');
    Array.from(w.document.querySelectorAll('#modePickerList button')).find((x) => /도보/.test(x.textContent)).click();
    assert.equal(w.eval('trip().days[0].mode'), 'walk');
    assert.ok(active().classList.contains('modeBtn') && active().isConnected, '새로 그린 수단 버튼');

    // 담기 → 담은 장소의 행
    w.eval('selectSpotCard(null); openSpotModal(0,-1)');
    w.document.getElementById('spotName').value = '새 장소';
    w.document.getElementById('spotLat').value = '37.9';
    w.document.getElementById('spotLng').value = '127.9';
    w.document.getElementById('spotSave').click();
    assert.equal(nameAt(active()), '새 장소');
    // 편집 저장 → 고친 장소의 행
    w.eval('openSpotModal(0,0)');
    w.document.getElementById('spotName').value = 'A 고침';
    w.document.getElementById('spotSave').click();
    assert.equal(nameAt(active()), 'A 고침');
    await new Promise((r) => setTimeout(r, 10));   // 모달을 닫은 뒤의 포커스 되돌리기가 이것을 덮지 않는다
    assert.equal(nameAt(active()), 'A 고침');

    // 옮기기 → 옮긴 장소의 같은 버튼(메뉴를 다시 열어 둔다)
    b = menuBtn(1, '아래로'); b.focus(); b.click();
    assert.deepEqual(ux3Names(w, 0), ['A 고침', '새 장소', 'C']);
    assert.equal(nameAt(active()), 'C');
    assert.ok(active().classList.contains('mvdown'));
    assert.equal(rowOf(active()).querySelector('details.actionMenu').open, true, '연달아 옮길 수 있게 메뉴가 열려 있다');
    assert.equal(rowOf(active()).getAttribute('data-si'), '2');
  } finally { w.close(); }
});

test('통합: 누를 것이 있는 토스트는 머무는 동안 사라지지 않고, 다음 Tab 한 번이면 닿는다', { skip: noJsdom }, async () => {
  const w = boot();
  try {
    ux3Trip(w, [UX3_DAY('D1', [UX3_SPOT('A', 37.5), UX3_SPOT('B', 37.6)])]);
    w.eval('dismissOnboarding(); TOAST_MS.action=30; TOAST_MS.plain=20;');   // 처음 화면이 떠 있으면 Tab은 그 안에 갇힌다
    const t = w.document.getElementById('toast');
    const shown = () => t.style.display !== 'none';
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));

    w.eval(`toast('지웠어요','#4f4740',{fn:()=>{}})`);
    t.dispatchEvent(new w.MouseEvent('mouseenter'));
    await wait(80);
    assert.equal(shown(), true, '마우스가 올라가 있는 동안은 남는다');
    t.dispatchEvent(new w.MouseEvent('mouseleave'));
    await wait(80);
    assert.equal(shown(), false, '떠나면 다시 시간이 간다');

    // 다음 Tab 한 번이면 토스트의 버튼으로, 거기서 Tab을 누르면 왔던 자리로
    const origin = ux3Row(w, 0, 1).querySelector('.spotIdentity');
    origin.focus();
    w.eval(`TOAST_MS.action=10000; toast('지웠어요','#4f4740',{fn:()=>{}})`);
    ux3Key(w, 'Tab');
    assert.equal(w.document.activeElement, t.querySelector('.toastAct'), 'Tab 한 번으로 토스트에 닿는다');
    w.eval('TOAST_MS.action=30; armToastTimer()');
    await wait(80);
    assert.equal(shown(), true, '포커스가 머무는 동안은 사라지지 않는다');
    ux3Key(w, 'Tab');
    assert.equal(w.document.activeElement, origin, '토스트에서 Tab을 누르면 원래 자리로');
    assert.equal(ux3Key(w, 'Tab'), true, '한 번만 건너간다 — 그다음 Tab은 막지 않는다(원래 순서는 브라우저 몫)');
    await wait(80);
    assert.equal(shown(), false, '떠난 뒤에는 다시 시간이 간다');

    // 모달이 떠 있으면 Tab은 모달에 갇힌다
    w.eval(`TOAST_MS.action=10000; openSpotModal(0,-1); toast('담았어요','#3e7a4c',{label:'하나 더 담기',fn:()=>{}})`);
    w.document.getElementById('spotName').focus();
    ux3Key(w, 'Tab');
    assert.notEqual(w.document.activeElement, t.querySelector('.toastAct'));
  } finally { w.close(); }
});

// ux3:undo 검토 — 구현 뒤 반박 검토에서 찾은 것(2026-10-03)
test('통합: 토스트에서 Tab으로 돌아갈 자리가 없으면 포커스를 가두지 않는다', { skip: noJsdom }, () => {
  const w = boot();
  try {
    ux3Trip(w, [UX3_DAY('D1', [UX3_SPOT('A', 37.5)])]);
    w.eval('dismissOnboarding();');
    const t = w.document.getElementById('toast');
    if (w.document.activeElement && w.document.activeElement.blur) w.document.activeElement.blur();   // 지도를 누른 뒤처럼 포커스가 본문에 있다
    w.eval(`toast('지웠어요','#4f4740',{fn:()=>{}})`);
    ux3Key(w, 'Tab');
    const act = t.querySelector('.toastAct');
    assert.equal(w.document.activeElement, act, '본문에서도 Tab 한 번이면 토스트에 닿는다');
    // 돌아갈 자리가 본문이면 Tab을 막지 않는다 — 막으면 포커스가 토스트에 갇히고 토스트는 머무는 동안 사라지지 않는다
    assert.equal(ux3Key(w, 'Tab'), true, '두 번째 Tab은 브라우저의 원래 순서로 간다');
    assert.equal(ux3Key(w, 'Tab', { shiftKey: true }), true);
  } finally { w.close(); }
});

test('통합: 마우스로 위로·아래로를 누르면 ⋮ 메뉴를 다시 열어 두지 않는다 — 키보드일 때만', { skip: noJsdom }, () => {
  const w = boot();
  try {
    ux3Trip(w, [UX3_DAY('D1', [UX3_SPOT('A', 37.5), UX3_SPOT('B', 37.6), UX3_SPOT('C', 37.7)])]);
    // 사파리처럼 누른 버튼이 포커스를 받지 않은 경우 = 키보드가 아니다
    if (w.document.activeElement && w.document.activeElement.blur) w.document.activeElement.blur();
    w.eval('moveSpot(0,1,-1)');
    assert.deepEqual(ux3Names(w, 0), ['B', 'A', 'C']);
    assert.equal(w.document.querySelectorAll('#sidebar details.actionMenu[open]').length, 0,
      '바깥을 눌러도 닫히지 않는 메뉴라 열어 두면 목록 위에 떠 남는다');
  } finally { w.close(); }
});

test('통합: 헤더 실행취소로 마지막 것까지 되돌려 버튼이 숨으면 포커스는 토스트의 다시 하기로', { skip: noJsdom }, () => {
  const w = boot();
  try {
    ux3Trip(w, [UX3_DAY('D1', [UX3_SPOT('A', 37.5), UX3_SPOT('B', 37.6)])]);
    w.eval("setDayMode(0,'walk')");
    const q = w.document.getElementById('undoQuick');
    q.focus(); q.click();
    assert.equal(q.hidden, true);
    const act = w.document.querySelector('#toast .toastAct');
    assert.equal(act && act.textContent, '다시 하기');
    assert.equal(w.document.activeElement, act, '숨은 버튼에 포커스를 남기지 않는다');
  } finally { w.close(); }
});

test('통합: 비용을 고친 것을 되돌리면 "비용 수정"이라고 말한다 — "여행 설정"이 아니다', { skip: noJsdom }, () => {
  const w = boot();
  try {
    ux3Trip(w, [UX3_DAY('D1', [UX3_SPOT('A', 37.5)])]);
    const label = (code) => { w.eval(code); w.eval('undo()'); return w.document.getElementById('toast').textContent; };
    assert.match(label("commit(()=>{ trip().costItems=[{id:'c1',title:'보험',amount:30000}]; })"), /비용 수정을 되돌렸어요/);
    assert.match(label("commit(()=>{ trip().days[0].costItems=[{id:'c2',title:'간식',amount:5000}]; })"), /비용 수정을 되돌렸어요/);
    assert.match(label("commit(()=>{ const s=trip().days[0].spots[0]; s.cost=12000; s.payState='PAID'; })"), /비용 수정을 되돌렸어요/);
  } finally { w.close(); }
});

test('통합: ⌘Y는 다시 하기가 아니다 — 맥 브라우저의 방문 기록 단축키를 가로채지 않는다', { skip: noJsdom }, () => {
  const w = boot();
  try {
    ux3Trip(w, [UX3_DAY('D1', [UX3_SPOT('A', 37.5)])]);
    w.eval("setDayMode(0,'walk'); undo();");
    assert.equal(ux3Key(w, 'y', { metaKey: true }), true, '기본 동작을 막지 않는다');
    assert.equal(w.eval('trip().days[0].mode'), 'car');
    ux3Key(w, 'y', { ctrlKey: true });
    assert.equal(w.eval('trip().days[0].mode'), 'walk');
  } finally { w.close(); }
});

// ── ux3:map ──
test('통합: 자차의 가까운 구간은 고른 차 경로로 도착을 계산한다', {skip:noJsdom}, () => {
  // 2026-10-03 UX 검토: 직선 365m를 일방통행을 도는 차 경로 1.4km로 '가까워 걸어서 18분'이라 해 마요르 광장 도착이 밀렸다
  const w=boot();
  try{
    withTrip(w, JSON.stringify([{mode:'car',startAt:'09:00',spots:[
      {name:'푸에르타 델 솔',lat:40.4169,lng:-3.7035,stayMin:0},
      {name:'마요르 광장',lat:40.4155,lng:-3.7074}
    ]}]));
    w.eval(`const s=trip().days[0].spots; legCache[legKey(s[0],s[1],'car')]={sec:420,m:1400,path:'x',mode:'car'}; render();`);
    const leg=w.document.querySelector('.spot[data-si="1"] .leg');
    assert.match(leg.textContent, /↳1\.4km · 7분/, '선택한 자차 경로로 계산한다');
    const eta=w.eval('Math.round(dayContext(0).timeline[1].eta)');
    assert.equal(eta,9*60+7, `도착 예상이 선택한 자차로 계산된다: ${eta}`);
  }finally{ w.close(); }
});

/** 구글 지도를 흉내 낸다 — 맞춤(fitBounds)의 여백과 옮긴 중심을 기록한다. 투영은 경도=x·위도=-y(줌 0이면 1px=1도) */
function fakeGoogleMap(w){
  w.eval(`window.__fits=[]; window.__pans=[];
    window.google={maps:{
      LatLng:function(a,b){ this.lat=()=>a; this.lng=()=>b; },
      LatLngBounds:function(){ const pts=[]; this.pts=pts; this.extend=p=>pts.push(p);
        this.getCenter=()=>{ const la=pts.map(p=>p.lat), ln=pts.map(p=>p.lng);
          return new google.maps.LatLng((Math.min(...la)+Math.max(...la))/2,(Math.min(...ln)+Math.max(...ln))/2); }; },
      Point:function(x,y){ this.x=x; this.y=y; },
      marker:{AdvancedMarkerElement:function(o){ this.map=o.map; this.addEventListener=()=>{}; }},
      Polyline:function(){ this.setMap=()=>{}; },
      event:{addListenerOnce:(m,ev,cb)=>cb(), addListener:()=>{}, trigger:()=>{}}
    }};
    let zoom=0;
    map={ fitBounds:(b,p)=>{ __fits.push({n:b.pts.length,pad:p}); zoom=21; }, getZoom:()=>zoom, setZoom:z=>{ zoom=z; },
      setCenter:c=>__pans.push({lat:c.lat(),lng:c.lng()}), panTo:c=>__pans.push({lat:c.lat(),lng:c.lng()}),
      getProjection:()=>({ fromLatLngToPoint:ll=>new google.maps.Point(ll.lng(),-ll.lat()), fromPointToLatLng:p=>new google.maps.LatLng(-p.y,p.x) }) };
    engine='google';`);
}
/** 375×812 휴대폰 — 지도는 필터바 아래(144)부터 화면 끝까지, 일정 시트는 그 위를 아래에서 덮는다 */
function phoneLayout(w){
  Object.defineProperty(w,'innerWidth',{configurable:true,value:375});
  Object.defineProperty(w,'innerHeight',{configurable:true,value:812});
  w.matchMedia=(q)=>({matches:/max-width/.test(q)});
  w.document.getElementById('map').getBoundingClientRect=()=>({top:144,bottom:812,left:0,right:375,width:375,height:668});
}

test('통합: 모바일 지도 맞춤은 일정 시트가 덮은 만큼 아래를 비우고, 시트 높이가 바뀌면 다시 맞춘다', {skip:noJsdom}, async () => {
  // 2026-10-03 UX 검토: 절반 시트가 지도의 55%를 덮는데 맞춤은 지도 전체 기준이라 'Day 2'·'전체'의 핀이 전부 시트 뒤였다
  const w=boot();
  try{
    withTrip(w, JSON.stringify([
      {spots:[{name:'솔',lat:40.4169,lng:-3.7035},{name:'마요르',lat:40.4155,lng:-3.7074}]},
      {spots:[{name:'세비야',lat:37.3891,lng:-5.9845},{name:'론다',lat:36.7462,lng:-5.1612}]}
    ]));
    fakeGoogleMap(w); phoneLayout(w);
    const sheet=w.document.getElementById('sidebar');
    sheet.dataset.snap='half';
    w.eval('fitDay(1)');
    let pad=w.__fits.at(-1).pad;
    assert.ok(pad.bottom>=812*.45, `절반 시트(45%)만큼 아래를 비운다: ${JSON.stringify(pad)}`);
    assert.ok(pad.top<pad.bottom && pad.top>0, '위는 기본 여백만');
    // 시트를 내리면(지도 크게 보기) 보이는 지도가 커졌으니 같은 보기를 다시 맞춘다
    w.eval(`setSheetSnap('collapsed')`);
    await new Promise(r=>setTimeout(r,320));
    pad=w.__fits.at(-1).pad;
    assert.equal(w.__fits.length,2,'시트 높이가 바뀌면 다시 맞춘다');
    assert.ok(pad.bottom>=812*.15 && pad.bottom<812*.45, `접힌 시트만큼만: ${JSON.stringify(pad)}`);
    // 사람이 지도를 만졌으면 그 보기를 지킨다 — 시트가 바뀌어도 앱이 다시 맞추지 않는다
    w.document.getElementById('map').dispatchEvent(new w.Event('pointerdown'));
    w.eval(`setSheetSnap('half')`);
    await new Promise(r=>setTimeout(r,320));
    assert.equal(w.__fits.length,2,'만진 뒤에는 다시 맞추지 않는다');
    // 진입 맞춤은 칩('전체')과 같다 — 첫날만이 아니라 모든 날
    w.eval('activeDay=0; fitEntry()');
    assert.equal(w.__fits.at(-1).n,4,'진입하면 전체 일정에 맞춘다');
    // 한 곳뿐이면 최대로 당기지 않는다(녹지만 보였다)
    w.eval(`trip().days=[{spots:[{name:'협재',lat:33.394,lng:126.2397}]}]; fitAll()`);
    assert.equal(w.eval('map.getZoom()'),14,'한 곳뿐이면 동네가 보이는 줌에서 멈춘다');
    // 줌을 줄이면 지도 한가운데를 축으로 줄어 덮인 쪽으로 밀린다 — 보이는 곳 가운데에 다시 놓는다(아래가 덮였으니 중심은 그 점보다 남쪽)
    assert.ok(w.__pans.at(-1).lat<33.394, '줌 상한 뒤에도 그 점이 시트 위에 남는다');
  }finally{ w.close(); }
});

test('통합: 장소 이름(지도에서 보기)은 패널과 시트를 뺀 보이는 곳 가운데로 옮긴다', {skip:noJsdom}, () => {
  // 2026-10-03 UX 검토: '푸에르타 델 솔 지도에서 보기'는 중심을 정확히 그곳에 두었지만 장소 살펴보기 패널이 핀을 덮었다
  const w=boot();
  try{
    withTrip(w, JSON.stringify([{spots:[{name:'푸에르타 델 솔',lat:40.4169,lng:-3.7035},{name:'마요르',lat:40.4155,lng:-3.7074}]}]));
    fakeGoogleMap(w); phoneLayout(w);
    w.document.getElementById('sidebar').dataset.snap='half';
    const pd=w.document.getElementById('placeDetails');
    pd.getBoundingClientRect=()=>pd.dataset.mapFocus? {top:365,bottom:812,left:0,right:375,width:375,height:447} : {top:97,bottom:812,left:0,right:375,width:375,height:715};
    w.eval('focusSpot(0,0)');
    assert.equal(pd.open,true,'장소 정보는 그대로 연다');
    assert.equal(pd.dataset.mapFocus,'1','좁은 화면에서는 지도가 남을 만큼만 올린다');
    const c=w.__pans.at(-1);
    assert.ok(c.lat<40.4169, `중심을 그 점보다 남쪽에 두어 핀이 패널 위에 보인다: ${c.lat}`);
    assert.equal(c.lng,-3.7035,'옆으로는 옮기지 않는다');
    w.eval('closePlaceDetails()'); pd.dispatchEvent(new w.Event('close'));   // jsdom의 close()는 이벤트를 내지 않는다 — 브라우저처럼
    assert.equal(pd.dataset.mapFocus,undefined,'다른 길로 열면 원래 높이');
  }finally{ w.close(); }
});

test('통합: 장소 ⋮ 메뉴는 시트 윗변까지 재고, 위아래 어디로도 잘리면 시트 밖에 띄운다', {skip:noJsdom}, () => {
  // 2026-10-03 UX 검토: 절반 시트 가운데 행의 ⋮가 위로 열리며 '↑ 위로·↓ 아래로'가 시트 윗변에 잘렸다(화면 위끝과 비교했다)
  const w=boot();
  try{
    withTrip(w, JSON.stringify([{spots:[{name:'A',lat:40.41,lng:-3.70},{name:'B',lat:40.42,lng:-3.70}]}]));
    w.eval('render()');
    Object.defineProperty(w,'innerWidth',{configurable:true,value:375});
    Object.defineProperty(w,'innerHeight',{configurable:true,value:812});
    const sb=w.document.getElementById('sidebar');
    sb.getBoundingClientRect=()=>({top:447,bottom:812,left:0,right:375,height:365,width:375});
    w.document.getElementById('sheetHandle').getBoundingClientRect=()=>({top:447,bottom:487,height:40,left:0,right:375,width:375});
    const menu=w.document.querySelector('.spot[data-si="1"] .actionMenu'), panel=menu.querySelector('.actionMenuPanel');
    const open=(menuTop)=>{
      menu.getBoundingClientRect=()=>({top:menuTop,bottom:menuTop+44,left:319,right:363,height:44,width:44});
      panel.getBoundingClientRect=()=>({top:menuTop+42,bottom:menuTop+42+276,left:243,right:363,height:276,width:120});
      menu.open=true; menu.dispatchEvent(new w.Event('toggle'));
    };
    open(600);   // 아래로는 812를 넘고, 위로는 600-276=324라 시트 윗변(447+40) 위로 나간다
    assert.equal(menu.classList.contains('up'),false,'시트 윗변 위로는 열지 않는다');
    assert.ok(menu.classList.contains('float'),'시트 밖 화면에 띄운다');
    assert.equal(panel.style.top,'324px','⋮ 바로 위에 띄운다');
    assert.equal(panel.style.right,'12px');
    menu.open=false; menu.dispatchEvent(new w.Event('toggle'));
    assert.equal(menu.classList.contains('float'),false,'닫으면 원래대로');
    assert.equal(panel.style.top,'');
    open(780);   // 시트 위쪽에 자리가 넉넉하면(780-276=504 ≥ 487) 시트 안에서 위로 연다
    assert.ok(menu.classList.contains('up'));
    assert.equal(menu.classList.contains('float'),false);
  }finally{ w.close(); }
});

test("통합: 헤더의 채운 버튼은 하나다 — '지금 할 일'은 여행 기간·하루 전에만 주 버튼", {skip:noJsdom}, () => {
  // 2026-10-03 UX 검토: 3주 전에도 '여행 중 안내'가 가장 진한 버튼이라 샘플 띠의 '내 여행 만들기'와 둘이었고 여행 이름이 잘렸다
  const w=boot();
  try{
    const btn=w.document.getElementById('travelBtn'), make=w.document.getElementById('sampleNew');
    const at=(iso)=>w.eval(`travelClock=()=>({todayISO:'${iso}',nowMin:600}); store={trips:[sampleTrip()],activeId:SAMPLE_TRIP_ID}; render();`);
    at('2026-10-03');   // 샘플은 10/25 시작 — D-22
    assert.equal(btn.classList.contains('primary'),false,'여행 전에는 조용한 버튼');
    assert.ok(btn.classList.contains('quiet'),'좁은 화면에서는 아이콘만(여행 이름에 자리를 준다)');
    assert.equal(btn.getAttribute('aria-label'),'여행 미리보기','글자를 숨겨도 여행 전 상태를 말한다');
    assert.ok(make.classList.contains('primary'),'그때 주 버튼은 내 여행 만들기 하나');
    at('2026-10-24');   // D-1
    assert.ok(btn.classList.contains('primary'),'하루 전부터는 지금 할 일이 주 버튼');
    at('2026-10-27');   // 여행 중
    assert.equal(btn.getAttribute('aria-label'),'지금 할 일');
    assert.ok(btn.classList.contains('primary'));
    assert.equal(make.classList.contains('primary'),false,'둘이 겨루지 않게 샘플 띠 버튼이 물러난다');
    at('2026-12-01');   // 지난 여행
    assert.equal(btn.getAttribute('aria-label'),'여행 돌아보기');
    assert.equal(btn.classList.contains('primary'),false);
  }finally{ w.close(); }
});

test('통합: 같은 자리의 핀은 앞선 날이 위이고, 색이 되돌아오는 둘째 바퀴의 날은 속 빈 고리다(칩·범례·핀이 같다)', {skip:noJsdom}, () => {
  // 2026-10-03 UX 검토: 첫날 도착 공항의 '1' 핀이 마지막 날(Day 14) 보라색으로 덮였고, Day 1과 11이 같은 색이라 구분할 수 없었다
  const w=boot();
  try{
    const days=Array.from({length:12},(_,i)=>({spots:[{name:'P'+i,lat:40+i*0.1,lng:-3.7}]}));
    days[0].spots.unshift({name:'공항',lat:40.49,lng:-3.56});
    days[11].spots.push({name:'공항',lat:40.49,lng:-3.56});
    withTrip(w, JSON.stringify(days));
    fakeGoogleMap(w);
    w.eval(`window.__pins=[]; google.maps.marker.AdvancedMarkerElement=function(o){ this.map=o.map; this.addEventListener=()=>{};
      if(o.content&&o.content.classList&&o.content.classList.contains('num-icon')) __pins.push({pos:o.position, z:o.zIndex, ring:o.content.classList.contains('ring'), color:o.content.style.color}); };
      _ovSig=null; render();`);
    const airport=w.__pins.filter(p=>p.pos.lat===40.49);
    assert.equal(airport.length,2,'공항 핀은 첫날·마지막 날 둘');
    const [first,last]=airport;   // 그리는 순서는 날 순서다
    assert.ok(first.z>last.z, `앞선 날이 위: ${first.z} > ${last.z}`);
    assert.equal(first.ring,false,'첫 바퀴는 채운 핀');
    assert.equal(last.ring,true,'Day 12는 둘째 바퀴 — 속 빈 고리');
    assert.ok(last.color,'고리 핀의 번호·테두리는 그날 색');
    const chipDot=(n)=>[...w.document.querySelectorAll('#filterbar .chip')].find(b=>b.textContent==='Day '+n).querySelector('.dot');
    assert.equal(chipDot(1).classList.contains('ring'),false);
    assert.ok(chipDot(11).classList.contains('ring'),'칩 점도 같은 규칙');
    const legDot=w.document.querySelector('#legend .legDay[data-di="10"] .dot');
    assert.ok(legDot.classList.contains('ring'),'범례 점도 같은 규칙');
    assert.ok(w.document.querySelector('#legend .legFoot'),"'일자 간 이동'은 범례 바닥 줄로 따로 있다(굴러도 붙어 있다)");
  }finally{ w.close(); }
});

test('통합: 지도 확대·축소 단추는 범례(오른쪽 아래)와 다른 자리에 둔다', {skip:noJsdom}, () => {
  // 2026-10-03 UX 검토: 데스크톱에서 범례가 기본 자리(오른쪽 아래)의 '+'·'-'를 덮어 눌러도 줌이 그대로였다
  const w=boot();
  try{
    fakeGoogleMap(w);
    w.eval(`const fake=map; google.maps.ControlPosition={RIGHT_TOP:'RIGHT_TOP',RIGHT_BOTTOM:'RIGHT_BOTTOM',LEFT_BOTTOM:'LEFT_BOTTOM'};
      google.maps.InfoWindow=function(){ this.close=()=>{}; this.open=()=>{}; this.setContent=()=>{}; }; fake.addListener=()=>{};
      google.maps.Map=function(el,o){ window.__mapOpts=o; return fake; }; __gmapsReady();`);
    const pos=w.eval('__mapOpts.zoomControlOptions && __mapOpts.zoomControlOptions.position');
    assert.ok(pos, '자리를 정한다(기본은 오른쪽 아래)');
    assert.notEqual(pos,'RIGHT_BOTTOM','범례 자리가 아니다');
    assert.notEqual(pos,'LEFT_BOTTOM','Google 로고 자리도 아니다');
  }finally{ w.close(); }
});

test("통합: 경로 재생은 지도 위 고정 버튼이고, 테마는 ☰에 있으며, 샘플로 들어오면 재생을 한 번 권한다", {skip:noJsdom}, () => {
  // 2026-10-03 UX 검토: '경로 재생'·'테마 전환'이 칩 26개 뒤 '보기 설정' 안(375px에서 x=1179)에 있어 샘플의 볼거리를 지나쳤다
  const w=boot();
  try{
    w.eval(`store={trips:[sampleTrip()],activeId:SAMPLE_TRIP_ID}; render();`);
    const play=w.document.getElementById('playBtn');
    assert.ok(play && !play.closest('#filterbar'),'재생은 필터바(칩 줄) 밖');
    assert.ok(play.closest('#main'),'지도 위에 있다');
    assert.equal(play.hidden,false,'따라갈 동선이 있으면 보인다');
    assert.match(play.textContent,/경로 재생/);
    assert.equal(w.document.querySelector('#filterbar #themeChoice'),null,'테마는 칩 줄에 없다');
    // 테마는 ☰의 '화면'에서 고른다(시스템·밝게·어둡게 — 접근성 묶음이 토글을 이 선택으로 바꿨다)
    const dark=w.document.querySelector('#hdrMenu #themeChoice button[data-theme="dark"]');
    assert.ok(dark,'테마는 ☰ 설정에');
    dark.click();
    assert.equal(w.document.body.classList.contains('theme-dark'),true,'☰에서 고르면 바뀐다');
    // 샘플 먼저 둘러보기 → 경로 재생을 권하는 한 마디(누르면 재생)
    w.eval(`window.__played=0; playTrip=()=>{ __played++; };`);
    w.document.getElementById('onboardSample').click();
    const toast=w.document.getElementById('toast');
    assert.match(toast.textContent,/경로 재생/);
    toast.querySelector('.toastAct').click();
    assert.equal(w.__played,1,'권한 자리에서 바로 재생');
    // 위치 있는 장소가 하나뿐이면 재생할 동선이 없다 — 버튼을 세우지 않는다
    withTrip(w, JSON.stringify([{spots:[{name:'한 곳',lat:40.4,lng:-3.7},{name:'위치 없음'}]}]));
    w.eval('render()');
    assert.equal(play.hidden,true);
  }finally{ w.close(); }
});

test('통합: 데스크톱에는 일정 시트가 없으니 시트 단계가 바뀌어도 사람이 휠로 맞춘 지도를 되돌리지 않는다', {skip:noJsdom}, async () => {
  // 검토(2026-10-03): 데스크톱도 지도를 누르면 snap이 'collapsed'가 되고 일자 카드를 누르면 'half'로 돌아온다.
  // 휠 확대는 pointerdown을 내지 않아 앱의 마지막 보기가 남아 있었고, 그때 다시 맞춰 사람이 본 곳을 빼앗았다
  const w=boot();
  try{
    withTrip(w, JSON.stringify([{spots:[{name:'솔',lat:40.4169,lng:-3.7035},{name:'마요르',lat:40.4155,lng:-3.7074}]}]));
    fakeGoogleMap(w);
    w.matchMedia=()=>({matches:false});
    w.document.getElementById('sidebar').dataset.snap='collapsed';
    w.eval('fitDay(0)');
    const fits=w.__fits.length, pans=w.__pans.length;
    w.eval(`setSheetSnap('half')`);
    await new Promise(r=>setTimeout(r,320));
    assert.equal(w.__fits.length,fits,'데스크톱에서는 다시 맞추지 않는다');
    assert.equal(w.__pans.length,pans);
  }finally{ w.close(); }
});

// ── ux3:costs ──
test('통합(ux3): 자차 날의 택시 요금은 하루 비용·전체 비용에 넣지 않고 참고로만 말한다', { skip: noJsdom }, () => {
  const w=boot();
  try{
    withTrip(w, `[{title:'D1',drive:'',note:'',mode:'car',spots:[{name:'A',city:'M',desc:'',lat:40.41,lng:-3.69,cost:5000},{name:'B',city:'M',desc:'',lat:40.42,lng:-3.70}]},
      {title:'D2',drive:'',note:'',mode:'taxi',spots:[{name:'C',city:'M',desc:'',lat:40.41,lng:-3.69},{name:'D',city:'M',desc:'',lat:40.42,lng:-3.70}]}]`);
    w.eval(`dayRoute=()=>({sec:3600,m:40000,taxi:60900}); render();`);
    assert.equal(w.eval('tripCostBreakdown().taxi'), 60900, '택시 날 하루치만');
    assert.equal(w.eval('tripCostBreakdown().total'), 5000+60900);
    const cards=[...w.document.querySelectorAll('.dayCard')];
    const costLine=(c)=>[...c.querySelectorAll('.dist')].map(x=>x.textContent).find(t=>t.includes('하루 비용'))||'';
    assert.match(costLine(cards[0]).replace(/\s+/g,''), /하루비용약₩5,000$/, '자차 날은 장소 비용만');
    assert.ok(cards[0].textContent.includes('택시로 간다면 약 60,900원'), '자차 날의 택시 요금은 참고로 남는다');
    assert.match(costLine(cards[1]).replace(/\s+/g,''), /하루비용약₩60,900/, '택시 날은 그대로 든다');
    w.eval('openCostDialog()');
    const panel=w.document.getElementById('mobileCostDialog').textContent;
    assert.match(panel, /교통/);
    assert.match(panel, /자차 날의 택시 요금은 예상 비용에 넣지 않았어요/);
  }finally{ w.close(); }
});

test('통합(ux3): 예약이 아닌 분류로 옮기면 앱이 대신 고른 결제 예정을 거두고, 사람이 고른 상태는 둔다', { skip: noJsdom }, () => {
  const w=boot();
  try{
    withTrip(w, `[{mode:'car',startAt:'09:00',spots:[{name:'H',lat:40.41,lng:-3.69,city:'M'}]}]`);
    const el=(id)=>w.document.getElementById(id), set=(id,v)=>{ el(id).value=v; };
    w.eval('openBookingList()'); el('bookingAdd').click();
    assert.equal(el('bkType').value,'STAY'); assert.equal(el('bkPayState').value,'RESERVED','예약에는 고르지 않음이 없다');
    set('bkType','OTHER'); w.eval('toggleBkFields()');
    assert.equal(el('bkPayState').value,'NONE','앱이 고른 결제 예정은 거둔다');
    set('bkTitle','유심(eSIM)'); set('bkPrice','9,900'); el('bkSave').click();
    assert.equal(w.eval('trip().costItems[0].payState'), undefined, '고르지 않은 상태는 저장하지 않는다');
    assert.ok(!/결제 예정/.test(el('bookingListBody').querySelector('.pxRow').textContent));
    w.eval('openResvList()');
    assert.ok(!el('resvListBody').textContent.includes('유심'), '예약으로 보이지 않는다');
    // 사람이 고른 상태는 분류를 바꿔도 그대로다
    el('bookingAdd').click();
    el('bkPayState').value='PAID'; el('bkPayState').dispatchEvent(new w.Event('change'));
    set('bkType','TICKET'); w.eval('toggleBkFields()');
    assert.equal(el('bkPayState').value,'PAID');
  }finally{ w.close(); }
});

test('통합(ux3): 예약번호를 웹에서 적고, iOS와 같은 키(confirmation)로 저장한다', { skip: noJsdom }, () => {
  const w=boot();
  try{
    withTrip(w, `[{mode:'car',startAt:'09:00',spots:[]}]`);
    const el=(id)=>w.document.getElementById(id), set=(id,v)=>{ el(id).value=v; };
    w.eval('openBookingModal(null)'); set('bkType','FLIGHT'); w.eval('toggleBkFields()');
    assert.notEqual(el('bkBookingExtra').style.display,'none','예약에는 예약번호 칸이 보인다');
    set('bkTitle','ICN→MAD'); set('bkPrice','900000'); set('bkConfirmation',' XY-123 ');
    el('bkSave').click();
    assert.equal(w.eval('trip().bookings[0].confirmation'),'XY-123');
    w.eval('openResvList()');
    assert.match(el('resvListBody').textContent, /예약번호 XY-123/);
    // 가져온 예약의 옛 키도 읽고, 고쳐 저장하면 하나의 키로 모은다(TripBooking.confirmation과 같은 규칙)
    w.eval(`trip().bookings.push({id:'old1',type:'hotel',title:'H',price:1,confirmationNumber:'OLD-9',track:false}); openBookingModal('old1')`);
    assert.equal(el('bkConfirmation').value,'OLD-9');
    el('bkSave').click();
    assert.deepEqual(w.eval(`JSON.stringify([bookingOf('old1').confirmation,bookingOf('old1').confirmationNumber||null])`), JSON.stringify(['OLD-9',null]));
  }finally{ w.close(); }
});

test('통합(ux3): 무료 취소를 건드리지 않은 예약은 모름이다 — 불가라고 단정하지 않는다', { skip: noJsdom }, () => {
  const w=boot();
  try{
    withTrip(w, `[{mode:'car',startAt:'09:00',spots:[]}]`);
    const el=(id)=>w.document.getElementById(id), set=(id,v)=>{ el(id).value=v; };
    w.eval('openBookingModal(null)'); set('bkType','FLIGHT'); w.eval('toggleBkFields()');
    assert.equal(el('bkFreeCancel').value,'','기본은 모름');
    set('bkTitle','항공'); set('bkPrice','300000'); el('bkSave').click();
    assert.equal(w.eval(`'refundable' in trip().bookings[0]`), false, '모름은 저장하지 않는다');
    assert.equal(w.eval('resvCancelText(trip().bookings[0])'), '취소 조건을 적지 않았어요');
    w.eval(`openBookingModal(trip().bookings[0].id)`); set('bkFreeCancel','0'); w.eval('toggleBkFields()'); el('bkSave').click();
    assert.equal(w.eval('trip().bookings[0].refundable'), false);
    assert.equal(w.eval('resvCancelText(trip().bookings[0])'), '무료 취소 안 됨', '사람이 불가라고 했을 때만');
    // 이미 저장된 예약의 true·구버전(기한만 있음)은 가능으로 읽는다
    w.eval(`trip().bookings.push({id:'r1',type:'hotel',title:'H',price:1,refundable:true,track:false},{id:'r2',type:'hotel',title:'H2',price:1,freeCancelUntil:'2099-01-01',track:false});`);
    w.eval(`openBookingModal('r1')`); assert.equal(el('bkFreeCancel').value,'1');
    w.eval(`openBookingModal('r2')`); assert.equal(el('bkFreeCancel').value,'1');
    assert.equal(el('bkFreeUntilWrap').style.display,'block','가능이면 기한 칸이 보인다');
  }finally{ w.close(); }
});

test('통합(ux3): 비용 안내는 숙박·렌터카만 나눈다고 말하고, 일정 밖 예약 몫을 따로 알린다', { skip: noJsdom }, () => {
  const w=boot();
  try{
    withTrip(w, `[{title:'D1',drive:'',note:'',mode:'transit',spots:[]},{title:'D2',drive:'',note:'',mode:'transit',spots:[]}]`);
    // 3박 중 2박만 일정 안 — 1박치 10만 원은 어느 일자 카드에도 없다. 항공은 원래 나누지 않으므로 세지 않는다
    w.eval(`trip().bookings=[{id:'h1',type:'hotel',title:'Hotel',price:300000,start:'2026-08-01',end:'2026-08-04',track:false},
      {id:'f1',type:'flight',title:'항공',price:500000,track:false}]; render();`);
    assert.equal(w.eval('bookingOutsideKRW()'), 100000);
    w.eval('openCostDialog()');
    const panel=w.document.getElementById('mobileCostDialog').textContent;
    assert.match(panel, /Hotel/);
    assert.match(panel, /₩300,000/);
    assert.match(panel, /항공/);
    w.eval('openBookingList()');
    assert.match(w.document.getElementById('bookingListBody').textContent, /숙박·렌터카는 기간에 나누고/, '목록도 같은 문장');
  }finally{ w.close(); }
});

test('통합(ux3): 예약 결제 금액 목록은 총액을 하나만 말하고 그 안을 가르며, 절약 칸은 추적할 때만', { skip: noJsdom }, () => {
  const w=boot();
  try{
    withTrip(w, `[{title:'D1',drive:'',note:'',mode:'transit',spots:[]}]`);
    w.eval(`trip().bookings=[{id:'f1',type:'flight',title:'항공',price:300000,track:false}];
      trip().costItems=[{id:'i1',title:'보험',kind:'OTHER',amount:25000,costBasis:'TOTAL'}]; openBookingList();`);
    assert.equal(w.document.getElementById('bookingSummary').textContent.trim(), '', '추적하는 예약이 없으면 절약 칸이 없다');
    const body=w.document.getElementById('bookingListBody').textContent;
    assert.ok(!/현재 예약 총액/.test(body+w.document.getElementById('bookingSummary').textContent));
    assert.match(body, /그중 예약\(항공·숙박·렌트\) ₩300,000 · 예약 외 ₩25,000/);
    w.eval(`trip().bookings.push({id:'h1',type:'hotel',title:'H',price:100000,start:'2099-01-01',end:'2099-01-02',track:true}); renderBookingList();`);
    const sum=w.document.getElementById('bookingSummary').textContent;
    assert.match(sum, /같은 조건으로 지금 아낄 수 있는 돈/);
    assert.match(sum, /아직 없어요/, '없을 때는 대시가 아니라 말로');
  }finally{ w.close(); }
});

test('통합(ux3): 장소 비용 창 — 결제 상태·통화 이름이 다른 화면과 같고, 날짜는 고른 상태의 칸이다', { skip: noJsdom }, () => {
  const w=boot();
  try{
    withTrip(w, `[{title:'D1',drive:'',note:'',mode:'transit',spots:[{name:'미술관',city:'M',desc:'',lat:40.41,lng:-3.69}]}]`);
    const el=(id)=>w.document.getElementById(id);
    assert.deepEqual([...el('costPayState').options].map(o=>o.textContent), w.eval(`['NONE','RESERVED','PAID'].map(k=>PAY_STATE_LABEL[k])`));
    assert.deepEqual([...el('costCurrency').options].map(o=>o.textContent), [...el('bkCur').options].map(o=>o.textContent), '예약 편집기와 같은 통화 이름');
    w.eval('openSpotModal(0,0)'); el('spotCostBtn').click();
    assert.equal(el('costPaidOnWrap').hidden, true, '고르지 않았으면 날짜 칸이 없다');
    el('costPayState').value='RESERVED'; el('costPayState').dispatchEvent(new w.Event('change'));
    assert.equal(el('costPaidOnWrap').hidden, false);
    assert.equal(el('costPaidOnLabel').textContent, '결제 예정일 (선택)');
    el('costAmount').value='12000'; el('costPlaceSave').click();
    assert.match(el('spotCostBtn').textContent, /₩12,000 · 결제 예정/, '요약이 금액과 결제 상태를 말한다');
    // 고르지 않음으로 돌리면 날짜는 저장하지 않는다
    el('spotCostBtn').click(); el('costPaidOn').value='2026-12-01'; el('costPayState').value='NONE'; el('costPlaceSave').click();
    el('spotSave').click();
    assert.equal(w.eval('trip().days[0].spots[0].paidOn'), undefined);
    assert.equal(w.eval('trip().days[0].spots[0].payState'), undefined);
  }finally{ w.close(); }
});

test('통합(ux3): 1인 금액은 어디서나 × 인원 = 합계로 보인다', { skip: noJsdom }, () => {
  const w=boot();
  try{
    withTrip(w, `[{title:'D1',drive:'',note:'',mode:'transit',spots:[{name:'식당',city:'M',desc:'',lat:40.41,lng:-3.69,cost:5000,costBasis:'PER_PERSON',costPeople:2}]}]`);
    w.eval('render()');
    const meta=w.document.querySelector('.dayCard .spot .spotMetaItem.cost').textContent;
    assert.match(meta, /1인 ₩5,000 × 2명 = ₩10,000/);
    const dayLine=[...w.document.querySelectorAll('.dayCard .dist')].map(x=>x.textContent).find(t=>t.includes('하루 비용'));
    assert.match(dayLine.replace(/\s+/g,''), /₩10,000/, '하루 합계와 같은 값을 말한다');
    w.eval('openSpotModal(0,0)');
    assert.match(w.document.getElementById('spotCostBtn').textContent, /1인 ₩5,000 × 2명 = ₩10,000/, '장소 편집기의 요약도');
    w.document.getElementById('spotCostBtn').click();
    assert.match(w.document.getElementById('costPerPersonNote').textContent, /1인 ₩5,000 × 2명 = ₩10,000/);
    w.document.getElementById('costPerPerson').checked=false; w.document.getElementById('costPerPerson').dispatchEvent(new w.Event('change'));
    assert.equal(w.document.getElementById('costPerPersonNote').textContent, '', '1인 금액이 아니면 곱하지 않는다');
    assert.equal(w.document.getElementById('costPeopleWrap').hidden, true, '인원 칸도 숨는다');
  }finally{ w.close(); }
});

test('통합(ux3): 가격 조회 공급자는 사람이 아는 이름으로, 렌터카에는 호텔 공급자 줄·쓸모없는 다시 검색이 없다', { skip: noJsdom }, async () => {
  const w=boot();
  try{
    const line=w.eval(`pxSourceLineHtml([{id:'google-hotels (serpapi)',status:'CONNECTED'},{id:'booking.com',status:'AUTH_REQUIRED'}])`);
    assert.match(line, /Google 호텔 연결됨/); assert.match(line, /Booking\.com 아직 연결되지 않았어요/);
    assert.doesNotMatch(line, /serpapi|google-hotels/);
    const day=(d)=>new Date(Date.now()+d*86400000).toISOString().slice(0,10);
    withTrip(w, `[{mode:'car',startAt:'09:00',spots:[]}]`);
    w.eval(`trip().bookings=[{id:'car1',type:'car',title:'RecordGo',price:320,cur:'EUR',start:'${day(30)}',end:'${day(34)}',carPickupCode:'PMI',track:true}];
      CarMarketProvider.searchOffers=async()=>{ throw Object.assign(new Error('x'),{code:'AUTH_REQUIRED'}); };`);
    await w.eval(`checkBookingPrice('car1',{force:true})`);
    w.eval(`openBookingModal('car1')`);
    assert.match(w.document.getElementById('bkStatus').textContent, /자동 조회 미연결/);
    assert.equal(w.document.getElementById('bkCheckNow'), null, '연결이 없으면 다시 검색 버튼을 두지 않는다');
    assert.equal(w.document.getElementById('bkSourceLine'), null, '렌터카에는 호텔 공급자 줄이 없다');
    // 숙소 이름 칸은 '예약처 표기와 같게'라고 하면서 한글 이름을 채우지 않는다 — 조회가 이름을 어떻게 쓰는지 말한다
    w.eval(`openBookingModal(null)`); w.document.getElementById('bkType').value='STAY'; w.eval('toggleBkFields()');
    assert.equal(w.document.getElementById('bkTitleLabel').textContent, '숙소 이름 *');
    w.document.getElementById('bkTitle').value='신라호텔'; w.document.getElementById('bkTitle').dispatchEvent(new w.Event('input'));
    assert.match(w.document.getElementById('bkTitleHint').textContent, /영문 표기를 찾아/);
  }finally{ w.close(); }
});

test('통합(ux3): 예약 목록의 날짜·금액은 다른 화면과 같은 꼴이다', { skip: noJsdom }, () => {
  const w=boot();
  try{
    withTrip(w, `[{title:'D1',drive:'',note:'',mode:'car',spots:[]}]`);
    w.eval(`trip().bookings=[{id:'c1',type:'car',title:'렌트',price:80000,start:'2026-10-21',end:'2026-10-21',carPickupTime:'09:00',carReturnTime:'20:00',paidOn:'2026-10-10',track:false},
      {id:'h1',type:'hotel',title:'H',price:12.5,cur:'USD',start:'2026-10-21',end:'2026-10-23',track:false}]; openBookingList();`);
    const body=w.document.getElementById('bookingListBody').textContent;
    assert.match(body, /10\/21 \(수\) 09:00–20:00 · 당일/);
    assert.match(body, /결제 예정일 10\/10 \(토\)/);
    assert.match(body, /10\/21 \(수\) ~ 10\/23 \(금\)/);
    assert.match(body, /\$12\.50 ≈/);
    assert.doesNotMatch(body, /2026-10-21/);
    assert.equal(w.eval(`fmtMoney(100,'USD')`), '100', '정수 금액은 그대로');
  }finally{ w.close(); }
});

test('통합(ux3): 비용 삭제 확인은 묻는 말이고, 없는 체크박스를 가리키지 않으며 삭제가 위험해 보인다', { skip: noJsdom }, () => {
  const w=boot();
  try{
    withTrip(w, `[{mode:'car',startAt:'09:00',spots:[]}]`);
    const el=(id)=>w.document.getElementById(id);
    w.eval(`trip().costItems=[{id:'i1',title:'유심(eSIM)',kind:'OTHER',amount:9900,costBasis:'TOTAL'}]; openBookingModal('i1')`);
    el('bkDelBtn').click();
    assert.equal(el('costDeleteTitle').textContent, '유심(eSIM) 비용을 지울까요?');
    assert.equal(el('costDeleteSourceRow').hidden, true);
    assert.doesNotMatch(el('costDeleteNote').textContent, /선택하지 않으면/, '숨긴 체크박스를 가리키지 않는다');
    assert.ok(el('costDeleteConfirm').classList.contains('danger'));
    el('costDeleteCancel').click();
    w.eval(`trip().bookings=[{id:'b1',type:'hotel',title:'H',price:1,track:false}]; openBookingModal('b1')`);
    el('bkDelBtn').click();
    assert.match(el('costDeleteNote').textContent, /선택하지 않으면 비용 정보만 지워요/, '체크박스가 있을 때만 그 말을 한다');
  }finally{ w.close(); }
});

test('통합(ux3): 예약 찾기에서 자세히로 연 편집기를 닫으면 목록으로 돌아오고, 저장하면 목록이 바뀐다', { skip: noJsdom }, () => {
  const w=boot();
  try{
    withTrip(w, `[{mode:'car',startAt:'09:00',spots:[]}]`);
    const el=(id)=>w.document.getElementById(id);
    w.eval(`trip().bookings=[{id:'b1',type:'flight',title:'항공',price:300000,track:false}];`);
    el('resvMenuBtn').click();
    el('resvListBody').querySelector('.resvHead button').click();
    assert.ok(el('bookingModalBg').classList.contains('show'));
    assert.ok(el('resvListBg').classList.contains('show'), '목록은 닫지 않고 그 위에 편집기를 연다');
    el('bkCancel').click();
    assert.ok(!el('bookingModalBg').classList.contains('show'));
    assert.ok(el('resvListBg').classList.contains('show'), '닫으면 목록이 그대로 있다');
    el('resvListBody').querySelector('.resvHead button').click();
    el('bkConfirmation').value='PNR77'; el('bkSave').click();
    assert.match(el('resvListBody').textContent, /예약번호 PNR77/, '저장하면 열린 목록이 다시 그려진다');
  }finally{ w.close(); }
});


// ── ux3:paste ──
// 2026-10-03 3차 UX 검토 — 받은 일정 붙여넣기·가져오기·내보내기. 읽는 규칙은 test/intake.test.js가, 여기서는 배선을 본다.

/** 빈 칸에서 붙여넣기 → 미리보기까지. 좌표 조회는 가짜(결과 없음 또는 주어진 것) */
async function pastePreview(w, text, target, results = {}) {
  stubGeocode(w, results);
  w.eval('openPaste()');
  w.document.getElementById('pasteText').value = text;
  if (target) w.document.getElementById('pasteTarget').value = target;
  await w.eval('runPaste()');
  await w.eval('pvGeocodeAll()');
}
const lastTrip = (w) => JSON.parse(w.eval('JSON.stringify(store.trips[store.trips.length-1])'));
const activeTrip = (w) => JSON.parse(w.eval('JSON.stringify(trip())'));
const toastText = (w) => w.document.getElementById('toast').textContent;

test('ux3 붙여넣기: Day 칸이 있는 표 한 장은 날별로 보이고, 머리글이 없으면 한 날로 읽었다고 말한다', { skip: noJsdom }, async () => {
  const w = boot();
  try {
    await pastePreview(w, [
      '| Day | 시간 | 장소 |', '|---|---|---|',
      '| Day 1 | 10:00 | 센소지 |', '| Day 2 | 09:30 | 츠키지 장외시장 |', '| Day 3 | 10:00 | 메이지 신궁 |'
    ].join('\n'), 'new');
    assert.equal(w.document.querySelectorAll('#pvList .pvDay').length, 3, '사흘이 하루로 합쳐지지 않는다');
    assert.equal(w.document.getElementById('pvUndivided').hidden, true);
    w.document.getElementById('pvCancel').click();
    w.document.getElementById('pasteText').value = '- 센소지\n- 도쿄 스카이트리\n- 메이지 신궁';
    await w.eval('runPaste()');
    await w.eval('pvGeocodeAll()');
    const note = w.document.getElementById('pvUndivided');
    assert.equal(note.hidden, false);
    assert.match(note.textContent, /한 날로 읽었어요/);
  } finally { w.close(); }
});

test('ux3 붙여넣기: 빈 여행 채우기는 장소만 채우고 이름·기간·수단은 그대로 둔다', { skip: noJsdom }, async () => {
  const w = boot();
  try {
    w.eval(`const e=()=>({title:'',drive:'',note:'',mode:'transit',spots:[]});
      store.trips.push({id:'fk',name:'엄마랑 후쿠오카',start:'2026-11-20',days:[e(),e(),e()]}); store.activeId='fk';`);
    await pastePreview(w, '## 11월 20일(금) 하카타\n- 10:00 캐널시티 하카타 | 후쿠오카\n## 11월 21일\n- 다자이후 텐만구 | 후쿠오카', null);
    assert.equal(w.document.getElementById('pasteTarget').value, 'overwrite', '빈 여행에서 열면 채우기가 기본이다');
    assert.equal(w.document.getElementById('pvName').value, '엄마랑 후쿠오카', '이름 칸에 지금 여행 이름을 채운다');
    assert.equal(w.document.getElementById('pvStart').value, '2026-11-20');
    assert.equal(w.document.getElementById('pvModeWrap').hidden, true, '채우기는 수단을 묻지 않는다 — 그 여행의 것을 둔다');
    assert.match(w.document.getElementById('pvTargetNote').textContent, /장소만 채워요/);
    assert.equal(w.document.getElementById('pvRun').textContent, '이 여행에 채우기');
    w.eval('pvCommit()');
    const t = activeTrip(w);
    assert.equal(t.id, 'fk', '새 여행을 만들지 않는다');
    assert.equal(t.name, '엄마랑 후쿠오카', "'붙여넣은 여행'이 되지 않는다");
    assert.equal(t.start, '2026-11-20');
    assert.equal(t.days.length, 3, '3일이 2일로 줄지 않는다');
    assert.deepEqual(t.days.map(d => d.mode), ['transit', 'transit', 'transit'], '자차로 바뀌지 않는다');
    assert.deepEqual(t.days.map(d => d.spots.map(s => s.name)), [['캐널시티 하카타'], ['다자이후 텐만구'], []]);
    assert.equal(t.days[0].title, '하카타', '제목에 날짜가 한 번 더 들어가지 않는다');
    assert.ok(w.document.querySelector('#toast .toastAct'), '되돌릴 수 있다');
  } finally { w.close(); }
});

test('ux3 붙여넣기: 덮어쓰기는 몇 곳이 바뀌는지 먼저 말하고, 토스트로 되돌린다', { skip: noJsdom }, async () => {
  const w = boot();
  try {
    withTrip(w, `[{title:'',drive:'',note:'',mode:'car',spots:[{name:'A',lat:37.5,lng:127},{name:'B',lat:37.5,lng:127.01},{name:'C',lat:37.5,lng:127.02}]}]`);
    await pastePreview(w, '## Day 1\n- 성산일출봉 | 서귀포', 'overwrite');
    assert.match(w.document.getElementById('pvTargetNote').textContent, /일정 3곳을 지우고/);
    assert.equal(w.document.getElementById('pvRun').textContent, '일정 바꾸기');
    assert.equal(w.document.getElementById('pvMode').value, 'car', '지금 여행의 수단에서 시작한다');
    w.eval('pvCommit()');
    assert.deepEqual(activeTrip(w).days[0].spots.map(s => s.name), ['성산일출봉']);
    assert.equal(activeTrip(w).name, 'T', "이름이 '붙여넣은 여행'으로 바뀌지 않는다");
    const undo = w.document.querySelector('#toast .toastAct');
    assert.equal(undo.textContent, '되돌리기');
    undo.click();
    assert.deepEqual(activeTrip(w).days[0].spots.map(s => s.name), ['A', 'B', 'C']);
  } finally { w.close(); }
});

test('ux3 붙여넣기: 미리보기가 보여 준 링크는 장소의 예약 링크로 남는다', { skip: noJsdom }, async () => {
  const w = boot();
  try {
    await pastePreview(w, '## Day 1\n- 15:00 [사려니숲길](https://www.visitjeju.net/kr/detail/view?contentsid=CONT_1) | 제주', 'new',
      { '사려니숲길': [{ name: '사려니숲길', addr: '제주', city: '제주', lat: 33.4, lng: 126.6, kakaoId: '8137012' }] });
    assert.ok(w.document.querySelector('#pvList').textContent.includes('링크 1개'));
    w.eval('pvCommit()');
    const spot = lastTrip(w).days[0].spots[0];
    assert.equal(spot.bookUrl, 'https://www.visitjeju.net/kr/detail/view?contentsid=CONT_1');
    assert.equal(spot.kakaoId, '8137012', '찾은 장소의 신원도 떨어뜨리지 않는다');
  } finally { w.close(); }
});

test('ux3 붙여넣기: 새 여행의 수단은 새 여행 창과 같은 기본값(대중교통)이고 고를 수 있다', { skip: noJsdom }, async () => {
  const w = boot();
  try {
    await pastePreview(w, '## Day 1\n- 센소지 | 도쿄\n## Day 2\n- 메이지 신궁 | 도쿄', 'new');
    assert.equal(w.document.getElementById('pvMode').value, 'transit');
    assert.equal(w.document.getElementById('pvModeWrap').hidden, false);
    w.eval('pvCommit()');
    assert.deepEqual(lastTrip(w).days.map(d => d.mode), ['transit', 'transit']);
    await pastePreview(w, '## Day 1\n- 성산일출봉 | 제주', 'new');
    w.document.getElementById('pvMode').value = 'car';
    w.eval('pvCommit()');
    assert.deepEqual(lastTrip(w).days.map(d => d.mode), ['car']);
  } finally { w.close(); }
});

test('ux3 여행 삭제: 마지막 여행을 지우면 빈 새 여행 대신 처음 화면이 뜨고, 되돌리면 걷힌다', { skip: noJsdom }, async () => {
  const w = boot();
  try {
    w.eval(`dismissOnboarding(); store.trips=[{id:'only',name:'하나뿐',start:'2026-11-01',days:[{title:'',drive:'',note:'',spots:[]}]}]; store.activeId='only'; window.confirm=()=>true;`);
    assert.equal(w.eval(`deleteTrip('only')`), true);
    assert.equal(w.document.getElementById('onboarding').hidden, false, '처음 화면으로 간다');
    assert.equal(w.eval('store.trips.length'), 1);
    assert.equal(w.eval('isSampleTrip(store.trips[0])'), true, "말없이 만든 '새 여행'이 아니라 첫 방문과 같은 샘플이다");
    assert.equal(w.eval("onboardingInert.has(document.getElementById('toast'))"), false, '처음 화면 위에서도 실행취소를 누를 수 있다 — 토스트는 막지 않는다');
    w.document.querySelector('#toast .toastAct').click();
    assert.deepEqual(JSON.parse(w.eval('JSON.stringify(store.trips.map(t=>t.id))')), ['only']);
    assert.equal(w.document.getElementById('onboarding').hidden, true);
  } finally { w.close(); }
});

test('ux3 붙여넣기: 일정이 아닌 글은 미리보기로 넘기지 않고, 담을 곳이 없으면 만들기를 끈다', { skip: noJsdom }, async () => {
  const w = boot();
  try {
    stubGeocode(w, {});
    const before = w.eval('store.trips.length');
    w.eval('openPaste()');
    w.document.getElementById('pasteText').value = '안녕하세요! 무엇을 도와드릴까요? 😊';
    await w.eval('runPaste()');
    assert.equal(w.document.getElementById('pastePvBg').classList.contains('show'), false, '빈 미리보기로 넘어가지 않는다');
    assert.equal(w.document.getElementById('pasteModalBg').classList.contains('show'), true, '입력 칸에 머문다');
    assert.match(w.document.getElementById('pasteErr').textContent, /한 줄에 하나씩/);
    assert.equal(w.eval('store.trips.length'), before);
    // 장소가 아니어 보이는 줄뿐이면 미리보기는 뜨되, 고르기 전에는 빈 여행을 만들 수 없다
    w.document.getElementById('pasteText').value = '- 점심 식사\n- 체크아웃';
    await w.eval('runPaste()');
    await w.eval('pvGeocodeAll()');
    assert.equal(w.document.getElementById('pvRun').disabled, true);
    assert.match(w.document.getElementById('pvSummary').textContent, /담을 장소가 없어요/);
  } finally { w.close(); }
});

test('ux3 붙여넣기: 찾기 전에는 못 찾았다고 하지 않고 몇 곳째인지 말한다', { skip: noJsdom }, async () => {
  const w = boot();
  try {
    w.eval('geocodeCandidates=()=>new Promise(()=>{})');   // 끝나지 않는 검색
    w.eval('openPaste()');
    w.document.getElementById('pasteText').value = '- 센소지 | 도쿄\n- 메이지 신궁 | 도쿄';
    await w.eval('runPaste()');
    const s = w.document.getElementById('pvSummary').textContent;
    assert.match(s, /위치 찾는 중 \(0\/2\)/);
    assert.ok(!/못 찾음/.test(s), '아직 찾는 중인 곳을 실패로 세지 않는다');
    stubGeocode(w, { '센소지': [{ name: '센소지', addr: '도쿄', city: '도쿄', lat: 35.71, lng: 139.79 }] });
    w.eval("pv.rows.forEach(r=>{ r.geo={state:'idle',cands:[],pick:null}; })");
    await w.eval('pvGeocodeAll()');
    assert.match(w.document.getElementById('pvSummary').textContent, /위치 못 찾음 1곳/);
  } finally { w.close(); }
});

test('ux3 붙여넣기: 찾은 장소의 이름을 칩에 보인다 — 엉뚱한 가게를 집으면 보이게', { skip: noJsdom }, async () => {
  const w = boot();
  try {
    await pastePreview(w, '- 쿠로몬 시장', 'new',
      { '쿠로몬 시장': [{ name: 'Izumisano Gyokyo Aozora Market', addr: '오사카부', city: '이즈미사노', lat: 34.4, lng: 135.3 }] });
    const chip = w.document.querySelector('#pvList .pvChip.ok');
    assert.match(chip.title, /Izumisano Gyokyo Aozora Market · 이즈미사노/);
    assert.ok(chip.textContent.startsWith('📍 Izumisano'));
  } finally { w.close(); }
});

test('ux3 붙여넣기: 담지 않은 줄의 메모에 마크다운이 날것으로 남지 않는다', { skip: noJsdom }, async () => {
  const w = boot();
  try {
    await pastePreview(w, '안녕하세요! 일정이에요 😊\n\n---\n\n### Day 1: 도쿄 도착\n- **오전:** 나리타 공항 도착 → 우에노 이동\n- 센소지', 'new');
    w.eval('pvCommit()');
    const note = lastTrip(w).days[0].note;
    assert.ok(note.includes('· 오전: 나리타 공항 도착 → 우에노 이동'));
    assert.ok(!/\*\*|---|안녕하세요/.test(note), '인사말·구분선·굵은 글씨가 메모에 없다');
  } finally { w.close(); }
});

test('ux3 붙여넣기: 글의 날짜가 건너뛰면 빈 날을 넣을지 고르고, 기본은 글의 날짜대로다', { skip: noJsdom }, async () => {
  const w = boot();
  try {
    const text = '# 부산 1박 2일\n## 11월 7일(토) 해운대\n- 해운대해수욕장 | 부산\n## 11월 9일(월) 남포동\n- 감천문화마을 | 부산';
    w.eval("TC_INTAKE.parseItinerary=((f)=>(t,o)=>f(t,Object.assign({},o,{year:2026})))(TC_INTAKE.parseItinerary);");
    await pastePreview(w, text, 'new');
    assert.equal(w.document.getElementById('pvLayout').hidden, false, '고를 길이 보인다');
    assert.match(w.document.getElementById('pvLayoutText').textContent, /11\/8/);
    assert.match(w.document.querySelector('#pvList .pvGapDay').textContent, /Day 2 · 11\/8 .* 빈 날/);
    assert.ok(![...w.document.querySelectorAll('.pvDay')].some(e => e.textContent.includes('⚠️')), '날짜대로 두면 어긋남이 없다');
    w.eval('pvCommit()');
    const t = lastTrip(w);
    assert.deepEqual(t.days.map(d => d.spots.map(s => s.name)), [['해운대해수욕장'], [], ['감천문화마을']]);
    assert.equal(t.days[2].title, '남포동');
    // 순서대로 두기를 고르면 예전처럼 이어 붙인다
    await pastePreview(w, text, 'new');
    const keep = w.document.querySelector('#pvLayout input[value="keep"]');
    keep.checked = true; keep.dispatchEvent(new w.Event('change'));
    w.eval('pvCommit()');
    assert.equal(lastTrip(w).days.length, 2);
  } finally { w.close(); }
});

test('ux3 붙여넣기: 미리보기에서 물러나도, 창을 닫았다 열어도 붙여넣은 글이 남는다', { skip: noJsdom }, async () => {
  const w = boot();
  try {
    const text = '## Day 1\n- 센소지 | 도쿄';
    await pastePreview(w, text, 'new');
    w.document.getElementById('pvCancel').click();
    assert.equal(w.document.getElementById('pastePvBg').classList.contains('show'), false);
    assert.equal(w.document.getElementById('pasteModalBg').classList.contains('show'), true, '입력 칸으로 돌아간다');
    assert.equal(w.document.getElementById('pasteText').value, text);
    w.document.getElementById('pasteCancel').click();
    w.eval('openPaste()');
    assert.equal(w.document.getElementById('pasteText').value, text, '다시 열어도 칸이 비지 않는다');
    // 복사가 막혀도 써 둔 글을 프롬프트로 덮지 않는다
    w.eval("Object.defineProperty(navigator,'clipboard',{value:{writeText:async()=>{throw new Error('denied');}},configurable:true});");
    w.document.getElementById('aiPromptCopy').click();
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(w.document.getElementById('pasteText').value, text);
    // 저장하면 비운다
    await w.eval('runPaste()');
    w.eval('pvCommit()');
    w.eval('openPaste()');
    assert.equal(w.document.getElementById('pasteText').value, '');
  } finally { w.close(); }
});

test('ux3 붙여넣기: 날짜 없는 글은 오늘로 잡힌다고 말하고, 이름은 글의 도시로 제안하며 겹치면 번호를 붙인다', { skip: noJsdom }, async () => {
  const w = boot();
  try {
    w.eval(`store.trips.push({id:'kt',name:'교토 여행',start:'2026-11-01',days:[{title:'',drive:'',note:'',spots:[]}]});`);
    await pastePreview(w, '- 기요미즈데라 | 교토\n- 니시키 시장 | 교토', 'new');
    assert.match(w.document.getElementById('pvStartWarn').textContent, /오늘.*부터로 잡아요/);
    assert.equal(w.document.getElementById('pvName').value, '교토 여행');
    w.eval('pvCommit()');
    assert.equal(lastTrip(w).name, '교토 여행 (2)', '같은 이름이 둘 생기지 않는다');
    assert.match(toastText(w), /시작일은 오늘로 잡았어요/);
    // 사람이 직접 쓴 이름은 그대로 둔다
    await pastePreview(w, '- 기요미즈데라 | 교토', 'new');
    const name = w.document.getElementById('pvName');
    name.value = '교토 여행'; name.dispatchEvent(new w.Event('input'));
    w.eval('pvCommit()');
    assert.equal(lastTrip(w).name, '교토 여행');
  } finally { w.close(); }
});

test('ux3 가져오기·내보내기: 실패하면 이유를 말하고, 다시 가져오면 (가져옴)이 붙고, 내보내면 알린다', { skip: noJsdom }, async () => {
  const w = boot();
  try {
    const importText = async (text) => {
      const input = w.document.getElementById('importFile');
      const file = new w.File([text], 'trip.json', { type: 'application/json' });
      Object.defineProperty(input, 'files', { value: [file], configurable: true });
      const before = toastText(w), tripsBefore = w.eval('store.trips.length');
      input.dispatchEvent(new w.Event('change'));
      // 파일 읽기가 끝나 토스트가 바뀔 때까지 기다린다 — 고정 30ms는 컴퓨터가 바쁘면 모자라 간헐로 실패했다(2026-10-05, 변경 전 커밋에서도 재현)
      for (let i = 0; i < 300 && toastText(w) === before && w.eval('store.trips.length') === tripsBefore; i++) await new Promise((r) => setTimeout(r, 10));
    };
    await importText('{ 깨진');
    assert.match(toastText(w), /가져오지 못했어요 — JSON 형식이 올바르지 않아요/);
    const file = JSON.stringify({ id: 'x', name: '가져온 여행', start: '2027-01-01', days: [{ title: '', spots: [{ name: '장소', city: '도시' }] }] });
    await importText(file);
    await importText(file);
    const names = JSON.parse(w.eval('JSON.stringify(store.trips.map(t=>t.name))'));
    assert.ok(names.includes('가져온 여행') && names.includes('가져온 여행 (가져옴)'));
    assert.match(toastText(w), /가져온 여행 \(가져옴\)/);
    w.eval("URL.createObjectURL=()=>'blob:x'; HTMLAnchorElement.prototype.click=function(){ window.__dl=this.download; };");
    w.document.getElementById('exportBtn').click();
    assert.equal(w.eval('window.__dl'), '가져온_여행_(가져옴).json');
    assert.match(toastText(w), /파일로 저장했어요/);
  } finally { w.close(); }
});

test('ux3 이미지 내보내기: 제목 없는 날에 가운뎃점만 남지 않는다', { skip: noJsdom }, () => {
  const w = boot();
  try {
    withTrip(w, `[{title:'도착',drive:'',note:'',spots:[]},{title:'',drive:'',note:'',spots:[]}]`);
    const card = w.eval('buildTripCard()');
    const heads = [...card.querySelectorAll('div[style*="font-size:13.5px"]')].map(e => e.firstChild.textContent);
    assert.deepEqual(heads, ['Day 1 · 도착 ', 'Day 2 ']);
  } finally { w.close(); }
});

test('ux3 여행 삭제: 목록에서 마지막 여행을 지워도, 마지막 공유 여행에서 나가도 처음 화면이다', { skip: noJsdom }, async () => {
  const w = boot();
  try {
    w.eval(`dismissOnboarding(); store.trips=[{id:'only',name:'하나뿐',start:'2026-11-01',days:[{title:'',drive:'',note:'',spots:[]}]}]; store.activeId='only'; window.confirm=()=>true;`);
    w.eval('openTripList()');
    w.eval(`removeTrip('only')`);
    assert.equal(w.document.getElementById('onboarding').hidden, false);
    assert.equal(w.document.getElementById('tripListBg').classList.contains('show'), false, '처음 화면 뒤에 여행 목록이 열린 채 남지 않는다');
  } finally { w.close(); }

  const w2 = boot();
  try {
    w2.sb = { rpc: async () => ({ data: true, error: null }) };
    w2.eval(`dismissOnboarding(); store.trips=[{id:'shared',name:'같이 가는 여행',start:'2026-11-01',days:[{title:'',drive:'',note:'',spots:[]}]}]; store.activeId='shared';
      sb=window.sb; TC_API.rpc=window.sb.rpc; user={id:'u2'}; tripRoles={shared:{role:'EDITOR',count:2,owner:false}}; window.confirm=()=>true;`);
    assert.equal(w2.eval(`deleteTrip('shared')`), true);
    await new Promise(r => setTimeout(r, 20));
    assert.equal(w2.eval('isSampleTrip(store.trips[0])'), true, "말없이 만든 '새 여행'(자차 기본)이 아니다");
    assert.equal(w2.document.getElementById('onboarding').hidden, false, '처음 화면으로 간다');
  } finally { w2.close(); }
});

test('ux3 붙여넣기(검토): 찾는 도중 다시 찾기가 시작돼도 그 줄이 \'찾는 중\'에 갇히지 않는다', { skip: noJsdom }, async () => {
  const w = boot();
  try {
    // 첫 검색은 끝나지 않는다 — 그 사이 다른 줄을 고르면(체크박스·이름 고치기) 새 검색이 시작된다
    w.eval('geocodeCandidates=()=>new Promise(()=>{})');
    w.eval('openPaste()');
    w.document.getElementById('pasteText').value = '- 센소지 | 도쿄\n- 메이지 신궁 | 도쿄';
    w.document.getElementById('pasteTarget').value = 'new';
    await w.eval('runPaste()');
    assert.equal(w.eval('pv.rows[0].geo.state'), 'searching');
    stubGeocode(w, { '센소지': [{ name: '센소지', addr: '도쿄', city: '도쿄', lat: 35.71, lng: 139.79 }] });
    await w.eval('pvGeocodeAll()');
    assert.equal(w.eval('pv.rows[0].geo.state'), 'done', '앞선 검색이 버려진 줄도 다시 찾는다');
    assert.ok(!/찾는 중/.test(w.document.getElementById('pvSummary').textContent), '요약이 영영 찾는 중이라고 하지 않는다');
  } finally { w.close(); }
});

test('ux3 붙여넣기(검토): 수단을 적지 않은 여행에 이어 붙이면 그 여행이 실제로 쓰는 수단(자차)에서 시작한다', { skip: noJsdom }, async () => {
  const w = boot();
  try {
    // 일자에 mode가 없으면 화면·계산은 자차다(dayModeOf) — 미리보기가 대중교통을 내밀면 이어 붙인 날만 수단이 바뀐다
    withTrip(w, `[{title:'',drive:'',note:'',spots:[{name:'A',lat:37.5,lng:127}]}]`);
    await pastePreview(w, '## Day 1\n- 성산일출봉 | 서귀포', 'append');
    assert.equal(w.document.getElementById('pvMode').value, 'car');
    w.eval('pvCommit()');
    assert.equal(activeTrip(w).days[1].mode, 'car');
  } finally { w.close(); }
});

// ── ux3:share ──
// 공유·읽기 전용·초대·처음 화면·샘플 (2026-10-03 UX 검토 3차)

/** #v= 링크로 처음 여는 기기. boot의 LZString 대역은 항등이라 주소에 실린 따옴표가 퍼센트 인코딩된 채 남는다 —
 *  실제 LZString처럼 주소에 안전한 글자로 바꾸고 되돌리는 대역으로 같은 부팅을 한다(나머지는 boot와 같다). */
function bootSharedLink(trip, storage = {}) {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8').replace(/<script\b[\s\S]*?<\/script>/gi, '');
  const dom = new JSDOM(html, { url: 'http://localhost/#v=' + encodeURIComponent(JSON.stringify(trip)), runScripts: 'dangerously', pretendToBeVisual: true });
  const { window } = dom;
  for (const [k, v] of Object.entries(storage)) window.localStorage.setItem(k, v);
  window.fetch = () => Promise.reject(new Error('no-net'));
  window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  window.HTMLDialogElement.prototype.close = function () { this.open = false; };
  window.TextEncoder = TextEncoder;
  window.LZString = { compressToEncodedURIComponent: (x) => encodeURIComponent(x), decompressFromEncodedURIComponent: (x) => decodeURIComponent(x) };
  for (const file of ['lib.js', 'sync.js', 'routing.js', 'price.js', 'j-copy.js', 'adaptive.js', 'intake.js', 'photo.js', 'collab.js', 'stories.js', 'api.js', 'auth.js', 'app.js']) {
    const s = window.document.createElement('script');
    s.textContent = fs.readFileSync(path.join(root, file), 'utf8');
    window.document.body.appendChild(s);
  }
  const boom = async () => { throw new Error('테스트에서 실제 네트워크 호출'); };
  window.TC_API.configure({ fetchImpl: boom });
  window.TC_AUTH.configure({ fetchImpl: boom });
  return window;
}
const SHARED_TRIP = { id: 'friend1', name: '오사카 우정여행', start: '2026-11-01',
  days: [{ title: '도톤보리', spots: [{ name: '도톤보리', city: '오사카', lat: 34.6687, lng: 135.5013 }, { name: '구로몬 시장', city: '오사카', lat: 34.6655, lng: 135.5066 }] }] };
const savedTrips = (w) => JSON.parse(w.localStorage.getItem('tripcanvas_v1')).trips;

test('ux3 공유: 공유·초대 링크로 처음 온 사람에게 처음 화면을 덮지 않는다', { skip: noJsdom }, async () => {
  const shared = bootSharedLink(SHARED_TRIP);
  try {
    assert.equal(shared.document.getElementById('onboarding').hidden, true, '공유받은 여행이 먼저 보인다');
    assert.equal(shared.eval('viewMode && viewMode.name'), '오사카 우정여행');
    assert.equal(shared.document.getElementById('roBar').style.display, 'flex');
  } finally { shared.close(); }
  const invited = boot('http://localhost/#join=' + 'T'.repeat(32));
  try {
    assert.equal(invited.document.getElementById('onboarding').hidden, true, '초대 창이 먼저 보인다');
    await new Promise((r) => setTimeout(r, 0));
    assert.ok(invited.document.getElementById('joinModalBg').classList.contains('show'));
  } finally { invited.close(); }
  const plain = boot();
  try { assert.equal(plain.document.getElementById('onboarding').hidden, false, '그냥 처음 온 사람에게는 그대로 뜬다'); }
  finally { plain.close(); }
});

test('ux3 공유: 읽기 전용 보기 중 새 여행을 만들면 보기를 끝내고 실제로 저장한다(유령 여행 없음)', { skip: noJsdom }, () => {
  const w = bootSharedLink(SHARED_TRIP);
  try {
    w.eval('openNewTrip()');
    w.document.getElementById('ntName').value = '부산 여행';
    w.document.getElementById('ntRun').click();
    assert.equal(w.eval('viewMode'), null, '보기를 끝냈다');
    assert.equal(w.eval('trip().name'), '부산 여행', '화면이 새 여행으로 바뀐다');
    assert.ok(savedTrips(w).some((t) => t.name === '부산 여행'), '말한 대로 저장소에 있다');
    assert.ok(!w.document.body.classList.contains('readonly'));
    assert.equal(w.document.getElementById('roBar').style.display, 'none');
    assert.equal(w.location.hash, '', '새로고침해도 다시 읽기 전용으로 돌아가지 않는다');
    assert.ok(!savedTrips(w).some((t) => t.name.startsWith('오사카')), '받은 사본은 저장하지 않았다');
  } finally { w.close(); }
});

test('ux3 공유: 읽기 전용 보기 중 붙여넣은 새 여행도 저장되고, 이어붙이기·덮어쓰기는 고를 수 없다', { skip: noJsdom }, async () => {
  const w = bootSharedLink(SHARED_TRIP);
  try {
    stubGeocode(w, {});
    w.document.getElementById('pasteMenuBtn').click();
    const sel = w.document.getElementById('pasteTarget');
    assert.equal(sel.value, 'new');
    assert.ok(sel.querySelector('option[value="append"]').disabled && sel.querySelector('option[value="overwrite"]').disabled);
    w.document.getElementById('pasteText').value = '[day1] 부산 당일\n- 해운대 해수욕장';
    await w.eval('runPaste()');
    w.document.getElementById('pvName').value = '부산 당일';
    w.eval('pvCommit()');
    assert.equal(w.eval('viewMode'), null);
    assert.equal(w.eval('trip().name'), '부산 당일');
    assert.ok(savedTrips(w).some((t) => t.name === '부산 당일'), '"초안 생성 완료"라고 한 것이 저장소에 있다');
  } finally { w.close(); }
});

test('ux3 공유: 읽기 전용 보기는 띠의 닫기나 여행 목록으로 빠져나간다 — 복사하지 않아도 된다', { skip: noJsdom }, () => {
  const w = bootSharedLink(SHARED_TRIP);
  try {
    const before = savedTrips(w).length;
    w.document.getElementById('roClose').click();
    assert.equal(w.eval('viewMode'), null);
    assert.equal(w.eval('trip().id'), w.eval('store.activeId'), '내 여행으로 돌아왔다');
    assert.equal(w.location.hash, '');
    assert.equal(savedTrips(w).length, before, '아무것도 복사하지 않는다');
  } finally { w.close(); }

  const v = bootSharedLink(SHARED_TRIP);
  try {
    v.document.getElementById('tripPickerBtn').click();
    assert.ok(v.document.getElementById('tripListBg').classList.contains('show'), '피커가 거절하지 않고 내 여행 목록을 연다');
    assert.match(v.document.getElementById('tripListHint').textContent, /보기를 닫고/);
    assert.equal(v.document.querySelectorAll('#tripListBody .tripRow.active').length, 0, '보고 있는 것은 목록의 여행이 아니다');
    assert.equal(v.document.querySelectorAll('#tripListBody .tripRow .iconb').length, 0, '보기 중에는 지우는 버튼이 없다(저장되지 않는다)');
    v.eval('switchTrip(store.activeId)');
    assert.equal(v.eval('viewMode'), null, '지금 활성인 여행을 골라도 보기를 닫고 그리로 간다');
    assert.equal(v.document.getElementById('tripListBg').classList.contains('show'), false);
  } finally { v.close(); }
});

test('ux3 공유: 받는 쪽 띠는 언제 만든 사본인지 한 줄로 말하고, 저장한 사본은 사본이라고 남는다', { skip: noJsdom }, async () => {
  // 확실한 과거로 고정한다 — '오늘 11:00'은 UTC로 도는 CI에서 아직 미래라 앱이 믿을 수 없는 시각으로 걸렀다
  const madeAt = new Date(2026, 8, 3, 11, 0).toISOString();   // 받는 기기의 9월 3일 11:00
  const w = bootSharedLink(Object.assign({}, SHARED_TRIP, { sharedAt: madeAt }));
  try {
    assert.match(w.document.getElementById('roText').textContent, /9월 3일 11:00에 만든 사본이에요 — 이후 바뀐 내용은 안 보여요 · 같이 고치려면 초대를 받으세요/);
    assert.ok(w.document.getElementById('saveStateBar').classList.contains('srOnlyBar'), '저장 상태 줄이 같은 말을 또 하지 않는다');
    w.document.getElementById('roSave').click();
    const saved = savedTrips(w).find((t) => t.name.startsWith('오사카'));
    assert.equal(saved.name, '오사카 우정여행 (사본)', '원본과 같은 이름으로 들어가지 않는다');
    assert.equal(saved.sharedAt, undefined, '링크의 정보는 내 여행에 남기지 않는다');
    assert.notEqual(saved.id, 'friend1');
    assert.match(w.document.getElementById('toast').textContent, /사본으로 저장했어요 — 원본과는 따로/);
  } finally { w.close(); }

  const old = bootSharedLink(SHARED_TRIP);   // 시각이 없던 예전 링크 — 시각을 지어내지 않는다
  try { assert.match(old.document.getElementById('roText').textContent, /^링크를 만든 순간의 사본이에요/); }
  finally { old.close(); }
  const future = bootSharedLink(Object.assign({}, SHARED_TRIP, { sharedAt: '2099-01-01T00:00:00.000Z' }));
  try { assert.match(future.document.getElementById('roText').textContent, /^링크를 만든 순간의 사본이에요/, '믿을 수 없는 시각은 말하지 않는다'); }
  finally { future.close(); }

  // 보내는 쪽: 링크에 만든 시각이 실린다
  const s = boot();
  try {
    Object.defineProperty(s.navigator, 'clipboard', { configurable: true, value: { writeText: async (v) => { s.__copied = v; } } });
    s.document.getElementById('shareBtn').click();
    await new Promise((r) => setTimeout(r, 0));
    const payload = JSON.parse(s.__copied.split('#v=')[1]);   // boot의 LZString은 항등이다
    assert.ok(Math.abs(Date.parse(payload.sharedAt) - Date.now()) < 60000, '지금 만든 시각');
    assert.equal(s.eval('trip().sharedAt'), undefined, '내 여행 문서에는 쓰지 않는다');
  } finally { s.close(); }
});

test('ux3 공유: 받은 사본을 다시 공유하면 토스트가 거절로 끝나는 버튼 대신 갈 길을 말하고, 원래 시각을 지킨다', { skip: noJsdom }, async () => {
  const madeAt = new Date(2026, 8, 3, 11, 0).toISOString();   // 확실한 과거 — 실행 시각·시간대에 기대지 않는다
  const w = bootSharedLink(Object.assign({}, SHARED_TRIP, { sharedAt: madeAt }));
  try {
    Object.defineProperty(w.navigator, 'clipboard', { configurable: true, value: { writeText: async (v) => { w.__copied = v; } } });
    w.document.getElementById('shareBtn').click();
    await new Promise((r) => setTimeout(r, 0));
    const toastEl = w.document.getElementById('toast');
    assert.match(toastEl.textContent, /편집하려면 이 여행 주인에게 초대를 요청하세요/);
    assert.equal(toastEl.querySelector('.toastAct'), null, '누르면 거절로 끝나는 "같이 고치려면"이 없다');
    const payload = JSON.parse(decodeURIComponent(w.__copied.split('#v=')[1]));
    assert.equal(payload.sharedAt, madeAt, '옛 일정이 새것처럼 보이지 않게 원래 시각을 그대로 싣는다');
    w.eval('openMembers()');
    assert.match(toastEl.textContent, /주인에게 초대를 요청하세요/);
    assert.ok(!w.document.getElementById('authModalBg').classList.contains('show'));
  } finally { w.close(); }
});

test('ux3 공유: 고칠 수 없는 여행의 ⋮에는 장소 정보만 있고, 날짜 줄은 버튼이 아니며, 남의 일정을 "내 일정"이라 하지 않는다', { skip: noJsdom }, () => {
  const w = boot();
  try {
    withTrip(w, `[{title:'D1',drive:'',note:'',spots:[{name:'A',city:'오사카',lat:34.66,lng:135.5}]}]`);
    w.eval('render()');
    const labels = () => [...w.document.querySelectorAll('.dayCard .spot .actionMenuPanel button')].map((b) => b.textContent.trim());
    assert.ok(labels().length > 1, '내 여행에서는 편집 도구가 다 있다');
    w.eval('viewMode=trip(); render()');
    assert.deepEqual(labels(), ['ⓘ 장소 정보']);
    assert.equal(w.document.querySelectorAll('.dayCard .dayHead .actionMenu').length, 0, '일자 ⋮(편집·복사·삭제)도 없다');
    const date = w.document.querySelector('.dayCard .dayHead .date');
    assert.ok(!date.hasAttribute('onclick') && date.getAttribute('role') !== 'button', '날짜 줄은 누르는 곳이 아니다');
    w.eval('openSavedPlace(0,0)');
    assert.match(w.document.querySelector('#placeDetails .placeOwn h3').textContent, /^이 여행의 일정 · Day 1/);
  } finally { w.close(); }
});

test('ux3 초대: 쓸 수 없는 초대는 제목부터 그렇게 말하고, 권한 줄을 보이지 않는다', { skip: noJsdom }, async () => {
  const w = boot();
  try {
    w.sb = { rpc: async () => ({ data: [{ valid: false, reason: 'EXPIRED', trip_name: '오사카 우정여행', start_date: '2026-11-01', day_count: 3, role: 'EDITOR' }], error: null }) };
    w.eval('TC_API.rpc=window.sb.rpc; user=null;');
    await w.eval(`startJoin('${'X'.repeat(24)}')`);
    const el = (id) => w.document.getElementById(id);
    assert.equal(el('joinTitle').textContent, '초대 링크를 쓸 수 없어요');
    assert.doesNotMatch(el('joinTripMeta').textContent, /권한/, '만료된 초대에 "편집 권한으로 참여"를 보이지 않는다');
    assert.match(el('joinHint').textContent, /만료/);
    assert.ok(el('joinHint').classList.contains('joinProblem'), '이유는 눈에 띄게');
    assert.equal(el('joinAccept').style.display, 'none');
    assert.equal(el('joinRetry').hidden, true, '만료는 다시 해도 같다');
    assert.equal(el('joinOpenApp').hidden, true);
  } finally { w.close(); }
});

test('ux3 초대: 미리보기를 못 받아 오면 다시 시도할 수 있다', { skip: noJsdom }, async () => {
  const w = boot();
  try {
    let calls = 0;
    w.sb = { rpc: async () => { calls++; if (calls === 1) throw new Error('offline'); return { data: [{ valid: true, reason: 'OK', trip_name: '오사카 우정여행', start_date: '2026-11-01', day_count: 3, role: 'EDITOR', already_member: false }], error: null }; } };
    w.eval('TC_API.rpc=window.sb.rpc; user=null;');
    await w.eval(`startJoin('${'X'.repeat(24)}')`);
    const el = (id) => w.document.getElementById(id);
    assert.equal(el('joinTitle').textContent, '초대를 확인하지 못했어요');
    assert.equal(el('joinRetry').hidden, false);
    el('joinRetry').click();
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(calls, 2);
    assert.equal(el('joinTitle').textContent, '여행에 초대받았어요');
    assert.equal(el('joinRetry').hidden, true);
    assert.match(el('joinTripMeta').textContent, /편집 권한으로 참여/);
  } finally { w.close(); }
});

test('ux3 초대: 끝에 붙은 꼬리는 떼고 읽고, 그래도 못 읽는 링크는 서버에 묻지 않고 같은 창으로 알린다', { skip: noJsdom }, async () => {
  const token = 'T'.repeat(32);
  for (const tail of ['.', '&utm=kakao', '%E3%80%82', ')']) {
    const w = boot('http://localhost/#join=' + token + tail);
    try { assert.equal(w.eval('pendingJoinToken'), token, tail); } finally { w.close(); }
  }
  const w = boot('http://localhost/#join=abc');
  try {
    let calls = 0;
    w.sb = { rpc: async () => { calls++; return { data: [], error: null }; } };
    w.eval('TC_API.rpc=window.sb.rpc;');
    await new Promise((r) => setTimeout(r, 0));
    assert.ok(w.document.getElementById('joinModalBg').classList.contains('show'), '아무 반응 없이 무시하지 않는다');
    assert.equal(w.document.getElementById('joinTitle').textContent, '초대 링크를 쓸 수 없어요');
    assert.match(w.document.getElementById('joinHint').textContent, /올바르지 않아요/);
    assert.equal(w.document.getElementById('joinCard').hidden, true, '이름도 모르는 실패에 빈 카드를 두지 않는다');
    assert.equal(calls, 0, '형식이 틀린 토큰은 서버에 보내지 않는다');
    w.document.getElementById('joinCancel').click();
    assert.equal(w.location.hash, '');
  } finally { w.close(); }
});

test('ux3 초대: 로그인 창은 어느 여행에 참여하려는지 말하고, 앱 버튼은 iOS에서 쓸 수 있는 초대일 때만 선다', { skip: noJsdom }, async () => {
  const preview = { valid: true, reason: 'OK', trip_name: '오사카 우정여행', start_date: '2026-11-01', day_count: 3, role: 'EDITOR', already_member: false };
  const w = boot();
  try {
    w.sb = { rpc: async () => ({ data: [preview], error: null }) };
    w.eval('TC_API.rpc=window.sb.rpc; user=null;');
    await w.eval(`startJoin('${'X'.repeat(24)}')`);
    assert.equal(w.document.getElementById('joinOpenApp').hidden, true, '데스크톱에서는 앱으로 열 수 없다');
    assert.equal(w.document.getElementById('joinCancel').textContent, '닫기', '토큰을 지우는 버튼을 "나중에"라 부르지 않는다');
    w.document.getElementById('joinAccept').click();
    const reason = w.document.getElementById('authReason');
    assert.equal(reason.hidden, false);
    assert.match(reason.textContent, /"오사카 우정여행"에 참여하려면 로그인해 주세요/);
    assert.ok(w.document.getElementById('joinModalBg').classList.contains('show'), '초대 창은 그 아래에 그대로 있다');
  } finally { w.close(); }

  const ios = boot();
  try {
    Object.defineProperty(ios.navigator, 'userAgent', { configurable: true, value: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)' });
    ios.sb = { rpc: async () => ({ data: [preview], error: null }) };
    ios.eval('TC_API.rpc=window.sb.rpc; user=null;');
    await ios.eval(`startJoin('${'X'.repeat(24)}')`);
    const app = ios.document.getElementById('joinOpenApp');
    assert.equal(app.hidden, false);
    assert.equal(app.getAttribute('href'), 'tripcanvas://join/' + 'X'.repeat(24));
    ios.sb.rpc = async () => ({ data: [{ valid: false, reason: 'REVOKED', trip_name: '오사카 우정여행' }], error: null });
    ios.eval('TC_API.rpc=window.sb.rpc;');
    await ios.eval(`startJoin('${'Y'.repeat(24)}')`);
    assert.equal(app.hidden, true, '쓸 수 없는 초대를 앱으로 열라고 하지 않는다');
  } finally { ios.close(); }
});

test('ux3 처음 화면: 포커스는 제목에서 시작한다(터치로 들어와도 주 버튼에 링이 그려지지 않게)', { skip: noJsdom }, () => {
  const w = boot();
  try {
    assert.equal(w.document.getElementById('onboarding').hidden, false);
    assert.equal(w.document.activeElement.id, 'onboardingTitle');
  } finally { w.close(); }
});

test('ux3 처음 화면: "샘플 먼저 둘러보기"는 샘플로 간다 — 지웠으면 다시 심는다', { skip: noJsdom }, () => {
  const w = boot();
  try {
    w.eval(`window.confirm=()=>true; createNewTrip({name:'리스본 여행',start:'2026-11-01',dayCount:2}); deleteTrip(SAMPLE_TRIP_ID);`);
    assert.equal(w.eval('store.trips.some(isSampleTrip)'), false);
    w.document.getElementById('onboardAgainBtn').click();
    w.document.getElementById('onboardSample').click();
    assert.equal(w.eval('isSampleTrip(trip())'), true, '창만 닫고 리스본에 남지 않는다');
    assert.ok(savedTrips(w).some((t) => t.id === 'spain2026'), '다시 심은 샘플이 저장됐다');
    // 샘플이 있으면 하나 더 만들지 않고 그리로 간다
    w.eval('store.activeId=store.trips.find(t=>!isSampleTrip(t)).id; render();');
    w.document.getElementById('onboardAgainBtn').click();
    w.document.getElementById('onboardSample').click();
    assert.equal(w.eval('isSampleTrip(trip())'), true);
    assert.equal(w.eval('store.trips.filter(isSampleTrip).length'), 1);
  } finally { w.close(); }
});

test('ux3 샘플: 샘플에서는 같이 짜기·가고 싶은 곳이 로그인을 약속하지 않고 내 여행 만들기로 안내한다', { skip: noJsdom }, () => {
  const w = boot();
  try {
    w.eval('user=null; dismissOnboarding();');
    assert.equal(w.eval('isSampleTrip(trip())'), true);
    for (const open of ['openMembers()', 'openCandidates()']) {
      w.eval(open);
      assert.ok(!w.document.getElementById('authModalBg').classList.contains('show'), `${open}: 지킬 수 없는 "이어서 열어 드릴게요"를 띄우지 않는다`);
      assert.match(w.document.getElementById('toast').textContent, /샘플은 같이 짤 수 없어요/);
    }
    w.document.querySelector('#toast .toastAct').click();
    assert.ok(w.document.getElementById('newTripBg').classList.contains('show'), '갈 길: 내 여행 만들기');
  } finally { w.close(); }
});

test('ux3 메뉴: 같이 짜기 항목의 "로그인 필요"는 로그아웃일 때만 말한다', { skip: noJsdom }, () => {
  const w = boot();
  try {
    const needs = () => [...w.document.querySelectorAll('#hdrMenu .needsLogin')];
    assert.ok(needs().length >= 2 && needs().every((el) => !el.hidden), '로그아웃 상태');
    w.eval(`user={id:'u1',email:'me@example.com'}; updateAuthUI();`);
    assert.ok(needs().every((el) => el.hidden), '로그인하면 거짓이 되는 말은 감춘다');
  } finally { w.close(); }
});

// 검토(ux3:share-rv) — 구현 뒤 다시 본 곳
test('ux3 공유: 링크로 처음 온 사람이 보기를 닫으면 미뤄 둔 처음 화면을 보고, 이미 쓰던 사람은 내 여행으로 돌아간다', { skip: noJsdom }, () => {
  const first = bootSharedLink(SHARED_TRIP);
  try {
    assert.equal(first.document.getElementById('onboarding').hidden, true, '받은 여행이 먼저다');
    first.document.getElementById('roClose').click();
    assert.equal(first.eval('viewMode'), null);
    assert.equal(first.document.getElementById('onboarding').hidden, false, '돌아갈 내 여행이 없는 사람에게 "내 여행으로 돌아왔어요"라고 하지 않는다');
  } finally { first.close(); }
  const mine = { id: 'mine1', name: '리스본 여행', start: '2026-11-01', days: [{ title: '', spots: [] }] };
  const back = bootSharedLink(SHARED_TRIP, { tripcanvas_onboarded_v1: '1', tripcanvas_v1: JSON.stringify({ trips: [mine], activeId: 'mine1' }) });
  try {
    back.document.getElementById('roClose').click();
    assert.equal(back.document.getElementById('onboarding').hidden, true);
    assert.equal(back.eval('trip().name'), '리스본 여행');
    assert.match(back.document.getElementById('toast').textContent, /내 여행으로 돌아왔어요/);
  } finally { back.close(); }
});

test('ux3 초대: 초대 링크로 처음 온 사람이 초대 창을 닫으면 미뤄 둔 처음 화면을 본다', { skip: noJsdom }, async () => {
  const w = boot('http://localhost/#join=abc');
  try {
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(w.document.getElementById('onboarding').hidden, true, '초대 창이 먼저다');
    w.document.getElementById('joinCancel').click();
    assert.equal(w.document.getElementById('onboarding').hidden, false);
  } finally { w.close(); }
});

test('ux3 공유: 받은 샘플을 "내 여행으로 저장"하면 샘플이 아니라 내 여행이다', { skip: noJsdom }, () => {
  const w = bootSharedLink(Object.assign({}, SHARED_TRIP, { sample: true }));
  try {
    w.document.getElementById('roSave').click();
    assert.ok(savedTrips(w).some((t) => t.name === '오사카 우정여행 (사본)'), '저장됐다');
    assert.equal(w.eval('isSampleTrip(trip())'), false, '저장한 사본이 올라가지도 같이 짜지도 못하는 샘플로 남지 않는다');
  } finally { w.close(); }
});

test('ux3 공유: 고칠 수 없는 여행의 일자 이동수단은 누르는 버튼이 아니다', { skip: noJsdom }, () => {
  const w = boot();
  try {
    withTrip(w, `[{title:'D1',drive:'',note:'',spots:[{name:'A',city:'오사카',lat:34.66,lng:135.5}]}]`);
    w.eval('render()');
    assert.equal(w.document.querySelector('.dayCard .dayHead .modeBtn').tagName, 'BUTTON');
    w.eval('viewMode=trip(); render()');
    const mode = w.document.querySelector('.dayCard .dayHead .modeBtn');
    assert.notEqual(mode.tagName, 'BUTTON', '눌러도 아무 일 없는 버튼을 두지 않는다');
    assert.doesNotMatch(mode.getAttribute('title'), /눌러서/);
  } finally { w.close(); }
});

// ── ux3:a11y ──
const key = (w, el, k, extra) => el.dispatchEvent(new w.KeyboardEvent('keydown', Object.assign({ key: k, bubbles: true }, extra || {})));

// 2026-10-03 UX 검토 P1-28·P2-62 — 날짜 버튼이 툴팁 '클릭해서 날짜·시간대 지정/수정'으로만 읽혀 날짜를 들을 곳이 없었다
test('통합: 일자 머리는 날짜를 담은 제목이고, 날짜 버튼의 이름은 보이는 날짜다', { skip: noJsdom }, async () => {
  const w = boot();
  try {
    withTrip(w, JSON.stringify([
      { timeZone: 'Europe/Madrid', spots: [{ name: '프라도', lat: 40.41, lng: -3.69 }] },
      { timeZone: 'Europe/Madrid', spots: [] }
    ]));
    w.eval(`trip().start='2026-10-25'; render()`);
    await new Promise((r) => setTimeout(r, 0));   // 버튼 역할은 initAccessibility의 관찰자가 붙인다
    const heads = Array.from(w.document.querySelectorAll('.dayCard .dayTitle'));
    assert.equal(heads[0].getAttribute('role'), 'heading');
    assert.equal(heads[0].getAttribute('aria-level'), '2');
    assert.equal(heads[0].getAttribute('aria-label'), 'Day 1 · 10월 25일 일요일', '제목으로 훑으면 날짜가 들린다');
    const dates = Array.from(w.document.querySelectorAll('.dayCard .dayHeadMeta .date'));
    assert.equal(dates[0].getAttribute('aria-label'), '10/25 (일) · Europe/Madrid — 날짜·시간대 바꾸기');
    assert.equal(dates[1].getAttribute('aria-label'), '10/26 (월) — 날짜·시간대 바꾸기', '시간대가 같은 날은 화면처럼 날짜만');
    assert.equal(dates[0].getAttribute('role'), 'button', '누를 수 있는 것은 그대로');
    assert.match(dates[0].title, /날짜·시간대/, '설명은 툴팁으로 남는다');
  } finally { w.close(); }
});

// P2-16 — 국내 여행에도 처음부터 '🌐 시간대 미설정'이 붙었고, '서울'·'파리'는 'IANA 형식으로'라며 거절당했다
test('통합: 국내 여행은 한국 시간으로 보고, 시간대 칸은 도시 이름을 받아 모든 날에 적용할 수 있다', { skip: noJsdom }, () => {
  const w = boot();
  try {
    withTrip(w, JSON.stringify([
      { spots: [{ name: '경복궁', lat: 37.58, lng: 126.98 }] }, { spots: [{ name: '남산', lat: 37.55, lng: 126.99 }] }
    ]));
    w.eval('render()');
    assert.doesNotMatch(w.document.getElementById('sidebar').textContent, /시간대 미설정/, '국내 여행에는 알릴 것이 없다');
    assert.equal(w.eval('dayTimeZone(trip().days[1])'), 'Asia/Seoul', '대중교통 출발 시각도 한국 시간으로 묻는다');

    // 해외로 바꿔 '파리'를 넣으면 — 한 시간대 여행이라 '모든 날에 적용'이 기본이고, 다음 날도 따라간다
    w.eval(`trip().days.forEach(d=>d.spots.forEach(s=>{s.lat=48.86;s.lng=2.35;})); render(); openDayModal(0)`);
    const el = (id) => w.document.getElementById(id);
    assert.equal(el('dayTzAll').checked, true);
    el('dayTimeZone').value = '파리';
    el('daySave').click();
    assert.equal(w.eval('trip().timeZone'), 'Europe/Paris');
    assert.equal(w.eval('dayTimeZone(trip().days[1])'), 'Europe/Paris', 'Day 2가 다시 미설정이 되지 않는다');
    assert.equal(w.eval('trip().days[0].timeZone'), undefined, '날마다 따로 적지 않는다');

    // 못 찾는 이름은 칸 옆에서 말하고 저장하지 않는다
    w.eval('openDayModal(0)');
    el('dayTimeZone').value = '어딘가';
    el('dayStart').value = '10:00';
    el('daySave').click();
    assert.ok(el('dayModalBg').classList.contains('show'), '창이 남는다');
    assert.match(el('dayTimeZoneErr').textContent, /도시 이름/);
    assert.equal(w.document.activeElement, el('dayTimeZone'));
    el('dayTimeZone').value = 'europe/madrid'; el('dayTzAll').checked = false;
    el('daySave').click();
    assert.equal(w.eval('trip().days[0].timeZone'), 'Europe/Madrid', 'IANA는 정식 표기로');
    assert.equal(w.eval('trip().days[0].startAt'), '10:00', '시작 시각도 함께 저장된다');
    assert.equal(w.eval('trip().timeZone'), 'Europe/Paris', '그날만 고르면 다른 날은 그대로');
  } finally { w.close(); }
});

// P2-15 — 폼 오류가 2초짜리 토스트뿐이었고 포커스는 '저장'에 남았다
test('통합: 저장 못 하는 칸은 그 칸 옆 문장과 포커스로 알리고, 고치면 지운다', { skip: noJsdom }, async () => {
  const w = boot();
  try {
    withTrip(w, JSON.stringify([{ spots: [{ name: '루브르', city: '파리', lat: 48.86, lng: 2.34 }] }]));
    w.eval('render(); openSpotModal(0,0)');
    const el = (id) => w.document.getElementById(id);
    el('spotName').value = '';
    el('spotSave').click();
    const err = el('spotNameErr');
    assert.ok(err, '칸 옆에 문장이 생긴다');
    assert.equal(err.getAttribute('role'), 'alert');
    assert.equal(el('spotName').getAttribute('aria-invalid'), 'true');
    assert.match(el('spotName').getAttribute('aria-describedby'), /spotNameErr/);
    assert.equal(w.document.activeElement, el('spotName'), '포커스가 고칠 칸으로 간다');
    el('spotName').value = '루브르';
    el('spotName').dispatchEvent(new w.Event('input', { bubbles: true }));
    assert.equal(el('spotNameErr'), null, '고치면 지운다');
    assert.equal(el('spotName').hasAttribute('aria-invalid'), false);

    // 체류 '1.5'는 말없이 1분이 되지 않는다 — 접힌 상세 설정이면 펼쳐서 보여 준다
    el('spotStayMin').value = '1.5';
    el('spotSave').click();
    assert.match(el('spotStayMinErr').textContent, /정수/);
    assert.equal(w.eval('trip().days[0].spots[0].stayMin'), undefined, '저장되지 않았다');
    el('spotStayMin').value = '90';

    // 'www.'로 시작하는 공식 페이지는 https를 붙여 받는다 — http는 여전히 거절
    el('spotAdmUrl').value = 'www.louvre.fr';
    el('spotSave').click();
    assert.equal(w.eval('trip().days[0].spots[0].admission.officialURL'), 'https://www.louvre.fr');
    assert.equal(w.eval('trip().days[0].spots[0].stayMin'), 90);
    w.eval('openSpotModal(0,0)');
    el('spotAdmUrl').value = 'http://www.louvre.fr';
    el('spotSave').click();
    assert.match(el('spotAdmUrlErr').textContent, /https/);
    assert.equal(el('spotAdmBox').open, true, '오류 칸이 든 묶음(예약·입장)을 펼친다');
    el('spotCancel').click();
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(w.document.querySelector('#spotModalBg .fieldErr'), null, '창을 닫으면 지난 오류는 남지 않는다');

    // 결제 항목 — 이름 칸이 화면 밖이어도 그 칸으로 간다
    w.eval('openBookingModal(null)');
    el('bkTitle').value = '';
    el('bkSave').click();
    assert.ok(el('bkTitleErr'));
    assert.equal(w.document.activeElement, el('bkTitle'));
    assert.equal(el('bkTitle').getAttribute('aria-required'), 'true', '필수 칸은 필수라고 말한다');
  } finally { w.close(); }
});

// P2-58 — ⋮·☰·보기 설정이 Esc로도, 바깥을 눌러도, 포커스가 나가도 닫히지 않았다
test('통합: 팝오버는 Esc·바깥 누르기·포커스 이탈로 닫히고 Esc는 연 자리로 돌아간다', { skip: noJsdom }, async () => {
  const w = boot();
  try {
    withTrip(w, JSON.stringify([{ spots: [{ name: 'A', lat: 37.5, lng: 127 }, { name: 'B', lat: 37.51, lng: 127.01 }] }]));
    w.eval('dismissOnboarding(); render()');
    const menus = Array.from(w.document.querySelectorAll('.spot .actionMenu'));
    menus[0].open = true;
    menus[0].querySelector('.actionMenuPanel button').focus();
    key(w, w.document.activeElement, 'Escape');
    assert.equal(menus[0].open, false, 'Esc로 닫힌다');
    assert.equal(w.document.activeElement, menus[0].querySelector('summary'), '연 자리로 돌아간다');

    menus[0].open = true;
    menus[1].querySelector('summary').click();   // 행 ⋮는 전파를 멈추지만 캡처 단계에서 닫는다
    assert.equal(menus[0].open, false, '다른 ⋮를 누르면 앞의 것은 닫힌다');
    menus[1].open = true;
    w.document.getElementById('filterbar').click();
    assert.equal(menus[1].open, false, '바깥을 누르면 닫힌다');

    menus[0].open = true;
    const inside = menus[0].querySelector('.actionMenuPanel button');
    inside.dispatchEvent(new w.FocusEvent('focusout', { bubbles: true, relatedTarget: w.document.getElementById('travelBtn') }));
    assert.equal(menus[0].open, false, 'Tab으로 나가면 닫힌다');

    // 보기 설정은 장소 추가 창 위에 남지 않는다
    const view = w.document.querySelector('#filterbar .viewMenu');
    view.open = true;
    w.eval('openSpotModal(0,-1)');
    const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
    await tick();
    assert.equal(view.open, false, '창이 열리면 닫힌다');
    // ☰ — 열림을 연 버튼이 말하고, 포커스가 나가면 닫힌다
    w.eval(`document.getElementById('spotModalBg').classList.remove('show')`);
    await tick();
    const more = w.document.getElementById('moreBtn'), menu = w.document.getElementById('hdrMenu');
    more.click();
    await tick();
    assert.equal(more.getAttribute('aria-expanded'), 'true');
    more.dispatchEvent(new w.FocusEvent('focusout', { bubbles: true, relatedTarget: w.document.getElementById('travelBtn') }));
    assert.equal(menu.classList.contains('open'), false);
    await tick();
    assert.equal(more.getAttribute('aria-expanded'), 'false');
  } finally { w.close(); }
});

// P2-63 — '라디오'라고 알리는데 화살표가 안 됐고 7개가 각각 Tab 정지였다
test('통합: 이동수단 목록은 화살표로 고르고 Tab 정지는 하나다 — 적용은 누를 때만', { skip: noJsdom }, () => {
  const w = boot();
  try {
    withAdaptTrip(w, [{ startAt: '09:00', mode: 'car', spots: [S('A', 40.40), S('B', 40.43)] }]);
    w.eval('dismissOnboarding(); render()');
    w.document.querySelector('.dayHeadMeta .modeBtn').click();
    const opts = Array.from(w.document.querySelectorAll('#modePickerList .modeOpt'));
    assert.deepEqual(opts.map((b) => b.tabIndex).filter((t) => t === 0).length, 1, 'Tab 정지는 지금 고른 하나');
    assert.equal(w.document.activeElement, opts[0]);
    key(w, opts[0], 'ArrowDown');
    assert.equal(opts[1].getAttribute('aria-checked'), 'true');
    assert.equal(opts[0].getAttribute('aria-checked'), 'false');
    assert.equal(w.document.activeElement, opts[1]);
    assert.equal(opts[1].tabIndex, 0);
    key(w, opts[1], 'ArrowUp'); key(w, opts[0], 'ArrowUp');
    assert.equal(w.document.activeElement, opts[opts.length - 1], '끝에서 돌아 맨 아래로');
    assert.equal(w.eval('trip().days[0].mode'), 'car', '화살표만으로는 바뀌지 않는다');
    key(w, w.document.activeElement, 'Home'); key(w, w.document.activeElement, 'ArrowDown');
    assert.match(w.document.activeElement.textContent, /택시/);
    w.document.activeElement.click();
    assert.equal(w.eval('trip().days[0].mode'), 'taxi', '누르면 적용된다');
  } finally { w.close(); }
});

// P2-62·P2-64 — 첫 Tab이 보이지 않는 1px 선택 상자였고, 본문·건너뛰기 링크가 없고, 버전 표시는 키보드로 못 눌렀다
test('통합: 첫 Tab은 일정으로 건너뛰기이고, 숨은 선택 상자는 Tab 순서에 없으며 버전 표시는 버튼이다', { skip: noJsdom }, async () => {
  const w = boot();
  try {
    const doc = w.document;
    const first = doc.querySelector('a[href],button,input,select,textarea,[tabindex]:not([tabindex="-1"])');
    assert.equal(first.className, 'skipLink');
    assert.equal(first.getAttribute('href'), '#sidebar');
    assert.equal(doc.getElementById('sidebar').tabIndex, -1, '건너뛴 곳이 포커스를 받는다');
    assert.equal(doc.querySelector('main').id, 'main', '본문 영역');
    assert.equal(doc.getElementById('tripSel').tabIndex, -1);
    assert.equal(doc.getElementById('tripSel').getAttribute('aria-hidden'), 'true', '피커와 같은 일을 두 번 읽지 않는다');
    assert.equal(doc.getElementById('verLabel').tagName, 'BUTTON');
    assert.match(doc.getElementById('verLabel').textContent, /^버전 /);
    const travel = doc.getElementById('travel');
    assert.equal(travel.getAttribute('role'), 'dialog');
    assert.equal(travel.getAttribute('aria-label'), '지금 할 일');

    // 검색 결과 수를 알린다(결과 줄은 버튼이라 상자 자체를 알림 영역으로 둘 수 없다)
    const res = doc.getElementById('searchRes');
    res.innerHTML = '<button class="placeSearchResult">A</button><button class="placeSearchResult">B</button>';
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(doc.getElementById('searchStatus').textContent, '검색 결과 2곳');
    res.innerHTML = '<div>결과 없음 — 다른 키워드나 지도 클릭으로 지정해주세요</div>';
    await new Promise((r) => setTimeout(r, 0));
    assert.match(doc.getElementById('searchStatus').textContent, /결과 없음/);
  } finally { w.close(); }
});

// P2-60 — 기기가 다크여도 라이트로 시작했고, 토글은 지금 상태를 말하지 않았다
test('통합: 테마는 ☰에서 기기 설정·라이트·다크로 고르고, 고른 것을 눌린 상태로 말한다', { skip: noJsdom }, () => {
  const w = boot('http://localhost/', { tripcanvas_theme_v1: 'dark' });
  try {
    const doc = w.document;
    assert.ok(doc.body.classList.contains('theme-dark'), '예전 토글이 남긴 다크는 그대로');
    const btns = Array.from(doc.querySelectorAll('#themeChoice button'));
    assert.deepEqual(btns.map((b) => b.textContent), ['기기 설정', '라이트', '다크']);
    assert.equal(btns[2].getAttribute('aria-pressed'), 'true');
    btns[1].click();
    assert.equal(doc.body.classList.contains('theme-dark'), false);
    assert.equal(w.localStorage.getItem('tripcanvas_theme_v1'), 'light');
    btns[0].click();
    assert.equal(w.localStorage.getItem('tripcanvas_theme_v1'), null, '기기 설정은 따로 저장하지 않는다');
    assert.equal(btns[0].getAttribute('aria-pressed'), 'true');
    assert.equal(doc.querySelector('#themeBtn'), null, '고르는 자리는 하나다');
  } finally { w.close(); }
});

// 검토(ux3:a11y-rv) — 건너뛰기 링크가 주소의 #을 '#sidebar'로 덮어, 읽기 전용 공유(#v=)로 연 주소가 새로고침에 사라졌다
test('통합: 일정으로 건너뛰기는 공유 주소의 #을 바꾸지 않고 일정에 포커스를 둔다', { skip: noJsdom }, () => {
  const shared = encodeURIComponent(JSON.stringify({ name: '공유 여행', days: [{ spots: [{ name: 'A', lat: 37.5, lng: 127 }] }] }));
  const w = boot('http://localhost/#v=' + shared);
  try {
    const before = w.location.hash;
    assert.match(before, /^#v=/);
    w.document.querySelector('.skipLink').click();
    assert.equal(w.location.hash, before, '공유 주소가 그대로다');
    assert.equal(w.document.activeElement, w.document.getElementById('sidebar'));
  } finally { w.close(); }
});

// 검토(ux3:a11y-rv) — ☰의 '화면'을 고르면 메뉴가 닫혀 눌린 상태가 바뀌는 것이 보이지 않았고, 키보드 포커스는 숨은 버튼에 남았다
test('통합: ☰에서 화면(테마)을 골라도 메뉴는 열려 있고 고른 것이 눌린 상태가 된다', { skip: noJsdom }, () => {
  const w = boot();
  try {
    const doc = w.document;
    doc.getElementById('moreBtn').click();
    const dark = doc.querySelector('#themeChoice [data-theme="dark"]');
    dark.click();
    assert.ok(doc.getElementById('hdrMenu').classList.contains('open'), '메뉴가 남는다');
    assert.equal(dark.getAttribute('aria-pressed'), 'true');
    assert.ok(doc.body.classList.contains('theme-dark'));
    doc.querySelector('#hdrMenu .menuGroupLabel').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
    assert.equal(doc.getElementById('hdrMenu').classList.contains('open'), false, '다른 곳을 고르면 여전히 닫힌다');
  } finally { w.close(); }
});

// 검토(ux3:a11y-rv) — '위치를 정해 주세요'는 검색 칸에 붙는데, 결과를 골라 위치가 정해져도 남아 있었다(검색 칸에 input이 나지 않는다)
test('통합: 위치 오류는 검색 결과로 위치를 정하면 지워진다', { skip: noJsdom }, async () => {
  const w = boot();
  try {
    withAdaptTrip(w, [{ startAt: '09:00', mode: 'car', spots: [S('첫 곳', 40.40)] }]);
    w.eval(`render(); fetchPlaceDetails=async(s)=>({kind:'saved',name:s.name});
      routedSearch=async()=>[{name:'광장',city:'마드리드',lat:40.41,lng:-3.70,placeId:'p-a'}]; openSpotModal(0,-1)`);
    const el = (id) => w.document.getElementById(id);
    el('spotName').value = '광장';
    el('spotSave').click();
    assert.match(el('spotSearchErr').textContent, /위치/);
    el('spotSearch').value = '광장';
    await w.eval('doSearch()');
    w.document.querySelector('.placeSearchResult').click();
    Array.from(w.document.querySelectorAll('#placeDetailsActions button')).find((b) => b.textContent === '시간·메모 정하고 담기').click();
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(el('spotSearchErr'), null, '위치가 정해졌으니 오류 문장이 없다');
    assert.equal(el('spotSearch').hasAttribute('aria-invalid'), false);
  } finally { w.close(); }
});

// ── ux3 남은 것 ──
test('통합: 정하지 않은 해외 시간대는 일정의 도시에서 읽고 "추정"이라고 적는다', { skip: noJsdom }, () => {
  const w = boot();
  try {
    withAdaptTrip(w, [{ startAt: '09:00', spots: [S('프라도', 40.41), S('왕궁', 40.418)] }, { spots: [S('레티로', 40.415)] }]);
    w.eval('render()');
    const dates = Array.from(w.document.querySelectorAll('.dayHeadMeta .date')).map((d) => d.textContent);
    assert.match(dates[0], /Europe\/Madrid \(추정\)/, '첫날 한 번 — 사람이 정한 것처럼 보이지 않게');
    assert.doesNotMatch(dates[0], /시간대 미설정/);
    assert.ok(!/Europe/.test(dates[1]), '같은 시간대는 다시 말하지 않는다');
    assert.equal(w.eval('dayTimeZone(trip().days[1])'), 'Europe/Madrid', '대중교통 출발 시각도 그 시간대로 묻는다');
    w.eval('openDayModal(0)');
    assert.match(w.document.getElementById('dayTimeZone').placeholder, /Europe\/Madrid/, '비우면 무엇으로 계산하는지 칸이 말한다');
    // 사람이 정하면 그것이 이기고 '추정'은 사라진다
    w.eval(`trip().timeZone='Europe/Lisbon'; render()`);
    const first = w.document.querySelector('.dayHeadMeta .date').textContent;
    assert.match(first, /Europe\/Lisbon/);
    assert.doesNotMatch(first, /추정/);
  } finally { w.close(); }
});

test('통합: 체크박스 시절 저장된 "무료 취소 안 됨"은 모름으로 읽고, 고른 불가만 불가다', { skip: noJsdom }, () => {
  const w = boot();
  try {
    withTrip(w, `[{mode:'car',startAt:'09:00',spots:[]}]`);
    const el = (id) => w.document.getElementById(id);
    w.eval(`trip().bookings=[{id:'old',type:'hotel',title:'H',price:1,refundable:false,track:false}]`);
    assert.equal(w.eval(`resvCancelText(bookingOf('old'))`), '취소 조건을 적지 않았어요');
    w.eval(`openBookingModal('old')`);
    assert.equal(el('bkFreeCancel').value, '', '편집기도 모름으로 연다');
    el('bkFreeCancel').value = '0'; w.eval('toggleBkFields()'); el('bkSave').click();
    assert.equal(w.eval(`bookingOf('old').refundableSet`), true, '고른 불가에는 표시가 붙는다');
    assert.equal(w.eval(`resvCancelText(bookingOf('old'))`), '무료 취소 안 됨');
    w.eval(`openBookingModal('old')`); el('bkFreeCancel').value = ''; w.eval('toggleBkFields()'); el('bkSave').click();
    assert.equal(w.eval(`'refundable' in bookingOf('old') || 'refundableSet' in bookingOf('old')`), false, '모름은 둘 다 지운다');
  } finally { w.close(); }
});

test('통합: 예약까지 한 시간 넘게 비면 그 사이에 담는 버튼이 보이고, 그 장소 바로 앞에 들어간다', { skip: noJsdom }, () => {
  const w = boot();
  try {
    withAdaptTrip(w, [{ startAt: '09:00', mode: 'car', spots: [S('경복궁', 40.41, { stayMin: 60 }), S('저녁 예약', 40.42, { bookAt: '19:00', stayMin: 60 })] }]);
    w.eval('render()');
    const btn = w.document.querySelector('.spot[data-si="1"] .addBetween');
    assert.ok(btn, '툴팁이 아니라 보이는 버튼이다 — 폰에서는 툴팁이 없다');
    assert.ok(!w.document.querySelector('.spot[data-si="0"] .addBetween'), '기다림이 없는 곳에는 없다');
    btn.click();
    assert.ok(w.document.getElementById('spotModalBg').classList.contains('show'));
    assert.equal(w.eval('editing.after'), 0, '경복궁 뒤 = 저녁 예약 바로 앞');
  } finally { w.close(); }
});

test('통합: 테마를 바꾸면 구글 지도도 그 색 구성으로 다시 만든다', { skip: noJsdom }, () => {
  const w = boot();
  try {
    fakeGoogleMap(w);
    w.eval(`const fake=map; google.maps.ControlPosition={RIGHT_TOP:'RIGHT_TOP'}; google.maps.ColorScheme={DARK:'DARK',LIGHT:'LIGHT'};
      google.maps.InfoWindow=function(){ this.close=()=>{}; this.open=()=>{}; this.setContent=()=>{}; }; fake.addListener=()=>{};
      window.__maps=[]; google.maps.Map=function(el,o){ window.__maps.push(o); return fake; }; setTheme('light'); __gmapsReady();`);
    const n = w.eval('__maps.length');
    assert.equal(w.eval('__maps[__maps.length-1].colorScheme'), 'LIGHT');
    w.eval(`setTheme('dark')`);
    assert.equal(w.eval('__maps.length'), n + 1, '색 구성은 만들 때만 정해져 다시 만든다');
    assert.equal(w.eval('__maps[__maps.length-1].colorScheme'), 'DARK');
    w.eval(`setTheme('dark')`);
    assert.equal(w.eval('__maps.length'), n + 1, '같은 색이면 다시 만들지 않는다');
  } finally { w.close(); }
});

// ── 비용 입력 정리 묶음 A(2026-10-04) ──
test('통합(A-1): 숙박 예약과 연결된 숙소는 예약 금액·기간이 유일한 출처다 — 장소 편집기는 예약을 연다', { skip: noJsdom }, () => {
  const w=boot();
  try{
    withTrip(w, `[{mode:'car',spots:[{name:'호텔',city:'P',lat:39.5,lng:2.7,cat:'stay',stay:true,nights:1,bookingId:'h1',cost:150000}]},{spots:[]},{spots:[]},{spots:[]}]`);
    w.eval(`trip().bookings=[{id:'h1',type:'hotel',title:'호텔',price:300000,start:trip().start,end:isoDateOf(3),track:false}]; render()`);
    const el=(id)=>w.document.getElementById(id);
    w.eval('openSpotModal(0,0)');
    assert.match(el('spotCostBtn').textContent, /예약 금액 ₩300,000 · 3박 \(8\/1–8\/4\) — 예약에서 고치기/);
    assert.equal(el('nightsWrap').style.display, 'none', '박 수 칸은 숨고 예약 기간을 말한다');
    assert.match(el('nightsHint').textContent, /3박 .*연결된 숙박 예약의 기간/);
    el('spotCostBtn').click();
    assert.equal(el('placeCostDialog').open, false, '비용 창이 아니라');
    assert.ok(el('bookingModalBg').classList.contains('show'), '연결된 예약을 연다');
    el('bkPrice').value='320,000'; el('bkSave').click();
    assert.match(el('spotCostBtn').textContent, /₩320,000/, '예약을 고치면 요약도 새 값이다');
    // 장소를 저장해도 옛 비용·박 수 칸은 손대지 않는다(계산에는 안 쓴다)
    el('spotName').value='호텔 A'; el('spotSave').click();
    assert.equal(w.eval('trip().days[0].spots[0].cost'), 150000);
    assert.equal(w.eval('trip().days[0].spots[0].nights'), 1);
    assert.equal(w.eval('JSON.stringify(dayLodgings(trip(),2).map(x=>x.state))'), JSON.stringify(['STAY']), '박 수는 예약 기간(3박)');
    // 금액 없는 예약을 열면 연결된 숙소에 적어 둔 금액으로 채운다 — 저장하면 예약이 출처가 된다
    w.eval(`trip().bookings[0].price=null; openBookingModal('h1')`);
    assert.equal(el('bkPrice').value, '150,000');
  }finally{ w.close(); }
});

test('통합(A-3): 항공편은 항공 예약의 구간이고 그날 일정에 보인다 — 일자의 옛 항공편은 예약으로 옮긴다', { skip: noJsdom }, () => {
  const w=boot();
  try{
    withTrip(w, `[{mode:'flight',spots:[]},{mode:'transit',spots:[]},{mode:'flight',flight:{code:'IB3100',dep:'MAD',arr:'SVQ',depAt:'08:05',arrAt:'09:00'},spots:[]}]`);
    w.eval('render()');
    const el=(id)=>w.document.getElementById(id);
    const rows=(di)=>[...w.document.querySelectorAll('.dayCard')[di].querySelectorAll('.flightRow')].map(x=>x.textContent.replace(/\s+/g,' ').trim());
    assert.deepEqual(rows(2), ['✈️ IB3100 · MAD 08:05 → SVQ 09:00'], '옛 항공편은 그대로 보인다');
    // 항공 예약에 구간 둘(가는 편·다음 날 편) — 금액을 몰라도 저장된다
    w.eval(`openBookingModal(null); document.getElementById('bkType').value='FLIGHT'; toggleBkFields();`);
    assert.equal(el('bkFlightFields').hidden, false);
    assert.equal(el('bkPeriodWrap').style.display, 'none', '항공은 기간 대신 구간');
    el('bkTitle').value='대한항공';
    const seg=(i,k,v)=>{ w.document.querySelectorAll('#bkSegments .segRow')[i].querySelector(k).value=v; };
    seg(0,'.segCode','KE913'); seg(0,'.segDep','ICN'); seg(0,'.segArr','MAD'); seg(0,'.segDepAt','13:10');
    el('bkSave').click();
    assert.match(el('bkSegDate0').nextElementSibling?.textContent||w.document.querySelector('.fieldErr')?.textContent||'', /날짜/, '날짜 없는 구간은 그 칸에서 말한다');
    seg(0,'.segDate',w.eval('trip().start'));
    el('bkSegAdd').click(); seg(1,'.segDate',w.eval('isoDateOf(1)')); seg(1,'.segCode','KE914');
    el('bkSave').click();
    const b=JSON.parse(w.eval('JSON.stringify(trip().bookings[0])'));
    assert.equal(b.price, null, '금액 미정');
    assert.deepEqual(b.segments.map(g=>g.code), ['KE913','KE914']);
    assert.equal(b.start, w.eval('trip().start')); assert.equal(b.end, w.eval('isoDateOf(1)'), '기간은 구간이 정한다');
    assert.deepEqual(rows(0), ['✈️ KE913 · ICN 13:10 → MAD']);
    assert.deepEqual(rows(1), ['✈️ KE914']);
    // 일자 편집 — 옛 항공편이 있는 날만 칸이 보이고, 예약으로 옮긴다
    w.eval('openDayModal(0)');
    assert.equal(el('flightFields').style.display, 'none', '옛 항공편이 없으면 칸이 없다');
    assert.equal(el('flightToBookingBtn').textContent, '＋ 항공 예약 추가');
    el('dayCancel').click();
    w.eval('openDayModal(2)');
    assert.equal(el('flightFields').style.display, 'block');
    el('flightToBookingBtn').click();
    assert.ok(el('bookingModalBg').classList.contains('show'));
    assert.equal(w.document.querySelector('#bkSegments .segCode').value, 'IB3100', '옛 항공편으로 채운다');
    el('bkSave').click();
    assert.equal(w.eval('trip().days[2].flight'), undefined, '옮긴 항공편은 일자에서 지운다');
    assert.equal(el('flightFields').style.display, 'none', '열려 있던 일자 편집도 맞춘다');
    el('daySave').click();
    assert.equal(w.eval('trip().days[2].flight'), undefined, '일자 저장으로 되살아나지 않는다');
    assert.deepEqual(rows(2), ['✈️ IB3100 · MAD 08:05 → SVQ 09:00'], '같은 편이 한 줄로');
  }finally{ w.close(); }
});

// ── 비용 입력 정리 묶음 B(2026-10-04) ──
test('통합(B-1): 예약은 한 묶음이다 — 요건·완료·시각·인원·링크·메모가 \'예약·입장\' 안에 있고 저장 필드는 그대로', { skip: noJsdom }, () => {
  const w=boot();
  try{
    withTrip(w, `[{spots:[{name:'저녁',city:'M',lat:40.41,lng:-3.69,cat:'food',bookAt:'19:00',bookUrl:'https://r.example/v'}]}]`);
    const el=(id)=>w.document.getElementById(id);
    const box=el('spotAdmBox');
    for(const id of ['spotAdmReq','spotAdmBooked','spotBookAt','spotAdmPeople','spotBookUrl','spotAdmUrl','spotAdmNote'])
      assert.ok(box.contains(el(id)), id+'는 예약·입장 묶음 안');
    assert.ok(!el('spotSchedule').contains(el('spotBookAt')), '시간 칸에서는 빠졌다');
    assert.ok(!el('spotAdvanced').contains(el('spotBookUrl')), '상세 설정에서도 빠졌다');
    w.eval('openSpotModal(0,0)');
    assert.equal(box.open, true, '예약 시각이 적힌 식당이면 펼친다');
    assert.equal(el('spotBookAt').value, '19:00');
    el('spotBookAt').value='19:30'; el('spotSave').click();
    assert.equal(w.eval('trip().days[0].spots[0].bookAt'), '19:30');
    assert.equal(w.eval('trip().days[0].spots[0].bookUrl'), 'https://r.example/v');
    // 종류를 모르는 새 장소는 접혀 있다(칸이 많아 보이지 않게)
    w.eval('openSpotModal(0,-1)');
    assert.equal(box.open, false);
  }finally{ w.close(); }
});

test('통합(B-2): 예약 편집기는 기본만 먼저 — 시세 비교 조건·취소 조건은 접혀 있고 머리가 지금 값을 말한다', { skip: noJsdom }, () => {
  const w=boot();
  try{
    withTrip(w, `[{spots:[]},{spots:[]}]`);
    const el=(id)=>w.document.getElementById(id);
    w.eval(`trip().bookings=[{id:'h1',type:'hotel',title:'H',price:100000,start:trip().start,end:isoDateOf(1),adults:2,rooms:1,breakfast:true,track:false},
      {id:'h2',type:'hotel',title:'H2',price:1,refundable:true,refundableSet:true,freeCancelUntil:'2026-07-20',track:false}]`);
    w.eval(`openBookingModal('h1')`);
    assert.equal(el('bkHotelCond').open, false);
    assert.match(el('bkHotelCondSummary').textContent, /성인 2 · 객실 1 · 조식 포함/);
    assert.equal(el('bkCancelCond').open, false, '적힌 취소 조건이 없으면 접힌다');
    assert.match(el('bkCancelSummary').textContent, /모름/);
    el('bkAdults').value='3'; el('bkAdults').dispatchEvent(new w.Event('input'));
    assert.match(el('bkHotelCondSummary').textContent, /성인 3/, '고치면 머리 줄도 바뀐다');
    // 접힌 칸의 오류는 그 묶음을 펴서 말한다
    el('bkFee').value='12.5'; el('bkSave').click();
    assert.equal(el('bkCancelCond').open, true);
    assert.ok(el('bkFeeErr'), '칸 옆에서 말한다');
    w.eval(`document.getElementById('bookingModalBg').classList.remove('show'); openBookingModal('h2')`);
    assert.equal(el('bkCancelCond').open, true, '적힌 취소 조건이 있으면 펴서 시작한다');
    assert.match(el('bkCancelSummary').textContent, /무료 취소 7\/20/);
  }finally{ w.close(); }
});

test('통합(B-4): 웹에서도 하루 추가 비용을 적고 고치고 지운다 — 장소 비용과 같은 창', { skip: noJsdom }, () => {
  const w=boot();
  try{
    withTrip(w, `[{spots:[{name:'미술관',city:'M',lat:40.41,lng:-3.69}]},{spots:[]}]`);
    w.eval('render()');
    const el=(id)=>w.document.getElementById(id);
    const add=w.document.querySelectorAll('.dayCard')[0].querySelector('.dayItem.add');
    assert.ok(add, '비용이 없어도 장소가 있는 날이면 적는 길이 보인다');
    assert.equal(w.document.querySelectorAll('.dayCard')[1].querySelector('.dayItem.add'), null, '빈 날에는 없다(장소 추가와 나란히 뜨지 않게)');
    add.click();
    assert.equal(el('placeCostDialog').open, true);
    assert.equal(el('placeCostTitle').textContent, '쓴 돈');
    assert.equal(el('costTitleWrap').hidden, false);
    assert.equal(el('costPayState').value, 'PAID', '현지에서 낸 돈 — 결제 완료로 시작한다(앱의 빠른 입력과 같다)');
    assert.equal(w.document.querySelector('#costKind option[value="AUTO"]'), null, "'장소 분류에 따름'은 없다");
    el('costPlaceSave').click();
    assert.ok(el('costAmountErr'), '금액 없이 저장하지 않는다');
    el('costTitle').value='점심'; el('costAmount').value='15000'; el('costPlaceSave').click();
    const it=JSON.parse(w.eval('JSON.stringify(trip().days[0].costItems[0])'));
    assert.deepEqual([it.title,it.kind,it.amount,it.payState,it.costBasis], ['점심','FOOD',15000,'PAID','TOTAL']);
    assert.match(w.document.querySelectorAll('.dayCard')[0].textContent, /점심 ₩15,000/);
    assert.match(w.document.querySelectorAll('.dayCard')[0].textContent, /하루 비용 약 ₩15,000/, '하루 비용에 들어간다');
    // 고치기·지우기
    w.document.querySelector('.dayCard .dayItem:not(.add)').click();
    assert.equal(el('costTitle').value, '점심');
    el('costAmount').value='18000'; el('costPlaceSave').click();
    assert.equal(w.eval('trip().days[0].costItems[0].amount'), 18000);
    w.document.querySelector('.dayCard .dayItem:not(.add)').click();
    el('costPlaceDelete').click();
    assert.equal(w.eval('trip().days[0].costItems'), undefined);
    // 장소 편집기에서 열면 다시 장소 비용 창이다
    w.eval('openSpotModal(0,0)'); el('spotCostBtn').click();
    assert.equal(el('placeCostTitle').textContent, '장소 비용');
    assert.equal(el('costTitleWrap').hidden, true);
  }finally{ w.close(); }
});

test('통합(C-2): 여행 인원은 한 번 정하고, 1인 금액·예약 인원·새 숙박의 기본값이 된다 — 적힌 값이 이긴다', { skip: noJsdom }, async () => {
  const w=boot();
  try{
    withTrip(w, `[{spots:[{name:'미술관',city:'M',lat:40.41,lng:-3.69},{name:'식당',city:'M',lat:40.42,lng:-3.70,cost:30,cur:'EUR',costBasis:'PER_PERSON',costPeople:3}]}]`);
    w.eval('render()');
    const el=(id)=>w.document.getElementById(id);
    // 여행 설정에서 정한다
    el('tripEditBtn').click();
    assert.equal(el('tripPeople').value, '', '정하지 않았으면 비어 있다');
    el('tripPeople').value='0'; el('tripSave').click();
    assert.ok(el('tripPeopleErr'), '1~100명이 아니면 그 칸 옆에서 말한다');
    el('tripPeople').value='4'; el('tripSave').click();
    assert.equal(w.eval('trip().people'), 4);
    // 1인 금액 — 처음 켜면 여행 인원으로 시작
    w.eval('openSpotModal(0,0)'); el('spotCostBtn').click();
    assert.equal(el('costPeople').value, '4');
    el('placeCostDialog').close();
    // 이미 적힌 인원은 그대로
    w.eval('openSpotModal(0,1)'); el('spotCostBtn').click();
    assert.equal(el('costPeople').value, '3', '저장된 값이 이긴다');
    el('placeCostDialog').close();
    // 예약 인원 — 칸을 채워 두지 않고(빈 예약 정보를 만들지 않게) 예약 완료를 켤 때 채운다
    w.eval('openSpotModal(0,0)');
    assert.equal(el('spotAdmPeople').value, '');
    assert.match(el('spotAdmPeople').placeholder, /4명/);
    el('spotAdmBooked').checked=true; el('spotAdmBooked').dispatchEvent(new w.Event('change'));
    assert.equal(el('spotAdmPeople').value, '4');
    // 새 숙박 예약의 성인 수
    w.eval('openBookingModal(null)');
    assert.equal(el('bkAdults').value, '4');
    // 비우면 지운다
    el('tripEditBtn').click(); el('tripPeople').value=''; el('tripSave').click();
    assert.equal(w.eval('"people" in trip()'), false);
    await new Promise(r=>setTimeout(r,0));   // 펼친 묶음의 toggle 이벤트가 창을 닫은 뒤에 오지 않게
  }finally{ w.close(); }
});

test('통합(C-3): 비용 분류는 9가지 하나 — 장소 종류에서 고른 분류로 열고, 그대로 두면 저장하지 않는다', { skip: noJsdom }, async () => {
  const w=boot();
  try{
    withTrip(w, `[{spots:[{name:'카와카미안',cat:'food',city:'T',lat:35.6,lng:139.7,cost:3000,cur:'JPY'},{name:'루브르',cat:'sight',city:'P',lat:48.86,lng:2.33,cost:22,cur:'EUR',costKind:'OTHER'}]}]`);
    w.eval('render()');
    const el=(id)=>w.document.getElementById(id);
    assert.deepEqual([...el('costKind').options].map(o=>o.value), ['FLIGHT','STAY','RENT','TRANSIT','FOOD','SHOPPING','TICKET','TRANSPORT','OTHER'],
      'lib COST_CATEGORIES와 같은 9가지·같은 순서');
    w.eval('openSpotModal(0,0)'); el('spotCostBtn').click();
    assert.equal(el('costKind').value, 'FOOD', '식당이면 식비로 연다(costCategoryOf)');
    assert.match(el('costKindHint').textContent, /장소 종류/);
    el('costPlaceSave').click(); el('spotSave').click();
    assert.equal(w.eval('"costKind" in trip().days[0].spots[0]'), false, '고른 것이 장소 종류의 분류와 같으면 저장하지 않는다 — 종류를 바꾸면 따라간다');
    w.eval('openSpotModal(0,0)'); el('spotCostBtn').click();
    el('costKind').value='SHOPPING'; el('costKind').dispatchEvent(new w.Event('change'));
    assert.equal(el('costKindHint').textContent, '', '다르게 고르면 안내가 사라진다');
    el('costPlaceSave').click(); el('spotSave').click();
    assert.equal(w.eval('trip().days[0].spots[0].costKind'), 'SHOPPING');
    // 이미 적힌 분류는 장소 종류의 분류와 달라도 그대로 연다
    w.eval('openSpotModal(0,1)'); el('spotCostBtn').click();
    assert.equal(el('costKind').value, 'OTHER');
    el('costPlaceSave').click(); el('spotSave').click();
    assert.equal(w.eval('trip().days[0].spots[1].costKind'), 'OTHER');
    await new Promise(r=>setTimeout(r,0));
  }finally{ w.close(); }
});

test('통합(C-4): 일자 편집에서 이동 메모 칸은 이미 적힌 날에만 보이고, 적힌 값은 그대로 남는다', { skip: noJsdom }, async () => {
  const w=boot();
  try{
    withTrip(w, `[{drive:'🚗 128km · 1시간 45분',spots:[{name:'A',city:'M',lat:40.41,lng:-3.69}]},{spots:[{name:'B',city:'M',lat:40.42,lng:-3.70}]}]`);
    w.eval('render()');
    const el=(id)=>w.document.getElementById(id);
    w.eval('openDayModal(1)');
    assert.equal(el('dayDriveWrap').hidden, true, '계산된 이동과 겹친다 — 적지 않은 날에는 칸을 두지 않는다');
    el('dayTitle').value='세비야'; el('daySave').click();
    assert.equal(w.eval('trip().days[1].drive||""'), '');
    w.eval('openDayModal(0)');
    assert.equal(el('dayDriveWrap').hidden, false, '이미 적혀 있으면 보이고 고칠 수 있다');
    assert.equal(el('dayDrive').value, '🚗 128km · 1시간 45분');
    el('daySave').click();
    assert.equal(w.eval('trip().days[0].drive'), '🚗 128km · 1시간 45분', '저장해도 지우지 않는다');
    await new Promise(r=>setTimeout(r,0));
  }finally{ w.close(); }
});

test('통합(C-1): 총예산은 여행 설정에서 한 번 적고, 필터바 비용 내역이 남은 예산을 말한다', { skip: noJsdom }, async () => {
  const w=boot();
  try{
    withTrip(w, `[{spots:[{name:'식당',city:'M',lat:40.41,lng:-3.69,cost:300000}]},{spots:[{name:'미술관',city:'M',lat:40.42,lng:-3.70,cost:100000}]}]`);
    w.eval('render()');
    const el=(id)=>w.document.getElementById(id);
    el('tripEditBtn').click();
    assert.equal(el('tripBudget').value, '');
    el('tripBudget').value='많이'; el('tripSave').click();
    assert.ok(el('tripBudgetErr'), '금액이 아니면 그 칸 옆에서 말한다');
    el('tripBudget').value='1,000,000'; el('tripSave').click();
    assert.deepEqual(JSON.parse(w.eval('JSON.stringify(trip().budget)')), {amount:1000000}, '원화면 통화를 적지 않는다(비용 저장 규칙)');
    w.eval('openCostDialog()');
    const panel=()=>w.document.getElementById('mobileCostDialog').textContent;
    assert.match(panel(), /총예산\s*₩1,000,000/);
    assert.match(panel(), /남은 예산\s*₩600,000/);
    // 넘치면 숨기지 않고 넘친 만큼 말한다
    el('tripEditBtn').click(); el('tripBudget').value='300000'; el('tripSave').click();
    assert.match(panel(), /예산보다\s*₩100,000 많아요/);
    // 외화 예산
    el('tripEditBtn').click(); el('tripBudget').value='2000'; el('tripBudgetCur').value='EUR'; el('tripSave').click();
    assert.deepEqual(JSON.parse(w.eval('JSON.stringify(trip().budget)')), {amount:2000,cur:'EUR'});
    // 비우면 지운다
    el('tripEditBtn').click(); assert.equal(el('tripBudget').value, '2000'); assert.equal(el('tripBudgetCur').value, 'EUR');
    el('tripBudget').value=''; el('tripSave').click();
    assert.equal(w.eval('"budget" in trip()'), false);
    assert.doesNotMatch(panel(), /총예산/);
    await new Promise(r=>setTimeout(r,0));
  }finally{ w.close(); }
});

// ── 비용이 보이는 곳 정리(2026-10-05 UX 점검) ──
test('쓴 돈 적기: 여행 전 날에는 일자 카드에 버튼이 없고, 오늘·지난 날에는 있고, ⋮ 메뉴에는 늘 있다', { skip: noJsdom }, async () => {
  const w=boot();
  try{
    const spot=(n)=>`{name:'${n}',city:'M',lat:40.41,lng:-3.69}`;
    withTrip(w, `[{spots:[${spot('A')}]},{spots:[${spot('B')}]},{spots:[${spot('C')}],costItems:[{id:'ci1',title:'점심',kind:'FOOD',amount:12000,payState:'PAID'}]}]`);
    w.eval(`trip().start='2026-10-25'; travelClock=()=>({todayISO:'2026-10-26',nowMin:600}); render();`);
    const cards=()=>[...w.document.querySelectorAll('.dayCard')];
    assert.ok(cards()[0].querySelector('.dayItem.add'), '지난 날');
    assert.ok(cards()[1].querySelector('.dayItem.add'), '오늘');
    assert.equal(cards()[2].querySelector('.dayItem.add'), null, '여행 전 날에는 매일 같은 버튼을 두지 않는다');
    assert.ok(cards()[2].querySelector('.dayItem:not(.add)'), '이미 적은 쓴 돈은 그대로 보인다');
    // ⋮ 메뉴에는 날에 상관없이 있다 — 데스크톱에는 하단 바가 없어 다른 길이 없다
    const menuBtn=(c)=>[...c.querySelectorAll('.actionMenuPanel button')].find(b=>/쓴 돈 적기/.test(b.textContent));
    for(const c of cards()) assert.ok(menuBtn(c), '⋮ 메뉴의 쓴 돈 적기');
    menuBtn(cards()[2]).click();
    assert.equal(w.document.getElementById('placeCostDialog').open, true);
    assert.equal(w.document.getElementById('placeCostTitle').textContent, '쓴 돈');
    assert.match(w.document.getElementById('placeCostFor').textContent, /Day 3/);
    // 날짜 없는 여행은 오늘을 판정할 수 없다 — 버튼은 두지 않고 ⋮ 메뉴만
    w.document.getElementById('placeCostDialog').close();
    w.eval(`trip().start=''; render();`);
    assert.equal(w.document.querySelectorAll('.dayCard')[0].querySelector('.dayItem.add'), null);
    await new Promise(r=>setTimeout(r,0));
  }finally{ w.close(); }
});

test('장소 편집기: 비용 줄은 상세 설정 밖의 기본 영역에 있고, 비용이 있어도 상세 설정을 펴지 않는다', { skip: noJsdom }, async () => {
  const w=boot();
  try{
    withTrip(w, `[{spots:[{name:'식당',city:'M',cat:'food',lat:40.41,lng:-3.69,cost:30,cur:'EUR'}]}]`);
    w.eval('openSpotModal(0,0)');
    const btn=w.document.getElementById('spotCostBtn');
    assert.equal(!!btn.closest('#spotAdvanced'), false, '상세 설정 안에 숨기지 않는다');
    assert.equal(w.document.getElementById('spotAdvanced').open, false, '비용 때문에 상세 설정이 열리지 않는다');
    assert.match(btn.textContent, /€30/);
    w.document.getElementById('spotCancel').click();
    w.eval('openSpotModal(0,-1)');   // 새 장소에도 같은 줄
    assert.equal(!!w.document.getElementById('spotCostBtn').closest('#spotAdvanced'), false);
    assert.match(w.document.getElementById('spotCostBtn').textContent, /비용 적기/);
    assert.doesNotMatch(w.document.getElementById('spotAdmHelp').textContent, /상세 설정의 비용/, '안내가 옛 위치를 말하지 않는다');
    await new Promise(r=>setTimeout(r,0));
  }finally{ w.close(); }
});

test('하단 ＋ 장소 추가는 고른 날 → 고른 장소의 날 → 오늘 → 첫날 순으로 날을 정한다', { skip: noJsdom }, async () => {
  const w=boot();
  try{
    const spot=(n)=>`{name:'${n}',city:'M',lat:40.41,lng:-3.69}`;
    withTrip(w, `[{spots:[${spot('A')}]},{spots:[${spot('B')}]},{spots:[${spot('C')}]}]`);
    w.eval(`trip().start='2026-10-25'; render();`);
    const day=()=>w.eval('defaultAddDay()');
    w.eval(`travelClock=()=>({todayISO:'2026-08-01',nowMin:600});`);
    assert.equal(day(), 0, '여행 전이고 고른 것이 없으면 첫날');
    w.eval(`travelClock=()=>({todayISO:'2026-10-27',nowMin:600});`);
    assert.equal(day(), 2, '오늘이 여행 안이면 오늘');
    w.eval(`selectedSpot={di:1,si:0}; selectedRef=trip().days[1].spots[0]; selectedRefOf=selectedSpot;`);
    assert.equal(day(), 1, '고른 장소의 날이 오늘보다 앞선다');
    w.eval(`activeDay=1;`);
    assert.equal(day(), 0, '보는 날을 골랐으면 그 날이 가장 앞선다');
    await new Promise(r=>setTimeout(r,0));
  }finally{ w.close(); }
});

test('모바일 하단 비용: 버튼이 지금 상태를 말하고, 시트는 쓴 돈 적기·예산 정하기로 이어진다', { skip: noJsdom }, async () => {
  const w=boot();
  try{
    const spot=(n,cost)=>`{name:'${n}',city:'M',lat:40.41,lng:-3.69${cost!=null?`,cost:${cost}`:''}}`;
    withTrip(w, `[{spots:[${spot('A')}]},{spots:[${spot('B')}]}]`, 1);
    w.eval(`trip().start='2026-08-01'; travelClock=()=>({todayISO:'2026-08-01',nowMin:600}); render();`);
    const el=(id)=>w.document.getElementById(id);
    assert.equal(el('mobileCosts').textContent.trim(), '비용', '아직 아무것도 없으면 이름만');
    w.eval(`trip().days[0].spots[0].cost=300000; trip().budget={amount:1000000}; render();`);
    assert.equal(el('mobileCosts').textContent.trim(), '비용 · 남은 ₩70만');
    assert.match(el('mobileCosts').getAttribute('aria-label'), /남은 예산 ₩700,000/, '스크린리더는 줄이지 않은 금액을 듣는다');
    w.eval(`trip().budget={amount:100000}; render();`);
    assert.equal(el('mobileCosts').textContent.trim(), '비용 · ₩20만 초과', '넘으면 숨기지 않는다');
    w.eval(`delete trip().budget; render();`);
    assert.equal(el('mobileCosts').textContent.trim(), '비용 · ₩30만');
    // 시트 — 보는 날이 있으니 쓴 돈을 바로 적을 수 있다
    el('mobileCosts').click();
    assert.equal(el('mobileCostDialog').open, true);
    assert.match(el('mobileBudget').textContent, /예산 정하기/);
    el('mobileAddSpend').click();
    assert.equal(el('mobileCostDialog').open, false);
    assert.equal(el('placeCostDialog').open, true);
    assert.match(el('placeCostFor').textContent, /Day 1/, '보고 있는 날에 적는다');
    el('placeCostDialog').close();
    // 예산 정하기 — 여행 설정이 열리고 포커스가 예산 칸에 있다
    el('mobileCosts').click(); el('mobileBudget').click();
    assert.equal(el('mobileCostDialog').open, false);
    assert.equal(el('tripModalBg').classList.contains('show'), true);
    assert.equal(w.document.activeElement.id, 'tripBudget');
    el('tripCancel').click();
    // 예산이 있으면 '고치기'
    w.eval(`trip().budget={amount:500000}; render();`);
    el('mobileCosts').click();
    assert.match(el('mobileBudget').textContent, /예산 고치기/);
    el('mobileCostClose').click();
    // 어느 날인지 모르면(여행 전·전체 일정) 쓴 돈 버튼 대신 이유를 말한다
    w.eval(`activeDay=0; trip().start='2026-10-25'; travelClock=()=>({todayISO:'2026-08-01',nowMin:600}); render();`);
    el('mobileCosts').click();
    assert.equal(el('mobileAddSpend'), null);
    assert.match(el('mobileCostBody').textContent, /여행이 시작되면|날을 고르면/);
    await new Promise(r=>setTimeout(r,0));
  }finally{ w.close(); }
});

// ═══ feat/ux-structure-audit (2026-10-16) — AC-1~AC-19 중 웹 배선 ═══
// 기준은 `.claude/agent-work/spec.md`의 AC와 "## 결정"이다.

// ── F-1 (AC-1·AC-2·AC-13) 수동 가격 ──
function carWithManualPrice(cur) {
  const w = boot();
  const day = (d) => new Date(Date.now() + d * 86400000).toISOString().slice(0, 10);
  withTrip(w, `[{mode:'car',startAt:'09:00',spots:[]}]`);
  w.eval(`trip().bookings=[{id:'car1',type:'car',title:'RecordGo Compact',price:320,cur:'${cur}',
    start:'${day(30)}',end:'${day(34)}',carPickupCode:'PMI',carClass:'compact',transmission:'automatic',
    url:'https://www.recordrentacar.com/en/',track:true,refundable:true}];`);
  w.eval(`openBookingModal('car1')`);
  return w;
}
const recordManual = (w, text) => {
  w.document.getElementById('bkManualPrice').value = text;
  w.document.getElementById('bkManualSave').click();
  return w.eval(`JSON.parse(JSON.stringify(recOf('car1')))`);
};

test('통합(AC-1·AC-2): 수동 가격 "189.50"은 189.5 EUR로, "1.234,56"은 1234.56으로, "250"은 250으로 기록된다', { skip: noJsdom }, () => {
  for (const [text, expected] of [['189.50', 189.5], ['1.234,56', 1234.56], ['250', 250], ['1,234.56', 1234.56], ['12,50', 12.5]]) {
    const w = carWithManualPrice('EUR');
    try {
      const rec = recordManual(w, text);
      assert.equal(rec.obs.length, 1, `${text}: 관측 한 건`);
      assert.equal(rec.obs[0].price, expected, `${text} → ${expected} (예전에는 18950처럼 소수점이 사라졌다)`);
      assert.equal(rec.obs[0].cur, 'EUR', '예약 통화 그대로');
      const offer = rec.offers.find((o) => o.manual);
      assert.equal(offer.price, expected, '오퍼에도 같은 값');
      assert.equal(offer.cur, 'EUR');
      assert.equal(w.document.getElementById('bkManualPriceErr'), null, '오류 문장이 없다');
    } finally { w.close(); }
  }
});

test('통합(AC-2 실패·AC-13): 수동 가격이 비었거나 읽을 수 없으면 칸 옆에 이유가 남고, 기록하지 않고, 칸을 고치면 지워진다', { skip: noJsdom }, () => {
  for (const bad of ['', 'abc', '0', '-5', '189.555']) {
    const w = carWithManualPrice('EUR');
    try {
      const input = w.document.getElementById('bkManualPrice');
      const rec = recordManual(w, bad);
      assert.ok(!rec.obs || rec.obs.length === 0, `${JSON.stringify(bad)}는 기록되지 않는다`);
      const err = w.document.getElementById('bkManualPriceErr');
      assert.ok(err, `${JSON.stringify(bad)}: 칸 옆 오류가 있다`);
      assert.equal(err.getAttribute('role'), 'alert');
      assert.match(err.textContent, /확인한 가격/);
      assert.equal(input.getAttribute('aria-invalid'), 'true');
      assert.ok((input.getAttribute('aria-describedby') || '').includes('bkManualPriceErr'));
      assert.equal(w.document.activeElement, input, '그 칸에 포커스가 간다');
      // 칸을 고치면 이유가 지워진다
      input.value = '189.50';
      input.dispatchEvent(new w.Event('input', { bubbles: true }));
      assert.equal(w.document.getElementById('bkManualPriceErr'), null, '고치면 지워진다');
      assert.equal(input.getAttribute('aria-invalid'), null);
    } finally { w.close(); }
  }
});

test('통합(AC-1): 원화 예약에 소수 가격은 받지 않는다 — 189.50원이 18950원이 되지 않는다', { skip: noJsdom }, () => {
  const w = carWithManualPrice('KRW');
  try {
    const rec = recordManual(w, '189.50');
    assert.ok(!rec.obs || rec.obs.length === 0);
    assert.ok(w.document.getElementById('bkManualPriceErr'));
  } finally { w.close(); }
});

// ── F-2 (AC-3·AC-4) 후보를 일정에 넣었는데 표시 저장이 실패하면 ──
function candidateScene(handler) {
  const w = boot();
  const calls = [];
  w.eval(`user={id:'u1'}; store.trips=[{id:'t1',name:'스페인',start:'2026-10-25',days:[{title:'',spots:[{name:'기존'}]},{title:'',spots:[]}]}];
    store.activeId='t1'; activeDay=1; syncMeta={t1:{revision:3,status:'clean'}};
    tripRoles={t1:{role:'EDITOR',count:2,owner:false}}; candTripId='t1'; candRows=[];`);
  w.sb = { rpc: async (name, args) => {
    calls.push([name, args]);
    if (name === 'manage_trip_candidate') return handler(args, calls.filter((c) => c[0] === 'manage_trip_candidate').length);
    return { data: name === 'list_trip_candidates' ? [] : true, error: null };
  } };
  w.eval(`sb=window.sb; TC_API.rpc=window.sb.rpc`);
  const U1 = '11111111-1111-4111-8111-111111111111', U2 = '22222222-2222-4222-8222-222222222222';
  w.eval(`tripMembers=[{user_id:'${U1}',display_name:'민수',me:true,status:'ACTIVE'},{user_id:'${U2}',display_name:'지민',me:false,status:'ACTIVE'}];`);
  return { w, calls, U1, U2 };
}
const uxToastText = (w) => w.document.getElementById('toast').firstChild.textContent;
const uxToastButtons = (w) => [...w.document.querySelectorAll('#toast button')].map((b) => b.textContent);
const uxSpotNames = (w, d) => JSON.parse(w.eval(`JSON.stringify(store.trips[0].days[${d}].spots.map(s=>s.name))`));

test('통합(AC-3): 표시 저장이 실패해도 장소는 일정에 남고, "넣었어요"와 "표시만 못 했어요"를 함께 말한다 — 다시 눌러도 두 번 들어가지 않는다', { skip: noJsdom }, async () => {
  let fail = true;
  const { w, calls } = candidateScene(() => fail ? { data: null, error: { message: 'Failed to fetch' } } : { data: true, error: null });
  try {
    await w.eval(`scheduleCandidate({id:7,title:'카사 바트요',note:'가우디',lat:41.39,lng:2.16})`);
    pickDayOption(w, 2); await tickAsync();
    assert.deepEqual(uxSpotNames(w, 1), ['카사 바트요'], '장소는 일정에 들어간다');
    const msg = uxToastText(w);
    assert.match(msg, /Day 2에 넣었어요/, '넣었다는 말');
    assert.match(msg, /후보 표시만/, '실패한 것은 표시뿐이라는 말');
    assert.notEqual(msg, '변경을 저장하지 못했어요', '그 한 줄만 나오지 않는다');
    assert.deepEqual(uxToastButtons(w), ['표시 다시 시도'], '다시 시도할 길');

    // 다시 '일정에 넣기'를 눌러도 장소를 또 넣지 않는다 — 날짜 목록도 열지 않고 표시만 다시 한다
    w.document.getElementById('modePicker').open = false;
    const before = calls.filter((c) => c[0] === 'manage_trip_candidate').length;
    await w.eval(`scheduleCandidate({id:7,title:'카사 바트요',note:'가우디',lat:41.39,lng:2.16})`);
    await tickAsync();
    assert.equal(w.document.getElementById('modePicker').open, false, '이미 들어간 장소라 날짜를 다시 묻지 않는다');
    assert.deepEqual(uxSpotNames(w, 1), ['카사 바트요'], '두 번 들어가지 않는다');
    assert.equal(calls.filter((c) => c[0] === 'manage_trip_candidate').length, before + 1, '표시만 다시 시도한다');

    // 연결이 돌아와 토스트의 '표시 다시 시도'를 누르면 표시가 저장되고 성공을 말한다
    fail = false;
    [...w.document.querySelectorAll('#toast button')].find((b) => b.textContent === '표시 다시 시도').click();
    await tickAsync();
    assert.deepEqual(uxSpotNames(w, 1), ['카사 바트요'], '재시도 뒤에도 한 번만');
    assert.doesNotMatch(uxToastText(w), /표시만 저장하지 못했어요/);
    const last = calls.filter((c) => c[0] === 'manage_trip_candidate').pop();
    assert.deepEqual(last[1], { p_candidate_id: 7, p_action: 'SCHEDULE', p_value: '2' });
    assert.equal(w.eval(`store.trips[0].days[1].spots[0].candidateId`), 7, '재시도 키가 문서에 남는다');
  } finally { w.close(); }
});

test('통합(AC-3 실패): 서버가 200 {ok:false}(이미 지워진 후보)를 줘도 장소는 남고 사실대로 말하며, 다시 눌러도 두 번 들어가지 않는다', { skip: noJsdom }, async () => {
  const { w, calls } = candidateScene(() => ({ data: false, error: null }));
  try {
    await w.eval(`scheduleCandidate({id:7,title:'카사 바트요'})`);
    pickDayOption(w, 2); await tickAsync();
    assert.deepEqual(uxSpotNames(w, 1), ['카사 바트요'], '장소는 일정에 남는다');
    assert.match(uxToastText(w), /Day 2에 넣었어요/);
    assert.match(uxToastText(w), /이미 지워져서/, '후보가 이미 없다고 사실대로 말한다');
    assert.doesNotMatch(uxToastText(w), /^일정에 넣었어요$/, '성공이라고 말하지 않는다');
    assert.ok(calls.some((c) => c[0] === 'list_trip_candidates'), '목록을 새로 불러온다');

    for (let i = 0; i < 2; i++) {
      await w.eval(`scheduleCandidate({id:7,title:'카사 바트요'})`);
      await tickAsync();
    }
    assert.deepEqual(uxSpotNames(w, 1), ['카사 바트요'], '몇 번을 다시 눌러도 장소는 한 번이다');
  } finally { w.close(); }
});

test('통합(AC-3 실패): 보기 권한으로 표시가 거절되면 서버가 말한 이유를 함께 전한다', { skip: noJsdom }, async () => {
  const { w } = candidateScene(() => ({ data: null, error: { code: '42501', apiCode: 'FORBIDDEN', status: 403, message: '보기 권한으로는 후보 상태를 바꿀 수 없어요.' } }));
  try {
    await w.eval(`scheduleCandidate({id:7,title:'카사 바트요'})`);
    pickDayOption(w, 2); await tickAsync();
    assert.deepEqual(uxSpotNames(w, 1), ['카사 바트요']);
    assert.match(uxToastText(w), /Day 2에 넣었어요/);
    assert.match(uxToastText(w), /보기 권한으로는 후보 상태를 바꿀 수 없어요/, '서버 문장이 그대로');
  } finally { w.close(); }
});

test('통합(AC-4): 자유시간 분리에서 표시 저장이 실패하면 실패 안내가 남고 성공 토스트가 덮지 않는다 — 다시 눌러도 세 줄이 두 번 들어가지 않는다', { skip: noJsdom }, async () => {
  let fail = true;
  const { w, calls, U1, U2 } = candidateScene(() => fail ? { data: null, error: { message: 'Failed to fetch' } } : { data: true, error: null });
  try {
    const cand = `{id:9,title:'캄프 누',must_count:1,ok_count:0,pass_count:1,reactions:[
      {user_id:'${U1}',name:'나',reaction:'MUST',me:true},{user_id:'${U2}',name:'지민',reaction:'PASS',me:false}]}`;
    await w.eval(`splitCandidate(${cand})`);
    pickDayOption(w, 2); await tickAsync();
    assert.deepEqual(uxSpotNames(w, 1), ['캄프 누', '자유시간', '다시 만나기'], '분리 세 줄은 일정에 들어간다');
    const msg = uxToastText(w);
    assert.doesNotMatch(msg, /같은 시간에 나란히 넣었어요/, '성공 토스트가 실패 안내를 덮지 않는다');
    assert.match(msg, /후보 표시만/);
    assert.match(msg, /Day 2에 넣었어요/);

    const before = calls.filter((c) => c[0] === 'manage_trip_candidate').length;
    w.document.getElementById('modePicker').open = false;
    await w.eval(`splitCandidate(${cand})`);
    await tickAsync();
    assert.equal(w.document.getElementById('modePicker').open, false, '날짜를 다시 묻지 않는다');
    assert.equal(uxSpotNames(w, 1).length, 3, '다시 눌러도 세 줄이 여섯 줄이 되지 않는다');
    assert.equal(calls.filter((c) => c[0] === 'manage_trip_candidate').length, before + 1);

    fail = false;
    [...w.document.querySelectorAll('#toast button')].find((b) => b.textContent === '표시 다시 시도').click();
    await tickAsync();
    assert.equal(uxSpotNames(w, 1).length, 3);
    assert.match(uxToastText(w), /같은 시간에 나란히 넣었어요/, '표시까지 끝났을 때만 성공을 말한다');
  } finally { w.close(); }
});

test('통합(AC-4 실패): 분리에서 200 {ok:false}여도 성공 토스트로 덮이지 않는다', { skip: noJsdom }, async () => {
  const { w, U1, U2 } = candidateScene(() => ({ data: false, error: null }));
  try {
    await w.eval(`splitCandidate({id:9,title:'캄프 누',must_count:1,ok_count:0,pass_count:1,reactions:[
      {user_id:'${U1}',name:'나',reaction:'MUST',me:true},{user_id:'${U2}',name:'지민',reaction:'PASS',me:false}]})`);
    pickDayOption(w, 2); await tickAsync();
    assert.equal(uxSpotNames(w, 1).length, 3);
    assert.doesNotMatch(uxToastText(w), /같은 시간에 나란히 넣었어요/);
    assert.match(uxToastText(w), /이미 지워져서/);
  } finally { w.close(); }
});

test('통합(AC-3): 성공하면 예전처럼 한 줄로 말하고 SCHEDULE이 한 번 나간다', { skip: noJsdom }, async () => {
  const { w, calls } = candidateScene(() => ({ data: true, error: null }));
  try {
    await w.eval(`scheduleCandidate({id:7,title:'카사 바트요'})`);
    pickDayOption(w, 2); await tickAsync();
    assert.equal(uxToastText(w), '일정에 넣었어요');
    assert.equal(calls.filter((c) => c[0] === 'manage_trip_candidate').length, 1);
  } finally { w.close(); }
});

// ── F-7 (AC-10·AC-11) 날짜 목록 ──
test('통합(AC-10): 후보를 넣을 날은 prompt()가 아니라 날짜 목록이고, 보던 날이 먼저 고른 상태다', { skip: noJsdom }, async () => {
  const { w } = candidateScene(() => ({ data: true, error: null }));
  try {
    let prompted = 0; w.prompt = () => { prompted++; return '1'; };
    w.eval(`activeDay=2`);   // 2일차를 보는 중
    await w.eval(`scheduleCandidate({id:7,title:'카사 바트요'})`);
    assert.equal(prompted, 0);
    const dlg = w.document.getElementById('modePicker');
    assert.equal(dlg.open, true);
    const opts = [...w.document.querySelectorAll('#modePickerList .modeOpt')];
    assert.equal(opts.length, 2);
    assert.match(opts[0].textContent, /^Day 1 · 10\/25/, 'Day N · 날짜');
    assert.equal(opts[1].getAttribute('aria-checked'), 'true', '보던 날(Day 2)이 먼저 고른 상태');
    assert.equal(opts.filter((o) => o.getAttribute('role') !== 'radio').length, 0);
  } finally { w.close(); }
});

test('통합(AC-11): 날짜 목록은 화살표·Home·End로 고르고 Enter(누르기)로 적용하며, Esc·취소는 아무것도 바꾸지 않는다', { skip: noJsdom }, async () => {
  const { w } = candidateScene(() => ({ data: true, error: null }));
  try {
    await w.eval(`scheduleCandidate({id:7,title:'카사 바트요'})`);
    const radios = [...w.document.querySelectorAll('#modePickerList .modeOpt')];
    const key = (el, k) => el.dispatchEvent(new w.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
    key(radios[1], 'ArrowUp');
    assert.equal(radios[0].getAttribute('aria-checked'), 'true', '화살표는 고르기만 한다');
    assert.equal(w.eval(`store.trips[0].days[0].spots.length`), 1, '고르기만으로는 넣지 않는다');
    key(radios[0], 'End');
    assert.equal(radios[1].getAttribute('aria-checked'), 'true');
    key(radios[1], 'Home');
    assert.equal(radios[0].getAttribute('aria-checked'), 'true');
    assert.equal(radios[0].tabIndex, 0, 'Tab 정지는 하나');
    assert.equal(radios[1].tabIndex, -1);
    // 네이티브 Esc는 dialog가 닫는다 — 닫으면 아무것도 들어가지 않는다
    w.document.getElementById('modePicker').close();
    await tickAsync();
    assert.equal(w.eval(`store.trips[0].days.reduce((n,d)=>n+d.spots.length,0)`), 1);
    // 누르면(=Enter) 그 날 맨 뒤에 들어간다
    await w.eval(`scheduleCandidate({id:8,title:'몬주익'})`);
    pickDayOption(w, 1); await tickAsync();
    assert.deepEqual(uxSpotNames(w, 0), ['기존', '몬주익'], '고른 날 맨 뒤');
  } finally { w.close(); }
});

test('통합(AC-10 실패): 보기 권한은 날짜 목록조차 열지 못한다', { skip: noJsdom }, async () => {
  const { w } = candidateScene(() => ({ data: true, error: null }));
  try {
    w.eval(`tripRoles={t1:{role:'VIEWER',count:2,owner:false}}`);
    await w.eval(`scheduleCandidate({id:7,title:'카사 바트요'})`);
    assert.equal(w.document.getElementById('modePicker').open, false);
    assert.equal(w.eval(`store.trips[0].days.reduce((n,d)=>n+d.spots.length,0)`), 1);
  } finally { w.close(); }
});

// ── F-3·F-4 (AC-5·AC-6) 비용 시트 ──
test('통합(AC-5): 결제 상태를 고르지 않은 비용이 있어도 비용 시트에 "미구분"이 없다 — 줄은 "고르지 않음"으로 남는다 (결정 2)', { skip: noJsdom }, () => {
  const w = boot();
  try {
    withTrip(w, `[{title:'D1',spots:[{name:'미술관',lat:40.41,lng:-3.69,cost:18000}]}]`);   // payState 없음 = 고르지 않음
    w.eval('openCostDialog()');
    const text = w.document.getElementById('mobileCostDialog').textContent;
    assert.doesNotMatch(text, /미구분/);
    assert.match(text, /고르지 않음\s*₩18,000/, '금액은 숨기지 않는다 — 결제 완료 + 예정 + 고르지 않음이 전체와 맞는다');
    assert.equal(w.eval(`PAY_STATE_LABEL.NONE`), '고르지 않음');
  } finally { w.close(); }
});

test('통합(AC-6): 비용 내역 줄의 분류 이름이 아홉 가지 모두 편집기 이름(COST_KIND)·iOS 공유 픽스처와 글자까지 같다', { skip: noJsdom }, () => {
  const w = boot();
  try {
    const fixture = JSON.parse(fs.readFileSync(path.join(root, 'ios/TripCanvasTests/Fixtures/cost-labels.json'), 'utf8'));
    assert.equal(fixture.categories.length, 9);
    for (const kind of fixture.categories) {
      const html = w.eval(`costOverviewRow({id:'r-${kind}',date:null,end:null,reservation:'NONE',
        line:{kind:'${kind}',title:'항목',state:'KNOWN',amount:1000,currency:'KRW',payState:'NONE'}})`);
      const holder = w.document.createElement('div'); holder.innerHTML = html;
      const sub = holder.querySelector('.costItemIdentity small').textContent;
      assert.equal(sub, fixture.categoryNames[kind], `${kind}: 비용 내역 줄의 이름`);
      assert.equal(w.eval(`COST_KIND['${kind}'].name`), fixture.categoryNames[kind], `${kind}: 편집기(COST_KIND)와 같다`);
    }
    // 예전 로컬 표의 이름은 어디에도 남지 않는다
    for (const old of ['렌터카', '교통', '입장권']) {
      const names = fixture.categories.map((k) => fixture.categoryNames[k]);
      assert.ok(!names.includes(old) || old === '입장권·관람권', old);
    }
  } finally { w.close(); }
});

// ── F-8 (AC-12·AC-13) 폼 오류는 칸 옆에서 ──
test('통합(AC-12): 로그인 창에서 이메일 형식이 틀리면 이메일 칸 아래에, 비밀번호가 8자 미만이면 그 칸 아래에 이유가 남고 포커스가 가며, 고치면 지워진다', { skip: noJsdom }, async () => {
  const w = boot();
  try {
    w.eval(`openAuthModal()`);
    const email = w.document.getElementById('authEmail'), pass = w.document.getElementById('authPass');
    email.value = 'not-an-email'; pass.value = '12345678';
    w.document.getElementById('authLogin').click();
    await tickAsync();
    const e1 = w.document.getElementById('authEmailErr');
    assert.ok(e1, '이메일 칸 옆 이유');
    assert.equal(e1.getAttribute('role'), 'alert');
    assert.match(e1.textContent, /이메일/);
    assert.equal(w.document.activeElement, email);
    assert.equal(email.getAttribute('aria-invalid'), 'true');
    email.value = 'a@b.co'; email.dispatchEvent(new w.Event('input', { bubbles: true }));
    assert.equal(w.document.getElementById('authEmailErr'), null, '칸을 고치면 이유가 지워진다');

    pass.value = '1234567';
    w.document.getElementById('authSignup').click();
    await tickAsync();
    const e2 = w.document.getElementById('authPassErr');
    assert.ok(e2, '비밀번호 칸 옆 이유');
    assert.match(e2.textContent, /8자 이상/);
    assert.equal(w.document.activeElement, pass);
    pass.value = '12345678'; pass.dispatchEvent(new w.Event('input', { bubbles: true }));
    assert.equal(w.document.getElementById('authPassErr'), null);
    // 서버(=네트워크)는 한 번도 부르지 않았다 — 검증이 먼저 막았다
  } finally { w.close(); }
});

test('통합(AC-13): 재설정 메일 요청에 이메일이 없으면 칸 옆에서 말하고 서버에 보내지 않는다', { skip: noJsdom }, async () => {
  const w = boot();
  try {
    w.eval(`openAuthModal()`);
    w.document.getElementById('authEmail').value = '';
    w.document.getElementById('authReset').click();
    await tickAsync();
    assert.match(w.document.getElementById('authEmailErr').textContent, /이메일/);
    assert.equal(w.document.activeElement, w.document.getElementById('authEmail'));
  } finally { w.close(); }
});

test('통합(AC-13): 새 비밀번호가 8자 미만이면 #resetPassErr, 새 여행 시작일이 비면 #ntStartErr, 빈 준비 메모는 #noteTitleInputErr, 빈 후보 이름은 #candTitleInputErr', { skip: noJsdom }, async () => {
  const w = boot();
  try {
    // 새 비밀번호
    w.eval(`pendingResetToken='tok'; openResetModal()`);
    w.document.getElementById('resetPass').value = '1234567';
    w.document.getElementById('resetSubmit').click();
    await tickAsync();
    assert.match(w.document.getElementById('resetPassErr').textContent, /8자 이상/);
    assert.equal(w.document.activeElement, w.document.getElementById('resetPass'));
    w.document.getElementById('resetCancel').click();

    // 새 여행 시작일
    w.eval(`openNewTrip()`);
    w.document.getElementById('ntStart').value = '';
    w.document.getElementById('ntRun').click();
    assert.match(w.document.getElementById('ntStartErr').textContent, /시작일/);
    assert.equal(w.document.activeElement, w.document.getElementById('ntStart'));
    assert.ok(w.document.getElementById('newTripBg').classList.contains('show'), '창은 닫히지 않는다');
    w.document.getElementById('ntCancel').click();

    // 준비 메모
    w.eval(`openNotes()`);
    w.document.getElementById('noteTitleInput').value = '  ';
    w.document.getElementById('noteBodyInput').value = '';
    w.document.getElementById('noteAdd').click();
    assert.match(w.document.getElementById('noteTitleInputErr').textContent, /메모 제목이나 내용/);
    assert.equal(w.document.activeElement, w.document.getElementById('noteTitleInput'));
    assert.equal(w.eval(`(trip().notes||[]).length`), 0, '저장되지 않는다');

    // 가고 싶은 곳 이름
    w.eval(`user={id:'u1'}; store.trips=[{id:'t1',name:'스페인',days:[{spots:[]}]}]; store.activeId='t1';
      syncMeta={t1:{revision:3,status:'clean'}}; tripRoles={t1:{role:'EDITOR',count:2,owner:false}}; candTripId='t1';`);
    w.document.getElementById('candTitleInput').value = '';
    await w.eval(`addCandidate()`);
    assert.match(w.document.getElementById('candTitleInputErr').textContent, /이름/);
    assert.equal(w.document.activeElement, w.document.getElementById('candTitleInput'));
  } finally { w.close(); }
});

test('통합(AC-13): 저장을 막는 검증 중 토스트만 쓰는 곳이 남지 않는다 — 입력 검증 실패 뒤 곧바로 return하는 toast(…,"#b4342a") 패턴 점검', { skip: noJsdom }, () => {
  const src = fs.readFileSync(path.join(root, 'app.js'), 'utf8').split('\n');
  // 사용자가 쓴 칸을 막는 검증 문장(…해 주세요/…확인해 주세요)을 토스트로만 말하고 바로 return하는 줄
  const offenders = src.map((l, i) => [i + 1, l]).filter(([, l]) =>
    /if\s*\(.*(!title|!name|!email|length<8|!\/\^\\d\{4\}|!target\.includes|!v>0|\(v>0\)).*\)\s*\{?\s*toast\(/.test(l));
  assert.deepEqual(offenders.map(([n, l]) => `${n}: ${l.trim().slice(0, 100)}`), []);
});

// ── F-12 (AC-17) 조사 ──
test('통합(AC-17): 후보 빼기 확인창이 받침에 맞는 조사를 쓴다 — 경복궁을 / 남산타워를, "을(를)"은 없다', { skip: noJsdom }, async () => {
  const w = boot();
  try {
    const asked = [];
    w.confirm = (m) => { asked.push(m); return false; };
    w.eval(`user={id:'u1'}; store.trips=[{id:'t1',name:'서울',days:[{spots:[]}]}]; store.activeId='t1';
      syncMeta={t1:{revision:3,status:'clean'}}; tripRoles={t1:{role:'OWNER',count:2,owner:true}}; candTripId='t1';
      candRows=[]`);
    w.sb = { rpc: async (n) => ({ data: n === 'list_trip_candidates' ? [] : true, error: null }) };
    w.eval(`sb=window.sb; TC_API.rpc=window.sb.rpc`);
    for (const title of ['경복궁', '남산타워']) {
      w.eval(`candRows=[{id:1,title:'${title}',status:'PROPOSED',must_count:0,ok_count:0,pass_count:0,my_reaction:null,
        proposed_by_label:'나',mine:true,created_at:'2026-01-01',reactions:[]}]; drawCandidates();`);
      const removeBtn = [...w.document.querySelectorAll('#candList button')].find((b) => /후보에서 빼기|빼기/.test(b.textContent));
      assert.ok(removeBtn, `${title}: 빼기 버튼`);
      removeBtn.click();
    }
    assert.equal(asked.length, 2);
    assert.match(asked[0], /"경복궁"을 후보에서 뺄까요/);
    assert.match(asked[1], /"남산타워"를 후보에서 뺄까요/);
    for (const m of asked) assert.doesNotMatch(m, /\(를\)|\(을\)/);
  } finally { w.close(); }
});

test('통합(AC-17): 웹 화면 문장에 "을(를)"·"은(는)"·"(으)로"가 남지 않는다 (소스 점검 — 부정 단정 문장은 제외)', () => {
  const lines = fs.readFileSync(path.join(root, 'app.js'), 'utf8').split('\n');
  const hits = lines.map((l, i) => [i + 1, l]).filter(([, l]) =>
    /을\(를\)|은\(는\)|\(으\)로|이\(가\)/.test(l) && !/^\s*(\/\/|\*|\/\*)/.test(l) && !/\/\/.*(을\(를\)|은\(는\))/.test(l));
  assert.deepEqual(hits.map(([n, l]) => `${n}: ${l.trim().slice(0, 100)}`), []);
});

test('통합(AC-17): 건너뛰기·장소 추가 토스트의 조사 — 받침 있음/없음', { skip: noJsdom }, () => {
  const w = boot();
  try {
    for (const [name, expected] of [['경복궁', '경복궁을'], ['남산타워', '남산타워를']]) {
      assert.equal(w.eval(`'${name}'+TC_ADAPT.josa('${name}','을','를')`), expected);
    }
    for (const [n, expected] of [[1, 'Day 1로'], [2, 'Day 2로'], [3, 'Day 3으로'], [6, 'Day 6으로'], [10, 'Day 10으로']]) {
      assert.equal(w.eval(`'Day ${n}'+TC_ADAPT.josa('Day ${n}','으로','로')`), expected, '숫자 끝은 읽는 소리의 받침을 따른다');
    }
    assert.equal(w.eval(`TC_COLLAB.josa('서울','으로','로')`), '로');
  } finally { w.close(); }
});

// ── F-11 (AC-16)·F-13 (AC-19) ──
test('통합(AC-16): 렌더된 화면에도 인라인 패딩·글자 크기를 가진 .btn이 없다 (index.html + 예약 편집기 + 가격 상태)', { skip: noJsdom }, () => {
  const w = carWithManualPrice('EUR');
  try {
    const bad = [...w.document.querySelectorAll('.btn[style]')].filter((el) => /padding|font-size/.test(el.getAttribute('style')));
    assert.deepEqual(bad.map((el) => el.id || el.textContent), []);
    for (const id of ['membersRefresh', 'candRefresh', 'fmtCopy']) {
      const el = w.document.getElementById(id);
      assert.ok(el.classList.contains('sm'), `${id}는 .btn.sm`);
    }
  } finally { w.close(); }
});

test('통합(AC-19): 카카오 말풍선을 열면 닫기 버튼이 "닫기"라는 이름의 type=button이고, 누르면 말풍선이 닫힌다', { skip: noJsdom }, () => {
  const w = boot();
  try {
    let closed = 0, content = null;
    w.kakao = { maps: {
      LatLng: class { constructor(a, b) { this.a = a; this.b = b; } },
      CustomOverlay: class { constructor(o) { content = o.content; } setMap(m) { if (m === null) closed++; } }
    } };
    w.eval(`openKPopup('<b>경복궁</b>', 37.57, 126.98)`);
    assert.ok(content, '말풍선이 만들어진다');
    const btn = content.querySelector('.kclose');
    assert.ok(btn);
    assert.equal(btn.tagName, 'BUTTON');
    assert.equal(btn.getAttribute('type'), 'button');
    assert.equal(btn.getAttribute('aria-label'), '닫기', '스크린리더는 곱하기가 아니라 닫기로 읽는다');
    const before = closed;
    btn.click();
    assert.equal(closed, before + 1, '누르면 닫힌다');
  } finally { w.close(); }
});

test('통합(AC-3 연장): 그룹 제안을 받아들일 때 일부 표시가 실패하면(200 {ok:false} 포함) 장소는 전부 남고 사실대로 말한다', { skip: noJsdom }, async () => {
  const { w } = candidateScene((args) => args.p_candidate_id === 8 ? { data: false, error: null } : args.p_candidate_id === 9 ? { data: null, error: { message: 'boom' } } : { data: true, error: null });
  try {
    await w.eval(`acceptProposal({picks:[{di:1,candidate:{id:7,title:'가'}},{di:1,candidate:{id:8,title:'나'}},{di:1,candidate:{id:9,title:'다'}}]})`);
    assert.deepEqual(uxSpotNames(w, 1), ['가', '나', '다'], '일정에는 전부 들어갔다');
    assert.match(uxToastText(w), /1\/3곳만 표시했어요 — 일정에는 전부 들어갔어요/);
  } finally { w.close(); }
});

// With J 이야기 — 카탈로그가 붙는 장소에만 버튼이 서고, 이름만 같은 다른 도시의 장소에는 서지 않는다(docs/with-j-stories.md)
const STORY_RAW = {
  version: 1, voice: { disclosure: 'AI 음성으로 읽었어요' },
  places: [
    { id: 'seville-plaza-espana', kind: 'PLACE', name: '스페인 광장', localName: 'Plaza de España', lat: 37.3772, lng: -5.9869, radiusM: 300, aliases: [], placeIds: [],
      tracks: [{ id: 'core', role: 'CORE', title: '광장, 핵심만', src: 'seville/plaza-espana-core.mp3', seconds: 95, bytes: 760000, sha256: 'b'.repeat(64), sources: ['P01'], reviewedAt: '2026-10-22' }] },
    { id: 'seville-city', kind: 'CITY', name: '세비야', lat: 37.3891, lng: -5.9845, radiusM: 8000,
      tracks: [{ id: 'intro', role: 'CORE', title: '세비야 소개', src: 'seville/city.mp3', seconds: 150, bytes: 1200000, sha256: 'c'.repeat(64), sources: [], reviewedAt: '2026-10-22' }] }
  ],
  sources: { P01: { title: '세비야 관광청', url: 'https://visitasevilla.es/' } }
};
test('With J 이야기: 세비야 장소에만 버튼이 서고, 마드리드의 같은 이름에는 서지 않는다 · 도시 이야기는 그날 머리에 하나', { skip: noJsdom }, () => {
  const w = boot();
  try {
    withTrip(w, `[{spots:[{name:'스페인 광장',lat:37.3772,lng:-5.9869},{name:'바',lat:37.39,lng:-5.99}]},{spots:[{name:'스페인 광장',lat:40.4233,lng:-3.7122}]}]`);
    w.eval(`storyCatalog=TC_STORIES.normalizeCatalog(${JSON.stringify(STORY_RAW)}); render();`);
    const spotStory = [...w.document.querySelectorAll('.spotMetaItem.story')];
    assert.equal(spotStory.length, 1, '세비야 스페인 광장 한 곳에만');
    const cityStory = [...w.document.querySelectorAll('.dayItem.story')];
    assert.equal(cityStory.length, 1, '세비야 날에만 도시 이야기');
    assert.match(cityStory[0].textContent, /세비야 이야기/);
    spotStory[0].click();
    const dlg = w.document.getElementById('storyDialog');
    assert.equal(dlg.open, true);
    assert.equal(w.document.getElementById('storyTitle').textContent, '스페인 광장');
    const tracks = [...w.document.querySelectorAll('#storyTracks .storyTrack')];
    assert.equal(tracks.length, 1);
    assert.match(tracks[0].textContent, /광장, 핵심만.*1분 35초/);
    // AI 음성이라는 사실과 출처를 숨기지 않는다
    assert.match(w.document.getElementById('storyAbout').textContent, /AI 음성으로 읽었어요 · 출처 1건/);
    assert.equal(w.document.querySelector('#storyAbout a').getAttribute('href'), 'https://visitasevilla.es/');
    // 음성은 창 안에 있다가 창을 닫으면 아래 막대로 옮겨 간다(듣던 것이 이어진다)
    assert.equal(w.document.getElementById('storyAudio').parentNode.id, 'storyPlayerSlot');
    w.document.getElementById('storyClose').click();
    dlg.dispatchEvent(new w.Event('close'));
    assert.equal(w.document.getElementById('storyAudio').parentNode.id, 'storyBarSlot');
    assert.equal(w.document.getElementById('storyBar').hidden, true, '듣는 것이 없으면 막대도 없다');
  } finally { w.close(); }
});

test('With J 이야기: 카탈로그가 없거나 비어 있으면 아무 버튼도 없다', { skip: noJsdom }, () => {
  const w = boot();
  try {
    withTrip(w, `[{spots:[{name:'스페인 광장',lat:37.3772,lng:-5.9869}]}]`);
    w.eval('render();');
    assert.equal(w.document.querySelectorAll('.story').length, 0);
    w.eval(`storyCatalog=TC_STORIES.normalizeCatalog({places:[]}); render();`);
    assert.equal(w.document.querySelectorAll('.story').length, 0);
  } finally { w.close(); }
});

// ── 사진 기록 (photo.js · 2026-11-13) ──
// 사진의 촬영 시각·위치로 찍은 곳과 순서를 지도에 그리고, 원하면 일정 초안으로 만든다. 원본은 어디로도 가지 않는다.
const PHOTO_FIX = require('./photo-fixture.js');
/** 창 안의 File로 — EXIF가 든 JPEG 한 장 */
const photoFile = (w, name, spec) => new w.File([PHOTO_FIX.jpeg(spec)], name, { type: 'image/jpeg' });
const JEJU = [
  ['a1.jpg', { lat: 33.4586, lng: 126.9425, original: '2026:08:01 09:00:00' }],
  ['a2.jpg', { lat: 33.4588, lng: 126.9426, original: '2026:08:01 09:40:00' }],
  ['b1.jpg', { lat: 33.4996, lng: 126.5312, original: '2026:08:01 13:00:00' }],
  ['c1.jpg', { lat: 33.2541, lng: 126.5600, original: '2026:08:02 10:00:00' }]
];
const emptyTrip = (w, start = '2026-08-01') =>
  w.eval(`store.trips.push({id:'__ph__',name:'제주',start:'${start}',days:[{title:'',drive:'',note:'',mode:'car',spots:[]},{title:'',drive:'',note:'',mode:'car',spots:[]}]}); store.activeId='__ph__'; activeDay=0; render();`);

test('사진 기록: 올린 사진은 찍은 곳으로 묶여 요약·빈 지도·지도 엔진·메뉴에 반영되고, 못 올린 사진을 숨기지 않는다', { skip: noJsdom }, async () => {
  const w = boot();
  try {
    emptyTrip(w);
    assert.equal(w.document.getElementById('mapEmpty').hidden, false, '장소도 사진도 없으면 빈 지도 안내다');
    w.eval('openPhotos()');
    assert.ok(w.document.getElementById('photoModalBg').classList.contains('show'));
    assert.equal(w.document.getElementById('photoHave').hidden, true);
    const files = JEJU.map(([n, s]) => photoFile(w, n, s));
    files.push(photoFile(w, 'noloc.jpg', { original: '2026:08:01 12:00:00' }));
    files.push(new w.File([new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])], 'shot.png', { type: 'image/png' }));
    await w.importPhotoFiles(files);
    assert.equal(w.eval('photoState.points.length'), 4);
    assert.match(w.document.getElementById('photoStatus').textContent, /6장 중 4장을 지도에 올렸어요 · 2장은 위치 정보가 없어요/);
    const rows = [...w.document.querySelectorAll('#photoList .photoRow')].map(r => r.querySelector('.photoRowText').textContent);
    assert.equal(rows.length, 2);
    assert.match(rows[0], /8\/1 \(토\) · Day 1찍은 곳 2 · 사진 3장 · 이은 거리 약 \d+km/);
    assert.match(rows[1], /8\/2 \(일\) · Day 2찍은 곳 1 · 사진 1장$/);
    assert.equal(w.document.getElementById('photoHave').hidden, false);
    assert.equal(w.document.getElementById('photoPick').textContent, '사진 더 올리기');
    assert.equal(w.eval('photoStopsShown().length'), 3);
    assert.equal(w.document.getElementById('mapEmpty').hidden, true, '사진 기록만 있어도 지도는 보인다');
    assert.equal(w.eval('desiredEngine()'), 'kakao', '국내에서 찍은 사진뿐이면 국내 지도다');
    assert.equal(w.document.getElementById('photoCount').textContent, '4');
    assert.match(w.document.getElementById('legend').textContent, /사진 찍은 순서/);
    assert.equal(w.eval('trip().days.reduce((n,d)=>n+d.spots.length,0)'), 0, '사진을 올려도 일정은 그대로다');
    assert.equal(w.eval('JSON.stringify(store).includes("33.4586")'), false, '사진 기록은 여행 문서에 들어가지 않는다');
    // 같은 사진을 다시 올리면 늘지 않는다
    await w.importPhotoFiles([photoFile(w, JEJU[0][0], JEJU[0][1])]);
    assert.equal(w.eval('photoState.points.length'), 4);
    assert.match(w.document.getElementById('photoStatus').textContent, /지도에 올릴 수 있는 사진이 없었어요 \(1장\) · 1장은 이미 올린 사진이에요/);
    // N일차는 그 날 찍은 것만
    w.eval('setDayScope(2, ()=>{})');
    assert.equal(w.eval('photoStopsShown().length'), 1);
    assert.deepEqual(JSON.parse(w.eval('JSON.stringify(photoPts(1))')).length, 2);
    // 끄면 지도에서 빠진다
    w.eval('setDayScope(0, ()=>{})');
    const show = w.document.getElementById('photoShow');
    show.checked = false; show.dispatchEvent(new w.Event('change'));
    assert.equal(w.eval('photoStopsShown().length'), 0);
    assert.equal(w.document.getElementById('mapEmpty').hidden, false);
    assert.equal(JSON.parse(w.localStorage.getItem('tripcanvas_cfg')).photoLayer, false, '고른 것은 이 기기에 남는다');
  } finally { w.close(); }
});

test('사진 기록: 위치가 하나도 없으면 왜인지 말하고, 해외 사진이 보이면 해외 지도다', { skip: noJsdom }, async () => {
  const w = boot();
  try {
    emptyTrip(w);
    w.eval('openPhotos()');
    await w.importPhotoFiles([photoFile(w, 'k.jpg', { original: '2026:08:01 12:00:00' })]);
    assert.match(w.document.getElementById('photoStatus').textContent, /메신저로 받은 사진·화면 캡처에는 위치가 없어요/);
    assert.equal(w.eval('photoState.points.length'), 0);
    await w.importPhotoFiles([photoFile(w, 'j.jpg', JEJU[0][1]), photoFile(w, 's.jpg', { lat: 37.3772, lng: -5.9869, original: '2026:08:02 10:00:00' })]);
    assert.equal(w.eval('desiredEngine()'), 'google', '카카오는 해외를 못 그린다');
    w.eval('setDayScope(1, ()=>{})');
    assert.equal(w.eval('desiredEngine()'), 'kakao', '그 날 보이는 것이 국내뿐이면 국내 지도');
  } finally { w.close(); }
});

test('사진 기록: 일정으로 만들기는 미리보기를 지나고, 확인해야 저장된다 — 위치는 사진의 것 그대로', { skip: noJsdom }, async () => {
  const w = boot();
  try {
    emptyTrip(w);
    w.eval('openPhotos()');
    await w.importPhotoFiles(JEJU.map(([n, s]) => photoFile(w, n, s)));
    const before = w.eval('store.trips.length');
    w.document.getElementById('photoTarget').value = 'new';
    w.document.getElementById('photoToPlan').click();
    await tickAsync();
    assert.equal(w.document.getElementById('photoModalBg').classList.contains('show'), false);
    assert.ok(w.document.getElementById('pastePvBg').classList.contains('show'));
    assert.equal(w.document.querySelector('#pastePvBg h2').textContent, '📷 사진으로 읽은 일정');
    assert.equal(w.document.getElementById('pvRawBox').hidden, true, '글이 아니라 원문이 없다');
    assert.equal(w.document.getElementById('pvPhotoNote').hidden, false);
    assert.equal(w.document.getElementById('pvCancel').textContent, '← 사진으로');
    assert.equal(w.document.getElementById('pvStart').value, '2026-08-01');
    assert.equal(w.eval('store.trips.length'), before, '미리보기는 저장하지 않는다');
    const names = [...w.document.querySelectorAll('#pvList input.pvName')];
    assert.deepEqual(names.map(n => n.value), ['사진 찍은 곳 1', '사진 찍은 곳 2', '사진 찍은 곳 3']);
    assert.deepEqual([...w.document.querySelectorAll('#pvList .pvTime')].map(t => t.textContent), ['09:00', '13:00', '10:00']);
    assert.match(w.document.querySelector('#pvList .pvChip').textContent, /사진 위치/);
    // 이름을 고쳐도 사진의 자리를 버리고 다시 찾지 않는다
    names[0].value = '성산일출봉'; names[0].dispatchEvent(new w.Event('input'));
    assert.equal(w.eval('pv.rows[0].geo.pick.lat'), w.eval('pv.rows[0].item.lat'));
    w.eval('pvCommit()');
    const t = activeTrip(w);
    assert.equal(w.eval('store.trips.length'), before + 1);
    assert.equal(t.name, '사진으로 만든 여행');
    assert.equal(t.start, '2026-08-01');
    assert.deepEqual(t.days.map(d => d.spots.map(s => s.name)), [['성산일출봉', '사진 찍은 곳 2'], ['사진 찍은 곳 3']]);
    const first = t.days[0].spots[0];
    assert.ok(Math.abs(first.lat - 33.4587) < 1e-3 && Math.abs(first.lng - 126.94255) < 1e-3);
    assert.equal(first.at, undefined, '찍은 시각을 도착 고정으로 넣지 않는다');
    assert.equal(first.stayMin, 40);
    assert.equal(first.desc, '사진 2장 · 09:00–09:40');
    assert.match(toastText(w), /'사진으로 만든 여행'을 만들었어요 · 3곳/);
    // 새 여행에서도 그 사진 기록이 보인다(올렸던 여행의 것도 그대로)
    assert.equal(w.eval('photoState.tripId'), t.id);
    assert.equal(w.eval('photoState.points.length'), 4);
    assert.equal(w.document.getElementById('pastePvBg').classList.contains('show'), false);
  } finally { w.close(); }
});

test('사진 기록: 미리보기에서 물러나면 사진 창으로 돌아가고, 붙여넣기 미리보기는 예전 그대로다', { skip: noJsdom }, async () => {
  const w = boot();
  try {
    emptyTrip(w);
    w.eval('openPhotos()');
    await w.importPhotoFiles(JEJU.map(([n, s]) => photoFile(w, n, s)));
    assert.equal(w.document.getElementById('photoTarget').value, 'overwrite', '빈 여행에서는 이 여행 채우기가 기본이다(붙여넣기와 같은 규칙)');
    w.document.getElementById('photoToPlan').click();
    assert.equal(w.document.getElementById('pvRun').textContent, '이 여행에 채우기');
    w.document.getElementById('pvCancel').click();
    assert.ok(w.document.getElementById('photoModalBg').classList.contains('show'));
    assert.equal(w.document.getElementById('pasteModalBg').classList.contains('show'), false);
    w.document.getElementById('photoClose').click();
    // 채우기로 담으면 그 여행에 들어가고 기록은 그 여행에 그대로다
    w.eval('openPhotos()'); w.document.getElementById('photoToPlan').click(); w.eval('pvCommit()');
    const t = activeTrip(w);
    assert.equal(t.id, '__ph__'); assert.equal(t.name, '제주');
    assert.deepEqual(t.days.map(d => d.spots.length), [2, 1]);
    assert.equal(w.eval('photoState.tripId'), '__ph__');
    // 글 붙여넣기는 사진의 흔적 없이 열린다
    await pastePreview(w, '## Day 1\n- 센소지 | 도쿄', 'new');
    assert.equal(w.document.querySelector('#pastePvBg h2').textContent, '📋 이렇게 읽었어요');
    assert.equal(w.document.getElementById('pvRawBox').hidden, false);
    assert.equal(w.document.getElementById('pvPhotoNote').hidden, true);
    assert.equal(w.document.getElementById('pvCancel').textContent, '← 고쳐 쓰기');
  } finally { w.close(); }
});

test('사진 기록: 지우면 되돌릴 수 있고, 다른 여행의 기록과 섞이지 않으며, 받은 사본에는 올리지 않는다', { skip: noJsdom }, async () => {
  const w = boot();
  try {
    emptyTrip(w);
    w.eval('openPhotos()');
    await w.importPhotoFiles(JEJU.map(([n, s]) => photoFile(w, n, s)));
    w.document.getElementById('photoClear').click();
    assert.equal(w.eval('photoState.points.length'), 0);
    assert.match(toastText(w), /사진 기록 4장을 지웠어요/);
    w.document.querySelector('#toast .toastAct').click();
    assert.equal(w.eval('photoState.points.length'), 4);
    // 찍은 곳 하나만 빼기
    w.eval('removePhotoStop(photoState.trail.days[0].stops[0].id)');
    assert.equal(w.eval('photoState.points.length'), 2);
    // 다른 여행으로 가면 그 여행의 기록(없음)이다
    w.eval(`store.trips.push({id:'__other__',name:'다른 여행',start:'2026-09-01',days:[{title:'',drive:'',note:'',mode:'car',spots:[]}]}); store.activeId='__other__'; render();`);
    assert.equal(w.eval('photoState.tripId'), '__other__');
    assert.equal(w.eval('photoState.points.length'), 0);
    assert.equal(w.document.getElementById('photoCount').hidden, true);
  } finally { w.close(); }
  const shared = bootSharedLink(SHARED_TRIP);
  try {
    shared.eval('openPhotos()');
    assert.equal(shared.document.getElementById('photoModalBg').classList.contains('show'), false);
    assert.match(shared.document.getElementById('toast').textContent, /받은 사본에는 사진을 올릴 수 없어요/);
  } finally { shared.close(); }
});

test('설정: 저장해 둔 설정(AI로 읽기·사진 기록 보이기)을 다시 열 때 실제로 읽는다', { skip: noJsdom }, () => {
  const w = boot('http://localhost/', { tripcanvas_cfg: JSON.stringify({ aiParse: true, model: 'claude-haiku-4-5-20251001', photoLayer: false }) });
  try {
    assert.equal(w.eval('cfg.aiParse'), true, '시작 묶음의 loadCfg는 선언 전이라 조용히 실패했다 — 선언 뒤에서 한 번 더 읽는다');
    assert.equal(w.eval('cfg.model'), 'claude-haiku-4-5-20251001');
    assert.equal(w.eval('photoState.show'), false);
  } finally { w.close(); }
  const fresh = boot();
  try { assert.equal(fresh.eval('photoState.show'), true, '고른 적이 없으면 보인다'); } finally { fresh.close(); }
});
