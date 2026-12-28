// /api/v1 계약 테스트 — Supabase 없이 가짜 Gateway로 라우트 경계를 그대로 통과시킨다.
// 검증 대상은 "iOS가 이 응답만 보고 오늘 무엇을 할지 알 수 있는가"와 "두 기기가 부딪혀도 조용히 덮어쓰지 않는가"다.
import lib from '@legacy/lib.js';
import { beforeEach, describe, expect, it } from 'vitest';

import type {
  BookingListResponse, DayPlanResponse, DeviceRegistration, ImportCommitResponse, ImportPreviewResponse,
  MemoryCreateResponse, MemoryListResponse, MutationResponse, TodayResponse, TravelStateResponse,
  TripListResponse, TripRoutesResponse
} from '../domain/contract';
import type { MemoryRow } from '../domain/intakeView';
import type { PriceObservation } from '../domain/bookingsView';
import type { Gateway, TripRow } from './handlers';
import { createHandlers, LEG_WAIT_MS, resolveClock } from './handlers';
import type { TripDoc } from '../domain/todayView';

const TOKEN = 'test-token';
const NOW = new Date('2026-09-01T04:00:00Z');   // Asia/Seoul 13:00
const auth = (init: RequestInit = {}) => ({
  ...init,
  headers: { authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json', ...(init.headers ?? {}) }
});
const P = (lat: number) => ({ lat, lng: -3.7 });

function tripDoc(): TripDoc {
  return {
    id: 'trip-1', name: '마드리드', start: '2026-09-01', timeZone: 'Asia/Seoul',
    days: [
      {
        title: '도착', mode: 'car', startAt: '09:00', spots: [
          { name: '숙소', city: '마드리드', stay: true, stayMin: 0, ...P(40.40) },
          { name: '저녁 예약', city: '마드리드', bookAt: '19:00', stayMin: 90, ...P(40.41) }
        ]
      },
      {
        title: '시내', mode: 'car', spots: [
          { name: '공원', city: '마드리드', stayMin: 90, ...P(40.405) },
          { name: '미술관', city: '마드리드', stayMin: 120, ...P(40.407) }
        ]
      }
    ]
  };
}

interface Store {
  rows: Map<string, TripRow>; dismissed: Map<string, string[]>; feedback: string[];
  observations: PriceObservation[]; sentKeys: string[]; devices: DeviceRegistration[]; memories: MemoryRow[];
}
function makeStore(): Store {
  const rows = new Map<string, TripRow>();
  rows.set('trip-1', { client_id: 'trip-1', data: tripDoc(), revision: 3, updated_at: '2026-08-31T00:00:00Z', deleted_at: null });
  return { rows, dismissed: new Map(), feedback: [], observations: [], sentKeys: [], devices: [], memories: [] };
}
function gatewayOf(store: Store): Gateway {
  return {
    async listTrips() { return [...store.rows.values()]; },
    async getTrip(id) { return store.rows.get(id) ?? null; },
    async saveTrip(id, data, expected) {
      const row = store.rows.get(id);
      if (!row) return { applied: false, conflict: true, revision: 0, data: null };
      // 진짜 게이트웨이는 sync_trip의 42501을 forbidden으로 옮긴다 — 보기 권한 행이면 같은 답을 낸다
      if (row.role === 'VIEWER') return { applied: false, conflict: false, forbidden: true, revision: row.revision, data: null };
      if (row.revision !== expected) return { applied: false, conflict: true, revision: row.revision, data: row.data };
      const revision = row.revision + 1;
      store.rows.set(id, { ...row, data, revision, updated_at: new Date().toISOString() });
      return { applied: true, conflict: false, revision, data };
    },
    async listDismissed(id, day) { return store.dismissed.get(`${id}|${day}`) ?? []; },
    async listAccepted() { return store.feedback.filter((f) => f.startsWith('ACCEPTED:')).map((f) => f.slice('ACCEPTED:'.length)); },
    async listPriceObservations() { return store.observations; },
    async savePriceObservation(_t, obs) { store.observations.push({ ...obs, observed_at: '2026-09-04T00:00:00.000Z' }); },
    async listSentNotificationKeys() { return store.sentKeys; },
    async recordNotifications(_tripId, _day, items) {
      items.forEach((n) => { if (!store.sentKeys.includes(n.dedupeKey)) store.sentKeys.push(n.dedupeKey); });
    },
    async saveDevice(registration) {
      store.devices = store.devices.filter((d) => d.deviceId !== registration.deviceId).concat(registration);
    },
    async removeDevice(deviceId) { store.devices = store.devices.filter((d) => d.deviceId !== deviceId); },
    async listMemories(_tripId, dayIndex) {
      return dayIndex == null ? store.memories : store.memories.filter((m) => m.day_index === dayIndex);
    },
    async saveMemory(_tripId, row) {
      const existing = row.client_key ? store.memories.find((m) => m.client_key === row.client_key) : undefined;
      if (existing) return { row: existing, created: false };
      const saved: MemoryRow = { id: `mem${store.memories.length + 1}`, ...row };
      store.memories.push(saved);
      return { row: saved, created: true };
    },
    async recordFeedback(id, day, key, action) {
      store.feedback.push(`${action}:${key}`);
      if (action !== 'SKIPPED') return;
      const k = `${id}|${day}`;
      const list = store.dismissed.get(k) ?? [];
      if (!list.includes(key)) store.dismissed.set(k, [...list, key]);
    }
  };
}

let store: Store;
let api: ReturnType<typeof createHandlers>;
beforeEach(() => {
  store = makeStore();
  api = createHandlers({ gatewayFor: (token) => (token === TOKEN ? gatewayOf(store) : null), now: () => NOW });
});

const todayUrl = (q = '') => `http://localhost/api/v1/trips/trip-1/today${q}`;
const getToday = async (q = ''): Promise<TodayResponse> => {
  const res = await api.today(new Request(todayUrl(q), auth()), 'trip-1');
  expect(res.status).toBe(200);
  return res.json() as Promise<TodayResponse>;
};

describe('인증', () => {
  it('토큰이 없거나 틀리면 401 — 그 외 정보를 흘리지 않는다', async () => {
    const bare = await api.today(new Request(todayUrl()), 'trip-1');
    expect(bare.status).toBe(401);
    expect(await bare.json()).toMatchObject({ error: 'UNAUTHORIZED' });
    const wrong = await api.today(new Request(todayUrl(), { headers: { authorization: 'Bearer nope' } }), 'trip-1');
    expect(wrong.status).toBe(401);
  });
});

describe('GET /trips', () => {
  it('웹에서 만든 여행이 목록에 보이고, 오늘이 며칠째인지까지 알려준다', async () => {
    const res = await api.trips(new Request('http://localhost/api/v1/trips', auth()));
    const body = (await res.json()) as TripListResponse;
    expect(body.trips).toHaveLength(1);
    expect(body.trips[0]).toMatchObject({ id: 'trip-1', name: '마드리드', dayCount: 2, revision: 3, todayIndex: 0 });
    expect(body.trips[0].cities).toContain('마드리드');
  });

  it('삭제된(tombstone) 여행은 목록에서 빠진다', async () => {
    store.rows.set('trip-1', { ...store.rows.get('trip-1')!, deleted_at: '2026-08-30T00:00:00Z' });
    const body = (await (await api.trips(new Request('http://localhost/api/v1/trips', auth()))).json()) as TripListResponse;
    expect(body.trips).toHaveLength(0);
  });
});

describe('GET /today — iOS가 이 응답 하나로 오늘을 안다', () => {
  it('현재 상태·다음 행동·제안·남은 일정·재구성을 한 번에 준다', async () => {
    const body = await getToday();
    expect(body.schemaVersion).toBe(1);
    expect(body.travelTimeSource).toBe('STRAIGHT_LINE_ESTIMATE');   // 서버엔 구간 캐시가 없다 — 추정임을 밝힌다
    expect(body.trip.id).toBe('trip-1');
    expect(body.day.index).toBe(0);
    expect(body.currentState.live).toBe(true);
    expect(body.currentState.nowMinutes).toBe(13 * 60);
    expect(body.nextAction?.title).toBe('저녁 예약');
    expect(body.nextAction?.departure?.text).toMatch(/출발/);
    expect(body.fixedCommitments.map((f) => f.title)).toContain('저녁 예약');
    expect(body.activities.map((a) => a.id)).toEqual(['d0s0', 'd0s1']);
    expect(body.activityState.status).toBe(body.nextAction?.status);
    expect(body.replan.needed).toBe(false);
    expect(body.notice, '늦지 않는 날에는 알릴 한 줄이 없다').toBeNull();
    expect(body.replan.note).toBeNull();
  });

  it('제안에는 반드시 이유가 붙는다 — "AI가 추천했습니다"로 끝내지 않는다', async () => {
    const body = await getToday();
    expect(body.suggestions.length).toBeGreaterThan(0);
    body.suggestions.forEach((s) => {
      expect(s.reasons.length).toBeGreaterThan(0);
      expect(s.id).toBeTruthy();
    });
    expect(body.suggestions.some((s) => s.action.kind === 'MOVE_TO_TODAY')).toBe(true);
  });

  it('예약 시각을 지나 있으면 지연이 아니라 "그 일정을 하는 중"이다', async () => {
    const dining = await getToday('?now=19:30');
    expect(dining.currentState.nowMinutes).toBe(19 * 60 + 30);
    expect(dining.nextAction?.status).toBe('IN_PROGRESS');
  });

  it('출발 시각을 이미 넘겼으면 지연으로 알린다', async () => {
    const row = store.rows.get('trip-1')!;
    const far = JSON.parse(JSON.stringify(row.data)) as TripDoc;
    far.days![0].spots![1] = { name: '저녁 예약', city: '마드리드', bookAt: '19:00', stayMin: 90, lat: 40.9, lng: -3.7 };
    store.rows.set('trip-1', { ...row, data: far });
    const late = await getToday('?now=18:30');
    expect(late.nextAction?.departure?.level).toBe('LATE');
    expect(late.nextAction?.status).toBe('DELAYED');
  });

  it('완료를 누르지 않은 과거 일정 때문에 멀쩡한 오후가 지연으로 보이지 않는다', async () => {
    const body = await getToday();   // 13:00 — 09:00 숙소를 아무도 완료 처리하지 않았다
    expect(body.nextAction?.title).toBe('저녁 예약');
    expect(body.nextAction?.status).toBe('UPCOMING');
  });

  it('여행 기간 밖의 날을 보면 live가 아니고 계획 기준으로 답한다', async () => {
    const planning = await getToday('?day=1&date=2026-12-25');
    expect(planning.currentState.live).toBe(false);
    expect(planning.day.index).toBe(1);
    expect(planning.trip.todayIndex).toBe(-1);
  });

  it('없는 여행은 404', async () => {
    const res = await api.today(new Request('http://localhost/api/v1/trips/nope/today', auth()), 'nope');
    expect(res.status).toBe(404);
    expect(await res.json()).toMatchObject({ error: 'TRIP_NOT_FOUND' });
  });
});

describe('함께하기 — 역할과 권한(§76: 판단은 서버가 한다)', () => {
  it('여행 목록·Today의 TripSummary에 내 역할과 인원이 실린다 (없으면 혼자 쓰는 여행: OWNER·1)', async () => {
    store.rows.set('shared', { client_id: 'shared', data: { ...tripDoc(), id: 'shared', name: '공유' }, revision: 1, updated_at: '2026-08-31T00:00:00Z', deleted_at: null, role: 'EDITOR', member_count: 3 });
    const body = (await (await api.trips(new Request('http://localhost/api/v1/trips', auth()))).json()) as TripListResponse;
    const mine = body.trips.find((t) => t.id === 'trip-1')!;
    const shared = body.trips.find((t) => t.id === 'shared')!;
    expect([mine.role, mine.memberCount]).toEqual(['OWNER', 1]);
    expect([shared.role, shared.memberCount]).toEqual(['EDITOR', 3]);
    const today = (await (await api.today(new Request('http://localhost/api/v1/trips/shared/today', auth()), 'shared')).json()) as TodayResponse;
    expect([today.trip.role, today.trip.memberCount]).toEqual(['EDITOR', 3]);
  });

  it('보기 권한(VIEWER)의 쓰기는 403 FORBIDDEN이고 문서는 그대로다 — 서버에 헛된 저장 요청을 보내지 않는다', async () => {
    const row = store.rows.get('trip-1')!;
    store.rows.set('trip-1', { ...row, role: 'VIEWER', member_count: 2 });
    const res = await api.activityAction(
      new Request('http://localhost/api/v1/trips/trip-1/activities/d0s0/complete', auth({ method: 'POST', body: JSON.stringify({ expectedRevision: 3 }) })),
      'trip-1', 'd0s0', 'complete');
    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({ error: 'FORBIDDEN' });
    expect(store.rows.get('trip-1')!.revision).toBe(3);
    expect(store.rows.get('trip-1')!.data.days![0].spots![0].status).toBeUndefined();
    // 읽기는 된다 — 보기 권한도 Today를 본다
    const today = await api.today(new Request('http://localhost/api/v1/trips/trip-1/today', auth()), 'trip-1');
    expect(today.status).toBe(200);
  });

  it('역할 정보 없이도 게이트웨이가 forbidden을 돌려주면 403이다 (RLS가 마지막 경계)', async () => {
    const row = store.rows.get('trip-1')!;
    // 역할은 모르지만(구버전 목록) sync_trip이 42501 → 게이트웨이 forbidden
    const gw = gatewayOf(store);
    const forbiddenGw: Gateway = { ...gw, async saveTrip(id, data, expected) { return { applied: false, conflict: false, forbidden: true, revision: expected, data: null }; } };
    const local = createHandlers({ gatewayFor: () => forbiddenGw, now: () => NOW });
    const res = await local.activityAction(
      new Request('http://localhost/api/v1/trips/trip-1/activities/d0s0/complete', auth({ method: 'POST', body: JSON.stringify({ expectedRevision: row.revision }) })),
      'trip-1', 'd0s0', 'complete');
    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({ error: 'FORBIDDEN' });
  });
});

describe('Activity 완료 / 건너뛰기', () => {
  it('미정인 선택지의 완료 요청은 저장 없이 400과 선택 안내를 반환한다', async () => {
    const row = store.rows.get('trip-1')!;
    const doc = structuredClone(row.data);
    doc.days![0].spots![0].choice = { version: 1, state: 'PENDING', alternative: { name: '다른 곳' } };
    store.rows.set('trip-1', { ...row, data: doc });
    const response = await api.activityAction(new Request('http://localhost/api/v1/trips/trip-1/activities/d0s0/complete',
      auth({ method: 'POST', body: JSON.stringify({ expectedRevision: row.revision }) })), 'trip-1', 'd0s0', 'complete');
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: 'BAD_REQUEST', message: expect.stringContaining('일정에서 갈 곳을 고른') });
    expect(store.rows.get('trip-1')!.revision).toBe(row.revision);
    expect(store.rows.get('trip-1')!.data.days![0].spots![0].status).toBeUndefined();
  });
  const complete = (id: string, body: unknown = {}) =>
    api.activityAction(new Request(`http://localhost/api/v1/trips/trip-1/activities/${id}/complete`,
      auth({ method: 'POST', body: JSON.stringify(body) })), 'trip-1', id, 'complete');

  it('완료하면 저장되고, 바뀐 Today가 같은 응답에 담겨 온다', async () => {
    const res = await complete('d0s0', { expectedRevision: 3 });
    const body = (await res.json()) as MutationResponse;
    expect(res.status).toBe(200);
    expect(body.applied).toBe(true);
    expect(body.revision).toBe(4);
    expect(body.today.currentState.completedActivityIds).toContain('d0s0');
    expect(store.rows.get('trip-1')!.data.days![0].spots![0].status).toBe('COMPLETED');
  });

  it('두 번 눌러도 같은 결과다 (중복 제출이 오류가 되지 않는다)', async () => {
    // 앱의 재시도는 처음과 **같은 요청**이다 — 응답을 못 받았으니 revision은 저장 전 것 그대로 온다
    const retry = { expectedRevision: 3, expectedName: '숙소' };
    await complete('d0s0', retry);
    const res = await complete('d0s0', retry);
    expect(res.status).toBe(200);
    const again = (await res.json()) as MutationResponse;
    expect(again.applied).toBe(false);
    expect(again.alreadyApplied).toBe(true);
    expect(again.revision).toBe(4);
    expect(store.rows.get('trip-1')!.revision).toBe(4);   // 한 번 더 쓰지 않는다
  });

  it('동시에 온 같은 요청 중 뒤의 것은 저장소가 "이미 그 문서"라고 하면 새 저장이라고 말하지 않는다', async () => {
    const twin = createHandlers({
      gatewayFor: (token) => (token === TOKEN ? {
        ...gatewayOf(store),
        // 먼저 온 쌍둥이가 revision 4로 같은 문서를 저장해 두었다(PgTripRepository의 alreadyApplied)
        async saveTrip(_id, data) { return { applied: false, alreadyApplied: true, conflict: false, revision: 4, data }; }
      } : null),
      now: () => NOW
    });
    const res = await twin.activityAction(new Request('http://localhost/api/v1/trips/trip-1/activities/d0s1/complete',
      auth({ method: 'POST', body: JSON.stringify({ expectedRevision: 3, expectedName: '저녁 예약' }) })), 'trip-1', 'd0s1', 'complete');
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ applied: false, alreadyApplied: true, revision: 4 });
  });

  it('다른 기기가 먼저 바꿨으면 409로 알린다 — 조용히 덮어쓰지 않는다', async () => {
    const res = await complete('d0s1', { expectedRevision: 1 });
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ error: 'REVISION_CONFLICT', revision: 3 });
    expect(store.rows.get('trip-1')!.revision).toBe(3);
  });

  it('revision이 낡았고 이름도 맞지만 아직 바꿔야 할 것이 있으면 409다 — 앱이 실제로 보내는 모양', async () => {
    // 다른 기기가 일정과 무관한 것(하루 제목)을 먼저 바꿔 revision 4가 됐다
    const row = store.rows.get('trip-1')!;
    const data = JSON.parse(JSON.stringify(row.data)) as typeof row.data;
    (data.days![0] as { title?: string }).title = '다른 기기에서 바꾼 제목';
    store.rows.set('trip-1', { ...row, data, revision: 4 });
    const res = await complete('d0s1', { expectedRevision: 3, expectedName: '저녁 예약' });
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ error: 'REVISION_CONFLICT', revision: 4 });
    expect(store.rows.get('trip-1')!.revision).toBe(4);
    expect(store.rows.get('trip-1')!.data.days![0].spots![1].status).toBeUndefined();
  });

  it('revision이 낡았는데 이름을 싣지 않았으면 이미 그 상태여도 409다 — 위치(d0s0)만으로는 같은 장소인지 모른다', async () => {
    await complete('d0s0', { expectedRevision: 3 });
    const res = await complete('d0s0', { expectedRevision: 3 });
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ error: 'REVISION_CONFLICT', revision: 4 });
  });

  it('revision이 낡았고 그 자리에 다른 장소가 와 있으면 이미 그 상태여도 409다', async () => {
    await complete('d0s0', { expectedRevision: 3, expectedName: '숙소' });
    const res = await complete('d0s0', { expectedRevision: 3, expectedName: '다른 장소' });
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ error: 'REVISION_CONFLICT', revision: 4 });
  });

  it('그 사이 순서가 바뀌었으면 엉뚱한 장소를 완료 처리하지 않는다', async () => {
    const res = await complete('d0s0', { expectedName: '다른 장소' });
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ error: 'SUGGESTION_STALE' });
  });

  it('없는 일정은 404, 알 수 없는 동작은 400', async () => {
    expect((await complete('d9s9')).status).toBe(404);
    const bad = await api.activityAction(
      new Request('http://localhost/api/v1/trips/trip-1/activities/d0s0/burn', auth({ method: 'POST', body: '{}' })),
      'trip-1', 'd0s0', 'burn');
    expect(bad.status).toBe(400);
  });

  it('건너뛴 일정은 남은 일정에서 빠진다', async () => {
    const res = await api.activityAction(
      new Request('http://localhost/api/v1/trips/trip-1/activities/d0s0/skip', auth({ method: 'POST', body: '{}' })),
      'trip-1', 'd0s0', 'skip');
    const body = (await res.json()) as MutationResponse;
    expect(body.today.currentState.skippedActivityIds).toContain('d0s0');
    expect(body.today.remainingActivities.map((a) => a.id)).not.toContain('d0s0');
  });
});

