"""RAJU DHABA - Premium Neon Restaurant Platform (Flask + SQLite). Created by ZX OM FF.

Strict QR-only ordering: an order is accepted only from a verified table session that was
created by scanning a table QR (server-side token check). Restaurant OPEN/CLOSED is enforced
on every order request. Admin: hashed password, CSRF, rate limiting, parameterised SQL.
"""
import io, json, os, re, secrets, shutil, sqlite3, threading, time
from datetime import datetime
from functools import wraps
from flask import Flask, abort, jsonify, request, send_from_directory, session, send_file, render_template
from werkzeug.security import generate_password_hash, check_password_hash
from werkzeug.utils import secure_filename

BASE = os.path.abspath(os.path.dirname(__file__))
DATA = os.environ.get("DATA_DIR", os.path.join(BASE, "data"))
DB_PATH = os.environ.get("DB_PATH", os.path.join(DATA, "reviews.db"))   # same file => old reviews preserved
IMAGES = os.path.join(BASE, "images")
BACKUPS = os.path.join(DATA, "backups")
LOGO_BACKUPS = os.path.join(IMAGES, "logo_backups")
WHATSAPP_NUMBER = "919239481907"          # +91 92394 81907 - restaurant WhatsApp order destination
FALLBACK_IMAGE = "images/other-food-images.jpg"
for d in (DATA, IMAGES, BACKUPS, LOGO_BACKUPS):
    os.makedirs(d, exist_ok=True)

CATEGORIES = [("starters", "Starters", "🍢"), ("veg", "Veg Main Course", "🥘"),
              ("nonveg", "Non-Veg Main Course", "🍗"), ("rice", "Rice & Biryani", "🍚"),
              ("breads", "Breads", "🫓"), ("drinks", "Drinks", "🥤"), ("desserts", "Desserts", "🍨")]
STATUSES = ["New Order", "Accepted", "Preparing", "Ready", "Served", "Cancelled"]
SESSION_HOURS = 4
DEFAULTS = {"name": "RAJU DHABA", "tagline": "Tasty Food, Happy Mood", "currency": "₹", "is_open": "1",
            "tables": "20", "logo": "images/logo.png", "theme_primary": "#00e5ff", "theme_accent": "#ffd54a",
            "theme_glow": "#d500f9", "phone": "", "address": "", "whatsapp": WHATSAPP_NUMBER, "map_url": "",
            # brand settings: an empty value means "use the Brand Name"
            "hero_title": "", "footer_name": "", "wa_brand": "", "logo_prev": ""}

# ---------------- app + security ----------------
def _secret_key():
    if os.environ.get("SECRET_KEY"):
        return os.environ["SECRET_KEY"]
    p = os.path.join(DATA, ".secret_key")
    if not os.path.exists(p):
        with open(p, "w") as f:
            f.write(secrets.token_urlsafe(48))
        try: os.chmod(p, 0o600)
        except OSError: pass
    return open(p).read().strip()

app = Flask(__name__, static_folder=os.path.join(BASE, "static"), static_url_path="/static",
            template_folder=os.path.join(BASE, "templates"))
app.secret_key = _secret_key()
app.config.update(SESSION_COOKIE_HTTPONLY=True, SESSION_COOKIE_SAMESITE="Lax",
                  SESSION_COOKIE_SECURE=os.environ.get("HTTPS_ONLY") == "1",
                  PERMANENT_SESSION_LIFETIME=SESSION_HOURS * 3600,
                  MAX_CONTENT_LENGTH=8 * 1024 * 1024, JSON_SORT_KEYS=False, SEND_FILE_MAX_AGE_DEFAULT=0)

@app.after_request
def headers(r):
    r.headers["X-Content-Type-Options"] = "nosniff"
    r.headers["X-Frame-Options"] = "DENY"
    r.headers["Referrer-Policy"] = "same-origin"
    if request.path.startswith("/static"):
        r.headers["Cache-Control"] = "no-cache"
    if request.path.startswith(("/api", "/admin/api")):
        r.headers["Cache-Control"] = "no-store"
    return r

_hits, _lock = {}, threading.Lock()
def limited(key, limit, window):
    """Sliding-window in-memory rate limiter. Returns True when the caller is over the limit."""
    now = time.time()
    with _lock:
        q = [t for t in _hits.get(key, []) if t > now - window]
        over = len(q) >= limit
        if not over: q.append(now)
        _hits[key] = q
    return over

def rate(name, limit, window):
    def deco(f):
        @wraps(f)
        def w(*a, **k):
            if limited(f"{name}:{request.remote_addr}", limit, window):
                return jsonify(error="Too many requests. Please wait a moment."), 429
            return f(*a, **k)
        return w
    return deco

def csrf_token():
    if "csrf" not in session:
        session["csrf"] = secrets.token_urlsafe(32)
    return session["csrf"]

@app.before_request
def csrf_guard():
    if request.method in ("POST", "PUT", "PATCH", "DELETE") and request.path.startswith(("/api", "/admin/api")):
        sent = request.headers.get("X-CSRF-Token", "")
        if not sent or not secrets.compare_digest(sent, session.get("csrf", "")):
            return jsonify(error="Security check failed. Please refresh the page."), 403

# ---------------- database ----------------
def db():
    c = sqlite3.connect(DB_PATH, timeout=15)
    c.row_factory = sqlite3.Row
    c.execute("PRAGMA foreign_keys=ON")
    return c

