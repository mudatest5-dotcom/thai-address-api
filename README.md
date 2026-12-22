# Thai Address Normalizer API

Micro API: แปลงที่อยู่ไทยที่กรอกรกๆ (ย่อ/ไม่ตามรูปแบบ) เป็น JSON มาตรฐาน
ไม่มี dependency ใดๆ รันด้วย Node >= 18 เท่านั้น

**รับเงินเป็น USDT อัตโนมัติต่อการเรียก 1 ครั้ง** ผ่าน x402 v2 (BNB Smart Chain) เข้ากระเป๋าตัวเองโดยตรง
ไม่ต้องมีบัญชีธนาคาร ไม่ต้อง PayPal ไม่ต้อง RapidAPI ไม่ต้องคุยลูกค้า

## รันในเครื่อง

```bash
node server.js          # ฟังพอร์ต 3000 (ตั้ง PORT ได้)
node test.js            # ทดสอบ normalizer offline
node test-x402.js       # ทดสอบชั้น USDT กับ PayAI facilitator (ไม่โอนเงินจริง)
node test-http-x402.js  # ทดสอบ HTTP 402 + PAYMENT-REQUIRED (ไม่โอนเงินจริง)
```

## รับเงินเป็น USDT (x402)

ระบบจะตอบ `402 Payment Required` พร้อม header `PAYMENT-REQUIRED` (base64 JSON) บอกราคา สกุล และที่อยู่รับเงิน
ฝั่งผู้จ่าย (AI agent / โปรแกรม) เซ็น authorization แล้วส่งกลับมาใน header `PAYMENT-SIGNATURE`
เราส่งไปให้ PayAI facilitator `/verify` → `/settle` แล้วค่อยคืนผลแปลงที่อยู่ พร้อม `PAYMENT-RESPONSE`

| รายการ | ค่า |
|---|---|
| เครือข่าย | BNB Smart Chain (`eip155:56`) |
| สกุล | Binance-Peg USDT `0x55d398326f99059fF775485246999027B3197955` (18 decimals) |
| วิธีโอน | Permit2 (`extra: {"assetTransferMethod":"permit2"}`) |
| ราคาตั้งต้น | `0.02` USDT / 1 call (ตั้ง `PRICE_USDT` ได้) |
| Facilitator | `https://facilitator.payai.network` (ไม่ต้องสมัครสำหรับเริ่มต้น มี 1,000 free credits) |
| ค่าธรรมเนียม | PayAI คิดต่อครั้งตาม `/pricing` (BSC Permit2 ประมาณ 0.00269 credit/ครั้ง ณ วันตรวจ) |
| เงินเข้า | `PAY_TO` = ที่อยู่ BSC ของคุณโดยตรง (ไม่เก็บไว้ที่เรา / ไม่หักคอม 25%) |

**สิ่งที่ผู้จ่ายต้องเตรียมครั้งแรก:** approve USDT ให้ Permit2 `0x000000000022D473030F116dDEE9F6B43aC78BA3`
(ทำครั้งเดียว ต้องมี BNB เล็กน้อยในกระเป๋าเพื่อจ่าย gas) หลังจากนั้นจ่ายด้วยลายเซ็นอย่างเดียว

### เปิดโหมดรับเงิน

```bash
PAYMENT_MODE=x402 PAY_TO=0xYourBscWalletAddress PRICE_USDT=0.02 node server.js
```

- `PAYMENT_MODE=free` (ค่าเริ่มต้น) = ฟรี ใช้ทดสอบ/โชว์
- `GET /payment-info` = ดูราคา สกุล ที่อยู่รับเงิน และค่าที่ต้องตั้ง
- `GET /health` = ดูสถานะเซิร์ฟเวอร์

> ถ้าใช้โดเมน/ทูนเนลสาธารณะและต้องการให้ `resource.url` ใน 402 ตรงกับ URL จริงเสมอ ให้ตั้ง `PUBLIC_URL=https://your-domain.com`
> (ถ้าไม่ตั้ง ระบบจะใช้ host จาก request อัตโนมัติ)

## Endpoint

### POST /normalize

```json
ส่ง: { "address": "99/1 หมู่ 3 ต.บางพลีใหญ่ อ.บางพลี จ.สมุทรปราการ 10540" }
```

