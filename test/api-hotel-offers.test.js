const test = require('node:test');
const assert = require('node:assert/strict');
const { createHandler, runSearch, _private } = require('../api/hotel-offers.js');

function response() {
  return { headers: {}, statusCode: 0, body: '', setHeader(k, v) { this.headers[k] = v; }, end(value) { this.body = value; } };
}

const BODY = { name: 'Cap Rocat', lat: 39.4699, lng: 2.7166, checkIn: '2099-10-30', checkOut: '2099-11-01', adults: 2, rooms: 1, currency: 'KRW' };

async function invoke(handler, overrides = {}) {
  const req = { method: 'POST', headers: {}, url: '/api/hotel-offers', body: { ...BODY }, socket: { remoteAddress: `t-${Math.random()}` }, ...overrides };
  const res = response();
  await handler(req, res);
  return { status: res.statusCode, json: JSON.parse(res.body) };
}

// serpapi 형태의 목 응답 — 실제 필드명 기준 (list → property detail 2단계)
const LIST = { properties: [
  { name: 'Cap Rocat', property_token: 'tok_cap', gps_coordinates: { latitude: 39.4699, longitude: 2.7166 } },
  { name: 'Playa Esperanza', property_token: 'tok_other', gps_coordinates: { latitude: 39.8, longitude: 3.1 } }
] };
const DETAIL = {
  name: 'Cap Rocat',
  featured_prices: [
    { source: 'Expedia', link: 'https://www.expedia.com/x', rooms: [
      { name: 'Deluxe Double', link: 'https://www.expedia.com/x/room', rate_per_night: { extracted_lowest: 590000 }, total_rate: { extracted_lowest: 1180000 } }
    ] }
  ],
  prices: [
    { source: 'Booking.com', link: 'https://www.booking.com/y', free_cancellation: true, rate_per_night: { extracted_lowest: 620000 }, total_rate: { extracted_lowest: 1240000 } },
    { source: 'Agoda', link: 'http://insecure.example.com', rate_per_night: { extracted_lowest: 580000 }, total_rate: { extracted_lowest: 1160000 } },
    { source: 'ZeroPrice', rate_per_night: { extracted_lowest: 0 } }
  ]
};
const fetchOK = async url => ({ ok: true, text: async () => JSON.stringify(String(url).includes('property_token') ? DETAIL : LIST) });

test.beforeEach(() => { _private.buckets.clear(); _private.resetProviderMemory(); });

test('hotel-offers: 검증 — 메서드·요청 필드·키 없음(AUTH_REQUIRED)', async () => {
  const withKey = createHandler({ env: { HOTEL_METASEARCH_API_KEY: 'k' }, fetchImpl: fetchOK });
  assert.equal((await invoke(withKey, { method: 'PUT' })).status, 405);
  assert.equal((await invoke(withKey, { body: { ...BODY, checkIn: '10/30' } })).status, 400);
  assert.equal((await invoke(withKey, { body: { ...BODY, checkIn: '2099-11-02' } })).status, 400);   // checkIn >= checkOut
  assert.equal((await invoke(withKey, { body: { ...BODY, name: undefined } })).status, 400);
  // 키 없음 → 앱을 깨지 않고 미연결 상태 그대로 반환
  const noKey = await invoke(createHandler({ env: {}, fetchImpl: fetchOK }));
  assert.equal(noKey.status, 503);
  assert.equal(noKey.json.error, 'AUTH_REQUIRED');
});

