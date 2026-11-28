# 👑 RAJU DHABA
✨ Tasty Food, Happy Mood · ⚡ CREATED BY ZX OM FF

Restaurant ordering website: Flask + SQLite, table numbers, cart, WhatsApp ordering, ratings, themes, English/Hindi/Bengali.

## Run locally
```
pip install -r requirements.txt
python app.py
```
Open http://localhost:5000

## QR-only dine-in ordering
Orders are unlocked only after a valid table QR code is scanned. Direct website visits can view the menu but cannot add items or submit orders. The table selector is hidden from customers; the table number comes from the QR code.

1. Deploy the website on its final HTTPS domain.
2. Open `/admin`, sign in, and choose **Table QR**.
3. Generate/download the QR PNG for each table and print/place it on that table.
4. Keep the QR codes private to the restaurant. If a QR photo/link is shared outside, it can still be opened remotely; static QR codes cannot prove physical presence. For stronger inside-only control, use rotating QR codes or staff confirmation.

## Configuration (environment variables)
| Variable | Purpose | Default |
|---|---|---|
| PORT | Server port | 5000 |
| WHATSAPP_NUMBER | Digits with country code | 919239481907 |
| MAP_URL | Your Google Maps link (open the place in Google Maps > Share > Copy link) | empty |
| MAP_ADDRESS | Used only if MAP_URL is empty | empty |
| TABLE_COUNT | Number of tables | 20 |
| ADMIN_PASSWORD | Owner panel password (if not set, one is generated and printed when the server starts, also saved in data/admin_password.txt) | generated |
| SECRET_KEY | Session key (optional) | generated |
| DATA_DIR | Where settings, menu, reviews and backups are saved | ./data |
| DB_PATH | SQLite file for reviews | data/reviews.db |

The MAP button shows a notice until MAP_URL (or MAP_ADDRESS) is set. No address is invented.

## Owner Panel (/admin)
Open `https://your-site/admin` and log in with ADMIN_PASSWORD. From there the owner can:
- generate and download a unique QR code for every table
- change WhatsApp number, Google Maps link, address and table count
- add, edit and delete food items, change prices, descriptions, Veg/Non-Veg and upload food photos
- upload the restaurant logo
- upload a new full `index.html` (the old version is backed up automatically, and any version can be restored)
- delete spam reviews

Set your own ADMIN_PASSWORD on the host. Edits are saved in the `data/` folder and `images/`, so on Render/Railway attach a persistent disk (or set DATA_DIR to it), otherwise changes are lost on redeploy.
A new HTML version should load `/api/menu` and `/api/config` like the current page, so the panel keeps controlling prices, photos, phone and map.

## Menu & prices
Default menu is `menu.json` (first run copies it to `data/menu.json`). Prices are SAMPLE values: set your own in the Owner Panel.

## Images
The included images are generated placeholder illustrations, NOT real photographs. Replace each file in `images/` with your own real photo using the SAME file name (e.g. `paneer-tikka.jpg`), or edit the `image` path in `menu.json`.

## Hosting
- **Render / Railway:** connect the repo, Build: `pip install -r requirements.txt`, Start: `python app.py`. Set the env variables above. Note: free tiers may reset `reviews.db` on redeploy; attach a persistent disk and set DB_PATH to it to keep reviews.
- **VPS:** `pip install -r requirements.txt`, then `PORT=8000 python app.py` (use systemd and nginx for production, or `pip install gunicorn` and `gunicorn app:app`).

## Reviews
Stored in SQLite via `/api/reviews`. Nothing is shown until real customers submit ratings.
