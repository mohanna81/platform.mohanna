import React, { useState, useRef, useEffect } from 'react';
import { Risk, Consortium } from '@/lib/api/services/risks';
import Button from '@/components/common/Button';
import ConfirmationModal from '@/components/common/ConfirmationModal';
import Modal from '@/components/common/Modal';
import TextArea from '@/components/common/TextArea';
import { showToast } from '@/lib/utils/toast';
import { exportSingleRiskToExcel } from '@/lib/utils/exportExcel';
import { useAuth } from '@/lib/auth/AuthContext';
import { mitigationTrackingService, MitigationTracking, TrackingStatus } from '@/lib/api/services/mitigationTracking';

// Read-only — matches the color/label scheme used everywhere else tracking
// status is shown (MitigationTracker, Edit Risk modal).
const STATUS_STYLES: Record<TrackingStatus, { label: string; color: string; dot: string }> = {
  'Not Started': { label: 'Not Started', color: 'bg-gray-100 text-gray-600 border-gray-200', dot: 'bg-gray-400' },
  'In Progress': { label: 'In Progress', color: 'bg-amber-50 text-amber-700 border-amber-200', dot: 'bg-amber-500' },
  'Applied': { label: 'Applied', color: 'bg-emerald-50 text-emerald-700 border-emerald-200', dot: 'bg-emerald-500' },
};

interface SharedRisksTableProps {
  risks: Risk[];
  onRiskDeleted?: () => void;
  // A risk resolved from a notification deep-link (e.g. "Risk Approved")
  // that should open directly in the View Risk modal -- resolved by the
  // parent from its full, unpaginated risk list, since this table only
  // ever receives the current page's slice and the target risk may not be
  // on it.
  initialSelectedRisk?: Risk | null;
}

