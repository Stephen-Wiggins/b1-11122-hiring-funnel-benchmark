# 36 项验收评审标准（B1-11122 TalentPrism ATS）

全部 36 项由 `04_rubric/evaluate.mjs` 在真实 Playwright Chromium DOM 中执行实测（零 `true` 硬编码）：含 12 周柱状图独立聚合校验（`allWeeksExact`）、领域主图数据忠实几何校验（`V-04`：按真实数值比例/热力均值渲染并校对零值与筛选重算）与 BOM CSV 全 10 列逐行比对。
