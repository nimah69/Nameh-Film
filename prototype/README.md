# نمونه موتور انیمیشن موبایل Nameh Film

نسخه ۰.۴ با شخصیت انسانی کارتونی، HTML/CSS/JavaScript خالص و SVG مستقل.

## اجرا در Termux
```sh
cd Nameh-Film
git pull --ff-only origin docs/animation-pipeline-upgrade
cd prototype
python -m http.server 8081 --bind 127.0.0.1
```
در Chrome باز کنید: `http://127.0.0.1:8081/` . ترمینال باید باز بماند. اجرای مستقیم با `file://` پشتیبانی نمی‌شود.

## دارایی و حرکت
- `story.json`: تایم‌لاین و ارجاع به شخصیت انسانی.
- `assets/characters/construction-worker/character.json`: مانیفست و pivot مفصل‌ها.
- `character.svg`: سر، تنه، بازوها، ساعد و پاهای مستقل.
- حرکت‌های idle، walk، hammer و react روی ریگ انسانی اجرا می‌شوند.
- دارایی فیل نمونه قبلی حذف شده است.

## محدودیت‌ها
ریگ دوبعدی نمونه است؛ IK، mesh deformation، ویرایشگر ریگ، تماس دقیق دست با ابزار، صدا و خروجی MP4 هنوز وجود ندارند.

## آزمون
```sh
node --test prototype/tests/engine.test.js
```
