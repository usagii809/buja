// 🪟 겹친 창: 평소엔 맨 앞 창 하나만 그리고, 왼쪽 끝에서 미는 동안만 바로 앞 창을 뒤에 같이 그려요 (v3.2.138)
import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";

interface SheetLayer {
  /** 뒤에 미리 그려둔 창인지 (아직 맨 앞이 아니에요) */
  peek: boolean;
  /** 밀기 시작 · 끝: 앞 창을 뒤에 그려요. 앞 창이 있으면 true */
  reveal: (on: boolean) => boolean;
  /** 앞 창으로 돌아온 거면 보던 자리, 새로 연 창이면 0 */
  scrollFrom: () => number;
  saveScroll: (y: number) => void;
  /** 앱 화면에서 처음 연 창인지 (창에서 창으로 갈 땐 어두운 배경이 깜빡이지 않게) */
  fresh: () => boolean;
}
export const SheetLayerContext = createContext<SheetLayer | null>(null);

/** 뒤에 미리 그려진 창이면 true: 서버에서 불러오기 · 저장은 맨 앞이 된 뒤에 해요 (밀다 말면 읽기만 늘어서) */
export const useSheetPeek = () => !!useContext(SheetLayerContext)?.peek;

/**
 * @param depth 맨 앞 창이 몇 번째인지 (1부터). 이 번호가 key라서, 밀어서 돌아온 창은 다시 열리지 않고 그대로 이어져요
 * @param open  닫히는 중이면 false
 * @param under 바로 앞 창 그리기 (없으면 앱 화면이 뒤에 보여요)
 */
export function SheetLayers({ depth, open, top, under }: { depth: number; open: boolean; top: ReactNode; under?: () => ReactNode }) {
  const [peek, setPeek] = useState(false);
  const scrolls = useRef(new Map<number, number>());
  const lastDepth = useRef(0);
  // 안에 있는 창의 useLayoutEffect가 먼저 돌아서, 그때 lastDepth는 바로 전 깊이예요
  useLayoutEffect(() => { lastDepth.current = open ? depth : 0; }, [open, depth]);
  // 미는 도중에 다른 방법(휴대폰 '뒤로' 등)으로 창이 바뀌면 미리 그려둔 창은 치워요
  useEffect(() => setPeek(false), [open, depth]);
  const hasUnder = !!under;
  return (
    <>
      {peek && under && <Layer key={depth - 1} at={depth - 1} peek hasUnder={false} setPeek={setPeek} scrolls={scrolls} lastDepth={lastDepth}>{under()}</Layer>}
      {depth > 0 && <Layer key={depth} at={depth} hasUnder={hasUnder} setPeek={setPeek} scrolls={scrolls} lastDepth={lastDepth}>{top}</Layer>}
    </>
  );
}

function Layer({ at, peek = false, hasUnder, setPeek, scrolls, lastDepth, children }: {
  at: number; peek?: boolean; hasUnder: boolean; setPeek: (on: boolean) => void;
  scrolls: React.RefObject<Map<number, number>>; lastDepth: React.RefObject<number>; children: ReactNode;
}) {
  // 창 안에 또 겹친 창(카테고리 관리)이면 바깥 것도 같이 봐요
  const outer = useContext(SheetLayerContext);
  const value = useMemo<SheetLayer>(() => ({
    peek: peek || !!outer?.peek,
    reveal: (on) => {
      if (!hasUnder) return outer?.reveal(on) ?? false;
      setPeek(on);
      return true;
    },
    scrollFrom: () => ((lastDepth.current ?? 0) > at ? scrolls.current?.get(at) ?? 0 : 0),
    saveScroll: (y) => { scrolls.current?.set(at, y); },
    fresh: () => !lastDepth.current
  }), [at, peek, hasUnder, outer, setPeek, scrolls, lastDepth]);
  return <SheetLayerContext.Provider value={value}>{children}</SheetLayerContext.Provider>;
}
