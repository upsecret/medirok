/**
 * 매거진·블로그 대표 이미지 시드 — 선정본을 1280×720으로 잘라 Media에 올리고 문서에 연결.
 *
 * 실행:
 *   npm run seed:thumbnails               (운영 — .env.local, 끝에 revalidate)
 *   node --env-file=.env.local --import tsx/esm scripts/seed-thumbnails.ts --dry
 *                                         (업로드 없이 목록·소스 존재 여부만 점검 — DB에 붙지 않는다)
 *   … seed-thumbnails.ts --optional       (없는 원본은 건너뛴다 — e2e용)
 *   … seed-thumbnails.ts --refresh=<slug,…>  (이미지 교체 — 기존 media를 지우고 재업로드)
 *
 * ⚠ `npm run seed:thumbnails -- --dry`는 드라이런이 아니다. npm은 `--` 뒤 인자를 스크립트
 *   문자열 **맨 끝**(`… && npm run revalidate`)에 붙이므로 이 스크립트는 --dry 없이 돌아
 *   실제로 올린다. 드라이런은 위처럼 node로 직접 호출한다(런북 §10-2).
 *
 * 본문 이미지(2026-12-22): `scripts/body-images.ts`의 BODY_IMAGES도 같은 실행에서 올린다.
 * 썸네일과 달리 자르지 않고(원래 비율, 폭 1280px 안) 문서에 연결하지도 않는다 — 본문의
 * `![alt](media:<파일 이름> "설명")`가 렌더할 때 filename으로 찾는다. 올리기 전에 블로그·매거진
 * 시드 파일의 `media:` 참조가 전부 목록에 있는지, 목록의 원본이 있는지 먼저 본다.
 *
 * --optional이 필요한 이유: 차용 원본은 외부 사이트에서 받아오므로 네트워크가 없거나
 * 갓 클론한 환경에는 없다. 반면 생성 카드는 로컬에서 만들 수 있어 항상 존재한다.
 * e2e는 이 모드로 돌려 "썸네일 있는 문서"와 "없는 문서"를 모두 확보한다.
 *
 * 선행:
 *   npm run thumbnails:collect   → .thumbnails/candidates/  (차용 원본)
 *   npm run thumbnails:cards     → .thumbnails/generated/   (브랜드 타이포 카드)
 *
 * 멱등: 같은 파일명의 media가 이미 있으면 재사용하고 새로 올리지 않는다.
 * 이미지를 교체하려면 어드민에서 해당 media를 지우거나 새 파일명을 쓴다.
 *
 * 이미지 선정 기준(수동 검토 완료): 인물 얼굴 식별 제외 · 시술 전후 사진 제외 ·
 * 판독 불가한 텍스트 배너 제외. 특히 디오디 원문에는 얼굴이 나오는 before/after
 * 사진이 있어 의료광고 규제상 후보에서 배제했다.
 */

import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import sharp from "sharp";
import { getSeedPayload } from "./seed-payload";
import {
  BODY_IMAGES,
  checkBodyImageList,
  ensureBodyImage,
  type BodyImageEntry,
} from "./body-images";

const CAND = path.resolve(".thumbnails/candidates");
const GEN = path.resolve(".thumbnails/generated");
const W = 1280;
const H = 720;

const YEON_SITE = "https://gd365.ye-on.com/";
const DOD_SITE = "https://blog.dodskin.com/";
const HEALHOUSE_SITE = "https://healhouseskin.com/ko/clinics/";
const naverUrl = (blogId: string, logNo: string): string =>
  `https://blog.naver.com/${blogId}/${logNo}`;

interface Entry {
  collection: "magazines" | "blog-posts" | "hospitals";
  slug: string;
  /** 원본 파일 절대경로 */
  src: string;
  alt: string;
  credit?: string;
  sourceUrl?: string;
  /**
   * thumbnail = 16:9 센터 크롭 (기본)
   * logo      = 크롭 없이 여백만 잘라 흰 배경으로 평탄화 (/blog 카드 배지용)
   */
  kind?: "thumbnail" | "logo";
  /** 연결할 필드. 기본 thumbnail */
  field?: "thumbnail" | "logo" | "coverImage";
  /**
   * 저장 파일명. 기본은 slug 기반이지만 **한국어 slug는 반드시 여기서 ASCII로 지정**한다 —
   * Payload의 /api/media/file/:filename 라우트가 퍼센트 인코딩된 한글 파일명을 해석하지
   * 못해 파일이 디스크(또는 Blob)에 있어도 404가 난다.
   */
  filename?: string;
}

const cand = (...p: string[]): string => path.join(CAND, ...p);
const gen = (slug: string): string => path.join(GEN, `${slug}.png`);

// ── 병원 공식 사이트에서 차용 (연결 병원이 있는 매거진 5편) ──
const BORROWED: Entry[] = [
  {
    collection: "magazines",
    slug: "guide-geomdan-dental-2026",
    src: cand("yeon-site", "02.jpg"),
    alt: "예온치과병원 검단 로비와 대기 공간",
    credit: "예온치과병원 공식 홈페이지",
    sourceUrl: YEON_SITE,
  },
  {
    collection: "magazines",
    slug: "guide-incheon-laminate-2026",
    src: cand("yeon-site", "content04_03.png"),
    alt: "기공사가 맞춤 보철물을 다듬는 모습",
    credit: "예온치과병원 공식 홈페이지",
    sourceUrl: YEON_SITE,
  },
  {
    collection: "magazines",
    slug: "guide-cheongdam-dermatology-2026",
    src: cand("dod-site", "cheongdam-clinic-how-to-choose.jpg"),
    alt: "디오디피부과의원 청담 대기 라운지",
    credit: "디오디피부과의원 청담 공식 블로그",
    sourceUrl: DOD_SITE,
  },
  {
    collection: "magazines",
    slug: "guide-cheongdam-derma-by-procedure-2026",
    src: cand("dod-site", "cheongdam-lifting-first-visit.jpg"),
    alt: "디오디피부과의원 청담 진료 구역 복도",
    credit: "디오디피부과의원 청담 공식 블로그",
    sourceUrl: DOD_SITE,
  },
  {
    collection: "magazines",
    slug: "interview-dod-dermatology-cheongdam",
    src: cand("dod-site", "summer-skin-care-guide.jpg"),
    alt: "디오디피부과의원 청담 리셉션 데스크",
    credit: "디오디피부과의원 청담 공식 블로그",
    sourceUrl: DOD_SITE,
  },
];

