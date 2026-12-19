/**
 * KD스타피부과의원(서울 강동구 고덕, starderm.co.kr) 등록 시드 — 멱등(upsert) 스크립트
 *
 * 실행:
 *   node --env-file=.env.local --import tsx/esm scripts/seed-starderm.ts
 *   SEED_DRY=1 node --env-file=.env.local --import tsx/esm scripts/seed-starderm.ts   # 쓰지 않고 차이만
 *   (package.json `seed:starderm`은 메인 세션이 추가한다 — 공유 파일)
 *
 * - regions: 서울 · 강동구 는 운영 DB에 이미 있다(2026-12-19 조회: 강동구 id 42, parent 서울). e2e 등
 *   다른 환경에서도 부모가 보장되도록 기존 값 그대로 upsert만 한다. 새 지역은 없다.
 * - hospitals: kd스타피부과의원 1건 + 의료진 1명(윤우진 대표원장, doctors 컬렉션 승격)
 * - 여러 번 실행해도 안전(존재하면 update, 없으면 create)
 *
 * 이름 — 공식 사이트 바닥글 "상호명: KD스타피부과의원"(옛 XE 사이트도 같다), JSON-LD MedicalClinic.name,
 *   입구 간판 "KD 스타피부과의원". 도메인·옛 브랜드 "스타덤(starderm)"과 JSON-LD alternateName
 *   "고덕 스타피부과"는 다른 표기다. 구글맵·카카오맵·모두닥·굿닥은 "스타피부과의원"으로 등록돼 있다.
 * slug — 이름에서 공백을 뺀 "KD스타피부과의원"이지만 Hospitals beforeChange 훅이 slug를 소문자로 바꾼다.
 *   그대로 넘기면 저장은 "kd스타피부과의원", 다음 실행의 slug 조회는 "KD…"라 빗나가 중복 생성(unique 위반)이
 *   난다. 그래서 처음부터 소문자로 쓴다.
 *
 * 데이터 출처(2026-12-19 확인):
 *   - 공식 사이트 https://starderm.co.kr — JSON-LD(MedicalClinic: 이름·전화·주소), /about(의료진 약력·학력·
 *     자격, 진료 안내), 홈(진료 분야). JSON-LD에 요일별 진료시간(openingHours)은 없다.
 *   - 진료시간·가까운 역은 사이트 본문 표기가 병원 공지와 어긋나 병원 공지를 따랐다(아래 hours·nearestStation 주석).
 *
 * 원칙 — 공식 사이트에서 확인되는 것만 쓴다.
 *   - 후기·별점: 구글맵 공개 집계를 rating/reviewCount에, 발췌를 reviews[]에 출처 표기로 넣는다(런북 §11).
 *     메디록 자체 검증 후기가 아니라 isReceiptVerified/isPhoneVerified=false, stage2Reviews=false.
 *     JSON-LD aggregateRating에는 넘기지 않는다(런북 §11-5).
 *     홈의 "KD STAR BEST REVIEW" 카드는 사이트에 "실제 후기가 들어갈 자리입니다"라고 적힌 샘플이라 쓰지 않는다.
 *   - 인증 단계: stage3(피부과 전문의)만 근거가 있다. stage1(진료이력)은 개원 연도 등 근거가 사이트에 없고,
 *     stage4(시설·장비)는 힐하우스와 같이 영업 확인 후 올린다. 사이트 자체 수치("24종 의료 장비")·장비 브랜드는 쓰지 않는다.
 *   - 동(dong): 공식 주소에 동 표기가 없어 연결하지 않는다(구글맵은 "고덕동"이라 적지만 추정 금지).
 *   - prices: [] — 사이트가 "가격 문의"다. 이벤트 할인 문구도 쓰지 않는다.
 *   - tier=PREMIUM: 업시크릿 고객사(기존 7곳과 같음).
 */

import { getSeedPayload } from "./seed-payload";
import { upsertWithRefs } from "./upsert-with-refs";

