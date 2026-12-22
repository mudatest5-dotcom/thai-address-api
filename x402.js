'use strict';

// x402 v2: รับ USDT (Binance-Peg บน BSC) ต่อ 1 การเรียก API
// อ้างอิงสเปกจริง: docs.payai.network/x402/reference.md + supported-networks.md
const USDT_BSC = '0x55d398326f99059fF775485246999027B3197955'; // 18 decimals, Permit2
const NETWORK = 'eip155:56';
const FACILITATOR = process.env.FACILITATOR_URL || 'https://facilitator.payai.network';
const MAX_TIMEOUT = 60; // discovery bots timeout on long windows (agentic.market thread advice)

function usdtToAtomic(decimal) {
  const s = String(decimal || '0.005').trim();
  if (!/^\d+(\.\d{1,18})?$/.test(s)) throw new Error('PRICE_USDT must be a positive decimal (max 18 digits)');
  const [intPart, fracPart = ''] = s.split('.');
  const atomic = BigInt(intPart + fracPart.padEnd(18, '0'));
  if (atomic <= 0n) throw new Error('PRICE_USDT must be > 0');
  return atomic.toString();
}

function paymentRequirements(payTo, priceUsdt, resourceUrl) {
  return {
    scheme: 'exact',
    network: NETWORK,
    amount: usdtToAtomic(priceUsdt),
    asset: USDT_BSC,
    payTo,
    maxTimeoutSeconds: MAX_TIMEOUT,
    extra: { assetTransferMethod: 'permit2' },
  };
}

// คำประกาศให้ PayAI Bazaar ดัชนีเราอัตโนมัติ (AI agent ค้นหาเจอผ่าน /discovery/search)
const BAZAAR_DECLARATION = {
  info: {
    input: {
      type: 'http',
      method: 'POST',
      bodyType: 'json',
      body: {
        type: 'object',
        required: ['address'],
        properties: {
          address: {
            type: 'string',
            description: 'Raw Thai address text (messy or formatted), Thai or mixed',
            example: '99/1 หมู่ 3 ต.บางพลีใหญ่ อ.บางพลี จ.สมุทรปราการ 10540',
          },
        },
      },
    },
    output: {
      type: 'json',
      example: {
        ok: true,
        result: {
          house: '99/1',
          moo: '3',
          soi: null,
          road: null,
          subdistrict: 'บางพลีใหญ่',
          district: 'บางพลี',
          province: 'สมุทรปราการ',
          postcode: '10540',
          full: 'เลขที่ 99/1 หมู่ 3 ตำบล บางพลีใหญ่ อำเภอ บางพลี จังหวัดสมุทรปราการ 10540',
          confidence: 0.75,
          missing: [],
          engine: 'rules',
        },
      },
    },
  },
  schema: {
    type: 'object',
    properties: {
      address: { type: 'string', description: 'Raw Thai address text' },
    },
    required: ['address'],
  },
};

function paymentRequiredResponse(payTo, priceUsdt, resourceUrl) {
  return {
    x402Version: 2,
    error: 'PAYMENT-SIGNATURE header is required',
    resource: {
      url: resourceUrl,
      description: 'Thai Address Normalizer (JSON)',
      mimeType: 'application/json',
      serviceName: 'Thai Address Normalizer',
      tags: ['thai', 'address', 'normalizer', 'postal', 'Thai address', 'ที่อยู่ไทย'],
    },
    accepts: [paymentRequirements(payTo, priceUsdt, resourceUrl)],
    extensions: { bazaar: BAZAAR_DECLARATION },
  };
}

function b64encode(obj) {
  return Buffer.from(JSON.stringify(obj), 'utf8').toString('base64');
}

function b64decode(str) {
  return JSON.parse(Buffer.from(String(str), 'base64').toString('utf8'));
}

// ตรวจว่าฝั่งจ่ายเลือกตรงกับราคา/สกุล/ปลายทางที่เราประกาศ (กันจ่ายน้อยหรือส่งไปกระเป๋าอื่น)
function checkAccepted(payload, required) {
  const a = payload && payload.accepted;
  if (!a || payload.x402Version !== 2) return 'invalid_x402_version_or_payload';
  if (a.scheme !== required.scheme) return 'invalid_scheme';
  if (a.network !== required.network) return 'invalid_network';
  if (String(a.asset).toLowerCase() !== required.asset.toLowerCase()) return 'invalid_asset';
  if (String(a.payTo).toLowerCase() !== required.payTo.toLowerCase()) return 'invalid_exact_evm_payload_recipient_mismatch';
  if (BigInt(a.amount || '0') < BigInt(required.amount)) return 'invalid_exact_evm_payload_authorization_value';
  const p = payload.payload;
  if (!p || !p.signature) return 'invalid_payload';
  // USDT บน BSC ใช้ Permit2: กันจ่ายสกุล/ปลายทาง/จำนวนไม่ตรงก่อนไป facilitator
  const auth = p.permit2Authorization;
  if (!auth || !auth.permitted) return 'invalid_exact_evm_permit2_authorization';
  if (String(auth.permitted.token || '').toLowerCase() !== required.asset.toLowerCase()) return 'invalid_asset';
  if (BigInt(auth.permitted.amount || '0') < BigInt(required.amount)) return 'invalid_exact_evm_payload_authorization_value';
  if (String(auth.witness && auth.witness.to || '').toLowerCase() !== required.payTo.toLowerCase()) return 'invalid_exact_evm_payload_recipient_mismatch';
  return null;
}

async function facilitatorCall(path, body) {
  const res = await fetch(FACILITATOR + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(Object.assign({ x402Version: 2 }, body)),
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

// คืน { ok, paymentResponse?, error?, payer?, transaction? }
async function verifyAndSettle(signatureHeader, required) {
  let payload;
  try {
    payload = b64decode(signatureHeader);
  } catch (e) {
    return { ok: false, error: 'invalid_payload' };
  }
  const localErr = checkAccepted(payload, required);
  if (localErr) return { ok: false, error: localErr };

  const body = { paymentPayload: payload, paymentRequirements: required };
  const v = await facilitatorCall('/verify', body);
  if (!v.data || !v.data.isValid) {
    return { ok: false, error: (v.data && v.data.invalidReason) || 'verify_failed' };
  }
  const s = await facilitatorCall('/settle', body);
  if (!s.data || !s.data.success) {
    return { ok: false, error: (s.data && s.data.errorReason) || 'settle_failed' };
  }
  const settled = {
    success: true,
    transaction: s.data.transaction,
    network: s.data.network || NETWORK,
    payer: s.data.payer || v.data.payer,
  };
  return { ok: true, paymentResponse: b64encode(settled), payer: settled.payer, transaction: settled.transaction };
}

module.exports = {
  USDT_BSC,
  NETWORK,
  FACILITATOR,
  usdtToAtomic,
  paymentRequirements,
  paymentRequiredResponse,
  b64encode,
  b64decode,
  verifyAndSettle,
};