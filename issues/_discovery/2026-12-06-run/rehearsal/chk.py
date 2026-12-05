import json,re
def n(s):
    if not s: return None
    m=re.search(r'[-−+]?[\d,]+',s.replace('−','-'));
    return int(m.group(0).replace(',','').replace('+','')) if m else None
bad=[]
for vp in 'md':
    for r in json.load(open(f'res-{vp}.json')):
        s,T=r['shape'],r['T']; tag=f'{vp}/{s}/{T}'
        d=r['month']['default'];y=r['year']['default']
        home=n(r['home']['hero'])
        for nm,h in (('month',d),('year',y)):
            a,b,c=n(h['change-hero-start']),n(h['change-hero-end']),n(h['change-hero-delta'])
            if None not in (a,b,c) and b-a!=c: bad.append((tag,nm,'end-start!=delta',a,b,c))
            sm=sum(x['v'] for x in h['rows'])
            if c is not None and h['rows'] and abs(sm-c)>1: bad.append((tag,nm,'rows!=delta',sm,c))
            if h['rows']==[] and not (c==0) and h['change-hero-delta']: bad.append((tag,nm,'no rows but delta',c))
        # 끝값
        if T>='2027-01-11' or T<'2027-01-01':
            if n(d['change-hero-end'])!=home: bad.append((tag,'month end!=home',n(d['change-hero-end']),home))
            if n(y['change-hero-end'])!=home: bad.append((tag,'year end!=home',n(y['change-hero-end']),home))
        else:
            if n(d['change-hero-end'])!=n(y['change-hero-end']): bad.append((tag,'Dec month end!=year end',n(d['change-hero-end']),n(y['change-hero-end'])))
        # 월 막대(진행 월)와 연 시작 일치(1/11)
        if T=='2027-01-11' and n(d['change-hero-start'])!=n(y['change-hero-start']): bad.append((tag,'Jan start!=year start',n(d['change-hero-start']),n(y['change-hero-start'])))
        # 월 막대 전체 sum 검사
        for k,h in r['monthBars'].items():
            c=n(h['change-hero-delta']);sm=sum(x['v'] for x in h['rows'])
            if c is not None and h['rows'] and abs(sm-c)>1: bad.append((tag,'bar '+k,'rows!=delta',sm,c))
        # 빈 문구
        for nm,h in (('month',d),('year',y)):
            for k in ['settlement-empty','settlement-error','year-settle-empty','cause-error','settlement-first-month']:
                if h.get(k): bad.append((tag,nm,k,h[k]))
        if not d['causeBarsPresent'] or not y['causeBarsPresent']: bad.append((tag,'no cause bars'))
for b in bad: print(b)
print(len(bad))
