import type * as Docx from 'docx';
import {
  PeriodicReportModel,
  PeriodicReportRegisterRow,
  formatPartner,
  formatTriggerDates,
  formatInvitedOrganizations,
  formatResponsibleOrganizations,
} from '@/lib/api/services/periodicReport';

// Word export of the Periodic Risk Sharing Report. Mirrors
// PeriodicReportDocument.tsx (the PDF) section for section: same model, same
// sentences, same tables and column order -- only the file format differs.

const TEAL = '2A9D8F';
const DARK = '0B1320';
const BODY = '374151';
const MUTED = '6B7280';
const BORDER = 'E5E7EB';
const HEADER_FILL = 'F5FAF9';
const ALT_FILL = 'FAFAFA';
// Arial: the Word-native counterpart of the PDF's built-in Helvetica.
const FONT = 'Arial';

// A4, 0.75in margins (DXA: 1440 = 1in).
const PAGE_WIDTH = 11906;
const PAGE_HEIGHT = 16838;
const MARGIN = 1080;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN * 2;

// Logo: 2000x1116 source, shown at the PDF's 97x54pt (in pixels at 96dpi).
const LOGO_WIDTH_PX = 129;
const LOGO_HEIGHT_PX = 72;
const LOGO_SLOT_DXA = 2100;

function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  URL.revokeObjectURL(url);
}

/** Same-origin app asset; if it can't be loaded the report is still produced without it. */
async function loadLogo(): Promise<ArrayBuffer | null> {
  try {
    const res = await fetch('/Images/logo.png');
    return res.ok ? await res.arrayBuffer() : null;
  } catch {
    return null;
  }
}

function registerRowToCells(r: PeriodicReportRegisterRow): string[] {
  const flags = [r.isCriticalNow ? 'Critical' : null, r.isTriggeredAsOf ? 'Triggered' : null].filter(Boolean).join(', ');
  const statusLine = r.statusAsOf === 'Closed' && r.mitigationSuccess
    ? `Closed\n${r.mitigationSuccess} star${r.mitigationSuccess === 1 ? '' : 's'}`
    : r.statusAsOf;
  return [
    r.code ? `${r.title} (${r.code})` : r.title,
    `${r.likelihood} x ${r.severity} = ${r.score}`,
    statusLine,
    flags || '—',
    `${r.mitigation.text}\n${r.mitigation.stageText || ''}`,
  ];
}

