import json,urllib.request,datetime as D
from playwright.sync_api import sync_playwright
ok=0;ng=[]
def chk(n,c,x=''):
    global ok
    if c: ok+=1; print('OK ',n)
    else: ng.append(n); print('NG ',n,x)
op=urllib.request.build_opener(urllib.request.ProxyHandler({}))
def P(d,port=3111,path='/api/referral',ip='1.1.1.1'):
    r=urllib.request.Request(f'http://localhost:{port}{path}',json.dumps(d).encode(),{'content-type':'application/json','x-real-ip':ip})
    try: return json.loads(op.open(r).read())
    except urllib.error.HTTPError as e: return json.loads(e.read())
ID=lambda c:(format(ord(c),'x')*16)
now=D.datetime.now().timestamp()*1000; day=86400000
days=lambda r:round((r['until']-now)/day)
inv=P(dict(op='me',id=ID('0'),create=True)); code=inv['code']
chk('同じ人は同じコード',P(dict(op='me',id=ID('0'),create=True))['code']==code)
chk('自分のコードは不可',P(dict(op='enter',id=ID('0'),code=code))['reason']=='own')
chk('無いコードは不可',P(dict(op='enter',id=ID('1'),code='ZZZZZZ'))['reason']=='not_found')
r=P(dict(op='enter',id=ID('1'),code=code.lower())); chk('小文字でも通る・まだ無料にならない',r['ok'] and r['until']==0 and r['entered'])
chk('採点前は紹介した人にも付かない',P(dict(op='me',id=ID('0')))['until']==0)
r=P(dict(op='graded',id=ID('1'))); chk('採点で友達に30日',days(r)==30,r)
r=P(dict(op='me',id=ID('0'))); chk('紹介した人にも30日',days(r)==30 and r['invited']==1,r)
P(dict(op='graded',id=ID('1'))); chk('2回送っても増えない',days(P(dict(op='me',id=ID('0'))))==30)
chk('コードは1人1回',P(dict(op='enter',id=ID('1'),code=code))['reason']=='already')
c1=P(dict(op='me',id=ID('1'),create=True))['code']
chk('ぐるぐる回しは不可',P(dict(op='enter',id=ID('0'),code=c1))['reason']=='pair')
for c in '23': r=P(dict(op='enter',id=ID(c),code=code,graded=True))
chk('採点済みの人はその場で成立',days(r)==30)
r=P(dict(op='me',id=ID('0'))); chk('3人で90日',days(r)==90 and r['invited']==3,r)
chk('4人目は不可',P(dict(op='enter',id=ID('4'),code=code))['reason']=='full')
for i in range(20): r=P(dict(op='enter',id=ID('5'),code='YYYYYY'),ip='9.9.9.9')
chk('まちがい20回で止まる',P(dict(op='enter',id=ID('5'),code='YYYYYY'),ip='9.9.9.9')['reason']=='busy')
inv2=P(dict(op='me',id=ID('6'),create=True))['code']
def answer(q,s):
    q.locator('button:has-text("✏️ 答案を書く")').click(); q.locator('textarea[placeholder^="答案"]').last.fill(s); q.locator('button:has-text("採点 ➤")').last.click()
