// 순수 로직 유닛 테스트 (Node 내장 test 러너, 의존성 0)
const test = require('node:test');
const assert = require('node:assert');
const L = require('../lib.js');

test('한 칸의 두 선택지는 중복 합산 없이 현재 장소만 시간·비용·동선에 반영한다', () => {
  const current={name:'미술관',city:'교토',lat:35,lng:135,stayMin:60,cost:1000,at:'14:00'};
  const alternate={name:'강변 산책',city:'교토',lat:36,lng:136,stayMin:30,cost:0};
  const base={days:[{spots:[current]}]};
  const pending={days:[{spots:[{...current,choice:{version:1,state:'PENDING',alternative:alternate,decideBy:'13:30'}}]}]};
  const validated=L.validateTripPayload(pending);
  assert.equal(validated.ok,true);
  assert.equal(validated.value.days[0].spots.length,1);
  const actual=L.computeDayJourney(validated.value.days[0],{legMin:()=>10});
  const expected=L.computeDayJourney(L.normalizeTrip(base).days[0],{legMin:()=>10});
  assert.deepEqual(actual.timeline,expected.timeline);
  assert.equal(actual.endMinutes,expected.endMinutes);
  assert.equal(actual.legs.length,expected.legs.length);
  assert.equal(L.dayEnteredCost(validated.value.days[0],{KRW:1}),1000);
  assert.deepEqual(L.spotChoiceSummary(validated.value.days[0].spots[0]),{
    state:'PENDING',alternativeName:'강변 산책',decideBy:'13:30',stayMinutes:{min:30,max:60},cost:{min:0,max:1000,currency:'KRW'},totalsBasis:'CURRENT_OPTION'
  });
});

test('선택지 정규화는 원문과 미지의 필드를 보존하고 칸의 위치·참여자 정보는 현재 장소에만 둔다', () => {
  const raw={days:[{spots:[{name:'A',city:'교토',at:'14:00',futureA:{x:1},choice:{version:1,state:'PENDING',futureChoice:'keep',alternative:{name:'B',city:'교토',futureB:{y:2},at:'17:00',split:'different',must:true,who:['a']}}}]}]};
  const before=JSON.stringify(raw);
  const result=L.validateTripPayload(raw);
  assert.equal(result.ok,true);
  assert.equal(JSON.stringify(raw),before);
  const s=result.value.days[0].spots[0];
  assert.equal(s.at,'14:00');
  assert.deepEqual(s.futureA,{x:1});
  assert.equal(s.choice.futureChoice,'keep');
  assert.deepEqual(s.choice.alternative.futureB,{y:2});
  for(const key of ['at','split','must','who']) assert.equal(s.choice.alternative[key],undefined);
  assert.deepEqual(L.normalizeTrip(result.value),result.value,'서버 재조회·재저장에도 정규화 결과가 안정적이다');
});

test('미정 비용·부분 금액·다른 통화는 가짜 0 또는 비용 범위를 만들지 않는다', () => {
  const summarize=(a,b)=>L.spotChoiceSummary({name:'A',...a,choice:{version:1,state:'PENDING',alternative:{name:'B',...b}}});
  assert.equal(summarize({},{}).cost,null);
  assert.equal(summarize({cost:10,cur:'USD'},{cost:20,cur:'EUR'}).cost,null);
  assert.equal(summarize({cost:10,costPartial:true},{cost:20}).cost,null);
  assert.deepEqual(summarize({cost:0},{cost:0}).cost,{min:0,max:0,currency:'KRW'});
  assert.deepEqual(summarize({cost:10,cur:'EUR',costBasis:'PER_PERSON',costPeople:2},{cost:30,cur:'EUR'}).cost,{min:20,max:30,currency:'EUR'});
  assert.equal(summarize({stayMin:0},{}).stayMinutes,null);
});

test('불량·중첩 선택지·잘못된 예약·좌표·결정 시각은 API 저장 검증에서 거절한다', () => {
  const create=(extra={},alt={})=>({days:[{spots:[{name:'A',choice:{version:1,state:'PENDING',alternative:{name:'B',...alt}},...extra}]}]});
  for(const extra of [{choice:{version:1,state:'PENDING',alternative:{name:'B'},decideBy:'24:00'}},{choice:{version:1,state:'AUTO',alternative:{name:'B'}}},
    {choice:{version:1,state:'PENDING',alternative:{name:'B',choice:{}}}},
    {choice:{version:1,state:'PENDING',decideBy:'16:00',alternative:{name:'B',bookAt:'15:00'}}},
    {bookingId:'linked'},{carPickupId:'car'},{stay:true},{status:'COMPLETED'},{payState:'PAID'}]) {
    assert.equal(L.validateTripPayload(create(extra)).ok,false);
  }
  for(const alt of [{name:''},{lat:91,lng:1},{bookAt:'noon'},{bookUrl:'javascript:alert(1)'},{cost:-1},{stay:true},{bookingId:'b'},{status:'COMPLETED'},{payState:'PAID'}]) {
    assert.equal(L.validateTripPayload(create({},alt)).ok,false);
  }
  assert.equal(L.validateTripPayload(create({}, {name:'A'})).ok,false,'같은 장소 두 개는 대안이 아니다');
  assert.equal(L.validateTripPayload(create({status:'COMPLETED',choice:{version:1,state:'SELECTED',alternative:{name:'B'}}})).ok,true,'이미 고른 장소는 정상적으로 완료한다');
});

test('대안의 예약·입장 시각과 링크는 보관하되 현재 장소의 예약을 취소하거나 바꾸지 않는다', () => {
  const result=L.validateTripPayload({days:[{spots:[{name:'A',bookAt:'14:00',choice:{version:1,state:'PENDING',decideBy:'12:30',alternative:{name:'B',bookAt:'15:00',bookUrl:'https://example.com/ticket'}}}]}]});
  assert.equal(result.ok,true);
  const s=result.value.days[0].spots[0];
  assert.equal(s.bookAt,'14:00');
  assert.equal(s.choice.alternative.bookAt,'15:00');
  assert.equal(s.choice.alternative.bookUrl,'https://example.com/ticket');
});

test('parseHM / hm 왕복·경계', () => {
  assert.equal(L.parseHM('09:30'), 570);
  assert.equal(L.parseHM('9:5'), 9*60);      // 형식 불일치 → 기본 09:00
  assert.equal(L.parseHM(''), 540);
  assert.equal(L.hm(570), '09:30');
  assert.equal(L.hm(1566), '02:06');         // 익일로 래핑
  assert.equal(L.hm(-30), '23:30');          // 음수 방어
});

test('normHM — 사람이 친 시각 입력을 HH:MM으로', () => {
  assert.equal(L.normHM('9:5'), '09:05');      // 한 자리 분도 받는다
  assert.equal(L.normHM('930'), '09:30');      // 숫자만 3자리
  assert.equal(L.normHM('1830'), '18:30');     // 숫자만 4자리
  assert.equal(L.normHM('7'), '07:00');        // 시만
  assert.equal(L.normHM(''), '');              // 미지정
  assert.equal(L.normHM('25:00'), '');         // 범위 밖은 미지정으로
  assert.equal(L.normHM('12:75'), '');
  assert.equal(L.normHM(undefined), '');
});

test('sortDayByTime — 고정 시각은 제자리로, 자동 시각은 직전 고정에 묶여 순서 유지', () => {
  const day = { startAt:'09:00', spots:[
    {name:'A'}, {name:'B'}, {name:'C', at:'08:00'}, {name:'D'}
  ]};
  assert.equal(L.sortDayByTime(day), true);
  // C(08:00)가 앞으로, D는 C에 묶여 따라온다. A·B는 09:00 기준으로 원래 순서 유지
  assert.deepEqual(day.spots.map(s=>s.name), ['C','D','A','B']);

  // 이미 시간순이면 순서가 바뀌지 않고 false
  const sorted = { startAt:'09:00', spots:[{name:'A', at:'09:00'},{name:'B', at:'11:00'}] };
  assert.equal(L.sortDayByTime(sorted), false);
  assert.deepEqual(sorted.spots.map(s=>s.name), ['A','B']);

  // 같은 기준 시각이면 원래 순서 유지 (안정 정렬)
  const tie = { startAt:'09:00', spots:[{name:'A', at:'10:00'},{name:'B', at:'10:00'}] };
  assert.equal(L.sortDayByTime(tie), false);
  assert.deepEqual(tie.spots.map(s=>s.name), ['A','B']);
});

test('classifySearchErr — 실패를 원인별로 가른다 (재시도할 일 vs 관리자 일)', () => {
  assert.equal(L.classifySearchErr(new Error('Failed to fetch')), 'network');
  assert.equal(L.classifySearchErr(new Error('The request timeout')), 'network');
  assert.equal(L.classifySearchErr(new Error('OVER_QUERY_LIMIT')), 'quota');
  assert.equal(L.classifySearchErr({ code: 'RESOURCE_EXHAUSTED' }), 'quota');
  assert.equal(L.classifySearchErr(new Error('This IP, site or mobile application is not authorized')), 'auth');
  assert.equal(L.classifySearchErr(new Error('RefererNotAllowedMapError')), 'auth');
  assert.equal(L.classifySearchErr(new Error('무슨 일인지 모를 오류')), 'error');
  assert.equal(L.classifySearchErr(null), 'error');
});

test('isKoreanSearch — 앵커가 있으면 좌표로, 없으면 질의 문자로 가른다', () => {
  assert.equal(L.isKoreanSearch('gyeongju', { lat: 35.8, lng: 129.2 }), true);   // 앵커가 국내면 질의 언어와 무관
  assert.equal(L.isKoreanSearch('성산일출봉', { lat: 41.9, lng: 12.5 }), false); // 앵커가 해외면 한글이어도 구글
  assert.equal(L.isKoreanSearch('성산일출봉', null), true);                       // 앵커 없으면 한글 여부로
  assert.equal(L.isKoreanSearch('Sagrada Familia'), false);
  assert.equal(L.isKoreanSearch(''), false);
});

test('cityFromKoreanAddr — 광역시는 그 자체, 도는 시·군까지', () => {
  assert.equal(L.cityFromKoreanAddr('서울특별시 중구 세종대로 110'), '서울');
  assert.equal(L.cityFromKoreanAddr('제주특별자치도 서귀포시 성산읍'), '서귀포');
  assert.equal(L.cityFromKoreanAddr('경상북도 경주시 노동동'), '경주');
  assert.equal(L.cityFromKoreanAddr('서울'), '');        // 토큰이 하나뿐이면 판단 보류
  assert.equal(L.cityFromKoreanAddr(''), '');
});

test('placeName — displayName이 문자열이든 객체든 비어도 이름을 만든다', () => {
  assert.equal(L.placeName({ displayName: 'Sagrada Família' }), 'Sagrada Família');
  assert.equal(L.placeName({ displayName: { text: 'Park Güell' } }), 'Park Güell');
  // 이름이 비면 주소 앞부분으로 폴백 — 이름 없는 결과가 조용히 빈칸으로 들어가지 않게
  assert.equal(L.placeName({ displayName: '', formattedAddress: 'Carrer de Mallorca, 401, Barcelona' }),
    'Carrer de Mallorca');
  assert.equal(L.placeName({}), '');
  assert.equal(L.placeName(null), '');
});

test('cityFromGoogle — locality 우선, 도쿄 특별구는 도쿄로 묶는다', () => {
  const comp = (types, longText) => ({ types, longText });
  assert.equal(L.cityFromGoogle([comp(['locality'], 'Barcelona')]), 'Barcelona');
  assert.equal(L.cityFromGoogle([
    comp(['locality'], 'Minato City'), comp(['administrative_area_level_1'], 'Tokyo')
  ]), 'Tokyo');
  // locality가 없으면 상위 행정구역으로 폴백
  assert.equal(L.cityFromGoogle([comp(['administrative_area_level_2'], 'Girona')]), 'Girona');
  assert.equal(L.cityFromGoogle([]), '');
  assert.equal(L.cityFromGoogle(null), '');
});

test('normHours — 구글 영업시간을 분 단위로, 상시영업은 d:-1', () => {
  assert.deepEqual(L.normHours({ periods: [
    { open: { day: 1, hour: 9, minute: 30 }, close: { day: 1, hour: 18, minute: 0 } }
  ] }), [{ d: 1, o: 570, c: 1080 }]);
  // close가 없으면 24시간 영업
  assert.deepEqual(L.normHours({ periods: [{ open: { day: 0, hour: 0, minute: 0 } }] }), [{ d: -1, o: 0, c: 1440 }]);
  assert.equal(L.normHours({ periods: [] }), null);
  assert.equal(L.normHours(null), null);
});

test('haversine 근사 (경주역→감포 ~30km)', () => {
  const d = L.haversine({lat:35.7965,lng:129.1349},{lat:35.8093,lng:129.5015});
  assert.ok(d>28 && d<36, `got ${d}`);
  assert.equal(Math.round(L.haversine({lat:0,lng:0},{lat:0,lng:0})), 0);
});

test('shortWalkOption — 자차의 가까운 구간에 도보 대안의 추정 거리·시간을 안내한다', () => {
  // 2026-10-03 UX 검토: 푸에르타 델 솔 → 마요르 광장은 직선 365m인데 일방통행을 도는 차 경로 1.4km로 '걸어서 18분'이었다
  const sol = { lat: 40.4169, lng: -3.7035 }, mayor = { lat: 40.4155, lng: -3.7074 };
  const w = L.shortWalkOption('car', { sec: 420, m: 1400 }, sol, mayor);
  assert.ok(w, '차 경로 2km 미만이면 도보 대안을 안내할 수 있다');
  assert.ok(w.m > 365 && w.m < 500, `걷는 거리는 직선에 굽이를 더한 만큼: ${w.m}`);
  assert.ok(Math.round(w.min) >= 5 && Math.round(w.min) <= 7, `5~7분 걸음: ${w.min}`);
  // 차 경로가 직선보다 짧게 잡히면(곧은길) 그 경로를 쓴다 — 걷는 거리를 부풀리지 않는다
  assert.equal(L.shortWalkOption('car', { sec: 60, m: 300 }, sol, mayor).m, 300);
  // 판정은 예전 그대로 — 차 경로 2km 이상·다른 수단·조회 전은 도보 대안을 제안하지 않는다
  assert.equal(L.shortWalkOption('car', { sec: 600, m: 2000 }, sol, mayor), null);
  assert.equal(L.shortWalkOption('taxi', { sec: 420, m: 1400 }, sol, mayor), null);
  assert.equal(L.shortWalkOption('car', null, sol, mayor), null);
  assert.equal(L.shortWalkOption('car', { sec: 0, m: 0, fail: 1 }, sol, mayor), null);
  assert.ok(L.shortWalkOption(undefined, { sec: 420, m: 1400 }, sol, mayor), '수단이 비면 자차(기본)다');
  assert.equal(L.shortWalkOption('car', { sec: 420, m: 1400 }).m, 1400, '두 끝을 모르면 차 경로로 어림한다(예전 규칙)');
});

test('legId / legKey — 4자리 반올림·수단 접미사', () => {
  const a={lat:35.79651,lng:129.13488}, b={lat:35.83480,lng:129.22649};
  assert.equal(L.legId(a,b), '35.7965,129.1349>35.8348,129.2265');
  assert.equal(L.legKey(a,b), L.legId(a,b)+'#car');
  assert.equal(L.legKey(a,b,'transit'), L.legId(a,b)+'#transit');
});

test('ringPts — 8방위·반경 근사', () => {
  const pts=L.ringPts({lat:35.83,lng:129.22}, 1000);
  assert.equal(pts.length, 8);
  const dists=pts.map(p=>L.haversine({lat:35.83,lng:129.22},p));
  dists.forEach(d=>assert.ok(Math.abs(d-1)<0.05, `~1km, got ${d}`));
});

test('inKorea — 국내/해외 경계', () => {
  assert.equal(L.inKorea({lat:35.83,lng:129.22}), true);   // 경주
  assert.equal(L.inKorea({lat:40.41,lng:-3.70}), false);   // 마드리드
  assert.equal(L.inKorea(null), false);
});

test('simplifyName — 괄호·서술 꼬리말 제거', () => {
  assert.equal(L.simplifyName('감포 바다'), '감포');
  assert.equal(L.simplifyName('경주역 (KTX)'), '경주역');
  assert.equal(L.simplifyName('레티로 공원 (선택)'), '레티로 공원');
  assert.equal(L.simplifyName('불국사'), '불국사');
});

test('polyline 코덱 — 왕복 무손실 + 구글 호환 문자열', () => {
  const pts=[{lat:35.7965,lng:129.1349},{lat:35.8093,lng:129.5015},{lat:35.8348,lng:129.2265}];
  const dec=L.decodePolyline(L.encodePolyline(pts));
  pts.forEach((p,i)=>{ assert.ok(Math.abs(p.lat-dec[i].lat)<1e-5 && Math.abs(p.lng-dec[i].lng)<1e-5); });
  // 구글 인코딩 예제(precision 5): (38.5,-120.2)(40.7,-120.95)(43.252,-126.453) → "_p~iF~ps|U_ulLnnqC_mqNvxq`@"
  const g=L.decodePolyline('_p~iF~ps|U_ulLnnqC_mqNvxq`@');
  assert.equal(g.length,3);
  assert.ok(Math.abs(g[0].lat-38.5)<1e-5 && Math.abs(g[0].lng+120.2)<1e-5);
  assert.ok(Math.abs(g[2].lat-43.252)<1e-5 && Math.abs(g[2].lng+126.453)<1e-5);
  assert.equal(L.encodePolyline([{lat:38.5,lng:-120.2},{lat:40.7,lng:-120.95},{lat:43.252,lng:-126.453}]), '_p~iF~ps|U_ulLnnqC_mqNvxq`@');
});
test('optimizeRoute — 비효율 순서를 개선, 끝점 고정 존중', () => {
  // 일부러 왕복 낭비하는 순서: 좌(0)→우끝(1)→중(2)→중우(3)
  const coords=[{lat:35.80,lng:129.13},{lat:35.81,lng:129.50},{lat:35.83,lng:129.23},{lat:35.84,lng:129.29}];
  const before=L.routeLength(coords);
  const order=L.optimizeRoute(coords,{fixStart:true});
  const after=L.routeLength(coords,order);
  assert.equal(order[0],0);                     // 시작 고정
  assert.ok(after<before, `개선: ${before.toFixed(1)}→${after.toFixed(1)}`);
  assert.deepEqual([...order].sort(), [0,1,2,3]);// 모든 인덱스 보존(순열)
  // fixEnd: 마지막 지점(숙소) 고정
  const o2=L.optimizeRoute(coords,{fixStart:true,fixEnd:true});
  assert.equal(o2[0],0); assert.equal(o2[o2.length-1],3);
  // 2점 이하는 그대로
  assert.deepEqual(L.optimizeRoute([{lat:1,lng:1}]), [0]);
});
test('isOpenAt — 요일/시각 영업 판정 + 자정넘김 + 24h + 정보없음', () => {
  // 월(1)~금(5) 09:00~18:00
  const wk=[1,2,3,4,5].map(d=>({d,o:540,c:1080}));
  assert.equal(L.isOpenAt(wk,3,600), true);    // 수 10:00 영업
  assert.equal(L.isOpenAt(wk,3,1140), false);  // 수 19:00 종료
  assert.equal(L.isOpenAt(wk,0,600), false);   // 일 휴무
  assert.equal(L.isOpenAt(null,3,600), null);  // 정보 없음
  assert.equal(L.isOpenAt([],3,600), null);
  // 금 22:00~토 02:00 (자정 넘김)
  const night=[{d:5,o:1320,c:120}];
  assert.equal(L.isOpenAt(night,5,1380), true);  // 금 23:00
  assert.equal(L.isOpenAt(night,6,60), true);    // 토 01:00 (전날 개장분)
  assert.equal(L.isOpenAt(night,6,180), false);  // 토 03:00
  // 24/7
  assert.equal(L.isOpenAt([{d:-1,o:0,c:1440}],0,0), true);
});
test('toISO — 로컬 날짜 포맷', () => {
  assert.equal(L.toISO(new Date(2026,6,5)), '2026-07-05');   // 월 0-기반
});

test('IANA 시간대 — 마드리드 DST와 도쿄 비DST를 정확히 UTC로 변환',()=>{
  assert.equal(L.zonedMinutesToISOString('2026-01-15',12*60,'Europe/Madrid'),'2026-01-15T11:00:00Z');
  assert.equal(L.zonedMinutesToISOString('2026-07-15',12*60,'Europe/Madrid'),'2026-07-15T10:00:00Z');
  assert.equal(L.zonedMinutesToISOString('2026-01-15',12*60,'Asia/Tokyo'),'2026-01-15T03:00:00Z');
  assert.equal(L.zonedMinutesToISOString('2026-07-15',12*60,'Asia/Tokyo'),'2026-07-15T03:00:00Z');
});

test('IANA 시간대 — DST gap·자정 넘김·서로 다른 시간대',()=>{
  assert.equal(L.zonedMinutesToISOString('2026-03-29',150,'Europe/Madrid'),null); // 02:30은 존재하지 않음
  assert.equal(L.zonedMinutesToISOString('2026-01-01',25*60,'Asia/Tokyo'),'2026-01-01T16:00:00Z');
  const madrid=L.zonedMinutesToISOString('2026-07-15',9*60,'Europe/Madrid');
  const tokyo=L.zonedMinutesToISOString('2026-07-15',9*60,'Asia/Tokyo');
  assert.notEqual(madrid,tokyo);
  assert.equal(L.validTimeZone('Mars/Olympus'),false);
});

test('IANA 시간대 — 소수 분은 반올림한 뒤에 날짜를 정한다',()=>{
  // 1439.6분은 반올림하면 1440분(다음 날 00:00)이다. 날짜를 반올림 전에 정하면 그 날 00:00으로 하루가 거꾸로 간다
  assert.equal(L.zonedMinutesToISOString('2026-10-01',1439.6,'Asia/Seoul'),'2026-10-01T15:00:00Z');
  assert.equal(L.zonedMinutesToISOString('2026-10-01',1439.4,'Asia/Seoul'),'2026-10-01T14:59:00Z');
  assert.equal(L.zonedMinutesToISOString('2026-10-02',-0.6,'Asia/Seoul'),'2026-10-01T14:59:00Z','앞날로 넘어가는 쪽도 같다');
  // -0.4분은 반올림하면 0분(그 날 00:00)이다. 날짜를 반올림 전에 정하면 앞날로 넘어간 뒤 시각만 00:00이 돼 하루가 통째로 거꾸로 갔다
  assert.equal(L.zonedMinutesToISOString('2026-10-02',-0.4,'Asia/Seoul'),'2026-10-01T15:00:00Z');
  assert.equal(L.zonedMinutesToISOString('2026-10-01',600.4,'Asia/Seoul'),'2026-10-01T01:00:00Z');
});

test('normalizeTrip — IANA 시간대 보존과 기존 무시간대 호환',()=>{
  const valid=L.normalizeTrip({timeZone:'Europe/Madrid',days:[{timeZone:'Asia/Tokyo',spots:[]}]});
  assert.equal(valid.timeZone,'Europe/Madrid');
  assert.equal(valid.days[0].timeZone,'Asia/Tokyo');
  const legacy=L.normalizeTrip({days:[{spots:[]}]});
  assert.equal(legacy.timeZone,undefined);
  const invalid=L.normalizeTrip({timeZone:'Mars/Olympus',days:[{timeZone:'Bad/Zone',spots:[]}]});
  assert.equal(invalid.timeZone,undefined);
  assert.equal(invalid.days[0].timeZone,undefined);
});

