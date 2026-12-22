'use strict';

const { PROVINCES, PROVINCE_ALIASES, ABBREVIATIONS } = require('./data.js');

// คำที่มักมาต่อหลังชื่อส่วน (ใช้ตัดขอบค่าที่จับได้)
const STOP_WORDS = '(?:ซอย|ถนน|ตำบล|อำเภอ|เขต|แขวง|จังหวัด|หมู่|เลขที่|รหัสไปรษณีย์)';

function clean(text) {
  let out = String(text || '').replace(/\r?\n/g, ' ').replace(/\s+/g, ' ').trim();
  for (const [short, long] of ABBREVIATIONS) {
    out = out.replace(new RegExp(short, 'g'), long + ' ');
  }
  return out.replace(/\s+/g, ' ').trim();
}

function match(text, re) {
  const m = text.match(re);
  return m && m[1] ? m[1].trim() : null;
}

function findProvince(text) {
  // ชื่อเต็ม/จังหวัด+ชื่อ ต้องก่อน เพื่อไม่ให้จังหวัดที่ชื่อสั้นชน
  for (const p of PROVINCES) {
    if (text.includes('จังหวัด' + p)) return p;
  }
  for (const p of PROVINCES) {
    if (text.includes(p)) return p;
  }
  const lower = text.toLowerCase();
  for (const [alias, official] of Object.entries(PROVINCE_ALIASES)) {
    if (lower.includes(alias.toLowerCase())) return official;
  }
  return null;
}

function findPostcode(text) {
  const explicit = match(text, /รหัสไปรษณีย์\s*(\d{5})/);
  if (explicit) return explicit;
  // เลข 5 หลักที่ยืนเดี่ยว (มักอยู่ท้ายที่อยู่)
  const bare = text.match(/(?:^|\s)(\d{5})(?=\s|$)/);
  return bare ? bare[1] : null;
}

function findDistrict(text) {
  // รับทั้ง อำเภอ/เขต โดยไม่สนว่ารู้จังหวัดแล้วหรือยัง
  return match(text, /(?:อำเภอ|เขต)\s*([^\s,]+)/);
}

function findSubdistrict(text) {
  // รับทั้ง ตำบล/แขวง
  return match(text, /(?:ตำบล|แขวง)\s*([^\s,]+)/);
}

function findHouse(text) {
  const labeled = match(text, /เลขที่\s*([\d]+(?:\/[\d]+)*)/);
  if (labeled) return labeled;
  const leading = text.match(/^(\d+(?:\/\d+)*(?:-\d+)?)\s/);
  return leading ? leading[1] : null;
}

function findSoi(text) {
  return match(text, new RegExp('ซอย\\s*([^,]+?)(?=\\s*' + STOP_WORDS + '|\\s*,|\\s*\\d{5}|$)'));
}

function findRoad(text) {
  return match(text, new RegExp('ถนน\\s*([^,]+?)(?=\\s*' + STOP_WORDS + '|\\s*,|\\s*\\d{5}|$)'));
}

function findMoo(text) {
  return match(text, /หมู่\s*(\d+(?:\/\d+)*)/);
}

function confidence(fields) {
  const weights = {
    house: 0.10, moo: 0.05, soi: 0.10, road: 0.15,
    subdistrict: 0.20, district: 0.15, province: 0.15, postcode: 0.10,
  };
  let score = 0;
  for (const [k, w] of Object.entries(weights)) if (fields[k]) score += w;
  return Math.min(1, Math.round(score * 100) / 100);
}

function buildFull(f) {
  const parts = [];
  if (f.house) parts.push('เลขที่ ' + f.house);
  if (f.moo) parts.push('หมู่ ' + f.moo);
  if (f.soi) parts.push('ซอย ' + f.soi);
  if (f.road) parts.push('ถนน' + f.road);
  if (f.subdistrict) parts.push((f.isBangkok ? 'แขวง ' : 'ตำบล ') + f.subdistrict);
  if (f.district) parts.push((f.isBangkok ? 'เขต ' : 'อำเภอ ') + f.district);
  if (f.province) parts.push('จังหวัด' + f.province);
  if (f.postcode) parts.push(f.postcode);
  return parts.join(' ');
}

