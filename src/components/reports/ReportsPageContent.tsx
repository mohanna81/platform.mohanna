'use client';
import React, { useState, useMemo } from 'react';
import Layout from '@/components/common/Layout';
import Dropdown from '@/components/common/Dropdown';
import InputField from '@/components/common/InputField';
import Button from '@/components/common/Button';
import PeriodicReportPreviewModal from './PeriodicReportPreviewModal';
import { useConsortium } from '@/lib/context/ConsortiumContext';
import { showToast } from '@/lib/utils/toast';
import { periodicReportService, PeriodicReportModel } from '@/lib/api/services/periodicReport';

// The Reports page offers one report: the Periodic Risk Sharing Report.
// (The earlier per-record Risk / Action Item / Meeting and Consortium
// report tabs were retired in its favour.)
export default function ReportsPageContent() {
  const { effectiveConsortiumIds, allConsortia } = useConsortium();

  const [selectedConsortiumId, setSelectedConsortiumId] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const [generating, setGenerating] = useState(false);
  const [previewModel, setPreviewModel] = useState<PeriodicReportModel | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);

  const consortiumOptions = useMemo(
    () => [
      { value: '', label: 'Select a consortium...' },
      ...allConsortia
        .filter((c) => effectiveConsortiumIds.includes(c._id))
        .map((c) => ({ value: c._id, label: c.name })),
    ],
    [allConsortia, effectiveConsortiumIds]
  );

  const handleGenerate = async () => {
    if (!selectedConsortiumId) {
      showToast.error('Select a consortium first');
      return;
    }
    if (!dateFrom || !dateTo) {
      showToast.error('Select both a start and end date');
      return;
    }
    setGenerating(true);
    try {
      const response = await periodicReportService.generate({
        consortiumId: selectedConsortiumId,
        startDate: dateFrom,
        endDate: dateTo,
      });
      if (!response.success || !response.data?.data) {
        showToast.error(response.error || 'Failed to generate the periodic report');
        return;
      }
      setPreviewModel(response.data.data);
      setPreviewOpen(true);
    } catch (error) {
      console.error('Error generating periodic report:', error);
      showToast.error('Failed to generate the periodic report');
    } finally {
      setGenerating(false);
    }
  };

  return (
    <Layout>
      <div className="min-h-screen px-2 sm:px-3 md:px-4 py-6">
        <div className="flex flex-col gap-2 mb-6 w-full">
          <h1 className="text-2xl sm:text-3xl font-bold text-black">Reports</h1>
          <p className="text-sm text-gray-500 max-w-3xl">
            Generate the Periodic Risk Sharing Report, a donor-ready report for one consortium over a reporting
            period. It covers the consortium&apos;s
            risk status, mitigation progress and shared responsibilities, meetings, and action items as they stood
            during the period you choose. Preview it, then download it as PDF, Word, Excel or CSV.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 bg-white border border-gray-200 rounded-xl shadow-sm p-3 mb-6 w-full">
          <Dropdown
            options={consortiumOptions}
            value={selectedConsortiumId}
            onChange={setSelectedConsortiumId}
            size="md"
            searchable
            className="w-full sm:w-auto min-w-[220px] bg-white"
          />
          <div className="flex items-center gap-1.5">
            <span className="text-sm text-gray-500 whitespace-nowrap">Reporting period:</span>
            <InputField type="date" value={dateFrom} onChange={setDateFrom} size="md" className="bg-white" />
            <span className="text-sm text-gray-400">to</span>
            <InputField type="date" value={dateTo} onChange={setDateTo} size="md" className="bg-white" />
          </div>
        </div>

        <div className="flex justify-end mt-4">
          <Button
            variant="primary"
            loading={generating}
            onClick={handleGenerate}
            disabled={!selectedConsortiumId || !dateFrom || !dateTo || generating}
          >
            Generate Periodic Report
          </Button>
        </div>

        <PeriodicReportPreviewModal
          isOpen={previewOpen}
          onClose={() => setPreviewOpen(false)}
          model={previewModel}
        />
      </div>
    </Layout>
  );
}
