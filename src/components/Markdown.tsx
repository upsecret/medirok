// 매거진 본문 등 마크다운 → React 엘리먼트 렌더 (서버 컴포넌트)
// react-markdown + remark-gfm(표·인라인 강조·리스트·링크). raw HTML 비허용(기본값) → XSS 안전.
// 각 요소를 사이트 디자인 토큰에 매핑해 톤 유지(테이블은 PriceTable과 동일 스타일).
//
// 본문 이미지(2026-12-22): `![alt](media:<파일 이름> "caption")`만 그린다. 페이지가
// getBodyMedia()로 푼 media 맵을 넘기면 <figure> + next/image + <figcaption>으로 그린다.
// 풀리지 않는 참조·외부 http 이미지·일반 경로는 그리지 않고 서버 로그로 경고한다
// (핫링크 금지 — 네이버 pstatic은 Referer 차단으로 깨지고, 원본 사이트에 트래픽을 떠넘긴다).

import Image from "next/image";
import ReactMarkdown, {
  defaultUrlTransform,
  type Components,
  type UrlTransform,
} from "react-markdown";
import remarkGfm from "remark-gfm";
import type { Element, ElementContent } from "hast";
import { BODY_MEDIA_SCHEME, mediaRefFilename } from "@/lib/body-media-refs";
import type { BodyMediaMap } from "@/lib/body-media";
import type { BodyImage } from "@/types";

// 자사 호스트 — 본문에 절대 URL로 쓰인 내부 링크가 nofollow 처리되지 않도록 판별한다.
// (기존 매거진 본문은 https://www.medirok.com/... 절대 URL을 쓰고 있고,
//  canonical은 apex를 쓰므로 두 호스트 모두 내부로 본다.)
const INTERNAL_HOSTS = new Set(["medirok.com", "www.medirok.com"]);

/** 절대 URL이면 내부/외부를 호스트로 판정하고, 내부면 경로만 남겨 정규화한다. */
function resolveHref(href?: string): { href?: string; external: boolean } {
  if (typeof href !== "string" || !/^https?:\/\//i.test(href)) {
    return { href, external: false };
  }
  try {
    const url = new URL(href);
    if (INTERNAL_HOSTS.has(url.hostname.toLowerCase())) {
      return { href: `${url.pathname}${url.search}${url.hash}`, external: false };
    }
  } catch {
    // 파싱 불가한 URL은 외부로 취급(보수적)
  }
  return { href, external: true };
}

// 본문 폭 — container-content(840px) 좌우 패딩 20px을 뺀 값
const CONTENT_WIDTH = 800;
// 세로로 긴 그림이 한 화면을 다 덮지 않도록 표시 높이 상한을 둔다(폭을 비율대로 줄인다)
const MAX_FIGURE_HEIGHT = 640;

/** 본문 이미지 한 장 — 원본 비율 그대로, width·height로 자리를 먼저 잡아 레이아웃 시프트가 없다 */
function BodyFigure({
  image,
  alt,
  caption,
}: {
  image: BodyImage;
  alt: string;
  caption?: string;
}) {
  const maxWidth = Math.min(
    CONTENT_WIDTH,
    Math.round((MAX_FIGURE_HEIGHT * image.width) / image.height),
  );
  return (
    <figure className="mx-auto my-8" style={{ maxWidth }}>
      <Image
        src={image.url}
        alt={alt}
        width={image.width}
        height={image.height}
        sizes={`(max-width: ${maxWidth + 40}px) 100vw, ${maxWidth}px`}
        // 백필 전 문서처럼 blurDataURL이 없으면 "blur"가 에러를 던진다 — Thumbnail과 같은 가드
        placeholder={image.blurDataURL ? "blur" : "empty"}
        blurDataURL={image.blurDataURL}
        className="h-auto w-full rounded-lg bg-[var(--color-surface-bg3)]"
      />
      {caption && (
        <figcaption className="mt-3 text-[15px] leading-relaxed text-[var(--color-text-muted)]">
          {caption}
        </figcaption>
      )}
    </figure>
  );
}

// 기본 urlTransform은 안전한 프로토콜(http·https·mailto…)이 아니면 주소를 비운다.
// 이미지 src의 `media:`만 살려 두고 나머지는 기본 규칙을 그대로 따른다.
const urlTransform: UrlTransform = (url, key) =>
  key === "src" && url.startsWith(BODY_MEDIA_SCHEME) ? url : defaultUrlTransform(url);

const isImg = (n: ElementContent): boolean => n.type === "element" && n.tagName === "img";
const isBlankText = (n: ElementContent): boolean => n.type === "text" && !n.value.trim();

/**
 * 이미지 렌더러와 문단 렌더러는 media 맵을 알아야 해서 렌더마다 만든다.
 *
 * 문단(p): 이미지만 든 문단은 <p>로 감싸지 않는다 — <figure>는 <p> 안에 들어갈 수 없어
 * 브라우저가 <p>를 강제로 닫고(빈 <p>가 남는다) React 하이드레이션도 어긋난다.
 * 글과 이미지가 한 문단에 섞인 경우(자리 규칙 위반 — 시드 검사가 막는다)도 <div>로 바꿔
 * 잘못된 HTML은 만들지 않는다.
 */
