'use client'
import type { FC } from 'react'
import React from 'react'
import { GOLD, GOLD_LIGHT, NAVY, SERIF } from './cards'

// 「試験まで使い放題パス」の値段と期限。Play Consoleの値段を変えたら、ここと利用規約も直す
export const PASS_PRICE = 2980
export const MONTHLY_PRICE = 700
export const EXAM_PASS_SALE_END = Date.parse('2027-12-01T00:00:00+09:00')
// 「◯%おトク」は「今日から試験の日まで月額を払い続けた時の回数」と比べる。
// 試験日は例年11月の第2日曜 → 2027/11/14 の見込み。正式な日が出たら直す
const EXAM_DAY = { y: 2027, m: 11, d: 14 }
const DISCOUNT_MIN = 10 // これより小さい時(夏より後)は「おトク」と言わない
/** 今日(日本時間)買った時、試験の日までに月額の支払いが何回あるか */
export const monthlyPayments = (now: number): number => {
  const t = new Date(now + 9 * 3600000)
  const months = (EXAM_DAY.y - t.getUTCFullYear()) * 12 + EXAM_DAY.m - 1 - t.getUTCMonth()
  if (months < 0) { return 1 }
  // 31日に買った人の11月の更新日は30日、のように短い月は月末になる
  const renewal = Math.min(t.getUTCDate(), new Date(Date.UTC(EXAM_DAY.y, EXAM_DAY.m, 0)).getUTCDate())
  return Math.max(1, renewal <= EXAM_DAY.d ? months + 1 : months)
}
const DAY = 86400000
const yen = (n: number) => n.toLocaleString('ja-JP')

export const passNumbers = (now: number) => {
  const daysLeft = Math.max(1, Math.ceil((EXAM_PASS_SALE_END - now) / DAY))
  const payments = monthlyPayments(now)
  const monthlyTotal = payments * MONTHLY_PRICE
  const percent = Math.floor((1 - PASS_PRICE / monthlyTotal) * 100) // 切り捨て(実際より得に見せない)
  return {
    perDay: Math.ceil(PASS_PRICE / daysLeft),
    // 残りが少なくなって、パスのほうが得と言えない時期は出さない
    showPerDay: daysLeft >= 100,
    payments,
    monthlyTotal,
    percent,
    showDiscount: percent >= DISCOUNT_MIN,
  }
}

/** 買う画面のパスの部分。得られること → 値段 → ボタン の順に見せる */
export const PassOffer: FC<{ onBuy: () => void }> = ({ onBuy }) => {
  const p = passNumbers(Date.now())
  return (
    <div className="rounded-2xl px-4 pt-4 pb-4 mb-3 text-left" style={{ background: 'linear-gradient(160deg,#0f1d38 0%,#1b3160 100%)', border: `1.5px solid ${GOLD}` }}>
      {p.showDiscount && (
        <div data-pass-percent className="mb-3 pb-3 text-center" style={{ borderBottom: '1px solid rgba(241,215,154,.35)' }}>
          <div className="font-bold leading-none" style={{ fontFamily: SERIF, color: GOLD_LIGHT }}><span className="text-[62px]">{p.percent}</span><span className="text-[34px]">%</span><span className="text-[28px] ml-1">おトク</span></div>
          <div className="mt-2 text-[13.5px]" style={{ color: '#fff' }}>月額700円×{p.payments}回＝{yen(p.monthlyTotal)}円と比べて</div>
        </div>
      )}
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
      {p.showDiscount && (
        <div className="mt-0.5 text-center text-[12px]" style={{ color: '#f4e7c8' }}>※{EXAM_DAY.m}月{EXAM_DAY.d}日(試験日の見込み)まで払った場合</div>
      )}
    </div>
  )
}

/** ホームに置くパスの入口。1回でも採点した人にだけ出す(はじめての人には、まず試してもらう) */
export const PassHomeCard: FC<{ onOpen: () => void }> = ({ onOpen }) => {
  const p = passNumbers(Date.now())
  return (
    <button data-pass-home type="button" onClick={onOpen} className="mt-3 w-full rounded-2xl px-4 py-3 flex items-center justify-between text-left bg-white" style={{ border: `1.5px solid ${GOLD}` }}>
      <span className="min-w-0">
        <span className="block text-[15px] font-bold" style={{ color: NAVY }}>92問ぜんぶ、採点し放題にする</span>
        <span className="block text-[12.5px] mt-0.5 text-gray-600">使い放題パス {yen(PASS_PRICE)}円・1回払い</span>
      </span>
      {p.showDiscount && <span data-pass-badge className="shrink-0 ml-2 rounded-xl px-2.5 py-1.5 text-center font-bold leading-none" style={{ background: NAVY, color: GOLD_LIGHT, fontFamily: SERIF }}><span className="block text-[21px]">{p.percent}%</span><span className="block text-[11.5px] mt-1">おトク</span></span>}
      <span aria-hidden="true" className="shrink-0 ml-2 text-[20px]" style={{ color: GOLD }}>›</span>
    </button>
  )
}