test('parseDirect — 여행/일자/장소/옵션/숙소/좌표', () => {
  const r = L.parseDirect(`여행이름: 경주 1박2일
시작일: 2026-08-01

[Day 1] 도착
이동: 🚄 서울 → 경주
메모: 오후 도착
- 경주역 | 경주 | KTX | 35.7965,129.1349
- (선택) 감포 바다 | 경주
- (숙소) 힐튼 경주 | 경주

# 둘째날
- 불국사 | 경주 | 유네스코`);
  assert.equal(r.name, '경주 1박2일');
  assert.equal(r.start, '2026-08-01');
  assert.equal(r.days.length, 2);
  assert.equal(r.days[0].title, '도착');
  assert.equal(r.days[0].drive, '🚄 서울 → 경주');
  assert.equal(r.days[0].note, '오후 도착');
  assert.equal(r.days[0].spots.length, 3);
  assert.deepEqual([r.days[0].spots[0].lat, r.days[0].spots[0].lng], [35.7965,129.1349]);
  assert.equal(r.days[0].spots[1].opt, true);
  assert.equal(r.days[0].spots[2].stay, true);
  assert.equal(r.days[1].title, '둘째날');          // # 헤더
  assert.equal(r.days[1].spots[0].city, '경주');
  // 도시 미기입 시 직전 도시(lastCity) 상속
  const r2=L.parseDirect('- A | 부산\n- B');
  assert.equal(r2.days[0].spots[1].city, '부산');
});

test('normalizeDraftDays — 자유로운 초안을 여행 스키마로 눕힌다', () => {
  // AI 응답은 필드가 빠지거나 엉뚱한 값이 오기 쉽다. 통째로 거절하면 초안 하나가
  // 필드 하나 때문에 버려지므로, 아는 값만 남기고 나머지는 기본값으로 눕힌다.
  const r = L.normalizeDraftDays([{
    title:'도착', mode:'순간이동', startAt:'9시',
    spots:[
      {name:' 경주역 ', city:' 경주 ', mode:'x', at:'10:30', bookAt:'없음', stayMin:'90', cost:'12000', cur:'GBP', lat:'35.79', lng:'129.13'},
      {name:'', city:'경주'},                                   // 이름 없는 장소는 버린다
      {name:'감포', opt:1, stay:'y', legMode:'train', stayMin:-5, cost:null}
    ]
  }, null]);
  assert.equal(r.length, 2);
  assert.equal(r[0].mode, 'car');            // 알 수 없는 수단 → 기본값
  assert.equal(r[0].startAt, '09:00');       // 형식 아닌 시각 → 기본값
  assert.equal(r[0].spots.length, 2);        // 이름 없는 장소 제외
  const a = r[0].spots[0];
  assert.equal(a.name, '경주역');             // 앞뒤 공백 제거
  assert.equal(a.city, '경주');
  assert.equal(a.at, '10:30');
  assert.equal(a.bookAt, '');                // 형식 아니면 빈 값
  assert.equal(a.stayMin, 90);               // 숫자 문자열도 받는다
  assert.equal(a.cost, 12000);
  assert.equal(a.cur, undefined);            // 모르는 통화는 떨군다(KRW 취급)
  assert.deepEqual([a.lat, a.lng], [35.79, 129.13]);
  const b = r[0].spots[1];
  assert.equal(b.opt, true);                 // 참 같은 값 → boolean
  assert.equal(b.stay, true);
  assert.equal(b.legMode, 'train');
  assert.equal(b.stayMin, null);             // 음수는 없는 것으로
  assert.equal(b.city, '기타');               // 도시 없으면 기본값
  assert.equal(b.lat, null);                 // 좌표 없음은 null (0으로 둔갑 금지)
  // 빈 일자도 모양은 갖춘다
  assert.deepEqual(r[1].spots, []);
  assert.equal(r[1].mode, 'car');
  assert.deepEqual(L.normalizeDraftDays(null), []);
  assert.deepEqual(L.normalizeDraftDays('nope'), []);
});

test('normalizeDraftDays — 미리보기가 보여 준 링크와 장소 id를 떨어뜨리지 않는다', () => {
  // 2026-10-03: 미리보기에 '링크 1개'라고 보였는데 저장한 장소에는 링크가 없었다
  const [day] = L.normalizeDraftDays([{ spots:[
    {name:'사려니숲길', bookUrl:'https://www.visitjeju.net/kr/detail/view?contentsid=CONT_1', kakaoId:'8137012'},
    {name:'수상한 곳', bookUrl:'javascript:alert(1)'},
    {name:'깨진 곳', bookUrl:'not a url'}
  ]}]);
  assert.equal(day.spots[0].bookUrl, 'https://www.visitjeju.net/kr/detail/view?contentsid=CONT_1');
  assert.equal(day.spots[0].kakaoId, '8137012');
  assert.equal(day.spots[1].bookUrl, undefined, 'http(s)가 아닌 링크는 들이지 않는다');
  assert.equal(day.spots[2].bookUrl, undefined);
  // 링크 하나 때문에 초안 전체가 거절되지 않는다 — 그리고 저장본에도 남는다
  const r = L.validateTripPayload({ name:'초안', start:'2026-11-05', days:[day] });
  assert.equal(r.ok, true);
  assert.equal(r.value.days[0].spots[0].bookUrl, 'https://www.visitjeju.net/kr/detail/view?contentsid=CONT_1');
  assert.equal(r.value.days[0].spots[0].kakaoId, '8137012');
});

test('normalizeDraftDays 결과는 validateTripPayload를 통과한다', () => {
  // 눕히는 목적이 바로 이것 — 자유 입력이 검증에서 통째로 거절되지 않게
  const days = L.normalizeDraftDays([{ title:'x', spots:[{name:'A', lat:'33.5', lng:'126.5'}] }]);
  const r = L.validateTripPayload({ name:'초안', start:'2026-08-01', days });
  assert.equal(r.ok, true);
  assert.equal(r.value.days[0].spots[0].name, 'A');
});

test('extractJson — 인사말·코드펜스가 붙어도 JSON만 떼어낸다', () => {
  assert.equal(L.extractJson('네, 정리했습니다!\n```json\n{"a":1}\n```'), '{"a":1}');
  assert.equal(L.extractJson('{"a":1}'), '{"a":1}');
  assert.equal(L.extractJson('  {"a":{"b":2}} 뒤에 말 '), '{"a":{"b":2}}');
  // 중괄호가 없으면 원문 그대로 — 호출측이 JSON.parse 실패로 다룬다
  assert.equal(L.extractJson('중괄호 없음'), '중괄호 없음');
  assert.equal(L.extractJson(''), '');
  assert.equal(L.extractJson(undefined), '');
});

test('extMapLink — 국내는 카카오맵, 해외는 구글', () => {
  // 한국에서는 카카오맵만 실제 내비가 된다
  const kr = L.extMapLink({ name: '제주공항', lat: 33.5104, lng: 126.4914 });
  assert.ok(kr.href.startsWith('https://map.kakao.com/link/search/'));
  assert.match(kr.label, /카카오맵/);

  const jp = L.extMapLink({ name: 'Tokyo Tower', lat: 35.6586, lng: 139.7454 });
  assert.ok(jp.href.startsWith('https://www.google.com/maps/search/'));
  assert.match(jp.label, /Google/);

  // 이름은 URL 인코딩된다 — 공백·특수문자가 링크를 깨뜨리지 않게
  const enc = L.extMapLink({ name: '카페 & 로스터리', lat: 37.5, lng: 127.0 });
  assert.ok(!enc.href.includes(' '));
  assert.ok(enc.href.includes(encodeURIComponent('카페 & 로스터리')));

  // 문자열 좌표도 받는다 (유입 데이터) — 국내 판정만 좌표로 한다
  const str = L.extMapLink({ name: 'x', lat: '33.5', lng: '126.5' });
  assert.ok(str.href.startsWith('https://map.kakao.com/link/search/'));
});

test('extMapLink — 좌표가 아니라 이름으로 찾는다 (어긋난 좌표가 엉뚱한 곳을 열지 않게)', () => {
  // 좌표는 어느 지도를 열지만 정하고, 질의에는 들어가지 않는다
  const jp = L.extMapLink({ name: 'Tokyo Tower', city: '도쿄', lat: 35.6586, lng: 139.7454 });
  assert.ok(!jp.href.includes('35.6586'));
  assert.ok(!jp.href.includes('139.7454'));
  assert.ok(jp.href.includes(encodeURIComponent('도쿄 Tokyo Tower')));

  // 같은 상호가 여러 도시에 있으므로 도시를 앞에 붙인다
  const kr = L.extMapLink({ name: '스타벅스', city: '부산', lat: 35.1, lng: 129.0 });
  assert.ok(kr.href.endsWith(encodeURIComponent('부산 스타벅스')));

  // 이름에 이미 도시가 들어 있으면 두 번 붙이지 않는다
  const dup = L.extMapLink({ name: '부산역', city: '부산', lat: 35.115, lng: 129.04 });
  assert.ok(dup.href.endsWith(encodeURIComponent('부산역')));

  // 기본값 '기타'는 질의를 좁히지 못하므로 붙이지 않는다
  const etc = L.extMapLink({ name: '해운대해수욕장', city: '기타', lat: 35.158, lng: 129.16 });
  assert.ok(etc.href.endsWith(encodeURIComponent('해운대해수욕장')));

  // 이름이 없을 때만 좌표로 찍는다 — 그때는 그것 말고 아는 것이 없다
  const noName = L.extMapLink({ name: '', lat: 33.5, lng: 126.5 });
  assert.ok(noName.href.includes('33.5,126.5'));
  const noNameJp = L.extMapLink({ name: '', lat: 35.6, lng: 139.7 });
  assert.ok(noNameJp.href.includes('35.6,139.7'));
});

test('extMapLink — 카카오 장소 id를 아는 국내 장소는 바로 길찾기', () => {
  // 검색·POI 칩으로 고른 장소는 무엇인지 특정된다 — 검색을 한 번 더 거칠 이유가 없다
  const id = L.extMapLink({ name: '성산일출봉', city: '서귀포', kakaoId: '13525626', lat: 33.458, lng: 126.94 });
  assert.equal(id.href, 'https://map.kakao.com/link/to/13525626');
  assert.match(id.label, /길찾기/);

  // 신원이 이름·좌표를 이긴다 — 이름이 어긋나 있어도 그 장소로 간다
  const renamed = L.extMapLink({ name: '점심', city: '서귀포', kakaoId: '13525626', lat: 33.458, lng: 126.94 });
  assert.equal(renamed.href, 'https://map.kakao.com/link/to/13525626');

  // 해외는 카카오 id가 있어도 카카오맵으로 보내지 않는다 (한국 밖은 길이 없다)
  const jp = L.extMapLink({ name: 'Tokyo Tower', kakaoId: '13525626', lat: 35.6586, lng: 139.7454 });
  assert.ok(jp.href.startsWith('https://www.google.com/maps/search/'));

  // 불량 id는 링크에 들어가지 않는다 — 이름 검색으로 떨어진다
  const bad = L.extMapLink({ name: '성산일출봉', city: '서귀포', kakaoId: 'javascript:alert(1)', lat: 33.458, lng: 126.94 });
  assert.ok(bad.href.startsWith('https://map.kakao.com/link/search/'));
  assert.match(bad.label, /보기/);
});

test('normalizeSpot — 카카오 장소 id는 숫자 문자열만 남는다', () => {
  const spotOf = (kakaoId) => L.normalizeTrip({
    name: 'T', start: '2026-10-01',
    days: [{ title: '', spots: [{ name: '성산일출봉', city: '서귀포', lat: 33.458, lng: 126.94, kakaoId }] }]
  }).days[0].spots[0];

  assert.equal(spotOf('13525626').kakaoId, '13525626');
  assert.equal(spotOf('ChIJ_google').kakaoId, undefined);   // 구글 id를 카카오 칸에 넣지 않는다
  assert.equal(spotOf(13525626).kakaoId, undefined);        // 숫자가 아니라 문자열로만 저장한다
  assert.equal(spotOf('').kakaoId, undefined);
});

test('budgetBookings — 연결된 숙박은 일정 카드 금액이 기준 (이중 계산 방지)', () => {
  const bookings = [
    { id: 'b1', type: 'hotel', title: '제주호텔', price: 200000 },
    { id: 'b2', type: 'car', title: '렌터카', price: 90000 }
  ];
  // 숙소 장소에도 비용을 적었지만 예약에 금액이 있다 → 예약이 기준이다(2026-10-04). 장소 금액은 effectiveCostDays가 계산에서 뺀다
  const linkedWithCost = [{ spots: [
    { name: '제주호텔', stay: true, bookingId: 'b1', cost: 180000 }
  ] }];
  assert.deepEqual(L.budgetBookings(bookings, linkedWithCost).map(b => b.id), ['b1', 'b2']);
  assert.equal(L.effectiveCostDays(linkedWithCost, bookings)[0].spots[0].cost, undefined, '계산용 사본에서 장소 금액이 빠진다');
  assert.equal(linkedWithCost[0].spots[0].cost, 180000, '문서는 그대로');
  // 예약 금액이 없을 때만 장소 금액을 쓰고 그 예약을 뺀다 — 안 그러면 장소에만 적은 돈이 두 번 잡히거나 사라진다
  const unpriced = [{ id: 'b1', type: 'hotel', title: '제주호텔', price: null }, bookings[1]];
  assert.deepEqual(L.budgetBookings(unpriced, linkedWithCost).map(b => b.id), ['b2']);
  assert.equal(L.effectiveCostDays(linkedWithCost, unpriced), linkedWithCost, '바꿀 것이 없으면 같은 배열');

  // 연결했지만 장소에 비용이 없으면 예약 금액을 쓴다 — 안 그러면 돈이 사라진다
  const linkedNoCost = [{ spots: [{ name: '제주호텔', stay: true, bookingId: 'b1' }] }];
  assert.deepEqual(L.budgetBookings(bookings, linkedNoCost).map(b => b.id), ['b1', 'b2']);

  // 비용이 0이면 '입력 안 함'과 같다
  const zeroCost = [{ spots: [{ name: '제주호텔', bookingId: 'b1', cost: 0 }] }];
  assert.deepEqual(L.budgetBookings(bookings, zeroCost).map(b => b.id), ['b1', 'b2']);

  // 연결이 없으면 일정에 대응하는 장소가 없다 → 그대로 센다
  const unlinked = [{ spots: [{ name: '어떤 숙소', stay: true, cost: 200000 }] }];
  assert.deepEqual(L.budgetBookings(bookings, unlinked).map(b => b.id), ['b1', 'b2']);

  // 렌터카·항공은 장소 연결(bookingId)이 없으므로 영향받지 않는다
  const carLinked = [{ spots: [{ name: '제주공항', carPickupId: 'b2', cost: 50000 }] }];
  assert.deepEqual(L.budgetBookings(bookings, carLinked).map(b => b.id), ['b1', 'b2']);

  // 방어: 이상한 입력
  assert.deepEqual(L.budgetBookings(null, null), []);
  assert.deepEqual(L.budgetBookings(bookings, [{ spots: null }, null]).map(b => b.id), ['b1', 'b2']);
});

test('parseMoney — 통화 기호·접미사 (유로 포함)', () => {
  assert.deepEqual(L.parseMoney('입장료 €80'), {cost:80,cur:'EUR',raw:'€80'});
  assert.deepEqual(L.parseMoney('120,000 유로'), {cost:120000,cur:'EUR',raw:'120,000 유로'});
  assert.equal(L.parseMoney('$50').cur, 'USD');
  assert.equal(L.parseMoney('5000엔').cur, 'JPY');
  assert.equal(L.parseMoney('元300').cur, 'CNY');
  assert.equal(L.parseMoney('20000원').cur, 'KRW');
  assert.equal(L.parseMoney('메모만 있음'), null);
  // 유로 금액이 붙은 장소 줄이 직접 형식에서 EUR로 파싱되는지
  const t=L.parseDirect('[Day 1]\n- 알카사르 | 세비야 | 입장 €14.5');
  assert.equal(t.days[0].spots[0].cost, 14.5);
  assert.equal(t.days[0].spots[0].cur, 'EUR');
});

test('parseMoney — 센트와 천 단위 구분을 함께 보존하고 깨진 금액을 부분 추출하지 않는다', () => {
  for (const [text, amount] of [['€12.50', 12.5], ['12.50유로', 12.5], ['12,50 유로', 12.5], ['€1,234.50', 1234.5], ['1.234,50 유로', 1234.5]]) {
    assert.equal(L.parseMoney(text)?.cost, amount, text);
    assert.equal(L.parseMoney(text)?.cur, 'EUR');
  }
  assert.equal(L.parseMoney('12..50 유로'), null);
  assert.equal(L.parseMoney('12.50엔'), null, '정수 통화의 소수는 조용히 다른 금액으로 바꾸지 않는다');
});

test('normalizeTrip — EUR 통화 유지, 알 수 없는 통화는 제거', () => {
  const ok=L.normalizeTrip({days:[{spots:[{name:'A',cost:80,cur:'EUR'}]}]});
  assert.equal(ok.days[0].spots[0].cur, 'EUR');
  const bad=L.normalizeTrip({days:[{spots:[{name:'A',cost:80,cur:'GBP'}]}]});
  assert.equal('cur' in bad.days[0].spots[0], false);
});

test('dayAnchor — 숙소 우선·마지막 숙소·폴백·빈날', () => {
  // 1. 숙소가 마지막 항목인 날 → 숙소
  assert.equal(L.dayAnchor({spots:[{lat:1,lng:1},{lat:2,lng:2,stay:true,name:'h'}]}).name, 'h');
  // 2. 숙소 뒤에 저녁 일정이 있어도 숙소를 앵커로
  assert.equal(L.dayAnchor({spots:[{lat:1,lng:1,stay:true,name:'hotel'},{lat:3,lng:3,name:'dinner'}]}).name, 'hotel');
  // 3. 숙소가 여러 개면 마지막 숙소
  assert.equal(L.dayAnchor({spots:[{lat:1,lng:1,stay:true,name:'h1'},{lat:2,lng:2},{lat:5,lng:5,stay:true,name:'h2'}]}).name, 'h2');
  // 4. 숙소 없는 날 → 마지막 위치 장소
  assert.equal(L.dayAnchor({spots:[{lat:1,lng:1},{lat:9,lng:9,name:'last'}]}).name, 'last');
  // 5. 빈 일자·좌표 없는 장소만 → null (앱은 이 경우 이전 유효 기준점을 유지)
  assert.equal(L.dayAnchor({spots:[]}), null);
  assert.equal(L.dayAnchor({spots:[{name:'noloc'}]}), null);
  assert.equal(L.dayAnchor({}), null);
});

test('computeTimeline — 숙소→첫 장소 이동시간·고정시각 충돌·좌표없는 첫 장소', () => {
  const anchor={lat:2,lng:2,stay:true};
  const leg40={legMin:()=>40};   // 모든 구간 40분(결정적)
  // 6. 전날 숙소 → 첫 장소 이동시간 반영: 09:00 출발 + 40분 = 09:40
  const t6=L.computeTimeline({startAt:'09:00',spots:[{lat:1,lng:1}]},{legMin:()=>40,startAnchor:anchor});
  assert.equal(t6[0].eta, L.parseHM('09:40'));
  // startAnchor 없으면 이동시간 안 더함 → 첫 장소 = 시작시각
  const t6b=L.computeTimeline({startAt:'09:00',spots:[{lat:1,lng:1}]},leg40);
  assert.equal(t6b[0].eta, L.parseHM('09:00'));
  // 7. 첫 장소 고정 도착시각(09:20)이 자연 도착(09:40)보다 이르면 충돌
  const t7=L.computeTimeline({startAt:'09:00',spots:[{lat:1,lng:1,at:'09:20'}]},{legMin:()=>40,startAnchor:anchor});
  assert.equal(t7[0].fixed, true);
  assert.equal(t7[0].conflict, true);
  assert.equal(t7[0].eta, L.parseHM('09:20'));
  // 8. 좌표 없는 첫 장소는 이동 구간에서 제외 → 첫 '유효' 장소에 숙소 이동시간 반영
  const t8=L.computeTimeline({startAt:'09:00',spots:[{name:'noloc',stayMin:0},{lat:1,lng:1}]},{legMin:()=>40,startAnchor:anchor});
  assert.equal(t8[0].eta, L.parseHM('09:00'));   // 좌표없는 첫 장소: 이동 없음
  assert.equal(t8[1].eta, L.parseHM('09:40'));   // 첫 유효 장소: 숙소→여기 40분
});

test('anchor 단일 기준 — 지도·재생·타임라인 공용 (숙소 뒤 일정 있어도 숙소)', () => {
  // 완료조건: 숙소 뒤에 다른 일정이 있어도 다음날 연결선/재생/거리/ETA가 모두 숙소에서 시작
  const day={spots:[{lat:1,lng:1,name:'lunch'},{lat:2,lng:2,stay:true,name:'stay'},{lat:3,lng:3,name:'night'}]};
  const a=L.dayAnchor(day);
  assert.equal(a.name, 'stay');                          // 마지막 장소(night)가 아니라 숙소
  // 같은 anchor를 startAnchor로 넘기면 다음날 첫 장소 ETA도 숙소 기준
  const next=L.computeTimeline({startAt:'08:00',spots:[{lat:9,lng:9}]},{legMin:()=>30,startAnchor:a});
  assert.equal(next[0].eta, L.parseHM('08:30'));
});

test('dayStartAnchor — 이월 정책(previous/none)·빈 일자 건너뜀·첫날', () => {
  const stayDay={spots:[{lat:1,lng:1},{lat:2,lng:2,stay:true,name:'hotel'}]};
  const spotDay={spots:[{lat:3,lng:3,name:'A'}]};
  const empty={spots:[]};
  // 기본(정책 없음): 직전 일자의 dayAnchor(숙소)
  assert.equal(L.dayStartAnchor([stayDay, spotDay], 1).name, 'hotel');
  // 'none' 정책: 이월 없음
  assert.equal(L.dayStartAnchor([stayDay, {spots:[{lat:3,lng:3}],startPolicy:'none'}], 1), null);
  // 첫날은 이월 대상 없음
  assert.equal(L.dayStartAnchor([stayDay, spotDay], 0), null);
  // 중간 빈 일자는 건너뛰고 그 이전 유효 일자 기준 유지
  assert.equal(L.dayStartAnchor([stayDay, empty, spotDay], 2).name, 'hotel');
  // 직전 유효 일자에 숙소가 없으면 마지막 위치 장소
  assert.equal(L.dayStartAnchor([spotDay, {spots:[{lat:9,lng:9}]}], 1).name, 'A');
});

