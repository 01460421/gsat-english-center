/** 還沒檢查完、這一版沒有發布的能力（建置時決定）：以前學過的不算到期，今天的複習拿不到題目。 */
let held: ReadonlySet<string> | null = null;
export function isHeld(id: string): boolean {
  try {
    held ??= new Set((import.meta.env.VITE_FOUNDATION_HELD ?? '').split(','));
  } catch {
    held = new Set();
  }
  return held.has(id);
}
/** 有沒有發布的短課（建置時決定；草稿預覽也算）。單元複習不看這個，永遠打得開。用 Node 直接載入的檢查沒有 import.meta.env。 */
export function foundationReady(): boolean {
  try {
    return import.meta.env.VITE_FOUNDATION_READY === '1';
  } catch {
    return false;
  }
}
