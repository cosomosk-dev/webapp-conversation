/* eslint-disable */
// 5本のアプリで同じ中身。直す時は、ほかの4本も同じにそろえる
/* 購入の不具合を直したお知らせ(2026/12/24)
   ・出る相手: 購入ボタンを押したのに買えていない端末だけ(TRIED の印)。買えた人・ボタンを押していない人には出ない
   ・BUYFIX_AT が空の間は、だれにも出ない。直った版が公開されたら、その公開日時を入れる(Android と iPhone は別々)
     例: {android:"2026-12-26T18:00:00+09:00",ios:""}
   ・1回閉じたら、もう出ない。見た目の確認は URL の最後に ?buyfix=1 */
type BuyFixedOptions = {
  at: { android: string, ios: string }
  tried: string
  inApp: boolean
  paid: () => boolean
  androidUrl: string
  iosUrl: string
  open: (url: string) => void
  track: (name: string) => void
  title: string
  body: string
  button: string
  bg: string
  fg?: string
}
export function buyFixedNotice(o: BuyFixedOptions): boolean {
  try{
    const ua=navigator.userAgent||"",ios=/iPad|iPhone|iPod/.test(ua)||(/Macintosh/.test(ua)&&navigator.maxTouchPoints>1);
    const preview=/[?&]buyfix=1(&|$)/.test(location.search),at=(ios?o.at.ios:o.at.android)||"",SEEN=o.tried+"-fixed-seen";
    if(!preview){
      if(!at||!o.inApp)return false;
      const t=Number(localStorage.getItem(o.tried)||0),f=Date.parse(at);
      if(!t||!f||t>=f||Date.now()<f||localStorage.getItem(SEEN)===at||o.paid())return false;
    }
    const url=ios?o.iosUrl:o.androidUrl,d=document,w=d.createElement("div");
    w.id="buyFixed";w.setAttribute("role","dialog");w.setAttribute("aria-modal","true");w.setAttribute("aria-labelledby","buyFixedT");
    w.style.cssText="position:fixed;inset:0;z-index:99999;display:flex;align-items:center;justify-content:center;padding:24px;background:rgba(20,20,30,.55)";
    const c=d.createElement("div");c.style.cssText="box-sizing:border-box;width:100%;max-width:360px;background:#fff;color:#22222c;border-radius:20px;padding:24px 20px 14px;text-align:center;box-shadow:0 12px 40px rgba(0,0,0,.3)";
    const add=(tag: string, text: string, css: string, click?: () => void): HTMLElement =>{const e=d.createElement(tag);e.textContent=text;e.style.cssText=css;if(click){e.setAttribute("type","button");e.addEventListener("click",click)}c.appendChild(e);return e}
    const end=(name: string): void =>{try{if(!preview)localStorage.setItem(SEEN,at)}catch(e){}if(!preview)o.track(name);if(w.parentNode)w.parentNode.removeChild(w)}
    add("p",o.title,"margin:0 0 12px;font-size:20px;line-height:1.4;font-weight:800;color:#22222c").id="buyFixedT";
    add("p",o.body,"margin:0 0 18px;font-size:16px;line-height:1.75;font-weight:500;text-align:left;color:#22222c;white-space:pre-line");
    if(url)add("button",o.button,"display:block;width:100%;min-height:52px;border:0;border-radius:14px;font:inherit;font-size:17px;font-weight:800;cursor:pointer;color:"+(o.fg||"#fff")+";background:"+o.bg,function(){end("buyfix_open");o.open(url)});
    add("button","閉じる","display:block;width:100%;min-height:46px;margin-top:4px;border:0;background:none;font:inherit;font-size:15px;color:#5b5b68;cursor:pointer",function(){end("buyfix_close")});
    w.appendChild(c);d.body.appendChild(w);if(!preview)o.track("buyfix_show");
    return true;
  }catch(e){return false}
}
