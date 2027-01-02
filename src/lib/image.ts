const MAKE_ERROR = "사진을 처리하지 못했어요";

/** 사진 파일을 열어서 그려요 (아이폰 사진의 방향은 브라우저가 맞춰줘요) */
async function withImage(file: File, draw: (img: HTMLImageElement, ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement) => void, quality: number): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error("사진을 읽지 못했어요"));
      i.src = url;
    });
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error(MAKE_ERROR);
    draw(img, ctx, canvas);
    return canvas.toDataURL("image/jpeg", quality);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** 사진을 가운데 기준 정사각형으로 잘라 작게 줄여요 (프로필용, 약 20KB) */
export const toAvatarDataUrl = (file: File, size = 192): Promise<string> =>
  withImage(file, (img, ctx, canvas) => {
    const s = Math.min(img.naturalWidth, img.naturalHeight);
    canvas.width = size;
    canvas.height = size;
    ctx.drawImage(img, (img.naturalWidth - s) / 2, (img.naturalHeight - s) / 2, s, s, 0, 0, size, size);
  }, 0.85);

/** 영수증용: 비율 그대로, 긴 쪽을 1800까지 줄여요 (작은 글씨가 읽히고 Worker 무료 한도에 여유 있는 크기). 아주 긴 화면 사진은 Claude가 받는 끝까지 */
export const toReceiptDataUrl = (file: File): Promise<string> =>
  withImage(file, (img, ctx, canvas) => {
    const long = Math.max(img.naturalWidth, img.naturalHeight), short = Math.min(img.naturalWidth, img.naturalHeight);
    const k = Math.min(1, (long > short * 2.5 ? 2576 : 1800) / long);
    canvas.width = Math.max(1, Math.round(img.naturalWidth * k));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * k));
    // 투명한 화면 사진이 까맣게 되지 않게
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  }, 0.82);
