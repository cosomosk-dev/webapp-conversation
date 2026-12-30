'use client'
import type { FC } from 'react'
import React, { useEffect } from 'react'
import { GOLD, GOLD_LIGHT, NAVY, SERIF } from './cards'
import { LineIcon } from './share-buttons'
import { copyText, shareTo, shareToastMessage } from './share'
import { STORE_URL } from './spread-card'
import Toast from '@/app/components/base/toast'
import { trackEvent } from '@/utils/track'
import type { RefState } from '@/utils/referral'
import { REFERRAL_DAYS, REF_ERRORS, REF_ERROR_DEFAULT, refDate, refEnter, refOpen, refPending, refUntil } from '@/utils/referral'

export const buildReferralText = (code: string) => [
  '行政書士試験の記述式を、AIが数秒で採点してくれるアプリ「コスモスK」',
  `紹介コード ${code} を入れて1問採点すると、2人とも${REFERRAL_DAYS}日間、採点し放題になるよ`,
  STORE_URL,
].join('\n')

/** ホームに置く入口 */
export const ReferralHomeCard: FC<{ onOpen: () => void, className?: string }> = ({ onOpen, className }) => (
  <button data-ref-home type="button" onClick={onOpen} className={`w-full rounded-2xl px-4 py-3.5 flex items-center text-left bg-white ${className ?? ''}`} style={{ border: '1px solid #e7e0d0' }}>
    <span className="text-[24px] leading-none mr-3" aria-hidden="true">🎁</span>
    <span className="flex-1 min-w-0">
      <span className="block text-[15.5px] font-bold" style={{ fontFamily: SERIF, color: NAVY }}>友達に教えて、2人とも{REFERRAL_DAYS}日無料</span>
      <span className="block text-[12.5px] mt-0.5 text-gray-600">コードをもらった人も、ここから</span>
    </span>
    <span aria-hidden="true" className="shrink-0 ml-2 text-[20px]" style={{ color: GOLD }}>›</span>
  </button>
)

