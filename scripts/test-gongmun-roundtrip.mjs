// 두 생성 경로 비교 테스트 (코드 수정 없음, 기존 구현만 사용)
//  1) parse → markdown → markdownToHwpx(gongmun)
//  2) parse → blocks   → blocksToHwpx(gongmun)
import { readFileSync, writeFileSync, mkdirSync } from "node:fs"
import { parse, markdownToHwpx, blocksToHwpx } from "../dist/index.js"

const CASES = [
  { tag: "ex1",  src: "data/의정지원/예시1 (서비스센터)/[답변양식]1번_재외동포서비스지원센터_250930_김건_만족도 조사 관련 자료요청.hwp" },
  { tag: "ex10", src: "data/의정지원/예시10 (대변인)/[답변양식]대변인실_250923_안철수 의원_홍보 용역 관련.hwp" },
  { tag: "merged", src: "data/의정지원/예시10 (대변인)/재외동포청 홍보용역 월별성과지표/2025년 재외동포청 SNS 운영 및 관리 용역 월간 보고서 (8월).hwp" },
]
const OUTDIR = "data/_out"
const PRESET = "official"
mkdirSync(OUTDIR, { recursive: true })

const countTbl = (xml) => (xml.match(/<hp:tbl\b/g) || []).length
const countCellSpan = (xml) => {
  let m = 0
  for (const s of xml.match(/<hp:cellSpan colSpan="(\d+)" rowSpan="(\d+)"/g) || []) {
    const [, c, r] = /colSpan="(\d+)" rowSpan="(\d+)"/.exec(s)
    if (+c > 1 || +r > 1) m++
  }
  return m
}
const sectionXml = async (hwpxBytes, name) => {
  const { default: JSZip } = await import("jszip")
  const zip = await JSZip.loadAsync(Buffer.from(hwpxBytes))
  return zip.file("Contents/section0.xml").async("string")
}

for (const { tag, src } of CASES) {
  console.log(`\n======== ${tag} ========`)
  const res = await parse(readFileSync(src))
  if (!res.success) { console.error("parse 실패:", res.error); continue }

  // 원본 blocks의 병합셀 통계
  let srcTbl = 0, srcMerged = 0
  for (const b of res.blocks ?? []) if (b.type === "table") {
    srcTbl++
    for (const row of b.table?.cells ?? b.cells ?? []) for (const c of row ?? [])
      if ((c.colSpan ?? 1) > 1 || (c.rowSpan ?? 1) > 1) srcMerged++
  }
  const htmlTbl = (res.markdown.match(/<table/g) || []).length
  const gfmTbl = (res.markdown.match(/^\|.*\|$/gm) || []).length

  writeFileSync(`${OUTDIR}/${tag}.parsed.md`, res.markdown ?? "")
  writeFileSync(`${OUTDIR}/${tag}.parsed.blocks.json`, JSON.stringify(res.blocks, null, 2))

  const out1 = await markdownToHwpx(res.markdown, { gongmun: { preset: PRESET } })
  const out2 = await blocksToHwpx(res.blocks, { gongmun: { preset: PRESET } })
  writeFileSync(`${OUTDIR}/${tag}_case1_from_markdown.hwpx`, Buffer.from(out1))
  writeFileSync(`${OUTDIR}/${tag}_case2_from_blocks.hwpx`, Buffer.from(out2))

  const x1 = await sectionXml(out1), x2 = await sectionXml(out2)
  console.log("원본 blocks:", { 표: srcTbl, 병합셀: srcMerged })
  console.log("markdown 표현:", { "HTML<table>": htmlTbl, "GFM행": gfmTbl })
  console.log("case1(markdown→hwpx):", { 표: countTbl(x1), 병합셀: countCellSpan(x1), bytes: out1.byteLength })
  console.log("case2(blocks→hwpx)  :", { 표: countTbl(x2), 병합셀: countCellSpan(x2), bytes: out2.byteLength })
}
