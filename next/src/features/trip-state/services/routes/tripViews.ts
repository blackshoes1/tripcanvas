// 여행을 읽어 계산해 보여 주는 라우트 — 목록 · 지금 · 하루치 · 전체 동선 · 비용 · 여행 상태.
import type {
  ApiError, ApiErrorCode, BookingCandidate, BookingListResponse, DeviceRegistration,
  ImportCommitResponse, ImportPreviewResponse, MemoryCreateResponse, MemoryEvent, MemoryListResponse,
  MutationResponse, NotificationPlanItem, PlanPreviewResponse, TodayResponse, TravelStateResponse, TripListResponse
} from '../../domain/contract';
import { CONTRACT_SCHEMA_VERSION } from '../../domain/contract';
import { buildTravelState } from '../../domain/travelState';
import { buildDayPlanView } from '../../domain/dayPlanView';
import { buildTripCosts } from '../../domain/tripCostsView';
import { buildTripRoutes } from '../../domain/tripRoutesView';
import { computeToday, resolveDayIndex, summarizeTrip } from '../../domain/todayView';
import type { LegCache } from '@/features/itinerary/domain/types';
import lib from '@legacy/lib.js';
import { LEG_WAIT_MS, fail, ok, readDayIndex, readMinutes, resolveClock, type HandlerKit, type TripRow } from '../handlerKit';

