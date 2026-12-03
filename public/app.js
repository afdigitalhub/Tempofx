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
const P={bulb:'M9 18h6M10 21h4M12 3a6 6 0 00-4 10.5c.6.6 1 1.3 1 2.1V16h6v-.4c0-.8.4-1.5 1-2.1A6 6 0 0012 3z',home:'M3 11l9-7 9 7M5 10v10h14V10',live:'M12 12h.01M8.5 8.5a5 5 0 000 7M15.5 8.5a5 5 0 010 7M5.6 5.6a9 9 0 000 12.8M18.4 5.6a9 9 0 010 12.8',history:'M3 12a9 9 0 103-6.7L3 8M3 3v5h5M12 7v5l3 2',perf:'M5 20v-6M11 20V8M17 20V4M3 20h18',strategy:'M12 3l9 5-9 5-9-5 9-5zM3 13l9 5 9-5',risk:'M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6l8-3zM9 12l2 2 4-4',bot:'M5 9h14v10H5zM12 5v4M9 13h.01M15 13h.01M9.5 16h5M2.5 13v3M21.5 13v3',reports:'M6 3h9l4 4v14H6zM14 3v5h5M9 17v-3M12 17v-5M15 17v-2',wallet:'M3 7h16a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2zM3 7l12-4 2 4M16 13.5h2',ref:'M9 11a4 4 0 100-8 4 4 0 000 8zM2 21a7 7 0 0114 0M17 11a3 3 0 000-6M22 21a6 6 0 00-4-5.6',acct:'M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1',profile:'M12 12a4 4 0 100-8 4 4 0 000 8zM4 21a8 8 0 0116 0',admin:'M3 8l4 4 5-7 5 7 4-4-2 11H5z',status:'M10 6h10M10 12h10M10 18h10M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2',bell:'M6 16v-5a6 6 0 0112 0v5l2 2H4zM10 21h4',sun:'M12 16a4 4 0 100-8 4 4 0 000 8zM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',moon:'M21 13A9 9 0 1111 3a7 7 0 0010 10z',more:'M5 12h.01M12 12h.01M19 12h.01',up:'M3 17l6-6 4 4 8-8M15 7h6v6',down:'M3 7l6 6 4-4 8 8M15 17h6v-6',target:'M12 21a9 9 0 110-18 9 9 0 010 18zM12 16a4 4 0 110-8 4 4 0 010 8zM12 12h.01',copy:'M8 8h12v12H8zM4 16V4h12',check:'M5 12l5 5 9-10',x:'M6 6l12 12M18 6L6 18',clock:'M12 21a9 9 0 110-18 9 9 0 010 18zM12 7v5l3 2',lock:'M6 11h12v10H6zM8 11V7a4 4 0 018 0v4',ext:'M14 4h6v6M20 4l-9 9M18 14v6H4V6h6',plug:'M9 3v5M15 3v5M6 8h12v3a6 6 0 01-12 0zM12 17v4',user:'M12 12a4 4 0 100-8 4 4 0 000 8zM4 21a8 8 0 0116 0',share:'M18 8a3 3 0 100-6 3 3 0 000 6zM6 15a3 3 0 100-6 3 3 0 000 6zM18 22a3 3 0 100-6 3 3 0 000 6zM8.6 13.5l6.8 4M15.4 6.5l-6.8 4',alert:'M12 3l10 18H2zM12 10v4M12 17.5h.01'};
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
const hasData=()=>!!D.real||S.d.demo;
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
const DEF={theme:null,demo:true,period:'week',
  notif:{open:true,close:true,sl:true,tp:true,nosl:true,dailyLoss:true,dd:true,mt5:true,delay:true,restored:true,report:true,subscription:true,botStart:true,botStop:true},notifEmail:false,notifPush:false,reports:{daily:false,weekly:true,monthly:true},tz:null,
  strategy:{symbol:'EURUSD',ma:50,rsi:14,atr:14,atrMult:1.5,rr:2,rsiLow:40,rsiHigh:60,closedOnly:true},
  risk:{riskPct:0.5,maxDaily:2,maxDD:8,maxSpread:1.5,onePerSymbol:true,sessStart:'07:00',sessEnd:'20:00'}};
