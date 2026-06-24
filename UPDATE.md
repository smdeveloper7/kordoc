# UPDATE — 변경 내용 · 파싱/생성 흐름 정리

이 문서는 이번 작업에서 기존 kordoc 코드 대비 **무엇을 바꿨는지**, 그리고 **전체 파싱 흐름과 생성 흐름**을 정리한 것이다.
markdownToHwpx
---

## 1. 기존 코드 대비 변경 내용

### 변경 파일

| 파일 | 변경 | 비고 |
|---|---|---|
| `src/hwpx/generator.ts` | +188 / −24 | 핵심 변경 (생성기) |
| `src/index.ts` | export 1줄 | `blocksToHwpx` 공개 |
| `scripts/border-variants.mjs` | 신규 | 테두리 렌더 방식 실험용 (코어 아님) |

### 1-A. 신규 기능 — `blocksToHwpx` (IRBlock[] → HWPX, 병합셀 보존)

기존에는 새 HWPX를 만드는 입구가 `markdownToHwpx`(마크다운 → HWPX) 하나뿐이었다. 마크다운(GFM)은 **병합셀(colSpan/rowSpan)을 표현하지 못해**, 병합표가 평탄화되는 한계가 있었다.

- **`blocksToHwpx(blocks, options?)`** 신규 export
  - `parse()` 결과의 `result.blocks`(IRBlock[])를 **마크다운을 거치지 않고** 바로 HWPX로 변환
  - 표의 `colSpan/rowSpan`을 `<hp:cellSpan>`으로 **직접 보존** → 병합표 유지
  - 검증: 답변양식 16개 라운드트립에서 병합셀 수 1:1 보존 (예시10 보고서 최대 30개 병합 포함)
- 내부 신규 함수
  - `generateTableFromIR(table, theme)` — IRTable을 병합 그리드(커버리지 계산 포함)로 렌더, 가려진 셀 스킵
  - `irBlocksToSectionXml(blocks, theme, gongmun)` — IRBlock[] → 섹션 XML
  - `buildPrvTextIR(blocks)` — IR 기반 미리보기 텍스트
  - `assembleHwpx(...)` — zip 패키징을 헬퍼로 추출 (`markdownToHwpx`/`blocksToHwpx` 공용)

### 1-B. 표 셀 내 줄바꿈 — `<br>` → 여러 문단

기존 `generateTable`은 셀을 1개 문단으로만 렌더해, 셀 안 줄바꿈(`<br>`)이 **글자 그대로** 노출됐다.

- 셀 텍스트의 `<br>`(`<br>`, `<br/>`, `<br />`)을 **같은 셀 subList 안 여러 `<hp:p>`**로 분리
- 결과: **한 칸(외곽 테두리만) + 내부 줄바꿈**이 깔끔하게 표현됨 (내부 칸선 없음)
- `markdownToHwpx`/`blocksToHwpx` 양쪽 표에 모두 적용

### 1-C. 표 테두리 렌더 버그 수정 (잠복 버그)

**기존 코드로 만든 표는 한컴에서 테두리가 렌더되지 않았다.** 진짜 한컴 HWPX와 대조 + 실험(V1~V5)으로 원인을 규명해 수정했다.

| 항목 | 기존 (렌더 실패) | 수정 후 (정상) |
|---|---|---|
| **borderFill id 번호** | `id=0`부터 (id=0, id=1) | **`id=1`부터** (id=1만, `itemCnt="1"`) ← **핵심 원인** |
| `centerLine` | `"0"` (잘못된 enum 값) | `"NONE"` |
| `<hh:fillInfo/>` | 있음 (한컴엔 없는 요소) | 제거 |
| `diagonal` | `type="NONE"` | `type="SOLID"` |
| 선 굵기 | `0.12 mm` (너무 얇음) | `0.4 mm` |
| `<hp:tbl>` 속성 | `noShading="0"` | `noAdjust="0"` + `textWrap/textFlow/lock/dropcapstyle` 추가 |

- **핵심**: 한컴은 borderFill `id=0`을 인정하지 않는다. id가 0부터면 셀의 `borderFillIDRef="1"` 참조가 어긋나 **굵기를 키워도 테두리가 안 그려졌다.** id를 1부터 매기자 정상 렌더됐다.
- borderFill은 공용이라 이 수정은 **`blocksToHwpx`(신규)와 `markdownToHwpx`(기존) 양쪽 표 테두리를 모두 정상화**한다.

### 1-D. index.ts

```ts
export { markdownToHwpx, blocksToHwpx } from "./hwpx/generator.js"   // blocksToHwpx 추가
```

### 변경하지 않은 것

- 파서(hwpx/hwp5/pdf 등), IR 타입(`IRBlock`/`IRTable`/`IRCell`), 전체 파이프라인 구조는 **그대로**.
- 즉 "읽기(파싱)" 흐름은 손대지 않았고, "쓰기(생성)" 쪽에 `blocksToHwpx` 경로 추가 + 테두리/줄바꿈 수정만 했다.

---

## 2. 전체 파싱 흐름 (읽기: 문서 → 데이터)