describe('Suggestion 수락 / 건너뛰기', () => {
  const act = (action: 'accept' | 'skip', body: unknown) =>
    api.suggestionAction(new Request(`http://localhost/api/v1/trips/trip-1/suggestions/${action}`,
      auth({ method: 'POST', body: JSON.stringify(body) })), 'trip-1', action);

  it('수락하면 그 장소가 오늘로 옮겨오고 고정 예약은 순서를 지킨다', async () => {
    const today = await getToday();
    const move = today.suggestions.find((s) => s.action.kind === 'MOVE_TO_TODAY')!;
    expect(move.acceptable).toBe(true);
    const body = (await (await act('accept', { suggestionId: move.id, expectedRevision: 3 })).json()) as MutationResponse;
    expect(body.applied).toBe(true);
    const names = store.rows.get('trip-1')!.data.days![0].spots!.map((s) => s.name);
    expect(names[0]).toBe('숙소');
    expect(names[names.length - 1]).toBe('저녁 예약');
    expect(names).toContain(move.title);
    expect(store.rows.get('trip-1')!.data.days![1].spots!.map((s) => s.name)).not.toContain(move.title);
    expect(store.feedback).toContain(`ACCEPTED:${move.id}`);
  });

  it('건너뛴 제안은 같은 날 다시 올라오지 않는다 (기기가 바뀌어도)', async () => {
    const first = await getToday();
    const target = first.suggestions[0];
    const skipped = (await (await act('skip', { suggestionId: target.id })).json()) as MutationResponse;
    expect(skipped.applied).toBe(true);
    expect(skipped.today.suggestions.map((s) => s.id)).not.toContain(target.id);
    const again = await getToday();
    expect(again.suggestions.map((s) => s.id)).not.toContain(target.id);
    expect(store.rows.get('trip-1')!.revision).toBe(3);   // 거절은 여행 데이터를 건드리지 않는다
  });

  it('이미 건너뛴 제안을 또 건너뛰어도 오류가 아니다', async () => {
    const first = await getToday();
    const id = first.suggestions[0].id;
    await act('skip', { suggestionId: id });
    const res = await act('skip', { suggestionId: id });
    expect(res.status).toBe(200);
    expect(((await res.json()) as MutationResponse).alreadyApplied).toBe(true);
  });

  it('거절은 문서를 바꾸지 않으니 revision이 낡아도 409가 아니다', async () => {
    const id = (await getToday()).suggestions[0].id;
    const res = await act('skip', { suggestionId: id, expectedRevision: 1 });
    expect(res.status).toBe(200);
    expect(((await res.json()) as MutationResponse).applied).toBe(true);
    const retry = await act('skip', { suggestionId: id, expectedRevision: 1 });
    expect(((await retry.json()) as MutationResponse).alreadyApplied).toBe(true);
  });

  it('revision이 낡은 수락은 일정을 실제로 바꿀 때 409이고, 그 거절은 수락으로 기록되지 않는다', async () => {
    const move = (await getToday()).suggestions.find((s) => s.action.kind === 'MOVE_TO_TODAY')!;
    const res = await act('accept', { suggestionId: move.id, expectedRevision: 2 });
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ error: 'REVISION_CONFLICT', revision: 3 });
    expect(store.rows.get('trip-1')!.revision).toBe(3);
    expect(store.feedback).not.toContain(`ACCEPTED:${move.id}`);
  });

  it('응답을 못 받고 다시 보낸 수락은 충돌이 아니다 — 이미 반영됐다고 답하고 다시 쓰지 않는다', async () => {
    const move = (await getToday()).suggestions.find((s) => s.action.kind === 'MOVE_TO_TODAY')!;
    const retry = { suggestionId: move.id, expectedRevision: 3 };
    expect((await act('accept', retry)).status).toBe(200);
    const again = await act('accept', retry);
    expect(again.status).toBe(200);
    expect(await again.json()).toMatchObject({ applied: false, alreadyApplied: true, revision: 4 });
    expect(store.rows.get('trip-1')!.revision).toBe(4);   // 같은 장소를 두 번 옮기지 않는다
  });

  it('저장이 실패한 수락은 수락으로 기록되지 않는다 — 재시도가 반영되지 않은 수락을 "이미 했다"고 믿지 않게', async () => {
    const move = (await getToday()).suggestions.find((s) => s.action.kind === 'MOVE_TO_TODAY')!;
    const failing = createHandlers({
      gatewayFor: (token) => (token === TOKEN ? {
        ...gatewayOf(store),
        async saveTrip(_id, _data, expected) { return { applied: false, conflict: true, revision: expected + 1, data: null }; }
      } : null),
      now: () => NOW
    });
    const res = await failing.suggestionAction(new Request('http://localhost/api/v1/trips/trip-1/suggestions/accept',
      auth({ method: 'POST', body: JSON.stringify({ suggestionId: move.id, expectedRevision: 3 }) })), 'trip-1', 'accept');
    expect(res.status).toBe(409);
    expect(store.feedback).not.toContain(`ACCEPTED:${move.id}`);
    // 그 뒤의 재시도는 '이미 반영됨'이 아니라 다시 적용된다
    const retry = await act('accept', { suggestionId: move.id, expectedRevision: 3 });
    expect(await retry.json()).toMatchObject({ applied: true, revision: 4 });
  });

  it('일정을 바꾸지 않는 수락(쉬기·숙소 복귀)은 revision이 낡아도 200이고 수락으로 남는다', async () => {
    // 쉬는 선택지는 순위가 낮다 — 옮겨 올 장소가 없는 여행이면 상위에 오른다
    const row = store.rows.get('trip-1')!;
    const data = JSON.parse(JSON.stringify(row.data)) as typeof row.data;
    data.days![1].spots = [];
    store.rows.set('trip-1', { ...row, data });
    const rest = (await getToday()).suggestions.find((s) => s.action.kind === 'REST' || s.action.kind === 'RETURN_TO_HOTEL');
    expect(rest).toBeDefined();
    const res = await act('accept', { suggestionId: rest!.id, expectedRevision: 1 });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ applied: false, revision: 3 });
    expect(store.rows.get('trip-1')!.revision).toBe(3);
    expect(store.feedback).toContain(`ACCEPTED:${rest!.id}`);
  });

  it('상황이 바뀌어 사라진 제안을 수락하면 409로 새로고침을 요청한다', async () => {
    const res = await act('accept', { suggestionId: 'trip-1|2026-09-01|NEXT_ACTIVITY|없는 제안' });
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ error: 'SUGGESTION_STALE' });
  });

  it('suggestionId가 없으면 400', async () => {
    expect((await act('accept', {})).status).toBe(400);
  });
});

