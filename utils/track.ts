import { track } from '@vercel/analytics'

/**
 * Vercel Web Analytics にカスタムイベントを送る(失敗しても画面には影響させない)。
 * ページ表示(pageview)は layout.tsx の <Analytics /> が自動で数える。
 *
 * 送っているイベント:
 *   start_clicked … 「▶ 問題を出す」「▶ 次の問題」など、Difyへ「出題スタート」を送った回数
 *
 * プロパティ:
 *   native … true = Androidアプリ(WebView)内、false = ブラウザで開いている
 */
export const trackEvent = (name: string, props?: Record<string, string | number | boolean>) => {
  try {
    const w = window as any
    const native = !!w.CosmosBilling
    track(name, { native, ...props })
  }
  catch { }
}

/**
 * 購入ボタンを押したあとの結果を数える(アプリ側は成功した時しか知らせてこないので、Web側で見分ける)。
 *   buy_tap    … 押した
 *   buy_result … ok=買えた / closed=購入画面は開いたが買わずに戻った(エラーで閉じた場合も含む)
 *                no_screen=押して15秒たっても購入画面が開いた様子がない / error=アプリの関数が失敗
 * どちらも plan(exam_pass / monthly)つき。個人の情報は送らない。
 */
// 購入ボタンを押したのに買えていない端末の印(不具合を直した時に、その端末だけにお知らせを出すため。買えたら消す)
export const BUY_TRIED_KEY = 'cosmosk_buy_tried'
const markBuyTried = (tried: boolean) => {
  try {
    if (tried) { localStorage.setItem(BUY_TRIED_KEY, String(Date.now())) }
    else { localStorage.removeItem(BUY_TRIED_KEY) }
  }
  catch { }
}

let stopWatch: (() => void) | null = null
// onResult: 画面に「開いています／まだ完了していません」を出すための知らせ(opening → ok / closed / no_screen / error)
export type BuyState = 'opening' | 'ok' | 'closed' | 'no_screen' | 'error'
export const buyWithTracking = (plan: 'exam_pass' | 'monthly', open: () => void, onResult?: (state: BuyState) => void) => {
  stopWatch?.()
  try { onResult?.('opening') }
  catch { }
  trackEvent('buy_tap', { plan })
  markBuyTried(true)
  let opened = false
  let timer: ReturnType<typeof setTimeout>
  const onPremium = () => {
    try { if (localStorage.getItem('cosmosk_premium') === '1') { finish('ok') } }
    catch { }
  }
  const onLeave = () => {
    opened = true
    clearTimeout(timer)
  }
  // 戻ってきてから反映まで少し待つ(買えた知らせは数秒おくれて届くことがある)
  const onBack = () => {
    if (!opened) { return }
    clearTimeout(timer)
    timer = setTimeout(() => finish('closed'), 12000)
  }
  const onVisibility = () => (document.hidden ? onLeave() : onBack())
  const stop = () => {
    clearTimeout(timer)
    window.removeEventListener('cosmosk_premium_changed', onPremium)
    window.removeEventListener('blur', onLeave)
    window.removeEventListener('focus', onBack)
    document.removeEventListener('visibilitychange', onVisibility)
    stopWatch = null
  }
  function finish(result: string) {
    stop()
    if (result === 'ok') { markBuyTried(false) }
    trackEvent('buy_result', { plan, result })
    try { onResult?.(result as BuyState) }
    catch { }
  }
  window.addEventListener('cosmosk_premium_changed', onPremium)
  window.addEventListener('blur', onLeave)
  window.addEventListener('focus', onBack)
  document.addEventListener('visibilitychange', onVisibility)
  timer = setTimeout(() => finish('no_screen'), 15000)
  stopWatch = stop
  try { open() }
  catch { finish('error') }
}
