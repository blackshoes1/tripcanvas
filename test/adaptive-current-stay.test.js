'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const lib = require('../lib.js');
const adapt = require('../adaptive.js');

function state(nowMin, opts = {}, changes = {}) {
  const trip = { id: 'stay', start: '2026-10-31', days: [{ startAt: '09:00', spots: [
    { name: '카페', at: '09:00', stayMin: 60, lat: 40.4, lng: -3.7, ...changes },
    { name: '예약', bookAt: '15:00', stayMin: 60, lat: 40.5, lng: -3.7 }
  ] }] };
  return adapt.buildTripState(trip, { todayISO: '2026-10-31', nowMin,
    timeline: lib.computeTimeline(trip.days[0], { legMin: () => 30 }), ...opts });
}

test('예정 종료 뒤의 실제 머무름은 현재 장소로만 남고 다음 일정을 붙잡지 않는다', () => {
  const s = state(660, { arrivedActivityId: 'd0s0' });
  assert.equal(s.currentStay?.id, 'd0s0');
  assert.equal(s.arrivedActivityId, null);
  assert.equal(s.nextItem.id, 'd0s1');
  const focus = adapt.buildNowFocus(s, { legMin: () => 30 });
  assert.equal(focus.kind, 'CURRENT_STAY');
  assert.equal(focus.next.id, 'd0s1');
  assert.equal(focus.departure.leaveMin, 855); // 15:00 − 이동30 − 식당 준비15
  assert.equal(focus.switchMin, 843); // 출발 준비12분 전
});

test('현재 일정이 진행 중이어도 다음 장소의 이동과 준비 여유로 전환한다', () => {
  const s = state(843, { arrivedActivityId: 'd0s0' }, { stayMin: 360 });
  assert.equal(s.nextItem.id, 'd0s0', '기존 현재 일정 선택은 바꾸지 않는다');
  const focus = adapt.buildNowFocus(s, { legMin: () => 30 });
  assert.equal(focus.kind, 'DEPARTURE');
  assert.equal(focus.currentStay.id, 'd0s0');
  assert.equal(focus.next.id, 'd0s1');
});

test('실제 근거가 없으면 지난 장소를 추정하지 않고 중립적인 여유 시간으로 둔다', () => {
  const s = state(660);
  const focus = adapt.buildNowFocus(s, { legMin: () => 30 });
  assert.equal(focus.kind, 'FREE_TIME');
  assert.equal(focus.currentStay, null);
  assert.equal(focus.next.id, 'd0s1');
  assert.equal(adapt.buildNowFocus(state(600, {}, { stayMin: 120 }), { legMin: () => 30 }).kind, 'SCHEDULE');
});

test('밖으로 나온 실제 위치·종결 상태·다른 날은 현재 머무름을 되살리지 않는다', () => {
  assert.equal(state(660, { arrivedActivityId: 'd0s0', currentLocation: { lat: 41, lng: -3.7 } }).currentStay, null);
  for (const status of ['COMPLETED', 'SKIPPED', 'CANCELLED']) {
    assert.equal(state(660, { arrivedActivityId: 'd0s0' }, { status }).currentStay, null);
  }
  assert.equal(state(660, { arrivedActivityId: 'd0s0', todayISO: '2026-11-01' }).currentStay, null);
});

test('마지막 일정이 끝나면 과거 머무름 증거가 있어도 표시를 부활시키지 않는다', () => {
  const s = state(960, { arrivedActivityId: 'd0s0' });
  assert.equal(s.nextItem, null);
  assert.equal(adapt.buildNowFocus(s, { legMin: () => 30 }), null);
});

test('추정 시각만 있는 다음 장소는 출발 표시로 전환해도 늦음 경고를 만들지 않는다', () => {
  const s = state(660, { arrivedActivityId: 'd0s0' });
  const next = s.items[1];
  next.fixedAt = null; next.eta = 680; next.depart = 680; next.end = 740;
  const focus = adapt.buildNowFocus(s, { legMin: () => 30 });
  assert.equal(focus.kind, 'DEPARTURE');
  assert.equal(focus.departure.lateByMin, 0);
  assert.equal(focus.departure.stage, 'UPCOMING');
  assert.doesNotMatch(focus.departure.text, /늦|지연/);
  assert.match(focus.departure.text, /도착/);
});

// 2026-12-28 검토: 마지막 장소로 숙소를 넣은 날 아침에 그 숙소에서 열면 '숙소에 머무는 중 · 다음 없음'이 되고
// 그 사이 일정이 다음·출발 안내·일정 조정에서 통째로 빠졌다. 있는 곳이 뒤 일정의 자리여도, 아직 시작하지 않은
// 앞 일정이 남아 있으면 그곳에 '도착한' 것이 아니다.
function hotelDay(nowMin, opts = {}) {
  const hotel = { lat: 40.4, lng: -3.7 };
  const trip = { id: 'hotel', start: '2026-10-31', days: [{ startAt: '09:00', spots: [
    { name: '미술관', at: '10:00', stayMin: 90, lat: 40.45, lng: -3.7 },
    { name: '점심', bookAt: '13:00', stayMin: 60, lat: 40.5, lng: -3.7 },
    { name: '호텔', at: '20:00', stayMin: 0, stay: true, cat: 'hotel', ...hotel }
  ] }] };
  return adapt.buildTripState(trip, { todayISO: '2026-10-31', nowMin,
    timeline: lib.computeTimeline(trip.days[0], { legMin: () => 30 }), ...opts });
}

test('아침에 숙소(그날 마지막 장소와 같은 자리)에 있어도 앞 일정을 건너뛰지 않는다', () => {
  for (const opts of [{ currentLocation: { lat: 40.4, lng: -3.7 } }, { arrivedActivityId: 'd0s2' }]) {
    const s = hotelDay(480, opts);
    assert.equal(s.currentStay, null);
    assert.equal(s.arrivedActivityId, null);
    assert.equal(s.nextItem.id, 'd0s0', '다음은 여전히 첫 일정이다');
    const replan = adapt.generateReplan(s, { legMin: () => 30 });
    assert.deepEqual(replan.before.length, 3, '일정 조정이 남은 세 곳을 모두 본다');
  }
});

test('늦장을 부려 예약에 늦게 되면 숙소에 있어도 늦음을 말한다', () => {
  // 12:50 — 미술관은 시각상 지났고 점심 13:00 예약까지 이동 30분이 남았다
  const s = hotelDay(770, { currentLocation: { lat: 40.4, lng: -3.7 } });
  assert.equal(s.arrivedActivityId, null);
  assert.equal(s.nextItem.id, 'd0s1');
  assert.ok(adapt.generateReplan(s, { legMin: () => 30 }).lateBy > 0);
});

test('앞 일정이 이미 시작된 뒤 다음 장소에 일찍 닿은 것은 그대로 도착이다', () => {
  // 10:30 — 미술관(10:00~11:30)이 진행 중인 시각에 이미 점심 자리에 있다
  const s = hotelDay(630, { currentLocation: { lat: 40.5, lng: -3.7 } });
  assert.equal(s.currentStay?.id, 'd0s1');
  assert.equal(s.arrivedActivityId, 'd0s1');
  // 저녁에 숙소에 돌아온 것도 도착이다(앞 일정이 모두 시작 시각을 지났다)
  const night = hotelDay(1190, { currentLocation: { lat: 40.4, lng: -3.7 } });
  assert.equal(night.currentStay?.id, 'd0s2');
});
