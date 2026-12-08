{
const DEF_AREAS=["EPC","Ryan","Sudhir","Other clients","Litigation","HoldPoint","Neha Enterprises","Minenii","Firm","Money","Personal"];
const DEF_BLOCKS=[["EPC","biz"],["Ryan","biz"],["Sudhir","biz"],["Other clients","biz"],["Litigation","biz"],["HoldPoint","biz"],["Neha Enterprises","biz"],["Praveen","person"],["Gursimer","person"],["Sachin","person"],["Jitender","person"],["Piyush","person"]];
const KEYC=new Set(["EPC","Ryan","Sudhir"]);
const normArea=(a,t)=>{t=String(t||"");
  if(a==="Other clients"&&/^sudhir/i.test(t))return"Sudhir";
  if(a==="Ventures")return /^holdpoint/i.test(t)?"HoldPoint":/^pulkit|meesho|neha/i.test(t)?"Neha Enterprises":"Other clients";
  if(a==="Minenii and systems")return /holdpoint/i.test(t)?"HoldPoint":"Minenii";
  if(a==="Piyush and firm")return"Firm";
  if(a==="Growth and health")return"Personal";
  return a||"Personal"};
const TEAM=["Praveen","Gursimer","Sachin","Piyush","CA Manish","Vaibhav","Himanshu","Pulkit","Jitender","Nitin"];
const ETYPES=["Reminder","Hearing","Visit","Meeting","Session","Deadline","Call","Personal"];
const QUICK={call:["Called – no answer","Spoke – they will revert","Reminded","Asked for documents","Meeting fixed"],effort:["Started","Draft ready – reviewing","Data received – reviewing","Points sent back","Waiting for inputs"]};
let selMode=false,sel=new Set();
let sumF={a:"",c:"call"},sumO=null,sumAll=false,calM="",calD="",calF="all";let db=null,sample=null,dict=null,M=[],E=[],CFG={},tab="today",blk="",col="call",allF={q:"",st:"open",a:""},props=[],busy=false;
try{col=localStorage.getItem("ad.col")||"call"}catch(e){}
const AREAS=()=>Array.isArray(CFG.areas)&&CFG.areas.length?CFG.areas:DEF_AREAS;
const $=s=>document.querySelector(s);
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const pad=n=>String(n).padStart(2,"0");
const iso=d=>d.getFullYear()+"-"+pad(d.getMonth()+1)+"-"+pad(d.getDate());
const T=iso(new Date());
const parse=s=>{const[y,m,d]=String(s).split("-").map(Number);return new Date(y,m-1,d)};
const addD=(s,n)=>{const d=parse(s);d.setDate(d.getDate()+n);return iso(d)};
const addMo=s=>{const d=parse(s);const day=d.getDate();d.setDate(1);d.setMonth(d.getMonth()+1);d.setDate(Math.min(day,new Date(d.getFullYear(),d.getMonth()+1,0).getDate()));return iso(d)};
const days=s=>Math.round((parse(s)-parse(T))/864e5);
const fmtD=s=>parse(s).toLocaleDateString("en-IN",{day:"numeric",month:"short"});
const fmtW=s=>parse(s).toLocaleDateString("en-IN",{weekday:"short",day:"numeric",month:"short"});
const rel=s=>{const n=days(s);return n===0?"Today":n===1?"Tomorrow":n===-1?"Yesterday":n<0?(-n)+" days ago":"in "+n+" days"};
const okDate=s=>/^\d{4}-\d{2}-\d{2}$/.test(String(s||""));
$("#today").textContent=new Date().toLocaleDateString("en-IN",{weekday:"short",day:"numeric",month:"short",year:"numeric"});

/* the two questions: whose, and what it takes */
const kindOf=m=>m.kind==="call"?"call":"effort";
const isTeam=m=>TEAM.includes(m.with);
const open=m=>m.status==="open";
const late=m=>open(m)&&!m.hold&&m.date&&m.date<T;
const MON3=["jan","feb","mar","apr","may","jun","jul","aug","sep","oct","nov","dec"];
const textDate=m=>{const t=[m.title,m.next,m.notes].join(" ");const r=/\b(\d{1,2})(?:st|nd|rd|th)?\s*(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/gi;let x,best="";const now=parse(T);
  while((x=r.exec(t))){const d=+x[1],mo=MON3.indexOf(x[2].toLowerCase());if(d<1||d>31)continue;let y=now.getFullYear();if(mo<now.getMonth()-2)y++;const v=y+"-"+String(mo+1).padStart(2,"0")+"-"+String(d).padStart(2,"0");if(v>=T&&(!best||v<best))best=v}
  return best};
/* Money is not work to do: it has its own tab and its own row on the Calendar, and no other list
   on the desk reads it. W() is every task but money – every list but Money and Calendar goes through it.
   (All tasks still shows money when you pick the Money area yourself.) */
const isMoney=m=>/^money$/i.test(String(m.area||"").trim());
const W=()=>M.filter(m=>!isMoney(m));
const later=m=>open(m)&&!isTeam(m)&&m.status==="open"&&!!m.date&&m.date>T;
const mine=k=>W().filter(m=>open(m)&&!isTeam(m)&&!later(m)&&!isGrowth(m)&&!/potential/i.test(m.area||"")&&(!k||kindOf(m)===k));
const laterL=()=>W().filter(later).sort((a,b)=>a.date.localeCompare(b.date));
const team=()=>W().filter(m=>open(m)&&isTeam(m));
const ord=(a,b)=>(late(b)-late(a))||((a.p==="P1"?0:1)-(b.p==="P1"?0:1))||String(a.date||"9999").localeCompare(String(b.date||"9999"))||String(a.title).localeCompare(String(b.title));
const by=(arr,f)=>{const g=new Map();arr.forEach(x=>{const k=f(x)||"—";if(!g.has(k))g.set(k,[]);g.get(k).push(x)});return g};
const stale=m=>open(m)&&m.updated&&(Date.now()-Date.parse(m.updated))>10*864e5;
const chaseList=()=>team().filter(m=>m.sent!==false&&((m.date&&m.date<=T)||(!m.date&&m.updated&&(Date.now()-Date.parse(m.updated))>3*864e5)));
const focusList=()=>W().filter(m=>open(m)&&m.focus&&m.focus<=T);
const lastNote=m=>String(m.notes||"").split("\n")[0]||"";
const phone=n=>String((CFG.phones||{})[n]||"").replace(/\D/g,"");

/* WhatsApp */
const ji=n=>{n=String(n||"").trim();if(!n)return"";if(/\s(ji)$/i.test(n))return n.replace(/\s(ji)$/i," Ji");if(/\b(sir|ma'?am|madam|bhaiya|didi)$/i.test(n))return n;return n.replace(/^(CA|CS|Adv\.?|Mr\.?|Mrs\.?|Ms\.?|Dr\.?)\s+/i,"")+" Ji"};
/* Every outgoing WhatsApp message is built from these six lines. Setup edits them; blank = the default. */
const TPLD={
  greet:"Hi {name},",
  open:"hope you're doing well.",
  ask1:"Could you please take this up – {task}?",
  askN:"Could you please take these up when you get a chance:",
  sign:"Do let me know once it's done, or if you need anything from my side. Thanks!",
  chase:"Just wanted to check on {task} – any update from your side?"};
const TPLL={greet:"Greeting",open:"Opening line",ask1:"Asking for one task",askN:"Asking for several",sign:"Sign-off",chase:"Chasing for an update"};
const TPL=k=>{const v=(CFG.tpl||{})[k];return v===undefined||String(v).trim()===""?TPLD[k]:String(v)};
const fill=(k,o)=>TPL(k).replace(/\{(\w+)\}/g,(x,f)=>o&&o[f]!==undefined?o[f]:"").replace(/ +([,.!?])/g,"$1").replace(/ {2,}/g," ").trim();
const hi=n=>fill("greet",{name:ji(n)});
const nl=(arr,f,o=0)=>arr.map((m,i)=>(i+1+o)+". "+f(m)).join("\n\n");
const wds=t=>String(t||"").toLowerCase().match(/[a-z₹0-9]{4,}/g)||[];
const what=m=>{const t=String(m.title||""),n=String(m.next||"");if(!n||n===t)return t;const tw=new Set(wds(t));return wds(n).some(w=>tw.has(w))?n:t+": "+n.charAt(0).toLowerCase()+n.slice(1)};
const lc=x=>x.charAt(0).toLowerCase()+x.slice(1);
const taskLine=m=>what(m)+(m.date?", by "+fmtW(m.date):"")+(m.p==="P1"?" (a bit urgent)":"");
function waLink(n,items){
  const viaBot=CFG.via!=="direct"&&CFG.bot;let num,txt;
  if(viaBot){num=String(CFG.bot).replace(/\D/g,"");txt=items.map(m=>n+": "+taskLine(m)).join("\n")}
  else{num=phone(n);const one=items[0],w=what(one),verb=/^(finalise|finalize|file|prepare|share|send|get|collect|follow|coordinate|complete|pay|confirm|draft|check|ask|take|arrange|submit|review|update|deposit|recover|make)\b/i.test(w);
    txt=items.length>1?hi(n)+" "+TPL("open")+"\n\n"+TPL("askN")+"\n\n"+nl(items,taskLine)+"\n\nWhen one is done, just reply with its number and “done” (e.g. “1 done”).\n\n"+TPL("sign")
    :hi(n)+" "+TPL("open")+"\n\n"+(verb?"Could you please "+lc(taskLine(one))+"?":fill("ask1",{task:taskLine(one)}))+"\n\n"+TPL("sign")}
  return {href:num?"https://wa.me/"+num+"?text="+encodeURIComponent(txt):"",txt,via:viaBot?"bot":"direct"};
}

const dueTxt=m=>m.date?(late(m)?" – was due "+fmtD(m.date):" – due "+fmtD(m.date)):"";
function mixedLink(n,items){
  const un=items.filter(m=>m.sent===false),pend=items.filter(m=>m.sent!==false);
  if(!pend.length)return waLink(n,un);
  const num=phone(n);
  const again=pend.some(m=>(m.rem||0)>=1);
  let txt=hi(n)+" "+TPL("open")+"\n\n";
  if(un.length)txt+=(un.length>1?"A couple of new things for you:":"One new thing for you:")+"\n\n"+nl(un,taskLine)+"\n\nAlso, ";
  const p1=pend.length>1;const lead=again?(p1?"just following up again on these – could you let me know where they stand?":"just following up again on this – could you let me know where it stands?"):(p1?"just wanted to check how these are going:":"just wanted to check how this is going:");
  txt+=(un.length?lead:lead.charAt(0).toUpperCase()+lead.slice(1))+"\n\n"+nl(pend.sort(ord),m=>what(m)+dueTxt(m)+(code(m)?" ["+code(m)+"]":""),un.length)+"\n\nA quick update, or a date by when we can expect "+(p1?"these":"it")+", would really help. Thanks!";
  return {href:num?"https://wa.me/"+num+"?text="+encodeURIComponent(txt):"",txt,via:"direct"};
}
const needsReminder=m=>isTeam(m)&&open(m)&&m.sent!==false&&((m.date&&m.date<=T)||(!m.date&&m.updated&&(Date.now()-Date.parse(m.updated))>3*864e5));
const remindedAgo=n=>{const d=(CFG.reminded||{})[n];return d?(d===T?"reminded today":"last reminded "+fmtD(d)):"not reminded yet"};
const gcal=(title,details,date,time)=>{const d=(date||T).replace(/-/g,"");let dates;
  if(time){const[h,mi]=time.split(":").map(Number);const e=new Date(parse(date||T));e.setHours(h,mi+30);dates=d+"T"+pad(h)+pad(mi)+"00/"+iso(e).replace(/-/g,"")+"T"+pad(e.getHours())+pad(e.getMinutes())+"00"}
  else dates=d+"/"+addD(date||T,1).replace(/-/g,"");
  return "https://calendar.google.com/calendar/render?action=TEMPLATE&text="+encodeURIComponent(title)+"&details="+encodeURIComponent(details||"")+"&dates="+dates+"&ctz=Asia%2FKolkata"};
/* call / WhatsApp / move icons */
const IC={call:'<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25 11.4 11.4 0 0 0 3.6.57 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.57a1 1 0 0 1-.25 1z"/></svg>',
 wa:'<svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2a8.2 8.2 0 0 1-4.2-1.15l-.3-.18-3 .78.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.25-.12-1.47-.72-1.7-.8-.23-.09-.4-.13-.56.12-.17.25-.64.8-.79.97-.14.16-.29.18-.54.06a6.7 6.7 0 0 1-3.32-2.9c-.25-.43.25-.4.71-1.33.08-.16.04-.3-.02-.42l-.76-1.83c-.2-.48-.4-.41-.56-.42h-.48a.92.92 0 0 0-.67.31 2.8 2.8 0 0 0-.87 2.08 4.86 4.86 0 0 0 1.02 2.58 11.1 11.1 0 0 0 4.25 3.76c1.58.68 2.2.74 3 .62.48-.07 1.47-.6 1.68-1.18.2-.58.2-1.08.14-1.18-.06-.1-.22-.17-.47-.29z"/></svg>',
 team:'<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M4 12h12M12 6l6 6-6 6"/></svg>',
 x:'<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" d="M6.5 6.5l11 11M17.5 6.5l-11 11"/></svg>'};
function whoFor(m){
  if(m.contact)return String(m.contact).split(/[,/&]| and /)[0].trim();
  const t=String(m.title||"").toLowerCase();
  const names=[...new Set([...TEAM,...Object.keys(CFG.phones||{})])];
  return names.find(n=>t.includes(String(n).toLowerCase()))||"";
}
const msgFor=(m,n)=>hi(n)+" "+TPL("open")+"\n\n"+fill("chase",{task:m.title})+"\n\nPlease let me know whenever convenient. Thank you!";
function acts(m,o={}){
  if(isTeam(m)||!open(m)||selMode)return"";
  let h="";const wt=m.wait;
  if(kindOf(m)==="call"||wt){const n=wt||whoFor(m),p=n?phone(n):"";
    if(!wt)h+=p?`<a class="ib call" href="tel:+${p}" data-ping="${esc(m.id)}|called" aria-label="Call ${esc(n)}" title="Call ${esc(n)}">${IC.call}</a>`
        :`<button class="ib call" data-addph="${esc(n)}|${esc(m.id)}" aria-label="Add number to call${n?" "+esc(n):""}" title="Add number">${IC.call}</button>`;
    h+=`<a class="ib wa" href="https://wa.me/${p}?text=${encodeURIComponent(wt?hi(wt)+" "+TPL("open")+" Any update on "+m.title+"? Do let me know when you can. Thanks!":msgFor(m,n))}" data-ping="${esc(m.id)}|${wt?"asked "+esc(wt)+" on WhatsApp":"messaged on WhatsApp"}" aria-label="WhatsApp ${esc(n||"")}" title="WhatsApp${n?" "+esc(n):""}">${IC.wa}</a>`}
  if(!m.wait)h+=m.hold?`<button class="ib ihd act" data-act="${esc(m.id)}" aria-label="Back to action: ${esc(m.title)}" title="Back to action – it's in my hands now">A</button>`:`<button class="ib ihd" data-hold="${esc(m.id)}" aria-label="Put on hold: ${esc(m.title)}" title="Hold – waiting on someone else">H</button>`;
  h+=`<button class="ib more" data-open="${esc(m.id)}" aria-label="More actions: ${esc(m.title)}" title="Done, hand over, switch, snooze">⋯</button>`;
  return `<div class="ibs">${h}</div>`;
}
function replySheet(n){
  const x=team().filter(m=>m.with===n&&m.sent!==false).sort(ord);if(!x.length){toast("Nothing open with "+n+".");return}
  sheet.innerHTML=`<form class="card" id="rpf"><div class="shd"><b style="font-size:18px">${esc(n)} says done?</b><button type="button" class="btn ghost sm" data-close>Close</button></div>
   <label class="lbl" style="margin-top:0" for="rp_t">Paste ${esc(n)}'s WhatsApp reply <span class="hint">(optional)</span></label>
   <textarea id="rp_t" rows="3" placeholder="e.g. 1 and 3 done · T94 done · all done · GST data shared"></textarea>
   <p class="hint" id="rp_h" style="margin:6px 2px 8px">Desk ticks the matching tasks below – check them and tap Mark done.</p>
   <div class="rpl">${x.map((m,i)=>`<label class="rpr"><input type="checkbox" data-rp="${esc(m.id)}"><span class="rpn">${i+1}</span><span>${esc(what(m))}${code(m)?` <small class="hint">${esc(code(m))}</small>`:""}${m.date?` <small class="hint">· ${esc(fmtD(m.date))}</small>`:""}</span></label>`).join("")}</div>
   <div class="acts"><button type="button" class="btn ghost sm" id="rp_all">Tick all</button><button class="btn" type="submit" id="rp_go">Mark done</button></div></form>`;
  sheet.hidden=false;setTimeout(()=>{const t=$("#rp_t");if(t)t.focus()},50);
  const boxes=()=>[...sheet.querySelectorAll("[data-rp]")];
  const upd=()=>{const k=boxes().filter(b=>b.checked).length;$("#rp_go").textContent=k?"Mark "+k+" done":"Mark done"};
  sheet.querySelectorAll("[data-rp]").forEach(b=>b.onchange=upd);
  $("#rp_all").onclick=()=>{const all=boxes().every(b=>b.checked);boxes().forEach(b=>b.checked=!all);upd()};
  $("#rp_t").oninput=()=>{const t=$("#rp_t").value.toLowerCase();const hits=new Set();
    const doneW=/\b(done|completed?|complete|shared|sent|submitted|filed|paid|ho gaya|ho gya|kar diya|kr diya|ok)\b/.test(t);
    if(/\ball\b.{0,20}\b(done|completed?|shared|sent)|\b(done|completed?)\b.{0,10}\ball\b|sab ho gaya|sab kar diya/.test(t))x.forEach(m=>hits.add(m.id));
    x.forEach((m,i)=>{const c=code(m).toLowerCase();if(c&&new RegExp("\\b"+c+"\\b").test(t))hits.add(m.id);
      if(doneW&&new RegExp("(^|[^\\d₹,.])"+(i+1)+"(?![\\d,.])").test(t))hits.add(m.id);
      const kw=wds(m.title+" "+(m.next||"")).filter(w=>w.length>=4);if(kw.filter(w=>t.includes(w)).length>=2)hits.add(m.id)});
    boxes().forEach(b=>b.checked=hits.has(b.dataset.rp));upd();
    $("#rp_h").textContent=hits.size?hits.size+" matched – check and tap Mark done.":"No match yet – tick the ones that are done.";};
  $("#rpf").onsubmit=async e=>{e.preventDefault();const ids=boxes().filter(b=>b.checked).map(b=>b.dataset.rp);if(!ids.length){toast("Tick at least one.");return}
    const note=$("#rp_t").value.trim();close();if(!db)return;const now=new Date().toISOString();const prevs=[];
    for(const id of ids){const m=M.find(x=>x.id===id);if(!m)continue;prevs.push(strip(m));
      try{await db.collection("matters").doc(id).update({status:"done",notes:fmtD(T)+": done – confirmed by "+n+" on WhatsApp"+(note?" (“"+note.slice(0,80)+"”)":"")+(m.notes?"\n"+m.notes:""),updated:now})}catch(err){fail(err)}}
    toast(ids.length+" task"+(ids.length>1?"s":"")+" of "+n+" marked done.",()=>ids.forEach((id,i)=>db.collection("matters").doc(id).set(prevs[i]).catch(fail)));};
}
function setHold(m,till,why){
  const prev=m;write("matters",m.id,{hold:till,holdWhy:why||"",notes:fmtD(T)+": on hold"+(why?" – "+why:"")+", check "+fmtD(till)+(m.notes?"\n"+m.notes:"")},m);
  toast("On hold till "+fmtD(till)+" – it will come back to Check today.",()=>write("matters",m.id,{hold:"",holdWhy:""},prev));
}
function holdSheet(id){
  const m=M.find(x=>x.id===id);if(!m)return;
  const opts=[["Tomorrow",1],["2 days",2],["3 days",3],["Next week",7]];
  const why=["Waiting for reply","Waiting for documents","Waiting for payment","Waiting for meeting time"];
  sheet.innerHTML=`<form class="card" id="hdf"><div class="shd"><b style="font-size:18px">Put on hold</b><button type="button" class="btn ghost sm" data-close>Close</button></div>
   <p class="hint" style="margin:0 2px 10px">${esc(m.title)}</p>
   <label class="lbl" style="margin-top:0">Check again</label>
   <div class="hcs" id="hd_w">${opts.map(([l,n],i)=>`<button type="button" class="hc ${i===1?"on":""}" data-hdd="${addD(T,n)}">${l} <small>${esc(fmtD(addD(T,n)))}</small></button>`).join("")}<input type="date" id="hd_d" value="${addD(T,2)}" style="width:auto"></div>
   <label class="lbl">Reason <span class="hint">(optional)</span></label>
   <div class="hcs" id="hd_r">${why.map(w=>`<button type="button" class="hc" data-hdr="${esc(w)}">${esc(w)}</button>`).join("")}</div>
   <input id="hd_t" placeholder="Or write your own – e.g. asked Vikrant for address">
   <div class="acts"><span></span><button class="btn" type="submit">Hold</button></div></form>`;
  sheet.hidden=false;
  sheet.querySelectorAll("[data-hdd]").forEach(b=>b.onclick=()=>{sheet.querySelectorAll("[data-hdd]").forEach(x=>x.classList.remove("on"));b.classList.add("on");$("#hd_d").value=b.dataset.hdd});
  sheet.querySelectorAll("[data-hdr]").forEach(b=>b.onclick=()=>{const on=b.classList.contains("on");sheet.querySelectorAll("[data-hdr]").forEach(x=>x.classList.remove("on"));if(!on){b.classList.add("on");$("#hd_t").value=b.dataset.hdr}else $("#hd_t").value=""});
  $("#hdf").onsubmit=e=>{e.preventDefault();const till=$("#hd_d").value||addD(T,2),why=$("#hd_t").value.trim();askHold="";close();setHold(m,till<=T?addD(T,1):till,why)};
}
function actSheet(m){
  sheet.innerHTML=`<form class="card" id="acf"><div class="shd"><b style="font-size:18px">Back to action</b><button type="button" class="btn ghost sm" data-close>Close</button></div>
   <p class="hint" style="margin:0 2px 10px">${esc(m.title)}${m.holdWhy?" – was on hold: "+esc(m.holdWhy):""}</p>
   <label class="lbl" style="margin-top:0">What changed? <span class="hint">(optional)</span></label>
   <input id="ac_t" placeholder="e.g. address received">
   <div class="acts"><span></span><button class="btn" type="submit">Move to action</button></div></form>`;
  sheet.hidden=false;setTimeout(()=>{const x=$("#ac_t");if(x)x.focus()},50);
  $("#acf").onsubmit=e=>{e.preventDefault();const r=$("#ac_t").value.trim();close();
    write("matters",m.id,{hold:"",holdWhy:"",notes:fmtD(T)+": back to action"+(r?" – "+r:"")+(m.notes?"\n"+m.notes:"")},m);toast("Back in your list.")};
}
function phSheet(n,id){
  const m=M.find(x=>x.id===id);
  sheet.innerHTML=`<form class="card" id="phf"><div class="shd"><b style="font-size:18px">Number${n?" for "+esc(n):""}</b><button type="button" class="btn ghost sm" data-close>Close</button></div>
   ${n?"":`<label class="lbl" for="ph_n" style="margin-top:0">Name</label><input id="ph_n" placeholder="e.g. Lalit ji">`}
   <label class="lbl" for="ph_v">Mobile with country code</label><input id="ph_v" inputmode="numeric" placeholder="91XXXXXXXXXX">
   <p class="hint" style="margin:8px 2px 0">Saved once – after that the call and WhatsApp buttons go straight to ${n?esc(n):"this person"}.${m&&!m.contact&&n?"":""}</p>
   <div class="acts"><span></span><button class="btn" type="submit">Save</button></div></form>`;
  sheet.hidden=false;setTimeout(()=>{const x=$(n?"#ph_v":"#ph_n");if(x)x.focus()},50);
  $("#phf").onsubmit=async e=>{e.preventDefault();const name=n||$("#ph_n").value.trim();let v=$("#ph_v").value.replace(/\D/g,"");if(!name||!v)return;if(v.length===10)v="91"+v;
    close();if(m&&!m.contact)await write("matters",m.id,{contact:name},m);cfgSave({phones:Object.assign({},CFG.phones||{},{[name]:v})},true);toast("Number saved for "+name+".")};
}
/* rows */
function chips(m,o={}){
  const c=[];
  if(m.status==="done"&&code(m))c.push(`<span class="chip tcode">${esc(code(m))}</span>`);
  if(m.p==="P1"&&open(m))c.push('<span class="chip p1">P1</span>');
  if(m.date){const l=late(m);c.push(`<span class="chip ${l?"late":days(m.date)<=1?"soon":""}">${l?"Late · ":""}${esc(fmtD(m.date))}</span>`)}
  if(o.kind&&!isTeam(m))c.push(`<span class="chip k-${kindOf(m)}">${kindOf(m)==="call"?"Call":"Effort"}</span>`);
  if(o.area)c.push(`<span class="chip">${esc(m.area)}</span>`);
  if(o.who&&isTeam(m))c.push(`<span class="chip">${esc(m.with)}</span>`);
  if(isTeam(m)&&m.sent===false&&open(m))c.push('<span class="chip send">Not sent</span>');
  if(m.recur)c.push(`<span class="chip">↻ ${esc(m.recur)}</span>`);
  if(stale(m)&&!o.nostale)c.push('<span class="chip stale">No update 10+ days</span>');
  if(m.focus&&m.focus<T&&open(m))c.push('<span class="chip">Carried over</span>');
  if(m.status==="hold")c.push('<span class="chip">On hold</span>');
  return c.join("");
}
function row(m,o={}){
  const lead=o.chase?`<b>${esc(m.with)}</b> · `:o.lead&&m.contact&&!String(m.title).toLowerCase().includes(String(m.contact).toLowerCase())?`<b>${esc(m.contact)}</b> · `:"";
  const ln=lastNote(m);
  let act="";
  if(o.move&&!isTeam(m))act=`<div class="act">${acts(m)}</div>`;
  if(o.chase){const p=phone(m.with);const txt=hi(m.with)+" "+TPL("open")+" Any update on "+m.title+"? Please let me know where it stands. Thanks!";act=`<div class="act">${p?`<a class="btn wa sm" href="https://wa.me/${p}?text=${encodeURIComponent(txt)}" data-chased="${esc(m.id)}">Ask</a>`:`<button class="btn ghost sm" data-chasecopy="${esc(m.id)}">Ask</button>`}</div>`}
  if(o.send&&m.sent===false){const w=waLink(m.with,[m]);act=`<div class="act">${w.href?`<a class="btn wa sm" href="${esc(w.href)}" data-sent="${esc(m.id)}">Send</a>`:`<button class="btn ghost sm" data-copysend="${esc(m.id)}">Copy</button>`}</div>`}
  if(selMode)act="";
  const tk=selMode&&open(m)?`<button class="tick" data-sel="${esc(m.id)}" aria-label="Select: ${esc(m.title)}" aria-pressed="${sel.has(m.id)}"><span class="box ${sel.has(m.id)?"on":""}">✓</span></button>`:"";
  return `<div class="row ${late(m)?"over":""} ${m.status==="done"?"closed":""} ${sel.has(m.id)?"picked":""}">
  ${tk||`<button class="tick" data-done="${esc(m.id)}" aria-label="${m.status==="done"?"Reopen":"Mark done"}: ${esc(m.title)}"><span>✓</span></button>`}
  <button class="body" data-open="${esc(m.id)}"><span class="t">${lead}${esc(m.title)}</span>${m.next?`<span class="nx">→ ${esc(m.next)}</span>`:""}${ln?`<span class="last">${esc(ln)}</span>`:""}<span class="meta">${chips(m,o)}</span></button>${act}</div>`;
}
const list=(arr,o={})=>arr.length?`<div class="list">${arr.sort(ord).map(m=>row(m,o)).join("")}</div>`:`<div class="empty">${o.none||"Nothing here."}</div>`;
function grouped(arr,f,o,order,hdr){
  if(!arr.length)return `<div class="empty">${o.none||"Nothing here."}</div>`;
  const g=by(arr,f);const keys=[...g.keys()].sort((a,b)=>order?((order.indexOf(a)+1||99)-(order.indexOf(b)+1||99)):0);
  return keys.map(k=>`<div class="grp"><span>${esc(k)} · ${g.get(k).length}</span>${hdr?hdr(k,g.get(k)):""}</div>`+list(g.get(k),o)).join("");
}
const evRow=e=>`<button class="ev ${e.date===T?"today":""}" data-ev="${esc(e.id)}"><span class="d">${esc(fmtW(e.date))}<small>${esc(rel(e.date))}${e.time?" · "+esc(e.time):""}</small></span><span class="o">${esc(e.title)}</span><span class="m">${esc([e.type,e.area,e.where].filter(Boolean).join(" · "))}</span></button>`;

/* views */
const BLOCKS=()=>{const base=(Array.isArray(CFG.blocks)&&CFG.blocks.length?CFG.blocks:DEF_BLOCKS);
  const hid=new Set(CFG.hidden||[]);
  const extra=TEAM.filter(n=>!hid.has(n)&&!base.some(b=>b[0]===n)&&M.some(m=>open(m)&&m.with===n)).map(n=>[n,"person"]);
  const ex2=AREAS().filter(a=>!hid.has(a)&&!base.some(b=>b[0]===a)&&M.some(m=>open(m)&&m.area===a)).map(a=>[a,"biz"]);
  return base.concat(ex2,extra)};
const inBlock=(b,m)=>isMoney(m)?false:b[1]==="biz"?m.area===b[0]:(m.with===b[0]||(!isTeam(m)&&String(m.contact||"").toLowerCase().includes(b[0].toLowerCase())));
const quad=(b,x)=>{x=x.filter(m=>!later(m));const meL=b[1]==="biz"?x.filter(m=>!isTeam(m)):x.filter(m=>m.with!==b[0]),tmL=b[1]==="biz"?x.filter(isTeam):x.filter(m=>m.with===b[0]);
  const k=(l,t)=>l.filter(m=>kindOf(m)===t);return{mc:k(meL,"call"),me:k(meL,"effort"),tm:tmL}};
let arr=false,dragN="",qq="";
function tile(b){
  const x=M.filter(m=>open(m)&&inBlock(b,m));const L=x.filter(late).length;const q=quad(b,x);
  const ev=b[1]==="biz"?E.filter(e=>e.area===b[0]&&e.date>=T).sort((a,c)=>a.date.localeCompare(c.date))[0]:null;
  const kind=b[1]==="person"?"Person":KEYC.has(b[0])?"Key client":"Business";
  const nb=n=>`<b class="${n?"":"z"}">${n}</b>`;
  const inner=`<span class="tn">${esc(b[0])}<span class="tk">${kind}</span></span>
   <span class="tm2"><span class="lb">${b[1]==="person"?"To discuss":"On me"}</span>${nb(q.mc.length)}<span class="hc">call</span><span class="sep">·</span>${nb(q.me.length)}<span class="he">effort</span></span>
   <span class="tm2"><span class="lb">${b[1]==="person"?"Assigned":"On team"}</span>${nb(q.tm.length)}<span>task${q.tm.length===1?"":"s"}</span></span>
   ${L?`<span class="chip late" style="align-self:flex-start">${L} late</span>`:""}
   ${ev?`<span class="tp" style="color:var(--accent)">${esc(fmtW(ev.date))} – ${esc(ev.title)}</span>`:""}`;
  const cls=`tile ${b[1]==="person"?"t-person":KEYC.has(b[0])?"t-key":"t-biz"}`;
  if(arr)return `<div class="${cls}" draggable="true" data-drag="${esc(b[0])}">${inner}<span class="mv"><button data-mvb="${esc(b[0])}|-1" aria-label="Move ${esc(b[0])} earlier">‹ Move</button><button data-mvb="${esc(b[0])}|1" aria-label="Move ${esc(b[0])} later">Move ›</button><button data-delb="${esc(b[0])}" class="del" aria-label="Delete block ${esc(b[0])}">Delete</button></span></div>`;
  return `<button class="${cls}" data-blk="${esc(b[0])}">${inner}</button>`;
}
function miniRow(m,o){
  const l=late(m);const lead=o.who?`<b>${esc(m.with)}</b> · `:(o.lead&&m.contact&&!String(m.title).toLowerCase().includes(String(m.contact).toLowerCase())?`<b>${esc(m.contact)}</b> · `:"");
  const ac=acts(m);const am=amtOf(m);
  const dn=m.status==="done";
  return `<div class="mr ${l?"over":""} ${ac?"hasact":""} ${dn?"closed":""}">${selMode&&open(m)?`<button class="mt" data-sel="${esc(m.id)}" aria-pressed="${sel.has(m.id)}" aria-label="Select: ${esc(m.title)}"><span class="sbx ${sel.has(m.id)?"on":""}">${sel.has(m.id)?"✓":""}</span></button>`:`<button class="mt" data-done="${esc(m.id)}" aria-label="${dn?"Reopen":"Mark done"}: ${esc(m.title)}" title="${dn?"Reopen "+esc(code(m)||m.title):"Mark done"}"><span>${dn?"✓":""}</span></button>`}<button class="mb" data-open="${esc(m.id)}">${dn&&code(m)?`<span class="ch2 tcode">${esc(code(m))}</span> `:""}${lead}${esc(m.title)}${m.p==="P1"?'<span class="ch2 p">P1</span>':""}${m.hold?`<span class="ch2 hld">on hold${m.holdWhy?" · "+esc(m.holdWhy):""} · check ${esc(fmtD(m.hold))}</span>`:m.date?`<span class="ch2 ${l?"l":""}">${l?"late ":""}${esc(fmtD(m.date))}</span>`:""}${isTeam(m)&&m.sent===false?'<span class="ch2 s">not sent</span>':""}${o.kind?`<span class="ch2 ${kindOf(m)==="call"?"kc":"ke"}">${kindOf(m)==="call"?"call":"effort"}</span>`:""}${o.area?`<span class="ch2">${esc(m.area)}</span>`:""}${m.book?`<span class="ch2 bk">${esc(m.book)}</span>`:""}${am?`<span class="ch2 a">₹${esc(inr(am))}</span>`:""}${m.wait&&!isTeam(m)?`<span class="ch2 w">waiting on ${esc(m.wait)}</span>`:""}${isTeam(m)&&m.rem?`<span class="ch2 ${m.rem>=3?"l":""}">reminded ${m.rem}×</span>`:""}${o.note&&lastNote(m)?`<span class="mnote">${esc(lastNote(m))}</span>`:""}</button>${ac}</div>`;
}
function fsec(cls,label,arr,o){
  if(!arr.length)return `<div class="fs fz"><div class="fsh ${cls}" style="width:100%"><span>${label}</span><i>none</i></div></div>`;
  return `<div class="fs"><div class="fsh ${cls}"><span>${label}</span><i>${arr.length}</i></div><div class="fl">${arr.sort(ord).map(m=>miniRow(m,o)).join("")}</div>${arr.length>3?`<div class="more2">↓ scroll for all ${arr.length}</div>`:""}</div>`;
}
function ftile(b){
  const x=M.filter(m=>open(m)&&inBlock(b,m));const q=quad(b,x);const L=x.filter(late).length;const isP=b[1]==="person";
  const ev=!isP?E.filter(e=>e.area===b[0]&&e.date>=T).sort((a,c)=>a.date.localeCompare(c.date))[0]:null;
  const kind=isP?"Person":KEYC.has(b[0])?"Key client":b[0]==="Personal"?"Home & self":"Business";
  return `<div class="ftile ${isP?"t-person":KEYC.has(b[0])?"t-key":"t-biz"}">
   <button class="fhead" data-blk="${esc(b[0])}"><b>${esc(b[0])}</b><span>${kind}${L?` · <span style="color:var(--bad);font-size:12px">${L} late</span>`:""} · open ›</span></button>
   ${ev?`<div class="fev">${esc(fmtW(ev.date))} – ${esc(ev.title)}</div>`:""}
   ${fsec("c",isP?"Take up with "+esc(b[0])+" – call":"On me – call",q.mc,{lead:!isP})}
   ${fsec("e",isP?"Take up – effort":"On me – effort",q.me,{})}
   ${fsec("t",isP?"Assigned to "+esc(b[0]):"On team",q.tm,{who:!isP})}
   ${(()=>{const lt=x.filter(later);return lt.length?`<button class="lat" data-blk="${esc(b[0])}">⏳ ${lt.length} follow-up${lt.length>1?"s":""} later · next ${esc(fmtD(lt.sort((a,c)=>a.date.localeCompare(c.date))[0].date))}</button>`:""})()}
</div>`;
}
function vSum(){
  const C=mine("call"),F=mine("effort"),Tm=team(),L=W().filter(m=>open(m)&&late(m));
  const A=AREAS().filter(a=>W().some(m=>open(m)&&m.area===a));
  W().filter(m=>open(m)&&m.area&&!A.includes(m.area)).forEach(m=>{if(!A.includes(m.area))A.push(m.area)});
  const LT=laterL();const src={call:C,effort:F,team:Tm,late:L,later:LT};const nm={call:"Calls on me",effort:"Effort on me",team:"With team",late:"Late",later:"Follow-ups later"};
  const cnt=(arr,a)=>arr.filter(m=>m.area===a).length;
  const isO=(a,c)=>sumO&&sumO.a===a&&sumO.c===c;
  const cellB=(a,c,n,cls)=>`<td><button class="${n?cls:"z"} ${isO(a,c)?"sel":""}" ${n?`data-so="${esc(a)}|${c}"`:"disabled"} aria-expanded="${isO(a,c)}" aria-label="${esc(a)} ${c} ${n}">${n||"·"}</button></td>`;
  const rowsOf=(arr,o)=>arr.sort(ord).map(m=>miniRow(m,o)).join("");
  const sec=(cls,label,arr,o)=>arr.length?`<div class="fsh ${cls}" style="margin-top:6px"><span>${label}</span><i>${arr.length}</i></div>${rowsOf(arr,o)}`:"";
  const det=()=>{if(!sumO)return"";const {a,c}=sumO;const fa=x=>a?x.filter(m=>m.area===a):x;
    let body;
    if(!c)body=sec("c","Call",fa(C),{lead:1})+sec("e","Effort",fa(F),{})+sec("t","Team",fa(Tm),{who:1});
    else if(c==="team")body=rowsOf(fa(Tm),{who:1,area:!a});
    else body=rowsOf(fa(src[c]),{lead:c==="call",who:c==="late",area:!a});
    const n=!c?fa(C).length+fa(F).length+fa(Tm).length:fa(src[c]).length;
    return `<div class="dxp" id="dxp"><div class="dxh"><span>${a?esc(a)+(c?" – ":""):""}${c?nm[c]:a?"":""} · ${n}</span><button data-so="" aria-label="Close">✕</button></div><div class="dxl">${body||'<div class="hint">Nothing here.</div>'}</div></div>`};
  const rows=A.map(a=>`<tr class="${sumO&&sumO.a===a?"on":""}"><td class="a"><button class="${isO(a,"")?"sel":""}" data-so="${esc(a)}|">${esc(a)}</button></td>${cellB(a,"call",cnt(C,a),"cc")}${cellB(a,"effort",cnt(F,a),"ce")}${cellB(a,"team",cnt(Tm,a),"ct")}${cellB(a,"late",cnt(L,a),"cl")}</tr>${sumO&&sumO.a===a?`<tr class="dx"><td colspan="5">${det()}</td></tr>`:""}`).join("");
  const card=(k,cls,n)=>`<button class="${cls}" data-so="|${k}" aria-expanded="${isO("",k)}" aria-pressed="${isO("",k)}"><b>${n}</b><span>${nm[k]}</span></button>`;
  const board=()=>{
    const grpArea=(arr,o)=>{const g=new Map();arr.sort(ord).forEach(m=>{const k=m.area||"Other";if(!g.has(k))g.set(k,[]);g.get(k).push(m)});
      return [...g.entries()].sort((a,b)=>A.indexOf(a[0])-A.indexOf(b[0])).map(([k,x])=>`<div class="bg"><span>${esc(k)}</span><span>${x.length}</span></div>${x.map(m=>miniRow(m,o)).join("")}`).join("")};
    const grpWho=arr=>{const g=new Map();arr.sort(ord).forEach(m=>{if(!g.has(m.with))g.set(m.with,[]);g.get(m.with).push(m)});
      return [...g.entries()].sort((a,b)=>b[1].length-a[1].length).map(([k,x])=>`<div class="bg"><span>${esc(k)}</span><span>${x.length}</span></div>${x.map(m=>miniRow(m,{area:1})).join("")}`).join("")};
    const colOn=sumF.c||"call";
    const col3=(cls,k,title,arr,body)=>`<div class="bcol ${cls}" ${colOn!==k?"data-off":""}><h3><span>${title}</span><i>${arr.length}</i></h3><div class="bsc">${arr.length?body:'<div class="hint">Nothing here.</div>'}</div></div>`;
    return `<div class="bsw">${[["call","Calls",C],["effort","Effort",F],["team","Team",Tm]].map(([k,t,x])=>`<button data-bcol="${k}" aria-pressed="${colOn===k}">${t} · ${x.length}</button>`).join("")}</div>
    <div class="brd">${col3("c","call","Calls on me",C,grpArea(C,{lead:1}))}${col3("e","effort","Effort on me",F,grpArea(F,{}))}${col3("t","team","With team",Tm,grpWho(Tm))}</div>`};
  return `<div class="sk">${card("call","c",C.length)}${card("effort","e",F.length)}${card("team","t",Tm.length)}${card("late","l",L.length)}</div>
  ${sumO&&!sumO.a?det():""}
  <div class="sbar"><span class="hint">${LT.length?`<button class="lat" data-so="|later" style="display:inline-block;margin-right:8px">⏳ ${LT.length} follow-ups later</button>`:""}Tap any number to see those tasks – tap outside to close.</span><button class="btn ${sumAll?"":"ghost"} sm" data-sumall="1">${sumAll?"Close all":"Open all"}</button></div>
  ${sumAll?board():""}
  <table class="smx"><thead><tr><th>Area</th><th>Call</th><th>Effort</th><th>Team</th><th>Late</th></tr></thead><tbody>${rows}</tbody>
   <tfoot><tr><td>Total</td><td class="cc">${C.length}</td><td class="ce">${F.length}</td><td class="ct">${Tm.length}</td><td class="cl">${L.length}</td></tr></tfoot></table>`;
}
/* ---------- Messages ---------- */
const DESK="https://claude.ai/artifact/DNsBNvAP2AoJuv6XSXtieR";
const code=m=>m.no?(isTeam(m)?"T":"A")+m.no:"";
let numbering=false,cfgIn=false,msgP="",msgOpen="";
async function ensureNos(){
  if(numbering||!db||!cfgIn)return;  /* cfgIn: never write config/main before it has loaded, or the seq write wipes it */
  const need=M.filter(m=>m.status!=="done"&&!m.no);if(!need.length)return;numbering=true;
  let n=Math.max(CFG.seq||0,...M.map(m=>+m.no||0));
  try{for(const m of need.sort((a,b)=>String(a.updated||"").localeCompare(String(b.updated||"")))){n++;m.no=n;await db.collection("matters").doc(m.id).update({no:n})}
    await db.doc("config/main").set(Object.assign({},CFG,{seq:n}))}catch(e){fail(e)}
  numbering=false;
}
const dueTag=m=>m.date?(late(m)?" · "+(-days(m.date))+" day"+(-days(m.date)>1?"s":"")+" late":m.date===T?" · due today":" · due "+fmtD(m.date)):"";
const cl=m=>(code(m)?code(m)+" ":"")+m.title+(m.next&&m.next!==m.title&&!isTeam(m)?" → "+m.next:"");
const updToday=m=>String(m.notes||"").startsWith(fmtD(T)+":");
const doneToday=()=>W().filter(m=>m.status==="done"&&String(m.updated||"").slice(0,10)===T);
const top3=()=>{const f=focusList().filter(m=>!isTeam(m));return (f.length?f:mine().filter(m=>m.p==="P1").sort(ord)).slice(0,3)};
const greet=()=>{const h=new Date().getHours();return h<12?"Good morning":h<17?"Good afternoon":"Good evening"};
const dayLine=d=>parse(d).toLocaleDateString("en-IN",{weekday:"short",day:"numeric",month:"short"});
function msgBrief(){
  const t3=top3(),ids=new Set(t3.map(m=>m.id));let L=[`${greet()}, Ankit – ${dayLine(T)}`];
  if(t3.length)L.push("","⭐ *TOP 3*",...t3.map(m=>cl(m)+dueTag(m)));
  const ev=E.filter(e=>e.date===T).sort((a,b)=>(a.time||"").localeCompare(b.time||""));
  if(ev.length)L.push("","📅 *TODAY*",...ev.map(e=>(e.time?e.time+" ":"")+e.title+(e.where?" – "+e.where:"")));
  const C=mine("call").filter(m=>!ids.has(m.id)).sort(ord),F=mine("effort").filter(m=>!ids.has(m.id)).sort(ord);
  if(C.length){L.push("",`📞 *CALLS (${C.length})*`);C.slice(0,8).forEach(m=>{let n=whoFor(m);if(n&&String(m.title).toLowerCase().includes(n.toLowerCase()))n="";L.push(`${code(m)?code(m)+" ":""}${n?n+" – ":""}${m.title}${m.area&&!String(m.title).includes(m.area)?" ("+m.area+")":""}${dueTag(m)}`)});if(C.length>8)L.push(`+${C.length-8} more in Desk`)}
  if(F.length){L.push("",`✍️ *EFFORT (${F.length})*`);F.slice(0,5).forEach(m=>L.push(cl(m)+dueTag(m)));if(F.length>5)L.push(`+${F.length-5} more in Desk`)}
  const tm=team().filter(m=>m.date&&m.date<=T);
  if(tm.length){L.push("","👥 *TEAM – DUE OR LATE*");[...by(tm,m=>m.with)].forEach(([n,x])=>L.push(`${n} – `+x.sort(ord).map(m=>code(m)+(late(m)?" ("+(-days(m.date))+"d late)":"")).join(", ")))}
  const ch=team().filter(m=>m.date&&days(m.date)<=-2);
  if(ch.length){L.push("","⚠️ *CHASE*",...ch.slice(0,5).map(m=>`${m.with} – ${cl(m)}${dueTag(m)}`))}
  const lt=laterL().filter(m=>m.date===addD(T,1));if(lt.length)L.push("",`⏳ Back tomorrow: ${lt.map(code).join(", ")}`);
  L.push("","Reply in Desk: done · new date · → team","All tasks: "+DESK);return L.join("\n");
}
function msgWrap(){
  const d=doneToday();let L=[`${greet()}, Ankit – ${dayLine(T)}`,""];
  L.push(d.length?`✅ *DONE TODAY: ${d.length}* – ${d.map(m=>code(m)||m.title).join(", ")}`:"Nothing closed today.");
  const still=[...top3(),...mine("call").filter(m=>m.date&&m.date<=T)].filter((m,i,a)=>a.findIndex(x=>x.id===m.id)===i);
  if(still.length){L.push("","⏳ *STILL OPEN FROM TODAY*",...still.slice(0,8).map(m=>cl(m)+dueTag(m)));if(still.length>8)L.push(`+${still.length-8} more`)}
  const tp=[...by(team().concat(d.filter(isTeam)),m=>m.with)];const silent=[];const lines=[];
  tp.forEach(([n,x])=>{const c=x.filter(m=>m.status==="done").length,u=x.filter(m=>open(m)&&updToday(m)).length,due=x.filter(m=>open(m)&&m.date&&m.date<=T&&!updToday(m));
    if(c||u)lines.push(`${n} – ${c?c+" closed":""}${c&&u?", ":""}${u?u+" updated":""}`);if(due.length)silent.push(`${n} (${due.map(code).join(", ")})`)});
  if(lines.length||silent.length){L.push("","👥 *TEAM TODAY*",...lines);if(silent.length)L.push("No update: "+silent.join(", "))}
  const tmr=addD(T,1),ev=E.filter(e=>e.date===tmr).sort((a,b)=>(a.time||"").localeCompare(b.time||""));
  const tb=W().filter(m=>open(m)&&!isTeam(m)&&m.date===tmr);
  if(ev.length||tb.length){L.push("","➡️ *TOMORROW FIRST*",...ev.slice(0,3).map(e=>(e.time?e.time+" ":"")+e.title),...tb.slice(0,3).map(cl))}
  L.push("","Desk: "+DESK);return L.join("\n");
}
function msgPerson(n,kind){
  const x=team().filter(m=>m.with===n).sort(ord);let items,head,foot="Whenever one is done, just reply with its number and “done” (e.g. “"+(x[0]?code(x[0]):"T1")+" done”), or a new date if it needs more time. Thanks!";
  if(kind==="new"){items=x.filter(m=>m.sent===false);head=hi(n)+" "+TPL("open")+"\n\n"+(items.length>1?"A few new things for you:":"One new thing for you:")+"\n"}
  else if(kind==="today"){items=x.filter(m=>m.sent===false||(m.date&&m.date<=T));head=greet()+" "+ji(n)+", "+TPL("open")+"\n\nThese are lined up with you for today:\n"}
  else if(kind==="chase"){items=x.filter(m=>m.sent!==false&&m.date&&m.date<=T&&!updToday(m));head=hi(n)+" "+TPL("open")+"\n\nJust checking on these – I haven't heard back yet:\n";foot="A quick “done” or a new date for each would really help. Thanks!"}
  else{items=x.slice().sort((a,b)=>String(a.updated||"").localeCompare(String(b.updated||"")));head=greet()+" "+ji(n)+", "+TPL("open")+"\n\nHere's everything open with you this week ("+items.length+"):\n";foot="Do share an update on whichever has moved. Thanks!"}
  if(!items.length)return {items,txt:""};
  const lines=items.map((m,i)=>`${i+1}. ${what(m)}${m.p==="P1"&&kind!=="week"?" (a bit urgent)":""}${dueTag(m)}${code(m)?" ["+code(m)+"]":""}`);
  return {items,txt:head+"\n"+lines.join("\n\n")+"\n\n"+foot};
}
const waTo=(num,txt)=>"https://wa.me/"+(num||"")+"?text="+encodeURIComponent(txt);
function vMsg(){
  ensureNos();
  const my=String(CFG.myph||"").replace(/\D/g,"");
  const card=(key,title,sub,txt,num,extra)=>{const o=msgOpen===key;return `<div class="mcard ${txt?"":"off"}"><div class="mch"><div><b>${title}</b><small>${sub}</small></div>
    <div class="mbt">${txt?`<button class="btn ghost sm" data-mprev="${esc(key)}" aria-expanded="${o}">${o?"Hide":"Preview"}</button><button class="btn ghost sm" data-copytxt="${esc(txt)}">Copy</button><a class="btn wa sm" href="${esc(waTo(num,txt))}" ${extra||""}>${IC.wa} WhatsApp</a>`:'<span class="hint">Nothing to send</span>'}</div></div>
    ${o&&txt?`<pre class="mpre">${esc(txt)}</pre>`:""}</div>`};
  const people=TEAM.filter(n=>team().some(m=>m.with===n));
  const types=[["new","New tasks","assigned, not sent yet"],["today","Today's list","due today, late or new"],["chase","Evening chase","due, no update today"],["week","Weekly list","everything open"]];
  const grid=people.map(n=>{const p=phone(n);return `<tr><th><button class="lnk" data-mperson="${esc(n)}">${esc(n)}</button>${p?"":`<small class="nop">no number</small>`}</th>${types.map(([k])=>{const r=msgPerson(n,k);return `<td>${r.items.length?`<a class="ib wa big" href="${esc(waTo(p,r.txt))}" data-msend="${esc(n)}|${k}" title="${esc(n)} – ${k}">${IC.wa}<i>${r.items.length}</i></a>`:'<span class="z">·</span>'}</td>`}).join("")}</tr>`}).join("");
    return `<div class="msgw">
  <div class="sect" style="margin-top:0">For me</div>
  ${my?"":`<div class="panel" style="margin-bottom:10px"><label class="lbl" for="myph" style="margin-top:0">Your WhatsApp number – so these open your own chat (“Message yourself”)</label><div style="display:flex;gap:6px;align-items:center"><input id="myph" inputmode="numeric" placeholder="91XXXXXXXXXX" style="max-width:220px"><button class="btn sm" id="saveMy">Save</button></div><p class="hint" style="margin:6px 2px 0">Without it, WhatsApp asks which chat to send to.</p></div>`}
  ${card("brief","Morning brief","top 3, today, calls, effort, team due, chase",msgBrief(),my)}
  ${card("wrap","Evening wrap","done today, still open, team replies, tomorrow",msgWrap(),my)}
  <div class="sect">For team <small style="text-transform:none;letter-spacing:0;font-weight:400">– tap a green button to open WhatsApp with the message ready</small></div>
  <div class="panel" style="padding:0;overflow-x:auto"><table class="mgrid"><thead><tr><th>Person</th>${types.map(([k,t,sub])=>`<th>${t}<small>${sub}</small></th>`).join("")}</tr></thead><tbody>${grid||'<tr><td colspan="5" class="hint">Nothing with the team.</td></tr>'}</tbody></table></div>
  <div class="sect">Every team message <small style="text-transform:none;letter-spacing:0;font-weight:400">– preview, copy or send</small></div>
  <div class="bar" style="margin-bottom:10px">${types.map(([k,t])=>{const all=people.map(n=>msgPerson(n,k).txt).filter(Boolean);return all.length?`<button class="btn ghost sm" data-copytxt="${esc(all.join("\n\n— — —\n\n"))}">Copy all ${t.toLowerCase()} (${all.length})</button>`:""}).join("")}</div>
  ${people.map(n=>{const p=phone(n);const rows=types.map(([k,t,sub])=>{const r=msgPerson(n,k);const key=n+"|"+k,o=msgOpen===key;return r.txt?`<div class="mrow"><div class="mrh"><span><b>${t}</b> <i>${r.items.length}</i></span><span class="mbt"><button class="btn ghost sm" data-mprev="${esc(key)}" aria-expanded="${o}">${o?"Hide":"Preview"}</button><button class="btn ghost sm" data-copytxt="${esc(r.txt)}">Copy</button><a class="btn wa sm" href="${esc(waTo(p,r.txt))}" data-msend="${esc(key)}">${IC.wa}</a></span></div>${o?`<pre class="mpre">${esc(r.txt)}</pre>`:""}</div>`:""}).join("");
    return `<div class="mcard pteam" id="mp-${esc(n.replace(/\W/g,""))}"><div class="mch"><div><b>${esc(n)}</b><small>${p?"+"+esc(p):'<span style="color:var(--bad)">no number – WhatsApp will ask for the chat</span>'}</small></div></div>${rows}</div>`}).join("")}
  <p class="hint" style="margin:14px 2px 0">Sending “New tasks” marks them sent. Other team messages log “reminded on WhatsApp” on each task. Codes (A12, T31) stay fixed, so a reply like “T31 done” points to one task – search the code in Desk.</p></div>`;
}
let srchOn=false;
/* ===== redesign: Today, Clients, People ===== */
const inr=n=>Math.round(n).toLocaleString("en-IN");
const amtOf=m=>{if(m.amt)return +m.amt;if(!/money|potential/i.test(m.area||""))return 0;const t=String(m.title||"");let x=t.match(/₹\s?([\d.]+)\s?(lakh|lac|l)\b/i);if(x)return Math.round(+x[1]*100000);x=t.match(/₹\s?([\d,]+)/);if(x)return +x[1].replace(/,/g,"");x=t.match(/\b(\d+(?:\.\d+)?)\s?k\b/i);return x?Math.round(+x[1]*1000):0};
const isOut=m=>m.out!==undefined?!!m.out:/\b(pay|send|transfer)\b/i.test(m.title)&&!/recover/i.test(m.title);
const lakh=n=>n>=100000?"₹"+(n/100000).toFixed(2).replace(/\.?0+$/,"")+" L":"₹"+(n>=1000?(Math.round(n/100)/10)+"K":n);
const waitL=()=>W().filter(m=>open(m)&&!isTeam(m)&&m.wait);
function todayBuckets(){
  const me=mine().filter(m=>!m.wait&&!m.hold);
  const first=me.filter(m=>m.p==="P1"||late(m)).sort(ord);
  const ids=new Set(first.map(m=>m.id));
  const wait=[...waitL().filter(m=>!m.date||m.date<=T),...mine().filter(m=>m.hold&&!m.wait&&m.hold<=T)].sort(ord);
  const held=mine().filter(m=>m.hold&&!m.wait&&m.hold>T).sort((a,c)=>a.hold.localeCompare(c.hold));
  return {first,wait,held,calls:me.filter(m=>!ids.has(m.id)&&kindOf(m)==="call").sort(ord),effort:me.filter(m=>!ids.has(m.id)&&kindOf(m)!=="call").sort(ord)};
}
const tsec=(cls,title,arr,o)=>arr.length?`<div class="tsec ${cls}"><div class="tsh"><span>${title}</span><i>${arr.length}</i></div>${arr.map(m=>miniRow(m,o||{area:1})).join("")}</div>`:"";
function teamSec(un,only){
  const all=only||team();if(!all.length)return "";
  const ppl=[...by(all,m=>m.with)].map(([n,x])=>({n,x:x.sort(ord),lt:x.filter(late).length,td:x.filter(m=>m.date===T).length,ns:x.filter(m=>m.sent===false).length}))
   .sort((a,c)=>c.lt-a.lt||c.td-a.td||c.x.length-a.x.length);
  const lt=ppl.reduce((s,p)=>s+p.lt,0);
  return `<div class="tsec t"><div class="tsh"><span>With the team${only?" – today":""}</span><span class="rph"><i>${all.length}${only?" due now":" open"}${lt?` · <b style="color:var(--bad)">${lt} late</b>`:""}</i>${ccBar()}</span></div>
   ${ppl.map(p=>{const sx=p.x.filter(m=>m.sent!==false),w=sx.length?mixedLink(p.n,sx):{};const k="P:"+p.n,isO=ccIsOpen(k,p.lt>0||p.ns>0);return `<details class="tmp" data-tmp="${esc(p.n)}" data-tk="${esc(k)}" ${isO?"open":""}><summary><span class="tmn"><span class="tmt"><b>${esc(p.n)}</b><span class="tmc"><span class="ch2">${p.x.length}</span>${p.lt?`<span class="ch2 l">${p.lt} late</span>`:""}${p.td?`<span class="ch2 d">${p.td} today</span>`:""}${p.ns?`<span class="ch2 n">${p.ns} not sent</span>`:""}</span></span><span class="tmq">${esc(p.x[0].title)}${p.x[0].date?` · <span class="${late(p.x[0])?"lt":""}">${esc(fmtD(p.x[0].date))}</span>`:""}${p.x.length>1?` <i>+${p.x.length-1} more</i>`:""}</span></span>${sx.length?`<button class="ib gdn" data-gotreply="${esc(p.n)}" title="${esc(p.n)} says done – close tasks" aria-label="${esc(p.n)} says done – close tasks">✓</button>`:""}${w.href?`<a class="ib wa" href="${esc(w.href)}" data-remind="${esc(p.n)}" title="Chase ${esc(p.n)} on WhatsApp" aria-label="Chase ${esc(p.n)} on WhatsApp">${IC.wa}</a>`:""}<span class="ib tmar" aria-hidden="true">▾</span></summary>
    <div class="tml">${p.x.map(m=>miniRow(m,{})).join("")}</div></details>`}).join("")}
   ${un?`<button class="lat" data-tab="people">${un} new task${un>1?"s":""} not sent yet – open People to send</button>`:""}</div>`;
}
let askHold="",todayF="all";
/* Today answers two questions and nothing else: what do I do next, and what is sitting with
   someone else. One ordered list, split by urgency – never by category, which is what made it
   read as "some calls, some effort, some team". Category is a filter over the same list, and
   every list here is complete: nothing is sliced. */
function vToday(){
  const onMe=mine().filter(m=>!m.wait&&!m.hold).sort(ord);
  const waiting=[...waitL(),...mine().filter(m=>m.hold&&!m.wait)].sort(ord);
  const ahead=laterL();
  const ev=E.filter(e=>e.date===T).sort((a,c)=>(a.time||"").localeCompare(c.time||""));
  const un=team().filter(m=>m.sent===false).length,rq=remQueue().reduce((n,[,x])=>n+x.length,0);
  const tmAll=team();
  /* All-time: every task of his own still open, any date. The team's work is not in this list -
     it has its own block below. All Today is literally today: only what carries today's date. */
  const dueToday=onMe.filter(m=>m.date===T);
  const F={all:dueToday,call:onMe.filter(m=>kindOf(m)==="call"),effort:onMe.filter(m=>kindOf(m)!=="call"),wait:waiting,ahead,pending:W().filter(m=>open(m)&&!isTeam(m)).sort(ord)};
  const shown=F[todayF]||onMe;
  /* Team work that needs him today: not sent yet, late, or due today. The rest is in People and in All-time. */
  const tmNow=tmAll.filter(m=>m.sent===false||late(m)||(m.date&&m.date<=T));
  /* Do first is only his own urgent work – the team's sits under "With the team" */
  const first=shown.filter(m=>!isTeam(m)&&(late(m)||m.p==="P1")).sort(ord);
  const fid=new Set(first.map(m=>m.id)),then=shown.filter(m=>!fid.has(m.id));
  const dn=doneTodayN();

  const sub=[onMe.length?onMe.length+" on you":"",first.length?"<b>"+first.length+" to do first</b>":"",
    waiting.length?waiting.length+" waiting":"",tmAll.length?tmAll.length+" with the team":"",
    rq?"<b>"+rq+" to chase</b>":"",un?un+" to send":""].filter(Boolean).join(" · ");
  const head=`<div class="tdh"><h2>${esc(parse(T).toLocaleDateString("en-IN",{weekday:"long",day:"numeric",month:"long"}))}</h2>
    ${dn?`<span class="dn">${dn} done today</span>`:""}
    <div class="sub" style="flex-basis:100%">${sub||"A clear day."}</div></div>`;

  const chips=[["pending","All-time",F.pending.length],["all","All Today",dueToday.length],["call","Calls",F.call.length],["effort","Effort",F.effort.length],
    ["wait","Waiting",waiting.length],["ahead","Upcoming",ahead.length]];
  const bar=`<div class="hcs">${chips.map(([k,l,n])=>`<button class="hc ${todayF===k?"on":""}" data-tf="${k}" aria-pressed="${todayF===k}">${l} <small>${n}</small></button>`).join("")}</div>`;

  const lbl={all:"due today",call:"calls on you",effort:"effort on you",wait:"waiting on someone else",ahead:"scheduled for later",pending:"still open"}[todayF];
  const rowo=m=>miniRow(m,{area:1,kind:todayF==="all"||todayF==="wait",note:todayF==="wait",who:isTeam(m)});
  /* With urgent work on the default lens, Today is the "Do first" list and nothing else - the
     rest of the day is one chip away, and the chip carries its own count. The section still
     renders when nothing is urgent, so a calm day is not a blank page. */
  const hideThen=todayF==="all"&&first.length>0;
  /* All-time is two blocks and nothing else: every task of his own under "Do first", and the
     team's under "With the team" further down. No urgency split inside his own list - `ord`
     already stands the urgent ones at the top. */
  const flat=todayF==="pending";
  const body=!shown.length
    ?`<div class="empty">Nothing ${esc(lbl)} right now.</div>`
    :flat
    ?`<div class="tsec hot"><div class="tsh"><span>Do first</span><i>${shown.length}</i></div>${shown.map(rowo).join("")}</div>`
    :`${first.length?`<div class="tsec hot"><div class="tsh"><span>Do first</span><i>${first.length}</i></div>${first.map(rowo).join("")}</div>`:""}
      ${then.length&&!hideThen?`<div class="tsec"><div class="tsh"><span>${first.length?"Then":"On you"}${todayF==="ahead"?" – by date":""}</span><i>${then.length}</i></div>${then.map(rowo).join("")}</div>`:""}`;

  const ah=askHold&&M.find(x=>x.id===askHold&&open(x)&&!x.hold);
  const ahb=ah?`<div class="askh"><span>Sent – now waiting on a reply for <b>${esc(ah.title)}</b>?</span><span class="bar" style="margin:0"><button class="btn sm" data-holdq="${esc(ah.id)}|2">Hold 2 days</button><button class="btn ghost sm" data-hold="${esc(ah.id)}">Other…</button><button class="btn ghost sm" data-holdno="1">No</button></span></div>`:"";
  const clrAsk=rpClr&&Date.now()-rpClr<6000;
  const rps=RP.length?`<div class="tsec rpc"><div class="tsh"><span>Replies to check</span><span class="rph"><i>${RP.length}</i>${RP.length>1?`<button class="btn ${clrAsk?"bad":"ghost"} sm" data-rpall="1">${clrAsk?"Clear all "+RP.length+"?":"Clear all"}</button>`:""}</span></div>${RP.map(r=>{const ms=(r.codes||[]).map(byBcode).filter(Boolean),op=rpOpen===r.id;return `<div class="rpi"><div><b>${esc(r.name||r.phone)}</b> <small class="hint">${esc(fmtD((r.at||"").slice(0,10)||T))}</small></div><div class="rpx">“${esc(r.text||(r.media||[]).join(", ")||"(no text)")}”</div>${r.replied?`<div class="rpy">You replied: “${esc(r.replied)}”</div>`:""}<div class="bar" style="margin:6px 0 0">${ms.map(m=>open(m)?`<button class="btn sm" data-rpd="${esc(r.id)}|${esc(m.id)}">✓ ${esc(m.title.slice(0,34))}</button>`:`<span class="ch2">done: ${esc(m.title.slice(0,24))}</span>`).join("")}${r.phone?`<button class="btn ghost sm" data-rpr="${esc(r.id)}" aria-expanded="${op}">${op?"Cancel":"Reply"}</button>`:""}<button class="btn ghost sm" data-rpx="${esc(r.id)}">Clear</button></div>${op?`<div class="rpw"><textarea data-rpt="${esc(r.id)}" rows="2" placeholder="Reply to ${esc(r.name||r.phone)}…" aria-label="Reply to ${esc(r.name||r.phone)}">${esc(rpDraft[r.id]||"")}</textarea><div class="bar" style="margin:6px 0 0"><button class="btn sm" data-rps="${esc(r.id)}">Send</button></div></div>`:""}</div>`}).join("")}</div>`:"";

  const sun=parse(T).getDay()===0;
  const wk=addD(T,-6),doneW=W().filter(m=>m.status==="done"&&m.updated&&m.updated.slice(0,10)>=wk).length,stl=W().filter(stale).length;
  const review=`<details class="tsec rv" ${sun?"open":""}><summary><b>Weekly review</b> <span class="hint">${sun?"– it's Sunday, 20 minutes":"– do it on Sunday"}</span></summary>
   <div class="stats4" style="margin:10px 0"><div><b>${doneW}</b><span>done this week</span></div><div><b style="color:var(--bad)">${W().filter(late).length}</b><span>late</span></div><div><b style="color:var(--warn)">${stl}</b><span>no update 10+ days</span></div><div><b>${un}</b><span>not sent</span></div></div>
   <ol class="steps"><li>Empty your head into the + button – everything not yet written down.</li><li>Go through late tasks: new date, hand over, or delete.</li><li>Open People: send what's unsent, remind who's quiet.</li><li>Check Money: chase the two biggest recoveries.</li><li>Look at next week in Calendar.</li></ol>
   <button class="btn ghost sm" data-tab="all">See all tasks, late and stale</button></details>`;
  const my=String(CFG.myph||"").replace(/\D/g,"");
  return `${rps}${ahb}${head}
  ${ev.length?`<div class="agenda" style="margin-bottom:12px">${ev.map(evRow).join("")}</div>`:""}
  ${bar}${body}
  ${remQueue().length?`<button class="lat" data-tab="people" style="margin:0 0 10px;border-color:var(--bad);color:var(--bad)">${remQueue().map(([n,x])=>esc(n)+" ("+x.length+")").join(", ")} – due a reminder, open People</button>`:""}
  ${teamSec(un,todayF==="pending"?null:tmNow)}
  ${review}
  <div class="brf"><button class="btn ${selMode?"":"ghost"} sm" data-selmode="1">${selMode?"Cancel select":"Select several"}</button><span>Brief to my WhatsApp</span><a class="btn ghost sm" href="${esc(waTo(my,msgBrief()))}">Morning</a><a class="btn ghost sm" href="${esc(waTo(my,msgWrap()))}">Evening wrap</a></div>`;
}
let openC=new Set((()=>{try{return JSON.parse(localStorage.getItem("ad.openC")||"[]")}catch(e){return[]}})());
/* A card is open when it is in openC, or when nothing was said about it and it is hot. "!name" = shut on purpose. */
const ccSave=()=>{try{localStorage.setItem("ad.openC",JSON.stringify([...openC]))}catch(e){}};
const ccIsOpen=(k,hot)=>openC.has(k)||(!openC.has("!"+k)&&!!hot);
const ccToggle=(k,hot)=>{const o=ccIsOpen(k,hot);openC.delete(k);openC.delete("!"+k);if(!o)openC.add(k);else if(hot)openC.add("!"+k);ccSave()};
const ccKeys=()=>tab==="people"?pplKeys():tab==="today"?[...new Set(team().map(m=>"P:"+m.with))]:BLOCKS().map(b=>b[0]);
const shrinkAll=()=>{ccKeys().forEach(k=>{openC.delete(k);openC.add("!"+k)});ccSave()};
const expandAll=()=>{ccKeys().forEach(k=>{openC.delete("!"+k);openC.add(k)});ccSave()};
const ccBar=()=>`<span class="sectbtn"><button class="btn ghost sm" data-ccall="shrink">Shrink all</button><button class="btn ghost sm" data-ccall="expand">Expand all</button></span>`;
function clientScore(b){const x=M.filter(m=>open(m)&&inBlock(b,m));return x.filter(m=>m.p==="P1"&&!later(m)).length*3+x.filter(late).length*4+x.filter(m=>!later(m)).length*0.1}
function ccard(b){
  const n=b[0],x=M.filter(m=>open(m)&&inBlock(b,m));
  const now=x.filter(m=>!later(m)),me=now.filter(m=>!isTeam(m)&&!m.wait),wt=x.filter(m=>!isTeam(m)&&m.wait),tm=x.filter(isTeam),lt=x.filter(m=>later(m)&&!m.wait);
  const hot=me.filter(m=>m.p==="P1"||late(m)).length+tm.filter(late).length;
  const ev=E.filter(e=>e.area===n&&e.date>=T).sort((a,c)=>a.date.localeCompare(c.date))[0];
  const rec=x.filter(m=>!isOut(m)).reduce((s,m)=>s+amtOf(m),0),pay=x.filter(isOut).reduce((s,m)=>s+amtOf(m),0);
  const cnt=me.length+wt.length+tm.length,isO=openC.has(n);
  const line=cnt?[me.length?me.length+" on me":"",wt.length?wt.length+" waiting":"",tm.length?tm.length+" with team":"",lt.length?lt.length+" later":""].filter(Boolean).join(" · "):(lt.length?lt.length+" later":"Nothing open");
  const extra=[ev?esc(fmtW(ev.date))+" · "+esc(ev.title):"",rec?(/potential/i.test(n)?lakh(rec)+" in pipeline":lakh(rec)+" to recover"):"",pay?lakh(pay)+" to pay":""].filter(Boolean).join(" · ");
  const byP=[...by(tm,m=>m.with)];
  return `<div class="cc ${hot?"hot":""} ${cnt?"":"calm"}"><button class="cch2" data-cc="${esc(n)}" aria-expanded="${isO&&cnt>0}"><span class="ccn">${esc(n)}</span>${hot?`<span class="ch2 p">${hot} urgent</span>`:"<span></span>"}<span class="ccv">${cnt?(isO?"▾":"▸"):""}</span><span class="ccl">${line}</span>${extra?`<span class="cce">${extra}</span>`:""}</button>
   ${isO&&cnt?`<div class="ccb">${me.length?`<div class="tsh"><span>On me</span><i>${me.length}</i></div>${me.sort(ord).slice(0,8).map(m=>miniRow(m,{lead:1})).join("")}${me.length>8?`<button class="lat" data-blk="${esc(n)}">+${me.length-8} more – open full view</button>`:""}`:""}
   ${wt.length?`<div class="tsh w"><span>Waiting on</span><i>${wt.length}</i></div>${wt.sort(ord).map(m=>miniRow(m,{})).join("")}`:""}
   ${byP.map(([p,y])=>`<div class="tsh t"><span>${esc(p)}</span><i>${y.length}</i></div>${y.sort(ord).map(m=>miniRow(m,{})).join("")}`).join("")}
   ${lt.length?`<div class="lat" style="cursor:default">⏳ ${lt.length} later · next ${esc(fmtD(lt.sort((a,c)=>a.date.localeCompare(c.date))[0].date))}</div>`:""}
   <button class="btn ghost sm" data-blk="${esc(n)}" style="margin-top:8px">Full view of ${esc(n)} ›</button></div>`:""}</div>`;
}
const BOOKS=()=>AREAS().filter(a=>!/^(money|personal|potential work|growth)$/i.test(String(a).trim()));
const isMoneyArea=a=>/^(money|potential work|growth)$/i.test(String(a||"").trim());
const isPipe=m=>/potential/i.test(m.area||"");
const mSum=a=>a.reduce((s,m)=>s+amtOf(m),0);
const mSrt=a=>a.slice().sort((x,y)=>(late(y)-late(x))||((x.p==="P1"?0:1)-(y.p==="P1"?0:1))||amtOf(y)-amtOf(x));
const mSec=(cls,title,arr,sub)=>`<div class="tsec ${cls}"><div class="tsh"><span>${title}</span><i>${lakh(mSum(arr))} · ${arr.length}</i></div>${sub?`<p class="hint" style="margin:-2px 2px 6px">${sub}</p>`:""}${arr.length?mSrt(arr).map(m=>miniRow(m,{lead:1})).join(""):'<div class="hint" style="padding:6px 2px">Nothing here.</div>'}</div>`;
/* The totals strip and the "whose money" rows live here once, so the Money page and Glance's
   money lens show the same figures in the same shapes instead of two designs for one set of numbers. */
const mTot=(rec,pay)=>`<div class="ctot" style="grid-template-columns:repeat(2,minmax(0,1fr))"><div><b class="r">${lakh(mSum(rec))}</b><span>to recover · ${rec.length}</span></div><div><b>${lakh(mSum(pay))}</b><span>to pay out · ${pay.length}</span></div></div>`;
const mBooks=all=>{const bk=[...by(all,m=>m.book||"Mine – personal")];if(bk.length<2)return "";
  return `<div class="tsec"><div class="tsh"><span>Whose money</span><i>${bk.length} book${bk.length>1?"s":""}</i></div>${bk
    .map(([n,x])=>[n,x.filter(m=>!isOut(m)),x.filter(isOut)])
    .sort((a,c)=>mSum(c[1])+mSum(c[2])-mSum(a[1])-mSum(a[2]))
    .map(([n,r,pp])=>`<div class="cup"><span class="cd2">${esc(n)}</span><span>${r.length?lakh(mSum(r))+" to recover":""}${r.length&&pp.length?" · ":""}${pp.length?lakh(mSum(pp))+" to pay out":""}</span></div>`).join("")}</div>`};
function vMoney(){
  const all=M.filter(m=>open(m)&&isMoney(m));
  const rec=all.filter(m=>!isOut(m)),pay=all.filter(isOut);
  const done=M.filter(m=>m.status==="done"&&isMoney(m)&&String(m.updated||"").slice(0,7)===T.slice(0,7));
  return `${mTot(rec,pay)}
  ${mSec("hot","To recover",rec,"Fees and dues to collect – most urgent and biggest first.")}
  ${mSec("","To pay out",pay,"Payments you owe or must pass on.")}
  ${mBooks(all)}
  ${done.length?`<p class="hint" style="margin:4px 2px">Closed this month: ${done.length} · ${lakh(mSum(done))}</p>`:""}
  <div class="bar" style="margin:10px 2px 0"><button class="btn sm" data-addmode="money">+ Add money</button><span class="hint">Or tell the WhatsApp bot: “Explore se ₹40,000 audit fee recover karna hai”.</span></div>`;
}
/* reminders */
const since=d=>d?-days(String(d).slice(0,10)):99;
const cad=n=>+((CFG.cadence||{})[n]||2);
const lastAct=m=>m.remAt||m.sentAt||String(m.updated||"").slice(0,10)||T;
const remDue=m=>isTeam(m)&&open(m)&&m.sent!==false&&!updToday(m)&&(m.date?m.date<=T:true)&&since(lastAct(m))>=cad(m.with)&&(m.date&&m.date<=T?(!m.remAt||since(m.remAt)>=Math.min(cad(m.with),1)):true);
const remQueue=()=>[...by(team().filter(remDue),m=>m.with)];
const nextRem=n=>{const x=team().filter(m=>m.with===n&&m.sent!==false);if(!x.length)return"";if(x.some(remDue))return"due now";
  const d=Math.min(...x.map(m=>{const a=Math.max(0,cad(n)-since(lastAct(m)));return m.date&&m.date>T?Math.max(a,days(m.date)):a}));return d<=0?"due now":d===1?"tomorrow":"in "+d+" days"};
const remHist=n=>((CFG.remlog||{})[n]||[]);
function remPanel(){
  const q=remQueue();if(!q.length)return `<div class="tsec t"><div class="tsh"><span>Reminders due</span><i>0</i></div><div class="hint" style="padding:4px 2px 8px">Nothing to chase right now. Each person is checked every ${"few"} days – set it on their card.</div></div>`;
  return `<div class="tsec hot"><div class="tsh"><span>Reminders due now</span><i>${q.length}</i></div>${q.map(([n,x])=>{const w=mixedLink(n,x),esc3=x.filter(m=>(m.rem||0)>=3),p=phone(n);
    return `<div class="rq"><div class="rqn"><b>${esc(n)}</b><small>${x.length} item${x.length>1?"s":""} · ${esc(remindedAgo(n))}${esc3.length?` · <span style="color:var(--bad)">${esc3.length} reminded 3+ times – call</span>`:""}</small></div>
     ${esc3.length&&p?`<a class="ib call" href="tel:+${p}" aria-label="Call ${esc(n)}">${IC.call}</a>`:""}${w.href?`<a class="btn wa sm" href="${esc(w.href)}" data-remindd="${esc(n)}">Remind ${x.length}</a>`:`<button class="btn ghost sm" data-remcopy="${esc(n)}">Copy</button>`}<button class="btn ghost sm" data-remskip="${esc(n)}" title="Not today">Skip</button></div>`}).join("")}</div>`;
}
const toSend=()=>{const un=team().filter(m=>m.sent===false).length;const rq=remQueue();const ri=rq.reduce((s,[,x])=>s+x.length,0);return {un,ri,rp:rq.length,total:un+ri}};
const doneTodayN=()=>W().filter(m=>m.status==="done"&&String(m.updated||"").slice(0,10)===T).length;
/* ===== Glance =====
   A switchboard, not a dashboard. One rail of five lenses – calls, efforts, hold, tasks, money –
   and under the chosen lens the work itself, in the desk's own rows: a task here can be ticked
   off or opened exactly as on Today, and the aggregate rows (a day, an area, a person, a book)
   are the way into the page that owns the work. No tile of numbers: a count that can be acted on
   is a section, and a count that cannot is noise. */
let glO="calls";
/* the three lists the Me page is made of – Glance shows those same counts, never its own arithmetic */
const meLists=()=>{const all=W().filter(m=>open(m)&&!isTeam(m)&&!isGrowth(m)&&!isPipe(m));
  const held=all.filter(m=>m.hold||m.wait),act=all.filter(m=>!m.hold&&!m.wait);
  return {call:act.filter(m=>kindOf(m)==="call"),effort:act.filter(m=>kindOf(m)!=="call"),hold:held}};
/* a section of the desk's usual kind: heading, count on the right, rows under it */
const glSec=(cls,title,n,body)=>`<div class="tsec ${cls}"><div class="tsh"><span>${title}</span><i>${n}</i></div>${body}</div>`;
const glRows=(arr,o)=>arr.map(m=>miniRow(m,o||{area:1})).join("");
/* an aggregate row – not a task, so not a task row. The lead rail keeps every chip on one axis. */
const glRow=(attr,lead,cls,text,val)=>`<button class="glr" ${attr}><span class="cd2 ${cls||""}">${lead}</span><span>${text}</span>${val?`<span class="glv">${val}</span>`:"<span></span>"}</button>`;
const glF=x=>`<div class="glf">${x.map(([a,l])=>`<button class="btn ghost sm" ${a}>${l} ›</button>`).join("")}</div>`;
const glNone=t=>`<div class="hint" style="padding:4px 2px 8px">${t}</div>`;
const glPrev=(a,f)=>esc(a.slice(0,2).map(f).join(" · "))+(a.length>2?" …":"");
/* a date sitting in the task text that was never set on the task – one tap sets them all */
const glFix=()=>{const x=M.filter(m=>open(m)&&!m.date&&textDate(m));
  return x.length?glRow('data-fixdates="1"',"fix "+x.length,"w",`Date is in the text but not set <small class="hint">${glPrev(x,m=>m.title.slice(0,24)+" → "+fmtD(textDate(m)))}</small>`):""};

/* Calls – what a call, message or nudge would move, day by day. */
function glCalls(){
  const L=meLists().call,lt=L.filter(late).sort(ord);
  const ev=E.filter(e=>e.date>=T&&/call|phone/i.test(String(e.type||"")+" "+String(e.title||"")));
  const it=[...L.filter(m=>m.date&&!late(m)).map(m=>({d:m.date,t:m.title})),...ev.map(e=>({d:e.date,t:(e.time?e.time+" – ":"")+e.title}))];
  const nd=L.filter(m=>!m.date).sort(ord);
  const g=[...by(it,x=>x.d)].sort((a,c)=>a[0].localeCompare(c[0]));
  return (lt.length?glSec("hot","Late",lt.length,glRows(lt)):"")
  +glSec("c","Upcoming, day by day",it.length,g.length
    ?g.map(([d,x])=>glRow(`data-cald="${d}"`,d===T?"today":fmtD(d),d===T?"w":"",`<b>${esc(fmtW(d))}</b><small class="hint">${glPrev(x,i=>i.t)}</small>`,x.length)).join("")
    :glNone("No call carries a date. Open one below and give it a date – the day appears here."))
  +(nd.length?glSec("","No date set",nd.length,glFix()+glRows(nd)):"")
  +glF([['data-mek="call"',"All calls on me"],['data-tab="calendar"',"Calendar"]]);
}

/* Efforts – his own work: what is late, what is coming, and where it sits. */
function glEfforts(){
  const L=meLists().effort,lt=L.filter(late).sort(ord);
  const wk=L.filter(m=>m.date&&m.date>=T&&m.date<=addD(T,6)).sort(ord);
  const nd=L.filter(m=>!m.date).sort(ord);
  const ar=[...by(L,m=>m.area||"—")].map(([a,x])=>{x.sort(ord);const d=x.map(m=>m.date).filter(Boolean).sort()[0];
     return [a,x,x.filter(late).length,d]}).sort((a,c)=>c[2]-a[2]||c[1].length-a[1].length||a[0].localeCompare(c[0]));
  return (lt.length?glSec("hot","Late",lt.length,glRows(lt)):"")
  +(wk.length?glSec("e","This week",wk.length,glRows(wk)):"")
  +glSec("","By area",L.length,ar.length
    ?ar.map(([a,x,l,d])=>glRow(`data-blk="${esc(a)}"`,l?l+" late":d?fmtD(d):"no date",l?"h":"",`<b>${esc(a)}</b><small class="hint">${glPrev(x,m=>m.title)}</small>`,x.length)).join("")
    :glNone("No effort work open. Anything you add on Today lands here."))
  +(nd.length?glSec("","No date set",nd.length,glFix()+glRows(nd)):"")
  +glF([['data-mek="effort"',"All effort on me"],['data-tab="today"',"Today"]]);
}

/* Hold – not in his hands. What has come back, who owes him, what is parked. */
function glHold(){
  const L=meLists().hold;
  const due=L.filter(m=>m.hold&&m.hold<=T).sort(ord);
  const ahead=L.filter(m=>m.hold&&m.hold>T).sort((a,c)=>a.hold.localeCompare(c.hold));
  const byW=[...by(L.filter(m=>m.wait),m=>m.wait)].map(([n,x])=>[n,x.sort(ord)]).sort((a,c)=>c[1].length-a[1].length);
  return (due.length?glSec("hot","Back in your hands",due.length,glRows(due,{area:1})):"")
  +(byW.length?glSec("wt","Waiting on someone",byW.reduce((s,[,x])=>s+x.length,0),byW.map(([n,x])=>glRow(`data-blk="${esc(n)}"`,"waiting","w",`<b>${esc(n)}</b><small class="hint">${glPrev(x,m=>m.title)}</small>`,x.length)).join("")):"")
  +(ahead.length?glSec("","Parked",ahead.length,glRows(ahead,{area:1})):"")
  +(L.length?"":glSec("","On hold",0,glNone("Nothing is on hold. Tap H on any task to park it with a date to check back.")))
  +glF([['data-mek="hold"',"All on hold"]]);
}

/* Tasks – the team's work: who is due a chase, what has not gone out, and each person's three counts. */
function glTeam(){
  const t=team(),mo=T.slice(0,7);
  const done=W().filter(m=>m.status==="done"&&isTeam(m)&&String(m.updated||"").slice(0,7)===mo);
  const q=remQueue(),un=t.filter(m=>m.sent===false).sort(ord);
  const rows=[...new Set([...t.map(m=>m.with),...done.map(m=>m.with)])]
   .map(n=>{const x=t.filter(m=>m.with===n).sort(ord);
     return {n,x,o:x.filter(m=>m.sent===false).length,w:x.filter(m=>m.sent!==false).length,c:done.filter(m=>m.with===n).length,l:x.filter(late).length}})
   .sort((a,c)=>c.l-a.l||c.o-a.o||c.w-a.w||c.c-a.c);
  return (q.length?glSec("hot","To chase now",q.reduce((s,[,x])=>s+x.length,0),q.map(([n,x])=>glRow(`data-blk="${esc(n)}"`,"remind "+x.length,"h",`<b>${esc(n)}</b><small class="hint">${esc(remindedAgo(n))} · ${glPrev(x.sort(ord),m=>m.title)}</small>`)).join("")):"")
  +(un.length?glSec("t","Not sent yet",un.length,glRows(un,{who:1,area:1})):"")
  +glSec("","Each person",rows.length,rows.length
    ?rows.map(r=>glRow(`data-blk="${esc(r.n)}"`,r.l?r.l+" late":r.o?r.o+" new":"on track",r.l?"h":r.o?"w":"t",`<b>${esc(r.n)}</b><small class="hint">${r.o} open · ${r.w} working · ${r.c} closed this month</small>`)).join("")
    :glNone("Nothing is with the team. Hand a task over and it appears here, and on their WhatsApp."))
  +glF([['data-tab="people"',"People – send and chase"],['data-tab="team"',"All team tasks"]]);
}

/* Money – the Money page's own blocks, so the same figures read the same way in both places.
   No Overdue section: mSec already sorts late first and every row carries its own red date. */
function glMoney(){
  const all=M.filter(m=>open(m)&&isMoney(m));
  const rec=all.filter(m=>!isOut(m)),pay=all.filter(isOut);
  if(!all.length)return glSec("","Money",0,glNone("No money entry is open. Add one on Money, or tell the WhatsApp bot."))
    +glF([['data-tab="money"',"Open Money"],['data-addmode="money"',"Add money"]]);
  return mTot(rec,pay)
  +mSec("hot","To recover",rec,"Fees and dues to collect – most urgent and biggest first.")
  +mSec("","To pay out",pay,"Payments you owe or must pass on.")
  +mBooks(all)
  +glF([['data-tab="money"',"Open Money"],['data-tab="calendar"',"Calendar"]]);
}

const GLENS={calls:glCalls,efforts:glEfforts,hold:glHold,tasks:glTeam,money:glMoney};
function vGlance(){
  const L=meLists(),t=team(),ts=toSend(),mn=M.filter(m=>open(m)&&isMoney(m));
  const n=x=>x.filter(late).length;
  const k=GLENS[glO]?glO:"calls";
  /* the rail: the lens, its figure, and nothing else. The figure is the one the lens is read for. */
  const lens=[["calls","calls",L.call.length],["efforts","efforts",L.effort.length],["hold","hold",L.hold.length],
   ["tasks","tasks",t.length],["money","money",lakh(mSum(mn.filter(m=>!isOut(m))))]];
  /* one line that says where the day's pressure is – the reason he opened Glance at all */
  const lateAll=n(L.call)+n(L.effort)+n(t),back=L.hold.filter(m=>m.hold&&m.hold<=T).length;
  const line=[lateAll?`<b>${lateAll} late</b>`:"",back?back+" back with you":"",ts.un?ts.un+" to send":"",ts.rp&&!ts.un?ts.rp+" to chase":""]
   .filter(Boolean).join(" · ")||"Nothing late, nothing to send.";
  return `<div class="gl"><div class="glh"><span><b>${esc(parse(T).toLocaleDateString("en-IN",{weekday:"long",day:"numeric",month:"short"}))}</b><small>${line}</small></span><button class="btn ghost sm" data-tab="today">Today ›</button></div>
  <div class="glx">${lens.map(([c,l,v])=>`<button data-gl="${c}" aria-pressed="${k===c}"><b>${v}</b><span>${l}</span></button>`).join("")}</div>
  <div class="glp">${GLENS[k]()}</div></div>`;
}
/* ===== Growth: weekly Big 3, scorecard, content calendar, BizFin360 launch, products, pipeline ===== */
let P=[],gsub="week";
const isGrowth=m=>/^growth$/i.test(String(m.area||"").trim());
const BRANDS=["Ankit","PHMG","BizFin360"],CHANNELS=["LinkedIn","Instagram","YouTube","WhatsApp","Google profile","Webinar"],PSTAT=["Idea","Draft","Ready","Posted"];
const wkKey=d=>{const x=parse(d||T);const day=(x.getDay()+6)%7;x.setDate(x.getDate()-day);return iso(x)}; /* Monday of the week */
const DEF_RHYTHM=[{wd:1,brand:"Ankit",ch:"LinkedIn",pillar:"GST & litigation insight"},{wd:3,brand:"PHMG",ch:"Instagram",pillar:"60-second tax tip (reel)"},{wd:4,brand:"BizFin360",ch:"LinkedIn",pillar:"Funding & MSME explainer"},{wd:6,brand:"Ankit",ch:"LinkedIn",pillar:"Case lesson / founder story"}];
const DEF_TARGETS={posts:4,leads:5,meetings:2,proposals:1,won:0};
const PILLARS={Ankit:["GST & litigation insight","Case lesson / founder story","Search & seizure rights","Video explainer"],PHMG:["60-second tax tip (reel)","Compliance deadline","Client success (anonymised)"],BizFin360:["Funding & MSME explainer","Startup kit","Government schemes","Launch series"]};
const DEF_PRODUCTS=[
 {n:"Debt syndication",d:"CC/OD limits, project funding, large housing loans – bank DSA",price:"Commission",st:"Live",next:"One-page service sheet + banker list"},
 {n:"Startup kit",d:"Schemes, subsidies, incubation, SHA and investor guidance for student and early founders",price:"₹10–15K",st:"Building",next:"Fix kit contents and landing page; first E-cell meeting"},
 {n:"CA Firm OS",d:"Practice-management software for CA firms (PHMG CRM)",price:"Subscription",st:"Building",next:"Finish PHMG pilot; record a demo video"},
 {n:"MSME dashboards (MIS-as-a-service)",d:"Custom MIS and dashboards for existing clients – recurring",price:"Monthly",st:"Idea",next:"Package Ryan MIS as the demo"},
 {n:"GST health check",d:"Due-diligence beyond GSTIN status – 1% cash rule, 180-day rule, ASMT-10 risks",price:"Per report",st:"Idea",next:"Write the rule list from our own cases"}];
const big3=()=>{const b=CFG.big3||{};return b.week===wkKey(T)?b.items||[]:[]};
const score=()=>((CFG.score||{})[wkKey(T)])||{};
const targets=()=>Object.assign({},DEF_TARGETS,CFG.targets||{});
const postsWeek=()=>P.filter(p=>p.status==="Posted"&&p.date&&wkKey(p.date)===wkKey(T)).length;
let b3edit=false;
function big3Block(inGrowth){
  const it=big3(),done=it.filter(x=>x.done).length,ed=inGrowth&&(b3edit||!it.length);
  const head=`<div class="tsh"><span>Big 3 – growth moves this week</span><i>${it.length?done+"/"+it.length:""}</i></div>`;
  if(ed) return `<div class="tsec g3">${head}<p class="hint" style="margin:0 2px 8px">The three moves that would make this week a growth week. One line each.</p>
   <div style="display:flex;flex-direction:column;gap:6px">${[0,1,2].map(i=>`<input data-b3t="${i}" value="${esc((it[i]||{}).t||"")}" placeholder="${["e.g. Approve BizFin360 launch plan and owners","e.g. Write and schedule 4 posts","e.g. Send Patel Group proposal"][i]}">`).join("")}
   <div class="bar" style="margin:2px 0 0"><button class="btn sm" id="b3save">Save</button>${it.length?`<button class="btn ghost sm" data-b3e="0">Cancel</button>`:""}</div></div></div>`;
  if(!it.length) return "";
  return `<div class="tsec g3">${head}${it.map((x,i)=>`<label class="b3"><input type="checkbox" data-b3="${i}" ${x.done?"checked":""}><span style="${x.done?"text-decoration:line-through;color:var(--muted)":""}">${esc(x.t)}</span></label>`).join("")}
   ${inGrowth?`<button class="lat" data-b3e="1">Change Big 3</button>`:`<button class="lat" data-gonetb3="1">Open Growth ›</button>`}</div>`;
}
function scoreBlock(){
  const s=score(),t=targets(),posts=postsWeek();
  const row=(k,l,v,auto)=>`<div class="sc1"><span>${l}</span><b class="${t[k]&&v>=t[k]?"ok":""}">${v}<small>/${t[k]}</small></b>${auto?`<small class="hint" style="width:62px;text-align:center">auto</small>`:`<span class="scb"><button data-sc="${k}|-1" aria-label="Less">–</button><button data-sc="${k}|1" aria-label="More">+</button></span>`}</div>`;
  return `<div class="tsec"><div class="tsh"><span>Weekly numbers</span><i></i></div><p class="hint" style="margin:0 2px 6px">Tap + as it happens. Posts count themselves when marked Posted.</p>
   ${row("posts","Posts published",posts,1)}${row("leads","New conversations",s.leads||0)}${row("meetings","Meetings held",s.meetings||0)}${row("proposals","Proposals sent",s.proposals||0)}${row("won","Work won",s.won||0)}</div>`;
}
const gcalBlock=(wd,h1,h2,t)=>{let k=(wd-parse(T).getDay()+7)%7;const d=addD(T,k);return gcal(t,"Protected growth time – from Ankit Desk",d,h1)+"&recur=RRULE:FREQ%3DWEEKLY"};
function postRow(p){const st=PSTAT.indexOf(p.status||"Idea");const nx=PSTAT[Math.min(3,st+1)];const lt=p.date&&p.date<T&&p.status!=="Posted";
  return `<div class="pr ${p.status==="Posted"?"done":""}"><span class="pb ${esc((p.brand||"").toLowerCase())}">${esc(p.brand||"")}</span><button class="mb" data-post="${esc(p.id)}"><b>${esc(p.title||p.pillar||"Post idea")}</b><span class="hint"> ${esc(p.channel||"")}${p.pillar&&p.title?" · "+esc(p.pillar):""}${p.owner&&p.owner!=="Ankit"?" · "+esc(p.owner):""}</span>${lt?`<span class="ch2 l">late</span>`:""}</button><button class="pst s${st}" data-pnext="${esc(p.id)}" title="${p.status==="Posted"?"Posted":"Mark "+nx}">${esc(p.status||"Idea")}</button></div>`}
function vContent(){
  const from=wkKey(T),to=addD(from,27);const cur=P.filter(p=>p.date>=from&&p.date<=to).sort((a,b)=>a.date.localeCompare(b.date));
  const back=P.filter(p=>!p.date||p.date<from).filter(p=>p.status!=="Posted");
  const weeks=[0,7,14,21].map(o=>addD(from,o));
  const rh=CFG.rhythm||DEF_RHYTHM;
  return `<div class="bar"><button class="btn sm" data-newpost="1">+ Post</button><button class="btn ghost sm" data-gen="1">Fill next 4 weeks from rhythm</button></div>
  <p class="hint" style="margin:-4px 2px 10px">Rhythm: ${rh.map(r=>esc(WD[r.wd].replace(/^./,c=>c.toUpperCase()))+" – "+esc(r.brand)+" "+esc(r.ch)+" ("+esc(r.pillar)+")").join(" · ")}. Tap the status to move Idea → Draft → Ready → Posted.</p>
  ${weeks.map(w=>{const x=cur.filter(p=>wkKey(p.date)===w);const done=x.filter(p=>p.status==="Posted").length;
    return `<div class="tsec"><div class="tsh"><span>Week of ${esc(fmtD(w))}${w===from?" · this week":""}</span><i>${done}/${x.length} posted</i></div>
     ${x.length?[...by(x,p=>p.date)].map(([d,y])=>`<div class="pdh">${esc(fmtW(d))}${d===T?" · today":""}</div>${y.map(postRow).join("")}`).join(""):`<div class="hint" style="padding:4px 2px 8px">Nothing planned – use “Fill from rhythm”.</div>`}</div>`}).join("")}
  ${back.length?`<details class="tsec"><summary class="tsh"><span>Ideas bank – no date</span><i>${back.length}</i></summary>${back.map(postRow).join("")}</details>`:""}`;
}
function vLaunch(){
  const L=M.filter(m=>isGrowth(m)&&m.phase);const ph=[...new Set(L.map(m=>m.phase))].sort();
  const all=L.length,dn=L.filter(m=>m.status==="done").length;
  return `<div class="tsec"><div class="tsh"><span>BizFin360 launch – Minenii</span><i>${dn}/${all}</i></div><div class="pbar"><span style="width:${all?Math.round(dn*100/all):0}%"></span></div>
   <p class="hint" style="margin:6px 2px 0">“360° Support From Startup to Scale-Up”. Team items here also show in People with reminders.</p></div>
  ${ph.map(p=>{const x=L.filter(m=>m.phase===p).sort((a,b)=>(a.status==="done")-(b.status==="done")||String(a.date||"9").localeCompare(String(b.date||"9")));const d=x.filter(m=>m.status==="done").length;
    return `<div class="tsec"><div class="tsh"><span>${esc(p.replace(/^\d+\s*/,""))}</span><i>${d}/${x.length}</i></div>${x.map(m=>m.status==="done"?`<div class="pr done"><span class="pb">${esc(isTeam(m)?m.with:"Me")}</span><span class="mb" style="text-decoration:line-through;color:var(--muted)">${esc(m.title)}</span><button class="pst s3" data-done="${esc(m.id)}" title="Reopen">Done</button></div>`:miniRow(m,{who:1})).join("")}</div>`}).join("")}
  <button class="btn ghost sm" data-newlaunch="1">+ Launch step</button>`;
}
function vProducts(){
  const pr=CFG.products||DEF_PRODUCTS;const ST=["Idea","Building","Ready","Live"];
  return `${pr.map((p,i)=>`<div class="tsec prd"><div class="prh"><b>${esc(p.n)}</b><button class="pst s${ST.indexOf(p.st)}" data-prst="${i}" title="Move stage">${esc(p.st)}</button></div>
   <div class="hint">${esc(p.d)} · <b>${esc(p.price||"")}</b></div><div class="prn">Next: <input data-prnext="${i}" value="${esc(p.next||"")}"></div></div>`).join("")}
  <p class="hint" style="margin:4px 2px">Stages: Idea → Building → Ready → Live. Edit “Next” and it saves when you leave the box.</p>`;
}
function weekBody(){
  const it=big3(),s=score(),t=targets(),posts=postsWeek(),wk=wkKey(T),left=Math.max(0,6-Math.round((parse(T)-parse(wk))/864e5));
  const kp=[["Big 3",it.filter(x=>x.done).length,it.length||3],["Posts",posts,t.posts],["Leads",s.leads||0,t.leads],["Meetings",s.meetings||0,t.meetings]];
  const strip=`<div class="wkst"><div class="wkh">Week of ${esc(fmtD(wk))} <span>· ${left?left+" day"+(left>1?"s":"")+" left":"last day"}</span></div><div class="wkg">${kp.map(([l,v,g])=>`<div class="${g&&v>=g?"ok":""}"><b>${v}<small>/${g}</small></b><span>${l}</span></div>`).join("")}</div></div>`;
  const due=P.filter(p=>p.date&&p.date<=T&&p.status!=="Posted").sort((a,b)=>a.date.localeCompare(b.date));
  const gt=M.filter(m=>isGrowth(m)&&open(m)&&!isTeam(m)).sort(ord);
  const today=`<div class="tsec"><div class="tsh"><span>Do today</span><i>${due.length+Math.min(gt.length,5)||""}</i></div>
   ${due.map(postRow).join("")}${gt.slice(0,5).map(m=>miniRow(m,{})).join("")}
   ${!due.length&&!gt.length?`<div class="hint" style="padding:2px 2px 8px">Nothing due. Pick one Big 3 item and move it.</div>`:""}
   ${gt.length>5?`<div class="hint" style="padding:6px 2px 0">+${gt.length-5} more growth tasks in Today › Upcoming</div>`:""}</div>`;
  const prot=`<details class="tsec"><summary class="tsh"><span>Protected growth time – one-time setup</span><i>›</i></summary><p class="hint" style="margin:6px 2px 8px">Two fixed blocks a week. Tap each once to add it to your phone calendar – they repeat weekly.</p>
    <div class="bar"><a class="btn ghost sm" href="${esc(gcalBlock(2,"09:00",0,"Growth block – write and schedule posts"))}" target="_blank">Tue 9–11 · Content</a><a class="btn ghost sm" href="${esc(gcalBlock(5,"09:00",0,"Growth block – launch, outreach, proposals"))}" target="_blank">Fri 9–11 · Outreach</a></div></details>`;
  return strip+big3Block(true)+today+scoreBlock()+prot;
}
function vPipe(){
  const sub=[["week","This week"],["network","Network"],["content","Content"],["launch","Launch"],["products","Products"],["pipeline","Pipeline"]];
  const pipe=M.filter(m=>open(m)&&isPipe(m)),won=M.filter(m=>m.status==="done"&&isPipe(m));
  const body=gsub==="network"?vNetwork():gsub==="content"?vContent():gsub==="launch"?vLaunch():gsub==="products"?vProducts():gsub==="pipeline"?
   `<div class="ctot" style="grid-template-columns:repeat(2,minmax(0,1fr))"><div><b class="g">${lakh(mSum(pipe))}</b><span>open pipeline · ${pipe.length}</span></div><div><b>${lakh(mSum(won))}</b><span>won · ${won.length}</span></div></div>${mSec("t","Potential work",pipe,"Proposals and new work – mark done when won, delete if dropped.")}`
   :weekBody();
  return `<div class="seg gsub" style="margin-bottom:12px">${sub.map(([k,l])=>`<button data-gsub="${k}" aria-pressed="${gsub===k}">${l}</button>`).join("")}</div>${body}`;
}
function postSheet(p){
  p=p||{brand:"Ankit",channel:"LinkedIn",status:"Idea",date:T,owner:"Ankit"};const isN=!p.id;
  sheet.innerHTML=`<form class="card" id="pf"><div class="shd"><b style="font-size:18px">${isN?"New post":"Post"}</b><button type="button" class="btn ghost sm" data-close>Close</button></div>
   <label class="lbl" for="p_t" style="margin-top:0">Title / hook</label><input id="p_t" value="${esc(p.title||"")}" placeholder="e.g. GST s.74 notice: 5 checks in the first 48 hours" required>
   <div class="two" style="margin-top:8px"><select id="p_b" aria-label="Brand">${BRANDS.map(b=>`<option ${b===p.brand?"selected":""}>${b}</option>`).join("")}</select><select id="p_c" aria-label="Channel">${CHANNELS.map(c=>`<option ${c===p.channel?"selected":""}>${c}</option>`).join("")}</select></div>
   <div class="two" style="margin-top:8px"><input id="p_d" type="date" value="${esc(p.date||"")}" aria-label="Date"><select id="p_s" aria-label="Status">${PSTAT.map(s=>`<option ${s===p.status?"selected":""}>${s}</option>`).join("")}</select></div>
   <div class="two" style="margin-top:8px"><input id="p_p" value="${esc(p.pillar||"")}" placeholder="Pillar" list="pl"><select id="p_o" aria-label="Owner">${["Ankit","Sachin","Pulkit","Jitender"].map(o=>`<option ${o===p.owner?"selected":""}>${o}</option>`).join("")}</select></div>
   <datalist id="pl">${Object.values(PILLARS).flat().map(x=>`<option>${esc(x)}</option>`).join("")}</datalist>
   <label class="lbl" for="p_n">Notes, script or link</label><textarea id="p_n">${esc(p.notes||"")}</textarea>
   <div class="acts">${isN?"<span></span>":`<button type="button" class="btn danger sm" id="pDel">Delete</button>`}<button class="btn" type="submit">Save</button></div></form>`;
  sheet.hidden=false;
  $("#pf").onsubmit=async e=>{e.preventDefault();const g=i=>$("#"+i).value.trim();const v={title:g("p_t"),brand:g("p_b"),channel:g("p_c"),date:g("p_d"),status:g("p_s"),pillar:g("p_p"),owner:g("p_o"),notes:g("p_n")};close();await write("posts",p.id,v,p.id?p:null)};
  if($("#pDel"))$("#pDel").onclick=()=>{close();del("posts",p.id,p)};
}
async function genRhythm(){
  if(!db)return;const rh=CFG.rhythm||DEF_RHYTHM;const from=wkKey(T);let n=0;
  for(let o=0;o<28;o++){const d=addD(from,o);if(d<T)continue;const wd=parse(d).getDay();
    for(const r of rh.filter(r=>r.wd===wd)){if(P.some(p=>p.date===d&&p.brand===r.brand&&p.channel===r.ch))continue;
      await db.collection("posts").add({title:"",pillar:r.pillar,brand:r.brand,channel:r.ch,date:d,status:"Idea",owner:"Ankit",notes:"",updated:new Date().toISOString()});n++}}
  toast(n?n+" post slots added.":"Already planned.");
}
/* ===== Network: events to attend, people and places to meet ===== */
let NE=[],NP=[],nsub="events",RP=[],AL=[],alInit=false,alSeen=new Set(),rpOpen="",rpClr=0;const rpDraft={};
/* Codes the bot uses to track tasks: the task number, or the record id for tasks without one */
const bcode=m=>code(m)||"#"+m.id;
const byBcode=c=>M.find(m=>bcode(m)===c||code(m)===c);
/* Which tasks a message lists, in the order they are numbered */
function codesInText(text,pool){const out=[];const lines=String(text).split("\n").map(l=>l.trim()).filter(l=>/^\d+\.\s/.test(l));
  const pick=t=>{let best=null,bl=0;pool.forEach(m=>{const w=what(m);if(t.startsWith(w)&&w.length>bl&&!out.includes(bcode(m))){best=m;bl=w.length}});return best};
  if(lines.length)lines.forEach(l=>{const t=l.replace(/^\d+\.\s*/,"");const m=pool.find(x=>code(x)&&t.includes("["+code(x)+"]"))||pick(t);if(m)out.push(bcode(m))});
  else pool.forEach(m=>{if(String(text).includes(what(m)))out.push(bcode(m))});
  return out}
const NSTAT=["New","Going","Registered","Attended","Skip"],PSTAT2=["To approach","Contacted","Meeting fixed","Met","Follow up"];
const NCAT=["Banker","Industry association","CA body","College / incubator","Government","Founder network","Speaking slot","Prospect"];
function netEvRow(e){const d=e.date?days(e.date):null;const past=e.date&&(e.end||e.date)<T;
  return `<div class="ne ${e.status==="Skip"||past?"dim":""}"><div class="neh"><span class="cd2 ${d!==null&&d<=7&&d>=0?"h":d!==null&&d<=21&&d>=0?"w":""}">${e.date?esc(fmtD(e.date))+(e.end&&e.end!==e.date?"–"+esc(fmtD(e.end)):""):"Recurring"}</span><button class="mb" data-nev="${esc(e.id)}"><b>${esc(e.title)}</b>${"★".repeat(+e.fit||0)?`<span class="ch2 a">${"★".repeat(+e.fit||0)}</span>`:""}${e.src==="auto"&&e.status==="New"?`<span class="ch2 s">new</span>`:""}</button></div>
   <div class="nem">${esc([e.venue,e.city].filter(Boolean).join(", "))}${e.cost?" · "+esc(e.cost):""}${e.org?" · "+esc(e.org):""}</div>
   ${e.why?`<div class="new">${esc(e.why)}</div>`:""}
   <div class="nea">${e.link?`<a class="btn ghost sm" href="${esc(e.link)}" target="_blank" rel="noopener">Details</a>`:""}${e.status==="New"||!e.status?`<button class="btn sm" data-nego="${esc(e.id)}">Going</button><button class="btn ghost sm" data-neskip="${esc(e.id)}">Skip</button>`:`<span class="pst ${e.status==="Attended"?"s3":e.status==="Skip"?"":"s2"}">${esc(e.status)}</span>${e.status==="Going"||e.status==="Registered"?`<button class="btn ghost sm" data-nedone="${esc(e.id)}">Attended</button>`:""}`}</div></div>`}
function netPRow(p){const i=PSTAT2.indexOf(p.status||"To approach");
  return `<div class="ne"><div class="neh"><span class="pb">${esc(p.cat||"")}</span><button class="mb" data-npp="${esc(p.id)}"><b>${esc(p.name)}</b></button><button class="pst s${Math.min(3,i)}" data-npnext="${esc(p.id)}" title="Next status">${esc(p.status||"To approach")}</button></div>
   ${p.why?`<div class="new">${esc(p.why)}</div>`:""}${p.how?`<div class="nem">How: ${esc(p.how)}</div>`:""}${p.next?`<div class="nem"><b>Next:</b> ${esc(p.next)}</div>`:""}</div>`}
function vNetwork(){
  const mo=T.slice(0,7);const att=NE.filter(e=>e.status==="Attended"&&(e.date||"").slice(0,7)===mo).length,met=NP.filter(p=>p.status==="Met"&&String(p.updated||"").slice(0,7)===mo).length;
  const up=NE.filter(e=>e.status!=="Skip"&&(!e.date||(e.end||e.date)>=T)).sort((a,b)=>String(a.date||"9999").localeCompare(String(b.date||"9999"))||(+b.fit||0)-(+a.fit||0));
  const nw=up.filter(e=>e.src==="auto"&&e.status==="New").length;
  const last=CFG.netScan?`Last updated ${esc(fmtD(CFG.netScan))} – refreshes every morning at 7.`:"Refreshes every morning at 7.";
  return `<div class="ctot" style="grid-template-columns:repeat(3,minmax(0,1fr))"><div><b>${att}<small style="font-size:12px;color:var(--muted)">/2</small></b><span>events this month</span></div><div><b>${met}<small style="font-size:12px;color:var(--muted)">/4</small></b><span>people met this month</span></div><div><b class="t">${up.filter(e=>e.status==="Going"||e.status==="Registered").length}</b><span>going</span></div></div>
  <div class="seg" style="margin-bottom:10px">${[["events","Where to go"+(nw?" · "+nw+" new":"")],["people","Whom to meet"]].map(([k,l])=>`<button data-nsub="${k}" aria-pressed="${nsub===k}">${l}</button>`).join("")}</div>
  ${nsub==="events"?`<p class="hint" style="margin:0 2px 8px">${last} ★ = fit for PHMG / BizFin360. “Going” puts it on your Calendar.</p>${up.map(netEvRow).join("")||'<div class="empty">No events yet – the morning scan will add them.</div>'}<button class="btn ghost sm" data-newev="1" style="margin-top:6px">+ Add an event</button>`
   :`<p class="hint" style="margin:0 2px 8px">People and places worth a relationship – tap the status to move it along: To approach → Contacted → Meeting fixed → Met → Follow up.</p>${NCAT.map(c=>{const x=NP.filter(p=>(p.cat||"Prospect")===c);return x.length?`<div class="tsh" style="margin-top:8px"><span>${esc(c)}</span><i>${x.length}</i></div>${x.map(netPRow).join("")}`:""}).join("")}<button class="btn ghost sm" data-newpp="1" style="margin-top:6px">+ Add a person or place</button>`}`;
}
function nevSheet(e){e=e||{status:"New",fit:2};const isN=!e.id;
  sheet.innerHTML=`<form class="card" id="nef"><div class="shd"><b style="font-size:18px">${isN?"New event":"Event"}</b><button type="button" class="btn ghost sm" data-close>Close</button></div>
  <input id="ne_t" value="${esc(e.title||"")}" placeholder="Event name" required>
  <div class="two" style="margin-top:8px"><input id="ne_d" type="date" value="${esc(e.date||"")}" aria-label="Date"><input id="ne_e" type="date" value="${esc(e.end||"")}" aria-label="End date"></div>
  <div class="two" style="margin-top:8px"><input id="ne_v" value="${esc(e.venue||"")}" placeholder="Venue"><input id="ne_c" value="${esc(e.city||"")}" placeholder="City"></div>
  <div class="two" style="margin-top:8px"><input id="ne_o" value="${esc(e.org||"")}" placeholder="Organiser"><input id="ne_$" value="${esc(e.cost||"")}" placeholder="Cost"></div>
  <input id="ne_l" value="${esc(e.link||"")}" placeholder="Link" style="margin-top:8px">
  <textarea id="ne_w" placeholder="Why go – who will be there, what you want from it" style="margin-top:8px">${esc(e.why||"")}</textarea>
  <div class="two" style="margin-top:8px"><select id="ne_f">${[1,2,3].map(n=>`<option value="${n}" ${+e.fit===n?"selected":""}>${"★".repeat(n)} fit</option>`).join("")}</select><select id="ne_s">${NSTAT.map(s=>`<option ${s===e.status?"selected":""}>${s}</option>`).join("")}</select></div>
  <div class="acts">${isN?"<span></span>":`<button type="button" class="btn danger sm" id="neDel">Delete</button>`}<button class="btn" type="submit">Save</button></div></form>`;
  sheet.hidden=false;
  $("#nef").onsubmit=async ev=>{ev.preventDefault();const g=i=>document.getElementById(i).value.trim();close();await write("netev",e.id,{title:g("ne_t"),date:g("ne_d"),end:g("ne_e"),venue:g("ne_v"),city:g("ne_c"),org:g("ne_o"),cost:g("ne_$"),link:g("ne_l"),why:g("ne_w"),fit:+g("ne_f"),status:g("ne_s"),src:e.src||"me"},e.id?e:null)};
  if($("#neDel"))$("#neDel").onclick=()=>{close();del("netev",e.id,e)};
}
function nppSheet(p){p=p||{status:"To approach",cat:"Banker"};const isN=!p.id;
  sheet.innerHTML=`<form class="card" id="npf"><div class="shd"><b style="font-size:18px">${isN?"New person or place":"Person or place"}</b><button type="button" class="btn ghost sm" data-close>Close</button></div>
  <input id="np_n" value="${esc(p.name||"")}" placeholder="Name, role or organisation" required>
  <div class="two" style="margin-top:8px"><select id="np_c">${NCAT.map(c=>`<option ${c===p.cat?"selected":""}>${c}</option>`).join("")}</select><select id="np_s">${PSTAT2.map(s=>`<option ${s===p.status?"selected":""}>${s}</option>`).join("")}</select></div>
  <textarea id="np_w" placeholder="Why this relationship matters" style="margin-top:8px">${esc(p.why||"")}</textarea>
  <input id="np_h" value="${esc(p.how||"")}" placeholder="How to reach – intro via, event, phone" style="margin-top:8px">
  <input id="np_x" value="${esc(p.next||"")}" placeholder="Next step" style="margin-top:8px">
  <div class="acts">${isN?"<span></span>":`<button type="button" class="btn danger sm" id="npDel">Delete</button>`}<button class="btn" type="submit">Save</button></div></form>`;
  sheet.hidden=false;
  $("#npf").onsubmit=async ev=>{ev.preventDefault();const g=i=>document.getElementById(i).value.trim();close();await write("netppl",p.id,{name:g("np_n"),cat:g("np_c"),status:g("np_s"),why:g("np_w"),how:g("np_h"),next:g("np_x")},p.id?p:null)};
  if($("#npDel"))$("#npDel").onclick=()=>{close();del("netppl",p.id,p)};
}
async function goingTo(e){if(!db)return;await write("netev",e.id,{status:"Going"},e);
  if(e.date&&!E.some(x=>x.netId===e.id))await db.collection("events").add({title:e.title,date:e.date,time:"",type:"Meeting",area:"",where:[e.venue,e.city].filter(Boolean).join(", "),notes:(e.why||"")+(e.link?" · "+e.link:""),netId:e.id,updated:new Date().toISOString()});
  toast("Going – added to your Calendar.")}
const pplKeys=()=>[...new Set([...team().map(m=>m.with),...waitL().map(m=>m.wait)])].filter(Boolean).map(n=>"P:"+n);
const pplHot=(k)=>{const n=String(k).replace(/^P:/,"");return team().concat(waitL()).some(m=>(m.with===n||m.wait===n)&&(m.sent===false||late(m)||remDue(m)))};
function vPeople(){
  const names=[...new Set([...team().map(m=>m.with),...waitL().map(m=>m.wait)])];
  const unc=n=>team().filter(m=>m.with===n&&m.sent===false).length,tc=n=>team().filter(m=>m.with===n).length;
  const card=n=>{const x=team().filter(m=>m.with===n),un=x.filter(m=>m.sent===false),pr=x.filter(m=>m.sent!==false),wt=waitL().filter(m=>m.wait===n),p=phone(n);
    const w=un.length?waLink(n,un):null,r=pr.length?mixedLink(n,pr):null;
    const k="P:"+n,isO=ccIsOpen(k,pplHot(k));
    return `<div class="pc ${isO?"":"calm"}"><div class="pch"><button class="av" data-pc="${esc(k)}" aria-expanded="${isO}" aria-label="${isO?"Shrink":"Expand"} ${esc(n)}">${esc(n.replace(/^CA /,"").slice(0,1))}</button><button class="pn" data-pc="${esc(k)}" aria-expanded="${isO}"><b>${esc(n)} <span class="cv">${isO?"▾":"▸"}</span></b><small>${x.length} open${un.length?" · "+un.length+" not sent":""}${x.filter(late).length?" · "+x.filter(late).length+" late":""} · ${esc(remindedAgo(n))}</small></button>
     ${un.length?(w.href?`<a class="btn wa sm" href="${esc(w.href)}" data-sentall="${esc(n)}">Send ${un.length}</a>`:`<button class="btn ghost sm" data-copyall="${esc(n)}">Copy ${un.length}</button>`):""}${r&&r.href?`<a class="btn ghost sm" href="${esc(r.href)}" data-remind="${esc(n)}">Remind</a>`:""}${pr.length?`<button class="btn ghost sm" data-gotreply="${esc(n)}">✓ Got reply</button>`:""}</div>
     ${!isO?"":`${pr.length?`<div class="rinfo"><span>🔔 ${esc(remindedAgo(n))}${remHist(n).length?" · "+remHist(n).length+" reminder"+(remHist(n).length>1?"s":"")+" so far":""} · next ${esc(nextRem(n))}</span><span class="cadb"><button data-cad="${esc(n)}|${({1:2,2:3,3:7,7:1})[cad(n)]||2}" title="Tap to change how often">every ${cad(n)}d ↻</button></span>${remHist(n).length?`<small>History: ${remHist(n).slice(0,6).map(d=>esc(fmtD(d))).join(", ")}</small>`:""}</div>`:""}
     ${wt.length?`<div class="tsh w"><span>You're waiting on ${esc(n)}</span><i>${wt.length}</i></div>${wt.map(m=>miniRow(m,{area:1,note:1})).join("")}`:""}
     ${x.length?`<div class="tsh t"><span>Tasks with ${esc(n)}</span><i>${x.length}</i></div>${x.sort((a,c)=>(a.sent===false?0:1)-(c.sent===false?0:1)||ord(a,c)).map(m=>miniRow(m,{area:1,note:1})).join("")}`:""}
     ${(()=>{const dn=M.filter(m=>m.status==="done"&&m.with===n).sort((a,c)=>String(c.updated||"").localeCompare(String(a.updated||""))).slice(0,3);
       return dn.length?`<div class="tsh"><span>Recently done</span><i>${M.filter(m=>m.status==="done"&&m.with===n).length}</i></div>${dn.map(m=>miniRow(m,{area:1,note:1})).join("")}`:""})()}
     ${p?"":`<div style="display:flex;gap:6px;align-items:center;margin-top:8px"><input data-ph="${esc(n)}" inputmode="numeric" placeholder="WhatsApp number – 91XXXXXXXXXX" style="max-width:260px" aria-label="WhatsApp number for ${esc(n)}"><button class="btn sm" data-saveph="${esc(n)}">Save</button></div>`}`}</div>`};
  const my=String(CFG.myph||"").replace(/\D/g,"");
  return `${remPanel()}<div class="bar" style="justify-content:flex-end">${ccBar()}<button class="btn ghost sm" data-st="done">Done tasks${(()=>{const k=M.filter(m=>m.status==="done").length;return k?` · ${k}`:""})()}</button><button class="btn ${selMode?"":"ghost"} sm" data-selmode="1">${selMode?"Cancel select":"Select several"}</button></div>${names.length?names.sort((a,c)=>unc(c)-unc(a)||tc(c)-tc(a)).map(card).join(""):'<div class="empty">Nobody owes you anything right now. Give a task on Today with “Name: …”.</div>'}
  <div class="pc" style="border-left-color:var(--accent)"><div class="pch"><span class="pn"><b>Your own briefs</b><small>${my?"opens your own chat":"add your number to open your own chat"}</small></span></div>
   <div class="bar" style="margin:8px 0 0"><a class="btn wa sm" href="${esc(waTo(my,msgBrief()))}">${IC.wa} Morning brief</a><a class="btn wa sm" href="${esc(waTo(my,msgWrap()))}">${IC.wa} Evening wrap</a><button class="btn ghost sm" data-tab="msg">All message types</button></div>
   ${my?"":`<div style="display:flex;gap:6px;align-items:center;margin-top:8px"><input id="myph" inputmode="numeric" placeholder="Your number – 91XXXXXXXXXX" style="max-width:240px" aria-label="Your WhatsApp number"><button class="btn sm" id="saveMy">Save</button></div>`}</div>`;
}
/* quick add */
const WD=["sun","mon","tue","wed","thu","fri","sat"];
function qDate(t){t=t.toLowerCase();if(/\btoday\b/.test(t))return T;if(/\btomorrow\b|\btmrw\b/.test(t))return addD(T,1);
  const w=t.match(/\b(sun|mon|tue|wed|thu|fri|sat)[a-z]*\b/);if(w){let k=(WD.indexOf(w[1])-parse(T).getDay()+7)%7;if(k===0)k=7;return addD(T,k)}
  const d=t.match(/\b(\d{1,2})\s?(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/);if(d){const mo=["jan","feb","mar","apr","may","jun","jul","aug","sep","oct","nov","dec"].indexOf(d[2]);const y=parse(T).getFullYear();let x=iso(new Date(y,mo,+d[1]));if(x<T)x=iso(new Date(y+1,mo,+d[1]));return x}
  return ""}
const rx=s=>s.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");
function parseQuick(raw){
  let t=String(raw||"").trim();if(!t)return null;const v={title:"",with:"Ankit",kind:"effort",area:"",date:"",due:"",p:/\b(urgent|asap|p1)\b/i.test(t)?"P1":"P2",contact:"",wait:"",amt:0,sent:true,next:""};
  const known=[...new Set([...TEAM,...Object.keys(CFG.phones||{}),...M.map(m=>m.contact).filter(c=>c&&c.length<30&&!/,/.test(c))])].sort((a,b)=>b.length-a.length);
  const mc=t.match(/^([^:]{2,30}):\s*(.+)$/);const tn=mc&&TEAM.find(n=>n.toLowerCase()===mc[1].trim().toLowerCase());
  if(tn){v.with=tn;v.contact=tn;v.sent=false;t=mc[2]}
  else{const ma=t.match(/^(ask|check with|confirm with|waiting on|wait on|follow up with)\s+(.+)$/i);
    if(ma){const nm=known.find(n=>new RegExp("^"+rx(n)+"\\b","i").test(ma[2]));if(nm){v.wait=nm;v.contact=nm;v.kind="call";v.date=T}}
    if(!v.wait&&/^(call|ask|remind|follow|coordinate|talk|whatsapp|message|confirm|check|speak|tell)\b/i.test(t))v.kind="call";
    if(!v.contact){const nm=known.find(n=>new RegExp("\\b"+rx(n)+"\\b","i").test(t));if(nm)v.contact=nm}}
  const dm=t.match(/\b(?:by|on|before|till)\s+(today|tomorrow|tmrw|(?:sun|mon|tue|wed|thu|fri|sat)[a-z]*|\d{1,2}\s?(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*)\b/i);
  const d=dm?qDate(dm[1]):"";if(d){v.date=d;t=t.replace(dm[0],"")}
  const am=t.match(/₹\s?([\d,]+)|\brs\.?\s?([\d,]+)|\b(\d+(?:\.\d+)?)\s?k\b/i);if(am)v.amt=am[3]?Math.round(+am[3]*1000):+(am[1]||am[2]).replace(/,/g,"");
  const A=[...new Set(AREAS().concat(BLOCKS().filter(b=>b[1]==="biz").map(b=>b[0])))];const ar=A.find(a=>new RegExp("\\b"+rx(a)+"\\b","i").test(raw));
  if(ar)v.area=ar;else{const who=v.contact||v.with;const c={};M.filter(m=>open(m)&&(m.with===who||m.contact===who)).forEach(m=>c[m.area]=(c[m.area]||0)+1);v.area=(Object.entries(c).sort((a,b)=>b[1]-a[1])[0]||[])[0]||"Other clients"}
  t=t.replace(/\b(urgent|asap|p1)\b/ig,"").replace(/\s{2,}/g," ").replace(/[\s,–-]+$/,"").trim();
  v.title=t.charAt(0).toUpperCase()+t.slice(1);if(v.wait)v.next="Check with "+v.wait;return v;
}
function qPreview(v){if(!v)return "“Name: …” gives it to that person · “ask Name …” waits on them · “by Fri”, “₹20,000”, “urgent” are understood.";
  const tm=TEAM.includes(v.with);
  return "→ "+(tm?"Task for "+v.with+" (not sent yet)":v.wait?"Waiting on "+v.wait+" – check "+fmtD(v.date):"Me · "+(v.kind==="call"?"Call":"Effort"))+" · "+v.area+(v.date&&!v.wait?" · "+fmtW(v.date):"")+(v.amt?" · ₹"+inr(v.amt):"")+(v.p==="P1"?" · P1":"")}
/* The one place a task is created. A task for a team member goes through the server: it gets its code
   (T95) there and goes straight out on the WhatsApp business number. Without the bot, or if that call
   fails, it is written here as before and waits in People. Returns the server's report, "" if written here.
   ponytail: a reply lost after the server already wrote the task would leave two copies – add an idempotency key if it ever happens. */
async function newTask(v){
  if(TEAM.includes(v.with)&&window.deskBot&&window.deskBot.assign){
    const r=await window.deskBot.assign({title:v.title,next:v.next,who:v.with,kind:v.kind,area:v.area,date:v.date,priority:v.p,contact:v.contact,amt:v.amt}).catch(()=>null);
    if(r&&r.ok)return (r.lines||[]).join(" · ").replace(/\*/g,"")||("Added for "+v.with+".");
  }
  await db.collection("matters").add(v);
  return "";
}
async function qAdd(){const el=$("#qq2");if(!el)return;const v=parseQuick(el.value);if(!v||!v.title)return;if(!db){toast("Saving needs you signed in to claude.ai.");return}
  v.status="open";v.recur="";v.notes=fmtD(T)+": added";v.updated=new Date().toISOString();
  try{const msg=await newTask(v);el.value="";close();toast(msg||(TEAM.includes(v.with)?"Added for "+v.with+" – send it from People.":v.wait?"Waiting on "+v.wait+".":"Added."))}catch(e){fail(e)}}
function vBlocks(){
  if(blk)return vBlock(BLOCKS().find(b=>b[0]===blk)||[blk,AREAS().includes(blk)?"biz":"person"]);
  return `${arr||!(srchOn||qq)?"":`<div class="srch"><input id="gs" type="search" value="${esc(qq)}" placeholder="Search blocks, people, tasks, reminders…" aria-label="Search" autocomplete="off"></div>`}<div id="sres">${qq&&!arr?searchResults():homeBody()}</div>`;
}
function searchResults(){
  const words=qq.toLowerCase().split(/\s+/).filter(Boolean);
  const hit=t=>{t=String(t||"").toLowerCase();return words.every(w=>t.includes(w))};
  const B=BLOCKS().filter(b=>hit(b[0]));
  const names=new Map();
  TEAM.forEach(n=>names.set(n.toLowerCase(),n));
  M.forEach(m=>{const c=String(m.contact||"").trim();if(c&&c.length<40&&!AREAS().includes(c))names.set(c.toLowerCase(),c)});
  const ppl=[...names.values()].filter(n=>hit(n)&&!B.some(b=>b[0].toLowerCase()===n.toLowerCase())).slice(0,12);
  const tk=W().filter(m=>hit([code(m),m.title,m.next,m.contact,m.with,m.area,m.notes].join(" ")));
  const to=tk.filter(m=>m.status!=="done"),td=tk.filter(m=>m.status==="done");
  const ev=E.filter(e=>hit([e.title,e.where,e.notes,e.area,e.type].join(" "))).sort((a,b)=>b.date.localeCompare(a.date));
  const cnt=(n,w)=>n+" "+w+(n===1?"":"s");
  if(!B.length&&!ppl.length&&!tk.length&&!ev.length)return `<div class="empty">Nothing matches “${esc(qq)}”.</div>`;
  return `${B.length?`<div class="sect">Blocks · ${B.length}</div><div class="tiles full">${B.map(ftile).join("")}</div>`:""}
   ${ppl.length?`<div class="sect">People · ${ppl.length}</div><div class="bar">${ppl.map(n=>{const k=M.filter(m=>open(m)&&(m.with===n||String(m.contact||"").toLowerCase().includes(n.toLowerCase()))).length;return `<button class="btn ghost" data-blk="${esc(n)}">${esc(n)} <span class="hint">${cnt(k,"open task")}</span></button>`}).join("")}</div>`:""}
   ${to.length?`<div class="sect">Open tasks · ${to.length}</div><div class="panel">${list(to.slice(0,60),{kind:1,area:1,who:1})}</div>`:""}
   ${ev.length?`<div class="sect">Reminders and calendar · ${ev.length}</div><div class="agenda" style="margin-bottom:14px">${ev.slice(0,20).map(evRow).join("")}</div>`:""}
   ${td.length?`<details class="more"><summary>Done tasks · ${td.length}</summary><div style="margin-top:8px">${list(td.slice(0,40),{area:1,nostale:1})}</div></details>`:""}`;
}
function homeBody(){
  const B=BLOCKS();
  const eb=`<span class="sectbtn"><button class="btn ${arr?"":"ghost"} sm" data-arr="1">${arr?"Done editing":"Edit blocks"}</button>${arr?`<button class="btn ghost sm" data-editblocks="1">Edit as a list</button>`:""}</span>`;
  if(arr)return `<p class="hint" style="margin:0 2px 10px">Drag a block to a new place, or use Move on each block. Delete removes the block only – its tasks stay.</p>
  <div class="arr"><div class="sect sectrow" style="margin-top:0"><span>Clients and businesses</span>${eb}</div><div class="tiles">${B.filter(b=>b[1]==="biz").map(tile).join("")}<button class="newtile" data-newblock="biz">+ New client / business block</button></div>
  <div class="sect">People</div><div class="tiles">${B.filter(b=>b[1]==="person").map(tile).join("")}<button class="newtile" data-newblock="person">+ New person block</button></div></div>`;
  const biz=B.filter(b=>b[1]==="biz"&&!isMoneyArea(b[0])).map(b=>[b,clientScore(b)]).sort((a,c)=>c[1]-a[1]).map(x=>x[0]);
  const all=M.filter(open);const rec=all.filter(m=>!isOut(m)&&/money/i.test(m.area)).reduce((s,m)=>s+amtOf(m),0),pay=all.filter(isOut).reduce((s,m)=>s+amtOf(m),0),pipe=all.filter(m=>/potential/i.test(m.area)).reduce((s,m)=>s+amtOf(m),0);
  return `<div class="sect sectrow" style="margin-top:0"><span>By urgency</span>${ccBar()}${eb}</div>
  <div class="ccs">${biz.map(ccard).join("")}</div><button class="newtile" style="min-height:56px;width:100%;margin-top:10px" data-newblock="biz">+ New client / business</button>`;
}
function moveBlock(name,to){
  const B=BLOCKS().map(b=>[b[0],b[1]]);const i=B.findIndex(b=>b[0]===name);if(i<0)return;
  const item=B.splice(i,1)[0];let j;
  if(typeof to==="number"){const same=B.map((b,k)=>[b,k]).filter(([b])=>b[1]===item[1]);const pos=same.findIndex(([,k])=>k>=i);const cur=pos<0?same.length:pos;const np=Math.max(0,Math.min(same.length,cur+(to<0?-1:1)));j=np>=same.length?(same.length?same[same.length-1][1]+1:B.length):same[np][1]}
  else{j=B.findIndex(b=>b[0]===to);if(j<0)j=B.length}
  B.splice(j,0,item);cfgSave({blocks:B},true);
}
document.addEventListener("dragstart",e=>{const t=e.target.closest&&e.target.closest("[data-drag]");if(!t)return;dragN=t.dataset.drag;t.classList.add("dragging");try{e.dataTransfer.setData("text/plain",dragN)}catch(x){}});
document.addEventListener("dragover",e=>{const t=e.target.closest&&e.target.closest("[data-drag]");if(!t||!dragN)return;e.preventDefault();document.querySelectorAll(".tile.over").forEach(x=>x.classList.remove("over"));t.classList.add("over")});
document.addEventListener("drop",e=>{const t=e.target.closest&&e.target.closest("[data-drag]");if(!t||!dragN)return;e.preventDefault();if(t.dataset.drag!==dragN)moveBlock(dragN,t.dataset.drag);dragN=""});
document.addEventListener("dragend",()=>{dragN="";document.querySelectorAll(".tile.dragging,.tile.over").forEach(x=>x.classList.remove("dragging","over"))});
let shut=new Set();try{shut=new Set(JSON.parse(localStorage.getItem("ad.shut")||"[]"))}catch(e){}
function cell(id,title,sub,cls,body,count){const c=shut.has(id);
  return `<div class="panel ${cls} ${c?"shut":""}"><button class="ch" data-coll="${esc(id)}" aria-expanded="${!c}"><span class="phd" style="margin:0"><span><h3 style="display:inline">${title}</h3> <span class="cv">${c?"▸ show":""}</span><br><small>${sub}</small></span><span class="big">${count}</span></span></button>${body}</div>`}
function vBlock(b){
  const n=b[0],x=M.filter(m=>inBlock(b,m)),o=x.filter(open),q=quad(b,o);
  const recent=x.filter(m=>m.status==="done").sort((a,c)=>String(c.updated).localeCompare(String(a.updated))).slice(0,10),hold=x.filter(m=>m.status==="hold");
  const ev=b[1]==="biz"?E.filter(e=>e.area===n&&e.date>=T).sort((a,c)=>a.date.localeCompare(c.date)):[];
  const id=k=>n+":"+k;
  const teamBody=(l,none)=>b[1]==="biz"?grouped(l,m=>m.with,{kind:0,send:1,none},TEAM,(p,items)=>sendAllHdr(p,items.filter(m=>m.sent===false))):list(l.sort((a,c)=>(a.sent===false?0:1)-(c.sent===false?0:1)||ord(a,c)),{area:1,send:1,none});
  const isP=b[1]==="person",ph=phone(n);
  const un=q.tm.filter(m=>m.sent===false),pr=q.tm.filter(m=>m.sent!==false);const rem=isP&&pr.length?mixedLink(n,pr):null;
  const meAll=q.mc.concat(q.me);
  const agenda="To discuss with "+n+" – "+fmtD(T)+"\n"+meAll.sort(ord).map((m,i)=>(i+1)+". "+m.title+(m.next?" → "+m.next:"")).join("\n");
  return `<div class="bhead"><button class="btn ghost sm" data-blk="">← Board</button><h2 style="margin:0;flex:1">${esc(n)}</h2>
   <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center"><span class="hint">${o.length} open · ${o.filter(late).length} late</span>${isP&&ph?`<a class="btn ghost sm" href="https://wa.me/${ph}">Open chat</a>`:""}</div></div>
  ${ev.length?`<div class="agenda" style="margin-bottom:12px">${ev.map(evRow).join("")}</div>`:""}
  <div class="mx">
   <div class="mxh"><h3>${isP?"On me – to take up with "+esc(n):"On me"}<small>${meAll.length} open</small></h3>${isP&&meAll.length?`<button class="btn ghost sm" data-copytxt="${esc(agenda)}">Copy agenda</button>`:""}</div>
   ${cell(id("mc"),"Call / coordinate","a call or message moves it","col-call",list(q.mc,{lead:!isP,move:1,none:"No calls."}),q.mc.length)}
   ${cell(id("me"),"Effort","needs your own work","col-effort",list(q.me,{move:1,none:"Nothing to work on."}),q.me.length)}
   <div class="mxh team"><h3>${isP?"On "+esc(n):"On team"}<small>${q.tm.length} open${isP?" · "+esc(remindedAgo(n)):""}</small></h3><div style="display:flex;gap:6px">${isP?sendAllHdr(n,un):""}${rem&&rem.href?`<a class="btn ghost sm" href="${esc(rem.href)}" data-remind="${esc(n)}">Remind</a>`:""}</div></div>
   <div style="grid-column:1/-1">${cell(id("tm"),"Tasks",isP?"assigned to "+esc(n)+" – not sent first":"assigned to the team, by person","pcard",teamBody(q.tm,"Nothing assigned."),q.tm.length)}</div>
  </div>
  ${(()=>{const lt=o.filter(later).sort((a,c)=>a.date.localeCompare(c.date));return lt.length?`<details class="more" open><summary>⏳ Follow-ups later · ${lt.length}</summary><div style="margin-top:8px">${list(lt,{kind:1,move:1})}</div></details>`:""})()}
  ${hold.length?`<div class="grp"><span>On hold · ${hold.length}</span></div>${list(hold,{kind:1})}`:""}
  ${recent.length?`<details class="more"><summary>Recently done · ${recent.length}</summary><div style="margin-top:8px">${list(recent,{nostale:1})}</div></details>`:""}`;
}
// ponytail: the quick-add line and the "Several at once" (Organize) block were removed from this sheet,
// so parseQuick / qPreview / qAdd / prompt / organize / renderReview / addAll / toggleMic and the dictation
// hook are now unreachable. Left in place so the Organize brain can be put back behind a button; delete them
// (and the #qq2 / #cap / #org / #addAll / #discard listeners and the renderReview() call in render()) if not.
let addMode="task";
function addSheet(mode){
  if(mode)addMode=mode;
  const b=tab==="blocks"&&blk?(BLOCKS().find(x=>x[0]===blk)||[blk,"biz"]):null;
  const isP=b&&b[1]==="person";
  const areaDef=b?(b[1]==="biz"?b[0]:(()=>{const c={};M.filter(m=>open(m)&&inBlock(b,m)).forEach(m=>c[m.area]=(c[m.area]||0)+1);return Object.entries(c).sort((a,c)=>c[1]-a[1])[0]?.[0]||"Other clients"})()):(AREAS().includes("Other clients")?"Other clients":AREAS()[0]);
  const opts=isP?(TEAM.includes(b[0])?[["to:"+b[0],"Task for "+b[0]],["disc","Me – call / discuss with "+b[0]],["me-effort","Me – effort"]]:[["disc","Me – call / discuss with "+b[0]],["me-effort","Me – effort"]])
    :[["me-call","Me – call / coordinate"],["me-effort","Me – effort"],...TEAM.map(t=>["to:"+t,"Task for "+t])];
  const nh=new Date();nh.setMinutes(0);nh.setHours(nh.getHours()+1);const tdef=pad(nh.getHours())+":00";
  const ddef=tab==="calendar"&&calD?calD:"";  /* the day you tapped on the calendar */
  const head=`<div class="shd"><div class="tog" style="flex:1;max-width:320px"><button type="button" data-addmode="task" aria-pressed="${addMode==="task"}">Task</button><button type="button" data-addmode="rem" aria-pressed="${addMode==="rem"}">Reminder</button><button type="button" data-addmode="money" aria-pressed="${addMode==="money"}">Money</button></div><button type="button" class="btn ghost sm" data-close>Close</button></div>
   ${b?`<p class="hint" style="margin:-2px 2px 8px">In ${esc(b[0])}</p>`:""}`;
  const taskForm=`<form id="qadd" data-person="${esc(isP?b[0]:"")}">
    <input type="text" id="qa_t" placeholder="What needs to happen?" aria-label="Task">
    <div class="two" style="margin-top:8px"><select id="qa_w" aria-label="Whose">${opts.map(([v,t])=>`<option value="${esc(v)}">${esc(t)}</option>`).join("")}</select>
     <select id="qa_a" aria-label="Area">${AREAS().map(a=>`<option ${a===areaDef?"selected":""}>${esc(a)}</option>`).join("")}</select></div>
    <div class="two" style="margin-top:8px"><input type="date" id="qa_d" value="${ddef}" aria-label="Date"><select id="qa_p" aria-label="Priority"><option>P2</option><option value="P1">P1 – urgent</option></select></div>
    <div class="acts" style="margin-top:10px"><span></span><button class="btn" type="submit">Add task</button></div>
   </form>`;
  const remForm=`<form id="radd">
    <input type="text" id="r_t" placeholder="Remind me to… / hearing / visit / meeting" aria-label="Reminder">
    <div class="two" style="margin-top:8px"><input type="date" id="r_d" value="${ddef||T}" aria-label="Date"><input type="time" id="r_tm" value="${tdef}" aria-label="Time"></div>
    <div class="quick">${[["In 1 hour","h1"],["Tomorrow 10 am","t10"],["Monday 10 am","m10"]].map(([t,k])=>`<button type="button" data-rq="${k}">${t}</button>`).join("")}</div>
    <div class="two" style="margin-top:8px"><select id="r_type" aria-label="Type">${ETYPES.map(t=>`<option>${esc(t)}</option>`).join("")}</select>
     <select id="r_a" aria-label="Area"><option value=""></option>${AREAS().map(a=>`<option ${a===(b&&b[1]==="biz"?b[0]:"")?"selected":""}>${esc(a)}</option>`).join("")}</select></div>
    <input id="r_n" placeholder="Notes or place (optional)" style="margin-top:8px">
    <p class="hint" style="margin:8px 2px 0">Saved reminders show on the home screen and in Calendar. “Save + phone alert” also adds it to Google Calendar so your phone rings at that time.</p>
    <div class="acts"><button class="btn ghost" type="submit">Save</button><a class="btn" id="rAlert" href="#">Save + phone alert</a></div></form>`;
  const moneyForm=`<form id="madd">
    <div class="two" style="margin-top:0"><div><span class="lbl" style="margin-top:0">Which way</span></div><div><label class="lbl" for="m_book" style="margin-top:0">Whose money</label></div></div>
    <div class="two"><div class="tog" id="m_dir"><button type="button" data-v="in" aria-pressed="true">To recover</button><button type="button" data-v="out" aria-pressed="false">To pay out</button></div>
     <select id="m_book" aria-label="Whose money"><option value="">Mine – personal</option>${BOOKS().map(a=>`<option>${esc(a)}</option>`).join("")}</select></div>
    <div class="two" style="margin-top:8px"><div><label class="lbl" for="m_who">Who</label><input id="m_who" placeholder="e.g. Explore, Himanshu" autocomplete="off" aria-label="Party"></div>
     <div><label class="lbl" for="m_amt">Amount (₹)</label><input id="m_amt" inputmode="numeric" placeholder="e.g. 40000" aria-label="Amount"></div></div>
    <label class="lbl" for="m_for">What for (optional)</label><input id="m_for" placeholder="e.g. audit fee, site advance" aria-label="What for">
    <div class="two" style="margin-top:8px"><div><label class="lbl" for="m_d">Chase by (optional)</label><input type="date" id="m_d" value="${ddef}" aria-label="Date"></div>
     <div><label class="lbl" for="m_p">Priority</label><select id="m_p" aria-label="Priority"><option>P2</option><option value="P1">P1 – urgent</option></select></div></div>
    <p class="hint" style="margin:8px 2px 0">Goes straight to the Money tab – under <b>To recover</b> or <b>To pay out</b>, biggest and most urgent first.</p>
    <div class="acts"><span></span><button class="btn" type="submit">Add to Money</button></div></form>`;
  sheet.innerHTML=`<div class="card">${head}${addMode==="money"?moneyForm:addMode==="rem"?remForm:taskForm}</div>`;
  sheet.hidden=false;
  if(addMode==="money")$("#m_dir").onclick=e=>{const x=e.target.closest("[data-v]");if(x)$("#m_dir").querySelectorAll("button").forEach(y=>y.setAttribute("aria-pressed",y===x))};
  setTimeout(()=>{const t=$({task:"#qa_t",rem:"#r_t",money:"#m_who"}[addMode]);if(t)t.focus()},50);
}
async function saveMoney(){
  const g=id=>$("#"+id).value.trim();
  const who=g("m_who"),amt=Math.round(+g("m_amt").replace(/[^0-9.]/g,""))||0;
  if(!who){$("#m_who").focus();return false}
  if(!amt){toast("How much?");$("#m_amt").focus();return false}
  const out=$("#m_dir [aria-pressed=true]").dataset.v==="out",what=g("m_for"),book=g("m_book");
  const v={title:((out?"Pay ":"Recover from ")+who+(what?" – "+what:"")).slice(0,140),
    next:(out?"Pay ₹"+inr(amt)+" to ":"Collect ₹"+inr(amt)+" from ")+who+(what?" – "+what:""),
    area:AREAS().includes("Money")?"Money":AREAS()[0],amt,out,book,with:"Ankit",kind:"call",sent:true,
    contact:who,date:g("m_d"),p:g("m_p"),recur:"",status:"open",notes:fmtD(T)+": added",updated:new Date().toISOString()};
  if(!db){toast("Saving needs you signed in to claude.ai.");return false}
  try{await db.collection("matters").add(v);toast((out?"To pay out: ":"To recover: ")+lakh(amt)+" · "+who+(book?" ("+book+")":"")+".");return true}catch(e){fail(e);return false}
}
async function saveReminder(){
  const g=id=>$("#"+id).value.trim();const t=g("r_t");if(!t){$("#r_t").focus();return null}
  const v={title:t,date:g("r_d")||T,time:g("r_tm"),type:g("r_type"),area:g("r_a"),where:"",notes:g("r_n"),updated:new Date().toISOString()};
  if(!db){toast("Saving needs you signed in to claude.ai.");return null}
  try{await db.collection("events").add(v);toast("Reminder saved for "+fmtW(v.date)+(v.time?" "+v.time:"")+".");return v}catch(e){fail(e);return null}
}
function newBlockSheet(type){
  sheet.innerHTML=`<form class="card" id="nbf"><div class="shd"><b style="font-size:18px">New block</b><button type="button" class="btn ghost sm" data-close>Close</button></div>
   <label class="lbl" for="nb_n" style="margin-top:0">Name</label><input id="nb_n" placeholder="${type==="person"?"e.g. Lalit ji, Himanshu, CA Manish":"e.g. Ikla land, Goodbite, Oasis"}" required>
   <span class="lbl">Type</span><div class="tog" id="nb_t"><button type="button" data-v="biz" aria-pressed="${type!=="person"}">Client / business</button><button type="button" data-v="person" aria-pressed="${type==="person"}">Person</button></div>
   <p class="hint" style="margin:8px 2px 0">A client or business block collects every task in that area. A person block shows tasks you give them and things to take up with them.</p>
   <div class="acts"><span></span><button class="btn" type="submit">Create block</button></div></form>`;
  sheet.hidden=false;setTimeout(()=>{const x=$("#nb_n");if(x)x.focus()},50);
  $("#nb_t").onclick=e=>{const b=e.target.closest("[data-v]");if(!b)return;$("#nb_t").querySelectorAll("button").forEach(x=>x.setAttribute("aria-pressed",x===b))};
  $("#nbf").onsubmit=e=>{e.preventDefault();const n=$("#nb_n").value.trim();if(!n)return;const t=$("#nb_t [aria-pressed=true]").dataset.v;
    if(BLOCKS().some(b=>b[0].toLowerCase()===n.toLowerCase())){toast("A block called "+n+" already exists.");return}
    const B=BLOCKS().map(b=>[b[0],b[1]]);B.push([n,t]);const p={blocks:B,hidden:(CFG.hidden||[]).filter(h=>h!==n)};
    if(t==="biz"&&!AREAS().includes(n))p.areas=[...AREAS(),n];
    close();cfgSave(p,true);toast("Block “"+n+"” created.")};
}
function deleteBlockSheet(name){
  const b=BLOCKS().find(x=>x[0]===name);if(!b)return;
  const o=M.filter(m=>open(m)&&m.area===name);const isBiz=b[1]==="biz";
  sheet.innerHTML=`<form class="card" id="dbf"><div class="shd"><b style="font-size:18px">Delete block “${esc(name)}”?</b><button type="button" class="btn ghost sm" data-close>Close</button></div>
   ${isBiz&&o.length?`<p style="margin:0 0 8px">It has ${o.length} open task${o.length>1?"s":""}. Move them to:</p><select id="db_to">${AREAS().filter(a=>a!==name).map(a=>`<option>${esc(a)}</option>`).join("")}</select>`
     :`<p style="margin:0">Only the block is removed. ${b[1]==="person"?"Tasks with "+esc(name)+" stay where they are.":"No tasks are affected."}</p>`}
   <div class="acts"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn" type="submit" style="background:var(--bad);color:#fff">Delete block</button></div></form>`;
  sheet.hidden=false;
  $("#dbf").onsubmit=async e=>{e.preventDefault();const to=$("#db_to")?$("#db_to").value:"";close();
    if(to)for(const m of o)await write("matters",m.id,{area:to,notes:fmtD(T)+": moved from "+name+" to "+to+(m.notes?"\n"+m.notes:"")},m);
    const p={blocks:BLOCKS().filter(x=>x[0]!==name).map(x=>[x[0],x[1]]),hidden:[...new Set([...(CFG.hidden||[]),name])]};
    if(isBiz&&to)p.areas=AREAS().filter(a=>a!==name);
    cfgSave(p,true);toast("Block “"+name+"” deleted"+(to?" – tasks moved to "+to:"")+".")};
}
function blocksEditor(){
  const B=BLOCKS();
  sheet.innerHTML=`<form class="card" id="bkf"><div class="shd"><b style="font-size:18px">Edit blocks as a list</b><button type="button" class="btn ghost sm" data-close>Close</button></div>
   <p class="hint" style="margin:0 0 8px">One block per line, in the order you want. Add “(person)” after a name for a person block. Delete a line to remove that block – its tasks stay.</p>
   <textarea id="bk_t" style="min-height:260px">${esc(B.map(b=>b[0]+(b[1]==="person"?" (person)":"")).join("\n"))}</textarea>
   <div class="acts"><button type="button" class="btn ghost" id="bkReset">Reset to default</button><button class="btn" type="submit">Save</button></div></form>`;
  sheet.hidden=false;
  $("#bkf").onsubmit=e=>{e.preventDefault();const lines=$("#bk_t").value.split("\n").map(l=>l.trim()).filter(Boolean);
    const nb=lines.map(l=>/\(person\)\s*$/i.test(l)?[l.replace(/\s*\(person\)\s*$/i,"").trim(),"person"]:[l,"biz"]);
    const areas=[...AREAS()];nb.filter(b=>b[1]==="biz").forEach(b=>{if(!areas.includes(b[0]))areas.push(b[0])});
    const gone=BLOCKS().map(b=>b[0]).filter(x=>!nb.some(b=>b[0]===x));
    close();cfgSave({blocks:nb,areas,hidden:[...new Set([...(CFG.hidden||[]).filter(h=>!nb.some(b=>b[0]===h)),...gone])]})};
  $("#bkReset").onclick=()=>{close();cfgSave({blocks:null,hidden:null})};
}
async function quickAdd(f){
  const t=$("#qa_t").value.trim();if(!t){$("#qa_t").focus();return}
  const w=$("#qa_w").value,d=$("#qa_d").value,area=$("#qa_a").value,person=f.dataset.person,p=$("#qa_p").value;
  const v={title:t,next:"",area,date:d,p,recur:"",status:"open",contact:person||"",notes:fmtD(T)+": added",updated:new Date().toISOString()};
  if(w.startsWith("to:")){v.with=w.slice(3);v.kind="effort";v.sent=false;v.contact=v.with}
  else if(w==="disc"){v.with="Ankit";v.kind="call";v.sent=true}
  else{v.with="Ankit";v.kind=w==="me-call"?"call":"effort";v.sent=true}
  if(!db){toast("Saving needs you signed in to claude.ai.");return}
  try{const msg=await newTask(v);close();toast(msg||(v.with==="Ankit"?"Added.":"Added for "+v.with+" – Send it from their block."))}catch(e){fail(e)}
}
let meK="call";
function vMe(){
  const lists=meLists(),c=lists.call,f=lists.effort,held=lists.hold;
  const tabsH=[["call","Calls",c],["effort","Effort",f],["hold","On hold",held]].map(([k,l,x])=>`<button data-mek="${k}" aria-pressed="${meK===k}">${l} <b>${x.length}</b></button>`).join("");
  const x=lists[meK]||[];
  const now=x.filter(m=>meK==="hold"||!m.date||m.date<=T).sort(meK==="hold"?(a,b)=>String(a.hold||a.date||"9").localeCompare(String(b.hold||b.date||"9")):ord);
  const later=meK==="hold"?[]:x.filter(m=>m.date&&m.date>T).sort((a,b)=>a.date.localeCompare(b.date));
  const lt=now.filter(late).length;
  const hint={call:"",effort:"Your own work – review, draft, decide.",hold:"Not in your hands right now. Tap A when it's back with you."}[meK];
  return `<div class="mek">${tabsH}</div>
   <p class="hint" style="margin:2px 2px 10px">${hint}${lt?` <b style="color:var(--bad)">${lt} late.</b>`:""}</p>
   ${now.length?`<div class="tsec">${meK==="hold"?"":`<div class="tsh"><span>Now</span><i>${now.length}</i></div>`}${now.map(m=>miniRow(m,{area:1})).join("")}</div>`:`<div class="empty">${{call:"No calls on you.",effort:"No effort tasks on you.",hold:"Nothing on hold."}[meK]}</div>`}
   ${later.length?`<div class="tsec"><div class="tsh"><span>Later – dated ahead</span><i>${later.length}</i></div>${later.map(m=>miniRow(m,{area:1})).join("")}</div>`:""}`;
}
const sendAllHdr=(n,items)=>{if(!items.length)return"";const w=waLink(n,items);return w.href?`<a class="btn wa sm" href="${esc(w.href)}" data-sentall="${esc(n)}">Send ${items.length}</a>`:`<button class="btn ghost sm" data-copyall="${esc(n)}">Copy ${items.length}</button>`};
function vTeam(){
  const t=team();const names=TEAM.filter(n=>t.some(m=>m.with===n));const ns=t.filter(m=>m.sent===false).length;
  const ph=CFG.phones||{};
  const rr=TEAM.filter(n=>t.some(m=>m.with===n&&needsReminder(m))&&(CFG.reminded||{})[n]!==T);
  const remindBtn=n=>{const items=t.filter(m=>m.with===n&&m.sent!==false);if(!items.length)return"";const w=mixedLink(n,items);
    return w.href?`<a class="btn ghost sm" href="${esc(w.href)}" data-remind="${esc(n)}">Remind</a>`:`<button class="btn ghost sm" data-remindcopy="${esc(n)}">Remind</button>`};
  return `<div class="sum"><span><b>${t.length}</b> with team</span><span><b>${ns}</b> not sent yet</span><span class="late"><b>${t.filter(late).length}</b> late</span><button class="btn ghost sm" data-selmode="1">${selMode?"Cancel select":"Select several"}</button></div>
  ${rr.length?`<div class="panel rround"><div class="phd"><div><h3>Reminder round</h3><small>people with work due or gone quiet – one tap each, once a day</small></div></div><div class="list">${rr.map(n=>{const due=t.filter(m=>m.with===n&&needsReminder(m));return `<div class="rr"><div><b>${esc(n)}</b> · ${due.length} due<small>${esc(due.slice(0,2).map(m=>m.title).join("; "))}${due.length>2?"…":""} · ${esc(remindedAgo(n))}</small></div>${remindBtn(n)}</div>`}).join("")}</div></div>`:""}
  <div class="people">${names.map(n=>{const x=t.filter(m=>m.with===n),un=x.filter(m=>m.sent===false),s=x.filter(m=>m.sent!==false);
   return `<div class="panel pcard"><div class="phd"><div><h3 style="font-size:18px">${esc(n)}</h3><small>${esc(remindedAgo(n))}</small></div><div style="display:flex;gap:6px">${sendAllHdr(n,un)}${remindBtn(n)}</div></div>
   ${un.length?`<div class="grp"><span>Not sent · ${un.length}</span></div>${list(un,{kind:1,area:1,send:1})}`:""}
   ${s.length?`<div class="grp"><span>In progress · ${s.length}</span></div>${list(s,{kind:1,area:1})}`:""}</div>`}).join("")||'<div class="empty">Nothing with the team. Write “Praveen to …” in the box above.</div>'}</div>
  <div class="bar"><button class="btn ghost sm" data-tab="setup">Numbers, chasing and message wording ›</button></div>`;
}
function vCal(){
  if(!calM)calM=T.slice(0,7);if(!calD)calD=T;
  const first=parse(calM+"-01");const start=new Date(first);start.setDate(1-((first.getDay()+6)%7));
  const show=k=>calF==="all"||calF===k;
  const evOn=d=>show("meet")?E.filter(e=>e.date===d).sort((a,b)=>(a.time||"").localeCompare(b.time||"")):[];
  const dueOn=d=>M.filter(m=>open(m)&&m.date===d);
  const tkOn=d=>show("task")?dueOn(d).filter(m=>!isMoneyArea(m.area)):[];
  const moOn=d=>show("money")?dueOn(d).filter(m=>isMoneyArea(m.area)):[];
  const ecls=e=>/hear|court|case/i.test(e.type+" "+e.title)?"hr":/visit|session|meet/i.test(e.type+" "+e.title)?"vi":"";
  let cells="";for(let i=0;i<42;i++){const x=new Date(start);x.setDate(start.getDate()+i);const d=iso(x);
    if(i>=35&&d.slice(0,7)!==calM)break;
    const ev=evOn(d),tk=tkOn(d),mo=moOn(d);const items=[...ev.map(e=>`<span class="cch ${ecls(e)}">${e.time?esc(e.time)+" ":""}${esc(e.title)}</span>`),...tk.map(m=>`<span class="cch tk ${late(m)?"l":""}">${esc(m.title)}</span>`),...mo.map(m=>`<span class="cch mn ${late(m)?"l":""}">${esc(lakh(amtOf(m)))} ${esc(m.contact||m.title)}</span>`)];
    cells+=`<button class="cd ${x.getDay()===0?"su":""} ${d.slice(0,7)!==calM?"out":""} ${d===T?"today":""} ${d===calD?"pick":""}" data-cald="${d}" aria-label="${esc(fmtW(d))}: ${tk.length} tasks, ${ev.length} reminders, ${mo.length} money"><span class="n">${x.getDate()}</span>${items.slice(0,3).join("")}${items.length>3?`<span class="cmore">+${items.length-3}</span>`:""}</button>`}
  const mName=first.toLocaleDateString("en-IN",{month:"long",year:"numeric"});
  const dev=evOn(calD),dtk=tkOn(calD).sort(ord),dmo=mSrt(moOn(calD));
  const dl=calD<=T?M.filter(m=>open(m)&&late(m)&&m.date<calD&&show(isMoneyArea(m.area)?"money":"task")).sort(ord):[];
  const day=`<div class="panel dayp" id="dayp"><div class="phd"><div><h3>${esc(fmtW(calD))}</h3><small>${esc(rel(calD))}</small></div>
    <div class="bar" style="margin:0"><button class="btn ghost sm" data-addmode="task">+ Task</button><button class="btn ghost sm" data-addmode="rem">+ Reminder</button><button class="btn ghost sm" data-addmode="money">+ Money</button></div></div>
   ${show("task")?dtk.length?`<div class="grp" style="margin-top:4px"><span>Tasks · ${dtk.length}</span></div><div class="dxl" style="max-height:none">${dtk.map(m=>miniRow(m,{who:isTeam(m),area:1})).join("")}</div>`:'<div class="grp" style="margin-top:4px"><span>Tasks · 0</span></div><div class="hint" style="margin:0 2px 6px">No task due.</div>':""}
   ${show("meet")?`<div class="grp" style="margin-top:10px"><span>Reminders · ${dev.length}</span></div>`+(dev.length?`<div class="agenda">${dev.map(evRow).join("")}</div>`:'<div class="hint" style="margin:0 2px 6px">Nothing scheduled.</div>'):""}
   ${show("money")?`<div class="grp" style="margin-top:10px"><span>Money · ${dmo.length}${dmo.length?" · "+lakh(mSum(dmo)):""}</span></div>`+(dmo.length?`<div class="dxl" style="max-height:none">${dmo.map(m=>miniRow(m,{lead:1})).join("")}</div>`:'<div class="hint" style="margin:0 2px 6px">Nothing to collect or pay.</div>'):""}
   ${dl.length?`<details class="more" style="margin-top:10px"><summary>Also overdue · ${dl.length}</summary><div class="dxl" style="max-height:none;margin-top:6px">${dl.map(m=>miniRow(m,{area:1})).join("")}</div></details>`:""}</div>`;
  const wk=[];for(let k=0;k<7;k++){const d=addD(T,k);const ev=evOn(d),tk=tkOn(d),mo=moOn(d);
    const line=[...tk.slice(0,2).map(m=>m.title),...ev.map(e=>(e.time?e.time+" ":"")+e.title),...mo.slice(0,2).map(m=>m.title)];
    wk.push(`<button class="wr ${d===T?"today":""} ${d===calD?"pick":""}" data-cald="${d}"><span class="dd">${esc(fmtW(d).split(",")[0])} ${parse(d).getDate()}<small>${esc(rel(d))}</small></span><span class="ee ${line.length?"":"no"}">${line.length?esc(line.slice(0,3).join(" · ")):"Free"}</span><span class="cc3">${tk.length?`<span style="color:var(--effort)">${tk.length}T</span>`:""}${ev.length?`<span style="color:var(--call)">${ev.length}R</span>`:""}${mo.length?`<span style="color:var(--team)">${lakh(mSum(mo))}</span>`:""}</span></button>`)}
  const wE=E.filter(e=>e.date>=T&&e.date<=addD(T,6)).length,wT=M.filter(m=>open(m)&&m.date&&m.date>=T&&m.date<=addD(T,6));
  const wTk=wT.filter(m=>!isMoneyArea(m.area)),wMo=wT.filter(m=>isMoneyArea(m.area));
  const past=E.filter(e=>e.date<T).sort((a,b)=>b.date.localeCompare(a.date)).slice(0,15);
  return `<div class="cal"><div class="calh"><button data-calm="-1" aria-label="Previous month">‹</button><b>${esc(mName)}</b><button data-calm="1" aria-label="Next month">›</button><span class="sp"></span><button data-calm="t" style="padding:0 10px;font-size:14px">Today</button>${[["task","Tasks"],["money","Money"],["meet","Meetings"]].map(([k,l])=>`<button class="calf" data-calf="${k}" aria-pressed="${calF===k}">${l}</button>`).join("")}<button data-addmode="rem" aria-label="Add reminder">+</button></div>
   <div class="cg">${["M","T","W","T","F","S","S"].map((w,i)=>`<div class="wd ${i===6?"su":""}">${w}</div>`).join("")}${cells}</div>
   <p class="hint" style="margin:8px 2px 0">${calF==="all"?"Tasks, reminders and money, by the day they are due. Tap a day for the three lists below.":`Showing ${calF==="task"?"tasks":calF==="money"?"money":"meetings and reminders"} only – tap that button again for everything.`}</p></div>
  <div class="cols" style="align-items:start">${day}
   <div class="panel"><div class="phd"><div><h3>Next 7 days</h3><small>${wTk.length} task${wTk.length===1?"":"s"} · ${wE} reminder${wE===1?"":"s"}${wMo.length?" · "+lakh(mSum(wMo))+" money":""}</small></div></div><div class="wk">${wk.join("")}</div></div></div>
  ${past.length?`<details class="more"><summary>Past entries</summary><div class="agenda" style="margin-top:8px">${past.map(evRow).join("")}</div></details>`:""}`;
}
function vAll(){
  const q=allF.q.toLowerCase();
  const x=M.filter(m=>(!isMoney(m)||/^money$/i.test(allF.a||""))&&(allF.st==="late"?late(m):allF.st==="stale"?stale(m):allF.st==="all"?true:m.status===allF.st)&&(!allF.a||m.area===allF.a)&&(!q||[m.title,m.next,m.contact,m.with,m.notes].join(" ").toLowerCase().includes(q)));
  const wk=addD(T,-6),doneW=W().filter(m=>m.status==="done"&&m.updated&&m.updated.slice(0,10)>=wk).length,st=W().filter(stale).length;
  const review=`<details class="panel more" ${allF.st==="stale"?"open":""}><summary>Weekly review – 20 minutes on Sunday</summary>
   <div class="stats4" style="margin-top:10px"><div><b>${doneW}</b><span>done this week</span></div><div><b style="color:var(--bad)">${W().filter(late).length}</b><span>late</span></div><div><b style="color:var(--warn)">${st}</b><span>no update 10+ days</span></div><div><b>${team().length}</b><span>with team</span></div></div>
   <ol class="steps"><li>Empty your head into the box on My tasks – everything not yet written down.</li><li>Go through <button class="btn ghost sm" data-st="late">Late</button> – give each a new date, or drop it.</li><li>Go through <button class="btn ghost sm" data-st="stale">Stale</button> – for each: do it, hand it over, put on hold, or delete.</li><li>Open Team tasks – Ask status from each person with work pending.</li><li>Check next week on the Calendar and set Monday's top 3.</li></ol></details>`;
  return review+`<div class="bar"><input id="q" type="search" placeholder="Search task, person, note…" value="${esc(allF.q)}" style="max-width:320px">
   <select id="fa" style="max-width:210px"><option value="">All areas</option>${AREAS().map(a=>`<option ${a===allF.a?"selected":""}>${esc(a)}</option>`).join("")}</select>
   <div class="seg">${[["open","Open"],["late","Late"],["stale","Stale"],["hold","On hold"],["done","Done"],["all","All"]].map(([k,v])=>`<button data-st="${k}" aria-pressed="${allF.st===k}">${v}</button>`).join("")}</div></div>
  ${allF.st==="done"?`<div class="bar"><input id="rpcode" placeholder="Task code – T120" style="max-width:160px" aria-label="Task code to reopen"><button class="btn sm" id="rpdo">Reopen</button><span class="hint">${x.length} done · or tap the ✓ on any row to put it back.</span></div>`:""}
  <div class="panel">${grouped(x,m=>m.area,{kind:1,who:1,none:"No tasks match."},AREAS())}</div>
  <div class="bar"><button class="btn ghost sm" data-tab="setup">Add or remove an area in Setup ›</button></div>`;
}
/* Setup is where the desk's own rules live: who is on the team and how to reach them, the words
   every WhatsApp message is built from, and the areas a task can sit in. Read rarely, so it is
   ordered by how often he comes here: people, wording, areas, then what the desk holds. */
function vSetup(){
  const ph=CFG.phones||{};
  const people=[...new Set([...TEAM,...Object.keys(ph)])];
  const added=new Set(CFG.people||[]);            /* people he added himself – those can go again */
  const noNum=people.filter(n=>!ph[n]&&team().some(m=>m.with===n));
  const sample=team().filter(m=>m.sent!==false)[0]||team()[0]||mine()[0];
  const who=sample?(isTeam(sample)?sample.with:"Praveen"):"Praveen";
  const preview=sample?waLink(who,[sample]).txt:fill("greet",{name:who})+" "+TPL("open");
  const NXT={1:2,2:3,3:7,7:1};

  const prow=n=>{const k=team().filter(m=>m.with===n).length,miss=!ph[n];
    return `<div class="stpr${miss&&k?" warn":""}">
     <span class="stpn"><b>${esc(n)}</b><small>${k?k+" open":"nothing open"}${miss?" · no number":""}</small></span>
     <input inputmode="numeric" data-ph="${esc(n)}" value="${esc(ph[n]||"")}" placeholder="91XXXXXXXXXX" aria-label="WhatsApp number for ${esc(n)}">
     <button class="cadb" data-cad="${esc(n)}|${NXT[cad(n)]||2}" aria-label="Chasing ${esc(n)} every ${cad(n)} days – tap for a different gap" title="Tap for a different gap">chase <b>${cad(n)}d</b></button>
     ${added.has(n)&&!k?`<button class="ib del" data-delperson="${esc(n)}" aria-label="Remove ${esc(n)} from the team" title="Remove ${esc(n)}">${IC.x}</button>`:`<span class="stpsl" aria-hidden="true"></span>`}
    </div>`};

  return `<div class="stp">
  <section class="panel stpc wide">
    <div class="phd"><div><h3>Your team</h3><small>a number to reach each person, and how often to chase</small></div>
      ${noNum.length?`<span class="ch2 l">${noNum.length} need a number</span>`:`<span class="ch2 g">${people.length} people</span>`}</div>
    <div class="stpt">${people.map(prow).join("")}</div>
    <div class="stpadd">
      <input id="st_newname" placeholder="Add someone – name" aria-label="New team member's name" autocomplete="off" spellcheck="false">
      <input id="st_newph" inputmode="numeric" placeholder="91XXXXXXXXXX" aria-label="WhatsApp number for the new team member">
      <button class="btn sm" id="st_addperson">Add to team</button>
    </div>
    <p class="hint">A number is saved the moment you leave the box. Someone new can be given tasks straight away; without a number Desk cannot send them on WhatsApp.</p>
  </section>

  <section class="panel stpc wide">
    <div class="phd"><div><h3>Message wording</h3><small>every WhatsApp message Desk writes is built from these six lines</small></div>
      <span class="sectbtn"><button class="btn ghost sm" data-tab="msg">Every message type</button><button class="btn ghost sm" id="st_tplreset">Reset to default</button></span></div>
    <div class="stpwrap">
      <div>
        <div class="stpw">${Object.keys(TPLD).map(k=>{const cur=(CFG.tpl||{})[k],on=cur!==undefined&&String(cur).trim()!==""&&cur!==TPLD[k];
          return `<div class="stpf"><label class="lbl" for="tpl_${k}">${esc(TPLL[k])}${on?' <span class="ch2">edited</span>':""}</label>
          <textarea id="tpl_${k}" data-tpl="${k}" rows="2" placeholder="${esc(TPLD[k])}" aria-label="${esc(TPLL[k])}">${esc(cur===undefined?"":cur)}</textarea></div>`}).join("")}</div>
        <p class="hint">{name} is the person, {task} is the task. An empty box uses the grey line.</p>
      </div>
      <div class="stppv">
        <div class="grp" style="margin-top:0"><span>How it reads</span><i>${sample?esc(who):"example"}</i></div>
        <div class="stprev">${esc(preview)}</div>
      </div>
    </div>
    <div class="acts"><span></span><button class="btn" id="st_savetpl">Save wording</button></div>
  </section>

  <section class="panel stpc">
    <div class="phd"><div><h3>Areas</h3><small>the buckets a task can belong to</small></div></div>
    <div class="stpa">${AREAS().map(a=>{const k=M.filter(m=>open(m)&&m.area===a).length;
      return `<span class="stpg"><b>${esc(a)}</b>${k?`<small>${k}</small>`:`<button class="ib" data-delarea="${esc(a)}" title="Remove ${esc(a)}" aria-label="Remove the area ${esc(a)}">${IC.x}</button>`}</span>`}).join("")}</div>
    <div class="stpadd two"><input id="st_newarea" placeholder="Add an area, e.g. Ikla land" aria-label="New area"><button class="btn sm" id="st_addarea">Add area</button></div>
    <p class="hint">An area with open tasks keeps its count instead of a cross – move or close those tasks to remove it. Board blocks are renamed and reordered from Board › Edit blocks.</p>
  </section>

  <section class="panel stpc">
    <div class="phd"><div><h3>This desk</h3><small>what is in it right now</small></div></div>
    <div class="stats4"><div><b>${W().filter(open).length}</b><span>open tasks</span></div><div><b style="color:var(--bad)">${W().filter(late).length}</b><span>late</span></div>
     <div><b>${E.length}</b><span>calendar entries</span></div><div><b>${M.filter(m=>m.status==="done").length}</b><span>done, all time</span></div></div>
    <div class="bar" style="margin-top:12px"><button class="btn ghost sm" data-tab="all">All tasks</button><button class="btn ghost sm" data-arr="1">Edit Board blocks</button><button class="btn ghost sm" data-tab="money">Money</button></div>
  </section>
  </div>`;
}
function render(){
  ensureNos();  /* every open task carries its code (T95 / A12), whichever screen it was added from */
  document.querySelectorAll("#tabs button").forEach(b=>b.setAttribute("aria-selected",b.dataset.tab===tab));
  {const tb=todayBuckets();$('[data-tab=today]').innerHTML="Today"+(tb.first.length+tb.wait.length?`<span class="n hot">${tb.first.length+tb.wait.length}</span>`:"");
   const ts=toSend();$('[data-tab=people]').innerHTML="People"+(ts.total?`<span class="n tm">${ts.total}</span>`:"");
   const hb=$("#hgb");if(hb){const k=tb.first.length+ts.total;hb.hidden=!k;hb.textContent=k}const hg=$("#hglance");if(hg)hg.setAttribute("aria-pressed",tab==="glance");}
  for(const v of ["today","blocks","people","calendar","money","setup","pipe","glance","sum","me","team","msg","all"])$("#v-"+v).hidden=v!==tab;
  $("#v-"+tab).innerHTML={glance:vGlance,pipe:vPipe,money:vMoney,setup:vSetup,today:vToday,people:vPeople,msg:vMsg,sum:vSum,blocks:vBlocks,me:vMe,team:vTeam,calendar:vCal,all:vAll}[tab]();
  if(!(document.activeElement&&document.activeElement.closest&&document.activeElement.closest("#review")))renderReview();
  renderSel();
}
function renderSel(){
  const bar=$("#selbar");document.body.classList.toggle("selecting",selMode);
  if(!selMode){bar.hidden=true;return}
  const items=[...sel].map(id=>M.find(m=>m.id===id)).filter(Boolean);bar.hidden=false;
  const tm=items.filter(isTeam),me=items.filter(m=>!isTeam(m));
  const g=by(tm,m=>m.with);
  bar.innerHTML=`<div class="in"><span class="cnt">${items.length} selected</span>
   ${[...g.entries()].map(([n,x])=>{const w=mixedLink(n,x);return w.href?`<a class="btn wa sm" href="${esc(w.href)}" data-bulksend="${esc(n)}">WhatsApp ${esc(n)} (${x.length})</a>`:`<button class="btn ghost sm" data-bulkcopy="${esc(n)}">Copy for ${esc(n)} (${x.length})</button>`}).join("")}
   ${me.length?`<button class="btn sm" data-bulkmove="1">Hand over ${me.length} →</button>`:""}
   ${items.length?`<button class="btn good sm" data-bulkdone="1">Done ${items.length}</button>`:""}
   <button class="btn ghost sm" data-selmode="1">Cancel</button></div>`;
}
function go(t){if(!qq)srchOn=false;if(t!=="blocks"||tab==="blocks")blk="";
  /* moving to another tab closes whatever was left open */
  if(t!==tab){if(!sheet.hidden)close();sumO=null;openC.clear();try{localStorage.removeItem("ad.openC")}catch(e){}askHold=""}
  tab=t;try{history.replaceState(null,"","#"+t)}catch(e){}render();scrollTo(0,0)}

/* capture */
const MONTHS=["jan","feb","mar","apr","may","jun","jul","aug","sep","oct","nov","dec"];
function findDate(low){
  if(/\btoday\b|\btonight\b/.test(low))return T;if(/\btomorrow\b|\btmrw\b/.test(low))return addD(T,1);
  const wd=["sun","mon","tue","wed","thu","fri","sat"];const m1=low.match(/\b(sun|mon|tue|wed|thu|fri|sat)[a-z]*\b/);
  if(m1){let dd=(wd.indexOf(m1[1])-new Date().getDay()+7)%7;if(dd===0)dd=7;return addD(T,dd)}
  const m2=low.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s*(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*/);
  if(m2){const y=new Date().getFullYear();let d=new Date(y,MONTHS.indexOf(m2[2]),+m2[1]);if(iso(d)<addD(T,-60))d=new Date(y+1,MONTHS.indexOf(m2[2]),+m2[1]);return iso(d)}
  return "";
}
function localParse(text){
  const A=AREAS();
  return text.split(/\n|;|•/).map(s=>s.trim()).filter(s=>s.length>2).map(line=>{
    const low=line.toLowerCase();const date=findDate(low);
    const who=TEAM.find(n=>new RegExp("(^|@|\\b)"+n.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g,"\\$&")+"\\b").test(low));
    const tm=low.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/);const time=tm?pad((+tm[1]%12)+(tm[3]==="pm"?12:0))+":"+(tm[2]||"00"):"";
    const ev=/\b(hearing|visit|meeting|session|appointment)\b/.test(low)&&date;
    const toTeam=!ev&&who&&(low.startsWith(who.toLowerCase())||low.startsWith("@")||/\b(assign|delegate)\b/.test(low));
    const call=/^(call|ask|remind|check|follow ?up|coordinate|tell|inform|chase|speak|talk|update|message|confirm|send)\b/.test(low);
    const kw=[[/\bepc\b|rajnish|narendra|lalit/,"EPC"],[/\bryan\b|shalu/,"Ryan"],[/sudhir|fns|s3v/,"Sudhir"],[/holdpoint|galaxy|shammi|himanshu|boom barrier/,"HoldPoint"],[/neha|meesho|amazon|flipkart|akhil/,"Neha Enterprises"],[/\b(case|hearing|appeal|tribunal|rejoinder|notice|court|ed\b)/,"Litigation"],[/minenii|jitender|varun/,"Minenii"],[/piyush|minocha|phmg|crm|sachin/,"Firm"],[/\b(fee|recover|interest|receipt|payment|pay\b|rent|committee)\b/,"Money"],[/areeb|client|nitin/,"Other clients"]];
    let area=(kw.find(([r])=>r.test(low))||[])[1]||"Personal";if(!A.includes(area))area=A[A.length-1];
    const clean=line.replace(/\s*[-–,]?\s*\b(urgent|asap|p1)\b/ig,"").trim();
    return {title:clean.charAt(0).toUpperCase()+clean.slice(1),k:ev?"event":call?"call":"effort",who:toTeam?who:"Ankit",area,contact:call&&who?who:"",next:"",date,time,type:/hearing/.test(low)?"Hearing":/visit/.test(low)?"Visit":"Meeting",where:"",p:/\b(urgent|asap|p1|today)\b/.test(low)?"P1":"P2",match:""};
  });
}
function prompt(text){
  const open=M.filter(m=>m.status!=="done").map(m=>m.id+" | "+m.title+" | "+m.area+" | "+(isTeam(m)?m.with:"Ankit")).join("\n");
  return `You sort new tasks for Ankit Choudhary, a Chartered Accountant (partner, PHMG & Associates) who also runs Minenii, guides HoldPoint and his brother Pulkit's e-commerce, and handles litigation. Today is ${new Date().toDateString()} (${T}).

Split the note into separate tasks. For each, answer two questions and fill the fields:
1. who: "Ankit" if Ankit must act himself; otherwise the team member who should do it, exactly one of ${JSON.stringify(TEAM)}. Use a team member only when the note gives the task to them ("Praveen to file…", "ask Sachin to build…" where Sachin does the work). "Call X / ask X / check with X" with no hand-over stays with Ankit.
2. k: "call" if a call, message, reminder or coordination is enough to move it; "effort" if it needs real work – reviewing, drafting, preparing, filing, deciding, laptop work, visits, errands; "event" if it is a hearing, visit, meeting, session or deadline fixed to a date.
Also: title (at most 8 words, party first, e.g. "Areeb – GST registration and fee"), next (one next step starting with a verb), area (exactly one of ${JSON.stringify(AREAS())}), contact (person or party involved, else ""), date (YYYY-MM-DD if said or implied, else ""), time ("HH:MM" 24-hour or ""), type (for events, one of ${JSON.stringify(ETYPES)}), where (for events, else ""), p ("P1" if urgent, today, overdue or a hard deadline, else "P2"), match (id of an existing open task this clearly continues – same party and subject – else "").
Team: Praveen (CA, execution – filings, returns, compliance), Gursimer (support and admin), Sachin (developer – CRM, websites, bot), Piyush (partner), CA Manish (Ryan client finance), Himanshu (HoldPoint operations), Pulkit (e-commerce, HoldPoint), Jitender (Minenii), Vaibhav (counsel on KSEM, Imran, CAT), Nitin (education portal).
Areas: EPC and Ryan are key clients (EPC: Rajnish, Narendra, Lalit ji; Ryan: CA Manish, Shalu); Sudhir is a key client with his own area (incl. FNS, S3V, his interest); "Other clients" for every other client (Areeb, Anushri, Nitin's portal…); "Litigation" for cases unless they are EPC's or Ryan's; "HoldPoint" (parking automation – Himanshu, Galaxy, Shammi); "Neha Enterprises" (Pulkit and Neha's e-commerce – Meesho, Amazon, Flipkart, Akhil); "Minenii" (Minenii company work, leads, Jitender); "Firm" (PHMG internal matters, Piyush, CRM and tech with Sachin); "Money" (personal payments and recoveries not tied to a client above); "Personal" (home, health, growth, own admin).

Existing open tasks (id | title | area | who):
${open}

Use only what the note says; never invent names, amounts or dates.
Reply with only JSON: {"items":[{"who":"","k":"","title":"","next":"","area":"","contact":"","date":"","time":"","type":"","where":"","p":"","match":""}]}

Note:
"""${text}"""`;
}
async function organize(){
  const text=$("#cap").value.trim();if(!text||busy)return;
  busy=true;const b=$("#org");b.disabled=true;b.textContent="Organizing…";
  let items=null;
  if(sample){try{const r=await sample.json(prompt(text),{modelTier:"default"});items=Array.isArray(r)?r:r&&r.items}catch(e){if(["not_granted","sampling_disabled","not_declared","capability_disabled","capability_removed"].includes(e&&e.code))sample=null;toast("Sorted with simple rules – check each line.")}}
  if(!Array.isArray(items)||!items.length)items=localParse(text);
  const A=AREAS();
  props=items.filter(i=>i&&i.title).map(i=>({on:true,k:["call","effort","event"].includes(i.k)?i.k:"effort",who:TEAM.includes(i.who)?i.who:"Ankit",title:String(i.title).slice(0,140),next:String(i.next||""),area:A.includes(i.area)?i.area:A[A.length-1],contact:String(i.contact||""),date:okDate(i.date)?i.date:"",time:/^\d{2}:\d{2}$/.test(i.time||"")?i.time:"",type:ETYPES.includes(i.type)?i.type:"Meeting",where:String(i.where||""),p:i.p==="P1"?"P1":"P2",match:M.some(m=>m.id===i.match)?i.match:""}));
  busy=false;b.disabled=false;b.textContent="Organize";renderReview();
}
function renderReview(){
  const r=$("#review");if(!r)return;if(!props.length){r.innerHTML="";return}
  const A=AREAS();
  r.innerHTML=props.map((p,i)=>{const mt=p.match&&M.find(m=>m.id===p.match);return `<div class="prop" data-k="${esc(p.k)}">
   <input type="checkbox" data-pi="${i}" data-pf="on" ${p.on?"checked":""} aria-label="Include">
   <div><input data-pi="${i}" data-pf="title" value="${esc(p.title)}" style="font-weight:600;padding:6px 8px">
   ${mt?`<div class="match">Progress on: ${esc(mt.title)} <button class="btn ghost sm" data-unmatch="${i}" style="min-height:26px;padding:2px 8px">Make it new</button></div>`:""}
   <div class="pf">
    <select data-pi="${i}" data-pf="who" aria-label="Whose">${["Ankit",...TEAM].map(n=>`<option value="${esc(n)}" ${n===p.who?"selected":""}>${n==="Ankit"?"Me":esc(n)}</option>`).join("")}</select>
    <select data-pi="${i}" data-pf="k" aria-label="Type">${[["call","Call"],["effort","Effort"],["event","Calendar"]].map(([k,v])=>`<option value="${k}" ${p.k===k?"selected":""}>${v}</option>`).join("")}</select>
    <select data-pi="${i}" data-pf="area" aria-label="Area">${A.map(a=>`<option ${a===p.area?"selected":""}>${esc(a)}</option>`).join("")}</select>
    <input type="date" data-pi="${i}" data-pf="date" value="${esc(p.date)}" aria-label="Date">
    <select data-pi="${i}" data-pf="p" aria-label="Priority"><option ${p.p==="P2"?"selected":""}>P2</option><option ${p.p==="P1"?"selected":""}>P1</option></select>
   </div>${p.next?`<div class="nx" style="margin-top:4px">→ ${esc(p.next)}</div>`:""}</div></div>`}).join("")+
  `<div class="caprow"><button class="btn ghost sm" id="discard">Discard</button><button class="btn good" id="addAll">Add ${props.filter(p=>p.on).length}</button></div>`;
}
async function addAll(){
  if(!db){toast("Saving needs you signed in to claude.ai.");return}
  const sel=props.filter(p=>p.on);let n=0,tm=0,out=0;const now=new Date().toISOString();
  for(const p of sel){
    try{
      if(p.k==="event"){if(!p.date){toast("“"+p.title+"” needs a date.");continue}
        await db.collection("events").add({title:p.title,date:p.date,time:p.time,type:p.type,area:p.area,where:p.where,notes:p.next,updated:now})}
      else if(p.match){const m=M.find(x=>x.id===p.match);if(!m)continue;
        const u={next:p.next||m.next,kind:p.k,with:p.who,updated:now,notes:fmtD(T)+": "+p.title+(m.notes?"\n"+m.notes:"")};
        if(p.date)u.date=p.date;if(p.p==="P1")u.p="P1";if(TEAM.includes(p.who)&&p.who!==m.with)u.sent=false;
        await db.collection("matters").doc(m.id).update(u)}
      else{const msg=await newTask({title:p.title,next:p.next,area:p.area,with:p.who,kind:p.k,sent:!TEAM.includes(p.who),contact:p.contact,date:p.date,p:p.p,recur:"",status:"open",notes:fmtD(T)+": added",updated:now});if(msg)out++}
      n++;if(TEAM.includes(p.who))tm++;
    }catch(e){fail(e);break}
  }
  if(n){props=[];close();toast(n+" added"+(out?" · "+out+" sent on WhatsApp":tm?" · "+tm+" for the team – tap Send in their block":"")+".");render()}
}

/* notifications – the bell in the header */
const ago=at=>{const s=(Date.now()-Date.parse(at||""))/1000;if(!(s>=0))return"";if(s<60)return"just now";if(s<3600)return Math.floor(s/60)+" min ago";if(s<86400)return Math.floor(s/3600)+" h ago";return fmtD(String(at).slice(0,10))};
function bellBadge(){const n=AL.filter(a=>!a.read).length,b=$("#hnb");if(!b)return;b.hidden=!n;b.textContent=n>99?"99+":n;const h=$("#hbell");if(h)h.setAttribute("aria-label",n?n+" new notifications":"Notifications")}
async function markAlRead(xs){if(!db)return;for(const a of xs){a.read=true;try{await db.collection("alerts").doc(a.id).update({read:true})}catch(e){}}bellBadge()}
function alertsSheet(opening){
  if(opening)alSeen=new Set(AL.filter(a=>!a.read).map(a=>a.id));
  const item=a=>`<div class="al k-${esc(a.kind||"message")}${alSeen.has(a.id)?" un":""}"><span class="ald" aria-hidden="true"></span><div class="alb"><div class="alh"><b>${esc(a.title)}</b><small>${esc(ago(a.at))}</small></div>${a.body?`<div class="alt">${esc(a.body)}</div>`:""}${(a.codes||[]).length?`<div class="alc">${a.codes.map(c=>`<button class="chip" data-alcode="${esc(c)}" title="Open ${esc(c)}">${esc(c)}</button>`).join("")}</div>`:""}</div><button class="alx" data-alx="${esc(a.id)}" aria-label="Remove this notification" title="Remove">×</button></div>`;
  const nw=AL.filter(a=>alSeen.has(a.id)),old=AL.filter(a=>!alSeen.has(a.id));
  sheet.innerHTML=`<div class="card alcard"><div class="shd"><b style="font-size:18px">Notifications</b><span class="bar" style="margin:0">${AL.length?`<button class="btn ghost sm" data-alclear="1">Clear all</button>`:""}<button type="button" class="btn ghost sm" data-close>Close</button></span></div>
   ${AL.length?`${nw.length?`<div class="grp">New · ${nw.length}</div>${nw.map(item).join("")}`:""}${old.length?`<div class="grp">Earlier</div>${old.slice(0,80).map(item).join("")}`:""}`:`<div class="empty">No notifications yet. When the team replies on WhatsApp – done, working, remarks, messages – it shows up here.</div>`}</div>`;
  sheet.dataset.k="alerts";sheet.hidden=false;
  if(opening)markAlRead(AL.filter(a=>!a.read));
}
/* Replies to check – answer from the business number */
async function sendRp(id){
  const r=RP.find(x=>x.id===id);if(!r)return;const ta=document.querySelector(`[data-rpt="${CSS.escape(id)}"]`);const text=((ta&&ta.value)||rpDraft[id]||"").trim();
  if(!text){toast("Type a reply first.");if(ta)ta.focus();return}
  const done=()=>{rpOpen="";delete rpDraft[id];render()};
  if(window.deskBot&&window.deskBot.reply){toast("Sending to "+(r.name||r.phone)+"…");
    const x=await window.deskBot.reply({reply_id:id,text});
    if(x&&x.ok){toast(x.used_template?"Sent to "+(r.name||r.phone)+" – the full text goes as soon as they reply.":"Sent to "+(r.name||r.phone)+" from the business number.");done();return}
    toast("Bot couldn't send"+(x&&x.error?" ("+x.error+")":"")+" – opening WhatsApp instead.")}
  window.open("https://wa.me/"+String(r.phone||"").replace(/\D/g,"")+"?text="+encodeURIComponent(text),"_blank");
  try{if(db)await db.collection("replies").doc(id).update({replied:text,repliedAt:new Date().toISOString()})}catch(e){}
  done();
}
document.addEventListener("input",e=>{const t=e.target;if(t&&t.dataset&&t.dataset.rpt!==undefined)rpDraft[t.dataset.rpt]=t.value});

/* task sheet – built for repeated progress updates */
const sheet=$("#sheet");let cur=null;
function close(){sheet.hidden=true;sheet.innerHTML="";cur=null;delete sheet.dataset.k}
function taskSheet(m){
  cur=Object.assign({with:"Ankit",kind:"effort",area:AREAS()[0],p:"P2",status:"open",recur:"",sent:true},m);
  const isNew=!m.id,k=kindOf(cur),tl=String(cur.notes||"").split("\n").filter(Boolean),tm=isTeam(cur),opn=cur.status==="open";
  /* A money entry also carries which way it points, how much, and whose book. Those were set
     once when it was added and could not be changed afterwards, so they get their own row. */
  const mny=isMoney(cur);
  const cn=whoFor(cur),cp=cn?phone(cn):"";
  /* top bar – same actions as on the list */
  let face="";
  if(!isNew&&opn&&!tm){
    if(k==="call")face+=(cp?`<a class="ib call" href="tel:+${cp}" data-ping="${esc(cur.id)}|called" title="Call ${esc(cn)}" aria-label="Call ${esc(cn)}">${IC.call}</a>`:`<button type="button" class="ib call" data-addph="${esc(cn)}|${esc(cur.id)}" title="Add number" aria-label="Add number">${IC.call}</button>`)
      +`<a class="ib wa" href="https://wa.me/${cp}?text=${encodeURIComponent(msgFor(cur,cn))}" data-ping="${esc(cur.id)}|messaged on WhatsApp" title="WhatsApp" aria-label="WhatsApp ${esc(cn)}">${IC.wa}</a>`;
    face+=`<button type="button" class="btn ghost sm" data-move="${esc(cur.id)}">→ Team</button>`;
  }
  if(!isNew&&opn&&tm){
    if(cur.sent===false){const w=waLink(cur.with,[cur]);face+=w.href?`<a class="btn wa sm" href="${esc(w.href)}" data-sent="${esc(cur.id)}">Send</a>`:`<button type="button" class="btn ghost sm" data-copysend="${esc(cur.id)}">Copy</button>`}
    else{const p=phone(cur.with);const txt=hi(cur.with)+" "+TPL("open")+" Any update on "+cur.title+"? Please let me know where it stands. Thanks!";face+=p?`<a class="btn wa sm" href="https://wa.me/${p}?text=${encodeURIComponent(txt)}" data-chased="${esc(cur.id)}">Ask</a>`:`<button type="button" class="btn ghost sm" data-chasecopy="${esc(cur.id)}">Ask</button>`}
    face+=`<button type="button" class="btn ghost sm" id="mBack" title="Take back to me">← Me</button>`;
  }
  const hist=tl.map(l=>{const i=l.indexOf(": ");return `<li>${i>0&&i<8?`<b>${esc(l.slice(0,i))}</b>${esc(l.slice(i+2))}`:esc(l)}</li>`});
  sheet.innerHTML=`<form class="card" id="tf">
  <div class="shd"><input id="f_title" required value="${esc(cur.title||"")}" placeholder="Task" aria-label="Task"><button type="button" class="btn ghost sm" data-close>Close</button></div>
  <div class="tacts">${isNew?"":`<button type="button" class="ib del" id="mDel" title="Delete" aria-label="Delete task">🗑</button>`}${face}<span style="flex:1"></span>${isNew||!opn?"":`<button type="button" class="btn good sm" id="mDone">✓ ${cur.recur?"Done – next round":"Done"}</button>`}<button class="btn sm" type="submit">${isNew?"Add":"Save"}</button></div>
  <div class="tline">
   ${tm?`<label class="tsel"><span>With</span><select id="f_with">${TEAM.map(n=>`<option ${n===cur.with?"selected":""}>${esc(n)}</option>`).join("")}${!TEAM.includes(cur.with)?`<option selected>${esc(cur.with)}</option>`:""}</select></label>`
     :`<select id="f_with" hidden>${["Ankit",...TEAM].map(n=>`<option value="${esc(n)}" ${n===cur.with?"selected":""}>${esc(n)}</option>`).join("")}${cur.with!=="Ankit"&&!TEAM.includes(cur.with)?`<option selected>${esc(cur.with)}</option>`:""}</select>
       <div class="tog kind sm" id="f_kind">${[["call","📞 Call"],["effort","✍ Effort"]].map(([v,t])=>`<button type="button" data-v="${v}" aria-pressed="${k===v}">${t}</button>`).join("")}</div>`}
   ${tm?"":`<label class="tsel"><span>Waiting on</span><select id="f_wait"><option value="">–</option>${[...new Set([...TEAM,...Object.keys(CFG.phones||{}),cur.contact,cur.wait].filter(Boolean))].map(n=>`<option ${n===cur.wait?"selected":""}>${esc(n)}</option>`).join("")}</select></label>`}
   <div class="tog sm" id="f_p">${["P1","P2"].map(v=>`<button type="button" data-v="${v}" aria-pressed="${(cur.p||"P2")===v}">${v}</button>`).join("")}</div>
   ${tm?`<label class="tchk"><input type="checkbox" id="f_sent" ${cur.sent===false?"":"checked"}> Sent</label>`:""}
  </div>
  ${mny?`<div class="tline" id="f_mrow">
   <div class="tog sm" id="f_out">${[["in","To recover"],["out","To pay out"]].map(([v,t])=>`<button type="button" data-v="${v}" aria-pressed="${(cur.out?"out":"in")===v}">${t}</button>`).join("")}</div>
   <label class="tsel"><span>Amount ₹</span><input id="f_amt" inputmode="numeric" value="${esc(cur.amt||"")}" placeholder="40000" aria-label="Amount in rupees"></label>
   <label class="tsel"><span>Whose money</span><select id="f_book"><option value="">Mine – personal</option>${BOOKS().map(a=>`<option ${a===(cur.book||"")?"selected":""}>${esc(a)}</option>`).join("")}</select></label>
  </div>`:""}
  <label class="lbl" for="f_upd">${isNew?"Notes":"What happened?"}</label>
  <textarea id="f_upd" rows="2" placeholder="${isNew?"Optional":"e.g. Spoke to Areeb – he will pay by Friday"}"></textarea>
  ${isNew?"":`<div class="quick" id="qk">${(tm?["Sent reminder","Work in progress","Received – reviewing","Delayed – new date"]:QUICK[k]).map(q=>`<button type="button" data-q="${esc(q)}">${esc(q)}</button>`).join("")}</div>`}
  <label class="lbl" for="f_next">Next step</label><input id="f_next" value="${esc(cur.next||"")}" placeholder="One action with a verb">
  <label class="lbl" for="f_date">Date</label>
  <div class="tdate"><button type="button" data-clr="1">No date</button><button type="button" data-plus="0">Today</button>${[["Tomorrow",1],["+3 days",3],["+1 week",7]].map(([t,n])=>`<button type="button" data-plus="${n}">${t}</button>`).join("")}<input id="f_date" type="date" value="${esc(cur.date||"")}" aria-label="Date"></div>
  <p class="hint" id="f_dhint" style="margin:6px 2px 0"></p>
  ${tl.length?`<span class="lbl">History</span><ul class="tl">${hist.slice(0,3).join("")}</ul>${tl.length>3?`<details class="more"><summary>Older · ${tl.length-3}</summary><ul class="tl" style="margin-top:6px">${hist.slice(3,20).join("")}</ul></details>`:""}`:""}
  <details class="more" ${isNew?"open":""}><summary>Area · contact & mobile · repeat · alert · hold</summary>
   <div class="two"><div><label class="lbl" for="f_area">Area</label><select id="f_area">${[...new Set([...AREAS(),"Growth","Potential Work",cur.area].filter(Boolean))].map(a=>`<option ${a===cur.area?"selected":""}>${esc(a)}</option>`).join("")}</select></div>
   ${mny?"":`<div><label class="lbl" for="f_amt">Amount (₹)</label><input id="f_amt" inputmode="numeric" value="${esc(cur.amt||"")}" placeholder="e.g. 70000"></div>`}
   <div><label class="lbl" for="f_contact">Contact</label><input id="f_contact" value="${esc(cur.contact||"")}" placeholder="who to call"></div>
   <div><label class="lbl" for="f_phone">Contact's mobile</label><input id="f_phone" inputmode="numeric" value="${esc(cn&&cur.contact?phone(cn):"")}" placeholder="91XXXXXXXXXX"></div>
   <div><label class="lbl" for="f_recur">Repeats</label><select id="f_recur">${[["","No"],["daily","Daily"],["weekly","Weekly"],["monthly","Monthly"]].map(([a,b])=>`<option value="${a}" ${(cur.recur||"")===a?"selected":""}>${b}</option>`).join("")}</select></div>
   <div><span class="lbl">Phone alert</span><div class="tdate"><input id="f_time" type="time" value="10:00" aria-label="Reminder time"><a class="btn ghost sm" id="gcal" href="#">🔔 Add</a></div></div>
   <div><label class="lbl" for="f_status">Status</label><select id="f_status">${[["open","Open"],["hold","On hold"],["done","Done"]].map(([a,b])=>`<option value="${a}" ${cur.status===a?"selected":""}>${b}</option>`).join("")}</select></div></div></details>
  ${isNew?`<p class="hint" style="margin:10px 2px 0">To give it to the team, add it first, then tap → Team.</p>`:""}
  </form>`;
  sheet.hidden=false;
  if(isNew)$("#f_title").focus();
  const savePhone=()=>{const c=$("#f_contact").value.trim().split(/[,/&]| and /)[0].trim();let p=$("#f_phone").value.replace(/\D/g,"");if(p.length===10)p="91"+p;if(c&&p&&p!==phone(c))cfgSave({phones:Object.assign({},CFG.phones||{},{[c]:p})},true)};
  $("#tf").onsubmit=e=>{e.preventDefault();const v=read();savePhone();write("matters",m.id,v,m.id?m:null);close()};
  const closeIt=async()=>{const v=read();const mm=Object.assign({},m,v,{id:m.id});close();await write("matters",m.id,v,m);finish(mm)};
  const followUp=async d=>{if(!d)return;const v=read();v.status="open";v.date=d;v.focus="";if(!isTeam(v))v.kind="call";
    v.notes=fmtD(T)+": done – follow up on "+fmtD(d)+(v.notes?"\n"+v.notes:"");close();await write("matters",m.id,v,m);toast(isTeam(v)?"Follow-up set for "+fmtD(d)+".":"Off your list till "+fmtD(d)+" – it comes back under Call.")};
  if($("#mDone"))$("#mDone").onclick=()=>{if(cur.recur){closeIt();return}
    if($("#donebox")){$("#donebox").remove();return}
    $(".tacts").insertAdjacentHTML("afterend",`<div class="donebox" id="donebox"><b>Done – anything left to chase?</b>
      <button type="button" class="btn good sm" id="dbClose">✓ Close it – nothing more</button>
      <span class="hint" style="margin:0 2px">or follow up</span>${[["Tomorrow",1],["3 days",3],["1 week",7]].map(([t,n])=>`<button type="button" class="btn ghost sm" data-fu="${addD(T,n)}">${t}</button>`).join("")}<input type="date" id="dbDate" aria-label="Follow-up date"></div>`);
    $("#dbClose").onclick=closeIt;sheet.querySelectorAll("[data-fu]").forEach(b=>b.onclick=()=>followUp(b.dataset.fu));$("#dbDate").onchange=e=>followUp(e.target.value)};
  const dh=()=>{const d=$("#f_date").value,h=$("#f_dhint");if(!h)return;h.textContent=!d?(tm?"":"Stays on your list now."):d<T?"Overdue since "+fmtD(d)+".":d===T?"On your list today.":tm?"Expected by "+fmtW(d)+".":"Moves to Upcoming and comes back on "+fmtW(d)+"."};
  $("#f_date").addEventListener("change",dh);sheet.querySelectorAll("[data-plus],[data-clr]").forEach(b=>b.addEventListener("click",()=>setTimeout(dh,0)));dh();
  if($("#mDel"))$("#mDel").onclick=()=>{if(!confirmDel){confirmDel=true;const b=$("#mDel");b.textContent="Delete?";b.classList.add("sure");setTimeout(()=>{confirmDel=false;const x=$("#mDel");if(x){x.textContent="🗑";x.classList.remove("sure")}},3000);return}confirmDel=false;del("matters",m.id,m);close()};
  if($("#mBack"))$("#mBack").onclick=async()=>{const v=read();v.with="Ankit";v.kind="call";v.sent=true;v.notes=fmtD(T)+": taken back by me"+(cur.notes?"\n"+cur.notes:"");close();await write("matters",m.id,v,m);toast("Back on you – under Call.")};
  const clr=sheet.querySelector("[data-clr]");if(clr)clr.onclick=()=>{$("#f_date").value=""};
}
let confirmDel=false;
function read(){
  const g=id=>{const el=$("#"+id);return el?el.value.trim():""};
  const kind=($("#f_kind [aria-pressed=true]")||{}).dataset?.v||"effort",p=($("#f_p [aria-pressed=true]")||{}).dataset?.v||"P2";
  const w=g("f_with");const wasTeam=isTeam(cur),nowTeam=TEAM.includes(w);
  const v={title:g("f_title"),with:w,kind,next:g("f_next"),date:g("f_date"),p,area:g("f_area")||cur.area,contact:g("f_contact"),recur:g("f_recur"),status:g("f_status")||"open",notes:cur.notes||""};
  v.sent=nowTeam?($("#f_sent")?$("#f_sent").checked:(wasTeam&&cur.with===w?cur.sent!==false:false)):true;
  if($("#f_out")){v.out=($("#f_out [aria-pressed=true]")||{}).dataset?.v==="out";v.book=g("f_book")}
  if(cur.phase)v.phase=cur.phase;v.due="";if($("#f_amt"))v.amt=+(g("f_amt").replace(/[^\d.]/g,""))||0;
  if($("#f_wait")){v.wait=nowTeam?"":g("f_wait");if(v.wait&&v.wait!==(cur.wait||"")){if(!v.date)v.date=T;if(!v.contact)v.contact=v.wait}}else if(nowTeam)v.wait="";
  if($("#f_focus"))v.focus=$("#f_focus").checked?T:"";if(nowTeam)v.focus="";
  let u=g("f_upd");if(!cur.id&&!u)u="added";
  if(cur.id&&w!==cur.with)u=(u?u+" · ":"")+(nowTeam?"handed to "+w:"taken back by me");
  if(u)v.notes=fmtD(T)+": "+u+(v.notes?"\n"+v.notes:"");
  return v;
}
function moveSheet(m,sug){
  let who=sug||m.with&&TEAM.includes(m.with)?m.with:"";
  const due=addD(T,2);
  sheet.innerHTML=`<form class="card" id="mvf"><div class="shd"><b style="font-size:18px">Hand over</b><button type="button" class="btn ghost sm" data-close>Close</button></div>
   <p style="margin:0 0 8px;font-weight:600">${esc(m.title)}</p>
   <span class="lbl" style="margin-top:0">To</span><div class="who" id="mvWho">${TEAM.map(n=>`<button type="button" data-mv="${esc(n)}" aria-pressed="${n===(sug||"")}">${esc(n)}</button>`).join("")}</div>
   <label class="lbl" for="mv_next">What exactly should they deliver?</label><input id="mv_next" value="${esc(m.next||m.title)}">
   <span class="lbl">By when</span><div class="quick">${[["Tomorrow",1],["2 days",2],["3 days",3],["1 week",7]].map(([t,n])=>`<button type="button" data-mvd="${n}">${t}</button>`).join("")}</div>
   <input id="mv_date" type="date" value="${esc(m.date&&m.date>T?m.date:due)}" style="margin-top:6px;max-width:200px">
   <p class="hint" style="margin:10px 0 0">A clear outcome and a date make the hand-over stick. The task comes back to your Call list on that date if it isn't closed.</p>
   <div class="acts"><div></div><div><button type="submit" class="btn ghost" id="mvSave">Move – send later</button><a class="btn wa" id="mvSend" href="#">Move &amp; send now</a></div></div></form>`;
  sheet.hidden=false;
  const sel=()=>($("#mvWho [aria-pressed=true]")||{}).dataset?.mv||"";
  const upd=()=>{const n=sel();const v=Object.assign({},m,{with:n,next:$("#mv_next").value.trim(),date:$("#mv_date").value});const w=n?waLink(n,[v]):{href:""};const a=$("#mvSend");a.href=w.href||"#";a.style.opacity=w.href?1:.5};
  upd();
  sheet.querySelector("#mvWho").onclick=e=>{const b=e.target.closest("[data-mv]");if(!b)return;sheet.querySelectorAll("[data-mv]").forEach(x=>x.setAttribute("aria-pressed",x===b));upd()};
  sheet.querySelectorAll("[data-mvd]").forEach(b=>b.onclick=()=>{$("#mv_date").value=addD(T,+b.dataset.mvd);upd()});
  $("#mv_next").oninput=upd;$("#mv_date").onchange=upd;
  const doMove=async sent=>{const n=sel();if(!n){toast("Pick who takes it.");return false}
    const v={with:n,sent,next:$("#mv_next").value.trim(),date:$("#mv_date").value,focus:"",notes:fmtD(T)+": handed to "+n+(sent?" – sent on WhatsApp":"")+(m.notes?"\n"+m.notes:"")};
    close();await write("matters",m.id,v,m);toast(sent?"Handed to "+n+" and sent.":"Moved to "+n+" – send it from Team tasks.");return true};
  $("#mvf").onsubmit=e=>{e.preventDefault();doMove(false)};
  $("#mvSend").onclick=e=>{const n=sel();if(!n||$("#mvSend").getAttribute("href")==="#"){e.preventDefault();if(n)toast("No WhatsApp number for "+n+" – add it under Team tasks.");else toast("Pick who takes it.");return}doMove(true)};
}
async function suggestHandover(){
  const mineList=mine().slice(0,120).map(m=>m.id+" | "+m.title+" | next: "+(m.next||"")+" | "+kindOf(m)+" | "+m.area).join("\n");
  sheet.innerHTML=`<div class="card"><div class="shd"><b style="font-size:18px">What can I hand over?</b><button type="button" class="btn ghost sm" data-close>Close</button></div><p class="hint" id="sgState">Claude is reading your list…</p><div class="list" id="sgList"></div></div>`;sheet.hidden=false;
  try{
    const r=await sample.json(`Ankit Choudhary is a Chartered Accountant and partner at PHMG & Associates. He wants to spend his time on clients, judgement and growth, and hand everything else to his team. Today is ${T}.
Team and what each can do: Praveen (CA, execution lead – filings, returns, deposits, compliance, client data), Gursimer (support and EA – follow-ups, data entry, bank and admin work, documents), Sachin (developer – CRM, websites, bot, tech), Piyush (partner – firm accounts, partner matters), CA Manish (Ryan client finance team), Himanshu (HoldPoint operations), Pulkit (e-commerce and HoldPoint), Jitender (Minenii operations), Vaibhav (counsel – KSEM, Imran, CAT cases), Nitin (education portal).
From Ankit's own open tasks below, pick up to 8 that someone on the team can do well without him – routine follow-ups, collections, filings, data gathering, admin, coordination. Keep with Ankit anything needing his judgement, his relationships with key clients, court appearances, decisions, or money between partners.
Tasks (id | title | next | call or effort | area):
${mineList}
Reply with only JSON: {"items":[{"id":"","who":"","next":"what that person should deliver, starting with a verb","why":"one short reason"}]}`,{modelTier:"default"});
    const items=(r&&r.items||[]).filter(i=>M.some(m=>m.id===i.id&&!isTeam(m))&&TEAM.includes(i.who));
    if(!items.length){$("#sgState").textContent="Nothing obvious to hand over – your list looks like your own work.";return}
    $("#sgState").textContent="Tick what you agree with, change the person if needed, then move.";
    $("#sgList").innerHTML=items.map((i,k)=>{const m=M.find(x=>x.id===i.id);return `<div class="sug"><input type="checkbox" checked data-sg="${k}" aria-label="Hand over"><div><b>${esc(m.title)}</b><div class="nx">→ ${esc(i.next||m.next||"")}</div><div class="why">${esc(i.why||"")}</div></div><select data-sgw="${k}">${TEAM.map(n=>`<option ${n===i.who?"selected":""}>${esc(n)}</option>`).join("")}</select></div>`}).join("")+`<div class="acts"><div></div><button class="btn" id="sgGo">Move ticked to team</button></div>`;
    $("#sgGo").onclick=async()=>{let n=0;for(const [k,i] of items.entries()){if(!sheet.querySelector(`[data-sg="${k}"]`).checked)continue;const m=M.find(x=>x.id===i.id);if(!m)continue;const w=sheet.querySelector(`[data-sgw="${k}"]`).value;
      await write("matters",m.id,{with:w,sent:false,next:i.next||m.next,date:m.date&&m.date>T?m.date:addD(T,2),focus:"",notes:fmtD(T)+": handed to "+w+(m.notes?"\n"+m.notes:"")},m);n++}
      close();toast(n+" moved to the team – send them from Team tasks.")};
  }catch(e){$("#sgState").textContent=e&&e.code==="not_granted"?"Claude isn't allowed on this page.":"Couldn't get suggestions – try again later."}
}
async function suggestTop3(){
  const b=$("#sugTop");if(b){b.disabled=true;b.textContent="Thinking…"}
  const L=mine().map(m=>m.id+" | "+m.title+" | "+kindOf(m)+" | "+(m.p||"P2")+" | date "+(m.date||"-")+(late(m)?" LATE":"")+" | "+m.area).join("\n");
  const ev=E.filter(e=>e.date>=T&&e.date<=addD(T,3)).map(e=>e.date+" "+e.title).join("\n");
  try{
    const r=await sample.json(`Pick today's top 3 for Ankit Choudhary, a Chartered Accountant (partner at PHMG & Associates; key clients EPC and Ryan). Today is ${T}. Prefer hard deadlines, things blocking his team or clients, money due, and items tied to the next 3 days' calendar. Mix in at most one Effort task unless deadlines say otherwise.
Calendar next 3 days:
${ev||"none"}
Open tasks (id | title | call or effort | priority | date | area):
${L}
Reply with only JSON: {"items":[{"id":"","why":"one short reason"}]} with exactly 3 items.`,{modelTier:"default"});
    const ids=(r&&r.items||[]).map(i=>i.id).filter(id=>M.some(m=>m.id===id)).slice(0,3);
    for(const m of focusList())if(!ids.includes(m.id))await write("matters",m.id,{focus:""},m);
    for(const id of ids){const m=M.find(x=>x.id===id);await write("matters",id,{focus:T},m)}
    toast(ids.length?"Top 3 set – change any by opening it.":"No suggestion.");
  }catch(e){toast("Couldn't suggest right now.")}
  if(b){b.disabled=false;b.textContent="Suggest"}
}
function bulkMove(ids){
  const items=ids.map(id=>M.find(m=>m.id===id)).filter(m=>m&&!isTeam(m));
  sheet.innerHTML=`<form class="card" id="bmf"><div class="shd"><b style="font-size:18px">Hand over ${items.length}</b><button type="button" class="btn ghost sm" data-close>Close</button></div>
   <ul style="margin:0 0 8px;padding-left:18px">${items.map(m=>`<li>${esc(m.title)}</li>`).join("")}</ul>
   <span class="lbl" style="margin-top:0">To</span><div class="who" id="bmWho">${TEAM.map(n=>`<button type="button" data-mv="${esc(n)}" aria-pressed="false">${esc(n)}</button>`).join("")}</div>
   <span class="lbl">By when</span><div class="quick">${[["Tomorrow",1],["2 days",2],["3 days",3],["1 week",7]].map(([t,n])=>`<button type="button" data-bmd="${n}">${t}</button>`).join("")}</div>
   <input id="bm_date" type="date" value="${addD(T,2)}" style="margin-top:6px;max-width:200px">
   <div class="acts"><div></div><div><button class="btn ghost" type="submit">Move – send later</button><a class="btn wa" id="bmSend" href="#">Move &amp; send now</a></div></div></form>`;
  sheet.hidden=false;
  const who=()=>($("#bmWho [aria-pressed=true]")||{}).dataset?.mv||"";
  const upd=()=>{const n=who();const d=$("#bm_date").value;const w=n?waLink(n,items.map(m=>Object.assign({},m,{with:n,date:m.date&&m.date>T?m.date:d}))):{href:""};$("#bmSend").href=w.href||"#";$("#bmSend").style.opacity=w.href?1:.5};
  sheet.querySelector("#bmWho").onclick=e=>{const b=e.target.closest("[data-mv]");if(!b)return;sheet.querySelectorAll("[data-mv]").forEach(x=>x.setAttribute("aria-pressed",x===b));upd()};
  sheet.querySelectorAll("[data-bmd]").forEach(b=>b.onclick=()=>{$("#bm_date").value=addD(T,+b.dataset.bmd);upd()});$("#bm_date").onchange=upd;upd();
  const go=async sent=>{const n=who();if(!n){toast("Pick who takes them.");return}const d=$("#bm_date").value;close();
    for(const m of items)await write("matters",m.id,{with:n,sent,date:m.date&&m.date>T?m.date:d,focus:"",notes:fmtD(T)+": handed to "+n+(sent?" – sent on WhatsApp":"")+(m.notes?"\n"+m.notes:"")},m);
    sel.clear();selMode=false;render();toast(items.length+" handed to "+n+(sent?" and sent.":" – send from Team tasks."))};
  $("#bmf").onsubmit=e=>{e.preventDefault();go(false)};
  $("#bmSend").onclick=e=>{if($("#bmSend").getAttribute("href")==="#"){e.preventDefault();toast(who()?"No WhatsApp number for "+who()+".":"Pick who takes them.");return}go(true)};
}
async function logSend(n,items){
  for(const m of items){const was=m.sent===false;const k=(m.rem||0)+(was?0:1);
    const u={sent:true,notes:fmtD(T)+": "+(was?"sent to "+n+" on WhatsApp":"reminder "+k+" sent on WhatsApp")+(m.notes?"\n"+m.notes:"")};
    if(was)u.sentAt=T;else{u.rem=k;u.remAt=T}await write("matters",m.id,u,m)}
  if(items.some(m=>m.sent!==false)){const lg=Object.assign({},CFG.remlog||{});lg[n]=[T,...((lg[n]||[]).filter(d=>d!==T))].slice(0,12);
    cfgSave({reminded:Object.assign({},CFG.reminded||{},{[n]:T}),remlog:lg},true)}
}
function evForm(e){
  const isNew=!e.id;const opt=(arr,v)=>arr.map(a=>`<option ${a===v?"selected":""}>${esc(a)}</option>`).join("");
  sheet.innerHTML=`<form class="card" id="ef"><div class="shd"><input id="e_title" required value="${esc(e.title||"")}" placeholder="What" aria-label="What"><button type="button" class="btn ghost sm" data-close>Close</button></div>
  <div class="two"><div><label class="lbl" for="e_date">Date</label><input id="e_date" type="date" required value="${esc(e.date||T)}"></div><div><label class="lbl" for="e_time">Time</label><input id="e_time" type="time" value="${esc(e.time||"")}"></div>
  <div><label class="lbl" for="e_type">Type</label><select id="e_type">${opt(ETYPES,e.type||"Hearing")}</select></div><div><label class="lbl" for="e_area">Area</label><select id="e_area"><option value=""></option>${opt(AREAS(),e.area||"")}</select></div></div>
  <label class="lbl" for="e_where">Where</label><input id="e_where" value="${esc(e.where||"")}">
  <label class="lbl" for="e_notes">Notes</label><textarea id="e_notes">${esc(e.notes||"")}</textarea>
  <div class="acts"><div>${isNew?"":`<button type="button" class="btn danger sm" id="eDel">Delete</button>`}</div><div><a class="btn ghost" id="egcal" href="#">Add to Google Calendar</a><button class="btn" type="submit">Save</button></div></div></form>`;
  sheet.hidden=false;
  $("#ef").onsubmit=ev=>{ev.preventDefault();const g=id=>$("#"+id).value.trim();
    write("events",e.id,{title:g("e_title"),date:g("e_date"),time:g("e_time"),type:g("e_type"),area:g("e_area"),where:g("e_where"),notes:g("e_notes")},e.id?e:null);close()};
  if($("#eDel"))$("#eDel").onclick=()=>{del("events",e.id,e);close()};
}

/* data */
function toast(msg,undoFn){
  const t=$("#toast");t.innerHTML=esc(msg)+(undoFn?' <button id="undo">Undo</button>':"");t.hidden=false;
  if(undoFn)$("#undo").onclick=()=>{undoFn();t.hidden=true};
  clearTimeout(toast.h);toast.h=setTimeout(()=>t.hidden=true,6000);
}
function fail(e){toast(e&&e.code==="quota_exceeded"?"Storage full – delete some done tasks.":"Could not save – check your connection and try again.")}
const strip=o=>{const c=Object.assign({},o);delete c.id;return c};
async function write(coll,id,v,prev){
  if(!db){toast("Saving needs you signed in to claude.ai.");return}
  v.updated=new Date().toISOString();
  try{if(id)await db.collection(coll).doc(id).set(Object.assign(strip(prev||{}),v));else await db.collection(coll).add(v)}catch(e){fail(e)}
}
async function del(coll,id,prev){if(!db)return;try{await db.collection(coll).doc(id).delete();toast("Deleted.",()=>db.collection(coll).doc(id).set(strip(prev)).catch(fail))}catch(e){fail(e)}}
async function finish(m){
  if(!db)return;const prev=strip(m),ref=db.collection("matters").doc(m.id),now=new Date().toISOString();
  try{
    if(m.status==="done"){await ref.update({status:"open",updated:now});toast("Reopened.");return}
    if(m.recur){const base=m.date&&m.date>T?m.date:T;const nd=m.recur==="daily"?addD(base,1):m.recur==="weekly"?addD(base,7):addMo(base);
      await ref.update({date:nd,notes:fmtD(T)+": done"+(m.notes?"\n"+m.notes:""),updated:now});toast("Done – next on "+fmtD(nd)+".",()=>ref.set(prev).catch(fail));return}
    await ref.update({status:"done",notes:fmtD(T)+": done"+(m.notes?"\n"+m.notes:""),updated:now});toast("Done.",()=>ref.set(prev).catch(fail));
  }catch(e){fail(e)}
}
/* Reopen a done task by its code – "T120", "t120" or just "120". */
async function reopenByCode(raw){
  const q=String(raw||"").trim().toUpperCase().replace(/\s+/g,"");
  if(!q)return;
  const n=q.replace(/^[TA]/,"");
  const m=M.find(x=>code(x)===q)||(/^\d+$/.test(n)?M.find(x=>String(x.no||"")===n):null);
  if(!m){toast("No task with code "+q+".");return}
  if(m.status!=="done"){toast(q+" is already open – "+m.title);return}
  await finish(m);
  toast("Reopened "+(code(m)||"")+" – "+m.title);
}
async function markSent(ids,via){
  if(!db)return;
  for(const id of ids){const m=M.find(x=>x.id===id);if(!m)continue;
    try{await db.collection("matters").doc(id).update({sent:true,notes:fmtD(T)+": sent to "+m.with+" on WhatsApp"+(via==="bot"?" (via bot)":"")+(m.notes?"\n"+m.notes:""),updated:new Date().toISOString()})}catch(e){fail(e);return}}
  toast(ids.length>1?ids.length+" tasks marked sent.":"Marked sent.");
}
/** "+91 95993 08982", "095993 08982", "9599308982" -> "919599308982"; empty clears it. */
const normPh=v=>{let d=String(v||"").replace(/\D/g,"");if(d.length===11&&d[0]==="0")d=d.slice(1);if(d.length===10)d="91"+d;return d};
function savePh(n,raw){const v=normPh(raw),cur=String((CFG.phones||{})[n]||"");
  if(v===cur)return;
  const p=Object.assign({},CFG.phones||{});if(v)p[n]=v;else delete p[n];
  cfgSave({phones:p},true);toast(v?"Number saved for "+n+".":"Number cleared for "+n+".");
}
async function cfgSave(patch,quiet){if(!db)return;CFG=Object.assign({},CFG,patch);Object.keys(CFG).forEach(k=>{if(CFG[k]===null)delete CFG[k]});render();try{await db.doc("config/main").set(CFG);if(!quiet)toast("Saved.")}catch(e){fail(e)}}
async function copy(txt){try{await navigator.clipboard.writeText(txt);toast("Copied – paste it in WhatsApp.")}catch(e){
  sheet.innerHTML=`<div class="card"><div class="shd"><b>Copy this</b><button class="btn ghost sm" data-close>Close</button></div><textarea class="copybox">${esc(txt)}</textarea></div>`;sheet.hidden=false;sheet.querySelector("textarea").select()}}
function copyText(kind){
  if(kind==="calls"){const g=by(mine("call").sort(ord),m=>m.area);let s="Calls – "+fmtD(T)+"\n";AREAS().forEach(a=>{if(!g.has(a))return;s+="\n"+a+"\n";g.get(a).forEach(m=>s+="• "+(m.contact?m.contact+" – ":"")+m.title+(m.next?" → "+m.next:"")+"\n")});return s}
  const n=kind.slice(2);const x=team().filter(m=>m.with===n&&m.sent!==false).sort(ord);
  return hi(n)+" "+TPL("open")+"\n\nJust wanted to check how these are going:\n\n"+nl(x,taskLine)+"\n\n"+TPL("sign");
}

/* events */
/* Send through the WhatsApp business number when the Desk runs on the bot server (window.deskBot is set by that host).
   Every WhatsApp button that goes to a team member, or to Ankit's own number (briefs), is sent by the business number.
   Messages to clients and other contacts still open WhatsApp: the business number may only start a chat with them
   through an approved template, and the only template is about team tasks. */
function botSend(ev,b,d){
  if(!window.deskBot||b.tagName!=="A"||!/^https:\/\/wa\.me\/\d+/.test(b.href))return false;
  const u=new URL(b.href),ph=u.pathname.slice(1),text=u.searchParams.get("text")||"";
  if(d.sentall||d.remind||d.sent){
    ev.preventDefault();
    const one=d.sent?M.find(x=>x.id===d.sent):null,n=d.sentall||d.remind||(one&&one.with)||"";
    const pool=one?[one]:team().filter(m=>m.with===n);
    const after=()=>{if(d.sentall){const items=team().filter(m=>m.with===d.sentall&&m.sent===false);markSent(items.map(m=>m.id),"bot")}
      else if(d.remind){const x=team().filter(m=>m.with===d.remind&&m.sent!==false);logSend(d.remind,x)}
      else if(one)markSent([one.id],"bot")};
    toast("Sending to "+n+"…");
    window.deskBot.send({phone:ph,name:n,text,task_codes:codesInText(text,pool),kind:d.remind?"reminder":"new"}).then(r=>{
      if(r&&r.ok){after();toast(r.used_template?"Sent to "+n+" – the full list goes as soon as they reply.":"Sent to "+n+" from the business number.")}
      else{toast("Bot couldn't send"+(r&&r.error?" ("+r.error+")":"")+" – opening WhatsApp instead.");window.open(b.href,"_blank");after()}});
    return true;
  }
  /* Reminders due now (Remind N), Select several, Ask, task WhatsApp icons, All message types, Morning brief / Evening wrap */
  const my=String(CFG.myph||"").replace(/\D/g,""),own=!!my&&ph===my;
  const tn=own?"":TEAM.find(n=>phone(n)===ph)||"";
  if(!own&&!tn)return false;
  ev.preventDefault(); /* the button's usual bookkeeping (reminder logged, marked sent, note added) still runs below */
  const kind=d.msend?(d.msend.split("|")[1]==="new"?"new":"reminder"):d.remindd?"reminder":d.chased?"chase":"other";
  toast(own?"Sending to your WhatsApp…":"Sending to "+tn+"…");
  (own?window.deskBot.own({text}):window.deskBot.send({phone:ph,name:tn,text,task_codes:codesInText(text,team().filter(m=>m.with===tn)),kind})).then(r=>{
    if(r&&r.ok)toast(own?"Sent to your WhatsApp from the business number.":r.used_template?"Sent to "+tn+" – the full text goes as soon as they reply.":"Sent to "+tn+" from the business number.");
    else{toast("Bot couldn't send"+(r&&r.error?" ("+r.error+")":"")+" – opening WhatsApp instead.");window.open(b.href,"_blank")}
  });
  return false;
}
async function clearReply(r,outcome,codes){
  try{if(window.deskBot)await window.deskBot.ack([{reply_id:r.id,outcome,task_codes:codes}]);if(db)await db.collection("replies").doc(r.id).delete()}catch(e){fail(e)}
}
document.addEventListener("click",ev=>{
  {const b0=ev.target.closest("button,a");if(b0&&botSend(ev,b0,b0.dataset))return}
  if(tab==="sum"&&sumO&&!ev.target.closest("#dxp,[data-so],#sheet,.toast,#selbar")){sumO=null;render();return}
  const b=ev.target.closest("button,a");if(!b)return;const d=b.dataset;
  if(d.sent){const m=M.find(x=>x.id===d.sent);markSent([d.sent],m?waLink(m.with,[m]).via:"direct");return}
  if(d.sentall){const items=team().filter(m=>m.with===d.sentall&&m.sent===false);markSent(items.map(m=>m.id),waLink(d.sentall,items).via);return}
  if(b.closest("#tf")&&b.parentElement&&b.parentElement.classList.contains("tog")){b.parentElement.querySelectorAll("button").forEach(x=>x.setAttribute("aria-pressed",x===b));
    if(b.parentElement.id==="f_kind"&&$("#qk"))$("#qk").innerHTML=QUICK[b.dataset.v].map(q=>`<button type="button" data-q="${esc(q)}">${esc(q)}</button>`).join("");return}
  if(d.q!==undefined){const t=$("#f_upd");t.value=t.value?t.value+"; "+d.q:d.q;t.focus();return}
  if(d.plus!==undefined){$("#f_date").value=addD(T,+d.plus);return}
  if(d.b3e!==undefined){b3edit=d.b3e==="1";render();return}
  if(d.fixdates){if(!db)return;const xs=M.filter(m=>open(m)&&!m.date&&textDate(m));(async()=>{try{for(const m of xs)await db.collection("matters").doc(m.id).update({date:textDate(m),updated:new Date().toISOString()});toast(xs.length+" date"+(xs.length>1?"s":"")+" set from the task text.")}catch(e){fail(e)}})();return}
  if(d.gonetb3){tab="pipe";gsub="week";render();scrollTo(0,0);return}
  if(d.gonet){tab="pipe";gsub="network";nsub="events";render();scrollTo(0,0);return}
  if(d.nsub){nsub=d.nsub;render();return}
  if(d.nev){const e=NE.find(x=>x.id===d.nev);if(e)nevSheet(e);return}
  if(d.newev){nevSheet();return}
  if(d.npp){const p=NP.find(x=>x.id===d.npp);if(p)nppSheet(p);return}
  if(d.newpp){nppSheet();return}
  if(d.nego){const e=NE.find(x=>x.id===d.nego);if(e)goingTo(e);return}
  if(d.neskip){const e=NE.find(x=>x.id===d.neskip);if(e)write("netev",e.id,{status:"Skip"},e);return}
  if(d.nedone){const e=NE.find(x=>x.id===d.nedone);if(e){write("netev",e.id,{status:"Attended"},e);const all=Object.assign({},CFG.score||{});const w=Object.assign({},all[wkKey(T)]||{});w.meetings=(w.meetings||0)+1;all[wkKey(T)]=w;cfgSave({score:all},true)}return}
  if(d.npnext){const p=NP.find(x=>x.id===d.npnext);if(p){const i=PSTAT2.indexOf(p.status||"To approach");write("netppl",p.id,{status:PSTAT2[(i+1)%PSTAT2.length]},p)}return}
  if(d.gsub){gsub=d.gsub;render();return}
  if(d.newpost){postSheet();return}
  if(d.post){const p=P.find(x=>x.id===d.post);if(p)postSheet(p);return}
  if(d.pnext){const p=P.find(x=>x.id===d.pnext);if(p){const i=PSTAT.indexOf(p.status||"Idea");write("posts",p.id,{status:PSTAT[Math.min(3,i+1)]},p)}return}
  if(d.gen){genRhythm();return}
  if(b.id==="rpdo"){const el=$("#rpcode");if(el){reopenByCode(el.value);el.value=""}return}
  if(b.id==="b3save"){const it=[0,1,2].map(i=>{const v=($(`[data-b3t="${i}"]`)||{}).value||"";const old=big3()[i]||{};return {t:v.trim(),done:old.t===v.trim()?!!old.done:false}}).filter(x=>x.t);b3edit=false;cfgSave({big3:{week:wkKey(T),items:it}});return}
  if(d.sc){const [k,n]=d.sc.split("|");const all=Object.assign({},CFG.score||{});const w=Object.assign({},all[wkKey(T)]||{});w[k]=Math.max(0,(w[k]||0)+(+n));all[wkKey(T)]=w;cfgSave({score:all},true);return}
  if(d.prst!==undefined){const pr=(CFG.products||DEF_PRODUCTS).map(x=>Object.assign({},x));const ST=["Idea","Building","Ready","Live"];const p=pr[+d.prst];p.st=ST[(ST.indexOf(p.st)+1)%4];cfgSave({products:pr},true);return}
  if(d.newlaunch){taskSheet({area:"Growth",phase:"2 Launch",kind:"effort",with:"Ankit"});return}
  if(d.remindd){const x=team().filter(m=>m.with===d.remindd&&remDue(m));logSend(d.remindd,x).then(()=>toast("Reminder logged for "+d.remindd+"."));return}
  if(d.remcopy){const x=team().filter(m=>m.with===d.remcopy&&remDue(m));copy(mixedLink(d.remcopy,x).txt);logSend(d.remcopy,x);return}
  if(d.remskip){const x=team().filter(m=>m.with===d.remskip&&remDue(m));(async()=>{for(const m of x)await write("matters",m.id,{remAt:T},m);toast("Skipped for today.")})();return}
  if(d.cad){const [n,k]=d.cad.split("|");cfgSave({cadence:Object.assign({},CFG.cadence||{},{[n]:+k})},true);return}
  if(d.cc!==undefined){ccToggle(d.cc,false);render();return}
  if(d.pc!==undefined){ccToggle(d.pc,pplHot(d.pc));render();return}
  if(d.tmp!==undefined)return; /* a team row toggles itself; the toggle listener records it */
  if(d.ccall){d.ccall==="shrink"?shrinkAll():expandAll();render();return}
  if(d.tf){todayF=d.tf;render();return}
  if(d.gl){glO=d.gl;render();return}
  if(b.id==="st_addperson"){const nm=$("#st_newname").value.trim().replace(/\s+/g," ");
    if(!nm){$("#st_newname").focus();return}
    const hit=[...TEAM,...Object.keys(CFG.phones||{})].find(x=>x.toLowerCase()===nm.toLowerCase());
    if(hit){toast(hit+" is already in your team.");$("#st_newname").focus();return}
    const v=normPh($("#st_newph").value);
    TEAM.push(nm);
    const patch={people:[...new Set([...(CFG.people||[]),nm])]};
    if(v)patch.phones=Object.assign({},CFG.phones||{},{[nm]:v});
    cfgSave(patch,true);toast(nm+" is on your team"+(v?"":" - add a number to send tasks on WhatsApp")+".");return}
  if(d.delperson){const n=d.delperson,k=M.filter(m=>open(m)&&m.with===n).length;
    if(k){toast(n+" still has "+k+" open task"+(k>1?"s":"")+" - close or hand them over first.");return}
    const i=TEAM.indexOf(n);if(i>=0)TEAM.splice(i,1);
    const p=Object.assign({},CFG.phones||{});delete p[n];
    cfgSave({people:(CFG.people||[]).filter(x=>x!==n),phones:p});return}
  if(b.id==="st_savetpl"){const t={};document.querySelectorAll("[data-tpl]").forEach(i=>{const v=i.value.trim();if(v&&v!==TPLD[i.dataset.tpl])t[i.dataset.tpl]=v});cfgSave({tpl:Object.keys(t).length?t:null});return}
  if(b.id==="st_tplreset"){cfgSave({tpl:null});return}
  if(b.id==="st_addarea"){const v=$("#st_newarea").value.trim();
    if(!v)return;
    if(AREAS().some(a=>a.toLowerCase()===v.toLowerCase())){toast("“"+v+"” is already an area.");return}
    cfgSave({areas:[...AREAS(),v]});return}
  if(d.delarea){const k=M.filter(m=>open(m)&&m.area===d.delarea).length;
    if(k){toast(d.delarea+" still has "+k+" open task"+(k>1?"s":"")+" – move or close them first.");return}
    cfgSave({areas:AREAS().filter(a=>a!==d.delarea)});return}
  if(b.id==="qq2go"){qAdd();return}
  if(d.saveph){const inp=document.querySelector('[data-ph="'+CSS.escape(d.saveph)+'"]');let v=inp?inp.value.replace(/\D/g,""):"";if(v.length===10)v="91"+v;if(v)cfgSave({phones:Object.assign({},CFG.phones||{},{[d.saveph]:v})});return}
  if(d.kindsw){const [id,k]=d.kindsw.split("|");const m=M.find(x=>x.id===id);if(m){write("matters",m.id,{kind:k,notes:fmtD(T)+": changed to "+(k==="call"?"call / coordinate":"effort")+(m.notes?"\n"+m.notes:"")},m);toast("Moved to "+(k==="call"?"Call / coordinate":"Effort")+".")}return}
  if(d.addph!==undefined){const [n,id]=d.addph.split("|");phSheet(n,id);return}
  if(d.mek){meK=d.mek;if(tab!=="me")tab="me";render();scrollTo(0,0);return}
  if(d.hold){holdSheet(d.hold);return}
  if(d.rpd){const [rid,tid]=d.rpd.split("|");const m=M.find(x=>x.id===tid);const r=RP.find(x=>x.id===rid);if(m&&r){(async()=>{if(!db)return;const now=new Date().toISOString();
      try{await db.collection("matters").doc(m.id).update({status:"done",notes:fmtD(T)+": done – confirmed by "+(r.name||"team")+" on WhatsApp ("+"“"+String(r.text||"").slice(0,80)+"”)"+(m.notes?"\n"+m.notes:""),updated:now});toast("Done: "+m.title);
      const left=(r.codes||[]).map(byBcode).filter(x=>x&&x.id!==m.id&&open(x));if(!left.length)clearReply(r,"closed",[bcode(m)])}catch(e){fail(e)}})()}return}
  if(d.rpx){const r=RP.find(x=>x.id===d.rpx);if(r)clearReply(r,"ignored",[]);return}
  if(d.gotreply){ev.preventDefault();replySheet(d.gotreply);return}
  if(d.holdq){const [id,n]=d.holdq.split("|");const m=M.find(x=>x.id===id);askHold="";if(m)setHold(m,addD(T,+n),"Waiting for reply");return}
  if(d.holdno){askHold="";render();return}
  if(d.act){const m=M.find(x=>x.id===d.act);if(m)actSheet(m);return}
  if(d.ping){const [id0]=d.ping.split("|");const m0=M.find(x=>x.id===id0);if(m0&&!isTeam(m0)&&!m0.hold&&!m0.wait){askHold=id0;setTimeout(render,400)}}
  if(d.ping){const [id,what]=d.ping.split("|");const m=M.find(x=>x.id===id);if(m&&!String(m.notes||"").startsWith(fmtD(T)+": "+what))write("matters",m.id,{notes:fmtD(T)+": "+what+(m.notes?"\n"+m.notes:"")},m);return}
  if(d.mprev){msgOpen=msgOpen===d.mprev?"":d.mprev;render();return}
  if(d.mperson){const x=document.getElementById("mp-"+d.mperson.replace(/\W/g,""));if(x)x.scrollIntoView({behavior:"smooth",block:"start"});return}
  if(d.msend){const [n,k]=d.msend.split("|");const r=msgPerson(n,k);if(k==="new")markSent(r.items.map(m=>m.id),"direct");else logSend(n,r.items);return}
  if(b.id==="saveMy"){let v=$("#myph").value.replace(/\D/g,"");if(v.length===10)v="91"+v;if(v)cfgSave({myph:v});return}
  if(d.so!==undefined){if(!d.so)sumO=null;else{const [a,c]=d.so.split("|");sumO=sumO&&sumO.a===a&&sumO.c===c?null:{a,c}}render();if(sumO){const x=$("#dxp");if(x)x.scrollIntoView({behavior:"smooth",block:"nearest"})}return}
  if(d.sumall){sumAll=!sumAll;render();return}
  if(d.bcol){sumF.c=d.bcol;render();return}
  if(d.calf){calF=calF===d.calf?"all":d.calf;render();return}
  if(d.calm){if(d.calm==="t"){calM=T.slice(0,7);calD=T}else{const x=parse(calM+"-01");x.setMonth(x.getMonth()+(+d.calm));calM=iso(x).slice(0,7)}render();return}
  if(d.cald){calD=d.cald;if(tab!=="calendar")tab="calendar";if(calD.slice(0,7)!==calM)calM=calD.slice(0,7);render();const p=$("#dayp");if(p&&innerWidth<900)p.scrollIntoView({behavior:"smooth",block:"start"});return}
  if(d.blk!==undefined){if(!d.blk)shrinkAll();blk=d.blk;if(tab!=="blocks")tab="blocks";render();scrollTo(0,0);return}
  if(d.editblocks){blocksEditor();return}
  if(d.addmode){addSheet(d.addmode);return}
  if(d.rq){const n=new Date();let dd=T,tm="10:00";if(d.rq==="h1"){n.setHours(n.getHours()+1);dd=iso(n);tm=pad(n.getHours())+":"+pad(n.getMinutes())}else if(d.rq==="t10")dd=addD(T,1);else{let k=(8-new Date().getDay())%7;if(k===0)k=7;dd=addD(T,k)}$("#r_d").value=dd;$("#r_tm").value=tm;return}
  if(b.id==="rAlert"){const g=id=>$("#"+id).value.trim();if(!g("r_t")){ev.preventDefault();$("#r_t").focus();return}
    b.href=gcal(g("r_t"),g("r_n")+(g("r_n")?" – ":"")+"from Ankit Desk",g("r_d")||T,g("r_tm"));saveReminder().then(v=>{if(v)close()});return}
  if(d.arr){arr=!arr;render();return}
  if(b.id==="hbell"){alertsSheet(true);return}
  if(d.alx){const id=d.alx;AL=AL.filter(a=>a.id!==id);bellBadge();alertsSheet();if(db)db.collection("alerts").doc(id).delete().catch(()=>{});return}
  if(d.alclear){const xs=AL.slice();AL=[];bellBadge();alertsSheet();(async()=>{if(!db)return;for(const a of xs)try{await db.collection("alerts").doc(a.id).delete()}catch(e){}})();toast("Cleared "+xs.length+" notification"+(xs.length>1?"s":"")+".");return}
  if(d.alcode){const m=byBcode(d.alcode);if(m){close();taskSheet(m)}else toast(d.alcode+" is no longer in Desk.");return}
  if(d.rpr){rpOpen=rpOpen===d.rpr?"":d.rpr;render();if(rpOpen)setTimeout(()=>{const t=document.querySelector(`[data-rpt="${CSS.escape(rpOpen)}"]`);if(t)t.focus()},30);return}
  if(d.rps){sendRp(d.rps);return}
  if(d.rpall){if(!(rpClr&&Date.now()-rpClr<6000)){rpClr=Date.now();render();setTimeout(()=>{if(rpClr){rpClr=0;render()}},6000);return}
    rpClr=0;const xs=RP.slice();RP=[];render();(async()=>{for(const r of xs)await clearReply(r,"ignored",[])})();toast("Cleared "+xs.length+" messages.");return}
  if(b.id==="hglance"){go(tab==="glance"?"today":"glance");return}
  if(b.id==="hsearch"){arr=false;blk="";srchOn=true;if(tab!=="blocks")tab="blocks";render();scrollTo(0,0);const g=$("#gs");if(g)g.focus();return}
  if(d.newblock){newBlockSheet(d.newblock);return}
  if(d.delb){deleteBlockSheet(d.delb);return}
  if(d.mvb){const [nm,dir]=d.mvb.split("|");moveBlock(nm,+dir);return}
  if(d.coll){shut.has(d.coll)?shut.delete(d.coll):shut.add(d.coll);try{localStorage.setItem("ad.shut",JSON.stringify([...shut]))}catch(e){}render();return}
  if(d.copytxt){copy(d.copytxt);return}
  if(d.selmode!==undefined){selMode=!selMode;sel.clear();render();return}
  if(d.sel){sel.has(d.sel)?sel.delete(d.sel):sel.add(d.sel);render();return}
  if(d.bulksend){const x=[...sel].map(id=>M.find(m=>m.id===id)).filter(m=>m&&m.with===d.bulksend);x.forEach(m=>sel.delete(m.id));logSend(d.bulksend,x).then(()=>{toast("Sent to "+d.bulksend+".");if(!sel.size){selMode=false}render()});return}
  if(d.bulkcopy){const x=[...sel].map(id=>M.find(m=>m.id===id)).filter(m=>m&&m.with===d.bulkcopy);copy(mixedLink(d.bulkcopy,x).txt);x.forEach(m=>sel.delete(m.id));logSend(d.bulkcopy,x);return}
  if(d.bulkmove){bulkMove([...sel]);return}
  if(d.bulkdone){const x=[...sel].map(id=>M.find(m=>m.id===id)).filter(Boolean);sel.clear();selMode=false;(async()=>{for(const m of x)await finish(m);toast(x.length+" done.")})();return}
  if(d.remind){const x=team().filter(m=>m.with===d.remind&&m.sent!==false);logSend(d.remind,x).then(()=>toast("Reminder sent to "+d.remind+"."));return}
  if(d.remindcopy){const x=team().filter(m=>m.with===d.remindcopy&&m.sent!==false);copy(mixedLink(d.remindcopy,x).txt);logSend(d.remindcopy,x);return}
  if(b.id==="gcal"){const g=id=>($("#"+id)||{}).value||"";b.href=gcal(g("f_title"),(g("f_next")?"Next: "+g("f_next"):"")+" – from Ankit Desk",g("f_date")||T,g("f_time"));return}
  if(b.id==="egcal"){const g=id=>($("#"+id)||{}).value||"";b.href=gcal(g("e_title"),[g("e_where"),g("e_notes")].filter(Boolean).join(" – "),g("e_date"),g("e_time"));return}
  if(d.chased){const m=M.find(x=>x.id===d.chased);if(m)write("matters",m.id,{date:addD(T,2),notes:fmtD(T)+": chased on WhatsApp"+(m.notes?"\n"+m.notes:"")},m);return}
  if(d.move){const m=M.find(x=>x.id===d.move);if(m)moveSheet(m);return}
  if(d.handover){if(sample)suggestHandover();return}
  if(b.id==="sugTop"){suggestTop3();return}
  if(d.chasecopy){const m=M.find(x=>x.id===d.chasecopy);if(m){copy(hi(m.with)+" "+TPL("open")+" Any update on "+m.title+"? Please let me know where it stands. Thanks!");write("matters",m.id,{date:addD(T,2),notes:fmtD(T)+": chased"+(m.notes?"\n"+m.notes:"")},m)}return}
  if(d.tab)go(d.tab);
  else if(d.col){col=d.col;try{localStorage.setItem("ad.col",col)}catch(e){}render()}
  else if(d.done){const m=M.find(x=>x.id===d.done);if(m)finish(m)}
  else if(d.open){const m=M.find(x=>x.id===d.open);if(m)taskSheet(m)}
  else if(d.ev){const e=E.find(x=>x.id===d.ev);if(e)evForm(e)}
  else if(d.newEv)evForm({});
  else if(d.close!==undefined)close();
  else if(d.copy)copy(copyText(d.copy));
  else if(d.copysend){const m=M.find(x=>x.id===d.copysend);if(m){copy(waLink(m.with,[m]).txt);markSent([m.id],"direct")}}
  else if(d.copyall){const items=team().filter(m=>m.with===d.copyall&&m.sent===false);copy(waLink(d.copyall,items).txt);markSent(items.map(m=>m.id),"direct")}
  else if(d.st){allF.st=d.st;if(tab!=="all")go("all");else render()}
  else if(d.via)cfgSave({via:d.via});
  else if(d.unmatch!==undefined){props[+d.unmatch].match="";renderReview()}
  else if(b.id==="org")organize();
  else if(b.id==="addAll")addAll();
  else if(b.id==="discard"){props=[];renderReview()}
  else if(b.id==="mic")toggleMic();
  else if(b.id==="fab")addSheet();
});
document.addEventListener("change",e=>{
  const t=e.target;
  if(t.id==="fa"){allF.a=t.value;render()}
  else if(t.dataset.ph!==undefined){savePh(t.dataset.ph,t.value)}
  else if(t.dataset.pi!==undefined){const p=props[+t.dataset.pi];const f=t.dataset.pf;p[f]=f==="on"?t.checked:t.value;if(f==="k"||f==="on")renderReview()}
});
document.addEventListener("toggle",e=>{const t=e.target;if(!t||!t.dataset||t.dataset.tk===undefined)return;
  const k=t.dataset.tk;openC.delete(k);openC.delete("!"+k);openC.add(t.open?k:"!"+k);ccSave()},true);
document.addEventListener("click",e=>{if(e.target.closest&&(e.target.closest(".tmp")||e.target.closest(".sheet")||e.target.closest("#sheet")))return;document.querySelectorAll(".tmp[open]").forEach(d=>d.open=false)},true);
document.addEventListener("input",e=>{if(e.target.id==="gs"){qq=e.target.value.trim();$("#sres").innerHTML=qq?searchResults():homeBody();return}if(e.target.id==="q"){allF.q=e.target.value;const p=e.target.selectionStart;render();const q=$("#q");q.focus();q.setSelectionRange(p,p)}});
document.addEventListener("submit",e=>{if(e.target.id==="qadd"){e.preventDefault();quickAdd(e.target)}if(e.target.id==="radd"){e.preventDefault();saveReminder().then(v=>{if(v)close()})}if(e.target.id==="madd"){e.preventDefault();saveMoney().then(ok=>{if(ok){close();render()}})}});
document.addEventListener("keydown",e=>{if(e.target.id==="cap"&&e.key==="Enter"&&(e.metaKey||e.ctrlKey))organize()});
sheet.addEventListener("click",e=>{if(e.target===sheet)close()});
document.addEventListener("change",e=>{const t=e.target;if(!t||!t.dataset)return;
  if(t.dataset.b3!==undefined){const it=big3().map(x=>Object.assign({},x));if(it[+t.dataset.b3]){it[+t.dataset.b3].done=t.checked;cfgSave({big3:{week:wkKey(T),items:it}},true)}}
  if(t.dataset.prnext!==undefined){const pr=(CFG.products||DEF_PRODUCTS).map(x=>Object.assign({},x));pr[+t.dataset.prnext].next=t.value.trim();cfgSave({products:pr},true)}});
document.addEventListener("input",e=>{if(e.target&&e.target.id==="qq2"){const p=$("#qq2p");if(p)p.textContent=qPreview(parseQuick(e.target.value))}});
document.addEventListener("keydown",e=>{if(e.target&&e.target.id==="qq2"&&e.key==="Enter"){e.preventDefault();qAdd()}});
document.addEventListener("keydown",e=>{if(e.target&&e.target.id==="rpcode"&&e.key==="Enter"){e.preventDefault();reopenByCode(e.target.value);e.target.value=""}});
document.addEventListener("keydown",e=>{if(e.key==="Escape"&&!sheet.hidden)close()});
const h=(location.hash||"").slice(1);if(["today","blocks","people","calendar","money","pipe","glance","sum","me","team","msg","all"].includes(h))tab=h;
window.addEventListener("hashchange",()=>{const k=location.hash.slice(1);if(["today","blocks","people","calendar","money","pipe","glance","sum","me","team","msg","all"].includes(k)&&k!==tab){tab=k;render()}});
render();

let listening=false;
function toggleMic(){if(!dict)return;if(listening){dict.stop().catch(()=>{});return}
  dict.start().catch(e=>{if(e&&e.code==="not_granted")$("#mic").hidden=true;else if(e&&e.code!=="stopped")toast("Couldn't start listening – type instead.")})}

const sync=$("#sync");
const timer=setTimeout(()=>{if(!M.length){sync.textContent="Can’t reach your data yet";sync.className="sync err"}},10000);
const docs=s=>s.docs.map(d=>Object.assign({id:d.id},d.data()));
const mdocs=s=>docs(s).map(m=>Object.assign(m,{area:normArea(m.area,m.title)}));
const busyInput=()=>{const a=document.activeElement;return a&&((a.dataset&&a.dataset.tpl!==undefined)||/^st_/.test(a.id||"")||a.id==="q"||a.id==="qa_t"||a.id==="gs"||a.id==="qq2"||(a.dataset&&(a.dataset.b3t!==undefined||a.dataset.prnext!==undefined))||(a.dataset&&a.dataset.ph!==undefined)||(a.dataset&&a.dataset.rpt!==undefined))};
(async()=>{
  try{db=await claude.use("db")}catch(e){db=null}
  if(!db){clearTimeout(timer);sync.textContent="Open signed in to load your desk";sync.className="sync err";return}
  db.collection("matters").onSnapshot(s=>{M=mdocs(s);if(!s.metadata.fromCache){clearTimeout(timer);sync.textContent="Saved · live";sync.className="sync"}if(!busyInput())render()},()=>{clearTimeout(timer);sync.textContent="Data unavailable";sync.className="sync err"});
  db.collection("netev").onSnapshot(s=>{NE=docs(s);if(!busyInput())render()},()=>{});
  db.collection("netppl").onSnapshot(s=>{NP=docs(s);if(!busyInput())render()},()=>{});
  db.collection("posts").onSnapshot(s=>{P=docs(s);if(!busyInput())render()},()=>{});
  db.collection("replies").onSnapshot(s=>{RP=docs(s).filter(r=>r.status==="review");if(!busyInput())render()},()=>{});
  /* notifications (the bell): team updates written by the bot server */
  db.collection("alerts").onSnapshot(s=>{const had=new Set(AL.map(a=>a.id));AL=docs(s).sort((a,c)=>String(c.at||"").localeCompare(String(a.at||"")));
    const fresh=AL.filter(a=>!a.read&&!had.has(a.id));if(alInit&&fresh.length&&!(!sheet.hidden&&sheet.dataset.k==="alerts"))toast("🔔 "+fresh[0].title+(fresh.length>1?" (+"+(fresh.length-1)+" more)":""));alInit=true;
    bellBadge();if(!sheet.hidden&&sheet.dataset.k==="alerts")alertsSheet()},()=>{});
  db.collection("events").onSnapshot(s=>{E=docs(s).map(e=>Object.assign(e,{area:e.area?normArea(e.area,e.title):""}));if(!busyInput())render()},()=>{});
  db.doc("config/main").onSnapshot(s=>{CFG=s.exists?s.data():{};cfgIn=true;(CFG.people||[]).forEach(n=>{if(n&&!TEAM.includes(n))TEAM.push(n)});if(!busyInput())render()},()=>{});
})();
(async()=>{try{sample=await claude.use("sample")}catch(e){sample=null}
  if(sample)render();
})();
(async()=>{try{dict=await claude.use("dictation")}catch(e){dict=null}
  if(!dict)return;
  dict.onFinal(({text})=>{const c=$("#cap");if(c)c.value=(c.value?c.value.replace(/\s+$/,"")+" ":"")+text.trim()});
  dict.onState(({state})=>{listening=state!=="idle";const mb=$("#mic");if(mb){mb.setAttribute("aria-pressed",listening);mb.textContent=listening?"Stop":"Speak"}});})();
}
