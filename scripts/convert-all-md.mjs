// data/ 안의 모든 문서를 markdown으로 변환해 data/_md/ 아래 같은 구조로 저장
import { readFileSync, writeFileSync, mkdirSync } from "node:fs"
import { dirname, join } from "node:path"
import { execSync } from "node:child_process"
import { parse } from "../dist/index.js"

const ROOT = "data/의정지원"
const OUT = "data/_md"
const exts = /\.(hwp|hwpx|pdf|xlsx|docx)$/i
const files = execSync(`find "${ROOT}" -type f`).toString().trim().split("\n")
  .filter(f => exts.test(f))

let ok = 0, fail = 0
const rows = []
for (const f of files) {
  let status, blocks = "", tbl = "", chars = ""
  try {
    const r = await parse(readFileSync(f))
    if (r.success) {
      const dst = join(OUT, f.slice(ROOT.length + 1)).replace(exts, ".md")
      mkdirSync(dirname(dst), { recursive: true })
      writeFileSync(dst, r.markdown ?? "")
      ok++; status = "OK"
      blocks = String(r.blocks?.length ?? 0)
      tbl = String((r.blocks ?? []).filter(b => b.type === "table").length)
      chars = String((r.markdown ?? "").length)
    } else {
      fail++; status = "FAIL"; chars = (r.error || "").slice(0, 40)
    }
  } catch (e) {
    fail++; status = "ERR"; chars = e.message.slice(0, 40)
  }
  rows.push({ status, blocks, tbl, chars, file: f.slice(ROOT.length + 1) })
}

// 결과 표 출력
console.log("status blocks tbl chars  file")
for (const r of rows)
  console.log(`${r.status.padEnd(6)} ${r.blocks.padStart(6)} ${r.tbl.padStart(3)} ${String(r.chars).padStart(6)}  ${r.file}`)
console.log(`\n총 ${files.length}개 → 성공 ${ok} / 실패 ${fail}  (출력: ${OUT}/)`)
