(() => {
const $ = s => document.querySelector(s);
const T = {
 en:{tagline:"Tasty Food, Happy Mood",map:"MAP",star:"STAR",myOrders:"ORDERS",cart:"🛒 Your Order",total:"Total",clear:"Clear cart",confirm:"✅ Confirm Order",rateTitle:"Rate",submit:"Submit review",lang:"Language",add:"ADD",tbl:"Table",empty:"Your cart is empty",search:"Search",searchPh:"Search food...",noRes:"No food found",noRev:"No reviews yet. Be the first!",thanks:"Thank you for your review!",pick:"Please select a star rating",nomap:"Map link not set yet.",rev:"reviews",popular:"🔥 Popular Food",closedMsg:"Restaurant Currently Closed",scanMsg:"Please scan the QR code placed on your restaurant table.",thanksOrder:"Order Confirmed!",doneMsg:"Your food will be served at your table shortly.",noOrders:"No orders yet.",sub:"Subtotal",items:"items",open:"OPEN",closed:"CLOSED",orderNo:"Order",cancelled:"Sorry, your order was cancelled.",reason:"Reason",waSend:"📸 Share food photos & order on WhatsApp",starters:"Starters",veg:"Veg Main Course",nonveg:"Non-Veg Main Course",rice:"Rice & Biryani",breads:"Breads",drinks:"Drinks",desserts:"Desserts"},
 hi:{tagline:"स्वादिष्ट खाना, खुशनुमा मूड",map:"मैप",star:"स्टार",myOrders:"ऑर्डर",cart:"🛒 आपका ऑर्डर",total:"कुल",clear:"कार्ट खाली करें",confirm:"✅ ऑर्डर पक्का करें",rateTitle:"रेटिंग दें",submit:"रिव्यू भेजें",lang:"भाषा",add:"जोड़ें",tbl:"टेबल",empty:"कार्ट खाली है",search:"खोजें",searchPh:"खाना खोजें...",noRes:"कुछ नहीं मिला",noRev:"अभी कोई रिव्यू नहीं।",thanks:"रिव्यू के लिए धन्यवाद!",pick:"कृपया स्टार चुनें",nomap:"मैप लिंक सेट नहीं है।",rev:"रिव्यू",popular:"🔥 लोकप्रिय खाना",closedMsg:"रेस्टोरेंट अभी बंद है",scanMsg:"कृपया अपनी टेबल पर लगा QR कोड स्कैन करें।",thanksOrder:"ऑर्डर पक्का हो गया!",doneMsg:"आपका खाना जल्द ही आपकी टेबल पर परोसा जाएगा।",noOrders:"अभी कोई ऑर्डर नहीं।",sub:"उप-कुल",items:"आइटम",open:"खुला",closed:"बंद",orderNo:"ऑर्डर",starters:"स्टार्टर्स",veg:"शाकाहारी मेन कोर्स",nonveg:"मांसाहारी मेन कोर्स",rice:"चावल और बिरयानी",breads:"रोटी / ब्रेड",drinks:"पेय",desserts:"मिठाई"},
 bn:{tagline:"সুস্বাদু খাবার, খুশির মেজাজ",map:"ম্যাপ",star:"স্টার",myOrders:"অর্ডার",cart:"🛒 আপনার অর্ডার",total:"মোট",clear:"কার্ট খালি করুন",confirm:"✅ অর্ডার নিশ্চিত করুন",rateTitle:"রেটিং দিন",submit:"রিভিউ পাঠান",lang:"ভাষা",add:"যোগ করুন",tbl:"টেবিল",empty:"কার্ট খালি",search:"খুঁজুন",searchPh:"খাবার খুঁজুন...",noRes:"কিছু পাওয়া যায়নি",noRev:"এখনও কোনো রিভিউ নেই।",thanks:"রিভিউয়ের জন্য ধন্যবাদ!",pick:"স্টার বেছে নিন",nomap:"ম্যাপ লিঙ্ক সেট করা নেই।",rev:"রিভিউ",popular:"🔥 জনপ্রিয় খাবার",closedMsg:"রেস্তোরাঁ এখন বন্ধ",scanMsg:"অনুগ্রহ করে আপনার টেবিলের QR কোড স্ক্যান করুন।",thanksOrder:"অর্ডার নিশ্চিত হয়েছে!",doneMsg:"আপনার খাবার শীঘ্রই আপনার টেবিলে পরিবেশন করা হবে।",noOrders:"এখনও কোনো অর্ডার নেই।",sub:"উপমোট",items:"আইটেম",open:"খোলা",closed:"বন্ধ",orderNo:"অর্ডার",starters:"স্টার্টার",veg:"নিরামিষ মেইন কোর্স",nonveg:"আমিষ মেইন কোর্স",rice:"ভাত ও বিরিয়ানি",breads:"রুটি / ব্রেড",drinks:"পানীয়",desserts:"মিষ্টি"}
};
const store = {get(k,d){try{const v=localStorage.getItem(k);return v===null?d:JSON.parse(v)}catch(e){return d}},set(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}}};
let seen={}, S={}, csrf="", cats=[], items=[], verified=false, table=0, cart=store.get("rd_cart",{}), lang=store.get("rd_lang","en"), rating=0, q="", lastOrderShare=null;
const t = k => (T[lang]&&T[lang][k]) || T.en[k] || k;
const cur = () => S.currency||"₹";
const money = n => cur()+(+n.toFixed(2));
const esc = s => String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const isOpen = () => S.is_open!==false;
const canOrder = () => isOpen() && verified;
function toast(m){const e=$("#toast");e.textContent=m;e.classList.add("show");clearTimeout(toast.t);toast.t=setTimeout(()=>e.classList.remove("show"),2800)}
function openEl(id,on=true){const e=$("#"+id);e.classList.toggle("open",on);e.setAttribute("aria-hidden",!on)}
async function api(path,opt={}){
  opt.headers=Object.assign({"Content-Type":"application/json","X-CSRF-Token":csrf},opt.headers||{});
  if(opt.body&&typeof opt.body!=="string")opt.body=JSON.stringify(opt.body);
  const r=await fetch(path,opt); let d={}; try{d=await r.json()}catch(e){} d._status=r.status; d._ok=r.ok; return d;
}
function applyBrand(){
  const th=S.theme||{}; const r=document.documentElement.style;
  if(th.primary)r.setProperty("--c1",th.primary); if(th.accent)r.setProperty("--c2",th.accent); if(th.glow)r.setProperty("--c3",th.glow);
  const name=S.name||"";
  document.title=name+(S.tagline?" - "+S.tagline:"");
  $("#rName").textContent=name; $("#heroName").textContent=S.hero_title||name; $("#fName").textContent=S.footer_name||name;
  const logo=S.logo_url||"/static/icons/favicon.svg";
  ["#logo","#heroLogo","#flogo","#ldLogo"].forEach(s=>{const e=$(s); if(e&&e.getAttribute("src")!==logo)e.src=logo; if(e)e.alt=name+" logo"});
  const fav=$("#favicon"); if(fav&&fav.getAttribute("href")!==logo)fav.href=logo;
  $("#rateTitle").textContent=t("rateTitle")+" "+name;
  $("#fContact").textContent=[S.phone,S.address].filter(Boolean).join(" · ");
}
function renderStatus(){
  const o=isOpen(), p=$("#statusPill");
  p.className="status "+(o?"open":"closed"); p.lastElementChild.textContent=t(o?"open":"closed");
  $("#closedBanner").hidden=o; $("#qrGate").hidden=verified;
  document.body.classList.toggle("restaurant-closed",!o);
  const tc=$("#tableChip"), bt=$("#bigTable");
  tc.hidden=!verified; bt.hidden=!verified;
  if(verified){tc.textContent="🪑 "+t("tbl")+" "+table; bt.textContent="🪑 "+t("tbl").toUpperCase()+" "+table; $("#cartTable").textContent="🪑 "+t("tbl")+" "+table}
  else $("#cartTable").textContent="";
  $("#orderBtn").disabled=!canOrder(); $("#cartFab").classList.toggle("locked",!canOrder());
  if(!canOrder())openEl("cart",false);
}
function applyLang(){
  document.documentElement.lang=lang;
  document.querySelectorAll("[data-i]").forEach(e=>{const v=t(e.dataset.i); if(v!==e.dataset.i)e.textContent=v});
  const tag=tagline(); $("#ldTag").textContent=tag.toUpperCase();
  document.querySelectorAll("#langSeg button").forEach(b=>b.classList.toggle("on",b.dataset.lang===lang));
  $("#q").placeholder=t("searchPh"); $("#note").placeholder="📝";
  document.querySelectorAll("[data-i=tagline]").forEach(e=>e.textContent=tag);
  renderStatus(); renderMenu(); renderCart(); loadReviews();
}
const DEFAULT_TAGLINE="Tasty Food, Happy Mood";   // only the built-in translations apply while the owner keeps this default
const tagline=()=>(S.tagline&&S.tagline!==DEFAULT_TAGLINE)?S.tagline:(S.tagline===""?"":t("tagline"));
const catName=c=>{const x=cats.find(k=>k.slug===c); const tr=t(c); return (tr&&tr!==c?tr:(x?x.name:c))};
function cardHTML(i,delay=0){
  const n=cart[i.id]||0;
  return `<article class="card" style="animation-delay:${delay}ms"><div class="imgw"><img loading="lazy" src="/${esc(i.image)}" alt="${esc(i.name)}" onerror="this.onerror=null;this.src='/images/other-food-images.jpg'">${i.popular?'<span class="pop">🔥 Popular</span>':""}</div><div class="cb">
  <div class="nm"><span>${esc(i.name)}</span><span class="vi ${i.veg?"v":"n"}" title="${i.veg?"Veg":"Non-Veg"}"></span></div>
  <p>${esc(i.desc)}</p><div class="row"><span class="price">${money(i.price)}</span>
  ${n?`<span class="qty"><button data-dec="${i.id}">−</button><b>${n}</b><button data-inc="${i.id}">+</button></span>`:`<button class="add ${canOrder()?"":"locked"}" data-inc="${i.id}">🛒 ${t("add")}</button>`}</div></div></article>`;
}
function renderMenu(){
  $("#catBtns").innerHTML=cats.map(c=>`<button data-cat="${c.slug}">${c.icon||""} ${esc(catName(c.slug))}</button>`).join("");
  const match=i=>!q||(i.name+" "+i.desc).toLowerCase().includes(q);
  const pop=items.filter(i=>i.popular&&match(i));
  $("#popular").innerHTML=pop.length?`<h2>${t("popular")}</h2><div class="grid">${pop.map((i,k)=>cardHTML(i,k*40)).join("")}</div>`:"";
  $("#menu").innerHTML=cats.map(c=>{
    const list=items.filter(i=>i.cat===c.slug&&match(i)); if(!list.length)return "";
    return `<h2 id="cat-${c.slug}">${c.icon||""} ${esc(catName(c.slug))}</h2><div class="grid">${list.map((i,k)=>cardHTML(i,k*40)).join("")}</div>`}).join("")||`<p class="empty">${t("noRes")}</p>`;
}
function totals(){let n=0,s=0;items.forEach(i=>{const k=cart[i.id]||0;n+=k;s+=k*i.price});return{n,s}}
function renderCart(){
  const {n,s}=totals(); $("#cartCount").textContent=n; $("#fabTotal").textContent=money(s); $("#cartTotal").textContent=money(s);
  const topOrder=$("#topOrderBtn"); if(topOrder){topOrder.hidden=n===0; $("#topCartCount").textContent=n; $("#topCartTotal").textContent=money(s); topOrder.disabled=!canOrder(); topOrder.classList.toggle("locked",!canOrder());}
  const rows=items.filter(i=>cart[i.id]);
  $("#cartItems").innerHTML=rows.length?rows.map(i=>`<div class="ci"><img loading="lazy" src="/${esc(i.image||"images/other-food-images.jpg")}" alt="${esc(i.name)}" onerror="this.onerror=null;this.src='/images/other-food-images.jpg'"><div><b>${esc(i.name)}</b><br><span class="mini">${money(i.price)} × ${cart[i.id]} = ${money(i.price*cart[i.id])}</span></div>
   <span class="qty"><button data-dec="${i.id}">−</button><b>${cart[i.id]}</b><button data-inc="${i.id}">+</button></span><button class="rm" data-rm="${i.id}" title="Remove">🗑</button></div>`).join(""):`<p class="empty">${t("empty")}</p>`;
}
function saveCart(){store.set("rd_cart",cart);renderMenu();renderCart()}
function change(id,d){
  if(!isOpen())return toast(t("closedMsg"));
  if(!verified)return toast(t("scanMsg"));
  id=+id; const k=Math.min(50,(cart[id]||0)+d); if(k<=0)delete cart[id]; else cart[id]=k; saveCart();
}
async function placeOrder(){
  if(!isOpen())return toast(t("closedMsg"));
  if(!verified)return toast(t("scanMsg"));
  const lines=items.filter(i=>cart[i.id]).map(i=>({id:i.id,qty:cart[i.id]}));
  if(!lines.length)return toast(t("empty"));
  // Open a tab synchronously from the Confirm Order tap so mobile browsers do not block it.
  const waTab=window.open("about:blank","_blank");
  $("#orderBtn").disabled=true;
  try{
    const rows=items.filter(i=>cart[i.id]);
    const d=await api("/api/orders",{method:"POST",body:{items:lines,note:$("#note").value,phone:$("#phone").value}});
    if(d._ok){
      const wb=S.wa_brand||S.name||"";
      let m=`👑 *${wb}*\n✦ PREMIUM DINING EXPERIENCE ✦\n🪑 TABLE NUMBER: *${d.table}*\n🧾 ORDER ID: *#${d.order_id}*\n\n🍽️ *ORDER SUMMARY*\n`;
      const waMoney = n => cur() + (Number.isInteger(Number(n)) ? Number(n).toFixed(0) : Number(n).toFixed(2));
      rows.forEach((i,k)=>m+=`${k+1}. ${i.name}\nQty: ${cart[i.id]} × ${waMoney(i.price)}\nAmount: ${waMoney(i.price*cart[i.id])}\n\n`);
      m+=`💰 *GRAND TOTAL: ${waMoney(d.total)}*`+($("#note").value?`\n📝 ${$("#note").value}`:"")+`\n\n🙏 THANK YOU FOR DINING WITH US!\n💛 VISIT AGAIN • ${wb}`;
      lastOrderShare={message:m,rows:rows.map(i=>({name:i.name,qty:cart[i.id],price:i.price,image:i.image||"images/other-food-images.jpg"}))};
      const num=String(S.whatsapp||"919239481907").replace(/\D/g,"");   // +91 92394 81907
      const waUrl=`https://wa.me/${num}?text=${encodeURIComponent(m)}`;
      $("#waSend").href=waUrl; $("#waSend").hidden=!num;
      // Automatically open the restaurant WhatsApp chat after the order is successfully saved.
      if(waTab){ waTab.location.href=waUrl; } else { window.location.href=waUrl; }
      $("#doneInfo").innerHTML=`<section class="premium-receipt"><div class="receipt-head">👑 ${esc(S.name||"")}<small>✦ PREMIUM DINING EXPERIENCE ✦</small></div><div class="receipt-meta">🪑 TABLE NUMBER: ${String(d.table).padStart(2,"0")}<br>🧾 ORDER ID: #${String(d.order_id).padStart(3,"0")}</div><h3>🍽️ ORDER SUMMARY</h3>${lastOrderShare.rows.map(i=>`<div class="receipt-item"><img loading="lazy" src="/${esc(i.image)}" alt="${esc(i.name)}" onerror="this.onerror=null;this.src='/images/other-food-images.jpg'"><div><b>${esc(i.name)}</b><small>Qty: ${i.qty} × ${money(i.price)}</small><strong>${money(i.price*i.qty)}</strong></div></div>`).join("")}<div class="receipt-total"><span>💰 GRAND TOTAL</span><b>${money(d.total)}</b></div><p class="receipt-thanks">🙏 THANK YOU FOR DINING WITH US!<br>💛 VISIT AGAIN • ${esc(S.name||"")}</p></section>`;
      seen[d.order_id]="New Order";
      cart={};$("#note").value="";saveCart();openEl("cart",false);
      openEl("doneModal");
    }else{
      if(waTab)waTab.close();
      if(d.closed){S.is_open=false} if(d.need_qr){verified=false}
      toast(d.error||"Could not place order"); renderStatus(); renderMenu();
    }
  }catch(e){if(waTab)waTab.close();toast("Network error. Try again.")}
  renderStatus();
}
async function loadMyOrders(){
  const d=await api("/api/orders/mine");
  $("#myOrders").innerHTML=(d.orders&&d.orders.length)?d.orders.map(o=>`<div class="myorder-card"><b>${t("orderNo")} #${o.id}</b> · ${money(o.total)}<span class="pill s-${o.status.split(" ")[0]}">${esc(o.status)}</span>${o.items.map(i=>`<div class="ci"><img loading="lazy" src="/${esc(i.image||"images/other-food-images.jpg")}" alt="${esc(i.name)}" onerror="this.onerror=null;this.src='/images/other-food-images.jpg'"><div><b>${esc(i.name)}</b><br><span class="mini">Qty: ${i.qty} × ${money(i.price)} = ${money(i.price*i.qty)}</span></div></div>`).join("")}</div>`).join(""):`<p class="empty">${t("noOrders")}</p>`;
}
async function pollOrders(){ // tells the customer when their order is accepted / ready / CANCELLED
  if(!verified)return;
  try{
    const d=await api("/api/orders/mine");
    (d.orders||[]).forEach(o=>{
      const prev=seen[o.id]; seen[o.id]=o.status;
      if(prev===undefined||prev===o.status)return;
      if(o.status==="Cancelled"){
        $("#cancelInfo").textContent=`${t("orderNo")} #${o.id} · ${t("tbl")} ${o.table}. ${t("cancelled")}`+(o.reason?` ${t("reason")}: ${o.reason}`:"");
        openEl("cancelModal");
      }else toast(`${t("orderNo")} #${o.id}: ${o.status}`);
    });
  }catch(e){}
}
async function loadReviews(){
  try{
    const r=await (await fetch("/api/reviews")).json();
    $("#ratingSummary").textContent=r.count?`⭐ ${r.average} / 5 · ${r.count} ${t("rev")}`:"";
    $("#rvList").innerHTML=r.count?r.reviews.map(v=>`<div><b>${esc(v.name)}</b> ${"⭐".repeat(v.rating)}<br>${esc(v.comment||"")}</div>`).join(""):`<p class="empty">${t("noRev")}</p>`;
  }catch(e){}
}
function drawStars(){$("#stars").innerHTML=[1,2,3,4,5].map(n=>`<span data-s="${n}" class="${n<=rating?"on":""}">★</span>`).join("")}

document.addEventListener("click",async e=>{
  const b=e.target.closest("button,span[data-s]"); if(!b)return; const d=b.dataset;
  if(d.inc)change(d.inc,1); else if(d.dec)change(d.dec,-1); else if(d.rm){delete cart[d.rm];saveCart()}
  else if(d.cat)document.getElementById("cat-"+d.cat)?.scrollIntoView({behavior:"smooth"});
  else if(d.close)openEl(d.close,false);
  else if(d.lang){lang=d.lang;store.set("rd_lang",lang);applyLang()}
  else if(d.s){rating=+d.s;drawStars()}
});
$("#searchBtn").onclick=()=>{const i=$("#q");i.hidden=!i.hidden;if(i.hidden){i.value="";q="";renderMenu()}else i.focus()};
$("#q").oninput=e=>{q=e.target.value.trim().toLowerCase();renderMenu()};
$("#cartFab").onclick=()=>{if(!isOpen())return toast(t("closedMsg"));if(!verified)return toast(t("scanMsg"));renderCart();openEl("cart")};
$("#topOrderBtn").onclick=()=>{if(!isOpen())return toast(t("closedMsg"));if(!verified)return toast(t("scanMsg"));renderCart();openEl("cart")};
$("#orderBtn").onclick=placeOrder;
$("#clearBtn").onclick=()=>{cart={};saveCart()};
$("#setBtn").onclick=()=>openEl("setModal");
$("#ordBtn").onclick=()=>{if(!verified)return toast(t("scanMsg"));loadMyOrders();openEl("ordModal")};
$("#starBtn").onclick=()=>{drawStars();openEl("rateModal");loadReviews()};
$("#mapBtn").onclick=()=>{
  const u=S.map_url||(S.address?"https://www.google.com/maps/search/?api=1&query="+encodeURIComponent(S.address):"");
  if(!u)return toast(t("nomap")); window.open(u,"_blank","noopener");
};
$("#rvSend").onclick=async()=>{
  if(!rating)return toast(t("pick"));
  const d=await api("/api/reviews",{method:"POST",body:{rating,name:$("#rvName").value,comment:$("#rvText").value}});
  if(!d._ok)return toast(d.error||"Could not save review.");
  rating=0;$("#rvText").value="";drawStars();toast(t("thanks"));loadReviews();
};
$("#waSend").addEventListener("click",async e=>{
  if(!lastOrderShare)return;
  // Native share can attach actual files; wa.me text links themselves cannot attach images.
  if(navigator.share && navigator.canShare){
    e.preventDefault();
    const fallback=e.currentTarget.href;
    try{
      const files=[];
      for(const item of lastOrderShare.rows){
        const response=await fetch("/"+item.image);
        if(!response.ok)continue;
        const blob=await response.blob();
        if(!blob.type.startsWith("image/"))continue;
        const ext=(blob.type.split("/")[1]||"jpg").replace("jpeg","jpg");
        files.push(new File([blob],`${item.name.replace(/[^a-z0-9]+/gi,"-").toLowerCase()}.${ext}`,{type:blob.type}));
      }
      if(files.length && navigator.canShare({files})){
        await navigator.share({title:(S.wa_brand||S.name||"")+" ORDER",text:lastOrderShare.message,files});
      }else{
        window.location.href=fallback;
      }
    }catch(err){
      if(err && err.name==="AbortError")return;
      window.location.href=fallback;
    }
  }
  // Unsupported browsers retain the regular text-only WhatsApp link.
});
document.querySelectorAll(".modal").forEach(m=>m.addEventListener("click",e=>{if(e.target===m)m.classList.remove("open")}));
document.addEventListener("keydown",e=>{if(e.key==="Escape"){document.querySelectorAll(".modal.open").forEach(m=>m.classList.remove("open"));openEl("cart",false)}});

async function refreshStatus(){
  try{
    const r=await fetch("/api/session",{cache:"no-store"});
    if(!r.ok)throw new Error("Session API returned HTTP "+r.status);
    const d=await r.json();
    if(!d.settings)throw new Error("Restaurant settings are unavailable");
    S=d.settings; verified=!!d.verified; table=d.table||0;
    applyBrand(); renderStatus(); renderMenu();
  }catch(e){ console.warn("Status refresh failed:",e); }
}

async function loadCustomerData(){
  const sessionResponse=await fetch("/api/session",{cache:"no-store"});
  if(!sessionResponse.ok)throw new Error("Session API: HTTP "+sessionResponse.status);
  const s=await sessionResponse.json();
  if(!s.settings || !s.csrf)throw new Error("Invalid session response");
  csrf=s.csrf; S=s.settings; verified=!!s.verified; table=s.table||0;

  const p=new URLSearchParams(location.search), tb=p.get("table"), tk=p.get("qr");
  if(tb&&tk){
    const v=await api("/api/verify",{method:"POST",body:{table:tb,qr:tk}});
    verified=!!v.verified; table=v.verified?v.table:0;
    history.replaceState(null,"",location.pathname);
    if(!v.verified)toast(v.error||t("scanMsg"));
  }

  const menuResponse=await fetch("/api/menu",{cache:"no-store"});
  if(!menuResponse.ok)throw new Error("Menu API: HTTP "+menuResponse.status);
  const m=await menuResponse.json();
  if(!Array.isArray(m.categories)||!Array.isArray(m.items))throw new Error("Menu data format is invalid");
  cats=m.categories; items=m.items;
  Object.keys(cart).forEach(k=>{if(!items.some(i=>i.id==k))delete cart[k]});
  if(!verified){cart={};store.set("rd_cart",cart)}
  applyBrand(); applyLang(); renderStatus(); renderMenu(); renderCart();
  const err=$("#startupError"); if(err)err.hidden=true;
}

async function init(){
  const loader=$("#loader"), err=$("#startupError"), errText=$("#startupErrorText");
  try{
    await loadCustomerData();
    setInterval(refreshStatus,20000);
    if(verified){try{const d=await api("/api/orders/mine");(d.orders||[]).forEach(o=>seen[o.id]=o.status)}catch(e){console.warn(e)}}
    setInterval(pollOrders,8000);
  }catch(e){
    console.error("Customer page initialization failed:",e);
    if(errText)errText.textContent="Could not connect to the restaurant menu ("+(e.message||"unknown error")+"). Check the server and tap Retry.";
    if(err)err.hidden=false;
  }finally{
    if(loader)setTimeout(()=>loader.classList.add("hide"),500);
  }
}
const retry=$("#retryLoad");
if(retry)retry.addEventListener("click",async()=>{
  retry.disabled=true; retry.textContent="⏳ Loading...";
  try{await loadCustomerData(); if(!document.querySelector("#startupError").hidden)document.querySelector("#startupError").hidden=true;}
  catch(e){const x=$("#startupErrorText");if(x)x.textContent="Still unable to load: "+(e.message||"unknown error");}
  finally{retry.disabled=false;retry.textContent="↻ Retry";}
});
init();
})();