describe('POST /replan-preview', () => {
  it('미리보기만 만들고 아무것도 저장하지 않는다', async () => {
    store.rows.set('trip-1', {
      ...store.rows.get('trip-1')!,
      data: {
        ...tripDoc(),
        days: [{
          title: '지연', mode: 'car', startAt: '09:00', spots: [
            { name: 'Museum', city: '마드리드', stayMin: 120, ...P(40.41) },
            { name: 'Cafe', city: '마드리드', opt: true, stayMin: 60, ...P(40.44) },
            { name: 'Park', city: '마드리드', must: true, stayMin: 90, ...P(40.47) },
            { name: 'Dinner', city: '마드리드', bookAt: '13:00', stayMin: 90, ...P(40.50) }
          ]
        }]
      }
    });
    // Museum에 머무는 중(10:30) — 남은 일정을 이어 가면 13:00 예약에 늦는다. 시각상 지나온 곳은 다시 굴리지 않으므로(2026-10-03)
    // 오후에 아무것도 안 눌렀다고 '늦는다'가 되지는 않는다.
    const res = await api.replanPreview(
      new Request('http://localhost/api/v1/trips/trip-1/replan-preview?now=10:30', auth({ method: 'POST', body: '{}' })), 'trip-1');
    const body = (await res.json()) as { replan: TodayResponse['replan'] };
    expect(body.replan.needed).toBe(true);
    expect(body.replan.lateMinutes).toBeGreaterThan(0);
    expect(body.replan.dropNames).toContain('Cafe');          // (선택)부터 뺀다
    expect(body.replan.dropNames).not.toContain('Park');      // mustVisit 보호
    expect(body.replan.dropActivityIds).not.toContain('d0s3'); // 고정 예약 보호
    expect(body.replan.after).toContain('Dinner');
    // 빼는 곳의 문장은 엔진이 조사까지 맞춰 보낸다 — 앱이 '은(는)'을 만들지 않는다(2026-10-03)
    expect(body.replan.note).toMatch(/^Cafe.*(옮겨요|표시해요)$/);
    expect(store.rows.get('trip-1')!.revision).toBe(3);       // 저장 없음
  });
});

describe('resolveClock', () => {
  it('여행지 시간대로 오늘·현재 분을 정하고, 질의가 있으면 그쪽이 이긴다', () => {
    const trip: TripDoc = { timeZone: 'Asia/Seoul', days: [{ spots: [] }] };
    const base = resolveClock(trip, 0, new URL('http://x/'), NOW);
    expect(base).toEqual({ todayISO: '2026-09-01', nowMinutes: 13 * 60 });
    const forced = resolveClock(trip, 0, new URL('http://x/?date=2026-09-03&now=07:05'), NOW);
    expect(forced).toEqual({ todayISO: '2026-09-03', nowMinutes: 7 * 60 + 5 });
  });

  it('시간대를 정하지 않은 국내 여행은 UTC가 아니라 한국 시간이다 — 일정에서 읽는다(effectiveTimeZone)', () => {
    const trip: TripDoc = { days: [{ spots: [{ name: '경복궁', lat: 37.58, lng: 126.98 }] }] };
    expect(resolveClock(trip, 0, new URL('http://x/'), NOW)).toEqual({ todayISO: '2026-09-01', nowMinutes: 13 * 60 });
  });

  it('일자를 지정하지 않으면 첫 날이 아니라 오늘 일자의 시간대로 시계를 푼다', () => {
    // 2026-12-28 검토: 워커·travel-state는 첫 날 시간대, 도착 접수는 목표 일자 시간대로 시계를 풀어
    // 시간대가 바뀌는 여행에서 도착 인식이 조용히 무효가 되고 잠금화면의 '다음'이 몇 시간 어긋났다.
    const trip: TripDoc = { start: '2026-08-31', days: [
      { timeZone: 'Asia/Seoul', spots: [] }, { timeZone: 'Europe/Madrid', spots: [] }] };
    const madrid = { todayISO: '2026-09-01', nowMinutes: 6 * 60 };
    expect(resolveClock(trip, null, new URL('http://x/'), NOW)).toEqual(madrid);
    // 오늘 일자를 직접 준 것(도착 접수)과 같은 시계다
    expect(resolveClock(trip, 1, new URL('http://x/'), NOW)).toEqual(madrid);
    // 여행 기간 밖이면 예전처럼 첫 날 시간대다
    const before: TripDoc = { ...trip, start: '2026-10-01' };
    expect(resolveClock(before, null, new URL('http://x/'), NOW)).toEqual({ todayISO: '2026-09-01', nowMinutes: 13 * 60 });
    // 기기가 날짜를 주면 그 날짜의 일자로 시간대를 고른다
    expect(resolveClock(trip, null, new URL('http://x/?date=2026-08-31'), NOW))
      .toEqual({ todayISO: '2026-08-31', nowMinutes: 13 * 60 });
  });

  it('시간대가 없으면 UTC로 떨어지고 깨지지 않는다', () => {
    const utc = resolveClock({ days: [{ spots: [] }] }, 0, new URL('http://x/'), NOW);
    expect(utc).toEqual({ todayISO: '2026-09-01', nowMinutes: 4 * 60 });
  });
});

