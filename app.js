// ───────────────── 저장소 ─────────────────
const LS_KEY = 'tripcanvas_v1';
const ONBOARD_KEY='tripcanvas_onboarded_v1';
const THEME_KEY='tripcanvas_theme_v1';
let firstVisit=false;
// 주소가 할 일을 들고 왔으면(공유·초대·재설정·가입 확인) 처음 화면으로 덮지 않는다 — 받은 사람은 대개 처음 오는 사람이라
// 처음 화면이 공유받은 여행·초대 창을 가렸고, 그 주 버튼을 누르면 초대 위에 새 여행 창이 겹쳤다(2026-10-03 UX 검토).
let arrivedByLink=false;
try{ const raw=localStorage.getItem(LS_KEY),saved=raw&&JSON.parse(raw); firstVisit=!localStorage.getItem(ONBOARD_KEY)&&(!saved||!Array.isArray(saved.trips)||saved.trips.every(isSampleTrip)); }catch(_){ firstVisit=true; }
const OPS_KEY = 'tripcanvas_ops_v1';
// 오류 본문·URL·여행 내용은 기록하지 않고, 운영 진단에 필요한 범주와 상태 코드만 세션에 보관한다.
function reportOperationalError(scope,error,context){
  const entry={at:new Date().toISOString(),scope:String(scope).slice(0,40),code:'unknown'};
  if(error&&typeof error==='object') entry.code=String(error.name||error.status||error.code||'error').slice(0,40);
  if(context&&Number.isFinite(context.status)) entry.status=context.status;
  try{ const rows=JSON.parse(sessionStorage.getItem(OPS_KEY)||'[]'); rows.push(entry); sessionStorage.setItem(OPS_KEY,JSON.stringify(rows.slice(-20))); }catch(_){}
  console.warn(`[TripCanvas:${entry.scope}]`,entry.code);
}
window.addEventListener('error',e=>reportOperationalError('window.error',e.error));
window.addEventListener('unhandledrejection',e=>reportOperationalError('promise.rejection',e.reason));
// 지도 도로색(노랑·주황)과 겹치지 않게 대비 강한 색을 앞(자주 쓰는 초반 일자)에 배치.
// 겹치기 쉬운 코랄·라임·노랑은 뒤로. 경로선·핀·도시색·범례 모두 이 순서를 공유.
const PALETTE = ['#c6482b','#2e5c6e','#3e7a4c','#7b5ea7','#b4506a','#2f7d7d','#8d6e63','#b8650f','#5c7a2f','#a9852b'];   // 주홍·청록·초록·보라·자주·청록회색·브라운·호박·올리브·황토 (종이 바탕 기준)
// ⚠️ 강조색(올리브)과 **다른 축이다** — 여기는 '며칠째인지' 구분하는 범주 색이라 브랜드를 따라가지 않는다.
// UI 장식 아이콘 — 이모지 대신 선 아이콘 한 벌.
// ⚠️ **장소 카테고리·이동수단·날씨 이모지는 여기 없다.** 그건 장식이 아니라 웹·공유 문장·iOS가
// 함께 쓰는 *글자* 어휘라 그대로 둔다(CLAUDE.md 브랜드 절). 여기 있는 것은 버튼·배지처럼
// 화면에만 사는 표시뿐이라 그림으로 바꿔도 밖으로 나가는 글에 영향이 없다.
const ICON_PATHS = {
  menu:'M4 7h16M4 12h16M4 17h16',
  brand:'M4 7l5-2 6 2 5-2v12l-5 2-6-2-5 2zM9 5v12M15 7v12',
  members:'M16 19v-1a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1M22 19v-1a4 4 0 0 0-3-3.9',
  membersDot:'M9 4a3 3 0 1 1 0 6 3 3 0 0 1 0-6z',
  pin:'M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0z',
  pinDot:'M12 7.4a2.6 2.6 0 1 1 0 5.2 2.6 2.6 0 0 1 0-5.2z',
  folder:'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
  gear:'M12 15.2a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4zM19.4 13.5l1.7 1.3-1.7 3-2-.8a7.6 7.6 0 0 1-1.7 1l-.3 2.1h-3.4l-.3-2.1a7.6 7.6 0 0 1-1.7-1l-2 .8-1.7-3 1.7-1.3a7.7 7.7 0 0 1 0-2l-1.7-1.3 1.7-3 2 .8a7.6 7.6 0 0 1 1.7-1L11.7 3h3.4',
  wallet:'M3 9a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM3 11h18M17 15h.01',
  note:'M6 3h9l4 4v14H6zM15 3v4h4M9 12h7M9 16h5',
  link:'M10 13a4 4 0 0 0 5.7 0l2.6-2.6a4 4 0 1 0-5.7-5.7l-1.4 1.4M14 11a4 4 0 0 0-5.7 0L5.7 13.6a4 4 0 1 0 5.7 5.7l1.4-1.4',
  upload:'M12 16V4M8 8l4-4 4 4M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3',
  download:'M12 4v12M8 12l4 4 4-4M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3',
  image:'M4 5h16v14H4zM8.5 10.5a1.3 1.3 0 1 0 0-2.6 1.3 1.3 0 0 0 0 2.6zM5 17l4.5-5 3.5 3.5 2.5-2L19 17',
  bulb:'M9.5 18h5M10 21h4M12 3a6 6 0 0 1 3.5 10.9c-.5.4-.8 1-.8 1.6v.5h-5.4v-.5c0-.6-.3-1.2-.8-1.6A6 6 0 0 1 12 3z',
  eye:'M2.5 12S6 5.8 12 5.8 21.5 12 21.5 12 18 18.2 12 18.2 2.5 12 2.5 12z',
  eyeDot:'M12 9.3a2.7 2.7 0 1 1 0 5.4 2.7 2.7 0 0 1 0-5.4z',
  door:'M14 3H6v18h8M10 12h.01M14 8l4 4-4 4',
  history:'M12 7v5l3.2 1.9M3.5 12a8.5 8.5 0 1 0 2.6-6.1M3.5 4.5V9h4.5',
  pencil:'M4 20h4L19.5 8.5a2.1 2.1 0 0 0-3-3L5 17z',
  trash:'M4 7h16M9 7V5h6v2M6 7l1 13h10l1-13M10 11v6M14 11v6',
  ruler:'M3.5 14.5 14.5 3.5l6 6-11 11zM7 11l2 2M10 8l2 2M13 5l2 2',
  warn:'M12 4.5 2.8 20h18.4zM12 10v4.2M12 17.2h.01',
  fixed:'M9 4h6M12 4v6M7.5 10h9l1.5 5H6zM12 15v5',
  ticket:'M4 8a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2 2 2 0 0 0 0 4 2 2 0 0 1 0 4 2 2 0 0 1-2 2H6a2 2 0 0 1-2-2 2 2 0 0 0 0-4 2 2 0 0 1 0-4zM13 8v8',
  compass:'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18zM15.6 8.4l-2 5.2-5.2 2 2-5.2z',
  chat:'M4 5h16v11H9l-5 4z',
  play:'M8 5.5 18 12 8 18.5z',
  stop:'M6.5 6.5h11v11h-11z',
  home:'M4 11l8-6 8 6M6 10v9h12v-9'
};
/** UI 장식 아이콘 한 조각. 뜻은 곁의 글자가 말하므로 그림은 `aria-hidden`이다. */
function ic(name){
  const d = ICON_PATHS[name];
  if(!d) return '';
  const extra = ICON_PATHS[name+'Dot'];
  return `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/>${extra?`<path d="${extra}"/>`:''}</svg>`;
}

let store = null;
let sb = null, user = null, syncTimer = null;   // Supabase 클라이언트/로그인 사용자/동기화 디바운스
const SYNC_KEY='tripcanvas_synced';             // v1 호환: id 배열을 v2 meta로 1회 흡수
const SYNC_META_KEY='tripcanvas_sync_v2';
let legacySynced=[];
try{ legacySynced=JSON.parse(localStorage.getItem(SYNC_KEY))||[]; }catch(e){}
let syncMeta=TC_SYNC.loadMeta(localStorage.getItem(SYNC_META_KEY),legacySynced);
let suppressCloudOnce=false;
let syncInFlight=0;      // 진행 중인 업로드 수 — 이 사이엔 syncMeta를 통째로 갈아끼우지 않는다
let syncMetaStale=false; // 업로드 중이라 미뤄둔 syncMeta 갱신이 있는지
let syncAccountEpoch=0;
const syncUploads=new Set(); // 같은 계정·여행의 업로드는 하나씩 — 후속 편집은 응답 뒤에 보낸다
function persistSyncMeta(){ try{ localStorage.setItem(SYNC_META_KEY,JSON.stringify(syncMeta)); }catch(e){} updateSaveState(); }
function syncEntry(id){ return syncMeta[id]||(syncMeta[id]={revision:null,status:'new',op:'',hash:''}); }
// ── 함께하기: 역할 캐시 ──
// my_trip_roles 결과(client_id → {role,count,owner}). 로그인 직후·멤버 패널에서 갱신하고 로그아웃하면 비운다.
// 접근 제어의 경계는 DB(RLS·RPC)다 — 여기 값은 화면을 맞추고 서버가 거절할 요청을 미리 막는 데만 쓴다.
let tripRoles={};
// With J 이야기 — 카탈로그는 정적 파일(stories/catalog.json)이고 여행 문서가 아니다(docs/with-j-stories.md).
// ⚠️ 이름은 sw.js의 STORY_CACHE와 같아야 한다 — 서비스 워커가 버전을 올릴 때 이 캐시만 남긴다(test/sw.test.js)
const STORY_CACHE='withj-stories-v1';
let storyCatalog=null, storyNow=null, storyObjectUrl='';
// 실시간 구독 상태 — 로드 직후(updateAuthUI→updateCollabUI→ensureLiveChannel)부터 읽히므로 여기서 선언한다
let liveCh=null, liveKey='', liveT=null, livePending=[], liveOn=false;
// 드래그 중에는 다시 그리지 않는다 — render()가 Sortable 인스턴스를 재생성해
// 목록이 손가락 아래에서 갈린다. 일행의 변경은 드래그가 끝난 뒤에 반영한다.
let dragActive=false;
// 일행이 바꾼 날 — 읽으면(그 날을 열면) 사라진다. 여행 데이터가 아니라 이 탭의 표시 상태다.
let remoteChangedDays=new Set(), presenceT=null;
// onEnd가 못 오는 경우(드래그 도중 다른 경로의 render()로 Sortable이 갈아 끼워짐)의 안전망 —
// 포인터를 떼면 드래그는 끝난 것이다. 이게 없으면 실시간 반영이 영영 멈춘다.
document.addEventListener('pointerup',()=>{ dragActive=false; document.body.classList.remove('spotDragging'); });
document.addEventListener('pointercancel',()=>{ dragActive=false; });
// 자체 실시간 접속(TC_API.realtime)과 서버가 알려 준 선택. /me가 채운다 — 기본은 예전 경로(Supabase)다.
let liveConn=null, liveChoice={provider:'SUPABASE',url:null};
// 멤버 이름표 캐시 (user_id → 이름). 일정에 참여자를 표시하려면 렌더마다 필요해서 여기 둔다 —
// tripRoles와 같은 이유로 파일 위쪽이다(updateCollabUI가 로드 직후 읽는다).
let tripMembers=[], membersFor='';
const JOIN_KEY='tripcanvas_join_v1';   // 초대 수락 대기 토큰 (로그인·메일 인증을 거쳐 돌아와도 참여 흐름이 이어지게)
let pendingJoinToken=null;
// ⚠️ 부팅 해시 라우터(#reset=)가 이 값을 먼저 대입한다 — 아래에 두면 TDZ로 스크립트가 죽는다
let pendingResetToken='';
function myRole(id){ return TC_COLLAB.roleOf(tripRoles, id||(store&&store.activeId), !!user); }
// 읽기전용 보기(#v=)와 보기 권한(VIEWER)을 한 곳에서 판단한다 — 편집 진입점은 전부 이걸 본다
function readOnly(){ return !!viewMode || !TC_COLLAB.canEdit(myRole()); }
// 읽기 전용 링크(#v=)는 만든 순간의 사본이다 — 거절할 때도 그 사실과 갈 길을 같이 말한다.
// 예전 문구('"내 여행으로 저장" 후 이용하세요')는 같이 고치려는 사람을 따로 노는 사본으로 보냈다(2026-10-03 UX 검토).
const VIEW_EDIT_TEXT='읽기 전용 사본이에요 — 고치려면 "내 여행으로 저장"으로 내 사본을 만들고, 같이 고치려면 이 여행 주인에게 초대를 요청하세요';
const VIEW_COLLAB_TEXT='읽기 전용 사본이라 같이 짤 수 없어요 — 편집하려면 이 여행 주인에게 초대를 요청하세요';
function guardEdit(){
  if(viewMode){ toast(VIEW_EDIT_TEXT,'#4f4740'); return false; }
  // 서버에 묻기 전의 로컬 판정도 같은 규칙을 쓴다 — 같은 상황에 두 문장을 두지 않는다.
  if(!TC_COLLAB.canEdit(myRole())){ toast(TC_COLLAB.forbiddenText(null, myRole()),'#4f4740'); return false; }
  return true;
}

function load(){
  const raw=localStorage.getItem(LS_KEY), saved=parseStorePayload(raw);
  if(saved.ok) store=saved.value;
  else if(raw){
    reportOperationalError('local.invalid',new Error('validation'));
    // 거부된 정상 크기 원문은 새 seed로 덮어쓰기 전에 1회 복구본으로 남긴다.
    if(raw.length<=TC_LIMITS.storeBytes) try{ localStorage.setItem('tripcanvas_rejected_backup_v1',raw); }catch(_){}
  }
  if(!store || !store.trips || !store.trips.length){
    const sample=sampleTrip(); store = {trips:[sample], activeId:sample.id};
    save();
  }
  // 실행취소의 기준선은 **연 순간의 문서**다. 비워 두면 첫 save가 기준선만 세우고 쌓지 않아,
  // 앱을 연 뒤 첫 변경(예약 편집·'이대로 조정' 수락)은 되돌릴 수 없었다(2026-10-03 UX 검토).
  if(histLast===null) histLast=JSON.stringify(store);
}
let viewMode=null;   // #v= 읽기전용으로 보는 여행 (저장소에 저장 안 함)
// 다단계 실행취소: save 시점마다 직전 상태를 스택에 보관 (최대 30)
// 다시 하기(redoStack)는 되돌린 상태를 담고, 새 편집이 갈라져 나오면 버린다(2026-10-03 — 되돌린 것을 되살릴 길이 없었다).
let histStack=[], histLast=null, histLock=false, redoStack=[];
let lsDirty=false;   // localStorage 기록이 실패(쿼터 등)해 재시도가 필요한 상태
let _tzMemo=null;   // 시간대 추정 메모(inferredTimeZones) — save()가 먼저 불릴 수 있어 위에 둔다(TDZ)
function save(){
  _tzMemo=null;   // 시간대 추정은 문서에서 읽는다 — 바뀌었을 수 있다
  if(viewMode) return;   // 읽기전용 보기에선 아무것도 저장하지 않음
  const ser=JSON.stringify(store);
  const changed = ser!==histLast;
  // 변경도 없고 밀린 기록도 없으면 완전 무비용 (뷰 전용/비동기 재렌더가 render→save를 타도 no-op).
  // 단, 직전 기록이 실패해 lsDirty면 내용이 그대로여도 재시도한다.
  if(!changed && !lsDirty) return;
  if(changed && !histLock && histLast!==null){   // 내용이 바뀐 경우에만 undo 히스토리에 push
    histStack.push(histLast);
    if(histStack.length>30) histStack.shift();
    redoStack.length=0;   // 새 편집이 갈라져 나왔다 — 되돌렸던 쪽으로 다시 갈 길은 없다
    updateUndoBtn();
  }
  histLast=ser;
  try{ localStorage.setItem(LS_KEY, ser); lsDirty=false; }
  catch(e){ lsDirty=true; toast('저장 공간이 부족해요. 오래된 여행을 내보내고 삭제해 주세요','#b4342a'); }
  cloudSyncActive();
  updateSaveState();
}
// 실행취소는 ☰ 안에만 있으면 실수 직후에 찾지 못한다(2026-10-02 UX 검토) — 되돌릴 것이 있을 때만 헤더에 하나 더 둔다.
// 삭제·최적화처럼 큰 변경은 토스트의 '실행취소'가 따로 있고, 이 버튼은 그 밖의 편집(이동·수정·수단)까지 덮는다.
function updateUndoBtn(){
  const b=document.getElementById('undoBtn'); if(b) b.disabled=!histStack.length;
  const r=document.getElementById('redoBtn'); if(r) r.disabled=!redoStack.length;
  const q=document.getElementById('undoQuick'); if(q) q.hidden=!histStack.length || (typeof viewMode!=='undefined' && !!viewMode);
}
// 사람이 한 일이 아닌 저장(조회 결과를 문서에 캐시해 두는 것)은 실행취소 거리가 아니다 — 쌓지 않고 기준선만 옮긴다.
// 기준선을 연 순간에 세운 뒤로는(load) 이것이 없으면 앱을 열자마자 가격 확인이 헤더에 실행취소를 띄운다.
function saveQuietly(){
  const was=histLock; histLock=true;
  try{ save(); } finally { histLock=was; }
}
/**
 * 일행·다른 기기의 변경을 로컬에 들일 때 감싼다 — 그동안 히스토리를 쌓지 않고, 들인 뒤에는 비운다.
 *
 * **실행취소는 내가 한 것만 되돌린다.** 남의 변경 이전 스냅샷을 남겨 두면 ↩️ 한 번에 그 변경이
 * 통째로 사라지는데, 그때 로컬은 이미 **새 revision**을 들고 있어 서버 CAS도 막지 못한다 —
 * 되돌린 옛 문서가 그대로 올라가 일행의 작업이 없어진다(2026-09-20 재현).
 * iOS는 `undoRevision == revision`으로 같은 것을 막는다(`TripPlanViewModel.canUndo`).
 * @param {()=>void} apply 원격본을 store에 반영하는 동작
 */
function adoptRemote(apply){
  histLock=true;
  try{ apply(); } finally { histLock=false; }
  histStack.length=0; redoStack.length=0; histLast=JSON.stringify(store); updateUndoBtn();
}
/**
 * 히스토리의 한 상태로 store를 갈아 끼운다 — 실행취소·다시 하기가 같은 길을 쓴다.
 * 보던 범위(전체 / N일차)는 같은 여행이면 그대로 둔다 — 'Day 3'에서 되돌리면 '전체'로 튀었다(2026-10-03 UX 검토).
 * @param {string} ser
 */
function restoreHistory(ser){
  const keepTrip=store.activeId, keepDay=activeDay, focused=document.activeElement;
  store=JSON.parse(ser);
  if(!store.trips.find(t=>t.id===store.activeId)) store.activeId=store.trips[0]&&store.trips[0].id;
  // 복원 상태를 localStorage·클라우드에 기록하되, 되돌리기 자체는 히스토리에 새 항목으로 쌓지 않는다.
  // (histLast=null로 save의 "변경 없음" 조기 반환을 우회, histLock으로 push는 억제)
  histLock=true; histLast=null; save(); histLock=false;
  reconcileUndoDeletes();
  activeDay=store.activeId===keepTrip? Math.min(keepDay, trip().days.length) : 0;
  render(); keepFocus(focused);
  if(activeDay) fitDay(activeDay-1); else fitAll();
  updateUndoBtn();
}
/**
 * 무엇을 되돌렸는지 — 두 상태를 비교해 이름 붙인다. 편집 진입점마다 이름을 달지 않아도 모든 변경에 말이 붙는다.
 * 모르면 '마지막 변경'이다. 장소·여행 이름은 넣지 않는다(토스트 한 줄이 길어진다).
 * @param {string} beforeSer 바뀌기 전 @param {string} afterSer 바뀐 뒤 @returns {string}
 */
function historyLabel(beforeSer, afterSer){
  let a, b;
  try{ a=JSON.parse(beforeSer); b=JSON.parse(afterSer); }catch(_){ return '마지막 변경'; }
  const J=JSON.stringify, ids=s=>s.trips.map(t=>t.id);
  if(ids(b).some(id=>!ids(a).includes(id))) return '여행 추가';
  if(ids(a).some(id=>!ids(b).includes(id))) return '여행 삭제';
  const t1=b.trips.find(t=>J(t)!==J(a.trips.find(x=>x.id===t.id)));
  if(!t1) return a.activeId!==b.activeId? '여행 바꾸기' : '마지막 변경';
  const t0=a.trips.find(x=>x.id===t1.id), d0=t0.days||[], d1=t1.days||[];
  if(d1.length!==d0.length) return d1.length>d0.length? '일자 추가' : '일자 삭제';
  const sorted=list=>list.map(x=>J(x)).sort().join('\n');
  const without=(o,k)=>{ const c=Object.assign({},o); delete c[k]; return J(c); };
  const diff=d1.map((d,i)=>i).filter(i=>J(d1[i])!==J(d0[i]));
  if(!diff.length){
    if(J(t1.bookings||[])!==J(t0.bookings||[])) return '예약 수정';
    if(J(t1.notes||[])!==J(t0.notes||[])) return '준비 메모 수정';
    if(J(t1.costItems||[])!==J(t0.costItems||[])) return '비용 수정';   // 보험·유심 같은 여행 단위 비용 — '여행 설정'이 아니다
    return '여행 설정 수정';
  }
  if(diff.length>1 && sorted(d1)===sorted(d0)) return '일자 순서 바꾸기';
  const count=ds=>ds.reduce((n,d)=>n+(d.spots||[]).length,0);
  if(count(d1)!==count(d0)) return count(d1)>count(d0)? '장소 추가' : '장소 삭제';
  if(diff.some(i=>(d1[i].spots||[]).length!==(d0[i].spots||[]).length)) return '장소 옮기기';
  const spotsOf=d=>d.spots||[];
  if(diff.every(i=>J(spotsOf(d1[i]))===J(spotsOf(d0[i])))){   // 장소는 그대로 — 일자 자체를 고쳤다
    if(diff.every(i=>without(d1[i],'costItems')===without(d0[i],'costItems'))) return '비용 수정';
    return diff.every(i=>without(d1[i],'mode')===without(d0[i],'mode'))? '이동수단 바꾸기' : '일자 수정';
  }
  if(diff.every(i=>sorted(spotsOf(d1[i]))===sorted(spotsOf(d0[i])))) return '장소 순서 바꾸기';
  const pairs=[];
  diff.forEach(i=>spotsOf(d1[i]).forEach((s,k)=>{ if(J(s)!==J(spotsOf(d0[i])[k])) pairs.push([spotsOf(d0[i])[k]||{},s]); }));
  if(pairs.length && pairs.every(([p,s])=>without(p,'legMode')===without(s,'legMode'))) return '이동수단 바꾸기';
  if(pairs.length && pairs.every(([p,s])=>without(p,'status')===without(s,'status'))) return '방문 표시';
  const COST_KEYS=['cost','cur','costBasis','costPeople','costPartial','costKind','paidOn','payState','photos'];
  const noCost=o=>{ const c=Object.assign({},o); COST_KEYS.forEach(k=>delete c[k]); return J(c); };
  if(pairs.length && pairs.every(([p,s])=>noCost(p)===noCost(s))) return '비용 수정';
  return '장소 수정';
}
function undo(){
  if(readOnly()) return;
  if(!histStack.length){ toast('되돌릴 작업이 없어요','#4f4740'); return; }
  const cur=JSON.stringify(store), prev=histStack.pop();
  const label=historyLabel(prev, cur);
  const quick=document.getElementById('undoQuick'), fromQuick=!!quick && document.activeElement===quick;
  restoreHistory(prev);
  // 되돌린 것은 다시 할 수 있다 — 단 여행 삭제를 되돌렸다면 다시 하기는 그 여행을 또 지우는 일이라
  // 서버에 삭제 기록을 남겨야 한다(deleteTrip→cloudDelete). 스냅샷 한 장으로는 그걸 못 하니 그때는 두지 않는다.
  if(label==='여행 삭제') redoStack.length=0; else redoStack.push(cur);
  updateUndoBtn();
  toast(`${label}${TC_COLLAB.objParticle(label)} 되돌렸어요`,'#4f4740', redoStack.length? {label:'다시 하기', fn:redo} : undefined);
  // 헤더 실행취소로 마지막 것까지 되돌리면 그 버튼이 숨는다 — 키보드 포커스를 본문에 떨어뜨리지 않고
  // 토스트의 '다시 하기'(없으면 바로 옆 여행 이름)로 옮긴다(2026-10-03 검토)
  if(fromQuick && quick.hidden){
    const next=/** @type {HTMLElement|null} */(document.querySelector('#toast .toastAct')||document.getElementById('tripPickerBtn'));
    if(next){ toastTabArmed=false; next.focus(); }
  }
}
function redo(){
  if(readOnly()) return;
  if(!redoStack.length){ toast('다시 할 작업이 없어요','#4f4740'); return; }
  const cur=JSON.stringify(store), next=redoStack.pop();
  const label=historyLabel(cur, next);
  histStack.push(cur); if(histStack.length>30) histStack.shift();
  restoreHistory(next);
  toast(`${label}${TC_COLLAB.objParticle(label)} 다시 했어요`,'#4f4740',{label:'실행취소', fn:undo});
}
document.addEventListener('keydown',e=>{
  if(document.getElementById('placeDetails')?.open) return;
  const k=e.key.toLowerCase();
  // Ctrl+Y는 윈도우의 다시 하기다 — 맥의 ⌘Y(브라우저 방문 기록)는 가로채지 않는다
  if((e.metaKey||e.ctrlKey)&&(k==='z'||(k==='y'&&e.ctrlKey&&!e.metaKey&&!e.shiftKey))){
    if(e.target.matches('input,textarea,select'))return;   // 입력 중엔 브라우저 기본 동작
    e.preventDefault();
    if(k==='z'&&!e.shiftKey) undo(); else redo();   // ⇧⌘Z · Ctrl+Y = 다시 하기
  }
});

// ───────────────── 탭 간 동기화 ─────────────────
// 탭마다 store를 메모리에 들고 있어서, 다른 탭이 저장하는 순간 이 탭의 store는 낡은 것이 된다.
// 그대로 두면 이 탭의 다음 편집이 상대 탭의 작업을 통째로 덮어쓴다. localStorage가 항상 최신이므로
// 다른 탭의 기록(storage 이벤트는 쓴 탭 자신에겐 안 온다)을 감지하면 그걸 정본으로 받아들인다.
let pendingExternalStore=null;
// 입력·검색·지도 지정 중이면 화면을 뺏지 않는다 (SW 자동 새로고침과 같은 판정)
function isBusyEditing(){
  return pickMode || searching || _importing
    || !!document.querySelector('.modalBg.show') || !!document.querySelector('dialog[open]') || document.getElementById('travel').classList.contains('show');
}
// syncMeta도 탭마다 메모리 사본이다. 안 갱신하면 이 탭이 옛 revision으로 업로드해 헛충돌을 만든다.
function refreshSyncMetaFromStorage(){
  if(syncInFlight){ syncMetaStale=true; return; }   // 업로드 응답을 기다리는 entry 참조가 끊기지 않게 미룬다
  syncMetaStale=false;
  syncMeta=TC_SYNC.loadMeta(localStorage.getItem(SYNC_META_KEY),legacySynced);
}
function adoptExternalStore(raw){
  let parsed=null;
  try{ parsed=parseStorePayload(raw); }catch(e){ reportOperationalError('tab.sync.parse',e); return; }
  if(!parsed.ok){ reportOperationalError('tab.sync.invalid',new Error('validation')); return; }
  const day=activeDay;
  // 다른 탭이 쓴 것에는 그 탭이 pullTrip으로 들인 일행의 변경이 섞여 있을 수 있다 — 이 탭의
  // 옛 스냅샷이 남으면 ↩️ 한 번에 그 변경이 새 revision 위로 되올라간다. 그래서 adoptRemote로 들인다.
  adoptRemote(()=>{
    store=parsed.value;
    // 정규화를 거치면 raw와 문자열이 달라질 수 있으므로 정규화된 형태로 맞춘다.
    // 이러면 뒤이은 render→save가 "변경 없음"으로 조기 반환해 되쓰기·클라우드 에코가 없다.
    histLast=JSON.stringify(store);
    refreshSyncMetaFromStorage();
    const t=trip();
    activeDay=Math.min(day, t&&t.days?t.days.length:1); // 일자 칩은 1부터 센다(0=전체)
    render();
  });
  fitAll();
  toast('다른 탭의 변경을 불러왔어요','#2e5c6e');
}
window.addEventListener('storage',e=>{
  if(viewMode) return;   // 읽기전용 보기(#v=)는 로컬 스토어를 쓰지 않는다
  if(e.key===SYNC_META_KEY){ refreshSyncMetaFromStorage(); return; }
  if(e.key!==LS_KEY || !e.newValue || e.newValue===histLast) return;
  if(isBusyEditing()){
    pendingExternalStore=e.newValue;
    toast('다른 탭에서 일정이 바뀌었어요','#b8650f',{label:'불러오기',fn:()=>{
      const v=pendingExternalStore; pendingExternalStore=null; if(v) adoptExternalStore(v);
    }});
    return;
  }
  adoptExternalStore(e.newValue);
});
// 모바일 헤더 오버플로 메뉴 (부가 동작을 ☰로 접음)
function toggleHdrMenu(e){ if(e) e.stopPropagation(); document.getElementById('hdrMenu').classList.toggle('open'); }
document.addEventListener('click',e=>{
  const m=document.getElementById('hdrMenu'); if(!m||!m.classList.contains('open')) return;
  // '화면'(테마)은 고른 것이 눌린 상태로 바뀌는 것을 보여야 한다 — 닫으면 키보드 포커스도 숨은 버튼에 남는다(2026-10-03)
  if(e.target.closest('#themeChoice')) return;
  if(e.target.closest('#hdrMenu')){ m.classList.remove('open'); return; }   // 항목 선택 → 닫기
  if(!e.target.closest('#moreBtn')) m.classList.remove('open');             // 바깥 클릭 → 닫기
});
// 현재 실행 중인 앱 버전 표시 — 스크립트 태그의 ?v= 를 읽어 자동 반영(릴리스마다 별도 수정 불필요).
// 캐시로 옛 버전이 물려 있으면 그 값이 그대로 보이므로 폰이 최신인지 바로 확인 가능. 탭하면 갱신 확인 후 새로고침.
const APP_VER=(()=>{ const s=document.querySelector('script[src*="app.js?v="]'); const m=s&&s.src.match(/[?&]v=([^&]+)/); return m?decodeURIComponent(m[1]):'dev'; })();
(function(){ const el=document.getElementById('verLabel'); if(!el) return;
  el.textContent='버전 '+APP_VER;
  el.onclick=()=>{ toast('최신 버전 확인 중…','#2e5c6e');
    if('serviceWorker' in navigator){ navigator.serviceWorker.getRegistration().then(r=>{ if(r) r.update(); }).catch(()=>{}); }
    setTimeout(()=>location.reload(),500); };
})();
function trip(){ return viewMode || store.trips.find(t=>t.id===store.activeId) || store.trips[0]; }
function uid(){ return Math.random().toString(36).slice(2,9); }
// 공유 링크/가져오기/AI 파싱으로 외부 데이터가 유입될 수 있으므로 출력 시 항상 이스케이프 (XSS 방어)
function esc(v){ return String(v==null?'':v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function escAttr(v){ return esc(v); }
// href용 URL 스킴 화이트리스트. esc()는 스킴을 막지 못하므로(예: javascript:alert() 는 특수문자가 없어 그대로 통과),
// 외부 유입(공유 링크·가져오기·AI 파싱) 데이터를 href로 낼 땐 반드시 이걸로 검증한다. 허용 안 되면 '' 반환.
function safeUrl(v){ const u=String(v==null?'':v).trim(); try{ return /^https?:$/.test(new URL(u, location.href).protocol) ? u : ''; }catch(e){ return ''; } }
// 누를 것(실행취소·하나 더 담기)이 있는 토스트는 읽고 누를 시간이 필요하다 — 5초 만에 사라졌고, 마우스를 올려도
// 포커스해도 멈추지 않았고, 키보드로는 Tab을 183번 눌러야 닿았다(2026-10-03 UX 검토, WCAG 2.2.1).
// 그래서 더 오래 두고, 마우스나 포커스가 머무는 동안은 사라지지 않고, 뜬 뒤 **다음 Tab 한 번**이면 토스트의 버튼에 닿는다.
// 거기서 다시 Tab을 누르면 원래 있던 자리로 돌아간다.
const TOAST_MS={plain:2200, action:10000};
let toastTimer=null, toastHover=false, toastOrigin=null, toastTabArmed=false;
function hideToast(){
  clearTimeout(toastTimer); toastTimer=null; toastTabArmed=false;
  document.getElementById('toast').style.display='none';
}
function armToastTimer(){
  const t=document.getElementById('toast');
  clearTimeout(toastTimer); toastTimer=null;
  if(t.style.display==='none' || toastHover || t.contains(document.activeElement)) return;   // 머무는 동안은 멈춘다
  toastTimer=setTimeout(hideToast, t.querySelector('.toastAct')? TOAST_MS.action : TOAST_MS.plain);
}
/** @param {string} msg @param {string} [color] @param {{label?:string,fn:()=>void}|{label?:string,fn:()=>void}[]} [action] 하나 또는 여럿 */
function toast(msg, color, action){
  const t=document.getElementById('toast');
  t.innerHTML=''; t.appendChild(document.createTextNode(msg));
  t.style.background=color||'#3e7a4c'; t.style.display='flex';
  const actions=!action? [] : Array.isArray(action)? action : [action];
  actions.forEach(a=>{
    const b=document.createElement('button'); b.type='button'; b.textContent=a.label||'실행취소'; b.className='toastAct';
    b.onclick=()=>{
      const inside=t.contains(document.activeElement), back=toastOrigin;
      hideToast(); a.fn();
      // 키보드로 들어와 눌렀다면 사라진 버튼에 포커스를 남기지 않는다.
      // 동작이 포커스를 옮겨 두었으면 그대로, 이어진 토스트(실행취소 → 다시 하기)가 떴으면 그 버튼으로, 아니면 왔던 자리로.
      if(!inside) return;
      const now=document.activeElement;
      if(now && now!==document.body && now.isConnected && !t.contains(now)) return;
      const next=t.style.display!=='none' && t.querySelector('.toastAct');
      if(next){ toastOrigin=back; toastTabArmed=false; next.focus(); return; }
      if(back && back.isConnected) back.focus();
    };
    t.appendChild(b);
  });
  toastOrigin=null; toastTabArmed=actions.length>0;
  armToastTimer();
}
(function(){
  const t=document.getElementById('toast'); if(!t) return;
  t.addEventListener('mouseenter',()=>{ toastHover=true; clearTimeout(toastTimer); toastTimer=null; });
  t.addEventListener('mouseleave',()=>{ toastHover=false; armToastTimer(); });
  t.addEventListener('focusin',()=>{ clearTimeout(toastTimer); toastTimer=null; });
  t.addEventListener('focusout',e=>{ if(!t.contains(/** @type {Node|null} */(e.relatedTarget))) setTimeout(()=>{ if(window.document) armToastTimer(); },0); });
  // 캡처 단계에서 먼저 본다 — 모달 포커스 가두기(initAccessibility)보다 앞서야 토스트로 건너갈 수 있다
  document.addEventListener('keydown',e=>{
    if(e.key!=='Tab'||e.altKey||e.ctrlKey||e.metaKey||t.style.display==='none') return;
    const acts=Array.from(t.querySelectorAll('.toastAct')); if(!acts.length) return;
    const at=acts.indexOf(/** @type {HTMLButtonElement} */(document.activeElement));
    if(at>=0){
      if(e.shiftKey? at>0 : at<acts.length-1) return;   // 토스트 안의 버튼 사이는 그대로
      toastTabArmed=false;
      // 왔던 자리가 지금도 포커스를 받을 때만 돌려보낸다. 숨었거나(닫힌 메뉴·모달) 본문이었다면 Tab을 막지 않는다 —
      // 막으면 포커스가 토스트에 갇히고, 포커스가 머무는 동안 토스트는 사라지지 않으니 영영 못 빠져나간다(2026-10-03 검토).
      if(toastOrigin && toastOrigin!==document.body && toastOrigin.isConnected){
        toastOrigin.focus();
        if(document.activeElement===toastOrigin){ e.preventDefault(); e.stopImmediatePropagation(); }
      }
      return;
    }
    if(!toastTabArmed || e.shiftKey) return;
    // 모달이 떠 있으면 Tab은 그 안에 갇혀야 한다 — 토스트로 새지 않는다
    const ob=document.getElementById('onboarding');
    if(document.querySelector('.modalBg.show,dialog[open]') || (ob && !ob.hidden)) return;
    toastTabArmed=false; toastOrigin=document.activeElement===document.body? null : /** @type {HTMLElement} */(document.activeElement);
    e.preventDefault(); e.stopImmediatePropagation(); acts[0].focus();
  },true);
})();
// 파괴적 동작 되돌리기용 스냅샷
function snapshot(){ return JSON.parse(JSON.stringify(store)); }
// 상태 변경 진입점: 뮤테이션(fn) 적용 → 재렌더(내부에서 변경분만 저장) → 선택적 지도 포커싱(opts.fit).
// 규칙: **스토어를 바꾸면 commit(), 뷰(activeDay 등)만 바꾸면 render().**
// ⚠️ `render()`는 저장하지 않는다 — 그리기만 한다. 예전에는 마지막 줄에서 save()를 불렀는데,
//    그래서 이름표 하나 갱신하려고 render()를 부르면 클라우드 동기화까지 돌았다(`ensureMembers`의 주의).
//    commit()을 거치지 않고 스토어를 바꾸는 곳(원격 당겨오기·충돌 해결)은 **직접 save()를 부른다.**
function commit(fn, opts){
  const focused=document.activeElement;
  if(typeof fn==='function') fn();
  save();      // 데이터가 바뀌었다 — 저장은 여기서 한다
  render();    // 화면은 그 결과를 보일 뿐이다
  keepFocus(focused);
  if(opts && opts.fit) opts.fit();
}
/**
 * 토스트의 '실행취소' — 스냅샷으로 돌아가되 보던 범위(전체 / N일차)는 지킨다(2026-10-03 — 되돌리면 '전체'로 튀었다).
 * 지우면서 범위를 바꾼 동작(일자 삭제)은 그 전의 범위를 `scope`로 넘긴다.
 * @param {any} snap @param {number} [scope]
 */
function undoWith(snap, scope){
  const keepTrip=store.activeId, keepDay=scope==null? activeDay : scope;
  commit(()=>{ store=snap; reconcileUndoDeletes(); activeDay=store.activeId===keepTrip? Math.min(keepDay, trip().days.length) : 0; },
    {fit:()=>{ if(activeDay) fitDay(activeDay-1); else fitAll(); }});
}
/**
 * 다시 그리기가 지운 요소와 같은 역할의 새 요소 — 같은 id, 아니면 같은 onclick(같은 동작·같은 자리)을 가진 것.
 * 닫힌 ⋮ 메뉴 안에 있으면 그 메뉴 단추를 준다(닫힌 메뉴 안의 버튼은 포커스를 받지 못한다).
 * @param {Element|null} el @returns {HTMLElement|null}
 */
function sameRoleElement(el){
  if(!el || !el.getAttribute) return null;
  let twin=el.id? document.getElementById(el.id) : null;
  const oc=!twin && el.getAttribute('onclick');
  if(oc) twin=Array.from(document.querySelectorAll('[onclick]')).find(x=>x.getAttribute('onclick')===oc)||null;
  if(!twin || twin===el) return null;
  const closed=twin.closest('details:not([open])');
  return closed? closed.querySelector('summary') : /** @type {HTMLElement} */(twin);
}
/**
 * 다시 그린 뒤에도 키보드 포커스를 잃지 않게 — 누른 버튼이 다시 그리기에 지워졌으면 같은 역할의 새 버튼으로 옮긴다.
 * 전에는 담기·수단 바꾸기·저장·삭제 뒤마다 포커스가 문서 본문으로 떨어졌다(2026-10-03 UX 검토, WCAG 2.4.3).
 * 더 알맞은 자리(담은 장소 행·다음 행)가 있는 동작은 commit 뒤에 직접 옮긴다.
 * @param {Element|null} before
 */
function keepFocus(before){
  if(!before || before===document.body || before.isConnected) return;
  const twin=sameRoleElement(before); if(twin) twin.focus({preventScroll:true});
}

// ───────────────── 지도 (해외=Google · 국내=카카오 듀얼 엔진) ─────────────────
const GMAPS_KEY='AIzaSyCE6I2dhqk2jzNvA0ZMzDSuPi7HAfWecAM';   // HTTP 리퍼러 제한으로 보호할 것
const KAKAO_KEY='088123c29d265c5f9cc9ec8d356f54c8';          // 국내 지도·장소검색 (플랫폼 도메인 제한, 카카오맵 활성화된 기존 앱 키)
let map=null, iw=null;        // Google 지도 / 공용 InfoWindow
let kmap=null, kpopupOv=null; // 카카오 지도 / 커스텀 팝업 오버레이
let engine='google';          // 현재 표시 중인 엔진
// 마지막으로 앱이 맞춘 보기({pts,pad,maxZoom} 또는 한 점 {lat,lng}) — 모바일 시트 높이가 바뀌면 새 여백으로 다시 맞춘다.
// 사람이 지도를 만지면 버린다(그때부터는 그 사람의 보기다). 시트 높이 전환 뒤에 다시 맞추는 타이머가 refitT다.
let lastMapView=null, refitT=null;
// ⚠️ activeDay는 보고 있는 일자 칩이다 — **1부터 센다(0=전체)**. 일자 인덱스(di)로 쓸 때는 `activeDay? activeDay-1 : 0`.
let activeDay = 0, markers = [], lines = [], ghostStays = [], pickMode = false, sortables = [];
// 사진 기록(찍은 곳과 지나온 순서) — 여행 문서가 아니라 이 기기의 IndexedDB에 산다. render()가 로드 직후에 읽으므로
// 여기 위쪽에 둔다(아래에 두면 TDZ로 스크립트가 죽는다 — 실시간 전역과 같은 이유).
let photoState={tripId:/** @type {string|null} */(null), points:[], trail:{days:[],undated:[],photos:0}, show:true, persisted:true};
let photoOverlays=[], _phSig='', photoBusy=false, _photoDb=null;
const PHOTO_DB='tripcanvas_photos', PHOTO_STORE='points';
const PHOTO_LINE='#1f6fd6';                 // 일자 색(PALETTE)에 없는 파랑 — 일정의 선과 섞여 보이지 않게
const PHOTO_TRIP_NAME='사진으로 만든 여행';   // 사진에는 여행 이름이 없다 — 사람이 적지 않았을 때의 이름

// 위치 상태는 사람의 말로 — '좌표: 미지정'은 개발자 말투였다(2026-10-03 UX 검토).
// 날 좌표 대신 주소를 보인다(3차 검토 P2-24) — '(33.4591, 126.9405)'로는 맞는 곳인지 알 수 없다. 주소를 모르면 확인만 말한다.
function setCoordHint(lat,lng,extra,addr){
  const el=document.getElementById('coordHint'); if(!el) return;
  const has=!(lat==null||lat===''||!isFinite(+lat));
  el.textContent=!has? '위치: 아직 없어요 — 위에서 검색하거나 지도에서 골라 주세요'
    : `위치 확인됨 ✓${addr?` · ${addr}`:''}${extra||''}`;
  // 위치를 정했으면 '위치를 정해 주세요'(fieldError)를 지운다 — 결과·지도로 고르면 검색 칸에 input이 나지 않아 남아 있었다
  if(has){ const q=document.getElementById('spotSearch'); if(q) clearFieldError(q); }
}
function onMapPick(lat,lng,placeId){
  if(!pickMode)return;
  pickMode=false; updateMapEmpty(); document.getElementById('pickBanner').style.display='none';
  document.getElementById('spotLat').value=lat; document.getElementById('spotLng').value=lng;
  document.getElementById('spotPlaceId').value=placeId||'';   // 탭한 POI가 특정되면 그 id를 쓰고, 아니면 이전 검색값 무효화
  document.getElementById('spotKakaoId').value='';            // 좌표를 새로 찍었으면 예전 카카오 장소 id는 그 장소가 아니다
  setCoordHint(lat,lng);
  fillSpotFromCoords(lat,lng,false,placeId);   // 이름·도시 비어있으면 자동 채움
  document.getElementById('spotModalBg').classList.add('show');
}
// 지도 우클릭/롱프레스 → 그 좌표로 새 장소 추가 모달 (현재 활성 일자, 없으면 1일차)
function addSpotAt(lat,lng,placeId,known){
  if(readOnly()) return;
  const di=activeDay? activeDay-1 : 0;
  openSpotModal(di,-1);
  document.getElementById('spotLat').value=lat; document.getElementById('spotLng').value=lng;
  document.getElementById('spotPlaceId').value=placeId||'';
  document.getElementById('spotKakaoId').value=(known&&known.kakaoId)||'';   // 국내 POI 칩은 무엇을 눌렀는지 안다
  setCoordHint(lat,lng,' · 지도에서 고름',known&&known.addr);
  document.getElementById('spotName').value=''; _namePrefill='';
  if(known&&known.cat) setSpotCat(known.cat);   // 누른 곳의 종류를 안다 — 호텔이면 '오늘 밤 묵어요'도 함께(P1-14)
  const filled=fillSpotFromCoords(lat,lng,true,placeId,known);    // 지정 지점의 장소명·도시 자동 채움
  setTimeout(()=>document.getElementById('spotSearch').focus(),50);
  return filled;
}
// 지도 탭/클릭 → 그 좌표로 장소 추가.
// 폰에는 우클릭이 없어 예전엔 추가 경로가 아예 닿지 않았다(탭은 pickMode에서만 동작).
// 더블탭 확대와 구분해야 하므로 짧게 지연했다가, dblclick·드래그가 오면 취소한다.
const TAP_ADD_DELAY = 260;
let _tapT = null;
function cancelMapTap(){ if(_tapT){ clearTimeout(_tapT); _tapT=null; } }
// 상세 응답은 패널 수명 동안만 보유한다. 여행 문서/로컬 저장/지도 캐시에 넣지 않는다.
let placeDetailsSeq=0, placeDetailsFocus=null;
function closePlaceDetails(){
  ++placeDetailsSeq;
  const dialog=document.getElementById('placeDetails');
  if(dialog.open) dialog.close();
  document.getElementById('placeDetailsContent').replaceChildren();
  document.getElementById('placeDetailsActions').replaceChildren();
  if(placeDetailsFocus?.isConnected) placeDetailsFocus.focus();
}
function placeText(parent,tag,text,className){
  const el=document.createElement(tag); el.textContent=text;
  if(className) el.className=className;
  parent.appendChild(el); return el;
}
function placeLink(parent,label,url){
  const href=safeUrl(url); if(!href) return;
  const a=placeText(parent,'a',label); a.href=href; a.target='_blank'; a.rel='noopener noreferrer';
  return a;
}
function placeButton(parent,label,action){
  const b=placeText(parent,'button',label,'btn'); b.type='button'; b.onclick=action; return b;
}
// 지도로 가는 링크의 이름은 어디로 가는지와 무엇을 볼 수 있는지를 말한다 — '원문 지도에서 보기'는 사용자 말이 아니었다(2026-10-03 P2-24)
function placeSourceLabel(s){ return s.kakaoId? '카카오맵에서 사진·리뷰 보기' : s.placeId? 'Google 지도에서 보기' : '지도에서 이 이름으로 찾아보기'; }
/** 장소 종류 한 줄 — 앱의 종류로 말하고, 제공자의 분류는 한국어일 때만 덧붙인다('역사적 명소'와 'Art museum'이 섞였다, P2-25) */
function placeCategoryText(data){
  const cat=spotCat(data.cat);
  let detail='';
  if(data.kind==='kakao' && data.category){
    const parts=String(data.category).split('>').map(x=>x.trim()).filter(Boolean);
    detail=(parts.length>1? parts.slice(1) : parts).join(' › ');   // '음식점 > 술집 > 칵테일바' → '술집 › 칵테일바'
  }else if(data.category && /[가-힣]/.test(String(data.category))) detail=String(data.category);
  if(cat && detail===cat.name) detail='';   // '☕ 카페 · 카페'처럼 같은 말을 두 번 하지 않는다
  return [cat?`${cat.icon} ${cat.name}`:'', detail].filter(Boolean).join(' · ');
}
function placeSourceURL(s){
  if(s.kakaoId) return 'https://place.map.kakao.com/'+encodeURIComponent(s.kakaoId);
  if(s.placeId) return 'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(s.name||'장소')+'&query_place_id='+encodeURIComponent(s.placeId);
  return 'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent([s.name,s.city].filter(Boolean).join(' '));
}
async function placeRequest(request){
  let timer;
  try{ return await Promise.race([request,new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('network')),15000);})]); }
  finally{clearTimeout(timer);}
}
async function fetchPlaceDetails(s){
  if(s.kakaoId){
    if(s.addr!==undefined && s.phone!==undefined) return {kind:'kakao',...s,cat:s.cat||catFromKakao('',s.category)||undefined};
    const found=await kakaoSearch(s.name,hasLoc(s)?{lat:+s.lat,lng:+s.lng}:null,15);
    if(found.err) throw new Error(found.err);
    const exact=found.list.find(p=>String(p.kakaoId)===String(s.kakaoId));
    const out={kind:'kakao',...s,...(exact||{}),unmatched:!exact};
    if(!out.cat) out.cat=catFromKakao('',out.category)||undefined;
    return out;
  }
  // Google 콘텐츠를 국내 카카오 지도 위에 연결하지 않는다.
  if(!s.placeId || engine==='kakao') return {kind:'saved',...s};
  if(!window.google?.maps?.importLibrary) throw new Error('network');
  const {Place}=await google.maps.importLibrary('places');
  const place=new Place({id:s.placeId,requestedLanguage:'ko'});
  await place.fetchFields({fields:['displayName','formattedAddress','primaryType','types','primaryTypeDisplayName','nationalPhoneNumber','websiteURI','googleMapsURI','businessStatus','regularOpeningHours','currentOpeningHours','rating','userRatingCount','photos','attributions']});
  return {kind:'google',...s,place,name:place.displayName||s.name,addr:place.formattedAddress,phone:place.nationalPhoneNumber,category:place.primaryTypeDisplayName,
    cat:s.cat||catFromGoogle(place.types,place.primaryType)||undefined};
}
function renderPlaceDetails(data,box,seq,ctx){
  const visitWd=ctx&&ctx.weekday!=null? ctx.weekday : null;   // 가는 날의 요일 — 영업시간에서 그날을 짚는다(P2-12)
  const p=data.place;
  document.getElementById('placeDetailsTitle').textContent=data.name||'선택한 장소';
  document.getElementById('placeDetailsProvider').textContent=p?'Google Maps':data.kind==='kakao'?'Kakao':'저장한 장소';
  // 연결된 매장 정보가 없는 저장 장소 — '주소 정보 없음'·'전화번호 정보 없음'을 줄줄이 늘어놓지 않는다.
  // 이 경우 쓸모 있는 것은 위의 '내 일정'(내가 적은 것)이고, 여기서는 찾아볼 길만 남긴다.
  if(!p && data.kind==='saved'){
    if(data.addr) placeText(box,'p',data.addr);
    placeLink(box,'지도에서 이 이름으로 찾아보기',placeSourceURL(data));
    placeText(box,'p','연결된 장소 정보가 없어요 — 이름이 비슷한 다른 곳으로 자동 연결하지 않아요.','hint');
    return;
  }
  if(p) placeText(box,'p',p.rating!=null?`★ ${p.rating} · 평가 ${Number(p.userRatingCount??0).toLocaleString('ko-KR')}개`:'평점 정보 없음');
  { const kind=placeCategoryText(data); if(kind) placeText(box,'p',kind); }
  placeText(box,'p',data.addr||'주소 정보 없음');
  placeText(box,'p',data.phone?'전화 · '+data.phone:'전화번호 정보 없음');
  placeLink(box,placeSourceLabel(data),placeSourceURL(data));
  if(data.kind==='kakao'){
    placeText(box,'p',data.unmatched?'같은 장소의 최신 정보를 찾지 못했어요. 카카오맵에서 확인해 주세요.':'사진·리뷰·영업시간은 카카오맵에서 볼 수 있어요.');
    placeText(box,'p','장소 정보 제공 · Kakao','placeSource'); return;
  }
  if(!p){ placeText(box,'p','연결된 장소 상세정보가 없어요. 이름이 비슷한 주변 장소로 자동 연결하지 않아요.'); return; }
  const website=placeText(box,'p',''); placeLink(website,'공식 홈페이지',p.websiteURI);
  if(p.businessStatus==='CLOSED_PERMANENTLY') placeText(box,'p','폐업으로 표시된 장소예요. 방문 전에 확인해 주세요.');
  else if(p.businessStatus==='CLOSED_TEMPORARILY') placeText(box,'p','임시 휴업으로 표시된 장소예요.');
  // 영업시간은 24시간 표기로 우리가 쓴다 — Google 문구는 자정 마감을 '오전 12:00'이라 정오처럼 읽혔다(P2-12).
  // 시간 구간을 못 받았을 때만 Google 문구를 그대로 보인다.
  const lines=hoursLines(normHours(p.regularOpeningHours));
  const hours=p.currentOpeningHours?.weekdayDescriptions||p.regularOpeningHours?.weekdayDescriptions;
  placeText(box,'h3','영업시간');
  if(lines.length){
    const ul=document.createElement('ul');
    lines.forEach(l=>{
      const li=placeText(ul,'li',`${'일월화수목금토'[l.d]} ${l.text}`);
      if(visitWd===l.d){ li.className='visitDay'; li.append(' · 가는 날'); }
    });
    box.appendChild(ul);
  }
  else if(hours?.length){ const ul=document.createElement('ul'); hours.forEach(h=>placeText(ul,'li',h)); box.appendChild(ul); }
  else placeText(box,'p','영업시간 정보 없음');
  placeText(box,'p','영업시간은 변경될 수 있어요. 예약과 방문 가능 여부는 매장에 확인해 주세요.','hint');
  // 사진 한 장만 요청한다. 원문 링크와 작성자 표시는 사진과 함께 유지한다.
  const photo=p.photos?.find(item=>safeUrl(item.googleMapsURI));
  if(photo){
    const figure=document.createElement('figure'), img=document.createElement('img');
    let uri='';
    try{uri=safeUrl(photo.getURI({maxWidth:720,maxHeight:480}));}catch(e){/* 사진 실패가 기본 정보를 가리지 않는다. */}
    if(uri){
      img.src=uri;
      img.alt=(data.name||'매장')+' 사진'; img.loading='lazy';
      img.onerror=()=>{img.remove();}; figure.appendChild(img);
      const cap=placeText(figure,'figcaption','사진 · ');
      (photo.authorAttributions||[]).forEach(a=>{placeLink(cap,a.displayName||'작성자',a.uri)||placeText(cap,'span',a.displayName||'작성자');});
      placeLink(cap,' · 원본 사진',photo.googleMapsURI); box.prepend(figure);
    }
  }else placeText(box,'p','표시할 사진이 없어요.');
  const reviews=document.createElement('section'); box.appendChild(reviews);
  const load=placeButton(reviews,'리뷰 보기',async()=>{
    load.disabled=true; load.textContent='리뷰를 불러오는 중…';
    try{
      await placeRequest(p.fetchFields({fields:['reviews','attributions']}));
      if(seq!==placeDetailsSeq||!window.document) return;
      reviews.replaceChildren();
      placeText(reviews,'h3','방문자 리뷰');
      placeText(reviews,'p','Google이 관련성 순으로 제공한 일부 리뷰예요.');
      const rows=p.reviews||[];
      if(!rows.length) placeText(reviews,'p','제공되는 리뷰가 없어요.');
      rows.forEach(r=>{
        const article=document.createElement('article'); article.className='placeReview';
        const author=r.authorAttribution||{};
        const avatar=safeUrl(author.photoURI);
        if(avatar){const img=document.createElement('img');img.src=avatar;img.alt='';img.onerror=()=>img.remove();article.appendChild(img);}
        placeLink(article,author.displayName||'작성자',author.uri)||placeText(article,'span',author.displayName||'작성자');
        placeText(article,'p',[r.rating!=null?'★ '+r.rating:'',r.relativePublishTimeDescription].filter(Boolean).join(' · '));
        placeText(article,'p',r.text||'작성된 내용이 없어요.');
        placeLink(article,'원본 리뷰',r.googleMapsURI||p.googleMapsURI||placeSourceURL(data));
        reviews.appendChild(article);
      });
    }catch(e){if(seq!==placeDetailsSeq||!window.document)return;load.disabled=false;load.textContent='리뷰를 불러오지 못했어요 · 다시 시도';}
  });
  const source=placeText(box,'p','Google Maps','placeSource');
  (p.attributions||[]).forEach(a=>{ placeText(source,'span',' · ');placeLink(source,a.provider||'정보 제공자',a.providerURI)||placeText(source,'span',a.provider||'정보 제공자'); });
}
/**
 * 일정에 담긴 장소를 탭했을 때 **내가 적어 둔 것**을 먼저 보인다 — 메모·시각·비용.
 * 연결된 매장 정보가 없는 장소는 예전에 거의 빈 창이었다(2026-09-27 UX 검토). 매장 정보는 그 아래에 이어진다.
 * 사용자 입력이라 전부 textContent로만 넣는다(placeText) — innerHTML을 쓰지 않는다.
 * @param {any} s @param {{di:number,si:number}} at
 */
function placeOwnSection(s,at){
  const sec=document.createElement('section'); sec.className='placeOwn';
  // 남의 여행(받은 사본·보기 권한)을 '내 일정'이라 부르지 않는다(2026-10-03 UX 검토)
  placeText(sec,'h3',`${readOnly()?'이 여행의 일정':'내 일정'} · Day ${at.di+1}${dateOf(at.di)?` · ${dateOf(at.di)}`:''}`);
  const facts=[];
  if(s.at) facts.push(`도착 고정 ${s.at}`);
  if(s.bookAt) facts.push(`예약·입장 ${s.bookAt}`);
  if(s.stayMin!=null) facts.push(s.stayMin?`머묾 ${fmtDur(s.stayMin*60)}`:'바로 이동');
  if(s.cost) facts.push(`비용 ${costWithPeople(s,'cost',costLabel)}`);
  if(facts.length) placeText(sec,'p',facts.join(' · '));
  if(s.desc) placeText(sec,'p',s.desc,'placeMemo');
  placeLink(sec,'예약 링크 열기',s.bookUrl);
  if(!facts.length&&!s.desc&&!safeUrl(s.bookUrl))
    placeText(sec,'p',readOnly()?'적어 둔 메모·시각·비용이 없어요.':'아직 적어 둔 메모·시각·비용이 없어요 — 아래 일정 편집에서 채울 수 있어요.','hint');
  return sec;
}
function openPlaceDetails(s,options={}){
  const dialog=document.getElementById('placeDetails');
  if(!dialog) return;
  const seq=++placeDetailsSeq, tripId=trip().id;
  if(!dialog.open) placeDetailsFocus=document.activeElement;
  const box=document.getElementById('placeDetailsContent'), actions=document.getElementById('placeDetailsActions');
  box.replaceChildren(); actions.replaceChildren();
  document.getElementById('placeDetailsTitle').textContent=s.name||'선택한 장소';
  document.getElementById('placeDetailsProvider').textContent='';
  dialog.oncancel=e=>{e.preventDefault();closePlaceDetails();};
  document.getElementById('placeDetailsClose').onclick=closePlaceDetails;
  // 가는 날 — 일정의 장소면 그날, 검색 중이면 담을 날, 지도에서 누른 곳이면 담길 날. 시작일이 없으면 요일을 모른다.
  const visitDi=options.existing? options.existing.di : options.visitDay!=null? options.visitDay : (activeDay? activeDay-1 : 0);
  const visitIso=isoDateOf(visitDi);
  const visitWd=visitIso? new Date(visitIso+'T00:00:00').getDay() : null;
  if(!dialog.open) dialog.showModal();
  const load=async()=>{
    box.replaceChildren();
    if(options.existing) box.appendChild(placeOwnSection(s,options.existing));   // 내가 적은 것은 기다릴 필요가 없다
    placeText(box,'p','장소 정보를 불러오는 중…');
    try{
      const data=await placeRequest(fetchPlaceDetails(s));
      if(seq!==placeDetailsSeq||!window.document) return;
      box.replaceChildren(); renderPlaceDetails(data,box,seq,{weekday:visitWd});
      if(options.existing) box.prepend(placeOwnSection(s,options.existing));
      // 조회한 상세 응답 전체가 아닌 장소의 기존 식별 정보만 편집기로 넘긴다.
      if(!s.name && data.name) s={...s,name:data.name};
      // 지도에서 담을 때 종류도 함께 — 호텔이면 숙소로(P1-14). 일정의 장소는 갈아 끼우지 않는다(편집 버튼이 같은 장소인지 본다)
      if(!options.existing && !s.cat && data.cat) s={...s,cat:data.cat};
    }catch(e){
      if(seq!==placeDetailsSeq||!window.document) return;
      box.replaceChildren();
      if(options.existing) box.appendChild(placeOwnSection(s,options.existing));   // 매장 정보가 실패해도 내가 적은 것은 보인다
      placeText(box,'p','장소 정보를 불러오지 못했어요. 인터넷 연결을 확인한 뒤 다시 시도해 주세요.');
      placeLink(box,placeSourceLabel(s),placeSourceURL(s));placeButton(box,'다시 시도',load);
    }
  };
  const edit=(fn)=>()=>{
    if(trip().id!==tripId||!guardEdit())return;
    if(options.existing && trip().days[options.existing.di]?.spots[options.existing.si]!==s){
      closePlaceDetails();toast('일정이 바뀌었어요. 장소를 다시 선택해 주세요.');return;
    }
    closePlaceDetails();fn();
  };
  if(!readOnly()){
    if(options.add){
      placeButton(actions,options.addLabel||'일정에 담기',edit(()=>options.add())).classList.add('primary');
      placeButton(actions,'시간·메모 정하고 담기',edit(()=>{ options.select(); document.getElementById('spotSchedule').open=true; document.getElementById('spotAt').focus(); }));
    }else if(!options.select && !options.existing){
      // 지도에서 누른 장소도 검색과 같은 한 번의 확인으로 담는다 — 폼은 시간·메모를 먼저 정하고 싶을 때만
      const di=activeDay? activeDay-1 : 0;
      placeButton(actions,`Day ${di+1}에 담기`,edit(async()=>{
        await addSpotAt(s.lat,s.lng,s.placeId,s.name?s:undefined);
        const nm=document.getElementById('spotName'); if(!nm.value.trim() && s.name) nm.value=s.name;
        document.getElementById('spotSave').onclick();
      })).classList.add('primary');
      placeButton(actions,'시간·메모 정하고 담기',edit(()=>{ addSpotAt(s.lat,s.lng,s.placeId,s.name?s:undefined); document.getElementById('spotSchedule').open=true; setTimeout(()=>document.getElementById('spotAt').focus(),60); }));
    }else placeButton(actions,options.select?'이 장소 선택':'일정 편집',edit(()=>{
      if(options.select) options.select();
      else openSpotModal(options.existing.di,options.existing.si);
    })).classList.add('primary');
    if(!options.select) placeButton(actions,'가고 싶은 곳에 담기',edit(()=>{
      openCandidates({title:s.name||'',note:placeSourceURL(s)});
    }));
  }
  // 듣기는 편집이 아니다 — 보기 전용에서도 연다
  const story=options.existing? storyFor(s) : null;
  if(story) placeButton(actions,'🎧 With J 이야기',()=>{ closePlaceDetails(); openStory(story.id); });
  load();
}
window.openSavedPlace=(di,si)=>{const s=trip().days[di]?.spots[si];if(s)openPlaceDetails(s,{existing:{di,si}});};
function onMapTap(lat,lng,placeId){
  if(pickMode){ onMapPick(lat,lng,placeId); return; }   // 좌표 지정 중이면 그 흐름이 우선(지연 없음)
  if(readOnly()&&!placeId) return;
  // 메뉴가 열려 있으면 이 탭은 '닫기'다 — 닫으려다 장소가 추가되면 안 된다.
  const hm=document.getElementById('hdrMenu');
  if(hm && hm.classList.contains('open')) return;
  cancelMapTap();
  _tapT=setTimeout(()=>{ _tapT=null; if(placeId) openPlaceDetails({lat,lng,placeId}); else addSpotAt(lat,lng,placeId); }, TAP_ADD_DELAY);
}
// 좌표 → {name, city} 한 번의 조회. 국내=카카오 coord2Address(한국어), 해외=구글 Places 인근검색(영어명).
// ── 국내 POI 레이어 ──────────────────────────────────────────────────────────
// 카카오맵 SDK는 바탕 지도의 POI를 눌렀다는 사실도, 그 장소의 id도 주지 않는다
// (Map 이벤트: click/dblclick/rightclick… 전부 좌표뿐). 그래서 좌표로 되짚는 추측이
// 불가피했고, 그 추측이 엉뚱한 상호를 넣었다.
// → 우리가 직접 장소를 조회해 마커로 깔고, 그걸 누르게 한다. 우리가 찍었으니
//   무엇을 눌렀는지 정확히 안다 — 해외의 placeId와 같은 수준이 된다.
const POI_CATS = ['FD6','CE7','AT4','AD5','CT1','MT1','SW8'];   // 음식점·카페·관광명소·숙박·문화시설·마트·지하철역
const POI_MAX_LEVEL = 4;    // 카카오 level은 작을수록 확대. 동네 수준 이상으로 확대했을 때만 표시
const POI_MAX = 60;
const POI_FALLBACK_RADIUS = 500;   // bounds를 못 쓸 때 중심에서 훑을 반경(m)         // 화면이 라벨로 뒤덮이지 않게
let poiOverlays=[], poiSeq=0, poiT=null;

function clearKakaoPOI(){ poiOverlays.forEach(o=>{ try{ o.remove(); }catch(e){} }); poiOverlays=[]; }
function scheduleKakaoPOI(){ clearTimeout(poiT); poiT=setTimeout(refreshKakaoPOI, 350); }   // 이동 중 연타 방지
function refreshKakaoPOI(){
  const S=window.kakao&&kakao.maps&&kakao.maps.services;
  if(engine!=='kakao'||!kmap||!S||!S.Places){ clearKakaoPOI(); return; }
  if(kmap.getLevel()>POI_MAX_LEVEL){ clearKakaoPOI(); return; }   // 넓게 보는 중엔 의미 없음
  const seq=++poiSeq, ps=new S.Places(), found=new Map();
  // 지도가 아직 크기를 못 잡았으면(전환 직후·숨김 상태) getBounds()가 한 점으로 접혀 조회가 0건이 된다.
  // 그때는 중심 반경으로 대신 훑는다.
  const bd=kmap.getBounds(), sw=bd&&bd.getSouthWest(), ne=bd&&bd.getNorthEast();
  const hasArea = !!(sw&&ne) && Math.abs(ne.getLat()-sw.getLat())>1e-6 && Math.abs(ne.getLng()-sw.getLng())>1e-6;
  const opt = hasArea ? {bounds:bd}
    : {location:kmap.getCenter(), radius:POI_FALLBACK_RADIUS, sort:S.SortBy&&S.SortBy.DISTANCE};
  let left=POI_CATS.length;
  const step=()=>{ if(--left>0) return; if(seq!==poiSeq) return; drawKakaoPOI(Array.from(found.values())); };
  POI_CATS.forEach(code=>{
    try{
      ps.categorySearch(code,(data,status)=>{
        if(status===S.Status.OK&&Array.isArray(data)) data.forEach(d=>{ if(d&&d.id&&!found.has(d.id)) found.set(d.id,d); });
        step();
      },opt);
    }catch(e){ step(); }
  });
}
function drawKakaoPOI(list){
  clearKakaoPOI();
  list.slice(0,POI_MAX).forEach(p=>{
    const lat=+p.y, lng=+p.x;
    if(!isFinite(lat)||!isFinite(lng)||!p.place_name) return;
    const el=document.createElement('button');
    el.type='button'; el.className='poiChip';
    el.textContent=p.place_name;                            // 외부 데이터 → textContent (innerHTML 금지)
    el.title=p.road_address_name||p.address_name||p.place_name;
    el.addEventListener('click',ev=>{
      ev.preventDefault(); ev.stopPropagation();
      cancelMapTap();                                       // 지도 탭의 지연 추가와 겹치지 않게
      openPlaceDetails({lat,lng,name:p.place_name,city:cityFromKakaoAddress(p.address_name||p.road_address_name||''),kakaoId:p.id||'',addr:p.road_address_name||p.address_name||'',phone:p.phone||'',category:p.category_name||'',cat:catFromKakao(p.category_group_code,p.category_name)||undefined});
    });
    poiOverlays.push(Engines.kakao.marker(lat,lng,el));
  });
}

// 탭한 자리에서 '가장 가까운' 장소만 인정할 반경. 이보다 멀면 이름을 추측하지 않고 비워 둔다
// (엉뚱한 상호가 채워지는 것보다 빈 칸이 낫다).
const NEAR_POI_RADIUS = 40;
// 국내는 좌표→장소 API가 없어 주소만 나온다. 그래서 여행에 실제로 담기는 카테고리만 좁게 훑어
// 가장 가까운 상호를 찾는다: 음식점·카페·관광명소·숙박·문화시설.
const KAKAO_POI_CATS = ['FD6','CE7','AT4','AD5','CT1'];
function kakaoNearbyPOI(lat,lng){
  return new Promise(resolve=>{
    const S=window.kakao&&kakao.maps&&kakao.maps.services;
    if(!S||!S.Places){ resolve(null); return; }
    const ps=new S.Places(), loc=new kakao.maps.LatLng(+lat,+lng);
    let left=KAKAO_POI_CATS.length, best=null;
    const step=()=>{ if(--left<=0) resolve(best); };
    KAKAO_POI_CATS.forEach(code=>{
      try{
        ps.categorySearch(code,(data,status)=>{
          if(status===S.Status.OK&&data&&data.length){
            const c=data[0], d=Number(c.distance);
            const dist=isFinite(d)?d:NEAR_POI_RADIUS;
            if(c.place_name&&(!best||dist<best.dist)) best={name:c.place_name,dist};
          }
          step();
        },{location:loc, radius:NEAR_POI_RADIUS, sort:S.SortBy&&S.SortBy.DISTANCE});
      }catch(e){ step(); }
    });
  });
}
function reverseSpot(lat,lng,placeId){
  return new Promise(resolve=>{
    if(inKorea({lat:+lat,lng:+lng})){
      loadKakao().then(ok=>{
        if(!ok||!window.kakao||!kakao.maps.services){ resolve({}); return; }
        new kakao.maps.services.Geocoder().coord2Address(+lng,+lat,(res,status)=>{
          let building='', city='';
          if(status===kakao.maps.services.Status.OK&&res&&res.length){
            const r=res[0], a=r.address||{};
            building=(r.road_address&&r.road_address.building_name)||'';
            const one=a.region_1depth_name||'', two=a.region_2depth_name||'';
            const metro=/(특별시|광역시|특별자치시|특별자치도)$/.test(one);
            city= metro? one.replace(/(특별시|광역시|특별자치시|특별자치도)$/,'') : (two.replace(/(시|군)$/,'')||one);
          }
          // 건물명은 '그 건물'이지 '탭한 가게'가 아니다 → 가까운 실제 상호를 우선한다
          kakaoNearbyPOI(lat,lng).then(poi=>{
            resolve({ name:(poi&&poi.name)||building||null, city:city||null });
          }).catch(()=>resolve({ name:building||null, city:city||null }));
        });
      });
    }else{
      if(!window.google||!google.maps){ resolve({}); return; }
      const FIELDS=['displayName','formattedAddress','addressComponents'];
      google.maps.importLibrary('places').then(lib=>{
        const Place=lib&&lib.Place;
        if(!Place){ resolve({}); return; }
        const done=p=>resolve(p? { name:placeName(p)||null, city:cityFromGoogle(p.addressComponents)||null } : {});
        const nearby=()=>{
          // 탭한 POI를 특정하지 못한 경우(빈 자리). 예전엔 반경 100m의 '가장 유명한' 곳을 집어와
          // 엉뚱한 가게가 들어갔다 → 좁은 반경의 '가장 가까운' 곳만 본다.
          const rank=lib.SearchNearbyRankPreference&&lib.SearchNearbyRankPreference.DISTANCE;
          const req={ fields:FIELDS, locationRestriction:{center:{lat:+lat,lng:+lng}, radius:NEAR_POI_RADIUS}, maxResultCount:1, language:'ko' };
          if(rank) req.rankPreference=rank;
          Place.searchNearby(req)
            .then(({places})=>done(places&&places[0]))
            .catch(()=>resolve({}));
        };
        if(placeId){
          try{
            const place=new Place({id:placeId, requestedLanguage:'ko'});   // 검색·장소 정보와 같은 언어
            place.fetchFields({fields:FIELDS}).then(r=>done((r&&r.place)||place)).catch(nearby);
          }catch(e){ nearby(); }
          return;
        }
        nearby();
      }).catch(()=>resolve({}));
    }
  });
}
function reverseCity(lat,lng){ return reverseSpot(lat,lng).then(r=>r.city||null); }
// 도시/그룹 자동 채움(검색 폴백). force거나 비어있거나 자동 프리필 그대로일 때만.
function fillCityFromCoords(lat,lng,force){
  const el=document.getElementById('spotCity'); const at=el.value;
  if(!(force || !at.trim() || at.trim()===(_cityPrefill||'').trim())) return;
  reverseCity(lat,lng).then(city=>{ city=city&&tripCityFor(city,{lat:+lat,lng:+lng}); if(city && el.value===at){ if(city!==at) _anchorPrefill=null; el.value=city; _cityPrefill=city; } });
}
// 검색 결과가 이미 가진 도시명으로 즉시(동기) 채움 — 사용자 입력은 보존.
// 도시가 바뀌면 미리 채운 그날 장소의 위치는 더 이상 그 도시의 기준이 아니다.
function fillCityValue(city){
  if(!city) return;
  const el=document.getElementById('spotCity');
  if(!el.value.trim() || el.value.trim()===(_cityPrefill||'').trim()){ if(el.value!==city) _anchorPrefill=null; el.value=city; _cityPrefill=city; }
}
// 이름 필드 자동 채움. force=false면 사용자 입력 보존(자동 프리필/빈값만 갱신).
// 검색 결과를 직접 고르는 건 명시적 선택이므로 force=true로 기존 값도 덮어쓴다.
function fillNameValue(name, force){
  if(!name) return;
  const el=document.getElementById('spotName');
  if(force || !el.value.trim() || el.value.trim()===(_namePrefill||'').trim()){ el.value=name; _namePrefill=name; }
}
// 지도로 위치 지정 → 이름·도시를 한 번의 조회로 채움. forceCity=true면 도시는 강제 갱신.
function fillSpotFromCoords(lat,lng,forceCity,placeId,known){
  const cityEl=document.getElementById('spotCity'), nameEl=document.getElementById('spotName');
  const cityAt=cityEl.value, nameAt=nameEl.value;
  const cityOK = forceCity || !cityAt.trim() || cityAt.trim()===(_cityPrefill||'').trim();
  const nameOK = !nameAt.trim() || nameAt.trim()===(_namePrefill||'').trim();
  if(!cityOK && !nameOK) return Promise.resolve();
  // known: POI를 눌러 '무엇인지 이미 아는' 경우 — 좌표로 되짚는 추측을 아예 건너뛴다
  // 끝나는 때를 돌려준다 — 장소 정보에서 바로 담을 때 이름·도시가 채워진 뒤에 저장한다
  return (known? Promise.resolve(known) : reverseSpot(lat,lng,placeId)).then(({name,city})=>{
    if(city) city=tripCityFor(city,{lat:+lat,lng:+lng});   // 이 여행이 이미 쓰는 표기로(P2-25)
    if(city && cityOK && cityEl.value===cityAt){ if(city!==cityAt) _anchorPrefill=null; cityEl.value=city; _cityPrefill=city; }
    if(name && nameOK && nameEl.value===nameAt){ nameEl.value=name; _namePrefill=name; }
  }).catch(()=>{});
}
// 한국 지번주소 "시도 시군구 …" → 도시명 (광역시는 시도, 그 외는 시군구에서 시/군 제거)
// cityFromKoreanAddr·placeName·cityFromGoogle은 lib.js가 단일 소스 (Next 검색과 공유)
// 지도도 테마를 따른다(2026-10-03 UX 검토 — 다크 화면에 밝은 지도만 남았다). 구글은 색 구성을 **만들 때만** 정할 수 있어
// 테마가 바뀌면 지도를 같은 자리·배율로 다시 만들고 render()가 표시를 다시 얹는다(표시는 전부 remove()가 있는 손잡이다).
let gmapScheme=null, gmapRebuilding=false;
function googleScheme(){ const CS=google.maps.ColorScheme; return CS? (document.body.classList.contains('theme-dark')? CS.DARK : CS.LIGHT) : null; }
function createGoogleMap(){
  const prev=(map&&typeof map.getCenter==='function')? map : null, scheme=googleScheme();   // 다시 만들 때는 같은 자리·배율로
  // 다시 만들 때는 새 칸에 — 같은 요소에 지도를 또 만들면 이전 지도의 상태가 남아 새 핀을 만들다 죽었다(E2E, 2026-10-03).
  // 이전 칸은 떼지 않고 숨긴다: 떼면 아직 그 지도에 붙은 손잡이(검색 핀 등)의 remove()가 DOM을 못 찾아 죽는다.
  const host=document.getElementById('map'), canvas=document.createElement('div');
  canvas.className='gmapCanvas';
  host.querySelectorAll('.gmapCanvas').forEach(c=>{ c.hidden=true; });
  host.appendChild(canvas);
  map=new google.maps.Map(canvas,{
    center:prev? prev.getCenter() : {lat:40,lng:-3.7}, zoom:prev? prev.getZoom() : 6, mapId:'DEMO_MAP_ID',
    disableDefaultUI:true, zoomControl:true, clickableIcons:true, gestureHandling:'greedy',
    // 확대·축소는 오른쪽 위 — 기본 자리(오른쪽 아래)는 데스크톱 범례(#legend)가 덮어 눌러도 줌이 그대로였다(2026-10-03 UX 검토).
    // 왼쪽 아래는 Google 로고 자리라 쓰지 않는다
    zoomControlOptions:{position:google.maps.ControlPosition.RIGHT_TOP},
    ...(scheme? {colorScheme:scheme} : {})
  });
  gmapScheme=scheme;
  map.addListener('click',e=>{
    // POI 아이콘을 탭하면 e.placeId로 '탭한 그 장소'가 특정된다. 구글 기본 정보창은 막고 우리 흐름으로.
    if(e.placeId){ if(e.stop) e.stop(); onMapTap(e.latLng.lat(), e.latLng.lng(), e.placeId); return; }
    onMapTap(e.latLng.lat(), e.latLng.lng());
  });
  map.addListener('dblclick',cancelMapTap);        // 더블탭 확대를 장소 추가로 오인하지 않게
  map.addListener('drag',cancelMapTap);            // 패닝 중 발생한 탭은 무시
  map.addListener('rightclick',e=>{ if(!pickMode) addSpotAt(e.latLng.lat(), e.latLng.lng()); });
}
/** 테마가 바뀌었으면 구글 지도를 그 색으로 다시 만든다 — 같은 색이면 아무것도 하지 않는다 */
function syncMapTheme(){
  if(!map||typeof google==='undefined'||!google.maps||gmapScheme===googleScheme()) return;
  if(play) stopPlay();   // 재생 표시는 옛 지도에 붙어 있다
  clearOverlays();   // 옛 지도가 살아 있을 때 걷는다
  clearPhotoOverlays();   // 사진 기록도 옛 지도에 붙어 있다 — 새 지도의 첫 idle 뒤 render()가 다시 얹는다
  _ovSig=null;   // 표시는 바뀐 것이 없어도 새 지도에는 없다 — 다시 얹게 한다
  // 막 만든 지도에 바로 핀을 만들면 Google 안에서 죽는다(E2E — 'reading keys'). 첫 idle까지 지도를 준비 안 됨으로 둔다
  gmapRebuilding=true;
  createGoogleMap();
  const fresh=map;   // 그 사이에 또 바뀌면 마지막 지도의 idle만 표시를 얹는다
  google.maps.event.addListenerOnce(fresh,'idle',()=>{ if(fresh!==map) return; gmapRebuilding=false; _ovSig=null; render(); });
}
window.__gmapsReady=function(){
  createGoogleMap();
  iw=new google.maps.InfoWindow();
  render();
  google.maps.event.addListenerOnce(map,'idle',()=>{ if(engine==='google') fitEntry(); });   // 레이아웃 확정 후 초기 포커싱
};
(function(){
  const s=document.createElement('script');
  s.src=`https://maps.googleapis.com/maps/api/js?key=${GMAPS_KEY}&v=weekly&libraries=places,marker&loading=async&callback=__gmapsReady`;
  s.async=true;
  s.onerror=()=>toast('지도를 불러오지 못했어요 — 인터넷 연결을 확인하고 새로고침해 주세요','#b4342a');
  document.head.appendChild(s);
})();
// 카카오 지도 준비 (SDK는 loadKakao가 지연 로드)
async function ensureKakaoMap(){
  if(kmap) return true;
  if(!(await loadKakao())) return false;
  kmap=new kakao.maps.Map(document.getElementById('kmap'),{center:new kakao.maps.LatLng(36.5,127.9), level:12});
  kakao.maps.event.addListener(kmap,'click',me=>onMapTap(me.latLng.getLat(), me.latLng.getLng()));
  kakao.maps.event.addListener(kmap,'dblclick',cancelMapTap);
  kakao.maps.event.addListener(kmap,'drag',cancelMapTap);
  kakao.maps.event.addListener(kmap,'rightclick',me=>{ if(!pickMode) addSpotAt(me.latLng.getLat(), me.latLng.getLng()); });
  kakao.maps.event.addListener(kmap,'idle',scheduleKakaoPOI);   // 이동·확대가 멈추면 그 범위의 장소를 깐다
  return true;
}
// 지금 보는 범위(일자 필터 중이면 그 일자, 아니면 전체)의 좌표 스팟이 '전부' 국내일 때만 카카오.
// 해외 스팟이 하나라도 보이면 카카오는 그 지역을 못 그리므로 구글(전 세계 표시). 일자 이동 시 자동 전환.
// (예: 1일차 국내→카카오, 2일차 해외→구글, 전체 보기(국내+해외)→구글)
function desiredEngine(){
  const days = activeDay ? [trip().days[activeDay-1]] : trip().days;
  let kr=0,n=0;
  days.forEach(d=> d && d.spots.forEach(s=>{ if(hasLoc(s)){ n++; if(inKorea({lat:+s.lat,lng:+s.lng})) kr++; } }));
  // 지도에 보이는 사진 기록도 같이 센다 — 장소가 국내뿐이어도 해외에서 찍은 사진이 보이면 카카오는 그곳을 못 그린다
  photoStopsShown().forEach(s=>{ n++; if(inKorea({lat:s.lat,lng:s.lng})) kr++; });
  return (n>0 && kr===n) ? 'kakao' : 'google';
}
function setEngine(e){
  if(engine===e) return;
  engine=e;
  document.getElementById('map').style.display = e==='google'?'block':'none';
  document.getElementById('kmap').style.display = e==='kakao'?'block':'none';
  if(e==='kakao') scheduleKakaoPOI(); else clearKakaoPOI();
  if(e==='kakao'&&kmap){ kmap.relayout(); }
  setTimeout(()=>fitCurrentView(),60);   // 전환 직후 현재 보는 범위로 포커싱
}
// 현재 보는 범위로 지도 맞춤 — 일자 필터 중이면 그 일자, 아니면 전체
function fitCurrentView(){
  if(activeDay){ const d=trip().days[activeDay-1]; if(d){ const pts=d.spots.filter(hasLoc).map(s=>[s.lat,s.lng]).concat(photoPts(activeDay)); if(pts.length){ fitTo(pts,64,15); return; } } }
  fitAll();
}
// 카카오 커스텀 팝업 (다크 테마, InfoWindow 대체)
function openKPopup(html,lat,lng){
  closeKPopup();
  const w=document.createElement('div'); w.className='kpopup';
  w.innerHTML=`<div class="popupC">${html}</div><button type="button" class="kclose" aria-label="닫기">✕</button>`;
  w.querySelector('.kclose').onclick=closeKPopup;
  kpopupOv=new kakao.maps.CustomOverlay({position:new kakao.maps.LatLng(lat,lng), content:w, yAnchor:1.18, clickable:true});
  kpopupOv.setMap(kmap);
}
function closeKPopup(){ if(kpopupOv){ kpopupOv.setMap(null); kpopupOv=null; } }

// ───────────────── 지도 엔진 어댑터 ─────────────────
// google/kakao 분기를 한 곳으로 격리. 모든 오버레이 핸들은 { remove() } 형태로 통일.
const Engines={
  google:{
    ready(){ return !!map && !gmapRebuilding; },   // 테마로 다시 만든 지도는 첫 idle 전에 핀을 받지 못한다
    // z: 같은 자리에 겹칠 때 위에 올 순서(클수록 위) — 없으면 엔진 기본
    marker(lat,lng,el,onClick,z){
      // 누를 수 있는 핀은 gmpClickable을 켜야 한다 — 지금의 Google 지도(3.66, weekly)는 'gmp-click' 리스너만으로는 핀을 누를 수 있게
      // 하지 않아, 누른 것이 핀을 지나 지도로 떨어졌다(일정 핀을 눌렀는데 '장소 추가'·밑에 있는 가게 정보가 열렸다 — 2026-11-13에 발견).
      const m=new google.maps.marker.AdvancedMarkerElement({map, position:{lat,lng}, content:el, ...(onClick?{gmpClickable:true}:{}), ...(z!=null?{zIndex:z}:{})});
      if(onClick) m.addEventListener('gmp-click',onClick);
      // 다시 만들어 버리는 지도의 핀은 Google이 아직 붙이지 못했을 수 있다 — 떼다 죽어도 버리는 지도라 삼킨다(E2E, 테마 전환 직후)
      return { _m:m, remove(){ try{ m.map=null; }catch(_){ } } };
    },
    polyline(pts,o){
      const opt={map, path:pts, geodesic:true};
      if(o.dashed) Object.assign(opt,{strokeOpacity:0, icons:[{icon:{path:'M 0,-1 0,1', strokeOpacity:o.opacity, strokeColor:o.color, scale:2}, offset:'0', repeat:'14px'}]});
      else Object.assign(opt,{strokeColor:o.color, strokeWeight:o.weight||3, strokeOpacity:o.opacity});
      const l=new google.maps.Polyline(opt);
      return { remove(){ l.setMap(null); } };
    },
    overlay(lat,lng,el){ const m=new google.maps.marker.AdvancedMarkerElement({map, position:{lat,lng}, content:el}); return { remove(){ try{ m.map=null; }catch(_){ } } }; },   // marker()와 같은 이유
    moveMarker(lat,lng,el){ const m=new google.maps.marker.AdvancedMarkerElement({map, position:{lat,lng}, content:el, zIndex:9999}); return { move(la,ln){ m.position={lat:la,lng:ln}; }, remove(){ try{ m.map=null; }catch(_){ } } }; },
    openPopup(html,lat,lng,anchor){ iw.setContent(`<div class="popupC">${html}</div>`); iw.open({map, anchor:anchor&&anchor._m}); },
    closePopup(){ if(iw) iw.close(); },
    // padPx는 숫자(네 변 같게) 또는 {top,right,bottom,left} — 덮인 쪽(모바일 시트·장소 정보)을 더 비운다(mapFitPadding)
    fit(pts,padPx,maxZoom){
      const b=new google.maps.LatLngBounds(); pts.forEach(p=>b.extend({lat:+p[0],lng:+p[1]}));
      const P=padBox(padPx);
      map.fitBounds(b, P);
      // 줌 상한으로 물러날 때는 지도 한가운데를 축으로 줄어 핀이 덮인 쪽으로 밀린다 — 보이는 곳 가운데로 다시 놓는다
      if(maxZoom) google.maps.event.addListenerOnce(map,'idle',()=>{ if(map.getZoom()>maxZoom){ map.setZoom(maxZoom); map.setCenter(gShift(b.getCenter(),P)); } });
    },
    // off: 보이는 곳 가운데로 옮길 만큼의 여백(padBox 모양) — 없으면 지도 한가운데
    panTo(lat,lng,minZoom,off){
      if(minZoom&&map.getZoom()<minZoom) map.setZoom(minZoom);   // 줌을 먼저 정해야 옮길 거리(px)가 맞는다
      const ll=new google.maps.LatLng(lat,lng);
      map.panTo(off? gShift(ll,off) : ll);
    },
    center(lat,lng,zoom){ if(zoom!=null) map.setZoom(zoom); map.setCenter({lat,lng}); },   // 즉시 이동(추적 카메라용)
    relayout(){ google.maps.event.trigger(map,'resize'); },
    waitTiles(timeout){ return new Promise(res=>{ let done=false; const fin=()=>{ if(done) return; done=true; res(); };
      google.maps.event.addListenerOnce(map,'tilesloaded',fin); setTimeout(fin, timeout||1600); }); }
  },
  kakao:{
    ready(){ return !!kmap; },
    marker(lat,lng,el,onClick,z){
      const ov=new kakao.maps.CustomOverlay({position:new kakao.maps.LatLng(lat,lng), content:el, xAnchor:.5, yAnchor:.5, clickable:true, ...(z!=null?{zIndex:z}:{})});
      ov.setMap(kmap);
      if(onClick){ el.style.cursor='pointer'; el.onclick=onClick; }
      return { remove(){ ov.setMap(null); } };
    },
    polyline(pts,o){
      const l=new kakao.maps.Polyline({path:pts.map(p=>new kakao.maps.LatLng(p.lat,p.lng)),
        strokeColor:o.color, strokeWeight:o.dashed?2:(o.weight||3), strokeOpacity:o.opacity, strokeStyle:o.dashed?'dash':'solid'});
      l.setMap(kmap); return { remove(){ l.setMap(null); } };
    },
    overlay(lat,lng,el){ const ov=new kakao.maps.CustomOverlay({position:new kakao.maps.LatLng(lat,lng), content:el, yAnchor:.5, clickable:false}); ov.setMap(kmap); return { remove(){ ov.setMap(null); } }; },
    moveMarker(lat,lng,el){ const ov=new kakao.maps.CustomOverlay({position:new kakao.maps.LatLng(lat,lng), content:el, xAnchor:.5, yAnchor:.5, zIndex:9999}); ov.setMap(kmap); return { move(la,ln){ ov.setPosition(new kakao.maps.LatLng(la,ln)); }, remove(){ ov.setMap(null); } }; },
    openPopup(html,lat,lng){ openKPopup(html,lat,lng); },
    closePopup(){ closeKPopup(); },
    fit(pts,padPx,maxZoom){
      const b=new kakao.maps.LatLngBounds(); pts.forEach(p=>b.extend(new kakao.maps.LatLng(+p[0],+p[1])));
      const P=padBox(padPx);
      kmap.relayout(); kmap.setBounds(b, P.top, P.right, P.bottom, P.left);
      if(maxZoom){ const minLv=Math.max(1,19-maxZoom); if(kmap.getLevel()<minLv){ kmap.setLevel(minLv); const c=kShift(ptsCenter(pts),P); if(c) kmap.setCenter(c); } }
    },
    panTo(lat,lng,minZoom,off){
      if(minZoom){ const lv=Math.max(1,19-minZoom); if(kmap.getLevel()>lv) kmap.setLevel(lv); }   // 레벨을 먼저 — 옮길 거리(px)가 레벨에 달렸다
      const ll=new kakao.maps.LatLng(lat,lng);
      kmap.panTo((off&&kShift({lat,lng},off))||ll);
    },
    center(lat,lng,zoom){ if(zoom!=null) kmap.setLevel(Math.round(Math.max(1,19-zoom))); kmap.setCenter(new kakao.maps.LatLng(lat,lng)); },   // 즉시 이동(추적 카메라용)
    relayout(){ kmap.relayout(); },
    waitTiles(timeout){ return new Promise(res=>{ let done=false; const fin=()=>{ if(done) return; done=true; try{kakao.maps.event.removeListener(kmap,'tilesloaded',fin);}catch(e){} res(); };
      kakao.maps.event.addListener(kmap,'tilesloaded',fin); setTimeout(fin, timeout||1600); }); }
  }
};
function ME(){ return Engines[engine]; }   // 현재 활성 엔진
/** 여백을 네 변으로 — 숫자면 네 변 같게. @param {number|{top:number,right:number,bottom:number,left:number}|null|undefined} pad */
function padBox(pad){
  if(pad&&typeof pad==='object') return {top:+pad.top||0,right:+pad.right||0,bottom:+pad.bottom||0,left:+pad.left||0};
  const p=pad==null?48:+pad; return {top:p,right:p,bottom:p,left:p};
}
/** [[lat,lng],…]를 담는 사각형의 가운데 @param {Array<[number,number]>} pts */
function ptsCenter(pts){
  const la=pts.map(p=>+p[0]), ln=pts.map(p=>+p[1]);
  return {lat:(Math.min(...la)+Math.max(...la))/2, lng:(Math.min(...ln)+Math.max(...ln))/2};
}
// 그 점이 '보이는 곳'(여백 P를 뺀 안쪽) 가운데에 오게 하는 지도 중심. 보이는 곳 가운데는 지도 가운데에서
// ((left-right)/2, (top-bottom)/2)px 떨어져 있으므로, 중심을 그 점에서 반대로 그만큼 옮긴다. 투영이 없으면 null.
function gShift(ll,P){
  const proj=map&&map.getProjection&&map.getProjection(); if(!proj) return ll;
  const s=2**map.getZoom(), p=proj.fromLatLngToPoint(ll);
  return proj.fromPointToLatLng(new google.maps.Point(p.x+(P.right-P.left)/2/s, p.y+(P.bottom-P.top)/2/s));
}
function kShift(pt,P){
  const proj=kmap&&kmap.getProjection&&kmap.getProjection();
  if(!proj||!proj.containerPointFromCoords||!proj.coordsFromContainerPoint) return null;
  const p=proj.containerPointFromCoords(new kakao.maps.LatLng(pt.lat,pt.lng));
  return proj.coordsFromContainerPoint(new kakao.maps.Point(p.x+(P.right-P.left)/2, p.y+(P.bottom-P.top)/2));
}

function cityColors(){
  const m = {}; let i = 0;
  trip().days.forEach(d=>d.spots.forEach(s=>{ if(!(s.city in m)){ m[s.city]=PALETTE[i%PALETTE.length]; i++; } }));
  return m;
}
// 커스텀 핀 DOM (AdvancedMarker content) — 기존 .num-icon 스타일 재사용
function mkPin(color,label,opt,cat,ring){
  const size = opt?22:27;
  const el=document.createElement('div');
  el.className='num-icon'+(ring?' ring':'');
  el.style.cssText=`width:${size}px;height:${size}px;background:${color};${ring?`color:${color};`:''}${opt?'opacity:.75;':''}`;
  el.textContent=label??'';
  // 카테고리는 배지로 붙인다 — 번호(동선 순서)를 대체하지 않게
  if(cat){ const b=document.createElement('span'); b.className='pinCat'; b.textContent=cat.icon; el.appendChild(b); }
  return el;
}
function dateOf(di){
  if(!trip().start) return '';
  const d = new Date(trip().start+'T00:00:00'); d.setDate(d.getDate()+di);
  return `${d.getMonth()+1}/${d.getDate()} (${'일월화수목금토'[d.getDay()]})`;
}
// 소리로 읽을 날짜 — '10/25 (일)'은 스크린리더가 '10 슬래시 25'로 읽는다. 일자 제목(heading)에 실어 날짜로 훑게 한다
function dateSpoken(di){
  if(!trip().start) return '';
  const d = new Date(trip().start+'T00:00:00'); d.setDate(d.getDate()+di);
  return `${d.getMonth()+1}월 ${d.getDate()}일 ${'일월화수목금토'[d.getDay()]}요일`;
}
// 로컬 날짜를 YYYY-MM-DD로 (타임존 밀림 방지)
// di번째 날의 ISO 날짜 (시작일 미설정 시 빈 문자열)
function isoDateOf(di){ if(!trip().start) return ''; const d=new Date(trip().start+'T00:00:00'); d.setDate(d.getDate()+di); return toISO(d); }

// 백그라운드 재렌더(날씨·구간 결과·환율·가격 추적) — 열려 있는 ⋮/보기 메뉴를 닫아버리지 않게
// 메뉴가 닫힐 때까지 미룬다. 사용자 조작(commit)의 render는 그대로 즉시 실행된다.
function bgRender(fn){
  if(document.querySelector('.actionMenu[open],.viewMenu[open]')){ setTimeout(()=>bgRender(fn),800); return; }
  fn();
}
// ── With J 이야기 (docs/with-j-stories.md) ──
// With J가 쓰고 검수한 장소 해설을 일정의 장소에 저절로 붙인다. 붙는 규칙은 stories.js(이름만 같은 다른 도시의 장소에는 붙지 않는다).
// 자동 재생·위치 추적은 하지 않는다 — 사람이 누를 때만 재생한다. 들은 음성은 STORY_CACHE에 담겨 비행기 모드에서도 다시 들린다.
function storyFor(s){ return (storyCatalog&&window.TC_STORIES&&s)? TC_STORIES.storyForSpot(s,storyCatalog) : null; }
function cityStoryFor(day){ return (storyCatalog&&window.TC_STORIES&&day)? TC_STORIES.cityStoryForDay(day,storyCatalog) : null; }
function storyButtonHtml(place, cls, label){
  return `<button type="button" class="${cls}" onclick="event.stopPropagation();openStory('${escAttr(place.id)}')" aria-haspopup="dialog">${esc(label||'🎧 With J 이야기')}</button>`;
}
async function storyCache(){
  try{ return ('caches' in window)? await caches.open(STORY_CACHE) : null; }catch(_){ return null; }   // 사생활 보호 창은 막는다
}
async function loadStories(){
  if(!window.TC_STORIES) return;
  const url='stories/catalog.json', cache=await storyCache();
  let raw=null;
  try{
    const res=await fetch(url,{cache:'no-cache'});
    if(res.ok){ raw=await res.clone().json(); if(cache) cache.put(url,res).catch(()=>{}); }
  }catch(_){ /* 오프라인 — 아래에서 지난번 카탈로그를 읽는다 */ }
  if(!raw && cache){ try{ const hit=await cache.match(url); if(hit) raw=await hit.json(); }catch(_){} }
  if(!raw) return;
  storyCatalog=TC_STORIES.normalizeCatalog(raw);
  if(storyCatalog.places.length) bgRender(renderSidebar);
}
async function sha256Hex(buf){
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256',buf))].map(b=>b.toString(16).padStart(2,'0')).join('');
}
// 담아 둔 사본이 지금 카탈로그의 그 음성인가 — 같은 주소에 다시 만든 음성이 올라오면(2026-10-28 띄어읽기 재합성) 옛 사본을 계속 틀었다.
// 담을 때 지문을 머리글에 적어 두고, 그 전에 담긴 사본만 한 번 해시한다
async function storyFresh(hit, track){
  const tag=hit.headers.get('X-Story-Sha256');
  if(tag) return tag===track.sha256;
  if(!(window.crypto&&crypto.subtle)) return true;
  try{ return await sha256Hex(await hit.clone().arrayBuffer())===track.sha256; }catch(_){ return false; }
}
/** 음성 한 편 — 지금 카탈로그와 같은 사본이 먼저, 없으면 받아서 지문(sha256)을 확인하고 담는다. @returns {Promise<Blob>} */
async function storyBlob(track){
  const url=TC_STORIES.trackUrl(track), cache=await storyCache();
  let stale=null;
  if(cache){
    const hit=await cache.match(url).catch(()=>null);
    if(hit){ if(await storyFresh(hit,track)) return hit.blob(); stale=hit; }
  }
  try{
    const res=await fetch(url,stale?{cache:'no-cache'}:undefined);
    if(!res.ok) throw new Error('HTTP '+res.status);
    const buf=await res.arrayBuffer();
    if(window.crypto&&crypto.subtle&&await sha256Hex(buf)!==track.sha256) throw new Error('INTEGRITY');   // 받다 끊긴 파일을 담아 두면 오프라인에서 계속 끊긴다
    const blob=new Blob([buf],{type:'audio/mpeg'});
    if(cache) await cache.put(url,new Response(blob,{headers:{'Content-Type':'audio/mpeg','X-Story-Sha256':track.sha256}})).catch(()=>{});
    return blob;
  }catch(e){
    if(stale) return stale.blob();   // 새 음성을 못 받으면(비행기 모드) 옛 사본이라도 들려준다 — 다음에 연결되면 바뀐다
    throw e;
  }
}
async function storySavedCount(place){
  const cache=await storyCache(); if(!cache) return 0;
  let n=0;
  for(const t of place.tracks){ const hit=await cache.match(TC_STORIES.trackUrl(t)).catch(()=>null); if(hit&&await storyFresh(hit,t)) n++; }
  return n;
}
function storyPlace(id){ return storyCatalog? storyCatalog.places.find(p=>p.id===id)||null : null; }
function storyEl(tag, cls, text){ const el=document.createElement(tag); if(cls) el.className=cls; if(text!=null) el.textContent=text; return el; }
// 음성은 하나다 — 창 안에서는 창이, 창을 닫으면 아래 막대가 같은 <audio>를 들고 있어 닫아도 계속 들린다
function parkStoryAudio(inDialog){
  const audio=document.getElementById('storyAudio');
  const slot=document.getElementById(inDialog?'storyPlayerSlot':'storyBarSlot');
  if(audio && slot && audio.parentNode!==slot) slot.appendChild(audio);
  syncStoryBar();
}
function syncStoryBar(){
  const bar=document.getElementById('storyBar'), dialog=document.getElementById('storyDialog');
  if(!bar) return;
  bar.hidden=!storyNow || !!(dialog&&dialog.open);
  if(storyNow) document.getElementById('storyBarTitle').textContent=`${storyNow.place.name} · ${storyNow.track.title}`;
}
window.stopStory=()=>{
  const audio=document.getElementById('storyAudio');
  audio.pause(); audio.removeAttribute('src'); audio.load();
  if(storyObjectUrl){ URL.revokeObjectURL(storyObjectUrl); storyObjectUrl=''; }
  storyNow=null; syncStoryBar();
};
async function playStoryTrack(place, track, statusEl){
  const audio=document.getElementById('storyAudio');
  if(storyNow&&storyNow.place.id===place.id&&storyNow.track.id===track.id){ audio.play().catch(()=>{}); return; }
  statusEl.textContent='불러오는 중…';
  try{
    const blob=await storyBlob(track);
    if(storyObjectUrl) URL.revokeObjectURL(storyObjectUrl);
    storyObjectUrl=URL.createObjectURL(blob);
    audio.src=storyObjectUrl;
    storyNow={place,track};
    statusEl.textContent=`지금 듣는 이야기 · ${track.title}`;
    syncStoryBar();
    // 받는 사이에 누른 순간이 지나 iOS가 막을 수 있다 — 그때는 플레이어의 재생 버튼을 누르라고 말한다
    await audio.play().catch(()=>{ statusEl.textContent=`준비됐어요 · 아래 재생 버튼을 눌러 주세요 — ${track.title}`; });
    renderStoryTracks(place);
    renderStorySave(place);   // 들은 이야기는 담겼다 — '저장' 버튼을 그대로 두면 안 담긴 줄 안다
  }catch(e){
    statusEl.textContent=e&&e.message==='INTEGRITY'
      ? '음성을 끝까지 받지 못했어요. 다시 눌러 주세요.'
      : '음성을 불러오지 못했어요. 인터넷에 연결된 뒤 다시 눌러 주세요 — 한 번 들은 이야기는 오프라인에서도 들려요.';
  }
}
function renderStoryTracks(place){
  const list=document.getElementById('storyTracks'); if(!list) return;
  const status=document.getElementById('storyStatus');
  list.replaceChildren();
  let lastRole='';
  for(const t of place.tracks){
    if(t.role!==lastRole && place.tracks.some(x=>x.role!==t.role)){ list.appendChild(storyEl('h3','storyGroup',TC_STORIES.ROLE_LABEL[t.role])); lastRole=t.role; }
    const playing=!!(storyNow&&storyNow.place.id===place.id&&storyNow.track.id===t.id);
    const b=storyEl('button','storyTrack'+(playing?' playing':''));
    b.type='button';
    b.setAttribute('aria-current',playing?'true':'false');
    const head=storyEl('span','storyTrackTitle',(t.stop?`${String(t.stop.n).padStart(2,'0')} · `:'')+t.title);
    const meta=storyEl('span','storyTrackMeta',[playing?'듣는 중':null,TC_STORIES.durationText(t.seconds),t.stop&&t.stop.localName||null].filter(Boolean).join(' · '));
    b.append(storyEl('span','storyPlayIcon',playing?'♪':'▶'),head,meta);
    if(t.stop&&t.stop.find.length) b.appendChild(storyEl('span','storyFind',`찾는 법: ${t.stop.find.join(' · ')}`));
    b.onclick=()=>playStoryTrack(place,t,status);
    list.appendChild(b);
  }
}
async function renderStorySave(place){
  const box=document.getElementById('storySave'); if(!box) return;
  box.replaceChildren();
  const total=place.tracks.length, saved=await storySavedCount(place);
  if(!window.document || storyPlace(place.id)!==place || !document.getElementById('storyDialog').open) return;   // 기다리는 사이에 닫았거나 카탈로그가 바뀌었다
  if(saved===total){ box.appendChild(storyEl('p','storySaved','✓ 오프라인에서도 들을 수 있어요')); return; }
  if(!('caches' in window)){ box.appendChild(storyEl('p','hint','이 브라우저에서는 오프라인 저장을 쓸 수 없어요. 들을 때마다 인터넷이 필요해요.')); return; }
  const b=storyEl('button','btn',`이 장소 이야기 저장 · 약 ${TC_STORIES.sizeText(TC_STORIES.storyBytes(place))}`);
  b.type='button';
  const note=storyEl('p','hint',saved? `${total}편 중 ${saved}편은 이미 저장했어요. 비행기 모드에서도 들으려면 나머지도 저장해 주세요.` : '여행지에 가기 전에 와이파이에서 저장해 두면 비행기 모드에서도 들려요.');
  b.onclick=async()=>{
    b.disabled=true;
    let ok=0, fail=0;
    for(const t of place.tracks){
      b.textContent=`저장 중 ${ok+fail+1}/${total}`;
      try{ await storyBlob(t); ok++; }catch(_){ fail++; }
    }
    if(fail){ b.disabled=false; b.textContent='다시 저장하기'; note.textContent=`${fail}편을 저장하지 못했어요. 인터넷 연결을 확인한 뒤 다시 눌러 주세요.`; }
    else renderStorySave(place);
  };
  box.append(b,note);
}
window.openStory=(id)=>{
  const place=storyPlace(id), dialog=document.getElementById('storyDialog');
  if(!place||!dialog) return;
  const focusBack=document.activeElement;
  document.getElementById('storyTitle').textContent=place.name;
  document.getElementById('storySub').textContent=[place.localName, `${place.tracks.length}편 · ${TC_STORIES.durationText(TC_STORIES.storySeconds(place))}`].filter(Boolean).join(' · ');
  const status=document.getElementById('storyStatus');
  status.textContent=(storyNow&&storyNow.place.id===place.id)? `지금 듣는 이야기 · ${storyNow.track.title}` : '듣고 싶은 이야기를 눌러 주세요.';
  renderStoryTracks(place);
  // AI 음성이라는 사실과 출처는 숨기지 않는다 — 펼치면 원문 링크
  const about=document.getElementById('storyAbout'); about.replaceChildren();
  const sources=TC_STORIES.placeSources(place,storyCatalog);
  const det=storyEl('details','storySources');
  det.appendChild(storyEl('summary','',`${storyCatalog.disclosure}${sources.length?` · 출처 ${sources.length}건`:''}`));
  const ul=storyEl('ul');
  for(const src of sources){
    const href=safeUrl(src.url); if(!href) continue;
    const li=storyEl('li'), a=storyEl('a','',src.title); a.href=href; a.target='_blank'; a.rel='noopener'; li.appendChild(a); ul.appendChild(li);
  }
  det.appendChild(ul); about.appendChild(det);
  dialog.onclose=()=>{ parkStoryAudio(false); if(focusBack&&focusBack.isConnected) focusBack.focus(); };
  document.getElementById('storyClose').onclick=()=>dialog.close();
  if(!dialog.open) dialog.showModal();
  parkStoryAudio(true);
  renderStorySave(place);
};
window.openCurrentStory=()=>{ if(storyNow) openStory(storyNow.place.id); };
// ── 날씨 (Open-Meteo, 무키·CORS) — 그날·첫 장소 좌표 기준, 세션 캐시 ──
const WMO={0:'☀️',1:'🌤',2:'⛅',3:'☁️',45:'🌫',48:'🌫',51:'🌦',53:'🌦',55:'🌧',56:'🌧',57:'🌧',
  61:'🌦',63:'🌧',65:'🌧',66:'🌧',67:'🌧',71:'🌨',73:'🌨',75:'❄️',77:'🌨',80:'🌦',81:'🌧',82:'⛈',
  85:'🌨',86:'❄️',95:'⛈',96:'⛈',99:'⛈'};
const _wx={}; let _wxT=null;   // 'lat,lng@date' → {icon,tmax,tmin} | null | 'wait'
function wxKey(lat,lng,iso){ return `${(+lat).toFixed(2)},${(+lng).toFixed(2)}@${iso}`; }
function requestWx(lat,lng,iso){
  if(!iso) return null;
  const days=Math.round((new Date(iso+'T00:00:00')-new Date(new Date().toDateString()))/864e5);
  if(days<0||days>15) return null;   // Open-Meteo 예보는 대략 16일 이내
  const k=wxKey(lat,lng,iso), c=_wx[k];
  if(c!==undefined) return c==='wait'?null:c;
  _wx[k]='wait';
  fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&daily=weather_code,temperature_2m_max,temperature_2m_min&timezone=auto&start_date=${iso}&end_date=${iso}`)
    .then(r=>r.json()).then(j=>{
      const d=j&&j.daily;
      _wx[k]=(d&&d.time&&d.time.length)? {icon:WMO[d.weather_code[0]]||'🌡', tmax:Math.round(d.temperature_2m_max[0]), tmin:Math.round(d.temperature_2m_min[0])} : null;
      clearTimeout(_wxT); _wxT=setTimeout(()=>bgRender(renderSidebar),300);
    }).catch(()=>{ _wx[k]=null; });
  return null;
}
function dayWeatherHtml(day,di){
  const first=day.spots.find(hasLoc), iso=isoDateOf(di);
  if(!first||!iso) return '';
  const w=requestWx(first.lat,first.lng,iso);
  if(!w) return '';
  return `<span class="wx" title="${esc(first.name)} 기준 예보">${w.icon} ${w.tmax}° <span style="opacity:.6">/ ${w.tmin}°</span></span>`;
}
// 외부 지도 링크는 lib.js extMapLink — Next 여행 모드와 같은 링크를 쓴다
function hasLoc(s){ return s && s.lat!=null && s.lng!=null && isFinite(+s.lat) && isFinite(+s.lng); }
// 색상 기준: 'city'(도시별) | 'day'(일자별). trip에 저장, 기본 city
function colorByMode(){ return (trip().colorBy==='city') ? 'city' : 'day'; }   // 기본 일자별 (경로 색 가독성)
function dayColor(di){ return PALETTE[di%PALETTE.length]; }
// 색은 10일마다 되돌아온다(Day 1과 11) — 두 번째 바퀴의 날은 속 빈 고리로 그려 색 하나에만 기대지 않는다(2026-10-03 UX 검토).
// 칩·범례의 점과 지도 핀이 같은 규칙이다. 세 번째 바퀴(21일~)는 다시 채운 점이고 번호('Day N')가 함께 말한다
function dayRing(di){ return Math.floor(di/PALETTE.length)%2===1; }
/** 칩·범례의 일자 점 — 고대비 모드에서도 지워지지 않는다(style.css forced-colors) @param {number} di */
function dayDot(di, style){ return `<span class="dot${dayRing(di)?' ring':''}" style="background:${dayColor(di)};--dc:${dayColor(di)};${style||''}"></span>`; }
function spotColor(s,di,cityMap){ return colorByMode()==='day' ? dayColor(di) : ((cityMap||cityColors())[s.city]||'#888'); }
// 직선거리(하버사인, km) — 실제 도로거리는 아니지만 동선 감각용
function dayDistance(day, back){
  return dayJourney(day,undefined,undefined,back).legs.reduce((total,leg)=>total+haversine(leg.from,leg.to),0);
}

// ── 구간 소요시간 (자동차) — 국내 카카오내비 · 해외 Google Routes, localStorage 캐시 ──
const LEG_KEY='tripcanvas_legs_v4';   // v4: 순수 코덱(SDK 비의존) — v3의 경로없음 오염 캐시 폐기
let legCache={};
const LEG_SESSION_AT=Date.now();   // 이 페이지를 연 때 — 그 뒤에 쓴 구간(지금 여행)은 저장 상한에 밀리지 않는다
// 불러올 때도 정리한다 — 예전 버전이 남긴 실패 기록(fail)이 그 구간을 영원히 직선으로 묶지 않게.
// 상한은 여기서 걸지 않는다: 지금 여행의 구간은 렌더에서 `at`이 찍힌 뒤 저장 때 걸러야 살아남는다.
try{ legCache=TC_ROUTING.compactLegCache(JSON.parse(localStorage.getItem(LEG_KEY)),Date.now(),Infinity); }catch(e){}
// 이동 수단 (일자별): car 자차 · transit 대중교통 · walk 도보 · bike 자전거
const MODE_ICON={car:'🚗',taxi:'🚕',transit:'🚌',train:'🚆',walk:'🚶',bike:'🚴',flight:'✈️'};
const MODE_NAME={car:'자차',taxi:'택시',transit:'대중교통',train:'기차',walk:'도보',bike:'자전거',flight:'비행기'};
const MODE_SPEED={car:40,taxi:40,transit:25,train:160,walk:4.5,bike:15,flight:700};   // km/h — 미캐시 구간 추정용. 택시는 도로(자차) 기준, 기차는 고속철 평균
function dayModeOf(day){ return MODE_ICON[day.mode]? day.mode : 'car'; }
// 구간(leg)별 이동수단: 도착 장소에 legMode가 지정돼 있으면 그걸, 없으면 일자 기본 수단.
// (예: 비행기 도착 구간만 ✈️, 그 안 이동은 일자 기본 🚶/🚕) — 지도·타임라인·재생·거리 공통.
function legModeOf(day, spot){ const m=spot&&spot.legMode; return (m&&MODE_ICON[m])? m : dayModeOf(day); }
// 그 날의 항공편 한 줄씩 — 항공 예약의 구간과 일자에 적힌 옛 항공편(dayFlights · lib, 2026-10-04).
// 예약에서 온 줄은 누르면 그 예약을 연다(편명·시각을 고치는 곳이 거기다)
function flightsHtml(di){
  return dayFlights(trip(), di).map(f=>{
    const dep=[f.dep,f.depAt].filter(Boolean).map(esc).join(' ');
    const arr=[f.arr,f.arrAt].filter(Boolean).map(esc).join(' ');
    const route=[dep,arr].filter(Boolean).join(' → ');
    const text=[f.code?esc(f.code):'', route].filter(Boolean).join(' · ');
    if(!text) return '';
    return (f.bookingId&&!readOnly())
      ? `<button type="button" class="drive flightRow" onclick="event.stopPropagation();openBookingModal('${escAttr(f.bookingId)}')" title="항공 예약 열기">✈️ ${text}</button>`
      : `<div class="drive flightRow">✈️ ${text}</div>`;
  }).join('');
}
// 저장은 정리한 사본으로(routing.js `compactLegCache`) — 잠깐인 실패는 빼고(세션 메모리에만), 지난 출발 시각 키는 버리고,
// 상한을 넘으면 오래 안 쓴 것부터 버린다. 통째로 쓰면 폴리라인이 끝없이 쌓여 여행 데이터와 용량을 다툰다.
// 이 페이지에서 쓴 구간은 상한과 상관없이 남긴다 — 구간이 상한보다 많은 여행이 열 때마다 제 구간을 다시 묻지 않게.
function saveLegCache(){ try{ localStorage.setItem(LEG_KEY, JSON.stringify(TC_ROUTING.compactLegCache(legCache,Date.now(),TC_ROUTING.LEG_CACHE_MAX,LEG_SESSION_AT))); }catch(e){} }
// 경로를 못 찾은 구간의 이유 — 수단마다 다르게 말한다. 예전 문구는 언제나 '위치를 다시 잡아 보세요'라
// 위치가 맞는 섬(우도)에도 위치를 의심하게 했다(2026-10-03 P2-12). 배·환승이 필요한 곳은 경로가 없는 게 정상이다.
function legFailText(mode){
  if(mode==='transit') return '대중교통 경로를 못 찾아 직선으로 어림했어요 — 배나 환승이 필요한 구간일 수 있어요';
  if(mode==='car'||mode==='taxi') return '차로 가는 길을 못 찾아 직선으로 어림했어요 — 섬·보행 구역이면 그럴 수 있고, 위치가 다르면 장소 편집에서 다시 찾아 주세요';
  return '경로를 못 찾아 직선으로 어림했어요';
}
/**
 * 영업시간 경고 한 줄 — 쉬는 날·아직 안 연 시각·이미 닫은 시각을 다르게 말한다. 예전에는 셋 다 '🚫 영업시간 확인'이고
 * 이유는 툴팁에만 있었다(2026-10-03 P2-12). 쉬는 날에는 다른 날로 옮기는 길(일자 칸)을 바로 연다.
 */
function hoursWarnText(hours, wd, eta, di, si){
  const issue=hoursIssue(hours, wd, Math.round(eta));
  if(!issue) return '';
  const day='일월화수목금토'[wd];
  if(issue.kind==='CLOSED_DAY'){
    const move=readOnly()? '' : ` <button type="button" class="btn sm" onclick="event.stopPropagation();openSpotModal(${di},${si},'spotDay')">다른 날로 옮기기</button>`;
    return `${day}요일 휴무예요${move}`;
  }
  const at=issue.at>=1440? '24:00' : hm(issue.at);
  if(issue.kind==='BEFORE_OPEN') return `${at}에 ${issue.reopen?'다시 ':''}열어요 — ${issue.minutes}분 일찍 도착해요`;
  return `${at}에 닫아요 — 도착 예상 ${hm(eta)}`;
}
function fmtDur(sec){ const m=Math.round(sec/60); return m<60? `${m}분` : `${Math.floor(m/60)}시간${m%60? ' '+(m%60)+'분':''}`; }
function legLabel(c){ return `↳${(c.m/1000).toFixed(1)}km · ${fmtDur(c.sec)}`; }
// 주소창·상태바 색(theme-color)도 지금 테마의 바탕을 따른다 — 예전 남색(#16213e)이 남아 있었다
function syncThemeColor(dark){ const m=document.querySelector('meta[name="theme-color"]'); if(m) m.setAttribute('content',dark?'#16130f':'#f4f1ea'); }
// 테마는 '기기 설정 따르기'(system)가 기본이다 — 기기가 다크여도 라이트로 시작했고, 바꾸는 곳은 보기 설정 안의 토글 하나라
// 지금 무엇인지 말하지 않았다(2026-10-03 UX 검토). 고르는 곳은 ☰의 '화면' 세 칸이고, 저장은 고른 것만(system은 지운다).
// 예전 토글이 남긴 'light'·'dark'는 그대로 그 선택이다.
const THEME_CHOICES=[['system','기기 설정'],['light','라이트'],['dark','다크']];
function themePref(){ try{ const v=localStorage.getItem(THEME_KEY); return v==='light'||v==='dark'? v : 'system'; }catch(_){ return 'system'; } }
const darkQuery=typeof window.matchMedia==='function'? window.matchMedia('(prefers-color-scheme: dark)') : null;
function applyTheme(){
  const pref=themePref(), dark=pref==='dark'||(pref==='system'&&!!darkQuery&&darkQuery.matches);
  document.body.classList.toggle('theme-dark',dark);
  document.documentElement.style.colorScheme=dark?'dark':'light';   // 달력·셀렉트 같은 기본 컨트롤도 어두운 모양으로
  syncThemeColor(dark);
  document.querySelectorAll('#themeChoice button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.theme===pref?'true':'false'));
  if(typeof syncMapTheme==='function') syncMapTheme();
}
function setTheme(pref){ try{ if(pref==='system') localStorage.removeItem(THEME_KEY); else localStorage.setItem(THEME_KEY,pref); }catch(_){} applyTheme(); }
(function(){
  const box=document.getElementById('themeChoice'); if(!box) return;
  THEME_CHOICES.forEach(([id,name])=>{
    const b=document.createElement('button'); b.type='button'; b.className='btn'; b.dataset.theme=id; b.textContent=name;
    b.onclick=()=>setTheme(id); box.appendChild(b);
  });
  if(darkQuery){ const on=()=>{ if(themePref()==='system') applyTheme(); };
    if(typeof darkQuery.addEventListener==='function') darkQuery.addEventListener('change',on); else if(typeof darkQuery.addListener==='function') darkQuery.addListener(on); }
})();
applyTheme();
function legTitle(c,a,b){
  let t=(c.est?((c.mode==='flight'||c.mode==='train')?'직선거리 기반 추정':'자동차 경로 거리 기반 추정'):'실제 도로 기준');
  if(c.snapped)t+=' · 인근 지점에서 출발/도착 (원 지점이 도로·정류장에서 멀어 보정 — 공항 부지 중심 좌표 등)';
  if((c.mode==='car'||c.mode==='taxi')&&c.taxi)t+=` · 택시 약 ${c.taxi.toLocaleString()}원`;
  return t;
}
function legModeBtn(day,di,si,lm){
  if(si==null||si<0)return '';
  const set=!!(day.spots[si]&&day.spots[si].legMode),dmn=dayModeOf(day);
  if(readOnly())return `<span class="legModeBtn${set?' set':''}" title="${escAttr(MODE_NAME[lm])}">${MODE_ICON[lm]}</span>`;
  const t=set?`이 구간만 ${MODE_NAME[lm]} — 눌러서 바꾸기`:`그날 기본 ${MODE_NAME[dmn]} — 눌러서 이 구간만 바꾸기`;
  return `<button class="legModeBtn${set?' set':''}" onclick="event.stopPropagation();openLegModePicker(${di},${si})" title="${escAttr(t)}" aria-haspopup="dialog">${MODE_ICON[lm]}</button>`;
}
// normHM·sortDayByTime은 lib.js가 단일 소스 (Next 편집기와 공유)
document.addEventListener('input',e=>{const t=e.target;if(t&&t.classList&&t.classList.contains('timeIn'))t.value=t.value.replace(/[^\d:]/g,'').slice(0,5);});
// 시각 칸: 읽을 수 있으면 HH:MM으로 맞추고, **못 읽으면 친 그대로 두고 칸에 표시한다.**
// 예전에는 25:00을 치고 칸을 떠나면 조용히 빈칸이 되어, 약속 시각을 넣었다고 믿은 채 저장됐다(2026-09-27 UX 검토).
document.addEventListener('input',e=>{const t=e.target;if(t&&t.classList&&t.classList.contains('timeIn'))t.removeAttribute('aria-invalid');});
document.addEventListener('blur',e=>{const t=e.target;if(!(t&&t.classList&&t.classList.contains('timeIn')))return;
  if(t.value.trim()===''){t.removeAttribute('aria-invalid');return;}
  const n=normHM(t.value); if(n){t.value=n;t.removeAttribute('aria-invalid');} else t.setAttribute('aria-invalid','true');},true);

// J의 말투는 여행 데이터가 아닌 개인 설정이다. 로그인 전과 각 계정의 캐시를 분리한다.
const J_TONE_KEY='tripcanvas_j_tone_v1:';
let jToneRevision=0, jToneSaving=false, jToneMessage='';
function jToneStorageKey(){ return J_TONE_KEY+((user&&user.id)||'guest'); }
function jToneStored(){
  try{ return JSON.parse(localStorage.getItem(jToneStorageKey())||'{}')||{}; }catch(_){ return {}; }
}
function jTonePref(){ return TC_J_COPY.normalizeTone(jToneStored().jTone); }
function writeJTone(jTone,pending){ try{ localStorage.setItem(jToneStorageKey(),JSON.stringify({jTone,pending})); }catch(_){} }
function jSay(key,params){ return TC_J_COPY.text(key,params,jTonePref()); }
function refreshJCopy(){
  renderJToneChoices();
  if(document.getElementById('travel').classList.contains('show')){
    if(adaptIntent) adaptIntentWhy=TC_ADAPT.resolveIntent(adaptIntent,{energyLevel:adaptEnergy,jTone:jTonePref()}).reasons;
    renderTravel(_adapt?_adapt.di:Math.max(0,activeDay-1));
    if(_dayFlow) buildDayFlow(_adapt.di);
  }
}
function renderJToneChoices(){
  const box=document.getElementById('jToneChoices'); if(!box) return;
  const tone=jTonePref();
  box.querySelectorAll('input').forEach(el=>{ el.checked=el.value===tone; el.disabled=jToneSaving; });
  document.getElementById('jToneStatus').textContent=jToneMessage || (jToneStored().pending&&user?'계정에 저장하지 못했어요 — 이 기기에만 적용돼요.':(user?'로그인한 계정에 저장해 다른 기기에서도 이어져요.':'이 기기에 저장해요. 로그인하면 계정의 말투를 사용해요.'));
  document.getElementById('jToneRetry').hidden=!user||!jToneStored().pending||jToneSaving;
}
async function setJTone(value){
  if(jToneSaving) return;
  const tone=TC_J_COPY.normalizeTone(value), account=user&&user.id, epoch=syncAccountEpoch;
  const revision=++jToneRevision;
  jToneMessage='';
  writeJTone(tone,!!account); refreshJCopy();
  if(!account) return;
  jToneSaving=true; renderJToneChoices();
  let error;
  try{
    const token=await apiToken();
    if(!user||user.id!==account||syncAccountEpoch!==epoch||revision!==jToneRevision) return;
    ({error}=await TC_API.preferences.set(tone,token));
  }catch(e){ error=e; }
  if(!user||user.id!==account||syncAccountEpoch!==epoch||revision!==jToneRevision) return;
  jToneSaving=false;
  if(!error){ writeJTone(tone,false); jToneMessage='계정에 저장했어요.'; }
  else jToneMessage='계정에 저장하지 못했어요 — 이 기기에만 적용돼요.';
  renderJToneChoices();
}
function adoptAccountJTone(tone,revision){
  if(revision!==jToneRevision || jToneStored().pending || jToneSaving) return;
  const changed=jTonePref()!==TC_J_COPY.normalizeTone(tone);
  writeJTone(TC_J_COPY.normalizeTone(tone),false);
  if(changed) refreshJCopy();
}
(function(){
  const box=document.getElementById('jToneChoices');
  TC_J_COPY.choices.forEach(choice=>{
    const label=document.createElement('label'); label.className='jToneChoice';
    const input=document.createElement('input'); input.type='radio'; input.name='jTone'; input.value=choice.id;
    input.onchange=()=>{ if(input.checked) setJTone(choice.id); };
    const words=document.createElement('span');
    const title=document.createElement('strong'); title.textContent=choice.label+(choice.id==='FRIENDLY'?' · 기본':'');
    const example=document.createElement('small'); example.textContent=choice.example;
    words.append(title,example); label.append(input,words); box.appendChild(label);
  });
  document.getElementById('jToneMenuBtn').onclick=()=>{ renderJToneChoices(); document.getElementById('jToneModalBg').classList.add('show'); if(user) refreshTripRoles(); };
  document.getElementById('jToneClose').onclick=()=>document.getElementById('jToneModalBg').classList.remove('show');
  document.getElementById('jToneRetry').onclick=()=>setJTone(jTonePref());
  renderJToneChoices();
})();
document.addEventListener('visibilitychange',()=>{ if(document.visibilityState==='visible'&&user) refreshTripRoles(); });
window.addEventListener('storage',e=>{ if(e.key===jToneStorageKey()){ jToneRevision++; jToneSaving=false; jToneMessage=''; refreshJCopy(); } });

/** 저장 전에 못 읽는 시각이 남아 있는지 — 있으면 그 칸으로 보내고 이유를 말한다(빈 값으로 저장하지 않는다). */
function badTimeField(root){
  for(const t of root.querySelectorAll('.timeIn')){
    if(t.value.trim()!==''&&!normHM(t.value)){ t.setAttribute('aria-invalid','true'); t.focus(); return t; }
  }
  return null;
}
/** 폼 오류는 **그 칸 아래 문장**으로 말한다. 토스트는 2초 뒤 사라지고 포커스는 '저장'에 남아, 무엇을 고칠지 그 자리에서
 *  알 수 없었다 — 결제 항목의 이름 칸은 화면 밖에 있었다(2026-10-03 UX 검토). 접힌 상세 설정 안이면 펼치고, 칸으로 스크롤해
 *  포커스를 옮긴 뒤 칸 아래 문장(role=alert)을 그 칸의 설명으로 잇는다. 칸을 고치거나 창을 닫으면 지운다.
 *  @param {string|HTMLElement} target @param {string} msg */
function fieldError(target,msg){
  const el=typeof target==='string'? document.getElementById(target) : target;
  if(!el){ toast(msg,'#b4342a'); return; }
  const id=(el.id||'field')+'Err';
  let p=document.getElementById(id);
  if(!p){ p=document.createElement('p'); p.id=id; p.className='fieldErr'; p.setAttribute('role','alert');
    (el.closest('.fieldRow')||el).insertAdjacentElement('afterend',p); }
  p.textContent=msg;
  el.setAttribute('aria-invalid','true');
  const desc=(el.getAttribute('aria-describedby')||'').split(/\s+/).filter(Boolean);
  if(!desc.includes(id)) el.setAttribute('aria-describedby',[id,...desc].join(' '));
  const det=el.closest('details'); if(det&&!det.open) det.open=true;
  if(el.scrollIntoView) el.scrollIntoView({block:'center'});
  el.focus();
  // 장소 살펴보기에서 바로 담을 때처럼 그 칸이 다른 창 뒤에 있으면 칸 옆 문장이 보이지 않는다 — 그때는 토스트로도 말한다
  const open=document.querySelector('dialog[open]');
  if((open&&!open.contains(el))||!el.closest('.modalBg.show,dialog[open]')) toast(msg,'#b4342a');
}
/** @param {Element} el */
function clearFieldError(el){
  const p=el.id&&document.getElementById(el.id+'Err'); if(!p) return;
  p.remove(); el.removeAttribute('aria-invalid');
  const rest=(el.getAttribute('aria-describedby')||'').split(/\s+/).filter(x=>x&&x!==p.id);
  if(rest.length) el.setAttribute('aria-describedby',rest.join(' ')); else el.removeAttribute('aria-describedby');
}
['input','change'].forEach(type=>document.addEventListener(type,e=>{ const t=/** @type {any} */(e.target); if(t&&t.id) clearFieldError(t); }));
function planDepartISO(isoDate,localMinutes,timeZone){
  const minutes=typeof localMinutes==='number'?localMinutes:parseHM(localMinutes||'09:00');
  const iso=zonedMinutesToISOString(isoDate,minutes,timeZone||'');
  return iso&&new Date(iso).getTime()>Date.now()+60000?iso:null;
}

// 라우팅 transport는 routing.js에 격리하고 UI에는 fetchLeg 호환 shim만 제공한다.
// 응답을 지나며 '잠깐인 실패'(오프라인·429·5xx)였는지 적어 둔다 — 서버 `serverRouting`과 같은 방식이다.
// 한 구간씩 묻는 pumpLegs가 조회 전에 내리고 뒤에 읽는다: 잠깐이면 메모리에만, 경로 없음이면 기기에 남긴다.
let legTransient=false;
const routingClient=TC_ROUTING.createRoutingClient({
  fetchImpl:(url,opts)=>fetch(url,opts).then(r=>{ if(TC_ROUTING.transientRouteFailure(r)) legTransient=true; return r; },
    e=>{ legTransient=true; throw e; }),
  googleKey:GMAPS_KEY, encodePolyline, ringPts, haversine, inKorea
});
/** 모바일 시트가 올라갈 수 있는 가장 위 — 필터바(일자 칩)의 아래 끝. 시트가 칩을 덮지 않게 CSS 변수로 알린다 */
function sheetTopPx(){
  const fb=document.getElementById('filterbar');
  const r=fb? fb.getBoundingClientRect() : null;
  return r&&r.bottom>0? Math.round(r.bottom) : 0;
}
function syncSheetTop(){
  const top=sheetTopPx();
  const actions=document.getElementById('mobilePlanActions');
  if(actions) document.documentElement.style.setProperty('--mobile-actions-height',`${actions.getBoundingClientRect().height}px`);
  if(top>0) document.documentElement.style.setProperty('--sheet-top', top+'px');
}
function setSheetSnap(snap){
  const sb=document.getElementById('sidebar'); if(!sb) return;
  if(snap==='expanded') syncSheetTop();   // 헤더 아래 띠(샘플·읽기 전용 안내)가 늘거나 줄었을 수 있다
  const changed=sb.dataset.snap!==snap||!!sb.style.height;
  sb.style.height=''; sb.dataset.snap=snap; syncSheetHandle();
  // 보이는 지도가 늘거나 줄었다 — 앱이 맞춘 보기를 그 높이로 다시(사람이 만진 보기는 두고).
  // 시트는 모바일에만 있다 — 데스크톱은 snap 값만 바뀌고 지도는 그대로라, 다시 맞추면 휠로 옮긴 보기를 빼앗는다(휠은 pointerdown이 없다)
  if(changed && mediaMatches('(max-width: 760px)')) refitAfterSheet();
}
// 손잡이 막대만으로는 누르면 무엇이 되는지 모른다(2026-10-02 UX 검토) — 다음 단계를 말로 적는다. 순서는 click의 순환과 같다.
function syncSheetHandle(){
  const side=document.getElementById('sidebar'), h=document.getElementById('sheetHandle'); if(!side||!h) return;
  const next={collapsed:'일정 펼치기', half:'일정 크게 보기', expanded:'지도 크게 보기'}[side.dataset.snap||'half']||'일정 크게 보기';
  const t=h.querySelector('.sheetHandleText'); if(t && t.textContent!==next) t.textContent=next;
  h.setAttribute('aria-label', next);
}
window.addEventListener('resize',syncSheetTop);
(function initMobileSheet(){
  // ⚠️ 시트 높이는 .22s 전환한다 — 그 도중에 다시 탭하는 일이 흔하다(3단계를 연달아 넘길 때).
  // 탭 하나가 단계를 정확히 한 칸만 옮기려면 아래 셋을 지켜야 한다:
  //   1) 끌기로 확정되기 전에는 시트를 건드리지 않는다 (아래 pointermove)
  //   2) 비율 스냅은 실제로 끌었을 때만 (아래 pointerup)
  //   3) 탭 여부는 손가락이 **닿은** 곳으로 판단한다 (아래 click)
  const sb=document.getElementById('sidebar'); let drag=null,moved=false,downOnHandle=false;
  sb.addEventListener('pointerdown',e=>{
    downOnHandle=false; moved=false;                     // 새 제스처 — 직전 것을 물려받지 않는다
    if(!e.target.closest('#sheetHandle')||!matchMedia('(max-width:760px)').matches) return;
    drag={y:e.clientY,h:0}; downOnHandle=true; e.preventDefault();
  });
  // ⚠️ .dragging(transition:none)을 pointerdown에서 걸면 전환 도중의 탭에서 시트가 손가락 아래에서
  // 최종 높이로 **튄다** — 핸들이 커서 밖으로 빠져 pointerup이 다른 요소에 떨어지고, click의 target이
  // 공통 조상(#sidebar)으로 바뀌어 그 탭이 통째로 무시된다. 그래서 4px을 넘겨 '끌기'가 된 순간에 건다.
  window.addEventListener('pointermove',e=>{
    if(!drag) return;
    if(!moved){
      if(Math.abs(e.clientY-drag.y)<=4) return;          // 아직 탭 — 손가락 흔들림이지 끌기가 아니다
      moved=true; drag.y=e.clientY;                      // 잡은 순간을 기준으로 다시 잡는다
      drag.h=sb.getBoundingClientRect().height; sb.classList.add('dragging');   // 측정 먼저 — 그래야 안 튄다
    }
    const ceil=sheetSnapPx('expanded');   // 끌어도 일자 칩 위로, 하단 바 밑으로는 가지 않는다
    sb.style.height=Math.max(sheetSnapPx('collapsed'),Math.min(ceil,drag.h+drag.y-e.clientY))+'px';
  });
  window.addEventListener('pointerup',()=>{
    if(!drag)return; const h=sb.getBoundingClientRect().height; drag=null; sb.classList.remove('dragging');
    // 놓은 높이에서 가장 가까운 단계로 붙는다 — 단계 높이는 하단 바 때문에 화면 비율로 고정할 수 없다. 탭은 아래 click의 순환 하나로 끝난다
    if(moved) setSheetSnap(['collapsed','half','expanded'].reduce((best,k)=>Math.abs(h-sheetSnapPx(k))<Math.abs(h-sheetSnapPx(best))?k:best,'half'));
  });
  sb.addEventListener('click',e=>{
    // 전환 중에는 시트가 움직여 click target이 핸들이 아닐 수 있다 → 닿은 곳(downOnHandle)으로 판단한다.
    // 키보드 활성화는 pointerdown이 없으므로 target으로 본다. 두 플래그는 여기서 한 제스처를 끝낸다.
    const onHandle=downOnHandle||!!e.target.closest('#sheetHandle'), dragged=moved;
    downOnHandle=false; moved=false;
    if(onHandle){ if(!dragged) setSheetSnap(sb.dataset.snap==='collapsed'?'half':sb.dataset.snap==='half'?'expanded':'collapsed'); }
    else if(sb.dataset.snap==='collapsed'&&e.target.closest('.dayCard')) setSheetSnap('half');
  });
  // 지도를 만지면 그때부터는 그 사람의 보기다 — 시트가 접혀도 앱이 맞춘 보기로 되돌리지 않는다
  ['map','kmap'].forEach(id=>document.getElementById(id).addEventListener('pointerdown',()=>{ lastMapView=null; setSheetSnap('collapsed'); },true));
})();
const fetchLeg=routingClient.fetchLeg;   // 기존 전역 호출부 호환 shim — UI는 transport 세부사항을 모름
function decodePts(enc){ return enc?decodePolyline(enc):null; }
// 캐시에 있으면 즉시 반환, 없으면 큐에 넣고 null (완료 시 DOM 패치 + 사이드바 갱신)
let legQueue=[], legBusy=false, legRefreshT=null;
const transitQuerySeen=new Map();
function legRequestKey(a,b,mode,when,timeZone){
  const base=legKey(a,b,mode);
  return mode==='transit'&&when?`${base}@${timeZone||'UTC'}@${when}`:base;
}
function requestLeg(a,b,mode,when,timeZone){
  mode=MODE_ICON[mode]?mode:'car';
  const base=legKey(a,b,mode), key=legRequestKey(a,b,mode,when,timeZone);
  const c=legCache[key], now=Date.now();
  // 경로 없이 캐시된 항목(과거 레이스 오염) 자가 치유 → 재조회. 단 est(비행기·기차 등 추정)는 원래 경로가 없음
  if(c && c.sec && !c.path && !c.est){ delete legCache[key]; }
  // 실패는 TTL 동안만 기억한다(잠깐인 실패 10분 · 경로 없음 하루) — 오프라인 한 순간·429·5xx 한 번이 영원한 직선이 되지 않게
  else if(c && c.fail && !TC_ROUTING.legFailActive(c,now)){ delete legCache[key]; }
  else if(c){
    c.at=now;                                           // 마지막으로 쓴 때 — 저장 상한을 넘으면 오래 안 쓴 것부터 버린다(경로 없음 기록도)
    return c.sec?c:null;                                // 시각별 key라 다른 시간대/출발시각 결과와 충돌하지 않음
  }
  if(mode==='transit'&&when){
    const group=`${base}@${timeZone||'UTC'}@${when.slice(0,10)}`;
    const seen=transitQuerySeen.get(group)||new Set();
    if(!seen.has(key)&&seen.size>=6) return legCache[base]&&legCache[base].sec?legCache[base]:null;
    seen.add(key); transitQuerySeen.set(group,seen);          // 비동기 ETA 재계산이 진동해도 구간당 무한 재조회 방지
  }
  if(!legQueue.find(q=>q.key===key)){ legQueue.push({key,base,mode,when,timeZone,a:{lat:+a.lat,lng:+a.lng},b:{lat:+b.lat,lng:+b.lng}}); pumpLegs(); }
  const previous=legCache[base];
  return previous&&previous.sec?previous:null;           // 새 시각 조회 중에도 직전 경로는 표시만 유지
}
async function pumpLegs(){
  if(legBusy) return; legBusy=true;
  // 인코딩은 순수 JS(lib.js)라 SDK 대기 불필요
  while(legQueue.length){
    const {key,base,mode,a,b,when,timeZone}=legQueue.shift();
    if(legCache[key]) continue;
    let r=null;
    legTransient=false;
    try{ r=await fetchLeg(a,b,mode,when); }catch(e){ legTransient=true; }
    if(r && mode==='transit' && when){ r.when=when; r.timeZone=timeZone||''; }
    const at=Date.now();
    if(r) r.at=at;
    // 잠깐인 실패는 메모리에만(저장에서 빠지고 10분 뒤 다시 묻는다). 경로 없음은 기기에 남긴다 —
    // 인근 도로 탐색이 구간 하나에 최대 33번이라, 열 때마다 되풀이하면 프록시 분당 상한을 혼자 다 쓴다.
    legCache[key] = r || (legTransient? {fail:at} : {fail:at,permanent:1,at});
    if(r){
      legCache[base]=r;                                  // 지도·재생은 가장 최근 실제 경로를 사용
      saveLegCache();
      document.querySelectorAll(`[data-leg="${key}"]`).forEach(el=>{
        el.textContent=legLabel(r,a,b);
        el.title=legTitle(r,a,b);
      });
      clearTimeout(legRefreshT);
      legRefreshT=setTimeout(()=>bgRender(render),450);   // 하루 합계 + 지도 경로선 갱신
    }
    else if(!legTransient){
      saveLegCache();
      clearTimeout(legRefreshT);
      legRefreshT=setTimeout(()=>bgRender(render),450);   // ⚠️ 경로 없음 표시 — 다시 그릴 일이 없으면 다음 편집까지 안 보인다
    }
  }
  legBusy=false;
}
// ── 타임라인 (도착 예상시각) ──
// 구간 이동시간(분): 선택한 수단의 캐시된 경로 우선, 없으면 수단별 속도로 직선 추정
function legMinutes(a,b,mode,when,timeZone){
  mode=MODE_ICON[mode]?mode:'car';
  const c=legCache[legRequestKey(a,b,mode,when,timeZone)];
  if(c&&c.sec) return c.sec/60;
  return haversine(a,b)/MODE_SPEED[mode]*60;
}
// 일자 타임라인: 시작시각(startAt, 기본 09:00)부터 체류(stayMin, **안 정했으면 0분**)+이동 누적.
// 순수 계산은 lib.js computeTimeline. startAnchor(전날 숙소 등)가 있으면 첫 유효 장소까지 이동시간을 먼저 더한다.
// 정하지 않은 시간대는 일정에서 읽는다(`effectiveTimeZone`(lib)) — 국내 여행은 한국 시간, 해외는 장소의 도시·일자 제목·여행 이름이
// 한 시간대만 가리킬 때 그것(2026-10-03 UX 검토 — 처음부터 '🌐 시간대 미설정'이 붙고 대중교통 시각이 출발 시각 없이 조회됐다).
// 읽은 값은 렌더·저장마다 한 번만 계산한다 — 구간마다 부르므로 장소 수 × 구간 수가 된다.
function inferredTimeZones(){
  const t=trip();
  if(!_tzMemo||_tzMemo.t!==t) _tzMemo={t, list:inferTimeZones(t)};
  return _tzMemo.list;
}
function dayTimeZoneInfo(day){ const t=trip(); return effectiveTimeZone(t, t.days.indexOf(day), inferredTimeZones()); }
function dayTimeZone(day){ return dayTimeZoneInfo(day).timeZone; }
function dayJourney(day, startAnchor, di, endAnchor){
  const index=di!=null?di:trip().days.indexOf(day), iso=index>=0?isoDateOf(index):'', timeZone=dayTimeZone(day);
  if(startAnchor===undefined&&index>=0) startAnchor=startAnchorFor(index);
  if(endAnchor===undefined&&index>=0) endAnchor=dayReturnStay(trip().days,index,trip().bookings);
  return computeDayJourney(day,{legMin:(a,b,context)=>{
    const mode=context.returning?returnModeOf(day):legModeOf(day,b), when=mode==='transit'?planDepartISO(iso,context.depart,timeZone):null;
    return legMinutes(a,b,mode,when,timeZone);
  },startAnchor,endAnchor});
}
function journeyLegRoute(day,di,leg){
  const mode=leg.returning?returnModeOf(day):legModeOf(day,leg.to), timeZone=dayTimeZone(day);
  const when=mode==='transit'?planDepartISO(di>=0?isoDateOf(di):'',leg.depart,timeZone):null;
  return {...leg,mode,timeZone,when,key:legRequestKey(leg.from,leg.to,mode,when,timeZone)};
}
function dayTimeline(day, startAnchor, di){ return dayJourney(day,startAnchor,di).timeline; }
function dayEtas(day, startAnchor, di){ return dayTimeline(day,startAnchor,di).map(x=>x.eta); }
function legDepartMinute(day,timeline,spotIndex){
  if(spotIndex<=0) return parseHM(day.startAt);
  return departMinuteAfter(day.spots[spotIndex-1], timeline[spotIndex-1]);
}
// sortDayByTime은 lib.js가 단일 소스
// 하루 장소 비용 합계
// ── 통화·환율 (원/달러/엔/위안 → 원 환산) ──
const CUR = { KRW:{sym:'₩',name:'원'}, USD:{sym:'$',name:'달러'}, EUR:{sym:'€',name:'유로'}, JPY:{sym:'¥',name:'엔'}, CNY:{sym:'元',name:'위안'} };
const FX_KEY='tripcanvas_fx';
let fxRates = { KRW:1, USD:1380, EUR:1500, JPY:9.1, CNY:192 };   // 통화 1단위 = ? 원. 네트워크 실패 시 폴백(근사)
function toKRW(amount, cur){ return Math.round((+amount||0) * (fxRates[cur||'KRW']||1)); }
// 센트가 있는 통화는 소수가 있으면 두 자리를 다 적는다 — '$12.5'가 아니라 '$12.50'(2026-10-03). 정수 금액은 '$100' 그대로
function fmtMoney(n,cur){
  const v=+n||0, cents=['USD','EUR','CNY'].includes(cur);
  return v.toLocaleString('en-US',{minimumFractionDigits:(cents&&!Number.isInteger(v))?2:0, maximumFractionDigits:cents?2:0});
}
// 원본+환산 표기: KRW면 "68,000원", 아니면 "$50 ≈ 68,000원"
function costLabel(amount, cur){
  cur=cur||'KRW';
  const cu=CUR[cur];   // 외부 유입 데이터가 알 수 없는 통화(예: GBP)면 KRW로 폴백 — 렌더 크래시 방지
  return (!cu || cur==='KRW') ? `₩${fmtMoney(amount)}` : `${cu.sym}${fmtMoney(amount,cur)} ≈ ₩${fmtMoney(toKRW(amount,cur))}`;
}
/**
 * 비용 한 토막 — 1인 금액이면 '1인 ₩5,000 × 2명 = ₩10,000'으로 곱한 값까지 보인다. 장소 행·장소 정보는 1인 금액만,
 * 하루 합계는 곱한 값이라 둘이 어긋나 보였고, 합계가 틀린 줄 알고 금액을 10,000으로 고치면 두 배가 됐다(2026-10-03).
 * 곱하는 규칙은 costAmountOf 하나다(정수 인원 2명 이상일 때만). @param {any} item @param {string} field
 * @param {(n:number,cur:string|undefined)=>string} fmt 금액 표기 @returns {string}
 */
function costWithPeople(item,field,fmt){
  const amount=item[field], total=costAmountOf(item,field);
  if(typeof amount!=='number'||total===null) return '';
  const people=(item.costBasis==='PER_PERSON'&&Number.isInteger(item.costPeople)&&item.costPeople>1)? item.costPeople : 0;
  return people? `1인 ${fmt(amount,item.cur)} × ${people}명 = ${fmt(total,item.cur)}` : fmt(amount,item.cur);
}
// 환율 로드: localStorage 캐시(하루 1회 갱신), open.er-api.com에서 USD 기준 시세 → 원 환산율 계산
function loadFx(){
  let cachedDay=null, cached=null;
  // 캐시는 기본값 '위에 덮어쓰기'(통째 교체 X) — 통화가 추가되면 옛 캐시에 없는 통화가 undefined가 돼 환산이 1:1로 깨진다
  try{ const c=JSON.parse(localStorage.getItem(FX_KEY)); if(c&&c.rates){ cached=c.rates; fxRates=Object.assign({}, fxRates, c.rates); cachedDay=c.day; } }catch(e){}
  const today=new Date().toISOString().slice(0,10);   // ⚠️ UTC 날짜 — 서버 환율과 같은 날을 가리키게(CLAUDE.md 환율 규칙)
  const complete = cached && Object.keys(CUR).every(k=>cached[k]);   // 새로 추가된 통화가 빠진 옛 캐시면 오늘치여도 다시 받는다
  if(cachedDay===today && complete) return;   // 오늘 이미 갱신됨
  fetch('https://open.er-api.com/v6/latest/USD').then(r=>r.json()).then(j=>{
    const R=j&&j.rates;
    if(j&&j.result==='success'&&R&&R.KRW&&R.JPY&&R.CNY&&R.EUR){
      fxRates={ KRW:1, USD:R.KRW, EUR:R.KRW/R.EUR, JPY:R.KRW/R.JPY, CNY:R.KRW/R.CNY };
      try{ localStorage.setItem(FX_KEY, JSON.stringify({day:today, rates:fxRates})); }catch(e){}
      bgRender(render);   // 환산액 갱신
    }
  }).catch(()=>{});   // 실패 시 폴백/캐시 유지
}
/** 비용 계산에 쓰는 일자 — 숙박 예약과 연결된 숙소의 금액은 예약이 낸다(effectiveCostDays · lib, 2026-10-04).
 *  장소 금액을 더하는 곳은 trip().days가 아니라 이것을 쓴다 — 안 그러면 예약 금액과 두 번 잡힌다. 문서는 바꾸지 않는다 */
function costDays(){ return effectiveCostDays(trip().days, tripBookings()); }
function dayCost(day){ return dayEnteredCost(day,fxRates); }   // 전액 — 여행 전체 합계용(costDays()의 날을 넘긴다)
/** 일자 카드의 장소·추가 비용 — 연박 숙소는 하루치만(자기 몫 + 앞선 날에서 이월된 몫, stayCostShares). @param {number} di @returns {number} */
function dayCostOn(di){ return dayEnteredCostOn(costDays(),di,fxRates); }
function dayScheduledCost(iso){ return scheduledCostItemsOn(trip(),iso).reduce((sum,item)=>sum+toKRW(costAmountOf(item,'amount')||0,item.cur),0); }
/**
 * 그 날의 결제 상태별 하루치 — [['결제 예정',금액],['결제 완료',금액]]. 값이 있는 것만, 표시 순서대로.
 * 예약(trip.bookings)의 하루치는 예약마다의 상태를 따르고, 날짜와 무관하게 사용자가 확인한 상태를 따른다. 고르지 않은 비용(미구분)은 빼고 돌려준다 —
 * 미구분을 결제로 치면 이미 쓴 돈이 부풀고, 예약으로 치면 남은 지출이 부풀어 둘 다 거짓말이 된다.
 * @param {any} day @param {number} di @param {string} iso @returns {[string,number][]}
 */
function dayPaySplit(day,di,iso){
  /** @type {Record<string,number>} */ const sum={RESERVED:0,PAID:0};
  const today=todayISO();   // 상태는 사용자가 확인한 표시다
  const add=(/**@type{any}*/item,/**@type{number}*/krw,/**@type{string=}*/source)=>{
    const st=costPayStateOf(item,source,today); if(st==='RESERVED'||st==='PAID') sum[st]+=krw;
  };
  // 연박 숙소는 하루치로 — 이월된 밤의 몫은 체크인 날 장소의 결제 상태를 따른다. 연결된 숙소의 금액은 예약이 낸다(costDays)
  const cdays=costDays(), stays=stayCostShares(cdays,di);
  ((cdays[di]||day).spots||[]).forEach((/**@type{any}*/sp,/**@type{number}*/i)=>{
    const v=Object.prototype.hasOwnProperty.call(stays.own,i)? stays.own[i] : costAmountOf(sp,'cost');
    if(v!==null) add(sp,toKRW(v,sp.cur));
  });
  stays.carried.forEach(c=>add(c.spot,toKRW(c.amount,c.cur)));
  (day.costItems||[]).forEach((/**@type{any}*/it)=>{ const v=costAmountOf(it,'amount'); if(v!==null) add(it,toKRW(v,it.cur)); });
  if(iso) scheduledCostItemsOn(trip(),iso).forEach((/**@type{any}*/it)=>{ const v=costAmountOf(it,'amount'); if(v!==null) add(it,toKRW(v,it.cur),'TRIP'); });
  // 예약의 하루치는 예약마다의 결제 상태를 따른다 — 결제한 항공·숙박은 이미 낸 돈, 현장 결제 호텔은 예약(2026-09-17)
  if(iso) bookingShareOn(budgetBookings(tripBookings(), trip().days), iso, today).forEach(x=>{ sum[x.payState==='PAID'?'PAID':'RESERVED']+=toKRW(x.amount,x.cur); });
  /** @type {[string,number][]} */ const out=[];
  if(sum.RESERVED>0) out.push(['🧾 결제 예정',sum.RESERVED]);
  if(sum.PAID>0) out.push(['💰 결제 완료',sum.PAID]);
  return out;
}
// 그 날짜에 배분된 예약비(숙박·렌터카·항공 하루치) — 원화 환산 합계
function dayBookingCost(iso){
  // 일정 장소가 이미 값을 들고 있는 예약(연결된 숙박)은 뺀다 — 안 그러면 숙박비가 두 번 잡힌다
  return bookingShareOn(budgetBookings(tripBookings(), trip().days), iso)
    .reduce((a,x)=>a+toKRW(x.amount,x.cur),0);
}
// 하루 비용에 넣는 택시비 — 택시 날만(taxiFareCounts). 자차 날의 추정은 dayTaxiRef가 참고로만 말한다(2026-10-03)
function dayTaxiCost(day,di){
  return taxiFareCounts(day)? dayTaxiFare(day,di) : 0;
}
function dayTaxiFare(day,di){ return (dayRoute(day,backLegOf(day,di,dayReturnStay(trip().days,di,trip().bookings)))||{}).taxi||0; }
/** 자차 날에 '택시로 간다면' 들 돈 — 합계에 넣지 않는 참고값. 수동 교통비를 적은 날은 말하지 않는다 @param {any} day @param {number} di @returns {number} */
function dayTaxiRef(day,di){
  return (dayModeOf(day)==='car'&&!hasManualTransportCost(day))? dayTaxiFare(day,di) : 0;
}
// 여행 전체 비용 — 장소 + 택시 날의 택시 + 예약 '전액'.
// 하루 비용은 예약을 날수로 나눈 몫이라, 예약 기간이 여행 일정 밖으로 나가면 하루 합계보다 전체가 크다(전체가 실제 총액).
function tripCostBreakdown(){
  const out={spots:0, taxi:0, hotel:0, car:0, flight:0, prep:0, total:0};
  const cdays=costDays();   // 연결된 숙소의 금액은 예약이 낸다 — 예약 금액(아래)과 두 번 잡지 않는다
  trip().days.forEach((d,i)=>{ out.spots+=dayCost(cdays[i]); out.taxi+=dayTaxiCost(d,i); });
  budgetBookings(tripBookings(), trip().days).forEach(b=>{
    const k=(b.type==='car'||b.type==='flight')? b.type : 'hotel';
    out[k]+=toKRW(+b.price||0, b.cur);
  });
  // 예약이 아닌 준비 비용(trip.costItems) — 어느 날에도 속하지 않아 전체에만 더한다
  (trip().costItems||[]).forEach(item=>{ out.prep+=toKRW(costAmountOf(item,'amount')||0, item.cur); });
  out.total=out.spots+out.taxi+out.hotel+out.car+out.flight+out.prep;
  return out;
}
/** '예약 결제 금액'(가기 전에 내는 돈) 합계 — 필터바 전체 비용과 예약 결제 금액 목록이 **같은 식**을 쓴다
 *  (화면마다 따로 더하면 같은 이름에 다른 숫자가 된다). @param {ReturnType<typeof tripCostBreakdown>} cb */
function prepTotalOf(cb){ return cb.hotel+cb.car+cb.flight+cb.prep; }
/** 자차 날 택시비 참고값의 여행 합계 — 전체 비용에는 넣지 않는다(dayTaxiRef) @returns {number} */
function tripTaxiRef(){ return trip().days.reduce((sum,d,i)=>sum+dayTaxiRef(d,i),0); }
/** 숙박·렌터카 예약 중 어느 일자 카드에도 들어가지 않은 몫(원) — 일정 밖 기간이거나 기간·시작일을 모르는 것.
 *  하루치는 bookingShareOn이 일정의 날짜마다 나눈 것이라, 총액에서 그 합을 빼면 남는다 @returns {number} */
function bookingOutsideKRW(){
  const n=trip().days.length;
  return budgetBookings(tripBookings(), trip().days).filter(b=>(b.type==='hotel'||b.type==='car')&&+b.price>0).reduce((sum,b)=>{
    let inside=0;
    for(let di=0;di<n;di++) bookingShareOn([b], isoDateOf(di)).forEach(x=>{ inside+=x.amount; });
    return sum+toKRW(moneyAmount(+b.price-inside,b.cur),b.cur);
  },0);
}
/** 예약 금액이 일자 카드와 어떻게 이어지는지 — 필터바와 예약 결제 금액 목록이 같은 문장을 쓴다(2026-10-03).
 *  전에는 '하루 비용은 이걸 날수로 나눈 하루치'라고 했지만 실제로 나누는 것은 숙박·렌터카뿐이다 @returns {string} */
function bookingBasisHint(){
  const out=bookingOutsideKRW();
  return `예약 금액은 비용에 자동으로 들어가요. 숙박·렌터카는 기간에 나누고 항공은 첫 출발일에 표시해요. 다른 결제 항목은 일정 날짜를 고르면 그날에도 보여요.`
    +(out>0? ` 일정 밖 기간(또는 기간 미정)의 예약 ₩${fmtMoney(out)}은 어느 일자 카드에도 없어요.` : '');
}
// 일정 예상 종료 시각(분) — 마지막 장소 (예약 대기 반영한) 활동 시작 + 체류
function dayEndMin(day, startAnchor, bl){
  if(!day.spots.length) return null;
  return dayJourney(day,startAnchor,undefined,bl?bl.to:null).endMinutes;
}
// 하루 전체 실도로 합계 (모든 구간이 캐시됐을 때만)
function dayRoute(day, bl){
  const journey=dayJourney(day,undefined,undefined,bl?bl.to:undefined), di=trip().days.indexOf(day);
  if(!journey.legs.length) return null;
  let sec=0,m=0,taxi=0;
  for(const leg of journey.legs){
    const route=journeyLegRoute(day,di,leg), c=legCache[route.key];
    if(!c||!c.sec) return null;
    sec+=c.sec; m+=c.m; taxi+=(c.taxi||0);
  }
  return {sec,m,taxi};
}

// 목록·여행 모드·이미지에서 이름 앞에 붙일 카테고리 아이콘 (미지정이면 빈 문자열)
function catPrefix(s){ const c=spotCatOf(s); return c? c.icon+' ' : ''; }
// 카테고리 선택지는 SPOT_CATS 하나만 보고 만든다 (HTML에 중복 정의하지 않게)
(function(){ const sel=document.getElementById('spotCat'); if(!sel) return;
  sel.innerHTML='<option value="">미지정 (이름으로 자동 추측)</option>'
    + SPOT_CATS.map(c=>`<option value="${c.id}">${c.icon} ${c.name}</option>`).join('');
})();
// 명소 예약요건 선택지도 lib.js의 ADMISSION_REQUIREMENTS 하나만 보고 만든다 —
// 이름이 마크업으로 흘러가면 앱(iOS `AdmissionRequirement.label`)과 두 말이 된다.
(function(){ const sel=document.getElementById('spotAdmReq'); if(!sel) return;
  sel.innerHTML=ADMISSION_REQUIREMENTS.map(r=>`<option value="${r.id}">${esc(r.label)}</option>`).join('');
})();
// 마커 하나 추가 (엔진 공용) — markers에 {spot, open} 인터페이스로 저장. 숙소는 🏠 핀
function addPin(s,di,si,c){
  const cat=spotCatOf(s);
  const label=si+1;
  const pin=mkPin(c,label,s.opt,cat,colorByMode()==='day'&&dayRing(di)); pin.title=cat?`${cat.icon} ${cat.name} · ${s.name}`:s.name;
  // 같은 자리(첫날 도착·마지막 날 출국 공항)에서는 앞선 날이 위다 — 나중 날이 덮어 첫 화면 공항이 Day 14 색이었다(2026-10-03)
  const h=ME().marker(+s.lat,+s.lng,pin,()=>open(),trip().days.length-di);
  const open=()=>{ selectSpotCard(di,si); openSavedPlace(di,si); };
  markers.push({spot:s, open, h});
}
// 그날 목록엔 없지만 동선이 닿는 숙소(연박 등) — 클릭 대상이 아닌 옅은 표식
function addGhostStay(s,color){
  const el=document.createElement('div');
  el.className='ghostStay'; el.textContent='🏠'; el.title=s.name;
  el.style.borderColor=color;
  ghostStays.push({h:ME().overlay(+s.lat,+s.lng,el)});
}
// 동선 라인 추가 (엔진 공용). dashed=일자 간 연결선
function addLine(pts,color,opacity,dashed){
  lines.push({h:ME().polyline(pts,{color,opacity,dashed})});
}
// 경로 중간의 소요시간 칩 (Day 보기 전용)
let legChips=[];
function addLegChip(pos,text){
  const el=document.createElement('div'); el.className='legChip'; el.textContent=text;
  legChips.push({h:ME().overlay(pos.lat,pos.lng,el)});
}
function clearOverlays(){
  markers.forEach(m=>m.h.remove()); markers=[];
  lines.forEach(l=>l.h.remove()); lines=[];
  ghostStays.forEach(g=>g.h.remove()); ghostStays=[];
  legChips.forEach(c=>c.h.remove()); legChips=[];
  if(iw) iw.close(); closeKPopup();   // 엔진 전환 대비 양쪽 팝업 닫기
}
// 오버레이 입력 시그니처 — 같으면 마커/라인 재생성 생략 (텍스트 편집 등에서 깜빡임·비용 제거)
let _ovSig='';
function overlaySig(t,colors){
  const p=[engine, activeDay, colorByMode()];
  t.days.forEach((day,di)=>{
    if(activeDay && di+1!==activeDay) return;
    p.push(dayModeOf(day));
    day.spots.forEach((s,si)=>{ if(hasLoc(s)) p.push(si,s.lat,s.lng,s.stay?1:0,s.opt?1:0,(s.cat||''),(s.legMode||''),spotColor(s,di,colors),esc(s.name),esc(s.desc||'')); });
    for(const leg of dayJourney(day,startAnchorFor(di),di).legs){
      const route=journeyLegRoute(day,di,leg), key=route.key, c=legCache[key];
      p.push(key,c? (c.sec?(c.path?'p':'s'):'f') : 'n');
    }
  });
  return p.join('|');
}
function render(){
  _tzMemo=null;
  ensurePhotoTrail();   // 여행이 바뀌었으면 그 여행의 사진 기록으로 — 지도 엔진·빈 지도 판정이 이걸 본다
  updateMapEmpty();
  updateSaveState();
  const t = trip(), colors = cityColors();
  // 엔진 결정: 국내 여행이면 카카오 (SDK 미준비 시 준비 후 재렌더, 그동안 구글로)
  const want=desiredEngine();
  if(want==='kakao' && !kmap){ ensureKakaoMap().then(ok=>{ if(ok) render(); }); }
  const eng=(want==='kakao' && kmap)?'kakao':'google';
  setEngine(eng);
  const mapReady = ME().ready();
  const sig = mapReady? overlaySig(t,colors) : null;
  if(mapReady && sig!==_ovSig){
    _ovSig=sig;
    clearOverlays();
    t.days.forEach((day,di)=>{
      if(activeDay && di+1!==activeDay) return;
      day.spots.forEach((s,si)=>{
        if(!hasLoc(s)) return;               // 좌표 미지정 장소는 핀 생략 (카드엔 남음)
        addPin(s,di,si,spotColor(s,di,colors));
      });
      // 일자 내 동선 — 실경로 우선. 조회 중(미캐시)엔 그리지 않고,
      // 결과가 나온 뒤에도 경로가 없는 구간(실패)만 직선으로 채움 → 직선→실경로 깜빡임 제거
      const locSpots = day.spots.filter(hasLoc);
      const lc=dayColor(di), lop=activeDay?0.9:0.7;   // 경로선은 색 모드와 무관하게 항상 일자 색 (핀·카드는 도시별/일자별 따름). 전체 보기도 또렷하게(0.7)
      const ctx=dayContext(di);
      for(const leg of ctx.legs){
        if(leg.returning || !day.spots.includes(leg.from)) continue;
        const A=leg.from, B=leg.to, lm=leg.mode;
        const cch=legCache[leg.key];
        if(!cch) continue;   // 조회 중 — 선 없이 대기 (완료 시 디바운스 재렌더로 채워짐)
        const path=(cch.sec&&cch.path)?decodePts(cch.path):null;
        addLine(path||[{lat:+A.lat,lng:+A.lng},{lat:+B.lat,lng:+B.lng}], lc, lop, false);
        // Day 보기에선 경로 중간에 소요시간 칩
        if(activeDay && cch.sec){
          const mid = path? path[Math.floor(path.length/2)]
                          : {lat:(+A.lat + +B.lat)/2, lng:(+A.lng + +B.lng)/2};
          addLegChip(mid, `${MODE_ICON[lm]}${fmtDur(cch.sec)}`);
        }
      }
      // 숙소 복귀 — 자동으로 이어 붙인 구간이라 점선으로 구분한다
      for(const bl of ctx.backLegs){
        const bch=legCache[bl.key];
        if(bch){
          const bpath=(bch.sec&&bch.path)?decodePts(bch.path):null;
          addLine(bpath||[{lat:+bl.from.lat,lng:+bl.from.lng},{lat:+bl.to.lat,lng:+bl.to.lng}], lc, lop*.85, true);
        }
        // 연박처럼 그날 목록엔 없는 숙소면 선 끝이 빈 곳이 되지 않게 옅은 🏠를 둔다
      }
      if(ctx.backLeg&&locSpots.indexOf(ctx.backLeg.to)<0) addGhostStay(ctx.backLeg.to, lc);
    });
    // 일자 간 연결 (전체 보기) — 점선. 색은 도착 일자 색(나머지 선과 동일 체계). 조회 중엔 미표시
    if(!activeDay){
      t.days.forEach((day,di)=>{
        const ctx=dayContext(di);
        for(const leg of ctx.legs.filter(l=>!l.returning&&l.from===ctx.anchor)){
          const cch=legCache[leg.key];
          if(cch){
            const path=(cch.sec&&cch.path)?decodePts(cch.path):null;
            addLine(path||[{lat:+leg.from.lat,lng:+leg.from.lng},{lat:+leg.to.lat,lng:+leg.to.lng}], dayColor(di), .8, true);
          }
        }
      });
    }
  }
  if(mapReady) drawPhotoTrail();   // 일정의 핀·선과 따로 그린다(제 서명이 있다) — 일정이 그대로면 일정 쪽은 건드리지 않는다
  renderSidebar(); renderFilter(); renderLegend(); renderMenuBadges(); syncPlayBtn(t);
  if(document.getElementById('mobileCostDialog').open) renderCostDialog();
  document.getElementById('tripSel').innerHTML = viewMode
    ? `<option selected>${esc(viewMode.name)}</option>`
    : sortTripsByCountdown(store.trips,todayISO()).map(x=>`<option value="${escAttr(x.id)}" ${x.id===store.activeId?'selected':''}>${esc(x.name)}</option>`).join('');
  const picker=document.getElementById('tripPickerName');
  if(picker) picker.textContent=(viewMode?'':(isSampleTrip(t)?'샘플 · ':''))+(t.name||'여행 선택');
  // 샘플 여행은 모든 기기에 똑같이 심어진 데모라 계정에도 안 올라간다 — 그 사실과 빠져나갈 길을 늘 보인다
  const sampleBar=document.getElementById('sampleBar'); if(sampleBar) sampleBar.hidden=!!viewMode||!isSampleTrip(t);
  const sampleUpdate=document.getElementById('sampleUpdate');
  const oldSample=isSampleTrip(t)&&t.sampleVersion!==SAMPLE_TRIP_VERSION;
  if(sampleUpdate) sampleUpdate.hidden=!!viewMode||!oldSample;
  document.getElementById('sampleInfo').textContent=oldSample?'샘플이 업데이트됐어요 · 이전 편집본은 보관돼요':'샘플 여행이에요 · 고쳐 봐도 이 기기에만 남아요';
  syncHeaderEmphasis(t);
  updateCollabUI();
  syncSheetTop();   // 헤더 아래 띠(샘플·보기 권한 안내)와 필터바 높이가 정해진 뒤에 잰다
}
/**
 * 헤더에서 채운 버튼은 하나다 — '지금 할 일'은 여행 기간이거나 하루 전일 때만 주 버튼이고, 그 밖에는 조용히(좁은 화면은
 * 아이콘만) 둬 여행 이름이 먼저 읽히게 한다(2026-10-03 UX 검토: 3주 전에도 가장 진한 버튼이라 샘플 띠의 '내 여행 만들기'와
 * 주 버튼이 둘이었고, 375px에서 여행 이름이 '샘플 · 🇪🇸 스페인 …'으로 잘렸다). 여행 중이면 샘플 띠 버튼이 물러난다.
 * @param {any} t
 */
function syncHeaderEmphasis(t){
  const btn=document.getElementById('travelBtn'); if(!btn||!t) return;
  const p=tripPeriodOf(t.start, t.days.length, travelClock().todayISO);
  const label=p.phase==='BEFORE'?'여행 미리보기':p.phase==='AFTER'?'여행 돌아보기':'지금 할 일';
  btn.querySelector('.travelBtnText').textContent=label;
  btn.setAttribute('aria-label',label); btn.title=label;
  const near=p.phase==='DURING' || (p.phase==='BEFORE'&&p.daysUntil<=1);
  btn.classList.toggle('primary',near); btn.classList.toggle('quiet',!near);
  const sampleNew=document.getElementById('sampleNew'); if(sampleNew) sampleNew.classList.toggle('primary',!near);
}
// ── 지도에서 실제로 보이는 곳 (2026-10-03 UX 검토) ──
// 모바일에서는 일정 시트가 지도 아래를 덮고(절반이면 지도의 55%), 장소 정보 패널은 좁은 화면에서는 아래·넓은 화면에서는
// 오른쪽을 덮는다. 맞춤·옮기기가 지도 전체를 기준으로 하면 핀이 그 밑에 숨었다 — '전체'를 누르면 마커 7개가 전부 시트
// 뒤였고, '지도에서 보기'는 중심을 정확히 그곳에 두고도 패널이 핀을 덮었다. 덮인 만큼을 여백에 더한다.
/** @param {string} q */
function mediaMatches(q){ return typeof window.matchMedia==='function' && window.matchMedia(q).matches; }
/**
 * 모바일 시트 한 단계의 높이(px) — style.css 모바일 블록의 `#sidebar[data-snap]`와 **같은 식**이라 둘을 함께 바꾼다.
 * 시트는 하단 동작 바 위에서 끝나므로 단계(15/60/88dvh)에서 그 바의 높이를 뺀다 — 안 빼면 시트 위 끝이 바만큼 밀려
 * 375×812에서 지도가 38px만 보였다(2026-10-05, 바가 생기기 전에는 153px). 접힌 시트도 손잡이와 첫 줄이 보이는 높이는 남긴다.
 * @param {string} snap 'collapsed'|'half'|'expanded' @returns {number}
 */
function sheetSnapPx(snap){
  const vh=window.innerHeight, actions=document.getElementById('mobilePlanActions')?.getBoundingClientRect().height||0;
  const room=vh-(sheetTopPx()||vh*.12)-actions;   // 일자 칩 아래 ~ 하단 바 위
  if(snap==='collapsed') return Math.max(72,vh*.15-actions);
  if(snap==='expanded') return Math.min(room,vh*.88);
  return Math.min(room,Math.max(120,vh*.6-actions));
}
/** 모바일 시트가 **도착할** 높이(px) — 높이는 .22s 전환하므로 지금 재면 옛 높이다. */
function sheetHeightPx(sb){
  if(sb.style.height) return parseFloat(sb.style.height)||0;   // 끄는 중
  return sheetSnapPx(sb.dataset.snap||'half');
}
function mapEl(){ return document.getElementById(engine==='kakao'?'kmap':'map'); }
/** 지도 각 변이 무엇에 얼마나(px) 덮였는가 — 모바일 일정 시트와 열린 장소 정보 패널 */
function mapCoveredEdges(){
  const out={top:0,right:0,bottom:0,left:0};
  const el=mapEl(), m=el&&el.getBoundingClientRect();
  if(!m||!m.width||!m.height) return out;
  const covers=[];
  const sb=document.getElementById('sidebar');
  if(sb&&mediaMatches('(max-width: 760px)')&&!document.body.classList.contains('playing')){
    const h=sheetHeightPx(sb)+(document.getElementById('mobilePlanActions')?.getBoundingClientRect().height||0); covers.push({top:window.innerHeight-h,bottom:window.innerHeight,left:0,right:window.innerWidth});
  }
  const pd=document.getElementById('placeDetails');
  if(pd&&pd.open){ const r=pd.getBoundingClientRect(); if(r.width&&r.height) covers.push(r); }
  for(const r of covers){
    if(r.bottom<=m.top||r.top>=m.bottom||r.right<=m.left||r.left>=m.right) continue;
    if(r.right-r.left>=m.width*.8) out.bottom=Math.max(out.bottom, m.bottom-Math.max(r.top,m.top));   // 아래에서 올라온 시트
    else if(r.left>m.left+m.width/2) out.right=Math.max(out.right, m.right-Math.max(r.left,m.left));   // 오른쪽 패널
    else out.left=Math.max(out.left, Math.min(r.right,m.right)-m.left);
  }
  return out;
}
/** 보이는 곳이 핀을 둘 만한가 — 시트를 끝까지 올리면 지도가 한 뼘도 안 남는다. 그때는 덮개를 빼고 맞추고,
 *  시트를 내리면 다시 맞춘다(refitAfterSheet). */
function mapCoverUsable(c){
  if(!(c.top||c.right||c.bottom||c.left)) return false;
  const m=mapEl().getBoundingClientRect();
  return m.height-c.top-c.bottom>=120 && m.width-c.left-c.right>=140;
}
/** 맞춤 여백 — 기본 여백에 덮인 만큼을 더한다 @param {number|null|undefined} pad */
function mapFitPadding(pad){
  const p=pad==null?48:pad, c=mapCoveredEdges();
  if(!mapCoverUsable(c)) return p;
  const m=mapEl().getBoundingClientRect(), h=m.height-c.top-c.bottom, w=m.width-c.left-c.right;
  const pv=Math.min(p,Math.round(h*.2)), ph=Math.min(p,Math.round(w*.15));   // 좁은 틈에서는 기본 여백도 줄인다 — 핀만 안 잘리게
  return {top:c.top+pv,right:c.right+ph,bottom:c.bottom+pv,left:c.left+ph};
}
const SINGLE_PLACE_ZOOM=14;   // 한 곳뿐일 때 — 맞출 넓이가 없어 최대로 당겨졌다(첫 장소를 담으면 녹지만 보였다). 동네가 보이는 데서 멈춘다
// pts([[lat,lng],…])에 맞춰 프레이밍. maxZoom(구글 기준)은 정착 후 보정
function fitTo(pts,pad,maxZoom){
  if(!pts.length || !ME().ready()) return;
  const single=pts.every(p=>+p[0]===+pts[0][0]&&+p[1]===+pts[0][1]);
  const zoom=single? Math.min(maxZoom||SINGLE_PLACE_ZOOM, SINGLE_PLACE_ZOOM) : maxZoom;
  lastMapView={pts,pad,maxZoom:zoom};
  ME().fit(pts, mapFitPadding(pad), zoom);
}
/** 한 점을 **보이는 곳** 가운데로 옮긴다('지도에서 보기'·전날 숙소). @param {number} lat @param {number} lng @param {number=} minZoom */
function panToVisible(lat,lng,minZoom){
  if(!ME().ready()) return;
  lastMapView={lat,lng};
  const c=mapCoveredEdges();
  ME().panTo(lat,lng,minZoom,mapCoverUsable(c)? c : undefined);
}
/** 시트 높이가 바뀌면 앱이 마지막으로 맞춘 보기를 새 여백으로 다시 맞춘다 — 전환(.22s)이 끝난 뒤에 */
function refitAfterSheet(){
  clearTimeout(refitT);
  refitT=setTimeout(()=>{
    const v=lastMapView; if(!v||!ME().ready()) return;
    if(v.pts) ME().fit(v.pts, mapFitPadding(v.pad), v.maxZoom);
    else { const c=mapCoveredEdges(); ME().panTo(v.lat,v.lng,0,mapCoverUsable(c)? c : undefined); }
  },260);
}
// 여행 진입 시 포커스 — 칩이 '전체'이므로 지도도 전체다(2026-10-03 UX 검토: 칩은 '전체'인데 지도는 Day 1에만 맞춰
// 다른 날 핀이 화면 밖이었다). 일자를 보고 있으면 그 일자.
function fitEntry(){ fitCurrentView(); }
function fitAll(){
  const pts=[]; trip().days.forEach(d=>d.spots.forEach(s=>{if(hasLoc(s))pts.push([s.lat,s.lng])}));
  fitTo(pts.concat(photoPts(0)),60,15);   // 보이는 사진 기록까지 — 일정 밖에서 찍은 곳이 화면 밖에 남지 않게
}
// ───────────────── 여행 재생 애니메이션 (재미) ─────────────────
// 전체 동선을 하나의 좌표열로 펼친 뒤(구간별 실경로 우선, 없으면 직선) 이동수단 아이콘을 따라 이동시킴.
let animMarker=null, animRAF=null, animEndT=null, animWaiting=false, playSeq=0;
let playSpeed=1, _playDi=-1;   // 재생 배속(0.5/1/2×) · 현재 재생 중인 일자(날짜 카드 전환 감지)
let play=null;                  // 재생 세션 핸들(없으면 미재생) — pause/resume/seek 등 컨트롤 노출
const PLAY_ZOOM_IN=13, PLAY_ZOOM_OUT=9;   // 재생 중 도시 내(줌인)·도시 간(줌아웃) 레벨
const PLAY_TILE_TIMEOUT=3500, PLAY_SETTLE=400;   // 타일 로딩 최대 대기(ms)·로딩 후 정착 지연(ms) — 깔끔한 출발 우선
// dayAnchor(day)·dayStartAnchor(days,di)는 lib.js(순수·테스트 대상)에 있음.
// startAnchorFor(di): di일이 이월받는 출발 앵커(정책 반영, startPolicy==='none'이면 null).
// 지도 일자 간 점선·재생·사이드바 거리·타임라인·여행 모드가 모두 이 한 함수를 공유한다.
function startAnchorFor(di){ return dayStartAnchor(trip().days, di, trip().bookings); }
// 렌터카 픽업·반납 항목 — 예약(trip.bookings)에서 파생해 그날 일정에 끼워 넣는다.
// 픽업·반납 장소는 자유 텍스트(좌표 없음)라 동선·ETA·앵커에는 넣지 않는다 — '언제 어디서'만 알려주는 표시 항목.
// 픽업·반납 지점 표기 — 장소와 공항코드는 한 쌍(carReturnPoint)이라 있는 것만 붙인다
function carEventPlaceLabel(e){
  if(e.place && e.code) return `${e.place} (${e.code})`;
  return e.place || e.code || e.title || '';
}
function carEventRowHtml(e){
  const label = e.kind==='pickup' ? '렌터카 픽업' : '렌터카 반납';
  const place = carEventPlaceLabel(e)||label;
  const tip = `${label}${e.time?` ${e.time}`:''} · ${place}${(e.place||e.code)?'':' — 예약에 픽업·반납 장소를 넣으면 여기 표시돼요'} · 예약에 입력한 정보라 동선·도착 예상 계산에는 들어가지 않아요`;
  const name = readOnly()
    ? `<span class="spotIdentity nm"><span class="spotName">${esc(place)}</span></span>`
    : `<button type="button" class="spotIdentity nm" onclick="openBookingModal('${escAttr(e.id)}')" aria-label="${escAttr(`${label} · ${place} · 예약 상세 열기`)}"><span class="spotName">${esc(place)}</span></button>`;
  // 시각은 ETA 칸에 넣지 않는다 — 그 칸은 '이 날 계산된 도착 예상 순서'를 뜻하는데 이 항목은 그 순서에 속하지 않는다
  const sub = [label, e.time?esc(e.time):'', (e.place||e.code)?'':'장소 미입력'].filter(Boolean).join(' · ');
  return `<div class="spot carbk" style="--c:var(--subtle)" title="${escAttr(tip)}">
    <div class="spotMain"><span class="spotTime eta">🚗</span>${name}<span class="spotMenuSpacer" aria-hidden="true"></span></div>
    <div class="spotMeta"><span class="spotMetaItem opt">${sub} · 예약</span></div>
  </div>`;
}
// 숙소 복귀 구간 서술자 — 데이터에 없는 합성 구간이라 '일자 기본 수단'으로 본다.
// (도착 장소의 legMode는 '그 장소로 오는' 구간용이라 복귀에 빌려 쓰면 틀린다)
// 여러 가지가 숙소에 복귀하면 엔진이 가장 늦게 도착한 구간을 마지막에 둔다.
function backLegOf(day, di, back){
  if(!back) return null;
  const leg=dayJourney(day,startAnchorFor(di),di,back).legs.filter(l=>l.returning).at(-1);
  return leg?journeyLegRoute(day,di,leg):null;
}
// 시각적 🏠 '전날 숙소' 이월 항목용 — 시작 앵커가 숙소(stay)일 때만.
/**
 * 이월받은 기준점 중 화면에 🏠 '전날 숙소'로 찍는 것. **`anchor`와 다르다** — 이월받은 것이
 * 숙소일 때만 표시하고 아니면 아무것도 적지 않는다(§anchor와 carry를 혼동하지 말 것).
 *
 * ⚠️ 규칙은 여기 하나다. 2026-09-21 전에는 `carryStayFor`와 `dayContext`가 같은 식을 따로 들고 있었다.
 * @param {any} anchor @returns {any}
 */
function carryOf(anchor){ return (anchor&&anchor.stay)?anchor:null; }
/** 일자 번호로 바로 묻는 자리(테스트·단건 조회). `dayContext`는 이미 들고 있는 anchor로 `carryOf`를 쓴다. */
function carryStayFor(di){ return carryOf(startAnchorFor(di)); }
// 일자 컨텍스트(한 번에 계산) — 사이드바·여행모드·이미지·재생이 공유해 anchor/carry 혼동 방지.
// ETA·종료·이미지·여행모드 타임라인은 anchor(전날 숙소 또는 마지막 장소, 정책 반영)를 쓰고,
// 화면의 🏠 '전날 숙소' 항목 표시에만 carry(숙소일 때만)를 쓴다.
function dayContext(di){
  const day=trip().days[di], anchor=startAnchorFor(di), back=dayReturnStay(trip().days,di,trip().bookings);
  const journey=dayJourney(day,anchor,di);
  const legs=journey.legs.map(l=>journeyLegRoute(day,di,l)), backLegs=legs.filter(l=>l.returning);
  return { day, anchor, carry:carryOf(anchor), back, backLeg:backLegs.at(-1)||null, backLegs,
           timeline:journey.timeline, legs, mode:dayModeOf(day), timeZone:dayTimeZone(day) };
}
function animPath(){
  const flat=[]; const days=trip().days;
  // 일자 필터 중이면 해당 일자만, 아니면 전체. 각 일자의 이월 시작점은 startAnchorFor(정책 반영, none이면 없음).
  const range = activeDay ? [activeDay-1] : days.map((_,i)=>i);
  range.forEach((di)=>{
    const day=days[di]; const loc=day.spots.filter(hasLoc); if(!loc.length) return;
    const pushSeg=leg=>{
      const A=leg.from,B=leg.to,dm=leg.mode;
      const c=legCache[leg.key];
      const pts=(c&&c.sec&&c.path)?decodePts(c.path):[{lat:+A.lat,lng:+A.lng},{lat:+B.lat,lng:+B.lng}];
      // 도시 간이면 줌아웃, 도시 내면 줌인. 이름만으론 오판(인근 산·명소가 지자체명이 다름) → 거리도 함께 본다.
      // 이름이 다르면서 충분히 멀 때(15km↑)만 도시 간. 이름이 없으면 거리(25km)로. → 인근 명소 줌아웃/정지 남발 방지.
      const ca=(A.city||'').trim(), cb=(B.city||'').trim(), dist=haversine(A,B);
      const inter = (ca&&cb)? (ca!==cb && dist>15) : dist>25;
      const zoom = inter? PLAY_ZOOM_OUT : PLAY_ZOOM_IN;
      // 각 점에 구간 메타(from/to/mode/소요/일자)를 실어 재생 HUD(현재 구간·날짜 카드)에서 사용.
      const from=A.name||'출발', to=B.name||'도착', sec=(c&&c.sec)?c.sec:null;
      pts.forEach((p,i)=>flat.push({lat:+p.lat,lng:+p.lng,mode:dm,zoom,di,from,to,sec,breakBefore:i===0}));
    };
    for(const leg of dayContext(di).legs) pushSeg(leg);
  });
  return flat;
}
// 경로 재생은 지도 위 고정 버튼 하나다(#playBtn) — 2026-10-03 전에는 칩 26개 뒤 '보기 설정' 안에 있어 샘플의 볼거리를
// 모르고 지나갔다(UX 검토). 재생 중에도 같은 자리에서 멈춘다. 테마는 ☰의 '화면'에서 고른다(시스템·밝게·어둡게).
function updatePlayBtn(){ const b=document.getElementById('playBtn'); if(b) b.innerHTML=play?ic('stop')+' 재생 정지':ic('play')+' 경로 재생'; }
(function(){
  const b=document.getElementById('playBtn'); if(b){ b.onclick=playTrip; updatePlayBtn(); }
})();
/** 따라갈 동선이 있을 때만(위치 있는 장소 둘 이상) 지도 위 재생 버튼을 보인다 @param {any} t */
function syncPlayBtn(t){
  const b=document.getElementById('playBtn'); if(!b) return;
  let n=0; t.days.forEach((/**@type{any}*/d)=>d.spots.forEach((/**@type{any}*/s)=>{ if(hasLoc(s)) n++; }));
  b.hidden=n<2 && !play;
}
function updatePlayPauseBtn(){ const b=document.getElementById('playPause'); if(b) b.textContent=(play&&play.paused())?'▶':'⏸'; }
function updatePlaySegInfo(){ const el=document.getElementById('playSegInfo'); if(el&&play) el.textContent=(play.getLegIndex()+1)+' / '+play.legStarts.length; }
// 재생 HUD: 현재 구간(from→to · 소요) + 전체 재생 시 날짜 전환 카드
function updatePlayHud(A){
  const leg=document.getElementById('playLeg');
  if(leg) leg.textContent = A.from+' → '+A.to + (A.sec!=null? ' · '+MODE_ICON[A.mode]+' '+fmtDur(A.sec) : '');
  if(!activeDay && A.di!==_playDi){                    // 전체 재생 중 날짜가 바뀌면 카드 플래시
    _playDi=A.di; const day=trip().days[A.di];
    if(day){
      const sub=day.title || (day.spots.find(hasLoc)||{}).city || '';
      const card=document.getElementById('playDayCard');
      if(card){ card.textContent='Day '+(A.di+1)+(sub?' · '+sub:''); card.classList.remove('show'); void card.offsetWidth; card.classList.add('show');
        clearTimeout(card._t); card._t=setTimeout(()=>card.classList.remove('show'),1900); }
    }
  }
}
function updatePlayProgress(frac){ const f=document.getElementById('playBarFill'); if(f) f.style.width=(Math.max(0,Math.min(1,frac))*100).toFixed(1)+'%'; }
function resetPlayHud(){
  _playDi=-1;
  const f=document.getElementById('playBarFill'); if(f) f.style.width='0%';
  const leg=document.getElementById('playLeg'); if(leg) leg.textContent='';
  const si=document.getElementById('playSegInfo'); if(si) si.textContent='';
  const card=document.getElementById('playDayCard'); if(card){ clearTimeout(card._t); card.classList.remove('show'); }
}
// 배속 버튼 (0.5×/1×/2×)
(function(){ const sp=document.getElementById('playSpeeds'); if(!sp) return;
  sp.addEventListener('click',e=>{ const b=e.target.closest('button[data-sp]'); if(!b) return;
    playSpeed=+b.dataset.sp; sp.querySelectorAll('button').forEach(x=>x.classList.toggle('on',x===b)); });
})();
// 백그라운드(탭 숨김) 전환 시 자동 '일시정지'(정지 아님) — 위치 보존, 복귀 후 직접 이어보기
document.addEventListener('visibilitychange',()=>{ if(document.hidden && play && !play.paused()) play.pause(); });
// 🚗는 측면뷰(수평 옆모습)라 회전/기울이면 '눕거나 서 보인다'. → 회전 없이 진행 방향의
// 동/서 성분으로 좌우만 뒤집어(scaleX) 항상 똑바로 선 수평 자동차를 유지한다.
// 순수 남북 이동(ex≈0)에선 방향이 애매하므로 직전 좌우를 그대로 유지(깜빡 뒤집힘 방지).
let _carFaceEast=false;
function headingTransform(A,B){
  const ex=B.lng-A.lng, ny=B.lat-A.lat;
  if(!ex && !ny) return null;
  if(Math.abs(ex) > 1e-7) _carFaceEast = ex>0;          // 동/서 성분이 있을 때만 방향 갱신
  return `scaleX(${_carFaceEast?-1:1})`;                 // 회전 없음 — 항상 수평·똑바로
}
function stopPlay(){
  playSeq++;                                         // 대기 중이던 타일 로딩 재개 무효화
  play=null;                                         // 세션 종료
  if(animRAF) cancelAnimationFrame(animRAF); animRAF=null; animWaiting=false;
  if(animEndT){ clearTimeout(animEndT); animEndT=null; }
  if(animMarker){ animMarker.remove(); animMarker=null; }
  if(document.body.classList.contains('playing')){ document.body.classList.remove('playing'); if(ME().ready()) ME().relayout(); }
  resetPlayHud();
  updatePlayBtn(); updatePlayPauseBtn();
}
// 탐색(seek) 순수 계산 — jsdom 테스트 대상
/** frac(0~1) → phase 인덱스·누적거리·구간내 경과ms */
function playSeekTarget(phases, gtotal, frac){
  const d=Math.max(0,Math.min(1,frac))*gtotal;
  let pi=0; while(pi<phases.length-1 && d>phases[pi].b+1e-6) pi++;
  const ph=phases[pi]; return {pIdx:pi, d, elapsed:((d-ph.a)/((ph.b-ph.a)||1))*ph.dur};
}
/** 누적거리 d가 속한 leg(구간) 인덱스 */
function playLegIndexAt(legStarts, d){ let i=0; while(i<legStarts.length-1 && d>=legStarts[i+1]-1e-6) i++; return i; }
// 재생 HUD 컨트롤 배선 (일시정지·이전/다음 구간·진행바 드래그 탐색)
(function(){
  const pp=document.getElementById('playPause'); if(pp) pp.onclick=()=>{ if(play) play.toggle(); };
  const pv=document.getElementById('playPrev'); if(pv) pv.onclick=()=>{ if(play) play.prevSeg(); };
  const nx=document.getElementById('playNext'); if(nx) nx.onclick=()=>{ if(play) play.nextSeg(); };
  const bar=document.getElementById('playBar'); if(!bar) return;
  const frac=e=>{ const r=bar.getBoundingClientRect(); return (e.clientX-r.left)/(r.width||1); };
  let dragging=false, wasPlaying=false;
  bar.addEventListener('pointerdown',e=>{ if(!play) return; dragging=true; try{bar.setPointerCapture(e.pointerId);}catch(_e){} wasPlaying=!play.paused(); if(wasPlaying) play.pause(); play.seekPreview(frac(e)); e.preventDefault(); });
  bar.addEventListener('pointermove',e=>{ if(dragging&&play) play.seekPreview(frac(e)); });
  const end=()=>{ if(!dragging) return; dragging=false; if(play){ play.seekCommit(); if(wasPlaying) play.resume(); } };
  bar.addEventListener('pointerup',end); bar.addEventListener('pointercancel',end);
})();
function playTrip(){
  if(play){ stopPlay(); return; }                   // 토글: 재생/일시정지 중이면 정지
  stopPlay();                                       // 종료 직후 남은 타이머·마커 정리
  const myseq=playSeq;                              // 이 재생 세션 식별(대기 재개 유효성 검사용)
  if(!ME().ready()){ toast('지도를 불러오는 중이에요','#4f4740'); return; }
  const flat=animPath();
  if(flat.length<2){ toast('재생할 동선이 없어요','#4f4740'); return; }
  // 위치는 실거리 누적(gcum)으로 보간. 카메라가 '구간마다 고정'이라 페이싱은 팔로우-카메라용
  // 줌가중(2^zoom)이 아니라 '구간별 소요시간'으로 잡는다 — 안 그러면 도로 점이 많은 도시간
  // 구간이 일자별 재생에서 과도하게 느려진다(점 수 기반 dur + 낮은 픽셀가중의 불일치).
  const gcum=[0];                                   // 실거리 누적(위치 보간용)
  for(let i=1;i<flat.length;i++) gcum[i]=gcum[i-1]+(flat[i].breakBefore?0:haversine(flat[i-1],flat[i]));
  const gtotal=gcum[gcum.length-1];
  if(!gtotal){ toast('재생할 이동 구간이 없어요','#4f4740'); return; }
  document.body.classList.add('playing');           // 사이드바 접어 지도를 크게
  ME().relayout();                                   // 시작 카메라는 아래 enterPhase(첫 구간 fit)가 잡음
  const el=document.createElement('div'); el.style.cssText='will-change:transform';
  const car=document.createElement('span');         // 회전은 안쪽 span에 (바깥 펄스 애니와 분리)
  car.textContent=MODE_ICON[flat[0].mode]||'🚗';
  car.style.cssText='display:inline-block;font-size:28px;line-height:1;filter:drop-shadow(0 2px 3px rgba(0,0,0,.55));transition:transform .12s linear';
  el.appendChild(car);
  el.animate([{transform:'scale(1)'},{transform:'scale(1.15)'}],{duration:600,iterations:Infinity,direction:'alternate',easing:'ease-in-out'});
  animMarker=ME().moveMarker(flat[0].lat,flat[0].lng,el);
  // 줌이 바뀌는 누적거리 '경계' → 구간(phase) 분할. 각 구간은 '카메라 고정'으로 재생:
  // 진입 시 구간 전체를 한 화면에 담고 타일 로딩을 끝낸 뒤, 이동 중엔 카메라를 전혀 안 움직임
  // → 새 타일 로딩이 발생하지 않아(자동차는 오버레이라 타일 무관) 네트워크와 무관하게 매끄럽게 미끄러짐.
  const bounds=[];
  for(let i=1;i<flat.length;i++){
    const zi=flat[i].zoom||PLAY_ZOOM_IN, zp=flat[i-1].zoom||PLAY_ZOOM_IN;
    if(zi!==zp || (flat[i].breakBefore&&haversine(flat[i-1],flat[i])>1e-6)) bounds.push({dist:gcum[i],zoom:zi,index:i});
  }
  const cuts=[0]; bounds.forEach(b=>cuts.push(b.dist)); cuts.push(gtotal);
  const phases=[];
  for(let k=0;k<cuts.length-1;k++){
    const a=cuts[k], b=cuts[k+1]; if(b-a<1e-6) continue;
    const zoom = k===0? (flat[0].zoom||PLAY_ZOOM_IN) : bounds[k-1].zoom;   // 구간 내 줌 상한(도시=13, 도시간=9)
    let mnLa=90,mxLa=-90,mnLn=180,mxLn=-180; const pts=[];
    const fromIndex=k===0?0:bounds[k-1].index, toIndex=k<bounds.length?bounds[k].index-1:flat.length-1;
    for(let i=fromIndex;i<=toIndex;i++){ if(gcum[i]>=a-1e-6 && gcum[i]<=b+1e-6){ const p=flat[i]; pts.push([p.lat,p.lng]);
      mnLa=Math.min(mnLa,p.lat); mxLa=Math.max(mxLa,p.lat); mnLn=Math.min(mnLn,p.lng); mxLn=Math.max(mxLn,p.lng); } }
    if(!pts.length){ pts.push([flat[0].lat,flat[0].lng]); mnLa=mxLa=flat[0].lat; mnLn=mxLn=flat[0].lng; }
    // 화면 대각(구간이 화면을 채우는 정도) 대비 실제 경로 길이 → 직선이면 ~1, 굽이질수록↑.
    // dur을 '구간이 화면을 가로지르는 시간'으로 잡아 점 수·재생범위(일자/전체)와 무관하게 속도 일정.
    const span=Math.max(0.4, haversine({lat:mnLa,lng:mnLn},{lat:mxLa,lng:mxLn}));
    const dur=Math.min(9000, Math.max(2500, Math.max(1,(b-a)/span)*4200));   // ≈4.2초/화면
    phases.push({a,b,zoom,pts,dur});
  }
  let d=0, lastTs=null, seg=0, pIdx=0, elapsed=0, paused=false;   // elapsed=현재 구간 경과(ms)
  const applyPos=()=>{                                  // d로부터 마커 위치·방향만 갱신(카메라는 고정)
    while(seg<flat.length-2 && gcum[seg+1]<=d) seg++;
    while(seg>0 && gcum[seg]>d) seg--;                  // 탐색으로 뒤로 이동 시 보정
    const A=flat[seg], B=flat[seg+1], segLen=(gcum[seg+1]-gcum[seg])||1, f=(d-gcum[seg])/segLen;
    animMarker.move(A.lat+(B.lat-A.lat)*f, A.lng+(B.lng-A.lng)*f);
    const tf=headingTransform(A,B); if(tf) car.style.transform=tf;   // 진행 방향으로 회전
    const ic=MODE_ICON[A.mode]||'🚗'; if(car.textContent!==ic) car.textContent=ic;
    updatePlayHud(A);                                  // 현재 구간·날짜 카드
  };
  const endPlay=()=>{                                   // 종료: 일자 재생이면 그 일자 프레임, 아니면 전체 보기
    const ad=activeDay; stopPlay();
    if(ad){ const dd=trip().days[ad-1]; if(dd){ fitTo(dd.spots.filter(hasLoc).map(s=>[s.lat,s.lng]),64,15); return; } }
    fitAll();
  };
  const step=(ts)=>{
    if(paused) return;
    if(lastTs==null) lastTs=ts;
    const dt=Math.min(34, ts-lastTs); lastTs=ts;       // 프레임 잭·탭 복귀 갭 클램프 — 렉 걸려도 점프 대신 감속
    const ph=phases[pIdx];
    elapsed+=dt*playSpeed;                             // 배속 반영(0.5/1/2×)
    const t=Math.min(1, elapsed/ph.dur);               // 구간별 소요시간 기준 진행(구간 내 등속)
    d=ph.a+(ph.b-ph.a)*t;
    applyPos();                                         // 마커만 이동 · 카메라 고정 → 새 타일 로딩 없음
    updatePlayProgress(d/gtotal); updatePlaySegInfo();  // 진행바·구간번호
    if(t>=1){                                           // 이 구간 끝 → 다음 구간(fit+대기) 또는 종료
      pIdx++;
      if(pIdx<phases.length) enterPhase();
      else { animRAF=null; animEndT=setTimeout(endPlay,700); }
      return;
    }
    animRAF=requestAnimationFrame(step);
  };
  // 구간 진입: 구간 전체를 한 화면에 담고(줌 상한=구간 줌) 타일 로딩 완료+정착 후 카메라 고정 재생
  const enterPhase=(keepElapsed)=>{
    animRAF=null; animWaiting=true; updatePlayBtn();
    ME().fit(phases[pIdx].pts, 90, phases[pIdx].zoom);
    ME().waitTiles(PLAY_TILE_TIMEOUT).then(()=>{
      if(myseq!==playSeq) return;                       // 대기 중 정지/재시작됨 → 무시
      setTimeout(()=>{
        if(myseq!==playSeq) return;
        animWaiting=false; lastTs=null; if(!keepElapsed) elapsed=0;   // 새 구간 0부터(탐색이면 경과 유지)
        applyPos(); updatePlayProgress(d/gtotal); updatePlaySegInfo();
        if(!paused) animRAF=requestAnimationFrame(step);
        updatePlayBtn(); updatePlayPauseBtn();
      }, PLAY_SETTLE);
    });
  };
  // 구간(leg) 시작 누적거리 — 이전/다음 구간 이동·구간 수 표시
  const legStarts=[0];
  for(let i=1;i<flat.length;i++){ if(flat[i].breakBefore) legStarts.push(gcum[i]); }
  const pause=()=>{ if(paused) return; paused=true; if(animRAF){cancelAnimationFrame(animRAF);animRAF=null;} lastTs=null; updatePlayBtn(); updatePlayPauseBtn(); };
  const resume=()=>{ if(!paused) return; paused=false; lastTs=null; if(!animWaiting) animRAF=requestAnimationFrame(step); updatePlayBtn(); updatePlayPauseBtn(); };
  const seekPreview=(frac)=>{ d=Math.max(0,Math.min(1,frac))*gtotal; applyPos(); updatePlayProgress(d/gtotal); updatePlaySegInfo(); };
  const seekCommit=()=>{ const tt=playSeekTarget(phases,gtotal,d/gtotal); pIdx=tt.pIdx; elapsed=tt.elapsed; if(animRAF){cancelAnimationFrame(animRAF);animRAF=null;} enterPhase(true); };
  const prevSeg=()=>{ const i=playLegIndexAt(legStarts,d); const tgt=(i>0&&(d-legStarts[i])<0.3)?legStarts[i-1]:legStarts[i]; seekPreview(tgt/gtotal); seekCommit(); };
  const nextSeg=()=>{ const i=playLegIndexAt(legStarts,d); seekPreview((i<legStarts.length-1?legStarts[i+1]:gtotal)/gtotal); seekCommit(); };
  play={ paused:()=>paused, pause, resume, toggle:()=>paused?resume():pause(), seekPreview, seekCommit, prevSeg, nextSeg, legStarts, getLegIndex:()=>playLegIndexAt(legStarts,d) };
  updatePlayPauseBtn();
  enterPhase(false);                                   // 첫 구간부터 fit+타일 대기 후 출발
}
/**
 * 보는 범위를 바꾼다(전체=0 · N일차=N). **필터바 칩과 지도 범례가 같이 쓴다**(2026-09-21).
 *
 * 재생 중이면 멈추고 **새 범위로 다시 시작**하고, 아니면 그 영역으로 지도를 맞춘다.
 * ⚠️ 2026-09-21 전에는 범례가 이 규칙을 지나지 않고 `activeDay`를 직접 바꿔, 재생 처리가 통째로
 * 빠져 있었다(재생 중에는 범례가 `display:none`이라 드러나지 않았을 뿐이다).
 * @param {number} ad @param {()=>void} fitFn
 */
function setDayScope(ad, fitFn){
  const wasPlaying = !!play;
  if(wasPlaying) stopPlay();
  activeDay=ad; render();
  if(wasPlaying) playTrip();                          // 새 범위(일자/전체)로 재생 재시작
  else fitFn();
  if(ad) revealDayCard(ad-1);
}
// 행 ⋮ 메뉴는 아래 공간이 모자라면 **위로** 연다 — 절반 시트에서 아래로 열면 '위로'만 보이고
// 나머지가 화면 밖에 잘렸다(2026-09-27 UX 검토). 열 때마다 잰다(시트 높이·스크롤이 매번 다르다).
// ⚠️ 위로 열 자리는 **시트의 윗변**(붙어 있는 손잡이 아래)까지다 — 화면 위끝과 비교하면 절반 시트 가운데 행의 메뉴가
// 위로 열려 '↑ 위로·↓ 아래로'가 시트 스크롤에 잘렸다(2026-10-03 UX 검토). 위아래 어디로도 다 안 들어가면(접힌 시트)
// 시트 밖 화면에 띄운다(.float — fixed라 시트의 스크롤에 잘리지 않는다).
document.addEventListener('toggle',e=>{
  const menu=e.target; if(!(menu instanceof HTMLDetailsElement)||!menu.classList.contains('actionMenu')) return;
  const panel=menu.querySelector('.actionMenuPanel'); if(!panel) return;
  menu.classList.remove('up','float'); panel.style.top=''; panel.style.right='';
  if(!menu.open) return;
  const sb=document.getElementById('sidebar'), box=(sb&&sb.contains(menu))? sb.getBoundingClientRect() : null;
  const handle=box? (document.getElementById('sheetHandle')?.getBoundingClientRect().height||0) : 0;
  const ceil=box? Math.max(0,box.top+handle) : 0, floor=Math.min(window.innerHeight, box? box.bottom : window.innerHeight);
  const r=panel.getBoundingClientRect(), m=menu.getBoundingClientRect(), h=r.height;
  if(r.bottom<=floor-4) return;                                   // 아래로 열어도 다 보인다
  if(m.top-h>=ceil+4){ menu.classList.add('up'); return; }        // 위로 열면 시트 안에 다 들어간다
  menu.classList.add('float');
  const top=(m.top-h>=8)? m.top-h : Math.max(8, Math.min(window.innerHeight-h-8, m.bottom));
  panel.style.top=Math.round(top)+'px';
  panel.style.right=Math.round(Math.max(8, window.innerWidth-m.right))+'px';
},true);
// 띄운 메뉴는 화면에 고정이라 시트를 굴리면 ⋮와 떨어진다 — 굴리면 닫는다
document.getElementById('sidebar')?.addEventListener('scroll',()=>{
  document.querySelectorAll('.actionMenu.float[open]').forEach(d=>{ /** @type {HTMLDetailsElement} */(d).open=false; });
},{passive:true});
/** 고른 날의 카드를 일정 목록 맨 위로 — 칩을 눌렀는데 목록이 Day 1에 머물면 무엇이 바뀌었는지 모른다
 *  (2026-09-27 UX 검토: D7을 눌러도 시트는 흐린 Day 1이었다). 접힌 모바일 시트는 절반으로 올린다. */
function revealDayCard(di){
  const sb=document.getElementById('sidebar'); if(!sb) return;
  const card=sb.querySelectorAll('.dayCard')[di]; if(!card) return;
  if(sb.dataset.snap==='collapsed') setSheetSnap('half');
  const mq=(/** @type {string} */q)=>typeof window.matchMedia==='function'&&window.matchMedia(q).matches;
  const handle=mq('(max-width: 760px)')? 40 : 8;   // 모바일 시트 손잡이만큼 띄운다
  const top=sb.scrollTop+card.getBoundingClientRect().top-sb.getBoundingClientRect().top-handle;
  if(typeof sb.scrollTo==='function') sb.scrollTo({top:Math.max(0,top),behavior:mq('(prefers-reduced-motion: reduce)')?'auto':'smooth'});
  else sb.scrollTop=Math.max(0,top);
}
/** 그 날의 좌표 있는 장소가 다 보이게 — 두 컨트롤이 같은 프레이밍을 쓴다. @param {number} di */
function fitDay(di){
  fitTo(trip().days[di].spots.filter(hasLoc).map(s=>[s.lat,s.lng]).concat(photoPts(di+1)),64,15);
}
/** '오늘' 칩이 이 여행의 날이 아닐 때 하는 말 @param {{phase:string,daysUntil:number}} period */
function todayChipNote(period){
  const t=trip(), last=isoDateOf(t.days.length-1);
  if(period.phase==='BEFORE') return `D-${period.daysUntil} · ${mdLabel(t.start)}에 시작해요`;
  if(period.phase==='AFTER') return `지난 여행이에요 · ${mdLabel(last)}에 끝났어요`;
  return '여행 날짜를 정하면 오늘이 며칠째인지 바로 볼 수 있어요';
}
function renderFilter(){
  const bar = document.getElementById('filterbar'); bar.innerHTML='';
  const setScope=setDayScope;
  const all = document.createElement('button'); all.className='chip'+(activeDay?'':' active'); all.textContent='전체';
  all.onclick=()=>setScope(0, fitAll); bar.appendChild(all);
  // 여행 중 화면과 같은 판정(tripPeriodOf) — 기간 밖이면 '오늘'이 이 여행의 날이 아니다
  const period=tripPeriodOf(trip().start, trip().days.length, travelClock().todayISO);
  const todayDi=period.phase==='DURING'? period.dayIndex : -1;
  const todayBtn=document.createElement('button'); todayBtn.className='chip'+(todayDi>=0&&activeDay===todayDi+1?' active':''); todayBtn.textContent='오늘';
  // 기간 밖이면 흐리게 두고, 누르면 왜인지 말한다 — disabled는 탭에 아무 반응이 없고 이유가 마우스 툴팁에만 있었다
  // (2026-10-03 UX 검토). 이름은 '오늘' 그대로다(aria-disabled — 보조기술도 '오늘'로 읽는다).
  if(todayDi<0){ todayBtn.classList.add('off'); todayBtn.setAttribute('aria-disabled','true'); todayBtn.onclick=()=>toast(todayChipNote(period),'#4f4740'); }
  else todayBtn.onclick=()=>setScope(todayDi+1,()=>fitDay(todayDi));
  bar.appendChild(todayBtn);
  trip().days.forEach((d,i)=>{
    const b=document.createElement('button'); b.className='chip'+(activeDay===i+1?' active':''); b.title=d.title;
    b.innerHTML = colorByMode()==='day'
      ? `${dayDot(i,'width:7px;height:7px;margin-right:4px')}Day ${i+1}`
      : 'Day '+(i+1);   // 일자 표기는 'Day N' 하나다(앱·붙여넣기 미리보기·일자 카드와 같다)
    b.onclick=()=>setScope(i+1, ()=>fitDay(i));
    bar.appendChild(b);
  });
  // 예약 절약 기회 — 발견되면 필터바에서 항상 보이게 (탭 → 예약 추적). 확정과 잠재를 구분한다.
  const bs=tripSavingInfo();
  if(bs.confirmed>0||bs.potential>0){
    const sv=document.createElement('button'); sv.className='chip pxChip'+(bs.confirmed>0?'':' pxChipWarn');
    sv.textContent=bs.confirmed>0? `₩${fmtMoney(bs.confirmed)} 절약 가능` : '더 싼 옵션 · 조건 확인 필요';   // 가격 상태 기준표와 같은 글자
    sv.title=bs.confirmed>0? '동일 조건의 더 저렴한 가격이 확인됐어요 — 탭해서 확인'
                           : `최대 ₩${fmtMoney(bs.potential)} 저렴 — 조건 확인 필요. 탭해서 비교`;
    sv.onclick=openBookingList;
    bar.appendChild(sv);
  }
  const colors=cityColors(), menu=document.createElement('details'); menu.className='viewMenu';
  const cityButtons=Object.entries(colors).map(([city,c])=>`<button class="chip cityFocusBtn" data-city="${escAttr(city)}"><span class="dot" style="background:${c}"></span>${esc(city)}</button>`).join('');
  // 색상 기준은 여행 문서(colorBy)에 저장된다 — 편집이다. 보기 권한이 바꾸면 로컬만 달라져(올리지 않는다) 다음 당겨오기가
  // 헛충돌을 띄우고, 거기서 '이 기기 것 유지'를 고르면 충돌에 갇혀 일행의 변경을 더 받지 못했다
  const colorMode=readOnly()? '' : `<div class="viewMenuLabel">색상 기준</div><button class="chip" id="colorModeBtn">🎨 ${colorByMode()==='day'?'일자별':'도시별'} 색상</button>`;
  menu.innerHTML=`<summary>☷ 보기 설정⌄</summary><div class="viewMenuPanel">
    ${colorMode}
    <div class="viewMenuLabel">도시 포커스</div><div class="cityFocus">${cityButtons||'<span class="hint">도시 없음</span>'}</div></div>`;
  bar.appendChild(menu);
  const colorBtn=menu.querySelector('#colorModeBtn');
  if(colorBtn) colorBtn.onclick=()=>{ if(!guardEdit()) return; commit(()=>{ trip().colorBy=colorByMode()==='day'?'city':'day'; }); };
  menu.querySelectorAll('.cityFocusBtn').forEach(button=>button.onclick=()=>{
    const city=button.dataset.city,pts=[]; trip().days.forEach(d=>d.spots.forEach(s=>{if(s.city===city&&hasLoc(s))pts.push([s.lat,s.lng])})); fitTo(pts,80,15);
  });
  // 여행 전체 비용 — 항상 보이게, 탭하면 내역. 예약은 전액이라 '하루 비용'(날수로 나눈 몫)과 기준이 다르다
  const cb=tripCostBreakdown();
  // 총예산 대비 — 예약과 현지 지출을 모두 센 전체 비용에서 뺀다(tripBudgetStatus · lib, 서버 비용 응답과 같은 함수)
  const budgetSt=tripBudgetStatus(trip(), cb.total, fxRates);
  const cost=document.createElement('button'); cost.type='button'; cost.className='chip costChip';
  cost.textContent=budgetSt? `남은 ₩${fmtMoney(Math.abs(budgetSt.remainingKRW))}` : `비용 ₩${fmtMoney(cb.total)}`;
  if(budgetSt?.remainingKRW<0){ cost.textContent=`초과 ₩${fmtMoney(-budgetSt.remainingKRW)}`; cost.classList.add('costChipOver'); }
  cost.title='전체 비용 내역 열기'; cost.setAttribute('aria-haspopup','dialog'); cost.onclick=openCostDialog;
  bar.appendChild(cost);
  // 14일 넘는 여행은 고른 Day 칩이 가로 스크롤 밖에 있었다 — 고른 날을 칩 줄 안으로 데려온다(세로 스크롤은 건드리지 않는다)
  const on=bar.querySelector('.chip.active');
  if(on && activeDay){
    const l=on.offsetLeft, r=l+on.offsetWidth;
    if(l<bar.scrollLeft || r>bar.scrollLeft+bar.clientWidth) bar.scrollLeft=Math.max(0, l-(bar.clientWidth-on.offsetWidth)/2);
  }
  bar.querySelectorAll('.chip').forEach(c=>{ if(c.classList.contains('active')) c.setAttribute('aria-current','true'); });
}
// 후보 보드의 전역 — **`renderMenuBadges`보다 위에 있어야 한다.** `render()`가 로드 직후에 불리는데
// 선언이 아래에 있으면 TDZ로 스크립트가 통째로 죽는다(실시간 전역을 위에 두는 것과 같은 이유).
let candTripId=null, candRows=[], candBusy=false;
/**
 * ☰ 안에만 있는 것들이 **있다는 사실**을 바깥에서 알린다(2026-09-21).
 * 준비 메모와 가고 싶은 곳은 메뉴를 열기 전에는 존재를 암시하는 것이 없었다.
 *
 * ⚠️ **개수를 알려고 서버를 묻지 않는다**(§네트워크는 적게). 메모는 여행 문서에 있어 언제나 알고,
 * 후보는 이번 세션에서 그 여행의 보드를 받아 본 적이 있을 때만 센다 — 아니면 말하지 않는다.
 * ⚠️ 챙긴 메모(`done`)는 세지 않는다. 배지는 '아직 볼 것이 남았다'는 뜻이다.
 */
function renderMenuBadges(){
  const notes=tripNotes().filter(n=>n&&!n.done).length;
  const cands=(candTripId===trip().id)? candRows.length : 0;
  const put=(/**@type {string}*/id, /**@type {number}*/n)=>{
    const el=document.getElementById(id); if(!el) return;
    el.textContent=String(n); el.hidden=!n;
  };
  put('noteCount', notes); put('candCount', cands);
  put('photoCount', photoState.trail.photos);   // 올려 둔 사진 수 — 이미 메모리에 있는 것만 센다. 점(볼 것이 남았다)은 켜지 않는다
  const badge=document.getElementById('menuBadge');
  if(badge) badge.hidden=!(notes||cands);
  const more=document.getElementById('moreBtn');
  if(more){
    const parts=[notes?`준비 메모 ${notes}`:'', cands?`가고 싶은 곳 ${cands}`:''].filter(Boolean);
    more.setAttribute('aria-label', parts.length? `메뉴 · ${parts.join(' · ')}` : '메뉴');
  }
}
function renderLegend(){
  let body;
  if(colorByMode()==='day'){
    body='<b style="font-size:12px">일자</b><br>'+
      trip().days.map((d,i)=>`<span class="legDay" data-di="${i}" style="cursor:pointer">${dayDot(i)}Day ${i+1}${d.title?' · '+esc(d.title):''}</span>`).join('<br>');
  }else{
    const colors=cityColors();
    body='<b style="font-size:12px">도시</b><br>'+
      Object.entries(colors).map(([n,c])=>`<span class="dot" style="background:${c}"></span>${esc(n)}`).join('<br>');
  }
  // '일자 간 이동' 줄은 범례가 길어 굴러도 바닥에 붙어 있다 — 14일 샘플에서 잘려 보이지 않았다(2026-10-03 UX 검토)
  // 사진 기록이 지도에 보일 때만 그 선이 무엇인지 말한다 — 실제로 지나간 길이 아니라 찍은 순서다
  const photoLeg=photoStopsShown().length? `<br><span class="photoLegLine" aria-hidden="true">━━</span> 사진 찍은 순서` : '';
  document.getElementById('legend').innerHTML=body+'<div class="legFoot"><span style="color:var(--meta-warning)">- - -</span> 일자 간 이동'+photoLeg+'</div>';
  document.querySelectorAll('#legend .legDay').forEach(el=>{
    el.onclick=()=>{ const i=+el.dataset.di; setDayScope(i+1, ()=>fitDay(i)); };
  });
}
function renderSidebar(){
  const sb=document.getElementById('sidebar'), scrollTop=sb.dataset.tripId===trip().id? sb.scrollTop : 0;
  sb.dataset.tripId=trip().id; sb.innerHTML='';
  if(!sb.dataset.snap) sb.dataset.snap='half';
  const handle=document.createElement('button'); handle.id='sheetHandle'; handle.type='button'; handle.title='누르거나 위아래로 끌어 일정 패널 높이 조절';
  handle.appendChild(document.createElement('span')).className='sheetHandleText'; sb.appendChild(handle); syncSheetHandle();
  const tools=document.createElement('nav'); tools.className='planTools'; tools.setAttribute('aria-label','여행 준비');
  [['예약·결제',openBookingList],['준비 메모',openNotes]].forEach(([name,open])=>{
    const b=document.createElement('button'); b.type='button'; b.className='btn sm'; b.textContent=name; b.onclick=open; tools.appendChild(b);
  });
  sb.appendChild(tools);
  // 이전 Sortable 인스턴스 정리 (누수 방지)
  sortables.forEach(s=>{try{s.destroy();}catch(e){}}); sortables=[];
  const colors=cityColors();
  // 고칠 수 없는 여행(받은 사본·보기 권한)의 ⋮에는 할 수 있는 것만 둔다 — 예전에는 삭제·복사·위로가 그대로 있어
  // 눌러도 아무 반응이 없었고, 날짜 줄은 버튼처럼 읽혔다(2026-10-03 UX 검토)
  const ro=readOnly();
  const dayList=document.createElement('div'); dayList.id='dayList';
  trip().days.forEach((day,di)=>{
    const headC = colorByMode()==='day' ? dayColor(di) : (day.spots.length?(colors[day.spots[0].city]||'#556'):'#556');
    const card=document.createElement('div');
    card.className='dayCard'+(activeDay&&activeDay!==di+1?' dim':'')+(remoteChangedDays.has(di)?' remoteChanged':'');
    card.style.setProperty('--c',headC);
    // 전날 숙소(🏠 등록)가 있으면 오늘 첫 일정으로 '가상 이월' — prevLoc를 숙소로 시드해 첫 장소에 이동거리 표시
    const ctx=dayContext(di), carry=ctx.carry;   // anchor=ETA용(숙소/전날 마지막), carry=🏠 표시용(숙소만)
    let spotsHtml='';
    const incomingBySpot=new Map(ctx.legs.map(leg=>[leg.spotIndex,leg]));
    // 합류·숙소 복귀는 같은 목적지에 여러 가지가 닿는다. 대표 한 줄만 보여도 조회는 전부 한다.
    const routes=new Map(ctx.legs.map(leg=>[leg,requestLeg(leg.from,leg.to,leg.mode,leg.when,leg.timeZone)]));
    const tl=ctx.timeline, etas=tl.map(x=>x.eta), dm=ctx.mode, iso=isoDateOf(di), timeZone=ctx.timeZone;   // ETA는 anchor 기준 — 비숙소 전날 마지막 장소도 반영
    // 렌터카 픽업·반납 (표시 전용 — 동선·ETA와 무관). 일정의 장소와 연결된 건 그 장소 행에 붙으므로 독립 행에서 뺀다
    const carLinks=carSpotLinks(trip().days);
    const carEv=carEventsOn(tripBookings(), iso).filter(e=>!carLinks[e.kind][e.id]);
    day.spots.forEach((s,si)=>{
      const dotC = hasLoc(s)?spotColor(s,di,colors):'#857b6e';
      const inLeg=incomingBySpot.get(si), prevLoc=inLeg?inLeg.from:null;
      const incoming=prevLoc, inMode=legModeOf(day,s);   // 이 지점으로 '들어오는' 구간(수단) — 아래 ETA 안내에 사용
      // 구간: 캐시된 경로가 있으면 그걸, 아니면 직선거리 + 백그라운드 조회
      let legHtml='', legFailed=false;
      if(hasLoc(s)&&prevLoc){
        const lm=legModeOf(day,s), depart=inLeg.depart, when=lm==='transit'?planDepartISO(iso,depart,timeZone):null;
        const lid=legRequestKey(prevLoc,s,lm,when,timeZone), lc=routes.get(inLeg);
        // 경로 없음(인근 도로 스냅까지 실패)만 ⚠️ — 잠깐인 실패(오프라인·429)에 '위치를 다시 잡으라'고 하면 거짓말이다
        const failed=!lc && legCache[lid] && legCache[lid].permanent;
        legFailed=!!failed;
        legHtml = legModeBtn(day,di,si,lm) + (lc
          ? `<span class="leg" data-leg="${lid}" title="${legTitle(lc,prevLoc,s)}">${legLabel(lc,prevLoc,s)}</span>`
          : `<span class="leg${failed?' legfail':''}" data-leg="${lid}"${failed?` title="${escAttr(legFailText(lm))}"`:''}>↳${haversine(prevLoc,s).toFixed(1)}km${failed?' ⚠️':''}</span>`);
      }
      // 예약 시각이 도착 예상시각(ETA)보다 이르면 경고 (예약 놓칠 위험)
      const bookMin=s.bookAt?parseHM(s.bookAt):null;
      const bookWarn=(bookMin!=null && etas[si]-bookMin>5);   // ETA가 예약보다 5분 이상 늦음
      const cat=spotCatOf(s);
      const meta=[];
      if(s.stay){
        // 이름 앞 🏠가 이미 숙소임을 말한다 → 아이콘이 못 전달하는 연박 수만 남긴다.
        // 단 카테고리를 다른 걸로 지정해 아이콘이 🏠가 아니면 숙소라는 사실을 계속 알려준다.
        const nights=stayNights(s)>1?`${stayNights(s)}박`:'';
        const label=(cat&&cat.id==='stay')? nights : `🏠 숙소${nights?` · ${nights}`:''}`;
        if(label) meta.push(`<span class="spotMetaItem stayMeta">${label}</span>`);
      }
      const _prio=spotPriorityOf(s);
      if(_prio!=='NORMAL') meta.push(`<span class="spotMetaItem ${_prio==='MUST'?'must':'opt'}">${esc(spotPriorityLabel(_prio))}</span>`);
      // 머무는 시간 — 정하지 않으면 0분으로 계산되어 도착 시각이 1분 간격으로 붙는다. 그 사실이 행에서 보여야 한다
      // (2026-09-27 UX 검토). '정하지 않음'과 '0분(바로 이동)'은 다른 말이라 둘 다 남긴다. 숙소는 묻지 않는다.
      if(s.stayMin!=null) meta.push(`<span class="spotMetaItem stayMin">⏱ ${s.stayMin?`머묾 ${fmtDur(s.stayMin*60)}`:'바로 이동'}</span>`);
      else if(!s.stay&&!readOnly()) meta.push(`<button type="button" class="spotMetaItem stayMin unset" onclick="event.stopPropagation();openSpotModal(${di},${si},'spotStayMin')" title="머무는 시간을 정하면 다음 장소의 도착 예상이 그만큼 늦어져요">⏱ 머무는 시간 미정</button>`);
      if(!hasLoc(s)) meta.push(`<button type="button" class="spotMetaItem noloc" onclick="event.stopPropagation();openSpotModal(${di},${si})">📍 위치 지정</button>`);
      // 연결된 숙박 예약에 금액이 있으면 그 숙소의 옛 비용 칸은 계산에 안 쓴다(costDays) — 행에도 보이지 않는다
      const paidBk=s.bookingId? spotPaidByBooking(s,tripBookings()) : null;
      if(s.cost&&!(paidBk&&+paidBk.price>0)){
        const cu=CUR[s.cur], nk=cu&&s.cur!=='KRW', total=costAmountOf(s,'cost')??s.cost;
        const short=(/**@type{number}*/n,/**@type{string|undefined}*/c)=>nk?`${cu.sym}${fmtMoney(n,c)}`:`₩${fmtMoney(n)}`;
        const fare=transportFareKind(costCategoryOf(s));
        meta.push(`<span class="spotMetaItem cost"${nk?` title="${costLabel(total,s.cur)}"`:''}>💳 ${fare?'출발 교통비 ':''}${esc(costWithPeople(s,'cost',short))}</span>`);
        if(nk) meta.push(`<span class="spotMetaItem cost costConverted" aria-label="원화 환산 약 ${fmtMoney(toKRW(total,s.cur))}원">약 ₩${fmtMoney(toKRW(total,s.cur))}</span>`);
      }
      if(s.bookAt){
        const late=bookWarn? Math.round(etas[si]-bookMin) : 0;
        const bt=bookWarn
          ? `예약·입장 ${s.bookAt} · 도착 예상 ${hm(etas[si])} — 약 ${fmtDur(late*60)} 늦어요. 앞 일정을 줄이거나 예약을 옮기세요`
          : `예약·입장 ${s.bookAt} (상대가 정한 약속) — 도착 예상 ${hm(etas[si])}`;
        meta.push(`<span class="spotMetaItem book${bookWarn?' bookwarn':''}" title="${escAttr(bt)}">${ic('ticket')} ${esc(s.bookAt)}${bookWarn?' '+ic('warn'):''}</span>`);
        // 예약 시각까지 기다리는 시간(타임라인에 반영됨) — 숨은 동작을 눈에 보이게.
        // 한 시간이 넘으면 시간으로 말하고('⏳ 445분 대기'였다), 그만큼 비면 그 사이에 들를 곳을 더 담아도 된다고 잇는다(2026-10-03)
        const w=Math.round(tl[si].wait||0);
        if(w>0) meta.push(`<span class="spotMetaItem book" title="${escAttr(`도착 예상 ${hm(etas[si])} → 예약 ${s.bookAt}까지 대기. 다음 장소 도착 예상에 이 대기가 반영돼요`)}">⏳ ${fmtDur(w*60)} 대기</span>`);
        // 한 시간 넘게 비면 그 사이에 담는 길을 보이게 둔다 — 툴팁에만 있어 폰에서는 보이지 않았다(2026-10-03 UX 검토)
        if(w>=60&&si>0&&!readOnly()) meta.push(`<button type="button" class="spotMetaItem addBetween" onclick="event.stopPropagation();addSpotBefore(${di},${si})" title="${escAttr(`${s.name} 바로 앞에 장소 추가`)}">＋ 그 사이에 담기</button>`);
      }
      { const bu=safeUrl(s.bookUrl); if(bu) meta.push(`<a class="spotMetaItem book" href="${escAttr(bu)}" target="_blank" rel="noopener" onclick="event.stopPropagation()" title="예약 링크 열기">${ic('link')} 예약 링크</a>`); }
      // 명소 예약요건 — 필수인데 아직 안 했으면 주의색(iOS `needsReservation`과 같은 규칙).
      // ⚠️ 아무 말도 없는 장소에는 붙이지 않는다: 모든 명소에 '확인 필요'가 붙으면 정작 필수인 곳이 묻힌다.
      { const a=(s.admission&&typeof s.admission==='object')?s.admission:null;
        const req=admissionOf(s), booked=!!(a&&a.personalStatus==='BOOKED');
        if(booked||req!=='UNKNOWN'){
          const label=admissionLabel(req);
          const text=booked? (req==='UNKNOWN'?'예약 완료':`예약 완료 · ${label}`) : label;
          const tip=needsAdmissionBooking(s)? '예약이 필요한 곳이에요 — 아직 예약 완료로 표시하지 않았어요'
            : (a&&a.note? a.note : '명소 예약·입장 준비 — 장소 편집에서 바꿀 수 있어요');
          meta.push(`<span class="spotMetaItem adm${needsAdmissionBooking(s)?' admNeed':''}" title="${escAttr(tip)}">${ic('ticket')} ${esc(text)}</span>`);
        }
        const official=a? safeUrl(a.officialURL) : '';
        if(official) meta.push(`<a class="spotMetaItem adm" href="${escAttr(official)}" target="_blank" rel="noopener" onclick="event.stopPropagation()" title="공식 예약 페이지 열기 — 열어도 예약 완료로 바뀌지 않아요">${ic('link')} 공식 예약</a>`);
      }
      { const story=storyFor(s); if(story) meta.push(storyButtonHtml(story,'spotMetaItem story')); }
      // 이 장소에서 차를 받거나 돌려준다 — 예약과 연결해 두면 도착 순서와 어긋나지 않게 여기 붙는다
      [['carPickupId','렌터카 픽업','carPickupTime'],['carReturnId','렌터카 반납','carReturnTime']].forEach(([f,label,tf])=>{
        const bk=s[f]? bookingOf(s[f]) : null; if(!bk||bk.type!=='car') return;
        const t=bk[tf]?` ${bk[tf]}`:'';
        const tip=`${label}${t} · ${esc(bk.title)} — 탭해서 예약 상세 보기`;
        meta.push(`<button type="button" class="spotMetaItem carbkChip" onclick="event.stopPropagation();openBookingModal('${escAttr(bk.id)}')" title="${escAttr(tip)}">🚗 ${label}${esc(t)}</button>`);
      });
      // 예약 가격 추적 상태 (연결된 예약이 있을 때) — 탭하면 상세·가격 기록
      { const bk=s.bookingId? bookingOf(s.bookingId):null;
        if(bk) meta.push(`<button type="button" class="spotMetaItem pxBtn" onclick="event.stopPropagation();openBookingModal('${escAttr(bk.id)}')" title="예약 가격 추적 — 탭해서 상세와 가격 기록 보기">${bookingBadgeHtml(bk)}</button>`);
        // 샘플의 숙소는 '예시' 위치라 시세를 찾을 대상이 없다 — 이름으로 검색하면 엉뚱한 호텔이 나온다
        else if(s.stay && !readOnly() && !isSampleTrip(trip())) meta.push(`<button type="button" class="spotMetaItem pxBtn pxStart" onclick="event.stopPropagation();startHotelTracking(${di},${si})" title="예약가와 기간을 넣으면 시세를 계속 확인해 더 싼 곳이 나오면 알려줘요">💰 가격 추적 시작</button>`); }
      // 영업시간 경고: 그 날 요일·도착 예상시각에 문 닫혀 있으면 — 이유는 아래 경고 줄(hoursWarn)이 보이는 글로 말한다
      const hoursWarn=(s.hours && iso)? hoursWarnText(s.hours, new Date(iso+'T00:00:00').getDay(), etas[si], di, si) : '';
      // 함께 움직이지 않는 시간(§25~§27). 지정이 없으면 '모두'라 아무 표시도 하지 않는다 —
      // 기본이 함께 다니는 것이고, 모든 줄에 '모두'를 붙이면 그게 소음이다.
      if(s.who && s.who.length){
        const names=TC_COLLAB.whoText(s, tripMembers);
        meta.push(`<span class="spotMetaItem whoChip" title="${escAttr(`이 시간에 가는 사람: ${names}`)}">👣 ${esc(names)}</span>`);
      }
      if(s.reunion) meta.push(`<span class="spotMetaItem reunionChip" title="갈라졌던 일행이 다시 만나는 지점 — 가장 늦게 끝나는 쪽에 맞춰 시각이 계산돼요">🤝 다시 합류</span>`);
      // 시각 배지: 📌=내가 고정한 도착 / 없으면 자동 계산한 도착 예상 / ⚠️=고정 시각이 이동상 불가능
      const natMin=tl[si].natural, natTxt=(natMin>=1440? `${Math.floor(natMin/1440)}일 뒤 ${hm(natMin)}` : hm(natMin));   // 24시간 초과분은 '며칠 뒤'로
      // 기차·비행기는 거리 기반 '추정'이라 실제 시간표를 못 이긴다 → 시간표대로 넣은 고정 도착에 충돌 경고를 띄우지 않음
      const bySchedule = !!(incoming && (inMode==='train'||inMode==='flight'));
      const showConflict = tl[si].conflict && !bySchedule;
      const etaTip = tl[si].fixed
        ? (tl[si].conflict
            ? (bySchedule
                ? `📌 도착 고정 ${esc(s.at)} — ${MODE_NAME[inMode]} 시간표 기준. 앱 추정(${natTxt})보다 빠르지만 정상이에요`
                : `📌 도착 고정 ${esc(s.at)} — 이동시간상 ${natTxt}에야 도착해요. 앞 일정을 줄이거나 이 시각을 늦추세요`)
            : `📌 도착 고정 — 직접 정한 시각. 자동 계산 대신 이 시각을 써요 (이 날은 시각 순서로 정렬돼요)`)
        : `도착 예상 — 시작 시각 + 이동시간 + 머무는 시간으로 자동 계산한 추정값`;
      // 경고의 **이유는 보이는 한 줄로** — 툴팁(title)은 모바일에서 볼 수 없고, 좁은 시간 칸에서 아이콘은 잘렸다.
      const warns=[];
      if(showConflict) warns.push(`이동상 ${natTxt}에야 도착해요 — 고정 ${esc(s.at)}. 앞 일정을 줄이거나 이 시각을 늦추세요`);
      if(bookWarn) warns.push(`도착 예상 ${hm(etas[si])} — 예약 ${esc(s.bookAt)}보다 늦어요`);
      if(hoursWarn) warns.push(hoursWarn);
      // 경로를 못 찾은 구간 — '⚠️'와 툴팁뿐이라 터치로는 이유를 볼 수 없었다(2026-10-03 P2-12)
      if(legFailed) warns.push(esc(legFailText(legModeOf(day,s))));
      // 경고는 메타 칩이 아니라 **자기 줄**이다 — 문장이라 줄바꿈이 필요하고, 메타 칩은 한 줄 규칙을 지킨다.
      const warnHtml=warns.length?`<div class="spotWarn" role="note">${warns.map(w=>`<span>${ic('warn')} ${w}</span>`).join('')}</div>`:'';
      const metaHtml=warnHtml+(meta.length?`<div class="spotMeta">${meta.join(' ')}</div>`:'');
      const splitCls=s.split? ' inSplit':'';
      // 들어오는 구간은 **카드 위**에 둔다 — 아래에 두면 '↳1.2km · 15분'이 다음 장소로 가는 구간처럼 읽혔다(2026-09-27 UX 검토).
      // ⚠️ .spot 안쪽 첫 줄이라 .spotList의 자식 수는 그대로다(드래그 인덱스가 어긋나지 않는다).
      // 어디서 오는 길인지 — 전날에서 이어지면 그 출발점을 말한다(숙소면 숙소, 아니면 전날 마지막 장소)
      const fromLabel=(inLeg&&inLeg.from===ctx.anchor)? (carry? '숙소에서' : '전날 마지막 장소에서') : '이전 장소에서';
      // '이전 장소에서'는 거의 모든 행에 같은 말이라 화면에서는 뺀다(보조기술에는 남긴다) — 다른 출발점만 보인다
      const inLegHtml=legHtml?`<div class="spotLeg incoming" aria-label="${fromLabel} 오는 길"><span class="legFrom${fromLabel==='이전 장소에서'?' srOnly':''}">${fromLabel}</span>${legHtml}</div>`:'';
      spotsHtml+=`<div class="spot${splitCls}${s.reunion?' isReunion':''}${legHtml?' hasInLeg':''}" data-di="${di}" data-si="${si}"${s.split?` data-split="${escAttr(s.split)}"`:''} style="--c:${dotC}">
        ${inLegHtml}<div class="spotMain">
          <span class="spotTime eta${tl[si].fixed?' fixed':''}" title="${escAttr(etaTip)}" aria-label="${escAttr(tl[si].fixed?`도착 ${hm(etas[si])} (정한 시각)`:`도착 예상 ${hm(etas[si])}`)}">${tl[si].fixed?ic('fixed'):''}${hm(etas[si])}</span>
          <button type="button" class="spotIdentity nm" onclick="focusSpot(${di},${si})" title="${escAttr(s.name)}" aria-label="${escAttr(cat?`${cat.name} ${s.name}`:s.name)} 지도에서 보기"><span class="spotOrder">${si+1}.</span>${cat?`<span class="spotCat" title="${escAttr(cat.name)}" aria-hidden="true">${cat.icon}</span>`:''}<span class="spotName">${esc(s.name)}</span></button>
          <details class="actionMenu" onclick="event.stopPropagation()"><summary aria-label="${escAttr(s.name)} 작업 메뉴">⋮</summary><div class="actionMenuPanel">
          ${ro?'':`<button class="iconb mvup" onclick="moveSpot(${di},${si},-1)" title="위로">↑ <span>위로</span></button>
          <button class="iconb mvdown" onclick="moveSpot(${di},${si},1)" title="아래로">↓ <span>아래로</span></button>`}
          <button class="iconb" onclick="openSavedPlace(${di},${si})" title="장소 정보">ⓘ <span>장소 정보</span></button>
          ${ro?'':`<button class="iconb" onclick="openSpotModal(${di},${si})" title="편집">✎ <span>편집</span></button>
          <button class="iconb" onclick="copySpot(${di},${si})" title="복사">⧉ <span>복사</span></button>
          <button class="iconb danger" onclick="deleteSpot(${di},${si})" title="삭제">⌫ <span>삭제</span></button>`}
          </div></details>
        </div>
        ${metaHtml}
      </div>`;
    });
    // 시간대는 바뀌는 날에만 적는다 — 14일 내내 같은 'Europe/Madrid'·'시간대 미설정'이 반복됐다(2026-10-02 UX 검토).
    // 정하지 않은 상태도 계산(대중교통 시각)에 영향을 주므로 없애지 않고, 첫날(또는 정해진 날 다음)에 한 번 말한다.
    // 일정에서 읽은 시간대는 '추정'이라고 적는다 — 사람이 정한 것처럼 보이면 틀렸을 때 고칠 생각을 못 한다.
    const tzNote=(()=>{
      const prevTz=di>0? dayTimeZone(trip().days[di-1]) : null, tzInfo=dayTimeZoneInfo(day);
      if(timeZone==='Asia/Seoul'&&tzInfo.inferred) return '';   // 국내 여행의 기본값 — 알릴 것이 없다
      if(timeZone) return (di===0||timeZone!==prevTz)? timeZone+(tzInfo.inferred?' (추정)':'') : '';
      return (di===0||prevTz)? '시간대 미설정' : '';
    })();
    // 날짜 버튼의 이름은 **보이는 글자 그대로** + 하는 일이다. 툴팁이 이름이 되어 14일이 모두 '클릭해서 날짜·시간대 지정/수정'으로만
    // 읽혀 날짜를 들을 곳이 없었다(2026-10-03 UX 검토). 설명(툴팁)은 따로 남는다.
    const dateLabel=`${dateOf(di)||'날짜 지정'}${tzNote?` · ${tzNote}`:''} — 날짜·시간대 바꾸기`;
    card.innerHTML=`<div class="dayHead">
        <div class="dayHeadMain"><div class="dayTitle" role="heading" aria-level="2" aria-label="${escAttr(`Day ${di+1}${day.title?` · ${day.title}`:''}${dateSpoken(di)?` · ${dateSpoken(di)}`:''}`)}" title="Day ${di+1}${day.title?` · ${escAttr(day.title)}`:''}"><span class="dragHandle" title="드래그로 일자 순서 변경" aria-hidden="true">⠿</span> Day ${di+1}${day.title?` · ${esc(day.title)}`:''}</div>
        ${ro?'':`<details class="actionMenu" onclick="event.stopPropagation()"><summary aria-label="Day ${di+1} 작업 메뉴">⋮</summary><div class="actionMenuPanel"><button class="iconb" onclick="openDayModal(${di})" title="일자 편집">✎ <span>편집</span></button><button class="iconb" onclick="this.closest('details').open=false;openDayCostItem(${di},null)" title="이 날 쓴 돈 적기">＋ <span>쓴 돈 적기</span></button><button class="iconb" onclick="copyDay(${di})" title="일자 복사">⧉ <span>복사</span></button><button class="iconb danger" onclick="deleteDay(${di})" title="일자 삭제">⌫ <span>삭제</span></button></div></details>`}</div>
        <div class="dayHeadMeta"><span class="date"${ro?'':` onclick="event.stopPropagation();openDayModal(${di})" aria-label="${escAttr(dateLabel)}" title="${timeZone?'클릭해서 날짜·시간대 지정/수정':'클릭해서 날짜·시간대 지정 — 시간대를 넣으면 이 날 대중교통 시간이 정확해져요'}"`}>${dateOf(di)||(ro?'날짜 미정':'📅 날짜 지정')}${tzNote?` · 🌐 ${esc(tzNote)}`:''}</span>${ro?`<span class="iconb modeBtn" title="이 날 기본 이동수단: ${MODE_NAME[dm]}">${MODE_ICON[dm]}</span>`:`<button class="iconb modeBtn" onclick="event.stopPropagation();openDayModePicker(${di})" title="이 날 기본 이동수단: ${MODE_NAME[dm]} — 눌러서 바꾸기" aria-haspopup="dialog">${MODE_ICON[dm]}</button>`}${dayWeatherHtml(day,di)}</div>
      </div><div class="dayBody">
        ${day.drive?`<div class="drive driveMemo" title="직접 적은 이동 메모예요 — 아래 계산과 다를 수 있어요"><span class="memoTag">이동 메모</span>${esc(day.drive)}</div>`:''}
        ${flightsHtml(di)}
        ${(c=>c?`<div class="dayItems">${storyButtonHtml(c,'dayItem story',`🎧 ${c.name} 이야기`)}</div>`:'')(cityStoryFor(day))}
        ${''/* 일자 간 이동(전날 기준점 → 첫 장소)은 첫 장소 행의 들어오는 구간이 말한다 — 머리글에 같은 숫자를 또 적지 않는다(2026-10-02) */}
        ${(()=>{const rt=dayRoute(day,ctx.backLeg); if(rt) return `<div class="dist">${ic('ruler')} 하루 동선 약 ${(rt.m/1000).toFixed(1)}km · ${MODE_ICON[dm]}${fmtDur(rt.sec)}${rt.taxi?(dm==='taxi'?` · 🚕약 ${rt.taxi.toLocaleString()}원`:dm==='car'?` · 🚕택시로 간다면 약 ${rt.taxi.toLocaleString()}원`:''):''} <span style="opacity:.55">(${dm==='flight'?'직선':'도로 기준'})</span></div>`;
          return dayDistance(day,ctx.back)>0?`<div class="dist">${ic('ruler')} 하루 동선 약 ${dayDistance(day,ctx.back).toFixed(1)}km <span style="opacity:.55">(직선)</span></div>`:'';})()}
        ${(()=>{   // 머무는 시간을 안 정한 곳은 0분으로 계산한다 — 그러면 뒤 시각이 실제보다 이르게, 그런데도 분 단위로 정밀해 보인다.
          // 그 사실을 하루에 한 번 말하고 첫 번째 미정 장소의 체류 칸으로 데려간다(행마다 붙은 '머무는 시간 미정'은 그대로 둔다).
          const unset=day.spots.map((s,si)=>(!s.stay&&s.stayMin==null)?si:-1).filter(si=>si>=0);
          if(!unset.length||day.spots.length<2) return '';
          const txt=`시각은 도착 예상이에요 · 머무는 시간 미정 ${unset.length}곳은 0분으로 계산해 뒤 시각이 이르게 보여요`;
          return readOnly()? `<div class="dist estNote">⏱ ${txt}</div>`
            : `<button type="button" class="dist estNote" onclick="event.stopPropagation();openSpotModal(${di},${unset[0]},'spotStayMin')">⏱ ${txt} <span class="estFix">정하기</span></button>`;
        })()}
        ${(()=>{const e=dayEndMin(day, ctx.anchor, ctx.backLeg); return (e!=null&&e>22*60)?`<div class="overload" title="시작시각+체류+이동 기준 예상 종료">${ic('warn')} 일정 과밀 — 예상 종료 ${hm(e)}${e>=24*60?' (익일)':''}</div>`:'';})()}
        ${(()=>{
          const parts=[['장소·추가 비용',dayCostOn(di)],['택시',dayTaxiCost(day,di)],['예약·선결제',iso?dayBookingCost(iso)+dayScheduledCost(iso):0]]
            .filter(p=>p[1]>0);
          const tot=parts.reduce((a,p)=>a+p[1],0);
          // 하루 추가 비용(장소에 묶이지 않은 쓴 돈) — 웹에서도 적고 고친다(2026-10-04, 전에는 앱에서만 적을 수 있었다)
          const items=(day.costItems||[]).map(it=>{
            const v=costAmountOf(it,'amount'), money=v==null? '미정' : (it.cur&&it.cur!=='KRW'&&CUR[it.cur])? `${CUR[it.cur].sym}${fmtMoney(v,it.cur)}` : `₩${fmtMoney(v)}`;
            const label=`${esc(it.title||(COST_KIND[it.kind]||COST_KIND.OTHER).name)} ${esc(money)}`;
            return readOnly()? `<span class="dayItem">🧾 ${label}</span>` : `<button type="button" class="dayItem" onclick="event.stopPropagation();openDayCostItem(${di},'${escAttr(it.id)}')" title="이 비용 고치기">🧾 ${label}</button>`;
          }).join('');
          const scheduled=iso? scheduledCostItemsOn(trip(),iso).map(it=>{
            const v=costAmountOf(it,'amount'), money=v==null?'미정':costLabel(v,it.cur);
            const label=`${esc(it.title||(COST_KIND[it.kind]||COST_KIND.OTHER).name)} ${esc(money)} · 예약·결제에 입력`;
            return readOnly()? `<span class="dayItem">🧾 ${label}</span>` : `<button type="button" class="dayItem" onclick="event.stopPropagation();openBookingModal('${escAttr(it.id)}')" title="예약·결제에서 이 비용 고치기">🧾 ${label}</button>`;
          }).join('') : '';
          // 쓴 돈은 오늘까지 쓴 돈이다 — 떠나기 전 모든 날에 같은 버튼이 떠 있으면 소음이다(2026-10-05 UX 점검). 오늘·지난 날에만 두고,
          // 앞으로의 날·날짜 없는 여행은 ⋮ 메뉴의 '쓴 돈 적기'(항상)와 모바일 '비용'이 연다. 빈 날에는 두지 않는다 — '＋ 장소 추가'와 나란히 떠서 흐렸다
          const add=(readOnly()||!dayAddCostShown(di)||(!day.spots.length&&!(day.costItems||[]).length))? '' : `<button type="button" class="dayItem add" onclick="event.stopPropagation();openDayCostItem(${di},null)">＋ 쓴 돈 적기</button>`;
          const itemsLine=(items||scheduled||add)? `<div class="dayItems">${items}${scheduled}${add}</div>` : '';
          if(!tot) return itemsLine;
          const detail=parts.length>1?` <span style="opacity:.55">(${parts.map(p=>`${p[0]} ₩${p[1].toLocaleString()}`).join(' + ')})</span>`:'';
          // 합계 하나로는 "얼마나 남았지"를 알 수 없다 — 예약해 둔 돈과 이미 낸 돈을 나눠 덧붙인다.
          // 고르지 않은 것(미구분)은 어느 쪽으로도 세지 않으므로 줄에 쓰지 않는다.
          const pay=dayPaySplit(day,di,iso);
          const paidLine=pay.length? `<div class="dist payLine" title="${escAttr('비용마다 정한 결제 상태예요. 고르지 않은 비용은 어느 쪽에도 들어가지 않아요')}">${pay.map(p=>`${p[0]} ₩${p[1].toLocaleString()}`).join(' · ')}</div>`:'';
          return `<div class="dist" title="${escAttr('여러 날 걸친 예약(숙박·렌터카)과 연박 숙소는 날수로 나눈 하루치로 넣어요')}">💳 하루 비용 약 ₩${tot.toLocaleString()}${detail}</div>${paidLine}${itemsLine}`;
        })()}
        ${carry?`<div class="spot carry" style="--c:var(--subtle)" title="전날 숙소 — 오늘 첫 일정으로 자동 이월 (탭하면 지도에서 보기 · 장소 편집의 🏠 숙소 체크로 관리)"><div class="spotMain"><span class="spotTime eta">${ic('home')}</span><button type="button" class="spotIdentity nm" onclick="focusLatLng(${+carry.lat},${+carry.lng})" title="${escAttr(carry.name)}" aria-label="${escAttr(carry.name)} 지도에서 보기"><span class="spotName">${esc(carry.name)}</span></button><span class="spotMenuSpacer" aria-hidden="true"></span></div><div class="spotMeta"><span class="spotMetaItem opt">전날 숙소</span></div></div>`:''}
        ${carEv.filter(e=>e.kind==='pickup').map(carEventRowHtml).join('')}
        <div class="spotList" data-di="${di}">${spotsHtml}</div>
        ${carEv.filter(e=>e.kind==='return').map(carEventRowHtml).join('')}
        ${(()=>{   // 동선 마무리 — 그날 마지막 장소에서 숙소로 돌아가는 구간을 자동으로 보여준다(데이터에는 넣지 않음)
          const bl=ctx.backLeg; if(!bl) return '';
          const c=requestLeg(bl.from,bl.to,bl.mode,bl.when,bl.timeZone);
          const legTxt = c
            ? `<span class="leg" data-leg="${bl.key}" title="${legTitle(c,bl.from,bl.to)}">${legLabel(c,bl.from,bl.to)}</span>`
            : `<span class="leg" data-leg="${bl.key}">↳${haversine(bl.from,bl.to).toFixed(1)}km</span>`;
          return `<div class="spot back hasInLeg" style="--c:var(--subtle)" title="오늘 묵는 숙소 — 동선이 닫히도록 자동으로 이어 붙였어요 (탭하면 지도에서 보기)">
            <div class="spotLeg incoming" aria-label="마지막 장소에서 숙소로 가는 길"><span class="legFrom">마지막 장소에서</span>${legTxt}</div>
            <div class="spotMain"><span class="spotTime eta">${ic('home')}</span><button type="button" class="spotIdentity nm" onclick="focusLatLng(${+bl.to.lat},${+bl.to.lng})" title="${escAttr(bl.to.name)}" aria-label="${escAttr(bl.to.name)}로 복귀 · 지도에서 보기"><span class="spotName">${esc(bl.to.name)}</span></button><span class="spotMenuSpacer" aria-hidden="true"></span></div>
            <div class="spotMeta"><span class="spotMetaItem opt">${MODE_ICON[bl.mode]||''} 숙소 복귀 · 자동</span></div>
          </div>`;
        })()}
        ${firstStepCard(di)}
        ${firstStepCard(di)? '' : `<button class="addSpot addSpotBtn" data-di="${di}" onclick="openSpotModal(${di},-1)">＋ 장소 추가</button>`}${day.spots.filter(hasLoc).length>=3?`<button class="addSpot optBtn" onclick="optimizeDay(${di})" title="이 날의 방문 순서를 이동거리 최소로 재배열">${ic('compass')} 동선 최적화</button>`:''}
        ${day.note?`<div class="note">📝 ${esc(day.note)}</div>`:''}
      </div>`;
    card.querySelector('.dayHead').onclick=(e)=>{
      if(e.target.closest('.iconb'))return;
      remoteChangedDays.delete(di);   // 열었으면 읽은 것이다
      activeDay=di+1;render();
      const pts=day.spots.filter(hasLoc).map(s=>[s.lat,s.lng]);
      fitTo(pts,64,15);
    };
    // 일자 내 장소 드래그(일자 간 이동도 허용)
    if(window.Sortable && !readOnly()) sortables.push(Sortable.create(card.querySelector('.spotList'),{
      group:'spots', animation:150, filter:'.iconb,.noloc', preventOnFilter:false,
      delay:120, delayOnTouchOnly:true, ghostClass:'sortable-ghost', chosenClass:'sortable-chosen',
      // 끄는 동안에만 빈 날의 놓을 자리를 보인다 — 평소에는 내용 없는 점선 상자로만 보였다(2026-10-03 UX 검토)
      onStart:()=>{ dragActive=true; document.body.classList.add('spotDragging'); }, onEnd:(e)=>{ dragActive=false; document.body.classList.remove('spotDragging'); onSpotDrop(e); }
    }));
    dayList.appendChild(card);
  });
  sb.appendChild(dayList);
  // 일자 카드 드래그(순서 변경 → 날짜 자동 재배치)
  if(window.Sortable && !readOnly()) sortables.push(Sortable.create(dayList,{
    handle:'.dayHead', animation:150, filter:'.iconb', preventOnFilter:false,
    delay:120, delayOnTouchOnly:true, ghostClass:'sortable-ghost', chosenClass:'sortable-chosen',
    onStart:()=>{ dragActive=true; }, onEnd:(e)=>{ dragActive=false; onDayDrop(e); }
  }));
  const add=document.createElement('button'); add.className='btn'; add.id='addDayBtn'; add.textContent='＋ 일자 추가';
  add.onclick=()=>{ if(!guardEdit()) return; commit(()=>{ trip().days.push({title:'',drive:'',note:'',spots:[]}); }); openDayModal(trip().days.length-1); };
  sb.appendChild(add);
  sb.scrollTop=scrollTop;
  renderMobilePlanActions();
  applySpotSelection();   // 재렌더 후에도 선택 카드 강조 유지
}
// 일자 순서 변경 핸들러 (Sortable) — 인덱스 기반이라 날짜는 자동으로 따라감
function onDayDrop(evt){
  if(evt.oldIndex===evt.newIndex) return;
  const days=trip().days;
  const [moved]=days.splice(evt.oldIndex,1);
  days.splice(evt.newIndex,0,moved);
  activeDay=0;
  // render()는 Sortable 인스턴스를 재생성하므로 onEnd 스택 밖(다음 틱)에서 실행
  setTimeout(()=>{ commit(); toast('일자 순서를 바꿨어요'); },0);
}
// 장소 순서/일자 이동 핸들러 (Sortable)
function onSpotDrop(evt){
  const fromDi=+evt.from.dataset.di, toDi=+evt.to.dataset.di;
  if(fromDi===toDi && evt.oldIndex===evt.newIndex) return;
  const fromSpots=trip().days[fromDi].spots, toSpots=trip().days[toDi].spots;
  const [moved]=fromSpots.splice(evt.oldIndex,1);
  toSpots.splice(evt.newIndex,0,moved);
  // 고정 시각이 있는 날이면 드롭 후 시간순으로 재정렬 (입력한 시각이 순서를 결정)
  const resorted = trip().days[toDi].spots.some(x=>x.at) && sortDayByTime(trip().days[toDi]);
  setTimeout(()=>{ commit();
    if(fromDi!==toDi) toast(`Day ${toDi+1}${TC_ADAPT.josa('Day '+(toDi+1),'으로','로')} 이동${resorted?' · 시간순 정렬':''}`);
    else if(resorted) toast('시간순으로 정렬했어요'); },0);
}
// ── 장소 카드 선택 상태 (지도 핀·목록 탭 공통) ──
// 재렌더로 DOM이 새로 만들어져도 유지되도록 상태를 변수로 들고, 렌더 후 applySpotSelection()으로 복원한다.
// ⚠️ 선택은 자리 번호가 아니라 **장소**를 가리킨다(`selectedRef`) — 번호만 들고 있으면 '위로'를 눌렀을 때 강조와
//    '＋ N번 뒤에 장소 추가'가 그 자리에 들어온 다른 장소에 남았다(2026-10-03 UX 검토). 렌더마다 그 장소로 자리를 다시 찾고,
//    장소가 사라졌으면(삭제·원격 반영·실행취소로 객체가 바뀜) 선택을 푼다.
let selectedSpot=null;   // {di,si} | null
let selectedRef=null, selectedRefOf=null;   // 선택한 장소 객체와, 그것을 집은 selectedSpot
function selectSpotCard(di,si){ selectedSpot=(di==null)?null:{di:+di,si:+si}; applySpotSelection(); }
/** 그 장소 객체가 지금 몇째 날 몇째인가 @param {any} ref @returns {{di:number,si:number}|null} */
function locateSpot(ref){
  const days=trip().days;
  for(let di=0; di<days.length; di++){ const si=days[di].spots.indexOf(ref); if(si>=0) return {di,si}; }
  return null;
}
/** 다시 그린 뒤 그 장소 행으로 포커스를 옮긴다(기본은 행의 이름 단추) @param {number} di @param {number} si @param {string} [sel] @param {boolean} [preventScroll] @returns {boolean} */
function focusSpotRow(di,si,sel,preventScroll=false){
  const row=document.querySelector(`#sidebar .spot[data-di="${di}"][data-si="${si}"]`);
  const el=row && /** @type {HTMLElement|null} */(row.querySelector(sel||'.spotIdentity'));
  if(el) el.focus({preventScroll});
  return !!el;
}
/** 장소를 지운 뒤 — 그 자리에 올라온 다음 행, 없으면 앞 행, 그것도 없으면 그날의 장소 추가 @param {number} di @param {number} si */
function focusAfterSpotRemoval(di,si){
  if(focusSpotRow(di,si) || focusSpotRow(di,si-1)) return;
  const add=/** @type {HTMLElement|null} */(document.querySelector(`#sidebar .addSpotBtn[data-di="${di}"]`)
    || document.querySelectorAll('#sidebar .dayCard')[di]?.querySelector('.firstStep .btn, .actionMenu>summary'));
  if(add) add.focus();
}
function applySpotSelection(){
  // 새로 고른 선택이면 지금 그 자리의 장소를 집고, 이미 집은 선택이면 그 장소가 옮겨 간 자리를 따라간다
  if(selectedSpot!==selectedRefOf){ selectedRef=selectedSpot? trip().days[selectedSpot.di]?.spots[selectedSpot.si]||null : null; selectedRefOf=selectedSpot; }
  else if(selectedSpot && selectedRef){
    const at=locateSpot(selectedRef);
    if(at){ selectedSpot.di=at.di; selectedSpot.si=at.si; } else selectedSpot=null;
  }
  document.querySelectorAll('.spot.is-selected,.dayCard.is-selected').forEach(el=>el.classList.remove('is-selected'));
  const el=selectedSpot && document.querySelector(`.spot[data-di="${selectedSpot.di}"][data-si="${selectedSpot.si}"]`);
  if(selectedSpot && !el) selectedSpot=null;   // 삭제·이동으로 사라진 선택은 해제
  if(el){
    el.classList.add('is-selected');
    const card=el.closest('.dayCard'); if(card) card.classList.add('is-selected');
  }
  refreshAddSpotLabels();
}
// ── 처음 만든 여행의 다음 한 걸음 ──
// 만들고 나서 빈 화면을 마주하게 두지 않는다. 장소가 **하나라도** 담기면 사라지고,
// 일자마다 반복하지 않는다(첫 일자에만). 닫으면 그 여행에서는 다시 뜨지 않는다.
const FIRST_STEP_KEY='tripcanvas_firststep_v1';
function firstStepDismissed(id){
  try{ return (JSON.parse(localStorage.getItem(FIRST_STEP_KEY))||[]).includes(id); }catch(_){ return false; }
}
function dismissFirstStep(){
  const id=trip()&&trip().id; if(!id) return;
  try{
    const seen=JSON.parse(localStorage.getItem(FIRST_STEP_KEY))||[];
    if(!seen.includes(id)) localStorage.setItem(FIRST_STEP_KEY,JSON.stringify(seen.slice(-49).concat(id)));
  }catch(_){}
  render();
}
/** @param {number} di @returns {string} */
function firstStepCard(di){
  const t=trip();
  if(di!==0||!t||readOnly()) return '';
  if(t.days.some(d=>d.spots.length)) return '';
  if(firstStepDismissed(t.id)) return '';
  return `<div class="firstStep">
    <div class="firstStepTitle">어디부터 가볼까요?</div>
    <div class="firstStepBtns">
      <button class="btn primary" onclick="openSpotModal(0,-1)">${ic('pin')} 장소 담기</button>
      <button class="btn" onclick="document.getElementById('pasteBtn').click()">${ic('note')} 받은 일정 붙여넣기</button>
    </div>
    <button class="firstStepClose" type="button" onclick="dismissFirstStep()">이 안내 닫기</button>
  </div>`;
}

// '＋ 장소 추가'가 어디에 넣을지 밝힌다 — 선택 위치는 카드 강조 말고는 눈에 안 보인다.
// 선택은 render() 없이도 바뀌므로(장소 탭) 라벨 갱신을 applySpotSelection에 묶는다.
function refreshAddSpotLabels(){
  document.querySelectorAll('.addSpotBtn[data-di]').forEach(btn=>{
    const di=+btn.getAttribute('data-di'), day=trip().days[di]; if(!day) return;
    const sel=(selectedSpot&&selectedSpot.di===di&&day.spots[selectedSpot.si])? selectedSpot.si : null;
    btn.textContent = sel!=null? `＋ ${sel+1}번 뒤에 장소 추가` : '＋ 장소 추가';
    btn.title = sel!=null? `선택한 ${sel+1}. ${day.spots[sel].name} 바로 뒤에 넣어요 — 다른 장소를 탭하면 그 뒤로 바뀌어요`
                         : '이 날 맨 뒤에 넣어요 — 장소를 탭해 선택하면 그 바로 뒤에 넣어요';
  });
}
window.focusSpot=(di,si)=>{
  selectSpotCard(di,si);
  const s=trip().days[di].spots[si];
  if(!hasLoc(s)){ openSavedPlace(di,si); return; }
  if(activeDay && activeDay!==di+1){ activeDay=0; render(); }
  // 패널을 먼저 열고 그 패널을 뺀 곳 가운데로 옮긴다 — 좁은 화면에서는 패널을 지도가 남을 만큼만 올린다(data-map-focus)
  const pd=document.getElementById('placeDetails'); if(pd) pd.dataset.mapFocus='1';
  openSavedPlace(di,si);
  panToVisible(+s.lat, +s.lng, 13);
};
// '지도에서 보기'로 연 패널의 높이 제한은 그 한 번뿐이다 — 다른 길로 열면 원래 높이
document.getElementById('placeDetails')?.addEventListener('close',e=>{ delete e.currentTarget.dataset.mapFocus; });
// 좌표로 지도 포커스 (전날 숙소 이월 항목 탭 등 — 특정 spot 인덱스가 없을 때)
window.focusLatLng=(lat,lng)=>{
  if(activeDay){ activeDay=0; render(); }             // 필터 걸려 해당 핀이 숨겨져 있을 수 있어 전체로
  if(!ME().ready()) return;
  panToVisible(+lat, +lng, 13);
  setSheetSnap('half');
  setTimeout(()=>{ const m=markers.find(m=>Math.abs(+m.spot.lat-lat)<1e-6 && Math.abs(+m.spot.lng-lng)<1e-6); if(m) m.open(); },400);
};
// 화살표 이동: 도구 항상 노출 + 옮긴 장소를 커서 아래에 고정(스크롤 보정)해 연속 클릭 가능
// 동선 최적화 — 바로 바꾸지 않고 미리보기를 먼저 연다(2026-10-02 UX 검토: 바꾼 뒤에 "예약시각 순서 확인!" 토스트로만 알렸다).
// 순서 계획은 lib `planRouteOptimization` 하나다 — 예약·도착 고정·숙소·좌표 없는 장소·분리 묶음은 제자리에 둔다.
// 미리보기는 같은 타임라인(dayJourney)으로 바꾸기 전후의 예약 도착을 비교해, 늦어지는 예약이 있으면 적용 전에 말한다.
let _optPlan=null;
window.optimizeDay=(di)=>{
  if(readOnly()) return;
  const day=trip().days[di];
  if(day.spots.filter(hasLoc).length<3){ toast('최적화하려면 좌표 있는 장소가 3곳 이상 필요해요','#4f4740'); return; }
  const plan=planRouteOptimization(day.spots);
  if(!plan.changed){ toast(plan.fixed.length>1? '바꿀 수 있는 순서가 없어요 — 예약·시각을 정한 곳, 숙소, 마지막에 떠나는 공항·역은 제자리에 둬요' : '이미 최적에 가까운 동선이에요 👍'); return; }
  const lateOf=(spots)=>{
    const tl=dayJourney({...day, spots}, undefined, di).timeline;
    return spots.map((s,i)=>s.bookAt? Math.round(tl[i].eta-parseHM(s.bookAt)) : null);
  };
  const before=lateOf(day.spots), next=plan.order.map(k=>day.spots[k]), after=lateOf(next);
  const worse=[];
  next.forEach((s,i)=>{ const a=after[i], b=before[plan.order[i]]; if(a!=null && a>5 && a>(b||0)+1) worse.push(`${s.bookAt} ${s.name} — 약 ${fmtDur(a*60)} 늦어요`); });
  _optPlan={di, order:plan.order, rev:day.spots.map(s=>s.name).join('\u0001')};
  const body=document.getElementById('optBody');
  const moved=new Set(plan.order.filter((k,n)=>k!==n));
  body.innerHTML=`<p class="hint">직선거리 기준 이동 약 <b>${plan.beforeKm.toFixed(1)}km → ${plan.afterKm.toFixed(1)}km</b>. 실제 도로·대중교통 시간은 다를 수 있어요.</p>`+
    (worse.length? `<div class="optWarn" role="alert">${ic('warn')} 이 순서면 예약에 늦어요<ul>${worse.map(w=>`<li>${esc(w)}</li>`).join('')}</ul></div>` : '')+
    `<ol class="optList">${next.map((s,i)=>`<li class="${moved.has(plan.order[i])?'moved':''}${plan.fixed.includes(plan.order[i])?' fixed':''}">${esc(s.name)}${plan.fixed.includes(plan.order[i])&&i>0?' <span class="optTag">제자리</span>':''}${moved.has(plan.order[i])?' <span class="optTag moved">옮김</span>':''}</li>`).join('')}</ol>`+
    `<p class="hint">예약·입장 시각, 내가 정한 도착 시각, 숙소, 위치 없는 장소, 마지막에 떠나는 공항·역은 제자리에 둬요. 바꾼 뒤에도 실행취소할 수 있어요.</p>`;
  document.getElementById('optApply').textContent=worse.length? '늦어도 이 순서로 바꾸기' : '이 순서로 바꾸기';
  document.getElementById('optModalBg').classList.add('show');
};
document.getElementById('optCancel').onclick=()=>{ _optPlan=null; document.getElementById('optModalBg').classList.remove('show'); };
document.getElementById('optApply').onclick=()=>{
  const p=_optPlan; _optPlan=null; document.getElementById('optModalBg').classList.remove('show');
  if(!p||!guardEdit()) return;
  const day=trip().days[p.di];
  // 미리보기를 연 사이에 일정이 바뀌었으면(일행의 변경·다른 탭) 옛 계획을 적용하지 않는다
  if(!day || day.spots.map(s=>s.name).join('\u0001')!==p.rev || p.order.length!==day.spots.length){ toast('그사이 일정이 바뀌었어요 — 다시 최적화해 주세요','#4f4740'); return; }
  const snap=snapshot();
  commit(()=>{ day.spots=p.order.map(k=>day.spots[k]); activeDay=p.di+1; });
  const pts=day.spots.filter(hasLoc).map(s=>[s.lat,s.lng]); fitTo(pts,64,15);
  toast('방문 순서를 바꿨어요','#3e7a4c',{fn:()=>undoWith(snap)});
};
// 이동수단은 고른다 — 아이콘을 누를 때마다 다음 수단으로 넘어가면 지금 무엇인지·무엇이 있는지 모른 채 일곱 번을 눌러야 했다.
// '그날 기본'과 '이 구간만'은 다른 범위라 제목과 안내가 그 차이를 말한다.
const MODE_ORDER=['car','taxi','transit','train','walk','bike','flight'];
function openModePicker(o){
  const dlg=document.getElementById('modePicker'), list=document.getElementById('modePickerList');
  document.getElementById('modePickerTitle').textContent=o.title;
  document.getElementById('modePickerHint').textContent=o.hint||'';
  list.replaceChildren();
  let picked=null;
  o.options.forEach(opt=>{
    const b=document.createElement('button'); b.type='button'; b.className='btn modeOpt'+(opt.value===o.current?' on':'');
    b.setAttribute('role','radio'); b.setAttribute('aria-checked', opt.value===o.current?'true':'false');
    b.textContent=opt.label;
    b.onclick=()=>{ dlg.close(); if(o.pickCurrent||opt.value!==o.current) o.onPick(opt.value); };
    if(opt.value===o.current) picked=b;
    list.appendChild(b);
  });
  // 라디오라고 알렸으면 라디오처럼 움직인다 — 화살표로 고르고 Tab은 목록 전체가 한 번이다(2026-10-03 UX 검토: 7개가 각각 Tab 정지였다).
  // 화살표는 고르기만 하고 적용은 Enter·Space·누르기다 — 고를 때마다 창이 닫히며 바뀌면 지나가던 수단이 적용된다.
  const radios=Array.from(list.children);
  const check=(/** @type {Element} */on)=>radios.forEach(b=>{ b.setAttribute('aria-checked',b===on?'true':'false'); b.classList.toggle('on',b===on); /** @type {any} */(b).tabIndex=b===on?0:-1; });
  check(picked||radios[0]);
  list.onkeydown=e=>{
    const i=radios.indexOf(/** @type {any} */(e.target)); if(i<0) return;
    const step={ArrowDown:1,ArrowRight:1,ArrowUp:-1,ArrowLeft:-1}[e.key];
    const j=step? (i+step+radios.length)%radios.length : e.key==='Home'? 0 : e.key==='End'? radios.length-1 : -1;
    if(j<0) return;
    e.preventDefault(); check(radios[j]); /** @type {any} */(radios[j]).focus();
  };
  document.getElementById('modePickerCancel').onclick=()=>dlg.close();
  if(!dlg.open) dlg.showModal();
  (picked||list.firstChild)?.focus?.();
}
window.openDayModePicker=(di)=>{
  if(readOnly()) return;
  const d=trip().days[di]; if(!d) return;
  openModePicker({title:`Day ${di+1} 기본 이동수단`, hint:'이 날 모든 구간에 써요. 구간마다 따로 고른 수단은 그대로예요.',
    current:dayModeOf(d), options:MODE_ORDER.map(m=>({value:m, label:`${MODE_ICON[m]} ${MODE_NAME[m]}`})),
    // 바꾸면 다시 그리기가 연 버튼을 지운다 — 같은 날의 새 수단 버튼으로 돌아간다(2026-10-03 UX 검토)
    onPick:(m)=>{ setDayMode(di,m); /** @type {HTMLElement|null|undefined} */(document.querySelectorAll('#sidebar .dayCard')[di]?.querySelector('.modeBtn'))?.focus(); }});
};
window.setDayMode=(di,mode)=>{
  if(readOnly()||!MODE_ICON[mode]) return;
  const d=trip().days[di]; if(!d) return;
  commit(()=>{ d.mode=mode; });
  toast(`Day ${di+1} 기본 이동수단: ${MODE_ICON[mode]} ${MODE_NAME[mode]}`);
};
window.openLegModePicker=(di,si)=>{
  if(readOnly()) return;
  const day=trip().days[di], s=day&&day.spots&&day.spots[si]; if(!s) return;
  const dmn=dayModeOf(day), leg=dayContext(di).legs.find(l=>l.spotIndex===si);
  const option=leg? shortWalkOption(leg.mode,legCache[leg.key],leg.from,leg.to) : null;
  const walkHint=option? ` 도보로 바꾸면 약 ${Math.max(1,Math.round(option.min))}분(거리로 추정)이에요. 도보를 고르면 그 수단으로 다시 계산해요.` : '';
  openModePicker({title:`${s.name||'이 장소'}까지 이동수단`, hint:'이 구간만 바꿔요. 하루 전체는 일자 머리의 수단 버튼에서 바꿔요.'+walkHint,
    current:s.legMode||'',
    options:[{value:'', label:`그날 기본 따르기 (${MODE_ICON[dmn]} ${MODE_NAME[dmn]})`}].concat(MODE_ORDER.map(m=>({value:m, label:`이 구간만 ${MODE_ICON[m]} ${MODE_NAME[m]}`}))),
    onPick:(m)=>{ setLegMode(di,si,m); focusSpotRow(di,si,'.legModeBtn'); }});
};
window.setLegMode=(di,si,mode)=>{
  if(readOnly()) return;
  const day=trip().days[di], s=day&&day.spots&&day.spots[si]; if(!s) return;
  if(mode && !MODE_ICON[mode]) return;
  commit(()=>{ if(mode) s.legMode=mode; else delete s.legMode; });
  const dmn=dayModeOf(day);
  toast(mode ? `이 구간만: ${MODE_ICON[mode]} ${MODE_NAME[mode]}` : `이 구간: 그날 기본(${MODE_ICON[dmn]} ${MODE_NAME[dmn]})을 따라요`);
};
window.moveSpot=(di,si,dir)=>{
  if(readOnly()) return;
  const arr=trip().days[di].spots, ni=si+dir;
  if(ni<0||ni>=arr.length)return;
  const sb=document.getElementById('sidebar');
  const btnCls = dir<0?'mvup':'mvdown';
  const srcRow=document.querySelector(`#sidebar .spot[data-di="${di}"][data-si="${si}"]`);
  const before=srcRow?.getBoundingClientRect().top;
  // 키보드로 눌렀는가 — 그때만 메뉴를 다시 연다. ⋮ 메뉴는 바깥을 눌러도 닫히지 않아서, 마우스·터치로 옮긴 뒤에도
  // 열어 두면 패널이 목록 위에 떠 남고 그동안 미뤄 둔 다시 그리기(bgRender)도 계속 밀린다(2026-10-03 검토).
  const pressed=document.activeElement;
  let byKeyboard=!!(pressed && srcRow && srcRow.contains(pressed) && pressed.classList.contains(btnCls));
  if(byKeyboard) try{ byKeyboard=pressed.matches(':focus-visible'); }catch(_){}
  commit(()=>{ [arr[si],arr[ni]]=[arr[ni],arr[si]]; });   // 선택은 장소를 따라간다(applySpotSelection)
  // 키보드로 옮겼으면 옮긴 장소의 ⋮ 메뉴를 다시 열어 같은 버튼에 포커스를 둔다 — 다시 그리기가 메뉴를 닫아 버려
  // 연달아 옮길 수 없었고 키보드 포커스는 본문으로 떨어졌다(2026-10-03 UX 검토)
  const row=document.querySelector(`#sidebar .spot[data-di="${di}"][data-si="${ni}"]`);
  if(!row) return;
  // 스크롤은 행 기준으로 맞춘다 — 닫힌 메뉴 안의 버튼은 위치가 0이라 버튼으로 재면 엉뚱하게 튄다
  const after=row.getBoundingClientRect().top;
  if(before!=null) sb.scrollTop += (after-before); // 옮긴 장소가 커서 자리에 남도록
  if(byKeyboard){
    const menu=row.querySelector('details.actionMenu'); if(menu) menu.open=true;
    /** @type {HTMLElement|null} */(row.querySelector(`.${btnCls}`))?.focus();
  }else if(pressed && srcRow && srcRow.contains(pressed)){
    /** @type {HTMLElement|null} */(row.querySelector('.actionMenu>summary'))?.focus();   // 같은 자리의 다른 장소 ⋮가 아니라 옮긴 장소의 ⋮
  }
  // 옮긴 행을 잠깐 강조한다 — 번호만 바뀌면 무엇이 어디로 갔는지 눈으로 따라가기 어렵다
  row.classList.add('justMoved'); setTimeout(()=>row.classList.remove('justMoved'),1200);
};
window.copySpot=(di,si)=>{
  if(readOnly())return;
  const spots=trip().days[di].spots, source=spots[si]; if(!source)return;
  const copy=JSON.parse(JSON.stringify(source)); copy.name=`${source.name} 복사본`;
  delete copy.carPickupId; delete copy.carReturnId;   // 차를 받는 곳은 한 곳 — 복사본까지 픽업 지점이 되면 안 된다
  // 예약 요건은 그 장소의 성질이라 따라가지만, '내 예약 완료'는 이 방문의 사실이다 — 복사본까지 예약됐다고 말하지 않는다
  if(copy.admission&&typeof copy.admission==='object') delete copy.admission.personalStatus;
  commit(()=>spots.splice(si+1,0,copy)); toast('장소를 복사했어요');
};
// 장소 삭제는 묻지 않는다 — 실행취소가 있는데 확인창까지 거치면 마찰만 두 번이고, 그 확인창은 어느 장소인지도
// 말하지 않았다(2026-10-03 UX 검토). 대신 토스트가 지운 장소의 이름을 말하고 실행취소를 붙인다.
window.deleteSpot=(di,si)=>{
  if(readOnly())return;
  const spots=trip().days[di].spots; if(!spots[si])return;
  const snap=snapshot(); spots.splice(si,1); commit();
  spotRemoved(di,si,snap);
};
/** 장소를 지운 뒤 — 포커스는 그 자리에 올라온 행으로, 토스트는 지운 장소의 이름과 실행취소. 행의 삭제·편집기의 삭제가 같이 쓴다.
 *  @param {number} di @param {number} si @param {any} snap 지우기 전 스냅샷 */
function spotRemoved(di,si,snap){
  focusAfterSpotRemoval(di,si);
  const name=(snap.trips.find(t=>t.id===snap.activeId)?.days[di]?.spots[si]?.name)||'';
  toast(name? `"${name}"${TC_COLLAB.objParticle(name)} 지웠어요` : '장소를 지웠어요','#4f4740',
    {fn:()=>{ undoWith(snap); focusSpotRow(di,si); }});
}
window.copyDay=di=>{
  if(readOnly())return;
  const days=trip().days, source=days[di]; if(!source)return;
  const copy=JSON.parse(JSON.stringify(source)); copy.title=`${source.title||`Day ${di+1}`} 복사본`;
  commit(()=>days.splice(di+1,0,copy)); toast('일자를 복사했어요');
};
window.deleteDay=di=>{ if(!readOnly()) removeDay(di); };
/**
 * 일자 지우기 — 행의 ⋮와 일자 편집기가 같이 쓴다. 가운데 날을 지우면 뒤 날짜가 하루씩 당겨지는데
 * 확인창은 장소만 말했다(2026-10-03 UX 검토). 지우기 전에(장소가 있으면 확인창), 지운 뒤에(토스트) 그 사실을 말한다.
 * @param {number} di @param {()=>void} [beforeCommit] 일자 편집기를 닫는 일처럼 다시 그리기 전에 할 것
 * @returns {boolean} 지웠는가
 */
function removeDay(di, beforeCommit){
  const days=trip().days; if(days.length<=1){toast('여행에는 일자가 하나 이상 필요해요','#b4342a');return false;}
  const n=days[di].spots.length, last=di===days.length-1;
  // 마지막 날이면 뒤에 당겨질 날이 없다. 날짜를 정하지 않은 여행은 일자 번호가 당겨진다.
  const shift=last? '' : dateOf(di)? `${dateOf(di+1)} → ${dateOf(di)}` : `Day ${di+2} → Day ${di+1}`;
  if(n && !confirm([`Day ${di+1}${dateOf(di)?` · ${dateOf(di)}`:''}의 장소 ${n}곳도 함께 지워져요.`,
    shift? `이후 날짜가 하루씩 당겨져요 — ${shift}.` : '', '계속할까요?'].filter(Boolean).join('\n'))) return false;
  const snap=snapshot(), scope=activeDay;
  days.splice(di,1); activeDay=0;
  if(beforeCommit) beforeCommit();
  commit();
  const head=i=>/** @type {HTMLElement|null|undefined} */(document.querySelectorAll('#sidebar .dayCard')[i]?.querySelector('.actionMenu>summary'));
  (head(di)||head(di-1))?.focus();
  toast(shift? `일자를 지웠어요 · 이후 날짜가 하루씩 당겨졌어요 (${shift})` : '일자를 지웠어요','#4f4740',
    {fn:()=>{ undoWith(snap,scope); head(di)?.focus(); }});
  return true;
}

// ───────────────── 장소 모달 ─────────────────
let editing = null; // {di, si} si=-1이면 추가
// 여행 중 안내에서 연 장소 추가(식사 제안) — 닫거나 담으면 안내로 돌아간다 {di}. 다른 곳에서 열면 비운다
let _spotFromTravel = null;
let _pickedHours = null;   // 검색 결과에서 선택한 영업시간 (저장 시 반영)
// 모달을 열 때 자동으로 채운 도시값(일자 첫 장소 기준 등). 사용자가 손대지 않은 '자동 프리필'인 동안엔
// 지도 클릭·검색 지정으로 실제 도시를 덮어써도 되지만, 직접 입력한 값은 보존한다.
let _cityPrefill = '';
let _namePrefill = '';   // 자동 채운 이름(검색/역지오코딩) — 사용자 입력과 구분
// 도시 칸을 미리 채운 그날 장소의 위치 — 칸이 그대로면 검색은 도시 이름을 다시 찾지 않고 이 위치를 기준으로 쓴다
let _anchorPrefill = null;
/** 그 장소 **바로 앞**에 새 장소 — 앞 장소를 고른 뒤 추가를 연다(삽입 위치 규칙은 openSpotModal 하나다) */
window.addSpotBefore=(di,si)=>{ selectSpotCard(di,si-1); openSpotModal(di,-1); };
window.openSpotModal=(di,si,focusId)=>{
  if(!guardEdit()) return;
  // 새 장소는 '선택한 장소 바로 뒤'에 넣는다 — 선택이 없거나 다른 날이면 맨 뒤(기존 동작)
  const after=(si<0 && selectedSpot && selectedSpot.di===di && trip().days[di].spots[selectedSpot.si]) ? selectedSpot.si : null;
  editing={di,si,after}; _spotFromTravel=null;
  const isNew = si<0;
  document.getElementById('spotModalTitle').textContent = isNew?'장소 추가':'장소 편집';
  document.getElementById('spotDelBtn').style.display = isNew?'none':'block';
  // 새 장소의 도시는 그날의 장소에서 — 공항·역은 건너뛴다(공항이 있는 도시가 그날 검색의 기준이 되면 안 된다, P0-1)
  const anchorSpot = isNew? searchAnchorSpot(trip().days, di, true) : null;
  const anchorCity = (anchorSpot && anchorSpot.city && anchorSpot.city!=='기타')? anchorSpot.city : '';
  const s = isNew? {name:'',city:anchorCity,desc:'',opt:false,lat:'',lng:''} : trip().days[di].spots[si];
  _anchorPrefill = (anchorCity && hasLoc(anchorSpot))? {lat:+anchorSpot.lat, lng:+anchorSpot.lng} : null;
  _pickedHours = s.hours||null;   // 편집 시 기존 영업시간 보존
  document.getElementById('spotName').value=s.name;
  document.getElementById('spotCity').value=s.city;
  _cityPrefill = s.city||'';   // 이후 자동 채움이 이 프리필 값은 덮어써도 됨(사용자 입력은 아님)
  _namePrefill = '';           // 기존 이름은 사용자 값 → 자동 채움이 안 덮게(빈 값일 때만 채움)
  document.getElementById('spotDesc').value=s.desc||'';
  // 숙소로 계산되는 장소는 종류도 숙소로 보인다 — 종류와 '오늘 밤 묵어요'가 다른 말을 하지 않게(P1-14)
  document.getElementById('spotCat').value=s.cat||(s.stay?'stay':'');
  document.getElementById('spotPriority').value=spotPriorityOf(s);   // must/opt 두 플래그를 한 값으로
  document.getElementById('spotStay').checked=!!s.stay;
  document.getElementById('spotNights').value=stayNights(s);
  syncStayRow();
  document.getElementById('spotAt').value=s.at||'';
  document.getElementById('spotLegMode').value=s.legMode||'';   // 이 지점으로 오는 구간 수단(빈값=일정 기본)
  // '정하지 않음'은 빈 칸으로 둔다 — 0으로 프리필하면 이름만 고쳐 저장해도 미정이 0분으로 굳는다
  document.getElementById('spotStayMin').value=(s.stayMin!=null? s.stayMin : '');
  // 비용은 요약 한 줄 — 고치면 장소 비용 창의 초안에 담기고 장소를 저장할 때 들어간다(renderSpotCostSummary)
  _spotCostDraft=spotCostDraftFrom(s);
  renderSpotCostSummary();
  document.getElementById('spotBookAt').value=s.bookAt||'';
  document.getElementById('spotBookUrl').value=s.bookUrl||'';
  drawAdmission(s.admission);
  syncAdmissionBox();
  document.getElementById('spotIdentity').open=!isNew;
  document.getElementById('spotSchedule').open=!isNew&&!!(s.at||s.stayMin!=null||s.desc);
  document.getElementById('spotAdvanced').open=!isNew&&!!(s.legMode||spotPriorityOf(s)!=='NORMAL');   // 비용은 기본 영역이라 상세 설정을 펴는 이유가 아니다(2026-10-05)
  document.getElementById('spotLat').value=s.lat; document.getElementById('spotLng').value=s.lng;
  document.getElementById('spotPlaceId').value=s.placeId||'';
  document.getElementById('spotKakaoId').value=s.kakaoId||'';
  setCoordHint(s.lat,s.lng);
  // 도시 예시는 이 여행의 도시로 — 도쿄 여행에 '예: 마드리드'가 떴다
  { const known=trip().days.flatMap(d=>d.spots).map(x=>x&&x.city).find(c=>c&&c!=='기타');
    const fromName=String(trip().name||'').replace(/\s*여행\s*$/,'').replace(/^[^\p{L}]+/u,'').trim();
    document.getElementById('spotCity').placeholder='예: '+(known||fromName||'도쿄'); }
  document.getElementById('spotSearch').value=''; document.getElementById('searchRes').innerHTML='';
  const daySel=document.getElementById('spotDay');
  daySel.innerHTML=trip().days.map((d,i)=>`<option value="${i}" ${i===di?'selected':''}>Day ${i+1} · ${esc(d.title||dateOf(i))}</option>`).join('');
  drawWhoChips(s.who);
  // 이름표가 아직 없으면 받아서 칩만 다시 그린다 — 페이지 전체를 다시 그리지 않는다
  const info=tripRoles[trip().id];
  if(info && info.count>1 && !tripMembers.length)
    ensureMembers(trip().id, info).then(()=>{
      // 응답이 늦게 오면 그 사이 모달이 닫혔을 수도, 페이지가 사라졌을 수도 있다 — 늦은 응답이 예외를 던지지 않게 한다
      try{ const bg=document.getElementById('spotModalBg'); if(bg && bg.classList.contains('show')) drawWhoChips(s.who); }catch(e){}
    });
  document.getElementById('spotSearchPanel').open=isNew||!mediaMatches('(max-width:760px)');
  document.getElementById('spotSearchPanel').classList.toggle('newSpot',isNew);
  document.getElementById('spotModalBg').dataset.initialFocus=isNew? '#spotSearch' : '#spotModalTitle';
  document.getElementById('spotModalBg').classList.add('show');
  // 행에서 특정 칸(예: '머무는 시간 미정')을 눌러 열었으면 그 칸으로 바로 — 모달의 기본 포커스 뒤에 옮긴다
  if(focusId) setTimeout(()=>{ const el=document.getElementById(focusId); if(el){ const details=el.closest('details'); if(details) details.open=true; el.focus(); el.scrollIntoView({block:'center'}); } },60);
};

/**
 * 지금 골라진 참여자. **칩에서 다시 읽지 않고 여기 둔다** — 칩이 없는 id(나간 사람)까지
 * 그대로 들고 있어야 이름만 고친 저장에 참여자가 바뀌지 않는다.
 * @type {string[]}
 */
let _pickedWho=[];
/**
 * "누가 가나요" 칩. 혼자 쓰는 여행에서는 아예 보이지 않는다 — 고를 사람이 없다.
 * 아무도 고르지 않은 것이 기본이고 그게 '모두'다(§26).
 * 켜고 끄는 규칙은 `collab.js`의 `pickWho` 하나다(iOS가 같은 것을 복제한다).
 */
function drawWhoChips(who){
  const wrap=document.getElementById('spotWho'), section=document.getElementById('spotWhoSection');
  if(!wrap||!section) return;
  const members=tripMembers.filter(m=>m&&m.user_id);
  _pickedWho=Array.isArray(who)? who.slice() : [];
  section.style.display = (members.length>1 && TC_COLLAB.canAssignWho(myRole())) ? 'block' : 'none';
  wrap.innerHTML='';
  if(members.length<=1) return;
  const ids=members.map(m=>m.user_id);
  const picked=new Set(_pickedWho);
  const all=document.createElement('button');
  all.type='button'; all.className='chip whoChipBtn'+(picked.size?'':' active');
  all.textContent='모두';
  all.onclick=()=>drawWhoChips([]);
  wrap.appendChild(all);
  for(const m of members){
    const b=document.createElement('button');
    b.type='button'; b.className='chip whoChipBtn'+(picked.has(m.user_id)?' active':'');
    b.dataset.uid=m.user_id;
    b.textContent=(m.me?'나':TC_COLLAB.memberName(m));
    b.onclick=()=>drawWhoChips(TC_COLLAB.pickWho(_pickedWho, m.user_id, ids));
    wrap.appendChild(b);
  }
}
/** 지금 골라진 참여자. 아무도 없으면 undefined(=모두) — 기본값은 저장하지 않는다 */
function pickedWho(){ return _pickedWho.length? _pickedWho.slice() : undefined; }

/** 사용자가 '지금 확인했어요'를 누른 시각. 저장할 때만 문서로 간다 @type {string|null} */
let _pickedCheckedAt=null;
/**
 * 명소 예약·입장 준비 칸을 채운다. **확인 시각은 여기서 만들지 않는다** — 사람이 누를 때만 찍힌다.
 * 요건은 '확인 필요'가 기본이고, 그 상태로만 두면 저장하지 않는다(기본값은 문서에 남기지 않는다).
 */
function drawAdmission(admission){
  const a=(admission&&typeof admission==='object')?admission:{};
  _pickedCheckedAt=(typeof a.checkedAt==='string')?a.checkedAt:null;
  document.getElementById('spotAdmReq').value=admissionOf({admission:a});
  document.getElementById('spotAdmBooked').checked=a.personalStatus==='BOOKED';
  document.getElementById('spotAdmPeople').value=(a.people!=null? a.people : '');
  // 여행 인원은 칸을 채우지 않고 보여만 준다 — 채우면 아무것도 적지 않은 장소에 예약 정보가 생긴다. 예약 완료를 켤 때 채운다
  const tp=tripPeopleOf(trip());
  document.getElementById('spotAdmPeople').placeholder=tp? `${tp}명` : '미정';   // 반 폭 칸이라 짧게 — "여행 인원 2명"은 "여행"으로 잘렸다(2026-10-05)
  document.getElementById('spotAdmUrl').value=a.officialURL||'';
  document.getElementById('spotAdmNote').value=a.note||'';
  drawAdmissionChecked();
}
function drawAdmissionChecked(){
  const el=document.getElementById('spotAdmChecked');
  el.textContent=_pickedCheckedAt? `직접 확인 · ${_pickedCheckedAt.slice(0,16).replace('T',' ')}` : '';
}
/**
 * 지금 입력된 예약·입장 준비. 아무 말도 하지 않았으면 undefined — 빈 껍데기를 문서에 남기지 않는다.
 * ⚠️ 예약 완료를 끄면 `personalStatus`를 아예 빼 둔다(없음과 `NOT_BOOKED`는 같은 뜻이고 기본값은 저장하지 않는다).
 * @returns {any}
 */
function pickedAdmission(){
  const req=document.getElementById('spotAdmReq').value;
  const url=document.getElementById('spotAdmUrl').value.trim();
  const note=document.getElementById('spotAdmNote').value.trim();
  const peopleText=String(document.getElementById('spotAdmPeople').value||'').trim();
  const out=/**@type {Record<string,any>}*/({source:'USER',
    requirement:ADMISSION_REQUIREMENTS.some(r=>r.id===req)?req:'UNKNOWN'});
  if(document.getElementById('spotAdmBooked').checked) out.personalStatus='BOOKED';
  // 'www.louvre.fr'처럼 주소창에서 옮겨 적은 주소는 https를 붙여 받는다 — 'http://'는 그대로 거절된다(admissionURL)
  if(url) out.officialURL=/^www\./i.test(url)? 'https://'+url : url;
  if(note) out.note=note;
  if(peopleText){ const n=parseInt(peopleText,10); if(!isNaN(n)) out.people=n; }
  if(_pickedCheckedAt) out.checkedAt=_pickedCheckedAt;
  const said=out.requirement!=='UNKNOWN'||out.personalStatus||out.officialURL||out.note||out.people!=null||out.checkedAt;
  return said? out : undefined;
}
document.getElementById('spotAdmBooked').addEventListener('change',e=>{
  const people=document.getElementById('spotAdmPeople'), tp=tripPeopleOf(trip());
  if(/**@type {HTMLInputElement}*/(e.target).checked && !people.value.trim() && tp) people.value=String(tp);
});
// 확인 시각은 사람이 확인한 때만 찍는다 — 저장·조회로 자동 생성하지 않는다(그러면 아무것도 뜻하지 않는다)
document.getElementById('spotAdmConfirm').onclick=()=>{
  _pickedCheckedAt=new Date().toISOString().replace(/\.\d{3}Z$/,'Z');
  drawAdmissionChecked();
  toast('공식 정보를 확인한 시각을 적어 뒀어요 — 예약 완료와는 달라요');
};
document.getElementById('spotCancel').onclick=()=>{ document.getElementById('spotModalBg').classList.remove('show'); backToTravel(); };
/** 여행 중 안내에서 연 편집기를 닫으면 안내로 돌아간다. 돌아갔으면 true */
function backToTravel(){
  const from=_spotFromTravel; _spotFromTravel=null;
  if(!from) return false;
  document.getElementById('travel').classList.add('show');
  renderTravel(Math.min(from.di, trip().days.length-1));
  return true;
}
document.getElementById('spotAdvanced').addEventListener('toggle',e=>{
  const badge=document.querySelector('#spotModalBg .stepBadge'); if(badge) badge.textContent=e.target.open?'상세 설정':'기본 정보';
});
document.getElementById('spotSave').onclick=()=>{
  const hadLocations=trip().days.some(day=>day.spots.some(hasLoc));
  const name=document.getElementById('spotName').value.trim();
  const lat=parseFloat(document.getElementById('spotLat').value), lng=parseFloat(document.getElementById('spotLng').value);
  if(!name) return fieldError('spotName','장소 이름을 입력해 주세요');
  { const bad=badTimeField(document.getElementById('spotModalBg')); if(bad) return fieldError(bad,'시각을 확인해 주세요 — 00:00부터 23:59까지 (예: 19:00)'); }
  // 체류는 분 단위 정수다 — '1.5'를 말없이 1분으로 읽으면 한 시간 반을 뜻했을 수도 있는 값이 사라진다
  { const raw=String(document.getElementById('spotStayMin').value||'').trim();
    if(raw&&!/^\d+$/.test(raw)) return fieldError('spotStayMin','머무는 시간은 분 단위 정수로 적어 주세요 (예: 1시간 30분 → 90)'); }
  // 위치 없이 이미 일정에 있는 장소(붙여넣기에서 위치를 못 찾은 곳 등)는 위치 없이도 고쳐 저장한다 —
  // 위치를 정하기 전까지 체류 시간 하나도 못 고치면 안 된다. 새 장소는 여전히 위치를 먼저 정한다.
  const editingPlaceless=editing&&editing.si>=0&&!hasLoc(trip().days[editing.di]?.spots[editing.si]||{});
  if((isNaN(lat)||isNaN(lng))&&!editingPlaceless) return fieldError('spotSearch','위치를 정해 주세요 — 검색하거나 지도에서 골라요');
  // 예약·입장 준비는 서버(`validateTripPayload`)가 거절할 값을 저장 전에 같은 문장으로 말한다
  const admission=pickedAdmission();
  if(admission){ const admErr=admissionError(admission); if(admErr) return fieldError(/공식 페이지/.test(admErr)?'spotAdmUrl':/메모/.test(admErr)?'spotAdmNote':/인원/.test(admErr)?'spotAdmPeople':'spotAdmReq',admErr); }
  if(!isNaN(lat)&&!isNaN(lng)&&!farPlaceConfirmed(name,{lat,lng})) return;
  const s={name,city:document.getElementById('spotCity').value.trim()||'기타',desc:document.getElementById('spotDesc').value.trim(),
    stay:document.getElementById('spotStay').checked,
    // 연박 수는 숙소일 때만 저장, 1박이면 생략(기본값 — 하위호환)
    nights:(document.getElementById('spotStay').checked && stayNights({nights:document.getElementById('spotNights').value})>1)
      ? stayNights({nights:document.getElementById('spotNights').value}) : undefined,
    at:normHM(document.getElementById('spotAt').value)||undefined,
    legMode:(document.getElementById('spotLegMode').value||undefined),   // 구간별 수단(빈값이면 일정 기본)
    // ⚠️ `parseInt(v)||60`으로 쓰면 **0을 넣어도 60이 된다**(0이 falsy). 0은 유효한 값이다.
    // ⚠️ 그리고 **빈 칸을 0으로 굳히지 않는다.** '정하지 않음'과 '0분(들렀다 바로 이동)'은 계산은 같아도
    //    다른 말이고, 0으로 굳히면 앱의 "머무는 시간 미정 N곳" 안내에서 그 장소가 조용히 사라진다.
    stayMin:(()=>{ const raw=String(document.getElementById('spotStayMin').value||'').trim();
      if(!raw) return undefined;                                   // 빈 칸 = 정하지 않음
      const n=parseInt(raw); return isNaN(n)? undefined : Math.max(0,n); })(),
    bookAt:normHM(document.getElementById('spotBookAt').value)||'',
    bookUrl:document.getElementById('spotBookUrl').value.trim(),
    placeId:(document.getElementById('spotPlaceId').value||undefined),   // 예약 가격 추적의 호텔 identity
    kakaoId:(document.getElementById('spotKakaoId').value||undefined),   // 국내 장소 신원 — 지도 링크가 바로 길찾기로 열린다
    cat:(document.getElementById('spotCat').value||undefined),           // 미지정이면 이름 추론에 맡긴다
    who:pickedWho(),                                                     // 비었으면 모두(§26)
    admission,                                                           // 명소 예약요건 — 아무 말도 없으면 undefined
    hours:_pickedHours||undefined,lat:isNaN(lat)?undefined:lat,lng:isNaN(lng)?undefined:lng};
  const targetDay=parseInt(document.getElementById('spotDay').value);
  applySpotPriority(s, document.getElementById('spotPriority').value);   // 기본값(보통)은 저장하지 않는다
  // 예약 금액이 있으면 예약이 기준이고, 미정이면 장소에 적은 금액이 기준이다.
  const linkedBooking=editing.si>=0&&spotPaidByBooking(trip().days[editing.di]?.spots[editing.si], tripBookings());
  const paidByBooking=linkedBooking&&+linkedBooking.price>0;
  if(!paidByBooking) SPOT_COST_KEYS.forEach(k=>{ if(_spotCostDraft[k]!=null) s[k]=_spotCostDraft[k]; });
  const isEdit=editing.si>=0;
  // 다른 날로 옮기는 편집은 되돌릴 수 있게 바꾸기 전에 찍어 둔다 — 장소가 그날 맨 뒤로 가는데 '저장했어요'뿐이었다
  const from={di:editing.di, si:editing.si}, moved=isEdit && targetDay!==editing.di, snap=moved? snapshot() : null;
  const prevObj=isEdit? trip().days[editing.di].spots[editing.si] : null;
  // 예약·렌터카 연결은 이 모달에서 만들지도 지우지도 않는다(예약 편집기 소관) → 편집 시 그대로 물려준다.
  // 새 객체로 갈아끼우느라 떨어뜨리면, 메모만 고쳐도 픽업이 연결에서 풀려 독립 행으로 되돌아간다.
  if(isEdit){
    const prev=trip().days[editing.di].spots[editing.si]||{};
    if(prev.bookingId) s.bookingId=prev.bookingId;
    // 영수증 사진은 이 편집기가 다루지 않는다. 연결된 숙소의 옛 비용 칸도 그대로 물려준다(예약이 금액을 내는 동안 계산에는 안 쓴다)
    for(const key of paidByBooking? [...SPOT_COST_KEYS,'photos'] : ['photos']) if(prev[key]!=null) s[key]=prev[key];
    // 박 수는 연결된 예약 기간이 정한다(lodgingNights) — 칸이 숨어 있으니 예전 값을 그대로 둔다
    if(linkedBooking&&lodgingNightsText(linkedBooking)) { if(prev.nights!=null) s.nights=prev.nights; else delete s.nights; }
    if(prev.candidateId!=null) s.candidateId=prev.candidateId;
    if(prev.carPickupId) s.carPickupId=prev.carPickupId;
    if(prev.carReturnId) s.carReturnId=prev.carReturnId;
    // 분리 묶음·합류 표시도 이 모달에서 만들지 않는다 — 메모만 고쳐도 나란한 일정이 풀리면 안 된다
    if(prev.split) s.split=prev.split;
    if(prev.reunion) s.reunion=prev.reunion;
    // 이 편집기가 다루지 않는 그 밖의 필드도 물려준다 — 다녀옴 표시(status)·앱이 쓰는 필드가 이름 한 줄 고칠 때 사라졌다(2026-10-04).
    // 편집기가 정하는 칸(SPOT_FORM_KEYS)만 폼의 값이고, 비운 칸은 그대로 비운다.
    for(const key of Object.keys(prev)) if(!SPOT_FORM_KEYS.has(key) && !(key in s)) s[key]=prev[key];
  }
  if(isEdit && targetDay===editing.di){
    trip().days[targetDay].spots[editing.si]=s;         // 같은 날 편집은 제자리 교체 (맨 뒤로 밀지 않음)
  }else{
    if(isEdit) trip().days[editing.di].spots.splice(editing.si,1);   // 다른 날로 옮길 때만 이동
    const dst=trip().days[targetDay].spots;
    // 새 장소는 선택한 장소 바로 뒤 — 일자를 바꿨거나 선택이 없으면 맨 뒤
    const at=(!isEdit && editing.after!=null && targetDay===editing.di) ? Math.min(editing.after+1, dst.length) : dst.length;
    dst.splice(at,0,s);
  }
  // 고정 시각이 있으면 그날을 시간순으로 자동 정렬 (제자리 편집이라 시각이 그대로면 순서 안 바뀜)
  const sorted = trip().days[targetDay].spots.some(x=>x.at) && sortDayByTime(trip().days[targetDay]);
  // 방금 넣은 장소를 선택해 둔다 — 연달아 추가하면 계속 그 뒤로 붙는다.
  // 렌더 전이라 DOM은 없다 → selectSpotCard가 아니라 상태만 두고, 렌더 끝의 applySpotSelection이 복원한다.
  if(!isEdit){ const ni=trip().days[targetDay].spots.indexOf(s); if(ni>=0) selectedSpot={di:targetDay, si:ni}; }
  else if(prevObj && selectedRef===prevObj) selectedRef=s;   // 고친 장소가 선택돼 있었다면 새 객체로 이어 받는다
  document.getElementById('spotModalBg').classList.remove('show');
  commit(); if(!hadLocations) fitEntry();
  // 여행 중 안내에서 왔으면 안내로 돌아간다 — 그때 '하나 더 담기'는 안내 화면 아래 층에 열려 보이지 않으므로 붙이지 않는다
  const fromTravel=backToTravel();
  // 포커스는 담거나 고친 장소의 행으로 — 연 버튼은 다시 그리기가 지웠다(2026-10-03 UX 검토). 안내로 돌아갔으면 거기 둔다
  const placed=locateSpot(s); if(placed && !fromTravel) focusSpotRow(placed.di, placed.si,undefined,isEdit&&!moved);
  if(moved){
    toast(sorted? `Day ${targetDay+1}에 시간순으로 옮겼어요` : `Day ${targetDay+1} 맨 뒤로 옮겼어요`, '#3e7a4c', [
      {label:'보기', fn:()=>{ setDayScope(targetDay+1, ()=>fitDay(targetDay)); const p=locateSpot(s); if(p) focusSpotRow(p.di, p.si); }},
      {label:'실행취소', fn:()=>{ undoWith(snap); focusSpotRow(from.di, from.si); }}]);
    return;
  }
  // 새 장소를 담았으면 같은 날에 이어서 담을 수 있게 — 방금 담은 장소 뒤에 붙는다(selectedSpot)
  toast(sorted?'저장했어요 · 시간순으로 정렬했어요':(isEdit?'저장했어요':`Day ${targetDay+1}에 담았어요`), '#3e7a4c',
    (isEdit||readOnly()||fromTravel)? undefined : {label:'하나 더 담기', fn:()=>{ openSpotModal(targetDay,-1); document.getElementById('spotSearch').focus(); }});
};
document.getElementById('spotDelBtn').onclick=()=>{
  const snap=snapshot(), {di,si}=editing;
  trip().days[di].spots.splice(si,1);
  document.getElementById('spotModalBg').classList.remove('show');
  commit(); spotRemoved(di,si,snap);
};
// 장소 검색 — 국내(한글)는 카카오 우선, 그 외 Google Places (routedSearch)
let searching=false;
/**
 * 검색 기준점 — 도시 칸 → (칸이 비었으면) 이 여행의 가까운 날 장소. 칸이 미리 채운 그대로면 그날 장소의 위치를 쓴다.
 * 파리 여행의 빈 날(도시 칸이 빈)에서 '오르세 미술관'을 한글로 찾으면 국내로 가 청주·수원이 나왔다(2026-10-03 P0-1).
 * 다른 날의 장소는 국내/해외를 가르는 데만 쓴다(loose) — 부산 가는 날의 '해운대'를 서울 주변으로 좁히지 않게.
 */
async function searchBaseFor(city, looseSpot){
  if(city){
    if(_anchorPrefill && city===String(_cityPrefill||'').trim()) return {near:_anchorPrefill};
    const a=await cityAnchorOf(city); return a? {near:a} : null;
  }
  if(!looseSpot) return null;
  const a=hasLoc(looseSpot)? {lat:+looseSpot.lat,lng:+looseSpot.lng} : await cityAnchorOf(looseSpot.city);
  return a? {near:a, loose:true} : null;
}
const FAR_PLACE_KM=300;   // 이만큼 떨어진 곳을 담을 때는 한 번 묻는다 — '수백 km'는 대개 다른 곳을 집은 것이다
function fmtKm(km){ return `${Math.round(km).toLocaleString('ko-KR')}km`; }
/** 이 장소가 일정의 다른 장소에서 얼마나 떨어졌는지(km) — 편집 중인 그 장소와는 비교하지 않는다 */
function spotDistanceFromPlan(di, point){
  const skip=(editing&&editing.si>=0)? trip().days[editing.di]?.spots[editing.si] : undefined;
  return planDistanceKm(trip().days, di, point, skip);
}
// 이 구간이 원래 먼 이동인가 — 비행기·기차로 가는 날(또는 구간)은 수백 km가 정상이다. 마드리드 → 세비야(기차 390km)
// 같은 멀티시티 날에 결과마다 경고를 붙이고 저장마다 묻지 않게, 결과 줄과 저장 전 확인이 같은 규칙을 쓴다(2026-10-03)
function longHaulLeg(day){
  const m=document.getElementById('spotLegMode').value||dayModeOf(day);
  return m==='flight'||m==='train';
}
/**
 * 다른 장소에서 수백 km 떨어진 곳이면 담기 전에 한 번 묻는다 — 파리 일정에 여수의 '구에펠탑'이 확인 없이 담겨
 * '하루 동선 약 9264km'가 됐다(2026-10-03 P0-1). 공항·역과 비행기·기차로 가는 구간(longHaulLeg)은 원래 멀어 묻지 않고,
 * 편집에서 위치를 그대로 두면 묻지 않는다. 아니라고 하면 저장하지 않고 쓰던 칸으로 돌아간다.
 */
function farPlaceConfirmed(name, point){
  const di=parseInt(document.getElementById('spotDay').value);
  const day=trip().days[di]; if(!day) return true;
  const prev=(editing&&editing.si>=0)? trip().days[editing.di]?.spots[editing.si] : null;
  if(prev && hasLoc(prev) && +prev.lat===point.lat && +prev.lng===point.lng) return true;
  const cat=spotCatOf({cat:document.getElementById('spotCat').value||undefined, name});
  if(cat && cat.id==='transport') return true;
  if(longHaulLeg(day)) return true;
  const km=spotDistanceFromPlan(di, point);
  if(km==null || km<FAR_PLACE_KM) return true;
  return !!confirm(`'${name}' — 이 일정의 다른 장소에서 약 ${fmtKm(km)} 떨어진 곳이에요.\n찾던 곳이 맞나요? (아니면 '취소'를 누르고 다시 찾아 주세요)`);
}
/** 검색·지도에서 받은 도시 이름을 이 여행이 이미 쓰는 표기로 — '파리'와 'Paris'로 갈리지 않게(P2-25) */
function tripCityFor(city, at){ return tripCitySpelling(city, at, trip()? trip().days.flatMap(d=>d.spots||[]) : []); }
async function doSearch(opts){
  const wide=!!(opts&&opts.wide);   // '전체에서 찾기' — 기준점 없이 다시 찾는다
  const q=document.getElementById('spotSearch').value.trim(); if(!q)return;
  if(searching) return;                                  // 진행 중 재호출 차단(연타 방지)
  const res=document.getElementById('searchRes');
  searching=true;
  try{
    // 편집 중인 일자의 기존 도시를 앵커로 활용 (있으면 주변 우선) — 칸이 비면 이 여행의 가까운 날 장소
    const city=document.getElementById('spotCity').value.trim();
    const dayIdx=parseInt(document.getElementById('spotDay').value);
    const looseSpot=(!wide&&!city)? searchAnchorSpot(trip().days, isNaN(dayIdx)?0:dayIdx) : null;
    const ck=q.toLowerCase()+'|'+city.toLowerCase()+(wide?'|wide':'')+(looseSpot?`|@${looseSpot.lat},${looseSpot.lng},${looseSpot.city||''}`:'');
    const hit=_searchCache[ck];
    let list;
    if(hit && Date.now()-hit.t<SEARCH_TTL){ list=hit.list; }   // 동일 검색 단기 캐시
    else{
      res.innerHTML='<div>검색 중…</div>';
      const base=wide? null : await searchBaseFor(city, looseSpot);
      list=await routedSearch(q, base&&base.near, 5, {loose:!!(base&&base.loose), city});
      if(list.length) _searchCache[ck]={list, t:Date.now()};    // 결과만 캐시(오류는 재시도 가능하게)
    }
    if(!list.length){   // 무결과 vs 오류(인증·할당량·네트워크) 구분해 안내
      res.innerHTML=`<div>${esc(list.err? SEARCH_ERR_MSG[list.err]||SEARCH_ERR_MSG.error : '결과 없음 — 다른 키워드나 지도 클릭으로 지정해주세요')}</div>`;
      return;
    }
    res.innerHTML='';
    // 좁힌 결과인지 말한다 — 도시 칸이 결과를 거르는 줄 모르고 반경 안의 엉뚱한 곳을 담았다(P0-1)
    if(city && list.scope==='near'){
      const note=document.createElement('p'); note.className='searchScope';
      note.append(`${city} 근처 결과예요 · `);
      const all=document.createElement('button'); all.type='button'; all.className='btn sm'; all.textContent='전체에서 찾기';
      all.onclick=()=>doSearch({wide:true});
      note.appendChild(all); res.appendChild(note);
    }else if(city && list.widened){
      const note=document.createElement('p'); note.className='searchScope';
      note.textContent=`${city} 근처에는 같은 이름이 없어 전체에서 찾았어요 — 주소를 확인해 주세요`;
      res.appendChild(note);
    }
    list.forEach(it=>{
      // 결과는 눌러서 고르는 줄이다 — 이름과 주소를 나누고 꺾쇠를 붙여 그냥 글처럼 보이지 않게 한다
      const d=document.createElement('button'); d.type='button'; d.className='placeSearchResult';
      const nm=document.createElement('span'); nm.className='psrName'; nm.textContent=it.name; d.appendChild(nm);
      if(it.addr){ const ad=document.createElement('span'); ad.className='psrAddr'; ad.textContent=it.addr; d.appendChild(ad); }
      // 다른 장소에서 수백 km 떨어진 결과는 줄에서 미리 말한다 — 파리 일정에 여수의 '구에펠탑'이 담겼다(P0-1)
      const far=longHaulLeg(trip().days[isNaN(dayIdx)?0:dayIdx]||{})? null : spotDistanceFromPlan(isNaN(dayIdx)?0:dayIdx, it);
      if(far!=null && far>=FAR_PLACE_KM){ const fr=document.createElement('span'); fr.className='psrFar'; fr.textContent=`이 일정의 다른 장소에서 약 ${fmtKm(far)} 떨어진 곳이에요`; d.appendChild(fr); }
      const select=()=>{
        document.getElementById('spotLat').value=it.lat; document.getElementById('spotLng').value=it.lng;
        document.getElementById('spotPlaceId').value=it.placeId||'';   // 구글 결과면 호텔 identity용 placeId 보존
        document.getElementById('spotKakaoId').value=it.kakaoId||'';   // 카카오 결과면 그 장소로 바로 길찾기
        fillNameValue(it.name, true);   // 검색 결과 선택은 명시적 → 기존 이름도 그 장소 이름으로 갱신
        setCoordHint(it.lat,it.lng,it.hours?' · 영업시간 반영됨':'',it.addr);
        if(it.city) fillCityValue(tripCityFor(it.city, it));   // 결과가 아는 도시로 즉시 채움 — 이 여행의 표기로
        else fillCityFromCoords(it.lat, it.lng, false);  // 없으면 역지오코딩 폴백
        _pickedHours = it.hours||null;   // 저장 시 spot.hours로 반영
        if(it.cat) setSpotCat(it.cat);   // 검색 결과가 아는 분류를 그대로 채움 — 숙소면 '오늘 밤 묵어요'도 함께(P1-14)

        res.innerHTML='';
      };
      // 새 장소면 장소 정보에서 바로 담는다 — 검색 → 결과 → 정보 → '선택' → 폼 → '저장'의 두 번 확인을 한 번으로(2026-10-02 UX 검토).
      // 시간·메모를 먼저 정하고 싶으면 예전처럼 폼으로 돌아간다. 도시를 모르면 담기 전에 좌표로 한 번 묻는다.
      const add=(editing&&editing.si<0)? async()=>{
        select();
        if(!it.city){ const c=await reverseCity(it.lat,it.lng).catch(()=>null); if(c) fillCityValue(tripCityFor(c, it)); }
        document.getElementById('spotSave').onclick();
      } : null;
      d.onclick=()=>openPlaceDetails(it,{select, add, addLabel:`Day ${(parseInt(document.getElementById('spotDay').value)||0)+1}에 담기`, visitDay:isNaN(dayIdx)?0:dayIdx});
      res.appendChild(d);
    });
  }catch(e){   // 예상 못한 예외도 원인 분류해 안내(상세는 콘솔에만)
    const code=classifySearchErr(e); console.warn('검색 실패['+code+']:', (e&&e.message)||e);
    res.innerHTML=`<div>${esc(SEARCH_ERR_MSG[code]||SEARCH_ERR_MSG.error)}</div>`;
  }
  finally{ searching=false; }
}
document.getElementById('spotSearchBtn').onclick=doSearch;
document.getElementById('spotSearch').addEventListener('keydown',e=>{if(e.key==='Enter')doSearch();});
// 지도 클릭 지정
document.getElementById('pickOnMap').onclick=()=>{
  pickMode=true; updateMapEmpty();
  document.getElementById('spotModalBg').classList.remove('show');
  document.getElementById('pickBanner').style.display='flex';
};
// 위치 고르기 그만두기 — 모달(쓰던 초안 그대로)로 돌아간다. 모바일에는 Esc가 없어 배너에 '취소' 버튼을 둔다(2026-09-27 UX 검토).
function cancelPick(){ pickMode=false; updateMapEmpty(); document.getElementById('pickBanner').style.display='none'; document.getElementById('spotModalBg').classList.add('show'); }
document.getElementById('pickCancel').onclick=cancelPick;
document.addEventListener('keydown',e=>{ if(e.key==='Escape'&&pickMode) cancelPick(); });

// ───────────────── 일자 모달 ─────────────────
let editingDay=null;
window.openDayModal=(di)=>{
  if(!guardEdit()) return;
  editingDay=di;
  const d=trip().days[di];
  document.getElementById('dayModalTitle').textContent=`Day ${di+1} 편집 · ${dateOf(di)}`;
  document.getElementById('dayDate').value=isoDateOf(di);
  document.getElementById('dayStart').value=d.startAt||'09:00';
  document.getElementById('dayTimeZone').value=d.timeZone||'';
  // 비워 두면 무엇으로 계산하는지 칸이 말한다 — 일정에서 읽은 시간대(추정)
  const tzGuess=!d.timeZone&&!trip().timeZone? dayTimeZoneInfo(d) : null;
  document.getElementById('dayTimeZone').placeholder=tzGuess&&tzGuess.timeZone? `비우면 ${tzGuess.timeZone} (일정에서 추정)` : '예: 서울, 파리, Europe/Madrid';
  // 여행 전체가 한 시간대면 '모든 날에 적용'이 기본이다 — 그날만 바뀌어 다음 날이 다시 '미설정'이었다(2026-10-03 UX 검토).
  // 날마다 다른 시간대를 둔 여행(도시를 건너는 여행)은 그날만 고친다.
  document.getElementById('dayTzAll').checked=new Set(trip().days.map(x=>dayTimeZone(x))).size<=1;
  document.getElementById('dayCarry').checked = (d.startPolicy!=='none');   // 전날 위치 이월 on/off
  document.getElementById('dayMode').value=dayModeOf(d);
  const f=d.flight||{};
  document.getElementById('flightCode').value=f.code||'';
  document.getElementById('flightDep').value=f.dep||'';
  document.getElementById('flightArr').value=f.arr||'';
  document.getElementById('flightDepAt').value=f.depAt||'';
  document.getElementById('flightArrAt').value=f.arrAt||'';
  toggleFlightFields();
  document.getElementById('dayTitle').value=d.title||'';
  document.getElementById('dayDrive').value=d.drive||'';
  document.getElementById('dayDriveWrap').hidden=!String(d.drive||'').trim();
  document.getElementById('dayNote').value=d.note||'';
  document.getElementById('dayModalBg').classList.add('show');
};
// 연박 수 입력은 '숙소'일 때만 노출
function toggleNights(){
  const on=document.getElementById('spotStay').checked;
  // 숙박 예약과 연결된 숙소는 박 수도 예약 기간이다(lodgingNights) — 칸을 숨기고 그 기간을 말한다(2026-10-04)
  const b=editingSpotBooking(), bn=b? lodgingNightsText(b) : '';
  document.getElementById('nightsWrap').style.display = on&&!bn?'flex':'none';
  // 끈 채로 보일 때(종류는 숙소인데 묵지 않음) 무엇이 달라지는지 말한다
  document.getElementById('nightsHint').textContent = !on? '들르기만 하는 곳으로 계산해요 — 다음 날 출발점이 되지 않아요.'
    : bn? `${bn} — 연결된 숙박 예약의 기간이에요. 박 수는 예약에서 고쳐요`
    : '숙박 일수 동안 다음 날 출발 기준점으로 사용해요.';
}
// '🏠 오늘 밤 여기서 묵어요'는 종류가 숙소일 때(또는 이미 숙소로 계산될 때) 종류 바로 아래 기본 칸에 보인다.
// 예전에는 종류가 '🏠 숙소'인 호텔이 숙소로 계산되지 않았다 — 진짜 숙소 체크가 상세 설정 맨 아래에 따로 있었다(2026-10-03 P1-14).
function syncStayRow(){
  const on=document.getElementById('spotCat').value==='stay'||document.getElementById('spotStay').checked;
  document.getElementById('spotStayRow').style.display = on?'':'none';
  toggleNights();
}
/** 종류를 정한다 — 사람이 고르든 검색 결과가 채우든 같은 규칙: 숙소면 묵는 것으로 켜고, 숙소가 아니면 끈다 */
function setSpotCat(cat){
  document.getElementById('spotCat').value=cat||'';
  document.getElementById('spotStay').checked = (cat==='stay');
  syncStayRow();
  syncAdmissionBox();
  if(document.getElementById('spotModalBg').classList.contains('show')) renderSpotCostSummary();
}
document.getElementById('spotStay').onchange=syncStayRow;
document.getElementById('spotCat').addEventListener('change',e=>setSpotCat(e.target.value));
// 명소 예약·입장 준비는 명소처럼 보이는 곳에서만 펼친다 — 식당·호텔 편집에도 늘 펼쳐져 있었다(P2-27).
// 접기만 한다: 이미 적어 둔 것이 있으면 펼친 채로 두고, 접혀 있어도 눌러 열 수 있다.
const ADMISSION_CATS=['sight','activity','nature'];
function syncAdmissionBox(){
  const box=document.getElementById('spotAdmBox'); if(!box) return;
  const cat=spotCatOf({cat:document.getElementById('spotCat').value||undefined, name:document.getElementById('spotName').value});
  // 예약·입장 묶음에 무엇이든 적혀 있으면 연다 — 시각·내 예약 링크도 이 묶음이다(2026-10-04)
  const said=document.getElementById('spotAdmReq').value!=='UNKNOWN'||document.getElementById('spotAdmBooked').checked
    ||document.getElementById('spotAdmUrl').value.trim()||document.getElementById('spotAdmNote').value.trim()||!!_pickedCheckedAt
    ||document.getElementById('spotBookAt').value.trim()||document.getElementById('spotBookUrl').value.trim();
  // 이 묶음은 이제 상세 설정 밖에 있다 — 종류를 모르는 새 장소까지 열면 칸이 많아 보인다. 명소·체험이거나 적힌 게 있을 때만 연다
  box.open = !!said || !!(cat && ADMISSION_CATS.includes(cat.id));
}
// 항공 정보 입력은 이동수단이 비행기일 때만 노출
// 항공편은 항공 예약의 구간이다(2026-10-04). 일자 편집의 칸은 **옛 항공편(day.flight)이 남아 있을 때만** 보이고,
// 비행기 날이면 예약에 넣는 길을 준다 — 같은 비행기를 일자와 예약에 두 번 적던 것을 없앤다.
function dayHasLegacyFlight(){ return ['flightCode','flightDep','flightArr','flightDepAt','flightArrAt'].some(id=>document.getElementById(id).value.trim()); }
function toggleFlightFields(){
  const legacy=dayHasLegacyFlight(), flightDay=document.getElementById('dayMode').value==='flight';
  document.getElementById('flightFields').style.display = legacy?'block':'none';
  document.getElementById('flightToBooking').style.display = (legacy||flightDay)?'block':'none';
  document.getElementById('flightToBookingText').textContent = legacy? '이 항공편을 항공 예약으로 옮기면 금액·결제와 함께 한곳에서 고쳐요.' : '항공편(편명·공항·시각)은 항공 예약에 넣어요 — 그날 일정에 ✈️ 줄로 보여요.';
  document.getElementById('flightToBookingBtn').textContent = legacy? '항공 예약으로 옮기기' : '＋ 항공 예약 추가';
}
document.getElementById('flightToBookingBtn').onclick=()=>{
  const di=editingDay, legacy=dayHasLegacyFlight(), v=(id)=>document.getElementById(id).value.trim();
  const seg={date:isoDateOf(di)||'', code:v('flightCode'), dep:v('flightDep'), arr:v('flightArr'), depAt:normHM(v('flightDepAt'))||'', arrAt:normHM(v('flightArrAt'))||''};
  openBookingModal(null);
  document.getElementById('bkType').value='FLIGHT'; toggleBkFields();
  drawSegments([legacy? seg : {date:seg.date}]);
  if(legacy&&seg.code) document.getElementById('bkTitle').value=seg.code;
  _flightMoveDay=legacy? di : null;   // 예약을 저장하면 그 날의 옛 항공편을 지운다(bkSave)
  if(!seg.date) toast('여행 시작일을 정하면 항공편이 그날 일정에 보여요');
};
/** 예약을 저장한 뒤 일자 편집이 열려 있으면 그 날의 항공편 칸을 문서에 맞춘다 — 옮긴 항공편이 일자 저장으로 되살아나지 않게 */
function syncDayFlightFields(){
  const d=trip().days[editingDay]; if(!d) return;
  const f=d.flight||{};
  document.getElementById('flightCode').value=f.code||''; document.getElementById('flightDep').value=f.dep||'';
  document.getElementById('flightArr').value=f.arr||''; document.getElementById('flightDepAt').value=f.depAt||''; document.getElementById('flightArrAt').value=f.arrAt||'';
  toggleFlightFields();
}
document.getElementById('dayMode').onchange=toggleFlightFields;
// 공항 코드(IATA 등)만 짧게 입력하면 구글 Places로 공항명 조회해 자동 채움. 긴 이름은 그대로.
async function lookupAirport(el){
  const v=el.value.trim();
  if(!/^[A-Za-z가-힣]{2,4}$/.test(v)) return;                 // 코드처럼 짧을 때만 (이미 이름이면 건드리지 않음)
  el.disabled=true;
  try{
    const r=(await googlePlaces(v+' airport', null, 1)).list[0];
    if(r && r.name && el.value.trim()===v) el.value=`${r.name} (${v.toUpperCase()})`;
  }catch(e){} finally{ el.disabled=false; }
}
['flightDep','flightArr'].forEach(id=>document.getElementById(id).addEventListener('blur',e=>lookupAirport(e.target)));
document.getElementById('dayCancel').onclick=()=>document.getElementById('dayModalBg').classList.remove('show');
document.getElementById('daySave').onclick=()=>{
  const d=trip().days[editingDay];
  // 시간대는 '서울'·'파리' 같은 도시 이름도 받는다(resolveTimeZone) — 'IANA 형식'은 사람에게 묻지 않는다
  const tzText=document.getElementById('dayTimeZone').value.trim();
  const dayTz=tzText? resolveTimeZone(tzText) : '';
  if(tzText&&!dayTz) return fieldError('dayTimeZone',"시간대를 찾지 못했어요 — '서울'·'파리' 같은 도시 이름이나 Europe/Madrid처럼 적어 주세요");
  { const bad=badTimeField(document.getElementById('dayModalBg')); if(bad) return fieldError(bad,'시각을 확인해 주세요 — 00:00부터 23:59까지 (예: 09:00)'); }
  d.title=document.getElementById('dayTitle').value.trim();
  d.startAt=normHM(document.getElementById('dayStart').value)||'09:00';
  if(document.getElementById('dayTzAll').checked && (dayTz||'')!==(d.timeZone||'')){
    // 모든 날에 — 여행 기본 시간대로 두고 날마다 정한 값은 비운다(다른 날이 '여행 기본값'을 따라간다)
    if(dayTz) trip().timeZone=dayTz; else delete trip().timeZone;
    trip().days.forEach(x=>{ delete x.timeZone; });
  }else if(dayTz) d.timeZone=dayTz; else delete d.timeZone;
  if(document.getElementById('dayCarry').checked) delete d.startPolicy; else d.startPolicy='none';   // 이월 정책
  d.mode=document.getElementById('dayMode').value;
  const fc=document.getElementById('flightCode').value.trim(), fdp=document.getElementById('flightDep').value.trim(),
    far=document.getElementById('flightArr').value.trim(), fda=normHM(document.getElementById('flightDepAt').value), faa=normHM(document.getElementById('flightArrAt').value);
  if(fc||fdp||far||fda||faa) d.flight={code:fc,dep:fdp,arr:far,depAt:fda,arrAt:faa};
  else delete d.flight;
  d.drive=document.getElementById('dayDrive').value.trim();
  d.note=document.getElementById('dayNote').value.trim();
  // 이 날짜에 맞춰 여행 시작일 역산 (Day들은 시작일 기준 연속) — 빈 값이면 시작일 해제
  const dv=document.getElementById('dayDate').value;
  if(dv){ const nd=new Date(dv+'T00:00:00'); nd.setDate(nd.getDate()-editingDay); trip().start=toISO(nd); }
  else { trip().start=''; }
  document.getElementById('dayModalBg').classList.remove('show'); commit(); toast('저장했어요');
};
document.getElementById('dayDelBtn').onclick=()=>{
  removeDay(editingDay, ()=>document.getElementById('dayModalBg').classList.remove('show'));
};

// ───────────────── 여행 관리 ─────────────────
document.getElementById('tripSel').onchange=e=>{ commit(()=>{ store.activeId=e.target.value; activeDay=0; }, {fit:fitEntry}); };
// ── 새 여행 — 두 가지만 묻는다: 어디로, 언제 ──
// 그 이상(장소·숙소·예산)은 만든 뒤에 채우면 되는 것들이다. 예전에는 이름 하나만 prompt로 묻고
// **여행 설정 모달**(버전 기록·삭제 버튼이 있는 화면)을 띄웠다 — 처음 온 사람을 맞이하는 화면이 아니었다.
// ⚠️ 도시는 **이름의 기본값**으로만 쓴다. 여행 문서에 우리만 아는 필드를 새로 만들지 않는다(iOS와 같은 규칙).
const NT_FALLBACK_NAME='새 여행';
let ntNameEdited=false;

function openNewTrip(){
  const today=todayISO();
  document.getElementById('ntCity').value='';
  document.getElementById('ntName').value='';
  document.getElementById('ntStart').value=today;
  document.getElementById('ntDays').value='3';
  document.getElementById('ntMode').value='transit';
  ntNameEdited=false;
  syncNewTripRange();
  document.getElementById('newTripBg').classList.add('show');
  requestAnimationFrame(()=>{ const bg=document.getElementById('newTripBg'); if(bg.classList.contains('show') && !bg.contains(document.activeElement)) document.getElementById('ntCity').focus(); });
}
/** 며칠인지 숫자로만 말하지 않는다 — 끝나는 날이 보여야 정할 수 있다 */
function syncNewTripRange(){
  const start=document.getElementById('ntStart').value;
  const n=newTripDayCount();
  const label=document.getElementById('ntRange');
  if(!start){ label.textContent=''; return; }
  const base=new Date(start+'T00:00:00');
  const end=new Date(base.getTime()+(n-1)*86400000);
  const fmt=d=>`${d.getMonth()+1}/${d.getDate()}`;
  label.textContent=n<=1? `${fmt(base)} 하루` : `${fmt(base)} → ${fmt(end)} · ${n}일`;
}
function newTripDayCount(){
  const n=parseInt(document.getElementById('ntDays').value,10);
  // 새 여행도 여행 설정과 같은 저장 한도(`TC_LIMITS.days`)다 — 예전에는 30일에서 말없이 잘렸다
  return Math.min(TC_LIMITS.days,Math.max(1,isNaN(n)?1:n));
}
/** 빈 일자 N개짜리 여행. 나머지는 normalizeTrip이 채운다 — 웹·앱이 같은 모양을 만든다 */
function createNewTrip(draft){
  const n=Math.min(TC_LIMITS.days,Math.max(1,Number(draft&&draft.dayCount)||1));
  // 수단을 고르지 않으면 예전처럼 그날 기본(자차)이다. 새 여행 화면은 고르게 한다 — 도쿄 시내 일정이 자차로 계산돼
  // 모든 시각이 비현실적이었다(2026-10-03 UX 검토).
  const mode=(draft&&MODE_ICON[draft.mode])? draft.mode : null;
  const days=[]; for(let i=0;i<n;i++) days.push(mode? {title:'',drive:'',note:'',mode,spots:[]} : {title:'',drive:'',note:'',spots:[]});
  const t={id:uid(),name:(draft&&draft.name)||NT_FALLBACK_NAME,
           start:(draft&&draft.start)||todayISO(),days};
  leaveViewMode();   // 받은 사본을 보던 중이면 보기를 끝낸다 — 안 그러면 저장되지 않는다(leaveViewMode 주석)
  commit(()=>{ store.trips.push(t); store.activeId=t.id; activeDay=0; }, {fit:fitEntry});
  return t;
}
document.getElementById('ntCity').oninput=()=>{
  if(ntNameEdited) return;
  const city=document.getElementById('ntCity').value.trim();
  document.getElementById('ntName').value=city? `${city} 여행`:'';
};
document.getElementById('ntName').oninput=()=>{ ntNameEdited=true; };
document.getElementById('ntStart').oninput=syncNewTripRange;
document.getElementById('ntDays').oninput=syncNewTripRange;
document.getElementById('ntCancel').onclick=()=>document.getElementById('newTripBg').classList.remove('show');
document.getElementById('ntRun').onclick=()=>{
  // 이름을 안 적었다고 막지 않는다 — 눌리지 않는 버튼은 이유를 말해 주지 못한다
  const name=document.getElementById('ntName').value.trim()||NT_FALLBACK_NAME;
  const start=document.getElementById('ntStart').value;
  if(!/^\d{4}-\d{2}-\d{2}$/.test(start))return fieldError('ntStart','시작일을 정해 주세요');
  document.getElementById('newTripBg').classList.remove('show');
  createNewTrip({name,start,dayCount:newTripDayCount(),mode:document.getElementById('ntMode').value});
  toast(`${name} · ${newTripDayCount()}일 — 이제 장소를 담아 보세요`,'#3e7a4c');
};
document.getElementById('newTripBtn').onclick=openNewTrip;
document.getElementById('sampleNew').onclick=openNewTrip;
document.getElementById('tripEditBtn').onclick=()=>{
  document.getElementById('tripName').value=trip().name;
  document.getElementById('tripStart').value=trip().start||'';
  document.getElementById('tripDays').value=String(trip().days.length);
  syncTripEndFromDays();
  syncTripRangeLabel();
  document.getElementById('tripTimeZone').value=trip().timeZone||'';
  document.getElementById('tripPeople').value=tripPeopleOf(trip())!=null? String(tripPeopleOf(trip())) : '';
  const tb=tripBudgetOf(trip());
  document.getElementById('tripBudget').value=tb? String(tb.amount) : '';
  document.getElementById('tripBudgetCur').value=tb? tb.cur : tripDefaultCurrency(trip());
  document.getElementById('tripModalBg').classList.add('show');
  loadSnapList();
  applyTripModalRole();
};
document.getElementById('tripCancel').onclick=()=>document.getElementById('tripModalBg').classList.remove('show');
document.getElementById('tripSave').onclick=()=>{
  if(!guardEdit()) return;
  const tzText=document.getElementById('tripTimeZone').value.trim();
  const timeZone=tzText? resolveTimeZone(tzText) : '';
  if(tzText&&!timeZone) return fieldError('tripTimeZone',"시간대를 찾지 못했어요 — '도쿄'·'파리' 같은 도시 이름이나 Asia/Tokyo처럼 적어 주세요");
  // 여행 인원 — 기본값으로만 쓴다(tripPeopleOf · lib). 비우면 정하지 않은 것이다
  const peopleText=document.getElementById('tripPeople').value.trim(), people=peopleText? Number(peopleText) : null;
  if(people!=null && tripPeopleOf({people})==null) return fieldError('tripPeople','인원은 1~100명으로 적어 주세요');
  // 여행 총예산 — 비우면 정하지 않은 것. 원화면 통화를 적지 않는다(비용 저장 규칙과 같다)
  const budgetCur=document.getElementById('tripBudgetCur').value, budgetText=document.getElementById('tripBudget').value.trim();
  const budgetAmount=budgetText? parseCostAmount(budgetText,budgetCur) : null;
  if(budgetText && budgetAmount===null) return fieldError('tripBudget','예산을 금액으로 적어 주세요 — 원·엔은 정수, 달러·유로·위안은 소수 둘째 자리까지');
  const want=tripDaysInput();
  // 일정이 든 날을 말없이 지우지 않는다 — 되돌리기가 있어도 사라진 것을 먼저 알려 준다
  const losing=trip().days.slice(want).filter(d=>(d.spots||[]).length).length;
  if(losing && !confirm(`마지막 ${trip().days.length-want}일을 지워요. 그중 ${losing}일에는 담아 둔 장소가 있어요. 계속할까요?`)) return;
  // 시작일을 바꾸는 것은 '기간 변경'이 아니라 **일정 전체의 날짜 이동**이다 — 저장 전에 무엇이 옮겨지고
  // 무엇이 남는지 보여 준다. 예약은 제 날짜를 지키므로(자동으로 옮기지 않는다) 어긋나는 수를 함께 말한다.
  const nextStart=document.getElementById('tripStart').value;
  const shift=startShiftPreview(trip(), nextStart, want);
  if(shift && !confirm(startShiftText(shift))) return;
  const snap=snapshot();
  const changed=resizeTripDays(want);
  trip().name=document.getElementById('tripName').value.trim()||'이름 없는 여행';
  trip().start=nextStart;
  if(timeZone) trip().timeZone=timeZone; else delete trip().timeZone;
  if(people!=null) trip().people=people; else delete trip().people;
  if(budgetAmount!==null) trip().budget=budgetCur==='KRW'? {amount:budgetAmount} : {amount:budgetAmount,cur:budgetCur}; else delete trip().budget;
  document.getElementById('tripModalBg').classList.remove('show');
  commit(null, changed<0?{fit:fitEntry}:undefined);   // 줄였으면 남은 일정에 지도를 다시 맞춘다
  if(shift) toast(`일정을 ${mdLabel(shift.to)}부터로 옮겼어요`,'#3e7a4c',{fn:()=>undoWith(snap)});
  else if(changed>0) toast(`${changed}일 늘렸어요`,'#3e7a4c');
  else if(changed<0) toast(`${-changed}일 줄였어요`,'#4f4740',{fn:()=>undoWith(snap)});
  else toast('저장했어요');
};
/**
 * 시작일 이동 확인 문장 — 일정은 따라 옮겨지고 예약은 그대로라는 것을 **저장 전에** 말한다.
 * @param {{from:string,to:string,days:number,bookings:number,misaligned:number}} p startShiftPreview의 결과
 * @returns {string}
 */
function startShiftText(p){
  const lines=[`일정 ${p.days}일이 ${mdLabel(p.from)} → ${mdLabel(p.to)}로 옮겨져요.`];
  if(p.bookings){
    lines.push(`예약 ${p.bookings}건은 날짜가 그대로예요 — 자동으로 옮기지 않아요.`);
    if(p.misaligned) lines.push(`그중 ${p.misaligned}건은 일정 날짜와 어긋나게 돼요. 옮긴 뒤 예약 결제 금액에서 확인해 주세요.`);
  }
  lines.push('일정 전체의 날짜를 옮길까요?');
  return lines.join('\n');
}
/** 여행 설정의 일수 입력 — 1~`TC_LIMITS.days`(저장 한도)로 가둔다. @returns {number} */
function tripDaysInput(){
  const n=parseInt(document.getElementById('tripDays').value,10);
  return Math.min(TC_LIMITS.days,Math.max(1,isNaN(n)?trip().days.length:n));
}
/**
 * 여행 기간을 n일로 맞춘다. 늘리면 빈 일자를 뒤에 붙이고, 줄이면 뒤에서부터 덜어낸다.
 * 앞날을 건드리지 않으므로 이미 짜 둔 일정의 날짜가 밀리지 않는다(시작일은 그대로).
 * @param {number} n @returns {number} 늘어난(+)·줄어든(-) 일수
 */
function resizeTripDays(n){
  const days=trip().days, diff=n-days.length;
  if(diff>0){ for(let i=0;i<diff;i++) days.push({title:'',drive:'',note:'',spots:[]}); }
  else if(diff<0){ days.splice(n); activeDay=Math.min(activeDay,days.length); }   // activeDay는 1부터 센다(0=전체) — 남은 날이면 그대로
  return diff;
}
/** 며칠인지 숫자로만 말하지 않는다 — 끝나는 날이 보여야 정할 수 있다(새 여행 모달과 같은 규칙) */
function syncTripRangeLabel(){
  const label=document.getElementById('tripRange');
  const start=document.getElementById('tripStart').value, n=tripDaysInput();
  if(!/^\d{4}-\d{2}-\d{2}$/.test(start)){ label.textContent=`${n}일`; return; }
  const base=new Date(start+'T00:00:00'), end=new Date(base.getTime()+(n-1)*86400000);
  const fmt=(/**@type{Date}*/d)=>`${d.getMonth()+1}/${d.getDate()}`;
  label.textContent = n<=1? `${fmt(base)} 하루` : `${fmt(base)} → ${fmt(end)} · ${n}일`;
}
/** 시작일 + 일수 → 종료일. 시작일이 없으면 종료일 칸을 비운다(날짜 없는 여행은 일수로만 정한다) */
function syncTripEndFromDays(){
  const start=document.getElementById('tripStart').value, n=tripDaysInput();
  const end=document.getElementById('tripEnd');
  if(!/^\d{4}-\d{2}-\d{2}$/.test(start)){ end.value=''; return; }
  const base=new Date(start+'T00:00:00'); base.setDate(base.getDate()+n-1);
  end.value=toISO(base);
}
/** 종료일 → 일수. 시작일보다 앞이면 시작일 하루로 잡고, 저장 한도(`TC_LIMITS.days`)를 넘으면 그만큼만 */
function syncTripDaysFromEnd(){
  const start=document.getElementById('tripStart').value, end=document.getElementById('tripEnd').value;
  if(!/^\d{4}-\d{2}-\d{2}$/.test(start)||!/^\d{4}-\d{2}-\d{2}$/.test(end)) return;
  const n=Math.round((new Date(end+'T00:00:00')-new Date(start+'T00:00:00'))/86400000)+1;
  document.getElementById('tripDays').value=String(Math.min(TC_LIMITS.days,Math.max(1,n)));
  syncTripEndFromDays();   // 가둔 값을 종료일에도 되돌려 준다
}
document.getElementById('tripDays').oninput=()=>{ syncTripEndFromDays(); syncTripRangeLabel(); };
document.getElementById('tripStart').oninput=()=>{ syncTripEndFromDays(); syncTripRangeLabel(); };
document.getElementById('tripEnd').onchange=()=>{ syncTripDaysFromEnd(); syncTripRangeLabel(); };

// ───────────────── 여행 준비 메모 ─────────────────
// 날짜에 붙지 않는 준비 내용(비자·입국 준비·교통 이용법·특산품…). **여행 문서에 산다** —
// 일행이 같이 보고 같이 고쳐야 하므로 기기 로컬도, 개인 소유인 여행 기록도 아니다.
// 일정이 아니므로 일자 카드에 끼우지 않는다: 시간을 차지하지 않는 것을 타임라인에 넣으면 동선이 거짓말을 한다.
const NOTE_CAT_LABELS={VISA:'🛂 비자',ENTRY:'🛬 입국 준비',TRANSPORT:'🚇 교통',MONEY:'💱 환전·결제',
  COMM:'📶 통신·유심',SHOPPING:'🎁 특산품·쇼핑',PACKING:'🎒 짐 챙기기',HEALTH:'🏥 건강·보험',ETC:'🗒 기타'};
/** @param {string} c @returns {string} */
function noteCatLabel(c){ return NOTE_CAT_LABELS[c]||NOTE_CAT_LABELS.ETC; }
let noteFilterCat='', editingNoteId=null;
/** @returns {any[]} */
function tripNotes(){ return Array.isArray(trip().notes)? trip().notes : []; }

function openNotes(){
  const cat=document.getElementById('noteCatInput'), filter=document.getElementById('noteFilter');
  if(!cat.options.length){
    for(const id of TRIP_NOTE_CATEGORIES){
      cat.appendChild(new Option(noteCatLabel(id),id));
      filter.appendChild(new Option(noteCatLabel(id),id));
    }
  }
  cancelNoteEdit();
  filter.value=noteFilterCat;
  document.getElementById('noteAddSection').style.display=readOnly()?'none':'';
  renderNotes();
  document.getElementById('noteModalBg').classList.add('show');
}
/** 편집을 접고 입력칸을 비운다 — '추가'와 '수정'이 같은 폼을 쓴다(입력 자리를 두 곳에 두지 않는다) */
function cancelNoteEdit(){
  editingNoteId=null;
  document.getElementById('noteTitleInput').value='';
  document.getElementById('noteBodyInput').value='';
  document.getElementById('noteAdd').textContent='＋ 메모 추가';
  document.getElementById('noteEditing').hidden=true;
}
document.getElementById('noteEditStop').onclick=()=>{ cancelNoteEdit(); renderNotes(); };
function renderNotes(){
  const box=document.getElementById('noteList'); box.textContent='';
  const all=tripNotes();
  const rows=noteFilterCat? all.filter(n=>n.cat===noteFilterCat) : all;
  if(!rows.length){
    const empty=document.createElement('p'); empty.className='hint';
    empty.textContent=all.length? '이 분류에는 아직 메모가 없어요.' : '아직 메모가 없어요. 비자·입국 준비처럼 날짜에 붙지 않는 것부터 적어 두면 좋아요.';
    box.appendChild(empty); return;
  }
  // 분류 순서는 목록 순서를 따른다 — 같은 분류끼리 모여야 준비물을 훑어볼 수 있다
  const order=TRIP_NOTE_CATEGORIES.filter(c=>rows.some(n=>n.cat===c));
  for(const cat of order){
    const head=document.createElement('div'); head.className='memberSectionHead';
    const label=document.createElement('b'); label.textContent=noteCatLabel(cat);
    const count=document.createElement('span'); count.className='hint'; count.style.margin='0';
    const done=rows.filter(n=>n.cat===cat&&n.done).length, total=rows.filter(n=>n.cat===cat).length;
    count.textContent=done? `${done}/${total} 확인` : `${total}개`;
    head.append(label,count); box.appendChild(head);
    for(const note of rows.filter(n=>n.cat===cat)) box.appendChild(noteCard(note));
  }
}
/** 카드는 createElement로 짓는다 — 메모 본문에 무엇이 들어와도 마크업이 되지 않게(inline onclick 금지) */
function noteCard(note){
  const card=document.createElement('div'); card.className='candCard'+(note.done?' noteDone':'');
  const head=document.createElement('div'); head.className='candHead';
  const check=document.createElement('input'); check.type='checkbox'; check.checked=!!note.done;
  check.title='확인했으면 체크해 둬요'; check.setAttribute('aria-label',`${note.title||'메모'} 확인`);
  check.disabled=readOnly();
  check.onchange=()=>toggleNoteDone(note.id,check.checked);
  const title=document.createElement('b'); title.textContent=note.title||'(제목 없음)';
  head.append(check,title); card.appendChild(head);
  if(note.body){ const body=document.createElement('p'); body.className='candNote'; body.style.whiteSpace='pre-wrap';
    body.textContent=note.body; card.appendChild(body); }
  if(!readOnly()){
    const row=document.createElement('div'); row.className='row'; row.style.gap='6px';
    const edit=document.createElement('button'); edit.className='btn'; edit.innerHTML=ic('pencil')+' 수정';
    edit.onclick=()=>startNoteEdit(note.id);
    const del=document.createElement('button'); del.className='btn'; del.style.color='var(--meta-danger)'; del.innerHTML=ic('trash')+' 삭제';
    del.onclick=()=>removeNote(note.id);
    row.append(edit,del); card.appendChild(row);
  }
  return card;
}
function startNoteEdit(id){
  const note=tripNotes().find(n=>n.id===id); if(!note) return;
  editingNoteId=id;
  document.getElementById('noteCatInput').value=note.cat;
  document.getElementById('noteTitleInput').value=note.title||'';
  document.getElementById('noteBodyInput').value=note.body||'';
  document.getElementById('noteAdd').textContent='수정 저장';
  // 무엇을 고치는 중인지 보이게 — 안 보이면 새 메모를 쓴다고 믿고 기존 메모를 덮어쓴다(2026-09-27 UX 검토)
  document.getElementById('noteEditingText').textContent=`「${note.title||'제목 없는 메모'}」 수정 중`;
  document.getElementById('noteEditing').hidden=false;
  document.getElementById('noteTitleInput').focus();
}
function saveNote(){
  if(!guardEdit()) return;
  const title=document.getElementById('noteTitleInput').value.trim();
  const body=document.getElementById('noteBodyInput').value.trim();
  if(!title && !body) return fieldError('noteTitleInput','메모 제목이나 내용을 적어 주세요');
  const cat=document.getElementById('noteCatInput').value;
  const draft=normalizeTripNote({id:editingNoteId||uid(),cat,title,body,updatedAt:new Date().toISOString(),
    done:editingNoteId? !!(tripNotes().find(n=>n.id===editingNoteId)||{}).done : undefined});
  if(!draft){ toast('메모를 저장하지 못했어요','#b4342a'); return; }
  commit(()=>{
    const notes=tripNotes().slice();
    const at=notes.findIndex(n=>n.id===draft.id);
    if(at>=0) notes[at]=draft; else notes.push(draft);
    trip().notes=notes;
  });
  const edited=!!editingNoteId;
  cancelNoteEdit(); renderNotes();
  toast(edited?'메모를 고쳤어요':'메모를 더했어요','#3e7a4c');
}
function toggleNoteDone(id,done){
  if(!guardEdit()){ renderNotes(); return; }
  commit(()=>{
    trip().notes=tripNotes().map(n=>{
      if(n.id!==id) return n;
      const next=Object.assign({},n,{updatedAt:new Date().toISOString()});
      if(done) next.done=true; else delete next.done;
      return next;
    });
  });
  renderNotes();
}
function removeNote(id){
  if(!guardEdit()) return;
  const note=tripNotes().find(n=>n.id===id); if(!note) return;
  const snap=snapshot();
  commit(()=>{ trip().notes=tripNotes().filter(n=>n.id!==id); if(!trip().notes.length) delete trip().notes; });
  if(editingNoteId===id) cancelNoteEdit();
  renderNotes();
  toast('메모를 지웠어요','#4f4740',{fn:()=>{ undoWith(snap); renderNotes(); }});
}
document.getElementById('noteMenuBtn').onclick=openNotes;
document.getElementById('noteAdd').onclick=saveNote;
document.getElementById('noteClose').onclick=()=>document.getElementById('noteModalBg').classList.remove('show');
document.getElementById('noteFilter').onchange=e=>{ noteFilterCat=e.target.value; renderNotes(); };
document.getElementById('noteTitleInput').onkeydown=e=>{ if(e.key==='Enter'){ e.preventDefault(); saveNote(); } };
// 여행 삭제 (활성/비활성 공통) — 설정 모달·여행 목록 양쪽에서 사용
function deleteTrip(id){
  const t=store.trips.find(x=>x.id===id); if(!t) return false;
  if(user && !TC_COLLAB.canDelete(myRole(id))) return leaveTripUI(id,t);   // 공유받은 여행은 지우는 게 아니라 나간다
  if(!confirm(`"${t.name}" 여행을 삭제할까요?`)) return false;
  const snap=snapshot();
  cloudDelete(id,t);   // 로그인 상태면 tombstone 기록, 오프라인이면 재시도 큐에 보존
  store.trips=store.trips.filter(x=>x.id!==id);
  // 마지막 여행을 지우면 **처음 화면**으로 간다 — 전에는 자차 기본의 빈 '새 여행'을 말없이 만들었다(2026-10-03 UX 검토).
  // 저장소는 비울 수 없어 첫 방문과 같은 샘플을 둔다(샘플은 어느 계정에도 올라가지 않는다 — isSampleTrip)
  const emptied=!store.trips.length;
  if(emptied) store.trips=[sampleTrip()];
  if(id===store.activeId){ store.activeId=store.trips[0].id; activeDay=0; }   // 보고 있던 여행을 지운 경우만 전환
  commit(null, {fit:fitEntry});
  // undo 시 삭제된 여행이 다시 활성화되어 render→save로 클라우드에도 재업로드됨
  toast(`"${t.name}"${TC_COLLAB.objParticle(t.name)} 지웠어요`,'#4f4740',{fn:()=>{   // 장소 삭제 토스트와 같은 말투(2026-10-03)
    undoWith(snap);
    if(!document.getElementById('onboarding').hidden) dismissOnboarding();   // 되돌렸으면 처음 화면도 걷는다
  }});
  if(emptied) showLastTripGone();
  return true;
}
/** 마지막 여행이 사라진 뒤 — 여행 목록에서 지웠으면 그 목록은 닫고 처음 화면을 띄운다(목록이 그 뒤에 열린 채 남았다) */
function showLastTripGone(){
  document.getElementById('tripListBg').classList.remove('show');
  showOnboarding();
}
document.getElementById('tripDelBtn').onclick=()=>{
  if(deleteTrip(store.activeId)) document.getElementById('tripModalBg').classList.remove('show');
};
// 여행 목록 — 전환(이름 탭)·삭제(🗑)를 한 화면에서
function renderTripList(){
  const box=document.getElementById('tripListBody');
  box.innerHTML=sortTripsByCountdown(store.trips,todayISO()).map(t=>{
    const days=(t.days||[]).length, spots=(t.days||[]).reduce((a,d)=>a+((d.spots||[]).length),0);
    // 읽기 전용 보기 중에는 보고 있는 것이 이 목록의 어느 여행도 아니다 — ▶를 붙이지 않는다.
    // 삭제도 두지 않는다: 보기 중에는 저장소에 쓰지 않아(save) 지운 것처럼 보이고 남는다.
    const act=!viewMode&&t.id===store.activeId;
    const shared=!!user&&!!tripRoles[t.id]&&!tripRoles[t.id].owner;
    return `<div class="tripRow${act?' active':''}">
      <img class="tripCover" data-cover-trip="${escAttr(t.id)}" alt="${escAttr(t.name||'여행')} 표지" hidden>
      <span class="tn" onclick="switchTrip('${escAttr(t.id)}')" title="이 여행으로 전환">${act?'▶ ':''}${esc(t.name||'(이름 없음)')} ${isSampleTrip(t)?'<span class="sampleTag">샘플</span> ':''}${roleBadgeHtml(t.id)}
        <span class="opt">${t.start?esc(mdLabel(t.start))+' · ':''}${days}일 · ${spots}곳</span></span>
      ${viewMode?'':`<button class="iconb" onclick="event.stopPropagation();removeTrip('${escAttr(t.id)}')" title="${shared?'이 여행에서 나가기':'이 여행 삭제'}" style="color:var(--meta-danger)">${shared?ic('door'):ic('trash')}</button>`}
    </div>`;
  }).join('');
  // 사진은 여행 문서와 분리된 인증 API에서만 읽는다. 로그아웃·목록 교체 후의 응답은 버린다.
  const coverUserId=user?.id;
  if(coverUserId && window.TC_API?.covers){
    box.querySelectorAll('img[data-cover-trip]').forEach(img=>{
      window.TC_API.covers.get(img.dataset.coverTrip).then(({data,error})=>{
        const image=data?.imageBase64;
        if(error || !img.isConnected || user?.id!==coverUserId || typeof image!=='string' || image.length>333336 || !/^[A-Za-z0-9+/]+={0,2}$/.test(image)) return;
        img.src='data:image/jpeg;base64,'+image; img.hidden=false;
      }).catch(()=>{}); // 표지 조회 실패는 여행 열기를 막지 않는다.
    });
  }
}
window.switchTrip=(id)=>{
  // 읽기 전용 보기에서 고른 것은 '내 여행으로 돌아가기'다 — 지금 활성인 여행을 골라도 보기를 닫고 그리로 간다
  const leaving=leaveViewMode();
  if(id===store.activeId&&!leaving){ document.getElementById('tripListBg').classList.remove('show'); return; }
  clearPresence();   // 표시는 일자 번호라 여행이 바뀌면 뜻이 달라진다
  commit(()=>{ store.activeId=id; activeDay=0; }, {fit:fitEntry});
  document.getElementById('tripListBg').classList.remove('show');
};
window.removeTrip=(id)=>{ if(deleteTrip(id)) renderTripList(); };   // 목록은 열어둔 채 계속 정리 가능
/**
 * 여행 목록(전환·삭제)을 연다. **진입점은 헤더의 여행 피커 하나다**(2026-09-21) —
 * 전에는 ☰ 안에도 '여행 목록' 버튼이 있었고 그게 피커의 클릭을 그대로 위임받아,
 * 같은 모달을 여는 자리가 둘이고 이름이 달랐다. 피커는 데스크톱·모바일 모두 항상 보이고
 * 현재 여행 이름까지 말하므로 메뉴 쪽이 더할 것이 없었다.
 */
function openTripList(){
  // 읽기 전용 보기에서는 이 목록이 **내 여행으로 돌아가는 출구**다 — 예전에는 거절 토스트만 떠서 주소를 손으로
  // 고쳐야 나갈 수 있었다(2026-10-03 UX 검토). 고르면 보기를 닫는다(switchTrip). 닫기만 하면 보기는 그대로다.
  const hint=document.getElementById('tripListHint');
  if(hint) hint.textContent=viewMode
    ? '받은 사본을 보는 중이에요. 여기서 내 여행을 고르면 보기를 닫고 그 여행으로 돌아가요.'
    : '이름을 누르면 그 여행으로 전환해요. 지금 보고 있지 않은 여행도 바로 삭제할 수 있어요.';
  renderTripList(); document.getElementById('tripListBg').classList.add('show');
}
document.getElementById('tripListClose').onclick=()=>document.getElementById('tripListBg').classList.remove('show');
document.getElementById('tripListNew').onclick=()=>{
  document.getElementById('tripListBg').classList.remove('show');
  document.getElementById('newTripBtn').click();
};

// ───────────────── 예약 가격 추적 (다중 소스 · 실데이터) ─────────────────
// "이미 세운 계획에서 출발 전까지 계속 돈을 아껴주는" 기능. 예약(booking)·호텔 identity·매핑 캐시(ptoken)는
// 여행 데이터(trip.bookings)에 저장돼 공유·클라우드 동기화를 따라가고, 가격 관측 기록은 기기 로컬 +
// (로그인 시) `/api/v1/trips/:id/prices` 를 지나 서버에 쌓인다(여행과 같은 저장소 · 같은 권한).
// 구조: Metasearch(Discovery, /api/hotel-offers 서버 프록시 — 키는 서버 전용) → Offer 정규화 →
// 조건 매칭(price.js matchQuality) → Saving Decision(decideSaving: 확정/잠재 분리) → UI·알림.
// 가짜/모의 가격은 production에서 쓰지 않는다 — 소스 미연결이면 그 상태를 그대로 보여준다.
const PRICE_KEY='tripcanvas_prices_v1';
const BK_TYPE={hotel:{icon:'🏨',name:'숙박'},car:{icon:'🚗',name:'렌터카'},flight:{icon:'✈️',name:'항공'}};
// 결제 항목의 분류(무엇에 쓴 돈인가) — 하루 비용·앱과 같은 9가지·같은 이름. 항공·숙박·렌트는 예약(trip.bookings)이고
// 나머지는 여행 단위 비용(trip.costItems)이다. 한 편집기가 둘을 다루고, 분류가 어느 쪽에 저장할지를 정한다.
const COST_KIND={FLIGHT:{icon:'✈️',name:'항공'},STAY:{icon:'🏨',name:'숙박'},RENT:{icon:'🚗',name:'렌트'},TRANSIT:{icon:'🚆',name:'대중교통'},
  FOOD:{icon:'🍽️',name:'식비'},SHOPPING:{icon:'🛍️',name:'쇼핑'},TICKET:{icon:'🎟️',name:'입장권·관람권'},TRANSPORT:{icon:'🚕',name:'택시·기타 교통'},OTHER:{icon:'📦',name:'기타'}};
const BK_KIND_TYPE={FLIGHT:'flight',STAY:'hotel',RENT:'car'};   // 분류 → 예약 종류 (없으면 예약이 아니다)
const BK_TYPE_KIND={flight:'FLIGHT',hotel:'STAY',car:'RENT'};   // 예약 종류 → 분류
// 상태 문구는 앱(`CostPayState.label`)과 **글자까지 같다** — '예약만 함'·'결제함'은 모호해서 버렸다(2026-09-18).
// ⚠️ 이름과 '말할지 말지'는 다른 질문이다(2026-09-20). 세 상태 모두 이름이 있어야 **고르는 칸**에 쓸 수 있고,
//    고르지 않은 것을 **줄에 적지 않는 것**은 쓰는 쪽이 판단한다(`payStateNote`). 예전에는 NONE의 이름을
//    빈 문자열로 둬서 숨기기를 대신했는데, 그 탓에 고르는 칸이 제 글자를 따로 들고 앱과 두 말이 됐다.
const PAY_STATE_LABEL={RESERVED:'결제 예정',PAID:'결제 완료',NONE:'고르지 않음'};
/** 줄에 적을 상태 문구 — 고르지 않았으면 아무 말도 하지 않는다(어느 쪽으로도 단정하지 않으므로).
 * @param {string|null|undefined} state @returns {string} */
function payStateNote(state){ return (state && state!=='NONE') ? (PAY_STATE_LABEL[state]||'') : ''; }
// 오류 분류(§35) → 사용자 안내문. 상세 원문은 콘솔·서버 로그에만.
const PX_ERR_MSG={
  AUTH_REQUIRED:'자동 가격 조회가 아직 연결되지 않았어요 — 가격을 직접 확인해 기록할 수는 있어요',
  AUTH_ERROR:'자동 가격 조회에 문제가 생겼어요 — 잠시 후 다시 시도해 주세요',
  RATE_LIMIT:'조회 한도를 넘었어요 — 잠시 후 다시 시도해주세요',
  PROPERTY_NOT_FOUND:'이 이름으로 호텔을 찾지 못했어요 — 예약처 표기와 같은 이름으로 바꿔보세요',
  LOCATION_NOT_FOUND:'픽업 장소를 확인해주세요 — 공항코드(PMI 등)를 넣으면 정확해져요',
  PAST_DATE:'체크인이 이미 지난 예약이에요 — 지난 날짜의 시세는 조회할 수 없어요',
  INVALID_NAME:'호텔 이름이 비어 있어요 — 예약 이름을 확인해주세요',
  INVALID_DATES:'체크인·체크아웃 날짜 형식을 확인해주세요',
  INVALID_DATE_ORDER:'체크아웃이 체크인보다 뒤여야 해요 — 예약 날짜를 확인해주세요',
  invalid_request:'예약 정보가 조회 조건에 맞지 않아요 — 이름과 날짜를 확인해주세요',
  NO_AVAILABILITY:'해당 날짜에 판매 중인 가격이 없어요',
  NETWORK_ERROR:'인터넷에 연결하지 못했어요 — 연결을 확인하고 다시 시도해 주세요',
  PROVIDER_ERROR:'가격을 조회하지 못했어요 — 잠시 후 다시 시도해 주세요',
  INVALID_RESPONSE:'받은 가격 정보를 읽지 못했어요 — 잠시 후 다시 시도해 주세요',
  UNMATCHED:'호텔 자동 매칭이 확실하지 않아요 — 후보에서 직접 선택해주세요'
};
// 기기 로컬 기록: {bookingId: {obs:[하루 1점], offers:[마지막 성공 조회의 판매처별 비교], at:성공시각, err:{code,at}|null, candidates?, alert?}}
let priceStore={};
try{
  const raw=JSON.parse(localStorage.getItem(PRICE_KEY))||{};
  // v1(관측 배열) → v2 레코드 마이그레이션 + MVP 모의 시세 기록 제거(실데이터 원칙)
  Object.keys(raw).forEach(k=>{
    const v=raw[k];
    const rec=Array.isArray(v)? {obs:v,offers:[],at:null,err:null} : (v&&typeof v==='object'? v:null);
    if(!rec) return;
    rec.obs=(Array.isArray(rec.obs)?rec.obs:[]).filter(o=>o&&!/\(모의\)/.test(String(o.provider||o.seller||'')));
    rec.offers=Array.isArray(rec.offers)?rec.offers:[];
    priceStore[k]=rec;
  });
}catch(e){}
function savePrices(){ try{ localStorage.setItem(PRICE_KEY, JSON.stringify(priceStore)); }catch(e){} }
function recOf(id){ return priceStore[id]||(priceStore[id]={obs:[],offers:[],at:null,err:null}); }
// 어느 여행에도 없는 예약의 기록 정리 (여행/예약 삭제 뒤 잔재)
function prunePrices(){
  const ids=new Set(); store.trips.forEach(t=>(t.bookings||[]).forEach(b=>ids.add(b.id)));
  let changed=false;
  Object.keys(priceStore).forEach(k=>{ if(!ids.has(k)){ delete priceStore[k]; changed=true; } });
  if(changed) savePrices();
}
function tripBookings(){ return trip().bookings||[]; }
function bookingOf(id){ return tripBookings().find(b=>b.id===id)||null; }
function todayISO(){ return toISO(new Date()); }
function fmtDT(iso){ const d=new Date(iso); return isNaN(+d)?'':`${d.getMonth()+1}/${d.getDate()} ${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`; }
// 호텔 identity — 연결된 🏠 숙소 스팟의 이름·placeId·좌표를 쓴다 (이름만으로 검색하지 않기 위해)
// SerpApi(google_hotels)는 한글 호텔명 쿼리로는 엉뚱한 숙소를 돌려준다(좌표 검색 파라미터도 없다).
// Google Places는 한글 질의도 영문명으로 답하므로, 한글 이름은 한 번 변환해 예약에 캐시한다.
// 한 번 매칭에 성공하면 ptoken이 저장돼 이후에는 검색 단계 자체를 건너뛴다.
async function enNameForBooking(b, idn){
  const name=String((idn&&idn.name)||b.title||'').trim();
  if(!/[가-힣]/.test(name)) return name;
  if(b.enName) return b.enName;
  try{
    const near=(isFinite(Number(idn&&idn.lat))&&isFinite(Number(idn&&idn.lng)))?{lat:+idn.lat,lng:+idn.lng}:null;
    const hit=(await googlePlaces(name, near, 1, 'en')).list[0];   // 시세 검색은 영문명이 필요하다
    if(hit&&hit.name&&!/[가-힣]/.test(hit.name)){ b.enName=hit.name; saveQuietly(); return hit.name; }
  }catch(_){}
  return name;   // 변환 실패 시 원래 이름으로 시도(후보 선택 UI가 마지막 안전망)
}
function identityForBooking(b){
  let found=null;
  trip().days.forEach(d=>d.spots.forEach(s=>{ if(s.bookingId===b.id) found=s; }));
  return found? {name:found.name||b.title, placeId:found.placeId, lat:(hasLoc(found)? +found.lat:undefined), lng:(hasLoc(found)? +found.lng:undefined)}
              : {name:b.title};
}
function hotelStateOf(b, today){
  if(!b||(b.type!=='hotel'&&b.type!=='car')) return null;   // 렌터카도 같은 판단 엔진 사용(항공은 소스 준비 전)
  return TC_PRICE.hotelTrackState(b, priceStore[b.id]||null, {today:today||todayISO(), krwRate:fxRates[b.cur||'KRW']||1});
}
function tripSavingInfo(){
  return TC_PRICE.tripHotelSummary(tripBookings(), priceStore, {today:todayISO(), krwRateOf:c=>fxRates[c||'KRW']||1});
}
// 상태 배지 — 기준표(웹·앱 같은 글자·같은 뜻의 색). 이모지 접두어를 쓰지 않는다 — 색과 글자가 말한다.
//   절약 가능 = 긍정(초록) · 조건 확인 필요·확인 실패 = 경고(주황) · 좋은 가격 = 정보(파랑) · 가격 추적 중·자동 조회 미연결 = 중립(흐림)
// ⚠️ 항공은 시세를 확인할 길이 없어 추적 표시 자체를 두지 않는다(없는 약속을 하지 않는다).
function bookingBadgeHtml(b){
  if(!b||b.type==='flight') return '';
  const st=hotelStateOf(b);
  if(st&&st.state==='SAVING_AVAILABLE'){ const o=st.confirmed.offer;
    // 매칭(동일 조건)과 검증(판매처 확인)은 다른 축 — 미검증 확정 절약은 '검증 필요'를 함께 알린다 (P0-3)
    const vf=o.verified?'✓ 동일 조건 · 판매처 확인됨':'조건상 동일해 보임 · 판매처 검증 필요';
    const won=toKRW(st.confirmed.saving,b.cur);
    return `<span class="pxBadge pxSave" title="${escAttr(`${o.seller} ${costLabel(TC_PRICE.offerPrice(o),b.cur)} · ${vf}${st.fee?' · 취소 수수료 반영':''}`)}">${won>0?`₩${fmtMoney(won)} 절약 가능`:'더 싼 조건 발견'}</span>`; }
  if(st&&st.state==='CHEAPER_UNVERIFIED'){ const o=st.potential.offer;
    return `<span class="pxBadge pxWarn" title="${escAttr(`${o.seller}에서 최대 ${costLabel(st.potential.delta,b.cur)} 저렴 — 현재 예약과 조건이 다르거나 확인되지 않았어요`)}">조건 확인 필요</span>`; }
  if(st&&st.state==='GOOD_PRICE') return `<span class="pxBadge pxGood" title="현재가가 관측 최저 수준이에요 — 지금 예약을 유지해도 좋아요">좋은 가격</span>`;
  // §34: 소스 미연결은 '실패'가 아니라 기능 상태 — '추적 중'으로도 '실패'로도 오해시키지 않는다
  if(st&&st.state==='ERROR'&&st.err&&st.err.code==='AUTH_REQUIRED')
    return `<span class="pxBadge pxWatch" title="자동 가격 조회가 아직 연결되지 않았어요 — 가격을 직접 확인해 기록할 수는 있어요">자동 조회 미연결</span>`;
  if(st&&st.state==='ERROR') return `<span class="pxBadge pxWarn" title="${escAttr(PX_ERR_MSG[(st.err&&st.err.code)||'PROVIDER_ERROR']||'가격을 확인하지 못했어요')}">확인 실패</span>`;
  if(b.track!==false) return `<span class="pxBadge pxWatch" title="시세를 계속 확인하는 중이에요 — 아직 의미 있는 하락이 없어요">가격 추적 중</span>`;
  return `<span class="pxBadge pxOff">추적 꺼짐</span>`;
}

// ── Discovery Provider (클라이언트 registry) — UI·로직은 이 계약만 안다. 실제 서비스 의존은 서버 adapter에만 ──
const MetasearchHotelProvider={
  id:'metasearch',
  supports(b){ return b.type==='hotel'; },
  async searchOffers(b){
    const idn=identityForBooking(b);
    const qName=await enNameForBooking(b, idn);   // 조회·응답 모두 영문으로 맞춰야 이름 매칭이 성립한다
    const r=await fetch('/api/hotel-offers',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({name:qName, placeId:idn.placeId, lat:idn.lat, lng:idn.lng, ptoken:b.ptoken,
        checkIn:b.start, checkOut:b.end, adults:b.adults||2, rooms:b.rooms||1, currency:b.cur||'KRW', country:'kr', language:'en'})});
    const js=await r.json().catch(()=>null);
    if(!r.ok) throw Object.assign(new Error('offers_failed'),{code:(js&&js.error)||'PROVIDER_ERROR', detail:(js&&js.detail)||''});
    return js;
  }
};
// 렌터카 시장 탐색 — 현재 예약 업체(RecordGo 등)의 재확인이 아니라, 같은 지역·기간의 다른 판매처 대안을 찾는다.
// 서버 레지스트리에 연결된 Discovery API가 없으면 AUTH_REQUIRED가 내려오고, UI는 수동 관측 fallback을 안내한다.
const CarMarketProvider={
  id:'car-market',
  supports(b){ return b.type==='car'; },
  async searchOffers(b){
    // 반납 지점은 (장소,코드) 한 쌍으로 — 편도 반납에 픽업 공항코드를 물려주면 엉뚱한 곳의 시세를 조회한다
    const rp=carReturnPoint(b);
    const r=await fetch('/api/car-offers',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({ pickup:b.carPickup||b.title, pickupCode:b.carPickupCode,
        'return':rp.place||(rp.code?'':b.title), returnCode:rp.code,
        pickupAt:(b.start||'')+'T'+(b.carPickupTime||'10:00'), returnAt:(b.end||'')+'T'+(b.carReturnTime||'10:00'),
        driverAge:b.driverAge, currency:b.cur||'KRW', vehicleClass:b.carClass, transmission:b.transmission })});
    const js=await r.json().catch(()=>null);
    if(!r.ok) throw Object.assign(new Error('car_offers_failed'),{code:(js&&js.error)||'PROVIDER_ERROR', detail:(js&&js.detail)||''});
    return js;
  }
};
const PRICE_DISCOVERY=[MetasearchHotelProvider,CarMarketProvider];   // 항공은 향후 같은 계약의 Provider를 추가
// 가격 소스 상태(§34) — 세션당 1회 조회
let _pxHealth;
async function loadPxHealth(){
  if(_pxHealth!==undefined) return _pxHealth;
  _pxHealth=null;
  try{ const r=await fetch('/api/hotel-offers?health=1'); const js=await r.json(); if(r.ok&&js&&Array.isArray(js.providers)) _pxHealth=js.providers; }catch(e){}
  return _pxHealth;
}
const PX_SOURCE_NAME={'google-hotels':'Google 호텔','booking.com':'Booking.com',expedia:'Expedia',agoda:'Agoda'};
function pxSourceLineHtml(list){
  // 사람이 읽는 말로 — '소스'·'키'·'서버 함수' 같은 내부 용어를 화면에 내지 않는다
  if(!list) return '자동 가격 조회 상태를 확인하지 못했어요';
  const ko={CONNECTED:'연결됨',CREDENTIAL_READY:'연결 확인 중',AUTH_REQUIRED:'아직 연결되지 않았어요',UNCONFIGURED:'아직 연결되지 않았어요',ERROR:'오류',UNAVAILABLE:'지원하지 않아요'};
  // 서버는 'google-hotels (serpapi)'처럼 경유 서비스를 괄호로 붙여 보낸다 — 그 꼬리를 떼고 사람이 아는 이름으로 바꾼다.
  // 전에는 꼬리 때문에 이름 바꾸기가 빗나가 'google-hotels (serpapi)'가 화면에 그대로 나왔다(2026-10-03)
  const name=(/**@type{string}*/id)=>{ const base=String(id||'').replace(/\s*\(.*\)\s*$/,''); return PX_SOURCE_NAME[base]||base; };
  return '호텔 자동 가격 조회 — '+list.map(p=>`${esc(name(p.id))} ${ko[p.status]||'확인 중'}`).join(' · ');
}

// ── 절약 기회 알림 이벤트 — 지금은 토스트 1채널. 웹 알림·이메일·푸시·카카오는 리스너만 추가 ──
const savingListeners=[];
function onSavingOpportunity(fn){ savingListeners.push(fn); }
function emitSavingOpportunity(op){ savingListeners.forEach(fn=>{ try{ fn(op); }catch(e){} }); }
onSavingOpportunity(op=>{
  const b=bookingOf(op.bookingId);
  const vf=op.verified?'✓ 동일 조건 확인':'조건 일치로 보임 · 검증 필요';
  toast(`💰 "${op.title}" ${op.sellerName} ${vf} — 약 ₩${fmtMoney(toKRW(op.savingAmount,(b&&b.cur)))} 절약 가능`, '#3e7a4c', {label:'보기', fn:openBookingList});
});

// ── PriceTrackingService: Discovery 조회 → 정규화·매칭 → 관측 기록 → 판단·알림 ──
// 자동 하루 1회(staleHours) + 실패 백오프 + 수동 확인 쿨다운 + 동일 요청 공유 — 외부 API 비용 제어.
const _pxInflight=new Map();
async function checkBookingPrice(id,opts){
  const b=bookingOf(id); if(!b||b.track===false) return null;
  const provider=PRICE_DISCOVERY.find(x=>x.supports(b)); if(!provider) return null;   // 소스 없는 종류는 조회하지 않음(가짜 데이터 금지)
  if(!b.start||!b.end) return null;                                                   // 기간 없이는 검색 불가 (상세 화면이 안내)
  const today=todayISO(); if(b.end<=today) return null;                               // 숙박 종료 → 추적 중단
  if(b.start<today) return null;   // 체크인이 지남 → 재예약 의미 없고, 시세 소스도 지난 날짜를 조회할 수 없다
  const rec=recOf(id), now=Date.now(), CFG=TC_PRICE.PRICE_CFG;
  const age=rec.at? now-Date.parse(rec.at) : Infinity;
  if(opts&&opts.force){ if(age<CFG.cooldownMin*60e3) return {cooldown:true}; }        // 수동 확인 쿨다운 — 최신 저장값 유지
  else{
    if(age<CFG.staleHours*3600e3) return null;                                        // 신선 → 자동 조회 생략
    if(rec.err&&rec.err.at&&now-Date.parse(rec.err.at)<CFG.errBackoffMin*60e3) return null;   // 실패 직후 재시도 억제
  }
  const idn=identityForBooking(b);
  const key=[b.ptoken||idn.placeId||idn.name, b.start, b.end, b.adults||2, b.rooms||1, b.cur||'KRW'].join('|');
  let job=_pxInflight.get(key);                                                        // 동일 호텔·날짜·인원 요청은 사이클 내 공유
  if(!job){ job=provider.searchOffers(b).finally(()=>_pxInflight.delete(key)); _pxInflight.set(key,job); }
  let resp;
  try{ resp=await job; }
  catch(e){
    const code=(e&&e.code)||'NETWORK_ERROR', detail=(e&&e.detail)||'';
    // 저장된 매핑이 잘못되면 검색 단계를 건너뛴 채 매번 같은 실패가 난다 → 매물 관련 실패면 매핑을 버려 다음 조회에서 다시 찾게 한다
    if(b.ptoken && (code==='PROPERTY_NOT_FOUND'||code==='NO_AVAILABILITY'||code==='INVALID_RESPONSE'||code==='PROVIDER_ERROR')){ delete b.ptoken; saveQuietly(); }
    rec.err={code, at:new Date().toISOString(), detail:detail||undefined};   // 실패해도 기존 관측·오퍼는 보존(§36) — 최신 가격으로 오인 금지
    savePrices(); return null;
  }
  if(resp.status==='UNMATCHED'){
    rec.err={code:'UNMATCHED', at:new Date().toISOString()};
    rec.candidates=(resp.candidates||[]).slice(0,3).map(c=>({name:String(c.name||''), token:String(c.token||'')}));
    savePrices(); return null;
  }
  const atIso=new Date().toISOString();
  const offers=(resp.offers||[]).slice(0,12).map(o=>({
    seller:String(o.seller||''), roomName:(o.roomName?String(o.roomName):undefined),
    price:+o.price||0, total:(+o.total>0? +o.total:undefined), cur:o.cur||b.cur||'KRW',
    refundable:o.refundable, breakfast:o.breakfast, link:(typeof o.link==='string'?o.link:undefined),
    vehicleName:(o.vehicleName?String(o.vehicleName):undefined), vehicleClass:(o.vehicleClass?String(o.vehicleClass):undefined),
    transmission:(o.transmission?String(o.transmission):undefined), mileage:(o.mileage?String(o.mileage):undefined),
    insurance:(o.insurance?String(o.insurance):undefined), deposit:(+o.deposit>0? +o.deposit:undefined),
    pickupCode:(o.pickupCode?String(o.pickupCode):undefined), returnCode:(o.returnCode?String(o.returnCode):undefined),
    verified:!!o.verified, verifiedBy:o.verifiedBy
  }));
  // P0-1: 호텔 시세는 1실 기준(basis) — 예약 객실 수와 다르면 확정·잠재 등급을 금지한다 (임의 곱셈 보정 없음)
  const basis = b.type==='hotel' ? (resp.basis||{rooms:1}) : null;
  offers.forEach(o=>{ o.quality = b.type==='car' ? TC_PRICE.carMatchQuality(b,o)
                                                 : TC_PRICE.qualityWithBasis(TC_PRICE.matchQuality(b,o), b, basis); });
  rec.offers=offers; rec.at=atIso; rec.err=null; rec.basis=basis; delete rec.candidates;
  if(resp.property&&resp.property.token&&b.ptoken!==resp.property.token){ b.ptoken=resp.property.token; saveQuietly(); }   // property 매핑 캐시(§23) — 다음부턴 검색 1회 생략. render는 저장하지 않으니 여기서 쌓지 않고 저장한다(다음 사람 편집의 실행취소 단계에 섞이지 않게)
  // 하루 1점 관측: 확정 후보 우선, 없으면 최저가 — 등급을 함께 남겨 '미확정' 기록임을 구분
  const decided=TC_PRICE.decideSaving(b,offers,{today});
  const top=decided.confirmed? decided.confirmed.offer
    : offers.slice().sort((a,x)=>TC_PRICE.offerPrice(a)-TC_PRICE.offerPrice(x))[0];
  if(top){
    const point={price:TC_PRICE.offerPrice(top), cur:b.cur||'KRW', seller:top.seller, quality:top.quality, verified:!!top.verified, at:atIso};
    const last=rec.obs[rec.obs.length-1];
    if(last&&String(last.at||'').slice(0,10)===atIso.slice(0,10)) rec.obs[rec.obs.length-1]=point;
    else rec.obs.push(point);
    if(rec.obs.length>CFG.maxObs) rec.obs.splice(0,rec.obs.length-CFG.maxObs);
  }
  // 새 확정 절약 기회만 알림 — 같은 가격 반복 알림 금지(§29)
  const st=hotelStateOf(b);
  if(st&&st.state==='SAVING_AVAILABLE'&&st.confirmed){
    const eff=TC_PRICE.offerPrice(st.confirmed.offer);
    if(!rec.alert||eff<rec.alert.price-1){
      rec.alert={price:eff, at:atIso};
      emitSavingOpportunity({bookingId:b.id, title:b.title, sellerName:st.confirmed.offer.seller,
        previousPrice:b.price, newPrice:eff, currency:b.cur||'KRW',
        savingAmount:st.confirmed.saving, savingRate:st.confirmed.rate,
        matchQuality:st.confirmed.offer.quality, verified:!!st.confirmed.offer.verified,
        deepLink:safeUrl(st.confirmed.offer.link||'')||undefined, detectedAt:atIso});
    }
  }
  savePrices();
  pushPriceSnapshot(b, rec, top);
  return {ok:true};
}
let priceBusy=false;
async function checkTripPrices(opts){
  if(readOnly()||priceBusy) return;   // 읽기전용 보기·보기 권한 여행의 기록은 쌓지 않는다(예약 문서를 바꾼다)
  priceBusy=true;
  let changed=false;
  try{ for(const b of tripBookings()){ const r=await checkBookingPrice(b.id,opts); if(r&&r.ok) changed=true; } }
  finally{ priceBusy=false; }
  if(changed) bgRender(()=>{
    render();
    if(document.getElementById('bookingListBg').classList.contains('show')) renderBookingList();
    if(document.getElementById('bookingModalBg').classList.contains('show')&&editingBooking) renderBookingStatusBox(bookingOf(editingBooking));
  });
}

// ── 클라우드 관측 공유 — 기기 간 히스토리 병합. 여행과 같은 API를 지난다(예전에는 Supabase 직접 경로였다) ──
let _pxCloudWarned=false;
function pushPriceSnapshot(b, rec, top){
  if(!user||!top) return;
  TC_API.prices.append(trip().id, {bookingId:b.id, seller:top.seller, price:TC_PRICE.offerPrice(top),
    currency:b.cur||'KRW', quality:top.quality||'SIMILAR', verified:!!top.verified,
    ptoken:b.ptoken||null, offers:rec.offers.slice(0,10)})
    .then(({error})=>{ if(error&&!_pxCloudWarned){ _pxCloudWarned=true; reportOperationalError('price.cloud',error); } })
    .catch(()=>{});
}
async function pullPriceSnapshots(){
  if(!user) return;
  // 관측은 여행 단위로 내려온다 — 예전 쿼리는 예약 id 목록으로 한 번에 긁었지만, 이제 여행이 권한의 단위다.
  const trips=store.trips.filter(t=>(t.bookings||[]).some(b=>b.type==='hotel'));
  if(!trips.length) return;
  try{
    const since=new Date(Date.now()-7*864e5).toISOString();
    const rows=[];
    for(const t of trips){
      const {data,error}=await TC_API.prices.list(t.id);
      if(error||!Array.isArray(data)) continue;
      data.forEach(r=>{ if(String(r.observed_at||'')>=since) rows.push(r); });
    }
    if(!rows.length) return;
    rows.sort((a,b)=>String(a.observed_at||'').localeCompare(String(b.observed_at||'')));
    let changed=false;
    rows.forEach(r=>{
      const rec=recOf(r.booking_id), day=String(r.observed_at).slice(0,10);
      if(!rec.obs.some(o=>String(o.at||'').slice(0,10)===day)){
        rec.obs.push({price:+r.price||0, cur:r.currency||'KRW', seller:r.seller||'', quality:r.quality||'SIMILAR', verified:!!r.verified, at:r.observed_at});
        rec.obs.sort((a,x)=>String(a.at||'').localeCompare(String(x.at||'')));
        changed=true;
      }
      if(Array.isArray(r.offers)&&r.offers.length&&(!rec.at||String(r.observed_at)>String(rec.at))){
        rec.offers=r.offers.slice(0,12); rec.at=r.observed_at; rec.err=null; changed=true;
      }
    });
    if(changed){ savePrices(); render(); }
  }catch(e){}
}

// ── 예약 목록 모달 (여행 단위 절감 대시보드 + 예약별 상태) ──
function renderBookingList(){
  const s=tripSavingInfo();
  // 확정·잠재(조건 확인 필요)·실제 절약을 절대 섞지 않는다 (§31).
  // 절약 칸은 가격을 추적하는 예약이 있을 때만 — 추적이 없는데 '현재 확정 절약 가능 —'이 초록으로 남아 있었다(2026-10-03).
  // 예약 총액은 여기서 따로 말하지 않는다 — 아래 '예약 결제 금액 합계'와 이름이 비슷한 두 총액이 설명 없이 나란히 있었다.
  const tracking=tripBookings().some(b=>(b.type==='hotel'||b.type==='car')&&b.track!==false);
  document.getElementById('bookingSummary').innerHTML = (tracking||s.actual>0)? `<div class="pxSummary">
      ${tracking?`<div class="pxSaveRow"><span>같은 조건으로 지금 아낄 수 있는 돈</span><b>${s.confirmed>0?`₩${fmtMoney(s.confirmed)}`:'<span class="pxNone">아직 없어요</span>'}</b></div>`:''}
      ${s.potential>0?`<div class="pxPotRow"><span>조건 확인 필요</span><b>최대 ₩${fmtMoney(s.potential)}</b></div>`:''}
      ${s.actual>0?`<div class="pxActualRow"><span>With J로 실제 절약</span><b>₩${fmtMoney(s.actual)}</b></div>`:''}
    </div>`:'';
  const rows=paymentRows(), split=prepPaySplit(), cb=tripCostBreakdown(), prepTotal=prepTotalOf(cb);
  // 이 목록의 합계 — 필터바 '예약 결제 금액'과 같은 함수(prepTotalOf)라 두 숫자가 언제나 같다.
  // 그 안에 무엇이 들었는지(예약 / 예약 외)를 바로 아래에서 가른다 — 두 숫자가 포함 관계로 읽히게.
  const bookedKRW=cb.hotel+cb.car+cb.flight;
  const totalLine=rows.length? `<div class="costRow costTotal bkListTotal"><span>예약 결제 금액 합계</span><b>₩${fmtMoney(prepTotal)}</b></div>`
    +((bookedKRW>0&&cb.prep>0)? `<div class="hint bkListParts" style="margin:0 0 4px">그중 예약(항공·숙박·렌트) ₩${fmtMoney(bookedKRW)} · 예약 외 ₩${fmtMoney(cb.prep)}</div>`:'') : '';
  const paidLine=(split.PAID>0||split.RESERVED>0)? `<div class="hint" style="margin:0 0 4px">${[split.PAID>0?`결제 완료 ₩${fmtMoney(split.PAID)}`:'', split.RESERVED>0?`결제 예정 ₩${fmtMoney(split.RESERVED)}`:''].filter(Boolean).join(' · ')}</div>`:'';
  // 같은 여행의 비용이 화면마다 다른 숫자인 이유는 기준이 다르기 때문이다 — 필터바와 같은 문장(bookingBasisHint)을 쓴다
  const basisLine=`<div class="hint" style="margin:0 0 8px">${esc(bookingBasisHint())}</div>`;
  document.getElementById('bookingListBody').innerHTML = totalLine + paidLine + (rows.length? basisLine:'') + (rows.length? rows.map(r=>{
    const b=r.booking, period=b? esc(bookingPeriodText(b)) : '';
    const scheduleWord=transportFareKind(r.kind)?'출발':'일정';
    const sub=[period||(!b?'': '일정 날짜 미정'), !b?(r.scheduledOn?`${scheduleWord} ${esc(mdLabel(r.scheduledOn)||r.scheduledOn)}`:`${scheduleWord} 날짜 미정`):'', b&&b.provider?esc(b.provider):'', COST_KIND[r.kind].name, costLabel(r.amount,r.cur), payStateNote(r.payState), r.paidOn?`${r.payState==='PAID'?'결제일':r.payState==='RESERVED'?'결제 예정일':'결제(예정)일'} ${esc(mdLabel(r.paidOn)||r.paidOn)}`:'', r.photos?`📎 사진 ${r.photos}장`:''].filter(Boolean).join(' · ');
    return `<div class="tripRow pxRow" onclick="openBookingModal('${escAttr(r.id)}')" title="${b?'탭해서 상세·판매처 비교·가격 기록 보기':'탭해서 편집'}">
      <span class="tn">${COST_KIND[r.kind].icon} ${esc(r.title)}<span class="opt">${sub}</span></span>
      ${b?bookingBadgeHtml(b):''}
    </div>`;
  }).join('') : `<div class="hint" style="padding:14px 4px">아직 등록한 항목이 없어요. 예약한 숙소의 가격을 등록해 두면 출발 전까지 계속 확인해서 더 좋은 조건이 생기면 알려드릴게요.</div>`);
  document.getElementById('bookingAdd').style.display=readOnly()?'none':'';
  loadPxHealth().then(h=>{ try{ const el=document.getElementById('pxSourceLine'); if(el) el.innerHTML=pxSourceLineHtml(h); }catch(e){} });   // catch: 문서가 이미 닫힌 뒤 도착한 응답
}
/**
 * 예약 결제 금액의 한 목록 — 예약(trip.bookings)과 여행 단위 비용(trip.costItems)을 같은 모양으로.
 * 결제일이 최근인 것부터, 결제일이 없는 것은 그 뒤에 등록 순. 상태는 사용자가 확인한 표시다(costPayStateOf).
 * @returns {{id:string,kind:string,title:string,amount:number|null,cur:string|undefined,paidOn:string,payState:string,photos:number,booking:any}[]}
 */
function paymentRows(){
  const today=todayISO();
  const rows=tripBookings().map(b=>({id:b.id, kind:BK_TYPE_KIND[b.type]||'STAY', title:b.title||'예약', amount:b.price>0?b.price:null, cur:b.cur,
      paidOn:b.paidOn||'', payState:costPayStateOf(b,'BOOKING',today), photos:photoCount(b), booking:b}))
    .concat((trip().costItems||[]).map(it=>({id:it.id, kind:COST_KIND[it.kind]?it.kind:'OTHER', title:it.title||'비용', amount:costAmountOf(it,'amount'), cur:it.cur,
      paidOn:it.paidOn||'', scheduledOn:it.scheduledOn||'', payState:costPayStateOf(it,'TRIP',today), photos:photoCount(it), booking:null})));
  return rows.sort((a,b)=> (a.paidOn&&b.paidOn)? (a.paidOn<b.paidOn?1:a.paidOn>b.paidOn?-1:0) : a.paidOn? -1 : b.paidOn? 1 : 0);
}
/**
 * 영수증·품목 사진이 **몇 장 붙어 있는지**. 웹은 개수까지만 말한다.
 *
 * ⚠️ **웹에 사진 붙이기·보기를 만들 수 없다.** 문서에 실리는 것은 원본이 아니라 iOS 사진 보관함의
 * 식별자(local identifier)뿐이라(§비용 항목의 영수증·품목 사진) 브라우저는 그 문자열로 아무것도 열지 못한다.
 * 원본을 문서에 넣는 것은 금지다 — 저장할 때마다 통째로 오가므로 동기화가 무거워지고 공유 링크가 터진다.
 * 그래서 웹이 할 수 있는 정직한 일은 **있다는 사실을 말하는 것** 하나다. 없다고 말하면 폰에서 붙인 사람이
 * 사라진 줄 안다.
 * @param {any} item 예약 또는 비용 항목 @returns {number}
 */
function photoCount(item){
  return (item&&Array.isArray(item.photos))? item.photos.length : 0;
}
/** 사진이 있을 때만 한 줄. 어느 기기에서 붙였는지는 문서가 모르므로 단정하지 않는다 @param {number} n @returns {string} */
function photoNote(n){ return n>0? `영수증·품목 사진 ${n}장 — 붙인 기기에서만 볼 수 있어요` : ''; }
/** 예약 결제 금액의 결제 상태별 원화 합계 — 필터바 전체 비용과 같은 예약(budgetBookings)만 센다 @returns {Record<string,number>} */
function prepPaySplit(){
  const today=todayISO(); /** @type {Record<string,number>} */ const sum={RESERVED:0,PAID:0,NONE:0};
  budgetBookings(tripBookings(), trip().days).forEach(b=>{ sum[costPayStateOf(b,'BOOKING',today)]+=toKRW(+b.price||0,b.cur); });
  (trip().costItems||[]).forEach(it=>{ const v=costAmountOf(it,'amount'); if(v!==null) sum[costPayStateOf(it,'TRIP',today)]+=toKRW(v,it.cur); });
  return sum;
}
function costItemOf(id){ return (trip().costItems||[]).find(x=>x.id===id)||null; }
/** 편집기 아래에 열려 있는 목록을 다시 그린다 — 예약 결제 금액 목록과 예약 찾기 둘 다 편집기를 위에 띄운다 */
function refreshPaymentLists(){
  if(document.getElementById('bookingListBg').classList.contains('show')) renderBookingList();
  if(document.getElementById('resvListBg').classList.contains('show')) renderResvList();
  // 장소 편집기에서 연결된 예약을 열어 고쳤으면 그 요약(예약 금액·박 수)도 새 값이다
  if(document.getElementById('spotModalBg').classList.contains('show')){ renderSpotCostSummary(); toggleNights(); }
  if(document.getElementById('dayModalBg').classList.contains('show')) syncDayFlightFields();
}
function openBookingList(){
  renderBookingList();
  document.getElementById('bookingListBg').classList.add('show');
  checkTripPrices();   // 열 때 시세 갱신 (신선하면 조회 생략, 완료 시 목록 재렌더)
}
document.getElementById('bookingBtn').onclick=openBookingList;

// ── 예약 찾기 — 현장에서 꺼내 볼 것(예약번호·기간·취소 조건·링크)만 한곳에 ──
// 예약 결제 금액은 '얼마를 냈나'를 보는 목록이라 예약번호·취소 조건이 줄에 없었다. 같은 데이터를 다른 질문으로 본다.
// 예약(trip.bookings)과, 예약 문서는 없지만 일정·비용에 '예약했다'고 적힌 항목(additionalReservations — lib, 앱과 같은 규칙)을 함께 보인다.
const RESV_KIND={hotel:'숙박',car:'렌터카',flight:'항공'};
/** 예약의 취소 조건 한 줄 — 입력한 것만 말하고 모르는 것을 지어내지 않는다 @param {any} b @returns {string} */
function resvCancelText(b){
  const fee=b.cancelFee? ` · 취소 수수료 ${costLabel(b.cancelFee,b.cur)}` : '';
  if(b.freeCancelUntil) return `무료 취소 ${mdLabel(b.freeCancelUntil)}까지${todayISO()>b.freeCancelUntil?' (기한 지남)':''}${fee}`;
  const rf=refundableOf(b);   // 표시 없는 옛 false는 '모름'이다 — 체크박스 시절 건드리지 않은 예약
  if(rf===true) return '무료 취소 가능'+fee;
  if(rf===false) return '무료 취소 안 됨'+fee;
  return fee? fee.slice(3) : '취소 조건을 적지 않았어요';
}
/** 예약 기간 한 줄 — 다른 화면과 같은 '10/21 (수)' 꼴. 렌터카는 픽업·반납 시각을 붙이고, 당일 대여는
 *  '10/21 (수) 09:00–20:00 · 당일'로 줄인다(2026-10-03 — 전에는 '2026-10-21 ~ 2026-10-21'이었다).
 *  @param {any} b @returns {string} */
function bookingPeriodText(b){
  const car=b.type==='car', at=(/**@type{any}*/v)=>car&&normHM(v)? ` ${normHM(v)}` : '';
  if(car&&b.start&&b.start===b.end){
    const pt=normHM(b.carPickupTime), rt=normHM(b.carReturnTime);
    return `${mdLabel(b.start)}${pt||rt? ` ${[pt,rt].filter(Boolean).join('–')}` : ''} · 당일`;
  }
  const s=b.start? mdLabel(b.start)+at(b.carPickupTime) : '', e=b.end? mdLabel(b.end)+at(b.carReturnTime) : '';
  return s&&e? `${s} ~ ${e}` : s? s : e? `~ ${e}` : '';
}
function renderResvList(){
  const box=document.getElementById('resvListBody'), t=trip();
  const period=bookingPeriodText;
  const row=(/**@type{string}*/title, /**@type{string[]}*/lines, /**@type{string}*/url, /**@type{string}*/action)=>`<div class="resvRow">
      <div class="resvHead"><b>${title}</b>${action}</div>
      ${lines.filter(Boolean).map(l=>`<div class="resvLine">${l}</div>`).join('')}
      ${url?`<a class="resvLink" href="${escAttr(url)}" target="_blank" rel="noopener">예약 열기 ↗</a>`:''}
    </div>`;
  const edit=!readOnly();
  const bookings=tripBookings().map(b=>row(
    `${esc(RESV_KIND[b.type]||'예약')} · ${esc(b.title)}`,
    [ (b.confirmation||b.confirmationNumber)? `예약번호 <span class="resvCode">${esc(b.confirmation||b.confirmationNumber)}</span>` : edit? '예약번호를 적지 않았어요 — 자세히에서 적어 둘 수 있어요' : '예약번호를 적지 않았어요',
      period(b)? `기간 ${esc(period(b))}` : '',
      b.provider? `예약처 ${esc(b.provider)}` : '',
      esc(resvCancelText(b)) ],
    safeUrl(b.url),
    // 목록은 닫지 않고 그 위에 편집기를 연다 — 편집기를 닫으면 이 목록으로 돌아온다(2026-10-03 — 전에는 메인으로 떨어져 ☰부터 다시 들어가야 했다)
    edit? `<button type="button" class="btn sm" onclick="openBookingModal('${escAttr(b.id)}')">자세히</button>` : ''));
  const extra=additionalReservations(t).map(r=>{
    const it=r.item, where=r.dayIndex!=null? `Day ${r.dayIndex+1}${dateOf(r.dayIndex)?` · ${dateOf(r.dayIndex)}`:''}` : '여행 전체';
    const adm=(it.admission&&typeof it.admission==='object')? it.admission : null;
    const open=(r.source==='SPOT'&&r.spotIndex!=null)? `<button type="button" class="btn sm" onclick="openSavedPlace(${r.dayIndex},${r.spotIndex})">장소 보기</button>` : '';
    return row(`${esc(it.name||it.title||'예약')}`,
      [ esc(where),
        it.bookAt? `예약·입장 ${esc(it.bookAt)}` : '',
        (it.confirmation||it.confirmationNumber)? `예약번호 <span class="resvCode">${esc(it.confirmation||it.confirmationNumber)}</span>` : '',
        adm&&adm.personalStatus==='BOOKED'? '예약 완료로 표시했어요' : '' ],
      safeUrl(it.bookUrl)||(adm? safeUrl(adm.officialURL):''), open);
  });
  box.innerHTML = (bookings.length||extra.length)
    ? (bookings.length? `<div class="resvGroup">예약</div>${bookings.join('')}`:'') + (extra.length? `<div class="resvGroup">일정에 적어 둔 예약</div>${extra.join('')}`:'')
    : `<div class="hint" style="padding:14px 4px">아직 예약이 없어요 — 예약 결제 금액에서 숙박·렌트·항공을 더하면 여기서 예약번호·기간·취소 조건을 찾을 수 있어요.</div>`;
}
function openResvList(){ renderResvList(); document.getElementById('resvListBg').classList.add('show'); }
document.getElementById('resvMenuBtn').onclick=openResvList;
document.getElementById('resvListClose').onclick=()=>document.getElementById('resvListBg').classList.remove('show');
document.getElementById('bookingListClose').onclick=()=>document.getElementById('bookingListBg').classList.remove('show');
document.getElementById('bookingAdd').onclick=()=>openBookingModal(null);

// 숙소 카드에서 바로 예약 추적 시작 — 이름·연결·기간을 미리 채운다(사용자는 예약가만 넣으면 된다)
// 자동 소스가 없는 현재 예약처(직판 사이트 등) 가격은 사용자가 확인해 기록한다 — 입력만 수동, 판단은 자동.
// 같은 상품의 재확인이므로 quality는 EXACT: 예약가보다 의미 있게 내려가면 기존 엔진이 확정 절약으로 판단한다.
function recordCarManualPrice(id, price){
  const b=bookingOf(id); if(!b||!(price>0)) return false;
  const rec=recOf(id), at=new Date().toISOString(), seller=(b.provider||'현재 예약처');
  rec.offers=(rec.offers||[]).filter(o=>!o.manual);   // 이전 수동 관측 오퍼는 최신 값으로 교체
  rec.offers.push({seller, price, total:price, cur:b.cur||'KRW', quality:'EXACT', verified:false, manual:1,
    link:safeUrl(b.url||'')||undefined});
  rec.obs=rec.obs||[];
  const last=rec.obs[rec.obs.length-1];
  if(!last||String(last.at).slice(0,10)!==at.slice(0,10)||last.price!==price)
    rec.obs.push({price, cur:b.cur||'KRW', seller, quality:'EXACT', verified:false, manual:1, at});
  if(rec.obs.length>TC_PRICE.PRICE_CFG.maxObs) rec.obs=rec.obs.slice(-TC_PRICE.PRICE_CFG.maxObs);
  rec.at=at; rec.err=null; delete rec.candidates;
  savePrices(); return true;
}
window.startHotelTracking=(di,si)=>{
  const s=trip().days[di]&&trip().days[di].spots[si]; if(!s) return;
  openBookingModal(null);
  document.getElementById('bkType').value='STAY';
  document.getElementById('bkTrack').checked=true;   // 추적하려고 연 것이다
  toggleBkFields();
  document.getElementById('bkTitle').value=s.name||''; updateBkTitleHint();
  const idx=bkStayOptions().findIndex(o=>o.s===s);
  if(idx>=0) document.getElementById('bkSpot').value=String(idx);
  const iso=isoDateOf(di);
  if(iso){
    document.getElementById('bkStart').value=iso;
    const d=new Date(iso+'T00:00:00'); d.setDate(d.getDate()+stayNights(s));
    document.getElementById('bkEnd').value=toISO(d);
  }
  document.getElementById('bkPrice').focus();
};

// ── 예약 추가/상세·편집 모달 ──
let editingBooking=null;   // 예약 id | null(추가)
let editingCostItem=null;  // 여행 단위 비용(trip.costItems) id | null — 같은 편집기가 예약이 아닌 결제 항목도 연다
// 일정에서 🏠 숙소로 등록된 장소들 — 호텔 예약을 일정 카드와 연결하는 선택지
function bkStayOptions(){
  const out=[];
  trip().days.forEach((d,di)=>d.spots.forEach(s=>{ if(s.stay) out.push({di,s}); }));
  return out;
}
// 렌터카 픽업·반납을 붙일 후보 — 일정의 모든 장소 (공항·역처럼 숙소가 아닌 곳에서 받는 게 보통이라 stay로 좁히지 않는다)
function bkAllSpotOptions(){
  const out=[];
  trip().days.forEach((d,di)=>d.spots.forEach((s,si)=>out.push({di,si,s})));
  return out;
}
function fillBkCarSpotSelects(b){
  const opts=bkAllSpotOptions(), links=carSpotLinks(trip().days);
  const build=(/**@type {string}*/selId, /**@type {string}*/kind)=>{
    const cur=b? links[kind][b.id] : null;
    document.getElementById(selId).innerHTML='<option value="">— 연결 안 함 —</option>'+
      opts.map(o=>`<option value="${o.di}.${o.si}"${(cur&&cur.di===o.di&&cur.si===o.si)?' selected':''}>Day ${o.di+1} · ${esc(o.s.name)}</option>`).join('');
  };
  build('bkCarPickupSpot','pickup'); build('bkCarReturnSpot','return');
}
function fillBkSpotSelect(b){
  const opts=bkStayOptions();
  const cur=b? opts.findIndex(o=>o.s.bookingId===b.id):-1;
  document.getElementById('bkSpot').innerHTML='<option value="">— 연결 안 함 —</option>'+
    opts.map((o,i)=>`<option value="${i}" ${i===cur?'selected':''}>Day ${o.di+1} · ${esc(o.s.name)}</option>`).join('');
}
function bkTypeOf(){ return BK_KIND_TYPE[document.getElementById('bkType').value]||null; }   // 예약 종류 — 예약이 아니면 null
function toggleBkFields(){
  const type=bkTypeOf(), booking=!!type, hotel=type==='hotel';
  document.getElementById('bkSpotWrap').style.display = hotel?'block':'none';
  document.getElementById('bkHotelFields').style.display = hotel?'block':'none';
  document.getElementById('bkCarFields').style.display = type==='car'?'block':'none';
  // 예약이 아닌 결제 항목(보험·유심·입장권…)에는 예약처·기간·취소 조건·링크·추적이 없다
  ['bkProviderWrap','bkPeriodWrap','bkBookingExtra','bkStatus'].forEach(id=>{ document.getElementById(id).style.display = booking?'':'none'; });
  document.getElementById('bkScheduledWrap').hidden=booking;
  const fare=transportFareKind(document.getElementById('bkType').value);
  document.getElementById('bkScheduledLabel').textContent=fare?'출발 날짜 (선택)':'일정 날짜 (선택)';
  document.getElementById('bkScheduledHint').textContent=fare?
    '출발하는 날의 하루 비용에 한 번만 표시해요. 도착일에는 다시 적지 않아요.' :
    '이 날짜의 하루 비용에도 표시해요. 결제일과는 달라요.';
  // 항공은 기간 대신 구간이다 — 날짜는 구간이 정한다(첫 구간 = 시작, 마지막 구간 = 끝)
  document.getElementById('bkFlightFields').hidden = type!=='flight';
  if(type==='flight'){ document.getElementById('bkPeriodWrap').style.display='none'; if(!document.querySelector('#bkSegments .segRow')) drawSegments([]); }
  document.getElementById('bkProviderLabel').textContent = type==='flight'?'항공사 또는 예약처':'예약처';
  document.getElementById('bkTitleLabel').textContent = {hotel:'숙소 이름 *',car:'렌터카 (차종·업체) *',flight:'항공편 (구간·편명) *'}[type||'']||'항목 이름 *';
  updateBkTitleHint();
  document.getElementById('bkPriceLabel').textContent = booking?'예약 가격 *':'금액 *';
  document.getElementById('bkFreeUntilWrap').style.display = document.getElementById('bkFreeCancel').value==='1'?'block':'none';
  // 가격 추적은 숙박·렌트만 한다 — 항공은 시세를 확인할 길이 없어 추적 표시 자체를 두지 않는다(없는 약속을 하지 않는다)
  const trackRow=document.getElementById('bkTrackRow'); if(trackRow) trackRow.style.display = type==='flight'?'none':'';
  // 날짜가 필요한 이유를 날짜 칸 곁에서 말한다 — 저장을 누른 뒤에야 알게 되는 숨은 조건이 되지 않게
  const tracking=hotel&&document.getElementById('bkTrack').checked;
  document.getElementById('bkPeriodHint').textContent = tracking? '가격 추적을 켜 두어서 체크인·체크아웃 날짜가 필요해요' : '';
  // 결제 상태 — 예약은 미구분이 없다(잡아 둔 돈). 날짜와 무관하게 항상 고를 수 있다
  const ps=document.getElementById('bkPayState'), none=ps.querySelector('option[value="NONE"]');
  // 예약 분류에 오면 '결제 예정'을 대신 고르는데, 그건 사람이 고른 값이 아니다 — 표시해 두고, 예약이 아닌 분류로 옮기면
  // 거둬 '고르지 않음'으로 되돌린다. 전에는 숙박으로 열린 새 항목을 '기타'로 바꾸면 고르지 않은 유심이 결제 예정으로 저장돼
  // '아직 낼 돈'이 부풀고 예약 찾기에까지 떴다(2026-10-03). 사람이 직접 고른 상태(onchange)는 건드리지 않는다
  none.hidden=booking;
  if(booking&&ps.value==='NONE'){ ps.value='RESERVED'; ps.dataset.auto='1'; }
  else if(!booking&&ps.dataset.auto){ ps.value='NONE'; delete ps.dataset.auto; }
  syncPayDate('bk');
  syncBookingConds();
}
// 접힌 조건 묶음의 머리 한 줄 — 지금 값을 말한다(2026-10-04). 조건이 비어 있으면 무엇을 하는 칸인지 말한다
function syncBookingConds(){
  const v=(id)=>document.getElementById(id).value, txt=(id)=>{ const o=document.getElementById(id); return o.value? o.options[o.selectedIndex].textContent : ''; };
  const hotel=[`성인 ${v('bkAdults')||2}`, `객실 ${v('bkRooms')||1}`, v('bkRoom').trim(), v('bkBreakfast')===''? '' : txt('bkBreakfast')].filter(Boolean);
  document.getElementById('bkHotelCondSummary').textContent='· '+hotel.join(' · ');
  const car=['bkCarClass','bkCarTrans','bkCarMileage','bkCarIns'].map(txt).filter(Boolean);
  document.getElementById('bkCarCondSummary').textContent= car.length? '· '+car.join(' · ') : '· 적지 않음 — 같은 조건의 시세만 확정 절약으로 쳐요';
  const rf=v('bkFreeCancel'), until=v('bkFreeUntil'), fee=v('bkFee').trim();
  const cancel=[rf==='1'? (until? `무료 취소 ${mdLabel(until)}까지` : '무료 취소 가능') : rf==='0'? '무료 취소 불가' : '', fee&&fee!=='0'? `수수료 ${fee}` : ''].filter(Boolean);
  document.getElementById('bkCancelSummary').textContent= cancel.length? '· '+cancel.join(' · ') : '· 모름';
}
['bkAdults','bkRooms','bkRoom','bkBreakfast','bkCarClass','bkCarTrans','bkCarMileage','bkCarIns','bkFreeCancel','bkFreeUntil','bkFee'].forEach(id=>{
  const el=document.getElementById(id); el.addEventListener('input',syncBookingConds); el.addEventListener('change',syncBookingConds);
});
// 결제는 상태가 먼저고 날짜는 그 상태의 선택 칸이다(2026-10-04) — 고르지 않았으면 날짜 칸이 없고, 이름이 상태를 따른다
// ('결제일' / '결제 예정일'). 예약 편집기(bk)와 장소 비용 창(cost)이 같이 쓴다. 날짜는 상태를 바꾸지 않는다(#336).
function syncPayDate(prefix){
  const st=document.getElementById(prefix+'PayState').value;
  document.getElementById(prefix+'PaidOnWrap').hidden=st==='NONE';
  document.getElementById(prefix+'PaidOnLabel').textContent=st==='PAID'? '결제일 (선택)' : '결제 예정일 (선택)';
  const hint=document.getElementById(prefix+'PayHint');
  if(hint) hint.textContent= st==='PAID'? '이미 낸 돈으로 쳐요' : st==='RESERVED'? '아직 낼 돈으로 쳐요 — 실제로 결제한 뒤 결제 완료로 바꿔 주세요' : '고르면 비용을 이미 낸 돈과 아직 낼 돈으로 나눠 보여요';
}
/** 숙소 이름 칸 아래 한 줄 — 가격 조회가 이 이름을 어떻게 쓰는지. 한글 이름은 조회 때 영문 이름을 찾아 쓴다(enNameForBooking).
 *  전에는 칸 이름이 '예약처 표기와 같게'라고 하면서 일정의 한글 이름을 그대로 채워 두 말이 갈렸다(2026-10-03) */
function updateBkTitleHint(){
  const el=document.getElementById('bkTitleHint'); if(!el) return;
  const title=document.getElementById('bkTitle').value.trim(), b=editingBooking? bookingOf(editingBooking) : null;
  if(bkTypeOf()!=='hotel'||!/[가-힣]/.test(title)){ el.textContent=''; return; }
  el.textContent=(b&&b.enName&&b.title===title)
    ? `가격 조회는 영문 이름 '${b.enName}'${TC_ADAPT.josa(b.enName,'으로','로')} 찾아요 — 엉뚱한 숙소가 잡히면 예약처에 적힌 이름으로 바꿔 주세요`
    : '가격 조회 때 이 이름의 영문 표기를 찾아 써요 — 엉뚱한 숙소가 잡히면 예약처에 적힌 이름으로 바꿔 주세요';
}
document.getElementById('bkTitle').addEventListener('input',updateBkTitleHint);
// ── 항공편 구간 편집 ──
let _flightMoveDay=null;   // 일자 편집의 옛 항공편을 예약으로 옮기는 중 — 예약을 저장하면 그 날의 day.flight를 지운다
function segRowHtml(g,i){
  const v=(k)=>escAttr((g&&g[k])||'');
  return `<div class="segRow">
    <div><label for="bkSegDate${i}">날짜</label><input type="date" id="bkSegDate${i}" class="segDate" value="${v('date')}"></div>
    <div><label for="bkSegCode${i}">편명</label><input type="text" id="bkSegCode${i}" class="segCode" placeholder="예: KE913" value="${v('code')}"></div>
    <div><label for="bkSegDep${i}">출발 공항</label><input type="text" id="bkSegDep${i}" class="segDep" placeholder="예: ICN" value="${v('dep')}"></div>
    <div><label for="bkSegArr${i}">도착 공항</label><input type="text" id="bkSegArr${i}" class="segArr" placeholder="예: MAD" value="${v('arr')}"></div>
    <div><label for="bkSegDepAt${i}">출발 시각</label><input type="text" id="bkSegDepAt${i}" class="segDepAt timeIn" inputmode="numeric" maxlength="5" placeholder="예: 13:10" value="${v('depAt')}"></div>
    <div><label for="bkSegArrAt${i}">도착 시각</label><input type="text" id="bkSegArrAt${i}" class="segArrAt timeIn" inputmode="numeric" maxlength="5" placeholder="예: 19:30" value="${v('arrAt')}"></div>
    <button type="button" class="btn sm segDel" aria-label="이 구간 빼기">빼기</button>
  </div>`;
}
function drawSegments(segs){
  const box=document.getElementById('bkSegments');
  const list=(segs&&segs.length)? segs : [{}];
  box.innerHTML=list.map(segRowHtml).join('');
  box.querySelectorAll('.segDep,.segArr').forEach(el=>el.addEventListener('blur',()=>lookupAirport(el)));
  box.querySelectorAll('.segDel').forEach(btn=>btn.onclick=()=>{
    const rows=[...box.querySelectorAll('.segRow')];
    if(rows.length<=1){ drawSegments([]); return; }   // 마지막 하나는 비우기만
    btn.closest('.segRow').remove();
  });
}
document.getElementById('bkSegAdd').onclick=()=>{
  const cur=readSegments(true).segments, last=cur[cur.length-1];
  if(cur.length>=8){ toast('구간은 8개까지 넣을 수 있어요'); return; }
  drawSegments([...cur, {date:last? last.date : ''}]);
  const rows=document.querySelectorAll('#bkSegments .segRow'); rows[rows.length-1].querySelector('.segCode').focus();
};
/** 화면의 구간 — 내용이 있는데 날짜가 없거나 시각이 틀린 줄은 그 칸을 가리킨다. loose면 검사 없이 지금 값을 그대로 */
function readSegments(loose){
  /** @type {any[]} */ const out=[];
  for(const row of document.querySelectorAll('#bkSegments .segRow')){
    const q=(c)=>row.querySelector(c), g={date:q('.segDate').value, code:q('.segCode').value.trim(), dep:q('.segDep').value.trim(),
      arr:q('.segArr').value.trim(), depAt:normHM(q('.segDepAt').value)||q('.segDepAt').value.trim(), arrAt:normHM(q('.segArrAt').value)||q('.segArrAt').value.trim()};
    const filled=g.code||g.dep||g.arr||g.depAt||g.arrAt;
    if(loose){ out.push(g); continue; }
    if(!filled) continue;
    if(!g.date) return {error:{id:q('.segDate').id, message:'이 구간의 날짜를 넣어 주세요 — 그날 일정에 보여요'}, segments:[]};
    for(const [cls,k] of [['.segDepAt','depAt'],['.segArrAt','arrAt']]) if(g[k]&&!normHM(g[k])) return {error:{id:q(cls).id, message:'시각을 확인해 주세요 — 00:00부터 23:59까지 (예: 13:10)'}, segments:[]};
    const n=normalizeFlightSegment(g); if(n) out.push(n);
  }
  return {error:null, segments:out};
}
window.openBookingModal=(id)=>{
  if(!guardEdit()) return;
  const b=id? bookingOf(id):null, item=(id&&!b)? costItemOf(id):null;
  if(id&&!b&&!item) return;
  editingBooking=b?b.id:null; editingCostItem=item?item.id:null;
  document.getElementById('bkModalTitle').textContent=b?'예약 상세·편집':item?'결제 항목 편집':'결제 항목 추가';
  document.getElementById('bkDelBtn').style.display=(b||item)?'block':'none';
  const sel=document.getElementById('bkType');
  sel.value=b?(BK_TYPE_KIND[b.type]||'STAY'):item?(COST_KIND[item.kind]?item.kind:'OTHER'):'STAY';
  // 이미 저장된 항목은 자기 쪽 안에서만 분류를 바꾼다 — 예약을 식비로 바꾸면 기간·조건·가격 기록이 갈 곳이 없다
  [...sel.options].forEach(o=>{ o.disabled = b? !BK_KIND_TYPE[o.value] : item? !!BK_KIND_TYPE[o.value] : false; });
  fillBkSpotSelect(b);
  fillBkCarSpotSelects(b);
  document.getElementById('bkTitle').value=b?b.title:item?(item.title||''):'';
  document.getElementById('bkProvider').value=(b&&b.provider)||'';
  const amount=b? b.price : item? costAmountOf(item,'amount') : null;
  // 금액이 있는데 통화가 없으면 원화다(저장 규칙). 아직 금액이 없을 때만 이 여행이 쓰는 통화로 연다(2026-10-03 P2-26)
  const curV=(b&&b.cur)||(item&&item.cur)||((amount!=null&&amount>0)? 'KRW' : tripDefaultCurrency(trip()));
  document.getElementById('bkPrice').value=(amount!==null&&amount>0)? fmtMoney(amount,curV) : '';
  document.getElementById('bkCur').value=curV;
  // 금액 없는 숙박 예약인데 연결된 숙소에 금액을 적어 뒀다면 그 값으로 채운다 — 저장하면 예약이 금액의 출처가 된다(2026-10-04)
  if(b&&b.type==='hotel'&&!(+b.price>0)){
    const ls=trip().days.flatMap(d=>d.spots).find(x=>x.bookingId===b.id&&x.cost!=null&&+x.cost>0);
    if(ls){ document.getElementById('bkPrice').value=fmtMoney(ls.cost,ls.cur); document.getElementById('bkCur').value=ls.cur||'KRW'; }
  }
  document.getElementById('bkPayState').value=b? (b.payState==='PAID'?'PAID':'RESERVED') : item? (item.payState==='PAID'||item.payState==='RESERVED'? item.payState:'NONE') : 'NONE';
  delete document.getElementById('bkPayState').dataset.auto;   // 저장된 상태는 앱이 고른 값이 아니다
  document.getElementById('bkPaidOn').value=(b&&b.paidOn)||(item&&item.paidOn)||'';
  document.getElementById('bkScheduledOn').value=(item&&item.scheduledOn)||'';
  document.getElementById('bkStart').value=(b&&b.start)||'';
  document.getElementById('bkEnd').value=(b&&b.end)||'';
  _flightMoveDay=null;
  drawSegments((b&&b.segments)||[]);
  document.getElementById('bkAdults').value=(b&&b.adults)||(b? 2 : Math.min(8,tripPeopleOf(trip())||2));   // 새 예약만 여행 인원으로 시작한다
  document.getElementById('bkRooms').value=(b&&b.rooms)||1;
  document.getElementById('bkRoom').value=(b&&b.roomName)||'';
  document.getElementById('bkBreakfast').value=(b&&b.breakfast===true)?'1':(b&&b.breakfast===false)?'0':'';
  document.getElementById('bkCarPickup').value=(b&&b.carPickup)||'';
  document.getElementById('bkCarPickupCode').value=(b&&b.carPickupCode)||'';
  document.getElementById('bkCarReturn').value=(b&&b.carReturn)||'';
  document.getElementById('bkCarReturnCode').value=(b&&b.carReturnCode)||'';
  document.getElementById('bkCarPickupTime').value=(b&&b.carPickupTime)||'';
  document.getElementById('bkCarReturnTime').value=(b&&b.carReturnTime)||'';
  document.getElementById('bkCarClass').value=(b&&b.carClass)||'';
  document.getElementById('bkCarTrans').value=(b&&b.transmission)||'';
  document.getElementById('bkCarMileage').value=(b&&b.mileage)||'';
  document.getElementById('bkCarIns').value=(b&&b.insurance)||'';
  // 무료 취소는 세 갈래다 — 모름 / 가능 / 불가. 전에는 체크박스라 건드리지 않은 예약이 전부 '무료 취소 안 됨'으로 저장됐다(2026-10-03).
  // 이미 저장된 true/false는 그대로 읽고, 적지 않은 예약(구버전: 기한만 있으면 가능)은 normalizeBooking과 같은 규칙이다
  const refundable=refundableOf(b);   // 표시 없는 옛 false는 '모름'으로 연다
  document.getElementById('bkFreeCancel').value=refundable===true?'1':refundable===false?'0':'';
  // 예약번호 — iOS(TripBooking.confirmation)와 같은 키. 가져온 예약의 옛 키(confirmationNumber·code)도 읽는다
  document.getElementById('bkConfirmation').value=(b&&[b.confirmation,b.confirmationNumber,b.code].find(v=>typeof v==='string'&&v.trim()))||'';
  document.getElementById('bkFreeUntil').value=(b&&b.freeCancelUntil)||'';
  document.getElementById('bkFee').value=(b&&b.cancelFee)?fmtMoney(b.cancelFee,b.cur):'';
  document.getElementById('bkUrl').value=(b&&b.url)||'';
  // 새 항목은 추적을 끈 채로 시작한다 — 켜 두면 숙박의 날짜가 숨은 필수값이 됐다(2026-09-27 UX 검토).
  // 숙소 카드의 '가격 추적 시작'처럼 추적하려고 연 경우만 그쪽에서 켠다(startHotelTracking)
  document.getElementById('bkTrack').checked=b? (b.type!=='flight'&&b.track!==false) : false;
  toggleBkFields();
  // 조건 묶음은 접혀서 시작한다 — 취소 조건만 적힌 게 있으면 편다(머리 줄이 지금 값을 말한다)
  document.getElementById('bkHotelCond').open=false; document.getElementById('bkCarCond').open=false;
  document.getElementById('bkCancelCond').open=!!(document.getElementById('bkFreeCancel').value||(b&&b.cancelFee));
  renderBookingStatusBox(b);
  // 사진은 여기서 붙이지도 떼지도 못한다 — 문서에는 보관함 식별자만 있고 브라우저는 그것을 열 수 없다
  { const note=photoNote(photoCount(b||item)), el=document.getElementById('bkPhotos');
    el.textContent=note? `📎 ${note}` : ''; el.style.display=note?'block':'none'; }
  document.getElementById('bookingModalBg').classList.add('show');
};
// 현재가·판매처 비교·매칭 후보·가격 기록 — 편집 중인 기존 예약에만 표시
function renderBookingStatusBox(b){
  const box=document.getElementById('bkStatus');
  if(!b){ box.innerHTML=''; return; }
  if(b.type==='flight'){ box.innerHTML=''; return; }   // 항공은 가격을 추적하지 않는다 — 추적 표시 자체를 두지 않는다
  const rec=priceStore[b.id]||{obs:[],offers:[]}, st=hotelStateOf(b), CFG=TC_PRICE.PRICE_CFG;
  const missing=!b.start||!b.end;
  // 자동 조회가 연결되지 않았으면 '다시 검색'은 서버 오류만 내고 화면은 그대로다 — 누를 것을 두지 않는다(2026-10-03)
  const unconnected=!!(st&&st.state==='ERROR'&&st.err&&st.err.code==='AUTH_REQUIRED');
  let head='';
  if(missing) head=`<div class="pxState pxWatch">체크인·체크아웃 날짜를 입력하면 가격 추적을 시작해요</div>`;
  else if(b.start&&b.start<todayISO()) head=`<div class="pxState pxOff">체크인이 지나 가격 추적을 마쳤어요</div>`;
  else if(b.track===false) head=`<div class="pxState pxOff">가격 추적이 꺼져 있어요 — 켜면 시세를 계속 확인해요</div>`;
  else if(st&&st.state==='SAVING_AVAILABLE'){
    const o=st.confirmed.offer, eff=TC_PRICE.offerPrice(o), link=safeUrl(o.link||'');
    head=`<div class="pxState pxSave">재예약 시 약 ${costLabel(st.confirmed.saving,b.cur)} 절약 — ${esc(o.seller)} <span class="pxQ pxQok">${o.verified?'✓ 동일 조건 · 판매처 확인됨':'조건상 동일해 보임 · 판매처 검증 필요'}</span></div>
      <div class="hint">현재 예약 ${costLabel(b.price,b.cur)} → ${esc(o.seller)} ${costLabel(eff,b.cur)}${st.fee?` · 취소 수수료 ${costLabel(st.fee,b.cur)} 반영`:''} — 재예약·기존 예약 취소는 직접 결정하세요</div>
      <div class="pxActions">${link?`<a class="btn" href="${escAttr(link)}" target="_blank" rel="noopener">판매처에서 확인 ↗</a>`:''}<button type="button" class="btn" id="bkRebooked">재예약했어요</button></div>`;
  }
  else if(st&&st.state==='CHEAPER_UNVERIFIED'){
    const o=st.potential.offer, link=safeUrl(o.link||'');
    head=`<div class="pxState pxWarnT">조건 확인 필요 — ${esc(o.seller)}에서 최대 ${costLabel(st.potential.delta,b.cur)} 싼 옵션이 있어요</div>
      <div class="hint">현재 예약과 일부 조건이 다르거나 확인되지 않았어요 — 확정 절약으로 계산하지 않아요. 아래 비교에서 조건을 확인하세요.</div>
      ${link?`<div class="pxActions"><a class="btn" href="${escAttr(link)}" target="_blank" rel="noopener">판매처에서 확인 ↗</a></div>`:''}`;
  }
  else if(st&&st.state==='GOOD_PRICE') head=`<div class="pxState pxGood">좋은 가격 — 지금 예약을 유지해도 좋아요</div><div class="hint">현재 시세가 관측된 가격 중 최저 수준이에요</div>`;
  else if(st&&st.state==='ERROR'&&b.type==='car'&&st.err&&st.err.code==='AUTH_REQUIRED'){
    head=`<div class="pxState pxWatch">자동 조회 미연결 — 렌터카 가격을 자동으로 조회하는 기능이 아직 연결되지 않았어요</div>
      <div class="hint">아래에서 <b>현재 예약처 가격을 직접 기록</b>하면 최저가 비교·절약 판단은 자동으로 동작해요</div>`;
  }
  else if(st&&st.state==='ERROR'){ const ec=(st.err&&st.err.code)||'PROVIDER_ERROR';
    const ed=(st.err&&st.err.detail)?` <span class="opt">· ${esc(String(st.err.detail).slice(0,120))}</span>`:'';
    head=`<div class="pxState pxWarnT">확인 실패 — 현재 가격을 확인하지 못했어요</div><div class="hint">${esc(PX_ERR_MSG[ec]||'')} <span class="opt">(${esc(ec)})</span>${ed}</div>`; }
  else head=`<div class="pxState pxWatch">가격 추적 중 — 아직 의미 있는 하락이 없어요</div>`;
  // P0-1: 시세는 1실 기준 — 다객실 예약은 기준이 달라 확정·잠재 절약 판단에서 제외한다 (임의 곱셈 추정 금지)
  if(b.type==='hotel' && !missing && b.track!==false && (b.rooms||1)>1)
    head+=`<div class="hint"><b>1객실 기준</b> 시세만 확인 가능해요 — 현재 예약은 ${b.rooms}객실이에요. 기준이 달라 자동 절약 판단에는 쓰지 않아요</div>`;
  // 매칭 후보 — 낮은 신뢰도는 자동 확정하지 않고 사용자가 고른다 (§22)
  const cand=(rec.err&&rec.err.code==='UNMATCHED'&&rec.candidates&&rec.candidates.length)?
    `<label>호텔 자동 매칭이 확실하지 않아요 — 맞는 호텔을 선택해주세요</label><div class="pxHist">`+rec.candidates.map((c,i)=>
      `<div><span>${esc(c.name)}</span><button type="button" class="btn sm pxPick" data-i="${i}">이 호텔이에요</button></div>`).join('')+`</div>` : '';
  // 판매처별 가격 비교 — 신뢰도(✓ 동일 조건 / 조건 확인 필요)를 반드시 구분 표시 (§16·21)
  const qLabel=o=>{ const q=o.quality||TC_PRICE.matchQuality(b,o);
    if(q==='EXACT'||q==='EQUIVALENT')
      return TC_PRICE.verificationStatus(o)==='VERIFIED'
        ? `<span class="pxQ pxQok">✓ 동일 조건 · 판매처 확인됨</span>`
        : `<span class="pxQ pxQok">조건 일치로 보임 · 검증 필요</span>`;
    if(q==='UNSUPPORTED_BASIS') return `<span class="pxQ pxQask">1실 기준 · 참고용</span>`;
    return q==='SIMILAR'? `<span class="pxQ pxQask">조건 확인 필요</span>` : `<span class="pxQ">비교 불가</span>`; };
  const offersHtml=(rec.offers||[]).slice(0,6).map(o=>{
    const link=safeUrl(o.link||'');
    const carMeta=(b.type==='car')?[o.vehicleName||o.vehicleClass,o.transmission,o.mileage,o.insurance].filter(Boolean).join(' · '):'';
    return `<div><span>${esc(o.seller)}${o.roomName?` <span class="opt">${esc(o.roomName)}</span>`:''}${carMeta?` <span class="opt">${esc(carMeta)}</span>`:''}</span>
      <span class="pxOfferR"><b>${costLabel(TC_PRICE.offerPrice(o),b.cur)}</b> ${qLabel(o)}${link?` <a href="${escAttr(link)}" target="_blank" rel="noopener" title="판매처에서 확인">↗</a>`:''}</span></div>`;
  }).join('');
  // 마지막 확인 시각 — 오래됨·실패를 그대로 알린다 (§33·36)
  let checkedLine='';
  if(rec.at){
    const ageH=(Date.now()-Date.parse(rec.at))/3600e3;
    checkedLine=`<div class="hint">마지막 가격 확인 ${fmtDT(rec.at)}${ageH>CFG.staleNoticeHours?' — <b>가격 정보가 오래됐어요</b>':''}${rec.err?` · 최근 재확인 실패 — 마지막 성공 조회 기준으로 표시 중`:''}</div>`;
  } else if(rec.err&&rec.err.code!=='UNMATCHED') checkedLine=`<div class="hint">아직 성공한 가격 조회가 없어요 (${fmtDT(rec.err.at)} 시도)</div>`;
  const hist=(rec.obs||[]).slice(-8).reverse().map(o=>
    `<div><span>${esc(String(o.at||'').slice(5,10).replace('-','/'))} · ${esc(o.seller||o.provider||'')}${o.quality==='UNSUPPORTED_BASIS'?' <span class="pxQ pxQask">1실 기준</span>':(o.quality&&o.quality!=='EXACT'&&o.quality!=='EQUIVALENT')?' <span class="pxQ pxQask">미확정</span>':''}</span><b>${costLabel(o.price,o.cur)}</b></div>`).join('');
  box.innerHTML=`${head}
    ${b.freeCancelUntil?`<div class="hint">무료 취소 ${esc(b.freeCancelUntil)}까지${todayISO()<=b.freeCancelUntil?'':' — 기한이 지나 취소 수수료가 적용돼요'}</div>`:''}
    ${cand}
    ${offersHtml?`<label>💱 판매처별 가격 비교</label><div class="pxHist pxOffers">${offersHtml}</div>`:''}
    ${checkedLine}
    ${hist?`<label>📈 가격 기록 (하루 1점, 최근 ${Math.min((rec.obs||[]).length,8)}회)</label><div class="pxHist">${hist}</div>`:''}
    ${(b.type==='car'&&b.track!==false&&!missing)?(()=>{
      const bu=safeUrl(b.url||'');
      const lastManual=(rec.obs||[]).filter(o=>o.manual).pop();
      const staleDays=lastManual? Math.floor((Date.now()-Date.parse(lastManual.at))/86400e3) : null;
      return `<label>현재 예약처 가격 다시 확인 <span class="hint" style="margin:0">— 자동 조회가 안 되는 예약처(직판 사이트 등)는 직접 확인해 기록</span></label>
      ${staleDays!=null&&staleDays>=7?`<div class="hint">⏰ ${esc(b.provider||'예약처')} 가격을 확인한 지 ${staleDays}일이 지났어요</div>`:''}
      <div class="pxActions" style="align-items:center">${bu?`<a class="btn" href="${escAttr(bu)}" target="_blank" rel="noopener">예약 사이트 열기 ↗</a>`:''}
        <input type="text" id="bkManualPrice" inputmode="decimal" placeholder="확인한 총액" style="width:110px">
        <button type="button" class="btn" id="bkManualSave">가격 기록</button></div>`;
    })():''}
    ${(b.track!==false&&!missing&&!unconnected)?`<button type="button" class="btn sm" id="bkCheckNow" style="margin-top:8px">🔄 ${b.type==='car'?'시장 가격 다시 검색':'현재 가격 다시 확인'}</button>`:''}
    ${b.type==='hotel'?'<div class="hint" id="bkSourceLine"></div>':''}`;
  // 호텔 공급자 상태는 호텔에만 — 렌터카 상세에 호텔 공급자 줄이 붙어 있었다(렌터카의 연결 상태는 위 머리글이 말한다)
  if(b.type==='hotel') loadPxHealth().then(h=>{ try{ const el=document.getElementById('bkSourceLine'); if(el) el.innerHTML=pxSourceLineHtml(h); }catch(e){} });
  const ms=document.getElementById('bkManualSave');
  if(ms) ms.onclick=()=>{
    const v=parseManualPrice(document.getElementById('bkManualPrice').value||'', b.cur||'KRW');
    if(!(v>0)) return fieldError('bkManualPrice','확인한 가격을 확인해 주세요 — 원·엔은 정수, 달러·유로·위안은 소수 둘째 자리까지');
    recordCarManualPrice(b.id, v);
    toast('가격을 기록했어요 — 예약가와 비교해 판단해요');
    renderBookingStatusBox(bookingOf(b.id)); render();
  };
  const btn=document.getElementById('bkCheckNow');
  if(btn) btn.onclick=async()=>{
    btn.disabled=true; btn.textContent='확인 중…';
    const r=await checkBookingPrice(b.id,{force:true});
    if(r&&r.cooldown) toast(`조금 전에 이미 확인했어요 — ${CFG.cooldownMin}분에 한 번만 조회해요 (저장된 최신 값 표시 중)`,'#4f4740');
    renderBookingStatusBox(bookingOf(b.id)); render();
  };
  const reb=document.getElementById('bkRebooked');
  if(reb&&st&&st.confirmed) reb.onclick=()=>{
    const o=st.confirmed.offer, eff=TC_PRICE.offerPrice(o);
    if(!confirm(`${o.seller}에서 ${costLabel(eff,b.cur)}${TC_ADAPT.josa(costLabel(eff,b.cur),'으로','로')} 재예약을 완료하셨나요?\n예약가를 갱신하고 절약액을 기록해요. (기존 예약 취소는 직접 확인하세요)`)) return;
    commit(()=>{ b.saved=(b.saved||0)+Math.max(0,b.price-eff); b.price=eff; b.provider=o.seller; b.updatedAt=new Date().toISOString(); });
    const rec2=recOf(b.id); delete rec2.alert; savePrices();
    renderBookingStatusBox(bookingOf(b.id));
    if(document.getElementById('bookingListBg').classList.contains('show')) renderBookingList();
    toast('재예약을 기록했어요 — 새 가격을 기준으로 계속 추적해요 🎉');
  };
  box.querySelectorAll('.pxPick').forEach(el=>el.onclick=async()=>{
    const c=(rec.candidates||[])[+el.dataset.i]; if(!c||!c.token) return;
    commit(()=>{ b.ptoken=c.token; });
    delete rec.err; delete rec.candidates; savePrices();
    el.disabled=true; el.textContent='확인 중…';
    await checkBookingPrice(b.id,{force:true});
    renderBookingStatusBox(bookingOf(b.id)); render();
  });
}
document.getElementById('bkType').onchange=toggleBkFields;
document.getElementById('bkFreeCancel').onchange=toggleBkFields;
document.getElementById('bkTrack').onchange=toggleBkFields;
document.getElementById('bkPayState').onchange=e=>{ delete e.target.dataset.auto; toggleBkFields(); };   // 사람이 고른 상태 — 분류를 바꿔도 그대로 둔다
document.getElementById('bkPaidOn').oninput=toggleBkFields;
document.getElementById('bkPaidOn').onchange=toggleBkFields;
// 숙소 연결 선택 → 새 예약이면 이름·기간·인원·통화 프리필 (기존 예약의 연결 변경은 값 유지)
document.getElementById('bkSpot').onchange=()=>{
  if(editingBooking) return;
  const o=bkStayOptions()[+document.getElementById('bkSpot').value];
  if(!o) return;
  const t=document.getElementById('bkTitle'); if(!t.value.trim()){ t.value=o.s.name; updateBkTitleHint(); }
  const iso=isoDateOf(o.di);
  if(iso){
    const st=document.getElementById('bkStart'); if(!st.value) st.value=iso;
    const en=document.getElementById('bkEnd');
    if(!en.value){ const d=new Date(iso+'T00:00:00'); d.setDate(d.getDate()+stayNights(o.s)); en.value=toISO(d); }
  }
  if(o.s.cur) document.getElementById('bkCur').value=o.s.cur;
  if(o.s.cost&&!document.getElementById('bkPrice').value) document.getElementById('bkPrice').value=fmtMoney(o.s.cost,o.s.cur);
};
// 금액 칸: 치는 동안에는 **고치지 않는다**(숫자·점·쉼표만 남긴다). 예전에는 치는 즉시 숫자 외를 지우고
// 천 단위로 다시 써서 EUR 12.50이 1,250이 됐다(2026-09-27 UX 검토). 서식은 칸을 떠날 때,
// 그 통화의 규칙(`parseCostAmount`)을 지날 때만 입힌다 — 못 지나면 친 그대로 두고 칸에 표시한다.
['bkPrice','bkFee'].forEach(id=>{
  const el=document.getElementById(id);
  el.addEventListener('input',function(){ const v=this.value.replace(/[^\d.,]/g,''); if(v!==this.value) this.value=v; this.removeAttribute('aria-invalid'); });
  el.addEventListener('blur',function(){ formatMoneyField(this); });
});
function formatMoneyField(el){
  const raw=el.value.trim(); if(!raw){ el.removeAttribute('aria-invalid'); return; }
  const cur=document.getElementById('bkCur').value;
  const plain=raw.replace(/,/g,'');
  const amount=/^\d+(\.\d{1,2})?$/.test(plain)? parseCostAmount(plain,cur) : null;
  if(amount===null){ el.setAttribute('aria-invalid','true'); return; }
  el.removeAttribute('aria-invalid'); el.value=fmtMoney(amount,cur);
}
document.getElementById('bkCur').addEventListener('change',()=>{ ['bkPrice','bkFee'].forEach(id=>formatMoneyField(document.getElementById(id))); });
document.getElementById('bkCancel').onclick=()=>document.getElementById('bookingModalBg').classList.remove('show');
// 예약이 아닌 결제 항목(보험·유심·입장권…) — 여행 단위 비용(trip.costItems)에 저장한다. 하루 추가 비용과 같은 모양
function saveCostItem(kind){
  const title=document.getElementById('bkTitle').value.trim();
  const cur=document.getElementById('bkCur').value;
  const amount=parseCostAmount(document.getElementById('bkPrice').value, cur);
  if(!title) return fieldError('bkTitle','항목 이름을 입력해 주세요');
  if(amount===null) return fieldError('bkPrice','금액을 확인해 주세요 — 원·엔은 정수, 달러·유로·위안은 소수 둘째 자리까지');
  const paidOn=document.getElementById('bkPaidOn').value, ps=document.getElementById('bkPayState').value;
  const scheduledOn=document.getElementById('bkScheduledOn').value;
  if(scheduledOn&&!trip().days.some((_,di)=>isoDateOf(di)===scheduledOn)) return fieldError('bkScheduledOn','여행 일정에 있는 날짜를 골라 주세요');
  const isNew=!editingCostItem;
  commit(()=>{
    const list=trip().costItems=trip().costItems||[];
    const item=isNew? {id:uid()} : list.find(x=>x.id===editingCostItem);
    if(!item) return;
    item.title=title; item.kind=kind; item.amount=amount; item.costBasis='TOTAL';
    if(cur!=='KRW') item.cur=cur; else delete item.cur;
    if(paidOn) item.paidOn=paidOn; else delete item.paidOn;
    if(scheduledOn) item.scheduledOn=scheduledOn; else delete item.scheduledOn;
    if(ps==='PAID'||ps==='RESERVED') item.payState=ps; else delete item.payState;
    if(isNew) list.push(item);
  });
  document.getElementById('bookingModalBg').classList.remove('show');
  refreshPaymentLists();
  toast(isNew?'결제 항목을 저장했어요':'결제 항목을 고쳤어요');
}
document.getElementById('bkSave').onclick=()=>{
  const type=bkTypeOf();
  if(!type){ saveCostItem(document.getElementById('bkType').value); return; }
  const title=document.getElementById('bkTitle').value.trim();
  const curV=document.getElementById('bkCur').value;
  const priceText=document.getElementById('bkPrice').value.trim();
  // 항공은 금액을 몰라도 편명·시각만 적어 둘 수 있다(금액 미정) — 일자 편집의 옛 항공편을 옮길 때 금액이 없는 일이 흔하다
  const price=(type==='flight'&&!priceText)? null : parseCostAmount(priceText, curV);
  if(!title) return fieldError('bkTitle','예약 이름을 입력해 주세요');
  if(price!==null&&price<=0 || price===null&&type!=='flight') return fieldError('bkPrice','예약 가격을 입력해 주세요 — 원·엔은 정수, 달러·유로·위안은 소수 둘째 자리까지');
  const segRead=type==='flight'? readSegments() : {error:null,segments:[]};
  if(segRead.error) return fieldError(segRead.error.id, segRead.error.message);
  const segs=segRead.segments;
  let sv=document.getElementById('bkStart').value, ev=document.getElementById('bkEnd').value;
  if(type==='flight'){   // 항공의 기간은 구간이 정한다 — 구간이 없으면 저장된 기간을 그대로 둔다
    const dates=segs.map(g=>g.date).sort();
    const prev=editingBooking? bookingOf(editingBooking) : null;
    sv=dates[0]||(prev&&prev.start)||''; ev=dates[dates.length-1]||(prev&&prev.end)||'';
  }
  if(type==='hotel'&&document.getElementById('bkTrack').checked&&(!sv||!ev)) return fieldError(sv?'bkEnd':'bkStart','가격 추적에는 체크인·체크아웃 날짜가 필요해요');
  if(sv&&ev){
    if(type==='car'){
      // 당일 대여는 정상이다 — 같은 날이면 시각이 앞뒤를 가른다 (시세 조회도 pickupAt<returnAt만 본다)
      if(sv>ev) return fieldError('bkEnd','반납일이 픽업일보다 앞설 수 없어요');
      if(sv===ev){
        const HM=/^([01]?\d|2[0-3]):[0-5]\d$/;
        const pt=document.getElementById('bkCarPickupTime').value.trim(), rt=document.getElementById('bkCarReturnTime').value.trim();
        if(!HM.test(pt)||!HM.test(rt)||parseHM(pt)>=parseHM(rt))
          return fieldError(HM.test(pt)?'bkCarReturnTime':'bkCarPickupTime','당일 대여는 픽업 시각과 그보다 늦은 반납 시각이 필요해요');
      }
    }
    else if(type==='hotel'&&sv>=ev) return fieldError('bkEnd','체크아웃은 체크인보다 뒤여야 해요');   // 역순·같은 날이면 시세 조회가 거부된다(항공은 구간이 기간을 정한다 — 하루짜리가 정상)
  }
  const isNew=!editingBooking;
  const b=isNew? {id:uid(), createdAt:new Date().toISOString()} : bookingOf(editingBooking);
  if(!b) return;
  // 취소 수수료도 예약 가격과 같은 통화 규칙으로 읽는다 — 숫자만 뽑으면 12.50이 1250이 된다.
  const feeText=document.getElementById('bkFee').value.trim();
  const fee=feeText? parseCostAmount(feeText, document.getElementById('bkCur').value) : null;
  if(feeText&&fee===null) return fieldError('bkFee','취소 수수료를 확인해 주세요 — 원·엔은 정수, 달러·유로·위안은 소수 둘째 자리까지');
  const paidOn=document.getElementById('bkPaidOn').value;
  const identityChanged = b.start!==(sv||undefined)||b.end!==(ev||undefined)||b.title!==title;
  commit(()=>{
    b.type=type;
    b.title=title;
    b.provider=document.getElementById('bkProvider').value.trim();
    b.url=document.getElementById('bkUrl').value.trim();
    b.price=price;
    if(curV&&curV!=='KRW') b.cur=curV; else delete b.cur;   // KRW는 기본값이라 생략 (스팟 cur와 동일 규칙)
    if(type==='flight'&&segs.length) b.segments=segs; else delete b.segments;
    // 일자 편집의 옛 항공편을 옮겼으면 그 날의 day.flight를 지운다 — 같은 편이 두 곳에 남지 않게(같은 저장, 같은 실행취소)
    if(type==='flight'&&_flightMoveDay!=null&&trip().days[_flightMoveDay]) delete trip().days[_flightMoveDay].flight;
    if(paidOn) b.paidOn=paidOn; else delete b.paidOn;
    if(document.getElementById('bkPayState').value==='PAID') b.payState='PAID'; else delete b.payState;
    if(sv) b.start=sv; else delete b.start;
    if(ev) b.end=ev; else delete b.end;
    if(type==='hotel'){
      b.adults=Math.min(8,Math.max(1,parseInt(document.getElementById('bkAdults').value)||2));
      b.rooms=Math.min(4,Math.max(1,parseInt(document.getElementById('bkRooms').value)||1));
      const rn=document.getElementById('bkRoom').value.trim();
      if(rn) b.roomName=rn; else delete b.roomName;
      const bf=document.getElementById('bkBreakfast').value;
      if(bf==='1') b.breakfast=true; else if(bf==='0') b.breakfast=false; else delete b.breakfast;
    }
    if(type==='car'){
      const cv=(/**@type {string}*/id)=>document.getElementById(id).value.trim();
      const put=(/**@type {string}*/k,/**@type {string}*/v)=>{ if(v) (/**@type {any}*/(b))[k]=v; else delete (/**@type {any}*/(b))[k]; };
      put('carPickup',cv('bkCarPickup')); put('carPickupCode',cv('bkCarPickupCode').toUpperCase());
      put('carReturn',cv('bkCarReturn')); put('carReturnCode',cv('bkCarReturnCode').toUpperCase());
      put('carPickupTime',cv('bkCarPickupTime')); put('carReturnTime',cv('bkCarReturnTime'));
      put('carClass',document.getElementById('bkCarClass').value);
      put('transmission',document.getElementById('bkCarTrans').value);
      put('mileage',document.getElementById('bkCarMileage').value);
      put('insurance',document.getElementById('bkCarIns').value);
    }
    // 조건 매칭·수수료 계산의 기준. 모르면 저장하지 않는다 — price.js가 '모름'으로 비교에서 뺀다
    const rf=document.getElementById('bkFreeCancel').value;
    // 가능·불가는 사람이 고른 표시(refundableSet)와 함께 — 그래야 '모름'으로 남은 옛 false와 갈린다(refundableOf)
    if(rf==='1'||rf==='0'){ b.refundable=rf==='1'; b.refundableSet=true; } else { delete b.refundable; delete b.refundableSet; }
    const fu=b.refundable===true && document.getElementById('bkFreeUntil').value;
    if(fu) b.freeCancelUntil=fu; else delete b.freeCancelUntil;
    if(!isNaN(fee)&&fee>0) b.cancelFee=fee; else delete b.cancelFee;
    // 예약번호는 iOS와 같은 하나의 키로 저장한다 — 옛 키가 남아 있으면 앱이 그쪽을 먼저 읽지 않게 지운다
    const conf=document.getElementById('bkConfirmation').value.trim();
    if(conf) b.confirmation=conf; else delete b.confirmation;
    delete b.confirmationNumber; delete b.code;
    b.track=type!=='flight'&&document.getElementById('bkTrack').checked;   // 항공은 추적하지 않는다
    b.updatedAt=new Date().toISOString();
    if(identityChanged) delete b.ptoken;   // 이름·기간이 바뀌면 property 매핑을 다시 찾는다
    if(isNew) (trip().bookings=trip().bookings||[]).push(b);
    // 숙소 연결: 이 예약을 가리키던 이전 연결을 풀고 새로 연결 (호텔이 아니면 연결 없음)
    trip().days.forEach(d=>d.spots.forEach(s=>{ if(s.bookingId===b.id) delete s.bookingId;
      if(s.carPickupId===b.id) delete s.carPickupId; if(s.carReturnId===b.id) delete s.carReturnId; }));
    const o=bkStayOptions()[+document.getElementById('bkSpot').value];
    if(o&&b.type==='hotel') o.s.bookingId=b.id;
    // 렌터카 픽업·반납 지점 연결 — 연결된 장소 행에 붙여 도착 순서와 어긋나지 않게 한다
    if(b.type==='car'){
      const link=(/**@type {string}*/selId, /**@type {string}*/field)=>{
        const v=document.getElementById(selId).value; if(!v) return;
        const p=v.split('.'), sp=(trip().days[+p[0]]||{spots:[]}).spots[+p[1]];
        if(sp) sp[field]=b.id;
      };
      link('bkCarPickupSpot','carPickupId'); link('bkCarReturnSpot','carReturnId');
    }
  });
  document.getElementById('bookingModalBg').classList.remove('show');
  refreshPaymentLists();
  toast(b.track&&b.type==='hotel'?'예약을 저장했어요 — 가격 추적을 시작해요':'예약을 저장했어요');
  if(b.track) checkBookingPrice(b.id,{force:true}).then(r=>{
    if(!r||!r.ok) return;
    render();
    if(document.getElementById('bookingListBg').classList.contains('show')) renderBookingList();
  });
};
// 선택한 원본을 고정해 둔다 — 삭제창이 열린 사이 바뀐 문서에는 적용하지 않는다.
function confirmCostDelete(title,allowsSource,onDelete){
  const dialog=document.getElementById('costDeleteDialog');
  // 묻는 말로 — 그리고 체크박스가 없을 때는 그 체크박스를 가리키는 문장을 쓰지 않는다(2026-10-03 — 숨긴 칸을 '선택하지 않으면'이라 했다)
  document.getElementById('costDeleteTitle').textContent=`${title} 비용을 지울까요?`;
  document.getElementById('costDeleteSource').checked=false;
  document.getElementById('costDeleteSourceRow').hidden=!allowsSource;
  document.getElementById('costDeleteNote').textContent=allowsSource
    ? '선택하지 않으면 비용 정보만 지워요. 함께 삭제해도 실제 예약은 취소되지 않아요.'
    : '이 항목의 금액·결제 정보가 목록에서 사라져요. 지운 뒤 알림의 실행취소로 되돌릴 수 있어요.';
  document.getElementById('costDeleteConfirm').onclick=()=>{
    if(!guardEdit()) return;
    if(onDelete(document.getElementById('costDeleteSource').checked)!==false) dialog.close();
  };
  dialog.showModal();
}
document.getElementById('costDeleteCancel').onclick=()=>document.getElementById('costDeleteDialog').close();
document.getElementById('bkDelBtn').onclick=()=>{
  if(!guardEdit()) return;
  const item=costItemOf(editingCostItem), b=bookingOf(editingBooking);
  if(!item&&!b) return;
  const before=JSON.stringify(trip());
  confirmCostDelete((item||b).title,!!b,includingSource=>{
    if(JSON.stringify(trip())!==before){ toast('여행이 변경됐어요. 최신 항목을 다시 열어 주세요.'); return false; }
    const snap=snapshot();
    commit(()=>{
      if(item){ trip().costItems=(trip().costItems||[]).filter(x=>x.id!==item.id); if(!trip().costItems.length) delete trip().costItems; }
      else deleteBookingCost(trip(),b.id,includingSource);
    });
    if(b){ delete priceStore[b.id]; savePrices(); }
    document.getElementById('bookingModalBg').classList.remove('show');
    refreshPaymentLists();
    toast(includingSource?'일정의 장소·예약도 지웠어요':'비용 정보를 지웠어요','#4f4740',{fn:()=>undoWith(snap)});
  });
};

// ── 장소 비용 — 장소 편집기에서만 연다(2026-10-04) ──
// 전에는 장소 편집기(금액·통화 2칸)와 '예약 결제 금액' 목록 안의 '장소 비용 입력' 창(8칸)이 같은 spot.cost를 다른 칸으로 받았다.
// 이제 장소 편집기는 요약 한 줄이고 누르면 이 창이 열린다. 고친 값은 초안(_spotCostDraft)에 두고, 장소를 저장할 때 함께 들어간다 —
// 장소를 취소하면 비용도 취소다. 숙박 예약과 연결된 숙소는 예약 금액이 유일한 출처라 이 창 대신 예약을 연다(spotPaidByBooking).
const SPOT_COST_KEYS=['cost','cur','costKind','costBasis','costPeople','costPartial','payState','paidOn'];
/** 장소 편집기가 값을 정하는 칸 — 저장할 때 이것만 폼에서 오고 나머지는 원래 장소에서 물려준다(spotSave) */
const SPOT_FORM_KEYS=new Set(['name','city','desc','stay','nights','at','legMode','stayMin','bookAt','bookUrl','placeId','kakaoId','cat','who','admission','hours','lat','lng','must','opt',...SPOT_COST_KEYS]);
let _spotCostDraft={};
/** 이 창이 지금 고치는 것 — 장소 편집기의 비용(초안) 또는 하루 추가 비용(day.costItems의 한 항목, 바로 저장) */
let _costTarget={kind:'spot'};
function spotCostDraftFrom(s){ const d={}; SPOT_COST_KEYS.forEach(k=>{ if(s&&s[k]!=null) d[k]=s[k]; }); return d; }
/** 편집 중인 장소가 연결된 숙박 예약 — 새 장소는 연결이 없다 */
function editingSpotBooking(){
  const sp=(editing&&editing.si>=0)? (trip().days[editing.di]||{spots:[]}).spots[editing.si] : null;
  return sp? spotPaidByBooking(sp, tripBookings()) : null;
}
/** 예약 기간의 박 수 한 마디 — '3박 (10/25–10/28)'. 기간을 모르면 빈 문자열 */
function lodgingNightsText(b){
  if(!b||!b.start||!b.end||b.end<=b.start) return '';
  const n=Math.round((Date.parse(b.end+'T00:00:00Z')-Date.parse(b.start+'T00:00:00Z'))/86400000);
  const md=(iso)=>`${+iso.slice(5,7)}/${+iso.slice(8,10)}`;   // 한 줄 요약이라 요일은 뺀다
  return `${n}박 (${md(b.start)}–${md(b.end)})`;
}
function renderSpotCostSummary(){
  const btn=document.getElementById('spotCostBtn'), hint=document.getElementById('costKrwHint'); if(!btn) return;
  const b=editingSpotBooking(), d=_spotCostDraft;
  const fare=!b&&transportFareKind(d.costKind||costCategoryOf({cat:document.getElementById('spotCat').value||undefined,
    stay:document.getElementById('spotStay').checked}));
  document.getElementById('spotCostLabel').textContent=fare?'출발 교통비':'비용';
  if(b){
    const nights=lodgingNightsText(b);
    const fallback=!(+b.price>0)&&d.cost!=null;
    btn.textContent=(fallback? `장소 금액 ${costLabel(d.cost,d.cur)}`:(+b.price>0? `예약 금액 ${costLabel(+b.price,b.cur)}`:'예약 금액 미정'))+
      (nights?` · ${nights}`:'')+(fallback?' — 여기서 고치기 ›':' — 예약에서 고치기 ›');
    hint.textContent=fallback? '예약에 금액을 넣기 전까지는 이 장소의 금액으로 계산해요' : '숙박 예약과 연결된 숙소는 예약의 금액·기간을 써요';
    return;
  }
  if(d.cost==null){ btn.textContent=fare?'미정 · 출발 교통비 적기 ›':'미정 · 비용 적기 ›';
    hint.textContent=fare?'이곳에서 출발하는 구간 요금이에요 · 도착지에 다시 적지 않아요':''; return; }
  // 요약은 원래 통화로만 — 원화 환산은 아래 한 줄이 말한다(한 줄에 둘이면 '€15 ≈ ₩22,760 × 2명 = …'처럼 읽히지 않았다)
  const short=(n,c)=>(c&&c!=='KRW'&&CUR[c])? `${CUR[c].sym}${fmtMoney(n,c)}` : `₩${fmtMoney(n)}`;
  const parts=[costWithPeople(d,'cost',short)];
  const st=costPayStateOf(d,'SPOT');
  if(st!=='NONE') parts.push(PAY_STATE_LABEL[st]);
  btn.textContent=parts.join(' · ')+' ›';
  hint.textContent=(fare?'이곳에서 출발하는 구간 요금 · 도착지에 다시 적지 않아요':'')+
    ((d.cur&&d.cur!=='KRW'&&CUR[d.cur])? ` · ≈ ₩${fmtMoney(toKRW(costAmountOf(d,'cost')??d.cost,d.cur))}` : '');
}
/** 장소 비용(초안)과 하루 추가 비용은 같은 창을 쓴다 — 하루 비용에는 '뭐에 썼나요'가 있다 */
function setCostDialogMode(kind){
  const day=kind==='day';
  document.getElementById('costTitleWrap').hidden=!day;
  document.getElementById('costDraftNote').hidden=day;
  document.getElementById('placeCostTitle').textContent=day? '쓴 돈' : '장소 비용';
  _derivedCostKind=null; document.getElementById('costKindHint').textContent='';
  document.getElementById('costPlaceSave').textContent=day? '저장' : '확인';
  document.getElementById('costPlaceDelete').textContent=day? '삭제' : '비용 지우기';
}
/** 하루 추가 비용 한 항목을 연다 — id가 없으면 새로(현지에서 낸 돈이라 결제 완료로 시작한다, 앱의 빠른 입력과 같다) */
window.openDayCostItem=(di,id)=>{
  if(!guardEdit()) return;
  const day=trip().days[di]; if(!day) return;
  const it=id? (day.costItems||[]).find(x=>x.id===id) : null;
  if(id&&!it) return;
  _costTarget={kind:'day', di, id:it? it.id : null};
  setCostDialogMode('day');
  document.getElementById('placeCostFor').textContent=`Day ${di+1} — 장소에 묶이지 않은 쓴 돈(식사·교통·입장료…)이에요. 하루 비용(현지 결제 금액)에 들어가요`;
  document.getElementById('costTitle').value=(it&&it.title)||'';
  document.getElementById('costAmount').value=(it&&it.amount!=null)? String(it.amount) : '';
  document.getElementById('costCurrency').value=(it&&it.cur)||((it&&it.amount!=null)? 'KRW' : tripDefaultCurrency(trip()));
  document.getElementById('costKind').value=(it&&COST_KIND[it.kind])? it.kind : 'FOOD';
  document.getElementById('costPerPerson').checked=!!(it&&it.costBasis==='PER_PERSON');
  document.getElementById('costPeople').value=(it&&it.costPeople)||tripPeopleOf(trip())||2;
  document.getElementById('costPeopleWrap').hidden=!(it&&it.costBasis==='PER_PERSON');
  document.getElementById('costPartial').checked=!!(it&&it.costPartial);
  document.getElementById('costPayState').value=it? (COST_PAY_STATES.includes(it.payState)? it.payState : 'NONE') : 'PAID';
  document.getElementById('costPaidOn').value=(it&&it.paidOn)||'';
  document.getElementById('costPhotoNote').textContent=photoNote(photoCount(it||{}));
  document.getElementById('costPlaceDelete').hidden=!it;
  syncPayDate('cost'); updatePerPersonNote();
  draftSnapshots.set(document.getElementById('placeCostDialog'),editorSnapshot(document.getElementById('placeCostDialog')));
  document.getElementById('placeCostDialog').showModal();
  document.getElementById('costAmount').focus();
};
function saveDayCostItem(d){
  const {di,id}=_costTarget, day=trip().days[di]; if(!day) return;
  if(d.cost==null) return fieldError('costAmount','금액을 적어 주세요 — 대략이라도 적고 \'일부 금액만 확인했어요\'를 켜 두면 돼요');
  const kind=COST_KIND[d.costKind]? d.costKind : 'OTHER';
  const title=document.getElementById('costTitle').value.trim()||COST_KIND[kind].name;
  const isNew=!id;
  commit(()=>{
    const list=day.costItems=day.costItems||[];
    const it=isNew? {id:uid()} : list.find(x=>x.id===id);
    if(!it) return;
    for(const k of ['amount','cur','costBasis','costPeople','costPartial','payState','paidOn']) delete it[k];
    it.title=title; it.kind=kind; it.amount=d.cost; it.costBasis=d.costBasis||'TOTAL';
    for(const k of ['cur','costPeople','costPartial','payState','paidOn']) if(d[k]!=null) it[k]=d[k];
    if(isNew){ list.push(it); _costTarget.id=it.id; }
  });
  if(lsDirty) return fieldError('costAmount','이 기기에 저장하지 못했어요. 입력은 유지돼요 — 저장 공간을 확보한 뒤 다시 저장해 주세요');
  document.getElementById('placeCostDialog').close();
  toast(isNew? `Day ${di+1} 하루 비용에 넣었어요` : '쓴 돈을 고쳤어요');
}
function deleteDayCostItem(){
  const {di,id}=_costTarget, day=trip().days[di]; if(!day||!id) return;
  const it=(day.costItems||[]).find(x=>x.id===id); if(!it) return;
  const snap=snapshot();
  commit(()=>{ day.costItems=(day.costItems||[]).filter(x=>x.id!==id); if(!day.costItems.length) delete day.costItems; });
  document.getElementById('placeCostDialog').close();
  toast(`'${it.title||'비용'}'을 지웠어요`,'#4f4740',{fn:()=>undoWith(snap)});
}
document.getElementById('spotCostBtn').onclick=()=>{
  const b=editingSpotBooking(), d=_spotCostDraft;
  if(b&&(+b.price>0||d.cost==null)){ openBookingModal(b.id); return; }   // 예약 금액이 있거나 장소 금액도 없으면 예약에서 고친다
  const name=document.getElementById('spotName').value.trim();
  _costTarget={kind:'spot'};
  setCostDialogMode('spot');
  document.getElementById('costPlaceDelete').hidden=false;
  document.getElementById('placeCostFor').textContent=b?
    `${name||'이 장소'} — 예약 금액을 입력하기 전까지 이 장소의 금액으로 계산해요`:
    `${name||'이 장소'} — 가서 쓰는 돈이라 일자 카드의 하루 비용(현지 결제 금액)에 들어가요`;
  document.getElementById('costAmount').value=d.cost==null?'':String(d.cost);
  document.getElementById('costCurrency').value=d.cur||(d.cost!=null? 'KRW' : tripDefaultCurrency(trip()));   // 금액이 없을 때만 이 여행의 통화(P2-26)
  document.getElementById('costPerPerson').checked=d.costBasis==='PER_PERSON';
  document.getElementById('costPeople').value=d.costPeople||tripPeopleOf(trip())||2;
  document.getElementById('costPeopleWrap').hidden=d.costBasis!=='PER_PERSON';
  document.getElementById('costPartial').checked=!!d.costPartial;
  // 분류를 적지 않은 장소는 장소 종류에서 고른 분류로 연다(costCategoryOf · lib — 계산이 읽는 것과 같다)
  _derivedCostKind=d.costKind? null : costCategoryOf({cat:document.getElementById('spotCat').value||undefined, stay:document.getElementById('spotStay').checked});
  document.getElementById('costKind').value=d.costKind||_derivedCostKind;
  syncCostKindHint();
  if(transportFareKind(document.getElementById('costKind').value))
    document.getElementById('placeCostFor').textContent=`${name||'이 장소'}에서 다음 장소로 출발하는 구간의 요금이에요. 도착지에 다시 적지 않아요.`;
  document.getElementById('costPayState').value=COST_PAY_STATES.includes(d.payState)? d.payState : 'NONE';
  document.getElementById('costPaidOn').value=d.paidOn||'';
  const sp=(editing&&editing.si>=0)? trip().days[editing.di]?.spots[editing.si] : null;
  document.getElementById('costPhotoNote').textContent=photoNote(photoCount(sp||{}));
  syncPayDate('cost'); updatePerPersonNote();
  draftSnapshots.set(document.getElementById('placeCostDialog'),editorSnapshot(document.getElementById('placeCostDialog')));
  document.getElementById('placeCostDialog').showModal();
};
/** 열 때 장소 종류에서 고른 분류. 이미 적힌 분류가 있거나 하루 비용이면 null @type {string|null} */
let _derivedCostKind=null;
function syncCostKindHint(){
  const same=_derivedCostKind!=null && document.getElementById('costKind').value===_derivedCostKind;
  const fare=_costTarget.kind==='spot'&&transportFareKind(document.getElementById('costKind').value);
  document.getElementById('costKindHint').textContent=fare? '이곳에서 출발하는 구간의 요금이에요. 도착 장소에는 다시 적지 않아요.' :
    same? '장소 종류에 맞춰 골랐어요 — 그대로 두면 종류를 바꿀 때 함께 바뀌어요' : '';
  if(_costTarget.kind==='spot') document.getElementById('placeCostTitle').textContent=fare?'출발 교통비':'장소 비용';
}
// 분류 목록은 COST_CATEGORIES(lib) 순서·COST_KIND 이름 하나에서 — iOS CostCategory와 같다(cost-labels 픽스처)
(function(){ const sel=document.getElementById('costKind'); if(!sel) return;
  sel.replaceChildren(...COST_CATEGORIES.map(k=>new Option(COST_KIND[k].name,k)));
  sel.addEventListener('change',syncCostKindHint);
})();
// 결제 상태 이름은 PAY_STATE_LABEL 하나에서 — 이 칸만 '예약 | 결제'라고 따로 불렀다(2026-10-03)
(function(){ const sel=document.getElementById('costPayState'); if(!sel) return;
  sel.replaceChildren(...['NONE','RESERVED','PAID'].map(k=>new Option(PAY_STATE_LABEL[k],k)));
  sel.onchange=()=>syncPayDate('cost');
})();
/** 1인 금액이면 곱한 값을 칸 곁에서 말한다 — 저장하면 하루 합계에 들어가는 값과 같다(costWithPeople) */
function updatePerPersonNote(){
  const el=document.getElementById('costPerPersonNote'); if(!el) return;
  const cur=document.getElementById('costCurrency').value, amount=parseCostAmount(document.getElementById('costAmount').value,cur);
  const people=Math.min(100,Math.max(1,+document.getElementById('costPeople').value||1));
  const per=document.getElementById('costPerPerson').checked;
  document.getElementById('costPeopleWrap').hidden=!per;
  const item={cost:amount,cur,costBasis:per?'PER_PERSON':'ENTERED',costPeople:people};
  el.textContent=(amount!==null&&item.costBasis==='PER_PERSON'&&Number.isInteger(people)&&people>1)? costWithPeople(item,'cost',costLabel) : '';
}
['costAmount','costCurrency','costPerPerson','costPeople'].forEach(id=>{ const el=document.getElementById(id); el.addEventListener('input',updatePerPersonNote); el.addEventListener('change',updatePerPersonNote); });
document.getElementById('costPlaceCancel').onclick=()=>document.getElementById('placeCostDialog').close();
document.getElementById('costPlaceSave').onclick=()=>{
  const cur=document.getElementById('costCurrency').value;
  const text=document.getElementById('costAmount').value.trim(), amount=parseCostAmount(text,cur);
  if(text&&amount===null) return fieldError('costAmount','금액을 확인해 주세요 — 원·엔은 정수, 달러·유로·위안은 소수 둘째 자리까지');
  /** @type {any} */ const d={};
  if(amount!==null){
    d.cost=amount; if(cur!=='KRW') d.cur=cur;
    // 1인 금액이면 기준과 인원을, 아니면 원래 기준(입력 그대로·전체 — 둘 다 곱하지 않는다)을 그대로 둔다
    if(document.getElementById('costPerPerson').checked){ d.costBasis='PER_PERSON'; d.costPeople=Math.min(100,Math.max(1,+document.getElementById('costPeople').value||1)); }
    else if(_spotCostDraft.costBasis==='TOTAL') d.costBasis='TOTAL';
    if(document.getElementById('costPartial').checked) d.costPartial=true;
  }
  // 장소 종류에서 고른 분류를 그대로 두면 저장하지 않는다 — 나중에 종류를 바꾸면 분류도 따라간다
  const kind=document.getElementById('costKind').value; if(kind!==_derivedCostKind) d.costKind=kind;
  const st=document.getElementById('costPayState').value, paidOn=document.getElementById('costPaidOn').value;
  if(st!=='NONE'){ d.payState=st; if(paidOn) d.paidOn=paidOn; }
  if(_costTarget.kind==='day'){ saveDayCostItem(d); return; }
  _spotCostDraft=d;
  document.getElementById('placeCostDialog').close();
  renderSpotCostSummary();
  document.getElementById('spotCostBtn').focus({preventScroll:true});
};
document.getElementById('costPlaceDelete').onclick=()=>{
  if(_costTarget.kind==='day'){ deleteDayCostItem(); return; }
  _spotCostDraft={};
  document.getElementById('placeCostDialog').close();
  renderSpotCostSummary();
  document.getElementById('spotCostBtn').focus({preventScroll:true});
};

// ───────────────── 내보내기/가져오기/공유 ─────────────────
document.getElementById('exportBtn').onclick=()=>{
  const blob=new Blob([JSON.stringify(trip(),null,2)],{type:'application/json'});
  const a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download=trip().name.replace(/\s+/g,'_')+'.json'; a.click();
  toast(`'${a.download}' 파일로 저장했어요`);   // 눌러도 아무 말이 없었다(2026-10-03)
};
document.getElementById('importBtn').onclick=()=>document.getElementById('importFile').click();
let _importing=false;   // 가져오기 진행 중 — PWA 자동 새로고침이 이 사이에 끼어들어 유실되지 않게
document.getElementById('importFile').onchange=e=>{
  const f=e.target.files[0]; if(!f)return;
  if(f.size>TC_LIMITS.jsonBytes){ toast('파일이 너무 커요 (최대 2MB)','#b4342a'); e.target.value=''; return; }
  const rd=new FileReader();
  _importing=true;
  rd.onload=()=>{
    try{
      const result=parseTripPayload(typeof rd.result==='string'?rd.result:'');
      // 무엇이 문제인지 말한다 — 검증이 이미 계산한 이유('JSON 형식이 올바르지 않아요' 등)를 버리고 한 문장만 보였다(2026-10-03)
      if(!result.ok){ reportOperationalError('import.invalid',new Error(result.error)); toast(`여행 파일을 가져오지 못했어요 — ${result.error}`,'#b4342a'); return; }
      const t=result.value;
      leaveViewMode();   // 받은 사본을 보던 중이면 그 보기를 닫고 내 여행으로 가져온다
      // 같은 파일을 다시 가져와도 어느 것이 가져온 것인지 보이게
      t.id=uid(); t.name=distinctTripName(t.name,'가져옴');
      commit(()=>{ store.trips.push(t); store.activeId=t.id; activeDay=0; }, {fit:fitEntry}); toast(`'${t.name}'${TC_ADAPT.josa(t.name,'을','를')} 가져왔어요`);
    }catch(err){ reportOperationalError('import.invalid',err); toast('여행 파일을 가져오지 못했어요 — 다시 시도해 주세요','#b4342a'); }
    finally{ _importing=false; }
  };
  rd.onerror=()=>{ _importing=false; reportOperationalError('import.read',rd.error); toast('파일을 읽지 못했어요','#b4342a'); };
  rd.readAsText(f); e.target.value='';
};
// ── 일정 이미지 내보내기 (PNG, html2canvas 지연 로드) ──
let _h2cReady=null;
function loadH2C(){
  if(_h2cReady!==null) return _h2cReady;
  _h2cReady=new Promise(res=>{
    const s=document.createElement('script');
    s.src='https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js';
    s.integrity='sha384-ZZ1pncU3bQe8y31yfZdMFdSpttDoPmOZg2wguVK9almUodir1PghgT0eY7Mrty8H'; s.crossOrigin='anonymous';
    s.onload=()=>res(true); s.onerror=()=>res(false);
    document.head.appendChild(s);
  });
  return _h2cReady;
}
function buildTripCard(){
  const t=trip(), colors=cityColors();
  const w=document.createElement('div');
  w.style.cssText="position:fixed;left:-10000px;top:0;width:520px;background:#16130f;color:#f4f1ea;font-family:'Apple SD Gothic Neo','Malgun Gothic',sans-serif;padding:24px";
  let html=`<div style="font-size:20px;font-weight:800;margin-bottom:2px">🗺 ${esc(t.name)}</div>`;
  if(t.start) html+=`<div style="font-size:12px;color:#b5ab98;margin-bottom:14px">${esc(mdLabel(t.start))} 출발 · ${t.days.length}일</div>`;
  t.days.forEach((day,di)=>{
    const c=colorByMode()==='day'?dayColor(di):(day.spots.length?(colors[day.spots[0].city]||'#556'):'#556');
    const etas=dayEtas(day, startAnchorFor(di));   // 이미지 ETA도 anchor 기준(사이드바와 동일)
    html+=`<div style="border-left:4px solid ${c};background:#221e19;border-radius:10px;padding:10px 14px;margin-bottom:10px">`;
    // 제목 없는 날에 가운뎃점만 남지 않게 — 일정 화면과 같은 규칙(2026-10-03)
    html+=`<div style="font-size:13.5px;font-weight:700">Day ${di+1}${day.title?` · ${esc(day.title)}`:''} <span style="color:#b5ab98;font-weight:400;font-size:11px">${dateOf(di)}</span></div>`;
    if(day.drive) html+=`<div style="font-size:11px;color:#e0a050;margin-top:3px">${esc(day.drive)}</div>`;
    const carEv=carEventsOn(t.bookings||[], isoDateOf(di));   // 렌터카 픽업·반납 (사이드바와 같은 기준)
    const carLine=(/**@type {any}*/e)=>`<div style="font-size:12px;margin-top:5px;color:#b5ab98">🚗 ${esc(carEventPlaceLabel(e))} <span style="font-size:10.5px">(렌터카 ${e.kind==='pickup'?'픽업':'반납'}${e.time?` ${esc(e.time)}`:''})</span></div>`;
    html+=carEv.filter(e=>e.kind==='pickup').map(carLine).join('');
    day.spots.forEach((s,si)=>{
      html+=`<div style="font-size:12px;margin-top:5px"><span style="color:#e0a050;font-weight:700;font-size:10.5px">${hm(etas[si])}</span> ${si+1}. ${catPrefix(s)}${esc(s.name)}${s.opt?` <span style="color:#b5ab98;font-size:10.5px">(${esc(spotPriorityLabel('OPT'))})</span>`:''}</div>`;
    });
    html+=carEv.filter(e=>e.kind==='return').map(carLine).join('');
    const back=dayReturnStay(t.days,di,t.bookings);   // 하루의 끝 — 숙소 복귀 (화면과 같은 기준)
    if(back) html+=`<div style="font-size:12px;margin-top:5px;color:#b5ab98">🏠 ${esc(back.name)} <span style="font-size:10.5px">(숙소 복귀)</span></div>`;
    if(day.note) html+=`<div style="font-size:10.5px;color:#b5ab98;margin-top:6px;white-space:pre-wrap">📝 ${esc(day.note)}</div>`;
    html+='</div>';
  });
  html+='<div style="font-size:10px;color:#b5ab98;text-align:right">With J로 만든 일정</div>';   // 카드 바탕(#16130f) 위 약 8:1
  w.innerHTML=html;
  return w;
}
document.getElementById('imgBtn').onclick=async()=>{
  toast('이미지 생성 중…','#2e5c6e');
  if(!(await loadH2C())){ toast('이미지를 만들지 못했어요 — 인터넷 연결을 확인해 주세요','#b4342a'); return; }
  const card=buildTripCard();
  document.body.appendChild(card);
  try{
    const canvas=await html2canvas(card,{backgroundColor:'#16130f',scale:2});
    const a=document.createElement('a');
    a.href=canvas.toDataURL('image/png');
    a.download=trip().name.replace(/\s+/g,'_')+'.png';
    a.click();
    toast('이미지를 저장했어요');
  }catch(e){ toast('이미지 생성 실패','#b4342a'); }
  finally{ card.remove(); }
};
document.getElementById('shareBtn').onclick=()=>{
  // 만든 시각을 함께 싣는다 — 받는 사람이 '언제 모습인지' 알아야 옛 일정을 최신으로 믿지 않는다(2026-10-03 UX 검토).
  // 여행의 모르는 필드는 normalizeTrip이 보존하므로 받는 쪽 검증(parseTripPayload)을 지나도 남는다.
  // 받은 사본을 다시 공유하면 그 사본의 시각을 그대로 둔다 — 지금 시각을 찍으면 옛 일정이 새것처럼 보인다.
  const payload=viewMode? viewMode : Object.assign({},trip(),{sharedAt:new Date().toISOString()});
  const data=LZString.compressToEncodedURIComponent(JSON.stringify(payload));
  const url=location.origin+location.pathname+'#v='+data;   // 읽기전용 보기 링크
  if(url.length>8000){ toast('여행이 너무 커서 링크로 공유할 수 없어요. "내보내기"로 파일을 전달하세요','#b4342a'); return; }
  // ⚠️ 이 링크는 LZString 스냅샷이라 **만든 순간의 사본**이다 — 이후 수정은 반영되지 않는다.
  // 두 공유(읽기 전용 링크 / 멤버·편집 초대)의 차이가 바로 이것이라, 복사한 자리에서 말하고
  // 같이 고치려는 사람에게는 그쪽 길을 바로 열어 준다(2026-09-21).
  // 받은 사본에서는 그 길이 없다(초대는 주인만 만든다) — 누르면 거절로 끝나는 버튼 대신 갈 곳을 말한다(2026-10-03).
  const copied=viewMode
    ? ()=>toast('받은 사본을 그대로 링크로 복사했어요 — 편집하려면 이 여행 주인에게 초대를 요청하세요','#3e7a4c')
    : ()=>toast('지금 이 순간의 사본으로 링크를 복사했어요 — 이후 수정은 반영되지 않아요',
                '#3e7a4c', {label:'같이 고치려면', fn:()=>document.getElementById('membersMenuBtn').click()});
  navigator.clipboard.writeText(url).then(copied)
    .catch(()=>prompt('이 링크를 복사하세요',url));
};
/**
 * 읽기 전용 링크가 언제 만든 사본인지 — "10월 3일 11:00". 받는 기기의 시각으로 적는다(만든 사람의 시간대는 링크에 없다).
 * 모르거나(시각이 없던 예전 링크) 믿을 수 없으면(형식이 틀렸거나 미래) 빈 문자열이다 — 시각을 지어내지 않는다.
 * @param {unknown} iso 공유 데이터의 sharedAt @param {Date=} now @returns {string}
 */
function shareMadeAtLabel(iso,now){
  if(typeof iso!=='string'||!/^\d{4}-\d{2}-\d{2}T/.test(iso)) return '';
  const at=new Date(iso), ref=now||new Date();
  if(!isFinite(at.getTime())||at.getTime()-ref.getTime()>10*60*1000) return '';   // 기기 시계가 조금 어긋난 것까지만 봐준다
  const pad=n=>String(n).padStart(2,'0');
  return `${at.getFullYear()!==ref.getFullYear()?at.getFullYear()+'년 ':''}${at.getMonth()+1}월 ${at.getDate()}일 ${pad(at.getHours())}:${pad(at.getMinutes())}`;
}
// 받는 쪽 띠는 한 줄이다 — 언제 모습인지, 이후는 안 보인다는 것, 같이 고치는 길. 예전에는 띠와 토스트·저장 상태가
// 같은 말('읽기전용으로 보는 중')을 세 번 했고, 사본이라는 것은 어디에도 없었다(2026-10-03 UX 검토).
function renderRoBar(){
  const at=viewMode? shareMadeAtLabel(viewMode.sharedAt) : '';
  document.getElementById('roText').textContent=
    `${at?at+'에 만든':'링크를 만든 순간의'} 사본이에요 — 이후 바뀐 내용은 안 보여요 · 같이 고치려면 초대를 받으세요`;
}
/**
 * 읽기 전용 보기(#v=)를 끝낸다. 보기는 저장소에 아무것도 남기지 않으므로 할 일은 표시를 걷는 것이다.
 * ⚠️ **저장소를 바꾸는 진입점은 먼저 이걸 부른다**(새 여행·붙여넣은 새 여행·가져오기·샘플 열기·여행 목록에서 고르기).
 *    보기 중에는 save()가 아무것도 쓰지 않아서, 예전에는 '만들었어요'라고 말해 놓고 저장되지 않았고 화면도 그대로였다 —
 *    메모리에만 남은 그 여행이 나중에 '내 여행으로 저장'과 함께 저장돼 유령처럼 나타났다(2026-10-03 UX 검토).
 * @returns {boolean} 보기를 끝냈으면 true (보기 중이 아니었으면 false)
 */
function leaveViewMode(){
  if(!viewMode) return false;
  viewMode=null; document.body.classList.remove('readonly');
  document.getElementById('roBar').style.display='none';
  if(location.hash.startsWith('#v=')) history.replaceState(null,'',location.pathname);
  updateUndoBtn(); updateSaveState();
  return true;
}
function decodeSharedTrip(encoded){
  if(typeof encoded!=='string'||encoded.length>TC_LIMITS.shareChars) return {ok:false,error:'공유 링크가 허용 길이를 초과했어요'};
  try{
    const text=LZString.decompressFromEncodedURIComponent(encoded);
    if(typeof text!=='string'||text.length>TC_LIMITS.jsonBytes) return {ok:false,error:'공유 데이터가 허용 크기를 초과했어요'};
    return parseTripPayload(text);
  }catch(_){ return {ok:false,error:'공유 링크를 해석할 수 없어요'}; }
}
// 읽기전용 보기에서 내 저장소로 복사 — 원본과 끊긴 **사본**이라는 것을 이름과 말로 남긴다(2026-10-03 UX 검토).
// 같은 이름으로 들어가면 일행이 '편집하려고' 저장한 사본이 원본처럼 보이고, 거기 고친 것은 아무에게도 안 간다.
document.getElementById('roSave').onclick=()=>{
  if(!viewMode) return;
  const t=JSON.parse(JSON.stringify(viewMode));
  const name=t.name||'공유된 여행';
  t.id=uid(); t.name=/\(사본\)$/.test(name)? name : name+' (사본)';
  delete t.sharedAt;   // 링크가 언제 만들어졌는지는 링크의 정보지 내 여행의 정보가 아니다
  // 받은 것이 샘플이었어도 저장한 사본은 내 여행이다 — 표시가 남으면 올라가지도, 같이 짜지도 못하는 '샘플'이 된다
  delete t.sample;
  leaveViewMode();
  commit(()=>{ store.trips.push(t); store.activeId=t.id; activeDay=0; }, {fit:fitEntry});
  toast('내 사본으로 저장했어요 — 원본과는 따로 움직여요. 같이 고치려면 주인에게 초대를 요청하세요','#3e7a4c');
};
// 보기만 닫고 내 여행으로 — 예전에는 빠져나가는 길이 '내 여행으로 저장'(복사)뿐이었다(2026-10-03 UX 검토)
document.getElementById('roClose').onclick=()=>{
  if(!leaveViewMode()) return;
  activeDay=0; render(); fitEntry();
  if(showDeferredOnboarding()) return;
  toast('내 여행으로 돌아왔어요 — 받은 링크를 다시 열면 또 볼 수 있어요','#4f4740');
};
/**
 * 초대 해시에서 토큰을 너그럽게 꺼낸다. 메신저·메일이 링크 끝에 붙이는 꼬리(문장의 마침표·괄호·따옴표,
 * 추적용 '&utm=…') 때문에 멀쩡한 초대가 아무 반응 없이 무시됐다(2026-10-03 UX 검토).
 * 판정은 collab.js `parseJoinHash`(iOS와 같은 규칙)가 하고, 여기서는 꼬리만 떼어 한 번 더 묻는다.
 * @param {string} hash @returns {string|null} 못 읽으면 null — 그때는 서버에 아무것도 보내지 않는다
 */
function joinTokenFromHash(hash){
  const direct=TC_COLLAB.parseJoinHash(hash); if(direct) return direct;
  let body=String(hash||'').replace(/^#join=/,'').split(/[&?]/)[0];
  try{ body=decodeURIComponent(body); }catch(_){ return null; }
  body=body.replace(/[\s.,;:!?)\]}>'"`’”»。、）」』]+$/u,'');
  return TC_COLLAB.parseJoinHash('#join='+encodeURIComponent(body));
}
// 공유 링크로 열었을 때 — #v= 읽기전용 보기 / #t= 구버전(즉시 저장) 호환
(function(){
  load(); loadCfg(); loadFx();   // 제안 저장소(loadSuggest)는 그 선언 뒤에서 부른다 — 여기서 부르면 TDZ로 조용히 실패한다
  const h=location.hash;
  if(h.startsWith('#v=')){
    try{
      const result=decodeSharedTrip(h.slice(3)), t=result.ok&&result.value;
      if(t){
        t.name=(t.name||'공유된 여행');
        viewMode=t; arrivedByLink=true;
        document.body.classList.add('readonly');
        document.getElementById('roBar').style.display='flex';
        renderRoBar();   // 띠 한 줄이 다 말한다 — '읽기전용으로 보는 중' 토스트는 띠와 같은 말이라 뺐다(2026-10-03)
      }else reportOperationalError('share.invalid',new Error('validation'));
    }catch(e){ reportOperationalError('share.decode',e); }
  }else if(h.startsWith('#join=')){
    // 초대 링크 — 여행 본문은 없다. 미리보기 → (로그인) → 수락 → 그때 RLS 아래에서 내려온다.
    // 끝에 붙은 꼬리는 떼고 읽고, 그래도 못 읽으면 조용히 무시하지 않고 같은 창으로 이유를 말한다(2026-10-03 UX 검토).
    arrivedByLink=true;
    const token=joinTokenFromHash(h);
    if(token){
      pendingJoinToken=token;
      try{ localStorage.setItem(JOIN_KEY,pendingJoinToken); }catch(_){}
      setTimeout(()=>startJoin(pendingJoinToken),0);   // API 주소(TC_API.configure)는 스크립트 아래쪽에서 정해진다 — 한 틱 뒤에
    }else setTimeout(showMalformedJoin,0);
  }else if(h.startsWith('#reset=')){
    // 재설정 메일의 링크 — 토큰만 들고 온다. 새 비밀번호는 여기서 받아 서버가 검증한다.
    arrivedByLink=true;
    pendingResetToken=decodeURIComponent(h.slice(7));
    history.replaceState(null,'',location.pathname);   // 토큰을 주소창·기록에 남기지 않는다
    setTimeout(openResetModal,0);
  }else if(h==='#verified=1'){
    // 가입 확인을 마치고 돌아온 길.
    // ⚠️ **성공만 이 해시로 오는 것이 아니다.** 확인이 실패해도 better-auth는
    //    `?error=INVALID_TOKEN#verified=1`로 보낸다 — 해시가 같다.
    //    쿼리를 안 보면 "확인됐어요"라고 말해 놓고 로그인에서 다시 막히는 일이 생긴다
    //    (2026-09-06에 실제로 그랬다: 링크는 1시간이면 만료된다).
    const verifyError=new URLSearchParams(location.search).get('error');
    history.replaceState(null,'',location.pathname);
    arrivedByLink=true;
    if(verifyError){
      setTimeout(()=>openVerifyFailed(verifyError),400);
    }else{
      setTimeout(()=>{ toast('이메일이 확인됐어요 — 이제 로그인해 주세요'); document.getElementById('authBtn').click(); },400);
    }
  }else if(h.startsWith('#t=')){
    try{
      const result=decodeSharedTrip(h.slice(3)), t=result.ok&&result.value;
      if(t){
        t.id=uid(); t.name=(t.name||'공유된 여행'); arrivedByLink=true;
        store.trips.push(t); store.activeId=t.id; save();
        history.replaceState(null,'',location.pathname);
        setTimeout(()=>toast('공유된 여행을 불러왔어요'),400);
      }else reportOperationalError('share.legacy.invalid',new Error('validation'));
    }catch(e){ reportOperationalError('share.legacy.decode',e); }
  }else{
    // 가입 확인 메일을 거쳐 돌아오면 해시는 사라진다 — 남겨 둔 참여 요청이 있으면 이어 간다
    try{ const saved=localStorage.getItem(JOIN_KEY); if(saved&&TC_COLLAB.parseJoinHash('#join='+saved)){ pendingJoinToken=saved; setTimeout(()=>startJoin(saved),0); } }catch(_){}
  }
})();

// ───────────────── 붙여넣기 초안 (AI on/off) ─────────────────
const CFG_KEY='tripcanvas_cfg';
let cfg={aiParse:false, apiKey:'', model:'claude-sonnet-5'};
function loadCfg(){ try{ Object.assign(cfg, JSON.parse(localStorage.getItem(CFG_KEY))||{}); photoState.show=cfg.photoLayer!==false; }catch(e){} }   // 사진 기록을 지도에 보일지도 여기 산다
// ⚠️ 위의 시작 묶음(load(); loadCfg(); …)은 이 `let cfg`보다 먼저 돌아 TDZ에 걸리고, 그 오류를 위의 try가 삼킨다 —
// 그래서 저장해 둔 설정(AI로 읽기·모델·사진 기록 보이기)이 새로고침마다 기본값으로 돌아갔다(2026-11-13에 발견). 선언 뒤에서 한 번 더 읽는다.
loadCfg();
function saveCfg(){ localStorage.setItem(CFG_KEY, JSON.stringify(cfg)); }
const sleep=ms=>new Promise(r=>setTimeout(r,ms));

const DIRECT_PLACEHOLDER=`여행이름: 다롄 2박3일
시작일: 2026-07-15

[Day 1] 다롄 도착
이동: ✈️ 인천 → 다롄
- @13:00 성해광장 | 다롄 | 점심 후 도착
- (선택) 러시아 거리 | 다롄 | 입장 ¥500

[Day 2] 시내
- 여순 감옥 | 다롄 | 25000원`;
// 밖에서 일정을 만들어 오는 사람이 이미 많다. 그 왕복을 짧게 만든다 — 이 지시문을 복사해
// ChatGPT 같은 곳에 붙이면, 돌아온 답을 그대로 붙여넣을 수 있다.
// AI에게 시킬 프롬프트. **우리 형식을 강요하지 않는다** — intake.js가 마크다운·표·이모지·
// '오후 3시'를 읽으므로, 여기서는 파서가 못 메우는 것만 부탁한다: 날짜·한 줄 한 곳·
// **지도에서 찾을 수 있는 실제 상호**. 이름이 '유명한 라멘집'이면 좌표를 못 찾아 '위치 지정'으로 남는다.
// ⚠️ 문구를 고치면 ios/.../PasteItineraryView.swift 의 복사본도 같이 고친다.
const AI_ASK_PROMPT=`아래 조건에 맞춰 여행 일정을 짜 줘.

- 하루마다 머리글에 **날짜**를 넣어 줘. 예) ## 10월 3일 (금) — 난바 도착
- **한 줄에 한 곳**, 줄 앞에 시각. 예) - 13:00 도톤보리 | 오사카 | 글리코 간판 앞
- 장소 이름은 **지도에서 검색되는 정식 상호**로. '유명한 라멘집' 말고 실제 가게 이름으로 써 줘.
- 이름 뒤에 **| 도시**를 붙여 줘. 같은 이름이 여러 곳에 있어서 필요해.
- 숙소는 이름 앞에 (숙소), 안 가도 되는 곳은 (선택).
- **모르는 시각은 비워 둬** — 지어내지 마.

목록이든 표든 편한 대로 써도 되고, 설명이나 인사말이 섞여도 괜찮아.

여행: `;

const AI_PLACEHOLDER=`예) 다다음주 다롄 2박3일 갈 거야. 첫날 오후 인천서 출발해서 성해광장이랑 러시아거리 야경 보고, 둘째날은 여순감옥이랑 노호탄공원, 셋째날 오전에 시장 구경하고 귀국.`;

// ── 장소검색 라우터: 국내=카카오 로컬, 해외=Google Places ──
// 카카오 SDK 지연 로드 (services 라이브러리만 사용, 지도는 구글)
let _kakaoReady=null;
function loadKakao(){
  if(_kakaoReady!==null) return _kakaoReady;
  _kakaoReady=new Promise(res=>{
    const s=document.createElement('script');
    s.src=`https://dapi.kakao.com/v2/maps/sdk.js?appkey=${KAKAO_KEY}&libraries=services&autoload=false`;
    s.onload=()=>{ try{ kakao.maps.load(()=>res(true)); }catch(e){ res(false); } };
    s.onerror=()=>res(false);
    document.head.appendChild(s);
  });
  return _kakaoReady;
}
// 카카오 키워드 검색 → [{name,addr,lat,lng}] (실패/무결과 시 [])
// near가 있으면 20km 반경 우선, 비면 전국 재검색 (호출측 거리 가드가 오매칭 차단)
// ── 검색 오류 분류·안내 (인증/할당량/네트워크/무결과 구분) ──
// 운영자용 상세(코드·원문)는 콘솔에만 남기고, 사용자에겐 짧은 재시도 안내만 보여준다.
// classifySearchErr·isKoreanSearch는 lib.js가 단일 소스 (Next 검색과 공유)
const SEARCH_ERR_MSG={
  auth:'검색 키 인증·권한 문제예요 — 관리자 확인이 필요해요',
  quota:'검색 사용량 한도를 넘었어요 — 잠시 후 다시 시도해주세요',
  network:'네트워크 오류예요 — 연결을 확인하고 다시 시도해주세요',
  error:'검색에 실패했어요 — 다시 시도하거나 지도 클릭으로 지정해주세요'
};
// 동일 검색 단기 캐시(2분) — 같은 질의 반복·연타 시 재호출 방지(오류는 캐시 안 함 → 재시도 가능)
const _searchCache={}; const SEARCH_TTL=120000;
// 카카오 키워드 검색 → {list, err, scope}. ZERO_RESULT(진짜 무결과)와 오류를 구분한다.
// near가 있으면 그 주변(20km)부터 보되, **같은 이름이 없으면 전국에서 다시 찾는다**(2026-10-03 UX 검토 P0-1) —
// '제주'를 기준으로 '성산일출봉'을 찾으면 반경 안의 칵테일바 한 곳만 나왔고, 그게 맞는 줄 알고 담겼다.
// scope: 'near'(주변으로 좁힌 결과 — 화면이 그렇다고 말한다) · 'wide'(전국). widened: 좁혀 봤는데 없어서 넓혔다.
async function kakaoSearch(q, near, limit, city){
  if(!(await loadKakao())) return {list:[], err:'network'};   // SDK 로드 실패(네트워크/도메인 제한)
  const run=opts=>new Promise(res=>{
    try{
      new kakao.maps.services.Places().keywordSearch(q,(data,status)=>{
        const S=kakao.maps.services.Status;
        if(status===S.OK && data) return res({list:data.map(d=>({name:d.place_name, addr:d.road_address_name||d.address_name||'', city:cityFromKoreanAddr(d.address_name||d.road_address_name||''), lat:+d.y, lng:+d.x, cat:catFromKakao(d.category_group_code, d.category_name)||undefined, kakaoId:d.id||undefined, phone:d.phone||'', category:d.category_name||''})), err:null});   // kakaoId: 국내 바로 길찾기의 신원
        if(status===S.ZERO_RESULT) return res({list:[], err:null});   // 진짜 결과 없음(오류 아님)
        console.warn('kakao 검색 오류 status:', status);
        res({list:[], err:'error'});
      },opts);
    }catch(e){ console.warn('kakao 검색 예외:', e); res({list:[], err:'error'}); }
  });
  const size=Math.min(limit||5,15);
  const same=p=>placeNameMatch(q,p.name,city)===0;
  if(near){
    const r=await run({size, location:new kakao.maps.LatLng(near.lat,near.lng), radius:20000});
    if(r.list.some(same)) return {...r, scope:'near'};
    const w=await run({size});
    // 같은 이름을 앞으로 — 카카오 정확도 순서는 그대로 두고 그 이름만 올린다
    if(w.list.some(same)) return {...w, list:[...w.list.filter(same), ...w.list.filter(p=>!same(p))], scope:'wide', widened:true};
    if(r.list.length) return {...r, scope:'near'};
    return {...w, scope:'wide', widened:w.list.length>0};
  }
  return {...(await run({size})), scope:'wide'};
}
// normHours(구글 영업시간 정규화)는 lib.js가 단일 소스 (Next 검색과 공유)
// Google Places 텍스트 검색 → {list, err}. 오류는 분류해 코드로 반환(콘솔엔 원문).
async function googlePlaces(q, near, limit, lang){
  if(!map) return {list:[], err:'network'};   // 지도 SDK 미로드
  try{
    const {Place}=await google.maps.importLibrary('places');
    const req={textQuery:q, fields:['id','displayName','formattedAddress','addressComponents','location','regularOpeningHours','primaryType','types'], maxResultCount:limit||5, language:lang||'ko'};   // 타입은 카테고리 분류용
    // 이름은 한국어로 받는다 — 장소 정보 화면(한국어)에서 '센소지'를 보고 담았는데 'Sensō-ji'·도시 'Tokyo'로 저장돼
    // 본 것과 담긴 것이 달랐다(2026-10-03 UX 검토). 한국어 이름이 없는 곳은 Google이 현지 이름을 준다.
    // 호텔 시세 조회만 영문명이 필요해 'en'으로 부른다(enNameForBooking).
    if(near) req.locationBias={center:near, radius:30000};
    const {places}=await Place.searchByText(req);
    return {list:(places||[]).map(p=>({name:placeName(p), addr:p.formattedAddress||'', city:cityFromGoogle(p.addressComponents),
      lat:p.location.lat(), lng:p.location.lng(), hours:normHours(p.regularOpeningHours), placeId:p.id||undefined,
      cat:catFromGoogle(p.types, p.primaryType)||undefined})), err:null};   // placeId: 호텔 identity 매칭용(§3)
  }catch(e){ const code=classifySearchErr(e); console.warn('Places 검색 오류['+code+']:', (e&&e.message)||e); return {list:[], err:code}; }
}
// 도시명 → 앵커 좌표 (Google Geocoder, 전 세계) — 캐시
const _cityAnchor={};
function cityAnchorOf(city){
  if(!city) return Promise.resolve(null);
  if(city in _cityAnchor) return Promise.resolve(_cityAnchor[city]);
  return new Promise(res=>{
    if(!map) return res(null);
    new google.maps.Geocoder().geocode({address:city},(r,st)=>{
      const a=(st==='OK'&&r&&r[0])?{lat:r[0].geometry.location.lat(),lng:r[0].geometry.location.lng()}:null;
      _cityAnchor[city]=a; res(a);
    });
  });
}
// 질의 하나를 라우팅해 검색 (국내 앵커면 카카오 우선→구글 폴백, 해외면 구글)
// 결과 배열을 반환하되, 결과가 없을 땐 배열에 .err(오류코드)를 실어 '무결과'와 '오류'를 구분하게 한다.
// 배열에는 .scope('near'·'wide')·.widened도 싣는다 — 카카오가 주변으로 좁혔는지 화면이 밝힌다(P0-1).
// opts.loose: 기준점이 도시 칸이 아니라 이 여행의 다른 날 장소다 — 국내/해외를 가르는 데만 쓰고 결과를 좁히지 않는다.
// opts.city: 도시 칸의 글자(이름 앞에 도시가 붙은 '강릉중앙시장'을 같은 이름으로 본다).
async function routedSearch(q, near, limit, opts){
  const o=opts||{};
  const korean = isKoreanSearch(q, near);   // 라우팅 판단은 lib 단일 소스
  const tag=(list,extra)=>Object.assign(list.slice(),extra);
  let err=null;
  if(korean){
    const k=await kakaoSearch(q, o.loose? null : near, limit, o.city);
    if(k.list.length){
      // 기준점 없이 한글로 친 이름이 국내에 같은 이름으로 없으면 해외의 고유명일 수 있다 —
      // 파리 여행의 '에펠탑'이 여수의 '구에펠탑'으로 담겼다(P0-1). 그때만 Google에도 묻는다(과금이라 같은 이름이 있으면 묻지 않는다).
      if(!near && !k.list.some(p=>placeNameMatch(q,p.name)===0)){
        const g=await googlePlaces(q, null, limit);
        if(g.list.some(p=>placeNameMatch(q,p.name)===0)) return tag(g.list,{scope:'wide'});
      }
      return tag(k.list,{scope:k.scope, widened:!!k.widened});
    }
    err=k.err;
  }
  const g=await googlePlaces(q, near, limit);
  if(g.list.length) return g.list;
  const out=[]; out.err=g.err||err||null;   // 무결과면 err=null, 실패면 코드
  return out;
}
// 장소 하나의 좌표 **후보들** — 도시 앵커에서 지나치게 먼 결과는 배제(오매칭 방지). 못 찾으면 빈 배열.
// ⚠️ 첫 결과를 조용히 채택하지 않는다 — 미리보기가 후보를 보여 주고 사람이 고른다.
async function geocodeCandidates(name, city, limit){
  const anchor=await cityAnchorOf(city);
  const take=limit||3;
  const cand=[`${name} ${city||''}`.trim(), name];
  const simp=simplifyName(name); if(simp && simp!==name) cand.push(simp);
  const seen=new Set();
  for(const q of cand){
    const qq=(q||'').trim(); if(!qq||seen.has(qq)) continue; seen.add(qq);
    const list=await routedSearch(qq, anchor, take);
    const near=(list||[]).filter(r=>!anchor||haversine(anchor,r)<=150);
    if(near.length) return near.slice(0,take);
  }
  return [];
}

// 직접 형식 → 구조화 (AI 불필요)

// 자연어 → 구조화 (Claude API, 브라우저 직접 호출)
async function parseAI(text){
  if(!cfg.apiKey) throw new Error('AI로 읽으려면 API 키를 입력해 주세요');
  const system=`너는 여행 일정 파서다. 사용자의 자유로운 여행 설명을 받아 JSON으로만 변환해라.
스키마: {"name":string,"start":"YYYY-MM-DD"|null,"days":[{"title":string,"mode":"car"|"taxi"|"transit"|"train"|"walk"|"bike"|"flight","startAt":"HH:MM"|null,"drive":string,"note":string,"spots":[{"name":string,"city":string,"desc":string,"opt":boolean,"stay":boolean,"legMode":"car"|"taxi"|"transit"|"train"|"walk"|"bike"|"flight"|null,"at":"HH:MM"|null,"stayMin":number|null,"cost":number|null,"cur":"KRW"|"USD"|"EUR"|"JPY"|"CNY","bookAt":"HH:MM"|null,"lat":number|null,"lng":number|null}]}]}
- stay는 숙소(호텔·에어비앤비 등)면 true.
- mode는 그날 주 이동수단: 렌터카/자차=car, 택시=taxi, 지하철·버스=transit, 기차·고속철(KTX·AVE·신칸센)=train, 비행기=flight, 걷기=walk, 자전거=bike. 언급 없으면 "car".
- legMode는 특정 구간만 수단이 다를 때 그 '도착 장소'에 지정(예: 공항→도심만 기차면 도심 장소에 "train"). 대개 null.
- startAt은 그날 시작 시각(예 "KTX 9시 출발"→"09:00"). 없으면 null.
- at은 '도착 시각 고정'(내가 정하는 계획): 그 시각에 도착하도록 못박고 싶을 때(예 "점심 12시"→"12:00", "3시에 도착"→"15:00"). 없으면 null.
- at과 bookAt 구분: at=내가 정한 도착 계획, bookAt=상대가 정한 약속(예매·공연·투어처럼 시각이 외부에서 정해진 것). 둘 다 24시간 표기 "HH:MM".
- stayMin은 장소 체류시간(분). "알함브라 3시간"→180, "1시간"→60. 언급 없으면 null(= 머무는 시간을 계산에 넣지 않음).
- cost는 예상 비용 숫자만(통화는 cur). "입장료 2만원"→20000, "$50"→50, "5000엔"→5000. 없으면 null.
- cur는 cost의 통화: "달러/$"→"USD", "유로/€"→"EUR", "엔/¥"→"JPY", "위안/元"→"CNY", 그 외(원 포함)→"KRW".
- bookAt은 '예약·입장 시각'(상대가 정한 약속 — 예매·공연·투어·식당 예약). 예 "나스르궁 14시 입장"→"14:00". 없으면 null.
- 모든 텍스트 필드는 한국어.
- 각 장소의 실제 위도/경도를 네 지식으로 채워라. 확실하지 않으면 lat/lng를 null로 둬라.
- drive는 그날 이동 정보(예: "✈️ 인천 → 다롄"), note는 그날의 팁/메모. 없으면 빈 문자열.
- opt는 "가면 좋은" 선택 코스면 true, 필수면 false.
- JSON 외의 설명·인사·코드펜스를 절대 출력하지 마라.`;
  const r=await fetch('https://api.anthropic.com/v1/messages',{
    method:'POST',
    headers:{'content-type':'application/json','x-api-key':cfg.apiKey,'anthropic-version':'2023-06-01','anthropic-dangerous-direct-browser-access':'true'},
    body:JSON.stringify({model:cfg.model,max_tokens:4000,system,messages:[{role:'user',content:text}]})
  });
  if(!r.ok){ const t=await r.text().catch(()=>''); throw new Error(`API 오류 ${r.status} · ${t.slice(0,120)}`); }
  const data=await r.json();
  return JSON.parse(extractJson(data.content?.[0]?.text||''));
}

// 저장하지 않고 물러난 붙여넣기 원문 — 다시 열면 그대로 있다. 미리보기를 취소하면 칸이 비어 고쳐 쓰려면
// 처음부터 다시 붙여넣어야 했다(2026-10-03 UX 검토). 저장하면 비운다.
let pasteKeep='';
function openPaste(){
  document.getElementById('aiToggle').checked=cfg.aiParse;
  document.getElementById('apiKey').value=cfg.apiKey||'';
  document.getElementById('apiModel').value=cfg.model||'claude-sonnet-5';
  document.getElementById('pasteText').value=pasteKeep;
  document.getElementById('pasteErr').textContent='';
  // 장소가 하나도 없는 여행에서 열면 기본은 **이 여행을 채우는 것**이다 — 빈 여행 안내의 '가진 일정 붙여넣기'가
  // 여행을 하나 더 만들어, 목록에 빈 여행과 붙여넣은 여행이 따로 남았다(2026-09-27 UX 검토).
  syncImportTarget(document.getElementById('pasteTarget'));
  syncPasteMode();
  document.getElementById('pasteModalBg').classList.add('show');
}
/** '어디에 담을까' 고르기 — 붙여넣기와 사진으로 일정 만들기가 같은 규칙을 쓴다 @param {HTMLSelectElement} sel */
function syncImportTarget(sel){
  const cur=trip();
  const empty=!!cur&&!readOnly()&&cur.days.every(d=>!d.spots.length);
  const over=sel.querySelector('option[value="overwrite"]');
  if(over) over.textContent=empty?'이 여행 채우기 (지금 비어 있어요)':'현재 여행 전체 덮어쓰기';
  // 고칠 수 없는 여행(받은 사본·보기 권한)에는 이어붙이기·덮어쓰기를 고를 수 없게 둔다 — 고르게 해 놓고 저장에서 거절하지 않는다
  const ro=readOnly();
  sel.querySelectorAll('option[value="append"],option[value="overwrite"]').forEach(o=>{ o.disabled=ro; });
  sel.value=ro?'new':empty?'overwrite':(sel.value==='overwrite'?'new':sel.value||'new');
}
function syncPasteMode(){
  const ai=document.getElementById('aiToggle').checked;
  document.getElementById('aiToggleLabel').textContent = ai?'AI로 읽기 (자연어)':'직접 형식 (AI 없이)';
  document.getElementById('aiCfg').style.display = ai?'block':'none';
  document.getElementById('fmtHelp').style.display = ai?'none':'block';
  document.getElementById('pasteModeHint').textContent = ai
    ? '자연어로 자유롭게 붙여넣으면 AI가 날짜·도시·장소·좌표를 정리해 줘요.'
    : 'AI가 준 일정을 그대로 붙여넣어도 돼요 — 마크다운·표·이모지·"오후 3시"까지 읽어요. 읽은 결과를 보여 드릴 테니 담을 것만 고르면 돼요.';
  document.getElementById('pasteText').placeholder = ai?AI_PLACEHOLDER:DIRECT_PLACEHOLDER;
}
document.getElementById('pasteBtn').onclick=openPaste;
document.getElementById('pasteMenuBtn').onclick=()=>document.getElementById('pasteBtn').click();
document.getElementById('aiToggle').onchange=()=>{ cfg.aiParse=document.getElementById('aiToggle').checked; saveCfg(); syncPasteMode(); };
document.getElementById('apiKey').oninput=e=>{ cfg.apiKey=e.target.value.trim(); saveCfg(); };
document.getElementById('apiModel').onchange=e=>{ cfg.model=e.target.value; saveCfg(); };
document.getElementById('fmtCopy').onclick=()=>{ document.getElementById('pasteText').value=document.getElementById('fmtSpec').textContent.split('\n\n규칙:')[0].trim(); };
document.getElementById('aiPromptCopy').onclick=async()=>{
  const ok=await copyText(AI_ASK_PROMPT);
  if(ok){ toast('복사했어요 — AI에게 붙여넣고, 받은 답을 그대로 여기에 붙여넣어 주세요','#3e7a4c'); return; }
  // 칸이 비었을 때만 프롬프트를 넣는다 — 써 둔 글을 프롬프트로 덮지 않는다(2026-10-03)
  const box=document.getElementById('pasteText');
  if(box.value.trim()){ toast('복사가 안 돼요 — 칸에 쓴 글이 있어 덮지 않았어요. 칸을 비우고 다시 누르면 거기에 넣어 드려요','#f4862c'); return; }
  box.value=AI_ASK_PROMPT;
  toast('복사가 안 돼서 아래 칸에 넣었어요 — 여기서 복사해 주세요','#f4862c');
};

/** 클립보드는 브라우저·권한에 따라 막힌다 — 실패를 삼키지 않고 알린다 @param {string} text */
async function copyText(text){
  try{
    if(navigator.clipboard&&navigator.clipboard.writeText){ await navigator.clipboard.writeText(text); return true; }
  }catch(e){ reportOperationalError('clipboard',e); }
  return false;
}
document.getElementById('pasteCancel').onclick=()=>{
  pasteKeep=document.getElementById('pasteText').value;   // 닫아도 써 둔 글은 남는다
  document.getElementById('pasteModalBg').classList.remove('show');
};
document.getElementById('pasteRun').onclick=runPaste;
document.getElementById('pasteText').addEventListener('input',()=>{ document.getElementById('pasteErr').textContent=''; });

/** 붙여넣기 칸 아래에 이유를 말한다 — 창을 닫지 않는다 @param {string} msg */
function pasteError(msg){ document.getElementById('pasteErr').textContent=msg; }

async function runPaste(){
  const text=document.getElementById('pasteText').value.trim();
  if(!text){ pasteError('내용을 붙여넣어 주세요'); return; }
  const target=document.getElementById('pasteTarget').value;
  let draft;
  try{
    if(cfg.aiParse){ toast('AI가 일정을 정리하는 중…','#2e5c6e'); draft=draftFromAI(await parseAI(text)); }
    else draft=TC_INTAKE.parseItinerary(text,{year:new Date().getFullYear()});
  }catch(e){ reportOperationalError('paste.parse',e); toast('일정을 해석하지 못했어요. 입력 형식과 연결 상태를 확인해 주세요','#b4342a'); return; }
  // 읽은 줄이 하나도 없으면(인사말만 붙여넣은 경우) 미리보기로 넘기지 않는다 — 빈 여행이 '만들었어요'로 생겼다(2026-10-03)
  const lines=draft&&Array.isArray(draft.days)? draft.days.reduce((n,d)=>n+((d.items||[]).length),0) : 0;
  if(!lines){ pasteError("일정으로 읽을 줄을 못 찾았어요 — 장소를 한 줄에 하나씩 적어 주세요. 예) - 13:00 도톤보리 | 오사카"); return; }
  document.getElementById('pasteModalBg').classList.remove('show');
  openPastePreview(draft,target,text);
}

/** AI 응답(이미 구조화됨)을 미리보기가 쓰는 초안 모양으로 — 같은 화면 하나로 확인한다 */
function draftFromAI(parsed){
  const days=(parsed&&parsed.days||[]).map(d=>({
    title:d.title||'', date:null, drive:d.drive||'', note:d.note||'',
    items:(d.spots||[]).map(sp=>({
      raw:sp.name||'', name:sp.name||'', city:sp.city||'', desc:sp.desc||'',
      at:sp.at||null, endAt:null, stayMin:sp.stayMin==null?null:+sp.stayMin, url:sp.bookUrl||null,
      cost:sp.cost==null?null:+sp.cost, cur:sp.cur||null, opt:!!sp.opt, stay:!!sp.stay,
      lat:sp.lat==null?null:+sp.lat, lng:sp.lng==null?null:+sp.lng,
      kind:sp.stay?'STAY':'PLACE', reasons:['AI가 장소로 읽었어요']
    }))
  }));
  return {name:parsed&&parsed.name||'', start:parsed&&parsed.start||null, startAmbiguous:false, days};
}

// ── 붙여넣기 미리보기 ──
// 밖에서 들어온 것은 확인 없이 저장하지 않는다(§유입). 여기서 담을 것을 고르고, 담기로 한 것만 좌표를 찾는다.
// 담지 않은 줄은 **버리지 않고** 그 날의 메모로 남는다.
let pv=null;   // {draft, target, kind, raw, rows:[{di,item,include,name,geo}], seq, fillGaps, nameEdited}

/**
 * 붙여넣은 것을 어디에 담는가. 대상 고르기의 '덮어쓰기'는 여행이 비어 있으면 **채우기**다 —
 * 채우기는 장소만 채우고 그 여행이 정한 이름·기간·수단은 그대로 둔다. 전에는 같은 덮어쓰기라
 * '엄마랑 후쿠오카'(3일·대중교통)가 '붙여넣은 여행'(2일·자차)이 됐다(2026-10-03 UX 검토).
 * @returns {'new'|'append'|'overwrite'|'fill'}
 */
function pasteKindOf(target){
  const cur=trip();
  if(target==='append') return 'append';
  if(target==='overwrite') return (cur&&cur.days.every(d=>!(d.spots||[]).length))? 'fill' : 'overwrite';
  return 'new';
}

function openPastePreview(draft,target,raw){
  const rows=[];
  draft.days.forEach((d,di)=>(d.items||[]).forEach(item=>rows.push({
    di, item, include:item.kind==='PLACE', name:item.name,
    geo:{state:hasLoc(item)?'ok':'idle', cands:[], pick:hasLoc(item)?{lat:item.lat,lng:item.lng,name:item.name,addr:''}:null}
  })));
  const kind=pasteKindOf(target), cur=trip();
  // 사진에서 온 초안(photo.js `buildDraft`)도 같은 미리보기를 지난다 — 확인한 것만 저장된다. 글이 아니라서 원문·'고쳐 쓰기'가 없고,
  // 위치는 사진의 것이라 이름으로 다시 찾지 않는다(이름은 사람이 적는다).
  const photo=draft.source==='PHOTO';
  pv={draft,target,kind,raw,rows,seq:0,learnedCity:'',learnedByDay:{},retried:false,fillGaps:true,nameEdited:false,photo,photoTrip:photo? photoState.tripId : null};
  document.querySelector('#pastePvBg h2').textContent=photo? '📷 사진으로 읽은 일정' : '📋 이렇게 읽었어요';
  document.getElementById('pvRawBox').hidden=photo;
  document.getElementById('pvCancel').textContent=photo? '← 사진으로' : '← 고쳐 쓰기';
  document.getElementById('pvName').placeholder=photo? PHOTO_TRIP_NAME : '붙여넣은 여행';
  document.getElementById('pvPhotoNote').hidden=!photo;
  // 채우기·덮어쓰기는 지금 여행의 이름·시작일에서 시작한다 — 비어 있는 칸으로 저장하면 '붙여넣은 여행'이 됐다.
  // 새 여행은 글의 이름, 없으면 글에 적힌 도시·첫 일자 제목으로 제안한다(늘 '붙여넣은 여행'이라 같은 이름이 쌓였다).
  const keep=kind==='fill'||kind==='overwrite';
  document.getElementById('pvName').value=kind==='fill'? (cur.name||'') : (draft.name||(keep&&cur.name)||TC_INTAKE.suggestTripName(draft)||'');
  document.getElementById('pvStart').value=kind==='fill'? (cur.start||draft.start||'') : (draft.start||(keep&&cur.start)||'');
  // 이동 수단은 새 여행 창과 같은 질문·같은 기본값이다. 이어붙이기·덮어쓰기는 지금 여행의 수단에서 시작하고,
  // 채우기는 묻지 않는다(그 여행의 수단을 그대로 둔다)
  // 지금 여행의 수단은 화면·계산이 쓰는 값이다(dayModeOf — 적지 않았으면 자차). 날것의 mode를 보면 적지 않은 여행에 대중교통을 내밀었다
  const modeSel=document.getElementById('pvMode'), curMode=cur&&cur.days[0]&&dayModeOf(cur.days[0]);
  modeSel.value=(kind!=='new' && [...modeSel.options].some(o=>o.value===curMode))? curMode : 'transit';
  document.getElementById('pvModeWrap').hidden=kind==='fill';
  document.querySelector('#pvLayout input[value="fill"]').checked=true;
  document.getElementById('pvRawText').textContent=raw;
  renderPastePreview();
  document.getElementById('pastePvBg').classList.add('show');
  pvGeocodeAll();
  if(photo) pvNamePhotoRows();
}

/** 지금 고른 대로 일자를 놓으면 — 글의 날짜가 건너뛸 때 빈 날을 넣을지(intake `dayLayout`) */
function pvLayout(){ return TC_INTAKE.dayLayout(pv.draft.days, pv.fillGaps); }

/** 'YYYY-MM-DD' + n일. 시작일이 없거나 이상하면 '' @param {string} iso @param {number} n */
function pvDateAt(iso,n){
  const base=Date.parse(String(iso||'')+'T00:00:00Z');
  return isFinite(base)? new Date(base+n*86400000).toISOString().slice(0,10) : '';
}

/**
 * 위에 한 줄로 말하는 요약. ⚠️ 아직 찾는 중인 줄을 '못 찾음'으로 세지 않는다 — 검색을 시작하기도 전에
 * '위치 못 찾음 15곳'이라고 해 실패로 읽혔다(2026-10-03). 찾는 동안은 몇 곳째인지를 말한다.
 */
function pvSummaryText(){
  const kept=pv.rows.filter(r=>r.include);
  const dropped=pv.rows.length-kept.length;
  const memo=dropped?` · 메모로 남길 줄 ${dropped}개`:'';
  if(!kept.length) return `담을 장소가 없어요 — 아래에서 담을 줄을 골라 주세요${memo}`;
  const looking=kept.filter(r=>!r.geo.pick && r.name && r.geo.state!=='done').length;
  if(looking) return `담을 장소 ${kept.length}곳 · 위치 찾는 중 (${kept.length-looking}/${kept.length})${memo}`;
  const noloc=kept.filter(r=>!r.geo.pick).length;
  return `담을 장소 ${kept.length}곳${noloc?` · 위치 못 찾음 ${noloc}곳`:''}${memo}`;
}

/** 어디에 담는가 — 덮어쓰기는 지우는 동작이라 몇 곳이 바뀌는지 저장 전에 말한다(2026-10-03) */
function pvTargetText(lay){
  const cur=trip(), name=cur? `'${cur.name||'이 여행'}'` : '';
  if(pv.kind==='fill'){
    const more=lay.total-cur.days.length;
    return `${name}에 장소만 채워요 — 이름·기간·이동 수단은 그대로예요${more>0?` (글이 ${lay.total}일이라 ${more}일을 뒤에 더해요)`:''}`;
  }
  if(pv.kind==='append') return `${name} 뒤에 ${lay.total}일을 이어 붙여요`;
  if(pv.kind==='overwrite'){
    const had=cur.days.reduce((n,d)=>n+(d.spots||[]).length,0);
    return `⚠️ ${name}의 일정 ${had}곳을 지우고 이 내용으로 바꿔요 — 바꾼 뒤 '되돌리기'로 돌아올 수 있어요`;
  }
  return '새 여행으로 만들어요';
}
const PV_RUN_LABEL={new:'담은 것으로 만들기',fill:'이 여행에 채우기',append:'이어 붙이기',overwrite:'일정 바꾸기'};

/** 시작일 안내 — 비워 두면 오늘이 되는 것을 미리 말한다(2026-10-03 — 다음 달 여행이 오늘 여행처럼 보였다) */
function pvStartWarnText(){
  const start=document.getElementById('pvStart').value;
  if(!start) return pv.kind==='new'? `글에 날짜가 없어요 — 비워 두면 오늘(${mdLabel(todayISO())})부터로 잡아요. 여행 날짜를 골라 주세요.` : '';
  return (pv.draft.startAmbiguous && start===pv.draft.start)? '연도가 글에 없어서 올해로 봤어요 — 맞는지 확인해 주세요.' : '';
}

function renderPastePreview(){
  const lay=pvLayout();
  const kept=pv.rows.filter(r=>r.include).length;
  document.getElementById('pvSummary').textContent=pvSummaryText();
  const note=document.getElementById('pvTargetNote');
  note.textContent=pvTargetText(lay);
  note.classList.toggle('warn',pv.kind==='overwrite');
  const run=document.getElementById('pvRun');
  run.textContent=PV_RUN_LABEL[pv.kind];
  run.disabled=!kept;   // 담을 장소가 없으면 빈 여행을 만들지 않는다
  document.getElementById('pvStartWarn').textContent=pvStartWarnText();
  // 일자 머리글을 못 찾아 한 날로 읽었으면 그렇다고 말한다 — 사흘치가 말없이 하루로 합쳐졌다(2026-10-03)
  const undivided=document.getElementById('pvUndivided');
  undivided.hidden=!(pv.draft.undivided && pv.rows.length>1);
  undivided.textContent=undivided.hidden? '' : "일자 구분('## Day 2'·'11월 13일' 같은 머리글)을 못 찾아 한 날로 읽었어요 — 여러 날이면 '← 고쳐 쓰기'로 돌아가 머리글을 넣어 주세요.";
  // 글의 날짜가 건너뛰면 빈 날을 넣을지 고르게 한다 — 경고만 하고 고칠 길이 없었다(2026-10-03)
  const box=document.getElementById('pvLayout');
  box.hidden=!lay.gaps.length;
  document.getElementById('pvLayoutText').textContent=lay.gaps.length
    ? `글의 날짜 사이에 일정이 없는 날이 있어요 (${lay.gaps.map(g=>mdLabel(g.from)+(g.count>1?` 외 ${g.count-1}일`:'')).join(', ')})`
    : '';
  const start=document.getElementById('pvStart').value;
  const list=document.getElementById('pvList');
  list.innerHTML='';
  pv.draft.days.forEach((d,di)=>{
    for(let k=(di? lay.at[di-1]+1 : 0); k<lay.at[di]; k++){   // 넣기로 한 빈 날
      const gap=document.createElement('div');
      gap.className='pvGapDay';
      const iso=pvDateAt(start,k);
      gap.textContent=`Day ${k+1}${iso?` · ${mdLabel(iso)}`:''} — 빈 날`;
      list.appendChild(gap);
    }
    const head=document.createElement('div');
    head.className='pvDay';
    head.textContent=`Day ${lay.at[di]+1}${d.date?` · ${mdLabel(d.date)}`:''}${d.title?` — ${d.title}`:''}${pvDateNote(di,lay)}`;
    list.appendChild(head);
    // 글에 적힌 요일과 날짜가 다르면 말한다 — 어느 쪽이 틀렸는지는 모르니 고치지 않는다(intake `weekdayMismatchOf`)
    if(d.weekdayMismatch){
      const warn=document.createElement('div'); warn.className='pvDayWarn'; warn.setAttribute('role','note');
      warn.textContent=`⚠️ 글에는 (${d.weekdayMismatch.written})${TC_ADAPT.josa(d.weekdayMismatch.written,'이라고','라고')} 적혀 있는데 ${mdLabel(d.date).split(' ')[0]}은 ${d.weekdayMismatch.actual}요일이에요 — 날짜를 확인해 주세요`;
      list.appendChild(warn);
    }
    pv.rows.filter(r=>r.di===di).forEach(row=>list.appendChild(pvRowEl(row)));
  });
}

/** 한 줄. inline onclick 없이 만든다(이름 이스케이프 사고 방지 — §보안) */
function pvRowEl(row){
  const el=document.createElement('div');
  el.className='pvRow'+(row.include?'':' off');

  const chk=document.createElement('input');
  chk.type='checkbox'; chk.checked=row.include;
  chk.setAttribute('aria-label',`${row.name} 담기`);
  chk.onchange=()=>{ row.include=chk.checked; renderPastePreview(); if(row.include) pvGeocodeAll(); };
  el.appendChild(chk);

  const time=document.createElement('div');
  time.className='pvTime'; time.textContent=row.item.at||row.item.timeLabel||'';   // 사진은 찍은 시각을 보이기만 한다(도착 고정이 아니다)
  el.appendChild(time);

  const body=document.createElement('div');
  body.className='pvBody';
  const name=document.createElement('input');
  name.type='text'; name.className='pvName'; name.value=row.name;
  name.setAttribute('aria-label',`Day ${row.di+1} 장소 이름`);   // 이름 없는 칸이었다(2026-10-03 P2-27)
  // 사진 줄의 위치는 사진의 것이다 — 이름을 고쳐도 그 이름으로 다시 찾지 않는다(찾으면 찍은 자리가 검색 결과의 자리로 바뀐다)
  name.oninput=()=>{ row.name=name.value.trim(); if(row.item.photo) return; row.geo={state:'idle',cands:[],pick:null}; pv.retried=false; pvDebounceGeocode(); };
  body.appendChild(name);

  const meta=document.createElement('div');
  meta.className='pvMeta';
  meta.appendChild(pvChip(row));
  if(row.item.stayMin!=null) meta.appendChild(pvTag(`${row.item.stayMin}분`));
  if(row.item.url) meta.appendChild(pvTag('링크 1개'));
  if(!row.include && row.item.reasons[0]) meta.appendChild(pvTag(row.item.reasons[0]));
  if(row.geo.cands.length>1){
    const sel=document.createElement('select');
    sel.className='pvPick';
    sel.setAttribute('aria-label',`${row.name} 위치 후보`);
    row.geo.cands.forEach((c,i)=>{
      const o=document.createElement('option');
      o.value=String(i); o.textContent=c.addr? `${c.name} — ${c.addr}` : c.name;
      sel.appendChild(o);
    });
    sel.value=String(Math.max(0,row.geo.cands.indexOf(row.geo.pick)));
    sel.onchange=()=>{ row.geo.pick=row.geo.cands[+sel.value]||null; renderPastePreview(); };
    meta.appendChild(sel);
  }
  // 근처에서 찾은 이름은 제안일 뿐이다 — 눌러야 이름이 된다. 해외는 조회마다 요금이 들어 눌렀을 때만 찾는다
  if(row.item.photo && row.include){
    const near=row.near;
    if(near && near.name && near.name!==row.name){
      const use=document.createElement('button'); use.type='button'; use.className='btn sm pvNearUse'; use.textContent='이 이름 쓰기';
      use.setAttribute('aria-label',`${row.name}의 이름을 ${near.name}${TC_ADAPT.josa(near.name,'으로','로')} 바꾸기`);
      use.onclick=()=>{ row.name=near.name; renderPastePreview(); };
      meta.appendChild(use);
    }else if(!near && !row.nearBusy && !inKorea({lat:+row.item.lat,lng:+row.item.lng})){
      const find=document.createElement('button'); find.type='button'; find.className='btn sm pvNearFind'; find.textContent='근처 이름 찾기';
      find.setAttribute('aria-label',`${row.name} 근처의 장소 이름 찾기`);
      find.onclick=()=>pvFindNear(row);
      meta.appendChild(find);
    }
  }
  body.appendChild(meta);
  if(row.item.desc){
    const desc=document.createElement('div');
    desc.className='pvMeta'; desc.textContent=row.item.desc.slice(0,120);
    body.appendChild(desc);
  }
  el.appendChild(body);
  return el;
}
function pvTag(text){ const s=document.createElement('span'); s.className='pvChip'; s.textContent=text; return s; }
function pvChip(row){
  const s=document.createElement('span');
  if(!row.include){ s.className='pvChip'; s.textContent='메모로 남김'; return s; }
  if(row.geo.state==='searching'){ s.className='pvChip wait'; s.textContent='찾는 중…'; return s; }
  if(row.item.photo && row.geo.pick){
    // 자리는 사진의 것이라 확실하고, 근처에서 찾은 이름은 추측이다 — 둘을 섞어 말하지 않는다
    const near=row.near, where=(near&&near.city)||'';
    if(row.nearBusy){ s.className='pvChip wait'; s.textContent='📍 사진 위치 · 근처 이름 찾는 중…'; return s; }
    const guess=near&&near.name&&near.name!==row.name? ` · 근처: ${near.name.length>20? near.name.slice(0,19)+'…' : near.name}` : '';
    s.className='pvChip ok'+(guess?' check':'');
    s.textContent=`📍 사진 위치${where?` · ${where}`:''}${guess}`;
    if(guess) s.title=`사진을 찍은 자리 근처에서 찾은 이름이에요 — 맞으면 '이 이름 쓰기'를 눌러 주세요`;
    return s;
  }
  if(row.geo.pick){
    // 찾은 곳의 **이름**을 보인다 — 도시만 보이면 엉뚱한 가게를 집어도 알 길이 없었다(2026-10-03 P0-1).
    // 적힌 이름 그대로면(좌표를 적어 둔 줄) 도시만 말하고, 적힌 이름과 다른 곳이면 '확인 필요'를 붙인다
    const p=row.geo.pick, where=p.city||p.addr||'', differs=!!p.name && placeNameMatch(row.name, p.name)===2;
    const full=(p.name&&p.name!==row.name)? `${p.name}${where?` · ${where}`:''}` : (where||'찾음');
    s.className='pvChip ok'+(differs?' check':''); s.title=`찾은 곳: ${full}`+(differs?' — 적힌 이름과 달라요, 확인해 주세요':'');
    s.textContent=`📍 ${full.length>34? full.slice(0,33)+'…' : full}`+(differs?' · 확인 필요':'');
    return s;
  }
  s.className='pvChip'+(row.geo.state==='done'?' no':'');
  s.textContent=row.geo.state==='done'?'위치 없음':'대기 중';
  return s;
}

let pvGeoTimer=null;
function pvDebounceGeocode(){ clearTimeout(pvGeoTimer); pvGeoTimer=setTimeout(()=>{ renderPastePreview(); pvGeocodeAll(); },600); }

/** 담기로 한 줄만 조회한다 — 활동·이동을 조회하면 할당량만 먹고 엉뚱한 좌표가 붙는다 */
async function pvGeocodeAll(){
  if(!pv) return;
  const seq=++pv.seq;
  const pass=async(row)=>{
    row.geo.state='searching'; renderPastePreview();
    const found=await geocodeCandidates(row.name, pvCityHint(row), 3);
    if(!pv||pv.seq!==seq) return false;
    row.geo.cands=found;
    row.geo.pick=found[0]||null;
    row.geo.state='done';
    // 한 곳을 찾으면 그 도시가 다음 줄의 앵커가 된다 — 같은 여행이면 대개 같은 동네다.
    // ⚠️ 공항·역은 앵커가 아니다: 첫 줄 '간사이 국제공항'의 도시(이즈미사노)가 오사카·교토의 모든 줄을 끌어당겼다(2026-10-03 P0-1).
    // 날마다 따로도 배운다 — 당일치기로 다른 도시에 가는 날(교토)은 그날 먼저 찾은 곳의 도시가 더 가깝다.
    const learn=row.geo.pick&&row.geo.pick.city&&!pvIsTransport(row);
    if(learn&&!pv.learnedCity) pv.learnedCity=row.geo.pick.city;
    if(learn&&!pv.learnedByDay[row.di]) pv.learnedByDay[row.di]=row.geo.pick.city;
    renderPastePreview();
    return true;
  };
  for(const row of pv.rows){
    if(!pv||pv.seq!==seq) return;                 // 그 사이 이름이 바뀌었거나 창이 닫혔다
    // 'searching'도 다시 본다 — 여기 오기 전의 검색(체크박스·이름 고치기로 seq가 바뀐)이 버린 줄이라, 건너뛰면
    // '찾는 중'에 영영 갇혀 요약이 끝나지 않았다(2026-10-03 검토)
    if(!row.include||row.geo.pick||row.geo.state==='done'||!row.name) continue;
    if(!(await pass(row))) return;
  }
  // 앵커를 뒤늦게 알게 됐으면, 앵커 없이 못 찾았던 줄을 한 번만 다시 본다
  if(!pv.learnedCity||pv.retried) return;
  pv.retried=true;
  for(const row of pv.rows){
    if(!pv||pv.seq!==seq) return;
    if(!row.include||row.geo.pick||!row.name||row.geo.triedWithCity) continue;
    row.geo.triedWithCity=true;
    if(!(await pass(row))) return;
  }
}
/**
 * 검색을 좁힐 도시. 순서가 곧 신뢰도다:
 *   1. 그 줄에 적힌 도시  2. **이미 찾은 장소의 도시**(같은 여행이면 대개 같은 동네다)
 *   3. 사용자가 입력한 여행 이름(글에 적힌 여행 이름)
 * ⚠️ 일자 제목에서 뽑지 않는다 — "7월 22일(목) — 쿠모바 연못·…"의 첫 낱말은 '쿠모바'이고
 *    그걸 도시로 찍으면 앵커가 엉뚱한 곳에 생겨 150km 필터가 맞는 결과까지 걷어낸다.
 *    그래서 이름 칸에 **미리 채워 둔** 이름(첫 일자 제목에서 제안한 것·지금 여행 이름)도 쓰지 않는다 — 사람이 고쳐 쓴 것만.
 */
function pvCityHint(row){
  const named=String(row&&row.item&&row.item.city||'').trim();
  if(named) return named;
  const byDay=pv.learnedByDay||{};
  if(row && byDay[row.di]) return byDay[row.di];
  if(pv.learnedCity) return pv.learnedCity;
  return String((pv.nameEdited? document.getElementById('pvName').value : '')||pv.draft.name||'').trim();
}

/** 공항·역 줄인가 — 줄 이름이나 찾은 곳의 종류로 본다. 이런 곳의 도시는 다음 줄의 검색 기준이 되지 않는다 */
function pvIsTransport(row){
  const pick=row&&row.geo&&row.geo.pick;
  const cat=spotCatOf({cat:pick&&pick.cat, name:row&&row.name})||(pick? spotCatOf({name:pick.name}) : null);
  return !!(cat && cat.id==='transport');
}
/** 그 날의 날짜가 놓일 자리와 어긋나는가 — **고치지 않는다.** 사람에게 말할 뿐이다(빈 날 넣기는 사람이 고른다) */
function pvDateNote(di,lay){
  const start=document.getElementById('pvStart').value;
  const got=pv.draft.days[di]&&pv.draft.days[di].date;
  if(!start||!got) return '';
  const expect=pvDateAt(start,(lay||pvLayout()).at[di]);
  if(!expect) return '';
  return got===expect? '' : ` · ⚠️ 글에는 ${mdLabel(got)}인데 순서로는 ${mdLabel(expect)}`;
}

// 시작일을 고치면 날짜 어긋남 안내가 그 자리에서 다시 계산된다
document.getElementById('pvStart').oninput=()=>{ if(pv) renderPastePreview(); };
// 여행 이름은 검색을 좁히는 앵커이기도 하다 — 아직 못 찾은 줄에 한 번 더 기회를 준다
document.getElementById('pvName').oninput=()=>{ if(pv){ pv.nameEdited=true; pv.retried=false; pvDebounceGeocode(); } };
document.querySelectorAll('#pvLayout input[name="pvGap"]').forEach(r=>{ r.onchange=()=>{ if(pv){ pv.fillGaps=r.value==='fill'&&r.checked; renderPastePreview(); } }; });
// 물러나면 입력 칸으로 돌아간다 — 붙여넣은 글과 고른 대상은 그대로다(Esc도 같다)
document.getElementById('pvCancel').onclick=()=>{
  if(pv&&pv.photo){ pv=null; document.getElementById('pastePvBg').classList.remove('show'); openPhotos(); return; }
  const raw=pv? pv.raw : pasteKeep;
  pv=null;
  document.getElementById('pastePvBg').classList.remove('show');
  pasteKeep=raw;
  document.getElementById('pasteText').value=raw;
  document.getElementById('pasteErr').textContent='';
  document.getElementById('pasteModalBg').classList.add('show');
};
document.getElementById('pvRun').onclick=pvCommit;

/** 같은 이름의 여행이 둘 생기지 않게 — `mark`가 있으면 '(가져옴)', 없으면 '(2)'부터 붙인다
 * @param {string} base @param {string=} mark @returns {string} */
function distinctTripName(base,mark){
  const names=new Set(store.trips.map(t=>t.name));
  if(!names.has(base)) return base;
  for(let i=1;i<100;i++){
    const name=`${base} (${mark? (i===1? mark : `${mark} ${i}`) : i+1})`;
    if(!names.has(name)) return name;
  }
  return base;
}

/**
 * 빈 여행 '채우기' — 장소만 채우고 그 여행이 정한 것(이름·시작일·날마다의 수단·시작 시각·시간대)은 그대로 둔다.
 * 글이 더 길면 모자라는 날을 뒤에 더하고(첫날의 수단을 잇는다), 짧으면 남는 날은 빈 채로 둔다.
 * @param {any[]} have 지금 여행의 날 @param {any[]} got 붙여넣은 날(정규화됨) @returns {any[]}
 */
function fillTripDays(have,got){
  const out=[], baseMode=have[0]&&have[0].mode;
  for(let i=0;i<Math.max(have.length,got.length);i++){
    const h=have[i], g=got[i];
    if(!g){ out.push(h); continue; }
    if(!h){ const d=Object.assign({},g); if(baseMode) d.mode=baseMode; else delete d.mode; out.push(d); continue; }
    out.push(Object.assign({},h,{
      title:h.title||g.title, drive:h.drive||g.drive,
      note:[h.note,g.note].filter(Boolean).join('\n'),
      spots:[...(h.spots||[]),...g.spots]
    }));
  }
  return out;
}

/** 담기로 한 것만 여행이 된다. 담지 않은 줄은 그 날 메모로 남는다 */
function pvCommit(){
  if(!pv) return;
  const lay=pvLayout(), kind=pv.kind;
  // 넣기로 한 빈 날은 빈 일자로 남는다(dayLayout)
  const days=Array.from({length:lay.total},()=>({title:'',drive:'',note:'',spots:[]}));
  pv.draft.days.forEach((d,di)=>{
    const rows=pv.rows.filter(r=>r.di===di);
    const notes=[d.note||''];
    const spots=[];
    rows.forEach(r=>{
      // 원문 그대로가 아니라 꾸밈을 걷은 글로 남긴다 — 메모에 '**오전:**'가 날것으로 남았다(2026-10-03)
      if(!r.include){ notes.push(`· ${TC_INTAKE.stripDecor(r.item.raw)}`); return; }
      const pick=r.geo.pick;
      spots.push({
        name:r.name, city:r.item.city||(pick&&pick.city)||(r.near&&r.near.city)||'', desc:r.item.desc||'',
        opt:r.item.opt, stay:r.item.stay, at:r.item.at||undefined,
        stayMin:r.item.stayMin, cost:r.item.cost, cur:r.item.cur||undefined,
        bookUrl:r.item.url||undefined,
        lat:pick?pick.lat:(r.item.lat==null?null:r.item.lat),
        lng:pick?pick.lng:(r.item.lng==null?null:r.item.lng),
        kakaoId:pick&&pick.kakaoId||undefined
      });
    });
    days[lay.at[di]]={title:d.title||'', drive:d.drive||'', note:notes.filter(Boolean).join('\n'), spots};
  });
  const mode=kind==='fill'? null : document.getElementById('pvMode').value;
  if(mode) days.forEach(d=>{ d.mode=mode; });
  const name=document.getElementById('pvName').value.trim();
  const start=document.getElementById('pvStart').value.trim();
  const parsedDays=normalizeDraftDays(days);
  const fromPhoto=!!pv.photo, fallbackName=fromPhoto? PHOTO_TRIP_NAME : '붙여넣은 여행';
  const checked=validateTripPayload({name:name||fallbackName,start,days:parsedDays});
  if(!checked.ok){ reportOperationalError('paste.invalid',new Error('validation')); toast(checked.error,'#b4342a'); return; }
  const parsed=checked.value;
  if(kind!=='new' && !guardEdit()) return;   // 보기 권한 여행에는 이어붙이기·덮어쓰기를 못 한다
  const cur=trip(), snap=snapshot();
  let nextTrip;
  if(kind==='append'){
    nextTrip=Object.assign({},cur,{days:[...cur.days,...parsed.days],start:cur.start||parsed.start||''});
  }else if(kind==='fill'){
    nextTrip=Object.assign({},cur,{days:fillTripDays(cur.days,parsed.days),name:name||cur.name,start:start||cur.start||''});
  }else if(kind==='overwrite'){
    nextTrip=Object.assign({},cur,{days:parsed.days,name:name||cur.name,start:start||cur.start||''});
  }else{
    // 사람이 고친 이름은 그대로, 제안한 이름·기본 이름은 겹치면 번호를 붙인다
    const base=name||fallbackName;
    nextTrip=Object.assign({},parsed,{id:uid(),name:pv.nameEdited&&name? name : distinctTripName(base),start:parsed.start||todayISO()});
  }
  // 기존 여행과 결합한 최종 문서도 다시 검증해 append가 전체 한도를 넘는 경우 부분 적용을 막는다.
  const finalResult=validateTripPayload(nextTrip);
  if(!finalResult.ok){ reportOperationalError('paste.combined.invalid',new Error('validation')); toast(finalResult.error,'#b4342a'); return; }
  // 받은 사본을 보던 중이면(여기까지 오는 것은 '새 여행'뿐이다) 보기를 끝내야 저장된다 — 예전에는 '초안 생성 완료'라고
  // 말해 놓고 아무것도 바뀌지 않았고, 그 여행은 나중에 '내 여행으로 저장'과 함께 나타났다(leaveViewMode 주석).
  leaveViewMode();
  const finalTrip=finalResult.value, existing=store.trips.findIndex(t=>t.id===finalTrip.id);
  if(existing>=0) store.trips[existing]=finalTrip; else store.trips.push(finalTrip);
  store.activeId=finalTrip.id;
  const placed=parsed.days.reduce((n,d)=>n+d.spots.length,0);
  const noloc=parsed.days.reduce((n,d)=>n+d.spots.filter(sp=>!hasLoc(sp)).length,0);
  // 사진으로 새 여행을 만들면 그 사진 기록도 새 여행에서 보인다(올렸던 여행에도 그대로 남는다)
  if(fromPhoto && kind==='new') carryPhotoTrail(pv.photoTrip, finalTrip.id);
  const keepPaste=fromPhoto? pasteKeep : '';   // 사진으로 만든 것이 써 두던 붙여넣기 글을 지우지 않는다
  pv=null; pasteKeep=keepPaste;
  document.getElementById('pastePvBg').classList.remove('show');
  commit(()=>{ activeDay=0; }, {fit:fitEntry});
  const what=kind==='fill'? `${placed}곳을 채웠어요` : kind==='append'? `${parsed.days.length}일을 이어 붙였어요`
    : kind==='overwrite'? `일정을 바꿨어요 · ${placed}곳` : `'${finalTrip.name}'${TC_ADAPT.josa(finalTrip.name,'을','를')} 만들었어요 · ${placed}곳${start?'':' · 시작일은 오늘로 잡았어요'}`;
  // 있던 여행을 바꾼 것은 그 자리에서 되돌릴 수 있다 — 덮어쓰기는 확인 없이 3곳이 1곳이 됐다(2026-10-03)
  toast(`${what}${noloc?` · ${noloc}곳은 위치 미지정 (카드에서 📍 지정)`:''}`, noloc?'#f4862c':'#3e7a4c',
    kind==='new'? undefined : {label:'되돌리기', fn:()=>undoWith(snap)});
}

// ───────────────── 사진 기록 (찍은 곳과 지나온 순서) ─────────────────
// 사진의 메타 정보(EXIF)에서 촬영 시각과 위치만 읽어 지도에 '찍은 곳'과 그 순서를 그린다. 읽기·묶기·초안은 photo.js(순수·테스트 대상)에
// 있고 여기는 파일 읽기·보관·표시만 한다.
//  · 사진 원본은 어디로도 보내지 않는다(§유입). 남기는 것은 시각·위치·작은 미리보기뿐이고, 그것도 이 기기의 IndexedDB에만 둔다 —
//    여행 문서에 넣지 않으므로 동기화·공유 링크·일행에게 가지 않는다(위치가 든 개인 기록이다).
//  · 일정으로 만드는 것은 붙여넣기와 같은 미리보기를 지난다 — 확인한 것만 저장된다.
//  · 선은 찍은 곳을 시간순으로 이은 것이다. 실제로 지나간 길이 아니라는 것을 범례와 창이 말한다.
/** 사진 기록을 붙일 여행 — 받은 사본(#v=)은 내 여행이 아니라 붙이지 않는다 @returns {string|null} */
function photoTripId(){ const t=viewMode? null : trip(); return (t&&t.id)? String(t.id) : null; }

/** @returns {Promise<IDBDatabase|null>} 못 여는 브라우저(사생활 보호 창 등)는 null — 그때는 메모리에만 둔다 */
function photoDb(){
  if(_photoDb) return _photoDb;
  _photoDb=new Promise(resolve=>{
    try{
      if(typeof indexedDB==='undefined' || !indexedDB){ resolve(null); return; }
      const req=indexedDB.open(PHOTO_DB,1);
      req.onupgradeneeded=()=>{
        const db=req.result;
        if(!db.objectStoreNames.contains(PHOTO_STORE)) db.createObjectStore(PHOTO_STORE,{keyPath:'key'}).createIndex('tripId','tripId');
      };
      req.onsuccess=()=>resolve(req.result);
      req.onerror=()=>{ reportOperationalError('photo.db',req.error); resolve(null); };
      req.onblocked=()=>resolve(null);
    }catch(e){ reportOperationalError('photo.db',e); resolve(null); }
  });
  return _photoDb;
}
/** 한 트랜잭션. 실패는 삼키지 않고 기록하되 화면을 멈추지 않는다 — 기록은 메모리에 남아 있다 @returns {Promise<any>} 실패는 null */
function photoDbRun(mode, fn){
  return photoDb().then(db=>{
    if(!db) return null;
    return new Promise(resolve=>{
      try{
        const tx=db.transaction(PHOTO_STORE,mode), req=fn(tx.objectStore(PHOTO_STORE));
        tx.oncomplete=()=>resolve(req? req.result : true);
        tx.onerror=tx.onabort=()=>{ reportOperationalError('photo.tx',tx.error); resolve(null); };
      }catch(e){ reportOperationalError('photo.tx',e); resolve(null); }
    });
  });
}
function photoDbLoad(tripId){ return photoDbRun('readonly', s=>s.index('tripId').getAll(tripId)); }
function photoDbPut(tripId, points){ return photoDbRun('readwrite', s=>{ points.forEach(p=>s.put(Object.assign({}, p, {key:tripId+'|'+p.id, tripId}))); }); }
function photoDbDelete(tripId, ids){ return photoDbRun('readwrite', s=>{ ids.forEach(id=>s.delete(tripId+'|'+id)); }); }

/** 메모리의 기록을 바꾼다 — 묶음(trail)은 여기서만 다시 만든다 */
function setPhotoPoints(points){
  photoState.points=TC_PHOTO.sortPoints(points);
  photoState.trail=TC_PHOTO.buildTrail(photoState.points);
  _phSig='';
}
/**
 * 지금 여행의 사진 기록을 메모리에 맞춘다 — 여행이 바뀌면 그 여행의 것을 읽는다. render()가 부른다.
 * 다 읽으면 다시 그린다(render는 저장하지 않는다 — 그리기만 한다).
 */
function ensurePhotoTrail(){
  const id=photoTripId();
  if(photoState.tripId===id) return;
  photoState={tripId:id, points:[], trail:TC_PHOTO.buildTrail([]), show:photoState.show, persisted:true};
  _phSig='';
  if(!id) return;
  photoDbLoad(id).then(rows=>{
    if(photoState.tripId!==id || !Array.isArray(rows) || !rows.length) return;
    const have=new Set(photoState.points.map(p=>p.id));
    const got=rows.map(TC_PHOTO.normalizePoint).filter(p=>p&&!have.has(p.id));   // 저장소의 것도 밖에서 온 것처럼 다시 거른다
    if(!got.length) return;
    setPhotoPoints(photoState.points.concat(got));
    bgRender(render);
    if(document.getElementById('photoModalBg').classList.contains('show')) renderPhotoPanel();
  });
}
/** 그 범위(0=전체, N=N일차)에 보일 묶음 @param {number} ad */
function photoScope(ad){
  const t=trip();
  return TC_PHOTO.trailInScope(photoState.trail, {start:t&&t.start, dayCount:t? t.days.length : 0, activeDay:ad});
}
/** 지금 지도에 보이는 '찍은 곳' — 꺼 두었으면 없다 */
function photoStopsShown(){
  if(!photoState.show || !photoState.trail.photos) return [];
  const s=photoScope(activeDay);
  return s.days.flatMap(d=>d.stops).concat(s.undated);
}
/** 맞춤에 쓸 점들 [[lat,lng],…] @param {number} ad 0=전체, N=N일차 */
function photoPts(ad){
  if(!photoState.show || !photoState.trail.photos) return [];
  const s=photoScope(ad);
  return s.days.flatMap(d=>d.stops).concat(s.undated).map(p=>[p.lat,p.lng]);
}
function photoKm(km){ return km<10? `${km.toFixed(1)}km` : fmtKm(km); }

function clearPhotoOverlays(){
  photoOverlays.forEach(o=>o.h.remove()); photoOverlays=[];
  _phSig='';
}
/** 사진 기록을 지도에 얹는다 — 날마다 찍은 순서대로 가는 선 하나, 찍은 곳마다 미리보기 핀 하나. 같은 입력이면 다시 만들지 않는다 */
function drawPhotoTrail(){
  if(!ME().ready()) return;
  const scope=photoState.show? photoScope(activeDay) : {days:[],undated:[]};
  const sig=[engine, activeDay, photoState.tripId, photoState.show?1:0, scope.undated.map(s=>s.id).join(','),
    ...scope.days.map(d=>d.date+':'+d.stops.map(s=>s.id+'/'+s.count).join(','))].join('|');
  if(sig===_phSig) return;
  clearPhotoOverlays();
  _phSig=sig;
  scope.days.forEach(d=>{
    if(d.stops.length>1) photoOverlays.push({h:ME().polyline(d.stops.map(s=>({lat:s.lat,lng:s.lng})), {color:PHOTO_LINE, opacity:.9, weight:2})});
    d.stops.forEach((s,i)=>addPhotoPin(s, i+1));
  });
  scope.undated.forEach(s=>addPhotoPin(s, 0));
}
/** '10/25 (일) 10:12–10:40 · 사진 5장' @param {any} stop */
function photoStopLabel(stop){
  const when=[stop.date? mdLabel(stop.date) : '', TC_PHOTO.timeSpanLabel(stop)].filter(Boolean).join(' ');
  return `${when||'찍은 시각 없음'} · 사진 ${stop.count}장`;
}
/** 찍은 곳 핀 — 일정의 번호 핀(동그라미)과 헷갈리지 않게 네모난 미리보기다. 번호는 그 날 찍은 순서 */
function addPhotoPin(stop, order){
  const el=document.createElement('div');
  el.className='photoPin'+(order? '' : ' undated');
  if(stop.thumb){ const img=document.createElement('img'); img.src=stop.thumb; img.alt=''; img.draggable=false; el.appendChild(img); }
  else el.appendChild(document.createTextNode('📷'));
  if(order){ const n=document.createElement('span'); n.className='photoPinN'; n.textContent=String(order); el.appendChild(n); }
  el.title=photoStopLabel(stop);
  /** @type {any} */ let h=null;
  h=ME().marker(stop.lat, stop.lng, el, ()=>openPhotoStop(stop, h), 0);   // 일정 핀(1 이상)보다 아래
  photoOverlays.push({h});
}
/** 찍은 곳을 누르면 — 언제·몇 장인지와 미리보기, 그리고 기록에서 빼는 길 */
function openPhotoStop(stop, handle){
  const ids=new Set(stop.ids);
  const thumbs=photoState.points.filter(p=>ids.has(p.id)&&p.thumb).slice(0,6)
    .map(p=>`<img src="${escAttr(p.thumb)}" alt="">`).join('');
  const more=stop.count>6? `<span class="photoMore">외 ${stop.count-6}장</span>` : '';
  const html=`<h3>📷 ${esc(photoStopLabel(stop))}</h3>`
    +(thumbs? `<div class="photoStrip">${thumbs}${more}</div>` : '')
    +`<button type="button" class="btn sm" onclick="removePhotoStop('${escAttr(stop.id)}')">기록에서 빼기</button>`;
  panToVisible(stop.lat, stop.lng);   // 가장자리의 핀은 말풍선이 지도 밖으로 잘린다 — 보이는 곳 가운데로 데려온 뒤 연다
  ME().openPopup(html, stop.lat, stop.lng, handle);
}
/** 찍은 곳 하나를 기록에서 뺀다 — 일정은 건드리지 않는다. 토스트로 되돌린다 @param {string} stopId */
function removePhotoStop(stopId){
  const all=photoState.trail.days.flatMap(d=>d.stops).concat(photoState.trail.undated);
  const stop=all.find(s=>s.id===stopId); if(!stop) return;
  ME().closePopup();
  dropPhotoPoints(stop.ids, `사진 ${stop.count}장을 기록에서 뺐어요`);
}
/** @param {string[]} idList @param {string} msg */
function dropPhotoPoints(idList, msg){
  const tripId=photoState.tripId, ids=new Set(idList);
  const gone=photoState.points.filter(p=>ids.has(p.id));
  if(!tripId || !gone.length) return;
  setPhotoPoints(photoState.points.filter(p=>!ids.has(p.id)));
  photoDbDelete(tripId, gone.map(p=>p.id));
  render();
  if(document.getElementById('photoModalBg').classList.contains('show')) renderPhotoPanel('');
  toast(msg, '#4f4740', {label:'되돌리기', fn:()=>{
    if(photoState.tripId!==tripId) return;   // 그 사이 다른 여행으로 갔다 — 그 여행의 기록에 섞지 않는다
    const have=new Set(photoState.points.map(p=>p.id));
    const back=gone.filter(p=>!have.has(p.id));
    setPhotoPoints(photoState.points.concat(back));
    photoDbPut(tripId, back);
    render();
    if(document.getElementById('photoModalBg').classList.contains('show')) renderPhotoPanel('');
  }});
}

/** @param {Blob} blob @returns {Promise<ArrayBuffer>} */
function blobBytes(blob){
  if(typeof blob.arrayBuffer==='function') return blob.arrayBuffer();
  return new Promise((resolve,reject)=>{
    const r=new FileReader();
    r.onload=()=>resolve(/** @type {ArrayBuffer} */(r.result)); r.onerror=()=>reject(r.error);
    r.readAsArrayBuffer(blob);
  });
}
/**
 * 지도 핀에 쓸 작은 미리보기(긴 변 96px JPEG). 캔버스로 다시 그리므로 원본의 메타 정보는 따라오지 않는다.
 * 브라우저가 못 그리는 형식(크롬의 HEIC 등)은 빈 문자열 — 핀은 📷로 남는다.
 * @param {Blob} file @returns {Promise<string>}
 */
function photoThumb(file){
  return new Promise(resolve=>{
    let url='', timer=null, settled=false;
    const done=(/** @type {string} */v)=>{ if(settled) return; settled=true; clearTimeout(timer); if(url){ try{ URL.revokeObjectURL(url); }catch(_){ } } resolve(v); };
    try{
      if(typeof URL==='undefined' || typeof URL.createObjectURL!=='function'){ resolve(''); return; }
      url=URL.createObjectURL(file);
      const img=new Image();
      timer=setTimeout(()=>done(''), 8000);
      img.onload=()=>{
        try{
          const w=img.naturalWidth, h=img.naturalHeight, k=Math.min(1, 96/Math.max(w,h,1));
          const c=document.createElement('canvas'); c.width=Math.max(1,Math.round(w*k)); c.height=Math.max(1,Math.round(h*k));
          const g=c.getContext('2d'); if(!g){ done(''); return; }
          g.drawImage(img,0,0,c.width,c.height);
          done(c.toDataURL('image/jpeg',.72));
        }catch(e){ done(''); }
      };
      img.onerror=()=>done('');
      img.src=url;
    }catch(e){ done(''); }
  });
}

/**
 * 고른 사진들을 읽어 기록에 더한다. 한 장씩 차례로 — 큰 사진 수십 장을 한꺼번에 풀면 폰이 버틴다고 장담 못 한다.
 * 위치가 없는 사진은 버리지 않고 **몇 장이었는지 말한다**(지도에 올릴 수가 없을 뿐이다).
 * @param {ArrayLike<File>} fileList
 */
async function importPhotoFiles(fileList){
  const files=Array.from(fileList||[]), tripId=photoTripId();
  if(!files.length || !tripId || photoBusy) return;
  ensurePhotoTrail();
  photoBusy=true; renderPhotoPanel();
  const status=document.getElementById('photoStatus');
  const have=new Set(photoState.points.map(p=>p.id)), added=[];
  let noLoc=0, dup=0, over=0;
  try{
    for(let i=0;i<files.length;i++){
      const f=files[i];
      status.textContent=`사진 읽는 중… (${i+1}/${files.length})`;
      let info=null;
      try{
        const part=TC_PHOTO.headOnly(f.name,f.type)? f.slice(0, TC_PHOTO.PHOTO_CFG.headBytes) : f;   // JPEG는 앞부분만
        info=TC_PHOTO.readExif(await blobBytes(part));
      }catch(e){ reportOperationalError('photo.read',e); }
      if(photoState.tripId!==tripId) return;   // 읽는 사이 다른 여행으로 갔다 — 그 여행에 붙이지 않는다
      if(!info || info.lat==null || info.lng==null){ noLoc++; continue; }
      const id=TC_PHOTO.pointId({name:f.name, size:f.size, takenAt:info.takenAt, lat:info.lat, lng:info.lng});
      if(have.has(id)){ dup++; continue; }
      if(have.size>=TC_PHOTO.PHOTO_CFG.maxPoints){ over++; continue; }
      const point=TC_PHOTO.normalizePoint({id, name:f.name, lat:info.lat, lng:info.lng, takenAt:info.takenAt, offsetMin:info.offsetMin, thumb:await photoThumb(f)});
      if(photoState.tripId!==tripId) return;
      if(point){ have.add(id); added.push(point); }
    }
    if(added.length){
      setPhotoPoints(photoState.points.concat(added));
      photoState.persisted=!!(await photoDbPut(tripId, added));
      setPhotoLayer(true);
      render();
      fitTo(photoPts(activeDay).length? photoPts(activeDay) : photoPts(0), 64, 15);
    }
  }finally{
    photoBusy=false;
    if(photoState.tripId===tripId) renderPhotoPanel(photoImportText(files.length, added.length, noLoc, dup, over));
  }
}
/** 올린 결과 한 문장 — 못 올린 것을 숨기지 않는다 */
function photoImportText(total, added, noLoc, dup, over){
  const parts=[added? `${total}장 중 ${added}장을 지도에 올렸어요` : `지도에 올릴 수 있는 사진이 없었어요 (${total}장)`];
  if(noLoc) parts.push(`${noLoc}장은 위치 정보가 없어요`);
  if(dup) parts.push(`${dup}장은 이미 올린 사진이에요`);
  if(over) parts.push(`${over}장은 한 여행에 담을 수 있는 수(${TC_PHOTO.PHOTO_CFG.maxPoints}장)를 넘었어요`);
  const tip=noLoc&&!added? ' — 메신저로 받은 사진·화면 캡처에는 위치가 없어요. 폰의 사진 앱에서 고르거나 원본 파일로 올려 보세요.' : '';
  return parts.join(' · ')+tip;
}
/** 지도에 사진 기록을 보일지 — 고른 것은 이 기기에 남는다(tripcanvas_cfg) @param {boolean} on */
function setPhotoLayer(on){
  if(photoState.show===!!on) return;
  photoState.show=!!on; cfg.photoLayer=!!on; saveCfg();
  _phSig='';
}

function openPhotos(){
  document.getElementById('hdrMenu').classList.remove('open');
  if(viewMode){ toast("받은 사본에는 사진을 올릴 수 없어요 — '내 여행으로 저장'한 뒤에 올려 주세요",'#4f4740'); return; }
  ensurePhotoTrail();
  syncImportTarget(/** @type {HTMLSelectElement} */(document.getElementById('photoTarget')));
  renderPhotoPanel('');
  document.getElementById('photoModalBg').classList.add('show');
}
/** @param {string} [note] 상태 줄에 말할 것 — 주지 않으면 지금 것을 둔다 */
function renderPhotoPanel(note){
  const t=trip(), sum=TC_PHOTO.trailSummary(photoState.trail, t.start, t.days.length);
  if(note!=null) document.getElementById('photoStatus').textContent=note;
  const list=document.getElementById('photoList'); list.innerHTML='';
  sum.rows.forEach(r=>{
    const row=document.createElement('div'); row.className='photoRow';
    const text=document.createElement('div'); text.className='photoRowText';
    const head=document.createElement('b');
    head.textContent=mdLabel(r.date)+(r.dayIndex>=0? ` · Day ${r.dayIndex+1}` : (t.start? ' · 여행 기간 밖' : ''));
    const sub=document.createElement('span');
    sub.textContent=`찍은 곳 ${r.stops} · 사진 ${r.photos}장`+(r.stops>1? ` · 이은 거리 약 ${photoKm(r.km)}` : '');
    text.append(head, sub);
    const go=document.createElement('button'); go.type='button'; go.className='btn sm'; go.textContent='지도에서 보기';
    go.setAttribute('aria-label',`${mdLabel(r.date)} 사진 지도에서 보기`);
    go.onclick=()=>showPhotoDay(r.date, r.dayIndex);
    row.append(text, go); list.appendChild(row);
  });
  list.hidden=!sum.rows.length;
  const notes=[];
  if(sum.outside) notes.push(`여행 기간 밖에 찍은 사진 ${sum.outside}장은 '전체'에서만 보여요.`);
  if(sum.undated) notes.push(`찍은 시각이 없는 사진 ${sum.undated}장은 점으로만 보여요 — 순서를 몰라 선에 잇지 않아요.`);
  if(sum.photos && !photoState.persisted) notes.push('이 브라우저는 기록을 보관하지 못해요 — 창을 닫으면 사라져요.');
  const notesEl=document.getElementById('photoNotes'); notesEl.textContent=notes.join(' '); notesEl.hidden=!notes.length;
  document.getElementById('photoHave').hidden=!sum.photos;
  /** @type {HTMLInputElement} */(document.getElementById('photoShow')).checked=photoState.show;
  document.getElementById('photoPlanBox').hidden=!sum.rows.length;   // 일정으로 만들 것은 시각과 위치가 다 있는 사진이다
  const pick=/** @type {HTMLButtonElement} */(document.getElementById('photoPick'));
  pick.textContent=sum.photos? '사진 더 올리기' : '사진 고르기'; pick.disabled=photoBusy;
  /** @type {HTMLButtonElement} */(document.getElementById('photoToPlan')).disabled=photoBusy;
  const clear=/** @type {HTMLButtonElement} */(document.getElementById('photoClear'));
  clear.disabled=photoBusy; clear.hidden=!sum.photos;
}
/** 그 날 찍은 곳으로 지도를 옮긴다 — 여행의 날이면 그 날 범위로, 기간 밖이면 '전체'에서 @param {string} date @param {number} di */
function showPhotoDay(date, di){
  document.getElementById('photoModalBg').classList.remove('show');
  setPhotoLayer(true);
  const day=photoState.trail.days.find(d=>d.date===date);
  const pts=day? day.stops.map(s=>[s.lat,s.lng]) : [];
  setDayScope(di>=0? di+1 : 0, ()=>fitTo(pts,64,15));
}
/** 찍은 곳으로 일정 초안을 만들어 미리보기로 넘긴다 — 여기서는 아무것도 저장하지 않는다 */
function photoToPlan(){
  const draft=TC_PHOTO.buildDraft(photoState.trail);
  if(!draft.days.length){ renderPhotoPanel('일정으로 만들려면 찍은 시각과 위치가 둘 다 있는 사진이 필요해요'); return; }
  const target=/** @type {HTMLSelectElement} */(document.getElementById('photoTarget')).value;
  document.getElementById('photoModalBg').classList.remove('show');
  openPastePreview(draft, target, '');
}
/**
 * 사진으로 새 여행을 만들면 그 기록을 새 여행에도 둔다 — 만든 여행을 열었는데 사진이 없으면 방금 본 것이 사라진 것이다.
 * 올렸던 여행의 기록은 그대로 둔다(옮기지 않고 한 벌 더). commit()의 render가 새 여행 id로 저장소를 다시 읽기 전에 메모리를 맞춘다.
 * @param {string|null} fromId @param {string} toId
 */
function carryPhotoTrail(fromId, toId){
  if(!fromId || !toId || fromId===toId || photoState.tripId!==fromId || !photoState.points.length) return;
  const points=photoState.points.slice();
  photoState={tripId:toId, points:[], trail:TC_PHOTO.buildTrail([]), show:photoState.show, persisted:photoState.persisted};
  setPhotoPoints(points);
  photoDbPut(toId, points);
}
/** 미리보기의 사진 줄에 근처 이름을 찾아 준다 — 국내만 저절로(카카오는 조회 요금이 없다). 해외는 줄의 버튼을 눌렀을 때만 */
async function pvNamePhotoRows(){
  const session=pv;
  for(const row of session.rows){
    if(pv!==session) return;   // 그 사이 창이 닫혔다
    if(!row.item.photo || !row.include || row.near || !inKorea({lat:+row.item.lat,lng:+row.item.lng})) continue;
    await pvFindNear(row);
  }
}
/** 한 줄의 근처 이름·도시 — **제안일 뿐이다.** 이름은 사람이 '이 이름 쓰기'를 눌러야 바뀌고, 도시만 그대로 쓴다 @param {any} row */
async function pvFindNear(row){
  const session=pv; if(!session || row.nearBusy) return;
  row.nearBusy=true; renderPastePreview();
  let got={};
  try{ got=(await reverseSpot(+row.item.lat, +row.item.lng))||{}; }catch(e){ reportOperationalError('photo.near',e); }
  row.nearBusy=false;
  if(pv!==session) return;
  const city=got.city? tripCityFor(got.city, {lat:+row.item.lat,lng:+row.item.lng}) : '';
  row.near={name:got.name||'', city:city||''};
  renderPastePreview();
}
/**
 * 이 기기에 더는 없는 여행의 사진 기록을 치운다. 여행을 지우는 그 자리에서는 못 지운다(되돌리기가 있다) — 그래서 **다음에 앱을 열 때**
 * 이 기기의 여행 목록에 없는 것만 지운다. 위치가 든 기록이 지운 여행 뒤에 남지 않게 하려는 것이다. 로그아웃은 여행을 지우지 않아 해당이 없다.
 */
function purgeOrphanPhotos(){
  const alive=new Set(store.trips.map(t=>String(t.id)));
  return photoDbRun('readwrite', s=>{
    const walk=s.index('tripId').openCursor();
    walk.onsuccess=()=>{ const c=walk.result; if(!c) return; if(!alive.has(String(c.key))) c.delete(); c.continue(); };
  });
}
purgeOrphanPhotos();
document.getElementById('photoMenuBtn').onclick=openPhotos;
document.getElementById('photoPick').onclick=()=>document.getElementById('photoFile').click();
document.getElementById('photoFile').onchange=e=>{
  const input=/** @type {HTMLInputElement} */(e.target), files=Array.from(input.files||[]);
  input.value='';   // 같은 사진을 다시 골라도 change가 나게
  importPhotoFiles(files);
};
document.getElementById('photoShow').onchange=e=>{ setPhotoLayer(/** @type {HTMLInputElement} */(e.target).checked); render(); };
document.getElementById('photoToPlan').onclick=photoToPlan;
document.getElementById('photoClear').onclick=()=>dropPhotoPoints(photoState.points.map(p=>p.id), `사진 기록 ${photoState.points.length}장을 지웠어요`);
document.getElementById('photoClose').onclick=()=>document.getElementById('photoModalBg').classList.remove('show');

// ───────────────── Adaptive Travel OS (상태 → 제안 → 반영) ─────────────────
// 일정 추천·일정 재구성·가격 절약이 모두 같은 패턴을 쓴다: 현재 상태를 계산 → 제안을 만들고 →
// 사용자가 고른 것만 일정에 반영한다. 판단은 adaptive.js(순수·테스트 대상)에 있고 여기서는 배선과 표시만 한다.
// 추천은 명령이 아니다 — 모든 제안에 '건너뛰기'와 '다른 제안 보기'가 함께 있고, 거절한 제안은 그날 다시 올리지 않는다.
const SUGGEST_KEY='tripcanvas_suggest_v1';
let suggestStore={};        // {tripId:{dismissed:{key:YYYY-MM-DD}, feedback:[...]}} — 여행 데이터가 아니라 기기 로컬
let adaptEnergy='NORMAL';   // 오늘 컨디션 — 추천이 이동을 얼마나 감수할지에 반영
const ADAPT_EVENTS=[];      // analytics 준비: 이벤트 형태만 남기고 외부 전송은 하지 않는다
let _adapt=null;            // 마지막 렌더의 {di,state,res} — 버튼 핸들러가 참조
let adaptPrefs={};          // 자연어에서 읽은 선호 {maxTravelMin?, walkAverse?, ...}
let adaptIntent='';         // 사용자가 적은 원문 (되돌려 보여주기 위해 보관)
let adaptIntentWhy=[];      // 그 문장을 무엇으로 알아들었는지
let _dayFlow=null;          // 하루 flow 미리보기 (수락 전에는 저장하지 않는다)
let _flowExclude=[];        // '다른 제안'으로 물린 후보 id (이 세션 한정)
let adaptDay='';            // 컨디션·문장을 고른 날(여행지 날짜) — '오늘 컨디션'은 그날만 유효하다
let _sgDone=null;           // 방금 받아들인 '쉬기' — 카드를 접고 한 줄로 남긴다 {di, key}

function loadSuggest(){
  try{
    const raw=JSON.parse(localStorage.getItem(SUGGEST_KEY)||'{}');
    if(raw&&typeof raw==='object'){
      suggestStore=(raw.trips&&typeof raw.trips==='object')?raw.trips:{};
      if(raw.energy==='LOW'||raw.energy==='HIGH'||raw.energy==='NORMAL') adaptEnergy=raw.energy;
      if(raw.prefs&&typeof raw.prefs==='object') adaptPrefs=raw.prefs;
      if(typeof raw.intent==='string'){ adaptIntent=raw.intent; adaptIntentWhy=TC_ADAPT.parseIntent(raw.intent).reasons; }
      if(typeof raw.day==='string') adaptDay=raw.day;
    }
  }catch(e){}
}
// ⚠️ 위의 let 선언 **뒤에서** 부른다. 예전에는 시작 IIFE(load·loadCfg 옆)에서 불러 TDZ 오류가 try에 조용히 삼켜졌고,
// 거절·컨디션이 한 번도 되살아나지 않았다 — 그 상태로 하나를 건너뛰면 저장소의 이전 거절까지 덮였다(2026-10-03 UX 검토).
loadSuggest();
loadStories();
function saveSuggest(){ try{ localStorage.setItem(SUGGEST_KEY, JSON.stringify({v:1, day:adaptDay, energy:adaptEnergy, prefs:adaptPrefs, intent:adaptIntent, trips:suggestStore})); }catch(e){} }
/** 컨디션·문장을 지금 고른 것으로 적는다 — 고른 날짜를 함께 남겨 다음 날 되살아나지 않게 한다 */
function markAdaptToday(){ adaptDay=travelClock().todayISO; }
/**
 * 다른 날에 고른 컨디션·문장은 버린다. 거절(`dismissed`)은 원래 날짜와 함께 남지만 컨디션은 날짜가 없어,
 * 어제의 '좀 지쳤어요'·'배고파'가 오늘 아침 추천을 움직일 뻔했다(초기화 순서를 고치자 실제로 되살아났다).
 * @param {{todayISO:string}} when
 */
function syncAdaptDay(when){
  if(adaptDay===when.todayISO) return;
  if(adaptEnergy==='NORMAL' && !adaptIntent && !Object.keys(adaptPrefs||{}).length) return;
  adaptEnergy='NORMAL'; adaptPrefs={}; adaptIntent=''; adaptIntentWhy=[]; adaptDay='';
  saveSuggest();
}
function suggestBox(){ const id=trip().id||'_'; return suggestStore[id]||(suggestStore[id]={dismissed:{},feedback:[]}); }
// 거절은 '오늘 하루'만 유효 — 같은 제안을 반복하지 않되 내일은 다시 볼 수 있게 한다
function dismissedKeys(today){
  const box=suggestBox(), day=today||todayISO(), out=[];
  Object.keys(box.dismissed||{}).forEach(k=>{ if(box.dismissed[k]===day) out.push(k); else delete box.dismissed[k]; });
  return out;
}
function trackAdapt(name, props){
  ADAPT_EVENTS.push(Object.assign({name, at:new Date().toISOString()}, props||{}));
  if(ADAPT_EVENTS.length>200) ADAPT_EVENTS.shift();
}
function recordFeedback(sug, action){
  const box=suggestBox();
  box.feedback.push(TC_ADAPT.feedbackEntry(sug, action, new Date().toISOString()));
  if(box.feedback.length>100) box.feedback.splice(0, box.feedback.length-100);
  // 거르는 쪽(dismissedKeys)과 같은 시계 — 기기 날짜로 적으면 여행지 날짜와 갈리는 밤에 거절이 바로 지워졌다
  if(action!=='ACCEPTED') box.dismissed[sug.key]=travelClock().todayISO;
  saveSuggest();
  trackAdapt(action==='ACCEPTED'?'suggestion_accepted':'suggestion_skipped', {type:sug.type, key:sug.key});
}
function nowMinutes(){ const n=new Date(); return n.getHours()*60+n.getMinutes(); }
// 여행 모드 한 번의 계산은 날짜와 시각을 한 스냅샷으로 공유한다. 테스트/호스트가 주입한 clock을
// 화면 선택·TripState·추천에서 제각각 다시 읽으면 자정 경계와 고정 clock 테스트가 어긋난다.
// 여행지 시간대를 정했으면 그 시계를 쓴다 — 서버(`resolveClock`)와 같은 출처(첫 날 → 여행)다. 정하지 않았으면 기기 시계다
// (서버는 그때 UTC지만 웹에는 기기 시계가 더 가깝다). 기기를 한국 시간에 둔 채 스페인 일정을 보면 '오늘'이 하루 갈릴 수 있었다.
function travelClock(){
  // 사람이 정한 시간대만 쓴다 — 정하지 않았으면 기기 시계가 낫다(여행지에서는 폰이 그 시각이다). 일정에서 읽은 시간대(dayTimeZone)는
  // 표시·경로 조회의 몫이다. 서버는 기기 시계가 없어 읽은 시간대로 떨어진다(UTC보다 낫다 — handlerKit resolveClock).
  const t=trip(), zone=(t.days[0]&&t.days[0].timeZone)||t.timeZone||'';
  return zonedClock(Date.now(), zone) || {todayISO:todayISO(), nowMin:nowMinutes()};
}
/**
 * 오늘이 여행 기간 밖인가 — 여행 전이거나 지난 여행이면 '여행 중' 화면은 **보기 전용**이다.
 * 필터바 '오늘' 칩과 같은 판정(`tripPeriodOf`)을 쓴다. 날짜 없는 여행은 밖으로 치지 않는다(판정할 수 없다).
 * @param {{todayISO:string}=} clock
 */
function travelPeriod(clock){
  const t=trip(), when=clock||travelClock();
  return tripPeriodOf(t.start, t.days.length, when.todayISO);
}
/**
 * 고른 날을 이 화면이 무엇으로 보는가 — **오늘**(지금 할 일) · 앞으로의 날(계획) · 지난 날(돌아보기).
 * 말('오늘'/'이 날')과 버튼(다녀왔어요·넣기·쉬기)이 전부 이 판정 하나를 따른다. 예전에는 여행 기간 밖인지만 봐서
 * 여행 중에 Day 3을 골라도 '오늘 일정에 넣기'·'오늘 컨디션'이었고 내일 장소에 '다녀왔어요'가 있었다(2026-10-03 UX 검토).
 * - `canMark` 다녀옴 표시: 오늘과 지나온 날(놓친 표시를 고칠 수 있게). 날짜 없는 여행은 판정할 수 없어 막지 않는다.
 * - `canPlan` 그 날에 넣기: 지난 날이 아니면 — 여행 전 미리보기도 계획이다. 지난 여행은 돌아보기용이다.
 * @param {number} di @param {{todayISO:string}=} clock
 */
function travelDayView(di, clock){
  const period=travelPeriod(clock), todayIdx=period.phase==='DURING'? period.dayIndex : -1, ro=readOnly();
  const isToday=todayIdx===di, past=period.phase==='AFTER' || (todayIdx>=0 && di<todayIdx);
  return {period, todayIdx, isToday, past,
    canMark:!ro && (period.phase==='NONE' || (todayIdx>=0 && di<=todayIdx)),
    canPlan:!ro && !past};
}
// 추천이 쓰는 이동시간은 화면과 같은 캐시·수단을 쓴다 (추천만 다른 숫자를 보지 않게)
// 수단은 일정 화면과 같은 출처다(`moveModeTo`) — 도착일(✈️)에 제안한 시내 장소가 비행기 속도로 '2분 이동'이 되지 않게(2026-10-03)
function adaptLegMin(day){ return (a,b)=>legMinutes(a,b,TC_ADAPT.moveModeTo(trip(),day,b),null,dayTimeZone(day)); }
// dayContext(anchor/timeline)를 그대로 넘긴다 — 출발 기준점의 단일 진실을 추천도 공유한다
function adaptState(di, clock){
  const ctx=dayContext(di), when=clock||travelClock();
  return TC_ADAPT.buildTripState(trip(), {dayIndex:di, todayISO:when.todayISO, nowMin:when.nowMin,
    timeline:ctx.timeline, startAnchor:ctx.anchor, legMin:adaptLegMin(ctx.day), energyLevel:adaptEnergy, prefs:adaptPrefs, jTone:jTonePref()});
}
// 가격 추적도 같은 제안 목록으로 올린다 — 단, '확정 절약'만. 추정치로 사용자를 흔들지 않는다.
function priceSuggestions(today){
  const out=[];
  tripBookings().forEach(b=>{
    const st=hotelStateOf(b,today);
    if(!st||st.state!=='SAVING_AVAILABLE'||!st.confirmed) return;
    const o=st.confirmed.offer;
    out.push({bookingId:b.id, title:`${b.title} · ₩${fmtMoney(toKRW(st.confirmed.saving,b.cur))} 절약 가능`,
      description:jSay('price.seller',{seller:o.seller,fee:st.fee?' (취소 수수료 반영)':''}),
      reasons:[jSay('price.lower'),jSay('price.net')],
      impact:{costChange:-toKRW(st.confirmed.saving,b.cur)}});
  });
  return out;
}

const SG_KICKER={REPLAN:'일정 조정 제안', NEXT_ACTIVITY:'kicker.next', REST:'kicker.rest', PRICE_SAVING:'예약 다시 보기'};
const SG_KICKER_PREVIEW='이 날 비는 시간에 넣어 볼 만한 곳';
/** 나중에 비는 시간의 머리글 — '15:10부터 비는 시간 · 남산서울타워 다음'. 앞 일정은 엔진이 짚은 창의 afterId다 */
function laterKicker(startMin, win, state){
  const after=win&&win.afterId? (state.items||[]).find(it=>it.id===win.afterId) : null;
  return `${hm(startMin)}부터 비는 시간${after&&after.name?` · ${after.name} 다음`:''}`;
}
// 제안 카드의 머리. **From J는 앱 이름이 아니라 J가 보내는 제안의 서명이다** — 앱은 With J고,
// 이 서명이 붙은 것만 '제안'이다(일정 표시·오류 안내에는 붙지 않는다).
function sgKicker(text){
  const k=document.createElement('div'); k.className='sgKicker';
  const from=document.createElement('span'); from.className='sgFrom'; from.textContent='From J';
  k.appendChild(from); k.appendChild(document.createTextNode(' '+text)); return k;
}
function sgButton(label, primary, fn, action){
  const b=document.createElement('button'); b.className='btn'+(primary?' primary':''); b.type='button';
  b.textContent=label; b.onclick=fn; if(action) b.dataset.action=action; return b;
}
// 일정 실행 상태 변경 — 방문 판정은 자동이 아니라 사용자가 누른다
// ⚠️ 여행 모드의 동작도 편집 진입점이다 — 보기 권한이 바꾸면 로컬만 바뀌고 올라가지 않아 다음 당겨오기가 헛충돌을 띄운다
function setSpotStatus(di, si, status){
  if(!guardEdit()) return;
  commit(()=>{ const sp=trip().days[di].spots[si]; if(!sp) return; if(status) sp.status=status; else delete sp.status; });
  trackAdapt(status==='COMPLETED'?'activity_completed':(status==='SKIPPED'?'activity_skipped':'activity_reset'), {di, si});
  renderTravel(di);
}
// 여행 모드 카드의 실행 상태 조작 — 다녀왔는지/건너뛰었는지가 남은 일정 계산의 입력이 된다
// `primary`는 '지금' 카드에서만 — 화면의 주 버튼은 지금 머무는 곳의 '다녀왔어요' 하나다(목록 줄마다 두지 않는다)
function spotStatusRow(di, si, s, outside, primary){
  const row=document.createElement('div'); row.className='tStatus';
  const fixed=outside||readOnly();   // 보기 권한도 상태만 본다 — 누를 수 없는 버튼은 두지 않는다
  if(s.status==='COMPLETED'||s.status==='SKIPPED'){
    const chip=document.createElement('span'); chip.className='tStatusChip';
    chip.textContent=(s.status==='COMPLETED')?'✓ 다녀옴':'건너뜀'; row.appendChild(chip);
    if(!fixed) row.appendChild(sgButton('되돌리기', false, ()=>setSpotStatus(di,si,null)));
  }else if(!fixed){   // 아직 오지 않은 날·여행 기간 밖에서는 '다녀왔어요'를 누를 일이 없다 — 누르면 남은 일정 계산이 거짓이 된다
    row.appendChild(sgButton('다녀왔어요', !!primary, ()=>setSpotStatus(di,si,'COMPLETED')));
    row.appendChild(sgButton('건너뛰기', false, ()=>setSpotStatus(di,si,'SKIPPED')));
  }
  return row;
}
// 재구성 적용 — 뺀 일정은 버리지 않는다. 다음 날 앞쪽으로 옮기고, 마지막 날이면 '건너뜀'으로만 표시한다.
function applyReplan(sug, di){
  if(!guardEdit()) return;
  const drop=((sug.action&&sug.action.drop)||[]).map(id=>{ const m=/^d\d+s(\d+)$/.exec(String(id)); return m?+m[1]:-1; })
    .filter(i=>i>=0).sort((a,b)=>b-a);
  const snap=drop.length? snapshot() : null;
  if(drop.length) commit(()=>{
    const days=trip().days, day=days[di], next=days[di+1];
    if(next){
      const moved=[];
      drop.forEach(si=>{ const sp=day.spots[si]; if(sp){ day.spots.splice(si,1); moved.unshift(sp); } });
      next.spots=moved.concat(next.spots);
    }else drop.forEach(si=>{ if(day.spots[si]) day.spots[si].status='SKIPPED'; });
  });
  recordFeedback(sug,'ACCEPTED');
  trackAdapt('replan_accepted',{removed:drop.length});
  // J가 바꾼 일정은 언제나 되돌릴 수 있어야 한다 — 숙소까지 옮긴 오판을 되돌릴 길이 없었다(2026-10-03 UX 검토)
  toast(drop.length? `${drop.length}곳을 옮겼어요 — 고정 예약 시간은 그대로예요` : '일정을 그대로 유지해요', '#3e7a4c',
    drop.length? {label:'되돌리기', fn:()=>{ undoWith(snap); renderTravel(di); }} : undefined);
  renderTravel(di);
}
// 다른 날에 있던 유동 장소를 오늘의 빈 시간 자리로 옮긴다
function acceptMove(sug, di, action){
  if(!guardEdit()) return;
  const win=_adapt&&_adapt.res&&_adapt.res.window, snap=snapshot();
  commit(()=>{
    const days=trip().days, src=days[action.fromDay];
    if(!src||!src.spots[action.si]) return;
    const sp=src.spots.splice(action.si,1)[0], day=days[di];
    let at=day.spots.length;
    if(win&&win.afterId){ const m=/^d\d+s(\d+)$/.exec(String(win.afterId)); if(m) at=Math.min(day.spots.length, +m[1]+1); }
    day.spots.splice(at,0,sp);
  });
  recordFeedback(sug,'ACCEPTED');
  // 옮긴 것이다 — 원래 날에서 빠진다는 것도 함께 말한다(넣었다고만 하면 그 날 일정이 몰래 줄어든다)
  toast(`${sug.title}${TC_ADAPT.josa(sug.title,'을','를')} Day ${action.fromDay+1}에서 옮겨 ${dayWord(di)} 일정에 넣었어요`, '#3e7a4c', {label:'되돌리기', fn:()=>{ undoWith(snap); renderTravel(di); }});
  renderTravel(di);
}
// 식사 제안 → 식당 검색으로 연 장소 추가. 닫거나 담으면 여행 중 안내로 돌아온다 — 예전에는 종류도 검색도 비어 있는
// '장소 추가'가 열렸고, 취소하면 계획 화면에 남아 하던 흐름을 잃었다(2026-10-03 UX 검토)
function openMealSearch(sug, di){
  const a=sug.action||{};
  recordFeedback(sug,'ACCEPTED');
  openSpotModal(di,-1);
  if(!document.getElementById('spotModalBg').classList.contains('show')) return;
  document.getElementById('travel').classList.remove('show');   // 장소 편집은 여행 중 화면 아래 층이다
  _spotFromTravel={di};
  // 비는 시간 바로 뒤에 넣는다 — 엔진이 짚은 창의 앞 일정(afterId)
  const win=_adapt&&_adapt.res&&_adapt.res.window, m=win&&/^d\d+s(\d+)$/.exec(String(win.afterId||''));
  if(m) editing.after=+m[1];
  if(a.startMin!=null) document.getElementById('spotAt').value=hm(a.startMin);
  document.getElementById('spotCat').value='food';
  const q=document.getElementById('spotSearch'); q.value='맛집';
  if(document.getElementById('spotCity').value.trim()) doSearch(); else q.focus();   // 도시를 모르면 검색어만 두고 고르게 한다
}
/** 고른 날을 부르는 말 — 오늘이면 '오늘', 아니면 'Day N'. 말과 실제로 들어가는 날이 갈리지 않게 한다 */
function dayWord(di, clock){ return travelDayView(di, clock).isToday? '오늘' : `Day ${di+1}`; }
// 제안별 주 동작. 추천은 '수락 / 건너뛰기 / 다른 추천 / 직접 수정' 중 하나로 언제든 빠져나갈 수 있어야 한다.
function sgPrimaryButtons(sug, di){
  // 보기 권한은 제안을 볼 수만 있다 — 일정을 바꾸는 버튼(조정·넣기·다녀옴·장소 추가)은 두지 않는다
  const a=sug.action||{}, ro=readOnly();
  if(sug.type==='REPLAN') return ro? [] : [sgButton('이대로 조정', true, ()=>applyReplan(sug,di), 'ACCEPT'),
    sgButton('직접 수정', false, ()=>{ recordFeedback(sug,'REPLACED'); document.getElementById('travel').classList.remove('show'); }, 'EDIT')];
  if(sug.type==='PRICE_SAVING') return [sgButton('예약 보기', true, ()=>{ recordFeedback(sug,'ACCEPTED'); openBookingList(); }, 'ACCEPT')];
  const v=travelDayView(di);
  // 쉬기·숙소 복귀는 '지금' 하는 일이다 — 오늘이 아니면 누를 것이 없다. 받아들이면 카드를 접고 그날은 다시 권하지 않는다
  // (예전에는 '알겠어요' 토스트만 뜨고 카드가 그대로 남아 눌린 것 같지 않았다 — 2026-10-03 UX 검토)
  if(a.kind==='REST'||a.kind==='RETURN_TO_HOTEL') return !v.isToday? [] : [sgButton(a.kind==='REST'?'그렇게 할게요':'숙소로 가기', true, ()=>{
    recordFeedback(sug,'ACCEPTED');
    suggestBox().dismissed[sug.key]=travelClock().todayISO; saveSuggest();
    _sgDone={di, key:a.kind==='REST'?'rest.accepted':'hotel.accepted'};
    renderSuggestions(di); }, 'ACCEPT')];
  if(a.kind==='EAT') return !v.canPlan? [] : [sgButton('식사 장소 추가', true, ()=>openMealSearch(sug,di), 'ACCEPT')];
  // 다른 날의 장소를 이 날로 — 넣는 날을 그 이름으로 말한다(다른 날을 보면서 '오늘 일정에 넣기'였다). 지난 날·보기 권한은 넣지 않는다
  if(a.fromDay!=null && a.si!=null) return !v.canPlan? [] : [sgButton(`Day ${a.fromDay+1} → Day ${di+1}${TC_ADAPT.josa('Day '+(di+1),'으로','로')} 옮기기`, true, ()=>acceptMove(sug,di,a), 'ACCEPT')];
  if(a.si!=null){
    const sp=trip().days[di].spots[a.si], out=[];
    if(hasLoc(sp)) out.push(sgButton('지도에서 보기', true, ()=>{ recordFeedback(sug,'ACCEPTED'); const l=extMapLink(sp); window.open(l.href,'_blank','noopener'); renderSuggestions(di); }, 'ACCEPT'));
    if(v.canMark) out.push(sgButton('다녀왔어요', !out.length, ()=>{ recordFeedback(sug,'ACCEPTED'); setSpotStatus(di,a.si,'COMPLETED'); }, 'ACCEPT'));
    return out;
  }
  return [];
}
// 재구성 미리보기 — 자동으로 바꾸지 않고 '기존 → 제안'을 먼저 보여준다
function replanPreview(di){
  const r=_adapt&&_adapt.res&&_adapt.res.replan;
  const box=document.createElement('div'); box.className='sgReplan';
  if(!r) return box;
  const line=(label,names)=>{
    const d=document.createElement('div'); d.className='sgReplanLine';
    const b=document.createElement('strong'); b.textContent=label; d.appendChild(b);
    const s=document.createElement('span'); s.textContent=names.length? names.join(' → ') : '없음'; d.appendChild(s);
    return d;
  };
  box.appendChild(line('기존', r.before));
  box.appendChild(line('제안', r.after));
  if(r.dropNames.length){
    const n=document.createElement('div'); n.className='sgReplanNote';
    n.textContent=TC_ADAPT.replanDropNote(r.dropNames, !!trip().days[di+1], jTonePref());   // 앱 카드와 같은 문장
    box.appendChild(n);
  }
  return box;
}
// 자연어 요청 — "오늘 좀 피곤해서 많이 걷기 싫어"를 추천 옵션으로 바꾼다.
// 해석은 규칙 기반(adaptive.js)이고, 일정 충돌·운영시간·이동시간 판단은 그대로 deterministic 로직이 한다.
function applyIntent(text, di){
  // 합치는 규칙은 `adaptive.js`의 `resolveIntent` 하나다 — 서버(`/api/v1/.../today`)가 같은 것을 쓴다.
  // 컨디션은 문장이 말했을 때만 덮어쓰고, 조건은 문장이 통째로 정한다.
  const r=TC_ADAPT.resolveIntent(text, {energyLevel:adaptEnergy,jTone:jTonePref()});
  adaptEnergy=r.energyLevel;
  adaptPrefs=r.prefs; adaptIntent=String(text||''); adaptIntentWhy=r.reasons;
  markAdaptToday(); saveSuggest();
  trackAdapt('intent_parsed',{understood:r.understood});
  _dayFlow=null; _flowExclude=[];
  renderTravel(di);
  return r;
}
const ENERGY_LABEL={HIGH:'쌩쌩해요', NORMAL:'보통', LOW:'좀 지쳤어요'};
// 컨디션을 말한 문장인데 엔진이 컨디션을 정하지 않은 경우 — 부정("하나도 안 피곤해")·엇갈림("피곤한데 더 보고 싶어").
// 해석 규칙은 resolveIntent 하나라 여기서 컨디션을 정하지 않는다. 다만 '못 알아들었어요'라고 하면 분명히 말한 사람에게
// 거짓말이고, 앞서 고른 '좀 지쳤어요'가 말없이 남는다 — 지금 무엇으로 보고 있는지와 바꿀 길을 말한다(2026-10-03 UX 검토).
// ⚠️ '괜찮'은 넣지 않는다 — "걷는 건 괜찮아"는 컨디션 이야기가 아니다(CLAUDE.md 자연어 규칙).
const ENERGY_TALK=/피곤|지쳤|지치|힘들|기운|쌩쌩|팔팔|컨디션/;
// 무엇으로 알아들었는지 되돌려 보여준다 — 못 알아들었으면 못 알아들었다고 말한다
function renderIntentEcho(di){
  const el=document.getElementById('travelIntentEcho'); if(!el) return;
  el.textContent='';
  if(!adaptIntent) return;
  const energyUnsaid=ENERGY_TALK.test(adaptIntent) && !TC_ADAPT.parseIntent(adaptIntent).energyLevel;
  const lines=[];
  if(adaptIntentWhy.length) lines.push(jSay('intent.echo',{reasons:adaptIntentWhy.join(' · ')}));
  if(energyUnsaid) lines.push(adaptEnergy==='NORMAL'? jSay('intent.normal')
    : jSay('intent.unchanged',{energy:ENERGY_LABEL[adaptEnergy]}));
  if(!lines.length) lines.push(jSay('intent.unknown'));
  lines.forEach(text=>{ const d=document.createElement('div'); d.textContent=text; el.appendChild(d); });
  if(energyUnsaid && adaptEnergy!=='NORMAL' && di!=null){
    const b=sgButton('보통으로 바꾸기', false, ()=>{ adaptEnergy='NORMAL'; markAdaptToday(); saveSuggest(); renderEnergy(di); renderSuggestions(di); });
    b.className='btn sm'; el.appendChild(b);
  }
  el.classList.toggle('miss', !adaptIntentWhy.length);
}
// 하루 flow — 계획이 비어 있으면 하루를 제안하고, 일부만 있으면 빈칸만 채운다(둘 다 같은 엔진)
function buildDayFlow(di){
  const state=(_adapt&&_adapt.di===di&&_adapt.state)?_adapt.state:adaptState(di), v=travelDayView(di);
  // 여행 중 다른 날을 채울 때 오늘의 장소를 빼 가지 않는다 — 오늘 일정이 몰래 줄어들었다(2026-10-03 UX 검토)
  const today=(v.todayIdx>=0&&!v.isToday)? trip().days[v.todayIdx].spots.map((_,si)=>`c-d${v.todayIdx}s${si}`) : [];
  // 같은 화면의 제안 카드에서 거절한 곳은 흐름에도 넣지 않는다 — 두 카드가 같은 제외 목록을 쓴다(2026-10-03)
  _dayFlow=TC_ADAPT.planDayFlow(trip(), state, {legMin:adaptLegMin(state.day), exclude:_flowExclude.concat(today), dismissed:dismissedKeys(state.todayISO||undefined)});
  renderDayFlow(di);
}
// 수락 — 옮기는 도중 인덱스가 밀리므로 삽입 기준을 먼저 객체 참조로 잡아둔다
function applyDayFlow(di){
  if(!guardEdit()) return;
  const flow=_dayFlow; if(!flow) return;
  const days=trip().days, day=days[di], plan=[];
  flow.blocks.filter(b=>b.kind==='SUGGESTED'&&b.pick&&b.pick.fromDay!=null&&b.pick.si!=null).forEach(b=>{
    const src=days[b.pick.fromDay], sp=src&&src.spots[b.pick.si]; if(!sp) return;
    let afterSp=null;
    if(b.afterId){ const m=/^d(\d+)s(\d+)$/.exec(String(b.afterId)); if(m&&+m[1]===di) afterSp=day.spots[+m[2]]||null; }
    plan.push({sp, from:b.pick.fromDay, afterSp});
  });
  if(!plan.length){ toast('일정에 넣을 수 있는 제안이 없어요 — 식사처럼 장소를 직접 골라야 하는 항목이에요','#4f4740'); return; }
  const snap=snapshot();
  commit(()=>{
    plan.forEach(p=>{ const arr=days[p.from].spots, i=arr.indexOf(p.sp); if(i>=0) arr.splice(i,1); });
    const off=new Map();
    plan.forEach(p=>{
      let at;
      if(p.afterSp){ const base=day.spots.indexOf(p.afterSp), n=(off.get(p.afterSp)||0)+1; at=base+n; off.set(p.afterSp,n); }
      else { const n=off.get('_head')||0; at=n; off.set('_head',n+1); }
      day.spots.splice(Math.max(0,Math.min(day.spots.length,at)),0,p.sp);
    });
  });
  trackAdapt('day_flow_accepted',{added:plan.length});
  toast(`${plan.length}곳을 ${dayWord(di)} 일정에 넣었어요 — 고정 예약 시각은 그대로예요`,'#3e7a4c',{label:'되돌리기', fn:()=>{ undoWith(snap); renderTravel(di); }});
  _dayFlow=null; _flowExclude=[];
  renderTravel(di);
}
function renderDayFlow(di){
  const host=document.getElementById('travelPlan'); if(!host) return;
  host.innerHTML='';
  if(!_dayFlow) return;
  const flow=_dayFlow, live=!!(_adapt&&_adapt.state&&_adapt.state.live);
  const card=document.createElement('div'); card.className='sgCard'; card.dataset.type='DAY_FLOW';
  card.appendChild(sgKicker(jSay(live?'flow.today':'flow.preview')));
  // 남은 계획(PLANNED)도 함께 그리고 더하는 것만 강조한다 — 남은 곳을 빼고 그리면 계획이 사라진 것처럼 보였다(2026-10-03)
  // 조정 카드가 없는 날(뺄 곳이 없거나 건너뛰었다)에 '조정 제안을 확인해 주세요'라고 하면 없는 카드를 가리킨다
  const replanCard=!!(_adapt&&_adapt.res&&_adapt.res.suggestions.some(s=>s.type==='REPLAN'));
  const note=flow.blocked==='REPLAN'? jSay(replanCard?'flow.blocked':'flow.blockedNoCard')
    : flow.empty? jSay('flow.empty') : flow.light? jSay('flow.light') : '';
  if(note){ const e=document.createElement('div'); e.className='sgDesc'; e.textContent=note; card.appendChild(e); }
  const list=document.createElement('div'); list.className='sgFlow';
  flow.blocks.forEach(b=>{
    const row=document.createElement('div'); row.className='sgFlowRow'+(b.kind==='FIXED'?' fixed':(b.kind==='SUGGESTED'?' add':' planned'));
    const seg=document.createElement('span'); seg.className='sgFlowSeg'; seg.textContent=b.segment; row.appendChild(seg);
    const t=document.createElement('span'); t.className='sgFlowTime'; t.textContent=hm(b.startMin); row.appendChild(t);
    const n=document.createElement('span'); n.className='sgFlowName';
    n.textContent=(b.kind==='FIXED'?'🔒 ':(b.kind==='SUGGESTED'?'＋ ':''))+b.title; row.appendChild(n);
    list.appendChild(row);
  });
  card.appendChild(list);
  const act=document.createElement('div'); act.className='sgActions';
  // 오늘이면 '이 일정으로 시작', 앞으로의 날(여행 전 미리보기 포함)이면 그 날에 넣는다 — 권하고 담을 길이 없으면 막다른 길이다.
  // 지난 날·보기 권한은 미리보기로만(2026-10-03 UX 검토)
  const v=travelDayView(di);
  if(!flow.empty&&v.canPlan) act.appendChild(sgButton(v.isToday?'이 일정으로 시작':`Day ${di+1}에 넣기`, true, ()=>applyDayFlow(di), 'ACCEPT'));
  act.appendChild(sgButton('다른 제안', false, ()=>{
    (flow.picks||[]).forEach(p=>{ if(_flowExclude.indexOf(p.id)<0) _flowExclude.push(p.id); });
    renderSuggestions(di); buildDayFlow(di);   // 아래 카드도 같은 제외 목록을 쓴다 — 물린 곳을 '한 곳 더'로 다시 권하지 않는다
  }, 'REFRESH'));
  act.appendChild(sgButton(v.isToday?'오늘은 쉬기':'닫기', false, ()=>{
    _dayFlow=null; renderDayFlow(di); toast(jSay('flow.dismissed'),'#3e7a4c'); }, 'DISMISS'));
  card.appendChild(act);
  host.appendChild(card);
  trackAdapt('day_flow_shown',{blocks:flow.blocks.length, added:(flow.picks||[]).length});
}
// 오늘 컨디션 — 자연어를 쓰기 싫을 때의 한 번의 탭
function renderEnergy(di){
  const host=document.getElementById('travelEnergy'); if(!host) return;
  host.innerHTML='';
  const view=travelDayView(di);   // 오늘이 아닌 날을 보면 '오늘'이라고 하지 않는다 — 고른 날 기준으로 말한다
  // 지난 날은 돌아보기용이다 — 제안이 없으니 컨디션·문장으로 조정할 것도 없다
  host.hidden=view.past; document.getElementById('travelTune').hidden=view.past; document.getElementById('travelIntentEcho').hidden=view.past;
  if(view.past) return;
  const label=document.createElement('span'); label.className='sgEnergyLabel'; label.textContent=view.isToday?'오늘 컨디션':'이 날 컨디션';
  host.appendChild(label);
  Object.entries(ENERGY_LABEL).forEach(([v,text])=>{
    const b=sgButton(text, adaptEnergy===v, ()=>{ adaptEnergy=v; markAdaptToday(); saveSuggest(); renderEnergy(di); renderSuggestions(di); });
    b.className='btn sgEnergyBtn'+(adaptEnergy===v?' on':'');
    b.setAttribute('aria-pressed', adaptEnergy===v? 'true':'false');
    host.appendChild(b);
  });
  // 계획이 비었으면 하루를 통째로, 일부만 있으면 빈칸만 — 같은 버튼, 같은 엔진
  const planned=((trip().days[di]||{}).spots||[]).length;
  const flowBtn=sgButton(planned?'빈 시간 채우기':(view.isToday?'오늘 하루 추천받기':'이 날 하루 추천받기'), false, ()=>buildDayFlow(di));
  flowBtn.className='btn sgFlowBtn'; host.appendChild(flowBtn);
  renderIntentEcho(di);
}
// 제안 목록. 후보가 없으면 억지로 만들지 않고 왜 없는지를 말한다.
function renderSuggestions(di, clock){
  const host=document.getElementById('travelSuggest'); if(!host) return;
  host.innerHTML='';
  if(_adapt && _adapt.di!==di){ _dayFlow=null; _flowExclude=[]; _sgDone=null; }   // 다른 날로 넘어가면 미리보기는 버린다
  const t=trip(), when=clock||travelClock(), state=adaptState(di,when), v=travelDayView(di,when);
  const dismissed=dismissedKeys(when.todayISO), cfg=TC_ADAPT.ADAPT_CFG;
  // 화면이 걸러 내는 것 — 판단(엔진)은 그대로 두고 이 화면에서 말이 안 되는 제안만 뺀다(2026-10-03 UX 검토).
  //  · 여행 중 다른 날을 볼 때 오늘의 장소를 그 날로 옮기자는 제안 — 오늘 일정이 몰래 줄어든다
  //  · 오늘이 아닌 날의 쉬기·숙소 복귀 — '지금 쉬어도…'는 지금 그 날에 있을 때만 말이 된다
  const otherDay=v.todayIdx>=0 && !v.isToday;
  const hide=s=>(otherDay && s.action && s.action.fromDay===v.todayIdx) || (!state.live && s.type==='REST');
  // 엔진은 상위 N개를 자른 **뒤에** 거절을 거른다 — 물린 만큼 더 받아 앞에서 N개만 쓴다. 안 그러면 '다른 제안 보기'로
  // 세 장을 물리면 다음 후보가 있어도 빈 목록이 됐다. 한 번에 보이는 수(다음 행동 N + 한 자리)는 엔진과 같다.
  const extra=dismissed.length + (otherDay? t.days[v.todayIdx].spots.length : 0) + (state.live? 0 : 2);
  // 하루 흐름에서 '다른 제안'으로 물린 곳은 여기서도 권하지 않는다 — 같은 화면의 카드는 같은 제외 목록을 쓴다(2026-10-03)
  const res=TC_ADAPT.buildSuggestions(t, state, {legMin:adaptLegMin(state.day), dismissed, exclude:_flowExclude, priceSuggestions:priceSuggestions(when.todayISO),
    cfg:Object.assign({}, cfg, {maxSuggest:cfg.maxSuggest+extra})});
  let nextN=0;
  res.suggestions=res.suggestions.filter(s=>!hide(s)).filter(s=>{
    if(s.type==='NEXT_ACTIVITY'||s.type==='REST'){ if(nextN>=cfg.maxSuggest) return false; nextN++; }
    return true;
  }).slice(0, cfg.maxSuggest+1);
  _adapt={di, state, res};
  // 지난 날·지난 여행은 돌아보기용이다 — 무엇을 더 넣자거나 지금 쉬자는 말은 하지 않는다
  if(v.past){
    const d=document.createElement('div'); d.className='sgEmpty';
    d.textContent=v.period.phase==='AFTER'? jSay('suggest.afterTrip')
                                          : jSay('suggest.past');
    host.appendChild(d);
    return;
  }
  // 조정 카드 없이 늦는 경우(뺄 수 있는 곳이 없거나 그 카드를 건너뛰었을 때)에도 늦는다는 사실은 엔진의 한 줄로 말한다
  if(res.notice){ const w=document.createElement('div'); w.className='sgEmpty sgNotice'; w.setAttribute('role','note'); w.textContent=res.notice; host.appendChild(w); }
  if(_sgDone && _sgDone.di===di){ const d=document.createElement('div'); d.className='sgEmpty sgDone'; d.textContent=jSay(_sgDone.key); host.appendChild(d); }
  if(!res.suggestions.length){
    if(res.notice) return;
    const d=document.createElement('div'); d.className='sgEmpty';
    // '다음 고정 일정까지 쉬라'고 하지 않는다 — 그 사이에 남은 곳이 넷인데 "명동교자(19:00)까지 쉬었다가"라고 했다(2026-10-03)
    const next=state.freeBefore;
    d.textContent = next
      ? jSay('suggest.emptyNext',{place:next.name,time:hm(next.fixedAt!=null?next.fixedAt:next.eta)})
      : (state.live? jSay('suggest.emptyToday') : jSay('suggest.emptyPreview'));
    host.appendChild(d);
    return;
  }
  res.suggestions.forEach(sug=>{
    const card=document.createElement('div'); card.className='sgCard';
    card.dataset.type=(sug.action&&sug.action.fromDay!=null)?'MOVE_FROM_OTHER_DAY':sug.type;
    card.dataset.suggestionType=sug.type;
    // 여행 전·다른 날을 볼 때는 '지금'이 아니다 — 그 날 일정이 비는 시간에 대한 제안이다
    // 식사는 '한 곳 더'가 아니다 — 머리글이 내용과 맞아야 한다("지금 한 곳 더 들를 수 있어요 / 점심 시간이 비어 있어요"였다)
    // 여행 중이어도 빈 시간이 나중에 시작하면 '지금'이 아니다 — "지금 한 곳 더 / 15:12 도착"이었다(2026-10-03 UX 검토)
    const a=sug.action||{}, later=state.live && a.startMin!=null && a.startMin>state.nowMin;
    const kick=(a.kind==='EAT')? '식사 시간 챙기기'
      : (sug.type==='NEXT_ACTIVITY'&&!state.live)? SG_KICKER_PREVIEW
      : (sug.type==='NEXT_ACTIVITY'&&later)? laterKicker(a.startMin, res.window, state)
      : (sug.type==='NEXT_ACTIVITY'||sug.type==='REST'?jSay(SG_KICKER[sug.type]):(SG_KICKER[sug.type]||'제안'));
    card.appendChild(sgKicker(kick));
    const ti=document.createElement('div'); ti.className='sgTitle'; ti.textContent=sug.title; card.appendChild(ti);
    if(sug.description){ const de=document.createElement('div'); de.className='sgDesc'; de.textContent=sug.description; card.appendChild(de); }
    if(sug.reasons&&sug.reasons.length){
      const why=document.createElement('ul'); why.className='sgWhy';
      sug.reasons.slice(0,4).forEach(r=>{ const li=document.createElement('li'); li.textContent=r; why.appendChild(li); });
      card.appendChild(why);
    }
    if(sug.type==='REPLAN') card.appendChild(replanPreview(di));
    const act=document.createElement('div'); act.className='sgActions';
    sgPrimaryButtons(sug,di).forEach(b=>act.appendChild(b));
    // 건너뛴 곳은 열려 있는 하루 흐름에서도 빠진다 — 같은 화면의 카드는 같은 제외 목록을 쓴다(2026-10-03)
    act.appendChild(sgButton('이번엔 건너뛰기', false, ()=>{ recordFeedback(sug,'SKIPPED'); renderSuggestions(di); if(_dayFlow) buildDayFlow(di); }, 'SKIP'));
    card.appendChild(act);
    host.appendChild(card);
    trackAdapt(sug.type==='REPLAN'?'replan_shown':'suggestion_shown', {type:sug.type, key:sug.key});
  });
  if(res.suggestions.some(s=>s.type==='NEXT_ACTIVITY'||s.type==='REST')){
    const more=sgButton('다른 제안 보기', false, ()=>{
      const box=suggestBox(), nextClock=travelClock();
      res.suggestions.forEach(s=>{ if(s.type==='NEXT_ACTIVITY'||s.type==='REST') box.dismissed[s.key]=nextClock.todayISO; });
      saveSuggest(); renderSuggestions(di,nextClock); if(_dayFlow) buildDayFlow(di);
    }, 'REFRESH');
    more.className='btn sgMore'; host.appendChild(more);
  }
}

// ───────────────── 여행 모드 ─────────────────
document.getElementById('travelBtn').onclick=()=>{
  const t=trip(), clock=travelClock();
  // 기간 밖이면 가장 가까운 날(여행 전=1일차, 지난 여행=마지막 날)을 보여 주되, 화면이 그 사실을 말한다(renderTravel)
  const period=travelPeriod(clock), di=period.dayIndex;
  // 어느 날이 오늘인지 고르는 칸이 말한다 — 다른 날을 보다가 돌아올 자리를 잃지 않게(2026-10-03 UX 검토)
  const todayIdx=period.phase==='DURING'? di : -1;
  const sel=document.getElementById('travelDay');
  sel.innerHTML=t.days.map((d,i)=>`<option value="${i}" ${i===di?'selected':''}>${[`Day ${i+1}${i===todayIdx?' (오늘)':''}`,dateOf(i),esc(d.title||'')].filter(Boolean).join(' · ')}</option>`).join('');
  sel.onchange=()=>renderTravel(parseInt(sel.value));
  _sgDone=null;
  renderTravel(di,clock);
  // 되살린 문장을 입력칸에도 둔다 — 되짚기('이렇게 이해했어요')만 있고 무슨 문장이었는지는 비어 있었다.
  // renderTravel이 다른 날의 문장을 버린 뒤라(syncAdaptDay) 어제 문장은 돌아오지 않는다
  document.getElementById('travelIntent').value=adaptIntent;
  document.getElementById('travel').classList.add('show');
};
document.getElementById('travelClose').onclick=()=>document.getElementById('travel').classList.remove('show');
document.getElementById('travelIntentApply').onclick=()=>{
  const di=_adapt? _adapt.di : parseInt(document.getElementById('travelDay').value||'0',10)||0;
  applyIntent(document.getElementById('travelIntent').value, di);
};
document.getElementById('travelIntent').addEventListener('keydown',e=>{ if(e.key==='Enter'){ e.preventDefault(); document.getElementById('travelIntentApply').click(); } });
/**
 * 그곳으로 가는 길찾기 — **좌표로** 연다. '보기' 링크(`extMapLink`)는 이름 검색이라 같은 이름의 다른 곳이 섞인다
 * ('길 보기'가 'map.kakao.com/link/search/서울 경복궁'을 열었다, 2026-10-03 UX 검토). 국내는 카카오맵 길찾기 —
 * 카카오 장소 id를 알면 `extMapLink`가 이미 그 장소로 가는 길찾기를 준다 — 해외는 Google 지도 길찾기(Place ID가 있으면 함께).
 * @param {any} place @returns {{href:string,label:string}}
 */
function travelDirLink(place){
  const lat=+place.lat, lng=+place.lng, view=extMapLink(place);
  if(inKorea({lat,lng})){
    if(view.href.startsWith('https://map.kakao.com/link/to/')) return view;
    const name=String(place.name||'').replace(/,/g,' ').trim()||'도착';   // 쉼표는 '이름,위도,경도'의 구분자다
    return {href:`https://map.kakao.com/link/to/${encodeURIComponent(name)},${lat},${lng}`, label:'카카오맵 길찾기 ↗'};
  }
  const pid=String(place.placeId||'');
  return {href:`https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}${pid?`&destination_place_id=${encodeURIComponent(pid)}`:''}`, label:'Google 지도 길찾기 ↗'};
}
// '다음 장소' 칸의 → 는 꾸밈이었다(누르면 아무 일도 없었다, 2026-10-03 UX 검토) — 실제로 그곳으로 가는 길찾기로 둔다
function travelGoLink(place, text){
  if(!place||!hasLoc(place)) return '';
  const l=travelDirLink(place);
  return `<a class="travelGo" href="${escAttr(l.href)}" target="_blank" rel="noopener" aria-label="${escAttr((place.name||'다음 장소')+' '+l.label)}">${esc(text||'길찾기 ↗')}</a>`;
}
function renderTravel(di, clock){
  const when=clock||travelClock(), t=trip(), d=t.days[di], colors=cityColors();
  syncAdaptDay(when);   // 어제 고른 컨디션·문장은 오늘 추천에 쓰지 않는다
  const v=travelDayView(di, when), period=v.period, outside=period.phase==='BEFORE'||period.phase==='AFTER';
  const modeTitle=v.isToday?'지금 · 여행 중':period.phase==='AFTER'?`Day ${di+1} 돌아보기`:`Day ${di+1} 미리보기`;
  document.getElementById('travelModeTitle').textContent=modeTitle;
  document.getElementById('travel').setAttribute('aria-label',modeTitle);
  const intent=document.getElementById('travelIntent');
  intent.setAttribute('aria-label',v.isToday?'지금 상태나 원하는 것을 적어 주세요':'이 날 원하는 여행 방식을 적어 주세요');
  intent.placeholder=v.isToday?'예: 오늘 좀 피곤해서 많이 걷기 싫어':'예: 이 날은 적게 걷고 여유롭게 보고 싶어';
  document.getElementById('travelTitle').textContent=`Day ${di+1}${d.title?` · ${d.title}`:''}`;
  document.getElementById('travelSub').textContent=[dateOf(di),d.drive,d.note].filter(Boolean).join('  ·  ');
  // 기간 밖이면 '오늘'이 아니라는 사실을 맨 위에서 말한다 — 이 화면은 그때 보기 전용이다
  const notice=document.getElementById('travelPeriodNote');
  if(notice){
    notice.hidden=!outside;
    notice.textContent= period.phase==='BEFORE'? `여행 전이에요 · D-${period.daysUntil} — 일정을 미리 볼 수 있고, 다녀옴 표시는 여행 중에 할 수 있어요`
                      : period.phase==='AFTER'? '지난 여행이에요 — 일정을 돌아볼 수 있어요' : '';
  }
  const listTitle=document.getElementById('travelListTitle'); if(listTitle) listTitle.textContent=v.isToday?'오늘 일정':'이 날 일정';
  const list=document.getElementById('travelList'); list.innerHTML='';
  const currentBox=document.getElementById('travelCurrent'),nextBox=document.getElementById('travelNext');
  currentBox.innerHTML=''; nextBox.innerHTML=''; currentBox.hidden=false; nextBox.hidden=false;
  renderEnergy(di); renderSuggestions(di,when); renderDayFlow(di);   // 장소가 없는 날에도 "지금 뭐 하지"에는 답해야 한다
  if(!d.spots.length){ currentBox.innerHTML='<div class="travelKicker">현재 장소</div><div class="travelPlace">자유 일정</div>'; nextBox.hidden=true; list.innerHTML='<div class="hint" style="padding:20px 4px">등록된 장소가 없어요 — 이동일이거나 자유 일정이에요.</div>'; return; }
  // 전날 숙소 이월: Day 2+에서 전날 숙소가 있으면 상단에 가상 항목으로 표시(오늘 데이터엔 복제 안 함).
  // 실제 이동은 비숙소 앵커·분리 가지까지 dayContext가 정한다. carry는 숙소 표시만 맡는다.
  const ctx=dayContext(di), carry=ctx.carry, tl=ctx.timeline, iso=isoDateOf(di);
  const etas=tl.map(x=>x.eta);
  const routes=new Map(ctx.legs.map(leg=>[leg,requestLeg(leg.from,leg.to,leg.mode,leg.when,leg.timeZone)]));
  const incomingBySpot=new Map(ctx.legs.map(leg=>[leg.spotIndex,leg]));
  const today=iso===when.todayISO, nowMin=when.nowMin;
  const ast=(_adapt&&_adapt.di===di)? _adapt.state : null;   // 이 날의 엔진 상태(오늘이 아니면 live가 아니다)
  const st=(today&&ast)? ast : null;
  // '다음 장소' 한 줄 — 이 장소로 오는 이동과 도착, 언제 나서면 되는지. 지금 카드와 미리보기가 같은 문장을 쓴다
  const legOf=(idx)=>{
    const sp=d.spots[idx], inLeg=incomingBySpot.get(idx), mode=legModeOf(d,sp), route=inLeg?routes.get(inLeg):null;
    // 분은 ETA와 같은 함수로 낸다 — 고른 수단의 경로를 쓴다
    const travelMin=inLeg?legMinutes(inLeg.from,inLeg.to,mode,inLeg.when,ctx.timeZone):0;
    // 출발점이 없으면 이동을 모른다 — 그때 '몇 분 여유'를 말하면 위 문장과 모순된다
    const adv=(inLeg&&ast)? TC_ADAPT.departureAdvice(ast, ast.items[idx], travelMin) : null;
    return {sp, inLeg, mode, route, travelMin, adv, departHtml:adv?`<div class="travelDepart ${adv.level.toLowerCase()}">${esc(adv.text)}</div>`:''};
  };
  const arrival=(idx, live)=>{
    const {sp, inLeg, mode, route, travelMin, adv, departHtml}=legOf(idx);
    // 경로를 아직 못 받았거나(조회 중) 못 받으면(실패·미지원) 거리로 낸 추정을 그렇다고 말한다 — '계산 중'에 머물지 않는다.
    // 들어오는 구간이 없으면(출발점이 없는 첫 장소) 계산할 이동이 없다.
    const move=!inLeg? '출발점(숙소)을 정하면 여기까지 이동 시간도 계산해요'
      : route? `${MODE_ICON[mode]} ${fmtDur(travelMin*60)} 이동`
      : `${MODE_ICON[mode]} 약 ${Math.max(1,Math.round(travelMin))}분 이동(거리로 추정)`;
    // 예약이 있는 곳은 그 시각도 함께 — '12:03 도착 예상' 옆에 '18:58쯤 출발하면'만 있으면 두 시각이 서로 다른 말을 한다
    // 여행 중에 출발 안내가 '지금 출발하면 11:18 도착'이라고 말하면 계획의 '11:30 도착 예상'은 적지 않는다 —
    // 두 시각이 나란히 서로 다른 말을 했다(2026-10-03 UX 검토). 계획 시각은 여행 전·다른 날 미리보기의 몫이다.
    const etaText=sp.at? `${esc(sp.at)} 도착(내가 정한 시각)` : (live&&adv)? '' : `${hm(etas[idx])} 도착 예상`;
    return `<div class="travelFacts">${[move, etaText, sp.bookAt?`예약 ${esc(sp.bookAt)}`:''].filter(Boolean).join(' · ')}</div>${departHtml}`;
  };
  const backHtml=()=>{
    const bl=ctx.backLeg, r=routes.get(bl);
    return `<div class="travelKicker">다음 장소</div><strong>🏠 ${esc(bl.to.name)}</strong><div class="travelFacts">숙소 복귀 · ${r?`${MODE_ICON[bl.mode]} ${fmtDur(r.sec)} 이동`:`${MODE_ICON[bl.mode]} 약 ${Math.max(1,Math.round(legMinutes(bl.from,bl.to,bl.mode,bl.when,ctx.timeZone)))}분 이동(거리로 추정)`}</div><div class="travelNowActions">${travelGoLink(bl.to)}</div>`;
  };
  if(st){
    // 여행 중의 맨 위는 '지금' 카드 하나다(2026-10-03 UX 검토 — 위 칸은 하루의 마지막 장소를 '지금쯤 지나왔어요'라 하고
    // 아래 칸은 첫 장소를 '다음'이라 해 서로 다른 가정에 서 있었고, '다녀왔어요'는 J 카드 세 장 아래에 묻혀 있었다).
    // 판정은 엔진 상태 하나로 한다:
    //  · 머리(#travelCurrent) — 시각상 지나왔는데 표시가 없는 곳을 **먼저 묻는다**. 자동 완료는 하지 않으니(사용자가 누른다)
    //    누르지 않으면 뒤 계산이 전부 틀어진다. 없으면 마지막으로 다녀온 곳, 아무것도 시작 전이면 '출발 전', 할 말이 없으면 비운다.
    //  · 몸(#travelNext) — 엔진의 다음(아직 안 끝난 것). 머무는 중이면 언제까지와 그다음을, 아니면 오는 길과 도착을 말하고
    //    다녀왔어요·건너뛰기가 바로 거기 있다. ⚠️ 머무는 곳을 머리에 두면 몸과 같은 곳이 되고, 몸에서 빼면 19시 예약에
    //    늦었다는 경고가 사라진다.
    const open=it=>it.status!=='COMPLETED'&&it.status!=='SKIPPED'&&it.status!=='CANCELLED';
    // 숙소는 '다녀온 곳'이 아니다 — 숙소에서 하루를 시작하면 첫 물음이 '다녀온 곳을 표시해 주세요 · 호텔'이었다(2026-10-03)
    const unmarked=st.items.filter(it=>open(it)&&it.status!=='IN_PROGRESS'&&it.end<=nowMin&&!TC_ADAPT.isLodging(d.spots[it.si]));
    const lastDone=st.items.filter(it=>it.status==='COMPLETED').pop()||null;
    const target=(st.nextItem&&st.nextItem.end>nowMin)? st.nextItem : null;
    if(unmarked.length){
      const u=unmarked[0], sp=d.spots[u.si];
      currentBox.innerHTML=`<div class="travelKicker">${v.canMark?'다녀온 곳을 표시해 주세요':'지금쯤 지나온 곳'}</div><div class="travelPlace">${catPrefix(sp)}${esc(sp.name)}</div>`+
        `<div class="travelFacts">${esc([`${hm(u.eta)} 도착 예정이던 곳`, unmarked.length>1?`표시하지 않은 곳이 ${unmarked.length-1}곳 더 있어요`:null].filter(Boolean).join(' · '))}</div>`;
      currentBox.appendChild(spotStatusRow(di,u.si,sp,!v.canMark,true));   // 먼저 물은 것이 이 화면의 주 버튼이다
    }else if(lastDone){
      const sp=d.spots[lastDone.si];
      currentBox.innerHTML=`<div class="travelKicker">마지막으로 들른 곳</div><div class="travelPlace small">${catPrefix(sp)}${esc(sp.name)}</div>`;
    }else if(st.items.length && nowMin<st.items[0].eta){
      const from=ctx.anchor;
      currentBox.innerHTML=`<div class="travelKicker">출발 전</div><div class="travelPlace small">${from?`${carry?'🏠 ':''}${esc(from.name||'출발점')}`:'아직 출발하지 않았어요'}</div>`+
        `<div class="travelFacts">${esc(from? `${hm(parseHM(d.startAt))}에 여기서 출발하는 일정이에요` : `오늘 일정은 ${hm(parseHM(d.startAt))}에 시작해요 · 출발점(숙소)을 정하면 첫 이동 시간도 계산해요`)}</div>`;
    }else currentBox.hidden=true;
    if(target){
      const sp=d.spots[target.si], here=target.status==='IN_PROGRESS';
      const after=here? st.items.find(it=>it.si>target.si&&open(it)) : null, asp=after? d.spots[after.si] : null;
      nextBox.innerHTML=`<div class="travelKicker">${here?'지금 일정':'다음 장소'}</div><div class="travelPlace">${catPrefix(sp)}${esc(sp.name)}</div>`+
        (here? `<div class="travelFacts">${esc([sp.bookAt?`예약 ${sp.bookAt}`:null, `${hm(target.end)}까지 머무는 일정`].filter(Boolean).join(' · '))}</div>`+
               // 약속 시각이 있는 곳은 그 시각이 지나면 '머무는 중'으로 잡힌다 — 아직 못 갔을 수도 있으니 늦었다는 말은 남긴다
               ((sp.bookAt||sp.at)? legOf(target.si).departHtml : '')+
               (asp? `<div class="travelFacts">다음 ${esc(asp.name)} · ${asp.at?`${esc(asp.at)} 도착(내가 정한 시각)`:`${hm(after.eta)} 도착 예상`}</div>` : '')
             : arrival(target.si, true));
      const act=document.createElement('div'); act.className='travelNowActions';
      // 머리에서 먼저 묻는 중이면 몸에는 다녀옴 버튼을 두지 않는다 — 한 카드에 '다녀왔어요'가 둘이면 어느 것이 지금인지 흐려진다
      if(!unmarked.length) act.appendChild(spotStatusRow(di,target.si,sp,!v.canMark,here));
      act.insertAdjacentHTML('beforeend', here? travelGoLink(asp,'다음 장소 길찾기 ↗') : travelGoLink(sp));
      { const story=storyFor(sp); if(story) act.insertAdjacentHTML('beforeend', storyButtonHtml(story,'travelGo story')); }
      nextBox.appendChild(act);
    }else if(ctx.backLeg) nextBox.innerHTML=backHtml();
    else if(unmarked.length) nextBox.hidden=true;   // 남은 것이 전부 '표시를 기다리는 곳'이면 머리의 물음이 할 일이다
    else nextBox.innerHTML=`<div class="travelKicker">다음 장소</div><strong>오늘 일정 완료</strong> <span aria-hidden="true">✓</span>`;
  }else{
    // 미리보기(여행 전·다른 날·날짜 없는 여행) — 그 날의 첫 장소와 그다음이다
    const current=d.spots[0], currentLink=hasLoc(current)?extMapLink(current):null;
    // 시각마다 뜻이 다르다 — 내가 정한 도착(at)은 '도착', 자동 계산은 '도착 예상', 상대가 정한 약속은 '예약'.
    // 메모(desc)는 사람이 적은 글이라 사실 줄에 섞지 않는다 — "07:00 도착" 메모가 "09:00 도착 예상" 옆에 사실처럼 붙었다.
    const currentFacts=[current.at?`${current.at} 도착(내가 정한 시각)`:`${hm(etas[0])} 도착 예상`,current.bookAt?`예약 ${current.bookAt}`:null,current.stayMin!=null?`체류 ${current.stayMin}분`:'머무는 시간 미정'].filter(Boolean);
    currentBox.innerHTML=`<div class="travelKicker">이 날 첫 장소</div><div class="travelPlace">${catPrefix(current)}${esc(current.name)}</div><div class="travelFacts">${currentFacts.map(esc).join(' · ')}</div>${current.desc?`<div class="travelMemo"><span>메모</span> ${esc(current.desc)}</div>`:''}<div class="travelActions">${currentLink?`<a href="${escAttr(currentLink.href)}" target="_blank" rel="noopener">${currentLink.label}</a>`:''}${safeUrl(current.bookUrl)?`<a href="${escAttr(safeUrl(current.bookUrl))}" target="_blank" rel="noopener">예약 정보</a>`:''}</div>`;
    // '다음'은 엔진이 고른 남은 것 중 첫 장소의 **뒤**다 — 위 칸의 첫 장소가 '다음'으로 또 나오지 않는다
    let nextIdx=ast? (ast.nextItem? ast.nextItem.si : -1) : 0;
    if(nextIdx===0){
      nextIdx=1;
      while(d.spots[nextIdx] && (d.spots[nextIdx].status==='COMPLETED'||d.spots[nextIdx].status==='SKIPPED'||d.spots[nextIdx].status==='CANCELLED')) nextIdx++;
    }
    const next=d.spots[nextIdx];
    if(next) nextBox.innerHTML=`<div class="travelKicker">다음 장소</div><strong>${esc(next.name)}</strong>${arrival(nextIdx)}<div class="travelNowActions">${travelGoLink(next)}${(st=>st?storyButtonHtml(st,'travelGo story'):'')(storyFor(next))}</div>`;
    else if(ctx.backLeg) nextBox.innerHTML=backHtml();
    else nextBox.innerHTML=`<div class="travelKicker">다음 장소</div><strong>${v.isToday?'오늘 일정 완료':'이 날 일정 끝'}</strong> <span aria-hidden="true">✓</span>`;
  }
  if(carry){
    const el=extMapLink(carry);
    const cd=document.createElement('div'); cd.className='tSpot carry'; cd.style.setProperty('--c','#7a86ad');
    cd.innerHTML=`<div class="n"><span class="eta">🏠</span> ${esc(carry.name)} <span style="font-size:.75rem;color:var(--subtle)">전날 숙소 · ${hm(parseHM(d.startAt))} 출발</span></div>`+
      `<a class="tLink" href="${escAttr(el.href)}" target="_blank" rel="noopener">🧭 ${el.label}</a>`;
    list.appendChild(cd);
  }
  d.spots.forEach((s,si)=>{
    const incoming=ctx.legs.filter(l=>l.spotIndex===si);
    for(const leg of incoming){
      const mode=leg.mode,c=routes.get(leg);
      const lg=document.createElement('div'); lg.className='tLeg';
      lg.textContent = (incoming.length>1?`${leg.from.name||'출발점'}에서 · `:'')+(c
        ? `${MODE_ICON[mode]} ${fmtDur(c.sec)} · ${(c.m/1000).toFixed(1)}km${((mode==='car'||mode==='taxi')&&c.taxi)?` · 🚕약 ${c.taxi.toLocaleString()}원`:''}`
        : `↘ 직선 ${haversine(leg.from,s).toFixed(1)}km`);
      list.appendChild(lg);
    }
    const div=document.createElement('div'); div.className='tSpot'+(s.status==='COMPLETED'?' done':(s.status==='SKIPPED'?' skipped':'')); div.style.setProperty('--c',spotColor(s,di,colors));
    const tmeta=[];
    if(s.bookAt) tmeta.push(`🎫 예약 ${esc(s.bookAt)}`);
    if(s.cost) tmeta.push(`💳 ${costWithPeople(s,'cost',costLabel)}`);
    div.innerHTML=`<div class="n"><span class="eta">${hm(etas[si])}</span> ${si+1}. ${catPrefix(s)}${esc(s.name)}${s.opt?` <span style="font-size:.75rem;color:var(--subtle)">(${esc(spotPriorityLabel('OPT'))})</span>`:''}</div>`+
      (tmeta.length?`<div class="d" style="color:var(--meta-cost)">${tmeta.join(' · ')}</div>`:'')+
      `<div class="d">${esc(s.desc).replace(/\n/g,'<br>')}</div>`;
    // 다녀왔어요가 먼저, 지도·예약 링크는 그 아래 보조다 — 줄마다 채운 초록 '카카오맵에서 보기'가 테두리뿐인
    // '다녀왔어요'보다 무거워 위계가 뒤집혀 있었다(2026-10-03 UX 검토). 아직 오지 않은 날에는 다녀옴 버튼이 없다.
    div.appendChild(spotStatusRow(di,si,s,!v.canMark));
    const links=document.createElement('div'); links.className='tLinks';
    links.innerHTML=((bu=>bu?`<a class="tLink" href="${escAttr(bu)}" target="_blank" rel="noopener">🎫 예약 열기</a>`:'')(safeUrl(s.bookUrl)))+
      (hasLoc(s)
        ? ((el=>`<a class="tLink" href="${escAttr(el.href)}" target="_blank" rel="noopener">🧭 ${el.label}</a>`)(extMapLink(s)))
        : `<span style="font-size:12px;color:var(--meta-warning)">📍 위치 미지정</span>`)+
      ((st=>st?storyButtonHtml(st,'tLink story'):'')(storyFor(s)));
    div.appendChild(links);
    list.appendChild(div);
  });
  // 하루의 끝 — 숙소로 돌아가는 구간 (사이드바·지도와 같은 기준)
  if(ctx.backLeg){
    for(const leg of ctx.backLegs){
      const c=routes.get(leg),lg=document.createElement('div'); lg.className='tLeg';
      lg.textContent=(ctx.backLegs.length>1?`${leg.from.name||'출발점'}에서 · `:'')+(c?`${MODE_ICON[leg.mode]} ${fmtDur(c.sec)} · ${(c.m/1000).toFixed(1)}km`:`↘ 직선 ${haversine(leg.from,leg.to).toFixed(1)}km`);
      list.appendChild(lg);
    }
    const bl=ctx.backLeg;
    const el=extMapLink(bl.to);
    const bd=document.createElement('div'); bd.className='tSpot carry'; bd.style.setProperty('--c','#7a86ad');
    bd.innerHTML=`<div class="n"><span class="eta">🏠</span> ${esc(bl.to.name)} <span style="font-size:.75rem;color:var(--subtle)">숙소 복귀 · 자동</span></div>`+
      `<a class="tLink" href="${escAttr(el.href)}" target="_blank" rel="noopener">🧭 ${el.label}</a>`;
    list.appendChild(bd);
  }
}

// ───────────────── 로그인 · 클라우드 동기화 (Supabase) ─────────────────
const SUPA_URL='https://gdnhrwtfidjimtabgovh.supabase.co';
const SUPA_KEY='sb_publishable_2C-n1YFvE9Cw9B7L7B6Trw_XO3Val5q';
// 함께하기·버전 이력·여행 동기화·실시간은 TripCanvas API를 지난다(PR12). 로그인은 auth.js가 감싼다(PR11).
// 서버가 LEGACY 레지스트리면 API가 다시 Supabase를 부르므로, 데이터는 그대로 있고 앞단만 바뀐 것이다.
const API_BASE = (typeof window!=='undefined' && window.__TC_API_BASE) ||
  (/^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? 'http://localhost:3000' :
    location.hostname === 'tripcanvas-ai.vercel.app' ? location.origin + '/nas' : TC_API.DEFAULT_BASE);
/** API·실시간이 함께 쓰는 토큰. Supabase JWT든 자체 Auth 세션이든 auth.js가 같은 모양으로 준다 */
async function apiToken(){ return TC_AUTH.getToken(); }
// Supabase 클라이언트는 **자체 Auth를 감쌀 때만** 남는다(아래 TC_AUTH.configure의 supabase).
// 데이터는 전부 TC_API(NAS)를 지난다 — 가격 관측 기록도 /api/v1/trips/:id/prices로 옮겼고
// app.js에 sb.rpc·sb.from 호출은 하나도 없다(통합 테스트가 이걸 지킨다).
if(window.supabase) sb = window.supabase.createClient(SUPA_URL, SUPA_KEY);
/**
 * 서버 데이터(동기화·함께하기·버전 이력)를 쓸 수 있는가 — **로그인 상태와 TC_API만** 본다.
 * 예전에는 Supabase SDK(`sb`)가 있는지로 막아서, CDN이 막히면 자체 Auth 로그인은 되는데 업로드·당겨오기·
 * 초대 미리보기가 조용히 멈추고 '같이 짜기'가 다시 로그인을 요구했다. `sb`는 레거시 실시간 채널에만 쓴다.
 * Supabase Auth 모드에서는 로그인 자체가 SDK를 지나므로(`sb`가 없으면 `user`도 없다) 예전과 같다.
 */
function cloudReady(){ return !!user && typeof TC_API!=='undefined'; }
TC_API.configure({baseUrl:API_BASE, getToken:apiToken});
TC_AUTH.configure({baseUrl:API_BASE,
  socialStartBaseUrl:API_BASE.endsWith('/nas') ? TC_AUTH.DEFAULT_BASE : API_BASE, supabase:sb,
  storage:(typeof localStorage!=='undefined' ? localStorage : null)});
// 로그인 상태가 바뀌는 자리는 **하나다** — 어느 Auth를 쓰든 여기로 온다.
TC_AUTH.onChange(next=>{
  // 로그인 병합은 "계정이 바뀐 순간"에만 돈다. 토큰 자동 갱신(TOKEN_REFRESHED)에도 병합을 돌리면
  // 오래 열어둔 탭이 몇 시간 뒤 제 로컬본을 다시 올려 다른 기기의 최신 편집을 덮어썼다.
  const switched = (next&&next.id) !== (user&&user.id);
  if(switched){
    syncAccountEpoch++;
    clearTimeout(cloudRetryT); clearTimeout(syncTimer);
    syncConflicts=[]; currentSyncConflict=null;
    document.getElementById('syncConflictBg').classList.remove('show');
  }
  user = next;
  if(switched){ jToneRevision++; jToneSaving=false; jToneMessage=''; refreshJCopy(); }
  if(switched) document.querySelectorAll('img[data-cover-trip]').forEach(img=>{ img.removeAttribute('src'); img.hidden=true; });
  if(!user) tripRoles={};   // 로그아웃하면 서버 역할은 의미가 없다 — 로컬 사본은 소유자로 다룬다
  updateAuthUI();
  if(user) runAuthResume();   // 로그인이 필요해 멈췄던 기능(같이 짜기·가고 싶은 곳)을 이어서 연다
  if(user && switched) syncOnLogin().then(completePendingJoin);
  else if(!user) updateCollabUI();
});
// ⚠️ 어느 Auth로 로그인할지는 **서버가 정한다**(/api/v1/auth-config). 여기서 고르면, 서버에 자체 Auth가
// 꺼져 있는데 웹만 그쪽으로 로그인하려다 아무 데도 못 들어간다. 답이 없으면 오늘 그대로(Supabase)다.
TC_AUTH.resolveProvider().then(p=>{
  // 소셜 로그인이 실패해 돌아왔으면 이어서 열 기능도 잊는다 — 다음에 우연히 로그인했을 때 엉뚱한 화면이 열리지 않게
  if(p==='TRIPCANVAS') return TC_AUTH.restore().then(()=>{if(TC_AUTH.socialError()){clearAuthResumeKey();toast(TC_AUTH.socialError());}});
  TC_AUTH.attachSupabase();   // SDK가 제 저장소에서 세션을 복구하고 onChange로 알려 준다
});
function updateAuthUI(){
  const b=document.getElementById('authBtn'); if(!b) return;
  // 로그인된 상태의 버튼이 하는 일은 **로그아웃**이다 — 이름만 강조색으로 보이면 누르면 나가는 줄 모른다(2026-09-27 UX 검토).
  if(user){ b.textContent='로그아웃 · '+(user.email||'').split('@')[0]; b.title=`${user.email||''}로 로그인했어요`; b.classList.remove('primary'); }
  else { b.textContent='로그인'; b.title='로그인하면 여행이 내 계정에 저장돼 어느 기기서든 열려요'; b.classList.add('primary'); }
  b.setAttribute('aria-label',b.textContent);
  // ☰ '같이 짜기' 부제의 '로그인 필요'는 로그아웃일 때만 참이다
  document.querySelectorAll('#hdrMenu .needsLogin').forEach(el=>{ el.hidden=!!user; });
  updateCollabUI();
  updateSaveState();
}
// revision 비교 후에만 쓰는 낙관적 동시성 제어(CAS). 실패해도 로컬 편집은 유지한다.
let cloudRetryT=null, syncConflicts=[], currentSyncConflict=null;
/** 예전 rpcRow 자리 — 오류를 던지는 규약까지 같아 호출부가 그대로다 */
async function apiRow(name,args,tripId){
  const {data,error}=await TC_API.rpc(name,args,tripId);
  if(error) throw error;
  return Array.isArray(data)?data[0]:data;
}
function cloudSyncActive(delay){
  if(suppressCloudOnce){ suppressCloudOnce=false; return; }
  if(!cloudReady()) return;
  clearTimeout(cloudRetryT); clearTimeout(syncTimer);
  syncTimer=setTimeout(syncStaleTrips,delay!=null?delay:800);
}
// 활성 여행만 올리면 안 된다: 편집 직후 다른 여행으로 전환하면 디바운스가 취소돼 그 편집이 영영 안 올라가고,
// 로컬만 앞선 채 revision은 그대로라 다음 병합이 그걸 "깨끗한 상태"로 착각한다. 지문이 밀린 여행을 모두 올린다.
function syncStaleTrips(){
  for(const t of store.trips){
    const entry=syncMeta[t.id];
    if(!entry || entry.hash!==TC_SYNC.hashTrip(t)) syncTripCloud(t);
  }
}
async function syncTripCloud(t,opts){
  if(!cloudReady()||!t) return;
  if(isSampleTrip(t)&&!(syncMeta[t.id]&&syncMeta[t.id].revision)) return;
  const entry=syncEntry(t.id), force=!!(opts&&opts.force);
  if(entry.status==='conflict'&&!force) return;
  if(!TC_COLLAB.canEdit(myRole(t.id))) return;      // 보기 권한은 올리지 않는다 — 서버도 42501로 거절한다
  if(entry.status==='forbidden'&&!force) return;    // 권한 오류는 재시도해도 같다. 역할이 바뀌면 refreshTripRoles가 다시 dirty로 돌린다
  const account=user.id, epoch=syncAccountEpoch, key=epoch+':'+t.id;
  if(syncUploads.has(key)) return;
  const sent=JSON.parse(JSON.stringify(t)), sentHash=TC_SYNC.hashTrip(sent);
  const current=()=>user&&user.id===account&&syncAccountEpoch===epoch&&syncMeta[t.id]===entry;
  let resync=false;
  syncUploads.add(key);
  entry.status='syncing'; persistSyncMeta();
  syncInFlight++;
  try{
    const row=await TC_API.sync.save(t.id,sent,entry.revision,force);
    if(!current()){
      const pending=syncMeta[t.id];
      if(user&&user.id===account&&syncAccountEpoch===epoch&&pending&&['delete-pending','delete-error'].includes(pending.status)
          &&pending.revision===entry.revision&&row&&!row.conflict){
        pending.revision=Number(row.revision)||1; persistSyncMeta();
      }
      return;
    }
    if(!row) throw new Error('empty sync response');
    if(row.conflict){
      // entry.revision(로컬이 파생된 base)은 그대로 둔다 — 서버 revision을 stamp하면 미해결 충돌이
      // 다음 병합에서 "안전한 업로드"로 둔갑해 원격본을 조용히 날린다.
      entry.status='conflict'; persistSyncMeta();
      // '이 기기 것 유지'(force)를 했는데도 삭제 충돌이면 서버가 되살리기를 거절한 것이다 — 지운 여행은 주최자만 되살린다.
      // 같은 카드를 이유 없이 다시 띄우면 끝없이 같은 버튼을 누르게 된다(reviveRefused가 그 버튼을 거둔다)
      enqueueSyncConflict({kind:row.deleted_at?'remote-deleted':'changed-both',local:t,remote:row.data||null,revision:Number(row.revision)||entry.revision,deleted_at:row.deleted_at||null,reviveRefused:force&&!!row.deleted_at});
      return;
    }
    const latest=store.trips.find(x=>x.id===t.id);
    resync=!!latest&&TC_SYNC.hashTrip(latest)!==sentHash;
    entry.revision=Number(row.revision)||1; entry.status=resync?'dirty':'clean'; entry.op=''; entry.hash=sentHash; persistSyncMeta();
    cloudSnapshot(sent,entry.revision);
  }catch(e){
    if(!current()) return;
    if(TC_COLLAB.isForbiddenError(e)){
      entry.status='forbidden'; persistSyncMeta();
      reportOperationalError('cloud.forbidden',e);
      toast(TC_COLLAB.forbiddenText(e,myRole(t.id)),'#b4342a');
      return;
    }
    entry.status='error'; persistSyncMeta();
    reportOperationalError('cloud.sync',e,{status:Number(e&&e.status)});
    clearTimeout(cloudRetryT);
    cloudRetryT=setTimeout(syncStaleTrips,15000);   // 여러 여행이 함께 실패해도 재시도에서 빠지지 않게 밀린 것 전부
    // 원인을 감추지 않는다 — 서버가 준 문장을 그대로 보여 준다(§저장 실패는 스스로 설명해야 한다)
    toast(TC_SYNC.saveFailText(e),'#b4342a',{label:'재시도',fn:()=>syncTripCloud(t)});
  }finally{
    syncUploads.delete(key);
    syncInFlight--; if(!syncInFlight&&syncMetaStale) refreshSyncMetaFromStorage();
    const pending=syncMeta[t.id];
    if(user&&user.id===account&&syncAccountEpoch===epoch&&pending&&['delete-pending','delete-error'].includes(pending.status)){
      await performCloudDelete(t.id,pending.op);
    }else if(resync&&current()) cloudSyncActive(0);
  }
}
async function flushPendingSync(){
  if(!cloudReady()) return;
  for(const [id,entry] of Object.entries(syncMeta)){
    if(entry.status==='delete-pending'||entry.status==='delete-error') await performCloudDelete(id,entry.op);
  }
}
window.addEventListener('online',async()=>{ if(cloudReady()){ await flushPendingSync(); cloudSyncActive(0); } });

// 버전 히스토리: 여행별 10분에 1회 스냅샷, 최근 15개 유지
const _snapAt={};
async function cloudSnapshot(t,revision){
  if(!cloudReady()) return;
  const now=Date.now();
  if(_snapAt[t.id]&&now-_snapAt[t.id]<10*60*1000) return;
  _snapAt[t.id]=now;
  try{
    // 방금 동기화가 성공한 직후라 저장본과 이 여행이 같다 — 서버가 저장본을 떠 두고 오래된 것도 알아서 정리한다
    const {error}=await TC_API.snapshots.create(t.id,t.name);
    if(error) throw error;
  }catch(e){ reportOperationalError('cloud.snapshot',e); }
}
// 버전 기록 목록 (여행 설정 모달)
async function loadSnapList(){
  const box=document.getElementById('snapList');
  if(!cloudReady()){ box.innerHTML='<div class="hint">로그인하면 자동으로 버전이 기록돼요 (10분 간격)</div>'; return; }
  box.innerHTML='<div class="hint">불러오는 중…</div>';
  const {data,error}=await TC_API.snapshots.list(store.activeId);
  if(error||!data||!data.length){ box.innerHTML='<div class="hint">저장된 버전이 없어요 (10분 간격 자동 기록)</div>'; return; }
  box.innerHTML='';
  data.forEach(r=>{
    const d=new Date(r.created_at);
    const row=document.createElement('div'); row.className='snapRow';
    row.innerHTML=`<span>${d.getMonth()+1}/${d.getDate()} ${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}</span>`;
    // 복원도 편집이다 — 보기 권한에는 버튼을 두지 않고, 그려 둔 뒤 권한이 바뀐 경우는 누를 때 막는다
    if(readOnly()){ box.appendChild(row); return; }
    const btn=document.createElement('button'); btn.className='btn sm'; btn.textContent='복원';
    btn.onclick=async()=>{
      if(!guardEdit()) return;
      if(!confirm('이 시점으로 복원할까요? (현재 상태는 ↩️ 실행취소로 되돌릴 수 있어요)'))return;
      const {data:full,error:fe}=await TC_API.snapshots.load(store.activeId,r.id);
      const restoredResult=full&&validateTripPayload(full.data);
      const restored=restoredResult&&restoredResult.ok&&restoredResult.value;
      if(fe||!restored){ toast('손상된 버전이라 복원하지 않았어요','#b4342a'); return; }
      const idx=store.trips.findIndex(t=>t.id===store.activeId);
      document.getElementById('tripModalBg').classList.remove('show');
      commit(()=>{ if(idx>=0) store.trips[idx]=restored; activeDay=0; }, {fit:fitEntry}); toast('복원됐어요 (↩️로 되돌리기 가능)');
    };
    row.appendChild(btn); box.appendChild(row);
  });
}
function cloudDelete(clientId,deletedTrip){
  const op=uid()+Date.now();
  TC_SYNC.beginDelete(syncMeta,clientId,op); persistSyncMeta();
  if(cloudReady()) performCloudDelete(clientId,op,deletedTrip);
}
async function performCloudDelete(clientId,op,deletedTrip){
  if(!cloudReady()||syncUploads.has(syncAccountEpoch+':'+clientId)) return;
  const account=user.id, epoch=syncAccountEpoch;
  const current=()=>user&&user.id===account&&syncAccountEpoch===epoch;
  const entry=syncEntry(clientId);
  try{
    const row=await TC_API.sync.tombstone(clientId,entry.revision);
    if(!current()) return;
    if(row&&row.conflict){
      entry.status='conflict'; persistSyncMeta();   // base revision 유지 (위 syncTripCloud와 같은 이유)
      // 밀린 삭제(재시도·온라인 복귀)는 지운 여행의 사본 없이 온다(local:null) — 어느 여행인지는 id로 남긴다
      enqueueSyncConflict({id:clientId,kind:row.deleted_at?'remote-deleted':'changed-both',local:deletedTrip||null,remote:row.data||null,revision:Number(row.revision)||entry.revision,deleted_at:row.deleted_at||null});
      return;
    }
    const result=TC_SYNC.finishDelete(syncMeta,clientId,op,Number(row&&row.revision)||entry.revision||1); persistSyncMeta();
    if(result.resync){ const restored=store.trips.find(t=>t.id===clientId); if(restored) syncTripCloud(restored); }
  }catch(e){
    if(!current()||syncMeta[clientId]!==entry) return;
    if(TC_COLLAB.isForbiddenError(e)){ reportOperationalError('cloud.delete.forbidden',e); delete syncMeta[clientId]; persistSyncMeta(); toast('여행 삭제는 주최자만 할 수 있어요 — 이 기기에서만 지워졌고, 다음 로그인 때 다시 내려와요','#b8650f'); return; }
    reportOperationalError('cloud.delete',e); entry.status='delete-error'; entry.op=op; persistSyncMeta(); toast('삭제 동기화 실패 — 재시도가 필요해요','#b4342a',{label:'재시도',fn:()=>performCloudDelete(clientId,op,deletedTrip)}); }
}
function reconcileUndoDeletes(){
  for(const t of store.trips){
    const entry=syncMeta[t.id];
    if(entry&&['delete-pending','delete-error','tombstoned'].includes(entry.status)){
      TC_SYNC.undoDelete(syncMeta,t.id);
      if(cloudReady()) syncTripCloud(t);
    }
  }
  persistSyncMeta();
  // 충돌을 묻는 동안 되돌리기로 여행이 돌아오면 '이 기기 것'이 삭제에서 그 여행으로 바뀐다 — 질문도 다시 그린다
  if(currentSyncConflict) paintSyncConflict();
}

function enqueueSyncConflict(conflict){ syncConflicts.push(conflict); if(!currentSyncConflict) showNextSyncConflict(); }
/** 충돌이 가리키는 여행. 밀린 삭제의 충돌에는 로컬 사본이 없다(local:null) — 그때는 원격본이나 남겨 둔 id로 찾는다 */
function conflictTripId(c){ return (c.local&&c.local.id)||(c.remote&&c.remote.id)||c.id||null; }
/**
 * 충돌의 '이 기기 것' — **지금 store에 있는** 그 여행. 없으면 이 기기에서 지운 것이다(삭제 충돌).
 * ⚠️ `c.local`로 가르지 않는다. 바로 지운 경우(deleteTrip→cloudDelete)는 지운 여행의 사본이 c.local로 실려 와서
 * '이 기기 것 유지'가 그 사본을 force로 되올렸고(서버에서 되살아나고 다른 기기의 편집은 덮였다), 반대로 묻는 동안
 * 되돌리기로 돌아온 여행은 c.local이 없어도 이 기기 것이다. 문구·사본 선택지·버튼 동작이 전부 이 기준 하나를 쓴다.
 */
function conflictDeviceTrip(c){ const id=conflictTripId(c); return (id&&store.trips.find(t=>t.id===id))||null; }
function showNextSyncConflict(){
  currentSyncConflict=syncConflicts.shift()||null;
  if(!currentSyncConflict){ document.getElementById('syncConflictBg').classList.remove('show'); return; }
  paintSyncConflict();
  document.getElementById('syncConflictBg').classList.add('show');
}
/** 지금 묻는 충돌을 그린다. 무엇을 보였는지(`deletedHere`)를 남겨, 누를 때 그 사이 바뀌었으면 다시 묻는다 */
function paintSyncConflict(){
  const c=currentSyncConflict; if(!c) return;
  const local=conflictDeviceTrip(c), name=(local||c.local||c.remote||{}).name||'여행';
  c.deletedHere=!local;
  // 이 기기에서 지운 여행이면 남길 사본이 없다 — 두 선택지가 각각 무엇이 되는지(되살리기/지우기)를 말한다
  document.getElementById('syncConflictText').textContent=c.reviveRefused
    ? `“${name}” — 주최자가 지운 여행이라 주최자만 되살릴 수 있어요. 이 기기 것은 사본으로 남겨 주세요.`
    : local
      ? `“${name}”이 다른 기기에서도 변경됐어요. 어느 버전을 보존할지 선택하세요.`
      : `이 기기에서 지운 “${name}”이 다른 기기에서 변경됐어요. 저장된 것으로 바꾸면 여행이 돌아오고, 이 기기 것을 유지하면 지워져요.`;
  document.getElementById('syncUseDevice').style.display=c.reviveRefused?'none':'';
  document.getElementById('syncKeepCopy').style.display=local?'':'none';
}
function replaceWithRemote(c){
  const id=conflictTripId(c), idx=store.trips.findIndex(t=>t.id===id);
  const remoteResult=c.remote&&validateTripPayload(c.remote);
  const remote=remoteResult&&remoteResult.ok&&remoteResult.value;
  if(c.remote&&!remote){ reportOperationalError('cloud.conflict.invalid',new Error('validation')); toast('클라우드 데이터가 손상되어 적용하지 않았어요','#b4342a'); return false; }
  if(idx>=0){ if(remote&&!c.deleted_at) store.trips[idx]=remote; else store.trips.splice(idx,1); }
  if(remote&&idx<0&&!c.deleted_at) store.trips.push(remote);
  if(!store.trips.length) store.trips=[{id:uid(),name:'새 여행',start:'',days:[{title:'',drive:'',note:'',spots:[]}]}];
  if(!store.trips.find(t=>t.id===store.activeId)) store.activeId=store.trips[0].id;
  // 사본 없는 삭제 충돌도 여기서 풀어야 한다 — 안 풀면 conflict로 남아 이후 편집이 영영 올라가지 않는다
  if(id) syncMeta[id]={revision:c.revision,status:c.deleted_at?'tombstoned':'clean',op:'',hash:remote?TC_SYNC.hashTrip(remote):''};
  persistSyncMeta(); adoptRemote(()=>{ suppressCloudOnce=true; activeDay=0; save(); render(); }); return true;
}
/**
 * 이 기기에서 지운 여행의 충돌(conflictDeviceTrip이 없다)에서 '이 기기 것 유지' — 이 기기 것은 **삭제**다.
 * 바로 지웠든 밀린 삭제든 같다. 삭제에는 강제 덮어쓰기가 없어서,
 * 방금 서버가 알려 준 revision을 기준으로 다시 지운다(그 사이 또 바뀌면 다시 묻는다).
 * 그냥 두면 다음 로그인 병합이 지운 여행을 도로 내려받는다.
 */
function retryCloudDelete(c){
  const id=conflictTripId(c); if(!id) return;
  const op=uid()+Date.now();
  syncMeta[id]={revision:c.revision||null,status:'delete-pending',op,hash:''}; persistSyncMeta();
  performCloudDelete(id,op);
}
document.getElementById('syncUseCloud').onclick=()=>{ if(!replaceWithRemote(currentSyncConflict)) return; currentSyncConflict=null; showNextSyncConflict(); };
document.getElementById('syncUseDevice').onclick=()=>{
  const c=currentSyncConflict;
  if(c){
    const local=conflictDeviceTrip(c);
    // 그린 뒤에 여행이 돌아왔거나 사라졌으면 화면이 말한 것과 반대 일이 된다 — 다시 그리고 한 번 더 묻는다
    if(!local!==!!c.deletedHere){ paintSyncConflict(); return; }
    currentSyncConflict=null; document.getElementById('syncConflictBg').classList.remove('show');
    // 이 기기 것이 남아 있으면 그것을 올리고, 지웠으면 다시 지운다
    if(local) syncTripCloud(local,{force:true}); else retryCloudDelete(c);
  }
  showNextSyncConflict();
};
document.getElementById('syncKeepCopy').onclick=()=>{
  const c=currentSyncConflict; if(!c) return;
  const local=conflictDeviceTrip(c); if(!local){ paintSyncConflict(); return; }   // 지운 여행은 남길 사본이 없다
  const copy=JSON.parse(JSON.stringify(local)); copy.id=uid(); copy.name=(copy.name||'여행')+' (충돌 복사본)';
  if(!replaceWithRemote(c)) return; store.trips.push(copy); store.activeId=copy.id; suppressCloudOnce=true; save(); render(); syncTripCloud(copy);
  currentSyncConflict=null; showNextSyncConflict();
};

// 로그인 직후: 서버 revision과 로컬이 읽은 revision을 비교해 안전한 변경만 자동 병합한다.
async function syncOnLogin(){
  const account=user&&user.id, epoch=syncAccountEpoch;
  const current=()=>user&&user.id===account&&syncAccountEpoch===epoch;
  try{
    // 삭제(tombstone)된 여행까지 받는다 — 다른 기기가 지운 것을 병합해야 한다
    const {data:rows,error}=await TC_API.sync.list();
    if(!current()) return;
    if(error) throw error;
    await refreshTripRoles();
    if(!current()) return;
    const local=store.trips.filter(t=>!isSampleTrip(t)||(rows||[]).some(r=>r.client_id===t.id));
    const merged=TC_SYNC.mergeForLogin(local,rows||[],syncMeta);
    const checked=merged.trips.map(t=>validateTripPayload(t));
    if(checked.some(result=>!result.ok)) throw new Error('invalid cloud payload');
    const trips=checked.map(result=>result.ok&&result.value);
    syncMeta=merged.meta;
    // 지문은 정규화된 로컬본 기준으로 맞춘다 — 원문 지문과 달라 같은 내용을 revision만 올리는 헛업로드를 막고,
    // 다른 멤버의 최신본을 당길 때(pullTrip) '로컬에 미반영 편집이 있는가'를 정확히 판단하게 한다.
    trips.forEach(t=>{ const e=syncMeta[t.id]; if(e&&e.status==='clean') e.hash=TC_SYNC.hashTrip(t); });
    persistSyncMeta();
    if(trips.length){
      store.trips=trips;
      if(!trips.find(t=>t.id===store.activeId)) store.activeId=trips[0].id;
    }
    localStorage.setItem(LS_KEY, JSON.stringify(store));
    adoptRemote(()=>{ activeDay=0; render(); }); fitAll();
    pullPriceSnapshots();   // cron·다른 기기가 남긴 가격 관측 기록을 로컬과 병합
    for(const c of merged.conflicts) enqueueSyncConflict(c);
    for(const action of merged.actions){
      if(!current()) return;
      const latest=store.trips.find(t=>t.id===action.trip.id);
      if(latest&&!isSampleTrip(latest)) await syncTripCloud(latest,{force:action.force});
    }
    if(!current()) return;
    await flushPendingSync();
    toast(merged.conflicts.length?`동기화 충돌 ${merged.conflicts.length}건 — 버전을 선택해 주세요`:`클라우드 동기화 완료 · 여행 ${trips.length}개`,merged.conflicts.length?'#b8650f':undefined);
  }catch(e){ if(current()){ reportOperationalError('cloud.login-sync',e); toast('클라우드 동기화 실패 — 로컬로 계속 사용','#b4342a'); } }
}
// 로그인 모달 (이메일 + 비밀번호)
// 로그인이 필요한 기능(같이 짜기·가고 싶은 곳)에서 열리면 **왜 로그인하는지를 모달 안에** 남기고,
// 로그인이 끝나면 그 기능을 이어서 연다. 예전에는 2.2초 토스트로 이유를 말하고 모달을 띄워, 이유는
// 사라지고 로그인한 뒤에는 처음부터 다시 찾아가야 했다(2026-09-27 UX 검토).
let authResume=null, authResumeKey='';
// 소셜 로그인은 페이지를 떠났다 돌아온다 — 메모리의 `authResume`는 그때 사라진다. 그래서 **이름만** 탭 저장소에 남긴다
// (sessionStorage: 탭을 닫으면 없어지고 다른 탭으로 새지 않는다). 함수가 아니라 이름이라 돌아와서 할 일은 아래 표가 정한다.
const AUTH_RESUME_KEY='tripcanvas_auth_resume_v1';
/** @type {Record<string, ()=>void>} */
const AUTH_RESUME_ACTIONS={ members:()=>openMembers(), candidates:()=>openCandidates() };
function clearAuthResumeKey(){ try{ sessionStorage.removeItem(AUTH_RESUME_KEY); }catch(_){} }
/** @param {{reason?:string, resume?:()=>void, resumeKey?:string}=} opts */
function openAuthModal(opts){
  const o=opts||{};
  authResume=typeof o.resume==='function'? o.resume : null;
  authResumeKey=authResume&&o.resumeKey&&AUTH_RESUME_ACTIONS[o.resumeKey]? o.resumeKey : '';
  const reason=document.getElementById('authReason');
  if(reason){ reason.textContent=o.reason||''; reason.hidden=!o.reason; }
  const social=document.getElementById('authSocial');
  social.replaceChildren();
  for(const provider of TC_AUTH.socialProviders()){
    const button=document.createElement('button');
    button.className='btn'; button.type='button';
    button.textContent=TC_AUTH.socialLabel(provider)+'로 계속하기';
    button.onclick=async()=>{
      button.disabled=true;
      if(authResumeKey){ try{ sessionStorage.setItem(AUTH_RESUME_KEY, authResumeKey); }catch(_){} }
      try{await TC_AUTH.startSocial(provider);}catch(error){clearAuthResumeKey();toast(error.message||'로그인하지 못했어요.');button.disabled=false;}
    };
    social.appendChild(button);
  }
  document.getElementById('authEmail').value='';
  document.getElementById('authPass').value='';
  // 재설정 안내는 필요해질 때만 — 처음부터 보이면 뭘 잘못한 것처럼 읽힌다
  const hint=document.getElementById('authResetHint'); if(hint) hint.style.display='none';
  document.getElementById('authModalBg').classList.add('show');
  document.getElementById('authEmail').focus();
}
document.getElementById('authBtn').onclick=()=>{
  if(user){ if(confirm(`${user.email} — 로그아웃할까요?`)){ TC_AUTH.signOut(); toast('로그아웃했어요','#4f4740'); } return; }
  openAuthModal();
};
/** 로그인이 필요한 기능에서 연다 — 이유는 모달 안에 남고, 로그인하면 그 기능으로 돌아온다.
 * `resumeKey`는 소셜 로그인처럼 페이지를 떠났다 올 때 쓸 이름(`AUTH_RESUME_ACTIONS`) */
function requireLogin(reason, resume, resumeKey){ openAuthModal({reason, resume, resumeKey}); }
/** 로그인이 끝났으면 기다리던 기능을 한 번 연다. 로그인 상태가 되기 전에는 아무것도 하지 않는다.
 * 메모리에 없으면 소셜 로그인에서 돌아온 것이다 — 탭 저장소의 이름으로 찾는다(읽으면 바로 지운다) */
function runAuthResume(){
  if(!cloudReady()) return;
  let fn=authResume;
  if(!fn){ let key=''; try{ key=sessionStorage.getItem(AUTH_RESUME_KEY)||''; }catch(_){} fn=AUTH_RESUME_ACTIONS[key]||null; }
  clearAuthResumeKey();
  if(!fn) return;
  authResume=null; authResumeKey=''; fn();
}
document.getElementById('authCancel').onclick=()=>{ authResume=null; authResumeKey=''; clearAuthResumeKey(); document.getElementById('authModalBg').classList.remove('show'); };
function authCreds(){
  const email=document.getElementById('authEmail').value.trim();
  const password=document.getElementById('authPass').value;
  if(!/.+@.+\..+/.test(email)){ fieldError('authEmail','이메일을 확인해 주세요'); return null; }
  if((password||'').length<8){ fieldError('authPass','비밀번호는 8자 이상이어야 해요'); return null; }
  return {email, password};
}
/**
 * 로그인 실패를 문구가 아니라 **코드**로 갈라 보여준다.
 * ⚠️ 자체 Auth로 넘어간 뒤 예전 사용자는 비밀번호가 없다(해시를 옮기지 않는다 §19).
 * 그 사람에게 "비밀번호가 틀렸다"만 말하면 영영 못 들어온다 — 재설정 길을 함께 연다.
 */
function showAuthError(error){
  if(error.code==='INVALID_CREDENTIALS' && TC_AUTH.provider()==='TRIPCANVAS'){
    // ⚠️ 예전(Supabase) 계정에는 새 Auth의 계정 행이 아직 없다 — 그래서 **재설정이 닿지 않는다**
    // (서버는 계정 유무를 알려주지 않으므로 메일도 오지 않고 사용자는 갇힌다). 길은 같은 이메일로 **가입**이고,
    // 이메일이 확인되는 순간 기존 사용자에 이어 붙는다(server/auth/identity.ts).
    const hint=document.getElementById('authResetHint'); if(hint) hint.style.display='';
    toast('이 기기에서 처음이면 같은 이메일로 가입해 주세요 — 여행은 그대로 이어져요','#b4342a');
    return;
  }
  toast(error.message,'#b4342a');
}
document.getElementById('authLogin').onclick=async()=>{
  const c=authCreds(); if(!c) return;
  const btn=document.getElementById('authLogin'); btn.textContent='로그인 중…'; btn.disabled=true;
  const {error}=await TC_AUTH.signIn(c);
  btn.textContent='로그인'; btn.disabled=false;
  if(error){ showAuthError(error); return; }
  document.getElementById('authModalBg').classList.remove('show'); toast('로그인했어요');
  runAuthResume();   // 로그인 상태 알림(onChange)이 먼저 왔으면 이미 열렸다 — 한 번만 연다
};
document.getElementById('authSignup').onclick=async()=>{
  const c=authCreds(); if(!c) return;
  const btn=document.getElementById('authSignup'); btn.textContent='가입 중…'; btn.disabled=true;
  const {error,verificationSent}=await TC_AUTH.signUp(c);
  btn.textContent='가입'; btn.disabled=false;
  if(error){ toast('가입하지 못했어요 — '+error.message,'#b4342a'); return; }
  document.getElementById('authModalBg').classList.remove('show');
  toast(verificationSent
    ? '확인 메일을 보냈어요 — 메일의 링크를 누르면 인증돼요 (스팸함도 확인해 주세요)'
    : '가입했어요 — 로그인했어요', verificationSent?'#2e5c6e':undefined);
};
// 비밀번호 재설정 — 예전 계정이 자체 Auth로 넘어오는 길이기도 하다.
// **가입된 이메일인지 알려주지 않는다**: 있든 없든 같은 문구다(계정 유무를 떠보는 데 쓰이지 않게).
document.getElementById('authReset').onclick=async()=>{
  const email=document.getElementById('authEmail').value.trim();
  if(!/.+@.+\..+/.test(email)) return fieldError('authEmail','이메일을 먼저 입력해 주세요');
  const btn=document.getElementById('authReset'); btn.disabled=true;
  await TC_AUTH.requestPasswordReset(email);
  btn.disabled=false;
  toast('가입된 이메일이라면 재설정 메일이 갔어요 — 메일함(스팸함도) 확인해 주세요','#2e5c6e');
};
// ── 새 비밀번호 (메일의 #reset= 링크) ──
/**
 * 확인 링크가 실패했을 때. **무엇이 잘못됐는지 말하고 다시 받는 길을 준다** —
 * 링크는 1시간이면 만료되고, 만료된 링크를 눌러도 웹은 성공과 같은 주소로 돌아온다.
 * @param {string} code better-auth가 쿼리로 준 이유(INVALID_TOKEN 등)
 */
function openVerifyFailed(code){
  const why = code==='TOKEN_EXPIRED'
    ? '확인 링크가 만료됐어요 (링크는 1시간 동안만 쓸 수 있어요).'
    : '확인 링크가 더는 유효하지 않아요 — 만료됐거나 이미 사용된 링크예요.';
  reportOperationalError('auth.verify.failed', new Error(String(code||'UNKNOWN')));
  // 입력 칸이 브라우저 창이라 칸 옆 문장을 둘 수 없다 — 형식이 틀리면 같은 창을 그 이유와 함께 다시 연다
  let target='', warn='';
  for(;;){
    const email = prompt(`${warn}${why}\n\n가입한 이메일을 넣으면 확인 메일을 다시 보내드릴게요.`, target);
    if(email===null) return;
    target=String(email).trim();
    if(target.includes('@')) break;
    warn='이메일 형식이 아니에요 — 다시 적어 주세요.\n\n';
  }
  TC_AUTH.resendVerification(target).then(()=>{
    // 있는 계정인지 밖에서 알아낼 수 없게 언제나 같은 말을 한다
    toast('확인 메일을 보냈어요 — 스팸함도 확인해 주세요');
  });
}

function openResetModal(){
  document.getElementById('resetPass').value='';
  document.getElementById('resetModalBg').classList.add('show');
  document.getElementById('resetPass').focus();
}
document.getElementById('resetCancel').onclick=()=>{ pendingResetToken=''; document.getElementById('resetModalBg').classList.remove('show'); };
document.getElementById('resetSubmit').onclick=async()=>{
  const pw=document.getElementById('resetPass').value;
  if((pw||'').length<8) return fieldError('resetPass','비밀번호는 8자 이상이어야 해요');
  if(!pendingResetToken){ toast('링크가 올바르지 않아요 — 재설정을 다시 요청해 주세요','#b4342a'); return; }
  const btn=document.getElementById('resetSubmit'); btn.disabled=true; btn.textContent='바꾸는 중…';
  const {error}=await TC_AUTH.resetPassword(pendingResetToken,pw);
  btn.disabled=false; btn.textContent='비밀번호 정하기';
  if(error){
    reportOperationalError('auth.reset',error);
    // 링크는 한 번만 쓸 수 있고, 새로 요청하면 앞의 것은 무효가 된다 — 그 사실을 그대로 말한다
    toast(error.code==='INVALID_RESET_TOKEN'?error.message:'비밀번호를 바꾸지 못했어요 — 잠시 뒤에 다시 해 주세요','#b4342a');
    return;
  }
  pendingResetToken='';
  document.getElementById('resetModalBg').classList.remove('show');
  toast('비밀번호를 바꿨어요 — 새 비밀번호로 로그인해 주세요');
  // 이 기기의 세션은 resetPassword가 이미 내려놓았다(서버가 그 계정의 세션을 전부 지운다) — 로그인 버튼을 누르면
  // 로그인 상태에 따라 '로그아웃할까요?'가 뜨므로, 버튼을 거치지 않고 로그인 모달을 바로 연다.
  openAuthModal();
};
document.getElementById('resetPass').addEventListener('keydown',e=>{if(e.key==='Enter')document.getElementById('resetSubmit').click();});
document.getElementById('authPass').addEventListener('keydown',e=>{if(e.key==='Enter')document.getElementById('authLogin').click();});
updateAuthUI();


// ───────────────── 함께하기 (멤버 · 초대 · 참여) ─────────────────
// 접근 제어는 DB(RLS·RPC)가 결정한다. 여기서는 그 결과를 보여주고, 서버가 거절할 요청을 미리 막을 뿐이다.
// 실시간 반영은 다음 단계다 — 지금은 탭이 다시 보일 때와 패널을 열 때 최신본을 당겨온다(pullTrip).
async function refreshTripRoles(){
  if(!cloudReady()){ tripRoles={}; liveChoice={provider:'SUPABASE',url:null}; updateCollabUI(); return; }
  const account=user.id, epoch=syncAccountEpoch, toneRevision=jToneRevision;
  try{
    const {data,error}=await TC_API.me();
    if(!user||user.id!==account||syncAccountEpoch!==epoch) return;
    if(data&&data.preferences) adoptAccountJTone(data.preferences.jTone,toneRevision);
    if(error) throw error;
    tripRoles=TC_COLLAB.tripRoleMap((data&&data.trips)||[]);
    // 어느 실시간을 쓸지는 서버가 정한다 — 협업 데이터가 아직 Supabase면 새 사이드카에는 보낼 이벤트가 없다
    liveChoice=(data&&data.realtime)||{provider:'SUPABASE',url:null};
    // 권한 오류로 멈춰 있던 여행이 편집 가능해졌으면 다시 올린다
    for(const [id,entry] of Object.entries(syncMeta)){
      if(entry.status==='forbidden'&&TC_COLLAB.canEdit(myRole(id))){ entry.status='dirty'; entry.hash=''; }
    }
    persistSyncMeta();
  }catch(e){ reportOperationalError('collab.roles',e); }
  updateCollabUI();
}
function updateCollabUI(){
  const t=(!viewMode&&store)?trip():null, id=t&&t.id;
  const role=id?myRole(id):'OWNER', info=id?tripRoles[id]:null;
  const pill=document.getElementById('membersBtn');
  if(pill){
    const show=!!user&&!viewMode&&!!id;
    pill.hidden=!show;
    if(show){ { const c=pill.querySelector('#membersCount'); if(c) c.textContent=String(info?info.count:1); }; pill.title=`같이 짜기 · 나는 ${TC_COLLAB.roleLabel(role)}`; }
  }
  const viewer=!!user&&!viewMode&&role==='VIEWER';
  document.body.classList.toggle('roleViewer',viewer);
  const bar=document.getElementById('roleBar'); if(bar) bar.style.display=viewer?'flex':'none';
  ensureMembers(id, info);
  ensureLiveChannel();
}

/**
 * 참여자 이름표를 그리려면 멤버 목록이 있어야 한다. 혼자 쓰는 여행에서는 부르지 않는다 —
 * 갈라질 일행이 없고, 로그아웃 상태에서는 RPC 자체가 거절된다.
 * 실패해도 조용히 넘어간다: 이름표가 없으면 '멤버'로 그려질 뿐 화면은 살아 있다.
 *
 * ⚠️ 목록이 들어와도 여기서 다시 그리지 않는다. `render()`는 순수한 다시 그리기가 아니라
 * 클라우드 동기화까지 건드려서, 이름표 하나 때문에 저장이 도는 일이 생긴다.
 * 이름표가 꼭 필요한 곳(장소 모달·후보 보드)이 직접 await 한다.
 */
async function ensureMembers(id, info){
  if(!user || viewMode || !id || !info || info.count<=1){
    if(!id || !user) { tripMembers=[]; membersFor=''; }
    return;
  }
  if(membersFor===id) return;
  membersFor=id;
  try{
    // ⚠️ 협업 데이터는 NAS PostgreSQL이다 — 여기만 옛 Supabase(`sb.rpc`)를 보고 있어
    //    이름표가 빈 목록으로 뭉개졌다. 같은 RPC를 부르는 openMembers와 같은 길로 맞춘다.
    const {data,error}=await TC_API.rpc('list_trip_members',{p_client_id:id});
    if(error) throw error;
    tripMembers=(data||[]).filter(m=>m&&m.status!=='REMOVED');
  }catch(e){ membersFor=''; }
}
function roleBadgeHtml(id){
  if(!user) return '';
  const info=tripRoles[id]; if(!info||(info.owner&&info.count<=1)) return '';
  const role=myRole(id), tip=info.owner?`함께하는 여행 · ${info.count}명 · 내가 주최자`:`공유받은 여행 · ${info.count}명 · ${TC_COLLAB.roleLabel(role)} 권한`;
  return `<span class="roleBadge ${role.toLowerCase()}" title="${escAttr(tip)}">${ic('members')} ${info.count}${info.owner?'':' · '+esc(TC_COLLAB.roleLabel(role))}</span>`;
}
// 다른 멤버가 바꾼 최신본 당겨오기. 로컬이 마지막으로 맞춘 그대로면 조용히 교체하고,
// 로컬에 미반영 편집이 있으면 기존 충돌 흐름으로 넘긴다 — 조용히 덮어쓰지 않는다.
const _pullAt={};
// 일행의 변경을 당기기 **전에** 내 편집을 먼저 올린다.
// 안 그러면 디바운스(800ms) 창 안에 일행 이벤트가 들어왔을 때, 아직 서버에 올라가지도 않은 내 편집이
// pullTrip 눈에는 '미반영 편집'으로 보여 충돌 모달이 뜬다 — 서버는 아무것도 거절하지 않았는데도.
// 충돌 판정은 로컬 해시 경합이 아니라 **서버 CAS**가 한다. 그래야 물어볼 값어치가 있는 충돌만 남는다.
// 어느 날이 바뀌었는지. 장소가 아니라 '날' 단위다 — 화면에 남기는 것이 일자 카드의 표시이기 때문이다.
// ⚠️ 양쪽 모두 normalizeTrip을 지난 문서라는 전제로 키 순서까지 같다고 본다(TC_SYNC.hashTrip과 같은 전제).
// 표시가 틀려도 데이터에는 영향이 없다 — 최악이 '안 바뀐 날에 점이 남는 것'이다.
function changedDayIndexes(before,after){
  const a=(before&&before.days)||[], b=(after&&after.days)||[], out=[];
  for(let i=0;i<Math.max(a.length,b.length);i++){
    if(JSON.stringify(a[i]||null)!==JSON.stringify(b[i]||null)) out.push(i);
  }
  return out;
}
// 일행이 바꿨다는 한 줄. 토스트와 달리 **쌓이지 않고 갈린다** — 같은 사람이 계속 바꾸면
// 문장만 바뀌고(“(3번)”) 알림이 여러 개 생기지 않는다.
function clearPresence(){
  remoteChangedDays.clear();
  clearTimeout(presenceT);
  const el=document.getElementById('livePresence'); if(el) el.hidden=true;
}
function showPresence(text){
  const el=document.getElementById('livePresence'); if(!el||!text) return;
  el.textContent=text; el.hidden=false;
  clearTimeout(presenceT); presenceT=setTimeout(()=>{ el.hidden=true; },6000);
}
async function pushLocalFirst(id){
  if(!cloudReady()||!store) return;
  const local=store.trips.find(t=>t.id===id); if(!local) return;
  const entry=syncMeta[id];
  if(entry&&entry.hash===TC_SYNC.hashTrip(local)) return;   // 올릴 것이 없다
  clearTimeout(syncTimer); clearTimeout(cloudRetryT);       // 디바운스가 뒤늦게 같은 것을 또 올리지 않게
  await syncTripCloud(local);
}
async function pullTrip(id,opts){
  if(!cloudReady()||!id) return false;
  const now=Date.now(); if(!(opts&&opts.force)&&_pullAt[id]&&now-_pullAt[id]<30000) return false;
  _pullAt[id]=now;
  try{
    // 여행 한 건만 받는다(2026-09-18) — 전에는 탭 복귀·실시간마다 전체 여행 문서 전문을 받았다.
    const got=await TC_API.sync.get(id);
    if(got.error) throw got.error;
    let row=got.data;
    if(!row){   // 404 — 지워졌거나 권한이 없다. 삭제(tombstone)는 목록에만 남으므로 그때만 전체 목록을 본다
      const all=await TC_API.sync.list(); if(all.error) throw all.error;
      row=(all.data||[]).find(r=>r&&r.client_id===id); if(!row) return false;
    }
    const entry=syncEntry(id), local=store.trips.find(t=>t.id===id), remoteRev=Number(row.revision)||1;
    if(!local||entry.revision===remoteRev) return false;   // 같은 판이면 할 일이 없다
    if(entry.status==='conflict'||entry.status==='syncing') return false;
    if(row.deleted_at){ enqueueSyncConflict({kind:'remote-deleted',local,remote:row.data||null,revision:remoteRev,deleted_at:row.deleted_at}); return true; }
    const checked=validateTripPayload(row.data);
    if(!checked.ok){ reportOperationalError('collab.pull.invalid',new Error('validation')); return false; }
    // 로컬에 미반영 편집 — 사용자가 고른다. 지문이 비는 상태도 실제로 생긴다(삭제 되돌리기·삭제 뒤 재동기화·권한 회복):
    // 그때는 지문 대신 상태를 본다 — 아직 못 올린 것(dirty·error·new)을 원격본이 조용히 덮으면 안 된다.
    const unsynced=entry.hash? entry.hash!==TC_SYNC.hashTrip(local) : ['dirty','error','new'].includes(entry.status);
    if(unsynced){
      entry.status='conflict'; persistSyncMeta();
      enqueueSyncConflict({kind:'changed-both',local,remote:checked.value,revision:remoteRev,deleted_at:null});
      return true;
    }
    const idx=store.trips.findIndex(t=>t.id===id);
    if(idx>=0) store.trips[idx]=checked.value;
    syncMeta[id]={revision:remoteRev,status:'clean',op:'',hash:TC_SYNC.hashTrip(checked.value)}; persistSyncMeta();
    activeDay=Math.min(activeDay,checked.value.days.length);
    // 바뀐 날에 표시를 남긴다. 토스트는 띄우지 않는다 — 변경은 이미 화면에 그려지고,
    // 일행이 편집을 이어가면 저장마다 같은 문장이 반복돼 잔소리가 된다.
    for(const di of changedDayIndexes(local,checked.value)) remoteChangedDays.add(di);
    adoptRemote(()=>{ suppressCloudOnce=true; save(); render(); });
    return true;
  }catch(e){ reportOperationalError('collab.pull',e); return false; }
}
function pullActiveIfShared(){
  if(viewMode||!cloudReady()||!store) return;
  const id=store.activeId, info=tripRoles[id];
  if(!info||info.count<=1) return;   // 혼자 쓰는 여행에는 다른 멤버의 변경이 없다
  pushLocalFirst(id).then(()=>pullTrip(id));   // 실시간과 같은 순서 — 내 것부터 올리고 당긴다
}
document.addEventListener('visibilitychange',()=>{ if(document.visibilityState==='visible') pullActiveIfShared(); });

// ── 멤버 패널 ──
let membersTripId=null;
/**
 * 샘플은 어느 계정에도 올라가지 않아(isSampleTrip) 초대할 여행이 서버에 없다 — 로그인하라고 해 놓고
 * '이어서 열어 드릴게요'라고 약속하면 지킬 수 없다(2026-10-03 UX 검토). 로그인을 묻기 전에 말하고 갈 길을 준다.
 * @returns {boolean} 샘플이라 멈췄으면 true
 */
function refuseSampleCollab(){
  if(!isSampleTrip(trip())) return false;
  toast('샘플은 같이 짤 수 없어요 — 내 여행을 만들어 초대해 보세요','#4f4740',{label:'내 여행 만들기',fn:openNewTrip});
  return true;
}
function openMembers(){
  if(viewMode){ toast(VIEW_COLLAB_TEXT,'#4f4740'); return; }
  if(refuseSampleCollab()) return;
  if(!cloudReady()){ requireLogin('같이 짜기는 로그인이 필요해요 — 로그인하면 일행을 초대해 같은 여행을 함께 계획할 수 있어요. 로그인한 뒤 바로 이어서 열어 드릴게요.', openMembers, 'members'); return; }
  membersTripId=store.activeId;
  document.getElementById('membersTitle').textContent=`같이 짜기 · ${trip().name||'여행'}`;   // 메뉴 이름(같이 짜기)과 화면 이름을 맞춘다
  document.getElementById('inviteResult').hidden=true; document.getElementById('inviteLink').value='';
  document.getElementById('membersModalBg').classList.add('show');
  const id=membersTripId, account=user.id, epoch=syncAccountEpoch;
  pushLocalFirst(id).then(()=>{
    if(!user||user.id!==account||syncAccountEpoch!==epoch||membersTripId!==id||store.activeId!==id) return;
    const entry=syncMeta[id];
    if(entry&&['error','conflict','syncing'].includes(entry.status)) return;
    return pullTrip(id);
  }).catch(e=>reportOperationalError('collab.members.refresh',e));
  renderMembers();
}
async function renderMembers(){
  const id=membersTripId, t=store.trips.find(x=>x.id===id); if(!t) return;
  const role=myRole(id), owner=TC_COLLAB.canManage(role);
  document.getElementById('membersRoleBadge').textContent=`나: ${TC_COLLAB.roleIcon(role)} ${TC_COLLAB.roleLabel(role)}`;
  document.getElementById('inviteSection').style.display=owner?'block':'none';
  document.getElementById('membersLeave').style.display=TC_COLLAB.canLeave(role)?'inline-block':'none';
  const list=document.getElementById('membersList'); list.innerHTML='<div class="hint">불러오는 중…</div>';
  const entry=syncMeta[id];
  if(!entry||!entry.revision){
    list.innerHTML='<div class="hint">이 여행이 클라우드에 올라간 뒤에 초대할 수 있어요. 지금 올리는 중이니 잠시 후 다시 열어 주세요.</div>';
    document.getElementById('inviteSection').style.display='none';
    document.getElementById('myNameSection').style.display='none';
    document.getElementById('prefSection').style.display='none';
    syncTripCloud(t);
    return;
  }
  document.getElementById('myNameSection').style.display='block';
  document.getElementById('prefSection').style.display='block';
  try{
    const {data:members,error}=await TC_API.rpc('list_trip_members',{p_client_id:id});
    if(error) throw error;
    list.innerHTML='';
    (members||[]).forEach(m=>{
      const row=document.createElement('div'); row.className='memberRow';
      const nm=document.createElement('span'); nm.className='mn'; nm.textContent=TC_COLLAB.memberName(m);
      if(m.me){ const me=document.createElement('span'); me.className='me'; me.textContent='(나)'; nm.appendChild(me); }
      row.appendChild(nm);
      if(owner&&m.role!=='OWNER'){
        const sel=document.createElement('select'); sel.setAttribute('aria-label',`${TC_COLLAB.memberName(m)} 권한`);
        [['EDITOR','편집'],['VIEWER','보기']].forEach(([v,l])=>{ const o=document.createElement('option'); o.value=v; o.textContent=l; if(m.role===v) o.selected=true; sel.appendChild(o); });
        sel.onchange=()=>manageMember(m.id,'SET_ROLE',sel.value);
        row.appendChild(sel);
        const rm=document.createElement('button'); rm.className='iconb'; rm.title='이 멤버 내보내기'; rm.setAttribute('aria-label',`${TC_COLLAB.memberName(m)} 내보내기`); rm.textContent='✕'; rm.style.color='var(--meta-danger)';
        rm.onclick=()=>{ if(confirm(`${TC_COLLAB.memberName(m)} 님을 이 여행에서 내보낼까요?`)) manageMember(m.id,'REMOVE'); };
        row.appendChild(rm);
      }else{
        const b=document.createElement('span'); b.className=`roleBadge ${String(m.role||'').toLowerCase()}`; b.textContent=`${TC_COLLAB.roleIcon(m.role)} ${TC_COLLAB.roleLabel(m.role)}`; row.appendChild(b);
      }
      list.appendChild(row);
      if(m.me){ const inp=document.getElementById('myMemberName'); inp.value=m.display_name||''; inp.dataset.memberId=String(m.id); }
    });
    if(!(members||[]).length) list.innerHTML='<div class="hint">멤버 정보를 불러오지 못했어요</div>';
    const info=tripRoles[id]; if(info&&(members||[]).length) info.count=(members||[]).length; updateCollabUI();
  }catch(e){ reportOperationalError('collab.members',e); list.innerHTML='<div class="hint">멤버를 불러오지 못했어요 — 잠시 후 다시 시도해 주세요</div>'; }
  if(owner) renderInvites();
  renderActivity();
  renderPrefs();
}
async function manageMember(memberId,action,value){
  try{
    const {error}=await TC_API.rpc('manage_trip_member',{p_member_id:memberId,p_action:action,p_value:value==null?null:String(value)},membersTripId);
    if(error) throw error;
    toast(action==='REMOVE'?'멤버를 내보냈어요':action==='SET_ROLE'?'권한을 바꿨어요':'이름을 저장했어요');
    renderMembers();
  }catch(e){ reportOperationalError('collab.manage',e); toast(TC_COLLAB.isForbiddenError(e)?TC_COLLAB.forbiddenText(e,myRole(membersTripId)):'변경을 저장하지 못했어요','#b4342a'); }
}
async function renderInvites(){
  const box=document.getElementById('inviteList'); box.innerHTML='';
  try{
    const {data,error}=await TC_API.rpc('list_trip_invites',{p_client_id:membersTripId});
    if(error) throw error;
    (data||[]).filter(i=>i&&i.active).forEach(i=>{
      const row=document.createElement('div'); row.className='inviteRow';
      const l=document.createElement('span'); l.className='il';
      const exp=new Date(i.expires_at);
      l.textContent=`${TC_COLLAB.roleIcon(i.role)} ${TC_COLLAB.roleLabel(i.role)} 초대 링크 · ${exp.getMonth()+1}/${exp.getDate()}까지${i.use_count?` · ${i.use_count}명 참여`:''}`;
      row.appendChild(l);
      const rv=document.createElement('button'); rv.className='btn sm'; rv.textContent='취소';
      rv.onclick=async()=>{
        try{ const {error:e2}=await TC_API.rpc('revoke_trip_invite',{p_invite_id:i.id},membersTripId); if(e2) throw e2; toast('초대 링크를 취소했어요'); renderInvites(); }
        catch(e){ reportOperationalError('collab.revoke',e); toast('취소하지 못했어요','#b4342a'); }
      };
      row.appendChild(rv); box.appendChild(row);
    });
  }catch(e){ reportOperationalError('collab.invites',e); }
}
document.getElementById('inviteCreate').onclick=async()=>{
  const role=document.getElementById('inviteRole').value, btn=document.getElementById('inviteCreate');
  btn.disabled=true;
  try{
    const row=await apiRow('create_trip_invite',{p_client_id:membersTripId,p_role:role,p_hours:TC_COLLAB.COLLAB_CFG.inviteHours});
    if(!row||!row.token) throw new Error('empty invite');
    const link=TC_COLLAB.buildInviteLink(location.href,row.token);
    document.getElementById('inviteLink').value=link; document.getElementById('inviteResult').hidden=false;
    try{ await navigator.clipboard.writeText(link); toast('초대 링크를 복사했어요 — 일행에게 보내 주세요'); }
    catch(_){ toast('초대 링크를 만들었어요 — 복사해서 보내 주세요'); }
    renderInvites();
  }catch(e){ reportOperationalError('collab.invite',e); toast(TC_COLLAB.isForbiddenError(e)?TC_COLLAB.forbiddenText(e,myRole(membersTripId)):'초대 링크를 만들지 못했어요 — 잠시 후 다시 시도해 주세요','#b4342a'); }
  finally{ btn.disabled=false; }
};
document.getElementById('inviteCopy').onclick=()=>{
  const inp=document.getElementById('inviteLink'); if(!inp.value) return;
  navigator.clipboard.writeText(inp.value).then(()=>toast('복사했어요')).catch(()=>{ inp.select(); toast('길게 눌러 복사해 주세요','#4f4740'); });
};
document.getElementById('myMemberNameSave').onclick=()=>{
  const inp=document.getElementById('myMemberName'), mid=Number(inp.dataset.memberId); if(!mid) return;
  manageMember(mid,'RENAME',inp.value.trim());
};
document.getElementById('membersRefresh').onclick=async()=>{ await pullTrip(membersTripId,{force:true}); await refreshTripRoles(); renderMembers(); };
document.getElementById('membersClose').onclick=()=>document.getElementById('membersModalBg').classList.remove('show');
document.getElementById('membersLeave').onclick=()=>{
  const id=membersTripId, t=store.trips.find(x=>x.id===id);
  if(t&&leaveTripUI(id,t)) document.getElementById('membersModalBg').classList.remove('show');
};

// ── 후보 보드 ────────────────────────────────────────────────────────────────
// 아직 일정이 아닌 '가고 싶은 곳'. 판정(집계·묶음·권한)은 전부 collab.js에 있고 여기는 배선·표시만 한다.
// 후보와 반응은 여행 문서가 아니라 제 테이블에 산다 — 넷이 동시에 하트를 눌러도 리비전 CAS가 서로를 걷어차지 않는다.
// 펼친 카드의 코멘트·쓰다 만 글 — 카드는 매번 다시 그려지므로(실시간 갱신 포함) 상태를 따로 든다
let candOpen=new Set(), candComments={}, candDraft={}, candCommentErr=new Set();

function openCandidates(seed){
  if(typeof seed?.title!=='string') seed=null; // onclick은 MouseEvent를 전달한다.
  if(viewMode){ toast(VIEW_COLLAB_TEXT,'#4f4740'); return; }
  if(refuseSampleCollab()) return;
  if(!cloudReady()){ requireLogin('가고 싶은 곳은 로그인이 필요해요 — 로그인하면 일행과 후보를 함께 고를 수 있어요. 로그인한 뒤 바로 이어서 열어 드릴게요.', ()=>openCandidates(seed), 'candidates'); return; }
  const keepDraft=seed && candTripId===store.activeId && (document.getElementById('candTitleInput').value.trim()||document.getElementById('candNoteInput').value.trim());
  candTripId=store.activeId;
  fillCandCatSelects();
  document.getElementById('candTitle').textContent=`📍 가고 싶은 곳 · ${trip().name||'여행'}`;
  if(!keepDraft){ document.getElementById('candTitleInput').value=seed?.title||''; document.getElementById('candNoteInput').value=seed?.note||''; }
  else toast('작성 중인 후보가 있어요. 먼저 확인해 주세요.');
  document.getElementById('candModalBg').classList.add('show');
  renderCandidates();
}

async function renderCandidates(){
  const id=candTripId, box=document.getElementById('candList'); if(!box) return;
  const role=myRole(id);
  document.getElementById('candRoleBadge').textContent=`나: ${TC_COLLAB.roleIcon(role)} ${TC_COLLAB.roleLabel(role)}`;
  // 보기 권한은 의견만 낸다 — 후보를 만드는 칸 자체를 감춘다(서버도 42501로 막는다)
  document.getElementById('candAddSection').style.display=TC_COLLAB.canPropose(role)?'block':'none';
  const entry=syncMeta[id];
  if(!entry||!entry.revision){
    box.innerHTML='<div class="hint">이 여행이 클라우드에 올라간 뒤에 후보를 담을 수 있어요. 지금 올리는 중이니 잠시 후 다시 열어 주세요.</div>';
    const t=store.trips.find(x=>x.id===id); if(t) syncTripCloud(t);
    return;
  }
  box.innerHTML='<div class="hint">불러오는 중…</div>';
  try{
    const {data,error}=await TC_API.rpc('list_trip_candidates',{p_client_id:id});
    if(error) throw error;
    candRows=(data||[]).filter(Boolean);
    drawCandidates();
    renderMenuBadges();   // ⚠️ render()가 아니다 — 그건 순수한 다시 그리기가 아니라 동기화까지 건드린다
  }catch(e){
    reportOperationalError('collab.candidates',e);
    box.innerHTML=`<div class="hint">${esc(TC_COLLAB.isForbiddenError(e)?TC_COLLAB.forbiddenText(e,role):'후보를 불러오지 못했어요 — 잠시 후 다시 시도해 주세요')}</div>`;
  }
}

// 가고 싶은 곳의 분류 — 값은 collab.js(서버 CHECK와 같은 목록)가 정하고, 보이는 이름만 여기서 붙인다.
const CAND_CAT_LABELS={RESTAURANT:'🍽 레스토랑',CAFE:'☕ 카페',DESSERT:'🍰 디저트',SIGHT:'🏛 관광지',
  LANDMARK:'📸 명소',NATURE:'🌿 자연',SHOPPING:'🛍 쇼핑',ACTIVITY:'🎟 체험·액티비티',STAY:'🛏 숙소',ETC:'📍 기타'};
/** @param {any} c @returns {string} */
function candCatLabel(c){ return CAND_CAT_LABELS[String(c)]||''; }
let candFilterCat='';
/** 분류 선택지는 한 번만 채운다 — 담기용(고르지 않음 포함)과 거르기용 */
function fillCandCatSelects(){
  const add=document.getElementById('candCatInput'), filter=document.getElementById('candCatFilter');
  if(add.options.length) return;
  add.appendChild(new Option('분류 없음',''));         // 고르지 않음은 기타와 다르다 — 단정하지 않는다
  for(const id of TC_COLLAB.CANDIDATE_CATEGORIES){
    add.appendChild(new Option(candCatLabel(id),id));
    filter.appendChild(new Option(candCatLabel(id),id));
  }
  filter.appendChild(new Option('분류 없음','__NONE__'));
}

/** 서버에서 받은 후보를 화면에 그린다. 낙관적 갱신 뒤에도 이 함수만 다시 부르면 된다. */
function drawCandidates(){
  const box=document.getElementById('candList'); if(!box) return;
  const ae=document.activeElement, fc=ae&&ae.closest?ae.closest('.candCard'):null;
  const focusCand=(fc&&/^[\w-]+$/.test(fc.dataset.candId||''))?fc.dataset.candId:null;
  const role=myRole(candTripId), members=(tripRoles[candTripId]||{}).count||0;
  const mode=document.getElementById('candSort').value==='interest'?'interest':'recent';
  // 분류는 거르기일 뿐이다 — 순위(§12·§79)나 묶음 규칙을 바꾸지 않는다
  const visible=!candFilterCat? candRows
    : candFilterCat==='__NONE__'? candRows.filter(c=>!TC_COLLAB.candidateCategoryOf(c.category))
    : candRows.filter(c=>TC_COLLAB.candidateCategoryOf(c.category)===candFilterCat);
  const sorted=TC_COLLAB.sortCandidates(visible,mode,members);
  const g=TC_COLLAB.groupCandidates(sorted,members);
  box.innerHTML='';
  if(candRows.length && !visible.length){
    box.innerHTML='<div class="hint">이 분류에는 담은 곳이 없어요.</div>';
    return;
  }
  if(!candRows.length){
    box.innerHTML=`<div class="hint">${TC_COLLAB.canPropose(role)
      ? '아직 담은 곳이 없어요. 위에 이름을 적어 후보로 담으면 일행이 반응할 수 있어요.'
      : '아직 담은 곳이 없어요. 주최자나 편집자가 후보를 담으면 여기에서 의견을 낼 수 있어요.'}</div>`;
    return;
  }
  // 결정 못 한 것을 맨 위에 — 보드가 할 일은 '어디에 한마디가 필요한지' 가리키는 것이다(§57·§58)
  // 제안(§28·§60)은 미리보기다 — 반대 없는 후보를 어느 날에 넣을지 정리만 하고, 넣는 것은 사람이 누른다
  const pctx=(membersTripId===candTripId&&prefRows.length)?TC_COLLAB.groupContext(prefRows,members):null;
  const tDays=(store.trips.find(x=>x.id===candTripId)||{}).days||[];
  const proposal=TC_COLLAB.buildGroupProposal(candRows,tDays,members,pctx);
  if(proposal&&proposalKey(proposal)!==proposalDismissed) box.appendChild(proposalCard(proposal,role));
  const groups=[['의견이 필요해요',g.needsOpinion],['다들 좋아해요',g.loved],['아직 끌리는 사람이 없어요',g.resting],['일정에 넣었어요',g.scheduled],['이번엔 뺐어요',g.rejected]];
  for(const [label,rows] of groups){
    if(!rows.length) continue;
    const h=document.createElement('div'); h.className='candGroup'; h.textContent=label; box.appendChild(h);
    rows.forEach(c=>box.appendChild(candidateCard(c,role,members)));
  }
  if(focusCand){   // 실시간 갱신이 타이핑 중에 와도 커서를 빼앗지 않는다
    const inp=box.querySelector(`.candCard[data-cand-id="${focusCand}"] .commentForm input`);
    if(inp){ inp.focus(); try{ inp.setSelectionRange(inp.value.length,inp.value.length); }catch(e){ /* 지원 안 하는 입력 */ } }
  }
}

/** @param {any} c @param {string} role @param {number} members */
function candidateCard(c,role,members){
  const card=document.createElement('div');
  card.className='candCard'+(c.status==='SCHEDULED'?' scheduled':'');
  card.dataset.candId=String(c.id);
  const summary=TC_COLLAB.reactionSummary(c,members);

  const head=document.createElement('div'); head.className='candHead';
  const nameBox=document.createElement('div'); nameBox.className='candName';
  nameBox.textContent=c.title||'이름 없는 곳';
  const meta=document.createElement('div'); meta.className='candMeta';
  meta.textContent=[candCatLabel(TC_COLLAB.candidateCategoryOf(c.category)), TC_COLLAB.candidateAttribution(c), summary, c.addr||'']
    .filter(Boolean).join(' · ');
  nameBox.appendChild(meta);
  head.appendChild(nameBox);
  const verdict=TC_COLLAB.candidateVerdict(c,members);   // 점수는 내부값 — 화면에는 문장만(§21·§22)
  const badge=document.createElement('span'); badge.className='candMood '+((c.status==='SCHEDULED'||c.status==='REJECTED')?'quiet':verdict.tone);
  badge.textContent=c.status==='SCHEDULED'
    ? `🗓 ${c.scheduled_ref?`Day ${c.scheduled_ref}`:'일정에 있음'}`
    : c.status==='REJECTED' ? '이번엔 뺐어요' : verdict.text;
  head.appendChild(badge);
  card.appendChild(head);

  if(c.note){ const n=document.createElement('div'); n.className='candNote'; n.textContent=c.note; card.appendChild(n); }
  if(c.url){ const u=safeUrl(c.url); if(u){ const a=document.createElement('a'); a.href=u; a.target='_blank'; a.rel='noopener noreferrer'; a.className='candNote'; a.style.display='block'; a.textContent='🔗 링크'; card.appendChild(a); } }

  // 한 번의 탭으로 고른다 — 설문처럼 만들지 않는다(§9). 이미 고른 것을 다시 누르면 의견을 거둔다.
  if(TC_COLLAB.canReact(role)){
    const row=document.createElement('div'); row.className='candReact';
    TC_COLLAB.REACTIONS.forEach(r=>{
      const b=document.createElement('button'); b.type='button';
      const on=TC_COLLAB.normReaction(c.my_reaction)===r;
      b.textContent=`${TC_COLLAB.REACTION_ICON[r]} ${TC_COLLAB.REACTION_LABEL[r]}`;
      b.setAttribute('aria-pressed',on?'true':'false');
      b.setAttribute('aria-label',`${c.title||'후보'} — ${TC_COLLAB.REACTION_LABEL[r]}`);
      b.onclick=()=>reactCandidate(c.id, on?null:r);
      row.appendChild(b);
    });
    card.appendChild(row);
  }

  // 서로의 의견은 보인다(§10 — 이번 단계는 공개가 기본)
  const who=(Array.isArray(c.reactions)?c.reactions:[]).filter(Boolean);
  if(who.length){
    const w=document.createElement('div'); w.className='candWho';
    w.textContent=who.map(x=>`${TC_COLLAB.reactionIcon(x.reaction)} ${x.me?'나':(x.name||'멤버')}`).join('   ');
    card.appendChild(w);
  }

  // 의견이 갈렸으면(§23) 자동으로 빼지 않고 선택지를 보여준다(§24). 고르는 것은 편집 권한.
  const conflict=(c.status==='PROPOSED'||!c.status)?TC_COLLAB.candidateConflict(c,members):null;
  if(conflict){
    const panel=document.createElement('div'); panel.className='candConflict';
    const h=document.createElement('div'); h.className='ch'; h.textContent='의견이 갈려 있어요 — 어떻게 할까요?'; panel.appendChild(h);
    TC_COLLAB.conflictOptions(conflict).forEach(o=>{
      const row=document.createElement('div'); row.className='candOption'; row.dataset.option=o.key;
      const t=document.createElement('span'); t.className='ot'; t.textContent=o.title;
      const x=document.createElement('span'); x.className='ox'; x.textContent=o.text;
      row.appendChild(t); row.appendChild(x);
      // 셋 다 실제 동작이다(§24) — 분리도 `collab.js`가 action으로 말해 준다. 나눌 수 없는 후보에는
      // action이 없어 버튼이 서지 않는다: 어느 쪽 선택지도 여기서 따로 판정하지 않는다.
      if(o.action&&TC_COLLAB.canScheduleCandidate(role)){
        const b=document.createElement('button'); b.type='button'; b.className='btn'; b.textContent='이렇게 할게요';
        b.setAttribute('aria-label',`${c.title||'후보'} — ${o.title}`);
        b.onclick=()=>{
          if(o.action==='SPLIT') splitCandidate(c);
          else if(o.action==='SCHEDULE') scheduleCandidate(c);
          else manageCandidate(c.id,'REJECT');
        };
        row.appendChild(b);
      }
      panel.appendChild(row);
    });
    card.appendChild(panel);
  }

  const acts=document.createElement('div'); acts.className='candActions';
  // 한마디(코멘트) — 의견이라 반응과 같은 규칙으로 활성 멤버 전원. 채팅이 아니라 이 장소에 붙는 짧은 말이다(§14·§15)
  if(TC_COLLAB.canComment(role)){
    const k=String(c.id), open=candOpen.has(k), n=Number(c.comment_count)||0;
    const cb=document.createElement('button'); cb.type='button'; cb.className='btn candComment'; cb.innerHTML=ic('chat')+' <span class="cCount">'+esc(String(n||'한마디'))+'</span>';
    cb.setAttribute('aria-expanded',open?'true':'false'); cb.setAttribute('aria-label',`${c.title||'후보'} 한마디 ${n}개`);
    cb.onclick=()=>{ if(candOpen.has(k)) candOpen.delete(k); else { candOpen.add(k); loadComments(c.id); } drawCandidates(); };
    acts.appendChild(cb);
  }
  if(TC_COLLAB.canScheduleCandidate(role)){
    if(c.status==='REJECTED'){
      const re=document.createElement('button'); re.className='btn'; re.textContent='후보로 되돌리기';
      re.title='의견과 한마디는 그대로 남아 있어요'; re.onclick=()=>manageCandidate(c.id,'REOPEN');
      acts.appendChild(re);
    }else if(c.status==='SCHEDULED'){
      const un=document.createElement('button'); un.className='btn'; un.textContent='후보로 되돌리기';
      un.title='후보 표시만 되돌려요 — 일정에 넣은 장소는 그대로 남아요';
      un.onclick=()=>manageCandidate(c.id,'UNSCHEDULE');
      acts.appendChild(un);
    }else{
      const add=document.createElement('button'); add.className='btn primary'; add.textContent='🗓 일정에 넣기';
      add.onclick=()=>scheduleCandidate(c);
      acts.appendChild(add);
    }
  }
  if(TC_COLLAB.canRemoveCandidate(role,c)){
    const rm=document.createElement('button'); rm.className='btn'; rm.style.color='var(--meta-danger)'; rm.textContent='후보에서 빼기';
    rm.onclick=()=>{ if(confirm(`"${c.title}"${TC_ADAPT.josa(c.title,'을','를')} 후보에서 뺄까요? 남은 반응도 함께 사라져요.`)) manageCandidate(c.id,'REMOVE'); };
    acts.appendChild(rm);
  }
  if(acts.children.length) card.appendChild(acts);
  if(candOpen.has(String(c.id))) card.appendChild(commentsPanel(c,role));
  return card;
}

/** 펼친 카드의 코멘트 목록과 입력칸. 목록은 candComments[id](없으면 불러오는 중). @param {any} c @param {string} role */
function commentsPanel(c,role){
  const k=String(c.id), box=document.createElement('div'); box.className='candComments';
  const rows=candComments[k];
  const hint=(t)=>{ const h=document.createElement('div'); h.className='hint'; h.textContent=t; box.appendChild(h); };
  // 못 불러온 것과 한마디가 없는 것은 다르다 — 실패를 '없어요'로 말하면 일행의 의견이 사라진 줄 안다.
  if(candCommentErr.has(k)){
    const h=document.createElement('div'); h.className='hint'; h.textContent='한마디를 불러오지 못했어요. ';
    const again=document.createElement('button'); again.type='button'; again.className='btn sm'; again.textContent='다시 불러오기';
    again.onclick=()=>loadComments(c.id); h.appendChild(again); box.appendChild(h);
  }
  if(rows==null){ if(!candCommentErr.has(k)) hint('불러오는 중…'); }
  else if(!rows.length){ if(!candCommentErr.has(k)) hint('아직 한마디도 없어요. 왜 가고 싶은지, 언제가 좋을지 남겨 보세요.'); }
  else rows.forEach(cm=>{
    const r=document.createElement('div'); r.className='commentRow';
    const n=document.createElement('span'); n.className='cn'; n.textContent=cm.mine?'나':(cm.author_label||'멤버');
    const b=document.createElement('span'); b.className='cb'; b.textContent=cm.body||'';
    const t=document.createElement('span'); t.className='at'; t.textContent=TC_COLLAB.relativeTime(cm.created_at);
    r.appendChild(n); r.appendChild(b); r.appendChild(t);
    if(TC_COLLAB.canDeleteComment(role,cm)){
      const x=document.createElement('button'); x.type='button'; x.className='cx'; x.textContent='✕'; x.title='이 한마디 지우기'; x.setAttribute('aria-label','한마디 지우기');
      x.onclick=()=>deleteComment(c.id,cm.id);
      r.appendChild(x);
    }
    box.appendChild(r);
  });
  const form=document.createElement('form'); form.className='commentForm';
  const inp=document.createElement('input'); inp.type='text'; inp.maxLength=500; inp.placeholder='한마디 (예: 야경 보고 저녁 먹자)';
  inp.setAttribute('aria-label',`${c.title||'후보'}에 한마디`); inp.value=candDraft[k]||'';
  inp.oninput=()=>{ candDraft[k]=inp.value; };   // 실시간 갱신으로 다시 그려져도 쓰던 글이 남는다
  const send=document.createElement('button'); send.type='submit'; send.className='btn primary'; send.textContent='남기기';
  send.classList.add('sm');   // 크기는 CSS가 정한다(모바일에서는 44px) — 인라인으로 각자 만들지 않는다
  form.appendChild(inp); form.appendChild(send);
  form.onsubmit=(e)=>{ e.preventDefault(); addComment(c.id,inp.value); };
  box.appendChild(form);
  return box;
}
async function loadComments(candId){
  const k=String(candId);
  try{
    const {data,error}=await TC_API.rpc('list_candidate_comments',{p_candidate_id:candId},candTripId);
    if(error) throw error;
    candComments[k]=(data||[]).filter(Boolean);
    candCommentErr.delete(k);
  }catch(e){
    // 이미 보던 한마디는 **지우지 않는다** — 실패 표시만 덧붙인다.
    reportOperationalError('collab.comments',e); candCommentErr.add(k);
  }
  drawCandidates();
}
async function addComment(candId,body){
  const text=String(body||'').trim(); if(!text){ toast('한마디를 적어 주세요','#4f4740'); return; }
  try{
    const {error}=await TC_API.rpc('add_candidate_comment',{p_candidate_id:candId,p_body:text},candTripId);
    if(error) throw error;
    delete candDraft[String(candId)];
    const row=candRows.find(c=>String(c.id)===String(candId)); if(row) row.comment_count=(Number(row.comment_count)||0)+1;
    await loadComments(candId);
  }catch(e){
    reportOperationalError('collab.comment.add',e);
    toast(TC_COLLAB.isForbiddenError(e)?TC_COLLAB.forbiddenText(e,myRole(candTripId)):'한마디를 남기지 못했어요','#b4342a');
  }
}
async function deleteComment(candId,commentId){
  try{
    const {error}=await TC_API.rpc('delete_candidate_comment',{p_comment_id:commentId},candTripId);
    if(error) throw error;
    const row=candRows.find(c=>String(c.id)===String(candId)); if(row) row.comment_count=Math.max(0,(Number(row.comment_count)||0)-1);
    await loadComments(candId);
  }catch(e){
    reportOperationalError('collab.comment.delete',e);
    toast(TC_COLLAB.isForbiddenError(e)?TC_COLLAB.forbiddenText(e,myRole(candTripId)):'지우지 못했어요','#b4342a');
  }
}

// ── 최근 활동 (함께하기 모달) ─────────────────────────────────────────────
// 서버는 재료만 주고 문장은 collab.js(activityText)가 만든다(§39). 저장마다 남은 줄은 condenseActivity가 묶는다.
async function renderActivity(){
  const box=document.getElementById('activityList'); if(!box||!cloudReady()||!membersTripId) return;
  try{
    const {data,error}=await TC_API.rpc('list_trip_activity',{p_client_id:membersTripId,p_limit:40});
    if(error) throw error;
    const rows=TC_COLLAB.condenseActivity((data||[]).filter(Boolean));
    box.innerHTML='';
    if(!rows.length){ box.innerHTML='<div class="hint">아직 기록이 없어요. 일행이 후보를 담거나 일정을 바꾸면 여기에 쌓여요.</div>'; return; }
    rows.forEach(ev=>{
      const text=TC_COLLAB.activityText(ev); if(!text) return;
      const r=document.createElement('div'); r.className='activityRow';
      const tx=document.createElement('span'); tx.className='tx'; tx.textContent=text;
      const at=document.createElement('span'); at.className='at'; at.textContent=TC_COLLAB.relativeTime(ev.created_at);
      r.appendChild(tx); r.appendChild(at); box.appendChild(r);
    });
  }catch(e){ reportOperationalError('collab.activity',e); box.innerHTML='<div class="hint">최근 활동을 불러오지 못했어요</div>'; }
}

// ── 실시간 — 전달 수단일 뿐이다(§40·§41) ──────────────────────────────────
// trip_activity의 INSERT만 받는다. payload는 '무엇이 바뀌었는지'의 신호로만 쓰고 내용은 RPC로 다시 읽는다.
// 실패해도 앱은 그대로다 — 탭 복귀·패널 열기의 pull이 폴백이다. 구독은 보고 있는 여행 하나뿐이고,
// 여행을 바꾸거나 로그아웃하면 ensureLiveChannel(렌더마다 불린다)이 갈아 끼우거나 끊는다.
// 어느 실시간을 쓸지는 **서버가 정한다**(/api/v1/me). 협업 데이터가 아직 Supabase에 있으면 자체 사이드카에는
// 보낼 이벤트가 없어, 클라이언트가 스스로 고르면 '실시간'이라 표시해 놓고 아무것도 안 오는 상태가 된다.
function closeLive(){
  if(liveConn){ try{ liveConn.close(); }catch(e){ /* 이미 닫힘 */ } liveConn=null; }
  if(liveCh){ try{ sb.removeChannel(liveCh); }catch(e){ /* 이미 닫힘 */ } liveCh=null; }
}
function ensureLiveChannel(){
  const id=(!viewMode&&store)?store.activeId:null, info=id?tripRoles[id]:null;
  const useOwn=liveChoice.provider==='TRIPCANVAS'&&!!liveChoice.url;
  // 자체 실시간은 client_id로 구독한다 — 내부 trips.id가 필요 없다
  const want=(user&&id&&info)
    ? (useOwn ? `tc|${id}`
      : (sb&&info.serverId&&typeof sb.channel==='function' ? `sb|${id}|${info.serverId}` : ''))
    : '';
  if(want===liveKey){ setLiveState(liveOn); return; }   // 바뀐 게 없어도 라벨은 현재 상태를 보인다(패널이 나중에 열릴 수 있다)
  closeLive();
  liveKey=want; liveOn=false; setLiveState(false);
  if(!want) return;
  try{
    if(useOwn){
      liveConn=TC_API.realtime.connect({url:liveChoice.url, tripId:id, getToken:apiToken,
        onEvent:(e)=>onLiveEvent(id,e),
        onState:(on)=>{ liveOn=on; setLiveState(on); }});
      return;
    }
    liveCh=sb.channel(`trip-activity-${info.serverId}`)
      .on('postgres_changes',{event:'INSERT',schema:'public',table:'trip_activity',filter:`trip_id=eq.${info.serverId}`},
          (payload)=>onLiveEvent(id,payload&&payload.new))
      .subscribe((status)=>{ liveOn=(status==='SUBSCRIBED'); setLiveState(liveOn); });
  }catch(e){ reportOperationalError('collab.live',e); closeLive(); liveKey=''; }
}
// 접속은 몇 번만 다시 붙고 멈추는데(api.js), 같은 여행이면 ensureLiveChannel이 그냥 돌아간다 — 그래서 NAS·Tailscale이
// 잠깐 끊겼다 돌아와도 그 여행은 다른 여행으로 갔다 오기 전까지 실시간이 없었다. 탭이 다시 보이거나 네트워크가
// 돌아오면 **스스로 포기한 것만**(`state()==='gave-up'`) 새로 붙인다. 붙어 있는 접속은 물론이고
// - 서버가 거절한 접속(멤버에서 빠짐·세션 무효)도 그대로 둔다 — 다시 붙어도 같은 답이다. 로그아웃·여행 전환이 liveKey를 바꾸면 그때 새로 붙는다.
// - 붙는 중인 접속도 그대로 둔다 — 휴대폰이 깨어날 때 online과 visibilitychange가 함께 와서, 둘째가 첫째가 방금 연 접속을 끊었다.
// Supabase 채널(레거시)은 SDK가 스스로 다시 붙는다.
function reviveLive(){
  if(!liveKey||!liveConn||typeof liveConn.state!=='function'||liveConn.state()!=='gave-up') return;
  liveKey=''; ensureLiveChannel();
}
document.addEventListener('visibilitychange',()=>{ if(document.visibilityState==='visible') reviveLive(); });
window.addEventListener('online',reviveLive);
function setLiveState(on){
  const el=document.getElementById('liveState'); if(!el) return;
  el.innerHTML=''; const d=document.createElement('span'); d.className='liveDot'+(on?' on':'');
  el.appendChild(d); el.appendChild(document.createTextNode(on?'실시간':'새로고침으로 갱신'));
}
function onLiveEvent(tripId,row){
  if(!row||!store||tripId!==store.activeId) return;
  // 자체 실시간은 서버가 구독자마다 mine을 계산해 붙여 준다(남의 user id를 내보내지 않는다).
  // Supabase 채널은 행을 통째로 주므로 여기서 판정한다.
  const mine=('mine' in row)? !!row.mine : !!(user&&row.actor_id===user.id);
  livePending.push(Object.assign({},row,{mine:mine}));
  clearTimeout(liveT); liveT=setTimeout(()=>{ flushLive(tripId); },400);   // 넷이 동시에 누르면 한 번만 다시 읽는다
}
async function flushLive(tripId){
  const batch=livePending.splice(0); if(!batch.length||!cloudReady()) return;
  if(dragActive){   // 손이 목록 위에 있다 — 끝나면 그때 한 번에 반영한다(버리지 않는다)
    livePending.unshift.apply(livePending,batch);
    clearTimeout(liveT); liveT=setTimeout(()=>{ flushLive(tripId); },600);
    return;
  }
  const fx=batch.map(TC_COLLAB.liveEffects), any=(k)=>fx.some(f=>f[k]);
  try{
    if(any('members')) await refreshTripRoles();
    if(any('pull')){ await pushLocalFirst(tripId); await pullTrip(tripId,{force:true}); }
    const boardOpen=document.getElementById('candModalBg').classList.contains('show')&&candTripId===tripId;
    // 한마디는 코멘트가 실제로 붙은 후보만 다시 읽는다 — 반응 하나에 열린 카드 전부를 다시 읽지 않는다(2026-09-18)
    if(any('candidates')&&boardOpen){ TC_COLLAB.liveCommentTargets(batch,candOpen).forEach(k=>loadComments(Number(k))); await renderCandidates(); }
    const membersOpen=document.getElementById('membersModalBg').classList.contains('show')&&membersTripId===tripId;
    if(membersOpen){ if(any('members')) await renderMembers(); else await renderActivity(); }
    if(any('notify')||any('pull')){   // 문장은 이름표가 있는 RPC 행으로 만든다 — payload에는 이름이 없다
      const {data}=await TC_API.rpc('list_trip_activity',{p_client_id:tripId,p_limit:Math.min(30,Math.max(batch.length,10))});
      const rows=TC_COLLAB.condenseActivity(data||[]);   // 같은 사람의 연속 저장은 "(N번)"으로 묶인다
      if(any('notify')){   // 남이 후보를 담았거나 새 멤버가 왔을 때만 토스트(§51)
        const notable=rows.find(r=>r&&!r.mine&&TC_COLLAB.liveEffects(r).notify);
        const text=notable?TC_COLLAB.activityText(notable):'';
        if(text) toast(text,'#2e5c6e');
      }
      if(any('pull')){   // 일정·예약 변경은 화면이 이미 바뀌었다 — 누가 바꿨는지만 조용히 한 줄
        const doc=rows.find(r=>r&&!r.mine&&TC_COLLAB.liveEffects(r).pull);
        const text=doc?TC_COLLAB.activityText(doc):'';
        if(text) showPresence(text);
      }
    }
  }catch(e){ reportOperationalError('collab.live.flush',e); }
}

async function addCandidate(){
  if(candBusy) return;
  const title=document.getElementById('candTitleInput').value.trim();
  const note=document.getElementById('candNoteInput').value.trim();
  if(!title) return fieldError('candTitleInput','가고 싶은 곳의 이름을 적어 주세요');
  candBusy=true; document.getElementById('candAdd').disabled=true;
  try{
    const cat=TC_COLLAB.candidateCategoryOf(document.getElementById('candCatInput').value);
    const {error}=await TC_API.rpc('add_trip_candidate',
      {p_client_id:candTripId,p_title:title,p_note:note||null,p_category:cat});
    if(error) throw error;
    document.getElementById('candTitleInput').value=''; document.getElementById('candNoteInput').value='';
    toast('후보로 담았어요 — 일행에게 물어볼까요?');
    await renderCandidates();
  }catch(e){
    reportOperationalError('collab.candidate.add',e);
    toast(TC_COLLAB.isForbiddenError(e)?TC_COLLAB.forbiddenText(e,myRole(candTripId)):'후보를 담지 못했어요','#b4342a');
  }finally{ candBusy=false; document.getElementById('candAdd').disabled=false; }
}

/** @param {number|string} candId @param {string|null} reaction */
async function reactCandidate(candId,reaction){
  const row=candRows.find(c=>String(c.id)===String(candId)); if(!row) return;
  const before=row.my_reaction;
  applyLocalReaction(row,reaction);   // 탭이 바로 반응하게 — 서버가 거절하면 되돌린다
  drawCandidates();
  try{
    const {error}=await TC_API.rpc('react_to_candidate',{p_candidate_id:candId,p_reaction:reaction},candTripId);
    if(error) throw error;
  }catch(e){
    applyLocalReaction(row,before||null); drawCandidates();
    reportOperationalError('collab.candidate.react',e);
    toast(TC_COLLAB.isForbiddenError(e)?TC_COLLAB.forbiddenText(e,myRole(candTripId)):'의견을 저장하지 못했어요','#b4342a');
  }
}

/**
 * 화면 안에서만 반응을 옮긴다 — 집계와 '누가 뭐라 했는지'가 서버 응답과 같은 모양으로 유지돼야
 * 다시 그렸을 때 숫자가 튀지 않는다. 한 사람 한 표라 옛 표는 반드시 뺀다.
 * @param {any} row @param {string|null} reaction
 */
function applyLocalReaction(row,reaction){
  const key=(/**@type{string}*/r)=>({MUST:'must_count',OK:'ok_count',PASS:'pass_count'})[r];
  const old=TC_COLLAB.normReaction(row.my_reaction), next=TC_COLLAB.normReaction(reaction);
  if(old) row[key(old)]=Math.max(0,(Number(row[key(old)])||0)-1);
  if(next) row[key(next)]=(Number(row[key(next)])||0)+1;
  row.my_reaction=next;
  const list=(Array.isArray(row.reactions)?row.reactions:[]).filter(x=>x&&!x.me);
  if(next){
    // ⚠️ id까지 실어야 한다 — 분리(§25)는 이름이 아니라 user_id로 가르므로, id가 빠지면
    //    방금 내가 누른 의견만 어느 쪽에도 없는 상태가 된다(내가 만든 충돌인데 내가 빠진다).
    /** @type {any} */ const mine={name:'나',reaction:next,me:true};
    const uid=myUid(); if(uid) mine.user_id=uid;
    list.push(mine);
  }
  row.reactions=list;
}

/** 내 user_id — 서버가 `me`로 표시해 준 멤버 행에서 가져온다(인증 id를 따로 추측하지 않는다). @returns {string} */
function myUid(){
  const m=tripMembers.find(x=>x&&x.me&&typeof x.user_id==='string');
  return m? m.user_id : '';
}

/**
 * 후보 상태 변경. 서버가 지워진 후보에 200 `{ok:false}`를 주므로(오류가 아니다) `data===false`도 실패로 읽는다.
 * `quiet`이면 토스트를 말하지 않고 결과만 돌려준다 — 장소를 먼저 넣는 흐름(일정에 넣기·분리)이 사실대로 한 번만 말하려고 쓴다.
 * @param {number|string} candId @param {string} action @param {string=} value @param {{quiet?:boolean}=} opts
 * @returns {Promise<{ok:boolean, gone:boolean, error:any}>}
 */
async function manageCandidate(candId,action,value,opts){
  const quiet=!!(opts&&opts.quiet);
  try{
    const {data,error}=await TC_API.rpc('manage_trip_candidate',{p_candidate_id:candId,p_action:action,p_value:value==null?null:String(value)},candTripId);
    if(error) throw error;
    if(data===false){
      if(!quiet) toast('이미 지워진 후보예요 — 목록을 새로 불러왔어요','#b4342a');
      await renderCandidates();
      return {ok:false, gone:true, error:null};
    }
    if(!quiet) toast(action==='REMOVE'?'후보에서 뺐어요':action==='SCHEDULE'?'일정에 넣었어요':action==='REJECT'?'이번 일정에서는 뺐어요 — 언제든 되돌릴 수 있어요':'후보로 되돌렸어요');
    await renderCandidates();
    return {ok:true, gone:false, error:null};
  }catch(e){
    reportOperationalError('collab.candidate.manage',e);
    if(!quiet) toast(TC_COLLAB.isForbiddenError(e)?TC_COLLAB.forbiddenText(e,myRole(candTripId)):'변경을 저장하지 못했어요','#b4342a');
    return {ok:false, gone:false, error:e};
  }
}

/** 후보 장소가 이미 들어간 일자 번호(없으면 -1) — 표시 저장이 실패한 뒤 다시 눌러도 장소를 또 넣지 않으려고 `candidateId`로 찾는다. @param {any} t @param {any} c @returns {number} */
function candidatePlacedDay(t,c){
  return t.days.findIndex((/**@type{any}*/d)=>(d.spots||[]).some((/**@type{any}*/s)=>s&&s.candidateId!=null&&String(s.candidateId)===String(c.id)));
}
/**
 * 후보를 넣을 날을 앱 안의 목록에서 고른다 — `prompt()`에 숫자를 치던 것을 바꿨다(2026-10-16 UX 점검).
 * 보던 날이 먼저 고른 상태로 열리고, 닫으면 아무것도 바뀌지 않는다.
 * @param {string} title @param {string} hint @param {(di:number)=>void} onPick
 */
function pickCandidateDay(title,hint,onPick){
  const t=store.trips.find(x=>x.id===candTripId); if(!t) return;
  const start=Math.min(Math.max(activeDay||1,1),t.days.length)-1;
  openModePicker({title, hint, current:String(start), pickCurrent:true,
    options:t.days.map((d,i)=>({value:String(i), label:['Day '+(i+1), dateOf(i), d.title].filter(Boolean).join(' · ')})),
    onPick:v=>onPick(+v)});
}
/**
 * 장소를 일정에 넣은 **뒤에** 후보 표시(SCHEDULE)를 저장한다 — 문서 저장이 먼저고 표시가 그다음이다(iOS와 같은 규칙).
 * 표시가 실패해도 장소는 일정에 있다: 그 사실과 표시만 못 했다는 것을 함께 말하고 표시만 다시 시도할 길을 준다(장소는 다시 넣지 않는다).
 * @param {any} c @param {number} di @param {string} doneMsg 표시까지 끝났을 때의 한 마디
 */
async function markCandidatePlaced(c,di,doneMsg){
  const r=await manageCandidate(c.id,'SCHEDULE',String(di+1),{quiet:true});
  if(r.ok){ toast(doneMsg); return; }
  const where=`Day ${di+1}에 넣었어요`;
  if(r.gone){ toast(`${where} · 후보는 이미 지워져서 표시는 하지 못했어요`,'#b4342a'); return; }
  const why=TC_COLLAB.isForbiddenError(r.error)?` — ${TC_COLLAB.forbiddenText(r.error,myRole(candTripId))}`:'';
  toast(`${where} · 후보 표시만 저장하지 못했어요${why}`,'#b4342a',{label:'표시 다시 시도', fn:()=>markCandidatePlaced(c,di,doneMsg)});
}

/**
 * 후보를 실제 일정으로. **인기순 자동 반영은 하지 않는다**(§12·§79) — 어느 날에 넣을지 사람이 고르고,
 * 넣는 순간에도 최적 위치를 추측하지 않고 그 날 맨 뒤에 붙인다(재배치는 기존 드래그·재구성이 한다).
 * @param {any} c
 */
async function scheduleCandidate(c){
  if(!guardEdit()) return;
  const t=store.trips.find(x=>x.id===candTripId); if(!t) return;
  // 장소는 이미 들어가 있고 표시만 못 한 후보 — 장소를 또 넣지 않고 표시만 다시 한다
  const placed=candidatePlacedDay(t,c);
  if(placed>=0){ await markCandidatePlaced(c,placed,`이미 Day ${placed+1}에 들어 있어서 후보 표시만 맞췄어요`); return; }
  pickCandidateDay(`${c.title}${TC_ADAPT.josa(c.title,'을','를')} 넣을 날`,'고른 날 맨 뒤에 들어가요. 닫으면 아무것도 바뀌지 않아요.',async di=>{
    commit(()=>{ appendCandidateSpot(t,di,c); });
    await markCandidatePlaced(c,di,'일정에 넣었어요');
  });
}
/**
 * "자유시간으로 분리"(§24 → §25~§27). 가고 싶은 사람은 그 후보로, 나머지는 자유시간으로 가고 끝나면 합류한다.
 * 세 장소를 그 날 **맨 뒤**에 붙인다 — 후보를 넣을 때와 같은 규칙이라 위치를 추측하지 않는다(§12).
 * 만들어 주는 것은 자리와 참여자까지고, 자유시간에 무엇을 할지는 그 사람들이 정한다(§23).
 */
async function splitCandidate(c){
  if(!guardEdit()) return;
  const plan=TC_COLLAB.buildSplitPlan(c, tripMembers);
  if(!plan){ toast('갈릴 사람이 없어요 — 다 같이 가거나, 이번엔 빼는 쪽이에요','#b4342a'); return; }
  const t=store.trips.find(x=>x.id===candTripId); if(!t) return;
  const doneMsg='같은 시간에 나란히 넣었어요 — 끝나면 합류해요';
  const placed=candidatePlacedDay(t,c);
  if(placed>=0){ await markCandidatePlaced(c,placed,doneMsg); return; }
  pickCandidateDay('자유시간으로 나눠 넣을 날',plan.text,async di=>{
    commit(()=>{ plan.spots.forEach(sp=>t.days[di].spots.push(sp)); });
    await markCandidatePlaced(c,di,doneMsg);
  });
}

/** 후보를 그 날 맨 뒤에 장소로 붙인다 — 최적 위치를 추측하지 않는다(재배치는 드래그·재구성이 한다). commit() 안에서 부른다. */
function appendCandidateSpot(t,di,c){
  t.days[di].spots.push({
    name:c.title, city:'기타', desc:c.note||'',
    lat:c.lat==null?null:+c.lat, lng:c.lng==null?null:+c.lng, opt:false, stay:false,
    candidateId:c.id   // 표시 저장이 실패한 뒤 다시 눌러도 같은 장소를 또 넣지 않게(candidatePlacedDay) — iOS 분리도 같은 키를 쓴다
  });
}

// ── 그룹 제안 카드 (§28·§29·§60) ─────────────────────────────────────────
// "정리해 보면 …" — 반대 없는 후보를 어느 날에 넣을지와 이유. 미리보기라 수락해야 일정에 들어간다.
let proposalDismissed='';
function proposalKey(p){ return p.picks.map(x=>`${x.candidate.id}@${x.di}`).join(','); }
/** @param {any} p @param {string} role */
function proposalCard(p,role){
  const card=document.createElement('div'); card.className='proposalCard';
  const eb=document.createElement('div'); eb.className='proposalEyebrow'; eb.textContent='정리해 보면'; card.appendChild(eb);
  const h=document.createElement('div'); h.className='proposalHead'; h.textContent=p.headline; card.appendChild(h);
  p.picks.forEach(x=>{
    const row=document.createElement('div'); row.className='proposalPick';
    const t=document.createElement('div'); t.className='pt'; t.textContent=`Day ${x.di+1} · ${x.candidate.title||'후보'}`;
    const r=document.createElement('div'); r.className='pr'; r.textContent=x.reasons.join(' · ');
    row.appendChild(t); row.appendChild(r); card.appendChild(row);
  });
  const acts=document.createElement('div'); acts.className='proposalActions';
  if(TC_COLLAB.canScheduleCandidate(role)){
    const ok=document.createElement('button'); ok.className='btn primary'; ok.textContent='🗓 일정으로 만들기';
    ok.onclick=()=>acceptProposal(p); acts.appendChild(ok);
  }
  const no=document.createElement('button'); no.className='btn'; no.textContent='이번엔 넘기기';
  no.title='후보는 그대로예요 — 의견이 바뀌면 다시 제안해요';
  no.onclick=()=>{ proposalDismissed=proposalKey(p); drawCandidates(); };
  acts.appendChild(no); card.appendChild(acts);
  return card;
}
/** 제안 수락 — 각 후보를 고른 날 맨 뒤에 붙이고(한 번의 commit), 후보에는 어느 날인지 표시한다. */
async function acceptProposal(p){
  if(!guardEdit()) return;
  const t=store.trips.find(x=>x.id===candTripId); if(!t) return;
  const picks=p.picks.filter(x=>x.di>=0&&x.di<t.days.length); if(!picks.length) return;
  commit(()=>{ picks.forEach(x=>appendCandidateSpot(t,x.di,x.candidate)); });
  let done=0;
  for(const x of picks){
    try{ const {data,error}=await TC_API.rpc('manage_trip_candidate',{p_candidate_id:x.candidate.id,p_action:'SCHEDULE',p_value:String(x.di+1)},candTripId); if(error) throw error; if(data===false) throw new Error('후보가 이미 없어요'); done++; }
    catch(e){ reportOperationalError('collab.proposal.accept',e); }
  }
  toast(done===picks.length?`${done}곳을 일정에 넣었어요`:`${done}/${picks.length}곳만 표시했어요 — 일정에는 전부 들어갔어요`, done===picks.length?undefined:'#b4342a');
  proposalDismissed='';
  await renderCandidates();
}

// ── 여행 취향 (함께하기 모달) ─────────────────────────────────────────────
// 이 여행에 대한 것이다(§18) — 고정 프로필이 아니다. 선택형 칩 한 번의 탭(§16). 판정(정규화·그룹 요약·합의)은 collab.js에.
let myPrefs={}, prefRows=[];
async function renderPrefs(){
  const id=membersTripId, box=document.getElementById('prefGroup'); if(!box||!cloudReady()||!id) return;
  try{
    const {data,error}=await TC_API.rpc('list_trip_preferences',{p_client_id:id});
    if(error) throw error;
    prefRows=(data||[]).filter(Boolean);
    const mine=prefRows.find(r=>r.mine); myPrefs=TC_COLLAB.normPrefs(mine?mine.prefs:{});
    drawPrefChips(); document.getElementById('prefNote').value=myPrefs.note||'';
    const info=tripRoles[id], ctx=TC_COLLAB.groupContext(prefRows, info?info.count:prefRows.length);
    box.innerHTML='';
    TC_COLLAB.groupContextText(ctx).forEach(t=>{ const d=document.createElement('div'); d.className='prefLine'; d.textContent=t; box.appendChild(d); });
    const others=document.getElementById('prefOthers'); others.innerHTML='';
    prefRows.filter(r=>!r.mine).forEach(r=>{
      const d=document.createElement('div'); d.className='prefLine other';
      d.textContent=`${String(r.label||'').trim()||'멤버'}: ${TC_COLLAB.prefsText(r.prefs)||'아직 안 남겼어요'}`;
      others.appendChild(d);
    });
  }catch(e){ reportOperationalError('collab.prefs',e); box.innerHTML='<div class="hint">취향을 불러오지 못했어요</div>'; }
}
function drawPrefChips(){
  const q=(k)=>document.querySelector(`#prefSection .prefChips[data-pref="${k}"]`);
  const mk=(host,items,isOn,onTap)=>{
    if(!host) return; host.innerHTML='';
    items.forEach(([v,l])=>{
      const b=document.createElement('button'); b.type='button'; b.textContent=l;
      b.setAttribute('aria-pressed',isOn(v)?'true':'false');
      b.onclick=()=>{ onTap(v); drawPrefChips(); };
      host.appendChild(b);
    });
  };
  mk(q('pace'), TC_COLLAB.PREF.pace, v=>myPrefs.pace===v, v=>{ myPrefs.pace = myPrefs.pace===v? undefined : v; });
  mk(q('walking'), TC_COLLAB.PREF.walking, v=>myPrefs.walking===v, v=>{ myPrefs.walking = myPrefs.walking===v? undefined : v; });
  mk(q('time'), [['m1','아침 일찍 괜찮아요'],['m0','아침 일찍은 어려워요'],['n1','늦은 밤도 좋아요'],['n0','늦은 밤은 싫어요']],
     v=>{ const k=v[0]==='m'?'morning':'night'; return myPrefs[k]===(v[1]==='1'); },
     v=>{ const k=v[0]==='m'?'morning':'night', val=v[1]==='1'; myPrefs[k] = myPrefs[k]===val? undefined : val; });
  const topics=TC_COLLAB.PREF.topics.map(t=>[t,t]);
  mk(q('interests'), topics, v=>(myPrefs.interests||[]).includes(v), v=>togglePrefTopic('interests','dislikes',v));
  mk(q('dislikes'), topics, v=>(myPrefs.dislikes||[]).includes(v), v=>togglePrefTopic('dislikes','interests',v));
}
// 같은 주제가 관심과 별로에 동시에 있을 수는 없다
function togglePrefTopic(k,other,v){
  const a=new Set(myPrefs[k]||[]);
  if(a.has(v)) a.delete(v); else { a.add(v); const o=new Set(myPrefs[other]||[]); o.delete(v); myPrefs[other]=[...o]; }
  myPrefs[k]=[...a];
}
async function savePrefs(){
  const btn=document.getElementById('prefSave'); if(!cloudReady()||!membersTripId) return;
  btn.disabled=true;
  const draft=TC_COLLAB.normPrefs(Object.assign({},myPrefs,{note:document.getElementById('prefNote').value}));
  try{
    const {data,error}=await TC_API.rpc('set_trip_preference',{p_client_id:membersTripId,p_prefs:draft});
    if(error) throw error;
    myPrefs=TC_COLLAB.normPrefs(data);   // 서버가 돌려준 것이 이긴다 — 화면 미리보기와 저장본이 갈리지 않게
    toast('취향을 저장했어요 — 일행이 참고할 수 있어요');
    await renderPrefs();
  }catch(e){
    reportOperationalError('collab.prefs.save',e);
    toast(TC_COLLAB.isForbiddenError(e)?TC_COLLAB.forbiddenText(e,myRole(membersTripId)):'취향을 저장하지 못했어요','#b4342a');
  }finally{ btn.disabled=false; }
}
document.getElementById('prefSave').onclick=savePrefs;

document.getElementById('candMenuBtn').onclick=openCandidates;
document.getElementById('candClose').onclick=()=>document.getElementById('candModalBg').classList.remove('show');
document.getElementById('candAdd').onclick=addCandidate;
document.getElementById('candRefresh').onclick=renderCandidates;
document.getElementById('candCatFilter').onchange=e=>{ candFilterCat=e.target.value; drawCandidates(); };
document.getElementById('candSort').onchange=drawCandidates;
document.getElementById('candTitleInput').onkeydown=(e)=>{ if(e.key==='Enter'){ e.preventDefault(); addCandidate(); } };

document.getElementById('membersBtn').onclick=openMembers;
document.getElementById('membersMenuBtn').onclick=openMembers;

// 여행에서 나가기 — 주최자가 아닌 멤버. 서버에서 나간 뒤 이 기기의 사본도 지운다(더는 갱신되지 않는 사본을 남기지 않는다).
function leaveTripUI(id,t){
  if(!cloudReady()) return false;
  if(!confirm(`"${t.name}" 여행에서 나갈까요? 이 기기의 사본도 함께 지워져요.`)) return false;
  TC_API.rpc('leave_trip',{p_client_id:id}).then(({error})=>{
    if(error) throw error;
    delete syncMeta[id]; delete tripRoles[id]; persistSyncMeta();
    store.trips=store.trips.filter(x=>x.id!==id);
    // 마지막 여행에서 나가도 지운 것과 같이 처음 화면이다(deleteTrip) — 빈 '새 여행'(자차 기본)을 말없이 만들지 않는다
    const emptied=!store.trips.length;
    if(emptied) store.trips=[sampleTrip()];
    if(id===store.activeId){ store.activeId=store.trips[0].id; activeDay=0; }
    suppressCloudOnce=true; commit(null,{fit:fitEntry});
    if(document.getElementById('tripListBg').classList.contains('show')) renderTripList();
    toast(`"${t.name}"에서 나왔어요`,'#4f4740');
    if(emptied) showLastTripGone();
  }).catch(e=>{
    reportOperationalError('collab.leave',e);
    toast(TC_COLLAB.isForbiddenError(e)?TC_COLLAB.forbiddenText(e,myRole(id)):'나가지 못했어요 — 잠시 후 다시 시도해 주세요','#b4342a');
  });
  return true;
}
// 여행 설정 모달 — 공유받은 여행이면 권한을 알리고 '삭제' 대신 '나가기'
function applyTripModalRole(){
  const id=store.activeId, role=myRole(id), info=tripRoles[id];
  const hint=document.getElementById('tripRoleHint'), del=document.getElementById('tripDelBtn'), save=document.getElementById('tripSave');
  const shared=!!user&&!!info&&!info.owner;
  hint.style.display=shared?'block':'none';
  hint.textContent=shared?`공유받은 여행 · 내 권한: ${TC_COLLAB.roleLabel(role)}${role==='VIEWER'?' — 설정을 바꾸려면 주최자에게 편집 권한을 요청하세요':''}`:'';
  del.textContent=shared?'🚪 여행에서 나가기':'여행 삭제';
  save.disabled=!!user&&!TC_COLLAB.canEdit(role);
}

// ── 초대 링크 참여 (#join=) ──
// 미리보기(이름·기간·역할)만 보고 참여를 결정한다. 여행 본문은 참여한 뒤 RLS 아래에서 내려온다(§67).
let joinPreview=null;
// '' = 미리보기를 받았다(또는 못 받았다 — 그건 inviteVerdict가 NETWORK로 말한다) · LOADING · MALFORMED(링크 형식이 틀려 묻지 않았다)
let joinState='';
/** iOS 앱으로 여는 링크는 iPhone·iPad에서만 뜻이 있다 — 데스크톱·안드로이드에서 첫 자리에 두면 누를 수 없는 길이다 */
function isAppleMobile(){
  const ua=navigator.userAgent||'';
  return /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && (navigator.maxTouchPoints||0)>1);   // 데스크톱처럼 보이는 iPadOS
}
async function startJoin(token){
  if(!token) return;
  pendingJoinToken=token; joinPreview=null; joinState='LOADING';
  document.getElementById('joinModalBg').classList.add('show');
  updateJoinModal();
  // 미리보기는 로그인 없이 TC_API로 묻는다 — Supabase SDK가 있는지와 상관없다(CDN이 막혀도 초대는 열린다).
  // 못 받으면(오프라인) inviteVerdict가 NETWORK 문장을 주고, 창에 '다시 시도'가 선다.
  try{ joinPreview=await apiRow('invite_preview',{p_token:token}); }
  catch(e){ reportOperationalError('collab.preview',e); joinPreview=null; }
  joinState='';
  updateJoinModal();
}
/** 형식이 어긋난 초대 링크 — 서버에 묻지 않고(아무 문자열이나 보내지 않는다) 같은 창으로 이유를 말한다 */
function showMalformedJoin(){
  pendingJoinToken=null; joinPreview=null; joinState='MALFORMED';
  document.getElementById('joinModalBg').classList.add('show');
  updateJoinModal();
}
/**
 * 초대 창은 상태마다 **제목부터** 다르게 말한다. 예전에는 쓸 수 없는 초대도 '여행에 초대받았어요'였고 이유는 아래 회색
 * 한 줄이라, 만료된 초대가 '✏️ 편집 권한으로 참여'까지 보여 준 뒤에야 만료라고 했다(2026-10-03 UX 검토).
 * 권한 줄·이름 칸·참여 버튼·앱 버튼은 참여할 수 있을 때만, '다시 시도'는 못 받아 왔을 때만 선다.
 */
function updateJoinModal(){
  const $=id=>document.getElementById(id);
  const loading=joinState==='LOADING';
  const v=joinState==='MALFORMED'
    ? {ok:false, reason:'INVALID', text:TC_COLLAB.joinReasonText('INVALID'), alreadyMember:false, role:null}
    : TC_COLLAB.inviteVerdict(joinPreview);
  const problem=!loading&&!v.ok, p=joinPreview;
  $('joinTitle').textContent=!problem? '여행에 초대받았어요' : (v.reason==='NETWORK'? '초대를 확인하지 못했어요' : '초대 링크를 쓸 수 없어요');
  const name=p&&p.trip_name;
  $('joinCard').hidden=problem&&!name;   // 이름도 모르는 실패에 '초대'라는 빈 카드를 두지 않는다
  $('joinTripName').textContent=loading? '불러오는 중…' : (name||'초대');
  $('joinTripMeta').textContent=(!loading&&p)
    ? [TC_COLLAB.inviteRangeText(p.start_date,p.day_count), (v.ok&&v.role)?`${TC_COLLAB.roleIcon(v.role)} ${TC_COLLAB.roleLabel(v.role)} 권한으로 참여`:''].filter(Boolean).join(' · ')
    : '';
  const hint=$('joinHint');
  hint.textContent=loading? '' : v.text;
  hint.classList.toggle('joinProblem',problem);
  if(problem) hint.setAttribute('role','alert'); else hint.removeAttribute('role');
  // 이름을 이메일에서 채우지 않는다 — 계정 이메일의 앞부분이 일행에게 이름으로 보이게 된다(이메일은 여행에 나오지 않는다 §69).
  // 비워 두고 참여하면 서버의 기본 이름('멤버')으로 보인다.
  $('joinNameWrap').style.display=(!loading&&v.ok&&!v.alreadyMember)?'block':'none';
  const btn=$('joinAccept');
  btn.style.display=(!loading&&v.ok)?'inline-block':'none';
  btn.textContent=!user?'로그인하고 참여하기':(v.alreadyMember?'여행 열기':'여행 참여하기');
  $('joinRetry').hidden=!(problem&&v.reason==='NETWORK'&&!!pendingJoinToken);
  const token=pendingJoinToken, app=$('joinOpenApp');
  const showApp=!loading&&v.ok&&!!token&&TC_COLLAB.parseJoinHash('#join='+encodeURIComponent(token))===token&&isAppleMobile();
  app.hidden=!showApp;
  if(showApp) app.setAttribute('href','tripcanvas://join/'+encodeURIComponent(token)); else app.removeAttribute('href');
}
function clearPendingJoin(){
  pendingJoinToken=null; joinPreview=null; joinState='';
  try{ localStorage.removeItem(JOIN_KEY); }catch(_){}
  if(location.hash.startsWith('#join=')) history.replaceState(null,'',location.pathname);
}
// 로그인 병합이 끝난 뒤 — 참여 대기 토큰이 있으면 미리보기부터 이어 간다(버튼이 '참여하기'로 바뀐다)
async function completePendingJoin(){
  const token=pendingJoinToken; if(!token||!cloudReady()) return;
  if(!document.getElementById('joinModalBg').classList.contains('show')) return startJoin(token);
  if(!joinPreview){ return startJoin(token); }
  try{ joinPreview=await apiRow('invite_preview',{p_token:token}); }catch(_){}   // 로그인 후엔 already_member가 정확해진다
  updateJoinModal();
}
// '닫기'다 — 예전 이름 '나중에'는 초대를 미뤄 두는 것처럼 읽혔지만 대기 토큰을 지운다. 받은 링크를 다시 열면 또 뜬다.
document.getElementById('joinCancel').onclick=()=>{ document.getElementById('joinModalBg').classList.remove('show'); clearPendingJoin(); showDeferredOnboarding(); };
document.getElementById('joinRetry').onclick=()=>{ if(pendingJoinToken) startJoin(pendingJoinToken); };
document.getElementById('joinAccept').onclick=async()=>{
  const token=pendingJoinToken; if(!token) return;
  if(!user){
    // 로그인 → onAuthStateChange → syncOnLogin → completePendingJoin. 왜 로그인하는지를 창 안에 남긴다 —
    // 일반 로그인 문구만 나와 어느 여행에 참여하려던 것인지 잊었다(2026-10-03 UX 검토). 초대 창은 그 아래에 그대로 있다.
    const name=joinPreview&&joinPreview.trip_name;
    openAuthModal({reason:`${name?`"${name}"`:'이 여행'}에 참여하려면 로그인해 주세요 — 로그인하면 이 초대로 돌아와요.`});
    return;
  }
  const btn=document.getElementById('joinAccept'); btn.disabled=true;
  try{
    const row=await apiRow('accept_trip_invite',{p_token:token,p_display_name:document.getElementById('joinName').value.trim()||null});
    if(!row) throw new Error('empty accept');
    if(!row.ok){
      // 이유 문장은 updateJoinModal이 같은 규칙(inviteVerdict → JOIN_REASON)으로 쓴다
      joinPreview=Object.assign({},joinPreview,{valid:false,reason:row.reason,already_member:false});
      updateJoinModal(); return;
    }
    clearPendingJoin();
    document.getElementById('joinModalBg').classList.remove('show');
    await syncOnLogin();   // 이제 멤버다 — RLS 아래에서 이 여행이 내려온다
    if(store.trips.find(t=>t.id===row.client_id)) commit(()=>{ store.activeId=row.client_id; activeDay=0; },{fit:fitEntry});
    toast(row.already_member?'이미 참여 중인 여행을 열었어요':`"${row.trip_name||'여행'}"에 ${TC_COLLAB.roleLabel(row.role)} 권한으로 참여했어요 🎉`);
  }catch(e){ reportOperationalError('collab.accept',e); toast('참여하지 못했어요 — 잠시 후 다시 시도해 주세요','#b4342a'); }
  finally{ btn.disabled=false; }
};

document.getElementById('tripPickerBtn').onclick=openTripList;
let onboardingReturnFocus=null;
const onboardingInert=new Map();
function showOnboarding(){
  const onboarding=document.getElementById('onboarding');
  onboardingReturnFocus=document.activeElement?.closest('#hdrMenu')?document.getElementById('moreBtn'):document.activeElement;
  onboarding.hidden=false;
  for(const child of document.body.children){
    // 토스트는 남긴다 — 마지막 여행을 지운 뒤 처음 화면이 떠도 그 '실행취소'를 누를 수 있어야 한다
    if(child===onboarding || child.id==='toast' || child.matches('script')) continue;
    onboardingInert.set(child,child.inert); child.inert=true;
  }
  // 첫 포커스는 제목이다 — 주 버튼에 두면 터치로 들어와도 굵은 링이 그려져 이미 눌린 것처럼 보이고 세 길의 무게가
  // 한쪽으로 기울었다(2026-10-03 UX 검토). 보조기술은 제목부터 읽고, Tab 한 번이면 첫 버튼이다(initAccessibility의 가두기).
  document.getElementById('onboardingTitle').focus();
}
function dismissOnboarding(){
  document.getElementById('onboarding').hidden=true;
  for(const [child,wasInert] of onboardingInert) child.inert=wasInert;
  onboardingInert.clear();
  const target=onboardingReturnFocus;
  (target && target!==document.body && target.isConnected?target:document.getElementById('tripPickerBtn')).focus();
  try{localStorage.setItem(ONBOARD_KEY,'1');}catch(_){}
}
/**
 * 샘플로 간다 — 지웠으면 다시 심는다. 예전에는 '샘플 먼저 둘러보기'가 창만 닫아, ☰ '처음 화면 다시 보기'에서 누르면
 * 보던 여행 그대로였고 지운 샘플은 다시 생기지 않았다(2026-10-03 UX 검토). 받은 사본을 보던 중이면 그 보기도 닫는다.
 */
function openSampleTrip(){
  const sample=store.trips.find(t=>isSampleTrip(t)&&t.sampleVersion===SAMPLE_TRIP_VERSION)||store.trips.find(isSampleTrip);
  // 여행 수 한도(TC_LIMITS.trips)를 넘겨 심으면 다음 실행에서 저장소 전체가 검증에 걸린다(parseStorePayload)
  if(!sample && store.trips.length>=TC_LIMITS.trips){ toast(`여행이 ${TC_LIMITS.trips}개라 샘플을 다시 만들 수 없어요`,'#b4342a'); return; }
  leaveViewMode();
  // 지운 샘플의 동기화 기록(서버에 올린 적 없는 삭제 대기)이 남아 있으면 같은 id로 다시 심은 샘플에 엉킨다
  if(!sample && syncMeta[SAMPLE_TRIP_ID] && !syncMeta[SAMPLE_TRIP_ID].revision){ delete syncMeta[SAMPLE_TRIP_ID]; persistSyncMeta(); }
  const fresh=sample? null : sampleTrip();
  clearPresence();
  commit(()=>{ if(fresh) store.trips.push(fresh); store.activeId=(sample||fresh).id; activeDay=0; }, {fit:fitEntry});
}
document.getElementById('sampleUpdate').onclick=()=>{
  if(!guardEdit()) return;
  const current=store.trips.find(t=>isSampleTrip(t)&&t.sampleVersion===SAMPLE_TRIP_VERSION);
  if(!current&&store.trips.length>=TC_LIMITS.trips){ toast(`여행이 ${TC_LIMITS.trips}개라 최신 샘플을 만들 수 없어요`,'#b4342a'); return; }
  const fresh=current? null : sampleTrip(), snap=snapshot();
  if(fresh) fresh.id=uid();   // 기존 샘플·편집 내용을 그대로 보관한다
  clearPresence();
  commit(()=>{ if(fresh) store.trips.push(fresh); store.activeId=(current||fresh).id; activeDay=0; }, {fit:fitEntry});
  toast('최신 샘플을 열었어요 — 이전 샘플은 여행 목록에 남아 있어요','#3e7a4c',{label:'되돌리기',fn:()=>undoWith(snap)});
};
// 샘플로 들어오면 경로 재생을 한 번 권한다 — 지도 위 버튼만으로는 무엇을 보여 주는지 모른다(2026-10-03 UX 검토)
document.getElementById('onboardSample').onclick=()=>{
  dismissOnboarding(); openSampleTrip();
  if(isSampleTrip(trip())) toast('샘플 동선을 지도에서 따라가 볼 수 있어요','#3e7a4c',{label:'▶ 경로 재생',fn:playTrip});
};
document.getElementById('onboardNew').onclick=()=>{ dismissOnboarding(); openNewTrip(); };
document.getElementById('onboardPaste').onclick=()=>{ dismissOnboarding(); document.getElementById('pasteBtn').click(); document.getElementById('pasteTarget').value='new'; };
document.getElementById('onboardLogin').onclick=()=>{ dismissOnboarding(); document.getElementById('authBtn').click(); };
// 한 번 닫으면 끝이던 것 — 처음 화면을 다시 볼 길을 남긴다.
document.getElementById('onboardAgainBtn').onclick=()=>{
  document.getElementById('hdrMenu').classList.remove('open');
  showOnboarding();
};

/** 위치가 없는 첫 장소 — 지도 빈 화면의 '위치 지정하기'가 여기로 간다 @returns {{di:number,si:number}|null} */
function firstUnlocatedSpot(){
  const days=trip().days;
  for(let di=0;di<days.length;di++){ const si=days[di].spots.findIndex(s=>!hasLoc(s)); if(si>=0) return {di,si}; }
  return null;
}
function updateMapEmpty(){
  const panel=document.getElementById('mapEmpty'); if(!panel) return;
  const empty=!trip().days.some(day=>day.spots.some(hasLoc)) && !pickMode && !photoStopsShown().length;   // 사진 기록만 있어도 지도는 보인다
  panel.hidden=!empty;
  for(const id of ['map','kmap']) document.getElementById(id).inert=empty;
  const btn=document.getElementById('mapEmptySearch');
  const count=trip().days.reduce((a,d)=>a+d.spots.length,0);
  // 빈 여행에서는 일정의 첫 걸음 카드가 '장소 담기'를 맡는다 — 지도·카드·'＋ 장소 추가'가 같은 일을 세 번 권했다(2026-10-03)
  const stepCard=!count && !!firstStepCard(0);
  btn.hidden=readOnly() || stepCard;
  // 장소는 담았는데 위치를 하나도 못 찾은 것과 아무것도 안 담은 것은 다른 상황이다 — 담은 사람에게
  // '어디부터 가볼까요?'를 물으면 담은 것이 사라진 줄 안다(2026-09-27 UX 검토). '어디부터 가볼까요?'는
  // 일정 쪽 첫 걸음 카드(firstStepCard)가 한 번만 묻는다.
  const title= count? `담은 ${count}곳의 위치를 아직 못 찾았어요` : (readOnly()?'지도에 보일 장소가 없어요':'지도가 아직 비어 있어요');
  const message= readOnly()? '위치가 확인된 장소가 없어요. 편집자가 위치를 연결하면 지도가 나타나요.'
    : count? '위치를 지정하면 여기에 지도가 나타나요. 검색으로 찾거나 지도를 눌러 고를 수 있어요.'
    : stepCard? "일정의 '장소 담기'로 첫 장소를 담으면 여기에 지도가 나타나요."
    : '첫 장소를 검색해 위치를 확인하면 여기에 지도가 나타나요.';
  const h=document.getElementById('mapEmptyTitle'); if(h&&h.textContent!==title) h.textContent=title;
  const hint=panel.querySelector('p'); if(hint.textContent!==message) hint.textContent=message;
  const label=count?'위치 지정하기':'첫 장소 검색'; if(btn.textContent!==label) btn.textContent=label;
}
document.getElementById('mapEmptySearch').onclick=()=>{
  if(!guardEdit()) return;
  if(!trip().days.length){ toast('먼저 일자를 추가해 주세요'); return; }
  // 담은 장소가 있으면 새로 추가하지 않고 위치가 없는 첫 장소를 연다 — 그 이름으로 바로 검색할 수 있게 채워 둔다
  const miss=firstUnlocatedSpot();
  if(miss){
    openSpotModal(miss.di,miss.si);
    const q=document.getElementById('spotSearch');
    if(!q.value.trim()) q.value=trip().days[miss.di].spots[miss.si].name||'';
    q.focus();
    return;
  }
  openSpotModal(Math.max(0,Math.min(activeDay-1,trip().days.length-1)),-1);   // activeDay는 1부터 센다(0=전체 → Day 1)
  document.getElementById('spotSearch').focus();
};

function updateSaveState(){
  const label=document.getElementById('saveState'), action=document.getElementById('saveStateAction');
  if(!label || !action) return;
  const t=trip(), entry=syncMeta[t.id];
  let state='local', message='이 기기에 저장됨', callback=null, actionText='다시 시도';
  if(readOnly()){ state='readonly'; message='읽기 전용으로 보는 중'; }
  else if(lsDirty){ state='error'; message='기기 저장 실패 · 화면을 닫기 전에 다시 저장해 주세요'; callback=()=>save(); }
  // 샘플은 어느 계정에도 올라가지 않는다(isSampleTrip으로 동기화에서 빠진다) — '저장됨'만 말하면 내 여행처럼 읽힌다
  else if(isSampleTrip(t) && !entry?.revision){ state='sample'; message='샘플 여행 · 이 기기에만 저장돼요'; }
  else if(cloudReady()){
    if(entry?.status==='conflict'){
      state='conflict'; message='다른 기기와 변경이 겹쳤어요 · 내 입력은 기기에 남아 있어요';
      actionText='변경 확인'; callback=()=>{ if(currentSyncConflict) document.getElementById('syncConflictBg').classList.add('show'); else if(syncConflicts.length) showNextSyncConflict(); else syncOnLogin(); };
    }else if(entry?.status==='forbidden'){
      state='error'; message='권한이 바뀌어 서버에 저장하지 못했어요 · 기기 입력은 보존됨';
    }else if(entry?.status==='error'){
      state='error'; message='서버 저장 실패 · 기기 입력은 보존됨'; callback=()=>syncTripCloud(t);
    }else if(entry?.status==='syncing'){
      state='syncing'; message='기기에 저장됨 · 서버에 저장 중…';
    }else if(entry?.status==='clean' && entry.hash===TC_SYNC.hashTrip(t)){
      state='clean'; message='동기화 완료';
    }else{ state='pending'; message='기기에 저장됨 · 서버 저장 대기'; }
  }
  if(label.textContent!==message) label.textContent=message;
  const bar=document.getElementById('saveStateBar'); bar.dataset.state=state;
  // 샘플은 바로 아래 샘플 띠가 저장 정책까지 말한다 — 같은 말을 두 줄로 하지 않는다(문구는 보조기술용으로 남긴다)
  // 읽기 전용도 같다: 받은 사본은 읽기 전용 띠가, 보기 권한은 권한 띠가 이미 말한다(2026-10-03 UX 검토)
  bar.classList.toggle('srOnlyBar', state==='sample'||state==='readonly');
  action.hidden=!callback; action.textContent=actionText; action.onclick=callback;
}

// ───────────────── 편집기 초안 보호 ─────────────────
// 고친 편집기를 취소·Esc로 닫으면 **한 번 묻는다** — 긴 입력이 오조작 한 번에 사라지지 않게(2026-09-27 UX 검토).
// 고친 게 없으면 묻지 않고 바로 닫는다. 연 순간의 입력값을 찍어 두고 취소 때 비교한다(저장 버튼은 건드리지 않는다).
const DRAFT_GUARDED={spotModalBg:'spotCancel',dayModalBg:'dayCancel',tripModalBg:'tripCancel',bookingModalBg:'bkCancel',placeCostDialog:'costPlaceCancel'};
const draftSnapshots=new WeakMap();
function editorSnapshot(bg){
  return Array.from(bg.querySelectorAll('input,select,textarea')).map(el=>el.type==='checkbox'||el.type==='radio'? (el.checked?'1':'0') : el.value).join('\u0001')+(bg.id==='spotModalBg'?JSON.stringify(_spotCostDraft):'');
}
new MutationObserver(changes=>changes.forEach(c=>{
  const bg=c.target; if(!DRAFT_GUARDED[bg.id]) return;
  if(bg.classList.contains('show')&&!draftSnapshots.has(bg)) setTimeout(()=>{ if(bg.classList.contains('show')) draftSnapshots.set(bg,editorSnapshot(bg)); },120);
  else if(!bg.classList.contains('show')) draftSnapshots.delete(bg);
})).observe(document.body,{subtree:true,attributes:true,attributeFilter:['class']});
document.addEventListener('click',e=>{
  const btn=e.target.closest&&e.target.closest('button'); if(!btn) return;
  const bg=btn.closest('.modalBg,dialog'); if(!bg||DRAFT_GUARDED[bg.id]!==btn.id) return;
  const before=draftSnapshots.get(bg); if(before==null||before===editorSnapshot(bg)) return;
  if(!confirm('입력한 내용을 버릴까요? 저장하지 않은 변경이 사라져요.')){ e.preventDefault(); e.stopImmediatePropagation(); }
},true);

/** 툴팁(title)을 버튼의 이름으로 써도 되는가. 보이는 글자가 이름이어야 한다(음성 제어는 보이는 글자로 찾는다) —
 *  기호뿐인 버튼(⋮·✕)이거나, 보이는 글자가 툴팁을 그대로 담고 있을 때(ⓘ 장소 정보 → '장소 정보')만 쓴다.
 *  툴팁이 긴 설명이면('이 날 맨 뒤에 넣습니다…') 보이는 글자('＋ 장소 추가')가 이름으로 남는다(2026-09-27 UX 검토).
 *  @param {HTMLElement} el @returns {boolean} */
function buttonNameFromTitle(el){
  const text=(el.textContent||'').replace(/\s+/g,' ').trim();
  if(text.replace(/\s/g,'').length<=2) return true;
  return text.includes(el.title.trim());
}

// ───────────────── 키보드·보조기술 접근성 ─────────────────
// ⋮(행·일자)·보기 설정·비용 내역은 details 팝오버다. Esc로도, 바깥을 눌러도, 포커스가 나가도 닫히지 않아 열린 채 다음 포커스를
// 가렸고, 보기 설정은 장소 추가 창 위에도 남았다(2026-10-03 UX 검토). 그리고 열려 있는 동안 bgRender가 다시 그리기를 미룬다.
const POPOVERS='details.actionMenu[open],details.viewMenu[open]';
/** @param {Element} [keep] 이 팝오버(또는 이걸 품은 팝오버)는 둔다 */
function closePopovers(keep){
  document.querySelectorAll(POPOVERS).forEach(d=>{ if(!(keep&&d.contains(keep))) d.open=false; });
  const menu=document.getElementById('hdrMenu');
  if(menu&&menu.classList.contains('open')&&!(keep&&(menu.contains(keep)||keep.closest?.('#moreBtn')))) menu.classList.remove('open');
}
// 바깥을 누르면 닫는다 — 캡처 단계다. 행 ⋮는 onclick에서 전파를 멈춰 다른 ⋮를 눌러도 앞의 것이 열린 채였다.
document.addEventListener('click',e=>{
  const t=/** @type {any} */(e.target); if(!t||!t.closest) return;
  document.querySelectorAll(POPOVERS).forEach(d=>{ if(!d.contains(t)) d.open=false; });
},true);
// Safari는 메뉴 버튼을 눌러도 포커스를 주지 않고 tabindex가 있는 부모로 옮긴다.
// focusout이 click 전에 메뉴를 숨기지 않도록, 버튼을 누를 때는 현재 포커스를 유지한다(Tab 이동은 그대로).
document.addEventListener('mousedown',e=>{
  const t=/** @type {any} */(e.target);
  if(e.button===0&&t?.closest?.('details.actionMenu button,details.viewMenu button')) e.preventDefault();
});
// 포커스가 팝오버·☰ 밖으로 나가면 닫는다. 다음 자리가 없는 이탈(빈 곳 누르기·창 전환)은 위의 click이 맡는다.
document.addEventListener('focusout',e=>{
  const from=/** @type {any} */(e.target), next=/** @type {any} */(e.relatedTarget);
  if(!from||!from.closest||!next) return;
  const pop=from.closest('details.actionMenu,details.viewMenu');
  if(pop&&pop.open&&!pop.contains(next)) pop.open=false;
  const menu=document.getElementById('hdrMenu');
  if(menu&&menu.classList.contains('open')&&from.closest('#hdrMenu,#moreBtn')&&!next.closest('#hdrMenu,#moreBtn')) menu.classList.remove('open');
});
// ☰가 열렸는지를 연 버튼이 말한다 — 여닫는 곳이 여럿이라(토글·항목 선택·바깥·Esc·포커스) 상태를 보고 맞춘다
(function(){
  const menu=document.getElementById('hdrMenu'), btn=document.getElementById('moreBtn'); if(!menu||!btn) return;
  const sync=()=>btn.setAttribute('aria-expanded',menu.classList.contains('open')?'true':'false');
  new MutationObserver(sync).observe(menu,{attributes:true,attributeFilter:['class']}); sync();
})();
// 고정된 머리·버튼 줄이 있는 창에서 포커스가 그 밑에 숨지 않게 한다 — 장소 살펴보기의 '리뷰 보기'에 포커스가 가도
// 'Day 1에 담기' 줄에 완전히 가려져, 보이지 않는 버튼이 눌렸다(2026-10-03 UX 검토). 브라우저가 스크롤한 뒤 가린 만큼 더 민다.
// ⚠️ 누를 때(포인터)는 밀지 않는다 — 보이는 버튼을 눌렀는데 mousedown의 포커스에서 창이 스크롤되면 버튼이 손가락 밑에서
// 빠져 click이 사라졌다(2026-10-04 CI — 버튼 아래쪽이 고정 줄과 조금 겹친 장소 비용 버튼). 키보드로 옮겨 갈 때만 민다.
document.addEventListener('focusin',e=>{
  const el=/** @type {any} */(e.target); if(!el||!el.closest) return;
  try{ if(!el.matches(':focus-visible')) return; }catch(_){}
  const box=el.closest('#placeDetails,.modal'); if(!box||box.scrollHeight<=box.clientHeight) return;
  const r=el.getBoundingClientRect();
  const bar=box.querySelector(':scope>#placeDetailsActions,:scope>.modalActions');
  if(bar&&!bar.contains(el)){ const top=bar.getBoundingClientRect().top; if(r.bottom>top) box.scrollTop+=r.bottom-top+12; }
  const head=box.querySelector(':scope>.placeHeader');
  if(head&&!head.contains(el)){ const bottom=head.getBoundingClientRect().bottom; if(r.top<bottom) box.scrollTop-=bottom-r.top+12; }
});
// 검색 결과가 나오면 몇 곳인지 알린다 — 결과 줄은 버튼이라 그 상자를 통째로 알림 영역으로 둘 수 없다
(function(){
  const res=document.getElementById('searchRes'), out=document.getElementById('searchStatus'); if(!res||!out) return;
  new MutationObserver(()=>{
    const n=res.querySelectorAll('.placeSearchResult').length, text=(res.textContent||'').trim();
    out.textContent= n? `검색 결과 ${n}곳` : (text&&!/검색 중/.test(text)? text : '');
  }).observe(res,{childList:true});
})();
// 건너뛰기는 주소의 #을 바꾸지 않는다 — 읽기 전용 공유(#v=)로 연 주소가 '#sidebar'로 덮여, 새로고침하거나 주소를
// 다시 보내면 그 여행이 사라졌다(2026-10-03 검토). 링크(href)는 그대로 두고 이동만 스크립트가 한다.
document.querySelector('.skipLink')?.addEventListener('click',e=>{
  e.preventDefault();
  const sb=document.getElementById('sidebar'); if(!sb) return;
  sb.focus(); if(sb.scrollIntoView) sb.scrollIntoView({block:'start'});
});
function initAccessibility(){
  const returnFocus=new WeakMap();
  // 열린 순서. 예약 목록 위에 결제 편집기를 열면 둘 다 열려 있다 — Esc·Tab은 **맨 위의 것**에만 간다.
  // 예전에는 DOM에서 처음 찾은 것을 잡아 Esc 한 번에 뒤의 목록이 닫히고 포커스가 배경으로 갔다(2026-09-27 UX 검토).
  const modalStack=[];
  const topModal=()=>{ for(let i=modalStack.length-1;i>=0;i--){ if(modalStack[i].classList.contains('show')) return modalStack[i]; } return document.querySelector('.modalBg.show'); };
  const syncModalInert=()=>{
    const top=topModal();
    document.querySelectorAll('.modalBg').forEach(m=>{ if(m.classList.contains('show')&&m!==top) m.setAttribute('inert',''); else m.removeAttribute('inert'); });
  };
  // summary도 Tab이 닿는 칸이다(접기 머리). 접힌 details 안의 칸은 눈에는 안 보이는데 rect가 남아 있어 따로 거른다(2026-10-05)
  const focusable='button:not([disabled]),[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled]),summary,[tabindex]:not([tabindex="-1"])';
  const inClosedDetails=el=>{ const d=el.closest('details:not([open])'); return !!d&&!(el.tagName==='SUMMARY'&&el.parentElement===d); };
  function enhance(root){
    const nodes=[];
    if(root.nodeType===1) nodes.push(root);
    if(root.querySelectorAll) nodes.push(...root.querySelectorAll('.modalBg,[onclick],button[title],.iconb,.legModeBtn'));
    nodes.forEach(el=>{
      if(el.classList&&el.classList.contains('modalBg')){
        const modal=el.querySelector('.modal'); if(!modal) return;
        modal.setAttribute('role','dialog'); modal.setAttribute('aria-modal','true');
        const title=modal.querySelector('h1,h2,h3');
        if(title){ if(!title.id) title.id=el.id+'Title'; modal.setAttribute('aria-labelledby',title.id); }
        el.setAttribute('aria-hidden',el.classList.contains('show')?'false':'true');
      }else if(el.matches&&el.matches('button')&&el.title&&!el.getAttribute('aria-label')&&buttonNameFromTitle(el)){
        el.setAttribute('aria-label',el.title);
      // details·summary는 이미 스스로 열고 닫히는 조작이다 — 바깥 details에 role=button을 씌우면 버튼 안에 버튼(summary)이
      // 생겨 스크린리더가 ⋮ 메뉴를 '열림/닫힘'이 아니라 이름 없는 버튼으로 읽었다(2026-10-02 UX 검토)
      }else if(el.hasAttribute&&el.hasAttribute('onclick')&&!el.matches('button,a,input,select,textarea,details,summary')){
        el.setAttribute('role','button'); if(!el.hasAttribute('tabindex')) el.tabIndex=0;
        if(!el.getAttribute('aria-label')&&el.title) el.setAttribute('aria-label',el.title);
      }
    });
  }
  enhance(document);
  document.getElementById('toast').setAttribute('role','status');
  document.getElementById('toast').setAttribute('aria-live','polite');
  new MutationObserver(changes=>changes.forEach(change=>{
    if(!window.document) return;
    if(change.type==='childList') change.addedNodes.forEach(enhance);
    if(change.type==='attributes'){
      const bg=change.target; enhance(bg);
      if(bg.classList.contains('modalBg')){
        const at=modalStack.indexOf(bg); if(at>=0) modalStack.splice(at,1);
        if(bg.classList.contains('show')) modalStack.push(bg);
        syncModalInert();
      }
      if(bg.classList.contains('modalBg')&&!bg.classList.contains('show')) bg.querySelectorAll('.fieldErr').forEach(p=>{ const f=document.querySelector(`[aria-describedby~="${p.id}"]`); if(f) clearFieldError(f); else p.remove(); });
      if(bg.classList.contains('show')){
        if(!returnFocus.has(bg)){
          const active=document.activeElement, pop=active&&active.closest&&active.closest('details.actionMenu,details.viewMenu');
          // 팝오버 안의 항목(⋮ → 편집)은 닫히면 숨는다 — 돌아올 자리는 그 팝오버를 연 summary다
          returnFocus.set(bg,active&&active.closest&&active.closest('#hdrMenu')?document.getElementById('moreBtn'):pop?pop.querySelector('summary'):active);
        }
        closePopovers();
        setTimeout(()=>{ if(!window.document || !bg.classList.contains('show') || bg.contains(document.activeElement)) return; const target=bg.querySelector((mediaMatches('(max-width:760px)')&&bg.dataset.initialFocus)||'[autofocus],input:not([type="hidden"]),textarea,select,button:not([disabled]),[href]'); if(target) target.focus({preventScroll:true}); },0);
      }else{
        const previous=returnFocus.get(bg); returnFocus.delete(bg);
        // 닫는 동작이 다시 그리기를 부르면 연 버튼은 사라진다. 그때 앱이 더 알맞은 자리(담은 장소 행 등)로 옮겨 두었으면
        // 그대로 두고, 아니면 같은 역할의 새 버튼으로 간다 — 전에는 본문으로 떨어졌다(2026-10-03 UX 검토)
        if(previous) setTimeout(()=>{
          if(!window.document) return;
          const now=document.activeElement;
          if(now&&now!==document.body&&now!==previous&&now.isConnected&&!bg.contains(now)) return;
          const target=previous.isConnected? previous : sameRoleElement(previous);
          if(target) target.focus({preventScroll:true});
        },0);
      }
    }
  })).observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['class']});
  document.addEventListener('keydown',e=>{
    if(document.querySelector('dialog[open]')) return; // native dialogs own Escape/focus while nested over an editor
    const target=e.target;
    if((e.key==='Enter'||e.key===' ')&&target.matches('[role="button"]:not(button)')){ e.preventDefault(); target.click(); return; }
    const onboarding=document.getElementById('onboarding');
    // 여행 모드는 모달이 아니지만 화면 전체를 덮는다 — Tab이 가려진 뒤 화면으로 새지 않고, Esc로 닫힌다.
    const travel=document.getElementById('travel');
    const bg=!onboarding.hidden?onboarding:(topModal()||(travel&&travel.classList.contains('show')?travel:null));
    if(!bg){
      // ⋮·보기 설정 팝오버는 Esc로 닫고 연 자리(summary)로 돌아간다
      const pop=e.key==='Escape'&&document.querySelector(POPOVERS);
      if(pop){ e.preventDefault(); pop.open=false; pop.querySelector('summary')?.focus(); return; }
      // ☰ 메뉴도 Esc로 닫는다 — 닫으면 연 버튼으로 돌아간다
      const menu=document.getElementById('hdrMenu');
      if(e.key==='Escape'&&menu&&menu.classList.contains('open')){ e.preventDefault(); menu.classList.remove('open'); document.getElementById('moreBtn')?.focus(); }
      return;
    }
    if(bg===onboarding && e.key==='Escape'){ e.preventDefault(); dismissOnboarding(); return; }
    if(e.key==='Escape'&&bg.id!=='syncConflictBg'){
      // 닫기는 버튼만 찾는다 — '무료 취소' 체크박스(bkFreeCancel)도 id가 Cancel로 끝난다
      e.preventDefault(); const close=bg.querySelector('button[id$="Cancel"],button[id$="Close"]'); if(close) close.click(); else bg.classList.remove('show');
      if(bg===travel) document.getElementById('travelBtn')?.focus();
      return;
    }
    if(e.key!=='Tab') return;
    const items=Array.from(bg.querySelectorAll(focusable)).filter(el=>el.getClientRects().length && !el.closest('[hidden],[inert]') && !inClosedDetails(el)); if(!items.length){ e.preventDefault(); return; }
    const first=items[0],last=items[items.length-1], active=document.activeElement;
    // 처음 화면과, 제목(tabindex=-1)에서 시작한 창은 Tab이 첫 칸, Shift+Tab이 마지막 칸으로 간다.
    // ⚠️ 그 밖에는 브라우저 순서에 맡긴다 — 목록에 없는 칸(예: 접기 머리)에서 첫 칸으로 되돌리면 Tab이 거기서 멈춘다(2026-10-05)
    const fromTitle=!!active&&bg.contains(active)&&active.matches('[tabindex="-1"]');
    if((bg===onboarding&&!items.includes(active))||fromTitle){ e.preventDefault(); (e.shiftKey?last:first).focus(); return; }
    if(e.shiftKey&&document.activeElement===first){ e.preventDefault(); last.focus(); }
    else if(!e.shiftKey&&document.activeElement===last){ e.preventDefault(); first.focus(); }
  });
}
initAccessibility();

// ───────────────── PWA ─────────────────
// 오프라인 지도 캐시는 Google Maps 약관상 불가 — SW는 앱 셸 캐시만 담당
if('serviceWorker' in navigator){
  navigator.serviceWorker.register('sw.js').then(reg=>{
    let noticed=false;
    // 새 버전 설치 감지 → 자동 새로고침. 단, 편집 중(모달 열림)이면 입력 유실 방지로 수동 안내만.
    const applyUpdate=()=>{ if(noticed) return; noticed=true;
      // 편집/입력 중이면 자동 새로고침 대신 수동 안내(입력 유실 방지). 모달뿐 아니라
      // 지도 위치 지정(pickMode·모달 닫힘)·검색·가져오기 진행 중도 '작업 중'으로 본다.
      if(isBusyEditing()){ toast('새 버전이 있어요 — 탭해서 새로고침', '#2e5c6e', {label:'새로고침', fn:()=>location.reload()}); }
      else { toast('새 버전 적용 중…', '#2e5c6e'); setTimeout(()=>location.reload(), 900); }
    };
    if(reg.waiting && navigator.serviceWorker.controller) applyUpdate();   // 앱 열 때 이미 대기 중인 새 버전
    reg.addEventListener('updatefound',()=>{
      const nw=reg.installing; if(!nw) return;
      nw.addEventListener('statechange',()=>{
        if(nw.state==='installed' && navigator.serviceWorker.controller) applyUpdate();
      });
    });
    // PWA는 홈화면서 재개해도 페이지를 새로 안 열어 새 버전 확인을 안 함 → 포그라운드 복귀·주기적으로 직접 확인
    let lastChk=Date.now();
    const checkUpdate=()=>{ const now=Date.now(); if(now-lastChk<15000) return; lastChk=now; reg.update().catch(()=>{}); };
    document.addEventListener('visibilitychange',()=>{ if(document.visibilityState==='visible') checkUpdate(); });
    window.addEventListener('focus', checkUpdate);
    setInterval(checkUpdate, 20*60*1000);
  }).catch(()=>{});
}

// 시작 — 사이드바 등 DOM 먼저 렌더, 지도·초기 포커싱은 __gmapsReady에서
prunePrices();   // 삭제된 여행·예약의 가격 기록 정리
render();
setTimeout(()=>{ checkTripPrices().catch(()=>{}); }, 2500);   // 예약 시세 자동 확인 (신선하면 조회 생략)
if(firstVisit && !arrivedByLink) showOnboarding();   // 링크가 할 일을 들고 왔으면 그 일이 먼저다(arrivedByLink)
/**
 * 링크가 들고 온 일(받은 사본 보기·초대)을 끝내지 않고 닫았을 때, 처음 온 사람에게 미뤄 둔 처음 화면을 보여 준다.
 * 그 사람에게는 돌아갈 '내 여행'이 없다(있는 것은 샘플뿐) — 그대로 두면 설명 없이 샘플 위에 남는다(2026-10-03 검토).
 * @returns {boolean} 처음 화면을 띄웠으면 true
 */
function showDeferredOnboarding(){
  if(!firstVisit||!arrivedByLink) return false;
  let seen=false; try{ seen=!!localStorage.getItem(ONBOARD_KEY); }catch(_){}
  if(seen||!document.getElementById('onboarding').hidden) return false;
  showOnboarding(); return true;
}

// 모바일 편집기는 실제 보이는 영역 안에 둔다(Safari의 키보드·도구막대 포함).
(function(){
  const viewport=window.visualViewport; if(!viewport) return;
  const sync=()=>{
    document.documentElement.style.setProperty('--edit-viewport-height',`${viewport.height}px`);
    document.documentElement.style.setProperty('--edit-viewport-top',`${viewport.offsetTop}px`);
  };
  viewport.addEventListener('resize',sync); viewport.addEventListener('scroll',sync); sync();
})();
/** 오늘이 여행의 몇 번째 날인가(0부터) — 여행 중일 때만, 아니면 -1. 날짜 없는 여행은 판정할 수 없다 */
function todayDayIndex(){
  const p=travelPeriod();
  return p.phase==='DURING'? p.dayIndex : -1;
}
/** 일자 카드에 '＋ 쓴 돈 적기'를 둘 날인가 — 오늘과 지난 날만. 앞으로의 날·날짜 없는 여행은 ⋮ 메뉴가 연다 */
function dayAddCostShown(di){
  const iso=isoDateOf(di); if(!iso) return false;
  return iso<=travelClock().todayISO;
}
/**
 * 하단 '＋ 장소 추가'가 넣을 날(0부터) — 보는 날 → 고른 장소의 날 → 오늘 → 첫날.
 * 전에는 '전체 일정'을 보고 있으면 언제나 첫날이었다. 어느 날이든 장소 편집기의 일자 칸에서 바꿀 수 있다.
 */
function defaultAddDay(){
  if(activeDay) return activeDay-1;
  const picked=selectedRef? locateSpot(selectedRef) : null;
  if(picked) return picked.di;
  const t=todayDayIndex(); return t>=0? t : 0;
}
/** 쓴 돈을 적을 날(0부터) — 보는 날 → 오늘. 둘 다 없으면 -1(여행 전·전체 일정이라 어느 날인지 모른다) */
function defaultCostDay(){
  if(activeDay) return activeDay-1;
  return todayDayIndex();
}
/** 좁은 단추용 짧은 원화 — ₩70만 · ₩1.2억. 1만 원 아래는 그대로. (스크린리더에는 줄이지 않은 금액을 읽어 준다) @param {number} n */
function krwShort(n){
  const v=Math.abs(Math.round(+n||0));
  if(v>=1e8) return `₩${(Math.round(v/1e7)/10).toLocaleString('en-US')}억`;
  if(v>=1e4) return `₩${Math.round(v/1e4).toLocaleString('en-US')}만`;
  return `₩${fmtMoney(v)}`;
}
/** 하단 '비용' 단추가 지금 상태를 말한다 — 예산이 있으면 남은 예산(넘으면 초과), 없으면 지금까지의 합계, 아무것도 없으면 이름만 */
function mobileCostLabel(){
  const cb=tripCostBreakdown(), bs=tripBudgetStatus(trip(),cb.total,fxRates);
  if(bs) return bs.remainingKRW<0
    ? {text:`비용 · ${krwShort(bs.remainingKRW)} 초과`, aria:`비용, 예산보다 ₩${fmtMoney(-bs.remainingKRW)} 많아요`}
    : {text:`비용 · 남은 ${krwShort(bs.remainingKRW)}`, aria:`비용, 남은 예산 ₩${fmtMoney(bs.remainingKRW)}`};
  if(cb.total>0) return {text:`비용 · ${krwShort(cb.total)}`, aria:`비용, 전체 예상 ₩${fmtMoney(cb.total)}`};
  return {text:'비용', aria:'비용'};
}
function renderMobilePlanActions(){
  const t=trip(), current=document.getElementById('mobileCurrentDay');
  const cl=mobileCostLabel(), costBtn=document.getElementById('mobileCosts');
  if(costBtn.textContent!==cl.text) costBtn.textContent=cl.text;
  costBtn.setAttribute('aria-label',cl.aria);
  current.textContent=activeDay? `Day ${activeDay} · ${t.days[activeDay-1]?.title||dateOf(activeDay-1)} ⌄` : '전체 일정 ⌄';
  document.getElementById('mobilePrevDay').disabled=activeDay<=1;
  document.getElementById('mobileNextDay').disabled=activeDay>=t.days.length;
  document.getElementById('mobileAddSpot').hidden=readOnly();
}
function selectMobileDay(ad){ setDayScope(ad,()=>ad?fitDay(ad-1):fitAll()); }
document.getElementById('mobilePrevDay').onclick=()=>{ if(activeDay>1) selectMobileDay(activeDay-1); };
document.getElementById('mobileNextDay').onclick=()=>{ if(activeDay<trip().days.length) selectMobileDay(activeDay+1); };
document.getElementById('mobileCurrentDay').onclick=()=>{
  const dialog=document.getElementById('mobileDayDialog'), list=document.getElementById('mobileDayList');
  list.innerHTML=[{ad:0,label:'전체 일정'},...trip().days.map((d,i)=>({ad:i+1,label:`Day ${i+1} · ${d.title||dateOf(i)}`}))]
    .map(x=>`<button type="button" class="btn" data-ad="${x.ad}" aria-pressed="${x.ad===activeDay}">${esc(x.label)}</button>`).join('');
  list.querySelectorAll('button').forEach(b=>b.onclick=()=>{ dialog.close(); selectMobileDay(+b.dataset.ad); });
  dialog.showModal(); list.querySelector('[aria-pressed="true"]')?.focus();
};
document.getElementById('mobileDayClose').onclick=()=>document.getElementById('mobileDayDialog').close();
document.getElementById('mobileAddSpot').onclick=()=>{ openSpotModal(defaultAddDay(),-1); };
let costFilter='all', costReturn=null;
/** 웹도 서버와 같은 순수 계산을 쓴다. 원본 문서는 바꾸지 않고 환율·택시 추정만 기존 화면에서 가져온다. */
function costOverviewData(){
  const t=trip(), days=t.days.map((day,index)=>({index,title:day.title||'',date:isoDateOf(index),
    cost:dayCostSummary(t,index,{date:isoDateOf(index),rates:fxRates,taxi:dayTaxiCost(day,index),transportUnpriced:false,today:todayISO()})}));
  return {days,...tripCostSummary(t,days,fxRates,todayISO())};
}
function costOverviewRow(row){
  const line=row.line;   // 분류 이름은 편집기와 같은 COST_KIND 하나다(앱 CostCategory.label과 글자까지 같다)
  const icons={STAY:'⌂',RENT:'▣',FLIGHT:'✈',TRANSIT:'↗',FOOD:'◉',SHOPPING:'◇',TRANSPORT:'↗',TICKET:'▤',OTHER:'◇'};
  const kind=(COST_KIND[line.kind]||COST_KIND.OTHER).name, dates=[row.date,row.end].filter(Boolean).map(mdLabel).join('–');
  const amount=line.state==='FREE'?'무료':line.state==='UNKNOWN'||line.amount==null?'금액 미정':
    (CUR[line.currency]?.sym||'₩')+fmtMoney(line.amount,line.currency);
  const status=[line.payState==='PAID'?'결제 완료':line.payState==='RESERVED'?'결제 예정':'',
    row.reservation==='LINKED'?'예약 연결':row.reservation==='BOOKED'?'예약 완료':row.reservation==='INFO'?'예약 정보':'',
    row.amountSource==='PLACE'&&row.bookingId?'장소에 입력한 금액':''].filter(Boolean);
  const sub=line.state==='PARTIAL'?'일부 금액':line.basis==='PER_PERSON'?`1인 금액 · ${line.people}명`:'';
  const total=line.totalKRW!=null&&(line.currency!=='KRW'||line.basis==='PER_PERSON')?`<small>합계 ₩${fmtMoney(line.totalKRW)}</small>`:'';
  return `<button type="button" class="costOverviewItem" data-id="${escAttr(row.id)}" ${readOnly()&&line.source!=='TRANSPORT'?'disabled':''}>
    <span class="costItemIcon" aria-hidden="true">${icons[line.kind]||icons.OTHER}</span>
    <span class="costItemIdentity"><strong>${esc(line.title)}</strong><small>${esc([kind,dates].filter(Boolean).join(' · '))}</small>${status.length?`<small class="costItemStatus">${status.map(esc).join(' · ')}</small>`:''}</span>
    <span class="costItemAmount"><b>${esc(amount)}</b>${total}${sub?`<small class="costItemWarn">${esc(sub)}</small>`:''}${row.amountSource==='ESTIMATE'?'<small>추정</small>':''}</span></button>`;
}
function renderCostDialog(){
  const dialog=document.getElementById('mobileCostDialog'); if(!dialog.open) return;
  const body=document.getElementById('mobileCostBody'), scroll=body.scrollTop, data=costOverviewData();
  const budget=data.budget, paid=data.payTotals.PAID||0, due=data.payTotals.RESERVED||0, quickDay=defaultCostDay();
  const budgetText=budget?`${budget.remainingKRW<0?'예산보다':'남은 예산'} ₩${fmtMoney(Math.abs(budget.remainingKRW))}${budget.remainingKRW<0?' 많아요':''}`:'예산을 정하면 남은 금액을 볼 수 있어요';
  const rows=data.overview.items.filter(row=>costFilter==='all'||(costFilter==='reservations'?row.reservation!=='NONE':row.reservation==='NONE'));
  body.innerHTML=`<section class="costOverviewHero"><p>여행 전체 예상 비용</p><strong>₩${fmtMoney(data.totalKRW)}</strong>
    <div class="costBudget${budget?.remainingKRW<0?' over':''}">${esc(budgetText)}</div>
    ${budget?`<div class="costBudgetTrack"><span style="width:${Math.min(100,Math.max(0,100*budget.costKRW/Math.max(1,budget.totalKRW)))}%"></span></div><small>총예산 ${esc(costLabel(budget.amount,budget.currency))}</small>`:''}
    <div class="costPayPair"><div><span>✓ 결제 완료</span><b>₩${fmtMoney(paid)}</b></div><div><span>◷ 결제 예정</span><b>₩${fmtMoney(due)}</b></div></div>
    ${(data.payTotals.NONE||0)>0?`<small>${esc(PAY_STATE_LABEL.NONE)} ₩${fmtMoney(data.payTotals.NONE)}</small>`:''}
    ${data.overview.unknownCount?`<small class="costUnknown">금액 미정·일부 입력 ${data.overview.unknownCount}건</small>`:''}</section>
    ${readOnly()?'':`<div class="mobileCostActions">${quickDay>=0?`<button type="button" class="btn primary" id="mobileAddSpend">＋ 쓴 돈 적기 · Day ${quickDay+1}</button>`:'<p class="hint">쓴 돈은 여행이 시작되면 오늘 날짜로, 그 전에는 날을 고르면 바로 적을 수 있어요.</p>'}<button type="button" class="btn" id="mobileBudget">${tripBudgetOf(trip())?'예산 고치기':'예산 정하기'}</button></div>`}
    <nav class="costOverviewFilters" aria-label="비용 묶음">${[['all','전체'],['reservations','예약'],['other','그 외 비용']].map(([value,label])=>`<button type="button" data-filter="${value}" aria-pressed="${costFilter===value}">${label}</button>`).join('')}</nav>
    <div class="costListHead"><h3>비용 내역</h3><button type="button" class="btn" id="costByDay">날짜별 보기</button></div>
    <div class="costOverviewList">${rows.length?rows.map(costOverviewRow).join(''):`<div class="costEmptyState"><span aria-hidden="true">◇</span><strong>${costFilter==='reservations'?'예약 비용이 없어요':costFilter==='other'?'이 묶음에 비용이 없어요':'여행에 드는 돈을 한곳에'}</strong><p>${costFilter==='all'?'예약과 쓴 돈을 추가하면 여기에 모여요.':'전체에서 다른 비용도 볼 수 있어요.'}</p></div>`}</div>
    ${tripTaxiRef()>0?'<p class="costNote">자차 날의 택시 요금은 예상 비용에 넣지 않았어요.</p>':''}`;
  body.scrollTop=scroll;
  const spend=body.querySelector('#mobileAddSpend'), budgetButton=body.querySelector('#mobileBudget');
  if(spend) spend.onclick=()=>{ costReturn={filter:costFilter,scrollTop:body.scrollTop}; dialog.close(); openDayCostItem(quickDay,null); };
  if(budgetButton) budgetButton.onclick=()=>{
    dialog.close();
    document.getElementById('tripEditBtn').click();
    const input=document.getElementById('tripBudget'); input.focus(); input.scrollIntoView?.({block:'center'});
  };
  body.querySelectorAll('[data-filter]').forEach(button=>button.onclick=()=>{ costFilter=button.dataset.filter; renderCostDialog(); });
  body.querySelectorAll('.costOverviewItem').forEach(button=>button.onclick=()=>{
    const row=data.overview.items.find(item=>item.id===button.dataset.id); if(row) openCostRow(row);
  });
  body.querySelector('#costByDay').onclick=()=>{
    const list=body.querySelector('.costDayRows');
    if(list){ list.remove(); return; }
    const box=document.createElement('div'); box.className='costDayRows';
    box.innerHTML=data.days.map(day=>`<button type="button" data-day="${day.index}"><span>Day ${day.index+1} · ${esc(day.title||mdLabel(day.date)||'날짜 미정')}</span><b>₩${fmtMoney(day.cost.total)}</b></button>`).join('');
    box.querySelectorAll('button').forEach(button=>button.onclick=()=>{ dialog.close(); setDayScope(+button.dataset.day+1,()=>fitDay(+button.dataset.day)); });
    body.querySelector('.costListHead').after(box);
  };
}
function openCostDialog(restore){
  costFilter=restore?.filter||'all';
  const dialog=document.getElementById('mobileCostDialog');
  document.getElementById('costAddOptions').hidden=true;
  document.getElementById('costDaySelect').hidden=true;
  if(!dialog.open) dialog.showModal();
  renderCostDialog();
  document.getElementById('mobileCostBody').scrollTop=restore?.scrollTop||0;
}
function openCostRow(row){
  const line=row.line;
  if(readOnly()&&line.source!=='TRANSPORT') return;
  const body=document.getElementById('mobileCostBody');
  costReturn={filter:costFilter,scrollTop:body.scrollTop};
  document.getElementById('mobileCostDialog').close();
  if(line.source==='BOOKING'||line.source==='TRIP') openBookingModal(row.bookingId||line.key);
  else if(line.source==='SPOT'&&line.dayIndex!=null&&row.spotIndex!=null){
    openSpotModal(line.dayIndex,row.spotIndex);
    document.getElementById('spotCostBtn').click();
  }else if(line.source==='EXTRA'&&line.dayIndex!=null) openDayCostItem(line.dayIndex,line.key);
  else if(line.dayIndex!=null){ costReturn=null; setDayScope(line.dayIndex+1,()=>fitDay(line.dayIndex)); }
}
const costChildObserver=new MutationObserver(()=>{
  if(!costReturn) return;
  if(['bookingModalBg','spotModalBg'].some(id=>document.getElementById(id).classList.contains('show'))||document.getElementById('placeCostDialog').open) return;
  const restore=costReturn; costReturn=null; openCostDialog(restore);
});
['bookingModalBg','spotModalBg','placeCostDialog'].forEach(id=>costChildObserver.observe(document.getElementById(id),{attributes:true,attributeFilter:['class','open']}));
document.getElementById('mobileCosts').onclick=()=>openCostDialog();
document.getElementById('mobileCostClose').onclick=()=>document.getElementById('mobileCostDialog').close();
document.getElementById('mobileBookings').onclick=()=>{ document.getElementById('mobileCostDialog').close(); openBookingList(); };
document.getElementById('costAdd').onclick=()=>{ const options=document.getElementById('costAddOptions'); options.hidden=!options.hidden; };
document.getElementById('costAddBooking').onclick=()=>{
  costReturn={filter:costFilter,scrollTop:document.getElementById('mobileCostBody').scrollTop};
  document.getElementById('mobileCostDialog').close(); openBookingModal(null);
};
document.getElementById('costAddSpend').onclick=()=>{
  const pick=document.getElementById('costDaySelect'); pick.hidden=false;
  pick.innerHTML=trip().days.map((day,di)=>`<button type="button" class="btn" data-di="${di}">Day ${di+1} · ${esc(day.title||dateOf(di))}</button>`).join('');
  pick.querySelectorAll('button').forEach(button=>button.onclick=()=>{
    costReturn={filter:costFilter,scrollTop:document.getElementById('mobileCostBody').scrollTop};
    document.getElementById('mobileCostDialog').close(); openDayCostItem(+button.dataset.di,null);
  });
};

if(window.ResizeObserver){ new ResizeObserver(syncSheetTop).observe(document.getElementById('mobilePlanActions')); }

document.getElementById('placeCostDialog').addEventListener('cancel',e=>{
  const dialog=e.target, before=draftSnapshots.get(dialog);
  if(before!==editorSnapshot(dialog)&&!confirm('입력한 내용을 버릴까요? 저장하지 않은 변경이 사라져요.')) e.preventDefault();
});
document.getElementById('placeCostDialog').addEventListener('close',()=>draftSnapshots.delete(document.getElementById('placeCostDialog')));
