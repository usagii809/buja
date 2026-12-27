// 🎨 색 고르기: 자주 쓰는 색 동그라미 · 색 원(돌려서 색, 가운데로 갈수록 연하게) · 밝기 · #코드 / RGB 입력 (12/15 태형)
import { useEffect, useRef, useState } from "react";
import { inputClass } from "./controls";
import { useReveal } from "./reveal";

export const SWATCHES = [
  "#F04452", "#FF6B6B", "#F97316", "#FF9F00", "#FFB331", "#FACC15", "#A3E635", "#22C55E",
  "#00B386", "#14B8A6", "#06B6D4", "#0EA5E9", "#3182F6", "#6366F1", "#8B5CF6", "#A855F7",
  "#D946EF", "#EC4899", "#F43F5E", "#B45309", "#78716C", "#64748B", "#334155", "#111827"
];

// ── 색 계산 ──
type RGB = [number, number, number];
const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));
export const toHex = ([r, g, b]: RGB) => `#${[r, g, b].map((v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, "0")).join("")}`.toUpperCase();
export function hexToRgb(hex: string): RGB | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim()) || /^#?([0-9a-f]{3})$/i.exec(hex.trim());
  if (!m) return null;
  const h = m[1].length === 3 ? m[1].split("").map((c) => c + c).join("") : m[1];
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
/** "#3182F6" · "3182f6" · "#38f" · "rgb(49, 130, 246)" · "49,130,246" · "49 130 246" → #RRGGBB (아니면 null) */
export function parseColor(input: string): string | null {
  const t = input.trim();
  const hex = hexToRgb(t);
  if (hex && /^#|^[0-9a-f]{6}$/i.test(t)) return toHex(hex);
  const nums = t.replace(/^rgba?\s*\(|\)\s*$/gi, "").split(/[\s,]+/).filter(Boolean);
  if (nums.length === 3 && nums.every((n) => /^\d{1,3}$/.test(n) && Number(n) <= 255)) return toHex(nums.map(Number) as RGB);
  return null;
}
export function hsvToRgb(h: number, s: number, v: number): RGB {
  const f = (n: number) => { const k = (n + h / 60) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); };
  return [f(5) * 255, f(3) * 255, f(1) * 255];
}
export function rgbToHsv([r, g, b]: RGB): [number, number, number] {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), d = max - Math.min(r, g, b);
  let h = 0;
  if (d) h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [(h * 60 + 360) % 360, max ? d / max : 0, max];
}

/**
 * @param value 지금 색 (#RRGGBB)
 * @param isDefault 직접 고른 색이 없어서 기본 색을 보여주는 중인지
 * @param onReset '기본 색으로'
 */
