const {test,expect}=require('@playwright/test');
const {prepare,createTrip}=require('./helpers');

test('첫 방문 온보딩은 세 가지 진입점을 제공하고 샘플을 명시한다',async({browser})=>{
  const context=await browser.newContext(); await prepare(context,{onboarded:false});
  const page=await context.newPage(); await page.goto('/');
  await expect(page.locator('#onboarding')).toBeVisible();
  await expect(page.locator('#onboardingTitle')).toBeFocused();   // 주 버튼에 링을 그리지 않는다(2026-10-03)
  await expect(page.locator('#onboardPaste')).toContainText('일정 붙여넣기');
  await expect(page.locator('#onboardNew')).toContainText('새 여행');
  await expect(page.locator('#onboardSample')).toContainText('샘플');
  await page.locator('#onboardSample').click();
  await expect(page.locator('#onboarding')).toBeHidden();
  await expect(page.locator('#tripPickerName')).toContainText('샘플');
  await context.close();
});

test('장소 모달은 기본 정보와 접힌 상세 설정을 분리한다',async({context,page})=>{
  await prepare(context); await page.goto('/');
  await page.locator('.addSpot').first().click();
  await expect(page.locator('#spotAdvanced')).not.toHaveAttribute('open','');
  await expect(page.locator('#spotName')).toBeHidden();
  await expect(page.locator('#spotAt')).toBeHidden();
  await expect(page.locator('#spotSearch')).toBeVisible();
  await expect(page.locator('#spotDay')).toBeVisible();
  await page.locator('#spotIdentity > summary').click();
  await expect(page.locator('#spotName')).toBeVisible();
  await page.locator('#spotSchedule > summary').click();
  await expect(page.locator('#spotAt')).toBeVisible();
  await page.locator('#spotAdvanced > summary').click();   // 안에 명소 예약 묶음(details)이 하나 더 있다
  await expect(page.locator('#spotLegMode')).toBeVisible();
  await expect(page.locator('#spotModalBg .stepBadge')).toHaveText('상세 설정');
});

test('모바일 일정 패널을 끝까지 올려도 일자 칩은 가려지지 않는다',async({context,page})=>{
  await prepare(context); await page.setViewportSize({width:375,height:812}); await page.goto('/');
  const sidebar=page.locator('#sidebar');
  await page.locator('#sheetHandle').click(); await expect(sidebar).toHaveAttribute('data-snap','expanded');
  await page.waitForTimeout(350);   // 높이 전환(.22s)이 끝난 뒤에 잰다
  const ok=await page.evaluate(()=>{
    const chip=[...document.querySelectorAll('#filterbar .chip')].find(c=>/^Day 1/.test(c.textContent.trim()));
    if(!chip) return 'no-chip';
    const r=chip.getBoundingClientRect(), hit=document.elementFromPoint(r.left+r.width/2, r.top+r.height/2);
    const sb=document.getElementById('sidebar').getBoundingClientRect(), fb=document.getElementById('filterbar').getBoundingClientRect();
    return (chip.contains(hit) && sb.top>=fb.bottom-1)? 'ok' : `hidden:${hit&&hit.id}|${Math.round(sb.top)}<${Math.round(fb.bottom)}`;
  });
  expect(ok).toBe('ok');
});