test('dayStartAnchor — 연결된 호텔 예약의 연박과 체크아웃 아침 출발', () => {
  const hotel={lat:1,lng:1,name:'예약 숙소',stay:true,bookingId:'hotel-1'};
  const sightseeing=()=>({spots:[{lat:3,lng:3,name:'관광 마지막 장소'}]});
  const days=[{spots:[hotel]},sightseeing(),sightseeing(),sightseeing(),sightseeing()];
  const bookings=[{id:'hotel-1',type:'hotel',start:'2026-10-01',end:'2026-10-04'}];
  for(const di of [1,2,3]) assert.equal(L.dayStartAnchor(days,di,bookings),hotel,'체크아웃 아침까지 숙소에서 출발');
  assert.equal(L.dayStartAnchor(days,4,bookings).name,'관광 마지막 장소');
  const explicit=[{spots:[{...hotel,nights:1}]},sightseeing(),sightseeing()];
  assert.equal(L.dayStartAnchor(explicit,2,bookings),explicit[0].spots[0],'연결된 예약 기간이 장소의 nights보다 먼저(2026-10-04)');
  assert.equal(L.dayStartAnchor(days,2,[{...bookings[0],type:'car'}]).name,'관광 마지막 장소','호텔 예약만 연박에 사용');
  assert.equal(L.dayStartAnchor(days,2,[{...bookings[0],end:'2026-02-30'}]).name,'관광 마지막 장소','유효하지 않은 기간은 기본 1박');
  assert.equal(L.dayStartAnchor([days[0],days[1],{...days[2],startPolicy:'none'}],2,bookings),null);
});

test('연박(nights) — 한 번 등록한 숙소가 묵는 동안 계속 출발 기준', () => {
  // 세비야 4박: Day0 체크인, Day1~3은 관광만 (숙소 재등록 없음)
  const checkIn={spots:[{lat:1,lng:1,name:'도착'},{lat:2,lng:2,stay:true,nights:4,name:'세비야숙소'}]};
  const sight=(/**@type{string}*/n)=>({spots:[{lat:3,lng:3,name:n+'-1'},{lat:4,lng:4,name:n+'-2'}]});
  const days=[checkIn, sight('D1'), sight('D2'), sight('D3'), sight('D4')];
  // 4박 = 이후 4일 아침(Day1~4)이 모두 숙소에서 출발
  for(const di of [1,2,3,4]) assert.equal(L.dayStartAnchor(days,di).name, '세비야숙소', 'day'+di);
  // 5일째(체크아웃 다음날)는 더 이상 숙소가 아님 → 직전 일자 마지막 위치
  assert.equal(L.dayStartAnchor(days.concat([sight('D5')]),5).name, 'D4-2');
  // 미지정(nights 없음)은 1박 = 기존 동작 유지
  const one=[{spots:[{lat:2,lng:2,stay:true,name:'1박'}]}, sight('X'), sight('Y')];
  assert.equal(L.dayStartAnchor(one,1).name, '1박');
  assert.equal(L.dayStartAnchor(one,2).name, 'X-2');
  // 연박 중 새 숙소를 등록하면 그때부터 새 숙소가 기준 (가까운 날 우선)
  const moved=[checkIn, sight('D1'), {spots:[{lat:7,lng:7,stay:true,name:'새숙소'}]}, sight('D3')];
  assert.equal(L.dayStartAnchor(moved,3).name, '새숙소');
  // stayNights: 미지정·비정상 → 1, 상한은 여행 기간 상한(TC_LIMITS.days)
  assert.equal(L.stayNights({}), 1);
  assert.equal(L.stayNights({nights:'x'}), 1);
  assert.equal(L.stayNights({nights:0}), 1);
  assert.equal(L.stayNights({nights:4}), 4);
  assert.equal(L.stayNights({nights:999}), L.TC_LIMITS.days);
});

// 2026-10-02: 연박 상한이 60이라 90일 여행의 75박 숙소가 저장할 때마다 60박으로 잘렸다.
// 여행이 90일까지 되면 한 숙소에 그만큼 묵을 수 있다 — 상한은 여행 기간 상한 하나다.
test('연박 상한은 여행 기간 상한과 같다 — 긴 여행의 숙소를 저장에서 자르지 않는다', () => {
  const max=L.TC_LIMITS.days;
  assert.equal(L.stayNights({nights:75}), 75);
  assert.equal(L.stayNights({nights:max}), max);
  assert.equal(L.stayNights({nights:max+1}), max);
  const trip=(nights)=>L.normalizeTrip({name:'장기', days:[{spots:[{name:'숙소',lat:1,lng:1,stay:true,nights}]}]});
  assert.equal(trip(75).days[0].spots[0].nights, 75, '저장해도 75박 그대로다');
  assert.equal(trip(max+10).days[0].spots[0].nights, max);
  // 75박이면 76일째 아침까지 숙소에서 출발한다(체크아웃 다음 날부터는 아니다)
  const stay={spots:[{lat:2,lng:2,stay:true,nights:75,name:'장기숙소'}]};
  const days=[stay].concat(Array.from({length:77},(_,i)=>({spots:[{lat:3,lng:3,name:'D'+(i+1)}]})));
  assert.equal(L.dayStartAnchor(days,75).name, '장기숙소');
  assert.notEqual(L.dayStartAnchor(days,76).name, '장기숙소');
  // 비용도 75박을 다 센다 — 이월 몫을 찾는 창이 60일이면 61~74박째 몫이 어느 날에도 없었다
  const costly=[{spots:[{lat:2,lng:2,stay:true,nights:75,name:'장기숙소',cost:75000}]}]
    .concat(Array.from({length:max-1},()=>({spots:[]})));
  const shares=costly.map((_,di)=>L.stayCostShares(costly,di));
  const nightly=shares.map((s,di)=>di===0? s.own[0] : s.carried.reduce((a,c)=>a+c.amount,0));
  assert.deepEqual(nightly.slice(0,75), Array(75).fill(1000), '75박 모두 하루치가 잡힌다');
  assert.ok(nightly.slice(75).every(v=>v===0), '체크아웃 날부터는 몫이 없다');
  assert.equal(nightly.reduce((a,v)=>a+v,0), 75000, '하루치를 모두 더하면 장소 비용 전액이다');
  assert.equal(L.dayEnteredCostOn(costly,70,{KRW:1}), 1000);
});

test('비숙소 전날 마지막 장소도 다음날 ETA에 반영 (anchor 배선 회귀 방지)', () => {
  const prevDay={spots:[{lat:1,lng:1,name:'A'},{lat:2,lng:2,name:'last'}]};   // 숙소 없음
  const today={startAt:'09:00', spots:[{lat:3,lng:3,name:'first'}]};
  const anchor=L.dayStartAnchor([prevDay, today], 1);
  assert.equal(anchor.name, 'last');                                          // 마지막 위치 장소(비숙소)
  // 앵커를 넘기면 숙소가 아니어도 이동시간이 첫 장소 ETA에 반영돼야 한다
  assert.equal(L.computeTimeline(today, {legMin:()=>20, startAnchor:anchor})[0].eta, L.parseHM('09:20'));
  // 앵커가 없으면(none 정책 등) 이동 미반영 → 시작시각 그대로
  assert.equal(L.computeTimeline(today, {legMin:()=>20})[0].eta, L.parseHM('09:00'));
});

test('normalizeTrip — 유입 데이터 검증·기본값·크래시 방어', () => {
  // 복구 불가 → null
  assert.equal(L.normalizeTrip(null), null);
  assert.equal(L.normalizeTrip('x'), null);
  assert.equal(L.normalizeTrip({}), null);
  assert.equal(L.normalizeTrip({days:[]}), null);
  // 정상: schemaVersion 부여·id 보존·누락 mode 기본값
  const ok=L.normalizeTrip({id:'abc',name:'여행',start:'2026-08-01',days:[{spots:[{name:'A',lat:35.8,lng:129.2,city:'경주'}]}]});
  assert.equal(ok.id,'abc'); assert.equal(ok.schemaVersion,2);
  assert.equal(ok.days[0].mode,'car'); assert.equal(ok.days[0].spots[0].lat,35.8);
  // 잘못된 좌표 → null
  const bad=L.normalizeTrip({days:[{spots:[{name:'X',lat:'zz',lng:999}]}]});
  assert.equal(bad.days[0].spots[0].lat,null); assert.equal(bad.days[0].spots[0].lng,null);
  // 회귀: '위치 없음'(lat:null — normalizeSpot 자신의 출력)이 재정규화에서 (0,0)이 되면 안 된다
  // (+null=0이라 저장→재로드 시 위치 미지정 장소가 아프리카 앞바다 실좌표로 둔갑했다)
  const round=L.normalizeTrip(JSON.parse(JSON.stringify(
    L.normalizeTrip({days:[{spots:[{name:'위치미정'}]}]}))));
  assert.equal(round.days[0].spots[0].lat,null); assert.equal(round.days[0].spots[0].lng,null);
  const blank=L.normalizeTrip({days:[{spots:[{name:'B',lat:'',lng:' '},{name:'C',lat:true,lng:[]}]}]});
  assert.equal(blank.days[0].spots[0].lat,null); assert.equal(blank.days[0].spots[1].lat,null);
  // 숫자 문자열 좌표는 계속 인정
  const strNum=L.normalizeTrip({days:[{spots:[{name:'D',lat:'35.8',lng:'129.2'}]}]});
  assert.equal(strNum.days[0].spots[0].lat,35.8);
  // 알 수 없는 mode·통화·구간수단·정책·시각·값 → 제거/기본
  const cl=L.normalizeTrip({start:'nope',days:[{mode:'zzz',startPolicy:'weird',startAt:'25:99',spots:[{name:'Y',cur:'GBP',legMode:'rocket',at:'9:5',stayMin:'x',cost:-5}]}]});
  assert.equal(cl.start,'');                    // 잘못된 날짜 → ''
  assert.equal(cl.days[0].mode,'car');
  assert.equal('startPolicy' in cl.days[0], false);
  assert.equal('startAt' in cl.days[0], false);   // 25:99 거부
  const s=cl.days[0].spots[0];
  assert.equal('cur' in s,false); assert.equal('legMode' in s,false);
  assert.equal('at' in s,false); assert.equal('stayMin' in s,false);
  assert.equal(s.cost,0);                          // 음수 → 0
  // startPolicy:'none'·정상 시각·통화는 유지
  const keep=L.normalizeTrip({days:[{startPolicy:'none',startAt:'08:30',spots:[{name:'Z',cur:'USD',legMode:'flight',at:'14:00'}]}]});
  assert.equal(keep.days[0].startPolicy,'none'); assert.equal(keep.days[0].startAt,'08:30');
  assert.equal(keep.days[0].spots[0].cur,'USD'); assert.equal(keep.days[0].spots[0].legMode,'flight');
  // 쓰레기 day/spot 섞여도 크래시 없이
  const g=L.normalizeTrip({days:[null,'x',{spots:['bad',null,{name:'W',lat:1,lng:1}]}]});
  assert.equal(g.days.length,3); assert.equal(g.days[2].spots[2].name,'W');
});

test('validateTripPayload — 제한·위험 키·URL을 전체 거부하고 알 수 없는 필드는 보존',()=>{
  const base={name:'안전한 여행',futureField:{kept:true},days:[{spots:[{name:'A',lat:37.5,lng:127,bookUrl:'https://example.com/ticket'}]}]};
  const ok=L.validateTripPayload(base);
  assert.equal(ok.ok,true); assert.equal(ok.value.futureField.kept,true); assert.equal(ok.value.schemaVersion,2);
  assert.equal(L.validateTripPayload({...base,days:Array.from({length:L.TC_LIMITS.days+1},()=>({spots:[]}))}).ok,false);
  assert.equal(L.validateTripPayload({...base,days:[{spots:[{name:'A',lat:999,lng:127}]}]}).ok,false);
  assert.equal(L.validateTripPayload({...base,days:[{spots:[{name:'A',lat:null,lng:null,bookUrl:'javascript:alert(1)'}]}]}).ok,false);
  assert.equal(L.validateTripPayload({...base,schemaVersion:L.TC_SCHEMA+1}).ok,false);
  const dangerous=JSON.parse('{"days":[{"spots":[]}],"__proto__":{"polluted":true}}');
  assert.equal(L.validateTripPayload(dangerous).ok,false);
});

test('parseTripPayload/parseStorePayload — 크기와 모든 여행을 원자적으로 검증',()=>{
  const trip={id:'one',days:[{spots:[]}]};
  assert.equal(L.parseTripPayload(JSON.stringify(trip)).ok,true);
  assert.equal(L.parseTripPayload('x'.repeat(L.TC_LIMITS.jsonBytes+1)).ok,false);
  const good=L.parseStorePayload(JSON.stringify({activeId:'missing',trips:[trip]}));
  assert.equal(good.ok,true); assert.equal(good.value.activeId,'one');
  const bad=L.parseStorePayload(JSON.stringify({activeId:'one',trips:[trip,{days:[{spots:[{lat:0}]}]}]}));
  assert.equal(bad.ok,false);
});

test('parseStorePayload salvage — 여행 하나가 걸려도 나머지 여행을 버리지 않는다',()=>{
  const ok={id:'one',name:'멀쩡한 여행',days:[{spots:[]}]};
  const long={id:'two',name:'긴 메모',days:[{note:'가'.repeat(L.TC_LIMITS.stringChars+1),spots:[{name:'A',desc:'x'.repeat(L.TC_LIMITS.stringChars+50)}]}]};
  const broken={id:'three',name:'깨진 여행',days:[{spots:[{lat:0}]}]};
  const raw=JSON.stringify({activeId:'two',trips:[ok,long,broken]});
  // 기본은 그대로 전부 아니면 거절이다 — 다른 탭·Next가 들이는 길
  assert.equal(L.parseStorePayload(raw).ok,false);
  const r=L.parseStorePayload(raw,{salvage:true});
  assert.equal(r.ok,true);
  assert.deepEqual(r.value.trips.map(t=>t.id),['one','two']);
  assert.equal(r.value.activeId,'two','보던 여행이 살아 있으면 그대로 연다');
  // 길이만 넘은 문자열은 허용 길이까지 남긴다 — 여행을 통째로 잃지 않는다
  assert.equal(r.value.trips[1].days[0].note.length,L.TC_LIMITS.stringChars);
  assert.equal(r.value.trips[1].days[0].spots[0].desc.length,L.TC_LIMITS.stringChars);
  assert.deepEqual(r.repaired,['긴 메모']);
  assert.deepEqual(r.rejected.map(x=>x.name),['깨진 여행']);
  assert.ok(r.rejected[0].error);
  // 고친 결과는 기본 검증도 통과한다 — 다시 저장하면 다음 실행에서 걸리지 않는다
  assert.equal(L.parseStorePayload(JSON.stringify(r.value)).ok,true);
  // 한도를 넘는 여행 수: 멀쩡한 여행을 목록에서 빼지 않는다(로그인 병합·충돌 사본은 한도를 넘길 수 있다) — 알릴 것도 없다
  const many=[]; for(let i=0;i<L.TC_LIMITS.trips+1;i++) many.push({id:'t'+i,name:'여행 '+i,days:[{spots:[]}]});
  assert.equal(L.parseStorePayload(JSON.stringify({trips:many})).ok,false);
  const m=L.parseStorePayload(JSON.stringify({activeId:'t'+L.TC_LIMITS.trips,trips:many}),{salvage:true});
  assert.equal(m.ok,true); assert.equal(m.value.trips.length,L.TC_LIMITS.trips+1);
  assert.equal(m.value.activeId,'t'+L.TC_LIMITS.trips,'보던 여행도 그대로다');
  assert.equal(m.rejected,undefined); assert.equal(m.repaired,undefined);
  // 살릴 여행이 하나도 없으면 실패다
  assert.equal(L.parseStorePayload(JSON.stringify({trips:[broken]}),{salvage:true}).ok,false);
  // 멀쩡한 저장소는 salvage여도 결과가 같다(rejected·repaired를 달지 않는다)
  const clean=L.parseStorePayload(JSON.stringify({activeId:'one',trips:[ok]}),{salvage:true});
  assert.equal(clean.ok,true); assert.equal(clean.rejected,undefined); assert.equal(clean.repaired,undefined);
});

test('normalizeBooking / normalizeTrip.bookings — 예약(가격 추적) 유입 방어', () => {
  // 정상: 기본값 채움 (type 기본 hotel, track 기본 on)
  const ok=L.normalizeBooking({id:'bk1', title:' Cap Rocat ', price:1350000.4, cur:'EUR', start:'2026-10-30', end:'2026-11-01', freeCancelUntil:'2026-10-20', cancelFee:100000});
  assert.equal(ok.type,'hotel'); assert.equal(ok.title,'Cap Rocat');
  assert.equal(ok.price,1350000.4); assert.equal(ok.cur,'EUR'); assert.equal(ok.track,true); // 외화 소수 보존
  assert.equal(ok.cancelFee,100000); assert.equal(ok.freeCancelUntil,'2026-10-20');
  // track:false는 유지
  assert.equal(L.normalizeBooking({id:'bk2', track:false}).track, false);
  // 조건 매칭 필드: 인원·객실 clamp, 객실명 trim, 조식 bool, ptoken/saved 검증
  const cond=L.normalizeBooking({id:'bk9', adults:12, rooms:0, roomName:'  Deluxe Double  ', breakfast:1, ptoken:'tok_ABC-123', saved:70000.6, refundable:false});
  assert.equal(cond.adults,8); assert.equal(cond.rooms,1);
  assert.equal(cond.roomName,'Deluxe Double'); assert.equal(cond.breakfast,true);
  assert.equal(cond.ptoken,'tok_ABC-123'); assert.equal(cond.saved,70001);
  assert.equal(cond.refundable,false);
  assert.equal('ptoken' in L.normalizeBooking({id:'bk9', ptoken:'bad token!'}), false);
  // 구버전 호환: refundable 미지정 + 무료취소 기한 있음 → refundable=true 유도
  assert.equal(L.normalizeBooking({id:'bk8', freeCancelUntil:'2026-10-20'}).refundable, true);
  assert.equal('refundable' in L.normalizeBooking({id:'bk7'}), false);   // 아무 정보 없으면 '모름' 유지
  // 예약번호 — iOS TripBooking.confirmation과 같은 키를 보존한다(웹 편집기가 이 키로 쓴다). 글자로만, 비면 뗀다
  assert.equal(L.normalizeBooking({id:'bk6', confirmation:'  ABC123 '}).confirmation, 'ABC123');
  assert.equal(L.normalizeBooking({id:'bk6', confirmation:4512}).confirmation, '4512');
  assert.equal('confirmation' in L.normalizeBooking({id:'bk6', confirmation:'  '}), false);
  assert.equal('confirmation' in L.normalizeBooking({id:'bk6', confirmation:{x:1}}), false);
  assert.equal(L.normalizeTrip({days:[{spots:[]}], bookings:[{id:'bk5', confirmation:'Q-77'}]}).bookings[0].confirmation, 'Q-77');
  // 스팟 placeId: 형식 밖이면 제거
  const sp=L.normalizeTrip({days:[{spots:[{name:'A',placeId:'ChIJd8BlQ2BZwokRAFUEcm_qrcA'},{name:'B',placeId:'<bad>'}]}]});
  assert.equal(sp.days[0].spots[0].placeId,'ChIJd8BlQ2BZwokRAFUEcm_qrcA');
  assert.equal('placeId' in sp.days[0].spots[1], false);
  // 불량 id(형식 밖 문자)는 항목째 버림 — inline onclick 인자로 쓰여 안전해야 함
  assert.equal(L.normalizeBooking({id:"a'b", price:1}), null);
  assert.equal(L.normalizeBooking({id:'', price:1}), null);
  assert.equal(L.normalizeBooking({price:1}), null);
  assert.equal(L.normalizeBooking('x'), null);
  // 알 수 없는 type·통화·잘못된 날짜·음수 수수료 → 기본/제거
  const bad=L.normalizeBooking({id:'bk3', type:'yacht', cur:'GBP', start:'10/30', freeCancelUntil:'soon', cancelFee:-5, price:'x'});
  assert.equal(bad.type,'hotel'); assert.equal('cur' in bad,false);
  assert.equal('start' in bad,false); assert.equal('freeCancelUntil' in bad,false);
  assert.equal(bad.cancelFee,0); assert.equal(bad.price,0);
  // normalizeTrip: 불량 항목만 걸러내고, 전부 불량이면 필드 생략. 스팟의 불량 bookingId도 제거
  const t=L.normalizeTrip({days:[{spots:[{name:'A',bookingId:'bk1'},{name:'B',bookingId:'<x>'}]}],
    bookings:[{id:'bk1',price:1000}, {id:'no way!'}, null]});
  assert.equal(t.bookings.length,1); assert.equal(t.bookings[0].id,'bk1');
  assert.equal(t.days[0].spots[0].bookingId,'bk1');
  assert.equal('bookingId' in t.days[0].spots[1],false);
  const none=L.normalizeTrip({days:[{spots:[]}], bookings:['x']});
  assert.equal('bookings' in none,false);
});

test('normalizeBooking — 시세 조회용 영문명(enName) 보존·검증', () => {
  const ok = L.normalizeTrip({ days:[{spots:[]}], bookings:[{ id:'bk1', title:'롯데호텔 서울', enName:'Lotte Hotel Seoul' }] });
  assert.equal(ok.bookings[0].enName, 'Lotte Hotel Seoul');
  const bad = L.normalizeTrip({ days:[{spots:[]}], bookings:[{ id:'bk2', title:'x', enName:{} }] });
  assert.equal('enName' in bad.bookings[0], false, '문자열 아니면 제거');
});

test('cityFromKakaoAddress — 광역시는 그 자체, 도는 시/군을 도시로', () => {
  assert.equal(L.cityFromKakaoAddress('서울 중구 을지로 12'), '서울');
  assert.equal(L.cityFromKakaoAddress('서울특별시 종로구 세종대로 175'), '서울');
  assert.equal(L.cityFromKakaoAddress('경기 성남시 분당구 판교역로 235'), '성남');
  assert.equal(L.cityFromKakaoAddress('제주특별자치도 제주시 첨단로 242'), '제주');
  assert.equal(L.cityFromKakaoAddress('강원특별자치도 춘천시 중앙로 1'), '춘천');
  assert.equal(L.cityFromKakaoAddress('충청북도 청주시 상당구'), '청주');
  assert.equal(L.cityFromKakaoAddress('전남 순천시 중앙로'), '순천');
  assert.equal(L.cityFromKakaoAddress('경북 울릉군 울릉읍'), '울릉');
  assert.equal(L.cityFromKakaoAddress(''), '');
  assert.equal(L.cityFromKakaoAddress(null), '');
});

test('장소 카테고리 — 검색 결과 분류(카카오/구글)', () => {
  assert.equal(L.catFromKakao('AD5'), 'stay');
  assert.equal(L.catFromKakao('CE7'), 'cafe');
  assert.equal(L.catFromKakao('FD6'), 'food');
  assert.equal(L.catFromKakao('SW8'), 'transport');
  assert.equal(L.catFromKakao('PK6'), null, '분류가 없는 코드는 추측하지 않는다');
  assert.equal(L.catFromKakao(undefined), null);

  assert.equal(L.catFromGoogle(['lodging','point_of_interest']), 'stay');
  assert.equal(L.catFromGoogle(['airport']), 'transport');
  assert.equal(L.catFromGoogle(['store','cafe']), 'cafe', '넓은 타입(store)은 분류에 안 쓴다');
  assert.equal(L.catFromGoogle(['store','restaurant'], 'store'), 'food', 'primaryType이 넓어도 구체적인 types가 살아난다');
  assert.equal(L.catFromGoogle(['store']), null, '그냥 store면 추측하지 않는다');
  assert.equal(L.catFromGoogle(['restaurant'], 'cafe'), 'cafe', 'primaryType이 있으면 그게 대표 성격');
  assert.equal(L.catFromGoogle(null, null), null);
});