describe('GET /bookings — 여행 당일에 필요한 것만 빠르게(§45)', () => {
  const list = () => api.bookings(new Request('http://localhost/api/v1/trips/trip-1/bookings', auth()), 'trip-1');
  const withBookings = (bookings: unknown[]) => {
    const row = store.rows.get('trip-1')!;
    store.rows.set('trip-1', { ...row, data: { ...row.data, bookings } });
  };

  it('예약이 없으면 빈 목록이다 (없는 예약을 지어내지 않는다)', async () => {
    const row = store.rows.get('trip-1')!;
    store.rows.set('trip-1', { ...row, data: { ...row.data, days: [] } });
    const body = (await (await list()).json()) as BookingListResponse;
    expect(body.bookings).toEqual([]);
  });

  it('일정에 기록한 예약도 전용 예약 없이 반환한다', async () => {
    const body = (await (await list()).json()) as BookingListResponse;
    expect(body.bookings).toHaveLength(1);
    expect(body.bookings[0]).toMatchObject({ title: '저녁 예약', source: 'SPOT', startTime: '19:00', priceKnown: false });
  });

  it('호텔·렌터카를 시작일 순으로 주고, 관측이 없으면 가격 상태는 null이다', async () => {
    withBookings([
      { id: 'car1', type: 'car', title: '렌터카', price: 300000, cur: 'KRW', start: '2026-09-03', carPickupTime: '10:00' },
      { id: 'htl1', type: 'hotel', title: '호텔', provider: 'Booking', price: 1420000, cur: 'KRW', start: '2026-09-01', end: '2026-09-04', refundable: true }
    ]);
    const body = (await (await list()).json()) as BookingListResponse;
    expect(body.bookings.map((b) => b.id)).toEqual(['reservation:SPOT:0:1', 'htl1', 'car1']);
    expect(body.bookings.find(b => b.id === 'htl1')!).toMatchObject({ type: 'hotel', title: '호텔', price: 1420000, refundable: true });
    expect(body.bookings.find(b => b.id === 'htl1')!.priceStatus).toBeNull();      // 첫 확인 전 — 가짜 상태를 만들지 않는다
    expect(body.bookings.find(b => b.id === 'htl1')!.confirmation).toBeNull();     // 웹에 입력 UI가 없다
  });

  it('관측이 있으면 웹과 같은 판정으로 절약 가능 여부를 알려준다', async () => {
    withBookings([{ id: 'htl1', type: 'hotel', title: '호텔', price: 1420000, cur: 'KRW', start: '2026-09-01', end: '2026-09-04', refundable: true, freeCancelUntil: '2026-09-10' }]);
    store.observations = [{
      booking_id: 'htl1', seller: 'Agoda', price: 1292000, currency: 'KRW', quality: 'EXACT', verified: true,
      offers: [{ seller: 'Agoda', price: 1292000, cur: 'KRW', quality: 'EXACT', verified: true, refundable: true }],
      observed_at: '2026-08-30T21:00:00Z'
    }];
    const body = (await (await list()).json()) as BookingListResponse;
    const status = body.bookings.find(b => b.id === 'htl1')!.priceStatus!;
    expect(status.state).toBe('SAVING_AVAILABLE');
    expect(status.savingAmount).toBe(128000);
    expect(status.seller).toBe('Agoda');
    expect(status.observedAt).toBe('2026-08-30T21:00:00Z');   // 언제 확인한 값인지 반드시 함께 온다
    expect(status.note).toMatch(/더 싼/);
  });

  it('추적을 꺼 둔 예약은 그렇다고 말한다', async () => {
    withBookings([{ id: 'htl1', type: 'hotel', title: '호텔', price: 100000, cur: 'KRW', track: false }]);
    const body = (await (await list()).json()) as BookingListResponse;
    expect(body.bookings.find(b => b.id === 'htl1')!.priceStatus?.state).toBe('UNTRACKED');
  });

  it('가격 조회가 실패해도 예약 목록 자체는 보인다', async () => {
    withBookings([{ id: 'htl1', type: 'hotel', title: '호텔', price: 100000, cur: 'KRW' }]);
    const broken = createHandlers({
      gatewayFor: () => ({ ...gatewayOf(store), listPriceObservations: async () => { throw new Error('down'); } }),
      now: () => NOW
    });
    const res = await broken.bookings(new Request('http://localhost/api/v1/trips/trip-1/bookings', auth()), 'trip-1');
    expect(res.status).toBe(200);
    expect(((await res.json()) as BookingListResponse).bookings).toHaveLength(2);
  });
});

