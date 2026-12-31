// 友達紹介の、画面側の部品。無料期間の期限は端末に覚えておき、アプリを開いた時にサーバーの期限で上書きする。
// アプリを消したり端末を替えたりすると番号が変わるので、無料期間は引き継げない(画面と利用規約に書いてある)。

// 公開日時(これより前は入口を出さない)。URLに ?ref=1 を付けると前でも出る(動作確認用)
export const REFERRAL_FROM = '2027-01-27T00:00:00+09:00'
export const REFERRAL_DAYS = 30
const ID_KEY = 'cosmosk_ref_id'
const UNTIL_KEY = 'cosmosk_ref_until'
const PENDING_KEY = 'cosmosk_ref_pending' // コードを入れて、まだ1問採点していない
export const REF_CHANGED = 'cosmosk_ref_changed'

export interface RefState { code: string, until: number, invited: number, max: number, entered: boolean, granted: boolean }
export type RefResult = ({ ok: true } & RefState) | { ok: false, reason: string }

export const referralOpen = (): boolean => {
  try {
    return new URLSearchParams(window.location.search).get('ref') === '1' || Date.now() >= Date.parse(REFERRAL_FROM)
  }
  catch { return false }
}
export const refUntil = (): number => {
  try { return Number(localStorage.getItem(UNTIL_KEY)) || 0 }
  catch { return 0 }
}
/** 友達紹介の無料期間中か */
export const refActive = (): boolean => refUntil() > Date.now()
/** 採点し放題か(買った人、または友達紹介の無料期間中) */
export const unlimitedNow = (): boolean => {
  try { return localStorage.getItem('cosmosk_premium') === '1' || refActive() }
  catch { return false }
}
export const refPending = (): boolean => {
  try { return localStorage.getItem(PENDING_KEY) === '1' }
  catch { return false }
}
export const refDate = (t: number): string => {
  const d = new Date(t)
  return `${d.getMonth() + 1}月${d.getDate()}日`
}

const myId = (create: boolean): string => {
  try {
    const old = localStorage.getItem(ID_KEY)
    if (old || !create) { return old || '' }
    const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2, '0')).join('')
    localStorage.setItem(ID_KEY, id)
    return id
  }
  catch { return '' }
}
const call = async (id: string, body: object): Promise<RefResult> => {
  try {
    const r = await fetch('/api/referral', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, ...body }) })
    const j = await r.json() as RefResult
    if (j.ok) {
      const before = refUntil()
      localStorage.setItem(UNTIL_KEY, String(j.until))
      if (j.entered && !j.granted) { localStorage.setItem(PENDING_KEY, '1') }
      else { localStorage.removeItem(PENDING_KEY) }
      if (j.until !== before) { window.dispatchEvent(new CustomEvent(REF_CHANGED, { detail: { gained: j.until > before && j.until > Date.now() } })) }
    }
    return j
  }
  catch { return { ok: false, reason: 'error' } }
}
/** 紹介の画面を開いた時。コードが無ければ作る */
export const refOpen = () => call(myId(true), { op: 'me', create: true })
/** アプリを開いた時。紹介を使ったことがある端末だけ、期限を確かめる */
export const refSync = async () => {
  const id = myId(false)
  if (id) { await call(id, { op: 'me' }) }
}
export const refEnter = (code: string, graded: boolean) => call(myId(true), { op: 'enter', code, graded })
/** 1問採点が終わった時。コードを入れて待っている人だけ送る */
export const refGraded = async () => {
  if (refPending()) { await call(myId(false), { op: 'graded' }) }
}
export const REF_ERRORS: Record<string, string> = {
  not_found: 'このコードは見つかりませんでした。もう一度確かめてください',
  own: '自分のコードは使えません',
  already: 'コードを使えるのは、1人1回までです',
  full: 'このコードは、もう3人が使いました。別の友達のコードを入れてください',
  pair: '自分が紹介した友達のコードは使えません',
  busy: 'まちがいが続いたので、10分ほどおいてからお試しください',
}
export const REF_ERROR_DEFAULT = 'うまくつながりませんでした。少しおいて、もう一度お試しください'
