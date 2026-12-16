import React from 'react';
import { Document, Page, View, Text, Image, Link, StyleSheet } from '@react-pdf/renderer';
import {
  PeriodicReportModel,
  PeriodicReportRegisterRow,
  formatPartner,
  formatTriggerDates,
  formatInvitedOrganizations,
  formatResponsibleOrganizations,
} from '@/lib/api/services/periodicReport';

const TEAL = '#2a9d8f';
const PEACH = '#FBBF77';
const DARK = '#0b1320';
const BORDER = '#E5E7EB';
const SITE_URL = 'https://risksharingplatform.com/';

const styles = StyleSheet.create({
  // Helvetica (react-pdf built-in): Source Sans 3 is not available in the
  // local PDF font setup, and registering it would be a global Font.register.
  page: { paddingTop: 56, paddingBottom: 50, paddingHorizontal: 36, fontSize: 9, color: DARK, fontFamily: 'Helvetica' },
  // Page one header (in flow, so it starts at the page's top margin).
  firstHeader: {
    flexDirection: 'row', alignItems: 'flex-start',
    paddingBottom: 12, marginBottom: 4,
    borderBottomWidth: 2, borderBottomColor: TEAL,
  },
  firstHeaderText: { flexGrow: 1, flexShrink: 1, paddingRight: 18 },
  // Fixed slot for the logo; 2000x1116 source -> 97x54 keeps its ratio.
  logoSlot: { width: 97, flexShrink: 0, alignItems: 'flex-end' },
  logo: { width: 97, height: 54, objectFit: 'contain' },
  reportTitle: { fontSize: 18, fontFamily: 'Helvetica-Bold', color: DARK, lineHeight: 1.2 },
  reportSubtitle: { fontSize: 11, fontFamily: 'Helvetica-Bold', color: '#374151', marginTop: 4, lineHeight: 1.3 },
  reportPeriod: { fontSize: 9.5, color: '#4B5563', marginTop: 2 },
  // Pages two onward.
  runningHeader: { position: 'absolute', top: 0, left: 0, right: 0, paddingHorizontal: 36, paddingTop: 20 },
  runningHeaderRow: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end',
    paddingBottom: 5, borderBottomWidth: 1, borderBottomColor: TEAL,
  },
  runningTitle: { fontSize: 8, fontFamily: 'Helvetica-Bold', color: DARK, flexShrink: 0, paddingRight: 12 },
  // flexBasis 0 lets a long consortium name wrap instead of running off the page.
  runningMeta: { fontSize: 8, color: '#6B7280', flexGrow: 1, flexShrink: 1, flexBasis: 0, textAlign: 'right' },
  footer: {
    position: 'absolute', bottom: 0, left: 0, right: 0,
    paddingHorizontal: 36, paddingVertical: 10,
    borderTopWidth: 1, borderTopColor: BORDER,
    flexDirection: 'row', justifyContent: 'space-between',
  },
  footerText: { fontSize: 8, color: '#9CA3AF' },
  // react-pdf links default to blue + underline; keep them looking exactly
  // like the plain text/logo they replace.
  plainLink: { color: '#9CA3AF', textDecoration: 'none' },
  sectionTitle: { fontSize: 12, fontFamily: 'Helvetica-Bold', color: TEAL, marginTop: 16, marginBottom: 6 },
  subTitle: { fontSize: 10, fontFamily: 'Helvetica-Bold', color: DARK, marginTop: 8, marginBottom: 4 },
  paragraph: { fontSize: 9, color: '#374151', lineHeight: 1.4, marginBottom: 4 },
  note: { fontSize: 8, color: '#6B7280', marginBottom: 4 },
  listItem: { fontSize: 9, color: '#374151', lineHeight: 1.4, marginLeft: 8 },
  table: { borderWidth: 1, borderColor: BORDER, borderRadius: 3, marginBottom: 6 },
  tableHeaderRow: { flexDirection: 'row', backgroundColor: '#F5FAF9', borderBottomWidth: 1, borderBottomColor: BORDER },
  tableRow: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: BORDER },
  tableRowAlt: { backgroundColor: '#FAFAFA' },
  th: { fontSize: 8, fontFamily: 'Helvetica-Bold', color: DARK, padding: 4 },
  td: { fontSize: 8, color: '#374151', padding: 4 },
});