test('모바일 일정 패널은 접힘·반판·전체 3단계로 전환된다',async({context,page})=>{
  await prepare(context); await page.setViewportSize({width:390,height:844}); await page.goto('/');
  const sidebar=page.locator('#sidebar');
  await expect(sidebar).toHaveAttribute('data-snap','half');
  // 반판은 하단 동작 바(`#mobilePlanActions`) 위에서 끝나므로 화면의 55%에서 바 높이를 뺀 값이다(2026-10-05, 60 → 55는 2026-12-29).
  // 바를 빼지 않으면 시트 위 끝이 바만큼 밀려 지도가 38px만 보였다 — e2e/mobile-sheet-keyboard.spec.js가 그 결과를 본다
  const bar=await page.locator('#mobilePlanActions').evaluate(el=>el.getBoundingClientRect().height);
  await expect.poll(()=>sidebar.evaluate(el=>el.getBoundingClientRect().height)).toBeGreaterThan(844*.55-bar-3);
  const height=await sidebar.evaluate(el=>el.getBoundingClientRect().height);
  expect(height).toBeLessThan(844*.55-bar+3);
  await page.locator('#sheetHandle').click(); await expect(sidebar).toHaveAttribute('data-snap','expanded');
  await page.locator('#sheetHandle').click(); await expect(sidebar).toHaveAttribute('data-snap','collapsed');
  await page.locator('#sheetHandle').click(); await expect(sidebar).toHaveAttribute('data-snap','half');
});

test('여행 전에는 미리보기로 안내하고 일정에서 예약·준비 메모에 바로 들어간다',async({context,page})=>{
  await prepare(context); await page.setViewportSize({width:390,height:844}); await page.goto('/');
  await page.evaluate(()=>{ trip().start='2030-08-01'; travelClock=()=>({todayISO:'2030-07-01',nowMin:600}); render(); });
  await expect(page.locator('#travelBtn')).toHaveAccessibleName('여행 미리보기');
  await page.locator('#travelBtn').click();
  await expect(page.locator('#travelModeTitle')).toHaveText('Day 1 미리보기');
  await expect(page.locator('#travelIntent')).toHaveAccessibleName('이 날 원하는 여행 방식을 적어 주세요');
  await page.locator('#travelClose').click();
  await page.locator('.planTools').getByRole('button',{name:'예약·결제'}).click();
  await expect(page.locator('#bookingListBg')).toBeVisible();
  await expect(page.locator('#bookingListBg #resvMenuBtn')).toBeVisible();
  await page.locator('#resvMenuBtn').click();
  await expect(page.locator('#resvListBg')).toBeVisible();
  await page.locator('#resvListClose').click();
  await expect(page.locator('#bookingListBg')).toBeVisible();
  await page.locator('#bookingListClose').click();
  await page.locator('.planTools').getByRole('button',{name:'준비 메모'}).click();
  await expect(page.locator('#noteModalBg')).toBeVisible();
});

// 시트 높이는 .22s 전환한다 — 3단계를 연달아 넘기면 그 도중에 다시 탭하게 된다.
// 여기서 어긋나면 탭 한 번이 단계를 0칸 또는 2칸 옮긴다(#138 후속 flaky의 실체).
test('전환 도중 핸들을 잡아도 시트가 손가락 아래에서 튀지 않는다',async({context,page})=>{
  await prepare(context); await page.setViewportSize({width:390,height:844}); await page.goto('/');
  const jump=await page.evaluate(async()=>{
    const sb=document.getElementById('sidebar');
    sb.dataset.snap='half'; await new Promise(r=>setTimeout(r,400));
    sb.dataset.snap='expanded';                       // 전환 시작
    await new Promise(r=>setTimeout(r,80));           // 아직 전환 중
    // 핸들은 기다린 뒤에 찾는다 — renderSidebar가 다시 그리면 핸들을 새로 만들어, 먼저 잡아 둔 것은 떨어져 나간 요소다
    const handle=document.getElementById('sheetHandle');
    const before=sb.getBoundingClientRect().height, r=handle.getBoundingClientRect();
    handle.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,cancelable:true,clientX:100,clientY:r.top+2,pointerId:1,isPrimary:true,pointerType:'touch'}));
    return {before,after:sb.getBoundingClientRect().height};
  });
  // 끌기로 확정되기 전에 .dragging(transition:none)을 걸면 여기서 최종 높이로 튄다.
  // 그러면 핸들이 커서 밖으로 빠져 click의 target이 #sidebar가 되고 그 탭은 무시된다.
  expect(Math.abs(jump.after-jump.before)).toBeLessThan(4);
});

