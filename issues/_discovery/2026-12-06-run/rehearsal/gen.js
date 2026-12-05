// 시드 생성기 — 시계(KST 날짜) × 형태별 localStorage 항목
const fs=require('fs');
const demoRaw=JSON.parse(fs.readFileSync('/home/user/vf-rehearsal/src/lib/preview/demo-data.json','utf8'));
const pad=n=>String(n).padStart(2,'0');
function shiftMonth(today,off){const [y,m]=today.split('-').map(Number);const idx=y*12+(m-1)+off;return{y:Math.floor(idx/12),m:idx%12+1};}
const dim=(y,m)=>new Date(Date.UTC(y,m,0)).getUTCDate();
function tok(v,today){
 if(v==='@NOW')return `${today}T00:00:00.000Z`;
 let md=v.match(/^@M(-?\d+)D(\d+)$/);
 if(md){const off=+md[1];const{y,m}=shiftMonth(today,off);let d=Math.min(+md[2],dim(y,m));if(off>=0)d=Math.min(d,+today.slice(8,10));return `${y}-${pad(m)}-${pad(d)}`;}
 let mo=v.match(/^@M(-?\d+)$/);if(mo){const{y,m}=shiftMonth(today,+mo[1]);return `${y}-${pad(m)}`;}
 let d=v.match(/^@D(-?\d+)$/);if(d){const t=new Date(today+'T00:00:00Z');t.setUTCDate(t.getUTCDate()+ +d[1]);return t.toISOString().slice(0,10);}
 return v;}
function walk(n,today){
 if(n==='@PY')return +today.slice(0,4)-1;
 if(typeof n==='string')return tok(n,today);
 if(Array.isArray(n))return n.map(v=>walk(v,today));
 if(n&&typeof n==='object'){const o={};for(const[k,v]of Object.entries(n)){if(k==='_comment')continue;o[k]=walk(v,today);}return o;}
 return n;}
const addDays=(s,n)=>{const t=new Date(s+'T00:00:00Z');t.setUTCDate(t.getUTCDate()+n);return t.toISOString().slice(0,10);};
const dayRange=(a,b)=>{const o=[];for(let d=a;d<=b;d=addDays(d,1))o.push(d);return o;};
exports.addDays=addDays;
exports.demo=today=>walk(JSON.parse(JSON.stringify(demoRaw)),today);

// ── 합성 월드 ──
// breakdown → net/financial (데모와 같은 항등식)
function row(b,extra,cost){const net=b.realEstate+b.stocks+b.crypto+b.cash-b.loans;return{netAsset:net,financialAsset:b.stocks+b.crypto+b.cash,breakdown:{...b,tenantDeposit:0},fx:{USD:1400,JPY:925},fxBase:{USD:0,JPY:0},cost:cost||{total:620077000,stock:72369000,crypto:48000000,realEstate:403750000},...extra};}
exports.row=row;
// 월 i(0=2025-01)의 완만한 상승 곡선
function bd(kind,t){ // t: 연속 일수 지표
 if(kind==='multi')return{realEstate:430e6+t*0.03e6|0,stocks:60e6+t*0.12e6|0,crypto:30e6+((t*37)%11)*0.5e6|0,cash:40e6+t*0.05e6|0,loans:120e6-t*0.04e6|0};
 if(kind==='new')return{realEstate:0,stocks:7e6+t*0.02e6|0,crypto:0,cash:5e6+t*0.01e6|0,loans:0};
 if(kind==='sparse')return{realEstate:0,stocks:60e6+t*0.1e6|0,crypto:0,cash:20e6|0,loans:0};
}
exports.bd=bd;

// ─── 형태별 시드 ───
const lastDayOf=(y,m)=>`${y}-${pad(m)}-${pad(dim(y,m))}`;
function monthsList(T,back){const out=[];for(let i=back;i>=0;i--){const{y,m}=shiftMonth(T,-i);out.push(`${y}-${pad(m)}`);}return out;}
function stockRow(id,name,ticker,qty,avg,cur,pd,cat='domestic',extra={}){return{id,category:cat,name,ticker,quantity:qty,averagePrice:avg,currentPrice:cur,currency:'KRW',purchaseDate:pd,broker:'증권사',...extra};}
function dailyRows(from,to,fn,gap=1){const rows=[];let i=0;for(let d=from;d<=to;d=addDays(d,1),i++){if(i%gap)continue;rows.push({date:d,...fn(d,i)});}return rows;}
const clip30=(rows,T)=>rows.filter(r=>r.date>=addDays(T,-30)&&r.date<T);

