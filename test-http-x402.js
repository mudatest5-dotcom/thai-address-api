'use strict';

// ทดสอบ HTTP 402 + PAYMENT-REQUIRED header (ไม่มีการโอนเงินจริง)
const { spawn } = require('child_process');
const PORT = 3456;
const PAY_TO = process.env.PAY_TO || '0x000000000000000000000000000000000000dEaD';

const child = spawn(process.execPath, ['server.js'], {
  env: Object.assign({}, process.env, {
    PORT: String(PORT),
    PAYMENT_MODE: 'x402',
    PAY_TO,
    PRICE_USDT: '0.02',
  }),
  stdio: 'pipe',
});

async function waitReady() {
  for (let i = 0; i < 30; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${PORT}/health`);
      if (r.ok) return await r.json();
    } catch (e) {}
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('server did not start');
}

async function main() {
  const base = `http://127.0.0.1:${PORT}`;
  console.log('health:', await waitReady());
  console.log('payment-info:', await (await fetch(base + '/payment-info')).json());

  const res = await fetch(base + '/normalize', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ address: '99/1 หมู่ 3 ต.บางพลีใหญ่ อ.บางพลี จ.สมุทรปราการ 10540' }),
  });
  const hdr = res.headers.get('payment-required');
  console.log('POST /normalize (ไม่จ่าย) -> status', res.status);
  console.log('PAYMENT-REQUIRED header:', hdr ? JSON.stringify(JSON.parse(Buffer.from(hdr, 'base64').toString('utf8')), null, 2) : '(missing)');
  if (res.status !== 402 || !hdr) throw new Error('expected 402 with PAYMENT-REQUIRED');

  const bad = await fetch(base + '/normalize', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'PAYMENT-SIGNATURE': Buffer.from(JSON.stringify({ x402Version: 2, accepted: { payTo: '0x0000000000000000000000000000000000000001' } })).toString('base64') },
    body: JSON.stringify({ address: '99/1 หมู่ 3 ต.บางพลีใหญ่ อ.บางพลี จ.สมุทรปราการ 10540' }),
  });
  console.log('POST /normalize (จ่ายไม่ตรงปลายทาง) ->', bad.status, await bad.json());
  if (bad.status !== 402) throw new Error('expected 402 for mismatched payment');
  console.log('ALL OK');
}

main()
  .catch((e) => { console.error('FAIL', e); process.exitCode = 1; })
  .finally(() => child.kill());
