// 사진 기록 테스트용 파일 만들기 — EXIF가 든 JPEG·HEIC·TIFF 바이트를 손으로 짠다.
// 실제 사진을 저장소에 넣지 않는다(위치가 든 개인 사진이다). 유닛·통합·E2E가 같이 쓴다.
'use strict';

/** @param {number[]} out @param {number} n @param {boolean} le */
const u16 = (out, n, le) => { if (le) out.push(n & 255, (n >> 8) & 255); else out.push((n >> 8) & 255, n & 255); };
/** @param {number[]} out @param {number} n @param {boolean} le */
const u32 = (out, n, le) => { if (le) out.push(n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >>> 24) & 255); else out.push((n >>> 24) & 255, (n >> 16) & 255, (n >> 8) & 255, n & 255); };
const ascii = (s) => [...s].map(c => c.charCodeAt(0));

/** 십진 도 → 도·분·초 유리수 셋의 바이트 */
function dms(value, le) {
  const x = Math.abs(value), d = Math.floor(x), mf = (x - d) * 60, m = Math.floor(mf), s = Math.round((mf - m) * 60 * 10000);
  const out = [];
  for (const [n, den] of [[d, 1], [m, 1], [s, 10000]]) { u32(out, n, le); u32(out, den, le); }
  return out;
}

/**
 * EXIF가 든 TIFF 묶음. 주지 않은 값은 아예 적지 않는다.
 * @param {{le?:boolean,lat?:number,lng?:number,noRef?:boolean,original?:string,digitized?:string,modified?:string,offset?:string}} spec
 * @returns {Uint8Array}
 */
function tiff(spec) {
  const le = spec.le !== false;
  const str = (tag, s) => ({ tag, type: 2, count: s.length + 1, data: [...ascii(s), 0] });
  const exif = [], gps = [], ifd0 = [];
  if (spec.modified) ifd0.push(str(0x0132, spec.modified));
  if (spec.original) exif.push(str(0x9003, spec.original));
  if (spec.digitized) exif.push(str(0x9004, spec.digitized));
  if (spec.offset) exif.push(str(spec.original ? 0x9011 : 0x9012, spec.offset));
  if (spec.lat != null && spec.lng != null) {
    if (!spec.noRef) gps.push(str(1, spec.lat < 0 ? 'S' : 'N'));
    gps.push({ tag: 2, type: 5, count: 3, data: dms(spec.lat, le) });
    if (!spec.noRef) gps.push(str(3, spec.lng < 0 ? 'W' : 'E'));
    gps.push({ tag: 4, type: 5, count: 3, data: dms(spec.lng, le) });
  }
  const ptr = (tag) => ({ tag, type: 4, count: 1, data: null });   // 값은 자리가 정해진 뒤에 채운다
  if (exif.length) ifd0.push(ptr(0x8769));
  if (gps.length) ifd0.push(ptr(0x8825));

  const sizeOf = (ifd) => 2 + ifd.length * 12 + 4;
  const at0 = 8, atExif = at0 + sizeOf(ifd0), atGps = atExif + (exif.length ? sizeOf(exif) : 0);
  let dataAt = atGps + (gps.length ? sizeOf(gps) : 0);
  const data = [];
  const emit = (out, ifd) => {
    u16(out, ifd.length, le);
    for (const e of ifd) {
      u16(out, e.tag, le); u16(out, e.type, le); u32(out, e.count, le);
      const bytes = e.data || (() => { const p = []; u32(p, e.tag === 0x8769 ? atExif : atGps, le); return p; })();
      if (bytes.length <= 4) { out.push(...bytes, ...new Array(4 - bytes.length).fill(0)); }
      else { u32(out, dataAt + data.length, le); data.push(...bytes); }
    }
    u32(out, 0, le);
  };
  const out = [...ascii(le ? 'II' : 'MM')];
  u16(out, 42, le); u32(out, at0, le);
  emit(out, ifd0);
  if (exif.length) emit(out, exif);
  if (gps.length) emit(out, gps);
  out.push(...data);
  return Uint8Array.from(out);
}