test('전환 도중 다시 탭해도 일정 패널 단계는 한 칸씩만 움직인다',async({context,page})=>{
  await prepare(context); await page.setViewportSize({width:390,height:844}); await page.goto('/');
  for(const gap of [100,60,30]){
    await page.evaluate(()=>{ document.getElementById('sidebar').dataset.snap='half'; });
    await page.waitForTimeout(400);
    const seq=await page.evaluate(async gap=>{
      const sb=document.getElementById('sidebar');
      const out=[];
      const send=(el,type,y)=>el.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,clientX:100,clientY:y,pointerId:1,isPrimary:true,pointerType:'touch'}));
      for(let i=0;i<3;i++){
        // 탭마다 다시 찾는다 — 구간 조회가 끝나 다시 그리면(경로 없음 ⚠️ 표시 포함) 핸들이 새 요소로 바뀐다
        const handle=document.getElementById('sheetHandle'), r=handle.getBoundingClientRect(), y=r.top+r.height/2;
        send(handle,'pointerdown',y);
        send(window,'pointermove',y+2);      // 문턱(4px) 아래 = 손가락 흔들림이지 끌기가 아니다
        send(window,'pointerup',y+2);
        handle.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,clientX:100,clientY:y}));
        out.push(sb.dataset.snap);
        await new Promise(r=>setTimeout(r,gap));
      }
      return out;
    },gap);
    expect(seq,`탭 간격 ${gap}ms`).toEqual(['expanded','collapsed','half']);
  }
});

test('핸들 드래그는 놓은 높이에서 가장 가까운 단계로 스냅한다',async({context,page})=>{
  await prepare(context); await page.setViewportSize({width:390,height:844}); await page.goto('/');
  const sb=page.locator('#sidebar');
  // 단계 높이는 화면 비율에서 하단 바 높이를 뺀 값이라 비율(30%/68%)로는 가를 수 없다 — 가장 가까운 단계로 붙는다(2026-10-05)
  const bar=await page.locator('#mobilePlanActions').evaluate(el=>el.getBoundingClientRect().height);
  await expect.poll(()=>sb.evaluate((el,h)=>Math.abs(el.getBoundingClientRect().height-(innerHeight*.55-h)),bar)).toBeLessThanOrEqual(1);
  const dragTo=async y=>{
    // 손잡이는 시트를 다시 그릴 때마다 새로 만들어진다 — 찾은 뒤 재기 전에 다시 그려지면 boundingBox가 null이다(2026-10-31 CI에서 첫 드래그가 그랬다)
    let b=null;
    await expect.poll(async()=>(b=await page.locator('#sheetHandle').boundingBox())!==null).toBe(true);
    await page.mouse.move(b.x+b.width/2,b.y+b.height/2); await page.mouse.down();
    for(let i=1;i<=8;i++) await page.mouse.move(b.x+b.width/2,b.y+b.height/2+(y-(b.y+b.height/2))*i/8);
    await page.mouse.up(); await page.waitForTimeout(350);
    return sb.getAttribute('data-snap');
  };
  expect(await dragTo(100)).toBe('expanded');
  expect(await dragTo(800)).toBe('collapsed');
  expect(await dragTo(450)).toBe('half');
  expect(await sb.evaluate(el=>el.style.height)).toBe('');   // 스냅 뒤 인라인 높이는 남지 않는다
});