exports.world=function(shape,T){
 const base=exports.demo(T);
 const ad=JSON.parse(JSON.stringify(base.assetData));
 const Y=+T.slice(0,4), curM=T.slice(0,7);
 const prevLast=addDays(T,-1);
 let daily=[],monthly=[];
 const asRow=(b)=>{const r=row(b);return r;};
 if(shape==='demo'){
   return {assetData:ad,daily:base.snapshots.daily,monthly:base.snapshots.monthly,note:'데모 payload 그대로'};
 }
 if(shape==='multi'||shape==='sync'){
   // 다자산·대출·부동산: 직전 13개월 월 기록 + 일별 30일. 현재 데모 자산 구성에 맞춘 완만한 곡선
   const cur=base.snapshots.monthly.at(-1).breakdown;
   const months=monthsList(T,13);
   const lastVisitDay=shape==='sync'?addDays(T,-2):prevLast;
   const lastVisitMonth=lastVisitDay.slice(0,7);
   const mIdx={};months.forEach((m,i)=>mIdx[m]=i);
   const f=(m)=>1-0.006*(months.length-1-mIdx[m]);
   const bdAt=(m,k=1)=>({realEstate:Math.round(cur.realEstate*(0.985+0.015*f(m))*1),stocks:Math.round(cur.stocks*f(m)*(1+0.01*Math.sin(mIdx[m]))),crypto:Math.round(cur.crypto*(0.9+0.1*f(m))*(1+0.04*Math.cos(mIdx[m]*1.7))),cash:Math.round(cur.cash*(0.92+0.08*f(m))),loans:Math.round(cur.loans*(1.02-0.02*f(m)))});
   for(const m of months){
     if(m>lastVisitMonth)continue;
     const y=+m.slice(0,4),mo=+m.slice(5);
     let date=m===lastVisitMonth?lastVisitDay:lastDayOf(y,mo);
     if(shape==='sync'&&m<lastVisitMonth)date=addDays(lastDayOf(y,mo),-(mIdx[m]%3)); // 월말 방문일이 들쑥날쑥
     monthly.push({month:m,...row(bdAt(m)),date});
   }
   // 가장 오래된 달(13개월 전)은 롤링 밖 → 제외
   monthly=monthly.slice(-13);
   daily=dailyRows(addDays(T,-30),lastVisitDay,(d,i)=>{const m=d.slice(0,7);const b=bdAt(m);const dd=+d.slice(8);b.stocks+=Math.round(dd*10000);return row(b);},shape==='sync'?2:1).filter(r=>r.date<T);
   // 월 기록 현재월(마지막 방문일)과 같은 날의 일별 값 일치
   const lastM=monthly.at(-1); const lastD=daily.at(-1); if(lastD&&lastD.date===lastM.date){Object.assign(lastM,{...lastD,month:lastM.month});delete lastM.date;lastM.date=lastD.date;}
   // 년도별: 2024 수동, 이전 해 = 그 해 12월 값(자동), 올해 = 마지막 방문 값
   const yearly=[{year:Y-2,netAsset:Math.round(cur.realEstate*0.9+60e6),note:'수동 입력'}];
   const decPrev=monthly.find(r=>r.month===`${Y-1}-12`);
   yearly.push({year:Y-1,netAsset:decPrev?decPrev.netAsset:Math.round(monthly.at(0).netAsset),note:'자동'});
   // 올해 항목: 올해 마지막 기록. T가 1월이면 올해 = T 해(아직 방문 없음 → app이 오늘 방문 시 자동 생성, 시드에는 없음)
   const thisYearRows=monthly.filter(r=>r.month.startsWith(`${Y}-`));
   if(thisYearRows.length)yearly.push({year:Y,netAsset:thisYearRows.at(-1).netAsset,note:'자동'});
   ad.yearlyNetAssets=yearly;
   return {assetData:ad,daily,monthly,note:shape==='sync'?'동기화 2기기: 격일 일별·월말 방문일 들쑥날쑥·마지막 방문 T-2':'다자산(부동산·주식·코인·외화현금·대출2)·13개월 월 기록'};
 }
 if(shape==='new'){
   // 첫 해 11/10 시작 신규 보유자(1년 미만) — 삼성전자 + 현금, 대출·부동산 없음, 연도별은 올해 자동 1건
   const start='2026-11-10';
   const stocks=[stockRow('st1','삼성전자','005930',100,68000,70000,start)];
   const cash=[{id:'c1',type:'bank',name:'생활비 통장',balance:5000000,currency:'KRW',institution:'은행'}];
   Object.assign(ad,{realEstate:[],stocks,crypto:[],cash,loans:[],transactions:[],cashTransactions:[],loanTransactions:[],cryptoTransactions:[]});
   const bdAt=d=>({realEstate:0,stocks:6800000+Math.round(((new Date(d)-new Date(start))/864e5)*15000),crypto:0,cash:5000000,loans:0});
   const last=prevLast;
   const NC={total:11800000,stock:6800000,crypto:0,realEstate:0};daily=dailyRows(start,last,(d)=>row(bdAt(d),undefined,NC));
   const months=monthsList(T,3).filter(m=>m>='2026-11'&&m<=last.slice(0,7));
   for(const m of months){const y=+m.slice(0,4),mo=+m.slice(5);const date=m===last.slice(0,7)?last:lastDayOf(y,mo);monthly.push({month:m,...row(bdAt(date),undefined,NC),date});}
   daily=clip30(daily,T);
   const tr=monthly.filter(r=>r.month.startsWith(`${Y}-`)).at(-1);
   const prevYr=monthly.filter(r=>r.month.startsWith(`${Y-1}-`)).at(-1);
   ad.yearlyNetAssets=[...(prevYr?[{year:Y-1,netAsset:prevYr.netAsset,note:'자동'}]:[]),...(tr?[{year:Y,netAsset:tr.netAsset,note:'자동'}]:[])];
   if(T<start)ad.yearlyNetAssets=[];
   return {assetData:ad,daily,monthly,note:'첫 해 11/10 시작, 삼성전자+현금, 연도별 자동'};
 }
 if(shape==='sparse'||shape==='sparse2'){
   // 기록 듬성: 2024·2025 연도값 수동 입력만, 2026 월 기록 3·6·9월 + 마지막 방문 11/20(12월 기록 없음)
   const stocks=[stockRow('st1','삼성전자','005930',300,60000,70000,'2024-05-10'),stockRow('st2','SK하이닉스','000660',40,150000,190000,'2025-03-02')];
   const cash=[{id:'c1',type:'bank',name:'통장',balance:20000000,currency:'KRW',institution:'은행'}];
   Object.assign(ad,{realEstate:[],stocks,crypto:[],cash,loans:[],transactions:[],cashTransactions:[],loanTransactions:[],cryptoTransactions:[]});
   const SC={total:44000000,stock:24000000,crypto:0,realEstate:0};const mk=(date,mul)=>({...row({realEstate:0,stocks:Math.round(28.6e6*mul),crypto:0,cash:20000000,loans:0},undefined,SC),date});
   const lastVisit=shape==='sparse2'?'2026-12-10':'2026-11-20';
   monthly=[{month:'2026-03',...mk('2026-03-29',0.80)},{month:'2026-06',...mk('2026-06-28',0.88)},{month:'2026-09',...mk('2026-09-27',0.95)},{month:shape==='sparse2'?'2026-12':'2026-11',...mk(lastVisit,1.0)}];
   if(shape==='sparse2'){monthly.splice(3,0,{month:'2026-11',...mk('2026-11-22',0.99)});}
   // 올해(현재 해) 값이 T 해와 맞게: T가 2027이면 Y=2027이므로 연도별: 2024·2025 수동, 2026 자동(11/20 값)
   const yearly=[{year:2024,netAsset:30000000,note:'수동 입력'},{year:2025,netAsset:38000000,note:'수동 입력'}];
   yearly.push({year:2026,netAsset:monthly.at(-1).netAsset,note:'자동'});
   if(Y===2027)yearly.push(); // 2027 항목은 올해 첫 방문 때 앱이 만든다
   ad.yearlyNetAssets=yearly;
   return {assetData:ad,daily:shape==='sparse2'?['2026-12-02','2026-12-06','2026-12-10'].filter(d=>d>=addDays(T,-30)&&d<T).map(d=>({date:d,...row({realEstate:0,stocks:28.6e6,crypto:0,cash:20000000,loans:0},undefined,SC)})):[],monthly,note:(shape==='sparse2'?'마지막 방문 12/10(12월 기록 있으나 21일 전) · ':'')+'2024·2025 수동 연도값만, 2026 월 기록 3·6·9·11월, 마지막 방문 11/20(12월 기록·일별 없음)'};
 }
 throw new Error('shape '+shape);
};
