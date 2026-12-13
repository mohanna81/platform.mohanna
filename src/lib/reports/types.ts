export type ReportEntityType = 'risk' | 'actionItem' | 'meeting';

export const REPORT_ENTITY_LABELS: Record<ReportEntityType, { singular: string; plural: string }> = {
  risk: { singular: 'Risk', plural: 'Risks' },
  actionItem: { singular: 'Action Item', plural: 'Action Items' },
  meeting: { singular: 'Meeting', plural: 'Meetings' },
};

/** A single exportable column -- shared by the results table, the Excel
 *  sheet, the CSV, and the PDF's tabular sections, so all four always show
 *  the same fields in the same order instead of drifting apart. */
export interface ReportColumn<T> {
  key: string;
  label: string;
  /** Plain-text rendering, used by the table, Excel and CSV. */
  value: (item: T) => string;
}

/** Normalized shape the preview modal and all three exporters read from --
 *  built once in ReportsPageContent from whichever rows are selected. */
export interface ReportModel<T> {
  type: ReportEntityType;
  /** Human-readable summary of the active filters, shown in the report
   *  header so a reader knows what the report does/doesn't include. */
  filtersSummary: string[];
  items: T[];
  columns: ReportColumn<T>[];
  /** Combined (2+ items) gets a summary block; a single item gets a full
   *  narrative detail layout instead. */
  isCombined: boolean;
  generatedAt: Date;
  generatedBy: string;
  /** Professional narrative briefing the data -- a deterministic,
   *  rule-based paragraph built from the actual selected items. */
  briefing: string;
  /** Headline numbers shown as tiles above the briefing paragraph, in both
   *  the preview modal and the PDF. */
  statTiles: { label: string; value: number }[];
}
