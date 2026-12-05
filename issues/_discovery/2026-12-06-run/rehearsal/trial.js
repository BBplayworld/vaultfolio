const { chromium } = require('playwright');
const fs=require('fs');
const OUT='/home/user/vaultfolio/.memory/issues/_discovery/2026-12-06-run/rehearsal/';
(async()=>{
 const b=await chromium.launch();const res=[];
 for(const T of ['2026-12-31','2027-01-05','2027-01-11']){
  const ctx=await b.newContext({viewport:{width:375,height:812},timezoneId:'Asia/Seoul',locale:'ko-KR'});
  await ctx.route('**/api/**',r=>r.fulfill({status:503,contentType:'application/json',body:'{}'}));
  await ctx.route(/^https?:\/\/(?!localhost)/,r=>r.abort());
  const p=await ctx.newPage();const errs=[];p.on('pageerror',e=>errs.push(String(e).slice(0,150)));
  await p.clock.install({time:new Date(T+'T12:00:00+09:00')});
  await p.goto('http://localhost:3350/?trial=1');await p.clock.resume();await p.waitForTimeout(5000);
  const o={T,home:(await p.evaluate(()=>document.body.innerText)).replace(/\n+/g,' | ').slice(0,300)};
  await p.evaluate(()=>{location.hash='#activity/change'});await p.waitForTimeout(1500);
  const rd=async()=>p.evaluate(()=>{const t=id=>document.querySelector(`[data-testid=${id}]`)?.innerText?.replace(/\s+/g,' ')||null;return{name:t('change-hero-name'),range:t('change-hero-range'),delta:t('change-hero-delta'),start:t('change-hero-start'),end:t('change-hero-end'),rows:[...document.querySelectorAll('[data-testid=cause-row]')].map(e=>e.getAttribute('data-key')+':'+e.getAttribute('data-value'))}});
  o.month=await rd();await p.screenshot({path:OUT+`trial-${T}-month.jpg`,type:'jpeg',quality:55,fullPage:true});
  await p.click('[data-testid=change-period-year]').catch(()=>{});await p.waitForTimeout(1200);
  o.year=await rd();await p.screenshot({path:OUT+`trial-${T}-year.jpg`,type:'jpeg',quality:55,fullPage:true});
  o.errs=errs;res.push(o);await ctx.close();
 }
 fs.writeFileSync('/home/user/vf-rehearsal-work/res-trial.json',JSON.stringify(res,null,1));await b.close();
})();
