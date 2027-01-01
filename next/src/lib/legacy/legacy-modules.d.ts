// 레거시 UMD 모듈(../../price.js 등)의 앰비언트 선언 — 구현은 저장소 루트의 단일 소스를 그대로 쓴다.
// 여기 선언은 engine.ts가 좁혀서 노출하는 타입의 최소 계약만 담는다.
declare module '@legacy/auth.js' {
  type User = { id: string; email: string };
  type Result = { data?: unknown; error: { code: string; message: string } | null };
  const auth: {
    DEFAULT_BASE: string;
    TOKEN_KEY: string;
    configure(options: { baseUrl: string; storage: Storage | null }): void;
    resolveProvider(): Promise<'SUPABASE' | 'TRIPCANVAS'>;
    restore(): Promise<unknown>;
    socialProviders(): string[];
    socialLabel(provider: string): string;
    socialError(): string | null;
    startSocial(provider: string): Promise<void>;
    onChange(listener: (user: User | null) => void): void;
    user(): User | null;
    getToken(): Promise<string | null>;
    signIn(credentials: { email: string; password: string }): Promise<Result>;
    signUp(credentials: { email: string; password: string }): Promise<Result>;
    signOut(): Promise<Result>;
    requestPasswordReset(email: string): Promise<Result>;
    resendVerification(email: string): Promise<Result>;
    resetPassword(token: string, password: string): Promise<Result>;
  };
  export = auth;
}

declare module '@legacy/api.js' {
  type Result<T> = { data: T | null; error: { code: string; apiCode: string; message: string } | null };
  interface TripRow {
    client_id: string; data: unknown; revision: number; deleted_at: string | null; updated_at: string;
  }
  interface CasRow {
    applied: boolean; conflict: boolean; revision: number; data: unknown; deleted_at: string | null;
  }
  const api: {
    configure(options: { baseUrl: string; getToken: () => Promise<string | null> }): void;
    me(): Promise<Result<{ trips: Array<{ id: string; role: string }> }>>;
    sync: {
      list(): Promise<Result<TripRow[]>>;
      save(id: string, document: unknown, revision: number | null, force?: boolean): Promise<CasRow>;
      tombstone(id: string, revision: number | null): Promise<CasRow>;
    };
    covers: {
      get(id: string): Promise<Result<{ revision: number; imageBase64: string | null }>>;
    };
    snapshots: {
      create(id: string, name: string): Promise<Result<unknown>>;
      list(id: string): Promise<Result<Array<{ id: number; created_at: string }>>>;
      load(id: string, snapshotId: number): Promise<Result<{ data: unknown }>>;
    };
    prices: {
      list(id: string): Promise<Result<Array<import('@/features/pricing/domain/priceSync').PriceSnapshotRow>>>;
      append(id: string, observation: unknown): Promise<Result<boolean>>;
    };
  };
  export = api;
}

declare module '@legacy/price.js' {
  const api: {
    PRICE_CFG: Readonly<Record<string, number>>;
    cancelFeeNow(b: unknown, today?: string): number;
    calcSaving(b: unknown, current: number, today?: string): { saving: number; rate: number; fee: number };
    savingWorth(sv: { saving: number; rate: number }, krwRate?: number, cfg?: unknown): boolean;
    bookingPriceStatus(b: unknown, obs: unknown[], opts?: unknown):
      { state: string; current: number; saving: number; rate: number; fee: number } | null;
    offerPrice(o: unknown): number;
    matchQuality(b: unknown, o: unknown): string;
    basisMismatch(b: unknown, basis: unknown): boolean;
    qualityWithBasis(q: string, b: unknown, basis: unknown): string;
    verificationStatus(o: unknown): string;
    offerRank(q: string, verified: boolean): number;
    decideSaving(b: unknown, offers: unknown[], opts?: unknown): {
      confirmed: { offer: unknown; saving: number; rate: number } | null;
      potential: { offer: unknown; delta: number } | null;
      fee: number;
    };
    hotelTrackState(b: unknown, rec: unknown, opts?: unknown): Record<string, unknown> | null;
    identityScore(idn: unknown, prop: unknown): number;
    tripHotelSummary(bookings: unknown[], recById: Record<string, unknown>, opts?: unknown):
      { booked: number; confirmed: number; potential: number; actual: number; count: number };
    carMatchQuality(b: unknown, o: unknown): string;
    normTransmission(v: unknown): string;
    normMileage(v: unknown): string;
    normInsurance(v: unknown): string;
    normCarClass(v: unknown): string;
  };
  export = api;
}