// ── 네이버 원문에서 선정 (블로그 3편) ──
// 각 글이 참조한 원문 중에서 고른다. 파일명의 logNo가 출처다.
const FROM_NAVER: Entry[] = [
  {
    collection: "blog-posts",
    slug: "yeon-incheon-dental",
    src: cand("naver", "yeon-incheon-dental_224359427396_03.jpg"),
    alt: "잇몸 단면에 식립된 임플란트 픽스처와 크라운 모형",
    credit: "예온치과병원 공식 네이버 블로그",
    sourceUrl: naverUrl("income3357", "224359427396"),
  },
  {
    collection: "blog-posts",
    slug: "yeon-incheon-laminate",
    // 참조 원문 3편이 모두 카드뉴스라 사진이 없다. 처음엔 그중 타이틀 카드를 썼는데
    // 글자가 박힌 이미지라 목록·카드 배경에서 지저분했다 — 병원 공식 사이트의
    // 시설 사진으로 교체한다(출처는 credit에 남는다).
    src: cand("yeon-site", "06.jpg"),
    // 교체본은 **새 파일명**이어야 한다. 파일명을 유지하면 URL이 같아
    // next/image 최적화 캐시가 (url, w, q)별로 들고 있는 옛 바이트를 계속 서빙한다
    // (Blob의 cacheControlMaxAge 기본값이 1년이라 저절로 풀리지도 않는다).
    filename: "yeon-incheon-laminate-clinic.jpg",
    alt: "예온치과병원 상담실",
    credit: "예온치과병원 공식 홈페이지",
    sourceUrl: YEON_SITE,
  },
  {
    collection: "blog-posts",
    slug: "dod-cheongdam-skin",
    src: cand("naver", "dod-cheongdam-skin_224316949261_06.jpg"),
    alt: "디오디피부과의원 청담 건물 외관",
    credit: "디오디피부과의원 청담 공식 네이버 블로그",
    sourceUrl: naverUrl("tj32xdcbiswj9", "224316949261"),
  },
  {
    collection: "blog-posts",
    slug: "yeon-incheon-ortho",
    src: cand("naver", "yeon-incheon-ortho_224372061740_04.jpg"),
    alt: "케이스에 담긴 투명교정 장치",
    credit: "예온치과병원 공식 네이버 블로그",
    sourceUrl: naverUrl("income3357", "224372061740"),
  },
  {
    collection: "blog-posts",
    slug: "dod-cheongdam-lifting",
    // 참조 원문 5편의 이미지 195장을 훑었으나 쓸 수 있는 것이 없었다 —
    // 전부 글자가 박힌 카드뉴스이거나 원장·모델 얼굴이 식별되는 사진이다.
    // dod-site 8장도 이미 매거진에 쓰였거나 같은 문제가 있어, 라미네이트 편처럼
    // 폴백하는 대신 브랜드 타이포 카드를 쓴다(생성물이라 저작권·초상권 이슈가 없다).
    src: gen("dod-cheongdam-lifting"),
    alt: "메디록 병원 블로그 대표 이미지",
    credit: "메디록",
  },
  {
    collection: "blog-posts",
    slug: "yeon-incheon-implant",
    // 같은 원문의 임플란트 3D 렌더(_03)도 쓸 만했지만, ①(yeon-incheon-dental)이
    // 이미 같은 계열의 렌더를 쓰고 있어 목록에서 두 카드가 비슷해 보인다.
    // 상담·설명 맥락에 더 맞고 시각적으로도 갈리는 이 장을 골랐다(얼굴 미식별).
    src: cand("naver", "yeon-incheon-implant_224349395885_05.jpg"),
    alt: "진료실에서 임플란트 모형을 들고 설명하는 의료진",
    credit: "예온치과병원 공식 네이버 블로그",
    sourceUrl: naverUrl("income3357", "224349395885"),
  },
  {
    collection: "blog-posts",
    slug: "dod-cheongdam-stemcell",
    // 리프팅 편과 같은 결론 — 참조 원문 5편의 이미지 198장에 쓸 것이 없다.
    // 800px급은 전부 카드뉴스이거나 원장·모델 얼굴이 식별되는 사진이고,
    // 유일하게 쓸 만한 공간 사진들은 172×382(영상 썸네일)이라 1280×720으로 못 쓴다.
    src: gen("dod-cheongdam-stemcell"),
    alt: "메디록 병원 블로그 대표 이미지",
    credit: "메디록",
  },
  {
    collection: "blog-posts",
    slug: "yeon-incheon-cavity",
    src: cand("naver", "yeon-incheon-cavity_224366769656_06.jpg"),
    alt: "치과용 거울로 어금니 씹는 면의 충치를 살펴보는 모형",
    credit: "예온치과병원 공식 네이버 블로그",
    sourceUrl: naverUrl("income3357", "224366769656"),
  },
  {
    collection: "blog-posts",
    slug: "dod-cheongdam-pigment",
    // 앞선 두 편(리프팅·줄기세포)은 쓸 사진이 없어 생성 카드로 갔지만 이번엔 있다.
    // 참조 원문 110장 중 폭 800px 이상이 22장이고, 그중 얼굴·글자가 없는 공간 사진을 골랐다.
    src: cand("naver", "dod-cheongdam-pigment_224320242543_04.jpg"),
    alt: "디오디피부과의원 청담 시술실",
    credit: "디오디피부과의원 청담 공식 네이버 블로그",
    sourceUrl: naverUrl("tj32xdcbiswj9", "224320242543"),
  },
  {
    collection: "blog-posts",
    slug: "yeon-incheon-gum",
    // 참조 원문 6편의 이미지 24장이 전부 텍스트 인포그래픽 카드이거나 의료법 고지 배너다.
    // 800px급 9장도 모두 문구가 박혀 있어 쓸 사진이 없다 — 브랜드 타이포 카드로 간다.
    src: gen("yeon-incheon-gum"),
    alt: "메디록 병원 블로그 대표 이미지",
    credit: "메디록",
  },
  {
    collection: "blog-posts",
    slug: "dod-cheongdam-cell-safety",
    // 원문 119장 중 800px급은 대부분 카드뉴스·인증서 배너·영상 썸네일(얼굴 식별)이다.
    // 유일하게 쓸 만한 공간 사진이라 세로가 길지만, 중앙 크롭이 로비 전경으로 떨어진다.
    src: cand("naver", "dod-cheongdam-cell-safety_224274122914_07.jpg"),
    alt: "디오디피부과의원 청담 로비",
    credit: "디오디피부과의원 청담 공식 네이버 블로그",
    sourceUrl: naverUrl("tj32xdcbiswj9", "224274122914"),
  },
  {
    collection: "blog-posts",
    slug: "yeon-incheon-tmj",
    // 예온 원문은 대부분 텍스트 인포그래픽인데 이 한 장만 글자가 없는 의학 일러스트다.
    // 이악물기(왼쪽)와 턱관절(오른쪽)을 한 장에 담아 주제와도 맞고, 눈 위가 잘려 얼굴은 식별되지 않는다.
    src: cand("naver", "yeon-incheon-tmj_224274239599_03.jpg"),
    alt: "맞물린 치아와 턱관절 구조를 나란히 보여 주는 의학 일러스트",
    credit: "예온치과병원 공식 네이버 블로그",
    sourceUrl: naverUrl("income3357", "224274239599"),
  },
  {
    collection: "blog-posts",
    slug: "dod-cheongdam-cycle",
    // 원문 6편 90장이 전부 브랜드 카드뉴스·장비 배너·모델 사진이라 쓸 사진이 없다.
    src: gen("dod-cheongdam-cycle"),
    alt: "메디록 병원 블로그 대표 이미지",
    credit: "메디록",
  },
  {
    collection: "blog-posts",
    slug: "yeon-incheon-pediatric",
    // 원문 이미지가 전부 카드뉴스·고지 배너이고 사진은 아이 얼굴이 식별된다 → 생성 카드
    src: gen("yeon-incheon-pediatric"),
    alt: "메디록 병원 블로그 대표 이미지",
    credit: "메디록",
  },
  {
    collection: "blog-posts",
    slug: "dod-cheongdam-volume",
    // 원문 29장이 브랜드 카드뉴스·장비 배너·원장 인물 사진뿐이다 → 생성 카드
    src: gen("dod-cheongdam-volume"),
    alt: "메디록 병원 블로그 대표 이미지",
    credit: "메디록",
  },
  {
    collection: "blog-posts",
    slug: "yeon-incheon-anterior",
    // 원문 115장이 전부 카드뉴스·진료시간 안내·지도·의료법 고지 배너다.
    // 시설 사진 몇 장도 "매 순간 환자의 입장에서" 같은 문구가 박혀 있다 → 생성 카드
    src: gen("yeon-incheon-anterior"),
    alt: "메디록 병원 블로그 대표 이미지",
    credit: "메디록",
  },
  {
    collection: "blog-posts",
    slug: "dod-cheongdam-hairloss",
    // 원문 82장 중 글자·얼굴 없는 공간 사진이 여섯 장 있었다. 기존 디오디 3편이 쓴
    // 외관(skin)·시술룸(pigment)·금색 조형물 로비(cell-safety)와 겹치지 않게
    // 유리 천장 아래 테라스 라운지를 골랐다.
    src: cand("naver", "dod-cheongdam-hairloss_224230339739_06.jpg"),
    alt: "디오디피부과의원 청담 라운지",
    credit: "디오디피부과의원 청담 공식 블로그",
    sourceUrl: naverUrl("tj32xdcbiswj9", "224230339739"),
  },
];