const clone=o=>JSON.parse(JSON.stringify(o));
function merge(a,b){const o=clone(a);if(!b||typeof b!=='object')return o;for(const k of Object.keys(a)){if(!(k in b))continue;o[k]=(a[k]&&typeof a[k]==='object'&&!Array.isArray(a[k]))?merge(a[k],b[k]):b[k]}return o}
const S={d:clone(DEF),user:null,owner:false,accounts:[],refs:null,activity:[],admin:null,errors:[],hist:{q:'',side:'all',res:'all',period:'all',n:25},rep:'daily',install:null,loading:{}};
try{const l=localStorage.getItem('tempofx-theme');if(l==='dark'||l==='light')S.d.theme=l}catch(e){}
window.addEventListener('error',e=>{S.errors.unshift({t:new Date(),x:String(e.message||'Error')});S.errors.length=Math.min(S.errors.length,20)});
async function api(method,url,body){
  const r=await fetch(url,{method,credentials:'same-origin',headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined});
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
const ACC=()=>S.accounts[0]||null;
const displayName=()=>(S.user&&S.user.display_name)||(S.owner?'Tempofx':'Trader');
const initials=()=>displayName().split(/\s+/).map(w=>w[0]||'').join('').slice(0,2).toUpperCase()||'T';
const goodPhoto=p=>typeof p==='string'&&/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(p);
const avatar=()=>{const p=S.user&&S.user.photo;return goodPhoto(p)?`<img alt="" src="${esc(p)}">`:esc(initials())};
/* ---------- pages ---------- */
const PAGES=[
 ['dashboard','Dashboard','home','Trading'],['live-trading','Live trading','live'],['history','Trade history','history'],['performance','Analytics','perf'],['insights','Insights','bulb'],['strategy','Strategy','strategy'],['risk','Risk management','risk'],['bot','Bot settings','bot'],['reports','Reports','reports'],
 ['notifications','Notifications','bell','Account'],['wallet','Wallet','wallet'],['accounts','Connected accounts','acct'],['referrals','Referrals','ref'],['profile','Profile & preferences','profile'],
 ['admin','Admin command centre','admin','Founder'],['build-status','Build status','status']];
const route=()=>{const h=location.hash.slice(1);return PAGES.some(p=>p[0]===h)?h:'dashboard'};
function navHTML(cur){return PAGES.map(([id,t,ic,sec])=>(sec?`<div class="sec">${sec}</div>`:'')+`<a href="#${id}" class="${id===cur?'on':''}"${id===cur?' aria-current="page"':''}>${icon(ic)}${t}${id==='accounts'?'<span class="dot '+health().dot+'" style="margin-left:auto" title="'+esc(health().short)+'"></span>':''}${id==='notifications'&&S.unread?'<span class="pip navpip">'+(S.unread>99?'99+':S.unread)+'</span>':''}</a>`).join('')}
function topbar(title,sub){
  const m=applyTheme(),h=NOW.getHours(),g=h<12?'Good morning':h<17?'Good afternoon':'Good evening';
  const head=title?`<div class="hello"><h1>${title}</h1><p>${sub||''}</p></div>`:`<div class="hello"><h1>${g}, <em>${esc(displayName())}</em>${S.owner?`<span title="Founder" style="color:var(--g);display:inline-flex">${icon('check')}</span>`:''}</h1><p>Your MTF Intelligent Trading System${S.owner?' · Founder':''}</p></div>`;
  return `<div class="mtop"><a class="logo" href="#dashboard">${logoHTML(28)}</a><span style="flex:1"></span><button class="ib" data-act="bell" aria-label="Notifications${S.unread?' ('+S.unread+' unread)':''}">${icon('bell')}<span class="pip"${S.unread?'':' hidden'}>${S.unread>99?'99+':S.unread||''}</span></button><button class="ib" data-act="theme" aria-label="Switch to ${m==='dark'?'light':'dark'} mode">${icon(m==='dark'?'sun':'moon')}</button></div>
  <div class="top"><a href="#profile" class="av" aria-label="Your profile">${avatar()}</a>${head}
  <div class="tools"><a class="status" href="#accounts"><span class="dot ${health().dot}"></span><span><b>${ACC()?'Exness MT5 #'+esc(ACC().login):'Bot offline'}</b><small>${esc(health().short)}</small></span></a>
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
  if(D.real){const h=health(),a=ACC();return `<div class="demo live ${h.k}"><span class="tag">${h.k==='live'?'LIVE':'MT5'}</span><span>Real data from Exness MT5 ${esc(a.account_type)} #${esc(a.login)} · ${esc(h.t)}</span><a class="btn sm" href="#accounts">Connection</a></div>`}
  const err=ACC()&&health().k==='error'?`<div class="demo err"><span class="tag">SYNC</span><span>${esc(health().t)}</span><a class="btn sm" href="#accounts">Fix it</a></div>`:'';
  return err+(S.d.demo?`<div class="demo"><span class="tag">DEMO</span><span>Sample data for design review — not real trading results. Real figures appear once your Exness MT5 bridge syncs.</span><button class="btn sm" data-act="demo">Hide demo data</button></div>`:'');
}
function emptyConnect(what){return `<div class="card empty"><span class="ei">${icon('plug')}</span><h3>${ACC()?'Waiting for the first sync from MT5':'No trading account connected'}</h3><p>${what||'This page fills with real figures from your Exness MT5 account once the secure bridge is connected.'}</p><div class="tools" style="justify-content:center"><a class="btn pri" href="#accounts">${icon('plug')}${ACC()?'Open connection steps':'Connect Exness MT5'}</a><button class="btn" data-act="demo">Show demo data</button></div></div>`}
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

function pgDashboard(){
  if(!hasData())return topbar()+`<div class="kpis">${['Account balance','Net profit','Total loss','Win rate','Total trades'].map(l=>kpi('clock',l,'—','<span class="chip mut">Not connected</span>')).join('')}</div>`+emptyConnect();
  const p=S.d.period,A=account(),st=stats(inPeriod(p),periodStart(p)),dd=drawdown(),all=stats(D.trades),R=S.d.risk;chartPts=series(p);
  const lbl=PERIODS.find(x=>x[0]===p)[1],recent=st.T.slice(-5).reverse();
  return topbar()+`<div class="filters" role="tablist" aria-label="Period">${PERIODS.map(([k,t])=>`<button role="tab" aria-selected="${k===p}" class="${k===p?'on':''}" data-act="period" data-p="${k}">${t}</button>`).join('')}</div>
  <div class="kpis">${kpi('wallet','Account balance',money(A.bal),chipPct(st.growth))}${kpi('up','Net profit · '+lbl.toLowerCase(),money(st.net,1),'',st.net<0)}${kpi('down','Total losses · '+lbl.toLowerCase(),money(st.loss),'<span class="chip mut">'+st.l.length+' losing</span>',true)}${kpi('target','Win rate',st.T.length?pct(st.wr):'—','<span class="chip mut">'+st.w.length+' won · '+st.l.length+' lost</span>')}${kpi('strategy','Total trades',String(st.T.length),'<span class="chip mut">'+lbl+'</span>')}</div>
  <div class="card strip">${[['Equity',money(A.eq)],['Used margin',money(A.margin)],['Free margin',money(A.free)],['Floating P/L',`<span class="${A.fl>=0?'pos':'neg'}">${money(A.fl,1)}</span>`],['Realised profit',`<span class="pos">${money(st.profit,1)}</span>`],['Winning trades',st.w.length],['Losing trades',st.l.length],['Current drawdown',pct(dd.cur,2)]].map(([a,b])=>`<div><span>${a}</span><b class="num">${b}</b></div>`).join('')}</div>
  <div class="grid">
   <section class="card s8"><div class="ch"><h2>Account growth</h2><span class="sp"></span><span class="chip${st.growth<0?' neg':''}">${pct(st.growth,2,true)} · ${lbl}</span></div><div class="fig" id="gfig"><svg id="gchart" role="img" aria-label="Account balance over ${lbl}"></svg><div class="tip" id="gtip"></div></div><p class="small muted" style="margin:8px 0 0">Balance line. Hollow dots mark deposits or withdrawals, which are not counted as trading profit.</p></section>
   <section class="card s4"><div class="ch"><h2>Trading bot status</h2><span class="sp"></span><span class="chip mut">Offline</span></div><div class="botst"><div class="botbig">${icon('bot')}</div><div class="kvlist small"><div><span>Market</span><b>${esc(S.d.strategy.symbol)}</b></div><div><span>Strategy</span><b>H1 → M15 → M5</b></div><div><span>Indicators</span><b>MA ${S.d.strategy.ma} · RSI ${S.d.strategy.rsi} · ATR ${S.d.strategy.atr}</b></div><div><span>Risk per trade</span><b>${R.riskPct}%</b></div><div><span>Reward ratio</span><b>1:${S.d.strategy.rr}</b></div><div><span>Mode</span><b>DEMO</b></div></div></div></section>
   <section class="card s4" style="order:3"><div class="ch"><h2>Performance <span class="muted" style="font-weight:600;font-size:14px">(${lbl.toLowerCase()})</span></h2></div><div class="perf">${ring(st.wr/100,st.T.length?pct(st.growth,1,true):'—','Return')}<div class="kvlist small"><div><span>Total profit</span><b class="pos">${money(st.profit)}</b></div><div><span>Total loss</span><b class="neg">${money(st.loss)}</b></div><div><span>Net profit</span><b class="${st.net>=0?'pos':'neg'}">${money(st.net,1)}</b></div><div><span>Win rate (ring)</span><b>${st.T.length?pct(st.wr):'—'}</b></div><div><span>Trades</span><b>${st.T.length}</b></div></div></div></section>
   <section class="card s8" style="order:4"><div class="ch"><h2>Recent trades</h2><span class="sp"></span><a href="#history" class="btn sm">View all</a></div>${recent.length?`<div class="scroll"><table class="stack"><thead>${tradeHead()}</thead><tbody>${tradeRows(recent)}</tbody></table></div>`:`<div class="empty"><span class="ei">${icon('history')}</span><p>No trades closed ${lbl.toLowerCase()==='today'?'today':'in this period'} yet.</p></div>`}</section>
   <section class="card s12" style="order:5"><div class="ch"><h2>Risk summary</h2><span class="sp"></span><span style="color:var(--g)">${icon('risk')}</span></div><div class="kvlist kv2 small"><div><span>Planned risk per trade</span><b class="pos">${R.riskPct}%</b></div><div><span>Target reward ratio (R:R)</span><b class="pos">1:${S.d.strategy.rr}</b></div><div><span>Maximum drawdown (realised)</span><b>${pct(dd.max,1)}</b></div><div><span>Current drawdown</span><b>${pct(dd.cur,2)}</b></div><div><span>Max daily loss limit</span><b>${R.maxDaily}%</b></div><div><span>Max drawdown limit</span><b>${R.maxDD}%</b></div><div><span>Max spread</span><b>${R.maxSpread} pips</b></div><div><span>All-time win rate</span><b>${pct(all.wr)}</b></div></div></section>
  </div>`;
}

function pgLive(){
  const h=topbar('Live trading','What the bot sees on each timeframe, and any open position.');
  if(!hasData())return h+emptyConnect('Market analysis and open positions stream here from MetaTrader 5 through the TEMPOFX bridge.');
  if(D.real)return h+`<div class="grid"><section class="card s12"><div class="ch"><h2>Market analysis</h2><span class="sp"></span><span class="chip mut">Bot engine · Phase 4</span></div><p class="muted" style="margin:0">The H1 → M15 → M5 analysis with MA ${S.d.strategy.ma}, RSI ${S.d.strategy.rsi} and ATR ${S.d.strategy.atr} runs once the bot engine is built. Your open positions below are real and update with every sync.</p></section>${positionsCard(D.positions,'s12')}</div>`;
  const p=D.pos,c=p.cur;
  const tf=[['H1','Market direction','Bullish','pos',['Price above MA 50 ('+(c-0.0021).toFixed(5)+')','MA 50 sloping up','Higher highs and higher lows'],'Pass'],
            ['M15','Structure & pullback','Pullback held','pos',['Pullback touched MA 50','RSI 14 dipped to 43, now 49','Structure still bullish'],'Pass'],
            ['M5','Entry & execution','Position open','pos',['Closed candle above swing high','RSI 14 at 56','Spread 0.9 pips (max '+S.d.risk.maxSpread+')'],'Entered']];
  return h+`<div class="grid">
  <section class="card s12"><div class="ch"><h2>${esc(S.d.strategy.symbol)} · current bias <span class="pos">bullish</span></h2><span class="sp"></span><span class="chip amb">Demo snapshot · not a live feed</span></div>
  <div class="tf">${tf.map(([t,n,v,cl,list,badge])=>`<div class="tfc"><div class="h"><span class="muted small" style="font-weight:700">${t} · ${n}</span><span class="chip">${icon('check')}${badge}</span></div><b class="${cl}">${v}</b><ul class="list small">${list.map(x=>`<li><span class="ok">${icon('check')}</span>${esc(x)}</li>`).join('')}</ul></div>`).join('')}</div></section>
  <section class="card s5"><div class="ch"><h2>Indicator readings</h2></div><div class="scroll"><table><thead><tr><th>Timeframe</th><th class="r">MA ${S.d.strategy.ma}</th><th class="r">RSI ${S.d.strategy.rsi}</th><th class="r">ATR ${S.d.strategy.atr}</th></tr></thead><tbody>
  <tr><td>H1</td><td class="r">${(c-0.0021).toFixed(5)}</td><td class="r">58.4</td><td class="r">13.8 pips</td></tr><tr><td>M15</td><td class="r">${(c-0.0007).toFixed(5)}</td><td class="r">49.1</td><td class="r">6.2 pips</td></tr><tr><td>M5</td><td class="r">${(c-0.0003).toFixed(5)}</td><td class="r">56.0</td><td class="r">3.1 pips</td></tr></tbody></table></div>
  <p class="small muted" style="margin:10px 0 0">Readings use closed candles only. Current price ${c.toFixed(5)}.</p></section>
  ${positionsCard(D.positions,'s7')}</div>`;
}
function positionsCard(list,span){return `<section class="card ${span}"><div class="ch"><h2>Open positions</h2><span class="sp"></span><span class="chip ${list.length?'':'mut'}">${list.length} open</span>${D.real?'':'<span class="chip amb">Demo</span>'}</div>${list.length?`<div class="scroll"><table class="stack"><thead><tr><th>Pair</th><th>Type</th><th class="r">Entry</th><th class="r">Stop loss</th><th class="r">Take profit</th><th class="r">Size</th><th class="r">Current</th><th class="r">Floating P/L</th><th>Opened</th></tr></thead><tbody>${list.map(p=>{const f=(+p.profit||0)+(+p.swap||0);return `<tr><td>${esc(p.symbol)}</td><td><span class="side-b ${p.side==='SELL'?'SELL':'BUY'}">${p.side==='SELL'?'SELL':'BUY'}</span></td><td class="r">${fp(p.price_open)}</td><td class="r">${fp(p.sl)}</td><td class="r">${fp(p.tp)}</td><td class="r">${(+p.volume).toFixed(2)} lot</td><td class="r">${fp(p.price_current)}</td><td class="r ${f>=0?'pos':'neg'}"><b>${money(f,1)}</b></td><td>${fdt(p.open)}</td></tr>`}).join('')}</tbody></table></div>${list.some(p=>!(+p.sl))?'<p class="small neg" style="margin:10px 0 0;font-weight:600">A position without a stop loss is open. Your rules require one on every trade.</p>':''}`:`<div class="empty"><span class="ei">${icon('live')}</span><p>No open positions right now.</p></div>`}</section>`}

function histFiltered(){const f=S.hist,from=periodStart(f.period),q=f.q.trim().toLowerCase();return D.trades.filter(t=>t.close>=from&&(f.side==='all'||t.side===f.side)&&(f.res==='all'||(f.res==='win'?t.net>0:f.res==='loss'?t.net<=0:t.res===f.res))&&(!q||[t.id,t.sym,t.entry,t.exit,t.res].join(' ').toLowerCase().includes(q))).reverse()}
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
  <section class="card s7"><div class="ch"><h2>MTF strategy v1 · ${esc(s.symbol)}</h2><span class="sp"></span><span class="chip amb">Documented · engine in Phase 4</span></div>
  <div class="rule"><b>1 · H1 decides the direction</b><p>Buy only when the last closed H1 candle is above MA ${s.ma} and MA ${s.ma} is rising with higher highs and higher lows. Sell only in the mirror case. If H1 structure is unclear, no trade.</p></div>
  <div class="rule"><b>2 · M15 confirms the pullback</b><p>Wait for price to pull back to the M15 MA ${s.ma} while structure holds. For buys RSI ${s.rsi} dips to ${s.rsiLow}–50 and turns up; for sells it rises to 50–${s.rsiHigh} and turns down.</p></div>
  <div class="rule"><b>3 · M5 times the entry</b><p>Enter only after a closed M5 candle breaks the last swing in the trend direction, spread is at or below ${S.d.risk.maxSpread} pips and the session window is open.</p></div>
  <div class="rule"><b>4 · Stop loss and take profit</b><p>Stop loss beyond the M15 pullback swing, at least ${s.atrMult} × ATR ${s.atr}. Take profit at ${s.rr} × the stop distance (1:${s.rr}).</p></div>
  <div class="rule"><b>5 · Position size</b><p>Lot = (equity × ${S.d.risk.riskPct}%) ÷ (stop distance in pips × pip value). Rounded down to the broker's lot step. If even the minimum lot risks more than ${S.d.risk.riskPct}%, the trade is skipped and the reason is logged.</p></div>
  <div class="rule"><b>6 · Every decision is recorded</b><p>Taken and rejected setups are logged with the reason, so results can be measured per setup and repeated mistakes found.</p></div></section>
  <section class="card s5"><div class="ch"><h2>Configuration</h2></div><div class="form">
  <div class="field full"><label for="f-strategy.symbol">Instrument</label><select id="f-strategy.symbol" data-bind="strategy.symbol"><option${s.symbol==='EURUSD'?' selected':''}>EURUSD</option></select></div>
  ${num('strategy.ma','Moving average',s.ma,1,'period',5,400)}${num('strategy.rsi','RSI',s.rsi,1,'period',2,50)}${num('strategy.atr','ATR',s.atr,1,'period',2,50)}${num('strategy.atrMult','Stop = ATR ×',s.atrMult,0.1,'',0.5,5)}${num('strategy.rr','Reward ratio 1:',s.rr,0.1,'',1,5)}${num('strategy.rsiLow','RSI pullback low',s.rsiLow,1,'',10,50)}</div>
  <div class="tog"><span><b>Closed candles only</b><br><span class="small muted">Required by your rules</span></span><input type="checkbox" class="sw" checked disabled aria-label="Closed candles only"></div>
  <p class="small muted">Changes save to your account as a draft for the bot. When the engine exists, any change must pass a backtest and demo forward test before it can be used live.</p></section></div>`;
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
  <div class="field"><label for="f-risk.sessStart">Trading session starts</label><input id="f-risk.sessStart" type="time" value="${esc(R.sessStart)}" data-bind="risk.sessStart"></div><div class="field"><label for="f-risk.sessEnd">Session ends</label><input id="f-risk.sessEnd" type="time" value="${esc(R.sessEnd)}" data-bind="risk.sessEnd"></div></div>
  <div class="tog"><span><b>One position per symbol</b><br><span class="small muted">Per strategy instance</span></span><input type="checkbox" class="sw" data-bind="risk.onePerSymbol"${R.onePerSymbol?' checked':''} aria-label="One position per symbol"></div>
  <p class="small muted">Risk per trade is capped at 0.5% as you set. When the daily loss or drawdown limit is hit, the bot stops opening trades until you resume it.</p></section></div>`;
}
function calc(){const o=$('#cout');if(!o)return;const g=id=>parseFloat($('#'+id).value);const eq=g('c-eq'),rk=g('c-risk'),en=g('c-en'),sl=g('c-sl'),rr=g('c-rr'),dir=$('#c-dir').value;
  if(!(eq>0&&rk>0&&en>0&&sl>0&&rr>0)){o.innerHTML='<p class="muted small">Fill in every box to see the size.</p>';return}
  const s=dir==='BUY'?1:-1,pips=(en-sl)*s*1e4;if(pips<=0){o.innerHTML=`<div class="demo" style="margin:0">${icon('alert')} For a ${dir}, the stop loss must be ${dir==='BUY'?'below':'above'} the entry price.</div>`;return}
  const riskAmt=eq*rk/100,raw=riskAmt/(pips*10),lot=Math.floor(raw*100+1e-9)/100,tp=en+s*pips*rr*1e-4;
  if(lot<0.01){o.innerHTML=`<div class="demo" style="margin:0;background:var(--rs);color:var(--rt)">${icon('x')} Skip this trade: the smallest lot (0.01) would risk ${money(pips*0.1)}, more than your ${money(riskAmt)} limit.</div>`;return}
  o.innerHTML=`<div class="kvlist"><div><span>Stop distance</span><b>${pips.toFixed(1)} pips</b></div><div><span>Money at risk (limit)</span><b>${money(riskAmt)}</b></div><div><span>Lot size</span><b class="pos" style="font-size:20px">${lot.toFixed(2)}</b></div><div><span>Actual risk at that lot</span><b class="neg">${money(lot*pips*10)}</b></div><div><span>Take profit at 1:${rr}</span><b>${tp.toFixed(5)}</b></div><div><span>Profit if TP is hit</span><b class="pos">${money(lot*pips*rr*10,1)}</b></div></div>`}