describe('GET /travel-state — 여행 중 단 하나의 조회(§57)', () => {
  const call = (query = '') =>
    api.travelState(new Request(`http://localhost/api/v1/trips/trip-1/travel-state${query}`, auth()), 'trip-1');
  const state = async (query = ''): Promise<TravelStateResponse> => {
    const res = await call(query);
    expect(res.status).toBe(200);
    return res.json() as Promise<TravelStateResponse>;
  };

  it('Today·Pulse·출발 계획·잠금화면·위젯을 한 번에 준다', async () => {
    const body = await state();
    expect(body.today.trip.id).toBe('trip-1');
    expect(body.pulse.text.length).toBeGreaterThan(0);
    expect(body.pulse.code).toBeTruthy();
    expect(body.departure?.activityId).toBe('d0s1');
    expect(body.liveActivity.nextTitle).toBe('저녁 예약');
    expect(body.widget.upcoming.length).toBeGreaterThan(0);
    expect(body.stateVersion).toBe(body.liveActivity.stateVersion);
    expect(body.stateVersion).toBe(body.widget.stateVersion);
  });

  it('보기 전용 여행의 역할과 인원 수를 Today와 동일하게 유지한다', async () => {
    const row = store.rows.get('trip-1')!;
    store.rows.set('trip-1', { ...row, role: 'VIEWER', member_count: 3 });
    const body = await state();
    expect(body.today.trip).toMatchObject({ role: 'VIEWER', memberCount: 3 });
    const today = await getToday();
    expect([body.today.trip.role, body.today.trip.memberCount]).toEqual([today.trip.role, today.trip.memberCount]);
  });

  it('같은 상태면 stateVersion이 그대로다 — 분마다 잠금화면을 새로 그리지 않는다', async () => {
    const first = await state('?now=13:00');
    const later = await state('?now=13:07');
    expect(later.stateVersion).toBe(first.stateVersion);
  });

  it('일정 상태가 바뀌면 stateVersion도 바뀐다', async () => {
    const before = await state('?now=13:00');
    await api.activityAction(
      new Request('http://localhost/api/v1/trips/trip-1/activities/d0s0/complete', auth({ method: 'POST', body: '{}' })),
      'trip-1', 'd0s0', 'complete');
    const after = await state('?now=13:00');
    expect(after.stateVersion).not.toBe(before.stateVersion);
  });

  it('위치를 주면 그 위치에서 계산하고, 저장하지는 않는다', async () => {
    const nearHotel = await state('?now=13:00');   // 위치가 없으면 숙소(앵커) 기준
    const farAway = await state('?now=13:00&lat=40.59&lng=-3.70&locUpdatedAt=2026-09-01T04:00:00Z');
    expect(farAway.locationUsed).toEqual({ lat: 40.59, lng: -3.7 });
    expect(farAway.locationUpdatedAt).toBe('2026-09-01T04:00:00Z');
    // 멀리 있으면 이동시간이 늘고, 그만큼 더 일찍 나서라고 말한다
    expect(farAway.departure!.travelMinutes).toBeGreaterThan(nearHotel.departure!.travelMinutes);
    expect(farAway.departure!.leaveMinutes).toBeLessThan(nearHotel.departure!.leaveMinutes);
    // 저장 흔적이 없다 (여행 문서는 그대로)
    expect(store.rows.get('trip-1')!.revision).toBe(3);
  });

  it('도착 구독을 명시한 같은 기기는 Today와 잠금화면이 같은 ARRIVED를 받는다', async () => {
    const calls: string[][] = [];
    const gateway = gatewayOf(store);
    gateway.arrivalEvidence = async (tripId, deviceId) => {
      calls.push([tripId, deviceId]);
      return { target: { dayIndex: 0, activityId: 'd0s1', revision: 3 }, arrived: true, observedAtISO: NOW.toISOString() };
    };
    const arrivalAPI = createHandlers({ gatewayFor: () => gateway, now: () => NOW });
    const travel = await arrivalAPI.travelState(new Request('http://localhost/api/v1/trips/trip-1/travel-state?arrivalDeviceId=d', auth()), 'trip-1');
    const arrived = await travel.json() as TravelStateResponse;
    expect(arrived.liveActivity).toMatchObject({ nextTitle: '저녁 예약', status: 'ARRIVED', travelMinutes: 0, departureText: null });
    const today = await arrivalAPI.today(new Request('http://localhost/api/v1/trips/trip-1/today?arrivalDeviceId=d', auth()), 'trip-1');
    expect((await today.json() as TodayResponse).nextAction).toMatchObject({ title: '저녁 예약', status: 'ARRIVED' });
    expect(calls).toEqual([['trip-1', 'd'], ['trip-1', 'd']]);
    expect(store.rows.get('trip-1')!.revision).toBe(3);
  });

  it('도착 관측보다 새로운 실제 위치는 구역 밖으로 이동한 현재 상태를 보여준다', async () => {
    const gateway = gatewayOf(store);
    gateway.arrivalEvidence = async () => ({ target: { dayIndex: 0, activityId: 'd0s1', revision: 3 },
      arrived: true, observedAtISO: new Date(NOW.getTime() - 1000).toISOString() });
    const arrivalAPI = createHandlers({ gatewayFor: () => gateway, now: () => NOW });
    const response = await arrivalAPI.travelState(new Request(`http://localhost/api/v1/trips/trip-1/travel-state?arrivalDeviceId=d&lat=40.59&lng=-3.7&locUpdatedAt=${NOW.toISOString()}`, auth()), 'trip-1');
    const result = await response.json() as TravelStateResponse;
    expect(result.liveActivity.status).not.toBe('ARRIVED');
    expect(result.liveActivity.travelMinutes).toBeGreaterThan(0);
    expect(result.liveActivity.departureText).not.toBeNull();
    expect(result.locationUsed).toEqual({ lat: 40.59, lng: -3.7 });
    expect(result.locationUpdatedAt).toBe(NOW.toISOString());
  });

  it('도착 관측과 동시각이거나 오래되거나 측정 시각이 불명확한 위치는 최신 도착을 취소하지 않는다', async () => {
    const gateway = gatewayOf(store);
    gateway.arrivalEvidence = async () => ({ target: { dayIndex: 0, activityId: 'd0s1', revision: 3 },
      arrived: true, observedAtISO: NOW.toISOString() });
    const arrivalAPI = createHandlers({ gatewayFor: () => gateway, now: () => NOW });
    for (const stamp of [NOW.toISOString(), '2026-09-01T03:59:59Z', 'invalid', null]) {
      const query = new URLSearchParams({ arrivalDeviceId: 'd', lat: '40.59', lng: '-3.7' });
      if (stamp != null) query.set('locUpdatedAt', stamp);
      const response = await arrivalAPI.travelState(new Request(`http://localhost/api/v1/trips/trip-1/travel-state?${query}`, auth()), 'trip-1');
      const result = await response.json() as TravelStateResponse;
      expect(result.liveActivity).toMatchObject({ status: 'ARRIVED', travelMinutes: 0, departureText: null });
      expect(result.locationUsed).toEqual({ lat: 40.41, lng: -3.7 });
      expect(result.locationUpdatedAt).toBeNull();
    }
    const noEvidence = await arrivalAPI.travelState(new Request('http://localhost/api/v1/trips/trip-1/travel-state?lat=40.59&lng=-3.7', auth()), 'trip-1');
    expect((await noEvidence.json() as TravelStateResponse).locationUsed).toEqual({ lat: 40.59, lng: -3.7 });
  });

  it('기기 미지정·다른 리비전·조회 실패는 도착했다고 추정하지 않는다', async () => {
    const gateway = gatewayOf(store);
    let reads = 0;
    gateway.arrivalEvidence = async () => {
      reads++;
      return { target: { dayIndex: 0, activityId: 'd0s1', revision: 2 }, arrived: true, observedAtISO: NOW.toISOString() };
    };
    const arrivalAPI = createHandlers({ gatewayFor: () => gateway, now: () => NOW });
    const plain = await arrivalAPI.travelState(new Request('http://localhost/api/v1/trips/trip-1/travel-state', auth()), 'trip-1');
    expect((await plain.json() as TravelStateResponse).liveActivity.status).not.toBe('ARRIVED');
    expect(reads).toBe(0);
    const stale = await arrivalAPI.travelState(new Request('http://localhost/api/v1/trips/trip-1/travel-state?arrivalDeviceId=d', auth()), 'trip-1');
    expect((await stale.json() as TravelStateResponse).liveActivity.status).not.toBe('ARRIVED');
    gateway.arrivalEvidence = async () => { throw new Error('database unavailable'); };
    const failed = await arrivalAPI.travelState(new Request('http://localhost/api/v1/trips/trip-1/travel-state?arrivalDeviceId=d', auth()), 'trip-1');
    expect(failed.status).toBe(200);
    expect((await failed.json() as TravelStateResponse).liveActivity.status).not.toBe('ARRIVED');
  });

  it('출발할 때가 되면 알림 계획이 생기고, 그 전에는 조용하다', async () => {
    const calm = await state('?now=13:00');
    expect(calm.notifications.filter((n) => n.kind === 'departureReminder')).toHaveLength(0);

    const ready = await state('?now=18:58');
    const dep = ready.notifications.find((n) => n.kind === 'departureReminder' || n.kind === 'scheduleDelay');
    expect(dep).toBeTruthy();
    expect(dep!.deepLink).toContain('/today?focus=');
    expect(dep!.origin).toBe('DEVICE');
  });

  it('markSent=1이면 같은 알림이 다음 호출에서 빠진다', async () => {
    const first = await state('?now=18:58&markSent=1');
    expect(first.notifications.length).toBeGreaterThan(0);
    expect(store.sentKeys.length).toBeGreaterThan(0);
    const second = await state('?now=18:58');
    expect(second.notifications).toHaveLength(0);
  });

  it('알림 조회는 발송 기록을 남기지 않고 등록 성공한 DEVICE 항목만 확인한다', async () => {
    const plan = await state('?now=18:58');
    expect(store.sentKeys).toHaveLength(0);
    const delivered = plan.notifications.find(n => n.origin === 'DEVICE')!;
    expect(delivered).toBeTruthy();
    const request = () => new Request('http://localhost/api/v1/trips/trip-1/travel-state', auth({
      method: 'POST', body: JSON.stringify({ stateVersion: plan.stateVersion, items: [delivered] })
    }));
    expect((await api.acknowledgeNotifications(request(), 'trip-1')).status).toBe(200);
    expect((await api.acknowledgeNotifications(request(), 'trip-1')).status).toBe(200);
    expect(store.sentKeys).toEqual([delivered.dedupeKey]);
    expect((await state('?now=18:58')).notifications.some(n => n.dedupeKey === delivered.dedupeKey)).toBe(false);
  });

  it('iOS가 받은 빈 시간 DEVICE 알림을 확인하면 기록하고 다음 조회에서 제외한다', async () => {
    const query = '?now=13:00&travelMode=1';
    const plan = await state(query);
    const delivered = plan.notifications.find(n => n.kind === 'emptySlotSuggestion')!;
    expect(delivered?.origin).toBe('DEVICE');
    expect(store.sentKeys).toHaveLength(0);
    // NotificationAcknowledgement.swift가 보내는 두 필드만 사용한다.
    const request = () => new Request('http://localhost/api/v1/trips/trip-1/travel-state', auth({
      method: 'POST', body: JSON.stringify({
        stateVersion: plan.stateVersion,
        items: [{ kind: delivered.kind, dedupeKey: delivered.dedupeKey }]
      })
    }));
    const acknowledged = await api.acknowledgeNotifications(request(), 'trip-1');
    expect(acknowledged.status).toBe(200);
    expect(await acknowledged.json()).toMatchObject({ acknowledged: true });
    expect((await api.acknowledgeNotifications(request(), 'trip-1')).status).toBe(200);
    expect(store.sentKeys).toEqual([delivered.dedupeKey]);
    expect((await state(query)).notifications.some(n => n.dedupeKey === delivered.dedupeKey)).toBe(false);
  });

  it('출발 알림과 빈 시간 알림을 함께 확인해도 두 항목 모두 기록한다', async () => {
    const empty = await state('?now=13:00&travelMode=1');
    const departure = await state('?now=18:58');
    const items = [
      empty.notifications.find(n => n.kind === 'emptySlotSuggestion')!,
      departure.notifications.find(n => n.origin === 'DEVICE')!
    ];
    expect(items.every(n => n?.origin === 'DEVICE')).toBe(true);
    const res = await api.acknowledgeNotifications(new Request('http://localhost/api/v1/trips/trip-1/travel-state', auth({
      method: 'POST', body: JSON.stringify({
        stateVersion: departure.stateVersion,
        items: items.map(({ kind, dedupeKey }) => ({ kind, dedupeKey }))
      })
    })), 'trip-1');
    expect(res.status).toBe(200);
    expect(store.sentKeys).toEqual(items.map(n => n.dedupeKey));
  });

  it('다른 여행·SERVER 알림·과도한 확인 요청은 기록하지 않는다', async () => {
    for (const items of [
      [{ kind: 'departureReminder', dedupeKey: 'other|2026-09-01|departureReminder|d0s1|READY' }],
      [{ kind: 'priceSaving', dedupeKey: 'trip-1|2026-09-01|priceSaving|b1|found' }],
      [{ kind: 'replanSuggestion', dedupeKey: 'trip-1|2026-09-01|replanSuggestion|d0|LATE' }],
      [{ kind: 'unknown', dedupeKey: 'trip-1|2026-09-01|unknown|d0|READY' }],
      [{ kind: 'emptySlotSuggestion', dedupeKey: 'other|2026-09-01|emptySlotSuggestion|d0|READY' }],
      [{ kind: 'emptySlotSuggestion', dedupeKey: 'trip-1|2026-09-01|departureReminder|d0|READY' }],
      [
        { kind: 'emptySlotSuggestion', dedupeKey: 'trip-1|2026-09-01|emptySlotSuggestion|d0|READY' },
        { kind: 'priceSaving', dedupeKey: 'trip-1|2026-09-01|priceSaving|b1|found' }
      ],
      [{ kind: 'departureReminder', dedupeKey: 'trip-1|2026-02-30|departureReminder|d0s1|READY' }],
      Array.from({ length: 51 }, () => ({ kind: 'departureReminder', dedupeKey: 'trip-1|2026-09-01|departureReminder|d0s1|READY' }))
    ]) {
      const res = await api.acknowledgeNotifications(new Request('http://localhost/api/v1/trips/trip-1/travel-state', auth({
        method: 'POST', body: JSON.stringify({ stateVersion: 'v1', items })
      })), 'trip-1');
      expect(res.status).toBe(400);
      expect(store.sentKeys).toHaveLength(0);
    }
    expect((await api.acknowledgeNotifications(new Request('http://localhost/api/v1/trips/trip-1/travel-state', { method: 'POST', body: '{}' }), 'trip-1')).status).toBe(401);
  });

  it.each(['departureReminder', 'emptySlotSuggestion'])('%s 등록 후 확인 저장 실패를 성공으로 처리하지 않고 재시도한다', async kind => {
    let failed = true;
    const gateway = gatewayOf(store);
    const record = gateway.recordNotifications;
    gateway.recordNotifications = async (...args) => { if (failed) throw new Error('offline'); await record(...args); };
    const handlers = createHandlers({ gatewayFor: () => gateway, now: () => NOW });
    const plan = await state(kind === 'emptySlotSuggestion' ? '?now=13:00&travelMode=1' : '?now=18:58');
    const item = plan.notifications.find(n => n.kind === kind)!;
    expect(item).toBeTruthy();
    const body = { stateVersion: plan.stateVersion, items: [{ kind: item.kind, dedupeKey: item.dedupeKey }] };
    const request = () => new Request('http://localhost/api/v1/trips/trip-1/travel-state', auth({ method: 'POST', body: JSON.stringify(body) }));
    expect((await handlers.acknowledgeNotifications(request(), 'trip-1')).status).toBe(502);
    expect(store.sentKeys).toHaveLength(0);
    failed = false;
    expect((await handlers.acknowledgeNotifications(request(), 'trip-1')).status).toBe(200);
    expect(store.sentKeys).toHaveLength(1);
  });

  it('Travel Mode를 켜야 빈 시간 제안 알림이 나온다', async () => {
    const off = await state('?now=13:00');
    expect(off.notifications.filter((n) => n.kind === 'emptySlotSuggestion')).toHaveLength(0);
    const on = await state('?now=13:00&travelMode=1');
    expect(on.notifications.filter((n) => n.kind === 'emptySlotSuggestion').length).toBeGreaterThan(0);
    const resting = await state('?now=13:00&travelMode=1&suppressUntil=18:00');
    expect(resting.notifications.filter((n) => n.kind === 'emptySlotSuggestion')).toHaveLength(0);
  });

  it('잠금화면 상태에 예약번호 같은 민감한 값을 담지 않는다', async () => {
    const body = await state();
    const serialized = JSON.stringify(body.liveActivity) + JSON.stringify(body.widget);
    expect(serialized).not.toContain('confirmation');
    expect(serialized).not.toContain('bookUrl');
    expect(body.widget.upcoming.length).toBeLessThanOrEqual(3);
  });

  it('제안 만료 시각을 함께 준다 — 낡은 추천을 그대로 쓰지 않기 위해', async () => {
    const body = await state('?now=13:00');
    expect(body.suggestionsExpireMinutes).toBeGreaterThan(13 * 60);
    expect(body.suggestionsExpireAtISO).toBeTruthy();
  });

  it('없는 여행은 404, 토큰 없으면 401', async () => {
    expect((await api.travelState(new Request('http://localhost/api/v1/trips/nope/travel-state', auth()), 'nope')).status).toBe(404);
    expect((await api.travelState(new Request('http://localhost/api/v1/trips/trip-1/travel-state'), 'trip-1')).status).toBe(401);
  });
});

