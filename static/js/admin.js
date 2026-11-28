(() => {
const $ = s => document.querySelector(s);
const esc = s => String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
let csrf="", page="dashboard", lastSeen=null, poll=null, cache={}, brandName="", brandSlug="restaurant", weakPw=false;
function toast(m){const e=$("#toast");e.textContent=m;e.classList.add("show");clearTimeout(toast.t);toast.t=setTimeout(()=>e.classList.remove("show"),2800)}
async function api(path,opt={}){
  opt.headers=Object.assign({"Content-Type":"application/json","X-CSRF-Token":csrf},opt.headers||{});
  if(opt.body&&!(opt.body instanceof FormData)&&typeof opt.body!=="string")opt.body=JSON.stringify(opt.body);
  if(opt.body instanceof FormData)delete opt.headers["Content-Type"];
  const r=await fetch("/admin/api"+path,opt); let d={}; try{d=await r.json()}catch(e){}
  if(r.status===401&&page!=="login"){showLogin()} d._ok=r.ok; return d;
}
function beep(){try{const a=new (window.AudioContext||window.webkitAudioContext)(),o=a.createOscillator(),g=a.createGain();o.connect(g);g.connect(a.destination);o.frequency.value=880;g.gain.value=.15;o.start();o.stop(a.currentTime+.25)}catch(e){}}
function showLogin(){clearInterval(poll);$("#appView").hidden=true;$("#loginView").hidden=false}
async function boot(){
  const s=await (await fetch("/admin/api/session")).json(); csrf=s.csrf; weakPw=!!s.weak_password;
  if(s.logged_in){showApp()}else showLogin();
}
function showApp(){$("#loginView").hidden=true;$("#appView").hidden=false;go(page);clearInterval(poll);poll=setInterval(checkNew,8000);checkNew(true)}
$("#lb").onclick=async()=>{
  const d=await api("/login",{method:"POST",body:{username:$("#lu").value,password:$("#lp").value}});
  if(d._ok){csrf=d.csrf;weakPw=!!d.weak_password;$("#lp").value="";$("#lerr").textContent="";loadBrand().then(showApp)}else $("#lerr").textContent=d.error||"Login failed";
};
$("#lp").addEventListener("keydown",e=>{if(e.key==="Enter")$("#lb").click()});
document.querySelectorAll(".nav").forEach(b=>b.onclick=()=>go(b.dataset.p));
async function go(p){
  if(p==="logout"){const d=await api("/logout",{method:"POST"});csrf=d.csrf||csrf;return showLogin()}
  page=p; document.querySelectorAll(".nav").forEach(b=>b.classList.toggle("on",b.dataset.p===p));
  $("#view").innerHTML='<p class="dim">Loading…</p>'; await ({dashboard,brand:brandPage,orders,tables,qr,menu,photos,settings,reviews,appearance}[p])();
}
async function checkNew(first){
  const d=await api("/dashboard"); if(!d._ok)return;
  if(lastSeen!==null&&d.latest_id>lastSeen){toast("🔔 New order received!");beep();if(page==="orders"||page==="dashboard")go(page)}
  lastSeen=d.latest_id; const b=$("#badge"); b.hidden=!d.pending; b.textContent=d.pending;
}
/* ---- pages ---- */
async function dashboard(){
  const d=await api("/dashboard"), c=d.currency||"₹";
  $("#view").innerHTML=`<h1>📊 Dashboard</h1>${weakPw?'<div class="msg warn">⚠️ Your admin password is shorter than 8 characters. Open <b>Restaurant Settings → Change admin password</b> and choose a stronger one.</div>':""}<div class="cards">
   <div class="stat"><small>Total Orders</small><b>${d.total_orders}</b></div><div class="stat"><small>Today's Orders</small><b>${d.today_orders}</b></div>
   <div class="stat"><small>Total Sales</small><b>${c}${d.total_sales}</b></div><div class="stat"><small>Today's Revenue</small><b>${c}${d.today_revenue}</b></div>
   <div class="stat"><small>Pending Orders</small><b>${d.pending}</b></div><div class="stat"><small>Active Tables</small><b>${d.active_tables}</b></div>
   <div class="stat"><small>Restaurant Status</small><b style="color:${d.is_open?"var(--ok)":"var(--bad)"}">${d.is_open?"OPEN":"CLOSED"}</b></div></div>
   <div class="panel"><b>Quick control</b><p class="dim" style="margin:.4rem 0 .7rem">Closing blocks every order on the server immediately.</p>
   <button class="nb ${d.is_open?"red":"green"}" id="tg">${d.is_open?"🔴 Close Restaurant":"🟢 Open Restaurant"}</button></div>`;
  $("#tg").onclick=async()=>{const r=await api("/settings",{method:"PUT",body:{is_open:!d.is_open}});toast(r._ok?(d.is_open?"Restaurant CLOSED":"Restaurant OPEN"):r.error);dashboard()};
}
async function orders(){
  const f=cache.flt||""; const d=await api("/orders"+(f?"?status="+encodeURIComponent(f):""));
  const sc={"New Order":"purple","Accepted":"","Preparing":"gold","Ready":"green","Served":"green","Cancelled":"red"};
  $("#view").innerHTML=`<h1>🧾 Orders</h1><div class="btns" style="margin-bottom:1rem"><button class="nb sm ${f?"":"gold"}" data-f="">All</button>${d.statuses.map(s=>`<button class="nb sm ${f===s?"gold":""}" data-f="${s}">${s}</button>`).join("")}</div>`+
   (d.orders.length?d.orders.map(o=>`<div class="ord ${o.status==="New Order"?"new":""}"><div class="h"><b>#${o.id} · 🪑 Table ${o.table}</b><span class="pill s-${o.status.split(" ")[0]}">${esc(o.status)}</span></div>
   <div>${o.items.map(i=>`${esc(i.name)} × ${i.qty}`).join("<br>")}</div>${o.note?`<div class="dim">📝 ${esc(o.note)}</div>`:""}${o.phone?`<div class="dim">📱 +${esc(o.phone)} · <a style="color:var(--c1)" target="_blank" rel="noopener" href="https://wa.me/${esc(o.phone)}?text=${encodeURIComponent(brandName+": Order #"+o.id+" (Table "+o.table+") update - "+o.status+(o.reason?". Reason: "+o.reason:""))}">💬 Message customer on WhatsApp</a></div>`:""}${o.reason?`<div class="dim">❌ ${esc(o.reason)}</div>`:""}
   <div class="h"><span class="dim">🕒 ${esc(o.time)}</span><b style="color:var(--c2)">Total: ${o.total}</b></div>
   <div class="btns">${d.statuses.filter(s=>s!==o.status).map(s=>`<button class="nb sm ${sc[s]}" data-o="${o.id}" data-s="${s}">${s}</button>`).join("")}<button class="ghost red sm nb" data-del="${o.id}">🗑</button></div></div>`).join(""):'<p class="dim">No orders.</p>');
  document.querySelectorAll("[data-f]").forEach(b=>b.onclick=()=>{cache.flt=b.dataset.f;orders()});
  document.querySelectorAll("[data-o]").forEach(b=>b.onclick=async()=>{let reason="";if(b.dataset.s==="Cancelled"){const x=prompt("Cancel reason (shown to the customer):","");if(x===null)return;reason=x}
    const r=await api("/orders/"+b.dataset.o,{method:"PUT",body:{status:b.dataset.s,reason}});toast(r._ok?"Status updated":r.error);orders();checkNew()});
  document.querySelectorAll("[data-del]").forEach(b=>b.onclick=async()=>{if(confirm("Delete this order permanently?")){await api("/orders/"+b.dataset.del,{method:"DELETE"});orders()}});
}
async function tables(){
  const d=await api("/tables");
  $("#view").innerHTML=`<h1>🪑 Table Management</h1><div class="panel"><button class="nb green" id="addT">➕ Add Table ${d.tables.length+1}</button> <span class="dim">Tables are numbered automatically. Change the count in Restaurant Settings.</span></div>
  <div class="cards">${d.tables.map(t=>`<div class="stat"><small>Table</small><b>${t.table}</b><div class="dim">${t.open_orders?t.open_orders+" active order(s)":"free"}</div><div class="btns" style="margin-top:.5rem"><button class="nb sm purple" data-r="${t.table}">🔄 New QR token</button></div></div>`).join("")}</div>`;
  $("#addT").onclick=async()=>{const r=await api("/tables",{method:"POST"});toast(r._ok?"Table added":r.error);tables()};
  document.querySelectorAll("[data-r]").forEach(b=>b.onclick=async()=>{if(confirm("Refresh Table "+b.dataset.r+" QR? The old printed QR will stop working.")){await api("/tables/"+b.dataset.r+"/refresh",{method:"POST"});toast("QR token refreshed. Print the new QR.");tables()}});
}
async function qr(){
  const d=await api("/tables");
  $("#view").innerHTML=`<h1>📷 Table QR Codes</h1><div class="panel btns"><button class="nb gold" onclick="window.print()">🖨️ Print all QR codes</button><span class="dim">QR links use ${esc(location.origin)} — open this admin page on your final domain/IP before printing. Set PUBLIC_URL to force one.</span></div>
  <div class="qrs">${d.tables.map(t=>`<div class="qrc"><h3>TABLE ${t.table}</h3><img src="${t.image}" alt="QR for table ${t.table}" loading="lazy"><div class="u">${esc(t.url.replace(/qr=.*/,"qr=••••••"))}</div>
   <div class="btns" style="justify-content:center"><a class="nb sm" href="/admin/api/qrcode/${t.table}.png?download=1" download>⬇ PNG</a><button class="nb sm purple" data-r="${t.table}">🔄 Refresh</button></div></div>`).join("")}</div>`;
  document.querySelectorAll("[data-r]").forEach(b=>b.onclick=async()=>{if(confirm("Refresh Table "+b.dataset.r+" QR? The old printed QR will stop working.")){await api("/tables/"+b.dataset.r+"/refresh",{method:"POST"});toast("QR refreshed");qr()}});
}
function foodForm(it,cats){
  return `<div class="panel"><div class="fg">
  <label>Name<input id="f_name" value="${esc(it.name||"")}" maxlength="80"></label>
  <label>Price<input id="f_price" type="number" min="0" step="0.5" value="${it.price??""}"></label>
  <label>Category<select id="f_cat">${cats.map(c=>`<option value="${c.slug}" ${c.slug===it.cat?"selected":""}>${esc(c.name)}</option>`).join("")}</select></label>
  <label>Description<input id="f_desc" value="${esc(it.desc||"")}" maxlength="200"></label>
  <label>Image path<input id="f_img" value="${esc(it.image||"images/other-food-images.jpg")}"></label>
  <label>Upload photo<input id="f_file" type="file" accept="image/jpeg,image/png,image/webp"></label></div>
  <div class="btns" style="margin:.7rem 0"><label><input id="f_veg" type="checkbox" ${it.veg!==false?"checked":""}> 🟢 Veg</label>&nbsp;<label><input id="f_en" type="checkbox" ${it.enabled!==false?"checked":""}> Enabled</label>&nbsp;<label><input id="f_pop" type="checkbox" ${it.popular?"checked":""}> 🔥 Popular</label></div>
  <div class="btns"><button class="nb green" id="f_save">💾 Save</button><button class="ghost" id="f_cancel">Cancel</button></div></div>`;
}
async function uploadFile(file){const fd=new FormData();fd.append("file",file);const r=await api("/upload",{method:"POST",body:fd});if(!r._ok){toast(r.error||"Upload failed");return null}return r.path}
async function menu(){
  const d=await api("/menu"); cache.menu=d;
  $("#view").innerHTML=`<h1>🍽️ Menu Management</h1><div class="panel"><button class="nb green" id="addF">➕ Add Food</button></div><div id="form"></div>`+
  d.categories.map(c=>{const l=d.items.filter(i=>i.cat===c.slug);return l.length?`<h3 style="color:var(--c2);margin:1rem 0 .5rem">${esc(c.name)}</h3>`+l.map(i=>`<div class="mrow ${i.enabled?"":"off"}"><img src="/${esc(i.image)}" alt="" onerror="this.src='/images/other-food-images.jpg'"><div><b>${esc(i.name)}</b> ${i.veg?"🟢":"🔴"}${i.popular?" 🔥":""}<div class="dim">${esc(i.desc)}</div><b style="color:var(--c2)">${i.price}</b></div>
   <div class="btns"><button class="nb sm" data-e="${i.id}">✏️ Edit</button><button class="nb sm ${i.enabled?"gold":"green"}" data-t="${i.id}">${i.enabled?"Disable":"Enable"}</button><button class="nb sm red" data-d="${i.id}">🗑</button></div></div>`).join(""):""}).join("");
  const open=(it)=>{$("#form").innerHTML=foodForm(it,d.categories);$("#f_cancel").onclick=()=>$("#form").innerHTML="";
    $("#f_save").onclick=async()=>{let img=$("#f_img").value;const f=$("#f_file").files[0];if(f){const p=await uploadFile(f);if(!p)return;img=p}
      const body={name:$("#f_name").value,price:$("#f_price").value,cat:$("#f_cat").value,desc:$("#f_desc").value,image:img,veg:$("#f_veg").checked,enabled:$("#f_en").checked,popular:$("#f_pop").checked};
      const r=it.id?await api("/menu/"+it.id,{method:"PUT",body}):await api("/menu",{method:"POST",body});
      if(r._ok){toast("Saved");menu()}else toast(r.error||"Error")};window.scrollTo({top:0,behavior:"smooth"})};
  $("#addF").onclick=()=>open({});
  document.querySelectorAll("[data-e]").forEach(b=>b.onclick=()=>open(d.items.find(i=>i.id==b.dataset.e)));
  document.querySelectorAll("[data-t]").forEach(b=>b.onclick=async()=>{const i=d.items.find(x=>x.id==b.dataset.t);await api("/menu/"+i.id,{method:"PUT",body:{...i,enabled:!i.enabled}});menu()});
  document.querySelectorAll("[data-d]").forEach(b=>b.onclick=async()=>{if(confirm("Delete this food item?")){await api("/menu/"+b.dataset.d,{method:"DELETE"});menu()}});
}
async function photos(){
  const d=await api("/menu");
  $("#view").innerHTML=`<h1>📸 Food Photos</h1><div class="qrs">${d.items.map(i=>`<div class="qrc" style="border-color:var(--c3)"><img src="/${esc(i.image)}" alt="" style="min-height:0;aspect-ratio:4/3;object-fit:cover" onerror="this.src='/images/other-food-images.jpg'"><b>${esc(i.name)}</b><label class="nb sm purple" style="cursor:pointer">📷 Change photo<input type="file" accept="image/jpeg,image/png,image/webp" data-i="${i.id}" hidden></label></div>`).join("")}</div>`;
  document.querySelectorAll("input[data-i]").forEach(inp=>inp.onchange=async()=>{const i=d.items.find(x=>x.id==inp.dataset.i),p=await uploadFile(inp.files[0]);if(!p)return;const r=await api("/menu/"+i.id,{method:"PUT",body:{...i,image:p}});toast(r._ok?"Photo updated":r.error);photos()});
}
async function settings(){
  const {settings:s}=await api("/settings");
  $("#view").innerHTML=`<h1>⚙️ Restaurant Settings</h1><div class="panel"><div class="fg">
  <label>Number of Tables<input id="s_tables" type="number" min="1" max="200" value="${esc(s.tables)}"></label><label>Currency<input id="s_currency" value="${esc(s.currency)}" maxlength="5"></label>
  <label>Contact Phone<input id="s_phone" value="${esc(s.phone)}"></label><label>WhatsApp (with country code)<input id="s_whatsapp" value="${esc(s.whatsapp)}"></label>
  <label>Address<input id="s_address" value="${esc(s.address)}"></label><label>Google Maps link<input id="s_map_url" value="${esc(s.map_url)}" placeholder="https://..."></label>
  <label>Restaurant Status<select id="s_is_open"><option value="1" ${s.is_open==="1"?"selected":""}>🟢 OPEN</option><option value="0" ${s.is_open!=="1"?"selected":""}>🔴 CLOSED</option></select></label></div>
  <p class="dim" style="margin-top:.7rem">Brand name, tagline and logo are managed in <b>🏷️ Brand Settings</b>.</p>
  <div class="btns" style="margin-top:.8rem"><button class="nb green" id="s_save">💾 Save Settings</button></div></div>
  <div class="panel"><b>🔐 Change admin password</b><div class="fg" style="margin-top:.6rem"><label>Current<input id="p_cur" type="password" autocomplete="current-password"></label><label>New (min 8)<input id="p_new" type="password" autocomplete="new-password"></label></div><button class="nb purple" id="p_save" style="margin-top:.6rem">Change password</button></div>`;
  $("#s_save").onclick=async()=>{
    const body={};["tables","currency","phone","whatsapp","address","map_url"].forEach(k=>body[k]=$("#s_"+k).value);body.is_open=$("#s_is_open").value==="1";
    const r=await api("/settings",{method:"PUT",body});toast(r._ok?"Settings saved":r.error)};
  $("#p_save").onclick=async()=>{const r=await api("/password",{method:"POST",body:{current:$("#p_cur").value,new:$("#p_new").value}});toast(r._ok?"Password changed":r.error);if(r._ok){$("#p_cur").value=$("#p_new").value=""}};
}
async function appearance(){
  const {settings:s}=await api("/settings");
  $("#view").innerHTML=`<h1>🎨 Website Appearance</h1><div class="panel"><div class="fg">
  <label>Primary neon (cyan)<input id="c1" type="color" value="${s.theme_primary}"></label><label>Accent (gold)<input id="c2" type="color" value="${s.theme_accent}"></label><label>Glow (purple)<input id="c3" type="color" value="${s.theme_glow}"></label></div><div id="swatch" class="swatch" title="Colour preview"></div><p class="dim">Colours below apply to the customer website. The admin panel always stays black &amp; gold.</p>
  <div class="btns" style="margin:.8rem 0"><button class="nb" data-pre="#00e5ff,#ffd54a,#d500f9">Neon Classic</button><button class="nb purple" data-pre="#ff2d95,#ffb300,#7c4dff">Magenta Night</button><button class="nb gold" data-pre="#e8c477,#f3d28c,#b88a3b">Royal Gold</button><button class="nb green" data-pre="#2cff9a,#ffd54a,#00b0ff">Emerald</button></div>
  <div class="btns"><button class="nb green" id="ap_save">💾 Apply to website</button></div></div>`;
  const live=()=>{const w=$("#swatch");if(w)w.style.background=`linear-gradient(90deg,${$("#c1").value},${$("#c2").value},${$("#c3").value})`};setTimeout(live,0);
  ["c1","c2","c3"].forEach(i=>$("#"+i).oninput=live);
  document.querySelectorAll("[data-pre]").forEach(b=>b.onclick=()=>{const[a,c,g]=b.dataset.pre.split(",");$("#c1").value=a;$("#c2").value=c;$("#c3").value=g;live()});
  $("#ap_save").onclick=async()=>{const r=await api("/settings",{method:"PUT",body:{theme_primary:$("#c1").value,theme_accent:$("#c2").value,theme_glow:$("#c3").value}});toast(r._ok?"Appearance saved":r.error)};
}
async function reviews(){
  const d=await api("/reviews");
  $("#view").innerHTML=`<h1>⭐ Reviews</h1>`+(d.reviews.length?d.reviews.map(r=>`<div class="ord"><div class="h"><b>${esc(r.name)} ${"⭐".repeat(r.rating)}</b><span class="dim">${esc(r.created)}</span></div><div>${esc(r.comment)}</div><div class="btns"><button class="nb sm red" data-x="${r.id}">🗑 Delete</button></div></div>`).join(""):'<p class="dim">No reviews yet.</p>');
  document.querySelectorAll("[data-x]").forEach(b=>b.onclick=async()=>{if(confirm("Delete review?")){await api("/reviews/"+b.dataset.x,{method:"DELETE"});reviews()}});
}
function applyBrandAdmin(e){
  if(!e)return; brandName=e.name; brandSlug=e.slug||"restaurant";
  $("#aName").textContent=e.name; document.title=e.name+" - Admin";
  [["#aLogo",e.logo_url],["#lLogo",e.logo_url],["#favicon",e.logo_url]].forEach(([q,u])=>{const x=$(q);if(!x||!u)return;if(x.tagName==="LINK")x.href=u;else x.src=u});
}
async function loadBrand(){const d=await api("/brand");if(d._ok){applyBrandAdmin(d.effective);return d}return null}
/* ---- Brand Settings ---- */
const LOGO_TYPES=["image/jpeg","image/png","image/webp"], LOGO_MAX=5*1024*1024;
async function brandPage(){
  const d=await api("/brand"); if(!d._ok){$("#view").innerHTML='<div class="msg err">Could not load brand settings.</div>';return}
  const b=d.brand, e=d.effective; let file=null, objUrl=null;
  $("#view").innerHTML=`<h1>🏷️ Brand Settings</h1>
  <div id="bmsg" class="msg" hidden role="status"></div>
  <div class="panel"><h2 class="ph">Names</h2><div class="fg">
    <label>Restaurant / Brand Name <span class="req">required</span><input id="b_name" maxlength="60" value="${esc(b.name)}" autocomplete="off"></label>
    <label>Restaurant Tagline<input id="b_tagline" maxlength="120" value="${esc(b.tagline)}"></label>
    <label>Hero Title<input id="b_hero_title" maxlength="80" value="${esc(b.hero_title)}" placeholder="${esc(e.name)}"></label>
    <label>Footer Brand Name<input id="b_footer_name" maxlength="80" value="${esc(b.footer_name)}" placeholder="${esc(e.name)}"></label>
    <label>WhatsApp Message Brand Name<input id="b_wa_brand" maxlength="60" value="${esc(b.wa_brand)}" placeholder="${esc(e.name)}"></label></div>
    <p class="dim" style="margin-top:.7rem">Hero, footer and WhatsApp names are optional — when empty they follow the Brand Name automatically.</p></div>
  <div class="panel"><h2 class="ph">Logo</h2><div class="logos">
    <div class="lcard"><small>Current logo</small><img id="curLogo" src="${esc(d.logo_url)}" alt="Current logo"></div>
    <div class="lcard"><small>New logo preview</small><div id="newBox" class="lph">No file chosen</div><img id="newLogo" alt="New logo preview" hidden></div>
    ${d.prev_logo_url?`<div class="lcard"><small>Previous logo (backup)</small><img src="${esc(d.prev_logo_url)}" alt="Previous logo"><button class="nb sm purple" id="b_restore" type="button">↩ Restore previous</button></div>`:""}</div>
    <div class="btns" style="margin-top:.9rem"><label class="nb gold filebtn">📷 Choose new logo<input id="b_file" type="file" accept="image/jpeg,image/png,image/webp" hidden></label><button class="ghost" id="b_clear" type="button" hidden>✕ Remove selection</button></div>
    <p id="fileInfo" class="dim" style="margin-top:.5rem">JPG, PNG or WEBP · up to 5 MB · at least 64×64 px. Your current logo is kept as a backup when you save a new one.</p></div>
  <div class="panel"><h2 class="ph">Live preview</h2><div class="prev">
    <div class="pv-head"><img id="pv_logo" src="${esc(d.logo_url)}" alt=""><div><b>👑 <span id="pv_name"></span></b><small id="pv_tag"></small></div></div>
    <div class="pv-hero"><h3 id="pv_hero"></h3></div><div class="pv-foot">👑 <span id="pv_foot"></span></div>
    <pre class="pv-wa" id="pv_wa"></pre></div></div>
  <div class="savebar"><button class="nb green big" id="b_save" type="button">💾 Save Settings</button><button class="ghost big" id="b_reset" type="button">↺ Reset changes</button></div>`;
  const val=k=>$("#b_"+k).value.trim();
  const msg=(t,kind)=>{const m=$("#bmsg");m.textContent=t;m.className="msg "+kind;m.hidden=false;m.scrollIntoView({block:"nearest",behavior:"smooth"})};
  const preview=()=>{const n=val("name")||"(brand name)";
    $("#pv_name").textContent=n;$("#pv_tag").textContent=val("tagline");$("#pv_hero").textContent=val("hero_title")||n;$("#pv_foot").textContent=val("footer_name")||n;
    const w=val("wa_brand")||n;$("#pv_wa").textContent=`👑 *${w}*\n🪑 TABLE NUMBER: *5*\n🧾 ORDER ID: *#101*\n…\n🙏 THANK YOU FOR DINING WITH US!\n💛 VISIT AGAIN • ${w}`};
  ["name","tagline","hero_title","footer_name","wa_brand"].forEach(k=>$("#b_"+k).addEventListener("input",preview)); preview();
  const clearFile=()=>{file=null;if(objUrl){URL.revokeObjectURL(objUrl);objUrl=null}$("#b_file").value="";$("#newLogo").hidden=true;$("#newBox").hidden=false;$("#b_clear").hidden=true;$("#pv_logo").src=d.logo_url};
  $("#b_clear").onclick=clearFile;
  $("#b_file").onchange=()=>{
    const f=$("#b_file").files[0]; if(!f)return;
    if(!LOGO_TYPES.includes(f.type)){clearFile();return msg("Logo must be a JPG, PNG or WEBP image.","err")}
    if(f.size>LOGO_MAX){clearFile();return msg("Logo is too large — maximum 5 MB.","err")}
    const u=URL.createObjectURL(f), im=new Image();
    im.onload=()=>{ if(im.naturalWidth<64||im.naturalHeight<64){URL.revokeObjectURL(u);clearFile();return msg("Logo is too small — use at least 64×64 px.","err")}
      if(im.naturalWidth>4000||im.naturalHeight>4000){URL.revokeObjectURL(u);clearFile();return msg("Logo is too big — use at most 4000×4000 px.","err")}
      if(objUrl)URL.revokeObjectURL(objUrl); objUrl=u; file=f; $("#newLogo").src=u; $("#newLogo").hidden=false; $("#newBox").hidden=true; $("#b_clear").hidden=false; $("#pv_logo").src=u;
      $("#fileInfo").textContent=`${f.name} · ${(f.size/1024).toFixed(0)} KB · ${im.naturalWidth}×${im.naturalHeight}px — preview only, click Save Settings to apply.`; $("#bmsg").hidden=true};
    im.onerror=()=>{URL.revokeObjectURL(u);clearFile();msg("That file could not be read as an image.","err")}; im.src=u};
  $("#b_reset").onclick=()=>brandPage();
  if($("#b_restore"))$("#b_restore").onclick=async()=>{if(!confirm("Restore the previous logo?"))return;const r=await api("/brand/logo/restore",{method:"POST"});if(r._ok){applyBrandAdmin(r.effective);toast("Previous logo restored");brandPage()}else msg(r.error||"Could not restore logo","err")};
  $("#b_save").onclick=async()=>{
    if(!val("name"))return msg("Brand name cannot be empty.","err");
    const btn=$("#b_save"); btn.disabled=true; btn.textContent="Saving…";
    const fd=new FormData(); ["name","tagline","hero_title","footer_name","wa_brand"].forEach(k=>fd.append(k,val(k))); if(file)fd.append("logo",file);
    const r=await api("/brand",{method:"POST",body:fd});
    btn.disabled=false; btn.textContent="💾 Save Settings";
    if(!r._ok)return msg(r.error||"Could not save. Please try again.","err");
    applyBrandAdmin(r.effective); toast("Brand settings saved"); await brandPage();
    const m=$("#bmsg"); m.textContent="✅ Saved. The new brand is live on the website, menu, cart, receipt, footer, page title and WhatsApp orders."; m.className="msg ok"; m.hidden=false;
  };
}
boot().then(()=>loadBrand());
})();
