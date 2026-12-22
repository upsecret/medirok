/**
 * 본문 이미지 — 목록 · 본문 참조 검사 · 업로드 도우미 (2026-12-22 신설).
 *
 * 2026-12-22 발행 규칙: 글 한 편에 보이는 이미지는 커버(썸네일) 1 + 본문 2~3 = 총 3~4장이다.
 * 본문 이미지는 문단과 문단 사이에만 둔다(런북 §9-2 · §10-8).
 *
 *   본문 문법:  ![alt](media:<글 slug>-<번호>.jpg "그림 설명")
 *
 * 파일은 썸네일과 같은 방식으로 `scripts/seed-thumbnails.ts`가 Payload media(운영은 Vercel
 * Blob)에 올리고, 화면은 렌더할 때 `media:` 참조를 media 문서(filename)로 푼다
 * (src/lib/body-media.ts · src/components/Markdown.tsx).
 *
 * 이 파일은 데이터와 도우미만 둔다(실행하지 않는다). 두 곳이 import한다:
 *   - scripts/upsert-with-refs.ts — 블로그·매거진 시드가 글을 쓰기 직전에 본문 참조를 검사
 *   - scripts/seed-thumbnails.ts  — 목록을 검사하고 원본을 올린다
 * seed-thumbnails.ts는 import하면 바로 실행되므로 목록을 그쪽에 두지 않았다.
 */

import path from "node:path";
import sharp from "sharp";
import type { Payload } from "payload";
import { BODY_IMAGE_FILENAME_RE, parseBodyMediaRefs } from "../src/lib/body-media-refs";

/** 이 날짜 이후 글(`publishedAt` ≥)은 본문 이미지 2~3장이 필수다. 날짜가 없으면 새 글로 본다 */
export const BODY_IMAGE_RULE_FROM = "2026-12-22";
/** 커버 1장과 합쳐 총 3~4장 */
export const BODY_IMAGE_MIN = 2;
export const BODY_IMAGE_MAX = 3;

export interface BodyImageEntry {
  /** 이 그림을 본문에 쓰는 글의 slug (블로그·매거진). 다른 글의 본문 이미지는 참조할 수 없다 */
  slug: string;
  /** media 파일 이름 = 본문 `media:` 뒤에 쓰는 값. `<slug>-<번호>.jpg` (ASCII) */
  filename: string;
  /** 원본 파일 절대경로 (썸네일 후보와 같이 `.thumbnails/candidates/`에 둔다 — gitignore) */
  src: string;
  /** 그림 내용. 이미지에 박힌 글자가 있으면 그대로 옮겨 적는다. **본문 alt와 같아야 한다** */
  alt: string;
  /** 그림 설명 한 문장. **본문 title("…")과 같아야 한다** */
  caption: string;
  /** 차용 이미지의 저작권자 — 예 "예온치과병원 공식 네이버 블로그" */
  credit?: string;
  /** 원본 이미지가 게시된 페이지 URL */
  sourceUrl?: string;
}

const CAND = path.resolve(".thumbnails/candidates");
export const bodyCand = (...p: string[]): string => path.join(CAND, ...p);

/**
 * 운영 본문 이미지 목록. 블로그·매거진 시드 본문의 `media:` 참조는 전부 여기 있어야 한다
 * (없으면 글 시드와 이미지 시드가 둘 다 멈춘다).
 *
 * 항목을 더하는 법 — 런북 §10-8. 출처는 docs/content-sources.md 그 글 절의 "본문 이미지" 표에도 적는다.
 *   {
 *     slug: "dod-cheongdam-x",
 *     filename: "dod-cheongdam-x-1.jpg",
 *     src: bodyCand("naver", "dod-cheongdam-x_224…_03.jpg"),
 *     alt: "…",
 *     caption: "…",
 *     credit: "디오디피부과의원 청담 공식 네이버 블로그",
 *     sourceUrl: "https://blog.naver.com/tj32xdcbiswj9/224…",
 *   },
 *
 * 2026-12-22 기준 본문 이미지를 쓰는 글은 0편이다.
 */
export const BODY_IMAGES: BodyImageEntry[] = [];

// ─────────────────────────────────────────────
// 검사
// ─────────────────────────────────────────────

/** 목록 자체의 문제 — 파일 이름 규칙·중복·빈 alt/caption */
export function checkBodyImageList(entries: readonly BodyImageEntry[]): string[] {
  const problems: string[] = [];
  const byName = new Map<string, BodyImageEntry>();
  const bySrc = new Map<string, BodyImageEntry>();
  for (const e of entries) {
    const m = e.filename.match(BODY_IMAGE_FILENAME_RE);
    if (!m || m[1] !== e.slug) {
      problems.push(`${e.filename}: 파일 이름은 "<글 slug>-<번호>.jpg"여야 합니다 (slug "${e.slug}")`);
    }
    const dupName = byName.get(e.filename);
    if (dupName) problems.push(`${e.filename}: 목록에 두 번 있습니다`);
    byName.set(e.filename, e);
    const dupSrc = bySrc.get(e.src);
    if (dupSrc) {
      problems.push(
        `${e.filename}: ${dupSrc.filename}와 같은 원본입니다 — 같은 그림을 두 번 쓰지 않습니다`,
      );
    }
    bySrc.set(e.src, e);
    if (!e.alt.trim()) problems.push(`${e.filename}: alt가 비었습니다`);
    if (!e.caption.trim()) problems.push(`${e.filename}: caption이 비었습니다`);
  }
  return problems;
}

