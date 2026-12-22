'use strict';

const http = require('http');
const { normalizeAddress } = require('./normalizer.js');
const x402 = require('./x402.js');

const PORT = process.env.PORT || 3000;
const MAX_BODY = 1 * 1024 * 1024; // 1 MB

// รับเงิน: free (ทดสอบ) หรือ x402 (USDT บน BSC จ่ายต่อ call อัตโนมัติ)
const PAYMENT_MODE = process.env.PAYMENT_MODE || 'free';
const PAY_TO = process.env.PAY_TO || '';
const PRICE_USDT = process.env.PRICE_USDT || '0.005';
const PUBLIC_URL = process.env.PUBLIC_URL || '';
const VALID_EVM = /^0x[0-9a-fA-F]{40}$/;

function sendJson(res, code, obj, extraHeaders) {
  const body = JSON.stringify(obj, null, 2);
  res.writeHead(code, Object.assign({
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type, x-rapidapi-key, Authorization, PAYMENT-SIGNATURE',
    'Access-Control-Expose-Headers': 'PAYMENT-REQUIRED, PAYMENT-RESPONSE',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  }, extraHeaders || {}));
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) { reject(new Error('body too large')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');

  if (req.method === 'OPTIONS') return sendJson(res, 204, {});

  if (req.method === 'GET' && url.pathname === '/health') {
    return sendJson(res, 200, { ok: true, uptime: process.uptime(), paymentMode: PAYMENT_MODE });
  }

  if (req.method === 'GET' && url.pathname === '/payment-info') {
    if (PAYMENT_MODE !== 'x402') {
      return sendJson(res, 200, { paymentMode: 'free', note: 'ตั้ง PAYMENT_MODE=x402 และ PAY_TO=0x... เพื่อรับ USDT ต่อ call' });
    }
    if (!VALID_EVM.test(PAY_TO)) {
      return sendJson(res, 503, { ok: false, error: 'PAY_TO ต้องเป็นที่อยู่ BSC (0x + 40 ตัวอักษร)' });
    }
    return sendJson(res, 200, {
      paymentMode: 'x402',
      protocol: 'x402 v2 exact',
      network: x402.NETWORK + ' (BNB Smart Chain)',
      asset: 'USDT (Binance-Peg)',
      assetAddress: x402.USDT_BSC,
      priceUsdtPerCall: PRICE_USDT,
      amountAtomic: x402.usdtToAtomic(PRICE_USDT),
      payTo: PAY_TO,
      facilitator: x402.FACILITATOR,
      note: 'ผู้จ่ายต้อง approve USDT ให้ Permit2 ครั้งแรก (ต้องมี BNB เล็กน้อยในกระเป๋า)',
    });
  }

  if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/api')) {
    return sendJson(res, 200, {
      name: 'Thai Address Normalizer API',
      version: '1.1.0',
      description: 'แปลงที่อยู่ไทยที่กรอกรกๆ เป็น JSON มาตรฐาน (house/moo/soi/road/subdistrict/district/province/postcode)',
      endpoints: {
        'GET /health': 'สถานะระบบ',
        'GET /payment-info': 'ราคาและวิธีจ่าย USDT',
        'POST /normalize': 'รับ {"address":"ที่อยู่ดิบ"} คืน JSON มาตรฐาน',
      },
      payment: { mode: PAYMENT_MODE, asset: 'USDT (BSC)', priceUsdtPerCall: PAYMENT_MODE === 'x402' ? PRICE_USDT : 0 },
    });
  }

  // Discovery surfaces สำหรับ indexer (Agentic.Market / CDP Bazaar / 402index)
  if (req.method === 'GET' && url.pathname === '/openapi.json') {
    const base = PUBLIC_URL || 'https://thai-address-api-production.up.railway.app';
    return sendJson(res, 200, {
      openapi: '3.0.3',
      info: {
        title: 'Thai Address Normalizer API',
        version: '1.1.0',
        description: 'Normalize raw Thai postal addresses into structured JSON: house, moo, soi, road, subdistrict, district, province, postcode + confidence. Pay per call in USDT on BSC via x402.',
      },
      servers: [{ url: base }],
      paths: {
        '/normalize': {
          post: {
            summary: 'Normalize a raw Thai address (x402: ' + PRICE_USDT + ' USDT per call)',
            operationId: 'normalizeAddress',
            requestBody: {
              required: true,
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: { address: { type: 'string', description: 'Raw Thai address text (messy or formatted, Thai or mixed)' } },
                  },
                },
              },
            },
            responses: {
              '200': { description: 'Normalized address JSON with confidence score' },
              '402': { description: 'Payment required: ' + PRICE_USDT + ' USDT on BSC (x402 exact/permit2)' },
            },
          },
        },
        '/payment-info': { get: { summary: 'Price, asset and payTo address', operationId: 'paymentInfo', responses: { '200': { description: 'Payment requirements' } } } },
        '/health': { get: { summary: 'Service health', operationId: 'health', responses: { '200': { description: 'OK' } } } },
      },
    });
  }

  if (req.method === 'GET' && url.pathname === '/.well-known/x402') {
    const base = PUBLIC_URL || 'https://thai-address-api-production.up.railway.app';
    const amount = x402.usdtToAtomic(PRICE_USDT);
    return sendJson(res, 200, {
      x402Version: 2,
      name: 'Thai Address Normalizer',
      description: 'Normalize raw Thai postal addresses into structured JSON: house, moo, soi, road, subdistrict, district, province, postcode + confidence.',
      apiBase: base,
      network: x402.NETWORK,
      facilitator: x402.FACILITATOR,
      services: [
        {
          name: '/normalize',
          method: 'POST',
          description: 'Normalize a raw Thai address; returns structured JSON fields + confidence',
          price: { amount, asset: x402.USDT_BSC, network: x402.NETWORK, symbol: 'USDT', perCall: true },
          priceUsd: PRICE_USDT, // USDT ~ 1 USD
          payTo: PAY_TO,
          accepts: [{
            scheme: 'exact',
            network: x402.NETWORK,
            amount,
            asset: x402.USDT_BSC,
            payTo: PAY_TO,
            maxTimeoutSeconds: 60,
            extra: { assetTransferMethod: 'permit2' },
          }],
          inputSchema: {
            type: 'object',
            properties: { address: { type: 'string', description: 'Raw Thai address text' } },
            required: ['address'],
          },
          outputSchema: {
            type: 'object',
            properties: {
              ok: { type: 'boolean' },
              result: {
                type: 'object',
                properties: {
                  house: { type: 'string' },
                  moo: { type: 'string' },
                  soi: { type: 'string' },
                  road: { type: 'string' },
                  subdistrict: { type: 'string' },
                  district: { type: 'string' },
                  province: { type: 'string' },
                  postcode: { type: 'string' },
                  full: { type: 'string' },
                  confidence: { type: 'number' },
                },
              },
            },
          },
        },
      ],
      agenticMarketService: {
        name: 'Thai Address Normalizer',
        category: 'data/address',
        providerUrl: 'https://github.com/mudatest5-dotcom/thai-address-api',
        integrationType: 'api',
      },
      endpoints: {
        openapi: base + '/openapi.json',
        paymentInfo: base + '/payment-info',
        health: base + '/health',
      },
    });
  }

  if (req.method === 'POST' && url.pathname === '/normalize') {
    let payload;
    try {
      const raw = await readBody(req);
      payload = JSON.parse((raw || '{}').replace(/^\uFEFF/, '')); // tolerate UTF-8 BOM
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: 'invalid JSON body' });
    }
    const address = payload.address || payload.query || payload.text;
    if (!address || typeof address !== 'string' || address.trim().length < 3) {
      return sendJson(res, 400, { ok: false, error: 'field "address" (string) is required' });
    }

    let paidHeaders = {};
    let paymentReceipt = null;

    if (PAYMENT_MODE === 'x402') {
      if (!VALID_EVM.test(PAY_TO)) {
        return sendJson(res, 503, { ok: false, error: 'PAY_TO ยังไม่ได้ตั้งเป็นที่อยู่ BSC ที่ถูกต้อง' });
      }
      const proto = (req.headers['x-forwarded-proto'] || 'http').split(',')[0].trim();
      const resourceUrl = (PUBLIC_URL || proto + '://' + (req.headers.host || 'localhost:' + PORT)) + '/normalize';
      const required = x402.paymentRequirements(PAY_TO, PRICE_USDT, resourceUrl);
      const challenge = x402.paymentRequiredResponse(PAY_TO, PRICE_USDT, resourceUrl);
      const headers = { 'PAYMENT-REQUIRED': x402.b64encode(challenge) };
      const sig = req.headers['payment-signature'];
      if (!sig) {
        return sendJson(res, 402, {
          ok: false,
          error: 'Payment required: ' + PRICE_USDT + ' USDT per call on BSC (x402)',
          payTo: PAY_TO,
        }, headers);
      }
      const settled = await x402.verifyAndSettle(sig, required);
      if (!settled.ok) {
        return sendJson(res, 402, { ok: false, error: 'Payment rejected: ' + settled.error }, headers);
      }
      paidHeaders = { 'PAYMENT-RESPONSE': settled.paymentResponse };
      paymentReceipt = { payer: settled.payer, transaction: settled.transaction };
    }

    try {
      const result = await normalizeAddress(address);
      return sendJson(res, 200, { ok: true, input: address, result, payment: paymentReceipt }, paidHeaders);
    } catch (err) {
      return sendJson(res, 500, { ok: false, error: 'internal error: ' + err.message });
    }
  }

  return sendJson(res, 404, { ok: false, error: 'not found' });
});

server.listen(PORT, () => {
  console.log('Thai Address Normalizer API listening on port ' + PORT + ' (paymentMode=' + PAYMENT_MODE + ')');
});