describe('POST/DELETE /devices — push 토큰(§45)', () => {
  const register = (body: unknown) =>
    api.registerDevice(new Request('http://localhost/api/v1/devices', auth({ method: 'POST', body: JSON.stringify(body) })));

  it('기기를 등록하고 같은 기기는 한 행으로 유지한다', async () => {
    const res = await register({ deviceId: 'dev-1', pushToken: 'token-a', appVersion: '1.0' });
    expect(res.status).toBe(200);
    expect(store.devices).toHaveLength(1);
    await register({ deviceId: 'dev-1', pushToken: 'token-b' });
    expect(store.devices).toHaveLength(1);
    expect(store.devices[0].pushToken).toBe('token-b');
  });

  it('알 수 없는 설정 키는 통과시키지 않는다', async () => {
    await register({ deviceId: 'dev-1', pushToken: 't', preferences: { departure: false, hack: true, price: 'yes' } });
    expect(store.devices[0].preferences).toEqual({ departure: false });
  });

  it('deviceId나 토큰이 없으면 400', async () => {
    expect((await register({ pushToken: 't' })).status).toBe(400);
    expect((await register({ deviceId: 'd' })).status).toBe(400);
  });

  it('로그아웃 시 토큰을 지운다', async () => {
    await register({ deviceId: 'dev-1', pushToken: 't' });
    const res = await api.unregisterDevice(new Request('http://localhost/api/v1/devices?deviceId=dev-1', auth({ method: 'DELETE' })));
    expect(res.status).toBe(200);
    expect(store.devices).toHaveLength(0);
    expect((await api.unregisterDevice(new Request('http://localhost/api/v1/devices', auth({ method: 'DELETE' })))).status).toBe(400);
  });
});

describe('POST /import/preview — 공유된 것을 훑기만 한다(§76.2)', () => {
  const preview = (body: unknown) =>
    api.importPreview(new Request('http://localhost/api/v1/import/preview', auth({ method: 'POST', body: JSON.stringify(body) })));

  const HOTEL = {
    url: 'https://www.booking.com/hotel/es/cap-rocat.html',
    title: 'Cap Rocat | Booking.com',
    text: '예약 번호: ABC12345\n체크인 2026-09-02\n체크아웃 2026-09-04\n총액 EUR 1,420'
  };

  it('예약 후보와 소속 여행 후보를 함께 주고, 아무것도 저장하지 않는다', async () => {
    const res = await preview(HOTEL);
    expect(res.status).toBe(200);
    const body = (await res.json()) as ImportPreviewResponse;
    expect(body.kind).toBe('BOOKING');
    expect(body.candidate?.title).toBe('Cap Rocat');
    expect(body.candidate?.confirmationNumber).toBe('ABC12345');
    expect(body.candidate?.disposition).toBe('AUTO');
    expect(body.tripMatches[0]?.tripId).toBe('trip-1');
    expect(body.tripMatches[0]?.reasons.length).toBeGreaterThan(0);
    expect(body.idempotencyKey).toBeTruthy();
    // 저장 흔적 없음
    expect(store.rows.get('trip-1')!.revision).toBe(3);
    expect(store.rows.get('trip-1')!.data.bookings ?? []).toHaveLength(0);
  });

  it('모든 공유를 예약으로 가정하지 않는다', async () => {
    const place = (await (await preview({ url: 'https://maps.apple.com/?ll=39.57,2.65&q=Sa+Calobra' })).json()) as ImportPreviewResponse;
    expect(place.kind).toBe('PLACE');
    expect(place.candidate).toBeNull();

    const note = (await (await preview({ text: '여기 저녁에 다시 오자' })).json()) as ImportPreviewResponse;
    expect(note.kind).toBe('NOTE');
    expect(note.candidate).toBeNull();
    expect(note.rawText).toBe('여기 저녁에 다시 오자');   // 못 읽어도 버리지 않는다(§50)
  });

  it('같은 공유는 같은 키를 낸다 — 두 번 처리되지 않게', async () => {
    const a = (await (await preview(HOTEL)).json()) as ImportPreviewResponse;
    const b = (await (await preview({ ...HOTEL, receivedAt: '2026-09-01T10:00:00Z' })).json()) as ImportPreviewResponse;
    expect(b.idempotencyKey).toBe(a.idempotencyKey);
  });

  it('빈 요청은 400', async () => {
    expect((await preview({})).status).toBe(400);
  });
});

describe('POST /import/commit — 확인한 것만 저장하고, 다음 행동으로 잇는다(§42)', () => {
  const commit = (body: unknown) =>
    api.importCommit(new Request('http://localhost/api/v1/trips/trip-1/import/commit',
      auth({ method: 'POST', body: JSON.stringify(body) })), 'trip-1');

  const candidateFor = async () => {
    const res = await api.importPreview(new Request('http://localhost/api/v1/import/preview', auth({
      method: 'POST',
      body: JSON.stringify({
        url: 'https://www.booking.com/hotel/es/cap-rocat.html',
        title: 'Cap Rocat | Booking.com',
        text: '예약 번호: ABC12345\n체크인 2026-09-02\n체크아웃 2026-09-04\n총액 EUR 1,420'
      })
    })));
    return ((await res.json()) as ImportPreviewResponse).candidate!;
  };

  it('예약을 여행에 붙이고 최신 상태를 함께 돌려준다', async () => {
    const candidate = await candidateFor();
    const res = await commit({ candidate, expectedRevision: 3 });
    expect(res.status).toBe(200);
    const body = (await res.json()) as ImportCommitResponse;
    expect(body.revision).toBe(4);
    const bookings = store.rows.get('trip-1')!.data.bookings as { id: string; title: string; confirmation?: string }[];
    expect(bookings).toHaveLength(1);
    expect(bookings[0].title).toBe('Cap Rocat');
    expect(bookings[0].confirmation).toBe('ABC12345');
    expect(body.replan).toBeTruthy();   // 저장으로 끝나지 않는다
    expect(body.today.trip.revision).toBe(4);
  });

  it('저장할 수 없는 통화(GBP)는 원화 금액으로 저장하지 않는다 — 금액은 미정, 읽은 값은 남긴다', async () => {
    const res = await api.importPreview(new Request('http://localhost/api/v1/import/preview', auth({
      method: 'POST',
      body: JSON.stringify({
        url: 'https://www.booking.com/hotel/gb/london.html',
        title: 'London Hotel | Booking.com',
        text: '예약 번호: GB12345\n체크인 2026-09-02\n체크아웃 2026-09-04\nTotal £1,250.50'
      })
    })));
    const candidate = ((await res.json()) as ImportPreviewResponse).candidate!;
    expect(candidate.currency).toBe('GBP');
    // 앱은 후보 금액을 고른 통화 칸에 그대로 채운다 — 미리보기에 싣지 않는다. 읽은 값은 이유에 남는다
    expect(candidate.amount).toBeNull();
    expect(candidate.reasons.some((r) => r.includes('1,250.50 GBP'))).toBe(true);
    expect(candidate.missingFields).toContain('amount');
    expect(candidate.disposition).not.toBe('AUTO');
    // 배포된 앱은 ambiguities가 있으면 체크인·체크아웃을 미리 채우지 않는다 — 금액 사정으로 날짜를 막지 않는다
    expect(candidate.ambiguities).toEqual([]);
    expect([candidate.startAt, candidate.endAt]).toEqual(['2026-09-02', '2026-09-04']);
    // commit은 클라이언트가 보낸 후보를 받는다 — 금액이 실려 와도 원화로 저장하지 않는다
    expect((await commit({ candidate: { ...candidate, amount: 1250.5 } })).status).toBe(200);
    const bookings = store.rows.get('trip-1')!.data.bookings as Record<string, unknown>[];
    const saved = bookings[bookings.length - 1];
    expect(saved.price).toBeNull();   // ₩1,251이 되지 않는다
    expect(saved.cur).toBeUndefined();
    expect(saved.importedPrice).toEqual({ amount: 1250.5, currency: 'GBP' });
  });

  it('여러 번 들여와도 id가 겹치지 않는다', async () => {
    const candidate = await candidateFor();
    await commit({ candidate });
    await commit({ candidate });
    const bookings = store.rows.get('trip-1')!.data.bookings as { id: string }[];
    expect(new Set(bookings.map((b) => b.id)).size).toBe(bookings.length);
  });

  it('다른 기기가 먼저 바꿨으면 409', async () => {
    const candidate = await candidateFor();
    const res = await commit({ candidate, expectedRevision: 1 });
    expect(res.status).toBe(409);
    expect(store.rows.get('trip-1')!.data.bookings ?? []).toHaveLength(0);
  });

  it('후보가 없으면 400', async () => {
    expect((await commit({})).status).toBe(400);
  });
});