// ── 병원 웹사이트 사진을 쓰는 블로그 (힐하우스 · 2026-12-19 등록 5곳 — 진성형외과·닥터정리반·강남셀리팅·KD스타·초지라온) ──
// 칼럼 본문에 이미지가 없어 해당 지점 페이지의 시설 사진에서 고른다. 커버와 다른 장을 쓴다
// (같은 병원 블로그 목록에서 카드 배경과 글 썸네일이 겹쳐 보이지 않게).
const FROM_SITE: Entry[] = [
  {
    collection: "blog-posts",
    slug: "healhouse-gangnam-vitiligo",
    src: cand("healhouse-site", "gangnam_20260813-5be38265c752-5-14-_web.webp"),
    filename: "healhouse-gangnam-vitiligo.jpg",
    alt: "힐하우스피부과 강남점 시술실",
    credit: "힐하우스피부과 공식 웹사이트",
    sourceUrl: `${HEALHOUSE_SITE}gangnam/`,
  },
  {
    collection: "blog-posts",
    slug: "healhouse-suwon-acne-scar",
    src: cand("healhouse-site", "suwon_11.jpg"),
    filename: "healhouse-suwon-acne-scar.jpg",
    alt: "힐하우스피부과 수원점 상담 공간",
    credit: "힐하우스피부과 공식 웹사이트",
    sourceUrl: `${HEALHOUSE_SITE}suwon/`,
  },
  {
    collection: "blog-posts",
    slug: "healhouse-daegu-treatment-choice",
    src: cand("healhouse-site", "daegu_14.jpg"),
    filename: "healhouse-daegu-treatment-choice.jpg",
    alt: "힐하우스피부과 대구점 상담실",
    credit: "힐하우스피부과 공식 웹사이트",
    sourceUrl: `${HEALHOUSE_SITE}daegu/`,
  },
  {
    collection: "blog-posts",
    slug: "healhouse-pangyo-downtime",
    // 커버(pangyo_09)와 다른 장 — 목록에서 카드 배경과 글 썸네일이 겹쳐 보이지 않게.
    src: cand("healhouse-site", "pangyo_13.jpg"),
    filename: "healhouse-pangyo-downtime.jpg",
    alt: "힐하우스피부과 판교점 시술실",
    credit: "힐하우스피부과 공식 웹사이트",
    sourceUrl: `${HEALHOUSE_SITE}pangyo/`,
  },
  {
    collection: "blog-posts",
    slug: "healhouse-gangnam-vitiligo-questions",
    // 강남점 커버(…76836a08cbdb)와 기존 백반증 편 썸네일(…5be38265c752) 둘 다와 다른 장.
    // 상담실로 이어지는 복도라 "묻는 것"이 축인 이 글과 맞는다.
    src: cand("healhouse-site", "gangnam_20260813-a0595f9bd330-5-9-_web.webp"),
    filename: "healhouse-gangnam-vitiligo-questions.jpg",
    alt: "힐하우스피부과 강남점 상담실 복도",
    credit: "힐하우스피부과 공식 웹사이트",
    sourceUrl: `${HEALHOUSE_SITE}gangnam/`,
  },
  {
    collection: "blog-posts",
    slug: "healhouse-gundae-injection",
    // 건대점 사진을 쓰는 첫 글. 지점 커버가 쓰는 gundae_08과 다른 장(유리 파사드 너머 대기 공간).
    src: cand("healhouse-site", "gundae_14.jpg"),
    filename: "healhouse-gundae-injection.jpg",
    alt: "힐하우스피부과 건대점 대기 공간",
    credit: "힐하우스피부과 공식 웹사이트",
    sourceUrl: `${HEALHOUSE_SITE}gundae/`,
  },
  {
    collection: "blog-posts",
    slug: "healhouse-gangnam-vitiligo-medication",
    // 강남점 사진 15장 중 3장이 이미 쓰였다(지점 커버 …76836a08cbdb / 백반증 편
    // …5be38265c752 / 질문 편 …a0595f9bd330). 약물 상담이 축인 글이라 상담 데스크를 골랐다.
    src: cand("healhouse-site", "gangnam_20260813-c0b4bf5cc715-5-11-_web.webp"),
    filename: "healhouse-gangnam-vitiligo-medication.jpg",
    alt: "힐하우스피부과 강남점 진료실",
    credit: "힐하우스피부과 공식 웹사이트",
    sourceUrl: `${HEALHOUSE_SITE}gangnam/`,
  },
  {
    collection: "blog-posts",
    slug: "healhouse-suwon-side-effects",
    // 수원점 사진 중 2장이 이미 쓰였다(지점 커버 suwon_03 대기실 / 흉터 편 suwon_11 상담 데스크).
    // 이상 증상이 생겼을 때 다시 찾아오는 경로가 축인 글이라 진료실 복도를 골랐다.
    // suwon_02는 커버와 같은 대기실이라 제외, suwon_12는 제품 브랜드명이 박힌 인증서라 제외(§10-4).
    src: cand("healhouse-site", "suwon_08.jpg"),
    filename: "healhouse-suwon-side-effects.jpg",
    alt: "힐하우스피부과 수원점 진료실 복도",
    credit: "힐하우스피부과 공식 웹사이트",
    sourceUrl: `${HEALHOUSE_SITE}suwon/`,
  },
  {
    collection: "blog-posts",
    slug: "healhouse-pangyo-neck-wrinkles",
    // 판교점 사진 중 2장이 이미 쓰였다(지점 커버 pangyo_09 시술실 / 다운타임 편 pangyo_13 시술실).
    // 같은 시술실을 다른 각도로 찍은 pangyo_12·14도 피했다. 유형을 진찰로 구분하는 것이 축인 글이라
    // 진료실(책상·세면대)을 골랐다. 글자·얼굴·장비 없음.
    // pangyo_18은 "광선치료실" 안내판, 22·23·25는 레이저 장비가 보여 제외(장비 보유로 읽힘),
    // hero-02·photo-02는 얼굴·시술 장면, photo-05는 제품 상자(브랜드명)라 제외(§10-4).
    src: cand("healhouse-site", "pangyo_19.jpg"),
    filename: "healhouse-pangyo-neck-wrinkles.jpg",
    alt: "힐하우스피부과 판교점 진료실",
    credit: "힐하우스피부과 공식 웹사이트",
    sourceUrl: `${HEALHOUSE_SITE}pangyo/`,
  },
  {
    collection: "blog-posts",
    slug: "yeon-incheon-clear-aligner",
    // 참조 원문 6편의 이미지 44장이 전부 카드뉴스·브랜드 배너·모델 얼굴·약도였다(§10-4).
    // 병원 사이트 사진으로 갔고, 시뮬레이션을 함께 보는 상담 부스를 골랐다 —
    // 기존 예온 편이 쓴 02·06·14와 다른 장.
    src: cand("yeon-site", "04.jpg"),
    filename: "yeon-incheon-clear-aligner.jpg",
    alt: "예온치과병원 상담실",
    credit: "예온치과병원 공식 웹사이트",
    sourceUrl: YEON_SITE,
  },
  {
    collection: "blog-posts",
    slug: "dod-cheongdam-prp",
    // 원문 이미지 12장 중 쓸 수 있는 건 둘뿐이었다 — 나머지는 원장 얼굴과 제품명 배너다.
    // 외관은 dod-cheongdam-skin이 이미 썼으므로 대기 부스를 골랐다(로비·시술룸·라운지와도 다른 장).
    src: cand("naver", "dod-cheongdam-prp_224247537752_07.jpg"),
    filename: "dod-cheongdam-prp.jpg",
    alt: "디오디피부과의원 청담 대기 공간",
    credit: "디오디피부과의원 청담 공식 블로그",
    sourceUrl: naverUrl("tj32xdcbiswj9", "224247537752"),
  },
  {
    collection: "blog-posts",
    slug: "yeon-incheon-adult-ortho",
    // 참조 원문 3편의 01~10번은 전부 카드뉴스·브랜드 배너(교정 기간 단축·이벤트 진행 중·모델 얼굴)라 쓸 수 없다(§10-4).
    // 주 출처 224118449047의 11~20번이 10조각으로 나뉜 원내 사진 한 장이라 이어 붙였다(접수 데스크, 얼굴 없음).
    // 예온 사이트 사진 01~16과 겹치지 않는 장이고, 기존 예온 편이 쓴 로비·상담 부스·상담실과도 다르다.
    // 원본은 .thumbnails/candidates/naver/에 손으로 만들어 둔 것이다 — thumbnails:collect가 만들지 않는다.
    src: cand("naver", "yeon-incheon-adult-ortho_224118449047_split.jpg"),
    filename: "yeon-incheon-adult-ortho.jpg",
    alt: "예온치과병원 접수 데스크",
    credit: "예온치과병원 공식 네이버 블로그",
    sourceUrl: naverUrl("income3357", "224118449047"),
  },
  {
    collection: "blog-posts",
    slug: "dod-cheongdam-microneedle-rf",
    // 원문 3편 34장이 장비 배너·도해 카드뉴스(장비 브랜드명·"1:1 상담"·"정밀하게")·모델 얼굴·
    // 원장 4인 사진·지도·고지다. 공간 사진(외관·로비)에도 "1:1 상담·맞춤 진료" 문구가 박혀 있어
    // 16:9로 잘라 내면 글자가 남는다 → 생성 카드(generate-cards.ts BLOG_CARD_SLUGS에 등록)
    src: gen("dod-cheongdam-microneedle-rf"),
    alt: "메디록 병원 블로그 대표 이미지",
    credit: "메디록",
  },
  {
    collection: "blog-posts",
    slug: "yeon-incheon-bone-graft",
    // 참조 원문 8편(2025 「치과건강상식」 연재)은 편마다 일러스트가 한 장뿐이다(500~700px 정사각, 글자 없음).
    // 뿌리 없이 뼈 위에 얹힌 치아(224024212309)·글자가 깨진 상악동 도해(223973814832)·해부가 어긋난 두개골
    // (223947460763)·1-1 썸네일(임플란트 픽스처 모형)과 같은 계열인 임플란트 단면(223971157184)을 빼고,
    // 치아 뿌리가 잇몸뼈에 박힌 단면을 골랐다. 원본 PNG를 .thumbnails/candidates/naver/에 JPG로 옮겨 둔 것이라
    // thumbnails:collect가 만들지 않는다(NAVER_SOURCES 미등록 — 1-28과 같은 처리).
    src: cand("naver", "yeon-incheon-bone-graft_224038166576_01.jpg"),
    filename: "yeon-incheon-bone-graft.jpg",
    alt: "잇몸뼈 속에 뿌리를 둔 아래턱 치아의 단면 일러스트",
    credit: "예온치과병원 공식 네이버 블로그",
    sourceUrl: naverUrl("income3357", "224038166576"),
  },
  {
    collection: "blog-posts",
    slug: "dod-cheongdam-laser-lifting",
    // 원문 3편 76장이 원장 사진·전후 비교(얼굴)·장비 배너("추천해요"·"정품 마크"·파장 수치)·지도·진료시간·고지다.
    // 224327227361의 10~39번은 3×10 조각의 원내 사진 한 장인데, 이어 붙이면 접수 데스크 —
    // 매거진 guide-cheongdam-derma-by-procedure-2026 썸네일과 같은 공간이다. 상담실(세로)·파우더룸(671×427)
    // 조각은 1280×720으로 쓸 수 없다 → 생성 카드(generate-cards.ts BLOG_CARD_SLUGS에 등록)
    src: gen("dod-cheongdam-laser-lifting"),
    alt: "메디록 병원 블로그 대표 이미지",
    credit: "메디록",
  },
  {
    collection: "blog-posts",
    slug: "yeon-incheon-tooth-trauma",
    // 참조 원문 5편(2025 「치과건강상식」 연재)은 편마다 일러스트가 한 장뿐이다(500~700px 정사각, 글자 없음).
    // 금이 간 어금니 단면(224004236661 — 깨짐 축이라 이 글과 어긋남)·피 흐르는 혀(223934889291 — 상처 그림)·
    // 잇몸뼈 속 어금니 단면(224039132983 — yeon-incheon-bone-graft 썸네일과 같은 계열)·턱 모형 사이에 뜬 치아
    // (224016853678 — 해부가 어긋남)를 빼고, 주 출처의 "치아 머리 쪽을 잡아 우유 컵에 넣는" 일러스트를 골랐다.
    // 원본 PNG를 .thumbnails/candidates/naver/에 JPG로 옮겨 둔 것이라 thumbnails:collect가 만들지 않는다
    // (NAVER_SOURCES 미등록 — 1-28·1-30과 같은 처리).
    src: cand("naver", "yeon-incheon-tooth-trauma_223980427191_01.jpg"),
    filename: "yeon-incheon-tooth-trauma.jpg",
    alt: "손가락으로 치아 머리 쪽을 잡아 우유가 담긴 컵에 넣는 일러스트",
    credit: "예온치과병원 공식 네이버 블로그",
    sourceUrl: naverUrl("income3357", "223980427191"),
  },
  {
    collection: "blog-posts",
    slug: "dod-cheongdam-monopolar-rf",
    // 원문 3편 75장이 장비 사진·도해 카드뉴스(장비 브랜드명·"FDA 승인"·"맥시멈"·"추천드립니다"·"1:1 상담")·
    // 모델 얼굴·원장 사진·전후 비교 3장(224193422315 07, 224333385441 02·03)·진료시간·지도·고지다.
    // 외관 사진에도 "1:1 상담"이 박혀 있고, 원내 사진은 세로 조각(16·30조각)이라 이어 붙여도 높이 373~398px로
    // 1280×720을 만들 수 없다 → 생성 카드(generate-cards.ts BLOG_CARD_SLUGS에 등록)
    src: gen("dod-cheongdam-monopolar-rf"),
    alt: "메디록 병원 블로그 대표 이미지",
    credit: "메디록",
  },
  {
    collection: "blog-posts",
    slug: "healhouse-daegu-double-chin-jaw",
    // 대구점 사진 중 2장이 이미 쓰였다(지점 커버 daegu_03 대기 라운지 / 시술 선택 편 daegu_14 상담실).
    // 이중턱·사각턱 주사가 축인 글이라 시술실(침대·세면대)을 골랐다. 얼굴·장비·홍보 문구 없음.
    // 벽·거울의 "HEAL HOUSE" 각인 사인은 병원명이라 그대로 둔다. daegu_20(대기 소파·TV)·
    // daegu_22(접수 데스크, 큰 로고)도 봤지만 시술 주제에는 시술실이 맞다.
    src: cand("healhouse-site", "daegu_21.jpg"),
    filename: "healhouse-daegu-double-chin-jaw.jpg",
    alt: "힐하우스피부과 대구점 시술실",
    credit: "힐하우스피부과 공식 웹사이트",
    sourceUrl: `${HEALHOUSE_SITE}daegu/`,
  },
  // ── 2026-12-19 등록 고객사 5곳의 첫 글 — 다섯 장 모두 병원 사이트 사진(원출처 이미지는 사람·전후·제품·홍보 글자라 기각).
  //    의원 커버(COVERS)와 다른 장이다. 파일은 병원 등록 때 받아 둔 후보 또는 손으로 잘라 둔 것이라 thumbnails:collect가 만들지 않는다.
  {
    collection: "blog-posts",
    slug: "drchin-gangnam-glabellar-forehead-wrinkles",
    // 진성형외과 공식 사이트 /about/ '병원 둘러보기' 영상(/videos/clinic-tour.mp4) 10.5초 장면(상담실 1).
    // 영상 왼쪽 아래 자막("진성형외과 · 상담실 1")을 피해 1600×900으로 잘랐다(crop=1600:900:300:100).
    // 의원 커버(consult-room2-crop, 상담실 2)와 다른 방이다. 사람·전후·기기·홍보 문구 없음(모니터 테두리 제조사 로고만 작게).
    // 원문 페이지 사진은 원장 인물·전후 비교·시술 원리 그림·스톡 인물이라 뺐다. 주름 허브의 진피 단면 그림
    // (wrinkle_deep_1, 1200×900)은 16:9로 자르면 1280×720보다 작아 예비로 둔다.
    src: cand("drchin-site", "consult-room1-crop.jpg"),
    filename: "drchin-gangnam-glabellar-forehead-wrinkles.jpg",
    alt: "진성형외과 상담실",
    credit: "진성형외과 공식 웹사이트",
    sourceUrl: "https://drchin.co.kr/about/",
  },
  {
    collection: "blog-posts",
    slug: "liban-apgujeong-submentoplasty",
    // 시술 페이지 이미지는 모델 얼굴(개요·부위)·원장 인물·해부 그림(345~690px)·여성 얼굴 일러스트뿐이라
    // 의료진 소개 '공간' 사진 9장에서 골랐다. 09 파우더룸 — 사람·글자·포스터 없음(병원 등록 때 "커버 예비").
    // 병원 커버(03 복도)와 다른 공간. 710×474라 1280×720으로 확대된다(예온 1-30·1-33 원문 일러스트와 같은 처리).
    // 차선은 시술 페이지의 개념 그림(submento-concept-seo-v20261030.webp, 1536×1024) — 눈 없는 아래 얼굴·목 일러스트라 뺐다.
    src: cand("liban-site", "doctor_facility_img09.png"),
    filename: "liban-apgujeong-submentoplasty.jpg",
    alt: "닥터정리반의원 파우더룸",
    credit: "닥터정리반의원 공식 홈페이지",
    sourceUrl: "https://liban.kr/about/doctor.php",
  },
  {
    collection: "blog-posts",
    slug: "celliting-gangnam-belly-fat-ultrasound",
    // 원출처 중 공식 시술 안내 페이지(/body/ultrashape-power/)의 '집속 초음파' 그래픽 — 검은 바탕 동심원 음파,
    // 사람·글자·장비 로고 없음(옛 사이트 sub61_sect3_img01.jpg에서 온 병원 자산). 네이버 원문 5편 46장은
    // 시술·교육 장면(사람)·모델 복부 사진·장비 브랜드 로고·인증서·첨단재생/의료관광 배너·진료시간·지도라 제외(§10-4).
    // 예비: 원문 224338111584의 진료실 문 사진(candidates/naver/…_224338111584_09.jpg, "진료실 1" 안내판).
    src: cand("celliting-site", "4-1-feature-device.webp"),
    filename: "celliting-gangnam-belly-fat-ultrasound.jpg",
    alt: "피부 밖에서 한 점으로 모이는 초음파를 표현한 그래픽",
    credit: "강남셀리팅의원 공식 웹사이트",
    sourceUrl: "https://www.celliting-clinic.com/body/ultrashape-power/",
  },
  {
    collection: "blog-posts",
    slug: "kdstar-godeok-flat-wart",
    // 참조 원문 10편의 이미지 62장은 전부 편평사마귀·쥐젖·점 임상 사진(피부 클로즈업, 레이저 직후 딱지 사진 포함)이거나
    // 병원 로고·"윤우진 대표원장의 … 노하우" 같은 홍보 문구가 박힌 카드뉴스, 장비 사진이라 쓸 수 없다.
    // 병원 사이트의 시술실(침대 두 개·수납장, 글자·사람·장비 없음)을 골랐다 — 의원 커버(clinic_lounge 대기 공간)와 다른 공간이다.
    // 같은 시술실 사진이 병원이 운영하던 옛 사이트(kdstarderm.cafe24.com/interior)에도 있어 병원 자체 사진으로 확인했다.
    src: cand("starderm-site", "clinic_treat.jpg"),
    filename: "kdstar-godeok-flat-wart.jpg",
    alt: "KD스타피부과의원 시술실",
    credit: "KD스타피부과의원 공식 웹사이트",
    sourceUrl: "https://starderm.co.kr/about",
  },
  {
    collection: "blog-posts",
    slug: "cjraon-ansan-cervical-screening",
    // 병원소개 '둘러보기' 사진 중 상담실(책상·의자, 온도계가 달린 소형 냉장고). 사람·글자 없음.
    // 의원 커버(about_7820ce68f13ec 대기실)와 다른 공간. 진찰 의자·초음파가 보이는 진찰실(about_5770…·7dc6…)과
    // 처치실(about_3125…·4c7b…)은 의원 커버 때처럼 뺐다. 원문 칼럼 이미지 9장은 의사 캐릭터 일러스트와
    // 인포그래픽 글자, /sub03_01은 사람 사진·백신 제품 사진·"정밀검사" 문구라 기각.
    // about_7bc6535b98f55는 같은 파일(모바일본).
    src: cand("cjraon-site", "about_617f7a44c4e3d.jpg"),
    filename: "cjraon-ansan-cervical-screening.jpg",
    alt: "초지라온산부인과의원 상담실",
    credit: "초지라온산부인과의원 공식 홈페이지",
    sourceUrl: "https://cjraonobgy.co.kr/sub01_01",
  },
];

