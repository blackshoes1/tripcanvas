// 사진 기록 — EXIF 읽기 · 찍은 곳 묶기 · 일정 초안 (photo.js)
const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../photo.js');
const INTAKE = require('../intake.js');
const F = require('./photo-fixture.js');

const near = (a, b, eps = 1e-4) => assert.ok(Math.abs(a - b) < eps, `${a} ≈ ${b}`);

// ── EXIF ──────────────────────────────────────────────────────────

test('JPEG: 찍은 시각·위치·시간대를 읽는다 (리틀 엔디언)', () => {
  const info = P.readExif(F.jpeg({ lat: 33.4586, lng: 126.9425, original: '2026:10:25 10:12:30', offset: '+09:00' }));
  near(info.lat, 33.4586); near(info.lng, 126.9425);
  assert.equal(info.takenAt, '2026-10-25T10:12:30');
  assert.equal(info.offsetMin, 540);
});

test('JPEG: 빅 엔디언과 남반구·서반구', () => {
  const info = P.readExif(F.jpeg({ le: false, lat: -33.8568, lng: -70.6483, original: '2026:01:02 23:59:59', offset: '-03:00' }));
  near(info.lat, -33.8568); near(info.lng, -70.6483);
  assert.equal(info.takenAt, '2026-01-02T23:59:59');
  assert.equal(info.offsetMin, -180);
});

test('JPEG: JFIF 조각(APP0) 뒤에 있는 EXIF도 읽는다', () => {
  const info = P.readExif(F.jpeg({ app0: true, lat: 37.3772, lng: -5.9869, original: '2026:10:26 09:00:00' }));
  near(info.lat, 37.3772); near(info.lng, -5.9869);
  assert.equal(info.offsetMin, null, '시간대가 안 적혀 있으면 지어내지 않는다');
});

test('위치가 없는 사진에 위치를 지어내지 않는다', () => {
  const info = P.readExif(F.jpeg({ original: '2026:10:25 10:12:30' }));
  assert.deepEqual(info, { lat: null, lng: null, takenAt: '2026-10-25T10:12:30', offsetMin: null });
});

test('반구 표기가 빠진 좌표·(0,0)은 위치가 아니다', () => {
  const noRef = P.readExif(F.jpeg({ lat: 33.45, lng: 126.94, noRef: true, original: '2026:10:25 10:00:00' }));
  assert.equal(noRef.lat, null); assert.equal(noRef.lng, null);
  const zero = P.readExif(F.jpeg({ lat: 0, lng: 0, original: '2026:10:25 10:00:00' }));
  assert.equal(zero.lat, null); assert.equal(zero.lng, null);
});

test('시각은 찍은 시각만 — 고친 시각(DateTime)은 쓰지 않고, 디지털로 옮긴 시각은 대신 쓴다', () => {
  const modifiedOnly = P.readExif(F.jpeg({ lat: 33.45, lng: 126.94, modified: '2026:11:01 08:00:00' }));
  assert.equal(modifiedOnly.takenAt, null);
  near(modifiedOnly.lat, 33.45);
  const digitized = P.readExif(F.jpeg({ lat: 33.45, lng: 126.94, digitized: '2026:10:25 11:00:00', modified: '2026:11:01 08:00:00' }));
  assert.equal(digitized.takenAt, '2026-10-25T11:00:00');
});

test('비워 둔 시각·달력에 없는 날은 시각 없음이다', () => {
  for (const bad of ['0000:00:00 00:00:00', '2026:02:30 10:00:00', '2026:13:01 10:00:00', '2026:10:25 25:00:00', '    :  :     :  :  ']) {
    assert.equal(P.parseExifDate(bad), null, bad);
  }
  assert.equal(P.parseExifDate('2026:10:25 10:12'), '2026-10-25T10:12:00');
  assert.equal(P.parseOffset('+0530'), 330);
  assert.equal(P.parseOffset('+25:00'), null);
});

test('HEIC: 항목 목록에서 Exif를 찾아 자리표로 읽는다', () => {
  const info = P.readExif(F.heic({ lat: 35.0116, lng: 135.7681, original: '2026:04:03 15:30:00', offset: '+09:00' }));
  near(info.lat, 35.0116); near(info.lng, 135.7681);
  assert.equal(info.takenAt, '2026-04-03T15:30:00');
  assert.equal(info.offsetMin, 540);
});

