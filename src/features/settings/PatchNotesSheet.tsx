import { Sheet } from "../../ui/Sheet";
import { APP_VERSION } from "../../lib/version";
import { PATCH_KIND_LABEL, PATCH_NOTES, type PatchKind } from "./patchNotes";

interface Props {
  onClose: () => void;
}

const CHIP: Record<PatchKind, string> = {
  add: "bg-toss-blueLight text-toss-blue",
  change: "bg-toss-amber/15 text-toss-amber",
  remove: "bg-toss-red/10 text-toss-red",
};

const dateLabel = (d: string) => `${Number(d.slice(5, 7))}월 ${Number(d.slice(8, 10))}일`;
const sameVersion = (v: string) => APP_VERSION.replace(/^v/, "") === v;

/** 📋 업데이트 내역: 버전마다 추가 · 변경 · 삭제된 것만 짧게 */
export function PatchNotesSheet({ onClose }: Props) {
  return (
    <Sheet title="📋 업데이트 내역" subtitle="버전마다 바뀐 점이에요" onClose={onClose}>
      <div className="patch-notes space-y-3">
        {PATCH_NOTES.map((n) => (
          <section key={n.version} data-version={n.version} className="p-4 rounded-2xl bg-toss-bg">
            <div className="flex items-baseline gap-2 mb-2">
              <span className="text-sm font-bold text-toss-text num">v{n.version}</span>
              {sameVersion(n.version) && <span className="px-1.5 py-0.5 rounded-md bg-toss-blue text-white text-[10px] font-bold">지금 버전</span>}
              <span className="ml-auto text-xs text-toss-muted">{dateLabel(n.date)}</span>
            </div>
            {n.title && <p className="text-sm font-bold text-toss-text mb-2">{n.title}</p>}
            <ul className="space-y-1.5">
              {n.items.map((it, i) => (
                <li key={i} className="flex items-start gap-2">
                  <span className={`shrink-0 mt-px px-1.5 py-0.5 rounded-md text-[11px] font-bold ${CHIP[it.kind]}`}>{PATCH_KIND_LABEL[it.kind]}</span>
                  <span className="text-sm text-toss-text leading-snug">{it.text}</span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </Sheet>
  );
}