// 문단 텍스트가 아닌 줄 — 제목·목록·표·인용·컴포넌트/태그·이미지 (기준 명세 2장 "넣는 자리")
const NOT_PARAGRAPH = /^(#|[-*+]\s|\d+[.)]\s|\||>|<|!\[)/;
const isParagraphText = (line: string | undefined): boolean =>
  line != null && line.trim() !== "" && !NOT_PARAGRAPH.test(line.trim());

const nonBlank = (lines: string[], from: number, step: 1 | -1): string | undefined => {
  for (let i = from; i >= 0 && i < lines.length; i += step) {
    if (lines[i].trim() !== "") return lines[i];
  }
  return undefined;
};

/**
 * 글 한 편의 본문 이미지 참조 검사 — 블로그·매거진 시드가 쓰기 직전에 부른다.
 * 문제가 있으면 문구 목록을 돌려준다(빈 배열 = 통과).
 *
 * 1. 참조 무결성: 목록에 있음 · 이 글의 그림임 · alt/caption이 목록과 같음 · `media:` 아닌 이미지 없음
 * 2. 자리: 이미지만 있는 줄 + 앞뒤 빈 줄(따로 된 문단) · 앞뒤 가장 가까운 줄이 문단 텍스트 ·
 *    첫 H2 앞(도입부) 아님 · 한 H2 절에 1장
 * 3. 장수: 기준일(BODY_IMAGE_RULE_FROM) 이후 글은 본문 이미지 2~3장(커버 1장과 합쳐 3~4장)
 */
export function checkBodyImageRefs(
  collection: string,
  slug: string,
  body: string,
  publishedAt: string | undefined,
  registry: readonly BodyImageEntry[],
): string[] {
  const problems: string[] = [];
  const where = `${collection}/${slug}`;
  const lines = body.split("\n");
  const refs = parseBodyMediaRefs(body);
  const byName = new Map(registry.map((e) => [e.filename, e]));

  // `media:` 참조가 아닌 마크다운 이미지(핫링크·일반 경로)와, 이미지 문법이 아닌 media: 링크
  const allImages = body.match(/!\[(?:[^\]\\]|\\.)*\]\([^)]*\)/g) ?? [];
  for (const img of allImages) {
    if (!/\]\(\s*<?media:/.test(img)) {
      problems.push(`${where}: media: 참조가 아닌 이미지는 쓰지 않습니다(핫링크 금지) — ${img}`);
    }
  }
  const mediaTargets = body.match(/\]\(\s*<?media:/g)?.length ?? 0;
  if (mediaTargets !== refs.length) {
    problems.push(`${where}: 이미지 문법(![alt](media:… "설명"))이 아닌 media: 참조가 있습니다`);
  }

  const sectionOf = (lineIdx: number): number => {
    let section = -1;
    for (let i = 0; i <= lineIdx; i++) if (/^##\s/.test(lines[i])) section = i;
    return section;
  };
  const usedSections = new Map<number, string>();

  for (const r of refs) {
    const at = `${where} ${r.line}행 ${r.filename}`;
    const e = byName.get(r.filename);
    if (!e) {
      problems.push(`${at}: 본문 이미지 목록(scripts/body-images.ts BODY_IMAGES)에 없습니다`);
    } else {
      if (e.slug !== slug) problems.push(`${at}: 다른 글(${e.slug})의 본문 이미지입니다`);
      if (r.alt !== e.alt.trim()) problems.push(`${at}: 본문 alt가 목록 alt와 다릅니다`);
      if ((r.caption ?? "") !== e.caption.trim()) {
        problems.push(`${at}: 본문 그림 설명("…")이 목록 caption과 다릅니다`);
      }
    }
    if (!r.alt) problems.push(`${at}: alt가 비었습니다`);
    if (!r.caption) problems.push(`${at}: 그림 설명("…")이 없습니다`);

    const i = r.line - 1;
    if (lines[i]?.trim() !== r.raw) {
      problems.push(`${at}: 이미지는 한 줄에 그것만 씁니다(문장 안에 넣지 않음)`);
      continue;
    }
    if ((lines[i - 1] ?? "").trim() !== "" || (lines[i + 1] ?? "").trim() !== "") {
      problems.push(`${at}: 이미지 앞뒤에 빈 줄을 둡니다(따로 된 문단)`);
    }
    if (!isParagraphText(nonBlank(lines, i - 1, -1)) || !isParagraphText(nonBlank(lines, i + 1, 1))) {
      problems.push(
        `${at}: 앞뒤 줄이 둘 다 문단 글이어야 합니다(제목·목록·표·인용·태그·다른 이미지 옆 금지)`,
      );
    }
    const section = sectionOf(i);
    if (section < 0) {
      problems.push(`${at}: 첫 H2 앞(도입부)에는 넣지 않습니다`);
    } else {
      const prev = usedSections.get(section);
      if (prev) problems.push(`${at}: 같은 H2 절에 이미 ${prev}가 있습니다(절마다 1장)`);
      else usedSections.set(section, r.filename);
    }
  }

  const isNew = !publishedAt || publishedAt.slice(0, 10) >= BODY_IMAGE_RULE_FROM;
  const count = new Set(refs.map((r) => r.filename)).size;
  if (isNew && (count < BODY_IMAGE_MIN || count > BODY_IMAGE_MAX)) {
    problems.push(
      `${where}: ${BODY_IMAGE_RULE_FROM} 이후 글은 본문 이미지 ${BODY_IMAGE_MIN}~${BODY_IMAGE_MAX}장(커버 포함 3~4장)이어야 합니다 — 지금 ${count}장. ` +
        "쓸 그림이 모자라면 만들어 채우지 말고 발행을 멈춥니다(런북 §9-2)",
    );
  }
  return problems;
}