test('HEIC: 새 판(infe v3 · iloc v2)과 다른 항목이 섞여 있어도 읽는다', () => {
  const info = P.readExif(F.heic({ modern: true, le: false, lat: 48.8584, lng: 2.2945, original: '2026:05:01 12:00:00' }));
  near(info.lat, 48.8584); near(info.lng, 2.2945);
  assert.equal(info.takenAt, '2026-05-01T12:00:00');
});

test('TIFF 그대로와 Node Buffer·ArrayBuffer·잘린 조각을 모두 받는다', () => {
  const tiff = F.tiff({ lat: 33.45, lng: 126.94, original: '2026:10:25 10:00:00' });
  near(P.readExif(tiff).lat, 33.45);
  near(P.readExif(Buffer.from(tiff)).lat, 33.45);
  const padded = new Uint8Array(tiff.length + 7); padded.set(tiff, 7);   // 다른 버퍼의 한 구간(byteOffset≠0)
  near(P.readExif(padded.subarray(7)).lat, 33.45);
  near(P.readExif(tiff.buffer.slice(tiff.byteOffset, tiff.byteOffset + tiff.length)).lat, 33.45);
});

test('EXIF가 없거나 깨진 파일은 던지지 않고 null이다', () => {
  assert.equal(P.readExif(new Uint8Array([0xFF, 0xD8, 0xFF, 0xDA, 0, 2, 0xFF, 0xD9, 0, 0, 0, 0])), null);
  assert.equal(P.readExif(new Uint8Array(4)), null);
  assert.equal(P.readExif(null), null);
  assert.equal(P.readExif('사진'), null);
  assert.equal(P.readExif(new TextEncoder().encode('PNG가 아닌 아무 글자나 길게 적은 것')), null);
  const good = F.jpeg({ lat: 33.45, lng: 126.94, original: '2026:10:25 10:00:00', offset: '+09:00' });
  for (let cut = 0; cut < good.length; cut += 3) assert.doesNotThrow(() => P.readExif(good.subarray(0, cut)));
  const heic = F.heic({ lat: 33.45, lng: 126.94, original: '2026:10:25 10:00:00' });
  for (let cut = 0; cut < heic.length; cut += 3) assert.doesNotThrow(() => P.readExif(heic.subarray(0, cut)));
});

test('뒤섞인 바이트에도 멈추거나 던지지 않는다', () => {
  let seed = 20261113;
  const rnd = () => { seed = (seed * 1103515245 + 12345) >>> 0; return seed; };
  for (const base of [F.jpeg({ lat: 33.45, lng: 126.94, original: '2026:10:25 10:00:00' }), F.heic({ modern: true, lat: 33.45, lng: 126.94, original: '2026:10:25 10:00:00' })]) {
    for (let round = 0; round < 400; round++) {
      const copy = Uint8Array.from(base);
      for (let k = 0; k < 6; k++) copy[rnd() % copy.length] = rnd() & 255;
      const out = P.readExif(copy);
      if (out && out.lat != null) assert.ok(Math.abs(out.lat) <= 90 && Math.abs(out.lng) <= 180);
    }
  }
});

test('앞부분만 읽어도 되는 것은 JPEG뿐이다', () => {
  assert.equal(P.headOnly('IMG_0001.JPG', ''), true);
  assert.equal(P.headOnly('a', 'image/jpeg'), true);
  assert.equal(P.headOnly('IMG_0001.HEIC', 'image/heic'), false);
  assert.equal(P.headOnly('a.png', 'image/png'), false);
});

// ── 기록 한 점 ────────────────────────────────────────────────────

const pt = (id, takenAt, lat, lng, over = {}) => ({ id, name: `${id}.jpg`, lat, lng, takenAt, offsetMin: null, thumb: '', ...over });

test('같은 사진은 같은 이름표, 다른 사진은 다른 이름표', () => {
  const a = { name: 'IMG_1.jpg', size: 1000, takenAt: '2026-10-25T10:00:00', lat: 33.45, lng: 126.94 };
  assert.equal(P.pointId(a), P.pointId({ ...a }));
  assert.notEqual(P.pointId(a), P.pointId({ ...a, size: 1001 }));
  assert.notEqual(P.pointId(a), P.pointId({ ...a, takenAt: '2026-10-25T10:00:01' }));
  assert.match(P.pointId(a), /^[a-z0-9]{1,24}$/);
});