test('hotel-offers: 정규화 — 판매처별 오퍼, https 링크만, 0원 제거, 키 미노출', async () => {
  const handler = createHandler({ env: { HOTEL_METASEARCH_API_KEY: 'sekrit-key' }, fetchImpl: fetchOK });
  const out = await invoke(handler);
  assert.equal(out.status, 200);
  assert.equal(out.json.status, 'OK');
  assert.equal(out.json.property.token, 'tok_cap');
  assert.ok(out.json.property.confidence > 0.9, '이름+좌표 일치 → 높은 신뢰도');
  const sellers = out.json.offers.map(o => o.seller);
  assert.ok(sellers.includes('Expedia') && sellers.includes('Booking.com') && sellers.includes('Agoda'));
  assert.ok(!sellers.includes('ZeroPrice'), '가격 없는 항목 제거');
  const exp = out.json.offers.find(o => o.seller === 'Expedia');
  assert.equal(exp.total, 1180000);
  assert.equal(exp.roomName, 'Deluxe Double');
  const booking = out.json.offers.find(o => o.seller === 'Booking.com');
  assert.equal(booking.refundable, true, 'free_cancellation 플래그 → refundable');
  const agoda = out.json.offers.find(o => o.seller === 'Agoda');
  assert.equal(agoda.link, undefined, 'http(비보안) 딥링크 제거');
  assert.doesNotMatch(JSON.stringify(out.json), /sekrit/, 'API 키가 응답에 새지 않는다');
});

test('hotel-offers: 낮은 identity 신뢰도 → 자동 확정하지 않고 후보 반환 (§22)', async () => {
  const listOnly = { properties: [{ name: '전혀 다른 호텔', property_token: 'tok_x', gps_coordinates: { latitude: 41.0, longitude: 2.0 } }] };
  const handler = createHandler({
    env: { HOTEL_METASEARCH_API_KEY: 'k' },
    fetchImpl: async () => ({ ok: true, text: async () => JSON.stringify(listOnly) })
  });
  const out = await invoke(handler);
  assert.equal(out.status, 200);
  assert.equal(out.json.status, 'UNMATCHED');
  assert.equal(out.json.candidates[0].token, 'tok_x');
});

test('hotel-offers: ptoken이 있으면 검색 1단계를 건너뛴다 (매핑 캐시·비용 절감)', async () => {
  let calls = 0;
  const handler = createHandler({ env: { HOTEL_METASEARCH_API_KEY: 'k' }, fetchImpl: async url => { calls += 1; assert.match(String(url), /property_token=tok_cap/); return { ok: true, text: async () => JSON.stringify(DETAIL) }; } });
  const out = await invoke(handler, { body: { ...BODY, ptoken: 'tok_cap' } });
  assert.equal(out.status, 200);
  assert.equal(calls, 1, '상세 조회 1회만');
});

test('hotel-offers: 특정 호텔명 정확 매칭 → 목록 대신 상세 직접 반환도 처리 (호출 1회)', async () => {
  // 구글 호텔은 단일 호텔로 정확히 매칭되면 properties 배열 없이 property 상세를 바로 반환한다
  const DIRECT = { name: 'Cap Rocat', property_token: 'tok_direct',
    gps_coordinates: { latitude: 39.4699, longitude: 2.7166 }, ...{ featured_prices: DETAIL.featured_prices, prices: DETAIL.prices } };
  let calls = 0;
  const handler = createHandler({ env: { HOTEL_METASEARCH_API_KEY: 'k' },
    fetchImpl: async () => { calls += 1; return { ok: true, text: async () => JSON.stringify(DIRECT) }; } });
  const out = await invoke(handler);
  assert.equal(out.status, 200);
  assert.equal(out.json.status, 'OK');
  assert.equal(out.json.property.token, 'tok_direct');
  assert.equal(calls, 1, '상세 재조회 없이 1회로 완료');
  assert.ok(out.json.offers.length >= 3);
  // 이름·좌표가 전혀 다른 상세가 오면 자동 확정하지 않고 후보로만
  const WRONG = { ...DIRECT, name: '전혀 다른 호텔', gps_coordinates: { latitude: 48.85, longitude: 2.35 } };
  const out2 = await invoke(createHandler({ env: { HOTEL_METASEARCH_API_KEY: 'k' },
    fetchImpl: async () => ({ ok: true, text: async () => JSON.stringify(WRONG) }) }));
  assert.equal(out2.json.status, 'UNMATCHED');
  assert.equal(out2.json.candidates[0].token, 'tok_direct');
});

