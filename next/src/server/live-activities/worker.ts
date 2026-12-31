import lib from '@legacy/lib.js';
import type { TravelStateResponse } from '@/features/trip-state/domain/contract';
import { buildTravelState } from '@/features/trip-state/domain/travelState';
import { resolveDayIndex, type TripDoc } from '@/features/trip-state/domain/todayView';
import { resolveArrivedActivityId } from '@/features/trip-state/domain/arrivalEvidence';
import type { LegCache } from '@/features/itinerary/domain/types';
import { resolveClock } from '@/features/trip-state/services/handlerKit';
import { LIVE_ACTIVITY_LEASE_MS, type LiveActivityRepository, type LiveActivitySender } from './types';

/** 상태 지문에서 문서 버전(`-r<revision>`)을 뗀 것 — 화면에 보이는 것이 같은지만 본다 */
export function displayFingerprint(stateVersion: string | null): string | null {
  return stateVersion == null ? null : stateVersion.replace(/-r\d+$/, '');
}

/** 일정과 현재 장소 안내의 다음 경계. 일자 계산에 24시간을 더하지 않는다(DST). */
export function nextLiveActivityBoundary(state: TravelStateResponse, now: Date): Date | null {
  const day = state.today.day;
  const times: number[] = [];
  const addISO = (iso: string | null | undefined) => {
    const time = iso ? Date.parse(iso) : NaN;
    if (Number.isFinite(time) && time > now.getTime()) times.push(time);
  };
  const add = (minutes: number) => addISO(lib.zonedMinutesToISOString(day.date, Math.round(minutes), day.timeZone || 'UTC'));
  for (const activity of state.today.activities) {
    if (activity.status === 'COMPLETED' || activity.status === 'SKIPPED') continue;
    add(activity.startMinutes);
    add(activity.endMinutes);
  }
  if (state.departure) add(state.departure.leaveMinutes);
  const focus = state.liveActivity.nowFocus;
  addISO(focus?.switchAtISO);
  addISO(focus?.next?.leaveAtISO);
  addISO(focus?.currentStay?.expiresAtISO);
  add(1440);
  return times.length ? new Date(Math.min(...times)) : null;
}

