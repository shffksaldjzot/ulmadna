// 견적서 올려서 공정별 비교 한 줄(2026-12-25) — 견적서를 손에 쥔 사람이 읽는 비용 글에서 물어보기 견적서 비교(/ask/new?report=1)로.
// 모양은 물어보기 한 줄(.nx-row-btn)과 같고, 글자는 실제 견적 비교 페이지의 같은 단추와 같다. 누른 횟수: next_step_click place=report_upload.
import Link from "next/link";
import NxIcon from "./NxIcon";

export default function NextReport() {
  return (
    <div className="nx nx-ask">
      <Link href="/ask/new?report=1" className="nx-row-btn" data-nx="report_upload">
        <NxIcon name="upload" size={18} className="nx-row-ico" />
        <span>견적서 올려서 공정별 비교</span>
        <NxIcon name="arrow" size={16} className="nx-row-arrow" />
      </Link>
    </div>
  );
}
