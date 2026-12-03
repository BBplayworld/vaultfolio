"use client";

/**
 * 바텀 시트 그랩 핸들 — FAB 시트·새 소식 시트와 같은 모양·동작(위 40px 끌기 영역, 80px 넘게 내리면 닫기).
 * `SheetContent` 첫 자식으로 둔다(absolute, 시트 상단). 5.198 #410 웰컴 '내 자산 등록' 시트에서 처음 공용으로 뺐다
 * — 기존 두 시트의 같은 코드는 이번 범위 밖이라 그대로 두고, 다음 정리 때 이 컴포넌트로 바꾼다.
 */
export function SheetGrabHandle({ onClose }: { onClose: () => void }) {
  return (
    <div
      className="absolute top-0 left-0 right-0 h-10 flex items-center justify-center cursor-grab touch-none z-50"
      onPointerDown={(e) => {
        const startY = e.clientY;
        const target = e.currentTarget;
        const sheet = target.closest('[data-slot="sheet-content"]') as HTMLElement | null;
        if (!sheet) return;
        target.setPointerCapture(e.pointerId);
        const onMove = (ev: PointerEvent) => {
          sheet.style.transform = `translateY(${Math.max(0, ev.clientY - startY)}px)`;
          sheet.style.transition = "none";
        };
        const onUp = (ev: PointerEvent) => {
          const dy = Math.max(0, ev.clientY - startY);
          sheet.style.transition = "";
          sheet.style.transform = "";
          target.removeEventListener("pointermove", onMove);
          target.removeEventListener("pointerup", onUp);
          target.removeEventListener("pointercancel", onUp);
          if (dy > 80) onClose();
        };
        target.addEventListener("pointermove", onMove);
        target.addEventListener("pointerup", onUp);
        target.addEventListener("pointercancel", onUp);
      }}
      aria-hidden="true"
    >
      <div className="w-10 h-1.5 rounded-full bg-muted-foreground/30" />
    </div>
  );
}
