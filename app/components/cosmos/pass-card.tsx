'use client'
import type { FC } from 'react'
import React from 'react'
import { GOLD, GOLD_LIGHT, NAVY, SERIF } from './cards'

// 「試験まで使い放題パス」の値段と期限。Play Consoleの値段を変えたら、ここと利用規約も直す
export const PASS_PRICE = 2980
export const MONTHLY_PRICE = 700
export const EXAM_PASS_SALE_END = Date.parse('2027-12-01T00:00:00+09:00')
// 月額との比べっこは「10月末まで続けた時」で少なめに数える(試験日は発表前なので、日付は書かない)
const COMPARE_UNTIL = Date.parse('2027-11-01T00:00:00+09:00')
const DAY = 86400000
const yen = (n: number) => n.toLocaleString('ja-JP')

export const passNumbers = (now: number) => {
  const daysLeft = Math.max(1, Math.ceil((EXAM_PASS_SALE_END - now) / DAY))
  const months = Math.max(0, Math.floor((COMPARE_UNTIL - now) / (DAY * 30.44)))
  const monthlyTotal = months * MONTHLY_PRICE
  return {
    perDay: Math.ceil(PASS_PRICE / daysLeft),
    // 残りが少なくなって、パスのほうが得と言えない時期は出さない
    showPerDay: daysLeft >= 100,
    monthlyTotal,
    showCompare: monthlyTotal >= PASS_PRICE * 1.15,
  }
}

/** 買う画面のパスの部分。得られること → 値段 → ボタン の順に見せる */
export const PassOffer: FC<{ onBuy: () => void }> = ({ onBuy }) => {
  const p = passNumbers(Date.now())
  return (
    <div className="rounded-2xl px-4 pt-4 pb-4 mb-3 text-left" style={{ background: 'linear-gradient(160deg,#0f1d38 0%,#1b3160 100%)', border: `1.5px solid ${GOLD}` }}>
      <div className="text-[15px] font-bold" style={{ color: GOLD_LIGHT }}>試験まで使い放題パス</div>
      <div className="mt-0.5 flex items-baseline flex-wrap gap-x-2" style={{ color: '#fff' }}>
        <span className="text-[34px] leading-tight font-bold" style={{ fontFamily: SERIF }}>{yen(PASS_PRICE)}<span className="text-[17px]">円</span></span>
        {p.showPerDay && <span className="text-[14px]" style={{ color: '#f4e7c8' }}>1日あたり約{p.perDay}円</span>}
      </div>
      <ul className="mt-2 space-y-1.5 text-[14px] leading-snug" style={{ color: '#fff' }}>
        {['92問すべてを、何度でも解ける', 'AI採点し放題。部分点と解説つき', '1回払いだけ。自動更新なし'].map(t => (
          <li key={t} className="flex gap-2"><span aria-hidden="true" style={{ color: GOLD_LIGHT }}>✓</span><span>{t}</span></li>
        ))}
      </ul>
      <button data-pass-buy onClick={onBuy} className="mt-3 w-full rounded-full text-[16px] font-bold" style={{ minHeight: 52, background: GOLD_LIGHT, color: NAVY }}>パスを買って続ける</button>
      <div className="mt-2 text-center text-[12px]" style={{ color: '#f4e7c8' }}>2027年11月30日まで使えます</div>
      {p.showCompare && (
        <div className="mt-1 text-center text-[12px]" style={{ color: '#f4e7c8' }}>月700円を10月末まで続けると 約{yen(p.monthlyTotal)}円</div>
      )}
    </div>
  )
}

/** ホームに置くパスの入口。1回でも採点した人にだけ出す(はじめての人には、まず試してもらう) */
export const PassHomeCard: FC<{ onOpen: () => void }> = ({ onOpen }) => (
  <button data-pass-home type="button" onClick={onOpen} className="mt-3 w-full rounded-2xl px-4 py-3 flex items-center justify-between text-left bg-white" style={{ border: `1.5px solid ${GOLD}` }}>
    <span className="min-w-0">
      <span className="block text-[15px] font-bold" style={{ color: NAVY }}>92問ぜんぶ、採点し放題にする</span>
      <span className="block text-[12.5px] mt-0.5 text-gray-600">試験まで使い放題パス {yen(PASS_PRICE)}円 ・ 1回払い</span>
    </span>
    <span aria-hidden="true" className="shrink-0 ml-2 text-[20px]" style={{ color: GOLD }}>›</span>
  </button>
)