test('장소 카테고리 — 이름 추론은 한/영 모두, 못 잡으면 null', () => {
  assert.equal(L.catFromName('Mediodía Hotel'), 'stay');
  assert.equal(L.catFromName('마드리드 바하라스 공항'), 'transport');
  assert.equal(L.catFromName('DABOV Specialty Coffee Spain'), 'cafe');
  assert.equal(L.catFromName('Restaurant Manique'), 'food');
  assert.equal(L.catFromName('세비야 대성당'), 'sight');
  assert.equal(L.catFromName('El Retiro Park'), 'nature');
  assert.equal(L.catFromName('트리아나 시장'), 'shop');
  assert.equal(L.catFromName('Riyadh Air Metropolitano Stadium'), 'activity');
  assert.equal(L.catFromName('Cháchara'), null, '모르면 추측하지 않는다');
  assert.equal(L.catFromName(''), null);
});

test('spotCatOf — 명시값 > 🏠 숙소 > 이름 추론 순', () => {
  assert.equal(L.spotCatOf({name:'아무데나', cat:'cafe'}).id, 'cafe');
  assert.equal(L.spotCatOf({name:'아무데나', stay:true}).id, 'stay', '🏠 체크만으로도 숙소 아이콘');
  assert.equal(L.spotCatOf({name:'Cap Rocat', stay:true, cat:'sight'}).id, 'sight', '명시값이 숙소 플래그를 이긴다');
  assert.equal(L.spotCatOf({name:'세비야 대성당'}).id, 'sight', '저장값이 없으면 이름으로 추론');
  assert.equal(L.spotCatOf({name:'Cháchara'}), null);
  assert.equal(L.spotCatOf(null), null);
  assert.equal(L.spotCatOf({name:'x', cat:'없는분류'}), null, '알 수 없는 분류는 무시');
  assert.ok(L.spotCatOf({name:'x', cat:'stay'}).icon, '아이콘·이름을 함께 준다');
});

test('normalizeSpot — 알 수 없는 카테고리는 버리고 유효한 값은 보존', () => {
  const t = L.normalizeTrip({days:[{spots:[
    {name:'a', lat:1, lng:1, cat:'cafe'},
    {name:'b', lat:1, lng:1, cat:'ninja'},
    {name:'c', lat:1, lng:1}
  ]}]});
  assert.equal(t.days[0].spots[0].cat, 'cafe');
  assert.equal('cat' in t.days[0].spots[1], false, '유입 데이터의 이상한 분류는 제거');
  assert.equal('cat' in t.days[0].spots[2], false);
});

test('숙소 복귀 수단은 별도 선택을 우선하고 미지정은 기존 기본값을 유지한다', () => {
  assert.equal(L.returnModeOf({mode:'flight'}), 'car');
  assert.equal(L.returnModeOf({mode:'walk'}), 'walk');
  for(const mode of ['car','taxi','transit','walk','bike','train','flight']) {
    const trip=L.normalizeTrip({days:[{mode:'car',returnMode:mode,spots:[]}]});
    assert.equal(trip.days[0].returnMode, mode);
    assert.equal(L.returnModeOf(trip.days[0]), mode);
  }
  const trip=L.normalizeTrip({days:[{mode:'walk',returnMode:'invalid',spots:[]}]});
  assert.equal(trip.days[0].returnMode, undefined);
  assert.equal(L.returnModeOf(trip.days[0]), 'walk');
});

test('dayReturnStay — 그날 숙소로 동선을 닫되, 이미 닫혔거나 숙소가 없으면 안 붙인다', () => {
  const P = (lat) => ({lat, lng:1});
  const tail = {title:'',spots:[Object.assign({name:'다음날'},P(7))]};   // 마지막 날에는 복귀가 없다 — 아래 별도 테스트

  // 그날 등록한 숙소가 중간에 있으면 그 숙소로 복귀
  const own = [{title:'',spots:[
    Object.assign({name:'공항'},P(1)),
    Object.assign({name:'호텔',stay:true},P(2)),
    Object.assign({name:'카페'},P(3))
  ]}, tail];
  assert.equal(L.dayReturnStay(own,0).name,'호텔');

  // 이미 숙소로 끝나면 덧붙이지 않는다
  const closed = [{title:'',spots:[
    Object.assign({name:'카페'},P(1)),
    Object.assign({name:'호텔',stay:true},P(2))
  ]}, tail];
  assert.equal(L.dayReturnStay(closed,0), null);

  // 연박 중이면 그날 숙소가 없어도 전날 숙소로 복귀
  const nights = [
    {title:'',spots:[Object.assign({name:'호텔',stay:true,nights:3},P(2))]},
    {title:'',spots:[Object.assign({name:'박물관'},P(5))]},
    tail
  ];
  assert.equal(L.dayReturnStay(nights,1).name,'호텔');

  // 숙소가 없는 날(출국일 등)엔 아무것도 안 붙인다
  const none = [{title:'',startPolicy:'none',spots:[Object.assign({name:'공항'},P(9))]}, tail];
  assert.equal(L.dayReturnStay(none,0), null);

  // 숙소가 여럿이면 마지막(=그날 실제로 묵는 곳)으로
  const moved = [{title:'',spots:[
    Object.assign({name:'전 호텔',stay:true},P(1)),
    Object.assign({name:'새 호텔',stay:true},P(2)),
    Object.assign({name:'야경'},P(3))
  ]}, tail];
  assert.equal(L.dayReturnStay(moved,0).name,'새 호텔');

  // 좌표 없는 장소만 있거나 빈 날
  assert.equal(L.dayReturnStay([{title:'',spots:[]}, tail],0), null);
  assert.equal(L.dayReturnStay([{title:'',spots:[{name:'좌표없음'}]}, tail],0), null);
  assert.equal(L.dayReturnStay(null,0), null);
});

test('dayReturnStay — 일정의 마지막 날에는 숙소 복귀를 붙이지 않는다 (떠나는 날이다)', () => {
  const P = (lat) => ({lat, lng:1});
  // 체크아웃하고 공항으로 가는 마지막 날. 예전에는 여기에 '🏠 호텔 복귀'가 따라붙어
  // 있지도 않은 이동이 하루 거리·시간·택시비에 얹혔다.
  const last = [
    {title:'',spots:[
      Object.assign({name:'호텔',stay:true,nights:2},P(2)),
      Object.assign({name:'야시장'},P(4))
    ]},
    {title:'',spots:[
      Object.assign({name:'호텔',stay:true},P(2)),
      Object.assign({name:'공항'},P(9))
    ]}
  ];
  assert.equal(L.dayReturnStay(last,1), null, '마지막 날은 돌아가지 않는다');
  assert.equal(L.dayReturnStay(last,0).name, '호텔', '마지막이 아닌 날은 그대로다');

  // 연박이 마지막 날까지 이어져도 마찬가지
  const carried = [
    {title:'',spots:[Object.assign({name:'호텔',stay:true,nights:3},P(2))]},
    {title:'',spots:[Object.assign({name:'박물관'},P(5))]},
    {title:'',spots:[Object.assign({name:'공항'},P(9))]}
  ];
  assert.equal(L.dayReturnStay(carried,2), null);
  assert.equal(L.dayReturnStay(carried,1).name, '호텔');

  // 하루짜리 일정도 그날이 마지막 날이다
  const oneDay = [{title:'',spots:[
    Object.assign({name:'호텔',stay:true},P(2)),
    Object.assign({name:'카페'},P(3))
  ]}];
  assert.equal(L.dayReturnStay(oneDay,0), null);
});

// 체크아웃한 날에는 그 숙소로 돌아가지 않는다. 예전에는 출발 기준점(dayStartAnchor)의 '>=' 범위를
// 그대로 써서, 1박 숙소를 떠난 다음 날 저녁에도 '🏠 호텔 복귀'가 붙어 거리·시간·택시비에 얹혔다.
test('dayReturnStay — 숙박 수를 엄격하게 본다: 그날 밤도 그 숙소에서 묵을 때만 돌아간다', () => {
  const P = (lat) => ({lat, lng:1});
  const spot = (name, lat) => ({title:'', spots:[Object.assign({name},P(lat))]});
  const hotel = (extra) => Object.assign({name:'호텔',stay:true},extra,P(2));
  const tail = spot('다음날', 7);   // 마지막 날에는 복귀가 없다 — 보려는 날 뒤에 하루를 둔다

  // 1박 숙소의 다음 날(체크아웃한 날): 아침은 그 숙소에서 나가지만 밤에는 돌아가지 않는다
  const checkout = [{title:'',spots:[hotel({nights:1})]}, spot('박물관',5), tail];
  assert.equal(L.dayStartAnchor(checkout,1).name, '호텔', '출발 기준점은 그대로 — 체크아웃한 날 아침은 숙소에서 나간다');
  assert.equal(L.dayReturnStay(checkout,1), null, '체크아웃한 날 저녁에는 숙소 복귀가 없다');
  assert.equal(L.dayLodgings({days:checkout},1)[0].state, 'CHECK_OUT', '숙박 표시와 같은 판단이다');

  // nights를 안 정하면 1박이다(stayNights 기본값) — 기본값에도 같은 규칙을 쓴다
  const unset = [{title:'',spots:[hotel({})]}, spot('박물관',5), tail];
  assert.equal(L.dayReturnStay(unset,1), null, 'nights 미지정 = 1박 → 다음 날은 체크아웃한 날');

  // 연박 중간 날은 돌아가고, 체크아웃한 날(체크인 + nights)은 돌아가지 않는다
  const three = [{title:'',spots:[hotel({nights:3})]}, spot('D1',5), spot('D2',6), spot('D3',8), tail];
  assert.equal(L.dayReturnStay(three,1).name, '호텔', '연박 둘째 밤');
  assert.equal(L.dayReturnStay(three,2).name, '호텔', '연박 셋째 밤');
  assert.equal(L.dayReturnStay(three,3), null, '체크인 + 3박 = 체크아웃한 날');

  // 체크인 당일은 그날 등록한 숙소로 돌아간다(1박이어도)
  const checkIn = [{title:'',spots:[spot('공항',1).spots[0], hotel({nights:1}), spot('야시장',4).spots[0]]}, tail];
  assert.equal(L.dayReturnStay(checkIn,0).name, '호텔');

  // 빈 날을 건너 이월된 숙소도 같다 — 숙박이 끝났으면 돌아가지 않고, 남았으면 돌아간다
  const gapOut = [{title:'',spots:[hotel({nights:1})]}, {title:'',spots:[]}, spot('박물관',5), tail];
  assert.equal(L.dayReturnStay(gapOut,2), null);
  const gapIn = [{title:'',spots:[hotel({nights:3})]}, {title:'',spots:[]}, spot('박물관',5), tail];
  assert.equal(L.dayReturnStay(gapIn,2).name, '호텔');

  // 베이스 숙소를 두고 하룻밤 다른 곳에 묵었다 오는 여행 — 가까운 숙소가 끝났으면 더 앞의 숙소가 그 밤을 덮는지 본다.
  // 숙박 표시는 그날을 STAY로, 다음 날 출발점은 그 숙소로 본다 — 복귀만 빠지면 그날 저녁 이동이 사라진다
  const side = [{title:'',spots:[hotel({nights:4})]}, {title:'',spots:[spot('근교',3).spots[0], Object.assign({name:'새 숙소',stay:true},P(9))]},
    spot('박물관',5), spot('시장',6), spot('공항',8), tail];
  assert.equal(L.dayStartAnchor(side,2).name, '새 숙소', '아침은 하룻밤 묵은 숙소에서 나간다');
  assert.equal(L.dayReturnStay(side,2).name, '호텔', '밤에는 아직 묵는 베이스 숙소로 돌아간다');
  assert.deepEqual(L.dayLodgings({days:side},2).map(x=>[x.name,x.state]), [['새 숙소','CHECK_OUT'],['호텔','STAY']]);
  assert.equal(L.dayStartAnchor(side,3).name, '호텔', '다음 날 아침도 그 숙소다');
  assert.equal(L.dayReturnStay(side,3).name, '호텔');
  assert.equal(L.dayReturnStay(side,4), null, '베이스 숙소도 체크아웃한 날(0 + 4박)은 돌아가지 않는다');

  // 호텔 예약에 연결된 숙소는 nights를 안 적어도 예약 기간만큼 묵는다 — 예약 연결은 bookingId만 쓴다(웹 bkSave·iOS).
  // 박 수는 숙박 표시(dayLodgings)와 같은 출처라 STAY인 밤에만 돌아가고 CHECK_OUT인 날은 돌아가지 않는다
  const linked = {start:'2026-10-25', bookings:[{id:'b1',type:'hotel',start:'2026-10-25',end:'2026-10-28'}],
    days:[{title:'',spots:[spot('공항',1).spots[0], hotel({bookingId:'b1'})]}, spot('D1',5), spot('D2',6), spot('D3',8), tail]};
  const backOf = (t, di) => (L.dayReturnStay(t.days, di, t.bookings)||{}).name||null;
  assert.deepEqual([1,2,3].map(di=>backOf(linked,di)), ['호텔','호텔',null], '3박 예약 — 둘째·셋째 밤은 돌아가고 체크아웃한 날은 아니다');
  assert.deepEqual([1,2,3].map(di=>L.dayLodgings(linked,di)[0].state), ['STAY','STAY','CHECK_OUT'], '숙박 표시와 같은 밤을 센다');
  assert.equal(L.dayReturnStay(linked.days,1), null, '예약을 안 넘기면 장소의 nights(미지정 = 1박)만 본다');
  // 연결된 숙소는 예약 기간이 이긴다(2026-10-04 — 예약이 유일한 출처). 장소에 남은 옛 nights는 박 수를 정하지 않는다
  const explicit = Object.assign({}, linked, {days:[{title:'',spots:[hotel({bookingId:'b1',nights:1})]}, ...linked.days.slice(1)]});
  assert.equal(backOf(explicit,1), '호텔');
  // 호텔이 아니거나 기간이 성립하지 않는 예약은 박 수를 정하지 않는다
  assert.equal(backOf(Object.assign({}, linked, {bookings:[{id:'b1',type:'car',start:'2026-10-25',end:'2026-10-28'}]}),1), null);
  assert.equal(backOf(Object.assign({}, linked, {bookings:[{id:'b1',type:'hotel',start:'2026-10-25',end:'2026-10-25'}]}),1), null);

  // 이월하지 않는 날(startPolicy:'none')은 묵는 중이어도 예전처럼 붙이지 않는다
  const noCarry = [{title:'',spots:[hotel({nights:3})]}, Object.assign(spot('공항',9),{startPolicy:'none'}), tail];
  assert.equal(L.dayReturnStay(noCarry,1), null);

  // 마지막 날 규칙은 그대로다 — 연박이 남아 있어도 떠나는 날이다
  assert.equal(L.dayReturnStay([{title:'',spots:[hotel({nights:5})]}, spot('공항',9)],1), null);
});

// 2026-09-06: 체류 시간을 안 정한 장소는 **머무르지 않는다**(예전에는 1시간을 먹었다).
// 이 기본값은 그동안 어떤 테스트도 고정하지 않고 있었다 — 바꿔도 아무것도 안 깨졌다.
test('computeTimeline — 체류 시간을 안 정하면 0분이고, 0은 유효한 값이다', () => {
  const P = (lat) => ({lat, lng:1});
  const mk = (stayMin) => ({
    title:'', mode:'walk', startAt:'09:00',
    spots:[
      Object.assign({name:'첫 장소'}, P(1), stayMin==null? {} : {stayMin}),
      Object.assign({name:'둘째'}, P(1.0001))   // 거의 같은 자리 — 이동시간을 0에 가깝게
    ]
  });
  const opts = {legMin: () => 0};

  const none = L.computeTimeline(mk(null), opts);
  const zero = L.computeTimeline(mk(0), opts);
  const hour = L.computeTimeline(mk(60), opts);

  assert.equal(none[0].eta, 9*60, '첫 장소는 출발시각에 도착한다');
  assert.equal(none[1].eta, zero[1].eta, '안 정한 것과 0분은 계산이 같다');
  assert.equal(hour[1].eta - none[1].eta, 60, '60분을 정하면 그만큼 뒤로 밀린다');
});

test('localMode — 비행기·기차는 근거리 구간(숙소 복귀)의 수단이 될 수 없다', () => {
  assert.equal(L.localMode('flight'), 'car', '그날 기본이 ✈️여도 호텔엔 날아가지 않는다');
  assert.equal(L.localMode('train'), 'car');
  assert.equal(L.localMode('transit'), 'transit');
  assert.equal(L.localMode('walk'), 'walk');
  assert.equal(L.localMode('taxi'), 'taxi');
  assert.equal(L.localMode(undefined), 'car');
});

test('carEventsOn — 렌터카 예약에서 그날의 픽업·반납을 파생한다', () => {
  const bk = [
    {id:'c1', type:'car', title:'Fiat 500 · RecordGo', start:'2026-09-01', end:'2026-09-05',
     carPickup:'Palma Airport', carPickupCode:'PMI', carPickupTime:'10:00', carReturnTime:'08:30'},
    {id:'h1', type:'hotel', title:'Cap Rocat', start:'2026-09-01', end:'2026-09-05'}
  ];
  const pick = L.carEventsOn(bk, '2026-09-01');
  assert.equal(pick.length, 1, '호텔 예약은 섞이지 않는다');
  assert.deepEqual(pick[0], {kind:'pickup', id:'c1', title:'Fiat 500 · RecordGo',
    place:'Palma Airport', code:'PMI', time:'10:00'});

  // 반납 장소·코드를 비우면 픽업과 같은 곳 (예약 화면·시세 조회와 같은 규칙)
  const ret = L.carEventsOn(bk, '2026-09-05');
  assert.equal(ret.length, 1);
  assert.equal(ret[0].kind, 'return');
  assert.equal(ret[0].place, 'Palma Airport');
  assert.equal(ret[0].code, 'PMI');
  assert.equal(ret[0].time, '08:30');

  // 사이에 낀 날엔 아무것도 붙지 않는다 (대여 중인 건 이벤트가 아니다)
  assert.deepEqual(L.carEventsOn(bk, '2026-09-03'), []);
});

test('carEventsOn — 반납 장소를 따로 넣으면 그걸 쓰고, 편도 반납 코드도 분리된다', () => {
  const bk = [{id:'c1', type:'car', title:'SUV', start:'2026-09-01', end:'2026-09-04',
    carPickup:'Palma Airport', carPickupCode:'PMI', carReturn:'Barcelona Airport', carReturnCode:'BCN'}];
  const ret = L.carEventsOn(bk, '2026-09-04')[0];
  assert.equal(ret.place, 'Barcelona Airport');
  assert.equal(ret.code, 'BCN');
});

test('carEventsOn — 당일 대여는 픽업·반납이 한 날에 시각 순으로 나온다', () => {
  const bk = [{id:'c1', type:'car', title:'경차', start:'2026-09-01', end:'2026-09-01',
    carPickup:'제주공항', carPickupTime:'09:00', carReturnTime:'19:00'}];
  const ev = L.carEventsOn(bk, '2026-09-01');
  assert.deepEqual(ev.map(e=>e.kind), ['pickup','return']);

  // 반납이 픽업보다 이른 시각이면 시각 순이 우선 (아침 반납 + 오후 다른 차 픽업)
  const two = [
    {id:'a', type:'car', title:'A', start:'2026-08-30', end:'2026-09-01', carPickup:'A공항', carReturnTime:'09:00'},
    {id:'b', type:'car', title:'B', start:'2026-09-01', end:'2026-09-03', carPickup:'B공항', carPickupTime:'14:00'}
  ];
  assert.deepEqual(L.carEventsOn(two,'2026-09-01').map(e=>[e.kind,e.id]), [['return','a'],['pickup','b']]);

  // 시각 미입력은 뒤로 — 시각을 아는 항목이 먼저 읽힌다
  const noTime = [
    {id:'a', type:'car', title:'A', start:'2026-09-01', end:'2026-09-02', carPickup:'A'},
    {id:'b', type:'car', title:'B', start:'2026-09-01', end:'2026-09-02', carPickup:'B', carPickupTime:'11:00'}
  ];
  assert.deepEqual(L.carEventsOn(noTime,'2026-09-01').map(e=>e.id), ['b','a']);
});

test('carEventsOn — 불량 입력 방어', () => {
  assert.deepEqual(L.carEventsOn(null,'2026-09-01'), []);
  assert.deepEqual(L.carEventsOn([{id:'c1',type:'car',start:'2026-09-01'}],'2026-9-1'), [], '날짜 형식이 아니면 빈 배열');
  assert.deepEqual(L.carEventsOn([null,undefined,'x',{type:'car'}],'2026-09-01'), [], '기간 없는 예약은 어느 날에도 걸리지 않는다');
});

test('carReturnPoint — 반납 지점은 (장소,코드) 한 쌍이라 반쪽만 물려받지 않는다', () => {
  const P = {carPickup:'제주공항', carPickupCode:'CJU'};

  // 둘 다 비면 픽업과 동일 (예약 화면의 "비우면 픽업과 동일")
  assert.deepEqual(L.carReturnPoint(Object.assign({}, P)), {place:'제주공항', code:'CJU'});
  assert.deepEqual(L.carReturnPoint(Object.assign({carReturn:'', carReturnCode:''}, P)), {place:'제주공항', code:'CJU'});

  // 장소만 넣었으면 픽업 공항코드를 빌려 쓰지 않는다 ("서귀포점 (CJU)" 방지)
  assert.deepEqual(L.carReturnPoint(Object.assign({carReturn:'서귀포점'}, P)), {place:'서귀포점', code:''});

  // 코드만 넣었으면 픽업 장소를 빌려 쓰지 않는다 ("제주공항 (BCN)" 방지)
  assert.deepEqual(L.carReturnPoint(Object.assign({carReturnCode:'BCN'}, P)), {place:'', code:'BCN'});

  // 둘 다 넣었으면 그대로
  assert.deepEqual(L.carReturnPoint(Object.assign({carReturn:'Barcelona Airport', carReturnCode:'BCN'}, P)),
    {place:'Barcelona Airport', code:'BCN'});

  assert.deepEqual(L.carReturnPoint(null), {place:'', code:''});
});

test('carEventsOn — 반납 이벤트는 carReturnPoint 규칙을 그대로 따른다', () => {
  const bk = [{id:'c1', type:'car', title:'경차', start:'2026-09-01', end:'2026-09-01',
    carPickup:'제주공항', carPickupCode:'CJU', carReturn:'서귀포점'}];
  const ret = L.carEventsOn(bk,'2026-09-01').find(e=>e.kind==='return');
  assert.equal(ret.place,'서귀포점');
  assert.equal(ret.code,'', '장소가 다른데 코드만 물려받으면 엉뚱한 곳이 된다');

  const codeOnly = [{id:'c2', type:'car', title:'SUV', start:'2026-09-01', end:'2026-09-04',
    carPickup:'Palma Airport', carPickupCode:'PMI', carReturnCode:'BCN'}];
  const r2 = L.carEventsOn(codeOnly,'2026-09-04')[0];
  assert.deepEqual([r2.place, r2.code], ['', 'BCN']);
});

