# 需求—实现—Rubric 双向溯源矩阵（#11122）

| 需求轮次 | 能力点 | 实现位置 | 验证条项 |
| :--- | :--- | :--- | :--- |
| Turn 1 | 顶栏、3 KPI、12 周柱状图与独立聚合校验 | `src/App.tsx`, `pipeline_stages.json` | `V-01..V-03, V-12, Q-02` |
| Turn 1 | 数据忠实领域主图（热力均值/等比漏斗/面积 Treemap） | `src/App.tsx` | `V-04..V-07, Q-09, Q-10` |
| Turn 2 | 7D/30D/90D、零值与筛选联动、BOM CSV 全字段比对 | `src/App.tsx`, `src/telemetry.ts` | `F-01..F-06, F-13, F-14, Q-03..Q-07` |
| Turn 3 | 步进、自动回放、抽屉状态流转与三路关闭、1440/390 零溢出 | `src/App.tsx`, `src/styles.css` | `V-08..V-11, F-07..F-12, Q-01, Q-08` |
