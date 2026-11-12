// 사진 기록 — 실제 브라우저에서 파일을 골라 읽고(EXIF), 미리보기를 만들고, 기기에 보관하고(IndexedDB), 일정 초안으로 넘기는 길.
// jsdom은 캔버스·IndexedDB·파일 고르기를 못 한다. 지도 SDK는 여기서도 막혀 있어 핀·선은 그리지 않는다(통합 테스트가 범위·엔진 판정을 본다).
const {test,expect}=require('@playwright/test');
const {prepare,createTrip,clickMore}=require('./helpers');
const FX=require('../test/photo-fixture.js');

test.beforeEach(async({context,page})=>{await prepare(context);await page.goto('/');});

/** 브라우저가 그릴 수 있는 JPEG를 페이지에서 만들어 그 앞에 EXIF를 끼운다 — 실제 사진을 저장소에 두지 않는다 */
async function realPhoto(page,spec){
  const b64=await page.evaluate(()=>{
    const c=document.createElement('canvas'); c.width=640; c.height=480;
    const g=c.getContext('2d'); g.fillStyle='#c6482b'; g.fillRect(0,0,640,480);
    return c.toDataURL('image/jpeg',.8).split(',')[1];
  });
  return Buffer.from(FX.withExif(new Uint8Array(Buffer.from(b64,'base64')),spec));
}

test('사진을 고르면 찍은 곳으로 묶이고, 새로고침해도 남고, 확인한 것만 일정이 된다',async({page})=>{
  await createTrip(page,'E2E 제주');
  await clickMore(page,'#photoMenuBtn');
  await expect(page.locator('#photoModalBg')).toBeVisible();
  await expect(page.locator('#photoHave')).toBeHidden();
  await page.locator('#photoFile').setInputFiles([
    {name:'IMG_1.jpg',mimeType:'image/jpeg',buffer:await realPhoto(page,{lat:33.4586,lng:126.9425,original:'2026:08:01 09:00:00',offset:'+09:00'})},
    {name:'IMG_2.jpg',mimeType:'image/jpeg',buffer:await realPhoto(page,{lat:33.4588,lng:126.9427,original:'2026:08:01 09:40:00'})},
    {name:'IMG_3.HEIC',mimeType:'image/heic',buffer:Buffer.from(FX.heic({lat:33.2541,lng:126.56,original:'2026:08:02 10:00:00'}))},
    {name:'kakao.jpg',mimeType:'image/jpeg',buffer:await realPhoto(page,{original:'2026:08:01 12:00:00'})}
  ]);
  await expect(page.locator('#photoStatus')).toContainText('4장 중 3장을 지도에 올렸어요 · 1장은 위치 정보가 없어요');
  await expect(page.locator('#photoList .photoRow')).toHaveCount(2);
  await expect(page.locator('#photoList .photoRow').first()).toContainText('찍은 곳 1 · 사진 2장');
  const saved=await page.evaluate(()=>photoState.points.map(p=>({name:p.name,thumb:p.thumb.slice(0,23),size:p.thumb.length})));
  expect(saved.filter(p=>p.thumb==='data:image/jpeg;base64,').map(p=>p.name)).toEqual(['IMG_1.jpg','IMG_2.jpg']);
  expect(saved.find(p=>p.name==='IMG_3.HEIC').thumb).toBe('');   // 크롬은 HEIC를 못 그린다 — 위치는 읽고 미리보기만 없다
  expect(saved.every(p=>p.size<60000)).toBe(true);
  expect(await page.evaluate(()=>photoState.persisted)).toBe(true);
  // 미리보기는 다시 그린 그림이라 원본의 위치 정보가 따라오지 않는다
  expect(await page.evaluate(()=>{
    const b=atob(photoState.points[0].thumb.split(',')[1]), bytes=Uint8Array.from(b,c=>c.charCodeAt(0));
    return TC_PHOTO.readExif(bytes);
  })).toBeNull();
  // 여행 문서·동기화 대상에는 들어가지 않는다
  expect(await page.evaluate(()=>localStorage.getItem('tripcanvas_v1').includes('33.458'))).toBe(false);

  // 좁은 화면에서도 창이 옆으로 넘치지 않는다
  await page.setViewportSize({width:390,height:844});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
  await expect(page.locator('#photoToPlan')).toBeVisible();
  await page.setViewportSize({width:1280,height:720});

  // 새로고침 — 기기에 보관한 기록이 돌아온다
  await page.reload();
  await expect.poll(()=>page.evaluate(()=>photoState.points.length)).toBe(3);
  await expect.poll(()=>page.evaluate(()=>document.getElementById('photoCount').textContent)).toBe('3');

  // 일정으로 — 미리보기를 지나고, 이름은 사람이 적는다
  await clickMore(page,'#photoMenuBtn');
  await page.locator('#photoTarget').selectOption('new');
  await page.locator('#photoToPlan').click();
  await expect(page.locator('#pastePvBg')).toBeVisible();
  await expect(page.locator('#pastePvBg h2')).toHaveText('📷 사진으로 읽은 일정');
  await expect(page.locator('#pvList input.pvName')).toHaveCount(2);
  expect(await page.evaluate(()=>store.trips.some(t=>t.name==='사진으로 만든 여행'))).toBe(false);
  await page.locator('#pvList input.pvName').first().fill('성산일출봉');
  await page.locator('#pvRun').click();
  await expect(page.locator('#pastePvBg')).toBeHidden();
  await expect(page.locator('#tripSel')).toContainText('사진으로 만든 여행');
  const made=await page.evaluate(()=>trip().days.map(d=>d.spots.map(s=>({name:s.name,lat:+s.lat.toFixed(3),at:s.at||null,desc:s.desc}))));
  expect(made).toEqual([
    [{name:'성산일출봉',lat:33.459,at:null,desc:'사진 2장 · 09:00–09:40'}],
    [{name:'사진 찍은 곳 2',lat:33.254,at:null,desc:'사진 1장 · 10:00'}]
  ]);
  // 새 여행에서도 그 기록이 보이고, 새로고침 뒤에도 그 여행의 것으로 남는다
  expect(await page.evaluate(()=>photoState.tripId===trip().id&&photoState.points.length)).toBe(3);
  await page.reload();
  await expect.poll(()=>page.evaluate(()=>photoState.tripId===trip().id&&photoState.points.length)).toBe(3);
});