test('hotel-offers: 본문 error 문자열 분류 — 쿼터 소진→RATE_LIMIT, 무결과→PROPERTY_NOT_FOUND', async () => {
  const env = { HOTEL_METASEARCH_API_KEY: 'k' };
  const quota = await invoke(createHandler({ env, fetchImpl: async () => ({ ok: true, text: async () => '{"error":"Your account has run out of searches."}' }) }));
  assert.equal(quota.status, 429);
  assert.equal(quota.json.error, 'RATE_LIMIT');
  const none = await invoke(createHandler({ env, fetchImpl: async () => ({ ok: true, text: async () => `{"error":"Google Hotels hasn't returned any results for this query."}` }) }));
  assert.equal(none.json.error, 'PROPERTY_NOT_FOUND');
});

test('hotel-offers: upstream 오류 분류 — 401→AUTH_ERROR, 429→RATE_LIMIT, 무결과→PROPERTY_NOT_FOUND', async () => {
  const env = { HOTEL_METASEARCH_API_KEY: 'k' };
  const auth = await invoke(createHandler({ env, fetchImpl: async () => ({ ok: false, status: 401 }) }));
  assert.equal(auth.json.error, 'AUTH_ERROR');
  const rate = await invoke(createHandler({ env, fetchImpl: async () => ({ ok: false, status: 429 }) }));
  assert.equal(rate.status, 429);
  assert.equal(rate.json.error, 'RATE_LIMIT');
  const none = await invoke(createHandler({ env, fetchImpl: async () => ({ ok: true, text: async () => '{"properties":[]}' }) }));
  assert.equal(none.status, 404);
  assert.equal(none.json.error, 'PROPERTY_NOT_FOUND');
  const badJson = await invoke(createHandler({ env, fetchImpl: async () => ({ ok: true, text: async () => 'not-json' }) }));
  assert.equal(badJson.json.error, 'INVALID_RESPONSE');
});

test('hotel-offers: health — Provider 상태를 키 노출 없이 보고 (§34)', async () => {
  const handler = createHandler({ env: { HOTEL_METASEARCH_API_KEY: 'k', EXPEDIA_API_KEY: 'e' } });
  const req = { method: 'GET', url: '/api/hotel-offers?health=1', headers: {}, socket: {} };
  const res = response();
  await handler(req, res);
  const json = JSON.parse(res.body);
  const by = Object.fromEntries(json.providers.map(p => [p.id, p.status]));
  // P0-2: 키 존재만으로는 CREDENTIAL_READY — CONNECTED는 실제 호출 성공(discovery) 또는 verify 구현+성공이 있어야 한다
  assert.equal(by['google-hotels (serpapi)'], 'CREDENTIAL_READY', '키만 있고 성공 호출 전 → CONNECTED 금지');
  assert.equal(by['expedia'], 'CREDENTIAL_READY', 'verify 미구현 Provider는 키가 있어도 CONNECTED 금지');
  assert.equal(by['booking.com'], 'AUTH_REQUIRED');
  assert.equal(by['agoda'], 'AUTH_REQUIRED');
});

test('hotel-offers: P0-2 — 실제 호출이 성공한 뒤에야 discovery가 CONNECTED로 승격된다', async () => {
  const env = { HOTEL_METASEARCH_API_KEY: 'k' };
  const handler = createHandler({ env, fetchImpl: fetchOK });
  assert.equal((await invoke(handler)).status, 200);   // 성공 호출
  const res = response();
  await handler({ method: 'GET', url: '/api/hotel-offers?health=1', headers: {}, socket: {} }, res);
  const by = Object.fromEntries(JSON.parse(res.body).providers.map(p => [p.id, p.status]));
  assert.equal(by['google-hotels (serpapi)'], 'CONNECTED');
});

test('hotel-offers: P0-1 — 응답 basis는 1실 고정 + 요청 객실 수를 그대로 알린다', async () => {
  const handler = createHandler({ env: { HOTEL_METASEARCH_API_KEY: 'k' }, fetchImpl: fetchOK });
  const out = await invoke(handler, { body: { ...BODY, rooms: 2 } });
  assert.equal(out.status, 200);
  assert.equal(out.json.basis.rooms, 1, '메타서치 시세는 항상 1실 기준');
  assert.equal(out.json.basis.requestedRooms, 2, '요청 객실 수를 되돌려 클라이언트가 불일치를 판단');
});

