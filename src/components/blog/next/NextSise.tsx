// 실제 견적 비교 카드(2026-12-22) — /sise 모아 보기와 같은 카드(SiseCard), 값은 시세 자료 파일에서 읽는다.
// 공개 전인 칸은 빠진다. 카드가 2장이면 2칸으로 나눈다(빈 칸이 남지 않게, 2026-12-25).
import SiseCard from "@/components/sise/SiseCard";
import { publishedPages } from "@/lib/sise/data";

export default function NextSise({ slugs }: { slugs: string[] }) {
  const all = publishedPages();
  const cards = slugs.map((s) => all.find((p) => p.slug === s)).filter((p): p is (typeof all)[number] => !!p);
  if (cards.length === 0) return null;
  return (
    <ul className={`nx nx-sise not-prose grid ${cards.length === 2 ? "grid-cols-2" : "grid-cols-3"} gap-2 sm:gap-3`} aria-label="실제 견적 비교">
      {cards.map((p) => (
        <li key={p.slug}>
          <SiseCard p={p} compact data-nx="sise_card" data-nx-to={p.slug} />
        </li>
      ))}
    </ul>
  );
}
