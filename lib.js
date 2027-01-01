// Trip Canvas — 순수 로직 (브라우저 전역 + Node 모듈 겸용, 유닛 테스트 대상)
// @ts-check
/** @typedef {{lat:number, lng:number}} LatLng */
(function(root){
  'use strict';

  /** 로컬 날짜 → YYYY-MM-DD (타임존 밀림 방지) @param {Date} d @returns {string} */
  function toISO(d){ return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; }

  /** 여행 중 → 예정(가까운 출발일) → 지난 여행(최근 출발일) → 날짜 미정. 원본은 보존한다.
   * @template {{start?:string, days?:unknown[]}} T
   * @param {T[]} trips @param {string} today @returns {T[]} */
  function sortTripsByCountdown(trips,today){
    const todayMs=Date.parse(today+'T00:00:00Z');
    const ranked=trips.map(trip=>{
      const start=trip.start||'', startMs=Date.parse(start+'T00:00:00Z');
      const valid=/^\d{4}-\d{2}-\d{2}$/.test(start)&&Number.isFinite(startMs);
      const offset=valid? Math.round((startMs-todayMs)/86400000):0;
      const live=valid&&offset<=0&&offset+Math.max(1,(trip.days||[]).length)>0;
      return {trip,group:!valid?3:live?0:offset>0?1:2,offset};
    });
    return ranked.sort((a,b)=>a.group-b.group||(a.group===1?a.offset-b.offset:b.offset-a.offset)).map(x=>x.trip);
  }

  /** 직선거리(하버사인, km) @param {LatLng} a @param {LatLng} b @returns {number} */
  function haversine(a,b){
    const R=6371, toRad=(/**@type {number}*/x)=>x*Math.PI/180;
    const dLat=toRad(b.lat-a.lat), dLng=toRad(b.lng-a.lng);
    const h=Math.sin(dLat/2)**2 + Math.cos(toRad(a.lat))*Math.cos(toRad(b.lat))*Math.sin(dLng/2)**2;
    return 2*R*Math.asin(Math.sqrt(h));
  }

  /** 구간 캐시 키 (좌표 4자리) @param {LatLng} a @param {LatLng} b @returns {string} */
  function legId(a,b){ return `${(+a.lat).toFixed(4)},${(+a.lng).toFixed(4)}>${(+b.lat).toFixed(4)},${(+b.lng).toFixed(4)}`; }
  /** @param {LatLng} a @param {LatLng} b @param {string=} mode @returns {string} */
  function legKey(a,b,mode){ return legId(a,b)+'#'+(mode||'car'); }

  const WALK_INSTEAD_MAX_M=2000, WALK_DETOUR=1.3, WALK_M_PER_MIN=75;
  /**
   * 자차의 가까운 구간에서 도보 대안을 제안한다. 선택하기 전에는 계산·지도에 적용하지 않는다.
   * ⚠️ **걷는 거리는 차 경로 거리가 아니다**(2026-10-03 UX 검토). 구시가의 일방통행을 도는 차 경로(1.4km)로
   * 직선 365m를 '걸어서 18분'이라 해 그 뒤 도착 시각이 전부 밀렸다. 도보 경로는 따로 묻지 않으므로
   * 직선거리 × 1.3(걷는 길의 굽이)과 차 경로 중 짧은 쪽을 걷는 거리로 쓴다(분속 75m = 시속 4.5km).
   * 웹의 구간 수단 선택 화면이 이 추정을 안내한다. 실제 도보 선택 후에는 도보 경로로 계산한다.
   * @param {string|null|undefined} mode 그 구간의 수단
   * @param {{m?:number|null, sec?:number|null}|null|undefined} route 조회된 차 경로(없으면 null)
   * @param {LatLng=} a @param {LatLng=} b 구간의 두 끝 — 모르면 차 경로 거리로 어림한다(예전 규칙)
   * @returns {{m:number, min:number}|null} 도보 제안의 추정 거리(m)·분, 제안할 수 없으면 null
   */
  function shortWalkOption(mode, route, a, b){
    if((mode||'car')!=='car' || !route || !route.sec) return null;
    const routeM=Math.max(0, +(route.m||0));
    if(!(routeM<WALK_INSTEAD_MAX_M)) return null;
    const straight=(a&&b)? haversine({lat:+a.lat,lng:+a.lng},{lat:+b.lat,lng:+b.lng})*1000*WALK_DETOUR : NaN;
    const m=isFinite(straight)? Math.min(routeM, straight) : routeM;
    return {m, min:m/WALK_M_PER_MIN};
  }

  /** p 주변 반경 r(m) 8방위 후보점 (도로 스냅) @param {LatLng} p @param {number} r @returns {LatLng[]} */
  function ringPts(p,r){
    const dLat=r/111320, dLng=r/(111320*Math.cos(p.lat*Math.PI/180));
    /** @type {LatLng[]} */
    const out=[];
    for(let k=0;k<8;k++){ const th=k*Math.PI/4; out.push({lat:p.lat+dLat*Math.sin(th), lng:p.lng+dLng*Math.cos(th)}); }
    return out;
  }

  /** HH:MM → 분 (형식 불일치 시 09:00) @param {string=} t @returns {number} */
  function parseHM(t){ const m=/^(\d{1,2}):(\d{2})$/.exec(t||''); return m? (+m[1])*60+(+m[2]) : 9*60; }
  /** 분 → HH:MM (24h 래핑) @param {number} min @returns {string} */
  function hm(min){ min=((Math.round(min)%1440)+1440)%1440; return `${String(Math.floor(min/60)).padStart(2,'0')}:${String(min%60).padStart(2,'0')}`; }
  /**
   * 사람이 친 시각 입력 → HH:MM 정규화. 숫자만 쳐도 받는다 ("930"→09:30, "1830"→18:30).
   * 범위를 벗어나면 빈 문자열 — 호출측이 "미지정"으로 다룬다.
   * @param {string|number=} v @returns {string}
   */
  function normHM(v){
    const s=String(v==null?'':v).trim(); let h,m;
    const c=/^(\d{1,2}):(\d{1,2})$/.exec(s);
    if(c){ h=+c[1]; m=+c[2]; }
    else{
      const d=s.replace(/\D/g,''); if(!d) return '';
      if(d.length<=2){ h=+d; m=0; }
      else if(d.length===3){ h=+d.slice(0,1); m=+d.slice(1); }
      else{ h=+d.slice(0,2); m=+d.slice(2,4); }
    }
    return (h>23||m>59)? '' : String(h).padStart(2,'0')+':'+String(m).padStart(2,'0');
  }

  /** 한국 영역 여부 @param {LatLng=} p @returns {boolean} */
  function inKorea(p){ return !!p && p.lat>=33 && p.lat<=39 && p.lng>=124.5 && p.lng<=132; }

  /** 카카오 장소 id는 숫자 문자열이다. extMapLink(링크)와 normalizeSpot(저장)이 같은 규칙을 본다 */
  const _KAKAO_ID_RE=/^\d{1,20}$/;

  /** 서술형 꼬리말 제거 ("감포 바다"→"감포", 괄호 제거) @param {string=} n @returns {string} */
  function simplifyName(n){
    return String(n||'').replace(/\([^)]*\)/g,'')
      .replace(/\s*(앞바다|바다|해변|해수욕장|일대|근처|주변|전경|야경|거리|풍경)\s*$/,'').trim();
  }

  // 통화 기호/접미사가 붙은 금액 하나 추출. 달러·유로·위안의 소수도 보존한다.
  /** @param {string=} str */
  function parseMoney(str){
    str=String(str||''); let m;
    /** @param {RegExpMatchArray} match @param {string} cur */
    const read=(match,cur)=>{
      const s=match[1], last=Math.max(s.lastIndexOf('.'),s.lastIndexOf(','));
      const decimal=last>=0 && s.length-last-1<=2;
      const whole=decimal?s.slice(0,last):s, fraction=decimal?s.slice(last+1):'';
      // 1,234.50 · 1.234,50 · 12,50를 읽되 깨진 표기를 일부만 금액으로 담지 않는다.
      if(!/^\d+$/.test(whole) && !/^\d{1,3}([.,])\d{3}(?:\1\d{3})*$/.test(whole)) return null;
      const cost=Number(whole.replace(/[.,]/g,'')+(decimal?'.'+fraction:''));
      if(!Number.isFinite(cost) || ((cur==='KRW'||cur==='JPY')&&!Number.isInteger(cost))) return null;
      return {cost,cur,raw:match[0]};
    };
    if(m=str.match(/[$＄]\s*(\d[\d.,]*\d|\d)/)) return read(m,'USD');
    if(m=str.match(/€\s*(\d[\d.,]*\d|\d)/)) return read(m,'EUR');
    if(m=str.match(/[¥￥]\s*(\d[\d.,]*\d|\d)/)) return read(m,'JPY');
    if(m=str.match(/元\s*(\d[\d.,]*\d|\d)/)) return read(m,'CNY');
    if(m=str.match(/₩\s*(\d[\d.,]*\d|\d)/)) return read(m,'KRW');
    if(m=str.match(/(\d[\d.,]*\d|\d)\s*(?:달러|불)/)) return read(m,'USD');
    if(m=str.match(/(\d[\d.,]*\d|\d)\s*유로/)) return read(m,'EUR');
    if(m=str.match(/(\d[\d.,]*\d|\d)\s*엔/)) return read(m,'JPY');
    if(m=str.match(/(\d[\d.,]*\d|\d)\s*(?:위안|元)/)) return read(m,'CNY');
    if(m=str.match(/(\d[\d.,]*\d|\d)\s*원/)) return read(m,'KRW');
    return null;
  }
  /** 붙여넣기 직접 형식 → 구조화 @param {string=} text @returns {{name:string,start:string,days:any[]}} */
  function parseDirect(text){
    /** @type {{name:string,start:string,days:any[]}} */
    const out={name:'',start:'',days:[]};
    /** @type {any} */
    let cur=null, lastCity='';
    String(text||'').split(/\r?\n/).forEach(raw=>{
      const line=raw.trim(); if(!line) return; let m;
      if(m=line.match(/^여행\s*이름\s*[:：]\s*(.+)$/)){ out.name=m[1].trim(); return; }
      if(m=line.match(/^시작일\s*[:：]\s*(.+)$/)){ out.start=m[1].trim(); return; }
      if(m=line.match(/^\[?\s*day\s*\d+\s*\]?\s*(.*)$/i)){ cur={title:m[1].trim(),drive:'',note:'',spots:[]}; out.days.push(cur); return; }
      if(line.startsWith('#')){ cur={title:line.slice(1).trim(),drive:'',note:'',spots:[]}; out.days.push(cur); return; }
      if(!cur){ cur={title:'',drive:'',note:'',spots:[]}; out.days.push(cur); }
      if(m=line.match(/^이동\s*[:：]\s*(.+)$/)){ cur.drive=m[1].trim(); return; }
      if(m=line.match(/^메모\s*[:：]\s*(.+)$/)){ cur.note=(cur.note?cur.note+'\n':'')+m[1].trim(); return; }
      if(m=line.match(/^[-•*·]\s*(.+)$/)){
        let body=m[1].trim(), opt=false, stay=false;
        if(/^\(선택\)/.test(body)){ opt=true; body=body.replace(/^\(선택\)\s*/,''); }
        if(/^\(숙소\)/.test(body)){ stay=true; body=body.replace(/^\(숙소\)\s*/,''); }
        // 도착 시각 @HH:MM
        let at; const atM=body.match(/@\s*(\d{1,2}:\d{2})/); if(atM){ at=atM[1]; body=body.replace(atM[0],''); }
        // 비용(통화 기호/접미사)
        const money=parseMoney(body); if(money) body=body.replace(money.raw,'');
        body=body.replace(/\s{2,}/g,' ').trim();
        const p=body.split('|').map(x=>x.trim());
        if(p[1]) lastCity=p[1];
        let lat=null,lng=null;
        if(p[3]){ const mm=p[3].match(/(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/); if(mm){ lat=+mm[1]; lng=+mm[2]; } }
        /** @type {any} */
        const spot={name:p[0]||'',city:p[1]||lastCity||out.name||'기타',desc:p[2]||'',opt,stay,lat,lng};
        if(at) spot.at=at;
        if(money){ spot.cost=money.cost; if(money.cur!=='KRW') spot.cur=money.cur; }
        cur.spots.push(spot);
        return;
      }
      cur.note=(cur.note?cur.note+'\n':'')+line;
    });
    return out;
  }

  /**
   * 외부 지도 링크 — 국내는 카카오맵(한국에서 실제 내비가 된다), 해외는 구글.
   * 두 앱이 같은 장소에 다른 링크를 주면 안 되므로 여기 한 곳에서 만든다.
   * 우선순위는 **신원 → 이름 → 좌표**다.
   * 1. `kakaoId`(국내에서 검색·POI 칩으로 고른 그 장소) — 카카오맵이 그 장소를 특정하므로 **바로 길찾기**로 연다.
   * 2. 이름 텍스트 — 지도가 자기 DB에서 상호로 찾는다. 같은 상호가 여러 도시에 있으므로
   *    도시를 앞에 붙인다(기본값 '기타'와 이름에 이미 든 도시는 뺀다).
   * 3. 좌표 — 이름조차 없을 때만.
   * ⚠️ **좌표를 그대로 찍지 않는다.** 유입 좌표는 자주 어긋나 있고(좌표 역추적·붙여넣기·수동 입력)
   * 그대로 찍으면 길 건너 빈 땅이 열려 "그 가게가 없다"가 된다.
   * @param {any} s @returns {{href:string,label:string}}
   */
  function extMapLink(s){
    const lat=+s.lat, lng=+s.lng;
    const name=String(s.name||'').trim(), city=String(s.city||'').trim();
    const q=(city&&city!=='기타'&&!name.includes(city))? `${city} ${name}` : name;
    if(!inKorea({lat,lng}))
      return {href: name? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`
                        : `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`,
              label:'Google 지도에서 보기 ↗'};
    // 카카오 장소 id를 아는 장소는 검색을 한 번 더 거칠 이유가 없다 — 그 장소로 바로 길찾기
    if(_KAKAO_ID_RE.test(String(s.kakaoId||'')))
      return {href:`https://map.kakao.com/link/to/${s.kakaoId}`, label:'카카오맵 길찾기 ↗'};
    return {href: name? `https://map.kakao.com/link/search/${encodeURIComponent(q)}`
                      : `https://map.kakao.com/link/map/${encodeURIComponent('위치')},${lat},${lng}`,
            label:'카카오맵에서 보기 ↗'};
  }

  /**
   * 붙여넣기 초안(직접 형식·AI 응답)의 days를 여행 스키마 모양으로 눕힌다.
   * validateTripPayload는 '모양이 틀리면 통째로 거절'하므로, 자유로운 입력(특히 AI 응답)을
   * 그대로 넘기면 초안 하나가 필드 하나 때문에 버려진다 — 여기서 먼저 아는 값만 남기고
   * 나머지는 기본값으로 눕힌 뒤 검증에 넘긴다.
   * 링크(`bookUrl`)와 카카오 장소 id(`kakaoId`)도 싣는다 — 미리보기가 '링크 1개'라고 보여 준 것을 여기서 조용히
   * 떨어뜨렸다(2026-10-03 UX 검토). http(s)가 아닌 주소는 검증이 초안 전체를 거절하므로 여기서 링크만 버린다.
   * @param {any} days @returns {any[]}
   */
  function normalizeDraftDays(days){
    const hhmm=(/**@type{any}*/v)=>/^\d{1,2}:\d{2}$/.test(String(v||''))?String(v):'';
    const posInt=(/**@type{any}*/v)=>{ const n=parseInt(v); return (v==null||isNaN(n)||n<0)?null:n; };
    const webUrl=(/**@type{any}*/v)=>{
      const s=typeof v==='string'? v.trim() : '';
      if(!s || s.length>2048) return undefined;
      try{ return /^https?:$/.test(new URL(s).protocol)? s : undefined; }catch(_){ return undefined; }
    };
    return (Array.isArray(days)?days:[]).map((/**@type{any}*/d)=>({
      title:(d&&d.title)||'', drive:(d&&d.drive)||'', note:(d&&d.note)||'',
      mode:_MODES.includes(d&&d.mode)?d.mode:'car', startAt:hhmm(d&&d.startAt)||'09:00',
      spots:((d&&d.spots)||[]).map((/**@type{any}*/s)=>({
        name:String((s&&s.name)||'').trim(), city:String((s&&s.city)||'기타').trim(), desc:(s&&s.desc)||'',
        opt:!!(s&&s.opt), stay:!!(s&&s.stay),
        legMode:_MODES.includes(s&&s.legMode)?s.legMode:undefined,
        at:hhmm(s&&s.at)||undefined, stayMin:(s&&s.stayMin)==null?null:posInt(s.stayMin),
        cost:(s&&s.cost)==null?null:posInt(s.cost),
        cur:['USD','EUR','JPY','CNY'].includes(s&&s.cur)?s.cur:undefined,
        bookAt:hhmm(s&&s.bookAt), bookUrl:webUrl(s&&s.bookUrl),
        kakaoId:(s&&typeof s.kakaoId==='string')? s.kakaoId : undefined,   // 모양 검사는 normalizeSpot이 한다
        lat:(s&&s.lat)==null?null:+s.lat, lng:(s&&s.lng)==null?null:+s.lng
      })).filter((/**@type{any}*/s)=>s.name)
    }));
  }

  /**
   * 모델 응답에서 JSON 본문만 떼어낸다 — 인사말·코드펜스가 앞뒤에 붙어 와도 읽히게.
   * 중괄호를 못 찾으면 원문 그대로 (호출측이 JSON.parse 실패로 다룬다).
   * @param {string=} text @returns {string}
   */
  function extractJson(text){
    const t=String(text||'').trim();
    const a=t.indexOf('{'), b=t.lastIndexOf('}');
    return (a>=0&&b>a)? t.slice(a,b+1) : t;
  }

  // 폴리라인 인코딩/디코딩 (Google 알고리즘, precision 5) — SDK 비의존, 구글 encodedPolyline과 호환
  /** @param {LatLng[]} points @returns {string} */
  function encodePolyline(points){
    const factor=1e5; let lat=0,lng=0,res='';
    const enc=(/**@type {number}*/v)=>{ v=v<0?~(v<<1):(v<<1); let s=''; while(v>=0x20){ s+=String.fromCharCode((0x20|(v&0x1f))+63); v>>>=5; } s+=String.fromCharCode(v+63); return s; };
    for(const p of points){ const la=Math.round(p.lat*factor), ln=Math.round(p.lng*factor); res+=enc(la-lat)+enc(ln-lng); lat=la; lng=ln; }
    return res;
  }
  /** @param {string=} str @returns {LatLng[]} */
  function decodePolyline(str){
    const factor=1e5; let i=0,lat=0,lng=0; /** @type {LatLng[]} */ const out=[]; str=str||'';
    while(i<str.length){
      let b,shift=0,result=0;
      do{ b=str.charCodeAt(i++)-63; result|=(b&0x1f)<<shift; shift+=5; }while(b>=0x20);
      lat+=(result&1)?~(result>>1):(result>>1);
      shift=0; result=0;
      do{ b=str.charCodeAt(i++)-63; result|=(b&0x1f)<<shift; shift+=5; }while(b>=0x20);
      lng+=(result&1)?~(result>>1):(result>>1);
      out.push({lat:lat/factor, lng:lng/factor});
    }
    return out;
  }

  // 동선 순서 최적화 — 직선거리 기준 nearest-neighbor + 2-opt.
  /** @param {LatLng[]} coords @param {{fixStart?:boolean,fixEnd?:boolean}=} opt @returns {number[]} 방문 순서 인덱스 */
  function optimizeRoute(coords, opt){
    opt=opt||{}; const n=coords.length;
    if(n<=2) return coords.map((_,i)=>i);
    const D=(/**@type {number}*/i,/**@type {number}*/j)=>haversine(coords[i],coords[j]);
    const fixStart=opt.fixStart!==false, fixEnd=!!opt.fixEnd;
    const startIdx=0, endIdx=fixEnd?n-1:-1;
    /** @type {number[]} */
    const pool=[]; for(let i=0;i<n;i++) if(i!==startIdx && i!==endIdx) pool.push(i);
    // nearest-neighbor (시작점에서 가장 가까운 순으로)
    const order=[startIdx]; let cur=startIdx;
    while(pool.length){
      let best=0,bd=Infinity;
      for(let k=0;k<pool.length;k++){ const d=D(cur,pool[k]); if(d<bd){bd=d;best=k;} }
      cur=pool.splice(best,1)[0]; order.push(cur);
    }
    if(endIdx>=0) order.push(endIdx);
    // 2-opt (고정 끝점 존중)
    const lo=fixStart?1:0, hi=fixEnd?order.length-2:order.length-1;
    let improved=true, guard=0;
    while(improved && guard++<200){
      improved=false;
      for(let i=lo;i<=hi;i++){
        for(let j=i+1;j<=hi;j++){
          const a=order[i-1], b=order[i], c=order[j], d=(j+1<order.length?order[j+1]:-1);
          const before=D(a,b)+(d>=0?D(c,d):0);
          const after=D(a,c)+(d>=0?D(b,d):0);
          if(after+1e-9<before){ let x=i,y=j; while(x<y){ const t=order[x];order[x]=order[y];order[y]=t;x++;y--; } improved=true; }
        }
      }
    }
    return order;
  }
  /** 경로 총 직선거리(km) @param {LatLng[]} coords @param {number[]=} order @returns {number} */
  function routeLength(coords, order){
    const ord=order||coords.map((_,i)=>i); let s=0;
    for(let k=1;k<ord.length;k++) s+=haversine(coords[ord[k-1]],coords[ord[k]]);
    return s;
  }

  /**
   * 동선 최적화 계획 — 문서를 바꾸지 않고 '어떤 순서가 되는지'만 낸다. 적용은 사용자가 미리보기를 보고 고른다.
   * 제자리에 두는 장소: 첫 장소 · 예약·입장 시각(bookAt) · 내가 정한 도착(at) · 숙소 · 좌표 없는 장소 · 분리 묶음(split)
   * · **마지막 장소가 공항·역·항구(교통)일 때 그 장소** — 그날 떠나는 곳이라 끝점이다.
   * 그 사이에 이어진 나머지 장소만 앞뒤 고정 장소를 끝점으로 묶어 이동거리 최소로 다시 놓는다.
   * 2026-10-02 전에는 좌표 있는 장소 전체를 섞고 좌표 없는 장소를 맨 뒤로 밀어, 예약 시각 순서가 깨진 뒤에야 토스트로 알렸다.
   * 2026-10-03 전에는 '동문시장 → 협재 → 제주국제공항'으로 끝나는 마지막 날에 공항을 가운데로 옮기자고 했다(직선거리만 보면 짧다).
   * @param {any[]} spots
   * @returns {{order:number[], changed:boolean, beforeKm:number, afterKm:number, fixed:number[]}} order[k] = 새 k번째 자리에 오는 원래 인덱스
   */
  function planRouteOptimization(spots){
    const list=Array.isArray(spots)? spots : [];
    const loc=(/**@type{any}*/s)=>!!s && s.lat!=null && s.lng!=null && s.lat!=='' && s.lng!=='' && isFinite(+s.lat) && isFinite(+s.lng);
    /** @param {any} s @returns {LatLng} */
    const pt=(s)=>({lat:+s.lat, lng:+s.lng});
    // '마지막'은 위치 있는 마지막 장소다 — 공항 뒤에 위치 없는 메모가 붙어도 공항이 그날 떠나는 곳이다
    let last=list.length-1; while(last>0 && !loc(list[last])) last--;
    const isFixed=(/**@type{any}*/s,/**@type{number}*/i)=>i===0 || !loc(s) || !!s.bookAt || !!s.at || !!s.stay || !!s.split
      || (i===last && (spotCatOf(s)||{}).id==='transport');
    const order=list.map((_,i)=>i);
    /** @type {number[]} */
    const fixed=[];
    list.forEach((s,i)=>{ if(isFixed(s,i)) fixed.push(i); });
    let i=0;
    while(i<list.length){
      if(isFixed(list[i],i)){ i++; continue; }
      let j=i; while(j<list.length && !isFixed(list[j],j)) j++;
      // [i, j) 가 움직일 수 있는 구간. 앞의 고정 장소(좌표가 있을 때)에서 출발하고, 뒤의 고정 장소가 있으면 거기서 끝난다.
      const prev=(i>0 && loc(list[i-1]))? i-1 : -1;
      const next=(j<list.length && loc(list[j]))? j : -1;
      const run=[]; for(let k=i;k<j;k++) run.push(k);
      if(run.length>=2){
        const idx=(prev>=0? [prev] : []).concat(run, next>=0? [next] : []);
        const ord=optimizeRoute(idx.map(k=>pt(list[k])), {fixStart:prev>=0, fixEnd:next>=0});
        const placed=ord.map(o=>idx[o]).filter(k=>k!==prev && k!==next);
        placed.forEach((k,n)=>{ order[i+n]=k; });
      }
      i=j;
    }
    const km=(/**@type{number[]}*/ord)=>{
      const pts=ord.filter(k=>loc(list[k])).map(k=>pt(list[k]));
      return routeLength(pts);
    };
    const beforeKm=km(list.map((_,k)=>k)), afterKm=km(order);
    // 거리가 사실상 같으면 바꾸지 않는다 — 순서를 흔들 이유가 없다
    const changed=order.some((k,n)=>k!==n) && afterKm < beforeKm-0.05;
    return {order:changed? order : list.map((_,k)=>k), changed, beforeKm, afterKm:changed? afterKm : beforeKm, fixed};
  }

  /**
   * 특정 요일·시각에 영업 중인지 판정.
   * @param {{d:number,o:number,c:number}[]|null|undefined} periods 영업 구간(d: 요일 0=일~6=토, o/c: 자정부터 분). d=-1은 상시영업(24/7)
   * @param {number} weekday 0=일~6=토
   * @param {number} min 0~1439
   * @returns {boolean|null} 영업 true / 닫힘 false / 정보없음 null
   */
  function isOpenAt(periods, weekday, min){
    if(!periods || !periods.length) return null;
    for(const p of periods){
      if(p.d===-1) return true;                                   // 24/7
      if(p.c>p.o){ if(p.d===weekday && min>=p.o && min<p.c) return true; }   // 같은 날 구간
      else {                                                     // 자정 넘김 (예: 22:00~02:00)
        if(p.d===weekday && min>=p.o) return true;
        if(p.d===(weekday+6)%7 && min<p.c) return true;          // 전날 개장분이 오늘 새벽까지
      }
    }
    return false;
  }

  /** 좌표 유효 여부 (lat/lng 유한값) @param {any} s @returns {boolean} */
  function hasCoord(s){ return !!s && s.lat!=null && s.lng!=null && isFinite(+s.lat) && isFinite(+s.lng); }

  /** IANA 시간대 문자열 유효성. @param {any} value @returns {boolean} */
  function validTimeZone(value){
    if(typeof value!=='string'||!value||value.length>64) return false;
    try{ new Intl.DateTimeFormat('en-US',{timeZone:value}).format(0); return true; }catch(_){ return false; }
  }

  // 도시·나라 이름 → IANA 시간대. 'Europe/Madrid'는 전문 용어라 '서울'·'파리'를 넣으면 거절당했다(2026-10-03 UX 검토).
  // 시간대가 여럿인 나라(미국·캐나다·호주·러시아…)는 넣지 않는다 — 고를 수 없는 것을 추측하지 않는다.
  /** @type {Record<string,string>} */
  const TZ_BY_PLACE=(()=>{
    /** @type {Record<string,string>} */ const out={};
    /** @type {Array<[string,string]>} */ const rows=[
      ['Asia/Seoul','서울 한국 대한민국 부산 제주 인천 경주 강릉 여수 전주 대구 광주 대전 속초 seoul korea busan jeju incheon'],
      ['Asia/Tokyo','도쿄 동경 오사카 교토 후쿠오카 삿포로 나고야 오키나와 나라 고베 요코하마 일본 tokyo osaka kyoto fukuoka sapporo nagoya okinawa japan'],
      ['Asia/Shanghai','베이징 북경 상하이 상해 칭다오 청도 시안 중국 beijing shanghai qingdao china'],
      ['Asia/Hong_Kong','홍콩 hongkong'], ['Asia/Macau','마카오 macau macao'],
      ['Asia/Taipei','타이베이 타이페이 대만 가오슝 taipei taiwan kaohsiung'],
      ['Asia/Bangkok','방콕 치앙마이 푸껫 푸켓 파타야 태국 bangkok chiangmai phuket pattaya thailand'],
      ['Asia/Ho_Chi_Minh','하노이 다낭 호치민 나트랑 냐짱 푸꾸옥 베트남 hanoi danang hochiminh nhatrang phuquoc vietnam'],
      ['Asia/Singapore','싱가포르 singapore'], ['Asia/Kuala_Lumpur','쿠알라룸푸르 코타키나발루 말레이시아 kualalumpur kotakinabalu malaysia'],
      ['Asia/Manila','마닐라 세부 보라카이 필리핀 manila cebu boracay philippines'],
      ['Asia/Makassar','발리 bali'], ['Asia/Dubai','두바이 아부다비 dubai abudhabi'],
      ['Europe/London','런던 영국 에든버러 london uk edinburgh'],
      ['Europe/Paris','파리 니스 리옹 프랑스 paris nice lyon france'],
      ['Europe/Madrid','마드리드 바르셀로나 세비야 그라나다 말라가 발렌시아 스페인 madrid barcelona sevilla seville granada malaga valencia spain'],
      ['Europe/Lisbon','리스본 포르투 포르투갈 lisbon porto portugal'],
      ['Europe/Rome','로마 밀라노 피렌체 베네치아 베니스 나폴리 이탈리아 rome milan florence venice naples italy'],
      ['Europe/Berlin','베를린 뮌헨 프랑크푸르트 독일 berlin munich frankfurt germany'],
      ['Europe/Amsterdam','암스테르담 네덜란드 amsterdam netherlands'], ['Europe/Brussels','브뤼셀 벨기에 brussels belgium'],
      ['Europe/Zurich','취리히 인터라켄 제네바 스위스 zurich interlaken geneva switzerland'],
      ['Europe/Vienna','비엔나 빈 잘츠부르크 오스트리아 vienna salzburg austria'],
      ['Europe/Prague','프라하 체코 prague czechia'], ['Europe/Budapest','부다페스트 헝가리 budapest hungary'],
      ['Europe/Athens','아테네 산토리니 그리스 athens santorini greece'], ['Europe/Istanbul','이스탄불 튀르키예 터키 istanbul turkey'],
      ['America/New_York','뉴욕 보스턴 워싱턴 newyork boston'], ['America/Los_Angeles','로스앤젤레스 엘에이 샌프란시스코 라스베이거스 시애틀 losangeles la sanfrancisco lasvegas seattle'],
      ['America/Chicago','시카고 chicago'], ['America/Vancouver','밴쿠버 vancouver'], ['America/Toronto','토론토 toronto'],
      ['Pacific/Honolulu','하와이 호놀룰루 hawaii honolulu'], ['Pacific/Guam','괌 guam'], ['Pacific/Saipan','사이판 saipan'],
      ['Australia/Sydney','시드니 sydney'], ['Australia/Melbourne','멜버른 melbourne'], ['Pacific/Auckland','오클랜드 뉴질랜드 auckland newzealand']
    ];
    rows.forEach(([tz,names])=>names.split(' ').forEach(n=>{ out[n]=tz; }));
    return out;
  })();

  /** 사람이 친 시간대를 IANA 이름으로 — 'europe/madrid'처럼 IANA면 정식 표기로, '서울'·'Paris'처럼 도시·나라 이름이면 표에서 찾는다.
   *  모르면 null이다(추측하지 않는다). @param {any} value @returns {string|null} */
  function resolveTimeZone(value){
    const raw=String(value==null?'':value).trim(); if(!raw) return null;
    if(raw.includes('/')||/^utc$/i.test(raw)){
      if(!validTimeZone(raw)) return null;
      try{ return new Intl.DateTimeFormat('en-US',{timeZone:raw}).resolvedOptions().timeZone; }catch(_){ return null; }
    }
    const key=raw.toLowerCase().replace(/[\s.·,-]+/g,'').replace(/(시|특별시|광역시)$/,'');
    return TZ_BY_PLACE[key]||TZ_BY_PLACE[raw.toLowerCase().replace(/[\s.·,-]+/g,'')]||null;
  }

  // 글(일자 제목·여행 이름)에서 낱말로 읽으면 다른 뜻이 되는 이름 — '빈 날'·'여러 나라'·'nice trip'
  const _TZ_WORD_SKIP=new Set(['빈','나라','la','nice','uk']);
  /** 글 하나가 가리키는 시간대들 — 통째로, 그다음 낱말마다('스페인 여행'·'파리여행'). @param {any} text @param {boolean} words @returns {string[]} */
  function _tzMentions(text, words){
    const whole=resolveTimeZone(text); if(whole) return [whole];
    if(!words) return [];
    /** @type {string[]} */ const out=[];
    String(text||'').split(/[\s,·/()\[\]~→-]+/).forEach((w)=>{
      const k=w.replace(/(여행|투어|일정|자유|일주|한달살기|살기)+$/,'');
      if(k.length<2 || _TZ_WORD_SKIP.has(k.toLowerCase())) return;
      const tz=resolveTimeZone(k); if(tz) out.push(tz);
    });
    return out;
  }
  /** 모은 시간대가 하나로 모이면 그것, 갈리거나 없으면 null — 추측하지 않는다. @param {string[]} list @returns {string|null} */
  function _oneTz(list){ const s=new Set(list); return s.size===1? /**@type {string}*/([...s][0]) : null; }

  /**
   * 정하지 않은 시간대를 일정에서 읽는다(2026-10-03 3차 UX 검토 — 해외 여행은 사람이 도시 이름을 넣기 전까지 '시간대 미설정'이었다).
   * 위치 있는 장소가 **전부 국내**면 Asia/Seoul. 아니면 그 날 장소의 도시 → 여행 전체 장소의 도시 → 그 날 제목 → 여행 이름 순으로,
   * 그 단계가 **한 시간대만** 가리킬 때 그 값이다. 갈리면 다음 단계로 가지 않고 null이다(파리·런던이 섞인 날을 고르지 않는다).
   * 저장하지 않는다 — 사람이 정한 값(`day.timeZone`·`trip.timeZone`)이 언제나 이긴다(`effectiveTimeZone`).
   * @param {any} trip @returns {(string|null)[]} 날마다
   */
  function inferTimeZones(trip){
    const days=(trip&&Array.isArray(trip.days))? trip.days : [];
    let located=0, abroad=false;
    days.forEach((/**@type{any}*/d)=>(d&&d.spots||[]).forEach((/**@type{any}*/s)=>{
      if(!hasCoord(s)) return; located++; if(!inKorea({lat:+s.lat,lng:+s.lng})) abroad=true;
    }));
    if(located && !abroad) return days.map(()=>'Asia/Seoul');
    const cityTz=(/**@type{any}*/d)=>(d&&d.spots||[]).filter((/**@type{any}*/s)=>s&&s.city).flatMap((/**@type{any}*/s)=>_tzMentions(s.city,false));
    const all=days.flatMap(cityTz);
    const tripWide=all.length? _oneTz(all) : _oneTz(_tzMentions(trip&&trip.name, true));
    return days.map((/**@type{any}*/d)=>{
      const own=cityTz(d);
      if(own.length) return _oneTz(own);
      if(all.length) return tripWide;
      const titled=_tzMentions(d&&d.title, true);
      return titled.length? _oneTz(titled) : tripWide;
    });
  }
  /**
   * 그 날 계산에 쓰는 시간대 — 그 날에 정한 것 → 여행에 정한 것 → 일정에서 읽은 것(`inferTimeZones`). 없으면 ''.
   * 웹(`dayTimeZone`)·서버(하루치·여행지 시계·경로 조회)가 같은 규칙을 쓴다 — 전에는 서버가 국내 기본값도 몰랐다.
   * @param {any} trip @param {number} di @param {(string|null)[]=} inferred 미리 계산해 둔 `inferTimeZones` @returns {{timeZone:string, inferred:boolean}}
   */
  function effectiveTimeZone(trip, di, inferred){
    const day=trip&&trip.days&&trip.days[di];
    const set=(day&&day.timeZone)||(trip&&trip.timeZone)||'';
    if(set) return {timeZone:String(set), inferred:false};
    const guess=(inferred||inferTimeZones(trip))[di];
    return guess? {timeZone:guess, inferred:true} : {timeZone:'', inferred:false};
  }

  /**
   * 여행지 시계 — 그 시간대의 오늘 날짜와 자정 기준 분. 시간대가 없거나 틀리면 null이고, 그때 호출부는 기기 시계를 쓴다.
   * 서버(`resolveClock`)와 같은 출처(첫 날의 시간대 → 여행 시간대)를 쓰면 '여행 중' 판정과 시각이 앱과 같아진다.
   * 기기를 한국 시간에 둔 채 스페인을 보면 날짜가 하루 갈릴 수 있다(2026-10-02 UX 검토).
   * @param {number} ms @param {any} timeZone @returns {{todayISO:string, nowMin:number}|null}
   */
  function zonedClock(ms, timeZone){
    if(!validTimeZone(timeZone) || !isFinite(ms)) return null;
    const p=_zonedParts(ms, timeZone);
    const pad=(/**@type{number}*/n)=>String(n).padStart(2,'0');
    return {todayISO:`${p.year}-${pad(p.month)}-${pad(p.day)}`, nowMin:p.hour*60+p.minute};
  }

  /** @param {number} ms @param {string} timeZone @returns {{year:number,month:number,day:number,hour:number,minute:number}} */
  function _zonedParts(ms,timeZone){
    const parts=new Intl.DateTimeFormat('en-CA',{timeZone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date(ms));
    /** @type {any} */ const out={};
    parts.forEach(p=>{ if(p.type!=='literal') out[p.type]=+p.value; });
    return {year:out.year,month:out.month,day:out.day,hour:out.hour,minute:out.minute};
  }

  /**
   * 여행지의 현지 날짜 + 자정부터 분을 IANA 시간대 기준 UTC ISO로 변환한다. DST gap(존재하지 않는 현지시각)은 null.
   * minutes가 1440을 넘으면 다음 날짜로 넘겨 자정 이후 일정도 보존한다.
   * 소수 분은 **먼저** 반올림한다 — 날짜를 반올림 전 값으로 정하면 1439.6분이 다음 날이 아니라 그 날 00:00이 된다.
   * @param {string} isoDate @param {number} minutes @param {string} timeZone @returns {string|null}
   */
  function zonedMinutesToISOString(isoDate,minutes,timeZone){
    const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate||'');
    if(!m||!isFinite(minutes)||!validTimeZone(timeZone)) return null;
    minutes=Math.round(minutes);
    const base=new Date(Date.UTC(+m[1],+m[2]-1,+m[3]+Math.floor(minutes/1440)));
    if(base.getUTCFullYear()<1000) return null;
    const minute=((minutes%1440)+1440)%1440;
    const desired=Date.UTC(base.getUTCFullYear(),base.getUTCMonth(),base.getUTCDate(),Math.floor(minute/60),minute%60);
    let guess=desired;
    for(let i=0;i<4;i++){
      const p=_zonedParts(guess,timeZone);
      const shown=Date.UTC(p.year,p.month-1,p.day,p.hour,p.minute);
      const delta=desired-shown;
      guess+=delta;
      if(delta===0) break;
    }
    const final=_zonedParts(guess,timeZone);
    if(Date.UTC(final.year,final.month-1,final.day,final.hour,final.minute)!==desired) return null;
    return new Date(guess).toISOString().replace(/\.000Z$/,'Z');
  }

  /**
   * 일자 간 출발 기준점(단일 진실). 등록된 숙소(s.stay)가 있으면 마지막 숙소, 없으면 마지막 위치 장소.
   * 숙소 뒤에 다른 일정이 있어도 숙소를 우선한다. 좌표 있는 장소가 없으면 null.
   * 지도 일자 간 점선·재생·사이드바 이월·일자 간 거리·타임라인이 모두 이 결과를 공유한다.
   * @param {{spots?: any[]}} day
   * @returns {any}
   */
  function dayAnchor(day){
    const loc=((day&&day.spots)||[]).filter(hasCoord);
    return loc.filter((/**@type{any}*/s)=>s.stay).pop() || loc[loc.length-1] || null;
  }

  // ── 하루가 언제 끝나는가 — 웹·서버가 함께 쓰는 순수 계산 ────────────────────────
  //
  // ⚠️ **여기서 이동시간을 조회하지 않는다.** 도착 예정과 숙소 복귀 이동은 호출부가 구해서 넣는다 —
  // 웹은 브라우저 구간 캐시를, 서버는 자기 캐시를 본다. 여기서 조회하면 규칙이 두 벌이 된다.
  // 출발 날짜·시각·시간대 처리도 호출부의 몫이다.

  /**
   * 그 장소에 머무는 시간(분). **정하지 않았으면 머무르지 않는다(0분).**
   *
   * ⚠️ 2026-09-06 이전에는 1시간을 먹었다. 이 규칙이 여러 곳에 손으로 적혀 있어 한 곳만 옛 값으로
   * 남는 사고가 났으므로(`next` 경로 조회가 60분을 쓰고 있었다) **판정은 여기 하나뿐이다.**
   * ⚠️ `stayMin`이 0인 것과 정하지 않은 것은 계산 결과가 같아도 **다른 상태**다 — 화면은 둘을 구분해 말한다.
   * ⚠️ 제안이 예상하는 소요(`adaptive.js`의 `suggestStayMin`)는 이것과 다른 값이다. 섞지 말 것.
   * @param {{stayMin?: number|string|null}|null|undefined} spot
   * @returns {number}
   */
  function stayMinutesOf(spot){
    return (spot && spot.stayMin!=null) ? +spot.stayMin : 0;
  }

  /**
   * 그 장소의 **활동이 시작되는 시각**(분). 예약·입장 시각이 도착보다 뒤면 그때까지 기다린다.
   * 도착이 더 늦으면(지각) 예약 시각을 쓰지 않는다 — 이미 늦은 것을 당겨 적지 않는다.
   * @param {{bookAt?: string|null}|null|undefined} spot
   * @param {number} eta 그 장소의 도착 예정(분)
   * @returns {number}
   */
  function activityStartMinute(spot, eta){
    return (spot && spot.bookAt) ? Math.max(eta, parseHM(spot.bookAt)) : eta;
  }

  /**
   * 하루가 몇 시에 끝나는가(분). 마지막 장소의 **활동 시작 + 체류**에 숙소 복귀 이동을 더한다.
   *
   * 숙소 복귀까지 넣어야 '하루가 몇 시에 끝나는지'가 맞는다 — 복귀는 데이터에 없는 합성 구간이라
   * 호출부가 있을 때만 분을 넘긴다(마지막 날에는 복귀가 붙지 않는다).
   * @param {{bookAt?: string|null, stayMin?: number|string|null}|null|undefined} lastSpot 그 날 마지막 장소
   * @param {number} lastEta 그 장소의 도착 예정(분)
   * @param {number|null} [backMinutes] 숙소 복귀 이동(분). 없으면 더하지 않는다
   * @returns {number}
   */
  function dayEndMinutes(lastSpot, lastEta, backMinutes){
    const end = activityStartMinute(lastSpot, lastEta) + stayMinutesOf(lastSpot);
    return backMinutes!=null ? end + backMinutes : end;
  }

  /**
   * 다음 구간이 **출발하는 시각**(분). 직전 장소의 도착 + 예약 대기 + 체류.
   * 대중교통 경로를 물을 때의 출발 시각이 이 값이다 — 웹과 서버가 같은 시각을 물어야
   * 같은 경로를 받는다.
   * @param {{stayMin?: number|string|null}|null|undefined} prevSpot 직전 장소
   * @param {{eta:number, wait?:number}|null|undefined} prevState 직전 장소의 타임라인 상태
   * @returns {number}
   */
  function departMinuteAfter(prevSpot, prevState){
    const eta = prevState ? prevState.eta : 0;
    const wait = (prevState && prevState.wait) || 0;
    return eta + wait + stayMinutesOf(prevSpot);
  }

  /**
   * 일자 타임라인(도착 예상시각). startAnchor가 주어지면 그 위치에서 출발해 첫 번째 '유효(좌표 있는)' 장소까지
   * 이동시간을 먼저 더한다(예: 전날 숙소→오늘 첫 장소). 좌표 없는 장소는 이동 구간 계산에서 제외한다.
   * spot.at(고정 도착시각)이 있으면 그 시각으로 고정하고, 이동상 자연 도착보다 이르면 conflict.
   * spot.bookAt(예약)이 도착보다 뒤면 그때까지 대기 후 활동 → 다음 출발 기준은 max(도착,예약)+체류.
   * @param {{startAt?: string, spots?: any[]}} day
    * @param {{legMin:(a:any,b:any,context?:{depart:number})=>number, startAnchor?: any}} opts legMin=두 지점 간 이동시간(분)
   * @returns {{eta:number, fixed:boolean, conflict:boolean}[]}
   */
  function computeTimeline(day, opts){
    return computeDayJourney(day, opts).timeline;
  }

  /**
   * 타임라인이 실제로 지난 구간과 마지막 상태. 분리 일정도 지도·종료 합계가 같은 가지를 따른다.
   * @param {{startAt?: string, spots?: any[]}} day
   * endAnchor가 있으면 모든 가지가 그곳에 돌아오는 구간도 만든다. returning 구간에는 예약·체류를 다시 적용하지 않는다.
   * @param {{legMin:(a:any,b:any,context?:{depart:number,returning?:boolean})=>number, startAnchor?: any,endAnchor?:any}} opts
   * @returns {{timeline:any[],legs:{from:any,to:any,spotIndex:number,depart:number,returning?:boolean}[],endMinutes:number,lastLocation:any}}
   */
  function computeDayJourney(day, opts){
    const legMin=opts.legMin;
    /** @type {{from:any,to:any,spotIndex:number,depart:number,returning?:boolean}[]} */ const legs=[];
    /** @type {any[]} */ const spots=((day&&day.spots)||[]);
    let clock=parseHM(day&&day.startAt);
    /** @type {any} */
    let prev = (opts.startAnchor && hasCoord(opts.startAnchor)) ? opts.startAnchor : null;

    /**
     * 장소 하나를 (시계, 직전 위치) 상태에서 계산하고 다음 상태를 함께 돌려준다.
     * 순차 구간과 분리 구간이 **같은 규칙**을 쓰게 하려고 한 곳에 모았다.
     * @param {any} s @param {number} at @param {any} from @param {number} spotIndex @param {boolean} returning
     */
    function step(s, at, from, spotIndex, returning=false){
      let c=at;
      if(hasCoord(s) && from && (!returning || +from.lat!==+s.lat || +from.lng!==+s.lng)){
        legs.push({from,to:s,spotIndex,depart:c,...(returning?{returning:true}:{})});
        c+=legMin(from,s,{depart:c,...(returning?{returning:true}:{})});
      }
      const natural=c;
      let eta=natural, conflict=false;
      if(!returning && s.at){ eta=parseHM(s.at); conflict = eta < natural-0.5; }   // 고정 시각인데 이동상 도착이 더 늦으면 충돌
      const depart = returning ? eta : activityStartMinute(s, eta);
      return {
        // natural=이동상 자연 도착(고정 전), wait=예약 시각까지 기다리는 시간 → UI가 이유를 설명할 수 있게
        state:{eta, fixed:!returning&&!!s.at, conflict, natural, wait:Math.max(0, depart-eta)},
        clock: depart + (returning ? 0 : stayMinutesOf(s)),   // 안 정했으면 머무르지 않는다(2026-09-06)
        prev: hasCoord(s)? s : from
      };
    }

    /** 각 가지의 도착을 계산하고 가장 늦은 구간을 대표(마지막)로 둔다.
     * @param {any} s @param {{clock:number,prev:any}[]} origins @param {number} spotIndex @param {boolean} returning */
    function arrive(s, origins, spotIndex, returning=false){
      const firstLeg=legs.length;
      const arrivals=origins.map(b=>step(s,b.clock,b.prev,spotIndex,returning));
      let latest=0;
      for(let j=1;j<arrivals.length;j++) if(arrivals[j].state.natural>arrivals[latest].state.natural) latest=j;
      const selected=legs.findIndex((leg,j)=>j>=firstLeg && leg.from===origins[latest].prev);
      if(selected>=0) legs.push(legs.splice(selected,1)[0]);
      return {current:arrivals[latest],branches:arrivals.map(r=>({clock:r.clock,prev:r.prev}))};
    }

    /** @type {any[]} */ const out=new Array(spots.length);
    /** @type {{clock:number,prev:any}[]|null} */ let joining=null;
    let i=0;
    while(i<spots.length){
      const key=spots[i] && spots[i].split;
      if(!key){                                   // 평소의 하루 — 분리가 없으면 예전과 완전히 같다
        let r;
        if(joining){
          // 합류점까지 각 가지가 이동한다. 끝난 시각뿐 아니라 합류점에 도착하는 시각을 비교한다.
          const arrival=arrive(spots[i],joining,i);
          r=arrival.current;
          // 좌표 없는 메모는 합류 위치가 아니다. 각 가지의 위치·시각을 다음 실제 장소까지 보존한다.
          joining=hasCoord(spots[i])?null:arrival.branches;
        }else r=step(spots[i], clock, prev, i);
        out[i]=r.state; clock=r.clock; prev=r.prev; i++;
        continue;
      }
      // 분리 구간(§25): 같은 키가 이어지는 동안이 한 묶음이고, 그 안에서 **참여자가 같은 장소들이 한 가지**다.
      // 가지는 전부 같은 출발점에서 시작한다 — 나란히 일어나는 일이라 서로의 시간을 밀지 않는다.
      let end=i; while(end<spots.length && spots[end] && spots[end].split===key) end++;
      const entryClock=clock, entryPrev=prev;
      /** @type {Map<string,{clock:number,prev:any}>} */ const branches=new Map();
      for(let j=i;j<end;j++){
        const bk=whoKey(spots[j]);
        const b=branches.get(bk) || {clock:entryClock, prev:entryPrev};
        const r=step(spots[j], b.clock, b.prev, j);
        out[j]=r.state;
        branches.set(bk, {clock:r.clock, prev:r.prev});
      }
      // 묶음 다음은 **가장 늦게 끝나는 가지**를 따른다 — 다 모여야 합류할 수 있다(§27).
      /** @type {{clock:number,prev:any}|null} */ let latest=null;
      for(const b of branches.values()) if(!latest || b.clock>latest.clock) latest=b;
      if(latest){ clock=latest.clock; prev=latest.prev; }
      joining=Array.from(branches.values());
      i=end;
    }
    if(spots.length && hasCoord(opts.endAnchor)){
      const arrival=arrive(opts.endAnchor,joining||[{clock,prev}],-1,true).current;
      clock=arrival.clock; prev=arrival.prev;
    }
    return {timeline:out,legs,endMinutes:clock,lastLocation:prev};
  }

  /**
   * 참여자 집합의 안정 키. 순서가 달라도 같은 사람들이면 같은 가지다.
   * 비었으면 '*' — 모든 여행자(§26).
   * @param {any} s @returns {string}
   */
  function whoKey(s){
    const w=(s && Array.isArray(s.who))? s.who : null;
    return (w && w.length)? w.slice().sort().join(',') : '*';
  }

  /**
   * 하루를 순차 구간과 분리 구간으로 나눈다. **타임라인과 화면이 같은 함수로 갈라야** 시각과 그림이 어긋나지 않는다.
   * 분리 구간의 가지는 참여자로 갈리고, 각 가지는 장소 인덱스 목록을 갖는다(원래 순서 유지).
   * @param {any} day
   * @returns {Array<{split:string|null, from:number, to:number, branches:Array<{key:string, who:string[], idx:number[]}>}>}
   */
  function splitSegments(day){
    /** @type {any[]} */ const spots=((day&&day.spots)||[]);
    /** @type {Array<{split:string|null, from:number, to:number, branches:Array<{key:string, who:string[], idx:number[]}>}>} */ const out=[];
    let i=0;
    while(i<spots.length){
      const key=spots[i] && spots[i].split;
      if(!key){ out.push({split:null, from:i, to:i+1, branches:[{key:whoKey(spots[i]), who:(spots[i]&&spots[i].who)||[], idx:[i]}]}); i++; continue; }
      let end=i; while(end<spots.length && spots[end] && spots[end].split===key) end++;
      /** @type {Map<string,{key:string, who:string[], idx:number[]}>} */ const branches=new Map();
      for(let j=i;j<end;j++){
        const bk=whoKey(spots[j]);
        /** @type {{key:string, who:string[], idx:number[]}} */
        const b=branches.get(bk) || {key:bk, who:(spots[j].who||[]).slice(), idx:/** @type {number[]} */([])};
        b.idx.push(j); branches.set(bk, b);
      }
      out.push({split:key, from:i, to:end, branches:[...branches.values()]});
      i=end;
    }
    return out;
  }

  /**
   * 도착시각 순으로 그 날 장소를 정렬한다(제자리 변경). 고정 시각(at) 장소는 그 시각으로 옮기고,
   * 자동 시각 장소는 '직전 고정 시각'에 묶여 원래 상대순서를 지킨다(자동끼리 뒤섞이지 않게).
   * 안정 정렬 — 같은 기준 시각이면 원래 순서 유지. 순서가 실제로 바뀌었으면 true.
   * @param {any} day @returns {boolean}
   */
  function sortDayByTime(day){
    /** @type {any[]} */ const spots=(day&&day.spots)||[];
    const before=spots.slice();
    let anchor=parseHM(day&&day.startAt);
    /** @type {number[]} */ const key=spots.map(s=>{ if(s&&s.at) anchor=parseHM(s.at); return anchor; });
    /** @type {number[]} */ const order=spots.map((_,i)=>i).sort((a,b)=> (key[a]-key[b]) || (a-b));
    day.spots=order.map(i=>spots[i]);
    return before.some((s,i)=>s!==day.spots[i]);
  }

  /** 숙소 연박 수 (미지정=1박, 상한은 여행 기간 상한 `TC_LIMITS.days`). Day D 체크인 + N박이면 D+1..D+N 아침의 출발점이 그 숙소.
   * ⚠️ 상한을 따로 두지 않는다 — 60이었을 때 90일 여행의 75박 숙소가 저장할 때마다 60박으로 잘렸다(2026-10-02).
   * @param {any} s @returns {number} */
  function stayNights(s){ const n=Math.round(+((s&&s.nights)||1)); return (isFinite(n)&&n>=1)? Math.min(n,TC_LIMITS.days) : 1; }
  /**
   * 날짜별 숙박 표시. 동선의 출발 앵커와 달리 체크아웃 뒤에는 숙박을 이월하지 않는다.
   * 예약 연결은 bookingId만 믿는다. 같은 이름의 다른 예약·일행의 숙소를 합치지 않는다.
   * @param {any} trip @param {number} di
   * @returns {{id:string,name:string,state:'CHECK_IN'|'STAY'|'CHECK_OUT'|'CONFLICT',night:number|null,nights:number|null}[]}
   */
  function dayLodgings(trip, di){
    const days=Array.isArray(trip&&trip.days)?trip.days:[];
    if(!Number.isInteger(di)||di<0||di>=days.length) return [];
    const dateNum=(/** @type {any} */ value)=>{
      const n=_dayNum(value);
      return n!==null&&new Date(n*86400000).toISOString().slice(0,10)===value?n:null;
    };
    const origin=dateNum(trip.start);
    /** @type {{spot:any,index:number,key:string}[]} */ const stays=[];
    days.forEach((/** @type {any} */ day,/** @type {number} */ index)=>{
      (Array.isArray(day&&day.spots)?day.spots:[]).forEach((/** @type {any} */ spot,/** @type {number} */ si)=>{
        if(spot&&spot.stay&&spot.status!=='CANCELLED'&&spot.status!=='SKIPPED') stays.push({spot,index,key:`spot:${index}:${si}`});
      });
    });
    /** @type {ReturnType<typeof dayLodgings>} */ const result=[];
    /** @param {string} id @param {string} name @param {number} start @param {number} nights @param {{start:number,nights:number}|null} alternate */
    const add=(id,name,start,nights,alternate=null)=>{
      const within=(/** @type {number} */ from,/** @type {number} */ count)=>di>=from&&di<=from+count;
      if(!within(start,nights)&&!(alternate&&within(alternate.start,alternate.nights))) return;
      const conflict=alternate!==null;
      result.push({id,name:name||'숙소',state:conflict?'CONFLICT':di===start+nights?'CHECK_OUT':di===start?'CHECK_IN':'STAY',
        night:conflict||di===start+nights?null:di-start+1,nights:conflict?null:nights});
    };
    const used=new Set();
    for(const booking of Array.isArray(trip.bookings)?trip.bookings:[]){
      if(!booking||booking.type!=='hotel') continue;
      const linked=stays.filter(s=>s.spot.bookingId&&s.spot.bookingId===booking.id);
      const first=linked[0];
      const start=dateNum(booking.start), end=dateNum(booking.end);
      if(start===null||end===null||end<=start||(!first&&origin===null)) continue;
      const from=origin===null?first.index:start-origin;
      const nights=end-start;
      linked.forEach(s=>used.add(s.key));
      // 박 수는 예약이 정한다(`lodgingNights`) — 장소에 남은 옛 `nights`와 다르다고 충돌로 보지 않는다. 날이 다를 때만 충돌이다
      const differs=first&&first.index!==from;
      add(`booking:${booking.id}`,first?.spot.name||booking.title,from,nights,
        differs?{start:first.index,nights:stayNights(first.spot)}:null);
    }
    for(const stay of stays){
      if(!used.has(stay.key)) add(stay.key,stay.spot.name,stay.index,stayNights(stay.spot));
    }
    return result.sort((a,b)=>(a.state==='CHECK_OUT'?0:1)-(b.state==='CHECK_OUT'?0:1));
  }

  /**
   * di일이 '이월받는' 출발 앵커. 정책(days[di].startPolicy)이 'none'이면 이월 없음(null).
   * 그 외에는 (1) 연박 범위가 di를 덮는 가장 가까운 숙소 → (2) 없으면 직전(빈 일자는 건너뜀)
   * 유효 일자의 dayAnchor(마지막 숙소→없으면 마지막 위치).
   * 지도 일자 간 점선·재생·사이드바·타임라인·여행 모드가 이 한 결과를 공유한다.
   * @param {any[]} days
   * @param {number} di
   * @param {any[]} [bookings] nights 미지정 숙소의 연결된 호텔 예약 기간
   * @returns {any}
   */
  function dayStartAnchor(days, di, bookings){
    if(!days || !days[di] || days[di].startPolicy==='none') return null;
    // 1) di 아침에 '아직 묵고 있는' 숙소 — 가까운 날부터 거슬러, 연박 범위가 di를 덮는 첫 숙소
    for(let k=di-1;k>=0;k--){
      const L=((days[k]&&days[k].spots)||[]).filter(hasCoord).filter((/**@type{any}*/s)=>s.stay).pop();
      if(L && k+lodgingNights(L,bookings)>=di) return L;
    }
    // 2) 유효한 숙소가 없으면 기존대로 직전(빈 일자 건너뜀) 유효 일자의 마지막 위치
    for(let k=di-1;k>=0;k--){ const a=dayAnchor(days[k]); if(a) return a; }
    return null;
  }

  /**
   * 근거리 구간에 쓸 수 있는 수단으로 보정. 비행기·기차는 도시 간 수단이라
   * 숙소 복귀 같은 동네 이동에 그대로 쓰면 안 된다(그날 기본이 ✈️여도 호텔엔 날아가지 않는다).
   * @param {any} mode @returns {string}
   */
  function localMode(mode){
    const m=String(mode||'car');
    return (m==='flight'||m==='train') ? 'car' : m;
  }

  /** 숙소 복귀 전용 수단. 명시한 값은 그대로, 미지정이면 일자 기본을 근거리 보정한다.
   * @param {any} day @returns {string} */
  function returnModeOf(day){
    if(day && _MODES.includes(day.returnMode)) return day.returnMode;
    return localMode(day && _MODES.includes(day.mode) ? day.mode : 'car');
  }

  /**
   * 숙소의 박 수 — 숙박 표시(`dayLodgings`)와 같은 출처다. 호텔 예약에 연결돼 있고(`bookingId`) 그 예약에 기간이 있으면
   * **그 예약 기간**(체크아웃 − 체크인)이 이긴다 — 연결된 숙소는 예약이 유일한 출처다(2026-10-04, 금액과 같은 규칙).
   * 전에는 장소에 적은 `nights`가 먼저라 예약을 3박으로 고쳐도 장소의 2박이 남아 숙박 표시가 '충돌'이 됐다.
   * 연결이 없거나 예약 기간을 모르면 장소의 `nights`(`stayNights`), 그것도 없으면 기본 1박.
   * 예약을 연결해도 웹(`bkSave`)·iOS 모두 `bookingId`만 쓰고 `nights`는 채우지 않는다 — 미입력 기본 1박으로
   * 예약 기간을 덮으면 3박 예약의 둘째 밤이 '체크아웃한 날'이 된다(`dayLodgings`의 같은 규칙).
   * @param {any} s @param {any[]} [bookings] @returns {number}
   */
  function lodgingNights(s, bookings){
    if(s && s.bookingId && Array.isArray(bookings)){
      const b=bookings.find((/**@type{any}*/x)=>x&&x.type==='hotel'&&x.id===s.bookingId);
      const dateNum=(/**@type{any}*/v)=>{ const n=_dayNum(v); return n!==null&&new Date(n*86400000).toISOString().slice(0,10)===v?n:null; };
      const start=b?dateNum(b.start):null, end=b?dateNum(b.end):null;
      if(start!==null&&end!==null&&end>start) return end-start;
    }
    return stayNights(s);
  }

  /**
   * 그 날 마지막에 '돌아갈 숙소' — 동선을 닫기 위한 표시·계산용이며 데이터에는 쓰지 않는다.
   * 그날 등록한 숙소 → 없으면 **그날 밤도** 묵는 숙소. 이미 그 숙소로 끝나면(=동선이 닫혀 있으면) null.
   * 숙소를 못 찾으면 null — 출국일·야간열차처럼 돌아갈 곳이 없는 날엔 아무것도 덧붙이지 않는다.
   *
   * ⚠️ **숙박 수를 엄격하게 본다.** 앞선 날 k의 숙소는 `k + 박 수 > di`일 때만 돌아간다. 체크아웃한 날
   * (`k + 박 수 === di`)은 아침 출발점(`dayStartAnchor`, `>=`)은 그 숙소지만 밤에는 돌아가지 않는다 —
   * 출발점의 범위를 그대로 쓰면 떠난 숙소로 돌아가는 이동이 그날 거리·시간·택시비에 얹혔다.
   * 박 수는 `lodgingNights`(장소의 `nights` → 연결된 호텔 예약 기간 → 기본 1박)라 `bookings`를 넘겨야
   * 숙박 표시(`dayLodgings`)와 같은 밤을 센다. 안 넘기면 장소의 `nights`만 본다.
   * 찾는 길은 출발점의 1단계와 같다 — 가까운 날부터 거슬러 각 날의 마지막 숙소를 보되 `>`로. 가까운 숙소가
   * 끝났으면 더 앞의 숙소가 그 밤을 덮는지 본다(하룻밤 다른 곳에 묵고 돌아오는 베이스 숙소 — 숙박 표시는 그날을
   * STAY로, 다음 날 출발점은 그 숙소로 본다). 이월하지 않는 날(`startPolicy:'none'`)은 찾지 않는다.
   *
   * ⚠️ **일정의 마지막 날에는 붙이지 않는다.** 그날은 돌아가는 날이 아니라 떠나는 날이라,
   * 체크아웃하고 공항으로 간 뒤에 '🏠 호텔 복귀'가 따라붙으면 있지도 않은 이동이 생긴다
   * (그 구간의 거리·시간·택시비까지 하루 합계에 얹힌다). 정말 숙소로 끝나는 날이면
   * 마지막 장소가 이미 그 숙소라 어차피 아래에서 null이다.
   * @param {any[]} days @param {number} di @param {any[]} [bookings] 여행의 예약(`trip.bookings`) — 박 수를 정한다
   * @returns {any|null}
   */
  function dayReturnStay(days, di, bookings){
    const day = days && days[di]; if(!day) return null;
    if(di >= days.length - 1) return null;   // 마지막 날 — 돌아갈 곳이 아니라 떠나는 날이다
    const loc = ((day.spots)||[]).filter(hasCoord);
    if(!loc.length) return null;
    const own = loc.filter((/**@type{any}*/s)=>s.stay).pop();
    let tonight = null;   // 앞선 날의 숙소가 그날 밤까지 이어질 때만 — 체크아웃한 날은 아니다
    if(!own && day.startPolicy!=='none'){
      for(let k=di-1;k>=0;k--){
        const L=((days[k]&&days[k].spots)||[]).filter(hasCoord).filter((/**@type{any}*/s)=>s.stay).pop();
        if(L && k + lodgingNights(L, bookings) > di){ tonight = L; break; }
      }
    }
    const stay = own || tonight;
    if(!stay) return null;
    if(loc[loc.length-1] === stay && !stay.split) return null;   // 분리 가지 하나만 숙소에 있어도 나머지는 돌아와야 한다
    return stay;
  }

  /** YYYY-MM-DD → 일 단위 정수 (UTC 기준이라 시간대에 밀리지 않는다) @param {any} iso @returns {number|null} */
  function _dayNum(iso){
    const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(_str(iso));
    return m? Date.UTC(+m[1],+m[2]-1,+m[3])/86400000 : null;
  }

  /**
   * 그 날짜에 배분되는 예약 비용 — 여러 날 걸친 예약을 날수로 나눈 '하루치'.
   * 숙박과 렌터카만 나눈다. 항공은 첫 출발일에 예약 총액을 한 번 넣는다. 숙박은 [체크인, 체크아웃) — 체크아웃 날엔 숙박비가 없다. 렌터카는 [픽업, 반납]
   * 양끝 포함(아침에 받아 마지막 날 반납하면 그 두 날 모두 차가 있는 날이다).
   * 항공은 왕복 기간 전체에 펼치지 않는다 — 첫 출발일에만 전액을 표시한다.
   * 나머지는 앞날부터 1원씩 얹어 하루치의 합이 예약 총액과 정확히 맞는다(반올림 누수 방지).
   * 금액은 예약 통화 그대로 — 원화 환산은 호출부(toKRW)가 한다.
   * 하루치에는 예약의 결제 상태(`payState`)도 실린다 — 결제한 항공·숙박은 '이미 낸 돈', 현장 결제 호텔은 '예약'이다.
   * 예약의 결제 상태는 사용자가 확인한 표시를 따른다(`costPayStateOf`).
   * @param {any[]} bookings @param {string} iso @param {string=} today
   * @returns {{id:string, type:string, title:string, amount:number, cur:string, days:number, payState:string, paidOn:string|null}[]}
   */
  function bookingShareOn(bookings, iso, today){
    const d=_dayNum(iso);
    /** @type {{id:string, type:string, title:string, amount:number, cur:string, days:number, payState:string, paidOn:string|null}[]} */
    const out=[];
    if(d===null || !Array.isArray(bookings)) return out;
    bookings.forEach((/**@type{any}*/b)=>{
      if(!b || typeof b!=='object') return;
      const price=+b.price; if(!(price>0)) return;
      if(b.type==='flight'){
        const first=(Array.isArray(b.segments)?b.segments:[]).map((/**@type{any}*/s)=>_str(s.date)).filter((/**@type{string}*/s)=>_dayNum(s)!==null).sort()[0]||_str(b.start);
        if(first===iso) out.push({id:_str(b.id),type:'flight',title:_str(b.title),amount:price,cur:_str(b.cur)||'KRW',days:1,
          payState:costPayStateOf(b,'BOOKING',today),paidOn:_ISO_DATE_RE.test(_str(b.paidOn))?_str(b.paidOn):null});
        return;
      }
      const s0=_dayNum(b.start), e0=_dayNum(b.end);
      if(s0===null || e0===null) return;                       // 기간을 모르면 어느 날에도 배분하지 않는다(총액에는 남는다)
      const n=(b.type==='hotel')? (e0-s0) : (e0-s0+1);         // 숙박=박 수, 렌터카=빌린 날수(양끝 포함)
      if(!(n>=1)) return;
      const idx=d-s0; if(idx<0 || idx>=n) return;
      const scale=(b.cur==='USD'||b.cur==='EUR'||b.cur==='CNY')?100:1;
      const units=Math.round(price*scale), base=Math.floor(units/n), rem=units-base*n;
      out.push({id:_str(b.id), type:_str(b.type)||'hotel', title:_str(b.title),
        amount:(base+(idx<rem?1:0))/scale, cur:_str(b.cur)||'KRW', days:n, payState:costPayStateOf(b,'BOOKING',today),
        paidOn:_ISO_DATE_RE.test(_str(b.paidOn))?_str(b.paidOn):null});
    });
    return out;
  }

  /** 여행 단위 결제 항목 중 일정 날짜를 지정한 것. 원본은 `trip.costItems` 하나이고 하루에는 참조로만 나타난다.
   * @param {any} trip @param {string} iso @returns {any[]} */
  function scheduledCostItemsOn(trip,iso){
    return _dayNum(iso)===null?[]:(Array.isArray(trip.costItems)?trip.costItems:[]).filter((/**@type{any}*/item)=>item&&item.scheduledOn===iso);
  }

  /**
   * 예산에 넣을 예약만 — 일정의 장소가 이미 그 금액을 들고 있으면 뺀다.
   *
   * 숙박 예약은 일정의 숙소 장소와 연결(`spot.bookingId`)된다. 예약 편집기에서 장소를 고르면
   * 자동으로 걸리고, 그렇게 연결된 둘은 **같은 숙박**이다. 그런데 하루 비용은 장소 비용과
   * 예약 하루치를 더하고 전체 비용은 장소 비용과 예약 전액을 더하므로, 양쪽에 금액을 넣으면
   * 숙박비가 두 번 잡혔다.
   *
   * 기준은 **예약 금액**이다(2026-10-04 — 전에는 일정 카드에 입력한 금액이 이겨, 예약에서 고친 금액이 합계에 닿지 않았다).
   * 예약에 금액이 있으면 예약을 세고 연결된 장소의 비용 칸은 계산에서 뺀다(`effectiveCostDays`). 예약 금액이 없을 때만
   * 장소에 적어 둔 금액을 쓰고 그 예약은 뺀다(안 그러면 장소에만 적은 돈이 사라지거나 두 번 잡힌다).
   * 연결이 없는 예약은 일정에 대응하는 장소가 없으므로 그대로 센다.
   * @param {any[]} bookings @param {any[]} days @returns {any[]}
   */
  function budgetBookings(bookings, days){
    /** @type {Object<string,boolean>} */ const covered={};
    for(const d of Array.isArray(days)?days:[]){
      const spots=(d&&Array.isArray(d.spots))?d.spots:[];
      for(const s of spots) if(s&&s.bookingId&&+s.cost>0) covered[_str(s.bookingId)]=true;
    }
    return (Array.isArray(bookings)?bookings:[]).filter((/**@type{any}*/b)=>b&&(+b.price>0 || !covered[_str(b.id)]));
  }
  /** 연결된 숙소에서 계산에 쓰지 않는 비용 칸 — 문서에는 그대로 남는다 */
  const _SPOT_COST_CALC_KEYS=['cost','cur','costBasis','costPeople','costPartial','payState','paidOn'];
  /** 이 장소의 금액은 연결된 숙박 예약이 낸다 — 예약에 금액이 있을 때 @param {any} s @param {Set<string>} priced @returns {boolean} */
  function _bookingPaysSpot(s, priced){ return !!s && !!s.bookingId && priced.has(_str(s.bookingId)); }
  /** 금액이 있는 숙박 예약의 id @param {any} bookings @returns {Set<string>} */
  function _pricedHotelIds(bookings){
    return new Set((Array.isArray(bookings)?bookings:[]).filter((/**@type{any}*/b)=>b&&b.type==='hotel'&&+b.price>0).map((/**@type{any}*/b)=>_str(b.id)));
  }
  /**
   * 비용 계산에 쓰는 일자 — **숙박 예약과 연결된 숙소의 금액은 예약이 유일한 출처다**(2026-10-04).
   * 예약에 금액(`price>0`)이 있으면 그 장소의 비용 칸(금액·통화·기준·인원·결제)은 계산에서 빠지고, 하루 비용 줄은
   * '예약 금액에 포함'(`state:'BOOKING'`)이 된다. 예약 금액이 없으면 장소에 적어 둔 값을 그대로 쓴다(`budgetBookings`와 짝).
   * ⚠️ 저장된 문서는 바꾸지 않는다 — 바꿀 것이 있는 날·장소만 얕은 복사본으로 돌려주고, 없으면 같은 배열이다.
   * 웹(`costDays`)·lib 합계(`dayCostSummary`·`tripCostSummary`)·서버(`tripCostBreakdownOf`)가 같은 것을 쓴다.
   * @param {any[]} days @param {any[]=} bookings @returns {any[]}
   */
  function effectiveCostDays(days, bookings){
    const priced=_pricedHotelIds(bookings);
    if(!priced.size||!Array.isArray(days)) return days;
    let changed=false;
    const out=days.map((/**@type{any}*/d)=>{
      const spots=d&&Array.isArray(d.spots)? d.spots : null;
      if(!spots||!spots.some((/**@type{any}*/s)=>_bookingPaysSpot(s,priced)&&_SPOT_COST_CALC_KEYS.some(k=>s[k]!=null))) return d;
      changed=true;
      return {...d, spots:spots.map((/**@type{any}*/s)=>{
        if(!_bookingPaysSpot(s,priced)) return s;
        const c={...s}; _SPOT_COST_CALC_KEYS.forEach(k=>{ delete c[k]; }); return c;
      })};
    });
    return changed? out : days;
  }
  /** 이 장소의 금액을 연결된 숙박 예약이 내는가 — 장소 편집기가 비용 칸 대신 예약 금액을 보인다 @param {any} spot @param {any[]=} bookings @returns {any|null} 그 예약 */
  function spotPaidByBooking(spot, bookings){
    if(!spot||!spot.bookingId) return null;
    const b=(Array.isArray(bookings)?bookings:[]).find((/**@type{any}*/x)=>x&&x.type==='hotel'&&_str(x.id)===_str(spot.bookingId));
    return b||null;
  }

  /** 원래 통화의 최소 단위로 반올림한다. 원·엔은 정수, 달러·유로·위안은 소수 둘째 자리.
   * @param {number} amount @param {string=} cur @returns {number} */
  function moneyAmount(amount,cur){
    const scale=(cur==='USD'||cur==='EUR'||cur==='CNY')?100:1;
    return Math.round((amount+Number.EPSILON)*scale)/scale;
  }
  /** 비용 입력은 빈 값·잘못된 값과 확인한 0을 구분한다. @param {string} text @param {string=} cur @returns {number|null} */
  function parseCostAmount(text,cur){
    const value=text.trim().replace(/원$/,'').trim();
    if(!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(value)) return null;
    const amount=Number(value.replace(/,/g,''));
    if(!Number.isFinite(amount)||amount>TC_LIMITS.cost) return null;
    if(!['USD','EUR','CNY'].includes(cur||'KRW')&&!Number.isInteger(amount)) return null;
    return amount;
  }
  /**
   * 사람이 직접 확인해 적는 가격 한 칸. 금액 칸(`parseCostAmount`)과 같은 규칙이고, 소수 쉼표 표기('1.234,56'·'12,50')도 받는다 —
   * 숫자 아닌 글자를 지우고 정수로 읽던 때는 '189.50'이 18950이었다. 0 이하·읽을 수 없는 값은 null이다.
   * @param {string} text @param {string=} cur @returns {number|null}
   */
  function parseManualPrice(text,cur){
    const raw=String(text==null?'':text).trim();
    const value=/^(?:\d{1,3}(?:\.\d{3})+|\d+),\d{1,2}$/.test(raw)? raw.replace(/\./g,'').replace(',','.') : raw;
    const amount=parseCostAmount(value,cur);
    return amount!==null&&amount>0? amount : null;
  }
  /** 명시적으로 1인 금액을 선택했을 때만 인원수를 곱한다. 기존 값의 기준은 추정하지 않는다.
   * @param {any} item @param {string=} field @returns {number|null} */
  function costAmountOf(item,field='cost'){
    const amount=item&&item[field];
    if(typeof amount!=='number'||!isFinite(amount)||amount<0) return null;
    const people=item.costBasis==='PER_PERSON'&&Number.isInteger(item.costPeople)&&item.costPeople>0?item.costPeople:1;
    return moneyAmount(amount*(item.costBasis==='PER_PERSON'?people:1),item.cur);
  }
  /** 장소와 수동 항목의 합계(**전액**). 예약·자동 교통비는 별도로 더한다.
   * 여행 전체 합계가 쓴다 — 연박 숙소도 전액이다(하루치는 `dayEnteredCostOn`).
   * @param {any} day @param {Record<string,number>} rates @returns {number} */
  function dayEnteredCost(day,rates){
    return [...(day.spots||[]).map((/**@type{any}*/s)=>({item:s,field:'cost'})),
      ...(day.costItems||[]).map((/**@type{any}*/s)=>({item:s,field:'amount'}))]
      .reduce((sum,x)=>sum+Math.round((costAmountOf(x.item,x.field)||0)*(rates[x.item.cur||'KRW']||1)),0);
  }
  /**
   * 금액을 숙박일 수로 나눈다 — 예약 하루치(`bookingShareOn`)와 같은 규칙: 통화의 최소 단위로 나눠 앞날부터
   * 1단위씩 얹어 하루치의 합이 총액과 정확히 맞는다(반올림 누수 방지).
   * @param {number} amount @param {number} nights @param {string=} cur @returns {number[]}
   */
  function splitAcrossNights(amount, nights, cur){
    const n=Math.max(1,Math.round(+nights||1));
    const scale=(cur==='USD'||cur==='EUR'||cur==='CNY')?100:1;
    const units=Math.round(amount*scale), base=Math.floor(units/n), rem=units-base*n;
    return Array.from({length:n},(_,i)=>(base+(i<rem?1:0))/scale);
  }
  /**
   * **숙소(장소)의 비용은 숙박일 수로 나눠 날마다 하루치로 잡는다**(2026-09-18). 2박 숙소에 적은 비용은
   * 체크인 날에 전액이 아니라 체크인 날과 다음 날에 반씩이다 — 예약(`bookingShareOn`)과 같은 뜻이다.
   * `own`은 di일 장소 자신의 몫(장소 인덱스 → 금액), `carried`는 앞선 날에 체크인한 숙소가 이 날로 이월한 몫.
   * 숙소가 아니거나(`stay`) 1박이거나 금액을 모르면 나누지 않는다. 연박이 일정 밖으로 나가면 그 몫은 어느
   * 날에도 없다 — 여행 전체 합계는 그 몫을 `stayCostOverflow`로 따로 모아 전액을 맞춘다(예약의 일정 밖 잔액과 같은 차이).
   * @param {any[]} days @param {number} di
   * @returns {{own:Record<number,number>, carried:{fromDay:number,index:number,spot:any,amount:number,cur:string,night:number,nights:number}[]}}
   */
  function stayCostShares(days, di){
    /** @type {Record<number,number>} */ const own={};
    /** @type {{fromDay:number,index:number,spot:any,amount:number,cur:string,night:number,nights:number}[]} */ const carried=[];
    if(!Array.isArray(days)||!Number.isInteger(di)||di<0) return {own,carried};
    // 거슬러 보는 날 수는 연박 상한(`stayNights` = `TC_LIMITS.days`)과 같아야 한다 — 따로 두면 그보다 긴 숙박의 뒷날 몫이 빠진다
    for(let j=Math.max(0,di-TC_LIMITS.days); j<=di; j++){
      const spots=(days[j]&&Array.isArray(days[j].spots))?days[j].spots:[];
      spots.forEach((/**@type{any}*/s,/**@type{number}*/index)=>{
        if(!s||!s.stay) return;
        const n=stayNights(s); if(n<2) return;
        const night=di-j; if(night>=n) return;
        const amount=costAmountOf(s,'cost'); if(amount===null) return;
        const share=splitAcrossNights(amount,n,s.cur)[night];
        if(j===di) own[index]=share;
        else carried.push({fromDay:j,index,spot:s,amount:share,cur:s.cur||'KRW',night,nights:n});
      });
    }
    return {own,carried};
  }
  /**
   * 일정 밖으로 넘친 연박 숙소의 몫 — 체크인 날부터 `nights`일이 일정의 마지막 날을 넘으면 그 밤들의 하루치는
   * 어느 날에도 잡히지 않는다(`stayCostShares`는 일정 안의 날만 본다). 여행 전체 합계(`tripCostSummary`)가 이걸
   * 숙소마다 한 줄로 모은다 — 안 그러면 넘친 밤의 돈이 전체에서 사라져 웹 필터바(전액)와 앱 총액이 갈린다(2026-10-02).
   * 나누는 규칙은 하루치와 같다(`splitAcrossNights`) — 일정 안의 하루치와 이 몫을 더하면 장소 비용 전액이다.
   * `firstNight`·`lastNight`는 0부터 센 밤 번호다. 금액을 모르면 넘친 몫도 모르므로 넣지 않는다.
   * @param {any[]} days
   * @returns {{fromDay:number,index:number,spot:any,amount:number,cur:string,firstNight:number,lastNight:number,nights:number}[]}
   */
  function stayCostOverflow(days){
    /** @type {{fromDay:number,index:number,spot:any,amount:number,cur:string,firstNight:number,lastNight:number,nights:number}[]} */ const out=[];
    if(!Array.isArray(days)) return out;
    days.forEach((/**@type{any}*/d,/**@type{number}*/j)=>{
      const spots=(d&&Array.isArray(d.spots))?d.spots:[];
      spots.forEach((/**@type{any}*/s,/**@type{number}*/index)=>{
        if(!s||!s.stay) return;
        const n=stayNights(s); if(n<2) return;
        const first=days.length-j; if(first>=n) return;          // 일정 안에서 다 묵는다
        const amount=costAmountOf(s,'cost'); if(amount===null) return;
        const rest=splitAcrossNights(amount,n,s.cur).slice(first).reduce((sum,v)=>sum+v,0);
        out.push({fromDay:j,index,spot:s,amount:moneyAmount(rest,s.cur),cur:s.cur||'KRW',firstNight:first,lastNight:n-1,nights:n});
      });
    });
    return out;
  }
  /** 그 날에 잡히는 장소·수동 항목의 원화 합계 — 연박 숙소는 **하루치만**(자기 몫 + 앞선 날에서 이월된 몫).
   * 일자 카드가 쓴다. 여행 전체 합계는 `dayEnteredCost`(전액)다.
   * @param {any[]} days @param {number} di @param {Record<string,number>} rates @returns {number} */
  function dayEnteredCostOn(days, di, rates){
    const day=(Array.isArray(days)&&days[di])||{}, shares=stayCostShares(days,di);
    const krw=(/**@type{number|null}*/v,/**@type{string|undefined}*/cur)=>v===null?0:Math.round(v*(rates[cur||'KRW']||1));
    let sum=0;
    (day.spots||[]).forEach((/**@type{any}*/s,/**@type{number}*/i)=>{
      sum+=krw(Object.prototype.hasOwnProperty.call(shares.own,i)? shares.own[i] : costAmountOf(s,'cost'), s.cur);
    });
    (day.costItems||[]).forEach((/**@type{any}*/it)=>{ sum+=krw(costAmountOf(it,'amount'), it.cur); });
    shares.carried.forEach(c=>{ sum+=krw(c.amount,c.cur); });
    return sum;
  }
  /** 출발 장소 또는 하루 항목의 수동 교통비는 하루 자동 추정을 대신한다 — 이중 합산하지 않는다.
   * @param {any} day @returns {boolean} */
  function hasManualTransportCost(day){
    return (day.costItems||[]).some((/**@type{any}*/item)=>transportFareKind(item.kind)) ||
      (day.spots||[]).some((/**@type{any}*/spot)=>costAmountOf(spot,'cost')!==null&&transportFareKind(costCategoryOf(spot)));
  }
  /** 택시비 추정을 하루 비용에 넣는 날인가 — **그날 기본 수단이 택시일 때만**(2026-10-03).
   * 자차·렌터카 날에도 경로 조회가 택시 요금을 돌려주지만 그 돈은 내지 않는다 — 넣으면 비용을 하나도 적지 않은
   * 자차 여행의 머리 숫자가 택시비가 됐다. 자차 날의 추정은 '택시로 간다면'이라는 참고로만 보인다.
   * 출발 장소 또는 하루 항목에 수동 교통비가 있으면 그게 하루 자동 추정을 대신한다(`hasManualTransportCost`).
   * 웹 일자 카드·필터바와 서버(`dayCostPartsOf`·`tripCostBreakdownOf`)가 같은 판정을 쓴다.
   * @param {any} day @returns {boolean} */
  function taxiFareCounts(day){
    return !!day && day.mode==='taxi' && !hasManualTransportCost(day);
  }
  /**
   * 하루 비용 상세의 단일 계산. 외부 조회·환율 시세를 만들지 않고 받은 값만 합친다.
   * @param {any} trip @param {number} di
   * @param {{date:string,rates:Record<string,number>,taxi:number|null,transportUnpriced:boolean,today?:string}} input
   * `today`는 기존 호출 계약의 날짜 인자이며 결제 상태는 사용자가 확인한 표시로 정한다.
   * `onSiteKRW`는 **가서 쓰는 돈**(장소·추가 비용·교통)만이다 — 예약 하루치는 가기 전에 낸 돈의 배분이라 뺀다.
   * @returns {{total:number,onSiteKRW:number,parts:{label:string,amount:number}[],payTotals:Record<string,number>,details:{items:any[],budget:any,unknownCount:number,transportUnpriced:boolean,undatedBookings:number,hasForeignCurrency:boolean,fxRates:Record<string,number>,fxSource:string,fxAsOf:string|null}}}
   */
  function dayCostSummary(trip,di,input){
    trip={...trip, days:effectiveCostDays(trip.days, trip.bookings)};   // 연결된 숙소의 금액은 예약이 낸다
    const day=trip.days[di], rates=input.rates, today=input.today;
    const bookings=budgetBookings(trip.bookings||[],trip.days);
    const shares=bookingShareOn(bookings,input.date,today);
    const covered=new Set(shares.map(s=>s.id));
    const paidByBooking=_pricedHotelIds(trip.bookings);   // 날짜를 몰라 하루치가 없는 예약도 금액은 그 예약이 낸다
    /** @type {any[]} */ const items=[];
    /** @param {any} item @param {string} field @param {any} identity */
    function add(item,field,identity){
      const amount=costAmountOf(item,field), cur=item.cur||'KRW';
      const bookingCovered=identity.source==='SPOT'&&amount===null&&(covered.has(item.bookingId)||paidByBooking.has(_str(item.bookingId)));
      items.push({...identity,amount:typeof item[field]==='number'?item[field]:null,currency:cur,
        basis:item.costBasis||'ENTERED',people:item.costPeople||1,payState:costPayStateOf(item,identity.source,today),
        paidOn:_ISO_DATE_RE.test(_str(item.paidOn))?item.paidOn:null,
        photos:Array.isArray(item.photos)?item.photos.slice(0,_PHOTOS_MAX):[],
        totalKRW:amount===null?null:Math.round(amount*(rates[cur]||1)),
        state:bookingCovered?'BOOKING':amount===null?'UNKNOWN':item.costPartial?'PARTIAL':amount===0?'FREE':'KNOWN'});
    }
    // 연박 숙소는 그날 하루치만 — 나머지 밤의 몫은 그 날들에 STAY 줄로 이월된다(stayCostShares)
    const stays=stayCostShares(trip.days,di);
    (day.spots||[]).forEach((/**@type{any}*/s,/**@type{number}*/index)=>{
      const own=Object.prototype.hasOwnProperty.call(stays.own,index);
      // 하루치는 이미 인원을 곱한 금액이라 기준을 ENTERED로 둔다 — 안 그러면 add()가 인원을 한 번 더 곱한다
      const item=own? {...s,cost:stays.own[index],costBasis:'ENTERED'} : s;
      const kind=costCategoryOf(s);
      add(item,'cost',{source:'SPOT',key:String(index),title:own? `${s.name||'숙소'} (1/${stayNights(s)}박)` :
        transportFareKind(kind)? `${s.name||'출발지'}에서 출발` : (s.name||'장소'),kind});
    });
    for(const c of stays.carried) add({amount:c.amount,cur:c.cur,payState:c.spot.payState,paidOn:c.spot.paidOn},'amount',
      {source:'STAY',key:`${c.fromDay}.${c.index}`,title:`${c.spot.name||'숙소'} (${c.night+1}/${c.nights}박)`,kind:'STAY'});
    (day.costItems||[]).forEach((/**@type{any}*/s)=>add(s,'amount',{source:'EXTRA',key:s.id,title:s.title||'비용',kind:s.kind||'OTHER'}));
    for(const share of shares) add({amount:share.amount,cur:share.cur,payState:share.payState,paidOn:share.paidOn},'amount',{source:'BOOKING',key:share.id,title:share.title,kind:share.type});
    for(const item of scheduledCostItemsOn(trip,input.date)) add(item,'amount',{source:'TRIP',key:item.id,title:item.title||'비용',kind:item.kind||'OTHER'});
    const manualTransport=hasManualTransportCost(day);
    if(!manualTransport&&input.taxi!==null&&input.taxi>0) add({amount:input.taxi,cur:'KRW'},'amount',{source:'TRANSPORT',key:'taxi',title:'자동 교통비 추정',kind:'TRANSPORT'});
    const parts=[{label:'장소',amount:0},{label:'추가 비용',amount:0},{label:'택시',amount:0},{label:'예약·선결제',amount:0}];
    for(const item of items) parts[(item.source==='SPOT'||item.source==='STAY')?0:item.source==='EXTRA'?1:item.source==='TRANSPORT'?2:3].amount+=item.totalKRW||0;
    const total=parts.reduce((sum,p)=>sum+p.amount,0);
    const onSiteKRW=items.filter(i=>i.source!=='BOOKING'&&i.source!=='TRIP').reduce((sum,i)=>sum+(i.totalKRW||0),0);
    const payTotals=payStateTotals(items);
    const rawBudget=day.budget;
    const budget=rawBudget&&typeof rawBudget.amount==='number'?{
      amount:rawBudget.amount,currency:rawBudget.cur||'KRW',basis:rawBudget.costBasis||'TOTAL',people:rawBudget.costPeople||1,
      totalKRW:Math.round((costAmountOf(rawBudget,'amount')||0)*(rates[rawBudget.cur||'KRW']||1)),differenceKRW:0
    }:null;
    if(budget) budget.differenceKRW=budget.totalKRW-total;
    return {total,onSiteKRW,parts:parts.filter(p=>p.amount>0),payTotals,details:{items,budget,
      unknownCount:items.filter(i=>i.state==='UNKNOWN'||i.state==='PARTIAL').length,
      transportUnpriced:!manualTransport&&input.transportUnpriced,
      undatedBookings:bookings.filter((/**@type{any}*/b)=>b.price>0&&(!b.start||!b.end)).length,
      hasForeignCurrency:items.some(i=>i.currency!=='KRW'&&i.amount!==null)||(budget!==null&&budget.currency!=='KRW'),
      fxRates:rates,fxSource:'PROVIDED',fxAsOf:null}};
  }

  const COST_CATEGORIES=['FLIGHT','STAY','RENT','TRANSIT','FOOD','SHOPPING','TICKET','TRANSPORT','OTHER'];
  /** 교통 구간 요금은 도착지가 아니라 출발 장소에 입력한다. 렌터카 기간 총액은 별도 예약이다. */
  /** @param {string|undefined|null} kind */
  function transportFareKind(kind){ return kind==='FLIGHT'||kind==='TRANSIT'||kind==='TRANSPORT'; }
  // 분류(무엇에 쓴 돈인가)와 결제 상태(냈는가)는 다른 축이다 — 같은 '숙박'도 예약만 해 둔 것과 결제한 것이 있다.
  const COST_PAY_STATES=['RESERVED','PAID'];
  const _PHOTOS_MAX=10, _PHOTO_REF_MAX=200;
  const _ISO_DATE_RE=/^\d{4}-\d{2}-\d{2}$/;
  /** 결제 상태는 사용자가 확인한 표시로만 정한다. 날짜(`paidOn`)는 결제(예정)일이며 자동 완료의 근거가 아니다.
   * 날짜만 있는 옛 예약은 RESERVED, 그 밖의 비용은 NONE으로 남겨 실제 결제를 단정하지 않는다.
   * @param {any} item @param {string=} source @param {string=} _today 기존 호출 계약의 날짜 인자(상태 판정에는 쓰지 않음)
   * @returns {string} */
  function costPayStateOf(item,source,_today){
    if(source==='BOOKING') return (item&&item.payState==='PAID')? 'PAID' : 'RESERVED';
    return (item&&COST_PAY_STATES.includes(item.payState))? item.payState : 'NONE';
  }
  /** 사용자가 고른 비용 분류가 우선이며, 장소명으로 금액 성격을 추측하지 않는다.
   * @param {any} spot @returns {string} */
  function costCategoryOf(spot){
    if(COST_CATEGORIES.includes(spot.costKind)) return spot.costKind;
    if(spot.stay) return 'STAY';
    /** @type {Record<string,string>} */ const kinds={stay:'STAY',food:'FOOD',cafe:'FOOD',shop:'SHOPPING',sight:'TICKET',activity:'TICKET',transport:'TRANSPORT'};
    return kinds[spot.cat]||'OTHER';
  }

  /** 결제 상태별 원화 합계. 금액을 모르는 것(UNKNOWN)과 예약이 대신 내는 장소(BOOKING)는 더하지 않는다 —
   * 합계끼리 더하면 전체와 맞아야 하기 때문이다.
   * @param {any[]} items @returns {Record<string,number>} */
  function payStateTotals(items){
    /** @type {Record<string,number>} */ const out={RESERVED:0,PAID:0,NONE:0};
    for(const item of items){
      if(item.state==='BOOKING') continue;
      const key=COST_PAY_STATES.includes(item.payState)?item.payState:'NONE';
      out[key]+=item.totalKRW||0;
    }
    return out;
  }

  /** 하루 계산 결과를 합치고 날짜에 배분되지 않은 예약 잔액도 보존한다.
   *
   * 비용은 **두 묶음**으로도 나눈다(2026-09-17) — 가기 전에 낸 돈과 가서 쓰는 돈은 적는 순간이 다르다:
   * - `prep`(준비한 비용) = 예약(`trip.bookings`, **전액** 한 줄씩) + 여행 단위 항목(`trip.costItems` — 보험·유심·미리 산 입장권).
   *   예약과 항목의 원본은 여기 한 번만 센다. 일정 날짜가 있으면 하루 화면에도 배분해 보여 준다.
   * - `onSite`(가서 쓰는 비용) = 날짜별 장소·추가 비용·교통(`dayCostSummary().onSiteKRW`의 합) + 일정 밖으로 넘친 연박 숙소의 몫
   *   (`stayCostOverflow` — 어느 날에도 없어 `unallocated`에 STAY 줄로 모인다).
   * 둘을 더하면 `totalKRW`와 같다.
   * `today`(YYYY-MM-DD)는 기존 호출 계약의 날짜 인자다. 하루치(`dayCostSummary`)와 **같은 상태**를 읽어야
   * 예약 한 줄과 그 하루치가 다른 상태를 말하지 않는다.
   * @param {any} trip @param {any[]} days @param {Record<string,number>} rates @param {string=} today
   * @returns {{totalKRW:number,averagePerDayKRW:number|null,categories:any[],unallocated:any[],payTotals:Record<string,number>,prep:{totalKRW:number,payTotals:Record<string,number>,items:any[]},onSite:{totalKRW:number,payTotals:Record<string,number>},overview:{items:any[],unknownCount:number},budget:ReturnType<typeof tripBudgetStatus>,unknownCount:number,transportUnpriced:boolean,hasForeignCurrency:boolean}} */
  function tripCostSummary(trip,days,rates,today){
    const original=trip;
    trip={...trip, days:effectiveCostDays(trip.days||[], trip.bookings)};   // 연결된 숙소의 금액은 예약이 낸다
    /** @type {any[]} */ const unallocated=[];
    /** @type {any[]} */ const prepItems=[];
    const bookings=budgetBookings(trip.bookings||[],trip.days||[]);
    for(const booking of bookings){
      const allocated=days.flatMap(d=>d.cost.details.items).filter(i=>i.source==='BOOKING'&&i.key===booking.id);
      const price=costAmountOf({...booking,costBasis:'ENTERED'},'price');
      const remaining=price===null?null:moneyAmount(Math.max(0,price-allocated.reduce((sum,i)=>sum+(i.amount||0),0)),booking.cur);
      const allocatedKRW=allocated.reduce((sum,i)=>sum+(i.totalKRW||0),0);
      const remainingKRW=remaining===null?null:Math.round(remaining*(rates[booking.cur||'KRW']||1));
      // 가계부 한 줄 — 예약은 전액이 한 번에 나간 돈이다(하루치로 쪼갠 것은 날짜별 화면의 몫). 금액을 안 넣었으면 미정
      const known=price!==null&&price>0;
      const bookingPayState=costPayStateOf(booking,'BOOKING',today), bookingPaidOn=_ISO_DATE_RE.test(_str(booking.paidOn))?_str(booking.paidOn):null;
      const bookingPhotos=Array.isArray(booking.photos)?booking.photos.slice(0,_PHOTOS_MAX):[];
      prepItems.push({source:'BOOKING',key:booking.id,title:booking.title||'예약',kind:booking.type,
        amount:known?price:null,currency:booking.cur||'KRW',basis:'ENTERED',people:1,payState:bookingPayState,paidOn:bookingPaidOn,photos:bookingPhotos,
        totalKRW:known?allocatedKRW+(remainingKRW||0):null,state:known?'KNOWN':'UNKNOWN',dayIndex:null});
      if(remaining===0&&allocated.length) continue;
      unallocated.push({source:'BOOKING',key:booking.id,title:booking.title||'예약',kind:booking.type,
        amount:remaining,currency:booking.cur||'KRW',basis:'ENTERED',people:1,payState:bookingPayState,paidOn:bookingPaidOn,photos:bookingPhotos,
        totalKRW:remainingKRW,
        state:remaining===null?'UNKNOWN':remaining===0?'FREE':'KNOWN',dayIndex:null});
    }
    // 일정 밖으로 넘친 연박 숙소의 몫 — 어느 날에도 없으니 예약 잔액처럼 여기 모은다. 장소의 숙박비라 가서 쓰는 돈이고,
    // 줄 모양은 하루치의 STAY 줄(이월 몫)과 같다 — 결제 상태도 체크인 날 장소를 따른다
    /** @type {any[]} */ const stayOverflow=[];
    for(const o of stayCostOverflow(trip.days||[])){
      if(!(o.amount>0)) continue;
      const nightsText=o.firstNight===o.lastNight? `${o.firstNight+1}` : `${o.firstNight+1}–${o.lastNight+1}`;
      stayOverflow.push({source:'STAY',key:`${o.fromDay}.${o.index}`,title:`${o.spot.name||'숙소'} (${nightsText}/${o.nights}박 · 일정 밖)`,kind:'STAY',
        amount:o.amount,currency:o.cur,basis:'ENTERED',people:1,payState:costPayStateOf({payState:o.spot.payState,paidOn:o.spot.paidOn},'STAY',today),
        paidOn:_ISO_DATE_RE.test(_str(o.spot.paidOn))?o.spot.paidOn:null,photos:[],
        totalKRW:Math.round(o.amount*(rates[o.cur]||1)),state:'KNOWN',dayIndex:null});
    }
    unallocated.push(...stayOverflow);
    // 여행 단위 항목 — 원본은 준비 비용에 한 번만 두고, 일정 날짜가 있으면 하루에도 참조로 표시한다
    /** @type {any[]} */ const tripItems=[];
    for(const item of (Array.isArray(trip.costItems)?trip.costItems:[])){
      if(!item||typeof item!=='object') continue;
      const amount=costAmountOf(item,'amount'), cur=item.cur||'KRW';
      tripItems.push({source:'TRIP',key:_str(item.id),title:item.title||'비용',kind:COST_CATEGORIES.includes(item.kind)?item.kind:'OTHER',
        amount:typeof item.amount==='number'?item.amount:null,currency:cur,basis:item.costBasis||'ENTERED',people:item.costPeople||1,
        payState:costPayStateOf(item,'TRIP',today),paidOn:_ISO_DATE_RE.test(_str(item.paidOn))?item.paidOn:null,
        photos:Array.isArray(item.photos)?item.photos.slice(0,_PHOTOS_MAX):[],
        totalKRW:amount===null?null:Math.round(amount*(rates[cur]||1)),
        state:amount===null?'UNKNOWN':item.costPartial?'PARTIAL':amount===0?'FREE':'KNOWN',dayIndex:null});
    }
    prepItems.push(...tripItems);
    const scheduled=new Set(days.flatMap(d=>d.cost.details.items.filter((/** @type {any} */ i)=>i.source==='TRIP').map((/** @type {any} */ i)=>i.key)));
    const items=[...days.flatMap(d=>d.cost.details.items.map((/** @type {any} */ i)=>({...i,dayIndex:d.index}))),...unallocated,
      ...tripItems.filter(i=>!scheduled.has(i.key))];
    /** @param {any} item @returns {string} */
    function category(item){
      /** @type {Record<string,string>} */ const bookingKinds={hotel:'STAY',car:'RENT',flight:'FLIGHT'};
      return (item.source==='BOOKING'?bookingKinds[item.kind]:null)||(COST_CATEGORIES.includes(item.kind)?item.kind:'OTHER');
    }
    const categories=COST_CATEGORIES.map(kind=>{
      const lines=items.filter(i=>category(i)===kind&&i.state!=='BOOKING');
      return {kind,totalKRW:lines.reduce((sum,i)=>sum+(i.totalKRW||0),0),items:lines,
        unknownCount:lines.filter(i=>i.state==='UNKNOWN'||i.state==='PARTIAL').length};
    });
    const totalKRW=categories.reduce((sum,c)=>sum+c.totalKRW,0);
    const onSiteItems=[...days.flatMap(d=>d.cost.details.items.filter((/** @type {any} */ i)=>i.source!=='BOOKING'&&i.source!=='TRIP').map((/** @type {any} */ i)=>({...i,dayIndex:d.index}))),...stayOverflow];
    const prep={totalKRW:prepItems.reduce((sum,i)=>sum+(i.totalKRW||0),0),payTotals:payStateTotals(prepItems),items:prepItems};
    const onSite={totalKRW:onSiteItems.reduce((sum,i)=>sum+(i.totalKRW||0),0),payTotals:payStateTotals(onSiteItems)};
    const overview=tripCostOverview(original,days,prepItems,onSiteItems);
    return {totalKRW,averagePerDayKRW:days.length?Math.round(totalKRW/days.length):null,categories,unallocated,
      payTotals:payStateTotals(items),prep,onSite,overview,budget:tripBudgetStatus(trip,totalKRW,rates),
      unknownCount:categories.reduce((sum,c)=>sum+c.unknownCount,0),
      transportUnpriced:days.some(d=>d.cost.details.transportUnpriced),
      hasForeignCurrency:items.some(i=>i.currency!=='KRW'&&i.amount!==null)};
  }

  /** 원본 한 건으로 돌아가는 전체 목록. 숙박 하루치를 합치되 기존 합계 계산은 바꾸지 않는다.
   * @param {any} trip @param {any[]} days @param {any[]} prepItems @param {any[]} onSiteItems
   * @returns {{items:any[],unknownCount:number}} */
  function tripCostOverview(trip,days,prepItems,onSiteItems){
    /** @type {Map<string,any>} */ const rows=new Map();
    const reservations=additionalReservations(trip);
    /** @param {string} source @param {number|null} di @param {number|null} si @param {any} item @returns {string} */
    const reservation=(source,di,si,item)=>{
      if(item&&normalizeAdmission(item.admission)?.personalStatus==='BOOKED') return 'BOOKED';
      return reservations.some(r=>r.source===source&&r.dayIndex===di&&(si!==null?r.spotIndex===si:r.item===item))?'INFO':'NONE';
    };
    for(const line of prepItems){
      const booking=line.source==='BOOKING'? (trip.bookings||[]).find((/** @type {any} */ b)=>b.id===line.key) : null;
      const raw=booking||(trip.costItems||[]).find((/** @type {any} */ i)=>i.id===line.key);
      /** @type {Record<string,string>} */ const kinds={hotel:'STAY',car:'RENT',flight:'FLIGHT'};
      rows.set(`${line.source}:${line.key}`,{id:`${line.source}:${line.key}`,line:{...line,kind:kinds[line.kind]||line.kind},
        bookingId:booking?booking.id:null,spotIndex:null,date:booking?.start||raw?.scheduledOn||null,end:booking?.end||null,
        reservation:booking?'LINKED':reservation('TRIP_COST',null,null,raw),amountSource:booking?'BOOKING':'ENTRY'});
    }
    for(const line of onSiteItems){
      if(line.state==='BOOKING') continue;
      const stay=line.source==='STAY', source=stay?'SPOT':line.source;
      const di=stay? Number(line.key.split('.')[0]) : line.dayIndex;
      const si=source==='SPOT'? Number(stay?line.key.split('.')[1]:line.key) : null;
      const raw=source==='SPOT'?trip.days[di]?.spots[Number(si)] : source==='EXTRA'?trip.days[di]?.costItems?.find((/** @type {any} */ i)=>i.id===line.key):null;
      const id=`${di}:${source}:${source==='SPOT'?si:line.key}`, existing=rows.get(id);
      if(existing){ existing.line.totalKRW=(existing.line.totalKRW||0)+(line.totalKRW||0); continue; }
      const bookingId=raw&&(raw.bookingId||raw.carPickupId||raw.carReturnId)||null;
      const linked=(trip.bookings||[]).some((/** @type {any} */ b)=>b.id===bookingId);
      const amount=source==='SPOT'?costAmountOf(raw,'cost'):line.amount;
      const reservationState=linked?'LINKED':reservation(source==='SPOT'?'SPOT':'DAY_COST',di,si,raw);
      // 비용을 아직 다루지 않은 일반 장소까지 '금액 미정'으로 채우면 첫 화면이 일정의 복사본이 된다.
      if(source==='SPOT'&&amount===null&&reservationState==='NONE'&&!raw?.stay&&!raw?.costKind&&
        !raw?.costPartial&&!raw?.payState&&!raw?.cur&&!raw?.costBasis) continue;
      rows.set(id,{id,line:{...line,source,key:source==='SPOT'?String(si):line.key,dayIndex:di,
          title:source==='SPOT'&&transportFareKind(costCategoryOf(raw||{}))? line.title : raw?.name||line.title,
          amount:source==='SPOT'?(typeof raw.cost==='number'?raw.cost:null):line.amount,
          currency:raw?.cur||line.currency,basis:raw?.costBasis||line.basis,people:raw?.costPeople||line.people,
          state:source==='SPOT'?(amount===null?'UNKNOWN':raw.costPartial?'PARTIAL':amount===0?'FREE':'KNOWN'):line.state},
        bookingId:linked?bookingId:null,spotIndex:si,date:days[di]?.date||null,end:null,
        reservation:reservationState,amountSource:source==='TRANSPORT'?'ESTIMATE':source==='SPOT'?'PLACE':'ENTRY'});
    }
    // 예약 금액 미정 + 장소 금액: 합계에서 제외된 예약도 장소 줄의 신원으로 남긴다.
    for(const booking of trip.bookings||[]){
      const id=`BOOKING:${booking.id}`;
      if(booking.price>0||booking.type!=='hotel') continue;
      const row=[...rows.values()].find(r=>r.line.source==='SPOT'&&r.bookingId===booking.id);
      if(row){ rows.delete(row.id); row.id=id; row.line.title=booking.title||row.line.title;
        row.date=booking.start||row.date; row.end=booking.end||null; rows.set(id,row); }
    }
    const items=[...rows.values()];
    return {items,unknownCount:items.filter(r=>r.line.state==='UNKNOWN'||r.line.state==='PARTIAL').length};
  }

  /**
   * 일정에 연결된 렌터카 픽업·반납 지점 — `spot.carPickupId`·`spot.carReturnId` 역참조.
   * 연결이 있으면 그 장소 행에 붙여 순서를 맞추고, 없으면 날짜 기준 독립 행으로 표시한다(carEventsOn).
   * 같은 예약이 여러 장소에 붙어 있으면(장소 복사 등) 처음 하나만 유효한 것으로 본다.
   * @param {any[]} days
   * @returns {{pickup:Object<string,{di:number,si:number}>, return:Object<string,{di:number,si:number}>}}
   */
  function carSpotLinks(days){
    /** @type {Object<string,{di:number,si:number}>} */ const pickup={};
    /** @type {Object<string,{di:number,si:number}>} */ const ret={};
    (Array.isArray(days)?days:[]).forEach((/**@type{any}*/d,/**@type{number}*/di)=>{
      ((d&&d.spots)||[]).forEach((/**@type{any}*/sp,/**@type{number}*/si)=>{
        if(!sp || typeof sp!=='object') return;
        const p=_str(sp.carPickupId), r=_str(sp.carReturnId);
        if(p && !pickup[p]) pickup[p]={di,si};
        if(r && !ret[r]) ret[r]={di,si};
      });
    });
    return {pickup, 'return':ret};
  }

  /**
   * 반납 지점 — 장소와 공항코드는 한 쌍이다. 둘 중 하나라도 입력돼 있으면 그게 '내가 정한 반납 지점'이므로
   * 픽업에서 물려받지 않는다 (편도 반납에 픽업 공항코드가 따라붙어 "서귀포점 (CJU)"가 되는 것을 막는다).
   * 둘 다 비어 있을 때만 픽업과 같은 곳으로 본다 (예약 화면의 "비우면 픽업과 동일").
   * @param {any} b @returns {{place:string, code:string}}
   */
  function carReturnPoint(b){
    if(!b || typeof b!=='object') return {place:'', code:''};
    const place=_str(b.carReturn), code=_str(b.carReturnCode);
    return (place||code)? {place, code} : {place:_str(b.carPickup), code:_str(b.carPickupCode)};
  }

  /**
   * 그 날짜에 걸리는 렌터카 픽업·반납 — 일정 화면이 예약(trip.bookings)에서 파생해 보여줄 항목.
   * 픽업·반납 장소는 자유 텍스트라 좌표가 없다 → 동선·ETA·앵커에는 넣지 않는다(표시 전용).
   * 반납 장소·공항코드를 비우면 픽업과 같은 곳으로 본다(예약 화면·시세 조회와 같은 규칙).
   * @param {any[]} bookings @param {string} iso YYYY-MM-DD
   * @returns {{kind:string, id:string, title:string, place:string, code:string, time:string}[]}
   */
  function carEventsOn(bookings, iso){
    if(!Array.isArray(bookings) || !/^\d{4}-\d{2}-\d{2}$/.test(_str(iso))) return [];
    /** @type {{kind:string, id:string, title:string, place:string, code:string, time:string}[]} */
    const out=[];
    bookings.forEach((/**@type{any}*/b)=>{
      if(!b || typeof b!=='object' || b.type!=='car') return;
      const id=_str(b.id), title=_str(b.title);
      if(b.start===iso) out.push({kind:'pickup', id, title,
        place:_str(b.carPickup), code:_str(b.carPickupCode), time:_str(b.carPickupTime)});
      if(b.end===iso){ const rp=carReturnPoint(b);
        out.push({kind:'return', id, title, place:rp.place, code:rp.code, time:_str(b.carReturnTime)}); }
    });
    // 시각 순 — 미입력은 뒤로, 같은 시각이면 픽업 먼저(당일 대여)
    const at=(/**@type{{kind:string,time:string}}*/e)=> _hm(e.time)===undefined? Infinity : parseHM(e.time);
    return out.sort((a,b)=>{
      const d=at(a)-at(b); if(d) return d;
      if(a.kind!==b.kind) return a.kind==='pickup'? -1 : 1;
      return 0;
    });
  }

  // ── 데이터 정규화 (가져오기·공유·클라우드·로컬 유입 방어) ──
  // 알려진 필드는 안전한 타입으로 강제/기본값 지정하고 잘못된 값은 제거해 렌더 크래시를 막는다.
  // 알 수 없는 필드는 보존(데이터 손실 방지). 현재 스키마 버전.
  const TC_SCHEMA=2;
  const TC_LIMITS=Object.freeze({
    jsonBytes:2*1024*1024, storeBytes:10*1024*1024, shareChars:12000,
    trips:100, days:90, spotsPerDay:200, totalSpots:5000,
    stringChars:10000, keyChars:100, depth:20, cost:1e12
  });
  const _MODES=['car','taxi','transit','train','walk','bike','flight'];
  // 금액으로 저장할 수 있는 통화 — 장소·예약·비용 항목의 `cur`. 이 밖의 통화는 정규화에서 떨어져 원화로 취급되므로,
  // 밖에서 들어온 금액(intake)은 이 목록에 없으면 금액을 넣지 않는다(`COST_CURRENCIES`로 내보낸다).
  const _CURS=Object.freeze(['KRW','USD','EUR','JPY','CNY']);
  const _ID_RE=/^[A-Za-z0-9_-]{1,40}$/;   // uid() 형식 — inline onclick 인자로도 안전한 문자만
  const _STATUS=['PLANNED','COMPLETED','SKIPPED','CANCELLED'];   // 일정 실행 상태 (adaptive.js와 공유)
  // 함께 움직이지 않는 시간(§25~§27). who=참여자, split=같은 시간대에 갈라지는 묶음 키.
  // 참여자는 멤버의 user_id(uuid)다 — 이름은 바뀌지만 id는 안 바뀌고, '이게 나인가'를 확실히 가른다.
  const _WHO_MAX=20;
  const _UUID_RE=/^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
  /** @param {any} x @returns {string} */
  function _str(x){ return typeof x==='string'? x : (x==null? '' : String(x)); }
  /** @param {any} t @returns {string|undefined} 00:00~23:59 형식만 통과, 아니면 undefined */
  function _hm(t){ return /^([01]?\d|2[0-3]):[0-5]\d$/.test(_str(t))? _str(t) : undefined; }
  /** @param {any} x @returns {boolean} */
  function _fin(x){ const n=+x; return typeof n==='number' && isFinite(n); }

  /**
   * 명소의 예약 요건. **이름은 iOS `AdmissionRequirement.label`과 글자까지 같다** — 결제 상태와 같은 이유로,
   * 같은 값을 웹과 앱이 다른 말로 부르면 같은 장소가 화면마다 달라 보인다.
   * ⚠️ 이건 *명소의 조건*이고 `personalStatus`는 *내가 예약했는가*다 — 둘을 섞지 않는다.
   */
  const ADMISSION_REQUIREMENTS=Object.freeze([
    {id:'REQUIRED',     label:'예약 필수'},
    {id:'RECOMMENDED',  label:'예약 권장'},
    {id:'NOT_REQUIRED', label:'예약 없이 입장 가능'},
    {id:'UNKNOWN',      label:'예약 요건 확인 필요'}
  ]);
  const _ADMISSION_REQUIREMENTS=ADMISSION_REQUIREMENTS.map(r=>r.id);
  /** 예약 요건 이름. 모르는 값이면 빈 문자열(화면이 아무것도 적지 않는다). @param {any} id @returns {string} */
  function admissionLabel(id){
    const found=ADMISSION_REQUIREMENTS.find(r=>r.id===id);
    return found?found.label:'';
  }
  /** 장소의 예약 요건 — 없거나 모르는 값이면 '확인 필요'다. @param {any} spot @returns {string} */
  function admissionOf(spot){
    const value=spot&&spot.admission;
    const id=(value&&typeof value==='object')?_str(value.requirement):'';
    return _ADMISSION_REQUIREMENTS.includes(id)?id:'UNKNOWN';
  }
  /**
   * 예약이 필수인데 아직 안 했다 (iOS `TripSpot.needsReservation`과 같은 규칙).
   * ⚠️ `bookAt`(상대가 정한 약속 시각)·`bookingId`(숙소 예약)로 추론하지 않는다 — 다른 질문이다.
   * @param {any} spot @returns {boolean}
   */
  function needsAdmissionBooking(spot){
    const value=spot&&spot.admission;
    return admissionOf(spot)==='REQUIRED' && !(value&&typeof value==='object'&&value.personalStatus==='BOOKED');
  }
  /** 사용자 확인 시각만 검증한다. 현재 시각으로 채우지 않는다. @param {any} value @returns {boolean} */
  function admissionCheckedAt(value){
    if(typeof value!=='string') return false;
    const match=value.match(/^(\d{4}-\d{2}-\d{2})T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,9})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/);
    if(!match||!Number.isFinite(Date.parse(value))) return false;
    const day=new Date(match[1]+'T00:00:00Z');
    return Number.isFinite(day.getTime())&&day.toISOString().slice(0,10)===match[1];
  }
  /** 서버가 조회하지 않는 사용자 입력 링크. @param {any} value @returns {boolean} */
  function admissionURL(value){
    if(typeof value!=='string'||value.length>2000||!/^https:\/\//i.test(value.trim())) return false;
    try{ const url=new URL(value); return url.protocol==='https:'&&!!url.hostname&&!url.username&&!url.password; }
    catch(_){ return false; }
  }
  /** @param {any} value @returns {string|null} */
  function admissionError(value){
    if(!value||typeof value!=='object'||Array.isArray(value)||value.source!=='USER') return '명소 예약 정보는 사용자가 확인한 값이어야 해요';
    if(value.requirement!=null&&!_ADMISSION_REQUIREMENTS.includes(value.requirement)) return '예약 요건이 올바르지 않아요';
    if(value.personalStatus!=null&&!['NOT_BOOKED','BOOKED'].includes(value.personalStatus)) return '내 예약 상태가 올바르지 않아요';
    if(value.officialURL!=null&&!admissionURL(value.officialURL)) return '공식 페이지는 https URL이어야 해요';
    if(value.checkedAt!=null&&!admissionCheckedAt(value.checkedAt)) return '확인 시각은 ISO 형식이어야 해요';
    if(value.note!=null&&(typeof value.note!=='string'||value.note.length>1000)) return '예약 메모는 1000자까지 입력할 수 있어요';
    if(value.people!=null&&(!Number.isInteger(value.people)||value.people<1||value.people>100)) return '예약 인원은 1~100명이어야 해요';
    return null;
  }
  /** 불량 외부 입력은 예약 완료/무료로 추론하지 않는다. @param {any} value @returns {any} */
  function normalizeAdmission(value){
    if(!value||typeof value!=='object'||Array.isArray(value)||value.source!=='USER') return null;
    const out=/** @type {Record<string,any>} */({source:'USER',requirement:_ADMISSION_REQUIREMENTS.includes(value.requirement)?value.requirement:'UNKNOWN'});
    if(['NOT_BOOKED','BOOKED'].includes(value.personalStatus)) out.personalStatus=value.personalStatus;
    if(admissionURL(value.officialURL)) out.officialURL=value.officialURL.trim();
    if(admissionCheckedAt(value.checkedAt)) out.checkedAt=value.checkedAt;
    if(typeof value.note==='string'&&value.note.trim()) out.note=value.note.trim().slice(0,1000);
    if(Number.isInteger(value.people)&&value.people>=1&&value.people<=100) out.people=value.people;
    return out;
  }

  /** UTF-8 바이트 수. @param {string} value @returns {number} */
  function _utf8Bytes(value){ return new TextEncoder().encode(value).length; }
  /** @param {any} value @returns {any} */
  function migrateTrip(value){
    if(!value||typeof value!=='object'||Array.isArray(value)) return value;
    const t=Object.assign({},value);
    const from=Number.isInteger(t.schemaVersion)?t.schemaVersion:0;
    if(from>TC_SCHEMA) return t;
    // v2는 기존 문서를 파괴하지 않고 명시적 스키마 버전만 올린다.
    t.schemaVersion=TC_SCHEMA;
    return t;
  }
  /** @param {any} value @returns {string|null} */
  function _shapeError(value){
    let totalSpots=0;
    /** @param {any} node @param {number} depth @returns {string|null} */
    function walk(node,depth){
      if(depth>TC_LIMITS.depth) return '데이터 중첩이 너무 깊어요';
      if(typeof node==='string'&&node.length>TC_LIMITS.stringChars) return '문자열이 허용 길이를 초과했어요';
      if(!node||typeof node!=='object') return null;
      for(const key of Object.keys(node)){
        if(key==='__proto__'||key==='prototype'||key==='constructor') return '위험한 객체 키가 포함되어 있어요';
        if(key.length>TC_LIMITS.keyChars) return '객체 키가 너무 길어요';
        const err=walk(node[key],depth+1); if(err) return err;
      }
      return null;
    }
    const generic=walk(value,0); if(generic) return generic;
    if(!value||typeof value!=='object'||Array.isArray(value)) return '여행 객체가 아니에요';
    if(Number.isInteger(value.schemaVersion)&&value.schemaVersion>TC_SCHEMA) return '더 새로운 앱 버전에서 만든 여행이에요';
    if(!Array.isArray(value.days)||!value.days.length) return '일정이 없어요';
    if(value.days.length>TC_LIMITS.days) return `일정은 ${TC_LIMITS.days}일까지 허용돼요`;
    for(const day of value.days){
      if(!day||typeof day!=='object'||Array.isArray(day)) return '일정 형식이 올바르지 않아요';
      if(!Array.isArray(day.spots)) return '장소 목록 형식이 올바르지 않아요';
      if(day.spots.length>TC_LIMITS.spotsPerDay) return `하루 장소는 ${TC_LIMITS.spotsPerDay}곳까지 허용돼요`;
      if(day.costItems!=null&&(!Array.isArray(day.costItems)||day.costItems.length>100)) return '추가 비용은 하루 100개까지 허용돼요';
      for(const item of [day.budget,...(day.costItems||[])]){
        if(item==null) continue;
        if(typeof item!=='object'||Array.isArray(item)) return '비용 형식이 올바르지 않아요';
        if(item.amount!=null&&(!_fin(item.amount)||+item.amount<0||+item.amount>TC_LIMITS.cost)) return '비용 범위가 올바르지 않아요';
        if(item.costPeople!=null&&(!Number.isInteger(item.costPeople)||item.costPeople<1||item.costPeople>100)) return '비용 적용 인원은 1~100명이어야 해요';
      }
      totalSpots+=day.spots.length;
      for(const spot of day.spots){
        if(!spot||typeof spot!=='object'||Array.isArray(spot)) return '장소 형식이 올바르지 않아요';
        if(spot.choice!=null){ const error=spotChoiceError(spot); if(error) return error; }
        if(spot.admission!=null){ const error=admissionError(spot.admission); if(error) return error; }
        const hasLat=spot.lat!=null, hasLng=spot.lng!=null;
        if(hasLat!==hasLng) return '위도와 경도는 함께 입력해야 해요';
        if(hasLat&&(!_fin(spot.lat)||!_fin(spot.lng)||+spot.lat < -90||+spot.lat > 90||+spot.lng < -180||+spot.lng > 180)) return '좌표 범위가 올바르지 않아요';
        for(const field of ['at','bookAt']) if(spot[field]!=null&&spot[field]!==''&&_hm(spot[field])===undefined) return '시각은 HH:MM 형식이어야 해요';
        if(spot.cost!=null&&(!_fin(spot.cost)||+spot.cost<0||+spot.cost>TC_LIMITS.cost)) return '비용 범위가 올바르지 않아요';
        if(spot.costPeople!=null&&(!Number.isInteger(spot.costPeople)||spot.costPeople<1||spot.costPeople>100)) return '비용 적용 인원은 1~100명이어야 해요';
        if(spot.bookUrl!=null&&spot.bookUrl!==''){
          if(typeof spot.bookUrl!=='string') return '예약 URL 형식이 올바르지 않아요';
          try{ if(!/^https?:$/.test(new URL(spot.bookUrl).protocol)) return '예약 URL은 http(s)만 허용돼요'; }
          catch(_){ return '예약 URL 형식이 올바르지 않아요'; }
        }
      }
    }
    if(totalSpots>TC_LIMITS.totalSpots) return `전체 장소는 ${TC_LIMITS.totalSpots}곳까지 허용돼요`;
    return null;
  }
  /**
   * 외부 여행 객체를 크기·구조·스키마 검증 후 정규화한다. 알 수 없는 안전한 필드는 보존한다.
   * @param {any} value @param {{maxBytes?:number}=} options
   * @returns {{ok:true,value:any}|{ok:false,error:string}}
   */
  function validateTripPayload(value,options){
    let serialized='';
    try{ serialized=JSON.stringify(value); }catch(_){ return {ok:false,error:'JSON으로 표현할 수 없는 데이터예요'}; }
    if(!serialized) return {ok:false,error:'비어 있는 데이터예요'};
    const max=(options&&options.maxBytes)||TC_LIMITS.jsonBytes;
    if(_utf8Bytes(serialized)>max) return {ok:false,error:'여행 데이터가 허용 크기를 초과했어요'};
    const error=_shapeError(value); if(error) return {ok:false,error};
    const migrated=migrateTrip(value);
    const normalized=normalizeTrip(migrated);
    return normalized?{ok:true,value:normalized}:{ok:false,error:'여행 데이터를 복구할 수 없어요'};
  }
  /** @param {string} text @returns {{ok:true,value:any}|{ok:false,error:string}} */
  function parseTripPayload(text){
    if(typeof text!=='string'||_utf8Bytes(text)>TC_LIMITS.jsonBytes) return {ok:false,error:'여행 파일이 허용 크기를 초과했어요'};
    try{ return validateTripPayload(JSON.parse(text)); }catch(_){ return {ok:false,error:'JSON 형식이 올바르지 않아요'}; }
  }
  /**
   * 허용 길이를 넘는 문자열을 그 길이까지만 남긴다(제자리 수정). 고친 개수를 돌려준다.
   * 깊이 한도 너머는 건드리지 않는다 — 그런 문서는 어차피 검증이 거절한다.
   * @param {any} node @param {number} [depth] @returns {number}
   */
  function _clampLongStrings(node,depth){
    const d=depth||0; let n=0;
    if(!node||typeof node!=='object'||d>TC_LIMITS.depth) return 0;
    for(const key of Object.keys(node)){
      const v=node[key];
      if(typeof v==='string'){ if(v.length>TC_LIMITS.stringChars){ node[key]=v.slice(0,TC_LIMITS.stringChars); n++; } }
      else n+=_clampLongStrings(v,d+1);
    }
    return n;
  }
  /**
   * 기기 저장소 원문을 검증한다. 기본은 **전부 아니면 거절**이다(다른 탭·Next가 들이는 길).
   *
   * `salvage:true`는 이 기기가 스스로 쓴 저장소를 여는 길(app `load`)만 쓴다 — 여행 하나가 걸렸다고 나머지를 버리지 않는다.
   * 전에는 1만 자 넘는 메모 하나(저장할 때는 길이를 보지 않았다)나 101번째 여행이 다음 실행에서 저장소 전체를 거절시켜
   * 모든 여행이 샘플로 덮였다(2026-12-28 검토). 길이만 넘은 문자열은 허용 길이까지 남기고(`repaired`), 그래도 못 읽는
   * 여행만 뺀다(`rejected`). 여행 수 한도로는 빼지 않는다 — 멀쩡한 여행을 목록에서 지우느니 넘긴 채로 연다(로그인 병합·충돌 사본은
   * 한도를 넘길 수 있고, 크기는 `storeBytes`가 묶는다). 원문은 부르는 쪽이 백업한다 — 여기서는 저장하지 않는다.
   * @param {string|null} text @param {{salvage?:boolean}=} options
   * @returns {{ok:true,value:any,rejected?:{name:string,error:string}[],repaired?:string[]}|{ok:false,error:string}}
   */
  function parseStorePayload(text,options){
    if(!text) return {ok:false,error:'저장 데이터가 없어요'};
    if(_utf8Bytes(text)>TC_LIMITS.storeBytes) return {ok:false,error:'저장 데이터가 허용 크기를 초과했어요'};
    const salvage=!!(options&&options.salvage);
    try{
      const raw=JSON.parse(text);
      if(!raw||typeof raw!=='object'||!Array.isArray(raw.trips)||!raw.trips.length) return {ok:false,error:'저장소 형식이 올바르지 않아요'};
      if(!salvage&&raw.trips.length>TC_LIMITS.trips) return {ok:false,error:'저장소 형식이 올바르지 않아요'};
      const out=Object.assign({},raw), trips=[];
      /** @type {{name:string,error:string}[]} */ const rejected=[];
      /** @type {string[]} */ const repaired=[];
      /** @param {any} t */
      const nameOf=t=>(t&&typeof t==='object'&&typeof t.name==='string'&&t.name.trim())? t.name.trim().slice(0,80) : '이름 없는 여행';
      for(const trip of raw.trips){
        let result=validateTripPayload(trip);
        if(!result.ok&&!salvage) return result;
        if(!result.ok&&_clampLongStrings(trip)){
          result=validateTripPayload(trip);
          if(result.ok) repaired.push(nameOf(result.value));
        }
        if(!result.ok){ rejected.push({name:nameOf(trip),error:result.error}); continue; }
        trips.push(result.value);
      }
      if(!trips.length) return {ok:false,error:rejected.length? rejected[0].error : '저장소 형식이 올바르지 않아요'};
      out.trips=trips;
      if(salvage&&(rejected.length||repaired.length)){
        if(typeof out.activeId!=='string'||!trips.some(t=>t.id===out.activeId)) out.activeId=trips[0].id;
        return {ok:true,value:out,rejected,repaired};
      }
      if(typeof out.activeId!=='string'||!trips.some(t=>t.id===out.activeId)) out.activeId=trips[0].id;
      return {ok:true,value:out};
    }catch(_){ return {ok:false,error:'저장 JSON 형식이 올바르지 않아요'}; }
  }

  /** @param {any} s @returns {any} */
  function normalizeSpot(s){
    s = (s && typeof s==='object') ? Object.assign({}, s) : {};
    s.name=_str(s.name); s.city=_str(s.city).trim()||'기타'; s.desc=_str(s.desc);
    // 좌표는 숫자·숫자 문자열만 인정한다. +null·+''는 0이라 '위치 없음'(lat:null — normalizeSpot
    // 자신의 출력 형식)이 재로드 정규화에서 (0,0) 실좌표로 둔갑해 동선·ETA를 오염시켰다.
    const num=(/**@type {any}*/v)=>{ if(typeof v==='number') return v; if(typeof v==='string' && v.trim()!=='') return +v; return NaN; };
    const lat=num(s.lat), lng=num(s.lng);
    if(_fin(lat)&&_fin(lng)&&lat>=-90&&lat<=90&&lng>=-180&&lng<=180){ s.lat=lat; s.lng=lng; }
    else { s.lat=null; s.lng=null; }
    if(_hm(s.at)===undefined) delete s.at;
    if(_hm(s.bookAt)===undefined) delete s.bookAt;
    if(s.admission!=null){ const admission=normalizeAdmission(s.admission); if(admission) s.admission=admission; else delete s.admission; }
    if(s.nights!=null){ if(_fin(s.nights)) s.nights=Math.min(TC_LIMITS.days,Math.max(1,Math.round(+s.nights))); else delete s.nights; }   // 숙소 연박 수
    if(s.stayMin!=null){ if(_fin(s.stayMin)) s.stayMin=Math.max(0,Math.round(+s.stayMin)); else delete s.stayMin; }
    normalizeCostFields(s,'cost');
    if(s.cur!=null && _CURS.indexOf(s.cur)<0) delete s.cur;                 // 알 수 없는 통화 → 기본(KRW 취급)
    if(s.legMode!=null && _MODES.indexOf(s.legMode)<0) delete s.legMode;    // 알 수 없는 구간 수단 → 일정 기본
    if(s.bookUrl!=null && typeof s.bookUrl!=='string') delete s.bookUrl;
    if(s.bookingId!=null && !(typeof s.bookingId==='string' && _ID_RE.test(s.bookingId))) delete s.bookingId;   // 예약 추적 연결 (불량 id 제거)
    // 렌터카 픽업·반납 지점 연결 (불량 id 제거) — bookingId와 같은 규칙
    for(const k of /** @type {const} */(['carPickupId','carReturnId']))
      if(s[k]!=null && !(typeof s[k]==='string' && _ID_RE.test(s[k]))) delete s[k];
    if(s.placeId!=null && !(typeof s.placeId==='string' && /^[A-Za-z0-9_-]{5,200}$/.test(s.placeId))) delete s.placeId;   // 구글 Place ID (호텔 identity)
    if(s.kakaoId!=null && !(typeof s.kakaoId==='string' && _KAKAO_ID_RE.test(s.kakaoId))) delete s.kakaoId;   // 카카오 장소 ID (국내 바로 길찾기)
    if(s.cat!=null && _CAT_IDS.indexOf(s.cat)<0) delete s.cat;              // 알 수 없는 카테고리 → 미지정(이름 추론으로 폴백)
    if(s.hours!=null && !(Array.isArray(s.hours)&&s.hours.every((/**@type{any}*/h)=>h&&_fin(h.d)&&_fin(h.o)&&_fin(h.c)))) delete s.hours;
    // 실행 상태·중요도 (Adaptive: 상태 계산·재구성 보호). 기본값(PLANNED/false)은 저장하지 않는다 — 공유 링크 크기
    if(s.status!=null && _STATUS.indexOf(s.status)<0) delete s.status;
    if(s.status==='PLANNED') delete s.status;
    if(s.must!=null){ if(s.must) s.must=true; else delete s.must; }
    if(s.opt!=null){ if(s.opt) s.opt=true; else delete s.opt; }
    // 둘은 3단 우선순위의 내부 표현이라 **함께 켜질 수 없다.** 가져온 JSON이 둘 다 들고 오면
    // 지키는 쪽(must)을 남긴다 — 재구성이 지워 버리는 것보다 남기는 쪽이 덜 잃는다.
    if(s.must && s.opt) delete s.opt;
    // 참여자(§26): 없거나 비면 **모든 여행자**다 — 기본값을 저장하지 않는다(공유 링크 크기).
    // 중복·불량 id는 버리고, 상한을 넘으면 자른다. 순서는 안정적으로 둔다(렌더마다 이름 순서가 바뀌지 않게).
    if(s.who!=null){
      if(Array.isArray(s.who)){
        /** @type {string[]} */ const who=[]; const seen=new Set();
        for(const v of s.who){
          if(typeof v!=='string' || !_UUID_RE.test(v) || seen.has(v)) continue;
          seen.add(v); who.push(v); if(who.length>=_WHO_MAX) break;
        }
        if(who.length) s.who=who; else delete s.who;
      } else delete s.who;
    }
    // 분리 묶음(§25): 같은 키를 가진 장소들이 **같은 시간대에 나란히** 일어난다.
    if(s.split!=null && !(typeof s.split==='string' && _ID_RE.test(s.split))) delete s.split;
    // 합류(§27): 갈라졌던 사람들이 다시 만나는 지점. 표시일 뿐이고 시각은 타임라인이 정한다.
    if(s.reunion!=null){ if(s.reunion) s.reunion=true; else delete s.reunion; }
    if(s.staffShow!=null){ const value=normalizeStaffShow(s.staffShow); if(value) s.staffShow=value; else delete s.staffShow; }
    if(s.choice!=null){
      if(spotChoiceError(s)) delete s.choice;
      else {
        const alternate=Object.assign({},s.choice.alternative);
        delete alternate.choice;
        for(const key of ['at','who','split','reunion','must','opt']) delete alternate[key];
        s.choice=Object.assign({},s.choice,{version:1,alternative:normalizeSpot(alternate)});
        if(!s.choice.decideBy) delete s.choice.decideBy;
      }
    }
    return s;
  }

  /** 한 칸의 현재 장소만 계산한다. 다른 선택지를 별도의 spots에 추가하지 않는다.
   * @param {any} spot @returns {string|null} */
  function spotChoiceError(spot){
    const choice=spot&&spot.choice;
    if(choice==null) return null;
    if(!choice||typeof choice!=='object'||Array.isArray(choice)||choice.version!==1||!['PENDING','SELECTED'].includes(choice.state)) return '선택지 형식이 올바르지 않아요';
    const alternate=choice.alternative;
    if(!alternate||typeof alternate!=='object'||Array.isArray(alternate)||alternate.choice!=null) return '선택지는 두 장소까지 담을 수 있어요';
    for(const s of [spot,alternate]){
      if(!_str(s.name).trim()||_str(s.name).trim().length>240) return '선택지 이름을 240자 안에서 입력해 주세요';
      if(s.stay||s.cat==='stay'||s.bookingId||s.carPickupId||s.carReturnId) return '숙소·예약·렌터카 연결 장소는 선택지로 묶을 수 없어요';
      if(s.status&&s.status!=='PLANNED'&&(s===alternate||choice.state==='PENDING')) return '이미 완료하거나 건너뛴 장소는 선택지로 묶을 수 없어요';
      if(s.payState==='PAID'&&(s===alternate||choice.state==='PENDING')) return '이미 낸 비용이 있는 장소는 선택지로 바꿀 수 없어요';
    }
    if(choice.decideBy!=null&&choice.decideBy!==''&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(choice.decideBy)) return '결정 시각은 HH:MM 형식이어야 해요';
    const firstBooking=[spot.bookAt,alternate.bookAt].filter(value=>typeof value==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(value)).sort()[0];
    if(choice.decideBy&&firstBooking&&choice.decideBy>firstBooking) return '결정 시각은 가장 이른 예약·입장 시각보다 늦을 수 없어요';
    const sameId=(spot.placeId&&spot.placeId===alternate.placeId)||(spot.kakaoId&&spot.kakaoId===alternate.kakaoId);
    const sameName=_str(spot.name).trim().toLowerCase()===_str(alternate.name).trim().toLowerCase()&&_str(spot.city)===_str(alternate.city)&&spot.lat===alternate.lat&&spot.lng===alternate.lng;
    if(sameId||sameName) return '서로 다른 두 장소를 골라 주세요';
    return _shapeError({days:[{spots:[alternate]}]});
  }

  /** 범위는 이 칸의 체류·입력 비용만이다. 다른 동선 전체를 계산한 것처럼 표시하지 않는다.
   * @param {any} spot @returns {any} */
  function spotChoiceSummary(spot){
    const choice=spot&&spot.choice;
    if(!choice||spotChoiceError(spot)) return null;
    const alternate=choice.alternative;
    const a=costAmountOf(spot),b=costAmountOf(alternate);
    const currency=spot.cur||'KRW',otherCurrency=alternate.cur||'KRW';
    const comparable=a!==null&&b!==null&&_CURS.includes(currency)&&currency===otherCurrency&&!spot.costPartial&&!alternate.costPartial;
    const stayKnown=typeof spot.stayMin==='number'&&Number.isFinite(spot.stayMin)&&spot.stayMin>=0&&typeof alternate.stayMin==='number'&&Number.isFinite(alternate.stayMin)&&alternate.stayMin>=0;
    return {state:choice.state,alternativeName:_str(alternate.name),decideBy:choice.decideBy||null,
      stayMinutes:stayKnown?{min:Math.round(Math.min(spot.stayMin,alternate.stayMin)),max:Math.round(Math.max(spot.stayMin,alternate.stayMin))}:null,
      cost:comparable?{min:Math.min(a,b),max:Math.max(a,b),currency}:null,totalsBasis:'CURRENT_OPTION'};
  }

  /** 현장에서 보여줄 원문은 사용자가 확인한 값이다. 알 수 없는 안전한 키는 보존한다.
   * @param {any} value @returns {any} */
  function normalizeStaffShow(value){
    if(!value||typeof value!=='object'||Array.isArray(value)) return undefined;
    const out=Object.assign({},value);
    for(const [key,limit] of /** @type {[string,number][]} */([['localName',240],['address',500],['bookingName',160]])){
      const text=typeof out[key]==='string'?out[key].trim().slice(0,limit):'';
      if(text) out[key]=text; else delete out[key];
    }
    return Object.keys(out).length?out:undefined;
  }
  /**
   * 무료 취소 — true(가능) · false(불가) · null(모름). 2026-10-03 전에는 웹 체크박스·앱 토글이라 건드리지 않은 예약도
   * `refundable:false`로 저장됐다 — 그 false는 '불가'라고 고른 것과 구별되지 않는다. 그래서 **불가는 사람이 고른 표시
   * (`refundableSet`)가 있을 때만** 불가이고, 표시 없는 false는 모름이다. 가능(true)은 언제나 사람이 켠 것이라 그대로다.
   * 기한(`freeCancelUntil`)만 있는 구버전 예약은 가능이다. iOS `TripBooking.refundable`·price.js가 같은 규칙이다.
   * @param {any} b @returns {boolean|null}
   */
  function refundableOf(b){
    if(!b) return null;
    if(b.refundable===true) return true;
    if(b.refundable===false && b.refundableSet===true) return false;
    return b.freeCancelUntil? true : null;
  }
  /** 비용 정보만 걷고 장소 신원·일정·연결은 남긴다. @param {any} spot */
  function clearSpotCost(spot){
    for(const key of ['cost','costKind','cur','costBasis','costPeople','costPartial','payState','paidOn','photos']) delete spot[key];
  }
  /** 장소에서 비용을 지울 때 연결 예약도 같은 범위로 갱신한다.
   * @param {any} trip @param {number} di @param {number} si @param {boolean} includingSource */
  function deleteSpotCost(trip,di,si,includingSource){
    const spot=trip.days?.[di]?.spots?.[si]; if(!spot) return;
    const ids=[...new Set(['bookingId','carPickupId','carReturnId'].map(key=>spot[key]).filter(Boolean))];
    if(ids.length) ids.forEach(id=>deleteBookingCost(trip,id,includingSource));
    else if(includingSource) trip.days[di].spots.splice(si,1);
    else clearSpotCost(spot);
  }
  /** 예약 비용 삭제의 두 범위. 같은 예약의 장소 금액도 함께 갱신한다.
   * @param {any} trip @param {string} id @param {boolean} includingSource */
  function deleteBookingCost(trip,id,includingSource){
    for(const day of trip.days||[]) {
      day.spots=(day.spots||[]).filter((/** @type {any} */ spot)=>{
        if(!['bookingId','carPickupId','carReturnId'].some(key=>spot[key]===id)) return true;
        if(includingSource) return false;
        clearSpotCost(spot); return true;
      });
    }
    if(includingSource){
      trip.bookings=(trip.bookings||[]).filter((/** @type {any} */ b)=>b.id!==id);
      if(!trip.bookings.length) delete trip.bookings;
    }
    else {
      const booking=(trip.bookings||[]).find((/** @type {any} */ b)=>b.id===id);
      if(booking){
        for(const key of ['cur','payState','paidOn','photos','cancelFee']) delete booking[key];
        booking.price=null; booking.track=false;
      }
    }
  }

  /**
   * 항공편 한 구간 — `{date, code, dep, arr, depAt, arrAt}`. 날짜(YYYY-MM-DD)가 있어야 그날 일정에 놓이고, 편명·공항·시각 중
   * 하나는 있어야 구간이다. 시각은 HH:MM만, 글자는 앞뒤 공백을 걷고 자른다. 모르면 null.
   * @param {any} x @returns {{date:string,code:string,dep:string,arr:string,depAt?:string,arrAt?:string}|null}
   */
  function normalizeFlightSegment(x){
    if(!x||typeof x!=='object'||Array.isArray(x)) return null;
    const date=_str(x.date); if(!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
    /** @type {{date:string,code:string,dep:string,arr:string,depAt?:string,arrAt?:string}} */
    const seg={date, code:_str(x.code).trim().slice(0,20), dep:_str(x.dep).trim().slice(0,60), arr:_str(x.arr).trim().slice(0,60)};
    const depAt=_hm(x.depAt), arrAt=_hm(x.arrAt);
    if(depAt) seg.depAt=depAt; if(arrAt) seg.arrAt=arrAt;
    return (seg.code||seg.dep||seg.arr||depAt||arrAt)? seg : null;
  }
  /**
   * 그 날의 항공편 — 일자에 적힌 옛 항공편(`day.flight`)과, 항공 예약의 구간 중 그 날짜인 것(2026-10-04).
   * 좌표가 없어 동선·ETA·지도에는 넣지 않는다(렌터카 픽업·반납과 같다). 같은 편(편명·출발·도착)이 둘 다 있으면 예약 쪽 하나만.
   * 출발 시각 순(시각 없는 것은 뒤)이다. 웹 일자 카드·서버 하루치(`DayPlanDay.flights`)가 같은 결과를 쓴다.
   * @param {any} trip @param {number} di
   * @returns {{code:string,dep:string,arr:string,depAt:string,arrAt:string,bookingId:string|null}[]}
   */
  function dayFlights(trip, di){
    const days=(trip&&Array.isArray(trip.days))? trip.days : [], day=days[di];
    if(!day) return [];
    /** @type {{code:string,dep:string,arr:string,depAt:string,arrAt:string,bookingId:string|null}[]} */ const out=[];
    const n=_dayNum(trip.start), iso=n===null? '' : new Date((n+di)*86400000).toISOString().slice(0,10);
    if(iso) for(const b of Array.isArray(trip.bookings)? trip.bookings : []){
      if(!b||b.type!=='flight'||!Array.isArray(b.segments)) continue;
      for(const sg of b.segments){ const g=normalizeFlightSegment(sg); if(g&&g.date===iso) out.push({code:g.code,dep:g.dep,arr:g.arr,depAt:g.depAt||'',arrAt:g.arrAt||'',bookingId:_str(b.id)}); }
    }
    const f=day.flight;
    if(f&&typeof f==='object'){
      const own={code:_str(f.code).trim(),dep:_str(f.dep).trim(),arr:_str(f.arr).trim(),depAt:_hm(f.depAt)||'',arrAt:_hm(f.arrAt)||'',bookingId:null};
      const same=out.some(x=>x.code===own.code&&x.dep===own.dep&&x.arr===own.arr);
      if((own.code||own.dep||own.arr||own.depAt||own.arrAt)&&!same) out.push(own);
    }
    return out.sort((a,b)=>(a.depAt||'99:99').localeCompare(b.depAt||'99:99'));
  }
  /**
   * 여행 첫날에 **도착하는** 항공편의 도착 시각(HH:MM) — 없으면 ''. 그날 항공편(`dayFlights`) 중 도착 시각이 적힌 것의
   * 가장 늦은 값이다(환승이면 마지막 도착). 출발보다 도착이 이른 편은 다음 날 도착이라 세지 않는다.
   * @param {any} trip @returns {string}
   */
  function firstDayArrivalAt(trip){
    let at='';
    for(const f of dayFlights(trip,0)){
      if(!f.arrAt||(f.depAt&&parseHM(f.depAt)>parseHM(f.arrAt))) continue;
      if(!at||parseHM(f.arrAt)>parseHM(at)) at=f.arrAt;
    }
    return at;
  }
  /**
   * 첫날이 공항 도착이면 그날 시작 시각을 도착 시각으로 맞춘다(2027-01-01). 항공편을 저장한 **직후** 부르고, 저장 전의
   * 도착 시각(`before` = 저장 전 `firstDayArrivalAt`)과 달라졌을 때만 바꾼다 — 금액만 고친 저장이 사람이 고친 시작 시각을
   * 되돌리지 않게. 바꿨으면 그 시각, 아니면 ''.
   * @param {any} trip @param {string} before @returns {string}
   */
  function applyArrivalStart(trip, before){
    const at=firstDayArrivalAt(trip), day=trip&&Array.isArray(trip.days)? trip.days[0] : null;
    if(!at||at===before||!day||day.startAt===at) return '';
    day.startAt=at;
    return at;
  }
  /** 예약(가격 추적) 항목 정규화 — id가 불량하면 항목째 버린다(참조·inline onclick 안전) @param {any} b @returns {any} */
  function normalizeBooking(b){
    if(!b || typeof b!=='object' || Array.isArray(b)) return null;
    if(typeof b.id!=='string' || !_ID_RE.test(b.id)) return null;
    b=Object.assign({},b);
    b.type=(b.type==='car'||b.type==='flight')? b.type:'hotel';
    b.title=_str(b.title).trim()||'예약';
    b.provider=_str(b.provider);
    if(b.url!=null && typeof b.url!=='string') delete b.url;
    b.price=b.price===null? null : _fin(b.price)? Math.min(Math.max(0,moneyAmount(+b.price,b.cur)),TC_LIMITS.cost):0;
    if(b.cur!=null && _CURS.indexOf(b.cur)<0) delete b.cur;                 // 알 수 없는 통화 → 기본(KRW 취급)
    const iso=(/**@type {any}*/v)=>/^\d{4}-\d{2}-\d{2}$/.test(_str(v));
    if(!iso(b.start)) delete b.start;
    if(!iso(b.end)) delete b.end;
    // 항공편 구간(2026-10-04) — 편명·공항·시각은 항공 예약에 산다(전에는 일자 편집의 day.flight였다). 날짜 없는 구간은 어느 날에도 못 놓는다
    if(b.segments!=null){
      const segs=(b.type==='flight'&&Array.isArray(b.segments)? b.segments : []).map(normalizeFlightSegment).filter(Boolean).slice(0,8);
      if(segs.length) b.segments=segs; else delete b.segments;
    }
    if(!iso(b.freeCancelUntil)) delete b.freeCancelUntil;
    if(b.cancelFee!=null){ if(_fin(b.cancelFee)) b.cancelFee=Math.min(Math.max(0,moneyAmount(+b.cancelFee,b.cur)),TC_LIMITS.cost); else delete b.cancelFee; }
    // 조건 매칭용 필드 — 투숙 조건·환불·조식·객실명. 미입력(undefined)은 '모름'으로 보존한다
    if(b.adults!=null){ if(_fin(b.adults)) b.adults=Math.min(8,Math.max(1,Math.round(+b.adults))); else delete b.adults; }
    if(b.rooms!=null){ if(_fin(b.rooms)) b.rooms=Math.min(4,Math.max(1,Math.round(+b.rooms))); else delete b.rooms; }
    if(b.roomName!=null){ const r=(typeof b.roomName==='string'? b.roomName:'').trim().slice(0,120); if(r) b.roomName=r; else delete b.roomName; }
    if(b.breakfast!=null) b.breakfast=!!b.breakfast;
    // 예약번호 — iOS `TripBooking.confirmation`과 같은 키(웹 편집기도 이 키로 쓴다, 2026-10-03). 글자로만 담는다
    if(b.confirmation!=null){
      const c=(typeof b.confirmation==='string'? b.confirmation : (typeof b.confirmation==='number'&&isFinite(b.confirmation))? String(b.confirmation) : '').trim().slice(0,120);
      if(c) b.confirmation=c; else delete b.confirmation;
    }
    if(b.refundable==null){ if(b.freeCancelUntil) b.refundable=true; }   // 구버전: 무료취소 기한만 있던 예약
    else b.refundable=!!b.refundable;
    if(b.refundable==null || b.refundableSet!==true) delete b.refundableSet;   // 사람이 가능/불가를 골랐다는 표시 — refundableOf
    if(b.ptoken!=null && !(typeof b.ptoken==='string' && /^[A-Za-z0-9_=-]{4,300}$/.test(b.ptoken))) delete b.ptoken;   // provider property 매핑 캐시
    if(b.enName!=null){ const en=(typeof b.enName==='string'? b.enName:'').trim().slice(0,160); if(en) b.enName=en; else delete b.enName; }   // 시세 조회용 영문명 캐시
    if(b.saved!=null){ if(_fin(b.saved)) b.saved=Math.min(Math.max(0,Math.round(+b.saved)),TC_LIMITS.cost); else delete b.saved; }   // 재예약으로 실제 절약한 누적액
    // 렌터카 조건 필드 — 시장가 비교(carMatchQuality)의 기준. 미입력(undefined)은 '모름'으로 보존
    if(b.type==='car'){
      const cs=(/**@type {any}*/v,/**@type {number}*/n)=>{ const t=(typeof v==='string'?v:'').trim().slice(0,n); return t; };
      for(const k of /** @type {const} */(['carPickup','carReturn'])){ if(b[k]!=null){ const v=cs(b[k],120); if(v) b[k]=v; else delete b[k]; } }
      for(const k of /** @type {const} */(['carPickupCode','carReturnCode'])){ if(b[k]!=null){ const v=cs(b[k],3).toUpperCase(); if(/^[A-Z]{3}$/.test(v)) b[k]=v; else delete b[k]; } }
      for(const k of /** @type {const} */(['carPickupTime','carReturnTime'])){ if(b[k]!=null){ if(_hm(b[k])===undefined) delete b[k]; } }
      if(b.carClass!=null){ const v=cs(b.carClass,40); if(v) b.carClass=v; else delete b.carClass; }
      if(b.transmission!=null && b.transmission!=='automatic' && b.transmission!=='manual') delete b.transmission;
      if(b.mileage!=null && b.mileage!=='UNLIMITED' && b.mileage!=='LIMITED') delete b.mileage;
      if(b.insurance!=null && b.insurance!=='BASIC' && b.insurance!=='CDW' && b.insurance!=='FULL') delete b.insurance;
      if(b.deposit!=null){ if(_fin(b.deposit)) b.deposit=Math.min(Math.max(0,Math.round(+b.deposit)),TC_LIMITS.cost); else delete b.deposit; }
      if(b.driverAge!=null){ if(_fin(b.driverAge)) b.driverAge=Math.min(99,Math.max(18,Math.round(+b.driverAge))); else delete b.driverAge; }
    }
    b.track=b.track!==false;   // 기본 추적 on
    if(b.payState!=null&&!COST_PAY_STATES.includes(b.payState)) delete b.payState;   // 결제함(PAID)만 뜻이 있다 — 없으면 예약
    if(!iso(b.paidOn)) delete b.paidOn;                                            // 결제(예정)일 — 날짜만으로 결제 상태를 단정하지 않는다
    normalizePhotoRefs(b);                                                         // 영수증 사진 참조 — 비용 항목과 같은 규칙
    if(b.staffShow!=null){ const value=normalizeStaffShow(b.staffShow); if(value) b.staffShow=value; else delete b.staffShow; }
    return b;
  }
  /** @param {any} d @returns {any} */
  function normalizeDay(d){
    d = (d && typeof d==='object') ? Object.assign({}, d) : {};
    d.title=_str(d.title); d.drive=_str(d.drive); d.note=_str(d.note);
    if(_MODES.indexOf(d.mode)<0) d.mode='car';
    if(_MODES.indexOf(d.returnMode)<0) delete d.returnMode;
    d.spots = Array.isArray(d.spots)? d.spots.map(normalizeSpot) : [];
    if(d.budget!=null){
      if(typeof d.budget==='object'&&!Array.isArray(d.budget)&&_fin(d.budget.amount)){
        d.budget=Object.assign({},d.budget); normalizeCostFields(d.budget,'amount');
      } else delete d.budget;
    }
    if(d.costItems!=null) d.costItems=normalizeCostItems(d.costItems);
    if(_hm(d.startAt)===undefined) delete d.startAt;                        // parseHM이 없으면 09:00 기본
    if(d.startPolicy!=null && d.startPolicy!=='none') delete d.startPolicy;  // 알 수 없는 정책 → 기본(previous)
    if(d.timeZone!=null && !validTimeZone(d.timeZone)) delete d.timeZone;
    if(d.flight!=null){
      if(typeof d.flight!=='object'){ delete d.flight; }
      else { const f=d.flight; f.code=_str(f.code); f.dep=_str(f.dep); f.arr=_str(f.arr);
        if(_hm(f.depAt)===undefined) delete f.depAt; if(_hm(f.arrAt)===undefined) delete f.arrAt; }
    }
    return d;
  }
  /** 비용 항목 목록(하루 `day.costItems` · 여행 `trip.costItems`) — 불량 항목은 버리고 100개까지. 같은 규칙을 두 곳이 쓴다.
   * @param {any} list @returns {any[]} */
  function normalizeCostItems(list){
    return (Array.isArray(list)?list:[]).filter((/**@type{any}*/i)=>i&&typeof i==='object'&&!Array.isArray(i)&&typeof i.id==='string'&&_ID_RE.test(i.id)).slice(0,100).map((/**@type{any}*/i)=>{
      const item=Object.assign({},i); item.title=_str(item.title); normalizeCostFields(item,'amount');
      if(!COST_CATEGORIES.includes(item.kind)) item.kind='OTHER';
      return item;
    });
  }
  /** 새 비용 필드만 정규화하며 알 수 없는 필드는 그대로 남긴다. @param {any} item @param {string} field */
  function normalizeCostFields(item,field){
    if(item[field]!=null){ if(_fin(item[field])) item[field]=Math.min(TC_LIMITS.cost,Math.max(0,moneyAmount(+item[field],item.cur))); else delete item[field]; }
    if(item.cur!=null&&!_CURS.includes(item.cur)) delete item.cur;
    if(item.costBasis!=null&&!['ENTERED','TOTAL','PER_PERSON'].includes(item.costBasis)) delete item.costBasis;
    if(item.costPeople!=null){ if(Number.isInteger(item.costPeople)) item.costPeople=Math.min(100,Math.max(1,item.costPeople)); else delete item.costPeople; }
    if(item.costPartial!==true) delete item.costPartial;
    // 결제 상태 — '예약해 둔 돈'과 '이미 낸 돈'은 다른 질문이다. 모르는 값은 미구분으로 떨어뜨린다
    if(item.payState!=null&&!COST_PAY_STATES.includes(item.payState)) delete item.payState;
    // 낸 날짜(가계부 정렬용) — 날짜 모양이 아니면 버린다
    if(item.paidOn!=null&&!/^\d{4}-\d{2}-\d{2}$/.test(_str(item.paidOn))) delete item.paidOn;
    if(item.scheduledOn!=null&&_dayNum(item.scheduledOn)===null) delete item.scheduledOn;
    normalizePhotoRefs(item);
  }
  /** 영수증·품목 사진은 **참조만** 싣는다(원본 이미지는 문서에 넣지 않는다 — 동기화 본문이 부풀고 공유 링크가 터진다).
   * 비용 항목과 예약이 같은 규칙을 쓴다. @param {any} item */
  function normalizePhotoRefs(item){
    if(item.photos!=null){
      const photos=(Array.isArray(item.photos)?item.photos:[])
        .filter((/**@type{any}*/r)=>typeof r==='string'&&r.trim()!==''&&r.length<=_PHOTO_REF_MAX)
        .slice(0,_PHOTOS_MAX);
      if(photos.length) item.photos=photos; else delete item.photos;
    }
  }
  // 여행 준비 메모(비자·입국·교통·특산품…). **여행 문서에 넣는다** — 일행이 같이 보고 같이 고쳐야 하므로
  // 기기 로컬(tripcanvas_cfg)도, 개인 소유인 여행 기록(trip_memories)도 아니다. 분류는 값만 정하고
  // 화면 이름은 웹·앱이 각자 붙인다(계약에 라벨을 싣지 않는다).
  const TRIP_NOTE_CATEGORIES=['VISA','ENTRY','TRANSPORT','MONEY','COMM','SHOPPING','PACKING','HEALTH','ETC'];
  const _NOTES_MAX=200;
  /** 메모 한 건. 제목·본문이 모두 비면 남기지 않는다(빈 줄이 동기화·공유 링크를 차지할 이유가 없다).
   * @param {any} n @returns {any} */
  function normalizeTripNote(n){
    if(!n || typeof n!=='object' || Array.isArray(n)) return null;
    if(typeof n.id!=='string' || !_ID_RE.test(n.id)) return null;
    const note=Object.assign({},n);
    note.title=_str(note.title).slice(0,120).trim();
    note.body=_str(note.body).slice(0,4000);
    if(!note.title && !note.body.trim()) return null;
    if(!TRIP_NOTE_CATEGORIES.includes(note.cat)) note.cat='ETC';
    if(note.done!==true) delete note.done;                      // 기본값은 저장하지 않는다
    if(note.updatedAt!=null && typeof note.updatedAt!=='string') delete note.updatedAt;
    return note;
  }

  /**
   * 여행 총예산 — 여행 설정에서 한 번 적는 `trip.budget`({amount, cur}, 2026-10-05). 금액이 없으면 예산이 없는 것이다.
   * 통화가 없거나 모르는 통화면 원화다(비용 저장 규칙과 같다). 하루 예산(`day.budget`)은 따로 정한 날의 것이고 그대로 읽는다.
   * @param {any} trip @returns {{amount:number,cur:string}|null}
   */
  function tripBudgetOf(trip){
    const b=trip&&trip.budget;
    if(!b||typeof b!=='object'||Array.isArray(b)||!_fin(b.amount)||+b.amount<0) return null;
    return {amount:+b.amount, cur:_CURS.includes(b.cur)? b.cur : 'KRW'};
  }
  /**
   * 예산 대비 — **예약과 현지 지출을 모두** 센다(`costKRW`는 전체 비용과 같은 합계를 받는다). 남은 예산은 넘으면 음수다 — 숨기지 않는다.
   * 하루 평균(`perDayKRW`)은 예산을 일수로 나눈 것이고 보여 주기만 한다(입력은 총액 하나).
   * 웹 필터바(`tripCostBreakdown`)와 서버 비용 응답(`tripCostSummary`)이 이 함수 하나를 쓴다.
   * @param {any} trip @param {number} costKRW @param {Record<string,number>} rates
   * @returns {{amount:number,currency:string,totalKRW:number,costKRW:number,remainingKRW:number,perDayKRW:number|null}|null}
   */
  function tripBudgetStatus(trip,costKRW,rates){
    const b=tripBudgetOf(trip); if(!b) return null;
    const totalKRW=Math.round(b.amount*((rates&&rates[b.cur])||1)), cost=Math.round(+costKRW||0);
    const n=((trip&&trip.days)||[]).length;
    return {amount:b.amount, currency:b.cur, totalKRW, costKRW:cost, remainingKRW:totalKRW-cost, perDayKRW:n? Math.round(totalKRW/n) : null};
  }

  /**
   * 여행 인원 — 여행 설정에서 한 번 정하고 1인 금액·예약 인원·숙박 성인 수의 **기본값**으로만 쓴다(2026-10-05).
   * 각 칸에 저장된 값이 언제나 이긴다. 정하지 않았으면 null — 2명 같은 값을 지어내지 않는다.
   * @param {any} trip @returns {number|null}
   */
  function tripPeopleOf(trip){
    const n=trip&&trip.people;
    return (Number.isInteger(n)&&n>=1&&n<=100)? n : null;
  }

  /**
   * 외부 유입(가져오기·공유·클라우드·로컬) 여행 데이터 정규화·검증. days가 없으면 복구 불가로 null.
   * @param {any} t @returns {any}
   */
  function normalizeTrip(t){
    if(!t || typeof t!=='object') return null;
    t = Object.assign({}, t);
    t.days = Array.isArray(t.days)? t.days.map(normalizeDay) : [];
    if(!t.days.length) return null;
    t.name = _str(t.name) || '여행';
    t.start = /^\d{4}-\d{2}-\d{2}$/.test(_str(t.start))? t.start : '';
    if(t.timeZone!=null && !validTimeZone(t.timeZone)) delete t.timeZone;
    if(t.colorBy!=null && t.colorBy!=='city' && t.colorBy!=='day') delete t.colorBy;
    if(t.people!=null && tripPeopleOf(t)==null) delete t.people;
    if(t.budget!=null){    // 여행 총예산 — 금액이 없으면 버리고, 금액·통화는 비용과 같은 규칙으로 다듬는다
      if(tripBudgetOf(t)){ const b=t.budget; t.budget={amount:b.amount}; if(b.cur!=null) t.budget.cur=b.cur; normalizeCostFields(t.budget,'amount'); }
      else delete t.budget;
    }
    if(t.notes!=null){      // 여행 준비 메모 — 불량 항목은 버리고, 비면 필드 생략(공유 링크 크기 절약)
      t.notes=Array.isArray(t.notes)? t.notes.map(normalizeTripNote).filter(Boolean).slice(0,_NOTES_MAX):[];
      if(!t.notes.length) delete t.notes;
    }
    if(t.bookings!=null){   // 예약(가격 추적) 목록 — 불량 항목은 버리고, 비면 필드 생략(공유 링크 크기 절약)
      t.bookings=Array.isArray(t.bookings)? t.bookings.map(normalizeBooking).filter(Boolean):[];
      if(!t.bookings.length) delete t.bookings;
    }
    if(t.costItems!=null){  // 준비한 비용(예약이 아닌 사전 지출 — 보험·유심·미리 산 입장권). 하루 항목과 같은 규칙
      t.costItems=normalizeCostItems(t.costItems);
      if(!t.costItems.length) delete t.costItems;
    }
    t.schemaVersion = TC_SCHEMA;
    return t;
  }

  /**
   * 카카오 장소 주소에서 도시(그룹) 이름을 뽑는다.
   * "서울 중구 …" → "서울" · "경기 성남시 …" → "성남" · "제주특별자치도 제주시 …" → "제주".
   * @param {string} addr 카카오 place의 address_name / road_address_name
   * @returns {string} 도시명 (판단 불가면 '')
   */
  function cityFromKakaoAddress(addr){
    const t=String(addr||'').trim().split(/\s+/).filter(Boolean);
    if(!t.length) return '';
    const one=t[0].replace(/(특별시|광역시|특별자치시|특별자치도|자치시|자치도|도)$/,'');
    if(['서울','부산','대구','인천','광주','대전','울산','세종','제주'].indexOf(one)>=0) return one;   // 광역시·특별시는 그 자체가 도시
    const two=String(t[1]||'').replace(/(시|군)$/,'');
    return two||one;
  }

  // ───────────────── 검색 결과 정규화 ─────────────────
  // 지도 SDK가 돌려준 원본을 장소(spot) 필드로 옮기는 순수 변환. 레거시와 Next 검색이 같은 결과를 내도록
  // 여기가 단일 소스다. (cityFromKakaoAddress와 규칙이 다르지만 둘 다 쓰이는 곳이 달라 합치지 않는다)

  /** 카카오 주소 → 도시명 (검색 결과용) @param {string=} addr @returns {string} */
  function cityFromKoreanAddr(addr){
    const t=(addr||'').trim().split(/\s+/); if(t.length<2) return '';
    const one=t[0], two=t[1];
    if(/(특별시|광역시|특별자치시)$/.test(one)) return one.replace(/(특별시|광역시|특별자치시)$/,'');
    return two.replace(/(시|군)$/,'') || one.replace(/(도|특별자치도)$/,'');
  }

  /**
   * 구글 Place → 표시 이름. displayName이 문자열이든 {text} 객체든 빈값이든 방어하고,
   * 비면 주소 앞부분으로 폴백한다 (신 Places API 버전/필드 차이로 이름 채움이 조용히 실패하던 문제 방어).
   * @param {any} p @returns {string}
   */
  function placeName(p){
    const dn=p&&p.displayName;
    const s=(dn&&typeof dn==='object')?(dn.text||''):(dn||'');
    return (s || String((p&&p.formattedAddress)||'').split(',')[0]||'').trim();
  }

  /** 예약 전용 문서 외에 일정·비용에 기록한 예약. 원본은 수정하지 않는다.
   * 예약 링크만 있거나 예약 상태만 있는 항목도 포함하지만 도착 시각·결제만으로는 추론하지 않는다.
   * @param {{bookings?:any[],days?:any[],costItems?:any[]}} trip
   * @returns {{source:string,dayIndex:number|null,spotIndex:number|null,item:any}[]}
   */
  function additionalReservations(trip){
    const linked=new Set((trip.bookings||[]).filter(b=>b&&typeof b.id==='string').map(b=>b.id));
    /** @type {{source:string,dayIndex:number|null,spotIndex:number|null,item:any}[]} */ const out=[];
    const hasText=(/** @type {any} */ v)=>typeof v==='string'&&v.trim().length>0;
    const reserved=(/** @type {any} */ item)=>{
      if(!item) return false;
      const admission=normalizeAdmission(item.admission);
      if(admission&&admission.personalStatus==='NOT_BOOKED') return false;
      return !!(admission&&admission.personalStatus==='BOOKED') ||
        [item.bookAt,item.bookUrl,item.confirmation,item.confirmationNumber,item.code].some(hasText)||item.payState==='RESERVED';
    };
    const hasBooking=(/** @type {any} */ item)=>[item.bookingId,item.carPickupId,item.carReturnId].some(id=>linked.has(id));
    (trip.days||[]).forEach((day,di)=>{
      (day.spots||[]).forEach((/** @type {any} */ item,/** @type {number} */ si)=>{
        if(reserved(item)&&!hasBooking(item)) out.push({source:'SPOT',dayIndex:di,spotIndex:si,item});
      });
      (day.costItems||[]).forEach((/** @type {any} */ item)=>{
        if(reserved(item)&&!hasBooking(item)) out.push({source:'DAY_COST',dayIndex:di,spotIndex:null,item});
      });
    });
    (trip.costItems||[]).forEach(item=>{
      if(reserved(item)&&!hasBooking(item)) out.push({source:'TRIP_COST',dayIndex:null,spotIndex:null,item});
    });
    return out;
  }

  // 여행 요약 표시용. 원본 spot.city는 검색·편집에 쓰이므로 덮어쓰지 않는다.
  // city에는 행정구역 종류가 없어 확인된 별칭/세부 지역만 정리한다. 모르는 지명은 보존한다.
  /** @param {string} value @returns {string} */
  function cityKey(value){
    return value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').normalize('NFC').toLowerCase().trim().replace(/\s+/g,' ');
  }
  const SUMMARY_CITY_GROUPS=[
    ['마드리드','Madrid'],
    ['세비야','Sevilla','Seville'],
    ['팔마','Palma','Palma de Mallorca'],
    ['에스텔렌츠','Estellencs'],
    ['산트 안토니 데 포르트마니','Sant Antoni de Portmany','San Antonio Abad'],
    ['산타니','Santanyí','Santañí','산타니이'],
    ['소예르','Sóller','소예르시'],
    ['코르도바','Córdoba','Cordova']
  ];
  const SUMMARY_CITY_NAMES=new Map(SUMMARY_CITY_GROUPS.flatMap(group=>group.map(name=>[cityKey(name),group[0]])));
  // 해변·항구·해안 취락은 도시 목록에서 제외 (도시 이름 자체의 Port/Cala는 제거하지 않는다).
  const SUMMARY_LOCAL_AREAS=new Set([
    'Cala Blava','칼라 블라바','Cala Santanyí','칼라 산타니','칼라 산타니이',
    'Port de Sóller','Puerto de Sóller','포르트 데 소예르','소예르 항구',
    'Sa Calobra','사 칼로브라','사 칼로브라 해변'
  ].map(cityKey));

  /** 도시 요약: 첫 등장 순서 유지, 표기 통일·중복 제거·알려진 세부 지역 제외.
   * @param {{spots?:{city?:string}[]}[]} days @returns {string[]}
   */
  function tripSummaryCities(days){
    const seen=new Set();
    /** @type {string[]} */ const cities=[];
    for(const day of days) for(const spot of day.spots||[]){
      const raw=String(spot.city||'').trim().replace(/\s+/g,' '), key=cityKey(raw);
      if(!key || key==='기타' || SUMMARY_LOCAL_AREAS.has(key)) continue;
      const name=SUMMARY_CITY_NAMES.get(key)||raw, canonical=cityKey(name);
      if(!seen.has(canonical)){ seen.add(canonical); cities.push(name); }
    }
    return cities;
  }

  /** 구글 Place addressComponents → 도시명(locality 우선) @param {any[]=} comps @returns {string} */
  function cityFromGoogle(comps){
    if(!comps||!comps.length) return '';
    const pick=(/**@type{string}*/t)=>{ const c=comps.find(x=>(x.types||[]).includes(t)); return c?(c.longText||c.shortText||''):''; };
    const loc=pick('locality'), aa1=pick('administrative_area_level_1'), aa2=pick('administrative_area_level_2');
    if(/^(tokyo|도쿄)/i.test(aa1) && loc && !/^(tokyo|도쿄)/i.test(loc)) return aa1;   // 도쿄 특별구(Minato City 등) → '도쿄'로 묶음
    return (loc||aa2||aa1||'').replace(/(특별시|광역시|특별자치시)$/,'').replace(/(시|군)$/,'');   // 한국 지명 접미사 정리
  }

  /** 구글 영업시간(regularOpeningHours) → {d:요일0=일,o:분,c:분}[] (상시영업은 d:-1) @param {any} oh @returns {any[]|null} */
  function normHours(oh){
    const ps=oh&&oh.periods; if(!ps||!ps.length) return null;
    /** @type {any[]} */ const out=[];
    for(const p of ps){
      if(p.open && !p.close){ return [{d:-1,o:0,c:1440}]; }   // 상시영업
      if(!p.open||!p.close) continue;
      out.push({d:p.open.day, o:p.open.hour*60+p.open.minute, c:p.close.hour*60+p.close.minute});
    }
    return out.length?out:null;
  }

  /**
   * 검색 실패를 원인별로 분류한다 — 사용자에게 '왜 안 됐는지'를 구분해 보여주기 위해서다
   * (인증·할당량은 관리자 일, 네트워크는 재시도할 일). 상세 원문은 호출측이 콘솔에만 남긴다.
   * @param {any} e @returns {'network'|'quota'|'auth'|'error'}
   */
  function classifySearchErr(e){
    const m=(((e&&(e.message||e.code))||e||'')+'').toLowerCase();
    if(/failed to fetch|networkerror|network error|load failed|timeout/.test(m)) return 'network';
    if(/quota|over_query|resource_exhausted|rate limit|too many/.test(m)) return 'quota';
    if(/denied|not authorized|unauthorized|forbidden|api ?key|permission|referer|referrer|invalid key/.test(m)) return 'auth';
    return 'error';
  }

  /**
   * 검색 라우팅 판단: 국내면 카카오 우선(→구글 폴백), 해외면 구글.
   * 앵커 좌표가 있으면 그 위치로, 없으면 질의에 한글이 있는지로 가른다.
   * @param {string} q @param {LatLng|null=} near @returns {boolean} 국내 검색인지
   */
  function isKoreanSearch(q, near){
    return near? inKorea(near) : /[가-힣]/.test(String(q||''));
  }

  // ───────────────── 장소 검색·장소 정체성 (2026-10-03 3차 UX 검토) ─────────────────
  // 정확한 고유명을 쳤는데 엉뚱한 곳이 조용히 담겼다(P0-1) — 기준 도시가 결과를 '좁히기만' 했고,
  // 좁힌 결과에 같은 이름이 없어도 그대로 보여 줬다. 여기 판단은 검색을 넓힐지, 사람에게 무엇을 보일지 정하는 데 쓴다.

  /** 이름 비교용 — 대소문자·공백·문장부호를 걷는다 @param {any} s @returns {string} */
  function _nameKey(s){
    return _str(s).normalize('NFKC').toLowerCase().replace(/[\s·・.,'"`’()[\]{}<>\-_/|&!?~:;]+/g,'');
  }
  /** 글자 두 개짜리 조각이 얼마나 겹치는가(0~1, Dice) @param {string} a @param {string} b @returns {number} */
  function _bigramOverlap(a,b){
    if(a.length<2||b.length<2) return 0;
    /** @param {string} s @returns {Map<string,number>} */
    const grams=s=>{ const out=new Map(); for(let i=0;i<s.length-1;i++){ const g=s.slice(i,i+2); out.set(g,(out.get(g)||0)+1); } return out; };
    const A=grams(a), B=grams(b); let hit=0;
    A.forEach((n,g)=>{ hit+=Math.min(n,B.get(g)||0); });
    return 2*hit/((a.length-1)+(b.length-1));
  }
  /**
   * 찾은 장소의 이름이 친 이름과 같은가 — 0=같다(도시 이름이 앞뒤에 붙은 것까지) · 1=비슷하다 · 2=다르다.
   * '비슷하다'는 세 글자 이상이 그대로 들어 있거나 글자 조각이 절반 넘게 겹칠 때다 — 두 글자 '우도'가
   * '우도돼지네땅콩만두'에 들어 있다고 같은 곳이 아니다. 검색을 넓힐지는 '같다'(0)만 보고 정한다:
   * '스타벅스'처럼 흔한 이름은 어디서나 '비슷한' 결과가 나온다.
   * @param {any} query @param {any} name @param {any=} city @returns {0|1|2}
   */
  function placeNameMatch(query, name, city){
    const q=_nameKey(query), n=_nameKey(name), c=_nameKey(city);
    if(!q||!n) return 2;
    if(n===q || (!!c && (n===c+q || n===q+c))) return 0;
    if((q.length>=3 && n.includes(q)) || _bigramOverlap(q,n)>=0.5) return 1;
    return 2;
  }

  /**
   * 장소 검색의 기준이 될 일정의 장소 — 그날 먼저, 없으면 가까운 날(같은 거리면 앞날). 위치나 도시가 있어야 한다.
   * ⚠️ 공항·역(교통)은 뺀다: 공항이 있는 도시(이즈미사노·인천)가 기준이 되면 도심의 장소가 엉뚱하게 잡힌다(P0-1).
   * @param {{spots?:any[]}[]} days @param {number} di @param {boolean=} sameDayOnly 그날만 본다
   * @returns {any|null}
   */
  function searchAnchorSpot(days, di, sameDayOnly){
    const list=Array.isArray(days)?days:[];
    const usable=(/**@type {any}*/ s)=>{
      if(!s||typeof s!=='object') return false;
      const cat=spotCatOf(s);
      if(cat && cat.id==='transport') return false;
      const city=_str(s.city).trim();
      return hasCoord(s) || (!!city && city!=='기타');
    };
    /** @param {number} i @returns {any|null} */
    const pick=i=>{ const d=list[i]; return (d&&Array.isArray(d.spots)&&d.spots.find(usable))||null; };
    const own=pick(di);
    if(own||sameDayOnly) return own;
    for(let k=1;k<list.length;k++){ const a=pick(di-k)||pick(di+k); if(a) return a; }
    return null;
  }

  /**
   * 일정의 다른 장소에서 얼마나 떨어진 곳인가(km) — 그날 장소가 있으면 그중 가장 가까운 곳, 없으면 여행 전체에서.
   * 파리 일정에 수천 km 떨어진 국내 결과가 확인 없이 담겼다(P0-1). 비교할 장소가 없으면 null.
   * @param {{spots?:any[]}[]} days @param {number} di @param {any} point @param {any=} skip 편집 중인 그 장소(자기와는 비교하지 않는다)
   * @returns {number|null}
   */
  function planDistanceKm(days, di, point, skip){
    if(!hasCoord(point)) return null;
    const list=Array.isArray(days)?days:[];
    const p={lat:+point.lat, lng:+point.lng};
    /** @param {any[]} spots @returns {number} */
    const nearest=spots=>{ let best=Infinity; for(const s of spots) if(s!==skip && hasCoord(s)) best=Math.min(best, haversine({lat:+s.lat,lng:+s.lng},p)); return best; };
    const own=nearest((list[di]&&list[di].spots)||[]);
    if(isFinite(own)) return own;
    const all=nearest(list.flatMap(d=>(d&&Array.isArray(d.spots))?d.spots:[]));
    return isFinite(all)? all : null;
  }

  /**
   * 이 여행이 이미 쓰는 도시 표기 — 검색 결과가 'Paris'라고 줘도 일정에 '파리'가 있으면 '파리'로 맞춘다(P2-25).
   * 한 도시가 '파리'와 'Paris'로 갈려 도시 칩이 둘이 됐다. 같은 표기(알려진 별칭 포함)면 그것이고,
   * 표기가 다르면 **문자가 다르고(한글 ↔ 그 밖) 그 도시의 장소가 15km 안에 있을 때만** 같은 도시로 본다 —
   * 둘 다 한글인 '제주'와 '서귀포'는 가까워도 다른 도시다.
   * @param {any} city @param {any} at 찾은 장소의 위치 @param {any[]} spots 이 여행의 장소들 @returns {string}
   */
  function tripCitySpelling(city, at, spots){
    const raw=_str(city).trim();
    if(!raw) return raw;
    const canon=(/**@type {string}*/ v)=>cityKey(SUMMARY_CITY_NAMES.get(cityKey(v))||v);
    const known=(Array.isArray(spots)?spots:[]).filter(s=>s&&_str(s.city).trim()&&_str(s.city).trim()!=='기타');
    const same=known.find(s=>canon(_str(s.city).trim())===canon(raw));
    if(same) return _str(same.city).trim();
    if(!hasCoord(at)) return raw;
    const hangul=(/**@type {string}*/ t)=>/[가-힣]/.test(t);
    let best='', bestKm=Infinity;
    for(const s of known){
      const c=_str(s.city).trim();
      if(!hasCoord(s) || hangul(c)===hangul(raw)) continue;
      const km=haversine({lat:+s.lat,lng:+s.lng},{lat:+at.lat,lng:+at.lng});
      if(km<bestKm){ bestKm=km; best=c; }
    }
    return (best && bestKm<=15)? best : raw;
  }

  /**
   * 이 여행의 기본 비용 통화 — 파리 여행인데 두 번째 비용 칸이 '₩ 원'으로 열려 '60'이 ₩60이 됐다(P2-26).
   * 가서 쓴 돈(장소·하루 항목)에 원화가 아닌 통화가 있으면 그중 가장 많이 쓴 것(같으면 뒤에 쓴 것),
   * 없으면 여행 단위 항목·예약에서, 그것도 없으면 원화다. 한국에서 원화로 낸 항공권이 현지 식당의
   * 기본값을 원화로 끌고 가지 않게 가서 쓴 돈을 먼저 본다. 금액이 없는 항목의 통화는 세지 않는다(0은 센다).
   * @param {any} trip @returns {string}
   */
  function tripDefaultCurrency(trip){
    const t=trip||{};
    /** @param {any[]} items @param {(x:any)=>boolean} priced @returns {string} */
    const pickFrom=(items, priced)=>{
      /** @type {Map<string,{n:number,last:number}>} */ const seen=new Map();
      let order=0;
      for(const x of items){
        if(!x||typeof x!=='object'||!priced(x)) continue;
        order++;
        const c=_CURS.indexOf(x.cur)>=0? x.cur : 'KRW';
        if(c==='KRW') continue;
        const r=seen.get(c)||{n:0,last:0}; r.n++; r.last=order; seen.set(c,r);
      }
      let best='', bn=-1, bl=-1;
      seen.forEach((r,c)=>{ if(r.n>bn||(r.n===bn&&r.last>bl)){ best=c; bn=r.n; bl=r.last; } });
      return best;
    };
    const num=(/**@type {any}*/ v)=>typeof v==='number'&&isFinite(v);
    const days=Array.isArray(t.days)?t.days:[];
    const onSite=days.flatMap((/**@type {any}*/ d)=>[...((d&&Array.isArray(d.spots))?d.spots:[]), ...((d&&Array.isArray(d.costItems))?d.costItems:[])]);
    const prep=[...(Array.isArray(t.costItems)?t.costItems:[]), ...(Array.isArray(t.bookings)?t.bookings:[])];
    return pickFrom(onSite, x=>num(x.cost)||num(x.amount))
      || pickFrom(prep, x=>num(x.amount)||(num(x.price)&&x.price>0))
      || 'KRW';
  }

  /**
   * 도착 예상 시각에 문을 안 열었다면 **왜** 안 열었는지 — 그날 쉬는지, 아직 안 열었는지, 이미 닫았는지(P2-12).
   * '🚫 영업시간 확인' 하나로는 루브르의 화요일 휴관과 '9분 일찍 도착'이 같은 말이었다. 열려 있거나 모르면 null.
   * `at`은 자정 기준 분이고 자정 마감은 1440이다(00:00으로 접으면 이른 아침처럼 읽힌다).
   * @param {any[]|null|undefined} periods normHours 결과 @param {number} weekday 0=일 @param {number} min 자정 기준 분
   * @returns {{kind:'CLOSED_DAY'}|{kind:'BEFORE_OPEN',at:number,minutes:number,reopen:boolean}|{kind:'AFTER_CLOSE',at:number,minutes:number}|null}
   */
  function hoursIssue(periods, weekday, min){
    if(isOpenAt(periods||null, weekday, min)!==false) return null;
    const today=(periods||[]).filter(p=>p&&p.d===weekday).sort((a,b)=>a.o-b.o);
    if(!today.length) return {kind:'CLOSED_DAY'};
    const next=today.find(p=>p.o>min);
    if(next) return {kind:'BEFORE_OPEN', at:next.o, minutes:next.o-min, reopen:today.some(p=>p.o<=min)};
    const closeAt=(/**@type {any}*/ p)=>p.c>p.o? p.c : p.c+1440;
    const last=today.reduce((a,p)=>closeAt(p)>closeAt(a)?p:a);
    return {kind:'AFTER_CLOSE', at:closeAt(last), minutes:min-closeAt(last)};
  }

  /**
   * 영업시간을 요일별 한 줄로 — 24시간 표기, 월요일부터. Google 문구의 '오전 12:00'(자정 마감)이 정오처럼 읽혔다(P2-12).
   * @param {any[]|null|undefined} periods normHours 결과 @returns {{d:number,text:string}[]} 정보가 없으면 빈 배열
   */
  function hoursLines(periods){
    if(!Array.isArray(periods)||!periods.length) return [];
    const fmt=(/**@type {number}*/ m)=>m===1440?'24:00':hm(m);
    const always=periods.some(p=>p&&p.d===-1);
    return [1,2,3,4,5,6,0].map(d=>{
      if(always) return {d, text:'24시간'};
      const ps=periods.filter(p=>p&&p.d===d).sort((a,b)=>a.o-b.o);
      if(!ps.length) return {d, text:'휴무'};
      return {d, text:ps.map(p=>`${fmt(p.o)}–${fmt(p.c===0? 1440 : p.c)}`).join(', ')};
    });
  }

  // ───────────────── 장소 카테고리 ─────────────────
  // 목록 순서 = 편집 모달 선택지 순서. id는 저장값이므로 바꾸면 기존 데이터가 '미지정'이 된다.
  // ── 장소 우선순위 3단 (2026-09-20) ──
  // 화면은 한 컨트롤로 고르지만 **저장은 예전 그대로** `must`/`opt` 두 플래그다 —
  // `adaptive.js`의 재구성이 그 둘을 읽어 "고정 보호 → 완료 유지 → must 보호 → opt부터 제거"를 하고,
  // 계약(`TripActivity.mustVisit`/`optional`)도 그 둘을 싣는다. 여기를 바꾸면 엔진 규칙이 흔들린다.
  //
  // ⚠️ 2026-09-20 전에는 **웹이 `opt`만, iOS가 `must`만** 편집할 수 있었다. 한쪽에서 정한 우선순위를
  //    다른 쪽에서는 보지도 바꾸지도 못했는데 엔진은 둘 다 읽어, 화면에 없는 이유로 추천이 갈렸다.
  const SPOT_PRIORITIES=Object.freeze([
    {id:'MUST',   label:'꼭 가기', hint:'일정을 다시 맞출 때 마지막까지 지킨다'},
    {id:'NORMAL', label:'보통',   hint:'기본값 — 저장하지 않는다'},
    {id:'OPT',    label:'여유 되면', hint:'시간이 모자라면 가장 먼저 빠진다'}
  ]);

  /** 장소의 우선순위. `must`와 `opt` 두 플래그를 한 값으로 읽는다. @param {any} spot @returns {'MUST'|'NORMAL'|'OPT'} */
  function spotPriorityOf(spot){
    if(spot && spot.must) return 'MUST';
    if(spot && spot.opt) return 'OPT';
    return 'NORMAL';
  }

  /**
   * 우선순위를 장소에 쓴다. 기본값(보통)은 저장하지 않고, 둘이 함께 켜지지 않게 한다.
   * 모르는 값이 오면 '보통'으로 둔다 — 담기를 실패시키지 않는다.
   * @param {any} spot @param {string|null|undefined} level @returns {any} 같은 객체
   */
  function applySpotPriority(spot, level){
    if(!spot || typeof spot!=='object') return spot;
    const id=String(level||'').toUpperCase();
    delete spot.must; delete spot.opt;
    if(id==='MUST') spot.must=true;
    else if(id==='OPT') spot.opt=true;
    return spot;
  }

  /** 우선순위 라벨(화면 문구). 모르는 값이면 빈 문자열. @param {string|null|undefined} id @returns {string} */
  function spotPriorityLabel(id){
    const key=String(id||'').toUpperCase();
    const found=SPOT_PRIORITIES.find(p=>p.id===key);
    return found? found.label : '';
  }

  const SPOT_CATS=[
    {id:'stay',      icon:'🏠', name:'숙소'},
    {id:'food',      icon:'🍽', name:'식당'},
    {id:'cafe',      icon:'☕', name:'카페'},
    {id:'sight',     icon:'🏛', name:'명소'},
    {id:'activity',  icon:'🎢', name:'액티비티'},
    {id:'shop',      icon:'🛍', name:'쇼핑'},
    {id:'transport', icon:'🚉', name:'교통'},
    {id:'nature',    icon:'🌿', name:'자연'}
  ];
  const _CAT_IDS=SPOT_CATS.map(c=>c.id);
  /** @param {any} id @returns {{id:string,icon:string,name:string}|null} */
  function spotCat(id){ return SPOT_CATS.find(c=>c.id===id)||null; }

  // 카카오 로컬의 category_group_code (분류가 없는 코드는 추론하지 않는다)
  /** @type {Record<string,string>} */
  const _KAKAO_CAT={AD5:'stay',FD6:'food',CE7:'cafe',AT4:'sight',CT1:'sight',SW8:'transport',MT1:'shop',CS2:'shop'};
  // 그룹 코드가 없는 곳은 분류 경로('여행 > 관광,명소 > 오름')로 읽는다 — 성산일출봉이 코드 없이 와서 종류가 비었다(2026-10-03 P2-24).
  // 경로의 **뒤 칸부터** 본다: '음식점 > 카페'는 카페, '음식점 > 술집 > 칵테일바'는 술집에서 식당이 된다.
  const _KAKAO_PATH=[
    ['stay',      /숙박|호텔|모텔|펜션|게스트하우스|리조트|콘도/],
    ['cafe',      /^카페|커피|디저트|제과|베이커리/],
    ['transport', /교통|공항|역$|지하철|전철|터미널|여객|항구/],
    ['activity',  /테마파크|놀이|레저|스포츠|수족관|동물원|온천|스파|체험/],
    ['nature',    /해수욕장|해변|오름|폭포|계곡|호수|수목원|휴양림|공원|^산$|^섬$|^자연/],
    ['shop',      /쇼핑|시장|백화점|아울렛|마트|상가/],
    ['sight',     /관광|명소|박물관|미술관|유적|사적|사찰|성당|교회|고궁|궁궐|왕궁|전시|문화/],
    ['food',      /음식점|식당|술집|한식|일식|중식|양식|분식/]
  ];
  /** @param {any} code @param {any=} path 카카오 category_name @returns {string|null} */
  function catFromKakao(code, path){
    const byCode=_KAKAO_CAT[String(code||'')];
    if(byCode) return byCode;
    const parts=_str(path).split('>').map(x=>x.trim()).filter(Boolean).reverse();
    for(const part of parts) for(const row of _KAKAO_PATH) if(/**@type{RegExp}*/(row[1]).test(part)) return /**@type{string}*/(row[0]);
    return null;
  }

  // 구글 Places types. 배열 순서가 우선순위 — 'store'처럼 넓은 타입은 뒤에 둬서 구체적인 게 먼저 잡히게 한다.
  const _GOOGLE_CAT=[
    ['stay',      ['lodging','hotel','motel','hostel','resort_hotel','guest_house','bed_and_breakfast','extended_stay_hotel','inn']],
    ['cafe',      ['cafe','coffee_shop','bakery','tea_house','dessert_shop','ice_cream_shop']],
    ['food',      ['restaurant','bar','pub','wine_bar','meal_takeaway','meal_delivery','fast_food_restaurant','food_court']],
    ['transport', ['airport','international_airport','train_station','subway_station','transit_station','bus_station','light_rail_station','ferry_terminal','car_rental']],
    ['nature',    ['park','national_park','state_park','beach','hiking_area','campground','garden','botanical_garden','wildlife_park']],
    ['activity',  ['amusement_park','water_park','aquarium','zoo','spa','movie_theater','stadium','arena','night_club','casino','bowling_alley','ski_resort','concert_hall','performing_arts_theater']],
    ['sight',     ['tourist_attraction','museum','art_gallery','church','mosque','synagogue','hindu_temple','place_of_worship','historical_landmark','historical_place','monument','cultural_landmark','observation_deck','plaza']],
    ['shop',      ['shopping_mall','department_store','supermarket','market','grocery_store','clothing_store','gift_shop','book_store','convenience_store']]
  ];
  /** @param {any} types @param {any} primary @returns {string|null} */
  function catFromGoogle(types, primary){
    /** @param {string} t @returns {string|null} */
    const hit=t=>{ for(const row of _GOOGLE_CAT) if(/**@type{string[]}*/(row[1]).indexOf(t)>=0) return /**@type{string}*/(row[0]); return null; };
    if(primary){ const c=hit(String(primary)); if(c) return c; }   // primaryType이 있으면 그게 그 장소의 대표 성격
    if(Array.isArray(types)) for(const row of _GOOGLE_CAT) for(const t of types) if(/**@type{string[]}*/(row[1]).indexOf(String(t))>=0) return /**@type{string}*/(row[0]);
    return null;
  }

  // 이름으로 추론 — 카테고리가 없는 기존 데이터에도 아이콘이 보이게 하는 폴백. 결과는 저장하지 않는다(표시 전용).
  // 위에서부터 먼저 걸리는 규칙이 이긴다.
  const _CAT_NAME_RULES=[
    ['stay',      /호텔|호스텔|게스트\s*하우스|민박|펜션|리조트|숙소|료칸|hotel|hostel|resort|\binn\b|b&b|airbnb|guest\s*house/i],
    ['transport', /공항|역$|역\s|터미널|정류장|선착장|항구|airport|station|terminal|\bport\b|pier/i],
    ['cafe',      /카페|커피|베이커리|제과|coffee|caf[eé]|espresso|roaster|bakery/i],
    ['food',      /식당|맛집|레스토랑|이자카야|포차|타베르나|restaurant|taberna|taverna|trattoria|osteria|bistro|\bgrill\b|\bpub\b/i],
    ['sight',     /대성당|성당|사원|신사|박물관|미술관|궁전|왕궁|고궁|유적|전망대|기념관|알카사르|광장|museum|cathedral|basilica|church|temple|shrine|palace|castle|alcazar|mezquita|monument|memorial|gallery|mirador|plaza|square/i],
    ['nature',    /공원|해변|해수욕장|계곡|폭포|호수|정원|수목원|park|beach|playa|garden|lake|falls|trail/i],
    ['activity',  /수족관|동물원|놀이공원|테마파크|스파|온천|공연|극장|경기장|스타디움|aquarium|\bzoo\b|amusement|theme\s*park|\bspa\b|theat(er|re)|stadium|arena/i],
    ['shop',      /시장|백화점|아울렛|쇼핑|마트|market|mercado|\bmall\b|outlet|bazaar/i]
  ];
  /** @param {any} name @returns {string|null} */
  function catFromName(name){
    const s=_str(name); if(!s) return null;
    for(const row of _CAT_NAME_RULES) if(/**@type{RegExp}*/(row[1]).test(s)) return /**@type{string}*/(row[0]);
    return null;
  }

  /**
   * 표시할 카테고리 — 명시값 → 🏠 숙소 플래그 → 이름 추론 순. 추론분은 저장하지 않는다.
   * @param {any} s @returns {{id:string,icon:string,name:string}|null}
   */
  function spotCatOf(s){
    if(!s || typeof s!=='object') return null;
    const c=spotCat(s.cat) || (s.stay? spotCat('stay') : spotCat(catFromName(s.name)));
    // 교통은 한 분류지만 공항에 🚉(기차)를 붙이면 뜻이 어긋난다(2026-10-02 UX 검토) — 분류(id)는 그대로, 표시 기호만 바꾼다
    if(c && c.id==='transport' && /공항|airport|\([A-Z]{3}\)/i.test(_str(s.name))) return {id:c.id, icon:'✈️', name:c.name};
    return c;
  }

  /**
   * 날짜 표기는 하나다 — `M/D (요일)`. 일자 머리글·여행 목록·붙여넣기 미리보기가 같은 모양을 쓴다.
   * UTC로 읽어 기기 시간대가 요일을 밀지 않게 한다. 못 읽으면 빈 문자열.
   * @param {any} iso YYYY-MM-DD @returns {string}
   */
  function mdLabel(iso){
    const s=_str(iso);
    if(!/^\d{4}-\d{2}-\d{2}$/.test(s)) return '';
    const t=Date.parse(s+'T00:00:00Z'); if(!isFinite(t)) return '';
    const d=new Date(t);
    return `${d.getUTCMonth()+1}/${d.getUTCDate()} (${'일월화수목금토'[d.getUTCDay()]})`;
  }

  /**
   * 오늘이 여행 기간의 어디인가 — **여행 전 / 여행 중 / 지난 여행 / 날짜 없음.**
   * 필터바의 '오늘' 칩과 여행 중 화면이 같은 판정을 쓴다. 기간 밖인데 1일차·마지막 날로 끼워 맞추면
   * 여행 전에 '다녀왔어요'를 누르게 되고, 지난 여행에 '오늘 일정에 넣기'가 뜬다(2026-09-27 UX 검토).
   * @param {any} start 여행 시작일(YYYY-MM-DD) @param {number} dayCount 일수 @param {string} today 오늘(YYYY-MM-DD)
   * @returns {{phase:'NONE'|'BEFORE'|'DURING'|'AFTER', dayIndex:number, daysUntil:number}}
   *   dayIndex는 기간 안이면 오늘의 일자, 밖이면 가장 가까운 날(0 또는 마지막). daysUntil은 여행 전일 때만 양수.
   */
  function tripPeriodOf(start, dayCount, today){
    const n=Math.max(1, Math.floor(+dayCount||1));
    const a=Date.parse(_str(start)+'T00:00:00Z'), b=Date.parse(_str(today)+'T00:00:00Z');
    if(!/^\d{4}-\d{2}-\d{2}$/.test(_str(start)) || !isFinite(a) || !isFinite(b)) return {phase:'NONE', dayIndex:0, daysUntil:0};
    const diff=Math.round((b-a)/86400000);
    if(diff<0) return {phase:'BEFORE', dayIndex:0, daysUntil:-diff};
    if(diff>=n) return {phase:'AFTER', dayIndex:n-1, daysUntil:0};
    return {phase:'DURING', dayIndex:diff, daysUntil:0};
  }

  /**
   * 시작일을 옮기면 무엇이 따라 움직이고 무엇이 남는가 — 저장 **전에** 보여 줄 미리보기.
   * 웹에서 일정은 시작일을 따라 통째로 옮겨지지만 **예약(`trip.bookings`)은 제 날짜를 지킨다**(자동으로 옮기지 않는다).
   * 그래서 지금 일정 기간 안에 있던 예약은 옮긴 뒤 일정과 어긋난다 — 그 수를 센다.
   * 시작일이 없던 여행(처음 날짜를 정하는 것)·같은 날·지우는 것은 '옮기기'가 아니라 null이다.
   * @param {any} trip @param {any} nextStart @param {number=} nextDays 바꿀 일수(없으면 지금 일수)
   * @returns {{from:string,to:string,shiftDays:number,days:number,bookings:number,misaligned:number}|null}
   */
  function startShiftPreview(trip, nextStart, nextDays){
    const from=_str(trip&&trip.start), to=_str(nextStart), re=/^\d{4}-\d{2}-\d{2}$/;
    if(!re.test(from) || !re.test(to) || from===to) return null;
    const a=Date.parse(from+'T00:00:00Z'), b=Date.parse(to+'T00:00:00Z');
    if(!isFinite(a) || !isFinite(b)) return null;
    const oldDays=Math.max(1,((trip&&trip.days)||[]).length);
    const days=Math.max(1, Math.floor(+(nextDays==null? oldDays : nextDays)||oldDays));
    const oldEnd=new Date(a+(oldDays-1)*86400000).toISOString().slice(0,10);
    const dated=((trip&&trip.bookings)||[]).filter((/**@type{any}*/bk)=>bk && re.test(_str(bk.start)));
    const misaligned=dated.filter((/**@type{any}*/bk)=>bk.start>=from && bk.start<=oldEnd).length;
    return {from, to, shiftDays:Math.round((b-a)/86400000), days, bookings:dated.length, misaligned};
  }

  /**
   * 첫 방문에 심어 주는 샘플 여행의 id. **리터럴을 여기저기 적지 않는다** — 이 값과 비교하는 자리가
   * 웹에만 일곱 곳이었고(동기화 제외·병합·라벨·첫 방문 판정), 한 곳이라도 빠지면 데모가 계정에 올라가거나
   * 반대로 진짜 여행이 안 올라간다. `next`의 `SAMPLE_TRIP_ID`도 같은 값이다.
   */
  const SAMPLE_TRIP_ID='spain2026', SAMPLE_TRIP_VERSION=2;   // 2: 비용·예약·예산·인원 예시를 더했다(2026-10-05) — 옛 샘플은 배너의 '최신 샘플 보기'로 새 샘플을 연다
  /** 샘플 여행인가. id뿐 아니라 `sample` 표시도 본다 — 둘 중 하나면 샘플이다. @param {any} trip @returns {boolean} */
  function isSampleTrip(trip){
    return !!trip && (trip.sample===true || trip.id===SAMPLE_TRIP_ID);
  }

  /**
   * 첫 방문에 심어 주는 샘플 여행 (레거시 seedSpain).
   * ⚠️ 모든 기기에 똑같이 심어지는 데모라 클라우드에는 올리지 않는다 — `isSampleTrip`으로 걸러낸다.
   * @returns {any}
   */
  function sampleTrip(){
    // 데모는 앱이 가장 잘하는 모습이어야 한다(2026-10-02 UX 검토). 전에는 숙소가 하나도 없어 다음 날 출발점이
    // 전날 마지막 명소로 이월됐고, 마지막 날은 그라나다에서 출발해 "11:00 비행기"인데 공항에 13:19에 닿았다.
    // 숙소는 실제 호텔을 지어내지 않는다 — '예시'라고 이름에 밝힌 도심 위치다. 사진·영업시간·예약 정보도 넣지 않는다.
    // 샘플은 '도착 시간을 계산해요'라는 약속을 처음 판단하는 곳이다(2026-10-03 UX 검토) — 설명과 시각·수단이 어긋나면 안 된다.
    //  · 일몰·노을·야경이라고 적은 곳은 그 시각에 닿도록 도착을 정해 둔다(`at`). 늦가을 안달루시아·톨레도의 해는 18시 조금 넘어 진다.
    //  · 차는 메모대로 Day 4 아침 픽업 ~ Day 12 반납 사이에만 쓴다. 마드리드 시내는 대중교통, 세비야·그라나다 시내는 걷는다
    //    (그라나다 알함브라 → 산 니콜라스는 직선 700m인데 자차 경로로는 15km를 돌았다).
    // 2026-10-05 UX 점검: 샘플에 비용·예약·예산이 하나도 없어 처음 온 사람이 그 기능들을 한 번도 볼 수 없었다.
    // 그래서 예시를 넣는다 — 단 실제처럼 보이면 안 된다: 예약·숙소 이름에 '예시'를 밝히고 항공 편명·호텔 이름은 지어내지 않는다.
    // 금액은 어림값이다(유로는 현지에서 쓰는 돈, 원화는 가기 전에 내는 돈). 총예산은 처음부터 초과로 보이지 않게 넉넉히 둔다.
    const TZ='Europe/Madrid';
    /** @param {string} area @param {number} lat @param {number} lng @param {string} city @param {number} nights @param {string=} bookingId 이어 둔 숙박 예약 */
    const lodging=(area,lat,lng,city,nights,bookingId)=>Object.assign({name:'숙소 (예시) · '+area,lat,lng,city,cat:'stay',stay:true,nights,
      desc:'샘플용 예시 위치예요 — 실제 숙소로 바꾸면 다음 날 출발점과 숙소 복귀가 그 위치로 계산돼요',opt:false},bookingId?{bookingId}:{});
    return {
      id:SAMPLE_TRIP_ID, sample:true, sampleVersion:SAMPLE_TRIP_VERSION, name:'🇪🇸 스페인 신혼여행', start:'2026-10-25',
      people:2, budget:{amount:5000000},
      bookings:[
        {id:'sample-flight',type:'flight',title:'인천 ↔ 마드리드 항공 (예시)',price:2400000,payState:'PAID',paidOn:'2026-08-20',start:'2026-10-25',end:'2026-11-07',
          segments:[{date:'2026-10-25',code:'',dep:'ICN',arr:'MAD',arrAt:'07:00'},{date:'2026-11-07',code:'',dep:'MAD',arr:'ICN',depAt:'11:00'}]},
        {id:'sample-hotel',type:'hotel',title:'마드리드 숙소 (예시)',price:600000,payState:'RESERVED',paidOn:'2026-10-20',start:'2026-10-25',end:'2026-10-28'}
      ],
      costItems:[{id:'sample-insurance',title:'여행자 보험 (예시)',kind:'OTHER',amount:60000,payState:'PAID',paidOn:'2026-09-30'}],
      days:[
        {title:'마드리드 도착', drive:'', note:'07:00 착륙. 시차적응 겸 가벼운 일정. ⚽ 경기가 일요일이면 오늘 직관!', timeZone:TZ, startAt:'07:00', mode:'transit', spots:[
          {name:'바라하스 공항 (MAD)',lat:40.4720,lng:-3.5610,city:'마드리드',at:'07:00',stayMin:60,desc:'입국 심사·짐 찾기',opt:false},
          {name:'푸에르타 델 솔',lat:40.4169,lng:-3.7035,city:'마드리드',desc:'중심 광장. 곰 동상, 0km 표지',stayMin:45,opt:false},
          {name:'마요르 광장',lat:40.4155,lng:-3.7074,city:'마드리드',desc:'회랑으로 둘러싸인 광장. 카페 테라스에서 쉬어 가기 좋아요',stayMin:60,opt:false},
          {name:'메트로폴리타노 (AT마드리드)',lat:40.4362,lng:-3.5995,city:'마드리드',desc:'⚽ vs 데포르티보 (10/25 주말 확정, 킥오프 시간은 4주 전 발표 — 티켓: atleticodemadrid.com)',stayMin:150,opt:false},
          lodging('그란 비아 근처',40.4203,-3.7058,'마드리드',3,'sample-hotel')]},
        {title:'마드리드', drive:'', note:'⚽ 경기가 월요일이면 저녁 직관', timeZone:TZ, mode:'transit',
          costItems:[{id:'sample-lunch',title:'타파스 점심 (예시)',kind:'FOOD',amount:28,cur:'EUR',payState:'PAID'}], spots:[
          {name:'왕궁 (Palacio Real)',lat:40.4179,lng:-3.7143,city:'마드리드',desc:'관람 2~3시간. 온라인 사전예약 권장 (patrimonionacional.es)',stayMin:150,opt:false,cost:13,cur:'EUR',costKind:'TICKET',payState:'RESERVED'},
          {name:'프라도 미술관',lat:40.4138,lng:-3.6921,city:'마드리드',desc:'월~토 10-20 / 일 10-19. 폐관 2시간 전 무료(줄 김)',stayMin:120,opt:false,cost:15,cur:'EUR',costKind:'TICKET'}]},
        {title:'마드리드', drive:'', note:'그란비아 쇼핑, 못 본 곳 보충', timeZone:TZ, mode:'transit', spots:[
          {name:'레티로 공원',lat:40.4153,lng:-3.6845,city:'마드리드',desc:'수정궁, 호수 보트. 1~2시간',stayMin:90,opt:true}]},
        {title:'→ 톨레도 (1박)', drive:'🚗 마드리드 → 톨레도 · 73km · 약 50분', note:'오전 렌터카 픽업 후 출발', timeZone:TZ, mode:'car', spots:[
          {name:'알카사르',lat:39.8581,lng:-4.0210,city:'톨레도',desc:'군사박물관. 톨레도 전경',stayMin:60,opt:true},
          {name:'톨레도 대성당',lat:39.8570,lng:-4.0236,city:'톨레도',desc:'스페인 가톨릭 수석 대성당. 1.5시간',stayMin:90,opt:false},
          {name:'미라도르 델 바예',lat:39.8534,lng:-4.0166,city:'톨레도',at:'18:00',desc:'구시가 전체 뷰포인트. 일몰 강추 🌇 차로 5분',stayMin:30,opt:false},
          lodging('구시가',39.8590,-4.0226,'톨레도',1)]},
        {title:'→ 세비야 (2박)', drive:'🚗 톨레도 → (코르도바) → 세비야 · 460km · 약 4시간 20분', note:'중간에 코르도바 메스키타 2시간 경유 추천', timeZone:TZ, mode:'car', spots:[
          {name:'메스키타 (코르도바)',lat:37.8789,lng:-4.7794,city:'코르도바',desc:'이슬람+가톨릭 융합 건축. 2시간 경유',stayMin:120,opt:true},
          lodging('산타 크루스',37.3860,-5.9890,'세비야',2)]},
        {title:'세비야', drive:'', note:'저녁 플라멩코 공연 추천', timeZone:TZ, mode:'walk', spots:[
          {name:'세비야 대성당 & 히랄다',lat:37.3861,lng:-5.9926,city:'세비야',desc:'세계 최대 고딕 성당. 온라인 예매 필수 (catedraldesevilla.es)',stayMin:90,opt:false,cost:12,cur:'EUR',costKind:'TICKET',payState:'RESERVED'},
          {name:'레알 알카사르',lat:37.3831,lng:-5.9903,city:'세비야',desc:'무데하르 궁전. 사전예약 권장. 2시간',stayMin:120,opt:true},
          {name:'스페인 광장',lat:37.3772,lng:-5.9869,city:'세비야',at:'17:45',desc:'대표 포토스팟. 노을+플라멩코 버스킹',stayMin:60,opt:false},
          {name:'메트로폴 파라솔',lat:37.3931,lng:-5.9916,city:'세비야',at:'19:30',desc:'목조 전망대. 야경 장소',stayMin:60,opt:true}]},
        {title:'→ 론다 (1박)', drive:'🚗 세비야 → 론다 · 128km · 약 1시간 45분', note:'절벽 마을 1박 — 야경과 아침 안개 낀 다리가 압권', timeZone:TZ, mode:'car', spots:[
          {name:'푸엔테 누에보',lat:36.7406,lng:-5.1655,city:'론다',desc:'98m 협곡 위의 다리. 협곡 아래 전망 포인트 추천',stayMin:60,opt:false},
          {name:'론다 투우장 & 알라메다',lat:36.7423,lng:-5.1671,city:'론다',desc:'가장 오래된 투우장 + 절벽 산책로',stayMin:60,opt:true},
          lodging('구시가',36.7410,-5.1640,'론다',1)]},
        {title:'→ 말라가 (2박)', drive:'🚗 론다 → 말라가 · 102km · 약 1시간 20분', note:'해안도로 경유 시 +1시간', timeZone:TZ, mode:'car', spots:[
          {name:'미하스 푸에블로',lat:36.5959,lng:-4.6373,city:'말라가',desc:'하얀 마을. 이동 중 경유',stayMin:60,opt:true},
          {name:'말라게타 해변 (코스타 델 솔)',lat:36.7194,lng:-4.4093,city:'말라가',desc:'11월 초 낮 20°C — 해변 산책+에스페토 🍤',stayMin:90,opt:false},
          lodging('구시가',36.7206,-4.4209,'말라가',2)]},
        {title:'말라가 · 코스타 델 솔', drive:'', note:'', timeZone:TZ, mode:'car', spots:[
          {name:'알카사바 & 히브랄파로',lat:36.7211,lng:-4.4158,city:'말라가',desc:'항구+해안 전망. 오전 추천',stayMin:90,opt:false},
          {name:'네르하 & 프리힐리아나',lat:36.7444,lng:-3.8770,city:'말라가',desc:'"유럽의 발코니" + 하얀 마을. 차로 50분',stayMin:120,opt:true}]},
        {title:'→ 그라나다 (2박)', drive:'🚗 말라가 → 그라나다 · 125km · 약 1시간 30분', note:'그라나다는 음료 시키면 타파스 무료!', timeZone:TZ, mode:'car', spots:[
          {name:'그라나다 대성당',lat:37.1763,lng:-3.5986,city:'그라나다',desc:'이사벨 여왕 묘. 오후 시내 산책',stayMin:60,opt:true},
          lodging('대성당 근처',37.1750,-3.5980,'그라나다',2)]},
        {title:'그라나다 — 알함브라', drive:'', note:'예약 시간 엄수, 여권 지참', timeZone:TZ, mode:'walk', spots:[
          {name:'알함브라 궁전',lat:37.1761,lng:-3.5881,city:'그라나다',desc:'🚨 사전예매 필수 (tickets.alhambra-patronato.es). 나스르 궁전 입장시간 지정제. 반나절',stayMin:240,opt:false,cost:19,cur:'EUR',costKind:'TICKET',payState:'RESERVED'},
          {name:'산 니콜라스 전망대',lat:37.1810,lng:-3.5927,city:'그라나다',at:'17:30',desc:'알함브라+설산 뷰. 일몰 강추 🌇',stayMin:60,opt:false}]},
        {title:'→ 마드리드 (2박)', drive:'🚗 그라나다 → 마드리드 · 420km · 약 4시간 15분', note:'오후 도착, 렌터카 반납', timeZone:TZ, mode:'car', spots:[
          lodging('그란 비아 근처',40.4203,-3.7058,'마드리드',2)]},
        {title:'마드리드 자유일', drive:'', note:'산 미겔 시장, 레이나 소피아(게르니카), 쇼핑', timeZone:TZ, mode:'transit', spots:[]},
        {title:'출국', drive:'', note:'11:00 비행기 — 08:30 공항 도착 권장', timeZone:TZ, startAt:'07:45', mode:'transit', spots:[
          {name:'바라하스 공항 (MAD)',lat:40.4720,lng:-3.5610,city:'마드리드',at:'08:30',desc:'11:00 출국 — 2시간 30분 전 도착',opt:false}]}
      ]
    };
  }


  const TC={spotChoiceError,spotChoiceSummary,deleteSpotCost,clearSpotCost,deleteBookingCost,dayLodgings,sortTripsByCountdown,additionalReservations,tripSummaryCities,returnModeOf,SPOT_PRIORITIES,spotPriorityOf,applySpotPriority,spotPriorityLabel,SPOT_CATS,spotCat,spotCatOf,catFromKakao,catFromGoogle,catFromName,cityFromKakaoAddress,cityFromKoreanAddr,placeName,cityFromGoogle,normHours,classifySearchErr,isKoreanSearch,toISO,haversine,stayNights,legId,legKey,ringPts,parseHM,hm,normHM,sortDayByTime,inKorea,shortWalkOption,simplifyName,parseDirect,parseMoney,normalizeDraftDays,extractJson,extMapLink,encodePolyline,decodePolyline,optimizeRoute,planRouteOptimization,routeLength,isOpenAt,validTimeZone,zonedClock,zonedMinutesToISOString,dayAnchor,stayMinutesOf,activityStartMinute,dayEndMinutes,departMinuteAfter,computeTimeline,computeDayJourney,whoKey,splitSegments,dayStartAnchor,dayReturnStay,carEventsOn,carReturnPoint,carSpotLinks,bookingShareOn,budgetBookings,moneyAmount,parseCostAmount,parseManualPrice,costAmountOf,dayEnteredCost,splitAcrossNights,stayCostShares,stayCostOverflow,dayEnteredCostOn,hasManualTransportCost,taxiFareCounts,dayCostSummary,ADMISSION_REQUIREMENTS,admissionLabel,admissionOf,needsAdmissionBooking,normalizeAdmission,admissionError,COST_CATEGORIES,COST_CURRENCIES:_CURS,costCategoryOf,transportFareKind,COST_PAY_STATES,costPayStateOf,payStateTotals,TRIP_NOTE_CATEGORIES,normalizeTripNote,tripCostSummary,localMode,mdLabel,tripPeriodOf,startShiftPreview,SAMPLE_TRIP_ID,SAMPLE_TRIP_VERSION,isSampleTrip,sampleTrip,normalizeTrip,normalizeBooking,migrateTrip,validateTripPayload,parseTripPayload,parseStorePayload,TC_LIMITS,TC_SCHEMA};
  // 장소 검색·장소 정체성(2026-10-03) — 위 목록과 따로 둬 다른 변경과 한 줄에서 부딪히지 않게 한다
  Object.assign(TC,{placeNameMatch,searchAnchorSpot,planDistanceKm,tripCitySpelling,tripDefaultCurrency,hoursIssue,hoursLines});
  Object.assign(TC,{resolveTimeZone,inferTimeZones,effectiveTimeZone,refundableOf});   // 따로 붙인다 — 위 한 줄은 여러 작업이 함께 고치는 자리다
  Object.assign(TC,{effectiveCostDays,spotPaidByBooking,normalizeFlightSegment,dayFlights,firstDayArrivalAt,applyArrivalStart});   // 비용 입력 정리 묶음 A(2026-10-04)
  Object.assign(TC,{tripPeopleOf,tripBudgetOf,tripBudgetStatus});   // 비용 입력 정리 묶음 C(2026-10-05)
  Object.assign(TC,{scheduledCostItemsOn});
  if(typeof module!=='undefined' && module.exports){ module.exports=TC; }   // Node (테스트)
  else { const r=/**@type {any}*/(root); for(const k in TC) r[k]=/**@type {any}*/(TC)[k]; }   // 브라우저 전역
})(typeof window!=='undefined'?window:globalThis);
