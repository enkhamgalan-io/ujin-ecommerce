# 🎄 Шинэ жилийн гар урлалын дэлгүүр

## Ажиллуулах
```bash
cp .env.example .env   # ADMIN_KEY-ээ солино; локал дээр HOST-ийг хоосон үлдээж болно
npm start              # http://localhost:3000
npm test
```
Node.js 18+ хэрэгтэй, нэмэлт сан суулгах шаардлагагүй.

## Админ
`/admin.html` руу ороод `ADMIN_KEY` нууц үгээ оруулна (тохируулаагүй бол `shine-jil` — интернэтэд гаргахаасаа өмнө заавал солино).

- **Хянах самбар** — захиалгын тоо, борлуулалт (цуцалснаас бусад), дундаж захиалга, сүүлийн 14 хоногийн график, их зарагдсан бараа.
- **Захиалга** — төлвөөр шүүх, хайх, төлөв солих: Шинэ → Баталгаажсан → Хүргэлтэнд → Хүргэгдсэн (эсвэл Цуцалсан).
- **Бүтээгдэхүүн** — нэмэх, засах, устгах, дэлгүүрт харуулах/нуух, зураг оруулах (утасны зургийг автоматаар багасгана).
- **Зураг, үлдэгдэл** — бүтээгдэхүүн бүрт 8 хүртэл зураг (эхнийх нь гол зураг). Үлдэгдэл оруулбал дэлгүүрт "Сүүлийн N ширхэг" / "Дууссан" гэж харагдана, захиалга өгөхөд хасагдаж, цуцлахад буцаж нэмэгдэнэ. Хоосон орхивол тоолохгүй.
- **Сэтгэгдэл** — хэрэглэгчид бүтээгдэхүүний дэлгэрэнгүй цонхноос бичнэ; админ "Зөвшөөрөх" дарсны дараа л дэлгүүрт харагдана. Нэг IP-ээс 10 минутад 3 хүртэл.
- **Үзүүлэлт** — өндөр, өргөн (см), жин (г), хийсэн хугацаа, мөн "Материал: эсгий" гэх мэт 10 хүртэл нэмэлт мөр. Дэлгүүрийн дэлгэрэнгүй цонхонд харагдана.
- **Төрөл** — бүтээгдэхүүний хэсгийн дээр: төрөл нэмэх, нэр солих, устгах (бүтээгдэхүүнтэй төрлийг устгахгүй). Төрөл бүр "3D гацуур", "3D хэлхээ" эсвэл "Зургаар" харагдана; энэ нь төрлийг үүсгэхэд тогтоно. Дэлгүүрт төрлөөр шүүх товчнууд гарна.

Өгөгдөл: `orders.json`, `products.json` (анх асаахад `public/shop.js`-ийн жагсаалтаас үүснэ), `categories.json`, `comments.json`, зургууд `public/uploads/`. Эдгээрийг git-д оруулдаггүй тул тогтмол нөөцлөөрэй.

## Бүтээгдэхүүний 3D тохиргоо
Бүтээгдэхүүнийг админаас удирдана. `public/shop.js` доторх `PRODUCTS` нь зөвхөн анхны жагсаалт. 3D дүрсийг нарийн тохируулах бол `products.json` дахь `model`-ийг засна:

- `model` — 3D дүрс (`type: 'tree'` эсвэл `'wreath'`, `snow` 0–1, `star`, `bell`, `colors`, `lights`). Картын зураг ч үүнээс автоматаар зурагдана.
- `img: 'img/photo.jpg'` — жинхэнэ зураг байвал `public/img/` хавтаст хийгээд заана. 3D зургийн оронд гарна.
- `glb: 'models/scan.glb'` — бүтээгдэхүүнээ утсаар 3D скан хийвэл (Polycam, Luma AI, Reality Composer гэх мэт апп, `.glb` хэлбэрээр экспорт) `public/models/` хавтаст хийгээд заана. "3D" товч дарахад жинхэнэ скан нь харагдана.

