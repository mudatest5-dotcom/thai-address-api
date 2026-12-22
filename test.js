'use strict';

// ทดสอบ normalizer ด้วยที่อยู่รกๆ ที่พบบ่อย
const { normalizeRules } = require('./normalizer.js');

const cases = [
  '123/45 ซอยสุขุมวิท 21 ถ.สุขุมวิท แขวงคลองเตยเหนือ เขตวัฒนา กรุงเทพฯ 10110',
  '99/1 หมู่ 3 ต.บางพลีใหญ่ อ.บางพลี จ.สมุทรปราการ 10540',
  '88/2 ซ.ลาดพร้าว 71 ถนนลาดพร้าว แขวงลาดพร้าวเหนือ เขตวัฒนา 10110',
  'ม.5 ต.ในเมือง อ.เมือง น่าน 55000',
  '55/9 หมู่ 9 ถ.พระราม 2 คำหวาย อ.เมือง จ.สมุทรสงคราม 75000',
  'Bangkok 39/3 Sukhumvit Soi 21 Klongtoey Nua Watthana 10110',
];

let pass = 0;
for (const input of cases) {
  const r = normalizeRules(input);
  console.log('INPUT :', input);
  console.log('OUTPUT:', JSON.stringify(r, null, 2));
  console.log('-'.repeat(60));
  pass++;
}
console.log('done, ' + pass + ' cases');