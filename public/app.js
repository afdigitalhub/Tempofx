'use strict';
new MutationObserver(()=>{for(const c of document.querySelectorAll('.stack td:not([data-l])')){let i=0,p=c;while(p=p.previousElementSibling)i+=p.colSpan;c.dataset.l=c.closest('table').rows[0].cells[i]?.textContent||''}}).observe(document,{childList:true,subtree:true})
{
/* ---------- helpers ---------- */
const $=(s,r=document)=>r.querySelector(s);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const sum=(a,f)=>a.reduce((s,x)=>s+f(x),0);
let CUR='$';
const curSym=c=>({USD:'$',EUR:'€',GBP:'£',USC:'¢'}[c]||(c?c+' ':'$'));
const money=(v,sign)=>{v=+v||0;const s=Math.abs(v).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});return (v<-0.004?'−':sign&&v>0.004?'+':'')+CUR+s};
const fp=v=>v==null||!(+v)?'—':(+v).toFixed(+v<20?5:+v<1000?3:2);
const ago=sec=>sec<60?Math.max(1,Math.round(sec))+'s ago':sec<3600?Math.round(sec/60)+' min ago':sec<172800?Math.round(sec/3600)+' h ago':Math.round(sec/86400)+' days ago';
const pct=(v,d,sign)=>(v<-0.0001?'−':sign&&v>0.0001?'+':'')+Math.abs(v).toFixed(d??1)+'%';
const pad=n=>String(n).padStart(2,'0');
const fdt=d=>d.getDate()+' '+d.toLocaleString('en-GB',{month:'short'})+', '+pad(d.getHours())+':'+pad(d.getMinutes());
const fd=d=>d.getDate()+' '+d.toLocaleString('en-GB',{month:'short'})+' '+d.getFullYear();
const ymd=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
const DAY=864e5, NOW=new Date(), BASE=new Date(NOW.getFullYear(),NOW.getMonth(),NOW.getDate());
const P={dcur:'M6 3l12 9-5.5 1.2L15 19l-2.6 1.2-2.4-5.6L6 18z',dhl:'M3 12h18M7 12h.01M17 12h.01',dtr:'M4 19L20 5M4 19h.01M20 5h.01',drect:'M4 6h16v12H4z',dzone:'M3 8h18M3 16h18M6 11h12M6 13h12',dfib:'M3 5h18M3 9.5h18M3 13h18M3 19h18M5 19L19 5',dtext:'M5 6V4h14v2M12 4v16M9 20h6',trash:'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6',zin:'M11 4a7 7 0 100 14 7 7 0 000-14zM21 21l-5-5M8 11h6M11 8v6',zout:'M11 4a7 7 0 100 14 7 7 0 000-14zM21 21l-5-5M8 11h6',zfit:'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',candles:'M7 3v4M7 17v4M17 3v5M17 16v5M5 7h4v10H5zM15 8h4v8h-4z',news:'M4 5h13v14H6a2 2 0 01-2-2V5zM17 9h3v8a2 2 0 01-2 2M8 9h5M8 13h5M8 16h3',people:'M9 11a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM2.5 20a6.5 6.5 0 0113 0M16 4.5a3.5 3.5 0 010 6.5M18 14a6 6 0 013.5 6',bulb:'M9 18h6M10 21h4M12 3a6 6 0 00-4 10.5c.6.6 1 1.3 1 2.1V16h6v-.4c0-.8.4-1.5 1-2.1A6 6 0 0012 3z',home:'M3 11l9-7 9 7M5 10v10h14V10',live:'M12 12h.01M8.5 8.5a5 5 0 000 7M15.5 8.5a5 5 0 010 7M5.6 5.6a9 9 0 000 12.8M18.4 5.6a9 9 0 010 12.8',history:'M3 12a9 9 0 103-6.7L3 8M3 3v5h5M12 7v5l3 2',perf:'M5 20v-6M11 20V8M17 20V4M3 20h18',strategy:'M12 3l9 5-9 5-9-5 9-5zM3 13l9 5 9-5',risk:'M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6l8-3zM9 12l2 2 4-4',bot:'M5 9h14v10H5zM12 5v4M9 13h.01M15 13h.01M9.5 16h5M2.5 13v3M21.5 13v3',reports:'M6 3h9l4 4v14H6zM14 3v5h5M9 17v-3M12 17v-5M15 17v-2',wallet:'M3 7h16a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2zM3 7l12-4 2 4M16 13.5h2',ref:'M9 11a4 4 0 100-8 4 4 0 000 8zM2 21a7 7 0 0114 0M17 11a3 3 0 000-6M22 21a6 6 0 00-4-5.6',acct:'M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1',profile:'M12 12a4 4 0 100-8 4 4 0 000 8zM4 21a8 8 0 0116 0',admin:'M3 8l4 4 5-7 5 7 4-4-2 11H5z',status:'M10 6h10M10 12h10M10 18h10M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2',bell:'M6 16v-5a6 6 0 0112 0v5l2 2H4zM10 21h4',sun:'M12 16a4 4 0 100-8 4 4 0 000 8zM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',moon:'M21 13A9 9 0 1111 3a7 7 0 0010 10z',more:'M5 12h.01M12 12h.01M19 12h.01',up:'M3 17l6-6 4 4 8-8M15 7h6v6',down:'M3 7l6 6 4-4 8 8M15 17h6v-6',target:'M12 21a9 9 0 110-18 9 9 0 010 18zM12 16a4 4 0 110-8 4 4 0 010 8zM12 12h.01',copy:'M8 8h12v12H8zM4 16V4h12',check:'M5 12l5 5 9-10',x:'M6 6l12 12M18 6L6 18',clock:'M12 21a9 9 0 110-18 9 9 0 010 18zM12 7v5l3 2',lock:'M6 11h12v10H6zM8 11V7a4 4 0 018 0v4',ext:'M14 4h6v6M20 4l-9 9M18 14v6H4V6h6',plug:'M9 3v5M15 3v5M6 8h12v3a6 6 0 01-12 0zM12 17v4',user:'M12 12a4 4 0 100-8 4 4 0 000 8zM4 21a8 8 0 0116 0',share:'M18 8a3 3 0 100-6 3 3 0 000 6zM6 15a3 3 0 100-6 3 3 0 000 6zM18 22a3 3 0 100-6 3 3 0 000 6zM8.6 13.5l6.8 4M15.4 6.5l-6.8 4',alert:'M12 3l10 18H2zM12 10v4M12 17.5h.01',book:'M4 5.5A2.5 2.5 0 016.5 3H20v15H6.5A2.5 2.5 0 004 20.5zM4 5.5v15M20 18v3H6.5M8 7.5h8M8 11h6'};
const icon=(n,c)=>`<svg class="ic${c?' '+c:''}" viewBox="0 0 24 24" aria-hidden="true"><path d="${P[n]||''}"/></svg>`;
const mark=s=>`<svg width="${s}" height="${s}" viewBox="0 0 32 32" aria-hidden="true"><rect x="3" y="18" width="7" height="11" rx="1.5" fill="#1DBF73"/><rect x="12.5" y="11" width="7" height="18" rx="1.5" fill="#1DBF73"/><rect x="22" y="3" width="7" height="26" rx="1.5" fill="#1DBF73"/></svg>`;
const logoHTML=s=>`${mark(s||34)}<span><b>TEMPO<i>FX</i></b><small>MTF Intelligent Trading System</small></span>`;

/* ---------- demo data (clearly labelled, generated the way the bot would size trades) ---------- */
function rng(a){return()=>{a=(a*1664525+1013904223)%4294967296;return a/4294967296}}
function makeDemo(){
  const r=rng(20261203), flows=[
    {id:'DEMO-DP-1042',type:'Deposit',amt:1000,t:new Date(+BASE-96*DAY+9.5*36e5),ref:'Demo reference 58213',method:'Exness Personal Area'},
    {id:'DEMO-DP-1068',type:'Deposit',amt:250,t:new Date(+BASE-47*DAY+12*36e5),ref:'Demo reference 60977',method:'Exness Personal Area'},
    {id:'DEMO-WD-1071',type:'Withdrawal',amt:-150,t:new Date(+BASE-11*DAY+10*36e5),ref:'Demo reference 61450',method:'Exness Personal Area'}];
  const trades=[];let price=1.0790,bal=0,id=1001,fi=0;
  for(let k=94;k>=0;k--){
    const d=new Date(+BASE-k*DAY),wd=d.getDay();if(wd===0||wd===6)continue;
    const n=k===0?1:(r()<0.55?1:(r()<0.3?2:0));
    for(let j=0;j<n;j++){
      const open=new Date(+d+(k===0?17*36e5+5*6e4:(17+j*2+r()*1.5)*36e5));
      while(fi<flows.length&&flows[fi].t<=open){bal+=flows[fi].amt;fi++}
      price+=(r()-0.48)*0.0035;
      const side=r()<0.5?'BUY':'SELL',slp=Math.round((8+r()*7)*10)/10;
      const lot=Math.floor(bal*0.005/(slp*10)*100)/100;if(lot<0.01)continue;
      const u=r(),res=u<0.44?'TP':u<0.93?'SL':'Manual';
      const pips=res==='TP'?slp*2:res==='SL'?-slp:Math.round(r()*slp*10)/10;
      const dur=(res==='TP'?90+r()*200:res==='SL'?20+r()*90:60+r()*60)*6e4;
      const close=new Date(+open+(k===0?38*6e4:dur));if(close>NOW)continue;
      const s=side==='BUY'?1:-1,entry=+price.toFixed(5);
      const gross=+(pips*lot*10).toFixed(2),swap=close.getDate()!==open.getDate()?-+(lot*1.2).toFixed(2):0;
      const net=+(gross+swap).toFixed(2);bal=+(bal+net).toFixed(2);
      trades.push({id:'T'+id++,acct:'Exness MT5 · Demo account',sym:'EURUSD',side,entry,exit:+(entry+s*pips*1e-4).toFixed(5),lot,sl:+(entry-s*slp*1e-4).toFixed(5),tp:+(entry+s*slp*2e-4).toFixed(5),open,close,gross,comm:0,swap,fees:0,net,strat:'MTF H1 · M15 · M5 (v1)',res,slp,pips});
    }
  }
  trades.sort((a,b)=>a.close-b.close);
  const events=[...flows.map(f=>({t:f.t,d:f.amt,kind:'flow'})),...trades.map(t=>({t:t.close,d:t.net,kind:'trade'}))].sort((a,b)=>a.t-b.t);
  const endBal=sum(events,e=>e.d),plot=Math.floor(endBal*0.005/100*100)/100||0.01;
  const pe=+(price+0.0002).toFixed(5);
  const pos={id:'T'+id,sym:'EURUSD',side:'BUY',entry:pe,cur:+(pe+0.00063).toFixed(5),lot:plot,sl:+(pe-0.001).toFixed(5),tp:+(pe+0.002).toFixed(5),open:new Date(+NOW-23*6e4)};
  pos.fl=+((pos.cur-pos.entry)*1e4*pos.lot*10).toFixed(2);
  return {flows,trades,events,pos,fl:pos.fl,positions:[{ticket:pos.id,symbol:pos.sym,side:pos.side,volume:pos.lot,price_open:pos.entry,sl:pos.sl,tp:pos.tp,price_current:pos.cur,swap:0,profit:pos.fl,open:pos.open}]};
}
const DEMO=makeDemo();
let D=DEMO;
const EMPTY={flows:[],trades:[],events:[],positions:[],fl:0,pos:null};
const hasData=()=>!!D.real||S.d.sample;
const balanceAt=t=>sum(D.events.filter(e=>e.t<=t),e=>e.d);
function account(){if(D.real){const s=D.snap;return{bal:s.balance,fl:D.fl,eq:s.equity,margin:s.margin,free:s.margin_free}}const bal=balanceAt(NOW),fl=D.pos.fl,eq=bal+fl,margin=D.pos.lot*1e5*D.pos.cur/500;return{bal,fl,eq,margin,free:eq-margin}}
function drawdown(){let cum=0,peak=0,max=0;for(const e of D.events){cum+=e.d;if(e.kind==='flow')peak+=e.d;else{peak=Math.max(peak,cum);if(peak>0)max=Math.max(max,(peak-cum)/peak)}}const cur=cum+D.fl;return{cur:peak>0?Math.max(0,(peak-cur)/peak*100):0,max:max*100}}
const PERIODS=[['today','Today'],['week','This week'],['month','This month'],['3m','Last 3 months'],['year','This year'],['all','All time']];
function periodStart(p){const d=new Date(BASE);if(p==='today')return d;if(p==='week'){d.setDate(d.getDate()-(d.getDay()+6)%7);return d}if(p==='month'){d.setDate(1);return d}if(p==='3m'){d.setMonth(d.getMonth()-3);return d}if(p==='year')return new Date(d.getFullYear(),0,1);return new Date(0)}
function stats(trs,from){const T=trs,w=T.filter(t=>t.net>0),l=T.filter(t=>t.net<=0),profit=sum(w,t=>t.net),loss=sum(l,t=>t.net),net=profit+loss;
  const sb=from?balanceAt(new Date(+from-1)):0,base=sb>0?sb:sum(D.flows.filter(f=>f.amt>0),f=>f.amt);
  return{T,w,l,profit,loss,net,wr:T.length?w.length/T.length*100:0,growth:base?net/base*100:0,pf:loss?profit/-loss:0,avgW:w.length?profit/w.length:0,avgL:l.length?loss/l.length:0}}
const inPeriod=p=>{const f=periodStart(p);return D.trades.filter(t=>t.close>=f)};

/* ---------- state & server API ---------- */
const DEF={theme:null,sample:false,period:'week',
  notif:{open:true,close:true,sl:true,tp:true,nosl:true,dailyLoss:true,dd:true,mt5:true,delay:true,restored:true,report:true,subscription:true,bot:true,botStart:true,botStop:true},notifEmail:false,notifPush:false,reports:{daily:false,weekly:true,monthly:true},tz:null,
  strategy:{symbol:'EURUSD',ma:50,maType:'EMA',rsi:14,atr:14,atrMult:1.5,rr:2,rsiLow:40,rsiHigh:60,closedOnly:true},
  risk:{riskPct:0.5,maxDaily:2,maxDD:8,maxSpread:1.5,onePerSymbol:true,sessStart:'07:00',sessEnd:'20:00'}};
const clone=o=>JSON.parse(JSON.stringify(o));
function merge(a,b){const o=clone(a);if(!b||typeof b!=='object')return o;for(const k of Object.keys(a)){if(!(k in b))continue;o[k]=(a[k]&&typeof a[k]==='object'&&!Array.isArray(a[k]))?merge(a[k],b[k]):b[k]}return o}
const S={d:clone(DEF),user:null,owner:false,accounts:[],refs:null,activity:[],admin:null,errors:[],hist:{q:'',side:'all',res:'all',period:'all',n:25},rep:'daily',install:null,loading:{},btf:{}};
try{const l=localStorage.getItem('tempofx-theme');if(l==='dark'||l==='light')S.d.theme=l}catch(e){}
window.addEventListener('error',e=>{S.errors.unshift({t:new Date(),x:String(e.message||'Error')});S.errors.length=Math.min(S.errors.length,20)});
async function api(method,url,body){
  const h=body?{'Content-Type':'application/json'}:{};const a=(typeof ACC==='function')&&S&&S.accounts?ACC():null;if(a)h['X-Tfx-Account']=a.id;
  const r=await fetch(url,{method,credentials:'same-origin',headers:h,body:body?JSON.stringify(body):undefined});
  let j=null;try{j=await r.json()}catch(e){}
  if(!r.ok){const err=new Error((j&&j.error)||'Something went wrong. Please try again.');err.status=r.status;throw err}
  return j}
let saveT=0,saving=false,again=false;const notes=[];
function setSync(t,ok){const s=$('#sync');if(s)s.innerHTML=`<span class="dot ${ok?'on':'off'}"></span>${esc(t)}`}
function save(note){try{localStorage.setItem('tempofx-theme',S.d.theme||'')}catch(e){}if(note)notes.push(String(note).slice(0,120));if(!S.user)return;clearTimeout(saveT);saveT=setTimeout(flush,600)}
async function flush(){if(saving){again=true;return}saving=true;setSync('Saving…');const n=notes.splice(0);
  try{await api('PUT','/api/settings',{data:S.d,notes:n});setSync('Synced to your account',1);if(n.length)loadActivity()}
  catch(e){if(e.status===401){showAuth('login');toast('Please sign in again')}else setSync('Not saved — check your connection')}
  saving=false;if(again){again=false;flush()}}
async function loadActivity(){try{S.activity=(await api('GET','/api/activity')).items||[];if(['profile','admin'].includes(route()))render()}catch(e){}}
function toast(t){const e=$('#toast');e.textContent=t;e.classList.add('show');clearTimeout(toast.t);toast.t=setTimeout(()=>e.classList.remove('show'),2400)}
function applyTheme(){const m=S.d.theme||(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light');document.documentElement.dataset.mode=m;const tc=document.querySelector('meta[name=theme-color]');if(tc)tc.content=m==='dark'?'#0A0D0C':'#FFFFFF';return m}
// The account shown everywhere: the member's choice (remembered on this device), else their first demo account.
const ACC=()=>{const L=S.accounts||[];if(!L.length)return null;const sel=L.find(a=>a.id===S.accSel);if(sel)return sel;
  const demo=L.filter(a=>a.account_type==='Demo').sort((x,y)=>String(x.created_at).localeCompare(String(y.created_at)));return demo[0]||L[0]};
const isLiveAcc=a=>!!(a&&a.account_type==='Real');
const accTag=a=>a&&a.account_type==='Real'?'REAL':'DEMO';const brk=a=>(a&&a.broker)||'Exness';
// A real account can only place orders after TEMPOFX releases live trading and the member authorises it; until then: read-only + signals.
const execLocked=()=>!!(S.eng&&S.eng.execution_locked)||!!(isLiveAcc(ACC())&&!(S.eng&&S.eng.engine&&S.eng.engine.live_authorised));
try{S.accSel=localStorage.getItem('tfx-acc')||null}catch(e){}
const displayName=()=>(S.user&&S.user.display_name)||(S.owner?'Tempofx':'Trader');
const initialsOf=n=>String(n||'').trim().split(/\s+/).map(w=>w[0]||'').join('').slice(0,2).toUpperCase()||'T';
const initials=()=>initialsOf(displayName());
const goodPhoto=p=>typeof p==='string'&&(/^\/api\/avatars\/[0-9a-f-]{36}\?v=[0-9a-f]{12}$/.test(p)||/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(p));
// Any member's avatar: their uploaded photo, or their initials when there is none (or it cannot load).
const avatarOf=u=>u&&goodPhoto(u.photo)?`<img class="avimg" alt="" src="${esc(u.photo)}" data-ini="${esc(initialsOf(u.display_name))}">`:esc(initialsOf(u&&u.display_name));
const avatar=()=>avatarOf(S.user&&{...S.user,display_name:displayName()});
// Verified mark: only when the server says so (founder/admin role or founder-granted verification).
const VSVG='<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 1.6l2.5 1.9 3.1-.4 1.2 2.9 2.9 1.2-.4 3.1 1.9 2.5-1.9 2.5.4 3.1-2.9 1.2-1.2 2.9-3.1-.4L12 22.4l-2.5-1.9-3.1.4-1.2-2.9-2.9-1.2.4-3.1L.8 12l1.9-2.5-.4-3.1 2.9-1.2 1.2-2.9 3.1.4z"/><path d="M7.4 12.3l3.1 3.1 6.1-6.3" fill="none" stroke="#fff" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const vbadge=u=>u&&u.verified===true?`<span class="vb" role="img" aria-label="Verified${u.badge?': '+esc(u.badge):''}" title="Verified${u.badge?' · '+esc(u.badge):''}">${VSVG}</span>`:'';
const nameTag=u=>`<span class="nm">${esc(u.display_name)}</span>${vbadge(u)}`;
/* ---------- pages ---------- */
const PAGES=[
 ['dashboard','Overview','home'],['academy','Academy','book'],['bot','Bot','bot'],['signals','Signals','live'],['prop','Prop firm','target'],['subscription','Subscription','wallet'],['strategy','Strategy','strategy'],['risk','Risk','risk'],['backtesting','Backtesting','target'],
 ['live-trading','Chart','candles'],['market-watch','Market Watch','market'],
 ['history','Trade history','history'],['journal','Journal','reports'],['performance','Analytics','perf'],['insights','Insights','bulb'],['reports','Reports','reports'],
 ['news','News','news'],['community','Community','people'],
 ['profile','Profile','profile'],['schedule','Schedule & alarms','clock'],['accounts','Connected accounts','acct'],['notifications','Notifications','bell'],['wallet','Wallet','wallet'],['referrals','Referrals','ref'],['admin','Admin command centre','admin'],['build-status','Platform status','status']];
// Six main destinations. Every earlier page is kept and grouped under one of them.
const GROUPS=[
 ['trade','Trade','home',['dashboard','signals','bot','academy','strategy','risk','backtesting','prop']],
 ['chart','Chart','candles',['live-trading','market-watch']],
 ['results','Results','perf',['history','journal','performance','insights','reports']],
 ['news','News','news',['news']],
 ['community','Community','people',['community']],
 ['account','Account','profile',['profile','schedule','accounts','subscription','notifications','wallet','referrals','admin','build-status']]];
const pageTitle=id=>(PAGES.find(p=>p[0]===id)||[])[1]||'';
const groupOf=id=>GROUPS.find(g=>g[3].includes(id))||GROUPS[0];
const pagesOf=g=>g[3].filter(id=>S.owner||!['admin','build-status'].includes(id));
const route=()=>{const h=location.hash.slice(1);return PAGES.some(p=>p[0]===h)?h:'dashboard'};
function navBadge(id){return (id==='accounts'?'<span class="dot '+health().dot+'" style="margin-left:auto" title="'+esc(health().short)+'"></span>':'')+(id==='notifications'&&S.unread?'<span class="pip navpip">'+(S.unread>99?'99+':S.unread)+'</span>':'')}
function navHTML(cur){const cg=groupOf(cur);return GROUPS.map(g=>{const on=g===cg,ps=pagesOf(g);
  return `<a href="#${ps[0]}" class="${on?'on':''}${g[0]==='chart'?' navchart':''}"${on&&ps.length===1?' aria-current="page"':''}>${icon(g[2])}${g[1]}${g[0]==='account'&&!on?navBadge('notifications'):''}${g[0]==='chart'&&!on?'<span class="navnew">One tap</span>':''}</a>`+
  (on&&ps.length>1?`<div class="subn">${ps.map(id=>`<a href="#${id}" class="${id===cur?'on':''}"${id===cur?' aria-current="page"':''}>${pageTitle(id)}${navBadge(id)}</a>`).join('')}</div>`:'')}).join('')}
function subnavHTML(cur){const g=groupOf(cur),ps=pagesOf(g);if(ps.length<2)return'';return `<nav class="subnav" aria-label="${g[1]} pages">${ps.map(id=>`<a href="#${id}" class="${id===cur?'on':''}"${id===cur?' aria-current="page"':''}>${pageTitle(id)}${id==='notifications'&&S.unread?' <span class="pip navpip">'+(S.unread>99?'99+':S.unread)+'</span>':''}</a>`).join('')}</nav>`}
function topbar(title,sub){
  const m=applyTheme(),h=NOW.getHours(),g=h<12?'Good morning':h<17?'Good afternoon':'Good evening';
  const head=title?`<div class="hello"><h1>${title}</h1><p>${sub||''}</p></div>`:`<div class="hello"><h1>${g}, <em>${esc(displayName())}</em>${vbadge(S.user)}</h1><p>Your MTF Intelligent Trading System${S.user&&S.user.badge?' · '+esc(S.user.badge):''}</p></div>`;
  return `<div class="mtop"><a class="logo" href="#dashboard">${logoHTML(28)}</a><span style="flex:1"></span><button class="ib" data-act="bell" aria-label="Notifications${S.unread?' ('+S.unread+' unread)':''}">${icon('bell')}<span class="pip"${S.unread?'':' hidden'}>${S.unread>99?'99+':S.unread||''}</span></button><button class="ib" data-act="theme" aria-label="Switch to ${m==='dark'?'light':'dark'} mode">${icon(m==='dark'?'sun':'moon')}</button></div>
  <div class="top"><a href="#profile" class="av" aria-label="Your profile">${avatar()}</a>${head}
  <div class="tools">${(S.accounts||[]).length>1?`<label class="accsw ${isLiveAcc(ACC())?'live':''}"><span class="sr">Account</span><select id="accsw" aria-label="Choose account">${S.accounts.map(a=>`<option value="${esc(a.id)}"${ACC()&&a.id===ACC().id?' selected':''}>${accTag(a)} · ${esc(brk(a))} #${esc(a.login)}</option>`).join('')}</select></label>`:''}<a class="status" href="#accounts"><span class="dot ${health().dot}"></span><span><b>${ACC()?accTag(ACC())+' · '+esc(brk(ACC()))+' MT5 #'+esc(ACC().login):'Bot offline'}</b><small>${esc(health().short)}</small></span></a>
  <button class="ib" data-act="bell" aria-label="Notifications${S.unread?' ('+S.unread+' unread)':''}">${icon('bell')}<span class="pip"${S.unread?'':' hidden'}>${S.unread>99?'99+':S.unread||''}</span></button>
  <button class="ib" data-act="theme" aria-label="Switch to ${m==='dark'?'light':'dark'} mode">${icon(m==='dark'?'sun':'moon')}</button></div></div>
  ${banner()}`;
}
function health(){const a=ACC();if(!a)return{k:'none',dot:'off',short:'No MT5 account connected',t:'No MT5 account connected yet.'};
  const last=a.last_sync_at?new Date(a.last_sync_at):null,age=last?(Date.now()-last)/1000:Infinity;
  if(a.last_error&&(!last||new Date(a.last_error_at)>last))return{k:'error',dot:'err',short:'Sync problem — tap for details',t:a.last_error};
  if(!last)return{k:'waiting',dot:'warn',short:a.key?'Waiting for the bridge to connect':'Create a bridge key to connect',t:a.key?'Waiting for the first sync from MT5. Follow the steps in Connected accounts.':'Create a bridge key in Connected accounts to connect MT5.'};
  if(age<180)return{k:'live',dot:'on',short:'Live · synced '+ago(age),t:'Live · synced '+ago(age)};
  if(age<900)return{k:'delayed',dot:'warn',short:'Delayed · synced '+ago(age),t:'Sync delayed · last update '+ago(age)+'.'};
  return{k:'offline',dot:'off',short:'MT5 offline · synced '+ago(age),t:'MT5 is not sending updates (last sync '+ago(age)+'). Open MT5 with the TEMPOFX Bridge on your computer to resume.'}}
function banner(){
  if(D.real){const h=health(),a=ACC();return `<div class="demo live ${h.k}"><span class="tag">${accTag(a)}</span><span>Genuine data from ${esc(brk(a))} MT5 ${esc(a.account_type)} account #${esc(a.login)} · ${esc(h.t)}</span><a class="btn sm" href="#accounts">Connection</a></div>`}
  const err=ACC()&&health().k==='error'?`<div class="demo err"><span class="tag">SYNC</span><span>${esc(health().t)}</span><a class="btn sm" href="#accounts">Fix it</a></div>`:'';
  return err+(S.d.sample?`<div class="demo"><span class="tag">EXAMPLE</span><span>Example figures so you can explore TEMPOFX. They are not real results; your own figures replace them when MT5 connects.</span><button class="btn sm" data-act="demo">Hide example figures</button></div>`:'');
}
function emptyConnect(what){return `<div class="card empty"><span class="ei">${icon('plug')}</span><h3>${ACC()?'Waiting for the first sync from MT5':'No trading account connected'}</h3><p>${what||'This page fills with real figures from your Exness MT5 account once the secure bridge is connected.'}</p><div class="tools" style="justify-content:center"><a class="btn pri" href="#accounts">${icon('plug')}${ACC()?'Open connection steps':'Connect Exness MT5'}</a><button class="btn" data-act="demo">Show example figures</button></div></div>`}
const kpi=(ic,label,val,chip,neg)=>`<div class="card kpi"><span class="kic${neg?' neg':''}">${icon(ic)}</span><div><div class="kl">${label}</div><div class="kv${neg?' neg':''}">${val}</div>${chip||''}</div></div>`;
const chipPct=v=>`<span class="chip${v<0?' neg':''}">${icon(v<0?'down':'up')}${pct(v,2,true)}</span>`;
function tradeRows(T,full){return T.map(t=>full?`<tr class="click" data-act="trade" data-id="${esc(t.id)}"><td>${esc(t.id)}</td><td>${fdt(t.open)}</td><td>${fdt(t.close)}</td><td>${esc(t.sym)}</td><td><span class="side-b ${t.side}">${t.side}</span></td><td class="r">${t.lot.toFixed(2)}</td><td class="r">${fp(t.entry)}</td><td class="r">${fp(t.exit)}</td><td class="r">${fp(t.sl)}</td><td class="r">${fp(t.tp)}</td><td class="r">${money(t.gross,1)}</td><td class="r">${money(t.comm)}</td><td class="r">${money(t.swap)}</td><td class="r ${t.net>0?'pos':'neg'}"><b>${money(t.net,1)}</b></td><td><span class="res ${t.res}">${t.res}</span></td></tr>`
  :`<tr class="click" data-act="trade" data-id="${esc(t.id)}"><td>${esc(t.id)}</td><td>${esc(t.sym)}</td><td><span class="side-b ${t.side}">${t.side}</span></td><td class="r">${fp(t.entry)}</td><td class="r">${fp(t.exit)}</td><td class="r">${t.lot.toFixed(2)}</td><td><span class="res ${t.res}">${t.res}</span></td><td class="r ${t.net>0?'pos':'neg'}"><b>${money(t.net,1)}</b></td><td>${fdt(t.close)}</td></tr>`).join('')}
const tradeHead=full=>full?'<tr><th>ID</th><th>Opened</th><th>Closed</th><th>Pair</th><th>Type</th><th class="r">Lot</th><th class="r">Entry</th><th class="r">Exit</th><th class="r">Stop loss</th><th class="r">Take profit</th><th class="r">Gross</th><th class="r">Commission</th><th class="r">Swap</th><th class="r">Net P/L</th><th>Result</th></tr>':'<tr><th>ID</th><th>Pair</th><th>Type</th><th class="r">Entry</th><th class="r">Exit</th><th class="r">Lot</th><th>Result</th><th class="r">Net P/L</th><th>Closed</th></tr>';
function ring(fill,big,sub){const r=52,c=2*Math.PI*r,f=Math.max(0,Math.min(1,fill));return `<svg viewBox="0 0 128 128" class="ring" role="img" aria-label="${esc(big+' '+sub)}"><circle cx="64" cy="64" r="${r}" class="rb"/><circle cx="64" cy="64" r="${r}" class="rf" stroke-dasharray="${(f*c).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 64 64)"/><text x="64" y="66" text-anchor="middle" class="rt">${big}</text><text x="64" y="86" text-anchor="middle" class="rs">${sub}</text></svg>`}

let chartPts=[];
function series(p){if(!D.events.length){const A=account();return[{t:periodStart(p)<BASE?new Date(+NOW-7*DAY):BASE,v:A.bal,k:'s'},{t:NOW,v:A.eq,k:'now'}]}const from=periodStart(p),first=D.events[0].t;let start,v,pts;
  if(from<first){start=first;v=balanceAt(first)}else{start=from;v=balanceAt(new Date(+from-1))}
  pts=[{t:start,v,k:'s'}];for(const e of D.events)if(e.t>start||(from>=first&&+e.t===+start)){v+=e.d;pts.push({t:e.t,v,k:e.kind,a:e.d})}
  pts.push({t:NOW,v:D.real?D.snap.equity:v+D.fl,k:'now'});return pts}

// Overview at a glance: bot, trading mode, signals, Academy, plan and prop challenges (the member's own, from the server).
function glanceLoad(){if(S.loading.gl||(S.glance&&Date.now()-S.glanceAt<30000))return;S.loading.gl=1;api('GET','/api/glance').then(r=>{const first=!S.glance;S.glance=r;S.glanceAt=Date.now();if(route()==='dashboard'&&!typing()&&first)render();else{const el=$('#glance');if(el)el.outerHTML=glanceCard()}}).catch(()=>{}).finally(()=>{S.loading.gl=0})}
// Bot control panel: the account's real MT5 figures and the bot's own closed trades (magic number), with Pause and Emergency stop.
function botPanel(){
  if(!D.real||!ACC())return '';
  const E=S.eng,e=E&&E.engine,A=account(),st=e?e.state:(S.glance&&S.glance.bot?S.glance.bot.state:'off'),live=ACC().account_type==='Real';
  const T=(D.trades||[]).filter(isBotTrade).sort((a,b)=>a.close-b.close),n=T.length,wins=T.filter(t=>t.net>0).length,net=T.reduce((x,t)=>x+t.net,0),last=T[n-1];
  const open=(D.positions||[]).filter(p=>String(p.magic)===BOT_MAGIC),fl=open.reduce((x,p)=>x+(+p.profit||0)+(+p.swap||0),0);
  const label={running:'Running',paused:'Paused',stopped:'Stopped',off:'Off'}[st]||st;
  const tile2=(k,v,cls,sub)=>tile(k,v,cls,sub).replace('class="bpt"','class="bpt wide"');
  const tile=(k,v,cls,sub)=>`<div class="bpt"><small>${k}</small><b class="${cls||''}">${v}</b>${sub?`<i>${sub}</i>`:''}</div>`;
  const lock=live&&execLocked();
  const ctrl=lock?(e&&e.live_enabled?`<a class="btn bpbtn pri" href="#bot">${icon('bot')}Set up live trading</a><span class="small" style="opacity:.9">The bot trades this real account only after you finish the live steps and type START LIVE.</span>`:`<span class="small" style="opacity:.9">${icon('lock')} Read-only real account: TEMPOFX shows your genuine figures and strategy signals. Real-money order execution is locked by TEMPOFX.</span>`):!e?'<span class="small" style="opacity:.8">Loading controls…</span>':st==='running'?`<button class="btn bpbtn" data-act="bot" data-a="pause">${icon('clock')}Pause bot</button>`:st==='paused'?`<button class="btn bpbtn pri" data-act="bot" data-a="resume">${icon('bot')}Resume</button>`:`<a class="btn bpbtn" href="#bot">${icon('bot')}Start in Bot settings</a>`;
  return `<section class="card botpanel"><div class="bph"><span class="bpi">${icon('bot')}</span><div><h2>TEMPOFX Bot</h2><p>${lock?'TEMPOFX certified strategy':esc((e&&e.params&&e.params.version)||'MTF v2')} · ${esc((e&&e.symbol)||'EURUSD')} · ${lock?'Signals only':e?esc(({signals:'Signals only',manual:'Manual approval',auto:'Automated'})[e.exec_mode||'auto']):'—'} · ${esc(brk(ACC()))} MT5 ${esc(ACC().account_type)} #${esc(ACC().login)}</p></div><span class="sp"></span>${lock?'<span class="bpst off">No bot trading</span>':`<span class="bpst ${st}">${label}</span>`}${live?'<span class="bpst live">REAL</span>':'<span class="bpst demo">DEMO</span>'}</div>
   <div class="bpgrid">${tile('Balance',money(A.bal))}${tile('Equity',money(A.eq))}${tile('Floating P/L',money(A.fl,1),A.fl>0.004?'pos':A.fl<-0.004?'neg':'')}
    ${tile('Bot trades closed',String(n),'',n?`${open.length} open now`:'none yet')}${tile('Bot win rate',n?(wins/n*100).toFixed(1)+'%':'—','',n?`${wins} won of ${n}`:'no closed trades yet')}${tile('Bot net P/L',n?money(net,1):'—',net>0.004?'pos':net<-0.004?'neg':'',open.length?'open: '+money(fl,1):'')}
    ${tile2('Last closed bot trade',last?money(last.net,1):'—',last?(last.net>0?'pos':last.net<0?'neg':''):'',last?`${esc(last.side)} ${esc(last.sym)} · ${fdt(last.close)}`:'waiting for the first setup')}</div>
   <div class="bpctl">${ctrl}${!lock&&e&&st!=='stopped'&&st!=='off'?`<button class="btn bpbtn dan" data-act="bot" data-a="stop">${icon('alert')}Emergency stop</button>`:''}<a class="btn bpbtn ghost" href="#live-trading">${icon('candles')}Chart</a><a class="btn bpbtn ghost" href="#signals">${icon('live')}Signals</a></div>
   <p class="bpnote">All figures come from your broker through MT5. Bot results count only trades placed by the TEMPOFX bot. Past results never promise future results.</p></section>`}
function glanceCard(){glanceLoad();const G=S.glance;if(!G||!ACC())return '<div id="glance"></div>';const b=G.bot,c=G.signals||{},a=G.academy,st=b?b.state:'off';
  const cell=(href,ic,label,val,sub,cls)=>`<a class="glc" href="#${href}"><span class="gli">${icon(ic)}</span><span><small>${label}</small><b class="${cls||''}">${val}</b>${sub?`<i>${sub}</i>`:''}</span></a>`;
  return `<section class="card glance" id="glance">${[
    cell('bot','bot','Bot',st==='running'?'Running':st==='paused'?'Paused':st==='stopped'?'Stopped':'Off',b?`${esc(b.modeLabel)} · ${esc(b.symbol||'')}${b.lastTick?' · checked '+since(b.lastTick):''}`:'',st==='running'?'pos':st==='paused'||st==='stopped'?'neg':''),
    cell('signals','live','Signals',`${c.active||0} active`,c.pending?`<span class="neg">${c.pending} waiting for you</span>`:`${c.closed||0} closed${c.closed?' · '+c.won+' won':''}`),
    cell('academy','book','Academy',a?`${a.essentialDone}/${a.essentialTotal}`:'—',a?(a.disclosure?'Risk disclosure accepted':'Risk disclosure not accepted yet'):''),
    cell('subscription','wallet','Plan',esc(String(G.plan.name).split(' · ')[0]),G.plan.end?'until '+fd(new Date(G.plan.end)):''),
    cell('prop','target','Prop challenges',String(G.prop.active),G.prop.active?'active':'none active')].join('')}
   ${b&&st==='paused'&&b.pausedReason?`<p class="small neg" style="margin:8px 0 0">${icon('alert')} Bot paused: ${esc(b.pausedReason)}. <a href="#bot">Resume on the Bot page</a>.</p>`:''}
   ${b&&b.lastDecision?`<p class="small muted" style="margin:6px 0 0">Last check: ${esc(b.lastDecision.reason||'')}</p>`:''}</section>`}
// The founder's way into the admin command centre, right on the Overview.
function adminLink(){if(!S.owner)return '';return `<a class="card adminlink" href="#admin"><span class="kic">${icon('admin')}</span><span><b>Admin command centre</b><small>Members, plans, bots, community and platform health. Only you see this.</small></span><span class="sp"></span><span class="btn sm pri">Open</span></a>`}
function pgDashboard(){
  if(!hasData())return topbar()+adminLink()+'<div id="tfxcc"></div>'+glanceCard()+marketCard(true)+`<div class="kpis">${['Account balance','Net profit','Total loss','Win rate','Total trades'].map(l=>kpi('clock',l,'—','<span class="chip mut">Not connected</span>')).join('')}</div>`+emptyConnect();
  const p=S.d.period,A=account(),st=stats(inPeriod(p),periodStart(p)),dd=drawdown(),all=stats(D.trades),R=S.d.risk;chartPts=series(p);
  const lbl=PERIODS.find(x=>x[0]===p)[1],recent=st.T.slice(-5).reverse();
  return topbar()+adminLink()+'<div id="tfxcc"></div>'+glanceCard()+marketCard(true)+`<div class="filters" role="tablist" aria-label="Period">${PERIODS.map(([k,t])=>`<button role="tab" aria-selected="${k===p}" class="${k===p?'on':''}" data-act="period" data-p="${k}">${t}</button>`).join('')}</div>
  <div class="kpis">${kpi('wallet','Account balance',money(A.bal),chipPct(st.growth))}${kpi('up','Net profit · '+lbl.toLowerCase(),money(st.net,1),'',st.net<0)}${kpi('down','Total losses · '+lbl.toLowerCase(),money(st.loss),'<span class="chip mut">'+st.l.length+' losing</span>',true)}${kpi('target','Win rate',st.T.length?pct(st.wr):'—','<span class="chip mut">'+st.w.length+' won · '+st.l.length+' lost</span>')}${kpi('strategy','Total trades',String(st.T.length),'<span class="chip mut">'+lbl+'</span>')}</div>
  <div class="card strip">${[['Equity',money(A.eq)],['Used margin',money(A.margin)],['Free margin',money(A.free)],['Floating P/L',`<span class="${A.fl>=0?'pos':'neg'}">${money(A.fl,1)}</span>`],['Realised profit',`<span class="pos">${money(st.profit,1)}</span>`],['Winning trades',st.w.length],['Losing trades',st.l.length],['Current drawdown',pct(dd.cur,2)]].map(([a,b])=>`<div><span>${a}</span><b class="num">${b}</b></div>`).join('')}</div>
  <div class="grid">
   <section class="card s8"><div class="ch"><h2>Account growth</h2><span class="sp"></span><span class="chip${st.growth<0?' neg':''}">${pct(st.growth,2,true)} · ${lbl}</span></div><div class="fig" id="gfig"><svg id="gchart" role="img" aria-label="Account balance over ${lbl}"></svg><div class="tip" id="gtip"></div></div><p class="small muted" style="margin:8px 0 0">Balance line. Hollow dots mark deposits or withdrawals, which are not counted as trading profit.</p></section>
   <section class="card s4"><div class="ch"><h2>Trading bot status</h2><span class="sp"></span><span class="chip mut">Offline</span></div><div class="botst"><div class="botbig">${icon('bot')}</div><div class="kvlist small"><div><span>Market</span><b>${esc(S.d.strategy.symbol)}</b></div><div><span>Strategy</span><b>H1 → M15 → M5</b></div><div><span>Indicators</span><b>MA ${S.d.strategy.ma} · RSI ${S.d.strategy.rsi} · ATR ${S.d.strategy.atr}</b></div><div><span>Risk per trade</span><b>${R.riskPct}%</b></div><div><span>Reward ratio</span><b>1:${S.d.strategy.rr}</b></div><div><span>Mode</span><b>DEMO</b></div></div></div></section>
   <section class="card s4" style="order:3"><div class="ch"><h2>Performance <span class="muted" style="font-weight:600;font-size:14px">(${lbl.toLowerCase()})</span></h2></div><div class="perf">${ring(st.wr/100,st.T.length?pct(st.growth,1,true):'—','Return')}<div class="kvlist small"><div><span>Total profit</span><b class="pos">${money(st.profit)}</b></div><div><span>Total loss</span><b class="neg">${money(st.loss)}</b></div><div><span>Net profit</span><b class="${st.net>=0?'pos':'neg'}">${money(st.net,1)}</b></div><div><span>Win rate (ring)</span><b>${st.T.length?pct(st.wr):'—'}</b></div><div><span>Trades</span><b>${st.T.length}</b></div></div></div></section>
   <section class="card s8" style="order:4"><div class="ch"><h2>Recent trades</h2><span class="sp"></span><a href="#history" class="btn sm">View all</a></div>${recent.length?`<div class="scroll"><table class="stack"><thead>${tradeHead()}</thead><tbody>${tradeRows(recent)}</tbody></table></div>`:`<div class="empty"><span class="ei">${icon('history')}</span><p>No trades closed ${lbl.toLowerCase()==='today'?'today':'in this period'} yet.</p></div>`}</section>
   ${D.real?positionsCard(D.positions||[],'s6').replace('<section class="card s6"','<section class="card s6" style="order:5"')+ordersCard('s6').replace('<section class="card s6"','<section class="card s6" style="order:5"'):''}
   <section class="card s12" style="order:6"><div class="ch"><h2>Risk summary</h2><span class="sp"></span><span style="color:var(--g)">${icon('risk')}</span></div><div class="kvlist kv2 small"><div><span>Planned risk per trade</span><b class="pos">${R.riskPct}%</b></div><div><span>Target reward ratio (R:R)</span><b class="pos">1:${S.d.strategy.rr}</b></div><div><span>Maximum drawdown (realised)</span><b>${pct(dd.max,1)}</b></div><div><span>Current drawdown</span><b>${pct(dd.cur,2)}</b></div><div><span>Max daily loss limit</span><b>${R.maxDaily}%</b></div><div><span>Max drawdown limit</span><b>${R.maxDD}%</b></div><div><span>Max spread</span><b>${R.maxSpread} pips</b></div><div><span>All-time win rate</span><b>${pct(all.wr)}</b></div></div></section>
  </div>`;
}

// Pending orders from the read-only Bridge 1.1+ (null: the installed Bridge is older and does not report them).
function ordersCard(span){const L=D.orders;return `<section class="card ${span}"><div class="ch"><h2>Pending orders</h2><span class="sp"></span>${L?`<span class="chip ${L.length?'':'mut'}">${L.length} waiting</span>`:'<span class="chip mut">Bridge 1.1 needed</span>'}</div>${!L?`<p class="small muted" style="margin:0">Your Bridge is an older version that does not report pending orders. Download <a class="lnk" href="/downloads/TEMPOFX_Bridge.mq5" download>TEMPOFX Bridge 1.1</a> and replace the old one (Connected accounts → steps 2–5). Your key stays the same.</p>`:L.length?`<div class="scroll"><table class="stack"><thead><tr><th>Pair</th><th>Order</th><th class="r">Price</th><th class="r">Stop loss</th><th class="r">Take profit</th><th class="r">Size</th><th class="r">Market</th><th>Placed</th><th>Expires</th></tr></thead><tbody>${L.map(o=>`<tr><td>${esc(o.symbol)}</td><td><span class="side-b ${/^SELL/.test(o.type)?'SELL':'BUY'}">${esc(o.type)}</span></td><td class="r">${fp(o.price_open)}</td><td class="r">${fp(o.sl)}</td><td class="r">${fp(o.tp)}</td><td class="r">${(+o.volume).toFixed(2)} lot</td><td class="r">${fp(o.price_current)}</td><td>${o.placed?fdt(o.placed):'—'}</td><td>${o.expires_at?fdt(new Date(o.expires_at)):'Until cancelled'}</td></tr>`).join('')}</tbody></table></div>`:`<div class="empty"><span class="ei">${icon('clock')}</span><p>No pending orders right now.</p></div>`}</section>`}
function positionsCard(list,span){return `<section class="card ${span}"><div class="ch"><h2>Open positions</h2><span class="sp"></span><span class="chip ${list.length?'':'mut'}">${list.length} open</span>${D.real?'':'<span class="chip amb">Demo</span>'}</div>${list.length?`<div class="scroll"><table class="stack"><thead><tr><th>Pair</th><th>Type</th><th class="r">Entry</th><th class="r">Stop loss</th><th class="r">Take profit</th><th class="r">Size</th><th class="r">Current</th><th class="r">Floating P/L</th><th>Opened</th></tr></thead><tbody>${list.map(p=>{const f=(+p.profit||0)+(+p.swap||0);return `<tr><td>${esc(p.symbol)}</td><td><span class="side-b ${p.side==='SELL'?'SELL':'BUY'}">${p.side==='SELL'?'SELL':'BUY'}</span></td><td class="r">${fp(p.price_open)}</td><td class="r">${fp(p.sl)}</td><td class="r">${fp(p.tp)}</td><td class="r">${(+p.volume).toFixed(2)} lot</td><td class="r">${fp(p.price_current)}</td><td class="r ${f>=0?'pos':'neg'}"><b>${money(f,1)}</b></td><td>${fdt(p.open)}</td></tr>`}).join('')}</tbody></table></div>${list.some(p=>!(+p.sl))?'<p class="small neg" style="margin:10px 0 0;font-weight:600">A position without a stop loss is open. Your rules require one on every trade.</p>':''}`:`<div class="empty"><span class="ei">${icon('live')}</span><p>No open positions right now.</p></div>`}</section>`}

function histFiltered(){const f=S.hist,from=periodStart(f.period),q=f.q.trim().toLowerCase();return D.trades.filter(t=>t.close>=from&&(f.side==='all'||t.side===f.side)&&(f.res==='all'||(f.res==='win'?t.net>0:f.res==='loss'?t.net<=0:t.res===f.res))&&(!q||[t.id,t.sym,t.entry,t.exit,t.res].join(' ').toLowerCase().includes(q))).reverse()}
/* ---------- Trade journal: every closed trade (bot, manual from phone or laptop, other EAs) with the member's own notes ---------- */
const JR={data:null,busy:0,f:'all'};
async function loadJr(){if(JR.busy||!ACC())return;JR.busy=1;try{JR.data=await api('GET','/api/journal')}catch(e){}finally{JR.busy=0}}
const JEMO={calm:'Calm',confident:'Confident',fear:'Afraid',greed:'Greedy',impatient:'Impatient',revenge:'Revenge',bored:'Bored'};
function jForm(t){if(!t.real)return '';if(!JR.data){loadJr().then(()=>{const el=$('#jform');if(el)el.outerHTML=jForm(t)});return '<div id="jform" class="jform"><p class="small muted">Loading your journal…</p></div>'}
  const n=JR.data.notes[t.id]||{},sel=(id,opts,val)=>`<select id="j_${id}"><option value="">—</option>${opts.map(([k,l])=>`<option value="${esc(k)}"${String(val??'')===String(k)?' selected':''}>${esc(l)}</option>`).join('')}</select>`;
  return `<div id="jform" class="jform"><h3>My journal</h3><div class="form" style="grid-template-columns:1fr 1fr">
   <div class="field"><label for="j_setup">Setup</label>${sel('setup',JR.data.setups.map(x=>[x,x]),n.setup)}</div>
   <div class="field"><label for="j_emotion">How I felt</label>${sel('emotion',Object.entries(JEMO),n.emotion)}</div>
   <div class="field"><label for="j_followed">Followed my rules?</label>${sel('followed',[['yes','Yes'],['no','No']],n.followed==null?'':n.followed?'yes':'no')}</div>
   <div class="field"><label for="j_rating">Trade quality (1–5)</label>${sel('rating',[1,2,3,4,5].map(x=>[x,x+(x===5?' · textbook':x===1?' · poor':'')]),n.rating)}</div>
   <div class="field full"><label for="j_reason">Why I took it</label><textarea id="j_reason" rows="2" maxlength="600">${esc(n.reason||'')}</textarea></div>
   <div class="field full"><label for="j_lesson">What I learned</label><textarea id="j_lesson" rows="2" maxlength="600">${esc(n.lesson||'')}</textarea></div></div>
   <button class="btn pri" data-act="jsave" data-id="${esc(t.id)}" style="margin-top:10px">Save journal</button>${n.at?`<span class="small muted" style="margin-left:10px">Saved ${since(n.at)}</span>`:''}</div>`}
function pgJournal(){
  const h=topbar('Trade journal','Every closed trade from MT5, bot or manual, phone or laptop. Add why you took it and what you learned.');
  if(!hasData()||!D.real)return h+emptyConnect('Your journal fills from MT5 history once your account syncs through the Bridge. Trades you place on your phone appear the next time the laptop\'s MT5 syncs.');
  if(!JR.data){loadJr().then(()=>{if(route()==='journal')render()});return h+loadingCard('Loading your journal…')}
  const N=JR.data.notes,T=D.trades.slice().reverse(),filt=JR.f==='todo'?T.filter(t=>!N[t.id]):JR.f==='bot'?T.filter(isBotTrade):JR.f==='manual'?T.filter(t=>!isBotTrade(t)):T;
  const done=T.filter(t=>N[t.id]),fol=done.filter(t=>N[t.id].followed===true),brk=done.filter(t=>N[t.id].followed===false),net=a=>a.reduce((x,t)=>x+t.net,0);
  const byEmo=Object.keys(JEMO).map(k=>{const a=done.filter(t=>N[t.id].emotion===k);return[k,a.length,net(a)]}).filter(x=>x[1]);
  return h+`<div class="kpis">${kpi('history','Trades recorded',String(T.length),`<span class="chip mut">${T.filter(isBotTrade).length} bot · ${T.filter(t=>!isBotTrade(t)).length} manual</span>`)}${kpi('check','Journaled',String(done.length),T.length?`<span class="chip ${done.length===T.length?'':'amb'}">${T.length-done.length} to write</span>`:'')}${kpi('risk','Rules followed',done.length?Math.round(fol.length/Math.max(1,fol.length+brk.length)*100)+'%':'—',fol.length+brk.length?`<span class="chip mut">${fol.length} of ${fol.length+brk.length}</span>`:'')}${kpi('up','Net when rules followed',fol.length?money(net(fol),1):'—','',net(fol)<0)}${kpi('down','Net when rules broken',brk.length?money(net(brk),1):'—','',net(brk)<0)}</div>
  ${byEmo.length?`<section class="card" style="margin-bottom:14px"><div class="ch"><h2>Results by how you felt</h2></div><div class="kvlist">${byEmo.map(([k,n,v])=>`<div><span>${JEMO[k]} · ${n} trade${n>1?'s':''}</span><b class="${v>=0?'pos':'neg'}">${money(v,1)}</b></div>`).join('')}</div><p class="small muted" style="margin:8px 0 0">From your own notes. Patterns here are the fastest way to find what costs you money.</p></section>`:''}
  <section class="card"><div class="filters" role="tablist">${[['all','All'],['todo','Not written yet'],['bot','Bot'],['manual','Manual']].map(([k,l])=>`<button class="${JR.f===k?'on':''}" data-act="jfilter" data-f="${k}">${l}</button>`).join('')}</div>
  ${filt.length?`<div class="scroll"><table class="stack"><thead><tr><th>Closed</th><th>Pair</th><th>Type</th><th>By</th><th class="r">Net</th><th>Setup</th><th>Felt</th><th>Rules</th><th></th></tr></thead><tbody>${filt.slice(0,200).map(t=>{const n=N[t.id];return `<tr class="click" data-act="trade" data-id="${esc(t.id)}"><td>${fdt(t.close)}</td><td>${esc(t.sym)}</td><td><span class="side-b ${t.side}">${t.side}</span></td><td>${isBotTrade(t)?'<span class="chip">Bot</span>':esc(t.strat)}</td><td class="r ${t.net>=0?'pos':'neg'}"><b>${money(t.net,1)}</b></td><td>${n&&n.setup?esc(n.setup):'—'}</td><td>${n&&n.emotion?JEMO[n.emotion]:'—'}</td><td>${n&&n.followed!=null?(n.followed?'<span class="chip">Followed</span>':'<span class="chip neg">Broken</span>'):'—'}</td><td>${n?'':'<span class="chip amb">Write</span>'}</td></tr>`}).join('')}</tbody></table></div>`:`<div class="empty"><span class="ei">${icon('history')}</span><p>${T.length?'Nothing in this filter.':'No closed trades yet. They appear here from MT5 history.'}</p></div>`}</section>`;
}
function pgHistory(){
  const h=topbar('Trade history','Every closed trade, with fees. Deposits and withdrawals are never counted here.');
  if(!hasData())return h+emptyConnect('Closed trades sync from MetaTrader 5 history once your account is connected.');
  const f=S.hist,T=histFiltered(),st=stats(T);
  return h+`<section class="card"><div class="toolbar">
  <div class="field"><label for="hq">Search</label><input id="hq" data-h="q" value="${esc(f.q)}" placeholder="Trade ID or price" autocomplete="off"></div>
  <div class="field"><label for="hs">Type</label><select id="hs" data-h="side">${[['all','All'],['BUY','Buy'],['SELL','Sell']].map(([k,t])=>`<option value="${k}"${f.side===k?' selected':''}>${t}</option>`).join('')}</select></div>
  <div class="field"><label for="hr">Outcome</label><select id="hr" data-h="res">${[['all','All'],['win','Winning'],['loss','Losing'],['TP','Take profit hit'],['SL','Stop loss hit'],['Manual','Closed manually']].map(([k,t])=>`<option value="${k}"${f.res===k?' selected':''}>${t}</option>`).join('')}</select></div>
  <div class="field"><label for="hp">Period</label><select id="hp" data-h="period">${PERIODS.map(([k,t])=>`<option value="${k}"${f.period===k?' selected':''}>${t}</option>`).join('')}</select></div></div>
  <div class="ch"><span class="small muted">${T.length} trades · net <b class="${st.net>=0?'pos':'neg'}">${money(st.net,1)}</b> · win rate ${T.length?pct(st.wr):'—'}</span><span class="sp"></span><button class="btn sm" data-act="csv" data-what="history">${icon('copy')}Copy as CSV</button></div>
  ${T.length?`<div class="scroll"><table class="stack"><thead>${tradeHead(1)}</thead><tbody>${tradeRows(T.slice(0,f.n),1)}</tbody></table></div>${T.length>f.n?`<p style="text-align:center"><button class="btn" data-act="more">Show more (${T.length-f.n} left)</button></p>`:''}`:`<div class="empty"><span class="ei">${icon('history')}</span><h3>No trades match</h3><p>Try a wider period or clear the search.</p></div>`}
  <p class="small muted">Tap any trade to review it. Commission is $0 on this demo Standard account; swap applies to trades held past the daily rollover.</p></section>`;
}

const num=(k,l,v,step,suf,min,max)=>`<div class="field"><label for="f-${k}">${l}${suf?' ('+suf+')':''}</label><input id="f-${k}" type="number" inputmode="decimal" step="${step}" min="${min??0}"${max!=null?` max="${max}"`:''} value="${esc(v)}" data-bind="${k}"></div>`;
function pgStrategy(){
  const s=S.d.strategy;
  return topbar('Strategy','The documented rules the TEMPOFX bot will follow. Nothing changes without testing and your approval.')+`<div class="grid">
  <section class="card s7"><div class="ch"><h2>MTF strategy v1 · ${esc(s.symbol)}</h2><span class="sp"></span><span class="chip">Used by the bot</span></div>
  <div class="rule"><b>1 · H1 decides the direction</b><p>Buy only when the last closed H1 candle is above the ${s.maType==='SMA'?'simple':'exponential'} MA ${s.ma} and MA ${s.ma} is rising with higher highs and higher lows. Sell only in the mirror case. If H1 structure is unclear, no trade.</p></div>
  <div class="rule"><b>2 · M15 confirms the pullback</b><p>Wait for price to pull back to the M15 MA ${s.ma} while structure holds. For buys RSI ${s.rsi} dips to ${s.rsiLow}–50 and turns up; for sells it rises to 50–${s.rsiHigh} and turns down.</p></div>
  <div class="rule"><b>3 · M5 times the entry</b><p>Enter only after a closed M5 candle breaks the last swing in the trend direction, spread is at or below ${S.d.risk.maxSpread} pips and the session window is open.</p></div>
  <div class="rule"><b>4 · Stop loss and take profit</b><p>Stop loss beyond the M15 pullback swing, at least ${s.atrMult} × ATR ${s.atr}. Take profit at ${s.rr} × the stop distance (1:${s.rr}).</p></div>
  <div class="rule"><b>5 · Position size</b><p>Lot = (equity × ${S.d.risk.riskPct}%) ÷ (stop distance in pips × pip value). Rounded down to the broker's lot step. If even the minimum lot risks more than ${S.d.risk.riskPct}%, the trade is skipped and the reason is logged.</p></div>
  <div class="rule"><b>6 · Every decision is recorded</b><p>Taken and rejected setups are logged with the reason, so results can be measured per setup and repeated mistakes found.</p></div></section>
  <section class="card s5"><div class="ch"><h2>Configuration</h2></div><div class="form">
  <div class="field full"><label for="f-strategy.symbol">Instrument</label><select id="f-strategy.symbol" data-bind="strategy.symbol"><option${s.symbol==='EURUSD'?' selected':''}>EURUSD</option></select></div>
  <div class="field"><label for="f-strategy.maType">Moving average type</label><select id="f-strategy.maType" data-bind="strategy.maType"><option value="EMA"${s.maType!=='SMA'?' selected':''}>Exponential (EMA)</option><option value="SMA"${s.maType==='SMA'?' selected':''}>Simple (SMA)</option></select></div>${num('strategy.ma','Moving average',s.ma,1,'period',5,400)}${num('strategy.rsi','RSI',s.rsi,1,'period',2,50)}${num('strategy.atr','ATR',s.atr,1,'period',2,50)}${num('strategy.atrMult','Stop = ATR ×',s.atrMult,0.1,'',0.5,5)}${num('strategy.rr','Reward ratio 1:',s.rr,0.1,'',1,5)}${num('strategy.rsiLow','RSI pullback low',s.rsiLow,1,'',10,50)}</div>
  <div class="tog"><span><b>Closed candles only</b><br><span class="small muted">Required by your rules</span></span><input type="checkbox" class="sw" checked disabled aria-label="Closed candles only"></div>
  <p class="small muted">Changes here are a <b>draft</b>. The bot keeps using its approved version${S.eng?' ('+S.eng.engine.params_version+')':''} until you run a backtest of the draft on the Backtesting page and approve it. Risk limits on the Risk page apply to the bot straight away.</p><a class="btn sm" href="#backtesting">${icon('perf')}Test this draft</a></section></div>`;
}

function pgRisk(){
  const R=S.d.risk,A=account();
  return topbar('Risk management','Limits the bot must respect, and a calculator for sizing any trade.')+`<div class="grid">
  <section class="card s6"><div class="ch"><h2>Position size calculator</h2></div><div class="form" id="calc">
  <div class="field"><label for="c-eq">Account equity (${esc(CUR.trim())})</label><input id="c-eq" type="number" inputmode="decimal" step="0.01" value="${hasData()?A.eq.toFixed(2):''}" placeholder="e.g. 1000"></div>
  <div class="field"><label for="c-risk">Risk per trade (%)</label><input id="c-risk" type="number" inputmode="decimal" step="0.1" value="${R.riskPct}"></div>
  <div class="field"><label for="c-dir">Direction</label><select id="c-dir"><option>BUY</option><option>SELL</option></select></div>
  <div class="field"><label for="c-rr">Reward ratio 1:</label><input id="c-rr" type="number" inputmode="decimal" step="0.1" value="${S.d.strategy.rr}"></div>
  <div class="field"><label for="c-en">Entry price</label><input id="c-en" type="number" inputmode="decimal" step="0.00001" value="${(D.positions[0]&&D.positions[0].symbol&&/EURUSD/.test(D.positions[0].symbol)?+D.positions[0].price_current:DEMO.pos.cur).toFixed(5)}"></div>
  <div class="field"><label for="c-sl">Stop-loss price</label><input id="c-sl" type="number" inputmode="decimal" step="0.00001" value="${((D.positions[0]&&/EURUSD/.test(D.positions[0].symbol)?+D.positions[0].price_current:DEMO.pos.cur)-0.0012).toFixed(5)}"></div></div>
  <div id="cout" style="margin-top:14px"></div><p class="small muted">EURUSD: 1 pip = 0.0001, worth $10 per 1.00 lot. Minimum lot 0.01, step 0.01. Lots are always rounded down.</p></section>
  <section class="card s6"><div class="ch"><h2>Risk limits</h2><span class="sp"></span><span class="chip">Saved to your account</span></div><div class="form">
  ${num('risk.riskPct','Max risk per trade',R.riskPct,0.1,'%',0.1,0.5)}${num('risk.maxDaily','Max daily loss',R.maxDaily,0.5,'%',0.5,10)}${num('risk.maxDD','Max drawdown',R.maxDD,0.5,'%',1,30)}${num('risk.maxSpread','Max spread',R.maxSpread,0.1,'pips',0.1,5)}
  <div class="field"><label for="f-risk.sessStart">Strategy v1 only · session starts</label><input id="f-risk.sessStart" type="time" value="${esc(R.sessStart)}" data-bind="risk.sessStart"></div><div class="field"><label for="f-risk.sessEnd">Strategy v1 only · session ends</label><input id="f-risk.sessEnd" type="time" value="${esc(R.sessEnd)}" data-bind="risk.sessEnd"></div></div>
  <p class="small muted" style="margin-top:-4px">These hours belong to Strategy v1 and were part of its tested rules, so they stay with v1. Strategy MTF v2 trades the full 24/5 Forex week and uses the Asian, London and New York sessions instead (see <a href="#news">News → Market hours</a>).</p>
  <div class="tog"><span><b>One position per symbol</b><br><span class="small muted">Per strategy instance</span></span><input type="checkbox" class="sw" data-bind="risk.onePerSymbol"${R.onePerSymbol?' checked':''} aria-label="One position per symbol"></div>
  <p class="small muted">Risk per trade is capped at 0.5% as you set. When the daily loss or drawdown limit is hit, the bot stops opening trades until you resume it.</p></section>
  ${perSymCard()}</div>`;
}
// Limits per instrument: can only make the main limits stricter for one instrument (the bot uses the smaller value).
function perSymCard(){const P=(S.d.risk&&S.d.risk.perSymbol)||{},rows=Object.entries(P);
  return `<section class="card s12"><div class="ch"><h2>${icon('risk')}Limits per instrument</h2><span class="sp"></span><span class="chip mut">${rows.length} set</span></div>
  <p class="small" style="margin-top:0">Make one instrument safer than the rest: a lower risk per trade or a tighter spread limit. These can only be <b>stricter</b> than your main limits above — the bot always uses the smaller value.</p>
  ${rows.length?`<div class="scroll"><table class="stack"><thead><tr><th>Instrument</th><th class="r">Risk per trade</th><th class="r">Max spread</th><th></th></tr></thead><tbody>${rows.map(([k,v])=>`<tr><td><b>${esc(k)}</b></td><td class="r">${v.riskPct!=null?v.riskPct+'%':'main limit'}</td><td class="r">${v.maxSpread!=null?v.maxSpread+' pips':'main limit'}</td><td><button class="btn sm" data-act="psdel" data-k="${esc(k)}">Remove</button></td></tr>`).join('')}</tbody></table></div>`:'<p class="small muted">None yet: every instrument uses your main limits.</p>'}
  <div class="tools" style="margin-top:10px;flex-wrap:wrap"><input class="inp" id="ps_sym" placeholder="Instrument, e.g. EURUSD" style="max-width:170px"><input class="inp" id="ps_risk" placeholder="Risk % (max 0.5)" inputmode="decimal" style="max-width:150px"><input class="inp" id="ps_spr" placeholder="Max spread (pips)" inputmode="decimal" style="max-width:160px"><button class="btn" data-act="psadd">Save limit</button></div>
  <p class="small muted" style="margin-bottom:0">A limit on the bot's own instrument changes the conditions of its forward test (lower risk only); the safety checks list it.</p></section>`}
function calc(){const o=$('#cout');if(!o)return;const g=id=>parseFloat($('#'+id).value);const eq=g('c-eq'),rk=g('c-risk'),en=g('c-en'),sl=g('c-sl'),rr=g('c-rr'),dir=$('#c-dir').value;
  if(!(eq>0&&rk>0&&en>0&&sl>0&&rr>0)){o.innerHTML='<p class="muted small">Fill in every box to see the size.</p>';return}
  const s=dir==='BUY'?1:-1,pips=(en-sl)*s*1e4;if(pips<=0){o.innerHTML=`<div class="demo" style="margin:0">${icon('alert')} For a ${dir}, the stop loss must be ${dir==='BUY'?'below':'above'} the entry price.</div>`;return}
  const riskAmt=eq*rk/100,raw=riskAmt/(pips*10),lot=Math.floor(raw*100+1e-9)/100,tp=en+s*pips*rr*1e-4;
  if(lot<0.01){o.innerHTML=`<div class="demo" style="margin:0;background:var(--rs);color:var(--rt)">${icon('x')} Skip this trade: the smallest lot (0.01) would risk ${money(pips*0.1)}, more than your ${money(riskAmt)} limit.</div>`;return}
  o.innerHTML=`<div class="kvlist"><div><span>Stop distance</span><b>${pips.toFixed(1)} pips</b></div><div><span>Money at risk (limit)</span><b>${money(riskAmt)}</b></div><div><span>Lot size</span><b class="pos" style="font-size:20px">${lot.toFixed(2)}</b></div><div><span>Actual risk at that lot</span><b class="neg">${money(lot*pips*10)}</b></div><div><span>Take profit at 1:${rr}</span><b>${tp.toFixed(5)}</b></div><div><span>Profit if TP is hit</span><b class="pos">${money(lot*pips*rr*10,1)}</b></div></div>`}

function pgWallet(){
  const h=topbar('Wallet','Your account funding, kept separate from trading results.');
  const go=`<div class="tools"><a class="btn pri" href="https://my.exness.com/" target="_blank" rel="noopener">${icon('ext')}Deposit on Exness</a><a class="btn" href="https://my.exness.com/" target="_blank" rel="noopener">${icon('ext')}Withdraw on Exness</a></div>`;
  const note=`<p class="small muted" style="margin:12px 0 0">TEMPOFX never holds your money and never asks for bank, card or Exness passwords. Deposits and withdrawals are made only in your official Exness Personal Area. Records that can't be confirmed through an authorised connection are marked unverified.</p>`;
  if(!hasData())return h+`<section class="card"><div class="ch"><h2>Funding</h2></div>${go}${note}</section>`+'<div style="height:16px"></div>'+emptyConnect('Funding history appears once your account is connected.');
  const dep=sum(D.flows.filter(f=>f.amt>0),f=>f.amt),wd=sum(D.flows.filter(f=>f.amt<0),f=>f.amt),st=stats(D.trades),A=account();
  return h+`<div class="kpis">${kpi('down','Money deposited',money(dep))}${kpi('up','Money withdrawn',money(-wd))}${kpi('up','Trading profit',money(st.profit))}${kpi('down','Trading loss',money(st.loss),'',true)}${kpi('wallet','Current equity',money(A.eq))}</div>
  <div class="grid"><section class="card s8"><div class="ch"><h2>Funding history</h2></div><div class="scroll"><table class="stack"><thead><tr><th>Date</th><th>Type</th><th>Reference</th><th>Method</th><th class="r">Amount</th><th>Status</th></tr></thead><tbody>${D.flows.slice().reverse().map(f=>`<tr><td>${fdt(f.t)}</td><td>${f.type}</td><td>${esc(f.ref)}</td><td>${esc(f.method)}</td><td class="r ${f.amt>0?'pos':''}"><b>${money(f.amt,1)}</b></td><td>${f.verified?'<span class="chip">Verified · MT5 history</span>':'<span class="chip amb">Unverified · demo</span>'}</td></tr>`).join('')}</tbody></table></div>
  <p class="small muted">Check: ${money(dep)} deposited ${money(wd)} withdrawn ${st.net>=0?'+':'−'} ${money(Math.abs(st.net))} net trading ${A.fl>=0?'+':'−'} ${money(Math.abs(A.fl))} floating = ${money(A.eq)} equity.</p></section>
  <section class="card s4"><div class="ch"><h2>Add or take out money</h2></div>${go}${note}</section></div>`;
}

const loadingCard=t=>`<div class="card empty"><span class="ei">${icon('clock')}</span><p>${t||'Loading…'}</p></div>`;
const statusLabel=s=>({pending_bridge:'Waiting for bridge',connected:'Connected',error:'Connection error',revoked:'Revoked'}[s]||'Pending');
function pgAccounts(){
  const a=ACC(),h=health(),head=topbar('Connected accounts','Your MT5 accounts (demo and real), linked by the read-only TEMPOFX Bridge. No passwords, ever.');
  const how=`<section class="card s5"><div class="ch"><h2>How the bridge works</h2></div><ul class="list small"><li><span class="ok">${icon('check')}</span>A small Expert Advisor runs inside MT5 on your Windows computer or VPS.</li><li><span class="ok">${icon('check')}</span>It only reads balance, equity, open positions and trade history, and sends them here over HTTPS.</li><li><span class="ok">${icon('check')}</span>It never opens, changes or closes trades, and never sees your password.</li><li><span class="ok">${icon('check')}</span>It proves who it is with a bridge key that you can replace or revoke any time.</li><li><span class="ok">${icon('check')}</span>TEMPOFX checks the account number, server and Demo/Real type before accepting any data.</li></ul><p class="small muted" style="margin:12px 0 0">Exness has no public API for trading accounts, so this uses MT5's own supported route. MT5 must stay open for figures to stay live.</p></section>`;
  const form=`<form id="acctForm" class="form"><div class="field"><label for="a-type">Account type</label><select id="a-type"><option value="Demo">DEMO (practice money)</option><option value="Real">REAL (your own money)</option></select></div>
  <div class="field"><label for="a-broker">Broker</label><input id="a-broker" value="Exness" maxlength="40" autocomplete="off" list="a-brokers"><datalist id="a-brokers"><option value="Exness"></datalist></div>
  <div class="field"><label for="a-login">MT5 account number</label><input id="a-login" inputmode="numeric" required placeholder="e.g. 12345678" autocomplete="off"></div>
  <div class="field"><label for="a-server">Server name</label><input id="a-server" required placeholder="e.g. Exness-MT5Real8" autocomplete="off" autocapitalize="off"></div>
  <div class="field"><label for="a-cur">Account currency</label><select id="a-cur">${['USD','USC','EUR','GBP'].map(x=>`<option>${x}</option>`).join('')}</select></div>
  <div class="full"><button class="btn pri" type="submit">${icon('plug')}Save account</button></div></form>
  <p class="small muted">Only the account number, server and broker. Find them in MT5: File → Login to Trade Account, or at the top of the Navigator panel. <b>Never enter a password here.</b> Any broker that offers MetaTrader 5 works the same way (Exness is tested).</p>
  <p class="small muted"><b>REAL accounts:</b> you see your genuine balance, equity, margin, open positions, pending orders and history, plus TEMPOFX strategy signals. The bot trades a real account only after you finish the live steps on the Bot page and type START LIVE. You can pause, stop or withdraw at any time.</p>`;
  if(!a)return head+`<div class="grid"><section class="card s7"><div class="ch"><h2>Step 1 · Save your MT5 account</h2></div>
  ${form}</section>${how}</div>`;
  const k=a.key,url=location.origin,live=h.k==='live';
  const step=(n,done,title,body)=>`<li class="${done?'done':''}"><div><b>${title}</b>${body}</div></li>`;
  return head+`<div class="grid">
  <section class="card s5"><div class="ch"><h2>Status</h2><span class="sp"></span><span class="chip ${live?'':h.k==='error'?'neg':h.k==='none'?'mut':'amb'}"><span class="dot ${h.dot}" style="width:8px;height:8px"></span>${esc({live:'Live',delayed:'Delayed',offline:'MT5 offline',error:'Problem',waiting:'Not connected yet'}[h.k]||'—')}</span></div>
  ${h.k==='error'?`<div class="demo err" style="margin-bottom:12px"><span>${icon('alert')}</span><span>${esc(h.t)}</span></div>`:''}
  <div class="kvlist"><div><span>Broker</span><b>${esc(a.broker)}</b></div><div><span>Platform</span><b>MetaTrader 5</b></div><div><span>Account number</span><b>${esc(a.login)}</b></div><div><span>Server</span><b>${esc(a.server)}</b></div><div><span>Account type</span><b>${esc(a.account_type)}</b></div><div><span>Currency</span><b>${esc(D.real?D.snap.currency:a.currency)}</b></div>${D.real&&D.snap.leverage?`<div><span>Leverage</span><b>1:${esc(D.snap.leverage)}</b></div>`:''}<div><span>Ownership verified</span><b class="${a.ownership_verified?'pos':''}">${a.ownership_verified?'Yes — MT5 confirmed this account':'Not yet'}</b></div><div><span>Connection health</span><b>${esc(h.short)}</b></div><div><span>Last successful sync</span><b>${a.last_sync_at?fdt(new Date(a.last_sync_at)):'Never'}</b></div><div><span>Updates received</span><b>${esc(a.sync_count||0)}</b></div>${a.bridge_version?`<div><span>Bridge version</span><b>${esc(a.bridge_version)}</b></div>`:''}</div>
  <div class="tools" style="margin-top:14px">${k?'<button class="btn" data-act="rvkey">Revoke key</button>':''}<button class="btn dan" data-act="disconnect">${icon('x')}Disconnect account</button></div></section>
  <section class="card s7"><div class="ch"><h2>${live?'Connected — nothing more to do':'Connect MT5 in 6 steps'}</h2></div>${live?`<p>MT5 is sending updates. Keep MT5 open on your computer with the TEMPOFX Bridge on a chart, and your figures stay live.</p><details><summary class="small" style="cursor:pointer;font-weight:700">Show the setup steps again</summary>`:'<p class="small muted" style="margin-top:0">Do these on your Windows laptop, with MT5 logged into account #'+esc(a.login)+'.</p>'}
  <ol class="steps">
  ${step(1,!!k,'Create your bridge key',k?`<p>Key ending ••••${esc(k.hint)} made ${fd(new Date(k.created_at))}${k.last_used_at?' · last used '+ago((Date.now()-new Date(k.last_used_at))/1000):' · not used yet'}.</p><button class="btn sm" data-act="mkkey" style="margin-top:6px">Create a new key</button>`:`<p>A private key that lets the bridge send data to this account only.</p><button class="btn pri sm" data-act="mkkey" style="margin-top:6px">${icon('lock')}Create bridge key</button>`)}
  ${step(2,false,'Download the TEMPOFX Bridge',`<p>One small file for MT5.</p><a class="btn sm" href="/downloads/TEMPOFX_Bridge.mq5" download style="margin-top:6px">${icon('ext')}Download TEMPOFX_Bridge.mq5</a>`)}
  ${step(3,false,'Put it into MT5',`<p>In MT5: <b>File → Open Data Folder</b> → open <b>MQL5</b> → <b>Experts</b> → paste the file there. Then press <b>F4</b> to open MetaEditor, find <b>TEMPOFX_Bridge</b> under Experts on the left, double-click it and press <b>F7</b> (Compile). It should say <b>0 errors</b>. Close MetaEditor.</p>`)}
  ${step(4,false,'Allow the connection',`<p>In MT5: <b>Tools → Options → Expert Advisors</b> → tick <b>Allow WebRequest for listed URL</b> → add this address → OK.</p><div class="tools" style="margin-top:6px"><code class="code" style="font-size:14px;padding:8px 12px;letter-spacing:0">${esc(url)}</code><button class="btn sm" data-act="copy" data-v="${esc(url)}" data-l="Address copied">${icon('copy')}Copy</button></div><p>You do not need to turn on Algo Trading — the bridge never trades.</p>`)}
  ${step(5,false,'Start the bridge',`<p>Open any chart (for example EURUSD). In the <b>Navigator</b> panel, under <b>Expert Advisors</b> (right-click → Refresh if you don't see it), drag <b>TEMPOFX_Bridge</b> onto the chart. In the <b>Inputs</b> tab, paste your bridge key into <b>TEMPOFX bridge key</b> → OK.</p>`)}
  ${step(6,live,'Check it worked',`<p>The chart's top-left corner shows <b>Connected</b>, and this page turns green within a minute. Leave MT5 open to keep syncing.</p>`)}
  </ol>${live?'</details>':''}</section>
  <section class="card s12"><div class="ch"><h2>Your accounts</h2><span class="sp"></span><span class="chip mut">${(S.accounts||[]).length} of 5</span></div>
  <div class="scroll"><table class="stack"><thead><tr><th>Type</th><th>Broker</th><th>Account</th><th>Server</th><th>Status</th><th></th></tr></thead><tbody>${(S.accounts||[]).map(x=>`<tr><td><span class="chip ${x.account_type==='Real'?'neg':'amb'}">${accTag(x)}</span></td><td>${esc(brk(x))} MT5</td><td>#${esc(x.login)}</td><td>${esc(x.server)}</td><td>${esc(statusLabel(x.status))}${x.ownership_verified?' · verified':''}</td><td>${x.id===a.id?'<b>Selected</b>':`<button class="btn sm" data-act="selacc" data-id="${esc(x.id)}">Select</button>`}</td></tr>`).join('')}</tbody></table></div>
  ${(S.accounts||[]).length<5?`<details style="margin-top:12px"><summary class="small" style="cursor:pointer;font-weight:700">${icon('plug')} Add another MT5 account (demo or real)</summary><div style="margin-top:12px">${form}</div></details>`:''}</section>
  <section class="card s12"><div class="ch"><h2>Connection history</h2></div>${(S.syncEvents||[]).length?`<ul class="list small">${S.syncEvents.map(e=>`<li><span class="${e.kind==='error'?'you':e.kind.startsWith('key')?'wait':'ok'}">${icon(e.kind==='error'?'alert':e.kind.startsWith('key')?'lock':'check')}</span><span>${fdt(new Date(e.created_at))} · ${esc(e.message||e.kind)}</span></li>`).join('')}</ul>`:'<p class="muted small" style="margin:0">Nothing yet. Connections, key changes and problems will be listed here.</p>'}</section></div>`;
}
function pgReferrals(){
  const h=topbar('Referrals','Invite traders to TEMPOFX with your own link.'),R=S.refs;
  if(!R)return h+loadingCard('Loading your referrals…');
  const link=location.origin+'/?ref='+R.code;
  return h+`<div class="grid">
  <section class="card s6"><div class="ch"><h2>Your referral link</h2></div><div class="code">${esc(R.code)}</div>
  <div class="field" style="margin-top:14px"><label for="reflink">Link</label><input id="reflink" readonly value="${esc(link)}"></div>
  <div class="tools" style="margin-top:12px"><button class="btn pri" data-act="copy" data-v="${esc(link)}" data-l="Link copied">${icon('copy')}Copy link</button>${navigator.share?`<button class="btn" data-act="share" data-v="${esc(link)}">${icon('share')}Share link</button>`:''}<button class="btn" data-act="copy" data-v="${esc(R.code)}" data-l="Code copied">Copy code</button></div></section>
  <section class="card s6"><div class="ch"><h2>Summary</h2></div><div class="kvlist"><div><span>Total referrals</span><b>${R.total}</b></div><div><span>Registered</span><b>${R.total}</b></div><div><span>Verified</span><b>${R.verified}</b></div></div><p class="small muted">Share your link with traders you know. TEMPOFX records who joined with your code; it does not pay commission.</p></section>
  <section class="card s6"><div class="ch"><h2>Referral history</h2></div>${R.history.length?`<div class="scroll"><table class="stack"><thead><tr><th>Joined</th><th>Name</th><th>Status</th></tr></thead><tbody>${R.history.map(x=>`<tr><td>${fd(new Date(x.joined))}</td><td>${esc(x.name)}</td><td><span class="chip ${x.verified?'':'mut'}">${x.verified?'Verified':'Registered'}</span></td></tr>`).join('')}</tbody></table></div>`:`<div class="empty"><span class="ei">${icon('ref')}</span><p>No referrals yet. People who sign up with your link will appear here.</p></div>`}</section>
  <section class="card s6"><div class="ch"><h2>Terms</h2></div><ul class="list small"><li>• Each user gets one unique code. Self-referrals don't count.</li><li>• A referral is verified once the new user has connected a trading account.</li><li>• TEMPOFX does not pay referral commission and never shows estimated earnings.</li></ul></section></div>`;
}

function pgProfile(){
  const u=S.user,n=S.d.notif,m=applyTheme();
  return topbar('Profile & preferences','Your private TEMPOFX account.')+`<div class="grid">
  <section class="card s6"><div class="ch"><h2>Personal profile</h2></div>
  <div class="pid"><span class="av xl">${avatar()}</span><div class="pidt"><div class="pidn">${nameTag({...u,display_name:displayName()})}</div><span class="chip${u.verified?'':' mut'}">${esc(u.badge||'Member')}</span>
  <div class="tools" style="margin-top:10px"><button class="btn sm pri" data-act="pickphoto">${icon('user')}${goodPhoto(u.photo)?'Change photo':'Add photo'}</button>${goodPhoto(u.photo)?'<button class="btn sm" data-act="rmphoto">Remove</button>':''}</div>
  <p class="small muted" style="margin:6px 0 0">JPG, PNG or WebP, up to 10 MB. Shown to signed-in TEMPOFX members. Hidden details such as location are removed.</p></div></div>
  <form id="profForm" class="form"><div class="field"><label for="p-name">Display name</label><input id="p-name" value="${esc(u.display_name)}" maxlength="40" required></div>
  <div class="field"><label for="p-user">Username</label><input id="p-user" value="${esc(u.username||'')}" placeholder="e.g. tempofx" maxlength="24" autocapitalize="off" autocomplete="off"></div>
  <div class="field full"><label for="p-email">Email</label><input id="p-email" type="email" value="${esc(u.email)}" readonly></div>
  <div class="full"><button class="btn pri" type="submit">Save profile</button></div></form></section>
  <section class="card s6"><div class="ch"><h2>Appearance</h2></div><div class="tog"><span><b>Dark mode</b><br><span class="small muted">Saved to your account, so it follows you to every device</span></span><input type="checkbox" class="sw" data-act="themesw"${m==='dark'?' checked':''} aria-label="Dark mode"></div>
  <div class="tog"><span><b>Show example figures</b><br><span class="small muted">Sample figures, only while no MT5 account is syncing</span></span><input type="checkbox" class="sw" data-bind="sample"${S.d.sample?' checked':''} aria-label="Show example figures"></div>
  ${S.install?`<div class="tog"><span><b>Install the app</b><br><span class="small muted">Adds TEMPOFX to your home screen</span></span><button class="btn sm pri" data-act="install">Install</button></div>`:''}
  <div class="ch" style="margin-top:18px"><h2>Security</h2></div>
  <form id="pwForm" class="form"><div class="field"><label for="pw-cur">Current password</label><input id="pw-cur" type="password" autocomplete="current-password" required></div><div class="field"><label for="pw-new">New password</label><input id="pw-new" type="password" autocomplete="new-password" minlength="8" required></div><div class="full tools"><button class="btn" type="submit">${icon('lock')}Change password</button><button class="btn dan" type="button" data-act="logout">Sign out</button></div></form>
  <p class="small muted">Changing your password signs you out on every other device. Never reuse your Exness password here.</p></section>
  ${notifPrefs()}
  <section class="card s6"><div class="ch"><h2>Activity history</h2></div>${S.activity.length?`<ul class="list">${S.activity.slice(0,20).map(a=>`<li><span class="muted small" style="width:110px;flex:none">${fdt(new Date(a.created_at))}</span>${esc(a.action)}</li>`).join('')}</ul>`:`<div class="empty"><p>Your sign-ins and changes will be listed here.</p></div>`}</section></div>`;
}

function pgAdmin(){
  const h=topbar('Admin command centre','Your controls for the whole platform. Only you can see this page.');
  if(!S.owner)return h+`<div class="card empty"><span class="ei">${icon('lock')}</span><h3>Founder only</h3><p>Only the TEMPOFX founder can open the admin command centre.</p></div>`;
  const A=S.admin;if(!A)return h+loadingCard('Loading admin data…');
  const sys=[['Interface','Live',1],['Sign-in and sessions','Live',1],['Database (Neon PostgreSQL)',A.db?'Healthy':'Problem',A.db],['MT5 bridge',A.syncing?A.syncing+' syncing now':'Ready, none syncing',1],['Email alerts',A.caps&&A.caps.email?'On':'Needs email service setup',A.caps&&A.caps.email],['Phone notifications',A.caps&&A.caps.push?'On':'Off',A.caps&&A.caps.push],...(A.jobs||[]).map(j=>['Background job: '+j.name,j.last_error?'Problem: '+j.last_error:j.last_ok_at?'OK · '+ago((Date.now()-new Date(j.last_ok_at))/1000):'Not run yet',!j.last_error&&!!j.last_ok_at]),['Bot engine',A.bots_running?A.bots_running+' running':'Ready, none running',1],['Live trading (real money)',A.caps&&A.caps.live?'Open · '+(A.live_accounts||0)+' member account(s) authorised':'Locked',1],['Online payments',A.caps&&A.caps.payments?'On (Paystack)':'Off · members pay you directly (MoMo)',1]];
  return h+`<div class="kpis">${kpi('user','Registered users',String(A.users))}${kpi('live','Active users',String(A.active7d),'<span class="chip mut">Last 7 days</span>')}${kpi('acct','Connected accounts',String(A.accounts),'<span class="chip mut">'+A.syncing+' syncing now</span>')}${kpi('bot','Bots running',String(A.bots_running||0),'<span class="chip mut">'+(A.real_accounts||0)+' real accounts</span>')}${kpi('risk','Server errors',String(A.errors.length),'<span class="chip mut">Last 20</span>',A.errors.length>0)}</div>
  <section class="card s12 ctl"><div class="ch"><h2>Control centre</h2><span class="sp"></span><span class="chip ${A.caps&&A.caps.live?'':'mut'}">Live trading ${A.caps&&A.caps.live?'open':'locked'}</span><span class="chip ${A.caps&&A.caps.payments?'':'mut'}">Online payments ${A.caps&&A.caps.payments?'on':'off'}</span></div>
   <div class="ctlgrid">${[
     ['#subscription','wallet','Members and plans',`${A.active_plans||0} active plan(s) · give a plan after a MoMo payment`],
     ['#community','people','Community moderation',A.reported_posts?`${A.reported_posts} reported post(s) to review`:`${A.posts7d||0} post(s) this week · nothing reported`],
     ['#bot','bot','Bot and strategy',`${A.bots_running||0} bot(s) running · approve strategy versions in Backtesting`],
     ['#backtesting','perf','Backtests and instruments','Approve new rules and switch instruments on or off'],
     ['#signals','live','Signal Centre','Your bot\'s signals and trading mode'],
     ['#build-status','status','Platform status','What works, what is off, and what needs you'],
   ].map(([h,ic,t,d])=>`<a class="ctlitem${h==='#community'&&A.reported_posts?' warn':''}" href="${h}"><span class="kic">${icon(ic)}</span><span><b>${t}</b><small>${esc(d)}</small></span></a>`).join('')}</div></section>
  <div class="grid"><section class="card s8"><div class="ch"><h2>User management</h2><span class="sp"></span><span class="small muted">${A.list.length} most recent</span></div><div class="scroll"><table class="stack"><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Joined</th><th>Last seen</th><th>Status</th><th></th></tr></thead><tbody>${A.list.map(u=>`<tr><td><span class="who"><span class="av sm">${avatarOf(u)}</span>${nameTag(u)}</span></td><td>${esc(u.email)}</td><td>${esc(u.badge||u.role)}</td><td>${fd(new Date(u.created_at))}</td><td>${u.last_seen_at?fdt(new Date(u.last_seen_at)):'—'}</td><td><span class="chip ${u.status==='active'?'':'neg'}">${esc(u.status)}</span></td><td>${u.id===S.user.id||u.role==='founder'?'':`<button class="btn sm" data-act="ustatus" data-id="${esc(u.id)}" data-s="${u.status==='active'?'suspended':'active'}">${u.status==='active'?'Suspend':'Reactivate'}</button>`}${S.user.role==='founder'&&!['founder','admin'].includes(u.role)?` <button class="btn sm" data-act="uverify" data-id="${esc(u.id)}" data-v="${u.verified?'0':'1'}">${u.verified?'Remove verification':'Verify'}</button>`:''}</td></tr>`).join('')}</tbody></table></div><p class="small muted">Admins see names and emails only — never another member's trades, reports, insights, alerts or account numbers.</p></section>
  <section class="card s4"><div class="ch"><h2>System health</h2></div><div class="kvlist">${sys.map(([a,b,ok])=>`<div><span>${a}</span><b class="${ok?'pos':'muted'}">${b}</b></div>`).join('')}</div></section>
  <section class="card s6"><div class="ch"><h2>Audit log</h2></div>${A.activity.length?`<ul class="list small">${A.activity.map(a=>`<li><span class="ok">${icon('check')}</span><span>${fdt(new Date(a.created_at))} · <b>${esc(a.email||'')}</b> · ${esc(a.action)}</span></li>`).join('')}</ul>`:'<p class="muted small">No activity yet.</p>'}</section>
  <section class="card s6"><div class="ch"><h2>Error log</h2></div>${A.errors.length?`<ul class="list small">${A.errors.map(e=>`<li><span class="you">${icon('alert')}</span><span>${fdt(new Date(e.created_at))} · ${esc(e.path||'')} · ${esc(e.message)}</span></li>`).join('')}</ul>`:'<p class="muted small">No server errors recorded.</p>'}
  <div class="ch" style="margin-top:16px"><h2>Alert delivery · last 7 days</h2></div>${(A.deliveries||[]).length?`<div class="kvlist small">${A.deliveries.map(d=>`<div><span>${esc(d.channel)} · ${esc(d.status)}</span><b>${esc(d.n)}</b></div>`).join('')}</div>`:'<p class="muted small" style="margin:0">No email or phone deliveries yet.</p>'}<p class="small muted">Counts only. Members' alerts, reports and trades stay private, even from the founder.</p>
  <div class="ch" style="margin-top:16px"><h2>Referral rules</h2></div><div class="kvlist small"><div><span>Commission</span><b>None (sharing only)</b></div><div><span>Verified when</span><b>Trading account connected</b></div></div><p class="small muted">Referrals record who invited whom. No commission is paid through TEMPOFX.</p></section></div>`;
}

function pgStatus(){
  const done=['Sign-in, private accounts and security checks (passwords scrambled, sessions protected, rate limits)',
    'MT5 connection for demo and real accounts: balance, equity, margin, positions, pending orders and history',
    'Market Watch with every instrument your broker offers, and live prices',
    'MT5-style chart: dark canvas, RSI and ATR windows, dates on the time axis, full screen on any device',
    'Signal Centre with Signals only, Manual approval and Automated modes',
    'Bot engine MTF v2: H1 → M15 → M5 rules, risk limits, pause and emergency stop',
    'Live trading for members\' own real accounts, after their disclosure and typed START LIVE',
    'Backtesting, instruments research and the prop-firm area',
    'Trading Academy: 13 modules, 54 lessons, quizzes and drawings',
    'Reports, notifications on phone, insights and the admin centre'];
  const wait=['Online payments are off: members pay you directly by MoMo',
    'Email alerts need an email service key (phone notifications already work)',
    'Strategy MTF v2.1 waits for your approval in Backtesting',
    'Pending orders show after the read-only Bridge 1.1 is installed in MT5',
    'Round-the-clock trading needs MT5 on a VPS; a laptop stops when it sleeps'];
  const you=['Approve MTF v2.1: pause the bot, Backtesting → open MTF v2.1 → type APPROVE, then resume',
    'Keep MT5 open with the Bridge, the Trader and the Chart Feed running',
    'Install TEMPOFX Bridge 1.1 (Connected accounts → download) to see pending orders',
    'Turn on phone notifications in Profile & preferences and send a test'];
  const L=(a,c,ic)=>`<ul class="list">${a.map(x=>`<li><span class="${c}">${icon(ic)}</span>${x}</li>`).join('')}</ul>`;
  return topbar('Platform status','What works now, what is switched off, and what needs you.')+`<div class="col3"><section class="card"><div class="ch"><h2>Working now</h2></div>${L(done,'ok','check')}</section><section class="card"><div class="ch"><h2>Switched off or waiting</h2></div>${L(wait,'wait','clock')}</section><section class="card"><div class="ch"><h2>Needs you</h2></div>${L(you,'you','user')}</section></div>`;
}
/* ---------- Phase 3: analytics, insights, reports, notifications ---------- */
const TZ=(()=>{try{return Intl.DateTimeFormat().resolvedOptions().timeZone||'Africa/Accra'}catch(e){return 'Africa/Accra'}})();
const srcChip=()=>D.real?'<span class="chip">Real · MT5</span>':'<span class="chip amb">DEMO data</span>';
const CHARTS={};
// Multi-line chart drawn at real pixel size; series: [{pts:[{t,v}], color, name, dash}]
function lineChart(id,series){CHARTS[id]=()=>{const s=document.getElementById(id);if(!s)return;const W=s.clientWidth,H=s.clientHeight;if(!W||!H)return;
  const all=series.flatMap(x=>x.pts);if(all.length<2){s.innerHTML=`<text x="${W/2}" y="${H/2}" text-anchor="middle" fill="var(--mut)" font-size="13">Not enough data yet</text>`;return}
  const narrow=W<520,pl=narrow?6:56,pr=12,pt=12,pb=26,x0=Math.min(...all.map(p=>p.t)),x1=Math.max(...all.map(p=>p.t),x0+1);
  let y0=Math.min(...all.map(p=>p.v)),y1=Math.max(...all.map(p=>p.v));const pd=(y1-y0)*.15||Math.max(1,Math.abs(y1)*.01);y0-=pd;y1+=pd;
  const X=t=>pl+(t-x0)/(x1-x0)*(W-pl-pr),Y=v=>pt+(1-(v-y0)/(y1-y0))*(H-pt-pb),span=x1-x0;
  const fx=t=>{const d=new Date(t);return span<2*DAY?pad(d.getHours())+':'+pad(d.getMinutes()):d.getDate()+' '+d.toLocaleString('en-GB',{month:'short'})};
  let g='';for(let i=0;i<=4;i++){const v=y0+(y1-y0)*i/4,y=Y(v);g+=`<line x1="${pl}" x2="${W-pr}" y1="${y}" y2="${y}" stroke="var(--line)"/>`+(narrow?'':`<text x="${pl-8}" y="${y+4}" text-anchor="end" font-size="11" fill="var(--mut)">${Math.round(v).toLocaleString('en-US')}</text>`)}
  const nt=narrow?3:6;let prev='';for(let i=0;i<nt;i++){const t=x0+(x1-x0)*i/(nt-1),l=fx(t);if(l===prev)continue;prev=l;g+=`<text x="${X(t)}" y="${H-6}" text-anchor="${i===0?'start':i===nt-1?'end':'middle'}" font-size="11" fill="var(--mut)">${l}</text>`}
  const lines=series.filter(x=>x.pts.length).map(x=>`<path d="${x.pts.map((p,i)=>(i?'L':'M')+X(p.t).toFixed(1)+' '+Y(p.v).toFixed(1)).join(' ')}" fill="none" stroke="${x.color}" stroke-width="${x.w||2.25}" ${x.dash?`stroke-dasharray="${x.dash}"`:''} stroke-linejoin="round"/>`).join('');
  s.innerHTML=g+lines}}
const signedBars=(rows,opts={})=>{const m=Math.max(1e-9,...rows.map(r=>Math.abs(r.v)));return rows.length?`<div class="bars">${rows.map(r=>`<div class="bar"><span title="${esc(r.title||r.l)}">${esc(r.l)}</span><span class="t"><i class="${r.v<0?'n':''}" style="${r.v<0?`right:50%;width:${Math.abs(r.v)/m*50}%`:`left:50%;width:${r.v/m*50}%`}"></i></span><b class="num ${r.v<0?'neg':'pos'}" style="text-align:right">${money(r.v,1)}${r.n!=null?`<span class="muted" style="font-weight:500"> · ${r.n}</span>`:''}</b></div>`).join('')}</div>`:`<p class="muted small" style="margin:0">${opts.empty||'No trades in this period.'}</p>`};
const pf=v=>v==null?'—':v.toFixed(2);

function pgPerformance(){
  const h=topbar('Analytics','Measured from closed trades only. Deposits and withdrawals never count as profit or loss.');
  if(!hasData())return h+emptyConnect();
  const p=S.ap||'all',from=periodStart(p),T=D.trades.filter(t=>t.close>=from),F=D.flows;
  const filt=`<div class="ch" style="margin-bottom:6px"><div class="filters" style="margin:0;flex:1">${PERIODS.map(([k,t])=>`<button class="${k===p?'on':''}" data-act="ap" data-p="${k}">${t}</button>`).join('')}</div>${srcChip()}</div>`;
  if(!T.length)return h+filt+`<div class="card empty"><span class="ei">${icon('perf')}</span><h3>No closed trades in this period</h3><p>Analytics fill in as trades close in MT5.</p></div>`;
  const a=TFXA.analyze(T,F,{tz:TZ}),s=a.summary,ev=TFXA.events(D.trades,F),ddP=TFXA.drawdown(ev,p==='all'?null:from);
  const bal=TFXA.balanceCurve(ev,p==='all'?null:from).map(x=>({t:x.t,v:x.v}));
  const eq=(D.equity||[]).filter(x=>new Date(x.t)>=from).map(x=>({t:+new Date(x.t),v:x.e}));
  lineChart('eqc',[{pts:bal,color:'var(--mut)',name:'Balance',w:1.75,dash:eq.length?'5 4':''},{pts:eq,color:'#1DBF73',name:'Equity'}]);
  const last30=a.daily.slice(-30).map(d=>({l:d.key.slice(5).split('-').reverse().join('/'),v:d.net,n:d.n,title:d.key}));
  const months=a.monthly.map(d=>{const [y,m]=d.key.split('-');return {l:new Date(+y,+m-1,1).toLocaleString('en-GB',{month:'short'})+' '+y.slice(2),v:d.net,n:d.n}});
  const maxH=Math.max(1,...a.hours);
  return h+filt+`<div class="kpis">${kpi('up','Net trading result',money(s.net,1),'<span class="chip mut">'+s.n+' trades</span>',s.net<0)}${kpi('target','Win rate',pct(s.winRate),'<span class="chip mut">'+s.wins+' won · '+s.losses+' lost</span>')}${kpi('perf','Profit factor',pf(s.pf),'<span class="chip mut">won ÷ lost</span>')}${kpi('strategy','Expectancy',money(s.expectancy,1),'<span class="chip mut">per trade</span>',s.expectancy<0)}${kpi('down','Maximum drawdown',pct(ddP.max,2),'<span class="chip mut">now '+pct(ddP.current,2)+'</span>',true)}</div>
  <div class="card strip">${[['Average win',`<span class="pos">${money(s.avgWin)}</span>`],['Average loss',`<span class="neg">${money(s.avgLoss)}</span>`],['Realised reward : risk',s.rr==null?'—':'1 : '+s.rr.toFixed(2)],['Average result',s.avgR==null?'—':s.avgR.toFixed(2)+' R'],['Longest win streak',s.winStreak],['Longest losing streak',s.lossStreak],['Trades per active day',a.frequency.perActiveDay.toFixed(1)],['Trading costs',`<span class="neg">${money(s.costs)}</span>`]].map(([x,y])=>`<div><span>${x}</span><b class="num">${y}</b></div>`).join('')}</div>
  <div class="grid">
  <section class="card s12"><div class="ch"><h2>Equity and balance</h2><span class="sp"></span><span class="small muted"><span style="color:#1DBF73">━</span> Equity${eq.length?'':' (from MT5 syncs)'} · <span>┅</span> Balance</span></div><div class="fig"><svg id="eqc" role="img" aria-label="Equity and balance over time"></svg></div><p class="small muted" style="margin:8px 0 0">${eq.length?'Equity is recorded from MT5 about every 10 minutes while the bridge runs.':D.real?'The equity line starts building from your first syncs.':'Demo shows the balance line only.'} Deposits and withdrawals move the balance but are not trading results.</p></section>
  <section class="card s6"><div class="ch"><h2>Daily results</h2><span class="sp"></span><span class="small muted">last ${last30.length} trading days · trades</span></div>${signedBars(last30)}</section>
  <section class="card s6"><div class="ch"><h2>Monthly results</h2><span class="sp"></span><span class="small muted">· trades</span></div>${signedBars(months)}</section>
  <section class="card s6"><div class="ch"><h2>By currency pair</h2></div><div class="scroll"><table class="stack"><thead><tr><th>Pair</th><th class="r">Trades</th><th class="r">Win rate</th><th class="r">Profit factor</th><th class="r">Net</th></tr></thead><tbody>${a.pairs.map(g=>`<tr><td>${esc(g.key)}</td><td class="r">${g.n}</td><td class="r">${pct(g.winRate,0)}</td><td class="r">${pf(g.pf)}</td><td class="r ${g.net>=0?'pos':'neg'}"><b>${money(g.net,1)}</b></td></tr>`).join('')}</tbody></table></div></section>
  <section class="card s6"><div class="ch"><h2>By trading session</h2><span class="sp"></span><span class="small muted">opening time, GMT · trades</span></div>${signedBars(a.sessions.filter(x=>x.n).map(x=>({l:x.name.replace(' session','').replace('London–New York overlap','Overlap'),title:x.name+' '+x.hours,v:x.net,n:x.n})))}<p class="small muted" style="margin:10px 0 0">Asian 00–07 · London 07–12 · Overlap 12–16 · New York 16–21 · Late 21–24 (GMT)</p></section>
  <section class="card s6"><div class="ch"><h2>Risk to reward</h2></div><div class="kvlist"><div><span>Target</span><b>1 : ${S.d.strategy.rr}</b></div><div><span>Realised (average win ÷ average loss)</span><b>${s.rr==null?'—':'1 : '+s.rr.toFixed(2)}</b></div><div><span>Average result in R</span><b>${s.avgR==null?'— (needs stop losses)':s.avgR.toFixed(2)+' R over '+s.rCount+' trades'}</b></div><div><span>Win rate needed to break even at 1:${S.d.strategy.rr}</span><b>${pct(100/(1+S.d.strategy.rr))}</b></div><div><span>Trades without a stop loss</span><b class="${s.noSl?'neg':''}">${s.noSl}</b></div><div><span>Best trade / worst trade</span><b><span class="pos">${money(s.best.net,1)}</span> / <span class="neg">${money(s.worst.net)}</span></b></div></div></section>
  <section class="card s6"><div class="ch"><h2>Fees and trading costs</h2></div><div class="kvlist"><div><span>Commission</span><b>${money(s.commission)}</b></div><div><span>Swap</span><b>${money(s.swap)}</b></div><div><span>Other fees</span><b>${money(s.fees)}</b></div><div><span>Total costs</span><b class="neg">${money(s.costs)}</b></div><div><span>Costs per trade</span><b>${money(s.costs/s.n)}</b></div><div><span>Costs as share of winning trades</span><b>${a.costsShare==null?'—':pct(a.costsShare)}</b></div></div><p class="small muted" style="margin:10px 0 0">Spread is already inside each trade's profit; MT5 does not report it separately.</p></section>
  <section class="card s6"><div class="ch"><h2>Trading frequency</h2></div><div class="kvlist"><div><span>Days with trades</span><b>${a.frequency.activeDays}</b></div><div><span>Trades per active day</span><b>${a.frequency.perActiveDay.toFixed(1)}</b></div><div><span>Trades per week</span><b>${a.frequency.perWeek.toFixed(1)}</b></div><div><span>Busiest day</span><b>${a.frequency.busiest?esc(a.frequency.busiest.key)+' · '+a.frequency.busiest.n+(a.frequency.busiest.n===1?' trade':' trades'):'—'}</b></div></div>
  <div class="hours" aria-label="Trades by hour of opening">${a.hours.map((n,i)=>`<span title="${pad(i)}:00 · ${n} trades"><i style="height:${n/maxH*100}%"></i></span>`).join('')}</div><div class="small muted" style="display:flex;justify-content:space-between"><span>00:00</span><span>Trades by opening hour (your time)</span><span>23:00</span></div></section>
  <section class="card s6"><div class="ch"><h2>By weekday</h2><span class="sp"></span><span class="small muted">· trades</span></div>${signedBars(a.weekdays.filter(x=>x.n).map(x=>({l:x.key,v:x.net,n:x.n})))}</section>
  </div>`;
}

function pgInsights(){
  const h=topbar('Insights','What your past trades show, in plain words. Not predictions.');
  if(!hasData())return h+emptyConnect();
  const list=TFXA.insights(D.trades,D.flows,{riskPct:S.d.risk.riskPct,maxDD:S.d.risk.maxDD,tz:TZ,positions:D.positions,money:v=>money(v,1)});
  const ic={warn:['alert','you'],good:['check','ok'],info:['bulb','wait']};
  return h+`<div class="demo" style="background:var(--soft);color:var(--ink)"><span class="tag" style="background:var(--ink)">i</span><span>Based on ${D.trades.length} closed trade${D.trades.length===1?'':'s'} ${D.real?'from your MT5 account':'of <b>DEMO</b> data'}. Insights describe the past only and never predict the market. TEMPOFX never changes your rules by itself — test any change on demo first.</span></div>
  <div class="grid">${list.map(x=>`<section class="card s6 insight ${x.level}"><div class="ch"><span class="${ic[x.level][1]}" style="display:inline-flex">${icon(ic[x.level][0])}</span><h3 style="font-size:16px">${esc(x.title)}</h3></div><p style="margin:0 0 8px">${esc(x.text)}</p><p class="small muted" style="margin:0"><b>What to review:</b> ${esc(x.review)}</p></section>`).join('')}</div>`;
}

function reportPeriods(type){
  const ev=TFXA.events(D.trades,D.flows);if(!ev.length)return[];
  const first=ev[0].t,out=[];let b=TFXA.periodBounds(type,new Date(),TZ);
  for(let i=0;i<60&&+b.end>first;i++){out.push(b);b=TFXA.periodBounds(type,new Date(+b.start-1000),TZ)}
  return out;
}
const perLabel=(type,b)=>{const s=new Date(b.start),e=new Date(+b.end-1);return type==='daily'?fd(s):type==='weekly'?`${s.getDate()} ${s.toLocaleString('en-GB',{month:'short'})} – ${fd(e)}`:s.toLocaleString('en-GB',{month:'long',year:'numeric'})};
function reportView(r,type,label,src){
  return `<section class="card s12 report"><div class="ch"><div><h2>${{daily:'Daily',weekly:'Weekly',monthly:'Monthly'}[type]} report · ${esc(label)}</h2><span class="small muted">${esc(r.account||(D.real?'Exness MT5':'Demo account'))} · times in ${esc(r.tz||TZ)}</span></div><span class="sp"></span>${src}<div class="tools noprint"><button class="btn sm" data-act="repcsv">${icon('copy')}Download CSV</button><button class="btn sm" data-act="print">${icon('reports')}Save as PDF</button></div></div>
  <div class="kpis" style="grid-template-columns:repeat(auto-fit,minmax(150px,1fr))">${[['Starting balance',money(r.startBalance)],['Ending balance',money(r.endBalance)],['Net trading result',`<span class="${r.net>=0?'pos':'neg'}">${money(r.net,1)}</span>`],['Trades',r.trades],['Win rate',r.trades?pct(r.winRate):'—']].map(([a,b])=>`<div class="card kpi"><div><div class="kl">${a}</div><div class="kv">${b}</div></div></div>`).join('')}</div>
  <div class="grid"><div class="s6"><div class="kvlist"><div><span>Winning trades</span><b>${r.wins}</b></div><div><span>Losing trades</span><b>${r.losses}</b></div><div><span>Commission</span><b>${money(r.commission)}</b></div><div><span>Swap</span><b>${money(r.swap)}</b></div><div><span>Other fees</span><b>${money(r.fees)}</b></div><div><span>Profit factor</span><b>${pf(r.profitFactor)}</b></div><div><span>Maximum drawdown</span><b>${pct(r.maxDrawdown,2)}</b></div></div></div>
  <div class="s6"><div class="kvlist"><div><span>Best trade</span><b>${r.best?`<span class="pos">${esc(r.best.symbol)} ${esc(r.best.side)} ${money(r.best.net,1)}</span>`:'—'}</b></div><div><span>Worst trade</span><b>${r.worst?`<span class="neg">${esc(r.worst.symbol)} ${esc(r.worst.side)} ${money(r.worst.net,1)}</span>`:'—'}</b></div><div><span>Deposits (not profit)</span><b>${money(r.deposits)}</b></div><div><span>Withdrawals (not loss)</span><b>${money(r.withdrawals)}</b></div><div><span>Check</span><b class="small">${money(r.startBalance)} ${r.net>=0?'+':'−'} ${money(Math.abs(r.net))} + ${money(r.deposits)} − ${money(r.withdrawals)} = ${money(r.endBalance)}</b></div></div></div>
  <div class="s12"><h3 style="margin:8px 0">Performance by instrument</h3>${r.pairs.length?`<div class="scroll"><table class="stack"><thead><tr><th>Instrument</th><th class="r">Trades</th><th class="r">Won</th><th class="r">Lost</th><th class="r">Win rate</th><th class="r">Profit factor</th><th class="r">Net</th></tr></thead><tbody>${r.pairs.map(p=>`<tr><td>${esc(p.symbol)}</td><td class="r">${p.n}</td><td class="r">${p.wins}</td><td class="r">${p.losses}</td><td class="r">${pct(p.winRate,0)}</td><td class="r">${pf(p.pf)}</td><td class="r ${p.net>=0?'pos':'neg'}"><b>${money(p.net,1)}</b></td></tr>`).join('')}</tbody></table></div>`:'<p class="muted small">No trades closed in this period.</p>'}</div></div></section>`;
}
function pgReports(){
  const h=topbar('Reports','Daily, weekly and monthly results. Download as CSV or save as PDF.');
  if(!hasData())return h+emptyConnect();
  const type=S.rep||'weekly',pers=reportPeriods(type),i=Math.min(S.repI||0,Math.max(0,pers.length-1)),b=pers[i];
  const tabs=`<div class="filters noprint" style="margin:0">${['daily','weekly','monthly'].map(k=>`<button class="${type===k?'on':''}" data-act="rep" data-k="${k}">${k[0].toUpperCase()+k.slice(1)}</button>`).join('')}</div>`;
  if(!b)return h+tabs+`<div class="card empty"><span class="ei">${icon('reports')}</span><h3>No trades yet</h3><p>Reports appear once your account has history.</p></div>`;
  const r=TFXA.report(D.trades,D.flows,b.start,b.end);r.tz=TZ;r.account=D.real?`Exness MT5 ${ACC().account_type} #${ACC().login}`:'Demo account';S.curReport={r,type,label:perLabel(type,b)};
  const R=S.d.reports||{};const sr=(S.serverReports||[]).slice(0,12);
  return h+`<div class="ch noprint">${tabs}<span class="sp"></span>${srcChip()}</div>
  <div class="grid">
  <section class="card s4 noprint"><div class="ch"><h2>Choose a period</h2></div><div class="field"><label for="repSel">${type[0].toUpperCase()+type.slice(1)} periods</label><select id="repSel" data-r="1">${pers.map((x,j)=>`<option value="${j}"${j===i?' selected':''}>${esc(perLabel(type,x))}${j===0?' (so far)':''}</option>`).join('')}</select></div>
  <div class="ch" style="margin-top:18px"><h2>Delivery</h2></div><p class="small muted" style="margin-top:0">TEMPOFX prepares each finished report automatically. Choose which ones alert you.</p>
  ${[['daily','Daily report'],['weekly','Weekly report'],['monthly','Monthly report']].map(([k,l])=>`<div class="tog"><span>${l}</span><input type="checkbox" class="sw" data-bind="reports.${k}"${R[k]===true||(R[k]==null&&k!=='daily')?' checked':''} aria-label="Alert me: ${l}"></div>`).join('')}
  <p class="small muted">Times use your phone's time zone: <b>${esc(TZ)}</b>. Email and phone alerts are set in <a href="#profile">Profile &amp; preferences</a>.</p>
  ${D.real&&sr.length?`<div class="ch" style="margin-top:18px"><h2>Delivered reports</h2></div><ul class="list small">${sr.map(x=>`<li><span class="ok">${icon('reports')}</span><span style="flex:1">${esc({daily:'Daily',weekly:'Weekly',monthly:'Monthly'}[x.period_type])} · ${fd(new Date(x.period_start))} · net ${money(+x.net,1)}</span><a href="/api/reports/${esc(x.id)}/csv" download>CSV</a></li>`).join('')}</ul>`:''}</section>
  <div class="s8">${reportView(r,type,perLabel(type,b)+(i===0?' (so far)':''),srcChip())}</div></div>
  ${D.real?'<p class="small muted noprint">Balances are rebuilt from MT5 history. Delivered reports use every MT5 deal and are exact to the cent.</p>':''}`;
}

/* ---------- notification centre ---------- */
const SEV={critical:['alert','you'],warn:['alert','wait'],good:['check','ok'],info:['bell','muted']};
function notifItem(n){const s=SEV[n.severity]||SEV.info;return `<li class="nitem${n.read_at?'':' unread'}" data-act="nread" data-id="${esc(n.id)}"><span class="${s[1]}">${icon(s[0])}</span><span style="flex:1;min-width:0"><b>${esc(n.title)}</b><br><span class="small muted">${esc(n.body||'')}</span><br><span class="small muted">${fdt(new Date(n.created_at))} · ${ago((Date.now()-new Date(n.created_at))/1000)}</span></span>${n.read_at?'':'<span class="dot on" style="margin-top:6px" title="Unread"></span>'}</li>`}
async function loadNotifs(more){try{const last=more&&S.notifs.length?S.notifs[S.notifs.length-1].id:null;const r=await api('GET','/api/notifications'+(last?'?before='+encodeURIComponent(last):''));S.notifs=more?[...S.notifs,...r.items]:r.items;S.notifMore=r.items.length===50;S.unread=r.unread;paintBadge()}catch(e){}}
function paintBadge(){document.querySelectorAll('.pip').forEach(p=>{p.textContent=S.unread>99?'99+':S.unread||'';p.hidden=!S.unread})}
async function pollUnread(){try{const r=await api('GET','/api/notifications/unread');const was=S.lastNotif;S.unread=r.unread;S.lastNotif=r.last;paintBadge();if(was!==undefined&&r.last&&r.last!==was){await loadNotifs();const n=S.notifs[0];if(n&&!n.read_at)toast(n.title);if(route()==='notifications'&&!typing())render()}}catch(e){if(e.status===401)showAuth('login')}}
function pgNotifications(){
  const h=topbar('Notifications','Alerts about your trades, risk limits, MT5 connection and reports.');
  const list=S.notifFilter==='unread'?(S.notifs||[]).filter(n=>!n.read_at):(S.notifs||[]);
  return h+`<section class="card"><div class="ch"><div class="filters" style="margin:0">${[['all','All'],['unread','Unread ('+(S.unread||0)+')']].map(([k,l])=>`<button class="${(S.notifFilter||'all')===k?'on':''}" data-act="nfilter" data-k="${k}">${l}</button>`).join('')}</div><span class="sp"></span><button class="btn sm" data-act="nreadall"${S.unread?'':' disabled'}>${icon('check')}Mark all as read</button><a class="btn sm" href="#profile">Preferences</a></div>
  ${S.notifs==null?'<p class="muted">Loading…</p>':list.length?`<ul class="list nlist">${list.map(notifItem).join('')}</ul>${S.notifMore&&S.notifFilter!=='unread'?'<p style="text-align:center"><button class="btn" data-act="nmore">Show older</button></p>':''}`:`<div class="empty"><span class="ei">${icon('bell')}</span><p>${S.notifFilter==='unread'?'All caught up.':'No notifications yet. Alerts appear here when trades open or close, limits are reached or MT5 disconnects.'}</p></div>`}</section>`;
}
function b64u(s){const p='='.repeat((4-s.length%4)%4),b=atob((s+p).replace(/-/g,'+').replace(/_/g,'/'));return Uint8Array.from(b,c=>c.charCodeAt(0))}
async function pushOn(){
  if(!S.caps.push)return toast('Phone notifications are not switched on for TEMPOFX yet.');
  if(!('serviceWorker' in navigator)||!('PushManager' in window)||!('Notification' in window))return toast('This browser cannot show notifications. On Android, use Chrome or the installed app.');
  const perm=await Notification.requestPermission();if(perm!=='granted')return toast('Notifications are blocked. Allow them for this site in your browser settings.');
  try{const reg=await navigator.serviceWorker.ready;let sub=await reg.pushManager.getSubscription();if(!sub)sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:b64u(S.caps.vapid)});
    await api('POST','/api/push/subscribe',sub.toJSON());S.d.notifPush=true;save('Turned on phone notifications');render();toast('Phone notifications are on')}catch(e){toast(e.message||'Could not turn on notifications')}
}
async function pushOff(){try{const reg=await navigator.serviceWorker.ready;const sub=await reg.pushManager.getSubscription();if(sub){await api('POST','/api/push/unsubscribe',{endpoint:sub.endpoint});await sub.unsubscribe()}}catch(e){}S.d.notifPush=false;save('Turned off phone notifications');render();toast('Phone notifications are off')}
function notifPrefs(){
  const n=S.d.notif,c=S.caps||{},pushSupported=('serviceWorker' in navigator)&&('PushManager' in window);
  const groups=[['Trades',[['open','New trade opened'],['close','Trade closed'],['sl','Stop loss reached'],['tp','Take profit reached'],['nosl','Open position without a stop loss']]],['Risk limits',[['dailyLoss','Daily loss limit reached'],['dd','Drawdown limit reached']]],['MT5 connection',[['mt5','MT5 disconnected'],['delay','Sync delayed'],['restored','Sync restored']]],['Bot',[['bot','Bot trades, orders and backtests'],['botStart','Bot started or resumed'],['botStop','Bot paused or emergency-stopped']]],['Reports',[['report','Report ready']]],['Subscription',[['subscription','Payment, renewal and expiry (when subscriptions launch)']]]];
  return `<section class="card s6"><div class="ch"><h2>Notifications</h2></div>
  <div class="tog"><span><b>In the app</b><br><span class="small muted">Always on · the bell shows unread alerts</span></span><input type="checkbox" class="sw" checked disabled aria-label="In-app notifications"></div>
  <div class="tog"><span><b>Phone notifications</b><br><span class="small muted">${!c.push?'Not switched on for TEMPOFX yet':!pushSupported?'This browser cannot show them; use Chrome or the installed app':S.d.notifPush?'On for this account':'Alerts on your phone, even when TEMPOFX is closed'}</span></span>${c.push&&pushSupported?(S.d.notifPush?'<button class="btn sm" data-act="pushoff">Turn off</button>':'<button class="btn sm pri" data-act="pushon">Turn on</button>'):'<span class="chip mut">Unavailable</span>'}</div>
  <div class="tog"><span><b>Email</b><br><span class="small muted">${c.email?'Sent to '+esc(S.user.email):'Needs the email service to be set up by the founder'}</span></span><input type="checkbox" class="sw" data-bind="notifEmail"${S.d.notifEmail?' checked':''}${c.email?'':' disabled'} aria-label="Email notifications"></div>
  <div style="margin:10px 0 4px"><button class="btn sm" data-act="ntest">${icon('bell')}Send a test notification</button></div>
  ${groups.map(([g,items])=>`<h3 style="margin:16px 0 0;font-size:14px" class="muted">${g}</h3>${items.map(([k,l])=>`<div class="tog"><span>${l}</span><input type="checkbox" class="sw" data-bind="notif.${k}"${n[k]!==false?' checked':''} aria-label="${esc(l)}"></div>`).join('')}`).join('')}
  ${(S.deliveries||[]).length?`<h3 style="margin:16px 0 6px;font-size:14px" class="muted">Recent email and phone deliveries</h3><ul class="list small">${S.deliveries.slice(0,8).map(d=>`<li><span class="${d.status==='sent'?'ok':d.status==='failed'?'you':'wait'}">${icon(d.status==='sent'?'check':d.status==='failed'?'alert':'clock')}</span><span>${esc(d.channel)} · ${esc(d.title)} · ${esc(d.status)}${d.status!=='sent'&&d.last_error?' — '+esc(d.last_error)+(d.status==='pending'?' (retrying)':''):''}</span></li>`).join('')}</ul>`:''}
  </section>`;
}
/* ---------- Phase 4: engine, bot controls, backtesting, live trading terminal ---------- */
const BOT_MAGIC='20261204';
const STATE_LABEL={off:'Off',running:'Running',paused:'Paused',stopped:'Stopped (emergency)'};
const isBotTrade=t=>t&&(t.strat==='TEMPOFX bot'||String(t.magic)===BOT_MAGIC);
async function loadEngine(){if(!ACC())return;try{S.eng=await api('GET','/api/engine');if(['bot','backtesting','strategy'].includes(route())&&!typing())render()}catch(e){if(e.status===401)showAuth('login')}}
function btPoll(){clearTimeout(btPoll.t);btPoll.t=setTimeout(async()=>{if(!S.btWait||!S.user)return;try{const r=await api('GET','/api/backtests/'+encodeURIComponent(S.btWait));const b=r.backtest;if(b.status==='done'||b.status==='failed'){S.btWait=null;await loadEngine();if(b.status==='done'){S.btSel=b;toast('Backtest finished')}else toast('Backtest failed: '+(b.error||''));if(route()==='backtesting'&&!typing())render()}else btPoll()}catch(e){btPoll()}},3000)}
function termSide(){const pc=$('#tpos');if(pc)pc.outerHTML=positionsCard(D.real?D.positions:[],'s4').replace('<section class="card s4"','<section id="tpos" class="card s4"');const rl=$('#treplaylist');if(rl)rl.innerHTML=tradeReplayList();if(TERM.data&&TERM.charts&&!TERM.replay)termOverlays();termFeed()}
const since=d=>d?ago((Date.now()-new Date(d))/1000):'never';
function traderOnline(e){return !!(e&&e.last_poll_at&&Date.now()-new Date(e.last_poll_at)<60000)}
function outcomeChip(o){return `<span class="chip ${o==='filled'?'':o==='order'?'amb':o==='failed'||o==='blocked'?'neg':'mut'}">${esc({no_setup:'No setup',rejected:'Rejected',order:'Order sent',filled:'Filled',failed:'Failed',blocked:'Blocked'}[o]||o)}</span>`}

/* ---------- Stage 4: preflight checks and the demo forward-test monitor ---------- */
async function loadPreflight(){if(!ACC()||S.loading.pf)return;S.loading.pf=1;try{S.pf=await api('GET','/api/engine/preflight');if(route()==='bot'&&!typing())render()}catch(e){if(e.status===401)showAuth('login')}finally{S.loading.pf=0}}
const PFI={pass:['check','pos','Passed'],fail:['alert','neg','Not passed'],warn:['alert','amb','Check'],info:['bulb','mut','Info']};
function pfCard(E){
  const P=S.pf;if(!P){if(!S.loading.pf)setTimeout(loadPreflight,0);return `<section class="card s12" id="pfcard"><div class="ch"><h2>Preflight checks</h2><span class="sp"></span><span class="chip mut">Checking…</span></div></section>`}
  const crit=P.checks.filter(c=>c.critical),passed=crit.filter(c=>c.status==='pass').length,groups=[...new Set(P.checks.map(c=>c.group))],e=E.engine,online=traderOnline(e);
  const et=e.estop_test,testing=e.command==='close_all'&&e.command_test;
  return `<section class="card s12" id="pfcard"><div class="ch"><h2>Preflight checks</h2><span class="sp"></span><span class="chip ${P.ok?'':'neg'}">${passed} of ${crit.length} critical checks passed</span><button class="btn sm" data-act="pfrun">${icon('history')}Check again</button></div>
  <p class="small" style="margin-top:0">${P.ok?'<b class="pos">Every critical check passed.</b> You can start the demo forward test. It trades your demo account only, under the approved MTF v2 rules and your risk limits.':'<b class="neg">The bot stays OFF</b> until every critical check passes. Each line says what is missing.'} Checked ${since(P.at)} from your real account data.</p>
  <div class="tools" style="margin:0 0 12px;padding:10px;border:1px solid var(--line,#ddd);border-radius:10px">${P.ok&&e.state==='off'&&E.key&&(E.account.account_type==='Demo'||e.live_authorised)?`<button class="btn ${E.account.account_type==='Real'?'dan':'pri'}" data-act="bot" data-a="start">${icon('bot')}${E.account.account_type==='Real'?'Start LIVE trading':'Start demo forward test'}</button>`:''}<button class="btn${P.ok?'':' pri'}" data-act="estest"${online&&e.state!=='running'&&!testing?'':' disabled'}>${icon('alert')}Test emergency stop</button><span class="small muted">${testing?'Test sent — waiting for the Trader to answer…':et&&et.at?`Last test: ${et.ok?'passed':'FAILED'} ${since(et.at)} · answered in ${et.seconds} s`:'Sends the real emergency-stop command. Nothing is closed because no bot trades are open; the test is refused if any are.'}</span></div>
  <div class="pfgrid">${groups.map(g=>`<div class="pfgroup"><h3>${esc(g)}</h3><ul class="pflist">${P.checks.filter(c=>c.group===g).map(c=>{const [ic,cl,lab]=PFI[c.status]||PFI.info;return `<li class="${c.status}"><span class="pfi ${cl}" title="${lab}">${icon(ic)}</span><div><b>${esc(c.label)}</b>${c.critical?'':' <span class="chip mut">not critical</span>'}<p>${esc(c.detail||'')}</p></div></li>`}).join('')}</ul></div>`).join('')}</div>
</section>`}
function fwdCard(E){
  const F=E.forward;if(!F)return'';const e=E.engine,sum=(x)=>`<b class="${x>0.004?'pos':x<-0.004?'neg':''}">${money(x,1)}</b>`;
  const st=e.state==='running'?'Running':e.state==='paused'?'Paused':e.state==='stopped'?'Stopped':'Off';
  return `<section class="card s12"><div class="ch"><h2>Demo forward test · live monitor</h2><span class="sp"></span><span class="chip amb">DEMO</span><span class="chip ${e.state==='running'?'':'mut'}">${st}</span></div>
  <p class="small muted" style="margin-top:0">${F.since?'Since '+fdt(new Date(F.since))+' · ':''}${esc((e.params&&e.params.version)||'MTF v1')} · real demo orders and MT5 results only. A forward test measures; it does not promise future results.</p>
  <div class="kvlist kv2 small"><div><span>Closed bot trades</span><b>${F.trades} (${F.wins} won · ${F.losses} lost)</b></div><div><span>Net result</span>${sum(F.net)}</div><div><span>Today</span>${sum(F.today)}</div><div><span>This week</span>${sum(F.week)}</div>
  <div><span>Profit factor</span><b>${F.pf==null?'—':F.pf.toFixed(2)}</b></div><div><span>Average per trade</span><b>${F.expectancy==null?'—':money(F.expectancy,1)}</b></div><div><span>Largest drop (closed bot trades)</span><b>${money(-F.maxDdMoney)}</b></div><div><span>Open risk to stop losses</span><b class="${F.riskOpenPct>0.5?'neg':''}">${money(F.riskOpen)}${F.riskOpenPct!=null?' · '+F.riskOpenPct.toFixed(2)+'% of equity':''}</b></div>
  <div><span>Floating P/L (bot positions)</span>${sum(F.floating)}</div><div><span>Bot positions without a stop loss</span><b class="${F.noSl?'neg':'pos'}">${F.noSl}</b></div></div>
  ${F.open.length?`<div class="scroll" style="margin-top:12px"><table class="stack"><thead><tr><th>Ticket</th><th>Type</th><th class="r">Lots</th><th class="r">Entry</th><th class="r">Stop loss</th><th class="r">Take profit</th><th class="r">Risk</th><th class="r">Floating</th></tr></thead><tbody>${F.open.map(x=>`<tr><td>${esc(x.ticket)}</td><td><span class="side-b ${x.side}">${x.side}</span></td><td class="r">${x.volume.toFixed(2)}</td><td class="r">${fp(x.entry)}</td><td class="r">${x.sl?fp(x.sl):'<b class="neg">none</b>'}</td><td class="r">${x.tp?fp(x.tp):'—'}</td><td class="r">${x.riskMoney==null?'—':money(x.riskMoney)}</td><td class="r ${x.floating>=0?'pos':'neg'}">${money(x.floating,1)}</td></tr>`).join('')}</tbody></table></div>`:''}
  <div class="col2" style="margin-top:12px"><div><h3 class="small" style="margin:0 0 6px">Setups rejected today</h3>${F.rejectedToday.length?`<ul class="list small">${F.rejectedToday.map(r=>`<li><b>${r.n}×</b> <span>${esc(r.reason)}</span></li>`).join('')}</ul>`:'<p class="small muted" style="margin:0">None today.</p>'}</div>
  <div><h3 class="small" style="margin:0 0 6px">Why there was no setup today</h3>${F.noSetupToday.length?`<ul class="list small">${F.noSetupToday.map(r=>`<li><b>${r.n}×</b> <span>${esc(NOSETUP[r.stage]||r.stage||'Other')}</span></li>`).join('')}</ul>`:'<p class="small muted" style="margin:0">No candles analysed yet today.</p>'}</div></div></section>`}
const NOSETUP={market:'Market closed, weekly open or Friday cut-off',data:'Warming up (not enough history)',volatility:'Volatility outside the allowed range',h1:'H1: no clear trend',m15:'M15: no valid pullback',m5:'M5: no confirmed entry signal',risk:'Stop distance or spread outside the rules',score:'Setup quality below the minimum',target:'Too close to support/resistance for a 2:1 target',news:'News protection'};
function pgBot(){
  const h=topbar('Bot settings','The TEMPOFX engine: demo or live, rules-based, every decision recorded.');
  if(!ACC())return h+`<div class="card empty"><span class="ei">${icon('bot')}</span><h3>Save your Exness MT5 demo account first</h3><p>The bot trades only your own demo account.</p><a class="btn pri" href="#accounts">Connected accounts</a></div>`;
  const E=S.eng;if(!E)return h+loadingCard('Loading the engine…');
  const e=E.engine,st=e.state,online=traderOnline(e),demo=E.account.account_type==='Demo'||!!E.engine.live_authorised,t=E.today||{},key=E.key;
  const ctrl=st==='running'?`<button class="btn" data-act="bot" data-a="pause">Pause</button><button class="btn dan" data-act="bot" data-a="stop">${icon('alert')}Emergency stop</button>`:st==='paused'?`<button class="btn pri" data-act="bot" data-a="resume">Resume</button><button class="btn dan" data-act="bot" data-a="stop">${icon('alert')}Emergency stop</button>`:`<button class="btn pri" data-act="bot" data-a="start"${demo&&key&&S.pf&&S.pf.ok?'':' disabled'} title="${S.pf&&S.pf.ok?'All critical preflight checks passed':'Available when every critical preflight check passes'}">Start demo forward test</button>`;
  const bt=(D.real?D.trades:[]).filter(isBotTrade),fs=TFXA.summarize(bt),appr=(E.backtests||[]).find(b=>b.id===e.approved_backtest_id);
  const step=(n,done,title,body)=>`<li class="${done?'done':''}"><div><b>${title}</b>${body}</div></li>`;
  return h+`<div class="grid">
  ${E.account.account_type==='Real'?liveCard(E):''}
  ${pfCard(E)}
  ${fwdCard(E)}
  <section class="card s6"><div class="ch"><h2>Engine</h2><span class="sp"></span>${E.account.account_type==='Real'?'<span class="chip neg">LIVE · real money</span>':'<span class="chip amb">DEMO</span>'}<span class="chip ${st==='running'?'':st==='stopped'?'neg':'mut'}">${STATE_LABEL[st]}</span></div>
  <div class="kvlist"><div><span>Account</span><b>Exness MT5 ${esc(E.account.account_type)} #${esc(E.account.login)}</b></div><div><span>Market</span><b>${esc(e.symbol)}</b></div><div><span>Trading mode</span><b>${({signals:'Signals only',manual:'Manual approval',auto:'Automated'})[e.exec_mode||'auto']} · <a class="lnk" href="#signals">change</a></b></div><div><span>After MT5 restarts or goes offline</span><b>${e.auto_resume?'Resumes by itself':'Waits for you to press Resume'} · <button class="lnk" data-act="autores">${e.auto_resume?'turn off':'turn on'}</button></b></div><div><span>Strategy</span><b>${esc((e.params&&e.params.version)||'MTF v1')} · version ${e.params_version}${e.approved_at?' · approved '+fd(new Date(e.approved_at)):' · baseline'}</b></div>
  <div><span>TEMPOFX Trader in MT5</span><b class="${online?'pos':''}">${online?'Connected':'Not connected'}${e.trader_version?' · v'+esc(e.trader_version)+(e.trader_build?' (build '+esc(e.trader_build)+')':''):''}${e.last_poll_at?' · '+since(e.last_poll_at):''}</b></div><div><span>Last analysis</span><b>${e.last_tick_at?fdt(new Date(e.last_tick_at)):'—'}</b></div>${e.trader_status?`<div><span>Trader says</span><b class="small" style="font-weight:600">${esc(e.trader_status)}</b></div>`:''}${e.command==='close_all'?'<div><span>Emergency stop</span><b class="neg">Waiting for the Trader to close bot positions</b></div>':''}</div>
  ${st==='paused'&&e.paused_reason?`<div class="demo err" style="margin:12px 0 0"><span class="tag">PAUSED</span><span>${esc(e.paused_reason)}. The bot never restarts by itself — press Resume when you are ready.</span></div>`:''}
  <div class="tools" style="margin-top:14px">${ctrl}<a class="btn" href="#live-trading">${icon('candles')}Open chart</a></div>
  ${!demo&&!E.engine.live_authorised?'<p class="small neg" style="font-weight:600">This is a REAL account. Finish the live steps below (live key, TEMPOFX Trader Live, risk disclosure, your authorisation) before the bot can trade it.</p>':''}${demo&&!key?'<p class="small muted">Create a trading key and start the TEMPOFX Trader (steps on the right) before starting the bot.</p>':''}
  <p class="small muted">Pause: no new trades; open trades keep their stop loss and take profit. Emergency stop: no new trades and the Trader closes the bot's positions.</p></section>
  <section class="card s6"><div class="ch"><h2>Live trading</h2><span class="sp"></span>${demo?'<span class="chip mut">Real account needed</span>':'<span class="chip neg">'+(E.engine.live_enabled?'LIVE · real money':'Locked')+'</span>'}</div><p style="margin-top:0">${!E.engine.live_enabled?'Live trading is locked by TEMPOFX until the founder releases it. Demo trading is available now. ':''}${demo?'This is your demo account. To let the bot trade real money, add your real Exness MT5 account in Connected accounts, then choose it in the account switcher at the top.':'This is your real account. Follow the live steps on this page.'}</p><ul class="list"><li><span class="ok">${icon('check')}</span>Every real account has its own live key and TEMPOFX Trader Live</li><li><span class="ok">${icon('check')}</span>Only your own typed START LIVE switches it on</li><li><span class="ok">${icon('check')}</span>Risk 0.1% to 0.5% per trade, stop loss on every order</li><li><span class="ok">${icon('check')}</span>Withdraw, pause or stop at any time</li></ul>${demo?'<a class="btn" href="#accounts" style="margin-top:12px">'+icon('acct')+'Add a real account</a>':''}<p class="small muted">No result is ever guaranteed. Trading carries the risk of loss.</p></section>
  <section class="card s6"><div class="ch"><h2>Set up the TEMPOFX Trader</h2></div><ol class="steps">
  ${step(1,!!key,'Create your trading key',key?`<p>Key ending ••••${esc(key.hint)}${key.last_used_at?' · last used '+since(key.last_used_at):' · not used yet'}.</p><button class="btn sm" data-act="tkey" style="margin-top:6px">Create a new key</button>`:`<p>A separate key that only the Trader uses. Your read-only bridge key cannot trade.</p><button class="btn pri sm" data-act="tkey" style="margin-top:6px"${demo?'':' disabled'}>${icon('lock')}Create trading key</button>`)}
  ${step(2,(+(e.trader_version||0))>=1.2,'Download the Trader',`<a class="btn sm" href="/downloads/TEMPOFX_Trader12.mq5" download style="margin-top:6px">${icon('ext')}Download Trader 1.2 (TEMPOFX_Trader12.mq5)</a><p class="small muted" style="margin:6px 0 0">${e.trader_version?'This MT5 runs Trader '+esc(e.trader_version)+'. ':''}Trader 1.2 is needed for strategy MTF v2 (break-even, Friday close, swap rates, calendar). <a href="/downloads/TEMPOFX_Trader.mq5" download>Trader 1.1</a> stays available.</p>`)}
  ${step(3,false,'Put it into MT5 and compile',`<p>Same as the bridge: <b>File → Open Data Folder → MQL5 → Experts</b>, paste the file, press <b>F4</b>, double-click <b>TEMPOFX_Trader12</b>, press <b>F7</b> → <b>0 errors, 0 warnings</b>.</p>`)}
  ${step(4,false,'Turn on Algo Trading',`<p>Click <b>Algo Trading</b> on the MT5 toolbar so it turns green. The WebRequest address is the same one you added for the bridge.</p>`)}
  ${step(5,online,'Start the Trader on EURUSD',`<p>Open a <b>EURUSD</b> chart (any timeframe), drag <b>TEMPOFX_Trader12</b> onto it (remove the old Trader from that chart first). In <b>Inputs</b> paste the trading key; in <b>Common</b> tick <b>Allow Algo Trading</b> → OK. The chart says <b>Connected</b>.</p>`)}
  ${step(6,st==='running','Start the bot',`<p>Tap <b>Start bot (demo)</b>. Keep the read-only bridge running too, so trades and limits stay up to date.</p>`)}</ol></section>
  <section class="card s6"><div class="ch"><h2>Last 24 hours</h2></div><div class="kvlist"><div><span>Candles analysed (no setup)</span><b>${t.no_setup||0}</b></div><div><span>Setups rejected by rules or limits</span><b>${t.rejected||0}</b></div><div><span>Orders sent</span><b>${(t.order||0)+(t.filled||0)+(t.failed||0)}</b></div><div><span>Orders filled</span><b class="pos">${t.filled||0}</b></div><div><span>Orders failed</span><b class="${t.failed?'neg':''}">${t.failed||0}</b></div><div><span>Blocked (not demo / wrong chart)</span><b>${t.blocked||0}</b></div></div>
  <div class="ch" style="margin-top:16px"><h2>Demo forward test</h2><span class="sp"></span><span class="chip amb">DEMO</span></div>${bt.length?`<div class="kvlist"><div><span>Closed bot trades</span><b>${bt.length}</b></div><div><span>Win rate</span><b>${pct(fs.winRate)}</b></div><div><span>Profit factor</span><b>${pf(fs.pf)}</b></div><div><span>Net result</span><b class="${fs.net>=0?'pos':'neg'}">${money(fs.net,1)}</b></div>${appr&&appr.win_rate!=null?`<div><span>Approved backtest expected</span><b>${pct(+appr.win_rate)} win rate · PF ${appr.pf==null?'—':(+appr.pf).toFixed(2)}</b></div>`:''}</div>`:'<p class="muted small" style="margin:0">No bot trades have closed yet. Results appear here from real demo orders only.</p>'}</section>
  <section class="card s12"><div class="ch"><h2>Decision log</h2><span class="sp"></span><span class="small muted">setups, rejections and orders · every candle is in the terminal feed</span></div>${(E.decisions||[]).length?`<div class="scroll"><table class="stack"><thead><tr><th>Candle (your time)</th><th>Outcome</th><th>Side</th><th>Reason</th><th class="r">Lots</th><th class="r">Risk</th><th class="r">Spread</th></tr></thead><tbody>${E.decisions.map(d=>`<tr><td>${fdt(new Date(d.bar_time))}${['order','filled','failed'].includes(d.outcome)?`<br><span class="small muted">Order #${esc(d.id)}</span>`:''}</td><td>${outcomeChip(d.outcome)}</td><td>${d.side?`<span class="side-b ${d.side}">${d.side}</span>`:'—'}</td><td style="white-space:normal;min-width:260px">${esc(d.reason)}${d.exec_message?`<br><span class="small muted">MT5: ${esc(d.exec_message)}${d.ticket?' · position '+esc(d.ticket):''}</span>`:''}</td><td class="r">${d.volume!=null?(+d.volume).toFixed(2):'—'}</td><td class="r">${d.risk_money!=null?money(+d.risk_money):'—'}</td><td class="r">${d.spread_pips!=null?(+d.spread_pips).toFixed(1):'—'}</td></tr>`).join('')}</tbody></table></div>`:`<div class="empty"><span class="ei">${icon('bot')}</span><p>No setups yet. When the bot runs, every setup it finds, takes or rejects is listed here with the reason.</p></div>`}</section>
  ${(E.events||[]).length?`<section class="card s12"><div class="ch"><h2>Your engine actions</h2></div><ul class="list small">${E.events.map(x=>`<li><span class="ok">${icon('check')}</span><span>${fdt(new Date(x.created_at))} · ${esc(x.action.replace(/_/g,' '))}${x.detail?' — '+esc(x.detail):''}</span></li>`).join('')}</ul></section>`:''}
  </div>`;
}

/* ---------- backtesting ---------- */
const INS_ST={not_tested:['Not tested','mut'],history:['History collected','mut'],backtested:['Backtested','amb'],approved:['Approved for demo','amb'],enabled:['Enabled',''],disabled:['Disabled','neg']};
function insLoad(){if(S.loading.ins)return;S.loading.ins=1;api('GET','/api/instruments').then(r=>{S.ins=r;if(route()==='backtesting'&&!typing())render()}).catch(()=>{}).finally(()=>{S.loading.ins=0})}
function insCard(){const I=S.ins;if(!I){insLoad();return '<section class="card s12"><p class="muted small">Loading instruments…</p></section>'}
  const lab=I.lab,hist=r=>lab?lab.history.filter(h=>h.root.startsWith(r)).reduce((a,h)=>a+h.candles,0):0,feed=r=>lab&&lab.feeds.find(f=>f.symbol===r);
  return `<section class="card s12"><div class="ch"><h2>${icon('market')}Instruments for the bot</h2><span class="sp"></span><span class="chip mut">${I.instruments.filter(x=>x.status==='enabled').length} enabled</span></div>
  <p class="small" style="margin-top:0">The EURUSD rules are never assumed to work on another market. Each instrument needs its own broker history, its own backtest and must pass every written criterion: ${I.criteria.map(c=>esc(c.label)).join(' · ')}. Then the founder approves it for demo validation.</p>
  <div class="scroll"><table class="stack"><thead><tr><th>Instrument</th><th>Status</th><th>Backtest on broker history</th><th>Criteria</th>${I.admin?'<th></th>':''}</tr></thead><tbody>${I.instruments.map(x=>{const st=INS_ST[x.status]||[x.status,'mut'],b=x.backtest,m=b&&b.measures,c=b&&b.checks,f=feed(x.symbol),n=hist(x.symbol);
   return `<tr><td><b>${esc(x.symbol)}</b><small class="muted" style="display:block">${esc(x.name||'')}</small></td><td><span class="chip ${st[1]}">${st[0]}</span></td>
   <td class="small">${m?`${m.trades} trades · PF ${m.pf!=null?m.pf.toFixed(2):'—'} · max DD ${m.dd!=null?m.dd.toFixed(1)+'%':'—'} · won ${m.winRate!=null?m.winRate.toFixed(0)+'%':'—'} · ${m.months.toFixed(1)} months`:b&&b.status!=='done'?(b.status==='failed'?'Failed: '+esc(b.error||''):'Running…'):'—'}${I.admin&&x.symbol!==(lab&&lab.botSymbol)?`<br><span class="muted">History: ${n.toLocaleString('en-US')} M5 candles${f?(f.done_at?' · upload finished':' · waiting for the Trader on a '+esc(x.symbol)+' chart'):''}</span>`:''}</td>
   <td class="small">${c?`${c.filter(k=>k.pass).length}/${c.length} passed${c.some(k=>!k.pass)?'<br><span class="neg">'+c.filter(k=>!k.pass).map(k=>esc(k.label)+' ('+esc(k.value)+')').join('<br>')+'</span>':''}`:x.criteria?`${x.criteria.filter(k=>k.pass).length}/${x.criteria.length} passed`:x.symbol==='EURUSD'?'Approved MTF v2':'—'}</td>
   ${I.admin?`<td><div class="tools" style="flex-wrap:wrap">${x.symbol!==(lab&&lab.botSymbol)?`<button class="btn sm" data-act="inshist" data-s="${x.symbol}">Get history</button><button class="btn sm" data-act="insbt" data-s="${x.symbol}">Run backtest</button>`:''}${c&&c.every(k=>k.pass)&&!x.approvedAt?`<button class="btn sm pri" data-act="insapp" data-s="${x.symbol}">Approve</button>`:''}${x.approvedAt&&x.status!=='enabled'?`<button class="btn sm" data-act="insen" data-s="${x.symbol}" data-on="1">Enable</button>`:''}${x.status==='enabled'?`<button class="btn sm dan" data-act="insen" data-s="${x.symbol}" data-on="0">Disable</button>`:''}</div></td>`:''}</tr>`}).join('')}</tbody></table></div>
  ${I.admin?`<div class="tools" style="margin-top:10px"><input class="inp" id="insadd" placeholder="Add instrument, e.g. GBPUSD or XAUUSD" style="max-width:280px"><button class="btn" data-act="insadd">Add</button></div>`:''}
  <p class="small muted" style="margin-bottom:0">Disabled instruments get no new orders or signals. Past results do not promise future results.</p></section>`}
function pgBacktesting(){
  const h=topbar('Backtesting','Test the exact bot rules on your broker\'s past EURUSD prices before anything changes.');
  if(!ACC())return h+emptyConnect('Backtests use price history uploaded by the TEMPOFX Trader from your own MT5.');
  const E=S.eng;if(!E)return h+loadingCard('Loading…');
  const hist=E.history,req=E.engine.history_request,online=traderOnline(E.engine),same=E.draft.hash===E.approvedHash;
  const list=E.backtests||[],sel=S.btSel&&S.btSel.id?S.btSel:null;
  return h+`<div class="demo" style="background:var(--soft);color:var(--ink)"><span class="tag" style="background:var(--ink)">i</span><span>Backtests replay the same code the bot uses, on your broker's real past candles. They describe the past only, are never a forecast, and never change the bot by themselves.</span></div>
  <div class="grid"><section class="card s6"><div class="ch"><h2>1 · Price history</h2></div><div class="kvlist"><div><span>M5 candles stored</span><b>${hist.candles.toLocaleString('en-US')}</b></div><div><span>From</span><b>${hist.from?fd(new Date(hist.from)):'—'}</b></div><div><span>To</span><b>${hist.to?fdt(new Date(hist.to)):'—'}</b></div></div>
  ${req?`<p class="small" style="font-weight:600;color:var(--at)">Upload of ${req.months} months requested ${since(req.requested_at)}. ${online?'The Trader is uploading — this page updates as candles arrive.':'Waiting for the TEMPOFX Trader to come online in MT5.'}</p>`:''}
  <div class="tools" style="margin-top:12px"><div class="field" style="flex:0 0 140px"><label for="hmonths">Months</label><select id="hmonths">${[3,6,12].map(m=>`<option${m===+(S.btf.hmonths||6)?' selected':''}>${m}</option>`).join('')}</select></div><button class="btn" data-act="histreq" style="align-self:flex-end">${icon('ext')}Upload from MT5</button></div><p class="small muted">The TEMPOFX Trader must be running in MT5. Needs at least about two weeks of candles.</p></section>
  <section class="card s6"><div class="ch"><h2>2 · Run a backtest</h2></div><div class="form">
  <div class="field full"><label for="btwhich">Rules to test</label><select id="btwhich"><option value="draft"${S.btf.btwhich==='approved'?'':' selected'}>Your settings from the Strategy page${same?' (same as the approved bot)':' (draft, not approved)'}</option><option value="approved"${S.btf.btwhich==='approved'?' selected':''}>The bot's approved version ${E.engine.params_version} (${esc((E.engine.params&&E.engine.params.version)||'MTF v1')})</option><option value="v2"${S.btf.btwhich==='v2'?' selected':''}>Strategy MTF v2 (new: structure, zones, quality score, break-even, weekend close)</option></select></div>
  <div class="field"><label for="bteq">Starting balance</label><input id="bteq" type="number" inputmode="decimal" value="${esc(S.btf.bteq||10000)}" min="100"></div><div class="field"><label for="btcomm">Commission per lot (round turn)</label><input id="btcomm" type="number" inputmode="decimal" value="${esc(S.btf.btcomm||0)}" min="0" step="0.5"></div>
  <div class="field"><label for="btmonths">Months of history</label><select id="btmonths">${[1,3,6,12,18].map(m=>`<option${m===+(S.btf.btmonths||12)?' selected':''}>${m}</option>`).join('')}</select></div>
  <div class="full"><button class="btn pri" data-act="btrun"${hist.candles<3000||S.btWait?' disabled':''}>${icon('perf')}Run backtest</button></div></div>
  <p class="small muted">${hist.candles<3000?'Upload price history first (step 1).':'Uses your risk settings: '+S.d.risk.riskPct+'% per trade, max spread '+S.d.risk.maxSpread+' pips, daily loss '+S.d.risk.maxDaily+'%, drawdown '+S.d.risk.maxDD+'%, session '+esc(S.d.risk.sessStart)+'–'+esc(S.d.risk.sessEnd)+'.'} Exness Standard accounts charge no commission; spread is taken from each candle.</p></section>
  <section class="card s12"><div class="ch"><h2>3 · Results</h2></div>${list.length?`<div class="scroll"><table class="stack"><thead><tr><th>Run</th><th>Rules</th><th>Status</th><th class="r">Trades</th><th class="r">Win rate</th><th class="r">Profit factor</th><th class="r">Net</th><th class="r">Max drawdown</th><th></th></tr></thead><tbody>${list.map(b=>`<tr><td>${fdt(new Date(b.created_at))}</td><td><span class="chip ${b.params&&b.params.engine==='v2'?'':'mut'}">${esc((b.params&&b.params.version)||'MTF v1')}</span>${b.id===E.engine.approved_backtest_id?' <span class="chip">Approved</span>':''}</td><td>${b.status==='done'?'Done':b.status==='failed'?'<span class="neg">Failed</span>':'Running…'}${b.error?`<br><span class="small neg">${esc(b.error)}</span>`:''}</td><td class="r">${b.trades??'—'}</td><td class="r">${b.win_rate!=null?pct(+b.win_rate):'—'}</td><td class="r">${b.pf!=null?(+b.pf).toFixed(2):'—'}</td><td class="r ${+b.net>=0?'pos':'neg'}">${b.net!=null?money(+b.net,1):'—'}</td><td class="r">${b.dd!=null?pct(+b.dd,1):'—'}</td><td>${b.status==='done'?`<button class="btn sm" data-act="btopen" data-id="${esc(b.id)}">Open</button>`:''}</td></tr>`).join('')}</tbody></table></div>`:'<p class="muted small" style="margin:0">No backtests yet.</p>'}</section>
  ${sel?btView(sel,E):''}${insCard()}</div>`;
}
function btView(b,E){
  const r=b.result;if(!r)return '';const s=r.summary,trades=(r.trades||[]).map(t=>({...t,open:new Date(t.open),close:new Date(t.close)}));
  lineChart('btc',[{pts:(r.curve||[]).map(p=>({t:p.t,v:p.v})),color:'#1DBF73'}]);
  const rej=Object.entries(r.stats.rejected||{}).sort((a,b)=>b[1]-a[1]),ns=Object.entries(r.stats.noSetup||{}).sort((a,b)=>b[1]-a[1]);
  const canApprove=b.id!==E.engine.approved_backtest_id&&b.params_hash!==E.approvedHash&&r.tradeCount>0;
  const bar=(rows,tot)=>`<div class="bars lab">${rows.map(([k,v])=>`<div class="bar"><span>${esc(k)}</span><span class="t plain"><i style="left:0;width:${v/Math.max(1,tot)*100}%"></i></span><b class="num" style="text-align:right">${v.toLocaleString('en-US')}</b></div>`).join('')}</div>`;
  return `<section class="card s12"><div class="ch"><div><h2>Backtest · ${fd(new Date(r.from))} – ${fd(new Date(r.to))}</h2><span class="small muted">${esc(r.dataSource||'')}</span></div><span class="sp"></span><span class="chip amb">BACKTEST · past data, not a forecast</span>${canApprove?'<button class="btn pri sm" data-act="btapprove" data-id="'+esc(b.id)+'">Approve these rules for demo</button>':''}</div>
  <div class="kpis btk">${kpi('up','Net result',money(r.netProfit,1),'<span class="chip mut">'+r.returnPct.toFixed(1)+'% of '+money(r.startEquity)+'</span>',r.netProfit<0)}${kpi('target','Win rate',s.n?pct(s.winRate):'—','<span class="chip mut">'+r.tradeCount+' trades</span>')}${kpi('perf','Profit factor',pf(s.pf))}${kpi('strategy','Expectancy',money(s.expectancy,1),'<span class="chip mut">per trade</span>',s.expectancy<0)}${kpi('down','Max drawdown',pct(r.maxDrawdown,2),'',true)}</div>
  <div class="grid"><div class="s12"><div class="fig" style="min-height:220px"><svg id="btc" role="img" aria-label="Backtest balance curve"></svg></div></div>
  <div class="s6"><h3 style="margin:6px 0">Where setups came from</h3><div class="kvlist small"><div><span>Closed candles analysed</span><b>${r.stats.evaluations.toLocaleString('en-US')}</b></div><div><span>Setups found</span><b>${r.stats.setups}</b></div><div><span>Trades taken</span><b>${r.stats.taken}</b></div><div><span>Average result</span><b>${s.avgR==null?'—':s.avgR.toFixed(2)+' R'}</b></div><div><span>Longest losing streak</span><b>${s.lossStreak}</b></div></div>
  <h3 style="margin:14px 0 6px">Why setups were rejected</h3>${rej.length?bar(rej,r.stats.setups):'<p class="muted small">None rejected.</p>'}</div>
  <div class="s6"><h3 style="margin:6px 0">Why most candles had no setup</h3>${bar(ns.slice(0,6),r.stats.evaluations)}
  <h3 style="margin:14px 0 6px">Weaknesses found</h3>${(r.weaknesses||[]).length?`<ul class="list small">${r.weaknesses.map(w=>`<li><span class="${w.level==='warn'?'you':'wait'}">${icon(w.level==='warn'?'alert':'bulb')}</span><span><b>${esc(w.title)}</b><br>${esc(w.text)}</span></li>`).join('')}</ul>`:'<p class="muted small">No clear weakness on this data.</p>'}<p class="small muted">Suggestions only. Nothing changes unless you edit the Strategy page, run a new backtest and approve it.</p></div>
  <div class="s12"><h3 style="margin:6px 0">Rules tested</h3><p class="small muted" style="margin:0">MA ${r.params.ma} (${esc(r.params.maType)}) · RSI ${r.params.rsi} (pullback ${r.params.rsiLow}–50 / 50–${r.params.rsiHigh}) · ATR ${r.params.atr} × ${r.params.atrMult} · reward 1:${r.params.rr} · risk ${r.risk.riskPct}% · max spread ${r.risk.maxSpread} pips · session ${esc(r.risk.sessStart)}–${esc(r.risk.sessEnd)}</p></div>
  <div class="s12"><h3 style="margin:10px 0 6px">Trades (latest ${Math.min(100,trades.length)} of ${r.tradeCount})</h3>${trades.length?`<div class="scroll tall"><table class="stack"><thead><tr><th>Opened</th><th>Side</th><th class="r">Lots</th><th class="r">Entry</th><th class="r">Exit</th><th>Result</th><th class="r">Net</th></tr></thead><tbody>${trades.slice(-100).reverse().map(t=>`<tr><td>${fdt(t.open)}</td><td><span class="side-b ${t.side}">${t.side}</span></td><td class="r">${t.lot.toFixed(2)}</td><td class="r">${fp(t.entry)}</td><td class="r">${fp(t.exit)}</td><td><span class="res ${t.res}">${t.res}</span></td><td class="r ${t.net>=0?'pos':'neg'}"><b>${money(t.net,1)}</b></td></tr>`).join('')}</tbody></table></div>`:'<p class="muted small">No trades.</p>'}</div></div></section>`;
}

/* ---------- live trading terminal ---------- */
const TERM={tf:15,charts:null,data:null,feed:null,timer:null,clock:null,replay:null,show:{struct:false,zones:false,levels:true,vol:false,ema:false,ind:true},full:false,lines:[],ba:{},quote:null,ver:0,sess:0,skew:0,netErr:false,needSync:false,older:false,hover:false,
  draw:{items:[],tool:'cursor',sel:null,draft:null,drag:null,color:'#3B82F6',symbol:null,key:''}};
const TFS=[[1,'M1'],[5,'M5'],[15,'M15'],[30,'M30'],[60,'H1'],[240,'H4'],[1440,'D1']];
// Chart look: MT5-style dark canvas by default (remembered on this device), or the light app look.
let CH_DARK=true;try{CH_DARK=localStorage.getItem('tfx-chdark')!=='0'}catch(e){}
// Clean MT5-style chart by default: candles, Bid/Ask and your trades. Extras are switched on by you and remembered on this device.
try{const v=JSON.parse(localStorage.getItem('tfx-chshow2')||'null');if(v&&typeof v==='object')for(const k of ['struct','zones','levels','vol','ema','ind'])if(typeof v[k]==='boolean')TERM.show[k]=v[k]}catch(e){}
function chColors(){const css=getComputedStyle(document.documentElement),v=k=>css.getPropertyValue(k).trim();
  return CH_DARK?{bg:'#0A0E14',text:'#9AA4B2',grid:'#171E29',border:'#252E3B',cross:'#6B7685',crossLbl:'#2A3342',wm:'rgba(154,164,178,0.10)',lvl:'#3A4556'}
    :{bg:v('--card'),text:v('--mut'),grid:v('--line'),border:v('--line'),cross:v('--mut'),crossLbl:'#334155',wm:'rgba(100,116,139,0.10)',lvl:v('--line')}}
// Applies the look and the MT5-style watermark (symbol, timeframe) to the price, RSI and ATR panes.
function termTheme(){const C=TERM.charts;if(!C)return;const k=chColors(),tfl=(TFS.find(x=>x[0]===TERM.tf)||[0,''])[1],sym=(TERM.data&&TERM.data.symbol)||'';
  const o={layout:{background:{type:'solid',color:k.bg},textColor:k.text},grid:{vertLines:{color:k.grid,style:1},horzLines:{color:k.grid,style:1}},rightPriceScale:{borderColor:k.border},timeScale:{borderColor:k.border},
    crosshair:{mode:0,vertLine:{color:k.cross,width:1,style:3,labelBackgroundColor:k.crossLbl},horzLine:{color:k.cross,width:1,style:3,labelBackgroundColor:k.crossLbl}}};
  C.main.applyOptions({...o,watermark:{visible:!!sym,text:sym+(sym?', '+tfl:''),fontSize:innerWidth<600?30:52,fontStyle:'bold',color:k.wm,horzAlign:'center',vertAlign:'center'}});
  C.main.applyOptions({timeScale:{visible:!TERM.show.ind}}); // like MT5: one time axis, at the bottom of the last window
  const sub={...o,layout:{...o.layout,attributionLogo:false}};C.rsi.applyOptions(sub);C.atr.applyOptions(sub);const card=$('#tcard');if(card)card.classList.toggle('tdark',CH_DARK)}
const tfName=m=>(TFS.find(x=>x[0]===m)||[])[1]||'';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
function loadLW(){return window.LightweightCharts?Promise.resolve():new Promise((res,rej)=>{const s=document.createElement('script');s.src='/vendor/lightweight-charts.js';s.onload=()=>window.LightweightCharts?res():rej(new Error('missing'));s.onerror=()=>rej(new Error('Chart library could not load'));document.head.appendChild(s)})}
const TOFF=new Date().getTimezoneOffset()*60;const LT=t=>t-TOFF;
// MT5-style time labels: the date on the axis and the full date and time under the crosshair (chart times are already in your own clock).
const MON=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'],WDAY=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
const p2=n=>String(n).padStart(2,'0');
const chTick=(t,type)=>{const d=new Date(t*1000),day=`${d.getUTCDate()} ${MON[d.getUTCMonth()]}`;return type===0?String(d.getUTCFullYear()):type===1?`${MON[d.getUTCMonth()]} ${d.getUTCFullYear()}`:type===2?day:`${day} ${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}`};
const chTime=t=>{const d=new Date(t*1000);return `${WDAY[d.getUTCDay()]} ${d.getUTCDate()} ${MON[d.getUTCMonth()]} ${d.getUTCFullYear()}  ${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}`}; // chart times in the member's own clock (one fixed offset keeps candles in order)
function smaA(v,n){const o=new Array(v.length).fill(null);let s=0;for(let i=0;i<v.length;i++){s+=v[i];if(i>=n)s-=v[i-n];if(i>=n-1)o[i]=s/n}return o}
function emaA(v,n){const o=new Array(v.length).fill(null),k=2/(n+1);let p=null;for(let i=0;i<v.length;i++){p=i===0?v[0]:v[i]*k+p*(1-k);if(i>=n-1)o[i]=p}return o}
// RSI exactly as MT5's RSI.mq5: Wilder smoothing; 50 when the price did not move at all.
function rsiA(c,n){const o=new Array(c.length).fill(null),R=(g,l)=>l!==0?100-100/(1+g/l):g!==0?100:50;let g=0,l=0;for(let i=1;i<c.length;i++){const d=c[i]-c[i-1],u=d>0?d:0,w=d<0?-d:0;if(i<=n){g+=u;l+=w;if(i===n){g/=n;l/=n;o[i]=R(g,l)}}else{g=(g*(n-1)+u)/n;l=(l*(n-1)+w)/n;o[i]=R(g,l)}}return o}
// ATR exactly as MT5's ATR.mq5: simple average of the true range, first value on candle n (the first candle has no true range).
function atrA(b,n){const o=smaA(b.map((x,i)=>i===0?0:Math.max(x.h,b[i-1].c)-Math.min(x.l,b[i-1].c)),n);if(n-1<o.length)o[n-1]=null;return o}
// Swing points: a high/low with 3 lower highs/higher lows on each side, labelled against the previous swing.
function swings(b,k=3){const out=[];let lastH=null,lastL=null;for(let i=k;i<b.length-k;i++){let hi=true,lo=true;for(let j=1;j<=k;j++){if(!(b[i].h>b[i-j].h&&b[i].h>=b[i+j].h))hi=false;if(!(b[i].l<b[i-j].l&&b[i].l<=b[i+j].l))lo=false}
  if(hi){out.push({i,t:b[i].t,p:b[i].h,type:'H',label:lastH==null?'H':b[i].h>lastH?'HH':'LH'});lastH=b[i].h}if(lo){out.push({i,t:b[i].t,p:b[i].l,type:'L',label:lastL==null?'L':b[i].l>lastL?'HL':'LL'});lastL=b[i].l}}return out}
// Support/resistance zones: swing prices that cluster within 0.3 ATR, touched at least twice.
function zones(sw,atrNow,price){const pts=sw.map(s=>s.p).sort((a,b)=>a-b),z=[];for(const p of pts){const last=z[z.length-1];if(last&&p-last.hi<=0.3*atrNow){last.hi=p;last.n++}else z.push({lo:p,hi:p,n:1})}
  return z.filter(x=>x.n>=2).map(x=>({...x,mid:(x.lo+x.hi)/2,kind:(x.lo+x.hi)/2>price?'R':'S'})).sort((a,b)=>Math.abs(a.mid-price)-Math.abs(b.mid-price)).slice(0,4)}
function nearestBar(bars,t){let lo=0,hi=bars.length-1,ans=null;while(lo<=hi){const m=(lo+hi)>>1;if(bars[m].t<=t){ans=bars[m].t;lo=m+1}else hi=m-1}return ans}

function pgLive(){
  const h=topbar('Chart','Your broker\'s real MT5 prices and every decision the TEMPOFX bot makes.');
  if(!ACC())return h+emptyConnect('The chart shows your broker\'s live prices from MT5 once your account is connected.');
  const D_=TERM.draw;
  return h+`<div class="tstatus" id="tstatus"><span class="chip mut">Loading…</span></div>
  <div class="grid">
  <section class="card s12 tchart${CH_DARK?' tdark':''}${TERM.show.ind?'':' noind'}" id="tcard">
  <div class="tsymbar" id="tsymbar"></div>
  <div class="tbar1"><div class="filters tfs" role="group" aria-label="Timeframe">${TFS.map(([v,l])=>`<button class="${TERM.tf===v?'on':''}" data-act="ttf" data-v="${v}" aria-pressed="${TERM.tf===v}">${l}</button>`).join('')}</div><div class="tquote" id="tquote" aria-live="off"></div></div>
  <div class="tbar2"><div class="tdtools" id="tdtools" role="toolbar" aria-label="Drawing tools">${DTOOLS.map(([k,t,ic])=>`<button class="tb${D_.tool===k?' on':''}" data-act="dtool" data-k="${k}" title="${t}" aria-label="${t}" aria-pressed="${D_.tool===k}">${icon(ic)}</button>`).join('')}<span class="tsep"></span>${DCOL.map(c=>`<button class="tb csw${D_.color===c?' on':''}" data-act="dcolor" data-c="${c}" title="Colour" aria-label="Colour ${c}" aria-pressed="${D_.color===c}"><i style="background:${c}"></i></button>`).join('')}<span class="tsep"></span><button class="tb" data-act="ddel" title="Delete selected drawing" aria-label="Delete selected drawing" disabled>${icon('trash')}</button><button class="tb txt" data-act="dclear" title="Delete all my drawings on this symbol">Clear</button><span class="small muted" id="tdcount"></span></div>
  <div class="tview"><button class="tb" data-act="zout" title="Zoom out" aria-label="Zoom out">${icon('zout')}</button><button class="tb" data-act="zin" title="Zoom in" aria-label="Zoom in">${icon('zin')}</button><button class="tb" data-act="zfit" title="Back to the latest candles" aria-label="Back to the latest candles">${icon('zfit')}</button><span class="tsep"></span>
  <button class="tb txt${TERM.show.ema?' on':''}" data-act="tshow" data-k="ema" title="Moving average (EMA ${CH_MA})">EMA</button><button class="tb txt${TERM.show.ind?' on':''}" data-act="tshow" data-k="ind" title="RSI and ATR panels under the chart">RSI/ATR</button><button class="tb txt${TERM.show.vol?' on':''}" data-act="tshow" data-k="vol" title="Tick volume">Vol</button><button class="tb txt${TERM.show.struct?' on':''}" data-act="tshow" data-k="struct" title="Swing structure points">HH/LL</button><button class="tb txt${TERM.show.zones?' on':''}" data-act="tshow" data-k="zones" title="Support and resistance zones">S/R</button><button class="tb txt${TERM.show.levels?' on':''}" data-act="tshow" data-k="levels" title="Bot levels, positions: entry, stop loss and take profit">Bot</button>
  <button class="tb txt${CH_DARK?' on':''}" data-act="tdark" title="MT5-style dark chart" aria-pressed="${CH_DARK}">Dark</button><button class="tb txt" data-act="tfull" aria-label="Full screen">${TERM.full?'Exit full screen':'⤢ Full screen'}</button></div></div>
  <div id="treplay"></div>
  <div class="tpane"><div class="tleg" id="tleg"></div><div class="tdhint" id="tdhint"></div><div id="tc-main" class="tc-main"></div><svg id="tdraw" class="tdraw" aria-label="Your chart drawings"></svg><div class="tmsg" id="tmsg" hidden></div></div><div class="tlab">RSI ${CH_RSI}</div><div id="tc-rsi" class="tc-sub"></div><div class="tlab">ATR ${CH_ATR}</div><div id="tc-atr" class="tc-sub"></div>
  <p class="small muted" style="margin:8px 0 0" id="tsrc"></p><p class="small tverify" id="tverify"></p><p class="small muted tcredit" style="margin:2px 0 0">Charts by <a href="https://www.tradingview.com/" target="_blank" rel="noopener">TradingView Lightweight Charts™</a>. Tick volume is the number of price changes MT5 counted in each candle, not traded volume.</p></section>
  <div class="s12" id="tsetup"></div>
  <section class="card s4 tfeedcard"><div class="ch"><h2>Live decision feed</h2><span class="sp"></span><span class="chip mut" id="tfeedn"></span></div><div id="tfeed" class="tfeed"><p class="muted small">Loading real bot events…</p></div></section>
  <section class="card s4"><div class="ch"><h2>What the bot sees now</h2></div><div id="tanalysis"><p class="muted small">Waiting for the first analysis from the Trader.</p></div></section>
  ${positionsCard(D.real?D.positions:[],'s4').replace('<section class="card s4"','<section id="tpos" class="card s4"')}
  <section class="card s12"><div class="ch"><h2>Trade replay</h2><span class="sp"></span><span class="small muted">see the chart around each entry and exit</span></div><div id="treplaylist">${tradeReplayList()}</div></section></div>`;
}
function tradeReplayList(){const T=(D.real?D.trades:[]).slice(-(TERM.more?60:(innerWidth<600?6:12))).reverse();return T.length?`<div class="scroll"><table class="stack"><thead><tr><th>Closed</th><th>Pair</th><th>Type</th><th>By</th><th class="r">Lots</th><th>Result</th><th class="r">Net</th><th></th></tr></thead><tbody>${T.map(t=>`<tr><td>${fdt(t.close)}</td><td>${esc(t.sym)}</td><td><span class="side-b ${t.side}">${t.side}</span></td><td>${isBotTrade(t)?'<span class="chip">TEMPOFX bot</span>':esc(t.strat)}</td><td class="r">${t.lot.toFixed(2)}</td><td><span class="res ${t.res}">${t.res}</span></td><td class="r ${t.net>=0?'pos':'neg'}"><b>${money(t.net,1)}</b></td><td><button class="btn sm" data-act="treplay" data-id="${esc(t.id)}">Replay</button></td></tr>`).join('')}</tbody></table></div>${!TERM.more&&D.trades.length>T.length?'<button class="btn sm" data-act="tmore" style="margin-top:10px">Show more trades</button>':''}`:'<p class="muted small" style="margin:0">No closed trades from your MT5 account yet. Real trades appear here once the bridge syncs them.</p>'}

/* ---------- Prop-firm area (stage 5) ---------- */
function bar(p,label,right,danger){const v=Math.max(0,Math.min(100,p??0));return `<div class="pbar"><div class="pbl"><span>${label}</span><b>${right}</b></div><div class="pbt"><i style="width:${v}%" class="${danger?'neg':v>=80?'amb':''}"></i></div></div>`}
function pgProp(){
  const h=topbar('Prop-firm challenges','Your prop-firm evaluation accounts, checked against each firm\'s own written rules.');
  const P=S.prop;if(!P)return h+loadingCard('Loading…');
  const cards=P.items.map(c=>{const g=c.progress||{},r=c.rules,d=g.daily||{},m=g.maxDd||{},t=g.target,cur=x=>x==null?'—':money(x);
    return `<section class="card s12"><div class="ch"><h2>${icon('target')}${esc(c.firm)}${c.program?' · '+esc(c.program):''}</h2><span class="sp"></span><span class="chip mut">${esc(c.phase)}</span><span class="chip ${c.status==='active'?'':c.status==='passed'?'':'neg'}">${esc(c.status)}</span></div>
    <p class="small muted" style="margin-top:0">MT5 #${esc(c.login)} · ${esc(c.server)} · ${esc(c.broker)} · size ${money(c.accountSize)} · started ${esc(String(c.startedOn).slice(0,10))} · equity ${cur(g.equity)}${g.syncedAt?' · synced '+since(g.syncedAt):' · not synced yet: add the read-only Bridge to this account'}</p>
    ${r.eaAllowed!=='yes'?`<div class="demo err" style="margin:0 0 10px"><span class="tag">BOT OFF</span><span>${r.eaAllowed==='no'?esc(c.firm)+'\'s rules do not allow Expert Advisors, so the bot never trades this account.':'Confirm from '+esc(c.firm)+'\'s written rules that Expert Advisors are allowed (edit the rules) — until then the bot never trades this account.'}</span></div>`:''}
    ${bar(d.pctUsed,'Daily loss used',`${cur(d.used)} of ${cur(d.limit)} (${r.dailyLossPct}% of the account size)`,d.breached)}
    ${bar(m.pctUsed,`Maximum loss used (${r.maxDdType})`,`floor ${cur(m.floor)} · room ${cur(m.room)}`,m.breached)}
    ${t?bar(t.pct,'Profit target',`${t.profit!=null?money(t.profit,1):'—'} of ${cur(t.money)}${t.reached?' · reached':''}`,false):''}
    <p class="small" style="margin:6px 0 0">Trading days: <b>${g.days?g.days.traded:0}</b>${r.minTradingDays!=null?' of '+r.minTradingDays+' required':''} · News: <b>${r.newsRestricted?'restricted ±'+r.newsMinutes+' min':'allowed'}</b> · Overnight: <b>${r.overnightAllowed?'allowed':'not allowed'}</b> · Weekend: <b>${r.weekendAllowed?'allowed':'not allowed'}</b> · EAs: <b>${r.eaAllowed}</b>${r.eaSource?` <span class="muted">(${esc(r.eaSource)})</span>`:''}</p>
    <p class="small muted">The bot stops ${r.safetyBufferPct}% before each firm limit (daily loss at ${cur(d.botStopsAt)}, equity floor at ${cur(m.botStopsAt)}). TEMPOFX never buys a challenge and never promises a pass.</p>
    <div class="tools"><button class="btn sm" data-act="propedit" data-id="${c.id}">Edit rules</button>${c.status==='active'?`<button class="btn sm" data-act="propst" data-id="${c.id}" data-s="passed">Mark passed</button><button class="btn sm" data-act="propst" data-id="${c.id}" data-s="failed">Mark failed</button>`:`<button class="btn sm" data-act="propst" data-id="${c.id}" data-s="active">Reactivate</button>`}</div></section>`}).join('');
  return h+`<div class="grid">${P.allowed?'':'<section class="card s12"><p>The prop-firm area is part of the <b>Prop</b> plan. <a href="#subscription">See plans</a>.</p></section>'}
   ${cards||'<section class="card s12"><p class="muted" style="margin-top:0">No prop challenge yet. Add one with your prop account\'s MT5 number and the firm\'s rules exactly as written on its website. Every firm is different: nothing is filled in for you.</p></section>'}
   ${P.allowed?'<section class="card s12"><button class="btn pri" data-act="propnew">'+icon('acct')+'Add a prop challenge</button><p class="small muted">The prop account is kept separate from your Exness accounts, with its own risk checks and reports. Use the account switcher to run the bot on it.</p></section>':''}</div>`}
function propForm(c){const r=c?c.rules:{},v=(k,d)=>esc(String(r[k]??d??''));
  return `<h2>${c?'Edit '+esc(c.firm)+' rules':'Add a prop challenge'}</h2><p class="small muted">Copy every value from the firm's own written rules. TEMPOFX never asks for your MT5 password.</p><div class="pform">
  ${c?'':`<div class="field"><label>Prop firm</label><input id="pf_firm"></div><div class="field"><label>Program</label><input id="pf_program" placeholder="e.g. 2-step 10k"></div><div class="field"><label>MT5 account number</label><input id="pf_login" inputmode="numeric"></div><div class="field"><label>MT5 server</label><input id="pf_server"></div><div class="field"><label>Broker / platform</label><input id="pf_broker"></div><div class="field"><label>Account size</label><input id="pf_size" inputmode="decimal"></div><div class="field"><label>Start date</label><input id="pf_start" type="date"></div>`}
  <div class="field"><label>Daily loss limit % (of account size)</label><input id="pf_daily" inputmode="decimal" value="${v('dailyLossPct')}"></div><div class="field"><label>Maximum loss %</label><input id="pf_maxdd" inputmode="decimal" value="${v('maxDdPct')}"></div>
  <div class="field"><label>Maximum loss type</label><select id="pf_ddtype"><option value="static"${r.maxDdType!=='trailing'?' selected':''}>Static (from the start balance)</option><option value="trailing"${r.maxDdType==='trailing'?' selected':''}>Trailing (from the highest equity)</option></select></div>
  <div class="field"><label>Profit target % (empty if none)</label><input id="pf_target" inputmode="decimal" value="${v('profitTargetPct')}"></div><div class="field"><label>Minimum trading days</label><input id="pf_days" inputmode="numeric" value="${v('minTradingDays')}"></div>
  <div class="field"><label>Expert Advisors allowed?</label><select id="pf_ea"><option value="unknown"${r.eaAllowed==='unknown'||!r.eaAllowed?' selected':''}>Not confirmed</option><option value="yes"${r.eaAllowed==='yes'?' selected':''}>Yes — written in the firm's rules</option><option value="no"${r.eaAllowed==='no'?' selected':''}>No</option></select></div>
  <div class="field"><label>Where the firm says so (link or exact sentence)</label><input id="pf_easrc" value="${v('eaSource')}"></div>
  <div class="field"><label>News restriction</label><select id="pf_news"><option value="0"${!r.newsRestricted?' selected':''}>No restriction</option><option value="1"${r.newsRestricted?' selected':''}>No trading around high-impact news</option></select></div><div class="field"><label>Minutes before/after news</label><input id="pf_newsmin" inputmode="numeric" value="${v('newsMinutes',5)}"></div>
  <div class="field"><label>Overnight holding</label><select id="pf_on"><option value="1"${r.overnightAllowed!==false?' selected':''}>Allowed</option><option value="0"${r.overnightAllowed===false?' selected':''}>Not allowed</option></select></div><div class="field"><label>Weekend holding</label><select id="pf_we"><option value="0"${!r.weekendAllowed?' selected':''}>Not allowed</option><option value="1"${r.weekendAllowed?' selected':''}>Allowed</option></select></div>
  <div class="field"><label>Bot safety buffer % (stops this far before a limit)</label><input id="pf_buf" inputmode="decimal" value="${v('safetyBufferPct',20)}"></div></div>
  <div class="tools" style="margin-top:12px"><button class="btn pri" data-act="propsave" data-id="${c?c.id:''}">Save</button><button class="btn" data-act="close">Cancel</button></div>`}

/* ---------- Subscription (stage 5): payments stay OFF until the founder switches them on ---------- */
const FEAT={academy:'Trading Academy',market_watch:'Market Watch',charts:'Charts M1–D1',signals_only:'Signals',community:'Community',manual:'Manual approval trading',auto:'Automated trading',reports:'Reports',multi_account:'Several MT5 accounts',prop:'Prop-firm area'};
function pgSub(){
  const h=topbar('Subscription','Your TEMPOFX plan and payments.');const B=S.bill;if(!B)return h+loadingCard('Loading…');
  const a=B.access,A=S.billAdmin;
  const plans=B.plans.map(p=>`<div class="plan${a.plan===p.id?' on':''}"><h3>${esc(p.name)}</h3><p class="small muted">${esc(p.description||'')}</p><p class="price">${p.priceMonth!=null?`<b>${esc(p.currency)} ${p.priceMonth.toFixed(2)}</b>/month`:p.id==='free'?'<b>Free</b>':B.enforced?'<span class="muted">Price not set yet</span>':'<b>Free</b> <span class="small muted">during the founding phase</span>'}${p.priceYear!=null?`<br><small>or ${esc(p.currency)} ${p.priceYear.toFixed(2)}/year</small>`:''}</p><ul class="small">${(p.features||[]).map(f=>`<li>${esc(FEAT[f]||f)}</li>`).join('')}</ul>${p.id!=='free'&&B.paymentsOn&&p.priceMonth!=null?`<div class="tools"><button class="btn pri sm" data-act="paynow" data-p="${p.id}" data-per="month">Pay monthly</button>${p.priceYear!=null?`<button class="btn sm" data-act="paynow" data-p="${p.id}" data-per="year">Pay yearly</button>`:''}</div>`:''}</div>`).join('');
  return h+`<div class="grid"><section class="card s12"><div class="ch"><h2>${icon('wallet')}Your access</h2><span class="sp"></span><span class="chip">${esc(a.planName)}</span></div>
   ${B.paymentsOn?'':`<div class="demo" style="background:var(--soft);color:var(--ink)"><span class="tag" style="background:var(--ink)">i</span><span>${B.momo?'<b>Online card payments are off.</b> Members pay by Mobile Money below. ':'<b>Payments are switched off.</b> Nobody can be charged. '}While TEMPOFX is in its founding phase every member can use every feature.</span></div>`}
   ${a.end?`<p class="small">${a.status==='active'?'Active':'Status: '+esc(a.status)} until <b>${fd(new Date(a.end))}</b>${a.cancelAtEnd?' · cancelled, ends then':''}</p>${!a.cancelAtEnd&&a.period!=='grant'?'<button class="btn sm" data-act="paycancel">Cancel at the end of the period</button>':''}`:''}</section>
   ${B.momo?`<section class="card s12"><div class="ch"><h2>${icon('wallet')}Pay by Mobile Money</h2></div><div class="momo"><div><small>MoMo number</small><b>${esc(B.momo)}</b></div><button class="btn" data-act="copy" data-v="${esc(B.momo)}" data-l="MoMo number copied">${icon('copy')}Copy number</button></div>
    <ol class="small momosteps"><li>Send your payment to <b>${esc(B.momo)}</b>.</li><li>Use your TEMPOFX email <b>${esc(S.user.email)}</b> as the payment reference.</li><li>TEMPOFX activates your plan once the payment is confirmed. You will see it here.</li></ol><p class="small muted" style="margin:0">Only pay this number. TEMPOFX staff never ask for your MoMo PIN.</p></section>`:''}
   <section class="card s12"><div class="ch"><h2>Plans</h2></div><div class="plans">${plans}</div></section>
   <section class="card s12"><div class="ch"><h2>Payment history</h2></div>${B.payments.length?`<div class="scroll"><table class="stack"><thead><tr><th>Date</th><th>Reference</th><th class="r">Amount</th><th>Status</th></tr></thead><tbody>${B.payments.map(p=>`<tr><td>${fdt(new Date(p.at))}</td><td>${esc(p.reference)}</td><td class="r">${esc(p.currency)} ${p.amount.toFixed(2)}</td><td>${esc(p.status)}${p.verifiedAt?' · verified':''}</td></tr>`).join('')}</tbody></table></div>`:'<p class="muted">No payments.</p>'}</section>
   ${A?`<section class="card s12"><div class="ch"><h2>${icon('admin')}Billing (founder)</h2><span class="sp"></span><span class="chip ${A.paymentsOn?'':'mut'}">Payments ${A.paymentsOn?'ON':'OFF'}</span><span class="chip ${A.enforced?'':'mut'}">Plan limits ${A.enforced?'ON':'OFF'}</span></div>
    <p class="small" style="margin-top:0">Payments switch on only when you set <b>PAYMENTS=on</b> and your <b>PAYSTACK_SECRET_KEY</b> in Render → Environment (Paystack key ${A.keySet?'set':'not set'}). First confirm that your Paystack merchant account is approved for this business.</p>
    <h3 class="sgt">Prices</h3>${A.plans.map(p=>`<div class="tools pprice"><b style="min-width:60px">${esc(p.name)}</b><select id="pc_${p.id}">${['GHS','NGN','USD','ZAR','KES'].map(c=>`<option${p.currency===c?' selected':''}>${c}</option>`).join('')}</select><input class="inp" id="pm_${p.id}" placeholder="per month" value="${p.priceMonth??''}" inputmode="decimal"><input class="inp" id="py_${p.id}" placeholder="per year" value="${p.priceYear??''}" inputmode="decimal"><button class="btn sm" data-act="planprice" data-p="${p.id}">Save</button></div>`).join('')}
    <h3 class="sgt">Revenue (verified payments)</h3>${A.revenue.length?A.revenue.map(r=>`<p class="small">${esc(r.month)}: <b>${esc(r.currency)} ${r.total.toFixed(2)}</b> from ${r.count} payment(s)</p>`).join(''):'<p class="small muted">No revenue yet.</p>'}
    <h3 class="sgt">Subscriptions</h3>${A.subscriptions.length?A.subscriptions.map(x=>`<span class="chip mut">${esc(x.plan_id)} · ${esc(x.status)}: ${x.n}</span> `).join(''):'<p class="small muted">None yet.</p>'}
    <h3 class="sgt">Failed payments</h3>${A.failed.length?A.failed.map(f=>`<p class="small">${fdt(new Date(f.created_at))} · ${esc(f.email)} · ${esc(f.currency)} ${f.amount.toFixed(2)} · ${esc(f.status)}</p>`).join(''):'<p class="small muted">None.</p>'}
    <h3 class="sgt">Give a member a plan</h3><div class="tools"><input class="inp" id="gr_email" placeholder="member email"><select id="gr_plan">${A.plans.map(p=>`<option value="${p.id}">${esc(p.name)}</option>`).join('')}</select><input class="inp" id="gr_days" value="30" inputmode="numeric" style="max-width:80px"><button class="btn sm" data-act="plangrant">Grant</button></div></section>`:''}</div>`}

/* ---------- Signal Centre and trading modes ---------- */
const SG={data:null,view:'active',rej:null,stats:null,timer:null,on:false,sess:0};
const SG_MODES=[['signals','Signals only','You get every signal with entry, stop loss and take profit. The bot never places an order.','bell'],['manual','Manual approval','The bot prepares each order with its lot size; nothing is sent to MT5 until you approve it.','check'],['auto','Automated','The bot places each approved-strategy order itself, with a stop loss, within your risk limits.','bot']];
const SG_ST={active:['Active',''],pending:['Waiting for you','amb'],executed:['Trade open',''],won:['Won',''],lost:['Lost','neg'],breakeven:['Break-even','mut'],expired:['Expired','mut'],failed:['Failed','neg'],rejected:['Rejected by a risk limit','neg'],declined:['Declined','mut']};
const SG_PARTS={trend:['Trend',25],pullback:['Pullback',20],confirmation:['Confirmation',15],room:['Room to target',20],execution:['Spread vs stop',10],session:['Session',10]};
async function sgLoad(){const sess=SG.sess;const[d]=await Promise.all([api('GET','/api/signals?view='+(['active','closed','expired','rejected'].includes(SG.view)?SG.view:'all'))]);if(sess!==SG.sess)return;SG.data=d;
  if(SG.view==='rejected')SG.rej=await api('GET','/api/signals/rejected');if(SG.view==='perf')SG.stats=await api('GET','/api/signals/stats')}
async function sgInit(){clearTimeout(SG.timer);const sess=++SG.sess;try{await sgLoad();if(sess===SG.sess&&route()==='signals'&&!typing())render()}catch(e){if(e.status===401)return showAuth('login');toast(e.message)}
  const loop=async()=>{if(sess!==SG.sess||route()!=='signals')return;try{if(document.visibilityState==='visible'){await sgLoad();if(sess===SG.sess&&route()==='signals'&&!typing()&&!($('#veil')&&$('#veil').classList.contains('open')))render()}}catch(e){}SG.timer=setTimeout(loop,15000)};SG.timer=setTimeout(loop,15000)}
function sgCard(x){const st=SG_ST[x.status]||[x.status,'mut'],dg=x.digits??5,f=v=>v==null?'—':(+v).toFixed(dg),buy=x.side==='BUY';
  const parts=x.scoreParts?Object.entries(SG_PARTS).filter(([k])=>x.scoreParts[k]!=null).map(([k,[l,m]])=>`<span class="sgp"><small>${l}</small><b>${x.scoreParts[k]}/${m}</b></span>`).join(''):'';
  const left=x.status==='pending'&&!x.approvedAt?Math.max(0,Math.round((Date.parse(x.expiresAt)-Date.now())/60000)):null;
  const res=['won','lost','breakeven'].includes(x.status)?`<div class="sgres ${x.status==='won'?'pos':x.status==='lost'?'neg':''}"><b>${x.resultR!=null?(x.resultR>0?'+':'')+x.resultR.toFixed(2)+'R':st[0]}</b>${x.net!=null?` · ${money(x.net,1)}`:''} · <span class="small">${x.source==='trade'?'real MT5 trade':'tracked on MT5 prices — no trade was placed'}</span>${x.closedAt?` · ${fdt(new Date(x.closedAt))}`:''}</div>`:'';
  return `<article class="sgcard ${x.status}"><div class="sgh"><span class="side-b ${x.side}">${x.side}</span><b class="sgsym">${esc(x.symbol)}</b><span class="chip mut">${esc(x.timeframe)}</span><span class="chip ${st[1]}">${st[0]}</span><span class="sp"></span><span class="small muted">${fdt(new Date(x.createdAt))}</span></div>
   <div class="sglv"><div><small>Entry</small><b class="num">${f(x.entry)}</b></div><div><small>Stop loss</small><b class="num neg">${f(x.sl)}</b></div><div><small>Take profit</small><b class="num pos">${f(x.tp)}</b></div><div><small>Reward : risk</small><b class="num">1:${x.rr!=null?x.rr.toFixed(2):'—'}</b></div>${x.score!=null?`<div><small>Setup quality</small><b class="num">${x.score}/100</b></div>`:''}${x.volume!=null?`<div><small>Lots</small><b class="num">${(+x.volume).toFixed(2)}</b></div>`:''}</div>
   ${parts?`<div class="sgparts">${parts}</div>`:''}
   <p class="small" style="margin:8px 0 4px"><b>Why:</b> ${esc(x.explanation||'')}</p><p class="small muted" style="margin:0"><b>Expiry and invalidation:</b> ${esc(x.invalidation||'')}</p>
   <p class="small muted" style="margin:4px 0 0">${esc(x.strategy)} · ${esc(x.modeLabel||x.mode)} · ${esc(x.accountType)} account${x.ticket?' · MT5 ticket '+esc(x.ticket):''}${x.fillPrice?' · filled '+f(x.fillPrice):''}${x.reason?' · '+esc(x.reason):''}</p>
   ${res}${left!=null?`<div class="tools" style="margin-top:10px"><button class="btn pri" data-act="sgapprove" data-id="${x.id}">${icon('check')}Approve order</button><button class="btn" data-act="sgdecline" data-id="${x.id}">Decline</button><span class="small" style="color:var(--at);font-weight:600">${left} min left</span></div>`:''}</article>`}
function sgStatsTable(title,rows){if(!rows.length)return '';return `<h3 class="sgt">${title}</h3><div class="scroll"><table class="stack"><thead><tr><th></th><th>Result from</th><th class="r">Signals</th><th class="r">Won</th><th class="r">Lost</th><th class="r">Win rate</th><th class="r">Total R</th><th class="r">Net</th></tr></thead><tbody>${rows.map(r=>`<tr><td><b>${esc(r.key)}</b></td><td>${r.source==='trade'?'Real MT5 trades':'MT5 prices (no trade)'}</td><td class="r">${r.n}</td><td class="r pos">${r.won}</td><td class="r neg">${r.lost}</td><td class="r">${r.winRate!=null?r.winRate+'%':'—'}</td><td class="r ${r.sumR>0?'pos':r.sumR<0?'neg':''}">${r.sumR!=null?(r.sumR>0?'+':'')+r.sumR+'R':'—'}</td><td class="r">${r.net!=null?money(r.net,1):'—'}</td></tr>`).join('')}</tbody></table></div>`}
function pgSignals(){
  const h=topbar('Signal Centre','Every setup the approved strategy finds on your broker\'s real prices, and what happened to it.');
  if(!ACC())return h+emptyConnect('Signals appear once your MT5 account is connected and the TEMPOFX Trader is running.');
  const d=SG.data;if(!d)return h+'<div class="grid"><section class="card s12"><p class="muted">Loading signals…</p></section></div>';
  const c=d.counts||{},tabs=[['active','Active',c.active],['closed','Closed',c.closed],['expired','Expired',c.expired],...(d.shared?[]:[['rejected','Rejected setups',null]]),['perf','Performance',null]];
  let body='';
  if(SG.view==='rejected'){const R=(SG.rej&&SG.rej.items)||[];body=R.length?`<div class="scroll"><table class="stack"><thead><tr><th>Time</th><th>Pair</th><th>Stopped by</th><th>Reason</th></tr></thead><tbody>${R.map(x=>`<tr><td>${fdt(new Date(x.at))}</td><td>${esc(x.symbol)}${x.side?` <span class="side-b ${x.side}">${x.side}</span>`:''}</td><td><span class="chip ${x.by==='risk'?'neg':'mut'}">${x.by==='risk'?'Risk limit':x.by==='quality'?'Quality score':'Target too close'}</span></td><td class="small">${esc(x.reason)}</td></tr>`).join('')}</tbody></table></div>`:'<p class="muted">No rejected setups yet. When the strategy finds a setup but its quality rules or your risk limits turn it down, it is listed here with the reason.</p>'}
  else if(SG.view==='perf'){const P=SG.stats;body=!P?'<p class="muted">Loading…</p>':(P.bySymbol.length?sgStatsTable('By instrument',P.bySymbol)+sgStatsTable('By timeframe',P.byTimeframe)+sgStatsTable('By strategy',P.byStrategy)+sgStatsTable('By trading mode',P.byMode):'<p class="muted">No closed signals yet, so there is no performance to show. Nothing is estimated or invented: results appear here only after real signals close.</p>')+`<p class="small muted">${esc(P?P.note:'')}</p>`}
  else{const L=d.signals||[];body=L.length?L.map(sgCard).join(''):`<p class="muted">${SG.view==='active'?(d.state==='running'?`No active signal. The bot is checking ${esc(d.botSymbol||'the market')} on every M5 candle and has not found a complete setup that passes every rule.`:'No active signal. Start the bot on the Bot page so it can analyse the market.'):SG.view==='closed'?'No closed signals yet.':'Nothing here yet.'}</p>`}
  return h+`<div class="grid"><section class="card s12"><div class="ch"><h2>${icon('bot')}Trading mode</h2><span class="sp"></span><span class="chip">${esc(d.modeLabel)}</span>${c.pending?`<span class="chip amb">${c.pending} waiting for you</span>`:''}</div>
   ${d.shared?`<div class="demo" style="margin:0 0 12px"><span class="tag">REAL</span><span>${icon('lock')} ${esc(d.note||'')} Source: ${esc(d.source||'TEMPOFX certified strategy')}.</span></div>`:''}
   <div class="sgmodes">${SG_MODES.map(([k,l,t,ic])=>{const off=d.shared&&k!=='signals';return `<button class="sgmode${d.mode===k?' on':''}" data-act="sgmode" data-m="${k}" aria-pressed="${d.mode===k}"${off?' disabled aria-disabled="true" style="opacity:.55"':''}><span>${icon(off?'lock':ic)}<b>${l}</b>${d.mode===k?'<span class="chip">Current</span>':off?`<span class="chip mut">${d.live_enabled?'After live setup':'Locked on real accounts'}</span>`:''}</span><small>${off?(d.live_enabled?'Finish the live steps on the Bot page and type START LIVE; then the bot can trade this account.':'Needs TEMPOFX to release real-money trading, then your own authorisation for this account.'):t}</small></button>`}).join('')}</div>
   <p class="small muted" style="margin:8px 0 0">Every mode uses the same approved strategy, the same risk limits and a stop loss on every order. The mode only decides who presses the button.</p></section>
   <section class="card s12"><div class="filters sgtabs" role="tablist">${tabs.map(([k,l,n])=>`<button class="${SG.view===k?'on':''}" data-act="sgview" data-v="${k}" role="tab" aria-selected="${SG.view===k}">${l}${n!=null?` <small>${n}</small>`:''}</button>`).join('')}</div><div class="sglist">${body}</div></section></div>`;
}

/* ---------- Market Watch: every instrument the broker offers on this account, MT5's own prices ---------- */
const MW={data:null,cat:'fav',q:'',since:null,sess:0,timer:null,full:0};
const MW_CATS=[['fav','★ Favourites'],['all','All'],['forex_major','Forex majors'],['forex_minor','Forex minors'],['forex_exotic','Exotics'],['metal','Metals'],['index','Indices'],['energy','Energies'],['crypto','Crypto'],['stock','Stocks'],['other','Other']];
const MW_ST={open:['Open',''],closed:['Closed','mut'],disabled:['Trading disabled','neg'],close_only:['Close only','amb'],no_price:['No price yet','mut']};
try{TERM.sym=localStorage.getItem('tfx-csym')||null}catch(e){}
function symQ(){return TERM.sym?'&symbol='+encodeURIComponent(TERM.sym):''}
function termSym(s){TERM.sym=s||null;try{s?localStorage.setItem('tfx-csym',s):localStorage.removeItem('tfx-csym')}catch(e){}}
function termSymBar(cd){const el=$('#tsymbar');if(!el)return;const bot=S.eng&&S.eng.engine&&S.eng.engine.symbol;
  el.innerHTML=`<a class="btn sm" href="#market-watch">${icon('market')}<b>${esc(cd.symbol||'—')}</b>${cd.description?` <span class="muted small">${esc(cd.description)}</span>`:''} ▾</a>${cd.other?`<button class="btn sm" data-act="tsymbot">${icon('bot')}Back to the bot's chart${bot?' ('+esc(bot)+')':''}</button><span class="small muted">The bot trades ${esc(bot||'EURUSD')} only; this chart shows MT5 prices for ${esc(cd.symbol)}.</span>`:''}`}
function mwFmt(v,dg){return v==null?'—':(+v).toFixed(dg==null?5:dg)}
function mwSpread(r){if(r.sp==null)return '—';const fx=/^forex/.test(r.cat)&&(r.dg===3||r.dg===5);return fx?(r.sp/10).toFixed(1)+'<small class="mwu"> pips</small>':r.sp+'<small class="mwu"> pts</small>'}
function mwRows(){const d=MW.data;if(!d)return [];const q=MW.q.trim().toUpperCase();
  let rows=d.symbols.filter(r=>MW.cat==='all'?true:MW.cat==='fav'?r.fav:r.cat===MW.cat);
  if(q)rows=d.symbols.filter(r=>r.s.toUpperCase().includes(q)||String(r.d||'').toUpperCase().includes(q));
  return rows.sort((a,b)=>(b.fav-a.fav)||((a.st==='no_price')-(b.st==='no_price'))||a.s.localeCompare(b.s))}
function mwRow(r){const st=MW_ST[r.st]||[r.st,'mut'];return `<tr data-act="mwopen" data-s="${esc(r.s)}" id="mw-${esc(r.s)}"><td class="mwstar"><button class="ib sm${r.fav?' on':''}" data-act="mwfav" data-s="${esc(r.s)}" aria-label="${r.fav?'Remove from':'Add to'} favourites" aria-pressed="${r.fav}">${r.fav?'★':'☆'}</button></td>
  <td><b>${esc(r.s)}</b><small class="muted mwdesc">${r.st!=='open'?`<span class="mwsx ${st[1]}">${st[0]} · </span>`:''}${esc(r.d||'')}</small></td><td class="r num mwb">${mwFmt(r.bid,r.dg)}</td><td class="r num mwa">${mwFmt(r.ask,r.dg)}</td><td class="r num mws">${mwSpread(r)}</td>
  <td class="r num mwc ${r.chg>0?'pos':r.chg<0?'neg':''}">${r.chg==null?'—':(r.chg>0?'+':'')+r.chg.toFixed(2)+'%'}</td><td class="mwst"><span class="chip ${st[1]}">${st[0]}</span></td></tr>`}
function pgWatch(){
  const h=topbar('Market Watch','Every instrument your broker offers on this account, with MT5\'s own prices.');
  if(!ACC())return h+emptyConnect('Market Watch shows your broker\'s instruments once your account is connected.');
  const d=MW.data;
  if(!d)return h+'<div class="grid"><section class="card s12"><p class="muted">Loading your broker\'s instruments…</p></section></div>';
  if(!d.symbols.length)return h+`<div class="grid"><section class="card s12"><div class="ch"><h2>${icon('market')}Connect Market Watch</h2><span class="sp"></span><span class="chip mut">${d.feed?'Chart Feed '+esc(d.feed.version||'')+' connected':'Not set up'}</span></div>
   <p style="margin-top:0">Market Watch lists every instrument your broker offers on account #${esc(d.account.login)} — Forex, metals, indices, energies and more — with MT5's own Bid, Ask and spread. Nothing is shown until your MT5 sends it.</p>
   <ol class="small cfsteps"><li>On your laptop, download <a href="/downloads/TEMPOFX_ChartFeed.mq5" download>TEMPOFX_ChartFeed.mq5</a> (version 1.2) and replace the old file in MT5's <b>MQL5 → Experts</b> folder.</li><li>In MetaEditor open it and press <b>Compile</b> (0 errors).</li><li>In MT5, right-click your Chart Feed chart → <b>Expert list</b> → remove the old one, then drag <b>TEMPOFX_ChartFeed</b> on again and paste your Chart Feed key into <b>Inputs</b>${d.feed?'':' (create the key on the Chart page)'}.</li><li>Your instruments appear here within a minute.</li></ol></section></div>`;
  const rows=mwRows(),cnt=k=>k==='all'?d.symbols.length:k==='fav'?d.symbols.filter(r=>r.fav).length:d.symbols.filter(r=>r.cat===k).length;
  return h+`<div class="grid"><section class="card s12 mwcard">
   ${d.feed&&!d.feed.alive?`<div class="demo err" style="margin:0 0 12px"><span class="tag">DELAYED</span><span>Your MT5 Chart Feed is not sending (last ${d.feed.receivedAt?since(d.feed.receivedAt):'never'}). Prices below are the last ones MT5 sent. Open MT5 on your computer.</span></div>`:''}
   <div class="mwtop"><input class="inp" id="mwq" type="search" placeholder="Search symbol or name (e.g. GBP, Gold, US30)" value="${esc(MW.q)}" aria-label="Search instruments" autocomplete="off"><span class="small muted">${d.symbols.length} instruments · account #${esc(d.account.login)} · ${esc(d.account.server)}</span></div>
   <div class="filters mwcats" role="group" aria-label="Category">${MW_CATS.filter(([k])=>cnt(k)||k==='fav'||k==='all').map(([k,l])=>`<button class="${MW.cat===k?'on':''}" data-act="mwcat" data-k="${k}" aria-pressed="${MW.cat===k}">${l} <small>${cnt(k)}</small></button>`).join('')}</div>
   <div class="scroll"><table class="mwtable"><thead><tr><th></th><th>Instrument</th><th class="r">Bid</th><th class="r">Ask</th><th class="r"><span class="mwu2">Spread</span><span class="mws2">Spr</span></th><th class="r">Today</th><th>Market</th></tr></thead><tbody id="mwbody">${rows.slice(0,200).map(mwRow).join('')||`<tr><td colspan="7" class="muted small">${MW.cat==='fav'&&!MW.q?'No favourites yet. Tap ☆ next to an instrument in <b>All</b> to add it here.':'No instrument matches.'}</td></tr>`}</tbody></table></div>
   <p class="small muted" style="margin:8px 0 0">${rows.length>200?`Showing 200 of ${rows.length} — search to narrow. `:''}Prices come from your own MT5 every few seconds. "No price yet": tap ☆ and TEMPOFX asks your MT5 to add it to its Market Watch. Tap an instrument for its details and chart.</p></section></div>`;
}
async function mwLoad(){const r=await api('GET','/api/watch');MW.data=r;MW.since=r.now;MW.full=Date.now();return r}
function mwStop(){MW.sess++;clearTimeout(MW.timer);MW.timer=null}
async function mwInit(){mwStop();const sess=MW.sess;MW.loading=1;
  try{const first=!MW.data;await mwLoad().finally(()=>{MW.loading=0});if(sess!==MW.sess)return;if(first&&!MW.data.symbols.some(r=>r.fav))MW.cat='all';if(!typing())render()}catch(e){if(e.status===401)return showAuth('login');toast(e.message);return}
  const loop=async()=>{if(sess!==MW.sess)return;
    try{if(document.visibilityState==='visible'&&route()==='market-watch'){
      if(Date.now()-MW.full>60000||!MW.data.symbols.length){const n=MW.data.symbols.length;await mwLoad();if(sess!==MW.sess)return;if((!n&&MW.data.symbols.length)||!typing())render()}
      else{const r=await api('GET','/api/watch/quotes?since='+encodeURIComponent(MW.since));if(sess!==MW.sess)return;MW.since=r.now;if(MW.data.feed)MW.data.feed.alive=r.alive;
        for(const [s,bid,ask,sp,chg,hi,lo,st,tick] of r.quotes){const x=MW.data.symbols.find(v=>v.s===s);if(!x)continue;const up=bid>x.bid,dn=bid<x.bid;Object.assign(x,{bid,ask,sp,chg,hi,lo,st,tick});
          const el=document.getElementById('mw-'+s);if(el){const t=document.createElement('tbody');t.innerHTML=mwRow(x);const n=t.firstElementChild;if(up||dn)n.classList.add(up?'mwup':'mwdn');el.replaceWith(n)}}}}}
    catch(e){if(e.status===401)return showAuth('login')}
    MW.timer=setTimeout(loop,3000)};
  MW.timer=setTimeout(loop,3000)}
function mwSheet(r){const sp=r.spec||{},st=MW_ST[r.st]||[r.st,'mut'];
  openSheet(`<h2>${esc(r.s)} <span class="chip ${st[1]}">${st[0]}</span></h2><p class="muted" style="margin-top:0">${esc(r.d||'')}${r.path?' · '+esc(r.path):''}</p>
   <div class="kvlist"><div><span>Bid / Ask</span><b class="num">${mwFmt(r.bid,r.dg)} / ${mwFmt(r.ask,r.dg)}</b></div><div><span>Spread</span><b>${mwSpread(r)}</b></div><div><span>Today high / low</span><b class="num">${mwFmt(r.hi,r.dg)} / ${mwFmt(r.lo,r.dg)}</b></div>
   <div><span>Contract size</span><b>${sp.contract??'—'}</b></div><div><span>Tick size / value</span><b>${sp.tickSize??'—'} / ${sp.tickValue??'—'}${sp.profit?' '+esc(sp.profit):''}</b></div><div><span>Lots min / max / step</span><b>${sp.volMin??'—'} / ${sp.volMax??'—'} / ${sp.volStep??'—'}</b></div>
   <div><span>Currencies</span><b>${esc([sp.base,sp.profit].filter(Boolean).join(' / ')||'—')}${sp.margin?' · margin '+esc(sp.margin):''}</b></div><div><span>Last MT5 price</span><b>${r.tick?fdt(new Date(r.tick)):'—'}</b></div></div>
   <p class="small muted">All values come from your broker through MT5. The TEMPOFX bot currently trades only its approved instrument; other instruments are for charts and analysis until each one passes its own backtest and demo test.</p>
   <div class="tools"><button class="btn pri" data-act="mwchart" data-s="${esc(r.s)}">${icon('candles')}Open chart</button><button class="btn" data-act="mwfav" data-s="${esc(r.s)}">${r.fav?'★ Remove favourite':'☆ Add to favourites'}</button><button class="btn" data-act="close">Close</button></div>`)}

/* ---------- Chart: MT5 candles M1–D1, live Bid/Ask, tick volume, indicators, member drawings ---------- */
const CH_MA=50,CH_RSI=14,CH_ATR=14;
function termStop(){TERM.sess++;clearInterval(TERM.timer);clearInterval(TERM.clock);TERM.timer=TERM.clock=null;TERM.ba={};TERM.lines=[];
  if(TERM.charts){try{TERM.charts.main.remove();TERM.charts.rsi.remove();TERM.charts.atr.remove()}catch(e){}TERM.charts=null}}
async function termInit(){
  termStop();const sess=TERM.sess;
  try{await loadLW()}catch(e){const m=$('#tmsg');if(m){m.hidden=false;m.textContent='The chart could not load. Check your connection and reopen this page.'}return}
  if(route()!=='live-trading'||!$('#tc-main')||sess!==TERM.sess)return;
  try{termBuild()}catch(e){const m=$('#tmsg');if(m){m.hidden=false;m.textContent='The chart could not start ('+e.message+'). Please reload the page.'}termStatus();return}
  drawSetup();
  await termLoad(true);
  if(sess!==TERM.sess)return;
  TERM.timer=setInterval(()=>{if(document.visibilityState==='visible'&&route()==='live-trading')termSideLoad()},15000);
  TERM.clock=setInterval(()=>{if(route()==='live-trading'){termQuote();termStatus()}},1000);
  termLiveLoop(sess);drawWatch(sess);
}
function termBuild(){
  const css=getComputedStyle(document.documentElement),v=k=>css.getPropertyValue(k).trim();
  const base={autoSize:true,layout:{background:{type:'solid',color:v('--card')},textColor:v('--mut'),fontFamily:"'Fira Sans',system-ui,sans-serif"},grid:{vertLines:{color:v('--line')},horzLines:{color:v('--line')}},
    rightPriceScale:{borderColor:v('--line'),minimumWidth:72},timeScale:{borderColor:v('--line'),timeVisible:true,secondsVisible:false,rightOffset:6,minBarSpacing:1.5,tickMarkFormatter:chTick},localization:{timeFormatter:chTime},
    crosshair:{mode:0},handleScroll:{mouseWheel:true,pressedMouseMove:true,horzTouchDrag:true,vertTouchDrag:false},handleScale:{mouseWheel:true,pinch:true,axisPressedMouseMove:true},kineticScroll:{touch:true,mouse:false}};
  const LW=window.LightweightCharts,main=LW.createChart($('#tc-main'),{...base,rightPriceScale:{...base.rightPriceScale,scaleMargins:{top:innerWidth<600?0.16:0.1,bottom:0.2}}}),
    rsiC=LW.createChart($('#tc-rsi'),{...base,timeScale:{...base.timeScale,visible:false}}),atrC=LW.createChart($('#tc-atr'),base);
  const c=main.addCandlestickSeries({upColor:'#1DBF73',downColor:'#E5484D',borderUpColor:'#1DBF73',borderDownColor:'#E5484D',wickUpColor:'#1DBF73',wickDownColor:'#E5484D',priceLineVisible:false,lastValueVisible:false});
  const vol=main.addHistogramSeries({priceScaleId:'vol',priceFormat:{type:'volume'},priceLineVisible:false,lastValueVisible:false});
  main.priceScale('vol').applyOptions({scaleMargins:{top:0.82,bottom:0}});
  const ma=main.addLineSeries({color:'#3B82F6',lineWidth:2,priceLineVisible:false,lastValueVisible:false,crosshairMarkerVisible:false});
  const rsi=rsiC.addLineSeries({color:'#8B5CF6',lineWidth:2,priceLineVisible:false});
  for(const [p,col] of [[70,v('--mut')],[50,v('--line')],[30,v('--mut')]])rsi.createPriceLine({price:p,color:col,lineWidth:1,lineStyle:2,axisLabelVisible:false});
  const atr=atrC.addLineSeries({color:'#F59E0B',lineWidth:2,priceLineVisible:false});
  let syncing=false;const sync=(from,tos)=>from.timeScale().subscribeVisibleLogicalRangeChange(r=>{if(!r||syncing)return;syncing=true;tos.forEach(t=>t.timeScale().setVisibleLogicalRange(r));syncing=false});
  sync(main,[rsiC,atrC]);sync(atrC,[main,rsiC]);
  main.subscribeCrosshairMove(p=>{TERM.hover=!!(p&&p.time);termLegend(p&&p.time)});
  main.subscribeClick(()=>{if(Date.now()-(TERM.draw.downAt||0)<600)return; // the tap that selected a drawing must not also clear it
    if(TERM.draw.sel&&TERM.draw.tool==='cursor'){TERM.draw.sel=null;drawRender();drawBar()}});
  main.timeScale().subscribeVisibleLogicalRangeChange(r=>{drawRender();if(r&&r.from<15)termOlder()});
  TERM.charts={main,rsi:rsiC,atr:atrC,c,vol,ma,rsiS:rsi,atrS:atr};
  termTheme();
}
// Full load of one timeframe (first open, timeframe change, after a reconnection).
async function termLoad(first){
  if(!TERM.charts)return;const sess=TERM.sess,tf=TERM.tf;
  try{
    const [cd,fd2]=await Promise.all([api('GET','/api/chart/bars?tf='+tf+symQ()),TERM.feed&&!first?Promise.resolve(TERM.feed):api('GET','/api/engine/feed').catch(()=>null)]);
    if(sess!==TERM.sess||tf!==TERM.tf||TERM.replay)return;
    TERM.skew=Date.parse(cd.now)-Date.now();TERM.ver=cd.ver||0;TERM.netErr=false;
    if(fd2)TERM.feed=fd2;
    termDraw(cd,first);termFeed();termAnalysis();termStatus();termSetup(cd);termSymBar(cd);
    if(cd.symbol&&TERM.draw.symbol!==cd.symbol)drawLoad(cd.symbol);
  }catch(e){if(e.status===401)showAuth('login');else{TERM.netErr=true;TERM.needSync=true;termStatus();const s=$('#tsrc');if(s)s.textContent='Could not reach TEMPOFX: '+e.message+'. Retrying…'}}
}
async function termSideLoad(){try{TERM.feed=await api('GET','/api/engine/feed');termFeed();termAnalysis();termStatus();if(TERM.data&&!TERM.replay)termOverlays()}catch(e){}}
// Live prices: waits on the server until the Chart Feed sends something new; without the feed, checks every 5 s.
async function termLiveLoop(sess){
  let fails=0;
  while(sess===TERM.sess){
    if(document.visibilityState!=='visible'||TERM.replay||!TERM.data||route()!=='live-trading'){await sleep(1000);continue}
    const tf=TERM.tf;
    try{
      if(TERM.needSync){TERM.needSync=false;await termLoad(false);continue}
      if(TERM.data.feed&&TERM.data.feed.connected){
        const r=await api('GET','/api/chart/live?tf='+tf+'&ver='+TERM.ver+symQ());
        if(sess!==TERM.sess)return;
        if(r.mode!=='live'){await sleep(5000);continue}
        TERM.ver=r.ver;TERM.skew=Date.parse(r.now)-Date.now();
        if(tf===TERM.tf&&!TERM.replay)termApply(r);
      }else{
        await sleep(5000);if(sess!==TERM.sess)return;
        if(tf!==TERM.tf||TERM.replay||!TERM.data)continue;
        const r=await api('GET','/api/chart/bars?tf='+tf+'&tail=1'+symQ());
        if(sess!==TERM.sess||tf!==TERM.tf||TERM.replay)continue;
        TERM.skew=Date.parse(r.now)-Date.now();
        if(r.feed&&r.feed.connected){await termLoad(false);continue} // the Chart Feed has just started: switch to it
        termApply({quote:r.quote,forming:r.forming,lastClosed:r.bars.length?r.bars[r.bars.length-1]:null});
      }
      if(TERM.netErr){TERM.netErr=false;termStatus()}
      fails=0;
    }catch(e){
      if(e.status===401){showAuth('login');return}
      fails++;TERM.netErr=true;TERM.needSync=true;termStatus();
      await sleep(Math.min(30000,2000*2**Math.min(4,fails-1)));
    }
  }
}
const barOf=a=>({t:a[0],o:+a[1],h:+a[2],l:+a[3],c:+a[4],v:a[5]==null?null:+a[5]});
// Apply one live update without redrawing the whole chart.
function termApply(r){
  const D0=TERM.data;if(!D0||!TERM.charts)return;
  if(r.quote){TERM.quote=r.quote;termBidAsk();termQuote()}
  if(r.ind&&D0.source==='feed'){D0.ind=r.ind;termVerify()}
  const B=D0.bars;let structural=false;
  if(r.lastClosed){const b=barOf(r.lastClosed);let i=B.length-1;while(i>=0&&B[i].t>b.t)i--;
    if(i>=0&&B[i].t===b.t){Object.assign(B[i],b,{forming:false})}
    else{B.splice(i+1,0,b);structural=true}}
  if(r.forming){const f=barOf(r.forming),last=B[B.length-1];
    if(last&&last.t===f.t){Object.assign(last,f,{forming:true})}
    else if(!last||f.t>last.t){if(last)last.forming=false;B.push({...f,forming:true});structural=true}}
  if(structural){const ts=TERM.charts.main.timeScale(),pos=ts.scrollPosition();termSeries(B,D0.digits,false);if(pos<=1)ts.scrollToRealTime();return}
  termTick();
}
function termInd(B){const cl=B.map(b=>b.c);return{ma:emaA(cl,CH_MA),rsi:rsiA(cl,CH_RSI),atr:atrA(B,CH_ATR)}}
const candleOf=b=>({time:LT(b.t),open:b.o,high:b.h,low:b.l,close:b.c,...(b.forming?{color:'rgba(150,150,150,.55)',wickColor:'rgba(150,150,150,.75)',borderColor:'rgba(150,150,150,.75)'}:{})});
const volOf=b=>({time:LT(b.t),value:b.v||0,color:b.c>=b.o?'rgba(29,191,115,.45)':'rgba(229,72,77,.45)'});
// The forming candle changed: update only the last point of each series.
function termTick(){
  const C=TERM.charts,D0=TERM.data,B=D0.bars,k=B.length-1;if(k<0)return;
  const I=termInd(B);D0.I=I;const b=B[k],t=LT(b.t);b.ma=I.ma[k];b.rsi=I.rsi[k];b.atr=I.atr[k];D0.byTime.set(t,b);
  C.c.update(candleOf(b));
  if(D0.hasVol&&TERM.show.vol)C.vol.update(volOf(b));
  if(I.ma[k]!=null)C.ma.update({time:t,value:I.ma[k]});if(I.rsi[k]!=null)C.rsiS.update({time:t,value:I.rsi[k]});if(I.atr[k]!=null)C.atrS.update({time:t,value:I.atr[k]});
  if(!TERM.hover)termLegend(null);
}
// Load older candles when the member scrolls back to the start.
async function termOlder(){
  const D0=TERM.data;if(!D0||!D0.hasMore||TERM.older||TERM.replay||!D0.bars.length)return;
  TERM.older=true;const sess=TERM.sess,tf=TERM.tf;
  try{const cd=await api('GET','/api/chart/bars?tf='+tf+'&before='+D0.bars[0].t+symQ());
    if(sess!==TERM.sess||tf!==TERM.tf||TERM.data!==D0)return;
    const add=(cd.bars||[]).map(barOf).filter(b=>b.t<D0.bars[0].t);D0.hasMore=!!cd.hasMore&&add.length>0;
    if(add.length){const ts=TERM.charts.main.timeScale(),r=ts.getVisibleLogicalRange();D0.bars=add.concat(D0.bars);termSeries(D0.bars,D0.digits,false);if(r)ts.setVisibleLogicalRange({from:r.from+add.length,to:r.to+add.length})}
  }catch(e){}finally{TERM.older=false}
}
const SRC_TXT={feed:'MT5 candles from your TEMPOFX Chart Feed',history:'Built from your MT5 M5 history on the broker\'s clock (open, high, low and close exact; no tick volume)'};
function termDraw(cd,fit){
  const C=TERM.charts,m=$('#tmsg');if(!C)return;
  const bars=(cd.bars||[]).map(barOf);
  if(cd.forming)bars.push({...barOf(cd.forming),forming:true});
  TERM.quote=cd.quote||null;
  TERM.data={bars,digits:cd.digits||5,byTime:new Map(),source:cd.source||null,feed:cd.feed||null,ind:cd.ind||null,symbol:cd.symbol||null,other:!!cd.other,description:cd.description||null,cat:cd.cat||null,hasMore:!!cd.hasMore,hasVol:bars.some(b=>b.v!=null),srcText:typeof cd.source==='string'&&cd.source.length>12?cd.source:SRC_TXT[cd.source]||''};
  termTheme();
  if(!bars.length){
    const needFeed=TERM.tf===1&&!(cd.feed&&cd.feed.connected);
    m.hidden=false;m.innerHTML=needFeed?`<b>M1 candles come from the TEMPOFX Chart Feed.</b><br>Your stored history is M5, and M1 cannot be built from it. Set up the read-only Chart Feed below to see MT5's own M1 candles.`:`<b>No market data yet.</b><br>${esc(cd.message||'Start the TEMPOFX Trader or the Chart Feed in MT5.')}<br><a href="#bot">Set up the Trader</a>`;
    for(const s of ['c','vol','ma','rsiS','atrS'])C[s].setData([]);C.c.setMarkers([]);termQuote();termBidAsk();drawRender();return}
  m.hidden=true;
  termSeries(bars,TERM.data.digits,fit);
  termBidAsk();termQuote();termVerify();
  const s=$('#tsrc');if(s)s.textContent=`${tfName(TERM.tf)} · ${TERM.data.srcText}${TERM.data.hasVol?' · tick volume from MT5':''}`;
}
function termSeries(bars,digits,fit){
  const C=TERM.charts,D0=TERM.data,I=termInd(bars);D0.I=I;
  const byTime=new Map();bars.forEach((b,i)=>{b.ma=I.ma[i];b.rsi=I.rsi[i];b.atr=I.atr[i];byTime.set(LT(b.t),b)});D0.byTime=byTime;D0.bars=bars;D0.digits=digits;
  const pf2={type:'price',precision:digits,minMove:1/10**digits};C.c.applyOptions({priceFormat:pf2});C.ma.applyOptions({priceFormat:pf2});C.atrS.applyOptions({priceFormat:pf2});
  C.c.setData(bars.map(candleOf));
  C.vol.setData(D0.hasVol&&TERM.show.vol?bars.map(volOf):[]);
  // every candle time is kept in each pane (blank where an indicator has no value yet), so the RSI and ATR panes stay lined up with the candles
  const line=(arr)=>bars.map((b,i)=>arr[i]==null?{time:LT(b.t)}:{time:LT(b.t),value:arr[i]});
  C.ma.setData(TERM.show.ema?line(I.ma):[]);C.rsiS.setData(line(I.rsi));C.atrS.setData(line(I.atr));
  termOverlays();
  if(fit){const n=bars.length;C.main.timeScale().setVisibleLogicalRange({from:Math.max(0,n-(window.innerWidth<600?70:140)),to:n+5})}
  if(!TERM.hover)termLegend(null);
  drawRender();
  requestAnimationFrame(termAlignCheck);
}
// Self-check: the newest candle must sit at the same x position in the price, RSI and ATR panes.
function termAlignCheck(){const C=TERM.charts,D0=TERM.data,el=$('#tc-rsi');if(!C||!D0||!D0.bars.length||!el)return;const t=LT(D0.bars[D0.bars.length-1].t),x=C.main.timeScale().timeToCoordinate(t);
  el.dataset.align=x==null?'':Math.round(Math.max(Math.abs((C.rsi.timeScale().timeToCoordinate(t)??1e9)-x),Math.abs((C.atr.timeScale().timeToCoordinate(t)??1e9)-x)))}
// Structure points, S/R zones, bot levels, positions and trades (all from real recorded data).
function termOverlays(){
  const C=TERM.charts,D0=TERM.data,bars=D0.bars,p=(S.eng&&S.eng.engine.params)||{touchAtr:0.25};if(!bars.length)return;
  for(const l of TERM.lines){try{C.c.removePriceLine(l)}catch(e){}}TERM.lines=[];
  const line=(price,color,title,style)=>{if(!(price>0))return;TERM.lines.push(C.c.createPriceLine({price:+price,color,lineWidth:1,lineStyle:style??2,axisLabelVisible:true,title}))};
  const markers=[],sw=swings(bars.filter(b=>!b.forming)),last=bars[bars.length-1],atrNow=(D0.I&&D0.I.atr[D0.I.atr.length-1])||0;
  if(TERM.show.struct)for(const s of sw.slice(-24))markers.push({time:LT(s.t),position:s.type==='H'?'aboveBar':'belowBar',color:s.label==='HH'||s.label==='HL'?'#1DBF73':s.label==='LH'||s.label==='LL'?'#E5484D':'#8A8F8C',shape:'circle',size:0.6,text:s.label});
  if(TERM.show.zones&&atrNow)for(const z of zones(sw,atrNow,last.c).slice(0,innerWidth<600?2:4))line(z.mid,z.kind==='R'?'#E5484D':'#1DBF73',`${z.kind==='R'?'Resistance':'Support'} ×${z.n}`,1);
  const oth=!!D0.other,A=oth?null:TERM.feed&&TERM.feed.analysis;
  if(TERM.show.levels&&A&&!TERM.replay){
    if(TERM.tf===15&&A.m15&&A.m15.ma&&A.m15.atr){line(A.m15.ma+(p.touchAtr||0.25)*A.m15.atr,'#3B82F6','M15 pullback zone',3);line(A.m15.ma-(p.touchAtr||0.25)*A.m15.atr,'#3B82F6','',3)}
    if(TERM.tf===5&&A.m5&&A.m5.level)line(A.m5.level,'#8B5CF6','M5 entry trigger',3);
  }
  const dec=oth?[]:((TERM.feed&&TERM.feed.decisions)||[]).filter(d=>d.side&&d.outcome!=='no_setup');
  for(const d of dec){const tb=nearestBar(bars,Math.floor(new Date(d.bar_time)/1000));if(tb==null)continue;const buy=d.side==='BUY',ok=d.outcome==='filled'||d.outcome==='order';
    markers.push({time:LT(tb),position:buy?'belowBar':'aboveBar',color:ok?(buy?'#1DBF73':'#E5484D'):'#8A8F8C',shape:buy?'arrowUp':'arrowDown',text:ok?`${d.side} ${d.volume!=null?(+d.volume).toFixed(2):''}`:'Rejected'})}
  if(TERM.show.levels&&!TERM.replay)for(const ps of (D.real?D.positions:[]).filter(x=>!oth||(x.symbol||x.sym)===D0.symbol)){const e=+ps.price_open,sl=+ps.sl,tp=+ps.tp,fl=(+ps.profit||0)+(+ps.swap||0),bot=String(ps.magic)===BOT_MAGIC;
    line(e,'#3B82F6',`${bot?'Bot ':''}${ps.side} ${(+ps.volume).toFixed(2)} · Entry · ${money(fl,1)}`,0);if(sl)line(sl,'#E5484D','Stop loss',0);if(tp)line(tp,'#1DBF73',`Take profit${sl?' · 1:'+(Math.abs(tp-e)/Math.abs(e-sl)).toFixed(2):''}`,0);
    const tb=nearestBar(bars,Math.floor(new Date(ps.opened_at||ps.open)/1000));if(tb!=null)markers.push({time:LT(tb),position:ps.side==='BUY'?'belowBar':'aboveBar',color:'#3B82F6',shape:ps.side==='BUY'?'arrowUp':'arrowDown',text:'Entry'})}
  const T=TERM.replay?[TERM.replay]:(D.real?D.trades:[]).filter(t=>t.close/1000>=bars[0].t&&(!oth||t.sym===D0.symbol));
  for(const t of T){const a=nearestBar(bars,Math.floor(t.open/1000)),b2=nearestBar(bars,Math.floor(t.close/1000));
    if(a!=null)markers.push({time:LT(a),position:t.side==='BUY'?'belowBar':'aboveBar',color:'#3B82F6',shape:t.side==='BUY'?'arrowUp':'arrowDown',text:`${t.side} ${t.lot.toFixed(2)}`});
    if(b2!=null)markers.push({time:LT(b2),position:'aboveBar',color:t.net>=0?'#1DBF73':'#E5484D',shape:'circle',text:`${t.res} ${money(t.net,1)}`})}
  if(TERM.replay){const t=TERM.replay;line(t.entry,'#3B82F6','Entry',0);if(t.sl)line(t.sl,'#E5484D','Stop loss',0);if(t.tp)line(t.tp,'#1DBF73',`Take profit${t.sl?' · 1:'+(Math.abs(t.tp-t.entry)/Math.abs(t.entry-t.sl)).toFixed(2):''}`,0);line(t.exit,t.net>=0?'#1DBF73':'#E5484D',`Exit ${money(t.net,1)}`,2)}
  markers.sort((a,b)=>a.time-b.time);C.c.setMarkers(markers);
}
// Bid and Ask lines from the latest MT5 quote (hidden during a replay).
function termBidAsk(){
  const C=TERM.charts,q=TERM.quote;if(!C)return;
  const set=(k,price,color,title)=>{const L=TERM.ba[k];if(!(price>0)||TERM.replay){if(L){try{C.c.removePriceLine(L)}catch(e){}delete TERM.ba[k]}return}
    if(L)L.applyOptions({price});else TERM.ba[k]=C.c.createPriceLine({price,color,lineWidth:1,lineStyle:0,axisLabelVisible:true,title})};
  set('bid',q&&+q.bid,'#3B82F6','Bid');set('ask',q&&+q.ask,'#E5484D','Ask');
}
function pipsOf(points,digits){return digits===3||digits===5?points/10:points}
function termQuote(){
  const el=$('#tquote');if(!el)return;const q=TERM.quote,D0=TERM.data;
  if(!q||!D0){el.innerHTML='<span class="muted">No live price yet</span>';return}
  const dg=D0.digits,pt=+q.point||10**-dg,pts=Math.round((q.ask-q.bid)/pt),fs=feedState(q),now=Date.now()+TERM.skew;
  const tick=q.tickAt||q.receivedAt||q.at,tickD=tick?new Date(tick):null;
  el.innerHTML=`<span class="tq"><small>Bid</small><b class="num">${(+q.bid).toFixed(dg)}</b></span><span class="tq"><small>Ask</small><b class="num">${(+q.ask).toFixed(dg)}</b></span><span class="tq"><small>Spread</small>${D0.cat&&!/^forex/.test(D0.cat)?`<b class="num">${pts} points</b>`:`<b class="num">${pipsOf(pts,dg).toFixed(1)} pips</b><i>${pts} points</i>`}</span><span class="tq"><small>${q.tickAt?'Last tick':'Last price'}</small><b class="num">${tickD?pad(tickD.getHours())+':'+pad(tickD.getMinutes())+':'+pad(tickD.getSeconds()):'—'}</b><i class="${fs.k==='live'?'':'neg'}">${tick?ago(Math.max(0,(now-Date.parse(tick))/1000)):''}</i></span>`;
}
function termLegend(time){
  const el=$('#tleg'),D0=TERM.data;if(!el||!D0||!D0.bars.length)return;
  const b=time?D0.byTime.get(time):D0.bars[D0.bars.length-1];if(!b){el.textContent='';return}
  const d=D0.digits,dt=new Date(b.t*1000);
  const narrow=innerWidth<600&&!TERM.full;
  const sh=TERM.show;
  el.innerHTML=`<b>${esc(D0.symbol||'')}${D0.symbol?', ':''}${tfName(TERM.tf)}</b> <span class="tlt">${narrow?pad(dt.getHours())+':'+pad(dt.getMinutes()):fdt(dt)}</span>&nbsp; O <b>${b.o.toFixed(d)}</b> H <b>${b.h.toFixed(d)}</b> L <b>${b.l.toFixed(d)}</b> C <b>${b.c.toFixed(d)}</b>${sh.vol&&b.v!=null?` &nbsp;Vol <b>${b.v}</b>`:''}${sh.ema?` &nbsp;<span style="color:#3B82F6">EMA ${CH_MA} <b>${b.ma!=null?b.ma.toFixed(d):'—'}</b></span>`:''}${sh.ind&&!narrow?` &nbsp;<span style="color:#8B5CF6">RSI <b>${b.rsi!=null?b.rsi.toFixed(1):'—'}</b></span> &nbsp;<span style="color:#D97706">ATR <b>${b.atr!=null?b.atr.toFixed(d):'—'}</b></span>`:''}`;
}
// Compare this chart's own MA/RSI/ATR with the values MT5 itself calculated for the same closed candle.
function termVerify(){
  const el=$('#tverify'),D0=TERM.data;if(!el)return;
  if(!D0||D0.source!=='feed'||!D0.ind){el.innerHTML=D0&&D0.source==='history'?'Indicators are calculated from the candles shown (EMA 50, RSI 14 Wilder, ATR 14 simple average — the methods MT5 uses). An automatic check against MT5\'s own values needs the Chart Feed.':'';return}
  const I=D0.ind,i=D0.bars.findIndex(b=>b.t===I.t);
  if(i<0||!D0.I){el.textContent='Waiting for MT5\'s indicator values for a candle on screen…';return}
  const dg=D0.digits,pt=10**-dg,r=[];
  const chk=(name,mine,mt5,tol,f)=>{if(mine==null||mt5==null)return;const diff=Math.abs(mine-mt5);r.push(`<span class="${diff<=tol?'pos':'neg'}">${diff<=tol?'✓':'✗'} ${name} ${f(mine)} vs MT5 ${f(mt5)}</span>`)};
  chk('EMA 50',D0.I.ma[i],I.ma,pt*0.6,v=>v.toFixed(dg));chk('RSI 14',D0.I.rsi[i],I.rsi,0.05,v=>v.toFixed(2));chk('ATR 14',D0.I.atr[i],I.atr,pt*0.6,v=>v.toFixed(dg));
  el.innerHTML=r.length?`Check against MT5 (${tfName(TERM.tf)} candle ${fdt(new Date(I.t*1000))}): ${r.join(' · ')}`:'';
}
function termSetup(cd){
  const el=$('#tsetup');if(!el)return;const f=cd.feed||{},hd=f.historyDone||{};
  if(f.connected&&f.alive){el.innerHTML=`<p class="small muted" style="margin:0">${icon('candles')} <b>TEMPOFX Chart Feed connected</b>${f.version?' · v'+esc(f.version):''} · history sent: ${TFS.map(([m,l])=>`${l} ${hd[m]?'✓':'…'}`).join(' ')} · <button class="linkbtn" data-act="cfsetup">Setup steps</button></p>`;return}
  el.innerHTML=cfSetupHTML(f);
}
function cfSetupHTML(f){
  const k=f.key;
  return `<section class="card cfsetup"><div class="ch"><h2>${icon('candles')} Add the TEMPOFX Chart Feed</h2><span class="sp"></span><span class="chip ${f.connected?'amb':'mut'}">${f.connected?'Not sending · last '+since(f.receivedAt):'Not set up'}</span></div>
  <p class="small" style="margin-top:0">For <b>M1</b>, <b>tick volume</b> and <b>second-by-second Bid/Ask</b>, add this small MT5 add-on. It is <b>read-only</b>: it contains no trading code, cannot see your balance or trades, and its key can only send prices. Your Bridge and Trader stay exactly as they are.</p>
  <ol class="small cfsteps">
   <li><b>Create your Chart Feed key</b> ${k?`<span class="muted">(current key ends in …${esc(k.hint)})</span>`:''}<br><button class="btn sm pri" data-act="ckey">${k?'Create a new key':'Create Chart Feed key'}</button><span id="ckeyout"></span></li>
   <li><b>Download</b> <a href="/downloads/TEMPOFX_ChartFeed.mq5" download>TEMPOFX_ChartFeed.mq5</a> on your laptop and put it in MT5's <b>MQL5 → Experts</b> folder (File → Open Data Folder).</li>
   <li>In MetaEditor, open it and press <b>Compile</b>. It must say <b>0 errors</b>.</li>
   <li>In MT5 open a <b>new</b> EURUSD chart (File → New Chart). Drag <b>TEMPOFX_ChartFeed</b> onto it and paste the key into <b>Inputs</b>. Keep the Bridge and Trader on their own charts.</li>
  </ol></section>`;
}
function termStatus(){
  const f=TERM.feed,s=f&&f.status,el=$('#tstatus');if(!el)return;
  const fs=feedState(TERM.quote),D0=TERM.data;
  let h=`<span class="fstate ${fs.k}" title="${esc(fs.t)}">${fs.label}</span><span class="small muted fsdesc">${esc(fs.t)}</span>`;
  if(s){const online=s.last_poll_at&&Date.now()-new Date(s.last_poll_at)<60000,analysing=s.state==='running'&&s.last_tick_at&&Date.now()-new Date(s.last_tick_at)<7*60000;
    const c=(ok,t)=>`<span class="chip ${ok===true?'':ok===false?'neg':'mut'}"><span class="dot ${ok===true?'on':ok===false?'err':'off'}" style="width:8px;height:8px"></span>${t}</span>`;
    h+=`<span class="chip ${s.account_type==='Demo'?'amb':'neg'}">${s.account_type==='Demo'?'DEMO':'LIVE · real money'}</span>${c(s.state==='running'?true:s.state==='stopped'?false:null,'Bot '+(STATE_LABEL[s.state]||s.state).toLowerCase())}${c(analysing?true:s.state==='running'?false:null,analysing?'Analysing every M5 close':s.state==='running'?'Waiting for the Trader':'Not analysing')}${c(online?true:false,online?'MT5 Trader online':'MT5 Trader offline')}${c(D0&&D0.feed&&D0.feed.alive?true:D0&&D0.feed&&D0.feed.connected?false:null,D0&&D0.feed&&D0.feed.connected?(D0.feed.alive?'Chart Feed online':'Chart Feed offline'):'Chart Feed not set up')}`}
  el.innerHTML=h;
}

/* ---------- drawings: each member's own, saved to their account ---------- */
const DCOL=['#3B82F6','#1DBF73','#E5484D','#F59E0B','#8B5CF6','#64748B'];
const FIBS=[0,0.236,0.382,0.5,0.618,0.786,1];
const DTOOLS=[['cursor','Select and move','dcur'],['hline','Horizontal line','dhl'],['trend','Trend line','dtr'],['rect','Rectangle','drect'],['zone','Support / resistance zone','dzone'],['fib','Fibonacci retracement','dfib'],['text','Text note','dtext']];
function dGeo(){const C=TERM.charts,el=$('#tc-main');if(!C||!el)return null;const ts=C.main.timeScale();return{w:ts.width(),h:el.clientHeight-ts.height()}}
const lx=l=>TERM.charts.main.timeScale().logicalToCoordinate(l);
function tToX(t){const B=TERM.data&&TERM.data.bars;if(!B||!B.length)return null;const sec=TERM.tf*60,n=B.length;
  if(t<=B[0].t)return lx((t-B[0].t)/sec);if(t>=B[n-1].t)return lx(n-1+(t-B[n-1].t)/sec);
  let lo=0,hi=n-1;while(hi-lo>1){const m=(lo+hi)>>1;if(B[m].t<=t)lo=m;else hi=m}
  return lx(lo+Math.min(1,(t-B[lo].t)/Math.min(sec,B[lo+1].t-B[lo].t)))}
function xToT(x){const B=TERM.data&&TERM.data.bars;if(!B||!B.length)return null;const l=TERM.charts.main.timeScale().coordinateToLogical(x);if(l==null)return null;const sec=TERM.tf*60,n=B.length;
  if(l<=0)return Math.round(B[0].t+l*sec);if(l>=n-1)return Math.round(B[n-1].t+(l-(n-1))*sec);
  const i=Math.floor(l);return Math.round(B[i].t+(l-i)*Math.min(sec,B[i+1].t-B[i].t))}
const pToY=p=>TERM.charts.c.priceToCoordinate(p),yToP=y=>{const p=TERM.charts.c.coordinateToPrice(y);return p==null?null:+(+p).toFixed((TERM.data?TERM.data.digits:5)+1)};
function drawSetup(){
  const svg=$('#tdraw');if(!svg||svg.dataset.on)return;svg.dataset.on='1';
  svg.addEventListener('pointerdown',dDown);svg.addEventListener('pointermove',dMove);svg.addEventListener('pointerup',dUp);svg.addEventListener('pointercancel',()=>{TERM.draw.drag=null;if(TERM.draw.draft&&!TERM.draw.draft.waiting)TERM.draw.draft=null;drawRender()});
  svg.addEventListener('dblclick',e=>{const g=e.target.closest('[data-id]');const it=g&&TERM.draw.items.find(x=>x.id===g.dataset.id);if(it&&it.kind==='text')drawTextSheet(it)});
}
function dPt(e){const r=$('#tdraw').getBoundingClientRect();return{x:e.clientX-r.left,y:e.clientY-r.top}}
function dDown(e){
  const D=TERM.draw,pt=dPt(e),svg=$('#tdraw');if(!TERM.data||!TERM.data.bars.length)return;
  if(D.tool!=='cursor'){
    e.preventDefault();const t=xToT(pt.x),p=yToP(pt.y);if(t==null||p==null)return;
    if(D.tool==='hline'){drawCreate('hline',{p});return}
    if(D.tool==='text'){drawTextSheet(null,{t,p});return}
    if(D.draft&&D.draft.waiting){D.draft.b={t,p};drawFinish();return}
    D.draft={kind:D.tool,a:{t,p},b:{t,p},x0:pt.x,y0:pt.y,waiting:false};try{svg.setPointerCapture(e.pointerId)}catch(x){}drawRender();return}
  const g=e.target.closest('[data-id]');if(!g)return;
  e.preventDefault();e.stopPropagation();
  const it=D.items.find(x=>x.id===g.dataset.id);if(!it)return;
  D.downAt=Date.now();D.sel=it.id;D.drag={id:it.id,h:e.target.dataset.h!=null?+e.target.dataset.h:null,x0:pt.x,y0:pt.y,orig:JSON.parse(JSON.stringify(it.data)),moved:false};
  try{svg.setPointerCapture(e.pointerId)}catch(x){}drawRender();drawBar();
}
function dMove(e){
  const D=TERM.draw;if(!D.draft&&!D.drag)return;const pt=dPt(e);
  if(D.draft){const t=xToT(pt.x),p=yToP(pt.y);if(t!=null&&p!=null){D.draft.b={t,p};drawRender()}return}
  const g=D.drag,dx=pt.x-g.x0,dy=pt.y-g.y0;if(!g.moved&&Math.abs(dx)+Math.abs(dy)<4)return;g.moved=true;
  const it=D.items.find(x=>x.id===g.id);if(!it)return;const n=dMoved(it.kind,g.orig,g.h,dx,dy);if(n)it.data=n;drawRender();
}
function dUp(e){
  const D=TERM.draw,pt=dPt(e);
  if(D.draft&&!D.draft.waiting){if(Math.hypot(pt.x-D.draft.x0,pt.y-D.draft.y0)>8)drawFinish();else{D.draft.waiting=true;drawRender();toast('Now tap the second point')}return}
  if(D.drag){const g=D.drag;D.drag=null;const it=D.items.find(x=>x.id===g.id);if(g.moved&&it)drawSave(it)}
}
function dMoved(kind,o,h,dx,dy){
  const mt=t=>{const x=tToX(t);return x==null?t:(xToT(x+dx)??t)},mp=p=>{const y=pToY(p);return y==null?p:(yToP(y+dy)??p)},n={...o};
  if(kind==='hline'){n.p=mp(o.p);return n}
  if(kind==='zone'){if(h!==1)n.p1=mp(o.p1);if(h!==0)n.p2=mp(o.p2);return n}
  if(kind==='text'){n.t=mt(o.t);n.p=mp(o.p);return n}
  if(h!==1){n.t1=mt(o.t1);n.p1=mp(o.p1)}if(h!==0){n.t2=mt(o.t2);n.p2=mp(o.p2)}return n;
}
function drawFinish(){const D=TERM.draw,d=D.draft;D.draft=null;if(!d)return;
  const data=d.kind==='zone'?{p1:d.a.p,p2:d.b.p}:{t1:d.a.t,p1:d.a.p,t2:d.b.t,p2:d.b.p};
  if(d.kind!=='zone'&&d.a.t===d.b.t&&d.a.p===d.b.p){drawRender();return}
  drawCreate(d.kind,data)}
let dTmp=0;
async function drawCreate(kind,data){
  const D=TERM.draw,sym=D.symbol;if(!sym)return;data={...data,color:D.color};
  const it={id:'tmp'+(++dTmp),kind,data,saving:true};D.items.push(it);D.sel=it.id;D.tool='cursor';drawBar();drawRender();
  try{const r=await api('POST','/api/chart/drawings',{symbol:sym,kind,data});Object.assign(it,{id:r.item.id,data:r.item.data,saving:false});if(D.sel&&D.sel.startsWith('tmp'))D.sel=it.id;drawRender();drawBar()}
  catch(e){D.items=D.items.filter(x=>x!==it);D.sel=null;drawRender();drawBar();toast(e.message||'The drawing could not be saved')}
}
async function drawSave(it){if(String(it.id).startsWith('tmp'))return;
  try{const r=await api('PUT','/api/chart/drawings/'+it.id,{data:it.data});it.data=r.item.data;drawRender()}catch(e){toast(e.message||'The change could not be saved');drawLoad(TERM.draw.symbol,true)}}
async function drawLoad(symbol,force){
  const D=TERM.draw;if(D.symbol===symbol&&!force)return;D.symbol=symbol;
  try{const r=await api('GET','/api/chart/drawings?symbol='+encodeURIComponent(symbol));if(D.symbol!==symbol)return;D.items=r.items.map(x=>({id:x.id,kind:x.kind,data:x.data}));if(!D.items.some(x=>x.id===D.sel))D.sel=null;drawRender();drawBar()}catch(e){}
}
function drawTextSheet(it,at){
  TERM.draw.textAt=at||null;TERM.draw.textId=it?it.id:null;
  openSheet(`<h2>${it?'Edit note':'Add a note to the chart'}</h2><div class="field"><label for="dtxt">Text (up to 140 characters)</label><input id="dtxt" maxlength="140" autocomplete="off" value="${it?esc(it.data.text):''}"></div><div class="tools" style="margin-top:12px"><button class="btn pri" data-act="dtextsave">Save note</button><button class="btn" data-act="close">Cancel</button></div>`);
  const i=$('#dtxt');if(i){i.focus();i.select()}
}
function drawBar(){
  const D=TERM.draw,bar=$('#tdtools');if(!bar)return;
  for(const b of bar.querySelectorAll('[data-act=dtool]')){const on=b.dataset.k===D.tool;b.classList.toggle('on',on);b.setAttribute('aria-pressed',on)}
  for(const b of bar.querySelectorAll('[data-act=dcolor]')){const on=b.dataset.c===D.color;b.classList.toggle('on',on);b.setAttribute('aria-pressed',on)}
  const del=bar.querySelector('[data-act=ddel]');if(del)del.disabled=!D.sel;
  const cnt=$('#tdcount');if(cnt)cnt.textContent=D.items.length?D.items.length+' saved':'';
  const svg=$('#tdraw');if(svg)svg.classList.toggle('drawing',D.tool!=='cursor');
  const hint=$('#tdhint');if(hint)hint.textContent=D.tool==='cursor'?(D.sel?(innerWidth<600?'Drag to move · the bin button deletes it':'Drag to move · drag a handle to reshape · Delete removes it'):''):D.tool==='hline'?'Tap the price for the line':D.tool==='text'?'Tap where the note goes':'Drag, or tap two points';
}
function drawShape(it,G,sel){
  const k=it.kind,d=it.data,col=COLORS_OK(d.color),dg=TERM.data.digits,f=v=>(+v).toFixed(dg),W=G.w;let s='',hit='',hs=[];
  const H=(x,y,i)=>hs.push(`<circle class="dh" data-h="${i}" cx="${x}" cy="${y}" r="7" fill="var(--card)" stroke="${col}" stroke-width="2"/>`);
  if(k==='hline'){const y=pToY(d.p);if(y==null)return'';s=`<line x1="0" y1="${y}" x2="${W}" y2="${y}" stroke="${col}" stroke-width="1.5"/><text x="${W-6}" y="${y-5}" text-anchor="end" fill="${col}" class="dlab">${d.label?esc(d.label)+' · ':''}${f(d.p)}</text>`;hit=`<line class="hit" x1="0" y1="${y}" x2="${W}" y2="${y}"/>`;if(sel)H(W/2,y,0)}
  else if(k==='zone'){const y1=pToY(d.p1),y2=pToY(d.p2);if(y1==null||y2==null)return'';const a=Math.min(y1,y2),b=Math.max(y1,y2);s=`<rect x="0" y="${a}" width="${W}" height="${Math.max(1,b-a)}" fill="${col}" fill-opacity=".13"/><line x1="0" y1="${y1}" x2="${W}" y2="${y1}" stroke="${col}" stroke-dasharray="5 4"/><line x1="0" y1="${y2}" x2="${W}" y2="${y2}" stroke="${col}" stroke-dasharray="5 4"/><text x="8" y="${a+13}" fill="${col}" class="dlab">${d.label?esc(d.label)+' · ':'Zone '}${f(Math.min(d.p1,d.p2))}–${f(Math.max(d.p1,d.p2))}</text>`;hit=`<line class="hit" x1="0" y1="${y1}" x2="${W}" y2="${y1}"/><line class="hit" x1="0" y1="${y2}" x2="${W}" y2="${y2}"/>`;if(sel){H(W/2,y1,0);H(W/2,y2,1)}}
  else if(k==='text'){const x=tToX(d.t),y=pToY(d.p);if(x==null||y==null)return'';const w=Math.min(260,8+d.text.length*7.2);s=`<rect x="${x}" y="${y-18}" width="${w}" height="24" rx="6" fill="var(--card)" stroke="${col}"/><text x="${x+7}" y="${y-2}" fill="${col}" class="dtxt">${esc(d.text)}</text>`;hit=`<rect class="hitf" x="${x}" y="${y-18}" width="${w}" height="24"/>`}
  else{const x1=tToX(d.t1),y1=pToY(d.p1),x2=tToX(d.t2),y2=pToY(d.p2);if([x1,y1,x2,y2].some(v=>v==null))return'';
    if(k==='trend'){s=`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${col}" stroke-width="2"/>`;hit=`<line class="hit" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`}
    else if(k==='rect'){const x=Math.min(x1,x2),y=Math.min(y1,y2);s=`<rect x="${x}" y="${y}" width="${Math.abs(x2-x1)}" height="${Math.abs(y2-y1)}" fill="${col}" fill-opacity=".12" stroke="${col}" stroke-width="1.5"/>`;hit=`<rect class="hit" x="${x}" y="${y}" width="${Math.abs(x2-x1)}" height="${Math.abs(y2-y1)}" fill="none"/>`}
    else if(k==='fib'){const L=Math.min(x1,x2);s=`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${col}" stroke-dasharray="3 4"/>`;
      for(const lv of FIBS){const p=d.p2-(d.p2-d.p1)*lv,y=pToY(p);if(y==null)continue;s+=`<line x1="${L}" y1="${y}" x2="${W}" y2="${y}" stroke="${col}" stroke-opacity="${lv===0||lv===1?1:.75}"/><text x="${L+4}" y="${y-3}" fill="${col}" class="dlab">${(lv*100).toFixed(1)}% · ${f(p)}</text>`;hit+=`<line class="hit" x1="${L}" y1="${y}" x2="${W}" y2="${y}"/>`}
      hit+=`<line class="hit" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`}
    if(sel){H(x1,y1,0);H(x2,y2,1)}}
  return `<g data-id="${esc(it.id)}" class="dg${sel?' sel':''}">${s}${hit}${hs.join('')}</g>`;
}
const COLORS_OK=c=>DCOL.includes(c)||/^#[0-9a-fA-F]{6}$/.test(c||'')?c:'#3B82F6';
function drawRender(){
  const svg=$('#tdraw'),D=TERM.draw;if(!svg)return;
  if(!TERM.charts||!TERM.data||!TERM.data.bars.length||TERM.replay){svg.innerHTML='';return}
  const G=dGeo();if(!G||G.w<=0)return;
  let h=`<defs><clipPath id="tdclip"><rect x="0" y="0" width="${G.w}" height="${G.h}"/></clipPath></defs><g clip-path="url(#tdclip)">`;
  for(const it of D.items)if(it.id!==D.sel)h+=drawShape(it,G,false);
  const si=D.items.find(x=>x.id===D.sel);if(si)h+=drawShape(si,G,true); // the selected drawing and its handles stay on top
  if(D.draft){const d=D.draft;h+=drawShape({id:'draft',kind:d.kind,data:d.kind==='zone'?{p1:d.a.p,p2:d.b.p,color:D.color}:{t1:d.a.t,p1:d.a.p,t2:d.b.t,p2:d.b.p,color:D.color}},G,true)}
  svg.innerHTML=h+'</g>';
}
// Redraw drawings whenever the chart's scale moves (scrolling, zooming, autoscale).
function drawWatch(sess){
  if(sess!==TERM.sess)return;
  const C=TERM.charts,D0=TERM.data;
  if(C&&D0&&D0.bars.length&&(TERM.draw.items.length||TERM.draw.draft)&&document.visibilityState==='visible'){
    const ref=D0.bars[D0.bars.length-1].c,ts=C.main.timeScale(),k=[C.c.priceToCoordinate(ref),C.c.priceToCoordinate(ref*1.001),ts.logicalToCoordinate(0),ts.width()].join();
    if(k!==TERM.draw.key){TERM.draw.key=k;drawRender()}}
  requestAnimationFrame(()=>drawWatch(sess));
}
document.addEventListener('keydown',e=>{if(route()!=='live-trading'||typing())return;const D=TERM.draw;
  if(e.key==='Escape'){D.draft=null;D.tool='cursor';D.sel=null;drawRender();drawBar()}
  else if((e.key==='Delete'||e.key==='Backspace')&&D.sel){e.preventDefault();ACT.ddel()}});
function decSteps(d){
  const a=d.analysis||{},L=[],n5=v=>v==null?'—':(+v).toFixed(5);
  if(a.h1)L.push(['Analysing H1',a.h1.reason+(a.h1.ma!=null?` · MA ${n5(a.h1.ma)} · RSI ${a.h1.rsi??'—'}`:''),a.h1.ok]);
  if(a.m15)L.push(['Confirming M15',a.m15.reason+(a.m15.ma!=null?` · MA ${n5(a.m15.ma)} · RSI ${a.m15.rsi??'—'} · ATR ${n5(a.m15.atr)}`:''),a.m15.ok]);
  if(a.m5)L.push(['Checking M5',a.m5.reason,a.m5.ok]);
  if(d.side&&d.outcome!=='no_setup'){if(d.spread_pips!=null)L.push(['Checking spread',(+d.spread_pips).toFixed(1)+' pips',!/Spread/.test(d.reason)]);
    if(d.outcome==='rejected'||d.outcome==='blocked')L.push(['Checking risk limits',d.reason,false]);
    else{L.push(['Checking risk limits','Within daily loss, drawdown and position limits',true]);if(d.volume!=null)L.push(['Calculating lot size',`${(+d.volume).toFixed(2)} lots · risk ${money(+d.risk_money)} · SL ${n5(d.sl)} · TP ${n5(d.tp)}`,true])}}
  return L;
}
function termFeed(){
  const el=$('#tfeed'),f=TERM.feed;if(!el||!f)return;const ds=f.decisions||[];const cnt=$('#tfeedn');if(cnt)cnt.textContent=ds.length?'latest '+ds.length:'';
  const evs=(f.events||[]).map(x=>({t:new Date(x.created_at),html:`<div class="fi ev"><b>${esc(x.action.replace(/_/g,' '))}</b>${x.detail?' — '+esc(x.detail):''}</div>`}));
  const closes=(D.real?D.trades:[]).filter(t=>isBotTrade(t)&&Date.now()-t.close<3*864e5).map(t=>({t:t.close,html:`<div class="fi ${t.net>=0?'okk':'bad'}"><b>Trade closed</b> · ${t.side} ${t.lot.toFixed(2)} ${esc(t.sym)} · ${t.res} · ${money(t.net,1)}</div>`}));
  let full=0;const items=ds.map(d=>{const out=d.outcome;if(out==='no_setup'&&full++>0)return{t:new Date(d.created_at),html:`<div class="fi ns"><div class="fh"><span>No setup · ${esc(d.reason)}</span><span class="sp"></span><span class="small">${fdt(new Date(d.created_at))}</span></div></div>`};const L=decSteps(d);const head=out==='no_setup'?'No setup — waiting':out==='rejected'?'Setup rejected':out==='blocked'?'Blocked':out==='order'?'Trade submitted to MT5':out==='filled'?'Trade opened':'Order failed';
    return{t:new Date(d.created_at),html:`<div class="fi ${out==='filled'?'okk':out==='failed'||out==='blocked'?'bad':out==='rejected'?'warn':''}"><div class="fh"><b>${head}</b>${d.side?` <span class="side-b ${d.side}">${d.side}</span>`:''}<span class="sp"></span><span class="small muted">${fdt(new Date(d.created_at))}</span></div><ul>${L.map(([k,v,ok])=>`<li class="${ok?'y':'n'}"><span>${ok?'✓':'✗'}</span><span><b>${k}:</b> ${esc(v)}</span></li>`).join('')}${out==='filled'?`<li class="y"><span>✓</span><span><b>Trade opened:</b> order #${esc(d.id)} · position ${esc(d.ticket||'')} at ${d.fill_price!=null?(+d.fill_price).toFixed(5):'—'}</span></li>`:''}${out==='failed'?`<li class="n"><span>✗</span><span><b>MT5:</b> ${esc(d.exec_message||'')}</span></li>`:''}</ul></div>`}});
  const all=[...items,...evs,...closes].sort((a,b)=>b.t-a.t).slice(0,40);
  el.innerHTML=all.length?all.map(x=>x.html).join(''):`<div class="empty"><span class="ei">${icon('bot')}</span><p>No bot events yet. When the bot is running, each closed M5 candle adds a real entry here: what it checked, what it found and what it did.</p></div>`;
}
function termAnalysis(){
  const el=$('#tanalysis'),A=TERM.feed&&TERM.feed.analysis;if(!el)return;
  if(!A){el.innerHTML='<p class="muted small" style="margin:0">No analysis yet. It appears after the TEMPOFX Trader sends its first closed M5 candle.</p>';return}
  const row=(tf,x,extra)=>x?`<div class="tfc"><div class="h"><span class="muted small" style="font-weight:700">${tf}</span><span class="chip ${x.ok?'':'mut'}">${x.ok?icon('check')+'Pass':'Waiting'}</span></div><span class="small">${esc(x.reason)}</span><span class="small muted">${extra}</span></div>`:`<div class="tfc"><div class="h"><span class="muted small" style="font-weight:700">${tf}</span><span class="chip mut">Not reached</span></div><span class="small muted">Checked only after the timeframe above passes.</span></div>`;
  const n5=v=>v==null?'—':(+v).toFixed(5);
  el.innerHTML=`<div class="kvlist small" style="margin-bottom:10px"><div><span>Analysed at</span><b>${fdt(new Date(A.at))} (${since(A.at)})</b></div><div><span>Direction (H1)</span><b class="${A.h1&&A.h1.bias==='BUY'?'pos':A.h1&&A.h1.bias==='SELL'?'neg':''}">${A.h1&&A.h1.bias?A.h1.bias==='BUY'?'Bullish':'Bearish':'Unclear'}</b></div><div><span>Spread then</span><b>${A.spreadPips} pips</b></div><div><span>Result</span><b>${A.side?A.side+' setup':esc(A.stage==='h1'?'Waiting for H1':A.stage==='m15'?'Waiting for M15':'Waiting for M5')}</b></div></div>
  <div class="tf">${row('H1 · direction',A.h1,A.h1?`MA ${n5(A.h1.ma)} · slope ${n5(A.h1.slope)} · RSI ${A.h1.rsi??'—'} · ${esc(A.h1.structure||'')}`:'')}${row('M15 · pullback',A.m15,A.m15?`MA ${n5(A.m15.ma)} · RSI ${A.m15.rsi??'—'} (extreme ${A.m15.rsiExtreme??'—'}) · ATR ${n5(A.m15.atr)}`:'')}${row('M5 · entry',A.m5,A.m5?`Trigger ${n5(A.m5.level)} · RSI ${A.m5.rsi??'—'}`:'')}</div>`;
}
async function termReplay(id){
  const t=D.trades.find(x=>String(x.id)===String(id));if(!t||!TERM.charts)return;
  const span=Math.max(3*3600,(t.close-t.open)/1000),from=Math.floor(t.open/1000-span),to=Math.floor(t.close/1000+span/2);
  try{const cd=await api('GET',`/api/terminal/candles?tf=5&from=${from}&to=${to}`);TERM.tf=5;TERM.replay=t;
    document.querySelectorAll('[data-act=ttf]').forEach(b=>b.classList.toggle('on',+b.dataset.v===5));
    const r=$('#treplay');if(r)r.innerHTML=`<div class="demo" style="margin:0 0 10px"><span class="tag">REPLAY</span><span>${t.side} ${t.lot.toFixed(2)} ${esc(t.sym)} · ${fdt(t.open)} → ${fdt(t.close)} · ${t.res} · ${money(t.net,1)}</span><button class="btn sm" data-act="tlive">Back to live</button></div>`;
    if(!(cd.bars||[]).length){const m=$('#tmsg');m.hidden=false;m.innerHTML='No stored candles cover this trade. Upload price history on the Backtesting page to replay older trades.';return}
    termDraw({...cd,forming:null},true);window.scrollTo({top:$('#tcard').offsetTop-70,behavior:'smooth'})}catch(e){toast(e.message)}
}

/* ---------- profile photo: pick, check, preview, upload, keep ---------- */
// One file picker that lives outside the page, so it still works if the phone reloads the page while the gallery is open.
const PHOTO_TYPES=['image/jpeg','image/png','image/webp'],PHOTO_EXT=/\.(jpe?g|png|webp)$/i,PHOTO_MAX=10*1024*1024;
function photoInput(){let i=document.getElementById('photoFile');if(!i){i=document.createElement('input');i.type='file';i.id='photoFile';i.accept='image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp';i.hidden=true;i.addEventListener('change',()=>{const f=i.files&&i.files[0];i.value='';if(f)photoPicked(f)});document.body.appendChild(i)}return i}
function photoPicked(f){
  const typeOk=PHOTO_TYPES.includes(f.type)||(!f.type&&PHOTO_EXT.test(f.name));
  if(!typeOk){toast('Please choose a JPG, PNG or WebP photo.');return}
  if(f.size>PHOTO_MAX){toast('That photo is larger than 10 MB. Please choose a smaller one.');return}
  if(f.size<200){toast('That file is empty or damaged.');return}
  const url=URL.createObjectURL(f),im=new Image();
  im.onload=()=>{URL.revokeObjectURL(url);
    if(im.naturalWidth<32||im.naturalHeight<32){toast('That photo is too small.');return}
    const z=Math.min(512,im.naturalWidth,im.naturalHeight),side=Math.min(im.naturalWidth,im.naturalHeight),c=document.createElement('canvas');c.width=c.height=z;
    const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,z,z);x.imageSmoothingQuality='high';
    x.drawImage(im,(im.naturalWidth-side)/2,(im.naturalHeight-side)*(im.naturalHeight>im.naturalWidth?0.25:0.5),side,side,0,0,z,z); // square crop; portraits keep the upper part, where faces usually are
    const done=b=>{if(!b){toast('That photo could not be read. Please try another.');return}S.photo={blob:b,url:URL.createObjectURL(b)};photoSheet()};
    c.toBlob(b=>{if(b&&b.type==='image/webp')done(b);else c.toBlob(done,'image/jpeg',0.88)},'image/webp',0.86)};
  im.onerror=()=>{URL.revokeObjectURL(url);toast('That file is not a photo we can read. Please choose a JPG, PNG or WebP.')};
  im.src=url;
}
function photoSheet(msg,pct){const P=S.photo;if(!P)return;
  openSheet(`<h2>New profile photo</h2><div class="pprev"><span class="av xl"><img alt="Preview of your new photo" src="${P.url}"></span><div><b>${nameTag({...S.user,display_name:displayName()})}</b><p class="small muted" style="margin:4px 0 0">This is how your photo will look across TEMPOFX.</p></div></div>
  ${pct!=null?`<div class="upbar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><i style="width:${pct}%"></i></div><p class="small muted" style="margin:6px 0 0">Uploading… ${pct}%</p>`:''}${msg?`<p class="small neg" style="font-weight:600">${esc(msg)}</p>`:''}
  <div class="tools" style="margin-top:14px"><button class="btn pri" data-act="photosave"${pct!=null?' disabled':''}>Save photo</button><button class="btn" data-act="pickphoto"${pct!=null?' disabled':''}>Choose another</button><button class="btn" data-act="close"${pct!=null?' disabled':''}>Cancel</button></div>`)}
function photoUpload(){const P=S.photo;if(!P)return;
  const x=new XMLHttpRequest();x.open('POST','/api/profile/photo');x.withCredentials=true;x.setRequestHeader('Content-Type',P.blob.type);
  photoSheet(null,0);
  x.upload.onprogress=e=>{if(e.lengthComputable){const p=Math.round(e.loaded/e.total*100),bar=document.querySelector('.upbar');if(bar){bar.firstElementChild.style.width=p+'%';bar.setAttribute('aria-valuenow',p);bar.nextElementSibling.textContent='Uploading… '+p+'%'}}};
  x.onload=()=>{let j=null;try{j=JSON.parse(x.responseText)}catch(e){}
    if(x.status===200&&j&&j.user){S.user=j.user;URL.revokeObjectURL(P.url);S.photo=null;closeSheet();render();toast('Profile photo saved');loadActivity()}
    else if(x.status===401)showAuth('login');else photoSheet((j&&j.error)||'The upload failed. Please try again.')};
  x.onerror=()=>photoSheet('No connection. Check your internet and try again.');
  x.send(P.blob)}
// If a photo cannot load (deleted or offline), show the member's initials instead of a broken image.
document.addEventListener('error',e=>{const t=e.target;if(t&&t.classList&&t.classList.contains('avimg')){const s=document.createElement('span');s.textContent=t.dataset.ini||'T';t.replaceWith(s)}},true);

/* ---------- 24/5 market clock (computed on the server from the Forex week and each centre's own clock) ---------- */
const TZN=(()=>{try{return new Intl.DateTimeFormat('en-GB',{timeZoneName:'short'}).formatToParts(new Date()).find(x=>x.type==='timeZoneName').value}catch(e){return 'local'}})();
async function loadMarket(){if(S.loading.mkt)return;S.loading.mkt=1;try{S.mkt=await api('GET','/api/market');S.mkt._got=Date.now();paintMarket()}catch(e){}finally{S.loading.mkt=0}}
const hmT=d=>pad(d.getHours())+':'+pad(d.getMinutes());
const dayT=d=>{const t=new Date(),y=new Date(+t-DAY),m=new Date(+t+DAY);const same=(a,b)=>a.toDateString()===b.toDateString();return same(d,t)?'Today':same(d,m)?'Tomorrow':same(d,y)?'Yesterday':d.toLocaleDateString('en-GB',{weekday:'short',day:'numeric',month:'short'})};
function untilT(iso){let m=Math.max(0,Math.round((new Date(iso)-Date.now())/60000));const d=Math.floor(m/1440),h=Math.floor(m%1440/60),mm=m%60;return d?`${d} d ${h} h`:h?`${h} h ${mm} min`:`${mm} min`}
// LIVE / DELAYED / OFFLINE / MARKET CLOSED for the price feed shown on the chart.
function feedState(q){const M=S.mkt,now=Date.now()+(TERM.skew||0);
  if(M&&!M.open)return{k:'closed',label:'MARKET CLOSED',t:'The Forex market is closed for the weekend'+(M.opensAt?'. Reopens '+dayT(new Date(M.opensAt))+' '+hmT(new Date(M.opensAt))+' '+TZN:'')+'.'};
  if(!q)return{k:'offline',label:'OFFLINE',t:'No prices from MT5 yet. Start the TEMPOFX Trader or the Chart Feed in MT5.'};
  if(TERM.netErr)return{k:'delayed',label:'DELAYED',t:'Reconnecting to TEMPOFX… prices on screen may be out of date.'};
  const age=Math.max(0,(now-Date.parse(q.receivedAt||q.at))/1000),fresh=q.source==='feed'?30:90,still=q.movedAt?(now-Date.parse(q.movedAt))/1000:0,tickAge=q.tickAt?(now-Date.parse(q.tickAt))/1000:0;
  if(age<fresh&&q.brokerConnected===false)return{k:'delayed',label:'DELAYED',t:'MT5 has lost its connection to the broker. Prices shown are the last ones received.'};
  if(age<fresh&&tickAge>300)return{k:'delayed',label:'DELAYED',t:'No new price from the broker for '+ago(tickAge).replace(' ago','')+'.'};
  if(age<fresh&&still>=900)return{k:'delayed',label:'DELAYED',t:'MT5 is connected but the price has not changed for '+ago(still).replace(' ago','')+' — possibly a broker holiday or a feed problem.'};
  if(age<fresh)return{k:'live',label:'LIVE',t:(q.source==='feed'?'Chart Feed':'TEMPOFX Trader')+' · live prices from your broker\'s MT5.'};
  if(age<900)return{k:'delayed',label:'DELAYED',t:'Last price from MT5 '+ago(age)+'. MT5 may be reconnecting.'};
  return{k:'offline',label:'OFFLINE',t:'No price from MT5 for '+ago(age).replace(' ago','')+'. MT5 or the computer running it is off.'}}
function mTimeline(M){
  const d0=new Date();d0.setHours(0,0,0,0);const a=+d0,b=a+DAY,x=t=>Math.max(0,Math.min(100,(t-a)/DAY*100));
  const rows=[['asian','Asian'],['london','London'],['ny','New York']].map(([k,l])=>{const bands=(M.windows||[]).filter(w=>w.session===k&&+new Date(w.to)>a&&+new Date(w.from)<b).map(w=>{const f=x(+new Date(w.from)),t=x(+new Date(w.to));return `<span class="mb ${k}" style="left:${f}%;width:${Math.max(.6,t-f)}%" title="${l}: ${hmT(new Date(w.from))}–${hmT(new Date(w.to))} ${TZN}"></span>`}).join('');
    return `<div class="mtr"><span class="ml">${l}</span><span class="mtrack">${bands||'<span class="mnone">closed</span>'}</span></div>`}).join('');
  const now=x(Date.now());
  return `<div class="mtl" role="img" aria-label="Today's Forex sessions in your time (${TZN})">${rows}<div class="mtr"><span class="ml"></span><span class="mtrack mticks">${[0,6,12,18,24].map(h=>`<span style="left:${h/24*100}%">${pad(h%24)}:00</span>`).join('')}<i class="mnow" style="left:${now}%"></i></span></div></div>`}
function marketCard(compact){
  const M=S.mkt;
  if(!M){if(!S.loading.mkt)setTimeout(loadMarket,0);return `<section class="card mkt" id="mktcard"><div class="ch"><h2>Forex market</h2><span class="sp"></span><span class="chip mut">Loading…</span></div></section>`}
  const ex=M.execution,pr=M.price,acc=ACC(),dig=pr&&pr.bid>20?3:5;
  const when=M.open?M.closesAt:M.opensAt,wd=when&&new Date(when);
  const feed=!acc?'Connect MT5 to see your broker\'s prices':!pr?'No prices yet — start the TEMPOFX Trader in MT5':
    pr.state==='fresh'?`${esc(pr.symbol||'')} ${(+pr.bid).toFixed(dig)} / ${(+pr.ask).toFixed(dig)}`:
    pr.state==='stale'?`Price not moving for ${since(pr.movedAt).replace(' ago','')} — possible broker holiday or feed problem`:
    `Last price ${since(pr.receivedAt)}`;
  const feedK=!pr?'mut':pr.state==='fresh'?(M.open?'pos':'mut'):pr.state==='stale'?'neg':'mut';
  const exT=!acc?'No MT5 account connected':ex&&ex.traderOnline?`Ready · MT5 Trader ${esc(ex.traderVersion||'')} online`:M.open?'Unavailable · MT5 Trader is not running':'MT5 Trader offline (normal while the market is closed)';
  const exK=ex&&ex.traderOnline?'pos':M.open&&acc?'neg':'mut';
  const notes=[];
  if(!M.open)notes.push('Weekend: no trading. News, results, reports and the platform stay available. The bot prepares again for the next opening.');
  if(M.justOpened)notes.push('The week has just opened. Spreads are often wide in the first hour, so MTF v2 waits.');
  if(M.closingSoon)notes.push('The week closes soon. MTF v2 opens no new trades in the last two hours and closes its trades before the weekend.');
  if(acc&&M.open&&!(ex&&ex.traderOnline))notes.push('Bot execution needs MT5 running with the TEMPOFX Trader. When your laptop is off, nothing can be executed. A Windows VPS (a computer in a data centre that stays on) will keep it running 24/5 — I\'ll explain it when we reach that step.');
  return `<section class="card mkt${compact?' compact':''}" id="mktcard" aria-live="polite">
  <div class="ch"><h2>Forex market</h2><span class="sp"></span><span class="mstate ${M.open?'open':'closed'}">${M.open?'Market open':'Market closed'}</span></div>
  <div class="mgrid">
   <div><span>Session now</span><b>${esc(M.session.name)}</b><small>${M.open?'24/5 · Monday to Friday':'Reopens for the new week'}</small></div>
   <div><span>${M.open?'Week closes':'Reopens'}</span><b>${wd?dayT(wd)+' '+hmT(wd):'—'} <small class="muted">${TZN}</small></b><small data-until="${esc(when||'')}">${when?'in '+untilT(when):''}</small></div>
   <div><span>Price feed</span><b class="${feedK}">${feed}</b><small>${pr&&pr.state==='fresh'&&M.open?'Live from MT5':pr?'From your broker\'s MT5':''}</small></div>
   <div><span>Bot execution</span><b class="${exK}">${exT}</b><small>${ex&&ex.lastPollAt&&!ex.traderOnline?'Last seen '+since(ex.lastPollAt):''}</small></div>
  </div>
  ${mTimeline(M)}
  ${notes.length?`<ul class="mnotes small">${notes.map(n=>`<li>${n}</li>`).join('')}</ul>`:''}
  ${compact?`<p class="small muted mfoot">${esc(M.rule)} <a href="#news">Market hours &amp; calendar</a></p>`:`<p class="small muted mfoot">${esc(M.rule)} Daylight saving is automatic: ${M.centres.map(c=>`${esc(c.name)} ${esc(c.offset)}${c.summer?' (summer time)':''}`).join(' · ')}.</p>`}
  </section>`}
function paintMarket(){const el=$('#mktcard');if(el&&!typing())el.outerHTML=marketCard(el.classList.contains('compact'));if(route()==='live-trading')termStatus()}
setInterval(()=>{if(!S.user||document.visibilityState!=='visible')return;
  const M=S.mkt,edge=M&&(M.open?M.closesAt:M.opensAt);if(!M||Date.now()-M._got>60000||(edge&&Date.now()>=+new Date(edge)))loadMarket();
  else for(const e of document.querySelectorAll('[data-until]'))if(e.dataset.until)e.textContent='in '+untilT(e.dataset.until)},20000);

/* ---------- News ---------- */
const CURS=['USD','EUR','GBP','JPY','CHF','AUD','CAD','NZD'];
async function loadCal(){if(S.loading.cal)return;S.loading.cal=1;const f=S.calf;
  try{S.cal=await api('GET','/api/news/calendar?days=7&back=1&importance='+f.imp+(f.cur.length?'&currencies='+f.cur.join(','):''))}catch(e){S.cal={error:e.message||'Could not load the calendar'}}
  finally{S.loading.cal=0;if(route()==='news'&&!typing())render()}}
const IMP=['None','Low','Medium','High'];
function calNum(v){return v==null?'—':Math.abs(v)>=1000?(+v).toLocaleString('en-US',{maximumFractionDigits:1}):String(+(+v).toFixed(3))}
function calTable(){
  const C=S.cal;if(!C)return '<p class="muted small">Loading the calendar…</p>';
  if(C.error)return `<div class="empty"><p>${esc(C.error)}</p><button class="btn sm" data-act="calreload">Try again</button></div>`;
  if(!C.stored)return `<div class="empty"><span class="ei">${icon('news')}</span><h3>The economic calendar arrives from MT5</h3><p>TEMPOFX uses MetaTrader 5's own economic calendar — real scheduled releases with actual, forecast and previous figures. It is uploaded by the founder's TEMPOFX Trader 1.2. Nothing has been uploaded yet, so nothing is shown. No events are made up.</p>${S.owner?'<a class="btn pri" href="#bot">Install Trader 1.2</a>':''}</div>`;
  if(!C.items.length)return `<div class="empty"><p>No events match these filters in the next 7 days.</p></div>`;
  let last='',rows='';
  for(const e of C.items){const d=new Date(e.t),day=dayT(d);if(day!==last){rows+=`<tr class="cday"><td colspan="6" data-l="">${day} · ${d.toLocaleDateString('en-GB',{day:'numeric',month:'long'})}</td></tr>`;last=day}
    const past=d<new Date();
    rows+=`<tr class="${past?'past':''}"><td class="num">${hmT(d)}</td><td><b>${esc(e.currency)}</b></td><td><span class="imp i${e.importance}" title="${IMP[e.importance]} impact">${IMP[e.importance]}</span></td><td>${e.url?`<a href="${esc(e.url)}" target="_blank" rel="noopener">${esc(e.name)}</a>`:esc(e.name)}</td><td class="r num"><b>${calNum(e.actual)}</b></td><td class="r num muted">${calNum(e.forecast)} / ${calNum(e.previous)}</td></tr>`}
  return `<div class="scroll tall"><table class="stack cal"><thead><tr><th>Time (${TZN})</th><th>Cur.</th><th>Impact</th><th>Event</th><th class="r">Actual</th><th class="r">Forecast / previous</th></tr></thead><tbody>${rows}</tbody></table></div>`}
function pgNews(){
  if(!S.calf)S.calf={imp:2,cur:[]};
  if(!S.cal&&!S.loading.cal)setTimeout(loadCal,0);
  const f=S.calf,C=S.cal;
  return topbar('News','Market hours, the economic calendar and official sources. Real data only.')+marketCard(false)+`<div class="grid">
  <section class="card s12"><div class="ch"><h2>Economic calendar</h2><span class="sp"></span>${C&&C.syncedAt?`<span class="chip mut">MT5 · updated ${since(C.syncedAt)}</span>`:''}</div>
   <div class="filters" role="group" aria-label="Currencies"><button class="${f.cur.length?'':'on'}" data-act="calcur" data-c="">All</button>${CURS.map(c=>`<button class="${f.cur.includes(c)?'on':''}" data-act="calcur" data-c="${c}" aria-pressed="${f.cur.includes(c)}">${c}</button>`).join('')}</div>
   <div class="filters" role="group" aria-label="Impact"><button class="${f.imp===3?'on':''}" data-act="calimp" data-i="3">High impact</button><button class="${f.imp===2?'on':''}" data-act="calimp" data-i="2">Medium and high</button><button class="${f.imp===1?'on':''}" data-act="calimp" data-i="1">All events</button></div>
   ${calTable()}
   <p class="small muted" style="margin:8px 0 0">Source: ${C&&C.source?esc(C.source):'MetaTrader 5 economic calendar'}. Times in your time zone (${TZN}). The bot's news filter stays <b>off</b> until it has been backtested on this calendar and you approve it.</p></section>
  <section class="card s6"><div class="ch"><h2>Central banks</h2><span class="chip mut">Official sources</span></div><p class="small muted" style="margin-top:0">Rate decisions and statements, straight from each central bank. TEMPOFX links to the original; it never rewrites or invents announcements.</p>
   <div class="kvlist small">${[['USD','Federal Reserve','https://www.federalreserve.gov/newsevents/pressreleases.htm'],['EUR','European Central Bank','https://www.ecb.europa.eu/press/pr/html/index.en.html'],['GBP','Bank of England','https://www.bankofengland.co.uk/news'],['JPY','Bank of Japan','https://www.boj.or.jp/en/'],['CHF','Swiss National Bank','https://www.snb.ch/en/'],['AUD','Reserve Bank of Australia','https://www.rba.gov.au/media-releases/'],['CAD','Bank of Canada','https://www.bankofcanada.ca/press/'],['NZD','Reserve Bank of New Zealand','https://www.rbnz.govt.nz/news-and-events']].map(([c,n,u])=>`<div><span>${c}</span><b><a href="${u}" target="_blank" rel="noopener">${n}</a></b></div>`).join('')}</div></section>
  <section class="card s6"><div class="ch"><h2>Headlines</h2><span class="chip amb">Next stage</span></div><p class="small" style="margin-top:0">Forex headlines from reputable publishers will appear here as a title, the publisher and a link to the original article — never copied text.</p><p class="small muted">Until a licensed headline source is connected, this section stays empty rather than showing anything unverified.</p></section>
  </div>`}

/* ---------- Community ---------- */
/* ---------- Community: real members' posts, verified MT5 results, reports and moderation ---------- */
const CM={topic:'',data:null,busy:0,open:null};
const CM_TOPICS=[['','All'],['analysis','Analysis'],['questions','Questions'],['results','Verified results'],['general','General']];
function loadCm(){if(CM.busy)return;CM.busy=1;api('GET','/api/community'+(CM.topic?'?topic='+CM.topic:'')).then(r=>{CM.data=r;if(route()==='community'&&!typing())render()}).catch(e=>toast(e.message)).finally(()=>{CM.busy=0})}
const cmText=t=>esc(t).replace(/\n/g,'<br>');
function cmResult(r){if(!r)return '';const pct=r.returnPct;return `<div class="cmres"><div><small>Trades closed</small><b>${r.trades}</b></div><div><small>Win rate</small><b>${r.winRate}%</b></div><div><small>Return</small><b class="${pct>0?'pos':pct<0?'neg':''}">${pct==null?'—':(pct>0?'+':'')+pct+'%'}</b></div><p class="small muted">${r.period==='week'?'This week':'Month to date'} · ${esc(r.broker)} MT5 ${r.accountType==='Real'?'real':'demo'} account · from MT5 history through the TEMPOFX Bridge, not typed in.</p></div>`}
function cmPost(p,reply){const a=p.author;return `<article class="cmpost${reply?' reply':''}"><header><span class="av sm">${avatarOf({photo:a.photo,display_name:a.name})}</span><div><b>${esc(a.name)}</b>${a.verified?' '+icon('check'):''}${a.badge?` <span class="small muted">${esc(a.badge)}</span>`:''}<small>${since(p.at)}${!reply&&p.topic!=='general'?' · '+esc((CM_TOPICS.find(t=>t[0]===p.topic)||[0,''])[1]):''}</small></div></header>
  <p>${cmText(p.body)}</p>${cmResult(p.result)}
  <footer>${!reply?`<button class="lnk" data-act="cmreplyopen" data-id="${p.id}">Reply${p.replies&&p.replies.length?' ('+p.replies.length+')':''}</button>`:''}${p.mine?'':p.reported?'<span class="small muted">Reported</span>':`<button class="lnk" data-act="cmreport" data-id="${p.id}">Report</button>`}${p.canDelete?`<button class="lnk neg" data-act="cmdel" data-id="${p.id}">${p.mine?'Delete':'Remove'}</button>`:''}${p.reports?`<span class="chip neg">${p.reports} report${p.reports>1?'s':''}</span>`:''}</footer>
  ${!reply?`${(p.replies||[]).map(r=>cmPost(r,true)).join('')}${CM.open===p.id?`<div class="cmreplybox"><textarea id="cmr-${p.id}" rows="2" maxlength="1200" placeholder="Write a reply"></textarea><button class="btn sm pri" data-act="cmreply" data-id="${p.id}">Reply</button></div>`:''}`:''}</article>`}
function pgCommunity(){
  if(!CM.data)setTimeout(loadCm,0);const D0=CM.data;
  return topbar('Community','Talk trading with other TEMPOFX members. Results here come only from MT5.')+`<div class="grid">
  <section class="card s8"><div class="ch"><h2>Start a conversation</h2></div>
   <div class="cmcompose"><textarea id="cm-body" rows="3" maxlength="1200" placeholder="Share an analysis, ask a question, or tell members what you learned"></textarea>
   <div class="tools"><select id="cm-topic" aria-label="Topic"><option value="analysis">Analysis</option><option value="questions">Question</option><option value="general">General</option></select><button class="btn pri" data-act="cmsend">Post</button><button class="btn" data-act="cmshare">${icon('perf')}Share my verified result</button></div></div>
   <div class="filters" role="tablist" style="margin:16px 0 4px">${CM_TOPICS.map(([k,l])=>`<button role="tab" class="${CM.topic===k?'on':''}" aria-selected="${CM.topic===k}" data-act="cmtopic" data-t="${k}">${l}${D0&&D0.counts&&k&&D0.counts[k]?` <small>${D0.counts[k]}</small>`:''}</button>`).join('')}</div>
   <div class="cmfeed">${!D0?'<p class="muted">Loading posts…</p>':D0.posts.length?D0.posts.map(p=>cmPost(p)).join(''):`<div class="empty"><span class="ei">${icon('people')}</span><p>No posts${CM.topic?' in this topic':''} yet. Start the first conversation above.</p></div>`}</div></section>
  <section class="card s4">${D0&&D0.staff?`<div class="ch"><h2>Reported posts</h2><span class="sp"></span><span class="chip ${D0.flagged&&D0.flagged.length?'neg':'mut'}">${D0.flagged?D0.flagged.length:0}</span></div>${D0.flagged&&D0.flagged.length?`<ul class="list small">${D0.flagged.map(f=>`<li><span class="you">${icon('alert')}</span><span><b>${esc(f.name)}</b> · ${f.reports} report${f.reports>1?'s':''}<br>${esc(f.body)} <button class="lnk neg" data-act="cmdel" data-id="${f.id}">Remove</button></span></li>`).join('')}</ul>`:'<p class="small muted" style="margin:0 0 14px">Nothing reported.</p>'}`:''}
  <div class="ch"><h2>Community rules</h2><span class="chip mut">Anti-scam</span></div><ul class="small rules">
   <li>No requests for passwords, investor passwords, PINs, card or bank details — ever. TEMPOFX staff will never ask for them.</li>
   <li>No account management offers, "send money and I'll trade it", recovery services or guaranteed-profit claims.</li>
   <li>No unverified performance claims. Results shown as verified come only from MT5 Bridge data.</li>
   <li>No links, phone numbers or invitations to private chats. Posts with them are refused.</li>
   <li>Respect other members. Report anything suspicious: three reports hide a post at once, and TEMPOFX can remove posts or suspend accounts.</li></ul></section></div>`}

/* ---------- Trading Academy: lessons, practice and each member's own progress ---------- */
async function loadAcademy(){if(S.loading.ac)return;S.loading.ac=1;try{[S.ac,S.acTs]=await Promise.all([api('GET','/api/academy'),api('GET','/api/academy/tests')]);if(route()==='academy'&&!typing())render()}catch(e){if(e.status===401)showAuth('login');else toast(e.message)}finally{S.loading.ac=0}}
async function openLesson(id){try{S.acL=await api('GET','/api/academy/lessons/'+encodeURIComponent(id));S.acAns=[];S.acRes=null;S.acLesson=id;if(location.hash!=='#academy')location.hash='#academy';render();window.scrollTo(0,0)}catch(e){toast(e.message)}}
function acBlock(b){
  if(b.t==='lead')return `<p class="aclead">${esc(b.text)}</p>`;
  if(b.t==='p')return `<p>${esc(b.text)}</p>`;
  if(b.t==='h')return `<h3 class="ach">${esc(b.text)}</h3>`;
  if(b.t==='svg')return `<figure class="acfig">${b.svg}${b.caption?`<figcaption>${esc(b.caption)}</figcaption>`:''}</figure>`;  // trusted: TEMPOFX's own reviewed lesson files
  if(b.t==='example')return `<div class="acex"><b>${icon('perf')}${esc(b.title||'Real example')}</b><p>${esc(b.text)}</p></div>`;
  if(b.t==='callout')return `<div class="acrisk">${icon('alert')}<p>${esc(b.text)}</p></div>`;
  if(b.t==='calc')return acCalc(b.k);
  if(b.t==='list')return `${b.title?`<h3 class="ach">${esc(b.title)}</h3>`:''}<ul class="aclist">${b.items.map(i=>`<li>${icon('check')}<span>${esc(i)}</span></li>`).join('')}</ul>`;
  return '';
}

/* Academy calculators: worked out on the phone from the member's own numbers; nothing is saved or sent. */
const CALC={
 pip:{t:'Pip and spread calculator',n:'For EUR/USD and other pairs quoted in US dollars ($10 per pip per 1.00 lot).',f:[['lots','Lots',0.10,0.01],['pips','Price move (pips)',15,0.1],['spread','Spread (pips)',0.8,0.1]],
  o:v=>{const pv=10*v.lots;return [['One pip is worth','$'+fm(pv)],[`A ${fm(v.pips,1)}-pip move`,'$'+fm(pv*v.pips)],['Spread cost of the trade','$'+fm(pv*v.spread)]]}},
 margin:{t:'Margin and margin level calculator',n:'EUR/USD, account in US dollars.',f:[['lots','Lots',0.10,0.01],['price','EUR/USD price',1.0803,0.0001],['lev','Leverage (1:…)',100,1],['equity','Equity ($)',1000,1]],
  o:v=>{const pos=v.lots*100000*v.price,m=v.lev>0?pos/v.lev:0;return [['Position value','$'+fm(pos)],['Margin needed','$'+fm(m)],['Free margin','$'+fm(v.equity-m)],['Margin level',m>0?fm(v.equity/m*100,0)+'%':'—']]}},
 lot:{t:'Lot size calculator',n:'EUR/USD. The bot adds the spread and a slippage allowance to the stop before sizing, then rounds down.',f:[['bal','Account balance ($)',5000,1],['risk','Risk per trade (%)',0.5,0.1],['stop','Stop distance (pips)',15,0.1],['extra','Spread + slippage allowance (pips)',0.9,0.1]],
  o:v=>{const rm=v.bal*v.risk/100,per=(v.stop+v.extra)*10,lots=per>0?Math.floor(rm/per*100+1e-9)/100:0;return [['Money at risk','$'+fm(rm)],['Lot size (rounded down)',lots>=0.01?fm(lots):'Too small: below 0.01 lot'],['Loss if the stop is hit','$'+fm(lots*v.stop*10)+(rm>0?' ('+fm(lots*v.stop*10/v.bal*100)+'%)':'')]]}},
 dd:{t:'Losing streak calculator',n:'Each loss is a fixed % of the account at that moment.',f:[['bal','Starting balance ($)',5000,1],['risk','Risk per trade (%)',0.5,0.1],['n','Losses in a row',7,1]],
  o:v=>{const k=Math.max(0,Math.min(200,Math.round(v.n))),left=v.bal*Math.pow(1-Math.min(v.risk,100)/100,k),dd=v.bal>0?(1-left/v.bal)*100:0;return [['Balance after the streak','$'+fm(left)],['Drawdown',fm(dd)+'%'],['Gain needed to recover',dd<100?fm(dd/(100-dd)*100)+'%':'Account gone']]}}};
const fm=(x,d=2)=>Number.isFinite(x)?x.toLocaleString('en-US',{minimumFractionDigits:d,maximumFractionDigits:d}):'—';
function calcRows(k,vals){return CALC[k].o(vals).map(([a,b])=>`<div><span>${a}</span><b>${b}</b></div>`).join('')}
function acCalc(k){const C=CALC[k];if(!C)return '';const vals=Object.fromEntries(C.f.map(f=>[f[0],f[2]]));
  return `<div class="accalc" data-calc="${k}"><h3>${icon('target')}${C.t}</h3><div class="acin">${C.f.map(([n,l,v,st])=>`<label>${l}<input type="number" name="${n}" value="${v}" step="${st}" min="0" inputmode="decimal"></label>`).join('')}</div><div class="acout">${calcRows(k,vals)}</div><p class="small muted" style="margin:8px 0 0">${C.n} Try your own numbers; nothing is saved.</p></div>`}
function selAcc(id){S.accSel=id;try{localStorage.setItem('tfx-acc',S.accSel)}catch(x){}S.eng=null;S.glance=null;JR.data=null;MW.data=null;MW.on=false;SG.data=null;SG.on=false;termSym(null);S.pf=null;S.cert=null;S.btSel=null;D=DEMO;loadReal(true);loadEngine();if(route()==='bot')loadPreflight();render()}
document.addEventListener('change',e=>{if(e.target&&e.target.id==='accsw'){selAcc(e.target.value);toast((isLiveAcc(ACC())?'REAL account ':'DEMO account ')+'#'+ACC().login)}});
document.addEventListener('input',e=>{const c=e.target.closest&&e.target.closest('[data-calc]');if(!c)return;const k=c.dataset.calc,vals={};c.querySelectorAll('input').forEach(i=>{const x=parseFloat(i.value);vals[i.name]=Number.isFinite(x)&&x>=0?x:0});c.querySelector('.acout').innerHTML=calcRows(k,vals)});
function pgAcademy(){
  if(S.acT)return pgTest();
  if(S.acDisc)return pgDisclosure();
  if(S.acLesson&&S.acL)return pgLesson();
  const h=topbar('Trading Academy','Learn forex step by step, at your own pace. Your progress is private to you.');
  const A=S.ac;if(!A){if(!S.loading.ac)setTimeout(loadAcademy,0);return h+loadingCard('Loading the Academy…')}
  const pct=Math.round(A.lessonsDone/A.lessonsTotal*100),R=A.readiness||{},T=S.acTs;
  const req=(ok,t,sub)=>`<li class="${ok?'ok':''}"><span class="pfi ${ok?'pos':'mut'}">${icon(ok?'check':'clock')}</span><div><b>${t}</b><p>${sub}</p></div></li>`;
  return h+`<div class="grid">
  <section class="card s8"><div class="ch"><h2>Your progress</h2><span class="sp"></span><span class="chip">${A.lessonsDone} of ${A.lessonsTotal} lessons</span></div>
   <div class="acprog" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><i style="width:${pct}%"></i></div>
   <p class="small muted" style="margin:8px 0 0">${A.essentialDone} of ${A.essentialTotal} essential modules finished${A.available<A.lessonsTotal?` · ${A.available} of ${A.lessonsTotal} lessons published so far`:''}.</p>
   ${(()=>{let nx=null,nm=null;for(const m of A.modules||[]){for(const l of m.lessons)if(l.available&&!l.done){nx=l;nm=m;break}if(nx)break}
     return `${nx?`<div class="acnext"><div><small>${A.lessonsDone?'Continue with':'Start with'}</small><b>${esc(nx.title)}</b><span class="small muted">Module ${nm.n}: ${esc(nm.title)}</span></div><button class="btn pri" data-act="aclesson" data-id="${esc(nx.id)}">${A.lessonsDone?'Continue':'Start learning'}</button></div>`:'<p class="pos" style="font-weight:700">Every lesson finished. Well done.</p>'}
     <ul class="acmods">${(A.modules||[]).map(m=>{const d=m.lessons.filter(l=>l.done).length,t=m.lessons.length;return `<li><span>${m.n}. ${esc(m.title)}</span><i><b style="width:${t?Math.round(d/t*100):0}%"></b></i><em>${d}/${t}</em></li>`}).join('')}</ul>`})()}</section>
  <section class="card s4"><div class="ch"><h2>Before using the bot</h2></div><ul class="pflist">
   ${req(R.riskDisclosure,'Risk disclosure (required)',R.riskDisclosure?'Accepted':'Read it and type I UNDERSTAND')}
   ${req(R.essentialModules,'Essential modules (recommended)',`${A.essentialDone} of ${A.essentialTotal} finished`)}
   ${req(R.demoTest,'Demo knowledge quiz (recommended)',`Practice only, no pass mark · 15 questions${T&&T.demo.taken?' · last score '+T.demo.lastScore+'%':''}`)}
</ul>
   <div class="tools" style="margin-top:10px"><button class="btn sm${R.demoTest?'':' pri'}" data-act="actest" data-k="demo">${R.demoTest?'Retake the quiz':'Take the quiz'}</button><button class="btn sm${R.riskDisclosure?'':' pri'}" data-act="acdisc">${R.riskDisclosure?'View disclosure':'Read the disclosure'}</button></div>
   <p class="small muted" style="margin:8px 0 0">${esc(R.note||'')}</p></section>
  <section class="card s12"><div class="ch"><h2>Live risk test</h2><span class="sp"></span>${T&&T.live.passed?'<span class="chip">Passed</span>':'<span class="chip mut">90% to pass</span>'}</div>
   <p class="small" style="margin-top:0">25 harder questions on gaps, margin, leverage, losses and live execution. Available after the ${A.essentialTotal} essential modules. It is optional and recommended before trading real money; it never replaces your own explicit authorisation.</p>
   <div class="tools">${A.essentialDone<A.essentialTotal?`<span class="small muted">${A.essentialDone} of ${A.essentialTotal} essential modules finished</span>`:T&&T.live.retryAt?`<span class="small muted">You can retake it after ${esc(fdt(new Date(T.live.retryAt)))}</span>`:`<button class="btn sm" data-act="actest" data-k="live">${T&&T.live.attempts?'Retake the live test':'Take the live test'}</button>`}${T&&T.live.lastScore!=null?`<span class="small muted">Last score ${T.live.lastScore}%${T.live.passed?' · valid until '+esc(fd(new Date(T.live.validUntil))):''}</span>`:''}</div></section>
  ${A.modules.map(m=>`<section class="card s6 acmod"><div class="ch"><h2>${m.n}. ${esc(m.title)}</h2><span class="sp"></span>${m.essential?'<span class="chip">Essential</span>':'<span class="chip mut">Recommended</span>'}</div>
   <div class="acprog sm"><i style="width:${Math.round(m.done/m.total*100)}%"></i></div><p class="small muted" style="margin:6px 0 4px">${m.complete?'Module finished':m.done+' of '+m.total+' lessons'}</p>
   <ul class="aclessons">${m.lessons.map(l=>l.available?`<li><button class="acl${l.done?' done':''}" data-act="aclesson" data-id="${l.id}"><span class="aci">${l.done?icon('check'):l.n}</span><span class="act">${esc(l.title)}${l.reread?' <span class="chip amb">Updated: read again</span>':''}</span><span class="small muted">${l.minutes} min</span></button></li>`:`<li><span class="acl off"><span class="aci">${l.n}</span><span class="act">${esc(l.title)}</span><span class="small muted">Coming soon</span></span></li>`).join('')}</ul></section>`).join('')}
  </div>`;
}
function pgLesson(){
  const {lesson:L,progress:P,next:N}=S.acL,R=S.acRes,ans=S.acAns||[];
  const all=L.practice.length&&L.practice.every((_,i)=>Number.isInteger(ans[i]));
  return `<div class="acwrap"><button class="btn sm" data-act="acback">← All modules</button>
  <article class="card aclesson"><p class="kick">Module ${L.module} · ${esc(L.moduleTitle)} · Lesson ${L.n} of ${L.of}</p><h1>${esc(L.title)}</h1>
   <p class="small muted" style="margin-top:-4px">${L.minutes} min read${P.done?' · <b class="pos">Finished</b>':''}</p>
   ${L.blocks.map(acBlock).join('')}</article>
  <section class="card aclesson"><div class="ch"><h2>Practice</h2><span class="sp"></span>${R?`<span class="chip ${R.correct===R.total?'':'amb'}">${R.correct} of ${R.total} correct</span>`:'<span class="chip mut">Answer all to finish</span>'}</div>
   ${L.practice.map((q,i)=>{const r=R&&R.results[i];return `<div class="acq"><p><b>${i+1}. ${esc(q.q)}</b></p><div class="acopts">${q.o.map((o,j)=>{const cls=r?(j===r.answer?' right':j===r.chosen?' wrong':''):(ans[i]===j?' on':'');return `<button class="acopt${cls}" data-act="acpick" data-q="${i}" data-o="${j}"${R?' disabled':''}>${esc(o)}</button>`}).join('')}</div>${r?`<p class="small ${r.correct?'pos':'neg'}" style="margin:6px 0 0">${r.correct?'Correct.':'Not quite.'} ${esc(r.why)}</p>`:''}</div>`}).join('')}
   <div class="tools" style="margin-top:14px">${R?(N&&N.available?`<button class="btn pri" data-act="aclesson" data-id="${N.id}">Next lesson</button>`:'')+`<button class="btn" data-act="acback">Back to modules</button><button class="btn" data-act="acretry">Try the questions again</button>`:`<button class="btn pri" data-act="acdone"${all?'':' disabled'}>Check answers and finish lesson</button>`}</div>
   <p class="small muted" style="margin:10px 0 0">Practice scores never block you: the lesson counts as finished once every question is answered.</p></section></div>`;
}

function pgTest(){
  const T=S.acT,R=S.acTR,ans=S.acTA||[],live=T.kind==='live';
  const all=T.questions.every((_,i)=>Number.isInteger(ans[i]));
  return `<div class="acwrap"><button class="btn sm" data-act="acback">← Academy</button>
  <section class="card aclesson"><p class="kick">${live?'Live risk test · 90% to pass':'Demo knowledge quiz · practice, no pass mark'}</p><h1>${live?'Live risk test':'Demo knowledge quiz'}</h1>
   <p class="small muted" style="margin-top:-4px">${T.questions.length} questions · marked by TEMPOFX's server · ${live?'optional, recommended before live trading':'your score is for your own learning'}</p>
   ${R?`<div class="acres ${R.passed?'ok':'no'}"><b>${R.correct} of ${R.total} correct · ${R.percent}%</b><p>${esc(R.note)}</p></div>`:''}
   ${T.questions.map((q,i)=>{const r=R&&R.results[i];return `<div class="acq"><p><b>${i+1}. ${esc(q.q)}</b></p><div class="acopts">${q.o.map((o,j)=>{const cls=r?(j===r.answer?' right':j===r.chosen?' wrong':''):(ans[i]===j?' on':'');return `<button class="acopt${cls}" data-act="actpick" data-q="${i}" data-o="${j}"${R?' disabled':''}>${esc(o)}</button>`}).join('')}</div>${r?`<p class="small ${r.correct?'pos':'neg'}" style="margin:6px 0 0">${r.correct?'Correct.':'Not quite.'} ${esc(r.why)}${!r.correct&&r.lesson?` <button class="lnk" data-act="aclesson" data-id="${r.lesson}">Review the lesson</button>`:''}</p>`:''}</div>`}).join('')}
   <div class="tools" style="margin-top:14px">${R?`<button class="btn pri" data-act="acback">Back to the Academy</button>`:`<button class="btn pri" data-act="actsubmit"${all?'':' disabled'}>Submit answers</button><span class="small muted">${ans.filter(Number.isInteger).length} of ${T.questions.length} answered</span>`}</div></section></div>`;
}
function pgDisclosure(){
  const D=S.acDisc,d=D.disclosure,m=D.mine;
  return `<div class="acwrap"><button class="btn sm" data-act="acback">← Academy</button>
  <article class="card aclesson"><p class="kick">Version ${esc(d.version)}</p><h1>${esc(d.title)}</h1>
   ${d.paragraphs.map((p,i)=>i===0?`<p class="aclead">${esc(p)}</p>`:`<div class="acpt"><span>${i}</span><p>${esc(p)}</p></div>`).join('')}
   ${m.accepted?`<div class="acres ok"><b>You accepted this disclosure on ${esc(fdt(new Date(m.acceptedAt)))}.</b><p>You can withdraw your acceptance at any time. Withdrawing pauses your running bots; open trades keep their stop loss and take profit.</p></div><div class="tools"><button class="btn" data-act="acdiscw">Withdraw my acceptance</button></div>`:
   `<label class="acchk"><input type="checkbox" id="acdchk"> I have read and understood every point above.</label>
    <label class="small" style="display:grid;gap:6px;margin-top:10px">Type <b>${esc(D.confirm||'I UNDERSTAND')}</b> to accept<input id="acdtxt" class="inp" autocomplete="off" autocapitalize="characters" placeholder="${esc(D.confirm||'I UNDERSTAND')}"></label>
    <div class="tools" style="margin-top:12px"><button class="btn pri" data-act="acdisca">Accept</button></div>`}
   <p class="small muted" style="margin:10px 0 0">Your acceptance is recorded with this version, the date and your device, so you can always see what you agreed to.</p></article></div>`;
}

/* ---------- live trading setup for a member's own real account ---------- */
async function loadCert(){if(S.loading.cert)return;S.loading.cert=1;try{S.cert=await api('GET','/api/engine/certified');if(route()==='bot'&&!typing())render()}catch(e){}finally{S.loading.cert=0}}
function liveCard(E){
  const e=E.engine,acc=E.account,C=S.cert;if(!C&&!S.loading.cert)setTimeout(loadCert,0);
  const R=(S.ac&&S.ac.readiness)||null;if(!S.ac&&!S.loading.ac)setTimeout(loadAcademy,0);
  const v2=(e.params||{}).engine==='v2',key=!!E.key,disc=!!(S.liveDisc&&S.liveDisc.accepted),auth=!!e.live_authorised,w='START LIVE '+acc.login;
  if(!S.liveDisc&&!S.loading.ld){S.loading.ld=1;api('GET','/api/academy/disclosure?kind=live').then(r=>{S.liveDisc=r.mine;S.loading.ld=0;if(route()==='bot'&&!typing())render()}).catch(()=>{S.loading.ld=0})}
  const st=(ok,n,t,body)=>`<li class="${ok?'done':''}"><span class="lsn">${ok?icon('check'):n}</span><div><b>${t}</b>${body}</div></li>`;
  const F=C&&C.forward;
  if(!e.live_enabled)return `<section class="card s12 livecard"><div class="ch"><h2>${icon('lock')}Live trading · real money</h2><span class="sp"></span><span class="chip neg">Locked</span></div><p style="margin-top:0">Live trading is locked by TEMPOFX until the founder releases it. Your real account can be connected and watched, but the bot will not trade it. Switch to your demo account to use the bot now.</p><p class="small muted">No result is ever guaranteed. Trading carries the risk of loss.</p></section>`;
  return `<section class="card s12 livecard"><div class="ch"><h2>${icon('alert')}Live trading · real money</h2><span class="sp"></span><span class="chip neg">LIVE #${esc(acc.login)}</span>${auth?'<span class="chip">Authorised</span>':'<span class="chip mut">Not authorised</span>'}</div>
   <p class="small" style="margin-top:0">This is your <b>real</b> account. Losses are real. A stop loss limits risk but can't guarantee the maximum loss. Nothing starts until you finish every step and type your confirmation; you can pause, stop or withdraw at any time.</p>
   <div class="livetrack"><b>The strategy's real record so far</b><p class="small" style="margin:4px 0 0">${C&&C.certified?`Certified ${esc(C.certified.version)} · 18-month backtest on real Exness data: 46 trades, 26% won, profit factor 1.40 (past data, not a promise). `:''}${F?`Demo forward test since ${esc(fd(new Date(F.startedAt)))}: <b>${F.trades} closed trade${F.trades===1?'':'s'}</b>${F.trades?`, ${F.wins} won, net ${F.net>=0?'+':'−'}$${Math.abs(F.net).toFixed(2)}`:' so far'}.`:'The demo forward test has no results yet.'}</p></div>
   <ol class="livesteps">
    ${st(v2,1,'Strategy: certified MTF v2',v2?`<p>${esc((e.params||{}).version||'')} · same rules as the approved backtest</p>`:`<p>Use the exact rules certified on TEMPOFX.</p><button class="btn sm pri" data-act="adoptcert">Use certified MTF v2</button>`)}
    ${st(key,2,'Live key and TEMPOFX Trader Live',key?`<p>Key ••••${esc(E.key.hint)} · install <a href="/downloads/TEMPOFX_TraderLive.mq5" download>TEMPOFX_TraderLive.mq5</a> in this account's MT5${e.trader_build?' · MT5 runs build '+esc(e.trader_build):''}</p><button class="btn sm" data-act="tkey">New live key</button>`:`<p>Create a live key, then install <a href="/downloads/TEMPOFX_TraderLive.mq5" download>TEMPOFX_TraderLive.mq5</a> in this account's MT5 and paste the key into its Inputs.</p><button class="btn sm pri" data-act="tkey">Create live key</button>`)}
    ${st(disc,3,'Live risk disclosure',disc?'<p>Accepted · <button class="lnk" data-act="acdiscl">view or withdraw</button></p>':'<p>Read every point and type I ACCEPT THE RISK.</p><button class="btn sm pri" data-act="acdiscl">Read the live disclosure</button>')}
    ${st(auth,4,'Your authorisation for this account',auth?`<p>Authorised by you · ${esc(String(e.live_risk_pct))}% risk per trade · ${esc(fdt(new Date(e.live_authorised_at)))}</p><button class="btn sm dan" data-act="livewd">Withdraw live authorisation</button>`:
      `<div class="livauth"><label class="small">Live risk per trade<select id="lrisk"><option value="0.1">0.10%</option><option value="0.25" selected>0.25% (suggested to start)</option><option value="0.5">0.50% (maximum)</option></select></label><label class="small">Type <b>${esc(w)}</b><input id="lauth" class="inp" autocomplete="off" autocapitalize="characters" placeholder="${esc(w)}"></label><button class="btn sm dan" data-act="liveauth"${disc?'':' disabled'}>Authorise live trading</button></div><p class="small muted" style="margin:6px 0 0">After you start it, the bot places trades on this real account automatically (Automated mode), with a stop loss on every order. You can switch to Manual approval or Signals only at any time.</p>${disc?'':'<p class="small muted" style="margin:6px 0 0">Accept the live disclosure first.</p>'}`)}
    ${st(!!(e.estop_test&&e.estop_test.ok),5,'Emergency stop tested on this account',`<p>${e.estop_test&&e.estop_test.at?'Tested '+esc(since(e.estop_test.at)):'Use "Test emergency stop" below once TEMPOFX Trader Live is connected.'}</p>`)}
    ${st(false,6,'Start',`<p>When every safety check below passes, tap <b>Start</b> and type <b>${esc(w)}</b>.</p>`)}
   </ol></section>`;
}

const RENDER={'schedule':()=>topbar('Schedule & alarms','One trading schedule, shared with AF Trading Journal. Alarms never place trades.')+'<div id="tfxsch"></div>','journal':pgJournal,'prop':pgProp,'subscription':pgSub,'dashboard':pgDashboard,'signals':pgSignals,'live-trading':pgLive,'market-watch':pgWatch,'history':pgHistory,'performance':pgPerformance,'strategy':pgStrategy,'risk':pgRisk,'bot':pgBot,'backtesting':pgBacktesting,'reports':pgReports,'wallet':pgWallet,'accounts':pgAccounts,'referrals':pgReferrals,'profile':pgProfile,'admin':pgAdmin,'insights':pgInsights,'notifications':pgNotifications,'build-status':pgStatus,'news':pgNews,'community':pgCommunity,'academy':pgAcademy};

/* ---------- chart ---------- */
function drawChart(){const s=$('#gchart');if(!s||chartPts.length<2)return;const W=s.clientWidth,H=s.clientHeight;if(!W||!H)return;
  const P=chartPts,narrow=W<520,pl=narrow?6:52,pr=10,pt=12,pb=26,x0=+P[0].t,x1=Math.max(+P[P.length-1].t,x0+1);
  let y0=Math.min(...P.map(p=>p.v)),y1=Math.max(...P.map(p=>p.v));const pd=(y1-y0)*0.18||20;y0-=pd;y1+=pd;
  const X=t=>pl+(t-x0)/(x1-x0)*(W-pl-pr),Y=v=>pt+(1-(v-y0)/(y1-y0))*(H-pt-pb);
  const line=P.map((p,i)=>(i?'L':'M')+X(+p.t).toFixed(1)+' '+Y(p.v).toFixed(1)).join(' ');
  const span=x1-x0,fx=t=>{const d=new Date(t);return span<2*DAY?pad(d.getHours())+':'+pad(d.getMinutes()):span<9*DAY?d.toLocaleString('en-GB',{weekday:'short'}):d.getDate()+' '+d.toLocaleString('en-GB',{month:'short'})};
  let g='';for(let i=0;i<=4;i++){const v=y0+(y1-y0)*i/4,y=Y(v);g+=`<line x1="${pl}" x2="${W-pr}" y1="${y}" y2="${y}" stroke="var(--line)"/>`+(narrow?'':`<text x="${pl-8}" y="${y+4}" text-anchor="end" font-size="11" fill="var(--mut)">${Math.round(v).toLocaleString('en-US')}</text>`)}
  const nt=narrow?3:6;let prevL='';for(let i=0;i<nt;i++){const t=x0+(x1-x0)*i/(nt-1),x=X(t);if(fx(t)===prevL)continue;prevL=fx(t);g+=`<text x="${x}" y="${H-6}" text-anchor="${i===0?'start':i===nt-1?'end':'middle'}" font-size="11" fill="var(--mut)">${fx(t)}</text>`}
  const fl=P.filter(p=>p.k==='flow').map(p=>`<circle cx="${X(+p.t)}" cy="${Y(p.v)}" r="5" fill="var(--card)" stroke="var(--mut)" stroke-width="2"/>`).join('');
  const last=P[P.length-1];
  s.innerHTML=`<defs><linearGradient id="ga" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1DBF73" stop-opacity=".28"/><stop offset="1" stop-color="#1DBF73" stop-opacity="0"/></linearGradient></defs>${g}<path d="${line} L${X(+last.t)} ${H-pb} L${X(x0)} ${H-pb}Z" fill="url(#ga)"/><path d="${line}" fill="none" stroke="#1DBF73" stroke-width="2.5" stroke-linejoin="round"/>${fl}<circle cx="${X(+last.t)}" cy="${Y(last.v)}" r="5" fill="#1DBF73" stroke="var(--card)" stroke-width="2"/><circle id="gdot" r="5" fill="#1DBF73" style="display:none"/>`;
  s.onpointermove=e=>{const b=s.getBoundingClientRect(),mx=e.clientX-b.left;let best=P[0];for(const p of P)if(Math.abs(X(+p.t)-mx)<Math.abs(X(+best.t)-mx))best=p;const d=$('#gdot'),tip=$('#gtip');d.setAttribute('cx',X(+best.t));d.setAttribute('cy',Y(best.v));d.style.display='';tip.style.display='block';tip.style.left=Math.min(Math.max(X(+best.t),70),W-70)+'px';tip.style.top=Y(best.v)+'px';tip.textContent=fdt(new Date(best.t))+' · '+money(best.v)+(best.k==='flow'?(best.a>0?' · deposit':' · withdrawal'):best.k==='now'?' · now (equity)':'')};
  s.onpointerleave=()=>{$('#gdot').style.display='none';$('#gtip').style.display='none'};
}
const ro=new ResizeObserver(()=>{drawChart();for(const k in CHARTS)CHARTS[k]()});

/* ---------- render & events ---------- */
function render(){
  const cur=route();applyTheme();
  $('#nav').innerHTML=navHTML(cur);
  const cg=groupOf(cur);
  $('#tabbar').innerHTML=GROUPS.map(g=>`<a href="#${pagesOf(g)[0]}" class="${g===cg?'on':''}${g[0]==='chart'?' tchartbtn':''}"${g===cg?' aria-current="page"':''}><span class="ti">${icon(g[2])}${g[0]==='account'&&S.unread?'<span class="tpip"></span>':''}</span>${g[1]}</a>`).join('');
  $('#main').innerHTML=RENDER[cur]();
  const bc=$('.botcard .chip');if(bc){const es=S.eng&&S.eng.engine,lk=isLiveAcc(ACC())&&execLocked();const md=S.eng&&S.eng.account&&S.eng.account.account_type==='Real'?'REAL':'demo';bc.textContent=lk?'Signals only · REAL':es?({running:'Running · '+md,paused:'Paused · '+md,stopped:'Stopped',off:'Off'}[es.state]||es.state):'Demo';bc.className='chip '+(es&&es.state==='running'&&!lk?'':'mut')}
  const bp=$('.botcard p');if(bp){const e=S.eng&&S.eng.engine;bp.textContent=isLiveAcc(ACC())&&execLocked()?'Signals only on this real account':e?`${({signals:'Signals only',manual:'Manual approval',auto:'Automated'})[e.exec_mode||'auto']} · ${e.symbol||'EURUSD'} · ${(e.params&&e.params.version)||'MTF v2'}`:ACC()?`${brk(ACC())} MT5 ${accTag(ACC())} #${ACC().login}`:'Connect MT5 to use the bot'}
  const sn=subnavHTML(cur),top=$('#main .top');if(sn){if(top)top.insertAdjacentHTML('afterend',sn);else $('#main').insertAdjacentHTML('afterbegin',sn)}
  document.title=(cur==='dashboard'?'TEMPOFX':pageTitle(cur)+' · TEMPOFX');
  ro.disconnect();const s=$('#gchart');if(s){ro.observe(s);drawChart()}
  for(const k in CHARTS){const el=document.getElementById(k);if(el){ro.observe(el);CHARTS[k]()}else delete CHARTS[k]}
  if(cur==='risk')calc();
  afterRender(cur);
}
function openSheet(html){S.sheetAt=Date.now();$('#sheet').innerHTML=html;$('#veil').classList.add('open');const f=$('#sheet button, #sheet a');if(f)f.focus()}
function closeSheet(){$('#veil').classList.remove('open')}
function setPath(path,val){const k=path.split('.');let o=S.d;while(k.length>1)o=o[k.shift()];o[k[0]]=val}
function download(name,text){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([text],{type:'text/csv;charset=utf-8'}));a.download=name;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},1000);toast('Downloaded '+name)}
function csvOf(rows){return rows.map(r=>r.map(v=>{v=String(v);return /[",\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v}).join(',')).join('\n')}
async function copyText(t,label){try{await navigator.clipboard.writeText(t);toast(label||'Copied')}catch(e){openSheet(`<div class="ch"><h2>Copy this text</h2><span class="sp"></span><button class="btn sm" data-act="close">Close</button></div><textarea readonly style="width:100%;height:50vh;font:13px/1.4 ui-monospace,monospace;border:1px solid var(--line);border-radius:12px;padding:10px;background:var(--bg)">${esc(t)}</textarea>`);const ta=$('#sheet textarea');ta.focus();ta.select()}}
async function loadDeliveries(){try{S.deliveries=(await api('GET','/api/notifications/deliveries')).items;if(route()==='profile'&&!typing())render()}catch(e){}}
function afterRender(cur){
  paintBadge();
  if(window.TFXS){if(cur==='dashboard')TFXS.mount($('#tfxcc'));if(cur==='schedule')TFXS.mountSettings($('#tfxsch'))}
  if(cur==='prop'&&!S.prop&&!S.loading.prop){S.loading.prop=1;api('GET','/api/prop').then(r=>{S.prop=r;if(route()==='prop'&&!typing())render()}).catch(e=>toast(e.message)).finally(()=>{S.loading.prop=0})}
  if(cur==='subscription'&&!S.bill&&!S.loading.bill){S.loading.bill=1;Promise.all([api('GET','/api/billing'),S.owner?api('GET','/api/admin/billing'):null]).then(([a,b])=>{S.bill=a;S.billAdmin=b;if(route()==='subscription'&&!typing())render()}).catch(e=>toast(e.message)).finally(()=>{S.loading.bill=0})}
  if(cur==='signals'){if(!SG.on){SG.on=true;sgInit()}}else if(SG.on){SG.on=false;clearTimeout(SG.timer)}
  if(cur==='market-watch'){if(!MW.on){MW.on=true;mwInit()}}else if(MW.on){MW.on=false;mwStop()}
  if(cur==='live-trading')termInit().then(()=>{if(TERM.pending){const id=TERM.pending;TERM.pending=null;termReplay(id)}});else{termStop();if(TERM.full){TERM.full=false;document.body.classList.remove('tfull')}}
  if(['dashboard','bot','backtesting','live-trading','strategy'].includes(cur)&&ACC()&&!S.eng&&!S.loading.eng){S.loading.eng=1;loadEngine().finally(()=>{S.loading.eng=0;if(cur==='dashboard'&&route()==='dashboard'&&S.eng&&!typing())render()})}
  if(cur==='notifications'&&S.notifs==null&&!S.loading.n){S.loading.n=1;loadNotifs().then(()=>{if(route()==='notifications')render()}).finally(()=>{S.loading.n=0})}
  if(cur==='profile'&&S.deliveries==null&&!S.loading.dl){S.loading.dl=1;S.deliveries=[];loadDeliveries().finally(()=>{S.loading.dl=0})}
  if(cur==='reports'&&D.real&&S.serverReports==null&&!S.loading.sr){S.loading.sr=1;S.serverReports=[];api('GET','/api/reports').then(r=>{S.serverReports=r.items;if(route()==='reports'&&!typing())render()}).catch(()=>{}).finally(()=>{S.loading.sr=0})}
  if(cur==='referrals'&&!S.refs&&!S.loading.refs){S.loading.refs=1;api('GET','/api/referrals').then(r=>{S.refs=r;if(route()==='referrals')render()}).catch(e=>toast(e.message)).finally(()=>{S.loading.refs=0})}
  if(cur==='admin'&&S.owner&&!S.loading.admin){S.loading.admin=1;api('GET','/api/admin/overview').then(r=>{const first=!S.admin;S.admin=r;if(first&&route()==='admin')render()}).catch(e=>toast(e.message)).finally(()=>{S.loading.admin=0})}
}
const ACT={
  psadd(){const g=id=>(($('#'+id)||{}).value||'').trim(),k=g('ps_sym').toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,6),r=g('ps_risk'),m=g('ps_spr');
    if(!/^[A-Z0-9]{3,12}$/.test(k)){toast('Enter an instrument such as EURUSD');return}
    const rv=r===''?null:+r,mv=m===''?null:+m;if(rv==null&&mv==null){toast('Enter a risk % or a maximum spread');return}
    if(rv!=null&&!(rv>=0.05&&rv<=Math.min(0.5,S.d.risk.riskPct))){toast(`Risk must be between 0.05% and your main limit (${S.d.risk.riskPct}%)`);return}
    if(mv!=null&&!(mv>=0.1&&mv<=50)){toast('Spread limit must be between 0.1 and 50 pips');return}
    S.d.risk.perSymbol={...(S.d.risk.perSymbol||{}),[k]:{riskPct:rv,maxSpread:mv}};save(`Set ${k} limits: ${rv!=null?rv+'% risk':''}${rv!=null&&mv!=null?', ':''}${mv!=null?mv+' pips max spread':''}`);toast(k+' limits saved');render()},
  psdel(b){const P={...(S.d.risk.perSymbol||{})};delete P[b.dataset.k];S.d.risk.perSymbol=P;save(`Removed the ${b.dataset.k} limits`);toast(b.dataset.k+' limits removed');render()},
  propnew(){openSheet(propForm(null))},
  propedit(b){const c=S.prop&&S.prop.items.find(x=>x.id===b.dataset.id);if(c)openSheet(propForm(c))},
  async propsave(b){const g=id=>(($('#'+id)||{}).value||'').trim(),id=b.dataset.id;
    const body={daily_loss_pct:g('pf_daily'),max_dd_pct:g('pf_maxdd'),max_dd_type:g('pf_ddtype'),profit_target_pct:g('pf_target'),min_trading_days:g('pf_days'),ea_allowed:g('pf_ea'),ea_source:g('pf_easrc'),news_restricted:g('pf_news')==='1',news_minutes:g('pf_newsmin'),overnight_allowed:g('pf_on')==='1',weekend_allowed:g('pf_we')==='1',safety_buffer_pct:g('pf_buf')};
    try{if(id){const c=S.prop.items.find(x=>x.id===id);await api('PUT','/api/prop/'+id,{...body,firm:c.firm,program:c.program,phase:c.phase,account_size:c.accountSize,start_balance:c.startBalance})}
      else await api('POST','/api/prop',{...body,firm:g('pf_firm'),program:g('pf_program'),login:g('pf_login'),server:g('pf_server'),broker:g('pf_broker'),account_size:g('pf_size'),started_on:g('pf_start')});
      closeSheet();toast('Saved');S.prop=null;if(!id)loadReal(true);render()}catch(e){toast(e.message)}},
  async propst(b){try{await api('POST','/api/prop/'+b.dataset.id+'/status',{status:b.dataset.s});S.prop=null;render()}catch(e){toast(e.message)}},
  async paynow(b){try{const r=await api('POST','/api/billing/checkout',{plan:b.dataset.p,period:b.dataset.per});location.href=r.url}catch(e){toast(e.message)}},
  async paycancel(){try{await api('POST','/api/billing/cancel',{});toast('Cancelled: you keep access until the end of the period');S.bill=null;render()}catch(e){toast(e.message)}},
  async planprice(b){const p=b.dataset.p,g=id=>(($('#'+id)||{}).value||'').trim();try{await api('PUT','/api/admin/plans/'+p,{priceMonth:g('pm_'+p)||null,priceYear:g('py_'+p)||null,currency:g('pc_'+p)});toast('Prices saved');S.bill=null;render()}catch(e){toast(e.message)}},
  async plangrant(){const g=id=>(($('#'+id)||{}).value||'').trim();try{await api('POST','/api/admin/billing/grant',{email:g('gr_email'),plan:g('gr_plan'),days:g('gr_days')});toast('Plan granted');S.bill=null;render()}catch(e){toast(e.message)}},
  async insadd(){const v=(($('#insadd')||{}).value||'').trim();try{await api('POST','/api/instruments',{symbol:v});toast(v.toUpperCase()+' added');S.ins=null;render()}catch(e){toast(e.message)}},
  async inshist(b){try{const r=await api('POST','/api/instruments/'+b.dataset.s+'/history',{months:18});openSheet(`<h2>Collect ${esc(b.dataset.s)} history</h2><ol class="small cfsteps">${r.steps.map(x=>`<li>${esc(x)}</li>`).join('')}</ol><div class="tools"><button class="btn" data-act="close">OK</button></div>`);S.ins=null;render()}catch(e){toast(e.message)}},
  async insbt(b){try{await api('POST','/api/instruments/'+b.dataset.s+'/backtest',{months:18});toast(b.dataset.s+' backtest started on broker history');S.ins=null;render();setTimeout(()=>{S.ins=null;if(route()==='backtesting')render()},20000)}catch(e){toast(e.message)}},
  insapp(b){const s=b.dataset.s;openSheet(`<h2>Approve ${esc(s)} for demo validation?</h2><p class="muted">Its backtest passed every written criterion. Approval does not promise profits.</p><div class="field"><label for="insok">Type APPROVE ${esc(s)}</label><input id="insok" autocomplete="off" autocapitalize="characters"></div><div class="tools" style="margin-top:12px"><button class="btn pri" data-act="insappgo" data-s="${esc(s)}">Approve</button><button class="btn" data-act="close">Cancel</button></div>`)},
  async insappgo(b){try{await api('POST','/api/instruments/'+b.dataset.s+'/approve',{confirm:(($('#insok')||{}).value||'').trim().toUpperCase()});closeSheet();toast(b.dataset.s+' approved for demo validation');S.ins=null;render()}catch(e){toast(e.message)}},
  async insen(b){const on=b.dataset.on==='1';try{await api('POST','/api/instruments/'+b.dataset.s+'/'+(on?'enable':'disable'),{});toast(b.dataset.s+(on?' enabled':' disabled: no new orders or signals'));S.ins=null;render()}catch(e){toast(e.message)}},
  async sgview(b){SG.view=b.dataset.v;SG.rej=null;SG.stats=null;render();try{await sgLoad();render()}catch(e){toast(e.message)}},
  sgmode(b){const m=b.dataset.m,D0=SG.data;if(!D0||m===D0.mode)return;const L=(SG_MODES.find(x=>x[0]===m)||[])[1];
    openSheet(`<h2>Switch to ${esc(L)}?</h2><p class="muted">${m==='auto'?'The bot will place orders on this account by itself, with a stop loss on every order and within your risk limits. The bot must be paused first.':m==='manual'?'Each order waits for your approval in the Signal Centre. If you do not approve it within 15 minutes, it expires and nothing is sent.':'The bot keeps analysing and shows every signal, but it never sends an order to MT5.'}</p>${m==='auto'?'<div class="field"><label for="sgauto">Type AUTO to confirm</label><input id="sgauto" autocomplete="off" autocapitalize="characters"></div>':''}<div class="tools" style="margin-top:12px"><button class="btn pri" data-act="sgmodego" data-m="${m}">Switch to ${esc(L)}</button><button class="btn" data-act="close">Cancel</button></div>`)},
  async sgmodego(b){const m=b.dataset.m,c=(($('#sgauto')||{}).value||'').trim().toUpperCase();try{await api('POST','/api/engine/mode',{mode:m,confirm:c});closeSheet();toast('Trading mode changed');S.eng=null;loadEngine();await sgLoad();render()}catch(e){toast(e.message)}},
  sgapprove(b){const x=SG.data&&SG.data.signals.find(s=>s.id===b.dataset.id);if(!x)return;const dg=x.digits??5;
    openSheet(`<h2>Approve ${x.side} ${esc(x.symbol)}?</h2><p class="muted">${x.volume!=null?(+x.volume).toFixed(2)+' lots · ':''}entry about ${(+x.entry).toFixed(dg)} · stop loss ${(+x.sl).toFixed(dg)} · take profit ${(+x.tp).toFixed(dg)}${x.riskMoney!=null?' · risk about '+money(x.riskMoney,1):''}. The TEMPOFX Trader sends it to MT5 at the next M5 candle close (within 5 minutes) if the price is still valid. Losses are possible.</p><div class="field"><label for="sgok">Type APPROVE to confirm</label><input id="sgok" autocomplete="off" autocapitalize="characters"></div><div class="tools" style="margin-top:12px"><button class="btn pri" data-act="sgapprovego" data-id="${x.id}">Approve order</button><button class="btn" data-act="close">Cancel</button></div>`)},
  async sgapprovego(b){const c=(($('#sgok')||{}).value||'').trim().toUpperCase();try{const r=await api('POST','/api/signals/'+b.dataset.id+'/approve',{confirm:c});closeSheet();toast(r.message||'Approved');await sgLoad();render()}catch(e){toast(e.message)}},
  async sgdecline(b){try{await api('POST','/api/signals/'+b.dataset.id+'/decline',{});toast('Signal declined: nothing was sent to MT5');await sgLoad();render()}catch(e){toast(e.message)}},
  mwcat(b){MW.cat=b.dataset.k;MW.q='';render()},
  mwopen(b,e){if(e&&e.target&&e.target.closest('[data-act=mwfav]'))return;const r=MW.data&&MW.data.symbols.find(x=>x.s===b.dataset.s);if(r)mwSheet(r)},
  async mwfav(b,e){if(e)e.stopPropagation();const r=MW.data&&MW.data.symbols.find(x=>x.s===b.dataset.s);if(!r)return;
    try{await api('POST','/api/watch/fav',{symbol:r.s,on:!r.fav});r.fav=!r.fav;toast(r.fav?r.s+' added to favourites'+(r.st==='no_price'?'. MT5 will start sending its prices.':''):r.s+' removed from favourites');closeSheet();render()}catch(x){toast(x.message)}},
  mwchart(b){termSym(b.dataset.s);closeSheet();location.hash='#live-trading'},
  tsymbot(){termSym(null);termLoad(true)},
  async adoptcert(){try{await api('POST','/api/engine/adopt-certified',{});toast('Certified MTF v2 in use on this account');await loadEngine();S.pf=null;loadPreflight();render()}catch(e){toast(e.message)}},
  async acdiscl(){try{S.acDisc=await api('GET','/api/academy/disclosure?kind=live');S.acLesson=null;S.acT=null;location.hash='#academy';render();window.scrollTo(0,0)}catch(e){toast(e.message)}},
  async liveauth(){const E=S.eng,w='START LIVE '+E.account.login,v=(($('#lauth')||{}).value||'').trim().toUpperCase().replace(/\s+/g,' '),r=+(($('#lrisk')||{}).value||0.25);
    if(v!==w){toast('Type '+w+' exactly');return}
    try{await api('POST','/api/engine/live-authorise',{confirm:w,riskPct:r});toast('Live trading authorised for #'+E.account.login);await loadEngine();S.pf=null;loadPreflight();render()}catch(e){toast(e.message)}},
  async livewd(){if(!confirm('Withdraw live authorisation? No new live trades will be opened. Open trades keep their stop loss and take profit.'))return;
    try{await api('POST','/api/engine/live-withdraw',{});toast('Live authorisation withdrawn');await loadEngine();S.pf=null;loadPreflight();render()}catch(e){toast(e.message)}},
  aclesson(b){S.acT=null;S.acTR=null;S.acDisc=null;openLesson(b.dataset.id)},
  async actest(b){try{const r=await api('POST','/api/academy/tests/'+b.dataset.k+'/start',{});S.acT=r.attempt;S.acTR=null;S.acTA=[];render();window.scrollTo(0,0)}catch(e){toast(e.message)}},
  actpick(b){if(S.acTR)return;S.acTA=S.acTA||[];S.acTA[+b.dataset.q]=+b.dataset.o;const y=window.scrollY;render();window.scrollTo(0,y)},
  async actsubmit(){try{S.acTR=await api('POST','/api/academy/tests/'+S.acT.id+'/submit',{answers:S.acTA});S.ac=null;render();window.scrollTo(0,0)}catch(e){toast(e.message)}},
  async acdisc(){try{S.acDisc=await api('GET','/api/academy/disclosure');render();window.scrollTo(0,0)}catch(e){toast(e.message)}},
  async acdisca(){const c=$('#acdchk'),t=$('#acdtxt'),D=S.acDisc,w=D.confirm||'I UNDERSTAND';if(!c||!c.checked){toast('Tick the box to confirm you have read every point.');return}if(!t||t.value.trim().toUpperCase().replace(/\s+/g,' ')!==w){toast('Type '+w+' to accept.');return}
    try{const r=await api('POST','/api/academy/disclosure/accept',{confirm:w,version:D.disclosure.version,kind:D.kind});D.mine=r.mine;S.ac=null;if(D.kind==='live')S.liveDisc=r.mine;toast(D.kind==='live'?'Live risk disclosure accepted':'Risk disclosure accepted');render()}catch(e){toast(e.message)}},
  async acdiscw(){const D=S.acDisc;if(!confirm(D.kind==='live'?'Withdraw your live acceptance? Your running live bots will be paused.':'Withdraw your acceptance? Your running bots will be paused.'))return;try{const r=await api('POST','/api/academy/disclosure/withdraw',{kind:D.kind});if(D.kind==='live')S.liveDisc=r.mine;S.acDisc.mine=r.mine;S.ac=null;toast(r.botsPaused?'Acceptance withdrawn. Your bot was paused.':'Acceptance withdrawn.');render()}catch(e){toast(e.message)}},
  acback(){S.acLesson=null;S.acL=null;S.acRes=null;S.ac=null;S.acT=null;S.acTR=null;S.acDisc=null;loadAcademy();render();window.scrollTo(0,0)},
  acpick(b){if(S.acRes)return;S.acAns=S.acAns||[];S.acAns[+b.dataset.q]=+b.dataset.o;const y=window.scrollY;render();window.scrollTo(0,y)},
  async acdone(){const L=S.acL.lesson;try{const r=await api('POST','/api/academy/lessons/'+L.id+'/complete',{answers:S.acAns});S.acRes=r;S.acL.progress.done=true;S.ac=null;const y=window.scrollY;render();window.scrollTo(0,y);toast(r.correct===r.total?'Lesson finished. All correct!':'Lesson finished. Read the explanations below.')}catch(e){toast(e.message)}},
  acretry(){S.acRes=null;S.acAns=[];const y=window.scrollY;render();window.scrollTo(0,y)},
  calcur(b){const c=b.dataset.c,f=S.calf;f.cur=!c?[]:f.cur.includes(c)?f.cur.filter(x=>x!==c):[...f.cur,c];S.cal=null;render();loadCal()},
  calimp(b){S.calf.imp=+b.dataset.i;S.cal=null;render();loadCal()},
  calreload(){S.cal=null;render();loadCal()},
  theme(){S.d.theme=applyTheme()==='dark'?'light':'dark';save('Switched to '+S.d.theme+' mode');render()},
  themesw(b){S.d.theme=b.checked?'dark':'light';save('Switched to '+S.d.theme+' mode');render()},
  demo(){S.d.sample=!S.d.sample;save(S.d.sample?'Example figures on':'Example figures off');render()},
  period(b){S.d.period=b.dataset.p;save();render()},
  rep(b){S.rep=b.dataset.k;S.repI=0;render()},
  ap(b){S.ap=b.dataset.p;render()},
  print(){window.print()},
  repcsv(){const c=S.curReport;if(!c)return;const name=`TEMPOFX_${c.type}_report_${c.label.replace(/[^A-Za-z0-9]+/g,'_')}.csv`;download(name,TFXA.reportCsv(c.r,c.r.account))},
  async nread(b){const n=(S.notifs||[]).find(x=>x.id===b.dataset.id);if(n&&!n.read_at){n.read_at=new Date().toISOString();S.unread=Math.max(0,(S.unread||0)-1);paintBadge();api('POST','/api/notifications/'+encodeURIComponent(n.id)+'/read',{}).catch(()=>{})}
    const d=n&&n.data;closeSheet();if(n&&n.kind==='report'){S.rep=d&&d.type||'weekly';S.repI=1;location.hash='reports'}else if(n&&['open','close','sl','tp','nosl'].includes(n.kind)){location.hash=n.kind==='open'||n.kind==='nosl'?'live-trading':'history'}else if(n&&['mt5','delay','restored'].includes(n.kind))location.hash='accounts';else if(route()==='notifications')render()},
  async nreadall(){try{await api('POST','/api/notifications/read-all',{});(S.notifs||[]).forEach(n=>{if(!n.read_at)n.read_at=new Date().toISOString()});S.unread=0;paintBadge();closeSheet();render();toast('All marked as read')}catch(e){toast(e.message)}},
  nfilter(b){S.notifFilter=b.dataset.k;render()},
  async nmore(){await loadNotifs(true);render()},
  async ntest(){try{await api('POST','/api/notifications/test',{});await loadNotifs();toast('Test sent — check the bell'+(S.d.notifPush?', your phone':'')+(S.d.notifEmail&&S.caps.email?' and your email':''));setTimeout(loadDeliveries,8000)}catch(e){toast(e.message)}},
  pushon(){pushOn()},pushoff(){pushOff()},
  more(){S.hist.n+=25;render()},
  menu(){openSheet(`<div class="ch"><a class="logo" href="#dashboard" data-act="close">${logoHTML(28)}</a><span class="sp"></span><button class="btn sm" data-act="close">Close</button></div><nav class="nav">${navHTML(route())}</nav>${S.install?`<button class="btn pri" style="width:100%;margin-top:12px" data-act="install">Install TEMPOFX app</button>`:''}<div class="tools" style="margin-top:12px;justify-content:space-between"><div class="sync">${$('#sync').innerHTML}</div><button class="btn sm" data-act="logout">Sign out</button></div>`)},
  close(){closeSheet()},
  async bell(){openSheet(`<div class="ch"><h2>Notifications</h2><span class="sp"></span><button class="btn sm" data-act="close">Close</button></div><p class="muted">Loading…</p>`);await loadNotifs();const top=(S.notifs||[]).slice(0,8);
    if(!$('#veil').classList.contains('open'))return;
    $('#sheet').innerHTML=`<div class="ch"><h2>Notifications</h2><span class="sp"></span>${S.unread?'<button class="btn sm" data-act="nreadall">Mark all read</button>':''}<button class="btn sm" data-act="close">Close</button></div>${top.length?`<ul class="list nlist">${top.map(notifItem).join('')}</ul>`:`<div class="empty"><span class="ei">${icon('bell')}</span><p>No notifications yet.</p></div>`}<div class="tools" style="margin-top:12px"><a class="btn" href="#notifications" data-act="close">See all notifications</a><a class="btn" href="#profile" data-act="close">Preferences</a></div>`},
  trade(b){const t=D.trades.find(x=>x.id===b.dataset.id);if(!t)return;const why=t.side==='BUY'?'H1 bullish above MA 50 · M15 pullback with RSI turning up · M5 closed above the swing high':'H1 bearish below MA 50 · M15 pullback with RSI turning down · M5 closed below the swing low';
    openSheet(`<div class="ch"><h2>Trade ${esc(t.id)}</h2><span class="side-b ${t.side}">${t.side}</span><span class="res ${t.res}">${t.res}</span><span class="sp"></span><button class="btn sm" data-act="close">Close</button></div>${t.real?'<span class="chip">Real · from MT5 history</span>':'<span class="chip amb">Demo trade</span>'}<div class="kvlist small" style="margin-top:10px">${[['Trade ID',t.id],['Trading account',t.acct],['Currency pair',t.sym],['Lot size',t.lot.toFixed(2)],['Entry price',fp(t.entry)],['Exit price',fp(t.exit)],['Stop loss',t.real?fp(t.sl):fp(t.sl)+' ('+t.slp+' pips)'],['Take profit',fp(t.tp)],['Opened',fdt(t.open)],['Closed',fdt(t.close)],...(t.real?[['Result in R',t.slp?(t.pips/t.slp).toFixed(2)+' R':'— (no stop loss)']]:[['Result in pips',(t.pips>0?'+':'')+t.pips.toFixed(1)]]),['Gross P/L',money(t.gross,1)],['Commission',money(t.comm)],['Swap',money(t.swap)],['Other fees',money(t.fees)],['Net P/L',money(t.net,1)],['Strategy',t.strat]].map(([a,v])=>`<div><span>${a}</span><b>${esc(v)}</b></div>`).join('')}</div>${t.real?`<div class="rule"><b>How it closed</b><p>${t.res==='TP'?'Take profit was hit.':t.res==='SL'?'Stop loss was hit.':t.res==='Stop out'?'Closed by the broker (stop out).':t.res==='EA'?'Closed by an Expert Advisor.':'Closed manually.'} Opened by: ${esc(t.strat)}.</p></div><button class="btn" data-act="treplay" data-id="${esc(t.id)}" style="margin-top:10px">${icon('live')}Replay on the chart</button>${jForm(t)}`:`<div class="rule"><b>Why it was taken</b><p>${why}</p></div>`}`)},
  jfilter(b){JR.f=b.dataset.f;render()},
  csv(b){if(b.dataset.what==='history'){const T=histFiltered();copyText(csvOf([['Trade ID','Account','Pair','Type','Entry','Exit','Lot','Stop loss','Take profit','Opened','Closed','Gross','Commission','Swap','Fees','Net','Strategy','Result'],...T.map(t=>[t.id,t.acct,t.sym,t.side,t.entry,t.exit,t.lot,t.sl,t.tp,fdt(t.open),fdt(t.close),t.gross,t.comm,t.swap,t.fees,t.net,t.strat,t.res])]),T.length+' trades copied as CSV')}},
  copy(b){copyText(b.dataset.v,b.dataset.l||'Copied')},
  share(b){navigator.share({title:'TEMPOFX',text:'Join me on TEMPOFX — an intelligent, rules-based trading system.',url:b.dataset.v}).catch(()=>{})},
  disconnect(){openSheet(`<h2>Disconnect this account?</h2><p class="muted">The bridge key stops working and TEMPOFX deletes this account's synced figures and history. Your money and trades on Exness are not affected.</p><div class="tools"><button class="btn dan" data-act="disc2">Disconnect</button><button class="btn" data-act="close">Cancel</button></div>`)},
  async mkkey(b){const a=ACC();if(!a)return;if(a.key&&!b.dataset.ok){openSheet(`<h2>Create a new bridge key?</h2><p class="muted">Your current key (••••${esc(a.key.hint)}) stops working at once. You will need to paste the new key into the TEMPOFX Bridge in MT5.</p><div class="tools"><button class="btn pri" data-act="mkkey" data-ok="1">Create new key</button><button class="btn" data-act="close">Cancel</button></div>`);return}
    try{const r=await api('POST','/api/accounts/'+encodeURIComponent(a.id)+'/key',{});a.key={hint:r.hint,created_at:new Date().toISOString(),last_used_at:null};
      openSheet(`<div class="ch"><h2>Your bridge key</h2><span class="sp"></span><button class="btn sm" data-act="close">Done</button></div><p class="muted" style="margin-top:0">Copy it now and paste it into the TEMPOFX Bridge in MT5 (step 5). For your safety it is shown only once. If you lose it, just create a new one.</p><div class="field"><label for="bkey">Bridge key</label><input id="bkey" readonly value="${esc(r.key)}" style="font-family:ui-monospace,monospace"></div><button class="btn pri" style="width:100%;margin-top:12px" data-act="copy" data-v="${esc(r.key)}" data-l="Bridge key copied">${icon('copy')}Copy bridge key</button><p class="small muted">Treat it like a password for this one connection: don't post it in chats or screenshots.</p>`);
      render();loadActivity()}catch(e){toast(e.message)}},
  cmtopic(b){CM.topic=b.dataset.t||'';CM.data=null;CM.open=null;render();loadCm()},
  async cmsend(){const t=$('#cm-body'),v=(t&&t.value||'').trim();if(v.length<2){toast('Write something first');return}
    try{await api('POST','/api/community',{body:v,topic:($('#cm-topic')||{}).value||'general'});t.value='';toast('Posted');CM.data=null;loadCm()}catch(e){toast(e.message)}},
  cmreplyopen(b){CM.open=CM.open===b.dataset.id?null:b.dataset.id;render();const t=$('#cmr-'+b.dataset.id);if(t)t.focus()},
  async cmreply(b){const id=b.dataset.id,t=$('#cmr-'+id),v=(t&&t.value||'').trim();if(v.length<2){toast('Write a reply first');return}
    try{await api('POST','/api/community',{body:v,parent:id});CM.open=null;toast('Reply posted');CM.data=null;loadCm()}catch(e){toast(e.message)}},
  cmreport(b){const id=b.dataset.id;openSheet(`<h2>Report this post?</h2><p class="muted">TEMPOFX reviews every report. Three reports from different members hide the post at once.</p><div class="tools">${[['scam','Scam or fraud'],['false','False results'],['abuse','Abuse'],['spam','Spam']].map(([k,l])=>`<button class="btn" data-act="cmreportgo" data-id="${id}" data-r="${k}">${l}</button>`).join('')}<button class="btn" data-act="close">Cancel</button></div>`)},
  async cmreportgo(b){try{const r=await api('POST','/api/community/'+b.dataset.id+'/report',{reason:b.dataset.r});closeSheet();toast(r.hidden?'Reported. The post is now hidden.':'Reported. Thank you.');CM.data=null;loadCm()}catch(e){toast(e.message)}},
  async cmdel(b){if(!b.dataset.ok){openSheet(`<h2>Remove this post?</h2><p class="muted">It disappears from the community for everyone.</p><div class="tools"><button class="btn dan" data-act="cmdel" data-id="${b.dataset.id}" data-ok="1">Remove</button><button class="btn" data-act="close">Cancel</button></div>`);return}
    try{await api('POST','/api/community/'+b.dataset.id+'/delete',{});closeSheet();toast('Removed');CM.data=null;loadCm()}catch(e){toast(e.message)}},
  cmshare(){const a=ACC();if(!a){toast('Connect your MT5 account first');return}openSheet(`<h2>Share a verified result</h2><p class="muted">TEMPOFX reads the closed trades of ${accTag(a)} account #${esc(a.login)} from MT5 history and shows trades, win rate and return. You cannot type or change the numbers.</p><div class="field"><label for="cm-per">Period</label><select id="cm-per"><option value="month">This month</option><option value="week">This week</option></select></div><div class="field"><label for="cm-note">Note (optional)</label><input id="cm-note" maxlength="400" placeholder="What worked, what you learned"></div><div class="tools" style="margin-top:12px"><button class="btn pri" data-act="cmsharego">Share result</button><button class="btn" data-act="close">Cancel</button></div>`)},
  async cmsharego(){try{await api('POST','/api/community/share-result',{period:($('#cm-per')||{}).value,body:($('#cm-note')||{}).value||''});closeSheet();toast('Verified result shared');CM.topic='results';CM.data=null;render();loadCm()}catch(e){toast(e.message)}},
  autores(){const E=S.eng;if(!E)return;const on=!E.engine.auto_resume,real=E.account.account_type==='Real';
    if(!on){api('POST','/api/engine/auto-resume',{on:false}).then(()=>{toast('Auto-resume off');loadEngine()}).catch(e=>toast(e.message));return}
    openSheet(`<h2>Resume by itself after MT5 outages?</h2><p class="muted">When MT5 closes, restarts or the laptop sleeps, the bot pauses. With this on, it starts again by itself as soon as MT5 is back <b>and every safety check passes</b>. It never resumes after your own Pause, an emergency stop or a risk limit.</p>${real?'<div class="field"><label for="arc">This is a REAL account. Type AUTO RESUME to confirm</label><input id="arc" autocomplete="off" autocapitalize="characters"></div>':''}<div class="tools" style="margin-top:12px"><button class="btn pri" data-act="autores2">Turn on</button><button class="btn" data-act="close">Cancel</button></div><p class="small muted">Tip: add MT5 to Windows start-up (Win+R → shell:startup → put the MT5 shortcut there) so it opens when the laptop turns on.</p>`)},
  async autores2(){try{await api('POST','/api/engine/auto-resume',{on:true,confirm:(($('#arc')||{}).value||'')});closeSheet();toast('Auto-resume on');loadEngine()}catch(e){toast(e.message)}},
  async jsave(b){const id=b.dataset.id,v=k=>(($('#j_'+k)||{}).value||'');const f=$('#j_followed');
    try{await api('PUT','/api/journal/'+encodeURIComponent(id),{setup:v('setup'),reason:v('reason'),emotion:v('emotion'),rating:v('rating'),lesson:v('lesson'),followed:f&&f.value===''?null:f?f.value==='yes':null});
      JR.data=null;await loadJr();closeSheet();toast('Journal saved');if(route()==='journal')render()}catch(e){toast(e.message)}},
  selacc(b){const id=b.dataset.id;if(!(S.accounts||[]).some(x=>x.id===id))return;selAcc(id);const a=ACC();toast((isLiveAcc(a)?'REAL account ':'DEMO account ')+'#'+a.login)},
  async rvkey(b){const a=ACC();if(!a)return;if(!b.dataset.ok){openSheet(`<h2>Revoke the bridge key?</h2><p class="muted">MT5 stops sending updates until you create a new key and paste it into the bridge. Data already synced stays.</p><div class="tools"><button class="btn dan" data-act="rvkey" data-ok="1">Revoke key</button><button class="btn" data-act="close">Cancel</button></div>`);return}
    try{await api('POST','/api/accounts/'+encodeURIComponent(a.id)+'/key/revoke',{});closeSheet();toast('Key revoked');loadReal(true);loadActivity()}catch(e){toast(e.message)}},
  async disc2(){const a=ACC();if(!a)return;try{await api('DELETE','/api/accounts/'+encodeURIComponent(a.id));S.accounts=S.accounts.filter(x=>x.id!==a.id);S.eng=null;D=DEMO;CUR='$';S.syncEvents=[];closeSheet();render();toast('Account disconnected');loadActivity()}catch(e){toast(e.message)}},
  pickphoto(){closeSheet();photoInput().click()},
  rmphoto(b){if(!b.dataset.ok){openSheet(`<h2>Remove your profile photo?</h2><p class="muted">Your initials will show instead. You can add a new photo at any time.</p><div class="tools"><button class="btn dan" data-act="rmphoto" data-ok="1">Remove photo</button><button class="btn" data-act="close">Cancel</button></div>`);return}
    api('DELETE','/api/profile/photo').then(r=>{S.user=r.user;closeSheet();render();toast('Profile photo removed');loadActivity()}).catch(e=>{closeSheet();toast(e.message)})},
  photosave(){photoUpload()},
  async uverify(b){try{await api('POST','/api/admin/users/'+b.dataset.id+'/verify',{verified:b.dataset.v==='1'});toast(b.dataset.v==='1'?'Member verified':'Verification removed');S.admin=await api('GET','/api/admin');render()}catch(e){toast(e.message)}},
  async logout(){try{await api('POST','/api/auth/logout',{})}catch(e){}closeSheet();showAuth('login')},
  async install(){const p=S.install;if(!p)return;S.install=null;closeSheet();try{p.prompt();await p.userChoice}catch(e){}render()},
  async ustatus(b){try{await api('POST','/api/admin/users/'+encodeURIComponent(b.dataset.id)+'/status',{status:b.dataset.s});S.admin=await api('GET','/api/admin/overview');render();toast('User updated')}catch(e){toast(e.message)}},
  /* Phase 4: bot, backtests, terminal */
  pfrun(){S.pf=null;render();loadPreflight();loadEngine()},
  async estest(){try{await api('POST','/api/engine/estop-test',{});toast('Emergency-stop test sent to the Trader');await loadEngine();render();let n=0;const w=setInterval(async()=>{n++;await loadEngine();if(!S.eng.engine.command||n>12){clearInterval(w);S.pf=null;await loadPreflight();render()}},5000)}catch(e){toast(e.message)}},
  async startdemo(){const E=S.eng,live=E&&E.account.account_type==='Real',w=live?'START LIVE '+E.account.login:'START DEMO';const v=(($('#sdv')||{}).value||'').trim().toUpperCase().replace(/\s+/g,' ');if(v!==w){toast('Type '+w+' to confirm');return}
    try{await api('POST','/api/engine/state',{action:'start',confirm:w});closeSheet();toast(live?'LIVE trading started':'Demo forward test started');await loadEngine();S.pf=null;loadPreflight();render();loadActivity()}catch(e){toast(e.message)}},
  async bot(b){const a=b.dataset.a,E=S.eng;if(!E)return;
    if(a==='start'&&E.account.account_type==='Real'){const P=S.pf,w='START LIVE '+E.account.login;openSheet(`<h2 class="neg">Start LIVE trading with real money?</h2><p class="muted">The bot will analyse ${esc(E.engine.symbol)} on every M5 close and may open trades on your <b>real account #${esc(E.account.login)}</b> with <b>real money</b>, using the certified ${esc((E.engine.params&&E.engine.params.version)||'')} rules at <b>${esc(String(E.engine.live_risk_pct))}% risk per trade</b>, a stop loss on every order, and the daily, weekly and drawdown limits. You can lose money. Results are not promised. You can pause, stop or withdraw at any time.</p><div class="field"><label for="sdv">Type ${esc(w)} to confirm</label><input id="sdv" autocomplete="off" autocapitalize="characters"></div><div class="tools" style="margin-top:12px"><button class="btn dan" data-act="startdemo">Start live trading</button><button class="btn" data-act="close">Cancel</button></div>`);const i=$('#sdv');if(i)i.focus();return}
    if(a==='start'){const P=S.pf;openSheet(`<h2>Start the MTF v2 demo forward test?</h2><p class="muted">The bot will analyse ${esc(E.engine.symbol)} on every M5 close and may open trades on your <b>demo</b> account #${esc(E.account.login)}, using the approved ${esc((E.engine.params&&E.engine.params.version)||'')} rules: risk ${P&&P.riskNow!=null?P.riskNow:0.5}% per trade with a stop loss on every order, daily, weekly and drawdown limits, Friday close. Results are measured, not promised.</p><div class="field"><label for="sdv">Type START DEMO to confirm</label><input id="sdv" autocomplete="off" autocapitalize="characters"></div><div class="tools" style="margin-top:12px"><button class="btn pri" data-act="startdemo">Start on demo</button><button class="btn" data-act="close">Cancel</button></div>`);const i=$('#sdv');if(i)i.focus();return}
    if(a==='stop'&&!b.dataset.ok){openSheet(`<h2>Emergency stop?</h2><p class="muted">The bot stops at once and opens no new trades. The TEMPOFX Trader closes the bot's open positions on ${E.account.account_type==='Real'?'your REAL account':'your demo account'} #${esc(E.account.login)} within about 15 seconds while MT5 is running. Your own manual trades are not touched.</p><div class="tools"><button class="btn dan" data-act="bot" data-a="stop" data-ok="1">${icon('alert')}Stop everything</button><button class="btn" data-act="close">Cancel</button></div>`);return}
    if(false){openSheet(`<h2>Start the bot again?</h2><p class="muted">It was emergency-stopped. It will trade your demo account again under the approved rules and your risk limits.</p><div class="tools"><button class="btn pri" data-act="bot" data-a="start" data-ok="1">Start again (demo)</button><button class="btn" data-act="close">Cancel</button></div>`);return}
    try{await api('POST','/api/engine/state',{action:a,confirm:b.dataset.ok==='1'});closeSheet();toast({start:'Bot started',resume:'Bot resumed',pause:'Bot paused',stop:'Emergency stop sent'}[a]||'Done');await loadEngine();render();loadActivity()}catch(e){closeSheet();toast(e.message)}},
  async tkey(b){const E=S.eng;if(!E)return;if(E.key&&!b.dataset.ok){openSheet(`<h2>Create a new trading key?</h2><p class="muted">The current key (••••${esc(E.key.hint)}) stops working at once. Paste the new key into the TEMPOFX Trader in MT5.</p><div class="tools"><button class="btn pri" data-act="tkey" data-ok="1">Create new key</button><button class="btn" data-act="close">Cancel</button></div>`);return}
    try{const r=await api('POST',E.account.account_type==='Real'?'/api/engine/live-key':'/api/engine/trade-key',{});openSheet(`<div class="ch"><h2>Your trading key</h2><span class="sp"></span><button class="btn sm" data-act="close">Done</button></div><p class="muted" style="margin-top:0">Copy it now and paste it into the TEMPOFX Trader in MT5 (step 5). It is shown only once and works only for your demo account. Never share it.</p><div class="field"><label for="tkey">Trading key</label><input id="tkey" readonly value="${esc(r.key)}" style="font-family:ui-monospace,monospace"></div><button class="btn pri" style="margin-top:12px" data-act="copy" data-v="${esc(r.key)}" data-l="Trading key copied">${icon('copy')}Copy key</button>`);loadEngine();loadActivity()}catch(e){toast(e.message)}},
  async histreq(){const m=+(($('#hmonths')||{}).value||6);try{await api('POST','/api/engine/history-request',{months:m});toast('Upload requested — keep the TEMPOFX Trader running in MT5');await loadEngine();render()}catch(e){toast(e.message)}},
  async btrun(){const v=id=>($('#'+id)||{}).value;try{const r=await api('POST','/api/backtests',{which:v('btwhich'),equity:+v('bteq'),commissionPerLot:+v('btcomm'),months:+v('btmonths')});toast('Backtest started');S.btWait=r.id;await loadEngine();render();btPoll()}catch(e){toast(e.message)}},
  async btopen(b){try{const r=await api('GET','/api/backtests/'+encodeURIComponent(b.dataset.id));S.btSel=r.backtest;render();setTimeout(()=>{const c=$('#btc');if(c)c.closest('section').scrollIntoView({behavior:'smooth'})},60)}catch(e){toast(e.message)}},
  btapprove(b){openSheet(`<h2>Approve these rules for the bot?</h2><p class="muted">The bot will use the exact rules from this backtest on your <b>demo</b> account from its next analysis. A backtest describes the past only and does not promise future results. Type <b>APPROVE</b> to confirm.</p><div class="field"><label for="apv">Type APPROVE</label><input id="apv" autocomplete="off" autocapitalize="characters"></div><div class="tools" style="margin-top:12px"><button class="btn pri" data-act="btapprove2" data-id="${esc(b.dataset.id)}">Approve for demo</button><button class="btn" data-act="close">Cancel</button></div>`);const i=$('#apv');if(i)i.focus()},
  async btapprove2(b){try{const r=await api('POST','/api/engine/approve',{backtestId:b.dataset.id,confirm:(($('#apv')||{}).value||'').trim().toUpperCase()});closeSheet();toast('Strategy version '+r.version+' approved for demo');await loadEngine();render();loadActivity()}catch(e){toast(e.message)}},
  ttf(b){TERM.tf=+b.dataset.v;TERM.replay=null;TERM.draw.draft=null;const r=$('#treplay');if(r)r.innerHTML='';document.querySelectorAll('[data-act=ttf]').forEach(x=>{x.classList.toggle('on',x===b);x.setAttribute('aria-pressed',x===b)});termLoad(true)},
  tdark(b){CH_DARK=!CH_DARK;try{localStorage.setItem('tfx-chdark',CH_DARK?'1':'0')}catch(e){}b.classList.toggle('on',CH_DARK);b.setAttribute('aria-pressed',CH_DARK);termTheme()},
  tshow(b){const k=b.dataset.k;TERM.show[k]=!TERM.show[k];b.classList.toggle('on',TERM.show[k]);try{localStorage.setItem('tfx-chshow2',JSON.stringify(TERM.show))}catch(e){}if(k==='ind'){const c=$('#tcard');if(c)c.classList.toggle('noind',!TERM.show.ind);termTheme()}if(TERM.data&&TERM.charts&&TERM.data.bars.length)termSeries(TERM.data.bars,TERM.data.digits,false)},
  dtool(b){const D=TERM.draw;D.tool=D.tool===b.dataset.k&&b.dataset.k!=='cursor'?'cursor':b.dataset.k;D.draft=null;if(D.tool!=='cursor')D.sel=null;drawBar();drawRender()},
  dcolor(b){const D=TERM.draw;D.color=b.dataset.c;const it=D.items.find(x=>x.id===D.sel);if(it){it.data={...it.data,color:D.color};drawRender();drawSave(it)}drawBar()},
  async ddel(){const D=TERM.draw,id=D.sel;if(!id)return;const it=D.items.find(x=>x.id===id);D.items=D.items.filter(x=>x.id!==id);D.sel=null;drawRender();drawBar();
    if(it&&!String(id).startsWith('tmp'))try{await api('DELETE','/api/chart/drawings/'+id);toast('Drawing deleted')}catch(e){toast(e.message||'Could not delete');drawLoad(D.symbol,true)}},
  dclear(){const n=TERM.draw.items.length;if(!n){toast('No drawings to delete');return}openSheet(`<h2>Delete all your drawings?</h2><p class="muted">This deletes your ${n} drawing${n>1?'s':''} on ${esc(TERM.draw.symbol||'')}. It cannot be undone. Only your own drawings are affected.</p><div class="tools"><button class="btn dan" data-act="dclear2">Delete ${n}</button><button class="btn" data-act="close">Cancel</button></div>`)},
  async dclear2(){const D=TERM.draw;closeSheet();try{const r=await api('DELETE','/api/chart/drawings?symbol='+encodeURIComponent(D.symbol));D.items=[];D.sel=null;drawRender();drawBar();toast(r.deleted+' drawing'+(r.deleted===1?'':'s')+' deleted')}catch(e){toast(e.message)}},
  dtextsave(){const D=TERM.draw,v=(($('#dtxt')||{}).value||'').trim();if(!v){toast('Write some text first');return}closeSheet();
    if(D.textId){const it=D.items.find(x=>x.id===D.textId);if(it){it.data={...it.data,text:v};drawRender();drawSave(it)}}else if(D.textAt)drawCreate('text',{...D.textAt,text:v});D.textId=D.textAt=null},
  zin(){const C=TERM.charts;if(!C)return;const ts=C.main.timeScale();ts.applyOptions({barSpacing:Math.min(60,ts.options().barSpacing*1.35)})},
  zout(){const C=TERM.charts;if(!C)return;const ts=C.main.timeScale();ts.applyOptions({barSpacing:Math.max(1.5,ts.options().barSpacing/1.35)})},
  zfit(){const C=TERM.charts,D0=TERM.data;if(!C||!D0)return;const n=D0.bars.length;C.main.timeScale().applyOptions({barSpacing:6});C.main.timeScale().setVisibleLogicalRange({from:Math.max(0,n-(innerWidth<600?70:140)),to:n+5})},
  async ckey(){try{const r=await api('POST','/api/chart/key',{});const o=$('#ckeyout');if(o)o.innerHTML=`<div class="keybox"><code>${esc(r.key)}</code><button class="btn sm" data-act="ckeycopy" data-k="${esc(r.key)}">Copy</button></div><p class="small muted" style="margin:4px 0 0">Shown once. Paste it into the Chart Feed's Inputs in MT5. A new key stops the old one.</p>`;loadActivity()}catch(e){toast(e.message)}},
  ckeycopy(b){copyText(b.dataset.k,'Chart Feed key copied')},
  cfsetup(){openSheet(`<div class="ch"><span class="sp"></span><button class="btn sm" data-act="close">Close</button></div>`+cfSetupHTML((TERM.data&&TERM.data.feed)||{}))},
  tfull(b){TERM.full=!TERM.full;try{if(TERM.full&&!document.fullscreenElement&&document.documentElement.requestFullscreen)document.documentElement.requestFullscreen({navigationUI:'hide'}).catch(()=>{});else if(!TERM.full&&document.fullscreenElement)document.exitFullscreen().catch(()=>{})}catch(e){}document.body.classList.toggle('tfull',TERM.full);b.textContent=TERM.full?'Exit full screen':'⤢ Full screen';if(TERM.full&&screen.orientation&&screen.orientation.lock)screen.orientation.lock('landscape').catch(()=>{});if(!TERM.full&&screen.orientation&&screen.orientation.unlock)try{screen.orientation.unlock()}catch(e){}},
  treplay(b){closeSheet();if(route()!=='live-trading'){TERM.pending=b.dataset.id;location.hash='live-trading';return}termReplay(b.dataset.id)},
  tmore(){TERM.more=true;const rl=$('#treplaylist');if(rl)rl.innerHTML=tradeReplayList()},
  tlive(){TERM.replay=null;const r=$('#treplay');if(r)r.innerHTML='';termLoad(true)},
  authtab(b){showAuth(b.dataset.m)},
  showpw(){const i=$('#au-pw');if(i)i.type=i.type==='password'?'text':'password'},
  retry(){location.reload()}
};
document.addEventListener('click',e=>{const b=e.target.closest('[data-act]');if(!b)return;if(b.dataset.act==='close'&&b.tagName==='A'){closeSheet();return}if(b.type==='checkbox')return;const f=ACT[b.dataset.act];if(f){e.preventDefault();f(b,e)}});
$('#veil').addEventListener('click',e=>{if(e.target.id==='veil'&&Date.now()-(S.sheetAt||0)>450)closeSheet()}); // a tap that opened a sheet must not also close it
document.addEventListener('keydown',e=>{if(e.key==='Escape')closeSheet();void 0});
document.addEventListener('change',e=>{const t=e.target;
  if(t.dataset.act==='themesw'){ACT.themesw(t);return}
  if(t.dataset.bind){let v=t.type==='checkbox'?t.checked:t.type==='number'?parseFloat(t.value):t.value;if(t.type==='number'){if(isNaN(v))return;const mn=parseFloat(t.min),mx=parseFloat(t.max);if(!isNaN(mn)&&v<mn)v=mn;if(!isNaN(mx)&&v>mx)v=mx;t.value=v}
    setPath(t.dataset.bind,v);const lab=t.labels&&t.labels[0]?t.labels[0].textContent:(t.getAttribute('aria-label')||t.dataset.bind);save('Changed '+lab.replace(/\s*\(.*\)$/,'')+' to '+(t.type==='checkbox'?(v?'on':'off'):v));toast('Saved');if(t.dataset.bind==='demo')render();return}
  if(['hmonths','btwhich','bteq','btcomm','btmonths'].includes(t.id)){(S.btf=S.btf||{})[t.id]=t.value;return}
  if(t.dataset.h){S.hist[t.dataset.h]=t.value;S.hist.n=25;render();return}
  if(t.dataset.r){S.repI=+t.value||0;render();return}
  if(route()==='risk'&&t.closest('#calc'))calc();
});
document.addEventListener('input',e=>{if(e.target&&e.target.id==='mwq'){MW.q=e.target.value;const tb=$('#mwbody');if(tb){const rows=mwRows();tb.innerHTML=rows.slice(0,200).map(mwRow).join('')||'<tr><td colspan="7" class="muted small">No instrument matches.</td></tr>'}return}});
document.addEventListener('input',e=>{const t=e.target;if(t.closest&&t.closest('#calc'))calc();if(t.dataset.h==='q'){clearTimeout(ACT.qt);ACT.qt=setTimeout(()=>{S.hist.q=t.value;S.hist.n=25;render();const q=$('#hq');if(q){q.focus();q.setSelectionRange(q.value.length,q.value.length)}},350)}});
function busy(f,on){const b=f.querySelector('button[type=submit]');if(b){b.disabled=on;if(on){b.dataset.t=b.innerHTML;b.textContent='Please wait…'}else if(b.dataset.t)b.innerHTML=b.dataset.t}}
document.addEventListener('submit',async e=>{e.preventDefault();const f=e.target;
  if(f.id==='authForm'){const mode=f.dataset.mode,err=$('#au-err');err.textContent='';busy(f,true);
    try{const body={email:$('#au-email').value.trim(),password:$('#au-pw').value};if(mode==='register'){body.name=$('#au-name').value.trim();body.ref=$('#au-ref').value.trim()}
      await api('POST','/api/auth/'+(mode==='register'?'register':'login'),body);
      if(mode==='register'){try{localStorage.removeItem('tempofx-ref')}catch(x){}}
      const me=await api('GET','/api/me');if(S.d.theme&&!(me.settings&&me.settings.theme)){me.settings=Object.assign({},me.settings,{theme:S.d.theme})}enter(me);if(mode==='register')toast('Welcome to TEMPOFX')}
    catch(x){err.textContent=x.message;busy(f,false)}return}
  if(f.id==='profForm'){busy(f,true);try{const r=await api('PUT','/api/profile',{name:$('#p-name').value.trim(),username:$('#p-user').value.trim().toLowerCase()});S.user=r.user;render();toast('Profile saved');loadActivity()}catch(x){toast(x.message);busy(f,false)}return}
  if(f.id==='pwForm'){busy(f,true);try{await api('POST','/api/auth/password',{current:$('#pw-cur').value,next:$('#pw-new').value});f.reset();toast('Password changed');loadActivity()}catch(x){toast(x.message)}busy(f,false);return}
  if(f.id==='acctForm'){const login=$('#a-login').value.trim(),server=$('#a-server').value.trim();if(!/^\d{5,12}$/.test(login)){toast('Account number should be 5–12 digits');return}if(!server){toast('Add the server name');return}
    busy(f,true);try{const r=await api('POST','/api/accounts',{type:$('#a-type').value,broker:($('#a-broker').value||'Exness').trim(),login,server,currency:$('#a-cur').value});S.accounts=[r.account,...S.accounts];selAcc(r.account.id);toast(accTag(r.account)+' account #'+r.account.login+' saved. Next: create its bridge key below');loadActivity()}catch(x){toast(x.message);busy(f,false)}}
});
// Back from Paystack: #subscription?ref=… → the server verifies the payment with Paystack (never trusted from the browser)
function payReturn(){const m=location.hash.match(/^#subscription\?ref=([A-Z0-9-]{6,60})$/);if(!m)return;history.replaceState(null,'','#subscription');if(!S.user)return;
  api('GET','/api/billing/verify?reference='+m[1]).then(r=>{toast(r.status==='success'?'Payment verified. Thank you!':'Payment not completed ('+r.status+'). You were not charged.');S.bill=null;render()}).catch(e=>toast(e.message))}
window.addEventListener('hashchange',()=>{payReturn();closeSheet();if(S.user){render();window.scrollTo(0,0)}});
const mq=matchMedia('(prefers-color-scheme: dark)');if(mq.addEventListener)mq.addEventListener('change',()=>{if(!S.d.theme){applyTheme();if(S.user)render()}});
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();S.install=e;const ib=$('#installBtn');if(ib)ib.hidden=false;if(S.user&&route()==='profile')render()});
window.addEventListener('appinstalled',()=>{S.install=null;const ib=$('#installBtn');if(ib)ib.hidden=true});

/* ---------- sign-in screen ---------- */
// What TEMPOFX does, shown before anyone signs up (desktop side panel and phone welcome card).
function welcomeList(){return `<ul class="list welcome">${[
  ['book','Learn','A free Academy, from forex basics to market structure, with clear drawings.'],
  ['live','See every signal','Entry, stop loss, take profit and the reason, in plain words.'],
  ['bot','You choose','Signals only, approve each trade, or let the bot trade for you.'],
  ['plug','Connect simply','Your MT5 demo or real account (Exness or any MT5 broker) with a private key. Never your password.'],
].map(([ic,b,t])=>`<li><span class="ok">${icon(ic)}</span><span><b>${b}.</b> ${t}</span></li>`).join('')}</ul><p class="small wnote">Start on demo with practice money. Use a real account only when you choose. Max 0.5% risk per trade, stop loss on every order.</p>`}
function showAuth(mode){
  termStop();S.eng=null;S.btSel=null;S.user=null;S.refs=null;S.admin=null;S.accounts=[];S.activity=[];applyTheme();
  $('.app').hidden=true;$('#tabbar').hidden=true;closeSheet();
  let ref='';try{ref=localStorage.getItem('tempofx-ref')||''}catch(e){}
  const reg=mode==='register',a=$('#auth');a.hidden=false;
  a.innerHTML=`<div class="auth"><aside class="auth-brand"><div class="logo">${logoHTML(40)}</div>
  <div class="auth-copy"><h1>Learn, get signals, and let the bot trade for you</h1><p>TEMPOFX is your trading assistant for MetaTrader 5. Your money stays in your own broker account, and you stay in control.</p>
  ${welcomeList()}</div>
  <p class="small" style="opacity:.7;margin:0">Trading carries risk of loss. No results are guaranteed.</p></aside>
  <main class="auth-main"><div class="auth-box"><div class="mlogo logo">${logoHTML(32)}</div>
  <section class="mwelcome"><h1>Learn, get signals, and let the bot trade for you</h1><p>Your trading assistant for MetaTrader 5. Your money stays in your own broker account.</p>${reg?welcomeList():''}</section>
  <div class="filters" role="tablist" style="margin:0 0 18px"><button role="tab" class="${!reg?'on':''}" data-act="authtab" data-m="login" aria-selected="${!reg}">Sign in</button><button role="tab" class="${reg?'on':''}" data-act="authtab" data-m="register" aria-selected="${reg}">Create account</button></div>
  <h2 style="margin:0 0 4px;font-size:26px;font-weight:800;letter-spacing:-.02em">${reg?'Create your TEMPOFX account':'Welcome back'}</h2><p class="muted" style="margin:0 0 18px">${reg?'It takes less than a minute.':'Sign in to your trading system.'}</p>
  <form id="authForm" data-mode="${reg?'register':'login'}" class="form" style="grid-template-columns:1fr" novalidate>
  ${reg?'<div class="field"><label for="au-name">Full name</label><input id="au-name" autocomplete="name" maxlength="40" required></div>':''}
  <div class="field"><label for="au-email">Email</label><input id="au-email" type="email" autocomplete="email" inputmode="email" autocapitalize="off" required></div>
  <div class="field"><label for="au-pw">Password</label><div style="display:flex;gap:8px"><input id="au-pw" type="password" autocomplete="${reg?'new-password':'current-password'}" minlength="8" required style="flex:1"><button type="button" class="btn" data-act="showpw" aria-label="Show or hide password">Show</button></div>${reg?'<span class="small muted">At least 8 characters with a letter and a number. Don\'t use your Exness password.</span>':''}</div>
  ${reg?`<div class="field"><label for="au-ref">Referral code (optional)</label><input id="au-ref" value="${esc(ref)}" autocapitalize="characters" maxlength="16" autocomplete="off"></div>`:''}
  <p id="au-err" class="neg small" role="alert" style="margin:0;min-height:1em;font-weight:600"></p>
  <button class="btn pri" type="submit" style="width:100%;min-height:50px;font-size:16px">${reg?'Create account':'Sign in'}</button></form>
  <p class="small muted" style="margin-top:16px">${reg?'Already have an account? <a href="#" data-act="authtab" data-m="login">Sign in</a>':'New to TEMPOFX? <a href="#" data-act="authtab" data-m="register">Create an account</a>'}</p></div></main></div>`;
  const first=$(reg?'#au-name':'#au-email');if(first&&matchMedia('(min-width:700px)').matches)first.focus();
}
function buildReal(r){
  const snap=r.snapshot;CUR=curSym(snap.currency);
  const trades=(r.trades||[]).map(t=>({...t,open:new Date(t.open),close:new Date(t.close)}));
  const flows=(r.flows||[]).map(f=>({...f,t:new Date(f.t)}));
  const events=[...flows.map(f=>({t:f.t,d:f.amt,kind:'flow'})),...trades.map(t=>({t:t.close,d:t.net,kind:'trade'}))].sort((a,b)=>a.t-b.t);
  const positions=(r.positions||[]).map(p=>({...p,open:new Date(p.opened_at)}));
  const orders=r.orders?r.orders.map(o=>({...o,placed:o.placed_at?new Date(o.placed_at):null})):null;
  return {real:true,snap,trades,flows,events,positions,orders,fl:sum(positions,p=>(+p.profit||0)+(+p.swap||0)),pos:null,equity:r.equity||[]};
}
const typing=()=>{const e=document.activeElement;return !!(e&&e.closest&&e.closest('#main')&&/^(INPUT|SELECT|TEXTAREA)$/.test(e.tagName))};
async function loadReal(force){
  const a=ACC();if(!a){if(D!==DEMO){D=DEMO;CUR='$';render()}return}
  if(S.loading.real)return;S.loading.real=1;
  try{const r=await api('GET','/api/accounts/'+encodeURIComponent(a.id)+'/data');
    if(r.account){const i=S.accounts.findIndex(x=>x.id===r.account.id);if(i>=0)S.accounts[i]=r.account}
    S.syncEvents=r.events||[];
    if(r.snapshot)D=buildReal(r);else{D=DEMO;CUR='$'}
    if(route()==='live-trading'&&TERM.charts&&!force)termSide();else if(force||!typing())render();
  }catch(e){if(e.status===401)showAuth('login')}
  finally{S.loading.real=0}
}
setInterval(()=>{if(S.user&&document.visibilityState==='visible'){if(ACC())loadReal();pollUnread();if(ACC()&&['bot','backtesting'].includes(route()))loadEngine();if(ACC()&&route()==='bot')loadPreflight()}},30000);
document.addEventListener('visibilitychange',()=>{if(S.user&&ACC()&&document.visibilityState==='visible')loadReal()});
function enter(me){
  S.user=me.user;S.owner=me.user.role==='founder';S.d=merge(DEF,me.settings||{});S.accounts=me.accounts||[];S.caps=me.caps||{};S.notifs=null;S.deliveries=null;S.serverReports=null;S.eng=null;S.btSel=null;S.btf={};S.unread=0;S.lastNotif=undefined;S.mkt=null;S.cal=null;S.calf=null;
  if(S.d.tz!==TZ){S.d.tz=TZ;save()}
  pollUnread();
  try{localStorage.setItem('tempofx-theme',S.d.theme||'')}catch(e){}
  $('#auth').hidden=true;$('#auth').innerHTML='';$('.app').hidden=false;$('#tabbar').hidden=false;
  setSync('Synced to your account',1);if(window.TFXS)TFXS.start();D=DEMO;CUR='$';payReturn();render();loadActivity();loadMarket();if(ACC())loadReal(true);
}
function showOffline(msg){$('.app').hidden=true;$('#tabbar').hidden=true;const a=$('#auth');a.hidden=false;a.innerHTML=`<div style="min-height:100vh;display:grid;place-items:center;padding:24px"><div class="card empty" style="max-width:440px">${mark(44)}<h3>Can't reach TEMPOFX right now</h3><p>${esc(msg||'Check your internet connection. If the server was asleep, it can take up to a minute to wake up.')}</p><button class="btn pri" data-act="retry">Try again</button></div></div>`}

window.TFX={api,toast,render,route,S};
/* ---------- start ---------- */
$('#logo').innerHTML=logoHTML(34);$('#botIc').innerHTML=icon('bot');applyTheme();
if('serviceWorker' in navigator&&location.protocol==='https:')navigator.serviceWorker.register('/sw.js').catch(()=>{});
(async()=>{
  const r=new URLSearchParams(location.search).get('ref');
  if(r&&/^[A-Za-z0-9-]{4,16}$/.test(r)){try{localStorage.setItem('tempofx-ref',r.toUpperCase())}catch(e){}history.replaceState(null,'',location.pathname+location.hash)}
  try{enter(await api('GET','/api/me'))}
  catch(e){if(e.status===401)showAuth(r?'register':'login');else showOffline()}
})();
}

// Leaving the device's full screen (Back or Esc) also leaves the chart's full screen.
document.addEventListener('fullscreenchange',()=>{if(!document.fullscreenElement&&TERM.full){TERM.full=false;document.body.classList.remove('tfull');const b=document.querySelector('[data-act=tfull]');if(b)b.textContent='⤢ Full screen'}});
