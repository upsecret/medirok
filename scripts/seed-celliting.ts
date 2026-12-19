/**
 * 강남셀리팅의원 등록 시드 — 멱등(upsert) 스크립트
 *
 * 실행:
 *   npm run seed:celliting
 *   (= node --env-file=.env.local --import tsx/esm scripts/seed-celliting.ts)
 *   SEED_DRY=1 node --env-file=.env.local --import tsx/esm scripts/seed-celliting.ts   # 쓰지 않고 차이만
 *
 * - regions: 서울 › 강남구 › 역삼동은 운영 DB에 이미 있다(2026-12-19 조회: id 1·2·43). 새로 만들 지역이 없어
 *   upsert하지 않고, 쓰기 전에 있는지만 확인한다(없으면 중단 — 지역을 지어내지 않는다).
 * - hospitals: 강남셀리팅의원 1곳을 slug 기준 upsert, 대표원장 2명 포함
 * - 여러 번 실행해도 안전(존재하면 update, 없으면 create)
 *
 * 데이터 출처(2026-12-19 확인): www.celliting-clinic.com 공식(한국어판)
 *   - 홈 JSON-LD(MedicalClinic): 이름 강남셀리팅의원(alternateName 셀리팅의원), 주소, 전화, 요일별 진료시간
 *   - /about/location/: 강남역 12번 출구 도보 4분, "행정구역: 서울 강남구 역삼동", 점심시간 없이 진료
 *   - /about/doctors/kim-hochan/ · /about/doctors/lee-youngmi/: 경력·담당 진료
 *   - /about/ · /newsroom/advanced-regenerative-notice/: 첨단재생의료 실시기관 지정
 *     → 원 출처 대조: 재생의료진흥재단 공지(rmaf.kr notice idx=1227) "보건복지부 공고 제2026-700호
 *       첨단재생의료실시기관 지정 현황('26.8월 기준)" 첨부 목록 — 강남셀리팅의원 재생-1-0114, 2026-06-15 지정
 *       (목록 대조는 2026-12-06 작업에서 확인, 공지 페이지는 2026-12-19 다시 열어 봄)
 *   - /about/equipment/: 보유 장비(리프팅·바디·피부 레이저·재생 장비)
 *
 * 원칙 — 공식 사이트에서 확인되는 것만 쓴다.
 *   - 진료과: dermatology(피부과). 공식 사이트가 밝힌 진료는 "피부과·성형외과"이고(심평원 진료과목 내과·성형외과·
 *     피부과), 두 대표원장은 외과 전문의·"여성의학 전문의"다 — **피부과 전문의가 아니다.** 메디록 분류에서 가장
 *     가까운 진료과라 피부과로 두지만, 문구 어디에도 "피부과 전문의"·"○○피부과"를 쓰지 않는다. 이름은 공식 명칭
 *     "강남셀리팅의원"(로고·JSON-LD·보건복지부 지정 목록·강남구 의료관광 페이지가 모두 이 이름).
 *   - 쓰지 않은 것:
 *       · "2026년 상반기 강남구 의료관광 협력기관 선정" — 공식 사이트·강남구 의료관광 페이지(medical_seq=863)
 *         어디에도 지정 기간이 없어 유효한지 확인되지 않는다(디오디의 같은 지정은 2026-10-31 만료).
 *       · 장비 제조사 키닥터·앰버서더 이력, "아시아 3,000사례" 같은 수치, 스컬트라 트레이닝 센터 — 장비·제품
 *         브랜드를 앞세운 홍보 이력이라 의료진 credentials에서도 뺐다.
 *       · 연혁 "2007년 리프팅 클리닉 개원" — 2007년 사진이 '강남 피카소' 간판이라 같은 의원의 개원 연도인지
 *         확인되지 않는다 → yearEstablished 미기입.
 *       · 줄기세포 — 태그·소개 문구에 넣지 않았다(2026-11 디오디 보건소 지적 이후 메디록 기준, 런북 §9-19).
 *   - 후기·별점: 예온·디오디·힐하우스와 같은 방식 — 구글맵 공개 집계를 rating/reviewCount에, 발췌를 reviews[]에
 *     출처 표기로 넣는다. 메디록 자체 검증(영수증/전화) 후기가 아니라 각 리뷰는 isReceiptVerified/isPhoneVerified=false
 *     이고 stage2Reviews도 false다. **JSON-LD aggregateRating에는 넘기지 않는다** — 런북 §11-5.
 *   - 인증 단계: stage1(진료이력) = 보건복지부 첨단재생의료 실시기관 지정, stage3(의료진) = 공식 의료진 소개,
 *     stage4(시설·장비) = 공식 보유 장비 안내. stage2는 자체 검증 후기 0건이라 false.
 *   - 동(dong): 공식 사이트 오시는 길이 "행정구역: 서울 강남구 역삼동", 푸터 사업장 주소가 "(역삼동, 원빌딩)"이라
 *     역삼동에 연결한다.
 *   - tier=PREMIUM: 업시크릿 고객사(기존 7곳과 같은 노출).
 */

