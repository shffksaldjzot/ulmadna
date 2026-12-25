// 길잡이 띠(2026-12-22) — 번호 붙은 걸음, 지금 글이 몇 번째인지 표시하고 바로 다음 걸음을 가장 눈에 띄게.
// 걸음 목록은 lib/blog-next-steps.ts NEXT_PATHS.
import Link from "next/link";
import { NEXT_PATHS } from "@/lib/blog-next-steps";
import NxIcon from "./NxIcon";

export default function PathStrip({ path, slug }: { path: string; slug: string }) {
  const def = NEXT_PATHS[path];
  if (!def) return null;
  const cur = def.steps.findIndex((s) => s.href === `/blog/${slug}`);
  return (
    <nav className="nx nx-path" aria-label={def.title}>
      <div className="nx-path-head">
        <NxIcon name="route" size={18} />
        <span>{def.title}</span>
      </div>
      {/* 걸음 수만큼 칸을 나눈다(기본 css 는 6칸 — 반셀프 길). 이은 선 끝 = 첫·끝 칸 가운데 */}
      <ol
        className="nx-steps"
        style={def.steps.length === 6 ? undefined : ({ gridTemplateColumns: `repeat(${def.steps.length},1fr)`, "--nx-edge": `${50 / def.steps.length}%` } as React.CSSProperties)}
      >
        {def.steps.map((s, i) => {
          const state = i === cur ? "cur" : i === cur + 1 ? "next" : i < cur ? "done" : "";
          const inner = (
            <>
              <span className="nx-step-num">{i + 1}</span>
              <span className="nx-step-lab">{s.label}</span>
            </>
          );
          return (
            <li key={s.href} className={"nx-step" + (state ? ` is-${state}` : "")}>
              {i === cur ? (
                <span className="nx-step-in" aria-current="page">{inner}</span>
              ) : (
                <Link href={s.href} className="nx-step-in" data-nx="path_step" data-nx-to={String(i + 1)}>
                  {inner}
                </Link>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