/** Page one only: title, consortium and period flush with the body's left
 *  margin; the logo sits top right in its own fixed-width slot so a long
 *  consortium name wraps inside the title column and never reaches it. */
function FirstPageHeader({ model }: { model: PeriodicReportModel }) {
  return (
    <View style={styles.firstHeader}>
      <View style={styles.firstHeaderText}>
        <Text style={styles.reportTitle}>Periodic Risk Sharing Report</Text>
        <Text style={styles.reportSubtitle}>{model.consortium.name}</Text>
        <Text style={styles.reportPeriod}>Reporting period: {model.period.startDate} to {model.period.endDate}</Text>
      </View>
      <View style={styles.logoSlot}>
        <Link src={SITE_URL} style={styles.plainLink}>
          {/* eslint-disable-next-line jsx-a11y/alt-text */}
          <Image style={styles.logo} src="/Images/logo.png" />
        </Link>
      </View>
    </View>
  );
}

/** Pages two onward: a compact single-line running header. */
function RunningHeader({ model }: { model: PeriodicReportModel }) {
  return (
    <View
      style={styles.runningHeader}
      fixed
      render={({ pageNumber }) => (pageNumber > 1 ? (
        <View style={styles.runningHeaderRow}>
          <Text style={styles.runningTitle}>Periodic Risk Sharing Report</Text>
          <Text style={styles.runningMeta}>
            {model.consortium.name} | {model.period.startDate} to {model.period.endDate}
          </Text>
        </View>
      ) : null)}
    />
  );
}