function pgBot(){
  return topbar('Bot settings','Control panel for the TEMPOFX trading engine. Demo is the default; live never switches on by itself.')+`<div class="grid">
  <section class="card s6"><div class="ch"><h2>Engine</h2><span class="sp"></span><span class="chip mut">Not built yet · Phase 4</span></div>
  <div class="kvlist"><div><span>Mode</span><b>DEMO</b></div><div><span>Status</span><b>Offline</b></div><div><span>Market</span><b>${esc(S.d.strategy.symbol)}</b></div><div><span>Execution</span><b>MT5 Expert Advisor on Windows PC or VPS</b></div></div>
  <div class="tools" style="margin-top:14px"><button class="btn pri" disabled>Start</button><button class="btn" disabled>Pause</button><button class="btn" disabled>Resume</button><button class="btn dan" disabled>${icon('alert')}Emergency stop</button></div>
  <p class="small muted">These controls become active once the bridge (Phase 2) and the engine (Phase 4) are built and tested. Emergency stop will close the bot's positions and block new entries.</p></section>
  <section class="card s6"><div class="ch"><h2>Live trading</h2><span class="sp"></span>${icon('lock')}</div>
  <p>Live mode stays locked until all of these are true:</p><ul class="list"><li><span class="wait">${icon('clock')}</span>Backtest of the strategy completed and reviewed</li><li><span class="wait">${icon('clock')}</span>At least 4 weeks of demo forward testing</li><li><span class="wait">${icon('clock')}</span>Risk limits confirmed by you</li><li><span class="wait">${icon('clock')}</span>You type a confirmation phrase to switch on</li></ul>
  <button class="btn" disabled style="margin-top:12px">${icon('lock')}Switch to live</button><p class="small muted">No result is ever guaranteed. Trading carries the risk of loss.</p></section>
  <section class="card s12"><div class="ch"><h2>Decision log</h2><span class="sp"></span>${S.d.demo&&!D.real?'<span class="chip amb">Demo examples</span>':''}</div>
  ${S.d.demo&&!D.real?`<div class="scroll"><table class="stack"><thead><tr><th>Time</th><th>Decision</th><th>Reason</th></tr></thead><tbody>${[[DEMO.pos.open,'Taken','H1 bullish above MA 50 · M15 pullback, RSI 43 → 49 · M5 closed above swing high · spread 0.9'],[new Date(+DEMO.pos.open-52*6e4),'Rejected','Spread 2.1 pips above the 1.5 limit'],[new Date(+DEMO.pos.open-3*36e5),'Rejected','H1 structure unclear: price crossing MA 50'],[new Date(+DEMO.pos.open-26*36e5),'Rejected','Minimum lot would exceed 0.5% risk (stop 31 pips)']].map(([t,a,b])=>`<tr><td>${fdt(t)}</td><td><b>${a.startsWith('Taken')?'Taken · BUY '+DEMO.pos.lot.toFixed(2):a}</b></td><td style="white-space:normal">${b}</td></tr>`).join('')}</tbody></table></div>`:`<div class="empty"><span class="ei">${icon('bot')}</span><p>Every trade the engine takes or rejects will be recorded here with the reason.</p></div>`}</section></div>`;
}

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
  const a=ACC(),h=health(),head=topbar('Connected accounts','Your Exness MT5 account, linked by the read-only TEMPOFX Bridge. No passwords, ever.');
  const how=`<section class="card s5"><div class="ch"><h2>How the bridge works</h2></div><ul class="list small"><li><span class="ok">${icon('check')}</span>A small Expert Advisor runs inside MT5 on your Windows computer or VPS.</li><li><span class="ok">${icon('check')}</span>It only reads balance, equity, open positions and trade history, and sends them here over HTTPS.</li><li><span class="ok">${icon('check')}</span>It never opens, changes or closes trades, and never sees your password.</li><li><span class="ok">${icon('check')}</span>It proves who it is with a bridge key that you can replace or revoke any time.</li><li><span class="ok">${icon('check')}</span>TEMPOFX checks the account number, server and Demo/Real type before accepting any data.</li></ul><p class="small muted" style="margin:12px 0 0">Exness has no public API for trading accounts, so this uses MT5's own supported route. MT5 must stay open for figures to stay live.</p></section>`;
  if(!a)return head+`<div class="grid"><section class="card s7"><div class="ch"><h2>Step 1 · Save your Exness MT5 account</h2></div>
  <form id="acctForm" class="form"><div class="field"><label for="a-type">Account type</label><select id="a-type"><option>Demo</option><option>Real</option></select></div>
  <div class="field"><label for="a-login">MT5 account number</label><input id="a-login" inputmode="numeric" required placeholder="e.g. 12345678" autocomplete="off"></div>
  <div class="field"><label for="a-server">Server name</label><input id="a-server" required placeholder="e.g. Exness-MT5Trial9" autocomplete="off" autocapitalize="off"></div>
  <div class="field"><label for="a-cur">Account currency</label><select id="a-cur">${['USD','USC','EUR','GBP'].map(x=>`<option>${x}</option>`).join('')}</select></div>
  <div class="full"><button class="btn pri" type="submit">${icon('plug')}Save account</button></div></form>
  <p class="small muted">Only the account number and server. Find both in MT5: File → Login to Trade Account, or at the top of the Navigator panel. Never enter a password here.</p></section>${how}</div>`;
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
  <section class="card s6"><div class="ch"><h2>Summary</h2></div><div class="kvlist"><div><span>Total referrals</span><b>${R.total}</b></div><div><span>Registered</span><b>${R.total}</b></div><div><span>Verified</span><b>${R.verified}</b></div><div><span>Referral commission</span><b>Not configured</b></div><div><span>Payouts</span><b>$0.00</b></div></div><p class="small muted">Commission stays off until an authorised programme is set up. No estimated earnings are ever shown.</p></section>
  <section class="card s6"><div class="ch"><h2>Referral history</h2></div>${R.history.length?`<div class="scroll"><table class="stack"><thead><tr><th>Joined</th><th>Name</th><th>Status</th></tr></thead><tbody>${R.history.map(x=>`<tr><td>${fd(new Date(x.joined))}</td><td>${esc(x.name)}</td><td><span class="chip ${x.verified?'':'mut'}">${x.verified?'Verified':'Registered'}</span></td></tr>`).join('')}</tbody></table></div>`:`<div class="empty"><span class="ei">${icon('ref')}</span><p>No referrals yet. People who sign up with your link will appear here.</p></div>`}</section>
  <section class="card s6"><div class="ch"><h2>Terms</h2></div><ul class="list small"><li>• Each user gets one unique code. Self-referrals don't count.</li><li>• A referral is verified once the new user has connected a trading account.</li><li>• No commission is paid until an authorised programme is set up. If commission comes from the Exness partner programme, its own conditions apply and will be shown here.</li><li>• TEMPOFX never shows estimated or invented earnings.</li></ul></section></div>`;
}

