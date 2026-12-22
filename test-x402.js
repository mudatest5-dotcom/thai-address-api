'use strict';

// ทดสอบชั้น x402 (ไม่มีการโอนเงินจริง) ใช้ที่อยู่ burn address เป็นค่าทดสอบเท่านั้น
const x402 = require('./x402.js');
const TEST_PAY_TO = '0x000000000000000000000000000000000000dEaD';

async function main() {
  console.log('1) usdtToAtomic(0.02) =', x402.usdtToAtomic('0.02'), '(expect 20000000000000000)');
  console.log('2) usdtToAtomic(0.05) =', x402.usdtToAtomic('0.05'), '(expect 50000000000000000)');

  const challenge = x402.paymentRequiredResponse(TEST_PAY_TO, '0.02', 'http://localhost:3000/normalize');
  console.log('3) challenge:', JSON.stringify(challenge, null, 2));

  const required = challenge.accepts[0];
  // สร้าง PAYMENT-SIGNATURE ปลอมแบบ Permit2 ให้ตรงสเปก เพื่อเช็กว่า facilitator /verify รับรูปแบบเราได้
  const fakePayload = {
    x402Version: 2,
    resource: challenge.resource,
    accepted: required,
    payload: {
      signature: '0x' + '11'.repeat(65),
      permit2Authorization: {
        permitted: { token: required.asset, amount: required.amount },
        from: TEST_PAY_TO,
        spender: '0x402085c248EeA27D92E8b30b2C58ed07f9E20001',
        nonce: '33247007178036348590600198031289925668252061821958005840077069883511451257277',
        deadline: String(Math.floor(Date.now() / 1000) + 120),
        witness: { to: required.payTo, validAfter: '0' },
      },
    },
    extensions: {},
  };
  const header = x402.b64encode(fakePayload);
  console.log('4) decoded header matches:', x402.b64decode(header).accepted.amount === required.amount);

  const res = await x402.verifyAndSettle(header, required);
  console.log('5) facilitator /verify with fake signature ->', JSON.stringify(res));
  console.log('   (คาดหวัง ok:false พร้อมสาเหตุเรื่องลายเซ็น/allowance แปลว่า schema ถูกต้อง)');
}

main().catch((e) => { console.error('FAIL', e); process.exit(1); });