test('저장소에서 꺼낸 점은 아는 값만 남긴다', () => {
  const ok = P.normalizePoint({ id: 'pabc1', name: 'x.jpg', lat: '33.45', lng: 126.94, takenAt: '2026-10-25T10:00:00', offsetMin: 540, thumb: 'data:image/jpeg;base64,AAAA', extra: 1 });
  assert.deepEqual(ok, { id: 'pabc1', name: 'x.jpg', lat: 33.45, lng: 126.94, takenAt: '2026-10-25T10:00:00', offsetMin: 540, thumb: 'data:image/jpeg;base64,AAAA' });
  assert.equal(P.normalizePoint({ id: 'p1', lat: 91, lng: 0 }), null);
  assert.equal(P.normalizePoint({ id: 'p1', lat: 0, lng: 0 }), null);
  assert.equal(P.normalizePoint({ id: 'p1', lat: null, lng: 126 }), null);
  assert.equal(P.normalizePoint({ id: '<img>', lat: 33, lng: 126 }), null);
  assert.equal(P.normalizePoint(null), null);
  for (const thumb of ['javascript:alert(1)', 'data:image/svg+xml;base64,AAAA', 'data:image/jpeg;base64,AA"onerror="x', 'https://example.com/a.jpg']) {
    assert.equal(P.normalizePoint({ id: 'p1', lat: 33, lng: 126, thumb }).thumb, '', thumb);
  }
  assert.equal(P.normalizePoint({ id: 'p1', lat: 33, lng: 126, takenAt: '2026-02-30T10:00:00' }).takenAt, null);
});

// ── 찍은 곳 묶기 ──────────────────────────────────────────────────

const A = [33.4586, 126.9425], B = [33.4996, 126.5312], C = [33.2541, 126.5600];

test('이어 찍은 사진은 한 곳, 떠났다 돌아오면 다른 곳이다', () => {
  const trail = P.buildTrail([
    pt('p5', '2026-10-25T18:00:00', A[0], A[1]),
    pt('p1', '2026-10-25T09:00:00', A[0], A[1]),
    pt('p2', '2026-10-25T09:20:00', A[0] + 0.0004, A[1]),   // 약 44m
    pt('p3', '2026-10-25T12:00:00', B[0], B[1]),
    pt('p4', '2026-10-25T12:30:00', B[0], B[1] + 0.0003)
  ]);
  assert.equal(trail.days.length, 1);
  const stops = trail.days[0].stops;
  assert.deepEqual(stops.map(s => s.ids), [['p1', 'p2'], ['p3', 'p4'], ['p5']]);
  assert.deepEqual(stops.map(s => [s.fromMin, s.toMin]), [[540, 560], [720, 750], [1080, 1080]]);
  near(stops[0].lat, A[0] + 0.0002, 1e-6);   // 한 곳의 자리는 사진들의 가운데
  assert.equal(trail.days[0].photos, 5);
  assert.ok(trail.days[0].km > 70 && trail.days[0].km < 80, `A→B→A 약 76km: ${trail.days[0].km}`);
});

test('날이 바뀌면 같은 자리여도 새로 시작하고, 날마다 따로 잇는다', () => {
  const trail = P.buildTrail([
    pt('p1', '2026-10-25T23:50:00', A[0], A[1]),
    pt('p2', '2026-10-26T00:10:00', A[0], A[1]),
    pt('p3', '2026-10-26T10:00:00', C[0], C[1])
  ]);
  assert.deepEqual(trail.days.map(d => [d.date, d.stops.length]), [['2026-10-25', 1], ['2026-10-26', 2]]);
  assert.equal(trail.days[0].km, 0);
});

test('시각 없는 사진은 선에 넣지 않고 따로 준다', () => {
  const trail = P.buildTrail([pt('p1', null, A[0], A[1]), pt('p2', '2026-10-25T09:00:00', B[0], B[1]), pt('p3', null, C[0], C[1])]);
  assert.equal(trail.days.length, 1);
  assert.deepEqual(trail.undated.map(s => s.id), ['p1', 'p3']);
  assert.equal(trail.photos, 3);
  assert.equal(P.timeSpanLabel(trail.undated[0]), '');
});

