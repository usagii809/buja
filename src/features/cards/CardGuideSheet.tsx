// 💳 혜택 조건 전체 (카드 창 › 혜택 조건 전체): 실적 구간별 한도 · 영역마다 자세한 조건 · 실적 제외 · 확인 안 된 것 (2027-01-02 태형)
import type { ReactNode } from "react";
import { formatShort } from "../../lib/format";
import { Sheet } from "../../ui/Sheet";
import type { CardView } from "./benefits";
import { man } from "./cardUi";
import { limitOf, limitSum, rewardOf, RULES_CHECKED } from "./rules";
import { AreaList, AskBox, SpecTable } from "./SpecTable";

const Part = ({ name, title, children }: { name: string; title: string; children: ReactNode }) => (
  <section className={name}><h4 className="text-base font-bold text-toss-text">{title}</h4><div className="mt-2">{children}</div></section>
);
const box = "p-4 rounded-2xl bg-toss-bg";

export function CardGuideSheet({ v, onClose }: { v: CardView; onClose: () => void }) {
  const r = v.rules!;
  const tiers = r.tiers.filter((x) => limitSum(r, x) > 0), now = tiers.reduce((a, x) => ((v.reached ?? -1) >= x ? x : a), -1);
  // 만원 단위라야 구간 다섯 개가 390px에 다 들어가요
  const cell = (n: number) => (n ? String(n / 10_000) : "–");
  const rows: [string, number[]][] = [
    ...r.limits.map((g): [string, number[]] => [g.short, tiers.map((x) => limitOf(g, x))]),
    ...(r.reward ? [[r.reward.label, tiers.map((x) => rewardOf(r, x))] as [string, number[]]] : [])
  ];
  return (
    <Sheet title="혜택 조건 전체" subtitle={r.name} onClose={onClose}>
      <div className="card-guide space-y-6">
        {tiers.length > 1 && (
          <Part name="guide-tiers" title="지난달 실적별 한 달 한도">
            <div className="rounded-2xl bg-toss-bg overflow-x-auto">
              <table className="w-full text-right text-xs num">
                <thead><tr className="text-toss-sub"><th className="sticky left-0 bg-toss-bg pl-4 pr-2 py-3 text-left font-medium">만원</th>{tiers.map((x) => <th key={x} className={`px-2 py-3 font-bold last:pr-4 ${x === now ? "text-toss-blue" : ""}`}>{man(x)}~</th>)}</tr></thead>
                <tbody>
                  {rows.map(([name, ns]) => <tr key={name} className="border-t border-toss-border"><th className="sticky left-0 bg-toss-bg pl-4 pr-2 py-2.5 text-left font-medium text-toss-sub whitespace-nowrap">{name}</th>{ns.map((n, i) => <td key={tiers[i]} className={`px-2 py-2.5 last:pr-4 ${tiers[i] === now ? "font-bold text-toss-blue" : "text-toss-text"}`}>{cell(n)}</td>)}</tr>)}
                  <tr className="border-t border-toss-border"><th className="sticky left-0 bg-toss-bg pl-4 pr-2 py-3 text-left font-bold text-toss-text">합계</th>{tiers.map((x) => <td key={x} className={`px-2 py-3 font-bold last:pr-4 ${x === now ? "text-toss-blue" : "text-toss-text"}`}>{cell(limitSum(r, x))}</td>)}</tr>
                </tbody>
              </table>
            </div>
            {v.reached !== null && <p className="mt-2 px-1 text-xs text-toss-sub num">{Number(v.ym.slice(5))}월 적용: {now > 0 ? `${formatShort(now)} 구간${v.fresh ? " (새 카드)" : ""}` : "없음"}</p>}
          </Part>
        )}
        {r.limits.map((g) => (
          <Part key={g.key} name="guide-group" title={`${g.icon} ${g.label}`}>
            <AreaList areas={g.areas} double={g.double} asks={r.asks} v={v} />
          </Part>
        ))}
        {r.reward && <Part name="guide-reward" title={`${r.reward.icon} ${r.reward.label}`}><div className={box}><SpecTable rows={r.reward.spec} /></div></Part>}
        {r.gift && <Part name="guide-gift" title={`${r.gift.icon} 호텔 ${r.gift.label}`}><div className={box}><SpecTable rows={r.gift.spec} /></div></Part>}
        {r.perks.map((p) => <Part key={p.key} name="guide-perk" title={`${p.icon} ${p.label}`}><div className={box}><SpecTable rows={p.spec} unsure={p.unsure} /></div></Part>)}
        {r.guide.map((g) => <Part key={g.title} name="guide-common" title={g.title}><div className={box}><SpecTable rows={g.rows} /></div></Part>)}
        {r.asks.length > 0 && <Part name="guide-asks" title="내 카드 설정"><div className="space-y-2">{r.asks.map((a) => <AskBox key={a.key} v={v} ask={a} />)}</div></Part>}
        {r.checks.length > 0 && <Part name="guide-checks" title="공식 문서에서 확인 안 됨"><ul className={`${box} space-y-1.5 text-sm text-toss-text leading-relaxed break-keep`}>{r.checks.map((x) => <li key={x}>{x}</li>)}</ul></Part>}
        <div className="px-1 text-xs text-toss-sub space-y-1.5">
          <p className="num">확인일 {RULES_CHECKED.replaceAll("-", ".")}</p>
          {r.sources.map(([name, url]) => <p key={url}><a href={url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">{name} 공식 페이지</a></p>)}
        </div>
      </div>
    </Sheet>
  );
}
