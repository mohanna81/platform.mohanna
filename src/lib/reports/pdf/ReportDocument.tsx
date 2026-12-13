import React from 'react';
import { Document, Page, View, Text, Image, StyleSheet } from '@react-pdf/renderer';
import { ReportModel, REPORT_ENTITY_LABELS } from '../types';

// 'Helvetica' / 'Helvetica-Bold' are standard PDF fonts react-pdf recognizes
// by name with no Font.register call needed.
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
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  logo: { width: 110, height: 38, objectFit: 'contain' },
  reportTitle: { fontSize: 16, fontFamily: 'Helvetica-Bold', color: DARK },
  generatedMeta: { fontSize: 8, color: '#6B7280', textAlign: 'right' },
  filtersBox: {
    marginTop: 8,
    padding: 6,
    backgroundColor: '#F5FAF9',
    borderRadius: 4,
  },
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
  sectionTitle: {
    fontSize: 12,
    fontFamily: 'Helvetica-Bold',
    color: TEAL,
    marginTop: 14,
    marginBottom: 6,
  },
  detailRow: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
    paddingVertical: 5,
  },
  detailLabel: { width: 130, fontSize: 9, fontFamily: 'Helvetica-Bold', color: '#374151' },
  detailValue: { flex: 1, fontSize: 9, color: DARK },
  summaryBar: {
    flexDirection: 'row',
    backgroundColor: PEACH,
    borderRadius: 4,
    paddingVertical: 8,
    paddingHorizontal: 10,
    marginBottom: 10,
  },
  summaryBarText: { fontSize: 10, fontFamily: 'Helvetica-Bold', color: DARK },
  itemCard: {
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 4,
    padding: 8,
    marginBottom: 8,
  },
  itemCardTitle: {
    fontSize: 10,
    fontFamily: 'Helvetica-Bold',
    color: DARK,
    marginBottom: 4,
  },
  itemCardRow: { flexDirection: 'row', marginBottom: 2 },
  itemCardLabel: { width: 110, fontSize: 8, color: '#6B7280' },
  itemCardValue: { flex: 1, fontSize: 8, color: DARK },
});

function Header<T>({ model }: { model: ReportModel<T> }) {
  const label = REPORT_ENTITY_LABELS[model.type];
  return (
    <View style={styles.header} fixed>
      <View style={styles.headerRow}>
        {/* eslint-disable-next-line jsx-a11y/alt-text */}
        <Image style={styles.logo} src="/Images/logo.png" />
        <Text style={styles.reportTitle}>
          {model.isCombined ? `${label.plural} Report` : `${label.singular} Report`}
        </Text>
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
      <Text
        style={styles.footerText}
        render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`}
      />
    </View>
  );
}

function SingleItemDetail<T>({ model }: { model: ReportModel<T> }) {
  const item = model.items[0];
  return (
    <View>
      <Text style={styles.sectionTitle}>{REPORT_ENTITY_LABELS[model.type].singular} Detail</Text>
      {model.columns.map((column) => (
        <View key={column.key} style={styles.detailRow} wrap={false}>
          <Text style={styles.detailLabel}>{column.label}</Text>
          <Text style={styles.detailValue}>{column.value(item) || '—'}</Text>
        </View>
      ))}
    </View>
  );
}

function CombinedSummary<T>({ model }: { model: ReportModel<T> }) {
  const label = REPORT_ENTITY_LABELS[model.type];
  return (
    <View>
      <View style={styles.summaryBar}>
        <Text style={styles.summaryBarText}>
          {model.items.length} {model.items.length === 1 ? label.singular : label.plural} included in this report
        </Text>
      </View>
      {model.items.map((item, index) => (
        <View key={index} style={styles.itemCard} wrap={false}>
          <Text style={styles.itemCardTitle}>
            {index + 1}. {model.columns[0]?.value(item) || label.singular}
          </Text>
          {model.columns.slice(1).map((column) => (
            <View key={column.key} style={styles.itemCardRow}>
              <Text style={styles.itemCardLabel}>{column.label}</Text>
              <Text style={styles.itemCardValue}>{column.value(item) || '—'}</Text>
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

export default function ReportDocument<T>({ model }: { model: ReportModel<T> }) {
  return (
    <Document title={`${REPORT_ENTITY_LABELS[model.type].plural} Report`} author="Risk Sharing Platform">
      <Page size="A4" style={styles.page} wrap>
        <Header model={model} />
        {model.isCombined ? <CombinedSummary model={model} /> : <SingleItemDetail model={model} />}
        <Footer />
      </Page>
    </Document>
  );
}
