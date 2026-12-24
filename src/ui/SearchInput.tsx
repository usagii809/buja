import { useRef, type InputHTMLAttributes } from "react";

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange"> & {
  value: string;
  onChange: (value: string) => void;
};

/** 🔎 검색창: 글자가 있으면 오른쪽에 ✕ → 검색어만 지우고 입력은 그대로 이어서 */
export function SearchInput({ value, onChange, className = "", ...rest }: Props) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <div className="relative">
      <input {...rest} ref={ref} value={value} onChange={(e) => onChange(e.target.value)}
        className={`w-full bg-toss-bg text-toss-text text-base rounded-xl pl-3.5 ${value ? "pr-11" : "pr-3.5"} outline-none focus:ring-2 focus:ring-toss-blue ${className}`} />
      {value && (
        <button type="button" aria-label="검색어 지우기"
          // 누를 때 입력 칸의 포커스를 뺏지 않아야 아이폰 키보드가 안 내려가요
          onPointerDown={(e) => e.preventDefault()} onMouseDown={(e) => e.preventDefault()}
          onClick={() => { onChange(""); ref.current?.focus(); }}
          className="search-clear absolute right-0 inset-y-0 w-11 flex items-center justify-center text-toss-sub">
          <span className="w-5 h-5 rounded-full bg-toss-border flex items-center justify-center">
            <svg className="w-3 h-3" fill="none" stroke="currentColor" strokeWidth="3.2" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" d="M6 6l12 12M18 6L6 18" /></svg>
          </span>
        </button>
      )}
    </div>
  );
}