test('carSpotLinks — 일정 장소에 붙은 픽업·반납 연결을 역참조한다', () => {
  const days = [
    {spots:[{name:'미술관'},{name:'호텔',stay:true}]},
    {spots:[{name:'공항',carPickupId:'c1'},{name:'대성당'},{name:'렌터카점',carReturnId:'c1'}]}
  ];
  const L1 = L.carSpotLinks(days);
  assert.deepEqual(L1.pickup.c1, {di:1,si:0});
  assert.deepEqual(L1['return'].c1, {di:1,si:2});
  assert.equal(L1.pickup.nope, undefined);

  // 같은 예약이 두 장소에 붙어 있으면(장소 복사 등) 처음 하나만
  const dup = [{spots:[{name:'A',carPickupId:'c1'},{name:'A 복사본',carPickupId:'c1'}]}];
  assert.deepEqual(L.carSpotLinks(dup).pickup.c1, {di:0,si:0});

  assert.deepEqual(L.carSpotLinks([]), {pickup:{}, 'return':{}});
  assert.deepEqual(L.carSpotLinks(null), {pickup:{}, 'return':{}});
  assert.deepEqual(L.carSpotLinks([{spots:[null,'x',{}]}]), {pickup:{}, 'return':{}});
});

test('normalizeTrip — 불량 픽업·반납 연결 id는 버린다 (유입 데이터 방어)', () => {
  const t = L.normalizeTrip({name:'T', days:[{spots:[
    {name:'A', carPickupId:'ok_id-1', carReturnId:'<script>'},
    {name:'B', carPickupId:{},        carReturnId:'also-ok'}
  ]}]});
  const [a,b] = t.days[0].spots;
  assert.equal(a.carPickupId, 'ok_id-1');
  assert.equal(a.carReturnId, undefined, 'uid 형식이 아니면 제거');
  assert.equal(b.carPickupId, undefined, '문자열이 아니면 제거');
  assert.equal(b.carReturnId, 'also-ok');
});

test('bookingShareOn — 여러 날 걸친 예약을 날수로 나눈 하루치', () => {
  const car = {id:'c1', type:'car', title:'Fiat', price:420000, start:'2026-09-02', end:'2026-09-05'};
  // 렌터카는 양끝 포함 4일 (9/2 받아서 9/5 반납 = 나흘 다 차가 있다)
  const d2 = L.bookingShareOn([car],'2026-09-02')[0];
  assert.equal(d2.days, 4);
  assert.equal(d2.amount, 105000);
  assert.equal(L.bookingShareOn([car],'2026-09-05')[0].amount, 105000, '반납일에도 배분');
  assert.deepEqual(L.bookingShareOn([car],'2026-09-06'), [], '기간 밖');
  assert.deepEqual(L.bookingShareOn([car],'2026-09-01'), []);

  // 숙박은 [체크인, 체크아웃) — 체크아웃 날엔 숙박비가 없다
  const hotel = {id:'h1', type:'hotel', title:'Cap Rocat', price:600000, start:'2026-09-01', end:'2026-09-04'};
  assert.equal(L.bookingShareOn([hotel],'2026-09-01')[0].days, 3, '3박');
  assert.equal(L.bookingShareOn([hotel],'2026-09-01')[0].amount, 200000);
  assert.equal(L.bookingShareOn([hotel],'2026-09-03').length, 1, '마지막 밤');
  assert.deepEqual(L.bookingShareOn([hotel],'2026-09-04'), [], '체크아웃 날은 숙박비 없음');
});

test('bookingShareOn — 항공은 첫 출발일에만 전액, 왕복 중간·귀국일에는 반복하지 않는다', () => {
  const flight = { id: 'f', type: 'flight', title: '왕복', price: 900000, start: '2026-09-01', end: '2026-09-05' };
  assert.equal(L.bookingShareOn([flight], '2026-09-01')[0].amount, 900000);
  for (const iso of ['2026-09-03', '2026-09-05']) assert.deepEqual(L.bookingShareOn([flight], iso), []);
  const segments = { ...flight, segments: [{ date: '2026-09-02' }, { date: '2026-09-05' }] };
  assert.deepEqual(L.bookingShareOn([segments], '2026-09-01'), [], '구간이 있으면 첫 구간의 출발일이 우선');
  assert.equal(L.bookingShareOn([segments], '2026-09-02')[0].amount, 900000);
  // 숙박·렌터카는 그대로 나뉜다 — 항공을 뺐다고 다른 예약이 달라지면 안 된다
  const car = { id: 'c', type: 'car', price: 300000, start: '2026-09-01', end: '2026-09-03' };
  const hotel = { id: 'h', type: 'hotel', price: 200000, start: '2026-09-01', end: '2026-09-03' };
  const shares = L.bookingShareOn([flight, car, hotel], '2026-09-02');
  assert.deepEqual(shares.map(x => x.id).sort(), ['c', 'h']);
  assert.equal(shares.find(x => x.id === 'c').amount, 100000, '렌터카 3일');
  assert.equal(shares.find(x => x.id === 'h').amount, 100000, '숙박 2박');
});

test('bookingShareOn — 하루치의 합이 예약 총액과 정확히 맞는다 (반올림 누수 없음)', () => {
  const b = {id:'x', type:'car', title:'C', price:100000, start:'2026-09-01', end:'2026-09-03'};   // 3일, 안 나눠떨어짐
  const days = ['2026-09-01','2026-09-02','2026-09-03'];
  const each = days.map(d=>L.bookingShareOn([b],d)[0].amount);
  assert.equal(each.reduce((a,x)=>a+x,0), 100000, `합이 총액과 같아야: ${each}`);
  assert.deepEqual(each, [33334,33333,33333], '나머지는 앞날부터 1원씩');
});

test('bookingShareOn — 기간·가격이 없으면 어느 날에도 배분하지 않는다', () => {
  assert.deepEqual(L.bookingShareOn([{id:'a',type:'car',price:1000,start:'2026-09-01'}],'2026-09-01'), [], '종료일 없음');
  assert.deepEqual(L.bookingShareOn([{id:'a',type:'car',start:'2026-09-01',end:'2026-09-02'}],'2026-09-01'), [], '가격 없음');
  assert.deepEqual(L.bookingShareOn([{id:'a',type:'hotel',price:1000,start:'2026-09-01',end:'2026-09-01'}],'2026-09-01'), [], '0박');
  assert.deepEqual(L.bookingShareOn([{id:'a',type:'car',price:1000,start:'2026-09-05',end:'2026-09-01'}],'2026-09-03'), [], '역순');
  assert.deepEqual(L.bookingShareOn(null,'2026-09-01'), []);
  assert.deepEqual(L.bookingShareOn([{id:'a',type:'car',price:1,start:'2026-09-01',end:'2026-09-01'}],'2026-9-1'), [], '날짜 형식');
});

test('sampleTrip — 저장소에 그대로 심어지므로 검증을 통과해야 한다', () => {
  const t = L.sampleTrip();
  assert.ok(L.validateTripPayload(t).ok, '유입 검증 통과');
  assert.ok(L.normalizeTrip(t), '정규화 통과');
  assert.ok(t.days.length > 0 && t.days.some(d => d.spots.length), '둘러볼 내용이 있어야');
  // 클라우드 제외가 이 id로 걸러진다 — 바뀌면 데모가 계정마다 하나씩 올라간다
  assert.equal(t.id, 'spain2026');
  assert.equal(t.sample, true);
});

test('sampleTrip — 부를 때마다 새 객체 (공유하면 한쪽 편집이 다른 쪽에 샌다)', () => {
  const a = L.sampleTrip(), b = L.sampleTrip();
  assert.notStrictEqual(a, b);
  assert.notStrictEqual(a.days, b.days);
  assert.notStrictEqual(a.days[0].spots[0], b.days[0].spots[0]);
  a.days[0].spots[0].name = '바뀐 이름';
  assert.notEqual(b.days[0].spots[0].name, '바뀐 이름');
});

test('sampleTrip — 설명과 계산이 어긋나지 않는다: 일몰·야경·저녁 장소는 저녁에 닿고, 차는 렌터카 기간에만', () => {
  // 2026-10-03 UX 검토: '저녁 추천' 광장이 09:30, '일몰 강추' 전망대가 12:56, '야경' 전망대가 14:22였고,
  // 메모는 'Day 4 렌터카 픽업 / Day 12 반납'인데 14일 모두 자차라 그라나다 700m 구간이 15km로 계산됐다.
  const t = L.normalizeTrip(L.sampleTrip());
  const legMin = (a, b) => L.haversine(a, b) / 30 * 60;
  t.days.forEach((d, di) => {
    const tl = L.computeTimeline(d, { legMin, startAnchor: L.dayStartAnchor(t.days, di, []) });
    d.spots.forEach((s, si) => {
      if (!/일몰|노을|야경|저녁/.test(s.desc || '')) return;
      assert.ok(s.at, `Day ${di + 1} ${s.name}: 설명이 저녁을 말하면 도착을 정해 둔다`);
      assert.ok(tl[si].eta >= 17 * 60, `Day ${di + 1} ${s.name}: ${L.hm(tl[si].eta)} 도착은 저녁이 아니다`);
      assert.ok(!tl[si].conflict, `Day ${di + 1} ${s.name}: 앞 일정 때문에 정한 시각을 못 맞춘다`);
    });
  });
  const pickup = t.days.findIndex((d) => /렌터카 픽업/.test(d.note));
  const dropoff = t.days.findIndex((d) => /렌터카 반납/.test(d.note));
  assert.ok(pickup >= 0 && dropoff > pickup, '렌터카 기간이 메모에 있다');
  t.days.forEach((d, di) => {
    if (di < pickup || di > dropoff) assert.notEqual(d.mode, 'car', `Day ${di + 1}은 렌터카 기간 밖인데 자차다`);
  });
  // 장거리 이동일은 차로 간다 — 시내를 걷는 날만 걷는다
  assert.equal(t.days[pickup].mode, 'car');
  assert.equal(t.days[dropoff].mode, 'car');
});

test('parseTripPayload — 읽기 전용 링크가 싣는 만든 시각(sharedAt)은 받는 쪽 검증을 지나도 남는다', () => {
  // 2026-10-03: 받는 사람의 띠가 "10월 3일 11:00에 만든 사본이에요"라고 말하려면 이 필드가 정규화에서 떨어지면 안 된다
  const at = '2026-10-03T02:00:00.000Z';
  const r = L.parseTripPayload(JSON.stringify(Object.assign(L.sampleTrip(), { sharedAt: at })));
  assert.ok(r.ok);
  assert.equal(r.value.sharedAt, at);
  assert.equal(L.validateTripPayload(r.value).value.sharedAt, at, '한 번 더 지나도 그대로');
});

test('normalizeSpot — 일정 실행 상태(status)·꼭 가야 함(must)은 알려진 값만 통과', () => {
  const ok = L.normalizeTrip({ days:[{spots:[
    { name:'A', status:'COMPLETED', must:true },
    { name:'B', status:'SKIPPED', must:false },
    { name:'C', status:'해킹', must:'yes' },
    { name:'D', status:'PLANNED' }
  ]}]});
  const s = ok.days[0].spots;
  assert.equal(s[0].status, 'COMPLETED');
  assert.equal(s[0].must, true);
  assert.equal(s[1].status, 'SKIPPED');
  assert.equal('must' in s[1], false, '기본값(false)은 저장하지 않는다 — 공유 링크 크기');
  assert.equal('status' in s[2], false, '알 수 없는 상태는 버리고 기본(PLANNED)으로 둔다');
  assert.equal(s[2].must, true, 'truthy 값은 true로 정규화');
  assert.equal('status' in s[3], false, '기본값 PLANNED는 저장하지 않는다');
});

// ── 함께 움직이지 않는 시간 (§25~§27) ────────────────────────────────────────
//
// 분리는 **타임라인의 예외**다. 그래서 여기서 가장 먼저 확인하는 것은 새 기능이 아니라
// "분리가 없을 때 예전과 완전히 같은가"다 — ETA·앵커·지도·재생이 전부 이 함수에 달려 있다.

const U1='11111111-1111-4111-8111-111111111111';
const U2='22222222-2222-4222-8222-222222222222';
const U3='33333333-3333-4333-8333-333333333333';

test('참여자·분리 정규화 — 아는 값만 남고 기본값은 저장하지 않는다', () => {
  const ok = L.normalizeTrip({ days:[{ spots:[
    { name:'A', who:[U1,U2,U1,'not-a-uuid',7] },
    { name:'B', who:[] },
    { name:'C', who:'혼자' },
    { name:'D', split:'s1', reunion:true },
    { name:'E', split:'나쁜 키!', reunion:false }
  ]}]});
  const s = ok.days[0].spots;
  assert.deepEqual(s[0].who, [U1,U2], '중복·불량 id는 버린다');
  assert.equal('who' in s[1], false, '빈 참여자는 모든 여행자 — 저장하지 않는다');
  assert.equal('who' in s[2], false, '배열이 아니면 버린다');
  assert.equal(s[3].split, 's1');
  assert.equal(s[3].reunion, true);
  assert.equal('split' in s[4], false, '불량 묶음 키는 버린다');
  assert.equal('reunion' in s[4], false, '기본값(false)은 저장하지 않는다');
});

test('참여자 상한 — 20명을 넘으면 자른다', () => {
  const many = Array.from({length:25}, (_,i)=> `${String(i).padStart(8,'0')}-1111-4111-8111-111111111111`);
  const ok = L.normalizeTrip({ days:[{ spots:[{ name:'A', who:many }] }] });
  assert.equal(ok.days[0].spots[0].who.length, 20);
});

test('whoKey — 순서가 달라도 같은 사람들이면 같은 가지, 비면 모두', () => {
  assert.equal(L.whoKey({who:[U1,U2]}), L.whoKey({who:[U2,U1]}));
  assert.equal(L.whoKey({}), '*');
  assert.equal(L.whoKey({who:[]}), '*');
  assert.notEqual(L.whoKey({who:[U1]}), L.whoKey({who:[U2]}));
});

test('computeTimeline — 분리가 없으면 예전 계산과 완전히 같다', () => {
  const day={ startAt:'09:00', spots:[
    { name:'A', lat:1, lng:1, stayMin:60 },
    { name:'B', lat:2, lng:2, stayMin:30 },
    { name:'C', lat:3, lng:3, at:'15:00' }
  ]};
  const tl=L.computeTimeline(day,{legMin:()=>40});
  // 09:00 → A는 직전 위치가 없어 이동 0 → 09:00 도착, 60분 체류 → 10:00 출발
  // B는 40분 이동 → 10:40 도착, 30분 체류 → 11:10 출발 → C는 40분 이동 → 11:50이지만 고정 15:00
  assert.deepEqual(tl.map(x=>x.eta), [540, 640, 900]);
  assert.equal(tl[2].fixed, true);
  assert.equal(tl[2].conflict, false, '고정 시각이 자연 도착보다 늦으면 충돌이 아니다');
  assert.equal(tl[2].natural, 710);
});

test('computeTimeline — 나란한 가지는 서로의 시간을 밀지 않는다', () => {
  const day={ startAt:'09:00', spots:[
    { name:'출발', lat:0, lng:0, stayMin:0 },
    { name:'캄프 누',   lat:1, lng:1, stayMin:120, split:'s1', who:[U1,U2] },
    { name:'쇼핑',      lat:2, lng:2, stayMin:90,  split:'s1', who:[U3] },
    { name:'다시 만나기', lat:3, lng:3, reunion:true }
  ]};
  const tl=L.computeTimeline(day,{legMin:()=>30});
  // 출발 09:00(이동 없음) → 09:00 끝. 두 가지 모두 09:00에서 30분 이동 → 둘 다 09:30 도착.
  assert.equal(tl[1].eta, 570, '첫 가지는 출발점에서 계산한다');
  assert.equal(tl[2].eta, 570, '둘째 가지도 **같은 출발점**에서 — 앞 가지 뒤에 줄서지 않는다');
  // 캄프 누는 09:30+120=11:30에 끝나고 쇼핑은 09:30+90=11:00에 끝난다 → 합류는 늦은 쪽 기준 11:30+30
  assert.equal(tl[3].eta, 720, '합류는 가장 늦게 끝나는 가지를 기다린다');
});

test('분리 합류 — 먼저 끝나도 합류점까지 더 오래 걸리는 가지를 기다린다', () => {
  const day={startAt:'09:00',spots:[
    {name:'출발',lat:0,lng:0},
    {name:'A',lat:1,lng:1,stayMin:120,split:'s1',who:[U1]},
    {name:'B',lat:2,lng:2,stayMin:30,split:'s1',who:[U2]},
    {name:'합류',lat:3,lng:3}
  ]};
  const journey=L.computeDayJourney(day,{legMin:(a,b)=>b.name==='합류'?(a.name==='A'?5:120):30});
  assert.equal(journey.timeline[3].eta,720); // A 11:35, B 12:00에 합류한다
  assert.equal(journey.endMinutes,720);
  assert.deepEqual(journey.legs.map(leg=>[leg.from.name,leg.to.name]),[
    ['출발','A'],['출발','B'],['A','합류'],['B','합류']
  ]);
});

test('computeTimeline — 한 가지에 장소가 여럿이면 그 안에서는 순서대로 이어진다', () => {
  const day={ startAt:'09:00', spots:[
    { name:'경기장', lat:1, lng:1, stayMin:60, split:'s1', who:[U1] },
    { name:'맥주',   lat:2, lng:2, stayMin:60, split:'s1', who:[U1] },
    { name:'미술관', lat:3, lng:3, stayMin:30, split:'s1', who:[U2] }
  ]};
  const tl=L.computeTimeline(day,{legMin:()=>30});
  assert.equal(tl[0].eta, 540, '가지의 첫 장소는 이동 없이 09:00');
  assert.equal(tl[1].eta, 630, '같은 가지의 다음 장소는 앞 장소 뒤에 이어진다 (09:00+60+30)');
  assert.equal(tl[2].eta, 540, '다른 가지는 다시 출발점에서');
});

test('computeTimeline — 분리 묶음이 끝나면 다시 한 줄로 이어진다', () => {
  const day={ startAt:'09:00', spots:[
    { name:'A', lat:1, lng:1, stayMin:60, split:'s1', who:[U1] },
    { name:'B', lat:2, lng:2, stayMin:30, split:'s1', who:[U2] },
    { name:'C', lat:3, lng:3, stayMin:60 },
    { name:'D', lat:4, lng:4, stayMin:60 }
  ]};
  const tl=L.computeTimeline(day,{legMin:()=>30});
  assert.equal(tl[2].eta, 630, '묶음 뒤는 늦은 가지(09:00+60) + 이동 30');
  assert.equal(tl[3].eta, 720, '그 뒤로는 평소처럼 순차');
});

test('splitSegments — 화면과 타임라인이 같은 규칙으로 가른다', () => {
  const day={ spots:[
    { name:'A' },
    { name:'B', split:'s1', who:[U1] },
    { name:'C', split:'s1', who:[U2] },
    { name:'D', split:'s1', who:[U1] },
    { name:'E' }
  ]};
  const segs=L.splitSegments(day);
  assert.equal(segs.length, 3, '순차 · 분리 · 순차');
  assert.equal(segs[0].split, null);
  assert.equal(segs[1].split, 's1');
  assert.deepEqual([segs[1].from, segs[1].to], [1,4]);
  assert.equal(segs[1].branches.length, 2, '참여자가 같은 장소들이 한 가지');
  assert.deepEqual(segs[1].branches[0].idx, [1,3], '같은 가지 안에서는 원래 순서를 지킨다');
  assert.deepEqual(segs[1].branches[1].idx, [2]);
  assert.equal(segs[2].split, null);
});

test('splitSegments — 같은 키가 떨어져 있으면 각각 별개 묶음이다', () => {
  const day={ spots:[
    { name:'A', split:'s1', who:[U1] },
    { name:'B' },
    { name:'C', split:'s1', who:[U1] }
  ]};
  const segs=L.splitSegments(day);
  assert.equal(segs.length, 3);
  assert.deepEqual(segs.map(x=>x.split), ['s1', null, 's1']);
});

// ── 여행 준비 메모 (비자·입국·교통·특산품…) ──
// 일행이 같이 보는 것이라 여행 문서에 산다 → 정규화를 지나야 동기화·공유에서 살아남는다.

test('normalizeTripNote — 빈 메모는 남기지 않고 모르는 분류는 기타로', () => {
  assert.equal(L.normalizeTripNote({ id: 'n1', title: '', body: '   ' }), null, '제목·본문이 다 비면 버린다');
  assert.equal(L.normalizeTripNote({ id: '나쁜 id', title: '비자' }), null, 'id 형식이 아니면 버린다');
  assert.equal(L.normalizeTripNote(null), null);
  assert.equal(L.normalizeTripNote({ id: 'n2', cat: 'NOPE', title: '입국신고서' }).cat, 'ETC');
  assert.equal(L.normalizeTripNote({ id: 'n3', cat: 'VISA', title: '비자' }).cat, 'VISA');
  assert.equal(L.normalizeTripNote({ id: 'n4', title: '메모', body: 'x' }).done, undefined, '기본값은 저장하지 않는다');
  assert.equal(L.normalizeTripNote({ id: 'n5', title: '메모', done: true }).done, true);
  assert.equal(L.normalizeTripNote({ id: 'n6', title: 'ㄱ'.repeat(300) }).title.length, 120, '제목 길이를 자른다');
});

test('normalizeTrip — 여행 메모는 왕복에서 보존되고 비면 필드가 사라진다', () => {
  const trip = L.normalizeTrip({ name: '도쿄', start: '2026-10-01', days: [{ spots: [] }],
    notes: [{ id: 'n1', cat: 'VISA', title: '비자', body: '90일 무비자', done: true },
      { id: 'n2', cat: 'TRANSPORT', title: '스이카', body: '공항에서 충전' },
      { id: 'n3', title: '', body: '' }] });
  assert.equal(trip.notes.length, 2, '빈 메모만 빠진다');
  assert.deepEqual(trip.notes.map(n => n.cat), ['VISA', 'TRANSPORT']);
  assert.equal(trip.notes[0].done, true);
  assert.equal(trip.notes[0].body, '90일 무비자');
  const again = L.normalizeTrip(JSON.parse(JSON.stringify(trip)));
  assert.deepEqual(again.notes, trip.notes, '두 번 지나도 같다');
  assert.equal(L.normalizeTrip({ name: 'x', start: '2026-10-01', days: [{ spots: [] }], notes: [] }).notes, undefined,
    '비면 필드째 생략한다 — 공유 링크 크기');
});

test('normalizeTrip — 메모 개수 상한을 넘기지 않는다', () => {
  const many = Array.from({ length: 260 }, (_, i) => ({ id: 'n' + i, cat: 'ETC', title: '메모 ' + i }));
  const trip = L.normalizeTrip({ name: 'x', start: '2026-10-01', days: [{ spots: [] }], notes: many });
  assert.equal(trip.notes.length, 200);
});

// ── 장소 우선순위 3단 (2026-09-20) ──
// 화면은 한 컨트롤이지만 저장은 예전 그대로 must/opt 두 플래그다 — adaptive의 재구성과
// 계약(mustVisit/optional)이 그 둘을 읽으므로 내부 표현을 바꾸지 않는다.
test('우선순위 — must/opt 두 플래그를 한 값으로 읽는다', () => {
  assert.equal(L.spotPriorityOf({ must: true }), 'MUST');
  assert.equal(L.spotPriorityOf({ opt: true }), 'OPT');
  assert.equal(L.spotPriorityOf({}), 'NORMAL');
  assert.equal(L.spotPriorityOf(null), 'NORMAL', '없는 장소도 기본값이다');
  assert.equal(L.spotPriorityOf({ must: true, opt: true }), 'MUST', '둘 다 있으면 지키는 쪽이 이긴다');
});