3D хэсэг нь three.js-ийг интернэтээс (jsdelivr) ачаална. Интернэтгүй эсвэл хуучин хөтөч дээр энгийн зургаар ажиллана.

Хүргэлт: 7,000₮, бараа 50,000₮ ба түүнээс дээш бол үнэгүй (`shop.js`).

## Сервер дээр байршуулах (Ubuntu, nginx, systemd)
Файлууд: `deploy/ujin-ecommerce.service`, `deploy/nginx-ujin-ecommerce.conf`.

```bash
cd /opt/ujin-ecommerce && node test.js
useradd --system --no-create-home --shell /usr/sbin/nologin ujin
chown -R ujin:ujin /opt/ujin-ecommerce
cp .env.example .env && nano .env      # ADMIN_KEY-ээ солино
chown ujin:ujin .env && chmod 600 .env

cp deploy/ujin-ecommerce.service /etc/systemd/system/
systemctl daemon-reload && systemctl enable --now ujin-ecommerce

cp deploy/nginx-ujin-ecommerce.conf /etc/nginx/sites-available/ujin-ecommerce   # server_name-ээ засна
ln -s /etc/nginx/sites-available/ujin-ecommerce /etc/nginx/sites-enabled/
nginx -t && systemctl reload nginx
certbot --nginx -d example.mn -d www.example.mn   # HTTPS
```

Шинэчлэх: `cd /opt/ujin-ecommerce && sudo -u ujin git pull && systemctl restart ujin-ecommerce`

## Telegram мэдэгдэл (шинэ захиалга)
1. Telegram дээр **@BotFather** руу `/newbot` гэж бичээд бот үүсгэнэ, өгсөн токенийг `.env`-ийн `TELEGRAM_BOT_TOKEN`-д хийнэ.
2. Шинэ ботоо Telegram дээр нээгээд **Start** дарна (мэдэгдэл авах хүн бүр).
3. `npm run telegram:chats` — chat id-нуудыг харуулна. Тэдгээрийг `TELEGRAM_CHAT_IDS=111,222` гэж `.env`-д хийнэ.
4. `SITE_URL=https://таны-домэйн.mn` (мэдэгдэл дэх админ холбоосонд).
5. `npm run telegram:test` — туршилтын мессеж илгээнэ. Дараа нь серверээ дахин асаана: `systemctl restart ujin-ecommerce`.

Telegram ажиллахгүй байсан ч захиалга хадгалагдана; алдаа нь `journalctl -u ujin-ecommerce`-д харагдана.

## QPay төлбөр
Захиалга бүрт QPay нэхэмжлэх үүсч, хэрэглэгчид QR код болон банкны аппын товчнууд харагдана. Төлбөр орж ирмэгц захиалга "Төлсөн" болж, Telegram-д мэдэгдэл ирнэ.

1. `.env`-д QPay developer pack-ийн утгуудыг хийнэ:
   ```ini
   QPAY_API_KEY=...
   QPAY_WEBHOOK_SECRET=whsec_...
   SITE_URL=https://таны-домэйн.mn
   ```
   `SITE_URL` нь интернэтээс хандах боломжтой **https** хаяг байх ёстой: QPay `SITE_URL/api/qpay/webhook` руу мэдэгдэл илгээнэ.
2. `systemctl restart ujin-ecommerce`.

Webhook ирэхэд сервер нууц түлхүүрийг шалгаад, QPay-ээс төлбөрийг дахин шалгаж баталгаажуулна (зөвхөн webhook-д итгэдэггүй). Админ дээр захиалга бүрийн төлбөрийн төлөв, "Төлбөр шалгах" товч бий. Төлөөгүй захиалгыг цуцлахад QPay нэхэмжлэх нь мөн цуцлагдана. QPay тохируулаагүй эсвэл ажиллахгүй бол захиалга хадгалагдаж, хэрэглэгчид "бид холбогдоно" гэж харагдана.