function pgProfile(){
  const u=S.user,n=S.d.notif,m=applyTheme();
  return topbar('Profile & preferences','Your private TEMPOFX account.')+`<div class="grid">
  <section class="card s6"><div class="ch"><h2>Personal profile</h2><span class="sp"></span><span class="chip">${u.role==='founder'?'Founder · Admin':u.role==='admin'?'Admin':'Trader'}</span></div>
  <div style="display:flex;gap:14px;align-items:center;margin-bottom:14px"><span class="av" style="width:72px;height:72px;font-size:24px">${avatar()}</span><div class="tools"><label class="btn sm" for="photo" tabindex="0">Change photo</label><input type="file" id="photo" accept="image/*" hidden>${u.photo?'<button class="btn sm" data-act="rmphoto">Remove</button>':''}</div></div>
  <form id="profForm" class="form"><div class="field"><label for="p-name">Display name</label><input id="p-name" value="${esc(u.display_name)}" maxlength="40" required></div>
  <div class="field"><label for="p-user">Username</label><input id="p-user" value="${esc(u.username||'')}" placeholder="e.g. tempofx" maxlength="24" autocapitalize="off" autocomplete="off"></div>
  <div class="field full"><label for="p-email">Email</label><input id="p-email" type="email" value="${esc(u.email)}" readonly></div>
  <div class="full"><button class="btn pri" type="submit">Save profile</button></div></form></section>
  <section class="card s6"><div class="ch"><h2>Appearance</h2></div><div class="tog"><span><b>Dark mode</b><br><span class="small muted">Saved to your account, so it follows you to every device</span></span><input type="checkbox" class="sw" data-act="themesw"${m==='dark'?' checked':''} aria-label="Dark mode"></div>
  <div class="tog"><span><b>Show demo data</b><br><span class="small muted">Sample figures, only while no MT5 account is syncing</span></span><input type="checkbox" class="sw" data-bind="demo"${S.d.demo?' checked':''} aria-label="Show demo data"></div>
  ${S.install?`<div class="tog"><span><b>Install the app</b><br><span class="small muted">Adds TEMPOFX to your home screen</span></span><button class="btn sm pri" data-act="install">Install</button></div>`:''}
  <div class="ch" style="margin-top:18px"><h2>Security</h2></div>
  <form id="pwForm" class="form"><div class="field"><label for="pw-cur">Current password</label><input id="pw-cur" type="password" autocomplete="current-password" required></div><div class="field"><label for="pw-new">New password</label><input id="pw-new" type="password" autocomplete="new-password" minlength="8" required></div><div class="full tools"><button class="btn" type="submit">${icon('lock')}Change password</button><button class="btn dan" type="button" data-act="logout">Sign out</button></div></form>
  <p class="small muted">Changing your password signs you out on every other device. Never reuse your Exness password here.</p></section>
  ${notifPrefs()}
  <section class="card s6"><div class="ch"><h2>Activity history</h2></div>${S.activity.length?`<ul class="list">${S.activity.slice(0,20).map(a=>`<li><span class="muted small" style="width:110px;flex:none">${fdt(new Date(a.created_at))}</span>${esc(a.action)}</li>`).join('')}</ul>`:`<div class="empty"><p>Your sign-ins and changes will be listed here.</p></div>`}</section></div>`;
}