SCHEMA = """
CREATE TABLE IF NOT EXISTS reviews(id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, rating INTEGER NOT NULL,
  comment TEXT, created TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS admin_users(id INTEGER PRIMARY KEY, username TEXT UNIQUE NOT NULL, password_hash TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS categories(slug TEXT PRIMARY KEY, name TEXT NOT NULL, icon TEXT, sort INTEGER);
CREATE TABLE IF NOT EXISTS food_items(id INTEGER PRIMARY KEY AUTOINCREMENT, cat TEXT NOT NULL REFERENCES categories(slug),
  name TEXT NOT NULL, description TEXT DEFAULT '', price REAL NOT NULL CHECK(price>=0), veg INTEGER DEFAULT 1,
  image TEXT DEFAULT 'images/other-food-images.jpg', enabled INTEGER DEFAULT 1, popular INTEGER DEFAULT 0, sort INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS tables_(number INTEGER PRIMARY KEY, active INTEGER DEFAULT 1);
CREATE TABLE IF NOT EXISTS qr_tokens(table_no INTEGER PRIMARY KEY REFERENCES tables_(number) ON DELETE CASCADE,
  token TEXT NOT NULL, updated TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS table_sessions(id TEXT PRIMARY KEY, table_no INTEGER NOT NULL, token TEXT NOT NULL,
  created REAL NOT NULL, expires REAL NOT NULL);
CREATE TABLE IF NOT EXISTS orders(id INTEGER PRIMARY KEY AUTOINCREMENT, table_no INTEGER NOT NULL, session_id TEXT,
  status TEXT NOT NULL DEFAULT 'New Order', total REAL NOT NULL, note TEXT DEFAULT '', created TEXT NOT NULL DEFAULT (datetime('now','localtime')));
CREATE TABLE IF NOT EXISTS order_items(id INTEGER PRIMARY KEY AUTOINCREMENT, order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  item_id INTEGER, name TEXT NOT NULL, price REAL NOT NULL, qty INTEGER NOT NULL,
  image TEXT NOT NULL DEFAULT 'images/other-food-images.jpg');
"""

def get_setting(c, key):
    r = c.execute("SELECT value FROM settings WHERE key=?", (key,)).fetchone()
    return r["value"] if r else DEFAULTS.get(key, "")

def all_settings(c):
    s = dict(DEFAULTS)
    s.update({r["key"]: r["value"] for r in c.execute("SELECT key,value FROM settings")})
    return s

def set_setting(c, key, value):
    c.execute("INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", (key, str(value)))

def sync_tables(c, n):
    n = max(1, min(200, int(n)))
    for i in range(1, n + 1):
        c.execute("INSERT OR IGNORE INTO tables_(number,active) VALUES(?,1)", (i,))
        c.execute("UPDATE tables_ SET active=1 WHERE number=?", (i,))
    c.execute("UPDATE tables_ SET active=0 WHERE number>?", (n,))
    for r in c.execute("SELECT number FROM tables_ WHERE number NOT IN (SELECT table_no FROM qr_tokens)").fetchall():
        c.execute("INSERT INTO qr_tokens(table_no,token) VALUES(?,?)", (r["number"], secrets.token_urlsafe(24)))

def backup_db(tag):
    """Consistent copy of the live database (SQLite online-backup API) into data/backups/."""
    if not os.path.exists(DB_PATH): return None
    dest = os.path.join(BACKUPS, "reviews-%s-%s.db" % (tag, datetime.now().strftime("%Y%m%d-%H%M%S")))
    src = sqlite3.connect(DB_PATH, timeout=15)
    try:
        out = sqlite3.connect(dest)
        try: src.backup(out)
        finally: out.close()
    finally: src.close()
    return dest

def migrate_brand_v2():
    """Backward-compatible: only adds settings rows (no table/column changes, nothing deleted).
    A database backup is taken first, once."""
    with db() as c:
        has_tables = c.execute("SELECT 1 FROM sqlite_master WHERE type='table' LIMIT 1").fetchone()
        has_settings = c.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='settings'").fetchone()
        if has_settings and c.execute("SELECT 1 FROM settings WHERE key='brand_v2'").fetchone(): return
    if has_tables: backup_db("pre-brand-migration")     # never touch data without a backup first
    with db() as c:
        c.execute("CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT NOT NULL)")
        row = c.execute("SELECT value FROM settings WHERE key='name'").fetchone()
        if row and row["value"].strip() in ("", "Premium Restaurant"):   # leftover placeholder, never a name the owner chose
            set_setting(c, "name", DEFAULTS["name"])
        if c.execute("SELECT 1 FROM settings LIMIT 1").fetchone():
            for k in ("hero_title", "footer_name", "wa_brand", "logo_prev"):
                c.execute("INSERT OR IGNORE INTO settings(key,value) VALUES(?,?)", (k, ""))
            set_setting(c, "brand_v2", "done")