// ── 생성 카드 (차용할 사진이 없는 매거진 10편) ──
const GENERATED_SLUGS = [
  "gangnam-implant-price-guide-2026",
  "gangnam-implant-top10-2026",
  "gangnam-vs-seocho-dental-prices",
  "senior-implant-vs-denture",
  "qna-65-implant-insurance",
  "qna-implant-aftercare-food",
  "interview-hangyeol-dental-han-jinwoo",
  "interview-songhak-dental-senior-focus",
  "case-67-fullmouth-implant",
  "case-72-bone-graft-implant",
];

const GENERATED: Entry[] = GENERATED_SLUGS.map((slug) => ({
  collection: "magazines" as const,
  slug,
  src: gen(slug),
  alt: "메디록 매거진 대표 이미지",
  credit: "메디록",
}));

// ── 의원 로고 (/blog 카드 배지) ──
// 흰 칩 위에 얹으므로 짙은 색 마크만 쓸 수 있다 (collect.ts 주석 참고).
const LOGOS: Entry[] = [
  {
    collection: "hospitals",
    slug: "예온치과병원",
    src: cand("logos", "yeon-mark.svg"),
    filename: "yeon-dental-logo.png",
    alt: "예온치과병원 로고",
    credit: "예온치과병원",
    sourceUrl: YEON_SITE,
    kind: "logo",
    field: "logo",
  },
  {
    collection: "hospitals",
    slug: "디오디피부과의원청담",
    src: cand("logos", "dod-mark.png"),
    filename: "dod-cheongdam-logo.png",
    alt: "디오디피부과의원 청담 로고",
    credit: "디오디피부과의원 청담",
    sourceUrl: DOD_SITE,
    kind: "logo",
    field: "logo",
  },
  // ── 힐하우스피부과 5개 지점 — 짙은 심볼 마크(symbol.png). 흰색 심볼(-wh.svg)은 흰 칩에서 사라진다.
  {
    collection: "hospitals",
    slug: "힐하우스피부과강남점",
    src: cand("logos", "healhouse-symbol.png"),
    // 5개 지점이 같은 파일명을 공유한다 — 파일명 기준 멱등이라 media 1건을 재사용한다.
    filename: "healhouse-logo.png",
    alt: "힐하우스피부과 로고",
    credit: "힐하우스피부과",
    sourceUrl: "https://healhouseskin.com/",
    kind: "logo",
    field: "logo",
  },
  {
    collection: "hospitals",
    slug: "힐하우스피부과건대점",
    src: cand("logos", "healhouse-symbol.png"),
    // 5개 지점이 같은 파일명을 공유한다 — 파일명 기준 멱등이라 media 1건을 재사용한다.
    filename: "healhouse-logo.png",
    alt: "힐하우스피부과 로고",
    credit: "힐하우스피부과",
    sourceUrl: "https://healhouseskin.com/",
    kind: "logo",
    field: "logo",
  },
  {
    collection: "hospitals",
    slug: "힐하우스피부과판교점",
    src: cand("logos", "healhouse-symbol.png"),
    // 5개 지점이 같은 파일명을 공유한다 — 파일명 기준 멱등이라 media 1건을 재사용한다.
    filename: "healhouse-logo.png",
    alt: "힐하우스피부과 로고",
    credit: "힐하우스피부과",
    sourceUrl: "https://healhouseskin.com/",
    kind: "logo",
    field: "logo",
  },
  {
    collection: "hospitals",
    slug: "힐하우스피부과수원점",
    src: cand("logos", "healhouse-symbol.png"),
    // 5개 지점이 같은 파일명을 공유한다 — 파일명 기준 멱등이라 media 1건을 재사용한다.
    filename: "healhouse-logo.png",
    alt: "힐하우스피부과 로고",
    credit: "힐하우스피부과",
    sourceUrl: "https://healhouseskin.com/",
    kind: "logo",
    field: "logo",
  },
  {
    collection: "hospitals",
    slug: "힐하우스피부과대구점",
    src: cand("logos", "healhouse-symbol.png"),
    // 5개 지점이 같은 파일명을 공유한다 — 파일명 기준 멱등이라 media 1건을 재사용한다.
    filename: "healhouse-logo.png",
    alt: "힐하우스피부과 로고",
    credit: "힐하우스피부과",
    sourceUrl: "https://healhouseskin.com/",
    kind: "logo",
    field: "logo",
  },
  // ── 2026-12-19 등록 5곳 — 공식 사이트에서 받은 마크(.thumbnails/candidates/<id>-site/, 눈으로 선별) ──
  { collection: "hospitals", slug: "진성형외과", src: cand("drchin-site", "logo-emblem.png"), filename: "drchin-logo.png", alt: "진성형외과 로고", credit: "진성형외과", sourceUrl: "https://drchin.co.kr/", kind: "logo", field: "logo" },
  { collection: "hospitals", slug: "닥터정리반의원", src: cand("liban-site", "logo_LB.png"), filename: "liban-logo.png", alt: "닥터정리반의원 로고", credit: "닥터정리반의원", sourceUrl: "https://liban.kr/", kind: "logo", field: "logo" },
  { collection: "hospitals", slug: "강남셀리팅의원", src: cand("celliting-site", "logo_m_n.png"), filename: "celliting-logo.png", alt: "강남셀리팅의원 로고", credit: "강남셀리팅의원", sourceUrl: "https://www.celliting-clinic.com/", kind: "logo", field: "logo" },
  { collection: "hospitals", slug: "kd스타피부과의원", src: cand("starderm-site", "icon.svg"), filename: "starderm-logo.png", alt: "KD스타피부과의원 로고", credit: "KD스타피부과의원", sourceUrl: "https://starderm.co.kr/", kind: "logo", field: "logo" },
  { collection: "hospitals", slug: "초지라온산부인과의원", src: cand("cjraon-site", "logo_3382da29e9ce7.png"), filename: "cjraon-logo.png", alt: "초지라온산부인과의원 로고", credit: "초지라온산부인과의원", sourceUrl: "https://cjraonobgy.co.kr/", kind: "logo", field: "logo" },
];

