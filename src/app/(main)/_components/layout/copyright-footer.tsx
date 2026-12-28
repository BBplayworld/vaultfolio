import { APP_CONFIG } from "@/config/app";
import { kstTodayString } from "@/lib/asset/import-inherit";

export function CopyrightFooter() {
  // 5.276: 기기 시간대와 무관하게 KST 기준 연도(12/31~1/1 경계에서 © 연도가 하루 어긋나지 않게)
  const year = kstTodayString().slice(0, 4);

  return (
    <footer className="mt-4 py-4 border-t border-border dark:border-border/50 text-center">
      <p className="text-sm text-muted-foreground break-keep text-pretty">
        © {year} {APP_CONFIG.name}. All rights reserved.
      </p>
      <p className="text-xs md:text-sm text-muted-foreground dark:text-muted-foreground/60 mt-1 break-keep text-pretty">
        본 서비스는 개인 자산 관리 목적으로 제공되며, 투자 조언을 포함하지 않습니다.
      </p>
    </footer>
  );
}