import { getSeedPayload } from "./seed-payload";
import { upsertWithRefs } from "./upsert-with-refs";

/** 이미 운영에 있는 지역 — 이 시드는 만들지 않고 존재만 확인한다 */
const REQUIRED_REGIONS = ["서울", "강남구", "역삼동"];

async function main() {
  const payload = await getSeedPayload();

  console.log("• 지역(regions) 확인 — 새로 만들지 않음");
  for (const slug of REQUIRED_REGIONS) {
    const found = await payload.find({ collection: "regions", where: { slug: { equals: slug } }, limit: 1, depth: 0 });
    if (found.docs.length === 0) {
      throw new Error(`지역 "${slug}"이 없다 — 지역 시드(e2e는 seed-e2e)를 먼저 돌린다`);
    }
    console.log(`  = 있음  regions/${slug}`);
  }

  console.log("• 의원(hospitals) upsert — 강남셀리팅의원");
  await upsertWithRefs(payload, "hospitals", "강남셀리팅의원", {
    slug: "강남셀리팅의원",
    nameKr: "강남셀리팅의원",
    shortDescription: "강남역 12번 출구 도보 4분 · 리프팅·항노화 진료 · 보건복지부 지정 첨단재생의료 실시기관",
    // 피부과 전문의 의원이 아니다 — 메디록 분류상 가장 가까운 진료과(상단 주석)
    departmentSlug: "dermatology",
    sidoSlug: "서울",
    regionSlug: "강남구",
    dongSlug: "역삼동",
    // JSON-LD streetAddress "테헤란로 121 원빌딩 11층" + addressRegion·addressLocality 그대로.
    // 사이트 화면은 "(오피스디포 건물)"을 덧붙이지만 주소가 아니라 뺐다.
    addressLine: "서울특별시 강남구 테헤란로 121 원빌딩 11층",
    // 사이트 표기 "강남역 12번 출구 도보 4분" — 노선 표기가 없어 노선은 붙이지 않는다.
    // stations.ts에 강남역은 2호선·신분당선 두 노선에 있고 역 페이지는 첫 노선(2호선)으로 걸린다.
    nearestStation: "강남역 12번 출구",
    nearestStationName: "강남역",
    walkingMinutes: 4,
    tier: "PREMIUM",
    phone: "02-555-1382",
    // 평점·후기 출처: 구글맵 "강남셀리팅의원" 집계, 2026-12-19 확인.
    // (구글 장소명은 "강남셀리팅의원 | Gangnam Celliting Clinic | 江南セレティング Clinic | … | Skin lifting"처럼
    //  다국어·키워드가 붙은 긴 이름이고 카테고리는 '피부과의사'다.)
    // 메디록 자체 검증(영수증/전화) 후기가 아니므로 각 리뷰는 isReceiptVerified/isPhoneVerified=false.
    // JSON-LD aggregateRating에는 넘기지 않는다 — 런북 §11-5.
    rating: 5.0,
    reviewCount: 14,
    doctorCount: 2,
    tags: ["리프팅", "안티에이징", "필러", "스킨부스터", "톤업 레이저", "바디 컨투어", "지방흡입"],
    certification: {
      stage1History: true,
      stage1Detail: "보건복지부 지정 첨단재생의료 실시기관(2026-06-15 지정, 보건복지부 공고 제2026-700호 지정 현황 기준)",
      stage2Reviews: false,
      stage2Detail:
        "구글맵 공개 후기 14개 중 1건 발췌 게시(2026-12 확인) · 메디록 영수증·휴대폰 인증 후기는 수집 전",
      stage3Credentials: true,
      stage3Detail: "공식 사이트 의료진 소개 기준 대표원장 2명 진료 — 김호찬(외과 전문의·의학박사), 이영미(의학박사)",
      stage4Facility: true,
      stage4Detail:
        "공식 사이트 보유 장비 안내 기준 초음파·고주파·극초단파 리프팅 장비, 체형 관리 장비, 색소·흉터 레이저, 자가 혈액 분리 장비",
      certifiedAt: "",
    },
    curationNote: {
      text: "강남역 12번 출구에서 도보 4분, 테헤란로 원빌딩 11층의 강남셀리팅의원입니다. 의학박사 대표원장 2명이 상담부터 시술까지 진료하며, 외과 전문의 김호찬 대표원장이 주입 시술과 바디 진료를, 이영미 대표원장이 리프팅과 항노화 진료를 맡습니다. 2026년 6월 보건복지부 첨단재생의료 실시기관으로 지정되었고, 영어·중국어·일본어 상담을 지원합니다.",
      curatorName: "메디록 큐레이션팀",
      curatorTitle: "",
    },
    // 의료진 — celliting-clinic.com/about/doctors/<slug>/ 공식 소개(2026-12-19). slug는 사이트 주소와 같다.
    // credentials는 "학력·전문의"·"주요 경력"·"학회·교육" 항목 그대로이되, 장비·제품 브랜드 키닥터 이력과
    // 사례 수 표기는 뺐다(상단 주석). specialty는 사이트의 "담당 시술" 문장에서 브랜드명을 걷어 낸 것.
    doctors: [
      {
        slug: "kim-hochan",
        nameKr: "김호찬",
        title: "대표원장",
        specialty: "주입 시술·바디 진료",
        credentials: [
          "외과 전문의",
          "의학박사",
          "유방 성형 인정의",
          "(전) 고려대학교 구로병원 자문교수",
          "(전) 의과대학 외래교수",
          "(전) 역삼 밴스의원·강남 피카소의원·아이피성형외과·성모의원 대표원장",
          "중국 북경 성한메이 모발 이식·지방흡입 한국촉탁의",
          "중국 상해 웨이나 성형 자문의",
          "한국피부미용성형학회 회장 역임(2019~2022)",
          "한국피부미용성형학회 세미나위원장",
          "KACS 부회장 · 임상실습강사",
          "국제 미용 성형학회 부회장",
        ],
      },
      {
        slug: "lee-youngmi",
        nameKr: "이영미",
        title: "대표원장",
        specialty: "리프팅·항노화 진료",
        credentials: [
          // 사이트의 "여성의학 전문의"·"국제 미용 성형외과 전문의(IBCS)"는 법정 전문과목 명칭이 아니어서 메디록에는 싣지 않는다(2026-12-19 메인 세션)
          "의학박사",
          "(전) 역삼 밴스의원·강남 피카소의원 대표원장",
          "(전) 여성 병원 원장(2005년 보건복지부 수상)",
          "중국 북경 성한메이 병원 피부과 한국촉탁의",
          "중국 상해 웨이나 피부과 자문의",
          "해외 의료진 대상 리프팅 시술 교육",
        ],
      },
    ],
    // 비급여 진료비는 공식 사이트(/about/fees/)에 있지만 메디록 가격표는 쓰지 않는다 —
    // 빈 배열이면 상세 페이지에서 "진료문의하기" 노출(추정가 미조작).
    prices: [],
    // 구글맵 "강남셀리팅의원" 리뷰 발췌 (출처 표기, 메디록 미검증) — 2026-12-19 Playwright 1회 열람.
    // 로그인 없이 보이는 5건 중 1건만 쓴다(나머지 9건은 로그인 뒤에만 보인다 — 우회하지 않았다).
    // 나머지 4건은 일본어 원문을 구글이 자동 번역한 글이라 작성자 문장이 아니고, 장비·제품명·가격·추천·효과 서술도
    // 들어 있어 뺐다(런북 §11-3).
    reviews: [
      {
        id: "google-rubdo130",
        rating: 5,
        content:
          "원장님이 친절하고 통증을 줄여주는 다양한 시술을 고민하고 있는 병원이에요. 최근에 리모델링해서 엄청 좋아짐!",
        reviewerName: "루브도130 (Google)",
        // "1개월 전"(2026-12-19 기준) → 월 환산, ±1개월 오차
        visitedAt: "2026-11",
        isReceiptVerified: false,
        isPhoneVerified: false,
      },
    ],
    hours: {
      weekday: "월–목 10:00–19:00 / 금 10:00–21:00",
      saturday: "10:00–16:00",
      // 일요일·공휴일 휴진 → 미기입. 점심시간 없이 진료(사이트 표기) — lunch는 시간 필드라 미기입.
    },
  });

  console.log("\n✅ 강남셀리팅의원 등록 완료");
  process.exit(0);
}

main().catch((err) => {
  console.error("❌ 시드 실패:", err);
  process.exit(1);
});
