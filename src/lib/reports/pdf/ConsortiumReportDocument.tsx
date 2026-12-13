import React from 'react';
import { Document, Page, View, Text, Image, StyleSheet } from '@react-pdf/renderer';
import { ConsortiumReportModel } from '../consortiumReport';
import { RISK_COLUMNS, ACTION_ITEM_COLUMNS, MEETING_COLUMNS } from '../columns';
import { ReportColumn } from '../types';
import { Risk } from '@/lib/api/services/risks';
import { ActionItem } from '@/lib/api/services/actionitems';
import { Meeting } from '@/lib/api/services/meetings';

const TEAL = '#2a9d8f';
const PEACH = '#FBBF77';
const DARK = '#0b1320';
const BORDER = '#E5E7EB';

const styles = StyleSheet.create({
  page: {
    paddingTop: 90,
    paddingBottom: 50,
    paddingHorizontal: 36,
    fontSize: 10,
    color: DARK,
    fontFamily: 'Helvetica',
  },
  header: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 36,
    paddingTop: 24,
    paddingBottom: 14,
    borderBottomWidth: 2,
    borderBottomColor: TEAL,
  },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  logo: { width: 110, height: 38, objectFit: 'contain' },
  reportTitle: { fontSize: 16, fontFamily: 'Helvetica-Bold', color: DARK },
  generatedMeta: { fontSize: 8, color: '#6B7280', textAlign: 'right' },
  filtersBox: { marginTop: 8, padding: 6, backgroundColor: '#F5FAF9', borderRadius: 4 },
  filtersText: { fontSize: 8, color: '#374151' },
  footer: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 36,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: BORDER,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  footerText: { fontSize: 8, color: '#9CA3AF' },
  sectionTitle: { fontSize: 13, fontFamily: 'Helvetica-Bold', color: TEAL, marginTop: 18, marginBottom: 6 },
  summaryBar: {
    flexDirection: 'row',
    backgroundColor: PEACH,
    borderRadius: 4,
    paddingVertical: 8,
    paddingHorizontal: 10,
    marginBottom: 10,
  },
  summaryBarText: { fontSize: 10, fontFamily: 'Helvetica-Bold', color: DARK },
  emptyText: { fontSize: 9, color: '#9CA3AF', marginBottom: 10 },
  itemCard: { borderWidth: 1, borderColor: BORDER, borderRadius: 4, padding: 8, marginBottom: 8 },
  itemCardTitle: { fontSize: 10, fontFamily: 'Helvetica-Bold', color: DARK, marginBottom: 4 },
  itemCardRow: { flexDirection: 'row', marginBottom: 2 },
  itemCardLabel: { width: 110, fontSize: 8, color: '#6B7280' },
  itemCardValue: { flex: 1, fontSize: 8, color: DARK },
});

function Header({ model }: { model: ConsortiumReportModel }) {
  return (
    <View style={styles.header} fixed>
      <View style={styles.headerRow}>
        {/* eslint-disable-next-line jsx-a11y/alt-text */}
        <Image style={styles.logo} src="/Images/logo.png" />
        <Text style={styles.reportTitle}>{model.consortiumName} -- Consortium Report</Text>
        <Text style={styles.generatedMeta}>
          Generated {model.generatedAt.toLocaleString()}{'\n'}by {model.generatedBy}
        </Text>
      </View>
      {model.filtersSummary.length > 0 && (
        <View style={styles.filtersBox}>
          <Text style={styles.filtersText}>Filters: {model.filtersSummary.join(' · ')}</Text>
        </View>
      )}
    </View>
  );
}

function Footer() {
  return (
    <View style={styles.footer} fixed>
      <Text style={styles.footerText}>Risk Sharing Platform</Text>
      <Text style={styles.footerText} render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`} />
    </View>
  );
}

function Section<T>({ title, items, columns }: { title: string; items: T[]; columns: ReportColumn<T>[] }) {
  return (
    <View>
      <Text style={styles.sectionTitle}>{title}</Text>
      {items.length === 0 ? (
        <Text style={styles.emptyText}>No {title.toLowerCase()} for this consortium.</Text>
      ) : (
        <>
          <View style={styles.summaryBar}>
            <Text style={styles.summaryBarText}>{items.length} {title.toLowerCase()} included</Text>
          </View>
          {items.map((item, index) => (
            <View key={index} style={styles.itemCard} wrap={false}>
              <Text style={styles.itemCardTitle}>
                {index + 1}. {columns[0]?.value(item) || title}
              </Text>
              {columns.slice(1).map((column) => (
                <View key={column.key} style={styles.itemCardRow}>
                  <Text style={styles.itemCardLabel}>{column.label}</Text>
                  <Text style={styles.itemCardValue}>{column.value(item) || '—'}</Text>
                </View>
              ))}
            </View>
          ))}
        </>
      )}
    </View>
  );
}

export default function ConsortiumReportDocument({ model }: { model: ConsortiumReportModel }) {
  return (
    <Document title={`${model.consortiumName} Consortium Report`} author="Risk Sharing Platform">
      <Page size="A4" style={styles.page} wrap>
        <Header model={model} />
        <Section<Risk> title="Risks" items={model.risks} columns={RISK_COLUMNS} />
        <Section<ActionItem> title="Action Items" items={model.actionItems} columns={ACTION_ITEM_COLUMNS} />
        <Section<Meeting> title="Meetings" items={model.meetings} columns={MEETING_COLUMNS} />
        <Footer />
      </Page>
    </Document>
  );
}
