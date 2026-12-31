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

## ساخت ویدئوی MP4
برای رندر فریم‌به‌فریم به MP4 (بدون صدا):

```sh
python -m pip install -r requirements-render.txt
python -m playwright install chromium
python prototype/render_video.py --output dist/nameh-film.mp4
```

خروجی با وضوح 1080×1920 و نرخ فریم تعریف‌شده در `story.json` ساخته می‌شود. در GitHub Actions نیز با push به شاخه توسعه، فایل MP4 به‌صورت artifact تولید می‌شود.

## محدودیت‌ها
ریگ دوبعدی نمونه است؛ IK، mesh deformation، ویرایشگر ریگ، تماس دقیق دست با ابزار و ترکیب صدا هنوز وجود ندارند. خروجی MP4 فعلاً بی‌صدا است.

## آزمون
```sh
node --test prototype/tests/engine.test.js
```