def init_db():
    migrate_brand_v2()
    with db() as c:
        c.executescript(SCHEMA)
        ocols = [r[1] for r in c.execute("PRAGMA table_info(orders)")]
        if "phone" not in ocols: c.execute("ALTER TABLE orders ADD COLUMN phone TEXT DEFAULT ''")
        if "cancel_reason" not in ocols: c.execute("ALTER TABLE orders ADD COLUMN cancel_reason TEXT DEFAULT ''")
        icols = [r[1] for r in c.execute("PRAGMA table_info(order_items)")]
        if "image" not in icols:
            c.execute("ALTER TABLE order_items ADD COLUMN image TEXT NOT NULL DEFAULT 'images/other-food-images.jpg'")
            c.execute("UPDATE order_items SET image=COALESCE((SELECT image FROM food_items WHERE food_items.id=order_items.item_id), 'images/other-food-images.jpg')")
        for i, (slug, name, icon) in enumerate(CATEGORIES):
            c.execute("INSERT INTO categories(slug,name,icon,sort) VALUES(?,?,?,?) ON CONFLICT(slug) DO UPDATE SET name=excluded.name,icon=excluded.icon,sort=excluded.sort", (slug, name, icon, i))
        # --- migrate legacy settings.json (keeps old QR tokens valid so printed QR codes still work) ---
        legacy = {}
        try:
            with open(os.path.join(DATA, "settings.json"), encoding="utf-8") as f: legacy = json.load(f)
        except (OSError, ValueError): pass
        if not c.execute("SELECT 1 FROM settings LIMIT 1").fetchone():
            m = {"whatsapp": legacy.get("whatsapp"), "map_url": legacy.get("mapUrl"), "address": legacy.get("mapAddress"),
                 "tables": legacy.get("tables"), "is_open": None if "is_open" not in legacy else int(bool(legacy["is_open"]))}
            for k, v in DEFAULTS.items():
                set_setting(c, k, m.get(k) if m.get(k) not in (None, "") else v)
            if os.environ.get("TABLE_COUNT"): set_setting(c, "tables", os.environ["TABLE_COUNT"])
        if not c.execute("SELECT 1 FROM settings WHERE key='brand_v2'").fetchone(): set_setting(c, "brand_v2", "done")
        n_tables = int(get_setting(c, "tables"))
        sync_tables(c, max(n_tables, 1))
        if legacy.get("table_tokens") and get_setting(c, "legacy_tokens") != "done":   # keep already-printed QR codes valid
            for no, tok in legacy["table_tokens"].items():
                if str(no).isdigit() and isinstance(tok, str) and len(tok) >= 24:
                    c.execute("UPDATE qr_tokens SET token=? WHERE table_no=?", (tok, int(no)))
            set_setting(c, "legacy_tokens", "done")
        # --- migrate menu.json (prices/descriptions/images untouched) ---
        if not c.execute("SELECT 1 FROM food_items LIMIT 1").fetchone():
            src = os.path.join(DATA, "menu.json")
            if not os.path.exists(src): src = os.path.join(BASE, "menu.json")
            items = []
            if os.path.exists(src):
                with open(src, encoding="utf-8") as f: items = json.load(f)["items"]
            popular = {"Butter Chicken", "Paneer Butter Masala", "Biryani", "Paneer Tikka", "Naan", "Sweet Lassi"}
            for i, it in enumerate(items):
                c.execute("INSERT INTO food_items(cat,name,description,price,veg,image,enabled,popular,sort) VALUES(?,?,?,?,?,?,1,?,?)",
                          (it["cat"], it["name"], it.get("desc", ""), it["price"], int(bool(it.get("veg"))), it.get("image", "images/other-food-images.jpg"), int(it["name"] in popular), i))
        # --- admin user: hashed password. Legacy plaintext file is migrated and removed. ---
        if not c.execute("SELECT 1 FROM admin_users").fetchone():
            pw, generated = os.environ.get("ADMIN_PASSWORD"), False
            legacy_pw = os.path.join(DATA, "admin_password.txt")
            if not pw and os.path.exists(legacy_pw):
                pw = open(legacy_pw).read().strip()
            if not pw:
                pw, generated = secrets.token_urlsafe(9), True
            c.execute("INSERT INTO admin_users(username,password_hash) VALUES('admin',?)", (generate_password_hash(pw),))
            if os.path.exists(legacy_pw): os.remove(legacy_pw)
            if generated:
                print(f"\n  FIRST RUN - ADMIN LOGIN  username: admin   password: {pw}\n  (shown once; it is stored only as a hash)\n")
            else:
                print("\n  Admin account created: username 'admin' with your existing/ADMIN_PASSWORD password (stored hashed).\n")

# ---------------- helpers ----------------
def num(v):
    return int(v) if float(v) == int(float(v)) else round(float(v), 2)

def food_row(r):
    return {"id": r["id"], "cat": r["cat"], "name": r["name"], "desc": r["description"], "price": num(r["price"]),
            "veg": bool(r["veg"]), "image": r["image"], "enabled": bool(r["enabled"]), "popular": bool(r["popular"])}

SAFE_IMG = re.compile(r"images/[A-Za-z0-9._-]+(/[A-Za-z0-9._-]+)?")

def logo_url(path):
    """URL of the current logo, cache-busted by file time. Falls back to the default logo, then the favicon."""
    path = str(path or "")
    for cand in (path, "images/logo.png"):
        if SAFE_IMG.fullmatch(cand) and ".." not in cand:
            fp = os.path.join(BASE, *cand.split("/"))
            if os.path.isfile(fp):
                return "/%s?v=%d" % (cand, int(os.path.getmtime(fp)))
    return "/static/icons/favicon.svg"

