const { chromium } = require('playwright');
const fs=require('fs');
const g=require('./gen');
const OUT='/home/user/vaultfolio/.memory/issues/_discovery/2026-12-06-run/rehearsal/';
fs.mkdirSync(OUT,{recursive:true});
const VP=process.argv[2]||'m';      // m=375, d=1280
const SHAPES=(process.argv[3]||'demo,new,sparse,sparse2,multi,sync').split(',');
const CLOCKS=(process.argv[4]||'2026-12-28,2026-12-31,2027-01-01,2027-01-05,2027-01-10,2027-01-11').split(',');
const size=VP==='m'?{width:375,height:812}:{width:1280,height:900};
const BASE='http://localhost:3350/';
const num=s=>{const m=(s||'').replace(/,/g,'').match(/[-−+]?\d+/);return m?Number(m[0].replace('−','-')):null;};
const nums=s=>[...(s||'').replace(/,/g,'').matchAll(/[-−+]?\d+(?=원)/g)].map(m=>Number(m[0].replace('−','-')));
async function txt(p,id){const l=p.locator(`[data-testid=${id}]`).first();return (await l.count())?((await l.innerText().catch(()=>''))||'').replace(/\s+/g,' ').trim():null;}
async function heroSnap(p){
 const o={};
 for(const k of ['change-hero-name','settlement-title','change-hero-range','change-hero-delta','change-hero-start','change-hero-end','settlement-inprogress','settlement-first-month','settlement-empty','settlement-error','settlement-gap-note','year-settle-empty','cause-error','week-insufficient','week-empty','year-entry-row'])o[k]=await txt(p,k);
 o.rows=await p.evaluate(()=>[...document.querySelectorAll('[data-testid=cause-row]')].map(e=>({k:e.getAttribute('data-key'),v:Number(e.getAttribute('data-value'))})));
 o.more=await txt(p,'cause-more');
 o.bars=await p.evaluate(()=>[...document.querySelectorAll('[data-testid^=period-bar-]:not([data-testid^=period-bar-label]):not([data-testid=period-bars-title]):not([data-testid=period-bars-legend])')].map(e=>e.getAttribute('data-testid').replace('period-bar-','')));
 o.causeBarsPresent=await p.locator('[data-testid=cause-bars]').count();
 return o;
}
async function pageFlags(p,errs){
 return p.evaluate(()=>{const t=document.body.innerText;const flags=[];for(const w of ['기록 부족','NaN','undefined','Infinity','null','계산하지 못','부족해요','-0원'])if(t.includes(w))flags.push(w);
  return{overflow:document.documentElement.scrollWidth>window.innerWidth+1,sw:document.documentElement.scrollWidth,flags,len:t.length};});
}
async function shot(p,name){try{await p.screenshot({path:OUT+name+'.jpg',type:'jpeg',quality:55,fullPage:true});}catch(e){}}
async function runCell(b,shape,T){
 const w=g.world(shape,T);
 const ctx=await b.newContext({viewport:size,timezoneId:'Asia/Seoul',locale:'ko-KR'});
 const errs=[];const ext=[];
 await ctx.route('**/api/**',r=>{const u=r.request().url();if(u.includes('/api/finance/profit'))return r.fulfill({status:200,contentType:'application/json',body:'{}'});r.fulfill({status:503,contentType:'application/json',body:'{"error":"offline"}'});});
 await ctx.route(/^https?:\/\/(?!localhost)/,r=>{ext.push(r.request().url().slice(0,80));r.abort();});
 const p=await ctx.newPage();
 p.on('pageerror',e=>errs.push('pageerror:'+String(e).slice(0,200)));
 p.on('console',m=>{if(m.type()==='error'&&!/503/.test(m.text()))errs.push('console:'+m.text().slice(0,200));});
 await p.addInitScript(({w,T})=>{
  if(localStorage.getItem('__seeded'))return;localStorage.setItem('__seeded','1');
  localStorage.setItem('secretasset_asset_data',JSON.stringify(w.assetData));
  localStorage.setItem('secretasset_daily_snapshots',JSON.stringify(w.daily));
  localStorage.setItem('secretasset_monthly_snapshots',JSON.stringify(w.monthly));
  localStorage.setItem('secretasset_tutorial_status',JSON.stringify({1:'skipped',2:'skipped',3:'skipped',4:'skipped',5:'skipped'}));
  localStorage.setItem('secretasset_backup',JSON.stringify({lastBackupAt:new Date(T+'T00:00:00+09:00').toISOString()}));
 },{w,T});
 await p.clock.install({time:new Date(T+'T12:00:00+09:00')});
 const tag=`${VP}-${shape}-${T}`;
 const R={shape,T,vp:VP,note:w.note};
 await p.goto(BASE);await p.clock.resume();await p.waitForTimeout(3000);
 R.savedToday=false;
 for(let i=0;i<24;i++){const ok=await p.evaluate((T)=>{try{return JSON.parse(localStorage.getItem('secretasset_monthly_snapshots')||'[]').some(r=>r.month===T.slice(0,7)&&r.date===T);}catch{return false}},T);if(ok){R.savedToday=true;break;}await p.waitForTimeout(500);}
 await p.waitForTimeout(800);
 // 홈
 R.home={hero:await p.evaluate(()=>{const t=document.body.innerText;const m=t.match(/([\d,]{5,})원/);return m?m[1]:null;}),
  tip:await txt(p,'home-tip'),tipTitle:await txt(p,'home-tip-title'),tipKind:await p.evaluate(()=>document.querySelector('[data-testid=home-tip]')?.getAttribute('data-kind')||null),flags:await pageFlags(p)};
 await shot(p,`${tag}-1home`);
 // 저장된 스냅샷(앱이 쓴 뒤)
 R.stored=await p.evaluate(()=>({m:JSON.parse(localStorage.getItem('secretasset_monthly_snapshots')||'[]').map(r=>r.month+'@'+(r.date||'-')+':'+Math.round(r.netAsset)),d:JSON.parse(localStorage.getItem('secretasset_daily_snapshots')||'[]').length,y:(JSON.parse(localStorage.getItem('secretasset_asset_data')||'{}').yearlyNetAssets||[]).map(y=>y.year+':'+Math.round(y.netAsset)+':'+y.note)}));
 // 허브
 await p.evaluate(()=>{location.hash='#activity'});await p.waitForTimeout(1200);
 R.hub={badge:await txt(p,'hub-change-settlement-badge'),desc:await txt(p,'hub-change-desc'),card:await txt(p,'hub-card-change'),flags:await pageFlags(p)};
 await shot(p,`${tag}-2hub`);
 // 자산 변화 → 월
 await p.click('[data-testid=hub-card-change] >> text=자산 변화').catch(()=>{});await p.waitForTimeout(1200);
 R.month={default:await heroSnap(p),flags:await pageFlags(p)};
 await shot(p,`${tag}-3month`);
 // 월 막대 순회(최근 4개)
 R.monthBars={};
 const bars=R.month.default.bars.slice(-4);
 for(const mth of bars){
   await p.click(`[data-testid="period-bar-${mth}"]`,{timeout:3000}).catch(()=>{});await p.waitForTimeout(500);
   const hs=await heroSnap(p);
   R.monthBars[mth]=hs;
   if(mth===bars.at(-1)||mth===bars.at(-2))await shot(p,`${tag}-3month-${mth}`);
 }
 // 연
 await p.click('[data-testid=change-period-year]').catch(()=>{});await p.waitForTimeout(1200);
 R.year={default:await heroSnap(p),flags:await pageFlags(p),text:(await p.evaluate(()=>document.body.innerText)).replace(/\n+/g,' | ').slice(0,900)};
 await shot(p,`${tag}-4year`);
 // 일·주
 await p.click('[data-testid=change-period-week]').catch(()=>{});await p.waitForTimeout(900);
 R.week=await heroSnap(p);
 await p.click('[data-testid=change-period-day]').catch(()=>{});await p.waitForTimeout(900);
 R.day=await heroSnap(p);R.dayFlags=await pageFlags(p);
 // 상세 허브 세금 행
 await p.evaluate(()=>{location.hash='#detail'});await p.waitForTimeout(900);
 R.taxRow={title:await txt(p,'detail-hub-tax-title'),sub:await txt(p,'detail-hub-tax-sub'),flags:await pageFlags(p)};
 await shot(p,`${tag}-5detail`);
 // 세금 화면
 await p.evaluate(()=>{location.hash='#tax'});await p.waitForTimeout(1000);
 R.tax={text:(await p.evaluate(()=>document.body.innerText)).replace(/\n+/g,' | ').slice(0,1400),flags:await pageFlags(p)};
 await shot(p,`${tag}-6tax`);
 // 절세 시뮬 탭
 const simTab=p.getByText('절세 시뮬레이션',{exact:true}).first();
 if(await simTab.count()){await simTab.click().catch(()=>{});await p.waitForTimeout(800);R.taxSim={text:(await p.evaluate(()=>document.body.innerText)).replace(/\n+/g,' | ').slice(0,900),flags:await pageFlags(p)};await shot(p,`${tag}-7taxsim`);}
 R.errs=errs;R.ext=ext;
 await ctx.close();
 return R;
}
(async()=>{
 const b=await chromium.launch();
 const res=[];
 for(const s of SHAPES)for(const T of CLOCKS){
   try{const r=await runCell(b,s,T);res.push(r);console.log('ok',VP,s,T);}catch(e){res.push({shape:s,T,vp:VP,fatal:String(e).slice(0,300)});console.log('FAIL',s,T,String(e).slice(0,160));}
   fs.writeFileSync(`/home/user/vf-rehearsal-work/res-${VP}.json`,JSON.stringify(res,null,1));
 }
 await b.close();
})();