function pgAdmin(){
  const h=topbar('Admin command centre','Founder-only controls and system health.');
  if(!S.owner)return h+`<div class="card empty"><span class="ei">${icon('lock')}</span><h3>Restricted</h3><p>Only TEMPOFX administrators can open the admin command centre.</p></div>`;
  const A=S.admin;if(!A)return h+loadingCard('Loading admin data…');
  const sys=[['Interface','Live',1],['Sign-in and sessions','Live',1],['Database (Neon PostgreSQL)',A.db?'Healthy':'Problem',A.db],['MT5 bridge',A.syncing?A.syncing+' syncing now':'Ready, none syncing',1],['Email alerts',A.caps&&A.caps.email?'On':'Needs email service setup',A.caps&&A.caps.email],['Phone notifications',A.caps&&A.caps.push?'On':'Off',A.caps&&A.caps.push],...(A.jobs||[]).map(j=>['Background job: '+j.name,j.last_error?'Problem: '+j.last_error:j.last_ok_at?'OK · '+ago((Date.now()-new Date(j.last_ok_at))/1000):'Not run yet',!j.last_error&&!!j.last_ok_at]),['Bot engine','Phase 4',0],['Wallet records and referral payouts','Phase 5',0]];
  return h+`<div class="kpis">${kpi('user','Registered users',String(A.users))}${kpi('live','Active users',String(A.active7d),'<span class="chip mut">Last 7 days</span>')}${kpi('acct','Connected accounts',String(A.accounts),'<span class="chip mut">'+A.syncing+' syncing now</span>')}${kpi('bot','Bot engine','Offline','<span class="chip mut">Phase 4</span>')}${kpi('risk','Server errors',String(A.errors.length),'<span class="chip mut">Last 20</span>',A.errors.length>0)}</div>
  <div class="grid"><section class="card s8"><div class="ch"><h2>User management</h2><span class="sp"></span><span class="small muted">${A.list.length} most recent</span></div><div class="scroll"><table class="stack"><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Joined</th><th>Last seen</th><th>Status</th><th></th></tr></thead><tbody>${A.list.map(u=>`<tr><td>${esc(u.display_name)}</td><td>${esc(u.email)}</td><td>${esc(u.role)}</td><td>${fd(new Date(u.created_at))}</td><td>${u.last_seen_at?fdt(new Date(u.last_seen_at)):'—'}</td><td><span class="chip ${u.status==='active'?'':'neg'}">${esc(u.status)}</span></td><td>${u.id===S.user.id||u.role==='founder'?'':`<button class="btn sm" data-act="ustatus" data-id="${esc(u.id)}" data-s="${u.status==='active'?'suspended':'active'}">${u.status==='active'?'Suspend':'Reactivate'}</button>`}</td></tr>`).join('')}</tbody></table></div><p class="small muted">Admins see names and emails only — never another member's trades, reports, insights, alerts or account numbers.</p></section>
  <section class="card s4"><div class="ch"><h2>System health</h2></div><div class="kvlist">${sys.map(([a,b,ok])=>`<div><span>${a}</span><b class="${ok?'pos':'muted'}">${b}</b></div>`).join('')}</div></section>
  <section class="card s6"><div class="ch"><h2>Audit log</h2></div>${A.activity.length?`<ul class="list small">${A.activity.map(a=>`<li><span class="ok">${icon('check')}</span><span>${fdt(new Date(a.created_at))} · <b>${esc(a.email||'')}</b> · ${esc(a.action)}</span></li>`).join('')}</ul>`:'<p class="muted small">No activity yet.</p>'}</section>
  <section class="card s6"><div class="ch"><h2>Error log</h2></div>${A.errors.length?`<ul class="list small">${A.errors.map(e=>`<li><span class="you">${icon('alert')}</span><span>${fdt(new Date(e.created_at))} · ${esc(e.path||'')} · ${esc(e.message)}</span></li>`).join('')}</ul>`:'<p class="muted small">No server errors recorded.</p>'}
  <div class="ch" style="margin-top:16px"><h2>Alert delivery · last 7 days</h2></div>${(A.deliveries||[]).length?`<div class="kvlist small">${A.deliveries.map(d=>`<div><span>${esc(d.channel)} · ${esc(d.status)}</span><b>${esc(d.n)}</b></div>`).join('')}</div>`:'<p class="muted small" style="margin:0">No email or phone deliveries yet.</p>'}<p class="small muted">Counts only. Members' alerts, reports and trades stay private, even from the founder.</p>
  <div class="ch" style="margin-top:16px"><h2>Referral rules</h2></div><div class="kvlist small"><div><span>Commission</span><b>None — not configured</b></div><div><span>Verified when</span><b>Trading account connected</b></div></div><p class="small muted">Editable rules arrive with referral payouts in Phase 5.</p></section></div>`;
}

