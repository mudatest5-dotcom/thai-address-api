'use strict';

// ยิงทดสอบ HTTP ผ่าน endpoint จริง (server ต้องรันอยู่)
const base = 'http://localhost:3000';

async function waitUp(tries) {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(base + '/health');
      if (r.ok) return true;
    } catch (e) { /* ยังไม่ขึ้น */ }
    await new Promise((res) => setTimeout(res, 300));
  }
  return false;
}

(async () => {
  if (!(await waitUp(20))) { console.log('SERVER NOT UP'); process.exit(1); }
  console.log('health: OK');

  const r1 = await fetch(base + '/normalize', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ address: '123/45 ซอยสุขุมวิท 21 ถ.สุขุมวิท แขวงคลองเตยเหนือ เขตวัฒนา กรุงเทพฯ 10110' }),
  });
  console.log('POST /normalize ->', r1.status);
  console.log(JSON.stringify(await r1.json(), null, 2));

  const r2 = await fetch(base + '/normalize', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ address: 'ม.5 ต.ในเมือง อ.เมือง น่าน 55000' }),
  });
  console.log('POST /normalize (case 2) ->', r2.status);
  console.log(JSON.stringify(await r2.json(), null, 2));

  const r3 = await fetch(base + '/normalize', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({}),
  });
  console.log('POST /normalize (missing field) ->', r3.status, JSON.stringify(await r3.json()));
})();