test('여행 모드는 현재 장소와 다음 장소를 우선 표시한다',async({context,page})=>{
  await prepare(context); await page.goto('/'); await createTrip(page,'여행 모드 테스트');
  await page.evaluate(()=>{
    const t=store.trips.find(x=>x.id===store.activeId);
    t.start='2026-09-01';
    const d=t.days[0];
    d.startAt='09:00';
    d.spots=[{name:'현재 장소',city:'서울',lat:37.5,lng:127,stayMin:60},
             {name:'다음 장소',city:'서울',lat:37.51,lng:127.01,stayMin:60}];
    // ⚠️ 시각을 고정한다 — 실제 시계에 맡기면 자정을 넘긴 시간대에 '다음 장소'가 사라져
    //    코드와 무관하게 게이트가 빨개진다(2026-09-08 00:20에 실제로 그랬다).
    todayISO=()=>'2026-09-01'; nowMinutes=()=>10*60;
    render();
  });
  await page.locator('#travelBtn').click();
  await expect(page.locator('#travelCurrent')).toContainText('현재 장소');
  await expect(page.locator('#travelNext')).toContainText('다음 장소');
  await expect(page.locator('.travelSectionTitle')).toHaveText('오늘 일정');
});

test('긴 장소명과 많은 메타데이터도 모바일 일정 카드 경계를 넘지 않는다',async({context,page})=>{
  await prepare(context); await page.goto('/');
  await page.evaluate(()=>{
    const long='Aeropuerto Adolfo Suárez Madrid-Barajas International Terminal 4S 출국장과 렌터카 반납 카운터';
    const spots=Array.from({length:12},(_,i)=>({
      name:i===1?long:`${i+1}번째 일정 · 매우 긴 박물관과 역사 지구 복합 문화 공간 이름`,
      city:'Madrid', lat:40.4168+i*.004, lng:-3.7038+i*.004, stayMin:75,
      at:i===1?'08:30':'', bookAt:i===1?'08:00':'', cost:i===1?228:0, cur:i===1?'EUR':'KRW',
      bookUrl:i===1?'https://example.com/booking':'', opt:i===1, stay:i===0, nights:i===0?2:1,
      legMode:i?'transit':''
    }));
    const t=store.trips.find(x=>x.id===store.activeId);
    t.name='긴 데이터 테스트'; t.start='2026-10-25'; t.timeZone='Europe/Madrid';
    t.days=[{title:'마드리드에서 세비야를 거쳐 구시가지까지 이동하는 매우 긴 일정 제목',mode:'transit',startAt:'07:00',timeZone:'Europe/Madrid',spots}];
    activeDay=0; save(); render();
  });

  for(const size of [{width:360,height:800},{width:375,height:812},{width:390,height:844},{width:430,height:932}]){
    await page.setViewportSize(size);
    await page.locator('#sidebar').evaluate(el=>el.dataset.snap='expanded');
    const result=await page.locator('.dayCard').first().evaluate(card=>{
      const cardRect=card.getBoundingClientRect();
      const selectors=['.dayHead','.dayHeadMain','.dayHeadMeta','.dayBody','.spot','.spotMain','.spotMeta','.spotLeg'];
      const overflow=[...card.querySelectorAll(selectors.join(','))].filter(el=>{
        const r=el.getBoundingClientRect();
        return r.left<cardRect.left-1||r.right>cardRect.right+1||el.scrollWidth>el.clientWidth+1;
      }).map(el=>el.className);
      const names=[...card.querySelectorAll('.spotName')].map(el=>{
        const cs=getComputedStyle(el), line=parseFloat(cs.lineHeight);
        return {height:el.getBoundingClientRect().height,line};
      });
      const menus=[...card.querySelectorAll('.spotMain > .actionMenu > summary')].map(el=>el.getBoundingClientRect().width);
      const metaWrap=[...card.querySelectorAll('.spotMeta')].every(el=>getComputedStyle(el).flexWrap==='wrap');
      const metaNoWrap=[...card.querySelectorAll('.spotMetaItem')].every(el=>getComputedStyle(el).whiteSpace==='nowrap');
      return {overflow,names,menus,metaWrap,metaNoWrap};
    });
    expect(result.overflow,`${size.width}px에서 가로 넘침`).toEqual([]);
    expect(result.names.every(x=>x.height<=x.line*2+1),`${size.width}px 장소명 2줄 제한`).toBeTruthy();
    expect(result.menus.every(width=>width>=44),`${size.width}px 메뉴 터치 영역`).toBeTruthy();
    expect(result.metaWrap).toBeTruthy();
    expect(result.metaNoWrap).toBeTruthy();
  }
});