declare module '@legacy/lib.js' {
  const api: {
    spotChoiceSummary(spot: unknown): import('@/features/trip-state/domain/contract').DayPlanSpotChoice | null;
    spotChoiceError(spot: unknown): string | null;
    parseStorePayload(text: string | null): { ok: true; value: unknown } | { ok: false; error: string };
    /** 여행 파일·공유 링크 본문 → 검증·정규화된 여행 (크기·모양이 어긋나면 이유를 돌려준다) */
    parseTripPayload(text: string): { ok: true; value: unknown } | { ok: false; error: string };
    /** 여행 문서 검증 — 모양이 틀리면 통째로 거절한다 */
    validateTripPayload(value: unknown, options?: { maxBytes?: number }):
      { ok: true; value: unknown } | { ok: false; error: string };
    /** 붙여넣기 직접 형식 → 구조화 */
    parseDirect(text: string): { name: string; start: string; days: unknown[] };
    /** 자유로운 초안의 days를 여행 스키마 모양으로 눕힌다 (AI 응답·직접 형식 공통) */
    normalizeDraftDays(days: unknown): unknown[];
    /** 모델 응답에서 JSON 본문만 떼어낸다 (인사말·코드펜스 제거) */
    extractJson(text: string | undefined): string;
    /** 검색 질의를 좁히는 이름 단순화 ('~ 앞바다' 같은 꼬리 제거) */
    simplifyName(name: string): string;
    /** 외부 지도 링크 — 국내는 카카오맵, 해외는 구글. 찾는 기준은 kakaoId → 이름이고 좌표는 지도 선택용 */
    extMapLink(s: { name: string; city?: string; kakaoId?: string; lat: number | string; lng: number | string }): { href: string; label: string };
    normalizeTrip(t: unknown): unknown | null;
    /** 첫 방문에 심어 주는 샘플 여행 — 부를 때마다 새 객체 */
    sampleTrip(): unknown;
    normalizeBooking(b: unknown): unknown | null;
    carReturnPoint(b: unknown): { place: string; code: string };
    bookingShareOn(bookings: unknown[], iso: string, today?: string): { id: string; type: string; title: string; amount: number; cur?: string; days: number; payState: string; paidOn: string | null }[];
    /**
     * 예산에 넣을 예약만 — 일정 장소가 이미 그 금액을 들고 있으면(연결된 숙박에 비용 입력) 뺀다.
     * 기준은 일정 카드에 입력한 금액이고, 장소에 비용이 없을 때만 예약 금액을 쓴다.
     */
    budgetBookings<T>(bookings: T[], days: unknown[]): T[];
    dayEnteredCost(day: unknown, rates: Record<string, number>): number;
    parseCostAmount(text: string, currency?: string): number | null;
    hasManualTransportCost(day: unknown): boolean;
    /** 택시비 추정을 하루 비용에 넣는 날인가 — 그날 기본 수단이 택시이고 수동 교통비가 없을 때만 */
    taxiFareCounts(day: unknown): boolean;
    /** 자차 2km 미만을 걸어서 계산할 때의 걷는 거리(m)·분 — 아니면 null. 웹과 서버가 같은 규칙을 쓴다(2026-10-03) */
    shortWalkOption(mode: string | null | undefined, route: { m?: number | null; sec?: number | null } | null | undefined, a?: { lat: number; lng: number }, b?: { lat: number; lng: number }): { m: number; min: number } | null;
    tripCostSummary(trip: unknown, days: unknown[], rates: Record<string, number>, today?: string): Pick<import('@/features/trip-state/domain/contract').TripCostsResponse, 'totalKRW' | 'averagePerDayKRW' | 'categories' | 'unallocated' | 'payTotals' | 'prep' | 'onSite' | 'overview' | 'budget' | 'unknownCount' | 'transportUnpriced' | 'hasForeignCurrency'>;
    dayCostSummary(trip: unknown, di: number, input: { date: string; rates: Record<string, number>; taxi: number | null; transportUnpriced: boolean; today?: string }): import('@/features/trip/domain/costTypes').DayCostSummary;
    parseHM(t: string | undefined): number;
    hm(min: number): string;
    /** 사람이 친 시각 입력 → HH:MM (범위 밖·빈 값이면 '') */
    normHM(v: string | number | undefined): string;
    /** 그 날 장소를 도착시각 순으로 제자리 정렬 — 순서가 바뀌면 true */
    sortDayByTime(day: unknown): boolean;
    toISO(d: Date): string;
    sortTripsByCountdown<T extends { start?: string; days?: unknown[] }>(trips: T[], today: string): T[];
    haversine(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number;
    legKey(a: { lat: number; lng: number }, b: { lat: number; lng: number }, mode?: string): string;
    decodePolyline(str: string | null | undefined): { lat: number; lng: number }[];
    encodePolyline(points: { lat: number; lng: number }[]): string;
    ringPts(p: { lat: number; lng: number }, r: number): { lat: number; lng: number }[];
    zonedMinutesToISOString(isoDate: string, minutes: number, timeZone: string): string | null;
    zonedClock(ms: number, timeZone: string): { todayISO: string; nowMin: number } | null;
    inKorea(p: { lat: number; lng: number } | null | undefined): boolean;
    dayLodgings(trip: unknown, di: number): { id: string; name: string; state: 'CHECK_IN' | 'STAY' | 'CHECK_OUT' | 'CONFLICT'; night: number | null; nights: number | null }[];
    stayNights(s: unknown): number;
    localMode(mode: unknown): string;
    returnModeOf(day: unknown): string;
    isOpenAt(periods: unknown, weekday: number, min: number): boolean | null;
    dayAnchor(day: unknown): unknown;
    dayStartAnchor(days: unknown[], di: number, bookings?: unknown[]): unknown;
    /** `bookings`(여행의 예약)를 넘겨야 호텔 예약에 연결된 숙소의 박 수를 숙박 표시(`dayLodgings`)와 같이 센다 */
    dayReturnStay(days: unknown[], di: number, bookings?: unknown[]): unknown;
    /** 하루를 순차 구간과 분리 구간으로 나눈다 — **타임라인과 화면이 같은 함수로 갈라야** 한다 */
    splitSegments(day: unknown): Array<{
      split: string | null;
      from: number;
      to: number;
      branches: Array<{ key: string; who: string[]; idx: number[] }>;
    }>;
    /** 참여자 집합의 키. 비어 있으면 '*'(= 모든 여행자) */
    whoKey(spot: unknown): string;
    /** 그 장소에 머무는 시간(분). **정하지 않았으면 머무르지 않는다(0분)** — 이 판정은 lib.js 하나뿐이다 */
    stayMinutesOf(spot: unknown): number;
    /** 활동이 시작되는 시각(분). 예약이 도착보다 뒤면 기다리고, 지각이면 예약 시각을 쓰지 않는다 */
    activityStartMinute(spot: unknown, eta: number): number;
    /** 하루가 끝나는 시각(분) = 활동 시작 + 체류 + 숙소 복귀. 이동시간은 호출부가 구해서 넣는다 */
    dayEndMinutes(lastSpot: unknown, lastEta: number, backMinutes?: number | null): number;
    /** 다음 구간이 출발하는 시각(분) = 직전 장소 도착 + 예약 대기 + 체류 */
    departMinuteAfter(prevSpot: unknown, prevState: { eta: number; wait?: number } | null | undefined): number;
    computeDayJourney(
      day: unknown, opts: { legMin: (a: unknown, b: unknown, context?: { depart: number; returning?: boolean }) => number; startAnchor?: unknown; endAnchor?: unknown }
    ): { timeline: { eta: number; fixed: boolean; conflict: boolean; natural: number; wait: number }[];
      legs: { from: unknown; to: unknown; spotIndex: number; depart: number; returning?: boolean }[]; endMinutes: number; lastLocation: unknown };
    computeTimeline(
      day: unknown,
      opts: { legMin: (a: unknown, b: unknown, context: { depart: number }) => number; startAnchor?: unknown }
    ): { eta: number; fixed: boolean; conflict: boolean; natural: number; wait: number }[];
    carSpotLinks(days: unknown[]): {
      pickup: Record<string, { di: number; si: number }>;
      return: Record<string, { di: number; si: number }>;
    };
    carEventsOn(bookings: unknown[], iso: string):
      { kind: 'pickup' | 'return'; id: string; title: string; place: string; code: string; time: string }[];
    spotCatOf(s: unknown): { id: string; icon: string; name: string } | null;
    catFromKakao(groupCode: unknown): string | null;
    catFromGoogle(types: unknown, primaryType?: unknown): string | null;
    /** 카카오 주소 → 도시명 (검색 결과용) */
    cityFromKoreanAddr(addr: string | undefined): string;
    /** 카카오 지번주소 → 도시명 (POI 칩용 — cityFromKoreanAddr와 규칙이 다르다) */
    cityFromKakaoAddress(addr: string | undefined): string;
    /** 구글 Place → 표시 이름 (displayName 형태 차이·빈값 방어, 주소 폴백) */
    placeName(p: unknown): string;
    /** 구글 addressComponents → 도시명 */
    cityFromGoogle(comps: unknown): string;
    costAmountOf(item: Record<string, unknown>, field?: string): number | null;
    normalizeAdmission(value: unknown): { personalStatus?: string; note?: string } | null;
    additionalReservations(trip: { bookings?: unknown[]; days?: unknown[]; costItems?: unknown[] }):
      { source: 'SPOT' | 'DAY_COST' | 'TRIP_COST'; dayIndex: number | null; spotIndex: number | null; item: Record<string, unknown> }[];
    tripSummaryCities(days: { spots?: { city?: string }[] }[]): string[];
    /** 구글 regularOpeningHours → {d,o,c}[] (상시영업 d:-1) */
    normHours(oh: unknown): { d: number; o: number; c: number }[] | null;
    /** 검색 실패 원인 분류 */
    classifySearchErr(e: unknown): 'network' | 'quota' | 'auth' | 'error';
    /** 국내 검색인지 — 앵커가 있으면 좌표로, 없으면 질의의 한글 여부로 */
    isKoreanSearch(q: string, near?: { lat: number; lng: number } | null): boolean;
    /** IANA 시간대 문자열인지 (Asia/Tokyo 등) */
    validTimeZone(value: unknown): boolean;
    inferTimeZones(trip: unknown): (string | null)[];
    /** 무료 취소 — true(가능)·false(불가, 사람이 고른 표시가 있을 때만)·null(모름) */
    refundableOf(booking: unknown): boolean | null;
    /** 비용 계산용 일자 — 금액이 있는 숙박 예약과 연결된 숙소의 비용 칸을 뺀 사본(바꿀 것이 없으면 같은 배열) */
    effectiveCostDays<T>(days: T[], bookings?: unknown[]): T[];
    tripPeopleOf(trip: unknown): number | null;
    /** 이 장소의 금액을 내는 연결된 숙박 예약 — 없으면 null */
    spotPaidByBooking(spot: unknown, bookings?: unknown[]): Record<string, unknown> | null;
    /** 그 날의 항공편 — 항공 예약의 구간 + 일자의 옛 항공편, 출발 시각 순 */
    dayFlights(trip: unknown, di: number): { code: string; dep: string; arr: string; depAt: string; arrAt: string; bookingId: string | null }[];
    /** 여행 첫날에 도착하는 항공편의 도착 시각(HH:MM) — 없으면 '' */
    firstDayArrivalAt(trip: unknown): string;
    /** 항공편 저장 직후: 첫날 도착 시각이 달라졌으면 그날 시작 시각을 맞춘다. 바꿨으면 그 시각, 아니면 '' */
    applyArrivalStart(trip: unknown, before: string): string;
    normalizeFlightSegment(segment: unknown): { date: string; code: string; dep: string; arr: string; depAt?: string; arrAt?: string } | null;
    effectiveTimeZone(trip: unknown, di: number, inferred?: (string | null)[]): { timeZone: string; inferred: boolean };
    SPOT_CATS: readonly { id: string; icon: string; name: string }[];
    /** 장소 우선순위 3단 — 화면은 한 컨트롤, 저장은 `must`/`opt` 두 플래그다 */
    SPOT_PRIORITIES: readonly { id: 'MUST' | 'NORMAL' | 'OPT'; label: string; hint: string }[];
    spotPriorityOf(spot: unknown): 'MUST' | 'NORMAL' | 'OPT';
    applySpotPriority<T>(spot: T, level: string | null | undefined): T;
    COST_PAY_STATES: readonly string[];
    COST_CATEGORIES: readonly string[];
    costCategoryOf(spot: unknown): string;
    TC_LIMITS: Readonly<Record<string, number>>;
    TC_SCHEMA: number;
  };
  export = api;
}

declare module '@legacy/sync.js' {
  interface SyncEntryShape {
    revision: number | null;
    status: string;
    op: string;
    hash: string;
  }
  interface RemoteRow {
    client_id: string;
    data: unknown;
    revision: number | string;
    deleted_at: string | null;
  }
  interface MergeConflict {
    kind: 'remote-missing' | 'remote-deleted' | 'changed-both';
    local: unknown;
    remote: unknown;
    revision: number | null;
    deleted_at: string | null;
  }
  const api: {
    /** 저장된 메타 문자열 + v1 id 배열 → 정규화된 meta */
    loadMeta(raw: string | null, legacyIds: string[]): Record<string, SyncEntryShape>;
    sameData(a: unknown, b: unknown): boolean;
    /** 마지막으로 올린 내용의 지문 — revision만으로는 '로컬이 그 revision 그대로인지'를 알 수 없다 */
    hashTrip(value: unknown): string;
    /** 로그인 병합 — 원격이 더 새롭거나 tombstone이면 덮어쓰지 않고 conflict로 보존한다 */
    mergeForLogin(
      localTrips: unknown[], remoteRows: RemoteRow[], currentMeta: Record<string, SyncEntryShape>
    ): {
      trips: unknown[];
      actions: { kind: 'upload'; trip: { id: string } & Record<string, unknown>; force: boolean }[];
      conflicts: MergeConflict[];
      meta: Record<string, SyncEntryShape>;
    };
    beginDelete(meta: Record<string, SyncEntryShape>, id: string, op: string): SyncEntryShape;
    /** 부활한 여행은 반드시 재업로드된다 */
    undoDelete(meta: Record<string, SyncEntryShape>, id: string): SyncEntryShape;
    finishDelete(
      meta: Record<string, SyncEntryShape>, id: string, op: string, revision: number
    ): { resync: boolean; entry: SyncEntryShape };
  };
  export = api;
}

declare module '@legacy/routing.js' {
  type RoutePoint = { lat: number | string; lng: number | string };
  interface RouteResult {
    sec: number; m: number; path: string | null;
    mode?: string; est?: number; snapped?: number; taxi?: number;
  }
  const api: {
    createRoutingClient(deps: {
      fetchImpl: typeof fetch;
      googleKey: string;
      encodePolyline: (points: { lat: number; lng: number }[]) => string;
      ringPts: (p: { lat: number; lng: number }, r: number) => { lat: number; lng: number }[];
      haversine: (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => number;
      inKorea: (p: { lat: number; lng: number }) => boolean;
    }): {
      fetchLeg(a: RoutePoint, b: RoutePoint, mode: string, when?: string | null): Promise<RouteResult | null>;
    };
  };
  export = api;
}

declare module '@legacy/api/kakao-directions.js' {
  import type { LegacyNodeHandler } from '@/lib/legacy/nodeHandler';
  interface HandlerDeps {
    fetchImpl?: (url: string, init?: unknown) => Promise<unknown>;
    env?: Record<string, string | undefined>;
    now?: () => number;
    /** 서버 안에서 부르는 핸들러의 rate limit 키 — 밖의 요청('ip:…')과 섞이지 않는다 */
    rateKey?: string;
  }
  const handler: LegacyNodeHandler & {
    createHandler(deps?: HandlerDeps): LegacyNodeHandler;
    _private: { buckets: Map<string, unknown> } & Record<string, unknown>;
  };
  export = handler;
}

declare module '@legacy/api/hotel-offers.js' {
  import type { LegacyNodeHandler } from '@/lib/legacy/nodeHandler';
  interface HandlerDeps {
    fetchImpl?: (url: string, init?: unknown) => Promise<unknown>;
    env?: Record<string, string | undefined>;
    now?: () => number;
    verifiers?: unknown[];
  }
  const handler: LegacyNodeHandler & {
    createHandler(deps?: HandlerDeps): LegacyNodeHandler;
    runSearch(deps: HandlerDeps, request: unknown): Promise<unknown>;
    providerHealth(env: Record<string, string | undefined>): { id: string; role: string; status: string }[];
    _private: { buckets: Map<string, unknown>; resetProviderMemory(): void } & Record<string, unknown>;
  };
  export = handler;
}

declare module '@legacy/api/car-offers.js' {
  import type { LegacyNodeHandler } from '@/lib/legacy/nodeHandler';
  interface CarAdapter {
    id: string;
    status(): string;
    search(q: unknown): Promise<{ offers: unknown[] }>;
  }
  interface HandlerDeps {
    env?: Record<string, string | undefined>;
    adapters?: CarAdapter[];
    now?: () => number;
  }
  const handler: LegacyNodeHandler & {
    createHandler(deps?: HandlerDeps): LegacyNodeHandler;
    _private: { buckets: Map<string, unknown> } & Record<string, unknown>;
  };
  export = handler;
}

declare module '@legacy/api/track-hotel-prices.js' {
  import type { LegacyNodeHandler } from '@/lib/legacy/nodeHandler';
  interface HandlerDeps {
    fetchImpl?: (url: string, init?: unknown) => Promise<unknown>;
    env?: Record<string, string | undefined>;
  }
  const handler: LegacyNodeHandler & {
    createHandler(deps?: HandlerDeps): LegacyNodeHandler;
    _private: Record<string, unknown>;
  };
  export = handler;
}

declare module '@legacy/adaptive.js' {
  type Flexibility = 'FIXED' | 'SEMI_FIXED' | 'FLEXIBLE';
  type ActivityStatus = 'PLANNED' | 'READY' | 'IN_PROGRESS' | 'COMPLETED' | 'SKIPPED' | 'CANCELLED';
  type CommitmentType = 'FLIGHT' | 'TRAIN' | 'HOTEL' | 'RESTAURANT' | 'TOUR' | 'CAR' | 'OTHER';
  type PlanningMode = 'MANUAL' | 'ASSISTED' | 'DELEGATED';
  type EnergyLevel = 'LOW' | 'NORMAL' | 'HIGH';
  interface LatLng { lat: number; lng: number }
  interface TripItem {
    id: string; si: number; name: string; spot: Record<string, unknown>;
    eta: number; natural: number; travelIn: number; depart: number; end: number; stayMin: number;
    status: ActivityStatus; flexibility: Flexibility; type: CommitmentType; priority: number;
    location: LatLng | null; fixedAt: number | null; conflict: boolean;
  }
  interface FixedCommitment {
    id: string; itemId: string; type: CommitmentType; title: string;
    startMin: number; endMin: number; location: LatLng | null; flexibility: Flexibility;
  }
  interface FreeWindow {
    startMin: number; endMin: number; minutes: number; anchor: LatLng | null;
    afterId: string | null; beforeId: string | null; beforeFixed: boolean;
  }
  interface NextActionCandidate {
    type: string; id: string; targetId: string | null; title: string; score: number; reasons: string[];
    estimatedDuration: number; estimatedTravelTime: number; arriveMin: number; endMin: number;
    fromDay: number | null; si: number | null; spot: Record<string, unknown> | null;
  }
  interface SuggestionImpact {
    timeChangeMinutes?: number; travelTimeChangeMinutes?: number; costChange?: number;
    removedActivities?: string[]; addedActivities?: string[];
  }
  interface TripSuggestion {
    id: string; key: string; type: string; title: string; description: string; reasons: string[];
    impact: SuggestionImpact; status: string;
    action: { kind: string; si?: number | null; fromDay?: number | null; candidateId?: string; startMin?: number; drop?: string[]; keep?: string[]; bookingId?: string };
  }
  interface TripState {
    tripId: string; tripName: string; currentDay: number; todayIndex: number; dayCount: number;
    todayISO: string; weekday: number; live: boolean; nowMin: number; dayStartMin: number; dayEndMin: number;
    day: Record<string, unknown>; items: TripItem[];
    completedItems: string[]; remainingItems: string[]; skippedItems: string[];
    fixedCommitments: FixedCommitment[]; nextFixed: FixedCommitment | null;
    currentItem: TripItem | null; nextItem: TripItem | null; currentStay: TripItem | null;
    arrivedActivityId: string | null;
    currentLocation: LatLng | null; startLocation: LatLng | null; hotelLocation: LatLng | null;
    /** 다음 남은 일정 — 쉴 여유(availableMin)는 다음 고정 일정이 아니라 여기까지다 */
    freeBefore: TripItem | null;
    availableMin: number; delayMin: number; travelMinToday: number;
    planningMode: PlanningMode; energyLevel: EnergyLevel; prefs: Record<string, unknown>;
  }
  interface ReplanResult {
    needed: boolean; feasible: boolean; keep: string[]; drop: string[]; dropNames: string[];
    lateBy: number; before: string[]; after: string[]; impact: SuggestionImpact;
    /** 사람에게 말할 때 쓰는 값 — 어느 약속에 얼마나 늦는지, 빼도 남는 늦음(계약에는 lateBy만 실린다) */
    lateAt?: { id: string; name: string; atMin: number; lateBy: number } | null;
    remainingLateBy?: number;
  }
  const api: {
    ADAPT_CFG: Readonly<Record<string, number>>;
    currentDayIndex(trip: unknown, todayISO: string): number;
    /** 출발까지 남은 날. 시작 전에만 값이 있다 — 진행 중·끝난 뒤·날짜 없음은 null */
    daysUntilStart(trip: unknown, todayISO: string): number | null;
    weekdayOf(iso: string): number;
    commitmentOf(spot: unknown, day: unknown, bookings?: unknown[]): { type: CommitmentType; flexibility: Flexibility; bookingId: string | null };
    planningModeHint(trip: unknown): PlanningMode;
    buildTripState(trip: unknown, opts?: Record<string, unknown>): TripState;
    findFreeWindows(state: TripState, opts?: Record<string, unknown>): FreeWindow[];
    buildCandidates(trip: unknown, state: TripState, opts?: Record<string, unknown>): unknown[];
    rankNextActions(state: TripState, candidates: unknown[], opts?: Record<string, unknown>): NextActionCandidate[];
    generateReplan(state: TripState, opts?: Record<string, unknown>): ReplanResult;
    previewStayExtension(state: TripState, opts: { activityId: string; extraMinutes: number; legMin?: unknown }): import('@/features/trip-state/domain/stayExtension').StayExtensionResult | null;
    buildSuggestions(trip: unknown, state: TripState, opts?: Record<string, unknown>):
      { suggestions: TripSuggestion[]; windows: FreeWindow[]; replan: ReplanResult; ranked: NextActionCandidate[]; window: FreeWindow | null; empty: boolean; notice: string | null };
    /** 엔진이 묻는 이동의 수단 — 일정 화면과 같은 출처(그날 장소면 그 구간 수단, 비행기·기차 날의 시내 이동은 도시 안 수단) */
    moveModeTo(trip: unknown, day: unknown, loc: unknown): string;
    parseIntent(text: string): { energyLevel: EnergyLevel | null; prefs: Record<string, unknown>; reasons: string[]; understood: boolean };
    /** 문장 + 이미 고른 컨디션 → 이번 추천에 쓸 옵션. 컨디션은 문장이 말했을 때만 덮어쓰고, 조건은 문장이 통째로 정한다 */
    resolveIntent(text: string, base?: { energyLevel?: unknown; jTone?: string }): { energyLevel: EnergyLevel; prefs: Record<string, unknown>; reasons: string[]; understood: boolean };
    departureAdvice(state: TripState, item: TripItem | null, travelMin: number):
      { leaveMin: number; slackMin: number; level: 'EARLY' | 'NOW' | 'LATE'; text: string } | null;
    calmMoment(state: TripState, opts: { routed: boolean; needsReplan: boolean; departure: unknown }): { state: 'RELAX' | 'CHECK'; text: string } | null;
    eveningBriefDay(state: TripState): number | null;
    fillGaps(trip: unknown, state: TripState, opts?: Record<string, unknown>):
      { slots: { startMin: number; endMin: number; afterId: string | null; pick: NextActionCandidate }[]; impact: SuggestionImpact };
    planDayFlow(trip: unknown, state: TripState, opts?: Record<string, unknown>):
      { blocks: { kind: string; startMin: number; endMin?: number; title: string; segment: string; afterId?: string | null; itemId?: string; pick?: NextActionCandidate }[]; picks: NextActionCandidate[]; empty: boolean; impact: SuggestionImpact };
    suggestionKey(type: string, what: string, state: TripState): string;
    /** 일정 조정에서 빼는 곳을 어떻게 하는지 한 문장(웹 미리보기·앱 카드). 뺄 것이 없으면 null */
    replanDropNote(dropNames: string[], movesToNextDay: boolean, jTone?: string): string | null;
    // ── Travel State 계층 (출발 계획 · Trip Pulse · 알림 계획) ──
    SAFETY_BUFFER: Readonly<Record<string, number>>;
    NOTIFICATION_KINDS: Readonly<Record<string, string>>;
    safetyBufferFor(item: TripItem, opts?: Record<string, unknown>): number;
    departurePlan(state: TripState, item: TripItem | null, travelMin: number, opts?: Record<string, unknown>): {
      leaveMin: number; slackMin: number; bufferMin: number; travelMin: number;
      level: 'EARLY' | 'NOW' | 'LATE'; stage: 'UPCOMING' | 'READY_TO_LEAVE' | 'LATE_RISK';
      lateByMin: number; text: string; targetMin: number;
    } | null;
    buildNowFocus(state: TripState, opts?: { legMin?: (a: unknown, b: unknown, item: TripItem) => number; cfg?: Record<string, number> }): {
      kind: 'CURRENT_STAY' | 'FREE_TIME' | 'DEPARTURE' | 'SCHEDULE';
      currentStay: TripItem | null; next: TripItem | null;
      departure: NonNullable<ReturnType<typeof api.departurePlan>> | null;
      switchMin: number | null;
    } | null;
    tripPulse(state: TripState, replan: ReplanResult | null, departure?: unknown, opts?: Record<string, unknown>):
      { code: string; text: string; detail: string };
    stateVersion(state: TripState, extra?: { stage?: string; pulse?: string; travelMinutes?: number | null; timeZone?: string; nowFocus?: string }): string;
    notificationPlan(state: TripState, input?: {
      departure?: unknown; pulse?: unknown; replan?: unknown; suggestions?: unknown[];
      suppressUntilMin?: number; travelMode?: boolean; quiet?: boolean;
    }, opts?: Record<string, unknown>): {
      kind: string; origin: 'DEVICE' | 'SERVER'; dedupeKey: string; title: string; body: string;
      deepLink: string; targetId: string | null; priority: number; expiresAtMin: number | null;
    }[];
    pendingNotifications<T extends { dedupeKey: string }>(plan: T[], sentKeys: string[]): T[];
    suggestionExpiryMin(state: TripState, opts?: Record<string, unknown>): number;
    feedbackEntry(sug: unknown, action: string, atISO: string): { recommendationId: string; key: string; type: string; action: string; createdAt: string };
  };
  export = api;
}

declare module '@legacy/collab.js' {
  type Role = 'OWNER' | 'EDITOR' | 'VIEWER';
  interface MemberRow { id?: number | string; user_id?: string; role?: string; status?: string; display_name?: string | null; joined_at?: string | null; me?: boolean }
  interface RoleRow { role?: string }
  /** GET /api/v1/me의 여행 한 줄. supabaseTripId는 Supabase 실시간을 쓸 때만 온다 */
  interface MeTripRow { id?: string; role?: string; memberCount?: number; owner?: boolean; supabaseTripId?: string | number | null }
  interface InvitePreview { valid?: boolean; reason?: string | null; trip_name?: string | null; start_date?: string | null; day_count?: number | null; role?: string | null; expires_at?: string | null; already_member?: boolean }
  const api: {
    ROLES: readonly Role[];
    ROLE_LABEL: Readonly<Record<Role, string>>;
    COLLAB_CFG: Readonly<Record<string, number>>;
    JOIN_REASON: Readonly<Record<string, string>>;
    normRole(role: unknown): Role | null;
    /** 여행 취향 화이트리스트 — 서버(tc_norm_prefs · CollabService)와 같은 규칙 */
    normPrefs(p: unknown): Record<string, unknown>;
    canEdit(role: unknown): boolean;
    canManage(role: unknown): boolean;
    canLeave(role: unknown): boolean;
    canDelete(role: unknown): boolean;
    roleLabel(role: unknown): string;
    roleIcon(role: unknown): string;
    /** 로그아웃·역할 정보 없음(로컬 전용)은 소유자 — 혼자 쓰는 여행은 예전 그대로다 */
    roleOf(roles: Record<string, RoleRow> | null | undefined, clientId: string, signedIn: boolean): Role;
    tripRoleMap(rows: MeTripRow[] | null | undefined): Record<string, { role: Role; count: number; owner: boolean; serverId: string }>;
    memberName(m: MemberRow | null | undefined): string;
    memberSummary(members: MemberRow[] | null | undefined): { total: number; owners: number; editors: number; viewers: number; names: string[] };
    buildInviteLink(pageUrl: string, token: string): string;
    parseJoinHash(hash: string | null | undefined): string | null;
    inviteVerdict(preview: InvitePreview | null | undefined): { ok: boolean; reason: string; text: string; alreadyMember: boolean; role: Role | null };
    joinReasonText(reason: string | null | undefined): string;
    inviteRangeText(start: string | null | undefined, dayCount: number | null | undefined): string;
    isForbiddenError(err: unknown): boolean;
    /** 서버가 말한 이유가 먼저다 — 없을 때만 역할로 짐작한다 */
    forbiddenText(err: unknown, role: Role | null | undefined): string;
    /** 서버가 사람에게 쓴 문장인가(한글 포함) — 기계 토큰·원시 Postgres 영문과 구분 */
    isHumanMessage(message: string): boolean;
    readonly ACTIVITY_KINDS: readonly string[];
    /** 실시간 이벤트 하나가 **무엇을 다시 읽게 하는가**. payload를 화면 상태로 쓰지 않기 위한 단일 규칙(§41) */
    liveEffects(event: { kind?: string; mine?: boolean } | null | undefined): {
      candidates: boolean; members: boolean; pull: boolean; activity: boolean; notify: boolean;
    };
    /** 여행 취향 요약. 점수가 아니라 정리다 — 자동으로 무엇을 빼자고 하지 않는다(§62) */
    groupContext(rows: unknown[] | null | undefined, memberCount: number | null | undefined): GroupCtx;
    groupContextText(ctx: GroupCtx | null | undefined): string[];
    /** ⚠️ score는 **내부값**이다 — 화면·계약에 싣지 않는다(§21·§22) */
    consensusOf(candidate: unknown, memberCount: number | null | undefined): {
      score: number; strongSupportCount: number; oppositionCount: number;
      status: string | null; voted: number; members: number;
    };
    /** 반대 없고 두 명 이상이 말한 후보를 어느 날에 넣을지. 저장하지 않는 **미리보기**다(§79) */
    /** 참여자 지정은 편집 권한이다 — 의견이 아니라 일정 변경(§12) */
    canAssignWho(role: unknown): boolean;
    /** 참여자 칩 하나를 켜고 끈 뒤의 `spot.who`. 전원을 고르면 비운다(='모두') */
    pickWho(who: string[] | null | undefined, userId: string, allIds: string[] | null | undefined): string[];
    /** 참여자 이름표 — 나는 늘 '나'로 부르고 맨 앞에 둔다. 모르는 id는 '멤버' */
    whoLabels(who: string[] | null | undefined, members: unknown[] | null): string[];
    /** '모두' 또는 '나 · 지민'. who가 비어 있으면 모든 여행자다(§26) */
    whoText(spot: unknown, members: unknown[] | null): string;
    /** 이 일정에 내가 들어 있는가. 지정이 없으면 모두이므로 참이다 */
    includesMe(spot: unknown, myId: string | null | undefined): boolean;
    buildGroupProposal(
      candidates: unknown[] | null | undefined, days: unknown[] | null | undefined,
      memberCount: number | null | undefined, ctx?: GroupCtx | null, max?: number
    ): { headline: string; picks: ProposalPick[] } | null;
    /** §23 갈린 후보. 이름은 문장용, goers·others는 나눌 때 쓰는 id다 */
    candidateConflict(candidate: unknown, memberCount?: number | null): CandidateConflict | null;
    /** §24 세 선택지. 셋 다 실제 동작이고, 나눌 수 없으면 SPLIT의 action만 null이다 */
    conflictOptions(conflict: CandidateConflict | null | undefined): ConflictOption[];
    /** 그 반응을 남긴 사람들의 user_id — 이름이 아니라 id로 가른다(동명이인) */
    reactorIds(candidate: unknown, reaction: 'MUST' | 'OK' | 'PASS'): string[];
    /** §24의 "자유시간으로 분리"를 실제 일정으로. 저장하지 않는 **미리보기**다 */
    buildSplitPlan(
      candidate: unknown, members: unknown[] | null | undefined,
      opts?: { stayMin?: number; splitId?: string } | null
    ): SplitPlan | null;
    /** 합류 안내 한 줄. 장소를 모르면 아는 척하지 않는다 */
    reunionText(spot: unknown, when?: string): string;
    // ── 아래는 iOS 복사본(`CollabModel`)과 픽스처로 대조하는 규칙들(collabRulesParity.test.ts) ──
    REACTIONS: readonly string[];
    REACTION_LABEL: Readonly<Record<string, string>>;
    REACTION_ICON: Readonly<Record<string, string>>;
    MOOD_TEXT: Readonly<Record<string, string>>;
    CONSENSUS_TEXT: Readonly<Record<string, string>>;
    CANDIDATE_CATEGORIES: readonly string[];
    candidateCategoryOf(value: unknown): string | null;
    canPropose(role: unknown): boolean;
    canReact(role: unknown): boolean;
    canComment(role: unknown): boolean;
    canScheduleCandidate(role: unknown): boolean;
    canRemoveCandidate(role: unknown, candidate: { mine?: boolean } | null): boolean;
    canDeleteComment(role: unknown, comment: { mine?: boolean } | null): boolean;
    tallyReactions(candidate: unknown, memberCount?: number | null): {
      must: number; ok: number; pass: number; voted: number; silent: number; members: number;
    };
    candidateMood(candidate: unknown, memberCount?: number | null): 'NONE' | 'SPLIT' | 'COOL' | 'LOVED' | 'QUIET';
    moodText(mood: unknown): string;
    /** 카드 배지 — 두 명 이상이 말했을 때만 합의 문장이고, 숫자는 없다 */
    candidateVerdict(candidate: unknown, memberCount?: number | null): {
      text: string; tone: 'good' | 'split' | 'mixed' | 'quiet'; status: string | null;
    };
    reactionSummary(candidate: unknown, memberCount?: number | null): string;
    candidateAttribution(candidate: { mine?: boolean; proposed_by_label?: string | null } | null): string;
    groupCandidates<T>(candidates: T[] | null, memberCount?: number | null): {
      loved: T[]; needsOpinion: T[]; resting: T[]; scheduled: T[]; rejected: T[];
    };
    /** 정렬은 표시일 뿐 결정이 아니다(§12) */
    sortCandidates<T>(candidates: T[] | null, mode?: 'recent' | 'interest', memberCount?: number | null): T[];
    objParticle(word: unknown): string;
    josa(word: unknown, withFinal: string, withoutFinal: string): string;
    activityText(event: {
      kind?: string; mine?: boolean; actor_label?: string | null; member_label?: string | null;
      subject?: unknown; count?: number;
    } | null): string;
    condenseActivity<T>(rows: T[] | null, windowMs?: number): Array<T & { count?: number; first_at?: string }>;
    relativeTime(iso: unknown, now?: number): string;
    prefsText(prefs: unknown): string;
  };
  interface CandidateConflict {
    title: string; must: string[]; ok: string[]; pass: string[];
    goers: string[]; others: string[];
  }
  interface ConflictOption {
    key: 'TOGETHER' | 'SPLIT' | 'SKIP'; title: string; text: string;
    action: 'SCHEDULE' | 'REJECT' | 'SPLIT' | null;
  }
  interface SplitPlan {
    goers: string[]; others: string[];
    spots: Record<string, unknown>[];
    text: string;
  }
  interface GroupCtx {
    members: number; answered: number;
    pace: { value: string; count: number } | null; paceSplit: boolean;
    walking: string | null; walkingWho: string[];
    morningNo: string[]; nightNo: string[];
    sharedInterests: string[]; conflicts: { interest: string; want: string[]; avoid: string[] }[];
  }
  interface ProposalPick {
    candidate: { id?: number | string; title?: string | null; lat?: number | null; lng?: number | null };
    di: number; km: number | null; reasons: string[];
  }
  export = api;
}

declare module '@legacy/stories.js' {
  type TrackRole = 'CORE' | 'MORE' | 'STOP';
  interface StoryTrack {
    id: string; role: TrackRole; title: string; src: string; seconds: number; bytes: number; sha256: string;
    sources: string[]; stop: { n: number; find: string[]; localName: string } | null;
  }
  interface StoryPlace {
    id: string; kind: 'PLACE' | 'CITY'; name: string; localName: string; city: string;
    lat: number; lng: number; radiusM: number; placeIds: string[]; aliases: string[]; tracks: StoryTrack[];
  }
  interface StoryCatalog {
    version: number; updated: string; disclosure: string; places: StoryPlace[];
    sources: Record<string, { title: string; url: string }>;
  }
  const api: {
    ROLES: readonly TrackRole[];
    ROLE_LABEL: Readonly<Record<TrackRole, string>>;
    DISCLOSURE: string;
    normalizeCatalog(raw: unknown): StoryCatalog;
    nameKey(value: unknown): string;
    nameMatches(spotName: unknown, place: StoryPlace): boolean;
    distanceM(lat1: number, lng1: number, lat2: number, lng2: number): number;
    storyForSpot(spot: unknown, catalog: StoryCatalog | null | undefined): StoryPlace | null;
    cityStoryForDay(day: { spots?: unknown[] } | null | undefined, catalog: StoryCatalog | null | undefined): StoryPlace | null;
    durationText(seconds: number): string;
    sizeText(bytes: number): string;
    placeSources(place: StoryPlace, catalog: StoryCatalog): { id: string; title: string; url: string }[];
  };
  export = api;
}

declare module '@legacy/intake.js' {
  type ShareKind = 'BOOKING' | 'PLACE' | 'TRANSPORT' | 'NOTE' | 'UNKNOWN';
  type CandidateType = 'HOTEL' | 'FLIGHT' | 'TRAIN' | 'CAR' | 'RESTAURANT' | 'TOUR' | 'OTHER';
  interface SharedInput {
    sourceType?: string; url?: string; text?: string; title?: string;
    receivedAt?: string; locale?: string; timeZone?: string;
  }
  interface Candidate {
    type: CandidateType; title: string | null; provider: string | null; providerId: string | null;
    confirmationNumber: string | null; startAt: string | null; endAt: string | null;
    location: string | null; amount: number | null; currency: string | null;
    sourceUrl: string | null; sourceTitle: string | null; receivedAt: string | null;
    reasons: string[]; ambiguities: string[]; missingFields: string[]; confidence: number;
  }
  const api: {
    INTAKE_CFG: Readonly<Record<string, number>>;
    MEMORY_CFG: Readonly<Record<string, number>>;
    SHARE_STATES: readonly string[];
    MEMORY_TYPES: readonly string[];
    PROVIDER_ADAPTERS: readonly { id: string; hosts: readonly string[]; type: CandidateType; name: string }[];
    classifyShare(input: SharedInput): { kind: ShareKind; confidence: number; reasons: string[] };
    normalizeDate(raw: string, opts?: { locale?: string; year?: number }):
      { iso: string | null; ambiguous: boolean; alternative: string | null };
    normalizeCurrency(raw: string, opts?: { hint?: string }): { code: string | null; ambiguous: boolean };
    normalizeAmount(raw: string): number | null;
    providerFor(url?: string): { id: string; type: CandidateType; name: string } | null;
    parseBookingCandidate(input: SharedInput, opts?: { locale?: string; year?: number; currencyHint?: string }): Candidate;
    candidateDisposition(c: unknown, opts?: unknown): 'AUTO' | 'REVIEW' | 'MANUAL';
    findDuplicateBooking(candidate: unknown, bookings: unknown[], opts?: unknown):
      { booking: unknown; score: number; reasons: string[] } | null;
    matchTripForBooking(candidate: unknown, trips: unknown[], opts?: unknown):
      { tripId: string; name: string; score: number; reasons: string[] }[];
    candidateToBooking(candidate: unknown, id: string): Record<string, unknown>;
    shareIdempotencyKey(input: SharedInput): string;
    shareQueueNext(state: string, event: string): string;
    titleSimilarity(a: string, b: string): number;
    associateMemory(
      capture: { atMinutes: number; location?: { lat: number; lng: number } | null },
      activities: unknown[], opts?: unknown
    ): { activityId: string | null; reason: string };
    memoryTimeline(events: unknown[], activities: unknown[]): {
      activityId: string | null; title: string; atMinutes: number;
      photos: number; notes: number; events: unknown[];
    }[];
    plannedVsActual(activities: unknown[], events: unknown[]):
      { planned: string[]; visited: string[]; missed: string[]; unplanned: number };
    /**
     * 붙여넣은 일정 글 → 초안. **저장하지 않는다** — 담을 것은 사람이 고른다.
     * ⚠️ `kind`는 장소인지 아닌지의 **힌트**이고 확정이 아니다.
     */
    parseItinerary(text: string, opts?: { year?: number }): {
      name: string;
      start: string | null;
      startAmbiguous: boolean;
      days: {
        title: string; date: string | null; drive: string; note: string;
        items: {
          raw: string; name: string; city: string; desc: string;
          at: string | null; endAt: string | null; stayMin: number | null; url: string | null;
          cost: number | null; cur: string | null; opt: boolean; stay: boolean;
          lat: number | null; lng: number | null;
          kind: 'PLACE' | 'ACTIVITY' | 'MOVE' | 'STAY'; reasons: string[];
        }[];
      }[];
    };
    /** 붙여넣은 일자를 여행의 몇째 날에 둘지 — 글의 날짜가 건너뛰면 빈 날로 채울지(`fill`)는 사람이 고른다 */
    dayLayout(days: { date?: string | null }[], fill: boolean):
      { at: number[]; total: number; gaps: { before: number; from: string; count: number }[] };
  };
  export = api;
}


declare module '@legacy/j-copy.js' {
  type JTone = 'FRIENDLY' | 'CASUAL' | 'POLITE';
  const api: {
    normalizeTone(tone: unknown): JTone;
    text(key: string, params?: Record<string, string | number>, tone?: unknown): string;
    choices: { id: JTone; label: string; example: string }[];
  };
  export default api;
}
