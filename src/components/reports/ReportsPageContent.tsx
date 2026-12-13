'use client';
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import Layout from '@/components/common/Layout';
import Dropdown from '@/components/common/Dropdown';
import InputField from '@/components/common/InputField';
import Button from '@/components/common/Button';
import RotatingMessageLoader from '@/components/common/RotatingMessageLoader';
import ReportResultsTable from './ReportResultsTable';
import ReportPreviewModal from './ReportPreviewModal';
import { useAuth } from '@/lib/auth/AuthContext';
import { useConsortium } from '@/lib/context/ConsortiumContext';
import { showToast } from '@/lib/utils/toast';
import { Risk } from '@/lib/api/services/risks';
import { ActionItem } from '@/lib/api/services/actionitems';
import { Meeting } from '@/lib/api/services/meetings';
import { ReportEntityType, ReportModel, ReportColumn, REPORT_ENTITY_LABELS } from '@/lib/reports/types';
import { fetchFacilitatorRisks, riskHighPriority } from '@/lib/reports/riskData';
import { fetchFacilitatorActionItems, isActionItemOverdue } from '@/lib/reports/actionItemData';
import { fetchFacilitatorMeetings } from '@/lib/reports/meetingData';
import { RISK_COLUMNS, ACTION_ITEM_COLUMNS, MEETING_COLUMNS } from '@/lib/reports/columns';

const TYPE_OPTIONS: { value: ReportEntityType; label: string }[] = [
  { value: 'risk', label: 'Risks' },
  { value: 'actionItem', label: 'Action Items' },
  { value: 'meeting', label: 'Meetings' },
];

const RISK_STATUS_OPTIONS = [
  { value: '', label: 'All Statuses' },
  { value: 'Pending', label: 'Pending' },
  { value: 'Approved', label: 'Approved' },
  { value: 'Rejected', label: 'Rejected' },
  { value: 'Closed', label: 'Closed' },
];

const RISK_CATEGORY_OPTIONS = [
  { value: '', label: 'All Categories' },
  { value: 'safety', label: 'Safety' },
  { value: 'security', label: 'Security' },
  { value: 'fiduciary', label: 'Fiduciary' },
  { value: 'legal_compliance', label: 'Legal / Compliance' },
  { value: 'operational', label: 'Operational' },
  { value: 'reputational', label: 'Reputational' },
  { value: 'information', label: 'Information' },
  { value: 'ethical', label: 'Ethical' },
];

const ACTION_ITEM_STATUS_OPTIONS = [
  { value: '', label: 'All Statuses' },
  { value: 'In Progress', label: 'In Progress' },
  { value: 'At Risk', label: 'At Risk' },
  { value: 'Complete', label: 'Complete' },
];

const MEETING_STATUS_OPTIONS = [
  { value: '', label: 'All Statuses' },
  { value: 'Scheduled', label: 'Scheduled' },
  { value: 'Completed', label: 'Completed' },
  { value: 'Cancelled', label: 'Cancelled' },
];

const MEETING_TYPE_OPTIONS = [
  { value: '', label: 'All Types' },
  { value: 'Virtual', label: 'Virtual' },
  { value: 'Physical', label: 'Physical' },
];