def brand_info(s):
    name = s["name"] or DEFAULTS["name"]
    return {"name": name, "tagline": s["tagline"], "hero_title": s.get("hero_title") or name,
            "footer_name": s.get("footer_name") or name, "wa_brand": s.get("wa_brand") or name,
            "logo": s["logo"], "logo_url": logo_url(s["logo"]),
            "slug": re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-") or "restaurant"}

def public_settings(c):
    return public_settings_from(all_settings(c))

def public_settings_from(s):
    b = brand_info(s)
    return {"name": b["name"], "tagline": b["tagline"], "hero_title": b["hero_title"], "footer_name": b["footer_name"],
            "wa_brand": b["wa_brand"], "currency": s["currency"], "is_open": s["is_open"] == "1",
            "logo": s["logo"], "logo_url": b["logo_url"], "whatsapp": (s["whatsapp"] or WHATSAPP_NUMBER),
            "theme": {"primary": s["theme_primary"], "accent": s["theme_accent"], "glow": s["theme_glow"]},
            "phone": s["phone"], "address": s["address"], "map_url": s["map_url"]}

@app.context_processor
def inject_brand():
    """Every template gets the live brand - nothing in the templates hardcodes the restaurant name."""
    try:
        with db() as c: return {"brand": brand_info(all_settings(c))}
    except sqlite3.Error:
        return {"brand": brand_info(dict(DEFAULTS))}

def valid_color(v):
    return bool(re.fullmatch(r"#[0-9a-fA-F]{6}", str(v)))

def current_table_session(c):
    """The ONLY source of a customer's table number: a server-side verified session."""
    sid = session.get("tsid")
    if not sid: return None
    r = c.execute("SELECT s.*, t.token AS cur FROM table_sessions s JOIN qr_tokens t ON t.table_no=s.table_no "
                  "JOIN tables_ ON tables_.number=s.table_no WHERE s.id=? AND tables_.active=1", (sid,)).fetchone()
    if not r or r["expires"] < time.time() or not secrets.compare_digest(r["token"], r["cur"]):
        return None   # expired, or the QR token was refreshed => session revoked
    return r

# ---------------- pages ----------------
@app.route("/")
def index():
    csrf_token()
    return render_template("index.html")

@app.route("/images/<path:name>")
def images(name):
    if any(part.startswith(".") for part in name.split("/")): abort(404)   # never serve hidden/.trashed files
    return send_from_directory(IMAGES, name)

# ---------------- public API ----------------
@app.route("/api/session")
def api_session():
    with db() as c:
        ts = current_table_session(c)
        return jsonify(csrf=csrf_token(), settings=public_settings(c), verified=bool(ts), table=ts["table_no"] if ts else None)

@app.route("/api/verify", methods=["POST"])
@rate("verify", 20, 60)
def api_verify():
    d = request.get_json(silent=True) or {}
    try: table_no = int(d.get("table"))
    except (TypeError, ValueError): table_no = 0
    token = str(d.get("qr") or "")[:200]
    with db() as c:
        row = c.execute("SELECT q.token FROM qr_tokens q JOIN tables_ t ON t.number=q.table_no WHERE q.table_no=? AND t.active=1", (table_no,)).fetchone()
        if not (row and token and secrets.compare_digest(token, row["token"])):
            session.pop("tsid", None)
            return jsonify(verified=False, error="Please scan the QR code placed on your restaurant table."), 403
        sid = secrets.token_urlsafe(24)
        now = time.time()
        c.execute("DELETE FROM table_sessions WHERE expires<?", (now,))
        c.execute("INSERT INTO table_sessions(id,table_no,token,created,expires) VALUES(?,?,?,?,?)", (sid, table_no, row["token"], now, now + SESSION_HOURS * 3600))
        session.permanent = True
        session["tsid"] = sid
        return jsonify(verified=True, table=table_no)

@app.route("/api/menu")
def api_menu():
    with db() as c:
        cats = [dict(slug=r["slug"], name=r["name"], icon=r["icon"]) for r in c.execute("SELECT * FROM categories ORDER BY sort")]
        items = [food_row(r) for r in c.execute("SELECT * FROM food_items WHERE enabled=1 ORDER BY sort,id")]
    return jsonify(categories=cats, items=items)

@app.route("/api/orders", methods=["POST"])
@rate("order", 10, 60)
def api_order():
    d = request.get_json(silent=True) or {}
    with db() as c:
        if get_setting(c, "is_open") != "1":                       # enforced server-side on EVERY order
            return jsonify(error="Restaurant Currently Closed", closed=True), 403
        ts = current_table_session(c)
        if not ts:
            return jsonify(error="Please scan the QR code placed on your restaurant table.", need_qr=True), 403
        lines = d.get("items")
        if not isinstance(lines, list) or not lines or len(lines) > 60:
            return jsonify(error="Your cart is empty."), 400
        merged = {}
        for ln in lines:
            try: iid, qty = int(ln["id"]), int(ln["qty"])
            except (KeyError, TypeError, ValueError): return jsonify(error="Invalid cart item."), 400
            if not 1 <= qty <= 50: return jsonify(error="Quantity must be between 1 and 50."), 400
            merged[iid] = merged.get(iid, 0) + qty
        rows, total = [], 0.0
        for iid, qty in merged.items():
            it = c.execute("SELECT * FROM food_items WHERE id=? AND enabled=1", (iid,)).fetchone()
            if not it: return jsonify(error="An item in your cart is no longer available."), 409
            rows.append((it, min(qty, 50))); total += it["price"] * qty      # price always from the database
        note = str(d.get("note") or "").strip()[:200]
        phone = "".join(ch for ch in str(d.get("phone") or "") if ch.isdigit())
        if phone and not 8 <= len(phone) <= 15: return jsonify(error="Enter a valid phone number or leave it empty."), 400
        if len(phone) == 10: phone = "91" + phone
        cur = c.execute("INSERT INTO orders(table_no,session_id,status,total,note,phone) VALUES(?,?,?,?,?,?)", (ts["table_no"], ts["id"], "New Order", total, note, phone))
        oid = cur.lastrowid
        c.executemany("INSERT INTO order_items(order_id,item_id,name,price,qty,image) VALUES(?,?,?,?,?,?)",
            [(oid, it["id"], it["name"], it["price"], q, it["image"] or "images/other-food-images.jpg") for it, q in rows])
        return jsonify(ok=True, order_id=oid, table=ts["table_no"], total=num(total)), 201

def order_json(c, r):
    its = c.execute("SELECT name,price,qty,image FROM order_items WHERE order_id=?", (r["id"],)).fetchall()
    return {"id": r["id"], "table": r["table_no"], "status": r["status"], "total": num(r["total"]), "time": r["created"], "note": r["note"], "phone": r["phone"] or "", "reason": r["cancel_reason"] or "",
             "items": [{"name": i["name"], "qty": i["qty"], "price": num(i["price"]),
                        "image": i["image"] or "images/other-food-images.jpg"} for i in its]}

@app.route("/api/orders/mine")
def api_my_orders():
    with db() as c:
        ts = current_table_session(c)
        if not ts: return jsonify(orders=[])
        rows = c.execute("SELECT * FROM orders WHERE session_id=? ORDER BY id DESC LIMIT 10", (ts["id"],)).fetchall()
        return jsonify(orders=[order_json(c, r) for r in rows])

@app.route("/api/reviews")
def api_reviews():
    with db() as c:
        rows = c.execute("SELECT name,rating,comment,created FROM reviews ORDER BY id DESC LIMIT 50").fetchall()
        s = c.execute("SELECT COUNT(*) n, AVG(rating) a FROM reviews").fetchone()
    return jsonify(count=s["n"], average=round(s["a"], 1) if s["n"] else None, reviews=[dict(r) for r in rows])

@app.route("/api/reviews", methods=["POST"])
@rate("review", 5, 300)
def api_post_review():
    d = request.get_json(silent=True) or {}
    try: rating = int(d.get("rating"))
    except (TypeError, ValueError): return jsonify(error="Rating must be 1 to 5"), 400
    if not 1 <= rating <= 5: return jsonify(error="Rating must be 1 to 5"), 400
    name = str(d.get("name") or "Guest").strip()[:40] or "Guest"
    with db() as c:
        c.execute("INSERT INTO reviews(name,rating,comment) VALUES(?,?,?)", (name, rating, str(d.get("comment") or "").strip()[:500]))
    return jsonify(ok=True), 201

# ---------------- admin ----------------
@app.route("/admin")
def admin_page():
    csrf_token()
    return render_template("admin.html")

def need_admin(f):
    @wraps(f)
    def w(*a, **k):
        if not session.get("admin"):
            return jsonify(error="Please log in"), 401
        return f(*a, **k)
    return w

@app.route("/admin/api/session")
def admin_session():
    return jsonify(csrf=csrf_token(), logged_in=bool(session.get("admin")), weak_password=bool(session.get("weak")))

@app.route("/admin/api/login", methods=["POST"])
def admin_login():
    ip = request.remote_addr or "?"
    if limited("login:" + ip, 8, 300):
        return jsonify(error="Too many login attempts. Wait 5 minutes."), 429
    d = request.get_json(silent=True) or {}
    with db() as c:
        u = c.execute("SELECT * FROM admin_users WHERE username=?", (str(d.get("username") or "admin").strip(),)).fetchone()
    if u and check_password_hash(u["password_hash"], str(d.get("password") or "")):
        session.clear(); session["admin"] = True; session["uid"] = u["id"]; session.permanent = True
        session["weak"] = len(str(d.get("password") or "")) < 8
        return jsonify(ok=True, csrf=csrf_token(), weak_password=session["weak"])
    return jsonify(error="Wrong username or password"), 401

@app.route("/admin/api/logout", methods=["POST"])
def admin_logout():
    session.clear()
    return jsonify(ok=True, csrf=csrf_token())

@app.route("/admin/api/password", methods=["POST"])
@need_admin
def admin_password():
    d = request.get_json(silent=True) or {}
    new = str(d.get("new") or "")
    if len(new) < 8: return jsonify(error="New password must be at least 8 characters"), 400
    with db() as c:
        u = c.execute("SELECT * FROM admin_users WHERE id=?", (session["uid"],)).fetchone()
        if not check_password_hash(u["password_hash"], str(d.get("current") or "")):
            return jsonify(error="Current password is wrong"), 400
        c.execute("UPDATE admin_users SET password_hash=? WHERE id=?", (generate_password_hash(new), u["id"]))
    session["weak"] = False
    return jsonify(ok=True)

@app.route("/admin/api/dashboard")
@need_admin
def admin_dashboard():
    with db() as c:
        q = lambda sql: c.execute(sql).fetchone()[0] or 0
        today = "date(created)=date('now','localtime')"
        return jsonify(total_orders=q("SELECT COUNT(*) FROM orders WHERE status!='Cancelled'"),
                       today_orders=q(f"SELECT COUNT(*) FROM orders WHERE {today} AND status!='Cancelled'"),
                       total_sales=num(q("SELECT SUM(total) FROM orders WHERE status!='Cancelled'")),
                       today_revenue=num(q(f"SELECT SUM(total) FROM orders WHERE {today} AND status!='Cancelled'")),
                       pending=q("SELECT COUNT(*) FROM orders WHERE status IN ('New Order','Accepted','Preparing')"),
                       active_tables=q("SELECT COUNT(DISTINCT table_no) FROM orders WHERE status IN ('New Order','Accepted','Preparing','Ready')"),
                       is_open=get_setting(c, "is_open") == "1", currency=get_setting(c, "currency"),
                       latest_id=q("SELECT MAX(id) FROM orders"))

@app.route("/admin/api/orders")
@need_admin
def admin_orders():
    flt = request.args.get("status", "")
    with db() as c:
        if flt in STATUSES:
            rows = c.execute("SELECT * FROM orders WHERE status=? ORDER BY id DESC LIMIT 200", (flt,)).fetchall()
        else:
            rows = c.execute("SELECT * FROM orders ORDER BY id DESC LIMIT 200").fetchall()
        return jsonify(orders=[order_json(c, r) for r in rows], statuses=STATUSES,
                       latest_id=c.execute("SELECT COALESCE(MAX(id),0) FROM orders").fetchone()[0])

@app.route("/admin/api/orders/<int:oid>", methods=["PUT"])
@need_admin
def admin_order_status(oid):
    st = (request.get_json(silent=True) or {}).get("status")
    if st not in STATUSES: return jsonify(error="Invalid status"), 400
    reason = str((request.get_json(silent=True) or {}).get("reason") or "").strip()[:200] if st == "Cancelled" else ""
    with db() as c:
        if not c.execute("UPDATE orders SET status=?, cancel_reason=? WHERE id=?", (st, reason, oid)).rowcount:
            return jsonify(error="Order not found"), 404
    return jsonify(ok=True)

@app.route("/admin/api/orders/<int:oid>", methods=["DELETE"])
@need_admin
def admin_order_delete(oid):
    with db() as c:
        c.execute("DELETE FROM orders WHERE id=?", (oid,))
    return jsonify(ok=True)

# --- settings ---
@app.route("/admin/api/settings")
@need_admin
def admin_get_settings():
    with db() as c:
        s = all_settings(c)
    return jsonify(settings=s)

@app.route("/admin/api/settings", methods=["PUT"])
@need_admin
def admin_put_settings():
    d = request.get_json(silent=True) or {}
    clean = {}
    for k in ("name", "tagline", "address", "map_url", "phone", "currency"):
        if k in d: clean[k] = str(d[k]).strip()[:200]
    if "name" in clean and not clean["name"]: return jsonify(error="Restaurant name is required"), 400
    if "name" in clean: clean["name"] = clean["name"][:60]
    if clean.get("map_url") and not clean["map_url"].startswith(("https://", "http://")):
        return jsonify(error="Map link must start with https://"), 400
    if "currency" in clean and not clean["currency"]: clean["currency"] = "₹"
    if "whatsapp" in d: clean["whatsapp"] = "".join(ch for ch in str(d["whatsapp"]) if ch.isdigit())[:15]
    if "is_open" in d: clean["is_open"] = "1" if d["is_open"] in (True, 1, "1", "true") else "0"
    for k in ("theme_primary", "theme_accent", "theme_glow"):
        if k in d:
            if not valid_color(d[k]): return jsonify(error="Colours must look like #00e5ff"), 400
            clean[k] = str(d[k]).lower()
    with db() as c:
        if "tables" in d:
            try: n = int(d["tables"])
            except (TypeError, ValueError): return jsonify(error="Number of tables must be a number"), 400
            if not 1 <= n <= 200: return jsonify(error="Tables must be between 1 and 200"), 400
            clean["tables"] = str(n); sync_tables(c, n)
        for k, v in clean.items(): set_setting(c, k, v)
        return jsonify(ok=True, settings=all_settings(c))

# --- tables + QR ---
def qr_url(table_no, token):
    base = os.environ.get("PUBLIC_URL", "").rstrip("/") or request.url_root.rstrip("/")
    return f"{base}/?table={table_no}&qr={token}"

@app.route("/admin/api/tables")
@need_admin
def admin_tables():
    with db() as c:
        rows = c.execute("SELECT t.number, q.token, q.updated, (SELECT COUNT(*) FROM orders o WHERE o.table_no=t.number AND o.status IN ('New Order','Accepted','Preparing','Ready')) AS open_orders "
                         "FROM tables_ t JOIN qr_tokens q ON q.table_no=t.number WHERE t.active=1 ORDER BY t.number").fetchall()
    return jsonify(tables=[{"table": r["number"], "url": qr_url(r["number"], r["token"]), "updated": r["updated"], "open_orders": r["open_orders"],
                            "image": f"/admin/api/qrcode/{r['number']}.png?v={r['token'][:6]}"} for r in rows])

@app.route("/admin/api/tables", methods=["POST"])
@need_admin
def admin_add_table():
    with db() as c:
        n = int(get_setting(c, "tables")) + 1
        if n > 200: return jsonify(error="Maximum 200 tables"), 400
        set_setting(c, "tables", n); sync_tables(c, n)
    return jsonify(ok=True, table=n)

@app.route("/admin/api/tables/<int:n>/refresh", methods=["POST"])
@need_admin
def admin_refresh_token(n):
    with db() as c:
        if not c.execute("UPDATE qr_tokens SET token=?, updated=CURRENT_TIMESTAMP WHERE table_no=?", (secrets.token_urlsafe(24), n)).rowcount:
            return jsonify(error="Unknown table"), 404
        c.execute("DELETE FROM table_sessions WHERE table_no=?", (n,))   # old sessions & old printed QR die at once
    return jsonify(ok=True)

def brand_slug():
    with db() as c: return brand_info(all_settings(c))["slug"]

def make_qr_png(table_no, token):
    import qrcode
    from PIL import Image, ImageDraw, ImageFont
    qr = qrcode.QRCode(error_correction=qrcode.constants.ERROR_CORRECT_M, box_size=12, border=3)
    qr.add_data(qr_url(table_no, token)); qr.make(fit=True)
    img = qr.make_image(fill_color="black", back_color="white").convert("RGB")
    head = 90
    canvas = Image.new("RGB", (img.width, img.height + head + 40), "white")
    canvas.paste(img, (0, head))
    dr = ImageDraw.Draw(canvas)
    def font(sz):
        for p in ("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", "/system/fonts/Roboto-Bold.ttf", "DejaVuSans-Bold.ttf", "arial.ttf"):
            try: return ImageFont.truetype(p, sz)
            except OSError: pass
        return ImageFont.load_default()
    for txt, sz, y in ((f"TABLE {table_no}", 46, 18),):
        w = dr.textlength(txt, font=font(sz)); dr.text(((canvas.width - w) / 2, y), txt, fill="black", font=font(sz))
    with db() as c: bn = brand_info(all_settings(c))["name"]
    foot = "Scan to order  -  " + bn if bn.isascii() else "Scan to order"
    w = dr.textlength(foot, font=font(22)); dr.text(((canvas.width - w) / 2, canvas.height - 36), foot, fill="black", font=font(22))
    buf = io.BytesIO(); canvas.save(buf, "PNG"); buf.seek(0)
    return buf

@app.route("/admin/api/qrcode/<int:n>.png")
@need_admin
def admin_qr_png(n):
    with db() as c:
        r = c.execute("SELECT q.token FROM qr_tokens q JOIN tables_ t ON t.number=q.table_no WHERE q.table_no=? AND t.active=1", (n,)).fetchone()
    if not r: return jsonify(error="Unknown table"), 404
    try:
        buf = make_qr_png(n, r["token"])
    except ImportError:
        return jsonify(error="QR packages missing. Run: pip install -r requirements.txt"), 500
    return send_file(buf, mimetype="image/png", as_attachment=request.args.get("download") == "1",
                     download_name=f"{brand_slug()}-table-{n}-qr.png", max_age=0)

# --- menu ---
@app.route("/admin/api/menu")
@need_admin
def admin_menu():
    with db() as c:
        cats = [dict(slug=r["slug"], name=r["name"]) for r in c.execute("SELECT * FROM categories ORDER BY sort")]
        items = [food_row(r) for r in c.execute("SELECT * FROM food_items ORDER BY sort,id")]
    return jsonify(items=items, categories=cats)

def clean_food(d):
    name = str(d.get("name") or "").strip()[:80]
    try: price = float(d.get("price"))
    except (TypeError, ValueError): price = -1
    if not name or price < 0 or price > 100000: raise ValueError("Name and a valid price are required")
    img = str(d.get("image") or FALLBACK_IMAGE)
    if not re.fullmatch(r"images/[A-Za-z0-9._-]+", img) or ".." in img: img = FALLBACK_IMAGE
    return name, str(d.get("desc") or "").strip()[:200], price, int(bool(d.get("veg"))), img, int(bool(d.get("enabled", True))), int(bool(d.get("popular")))

@app.route("/admin/api/menu", methods=["POST"])
@need_admin
def admin_add_food():
    d = request.get_json(silent=True) or {}
    try: f = clean_food(d)
    except ValueError as e: return jsonify(error=str(e)), 400
    with db() as c:
        if not c.execute("SELECT 1 FROM categories WHERE slug=?", (d.get("cat"),)).fetchone(): return jsonify(error="Pick a category"), 400
        mx = c.execute("SELECT COALESCE(MAX(sort),0) FROM food_items").fetchone()[0]
        cur = c.execute("INSERT INTO food_items(cat,name,description,price,veg,image,enabled,popular,sort) VALUES(?,?,?,?,?,?,?,?,?)", (d["cat"], f[0], f[1], f[2], f[3], f[4], f[5], f[6], mx + 1))
    return jsonify(ok=True, id=cur.lastrowid), 201

@app.route("/admin/api/menu/<int:iid>", methods=["PUT"])
@need_admin
def admin_edit_food(iid):
    d = request.get_json(silent=True) or {}
    try: f = clean_food(d)
    except ValueError as e: return jsonify(error=str(e)), 400
    with db() as c:
        if not c.execute("SELECT 1 FROM categories WHERE slug=?", (d.get("cat"),)).fetchone(): return jsonify(error="Pick a category"), 400
        if not c.execute("UPDATE food_items SET cat=?,name=?,description=?,price=?,veg=?,image=?,enabled=?,popular=? WHERE id=?", (d["cat"], *f, iid)).rowcount:
            return jsonify(error="Item not found"), 404
    return jsonify(ok=True)

@app.route("/admin/api/menu/<int:iid>", methods=["DELETE"])
@need_admin
def admin_delete_food(iid):
    with db() as c:
        c.execute("DELETE FROM food_items WHERE id=?", (iid,))
    return jsonify(ok=True)

ALLOWED = {".jpg": "JPEG", ".jpeg": "JPEG", ".png": "PNG", ".webp": "WEBP"}
MAX_IMG_BYTES = 5 * 1024 * 1024

def sniff(head):
    if head.startswith(b"\xff\xd8\xff"): return "JPEG"
    if head.startswith(b"\x89PNG\r\n\x1a\n"): return "PNG"
    if head[:4] == b"RIFF" and head[8:12] == b"WEBP": return "WEBP"
    return None

def check_image(f, max_side=6000, min_side=0):
    """Validate an uploaded image (extension, real file signature, size, decodes with Pillow when installed).
    Returns the safe lowercase extension, or raises ValueError with a message for the admin."""
    if not f or not f.filename: raise ValueError("No file chosen")
    ext = os.path.splitext(secure_filename(f.filename))[1].lower()
    if ext not in ALLOWED: raise ValueError("Only JPG, PNG or WEBP images are allowed")
    data = f.stream.read(MAX_IMG_BYTES + 1); f.stream.seek(0)
    if len(data) > MAX_IMG_BYTES: raise ValueError("Image is too large (max 5 MB)")
    kind = sniff(data[:16])
    if kind != ALLOWED[ext]: raise ValueError("That file is not a real %s image" % ALLOWED[ext])
    try:
        from PIL import Image
    except ImportError:
        return ".jpg" if ext == ".jpeg" else ext          # signature check only (Pillow not installed)
    try:
        im = Image.open(io.BytesIO(data)); im.verify()
        im = Image.open(io.BytesIO(data)); im.load()
    except Exception:
        raise ValueError("The image file is damaged or unreadable")
    w, h = im.size
    if w > max_side or h > max_side: raise ValueError("Image is too big (max %d px on a side)" % max_side)
    if min(w, h) < min_side: raise ValueError("Image is too small (at least %d px)" % min_side)
    return ".jpg" if ext == ".jpeg" else ext

def save_logo(c, f):
    """Save a new logo under a fresh file name (the old file is never overwritten), copy the old logo into
    images/logo_backups/ and remember it as the previous logo. Returns the new path."""
    ext = check_image(f, max_side=4000, min_side=64)
    name = "logo-%d-%s%s" % (int(time.time()), secrets.token_hex(3), ext)
    f.save(os.path.join(IMAGES, name))
    old = get_setting(c, "logo")
    old_fp = os.path.join(BASE, *old.split("/")) if SAFE_IMG.fullmatch(old or "") else None
    if old_fp and os.path.isfile(old_fp):
        bk = "%s-%s" % (datetime.now().strftime("%Y%m%d-%H%M%S"), os.path.basename(old))
        shutil.copy2(old_fp, os.path.join(LOGO_BACKUPS, bk))
        set_setting(c, "logo_prev", old)
    path = "images/" + name
    set_setting(c, "logo", path)
    return path

@app.route("/admin/api/upload", methods=["POST"])
@need_admin
def admin_upload():
    f = request.files.get("file")
    try:
        if request.form.get("kind") == "logo":
            with db() as c: path = save_logo(c, f)
            return jsonify(ok=True, path=path, logo_url=logo_url(path))
        ext = check_image(f)
    except ValueError as e:
        return jsonify(error=str(e)), 400
    name = "item-%d-%s%s" % (int(time.time()), secrets.token_hex(3), ext)
    f.save(os.path.join(IMAGES, name))
    return jsonify(ok=True, path="images/" + name)

# --- brand settings ---
BRAND_FIELDS = {"name": 60, "tagline": 120, "hero_title": 80, "footer_name": 80, "wa_brand": 60}

def clean_text(v, n):
    return re.sub(r"[\x00-\x1f\x7f]", " ", str(v or "")).strip()[:n]

@app.route("/admin/api/brand")
@need_admin
def admin_get_brand():
    with db() as c:
        s = all_settings(c)
    b = brand_info(s)
    prev = s.get("logo_prev") or ""
    prev_ok = bool(prev) and SAFE_IMG.fullmatch(prev) and os.path.isfile(os.path.join(BASE, *prev.split("/")))
    return jsonify(brand={k: s.get(k, "") for k in BRAND_FIELDS}, effective=b, logo_url=b["logo_url"],
                   prev_logo_url=logo_url(prev) if prev_ok else "")

@app.route("/admin/api/brand", methods=["POST"])
@need_admin
def admin_save_brand():
    """Save brand name/tagline/hero/footer/WhatsApp brand and (optionally) a new logo in ONE request.
    Everything is validated first; nothing is changed if anything is invalid."""
    d = request.form if request.files or request.form else (request.get_json(silent=True) or {})
    vals = {}
    for k, n in BRAND_FIELDS.items():
        if k in d: vals[k] = clean_text(d.get(k), n)
    if "name" in vals and not vals["name"]: return jsonify(error="Brand name cannot be empty"), 400
    f = request.files.get("logo")
    if f and f.filename:
        try: check_image(f, max_side=4000, min_side=64)
        except ValueError as e: return jsonify(error="Logo: " + str(e)), 400
    else: f = None
    with db() as c:
        if f: save_logo(c, f)
        for k, v in vals.items(): set_setting(c, k, v)
        s = all_settings(c)
    b = brand_info(s)
    return jsonify(ok=True, brand={k: s.get(k, "") for k in BRAND_FIELDS}, effective=b, logo_url=b["logo_url"],
                   settings=public_settings_from(s))

@app.route("/admin/api/brand/logo/restore", methods=["POST"])
@need_admin
def admin_restore_logo():
    with db() as c:
        prev, cur = get_setting(c, "logo_prev"), get_setting(c, "logo")
        if not (SAFE_IMG.fullmatch(prev or "") and os.path.isfile(os.path.join(BASE, *prev.split("/")))):
            return jsonify(error="There is no previous logo to restore"), 404
        set_setting(c, "logo", prev); set_setting(c, "logo_prev", cur)    # swap, so the restore can be undone too
        s = all_settings(c)
    return jsonify(ok=True, logo_url=logo_url(prev), effective=brand_info(s))

# --- reviews ---
@app.route("/admin/api/reviews")
@need_admin
def admin_reviews():
    with db() as c:
        rows = c.execute("SELECT id,name,rating,comment,created FROM reviews ORDER BY id DESC LIMIT 200").fetchall()
    return jsonify(reviews=[dict(r) for r in rows])

@app.route("/admin/api/reviews/<int:rid>", methods=["DELETE"])
@need_admin
def admin_del_review(rid):
    with db() as c:
        c.execute("DELETE FROM reviews WHERE id=?", (rid,))
    return jsonify(ok=True)

@app.errorhandler(404)
def nf(e): return jsonify(error="Not found"), 404
@app.errorhandler(413)
def big(e): return jsonify(error="File too large (max 8 MB)"), 413
@app.errorhandler(500)
def err(e): return jsonify(error="Server error"), 500

init_db()
if __name__ == "__main__":
    port = int(os.environ.get("PORT", 5000))
    print(f"\n  Restaurant site running  ->  http://localhost:{port}   admin: http://localhost:{port}/admin\n")
    app.run(host="0.0.0.0", port=port, debug=False)