```json
ตอบ: {
  "ok": true,
  "result": {
    "house": "99/1",
    "moo": "3",
    "soi": null,
    "road": null,
    "subdistrict": "บางพลีใหญ่",
    "district": "บางพลี",
    "province": "สมุทรปราการ",
    "postcode": "10540",
    "lat": null,
    "lng": null,
    "full": "เลขที่ 99/1 หมู่ 3 ตำบล บางพลีใหญ่ อำเภอ บางพลี จังหวัดสมุทรปราการ 10540",
    "confidence": 0.75,
    "missing": [],
    "engine": "rules"
  }
}
```

- `confidence` 0-1: ความมั่นใจของผลลัพธ์ (ต่ำ = ควรส่งให้คนตรวจ)
- `missing`: ฟิลด์ที่หาไม่เจอ
- `engine`: `rules` (ฟรี) หรือ `llm` (เมื่อใส่ OPENAI_API_KEY)
- เมื่อเปิด x402 ผลลัพธ์จะมี `payment: { payer, transaction }` แนบมาด้วย

### GET /health, GET /payment-info, GET /

## Options (env)

| ตัวแปร | ทำอะไร |
|---|---|
| `PORT` | พอร์ต (default 3000) |
| `PAYMENT_MODE` | `free` (default) หรือ `x402` (รับ USDT ต่อ call) |
| `PAY_TO` | ที่อยู่กระเป๋า BSC รับ USDT (`0x` + 40 ตัวอักษร) จำเป็นเมื่อ `PAYMENT_MODE=x402` |
| `PRICE_USDT` | ราคาต่อ call เป็น USDT (default `0.02`) |
| `PUBLIC_URL` | URL สาธารณะของ API (ไม่ตั้งก็ใช้ host จาก request) |
| `FACILITATOR_URL` | ที่อยู่ facilitator (default `https://facilitator.payai.network`) |
| `OPENAI_API_KEY` | เปิดชั้น LLM ช่วย แกะที่อยู่ยาก/ภาษาอังกฤษ (OpenAI-compatible, ตั้ง `OPENAI_BASE_URL`/`OPENAI_MODEL` ได้) |
| `GEOCODE=1` | เติม lat/lng จาก Nominatim (OSM) ฟรี แต่ติด rate limit 1 req/วิ |

## ขึ้นออนไลน์ (Deploy)

1. **Railway / Render / Fly.io (ฟรีช่วงแรก):** ต่อ GitHub repo → `npm start` → ตั้ง env `PAYMENT_MODE=x402`, `PAY_TO`, `PRICE_USDT`
2. ต้องเป็น **HTTPS** จริงสำหรับ production (x402 client ส่วนใหญ่บังคับ HTTPS)
3. ลงทะเบียน API ใน x402 directory / Bazaar ของ facilitator เพื่อให้ AI agent ค้นเจอและจ่ายอัตโนมัติ

## ราคาที่แนะนำ (อิงตลาด 2026)

| บริการ | ราคาที่แนะนำ |
|---|---|
| แปลงที่อยู่ไทย 1 ครั้ง | `0.01 - 0.03` USDT (ตั้งต้น `0.02`) |
| อ่าน statement / สลิป 1 ฉบับ (ต่อยอด) | `0.5 - 5` USDT |

อัตราตลาดอ้างอิง: address verification ~$0.003/call (400,000 calls ≈ $1,200/เดือน),
เอกสารการเงิน $0.01-0.05/ฉบับ → ตัวเลขเป็นแนวทาง ไม่ใช่การรับประกันรายได้

## ข้อจำกัด v1

- ที่อยู่ภาษาอังกฤษล้วน (ไม่ใส่ไทย) parse ไม่แจ้ง → เปิด `OPENAI_API_KEY` แล้ว
- ยังไม่มีตารางตำบล/อำเภอทั้งประเทศ (878 อำเภอ) → จับจากคำนำหน้า ต./อ./ตำบล/อำเภอ
  ขั้นถัดไป: แปะ tab ตารางตำบล-อำเภอ-รหัสไปรษณีย์ (พ.ศ. 2563) เพื่อ match แม่นขึ้น
- Geocode ปิดไว้เป็นค่าเริ่มต้น
- ผู้จ่าย USDT บน BSC ครั้งแรกต้องมี BNB เล็กน้อยสำหรับ approve Permit2 (หรือเปลี่ยนไปรับ USD1/U ที่ไม่ต้อง approve แต่ต้องเปลี่ยน `asset` + `extra`)