test('묶음은 넣은 순서와 무관하게 같다', () => {
  const pts = [pt('p1', '2026-10-25T09:00:00', A[0], A[1]), pt('p2', '2026-10-25T09:00:00', B[0], B[1]), pt('p3', '2026-10-25T11:00:00', C[0], C[1])];
  assert.deepEqual(P.buildTrail(pts), P.buildTrail(pts.slice().reverse()));
});

test('N일차는 그 날짜에 찍은 것만, 시작일이 없으면 전부 보인다', () => {
  const trail = P.buildTrail([
    pt('p1', '2026-10-24T09:00:00', A[0], A[1]),
    pt('p2', '2026-10-25T09:00:00', B[0], B[1]),
    pt('p3', '2026-10-26T09:00:00', C[0], C[1]),
    pt('p4', null, C[0], C[1])
  ]);
  const scope = { start: '2026-10-25', dayCount: 2 };
  assert.equal(P.trailInScope(trail, { ...scope, activeDay: 0 }).days.length, 3);
  assert.equal(P.trailInScope(trail, { ...scope, activeDay: 0 }).undated.length, 1);
  assert.deepEqual(P.trailInScope(trail, { ...scope, activeDay: 2 }).days.map(d => d.date), ['2026-10-26']);
  assert.equal(P.trailInScope(trail, { ...scope, activeDay: 2 }).undated.length, 0);
  assert.equal(P.trailInScope(trail, { start: '', dayCount: 2, activeDay: 1 }).days.length, 3);
  assert.equal(P.dayIndexOf('2026-10-24', '2026-10-25', 2), -1);
  assert.equal(P.dayIndexOf('2026-10-26', '2026-10-25', 2), 1);
  assert.equal(P.dayIndexOf('2026-10-27', '2026-10-25', 2), -1);
  const sum = P.trailSummary(trail, scope.start, scope.dayCount);
  assert.deepEqual(sum.rows.map(r => r.dayIndex), [-1, 0, 1]);
  assert.equal(sum.outside, 1); assert.equal(sum.undated, 1); assert.equal(sum.photos, 4); assert.equal(sum.stops, 3);
  assert.equal(P.trailSummary(trail, '', 0).outside, 0, '시작일이 없으면 기간 밖이라고 말하지 않는다');
});

// ── 일정 초안 ─────────────────────────────────────────────────────

test('초안은 붙여넣기 미리보기가 쓰는 모양이고 이름·시각을 지어내지 않는다', () => {
  const trail = P.buildTrail([
    pt('p1', '2026-10-25T09:00:00', A[0], A[1]),
    pt('p2', '2026-10-25T09:42:00', A[0], A[1]),
    pt('p3', '2026-10-25T12:00:00', B[0], B[1]),
    pt('p4', '2026-10-27T10:00:00', C[0], C[1]),
    pt('p5', null, C[0], C[1])
  ]);
  const draft = P.buildDraft(trail);
  assert.equal(draft.source, 'PHOTO');
  assert.equal(draft.start, '2026-10-25');
  assert.equal(draft.skipped, 1);
  assert.deepEqual(draft.days.map(d => d.date), ['2026-10-25', '2026-10-27']);
  const [first, second] = draft.days[0].items;
  assert.equal(first.name, '사진 찍은 곳 1');
  assert.equal(first.kind, 'PLACE');
  assert.equal(first.at, null, '찍은 시각을 도착 고정으로 넣지 않는다');
  assert.equal(first.timeLabel, '09:00');
  assert.equal(first.stayMin, 40, '42분 → 5분 단위');
  assert.equal(first.desc, '사진 2장 · 09:00–09:42');
  assert.equal(second.stayMin, null, '한 장뿐이면 머문 시간을 말하지 않는다');
  assert.equal(second.desc, '사진 1장 · 12:00');
  assert.equal(draft.days[1].items[0].name, '사진 찍은 곳 3');
  near(first.lat, A[0]); near(first.lng, A[1]);
  // 붙여넣기와 같은 규칙으로 건너뛴 날을 알아본다
  const lay = INTAKE.dayLayout(draft.days, true);
  assert.deepEqual(lay.at, [0, 2]); assert.equal(lay.total, 3);
  assert.equal(INTAKE.suggestTripName(draft), '', '사진에는 여행 이름이 없다');
});

test('사진이 없으면 빈 초안이다', () => {
  const draft = P.buildDraft(P.buildTrail([]));
  assert.deepEqual(draft.days, []);
  assert.equal(draft.start, null);
});