test('우선순위 — 기본값은 저장하지 않고, 둘이 함께 켜지지 않는다', () => {
  const must = L.applySpotPriority({ name: 'a' }, 'MUST');
  assert.equal(must.must, true);
  assert.equal('opt' in must, false);

  const opt = L.applySpotPriority(must, 'OPT');
  assert.equal(opt.opt, true);
  assert.equal('must' in opt, false, '바꾸면 앞의 플래그가 남지 않는다');

  const normal = L.applySpotPriority(opt, 'NORMAL');
  assert.equal('must' in normal, false);
  assert.equal('opt' in normal, false, '보통은 기본값이라 저장하지 않는다 — 공유 링크 크기');

  assert.equal(L.spotPriorityOf(L.applySpotPriority({}, '모르는값')), 'NORMAL', '모르는 값은 보통으로 둔다');
  assert.equal(L.applySpotPriority(null, 'MUST'), null, '장소가 없으면 아무 일도 하지 않는다');
});

test('우선순위 — 라벨은 목록에서만 나온다', () => {
  assert.equal(L.spotPriorityLabel('MUST'), '꼭 가기');
  assert.equal(L.spotPriorityLabel('opt'), '여유 되면', '대소문자를 가리지 않는다 — "선택"은 고른 것(선택 완료)으로 읽혀 바꿨다');
  assert.equal(L.spotPriorityLabel('없는값'), '');
  assert.equal(L.SPOT_PRIORITIES.map((p) => p.id).join(','), 'MUST,NORMAL,OPT');
});

test('normalizeTrip — must와 opt가 함께 오면 지키는 쪽만 남긴다', () => {
  const trip = L.normalizeTrip({
    name: 'x', start: '2026-10-01',
    days: [{ spots: [
      { name: '알함브라', lat: 37.17, lng: -3.58, must: true, opt: true },
      { name: '레티로', lat: 40.41, lng: -3.68, opt: true },
      { name: '프라도', lat: 40.41, lng: -3.69, opt: false, must: false }
    ] }]
  });
  const [a, b, c] = trip.days[0].spots;
  assert.equal(L.spotPriorityOf(a), 'MUST');
  assert.equal('opt' in a, false, '둘 다 켜진 채로 남지 않는다');
  assert.equal(L.spotPriorityOf(b), 'OPT');
  assert.equal(L.spotPriorityOf(c), 'NORMAL');
  assert.equal('opt' in c, false, 'false는 저장하지 않는다');
  assert.equal('must' in c, false);
});

// ── 하루가 언제 끝나는가 — 웹·서버가 함께 쓰는 순수 계산 ──────────────────────
// ⚠️ 이 규칙이 여러 곳에 손으로 적혀 있어 한 곳(`next` 경로 조회)만 옛 값(60분)으로 남아 있었다.
//    여기서 값을 고정해 다시 흘러가지 않게 한다.

test('체류 — 정하지 않았으면 머무르지 않는다(0분), 0분으로 정한 것과 계산이 같다', () => {
  assert.equal(L.stayMinutesOf({}), 0, '안 정했다');
  assert.equal(L.stayMinutesOf({stayMin:0}), 0, '0분으로 정했다');
  assert.equal(L.stayMinutesOf({stayMin:45}), 45);
  assert.equal(L.stayMinutesOf({stayMin:'45'}), 45, '문자열도 수로 읽는다');
  assert.equal(L.stayMinutesOf(null), 0);
  assert.equal(L.stayMinutesOf(undefined), 0);
});

test('활동 시작 — 예약이 도착보다 뒤면 기다리고, 이미 늦었으면 예약 시각을 쓰지 않는다', () => {
  assert.equal(L.activityStartMinute({bookAt:'19:00'}, 18*60), 19*60, '한 시간 기다린다');
  assert.equal(L.activityStartMinute({bookAt:'19:00'}, 19*60+30), 19*60+30, '지각 — 이미 늦은 것을 당겨 적지 않는다');
  assert.equal(L.activityStartMinute({}, 13*60), 13*60, '예약이 없으면 도착이 곧 시작이다');
});

test('하루 종료 — 활동 시작 + 체류 + 숙소 복귀', () => {
  const spot={bookAt:'19:00', stayMin:90};
  assert.equal(L.dayEndMinutes(spot, 18*60, null), 19*60+90, '복귀가 없으면 더하지 않는다');
  assert.equal(L.dayEndMinutes(spot, 18*60, 25), 19*60+90+25, '복귀 이동을 더한다');
  assert.equal(L.dayEndMinutes(spot, 18*60, 0), 19*60+90, '복귀가 0분이어도 더한 결과는 같다');
  // 마지막 날에는 복귀가 붙지 않는다 — 호출부가 null을 넘긴다
  assert.equal(L.dayEndMinutes({stayMin:null}, 15*60, null), 15*60, '체류 미정이면 도착이 곧 종료다');
});

test('다음 구간 출발 — 직전 장소 도착 + 예약 대기 + 체류', () => {
  assert.equal(L.departMinuteAfter({stayMin:30}, {eta:10*60, wait:0}), 10*60+30);
  assert.equal(L.departMinuteAfter({stayMin:30}, {eta:10*60, wait:15}), 10*60+45, '예약까지 기다린 시간도 더한다');
  assert.equal(L.departMinuteAfter({}, {eta:10*60}), 10*60, '체류 미정 — 바로 떠난다');
  assert.equal(L.departMinuteAfter({stayMin:0}, {eta:10*60}), 10*60, '0분과 미정은 같은 계산이다');
});

test('타임라인도 같은 계산을 쓴다 — 예약 대기와 체류가 다음 도착에 그대로 반영된다', () => {
  const day={startAt:'09:00', spots:[
    {name:'A', lat:1, lng:1, bookAt:'10:00', stayMin:30},
    {name:'B', lat:1, lng:1}
  ]};
  const tl=L.computeTimeline(day, {legMin:()=>0});
  assert.equal(tl[0].eta, 9*60, '도착은 9시');
  assert.equal(tl[0].wait, 60, '예약 10시까지 기다린다');
  assert.equal(tl[1].eta, 10*60+30, '10시 + 체류 30분 = 다음 장소 도착');
});

// ── 명소 예약요건 (spot.admission) ────────────────────────────────────────────
// 요건은 *명소의 조건*이고 personalStatus는 *내가 예약했는가*다. 웹·앱이 같은 규칙을 쓴다.

test('예약 요건 — 약속 시각·숙소 예약으로 추론하지 않는다', () => {
  assert.equal(L.admissionOf({}), 'UNKNOWN', '없으면 확인 필요');
  assert.equal(L.admissionOf({bookAt:'12:07', bookingId:'hotel-1'}), 'UNKNOWN',
               '예약·입장 시각과 숙소 예약은 명소의 예약 요건이 아니다');
  assert.equal(L.admissionOf({admission:{source:'USER', requirement:'몰라요'}}), 'UNKNOWN', '모르는 값도 확인 필요');
  assert.equal(L.admissionOf({admission:{source:'USER', requirement:'REQUIRED'}}), 'REQUIRED');
  assert.equal(L.needsAdmissionBooking({admission:{source:'USER', requirement:'REQUIRED'}}), true);
  assert.equal(L.needsAdmissionBooking({admission:{source:'USER', requirement:'REQUIRED', personalStatus:'BOOKED'}}), false);
  assert.equal(L.needsAdmissionBooking({admission:{source:'USER', requirement:'RECOMMENDED'}}), false,
               '권장은 아직 안 했어도 경고가 아니다');
  assert.equal(L.needsAdmissionBooking({bookAt:'12:07'}), false);
});

test('예약 요건 이름 — iOS AdmissionRequirement.label과 글자까지 같다', () => {
  assert.deepEqual(L.ADMISSION_REQUIREMENTS.map(r => [r.id, r.label]), [
    ['REQUIRED', '예약 필수'],
    ['RECOMMENDED', '예약 권장'],
    ['NOT_REQUIRED', '예약 없이 입장 가능'],
    ['UNKNOWN', '예약 요건 확인 필요']
  ]);
  assert.equal(L.admissionLabel('REQUIRED'), '예약 필수');
  assert.equal(L.admissionLabel('없는값'), '', '모르는 값은 아무것도 적지 않는다');
});

test('예약 정보 정규화 — 확인하지 않은 것을 예약 완료·무료로 굳히지 않는다', () => {
  assert.equal(L.normalizeAdmission(null), null);
  assert.equal(L.normalizeAdmission({requirement:'REQUIRED'}), null, 'source가 USER가 아니면 버린다');
  assert.equal(L.normalizeAdmission({source:'GOOGLE', requirement:'REQUIRED'}), null, '외부가 말한 것은 담지 않는다');
  assert.deepEqual(L.normalizeAdmission({source:'USER'}), {source:'USER', requirement:'UNKNOWN'});
  assert.deepEqual(L.normalizeAdmission({source:'USER', requirement:'REQUIRED', personalStatus:'예약함'}),
                   {source:'USER', requirement:'REQUIRED'}, '모르는 예약 상태는 떨어뜨린다 — 완료로 굳히지 않는다');
  // http·자격증명이 붙은 주소는 링크가 되지 않는다(앱 SpotAdmission.safeURL과 같은 기준)
  assert.deepEqual(L.normalizeAdmission({source:'USER', officialURL:'http://example.test'}),
                   {source:'USER', requirement:'UNKNOWN'});
  assert.deepEqual(L.normalizeAdmission({source:'USER', officialURL:'javascript:alert(1)'}),
                   {source:'USER', requirement:'UNKNOWN'});
  assert.deepEqual(L.normalizeAdmission({source:'USER', officialURL:'  https://example.test/tickets  '}),
                   {source:'USER', requirement:'UNKNOWN', officialURL:'https://example.test/tickets'});
  // 확인 시각은 사람이 확인한 때만 — 형식이 아니면 버리고 지금 시각으로 채우지 않는다
  assert.deepEqual(L.normalizeAdmission({source:'USER', checkedAt:'2026-09-21'}),
                   {source:'USER', requirement:'UNKNOWN'});
  assert.deepEqual(L.normalizeAdmission({source:'USER', checkedAt:'2026-09-21T10:00:00Z'}),
                   {source:'USER', requirement:'UNKNOWN', checkedAt:'2026-09-21T10:00:00Z'});
  assert.equal(L.normalizeAdmission({source:'USER', people:0}).people, undefined, '0명은 예약이 아니다');
  assert.equal(L.normalizeAdmission({source:'USER', people:2}).people, 2);
  assert.equal(L.normalizeAdmission({source:'USER', note:'  '}).note, undefined);
});

test('예약 정보 검증 — 서버가 거절할 값은 저장 전에 이름을 말한다', () => {
  assert.equal(L.admissionError({source:'USER', requirement:'REQUIRED'}), null);
  assert.equal(L.admissionError({source:'USER', requirement:'몰라요'}), '예약 요건이 올바르지 않아요');
  assert.equal(L.admissionError({source:'USER', officialURL:'http://example.test'}), '공식 페이지는 https URL이어야 해요');
  assert.equal(L.admissionError({source:'USER', people:0}), '예약 인원은 1~100명이어야 해요');
  assert.equal(L.admissionError({source:'USER', note:'x'.repeat(1001)}), '예약 메모는 1000자까지 입력할 수 있어요');
});

test('여행 정규화가 장소의 예약 정보를 지난다 — 불량 값은 장소를 버리지 않고 떨어진다', () => {
  const trip = L.normalizeTrip({name:'스페인', days:[{spots:[
    {name:'알함브라', lat:37.17, lng:-3.59, admission:{source:'USER', requirement:'REQUIRED', officialURL:'http://x.test'}},
    {name:'프라도', lat:40.41, lng:-3.69, admission:{source:'GOOGLE', requirement:'REQUIRED'}}
  ]}]});
  const spots = trip.days[0].spots;
  assert.deepEqual(spots[0].admission, {source:'USER', requirement:'REQUIRED'}, '나쁜 링크만 떨어진다');
  assert.equal(spots[1].admission, undefined, '사용자가 확인한 값이 아니면 통째로 떨어진다');
  assert.equal(spots[1].name, '프라도', '장소 자체는 남는다');
});

// ── 샘플 여행 판정 ────────────────────────────────────────────────────────────
// 리터럴을 여기저기 적으면 한 곳이 빠져 데모가 계정에 올라가거나 진짜 여행이 안 올라간다.

test('샘플 여행은 한 규칙으로 가른다 — id와 sample 표시 둘 다 본다', () => {
  assert.equal(L.SAMPLE_TRIP_ID, 'spain2026');
  assert.equal(L.sampleTrip().id, L.SAMPLE_TRIP_ID, '샘플은 그 id로 만들어진다');
  assert.equal(L.isSampleTrip(L.sampleTrip()), true);
  assert.equal(L.isSampleTrip({ id: 'spain2026' }), true, 'id만 있어도 샘플이다(옛 저장본)');
  assert.equal(L.isSampleTrip({ id: 'mine', sample: true }), true, '표시만 있어도 샘플이다');
  assert.equal(L.isSampleTrip({ id: 'mine' }), false);
  assert.equal(L.isSampleTrip(null), false);
  assert.equal(L.isSampleTrip({ id: 'mine', sample: 'yes' }), false, '참이 아닌 값은 표시가 아니다');
});

test('tripSummaryCities — 스크린샷의 도시 별칭 통합과 해변·항구 제외', () => {
  const names = ['Madrid', 'Sevilla', 'Seville', '세비야', 'Palma', 'Estellencs', '팔마',
    'Cala Blava', 'Sant Antoni de Portmany', 'Cala Santanyí', 'Santanyí', 'Sóller',
    'Port de Sóller', 'Sa Calobra', 'Córdoba', '코르도바', '마드리드'];
  const days = names.map(city => ({ spots: [{ city }] }));
  const before = JSON.stringify(days);
  assert.deepEqual(L.tripSummaryCities(days), [
    '마드리드', '세비야', '팔마', '에스텔렌츠', '산트 안토니 데 포르트마니', '산타니', '소예르', '코르도바'
  ]);
  assert.equal(JSON.stringify(days), before);
});

test('tripSummaryCities — 공백·대소문자·악센트 중복, 미지정, 알려지지 않은 도시 보존', () => {
  assert.deepEqual(L.tripSummaryCities([{}, { spots: [
    {}, { city: ' ' }, { city: '기타' }, { city: '  MADRID ' }, { city: '마드리드' },
    { city: 'So\u0301ller' }, { city: 'soller' }, { city: '소예르' },
    { city: 'Porto' }, { city: 'porto' }, { city: 'Cala Millor' },
    { city: '  New   Town  ' }, { city: 'new town' }
  ] }]), ['마드리드', '소예르', 'Porto', 'Cala Millor', 'New Town']);
  assert.deepEqual(L.tripSummaryCities([]), []);
});

test('additionalReservations — 일정 예약·예약 비용을 모두 모으고 원본을 보존한다', () => {
  const trip = { bookings: [{ id: 'hotel' }, { id: 'car' }], days: [{ spots: [
    { name: '기차', bookAt: '10:00' }, { name: '식당', bookUrl: 'https://example.com' },
    { name: '입장권', payState: 'RESERVED' }, { name: '산책', at: '12:00' },
    { name: '결제한 식사', payState: 'PAID' }, { name: '호텔', bookingId: 'hotel', bookAt: '15:00' },
    { name: '픽업', carPickupId: 'car', bookAt: '13:00' },
    { name: '삭제된 예약 연결', bookingId: 'missing', bookAt: '14:00' }
  ], costItems: [{ id: 'day', title: '공연', payState: 'RESERVED' }] }],
    costItems: [{ id: 'trip', title: '기차표', payState: 'RESERVED' }, { id: 'paid', payState: 'PAID' }] };
  const before = JSON.stringify(trip);
  const result = L.additionalReservations(trip);
  assert.deepEqual(result.map(r => r.item.name || r.item.title), ['기차', '식당', '입장권', '삭제된 예약 연결', '공연', '기차표']);
  assert.deepEqual(result.map(r => r.source), ['SPOT', 'SPOT', 'SPOT', 'SPOT', 'DAY_COST', 'TRIP_COST']);
  assert.equal(JSON.stringify(trip), before);
  assert.deepEqual(L.additionalReservations({ days: [{ spots: [{ bookAt: ' ', bookUrl: '' }] }] }), []);
  assert.deepEqual(L.additionalReservations({}), []);
});

test('additionalReservations — 예약번호만 있는 예약과 결제한 예약도 유지한다', () => {
  const rows = L.additionalReservations({ days: [{ spots: [
    { name: '식당', confirmation: 'ABC', payState: 'PAID' },
    { name: '기차', confirmationNumber: 'DEF' },
    { name: '투어', code: 'GHI' },
    { name: '빈 번호', confirmation: ' ' }
  ] }] });
  assert.deepEqual(rows.map(r => r.item.name), ['식당', '기차', '투어']);
});

test('additionalReservations — 명소의 예약 완료·미예약 표시를 우선한다', () => {
  const rows = L.additionalReservations({ days: [{ spots: [
    { name: '예약 완료', admission: { source: 'USER', personalStatus: 'BOOKED' } },
    { name: '예약 예정', bookAt: '10:00', bookUrl: 'https://example.com', admission: { source: 'USER', personalStatus: 'NOT_BOOKED' } },
    { name: '예약 필수만 확인', admission: { source: 'USER', requirement: 'REQUIRED' } }
  ] }] });
  assert.deepEqual(rows.map(r => r.item.name), ['예약 완료']);
});


test('여행 목록은 진행 중·D-30·D-300·D+100·날짜 미정 순이며 저장 순서는 보존한다', () => {
  const today='2026-09-26';
  const make=(id,offset,count=1)=>({id,start:new Date(Date.parse(today+'T00:00:00Z')+offset*86400000).toISOString().slice(0,10),days:Array(count).fill({})});
  const trips=[make('past',-100),make('far',300),{id:'undated',start:''},make('near',30),make('older',-200),make('live',-2,4),make('today',0),make('same',30)];
  const original=trips.slice();
  assert.deepEqual(L.sortTripsByCountdown(trips,today).map(t=>t.id),['today','live','near','same','far','past','older','undated']);
  assert.deepEqual(trips,original);
});

test('숙박 표시: 4박 체크인·연박·체크아웃과 빈 날을 구분한다', () => {
  const trip={days:Array.from({length:6},(_,i)=>({spots:i===0?[{name:'호텔 A',stay:true,nights:4}]:[]}))};
  assert.deepEqual(Array.from({length:6},(_,i)=>L.dayLodgings(trip,i).map(x=>[x.state,x.night,x.nights])),[
    [['CHECK_IN',1,4]],[['STAY',2,4]],[['STAY',3,4]],[['STAY',4,4]],[['CHECK_OUT',null,4]],[]
  ]);
});

test('숙박 표시: 기본 1박·좌표 없는 숙소·이동일의 두 호텔을 지원한다', () => {
  const trip={days:[{spots:[{name:'A',stay:true}]},{spots:[{name:'B',stay:true,nights:2}]},{spots:[]},{spots:[]}]};
  assert.deepEqual(L.dayLodgings(trip,1).map(x=>[x.name,x.state,x.nights]),[['A','CHECK_OUT',1],['B','CHECK_IN',2]]);
  assert.deepEqual(L.dayLodgings(trip,3).map(x=>x.state),['CHECK_OUT']);
  assert.deepEqual(L.dayLodgings(trip,-1),[]);
});

test('숙박 표시: 예약만 있어도 현지 날짜로 계산하고 체크아웃 밤을 세지 않는다', () => {
  const trip={start:'2026-10-26',days:Array.from({length:5},()=>({spots:[]})),bookings:[
    {id:'b1',type:'hotel',title:'호텔 A',start:'2026-10-25',end:'2026-10-29'},
    {id:'c1',type:'car',title:'렌터카',start:'2026-10-26',end:'2026-10-30'}]};
  assert.deepEqual(L.dayLodgings(trip,0).map(x=>[x.name,x.night,x.nights]),[['호텔 A',2,4]]);
  assert.equal(L.dayLodgings(trip,3)[0].state,'CHECK_OUT');
  assert.deepEqual(L.dayLodgings(trip,4),[]);
});

test('숙박 표시: 연결 예약은 한 번만 표시하며 미입력 기본값은 예약 기간을 덮지 않는다', () => {
  const trip={start:'2026-10-26',days:[{spots:[{name:'호텔 A',stay:true,bookingId:'b1'}]},{spots:[]},{spots:[]},{spots:[]}],
    bookings:[{id:'b1',type:'hotel',title:'예약 A',start:'2026-10-26',end:'2026-10-29'}]};
  assert.deepEqual(L.dayLodgings(trip,1).map(x=>[x.name,x.state,x.nights]),[['호텔 A','STAY',3]]);
  // 장소에 남은 옛 nights가 달라도 박 수는 예약이 정한다 — 충돌이 아니다(2026-10-04)
  trip.days[0].spots[0].nights=2;
  assert.deepEqual(L.dayLodgings(trip,1).map(x=>[x.state,x.nights]),[['STAY',3]]);
  trip.days[0].spots[0].nights=3;
  trip.bookings[0].start='2026-10-27';trip.bookings[0].end='2026-10-30';
  assert.equal(L.dayLodgings(trip,0)[0].state,'CONFLICT');
});

test('숙박 표시: 이름만 같은 미연결 숙소는 합치지 않고 취소 장소와 날짜 없는 예약은 추측하지 않는다', () => {
  const trip={days:[{spots:[{name:'호텔',stay:true},{name:'호텔',stay:true},{name:'취소',stay:true,status:'CANCELLED'}]}],
    bookings:[{id:'b1',type:'hotel',title:'날짜만 있는 예약',start:'2026-10-26',end:'2026-10-28'}]};
  assert.equal(L.dayLodgings(trip,0).length,2);
  assert.equal(new Set(L.dayLodgings(trip,0).map(x=>x.id)).size,2);
});

test('mdLabel: 날짜 표기는 M/D (요일) 하나다', () => {
  assert.equal(L.mdLabel('2026-07-22'), '7/22 (수)');
  assert.equal(L.mdLabel('2026-10-25'), '10/25 (일)');
  assert.equal(L.mdLabel(''), '', '못 읽으면 빈 문자열');
  assert.equal(L.mdLabel('2026-7-2'), '');
});

test('tripPeriodOf: 여행 전·중·후를 가르고, 기간 밖을 1일차·마지막 날로 끼워 맞추지 않는다', () => {
  assert.deepEqual(L.tripPeriodOf('2026-10-25', 3, '2026-10-20'), { phase: 'BEFORE', dayIndex: 0, daysUntil: 5 });
  assert.deepEqual(L.tripPeriodOf('2026-10-25', 3, '2026-10-25'), { phase: 'DURING', dayIndex: 0, daysUntil: 0 });
  assert.deepEqual(L.tripPeriodOf('2026-10-25', 3, '2026-10-27'), { phase: 'DURING', dayIndex: 2, daysUntil: 0 });
  assert.deepEqual(L.tripPeriodOf('2026-10-25', 3, '2026-10-28'), { phase: 'AFTER', dayIndex: 2, daysUntil: 0 });
  assert.equal(L.tripPeriodOf('', 3, '2026-10-28').phase, 'NONE', '날짜 없는 여행은 판정하지 않는다');
});

