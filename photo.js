// Trip Canvas — 사진 기록 (순수 로직: DOM·네트워크·현재시각 접근 없음)
//
// 사진 파일에 담긴 메타 정보(EXIF)에서 **촬영 시각과 위치만** 읽어, 찍은 곳을 묶고 지나온 순서를 만든다.
// 원본 이미지는 여기서도 앱에서도 어디로도 보내지 않는다 — 읽는 것은 파일 앞부분의 숫자 몇 개다.
//
// 모호하면 추측하지 않는다(§유입):
//   · 위치가 없는 사진에 위치를 지어내지 않는다. 반구(N/S·E/W) 표기가 빠진 좌표도 버린다 — 어느 쪽인지 모른다.
//   · (0,0)은 위치가 아니다 — 위치를 못 잡은 기기가 남기는 값이다.
//   · 시각은 '찍은 시각'(DateTimeOriginal)만 쓴다. 파일을 고친 시각(DateTime)은 보정·저장할 때마다 바뀐다.
//   · 찍은 시각은 그 자리의 벽시계다(폰이 여행지 시각으로 적는다). 시간대로 옮기지 않고 그대로 일자를 가른다.
//   · 선은 '찍은 곳을 시간순으로 이은 것'이다 — 실제로 지나간 길이 아니다. 화면이 그렇게 말한다.
// @ts-check
(function(root){
  'use strict';
  const LIB = (typeof module!=='undefined' && module.exports) ? require('./lib.js') : /** @type {any} */(root);

  /** @typedef {{lat:number|null,lng:number|null,takenAt:string|null,offsetMin:number|null}} ExifInfo */
  /** @typedef {{id:string,name:string,lat:number,lng:number,takenAt:string|null,offsetMin:number|null,thumb:string}} PhotoPoint */
  /** @typedef {{id:string,date:string|null,lat:number,lng:number,fromMin:number|null,toMin:number|null,count:number,ids:string[],thumb:string}} PhotoStop */
  /** @typedef {{date:string,stops:PhotoStop[],km:number,photos:number}} TrailDay */
  /** @typedef {{days:TrailDay[],undated:PhotoStop[],photos:number}} PhotoTrail */

  const PHOTO_CFG = Object.freeze({
    stopRadiusKm: 0.15,     // 이 안에서 이어 찍은 사진은 한 곳이다 (실내 GPS 흔들림을 덮을 만큼)
    minStayMin: 10,         // 첫 장과 끝 장 사이가 이보다 짧으면 머문 시간을 말하지 않는다
    maxStayMin: 600,
    headBytes: 256*1024,    // JPEG의 EXIF는 파일 맨 앞에 있다 — 앱은 이만큼만 읽는다
    maxPoints: 2000,        // 한 여행에 담는 사진 수
    thumbMaxChars: 60000
  });

  const TAKEN_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/;
  const THUMB_RE = /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/;
  const ID_RE = /^[a-z0-9]{1,24}$/;

  // ── 1. EXIF 읽기 ────────────────────────────────────────────────
  //
  // 밖에서 온 바이트다 — 모든 오프셋을 범위 안에서만 읽고, 벗어나면 '없음'으로 끝낸다(던지지 않는다).

  /** @param {DataView} v @param {number} at @param {string} s */
  function hasAscii(v, at, s){
    if(at<0 || at+s.length>v.byteLength) return false;
    for(let i=0;i<s.length;i++) if(v.getUint8(at+i)!==s.charCodeAt(i)) return false;
    return true;
  }

  /**
   * ⚠️ `instanceof ArrayBuffer`로 가르지 않는다 — 다른 영역(iframe·테스트의 jsdom)에서 만든 버퍼는 같은 ArrayBuffer가 아니다.
   * @param {ArrayBuffer|ArrayBufferView} input @returns {DataView|null}
   */
  function viewOf(input){
    if(!input || typeof input!=='object') return null;
    if(ArrayBuffer.isView(input)) return new DataView(input.buffer, input.byteOffset, input.byteLength);
    if(Object.prototype.toString.call(input)==='[object ArrayBuffer]') return new DataView(/** @type {ArrayBuffer} */(input));
    return null;
  }

  /**
   * TIFF 묶음(IFD) 하나를 태그 → 항목으로. 순환·넘침을 막으려고 항목 수와 범위를 확인한다.
   * @param {DataView} v @param {number} base TIFF 머리의 자리 @param {number} off base에서 잰 IFD 자리 @param {boolean} le
   * @returns {Map<number,{type:number,count:number,at:number}>}
   */
  function readIfd(v, base, off, le){
    /** @type {Map<number,{type:number,count:number,at:number}>} */ const out=new Map();
    const start=base+off;
    if(off<8 || start+2>v.byteLength) return out;
    const n=v.getUint16(start, le);
    if(n>512) return out;
    const SIZE=[0,1,1,2,4,8,1,1,2,4,8,4,8];
    for(let i=0;i<n;i++){
      const e=start+2+i*12;
      if(e+12>v.byteLength) break;
      const tag=v.getUint16(e, le), type=v.getUint16(e+2, le), count=v.getUint32(e+4, le);
      const unit=SIZE[type]||0;
      if(!unit || count>65536) continue;
      const bytes=unit*count;
      const at= bytes<=4? e+8 : base+v.getUint32(e+8, le);
      if(at<0 || at+bytes>v.byteLength) continue;
      out.set(tag,{type,count,at});
    }
    return out;
  }

  /** @param {DataView} v @param {{type:number,count:number,at:number}|undefined} e @returns {string} */
  function asciiOf(v, e){
    if(!e || e.type!==2) return '';
    let s='';
    for(let i=0;i<e.count;i++){ const c=v.getUint8(e.at+i); if(!c) break; s+=String.fromCharCode(c); }
    return s.trim();
  }

  /** 도·분·초(유리수 셋) → 도. 못 읽으면 null @param {DataView} v @param {{type:number,count:number,at:number}|undefined} e @param {boolean} le */
  function degreesOf(v, e, le){
    if(!e || e.type!==5 || e.count<3) return null;
    let deg=0;
    for(let i=0;i<3;i++){
      const num=v.getUint32(e.at+i*8, le), den=v.getUint32(e.at+i*8+4, le);
      if(!den) return null;
      deg+= (num/den)/Math.pow(60,i);
    }
    return isFinite(deg)? deg : null;
  }

  /**
   * 'YYYY:MM:DD HH:MM:SS' → 'YYYY-MM-DDTHH:MM:SS'. 달력에 없는 날·비워 둔 값(0000:00:00)은 null.
   * @param {string} s @returns {string|null}
   */
  function parseExifDate(s){
    const m=/^(\d{4})[:\-/.](\d{2})[:\-/.](\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/.exec(String(s||''));
    if(!m) return null;
    const y=+m[1], mo=+m[2], d=+m[3], h=+m[4], mi=+m[5], sec=m[6]==null? 0 : +m[6];
    if(y<1990 || y>2100 || h>23 || mi>59 || sec>59) return null;
    const t=new Date(Date.UTC(y,mo-1,d));
    if(t.getUTCFullYear()!==y || t.getUTCMonth()!==mo-1 || t.getUTCDate()!==d) return null;
    const p=(/** @type {number} */n)=>String(n).padStart(2,'0');
    return `${m[1]}-${m[2]}-${m[3]}T${p(h)}:${p(mi)}:${p(sec)}`;
  }

  /** '+09:00' → 540. 못 읽으면 null @param {string} s @returns {number|null} */
  function parseOffset(s){
    const m=/^([+-])(\d{2}):?(\d{2})$/.exec(String(s||'').trim());
    if(!m) return null;
    const min=(+m[2])*60+(+m[3]);
    return min>14*60? null : (m[1]==='-'? -min : min);
  }

  /** @param {DataView} v @param {number} base TIFF 머리의 자리 @returns {ExifInfo|null} */
  function readTiff(v, base){
    if(base<0 || base+8>v.byteLength) return null;
    const le= hasAscii(v,base,'II')? true : hasAscii(v,base,'MM')? false : null;
    if(le===null || v.getUint16(base+2, le)!==42) return null;
    const ifd0=readIfd(v, base, v.getUint32(base+4, le), le);
    /** @type {ExifInfo} */ const out={lat:null,lng:null,takenAt:null,offsetMin:null};

    const exifPtr=ifd0.get(0x8769);
    if(exifPtr && exifPtr.type===4){
      const exif=readIfd(v, base, v.getUint32(exifPtr.at, le), le);
      // 찍은 시각 → (없으면) 디지털로 옮긴 시각. 파일을 고친 시각(0x0132)은 쓰지 않는다
      const original=parseExifDate(asciiOf(v, exif.get(0x9003)));
      out.takenAt= original || parseExifDate(asciiOf(v, exif.get(0x9004)));
      if(out.takenAt) out.offsetMin=parseOffset(asciiOf(v, exif.get(original? 0x9011 : 0x9012)));
    }

    const gpsPtr=ifd0.get(0x8825);
    if(gpsPtr && gpsPtr.type===4){
      const gps=readIfd(v, base, v.getUint32(gpsPtr.at, le), le);
      const latRef=asciiOf(v, gps.get(1)).toUpperCase(), lngRef=asciiOf(v, gps.get(3)).toUpperCase();
      const lat=degreesOf(v, gps.get(2), le), lng=degreesOf(v, gps.get(4), le);
      // 반구 표기가 없으면 어느 쪽인지 모른다 — 북·동으로 짐작하지 않는다
      if(lat!=null && lng!=null && /^[NS]$/.test(latRef) && /^[EW]$/.test(lngRef)){
        const la= latRef==='S'? -lat : lat, ln= lngRef==='W'? -lng : lng;
        if(Math.abs(la)<=90 && Math.abs(ln)<=180 && !(la===0 && ln===0)){ out.lat=la; out.lng=ln; }
      }
    }
    return out;
  }

  /** JPEG — APP1("Exif\0\0") 조각을 찾아 그 안의 TIFF를 읽는다 @param {DataView} v @returns {ExifInfo|null} */
  function readJpeg(v){
    let at=2;
    while(at+4<=v.byteLength){
      if(v.getUint8(at)!==0xFF) return null;
      const marker=v.getUint8(at+1);
      if(marker===0xFF){ at++; continue; }                 // 채움 바이트
      if(marker===0xDA || marker===0xD9) return null;      // 그림 데이터가 시작됐다 — 그 앞에 없으면 없다
      const len=v.getUint16(at+2, false);
      if(len<2) return null;
      if(marker===0xE1 && hasAscii(v, at+4, 'Exif\0\0')) return readTiff(v, at+10);
      at+=2+len;
    }
    return null;
  }

  /** @param {DataView} v @param {number} at @param {number} size 0·4·8 @returns {number} */
  function readSized(v, at, size){
    if(size===0) return 0;
    if(size===4) return v.getUint32(at, false);
    if(size===8) return v.getUint32(at, false)*4294967296 + v.getUint32(at+4, false);
    return NaN;
  }

  /**
   * 상자(box) 줄을 훑어 이름 → 본문 범위로. HEIC는 ISO BMFF라 [크기][이름][본문]이 이어진다.
   * @param {DataView} v @param {number} from @param {number} to @returns {Map<string,{at:number,end:number}>}
   */
  function boxesIn(v, from, to){
    /** @type {Map<string,{at:number,end:number}>} */ const out=new Map();
    let at=from, guard=0;
    while(at+8<=to && guard++<4096){
      let size=v.getUint32(at, false), head=8;
      const type=String.fromCharCode(v.getUint8(at+4),v.getUint8(at+5),v.getUint8(at+6),v.getUint8(at+7));
      if(size===1){ if(at+16>to) break; size=readSized(v, at+8, 8); head=16; }
      else if(size===0) size=to-at;
      if(!(size>=head) || at+size>to) break;
      if(!out.has(type)) out.set(type,{at:at+head,end:at+size});
      at+=size;
    }
    return out;
  }

  /** HEIC/HEIF — meta 상자의 항목 목록(iinf)에서 'Exif' 항목을 찾고 자리표(iloc)로 그 자리를 읽는다 @param {DataView} v @returns {ExifInfo|null} */
  function readHeif(v){
    const meta=boxesIn(v, 0, v.byteLength).get('meta');
    if(!meta) return null;
    const kids=boxesIn(v, meta.at+4, meta.end);   // FullBox — 버전·플래그 4바이트 뒤
    const iinf=kids.get('iinf'), iloc=kids.get('iloc'), idat=kids.get('idat');
    if(!iinf || !iloc) return null;

    // 1) 'Exif' 항목의 번호
    let exifId=-1;
    {
      const ver=v.getUint8(iinf.at);
      const first=iinf.at+4+(ver===0? 2 : 4);
      let at=first, guard=0;
      while(at+8<=iinf.end && guard++<4096){
        const size=v.getUint32(at, false);
        if(size<8 || at+size>iinf.end) break;
        if(hasAscii(v, at+4, 'infe')){
          const iv=v.getUint8(at+8), body=at+12;
          if(iv===2 && body+8<=at+size && hasAscii(v, body+4, 'Exif')) exifId=v.getUint16(body, false);
          else if(iv===3 && body+10<=at+size && hasAscii(v, body+6, 'Exif')) exifId=v.getUint32(body, false);
          if(exifId>=0) break;
        }
        at+=size;
      }
    }
    if(exifId<0) return null;

    // 2) 그 항목이 파일 어디에 있는가
    const ver=v.getUint8(iloc.at);
    if(ver>2 || iloc.at+8>iloc.end) return null;
    const a=v.getUint8(iloc.at+4), b=v.getUint8(iloc.at+5);
    const offSize=a>>4, lenSize=a&15, baseSize=b>>4, idxSize= ver? (b&15) : 0;
    let at=iloc.at+6;
    const items= ver<2? v.getUint16(at, false) : v.getUint32(at, false);
    at+= ver<2? 2 : 4;
    for(let i=0;i<items && i<65536;i++){
      if(at+(ver<2?2:4)>iloc.end) return null;
      const id= ver<2? v.getUint16(at, false) : v.getUint32(at, false);
      at+= ver<2? 2 : 4;
      let method=0;
      if(ver){ if(at+2>iloc.end) return null; method=v.getUint16(at, false)&15; at+=2; }
      if(at+2+baseSize+2>iloc.end) return null;
      at+=2;                                   // data_reference_index
      const baseOff=readSized(v, at, baseSize); at+=baseSize;
      const extents=v.getUint16(at, false); at+=2;
      let off=NaN, len=0;
      for(let e=0;e<extents;e++){
        if(at+idxSize+offSize+lenSize>iloc.end) return null;
        at+=idxSize;
        const eo=readSized(v, at, offSize); at+=offSize;
        const el=readSized(v, at, lenSize); at+=lenSize;
        if(e===0){ off=baseOff+eo; len=el; }   // EXIF는 한 덩어리다
      }
      if(id!==exifId) continue;
      if(method===1){ if(!idat) return null; off+=idat.at; }
      else if(method!==0) return null;
      if(!isFinite(off) || off<0 || off+8>v.byteLength) return null;
      // 항목 본문: [TIFF 머리까지의 거리 4바이트]['Exif\0\0' 등][TIFF…]
      const tiff=off+4+v.getUint32(off, false);
      if(len && tiff>off+len) return null;
      return readTiff(v, tiff);
    }
    return null;
  }

  /**
   * 사진 파일(의 앞부분)에서 촬영 시각과 위치를 읽는다. JPEG·HEIC/HEIF·TIFF를 안다.
   * EXIF가 아예 없으면 null, 있는데 값이 없으면 그 칸만 null이다.
   * @param {ArrayBuffer|ArrayBufferView} input @returns {ExifInfo|null}
   */
  function readExif(input){
    const v=viewOf(input);
    if(!v || v.byteLength<12) return null;
    try{
      if(v.getUint16(0, false)===0xFFD8) return readJpeg(v);
      if(hasAscii(v, 4, 'ftyp')) return readHeif(v);
      if(hasAscii(v, 0, 'II*\0') || hasAscii(v, 0, 'MM\0*')) return readTiff(v, 0);
    }catch(_){ /* 깨진 파일 — 읽을 수 없는 것으로 끝낸다 */ }
    return null;
  }

  /** 파일 앞부분만으로 읽을 수 있는 형식인가(JPEG) — 아니면 통째로 읽어야 한다 @param {string} name @param {string} type */
  function headOnly(name, type){
    return /^image\/jpe?g$/i.test(String(type||'')) || /\.jpe?g$/i.test(String(name||''));
  }

  // ── 2. 기록 한 점 ───────────────────────────────────────────────

  /**
   * 같은 사진을 두 번 올려도 한 번만 남게 하는 이름표. 파일 이름·크기·시각·자리로 만든다.
   * @param {{name?:string,size?:number,takenAt?:string|null,lat?:number|null,lng?:number|null}} p @returns {string}
   */
  function pointId(p){
    const s=[String(p.name||''), String(p.size||0), String(p.takenAt||''),
      p.lat==null? '' : (+p.lat).toFixed(6), p.lng==null? '' : (+p.lng).toFixed(6)].join('|');
    let h1=5381, h2=52711;
    for(let i=0;i<s.length;i++){ const c=s.charCodeAt(i); h1=((h1*33)^c)>>>0; h2=((h2*31)+c)>>>0; }
    return 'p'+h1.toString(36)+h2.toString(36);
  }

  /**
   * 저장소에서 꺼낸 것을 믿을 수 있는 모양으로 — 아는 값만 남긴다. 위치가 없으면 기록이 아니다(null).
   * @param {any} raw @returns {PhotoPoint|null}
   */
  function normalizePoint(raw){
    if(!raw || typeof raw!=='object') return null;
    const lat=Number(raw.lat), lng=Number(raw.lng);
    if(raw.lat==null || raw.lng==null || !isFinite(lat) || !isFinite(lng)) return null;
    if(Math.abs(lat)>90 || Math.abs(lng)>180 || (lat===0 && lng===0)) return null;
    const id=String(raw.id||'');
    if(!ID_RE.test(id)) return null;
    const takenAt= (typeof raw.takenAt==='string' && TAKEN_RE.test(raw.takenAt) && parseExifDate(raw.takenAt))? raw.takenAt : null;
    const off=Number(raw.offsetMin);
    const thumb= (typeof raw.thumb==='string' && raw.thumb.length<=PHOTO_CFG.thumbMaxChars && THUMB_RE.test(raw.thumb))? raw.thumb : '';
    return {id, name:String(raw.name||'').slice(0,120), lat, lng, takenAt,
      offsetMin:(raw.offsetMin!=null && isFinite(off) && Math.abs(off)<=14*60)? Math.round(off) : null, thumb};
  }

  /** 찍은 순서 — 시각 있는 것이 먼저(시각순), 없는 것은 뒤에 이름순. 원본은 그대로 둔다 @param {PhotoPoint[]} points @returns {PhotoPoint[]} */
  function sortPoints(points){
    return (points||[]).filter(Boolean).slice().sort((a,b)=>{
      if(!!a.takenAt!==!!b.takenAt) return a.takenAt? -1 : 1;
      const t=String(a.takenAt||'').localeCompare(String(b.takenAt||''));
      return t || String(a.name).localeCompare(String(b.name)) || String(a.id).localeCompare(String(b.id));
    });
  }

  /** @param {string|null} takenAt @returns {number|null} 그 날 0시부터의 분 */
  function minutesOf(takenAt){
    return takenAt? (+takenAt.slice(11,13))*60 + (+takenAt.slice(14,16)) : null;
  }

  // ── 3. 찍은 곳 묶기와 지나온 순서 ───────────────────────────────

  /**
   * 사진들을 '찍은 곳'으로 묶어 날마다 시간순으로 놓는다.
   * 이어서 찍은 사진이 반경 안이면 한 곳이다 — 떨어졌다 돌아오면(숙소 → 관광 → 숙소) 다른 곳으로 남는다(순서가 동선이다).
   * 날이 바뀌면 같은 자리여도 새로 시작한다. 시각 없는 사진은 순서를 모르므로 선에 넣지 않고 따로 준다.
   * @param {PhotoPoint[]} points @param {{radiusKm?:number}=} opts @returns {PhotoTrail}
   */
  function buildTrail(points, opts){
    const radius=(opts&&opts.radiusKm)||PHOTO_CFG.stopRadiusKm;
    const sorted=sortPoints(points);
    /** @type {TrailDay[]} */ const days=[];
    /** @type {PhotoStop[]} */ const undated=[];
    /** @type {PhotoStop|null} */ let cur=null;
    /** @type {TrailDay|null} */ let day=null;
    let sumLat=0, sumLng=0;

    for(const p of sorted){
      if(!p.takenAt){
        undated.push({id:p.id, date:null, lat:p.lat, lng:p.lng, fromMin:null, toMin:null, count:1, ids:[p.id], thumb:p.thumb||''});
        continue;
      }
      const date=p.takenAt.slice(0,10), min=/** @type {number} */(minutesOf(p.takenAt));
      if(!day || day.date!==date){ day={date, stops:[], km:0, photos:0}; days.push(day); cur=null; }
      day.photos++;
      if(cur && LIB.haversine({lat:cur.lat,lng:cur.lng},{lat:p.lat,lng:p.lng})<=radius){
        cur.count++; cur.ids.push(p.id); cur.toMin=min;
        sumLat+=p.lat; sumLng+=p.lng;
        cur.lat=sumLat/cur.count; cur.lng=sumLng/cur.count;   // 한 곳의 자리는 그 사진들의 가운데
        if(!cur.thumb && p.thumb) cur.thumb=p.thumb;
        continue;
      }
      cur={id:p.id, date, lat:p.lat, lng:p.lng, fromMin:min, toMin:min, count:1, ids:[p.id], thumb:p.thumb||''};
      sumLat=p.lat; sumLng=p.lng;
      day.stops.push(cur);
    }
    for(const d of days){
      let km=0;
      for(let i=1;i<d.stops.length;i++) km+=LIB.haversine({lat:d.stops[i-1].lat,lng:d.stops[i-1].lng},{lat:d.stops[i].lat,lng:d.stops[i].lng});
      d.km=km;
    }
    return {days, undated, photos:sorted.length};
  }

  /**
   * 그 날짜가 여행의 몇째 날인가(0부터). 여행 기간 밖·시작일 없음은 -1.
   * @param {string|null} date YYYY-MM-DD @param {any} start 여행 시작일 @param {number} dayCount @returns {number}
   */
  function dayIndexOf(date, start, dayCount){
    const a=Date.parse(String(date||'')+'T00:00:00Z'), b=Date.parse(String(start||'')+'T00:00:00Z');
    if(!isFinite(a) || !isFinite(b)) return -1;
    const di=Math.round((a-b)/86400000);
    return (di>=0 && di<(dayCount||0))? di : -1;
  }

  /**
   * 지금 보는 범위(전체 / N일차)에 보일 것만. N일차는 그 날짜에 찍은 것만이다.
   * 여행에 시작일이 없으면 날짜를 맞출 수 없어 범위와 무관하게 전부 보인다.
   * @param {PhotoTrail} trail @param {{start?:any,dayCount?:number,activeDay?:number}} scope @returns {{days:TrailDay[],undated:PhotoStop[]}}
   */
  function trailInScope(trail, scope){
    const s=scope||{}, ad=s.activeDay||0;
    if(!ad || !s.start) return {days:trail.days, undated:trail.undated};
    return {days:trail.days.filter(d=>dayIndexOf(d.date, s.start, s.dayCount||0)===ad-1), undated:[]};
  }

  /** '10:12' 또는 '10:12–10:40' — 시각을 모르면 빈 문자열 @param {PhotoStop} stop @returns {string} */
  function timeSpanLabel(stop){
    if(!stop || stop.fromMin==null) return '';
    const a=LIB.hm(stop.fromMin), b=LIB.hm(stop.toMin==null? stop.fromMin : stop.toMin);
    return a===b? a : `${a}–${b}`;
  }

  /**
   * 화면에 한 줄씩 말할 요약 — 날마다 찍은 곳·사진 수·이은 거리와, 그 날이 여행의 몇째 날인지.
   * @param {PhotoTrail} trail @param {any} start @param {number} dayCount
   * @returns {{rows:{date:string,stops:number,photos:number,km:number,dayIndex:number}[],photos:number,stops:number,outside:number,undated:number}}
   */
  function trailSummary(trail, start, dayCount){
    const rows=trail.days.map(d=>({date:d.date, stops:d.stops.length, photos:d.photos, km:d.km, dayIndex:dayIndexOf(d.date, start, dayCount)}));
    return {rows, photos:trail.photos, stops:rows.reduce((n,r)=>n+r.stops,0),
      outside: start? rows.filter(r=>r.dayIndex<0).reduce((n,r)=>n+r.photos,0) : 0,
      undated:trail.undated.length};
  }

  // ── 4. 일정 초안 ────────────────────────────────────────────────

  /**
   * 찍은 곳을 일정 초안으로 — 붙여넣기 미리보기(`openPastePreview`)가 쓰는 모양 그대로다. **저장하지 않는다.**
   * 이름은 지어내지 않는다('사진 찍은 곳 3') — 상호는 사진에 없다. 사람이 미리보기에서 적는다.
   * 찍은 시각은 도착 고정(`at`)으로 넣지 않는다: 다시 갈 계획으로 쓸 때 모든 장소가 시각에 묶인다. 설명에만 남긴다.
   * 시각 없는 사진은 어느 날인지 몰라 넣지 않는다(`skipped`가 그 수를 말한다).
   * @param {PhotoTrail} trail
   * @returns {{name:string,start:string|null,startAmbiguous:boolean,source:'PHOTO',skipped:number,days:any[]}}
   */
  function buildDraft(trail){
    let n=0;
    const days=trail.days.map(d=>({
      title:'', date:d.date, drive:'', note:'',
      items:d.stops.map(s=>{
        n++;
        const span=(s.toMin==null||s.fromMin==null)? 0 : s.toMin-s.fromMin;
        const stay= span>=PHOTO_CFG.minStayMin? Math.min(PHOTO_CFG.maxStayMin, Math.round(span/5)*5) : null;
        const label=`사진 ${s.count}장 · ${timeSpanLabel(s)}`;
        return {raw:label, name:`사진 찍은 곳 ${n}`, city:'', desc:label, at:null, endAt:null, timeLabel:s.fromMin==null? '' : LIB.hm(s.fromMin),
          stayMin:stay, url:null, cost:null, cur:null, opt:false, stay:false, lat:s.lat, lng:s.lng,
          kind:'PLACE', photo:true, reasons:['사진의 위치 정보로 만들었어요']};
      })
    }));
    return {name:'', start:days.length? days[0].date : null, startAmbiguous:false, source:'PHOTO', skipped:trail.undated.length, days};
  }

  const API={PHOTO_CFG, readExif, headOnly, parseExifDate, parseOffset, pointId, normalizePoint, sortPoints,
    buildTrail, dayIndexOf, trailInScope, timeSpanLabel, trailSummary, buildDraft};
  if(typeof module!=='undefined' && module.exports) module.exports=API;   // Node (테스트)
  else /** @type {any} */(root).TC_PHOTO=API;                             // 브라우저 전역
})(typeof window!=='undefined'?window:globalThis);
