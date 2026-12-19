import type { BlogSourcePost } from "@/types";
import { blogSourceLabel } from "@/lib/blog-source";


/**
 * 병원명 뒤 주격 조사(이/가). 끝 글자에 받침이 있으면 "이", 없으면 "가".
 * 예전에는 "이"로 고정해 "진성형외과이 직접 작성해…"로 렌더됐다(2026-12-19).
 * 한글이 아닌 글자로 끝나면(영문·숫자) "이(가)" 대신 받침 없는 쪽으로 본다 — 병원명은 한글로 끝난다.
 */
function subjectParticle(name: string): string {
  const last = name.trim().slice(-1);
  const code = last.charCodeAt(0) - 0xac00;
  if (code < 0 || code > 11171) return "가";
  return code % 28 === 0 ? "가" : "이";
}

interface BlogSourceAttributionProps {
  hospitalName: string;
  sourceBlogName: string;
  sourceBlogUrl: string;
  sourcePosts: BlogSourcePost[];
}

/**
 * 원출처 고지 — 모든 블로그 상세 하단에 노출한다.
 *
 * 병원 원문(네이버 블로그 또는 병원 웹사이트)은 그대로 두고 메디록은 재구성본만 싣는다는 관계를 사람과 크롤러 양쪽에
 * 밝히는 자리다. 구조화 선언은 blogPostingSchema의 isBasedOn/citation이 담당하고
 * 여기서는 사람이 읽는 형태로 같은 사실을 반복한다.
 *
 * 외부 링크이므로 rel="noopener nofollow" target="_blank"를 직접 부여한다
 * (Markdown 경유가 아니라 자동 처리가 걸리지 않는다).
 */
export function BlogSourceAttribution({
  hospitalName,
  sourceBlogName,
  sourceBlogUrl,
  sourcePosts,
}: BlogSourceAttributionProps) {
  const source = blogSourceLabel(sourceBlogUrl);
  // 원출처가 두 채널에 걸치면(예: 네이버 블로그 + 공식 웹사이트, 2026-12-19 강남셀리팅의원) 채널별 편수를 나눠 적는다.
  const kinds = sourcePosts.map((p) => blogSourceLabel(p.url));
  const primaryCount = kinds.filter((k) => k.kind === source.kind).length;
  const otherCount = sourcePosts.length - primaryCount;
  const other = kinds.find((k) => k.kind !== source.kind);
  return (
    <section
      aria-label="원문 출처"
      className="my-8 pt-6 border-t border-[var(--color-surface-border)]"
    >
      <p className="editorial text-[10px] tracking-[0.1em] uppercase text-[var(--color-accent-600)] mb-2">
        SOURCE · 원문 출처
      </p>
      <div className="bg-[var(--color-surface-bg)] border border-[var(--color-surface-border)] rounded-md p-4">
        <p className="text-sm leading-relaxed text-[var(--color-text-secondary)]">
          이 글은 <span className="font-medium">{hospitalName}</span>{subjectParticle(hospitalName)} 직접 작성해
          공개한{" "}
          <a
            href={sourceBlogUrl}
            target="_blank"
            rel="noopener nofollow"
            className="text-[var(--color-accent-600)] underline underline-offset-2"
          >
            {sourceBlogName}
          </a>
          의 {source.item} {primaryCount}편
          {otherCount > 0 && other ? `과 공식 ${other.channel} ${other.item} ${otherCount}편` : ""}을 메디록이
          주제별로 재구성한 것입니다.
          {otherCount > 0 ? " 원문은 아래 각 링크에서 그대로 확인하실 수 있습니다." : ` 원문은 ${source.channel}에서 그대로 확인하실 수 있습니다.`}
        </p>

        <ul className="mt-4 space-y-2">
          {sourcePosts.map((p) => (
            <li key={p.url} className="text-xs leading-relaxed">
              <a
                href={p.url}
                target="_blank"
                rel="noopener nofollow"
                className="text-[var(--color-text-primary)] hover:text-[var(--color-accent-600)] underline underline-offset-2"
              >
                {p.title}
              </a>
              <span className="text-[var(--color-text-muted)]"> · {p.postedAt}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
