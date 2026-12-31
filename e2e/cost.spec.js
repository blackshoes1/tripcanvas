const {test,expect}=require('@playwright/test');
const {prepare}=require('./helpers');

// 여행 하나를 통째로 심는다 — 비용 표시는 예약·장소 데이터만 있으면 되고, 입력 경로는 통합 테스트가 본다
const SEED=`(()=>{const t={id:'cost',name:'C',start:'2026-09-01',days:[
  {title:'D1',drive:'',note:'',mode:'transit',spots:[{name:'A',city:'M',desc:'',lat:40.41,lng:-3.69,cost:18000}]},
  {title:'D2',drive:'',note:'',mode:'transit',spots:[{name:'B',city:'P',desc:'',lat:39.56,lng:2.64,cost:12000}]},
  {title:'D3',drive:'',note:'',mode:'transit',spots:[{name:'C',city:'S',desc:'',lat:39.70,lng:2.62,cost:9000}]},
  {title:'D4',drive:'',note:'',mode:'transit',spots:[{name:'D',city:'P',desc:'',lat:39.34,lng:2.97}]}],
 bookings:[
  {id:'c1',type:'car',   title:'Car',  price:420000,start:'2026-09-02',end:'2026-09-04'},
  {id:'h1',type:'hotel', title:'Hotel',price:600000,start:'2026-09-02',end:'2026-09-04'},
  {id:'f1',type:'flight',title:'Fl',   price:180000,start:'2026-09-02',end:'2026-09-02'}]};
 store.trips=[t];store.activeId='cost';save();activeDay=0;render();})()`;

test.beforeEach(async({context})=>{await prepare(context);});

test('하단 비용 입구를 누르면 전체 비용과 내역이 화면 안에 뜬다 (모바일)',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await page.goto('/');
  await page.evaluate(SEED);

  // 일자 칩이 넘쳐 가로 스크롤되는 상황에서도 비용 입구는 하단에 남는다
  const entry=page.locator('#mobileCosts');
  await expect(entry).toBeVisible();
  await page.locator('#filterbar').evaluate(el=>{el.scrollLeft=0;});
  const inView=await entry.evaluate(el=>{const r=el.getBoundingClientRect();
    return r.left>=0 && r.right<=window.innerWidth+1 && r.width>0;});
  expect(inView,'가로 스크롤 위치와 무관하게 화면 안에 있어야').toBe(true);

  // 일정 시트를 크게 올려도 하단 비용 입구가 눌려야 한다.
  await page.locator('#sheetHandle').click();
  await expect(page.locator('#sidebar')).toHaveAttribute('data-snap','expanded');
  await expect.poll(()=>page.evaluate(()=>{
    const sb=document.getElementById('sidebar').getBoundingClientRect();
    const fb=document.getElementById('filterbar').getBoundingClientRect();
    return Math.abs(sb.top-fb.bottom);
  })).toBeLessThan(2);

  await entry.click();
  const panel=page.locator('#mobileCostDialog');
  await expect(panel).toBeVisible();
  await expect(panel).toContainText('₩1,239,000');
  await expect(panel).not.toContainText('미구분');   // F-3(AC-5): 화면에 '미구분'이 나오지 않는다(고르지 않음)
  await expect(panel).toContainText('고르지 않음');
  await expect(panel).toContainText('렌트');   // F-4(AC-6): 비용 내역의 분류 이름은 편집기 이름(COST_KIND)이다 — 예전 '렌터카'가 아니다
  // getBoundingClientRect는 '레이아웃'이라 잘려도 그대로 나온다 → 실제로 눌리는지(히트테스트)로 본다.
  // elementFromPoint는 overflow 클리핑을 반영하므로, 필터바에 잘리면 다른 요소가 잡힌다.
  const reachable=await page.evaluate(()=>{
    const el=document.querySelector('#mobileCostDialog'), button=document.getElementById('costAdd');
    const r=button.getBoundingClientRect();
    const hit=document.elementFromPoint(Math.round(r.left+r.width/2),Math.round(r.top+r.height/2));
    return {inPanel:!!(hit&&el.contains(hit)),hit:hit? (hit.className||hit.tagName):null};
  });
  expect(reachable.inPanel,`고정 추가 버튼 자리에 다른 요소가 잡혔다 (${reachable.hit})`).toBe(true);
  const fits=await panel.evaluate(el=>{const r=el.getBoundingClientRect();
    return r.left>=0 && r.right<=window.innerWidth+1 && r.bottom<=window.innerHeight+1;});
  expect(fits,'패널이 화면 밖으로 나가면 안 된다').toBe(true);
});

