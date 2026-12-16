import React, { useState } from 'react';
import Modal from '@/components/common/Modal';
import Button from '@/components/common/Button';
import {
  PeriodicReportModel,
  PeriodicReportRegisterRow,
  PeriodicReportRiskRow,
  formatPartner,
  formatTriggerDates,
  formatInvitedOrganizations,
  formatResponsibleOrganizations,
} from '@/lib/api/services/periodicReport';
import { exportPeriodicReportToPdf } from '@/lib/reports/exportPeriodicReportToPdf';
import { exportPeriodicReportToDocx } from '@/lib/reports/exportPeriodicReportToDocx';
import { exportPeriodicReportToExcel, exportPeriodicReportToCsv } from '@/lib/reports/periodicReportExporters';
import { showToast } from '@/lib/utils/toast';

interface PeriodicReportPreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  model: PeriodicReportModel | null;
}

function RiskMiniTable({ rows, lastColumnLabel, lastColumnValue }: { rows: PeriodicReportRiskRow[]; lastColumnLabel: string; lastColumnValue: (r: PeriodicReportRiskRow) => string }) {
  if (rows.length === 0) return <p className="text-xs text-gray-400 mb-2">None.</p>;
  return (
    <div className="border border-gray-200 rounded-lg overflow-hidden mb-2">
      <table className="min-w-full text-xs">
        <thead className="bg-gray-50">
          <tr>
            <th className="px-2.5 py-1.5 text-left font-semibold text-gray-700">Risk</th>
            <th className="px-2.5 py-1.5 text-left font-semibold text-gray-700">Score</th>
            <th className="px-2.5 py-1.5 text-left font-semibold text-gray-700">{lastColumnLabel}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className="border-t border-gray-100">
              <td className="px-2.5 py-1.5 text-gray-700">{r.code ? `${r.title} (${r.code})` : r.title}</td>
              <td className="px-2.5 py-1.5 text-gray-700">{r.score}</td>
              <td className="px-2.5 py-1.5 text-gray-700">{lastColumnValue(r) || '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function RegisterMiniTable({ rows }: { rows: PeriodicReportRegisterRow[] }) {
  if (rows.length === 0) return <p className="text-xs text-gray-400 mb-2">None.</p>;
  return (
    <div className="border border-gray-200 rounded-lg overflow-hidden mb-3 max-h-[220px] overflow-y-auto">
      <table className="min-w-full text-xs">
        <thead className="bg-gray-50 sticky top-0">
          <tr>
            <th className="px-2.5 py-1.5 text-left font-semibold text-gray-700">Risk</th>
            <th className="px-2.5 py-1.5 text-left font-semibold text-gray-700">Score</th>
            <th className="px-2.5 py-1.5 text-left font-semibold text-gray-700">Status</th>
            <th className="px-2.5 py-1.5 text-left font-semibold text-gray-700">Mitigation</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className="border-t border-gray-100">
              <td className="px-2.5 py-1.5 text-gray-700">{r.code ? `${r.title} (${r.code})` : r.title}</td>
              <td className="px-2.5 py-1.5 text-gray-700">{r.score}</td>
              <td className="px-2.5 py-1.5 text-gray-700">{r.statusAsOf}</td>
              <td className="px-2.5 py-1.5 text-gray-700">{r.mitigation.text}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function PeriodicReportPreviewModal({ isOpen, onClose, model }: PeriodicReportPreviewModalProps) {
  const [downloading, setDownloading] = useState<'pdf' | 'word' | 'excel' | 'csv' | null>(null);

  if (!model) return null;

  const handleDownload = async (format: 'pdf' | 'word' | 'excel' | 'csv') => {
    setDownloading(format);
    try {
      if (format === 'pdf') await exportPeriodicReportToPdf(model);
      else if (format === 'word') await exportPeriodicReportToDocx(model);
      else if (format === 'excel') exportPeriodicReportToExcel(model);
      else exportPeriodicReportToCsv(model);
    } catch (error) {
      console.error(`Error exporting ${format} periodic report:`, error);
      showToast.error(`Failed to generate the ${format === 'word' ? 'Word' : format.toUpperCase()} file`);
    } finally {
      setDownloading(null);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={`${model.consortium.name} -- Periodic Risk Sharing Report`} size="2xl">
      <div className="space-y-5">
        <div className="rounded-xl border border-[#2a9d8f]/30 bg-[#F5FAF9] p-4">
          <p className="text-sm font-semibold text-[#0b1320]">Reporting period: {model.period.startDate} to {model.period.endDate}</p>
          <p className="text-xs text-gray-500 mt-0.5">Generated {new Date(model.generatedAt).toLocaleString()}</p>
        </div>

        {model.internalNotes.length > 0 && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3">
            <p className="text-xs font-semibold text-amber-800">Data notes for the facilitator (not included in the downloads)</p>
            <ul className="list-disc pl-5 mt-1 text-xs text-amber-900 space-y-0.5">
              {model.internalNotes.map((note, index) => <li key={index}>{note}</li>)}
            </ul>
          </div>
        )}

        <div>
          <h4 className="text-sm font-semibold text-[#0b1320] mb-1.5">About the Consortium</h4>
          <p className="text-sm text-gray-700">
            {model.aboutConsortium.sentence}
            {model.aboutConsortium.typeBreakdownSentence ? ` ${model.aboutConsortium.typeBreakdownSentence}` : ''}
          </p>
          {model.aboutConsortium.description && <p className="text-sm text-gray-500 mt-1">{model.aboutConsortium.description}</p>}
          {model.aboutConsortium.organizations.length > 0 && (
            <ul className="list-disc pl-5 mt-1 text-sm text-gray-700">
              {model.aboutConsortium.organizations.map((org) => (
                <li key={org.id}>{formatPartner(org)}</li>
              ))}
            </ul>
          )}
        </div>

        <div>
          <h4 className="text-sm font-semibold text-[#0b1320] mb-1.5">Consortium Risk Status</h4>
          <p className="text-sm text-gray-700 mb-2">{model.riskStatus.opening}</p>

          <p className="text-xs font-semibold text-gray-600 mt-3 mb-1">Critical Risks</p>
          <p className="text-sm text-gray-700 mb-1.5">{model.riskStatus.critical.sentence}</p>
          <RiskMiniTable rows={model.riskStatus.critical.rows} lastColumnLabel="Status" lastColumnValue={(r) => r.statusAsOf} />
          {model.riskStatus.critical.tableNote && <p className="text-xs text-gray-500">{model.riskStatus.critical.tableNote}</p>}
          {model.riskStatus.critical.pointer && <p className="text-xs text-gray-500">{model.riskStatus.critical.pointer}</p>}

          <p className="text-xs font-semibold text-gray-600 mt-3 mb-1">Closed Risks</p>
          <p className="text-sm text-gray-700 mb-1.5">{model.riskStatus.closedSection.sentence}</p>
          {model.riskStatus.closedSection.tableNote && <p className="text-sm text-gray-700 mb-1.5">{model.riskStatus.closedSection.tableNote}</p>}
          <RiskMiniTable rows={model.riskStatus.closedSection.rows} lastColumnLabel="Closed Date" lastColumnValue={(r) => r.closedAt || ''} />
          {model.riskStatus.closedSection.pointer && <p className="text-xs text-gray-500">{model.riskStatus.closedSection.pointer}</p>}

          <p className="text-xs font-semibold text-gray-600 mt-3 mb-1">Triggered Risks</p>
          <p className="text-sm text-gray-700 mb-1.5">{model.riskStatus.triggeredSection.sentence}</p>
          {model.riskStatus.triggeredSection.rows.length > 0 && (
            <div className="border border-gray-200 rounded-lg overflow-hidden mb-2">
              <table className="min-w-full text-xs">
                <thead className="bg-gray-50">
                  <tr>
                    <th className="px-2.5 py-1.5 text-left font-semibold text-gray-700">Risk</th>
                    <th className="px-2.5 py-1.5 text-left font-semibold text-gray-700">Trigger Date(s)</th>
                    <th className="px-2.5 py-1.5 text-left font-semibold text-gray-700">{model.riskStatus.triggeredSection.statusColumnLabel}</th>
                  </tr>
                </thead>
                <tbody>
                  {model.riskStatus.triggeredSection.rows.map((r) => (
                    <tr key={r.id} className="border-t border-gray-100 align-top">
                      <td className="px-2.5 py-1.5 text-gray-700">{r.code ? `${r.title} (${r.code})` : r.title}</td>
                      <td className="px-2.5 py-1.5 text-gray-700">
                        {formatTriggerDates(r.triggerDates)}
                      </td>
                      <td className="px-2.5 py-1.5 text-gray-700">{r.statusAtEnd}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div>
          <h4 className="text-sm font-semibold text-[#0b1320] mb-1.5">Mitigation and Shared Responsibilities</h4>
          <p className="text-sm text-gray-700">{model.mitigation.sentence}</p>
          {model.mitigation.progressTable && (
            <>
              <p className="text-xs font-semibold text-gray-600 mt-3 mb-1">Mitigation Implementation Progress</p>
              <div className="border border-gray-200 rounded-lg overflow-hidden">
                <table className="min-w-full text-xs">
                  <thead className="bg-gray-50">
                    <tr>
                      <th className="px-2.5 py-1.5 text-left font-semibold text-gray-700">Applied</th>
                      <th className="px-2.5 py-1.5 text-left font-semibold text-gray-700">In Progress</th>
                      <th className="px-2.5 py-1.5 text-left font-semibold text-gray-700">Not Started</th>
                      <th className="px-2.5 py-1.5 text-left font-semibold text-gray-700">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr className="border-t border-gray-100">
                      <td className="px-2.5 py-1.5 text-gray-700">{model.mitigation.progressTable.applied}</td>
                      <td className="px-2.5 py-1.5 text-gray-700">{model.mitigation.progressTable.inProgress}</td>
                      <td className="px-2.5 py-1.5 text-gray-700">{model.mitigation.progressTable.notStarted}</td>
                      <td className="px-2.5 py-1.5 text-gray-700">{model.mitigation.progressTable.total}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>

        <div>
          <h4 className="text-sm font-semibold text-[#0b1320] mb-1.5">Consortium Meetings</h4>
          <p className="text-sm text-gray-700 mb-1.5">{model.meetings.sentence}</p>
          {model.meetings.rows.length > 0 && (
            <div className="border border-gray-200 rounded-lg overflow-hidden">
              <table className="min-w-full text-xs">
                <thead className="bg-gray-50">
                  <tr>
                    <th className="px-2.5 py-1.5 text-left font-semibold text-gray-700">Date</th>
                    <th className="px-2.5 py-1.5 text-left font-semibold text-gray-700">Meeting Title</th>
                    <th className="px-2.5 py-1.5 text-left font-semibold text-gray-700">Invited Organizations</th>
                  </tr>
                </thead>
                <tbody>
                  {model.meetings.rows.map((m) => (
                    <tr key={m.id} className="border-t border-gray-100">
                      <td className="px-2.5 py-1.5 text-gray-700">{m.date || '—'}</td>
                      <td className="px-2.5 py-1.5 text-gray-700">{m.title}</td>
                      <td className="px-2.5 py-1.5 text-gray-700">{formatInvitedOrganizations(m.invitedOrganizations)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div>
          <h4 className="text-sm font-semibold text-[#0b1320] mb-1.5">Action Item Status ({model.actionItems.rows.length})</h4>
          <p className="text-sm text-gray-700 mb-1.5">{model.actionItems.sentence}</p>
          {model.actionItems.rows.length > 0 && (
            <div className="border border-gray-200 rounded-lg overflow-hidden max-h-[220px] overflow-y-auto">
              <table className="min-w-full text-xs">
                <thead className="bg-gray-50 sticky top-0">
                  <tr>
                    <th className="px-2.5 py-1.5 text-left font-semibold text-gray-700">Action Item</th>
                    <th className="px-2.5 py-1.5 text-left font-semibold text-gray-700">Created</th>
                    <th className="px-2.5 py-1.5 text-left font-semibold text-gray-700">Responsible Organization(s)</th>
                    <th className="px-2.5 py-1.5 text-left font-semibold text-gray-700">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {model.actionItems.rows.map((a) => (
                    <tr key={a.id} className="border-t border-gray-100">
                      <td className="px-2.5 py-1.5 text-gray-700">{a.title}</td>
                      <td className="px-2.5 py-1.5 text-gray-700 whitespace-nowrap">{a.createdAt || '—'}</td>
                      <td className="px-2.5 py-1.5 text-gray-700">{formatResponsibleOrganizations(a.responsibleOrganizations)}</td>
                      <td className="px-2.5 py-1.5 text-gray-700">{a.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {model.register.placement !== 'empty' && (
          <div>
            <h4 className="text-sm font-semibold text-[#0b1320] mb-1.5">
              {model.register.placement === 'annex' ? 'Annex A. Shared Risk Register' : 'Shared Risk Register'}
            </h4>
            <p className="text-xs font-semibold text-gray-600 mb-1">Open Risks</p>
            <RegisterMiniTable rows={model.register.openRows} />
            <p className="text-xs font-semibold text-gray-600 mb-1">Closed Risks</p>
            <RegisterMiniTable rows={model.register.closedRows} />
          </div>
        )}

        {model.annexB.included && (
          <div>
            <h4 className="text-sm font-semibold text-[#0b1320] mb-1.5">{model.annexB.label}</h4>
            {model.annexB.meetings.map((m) => (
              <div key={m.id} className="mb-2 text-sm text-gray-700">
                <p className="font-medium">{m.date ? `${m.date} -- ${m.title}` : m.title}</p>
                {m.agenda && <p className="text-xs text-gray-500 mt-0.5">Agenda: {m.agenda}</p>}
                {m.minutes && <p className="text-xs text-gray-500 mt-0.5">Minutes: {m.minutes}</p>}
              </div>
            ))}
          </div>
        )}

        <div className="flex flex-col sm:flex-row gap-2 justify-end pt-2 border-t border-gray-100">
          <Button variant="outline" loading={downloading === 'csv'} disabled={!!downloading} onClick={() => handleDownload('csv')}>
            Download CSV
          </Button>
          <Button variant="outline" loading={downloading === 'excel'} disabled={!!downloading} onClick={() => handleDownload('excel')}>
            Download Excel
          </Button>
          <Button variant="outline" loading={downloading === 'word'} disabled={!!downloading} onClick={() => handleDownload('word')}>
            Download Word
          </Button>
          <Button variant="primary" loading={downloading === 'pdf'} disabled={!!downloading} onClick={() => handleDownload('pdf')}>
            Download PDF
          </Button>
        </div>
      </div>
    </Modal>
  );
}
