/**
 * 초지라온산부인과의원(안산 초지역) 등록 시드 — 멱등(upsert) 스크립트
 *
 * 실행:
 *   node --env-file=.env.local --import tsx/esm scripts/seed-cjraon.ts
 *   SEED_DRY=1 node --env-file=.env.local --import tsx/esm scripts/seed-cjraon.ts   (쓰지 않고 차이만)
 *
 * - regions: 경기 › 단원구(sigungu) › 원곡동(dong)을 upsert
 *   (경기는 운영 DB에 있다. 단원구·원곡동은 없다 — 2026-12-19 조회. 안산시 같은 "시" 단계는 두지 않는다 —
 *   분당구·팔달구처럼 구를 시도 바로 아래에 둔다)
 * - hospitals: 초지라온산부인과의원을 slug 기준 upsert, 산부인과 전문의 3명 포함
 * - 여러 번 실행해도 안전(존재하면 update, 없으면 create)
 *
 * 데이터 출처(2026-12-19 확인): cjraonobgy.co.kr 공식(아임웹 운영 사이트)
 *   - 주소·전화·진료시간: 꼬리말 + 홈 JSON-LD(MedicalClinic, openingHoursSpecification)
 *   - 의료진: /sub01_02 원장소개(본문이 이미지 — 이미지를 직접 읽었다)
 *   - 가까운 역: /sub01_04 오시는 길 이미지 "수인분당선, 4호선 초지역 1번 출구"
 *   - 자궁경부암 국가검진: /sub03_01 "국민건강보험 지정 자궁경부암 병원"(무료 국가검진 지정병원)
 *   - 장비: /sub01_03 장비소개
 *   (~/cjraon-website는 이전 작업 중인 사본이라 참고만 했다 — 값은 운영 사이트와 대조)
 *
 * 원칙 — 공식 사이트에서 확인되는 것만 쓴다.
 *   - 의료진 수: 원장소개 페이지는 3명(우은영·이경림·박정희)이다. 홈 JSON-LD는 아직 "전문의 2명"(우은영·이경림)이고
 *     진료안내 시간표 이미지는 "2과 박새미 원장"이라 사이트 안에서 서로 다르다. 의사 소개 페이지를 기준으로 했다.
 *   - 후기·별점: 구글맵에 장소가 없다(2026-12-19 Playwright 열람 — "초지라온산부인과의원"·"031-508-5453" 검색 모두
 *     다른 장소 또는 결과 없음). 런북 §11-1대로 rating 0 · reviewCount 0 · reviews [] — 지어내지 않는다.
 *     stage2Reviews는 false.
 *   - 인증 단계: stage3(산부인과 전문의 3명 — 원장소개), stage4(장비소개 페이지)만 근거가 있다.
 *     stage1(진료이력)은 2025년 개원(사이트 개설 2025-04, 저작권 표기 2025)이라 5년 운영 기준에 못 미쳐 false.
 *   - 진료 항목은 사이트 메뉴(여성질환·여성검진·임신/피임·웰빙클리닉) 기준으로 중립적으로만 적는다.
 *     분만·수술 결과, "과잉진료 없는 정직한"·"1:1"·"대학병원급" 같은 사이트 홍보 문구, 장비 브랜드명은 쓰지 않는다.
 *   - 동(dong): 공식 주소 문자열이 "…209-213호(원곡동)"이라 원곡동을 연결한다(역 이름은 초지역이지만 법정동은 원곡동).
 *   - 도보 시간: 사이트 표기가 없어 walkingMinutes를 비운다(상세 페이지는 값이 없으면 생략).
 *   - prices: 비급여 가격 미공개 — 빈 배열이면 상세 페이지에서 "진료문의하기" 노출(추정가 미조작).
 *   - tier=PREMIUM: 업시크릿 고객사(기존 7곳과 같게).
 */

import { getSeedPayload } from "./seed-payload";
import { upsertWithRefs } from "./upsert-with-refs";

