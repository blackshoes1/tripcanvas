<!-- 이 파일은 `CLAUDE.md`에서 생성된다 — 직접 고치지 말 것. -->
<!-- 고칠 곳은 CLAUDE.md이고, `npm run sync:agents`로 이 파일을 다시 만든다. -->
<!-- 게이트가 둘이 같은지 검사한다(`scripts/verify-all.sh`). -->

# Trip Canvas — 작업 가이드

대화로 만드는 멀티시티 여행 동선 플래너 (정적 PWA). 빌드 도구 없음 — 파일 그대로 배포.

## Git 워크플로 (중요)

- **`main`에 직접 커밋·푸시하지 않는다.** 브랜치를 만들고 PR로 넣는다:

  ```
  브랜치 → PR → 게이트 통과 → merge → 배포
  ```

  브랜치 이름은 `feat/*` · `fix/*` · `chore/*` · `docs/*` · `release/*`.
- ⚠️ `main` merge는 Vercel 자동 배포와 연결돼 있어 **merge 즉시 프로덕션(`tripcanvas-ai.vercel.app`)에 나간다.** merge 전에 아래 **릴리스 체크리스트**를 반드시 지킬 것. (API·DB도 **같은 merge**로 나간다 — `release.yml` → GHCR → NAS cron이 게이트·이미지 빌드 뒤에 올리므로 웹보다 늦다. 새 API가 필요한 웹은 PR을 둘로: API를 먼저 merge하고 NAS에서 그 커밋이 도는지 확인한 뒤 웹 — `docs/nas-release.md`)
- **필수 체크가 빨간 상태로 merge하지 않는다.** 빨간 이유가 코드가 아니라 러너·과금이면 그 사실과 대신 무엇으로 검증했는지를 PR에 남기고 **사람이 판단한다** — `docs/ci.md`
- **여러 기기(집·회사)에서 작업한다.** 세션 시작·커밋 전에 `git fetch`로 `origin/main`이 앞서 있는지 확인하고, 뒤처졌으면 `git pull --ff-only` 후 작업한다.
- **커밋 메시지 제목은 명사형으로 끝낸다.** `… 기능 추가` · `… 오류 수정` · `… 규칙 정리` 처럼 맺는다. `추가한다`·`고쳤다` 같은 서술형 어미로 끝내지 않는다. (본문은 서술형으로 써도 된다 — 제목만 명사형)
- PR 본문은 무엇이 바뀌었는지·왜·사용자와 프로덕션에 무슨 영향인지·무엇으로 검증했는지·되돌리는 법을 적는다. **`테스트 작성됨`과 `테스트 통과`를 섞지 않는다.**

## 배포

- 원격 `main` 푸시 시 **Vercel 자동 배포** (프로젝트 `tripcanvas`, 프로덕션 `tripcanvas-ai.vercel.app`).
- ⚠️ **API는 이제 NAS다**(2026-09-04 전환). API 주소는 `https://bokbok9.tail8b977f.ts.net`(Tailscale Funnel이 HTTPS를 붙인다)이고 데이터는 NAS PostgreSQL이다. Vercel에는 정적 웹과 `api/` 프록시 함수만 남았고, `tripcanvas-api` 프로젝트는 **롤백 대상**으로 남겨 두었다(여전히 Supabase를 본다). 전환 스위치는 **세 곳**이다(2026-09-24~): 운영 웹(`tripcanvas-ai.vercel.app`)은 같은 출처 `/nas/api/*`로 부르고 `vercel.json`의 rewrite가 NAS로 넘긴다(`app.js`의 `API_BASE`) · 소셜 로그인 시작은 `auth.js`의 `DEFAULT_BASE` · 그 밖의 출처(Preview 등)는 `api.js`의 `DEFAULT_BASE`. ⚠️ `DEFAULT_BASE` 두 줄만 바꾸면 운영 웹은 계속 NAS를 본다 — `docs/nas-deployment.md` "롤백 (2026-09-04 전환 기준)".
- ⚠️ 그래서 **가용성이 집 NAS에 걸린다.** NAS가 꺼지거나 Tailscale이 끊기면 저장이 안 된다(로컬 편집은 보존된다). iOS(`TCApiBaseURL`)도 같은 주소로 옮겼다.
- **관리형 인프라 전환은 준비만 됐다(2026-09-17)** — 코드·스크립트·runbook은 `docs/managed-infrastructure.md` · `managed-db-migration.md` · `production-cutover.md` · `disaster-recovery.md`. **프로덕션 cutover·API 주소 변경·NAS 종료·프로덕션 마이그레이션은 별도 승인 없이 하지 않는다.** 앱 코드는 호스팅 위치를 모른다 — `DATABASE_URL`·`REALTIME_DATABASE_URL`(LISTEN 전용 직접 연결)·`MIGRATE_DATABASE_URL`·`API_BASE_URL`·`REALTIME_URL`·`REALTIME_HEALTH_URL`·`BACKUP_MAX_AGE_HOURS`·`TC_READ_ONLY`(점검·읽기 전용 모드 — 쓰기가 503 `MAINTENANCE`)가 전부다. 두 PostgreSQL이 같은지는 `scripts/verify-db-migration.sh`(PASS/FAIL/SKIP — SKIP은 통과가 아니다), 복원은 `scripts/restore-to-target.sh`(비어 있는 대상에만).
- 커밋 author 이메일은 반드시 **GitHub 계정과 매칭되는 유효한 주소**여야 한다 (`blackshoes85@gmail.com`).
  `.local` 등 로컬 호스트 기반 자동 이메일이면 Vercel이 배포를 거부한다.

## 릴리스 체크리스트

- [ ] 웹 자산(`app.js`·`index.html`·`style.css`…)을 바꿨으면 `npm run bump:version` 으로 버전 올리기 (`sw.js`의 `VER`과 `index.html`의 `?v=`를 함께 갱신 — 안 올리면 stale 캐시로 변경이 반영 안 됨)
- [ ] **게이트를 통째로** 통과시킬 것:

```bash
npm run verify:all
```

  루트(구문·버전·lint·시크릿·`tsc`·유닛·통합·RLS·audit·E2E) + `next/`(lint·`tsc`·vitest·build·tools:build·audit) + iOS(XcodeGen·XCTest·Release)를 한 번에 돌리고 끝에 PASS/FAIL/**SKIP** 표를 찍는다.
  범위만 돌리려면 `scripts/verify-all.sh web|next|ios`.
  ⚠️ **SKIP은 통과가 아니다** — 무엇을 못 돌렸는지 PR에 밝힌다.

- [ ] **필수 체크가 빨간 상태로 merge하지 않는다.** 빨간 이유가 코드가 아니라 러너·과금이면 그 사실과 대신 무엇으로 검증했는지를 PR에 남긴다 — `docs/ci.md`
- [ ] **API 배포는 이제 자동이다**(2026-09-19). `main` 머지가 곧 운영 API 배포다 — 사람이 할 일이 없다:

```
PR merge → main → Actions(release.yml): 게이트 → GHCR :<커밋 SHA> → production 태그
                → NAS cron(5분): pull → migrate → api·realtime → 헬스체크 → revision 확인
```

  **NAS는 더 이상 빌드하지 않는다.** 이미지는 GitHub에서만 만들어지고 이름이 커밋 SHA라
  `Git 커밋 = 이미지 = migrate·api·realtime = TC_REVISION = 배포 기록`이 하나로 꿰어져 있다.
  ⚠️ **2026-09-19 새벽 사고가 이 구조를 만들었다** — 맥의 `origin/main`이 전날 것이라 빌드는 성공했는데
  내용이 옛 커밋이었고 로그는 전부 초록이었다. 소스를 사람이 날라 거기서 빌드하는 한 같은 사고가 또 난다.
  **배포 스크립트는 스스로를 갱신한다**(2026-09-20) — 배포할 때마다 그 커밋의 것으로 갈아 끼우고 다시 시작한다
  (같은 디렉터리에 받아 `bash -n` 검사 후 rename, `TC_SELF_UPDATED`로 한 번만). 사람이 복사할 일이 없다.
  **실패한 커밋은 다시 시도하지 않는다**(2026-10-02) — 교체까지 간 배포(migrate·부팅·헬스체크·revision)가 실패하고
  직전 SHA로 되돌리기가 **성공하면**(=환경은 멀쩡하고 커밋이 문제다) `.deploy-state`에 `FAILED_SHA`로 적고 자동 경로는
  그 커밋을 건너뛴다. 롤백까지 실패했거나 도는 커밋을 `--force`로 다시 띄운 실패는 적지 않는다. 전에는 production 태그가 그대로라
  '교체 → 헬스체크 실패 → 롤백'이 5분마다 되풀이됐다. 새 production 커밋은 그대로 배포되고, 같은 커밋은 `--force`로 다시 한다.
  **손 롤백은 고정된다** — `--sha`가 production 태그와 다르면 띄운 뒤 `deploy/.deploy-disabled`(`PINNED_SHA`)를 남긴다.
  전에는 다음 cron이 5분 안에 production으로 되돌렸다. 멈춤은 **자동 경로만** 세우고(손 `--sha`·`--force`는 진행), 푸는 것은 사람이다.
  ⚠️ 손으로 production에 돌아와도(`--force`·`--sha <production>`) 고정은 **풀리지 않는다** — `rm`해야 다음 머지가 배포된다.
  그 사이 `--status`·배포 기록은 "X에 고정했지만 지금은 Y가 돈다"고 말한다.
  확인·롤백·정지는 전부 한 스크립트다 — `docs/nas-deployment.md`:

```bash
ssh nas '~/tripcanvas/scripts/nas-deploy.sh --status'              # 도는 커밋 · production 태그 · 실패 기록 · 멈춤
ssh nas '~/tripcanvas/scripts/nas-deploy.sh --sha <40자리 SHA>'    # 특정 커밋으로 롤백 — production과 다르면 고정
ssh nas '~/tripcanvas/scripts/nas-deploy.sh --force'              # 실패로 적힌 production 커밋을 다시 시도
ssh nas 'touch ~/tripcanvas/deploy/.deploy-disabled'               # 자동 배포 정지 (rm으로 재개 — 고정도 같다)
```

- [ ] **마이그레이션은 하위호환이어야 한다** — 머지가 운영 DB에 자동 적용되고, **이미지 롤백은 스키마를 되돌리지 않는다.**
  쓰던 컬럼 삭제·개명·`SET NOT NULL`·타입 변경은 `npm run check:migrations`(게이트)가 PR에서 막는다.
  나눠서 한다: expand → deploy → backfill → contract — `docs/migration-policy.md`.
  정말 파괴적 변경을 해야 하면 자동 배포를 세우고 백업을 새로 뜬 뒤 손으로 본다(같은 문서).
- [ ] 푸시 후 폰에서 실제 동작 확인 — ☰ 메뉴 하단의 **버전 표시**로 새 버전이 적용됐는지 먼저 볼 것 (캐시된 옛 버전이면 그 글자를 탭해 갱신)

## 브랜드 — With J / From J

사용자에게 보이는 제품 이름은 **With J**다. `From J`는 앱 이름이 아니라 **J가 사용자에게 보내는 제안의 서명**이다.

```
With J          ← 제품 (앱 이름 · 웹 타이틀 · PWA · 메일 제목 · 화면 문구)
  └─ From J     ← 제안 카드에만 붙는 서명 (`sgKicker`의 `.sgFrom` · iOS `SuggestionCard`)
```

- **기술 식별자는 브랜드를 따라가지 않는다** — 저장소 `tripcanvas` · 번들 ID `com.fromj.trip` · App Group · DB 테이블 · API 경로 · 소스 파일 헤더 주석은 그대로 둔다. 바꾸면 서명·스토어·이관이 깨진다.
- 화면 문구에 내부 용어를 쓰지 않는다: NextAction→**다음** · Suggestion→**From J** · Replan→**일정 조정 제안**(웹 `SG_KICKER.REPLAN` · iOS `ReplanCard` — 2026-09-21에 확인한 실제 라벨이다. 전에는 여기 '다시 맞추기'라고 적혀 있었지만 그 문구를 쓰는 화면이 없었다) · Collaboration→**같이 짜기** · Candidate→**가고 싶은 곳** · Conflict→**의견이 갈려요** · Travel Mode→**지금**(화면 이름 — 웹 헤더 '지금 할 일'·앱 탭 '지금'. 켜고 끄는 '모드'가 아니라 지금 할 일을 보는 화면이다. '여행 중'은 화면 이름이 아니라 **상태**라 화면 안에서 '지금 · 여행 중'·'Day N 미리보기'·'돌아보기'로 말한다).
  ⚠️ TripPulse는 이 목록에 없다 — 화면에 **머리글이 없기** 때문이다(`TripPulseBar`는 서버가 준 한 마디 `pulse.text`만 그린다). 이름이 없으면 내부 용어가 샐 일도 없다. 2026-09-21 전에는 여기 'TripPulse→오늘의 흐름'이라고 적혀 있었는데 그 문구를 쓰는 화면이 없었다.
- J는 계획적·침착하고 먼저 챙기되 **대신 결정하지 않는다.** 제안에는 언제나 빠져나갈 길이 함께 있다.

## 구조

- `index.html` — 마크업 (모달·헤더·재생 HUD 등)
- `app.js` — 앱 로직 전체 (DOM·지도·네트워크)
- `lib.js` — 순수 로직 (파서·거리·시각·앵커·타임라인·정규화 · **동선 최적화 계획** `planRouteOptimization`(예약·도착 고정·숙소·좌표 없는 장소·분리 묶음·**공항·역·항구로 끝나는 마지막 장소**(위치 있는 마지막 — 뒤에 위치 없는 메모가 붙어도)는 제자리 — 웹은 미리보기를 연 뒤 사용자가 적용한다) · **여행지 시계** `zonedClock`(웹 여행 중 화면·'오늘' 칩이 첫 날→여행 시간대로 판정, 없으면 기기 시계) · **사람이 친 시간대** `resolveTimeZone`('서울'·'파리'·'europe/madrid' → IANA. 시간대가 여럿인 나라는 추측하지 않고 null) · **정하지 않은 시간대** `inferTimeZones`/`effectiveTimeZone` · **무료 취소** `refundableOf` · **분리 구간** `splitSegments`/`whoKey` · **하루 이동과 종료** `computeDayJourney` · **결제 상태** `costPayStateOf`/`payStateTotals` · **여행 준비 메모** `TRIP_NOTE_CATEGORIES`/`normalizeTripNote` · **명소 예약요건** `ADMISSION_REQUIREMENTS`/`admissionOf`/`needsAdmissionBooking`/`normalizeAdmission` · **샘플 여행 판정** `SAMPLE_TRIP_ID`/`isSampleTrip`). **유닛 테스트 + `tsc` 타입 검사 대상**
- `price.js` — 예약 가격 추적 순수 계산: 실질 절약액·오퍼 조건 매칭(EXACT/EQUIVALENT/SIMILAR)·확정/잠재 절약 판단·호텔 identity 점수 · 렌터카 조건 매칭(carMatchQuality — 차급·변속기·보험·주행거리가 다르면 확정 절약 금지). 예약(`trip.bookings`)은 여행 데이터로 동기화·공유되고, 가격 관측 기록은 기기 로컬 + 로그인 시 **`/api/v1/trips/:id/prices`**(여행과 같은 저장소·같은 권한. 2026-09-04 전환 전에는 Supabase `hotel_price_snapshots` 직접 경로였다). 시세는 `api/hotel-offers.js` 프록시(Metasearch 키 서버 전용)로만 조회 — 키 없으면 미연결 상태를 그대로 표시(가짜 가격 금지). **유닛 테스트 + `tsc` 대상**
- `adaptive.js` — **Adaptive Travel OS 도메인**(순수): 현재 여행 상태(`buildTripState`) · 고정/유동 분류(`commitmentOf`) · 빈 시간 탐지(`findFreeWindows`) · 다음 행동 후보와 순위(`buildCandidates`/`rankNextActions`) · 일정 재구성(`generateReplan`) · 제안(`buildSuggestions`) · 자연어 해석(`parseIntent`) · 출발 안내(`departureAdvice`) · 빈칸 채우기와 하루 flow(`fillGaps`/`planDayFlow`). DOM·네트워크·현재시각을 모르고 전부 인자로 받는다. **유닛 테스트 + `tsc` 대상**
- `intake.js` — **유입 계층**(순수): 공유 분류(`classifyShare`) · 날짜/통화 정규화 · 예약 후보 파싱(`parseBookingCandidate`) · 중복(`findDuplicateBooking`) · 여행 매칭(`matchTripForBooking`) · 기록 연결(`associateMemory`) · **붙여넣은 일정 글 읽기**(`parseItinerary`). **저장은 하지 않는다** — 확인한 것만 저장된다. ⚠️ **사람들은 우리 형식으로 다시 쓰지 않는다** — ChatGPT·Claude가 뱉은 그대로 붙여넣으므로 `stripDecor`(마크다운 `**`·이모지) · `expandTables`(마크다운 표 — 모르면 **그 날이 통째로 사라진다**) · `koTime`(`오후 3시`) · `splitNameDesc`(`점심: 카와카미안` → 이름은 오른쪽)를 먼저 지난다. 이름에 꾸밈이 남으면 지오코딩이 실패해 전부 '위치 지정'이 된다(2026-09-08). **유닛 테스트 + `tsc` 대상**
- `photo.js` — **사진 기록**(순수, 2026-11-13): 사진 파일의 메타 정보(EXIF)에서 **촬영 시각과 위치만** 읽고(`readExif` — JPEG·HEIC/HEIF·TIFF, 외부 라이브러리 없이. 밖에서 온 바이트라 모든 오프셋을 범위 안에서만 읽고 깨진 파일은 던지지 않고 null) · 찍은 곳으로 묶어 날마다 시간순으로 놓고(`buildTrail` — 이어 찍은 사진이 150m 안이면 한 곳, 떠났다 돌아오면 다른 곳) · 보는 범위에 맞추고(`trailInScope`·`dayIndexOf`) · 일정 초안으로 눕힌다(`buildDraft` — 붙여넣기 미리보기가 쓰는 모양 그대로, **저장하지 않는다**). 저장소에서 꺼낸 점도 `normalizePoint`로 다시 거른다(미리보기 주소는 `data:image/(jpeg|png|webp);base64`만). **유닛 테스트 + `tsc` 대상**
- `collab.js` — **함께하기(협업)** 순수 로직: 역할 판정(`canEdit/canManage/canLeave/canDelete`) · 초대 링크 만들기/읽기(`#join=`) · 초대 판정 문구 · 권한 오류 판별 · **후보 장소와 반응**(집계 `tallyReactions` · 상태 `candidateMood` · 보드 묶음 `groupCandidates` · `canPropose/canReact/canRemoveCandidate`) · **활동 기록과 실시간**(문장 `activityText` · 묶음 `condenseActivity` · 이벤트 판정 `liveEffects` · 코멘트 권한) · **여행 취향과 합의**(`normPrefs` 서버와 같은 규칙 · `groupContext` · `consensusOf` 점수는 내부값 · `candidateVerdict`) · **충돌과 제안**(`candidateConflict` · `conflictOptions` · `buildGroupProposal` 미리보기) · **함께 움직이지 않는 시간**(참여자 문장 `whoText`/`whoLabels` · `includesMe` · 분리 미리보기 `buildSplitPlan` · 합류 안내 `reunionText`). 접근 제어의 경계는 DB(RLS·RPC)고 여기는 화면 판정만. **유닛 테스트 + `tsc` 대상**
- `stories.js` — **With J 이야기**(장소별 음성 해설) 순수 로직: 카탈로그 정규화(`normalizeCatalog` — 검수(`reviewedAt`)·지문·`stories/` 안의 mp3만) · 장소 매칭(`storyForSpot` — Google placeId가 같거나 **좌표가 반경 안이면서 이름이 맞을 때만**. 이름만 같은 마드리드 스페인 광장·세고비아 알카사르에는 붙지 않는다) · 도시 이야기는 날에(`cityStoryForDay`). 콘텐츠는 정적 파일(`stories/catalog.json`+mp3)이고 **여행 문서·API·DB와 무관하다** — NAS가 꺼져도 들린다. 웹 배선은 `app.js`의 `openStory`(장소 행·일자 머리·장소 정보·지금 화면)이고, 들은 음성은 `STORY_CACHE`(sw.js와 같은 이름 — SW는 `/stories/`를 건드리지 않고 버전이 바뀌어도 그 캐시를 남긴다)에 지문을 확인한 뒤 담겨 오프라인에서 Blob으로 재생된다 — 담아 둔 사본도 지문(`X-Story-Sha256`)이 카탈로그와 다르면 새로 받는다(같은 주소에 다시 만든 음성). 자동 재생·위치 추적은 없다. 원고·제작은 `scripts/stories/`(`build-stories.js --check`는 키 없이, 합성은 `GOOGLE_TTS_API_KEY`와 ffmpeg가 있는 기기에서 사람이 — 키를 저장소·CI에 넣지 않는다). ⚠️ **쉼은 엔진에 맡기지 않는다** — 문장마다 합성하고 문장 0.6초·문단 1.2초 무음을 직접 끼운다(2026-10-28, 통째로 보내면 띄어읽기가 무너졌다). 잰 값이 다 맞아도 **올리기 전에 사람이 듣는다**. 설계 `docs/with-j-stories.md`. **iOS는 같은 규칙의 Swift 복사본이다**(`ios/TripCanvas/Features/Stories/StoryRules.swift` — 앱이 웹 주소의 카탈로그를 직접 받아 붙이는, '판단은 서버'의 예외다. 정적 콘텐츠라서다). 규칙을 바꿀 때 `stories.js`를 먼저 고친다 — `next`의 `storyRulesParity.test.ts`가 `story-rules.json` 픽스처를 다시 써 iOS 테스트를 깨뜨린다. 앱은 음성을 지문 이름(`<sha256>.mp3`)으로 `Application Support/WithJStories/`에 담고(NAS 토큰을 붙이는 `APIClient`를 쓰지 않는다), 재생기는 앱 전체에 하나(`StoryPlayer.shared` — 화면이 꺼져도 들리게 `UIBackgroundModes: audio`)다. **유닛 테스트 + `tsc` 대상**
- `style.css` — 스타일
- `api.js` — **TripCanvas API 클라이언트**(여행 동기화·함께하기·버전 이력·역할·실시간). `TC_API.sync`는 예전 `sync_trip`/`tombstone_trip`의 반환 모양(`{applied,conflict,revision,data,deleted_at}`)을 그대로 재현한다 — app.js의 CAS·충돌 로직을 건드리지 않기 위해서다. `{data,error}`를 돌려주고 예외를 던지지 않으며, 서버의 `FORBIDDEN`을 Supabase가 주던 `42501`로 옮겨 기존 권한 처리가 그대로 돌게 한다. 초대 미리보기만 토큰 없이 나간다. **유닛 테스트 + `tsc` 대상**
- `auth.js` — **인증 클라이언트**(PR11). Supabase Auth와 자체 Auth를 같은 모양으로 감싼다 — `{data,error}`에 **코드**(`INVALID_CREDENTIALS`·`EMAIL_NOT_VERIFIED`·`RATE_LIMITED`·`NETWORK`)를 실어 화면이 제공자별 문구를 모르게 한다. 로그인 상태 변화는 `onChange` 하나로 나간다(예전 `onAuthStateChange` 자리). ⚠️ **어느 Auth를 쓸지는 서버가 정한다**(`GET /api/v1/auth-config`) — 답이 없으면 SUPABASE로 남아 오늘의 동작이 이어진다. 자체 Auth 세션은 bearer 토큰(`tripcanvas_auth_v1`)이다: 교차 출처라 쿠키를 쓰지 않는다. **유닛 테스트 + `tsc` 대상**
- `sync.js` — 클라우드 동기화(리비전 CAS·충돌·tombstone). **`tsc` 대상**
- `routing.js` — 경로 조회 transport 격리 (app.js는 `fetchLeg` 호환 shim만 씀). **`tsc` 대상**
- `sw.js` — 서비스 워커 (앱 셸 캐시). `/api/`·`/nas/api/`(NAS 프록시)와 GET 외 요청은 건드리지 않는다
- `manifest.json` · `icon-*.png` — PWA
- `api/` — Vercel 서버 함수(**서버 전용 키**): `kakao-directions.js`(카카오내비 프록시) · `hotel-offers.js`(호텔 시세 메타서치 프록시) · `car-offers.js`(렌터카 시장가 프록시 — Provider 미연결 시 AUTH_REQUIRED, 수동 관측 fallback) · `track-hotel-prices.js`(가격 스냅샷 크론) · `health-watch.js`(**외부 경로 감시** — tailnet 밖에서 NAS를 찔러 보고 저장이 죽으면 503. 실시간만 죽으면 폴백이 있어 200 DEGRADED다. **`production` 태그와 도는 `revision`이 오래 어긋나도 DEGRADED** — 배포가 선 것이다. 우리 인프라 중 tailnet 밖에 있는 것이 Vercel뿐이라 여기 있다)
- `supabase/migrations/` — RLS·동기화 무결성·가격 스냅샷·추천 반응 기록·기기 토큰/발송 기록·여행 기록·**함께하기(멤버·초대·역할 RLS · 후보 장소·반응 · 코멘트·활동 기록·실시간 퍼블리케이션 · 여행별 멤버 취향 · 후보 결정 REJECT/REOPEN · 반응 user_id)** 스키마
- `ios/` — **네이티브 iOS 앱(SwiftUI)** + `TripCanvasWidgets`(위젯·Live Activity 확장) + `TripCanvasShared`(App Group 공유 상태). 웹은 여행을 *계획*하고, iOS는 여행을 *실행*한다. **로그인은 웹과 같은 자체 Auth**(`/api/auth/*`, bearer 세션 · Keychain `withj.auth.session.v1`)다 — Supabase GoTrue 직접 호출은 없앴다(2026-09-05). refresh 그랜트가 없어 401은 `get-session`으로 확인하고, 예전 Supabase 세션은 **변환하지 않고 지운 뒤 한 번 다시 묻는다**. 판단 로직을 Swift로 복제하지 않는다 — `/api/v1`이 준 결과를 그리기만 한다. 계획 화면도 **네이티브로 옮겼다**(일정 편집 `Features/Plan` · 지도·검색 `Features/Map` · 예약 편집 `Features/Booking` · 함께하기 `Features/Collab`). 예약은 문서의 `trip.bookings`라 장소와 같은 CAS 저장 경로를 쓰고, 검증은 웹 `bkSave`와 같은 규칙이다(`TripBooking.swift`). 함께하기는 `/api/v1`의 멤버·초대·후보·코멘트·활동·취향 라우트를 그대로 쓰고 판정은 `CollabModel.swift`(`collab.js`의 복사본 — 규칙을 바꿀 때 `collab.js`를 먼저 고친다)에 모여 있다. 후보를 일정에 넣을 때는 문서 저장이 먼저고 후보 표시가 그다음이며, 표시가 실패해도 일정에는 들어갔다고 말한다. 초대 링크는 웹 주소로 만든다(받는 사람에게 앱이 없을 수 있다). 실시간은 웹과 **같은 사이드카·같은 규약**에 붙는다(`RealtimeClient` — AUTH는 첫 프레임, 토큰을 URL에 싣지 않는다). payload는 신호일 뿐이고 무엇을 다시 읽을지는 `CollabModel.liveEffects`(`collab.js` 복사본, `live-effects.json` 픽스처로 파리티 검사)가 정한다. 붙을지는 서버가 정하고(`/api/v1/me`), 못 붙으면 조용히 당겨서 새로고침으로 간다. 백그라운드에서는 끊는다. 지도는 웹과 같은 듀얼 엔진(국내 카카오맵 SDK · 해외 Google Maps SDK — 처음 들어온 외부 의존성, SPM)이고 키는 **번들 ID로 제한된 네이티브 키**(`TCGoogleMapsKey`·`TCKakaoNativeKey`)다. 국내 검색은 카카오 REST 키를 앱에 못 넣어 서버 `GET /api/v1/places/search`를 지나고, 해외 검색은 iOS 키로 Places API(New)에 직접 묻는다(`ios/README.md` 표). 여행 문서는 아는 필드만 담은 구조체로 디코딩하지 않고 **원문 트리(`JSONValue`)로 들고 아는 필드만 덮어 쓴다** — 그러지 않으면 웹이 쓰는 `who`·`split`·`hours` 같은 필드가 앱 저장 한 번에 사라진다. 저장은 `PUT /api/v1/trips/:id`(revision CAS)이고 실패하면 화면을 되돌린다. 빌드·XCTest는 CI가 시뮬레이터로 본다(`.github/workflows/ios.yml`, `ios/`·`collab.js` 변경 시에만 — 빌드가 한 번 8~9분이고, macOS 러너는 **비공개 저장소에서** 분당 10배 과금이다. 지금은 공개라 무료지만 비공개로 되돌리면 iOS CI·TestFlight가 멈춘다 — `docs/ci.md`). **staging API로도 확인됐다**(2026-09-04 — `TCApiBaseURL`을 터널로 돌려 로그인·여행 목록·오늘 화면). 서명·실기기·푸시·위젯 실제 표시는 여전히 기기에서만 확인된다 (`ios/README.md` · `docs/ios-device-setup.md`)
- `next/src/server/` — **독립 Backend**(Supabase 이관 중, `docs/backend-architecture.md` · `docs/supabase-migration.md`): `auth/`(Supabase JWT 직접 검증 → `RequestContext`) · `api/`(오류 계약 · Trip 라우트) · `application/`(TripService · TripAuthorizationService — RLS 대체) · `repositories/`(인터페이스 · dual read · memory) · `auth/`에 **자체 Auth**(better-auth — `/api/auth/*`, 이메일 확인·세션·재설정. `users.auth_user_id`로 도메인 사용자와 잇고 **확인된 이메일로만** 연결한다) · `infrastructure/mail/`(SMTP 어댑터·쿨다운) · `infrastructure/database/`(Drizzle 스키마 · 마이그레이션 · PostgreSQL Repository, 테스트는 PGlite) · `infrastructure/supabase/`(레거시 경로) · `migration/`(Supabase → 새 DB 데이터 이관·검증. `npm run migrate:import`, 절차는 `docs/backup-restore.md`) · `realtime/`(**WebSocket 사이드카** — `trip_activity` 트리거의 `pg_notify`를 LISTEN해 중계한다. 별도 프로세스: `npm run tools:build && npm run realtime`. 페이로드는 신호뿐이고 내용은 API로 다시 읽는다. ⚠️ CommonJS로 컴파일되므로 ESM 전용인 better-auth를 import하지 않는다 — 자체 Auth 세션은 `auth/sessionTokenVerifier.ts`가 **DB로** 판정한다(서명까지 확인해 API와 같은 기준). API와 **같은 `AUTH_SECRET`**을 써야 하고, 다르면 아무도 실시간에 못 붙는다). Route Handler에 비즈니스 로직을 두지 않는다. 이관 레지스트리 `TC_MIGRATION_<DOMAIN>`(기본 LEGACY, `DATABASE_URL` 없으면 강제 LEGACY)이 요청마다 저장소를 고른다. `deploy/`는 **운영 compose 하나로 뜬다**(`docker compose -f deploy/docker-compose.yml up -d` — 루프백 publish가 안에 있다. `build:`는 없고 이미지는 `.env`의 `TC_IMAGE_TAG`가 고른다 — 새 커밋을 띄우는 것은 `scripts/nas-deploy.sh`다). override 둘은 선택이고 용도가 다르다: `docker-compose.staging.yml`은 DB에 직접 붙을 때(postgres 15432), `docker-compose.caddy.yml`은 도메인+Caddy 경로(오늘의 ingress는 Tailscale Funnel이라 안 쓴다). **2026-09-05 실제 NAS에서 검증됐다** — `docs/nas-deployment.md`
- `next/src/features/trip-state/` — 웹·iOS 공통 API 계층. 계산·계약은 `domain/`, 라우트 배선은 `services/`에 산다: `domain/contract.ts`(단일 출처 계약) · `todayView.ts`(엔진 결과를 계약 모양으로) · `dayPlanView.ts`(**일정 화면이 쓰는 하루치** — `dayView.ts`의 계산을 계약 모양으로. ⚠️ **라벨이 아니라 값을 싣는다**: 웹 `DayView`는 `"📏 하루 동선 약 12.4km"` 같은 완성된 문장을 들고 있는데 그걸 보내면 앱이 표기를 정할 수 없다. ⚠️ 타임라인의 '분'은 소수라 **정수로 반올림해서** 보낸다 — 안 그러면 Swift가 `Int` 디코딩에서 죽고 그 사고는 앱 빌드까지 아무도 모른다) · `mutations.ts`(문서 변경 순수 함수) · `services/handlers.ts`(주입 가능한 라우트 핸들러 — 기능별 처리는 `services/routes/`) · `services/supabaseGateway.ts`(레지스트리가 LEGACY인 도메인의 Supabase 경로 — RLS 아래 읽기·쓰기)
- `scripts/` — `bump-version.js` · `check-version-sync.js` · `check-secrets.js` · `verify-all.sh`(릴리스 게이트를 로컬에서 통째로 — `docs/ci.md`) · `rehearse-restore.sh`(합성 데이터로 dump→restore→migrate→대조, 게이트에 들어 있다) · `restore-to-target.sh` · `rehearse-restore-managed.sh` · `verify-db-migration.sh`(두 PostgreSQL 전수 대조)
- `.githooks/pre-push` — `main` 직접 푸시 차단. **클론마다 `git config core.hooksPath .githooks` 한 번.** 2026-10-02 서버 ruleset `trip canvas`를 활성화했다 — PR·최신 main·Quality/Next workspace/E2E/Docker image build 통과·리뷰 대화 해결이 필수이고, main 강제 푸시·삭제와 관리자 우회도 막는다. 훅은 서버에 가기 전에 막는 **빠른 방어**다. 현재 상태는 `gh api repos/blackshoes1/tripcanvas/rulesets/18573903`(`docs/deployment-workflow.md`).
- `test/` — 순수·통합·API 테스트 (`pure` · `integration` · `adaptive` · `intake` · `photo`(EXIF 파일은 `photo-fixture.js`가 손으로 짠다 — 위치가 든 실제 사진을 저장소에 두지 않는다) · `collab` · `price` · `routing` · `sync` · `api-*` · `migration` · `rls.integration`(로컬 PostgreSQL이 있을 때만 — `scripts/pg-local.sh`))
- `e2e/` — Playwright 시나리오 (`core-flows` · `pwa` · `accessibility` · `ux-wireframe` · `collab` · `photo-trail`)
- `proto/` — 실험용 프로토타입. 프로덕션 앱과 무관
- `.github/workflows/ci.yml` — PR마다 네 잡: **Quality**(구문 → 버전 동기 → lint → 시크릿 스캔 → 마이그레이션 하위호환 → `tsc` → 유닛 → 통합 → RLS·복구 리허설(실제 PostgreSQL) → `npm audit`) · **Next workspace**(`next/`의 lint · `tsc` · vitest · 파리티 픽스처 · build · tools:build · 런타임 `npm audit` · Next 웹 API E2E) · **E2E**(Playwright, Quality 뒤) · **Docker image build**(운영 이미지 api·tools가 빌드되는지 — 푸시하지 않는다, PR에서만). push 트리거는 없다 — `main`에서는 `release.yml`이 이 워크플로를 게이트로 불러 통과하면 이미지를 GHCR에 올린다. iOS는 `ios.yml`(`ios/` 변경 시)

라이브러리(CDN): 지도 듀얼 엔진 — 해외 Google Maps JS SDK · 국내 카카오맵 JS SDK · LZString(공유 링크 압축) · SortableJS(드래그) · Supabase(SDK는 `auth-config`가 `SUPABASE`라고 답할 때의 로그인 감싸기에만 남았다 — 데이터·동기화는 쓰지 않는다)
검색: 국내 카카오 로컬 · 해외 Google Places (`routedSearch`가 라우팅) — 해외 이름은 **한국어로** 받는다(`language:'ko'`, 2026-10-03 — 장소 정보 화면에서 '센소지'를 보고 담았는데 'Sensō-ji'로 저장됐다). 호텔 시세용 영문명 변환(`enNameForBooking`)만 `'en'`으로 부른다 · 저장: localStorage + TripCanvas API(`api.js` → NAS PostgreSQL)
지도에서 장소 담기: 해외는 `clickableIcons`로 POI 탭 시 `placeId`를 그대로 받고, **국내는 카카오 SDK가 POI 탭 신원을 주지 않아** 카테고리 검색으로 POI 칩을 직접 깔아 그걸 누르게 한다(`refreshKakaoPOI`). 좌표 역추적(`reverseSpot`)은 둘 다 실패했을 때의 최후 수단이다 — 추측이라 엉뚱한 상호가 들어갈 수 있다.
검색 기준점은 **결과를 거르지 않는다**(2026-10-03 3차 UX 검토 — '제주' 기준 '성산일출봉'이 반경 안의 칵테일바 한 곳으로 담겼다): 카카오 반경 결과에 같은 이름(`placeNameMatch`(lib)가 0)이 없으면 전국에서 다시 찾고, 좁혔으면 '○○ 근처 결과예요 · 전체에서 찾기'를 보인다. 도시 칸은 필수가 아니고, 비었으면 이 여행의 가까운 날 장소(`searchAnchorSpot` — **공항·역은 기준이 아니다**)로 국내/해외만 가른다. 기준 없이 한글로 친 이름이 국내에 같은 이름으로 없을 때만 Google에도 묻는다(과금). 다른 장소에서 300km 넘게 떨어진 곳은 결과 줄에 적고 저장 전에 한 번 묻는다(`planDistanceKm` — 공항·역과 비행기·기차로 가는 구간(`longHaulLeg`)은 제외). 도시 이름은 이 여행이 이미 쓰는 표기로 맞춘다(`tripCitySpelling` — '파리'와 'Paris'가 갈렸다). 붙여넣기의 `learnedCity`도 공항·역의 도시는 배우지 않고 날마다 따로 배우며, 칩은 찾은 곳의 이름과 '확인 필요'를 보인다.
API 키: app.js 상단 `GMAPS_KEY`(리퍼러 제한)·`KAKAO_KEY`(JS, 플랫폼 도메인 제한)·`KAKAO_REST_KEY`(카카오내비) — `localhost:8000`, `tripcanvas-ai.vercel.app` 등록 필요
localStorage(실제 키 **15개** — 2026-09-21에 여섯을 채웠다): `tripcanvas_v1`(여행) · `tripcanvas_legs_v4`(구간 캐시, 수단별 키) · `tripcanvas_synced` · `tripcanvas_prices_v1`(예약 가격 관측 기록) · `tripcanvas_suggest_v1`(제안 거절 이력·컨디션 — 여행 데이터가 아니라 기기 로컬) · `tripcanvas_cfg` · `tripcanvas_fx` · `tripcanvas_join_v1`(초대 수락 대기 토큰) · `tripcanvas_auth_v1`(자체 Auth 세션 토큰 — Supabase 모드에서는 쓰지 않는다) · `tripcanvas_onboarded_v1`(처음 화면을 봤는가) · `tripcanvas_firststep_v1`(첫 걸음 안내) · `tripcanvas_theme_v1`(라이트·다크 선택 — 없으면 **기기 설정을 따른다**, 2026-10-03) · `tripcanvas_sync_v2`(동기화 메타 — 여행별 revision·상태) · `tripcanvas_ops_v1`(운영 오류 기록) · `tripcanvas_rejected_backup_v1`(거절된 동기화 본문 백업)
IndexedDB: `tripcanvas_photos`(사진 기록 — 여행마다 촬영 시각·위치·96px 미리보기. **기기 로컬**이고 여행 문서·동기화·공유 링크에 들어가지 않는다. 못 여는 브라우저에서는 메모리에만 두고 그렇다고 말한다). 사진 기록을 지도에 보일지는 `tripcanvas_cfg`의 `photoLayer`다 — ⚠️ 시작 묶음의 `loadCfg()`는 `let cfg` 선언보다 먼저 돌아 TDZ에 걸리고 try가 그 오류를 삼켰다(저장해 둔 AI로 읽기·모델이 새로고침마다 기본값으로 돌아갔다). 선언 뒤에서 한 번 더 읽는다(2026-11-13).
주의: Google 약관상 지도 타일 캐시 금지 → 오프라인 지도 기능 없음 (SW는 앱 셸만 캐시)

## 핵심 개념 (배선 실수가 잦은 곳)

**출발 기준점은 한 함수가 결정한다.** 지도 일자 간 점선·재생·ETA·사이드바·여행 모드가 각자 추론하면 안 된다.

- `dayAnchor(day)` (lib) — 그 날의 종료 기준점: 마지막 숙소 → 없으면 마지막 위치 장소
- `dayStartAnchor(days, di, bookings)` (lib) — di일이 **이월받는 출발점**. 숙소 연박은 **연결된 숙박 예약의 체크인·체크아웃 기간이 우선**이고(2026-10-04 — 연결된 숙소는 예약이 유일한 출처다), 연결이 없거나 예약 기간을 모르면 장소의 `nights`를 쓴다(`lodgingNights`). 체크아웃 아침까지 이월하고, 범위를 벗어나면 직전 유효 일자의 `dayAnchor`. `startPolicy:'none'`이면 이월 없음(공항 이동일·야간열차)
- `dayContext(di)` (app) — `{day, anchor, carry, timeline, mode}`를 한 번에 반환. **사이드바·여행 모드·이미지 내보내기는 이걸 쓴다**
- ⚠️ `anchor`와 `carry`를 혼동하지 말 것: **ETA·종료시각 계산은 `anchor`**(숙소가 아니어도 전날 마지막 장소 반영), **화면의 🏠 "전날 숙소" 항목 표시만 `carry`**(숙소일 때만)
  규칙은 `carryOf(anchor)`(app) 하나다 — `dayContext`는 이미 들고 있는 anchor로 부르고, 일자 번호로 묻는 `carryStayFor(di)`가 그 위에 있다. 2026-09-21 전에는 둘이 같은 식을 따로 들고 있었다.
- 웹 장소 편집기에서 **종류가 '🏠 숙소'면 '오늘 밤 여기서 묵어요'(`spot.stay`)가 켜지고 박 수와 함께 종류 곁 기본 칸에 보인다**(`setSpotCat`, 2026-10-03). 전에는 종류와 숙소 계산이 다른 컨트롤이라 '🏠 숙소' 호텔이 숙소로 계산되지 않았다. `stay`의 뜻(lib·Next·iOS가 읽는다)은 그대로이고, 끄면 들르기만 하는 숙소다.
- `dayReturnStay(days, di, bookings)` (lib) — 하루 끝의 🏠 숙소 복귀. 데이터에 없는 **합성 구간**이라 거리·시간·택시비에만 얹힌다. ⚠️ **일정의 마지막 날에는 붙이지 않는다** — 그날은 돌아가는 날이 아니라 떠나는 날이라, 체크아웃하고 공항으로 간 뒤에 호텔 복귀가 따라붙으면 있지도 않은 이동이 하루 합계에 들어간다. 그래서 복귀를 보는 테스트 픽스처에는 **뒷날을 하나 붙여야** 한다(안 그러면 그 날이 마지막 날이라 null이다).
  ⚠️ **그날 밤도 그 숙소에서 묵을 때만 돌아간다**(2026-10-02). 그날 등록한 숙소가 없으면 앞선 날 k의 숙소로 돌아가는데, `k + 박 수 > di`일 때만이다. **체크아웃한 날**(`k + 박 수 === di`)은 아침 출발점(`dayStartAnchor`의 `>=`)은 그 숙소가 맞지만 밤에는 돌아가지 않는다 — 전에는 출발점의 범위를 그대로 써서 떠난 숙소로 가는 이동이 그날 거리·시간·택시비에 얹혔다. 박 수는 `lodgingNights`(lib) — 장소의 `nights` → 안 적었으면 **연결된 호텔 예약 기간**(`bookingId` — 예약을 연결해도 웹·iOS 모두 `nights`를 채우지 않는다) → 기본 1박이고, 숙박 표시(`dayLodgings`)와 같은 출처다. 그래서 **호출부는 `trip.bookings`를 넘긴다**(app 4곳 · next `dayView`·`dayPlanView`) — 안 넘기면 3박 예약의 둘째 밤이 '체크아웃한 날'이 된다. `nights`도 예약도 없으면 1박이라 **체크인 다음 날은 복귀가 없다** — 그래서 복귀를 보는 픽스처는 연박을 적거나 그날 숙소를 둔다. 찾는 길은 출발점의 1단계와 같되 `>`다: 가까운 날부터 각 날의 마지막 숙소를 보고, 가까운 숙소가 끝났으면 더 앞의 숙소가 그 밤을 덮는지 본다(하룻밤 다른 곳에 묵고 돌아오는 베이스 숙소 — 숙박 표시는 그날을 STAY로, 다음 날 출발점은 그 숙소로 본다). 출발점·`carry`(🏠 전날 숙소 표시)는 바뀌지 않는다. 출발점도 같은 `lodgingNights`를 써 예약 연박과 표시가 일치한다.

**렌터카 픽업·반납은 일정에 '표시만' 한다.** 픽업·반납 장소는 자유 텍스트라 **좌표가 없다** → 동선·ETA·앵커·지도에는 넣지 않는다. 표시 경로가 둘이다:

- **일정의 장소와 연결했을 때** — `carSpotLinks(days)` (lib)가 `spot.carPickupId`·`spot.carReturnId`를 역참조한다. 그 장소 행에 `.carbkChip`으로 붙는다. **비행기로 도착한 뒤 그 공항에서 픽업하는 경우가 흔해서**, 연결 없이는 픽업이 도착보다 위에 찍힌다 — 순서를 맞추려면 이 연결을 쓴다. 장소 복사(`copySpot`)는 연결을 떼어낸다(차를 받는 곳은 한 곳).
- **연결 안 했을 때** — `carEventsOn(bookings, iso)` (lib)가 날짜로 파생해 `.spot.carbk` 독립 행으로. 픽업은 장소 목록 앞·반납은 뒤(숙소 복귀 앞). 연결된 이벤트는 이 목록에서 뺀다.

시각은 ETA 칸이 아니라 메타 줄에 — ETA 칸은 '그날 계산된 도착 예상 순서'를 뜻하는데 이 항목은 그 순서에 속하지 않는다. 드래그 인덱스가 어긋나므로 독립 행은 `.spotList` 안에 넣지 않는다.

**당일 대여(픽업일=반납일)는 정상이다.** 체크아웃 규칙(`start>=end` 거부)을 렌터카에 쓰지 않는다 — 같은 날이면 픽업·반납 **시각**이 앞뒤를 가른다(시세 조회도 `pickupAt<returnAt`만 본다).

**반납 지점은 (장소, 공항코드) 한 쌍이다.** `carReturnPoint(b)` (lib) — 둘 중 하나라도 입력돼 있으면 그게 내가 정한 반납 지점이라 픽업에서 물려받지 않는다. 둘 다 비었을 때만 픽업과 동일. **표시(`carEventsOn`)와 시세 조회(`CarMarketProvider`)가 같은 함수를 쓴다** — 반쪽만 물려받으면 `서귀포점 (CJU)` 같은 표기가 나오고, 편도 반납인데 픽업 공항의 시세를 조회하게 된다.

**이동수단은 일자 기본 + 구간별 재정의.** `legModeOf(day, spot)` — 도착 장소의 `legMode`가 있으면 그것, 없으면 일자 기본. (첫날을 비행기로 둬도 도시 내 이동까지 비행기가 되지 않게)
고르는 곳은 목록이다(`openDayModePicker`·`openLegModePicker` → `setDayMode`·`setLegMode`, 2026-10-02) — 아이콘을 누를 때마다 다음 수단으로 넘어가던 순환은 지금 값도 고를 것도 보이지 않아 없앴다.
수단: 자차 · 택시 · 대중교통 · 기차 · 도보 · 자전거 · 비행기.
표시·ETA·지도는 **고른 수단을 그대로 쓴다**(2026-10-04). 가까운 자차 구간도 자동으로 도보로 바꾸지 않는다. 구간 수단 선택창에서만 `shortWalkOption`(lib)이 '도보로 바꾸면 약 N분(거리로 추정)'을 안내한다(직선×1.3과 차 경로 중 짧은 쪽, 분속 75m). **도보를 직접 고른 뒤** 도보 경로로 계산한다. API의 `walkInstead`는 옛 앱 계약을 유지하려고 false를 보내고 거리·시간·경로는 선택한 수단의 값이다. 일자의 `drive`는 사람이 적은 **이동 메모**라 계산값과 다를 수 있어 `이동 메모` 표시를 달고(일자 편집에는 이미 적힌 날에만 칸이 보인다 — 2026-10-05, 값은 그대로 둔다), 일자 간 이동은 첫 장소 행의 들어오는 구간 한 곳에만 적는다.
라우팅(`fetchLeg`): 비행기·기차는 **직선거리 기반 추정**(실시간 시각표 없음) · 국내 자차/택시=카카오내비(도로 없으면 인근 도로 스냅) · 국내 대중교통=Google Routes TRANSIT · 국내 도보/자전거=카카오 도로거리 기반 추정 · 해외=Google Routes

**체류 시간을 안 정하면 머무르지 않는다(0분).** 2026-09-06 이전에는 1시간을 먹었다. 계산처가 넷이라 함께 바꾼다 — `computeTimeline`(lib) · `dayEndMin`·`legDepartMinute`(app) · `dayView.ts`(next) · `adaptive.js`.

- ⚠️ **`defaultStayMin`과 `suggestStayMin`을 섞지 말 것**(adaptive). 앞은 *내가 계획한 체류*(0 = 안 정함)이고, 뒤는 *제안할 활동의 예상 소요*(60)다. 제안 소요를 0으로 두면 **어떤 빈 시간에도 무한히 들어간다** — 계획 체류가 0인 장소를 제안할 때도 `suggestStayMin`을 쓴다.
- ⚠️ 입력에서 `parseInt(v)||60` 같은 식을 쓰지 말 것 — **0이 falsy라 0을 넣어도 60이 된다.** 0은 유효한 값이다("들렀다 바로 이동").
- 화면은 '정하지 않음'과 '0분'을 **둘 다 남긴다**. 계산은 같지만 "아직 안 정했다"와 "바로 간다"는 다른 말이다.

**분류와 결제 상태는 다른 축이다.** 분류(`kind`)는 *무엇에 쓴 돈인가*, 결제 상태(`payState`)는 *냈는가*다 — 같은 '숙박'도 예약만 해 둔 것과 이미 결제한 것이 있다.

- 값은 `RESERVED`(예약) · `PAID`(결제) 둘뿐이고, 고르지 않으면 **저장하지 않는다**. 계산에서는 `NONE`(미구분)으로 센다.
- ⚠️ **미구분을 어느 쪽으로도 단정하지 않는다.** 결제로 치면 '이미 쓴 돈'이 부풀고, 예약으로 치면 '남은 지출'이 부풀어 둘 다 거짓말이 된다. 그래서 화면도 값이 있는 상태만 말한다.
- 예약(`trip.bookings`)에서 파생된 하루치는 **언제나 예약**이다(`costPayStateOf(item,'BOOKING')`).
- 상태별 합계는 `payStateTotals`(lib) 하나가 만든다 — 하루(`dayCostSummary().payTotals`)와 여행 전체(`tripCostSummary().payTotals`)가 같은 규칙을 쓴다. **셋을 더하면 합계와 같아야 한다**(금액 미정과 예약이 대신 내는 장소는 더하지 않는다).
- 비용 항목의 **영수증·품목 사진**은 `photos`에 **참조만**(사진 보관함 식별자) 싣는다. 원본 이미지를 문서에 넣지 않는다 — 문서는 저장할 때마다 통째로 오가므로 동기화가 무거워지고 공유 링크가 터진다. 그래서 그 사진은 **담은 기기에서만** 보인다(다른 기기에서는 그 문자열이 아무것도 가리키지 않는다). 최대 10장.
  ⚠️ **웹에는 붙이기·보기가 없고 있을 수 없다**(2026-09-21). 브라우저는 보관함 식별자로 아무것도 열지 못하고, 그렇다고 원본을 문서에 넣을 수는 없다(위의 이유). 그래서 웹은 **몇 장 붙어 있는지만** 말하고(`photoCount`·`photoNote` — 목록 줄과 편집기 한 줄) 저장에서 떨어뜨리지 않는다. 없다고 말하면 폰에서 붙인 사람이 사라진 줄 알고 다시 붙인다. 진짜 업로드는 별도 저장소가 필요한 다른 설계다.

**비용은 '하루치'와 '총액'을 구분한다.** 장소 비용(`spot.cost`)·택시비는 그날 쓰는 돈이지만, 예약(숙박·렌터카·항공)은 여러 날에 걸친 총액이다.

- **가기 전에 낸 돈과 가서 쓰는 돈은 다른 장부다**(2026-09-17). `tripCostSummary()`가 둘로도 나눈다 — `prep`(준비한 비용 = 예약 **전액** 한 줄씩 + 여행 단위 항목 `trip.costItems`) · `onSite`(가서 쓰는 비용 = 날짜별 장소·추가 비용·교통, `dayCostSummary().onSiteKRW`의 합 + 일정 밖으로 넘친 연박 숙소의 몫). **둘을 더하면 `totalKRW`와 같다.** `trip.costItems`는 하루 `day.costItems`와 같은 모양·같은 정규화(`normalizeCostItems`)이고 어느 날에도 속하지 않는다(보험·유심·미리 산 입장권). 앱 비용 화면은 이 둘을 세그먼트로 나누고, 정산은 **금액부터 치는** 빠른 입력(`QuickSpendEditor` — 낸 돈이라 결제로 둔다)이 먼저다.
- **예약의 결제 상태는 예약마다 다르다.** `booking.payState`는 `PAID`만 저장하고 없으면 예약이다(`costPayStateOf(b,'BOOKING')`) — 항공은 대개 낸 돈, 현장 결제 호텔은 잡아 둔 돈이라 한쪽으로 단정하면 가계부의 '이미 낸 돈 / 아직 낼 돈'이 거짓말이 된다. 하루치(`bookingShareOn`)·잔액·가계부 줄이 전부 이 값을 따른다.
- **결제(예정)일(`paidOn`)과 결제 상태는 독립적이다**(2026-10-04). 날짜가 지났다는 이유로 결제 완료가 되지 않는다. `costPayStateOf(item, source, today)`는 사용자가 확인한 `payState`만 읽고 날짜 인자는 호출 호환용이다. 날짜만 있는 옛 예약은 RESERVED, 그 밖의 항목은 NONE으로 남긴다. 편집기(웹·iOS)는 날짜가 있어도 상태를 고르고 저장한다. 예약은 PAID만 저장하고 나머지는 RESERVED로 계산한다. **결제 입력은 상태가 먼저고 날짜는 그 상태의 선택 칸이다**(2026-10-04, 웹 `syncPayDate` · iOS `CostEntryEditor`·`BookingEditorView`) — 고르지 않았으면 날짜 칸이 없고(남은 날짜도 저장하지 않는다) 이름이 상태를 따른다('결제일' / '결제 예정일'). 기존 날짜와 원문은 자동 변경하지 않는다.
- **예약 결제 항목은 한 편집기·한 목록이다**(2026-09-18). 분류는 하루 비용과 같은 9가지(`COST_CATEGORIES` = iOS `CostCategory`, 같은 순서·같은 이름)이고 셀렉트박스다. **항공·숙박·렌트는 예약**(`trip.bookings`, 웹 `BK_KIND_TYPE`·iOS `CostCategory.bookingType`)이라 기간·조건·링크·가격 추적이 붙고, 나머지는 여행 단위 비용(`trip.costItems`)이다 — 분류가 어디에 저장할지를 정한다. 이미 저장된 항목은 자기 쪽 안에서만 분류를 바꾼다(예약을 식비로 바꾸면 기간·조건·가격 기록이 갈 곳이 없다). 목록(웹 `paymentRows` · iOS `PaymentRow.rows`)은 결제일 최근 순, 결제일 없는 것은 뒤에 등록 순이고 '추가'는 목록 **위**다. 예약도 `photos`(참조만)를 가진다.
  ⚠️ 예약 분류로 오면 편집기가 '결제 예정'을 **대신** 고른다(예약에는 미구분이 없다) — 그 값은 표시(`dataset.auto`)해 두고 예약이 아닌 분류로 옮기면 '고르지 않음'으로 되돌린다(2026-10-03). 사람이 고른 상태는 두고. 전에는 숙박으로 열린 새 항목을 '기타'로 바꾸면 고르지 않은 유심이 결제 예정으로 저장돼 예약 찾기에까지 떴다(`additionalReservations`는 `payState==='RESERVED'`를 예약으로 본다 — iOS `BookingEditorView`가 그 규칙에 기대므로 규칙은 그대로다).
  예약번호는 `booking.confirmation` 하나다(iOS `TripBooking.confirmation`과 같은 키 — 옛 `confirmationNumber`·`code`는 읽고, 웹이 저장할 때 지운다). 무료 취소는 **모름 / 가능 / 불가** 셋이고 모름은 `refundable`을 저장하지 않는다(2026-10-03 — 체크박스·앱 토글일 때는 건드리지 않은 예약이 전부 '무료 취소 안 됨'이 됐다). ⚠️ **불가는 사람이 고른 표시(`refundableSet:true`)와 함께 저장하고, 표시 없는 `false`는 모름이다** — 체크박스 시절의 false는 '불가라고 고른 것'과 구별되지 않기 때문이다(운영 데이터는 고치지 않고 읽는 규칙으로 푼다). 읽는 규칙은 `refundableOf`(lib) 하나이고 iOS `TripBooking.refundable`(`Bool?` — 편집기는 모름·가능·불가 Picker)·price.js `bookingRefundable`(조건 매칭)·서버 `bookingsView`가 같다. 가능(true)은 언제나 사람이 켠 것이라 그대로 읽는다.
- **상태 문구는 '결제 완료 / 결제 예정 / 고르지 않음'이다**(웹 `PAY_STATE_LABEL` = iOS `CostPayState.label`, **글자까지 같다**). '예약만 함'·'결제함'은 모호해서 버렸다.
  ⚠️ **이름과 '말할지 말지'는 다른 질문이다**(2026-09-20). 세 상태 모두 이름이 있어야 **고르는 칸**에 쓸 수 있고, 고르지 않은 것을 **줄·요약에 적지 않는 것**은 쓰는 쪽이 판단한다(웹 `payStateNote` · iOS의 `!= .none` 가드와 `paySplit`). 전에는 웹이 NONE의 이름을 빈 문자열로 둬서 숨기기를 대신했고 iOS만 '미구분'이라, 같은 값이 요약에서는 '미구분'·고르는 칸에서는 '고르지 않음'이었다. '미구분'은 이제 세는 쪽의 개념 이름(`NONE`)일 뿐 화면에 나오지 않는다. 두 장부의 이름은 **예약 결제 금액**(prep) / **현지 결제 금액**(onSite)이고 웹 필터바 전체 비용 내역도 이 둘로 묶는다. 환율 표기는 **원 단위 반올림**이고 엔은 100엔 기준이다("100 JPY ≈ 931원", iOS `TripCostsView.fxLine`).
- **연박 숙소(장소)의 비용도 숙박일 수로 나눈다**(2026-09-18). `stay`이고 `nights`가 2 이상인 장소의 `cost`는 체크인 날부터 `nights`일에 걸쳐 하루치로 잡힌다(`stayCostShares` — 예약 하루치와 같은 나누기 규칙, 통화 최소 단위로 앞날부터 1단위씩). 체크인 날 줄은 `SPOT`(제목 `(1/N박)`), 다음 날들은 **`STAY` 줄**(키 `체크인일.장소인덱스`, 제목 `(k/N박)`)로 이월되고 '장소' 묶음·가서 쓰는 돈에 든다. 고치려면 체크인 날 장소에서 고친다. 1박·숙소 아님·금액 미정은 나누지 않는다. 일자 카드는 하루치(`dayEnteredCostOn`·웹 `dayCostOn`), 여행 전체 합계는 전액(`dayEnteredCost`)이다 — 연박이 일정 밖으로 나가면 예약과 같은 차이가 난다. ⚠️ **넘친 밤의 몫은 `stayCostOverflow`(lib)가 모은다**(2026-10-02) — `tripCostSummary`가 숙소마다 날짜 없는 `STAY` 줄 하나(`unallocated`, 제목 `(k–N/N박 · 일정 밖)`)로 전체·가서 쓰는 돈에 넣는다. 전에는 그 몫이 앱 총액에서만 사라져 웹 필터바(전액)와 앱 비용 화면의 총액이 갈렸다. 그래서 앱의 '날짜별 합계'는 `onSite`에 예약 하루치를 더한 값이 아니라 날짜별 줄을 그대로 더한 값이다(`TripCostsView.dayRowsTotal`). 넘친 몫은 날짜가 없어 어느 날짜별 줄에도 없으므로, 머리글 아래 한 줄이 그 금액을 **예약 하루치와 따로** 말한다(`TripCostsView.dayRowsNote` — 예약 하루치가 0이어도 `unallocated`의 날짜 없는 STAY 줄이 있으면 뜬다). ⚠️ 이 전에 배포된 앱은 '날짜별 합계'를 `onSite`+예약 하루치로 계산해, 서버가 넘친 몫을 싣기 시작하면 그만큼 부풀려 말한다.
- **택시비 추정은 택시 날에만 비용에 든다**(2026-10-03, `taxiFareCounts`(lib) — 웹 `dayTaxiCost`·서버 `dayCostPartsOf`·`tripCostBreakdownOf`가 같이 쓴다). 자차·렌터카 날에도 경로 조회가 택시 요금을 주지만 그 돈은 내지 않는다 — 넣으면 비용을 하나도 적지 않은 자차 여행의 머리 숫자가 택시비가 됐다. 자차 날의 요금은 동선 줄·필터바에 '택시로 간다면 약 ₩…'으로 **참고만** 하고(`dayTaxiRef`), 서버는 그 날 교통비를 모른다고 말한다(`transportUnpriced`).
- **교통 구간 요금은 출발지에 한 번만 적는다**(2026-10-06). 항공 예약 총액은 `bookingShareOn`이 첫 구간 출발일에 한 번 배분한다. 대중교통·택시·기타 구간 요금을 장소에 적는다면 **출발 장소의** `spot.cost`로 적고, 일정·하루 비용·전체 비용은 같은 값을 읽는다. 비용 목록의 장소 줄도 '○○에서 출발'이라고 말한다. 도착 장소에 같은 운임을 다시 적지 않는다. 출발 장소에 수동 교통비가 있으면 `hasManualTransportCost`가 그날 자동 택시 추정을 빼 이중 합산을 막는다. 렌터카 예약은 구간 요금이 아니라 기간 총액이라 기존 기간 배분을 유지한다.
- **숙박 예약과 연결된 숙소(`spot.bookingId`)의 금액은 예약이 유일한 출처다**(2026-10-04). 전에는 장소의 비용 칸과 예약 금액을 둘 다 받고 장소 금액이 이겨, 예약에서 고친 금액이 합계에 닿지 않았다. 규칙은 `effectiveCostDays`(lib) 하나 — 예약에 금액(`price>0`)이 있으면 그 장소의 비용 칸(금액·통화·기준·인원·결제)은 **계산용 사본에서만** 빠지고 하루 비용 줄은 '예약에 포함'(`state:'BOOKING'`)이 된다. 예약 금액이 없을 때만 장소에 적어 둔 값을 쓰고 그 예약은 뺀다(`budgetBookings`). ⚠️ 장소 금액을 더하는 곳은 `trip().days`가 아니라 이 사본을 쓴다(웹 `costDays()` · lib `dayCostSummary`·`tripCostSummary` · 서버 `tripCostBreakdownOf`) — 안 그러면 예약 금액과 두 번 잡힌다. 저장된 문서는 바꾸지 않는다. 장소 편집기(웹 `#spotCostBtn` · iOS `SpotEditorView.linkedBooking`)는 연결된 숙소의 비용·박 수 칸 대신 '예약 금액 · N박 — 예약에서 고치기'를 보이고, 웹은 그 줄이 예약 편집기를 연다. 금액 없는 예약을 열면 연결된 숙소에 적어 둔 금액으로 채운다.
- **장소 비용은 장소 편집기에서만 고친다**(2026-10-04). 장소 편집기의 비용은 요약 한 줄(웹 `renderSpotCostSummary` · iOS `costSummary`)이고 누르면 장소 비용 창(웹 `#placeCostDialog` · iOS `CostEntryEditor(inSpotEditor:)`)이 열린다. 고친 값은 편집기의 초안(웹 `_spotCostDraft`)에 담기고 **장소를 저장할 때** 들어간다 — 장소를 취소하면 비용도 취소다. '예약 결제 금액' 목록 안의 '장소 비용 입력' 버튼은 없앴다(그 목록의 안내가 '장소 비용은 여기가 아니다'라고 말했다). 웹 장소 저장은 편집기가 정하는 칸(`SPOT_FORM_KEYS`)만 폼에서 오고 **나머지는 원래 장소에서 물려준다** — 전에는 다녀옴 표시(`status`)·앱이 쓰는 필드가 이름 한 줄 고칠 때 사라졌다.
- **금액 기준은 '1인 금액이에요' 하나다**(2026-10-04, 웹 `#costPerPerson` · iOS `CostEntryEditor.perPersonBinding`). 켜면 인원을 묻고 `costBasis:'PER_PERSON'`·`costPeople`로 저장하고, 끄면 원래 기준(입력 그대로·전체 — 둘 다 곱하지 않는다)으로 둔다. 저장 표현은 그대로다. 하루 예산 입력에는 이 칸을 두지 않는다.
- **하루 추가 비용(`day.costItems`)은 웹에서도 적는다**(2026-10-04). 일자 카드의 비용 줄 아래에 적은 항목이 한 줄씩 있고 '＋ 쓴 돈 적기'가 있다(`openDayCostItem`) — 장소 비용과 **같은 창**(`#placeCostDialog`)에 '뭐에 썼나요'가 붙고 '장소 분류에 따름'이 빠진 모양이며, 바로 저장한다(현지에서 낸 돈이라 결제 완료로 시작한다 — 앱의 빠른 입력과 같다). iOS는 하루 비용 화면의 입력이 '쓴 돈 바로 적기' 하나이고 그 안의 '자세히 적기'가 전체 편집기로 이어진다 — 전에는 같은 시트에 5칸·10칸 두 길이 있었다.
- **여행 총예산은 한 번 적고, 예약과 현지 지출을 모두 센다**(2026-10-05, `trip.budget` = `{amount, cur}` — 원화면 `cur`를 적지 않는다). 읽기는 `tripBudgetOf`(lib) = iOS `TripDocument.budgetAmount`·`budgetCurrency`, 비교는 `tripBudgetStatus`(lib) 하나다 — 웹 필터바 비용 내역(`tripCostBreakdown().total`)과 서버 비용 응답(`tripCostSummary` → `TripCostsResponse.budget`, Swift는 옵셔널)이 같은 함수를 지난다. 남은 예산은 넘으면 음수이고 화면은 '예산보다 ₩… 많아요'로 숨기지 않는다. 하루 평균은 예산을 일수로 나눈 **표시**일 뿐 입력이 아니고, 1인 기준은 받지 않는다. 고치는 곳은 웹·iOS 여행 설정이다. 하루 예산(`day.budget`, iOS 하루 비용)은 따로 정한 날의 기준으로 그대로 남는다.
- **여행 인원은 한 곳에서 정하고 기본값으로만 쓴다**(2026-10-05, `trip.people` · `tripPeopleOf`(lib) = iOS `TripDocument.people`, `cost-defaults.json`이 대조). 웹 여행 설정 · iOS 여행 설정의 인원 칸 하나다. 1인 금액을 처음 켤 때의 인원, 예약 인원(칸을 미리 채우지 않고 '내 예약 완료'를 켤 때 채운다 — 미리 채우면 아무것도 적지 않은 장소에 예약 정보가 생긴다), **새** 숙박 예약의 성인 수(최대 8)가 이 값으로 시작한다. 각 칸에 저장된 값이 언제나 이기고, 저장된 예약의 성인 수를 비워 둔 것은 읽던 대로 2명이다. 1~100 정수가 아니면 정하지 않은 것이다.
- **비용 분류는 9가지 하나다 — '장소 분류에 따름'은 없다**(2026-10-05). 분류를 적지 않은 장소의 비용 편집기는 장소 종류에서 고른 분류(`costCategoryOf`(lib) = iOS `CostCategory.of(spot:)`)로 열고, 그대로 두면 `costKind`를 저장하지 않는다(종류를 바꾸면 분류도 따라간다). 이미 적힌 `costKind`는 같은 값이어도 그대로 둔다. 웹 옵션은 `COST_CATEGORIES` 순서·`COST_KIND` 이름으로 만들고, iOS 빠른 입력은 `CostCategory.itemKinds`(같은 순서의 부분집합)다.
- **예약 편집기는 기본이 먼저다**(2026-10-04). 종류·이름·기간·금액·결제가 보이고, 시세 비교 조건(웹 `#bkHotelCond`·`#bkCarCond`)과 취소 조건(`#bkCancelCond`)은 접혀 있으며 머리가 지금 값을 한 줄로 말한다(`syncBookingConds` · iOS `groupLabel`). 취소 조건은 적힌 게 있으면 펴서 시작한다. 접힌 칸의 오류는 `fieldError`가 그 묶음을 편다.
- **일자 카드 하루 비용** = 장소 + 택시(택시 날) + `bookingShareOn(bookings, iso)` (lib)로 날수를 나눈 예약 하루치. **앱 비용 화면의 날짜별 줄도 같은 값**(`cost.total`, 2026-09-18 — 전에는 가서 쓰는 돈만 보여 "웹은 나오는데 앱만 안 나온다"가 됐다)이고, 줄 아래에 `현지 ₩A · 예약 하루치 ₩B`로 가른다. 위의 현지 결제 금액 합계는 여전히 가서 쓰는 돈만이라 날짜별 합계와 다르며, 그 차이를 머리글이 말한다. **숙박과 렌터카만 나눈다** — 숙박은 `[체크인, 체크아웃)`(체크아웃 날엔 숙박비 없음), 렌터카는 `[픽업, 반납]` 양끝 포함. **항공은 나누지 않는다**(한 번 낸 돈이지 하루치가 있는 돈이 아니다 — 왕복을 출발일~귀국일로 잡으면 비행기를 안 타는 날에도 매일 들어갔다, 2026-09-17 수정). 나머지는 앞날부터 1원씩 얹어 하루치의 합이 총액과 정확히 맞는다.
- **필터바 전체 비용** = `tripCostBreakdown()` (app) — 장소 + 택시(택시 날) + 예약 **전액**. 예약 기간이 일정 밖으로 나가면 하루 합계보다 크다(전체가 실제 총액). 그 차이는 필터바와 예약 결제 금액 목록이 **같은 문장**(`bookingBasisHint` — 숙박·렌터카만 나누고, 일정 밖 몫 `bookingOutsideKRW`)으로 말한다.
- **새 비용 칸의 통화는 이 여행이 쓰는 통화로 연다**(`tripDefaultCurrency`(lib), 2026-10-03) — 가서 쓴 돈의 외화가 먼저, 없으면 예약·여행 단위 항목, 그것도 없으면 원화. **금액이 있는데 통화가 없으면 원화라는 저장 규칙은 그대로**라 기존 값의 통화를 바꾸지 않는다. 거꾸로 장소 편집기는 **금액이 없으면 칸이 연 통화를 저장하지 않는다**(저장된 값을 그대로 둔다) — 비용 없는 장소의 이름만 고쳐도 문서에 `cur`가 생기면 안 된다.
- **환율은 두 곳이 각자 하루 한 번 받는다** — 같은 출처(open.er-api.com USD 기준)·같은 UTC 날짜라 값이 같다. 웹은 기기 `localStorage`(`tripcanvas_fx`, `loadFx`), 앱이 쓰는 API는 **서버**(`server/currency/serverFx.ts` → `fx_rates` 테이블, 마이그레이션 0013)다. 2026-09-18까지 서버는 환율을 받은 적이 없어 앱은 코드에 박힌 근사값(USD 1380원)만 썼다. 응답은 `fxSource`(`API`·`FALLBACK`)와 `fxAsOf`를 실어 앱이 "9월 18일 환율"이라고 말한다 — 오늘 못 받으면 **저장된 최근 날**을 그 날짜와 함께 쓰고, 받은 적이 없을 때만 근사값이다. 근사값을 시세처럼 보이지 않는다.

**웹 색도 토큰이 말한다 — 다만 값이 같다고 리터럴을 토큰으로 바꾸면 안 된다.** 토큰은 테마에 따라 값이 바뀐다: `.btn.primary{color:#fff}`를 `var(--surface)`로 바꾸면 라이트에서는 같지만 다크에서 `#221e19`가 되어 **초록 배경에 검은 글자**가 된다. `#fff` 22곳이 전부 그런 '테마와 무관하게 흰색' 자리다. 단, **다크의 주 색(`#9cc97a`)은 밝아서 흰 글자가 1.9:1로 읽히지 않는다** — 주 색 배경의 글자(`.btn.primary`·여행 모드 링크·`.sgFrom`)는 다크 전용 규칙으로 짙은 `#16130f`를 준다(2026-09-27). 라이트의 `#fff`는 그대로이고, `e2e/theme-tokens.spec.js`가 양쪽 테마의 **대비(4.5:1)**를 본다. 토큰으로 묶을 것은 **라이트·다크 쌍으로 박혀 있던 것**이고 (상태 배지 `--badge-{good,warn,danger}-{bg,fg}`, 2026-09-21), 바꾼 뒤에는 `e2e/theme-tokens.spec.js`가 **계산된 색을 양쪽 테마에서 읽어** 값이 그대로인지 본다(jsdom은 CSS 변수를 끝까지 풀지 못해 통합 테스트로는 못 본다).

**테마는 기기 설정이 기본이다**(2026-10-03). 고르는 곳은 ☰의 '화면'(기기 설정·라이트·다크, `aria-pressed` — 골라도 ☰는 닫지 않는다) 하나고 보기 설정의 토글은 없앴다(코드·테스트에서 부를 때는 `setTheme('dark'|'light'|'system')`). `body.theme-dark` 클래스 규칙은 그대로라 색 토큰·대비 검사(`e2e/theme-tokens.spec.js`)도 그대로다. 다크의 입력칸 테두리(`#857a6a`, 3:1 이상)와 예시 글자(`::placeholder` = `--subtle`, 4.5:1 이상)는 따로 둔다. 지도도 테마를 따른다(2026-10-03): 구글은 색 구성(`colorScheme`)을 **만들 때만** 정할 수 있어 테마가 바뀌면 같은 자리·배율로 지도를 다시 만들고(`syncMapTheme` → `createGoogleMap`) 표시 서명(`_ovSig`)을 비워 render()가 핀·선을 다시 얹는다 — 비우지 않으면 새 지도에 핀이 없다. ⚠️ 순서가 있다: 옛 지도가 살아 있을 때 표시를 걷고(`clearOverlays`), 새 지도는 **새 칸**(`.gmapCanvas`, 옛 칸은 떼지 않고 숨긴다 — 떼면 남은 손잡이의 remove()가 죽는다)에 만들고, **첫 idle까지 지도를 준비 안 됨으로 둔다**(`gmapRebuilding`) — 막 만든 지도에 핀을 바로 만들면 Google 안에서 죽었다(E2E). 카카오는 어두운 스타일이 없어 **타일 그림만** CSS로 뒤집는다(`#kmap img[src*="daumcdn.net/api/v1/tile"]` — 우리 핀·칩은 CustomOverlay라 그대로이고, 로고는 건드리지 않는다).

**폼 오류는 그 칸 옆에서 말한다**(2026-10-03, `fieldError(id, 문장)` · app). 토스트는 2초 뒤 사라지고 포커스가 '저장'에 남아 무엇을 고칠지 몰랐다. 접힌 상세 설정이면 펼치고, 칸으로 스크롤·포커스한 뒤 칸 아래 `.fieldErr`(role=alert)를 `aria-describedby`로 잇는다 — 칸을 고치거나 창을 닫으면 지워진다. 저장을 막는 검증을 새로 만들면 토스트가 아니라 이걸 쓴다. 체류 시간은 분 단위 정수만 받고(`1.5`를 1분으로 읽지 않는다), 공식 페이지의 `www.`는 `https://`를 붙여 받는다(`http://`는 그대로 거절).

**시간대는 도시 이름으로도 받고, 국내 여행은 한국 시간이다**(2026-10-03). 일자·여행 설정의 시간대 칸은 `resolveTimeZone`(lib)을 지난다. 정하지 않았는데 위치 있는 장소가 **전부 국내**면 `dayTimeZone`이 `Asia/Seoul`을 돌려주고(`tripIsDomestic` · app) 일자 머리에 '시간대 미설정'을 적지 않는다 — 대중교통 조회도 출발 시각을 싣는다. 일자 편집의 '모든 날에 적용'은 여행 기본 시간대로 두고 날마다 정한 값을 비운다(여행이 한 시간대면 기본으로 켜진다). **해외도 일정에서 읽는다**(`inferTimeZones`·`effectiveTimeZone` · lib): 국내가 아니면 그 날 장소의 도시 → 여행 전체 장소의 도시 → 일자 제목 → 여행 이름의 낱말('스페인 여행')이 **한 시간대만** 가리킬 때 그 값이고, 갈리면 고르지 않는다. 저장하지 않으며 사람이 정한 값이 언제나 이긴다. 일자 머리는 읽은 값에 '(추정)'을 붙이고 일자 편집의 시간대 칸은 비우면 무엇으로 계산하는지 말한다. 서버(하루치·Today·경로 조회·`resolveClock`)도 같은 함수를 쓴다(전에는 국내 기본값을 몰라 UTC로 떨어졌다). ⚠️ 웹 여행지 시계(`travelClock`)만은 **사람이 정한 시간대만** 쓴다 — 정하지 않았으면 기기 시계가 낫다(여행지에서는 폰이 그 시각이다). 웹 `dayTimeZone`은 렌더·저장마다 한 번만 계산한다(`_tzMemo` — 구간마다 불린다).

**팝오버는 Esc·바깥 누르기·포커스 이탈로 닫힌다**(2026-10-03, `POPOVERS`·`closePopovers` · app). ⋮(행·일자)·보기 설정·비용 내역(details)과 ☰가 대상이고, Esc는 연 자리(summary·☰)로 돌아가며 창(모달)이 열리면 함께 닫힌다. 바깥 누르기는 **캡처 단계**다 — 행 ⋮가 `onclick`에서 전파를 멈춘다. ☰의 열림은 `#moreBtn`의 `aria-expanded`가 말한다. 열려 있는 동안 `bgRender`가 다시 그리기를 미루므로 안 닫히면 화면이 멈춘 것처럼 보인다.

**키보드·스크린리더로 훑을 구조가 있다**(2026-10-03). 첫 Tab은 '일정으로 건너뛰기'(`.skipLink` → `#sidebar`. ⚠️ 이동은 스크립트가 하고 **주소의 #을 바꾸지 않는다** — `#v=` 공유 주소가 `#sidebar`로 덮이면 새로고침에 그 여행을 잃는다), 본문은 `<main id="main">`, 일자 제목은 `role=heading`(aria-level 2)이고 이름에 **소리로 읽을 날짜**(`dateSpoken` — '10월 25일 일요일')를 싣는다. 날짜 버튼의 이름은 **보이는 글자 + 하는 일**('10/25 (일) · Europe/Madrid — 날짜·시간대 바꾸기')이다 — 툴팁을 이름으로 쓰면 14일이 같은 말로 읽힌다. 숨은 `#tripSel`은 Tab 순서에서 빼고(`tabindex=-1`·`aria-hidden` — 피커와 같은 일이다), 버전 표시(`#verLabel`)는 버튼이다. 이동수단 목록(`openModePicker`)은 라디오답게 화살표·Home·End로 고르고 Tab 정지는 하나이며, **적용은 Enter·누르기**다(고를 때마다 닫히며 적용되면 지나가던 수단이 들어간다). 터치 영역은 화면 폭이 아니라 `@media (pointer:coarse)`로 44px을 맞춘다(768px 아이패드 세로). 고정된 머리·버튼 줄이 있는 창(장소 살펴보기·모달)은 포커스가 그 밑에 숨으면 그만큼 더 스크롤한다(`focusin`) — ⚠️ **키보드로 옮겨 갈 때(`:focus-visible`)만**이다. 누를 때도 밀면 고정 줄과 조금 겹친 버튼이 mousedown에서 포인터 밑으로 빠져 click이 사라졌다(2026-10-04, CI 리눅스에서 드러남).

**줄 안에 끼는 작은 버튼은 `.btn.sm` 하나다** — 인라인 `style`로 각자 만들지 않는다(값이 `2px 8px`·`2px 9px`·`2px 10px`로 갈려 있었다). 통합 테스트가 인라인 재등장을 막는다.

⚠️ 모바일 필터바는 `overflow-x:auto` **스크롤 컨테이너**다 — 안에 뜬 드롭다운 패널이 잘린다(44px 높이에 갇혀 거의 안 보였다). `.viewMenu .viewMenuPanel`을 `position:fixed`로 빼내 해결했다 — `top:auto`라 정적 위치(칩 바로 아래)는 그대로다. 필터바에 드롭다운을 새로 추가하면 같은 함정에 빠진다.
필터바에는 **보는 범위와 그 곁의 것만** 둔다(2026-10-03) — 경로 재생은 지도 위 `#playBtn`(재생 중에는 같은 자리가 정지), 테마는 ☰의 '파일·설정'이다. 칩 26개 뒤 '보기 설정'에 있을 때는 샘플의 볼거리를 아무도 몰랐다. 샘플로 들어오면(`onboardSample`) 재생을 한 번 권한다.

**모바일 지도 맞춤은 덮인 만큼 비운다**(2026-10-03). `fitTo`·'지도에서 보기'는 일정 시트(도착할 높이)와 열린 장소 정보 패널이 덮은 만큼을 여백에 넣고(`mapFitPadding`) 보이는 곳 가운데로 옮긴다. 시트 높이가 바뀌면 앱이 마지막으로 맞춘 보기를 다시 맞추고(`refitAfterSheet` — **모바일만**: 데스크톱은 snap 값만 바뀌고 휠 확대는 pointerdown이 없어 사람이 옮긴 보기를 빼앗았다), 사람이 지도를 만졌으면 그 보기를 둔다. 진입 맞춤은 칩('전체')과 같은 범위다.
**일자는 색 하나로만 가르지 않는다**(2026-10-03). 일자 색(`PALETTE`)은 10일마다 되돌아오므로 둘째 바퀴의 날(`dayRing`)은 속 빈 고리다 — 칩·범례 점(`dayDot`)과 지도 핀이 같은 규칙이고, 고대비(강제 색) 모드에서도 점·핀 색을 지우지 않는다. 같은 자리의 핀은 **앞선 날이 위**다(zIndex). 구글 확대·축소 단추는 오른쪽 위다 — 오른쪽 아래는 데스크톱 범례가, 왼쪽 아래는 Google 로고가 쓴다.
한국어 줄바꿈은 **어절 단위**다(`body{word-break:keep-all}`) — 공백 없는 긴 글만 넘칠 때 끊는다.

**실행취소는 실수 직후에 닿아야 한다.** ☰의 `undoBtn` 말고도 되돌릴 것이 있을 때만 헤더에 `undoQuick`이 보인다(`updateUndoBtn`, 2026-10-02). 삭제·최적화처럼 큰 변경은 토스트의 '실행취소'가 따로 있다.

- **기준선은 연 순간의 문서다**(2026-10-03) — `load()`가 `histLast`를 세운다. 비워 두면 첫 save가 기준선만 세우고 쌓지 않아 앱을 연 뒤 첫 변경을 되돌릴 수 없었다. 그래서 **조회 결과를 문서에 캐시하는 저장**(호텔 영문명·시세 토큰)은 `saveQuietly()`로 한다 — 사람이 한 일이 아니라 쌓지 않는다.
- **되돌린 것은 다시 할 수 있다** — `redoStack`, ⇧⌘Z·Ctrl+Y·☰ `redoBtn`·토스트의 '다시 하기'. 새 편집과 `adoptRemote()`가 비운다. ⚠️ **여행 삭제를 되돌린 뒤에는 두지 않는다** — 다시 지우는 일은 서버에 삭제 기록(`cloudDelete`)을 남겨야 하는데 스냅샷 한 장으로는 못 한다.
- 토스트는 **무엇을** 되돌렸는지 말한다(`장소 순서 바꾸기를 되돌렸어요`). 이름은 편집 진입점마다 달지 않고 두 상태를 비교해 붙인다(`historyLabel`, 모르면 '마지막 변경'). **보던 범위(N일차)는 지킨다**(`restoreHistory`·`undoWith`) — 지우면서 범위를 바꾼 동작은 그 전 범위를 `undoWith(snap, scope)`로 넘긴다.
- **J가 일정을 바꾼 토스트에는 '되돌리기'가 붙는다**(`applyReplan`·`acceptMove`·`applyDayFlow`). 장소 삭제는 묻지 않는다 — 실행취소가 있고 토스트가 지운 장소의 이름을 말한다. 일자 삭제는 장소가 있을 때만 묻고, 확인창과 토스트가 **뒤 날짜가 당겨지는 것**(`10/22 (목) → 10/21 (수)`)을 말한다(`removeDay`). 편집으로 다른 날에 옮기면 `Day N 맨 뒤로 옮겼어요 · 보기 · 실행취소`다.
- 누를 것이 있는 토스트는 10초(`TOAST_MS`)이고 **마우스·포커스가 머무는 동안 멈춘다.** 뜬 뒤 **다음 Tab 한 번**이면 그 버튼에 닿고, 거기서 Tab이면 왔던 자리로 돌아간다(모달·처음 화면이 떠 있으면 건너가지 않는다). ⚠️ 왔던 자리가 본문이거나 이제 숨어 포커스를 못 받으면 **Tab을 막지 않는다** — 막으면 포커스가 토스트에 갇히고, 포커스가 머무는 동안 토스트는 사라지지 않는다. 버튼이 여럿이면 `toast(msg, color, [a, b])`.

**다시 그려도 키보드 포커스는 남는다.**(2026-10-03) `commit()`·실행취소는 누른 버튼이 다시 그리기에 지워졌으면 같은 역할의 새 요소(같은 id·같은 `onclick`, 닫힌 ⋮ 안이면 그 ⋮)로 옮긴다(`keepFocus`·`sameRoleElement`). 더 알맞은 자리가 있는 동작은 commit 뒤에 직접 옮긴다 — 담기·편집 저장은 그 장소 행(`focusSpotRow`), 삭제는 그 자리에 올라온 다음 행(`focusAfterSpotRemoval`), 수단 바꾸기는 새 수단 버튼, 위로·아래로는 **키보드로 눌렀을 때만**(`:focus-visible`) 옮긴 행의 ⋮를 다시 열어 같은 버튼 — ⋮ 메뉴는 바깥을 눌러도 닫히지 않아 마우스·터치로 옮긴 뒤 열어 두면 목록 위에 떠 남는다. 헤더 실행취소로 마지막 것까지 되돌려 그 버튼이 숨으면 토스트의 '다시 하기'로 간다. 모달을 닫을 때의 포커스 되돌리기(`initAccessibility`)는 앱이 이미 옮겨 둔 포커스를 덮지 않는다.

**같은 곳을 여는 자리는 하나다.** 여행 목록(전환·삭제)은 헤더의 여행 피커 하나로 연다(`openTripList`) — 피커는 데스크톱·모바일 모두 항상 보이고 현재 여행 이름까지 말한다. 2026-09-21 전에는 ☰에도 '여행 목록'이 있었고 피커가 그 버튼의 클릭을 위임해, 같은 모달의 자리가 둘이고 이름이 달랐다.

**마지막 여행을 지우면 처음 화면이다**(2026-10-03, `deleteTrip`·`leaveTripUI` → `showLastTripGone`). 빈 '새 여행'(자차 기본)을 말없이 만들지 않고, 저장소는 비울 수 없어 첫 방문과 같은 샘플을 둔 뒤 여행 목록을 닫고 `showOnboarding()`한다(마지막 공유 여행에서 나갈 때도 같다). 그 토스트의 '실행취소'는 처음 화면 위에서도 눌린다(`#toast`는 inert에서 빼고 z-index를 올린다) — 되돌리면 처음 화면도 걷힌다.

**보는 범위(전체 / N일차)를 바꾸는 규칙도 하나다** — `setDayScope(ad, fitFn)`. 필터바 칩과 지도 범례가 **같이 쓴다.** 재생 중이면 멈추고 새 범위로 다시 시작한다. ⚠️ 전에는 범례가 이 규칙을 지나지 않고 `activeDay`를 직접 바꿔 재생 처리가 빠져 있었다.

**☰ 안에만 있는 것은 있다는 표시를 바깥에 낸다.** 준비 메모·가고 싶은 곳은 메뉴를 열기 전에는 존재를 알 길이 없었다 — `renderMenuBadges`가 ☰ 버튼에 점, 항목에 개수를 붙인다. ⚠️ **개수를 알려고 서버를 묻지 않는다**: 메모는 여행 문서에 있어 언제나 알고, 후보는 이번 세션에서 그 보드를 받아 본 적이 있을 때만 센다. 챙긴 메모(`done`)는 세지 않는다.

**새 장소는 '선택한 장소 바로 뒤'에 들어간다.** 삽입 위치는 모달을 **열 때** `editing.after`에 확정한다(`selectedSpot`이 그 일자에 있을 때만). 저장 시 일자를 바꿨거나 선택이 없으면 맨 뒤. 선택 위치는 카드 강조 말고는 눈에 안 보이므로 `＋ N번 뒤에 장소 추가`로 밝히고, 선택은 `render()` 없이 바뀌므로 라벨 갱신을 `applySpotSelection()`에 묶는다. ⚠️ **선택은 자리 번호가 아니라 장소를 따라간다**(`selectedRef`, 2026-10-03) — 번호만 들면 '위로'를 누른 뒤 강조와 삽입 위치가 그 자리에 들어온 다른 장소에 남았다. 선택한 장소가 사라지면(삭제·원격 반영·실행취소) 선택을 푼다.

**시간 3종을 구분한다.** 도착 **예상**(자동 계산) / `at` 도착 **고정**(내가 정한 계획) / `bookAt` **예약·입장 시각**(상대가 정한 약속 — 일찍 도착하면 그 시각까지 대기로 계산, 늦으면 ⚠️).

**명소 예약요건은 '그 장소의 조건'이고 예약 완료는 '내가 한 일'이다.**(`spot.admission` — 웹 장소 모달의 *명소 예약·입장 준비* · iOS `AdmissionEditorSection`, 2026-09-21에 웹에 들어왔다)

**예약은 장소 편집기에서 한 묶음이다**(2026-10-04 — 웹 `#spotAdmBox` '예약·입장' · iOS `AdmissionEditorSection`). 순서는 예약 요건 → 내 예약 완료 → 예약·입장 시각(`bookAt`)·인원 → 내 예약 링크(`bookUrl`) → 공식 예약 페이지 → 메모다. 전에는 시각이 '시간' 칸에, 내 예약 링크가 상세 설정에, 명소 준비가 상세 설정 안의 또 다른 접힘에 흩어져 있었다. 저장 필드는 그대로다. 이 묶음은 상세 설정 밖에 있어서 적힌 게 있거나 명소·체험일 때만 펴서 시작한다(종류를 모르는 새 장소는 접힌다). iOS는 접힌 머리에 '19:00 · 예약 완료'를 말하고, 내 예약 링크도 이제 고친다(`TripSpot.bookUrl`).

- 요건은 넷이고(`ADMISSION_REQUIREMENTS` — 예약 필수 · 예약 권장 · 예약 없이 입장 가능 · 예약 요건 확인 필요) **이름은 `lib.js`가 원본, iOS `AdmissionRequirement.label`이 복사본이다**(글자까지 같다 — 결제 상태와 같은 이유). 웹 셀렉트박스도 그 상수로 만든다.
- ⚠️ `bookAt`(상대가 정한 약속 시각)·`bookingId`(숙소 예약)로 **추론하지 않는다.** '예약이 필요한데 아직 안 했다'는 판정은 `needsAdmissionBooking`(lib) 하나 = iOS `TripSpot.needsReservation`이고, 일자 카드는 그때만 주의색이다. '확인 필요'뿐인 장소에는 아무것도 붙이지 않는다 — 모든 명소에 칩이 붙으면 정작 필수인 곳이 묻힌다.
- **사람이 확인한 것만 담는다** — `source:'USER'`가 아니면 `normalizeAdmission`이 통째로 버린다(외부가 말한 것을 여행에 들이지 않는다). `checkedAt`은 '지금 확인했어요'를 눌렀을 때만 찍고 저장·조회로 만들어내지 않는다. **링크를 열거나 시각을 적어도 예약 완료로 바뀌지 않는다.**
- `officialURL`은 **https만**(lib `admissionURL` = iOS `SpotAdmission.safeURL`). 웹은 저장 전에 `admissionError`의 문장을 **그대로** 보여 준다 — 서버(`validateTripPayload`)가 같은 함수로 거절하므로 화면이 제 문장을 따로 두면 두 말이 된다.
- 장소 복사는 요건·링크는 물려주고 **`personalStatus`는 뗀다** — 예약은 이 방문의 사실이다(렌터카 픽업 연결과 같은 이유).
- ⚠️ 자동 조회(`GET /api/v1/places/details`)는 **아직 아무 데도 연결돼 있지 않다** — `placeAdmissionDetails`가 언제나 `NOT_CONNECTED`를 돌려준다. 그래서 웹에는 그 버튼을 두지 않았다(앱에는 있다). 없는 정보를 '무료·예약 불필요'로 옮기지 않는다.

**밖에서 들어온 것은 확인 없이 저장하지 않는다.** 공유·붙여넣기·사진은 전부 같은 길을 지난다:

```
공유 → classifyShare → parseBookingCandidate → 중복·여행 매칭 → 미리보기 → (사용자 확인) → 저장
```

- 파싱 순서: **구조화된 메타데이터 → 알려진 제공자 → 규칙 파서 → (그다음에야) AI → 수동 입력.** AI가 첫 수단이 아니다.
- **모호하면 추측하지 않는다.** `10/03`처럼 월/일이 갈리면 `ambiguous:true`와 대안을 함께 돌려주고, 그런 후보는 `disposition:AUTO`가 되지 않는다. `$100`도 어느 나라 달러인지 단정하지 않는다.
- **금액은 엉뚱한 숫자·엉뚱한 통화로 들이지 않는다**(2026-10-02). 통화를 알면 그 기호·코드 **바로 옆** 숫자만 금액이다 — 라벨(총액·total…) 줄 끝까지에서 먼저, 거기 없으면 본문 전체에서(`amountNearCurrency` — 전에는 본문·라벨 뒤 40자의 첫 숫자라 `Check-in 2026-10-30 … 250 EUR`가 2026, `(3 nights): € 1.234,56`이 3이었다). 숫자 바로 뒤의 `:`·`/`만 시각·날짜의 조각이다 — 글자 뒤면 항목 구분이라 `요금:250,000원`·`EUR: 250`·`결제금액(원): 250,000`은 금액이고 `14:30`의 30은 아니다. 세 자리 묶음은 맨 앞이 1~3자리일 때만 잇는다(`28 Sep 2026 450 EUR`가 2026450이 되지 않게). 통화를 모를 때만 라벨 줄의 첫 숫자를 읽고, 그 후보는 `missingFields`에 `currency`가 들어가 AUTO가 되지 않는다. 소수점 기호는 **마지막 구분자의 종류·자릿수**로 가른다(`readAmount` — `1.234,56`·`1,234.56` 둘 다 1234.56). 구분자 하나 뒤 세 자리(`1.234`)는 통화를 알면 천 단위, 모르면 천 단위로 읽되 대안을 `reasons`에 남긴다(통화가 빈 칸이라 AUTO도 아니다). ⚠️ 읽을 수 있는 통화(`CUR_CODES`)와 **저장할 수 있는** 통화(lib `COST_CURRENCIES`)는 다르다 — 밖의 통화(GBP·AUD…)는 정규화에서 `cur`가 떨어져 원화가 되므로, 미리보기는 그 금액을 **싣지 않고**(`amount:null` · `missingFields`에 `amount` · 읽은 값은 `reasons`) — 앱(`SharedImportModel.bookingSeed`)이 후보 금액을 사용자가 고른 통화 칸에 그대로 채우기 때문이다 — `candidateToBooking`은 금액이 실려 와도 미정(`price:null`)으로 두고 읽은 값을 `importedPrice`에 남긴다. ⚠️ **금액 쪽 사정(저장 못 하는 통화·표기가 모호한 금액)은 `ambiguities`에 넣지 않는다** — 배포된 앱은 `ambiguities`가 하나라도 있으면 체크인·체크아웃을 미리 채우지 않아, 금액 한 줄 때문에 날짜까지 다시 치게 된다. 빈 칸(`missingFields`)으로 AUTO를 막는다. 저장 금액은 통화 최소 단위로 반올림한다(`moneyAmount` — 센트를 버리지 않는다).
- 못 읽어도 버리지 않는다 — `rawText`/`rawUrl`을 그대로 돌려줘 메모로 남길 수 있게 한다.
- **붙여넣은 일정 글은 미리보기가 약속한 그대로 저장한다**(2026-10-03, 웹 `openPastePreview`·`pvCommit`).
  읽기(`parseItinerary`)는 시각을 뗀 **뒤에도** 꾸밈을 한 번 더 걷고(`**오전 10시** ✈️ …` — `stripDecor`는 주소 안의 `__`·`*`를 건드리지 않는다), 표 한 장의 `Day`·`날짜` 칸은 값이 둘 이상일 때만 날을 가르며,
  일자 제목에서 **읽은 날짜와 같은 표기만** 떼고(`titleWithoutDate` — 요일 확인은 떼기 전에), 첫 머리글 앞 인사말은 메모가 아니라 `preamble`(원문 보기에만)이다.
  머리글이 하나도 없으면 `undivided`로 '한 날로 읽었어요'라고 말한다. 글의 날짜가 건너뛰면(11/7 → 11/9) 빈 날을 넣을지 **사람이 고르고**(기본은 글의 날짜대로 — `dayLayout`, 7일 넘게 건너뛰면 채우지 않는다. 앱도 같은 선택이다 — 서버가 `ItineraryDraft.dayLayout`(빈 날을 넣었을 때의 자리·건너뛴 곳)을 싣고 iOS 붙여넣기가 고르게 한다. 전에는 앱만 늘 당겨 붙였다),
  링크·카카오 id는 `normalizeDraftDays`가 싣는다(http(s)만). 대상의 '덮어쓰기'는 여행이 비어 있으면 **채우기**다 — 장소만 채우고 이름·시작일·날마다의 수단은 그대로 둔다(`fillTripDays`).
  덮어쓰기는 지울 곳 수를 먼저 말하고 토스트로 되돌린다. 이동 수단은 새 여행 창과 같은 질문·기본값(대중교통)이다(이어붙이기·덮어쓰기는 지금 여행이 실제로 쓰는 수단 `dayModeOf`에서 시작 — 적지 않았으면 자차). 이름은 글의 이름 → 적힌 도시 → 첫 일자 제목으로 제안하고(`suggestTripName`),
  ⚠️ **미리 채운 이름은 검색 앵커로 쓰지 않는다**(`pvCityHint` — 사람이 고쳐 쓴 이름만). 읽을 줄이 하나도 없으면 미리보기로 넘기지 않는다. 미리보기에서 물러나도(`← 고쳐 쓰기`·Esc) 원문은 남고 저장하면 비운다(`pasteKeep`).
- 중복은 **확신이 있을 때만** 말한다(예약번호 일치 등). 애매하면 중복이라 하지 않는다 — 정상적인 두 번째 예약을 막게 된다.
- 어느 여행인지 **단정하지 않는다**. 점수와 이유를 붙인 후보를 주고 고르게 한다.
- 기록(사진·메모)은 시각 → 위치 순으로 일정을 짚어 준다. 못 짚으면 날짜에만 붙인다 — 억지로 고르지 않는다. **클라이언트가 보낸 activityId를 믿지 않고 서버가 다시 짚는다.**
- 사진 **원본은 서버로 올리지 않는다**. PhotosPicker 식별자(`assetRefs`)만 남긴다.
- 공유 키(`shareIdempotencyKey`)는 앱(`ShareQueue.makeId`)과 서버가 **같은 값**을 내야 한다 — 다르면 같은 공유가 두 번 처리된다. `shareKeyParity.test.ts`가 실제 키를 픽스처(`share-key.json`)로 떨어뜨리고 `ShareKeyParityTests`가 대조한다.
  ⚠️ **세는 단위는 처음부터 끝까지 UTF-16 코드 단위다**(JS의 `charCodeAt`·`slice(0,500)`). Swift에서 `prefix(500)`은 **문자**(grapheme 묶음)를 세므로 이모지가 섞인 긴 글에서 갈린다 — 붙여넣는 일정 글에 이모지는 흔하다. 앞뒤 공백도 `.whitespacesAndNewlines`가 아니라 **JS `trim()`과 같은 집합**을 쓴다(U+FEFF를 벗기고 U+0085는 두다). 2026-09-21 전에는 둘 다 갈려 있었고, 파리티가 *소스 문자열 grep*이라 아무도 몰랐다.

**사진 기록은 여행 문서가 아니다 — 찍은 곳과 그 순서를 지도에 얹을 뿐이다.**(2026-11-13, 웹 ☰ '사진으로 동선 보기' · `photo.js` · app.js `importPhotoFiles`·`drawPhotoTrail`)

```
사진 고르기 → readExif(시각·위치만) → 찍은 곳으로 묶기 → 지도에 핀·선   (여기까지 일정은 그대로다)
                                              └→ buildDraft → 붙여넣기와 같은 미리보기 → (사용자 확인) → 저장
```

- **원본은 어디로도 가지 않는다.** JPEG는 앞 256KB만 읽고, 남기는 것은 시각·위치·작은 미리보기(캔버스로 다시 그린 것이라 원본의 메타 정보가 따라오지 않는다)뿐이다. 그것도 **이 기기의 IndexedDB에만** 둔다 — 위치가 든 개인 기록이라 여행 문서(`trip`)에 넣지 않는다(넣으면 동기화·공유 링크·일행에게 간다). 그래서 다른 기기에서는 안 보이고, 받은 사본(`#v=`)에는 올리지 않는다.
- **모호하면 추측하지 않는다.** 위치 없는 사진에 위치를 지어내지 않고 **몇 장이었는지 말한다**(메신저로 받은 사진·화면 캡처에는 위치가 없다). 반구(N/S·E/W) 표기가 빠진 좌표와 (0,0)은 위치가 아니다. 시각은 찍은 시각(`DateTimeOriginal`, 없으면 `DateTimeDigitized`)만 쓰고 **파일을 고친 시각(`DateTime`)은 쓰지 않는다**. 찍은 시각은 그 자리의 벽시계라 시간대로 옮기지 않고 그대로 일자를 가른다.
- **선은 실제로 지나간 길이 아니다** — 찍은 곳을 시간순으로 이은 직선이다. 범례('사진 찍은 순서')와 창이 그렇게 말한다. 시각 없는 사진은 순서를 몰라 점으로만 두고 선에 잇지 않는다. 일정의 선과 섞이지 않게 색은 `PALETTE`에 없는 파랑(`PHOTO_LINE`), 핀은 **네모난 미리보기**다(일정 핀은 번호 동그라미 — 색만으로 가르지 않는다).
- 보는 범위(`activeDay`)를 따른다: N일차는 **그 날짜에 찍은 것만**, 여행 기간 밖의 사진은 '전체'에서만. 여행에 시작일이 없으면 날짜를 맞출 수 없어 전부 보인다. 지도 엔진(`desiredEngine`)·빈 지도 판정(`updateMapEmpty`)·맞춤(`fitAll`·`fitDay`)이 **보이는 사진 기록까지 센다** — 사진뿐인 여행도 지도가 뜨고, 해외에서 찍은 사진이 보이면 카카오가 아니다.
- ⚠️ 사진 핀·선은 일정의 표시와 **따로 그린다**(`photoOverlays`·`_phSig`). `clearOverlays()`에 넣지 않는다 — 장소 하나를 고칠 때마다 사진 핀이 깜박인다. 엔진이 바뀌면 제 서명이 달라져 스스로 옮기고, 테마로 구글 지도를 다시 만들 때만 `syncMapTheme`이 함께 걷는다.
- ⚠️ 사진 기록의 전역(`photoState`·`PHOTO_DB`…)은 `app.js` **위쪽**(`activeDay` 곁)에 둔다 — `render()`가 `ensurePhotoTrail()`을 부른다(실시간 전역과 같은 TDZ 이유). 다 읽은 뒤에는 `render()`만 다시 부른다(저장하지 않는다).
- **일정으로 만드는 길은 붙여넣기와 하나다**(`openPastePreview`의 `pv.photo`). 대상 고르기(`syncImportTarget`)·빈 날 넣기(`dayLayout`)·덮어쓰기 경고·되돌리기가 그대로다. 다른 것은 셋: 이름은 지어내지 않고('사진 찍은 곳 3' — 상호는 사진에 없다) 사람이 적는다 · **위치는 사진의 것이라 이름을 고쳐도 다시 찾지 않는다**(찾으면 찍은 자리가 검색 결과의 자리로 바뀐다) · 찍은 시각은 설명에만 남기고 **도착 고정(`at`)으로 넣지 않는다**(다시 갈 계획으로 쓸 때 모든 장소가 시각에 묶이고 동선 최적화에서 빠진다).
- 근처 이름(`reverseSpot`)은 **제안일 뿐이다** — 칩에 '근처: ○○'로 보이고 '이 이름 쓰기'를 눌러야 이름이 된다(도시만 그대로 쓴다). 국내는 저절로 찾고(카카오는 조회 요금이 없다), **해외는 줄의 '근처 이름 찾기'를 눌렀을 때만**이다(Google 주변 검색은 건마다 과금).
- 사진으로 **새 여행**을 만들면 그 기록을 새 여행에도 한 벌 둔다(`carryPhotoTrail` — 옮기지 않는다. 올렸던 여행에서 사라지면 안 된다). 여행을 지우는 그 자리에서는 사진 기록을 지우지 않는다(되돌리기가 있다) — **다음에 앱을 열 때** 이 기기의 여행 목록에 없는 여행의 기록을 치운다(`purgeOrphanPhotos`). 위치가 든 기록이 지운 여행 뒤에 남지 않게 하려는 것이다.
- ⚠️ **Google 핀은 `gmpClickable`을 켜야 눌린다**(`Engines.google.marker`, 2026-11-13). 지금의 weekly(3.66)는 `gmp-click` 리스너만으로는 핀을 누를 수 있게 하지 않아, 누른 것이 핀을 지나 지도로 떨어졌다 — 일정 핀을 눌렀는데 '장소 추가'나 밑에 있는 가게 정보가 열렸다. 지도 SDK가 막힌 E2E·jsdom으로는 못 잡는다 — 실제 지도에서 눌러 본다.
- iOS 앱의 사진 기록(`trip_memories`·`assetRefs`)과는 **아직 이어지지 않는다** — 그쪽은 서버에 시각·위치를 올리는 개인 기록이고, 웹의 이것은 기기 로컬이다.

**알림은 적게 보내는 것이 목표다.** 이 앱은 일정 알람 앱이 아니라 여행 흐름 판단 앱이다.

- 판단 순서: `departurePlan`(약속 − 이동 − 안전여유) → `tripPulse`(하루 상태 한 마디) → `notificationPlan`(보낼 만한 것) → `pendingNotifications`(이미 보낸 것 제외). 전부 `adaptive.js`에 있다.
- **알림은 단계(stage)가 바뀔 때만 나간다** — `UPCOMING → READY_TO_LEAVE → LATE_RISK`. `dedupeKey`에 단계가 들어 있어 같은 상황은 두 번 나가지 않는다(`notification_log`의 unique).
- 판단 주체를 나눈다: 위치가 필요한 출발·지연은 **기기**(`origin:'DEVICE'`, 로컬 알림), 일정 전체·가격은 **서버**(`origin:'SERVER'`, APNs). 양쪽이 같이 판단하면 두 번 온다.
- 빈 시간 제안 알림은 **Travel Mode가 켜져 있고**, "오늘은 쉬기"(`suppressUntil`) 중이 아니고, 남은 시간이 충분할 때만.
- ⚠️ `stateVersion`은 **계획이 바뀌었을 때만** 달라진다(시간 경과·`availableMin`은 넣지 않는다). 잠금화면·위젯은 이 값이 같으면 다시 그리지 않는다 — 여기에 시간 의존 값을 넣으면 1분마다 갱신되어 배터리를 먹는다.
- `GET /api/v1/trips/:id/travel-state` 하나로 Today + Pulse + 출발 계획 + 알림 계획 + 잠금화면/위젯 압축본을 받는다. 여행 중 연속 호출은 그대로 배터리다.
- 위치는 쿼리로만 받고 **저장하지 않는다**(`locationUsed`로 무엇을 썼는지만 돌려준다). 위치 history를 남기지 않는다.
- 잠금화면·위젯 압축본에 예약번호·URL·placeId를 넣지 않는다 — 잠긴 화면에 계속 떠 있는 정보다. `swiftParity.test.ts`가 이걸 검사한다.

**엔진은 하나다 — iOS는 클라이언트다.** `adaptive.js`를 Swift로 다시 만들면 두 플랫폼의 답이 갈라진다.

```
            adaptive.js  (판단은 여기서만)
                  │
       ┌──────────┴──────────┐
  레거시 웹 · Next 웹      /api/v1  →  iOS
```

- `/api/v1` 라우트는 `@legacy/adaptive.js`를 **그대로 import** 한다(`next/tsconfig.json`의 `@legacy/*` → 저장소 루트). 새 규칙이 필요하면 `adaptive.js`에 넣는다 — `todayView.ts`에 넣으면 웹과 어긋난다.
- 역할 분리: **데이터(Trip·Day·Spot 읽기·쓰기)는 웹·iOS 모두 서버 API(`/api/v1`)를 지난다** — Supabase를 직접 부르는 클라이언트는 없다(`app.js`에 `sb.rpc`·`sb.from`이 없고 통합 테스트가 지킨다). **도메인 판단(Today·Suggestion·Replan)은 iOS가 서버 API에서 받고, 웹은 같은 `adaptive.js`를 브라우저에서 부른다.**
- 쓰기는 전부 **revision CAS**를 지난다. 같은 요청을 두 번 받아도 결과가 같고(`alreadyApplied`), 다른 기기가 먼저 바꿨으면 409로 알린다 — 조용히 덮어쓰지 않는다.
  ⚠️ 응답을 못 받은 재시도는 **저장 전 revision을 싣고 온다**. 그래서 revision이 다르면 먼저 지금 문서에 적용해 보고, 이미 그 상태면 `alreadyApplied`, **실제로 바꿔야 할 때만** 409다(2026-10-02 — 전에는 재시도가 "다른 기기에서 먼저 바뀌었어요"가 됐다). 위치 id(`d0s1`)는 revision이 다르면 다른 장소일 수 있어 `expectedName`이 맞을 때만 믿는다.
  ⚠️ **경로에 따라 그 CAS를 내는 곳이 다르다**: 레거시 Supabase는 `sync_trip` RPC, 운영 NAS는 `TripService` → `PgTripRepository`의 트랜잭션이 같은 규칙(CAS·tombstone·소유한 쪽 우선)을 낸다. 아래에 `sync_trip`이라고 적힌 규칙은 **레거시 경로의 이름**이고, 판정 자체는 양쪽이 같다 — 여행 문서 저장의 역할도 양쪽 다 **저장 트랜잭션 안에서** 다시 본다(NAS는 `updateCas`의 `authorize`). 표지(`CoverService`)는 재인코딩 뒤 저장 직전에 역할을 한 번 더 볼 뿐 같은 트랜잭션은 아니다. 지워진 여행을 `force`로 되살리는 것은 양쪽 모두 **주최자만**이고, 내용이 같은 재시도는 revision이 달라도 충돌이 아니다. 레거시의 멤버 역할 잠금은 RLS를 유지하는 비공개 `tc_private.lock_trip_role`로 처리한다(마이그레이션 `20261002081145`). 실제 PostgreSQL 두 연결 경합은 `next/scripts/pg-concurrency.test.cjs`가 검사한다.
- 이동시간은 **서버 구간 캐시**(`leg_cache`)에 있는 구간만 실제 도로다. 나머지는 직선거리 추정이고, 구간마다 `source`·화면 전체로는 `travelTimeSource`로 그 사실을 실어 보낸다(**하나라도 추정이면 맨 위는 추정**). 클라이언트는 그때 "예상"이라고 표기한다.
  - ⚠️ **응답을 경로 조회에 묶지 않는다.** 하루치는 이미 조회된 것만 싣고 즉시 나가고, 없는 구간은 응답을 보낸 뒤 `legFiller`가 채운다 — 그 날을 처음 열면 추정이고 다음부터 도로다. 판정은 복제하지 않는다: 서버도 웹 `routing.js`를 그대로 쓰고, 국내는 `/api/kakao-directions` 요청을 가로채 **같은 프록시 코드**를 안에서 돌린다.
  - ⚠️ 키(`GOOGLE_ROUTES_API_KEY`·`KAKAO_REST_API_KEY`)가 없으면 라우터가 `null`이라 예전과 완전히 같다. 잠깐인 실패(프록시 429·업스트림 5xx)는 캐시에 남기지 않는다 — 혼잡이 한 시간짜리 "직선이에요"로 굳으면 안 된다.
  - ⚠️ **유료 조회는 하루 예산 안에서만**(2026-10-02, `server/routing/legBudget.ts`). 조회를 일으킨 사람(`Gateway.userId`) 몫과 서버 전체 몫을 함께 떼고(`LEG_FILL_USER_DAILY`·`LEG_FILL_TOTAL_DAILY`, 기본 2000·10000, 센 값은 `leg_fill_usage`), 넘으면 조회하지 않고 추정으로 답한다 — 응답 모양은 그대로다. `legsPending`도 남은 예산만큼만 센다(소진된 날 앱이 오지 않을 도로를 기다리지 않게). 예산을 셀 수 없으면 0이다 — 유료 조회를 열어 두지 않는다. 전에는 요청당 상한(60)뿐이라 좌표를 바꿔 가며 GET을 되풀이하면 끝이 없었다.
- 제안 거절은 `suggestion_feedback` 테이블(RLS)에 날짜와 함께 남는다 — 기기가 바뀌어도 같은 제안이 그날 다시 올라오지 않는다. ⚠️ 레거시 웹은 아직 localStorage를 쓴다(양쪽이 아직 공유되지 않음).
- `next`의 `swiftParity.test.ts`가 **실제 응답 ↔ `ios/.../Contract.swift`** 를 맞춰 보고 픽스처를 다시 만든다. 계약을 바꾸면 여기가 먼저 깨진다.
  - **Swift로 복사한 웹 규칙은 전부 원본이 낸 답과 맞춘다**(2026-10-02). `collabRulesParity.test.ts`가 `collab.js`로 `candidate-board`(집계·상태·합의·배지·묶음·정렬·분류) · `activity-text`(문장·을/를·묶기·상대 시각) · `invite`(토큰·거절 이유·초대 판정·기간·역할·멤버 이름) · `trip-prefs`(정규화·요약·그룹 정리)를, `labelParity.test.ts`가 `lib.js`·`app.js`로 `spot-priority` · `cost-labels`(결제 상태·비용 분류 이름)를 만들고 iOS `CollabRulesParityTests`·`LabelParityTests`가 읽는다. 그 전에는 Swift 테스트가 같은 글자를 손으로 다시 적어, 원본이 바뀌어도 초록이었다. ⚠️ `app.js`는 모듈이 아니라 `PAY_STATE_LABEL`·`COST_KIND` **선언을 소스에서 정규식으로 읽는다** — 줄 수는 상관없고, 선언이 `};`로 끝나고 값이 작은따옴표이며 `COST_KIND` 항목이 `{icon:'…',name:'…'}`(이 순서·이 두 필드)여야 한다. 필드를 더하거나 큰따옴표로 바꾸면 거기서 깨진다. ⚠️ 입력은 서버가 실제로 보내는 모양만 넣는다 — 앱은 응답을 Swift 타입으로 디코딩하므로 그 밖의 모양은 앱에 닿지도 않는다.
  - **`expectCovered`는 중첩 구조체까지 따라 들어간다**(2026-09-21). Swift가 선언한 *타입*을 보고 내려가므로 표본에 값만 있으면 저절로 덮인다. 그 전에는 한 겹만 봐서 호출을 손으로 더해야 했고, **75개 중 32개가 아무도 안 보는 채**였다.
  - 파일 끝의 **계약 점호**가 `Contract.swift`의 모든 struct가 순회에 닿았는지 센다. 새 계약을 넣고 순회에 안 넣으면 거기서 걸린다. 면제는 이유와 함께 목록에 적는다(지금은 `APIErrorBody` 하나 — 오류 봉투는 `errors.ts` 소관이라 방향을 뒤집어 본다).
  - **픽스처는 읽히라고 있다** — `fixtureLiveness.test.ts`가 `Fixtures/`의 모든 파일을 Swift 테스트가 실제로 여는지 점호한다. 2026-09-21에 세어 보니 열한 개 중 셋이 쓰기만 하고 아무도 안 읽었고, 그중 하나(`day-cost-extreme.json`)는 **합계가 Int64 범위를 넘는지** 보려고 만든 파일이었다. ⚠️ 이 점호는 `next`에 둔다 — `ios/**`가 안 바뀌면 iOS 워크플로가 돌지 않는다(`ios.yml`의 `paths` — 이유는 위 `ios/` 항목).
  ⚠️ 계약 구조체에 **저장 프로퍼티를 더하면 XCTest의 memberwise init 호출부가 전부 깨진다**(기본값이 없다). 파리티 테스트는 그걸 안 잡는다 — 필드가 Swift에 *있는지*만 보지 호출부는 모른다. 더하기 전에 `grep 'DayPlanDay('`로 호출부를 세어 함께 고친다. ⚠️ 한 번에 다 보이지도 않는다 — Swift 배치 컴파일은 먼저 깨진 배치에서 멈춰, 2026-09-20 `flight` 추가 때 CI 로그에 `MapRouteTests` 한 곳만 떴지만 실제로는 넷이었다.

**앱의 탭 전환은 앱 복귀가 아니다.** (2026-09-17 "탭을 누를 때마다 로딩" 보고)

- 여행 화면의 모델(`TodayViewModel`·`TripPlanViewModel`·`MapDiscoveryModel`)은 **탭이 아니라 여행이 들고 있다**(`TripHomeView`의 `TripScreenModels`). 탭 화면은 받기만 한다 — 화면이 `@State`로 모델을 만들면 탭을 바꿀 때 뷰와 함께 죽어 돌아올 때마다 서버를 다시 묻는다.
  ⚠️ **탭만이 아니라 시트·push로 들어간 화면도 같은 모델을 쓴다**(2026-09-21). `TripHomeView`가 `.environment(models)`로 내려보내고 `CandidateBoardView`·`BookingListView`가 `shared ?? screenModels?.x ?? owned`로 집는다. 전에는 `shared`를 **명시적으로 받은 곳만** 공유라, 일정의 링크·지도의 시트·`지금`의 예약 링크 넷이 자체 모델을 만들어 **같은 목록을 최대 3벌** 받았다. 여행 화면 밖에서 열리면 environment가 없어 예전처럼 자체 모델로 떨어진다.
- 탭 진입은 `loadIfStale()`이다: 내용이 있고 방금 받은 것(60초)이면 요청이 0, 오래됐으면 **뒤에서** 새로 받는다(내용이 있으니 로딩 화면으로 바뀌지 않는다). 앱 복귀(`scenePhase`)·당겨서 새로고침은 여전히 `load()`다.
- `지금`은 디스크에 남은 지난번 응답을 **먼저 그린다**(`cachedToday`) — 단, 목록이 아는 revision과 같을 때만이고, 그때 '오프라인' 표시는 붙이지 않는다.
- 지도는 한 번 만들면 **숨기기만 한다**(`TripPlanView.mapMounted` + `MapEngineView.isVisible`). 숨긴 동안 카카오는 `pauseEngine`, 구글은 `isHidden` — 버리지 않으니 다시 보일 때 인증·타일을 되풀이하지 않는다. 처음 열기 전에는 만들지 않는다.
- 탭 바는 **언제나 화면 맨 아래다** — 내용 위에 겹쳐 두고 키보드 안전 영역을 무시한다(`TripHomeView.tabBarHeight`만큼 내용이 위에서 끝난다).

**앱 화면은 정보 위계가 먼저다 — 더 많이가 아니라 지금 필요한 것부터.** (2026-09-18 모바일 UI 정리)

- **지금 = 실행, 일정 = 계획.** `지금`의 다음 일정 카드는 출발·도착·이동·머무름을 **알약(`LegPill`)** 으로만 말하고(`NextActionCard.facts` — 없는 것은 말하지 않는다), 여행 전에는 D-day와 예약 정보로 간다. `일정`은 Day별 목록과 편집이다.
- **한 화면에 꽉 찬 주 버튼은 하나다**(2026-09-27 개편). `지금`은 다음 일정의 것(길찾기 또는 다녀왔어요)뿐이고, 그 아래 보조 둘은 `SecondaryActionButton`으로 같은 폭 한 줄, From J 제안은 옅은 `TonalActionButton`과 흐린 `QuietActionButton`(빠져나가는 길)이다. `지금`의 순서는 다음 일정 → 여행 중 안내(얇은 띠 — 2026-10-26에 지도 위에서 올렸다. 화면 세 장 아래라 여행 중인데도 "아예 없다"였다) → 일정 조정 제안 → **오늘 일정 한 장**(`TodayTimelineCard` — 다녀온 곳·다음·남은 곳이 시간순 한 카드, 할 일은 줄의 ⋯·길게 누르기·밀기) → From J → 컨디션 → 지도. 여행 목록은 **여행 중인 여행만 표지**(`LiveTripCard`)이고 나머지는 날짜 칸 줄(`TripListRow`)을 다가오는·날짜 미정·지난 여행으로 묶는다(`TripListViewModel.sections`) — 표지 사진은 출처를 적어야 해서 작은 칸에 못 넣는다.
- **일정은 세로 선 한 줄기다**(2026-09-27, `PlanRail.swift`). 항공편 → 전날 숙소 → 렌터카 픽업 → 장소들 → 렌터카 반납 → 숙소 복귀가 시각 칸 옆의 선으로 이어지고, 표지는 장소 유형 기호를 담은 원(예약 시각이 있으면 `info`로 채운 원), 이동은 선 위의 옅은 알약(`PlanRailLeg`)이다. ⚠️ 선은 **행의 배경**으로 그린다 — 행 안에 무한 높이 선을 두면 List 행이 화면만큼 늘어난다(`PlanSectionLayoutTests`). ⚠️ 선이 끊기지 않으려면 그 행들의 위아래 inset이 0이어야 한다(`PlanRail.railRowInsets`). 첫 줄 위·끝 줄 아래는 비운다(`railEdges`). 장소가 아닌 줄(`PlanRailEventRow`)은 ETA 칸을 비운다 — 숙소 복귀만 하루가 끝나는 시각을 둔다. 숙소 복귀는 같은 줄기의 끝이고 복귀 수단은 그 줄의 ⋯다. 접근성 글자 크기에서는 선을 그리지 않고 시각을 이름 위로 올린다. 하루 머리는 카드가 아니라 종이 위의 명조 제목이고, 고른 날짜 칩은 잉크로 채운다(강조색은 '누를 것').
- **일정 상단은 세 줄이다** — 하루 제목(`headline`) · `이동 2시간 27분 · 예상 ₩456,665`(`TripPlanView.summaryLine`) · `이대로면 15:56에 끝나요`. 총 이동거리·머무는 시간 미정·예약할 곳·하루 예산·비용 미정·교통비 안내는 **'오늘 요약 보기'를 눌렀을 때만**(`dayDetails`). 기본 화면에서는 첫 장소가 요약보다 위에 있어야 한다. Day 칩은 고른 날만 요일·제목까지 말하고 나머지는 `Day 2 / 10/26`뿐이다(`TimeFormat.dayChipShort`).
- **이모지와 벡터 아이콘을 한 화면에 섞지 않는다.** 장소 유형은 `SpotCategory.symbol`(SF Symbols), 이동은 `TravelMode.symbol`, 숙소 이월·복귀는 `house.fill`, 고정 시각은 `pin.fill`. `SpotCategory.icon`(이모지)은 웹·공유 문장과 같은 **글자**용으로만 남는다. 이동 정보는 장소보다 가벼운 알약(`LegPill`)이다 — 장소 이름이 언제나 가장 먼저 읽힌다.
- **색은 뜻이다** — `Ink.accent`(누를 것·고른 것) · `Ink.warning`(시간 경고·미정·확인할 것) · `Ink.danger`(오류·삭제·초과·취소) · `Ink.positive`(완료) · `Ink.info`(상대가 정한 것). 화면이 `.orange`·`.red`·`.green`·`.blue`를 직접 부르지 않는다. 2026-09-21에 남아 있던 46건을 옮겨 **우회가 0**이 됐다. 예외는 하나뿐이다: 구글 지도 마커는 SDK가 `UIColor`를 요구하고 타일 위에서 읽혀야 해서 `MapPalette`의 고정색을 쓴다(`GoogleMapContainer`) — 화면과 갈린 것이 아니라 **다른 매체**다. 한 날의 일정 핀은 `MapPalette.itinerary`(올리브 고정, 2026-09-27 전에는 시스템 파랑이라 올리브 경로선과 갈렸다)이고 지도 탭 목록의 번호 배지가 **같은 색·같은 번호**다. ⚠️ 지도 왼쪽 아래는 Google 로고 자리라 안내·판을 겹치지 않는다(약관) — 지도 위 안내는 위쪽에 둔다. 늦게 끝나는 것은 경고가 아니다 — 자정을 넘길 때(`overloaded`)만 주의색.
- **시스템 기본 모양을 그대로 두지 않는다**(2026-09-27 "전문가가 한 느낌이 없다"). 입구만 명조·종이이고 안쪽은 설정 앱 모양이라 들어가면 다른 앱이 됐다. 규칙:
  - 흐린 글자는 `Ink.soft`·`Ink.faint`다 — `.secondary`·`.tertiary`(차가운 시스템 회색, 134곳이었다)를 쓰지 않는다. 채움은 `Ink.sunken`이지 `Color(.tertiarySystemFill)`이 아니다.
  - 모서리는 `Radius.small / control / card / panel` 넷뿐이다 — 숫자를 새로 만들지 않는다(6~26의 10가지였다).
  - 묶음형 Form·List는 `PaperForm`·`PaperList`로 연다(행이 `Ink.raised` — 시스템 행은 다크에서 차가운 #1C1C1E). ⚠️ `listRowBackground`는 List 자체에 붙이면 행에 닿지 않는다. `.plain` 목록과 행 색을 스스로 정하는 `PlanSpotList`는 제외.
  - 보조 버튼은 `SecondaryActionButton`(주 버튼과 같은 높이의 가라앉은 알약) — 주 버튼 옆·빈 화면 가운데서는 `expands: false`.
  - 내비게이션 제목(명조)·세그먼트 색은 `Typeface.applyUIKitAppearance()` 한 곳이다. ⚠️ **`App.init`에서 바로 부르면 전역 강조색이 시스템 파랑으로 떨어진다** — 한 박자 뒤(`DispatchQueue.main.async`)에 건다. 렌더로 확인한 사고다. ⚠️ **화면에 MapKit `Map`이 있으면 SwiftUI가 제목 글꼴을 시스템 굵은 글씨로 박아 넣어** 외형 설정이 무시된다(지금 탭의 `TodayMapCard` — 탭마다 제목 글꼴이 달랐다). 그래서 여행 화면(`TripHomeView`)은 제목을 `.principal` 툴바 항목으로 직접 그린다(`Typeface.navigationTitle`, 외형과 같은 19pt).
- **지도의 범위(이 날 | 전체)와 검색은 다른 일이다** — 같은 세그먼트에 넣지 않는다(`mapScope` + `mapSearching`). 지도가 뜨기 전에는 스피너만 두지 않고 `MapLoadingPlaceholder`가 무엇을 기다리는지 말한다(실패는 `EmptyStateView`가 따로).
- **'이 날' 지도는 열 때 그날 동선이 통째로 보인다**(2026-09-19). 카메라 규칙은 하나다 — 고른 장소가 있으면 거기로(줌 15·16), 없으면 **핀과 선의 점을 전부 담는 사각형**(`MapBounds.covering(pins:routes:)`)을 맞춘다. 사각형에 선의 점도 넣는 이유는 숙소 복귀(`back`)가 핀이 아니라 선으로만 있어서다. 구글은 bounds fit, 카카오는 bounds fit이 없어 중심 + `MapBounds.zoomLevel(fitting:)`(웹 메르카토르, 256pt 타일)로 간다. 맞추는 때는 **핀이 바뀌었을 때·동선이 처음 도착했을 때·고름을 풀었을 때**뿐이고, 도로가 채워져 선이 바뀔 때는 움직이지 않는다(보고 있는 지도를 흔들지 않는다). ⚠️ `focus`에 첫 장소를 넣지 않는다 — 그러면 첫 장소에 줌인해 나머지 동선이 화면 밖이다(그게 2026-09-19 전 모습). ⚠️ 구글은 뷰가 0×0일 때 fit하면 줌을 못 정한다 — `pendingFit`으로 미뤄 첫 idle에 맞춘다.
- **도시를 건너는 날은 장면으로 나눈다**(`MapScenes`, 2026-09-19). 마드리드 → 세비야 같은 날을 통째로 담으면 사각형이 나라 절반이 돼 도시 안 동선이 점 하나로 뭉친다. 연속한 두 장소가 **25km 이상** 벌어지면 거기서 끊고(`MapScenes.split`), 기본 카메라는 **주 장면**(장소가 가장 많은 묶음, 같으면 뒤쪽 = 잠드는 곳)이다. 지도 위 칩 한 줄(`마드리드 1 · 기차 2시간 30분 · 390km · 세비야 5 · 전체`)로 장면을 바꾸고 전체도 본다 — J가 대신 정하지 않는다. 엔진에는 `frame`(맞출 사각형)만 넘긴다: 핀·선은 그대로 다 그리고 **카메라만** 거기로 간다. 장면 사이 이동은 서버 구간이 있으면 수단·시간·거리, 없으면 직선 거리에 "약"이다. 장소를 고르면 그 장소의 장면이 고른 장면이 되어 고름을 풀면 전체가 아니라 거기로 돌아간다. 장면이 하나인 날은 칩이 없고 예전과 같다.
- 더보기는 설정 앱의 한 줄(아이콘·이름·설명·꺾쇠)이고 행 전체가 눌린다. 큰 카드로 감싸지 않는다. 쓰임으로 묶는다 — 준비(예약·비용·준비 메모) · 함께(같이 짜기·가고 싶은 곳) · 이 기기(오프라인)(`TripPanel.sections`, 칸이 빠지면 `TripPanelTests`가 잡는다). 줄 끝 값은 **이미 손에 든 것만**(인원은 목록 요약, 남은 메모는 받은 문서) — 세려고 서버를 묻지 않는다.
- **날짜는 숫자로 쳐도 되고 달력을 눌러도 된다**(`DateEntryField` — `ISODateText.parseLoose`가 `20261025`·`2026.10.25`를 받고 8자리가 아니면 연도를 추측하지 않는다). 여행 기간은 **시작일–종료일**로 정하고 일수는 파생이다(iOS 여행·하루 설정·새 여행, 웹 여행 설정의 `#tripEnd` — 일수 칸과 서로 맞춰진다). 시작일이 없는 여행만 일수로 정한다.
  **기간 상한은 90일 하나다**(2026-09-20). 정하는 곳은 `lib.js`의 `TC_LIMITS.days`고 — 서버가 생성·수정 양쪽에서 `validateTripPayload`를 지나므로 그 숫자가 곧 저장 가능한 최대치다 — 웹(`#tripDays`의 `max`·`tripDaysInput`)과 iOS(`TripLimits.maxDays`, `NewTripDraft`·`PlanSettingsView`가 함께 본다)는 그 값을 미리 알아 **못 저장할 기간을 입력에서 막는다**. `next`의 `tripLimitsParity.test.ts`가 lib과 Swift를, 통합 테스트가 lib과 마크업을 대조한다.
  **연박 상한도 같은 값이다**(2026-10-02) — `stayNights`·`normalizeSpot`·웹 `#spotNights`의 `max`·iOS `TripSpot.nights`와 연박 Stepper가 모두 `TC_LIMITS.days`(`TripLimits.maxDays`)를 본다. 따로 60을 들고 있을 때 90일 여행의 75박 숙소가 저장할 때마다 60박으로 잘렸다.
  ⚠️ **90은 성능 예산이지 임의의 숫자가 아니다** — 일자 카드는 가상 스크롤이 없어 날짜마다 DOM 약 170개와 `Sortable` 하나를 만들고, `commit()`이 편집마다 `render()`를 부른다. 올리려면 일자 목록 가상화가 먼저다.
  ⚠️ **이미 상한보다 긴 문서의 편집을 막지 않는다**(`TripLimits.maxDays(editing:)`) — 늘리는 것만 막는다. 2026-09-20 전에는 앱 상한이 60이라 웹에서 만든 61일 이상 여행을 열면 `PlanCalendarChange.draft`가 `nil`이라 **이름만 고치려 해도 저장이 꺼졌고**, 기간을 건드리지 않았으니 `datesChanged`가 거짓이라 이유를 말하는 섹션조차 뜨지 않았다.
- 가고 싶은 곳의 분류(`CandidateCategory` = `collab.js` 목록·순서)는 iOS에서도 담을 때 고르고, 보드에서 거르고(`CandidateCategoryFilter` — '분류 없음'과 '기타'는 다르다), 카드에서 바꾼다(`manageCandidate CATEGORY`). 분류를 모르는 소스 구현은 분류 없이 담는다(프로토콜 기본 구현).
- **예약해 둔 곳은 그 자리에서 연다**(2026-09-20). `지금`의 다음 일정 카드에 `예약 열기`가 붙는다 — 서버가 `ActivitySummary.bookUrl`을 이미 보내고 있었는데 그리는 곳이 없었다. 밖에서 들어온 주소라 **여는 쪽도 다시 본다**: `SafeURL.web`(웹 `safeUrl()`과 같은 규칙 — `http`·`https`만, 호스트 필수)을 지나며, 예약 화면의 링크도 같은 함수를 쓴다. ⚠️ `scheme.hasPrefix("http")`로 보면 `httpfoo:`까지 통과한다.
- **항공편은 하루의 표시 항목이다**(2026-09-20). `day.flight`가 계약(`DayPlanDay.flight`)에 실려 앱의 일자 목록 맨 앞에 한 줄로 뜬다(`IB3100 · MAD 08:05 → SVQ 09:00`). ⚠️ **라벨이 아니라 값을 싣는다** — 웹 `flightHtml`의 완성된 문장을 보내지 않고 조각을 보내 앱이 `DayPlanFlight.line`으로 잇는다. ⚠️ 시각은 계약의 다른 시각들과 같이 **자정 기준 분**이다(앱에 `HH:MM` 포맷터를 하나 더 만들지 않는다). ⚠️ **좌표가 없어 동선·ETA·지도에는 들어가지 않는다** — 렌터카 픽업·반납과 같은 이유이고, 그래서 `ForEach` 밖에 둔다(드래그 인덱스). ⚠️ 그 `line`은 **`Contract.swift`가 아니라 앱 타겟에** 둔다(`PlanSpotList.swift`의 `extension DayPlanFlight`) — 계약 파일은 위젯·공유·워치 확장도 **함께 컴파일하는데 그쪽에는 `DesignSystem.swift`(`TimeFormat`)가 없다.** 계약 파일은 데이터만 안다.
  **2026-10-04부터 항공편은 항공 예약의 구간이다** — `booking.segments`(`{date, code, dep, arr, depAt, arrAt}`, `normalizeFlightSegment`, 8개까지)이고 날짜가 있어야 그날에 놓인다. 그 날의 항공편은 `dayFlights`(lib) 하나가 만든다(예약 구간 + 일자의 옛 `day.flight`, 같은 편은 예약 쪽 하나, 출발 시각 순) — 웹 일자 카드(`flightsHtml`, 예약 줄은 누르면 예약을 연다)·계약 `DayPlanDay.flights`(옛 앱을 위한 `flight`는 첫 편)·iOS `PlanSpotList`가 같은 목록이다. 항공 예약은 기간 대신 구간을 받고 기간은 구간의 날짜가 정하며 금액 미정으로 저장할 수 있다(웹 `bkSave` · iOS `TripBooking.validate`). 일자 편집의 항공 칸은 **옛 `day.flight`가 남아 있을 때만** 보이고 '항공 예약으로 옮기기'가 그 값을 구간으로 옮긴 뒤 `day.flight`를 지운다(같은 저장). ⚠️ 여행 시작일이 없으면 구간을 놓을 날이 없다.
- **장소 추가는 한 흐름이다**(2026-09-27 시안, `Features/Plan/AddSpotFlow.swift`). 일정 목록 맨 아래 '＋ 장소 추가'(빈 날에도 같은 자리) → 방법 고르기(장소 검색 / 직접 입력) → 검색은 결과 → **장소 정보에서 '이 장소 일정에 추가'로 바로 담긴다**(보고 누른 것이 확인이다 — 실수는 토스트의 '되돌리기') · 직접 입력은 이름·종류·위치·시간만 묻고 위치는 '위치 추가'(이름·주소 검색 또는 지도 탭 → '이 위치로 선택')다. ⚠️ **검색 결과 목록에서는 사진을 부르지 않는다** — 결과마다 과금되는 요청이 나가고 출처 표기 자리가 없다. 사진은 장소 정보 화면에서만(출처와 함께). 담기·빼기·옮기기의 토스트에는 '되돌리기'가 붙는다.
- 앱의 **저장 실패와 불러오기 실패는 다른 상태다**(`TripDocumentStore.saveErrorMessage`/`loadErrorMessage`). 저장 실패는 '이전 일정으로 돌아왔어요'와 '같은 변경 다시 저장'(실패한 그 revision에서만, 충돌은 제외 — 남의 변경을 덮는다), 불러오기 실패는 '다시 불러오기'다. 버튼 이름이 실제로 하는 일과 같아야 한다.
- 예약 화면(`BookingListView`)의 편집기도 비용 화면과 같은 9분류 편집기다 — 예약이 아닌 분류는 `TripPlanViewModel.saveCostItem`으로 `trip.costItems`에 가고, 그 목록은 비용 화면의 예약 결제 금액에 보인다(예약 화면은 가격 추적 예약만 나열한다).

**계산이 늦게 오는 화면은 반쯤 지어 보이지 않는다.** (앱의 일정 화면 — 2026-09-07에 "화면이 튄다"로 드러났다)

앱의 일자 화면은 **둘로** 그려진다: 문서(즉시)와 서버 계산(`dayPlan`, 늦게). 계산에 딸린 것이 많다 —
🏠 전날 숙소 이월 · 렌터카 픽업/반납 · **구간 줄(장소마다)** · 숙소 복귀 · 하루 합계 · "예상이에요" 안내.
문서만으로 목록을 먼저 그렸다가 계산이 들어오면 이것들이 한꺼번에 끼어들어 **줄이 통째로 밀린다.**

- **첫 시도가 끝날 때까지 목록을 짓지 않는다**(`planAttempted(for:)`). 실패도 '시도'다 — 계속 기다리게 두지 않는다.
- **받은 계산은 날마다 기억한다** — 메모리(`plansByDay`) + 디스크(`cachedDayPlan`). 날을 옮길 때마다 다시 받으면 그때마다 목록이 새로 지어진다. ⚠️ 지난 계산을 읽는 조건은 "**그 날의** 것이 없을 때"다 — `plan == nil`로 보면 앞 날 것이 남아 있어 영영 안 읽힌다.
- **문서가 바뀌면(revision) 기억을 버린다.** 편집한 뒤의 옛 시각을 보여 주느니 다시 받는다 — 잠깐이라도 틀린 숫자를 말하는 것이 비어 있는 것보다 나쁘다. 같은 이유로 **새로고침이 실패했다고 이미 보여 준 계산을 지우지도 않는다**(문서가 그대로면).
- **값이 없어도 자리는 잡는다** — 시간 칸은 계산 전에도 폭을 유지한다(폭 0이면 시각이 도착할 때 이름이 옆으로 밀린다).
- **초기 선택은 계산을 기다리지 않는다.** '오늘로 이동'은 이미 아는 값(`TripSummary.todayIndex`)으로 **시작할 때** 정한다 — 계산이 온 뒤에 옮기면 1일차를 보여 줬다가 오늘로 튄다.
- 웹은 계산을 스스로 하므로 이 문제가 없다. **앱만의 규칙**이다.

**Adaptive Travel OS — 상태 → 제안 → 반영은 한 패턴이다.** 일정 추천·일정 재구성·가격 절약이 각자 다른 흐름을 만들면 안 된다.

- 판단은 전부 `adaptive.js`(순수)에 있고 `app.js`는 배선·표시만 한다. 시각·이동시간·영업요일은 **인자로 주입**한다 → 같은 상태면 항상 같은 추천(렌더마다 순서가 바뀌면 안 됨).
- `adaptState(di)`(app)는 `dayContext(di)`의 `anchor`·`timeline`을 **그대로** 넘긴다. 추천이 출발 기준점을 따로 추론하면 화면과 다른 숫자를 말하게 된다.
- 일정 성격: `bookAt`(상대가 정한 약속)·항공·기차 = **FIXED(침범 금지)** · `at`(내가 정한 시각)·숙소·렌터카 = SEMI_FIXED · 나머지 = FLEXIBLE. 재구성은 **고정 보호 → 완료 유지 → `must` 보호 → 낮은 우선순위(`opt`)부터 제거** 순서를 지킨다.
- **장소 우선순위는 화면에서 3단 한 컨트롤이고, 저장은 `must`/`opt` 두 플래그다**(2026-09-20). 이름은 **꼭 가기 · 보통 · 여유 되면**이다(2026-10-03 — 전에는 '선택'이라 '고른 것'으로 읽혔다. 웹·iOS·Next 카드가 함께 바뀌고 `spot-priority.json`이 대조한다). 붙여넣기 글의 `(선택)` 표기는 입력 문법이라 그대로 읽는다. 고르는 곳은 웹 `#spotPriority`·iOS `SpotPriority` Picker 하나뿐이고, 읽고 쓰는 규칙은 `lib.js`의 `SPOT_PRIORITIES`·`spotPriorityOf`·`applySpotPriority` 한 곳에 있다(iOS는 `Spot.priority`가 같은 규칙을 복제한다 — 순서·문구를 XCTest가 대조한다). 기본값('보통')은 저장하지 않고 **둘이 함께 켜지지 않는다**(둘 다 온 문서는 `normalizeSpot`이 `must`만 남긴다 — 지우는 쪽보다 지키는 쪽이 덜 잃는다).
  ⚠️ 저장 표현을 바꾸지 않는 이유: 엔진의 재구성과 계약(`TripActivity.mustVisit`/`optional`)이 그 두 플래그를 읽는다. 2026-09-20 전에는 **웹이 `opt`만, iOS가 `must`만** 편집할 수 있어, 화면에 없는 이유로 양쪽 추천이 갈렸다.
- 실행 상태는 `spot.status`(`COMPLETED`/`SKIPPED`/`CANCELLED`, 기본 PLANNED는 저장 안 함). **자동 완료 판정은 하지 않는다** — 사용자가 누른다.
- 제안은 한 번에 3(+1)개까지. 불가능한 후보(시간 초과·영업 종료·완료·건너뜀)는 **아예 제외**하고, 넣을 게 없으면 억지로 만들지 말고 쉬는 선택지를 남긴다. 점수는 내부값이고 UI에는 `reasons` 문장만 쓴다.
  ⚠️ **쉬자는 제안은 하루가 움직인 뒤에만**(2026-10-03) — 첫 일정 도착 전이거나 여행 전 미리보기면 `REST`를 내지 않는다(컨디션 LOW면 언제든). '숙소로 돌아가기'(`RETURN_TO_HOTEL`)도 같은 규칙이다 — 가벼운 날 장소 제안이 줄자 미리보기에 '숙소에 들르면 공항이 늦어질 수 있어요'가 올라왔다. 식사 제안의 시각은 빈 시간의 시작이 아니라 **식사 시간대의 시작**이다(`max(창 시작, 11:30)`).
  ⚠️ **여행 중 화면의 맨 위는 '지금' 카드 하나다**(2026-10-03, `renderTravel` · `.travelNow`). 판정은 엔진 상태 하나로 한다 — 머리(`#travelCurrent`)는 시각상 지나왔는데 표시가 없는 곳을 **먼저 묻고**('다녀온 곳을 표시해 주세요' + 다녀왔어요·건너뛰기 — 자동 완료는 없으니 누르지 않으면 뒤 계산이 전부 틀어진다), 없으면 '마지막으로 들른 곳'·'출발 전'이고 할 말이 없으면 숨긴다. 몸(`#travelNext`)은 엔진의 `nextItem` — 머무는 중이면 'N시까지'와 그다음, 아니면 오는 길과 도착이고 다녀왔어요가 바로 거기 있다(먼저 묻는 중이면 두지 않는다 — 한 카드에 둘이면 어느 것이 지금인지 흐려진다). 예전에는 위·아래 두 칸이 서로 다른 가정(위는 하루의 마지막 장소를 '지나왔어요', 아래는 첫 장소를 '다음')에 서 있었고 다녀왔어요는 J 카드 아래에 묻혀 있었다. 길찾기는 **좌표로** 연다(`travelDirLink` — '보기' 링크 `extMapLink`는 이름 검색이라 같은 이름의 다른 곳이 섞인다). 목록 줄은 다녀왔어요가 먼저고 지도·예약 링크(`.tLink`)는 보조다. 숙소는 '다녀온 곳'으로 묻지 않는다(숙소에서 하루를 시작하면 첫 물음이 호텔이었다). 출발 안내가 '지금 출발하면 11:18 도착'이라고 말하는 동안은 계획의 '11:30 도착 예상'을 나란히 적지 않는다 — 계획 시각은 미리보기의 몫이다.
  ⚠️ **고른 날을 무엇으로 보는지는 `travelDayView` 하나다**(2026-10-03) — 오늘(지금 할 일) · 앞으로의 날(계획, 여행 전 미리보기 포함) · 지난 날(돌아보기). 말('오늘'/'이 날'/'Day N에 넣기')과 버튼(다녀왔어요는 오늘·지나온 날만, 넣기는 지난 날이 아니면, 쉬기·숙소로 가기는 오늘만)이 전부 이걸 따른다. 여행 중 다른 날을 볼 때 **오늘의 장소를 그 날로 옮기자는 제안·하루 채우기는 화면이 거른다**(엔진은 그대로) — 오늘 일정이 몰래 줄었다. 지난 여행·지난 날은 제안 대신 돌아보기 문장만이고 문장·컨디션 칸도 숨긴다 — ⚠️ 두 칸이 `display:flex`라 `hidden` 속성만으로는 그대로 보였다(`.travelTune[hidden]`·`.travelEnergy[hidden]` 규칙, 통합 테스트가 style.css를 얹어 계산된 display를 본다). 여행 중이어도 빈 시간이 나중에 시작하면 '지금 한 곳 더'가 아니라 `15:10부터 비는 시간 · 남산서울타워 다음`(`laterKicker`)이다.
  ⚠️ **'한 곳 더'(`NEXT_ACTIVITY`)는 새 장소만이다**(2026-10-02). 그날 일정에 이미 있는 장소(현재·완료·남은 장소, `inPlan`)는 후보에서 뺀다 — 그건 '다음' 카드와 일정 조정(REPLAN)의 몫이고, 넣으면 "공항에 한 곳 더 들르세요"가 된다(`fillGaps`와 같은 규칙). 다른 날에서 옮겨올 후보에서도 공항·역(`transport`)과 숙소는 뺀다. 여행 전·다른 날을 볼 때(`!state.live`)는 '지금'이라고 말하지 않는다(웹 `SG_KICKER_PREVIEW`).
- **늦는다는 말은 사실일 때만 한다**(2026-10-03 3차 UX 검토 — 경복궁에 머무는 동안 내내 '115분 지연'이었다).
  - 일정 조정(`simulate`/`generateReplan`)은 지금부터 굴리되 **머무는 곳은 남은 체류만** 더하고, 시각상 지나온 곳(다녀왔다는 표시만 안 한 곳)은 다시 굴리지 않는다(`nextItem`과 같은 규칙).
  - 빼는 곳은 **늦는 예약 앞에서, 늦음을 실제로 줄이는 곳만**이고 다 고른 뒤 필요 없어진 것은 되돌린다. 숙소(🏠 분류 포함 — `isLodging`, 목록 표시와 같은 `spotCatOf`)·공항·역은 뺄 후보가 아니다.
  - 뺄 것이 없으면 '기존 = 제안'인 카드를 띄우지 않고 `buildSuggestions().notice` 한 줄로 말한다. 문구는 '이대로면 광장시장 11:45 예약에 25분 늦어요'다 — 아직 늦지 않았으니 '지연'·'밀렸어요'라고 하지 않는다. 조정이 필요한 날에는 사람이 말한 것(지쳤어요·숙소로·배고파)이 아닌 '한 곳 더'를 내지 않고, 빈 시간 채우기도 멈춘다(`fillGaps().blocked`). **앱도 같은 문장이다**: `TodayResponse.notice`가 그 한 줄이고, 조정 카드(`ReplanCard`)는 엔진의 제목·설명과 `ReplanPreview.note`(빼는 곳 문장 — `replanDropNote`, 조사까지 맞춘다)를 그린다. 2026-10-03 전에는 앱이 'N분 늦어지고 있어요'·'은(는)'을 따로 만들었다.
  - 출발 안내(`departureAdvice`·`departurePlan`)의 늦음·여유는 **약속(`bookAt`·`at`)이 있는 곳만**이다. 약속이 있으면 예약은 '12:30 예약에 맞춰요', 내가 정한 시각은 '09:00에 도착해요'다. 그 밖의 곳은 "지금 출발하면 11:18 도착"처럼 사실만 말하고 알림 단계는 언제나 `UPCOMING`이다. 지금 머무는 곳은 떠날 곳이 아니라 `null`이다.
- **여유는 다음 고정 일정이 아니라 다음 남은 일정(`state.freeBefore`)까지다**(2026-10-03) — 쉬기 카드·`FREE_TIME` 한 마디·빈 상태 문구가 모두 이 값을 쓴다. 하루 흐름(`planDayFlow`)은 남은 계획을 `PLANNED` 블록으로 함께 그리고 더하는 것만 `SUGGESTED`다. 식당이거나 이름·메모가 식사를 말하는 일정이 그 시간대에 있으면 그 끼니를 또 넣지 않는다(`mealCoveredBy`). 같은 화면의 두 카드(제안·하루 흐름)는 같은 제외 목록을 쓴다(`exclude`·`dismissed`) — 한쪽에서 물리면 열려 있는 다른 쪽도 다시 그린다(웹 `renderSuggestions`·`buildDayFlow`).
- **'가는 길' 이유와 되돌아갈 시간의 기준은 그 빈 시간 바로 뒤의 일정**이다 — 지금 이후 첫 고정 일정이 아니다(15시 제안이 12:30 점심 예약의 '동선과 같은 방향'이 됐다). 뒤에 일정이 없으면 방향을 말하지 않는다.
- **엔진이 묻는 이동의 수단은 일정 화면과 같은 출처다**(`moveModeTo`, 웹 `adaptLegMin` · next `todayView`) — 그날 장소면 그 구간 수단, 다른 날 장소면 그날 그곳으로 가던 수단, 비행기·기차 날의 시내 이동은 도시 안 수단. 일자 수단 하나로 물으면 도착일(✈️)의 3km 제안이 '2분 이동'이었다. 다른 날에서 옮겨올 곳은 60분(`maxMoveMin`)보다 멀면 권하지 않고, 메모·제목이 가벼운 날(`isLightDay` — '가볍·여유롭·쉬엄·휴식·시차')은 빈칸을 한 곳만 채우고 제안 카드도 들를 곳(`VISIT_PLACE`)을 한 곳만 권한다.
- 엔진 문장의 시간은 `durText`(60분이 넘으면 '7시간 25분')이고 조사는 `josa`(받침에 맞춘다 — '을(를)'·'북촌한옥마을는'을 쓰지 않는다)다. 웹의 '⏳ N 대기'도 `fmtDur`로 같은 모양이다. 예약까지 한 시간 넘게 비면 그 장소 줄에 '＋ 그 사이에 담기'(`addSpotBefore` — 앞 장소를 고르고 추가를 연다)가 보인다 — 툴팁에만 있어 폰에서는 없었다. 동선 최적화 경고의 늦음도 `fmtDur`다.
- 거절(`SKIPPED`)은 `tripcanvas_suggest_v1`에 **그날 날짜와 함께** 저장돼 같은 날 반복되지 않는다. 추천 결과 자체는 여행 데이터에 저장하지 않는다 — 수락한 것만 일정에 반영된다.
  ⚠️ **`loadSuggest()`는 그 `let` 선언들 뒤에서 부른다**(2026-10-03). 시작 IIFE에서 부르던 동안 TDZ 오류가 `try`에 조용히 삼켜져 거절·컨디션이 한 번도 되살아나지 않았고, 그 상태로 하나를 건너뛰면 저장소의 이전 거절까지 덮였다. 거절 날짜는 거르는 쪽과 같은 **여행지 시계**(`travelClock().todayISO`)로 적는다. 컨디션·문장은 고른 날(`day`)과 함께 남고 다른 날 열면 보통으로 돌아간다(`syncAdaptDay`) — '오늘 컨디션'이다. 엔진은 상위 N개를 자른 뒤에 거절을 거르므로 화면이 물린 만큼 더 받아 N개를 채운다('다른 제안 보기'가 빈 목록으로 떨어졌다). 받아들인 쉬기·숙소 복귀는 카드를 접고 '쉬는 중이에요' 한 줄로 남기며 그날 다시 권하지 않는다. 식사 제안은 종류 식당·검색어 '맛집'으로 장소 추가를 열고, 닫거나 담으면 여행 중 화면으로 돌아온다(`_spotFromTravel`).
- 자연어("오늘 좀 피곤해서 많이 걷기 싫어")는 `parseIntent`로 **옵션(energyLevel·maxTravelMin·walkAverse·mealFocus·wantRest)만** 바꾼다. 충돌·운영시간·이동시간 판단은 그대로 deterministic 로직이 한다. 못 알아들으면 알아들은 척하지 말고 그렇게 말한다.
  ⚠️ **알아들었다고 했으면 순위가 실제로 읽는다**(2026-10-03 — '이해했어요'라고 해 놓고 제안이 그대로였다). 지쳤어요(LOW)는 쉬기·숙소를 위로 올리고 90분(`lowEnergyMaxStayMin`)보다 긴 방문을 빼며, 배고파(`mealFocus`)는 '지금 식사부터 하기'(`c-eat-now`)를(제안 카드에만 — '지금'의 일이라 하루 흐름(`fillGaps`)에 넣으면 머무는 곳 위에 겹친다. 흐름은 빈 시간 안의 끼니만 넣는다), 숙소로(`wantRest`)는 숙소 돌아가기를 맨 위에 둔다. 쌩쌩해요(HIGH)는 이동을 덜 아끼고 오래 둘러볼 곳을 앞에 둔다.
  **해석은 한 곳이고 앱은 클라이언트다**(2026-09-21). 웹은 `resolveIntent`를 직접 부르고, 앱은 문장을 `GET /api/v1/trips/:id/today?intent=…&energy=…`로 보내 서버가 같은 함수로 해석한 결과(`TodayResponse.intent` = `IntentEcho`)를 그린다 — 규칙을 Swift로 옮기면 같은 문장에 두 답이 나온다.
  ⚠️ **합치는 규칙은 `resolveIntent` 하나다**: 컨디션은 **문장이 말했을 때만** 덮어쓰고(안 말했으면 버튼 값이 남는다), 조건은 **문장이 통째로** 정한다(앞 문장의 걷기 제한이 "밥 먹자"에 따라붙지 않는다). 계약 밖의 컨디션 문자열은 보통으로 떨어진다.
  ⚠️ **낱말이 아니라 말을 본다**(2026-10-02). 부정이 그 말에 붙어 있으면(앞 어절의 '안'·'못', 뒤의 '-지 않'·'-ㄴ 건 아니'·'(이) 없'·'말고') 그 말은 **하지 않은 것**이고 반대로 뒤집지도 않는다 — "하나도 안 피곤해"는 LOW도 HIGH도 아니다. 사이에 정도 부사가 끼어도 같은 말이고("기운이 하나도 없어"는 LOW), 부정 꼴이 곧 뜻인 말은 그 꼴째로 읽는다("무리하지 말자"는 쉬자는 말, "아직 점심 안 먹었어"는 배고프다는 말). 컨디션이 엇갈리면("피곤한데 더 보고 싶어"·"피곤하긴 한데 괜찮아") **정하지 않는다**(버튼 값이 남는다) — 단 다른 것이 괜찮다는 말("가까운 데면 괜찮아"·"걷는 건 괜찮아")은 컨디션이 아니다. '괜찮아'·'걷는 건'·'기운'처럼 무엇을 말하는지 모르는 낱말로 조건을 만들지 않는다.
  ⚠️ 웹은 컨디션을 말한 문장인데 엔진이 정하지 않았으면(부정·엇갈림) **'못 알아들었어요'라고 하지 않는다**(2026-10-03, `renderIntentEcho`) — 지금 어떤 컨디션으로 보고 있는지와 '보통으로 바꾸기'를 준다. 규칙(부정은 뒤집지 않는다)은 그대로다.
  ⚠️ **저장하지 않는다.** 문장은 요청마다 오고 서버는 이번 계산에만 쓴다(위치와 같은 규칙). 기기 쪽도 웹·앱 모두 로컬이다.
  ⚠️ **문장을 보낸 응답은 디스크에 담지 않고, 담긴 것을 먼저 그리지도 않는다**(iOS) — 그 캐시는 문장 없이 받은 것이라 "배고파" 한 번이 다음 날 아침에 되살아나거나 에코 없는 옛 제안이 잠깐 보인다.
  ⚠️ **`travel-state`에는 문장을 싣지 않는다** — `stateVersion`에 컨디션이 들어 있어 타이핑마다 잠금화면·위젯이 다시 그려진다. 에코(`IntentEcho`)는 Today 응답에만 있고 압축본에는 없다(사람이 쓴 문장이 잠긴 화면에 떠 있으면 안 된다).
  ⚠️ `IntentEcho`는 **아는 키만 눕힌다**(`maxTravelMinutes`·`walkAverse`·`mealFocus`·`wantRest`) — 엔진이 내부 `prefs` 키를 늘려도 계약이 흔들리지 않고, 앱은 임의 딕셔너리를 디코딩할 수 없다. 좁히지 않은 상한은 **null**이다(0과 섞지 않는다).
- 빈칸 채우기(일부 계획 있음)와 하루 flow(계획 없음)는 **같은 엔진**이다 — `fillGaps`가 창마다 여러 칸을 채우고 `planDayFlow`가 고정 예약과 합쳐 오전/점심/오후/저녁으로 묶는다. 둘 다 **미리보기**이고 수락해야 일정에 들어간다.
- ⚠️ 활동의 시작은 도착 예정(`eta`)이 아니라 `depart`다. 19시 예약을 13시에 "진행 중"으로 보면 그 대기시간이 빈 시간에서 통째로 사라진다.
- UI는 여행 모드(`#travel`) 안의 `#travelSuggest`. 카드 버튼은 inline onclick 없이 `createElement`+`onclick`으로 만든다(장소명 이스케이프 사고 방지).

**함께하기(협업)는 서버가 결정한다 — 화면은 감출 뿐이다.** (`docs/collaboration.md` · `docs/backend-architecture.md`)

⚠️ **강제하는 주체가 경로마다 다르다.** 레거시 Supabase는 RLS·RPC가, 운영 NAS는 `CollabService`·`TripAuthorizationService`와 Repository가 막는다(새 DB에는 RLS가 없다). 아래 RLS·RPC 세부는 **레거시 경로의 규칙**이고, 서버를 고칠 때는 NAS API 권한 테스트도 함께 본다. 화면 쪽 판정(`readOnly()`·`guardEdit()`)은 양쪽에서 같다.

- 여행은 여전히 `trips` 한 행이고 `trips.user_id`가 소유자다. `trip_members`가 EDITOR/VIEWER를 더하고, `trip_invites`는 **토큰 해시만** 저장한다(원문은 만든 순간 한 번만 돌려준다).
- RLS: 읽기는 소유자 OR 활성 멤버 · 쓰기는 소유자 OR EDITOR · 삭제·초대·역할 변경은 소유자만. 정책은 전부 `tc_trip_role()`(security definer) 하나만 부른다 — 정책끼리 서로 참조하면 재귀다. ⚠️ `tc_trips_lock_owner` 트리거가 `user_id` 변경을 막는다 — 정책만으로는 편집자의 소유권 탈취를 못 막는다.
- `sync_trip`/`tombstone_trip`은 멤버를 인식한다. VIEWER 쓰기·멤버의 삭제·나간 사람의 저장은 **42501**(hint에 이유). 클라이언트는 42501을 `forbidden`으로 멈추고 **재시도 루프에 넣지 않는다**(`isForbiddenError`).
- **거절 문구는 서버가 말한 이유가 먼저다**(2026-09-20, `forbiddenText`). 지금 서버는 왜 막았는지를 한국어 문장으로 보내므로(`errors.ts`의 기본값 + 각 서비스의 message) 그걸 그대로 전하고, **문장이 없을 때만** 역할로 짐작한다. 웹·iOS가 같은 규칙을 쓰고 `forbidden-text.json` 픽스처가 대조한다 — 화면마다 제 문장을 두지 않는다(로컬 사전 판정인 웹 `guardEdit`·iOS `canEdit` 가드도 이걸 지난다).
  ⚠️ 사람에게 쓴 문장인지는 **한글이 있는가**로 가른다(`isHumanMessage`) — 레거시 경로는 기계 토큰(`TRIP_FORBIDDEN`)이나 원시 Postgres 영문(`permission denied for table trips`)을 주는데 그건 사용자에게 보이면 안 된다.
  ⚠️ `hint` 갈래는 **레거시 Supabase 전용**이다 — `api.js`의 `toError`가 hint를 싣지 않아 오늘의 서버에서는 닿지 않는다. 2026-09-20 전에는 그 죽은 갈래 때문에 "주최자는 나갈 수 없습니다 — 여행을 삭제하거나 넘겨 주세요" 같은 구체적 안내가 전부 "이 여행을 바꿀 권한이 없어요"로 뭉개졌다.
- 웹: `readOnly()`/`guardEdit()`가 `#v=` 읽기전용과 VIEWER를 한 곳에서 판단한다 — **편집 진입점을 새로 만들면 반드시 이걸 거친다.** 로그아웃·로컬 전용 여행은 항상 소유자(`roleOf`)라 혼자 쓰는 여행은 예전 그대로다.
- ⚠️ **공유가 둘인데 성질이 다르다**: `읽기 전용 링크`는 LZString 스냅샷이라 **만든 순간의 사본**이고 이후 수정이 반영되지 않는다. `멤버·편집 초대`만 같이 고치는 길이다. 복사한 자리의 toast가 그 사실을 말하고 초대로 바로 넘어갈 수 있게 한다(2026-09-21).
  받는 쪽도 그 사실을 안다(2026-10-03): 링크는 만든 시각 `sharedAt`을 싣고(`normalizeTrip`이 모르는 필드를 보존해 `parseTripPayload`를 지나도 남는다 — 받은 사본을 다시 공유하면 원래 시각 그대로), 띠(`renderRoBar`) 한 줄이 "N월 N일 HH:MM에 만든 사본 · 이후는 안 보임 · 같이 고치려면 초대"를 말한다. '내 여행으로 저장'은 이름에 **`(사본)`**을 붙이고 `sharedAt`·`sample`을 뗀다(받은 것이 샘플이어도 저장한 것은 내 여행이다). 빠져나가는 길은 띠의 **닫기**와 여행 목록(보기 중에는 '내 여행으로 돌아가기' 출구다)이다.
  ⚠️ **보기(`#v=`) 중에는 `save()`가 아무것도 쓰지 않는다** — 그래서 저장소를 바꾸는 진입점(새 여행·붙여넣은 새 여행·가져오기·샘플 열기·목록에서 고르기)은 먼저 `leaveViewMode()`를 부른다. 안 그러면 '만들었어요'라고 말해 놓고 저장되지 않고, 메모리에 남은 그 여행이 나중에 '내 여행으로 저장'과 함께 유령처럼 나타난다. 고칠 수 없는 여행(`readOnly()`)의 ⋮에는 '장소 정보'만 둔다.
  주소가 할 일을 들고 오면(`#v=`·`#join=`·`#reset=`·가입 확인 — `arrivedByLink`) 처음 화면(온보딩)을 띄우지 않는다. 처음 온 사람이 그 일을 끝내지 않고 닫으면(띠의 닫기·초대 창의 닫기) 그때 띄운다(`showDeferredOnboarding` — 돌아갈 내 여행이 없다). 샘플은 서버에 없으므로 같이 짜기·가고 싶은 곳은 로그인을 묻기 전에 멈춘다(`refuseSampleCollab`).
- 초대 링크는 `#join=<token>` 하나다. 미리보기(`invite_preview`, anon 가능)는 이름·기간·역할까지만 주고, 본문은 `accept_trip_invite`로 멤버가 된 뒤 RLS 아래에서 내려온다. 공유받은 여행의 "삭제"는 `leave_trip`이다.
  웹 초대 창은 상태마다 **제목부터** 다르다(2026-10-03 — '쓸 수 없어요'·'확인하지 못했어요'(다시 시도)·형식이 틀린 링크도 같은 창). 메신저가 붙인 꼬리(끝 구두점·`&utm=…`)는 `joinTokenFromHash`가 떼고 판정은 그대로 `parseJoinHash`(iOS 복사본이 있어 규칙은 바꾸지 않았다)다. 'iOS 앱에서 열기'는 iPhone·iPad이고 참여할 수 있는 초대일 때만 선다.
- 실시간은 `trip_activity` 이벤트로 온다(아래). `pullTrip`은 여전히 폴백이다 — 탭 복귀·패널 열기에 최신본을 당기고, 로컬 편집이 있으면 기존 충돌 카드로 넘긴다(조용히 덮어쓰지 않는다).

**실행취소는 내가 한 것만 되돌린다 — 남의 변경이 끼어들기 전까지만.**(2026-09-20)

- 깊이는 플랫폼마다 다르고 **그건 의도다**: 웹은 30단계(`histStack` — save마다 직전 store 전체를 쌓는다), iOS는 1단계(`undoDocument`). 앱의 되돌리기는 한 번이 곧 서버 PUT이라 스택을 쌓으면 N단계 = N번 왕복이고, 중간에 실패하면 어디까지 돌아갔는지 말해 줄 수가 없다. 앱 편집은 장소 추가·이동·삭제처럼 굵어서 한 단계로 대부분 막힌다.
- **같아야 하는 것은 깊이가 아니라 무효화 규칙이다.** 일행·다른 기기의 변경이 로컬에 들어오면 그 이전 스냅샷은 전부 버린다 — 웹은 `adoptRemote()`(`pullTrip` · 충돌 카드의 `replaceWithRemote` · 로그인 병합 `syncOnLogin` · 다른 탭의 기록을 들이는 `adoptExternalStore` 네 곳을 감싼다 — 다른 탭이 `pullTrip`으로 받아 둔 일행의 변경도 storage 이벤트로 이 탭에 들어온다, 2026-10-02), iOS는 `apply()`가 남의 revision을 보면 `undoDocument`를 비운다(`canUndo`의 `undoRevision == revision`).
- ⚠️ **왜 버려야 하는가**: 안 버리면 ↩️ 한 번에 일행의 변경이 통째로 사라진다. 그게 화면에서 끝나지 않는 이유는 그때 로컬이 **이미 새 revision을 들고 있어서**다 — 되돌린 옛 문서가 그 revision 위에 올라가 서버 CAS가 정상 저장으로 통과시킨다. 2026-09-20에 재현해 고쳤다(`test/integration.test.js`의 "일행의 변경이 도착하면 실행취소로 그것을 지울 수 없다"). **원격본을 store에 들이는 코드를 새로 만들면 반드시 `adoptRemote()`를 지난다.**
- 버전 이력에서 복원하는 것(`↩️로 되돌리기 가능`)은 **내 동작**이라 히스토리에 쌓는다 — 원격 반영과 다르다.

**앱의 실시간은 여행이 붙고, 화면은 듣기만 한다.**(2026-09-20)

- 소켓은 **여행 하나에 하나**다. `TripHomeView`가 여행을 보는 동안 붙고(`key:"trip"`), '가고 싶은 곳' 보드가 제 구독을 더한다(`key:"candidates"`). ⚠️ **키가 필요한 이유**: 전에는 `RealtimeClient`가 핸들러를 하나만 들어, 이미 붙은 여행에 두 번째 화면이 붙으면 그 화면의 핸들러가 **조용히 버려졌다**. 이제 같은 키면 갈아 끼우고, `disconnect(key:)`는 **남은 구독자가 있으면 소켓을 닫지 않는다**(시트를 닫았다고 일정이 실시간을 잃으면 안 된다).
- 무엇을 다시 읽을지는 `TripLiveRefresh.decide`(순수)가 정한다 — `liveEffects`(`collab.js`가 소스)를 그대로 쓰고 **화면이 이미 내용을 들고 있을 때만** 켠다. 닫힌 시트는 열 때 `loadIfStale`이 챙기므로, 안 보는 화면 때문에 소켓마다 네트워크를 쓰지 않는다.
- 갈래: `pull`→`지금`·`일정` · `members`→함께하기 멤버 · `activity`→함께하기 활동 기록 · **후보 목록은 보드가 제 구독으로 받는다**(여기서도 읽으면 보드가 열렸을 때 두 번 받는다).
- ⚠️ 함께하기는 `load()`(4건)가 아니라 `applyLive(members:activity:)`로 **바뀐 것만** 읽는다 — #34가 없앤 "이름 하나 바꿔도 4건"이 소켓마다 되살아나면 안 된다.
- ⚠️ `pull`은 `doc && !mine`이라 **내 편집의 에코로는 일정을 다시 읽지 않는다**(내 기기 화면은 이미 그렇다). 반면 후보 목록은 내 것이어도 읽는다 — 날짜 표시는 서버가 문서를 보고 바꾼다.
- 백그라운드에서는 전부 끊고(§34) 복귀할 때 두 화면이 각자 다시 붙는다. 못 붙어도 앱은 그대로다 — 당겨서 새로고침이 폴백이다.

**여행 준비 메모는 일정이 아니다.** 비자·입국 준비·교통 이용법·특산품처럼 **날짜에 붙지 않는** 것들은 `trip.notes`에 산다(분류 `cat` 9가지 · `TRIP_NOTE_CATEGORIES`).

- **여행 문서에 넣는다** — 일행이 같이 보고 같이 고쳐야 하므로 기기 로컬(`tripcanvas_cfg`)도, 개인 소유인 여행 기록(`trip_memories`)도 아니다.
- 일자 카드에 끼우지 않는다: 시간을 차지하지 않는 것을 타임라인에 넣으면 동선이 거짓말을 한다.
- 확인한 메모(`done`)는 지우지 않고 가라앉힌다 — 무엇을 이미 챙겼는지가 목록에 남아야 한다. 기본값은 저장하지 않는다.

**후보 장소(가고 싶은 곳)는 아직 일정이 아니다.** 여행 문서가 아니라 `trip_candidates`·`candidate_reactions`에 산다 — 넷이 동시에 하트를 눌러도 리비전 CAS가 서로를 걷어차지 않고, **보기 권한도 의견은 낼 수 있어야** 하고, 한 사람 한 표를 DB(`unique`)가 보장해야 하기 때문이다.

- 한 줄 규칙: **보기 권한은 의견만 낸다 — 여행에 내용을 만들지는 않는다.** 반응(MUST/OK/PASS)은 활성 멤버 전원, 후보 추가·일정 반영은 EDITOR 이상. 후보를 **빼는** 기준은 역할이 아니라 '누가 냈는가'다(제안자 또는 소유자).
- 두 테이블 모두 **읽기 정책만** 있고 쓰기 정책은 없다 — 변경은 전부 RPC(security definer)를 지난다. `add_trip_candidate` · `list_trip_candidates` · `react_to_candidate`(멱등 upsert, `null`이면 거두기) · `manage_trip_candidate`.
- 분류(`category` · `CANDIDATE_CATEGORIES`)는 **표시와 거르기를 위한 것이지 결정이 아니다** — 순위를 바꾸지도, 묶음 규칙을 건드리지도 않는다. '아직 고르지 않음'(null)과 '기타'(ETC)는 다른 상태다. 담을 때 모르는 값이 오면 담기를 실패시키지 않고 고르지 않음으로 떨어뜨리고, 분류만 바꾸는 요청에서는 거절한다(떨어뜨리면 아무 일도 안 한 것이 된다).
- ⚠️ RPC 인자를 더할 때 **기본값이 있어도 `create or replace`는 교체가 아니라 중복 정의(overload)** 다 — 옛 시그니처를 먼저 `drop` 하지 않으면 기존 호출이 `function is not unique`로 죽는다(2026-09-17 `add_trip_candidate`).
- ⚠️ **인기순 자동 반영은 없다**(§12·§79). `sortCandidates`의 관심 순은 **표시일 뿐 결정이 아니고**, 일정에 넣는 것은 언제나 사람이 누른다. 넣을 때도 최적 위치를 추측하지 않고 고른 날 맨 뒤에 붙인다.
- ⚠️ `candidateMood`의 `LOVED`("다들 좋아해요")는 **전원이 의견을 냈고 아무도 PASS하지 않았을 때만**이다 — 둘이 좋다고 넷의 마음을 말하지 않는다. 보드는 결정 못 한 것을 맨 위에 둔다(순위가 아니라 *어디에 한마디가 필요한지*).
- ⚠️ `scheduled_ref`는 장소 id가 아니라 **'2'(2일차) 같은 위치 표시**다 — `normalizeTrip`이 모르는 필드를 떨어뜨려 장소에 안정적인 id가 없다. 그래서 "후보로 되돌리기"는 후보 표시만 되돌리고 일정의 장소는 그대로 둔다.
- 이름표는 `tc_member_label()`이 만든다 — **계정 이메일은 여행에 절대 나오지 않는다**(§69).

**활동 기록과 실시간은 한 테이블이다.** `trip_activity`는 **트리거가 쓴다**(RPC 본문을 건드리지 않는다 — 어떤 경로로 바뀌든 같은 기록). 실시간 퍼블리케이션에는 이 테이블의 INSERT만 실린다 — 여행 문서(jsonb 전체)는 내보내지 않는다.

- 클라이언트는 payload를 **신호로만** 쓴다: `liveEffects`가 무엇을 다시 읽을지 정하고(후보 보드 / 역할·인원 / 문서 pull) 내용은 RPC로 다시 읽는다(§41). 400ms 디바운스. 실시간이 죽어도 앱은 그대로(탭 복귀 pull 폴백). 구독은 보고 있는 여행 하나 — `ensureLiveChannel()`이 렌더마다 불려 전환·로그아웃을 따라간다.
- ⚠️ **활동 행을 UPDATE로 합치지 말 것** — INSERT 구독자가 못 받는다. 읽기 쉬운 묶음(같은 사람의 연속 저장 "(N번)", 같은 후보의 마지막 반응만)은 화면의 `condenseActivity`가 한다(§39).
- ⚠️ 실시간 전역(`liveCh`·`liveKey`…)은 `app.js` **위쪽**(`tripRoles` 곁)에 둔다 — `updateAuthUI()`가 로드 직후 `ensureLiveChannel()`까지 부르므로 아래에 두면 TDZ로 스크립트가 죽는다.
- 무엇을 **안** 남기는가: 소유자 멤버 행 · 제안자 자동 MUST(같은 트랜잭션의 `created_at`으로 구별) · 반응 거두기 · 후보 빼기 · **혼자 쓰는 여행의 저장**(§95). 여행당 최근 300건.
- 알림(toast)은 **남이 후보를 담았을 때와 새 멤버뿐**(§51). 반응·코멘트·일정 변경은 화면 갱신으로 끝. 내 저장(`mine`)은 당기지 않는다.
- ⚠️ 일행의 **일정 변경은 토스트를 띄우지 않는다.** 변경은 이미 화면에 그려져 있고, 일행이 편집을 이어가면 저장마다 같은 문장이 반복된다. 대신 둘로 알린다: 헤더 아래 `#livePresence` 한 줄(누가 바꿨는지 — `condenseActivity`가 연속 저장을 "(N번)"으로 묶고 **쌓이지 않고 갈린다**)과, 바뀐 일자 카드의 `.remoteChanged` 점(그 날을 열면 지워진다 — `remoteChangedDays`). 어느 날이 바뀌었는지는 `changedDayIndexes`가 pull 직전/직후 문서를 비교해 정한다.
- 코멘트는 **후보에만** 붙는다(장소에는 안정적 id가 없다). 의견이라 보기 권한도 남기고, 지우기는 쓴 사람·주최자. 문장은 `activityText`, 이름표는 `tc_member_label()` — 이메일은 없다.
- 반환형이 바뀌는 RPC(`list_trip_candidates`)는 `drop function` 후 `create` — `create or replace`는 반환형 변경을 거부해 마이그레이션 재적용이 깨진다.

**취향은 여행별이고, 합의 점수는 화면에 없다.** `trip_members.prefs`(jsonb)에 산다 — 고정 프로필이 아니다(§18). 서버 `tc_norm_prefs`와 클라이언트 `normPrefs`가 **같은 화이트리스트**라 미리보기와 저장본이 갈리지 않고, 저장 뒤에는 서버가 돌려준 것이 이긴다.

- 취향은 의견이다 — 보기 권한도 남기고 본인 것만 바꾼다. 활동 기록에 남기지 않는다(§38).
- `groupContext`는 정리만 한다(§62): 다수 페이스 · **가장 약한 사람 기준**의 걷기 · 아침/밤 제약 · 함께 관심 · 관심 vs 별로 충돌. 자동으로 빼자고 하지 않는다(§23).
- `consensusOf`는 단순 다수결이 아니다 — MUST/PASS 무게가 다르고 **아직 말하지 않은 사람만큼 확신을 줄인다**. §20의 예(A: MUST2·OK1·PASS1 = CONFLICT, B: MUST1·OK3 = GOOD_MATCH)에서 B가 위다. ⚠️ **점수(0~100)는 내부값이다 — 화면에는 문장만**(§21·§22). 테스트가 문장에 숫자가 없음을 확인한다.
- 카드 배지(`candidateVerdict`)는 **두 명 이상**이 말했을 때만 합의 문장이고, 아니면 2단계의 mood다. 보드는 **묶음이 정렬보다 먼저다** — "관심 순"은 묶음 안에서만 점수 순.
- 취향은 아직 후보 점수에 안 들어간다(후보에 카테고리가 없다). 동선·시간·예약 요소(§20)는 제안 단계에서.

**갈린 후보는 자동으로 빼지 않고, 제안은 미리보기다.** MUST와 PASS가 같이 있으면(`candidateConflict`) 카드가 세 선택지(§24)를 보인다 — 다 같이 방문(기존 일정에 넣기) · 자유시간으로 분리(다음 단계, 안내만) · 이번 일정에서는 제외(`REJECT`). 제외는 **상태**라 의견·한마디가 남고 `REOPEN`으로 돌아온다. 결정은 활동 기록에 한 번만 남는다.

- `buildGroupProposal`은 반대 없고 두 명 이상 말한 후보만 골라 **어느 날**에 넣을지 정한다(좌표 있으면 그 날 마지막 장소에서 가장 가까운 날, 없으면 장소가 적은 날, 위치는 맨 뒤). 같은 입력이면 같은 답. `[일정으로 만들기]`를 눌러야 들어간다(§79) — 제안은 저장되지 않는다.
- ⚠️ 시간·운영시간·예약 충돌은 제안에서 보지 않는다(§63) — 그건 `adaptive.js`의 몫이고, 시간대 배치는 다음 단계다.

**함께 움직이지 않는 시간은 타임라인의 예외다.** 모든 멤버가 늘 같이 다닌다고 가정하지 않는다(§25~§27).

- `spot.who`(참여자 user_id 배열) — **비었으면 모든 여행자다**(§26). 기본값이라 저장하지 않는다.
  **고치는 곳은 장소 편집기 하나고 웹·iOS가 같다**(2026-09-21): 웹 `#spotWhoSection`의 칩 · iOS `SpotEditorView`의 '누가 가나요'. 고를 사람이 둘 이상이고 `canAssignWho`(=편집 권한)일 때만 뜬다 — 보기 권한은 의견만 낸다(§12).
  ⚠️ 켜고 끄는 규칙은 `collab.js`의 **`pickWho` 하나**다(iOS는 복사본, `who-text.json` 픽스처가 대조). **전원을 고르면 비운다** — '모두'와 뜻이 같은데 다른 모양으로 저장하면 `whoKey`가 `'u1,u2,u3'`와 `'*'`로 갈려 **갈라지지 않은 하루가 분리된 것처럼 보인다.** 담는 순서는 멤버 순서다(`whoKey`가 정렬하므로 갈라짐에는 영향이 없고, 같은 선택이 늘 같은 배열이어야 웹과 앱이 같은 문서를 만든다).
  ⚠️ **참여자를 고치는 것은 묶음을 만들거나 지우는 것이 아니다.** `who`는 그 장소가 *어느 가지*에 속하는지를 정하고, 묶음 키(`split`)는 그대로 물려받는다 — 아래 "장소 모달은 분리 묶음을 만들지도 지우지도 않는다"는 그 `split`에 대한 규칙이다. 웹은 `spotSave`가 `split`·`reunion`을 명시적으로 물려주고, iOS는 `TripSpot`이 원문 트리를 들고 아는 필드만 덮어 써서 저절로 남는다.
  ⚠️ **칩이 없는 id(나간 사람)를 저장에서 떨어뜨리지 않는다**(2026-09-21). 웹은 저장할 때 칩에서 다시 읽어 그런 id를 조용히 버렸다 — 이름 한 줄만 고쳐도 참여자가 '모두'로 바뀌었다. 지금은 고른 값을 `_pickedWho`에 들고 있고, 사람이 칩을 눌렀을 때만 `pickWho`가 모르는 id를 정리한다.
  ⚠️ 앱은 **일행이 있으면 분리가 없어도 멤버를 받는다**(`isShared`). 예전에는 `hasSplits`만 봐서, 분리가 없으면 멤버가 없고 멤버가 없으면 고를 칸이 없어 **첫 분리를 만들 수 없는** 닭과 달걀이었다. 혼자 쓰는 여행의 요청 수는 그대로 0이다.
- `spot.split`(묶음 키) — 같은 키가 **이어지는 구간**이 한 묶음이고, 그 안에서 **참여자가 같은 장소들이 한 가지**다(`whoKey`).
- `spot.reunion` — 갈라졌던 사람들이 다시 만나는 지점. 표시일 뿐이고 시각은 타임라인이 정한다.
- ⚠️ `computeDayJourney`가 타임라인·실제 이동 구간·종료 시각을 함께 만든다(`computeTimeline`은 그 타임라인만 반환한다). 한 묶음의 가지는 **같은 출발점에서** 시작하고, 합류 시각은 **합류 장소에 가장 늦게 도착하는 가지**가 정한다. 숙소 복귀도 `endAnchor`를 합류점으로 넣어 계산한다. 지도·경로 조회는 장소 배열을 다시 잇지 않고 반환된 `legs`를 쓴다. 좌표 없는 메모가 사이에 있어도 다른 가지를 버리지 않는다.
- ⚠️ `splitSegments`(lib)를 화면과 타임라인이 **같이** 쓴다. 화면이 따로 가르면 그림과 시각이 어긋난다.
- ⚠️ 나란한 가지를 `.spotList` 안에서 **열로 쪼개지 않는다.** 드래그 인덱스가 자식 순서로 계산돼서(`onSpotDrop`의 `oldIndex`) 다른 요소를 끼우면 순서가 어긋난다. 줄은 1:1로 두고 CSS(`.spot.inSplit`)와 메타 칩으로 묶어 보인다.
- 장소 모달은 분리 묶음을 **만들지도 지우지도 않는다** — 예약 연결과 같은 이유로 편집 시 그대로 물려준다.
- 분리를 만드는 곳은 갈린 후보의 "자유시간으로 분리" 하나다(`buildSplitPlan`). 가고 싶은 사람은 그 후보로, 나머지는 **자유시간**으로 간다 — 무엇을 할지는 앱이 고르지 않는다(§23). 반응에 `user_id`가 실려 있어야 동명이인이 섞이지 않는다(마이그레이션 `202609020006`).
- **무엇을 할 수 있는지는 `conflictOptions`의 `action`이 말한다**(2026-09-20). `SCHEDULE`·`REJECT`는 서버 액션이고 `SPLIT`은 문서를 바꾸는 동작이라 클라이언트가 `buildSplitPlan`으로 만들어 그 날 **맨 뒤**에 세 줄로 넣는다. 양쪽에 사람이 있어야(`candidateConflict`의 `goers`·`others`) 나눌 수 있고, 없으면 `action`이 `null`이라 버튼이 서지 않는다 — 화면이 따로 판정하지 않는다.
  ⚠️ 낙관적 반응에 **내 `user_id`를 반드시 실어야 한다**(웹 `applyLocalReaction` · iOS `applyingReaction(myId:)`). 안 그러면 내가 MUST를 눌러 만든 충돌인데 그 분리에서 내가 빠진다.
  ⚠️ 2026-09-20 전에는 `action:null`("다음 단계라 안내만")을 웹이 `key==='SPLIT'` 분기로 **우회**했고, 규칙을 그대로 따른 iOS에는 버튼이 없었다. 지금은 규칙이 하나고 iOS는 복사본이며 `split-plan.json` 픽스처가 장소 세 줄의 모양까지 대조한다.
- **네트워크는 적게 — 세 원칙**(2026-09-18, `docs/network-audit.md`). ① **방금 받은 것은 다시 받지 않는다**: 시트 넷(비용·예약·함께하기·가고 싶은 곳)의 모델도 `TripScreenModels`가 들고 열 때는 `loadIfStale(60)`, 앱 복귀도 `loadIfStale`, 같은 문서의 채운 하루치(`legsPending==0`, 이 세션에서 서버가 준 것)는 날을 오가도 다시 묻지 않는다(`fetchedDays`). ② **내 것은 이미 내 화면이다**: `liveEffects`의 `candidates`는 `(후보·반응·코멘트 && !mine) || 문서 변경` — 내 반응·담기·한마디의 에코로 목록을 다시 읽지 않는다(문서 변경은 내 것이어도 읽는다 — 후보 날짜 표시는 서버가 바꾼다). 규칙은 `collab.js`가 소스, iOS는 복사본+픽스처. ③ **바뀐 것만 다시 읽는다**: 함께하기는 `perform(refresh:)`(역할·이름은 멤버+활동, 초대 취소는 초대만), 보드는 인원을 처음 한 번·`MEMBER_*` 때만, 제안은 목록이 바뀌었을 때만, 비용 저장 뒤에는 `/costs`만(PUT 응답이 최신 문서다), 예약 편집기는 문서만(`TripPlanViewModel(loadsPlans:false)`), 웹 한마디 재조회는 `COMMENT_ADDED`가 온 후보만(`liveCommentTargets`). 웹 `pullTrip`은 여행 한 건(`TC_API.sync.get`)이고 `sync.list`는 로그인 병합과 404 뒤 tombstone 확인뿐이다. ⚠️ payload로 집계를 패치하지 않는다 — 무엇을 다시 읽을지만 고른다.
- ⚠️ `ensureMembers`(app)는 목록을 받아도 **다시 그리지 않는다.** `render()`는 순수한 다시 그리기가 아니라 클라우드 동기화까지 건드린다 — 이름표 하나 때문에 저장이 돌면 안 된다. 필요한 곳이 직접 `await` 한다.

**유입 데이터는 반드시 정규화한다.** 가져오기·공유 링크(`#v=`/`#t=`)·클라우드·로컬 로드 **5개 지점 모두** `normalizeTrip()`(lib)을 통과시킨다. 좌표·시각·통화·수단·`startPolicy`를 검증하고 알 수 없는 값은 기본값으로 폴백해 렌더 크래시를 막는다(`schemaVersion` 스탬프).
가져오기가 거절되면 검증이 낸 이유(`parseTripPayload`의 `error`)를 **그대로** 말하고, 같은 이름의 여행이 있으면 `(가져옴)`을 붙인다(`distinctTripName`, 2026-10-03). 내보내기는 저장한 파일 이름을 토스트로 말한다.

## 저장·계정 경계와 오프라인 보존

- 웹 업로드는 전송한 문서의 스냅샷·해시·계정 세대를 고정한다. 대기 중 편집은 응답 revision으로 이어 올리고, 대기 중 삭제는 생성/수정 응답을 받은 뒤 보낸다. 로그인 병합도 응답 시점의 로컬 편집과 삭제 의도를 보존한다.
- Next에서 원격 문서를 채택하면 이전 undo를 비운다. 일시 저장 실패는 15·30·60초에 최대 세 번 재시도하고, **다시 저장**으로 수동 재시도할 수 있다. 계정 전환 뒤 늦은 응답·예약된 재시도는 이전 계정에만 속한다.
- iOS 캐시는 계정별이고 요청 시작 시 계정 세대를 보존한다. 로그아웃·계정 변경은 캐시·위젯·여행 모드 상태도 정리한다. 오프라인 응답은 원래 저장 시각을 유지하고 새 알림을 발송하지 않는다.
- 온라인에서 받은 여행 원문은 오프라인 읽기용으로 보관한다. 오프라인 문서는 편집할 수 없고 다시 연결해 최신 revision을 받은 뒤 편집한다. 장소 편집기의 기준 revision·일자는 열 때 고정하므로 원격 삽입·삭제·정렬 후 다른 장소를 덮지 않는다.
- iOS 장소·쓴 돈 입력은 계정·여행·대상별 기기 초안으로 남는다. 복원/버리기를 직접 고르고 자동 전송하지 않는다. 원래 장소가 바뀐 초안은 입력 내용을 확인할 수 있지만 새 장소 위에 자동 적용하지 않는다.

## 테스트

```bash
npm install          # 최초 1회 (jsdom·playwright·eslint·tsc)
npm test             # 유닛 + 통합
npm run test:e2e     # Playwright (실제 브라우저) — 배포 전 필수
npm run lint && npm run check:types && npm run security:scan
```

- `test/pure.test.js` — lib.js 순수 함수. 새 순수 로직은 **lib.js(또는 price/routing/sync)에 넣고 여기서 테스트**한다
- `test/integration.test.js` — jsdom에 실제 `index.html`+`lib.js`+`sync.js`+`routing.js`+`price.js`+`app.js`를 올려 **배선**을 검증 (anchor/carry 혼동, 엔진 전환, 구간 수단 등). jsdom이 없으면 자동 skip되므로 `npm install`을 잊지 말 것
- `e2e/` — jsdom이 못 잡는 **실제 조작**(클릭·드래그·메뉴·PWA)을 검증한다. 느린 CI에서만 드러나는 문제가 있으므로 로컬 통과만 믿지 말 것
- 실 API 키가 필요한 테스트(`metasearch.integration`)는 키가 없으면 자동 skip된다
- **`lib.js`·`sync.js`·`routing.js`·`price.js`에 추가하는 함수는 JSDoc 타입이 필요**하다 (`npm run check:types`)

## 로컬 실행

서비스 워커·API 키 도메인 제한 때문에 **8000 포트**의 http 서버로 열어야 한다 (다른 포트는 지도·검색이 403):

```bash
python3 -m http.server 8000   # → http://localhost:8000
```

## 보안 주의

- 공유 링크·가져오기·AI 파싱으로 **외부 데이터가 유입**된다. 사용자 데이터를 `innerHTML`로 출력할 때는 반드시 `esc()`로 이스케이프한다 (XSS 방어).
- **URL을 `href`에 넣을 때는 `safeUrl()`을 쓴다.** `esc()`는 스킴을 막지 못해 `javascript:` 링크가 그대로 통과한다.

## 운영 팁

- Google Cloud 콘솔 결제 예산 알림(예: 월 $5)과 API 사용량 대시보드를 주기적으로 확인할 것 — 키가 정적 HTML에 노출되므로 도메인 제한 유지가 필수.
- 검색 실패는 원인별로 구분해 보여준다(`classifySearchErr`: 인증·할당량·네트워크·무결과). 상세 코드는 콘솔에만 남는다.

## 웹 UX 점검 후속 (2026-10-04)

- 최신 샘플은 `sampleVersion:SAMPLE_TRIP_VERSION`으로 표시한다. 옛 샘플은 배너의 '최신 샘플 보기'를 누르면 새 id의 샘플로 열고, 기존 편집본은 여행 목록에 그대로 남긴다. 둘 다 동기화 대상이 아니다.
- 다른 날 장소를 옮기는 제안의 버튼은 'Day A → Day B로 옮기기'다. 적용 후에는 기존 되돌리기를 제공한다.
- 새 장소 추가는 검색·일자를 먼저 보여 준다. 이름·도시·종류 직접 입력과 시간·메모는 접고, 편집하거나 해당 필드의 오류·직접 진입이 있으면 펼친다.
- 여행 전·다른 날은 'Day N 미리보기'와 '이 날 원하는 여행 방식', 지난 여행은 돌아보기다.
- 모바일(760px 이하)은 화면 맨 아래에 **하단 동작 바**(`#mobilePlanActions` — ‹ 날짜 › · ＋ 장소 추가 · 비용, 한 손으로 닿게)가 있고, 일정 시트는 그 위에서 끝난다. 시트 세 단계의 높이는 바가 없던 때의 15/60/88dvh에서 **바 높이(`--mobile-actions-height`)를 뺀 값**이고, CSS(`#sidebar[data-snap]`)와 `sheetSnapPx`(app)가 **같은 식**이라 함께 바꾼다 — 안 빼면 시트 위 끝이 바만큼 밀려 375×812에서 지도가 38px만 보였다(2026-10-05, 정상은 150px 안팎). 끌어 놓은 높이는 비율이 아니라 **가장 가까운 단계**로 붙는다(단계 높이가 바 때문에 비율로 고정되지 않는다). 바는 창·시트·여행 모드가 열리면 숨는다(`visibility`) — 편집 중에는 저장 영역만 쓴다. 위쪽 필터바의 💳 칩은 모바일에서 숨기고 같은 내용(`costOverviewHtml`)을 바의 '비용'이 연다.
- **비용은 보여 줄 곳에서 보인다**(2026-10-05 UX 점검 — 비용·예약·예산을 만들고도 처음 온 사람은 하나도 볼 수 없었다).
  - **샘플에 예시가 있다**(`SAMPLE_TRIP_VERSION` 2) — 인원 2명·총예산·항공(구간 둘)·숙박(마드리드 숙소와 `bookingId`로 이어진다)·여행자 보험·입장권 몇 곳·둘째 날 쓴 돈. ⚠️ **실제처럼 보이지 않는다**: 예약·보험 이름에 '예시'를 밝히고 항공 편명·호텔 이름은 지어내지 않는다. 금액은 어림값이고 총예산은 처음부터 초과로 보이지 않게 넉넉하다(`pure.test.js`가 본다). 옛 샘플은 그대로 두고 배너의 '최신 샘플 보기'가 새 샘플을 연다.
  - **장소 비용 줄은 기본 영역이다**(웹 `#spotCostBtn` — 상세 설정 밖, 비용이 있어도 상세 설정을 펴지 않는다 · iOS '비용' 섹션 — '이동수단'만 접힌 채 둔다). 금액이 있어도 접힌 안에 숨어 있던 것이 문제였다.
  - **일자 카드의 '＋ 쓴 돈 적기'는 오늘과 지난 날에만 있다**(`dayAddCostShown`) — 떠나기 전 모든 날에 같은 버튼이 떠 있으면 소음이다. 앞으로의 날·날짜 없는 여행은 **⋮ 메뉴의 '쓴 돈 적기'(날에 상관없이 항상)**와 모바일 '비용'이 연다(데스크톱에는 하단 바가 없어 ⋮ 메뉴가 유일한 길이라 뺄 수 없다). 이미 적은 쓴 돈은 날에 상관없이 보인다.
  - **모바일 하단 '비용'은 막다른 곳이 아니다**: 단추가 지금 상태를 말하고(`mobileCostLabel` — 예산이 있으면 '남은 ₩70만'·넘으면 '₩20만 초과', 없으면 합계, 아무것도 없으면 '비용'. 좁은 단추라 `krwShort`로 줄이고 스크린리더에는 줄이지 않은 금액을 읽어 준다), 시트는 내역에 더해 **'＋ 쓴 돈 적기 · Day N'**(보는 날 → 오늘. 어느 날인지 모르면 버튼 대신 이유를 말한다 — `defaultCostDay`)과 **'예산 정하기/고치기'**(여행 설정을 열고 예산 칸에 포커스)를 준다. 보기 전용에서는 둘 다 없다.
  - **하단 '＋ 장소 추가'가 넣을 날은 `defaultAddDay`가 정한다** — 보는 날 → 고른 장소의 날 → 오늘 → 첫날. 전에는 전체 일정을 보면 언제나 첫날이었다.
- **창 안 Tab은 제목·접기 머리에서도 이어진다**(2026-10-05). 순환 규칙(`initAccessibility`)은 처음 화면과 제목(`tabindex=-1`)에서 시작한 창만 첫·마지막 칸으로 보내고, 그 밖에는 브라우저 순서에 맡긴다. Tab 대상에는 `summary`가 들어가고 **접힌 details 안의 칸은 뺀다**(눈에 안 보이는데 rect가 남아 첫 칸으로 골라지면 포커스를 못 받는다). 모바일에서 기존 장소를 열면 '장소 바꾸기'(`#spotSearchPanel`)가 접혀 있어 이게 드러났다. `e2e/mobile-sheet-keyboard.spec.js`가 모바일·데스크톱 폭에서 Tab 한 바퀴를 본다.