// ── 의원 커버 (/blog 카드 배경) ──
// 어둡게·흐리게 깔려 로고를 받쳐 주는 배경. **글자가 없는 시설 사진만** 쓴다.
const COVERS: Entry[] = [
  {
    collection: "hospitals",
    slug: "예온치과병원",
    src: cand("yeon-site", "14.jpg"),
    filename: "yeon-dental-cover.jpg",
    alt: "예온치과병원 진료실",
    credit: "예온치과병원 공식 홈페이지",
    sourceUrl: YEON_SITE,
    field: "coverImage",
  },
  {
    collection: "hospitals",
    slug: "디오디피부과의원청담",
    // dod-site 6장 중 3장은 매거진에 사용, 나머지는 인물·텍스트라 부적합.
    // 네이버 원문 중 유일하게 글자·인물이 없는 사진이다.
    src: cand("naver", "dod-cheongdam-skin_224316949261_02.jpg"),
    filename: "dod-cheongdam-cover.jpg",
    alt: "디오디피부과의원 청담 대기 라운지",
    credit: "디오디피부과의원 청담 공식 네이버 블로그",
    sourceUrl: naverUrl("tj32xdcbiswj9", "224316949261"),
    field: "coverImage",
  },
  // ── 힐하우스피부과 — 지점 페이지의 시설 사진(글자·인물 없음). /images/clinics/gangnam/best/ 는
  //    시술 전후 사진이라 수집 단계에서 배제했다(collect.ts).
  {
    collection: "hospitals",
    slug: "힐하우스피부과강남점",
    src: cand("healhouse-site", "gangnam_20260813-76836a08cbdb-4-6-_web.webp"),
    filename: "healhouse-gangnam-cover.jpg",
    alt: "힐하우스피부과 강남점 대기 라운지",
    credit: "힐하우스피부과 공식 웹사이트",
    sourceUrl: `${HEALHOUSE_SITE}gangnam/`,
    field: "coverImage",
  },
  {
    collection: "hospitals",
    slug: "힐하우스피부과건대점",
    src: cand("healhouse-site", "gundae_08.jpg"),
    filename: "healhouse-gundae-cover.jpg",
    alt: "힐하우스피부과 건대점 대기 라운지",
    credit: "힐하우스피부과 공식 웹사이트",
    sourceUrl: `${HEALHOUSE_SITE}gundae/`,
    field: "coverImage",
  },
  {
    collection: "hospitals",
    slug: "힐하우스피부과판교점",
    src: cand("healhouse-site", "pangyo_09.jpg"),
    filename: "healhouse-pangyo-cover.jpg",
    alt: "힐하우스피부과 판교점 시술실",
    credit: "힐하우스피부과 공식 웹사이트",
    sourceUrl: `${HEALHOUSE_SITE}pangyo/`,
    field: "coverImage",
  },
  {
    collection: "hospitals",
    slug: "힐하우스피부과수원점",
    src: cand("healhouse-site", "suwon_03.jpg"),
    filename: "healhouse-suwon-cover.jpg",
    alt: "힐하우스피부과 수원점 대기 공간",
    credit: "힐하우스피부과 공식 웹사이트",
    sourceUrl: `${HEALHOUSE_SITE}suwon/`,
    field: "coverImage",
  },
  {
    collection: "hospitals",
    slug: "힐하우스피부과대구점",
    src: cand("healhouse-site", "daegu_03.jpg"),
    filename: "healhouse-daegu-cover.jpg",
    alt: "힐하우스피부과 대구점 대기 라운지",
    credit: "힐하우스피부과 공식 웹사이트",
    sourceUrl: `${HEALHOUSE_SITE}daegu/`,
    field: "coverImage",
  },
  // ── 2026-12-19 등록 5곳 — 공식 사이트 공간 사진(사람·전후·홍보 글자 없음, 눈으로 선별) ──
  { collection: "hospitals", slug: "진성형외과", src: cand("drchin-site", "consult-room2-crop.jpg"), filename: "drchin-cover.jpg", alt: "진성형외과 상담실", credit: "진성형외과 공식 웹사이트", sourceUrl: "https://drchin.co.kr/about/", field: "coverImage" },
  { collection: "hospitals", slug: "닥터정리반의원", src: cand("liban-site", "doctor_facility_img03.png"), filename: "liban-cover.jpg", alt: "닥터정리반의원 진료실 복도", credit: "닥터정리반의원 공식 홈페이지", sourceUrl: "https://liban.kr/about/doctor.php", field: "coverImage" },
  { collection: "hospitals", slug: "강남셀리팅의원", src: cand("celliting-site", "5-0-space-room.webp"), filename: "celliting-cover.jpg", alt: "강남셀리팅의원 상담실", credit: "강남셀리팅의원 공식 웹사이트", sourceUrl: "https://www.celliting-clinic.com/about/", field: "coverImage" },
  { collection: "hospitals", slug: "kd스타피부과의원", src: cand("starderm-site", "clinic_lounge.jpg"), filename: "starderm-cover.jpg", alt: "KD스타피부과의원 대기 공간", credit: "KD스타피부과의원 공식 웹사이트", sourceUrl: "https://starderm.co.kr/about", field: "coverImage" },
  { collection: "hospitals", slug: "초지라온산부인과의원", src: cand("cjraon-site", "about_7820ce68f13ec.jpg"), filename: "cjraon-cover.jpg", alt: "초지라온산부인과의원 대기실", credit: "초지라온산부인과의원 공식 홈페이지", sourceUrl: "https://cjraonobgy.co.kr/sub01_01", field: "coverImage" },
];