async function main() {
  const payload = await getSeedPayload();

  console.log("• 지역(regions) upsert — 서울 › 강동구 (운영에 이미 있음, 같은 값)");
  await upsertWithRefs(payload, "regions", "서울", { slug: "서울", nameKr: "서울", nameEn: "Seoul", level: "sido", parentSlug: "" });
  await upsertWithRefs(payload, "regions", "강동구", {
    slug: "강동구",
    nameKr: "강동구",
    nameEn: "Gangdong-gu",
    level: "sigungu",
    parentSlug: "서울",
  });

  console.log("• 의원(hospitals) upsert — KD스타피부과의원");
  await upsertWithRefs(payload, "hospitals", "kd스타피부과의원", {
    slug: "kd스타피부과의원",
    nameKr: "KD스타피부과의원",
    shortDescription: "고덕 그라시움 상가 · 상일동역 1번 출구 근처 · 피부과 전문의 진료 · 색소·흉터·피부질환과 안티에이징",
    departmentSlug: "dermatology",
    sidoSlug: "서울",
    regionSlug: "강동구",
    // 공식 주소(JSON-LD)에 동 표기가 없어 동은 연결하지 않는다(추정 금지) — 구 단위로 연결
    addressLine: "서울특별시 강동구 고덕로 353 그라시움 근생 종합 1상가 3층 301호",
    // ⚠ 새 사이트 /about 본문은 "5호선 고덕역 1번 출구"라고 적지만 병원 공지가 다르다.
    //   - 병원이 직접 운영하던 옛 사이트(kdstarderm.cafe24.com/information): "지하철 5호선 상일동역 1번 출구 근처",
    //     "상일동역 1번 출구로 나온 뒤 … 건물 3층"
    //   - 좌표(카카오맵): 의원 37.55677,127.16441 ↔ 상일동역 약 130m · 고덕역 약 920m. 굿닥 133m·모두닥 140m.
    //   새 사이트 본문은 레퍼런스 템플릿 문구(진료시간도 틀림)라 병원 공지를 따랐다. 도보 시간 표기가 없어 walkingMinutes는 비운다.
    //   stations.ts: 5호선 "상일동역"(slug 상일동역) — 이름이 정확히 같아야 역 페이지에 걸린다.
    nearestStation: "5호선 상일동역 1번 출구",
    nearestStationName: "상일동역",
    tier: "PREMIUM",
    phone: "02-3013-3301",
    // 평점·후기 출처: 구글맵 "스타피부과의원"(웹사이트 starderm.co.kr · 전화 02-3013-3301로 같은 곳 확인) 집계,
    // 2026-12-19 확인 — ★3.0 · 리뷰 2개. 2건 중 ★1 후기(3년 전)는 비급여 금액 언급이라 선별 규칙(§11-3 가격)으로 뺐고,
    // ★5 후기(6년 전)만 마지막 권유 문장("…여기로!!!")을 빼고 발췌했다. 집계 3.0이 혼합을 드러낸다.
    // 메디록 자체 검증 후기가 아니므로 isReceiptVerified/isPhoneVerified=false. JSON-LD aggregateRating에는 넘기지 않는다.
    rating: 3.0,
    reviewCount: 2,
    doctorCount: 1,
    tags: ["안티에이징", "리프팅", "색소", "흉터", "여드름", "피부질환", "필러", "주름", "모공", "스킨부스터"],
    certification: {
      stage1History: false,
      stage1Detail: "",
      stage2Reviews: false,
      stage2Detail: "구글맵 공개 후기 2개 중 1건 발췌 게시(2026-12 확인) · 메디록 영수증·휴대폰 인증 후기는 수집 전",
      stage3Credentials: true,
      stage3Detail: "공식 사이트 의료진 소개 기준 피부과 전문의 1명(대표원장) 진료",
      stage4Facility: false,
      stage4Detail: "",
      certifiedAt: "",
    },
    curationNote: {
      text: "강동구 고덕 그라시움 상가 3층, 5호선 상일동역 1번 출구 근처의 KD스타피부과의원입니다. 서울아산병원 피부과에서 전공의·전임의·임상 교수를 지낸 피부과 전문의 윤우진 대표원장이 진료합니다. 리프팅·주름·모공 등 안티에이징과 색소·흉터·여드름 진료, 아토피·건선·백반증 같은 피부질환 진료를 운영합니다.",
      curatorName: "메디록 큐레이션팀",
      curatorTitle: "",
    },
    // 의료진 — starderm.co.kr/about 공식 소개(2026-12-19). credentials는 "약력"·"학력"·"자격 및 면허"(피부과 전문의) 그대로.
    // 피부과 전문의 근거: /about "자격 및 면허 — 대한민국 피부과 전문의", JSON-LD Person.description "피부과 전문의, 의학박사",
    // 제1저자 논문(Sci Rep 2016, PMID 26814135) 소속 = 울산대 의대 서울아산병원 피부과(Woo Jin Yun).
    // slug는 사이트 영문 표기 "Dr. Yoon Woo-jin"을 따랐다(운영 doctors에 yoon-woojin·yun-woojin 없음, 2026-12-19).
    // "의료 기기 및 치료법 개발 및 자문" 항목은 장비·제품 브랜드 강연·자문이라 넣지 않았다.
    doctors: [
      {
        slug: "yoon-woojin",
        nameKr: "윤우진",
        title: "대표원장",
        specialty: "피부과 전문의 · 의학박사",
        credentials: [
          "서울아산병원 피부과 전공의",
          "서울아산병원 피부과 전임의",
          "서울아산병원 피부과 임상 교수",
          "미국의사자격증 (ECFMG Certificate)",
          "미시간대학교 피부과 단기연수",
          "리더스피부과 원장",
          "클린업피부과 원장",
          "더성형외과 원장",
          "울산대학교 의과대학 의학박사",
          "울산대학교 의과대학 의학석사",
          "울산대학교 의과대학 의학과 의학사",
          "대한민국 피부과 전문의",
        ],
      },
    ],
    // 비급여 진료가 미공개("가격 문의") — 빈 배열이면 상세 페이지에서 "진료문의하기" 노출(추정가 미조작).
    prices: [],
    // 구글맵 "스타피부과의원" 리뷰 발췌 (출처 표기, 메디록 미검증). visitedAt은 "6년 전"을 확인일 기준으로 환산(연 단위 표기라 오차가 크다).
    reviews: [
      {
        id: "google-kyung-kim",
        rating: 5,
        content:
          // 원문 그대로(띄어쓰기만 손봄) + 마지막 권유 문장 삭제
          "피부가 약하고 예민해 잡티 제거가 망설여졌는데 다양한 장비가 구비되어 있고 불필요한 치료는 권하지 않는다는 리뷰 글을 보고 방문했습니다. 출산 후 기미 및 칙칙해진 피부로 인해 맞춤형 피부 솔루션을 제공해 주고 부드럽게 마사지하듯이 부드러운 손길로 색소 제거를 해 주셨습니다. 또 방문할 의사가 있습니다.",
        reviewerName: "Kyung Kim (Google)",
        visitedAt: "2020-12",
        isReceiptVerified: false,
        isPhoneVerified: false,
      },
    ],
    // ⚠ 새 사이트 /about·홈 본문("평일 10:00–19:00 · 토 09:00–14:00 · 점심 13:00–14:00")은 병원 공지와 다르다.
    //   병원이 관리자에서 올린 2026년 11월·12월 진료안내 팝업(사이트 홈 노출)이 둘 다
    //   "화·금 10:00–20:00 / 월·목 10:00–19:30 / 토요일 09:00–16:00"이고 수요일이 빠져 있다
    //   (11월은 수요일 전부, 12월은 2·9·16일 휴진 표시). 옛 사이트 진료시간 안내도 같은 시간 + "수요일·일요일 휴진 및 공휴일 휴진".
    //   → 병원 공지를 따른다. 점심시간은 새 사이트 13:00–14:00 ↔ 옛 사이트 13:00–14:30(토 13:00–13:30)이 달라 미기입
    //   (상세 페이지가 lunch를 그리지 않는다). 일요일·공휴일 휴진 → 미기입.
    hours: {
      weekday: "월·목 10:00–19:30 / 화·금 10:00–20:00 / 수 휴진",
      saturday: "09:00–16:00",
    },
  });

  console.log("\n✅ KD스타피부과의원 등록 완료");
  process.exit(0);
}

main().catch((err) => {
  console.error("❌ 시드 실패:", err);
  process.exit(1);
});