export function ColorPicker({ value, isDefault, onChange, onReset }: { value: string; isDefault?: boolean; onChange: (hex: string) => void; onReset?: () => void }) {
  const [hsv, setHsv] = useState(() => rgbToHsv(hexToRgb(value) || [49, 130, 246]));
  const [hexText, setHexText] = useState(value);
  const [rgbText, setRgbText] = useState("");
  const [bad, setBad] = useState<"hex" | "rgb" | null>(null);
  const [badLine, revealBad] = useReveal<HTMLParagraphElement>();
  const wheel = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const last = useRef(value);

  // 밖에서 색이 바뀌면(동그라미 · 기본 색으로) 원 · 입력칸도 따라가요
  useEffect(() => {
    const rgb = hexToRgb(value);
    if (!rgb) return;
    if (value.toUpperCase() !== last.current.toUpperCase()) setHsv(rgbToHsv(rgb));
    last.current = value;
    setHexText(value.toUpperCase());
    setRgbText(rgb.join(", "));
    setBad(null);
  }, [value]);

  const emit = (next: [number, number, number]) => {
    setHsv(next);
    const hex = toHex(hsvToRgb(next[0], next[1], next[2]));
    last.current = hex;
    onChange(hex);
  };
  const pick = (e: React.PointerEvent) => {
    const el = wheel.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
    const h = (Math.atan2(dx, -dy) * 180 / Math.PI + 360) % 360;
    const sat = clamp(Math.hypot(dx, dy) / (r.width / 2), 0, 1);
    emit([h, sat, hsv[2] || 1]);
  };
  const applyText = (kind: "hex" | "rgb", text: string, from: HTMLElement | null = null) => {
    const hex = parseColor(kind === "hex" && !text.trim().startsWith("#") && /^[0-9a-f]{3,6}$/i.test(text.trim()) ? `#${text.trim()}` : text);
    if (!hex) { setBad(kind); revealBad(from); return; }
    setBad(null);
    setHsv(rgbToHsv(hexToRgb(hex)!));
    last.current = hex;
    onChange(hex);
  };

  const [h, sat, v] = hsv;
  const markerAngle = (h - 90) * Math.PI / 180;
  const full = toHex(hsvToRgb(h, sat, 1));
  return (
    <div className="color-picker space-y-3">
      {/* 자주 쓰는 색 */}
      <div className="grid grid-cols-8 gap-2">
        {SWATCHES.map((c) => (
          <button key={c} type="button" aria-label={`색 ${c}`} onClick={() => onChange(c)}
            className={`color-swatch aspect-square rounded-full transition active:scale-90 ${!isDefault && value.toUpperCase() === c ? "ring-2 ring-offset-2 ring-toss-text ring-offset-[rgb(var(--toss-card))]" : ""}`}
            style={{ background: c }} />
        ))}
      </div>

      <div className="flex items-center gap-4">
        {/* 색 원: 둘레를 따라 색, 가운데로 갈수록 연하게 · 눌러서 끌어요 */}
        <div ref={wheel} role="slider" aria-label="색 원" aria-valuenow={Math.round(h)} aria-valuemin={0} aria-valuemax={360}
          className="color-wheel relative w-36 h-36 shrink-0 rounded-full touch-none select-none cursor-crosshair"
          style={{ background: "radial-gradient(circle closest-side, #fff, rgba(255,255,255,0)), conic-gradient(red, yellow, lime, cyan, blue, magenta, red)" }}
          onPointerDown={(e) => { dragging.current = true; (e.target as HTMLElement).setPointerCapture?.(e.pointerId); pick(e); }}
          onPointerMove={(e) => { if (dragging.current) pick(e); }}
          onPointerUp={() => { dragging.current = false; }} onPointerCancel={() => { dragging.current = false; }}>
          {/* 밝기를 낮추면 원도 어두워져요 */}
          <div className="absolute inset-0 rounded-full pointer-events-none" style={{ background: "#000", opacity: 1 - v }} />
          <span className="absolute w-5 h-5 -ml-2.5 -mt-2.5 rounded-full border-2 border-white shadow-md pointer-events-none"
            style={{ left: `${50 + Math.cos(markerAngle) * sat * 50}%`, top: `${50 + Math.sin(markerAngle) * sat * 50}%`, background: value }} />
        </div>
        <div className="flex-1 min-w-0 space-y-2.5">
          <div className="flex items-center gap-2">
            <span className="color-preview w-9 h-9 rounded-full shrink-0 border border-toss-border" style={{ background: value }} />
            <span className="text-xs text-toss-sub leading-snug">{isDefault ? "기본 색이에요" : "고른 색"}</span>
          </div>
          <label className="block">
            <span className="block text-[11px] text-toss-sub mb-1">밝기</span>
            <input type="range" min={10} max={100} value={Math.round(v * 100)} aria-label="밝기"
              onChange={(e) => emit([h, sat, Number(e.target.value) / 100])}
              className="color-bright w-full h-2 rounded-full appearance-none cursor-pointer"
              style={{ background: `linear-gradient(to right, #1a1a1a, ${full})` }} />
          </label>
          {onReset && !isDefault && (
            <button type="button" onClick={onReset} className="color-reset text-xs font-bold text-toss-sub bg-toss-bg px-2.5 py-1.5 rounded-lg">기본 색으로</button>
          )}
        </div>
      </div>

      {/* 코드로 넣기 */}
      <div className="grid grid-cols-2 gap-2">
        <label className="block min-w-0">
          <span className="block text-[11px] text-toss-sub mb-1"># 코드</span>
          <input id="colorHex" value={hexText} maxLength={7} autoComplete="off" autoCapitalize="characters" spellCheck={false} placeholder="#3182F6"
            onChange={(e) => { setHexText(e.target.value); if (/^#?[0-9a-f]{6}$/i.test(e.target.value.trim())) applyText("hex", e.target.value); }}
            onBlur={(e) => applyText("hex", e.target.value, e.target)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); applyText("hex", e.currentTarget.value, e.currentTarget); } }}
            className={`${inputClass} !py-2 num text-sm ${bad === "hex" ? "ring-2 ring-toss-red" : ""}`} />
        </label>
        <label className="block min-w-0">
          <span className="block text-[11px] text-toss-sub mb-1">RGB</span>
          <input id="colorRgb" value={rgbText} autoComplete="off" inputMode="text" spellCheck={false} placeholder="49, 130, 246"
            onChange={(e) => setRgbText(e.target.value)}
            onBlur={(e) => applyText("rgb", e.target.value, e.target)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); applyText("rgb", e.currentTarget.value, e.currentTarget); } }}
            className={`${inputClass} !py-2 num text-sm ${bad === "rgb" ? "ring-2 ring-toss-red" : ""}`} />
        </label>
      </div>
      {bad && <p ref={badLine} className="text-xs text-toss-red">{bad === "hex" ? "#과 숫자·영문 6자리로 적어주세요 (예: #3182F6)" : "0~255 숫자 세 개로 적어주세요 (예: 49, 130, 246)"}</p>}
    </div>
  );
}