/**
 * EXIF 조각(APP1)이 든 JPEG. 그림 데이터는 없다 — 그릴 수 있는 사진이 필요하면 `withExif`를 쓴다.
 * @param {Parameters<typeof tiff>[0] & {app0?:boolean}} spec
 * @returns {Uint8Array}
 */
function jpeg(spec) {
  const out = [0xFF, 0xD8];
  if (spec.app0) out.push(0xFF, 0xE0, 0x00, 0x10, ...ascii('JFIF'), 0, 1, 1, 0, 0, 1, 0, 1, 0, 0);
  out.push(...app1(spec), 0xFF, 0xDA, 0x00, 0x02, 0xFF, 0xD9);
  return Uint8Array.from(out);
}

/** @param {Parameters<typeof tiff>[0]} spec @returns {number[]} EXIF 조각(APP1) */
function app1(spec) {
  const body = tiff(spec), len = 2 + 6 + body.length;
  return [0xFF, 0xE1, (len >> 8) & 255, len & 255, ...ascii('Exif'), 0, 0, ...body];
}

/**
 * 진짜 JPEG(브라우저가 그릴 수 있는 것)의 맨 앞에 EXIF 조각을 끼운다 — 썸네일까지 보는 E2E가 쓴다.
 * @param {Uint8Array} real @param {Parameters<typeof tiff>[0]} spec @returns {Uint8Array}
 */
function withExif(real, spec) {
  if (real[0] !== 0xFF || real[1] !== 0xD8) throw new Error('JPEG가 아니다');
  return Uint8Array.from([0xFF, 0xD8, ...app1(spec), ...real.subarray(2)]);
}

/** @param {string} type @param {number[]} body */
function box(type, body) { const out = []; u32(out, 8 + body.length, false); out.push(...ascii(type), ...body); return out; }

/**
 * EXIF 항목이 든 HEIC 껍데기(그림 데이터는 없다).
 * @param {Parameters<typeof tiff>[0] & {modern?:boolean}} spec `modern`이면 infe v3 · iloc v2에 다른 항목을 섞는다
 * @returns {Uint8Array}
 */
function heic(spec) {
  const body = tiff(spec), EXIF_ID = spec.modern ? 70000 : 5;
  const item = []; u32(item, 6, false); item.push(...ascii('Exif'), 0, 0, ...body);
  const ftyp = box('ftyp', [...ascii('heic'), 0, 0, 0, 0, ...ascii('mif1heic')]);
  const infe = (id, type) => {
    const b = spec.modern ? [3, 0, 0, 0] : [2, 0, 0, 0];
    if (spec.modern) u32(b, id, false); else u16(b, id, false);
    u16(b, 0, false); b.push(...ascii(type), 0);
    return box('infe', b);
  };
  const iinfBody = spec.modern ? [1, 0, 0, 0, 0, 0, 0, 2, ...infe(1, 'hvc1'), ...infe(EXIF_ID, 'Exif')] : [0, 0, 0, 0, 0, 1, ...infe(EXIF_ID, 'Exif')];
  const iloc = (exifAt) => {
    const b = [spec.modern ? 2 : 0, 0, 0, 0, 0x44, spec.modern ? 0x40 : 0x00];   // 오프셋·길이 4바이트, (새 판은) 기준 오프셋 4바이트
    const entry = (id, off, len) => {
      if (spec.modern) { u32(b, id, false); u16(b, 0, false); } else u16(b, id, false);
      u16(b, 0, false);
      if (spec.modern) u32(b, 0, false);
      u16(b, 1, false); u32(b, off, false); u32(b, len, false);
    };
    if (spec.modern) { u32(b, 2, false); entry(1, 4, 4); } else u16(b, 1, false);
    entry(EXIF_ID, exifAt, item.length);
    return box('iloc', b);
  };
  const meta = (exifAt) => box('meta', [0, 0, 0, 0, ...box('iinf', iinfBody), ...iloc(exifAt)]);
  const exifAt = ftyp.length + meta(0).length + 8;   // mdat 머리(8) 바로 뒤
  return Uint8Array.from([...ftyp, ...meta(exifAt), ...box('mdat', item)]);
}

module.exports = { tiff, jpeg, heic, withExif };
