/**
 * 닥터정리반의원(압구정로데오) 등록 시드 — 멱등(upsert) 스크립트
 *
 * 실행:
 *   npm run seed:liban
 *   (= node --env-file=.env.local --import tsx/esm scripts/seed-liban.ts)
 *   미리보기: SEED_DRY=1 node --env-file=.env.local --import tsx/esm scripts/seed-liban.ts
 *
 * - departments: 성형외과(plastic-surgery)를 먼저 upsert — ensurePlasticSurgery()
 * - regions: 서울(sido) · 강남구(sigungu) 보장 upsert(운영에 이미 있다 — 2026-12-19 조회, 기존 값과 동일)
 * - hospitals: 닥터정리반의원 1곳을 slug 기준 upsert, 소속 의사 1명(정연호 대표원장) 포함
 * - 여러 번 실행해도 안전(존재하면 update, 없으면 create)
 *
 * 데이터 출처(2026-12-19 확인): liban.kr 공식 — 시술 페이지 JSON-LD(MedicalClinic: 주소·전화·요일별 진료시간),
 * 푸터(주소·전화·진료시간·목/일 휴진), 의료진 소개 /about/doctor.php(경력·오시는 길).
 *
 * 원칙 — 공식 사이트에서 확인되는 것만 쓴다.
 *   - 진료과: 성형외과(plastic-surgery). 시술이 얼굴지방흡입·이중턱지방흡입·이중턱근육묶기(턱밑 절개)·실리프팅이고
 *     구글맵 업종도 "성형외과 클리닉"이다. **다만 공식 사이트에 "성형외과 전문의" 표기는 없다**(경력은
 *     연세대학교 의학과 졸업·강남 세브란스병원 수련의). 그래서 진료과는 "진료 분야"로만 쓰고, 어디에도
 *     전문의라고 적지 않는다. 인증 3단계(의료진)도 false다 — 메디록 3단계 기준이 전문의 자격이다.
 *   - 경력 연수: 사이트가 "20년 이상 임상경력"(의료진 소개·시술 페이지)과 "30년 동안 리프팅만"(유튜브 제목)을
 *     섞어 쓴다 → yearsExperience를 비우고 문구에도 연수를 쓰지 않는다.
 *   - 상호: JSON-LD name은 "닥터정리반의원", 푸터 상호와 구글맵은 "닥터정 리반의원"(띄어 씀). JSON-LD 기준으로 쓴다.
 *   - 전화: 사이트는 1833-8308(대표번호). 구글맵의 "02-1833-8308"은 지역번호가 붙은 오기다.
 *   - 동(dong): 주소에 동 표기가 없어 연결하지 않는다(추정 금지) — 구 단위로 연결.
 *   - 도보 시간: 사이트는 거리(450m)만 적어 walkingMinutes를 비운다.
 *   - 후기·별점: 구글맵 공개 집계를 rating/reviewCount에, 발췌 3건을 reviews[]에 출처 표기로 넣는다
 *     (예온·디오디·힐하우스와 같은 방식, 런북 §11). 메디록 자체 검증 후기가 아니라 각 리뷰는
 *     isReceiptVerified/isPhoneVerified=false이고 stage2Reviews도 false다.
 *     **JSON-LD aggregateRating에는 넘기지 않는다** — 런북 §11-5.
 *   - 쓰지 않은 것: "최초 발표"·"오직 리반에서만"·"트렌드 리더"·"블랙라벨"(제품사 등급)·상표 시술명
 *     (파워브이·민트실리프팅·실루엣소프트 등) — 홍보 문구·제품 브랜드라 소개 문구·인증 근거에 넣지 않는다.
 *   - tier=PREMIUM: 업시크릿 고객사(기존 7곳과 같다).
 */

import { ensurePlasticSurgery } from "./department-plastic-surgery";
import { getSeedPayload } from "./seed-payload";
import { upsertWithRefs } from "./upsert-with-refs";