test('데스크톱에서도 같은 비용 화면을 열 수 있다',async({page})=>{
  await page.setViewportSize({width:1280,height:800});
  await page.goto('/');
  await page.evaluate(SEED);

  const chip=page.locator('.costChip');
  await chip.click();
  const panel=page.locator('#mobileCostDialog');
  await expect(panel).toBeVisible();
  await expect(panel).toContainText('₩1,239,000');
  await expect(panel.locator('.costOverviewItem')).toHaveCount(6);
});

test('예약과 비용의 같은 원본을 열고 닫으면 필터 위치가 복원된다',async({page})=>{
  await page.setViewportSize({width:375,height:812});
  await page.goto('/'); await page.evaluate(SEED);
  await page.evaluate(()=>{
    const t=trip();
    t.bookings=[{id:'h',type:'hotel',title:'연결 숙소',price:null,start:'2026-09-01',end:'2026-09-02'}];
    t.days[0].spots[0]={...t.days[0].spots[0],name:'연결 숙소',stay:true,bookingId:'h',cost:90000};
    delete t.days[1].spots[0].cost; delete t.days[2].spots[0].cost;
    t.budget={amount:50000,cur:'KRW'};
    render();
  });
  await page.locator('#mobileCosts').click();
  const panel=page.locator('#mobileCostDialog');
  await expect(panel).toContainText('예산보다 ₩40,000 많아요');
  await panel.getByRole('button',{name:'예약',exact:true}).click();
  await expect(panel.locator('.costOverviewItem')).toHaveCount(1);
  await expect(panel.locator('.costOverviewItem')).toContainText('장소에 입력한 금액');
  await panel.locator('.costOverviewItem').click();
  await expect(page.locator('#placeCostDialog')).toBeVisible();
  await expect(page.locator('#costAmount')).toHaveValue('90000');
  await expect(page.locator('#placeCostFor')).toContainText('예약 금액을 입력하기 전까지');
  await page.locator('#costPlaceCancel').click();
  await page.locator('#spotCancel').click();
  await expect(panel).toBeVisible();
  await expect(panel.getByRole('button',{name:'예약',exact:true})).toHaveAttribute('aria-pressed','true');
  await expect(panel.locator('.costOverviewItem')).toHaveCount(1);
  await panel.locator('.costOverviewItem').click();
  await page.locator('#costAmount').fill('95000');
  await page.locator('#costPlaceSave').click();
  await page.locator('#spotSave').click();
  await expect(panel).toBeVisible();
  await expect(panel.locator('.costOverviewItem')).toContainText('₩95,000');
  expect(await page.evaluate(()=>trip().days[0].spots[0].cost)).toBe(95000);
});

test('일자 카드에는 숙박·렌터카 하루치와 첫 출발일 항공 총액이 한 번씩 들어간다',async({page})=>{
  await page.setViewportSize({width:1280,height:800});
  await page.goto('/');
  await page.evaluate(SEED);
  // 합계는 한 줄이고 나눈 내역은 접혀 있다(2026-12-29) — 내역이 있는 날은 details, 없는 날은 줄 하나다
  const costs=page.locator('.dayCard .dayCostMore, .dayCard div.dist', {hasText:'하루 비용'});
  await expect(costs.nth(1).locator('.dayCostDetail')).toBeHidden();
  await costs.nth(1).locator('summary').click();
  await expect(costs.nth(1).locator('.dayCostDetail')).toBeVisible();
  await expect(costs.nth(1)).toContainText('₩632,000');          // 장소 12,000 + 예약 620,000 (숙박 300,000 + 렌터카 140,000 + 항공 180,000)
  await expect(costs.nth(1)).toContainText('예약·선결제 ₩620,000');
  await expect(costs.nth(3)).toContainText('₩140,000');          // 체크아웃 날 — 렌터카만
  // 전체 비용에는 항공 전액을 한 번만 남긴다.
  await expect(page.locator('.costChip')).toContainText('₩1,239,000');
});