function Footer() {
  return (
    <View style={styles.footer} fixed>
      <Link src={SITE_URL} style={[styles.footerText, styles.plainLink]}>Risk Sharing Platform</Link>
      <Text style={styles.footerText} render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`} />
    </View>
  );
}

// A4 width minus the page's 36pt side padding.
const CONTENT_WIDTH_PT = 595.28 - 72;

/** Conservative height (pt) of a table's header row plus its first data
 *  row: lines per cell estimated from Helvetica 8pt (~4.2pt per character
 *  on average) across each column's width, less the 4pt cell padding. */
function tableLeadHeight(headers: string[], widths: number[], firstRow: string[]): number {
  const rowHeight = (cells: string[]) => {
    const lines = cells.map((cell, i) => {
      const usable = (CONTENT_WIDTH_PT * widths[i]) / 100 - 8;
      const perLine = Math.max(1, Math.floor(usable / 4.2));
      return (cell || '—').split('\n').reduce((sum, part) => sum + Math.max(1, Math.ceil(part.length / perLine)), 0);
    });
    return Math.max(...lines) * 10 + 10;
  };
  return rowHeight(headers) + rowHeight(firstRow) + 6;
}

/** Section heading and its summary as one unbreakable block (moves to the
 *  next page together only when it doesn't fit), followed by a zero-height
 *  marker that starts the table on the next page if its column headers and
 *  first data row can't both fit here. The table itself still flows. */
function SectionWithTable({ title, summary, headers, widths, rows }: {
  title: string; summary: string; headers: string[]; widths: number[]; rows: string[][];
}) {
  return (
    <>
      <View wrap={false}>
        <Text style={styles.sectionTitle}>{title}</Text>
        <Text style={styles.paragraph}>{summary}</Text>
      </View>
      {rows.length > 0 && <View minPresenceAhead={tableLeadHeight(headers, widths, rows[0])} />}
      <Table headers={headers} widths={widths} rows={rows} />
    </>
  );
}

function Table({ headers, widths, rows }: { headers: string[]; widths: number[]; rows: string[][] }) {
  if (rows.length === 0) return null;
  return (
    <View style={styles.table} wrap>
      <View style={styles.tableHeaderRow} fixed>
        {headers.map((h, i) => (
          <Text key={h} style={[styles.th, { flexBasis: `${widths[i]}%` }]}>{h}</Text>
        ))}
      </View>
      {rows.map((row, index) => (
        <View key={index} style={index % 2 === 1 ? [styles.tableRow, styles.tableRowAlt] : styles.tableRow} wrap={false}>
          {row.map((cell, i) => (
            <Text key={i} style={[styles.td, { flexBasis: `${widths[i]}%` }]}>{cell || '—'}</Text>
          ))}
        </View>
      ))}
    </View>
  );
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

function RegisterTable({ title, rows }: { title: string; rows: PeriodicReportRegisterRow[] }) {
  if (rows.length === 0) return null;
  return (
    <View>
      <Text style={styles.subTitle}>{title}</Text>
      <Table
        headers={['Risk', 'Likelihood x Impact', 'Status', 'Flags', 'Mitigation and Assignments']}
        widths={[28, 14, 14, 14, 30]}
        rows={rows.map(registerRowToCells)}
      />
    </View>
  );
}

export default function PeriodicReportDocument({ model }: { model: PeriodicReportModel }) {
  const registerInline = model.register.placement === 'inline';
  const registerIsAnnex = model.register.placement === 'annex';

  return (
    <Document title={`${model.consortium.name} Periodic Risk Sharing Report`} author="Risk Sharing Platform">
      <Page size="A4" style={styles.page} wrap>
        <RunningHeader model={model} />
        <FirstPageHeader model={model} />

        <Text style={styles.sectionTitle}>About the Consortium</Text>
        <Text style={styles.paragraph}>
          {model.aboutConsortium.sentence}
          {model.aboutConsortium.typeBreakdownSentence ? ` ${model.aboutConsortium.typeBreakdownSentence}` : ''}
        </Text>
        {model.aboutConsortium.description && <Text style={styles.paragraph}>{model.aboutConsortium.description}</Text>}
        {model.aboutConsortium.organizations.length > 0 && (
          <View style={{ marginBottom: 4 }}>
            {model.aboutConsortium.organizations.map((org) => (
              <Text key={org.id} style={styles.listItem}>• {formatPartner(org)}</Text>
            ))}
          </View>
        )}

        <Text style={styles.sectionTitle}>Consortium Risk Status</Text>
        <Text style={styles.paragraph}>{model.riskStatus.opening}</Text>

        <Text style={styles.subTitle}>Critical Risks</Text>
        <Text style={styles.paragraph}>{model.riskStatus.critical.sentence}</Text>
        <Table
          headers={['Risk', 'Category', 'Score', 'Status']}
          widths={[40, 22, 14, 24]}
          rows={model.riskStatus.critical.rows.map((r) => [r.code ? `${r.title} (${r.code})` : r.title, r.category || '—', String(r.score), r.statusAsOf])}
        />
        {model.riskStatus.critical.tableNote && <Text style={styles.note}>{model.riskStatus.critical.tableNote}</Text>}
        {model.riskStatus.critical.pointer && <Text style={styles.note}>{model.riskStatus.critical.pointer}</Text>}

        <Text style={styles.subTitle}>Closed Risks</Text>
        <Text style={styles.paragraph}>{model.riskStatus.closedSection.sentence}</Text>
        {model.riskStatus.closedSection.tableNote && <Text style={styles.paragraph}>{model.riskStatus.closedSection.tableNote}</Text>}
        <Table
          headers={['Risk', 'Closed Date', 'Status / Mitigation Success']}
          widths={[46, 24, 30]}
          rows={model.riskStatus.closedSection.rows.map((r) => [
            r.code ? `${r.title} (${r.code})` : r.title,
            r.closedAt || '—',
            r.mitigationSuccess ? `Closed\n${r.mitigationSuccess} star${r.mitigationSuccess === 1 ? '' : 's'}` : 'Closed',
          ])}
        />
        {model.riskStatus.closedSection.pointer && <Text style={styles.note}>{model.riskStatus.closedSection.pointer}</Text>}

        <Text style={styles.subTitle}>Triggered Risks</Text>
        <Text style={styles.paragraph}>{model.riskStatus.triggeredSection.sentence}</Text>
        <Table
          headers={['Risk', 'Trigger Date(s)', model.riskStatus.triggeredSection.statusColumnLabel]}
          widths={[48, 26, 26]}
          rows={model.riskStatus.triggeredSection.rows.map((r) => [
            r.code ? `${r.title} (${r.code})` : r.title,
            // A single space keeps an undated cell blank instead of the table's "—" placeholder.
            formatTriggerDates(r.triggerDates) || ' ',
            r.statusAtEnd,
          ])}
        />

        <Text style={styles.sectionTitle}>Mitigation and Shared Responsibilities</Text>
        <Text style={styles.paragraph}>{model.mitigation.sentence}</Text>
        {model.mitigation.progressTable && (
          <View>
            <Text style={styles.subTitle}>Mitigation Implementation Progress</Text>
            <Table
              headers={['Applied', 'In Progress', 'Not Started', 'Total']}
              widths={[25, 25, 25, 25]}
              rows={[[
                String(model.mitigation.progressTable.applied),
                String(model.mitigation.progressTable.inProgress),
                String(model.mitigation.progressTable.notStarted),
                String(model.mitigation.progressTable.total),
              ]]}
            />
          </View>
        )}

        <SectionWithTable
          title="Consortium Meetings"
          summary={model.meetings.sentence}
          headers={['Date', 'Meeting Title', 'Invited Organizations']}
          widths={[18, 32, 50]}
          rows={model.meetings.rows.map((m) => [m.date || '—', m.title, formatInvitedOrganizations(m.invitedOrganizations)])}
        />

        <SectionWithTable
          title="Action Item Status"
          summary={model.actionItems.sentence}
          headers={['Action Item', 'Created', 'Responsible Organization(s)', 'Status']}
          widths={[35, 12, 37, 16]}
          rows={model.actionItems.rows.map((a) => [a.title, a.createdAt || '—', formatResponsibleOrganizations(a.responsibleOrganizations), a.status])}
        />

        {registerInline && (
          <View>
            <Text style={styles.sectionTitle}>Shared Risk Register</Text>
            <RegisterTable title="Open Risks" rows={model.register.openRows} />
            <RegisterTable title="Closed Risks" rows={model.register.closedRows} />
          </View>
        )}

        {registerIsAnnex && (
          <View break>
            <Text style={styles.sectionTitle}>Annex A. Shared Risk Register</Text>
            <RegisterTable title="Open Risks" rows={model.register.openRows} />
            <RegisterTable title="Closed Risks" rows={model.register.closedRows} />
          </View>
        )}

        {model.annexB.included && (
          <View break>
            <Text style={styles.sectionTitle}>{model.annexB.label}</Text>
            {model.annexB.meetings.map((m) => (
              <View key={m.id} wrap={false} style={{ marginBottom: 10 }}>
                <Text style={styles.subTitle}>{m.date ? `${m.date} -- ${m.title}` : m.title}</Text>
                {m.agenda && <Text style={styles.paragraph}>Agenda: {m.agenda}</Text>}
                {m.minutes && <Text style={styles.paragraph}>Minutes: {m.minutes}</Text>}
              </View>
            ))}
          </View>
        )}

        <Footer />
      </Page>
    </Document>
  );
}
