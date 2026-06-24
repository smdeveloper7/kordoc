// 테두리 렌더링 방식 여러 개를 각각 다른 HWPX로 저장 (한컴에서 어느 게 보이는지 확인용)
import fs from "fs"
import path from "path"
import JSZip from "jszip"
import { blocksToHwpx } from "../dist/index.js"

const OUT = "output/테두리실험"
fs.mkdirSync(OUT, { recursive: true })

// 1) 베이스: 1×1 표 + 텍스트
const blocks = [
  { type: "paragraph", text: "표 위 문단" },
  { type: "table", table: { rows: 1, cols: 1, hasHeader: false, cells: [[{ text: "테두리 테스트 셀", colSpan: 1, rowSpan: 1 }]] } },
]
const baseBuf = Buffer.from(await blocksToHwpx(blocks))
const baseZip = await JSZip.loadAsync(baseBuf)
const baseHeader = await baseZip.file("Contents/header.xml").async("string")
const baseSection = await baseZip.file("Contents/section0.xml").async("string")
const fileNames = Object.keys(baseZip.files)

const hasHc = /<hh:head\b[^>]*xmlns:hc=/.test(baseHeader)
console.log("xmlns:hc 선언:", hasHc ? "있음" : "없음")

// borderFills 블록 교체 + section의 borderFillIDRef 매핑 후 저장
async function save(name, borderFillsXml, cellRef, { injectHc = false } = {}) {
  let header = baseHeader.replace(/<hh:borderFills[\s\S]*?<\/hh:borderFills>/, borderFillsXml)
  if (injectHc && !/xmlns:hc=/.test(header)) {
    header = header.replace(/<hh:head\b/, `<hh:head xmlns:hc="http://www.hancom.co.kr/hwpml/2011/core"`)
  }
  // section: 표/셀의 borderFillIDRef="1" → cellRef
  const section = baseSection.replace(/borderFillIDRef="1"/g, `borderFillIDRef="${cellRef}"`)

  const out = new JSZip()
  out.file("mimetype", "application/hwp+zip", { compression: "STORE" })
  for (const k of fileNames) {
    if (k === "mimetype") continue
    if (k === "Contents/header.xml") { out.file(k, header); continue }
    if (k === "Contents/section0.xml") { out.file(k, section); continue }
    const f = baseZip.file(k)
    if (f && !f.dir) out.file(k, await f.async("uint8array"))
  }
  const buf = await out.generateAsync({ type: "nodebuffer" })
  fs.writeFileSync(path.join(OUT, name + ".hwpx"), buf)
  console.log("저장:", name + ".hwpx")
}

const SLASH = `<hh:slash type="NONE" Crooked="0" isCounter="0"/><hh:backSlash type="NONE" Crooked="0" isCounter="0"/>`
const sides = (type, w) => `<hh:leftBorder type="${type}" width="${w}" color="#000000"/><hh:rightBorder type="${type}" width="${w}" color="#000000"/><hh:topBorder type="${type}" width="${w}" color="#000000"/><hh:bottomBorder type="${type}" width="${w}" color="#000000"/>`
const diag = `<hh:diagonal type="SOLID" width="0.1 mm" color="#000000"/>`

// ── 변형 1: 1-based, 위치1 = SOLID (id=0 제거). 셀 ref "1" → 위치1 = SOLID
await save("V1_1based_pos1solid",
  `<hh:borderFills itemCnt="1"><hh:borderFill id="1" threeD="0" shadow="0" centerLine="NONE" breakCellSeparateLine="0">${SLASH}${sides("SOLID","0.4 mm")}${diag}</hh:borderFill></hh:borderFills>`,
  "1")

// ── 변형 2: 1-based, id1=NONE id2=SOLID. 셀 ref "2" (진짜 한컴식: 첫 fill은 NONE, 테두리는 상위 id)
await save("V2_id1none_id2solid_ref2",
  `<hh:borderFills itemCnt="2"><hh:borderFill id="1" threeD="0" shadow="0" centerLine="NONE" breakCellSeparateLine="0">${SLASH}${sides("NONE","0.1 mm")}${diag}</hh:borderFill><hh:borderFill id="2" threeD="0" shadow="0" centerLine="NONE" breakCellSeparateLine="0">${SLASH}${sides("SOLID","0.4 mm")}${diag}</hh:borderFill></hh:borderFills>`,
  "2")

// ── 변형 3: fillBrush 포함 (hc 네임스페이스 주입)
await save("V3_fillbrush_ref2",
  `<hh:borderFills itemCnt="2"><hh:borderFill id="1" threeD="0" shadow="0" centerLine="NONE" breakCellSeparateLine="0">${SLASH}${sides("NONE","0.1 mm")}${diag}<hc:fillBrush><hc:winBrush faceColor="none" hatchColor="#FF000000" alpha="0"/></hc:fillBrush></hh:borderFill><hh:borderFill id="2" threeD="0" shadow="0" centerLine="NONE" breakCellSeparateLine="0">${SLASH}${sides("SOLID","0.4 mm")}${diag}<hc:fillBrush><hc:winBrush faceColor="none" hatchColor="#FF000000" alpha="0"/></hc:fillBrush></hh:borderFill></hh:borderFills>`,
  "2", { injectHc: true })

// ── 변형 4: 두껍게 1mm (현재 구조 그대로, 굵기만) — "너무 얇아서"인지 배제
await save("V4_thick1mm_ref1",
  `<hh:borderFills itemCnt="2"><hh:borderFill id="0" threeD="0" shadow="0" centerLine="NONE" breakCellSeparateLine="0">${SLASH}${sides("NONE","0.1 mm")}${diag}</hh:borderFill><hh:borderFill id="1" threeD="0" shadow="0" centerLine="NONE" breakCellSeparateLine="0">${SLASH}${sides("SOLID","1 mm")}${diag}</hh:borderFill></hh:borderFills>`,
  "1")

// ── 변형 5: 진짜 한컴식 — centerLine 숫자 안 쓰고, fillBrush + 1based + 높은 id 참조처럼 (id1=NONE,id2..id5 채우고 id5=SOLID, ref5)
await save("V5_higherid_ref3",
  `<hh:borderFills itemCnt="3"><hh:borderFill id="1" threeD="0" shadow="0" centerLine="NONE" breakCellSeparateLine="0">${SLASH}${sides("NONE","0.1 mm")}${diag}</hh:borderFill><hh:borderFill id="2" threeD="0" shadow="0" centerLine="NONE" breakCellSeparateLine="0">${SLASH}${sides("NONE","0.1 mm")}${diag}</hh:borderFill><hh:borderFill id="3" threeD="0" shadow="0" centerLine="NONE" breakCellSeparateLine="0">${SLASH}${sides("SOLID","0.5 mm")}${diag}</hh:borderFill></hh:borderFills>`,
  "3")

console.log("\n완료 →", OUT)