const SharedRisksTable: React.FC<SharedRisksTableProps> = ({ risks, onRiskDeleted, initialSelectedRisk }) => {
  const { user } = useAuth();
  const canCloseRisk = user?.role === 'Facilitator' || user?.role === 'Admin' || user?.role === 'Super_user';

  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [riskToDelete, setRiskToDelete] = useState<Risk | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [closeModalOpen, setCloseModalOpen] = useState(false);
  const [riskToClose, setRiskToClose] = useState<Risk | null>(null);
  const [closingComment, setClosingComment] = useState('');
  const [mitigationSuccess, setMitigationSuccess] = useState(0);
  const [closing, setClosing] = useState(false);
  const [viewModalOpen, setViewModalOpen] = useState(false);
  const [viewModalSection, setViewModalSection] = useState<'full' | 'mitigation'>('full');
  const [selectedRisk, setSelectedRisk] = useState<Risk | null>(null);
  const [viewMode, setViewMode] = useState<'table' | 'cards'>('table');
  const [trackingData, setTrackingData] = useState<MitigationTracking[]>([]);
  const [trackingLoading, setTrackingLoading] = useState(false);

  // Table no longer scrolls vertically inside its own box (the page scrolls
  // instead), so its horizontal scrollbar can end up well below the fold.
  // This mirrors it into a slim bar pinned to the bottom of the table's own
  // box (sticky, not fixed, so it only shows while the table itself is in
  // view) and keeps both scroll positions in sync.
  const tableScrollRef = useRef<HTMLDivElement>(null);
  const bottomScrollRef = useRef<HTMLDivElement>(null);
  const [tableScrollWidth, setTableScrollWidth] = useState(0);
  const syncingFrom = useRef<'table' | 'bottom' | null>(null);

  useEffect(() => {
    const el = tableScrollRef.current;
    if (!el || viewMode !== 'table') return;
    const updateWidth = () => setTableScrollWidth(el.scrollWidth);
    updateWidth();
    const observer = new ResizeObserver(updateWidth);
    observer.observe(el);
    return () => observer.disconnect();
  }, [risks, viewMode]);

  const handleTableScroll = () => {
    if (syncingFrom.current === 'bottom') {
      syncingFrom.current = null;
      return;
    }
    if (tableScrollRef.current && bottomScrollRef.current) {
      syncingFrom.current = 'table';
      bottomScrollRef.current.scrollLeft = tableScrollRef.current.scrollLeft;
    }
  };
  const handleBottomScroll = () => {
    if (syncingFrom.current === 'table') {
      syncingFrom.current = null;
      return;
    }
    if (tableScrollRef.current && bottomScrollRef.current) {
      syncingFrom.current = 'bottom';
      tableScrollRef.current.scrollLeft = bottomScrollRef.current.scrollLeft;
    }
  };

  const handleDeleteConfirm = async () => {
    if (!riskToDelete) return;
    
    setDeleting(true);
    try {
      // Import the risksService here to avoid circular dependency
      const { risksService } = await import('@/lib/api/services/risks');
      await risksService.deleteRisk(riskToDelete._id);
      
      setDeleteModalOpen(false);
      setRiskToDelete(null);
      showToast.success(`Risk "${riskToDelete.title}" deleted successfully`);
      if (onRiskDeleted) {
        onRiskDeleted();
      }
    } catch (error) {
      console.error('Error deleting risk:', error);
      showToast.error('Failed to delete risk');
    } finally {
      setDeleting(false);
    }
  };

  const handleDeleteCancel = () => {
    setDeleteModalOpen(false);
    setRiskToDelete(null);
  };

  const handleCloseRisk = (risk: Risk) => {
    setRiskToClose(risk);
    setClosingComment('');
    setMitigationSuccess(0);
    setCloseModalOpen(true);
  };

  const handleCloseRiskConfirm = async () => {
    if (!riskToClose) return;
    if (!closingComment.trim()) {
      showToast.error('Please enter a closing comment');
      return;
    }
    if (mitigationSuccess === 0) {
      showToast.error('Please select a mitigation success rating');
      return;
    }
    setClosing(true);
    try {
      const { risksService } = await import('@/lib/api/services/risks');
      const response = await risksService.updateRisk(riskToClose._id, {
        status: 'Closed',
        closingComment: closingComment.trim(),
        mitigationSuccess,
      });
      if (response.success) {
        showToast.success(`Risk "${riskToClose.title}" has been closed`);
        setCloseModalOpen(false);
        setRiskToClose(null);
        setClosingComment('');
        setMitigationSuccess(0);
        if (onRiskDeleted) onRiskDeleted();
      } else {
        showToast.error(response.error || 'Failed to close risk');
      }
    } catch {
      showToast.error('Failed to close risk');
    } finally {
      setClosing(false);
    }
  };

  const handleCloseRiskCancel = () => {
    setCloseModalOpen(false);
    setRiskToClose(null);
    setClosingComment('');
    setMitigationSuccess(0);
  };

  const handleViewRisk = (risk: Risk, section: 'full' | 'mitigation' = 'full') => {
    setSelectedRisk(risk);
    setViewModalSection(section);
    setViewModalOpen(true);
    setTrackingData([]);
    setTrackingLoading(true);
    mitigationTrackingService.getTrackingByRisk(risk._id)
      .then(res => setTrackingData(res.data?.data ?? []))
      .catch(() => setTrackingData([]))
      .finally(() => setTrackingLoading(false));
  };

  const handleCloseViewModal = () => {
    setViewModalOpen(false);
    setSelectedRisk(null);
    setTrackingData([]);
    setViewModalSection('full');
  };

  // Read-only — the latest tracking entry for this organization/measure.
  const getStatusForOrgMeasure = (orgId: string, measureIndex: number): TrackingStatus => {
    const entry = trackingData
      .filter(t => t.measureIndex === measureIndex && t.measureType === 'Mitigation' && t.organization?._id === orgId)
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())[0];
    return entry?.status ?? 'Not Started';
  };

  // Measures for an org role — supports both the newer measures[] array and
  // the legacy single `role` string.
  const getOrgMeasures = (orgRole: { role?: string; measures?: string[] }): string[] => {
    const ms = (orgRole.measures || []).filter(m => m?.trim());
    if (ms.length > 0) return ms;
    return orgRole.role?.trim() ? [orgRole.role] : [];
  };

  // Auto-open a notification deep-linked risk once it resolves, but only
  // once -- otherwise closing the modal would immediately reopen it, since
  // the parent keeps resolving the same riskId from the URL.
  const autoOpenedRiskId = useRef<string | null>(null);
  useEffect(() => {
    if (!initialSelectedRisk || autoOpenedRiskId.current === initialSelectedRisk._id) return;
    autoOpenedRiskId.current = initialSelectedRisk._id;
    handleViewRisk(initialSelectedRisk);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialSelectedRisk]);

  // Highlight and scroll to the same deep-linked risk's row/card in the
  // list underneath, so it's still identifiable once the modal above is
  // closed -- the parent (shared-risks/page.tsx) has already jumped to
  // whichever page it falls on.
  const targetRiskId = initialSelectedRisk?._id ?? null;
  const highlightedRowRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (!targetRiskId || !highlightedRowRef.current) return;
    const timer = setTimeout(() => {
      highlightedRowRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 150);
    return () => clearTimeout(timer);
  }, [targetRiskId, risks]);
  const highlightRowRef = (riskId: string) => (el: HTMLElement | null) => {
    if (el && riskId === targetRiskId) highlightedRowRef.current = el;
  };
  const highlightClass = (riskId: string) =>
    riskId === targetRiskId ? 'ring-2 ring-[#2a9d8f] ring-offset-2' : '';

  // Helper function to render consortium names
  const renderConsortiumNames = (consortium: unknown) => {
    if (!Array.isArray(consortium)) return '';
    return consortium.map((c: { name?: string } | string) => 
      typeof c === 'object' && c !== null && 'name' in c ? c.name : String(c)
    ).join(', ');
  };

  // Mitigation measures (and their per-org tracking status) are shown in
  // full in the View Risk modal, so the table just links there instead of
  // repeating a truncated preview of the raw text in every row.
  const renderMitigationMeasures = (risk: Risk) => (
    <Button
      variant="outline"
      size="sm"
      onClick={() => handleViewRisk(risk, 'mitigation')}
      className="text-xs"
    >
      View
    </Button>
  );

  // Helper function to calculate risk ranking
  const calculateRiskRanking = (likelihood: string, severity: string) => {
    const likelihoodNum = parseInt(likelihood) || 0;
    const severityNum = parseInt(severity) || 0;
    return likelihoodNum * severityNum;
  };

  // Helper function to get likelihood color
  const getLikelihoodColor = (likelihood: string) => {
    const num = parseInt(likelihood) || 0;
    if (num >= 4) return 'bg-red-100 text-red-800';
    if (num >= 3) return 'bg-yellow-100 text-yellow-800';
    return 'bg-green-100 text-green-800';
  };

  // Helper function to get severity color
  const getSeverityColor = (severity: string) => {
    const num = parseInt(severity) || 0;
    if (num >= 4) return 'bg-red-100 text-red-800';
    if (num >= 3) return 'bg-yellow-100 text-yellow-800';
    return 'bg-green-100 text-green-800';
  };

  // Helper function to get likelihood label
  const getLikelihoodLabel = (likelihood: string) => {
    const likelihoodLabels: { [key: string]: string } = {
      '1': 'Rare',
      '2': 'Unlikely',
      '3': 'Possible',
      '4': 'Likely',
      '5': 'Almost Certain'
    };
    return likelihoodLabels[likelihood] || 'Not specified';
  };
  
  // Helper function to get severity label
  const getSeverityLabel = (severity: string) => {
    const severityLabels: { [key: string]: string } = {
      '1': 'Insignificant',
      '2': 'Minor',
      '3': 'Moderate',
      '4': 'Major',
      '5': 'Critical'
    };
    return severityLabels[severity] || 'Not specified';
  };

  // Helper function to get risk ranking color
  const getRiskRankingColor = (ranking: number) => {
    if (ranking >= 15) return 'bg-red-100 text-red-800';
    if (ranking >= 8) return 'bg-yellow-100 text-yellow-800';
    return 'bg-green-100 text-green-800';
  };

  if (risks.length === 0) {
    return (
      <div className="bg-white border border-gray-200 rounded-xl min-h-[200px] flex items-center justify-center text-gray-500 text-lg">
        No shared risks found.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* View Mode Toggle */}
      <div className="flex justify-end px-2 sm:px-0">
        <div className="flex bg-gray-100 rounded-lg p-1 text-xs sm:text-sm">
          <button
            onClick={() => setViewMode('table')}
            className={`px-2 sm:px-3 py-1 rounded font-medium transition cursor-pointer ${
              viewMode === 'table' 
                ? 'bg-white text-gray-900 shadow' 
                : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            <span className="hidden sm:inline">Table View</span>
            <span className="sm:hidden">Table</span>
          </button>
          <button
            onClick={() => setViewMode('cards')}
            className={`px-2 sm:px-3 py-1 rounded font-medium transition cursor-pointer ${
              viewMode === 'cards' 
                ? 'bg-white text-gray-900 shadow' 
                : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            <span className="hidden sm:inline">Card View</span>
            <span className="sm:hidden">Cards</span>
          </button>
        </div>
      </div>

      {viewMode === 'table' ? (
        <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
          {/* No vertical scroll inside this box — the page scrolls normally
              and the table grows to fit its rows. Only horizontal overflow
              is scrollable here; its native scrollbar is hidden (see
              .no-scrollbar below) in favor of the single sticky mirror
              scrollbar rendered after this card. */}
          <div ref={tableScrollRef} onScroll={handleTableScroll} className="overflow-x-auto -mx-2 sm:mx-0 no-scrollbar">
            <div className="inline-block min-w-full align-middle">
              <div className="overflow-hidden">
                <table className="min-w-full divide-y divide-gray-200">
                  <thead className="bg-gray-50">
                    <tr>
                      <th scope="col" className="px-3 sm:px-6 py-3 sm:py-4 text-left text-xs sm:text-sm font-semibold text-gray-900 whitespace-nowrap">Risk</th>
                      <th scope="col" className="px-3 sm:px-6 py-3 sm:py-4 text-left text-xs sm:text-sm font-semibold text-gray-900 whitespace-nowrap">Category</th>
                      <th scope="col" className="px-3 sm:px-6 py-3 sm:py-4 text-left text-xs sm:text-sm font-semibold text-gray-900 whitespace-nowrap">Likelihood</th>
                      <th scope="col" className="px-3 sm:px-6 py-3 sm:py-4 text-left text-xs sm:text-sm font-semibold text-gray-900 whitespace-nowrap">Severity</th>
                      <th scope="col" className="px-3 sm:px-6 py-3 sm:py-4 text-left text-xs sm:text-sm font-semibold text-gray-900 whitespace-nowrap">Risk Ranking</th>
                      <th scope="col" className="px-3 sm:px-6 py-3 sm:py-4 text-left text-xs sm:text-sm font-semibold text-gray-900 whitespace-nowrap">Consortium</th>
                      <th scope="col" className="px-3 sm:px-6 py-3 sm:py-4 text-left text-xs sm:text-sm font-semibold text-gray-900 whitespace-nowrap">Mitigation</th>
                      <th scope="col" className="px-3 sm:px-6 py-3 sm:py-4 text-left text-xs sm:text-sm font-semibold text-gray-900 whitespace-nowrap">Status</th>
                      <th scope="col" className="px-3 sm:px-6 py-3 sm:py-4 text-left text-xs sm:text-sm font-semibold text-gray-900 whitespace-nowrap">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-200 bg-white">
                    {risks.map((risk) => {
                      const isTriggered = risk.triggerStatus === 'Triggered';
                      const riskRanking = calculateRiskRanking(risk.likelihood || '0', risk.severity || '0');
                      return (
                        <tr
                          key={risk._id}
                          ref={highlightRowRef(risk._id)}
                          className={`hover:bg-gray-50 ${isTriggered ? 'bg-[#FFF5F2] border-l-4 border-[#FBBF77]' : ''} ${highlightClass(risk._id)}`}
                        >
                          <td className="px-3 sm:px-6 py-3 sm:py-4 whitespace-nowrap">
                            <div className="max-w-[200px]">
                              <div className="font-semibold text-black text-xs sm:text-sm truncate">{risk.title}</div>
                              <div className="text-xs text-gray-500">{risk.createdAt?.slice(0, 10)}</div>
                            </div>
                          </td>
                          <td className="px-3 sm:px-6 py-3 sm:py-4 whitespace-nowrap">
                            <span className="bg-white border border-gray-300 text-black px-2 py-1 rounded-full text-xs font-semibold">
                              {risk.category}
                            </span>
                          </td>
                          <td className="px-3 sm:px-6 py-3 sm:py-4 whitespace-nowrap">
                            <span className={`px-2 py-1 rounded-full text-xs font-semibold ${getLikelihoodColor(risk.likelihood || '0')}`}>
                              {getLikelihoodLabel(risk.likelihood || '')}
                            </span>
                          </td>
                          <td className="px-3 sm:px-6 py-3 sm:py-4 whitespace-nowrap">
                            <span className={`px-2 py-1 rounded-full text-xs font-semibold ${getSeverityColor(risk.severity || '0')}`}>
                              {getSeverityLabel(risk.severity || '')}
                            </span>
                          </td>
                          <td className="px-3 sm:px-6 py-3 sm:py-4 whitespace-nowrap">
                            <span className={`px-2 py-1 rounded-full text-xs font-semibold ${getRiskRankingColor(riskRanking)}`}>
                              {riskRanking}
                            </span>
                          </td>
                          <td className="px-3 sm:px-6 py-3 sm:py-4">
                            <div
                              className="max-w-[150px] text-black text-xs sm:text-sm truncate cursor-default"
                              title={renderConsortiumNames(risk.consortium)}
                            >
                              {renderConsortiumNames(risk.consortium)}
                            </div>
                          </td>
                          <td className="px-3 sm:px-6 py-3 sm:py-4">
                            {renderMitigationMeasures(risk)}
                          </td>
                          <td className="px-3 sm:px-6 py-3 sm:py-4 whitespace-nowrap">
                            {isTriggered ? (
                              <span className="bg-red-100 text-red-800 px-2 py-1 rounded-full text-xs font-semibold flex items-center gap-1 w-fit">
                                <svg width="12" height="12" fill="currentColor" viewBox="0 0 24 24">
                                  <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z"/>
                                </svg>
                                <span className="hidden sm:inline">TRIGGERED</span>
                                <span className="sm:hidden">⚠️</span>
                              </span>
                            ) : (
                              <span className="text-gray-600 text-xs sm:text-sm">
                                <span className="hidden sm:inline">Not triggered</span>
                                <span className="sm:hidden">-</span>
                              </span>
                            )}
                          </td>
                          <td className="px-3 sm:px-6 py-3 sm:py-4 whitespace-nowrap">
                            <div className="flex items-center gap-2">
                              <Button variant="outline" size="sm" onClick={() => handleViewRisk(risk)} className="text-xs sm:text-sm">
                                View
                              </Button>
                              {canCloseRisk && (
                                <Button variant="outline" size="sm" onClick={() => handleCloseRisk(risk)} className="text-xs sm:text-sm border-gray-400 text-gray-600">
                                  Close Risk
                                </Button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {risks.map((risk) => {
            const isTriggered = risk.triggerStatus === 'Triggered';
            const riskRanking = calculateRiskRanking(risk.likelihood || '0', risk.severity || '0');
            return (
              <div
                key={risk._id}
                ref={highlightRowRef(risk._id)}
                className={`bg-white border border-gray-200 rounded-xl p-6 shadow-sm ${isTriggered ? 'border-[#FBBF77] bg-[#FFF5F2]' : ''} ${highlightClass(risk._id)}`}
              >
                <div className="flex justify-between items-start mb-4">
                  <h3 className="text-lg font-bold text-black">{risk.title}</h3>
                  {isTriggered && (
                    <span className="bg-red-100 text-red-800 px-2 py-1 rounded-full text-xs font-semibold">
                      TRIGGERED
                    </span>
                  )}
                </div>
                
                <div className="space-y-3">
                  <div className="text-sm text-gray-600">
                    Created: {risk.createdAt?.slice(0, 10)}
                  </div>
                  
                  <div className="flex flex-wrap gap-2">
                    <span className="bg-white border border-gray-300 text-black px-2 py-1 rounded-full text-xs font-semibold">
                      {risk.category}
                    </span>
                    <span className={`px-2 py-1 rounded-full text-xs font-semibold ${getLikelihoodColor(risk.likelihood || '0')}`}>
                      Likelihood: {getLikelihoodLabel(risk.likelihood || '')}
                    </span>
                    <span className={`px-2 py-1 rounded-full text-xs font-semibold ${getSeverityColor(risk.severity || '0')}`}>
                      Severity: {getSeverityLabel(risk.severity || '')}
                    </span>
                    <span className={`px-2 py-1 rounded-full text-xs font-semibold ${getRiskRankingColor(riskRanking)}`}>
                      Risk: {riskRanking}
                    </span>
                  </div>
                  
                  <div className="text-sm">
                    <span className="font-semibold text-black">Consortium:</span>
                    <span className="text-black ml-1">{renderConsortiumNames(risk.consortium)}</span>
                  </div>
                  
                  <div className="text-sm flex items-center gap-2">
                    <span className="font-semibold text-black">Mitigation:</span>
                    {renderMitigationMeasures(risk)}
                  </div>

                  <div className="flex gap-2">
                    <Button variant="outline" size="sm" onClick={() => handleViewRisk(risk)} className="flex-1">
                      View Details
                    </Button>
                    {canCloseRisk && (
                      <Button variant="outline" size="sm" onClick={() => handleCloseRisk(risk)} className="flex-1 border-gray-400 text-gray-600">
                        Close Risk
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Mirrored horizontal scrollbar for the table above, kept in sync via
          handleTableScroll/handleBottomScroll. Deliberately a sibling here,
          not nested inside the table's own overflow-hidden card — that
          would clip position: sticky to just that card's height, which for
          a short (e.g. 10-row) table meant it never looked "stuck" at all,
          just redundant right under the table's native scrollbar (now
          hidden via .no-scrollbar). As a sibling with no clipping ancestor
          between it and the page's normal scroll flow, it stays pinned to
          the bottom of the viewport for as long as the page keeps
          scrolling, not just while the table box itself is in view. */}
      {viewMode === 'table' && tableScrollWidth > 0 && (
        <div
          ref={bottomScrollRef}
          onScroll={handleBottomScroll}
          className="sticky bottom-0 overflow-x-auto overflow-y-hidden bg-white border border-gray-200 rounded-lg shadow-sm"
          style={{ height: 14 }}
        >
          <div style={{ width: tableScrollWidth, height: 1 }} />
        </div>
      )}

      {/* View Risk Modal */}
      {selectedRisk && (
        <Modal isOpen={viewModalOpen} onClose={handleCloseViewModal} title={viewModalSection === 'mitigation' ? 'Mitigation Measures' : 'Risk Details'} size="2xl" showCloseButton>
          <div className="space-y-4 text-gray-900">

          {viewModalSection === 'mitigation' ? (
            <>
              {/* Focused mitigation view, opened from the "View" button in
                  the Mitigation column -- just the title and the response
                  measures, with a way down to the full risk if they want
                  it, instead of the whole Risk Details view every time. */}
              <h2 className="text-lg font-bold text-gray-900">{selectedRisk.title}</h2>

              <div className="w-full">
                <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">Response Measures</p>
                <div className="space-y-3">
                  {[
                    { label: 'Mitigation', value: selectedRisk.mitigationMeasures, icon: '🛡️', accent: 'border-l-green-400' },
                    { label: 'Preventive', value: selectedRisk.preventiveMeasures, icon: '🔒', accent: 'border-l-blue-400' },
                    { label: 'Reactive',  value: selectedRisk.reactiveMeasures,  icon: '⚡', accent: 'border-l-purple-400' },
                  ].map(({ label, value, icon, accent }) => (
                    <div key={label} className={`w-full bg-gray-50 border border-gray-100 border-l-4 ${accent} rounded-xl p-4`}>
                      <p className="text-xs font-semibold text-gray-500 mb-1.5">{icon} {label}</p>
                      <p className="text-sm text-gray-700 leading-relaxed whitespace-pre-wrap">{value || '—'}</p>
                    </div>
                  ))}
                </div>
              </div>

              <Button
                variant="outline"
                size="sm"
                onClick={() => setViewModalSection('full')}
                className="w-full"
              >
                View Full Risk
              </Button>
            </>
          ) : (
            <>
            {/* Top bar: badges + export */}
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-gray-100">
              <div className="flex flex-wrap items-center gap-2">
                <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold ${
                  selectedRisk.status === 'Approved' ? 'bg-green-100 text-green-700' :
                  selectedRisk.status === 'Pending' ? 'bg-amber-100 text-amber-700' :
                  selectedRisk.status === 'Closed' ? 'bg-gray-100 text-gray-600' :
                  'bg-red-100 text-red-700'
                }`}>
                  <span className={`w-1.5 h-1.5 rounded-full ${
                    selectedRisk.status === 'Approved' ? 'bg-green-500' :
                    selectedRisk.status === 'Pending' ? 'bg-amber-500' :
                    selectedRisk.status === 'Closed' ? 'bg-gray-400' : 'bg-red-500'
                  }`} />
                  {selectedRisk.status || 'Unknown'}
                </span>
                <span className="px-3 py-1 rounded-full text-xs font-semibold bg-[#2a9d8f]/10 text-[#2a9d8f] border border-[#2a9d8f]/20 capitalize">
                  {selectedRisk.category || 'Uncategorized'}
                </span>
                {selectedRisk.code && (
                  <span className="px-3 py-1 rounded-full text-xs font-mono font-semibold bg-gray-100 text-gray-600">
                    {selectedRisk.code}
                  </span>
                )}
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => { exportSingleRiskToExcel(selectedRisk); showToast.success('Risk exported'); }}
                className="border-green-200 text-green-700 hover:bg-green-50 gap-1.5"
              >
                <svg width="14" height="14" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2M7 10l5 5m0 0l5-5m-5 5V4" />
                </svg>
                Export
              </Button>
            </div>

            {/* Title */}
            <h2 className="text-lg font-bold text-gray-900">{selectedRisk.title}</h2>

            {/* Risk Statement */}
            {selectedRisk.statement && (
              <div className="w-full bg-gray-50 border border-gray-100 rounded-xl p-4">
                <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-1.5">Risk Statement</p>
                <p className="text-sm text-gray-700 leading-relaxed">{selectedRisk.statement}</p>
              </div>
            )}

            {/* Risk Assessment — 3 equal columns */}
            <div className="grid grid-cols-3 gap-3">
              {[
                {
                  label: 'Likelihood',
                  badge: `${getLikelihoodLabel(selectedRisk.likelihood || '')} (${selectedRisk.likelihood || '0'})`,
                  color: getLikelihoodColor(selectedRisk.likelihood || '0'),
                },
                {
                  label: 'Severity',
                  badge: `${getSeverityLabel(selectedRisk.severity || '')} (${selectedRisk.severity || '0'})`,
                  color: getSeverityColor(selectedRisk.severity || '0'),
                },
                {
                  label: 'Risk Ranking',
                  badge: String(calculateRiskRanking(selectedRisk.likelihood || '0', selectedRisk.severity || '0')),
                  color: getRiskRankingColor(calculateRiskRanking(selectedRisk.likelihood || '0', selectedRisk.severity || '0')),
                },
              ].map(({ label, badge, color }) => (
                <div key={label} className="bg-gray-50 rounded-xl p-3 text-center border border-gray-100">
                  <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">{label}</p>
                  <span className={`px-2.5 py-1 rounded-full text-xs font-bold ${color}`}>{badge}</span>
                </div>
              ))}
            </div>

            {/* Trigger Indicator — full width */}
            <div className="w-full bg-gray-50 border border-gray-100 rounded-xl p-4">
              <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-1.5">Trigger Indicator</p>
              <p className="text-sm text-gray-700">{selectedRisk.triggerIndicator || '—'}</p>
            </div>

            {/* Trigger Status — full width */}
            <div className="w-full bg-gray-50 border border-gray-100 rounded-xl p-4">
              <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">Trigger Status</p>
              <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold ${
                selectedRisk.triggerStatus === 'Triggered' ? 'bg-red-100 text-red-700' : 'bg-gray-200 text-gray-600'
              }`}>
                <span className={`w-1.5 h-1.5 rounded-full ${selectedRisk.triggerStatus === 'Triggered' ? 'bg-red-500' : 'bg-gray-400'}`} />
                {selectedRisk.triggerStatus || 'Not Triggered'}
              </span>
            </div>

            {/* Response Measures — each full width */}
            <div className="w-full">
              <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">Response Measures</p>
              <div className="space-y-3">
                {[
                  { label: 'Mitigation', value: selectedRisk.mitigationMeasures, icon: '🛡️', accent: 'border-l-green-400' },
                  { label: 'Preventive', value: selectedRisk.preventiveMeasures, icon: '🔒', accent: 'border-l-blue-400' },
                  { label: 'Reactive',  value: selectedRisk.reactiveMeasures,  icon: '⚡', accent: 'border-l-purple-400' },
                ].map(({ label, value, icon, accent }) => (
                  <div key={label} className={`w-full bg-gray-50 border border-gray-100 border-l-4 ${accent} rounded-xl p-4`}>
                    <p className="text-xs font-semibold text-gray-500 mb-1.5">{icon} {label}</p>
                    <p className="text-sm text-gray-700 leading-relaxed whitespace-pre-wrap">{value || '—'}</p>
                  </div>
                ))}
              </div>
            </div>

            {/* Consortium — full width */}
            <div className="w-full bg-gray-50 border border-gray-100 rounded-xl p-4">
              <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">Consortium</p>
              {Array.isArray(selectedRisk.consortium) && selectedRisk.consortium.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {selectedRisk.consortium.map((c: Consortium, i: number) => (
                    <span key={i} className="px-2.5 py-1 bg-white border border-gray-200 rounded-lg text-sm text-gray-700 font-medium">
                      {c.name || '—'}
                    </span>
                  ))}
                </div>
              ) : <p className="text-sm text-gray-400 italic">No consortium assigned</p>}
            </div>

            {/* Owner Organization(s) — full width */}
            <div className="w-full bg-gray-50 border border-gray-100 rounded-xl p-4">
              <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">Owner Organization</p>
              {Array.isArray(selectedRisk.ownerOrganizations) && selectedRisk.ownerOrganizations.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {selectedRisk.ownerOrganizations.map((o, i) => (
                    <span key={o._id || o.id || i} className="px-2.5 py-1 bg-white border border-indigo-200 rounded-lg text-sm text-indigo-700 font-medium">
                      {o.name || '—'}
                    </span>
                  ))}
                </div>
              ) : <p className="text-sm text-gray-400 italic">No owner organization assigned</p>}
            </div>

            {/* Organization Roles & Mitigation Status — full width, read-only.
                Shows every organization's measures and current tracking
                status so anyone viewing the shared register gets the full
                picture, without being able to change it from here. */}
            <div className="w-full bg-gray-50 border border-gray-100 rounded-xl p-4">
              <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">Organization Roles &amp; Mitigation Status</p>
              {trackingLoading ? (
                <p className="text-sm text-gray-400">Loading mitigation status…</p>
              ) : (() => {
                const orgRoles = (selectedRisk.orgRoles || []).filter(r => getOrgMeasures(r).length > 0);
                if (orgRoles.length === 0) {
                  return <p className="text-sm text-gray-400 italic">No organization roles or mitigation measures defined.</p>;
                }
                return (
                  <div className="space-y-3">
                    {orgRoles.map((role, idx) => {
                      const orgId = role.organization?._id || '';
                      const measures = getOrgMeasures(role);
                      return (
                        <div key={orgId || idx} className="rounded-lg border border-gray-200 bg-white overflow-hidden">
                          <div className="px-3 py-2 bg-gray-50 border-b border-gray-100">
                            <span className="text-xs font-semibold text-gray-700">{role.organization?.name || `Organization ${idx + 1}`}</span>
                          </div>
                          <div className="p-3 space-y-2">
                            {measures.map((measure, i) => {
                              const style = STATUS_STYLES[getStatusForOrgMeasure(orgId, i)];
                              return (
                                <div key={i} className="flex items-start justify-between gap-3 text-sm">
                                  <div className="flex items-start gap-2 min-w-0">
                                    <span className="inline-flex items-center justify-center w-5 h-5 bg-[#2a9d8f] text-white rounded-full text-[10px] font-bold flex-shrink-0 mt-0.5">{i + 1}</span>
                                    <span className="text-gray-700">{measure}</span>
                                  </div>
                                  <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium border flex-shrink-0 ${style.color}`}>
                                    <span className={`w-1.5 h-1.5 rounded-full ${style.dot}`} />
                                    {style.label}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                );
              })()}
            </div>

            {/* Timestamps */}
            <div className="flex flex-wrap gap-4 pt-3 border-t border-gray-100 text-xs text-gray-400">
              <span>Created: <span className="text-gray-600 font-medium">{selectedRisk.createdAt ? new Date(selectedRisk.createdAt).toLocaleString() : '—'}</span></span>
              <span>Updated: <span className="text-gray-600 font-medium">{selectedRisk.updatedAt ? new Date(selectedRisk.updatedAt).toLocaleString() : '—'}</span></span>
            </div>
            </>
          )}

          </div>
        </Modal>
      )}
      
      <Modal isOpen={closeModalOpen} onClose={handleCloseRiskCancel} title="Close Risk" size="lg">
        <div className="flex flex-col gap-4">
          <p className="text-sm text-gray-600">
            You are about to close <span className="font-semibold text-gray-900">{riskToClose?.title}</span>. It will be moved to Closed Risks and removed from the active register.
          </p>
          <TextArea
            label={<>Closing Comment <span className="text-red-500">*</span></>}
            rows={4}
            value={closingComment}
            onChange={setClosingComment}
            placeholder="Explain why this risk is being closed..."
            fullWidth
            disabled={closing}
          />
          <div>
            <p className="text-sm font-medium text-gray-700 mb-2">
              Mitigation Success <span className="text-red-500">*</span>
            </p>
            <div className="flex items-center gap-1">
              {[1, 2, 3, 4, 5].map(star => (
                <button
                  key={star}
                  type="button"
                  onClick={() => !closing && setMitigationSuccess(star)}
                  className="focus:outline-none transition-transform hover:scale-110 disabled:cursor-not-allowed"
                  disabled={closing}
                  title={['', 'Poor', 'Below Average', 'Average', 'Good', 'Excellent'][star]}
                >
                  <svg
                    className={`w-8 h-8 ${star <= mitigationSuccess ? 'text-amber-400' : 'text-gray-300'}`}
                    fill="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
                  </svg>
                </button>
              ))}
              {mitigationSuccess > 0 && (
                <span className="ml-2 text-sm text-gray-500">
                  {['', 'Poor', 'Below Average', 'Average', 'Good', 'Excellent'][mitigationSuccess]}
                </span>
              )}
            </div>
          </div>
          <div className="flex justify-end gap-3">
            <Button variant="outline" size="sm" onClick={handleCloseRiskCancel} disabled={closing} className="border-gray-300 text-gray-700">
              Cancel
            </Button>
            <Button variant="secondary" size="sm" onClick={handleCloseRiskConfirm} disabled={closing || !closingComment.trim() || mitigationSuccess === 0} loading={closing} className="bg-[#2a9d8f] text-white hover:bg-[#238a7e]">
              Close Risk
            </Button>
          </div>
        </div>
      </Modal>

      <ConfirmationModal
        isOpen={deleteModalOpen}
        onClose={handleDeleteCancel}
        onConfirm={handleDeleteConfirm}
        title="Delete Risk"
        message={`Are you sure you want to delete the risk "${riskToDelete?.title}"? This action cannot be undone.`}
        confirmText="Delete"
        cancelText="Cancel"
        confirmVariant="danger"
        loading={deleting}
      />
    </div>
  );
};

export default SharedRisksTable; 