async function main() {
  const payload = await getSeedPayload();

  console.log("• 지역(regions) upsert");
  // 시도는 이미 존재하지만 e2e 등 다른 환경에서도 부모가 보장되도록 함께 upsert(기존 값과 동일).
  await upsertWithRefs(payload, "regions", "경기", { slug: "경기", nameKr: "경기", nameEn: "Gyeonggi", level: "sido", parentSlug: "" });
  await upsertWithRefs(payload, "regions", "단원구", {
    slug: "단원구",
    nameKr: "단원구",
    nameEn: "Danwon-gu",
    level: "sigungu",
    parentSlug: "경기",
  });
  // 공식 주소 "화랑로 102 …(원곡동)" — 동 표기가 있으므로 연결한다. regions.slug는 전국 unique인데
  // 원곡동은 안산 단원구에만 있는 동 이름이다(안성 원곡면은 면).
  await upsertWithRefs(payload, "regions", "원곡동", {
    slug: "원곡동",
    nameKr: "원곡동",
    nameEn: "Wongok-dong",
    level: "dong",
    parentSlug: "단원구",
  });

  console.log("• 의원(hospitals) upsert — 초지라온산부인과의원");
  await upsertWithRefs(payload, "hospitals", "초지라온산부인과의원", {
    slug: "초지라온산부인과의원",
    nameKr: "초지라온산부인과의원",
    shortDescription: "초지역 1번 출구 · 여성 산부인과 전문의 진료 · 여성질환과 자궁경부암 국가검진",
    departmentSlug: "obstetrics",
    sidoSlug: "경기",
    regionSlug: "단원구",
    dongSlug: "원곡동",
    // 꼬리말 주소 그대로(JSON-LD streetAddress에는 "(원곡동)"이 빠져 있다)
    addressLine: "경기도 안산시 단원구 화랑로 102 e편한세상 초지역 센트럴포레 단지내상가 1동 209-213호(원곡동)",
    // 오시는 길 이미지 "수인분당선, 4호선 초지역 1번 출구". stations.ts에는 초지역이 서해선·수인선·안산과천선
    // (4호선 안산 구간의 이름)에 있다. 역 페이지는 nearestStationName으로 매칭한다.
    nearestStation: "수인분당선·4호선 초지역 1번 출구",
    nearestStationName: "초지역",
    // 도보 시간 표기 없음 → walkingMinutes 미기입
    tier: "PREMIUM",
    phone: "031-508-5453",
    // 후기·별점: 구글맵에 장소가 없다(2026-12-19 확인 — 병원명·전화번호 검색 결과에 이 의원이 없음).
    // 런북 §11-1 — 수집 불가·0건은 0으로 둔다. JSON-LD aggregateRating에는 어차피 넘기지 않는다(§11-5).
    rating: 0,
    reviewCount: 0,
    doctorCount: 3,
    tags: ["여성질환", "자궁경부암 검진", "임신·피임 상담", "질염·방광염", "자궁근종", "여성검진", "갱년기", "예방접종"],
    certification: {
      stage1History: false,
      stage1Detail: "",
      stage2Reviews: false,
      stage2Detail: "구글맵에 등록된 장소 없음(2026-12 확인) · 메디록 영수증·휴대폰 인증 후기는 수집 전",
      stage3Credentials: true,
      stage3Detail: "공식 사이트 원장소개 기준 산부인과 전문의 3명 진료",
      stage4Facility: true,
      stage4Detail: "공식 사이트 장비소개 기준 초음파 진단기 2대·임신확인 진단기·소변화학분석기·고압증기멸균기 등 운영",
      certifiedAt: "",
    },
    curationNote: {
      text: "초지역 1번 출구 인근 e편한세상 초지역 센트럴포레 단지내상가의 초지라온산부인과의원입니다. 여성 산부인과 전문의 3명이 진료하며, 질염·방광염·월경통·자궁근종 등 여성질환 진료와 자궁경부암 국가검진을 포함한 여성 검진, 임신 확인·피임 상담, 갱년기 진료, 예방접종을 운영합니다.",
      curatorName: "메디록 큐레이션팀",
      curatorTitle: "",
    },
    // 의료진 — cjraonobgy.co.kr/sub01_02 원장소개 이미지(2026-12-19). credentials는 "약력" 항목 그대로
    // (경력 → 학회 순, "前)"는 다른 시드와 같게 "전)"으로 적었다). 전문 영역 표기가 따로 없어 specialty는
    // 페이지 표기 "산부인과 전문의" 그대로 둔다.
    doctors: [
      {
        slug: "woo-eunyoung",
        nameKr: "우은영",
        title: "대표원장",
        specialty: "산부인과 전문의",
        credentials: [
          "가천대길병원 산부인과 레지던트 수료",
          "가천대길병원 산부인과 전문의",
          "가천대길병원 생식 내분비(난임 폐경 생리불순) 전임의",
          "가천대길병원 진료교수",
          "전) 송도허브여성병원 진료원장",
          "전) 배곧리움산부인과 진료원장",
          "대한산부인과학회 정회원",
          "대한산부인과 초음파학회 정회원",
          "대한산부인과 내분비학회 정회원",
          "대한폐경학회 정회원",
          "대한보조생식학회 정회원",
          "대한부인종양학회 정회원",
          "대한 비뇨부인과학회 정회원",
          "대한 피임 생식보건학회 정회원",
          "대한 여성성의학회 정회원",
          "대한 비만학회 정회원",
        ],
      },
      {
        slug: "lee-kyunglim",
        nameKr: "이경림",
        title: "원장",
        specialty: "산부인과 전문의",
        credentials: [
          "신촌세브란스병원 산부인과 레지던트 수료",
          "신촌세브란스병원 산부인과 전문의",
          "신촌세브란스병원 산부인과 부인종양 전임의",
          "전) 봄빛병원 원장",
          "대한산부인과학회 정회원",
          "대한산부인과초음파학회 정회원",
          "대한부인종양학회 정회원",
          "International Gynecologic Cancer Society 회원",
        ],
      },
      {
        slug: "park-junghee",
        nameKr: "박정희",
        title: "원장",
        specialty: "산부인과 전문의",
        credentials: [
          "가톨릭대학교 병원 산부인과 레지던트 수료",
          "가톨릭대학교 병원 산부인과 전문의",
          "전) 리즈네트워크 원장",
          "전) 인천 로앤 산부인과 원장",
          "대한산부인과학회 정회원",
          "대한산부인과 의사회 정회원",
          "대한산부인과내분비학회 정회원",
          "대한폐경학회 정회원",
          "대한피임생식보건학회 정회원",
        ],
      },
    ],
    // 비급여 진료가 미공개 — 빈 배열이면 상세 페이지에서 "진료문의하기" 노출(추정가 미조작).
    prices: [],
    // 구글맵 장소 없음 → 발췌 없음(지어내지 않는다). 상세 페이지는 ReviewsZeroState로 "후기 수집 상태"를 보인다.
    reviews: [],
    hours: {
      // 꼬리말·JSON-LD: 월~금 09:30–19:00(점심 13:00–14:00), 토 09:00–14:00(점심시간 없음). 일요일·공휴일은
      // 표기가 없어 미기입. 의사별 시간표(1과 수요일 오후 휴진, 2과 토요일 격주)는 의원 단위 시간에 담지 않는다.
      weekday: "월–금 09:30–19:00",
      saturday: "09:00–14:00",
      lunch: "13:00–14:00 (토요일 점심시간 없음)",
    },
  });

  console.log("\n✅ 초지라온산부인과의원 등록 완료");
  process.exit(0);
}

main().catch((err) => {
  console.error("❌ 시드 실패:", err);
  process.exit(1);
});