export function createTripViewsHandlers(kit: HandlerKit) {
  const { deps, now, auth, withTrip, todayFor, arrivedActivityFor, fxFor, legCacheFor, readBody } = kit;

  /** GET /api/v1/trips — 여행 목록. 삭제(tombstone)된 여행은 빼고, 최근 수정 순. */
  async function trips(request: Request): Promise<Response> {
    const gateway = await auth(request);
    if (gateway instanceof Response) return gateway;
    let rows: TripRow[];
    try { rows = await gateway.listTrips(); } catch { return fail('UPSTREAM_ERROR'); }
    const stamp = now().toISOString().slice(0, 10);
    const body: TripListResponse = {
      schemaVersion: CONTRACT_SCHEMA_VERSION,
      trips: rows.filter((r) => !r.deleted_at).map((r) => summarizeTrip(r, stamp))
    };
    return ok(body);
  }

  /** GET /api/v1/trips/:tripId/today */
  async function today(request: Request, tripId: string): Promise<Response> {
    return withTrip(request, tripId, async ({ gateway, row }) => {
      const url = new URL(request.url);
      const response = await todayFor(gateway, row, url);
      // "지금" 화면도 그 날의 구간을 쓴다 — 여기서도 못 채운 것을 응답 뒤에 채운다.
      deps.legs?.fillLater(row.data, response.day.index, gateway.userId);
      return ok(response);
    });
  }

  /**
   * GET /api/v1/trips/:tripId/days/:dayIndex — 그 날 전체가 어떻게 흐르는가.
   *
   * Today가 "지금 무엇을"이라면 이쪽은 일정 화면이 쓰는 하루치다. 계산은 전부
   * `buildDayPlanView`(그 안은 `dayView.ts` → `lib.js`)가 하고 여기서는 권한과 모양만 본다.
   */
  async function dayPlan(request: Request, tripId: string, dayIndex: number): Promise<Response> {
    return withTrip(request, tripId, async ({ gateway, row }) => {
      const stamp = now().toISOString().slice(0, 10);
      // 기존 날짜 인자는 Today와 같은 시계로 전달한다. 결제 상태는 명시적으로 확인한 표시다.
      const clock = resolveClock(row.data, dayIndex, new URL(request.url), now());
      const [legs, fx] = await Promise.all([legCacheFor(row.data, dayIndex, gateway.userId), fxFor()]);
      const body = buildDayPlanView({
        trip: row.data, di: dayIndex,
        summary: summarizeTrip(row, stamp), generatedAt: now().toISOString(),
        legCache: legs.cache, legsPending: legs.pending, fx, todayISO: clock.todayISO
      });
      // 없는 날을 지어내지 않는다 — 여행은 있는데 그 일자가 없으면 404다.
      if (!body) return fail('DAY_NOT_FOUND');
      // 못 채운 구간은 응답을 보낸 뒤에 채운다. 기다리면 그만큼 화면이 늦는다.
      deps.legs?.fillLater(row.data, dayIndex, gateway.userId);
      return ok(body);
    });
  }

  /**
   * GET /api/v1/trips/:tripId/routes — 여행 **전체**의 동선.
   *
   * 일자별 지도는 `days/:i`로 충분하지만, 전체를 한 화면에 보려면 며칠치를 한 번에 받아야 한다
   * (14일 여행을 하루씩 받으면 왕복이 14번이다). 그리는 데 필요한 것만 담는다.
   */
  async function tripRoutes(request: Request, tripId: string): Promise<Response> {
    return withTrip(request, tripId, async ({ gateway, row }) => {

      // 전체를 보겠다고 한 순간이므로 여기서는 여행 전부를 채운다(상한까지만 기다린다).
      let legs = { cache: {} as LegCache, pending: 0 };
      if (deps.legs) {
        try { legs = await deps.legs.readTrip(row.data, LEG_WAIT_MS, gateway.userId); } catch { /* 추정으로 나간다 */ }
      }
      const stamp = now().toISOString().slice(0, 10);
      const body = buildTripRoutes({
        trip: row.data, summary: summarizeTrip(row, stamp), generatedAt: now().toISOString(),
        legCache: legs.cache, legsPending: legs.pending
      });
      deps.legs?.fillTripLater(row.data, gateway.userId);
      return ok(body);
    });
  }

  async function tripCosts(request: Request, tripId: string): Promise<Response> {
    return withTrip(request, tripId, async ({ gateway, row }) => {

      // 전체를 보겠다고 한 순간이므로 여기서는 여행 전부를 채운다(상한까지만 기다린다).
      let legs = { cache: {} as LegCache, pending: 0 };
      if (deps.legs) {
        try { legs = await deps.legs.readTrip(row.data, LEG_WAIT_MS, gateway.userId); } catch { /* 추정으로 나간다 */ }
      }
      const clock = resolveClock(row.data, null, new URL(request.url), now());
      const body = buildTripCosts(row.data, legs.cache, row.revision, await fxFor(), clock.todayISO);
      deps.legs?.fillTripLater(row.data, gateway.userId);
      return ok(body);
    });
  }

  /**
   * GET /api/v1/trips/:tripId/travel-state
   * 여행 중 iOS가 쓰는 단 하나의 조회(§57). Today + Trip Pulse + 출발 계획 + 알림 계획 +
   * 잠금화면/위젯 압축 상태를 한 번에 준다 — 연속 호출은 그대로 배터리다.
   *
   * 위치(lat/lng)는 이번 계산에만 쓰고 저장하지 않는다(§55).
   * markSent=1이면 돌려준 알림을 '보낸 것'으로 기록해 다음 호출에서 빠진다.
   */
  async function travelState(request: Request, tripId: string): Promise<Response> {
    return withTrip(request, tripId, async ({ gateway, row }) => {

      const url = new URL(request.url);
      const dayIndex = readDayIndex(url);
      const clock = resolveClock(row.data, dayIndex ?? null, url, now());
      const [dismissed, sentKeys] = await Promise.all([
        gateway.listDismissed(tripId, clock.todayISO).catch((): string[] => []),
        gateway.listSentNotificationKeys(tripId, clock.todayISO).catch((): string[] => [])
      ]);

      // 서버 워커와 같은 구간 캐시로 계산한다(2026-12-28 검토). 전에는 여기만 캐시 없이 직선 추정이라 같은 문서·같은 시각에
      // 워커는 도로, 앱은 추정으로 잠금화면을 그려 내용과 stateVersion이 번갈아 바뀌었다.
      // ⚠️ 워커처럼 **이미 조회된 것만** 읽는다(대기 0). `legCacheFor`는 못 채운 구간을 기다리며 유료 조회를 일으키는데,
      //    여기는 여행 중 연속으로 불리는 길이라 호출마다 지연(최대 LEG_WAIT_MS)과 조회가 붙는다. 채우기는 일정·지금 화면의 몫이다.
      const legDay = resolveDayIndex(row.data, clock.todayISO, dayIndex);
      const legs = deps.legs
        ? await deps.legs.read(row.data, legDay, 0, gateway.userId).catch(() => ({ cache: {} as LegCache, pending: 0 }))
        : { cache: {} as LegCache, pending: 0 };
      const arrival = await arrivedActivityFor(gateway, row, url, clock, legs.cache);
      const response = buildTravelState({
        tripId, trip: row.data, revision: row.revision, updatedAt: row.updated_at,
        role: row.role, memberCount: row.member_count,
        todayISO: clock.todayISO, nowMinutes: clock.nowMinutes, dayIndex, dismissed,
        generatedAt: now().toISOString(), legCache: legs.cache,
        ...arrival,
        travelMode: url.searchParams.get('travelMode') === '1',
        suppressUntilMinutes: readMinutes(url.searchParams.get('suppressUntil')),
        sentNotificationKeys: sentKeys, jTone: gateway.jTone
      });

      if (url.searchParams.get('markSent') === '1' && response.notifications.length) {
        await gateway.recordNotifications(tripId, clock.todayISO,
          response.notifications.map((n: NotificationPlanItem) => ({
            kind: n.kind, dedupeKey: n.dedupeKey, stateVersion: response.stateVersion
          }))).catch(() => undefined);
      }
      return ok(response satisfies TravelStateResponse);
    });
  }

  /** 기기가 등록에 성공한 DEVICE 알림만 확인한다. 조회 및 SERVER 알림의 전달과 분리한다. */
  async function acknowledgeNotifications(request: Request, tripId: string): Promise<Response> {
    return withTrip(request, tripId, async ({ gateway }) => {
      const body = await readBody(request);
      if (body instanceof Response) return body;
      if (typeof body.stateVersion !== 'string' || !body.stateVersion || body.stateVersion.length > 128
        || !Array.isArray(body.items) || !body.items.length || body.items.length > 50) return fail('BAD_REQUEST');
      // 빈 시간 제안도 iOS가 직접 등록하는 알림이다. SERVER 알림은 이 경로에서 확인하지 않는다.
      const deviceKinds = ['departureReminder', 'fixedCommitmentReminder', 'scheduleDelay', 'emptySlotSuggestion'];
      const groups = new Map<string, { kind: string; dedupeKey: string; stateVersion: string }[]>();
      for (const item of body.items) {
        if (!item || typeof item !== 'object' || typeof item.kind !== 'string' || !deviceKinds.includes(item.kind)
          || typeof item.dedupeKey !== 'string' || item.dedupeKey.length > 512) return fail('BAD_REQUEST');
        const parts = item.dedupeKey.split('|');
        const day = parts[1] ?? '';
        const parsed = new Date(`${day}T00:00:00Z`);
        if (parts.length < 5 || parts[0] !== tripId || parts[2] !== item.kind
          || !/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== day) return fail('BAD_REQUEST');
        const group = groups.get(day) ?? [];
        if (!group.some(n => n.dedupeKey === item.dedupeKey)) group.push({ kind: item.kind, dedupeKey: item.dedupeKey, stateVersion: body.stateVersion });
        groups.set(day, group);
      }
      try { for (const [day, items] of groups) await gateway.recordNotifications(tripId, day, items); }
      catch { return fail('UPSTREAM_ERROR'); }
      return ok({ schemaVersion: CONTRACT_SCHEMA_VERSION, acknowledged: true });
    });
  }

  return { trips, today, dayPlan, tripRoutes, tripCosts, travelState, acknowledgeNotifications };
}