test('출발 장소에 적은 교통비는 모바일 일정과 비용 화면에서 출발지 한 건으로 보인다',async({page})=>{
  await page.setViewportSize({width:375,height:812});
  await page.goto('/'); await page.evaluate(SEED);
  await page.evaluate(()=>{
    const t=trip();
    t.bookings=[]; t.days=[
      {title:'출발',mode:'taxi',spots:[{name:'서울역',cat:'transport',city:'서울',lat:37.55,lng:126.97},
        {name:'공항',cat:'transport',city:'인천',lat:37.46,lng:126.44}]},
      {title:'도착',mode:'walk',spots:[{name:'호텔',city:'인천',lat:37.45,lng:126.45}]}
    ];
    render(); openSpotModal(0,0);
  });
  await expect(page.locator('#spotCostLabel')).toHaveText('출발 교통비');
  await page.locator('#spotCostBtn').click();
  await expect(page.locator('#placeCostTitle')).toHaveText('출발 교통비');
  await page.locator('#costAmount').fill('12000');
  await page.locator('#costPlaceSave').click();
  await page.locator('#spotSave').click();
  await expect(page.locator('.dayCard').first()).toContainText('출발 교통비 ₩12,000');
  await expect(page.locator('.dayCard').nth(1)).not.toContainText('출발 교통비');
  await page.locator('#mobileCosts').click();
  await expect(page.locator('#mobileCostDialog')).toContainText('서울역에서 출발');
  await expect(page.locator('#mobileCostDialog')).toContainText('₩12,000');
  expect(await page.evaluate(()=>trip().days[1].spots[0].cost)).toBeUndefined();
});

test('보기 설정 패널도 모바일 필터바에 잘리지 않는다',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await page.goto('/');
  await page.evaluate(SEED);

  const menu=page.locator('.viewMenu:not(.costMenu) > summary');
  await menu.click();
  const panel=page.locator('.viewMenu:not(.costMenu) .viewMenuPanel');
  await expect(panel).toBeVisible();
  await expect(panel).toContainText('색상 기준');

  // 히트테스트 — 패널 맨 아래 버튼이 실제로 눌리는 자리에 있어야 한다 (레이아웃만 보면 잘려도 통과한다)
  const reachable=await page.evaluate(()=>{
    const el=document.querySelector('.viewMenu:not(.costMenu) .viewMenuPanel');
    const last=el.querySelector('.cityFocus') || el.lastElementChild;
    const r=last.getBoundingClientRect();
    const hit=document.elementFromPoint(Math.round(r.left+r.width/2), Math.round(r.top+r.height/2));
    return {inPanel:!!(hit&&el.contains(hit)), hit:hit? (hit.className||hit.tagName):null};
  });
  expect(reachable.inPanel,`보기 설정 패널 아래쪽이 잘렸다 (그 자리에 잡힌 것: ${reachable.hit})`).toBe(true);

  // 패널 맨 아래(도시 포커스)가 실제로 눌린다 — 잘려 있으면 클릭이 다른 요소에 막힌다.
  // (테마는 2026-10-03부터 ☰의 '화면'에서 고르고, 경로 재생은 지도 위 버튼이다)
  await panel.locator('.cityFocusBtn').first().click();
});

test('장소 비용은 장소 편집기의 요약 한 줄에서 열고, 장소를 저장할 때 들어간다',async({page})=>{
  // 2026-10-04 — 같은 spot.cost를 장소 편집기와 예약 결제 목록 안의 '장소 비용 입력'이 따로 받았다. 이제 한 창이다
  await page.goto('/'); await page.evaluate(SEED);
  await page.evaluate(()=>{
    const s=trip().days[1].spots[0]; s.cost=12.5; s.cur='EUR'; s.payState='PAID'; s.paidOn='2026-10-01'; s.costPeople=2; s.costBasis='PER_PERSON';
    openSpotModal(1,0); document.getElementById('spotAdvanced').open=true;
  });
  await page.locator('#spotCostBtn').click();
  await expect(page.locator('#costAmount')).toHaveValue('12.5');
  await expect(page.locator('#costCurrency')).toHaveValue('EUR');
  await expect(page.locator('#costPaidOnLabel')).toHaveText('결제일 (선택)');
  await expect(page.locator('#costPaidOn')).toHaveValue('2026-10-01');
  await page.locator('#costAmount').fill('15.25');
  await page.locator('#costPlaceSave').click();
  await expect(page.locator('#spotCostBtn')).toContainText('€15.25');
  expect(await page.evaluate(()=>trip().days[1].spots[0].cost)).toBe(12.5);   // 장소를 저장하기 전에는 그대로
  await page.locator('#spotSave').click();
  expect(await page.evaluate(()=>trip().days[1].spots[0].cost)).toBe(15.25);
  // 비용 지우기 — 장소는 남고 비용만 빠진다
  const count=await page.evaluate(()=>trip().days[1].spots.length);
  await page.evaluate(()=>{ openSpotModal(1,0); document.getElementById('spotAdvanced').open=true; });
  await page.locator('#spotCostBtn').click();
  await page.locator('#costPlaceDelete').click();
  await expect(page.locator('#spotCostBtn')).toContainText('미정');
  await page.locator('#spotSave').click();
  expect(await page.evaluate(()=>trip().days[1].spots[0].cost)).toBeUndefined();
  expect(await page.evaluate(()=>trip().days[1].spots.length)).toBe(count);
  // 예약 결제 목록에는 장소 비용 버튼이 없다
  await page.evaluate(()=>{ document.getElementById('spotModalBg').classList.remove('show'); openBookingList(); });
  await expect(page.locator('#costPlaceOpen')).toHaveCount(0);
});

