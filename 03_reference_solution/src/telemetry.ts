export interface SeriesPoint {
  t: string;
  val: number;
}

export interface RecordRow {
  id: string;
  stage: string;
  source: string;
  daysInStage: number;
  rubricScore: number;
  headcountSlots: number;
  ageDays: number;
  weekBucket: string;
  reviewStatus: string;
  series: SeriesPoint[];
}

export function isRowAlert(r: RecordRow, threshold: number): boolean {
  return r.daysInStage > threshold;
}

export function buildExportCsv(rows: RecordRow[], threshold: number): string {
  const header = [
    "record_id",
    "stage",
    "source",
    "daysInStage",
    "rubricScore",
    "headcountSlots",
    "is_alert",
    "age_days",
    "week_bucket",
    "review_status"
  ].join(",");

  const sorted = [...rows].sort((a, b) => a.id.localeCompare(b.id));
  const body = sorted.map((r) => [
    r.id,
    r.stage,
    r.source,
    r.daysInStage,
    r.rubricScore,
    r.headcountSlots,
    isRowAlert(r, threshold) ? "STALLED" : "ON_TRACK",
    r.ageDays,
    r.weekBucket,
    r.reviewStatus
  ].join(","));

  return `\uFEFF${[header, ...body].join("\n")}\n`;
}