export async function exportPeriodicReportToDocx(model: PeriodicReportModel) {
  const d: typeof Docx = await import('docx');
  const {
    Document, Packer, Paragraph, TextRun, ImageRun, Table, TableRow, TableCell, WidthType, BorderStyle,
    ShadingType, HeadingLevel, AlignmentType, LevelFormat, Header, Footer, PageNumber, TabStopType,
    TableLayoutType, VerticalAlign,
  } = d;

  const logo = await loadLogo();
  const none = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
  const noBorders = { top: none, bottom: none, left: none, right: none, insideHorizontal: none, insideVertical: none };
  const line = { style: BorderStyle.SINGLE, size: 4, color: BORDER };

  const para = (text: string, opts: { color?: string; size?: number; bold?: boolean; after?: number; keepNext?: boolean } = {}) =>
    new Paragraph({
      spacing: { after: opts.after ?? 100, line: 276 },
      keepNext: opts.keepNext,
      children: [new TextRun({ text, color: opts.color ?? BODY, size: opts.size, bold: opts.bold })],
    });
  const note = (text: string) => para(text, { color: MUTED, size: 17, after: 60 });
  const heading1 = (text: string, pageBreakBefore = false) =>
    new Paragraph({ heading: HeadingLevel.HEADING_1, pageBreakBefore, children: [new TextRun(text)] });
  const heading2 = (text: string) => new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun(text)] });

  /** Same contract as the PDF's <Table>: nothing when there are no rows,
   *  "—" for an empty cell (a single space keeps a cell deliberately blank),
   *  "\n" splits a cell into lines; the header row repeats across pages. */
  function table(headers: string[], widthsPct: number[], rows: string[][]): (Docx.Paragraph | Docx.Table)[] {
    if (rows.length === 0) return [];
    const widths = widthsPct.map((w) => Math.floor((CONTENT_WIDTH * w) / 100));
    widths[widths.length - 1] += CONTENT_WIDTH - widths.reduce((a, b) => a + b, 0);
    const cell = (text: string, width: number, header: boolean, fill?: string) =>
      new TableCell({
        width: { size: width, type: WidthType.DXA },
        shading: fill ? { type: ShadingType.CLEAR, color: 'auto', fill } : undefined,
        margins: { top: 60, bottom: 60, left: 100, right: 100 },
        verticalAlign: VerticalAlign.TOP,
        children: (header ? [text] : (text === ' ' ? [''] : (text || '—').split('\n'))).map((lineText) =>
          new Paragraph({
            spacing: { after: 0 },
            children: [new TextRun({ text: lineText, bold: header, color: header ? DARK : BODY, size: 17 })],
          })),
      });
    return [
      new Table({
        width: { size: CONTENT_WIDTH, type: WidthType.DXA },
        columnWidths: widths,
        layout: TableLayoutType.FIXED,
        borders: { top: line, bottom: line, left: line, right: line, insideHorizontal: line, insideVertical: none },
        rows: [
          new TableRow({ tableHeader: true, cantSplit: true, children: headers.map((h, i) => cell(h, widths[i], true, HEADER_FILL)) }),
          ...rows.map((row, index) => new TableRow({
            cantSplit: true,
            children: row.map((text, i) => cell(text, widths[i], false, index % 2 === 1 ? ALT_FILL : undefined)),
          })),
        ],
      }),
      new Paragraph({ spacing: { after: 80 }, children: [] }),
    ];
  }

  const riskLabel = (r: { title: string; code?: string | null }) => (r.code ? `${r.title} (${r.code})` : r.title);

  function registerBlock(title: string, rows: PeriodicReportRegisterRow[]) {
    if (rows.length === 0) return [];
    return [
      heading2(title),
      ...table(['Risk', 'Likelihood x Impact', 'Status', 'Flags', 'Mitigation and Assignments'], [28, 14, 14, 14, 30], rows.map(registerRowToCells)),
    ];
  }

  // ---- Page one title block: text left, logo in a fixed top-right slot.
  const titleText = [
    new Paragraph({ spacing: { after: 60 }, children: [new TextRun({ text: 'Periodic Risk Sharing Report', bold: true, size: 36, color: DARK })] }),
    new Paragraph({ spacing: { after: 40 }, children: [new TextRun({ text: model.consortium.name, bold: true, size: 22, color: BODY })] }),
    new Paragraph({ spacing: { after: 0 }, children: [new TextRun({ text: `Reporting period: ${model.period.startDate} to ${model.period.endDate}`, size: 19, color: '4B5563' })] }),
  ];
  const titleBlock = new Table({
    width: { size: CONTENT_WIDTH, type: WidthType.DXA },
    columnWidths: [CONTENT_WIDTH - LOGO_SLOT_DXA, LOGO_SLOT_DXA],
    layout: TableLayoutType.FIXED,
    borders: noBorders,
    rows: [new TableRow({
      children: [
        new TableCell({ width: { size: CONTENT_WIDTH - LOGO_SLOT_DXA, type: WidthType.DXA }, borders: noBorders, margins: { left: 0, right: 300 }, children: titleText }),
        new TableCell({
          width: { size: LOGO_SLOT_DXA, type: WidthType.DXA },
          borders: noBorders,
          margins: { left: 0, right: 0 },
          children: [new Paragraph({
            alignment: AlignmentType.RIGHT,
            children: logo
              ? [new ImageRun({ type: 'png', data: logo, transformation: { width: LOGO_WIDTH_PX, height: LOGO_HEIGHT_PX }, altText: { name: 'Logo', description: 'Risk Sharing Platform logo', title: 'Logo' } })]
              : [],
          })],
        }),
      ],
    })],
  });
  const titleRule = new Paragraph({
    spacing: { before: 120, after: 120 },
    border: { bottom: { style: BorderStyle.SINGLE, size: 12, color: TEAL, space: 1 } },
    children: [],
  });

  // ---- Running header (pages 2+) and footer (all pages).
  const runningHeader = new Header({
    children: [new Table({
      width: { size: CONTENT_WIDTH, type: WidthType.DXA },
      columnWidths: [3200, CONTENT_WIDTH - 3200],
      layout: TableLayoutType.FIXED,
      borders: { ...noBorders, bottom: { style: BorderStyle.SINGLE, size: 6, color: TEAL } },
      rows: [new TableRow({
        children: [
          new TableCell({
            width: { size: 3200, type: WidthType.DXA }, borders: noBorders, margins: { left: 0, bottom: 80 }, verticalAlign: VerticalAlign.BOTTOM,
            children: [new Paragraph({ children: [new TextRun({ text: 'Periodic Risk Sharing Report', bold: true, size: 16, color: DARK })] })],
          }),
          new TableCell({
            width: { size: CONTENT_WIDTH - 3200, type: WidthType.DXA }, borders: noBorders, margins: { right: 0, bottom: 80 }, verticalAlign: VerticalAlign.BOTTOM,
            children: [new Paragraph({
              alignment: AlignmentType.RIGHT,
              children: [new TextRun({ text: `${model.consortium.name} | ${model.period.startDate} to ${model.period.endDate}`, size: 16, color: MUTED })],
            })],
          }),
        ],
      })],
    })],
  });
  const makeFooter = () => new Footer({
    children: [new Paragraph({
      border: { top: { style: BorderStyle.SINGLE, size: 4, color: BORDER, space: 6 } },
      tabStops: [{ type: TabStopType.RIGHT, position: CONTENT_WIDTH }],
      children: [
        new TextRun({ text: 'Risk Sharing Platform', size: 16, color: '9CA3AF' }),
        new TextRun({ children: ['\tPage ', PageNumber.CURRENT, ' of ', PageNumber.TOTAL_PAGES], size: 16, color: '9CA3AF' }),
      ],
    })],
  });

  const registerInline = model.register.placement === 'inline';
  const registerIsAnnex = model.register.placement === 'annex';
  const about = model.aboutConsortium;
  const rs = model.riskStatus;

  const body: (Docx.Paragraph | Docx.Table)[] = [
    titleBlock,
    titleRule,

    heading1('About the Consortium'),
    para(`${about.sentence}${about.typeBreakdownSentence ? ` ${about.typeBreakdownSentence}` : ''}`),
    ...(about.description ? [para(about.description)] : []),
    ...about.organizations.map((org) => new Paragraph({
      numbering: { reference: 'partners', level: 0 },
      spacing: { after: 20 },
      children: [new TextRun({ text: formatPartner(org), color: BODY })],
    })),

    heading1('Consortium Risk Status'),
    para(rs.opening),

    heading2('Critical Risks'),
    para(rs.critical.sentence),
    ...table(['Risk', 'Category', 'Score', 'Status'], [40, 22, 14, 24],
      rs.critical.rows.map((r) => [riskLabel(r), r.category || '—', String(r.score), r.statusAsOf])),
    ...(rs.critical.tableNote ? [note(rs.critical.tableNote)] : []),
    ...(rs.critical.pointer ? [note(rs.critical.pointer)] : []),

    heading2('Closed Risks'),
    para(rs.closedSection.sentence),
    ...table(['Risk', 'Closed Date', 'Status / Mitigation Success'], [46, 24, 30],
      rs.closedSection.rows.map((r) => [
        riskLabel(r),
        r.closedAt || '—',
        r.mitigationSuccess ? `Closed\n${r.mitigationSuccess} star${r.mitigationSuccess === 1 ? '' : 's'}` : 'Closed',
      ])),
    ...(rs.closedSection.tableNote ? [note(rs.closedSection.tableNote)] : []),
    ...(rs.closedSection.pointer ? [note(rs.closedSection.pointer)] : []),

    heading2('Triggered Risks'),
    para(rs.triggeredSection.sentence),
    ...table(['Risk', 'Trigger Date(s)', rs.triggeredSection.statusColumnLabel], [48, 26, 26],
      rs.triggeredSection.rows.map((r) => [riskLabel(r), formatTriggerDates(r.triggerDates) || ' ', r.statusAtEnd])),

    heading1('Mitigation and Shared Responsibilities'),
    para(model.mitigation.sentence),
    ...(model.mitigation.progressTable
      ? [
        heading2('Mitigation Implementation Progress'),
        ...table(['Applied', 'In Progress', 'Not Started', 'Total'], [25, 25, 25, 25], [[
          String(model.mitigation.progressTable.applied),
          String(model.mitigation.progressTable.inProgress),
          String(model.mitigation.progressTable.notStarted),
          String(model.mitigation.progressTable.total),
        ]]),
      ]
      : []),

    heading1('Consortium Meetings'),
    para(model.meetings.sentence),
    ...table(['Date', 'Meeting Title', 'Invited Organizations'], [18, 32, 50],
      model.meetings.rows.map((m) => [m.date || '—', m.title, formatInvitedOrganizations(m.invitedOrganizations)])),

    heading1('Action Item Status'),
    para(model.actionItems.sentence),
    ...table(['Action Item', 'Created', 'Responsible Organization(s)', 'Status'], [35, 12, 37, 16],
      model.actionItems.rows.map((a) => [a.title, a.createdAt || '—', formatResponsibleOrganizations(a.responsibleOrganizations), a.status])),

    ...(registerInline
      ? [heading1('Shared Risk Register'), ...registerBlock('Open Risks', model.register.openRows), ...registerBlock('Closed Risks', model.register.closedRows)]
      : []),
    ...(registerIsAnnex
      ? [heading1('Annex A. Shared Risk Register', true), ...registerBlock('Open Risks', model.register.openRows), ...registerBlock('Closed Risks', model.register.closedRows)]
      : []),

    ...(model.annexB.included
      ? [
        heading1(model.annexB.label, true),
        ...model.annexB.meetings.flatMap((m) => [
          new Paragraph({
            heading: HeadingLevel.HEADING_2,
            children: [new TextRun(m.date ? `${m.date} -- ${m.title}` : m.title)],
          }),
          ...(m.agenda ? [para(`Agenda: ${m.agenda}`, { keepNext: Boolean(m.minutes) })] : []),
          ...(m.minutes ? [para(`Minutes: ${m.minutes}`, { after: 200 })] : []),
        ]),
      ]
      : []),
  ];

  const doc = new Document({
    title: `${model.consortium.name} Periodic Risk Sharing Report`,
    creator: 'Risk Sharing Platform',
    styles: {
      default: { document: { run: { font: FONT, size: 20, color: BODY } } },
      paragraphStyles: [
        {
          id: 'Heading1', name: 'Heading 1', basedOn: 'Normal', next: 'Normal', quickFormat: true,
          run: { font: FONT, size: 26, bold: true, color: TEAL },
          paragraph: { spacing: { before: 320, after: 120 }, keepNext: true, keepLines: true, outlineLevel: 0 },
        },
        {
          id: 'Heading2', name: 'Heading 2', basedOn: 'Normal', next: 'Normal', quickFormat: true,
          run: { font: FONT, size: 21, bold: true, color: DARK },
          paragraph: { spacing: { before: 200, after: 80 }, keepNext: true, keepLines: true, outlineLevel: 1 },
        },
      ],
    },
    numbering: {
      config: [{
        reference: 'partners',
        levels: [{ level: 0, format: LevelFormat.BULLET, text: '•', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 360, hanging: 220 } } } }],
      }],
    },
    sections: [{
      properties: {
        titlePage: true,
        page: { size: { width: PAGE_WIDTH, height: PAGE_HEIGHT }, margin: { top: MARGIN, bottom: MARGIN, left: MARGIN, right: MARGIN, header: 500, footer: 500 } },
      },
      headers: { default: runningHeader, first: new Header({ children: [new Paragraph({ children: [] })] }) },
      footers: { default: makeFooter(), first: makeFooter() },
      children: body,
    }],
  });

  const blob = await Packer.toBlob(doc);
  const name = model.consortium.name.replace(/\s+/g, '_');
  downloadBlob(blob, `${name}_Periodic_Risk_Sharing_Report_${model.period.startDate}_to_${model.period.endDate}.docx`);
}