test('hotel-offers: Verification Provider가 연결되면 오퍼에 verified 표시 — 실패해도 미검증으로 유지 (§36)', async () => {
  const verifiers = [
    { id: 'expedia', role: 'verification', match: s => /expedia/i.test(s), status: () => 'CONNECTED',
      verify: async offer => ({ refundable: true, verifiedPrice: offer.price }) },
    { id: 'booking.com', role: 'verification', match: s => /booking/i.test(s), status: () => 'CONNECTED',
      verify: async () => { throw new Error('down'); } }
  ];
  const result = await runSearch({ env: { HOTEL_METASEARCH_API_KEY: 'k' }, fetchImpl: fetchOK, verifiers }, {
    name: 'Cap Rocat', lat: 39.4699, lng: 2.7166, checkIn: '2099-10-30', checkOut: '2099-11-01', adults: 2, rooms: 1, currency: 'KRW', gl: 'kr', hl: 'ko'
  });
  const exp = result.offers.find(o => o.seller === 'Expedia');
  assert.equal(exp.verified, true);
  assert.equal(exp.verifiedBy, 'expedia');
  const bk = result.offers.find(o => o.seller === 'Booking.com');
  assert.equal(bk.verified, false, '검증 실패는 미검증으로 유지 — 전체 흐름은 계속');
});

test('hotel-offers: safeLink — https·공인 호스트만 통과 (SSRF·스킴 주입 차단)', () => {
  const { safeLink } = _private;
  assert.equal(safeLink('https://www.expedia.com/a?b=1'), 'https://www.expedia.com/a?b=1');
  assert.equal(safeLink('http://www.expedia.com/a'), undefined);
  assert.equal(safeLink('javascript:alert(1)'), undefined);
  assert.equal(safeLink('https://127.0.0.1/x'), undefined);
  assert.equal(safeLink('https://192.168.0.10/x'), undefined);
  assert.equal(safeLink('https://internal/x'), undefined);
});

test('validRequest — 지난 체크인은 upstream을 호출하지 않고 거부한다', () => {
  const V = _private.validRequest;
  const day = (d) => new Date(Date.now() + d * 86400000).toISOString().slice(0, 10);
  const base = { name: 'Cap Rocat', adults: 2, currency: 'KRW' };
  // 지난 날짜: 시세 소스가 조회할 수 없어 PROVIDER_ERROR로 뭉뚱그려지던 케이스
  assert.equal(V({ ...base, checkIn: day(-10), checkOut: day(-8) }).past, true);
  assert.equal(V({ ...base, checkIn: day(-5), checkOut: day(3) }).past, true, '투숙 중(체크인만 과거)도 거부');
  // 오늘·미래는 정상 통과 (시간대 차를 감안해 하루 여유)
  assert.equal(V({ ...base, checkIn: day(1), checkOut: day(3) }).past, undefined);
  assert.equal(V({ ...base, checkIn: day(30), checkOut: day(32) }).past, undefined);
});

test('분류되지 않은 upstream 오류는 원인 문구를 함께 돌려준다(키 패턴은 마스킹)', async () => {
  const day = (d) => new Date(Date.now() + d * 86400000).toISOString().slice(0, 10);
  // SerpApi는 일부 오류를 HTTP 200 + 본문 error 로 준다. 분류에 실패하면 PROVIDER_ERROR가 되는데,
  // 지금까지는 원인을 알 수 없어 "계속 실패"의 정체를 못 잡았다.
  const handler = createHandler({
    env: { HOTEL_METASEARCH_API_KEY: 'k' },
    fetchImpl: async () => ({ ok: true, status: 200,
      text: async () => JSON.stringify({ error: 'Something odd happened deadbeefdeadbeefdeadbeefdeadbeef99' }) })
  });
  const res = response();
  await handler({ method: 'POST', headers: {}, socket: {},
    body: JSON.stringify({ name: 'X', checkIn: day(5), checkOut: day(7), adults: 2, currency: 'KRW' }) }, res);

  assert.equal(res.statusCode, 502);
  const body = JSON.parse(res.body);
  assert.equal(body.error, 'PROVIDER_ERROR');
  assert.match(body.detail, /Something odd happened/, '원인 문구가 전달된다');
  assert.ok(!/deadbeefdeadbeef/.test(body.detail), '키처럼 보이는 긴 hex는 마스킹');
});