/** 紹介の画面。上=自分のコードを送る / 下=もらったコードを入れる */
export const ReferralSheet: FC<{ graded: boolean, onClose: () => void }> = ({ graded, onClose }) => {
  const [me, setMe] = React.useState<RefState | null>(null)
  const [failed, setFailed] = React.useState(false)
  const [input, setInput] = React.useState('')
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState('')
  const load = async () => {
    setFailed(false)
    const r = await refOpen()
    if (r.ok) { setMe(r) }
    else { setFailed(true) }
  }
  useEffect(() => {
    trackEvent('ref_open')
    load()
  }, [])
  const full = !!me && me.invited >= me.max
  const sendLine = async () => {
    if (!me) { return }
    trackEvent('ref_share', { to: 'line' })
    const msg = shareToastMessage('line', await shareTo('line', buildReferralText(me.code)))
    if (msg) { Toast.notify({ ...msg, duration: 3000 }) }
  }
  const copy = async () => {
    if (!me) { return }
    trackEvent('ref_share', { to: 'copy' })
    const ok = await copyText(buildReferralText(me.code))
    Toast.notify({ type: ok ? 'success' : 'error', message: ok ? '送る文をコピーしました' : 'コピーできませんでした', duration: 2500 })
  }
  const enter = async () => {
    if (busy) { return }
    setBusy(true)
    setError('')
    const r = await refEnter(input, graded)
    setBusy(false)
    if (!r.ok) {
      setError(REF_ERRORS[r.reason] || REF_ERROR_DEFAULT)
      return
    }
    trackEvent('ref_enter', { granted: r.granted })
    setMe(r.code ? r : { ...r, code: me?.code || '' })
  }
  const until = refUntil()
  return (
    <div data-ref-sheet className="fixed inset-0 z-40 flex items-center justify-center bg-black/50 px-5" onClick={onClose}>
      <div className="w-full max-w-sm max-h-[92%] overflow-y-auto rounded-2xl bg-white shadow-xl" onClick={e => e.stopPropagation()}>
        <div className="px-5 pt-5 pb-4 text-center" style={{ background: 'linear-gradient(160deg,#0f1d38 0%,#1b3160 100%)' }}>
          <div className="text-[13px]" style={{ color: '#f4e7c8' }}>友達に教えると</div>
          <div className="mt-0.5 text-[25px] leading-tight font-bold" style={{ fontFamily: SERIF, color: GOLD_LIGHT }}>2人とも{REFERRAL_DAYS}日無料</div>
          <div className="mt-1 text-[13px]" style={{ color: '#f4e7c8' }}>92問すべて、AI採点し放題</div>
        </div>
        <div className="px-5 py-4">
          {until > Date.now() && (
            <div data-ref-until className="mb-3 rounded-xl px-3 py-2.5 text-center text-[14px] font-bold" style={{ background: '#FFFBEC', color: '#7A5B00' }}>無料期間中：{refDate(until)}まで採点し放題</div>
          )}
          <div className="text-[14.5px] font-bold" style={{ color: NAVY }}>あなたの紹介コード</div>
          {failed
            ? <button type="button" onClick={load} className="mt-2 w-full rounded-xl text-[14px] font-bold" style={{ minHeight: 56, border: '1px solid #e7e0d0', color: NAVY }}>うまく読めませんでした。もう一度</button>
            : <div data-ref-code className="mt-2 rounded-xl flex items-center justify-center text-[30px] font-bold" style={{ minHeight: 60, letterSpacing: '.14em', border: `1.5px dashed ${GOLD}`, color: NAVY }}>{me?.code || <span className="text-[14px] tracking-normal text-gray-500">用意しています…</span>}</div>}
          <div className="mt-2.5 flex gap-2">
            <button type="button" onClick={sendLine} disabled={!me?.code || full} className={`flex-1 rounded-full text-[15px] font-bold text-white flex items-center justify-center gap-1.5 ${!me?.code || full ? 'opacity-40' : ''}`} style={{ minHeight: 48, background: '#06A447' }}><LineIcon size={17} />LINEで送る</button>
            <button type="button" onClick={copy} disabled={!me?.code || full} className={`rounded-full px-4 text-[14px] font-bold ${!me?.code || full ? 'opacity-40' : ''}`} style={{ minHeight: 48, border: `1.5px solid ${NAVY}`, color: NAVY }}>コピー</button>
          </div>
          {me && <div data-ref-count className="mt-2 text-center text-[13px] text-gray-600">{full ? '紹介は3人まで達成。ありがとうございました' : <>友達が1問採点すると成立（いま <b>{me.invited}人</b>／{me.max}人まで）</>}</div>}

          <div className="mt-4 pt-4" style={{ borderTop: '1px solid #e7e0d0' }}>
            <div className="text-[14.5px] font-bold" style={{ color: NAVY }}>友達のコードをもらった人</div>
            {me?.granted
              ? <div data-ref-done className="mt-2 text-[14px] text-gray-700">コードは使用済みです。</div>
              : (me?.entered || refPending())
                ? <div data-ref-pending className="mt-2 rounded-xl px-3 py-2.5 text-[14px] leading-relaxed" style={{ background: '#FFFBEC', color: '#7A5B00' }}><b>コードを受け付けました。</b><br />あと1問採点すると、2人とも{REFERRAL_DAYS}日無料になります。</div>
                : (
                  <>
                    <div className="mt-2 flex gap-2">
                      <input
                        data-ref-input
                        value={input}
                        onChange={(e) => { setInput(e.target.value.toUpperCase().slice(0, 8)); setError('') }}
                        placeholder="6文字のコード"
                        aria-label="友達の紹介コード"
                        autoCapitalize="characters"
                        autoComplete="off"
                        className="flex-1 min-w-0 rounded-xl px-3 text-[17px] font-bold outline-none"
                        style={{ minHeight: 48, border: '1px solid #cfc6b2', color: NAVY }}
                      />
                      <button data-ref-enter type="button" onClick={enter} disabled={busy || !input.trim()} className={`shrink-0 rounded-xl px-4 text-[15px] font-bold ${busy || !input.trim() ? 'opacity-40' : ''}`} style={{ minHeight: 48, background: NAVY, color: GOLD_LIGHT }}>{busy ? '確認中' : '使う'}</button>
                    </div>
                    {error && <div data-ref-error className="mt-2 text-[13px]" style={{ color: '#8a1c13' }}>{error}</div>}
                  </>
                )}
          </div>
          <div className="mt-4 text-[12px] leading-relaxed text-gray-500">コードを使えるのは1人1回です。無料期間はこの端末だけで使え、アプリを消すと終わります。お金はかからず、自動で有料にもなりません。</div>
          <button type="button" onClick={onClose} className="mt-3 w-full rounded-full text-[14px] text-gray-600" style={{ minHeight: 44, border: '1px solid #d1d5db' }}>閉じる</button>
        </div>
      </div>
    </div>
  )
}