function pgStatus(){
  const done=['Phase 3 · Notification centre with unread count, mark as read, preferences and history; phone and email alerts with retries','Phase 3 · Automatic daily, weekly and monthly reports with CSV and PDF','Phase 3 · Analytics: equity and balance curves, daily/monthly results, pairs, sessions, costs, risk to reward','Phase 3 · Plain-language insights from past trades (no predictions, no automatic rule changes)','Live on the web, works on phone and laptop, installable as an app','Secure sign-in with your own TEMPOFX account (encrypted passwords, protected sessions)','Database on Neon with private data per user','Light and dark mode saved to your account','Dashboard with all figures and 6 period filters','Live trading, history, performance, reports pages','Strategy rules documented and configurable','Risk limits and position size calculator','Wallet, referrals with real links, connected accounts, profile','Founder-only admin centre with real user counts','Demo data clearly labelled; empty and disconnected states'];
  const pend=['Phase 3 · Subscription payment alerts: ready to switch on when subscriptions and payments are built','Phase 3 · Email alerts: need an email sending service connected (Resend)','Phase 2 · Built and deployed: read-only MT5 bridge, bridge keys, ownership check, real balance/equity/positions/closed trades, sync status. Waiting for the founder\'s end-to-end demo test before it is marked complete','Phase 4 · Rules-based bot, backtesting, demo forward testing, decision log','Phase 5 · Verified wallet records, referral programme and admin rules','Phase 6 · Security review, testing, custom domain and documentation'];
  const you=['Turn on phone notifications in Profile & preferences and send a test','Run the founder testing guide: connect the Exness demo account through the bridge on your Windows laptop','Keep MT5 open with the bridge running whenever you want live figures','Tell Claude when the page shows Live, so the connection can be checked end to end'];
  const L=(a,c,ic)=>`<ul class="list">${a.map(x=>`<li><span class="${c}">${icon(ic)}</span>${x}</li>`).join('')}</ul>`;
  return topbar('Build status','What is finished, what is next, and what needs you.')+`<div class="col3"><section class="card"><div class="ch"><h2>Complete</h2><span class="sp"></span><span class="chip">Phases 1 and 3</span></div>${L(done,'ok','check')}</section><section class="card"><div class="ch"><h2>Pending</h2></div>${L(pend,'wait','clock')}</section><section class="card"><div class="ch"><h2>Needs your action</h2></div>${L(you,'you','user')}</section></div>`;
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
  const groups=[['Trades',[['open','New trade opened'],['close','Trade closed'],['sl','Stop loss reached'],['tp','Take profit reached'],['nosl','Open position without a stop loss']]],['Risk limits',[['dailyLoss','Daily loss limit reached'],['dd','Drawdown limit reached']]],['MT5 connection',[['mt5','MT5 disconnected'],['delay','Sync delayed'],['restored','Sync restored']]],['Reports',[['report','Report ready']]],['Subscription',[['subscription','Payment, renewal and expiry (when subscriptions launch)']]]];
  return `<section class="card s6"><div class="ch"><h2>Notifications</h2></div>
  <div class="tog"><span><b>In the app</b><br><span class="small muted">Always on · the bell shows unread alerts</span></span><input type="checkbox" class="sw" checked disabled aria-label="In-app notifications"></div>
  <div class="tog"><span><b>Phone notifications</b><br><span class="small muted">${!c.push?'Not switched on for TEMPOFX yet':!pushSupported?'This browser cannot show them; use Chrome or the installed app':S.d.notifPush?'On for this account':'Alerts on your phone, even when TEMPOFX is closed'}</span></span>${c.push&&pushSupported?(S.d.notifPush?'<button class="btn sm" data-act="pushoff">Turn off</button>':'<button class="btn sm pri" data-act="pushon">Turn on</button>'):'<span class="chip mut">Unavailable</span>'}</div>
  <div class="tog"><span><b>Email</b><br><span class="small muted">${c.email?'Sent to '+esc(S.user.email):'Needs the email service to be set up by the founder'}</span></span><input type="checkbox" class="sw" data-bind="notifEmail"${S.d.notifEmail?' checked':''}${c.email?'':' disabled'} aria-label="Email notifications"></div>
  <div style="margin:10px 0 4px"><button class="btn sm" data-act="ntest">${icon('bell')}Send a test notification</button></div>
  ${groups.map(([g,items])=>`<h3 style="margin:16px 0 0;font-size:14px" class="muted">${g}</h3>${items.map(([k,l])=>`<div class="tog"><span>${l}</span><input type="checkbox" class="sw" data-bind="notif.${k}"${n[k]!==false?' checked':''} aria-label="${esc(l)}"></div>`).join('')}`).join('')}
  ${(S.deliveries||[]).length?`<h3 style="margin:16px 0 6px;font-size:14px" class="muted">Recent email and phone deliveries</h3><ul class="list small">${S.deliveries.slice(0,8).map(d=>`<li><span class="${d.status==='sent'?'ok':d.status==='failed'?'you':'wait'}">${icon(d.status==='sent'?'check':d.status==='failed'?'alert':'clock')}</span><span>${esc(d.channel)} · ${esc(d.title)} · ${esc(d.status)}${d.status!=='sent'&&d.last_error?' — '+esc(d.last_error)+(d.status==='pending'?' (retrying)':''):''}</span></li>`).join('')}</ul>`:''}
  </section>`;
}
const RENDER={'dashboard':pgDashboard,'live-trading':pgLive,'history':pgHistory,'performance':pgPerformance,'strategy':pgStrategy,'risk':pgRisk,'bot':pgBot,'reports':pgReports,'wallet':pgWallet,'accounts':pgAccounts,'referrals':pgReferrals,'profile':pgProfile,'admin':pgAdmin,'insights':pgInsights,'notifications':pgNotifications,'build-status':pgStatus};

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
  const tabs=[['dashboard','Home','home'],['live-trading','Trading','live'],['history','History','history'],['bot','Bot','bot']];
  $('#tabbar').innerHTML=tabs.map(([id,t,ic])=>`<a href="#${id}" class="${cur===id?'on':''}">${icon(ic)}${t}</a>`).join('')+`<button data-act="menu" class="${tabs.some(t=>t[0]===cur)?'':'on'}">${icon('more')}More</button>`;
  $('#main').innerHTML=RENDER[cur]();
  document.title=(cur==='dashboard'?'TEMPOFX':PAGES.find(p=>p[0]===cur)[1]+' · TEMPOFX');
  ro.disconnect();const s=$('#gchart');if(s){ro.observe(s);drawChart()}
  for(const k in CHARTS){const el=document.getElementById(k);if(el){ro.observe(el);CHARTS[k]()}else delete CHARTS[k]}
  if(cur==='risk')calc();
  afterRender(cur);
}
function openSheet(html){$('#sheet').innerHTML=html;$('#veil').classList.add('open');const f=$('#sheet button, #sheet a');if(f)f.focus()}
function closeSheet(){$('#veil').classList.remove('open')}
function setPath(path,val){const k=path.split('.');let o=S.d;while(k.length>1)o=o[k.shift()];o[k[0]]=val}
function download(name,text){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([text],{type:'text/csv;charset=utf-8'}));a.download=name;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},1000);toast('Downloaded '+name)}
function csvOf(rows){return rows.map(r=>r.map(v=>{v=String(v);return /[",\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v}).join(',')).join('\n')}
async function copyText(t,label){try{await navigator.clipboard.writeText(t);toast(label||'Copied')}catch(e){openSheet(`<div class="ch"><h2>Copy this text</h2><span class="sp"></span><button class="btn sm" data-act="close">Close</button></div><textarea readonly style="width:100%;height:50vh;font:13px/1.4 ui-monospace,monospace;border:1px solid var(--line);border-radius:12px;padding:10px;background:var(--bg)">${esc(t)}</textarea>`);const ta=$('#sheet textarea');ta.focus();ta.select()}}
async function loadDeliveries(){try{S.deliveries=(await api('GET','/api/notifications/deliveries')).items;if(route()==='profile'&&!typing())render()}catch(e){}}
function afterRender(cur){
  paintBadge();
  if(cur==='notifications'&&S.notifs==null&&!S.loading.n){S.loading.n=1;loadNotifs().then(()=>{if(route()==='notifications')render()}).finally(()=>{S.loading.n=0})}
  if(cur==='profile'&&S.deliveries==null&&!S.loading.dl){S.loading.dl=1;S.deliveries=[];loadDeliveries().finally(()=>{S.loading.dl=0})}
  if(cur==='reports'&&D.real&&S.serverReports==null&&!S.loading.sr){S.loading.sr=1;S.serverReports=[];api('GET','/api/reports').then(r=>{S.serverReports=r.items;if(route()==='reports'&&!typing())render()}).catch(()=>{}).finally(()=>{S.loading.sr=0})}
  if(cur==='referrals'&&!S.refs&&!S.loading.refs){S.loading.refs=1;api('GET','/api/referrals').then(r=>{S.refs=r;if(route()==='referrals')render()}).catch(e=>toast(e.message)).finally(()=>{S.loading.refs=0})}
  if(cur==='admin'&&S.owner&&!S.loading.admin){S.loading.admin=1;api('GET','/api/admin/overview').then(r=>{const first=!S.admin;S.admin=r;if(first&&route()==='admin')render()}).catch(e=>toast(e.message)).finally(()=>{S.loading.admin=0})}
}
const ACT={
  theme(){S.d.theme=applyTheme()==='dark'?'light':'dark';save('Switched to '+S.d.theme+' mode');render()},
  themesw(b){S.d.theme=b.checked?'dark':'light';save('Switched to '+S.d.theme+' mode');render()},
  demo(){S.d.demo=!S.d.demo;save(S.d.demo?'Turned demo data on':'Turned demo data off');render()},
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
    openSheet(`<div class="ch"><h2>Trade ${esc(t.id)}</h2><span class="side-b ${t.side}">${t.side}</span><span class="res ${t.res}">${t.res}</span><span class="sp"></span><button class="btn sm" data-act="close">Close</button></div>${t.real?'<span class="chip">Real · from MT5 history</span>':'<span class="chip amb">Demo trade</span>'}<div class="kvlist small" style="margin-top:10px">${[['Trade ID',t.id],['Trading account',t.acct],['Currency pair',t.sym],['Lot size',t.lot.toFixed(2)],['Entry price',fp(t.entry)],['Exit price',fp(t.exit)],['Stop loss',t.real?fp(t.sl):fp(t.sl)+' ('+t.slp+' pips)'],['Take profit',fp(t.tp)],['Opened',fdt(t.open)],['Closed',fdt(t.close)],...(t.real?[['Result in R',t.slp?(t.pips/t.slp).toFixed(2)+' R':'— (no stop loss)']]:[['Result in pips',(t.pips>0?'+':'')+t.pips.toFixed(1)]]),['Gross P/L',money(t.gross,1)],['Commission',money(t.comm)],['Swap',money(t.swap)],['Other fees',money(t.fees)],['Net P/L',money(t.net,1)],['Strategy',t.strat]].map(([a,v])=>`<div><span>${a}</span><b>${esc(v)}</b></div>`).join('')}</div>${t.real?`<div class="rule"><b>How it closed</b><p>${t.res==='TP'?'Take profit was hit.':t.res==='SL'?'Stop loss was hit.':t.res==='Stop out'?'Closed by the broker (stop out).':t.res==='EA'?'Closed by an Expert Advisor.':'Closed manually.'} Opened by: ${esc(t.strat)}.</p></div>`:`<div class="rule"><b>Why it was taken</b><p>${why}</p></div>`}`)},
  csv(b){if(b.dataset.what==='history'){const T=histFiltered();copyText(csvOf([['Trade ID','Account','Pair','Type','Entry','Exit','Lot','Stop loss','Take profit','Opened','Closed','Gross','Commission','Swap','Fees','Net','Strategy','Result'],...T.map(t=>[t.id,t.acct,t.sym,t.side,t.entry,t.exit,t.lot,t.sl,t.tp,fdt(t.open),fdt(t.close),t.gross,t.comm,t.swap,t.fees,t.net,t.strat,t.res])]),T.length+' trades copied as CSV')}},
  copy(b){copyText(b.dataset.v,b.dataset.l||'Copied')},
  share(b){navigator.share({title:'TEMPOFX',text:'Join me on TEMPOFX — an intelligent, rules-based trading system.',url:b.dataset.v}).catch(()=>{})},
  disconnect(){openSheet(`<h2>Disconnect this account?</h2><p class="muted">The bridge key stops working and TEMPOFX deletes this account's synced figures and history. Your money and trades on Exness are not affected.</p><div class="tools"><button class="btn dan" data-act="disc2">Disconnect</button><button class="btn" data-act="close">Cancel</button></div>`)},
  async mkkey(b){const a=ACC();if(!a)return;if(a.key&&!b.dataset.ok){openSheet(`<h2>Create a new bridge key?</h2><p class="muted">Your current key (••••${esc(a.key.hint)}) stops working at once. You will need to paste the new key into the TEMPOFX Bridge in MT5.</p><div class="tools"><button class="btn pri" data-act="mkkey" data-ok="1">Create new key</button><button class="btn" data-act="close">Cancel</button></div>`);return}
    try{const r=await api('POST','/api/accounts/'+encodeURIComponent(a.id)+'/key',{});a.key={hint:r.hint,created_at:new Date().toISOString(),last_used_at:null};
      openSheet(`<div class="ch"><h2>Your bridge key</h2><span class="sp"></span><button class="btn sm" data-act="close">Done</button></div><p class="muted" style="margin-top:0">Copy it now and paste it into the TEMPOFX Bridge in MT5 (step 5). For your safety it is shown only once. If you lose it, just create a new one.</p><div class="field"><label for="bkey">Bridge key</label><input id="bkey" readonly value="${esc(r.key)}" style="font-family:ui-monospace,monospace"></div><button class="btn pri" style="width:100%;margin-top:12px" data-act="copy" data-v="${esc(r.key)}" data-l="Bridge key copied">${icon('copy')}Copy bridge key</button><p class="small muted">Treat it like a password for this one connection: don't post it in chats or screenshots.</p>`);
      render();loadActivity()}catch(e){toast(e.message)}},
  async rvkey(b){const a=ACC();if(!a)return;if(!b.dataset.ok){openSheet(`<h2>Revoke the bridge key?</h2><p class="muted">MT5 stops sending updates until you create a new key and paste it into the bridge. Data already synced stays.</p><div class="tools"><button class="btn dan" data-act="rvkey" data-ok="1">Revoke key</button><button class="btn" data-act="close">Cancel</button></div>`);return}
    try{await api('POST','/api/accounts/'+encodeURIComponent(a.id)+'/key/revoke',{});closeSheet();toast('Key revoked');loadReal(true);loadActivity()}catch(e){toast(e.message)}},
  async disc2(){const a=ACC();if(!a)return;try{await api('DELETE','/api/accounts/'+encodeURIComponent(a.id));S.accounts=S.accounts.filter(x=>x.id!==a.id);D=DEMO;CUR='$';S.syncEvents=[];closeSheet();render();toast('Account disconnected');loadActivity()}catch(e){toast(e.message)}},
  async rmphoto(){try{const r=await api('PUT','/api/profile',{photo:''});S.user=r.user;render();toast('Photo removed')}catch(e){toast(e.message)}},
  async logout(){try{await api('POST','/api/auth/logout',{})}catch(e){}closeSheet();showAuth('login')},
  async install(){const p=S.install;if(!p)return;S.install=null;closeSheet();try{p.prompt();await p.userChoice}catch(e){}render()},
  async ustatus(b){try{await api('POST','/api/admin/users/'+encodeURIComponent(b.dataset.id)+'/status',{status:b.dataset.s});S.admin=await api('GET','/api/admin/overview');render();toast('User updated')}catch(e){toast(e.message)}},
  authtab(b){showAuth(b.dataset.m)},
  showpw(){const i=$('#au-pw');if(i)i.type=i.type==='password'?'text':'password'},
  retry(){location.reload()}
};
document.addEventListener('click',e=>{const b=e.target.closest('[data-act]');if(!b)return;if(b.dataset.act==='close'&&b.tagName==='A'){closeSheet();return}if(b.type==='checkbox')return;const f=ACT[b.dataset.act];if(f){e.preventDefault();f(b,e)}});
$('#veil').addEventListener('click',e=>{if(e.target.id==='veil')closeSheet()});
document.addEventListener('keydown',e=>{if(e.key==='Escape')closeSheet();if(e.key==='Enter'&&e.target.matches('label[for=photo]'))$('#photo').click()});
document.addEventListener('change',e=>{const t=e.target;
  if(t.dataset.act==='themesw'){ACT.themesw(t);return}
  if(t.dataset.bind){let v=t.type==='checkbox'?t.checked:t.type==='number'?parseFloat(t.value):t.value;if(t.type==='number'){if(isNaN(v))return;const mn=parseFloat(t.min),mx=parseFloat(t.max);if(!isNaN(mn)&&v<mn)v=mn;if(!isNaN(mx)&&v>mx)v=mx;t.value=v}
    setPath(t.dataset.bind,v);const lab=t.labels&&t.labels[0]?t.labels[0].textContent:(t.getAttribute('aria-label')||t.dataset.bind);save('Changed '+lab.replace(/\s*\(.*\)$/,'')+' to '+(t.type==='checkbox'?(v?'on':'off'):v));toast('Saved');if(t.dataset.bind==='demo')render();return}
  if(t.dataset.h){S.hist[t.dataset.h]=t.value;S.hist.n=25;render();return}
  if(t.dataset.r){S.repI=+t.value||0;render();return}
  if(t.id==='photo'&&t.files&&t.files[0]){const fr=new FileReader();fr.onload=()=>{const im=new Image();im.onload=async()=>{const c=document.createElement('canvas'),z=160,sc=Math.max(z/im.width,z/im.height);c.width=c.height=z;const x=c.getContext('2d');x.drawImage(im,(z-im.width*sc)/2,(z-im.height*sc)/2,im.width*sc,im.height*sc);try{const r=await api('PUT','/api/profile',{photo:c.toDataURL('image/jpeg',0.82)});S.user=r.user;render();toast('Photo updated');loadActivity()}catch(err){toast(err.message)}};im.onerror=()=>toast('That file is not an image');im.src=fr.result};fr.readAsDataURL(t.files[0])}
  if(route()==='risk'&&t.closest('#calc'))calc();
});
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
    busy(f,true);try{const r=await api('POST','/api/accounts',{type:$('#a-type').value,login,server,currency:$('#a-cur').value});S.accounts=[r.account,...S.accounts];render();toast('Account saved');loadActivity();loadReal(true)}catch(x){toast(x.message);busy(f,false)}}
});
window.addEventListener('hashchange',()=>{closeSheet();if(S.user){render();window.scrollTo(0,0)}});
const mq=matchMedia('(prefers-color-scheme: dark)');if(mq.addEventListener)mq.addEventListener('change',()=>{if(!S.d.theme){applyTheme();if(S.user)render()}});
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();S.install=e;const ib=$('#installBtn');if(ib)ib.hidden=false;if(S.user&&route()==='profile')render()});
window.addEventListener('appinstalled',()=>{S.install=null;const ib=$('#installBtn');if(ib)ib.hidden=true});