test('startShiftPreview: 시작일을 옮기면 일정은 따라가고 예약은 남는다 — 어긋나는 예약 수를 미리 센다', () => {
  const trip = {
    start: '2026-10-25', days: [{}, {}, {}],
    bookings: [
      { id: 'h1', start: '2026-10-25', end: '2026-10-27' },   // 일정 안 → 옮기면 어긋난다
      { id: 'f1', start: '2026-10-27' },                      // 마지막 날 → 어긋난다
      { id: 'x1', start: '2026-12-01' },                      // 원래 일정 밖
      { id: 'n1' }                                            // 날짜 없음 — 세지 않는다
    ]
  };
  const p = L.startShiftPreview(trip, '2026-11-01');
  assert.deepEqual(p, { from: '2026-10-25', to: '2026-11-01', shiftDays: 7, days: 3, bookings: 3, misaligned: 2 });
  assert.equal(L.startShiftPreview(trip, '2026-10-25'), null, '같은 날은 옮기기가 아니다');
  assert.equal(L.startShiftPreview({ start: '', days: [{}] }, '2026-10-25'), null, '처음 날짜를 정하는 것은 옮기기가 아니다');
  assert.equal(L.startShiftPreview(trip, ''), null);
  assert.equal(L.startShiftPreview(trip, '2026-10-20', 5).days, 5, '같이 바꾼 일수를 쓴다');
  assert.equal(L.startShiftPreview({ start: '2026-10-25', days: [{}] }, '2026-10-26').bookings, 0, '예약이 없으면 0');
});

test('iOS 공유 저장 키와 준비 메모의 확인 상태는 웹 정규화 뒤에도 남는다', () => {
  const trip=L.normalizeTrip({id:'shared',name:'가져온 여행',days:[{spots:[{name:'장소',importKey:'sh-place'}]}],
    bookings:[{id:'b1',type:'hotel',title:'숙소',price:100,currency:'USD',importKey:'sh-booking'}],
    notes:[{id:'n1',cat:'PACKING',title:'충전기',done:true,importKey:'sh-note',webOnly:'keep'}]});
  assert.equal(trip.days[0].spots[0].importKey,'sh-place');
  assert.equal(trip.bookings[0].importKey,'sh-booking');
  assert.equal(trip.notes[0].importKey,'sh-note');
  assert.equal(trip.notes[0].done,true);
  assert.equal(trip.notes[0].webOnly,'keep');
});

test('zonedClock: 여행지 시간대의 오늘과 지금 — 기기 시계와 날짜가 갈리는 경우', () => {
  // 2026-10-25 23:30 KST = 같은 날 15:30 마드리드(그날 새벽 서머타임이 끝나 UTC+1)
  const ms = Date.UTC(2026, 9, 25, 14, 30);
  assert.deepEqual(L.zonedClock(ms, 'Asia/Seoul'), { todayISO: '2026-10-25', nowMin: 23 * 60 + 30 });
  assert.deepEqual(L.zonedClock(ms, 'Europe/Madrid'), { todayISO: '2026-10-25', nowMin: 15 * 60 + 30 });
  // 서울은 이미 다음 날 아침인데 마드리드는 전날 밤이다
  const ms2 = Date.UTC(2026, 9, 25, 22, 30);
  assert.equal(L.zonedClock(ms2, 'Asia/Seoul').todayISO, '2026-10-26');
  assert.equal(L.zonedClock(ms2, 'Europe/Madrid').todayISO, '2026-10-25');
  assert.equal(L.zonedClock(ms, ''), null, '시간대가 없으면 호출부가 기기 시계를 쓴다');
  assert.equal(L.zonedClock(ms, 'Mars/Olympus'), null);
});

test('planRouteOptimization: 예약·도착 고정·숙소·좌표 없는 장소는 제자리, 그 사이만 다시 놓는다', () => {
  const at = (name, lat, lng, extra) => Object.assign({ name, lat, lng }, extra || {});
  // 일직선 위에서 일부러 지그재그로 둔 하루: 0(시작) → 3 → 1 → 2 → [19:00 예약] → 6 → 5
  const spots = [
    at('시작', 40.400, -3.70),
    at('C', 40.430, -3.70), at('A', 40.410, -3.70), at('B', 40.420, -3.70),
    at('저녁 예약', 40.440, -3.70, { bookAt: '19:00' }),
    at('메모만', null, null),
    at('F', 40.470, -3.70), at('E', 40.460, -3.70)
  ];
  spots[5].lat = undefined; spots[5].lng = undefined;
  const r = L.planRouteOptimization(spots);
  assert.equal(r.changed, true);
  const names = r.order.map((k) => spots[k].name);
  assert.deepEqual(names.slice(0, 5), ['시작', 'A', 'B', 'C', '저녁 예약'], '예약 앞 구간만 다시 놓고 예약은 그 자리다');
  assert.equal(names[5], '메모만', '좌표 없는 장소를 맨 뒤로 밀지 않는다');
  assert.deepEqual(names.slice(6).sort(), ['E', 'F'], '좌표 없는 장소 뒤 구간은 그 안에서만 움직인다');
  assert.ok(r.afterKm < r.beforeKm);
  assert.deepEqual(r.fixed, [0, 4, 5]);
  // 입력을 바꾸지 않는다
  assert.equal(spots[1].name, 'C');
});

test('planRouteOptimization: 마지막 장소가 공항·역이면 그날 떠나는 곳이라 끝점에 둔다', () => {
  // 2026-10-03 UX 검토: 마지막 날 '동문시장 → 협재 → 제주국제공항'에서 공항을 가운데로 옮기자고 했다
  const jeju = [
    { name: '제주동문시장', lat: 33.5124, lng: 126.5283 },
    { name: '협재해수욕장', lat: 33.3940, lng: 126.2397 },
    { name: '제주국제공항', lat: 33.5104, lng: 126.4914 }
  ];
  const r = L.planRouteOptimization(jeju);
  assert.equal(r.changed, false, '공항을 끝에 둔 하루는 바꿀 것이 없다');
  assert.ok(r.fixed.includes(2), '마지막 공항은 제자리');
  // 분류로 정한 교통 장소(이름에 '공항'이 없어도)도 끝점이다 — 앞 구간은 그대로 다시 놓는다
  const day = [
    { name: '숙소 앞', lat: 40.40, lng: -3.70 },
    { name: 'C', lat: 40.43, lng: -3.70 }, { name: 'A', lat: 40.41, lng: -3.70 }, { name: 'B', lat: 40.42, lng: -3.70 },
    { name: 'Atocha', lat: 40.30, lng: -3.69, cat: 'transport' }
  ];
  const r2 = L.planRouteOptimization(day);
  assert.deepEqual(r2.order.map((k) => day[k].name), ['숙소 앞', 'A', 'B', 'C', 'Atocha']);
  // 공항이 끝이 아니면(그날 공항에 들렀다가 이어 가면) 끝점으로 묶지 않는다
  const mid = [jeju[0], jeju[2], jeju[1], { name: '애월', lat: 33.4625, lng: 126.3094 }];
  assert.equal(L.planRouteOptimization(mid).fixed.includes(1), false);
  // 공항 뒤에 위치 없는 메모(렌터카 반납 안내 등)가 붙어도 공항이 그날 마지막으로 가는 곳이다 — 가운데로 옮기지 않는다
  const memo = [...jeju, { name: '렌터카 반납 메모' }];
  const r3 = L.planRouteOptimization(memo);
  assert.equal(r3.changed, false, '뒤에 메모가 있어도 공항은 끝점');
  assert.ok(r3.fixed.includes(2));
});

test('planRouteOptimization: 이미 최적이거나 움직일 곳이 없으면 바꾸지 않는다', () => {
  const at = (name, lat, extra) => Object.assign({ name, lat, lng: -3.70 }, extra || {});
  const line = [at('시작', 40.40), at('A', 40.41), at('B', 40.42), at('C', 40.43)];
  assert.equal(L.planRouteOptimization(line).changed, false);
  const pinned = [at('시작', 40.40), at('C', 40.43, { at: '10:00' }), at('A', 40.41, { stay: true }), at('B', 40.42, { bookAt: '12:00' })];
  const r = L.planRouteOptimization(pinned);
  assert.equal(r.changed, false, '전부 고정이면 순서를 건드리지 않는다');
  assert.deepEqual(r.order, [0, 1, 2, 3]);
  assert.equal(L.planRouteOptimization([]).changed, false);
});

test('sampleTrip — 마지막 날은 마드리드 숙소에서 출발해 계획한 08:30에 공항에 닿는다', () => {
  // 2026-10-02 UX 검토: 숙소가 없어 마지막 날 출발점이 그라나다로 남았고 "11:00 비행기"인데 13:19에 공항에 닿았다
  const t = L.normalizeTrip(L.sampleTrip());
  const last = t.days.length - 1;
  const anchor = L.dayStartAnchor(t.days, last, []);
  assert.equal(anchor.city, '마드리드', '마지막 날 출발점은 마드리드');
  assert.ok(anchor.stay, '출발점은 숙소');
  const leg = (a, b) => L.haversine(a, b) / 40 * 60;
  const tl = L.computeTimeline(t.days[last], { legMin: leg, startAnchor: anchor });
  assert.ok(tl[0].eta <= 8 * 60 + 30, '공항 도착이 권장 시각을 넘지 않는다: ' + L.hm(tl[0].eta));
  // 연박 범위 안의 날은 그 도시 숙소에서 출발한다
  [[1, '마드리드'], [2, '마드리드'], [5, '세비야'], [8, '말라가'], [10, '그라나다'], [12, '마드리드']].forEach(([di, city]) => {
    const a = L.dayStartAnchor(t.days, di, []);
    assert.equal(a && a.stay && a.city, city, `Day ${di + 1} 출발점`);
  });
  // 실제 장소처럼 보이는 숙소를 지어내지 않는다 — 예시라고 밝히고 식별자를 넣지 않는다
  t.days.forEach((d) => d.spots.forEach((s) => {
    if (s.stay) assert.match(s.name, /\(예시\)/);
    assert.equal(s.placeId, undefined);
  }));
  assert.ok(t.days.every((d) => d.timeZone === 'Europe/Madrid'), '여행지 시간대가 정해져 있다');
});

test('spotCatOf: 공항은 교통 분류 그대로 비행기 기호로 보인다', () => {
  assert.deepEqual(L.spotCatOf({ name: '바라하스 공항 (MAD)' }), { id: 'transport', icon: '✈️', name: '교통' });
  assert.equal(L.spotCatOf({ name: 'Incheon Airport', cat: 'transport' }).icon, '✈️');
  assert.equal(L.spotCatOf({ name: '서울역' }).icon, '🚉', '역은 그대로');
  assert.equal(L.spotCatOf({ name: '공항 근처 식당', cat: 'food' }).id, 'food', '명시한 분류가 먼저다');
});

// ── ux3:search — 장소 검색·장소 정체성 (2026-10-03 3차 UX 검토) ──
test('placeNameMatch: 같은 이름만 0 — 반경 안의 엉뚱한 가게로 검색이 끝나지 않게', () => {
  assert.equal(L.placeNameMatch('성산일출봉', '성산일출봉'), 0);
  assert.equal(L.placeNameMatch('성산 일출봉', '성산일출봉'), 0, '띄어쓰기는 같은 이름');
  assert.equal(L.placeNameMatch('중앙시장', '강릉중앙시장', '강릉'), 0, '도시 이름이 앞에 붙은 것은 같은 곳');
  assert.equal(L.placeNameMatch('성산일출봉', '리리스'), 2, 'P0-1: 반경 안의 칵테일바');
  assert.equal(L.placeNameMatch('우도', '우도돼지네땅콩만두 올레본점'), 2, '두 글자 이름이 들어 있다고 같은 곳이 아니다');
  assert.equal(L.placeNameMatch('스타벅스', '스타벅스 제주시청점'), 1, '체인은 비슷하다 — 어디서나 나온다');
  assert.equal(L.placeNameMatch('쿠로몬 시장', '구로몬 시장'), 1, '음역 차이는 비슷하다');
  assert.equal(L.placeNameMatch('센소지', '아사쿠사 센소지 절'), 1, '세 글자 이상이 그대로 들어 있으면 비슷하다');
  assert.equal(L.placeNameMatch('쿠로몬 시장', "Izumisano Gyokyo Aozora Fishery Cooper's Market"), 2);
  assert.equal(L.placeNameMatch('', '아무 곳'), 2);
});

test('searchAnchorSpot: 그날 → 가까운 날 순, 공항·역은 검색 기준이 아니다', () => {
  const days = [
    { spots: [{ name: '인천국제공항', city: '인천', lat: 37.46, lng: 126.44 }, { name: '샤를 드골 공항', city: 'Paris', lat: 49.0, lng: 2.55, cat: 'transport' }, { name: '호텔 말트 오페라', city: '파리', lat: 48.87, lng: 2.33 }] },
    { spots: [] },
    { spots: [{ name: '파리 북역', city: '파리', lat: 48.88, lng: 2.35 }] }
  ];
  assert.equal(L.searchAnchorSpot(days, 0).name, '호텔 말트 오페라', '공항을 건너뛴다');
  assert.equal(L.searchAnchorSpot(days, 1).name, '호텔 말트 오페라', '빈 날은 가까운 날(앞날 먼저)');
  assert.equal(L.searchAnchorSpot(days, 1, true), null, '그날만 보면 없다');
  assert.equal(L.searchAnchorSpot(days, 2).name, '호텔 말트 오페라', '역뿐인 날도 가까운 날의 장소');
  assert.equal(L.searchAnchorSpot([{ spots: [{ name: '김포공항', lat: 37.56, lng: 126.8 }] }], 0), null, '교통뿐이면 기준이 없다');
  assert.equal(L.searchAnchorSpot([{ spots: [{ name: '광장시장', city: '서울' }] }], 0).name, '광장시장', '좌표가 없어도 도시가 있으면 기준이 된다');
});

test('planDistanceKm: 그날 장소 중 가장 가까운 곳, 없으면 여행 전체 — 비교할 곳이 없으면 null', () => {
  const paris = { name: '루브르', lat: 48.8606, lng: 2.3376 };
  const days = [{ spots: [paris] }, { spots: [] }];
  const yeosu = { lat: 34.74, lng: 127.73 };
  assert.ok(L.planDistanceKm(days, 1, yeosu) > 8000, '빈 날은 여행 전체와 비교');
  assert.ok(L.planDistanceKm(days, 0, { lat: 48.8584, lng: 2.2945 }) < 5);
  assert.equal(L.planDistanceKm(days, 0, paris, paris), null, '편집 중인 그 장소와는 비교하지 않는다');
  assert.equal(L.planDistanceKm([{ spots: [] }], 0, yeosu), null);
});

test('tripCitySpelling: 이 여행이 이미 쓰는 표기로 — 문자가 다르고 가까울 때만 같은 도시', () => {
  const spots = [{ name: '루브르', city: '파리', lat: 48.8606, lng: 2.3376 }, { name: '성산일출봉', city: '서귀포', lat: 33.4581, lng: 126.9425 }];
  assert.equal(L.tripCitySpelling('Paris', { lat: 48.86, lng: 2.29 }, spots), '파리', 'P2-25: 검색 결과의 Paris');
  assert.equal(L.tripCitySpelling('Versailles', { lat: 48.80, lng: 2.12 }, spots), 'Versailles', '15km 밖은 다른 도시');
  assert.equal(L.tripCitySpelling('제주', { lat: 33.50, lng: 126.53 }, spots), '제주', '둘 다 한글이면 다른 도시다');
  assert.equal(L.tripCitySpelling('Paris', null, spots), 'Paris', '위치를 모르면 그대로');
  assert.equal(L.tripCitySpelling('sevilla', null, [{ city: '세비야' }]), '세비야', '알려진 별칭은 위치 없이도');
  assert.equal(L.tripCitySpelling('', null, spots), '');
});

test('tripDefaultCurrency: 가서 쓴 돈의 외화가 먼저 — 원화로 낸 항공권이 기본값을 끌고 가지 않는다', () => {
  assert.equal(L.tripDefaultCurrency({ days: [{ spots: [] }] }), 'KRW');
  assert.equal(L.tripDefaultCurrency({ days: [{ spots: [{ name: '루브르', cost: 22, cur: 'EUR' }, { name: '카페', cost: 6000 }] }],
    bookings: [{ id: 'f', type: 'flight', price: 1500000 }, { id: 'h', type: 'stay', price: 900000 }] }), 'EUR', 'P2-26');
  assert.equal(L.tripDefaultCurrency({ days: [{ spots: [{ name: '무료', cost: 0, cur: 'JPY' }] }] }), 'JPY', '0도 쓴 통화다');
  assert.equal(L.tripDefaultCurrency({ days: [{ spots: [{ name: '미정', cur: 'JPY' }] }] }), 'KRW', '금액이 없으면 통화도 말하지 않은 것');
  assert.equal(L.tripDefaultCurrency({ days: [{ spots: [], costItems: [{ id: 'c1', amount: 5, cur: 'USD' }] }] }), 'USD');
  assert.equal(L.tripDefaultCurrency({ days: [], bookings: [{ id: 'h', price: 300, cur: 'EUR' }] }), 'EUR', '예약뿐이면 예약에서');
  assert.equal(L.tripDefaultCurrency({ days: [{ spots: [{ cost: 1, cur: 'GBP' }] }] }), 'KRW', '저장할 수 없는 통화는 원화로 센다');
});

test('hoursIssue: 쉬는 날·아직 안 연 시각·이미 닫은 시각을 가른다', () => {
  const louvre = [1, 3, 4, 5, 6, 0].map((d) => ({ d, o: 9 * 60, c: 18 * 60 }));   // 화요일 휴관
  assert.deepEqual(L.hoursIssue(louvre, 2, 600), { kind: 'CLOSED_DAY' });
  assert.deepEqual(L.hoursIssue(louvre, 3, 531), { kind: 'BEFORE_OPEN', at: 540, minutes: 9, reopen: false });
  assert.deepEqual(L.hoursIssue(louvre, 3, 1110), { kind: 'AFTER_CLOSE', at: 1080, minutes: 30 });
  assert.equal(L.hoursIssue(louvre, 3, 600), null, '열려 있으면 null');
  assert.equal(L.hoursIssue(null, 3, 600), null, '모르면 null');
  const lunch = [{ d: 3, o: 690, c: 840 }, { d: 3, o: 1020, c: 1260 }];
  assert.deepEqual(L.hoursIssue(lunch, 3, 900), { kind: 'BEFORE_OPEN', at: 1020, minutes: 120, reopen: true }, '브레이크 타임');
  assert.deepEqual(L.hoursIssue([{ d: 3, o: 570, c: 0 }], 3, 480), { kind: 'BEFORE_OPEN', at: 570, minutes: 90, reopen: false }, '자정 마감인 곳에 아침 일찍');
});

test('hoursLines: 24시간 표기·월요일부터 — 자정 마감을 정오처럼 쓰지 않는다', () => {
  const eiffel = [0, 1, 2, 3, 4, 5, 6].map((d) => ({ d, o: 9 * 60 + 30, c: 0 }));
  const lines = L.hoursLines(eiffel);
  assert.equal(lines.length, 7);
  assert.deepEqual(lines[0], { d: 1, text: '09:30–24:00' }, 'P2-12: 월요일 오전 12:00이 아니다');
  assert.equal(lines[6].d, 0, '일요일이 마지막');
  assert.equal(L.hoursLines([{ d: 1, o: 540, c: 1080 }])[1].text, '휴무');
  assert.equal(L.hoursLines([{ d: 5, o: 1320, c: 120 }])[4].text, '22:00–02:00');
  assert.equal(L.hoursLines([{ d: -1, o: 0, c: 1440 }])[3].text, '24시간');
  assert.deepEqual(L.hoursLines(null), []);
});

test('catFromKakao: 그룹 코드가 없으면 분류 경로로 — 성산일출봉에 종류가 붙는다', () => {
  assert.equal(L.catFromKakao('AT4'), 'sight', '코드가 먼저');
  assert.equal(L.catFromKakao('', '여행 > 관광,명소'), 'sight', 'P2-24');
  assert.equal(L.catFromKakao('', '여행 > 관광,명소 > 오름'), 'nature');
  assert.equal(L.catFromKakao('', '교통,수송 > 교통시설 > 공항'), 'transport');
  assert.equal(L.catFromKakao('', '음식점 > 술집 > 칵테일바'), 'food');
  assert.equal(L.catFromKakao('', '음식점 > 카페 > 커피전문점'), 'cafe');
  assert.equal(L.catFromKakao('', '여행 > 숙박 > 호텔'), 'stay');
  assert.equal(L.catFromKakao('', '가정,생활 > 시장 > 전통시장'), 'shop');
  assert.equal(L.catFromKakao('', '문화,예술 > 문화시설 > 박물관'), 'sight');
  assert.equal(L.catFromKakao('', '서비스,산업 > 인터넷,IT'), null, '모르면 추론하지 않는다');
  assert.equal(L.catFromKakao(null), null);
});

// ── ux3:a11y ──
test('resolveTimeZone — 도시·나라 이름과 IANA를 받고, 모르는 것은 추측하지 않는다', () => {
  assert.equal(L.resolveTimeZone('서울'), 'Asia/Seoul');
  assert.equal(L.resolveTimeZone('서울시'), 'Asia/Seoul');
  assert.equal(L.resolveTimeZone(' Paris '), 'Europe/Paris');
  assert.equal(L.resolveTimeZone('파리'), 'Europe/Paris');
  assert.equal(L.resolveTimeZone('라스 베이거스'), 'America/Los_Angeles');
  assert.equal(L.resolveTimeZone('europe/madrid'), 'Europe/Madrid', 'IANA는 정식 표기로 맞춘다');
  assert.equal(L.resolveTimeZone('Asia/Tokyo'), 'Asia/Tokyo');
  assert.equal(L.resolveTimeZone('미국'), null, '시간대가 여럿인 나라는 고르지 않는다');
  assert.equal(L.resolveTimeZone('Asia/Nowhere'), null);
  assert.equal(L.resolveTimeZone(''), null);
  assert.equal(L.resolveTimeZone(null), null);
});

// ── ux3 남은 것 ──
test('inferTimeZones — 국내면 서울, 해외는 장소의 도시가 한 시간대만 가리킬 때만', () => {
  const sp=(lat,lng,city)=>({name:'x',lat,lng,city});
  assert.deepEqual(L.inferTimeZones({days:[{spots:[sp(33.45,126.57,'제주')]},{spots:[]}]}), ['Asia/Seoul','Asia/Seoul'], '국내 여행은 서울 — 빈 날도');
  assert.deepEqual(L.inferTimeZones({days:[{spots:[sp(40.4,-3.7,'마드리드')]},{spots:[sp(37.38,-5.98,'Sevilla')]}]}),
    ['Europe/Madrid','Europe/Madrid']);
  // 도시를 건너는 여행은 날마다, 장소 없는 날은 갈린 여행이라 고르지 않는다
  assert.deepEqual(L.inferTimeZones({days:[{spots:[sp(40.4,-3.7,'마드리드')]},{spots:[sp(48.85,2.35,'파리')]},{spots:[]}]}),
    ['Europe/Madrid','Europe/Paris',null]);
  // 도시가 없으면 일자 제목 → 여행 이름의 낱말('스페인 여행')
  assert.deepEqual(L.inferTimeZones({name:'스페인 여행',days:[{spots:[sp(40.4,-3.7,'')]}]}), ['Europe/Madrid']);
  assert.deepEqual(L.inferTimeZones({name:'여름',days:[{title:'도쿄 도착',spots:[sp(35.68,139.76,'')]}]}), ['Asia/Tokyo']);
  // 다른 뜻의 낱말은 읽지 않는다 — '빈 날'은 비엔나가 아니다
  assert.deepEqual(L.inferTimeZones({name:'빈 날 많은 여행',days:[{spots:[sp(40.4,-3.7,'')]}]}), [null]);
  assert.deepEqual(L.inferTimeZones({days:[{spots:[]}]}), [null], '위치도 이름도 없으면 모른다');
});