with sync_playwright() as p:
    b=p.chromium.launch(args=['--no-proxy-server'])
    def page(store={},t=None,native=True,w=390,h=844):
        c=b.new_context(viewport=dict(width=w,height=h),device_scale_factor=2,is_mobile=True,has_touch=True,locale='ja-JP',timezone_id='Asia/Tokyo')
        if t: c.clock.install(time=D.datetime.fromisoformat(t))
        s={'cosmosk_try_seen':'1','cosmosk_whatsnew_seen':'2026-10-13','cosmosk_free5_notice_seen':'1',**store}
        c.add_init_script("if(!localStorage.getItem('_s')){localStorage.setItem('_s','1');Object.entries(%s).forEach(([k,v])=>localStorage.setItem(k,v))}"%json.dumps(s)+("window.CosmosBilling={subscribe(){},subscribeExamPass(){window._buy=1},shareTo(a,t){window._share=[a,t]}};" if native else ''))
        q=c.new_page(); q.errs=[]; q.on('pageerror',lambda e:q.errs.append(str(e))); return q
    U='http://localhost:3111/'
    G={'cosmosk_stats':'{"n":5,"sum":60}','cosmosk_free_used':'5','cosmosk_free_q_used':'5'}
    # ---- %おトク
    for t,pay,pct in [('2027-01-05',11,61),('2027-01-27',10,57),('2027-02-21',9,52),('2027-03-21',8,46),('2027-04-18',7,39),('2027-05-16',6,29),('2027-05-31',6,29),('2027-07-11',5,14),('2027-07-25',None,None),('2027-10-17',None,None)]:
        q=page(G,t+'T20:05:00+09:00'); q.goto(U); q.wait_for_selector('[data-pass-home]')
        bd=q.locator('[data-pass-badge]'); 
        if t=='2027-01-05': chk('1/27より前は紹介を出さない',q.locator('[data-ref-home]').count()==0 and q.locator('[data-testid=card-spread]').count()==1)
        q.click('[data-pass-home]'); q.wait_for_selector('[data-pass-buy]')
        if pay:
            x=q.inner_text('[data-pass-percent]').replace('\n','')
            chk(f'{t} {pct}%',f'{pct}%おトク' in x and f'×{pay}回' in x and f'{pct}%' in bd.inner_text().replace('\n',''),x)
        else: chk(f'{t} %を出さない',q.locator('[data-pass-percent]').count()==0 and bd.count()==0)
        if t=='2027-01-27':
            q.screenshot(path='s_pay.png'); q.locator('text=閉じる').last.click(); q.screenshot(path='s_home.png')
            chk('1/27から紹介が出る',q.locator('[data-ref-home]').count()==1)
        if t=='2027-07-25': q.screenshot(path='s_pay_jul.png')
        if t=='2027-04-18': chk('4/18も紹介が出る',q.locator('[data-ref-link]').count()==1)
        chk(f'{t} エラーなし',not q.errs,q.errs); q.context.close()
    for tt,n in [('2027-01-26T23:58:00+09:00',0),('2027-01-27T00:01:00+09:00',1)]:
        q=page(G,tt); q.goto(U); q.wait_for_selector('[data-pass-home]'); q.wait_for_timeout(500); chk('境目 '+tt,q.locator('[data-ref-home]').count()==n); 
        if n: q.screenshot(path='s_home127.png',full_page=True)
        q.context.close()
    # ---- 紹介: 新しい友達
    q=page(); q.goto(U+'?ref=1'); q.click('[data-ref-home]'); q.wait_for_function("document.querySelector('[data-ref-code]')?.innerText.length===6")
    q.screenshot(path='s_ref.png')
    q.click('text=LINEで送る'); s=q.evaluate('window._share'); mine=q.inner_text('[data-ref-code]'); chk('LINEに自分のコード入りの文',s[0]=='line' and mine in s[1],s); print(s[1])
    q.fill('[data-ref-input]','ABC'); q.click('[data-ref-enter]'); q.wait_for_selector('[data-ref-error]'); chk('まちがいの案内',True)
    q.fill('[data-ref-input]',inv2); q.click('[data-ref-enter]'); q.wait_for_selector('[data-ref-pending]'); q.screenshot(path='s_pending.png')
    q.locator('[data-ref-sheet] >> text=閉じる').click()
    q.locator('button:has-text("問題を解く")').first.click(); q.wait_for_selector('text=AがBに土地')
    chk('無料の間は無料の5問から',q.evaluate("localStorage.cosmosk_free_q_used")=='1')
    answer(q,'契約の履行を請求できる。')
    q.wait_for_selector('text=友達紹介が成立',timeout=15000); q.screenshot(path='s_done.png'); chk('採点したら成立の知らせ',True)
    f0=q.evaluate("localStorage.cosmosk_free_used"); q.wait_for_timeout(500)
    q.locator('button:has-text("次の問題")').last.click(); q.wait_for_timeout(1500)
    log=[l for l in open('fake.log').read().split('\n') if l]; chk('成立後は92問から出題',log[-1]=='QUERY 出題スタート',log[-3:])
    answer(q,'二回目の答案です。'); q.wait_for_timeout(1500)
    chk('無料の回数を減らさない',q.evaluate("localStorage.cosmosk_free_used")==f0)
    q.evaluate("localStorage.removeItem('conversationIdInfo')"); q.goto(U+'?ref=1'); q.wait_for_selector('text=友達紹介の無料期間中'); q.wait_for_timeout(1500); q.screenshot(path='s_free.png'); chk('無料期間中もパスは買える',q.locator('[data-pass-home]').count()==1)
    q.evaluate("localStorage.cosmosk_ref_id=''"); q.evaluate("localStorage.cosmosk_ref_until=String(Date.now()-1000)"); q.evaluate("localStorage.cosmosk_free_used='5';localStorage.cosmosk_free_q_used='5';localStorage.removeItem('conversationIdInfo')")
    q.goto(U+'?ref=1'); q.wait_for_selector('[data-ref-home]'); q.locator('button:has-text("問題を解く")').first.click(); q.wait_for_selector('[data-paywall]'); chk('期限が切れたら買う画面に戻る',q.locator('[data-ref-link]').count()==1); q.screenshot(path='s_wall.png')
    chk('エラーなし',not q.errs,q.errs)
    # ---- 5回使い切った人
    c6=P(dict(op='me',id=ID('6')));chk('紹介した側にも付いた',days(c6)==30)
    q=page(G); q.goto(U+'?ref=1'); q.locator('button:has-text("問題を解く")').first.click(); q.click('[data-ref-link]'); q.wait_for_selector('[data-ref-input]'); q.fill('[data-ref-input]',inv2); q.click('[data-ref-enter]'); q.wait_for_selector('[data-ref-until]'); chk('使い切った人もその場で無料',True)
    # ---- サーバーが止まっていても
    q=page(G); q.route('**/api/referral',lambda r:r.fulfill(status=503,body='{"ok":false,"reason":"off"}')); q.goto(U+'?ref=1'); q.click('[data-ref-home]'); q.wait_for_selector('text=うまく読めませんでした'); chk('つながらない時の案内',not q.errs)
    # ---- 買った人・小さい画面
    q=page({**G,'cosmosk_premium':'1'}); q.goto(U+'?ref=1'); q.wait_for_selector('text=採点し放題プランをご利用中'); chk('買った人にはパスを出さない',q.locator('[data-pass-home]').count()==0)
    q=page(G,'2027-01-27T20:05:00+09:00',w=320,h=568); q.goto(U); q.click('[data-pass-home]'); q.wait_for_selector('[data-pass-buy]'); chk('320pxで横にはみ出さない',q.evaluate("document.documentElement.scrollWidth<=320")); q.screenshot(path='s_320.png')
print(ok,'OK /',len(ng),'NG',ng)