function mediaComponents(media: BodyMediaMap | undefined): Components {
  return {
    p: ({ node, children }) => {
      const kids = (node as Element | undefined)?.children ?? [];
      if (!kids.some(isImg)) {
        return <p className="my-4 text-[17px] leading-[1.85]">{children}</p>;
      }
      if (kids.every((k) => isImg(k) || isBlankText(k))) return <>{children}</>;
      return <div className="my-4 text-[17px] leading-[1.85]">{children}</div>;
    },
    img: ({ src, alt, title }) => {
      const raw = typeof src === "string" ? src : "";
      const name = mediaRefFilename(raw);
      if (!name) {
        console.warn(
          `[본문 이미지] media: 참조가 아닌 이미지는 그리지 않습니다(핫링크 금지) — ${raw || "(빈 주소)"}`,
        );
        return null;
      }
      const image = media?.get(name);
      if (!image) {
        // 페이지가 맵을 넘긴 경우의 "못 찾음"은 getBodyMedia가 글 위치와 함께 이미 경고했다
        if (!media) console.warn(`[본문 이미지] media 맵 없이 렌더해 그리지 않습니다 — ${name}`);
        return null;
      }
      return (
        <BodyFigure
          image={image}
          alt={(alt ?? "").trim() || image.alt}
          caption={title?.trim() || undefined}
        />
      );
    },
  };
}

const components: Components = {
  h2: ({ children }) => (
    <h2 className="mb-4 mt-10 text-2xl font-semibold md:text-3xl">{children}</h2>
  ),
  h3: ({ children }) => (
    <h3 className="mb-3 mt-8 text-xl font-semibold md:text-2xl">{children}</h3>
  ),
  h4: ({ children }) => (
    <h4 className="mb-3 mt-7 text-lg font-semibold">{children}</h4>
  ),
  strong: ({ children }) => <strong className="font-medium">{children}</strong>,
  em: ({ children }) => <em className="italic">{children}</em>,
  ul: ({ children }) => (
    <ul className="my-4 list-disc space-y-2 pl-6 text-[17px] leading-[1.8]">
      {children}
    </ul>
  ),
  ol: ({ children }) => (
    <ol className="my-4 list-decimal space-y-2 pl-6 text-[17px] leading-[1.8]">
      {children}
    </ol>
  ),
  li: ({ children }) => <li className="leading-relaxed">{children}</li>,
  a: ({ href, children }) => {
    const { href: resolved, external } = resolveHref(href);
    return (
      <a
        href={resolved}
        className="text-[var(--color-accent-700)] underline underline-offset-2 hover:opacity-80"
        {...(external ? { target: "_blank", rel: "noopener nofollow" } : {})}
      >
        {children}
      </a>
    );
  },
  blockquote: ({ children }) => (
    <blockquote className="border-l-2 border-[var(--color-surface-border)] pl-4 my-4 text-[var(--color-text-secondary)]">
      {children}
    </blockquote>
  ),
  hr: () => <hr className="my-6 border-[var(--color-surface-border)]" />,
  // 표 — PriceTable과 동일 톤. 모바일 가로 스크롤 래퍼.
  table: ({ children }) => (
    <div className="my-5 overflow-x-auto rounded-md border border-[var(--color-surface-border)]">
      <table className="w-full text-sm">{children}</table>
    </div>
  ),
  thead: ({ children }) => (
    <thead className="bg-[var(--color-surface-bg)]">{children}</thead>
  ),
  th: ({ children }) => (
    <th className="text-left px-4 py-3 font-medium text-[var(--color-text-secondary)] border-b border-[var(--color-surface-border)]">
      {children}
    </th>
  ),
  td: ({ children }) => (
    <td className="px-4 py-3 align-top border-b border-[var(--color-surface-divider)] text-[var(--color-text-primary)]">
      {children}
    </td>
  ),
  code: ({ className, children }) => {
    const isBlock =
      typeof className === "string" && className.includes("language-");
    if (isBlock) return <code className={className}>{children}</code>;
    return (
      <code className="rounded bg-[var(--color-surface-bg)] px-1.5 py-0.5 text-[0.85em] font-mono">
        {children}
      </code>
    );
  },
  pre: ({ children }) => (
    <pre className="my-4 overflow-x-auto rounded-md bg-[var(--color-surface-bg)] p-3 text-sm">
      {children}
    </pre>
  ),
};

export function Markdown({
  source,
  media,
}: {
  source: string;
  /** 본문 이미지 맵 — getBodyMedia(source, …)의 결과. 없으면 본문 이미지를 그리지 않는다 */
  media?: BodyMediaMap;
}) {
  return (
    <div className="max-w-none text-[var(--color-text-primary)]">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{ ...components, ...mediaComponents(media) }}
        urlTransform={urlTransform}
      >
        {source}
      </ReactMarkdown>
    </div>
  );
}
