import { useEffect, useMemo, useState } from "react";
import rawData from "./data/pipeline_stages.json";
import { RecordRow, buildExportCsv, isRowAlert } from "./telemetry";

const RECORDS = rawData as RecordRow[];
const ENTITIES = ["Applied", "Screen", "Technical", "Onsite", "Offer"];
const TIERS = ["Direct", "Inbound", "Referral"];
const WEEKS = ["W01","W02","W03","W04","W05","W06","W07","W08","W09","W10","W11","W12"];

export default function App() {
  const [rangeDays, setRangeDays] = useState<7 | 30 | 90>(90);
  const [selEntity, setSelEntity] = useState<string>("ALL");
  const [selTier, setSelTier] = useState<string>("ALL");
  const [threshold, setThreshold] = useState<number>(14);
  const [hoverInfo, setHoverInfo] = useState<string>("悬停周柱查看详细统计");
  const [tickCount, setTickCount] = useState<number>(0);
  const [autoPlay, setAutoPlay] = useState<boolean>(false);
  const [statusMap, setStatusMap] = useState<Record<string, string>>({});
  const [activeRow, setActiveRow] = useState<RecordRow | null>(null);

  useEffect(() => {
    if (!autoPlay) return;
    const id = window.setInterval(() => setTickCount((n) => n + 1), 1500);
    return () => window.clearInterval(id);
  }, [autoPlay]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setActiveRow(null); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const rowsWithOverrides = useMemo(
    () => RECORDS.map((r) => ({ ...r, reviewStatus: statusMap[r.id] || r.reviewStatus })),
    [statusMap]
  );

  const filtered = useMemo(() => {
    return rowsWithOverrides.filter((r) => {
      if (r.ageDays > rangeDays) return false;
      if (selEntity !== "ALL" && r.stage !== selEntity) return false;
      if (selTier !== "ALL" && r.source !== selTier) return false;
      return true;
    });
  }, [rowsWithOverrides, rangeDays, selEntity, selTier]);

  const totalCount = filtered.length;
  const alertCount = filtered.filter((r) => isRowAlert(r, threshold)).length;
  const alertPct = totalCount === 0 ? "0.0%" : `${((alertCount / totalCount) * 100).toFixed(1)}%`;
  const resolvedCount = filtered.filter((r) => r.reviewStatus === "Approved").length;

  const weeklyBars = useMemo(() => {
    return WEEKS.map((wk) => {
      const items = filtered.filter((r) => r.weekBucket === wk);
      const alert = items.filter((r) => isRowAlert(r, threshold)).length;
      return { week: wk, normal: items.length - alert, alert, total: items.length };
    }).filter((w) => w.total > 0);
  }, [filtered, threshold]);

  const maxWeekTotal = Math.max(1, ...weeklyBars.map((w) => w.total));

  const entityCounts = useMemo(() => {
    const base = rowsWithOverrides.filter((r) => r.ageDays <= rangeDays && (selTier === "ALL" || r.source === selTier));
    const m: Record<string, number> = {};
    for (const e of ENTITIES) m[e] = 0;
    for (const r of base) m[r.stage] = (m[r.stage] || 0) + 1;
    return m;
  }, [rowsWithOverrides, rangeDays, selTier]);

  const tierCounts = useMemo(() => {
    const m: Record<string, number> = {};
    for (const t of TIERS) m[t] = 0;
    for (const r of filtered) m[r.source] = (m[r.source] || 0) + 1;
    return m;
  }, [filtered]);

  const stageHeadcounts = useMemo(() => {
    const m: Record<string, number> = {};
    for (const ent of ENTITIES) m[ent] = 0;
    for (const r of filtered) m[r.stage] = (m[r.stage] || 0) + r.headcountSlots;
    return m;
  }, [filtered]);
  const maxStageVal = Math.max(1, ...Object.values(stageHeadcounts));

  const exportCsv = () => {
    const csv = buildExportCsv(filtered, threshold);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "b1-11122-hiring-funnel-export.csv";
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <div>
      <header className="topbar" data-testid="topbar">
        <div>
          <h1>TalentPrism ATS</h1>
          <div style={{ fontSize: 12, color: "#cbd5e1" }}>5 阶段真实需求名额等比例转化漏斗与 12 周 Offer 达成率监控面板（100% 脱敏合成流水）</div>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <span className="pill-badge" data-testid="pill-badge">12-Week Live Telemetry</span>
          <button className="btn" data-testid="tick-btn" onClick={() => setTickCount((n) => n + 1)}>
            {`巡检步进 Tick #${tickCount}`}
          </button>
          <button className="btn" data-testid="play-btn" onClick={() => setAutoPlay((v) => !v)}>
            {autoPlay ? "暂停自动回放" : "启动自动回放"}
          </button>
        </div>
      </header>

      <main className="wrap">
        <div className="controls">
          <span>时间窗:</span>
          {([7, 30, 90] as const).map((d) => (
            <button
              key={d}
              data-testid={`range-${d}D`}
              className={`btn ${rangeDays === d ? "active" : ""}`}
              onClick={() => setRangeDays(d)}
            >
              {`${d}D`}
            </button>
          ))}

          <span>来源渠道:</span>
          {["ALL", ...TIERS].map((t) => (
            <button
              key={t}
              data-testid={`tier-${t}`}
              className={`btn ${selTier === t ? "active" : ""}`}
              onClick={() => setSelTier(t)}
            >
              {t}
            </button>
          ))}

          <span>滞留预警天数: <strong data-testid="thresh-val">{threshold}</strong></span>
          <input
            data-testid="thresh-slider"
            type="range"
            min={7}
            max={28}
            step={7}
            value={threshold}
            onChange={(e) => setThreshold(Number(e.target.value))}
          />

          <button className="btn" data-testid="reset-btn" onClick={() => { setRangeDays(90); setSelEntity("ALL"); setSelTier("ALL"); setThreshold(14); }}>
            重置筛选
          </button>
          <button className="btn active" data-testid="export-csv-btn" onClick={exportCsv}>
            导出 BOM CSV
          </button>
        </div>

        <section className="kpi-strip">
          <div className="panel">
            <div style={{ fontSize: 13, color: "#475569" }}>样本记录总数</div>
            <div className="kpi-num" data-testid="kpi-total">{totalCount}</div>
          </div>
          <div className="panel">
            <div style={{ fontSize: 13, color: "#475569" }}>超阈预警占比</div>
            <div className="kpi-num" data-testid="kpi-alert-pct">{alertPct}</div>
          </div>
          <div className="panel">
            <div style={{ fontSize: 13, color: "#475569" }}>Approved 已闭环</div>
            <div className="kpi-num" data-testid="kpi-done">{resolvedCount}</div>
          </div>
        </section>

        <section className="charts-grid">
          <div className="panel">
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}>
              <strong>12 周正常 vs 超阈堆叠柱状图</strong>
              <span style={{ fontSize: 12, color: "#475569" }} data-testid="hover-info">{hoverInfo}</span>
            </div>
            <svg viewBox="0 0 540 190" width="540" height="190" data-testid="weekly-svg">
              {weeklyBars.map((wb, i) => {
                const x = 22 + i * 42;
                const hAlert = Math.round((wb.alert / maxWeekTotal) * 140);
                const hNorm = Math.round((wb.normal / maxWeekTotal) * 140);
                const yAlert = 160 - hAlert;
                const yNorm = yAlert - hNorm;
                return (
                  <g
                    key={wb.week}
                    className="week-bar"
                    data-week={wb.week}
                    data-normal={wb.normal}
                    data-alert={wb.alert}
                    onMouseEnter={() => setHoverInfo(`${wb.week}: 正常 ${wb.normal} / 预警 ${wb.alert}`)}
                  >
                    <rect x={x} y={yNorm} width="26" height={Math.max(1, hNorm)} fill="var(--normal-bar)" />
                    <rect x={x} y={yAlert} width="26" height={hAlert} fill="var(--alert-bar)" />
                    <text x={x + 13} y="178" textAnchor="middle" fontSize="10" fill="#334155">{wb.week}</text>
                  </g>
                );
              })}
            </svg>
          </div>

          <div className="panel">
            <strong style={{ display: "block", marginBottom: 8 }}>5 阶段实际名额同比例漏斗（按总名额比例绘图，零值独立渲染）</strong>
            <svg viewBox="0 0 520 190" width="520" height="190" data-testid="hero-domain-svg">
            {ENTITIES.map((ent, idx) => {
              const rowCnt = entityCounts[ent] || 0;
              const slotSum = stageHeadcounts[ent] || 0;
              const isSelected = selEntity === "ALL" || selEntity === ent;
              // Width is strictly 100% proportional to actual headcountSlots sum (zero idx decay; 0 renders zero!)
              const barW = slotSum === 0 ? 0 : Math.round((slotSum / maxStageVal) * 340);
              const x = Math.round((360 - barW) / 2) + 95;
              const fill = idx % 2 === 0 ? "#0f766e" : "#b45309";
              return (
                <g
                  key={ent}
                  data-entity-item={ent}
                  data-count={rowCnt}
                  data-slot-sum={slotSum}
                  data-funnel-width={barW}
                  style={{ opacity: isSelected ? 1 : 0.4, cursor: "pointer" }}
                  onClick={() => setSelEntity((cur) => (cur === ent ? "ALL" : ent))}
                >
                  <rect x="4" y={10 + idx * 33} width="500" height="31" rx="4" fill="transparent" />
                  <text x="10" y={30 + idx * 33} fontSize="11" fontWeight="700" fill="#1c1917">{ent}</text>
                  {slotSum === 0 ? (
                    <g>
                      <rect x="260" y={23 + idx * 33} width="2" height="6" fill="#94a3b8" />
                      <text data-zero-stage={ent} x="275" y={30 + idx * 33} textAnchor="middle" fontSize="11" fill="#64748b">0 slots (Empty)</text>
                    </g>
                  ) : (
                    <g>
                      <polygon
                        data-funnel-stage={ent}
                        points={`${x},${12 + idx * 33} ${x + barW},${12 + idx * 33} ${Math.max(x, x + barW - 8)},${39 + idx * 33} ${Math.min(x + barW, x + 8)},${39 + idx * 33}`}
                        fill={fill}
                      />
                      <text x="275" y={30 + idx * 33} textAnchor="middle" fontSize="11" fontWeight="700" fill={barW >= 68 ? "#ffffff" : "#1c1917"}>
                        {`${slotSum} slots (${rowCnt})`}
                      </text>
                    </g>
                  )}
                </g>
              );
            })}
          </svg>
          </div>

          <div className="panel">
            <strong style={{ display: "block", marginBottom: 8 }}>来源渠道分布环形图</strong>
            <svg viewBox="0 0 520 150" width="520" height="150" data-testid="donut-svg">
              {(() => {
                let acc = 0;
                const sum = Math.max(1, totalCount);
                const circ = 2 * Math.PI * 46;
                const colors = ["var(--normal-bar)", "var(--pill-bg)", "var(--alert-bar)"];
                return TIERS.map((t, idx) => {
                  const val = tierCounts[t] || 0;
                  const len = (val / sum) * circ;
                  const offset = -acc;
                  acc += len;
                  return (
                    <g key={t}>
                      <circle
                        className="donut-seg"
                        data-tier={t}
                        data-count={val}
                        cx="90"
                        cy="75"
                        r="46"
                        fill="none"
                        stroke={colors[idx]}
                        strokeWidth="22"
                        strokeDasharray={`${len} ${circ - len}`}
                        strokeDashoffset={offset}
                      />
                      <rect x="190" y={34 + idx * 32} width="14" height="14" rx="3" fill={colors[idx]} />
                      <text x="212" y={46 + idx * 32} fontSize="13" fill="#1e293b">{`${t}: ${val}`}</text>
                    </g>
                  );
                });
              })()}
            </svg>
          </div>

          <div className="panel">
            <strong style={{ display: "block", marginBottom: 8 }}>12 周高分位基线走势</strong>
            <svg viewBox="0 0 520 150" width="520" height="150" data-testid="trend-svg">
              {weeklyBars.map((wb, i) => {
                const x = 32 + i * 42;
                const y = Math.round(130 - (wb.total / maxWeekTotal) * 100);
                return <circle key={wb.week} className="trend-node" data-week={wb.week} cx={x} cy={y} r="4.5" fill="var(--pill-bg)" />;
              })}
              <polyline
                fill="none"
                stroke="var(--normal-bar)"
                strokeWidth="2.5"
                points={weeklyBars.map((wb, i) => `${32 + i * 42},${Math.round(130 - (wb.total / maxWeekTotal) * 100)}`).join(" ")}
              />
            </svg>
          </div>
        </section>

        <section className="table-wrap">
          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}>
            <strong>明细记录表（共 <span data-testid="tbl-count">{totalCount}</span> 条，点击任意行查看 12 期微图）</strong>
          </div>
          <table>
            <thead>
              <tr>
                <th>ID</th>
                <th>漏斗阶段</th>
                <th>来源渠道</th>
                <th>阶段滞留天数</th>
                <th>评估分</th>
                <th>状态</th>
                <th>周次</th>
              </tr>
            </thead>
            <tbody>
              {filtered.slice(0, 15).map((r) => (
                <tr key={r.id} data-testid={`row-${r.id}`} onClick={() => setActiveRow(r)}>
                  <td>{r.id}</td>
                  <td>{r.stage}</td>
                  <td>{r.source}</td>
                  <td>{`${r.daysInStage}d`}</td>
                  <td>{`${r.rubricScore}pt`}</td>
                  <td>{r.reviewStatus}</td>
                  <td>{r.weekBucket}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </main>

      {activeRow && (
        <div
          className="modal-backdrop"
          data-testid="drawer-backdrop"
          onClick={(e) => { if (e.target === e.currentTarget) setActiveRow(null); }}
        >
          <div className="modal-box" role="dialog" aria-modal="true">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <h3 style={{ margin: 0 }}>{`详情核查 · ${activeRow.id} (${activeRow.stage})`}</h3>
              <button className="btn" data-testid="drawer-close" onClick={() => setActiveRow(null)}>关闭</button>
            </div>
            <p style={{ fontSize: 13, color: "#475569" }}>
              {`当前审核状态: ${statusMap[activeRow.id] || activeRow.reviewStatus} · 阶段滞留天数: ${activeRow.daysInStage}d`}
            </p>
            <svg viewBox="0 0 460 110" width="460" height="110" data-testid="drawer-curve">
              {activeRow.series.map((pt, i) => {
                const x = 22 + i * 38;
                const y = Math.max(12, Math.min(96, Math.round(96 - (pt.val / Math.max(1, activeRow.daysInStage * 1.4)) * 76)));
                return <circle key={pt.t} className="curve-circle" cx={x} cy={y} r="4" fill="var(--pill-bg)" />;
              })}
            </svg>
            <div style={{ display: "flex", gap: 10, marginTop: 12 }}>
              <button
                className="btn active"
                data-testid="mark-done-btn"
                onClick={() => setStatusMap((m) => ({ ...m, [activeRow.id]: "Approved" }))}
              >
                {`标记为 Approved`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