async function main() {
  const payload = await getSeedPayload();

  // 성형외과 진료과가 먼저 있어야 department 관계가 걸린다(없으면 upsertWithRefs가 "매칭 실패"로 비운다).
  await ensurePlasticSurgery(payload);

  console.log("• 지역(regions) upsert");
  // 서울·강남구는 운영에 이미 있다 — e2e 등 다른 환경에서도 부모가 보장되도록 함께 upsert(기존 값과 동일).
  await upsertWithRefs(payload, "regions", "서울", {
    slug: "서울",
    nameKr: "서울",
    nameEn: "Seoul",
    level: "sido",
    parentSlug: "",
  });
  await upsertWithRefs(payload, "regions", "강남구", {
    slug: "강남구",
    nameKr: "강남구",
    nameEn: "Gangnam-gu",
    level: "sigungu",
    parentSlug: "서울",
  });

  console.log("• 의원(hospitals) upsert — 닥터정리반의원");
  await upsertWithRefs(payload, "hospitals", "닥터정리반의원", {
    slug: "닥터정리반의원",
    nameKr: "닥터정리반의원",
    shortDescription: "압구정로데오역 인근 · 대표원장 직접 진료 · 실리프팅·얼굴지방흡입·이중턱근육묶기",
    departmentSlug: "plastic-surgery",
    sidoSlug: "서울",
    regionSlug: "강남구",
    // 주소에 동 표기가 없어 동은 연결하지 않는다(추정 금지) — 구 단위로 연결
    addressLine: "서울특별시 강남구 압구정로 320, 4층 (극동Gallery)",
    // 의료진 소개 '오시는 길': "분당선 압구정로데오역 6번 출구 압구정파출소 방향 450m"
    //                         (3호선 압구정역 2번 출구 650m도 함께 안내).
    // stations.ts에 압구정로데오역은 노선 slug "분당선"으로 등록됨 → /hospitals/역/분당선/압구정로데오역
    nearestStation: "분당선 압구정로데오역 6번 출구",
    nearestStationName: "압구정로데오역",
    // walkingMinutes: 사이트가 도보 시간이 아니라 거리(450m)로 안내해 비운다.
    tier: "PREMIUM",
    phone: "1833-8308",
    // 평점·후기 출처: 구글맵 "닥터정 리반의원"(성형외과 클리닉, 압구정로 320 4층) 집계, 2026-12-19 확인.
    //   https://www.google.com/maps?cid=6355320683602651715 (구글맵 장소 1회 열람 — 검색어 "닥터정리반의원 서울 강남구 압구정로 320")
    // 메디록 자체 검증(영수증/전화) 후기가 아니므로 각 리뷰는 isReceiptVerified/isPhoneVerified=false.
    // JSON-LD aggregateRating에는 넘기지 않는다 — 런북 §11-5.
    rating: 5.0,
    reviewCount: 7,
    doctorCount: 1,
    tags: ["실리프팅", "얼굴지방흡입", "이중턱지방흡입", "이중턱근육묶기", "리프팅"],
    certification: {
      // 01 진료 이력 — 공식 사이트에 개원 연도·운영 이력 표기가 없다.
      stage1History: false,
      stage1Detail: "",
      stage2Reviews: false,
      stage2Detail:
        "구글맵 공개 후기 7개 중 3건 발췌 게시(2026-12 확인) · 메디록 영수증·휴대폰 인증 후기는 수집 전",
      // 03 의료진 — 메디록 기준(전문의 자격)에 맞는 근거가 사이트에 없다. 학력·학회 활동은 있다.
      stage3Credentials: false,
      stage3Detail: "공식 사이트 의료진 소개 기준 대표원장 1명 진료(연세대학교 의학과 졸업) · 전문의 자격은 확인 전",
      // 04 시설·장비 — 시술 페이지(JSON-LD MedicalProcedure.preparation·FAQ)의 "시술 전 초음파 검진",
      // 의료진 소개의 "상담부터 시술, 퇴원까지 모든 과정이 프라이빗 룸에서 진행" + 시설 사진 9장.
      stage4Facility: true,
      stage4Detail: "시술 전 초음파로 지방층 확인 · 상담부터 회복까지 개별 룸에서 진행(공식 사이트 기준)",
      certifiedAt: "",
    },
    curationNote: {
      text: "압구정로데오역 6번 출구에서 압구정파출소 방향으로 약 450m 거리의 닥터정리반의원입니다. 정연호 대표원장이 상담부터 시술 마무리까지 직접 진료합니다. 실리프팅과 얼굴·이중턱 지방흡입, 턱밑을 절개해 활경근을 모아 고정하는 이중턱근육묶기를 운영합니다. 시술 전 초음파로 지방층을 확인하고, 상담과 시술을 개별 룸에서 진행합니다.",
      curatorName: "메디록 큐레이션팀",
      curatorTitle: "",
    },
    // 의료진 — liban.kr/about/doctor.php 공식 소개(2026-12-19). credentials는 프로필 경력 항목 그대로.
    // yearsExperience는 비운다(사이트가 20년·30년을 섞어 씀). 국내외 학술 연자 발표는 '최초'·장비 브랜드가
    // 섞여 있어 옮기지 않았다(NOTES.md).
    doctors: [
      {
        slug: "jung-yeonho",
        nameKr: "정연호",
        title: "대표원장",
        specialty: "실리프팅·얼굴지방흡입·이중턱근육묶기",
        credentials: [
          "연세대학교 의학과 졸업",
          "연세의료원 강남 세브란스병원 수련의",
          "(전)티엘 성형외과 리프팅 센터 대표원장",
          "대한미용외과학회 정회원",
          "대한미용성형레이저학회 정회원",
          "대한지방성형학회 정회원",
          "대한의학레이저학회 정회원",
          "한국의료법학회 정회원",
          "Japan Society of Aesthetic Surgery member",
          "닥터정 리반의원 대표원장",
        ],
      },
    ],
    // 비급여 진료비는 /policy/pricing.php에 있으나 추정·발췌 없이 비운다 — 상세 페이지가 "진료문의하기" 노출.
    prices: [],
    // 구글맵 "닥터정 리반의원" 리뷰 발췌 (출처 표기, 메디록 미검증) — 2026-12-19 확인, 공개 7개 중 본문 5건 열람.
    // 제외: 솔재키(타 의료기관 비교 "공장형 병원과 달리"·권유·효과 단정), m k(효과 단정 "작아졌다").
    // visitedAt은 상대 날짜("1개월 전"·"4개월 전")를 확인일 기준 월로 환산(±1개월).
    reviews: [
      {
        id: "google-boram",
        rating: 5,
        // 첫 문장의 제품명(콜라겐 부스터 브랜드)은 빼고 이어지는 세 문장을 그대로 옮겼다.
        content:
          "처음 받아보는 시술이라 조금 긴장했는데 상담도 친절하게 해주시고 설명도 꼼꼼하게 해주셔서 좋았어요. 시술 전에 제 피부 상태에 맞춰 자세히 안내해 주셔서 안심하고 받을 수 있었습니다. 시술하는 동안에도 불편한 점은 없는지 계속 체크해 주셔서 편하게 받을 수 있었어요.",
        reviewerName: "보람 (Google)",
        visitedAt: "2026-11",
        isReceiptVerified: false,
        isPhoneVerified: false,
      },
      {
        id: "google-oh-jinkyung",
        rating: 5,
        // 첫 문장(외모 고민)과 끝의 감탄사·붓기 전망을 빼고, 마지막 문장 어미만 "들었어요"로 맺었다.
        content:
          "원래는 입술필러도 맞고 싶었는데 이미 있는 필러만으로도 충분하다해주셔서 덕분에 욕심도 안 부리고 말려주셔서 감사했어요. 턱끝필러도 너무 과하지않게 해주셔서 맘에 들었어요.",
        reviewerName: "오진경 (Google)",
        visitedAt: "2026-11",
        isReceiptVerified: false,
        isPhoneVerified: false,
      },
      {
        id: "google-sento",
        rating: 5,
        // 원문 한 문장 그대로(끝의 "!!^^"만 마침표로).
        content:
          "정원장님 실력이나 감각을 이미 경험해 봤던터라 이번에도 고민 없이 믿고 방문해서 얼굴실리프팅 수술을 받고 왔습니다.",
        reviewerName: "SENTO (Google)",
        visitedAt: "2026-08",
        isReceiptVerified: false,
        isPhoneVerified: false,
      },
    ],
    hours: {
      // JSON-LD openingHoursSpecification: 월·화·수·금 10:00–19:00, 토 10:00–16:00 / 푸터: "목요일, 일요일 휴진"
      weekday: "월·화·수·금 10:00–19:00 / 목 휴진",
      saturday: "10:00–16:00",
      // 일요일 휴진 → 미기입(다른 시드와 같다). 점심시간은 사이트에 표기가 없어 미기입.
    },
  });

  console.log("\n✅ 닥터정리반의원 등록 완료");
  process.exit(0);
}

main().catch((err) => {
  console.error("❌ 시드 실패:", err);
  process.exit(1);
});