test('여행 모드는 지금 무엇을 할지 제안하고, 받아들이면 일정에 반영된다',async({context,page})=>{
  await prepare(context); await page.goto('/'); await createTrip(page,'적응형 여행');
  await page.evaluate(()=>{
    const t=store.trips.find(x=>x.id===store.activeId);
    t.start='2026-09-01';
    t.days=[
      {title:'마드리드',drive:'',note:'',mode:'car',startAt:'09:00',spots:[
        {name:'프라도',city:'마드리드',lat:40.41,lng:-3.70,stayMin:120},
        {name:'저녁 예약',city:'마드리드',lat:40.42,lng:-3.70,bookAt:'19:30',stayMin:90}]},
      {title:'마드리드',drive:'',note:'',mode:'car',spots:[
        {name:'레티로 공원',city:'마드리드',lat:40.415,lng:-3.70,stayMin:90}]}];
    todayISO=()=>'2026-09-01'; nowMinutes=()=>11*60;   // 여행 중 11:00로 고정 (시각 의존 제거)
    render();
  });
  await page.locator('#travelBtn').click();
  const suggest=page.locator('#travelSuggest');
  await expect(suggest.locator('.sgCard').first()).toBeVisible();
  await expect(suggest).toContainText('레티로 공원');
  await expect(suggest.locator('.sgWhy li').first()).toBeVisible();   // 추천 이유를 항상 설명한다
  const move=suggest.locator('.sgCard[data-type="MOVE_FROM_OTHER_DAY"]',{hasText:'레티로 공원'});
  await expect(move.getByRole('button',{name:'Day 2 → Day 1로 옮기기'})).toBeVisible();   // accessible name은 사용자 계약
  await move.locator('button[data-action="ACCEPT"]').click();                    // 동작 선택은 의미 기반 계약
  await expect.poll(()=>page.evaluate(()=>trip().days[0].spots.map(s=>s.name).join(','))).toContain('레티로 공원');
  await page.locator('#travelList .tSpot').first().getByRole('button',{name:'다녀왔어요'}).click();
  await expect(page.locator('#travelList .tSpot').first()).toHaveClass(/done/);
  await expect(page.locator('#travelNext')).toContainText('레티로 공원');
});

test('여행 모드에서 거절한 제안은 다시 올라오지 않는다',async({context,page})=>{
  await prepare(context); await page.goto('/'); await createTrip(page,'거절 테스트');
  await page.evaluate(()=>{
    const t=store.trips.find(x=>x.id===store.activeId);
    t.start='2026-09-01';
    t.days=[
      {title:'',drive:'',note:'',mode:'car',startAt:'09:00',spots:[
        {name:'프라도',city:'마드리드',lat:40.41,lng:-3.70,stayMin:120},
        {name:'저녁 예약',city:'마드리드',lat:40.42,lng:-3.70,bookAt:'19:30',stayMin:90}]},
      {title:'',drive:'',note:'',mode:'car',spots:[
        {name:'레티로 공원',city:'마드리드',lat:40.415,lng:-3.70,stayMin:90}]}];
    todayISO=()=>'2026-09-01'; nowMinutes=()=>11*60;
    render();
  });
  await page.locator('#travelBtn').click();
  const suggest=page.locator('#travelSuggest');
  await suggest.locator('.sgCard',{hasText:'레티로 공원'}).getByRole('button',{name:'이번엔 건너뛰기'}).click();
  await expect(suggest).not.toContainText('레티로 공원');
  await page.evaluate(()=>renderTravel(0));
  await expect(suggest).not.toContainText('레티로 공원');
  expect(await page.evaluate(()=>trip().days[1].spots[0].name)).toBe('레티로 공원');   // 거절은 여행 데이터를 건드리지 않는다
});

