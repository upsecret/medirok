/**
 * 성형외과 진료과 — 2026-12-19 진성형외과·닥터정리반의원 등록 때 처음 생겼다.
 *
 * 운영 진료과 9개(치과·정형외과·안과·산부인과·피부과·내과·종합검진·심혈관·비뇨기과)는 초기 레거시 시드로
 * 들어갔고 이후 추가 경로가 없었다. 병원 시드가 지역을 스스로 upsert하는 것과 같은 방식으로,
 * 성형외과 병원 시드(seed-drchin.ts·seed-liban.ts)가 이 진료과를 먼저 upsert한다(멱등).
 * 코드 쪽은 `src/types/index.ts` DepartmentSlug와 `src/components/DepartmentIcon.tsx`에 같은 slug가 있다.
 */
import type { Payload } from "payload";
import { upsertWithRefs } from "./upsert-with-refs";

export const PLASTIC_SURGERY = {
  slug: "plastic-surgery",
  nameKr: "성형외과",
  nameEn: "Plastic Surgery",
  nameJp: "形成外科",
  hanja: "形",
  description: "눈·코·윤곽·리프팅 등 얼굴과 몸의 성형 진료",
  priority: 10,
} as const;

export async function ensurePlasticSurgery(payload: Payload): Promise<void> {
  console.log("• 진료과(departments) upsert — 성형외과");
  await upsertWithRefs(payload, "departments", PLASTIC_SURGERY.slug, { ...PLASTIC_SURGERY });
}