describe('가격 관측 — 남기기만 하고 만들어 내지 않는다(§28)', () => {
  const post = (body: unknown) =>
    api.createPrice(new Request('http://localhost/api/v1/trips/trip-1/prices',
      auth({ method: 'POST', body: JSON.stringify(body) })), 'trip-1');
  const list = () => api.prices(new Request('http://localhost/api/v1/trips/trip-1/prices', auth()), 'trip-1');

  it('관측을 남기고 그대로 돌려준다', async () => {
    const res = await post({ bookingId: 'bk1', seller: 'Agoda', price: 120000, currency: 'KRW', quality: 'EXACT', verified: true });
    expect(res.status).toBe(201);
    const body = (await (await list()).json()) as { observations: PriceObservation[] };
    expect(body.observations).toHaveLength(1);
    expect(body.observations[0]).toMatchObject({ booking_id: 'bk1', seller: 'Agoda', price: 120000, quality: 'EXACT', verified: true });
  });

  it('가격이 숫자가 아니면 거절한다 — 없는 값을 0으로 만들지 않는다', async () => {
    expect((await post({ bookingId: 'bk1', price: '싸요' })).status).toBe(400);
    expect((await post({ bookingId: 'bk1' })).status).toBe(400);
    expect((await post({ price: 1000 })).status).toBe(400);
  });

  it('오퍼 원본을 통째로 보관하지 않는다 — 상위 10개까지', async () => {
    await post({ bookingId: 'bk1', price: 1000, offers: Array.from({ length: 30 }, (_, i) => ({ i })) });
    const body = (await (await list()).json()) as { observations: PriceObservation[] };
    expect(body.observations[0].offers).toHaveLength(10);
  });

  it('없는 여행이면 404 — 남의 여행에 관측을 붙이지 못한다', async () => {
    const res = await api.createPrice(new Request('http://localhost/api/v1/trips/nope/prices',
      auth({ method: 'POST', body: JSON.stringify({ bookingId: 'b', price: 1 }) })), 'nope');
    expect(res.status).toBe(404);
    expect((await api.prices(new Request('http://localhost/api/v1/trips/nope/prices', auth()), 'nope')).status).toBe(404);
  });

  it('로그인하지 않으면 401', async () => {
    const res = await api.prices(new Request('http://localhost/api/v1/trips/trip-1/prices'), 'trip-1');
    expect(res.status).toBe(401);
  });
});

describe('여행 기록 — 어디였는지 다시 묻지 않는다(§27)', () => {
  const create = (body: unknown) =>
    api.createMemory(new Request('http://localhost/api/v1/trips/trip-1/memories?now=19:30',
      auth({ method: 'POST', body: JSON.stringify(body) })), 'trip-1');

  it('시각으로 일정을 자동 연결하고 왜 그렇게 붙였는지 말한다', async () => {
    const res = await create({ type: 'PHOTO', assetRefs: ['ph1', 'ph2'] });
    expect(res.status).toBe(200);
    const body = (await res.json()) as MemoryCreateResponse;
    expect(body.event.type).toBe('PHOTO');
    expect(body.event.assetRefs).toEqual(['ph1', 'ph2']);
    expect(body.association.activityId).toBe('d0s1');   // 19:30 = 저녁 예약 진행 중
    expect(body.association.reason.length).toBeGreaterThan(0);
    expect(body.alreadyExists).toBe(false);
  });

  it('클라이언트가 보낸 activityId를 그대로 믿지 않는다', async () => {
    const body = (await (await create({ type: 'NOTE', caption: '메모', activityId: 'd9s9' })).json()) as MemoryCreateResponse;
    expect(body.event.activityId).not.toBe('d9s9');
  });

  it('오프라인에서 만든 기록이 온라인 복귀 후 두 번 올라가지 않는다(§57)', async () => {
    const first = (await (await create({ type: 'NOTE', caption: '메모', clientKey: 'local-1' })).json()) as MemoryCreateResponse;
    const again = (await (await create({ type: 'NOTE', caption: '메모', clientKey: 'local-1' })).json()) as MemoryCreateResponse;
    expect(again.alreadyExists).toBe(true);
    expect(again.event.id).toBe(first.event.id);
    expect(store.memories).toHaveLength(1);
  });

  it('알 수 없는 종류는 400', async () => {
    expect((await create({ type: 'VIDEO' })).status).toBe(400);
  });

  it('기록을 일정과 나란히 놓아 돌려준다', async () => {
    await create({ type: 'PHOTO', assetRefs: ['a'] });
    await create({ type: 'NOTE', caption: '좋았다' });
    const res = await api.memories(new Request('http://localhost/api/v1/trips/trip-1/memories', auth()), 'trip-1');
    const body = (await res.json()) as MemoryListResponse;
    expect(body.events).toHaveLength(2);
    expect(body.timeline.length).toBeGreaterThan(0);
    expect(body.timeline[0].photos + body.timeline[0].notes).toBeGreaterThan(0);
  });

  it('사진 원본을 서버에 담지 않는다 — 식별자만 남는다(§76.6)', async () => {
    const body = (await (await create({ type: 'PHOTO', assetRefs: ['local-identifier-1'] })).json()) as MemoryCreateResponse;
    const text = JSON.stringify(body);
    expect(text).toContain('local-identifier-1');
    expect(text).not.toContain('base64');
    expect(text).not.toContain('data:image');
  });
});

describe('GET /api/v1/trips/:tripId/days/:dayIndex — 일정 화면이 쓰는 하루치', () => {
  it('그 날의 흐름을 값으로 준다 — 라벨이 아니라', async () => {
    const res = await api.dayPlan(new Request('https://x/api/v1/trips/trip-1/days/0', auth()), 'trip-1', 0);
    expect(res.status).toBe(200);
    const body = (await res.json()) as DayPlanResponse;
    expect(body.day.index).toBe(0);
    expect(body.dayCount).toBe(2);
    expect(body.trip.id).toBe('trip-1');
    // 캐시에 없는 구간은 추정이다 — 화면이 '예상'이라 말할 수 있게 실어 보낸다
    expect(body.travelTimeSource).toBe('STRAIGHT_LINE_ESTIMATE');
    expect(body.day.spots[1].incomingLeg?.path).toBeNull();
    expect(body.day.spots[1].bookedAtMinutes).toBe(19 * 60);
    expect(typeof body.day.totals.travelMinutes).toBe('number');
  });

  it('로그인하지 않으면 401이다', async () => {
    const res = await api.dayPlan(new Request('https://x/api/v1/trips/trip-1/days/0'), 'trip-1', 0);
    expect(res.status).toBe(401);
  });

  it('없는 여행은 404, 없는 일자도 404 — 지어내지 않는다', async () => {
    const missingTrip = await api.dayPlan(new Request('https://x/y', auth()), 'nope', 0);
    expect(missingTrip.status).toBe(404);

    const missingDay = await api.dayPlan(new Request('https://x/y', auth()), 'trip-1', 9);
    expect(missingDay.status).toBe(404);
    expect((await missingDay.json()).error).toBe('DAY_NOT_FOUND');
  });
});

// ── 구간 캐시 배선 ──
// 여기서 지키는 것: **응답을 경로 조회에 묶지 않는다.** 이미 조회된 것만 실어 보내고,
// 없는 것은 응답 뒤에 채운다. 캐시가 아예 없어도(키 없음) 예전과 같은 답이 나온다.
/** 구간 캐시를 가진 핸들러 — 무엇을 읽고 무엇을 채웠는지 그대로 들고 있는다 */
function withLegs(cache: Record<string, { sec?: number; m?: number; path?: string }>, pending = 0) {
  const filled: number[] = [];
  const read: number[] = [];
  const waited: number[] = [];
  let readWhole = 0;
  let filledWhole = 0;
  const handlers = createHandlers({
    gatewayFor: (token) => (token === TOKEN ? gatewayOf(store) : null),
    now: () => NOW,
    legs: {
      async read(_trip, dayIndex, waitMs) { read.push(dayIndex); waited.push(waitMs ?? 0); return { cache, pending }; },
      async readTrip() { readWhole += 1; return { cache, pending }; },
      fillLater(_trip, dayIndex) { filled.push(dayIndex); },
      fillTripLater() { filledWhole += 1; }
    }
  });
  return { handlers, filled, read, waited, whole: () => ({ read: readWhole, filled: filledWhole }) };
}

describe('구간 캐시 — 읽기는 응답 전, 채우기는 응답 뒤', () => {
  it('조회된 구간이 있으면 그 값으로 답한다', async () => {
    // 숙소 → 저녁 예약, 그리고 숙소 복귀. 둘 다 조회돼야 하루 전체가 도로다
    const { handlers, read } = withLegs({
      [lib.legKey(P(40.40), P(40.41), 'car')]: { sec: 1200, m: 9000, path: 'enc' },
      [lib.legKey(P(40.41), P(40.40), 'car')]: { sec: 1100, m: 9000, path: 'back' }
    });
    const body = (await (await handlers.dayPlan(new Request('https://x/y', auth()), 'trip-1', 0)).json()) as DayPlanResponse;
    expect(read).toEqual([0]);
    expect(body.travelTimeSource).toBe('ROUTED');
    const leg = body.day.spots[1].incomingLeg!;
    expect(leg).toMatchObject({ source: 'ROUTED', minutes: 20, distanceKm: 9, path: 'enc' });
  });

  it('하루치를 주고 나서 못 채운 구간을 채운다', async () => {
    const { handlers, filled } = withLegs({});
    await handlers.dayPlan(new Request('https://x/y', auth()), 'trip-1', 1);
    expect(filled).toEqual([1]);
  });

  it('"지금"도 같은 캐시를 쓰고, 본 날짜를 채운다', async () => {
    const { handlers, filled } = withLegs({ [lib.legKey(P(40.40), P(40.41), 'car')]: { sec: 1200, m: 9000, path: 'enc' } });
    const body = (await (await handlers.today(new Request('https://x/y?day=0', auth()), 'trip-1')).json()) as TodayResponse;
    expect(body.travelTimeSource).toBe('ROUTED');
    expect(filled).toEqual([body.day.index]);
  });

  it('travel-state도 같은 캐시로 계산한다 — 서버 워커와 잠금화면 내용이 갈리지 않게', async () => {
    // 2026-12-28 검토: 이 라우트만 캐시 없이 직선 추정이라, 같은 문서·같은 시각에 워커(도로)와 stateVersion이 번갈아 바뀌었다
    const { handlers, read, waited, filled } = withLegs({ [lib.legKey(P(40.40), P(40.41), 'car')]: { sec: 1200, m: 9000, path: 'enc' } });
    const body = (await (await handlers.travelState(new Request('https://x/y?day=0', auth()), 'trip-1')).json()) as TravelStateResponse;
    expect(read).toEqual([0]);
    expect(body.today.travelTimeSource).toBe('ROUTED');
    // 여행 중 연속 호출이다 — 이미 조회된 것만 읽는다. 기다리면(대기 > 0) 읽기가 유료 조회를 일으키고 호출마다 지연이 붙는다
    expect(waited).toEqual([0]);
    expect(filled).toEqual([]);
  });

  it('캐시를 읽다 실패해도 답은 나간다 — 추정으로 떨어질 뿐이다', async () => {
    const handlers = createHandlers({
      gatewayFor: () => gatewayOf(store), now: () => NOW,
      legs: {
        async read() { throw new Error('DB 안 됨'); },
        async readTrip() { throw new Error('DB 안 됨'); },
        fillLater() {},
        fillTripLater() {}
      }
    });
    const res = await handlers.dayPlan(new Request('https://x/y', auth()), 'trip-1', 0);
    expect(res.status).toBe(200);
    expect(((await res.json()) as DayPlanResponse).travelTimeSource).toBe('STRAIGHT_LINE_ESTIMATE');
  });

  it('아직 못 채운 구간 수를 함께 준다 — 화면이 한 번 더 받아 볼지 정한다', async () => {
    const { handlers } = withLegs({}, 3);
    const body = (await (await handlers.dayPlan(new Request('https://x/y', auth()), 'trip-1', 0)).json()) as DayPlanResponse;
    expect(body.legsPending).toBe(3);
  });

  it('채울 것이 없으면 0이다 — 기다릴 이유가 없는데 기다리게 하지 않는다', async () => {
    const { handlers } = withLegs({}, 0);
    const body = (await (await handlers.dayPlan(new Request('https://x/y', auth()), 'trip-1', 0)).json()) as DayPlanResponse;
    expect(body.legsPending).toBe(0);
  });

  it('하루치를 주기 전에 잠깐 기다린다 — 처음 여는 날에도 도로가 보이게', async () => {
    const { handlers, waited } = withLegs({}, 2);
    await handlers.dayPlan(new Request('https://x/y', auth()), 'trip-1', 0);
    expect(waited[0]).toBe(LEG_WAIT_MS);
    // 상한이 길면 업스트림이 느린 날 화면이 그만큼 늦어진다 — 못 채운 것은 legsPending이 알린다
    expect(LEG_WAIT_MS).toBeLessThanOrEqual(1000);
  });

  it('구간 캐시가 아예 없는 배포에서도 0이다', async () => {
    const plain = createHandlers({ gatewayFor: () => gatewayOf(store), now: () => NOW });
    const body = (await (await plain.dayPlan(new Request('https://x/y', auth()), 'trip-1', 0)).json()) as DayPlanResponse;
    expect(body.legsPending).toBe(0);
  });
});

