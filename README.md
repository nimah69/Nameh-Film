# ویدئو ساز — بسته انتقال به Claude Projects + GitHub

این مخزن شامل فایل‌های مرجع پروژه و خروجی HTML فعلی است. ساختار موجود حفظ شده و فایل‌های راه‌اندازی Claude در شاخه‌ی جداگانه افزوده شده‌اند.

## محتویات
- `MASTER-PROMPT.md` — نسخه اصلی ۳.۱؛ مرجع قواعد پروژه.
- `CLAUDE-PROJECT-INSTRUCTIONS.md` — دستورالعمل مخصوص Claude Project.
- `FIRST-MESSAGE-FOR-CLAUDE.txt` — پیام آغازین برای بررسی اولیه.
- `index.html` — فایل HTML موجود در مخزن؛ بدون تغییر در این commit.

## اتصال Claude Project
1. در Claude، اتصال GitHub را از بخش **Customize > Connectors** فعال و مجوز دسترسی به مخزن `nimah69/Nameh-Film` را صادر کن.
2. یک Project با نام «ویدئو ساز | Video Studio» بساز.
3. متن کامل `CLAUDE-PROJECT-INSTRUCTIONS.md` را در Project Instructions قرار بده.
4. در Project Knowledge، مخزن `nimah69/Nameh-Film` را انتخاب و فایل‌های `MASTER-PROMPT.md`، `CLAUDE-PROJECT-INSTRUCTIONS.md` و `README.md` را اضافه کن.
5. پس از هر تغییر در GitHub، گزینه Sync را در Project اجرا کن تا نسخه‌ی تازه خوانده شود.
6. پیام موجود در `FIRST-MESSAGE-FOR-CLAUDE.txt` را در نخستین گفت‌وگو ارسال کن.

## نکته‌ی همگام‌سازی
اتصال GitHub در Claude Projects برای همگام‌سازی محتوای مخزن به Project Knowledge است. آن را همگام‌سازی دوطرفه یا مجوز commit/push خودکار فرض نکن. برای ثبت تغییرات تولیدشده توسط Claude، فایل یا patch را بازبینی و در GitHub اعمال کن؛ سپس Project را Sync کن.

## نسخه‌بندی و نگهداری
- `main`: نسخه‌ی پایدار.
- `setup/claude-github-project`: شاخه‌ی آماده‌سازی این اتصال.
- برای توسعه‌های بعدی از شاخه‌ی جداگانه استفاده کن و قبل از ادغام، تغییرات را بازبینی کن.
- نسخه‌های HTML منتشرشده را در مسیرهای مشخص مانند `releases/v1.0.0/index.html` نگه دار؛ فایل‌های فعلی را بدون تأیید جایگزین نکن.

## منابع رسمی Anthropic
- Projects و Project Knowledge: https://support.claude.com/en/articles/9519177-how-can-i-create-and-manage-projects
- GitHub integration: https://support.claude.com/en/articles/10167454-use-the-github-integration

## وضعیت این commit
- فایل‌های مرجع و دستورالعمل در شاخه‌ی آماده‌سازی قرار می‌گیرند.
- فایل `index.html` موجود دست‌نخورده باقی می‌ماند.
- اتصال Claude و Sync هنوز از این محیط آزمایش نشده‌اند.