test('validRequest — 거부 사유를 구분해 돌려준다(원인 없는 invalid_request 방지)', () => {
  const V = _private.validRequest;
  const day = (d) => new Date(Date.now() + d * 86400000).toISOString().slice(0, 10);
  const ok = { name: 'X', checkIn: day(5), checkOut: day(7), adults: 2, currency: 'KRW' };
  assert.equal(V({ ...ok, name: '' }).invalid, 'INVALID_NAME');
  assert.equal(V({ ...ok, checkIn: '2026/10/30' }).invalid, 'INVALID_DATES');
  assert.equal(V({ ...ok, checkOut: ok.checkIn }).invalid, 'INVALID_DATE_ORDER', '같은 날은 거부');
  assert.equal(V({ ...ok, checkIn: day(7), checkOut: day(5) }).invalid, 'INVALID_DATE_ORDER', '역순도 거부');
  assert.equal(V(ok).invalid, undefined, '정상 요청은 통과');
});

test('무효해진 캐시 토큰(HTTP 400)은 이름으로 다시 찾아 회복한다', async () => {
  const day = (d) => new Date(Date.now() + d * 86400000).toISOString().slice(0, 10);
  const calls = [];
  // 캐시된 property_token은 시간이 지나거나 조건이 바뀌면 무효가 되고 upstream이 400을 준다.
  // 그대로 두면 그 예약은 영영 실패하므로 서버가 토큰을 버리고 재검색해야 한다.
  const handler = createHandler({
    env: { HOTEL_METASEARCH_API_KEY: 'k' },
    fetchImpl: async (url) => {
      calls.push(url);
      if (url.includes('property_token=STALE')) return { ok: false, status: 400, text: async () => '{}' };
      if (url.includes('property_token=')) return { ok: true, status: 200, text: async () => JSON.stringify({
        name: 'Cap Rocat', prices: [{ source: 'Expedia', rate_per_night: { extracted_lowest: 300 } }] }) };
      return { ok: true, status: 200, text: async () => JSON.stringify({
        properties: [{ name: 'Cap Rocat', property_token: 'FRESH', gps_coordinates: { latitude: 39.4699, longitude: 2.7166 } }] }) };
    }
  });
  const res = response();
  await handler({ method: 'POST', headers: {}, socket: {},
    body: JSON.stringify({ name: 'Cap Rocat', lat: 39.4699, lng: 2.7166, ptoken: 'STALE',
      checkIn: day(5), checkOut: day(7), adults: 2, currency: 'KRW' }) }, res);

  assert.equal(res.statusCode, 200, '무효 토큰이어도 회복해 성공한다');
  const body = JSON.parse(res.body);
  assert.equal(body.status, 'OK');
  assert.equal(body.property.token, 'FRESH', '새 토큰으로 갱신되어 다음 조회부터 정상');
  assert.equal(calls.length, 3, '실패한 상세 → 재검색 → 새 상세');
  assert.ok(calls[1].includes('q='), '두 번째는 이름 검색');
});

// rate limit 키 — NAS(Funnel → Next)에서는 `x-vercel-forwarded-for`를 아무나 써 보낼 수 있다(kakao 프록시와 같은 규칙)
test('hotel-offers: Vercel 밖에서는 전달 헤더를 바꿔도 같은 사람으로 센다', async () => {
  const handler = createHandler({ env: {} });
  let last;
  for (let i = 0; i < 11; i++) {
    last = await invoke(handler, { headers: { 'x-vercel-forwarded-for': `v-${Math.random()}`, 'x-forwarded-for': `f-${Math.random()}` }, socket: { remoteAddress: '203.0.113.7' } });
  }
  assert.equal(last.status, 429);
  assert.equal(last.json.error, 'RATE_LIMIT');
});

