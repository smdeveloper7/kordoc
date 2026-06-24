/**
 * IRBlocks JSON → HWPX. RAG 출력(.rag.json: { blocks: IRBlock[] })을 HWPX로 생성.
 * preserve 모드(원본 부호 유지+들여쓰기), 폰트크기/굵게 보존, 표 12pt 고정.
 *
 * 사용:
 *   node --import tsx scripts/json-to-hwpx.ts <blocks.json> [출력.hwpx]
 *   node --import tsx scripts/json-to-hwpx.ts backend/rag_output/q4_현황통계.rag.json
 *
 * 입력 JSON: { blocks: [...] } 또는 [...] (블록 배열 직접)
 * 출력 미지정 시 입력명에서 .rag.json/.json 떼고 .hwpx
 */
import { blocksToHwpx } from "../src/index.js"
import type { IRBlock } from "../src/types.js"
import { readFileSync, writeFileSync, mkdirSync } from "fs"
import { dirname, resolve } from "path"

const inPath = process.argv[2]
const outPath = process.argv[3] ?? inPath?.replace(/\.(rag\.)?json$/i, "") + ".hwpx"

if (!inPath) {
  console.error("사용: node --import tsx scripts/json-to-hwpx.ts <blocks.json> [출력.hwpx]")
  process.exit(1)
}

const j = JSON.parse(readFileSync(resolve(inPath), "utf-8"))
const blocks: IRBlock[] = Array.isArray(j) ? j : j.blocks
if (!Array.isArray(blocks)) {
  console.error("JSON에서 blocks 배열을 찾을 수 없습니다 (객체면 .blocks, 또는 배열 직접)")
  process.exit(1)
}

const out = await blocksToHwpx(blocks, {
  gongmun: { preset: "보고서", numbering: "preserve" },
})

mkdirSync(dirname(resolve(outPath)), { recursive: true })
writeFileSync(resolve(outPath), Buffer.from(out))

const tables = blocks.filter((b) => b.type === "table").length
console.log(`✓ ${blocks.length}블록 (표 ${tables}개) → ${resolve(outPath)}`)