describe('GET /api/v1/trips/:tripId/routes — 여행 전체 동선', () => {
  it('모든 날의 구간을 한 번에 준다 — 하루씩 받으면 왕복이 날 수만큼이다', async () => {
    const { handlers, whole } = withLegs({});
    const res = await handlers.tripRoutes(new Request('https://x/y', auth()), 'trip-1');
    expect(res.status).toBe(200);
    const body = (await res.json()) as TripRoutesResponse;

    expect(body.days).toHaveLength(2);
    expect(body.days[0].spots.map((s) => s.name)).toEqual(['숙소', '저녁 예약']);
    expect(body.days[0].legs.length).toBeGreaterThan(0);
    expect(whole().read).toBe(1);
    expect(whole().filled).toBe(1);
  });

  it('조회된 구간은 경로를, 아닌 구간은 null을 준다 — 없는 길을 지어내지 않는다', async () => {
    const key = lib.legKey(P(40.40), P(40.41), 'car');
    const { handlers } = withLegs({ [key]: { sec: 1200, m: 9000, path: 'enc' } });
    const body = (await (await handlers.tripRoutes(new Request('https://x/y', auth()), 'trip-1')).json()) as TripRoutesResponse;

    const legs = body.days[0].legs;
    expect(legs[0]).toMatchObject({ path: 'enc', source: 'ROUTED' });
    expect(legs.some((l) => l.path === null && l.source === 'STRAIGHT_LINE_ESTIMATE')).toBe(true);
    // 하나라도 추정이면 맨 위는 추정이다
    expect(body.travelTimeSource).toBe('STRAIGHT_LINE_ESTIMATE');
  });

  it('로그인해야 하고, 없는 여행은 404다', async () => {
    const { handlers } = withLegs({});
    expect((await handlers.tripRoutes(new Request('https://x/y'), 'trip-1')).status).toBe(401);
    expect((await handlers.tripRoutes(new Request('https://x/y', auth()), 'nope')).status).toBe(404);
  });
});

describe('GET /costs — 여행 전체 비용의 인증·범위', () => {
  it('로그인하지 않았거나 볼 수 없는 여행은 비용도 반환하지 않는다', async () => {
    expect((await api.tripCosts(new Request('https://x/costs'), 'trip-1')).status).toBe(401);
    expect((await api.tripCosts(new Request('https://x/costs', auth()), 'missing')).status).toBe(404);
  });
  it('읽기 전용 멤버도 같은 revision의 일별·분류별 비용을 읽고 저장하지 않는다', async () => {
    const row = store.rows.get('trip-1')!;
    row.role = 'VIEWER';
    const before = JSON.stringify(row);
    const response = await api.tripCosts(new Request('https://x/costs', auth()), 'trip-1');
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.revision).toBe(3);
    expect(body.days).toHaveLength(2);
    expect(body.categories.map((c: { kind: string }) => c.kind)).toEqual(['FLIGHT', 'STAY', 'RENT', 'TRANSIT', 'FOOD', 'SHOPPING', 'TICKET', 'TRANSPORT', 'OTHER']);
    expect(body.fxSource).toBe('FALLBACK');
    expect(body.totalKRW).toBe(body.categories.reduce((sum: number, c: { totalKRW: number }) => sum + c.totalKRW, 0));
    expect(JSON.stringify(row)).toBe(before);
  });
});

describe('환율 — 서버가 받은 것을 응답에 싣는다(2026-09-18)', () => {
  const snapshot = { rates: { KRW: 1, USD: 1400, EUR: 1550, JPY: 9.3, CNY: 199 }, source: 'API' as const, asOf: '2026-09-18' };
  const withFx = () => createHandlers({
    gatewayFor: (token) => (token === TOKEN ? gatewayOf(store) : null), now: () => NOW,
    fx: { read: async () => snapshot }
  });

  it('전체 비용은 받은 환율로 환산하고 출처·기준일을 하루치 상세에도 같이 싣는다', async () => {
    const res = await withFx().tripCosts(new Request('https://x/costs', auth()), 'trip-1');
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.fxSource).toBe('API');
    expect(body.fxAsOf).toBe('2026-09-18');
    expect(body.fxRates.USD).toBe(1400);
    expect(body.days[0].cost.details.fxSource).toBe('API');
    expect(body.days[0].cost.details.fxAsOf).toBe('2026-09-18');
    expect(body.days[0].cost.details.fxRates.USD).toBe(1400);
  });

  it('하루치도 같은 환율을 쓴다', async () => {
    const res = await withFx().dayPlan(new Request('https://x/api/v1/trips/trip-1/days/0', auth()), 'trip-1', 0);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.day.totals.cost.details.fxSource).toBe('API');
    expect(body.day.totals.cost.details.fxAsOf).toBe('2026-09-18');
    expect(body.day.totals.cost.details.fxRates.USD).toBe(1400);
  });

  it('환율 서비스가 던져도 비용은 나온다 — 근사값이라고 말할 뿐이다', async () => {
    const broken = createHandlers({
      gatewayFor: (token) => (token === TOKEN ? gatewayOf(store) : null), now: () => NOW,
      fx: { read: async () => { throw new Error('upstream'); } }
    });
    const body = await (await broken.tripCosts(new Request('https://x/costs', auth()), 'trip-1')).json();
    expect(body.fxSource).toBe('FALLBACK');
    expect(body.fxAsOf).toBeNull();
  });

  it('주입하지 않으면 지금까지처럼 근사값이다', async () => {
    const body = await (await api.tripCosts(new Request('https://x/costs', auth()), 'trip-1')).json();
    expect(body.fxSource).toBe('FALLBACK');
  });
});

describe('결제 상태는 사용자가 확인한 표시 — 날짜만으로 자동 완료하지 않는다', () => {
  const withBookings = (bookings: unknown[], costItems: unknown[] = []) => {
    const row = store.rows.get('trip-1')!;
    store.rows.set('trip-1', { ...row, data: { ...row.data, bookings, costItems } });
  };
  const lines = (body: { prep: { items: { key: string; payState: string; paidOn: string | null }[] } }) =>
    Object.fromEntries(body.prep.items.map((i) => [i.key, [i.payState, i.paidOn]]));

  it('날짜와 무관하게 명시적 결제 상태를 하루치와 총액에 똑같이 반영한다', async () => {
    // NOW = 2026-09-01 13:00 Asia/Seoul → 오늘은 2026-09-01
    withBookings([
      { id: 'htl', type: 'hotel', title: '호텔', price: 200000, start: '2026-09-01', end: '2026-09-02', paidOn: '2026-09-01' },
      { id: 'fly', type: 'flight', title: '항공', price: 300000, payState: 'PAID', paidOn: '2026-09-15' },
      { id: 'car', type: 'car', title: '렌터카', price: 90000, start: '2026-09-01', end: '2026-09-01', payState: 'PAID' }
    ], [{ id: 'ins', title: '보험', kind: 'OTHER', amount: 20000, paidOn: '2026-08-20' }]);
    const body = await (await api.tripCosts(new Request('https://x/costs', auth()), 'trip-1')).json();
    expect(lines(body)).toEqual({
      htl: ['RESERVED', '2026-09-01'],     // 날짜만으로 완료하지 않는다
      fly: ['PAID', '2026-09-15'],         // 명시적으로 확인한 상태가 이긴다
      car: ['PAID', null],                // 결제일이 없으면 손으로 고른 표시
      ins: ['NONE', '2026-08-20']
    });
    // 하루치도 같은 오늘로 같은 답을 낸다
    const day0 = body.days[0].cost.details.items.find((i: { key: string }) => i.key === 'htl');
    expect(day0.payState).toBe('RESERVED');
    expect(day0.paidOn).toBe('2026-09-01');
  });

  it('기기가 날짜를 바꿔도 실제 결제를 확인하지 않은 예약은 완료되지 않는다', async () => {
    withBookings([{ id: 'htl', type: 'hotel', title: '호텔', price: 200000, start: '2026-09-01', end: '2026-09-02', paidOn: '2026-09-01' }]);
    const before = await (await api.tripCosts(new Request('https://x/costs?date=2026-08-31', auth()), 'trip-1')).json();
    expect(lines(before).htl).toEqual(['RESERVED', '2026-09-01']);
    const plan = await (await api.dayPlan(new Request('https://x/api/v1/trips/trip-1/days/0?date=2026-08-31', auth()), 'trip-1', 0)).json();
    const share = plan.day.totals.cost.details.items.find((i: { key: string }) => i.key === 'htl');
    expect(share.payState).toBe('RESERVED');
    const after = await (await api.dayPlan(new Request('https://x/api/v1/trips/trip-1/days/0?date=2026-09-02', auth()), 'trip-1', 0)).json();
    expect(after.day.totals.cost.details.items.find((i: { key: string }) => i.key === 'htl').payState).toBe('RESERVED');
  });
});
