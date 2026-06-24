/**
 * IR 재생성 (preserve 모드) — HWP/HWPX → 파싱 → blocksToHwpx 재생성.
 * 원본 부호(□ ㅇ ○) 유지 + 들여쓰기, block.style 폰트크기/굵게 보존, 표 12pt 고정.
 *
 * 사용:
 *   node --import tsx scripts/regen-preserve.ts <입력파일> [출력파일.hwpx]
 *   node --import tsx scripts/regen-preserve.ts "data/의정지원/예시3 (...)/x.hwp" out.hwpx
 *
 * 출력 미지정 시 입력명 + ".regen.hwpx"
 */
import { parse, blocksToHwpx } from "../src/index.js"
import { readFileSync, writeFileSync, mkdirSync } from "fs"
import { dirname, resolve } from "path"

const inPath = process.argv[2]
const outPath = process.argv[3] ?? inPath?.replace(/\.[^.]+$/, "") + ".regen.hwpx"

if (!inPath) {
  console.error("사용: node --import tsx scripts/regen-preserve.ts <입력파일> [출력.hwpx]")
  process.exit(1)
}

const buf = readFileSync(resolve(inPath))
const r = await parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer)
if (!r.success) {
  console.error("파싱 실패:", r.error)
  process.exit(1)
}

const out = await blocksToHwpx(r.blocks, {
  gongmun: { preset: "보고서", numbering: "preserve" },
})

mkdirSync(dirname(resolve(outPath)), { recursive: true })
writeFileSync(resolve(outPath), Buffer.from(out))

const tables = r.blocks.filter((b) => b.type === "table").length
const styled = r.blocks.filter((b) => b.style).length
console.log(`✓ ${r.blocks.length}블록 (표 ${tables}개, 폰트스타일 ${styled}개) → ${resolve(outPath)}`)