test('장소 비용 창의 Tab·Escape는 뒤의 장소 편집기를 조작하지 않는다',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  const errors=[];
  page.on('pageerror', e=>errors.push(String(e&&e.message||e)));
  await page.goto('/'); await page.evaluate(SEED);
  await page.evaluate(()=>{ openSpotModal(1,0); document.getElementById('spotAdvanced').open=true; });
  await expect(page.locator('#spotModalBg')).toBeVisible();
  await expect(page.locator('#spotCostBtn')).toBeVisible();
  await page.locator('#spotCostBtn').click();
  // 이름이 아니라 그 창 자체로 찾는다 — CI(리눅스)에서 이름으로 찾다 못 찾았다(로컬은 통과). 창의 이름은 h2가 준다
  const dialog=page.locator('#placeCostDialog');
  const where=await page.evaluate(()=>{ const r=document.getElementById('spotCostBtn').getBoundingClientRect(); const h=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2); return (h&&(h.id||h.className||h.tagName))+' @'+Math.round(r.top); });
  expect(await dialog.evaluate(d=>d.open), `비용 창이 열리지 않았다 — 페이지 오류: ${errors.join(' | ')||'없음'} · 누른 자리: ${where}`).toBe(true);
  await expect(dialog).toHaveAttribute('aria-labelledby','placeCostTitle');
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Tab');
  expect(await dialog.evaluate(el=>el.contains(document.activeElement))).toBe(true);
  const box=await dialog.boundingBox();
  expect(box.x).toBeGreaterThanOrEqual(0); expect(box.x+box.width).toBeLessThanOrEqual(390);
  await page.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();
  await expect(page.locator('#spotModalBg')).toBeVisible();
});

// 2026-10-04 CI에서만 드러났다 — 버튼 아래쪽이 창의 고정 버튼 줄과 조금 겹치면, 누르는 순간(mousedown의 포커스) 창이 스크롤돼
// 버튼이 포인터 밑에서 빠지고 click이 사라졌다. 포커스 보정(focusin)은 키보드로 옮겨 갈 때만 해야 한다
test('고정 버튼 줄과 살짝 겹친 버튼도 한 번 누르면 눌린다', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/'); await page.evaluate(SEED);
  await page.evaluate(() => { openSpotModal(1, 0); document.getElementById('spotAdvanced').open = true; });
  await expect(page.locator('#spotCostBtn')).toBeVisible();
  await page.evaluate(() => {
    const box = document.querySelector('#spotModalBg .modal'), btn = document.getElementById('spotCostBtn');
    const bar = box.querySelector(':scope>.modalActions');
    // 버튼 아래 12px가 고정 줄 밑으로 들어가게 — 스크롤 위치에 기대지 않고 버튼 앞에 빈 칸을 넣어 맞춘다
    box.scrollTop = 0;
    const r = btn.getBoundingClientRect(), top = bar.getBoundingClientRect().top;
    const pad = document.createElement('div'); pad.id = 'e2ePad';
    pad.style.height = Math.max(0, (top + 12) - r.bottom) + 'px';
    btn.parentElement.insertBefore(pad, btn);
    if (pad.offsetHeight === 0) box.scrollTop += r.bottom - (top + 12);   // 이미 줄 아래면 그만큼 올린다
  });
  const r = await page.locator('#spotCostBtn').boundingBox();
  const barTop = await page.evaluate(() => document.querySelector('#spotModalBg .modal>.modalActions').getBoundingClientRect().top);
  expect(r.y + r.height, '재현 조건 — 버튼 아래쪽이 고정 줄과 겹친다').toBeGreaterThan(barTop);
  await page.mouse.click(r.x + r.width / 2, r.y + r.height / 2);   // Playwright의 click처럼 가운데를 누른다(가운데는 아직 보인다)
  expect(await page.locator('#placeCostDialog').evaluate((d) => d.open)).toBe(true);
});