/** 위 검사를 돌려 문제가 있으면 멈춘다 — 글을 쓰기 전에 부른다(시드 = 즉시 라이브) */
export function assertBodyImageRefs(
  collection: string,
  slug: string,
  body: unknown,
  publishedAt: unknown,
  registry: readonly BodyImageEntry[] = BODY_IMAGES,
): void {
  if (typeof body !== "string" || !body) return;
  const problems = checkBodyImageRefs(
    collection,
    slug,
    body,
    typeof publishedAt === "string" ? publishedAt : undefined,
    registry,
  );
  if (problems.length === 0) return;
  throw new Error(
    `✗ 본문 이미지 검사 실패 — ${collection}/${slug}는 쓰지 않았습니다\n  ` +
      problems.join("\n  ") +
      "\n  (규칙: 런북 §9-2 · §10-8, 목록: scripts/body-images.ts)",
  );
}

// ─────────────────────────────────────────────
// 업로드
// ─────────────────────────────────────────────

/** 본문 이미지 최대 폭 — 본문 칸(800px)의 레티나 해상도이자 썸네일 feature 폭과 같다 */
const MAX_WIDTH = 1280;

/**
 * 본문 이미지 한 장을 media에 올린다(파일 이름 기준 멱등).
 * 썸네일과 달리 **자르지 않는다** — 원래 비율 그대로 폭만 1280px 안으로 줄여 JPEG로 저장한다.
 * (Payload가 만드는 card·feature 파생본은 가운데를 잘라 낸 것이라 본문에서는 쓰지 않는다.)
 *
 * @param refresh true면 같은 이름의 기존 media를 지우고 다시 올린다
 */
export async function ensureBodyImage(
  payload: Payload,
  e: BodyImageEntry,
  tmpDir: string,
  { refresh = false }: { refresh?: boolean } = {},
): Promise<{ id: number | string; created: boolean }> {
  const found = await payload.find({
    collection: "media",
    where: { filename: { equals: e.filename } },
    limit: 1,
    depth: 0,
  });
  const existing = found.docs[0] as { id: number | string } | undefined;
  if (existing && !refresh) return { id: existing.id, created: false };
  if (existing && refresh) {
    await payload.delete({ collection: "media", id: existing.id });
    console.log(`  ♻ 교체 위해 기존 media #${existing.id} 삭제 (${e.filename})`);
  }

  const out = path.join(tmpDir, e.filename);
  await sharp(e.src)
    .rotate() // 휴대폰 사진의 EXIF 방향을 실제 픽셀에 반영
    .flatten({ background: "#ffffff" }) // 투명 PNG 일러스트 → 흰 바탕
    .resize({ width: MAX_WIDTH, withoutEnlargement: true })
    .jpeg({ quality: 82, mozjpeg: true })
    .toFile(out);

  const doc = (await payload.create({
    collection: "media",
    filePath: out,
    data: {
      alt: e.alt,
      caption: e.caption,
      ...(e.credit ? { credit: e.credit } : {}),
      ...(e.sourceUrl ? { sourceUrl: e.sourceUrl } : {}),
    },
  })) as { id: number | string; filename?: string };
  // 이름이 밀리면 본문의 media: 참조가 영영 풀리지 않는다 — 썸네일과 같은 이유로 즉시 멈춘다
  // (SEED_DRY는 쓰지 않으므로 filename이 없다)
  if (process.env.SEED_DRY !== "1" && doc.filename !== e.filename) {
    throw new Error(
      `✗ 파일명이 밀렸습니다: ${e.filename} → ${doc.filename}\n` +
        "  같은 이름의 파일이 이미 저장소(또는 로컬 media/)에 있습니다. 정리 후 재실행하세요.",
    );
  }
  return { id: doc.id, created: true };
}