test('hotel-offers: Vercel 위에서는 엣지가 붙인 주소로 사람을 가른다', async () => {
  const handler = createHandler({ env: { VERCEL: '1' } });
  const from = ip => ({ headers: { 'x-vercel-forwarded-for': ip }, socket: { remoteAddress: '10.0.0.1' } });
  let last;
  for (let i = 0; i < 11; i++) last = await invoke(handler, from('198.51.100.1'));
  assert.equal(last.status, 429);
  assert.notEqual((await invoke(handler, from('198.51.100.2'))).status, 429);
});

test('hotel-offers: Vercel 엣지 헤더가 보이는데 VERCEL이 없으면 한 번 경고하고, 키는 여전히 소켓 주소다', async (t) => {
  const warned = [];
  t.mock.method(console, 'warn', (...args) => { warned.push(args.join(' ')); });
  const handler = createHandler({ env: {} });
  const edge = ip => ({ headers: { 'x-vercel-id': 'icn1::abc', 'x-vercel-forwarded-for': ip }, socket: { remoteAddress: '169.254.100.6' } });
  let last;
  for (let i = 0; i < 11; i++) last = await invoke(handler, edge(`198.51.100.${i}`));
  assert.equal(warned.length, 1, '인스턴스마다 한 번');
  assert.match(warned[0], /VERCEL/);
  assert.equal(last.status, 429, '헤더는 여전히 키가 아니다');
});

test('hotel-offers: 창이 지난 버킷은 지우고 표는 상한을 넘지 않는다', async () => {
  let clock = 0;
  const handler = createHandler({ env: {}, now: () => clock });
  for (let i = 0; i < 20; i++) await invoke(handler, { socket: { remoteAddress: `old-${i}` } });
  assert.equal(_private.buckets.size, 20);
  clock = 60_000;
  await invoke(handler, { socket: { remoteAddress: 'new' } });
  assert.equal(_private.buckets.size, 1);
  for (let i = 0; i <= _private.RATE_MAX_KEYS; i++) await invoke(handler, { socket: { remoteAddress: `flood-${i}` } });
  assert.ok(_private.buckets.size <= _private.RATE_MAX_KEYS);
});

test('hotel-offers: 하루 전체 상한 — 주소를 바꿔 가며 보내도 유료 조회는 상한에서 멈추고, 날이 바뀌면 다시 센다', async () => {
  let calls = 0, clock = Date.parse('2026-12-28T10:00:00Z');
  const handler = createHandler({ env: { HOTEL_METASEARCH_API_KEY: 'k', HOTEL_OFFERS_DAILY_BUDGET: '2' }, now: () => clock,
    fetchImpl: async url => { calls += 1; return fetchOK(url); } });
  const from = ip => invoke(handler, { socket: { remoteAddress: ip } });
  assert.equal((await from('198.51.100.1')).status, 200);
  assert.equal((await from('198.51.100.2')).status, 200);
  const before = calls;
  const over = await from('198.51.100.3');
  assert.equal(over.status, 429);
  assert.deepEqual(over.json, { error: 'RATE_LIMIT', detail: 'daily_budget' });
  assert.equal(calls, before, '상한을 넘으면 upstream을 부르지 않는다');
  // 잘못된 요청은 예산을 쓰지 않는다
  assert.equal((await invoke(handler, { body: { ...BODY, name: undefined }, socket: { remoteAddress: '198.51.100.4' } })).status, 400);
  clock = Date.parse('2026-12-29T00:00:01Z');
  assert.equal((await from('198.51.100.5')).status, 200, '다음 날(UTC)에는 다시 받는다');
});

test('hotel-offers: upstream 오류 문구는 공백만 정리한다 — 글자 s를 지워 분류가 빗나가지 않게', async () => {
  const handler = createHandler({ env: { HOTEL_METASEARCH_API_KEY: 'k' },
    fetchImpl: async () => ({ ok: false, status: 400, text: async () => JSON.stringify({ error: "Google Hotels hasn't  returned any\nresults for this query." }) }) });
  const out = await invoke(handler);
  assert.match(out.json.detail, /Google Hotels hasn't returned any results for this query\./);
  assert.equal(out.json.error, 'PROPERTY_NOT_FOUND');
});
