// 본문 이미지 참조 `![alt](media:<파일 이름> "caption")` 파서 (2026-12-22 신설).
//
// 서버 렌더(src/lib/body-media.ts)와 시드 검사(scripts/body-images.ts)가 같이 쓴다.
// 그래서 서버 전용 모듈(payload·react)을 import하지 않는 순수 함수만 둔다.
//
// 문법을 이렇게 정한 이유:
//   - 마크다운 이미지 문법 그대로라 원고 도구(플러그인 게이트)가 따로 파서를 둘 필요가 없다.
//   - 주소 자리에 URL이 아니라 `media:<파일 이름>`을 쓴다. 파일은 시드가 Payload media
//     (운영은 Vercel Blob)에 올리고, 렌더할 때 media 문서로 풀어 <figure>로 그린다.
//     외부 이미지 주소(네이버 pstatic 등)는 핫링크라 쓰지 않는다 — 런북 §9-2.
//   - title 자리("…")가 그림 설명(figcaption)이다.

export const BODY_MEDIA_SCHEME = "media:";

/**
 * 파일 이름 규칙 — `<글 slug>-<번호>.jpg` (예 `dod-cheongdam-x-2.jpg`).
 * 커버(썸네일)는 `<slug>.jpg`라 번호가 없다. ASCII 소문자만 쓰는 이유는 썸네일과 같다 —
 * 한글 파일 이름은 `/api/media/file/:filename`이 퍼센트 인코딩을 풀지 못해 404가 난다(런북 §10-7).
 */
export const BODY_IMAGE_FILENAME_RE = /^([a-z0-9]+(?:-[a-z0-9]+)*)-(\d+)\.jpg$/;

export interface BodyMediaRef {
  /** media 문서의 filename */
  filename: string;
  /** 마크다운 alt (그림 내용) */
  alt: string;
  /** 마크다운 title — 화면의 그림 설명(figcaption) */
  caption?: string;
  /** 1부터 세는 줄 번호 (시드 오류 메시지용) */
  line: number;
  /** 원문 그대로의 이미지 문법 */
  raw: string;
}

// ![alt](media:name "caption") — alt 안의 \] 이스케이프, <media:name> 꺾쇠 표기까지 받는다.
const IMAGE_RE =
  /!\[((?:[^\]\\]|\\.)*)\]\(\s*<?media:([^\s>)]+)>?(?:\s+"((?:[^"\\]|\\.)*)")?\s*\)/g;

const unescapeMd = (s: string): string => s.replace(/\\(.)/g, "$1");

/** 본문의 `media:` 이미지 참조를 나온 순서대로 돌려준다(중복 포함). */
export function parseBodyMediaRefs(markdown: string): BodyMediaRef[] {
  const out: BodyMediaRef[] = [];
  if (!markdown || !markdown.includes(BODY_MEDIA_SCHEME)) return out;
  for (const m of markdown.matchAll(IMAGE_RE)) {
    const before = markdown.slice(0, m.index ?? 0);
    out.push({
      filename: safeDecode(m[2]),
      alt: unescapeMd(m[1]).trim(),
      caption: m[3] != null ? unescapeMd(m[3]).trim() || undefined : undefined,
      line: before.split("\n").length,
      raw: m[0],
    });
  }
  return out;
}

/** 본문이 참조하는 media 파일 이름 — 처음 나온 순서, 중복 제거 */
export function bodyMediaFilenames(markdown: string): string[] {
  return [...new Set(parseBodyMediaRefs(markdown).map((r) => r.filename))];
}

/** `media:<이름>` 주소 → 파일 이름. media 참조가 아니면 undefined */
export function mediaRefFilename(src: string | undefined): string | undefined {
  if (typeof src !== "string" || !src.startsWith(BODY_MEDIA_SCHEME)) return undefined;
  const name = safeDecode(src.slice(BODY_MEDIA_SCHEME.length).trim());
  return name || undefined;
}

// 마크다운 파서(micromark)는 비ASCII 주소를 퍼센트 인코딩한다. 파일 이름은 ASCII가
// 규칙이지만, 규칙을 어긴 이름도 같은 값으로 비교되도록 한 번 푼다.
function safeDecode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}