/* ---------- sign-in screen ---------- */
function showAuth(mode){
  S.user=null;S.refs=null;S.admin=null;S.accounts=[];S.activity=[];applyTheme();
  $('.app').hidden=true;$('#tabbar').hidden=true;closeSheet();
  let ref='';try{ref=localStorage.getItem('tempofx-ref')||''}catch(e){}
  const reg=mode==='register',a=$('#auth');a.hidden=false;
  a.innerHTML=`<div class="auth"><aside class="auth-brand"><div class="logo">${logoHTML(40)}</div>
  <div class="auth-copy"><h1>Your intelligent trading system</h1><p>One private account on your phone and laptop. Rules-based, risk-first, and honest about every number.</p>
  <ul class="list"><li><span class="ok">${icon('check')}</span>H1 → M15 → M5 multi-timeframe strategy</li><li><span class="ok">${icon('check')}</span>0.5% maximum risk per trade, 1:2 reward target</li><li><span class="ok">${icon('check')}</span>Exness MT5 via a secure bridge — never your password</li><li><span class="ok">${icon('check')}</span>Demo mode by default; live only when you confirm</li></ul></div>
  <p class="small" style="opacity:.7;margin:0">Trading carries risk of loss. No results are guaranteed.</p></aside>
  <main class="auth-main"><div class="auth-box"><div class="mlogo logo">${logoHTML(32)}</div>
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
  return {real:true,snap,trades,flows,events,positions,fl:sum(positions,p=>(+p.profit||0)+(+p.swap||0)),pos:null,equity:r.equity||[]};
}
const typing=()=>{const e=document.activeElement;return !!(e&&e.closest&&e.closest('#main')&&/^(INPUT|SELECT|TEXTAREA)$/.test(e.tagName))};
async function loadReal(force){
  const a=ACC();if(!a){if(D!==DEMO){D=DEMO;CUR='$';render()}return}
  if(S.loading.real)return;S.loading.real=1;
  try{const r=await api('GET','/api/accounts/'+encodeURIComponent(a.id)+'/data');
    if(r.account){const i=S.accounts.findIndex(x=>x.id===r.account.id);if(i>=0)S.accounts[i]=r.account}
    S.syncEvents=r.events||[];
    if(r.snapshot)D=buildReal(r);else{D=DEMO;CUR='$'}
    if(force||!typing())render();
  }catch(e){if(e.status===401)showAuth('login')}
  finally{S.loading.real=0}
}
setInterval(()=>{if(S.user&&document.visibilityState==='visible'){if(ACC())loadReal();pollUnread()}},30000);
document.addEventListener('visibilitychange',()=>{if(S.user&&ACC()&&document.visibilityState==='visible')loadReal()});
function enter(me){
  S.user=me.user;S.owner=['founder','admin'].includes(me.user.role);S.d=merge(DEF,me.settings||{});S.accounts=me.accounts||[];S.caps=me.caps||{};S.notifs=null;S.deliveries=null;S.serverReports=null;S.unread=0;S.lastNotif=undefined;
  if(S.d.tz!==TZ){S.d.tz=TZ;save()}
  pollUnread();
  try{localStorage.setItem('tempofx-theme',S.d.theme||'')}catch(e){}
  $('#auth').hidden=true;$('#auth').innerHTML='';$('.app').hidden=false;$('#tabbar').hidden=false;
  setSync('Synced to your account',1);D=DEMO;CUR='$';render();loadActivity();if(ACC())loadReal(true);
}
function showOffline(msg){$('.app').hidden=true;$('#tabbar').hidden=true;const a=$('#auth');a.hidden=false;a.innerHTML=`<div style="min-height:100vh;display:grid;place-items:center;padding:24px"><div class="card empty" style="max-width:440px">${mark(44)}<h3>Can't reach TEMPOFX right now</h3><p>${esc(msg||'Check your internet connection. If the server was asleep, it can take up to a minute to wake up.')}</p><button class="btn pri" data-act="retry">Try again</button></div></div>`}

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