/** 호출당 bounded batch. HTTP2 재시도는 여기서 예약하며 sleep하지 않는다. */
export async function runLiveActivityBatch(deps: {
  repo: LiveActivityRepository; send: LiveActivitySender; now?: () => Date;
  cachedLegs?: (trip: TripDoc, dayIndex: number) => Promise<LegCache>;
}): Promise<{ sent: number; failed: number }> {
  const stats = { sent: 0, failed: 0 };
  const claimedAt = deps.now?.() ?? new Date();
  const leaseDeadline = claimedAt.getTime() + LIVE_ACTIVITY_LEASE_MS;
  const claims = await deps.repo.claimDue(claimedAt, 10);
  // 전송 timeout(10초)보다 긴 30초 lease 안에 끝내도록 최대 10건을 함께 처리한다.
  const results = await Promise.allSettled(claims.map(async claim => {
    let now = deps.now?.() ?? new Date();
    try {
      if (claim.expiresAt <= now) { await deps.repo.discard(claim, now); return; }
      if (now.getTime() >= leaseDeadline) {
        await deps.repo.retry(claim, now, 'LeaseExpired'); return;
      }
      let delivery = await deps.repo.delivery(claim, now);
      if (!delivery) { await deps.repo.discard(claim, now); return; }
      now = deps.now?.() ?? new Date();
      if (now.getTime() >= leaseDeadline) {
        await deps.repo.retry(claim, now, 'LeaseExpired'); return;
      }
      let clock = resolveClock(delivery.document, null, new URL('http://worker.invalid'), now);
      const cacheDay = resolveDayIndex(delivery.document, clock.todayISO);
      const legCache = await deps.cachedLegs?.(delivery.document, cacheDay) ?? {};
      now = deps.now?.() ?? new Date();
      if (now.getTime() >= leaseDeadline) {
        await deps.repo.retry(claim, now, 'LeaseExpired'); return;
      }
      // 캐시를 기다리는 사이 도착/이탈·종료·토큰 회전이 lease를 바꿨으면 옛 상태를 보내지 않는다.
      const latest = await deps.repo.delivery(claim, now);
      if (!latest) { await deps.repo.discard(claim, now); return; }
      now = deps.now?.() ?? new Date();
      if (now.getTime() >= leaseDeadline || claim.expiresAt <= now) {
        await deps.repo.retry(claim, now, 'LeaseExpired'); return;
      }
      if (latest.revision !== delivery.revision) {
        await deps.repo.complete(claim, now, claim.lastStateVersion); return;
      }
      delivery = latest;
      clock = resolveClock(delivery.document, null, new URL('http://worker.invalid'), now);
      if (cacheDay !== resolveDayIndex(delivery.document, clock.todayISO)) {
        // 조회 중 자정을 넘었으면 새 날의 캐시로 다음 tick에 계산한다.
        await deps.repo.complete(claim, now, claim.lastStateVersion); return;
      }
      const state = buildTravelState({ tripId: delivery.tripId, trip: delivery.document, revision: delivery.revision,
        updatedAt: delivery.updatedAt, ...clock, generatedAt: now.toISOString(), jTone: delivery.jTone, travelMode: true, legCache,
        arrivedActivityId: resolveArrivedActivityId({ trip: delivery.document, revision: delivery.revision,
          ...clock, arrival: delivery.arrival ?? null, legCache }) });
      const shouldEnd = state.liveActivity.shouldEnd === true;
      const boundary = shouldEnd ? null : nextLiveActivityBoundary(state, now);
      // 시간 경계에는 즉시, 다른 기기의 일정 수정은 최대 1분 뒤 확인한다. 외부 경로 제공자는 호출하지 않는다.
      const nextAt = new Date(Math.min(claim.expiresAt.getTime(), now.getTime() + 60_000, boundary?.getTime() ?? Infinity));
      if (!shouldEnd && state.stateVersion === claim.lastStateVersion) {
        await deps.repo.complete(claim, nextAt, state.stateVersion); return;
      }
      const content = shouldEnd ? { ...state.liveActivity, status: 'COMPLETED' as const,
        nextTitle: '일정 안내 종료', nextStartISO: null, travelMinutes: null, departureText: null,
        fixedTitle: null, fixedStartISO: null, scheduleElapsed: false, nowFocus: undefined } : state.liveActivity;
      // 지문 끝의 `-r<revision>`만 달라졌으면 화면에 보이는 것은 그대로다(다른 날의 메모·비용을 고친 저장) —
      // 도착 보고가 쓸 대상의 문서 버전만 새로 싣는 것이라 급하지 않다. 우선순위 10은 시간당 예산이 있어
      // 일행이 편집을 이어가는 동안 분마다 쓰면 정작 출발 안내가 늦게 닿는다(2026-12-29 검토).
      const quiet = !shouldEnd && displayFingerprint(state.stateVersion) === displayFingerprint(claim.lastStateVersion);
      const result = await deps.send(delivery, { state: content, event: shouldEnd ? 'end' : 'update', at: now,
        staleAt: boundary, expiresAt: claim.expiresAt, ...(quiet ? { priority: 5 as const } : {}) });
      if (result.ok) {
        stats.sent++;
        if (shouldEnd) await deps.repo.discard(claim, now);
        else await deps.repo.complete(claim, nextAt, state.stateVersion);
      }
      else if (result.invalidToken) await deps.repo.discard(claim, now);
      else {
        stats.failed++;
        if (result.permanent) await deps.repo.complete(claim, claim.expiresAt, claim.lastStateVersion, result.reason);
        else await deps.repo.retry(claim, new Date(Math.min(claim.expiresAt.getTime(), now.getTime()
          + Math.max(5_000, result.retryAfterMs ?? Math.min(300_000, 30_000 * 2 ** Math.min(4, claim.failures))))), result.reason);
      }
    } catch {
      stats.failed++;
      // DB·전송 예외는 토큰·문서를 포함할 수 있다. 고정 코드만 저장한다.
      await deps.repo.retry(claim, new Date(Math.min(claim.expiresAt.getTime(), now.getTime() + 30_000)), 'WorkerError');
    }
  }));
  if (results.some(result => result.status === 'rejected')) throw new Error('WorkerError');
  return stats;
}