export default function ReportsPageContent() {
  const { user } = useAuth();
  const { effectiveConsortiumIds, isFilterActive, consortiaLoading } = useConsortium();

  const [activeType, setActiveType] = useState<ReportEntityType>('risk');
  const [loading, setLoading] = useState(true);

  const [risks, setRisks] = useState<Risk[]>([]);
  const [actionItems, setActionItems] = useState<ActionItem[]>([]);
  const [meetings, setMeetings] = useState<Meeting[]>([]);

  const [search, setSearch] = useState('');
  const [riskStatus, setRiskStatus] = useState('');
  const [riskCategory, setRiskCategory] = useState('');
  const [highPriorityOnly, setHighPriorityOnly] = useState(false);
  const [actionItemStatus, setActionItemStatus] = useState('');
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [meetingStatus, setMeetingStatus] = useState('');
  const [meetingType, setMeetingType] = useState('');
  // Applies to risk.createdAt / actionItem.implementationDate / meeting.date
  // depending on activeType -- one shared pair instead of three near-identical
  // ones since only one is ever visible at a time.
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [previewModel, setPreviewModel] = useState<ReportModel<Risk | ActionItem | Meeting> | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);

  const loadData = useCallback(async () => {
    if (!user || consortiaLoading) return;
    setLoading(true);
    try {
      const [riskData, actionItemData, meetingData] = await Promise.all([
        fetchFacilitatorRisks(user, effectiveConsortiumIds),
        fetchFacilitatorActionItems(user, effectiveConsortiumIds),
        fetchFacilitatorMeetings(user, effectiveConsortiumIds),
      ]);
      setRisks(riskData);
      setActionItems(actionItemData);
      setMeetings(meetingData);
    } catch (error) {
      console.error('Error loading report data:', error);
      showToast.error('Failed to load data for reports');
    } finally {
      setLoading(false);
    }
  }, [user, effectiveConsortiumIds, consortiaLoading]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleTypeChange = (type: ReportEntityType) => {
    setActiveType(type);
    setSearch('');
    setRiskStatus('');
    setRiskCategory('');
    setHighPriorityOnly(false);
    setActionItemStatus('');
    setOverdueOnly(false);
    setMeetingStatus('');
    setMeetingType('');
    setDateFrom('');
    setDateTo('');
    setSelectedIds(new Set());
  };

  // Inclusive on both ends -- a "to" date of 2026-01-10 includes records
  // dated anywhere on the 10th, not just up to midnight at its start.
  const withinDateRange = (value?: string | null) => {
    if (!dateFrom && !dateTo) return true;
    if (!value) return false;
    const date = new Date(value).getTime();
    if (dateFrom && date < new Date(dateFrom).getTime()) return false;
    if (dateTo && date > new Date(dateTo).getTime() + 24 * 60 * 60 * 1000 - 1) return false;
    return true;
  };

  const filteredRisks = useMemo(() => {
    const searchLower = search.trim().toLowerCase();
    return risks.filter((risk) => {
      if (riskStatus && risk.status !== riskStatus) return false;
      if (riskCategory && risk.category !== riskCategory) return false;
      if (highPriorityOnly && !riskHighPriority(risk)) return false;
      if (!withinDateRange(risk.createdAt)) return false;
      if (searchLower) {
        const haystack = `${risk.title} ${risk.statement} ${risk.code}`.toLowerCase();
        if (!haystack.includes(searchLower)) return false;
      }
      return true;
    });
  }, [risks, riskStatus, riskCategory, highPriorityOnly, search, dateFrom, dateTo]);

  const filteredActionItems = useMemo(() => {
    const searchLower = search.trim().toLowerCase();
    return actionItems.filter((item) => {
      if (actionItemStatus && item.status !== actionItemStatus) return false;
      if (overdueOnly && !isActionItemOverdue(item)) return false;
      if (!withinDateRange(item.implementationDate)) return false;
      if (searchLower) {
        const haystack = `${item.title} ${item.description}`.toLowerCase();
        if (!haystack.includes(searchLower)) return false;
      }
      return true;
    });
  }, [actionItems, actionItemStatus, overdueOnly, search, dateFrom, dateTo]);

  const filteredMeetings = useMemo(() => {
    const searchLower = search.trim().toLowerCase();
    return meetings.filter((meeting) => {
      if (meetingStatus && meeting.status !== meetingStatus) return false;
      if (meetingType && meeting.meetingType !== meetingType) return false;
      if (!withinDateRange(meeting.date)) return false;
      if (searchLower) {
        const haystack = `${meeting.title} ${meeting.agenda}`.toLowerCase();
        if (!haystack.includes(searchLower)) return false;
      }
      return true;
    });
  }, [meetings, meetingStatus, meetingType, search, dateFrom, dateTo]);

  const filtersSummary = useMemo(() => {
    const summary: string[] = [];
    if (isFilterActive) summary.push('Consortium filter applied');
    if (search.trim()) summary.push(`Search: "${search.trim()}"`);
    if (dateFrom || dateTo) {
      const dateLabel = activeType === 'risk' ? 'Created' : activeType === 'actionItem' ? 'Implementation date' : 'Date';
      summary.push(`${dateLabel}: ${dateFrom || '…'} to ${dateTo || '…'}`);
    }
    if (activeType === 'risk') {
      if (riskStatus) summary.push(`Status: ${riskStatus}`);
      if (riskCategory) summary.push(`Category: ${riskCategory}`);
      if (highPriorityOnly) summary.push('High priority only');
    } else if (activeType === 'actionItem') {
      if (actionItemStatus) summary.push(`Status: ${actionItemStatus}`);
      if (overdueOnly) summary.push('Overdue only');
    } else {
      if (meetingStatus) summary.push(`Status: ${meetingStatus}`);
      if (meetingType) summary.push(`Type: ${meetingType}`);
    }
    return summary;
  }, [activeType, isFilterActive, search, dateFrom, dateTo, riskStatus, riskCategory, highPriorityOnly, actionItemStatus, overdueOnly, meetingStatus, meetingType]);

  type ActiveItem = Risk | ActionItem | Meeting;
  const { items, columns, getId }: { items: ActiveItem[]; columns: ReportColumn<ActiveItem>[]; getId: (item: ActiveItem) => string } =
    activeType === 'risk'
      ? { items: filteredRisks, columns: RISK_COLUMNS as unknown as ReportColumn<ActiveItem>[], getId: (item) => (item as Risk)._id }
      : activeType === 'actionItem'
      ? { items: filteredActionItems, columns: ACTION_ITEM_COLUMNS as unknown as ReportColumn<ActiveItem>[], getId: (item) => (item as ActionItem)._id }
      : { items: filteredMeetings, columns: MEETING_COLUMNS as unknown as ReportColumn<ActiveItem>[], getId: (item) => (item as Meeting)._id };

  const handleToggle = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSelectAll = () => setSelectedIds(new Set(items.map((item) => getId(item))));
  const handleClearSelection = () => setSelectedIds(new Set());

  const handleGenerateReport = () => {
    const selectedItems = items.filter((item) => selectedIds.has(getId(item)));
    if (selectedItems.length === 0) {
      showToast.error('Select at least one record to generate a report');
      return;
    }
    const model: ReportModel<ActiveItem> = {
      type: activeType,
      filtersSummary,
      items: selectedItems,
      columns,
      isCombined: selectedItems.length > 1,
      generatedAt: new Date(),
      generatedBy: user?.name || 'Unknown',
    };
    setPreviewModel(model);
    setPreviewOpen(true);
  };

  return (
    <Layout>
      <div className="min-h-screen px-2 sm:px-3 md:px-4 py-6">
        <div className="flex flex-col gap-2 mb-4 w-full">
          <h1 className="text-2xl sm:text-3xl font-bold text-black">Reports</h1>
          <p className="text-sm text-gray-500">
            Filter your risks, action items, or meetings, then generate a themed report for one record or several at once.
          </p>
        </div>

        {/* Type selector */}
        <div className="w-full overflow-x-auto mb-6">
          <div className="flex flex-nowrap gap-2 rounded-lg bg-gray-100 p-1 w-fit">
            {TYPE_OPTIONS.map((option) => (
              <button
                key={option.value}
                type="button"
                onClick={() => handleTypeChange(option.value)}
                className={`px-4 py-2 rounded-full font-medium text-sm sm:text-base transition-colors duration-150 focus:outline-none whitespace-nowrap ${
                  activeType === option.value
                    ? 'bg-white text-[#0b1320] shadow border border-gray-200'
                    : 'text-[#7b849b] hover:bg-white'
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>

        {/* Filters toolbar */}
        <div className="flex flex-wrap items-center gap-2.5 bg-white border border-gray-200 rounded-xl shadow-sm p-3 mb-6 w-full">
          {activeType === 'risk' && (
            <>
              <Dropdown options={RISK_STATUS_OPTIONS} value={riskStatus} onChange={setRiskStatus} size="md" className="w-full sm:w-auto min-w-[150px] bg-white" />
              <Dropdown options={RISK_CATEGORY_OPTIONS} value={riskCategory} onChange={setRiskCategory} size="md" className="w-full sm:w-auto min-w-[160px] bg-white" />
              <label className="flex items-center gap-2 text-sm text-gray-600 px-2">
                <input type="checkbox" checked={highPriorityOnly} onChange={(e) => setHighPriorityOnly(e.target.checked)} />
                High priority only
              </label>
            </>
          )}
          {activeType === 'actionItem' && (
            <>
              <Dropdown options={ACTION_ITEM_STATUS_OPTIONS} value={actionItemStatus} onChange={setActionItemStatus} size="md" className="w-full sm:w-auto min-w-[150px] bg-white" />
              <label className="flex items-center gap-2 text-sm text-gray-600 px-2">
                <input type="checkbox" checked={overdueOnly} onChange={(e) => setOverdueOnly(e.target.checked)} />
                Overdue only
              </label>
            </>
          )}
          {activeType === 'meeting' && (
            <>
              <Dropdown options={MEETING_STATUS_OPTIONS} value={meetingStatus} onChange={setMeetingStatus} size="md" className="w-full sm:w-auto min-w-[150px] bg-white" />
              <Dropdown options={MEETING_TYPE_OPTIONS} value={meetingType} onChange={setMeetingType} size="md" className="w-full sm:w-auto min-w-[150px] bg-white" />
            </>
          )}
          <div className="flex items-center gap-1.5">
            <span className="text-sm text-gray-500 whitespace-nowrap">
              {activeType === 'risk' ? 'Created' : activeType === 'actionItem' ? 'Implementation date' : 'Meeting date'}:
            </span>
            <InputField type="date" value={dateFrom} onChange={setDateFrom} size="md" className="bg-white" />
            <span className="text-sm text-gray-400">to</span>
            <InputField type="date" value={dateTo} onChange={setDateTo} size="md" className="bg-white" />
          </div>
          <div className="relative flex-1 min-w-[200px] w-full sm:w-auto">
            <InputField placeholder={`Search ${REPORT_ENTITY_LABELS[activeType].plural.toLowerCase()}...`} value={search} onChange={setSearch} size="md" className="w-full bg-white" />
          </div>
        </div>

        {loading ? (
          <RotatingMessageLoader
            title="Loading Report Data"
            messages={['Gathering your risks, action items, and meetings…', 'Applying your consortium filter…']}
          />
        ) : (
          <>
            <ReportResultsTable
              items={items}
              columns={columns}
              getId={getId}
              selectedIds={selectedIds}
              onToggle={handleToggle}
              onSelectAll={handleSelectAll}
              onClearSelection={handleClearSelection}
            />

            <div className="flex justify-end mt-4">
              <Button variant="primary" onClick={handleGenerateReport} disabled={selectedIds.size === 0}>
                Generate Report ({selectedIds.size})
              </Button>
            </div>
          </>
        )}

        <ReportPreviewModal isOpen={previewOpen} onClose={() => setPreviewOpen(false)} model={previewModel} />
      </div>
    </Layout>
  );
}
