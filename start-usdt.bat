@echo off
REM เปิดเครื่องแปลงที่อยู่ไทย โหมดรับ USDT อัตโนมัติ (x402 / BNB Smart Chain)
REM ที่อยู่รับเงินด้านล่างเป็น public wallet address ไม่ใช่รหัสผ่าน
set PAYMENT_MODE=x402
set PAY_TO=0x0c5a40f61f97b1230f4b87f13f13c2c4e1cca535
set PRICE_USDT=0.02
set PORT=3000
node server.js
pause
