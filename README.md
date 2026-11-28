# 👑 Restaurant Ordering Platform (Raju Dhaba Premium)

Flask + SQLite. QR-only table ordering, WhatsApp order message, live order dashboard, menu / QR / brand management.
Design: ZX OM FF.

## Run

**PC / Linux / Mac**
```
pip install -r requirements.txt
python app.py
```
Customer site: http://localhost:5000  ·  Admin: http://localhost:5000/admin  (username `admin`)

**Android Termux**
```
pkg update && pkg upgrade -y
pkg install python libjpeg-turbo libpng freetype zlib -y
cd ~/RAJU_DHABA_PREMIUM
pip install -r requirements.txt      # if Pillow fails: pkg install python-pillow, then: pip install flask "qrcode"
python app.py
```
Find the phone's IP with `ifconfig` (wlan0); other devices on the same Wi-Fi open `http://PHONE_IP:5000`.
Production: `pip install waitress && waitress-serve --port=5000 app:app`.

## Project layout
```
app.py            backend (routes, database, uploads)
templates/        index.html (customer), admin.html (owner)   <- brand is injected here by the server
static/           css/ js/ icons/
images/           logo + food photos (+ logo_backups/ = automatic copies of replaced logos)
data/             reviews.db (database), menu.json, settings.json, backups/
requirements.txt
legacy_backup/    your earlier files, untouched
```

## Brand Settings (Admin → 🏷️ Brand Settings)
Change **Brand Name, Tagline, Hero Title, Footer Brand Name, WhatsApp Message Brand Name** and the **Logo**, then press **Save Settings**.
* Hero title, footer name and WhatsApp name are optional: when empty they follow the Brand Name.
* One save updates everything: header, homepage hero, menu page, cart, order confirmation, receipt, footer, browser tab title, loader, favicon, admin panel and the WhatsApp order message. The old name is not written in any template.
* **Logo**: choose a JPG/PNG/WEBP (max 5 MB, 64–4000 px). You see a preview *before* saving. The server checks the real file signature and decodes the image. The old logo file is kept, a copy goes to `images/logo_backups/`, and **↩ Restore previous** swaps it back.

## Admin login
`/admin`, username `admin`, your existing password still works (stored hashed in the database).
If it is shorter than 8 characters the dashboard shows a reminder; change it in Restaurant Settings → Change admin password.
Protections: hashed password, CSRF token on every change, login rate-limit, parameterised SQL, upload validation.
`data/admin_password.txt` is an old plaintext file from an earlier version. The app no longer needs it — delete it once you have noted your password.

## WhatsApp ordering
Confirm Order saves the order, then opens WhatsApp for **+91 92394 81907** (stored as `919239481907`) with table number, order ID, each item, quantity, price, total and the brand name chosen in Brand Settings. (Restaurant Settings still lets you edit this number; leave it as is to keep orders going to the same WhatsApp.)

## QR codes
Admin → Table QR Codes → ⬇ PNG or 🖨️ Print all. Open the admin on the address customers will use (or set `PUBLIC_URL=https://yourdomain.com`). 🔄 Refresh makes a new token and kills the old QR.

## Database safety
* `data/reviews.db` is never deleted or recreated. Orders, order items, reviews, menu, tables and QR tokens are kept.
* The brand upgrade only **adds settings rows** (no table or column changes). Before it runs for the first time the app makes a consistent backup: `data/backups/reviews-pre-brand-migration-<date>.db`.
* `data/backups/reviews-ORIGINAL-as-uploaded.db` is the exact database you uploaded.
* One leftover placeholder was corrected on first start: the stored restaurant name was `Premium Restaurant`; it becomes `RAJU DHABA` (change it any time in Brand Settings).

## Images
Your images had names starting with `.trashed-<number>-` (Android trash). The newest copy of each was restored to its real name (`images/naan.jpg`, `images/logo.png`, …). All 104 original trashed files are kept in `data/backups/original_trashed_images/`. Hidden (dot) files are never served. If a food photo is missing, the site shows `images/other-food-images.jpg`.

## Environment variables
PORT (5000) · ADMIN_PASSWORD (first run only) · SECRET_KEY · PUBLIC_URL · HTTPS_ONLY=1 · DATA_DIR · DB_PATH · TABLE_COUNT (first run only)