```
Buffer
  │  detectFormat()  (매직바이트로 포맷 감지)
  ▼
포맷별 파서 (hwp5 / hwpx / hwpml / hwp3 / pdf / xlsx / xls / docx)
  │
  ▼
IRBlock[]  (중간 표현 — 정규화된 구조)
  │
  ├─ blocksToMarkdown() ─▶ Markdown 문자열
  │
  ▼
ParseResult { success, fileType, markdown, blocks, metadata }
```

### IRBlock에 **담기는** 것

- 텍스트, 블록 타입(heading/paragraph/table/list/image/separator)
- **표 구조**: `rows`, `cols`, `cells[][]`, 각 셀의 `colSpan`/`rowSpan`, 텍스트
- heading `level`, 일부 인라인 `style`(`fontSize`/`bold`/`italic`/`fontName` — 문단 단위)

### IRBlock에 **안 담기는** 것 (생성 시 복원 불가)

- 표 **테두리**(선 종류/굵기/색)
- 표 **열너비·행높이**
- **줄간격·자간·정렬·들여쓰기·글자색**
- **셀 단위 스타일**, 한 문단 내 부분(run)별 스타일

### 표 표현 (파싱 출력)

| 표 종류 | 마크다운 출력 |
|---|---|
| 단순표 | GFM `\| ... \|` |
| **병합표(colSpan/rowSpan)** | **HTML `<table>`** (GFM가 병합을 못 해서) |

> ⚠️ `markdown` 필드의 병합표는 HTML이다. 그런데 생성기 `markdownToHwpx`는 HTML을 못 읽는다(아래 참고). 그래서 병합표는 `markdown`이 아니라 `blocks`로 다뤄야 한다.

---

## 3. 전체 생성 흐름 (쓰기: 데이터 → HWPX)

새 HWPX를 만드는 경로는 **두 가지**다.

### 경로 A — `markdownToHwpx` (마크다운 → HWPX) [기존]

```
Markdown
  │  parseMarkdownToBlocks()   (GFM 파싱)
  ▼
MdBlock[]  (내부 마크다운 블록)
  │  blocksToSectionXml()
  ▼
section XML  +  assembleHwpx()  →  HWPX
```

- 표 인식: **GFM `| ... |`만**. **HTML `<table>`은 인식 못 함**(글자로 흘림).
- **병합셀 불가** (GFM 한계 + 셀 span 미지원).
- 단순표 + 글머리표 본문에 적합.

### 경로 B — `blocksToHwpx` (IRBlock[] → HWPX) [신규]

```
IRBlock[]  (예: parse() 결과의 result.blocks)
  │  irBlocksToSectionXml()
  │     ├─ paragraph/heading/list/separator → 문단 XML
  │     └─ table → generateTableFromIR()  (colSpan/rowSpan → <hp:cellSpan>, 병합 보존)
  ▼
section XML  +  assembleHwpx()  →  HWPX
```

- **마크다운/HTML을 거치지 않음** → 병합셀 보존.
- 표 테두리: 공용 borderFill(id=1 SOLID, 1-based) 적용 → 한컴에서 정상 렌더.

### 두 경로 비교

| 항목 | `markdownToHwpx` (A) | `blocksToHwpx` (B) |
|---|---|---|
| 입력 | 마크다운(GFM) | IRBlock[] |
| 병합표 | ❌ 불가 | ✅ 보존 |
| HTML `<table>` 입력 | ❌ 미인식 | 해당 없음 |
| 테두리 | ✅ (이번 수정 후) | ✅ |
| LLM이 직접 만들기 | 쉬움(마크다운) | 어려움(IR 격자) |

### 생성 한계 (양쪽 공통 — IR이 안 담는 정보)

- 표 **열너비/행높이** → 현재 균등 분배(`44000 / 열수`), 행높이 고정(`1500`)
- **스타일**(글꼴/크기/색/정렬/간격) → 추출된 `block.style`조차 생성에서 미사용 → 기본값
- 즉 **구조·병합·테두리는 보존**되지만, **치수·세부 서식은 근사치**다. 원본 서식 100% 보존이 필요하면 생성이 아니라 `patchHwp`/`patchHwpx`(원본 텍스트만 교체) 경로를 써야 한다.

---

## 4. 권장 사용 (RAG 생성 워크플로)

```
저장:   원본.hwp ──parse()──▶ blocks(JSON)        ← 카빙·검색·context 원천
검색:   요청 임베딩 ──▶ 유사 답변서 blocks 검색
생성:   [LLM]  답변 "본문"만 마크다운으로 작성 (담당자/요청은 코드가 채움)
        [코드] 문서 틀 조립 + 변환
               ├─ 단순표/본문 → markdownToHwpx
               └─ 병합표      → 구조는 코드가 blocks로 조립, 값만 LLM → blocksToHwpx
```

- **LLM = 답변 본문(마크다운)**. IR JSON 직접 생성은 깨지기 쉬워 비권장.
- **병합표**: 구조(병합)는 코드, 값만 LLM → `blocksToHwpx`로 조립.
- **고정 틀 부분의 서식 완벽 보존이 필요하면**: 원본을 템플릿으로 `patchHwp`(텍스트만 교체).