test('사진 기록을 지우면 되돌릴 수 있고, 지운 것은 새로고침 뒤에도 없다',async({page})=>{
  await createTrip(page,'E2E 기록 지우기');
  await clickMore(page,'#photoMenuBtn');
  await page.locator('#photoFile').setInputFiles([
    {name:'a.jpg',mimeType:'image/jpeg',buffer:Buffer.from(FX.jpeg({lat:37.3772,lng:-5.9869,original:'2026:12:01 10:00:00'}))},
    {name:'b.jpg',mimeType:'image/jpeg',buffer:Buffer.from(FX.jpeg({lat:37.3858,lng:-5.9931,original:'2026:12:01 12:00:00'}))}
  ]);
  await expect(page.locator('#photoStatus')).toContainText('2장 중 2장을 지도에 올렸어요');
  await page.locator('#photoClear').click();
  await expect(page.locator('#photoHave')).toBeHidden();
  await page.locator('#toast .toastAct').click();
  await expect(page.locator('#photoList .photoRow')).toHaveCount(1);
  await page.locator('#photoClear').click();
  await expect(page.locator('#photoHave')).toBeHidden();
  await page.reload();
  await page.waitForFunction(()=>typeof photoState==='object'&&photoState.tripId);
  await page.waitForTimeout(300);
  expect(await page.evaluate(()=>photoState.points.length)).toBe(0);
});

test('여행을 지우면 그 여행의 사진 기록은 다음에 열 때 이 기기에서 사라진다',async({page})=>{
  const count=()=>page.evaluate(async()=>{
    const db=await photoDb();
    return new Promise(r=>{ const q=db.transaction('points').objectStore('points').count(); q.onsuccess=()=>r(q.result); q.onerror=()=>r(-1); });
  });
  await createTrip(page,'E2E 지울 여행');
  await clickMore(page,'#photoMenuBtn');
  await page.locator('#photoFile').setInputFiles([{name:'a.jpg',mimeType:'image/jpeg',buffer:Buffer.from(FX.jpeg({lat:33.4586,lng:126.9425,original:'2026:08:01 09:00:00'}))}]);
  await expect(page.locator('#photoStatus')).toContainText('1장 중 1장을 지도에 올렸어요');
  await page.locator('#photoClose').click();
  expect(await count()).toBe(1);
  // 지운 직후에는 남아 있다 — 되돌리면 기록도 그대로여야 한다
  await page.evaluate(()=>deleteTrip(store.activeId));
  expect(await count()).toBe(1);
  await page.reload();
  await expect.poll(count).toBe(0);
});