// แกนหลัก: ที่อยู่รก -> ฟิลด์มาตรฐาน (rule-based, ไม่พึ่งเน็ต)
function normalizeRules(input) {
  const text = clean(input);
  let province = findProvince(text);
  const isBangkok = province === 'กรุงเทพมหานคร' || /แขวง|เขต/.test(text);
  // แขวง/เขต มีแต่ในกรุงเทพฯ => ตีความจังหวัดให้ถ้าผู้ใช้ลืมเขียน
  if (!province && isBangkok) province = 'กรุงเทพมหานคร';
  const fields = {
    house: findHouse(text),
    moo: findMoo(text),
    soi: findSoi(text),
    road: findRoad(text),
    subdistrict: findSubdistrict(text),
    district: findDistrict(text),
    province,
    postcode: findPostcode(text),
    isBangkok,
  };
  const missing = Object.keys({ house: 1, subdistrict: 1, district: 1, province: 1, postcode: 1 })
    .filter((k) => !fields[k]);
  return {
    house: fields.house,
    moo: fields.moo,
    soi: fields.soi,
    road: fields.road,
    subdistrict: fields.subdistrict,
    district: fields.district,
    province: fields.province,
    postcode: fields.postcode,
    full: buildFull(fields),
    confidence: confidence(fields),
    missing,
  };
}

// ตัวช่วยทางเลือก: ให้ LLM (OpenAI-compatible) แก้อีกชั้นเมื่อ setting OPENAI_API_KEY
async function normalizeWithLLM(input, rulesResult) {
  const key = process.env.OPENAI_API_KEY;
  if (!key) return null;
  const base = process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1';
  const model = process.env.OPENAI_MODEL || 'gpt-4o-mini';
  const schema = {
    house: 'string|null', moo: 'string|null', soi: 'string|null', road: 'string|null',
    subdistrict: 'string|null', district: 'string|null',
    province: 'one of 77 Thai provinces|null', postcode: '5-digit string|null',
  };
  const body = {
    model,
    messages: [
      {
        role: 'system',
        content: 'You parse messy Thai postal addresses into strict JSON fields: ' +
          JSON.stringify(schema) +
          '. Expand abbreviations (จ./อ./ต./ซ./ถ.), resolve Bangkok as กรุงเทพมหานคร with แขวง/เขต. ' +
          'Return JSON only, no markdown.',
      },
      { role: 'user', content: String(input) },
    ],
    temperature: 0,
  };
  try {
    const res = await fetch(base + '/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
      body: JSON.stringify(body),
    });
    if (!res.ok) return null;
    const data = await res.json();
    let raw = data.choices && data.choices[0] && data.choices[0].message
      ? data.choices[0].message.content : null;
    if (!raw) return null;
    raw = raw.replace(/```json|```/g, '').trim();
    const llm = JSON.parse(raw);
    // LLM ชนะเฉพาะฟิลด์ที่มันได้มา และจังหวัดต้องอยู่ในลิสต์จริง
    const merged = Object.assign({}, rulesResult);
    for (const k of ['house', 'moo', 'soi', 'road', 'subdistrict', 'district', 'postcode']) {
      if (llm[k]) merged[k] = String(llm[k]);
    }
    if (llm.province && PROVINCES.includes(llm.province)) merged.province = llm.province;
    merged.isBangkok = merged.province === 'กรุงเทพมหานคร';
    merged.full = buildFull(merged);
    merged.confidence = confidence(merged);
    merged.missing = Object.keys({ house: 1, subdistrict: 1, district: 1, province: 1, postcode: 1 })
      .filter((k) => !merged[k]);
    return Object.assign(merged, { engine: 'llm' });
  } catch (err) {
    return null; // ล้มแล้ว => ใช้ผล rules ต่อ
  }
}

// Geocode ทางเลือก (ปิดเป็นค่าเริ่มต้น) เปิดด้วย env GEOCODE=1
async function geocode(full) {
  if (process.env.GEOCODE !== '1' || !full) return { lat: null, lng: null };
  try {
    const url = 'https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=th&q=' +
      encodeURIComponent(full);
    const res = await fetch(url, { headers: { 'User-Agent': 'thai-address-api/1.0' } });
    const arr = await res.json();
    if (arr && arr[0]) return { lat: Number(arr[0].lat), lng: Number(arr[0].lon) };
  } catch (err) { /* เงียบไว้ */ }
  return { lat: null, lng: null };
}

async function normalizeAddress(input) {
  const rules = normalizeRules(input);
  let result = rules;
  let engine = 'rules';
  const llm = await normalizeWithLLM(input, rules);
  if (llm) { result = llm; engine = 'llm'; }
  const geo = await geocode(result.full);
  return {
    house: result.house,
    moo: result.moo,
    soi: result.soi,
    road: result.road,
    subdistrict: result.subdistrict,
    district: result.district,
    province: result.province,
    postcode: result.postcode,
    lat: geo.lat,
    lng: geo.lng,
    full: result.full,
    confidence: result.confidence,
    missing: result.missing,
    engine,
  };
}

module.exports = { normalizeAddress, normalizeRules, clean };