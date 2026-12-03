import { Check } from "lucide-react";

import { SECURITY_FACTS } from "@/config/security-copy";

/** 보안 사실 체크 목록 4줄(5.197 #408) — 웰컴 `자세히 보기` 펼침·앱가이드 보안 영역 공용.
 *  면·테두리 없이 Check(text-primary) + text-sm muted, 아이콘은 h-[1lh]로 첫 줄 중앙 정렬. 바깥 간격·폭은 호출처 className */
export function SecurityFactList({ className = "", testId }: { className?: string; testId?: string }) {
  return (
    // role="list": list-style none에서 Safari가 목록 의미를 잃지 않게
    <ul role="list" data-testid={testId} className={className}>
      {SECURITY_FACTS.map((fact) => (
        <li key={fact} data-testid="security-fact" className="flex gap-2 text-sm text-muted-foreground break-keep text-pretty">
          <span aria-hidden className="flex h-[1lh] shrink-0 items-center">
            <Check className="size-4 text-primary" />
          </span>
          <span>{fact}</span>
        </li>
      ))}
    </ul>
  );
}