test('여행 모드는 자연어 요청을 반영하고 하루 일정을 미리보기로 제안한다',async({context,page})=>{
  await prepare(context); await page.goto('/'); await createTrip(page,'하루 추천 테스트');
  await page.evaluate(()=>{
    const t=store.trips.find(x=>x.id===store.activeId);
    t.start='2026-09-01';
    t.days=[
      {title:'',drive:'',note:'',mode:'car',startAt:'09:00',spots:[
        {name:'숙소',city:'마드리드',lat:40.40,lng:-3.70,stay:true,stayMin:0},
        {name:'저녁 예약',city:'마드리드',lat:40.41,lng:-3.70,bookAt:'19:00',stayMin:90}]},
      {title:'',drive:'',note:'',mode:'car',spots:[
        {name:'공원',city:'마드리드',lat:40.405,lng:-3.70,stayMin:90},
        {name:'미술관',city:'마드리드',lat:40.407,lng:-3.70,stayMin:120}]}];
    todayISO=()=>'2026-09-01'; nowMinutes=()=>13*60;
    render();
  });
  await page.locator('#travelBtn').click();
  // 자연어 → 무엇으로 알아들었는지 되돌려 말한다
  await page.locator('#travelIntent').fill('오늘 좀 피곤해서 많이 걷기 싫어');
  await page.locator('#travelIntentApply').click();
  await expect(page.locator('#travelIntentEcho')).toContainText('이렇게 이해했어요');
  // 하루 flow 미리보기 → 수락해야만 반영
  await page.locator('#travelEnergy button',{hasText:/빈 시간 채우기|오늘 하루 추천받기/}).click();
  const plan=page.locator('#travelPlan .sgCard[data-type="DAY_FLOW"]');
  await expect(plan).toBeVisible();
  await expect(plan).toContainText('저녁 예약');
  expect(await page.evaluate(()=>trip().days[1].spots.length)).toBe(2);   // 아직 안 옮겼다
  await expect(plan.getByRole('button',{name:'이 일정으로 시작'})).toBeVisible();
  await plan.locator('button[data-action="ACCEPT"]').click();
  await expect.poll(()=>page.evaluate(()=>trip().days[0].spots.map(s=>s.name).join(','))).toContain('공원');
  expect(await page.evaluate(()=>trip().days[0].spots.slice(-1)[0].name)).toBe('저녁 예약');
});

test('모바일 ☰ 메뉴는 일정 시트에 가리지 않고, 맨 아래 로그인까지 닿는다',async({context,page})=>{
  await prepare(context); await page.setViewportSize({width:390,height:740}); await page.goto('/');
  await page.locator('#moreBtn').click();
  await expect(page.locator('#hdrMenu')).toBeVisible();
  // 메뉴가 화면보다 길면 스크롤된다 — 항목이 14개라 작은 폰에서는 다 안 들어간다
  await page.locator('#authBtn').scrollIntoViewIfNeeded();
  // toBeVisible은 '덮였는지'를 보지 않는다 — 실제로 그 자리를 누르면 무엇이 잡히는지 확인한다
  const hit=await page.evaluate(()=>{
    const b=document.getElementById('authBtn').getBoundingClientRect();
    const el=document.elementFromPoint(b.left+b.width/2,b.top+b.height/2);
    return {inMenu:!!(el&&el.closest('#hdrMenu')),covering:el?(el.id||el.className||el.tagName):'없음'};
  });
  expect(hit,'로그인 버튼이 다른 요소에 덮였다').toEqual({inMenu:true,covering:'authBtn'});
  // 실제로 눌린다 (Playwright가 hit-test를 한다)
  await page.locator('#authBtn').click({timeout:2000});
});