const ENTRIES: Entry[] = [
  ...BORROWED,
  ...FROM_NAVER,
  ...FROM_SITE,
  ...GENERATED,
  ...LOGOS,
  ...COVERS,
];

const exists = async (p: string): Promise<boolean> =>
  fs
    .access(p)
    .then(() => true)
    .catch(() => false);

/**
 * 본문 이미지 목록 검사 — 업로드 전에 전부 알린다(썸네일 누락 검사와 같은 이유).
 *
 * - 목록 자체(파일 이름 규칙·중복·빈 alt/caption) → 실패
 * - 같은 원본을 대표 이미지(블로그·매거진 썸네일)로 이미 쓰고 있음 → 실패
 *   (같은 글의 커버, 같은 사이트의 다른 글에서 쓴 그림을 다시 쓰지 않는다 — 런북 §9-2)
 * - 블로그·매거진 시드 파일 본문의 `media:` 참조가 목록에 없음 → 실패 (--optional이어도)
 *   글 시드(upsertWithRefs)도 같은 것을 보지만, 이미지 시드만 따로 돌릴 때도 잡히게 한다
 * - 목록에 있는데 어느 본문도 참조하지 않음 → 경고 (올려도 화면에 안 나온다)
 */
async function checkBodyImages(entries: readonly BodyImageEntry[]): Promise<string[]> {
  const problems = checkBodyImageList(entries);

  const thumbBySrc = new Map(
    ENTRIES.filter((e) => e.collection !== "hospitals").map((e) => [e.src, e.slug]),
  );
  // 파일 이름이 대표 이미지와 겹치면 멱등 조회(filename)가 남의 그림을 집는다 —
  // 예: 글 "foo"의 본문 이미지 foo-1.jpg와 글 "foo-1"의 썸네일 foo-1.jpg
  const thumbByName = new Map(
    ENTRIES.map((e) => [e.filename ?? (e.kind === "logo" ? `${e.slug}-logo.png` : `${e.slug}.jpg`), e.slug]),
  );
  for (const b of entries) {
    const used = thumbBySrc.get(b.src);
    if (used) problems.push(`${b.filename}: ${used}의 대표 이미지와 같은 원본입니다`);
    const sameName = thumbByName.get(b.filename);
    if (sameName) problems.push(`${b.filename}: ${sameName}의 대표 이미지와 파일 이름이 같습니다`);
  }

  const scriptsDir = path.resolve("scripts");
  const files = (await fs.readdir(scriptsDir))
    .filter((f) => f === "seed-blog-posts.ts" || /^seed-magazine-.+\.ts$/.test(f))
    .sort();
  const registered = new Set(entries.map((e) => e.filename));
  const referenced = new Set<string>();
  for (const f of files) {
    const text = await fs.readFile(path.join(scriptsDir, f), "utf8");
    // 파일 이름만 뽑는다 — 본문이 템플릿 리터럴이 아니어서 따옴표가 이스케이프돼 있어도
    // 놓치지 않게 제목("…") 부분은 보지 않는다. 문법·자리 검사는 글 시드(upsertWithRefs)가 한다.
    for (const m of text.matchAll(/\]\(\s*<?media:([^\s>)"'`\\]+)/g)) {
      const name = m[1];
      const line = text.slice(0, m.index ?? 0).split("\n").length;
      referenced.add(name);
      if (!registered.has(name)) {
        problems.push(`scripts/${f} ${line}행: media:${name}가 본문 이미지 목록에 없습니다`);
      }
    }
  }
  for (const e of entries) {
    if (!referenced.has(e.filename)) {
      console.log(`⚠ 본문 이미지 ${e.filename} — 어느 본문도 참조하지 않습니다(올려도 화면에 안 나온다)`);
    }
  }
  return problems;
}

async function main(): Promise<void> {
  const dry = process.argv.includes("--dry");
  const optional = process.argv.includes("--optional");
  // 썸네일은 optional 필드이므로 "없는 문서"도 정상 렌더돼야 한다(플레이스홀더).
  // e2e에서는 이 경로를 검증할 표본이 필요해 한 편을 일부러 비워 둔다.
  // 운영 시드에는 쓰지 않는다.
  const leave = process.argv
    .find((a) => a.startsWith("--leave-placeholder="))
    ?.split("=")[1];
  /**
   * 이미지를 **교체**할 때 쓴다. 지정한 slug는 문서가 현재 물고 있는 media를 지운 뒤
   * 새로 올린다(고아 media 방지).
   *
   * 교체 시에는 반드시 `filename`도 새 이름으로 바꿔야 한다. 이름을 유지하면 URL이 같아
   * next/image 최적화 캐시가 (url, w, q)별로 들고 있는 옛 바이트를 계속 서빙한다.
   * 실제로 파일명을 그대로 두고 교체했더니 w=828은 새 이미지, w=640은 옛 이미지가 나왔다.
   */
  const refresh = new Set(
    (process.argv.find((a) => a.startsWith("--refresh="))?.split("=")[1] ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
  );

  // 본문 이미지 목록·참조 검사 — 코드(목록)와 본문이 어긋난 것이라 --optional이어도 멈춘다
  const bodyProblems = await checkBodyImages(BODY_IMAGES);
  if (bodyProblems.length > 0) {
    console.error("✗ 본문 이미지 검사 실패:\n  " + bodyProblems.join("\n  "));
    console.error("\n  목록: scripts/body-images.ts · 규칙: 런북 §10-8");
    process.exit(1);
  }

  // 소스 누락은 업로드를 시작하기 전에 전부 알린다 — 절반만 올라간 상태가 제일 곤란하다
  const present: Entry[] = [];
  const missing: string[] = [];
  const leaveEntries: Entry[] = [];
  for (const e of ENTRIES) {
    if (leave && e.slug === leave) {
      leaveEntries.push(e);
      continue;
    }
    if (await exists(e.src)) present.push(e);
    else missing.push(`${e.slug} ← ${path.relative(process.cwd(), e.src)}`);
  }
  const presentBody: BodyImageEntry[] = [];
  for (const b of BODY_IMAGES) {
    if (await exists(b.src)) presentBody.push(b);
    else missing.push(`${b.filename} (본문 이미지) ← ${path.relative(process.cwd(), b.src)}`);
  }

  if (missing.length > 0) {
    if (!optional) {
      console.error("✗ 원본 이미지 누락:\n  " + missing.join("\n  "));
      console.error(
        "\n  npm run thumbnails:collect / npm run thumbnails:cards 를 먼저 실행하세요."
      );
      process.exit(1);
    }
    console.log(`⚠ 원본 없음 ${missing.length}건 — 건너뜁니다:\n  ${missing.join("\n  ")}`);
  }
  console.log(`✓ 원본 ${present.length}/${ENTRIES.length}장 확인`);
  console.log(`✓ 본문 이미지 원본 ${presentBody.length}/${BODY_IMAGES.length}장 확인`);
  if (dry) process.exit(0);
  if (present.length === 0 && presentBody.length === 0) {
    console.log("올릴 이미지가 없습니다.");
    process.exit(0);
  }

  // Blob에 올리는 상황에서도 Payload는 파일명 충돌 검사에 로컬 staticDir(`media/`)를
  // 들여다본다. 토큰 없이 돌린 예전 실행이 남긴 파일이 있으면 이름이 통째로 밀린다
  // (guide-...-2026.jpg → guide-...-2027.jpg). 이름이 밀리면 이 스크립트의 멱등 조회
  // (`<slug>.jpg`)가 영영 빗나가 재실행마다 중복이 쌓인다.
  if (process.env.BLOB_READ_WRITE_TOKEN) {
    const staticDir = path.resolve("media");
    const stale = await fs.readdir(staticDir).catch(() => [] as string[]);
    if (stale.length > 0) {
      console.error(
        `✗ 로컬 media/ 에 파일 ${stale.length}개가 남아 있습니다.\n` +
          "  Blob 업로드 시 파일명이 밀리므로 먼저 비우세요:  rm -rf media/"
      );
      process.exit(1);
    }
  }

  const payload = await getSeedPayload();
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), "medirok-thumb-"));

  // 비워 둘 문서는 **적극적으로 해제**한다. 건너뛰기만 하면 앞선 실행이 남긴 연결이
  // 그대로 살아 있어 플레이스홀더 표본이 사라진다(멱등하지 않게 된다).
  for (const e of leaveEntries) {
    const t = await payload.find({
      collection: e.collection,
      where: { slug: { equals: e.slug } },
      limit: 1,
      depth: 0,
    });
    if (t.docs.length === 0) continue;
    await payload.update({
      collection: e.collection,
      id: (t.docs[0] as { id: number | string }).id,
      data: { thumbnail: null },
    });
    console.log(`↷ 플레이스홀더 검증용으로 비움: ${e.collection}/${e.slug}`);
  }

  let created = 0;
  let reused = 0;
  let linked = 0;

  for (const e of present) {
    const isLogo = e.kind === "logo";
    // 로고는 파일명 충돌을 피하려 접미사를 붙인다 — 병원 slug가 매거진 slug와 겹칠 일은
    // 없지만, media 목록에서 용도가 바로 보이는 편이 낫다
    const filename = e.filename ?? (isLogo ? `${e.slug}-logo.png` : `${e.slug}.jpg`);

    // 1) 대상 문서부터 확인 — 없는데 media만 만들면 고아 이미지가 남는다
    //    (로컬 e2e는 병원 연결 매거진 5편을 시드하지 않아 실제로 발생한다)
    const target = await payload.find({
      collection: e.collection,
      where: { slug: { equals: e.slug } },
      limit: 1,
      depth: 0,
    });
    if (target.docs.length === 0) {
      console.log(`  ⚠ 문서 없음     ${e.collection}/${e.slug} — 건너뜀`);
      continue;
    }

    // 1-b) 교체 지정분은 **문서가 현재 물고 있는 media**를 지운다.
    //      파일명이 아니라 참조를 기준으로 지워야 새 파일명으로 교체할 때 고아가 안 남는다.
    if (refresh.has(e.slug)) {
      const cur = target.docs[0] as Record<string, unknown>;
      const oldId = cur[e.field ?? "thumbnail"];
      if (oldId != null) {
        await payload.delete({
          collection: "media",
          id: oldId as number | string,
        });
        console.log(`  ♻ 교체 위해 기존 media #${oldId} 삭제`);
      }
    }

    // 2) media 확보 (파일명 기준 멱등)
    const found = await payload.find({
      collection: "media",
      where: { filename: { equals: filename } },
      limit: 1,
      depth: 0,
    });

    let mediaId: number | string;
    if (found.docs.length > 0) {
      mediaId = (found.docs[0] as { id: number | string }).id;
      reused++;
      console.log(`  = media 재사용  ${filename}`);
    } else {
      const out = path.join(tmp, filename);
      if (isLogo) {
        // 로고는 크롭하면 안 된다. density는 SVG 래스터화 해상도 — 기본값이면
        // 예온 로고가 viewBox 크기(163×24) 그대로 래스터화돼 배지에서 뭉갠다.
        // trim은 원본의 넓은 여백(예온 SVG는 마크 오른쪽이 전부 빈 영역)을 걷어낸다.
        // flatten은 흰 칩과 맞추기 위한 것 — 투명 PNG의 흰 요소가 사라지는 것도 함께 막는다.
        await sharp(e.src, { density: 1200 })
          .flatten({ background: "#ffffff" })
          .trim({ threshold: 10 })
          .resize({ height: 240, fit: "inside", withoutEnlargement: true })
          .png()
          .toFile(out);
        const m = await sharp(out).metadata();
        console.log(`    로고 산출 ${m.width}×${m.height}`);
      } else {
        await sharp(e.src)
          .resize(W, H, { fit: "cover", position: "centre" })
          .jpeg({ quality: 82, mozjpeg: true })
          .toFile(out);
      }

      const doc = await payload.create({
        collection: "media",
        filePath: out,
        data: {
          alt: e.alt,
          ...(e.credit ? { credit: e.credit } : {}),
          ...(e.sourceUrl ? { sourceUrl: e.sourceUrl } : {}),
        },
      });
      // Payload가 이름을 바꿔 저장했다면 멱등성이 깨진 것이므로 즉시 멈춘다
      if (doc.filename !== filename) {
        console.error(
          `✗ 파일명이 밀렸습니다: ${filename} → ${doc.filename}\n` +
            "  같은 이름의 파일이 이미 저장소(또는 로컬 media/)에 있습니다. 정리 후 재실행하세요."
        );
        process.exit(1);
      }
      mediaId = doc.id;
      created++;
      console.log(`  + media 생성    ${filename}`);
    }

    // 3) 대상 문서에 연결
    const field = e.field ?? "thumbnail";
    await payload.update({
      collection: e.collection,
      id: (target.docs[0] as { id: number | string }).id,
      data: { [field]: mediaId },
    });
    linked++;
    console.log(`  → 연결          ${e.collection}/${e.slug}.${field}`);
  }

  // 본문 이미지 — 문서에 연결하지 않는다(본문 media: 참조가 filename으로 찾는다).
  // --refresh=<slug>는 그 글의 본문 이미지를 같은 이름으로 지우고 다시 올린다(로컬 파일이
  // 사라진 e2e DB를 고칠 때). 운영에서 그림을 **바꿀** 때는 썸네일과 같이 새 파일 이름을 쓴다(§10-8).
  let bodyCreated = 0;
  let bodyReused = 0;
  for (const b of presentBody) {
    const r = await ensureBodyImage(payload, b, tmp, { refresh: refresh.has(b.slug) });
    if (r.created) {
      bodyCreated++;
      console.log(`  + 본문 이미지 생성  ${b.filename}`);
    } else {
      bodyReused++;
      console.log(`  = 본문 이미지 재사용 ${b.filename}`);
    }
  }

  await fs.rm(tmp, { recursive: true, force: true });
  console.log(
    `\n✅ 완료 — media 생성 ${created} / 재사용 ${reused}, 문서 연결 ${linked}` +
      ` · 본문 이미지 생성 ${bodyCreated} / 재사용 ${bodyReused}`
  );
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