test('effectiveTimeZone — 사람이 정한 것이 언제나 이기고, 읽은 것은 추정이라고 표시한다', () => {
  const t={timeZone:'Asia/Tokyo',days:[{timeZone:'Europe/Paris',spots:[]},{spots:[{lat:40.4,lng:-3.7,city:'마드리드'}]}]};
  assert.deepEqual(L.effectiveTimeZone(t,0), {timeZone:'Europe/Paris',inferred:false});
  assert.deepEqual(L.effectiveTimeZone(t,1), {timeZone:'Asia/Tokyo',inferred:false}, '여행 기본값이 추정보다 먼저');
  delete t.timeZone;
  assert.deepEqual(L.effectiveTimeZone(t,1), {timeZone:'Europe/Madrid',inferred:true});
  assert.deepEqual(L.effectiveTimeZone({days:[{spots:[]}]},0), {timeZone:'',inferred:false});
});

test('refundableOf — 표시 없는 false는 모름이고, 고른 불가만 불가다', () => {
  assert.equal(L.refundableOf({refundable:true}), true);
  assert.equal(L.refundableOf({refundable:false}), null, '체크박스 시절 건드리지 않은 예약');
  assert.equal(L.refundableOf({refundable:false, refundableSet:true}), false);
  assert.equal(L.refundableOf({freeCancelUntil:'2026-10-20'}), true, '구버전: 기한만 있으면 가능');
  assert.equal(L.refundableOf({}), null);
  assert.equal(L.refundableOf(null), null);
  // 표시는 true일 때만 남고, 값이 없으면 함께 지운다
  assert.equal('refundableSet' in L.normalizeBooking({id:'b1', refundableSet:'yes', refundable:false}), false);
  assert.equal('refundableSet' in L.normalizeBooking({id:'b2', refundableSet:true}), false);
  assert.equal(L.normalizeBooking({id:'b3', refundable:false, refundableSet:true}).refundableSet, true);
});

// ── 비용 입력 정리 묶음 A(2026-10-04) ──
test('항공편 구간 — 날짜가 있어야 구간이고, 그날의 항공편은 예약 구간과 옛 day.flight를 합친다', () => {
  assert.equal(L.normalizeFlightSegment({code:'KE1'}), null, '날짜 없는 구간은 어느 날에도 못 놓는다');
  assert.equal(L.normalizeFlightSegment({date:'2026-10-25'}), null, '날짜만 있으면 구간이 아니다');
  assert.deepEqual(L.normalizeFlightSegment({date:'2026-10-25',code:' KE913 ',dep:'ICN',depAt:'25:00',arrAt:'19:30'}),
    {date:'2026-10-25',code:'KE913',dep:'ICN',arr:'',arrAt:'19:30'}, '틀린 시각은 버린다');
  // 항공 예약만 구간을 갖는다
  assert.equal('segments' in L.normalizeBooking({id:'h1',type:'hotel',segments:[{date:'2026-10-25',code:'X'}]}), false);
  assert.equal(L.normalizeBooking({id:'f1',type:'flight',segments:[{date:'bad'}]}).segments, undefined);
  const trip={start:'2026-10-25',days:[{spots:[],flight:{code:'IB3100',dep:'MAD',arr:'SVQ',depAt:'08:05'}},{spots:[],flight:{code:'KE913',dep:'ICN',arr:'MAD'}}],
    bookings:[{id:'f1',type:'flight',segments:[{date:'2026-10-25',code:'KE913',dep:'ICN',arr:'MAD',depAt:'13:10'},{date:'2026-10-26',code:'KE913',dep:'ICN',arr:'MAD'}]}]};
  assert.deepEqual(L.dayFlights(trip,0).map(f=>[f.code,f.bookingId]), [['IB3100',null],['KE913','f1']], '출발 시각 순');
  assert.deepEqual(L.dayFlights(trip,1).map(f=>[f.code,f.bookingId]), [['KE913','f1']], '같은 편이 둘 다 있으면 예약 쪽 하나');
  assert.deepEqual(L.dayFlights({days:[{spots:[]}],bookings:trip.bookings},0), [], '여행 시작일이 없으면 구간을 놓을 날이 없다');
});

test('여행 인원 — 1~100 정수만 읽고, 정규화는 그 밖의 값을 떨어뜨린다(묶음 C-2)', () => {
  assert.equal(L.tripPeopleOf({people:4}), 4);
  assert.equal(L.tripPeopleOf({}), null, '정하지 않았으면 null — 기본값을 지어내지 않는다');
  for(const bad of [0, 101, 2.5, '4', -1, null]) assert.equal(L.tripPeopleOf({people:bad}), null, String(bad));
  const days=[{title:'',drive:'',note:'',spots:[]}];
  assert.equal(L.normalizeTrip({name:'t', days, people:3}).people, 3);
  assert.equal('people' in L.normalizeTrip({name:'t', days, people:'3'}), false, '문자열은 버린다');
  assert.equal('people' in L.normalizeTrip({name:'t', days}), false, '없으면 만들지 않는다');
});

test('여행 총예산 — 금액이 있어야 예산이고, 남은 예산은 전체 비용(예약+현지)을 뺀 값이다(C-1)', () => {
  assert.equal(L.tripBudgetOf({}), null);
  assert.equal(L.tripBudgetOf({budget:{cur:'EUR'}}), null, '금액 없는 예산은 없다');
  assert.equal(L.tripBudgetOf({budget:{amount:-1}}), null);
  assert.deepEqual(L.tripBudgetOf({budget:{amount:3000000}}), {amount:3000000,cur:'KRW'}, '통화가 없으면 원화(비용 저장 규칙과 같다)');
  assert.deepEqual(L.tripBudgetOf({budget:{amount:2000,cur:'EUR'}}), {amount:2000,cur:'EUR'});
  const days=[{spots:[]},{spots:[]},{spots:[]},{spots:[]}];
  const st=L.tripBudgetStatus({days,budget:{amount:2000,cur:'EUR'}}, 1800000, {KRW:1,EUR:1500});
  assert.deepEqual(st, {amount:2000,currency:'EUR',totalKRW:3000000,costKRW:1800000,remainingKRW:1200000,perDayKRW:750000});
  assert.equal(L.tripBudgetStatus({days,budget:{amount:1000000}}, 1250000, {KRW:1}).remainingKRW, -250000, '넘으면 음수 — 숨기지 않는다');
  assert.equal(L.tripBudgetStatus({days}, 5, {KRW:1}), null);
  // 정규화 — 이상한 예산은 버리고, 금액은 비용과 같은 규칙으로 다듬는다
  const d=[{title:'',drive:'',note:'',spots:[]}];
  assert.equal('budget' in L.normalizeTrip({name:'t',days:d,budget:{amount:'많이'}}), false);
  assert.deepEqual(L.normalizeTrip({name:'t',days:d,budget:{amount:12.345,cur:'USD'}}).budget, {amount:12.35,cur:'USD'});
  assert.equal(L.normalizeTrip({name:'t',days:d,budget:{amount:100,cur:'XYZ'}}).budget.cur, undefined, '모르는 통화는 떨어뜨린다 — 원화로 읽힌다');
});

test('여행 비용 요약에 예산이 실린다 — 전체 비용과 같은 합계에서 뺀다', () => {
  const trip={start:'2026-11-02',budget:{amount:500000},days:[{spots:[{name:'A',cost:100000}]}],bookings:[{id:'h',type:'hotel',name:'H',price:200000,start:'2026-11-02',end:'2026-11-03'}]};
  const days=trip.days.map((_,i)=>({index:i,cost:L.dayCostSummary(trip,i,{date:'2026-11-0'+(2+i),rates:{KRW:1},taxi:null,transportUnpriced:false})}));
  const s=L.tripCostSummary(trip,days,{KRW:1});
  assert.equal(s.totalKRW, 300000);
  assert.equal(s.budget.costKRW, s.totalKRW);
  assert.equal(s.budget.remainingKRW, 500000-s.totalKRW);
  assert.equal(L.tripCostSummary({...trip,budget:undefined},days,{KRW:1}).budget, null);
});

test('sampleTrip — 비용·예약·예산이 들어 있어 첫 화면에서 기능이 보이고, 지어낸 실제 예약은 없다(2026-10-05 UX 점검)', () => {
  assert.equal(L.SAMPLE_TRIP_VERSION, 2, '샘플 내용이 바뀌었으니 옛 샘플 사용자는 배너로 새 샘플을 열 수 있다');
  const t = L.normalizeTrip(L.sampleTrip());
  assert.equal(L.tripPeopleOf(t), 2);
  const budget = L.tripBudgetOf(t);
  assert.ok(budget && budget.amount > 0, '총예산');
  // 예약 — 항공(구간이 일정 안의 날에 놓인다)과 숙박(일정의 숙소와 연결)
  const types = (t.bookings || []).map(b => b.type).sort();
  assert.deepEqual(types, ['flight', 'hotel']);
  for (const b of t.bookings) assert.match(b.title, /예시/, '실제 예약처럼 보이지 않게 예시라고 밝힌다');
  assert.ok(L.dayFlights(t, 0).length >= 1, '첫날 도착편');
  assert.ok(L.dayFlights(t, t.days.length - 1).length >= 1, '마지막 날 출국편');
  for (const f of t.bookings.find(b => b.type === 'flight').segments) assert.equal(f.code, '', '편명을 지어내지 않는다');
  const hotel = t.bookings.find(b => b.type === 'hotel');
  assert.ok(t.days.flatMap(d => d.spots).some(s => s.bookingId === hotel.id && s.stay), '숙소 장소가 숙박 예약과 이어진다');
  const nights = Math.round((Date.parse(hotel.end + 'T00:00:00Z') - Date.parse(hotel.start + 'T00:00:00Z')) / 86400000);
  assert.equal(t.days.flatMap(d => d.spots).find(x => x.bookingId === hotel.id).nights, nights, '예약 기간과 숙소의 박 수가 같다');
  // 금액 — 계산이 돌아가고, 예산 안에서 남는다(처음부터 초과로 보이면 안 된다)
  const rates = { KRW: 1, USD: 1380, EUR: 1500, JPY: 9.1, CNY: 192 };
  const dateOf = (i) => new Date(Date.parse(t.start + 'T00:00:00Z') + i * 86400000).toISOString().slice(0, 10);
  const days = t.days.map((_, i) => ({ index: i, cost: L.dayCostSummary(t, i, { date: dateOf(i), rates, taxi: null, transportUnpriced: false }) }));
  const sum = L.tripCostSummary(t, days, rates);
  assert.ok(sum.totalKRW > 0 && sum.prep.totalKRW > 0 && sum.onSite.totalKRW > 0, '예약 결제 금액과 현지 결제 금액이 모두 있다');
  assert.ok(sum.budget && sum.budget.remainingKRW > 0, '남은 예산이 있다');
  assert.ok(t.days[1].costItems && t.days[1].costItems.length >= 1, '하루 추가 비용(쓴 돈) 예시');
  assert.ok(sum.payTotals.PAID > 0 && sum.payTotals.RESERVED > 0, '낸 돈과 낼 돈이 둘 다 보인다');
});

// ── feat/ux-structure-audit (2026-10-16) ──

// F-1(AC-1·AC-2): 수동 가격이 소수점을 버려 189.50이 18950이 되던 것. 예약 금액 칸(`parseCostAmount`)과 같은 규칙에 소수 쉼표를 더했다.
test('parseManualPrice(AC-1): 189.50 → 189.5, 1.234,56 → 1234.56, 250 → 250 (예약 통화 그대로)', () => {
  assert.equal(L.parseManualPrice('189.50', 'EUR'), 189.5, '예전에는 18950이었다');
  assert.equal(L.parseManualPrice('189.50', 'USD'), 189.5);
  assert.equal(L.parseManualPrice('1.234,56', 'EUR'), 1234.56, '유럽식 표기');
  assert.equal(L.parseManualPrice('1,234.56', 'EUR'), 1234.56, '영미식 표기');
  assert.equal(L.parseManualPrice('12,50', 'EUR'), 12.5, '소수 쉼표');
  assert.equal(L.parseManualPrice('250', 'EUR'), 250);
  assert.equal(L.parseManualPrice('  189.50  ', 'EUR'), 189.5, '앞뒤 공백');
  assert.equal(L.parseManualPrice('250,000', 'KRW'), 250000, '원화는 천 단위 쉼표');
  assert.equal(L.parseManualPrice('250', undefined), 250, '통화를 모르면 원화로 읽는다');
});

test('parseManualPrice(AC-1): 예약 금액 칸(parseCostAmount)과 같은 입력은 같은 값이다', () => {
  for (const [text, cur] of [['189.50', 'EUR'], ['250', 'EUR'], ['1,234.56', 'USD'], ['250,000', 'KRW'], ['99', 'CNY']]) {
    assert.equal(L.parseManualPrice(text, cur), L.parseCostAmount(text, cur), `${text} ${cur}`);
  }
});

// 실패 케이스(AC-2): 읽을 수 없는 값은 null — 조용히 100배가 되거나 0으로 저장되지 않는다
test('parseManualPrice(AC-2 실패): 빈 값·0·음수·글자·표기가 모호한 값은 null이다', () => {
  for (const bad of ['', '   ', null, undefined, '0', '0.00', '-5', 'abc', '€189.50', '189.555', '1e3', 'Infinity', '１８９']) {
    assert.equal(L.parseManualPrice(/** @type {any} */(bad), 'EUR'), null, JSON.stringify(bad));
  }
  assert.equal(L.parseManualPrice('189.50', 'KRW'), null, '원은 소수를 받지 않는다 — 189.50원이 18950원이 되지 않는다');
  assert.equal(L.parseManualPrice('189.5', 'JPY'), null, '엔도 소수를 받지 않는다');
  assert.equal(L.parseManualPrice('1.234', 'EUR'), null, '1.234는 천 단위인지 소수인지 모호하다 — 추측하지 않는다');
});

// F-10(AC-15): 앱 타깃 소스에 시스템 빨강이 없다 — 오류 글자는 Ink.danger
test('AC-15: iOS 앱 소스에 .foregroundStyle(.red)가 하나도 없고, 네 화면의 오류 글자는 Ink.danger다', () => {
  const fs = require('node:fs'), path = require('node:path');
  const base = path.join(__dirname, '..', 'ios', 'TripCanvas');
  /** @param {string} dir @returns {string[]} */
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(path.join(dir, e.name)) : e.name.endsWith('.swift') ? [path.join(dir, e.name)] : []);
  const offenders = walk(base).filter((f) => /\.foregroundStyle\(\s*\.red\s*\)/.test(fs.readFileSync(f, 'utf8')));
  assert.deepEqual(offenders.map((f) => path.relative(base, f)), []);
  for (const f of ['Features/Trips/TripNotesView.swift', 'Features/Trips/OfflineTripView.swift', 'Features/Inbox/SharedInboxView.swift']) {
    const src = fs.readFileSync(path.join(base, f), 'utf8');
    assert.match(src, /foregroundStyle\(Ink\.danger\)/, `${f}의 오류 글자는 Ink.danger`);
  }
});

// F-3(AC-5): 화면 문구에 '미구분'이 없다 — 주석(개념 이름 NONE을 설명하는 글)은 화면이 아니다
test('AC-5: 웹·iOS 화면 문구에 "미구분"이 나오지 않는다 (주석 제외)', () => {
  const fs = require('node:fs'), path = require('node:path');
  const strip = (/** @type {string} */ s) => s.split('\n').filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).map((l) => l.replace(/\/\/.*$/, '')).join('\n');
  for (const f of ['app.js', 'index.html', 'lib.js', 'ios/TripCanvas/Features/Plan/CostOverviewCard.swift', 'ios/TripCanvas/Features/Plan/TripCostsView.swift']) {
    const p = path.join(__dirname, '..', f);
    if (!fs.existsSync(p)) continue;
    assert.doesNotMatch(strip(fs.readFileSync(p, 'utf8')), /미구분/, `${f}에 '미구분'이 화면 문구로 남아 있다`);
  }
});

// F-9·F-11(AC-14·AC-16): 터치 높이 규칙과 인라인 작은 버튼 — 소스 수준의 검사
test('AC-16: app.js·index.html에 패딩·글자 크기를 인라인으로 준 .btn이 없다 (일반형 검사)', () => {
  const fs = require('node:fs'), path = require('node:path');
  const a = /<(?:button|a|input|label|span)\b[^>]*\bclass="[^"]*\bbtn\b[^"]*"[^>]*\bstyle="[^"]*(?:padding|font-size)/;
  const b = /<(?:button|a|input|label|span)\b[^>]*\bstyle="[^"]*(?:padding|font-size)[^"]*"[^>]*\bclass="[^"]*\bbtn\b/;
  for (const f of ['app.js', 'index.html']) {
    const bad = fs.readFileSync(path.join(__dirname, '..', f), 'utf8').split('\n').filter((l) => a.test(l) || b.test(l));
    assert.deepEqual(bad.map((l) => l.trim().slice(0, 100)), [], `${f}: 작은 버튼은 .btn.sm 하나다`);
  }
  // 이 검사가 실제로 옛 모양을 잡는지 — 되돌리면 실패해야 한다
  const old = '<button class="btn" id="candRefresh" style="font-size:.75rem;padding:3px 9px;min-height:28px">↻</button>';
  assert.ok(a.test(old), '옛 인라인 작은 버튼을 잡는다');
});

test('AC-14: pointer:coarse 규칙에 작은 버튼 여섯 종류의 44px이 들어 있다 (데스크톱 규칙은 그대로)', () => {
  const fs = require('node:fs'), path = require('node:path');
  const css = fs.readFileSync(path.join(__dirname, '..', 'style.css'), 'utf8');
  const start = css.indexOf('@media (pointer:coarse)');
  assert.ok(start >= 0, 'pointer:coarse 블록이 있다');
  // 중괄호를 세어 그 미디어 블록만 잘라 낸다
  let depth = 0, end = -1;
  for (let i = css.indexOf('{', start); i < css.length; i++) {
    if (css[i] === '{') depth++;
    else if (css[i] === '}' && --depth === 0) { end = i; break; }
  }
  const block = css.slice(start, end + 1);
  for (const sel of ['.btn.sm', '.candOption .btn', '.proposalActions .btn', '.pxActions .btn', '#membersRefresh', '#candRefresh']) {
    assert.ok(block.includes(sel), `${sel}가 터치 규칙에 있다`);
  }
  assert.match(block, /min-height:\s*44px/);
  // 데스크톱 겉모양: .btn.sm의 기본 높이 규칙(26px)은 그대로
  assert.match(css, /\.btn\.sm\s*\{[^}]*min-height:\s*26px/);
});

// F-13(AC-19): 카카오 말풍선 닫기 버튼의 이름
test('AC-19: 카카오 말풍선의 닫기 버튼은 type="button"이고 이름이 "닫기"다 (소스)', () => {
  const fs = require('node:fs'), path = require('node:path');
  const src = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
  const m = src.match(/<button\b[^>]*class="kclose"[^>]*>/);
  assert.ok(m, 'kclose 버튼이 있다');
  assert.match(m[0], /type="button"/);
  assert.match(m[0], /aria-label="닫기"/);
});

// F-5(AC-7·AC-8): iOS가 고치거나 지운 준비 메모가 웹에서도 같은 내용으로 읽힌다(iOS는 원문 트리에서 cat·title·body·updatedAt만 덮어쓴다)
test('AC-7: iOS가 고친 메모(ISO updatedAt·모르는 키·done 유지)는 웹 normalizeTrip을 지나도 같은 내용이다', () => {
  const edited = { id: 'n1', cat: 'ENTRY', title: 'ESTA 신청', body: '출발 72시간 전', updatedAt: '2026-10-16T01:02:03.456Z', done: true, webOnly: '유지' };
  const t = L.normalizeTrip({ name: 'T', days: [{ spots: [] }], notes: [edited, { id: 'n2', cat: 'MONEY', title: '환전' }] });
  assert.equal(t.notes.length, 2);
  assert.deepEqual(t.notes[0], edited, '분류·제목·본문·ISO 시각·확인 표시·모르는 키까지 그대로');
  assert.equal(t.notes[1].cat, 'MONEY');
});

test('AC-8: iOS가 지운 메모는 배열에서 빠지고 마지막 하나를 지우면 notes 필드가 사라진다 (웹 normalizeTrip과 같다)', () => {
  const t = L.normalizeTrip({ name: 'T', days: [{ spots: [] }], notes: [{ id: 'n3', cat: 'ETC', title: '기타' }] });
  assert.equal(t.notes.length, 1);
  const none = L.normalizeTrip({ name: 'T', days: [{ spots: [] }], notes: [] });
  assert.equal('notes' in none, false, '빈 배열은 남기지 않는다');
});

// 실패 케이스(AC-7): 제목·본문이 모두 빈 메모는 서버(normalizeTrip)가 조용히 버린다 — 그래서 iOS가 저장 전에 막는다
test('AC-7 실패: 제목·본문이 모두 비어 있으면 normalizeTripNote가 null이다 (iOS updateNote가 저장 전에 막는 이유)', () => {
  assert.equal(L.normalizeTripNote({ id: 'n1', cat: 'VISA', title: '   ', body: '\n ' }), null);
});

// 첫날이 공항 도착이면 항공편 저장이 그날 시작 시각을 도착 시각으로 맞춘다(2027-01-01)
test('firstDayArrivalAt·applyArrivalStart: 첫날 도착 시각으로 시작 시각을 맞추되 도착이 그대로면 두다', () => {
  const mk = (segs) => ({ start: '2026-10-25', days: [{ startAt: '09:00', spots: [] }, { spots: [] }],
    bookings: [{ id: 'f1', type: 'flight', segments: segs }] });
  const t = mk([{ date: '2026-10-25', dep: 'ICN', arr: 'CDG', depAt: '9:05', arrAt: '14:10' }, { date: '2026-10-25', dep: 'CDG', arr: 'MAD', depAt: '16:00', arrAt: '18:05' }]);
  assert.equal(L.firstDayArrivalAt(t), '18:05', '환승이면 마지막 도착');
  assert.equal(L.applyArrivalStart(t, ''), '18:05');
  assert.equal(t.days[0].startAt, '18:05');
  t.days[0].startAt = '19:00';   // 사람이 고쳤다 — 금액만 고친 저장(도착 그대로)은 되돌리지 않는다
  assert.equal(L.applyArrivalStart(t, '18:05'), '');
  assert.equal(t.days[0].startAt, '19:00');
  const overnight = mk([{ date: '2026-10-25', depAt: '23:30', arrAt: '06:10', arr: 'MAD' }]);
  assert.equal(L.firstDayArrivalAt(overnight), '', '다음 날 도착은 첫날 도착이 아니다');
  assert.equal(L.applyArrivalStart(overnight, ''), '');
  assert.equal(overnight.days[0].startAt, '09:00');
  const later = mk([{ date: '2026-10-26', arr: 'SVQ', arrAt: '09:00' }]);
  assert.equal(L.firstDayArrivalAt(later), '', '둘째 날 항공편');
  assert.equal(L.firstDayArrivalAt({ days: [] }), '');
});
