"use client";
import React, { useState, useEffect, useCallback, useMemo, Suspense } from "react";
import { useRef } from "react";
import { useRouter, useSearchParams } from 'next/navigation';
import Layout from '@/components/common/Layout';
import Dropdown from '@/components/common/Dropdown';
import InputField from '@/components/common/InputField';
import EditRiskModal from '@/components/risk-review/EditRiskModal';
import ChangeRiskStatusModal from '@/components/risk-review/ChangeRiskStatusModal';
import RiskCard from '@/components/risk-review/RiskCard';
import { risksService, Risk as BaseRisk } from '@/lib/api/services/risks';
import { fetchConsortiaByRole } from '@/lib/api/services/consortia';
import { fetchOrganizationsByRole, organizationsService } from '@/lib/api/services/organizations';
import { showToast } from '@/lib/utils/toast';
import { useAuth } from '@/lib/auth/AuthContext';
import { getRoleLevel } from '@/lib/utils/roleHierarchy';
import RotatingMessageLoader from '@/components/common/RotatingMessageLoader';
import AccessRestricted from '@/components/risk-review/AccessRestricted';
import { AppNotification } from '@/lib/api/services/notifications';
import { useNotifications } from '@/lib/hooks/useNotifications';

// Extend Risk type to include additional fields
interface Risk extends BaseRisk {
  preventiveMeasures?: string;
  reactiveMeasures?: string;
  triggerStatus?: string;
}

const CONSORTIUMS = [
  { value: '', label: 'All Consortia' },
  { value: 'health', label: 'Health Consortium' },
];
const STATUSES = [
  { value: '', label: 'All' },
  { value: 'operational', label: 'Operational' },
];

const CATEGORIES = [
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

const STATUS_OPTIONS = [
  { value: 'Approved', label: 'Approve' },
  { value: 'Rejected', label: 'Reject' },
  { value: 'Pending', label: 'Mark as Pending' },
  { value: 'Closed', label: 'Close Risk' },
];

function RiskReviewContent() {
  const { user } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();

  const [allPendingRisks, setAllPendingRisks] = useState<Risk[]>([]);
  const [allApprovedRisks, setAllApprovedRisks] = useState<Risk[]>([]);
  const [allRejectedRisks, setAllRejectedRisks] = useState<Risk[]>([]);
  const [allClosedRisks, setAllClosedRisks] = useState<Risk[]>([]);
  const [activeTab, setActiveTab] = useState('Pending Review');
  // Deep-link target from a notification (e.g. "Mitigation Status Updated")
  const [targetRiskId, setTargetRiskId] = useState<string | null>(null);
  // The specific organization/measure a "Mitigation Status Updated"
  // notification deep-linked to, so the Edit Risk modal can scroll to and
  // highlight it directly instead of leaving the Facilitator to find it.
  const [targetOrgId, setTargetOrgId] = useState<string | null>(null);
  const [targetMeasureIndex, setTargetMeasureIndex] = useState<number | null>(null);
  const [consortium, setConsortium] = useState(CONSORTIUMS[0].value);
  const [status, setStatus] = useState(STATUSES[0].value);
  const [category, setCategory] = useState(CATEGORIES[0].value);
  const [organization, setOrganization] = useState('');
  const [search, setSearch] = useState("");
  // Filters the list down to risks last modified within this range (inclusive).
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const { notifications: allNotifications, unreadCount: totalUnread, markAsRead: markNotifRead, markAllAsRead: markAllNotifRead } = useNotifications();
  const mitigationNotifications: AppNotification[] = allNotifications.filter(n => n.type === 'mitigation_status_change');
  const notificationsLoading = false;
  const unreadMitigationCount = mitigationNotifications.filter(n => !n.read).length;
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [statusModalOpen, setStatusModalOpen] = useState(false);
  const [loadingState, setLoadingState] = useState({
    pendingRisks: true,
    approvedRisks: true,
    rejectedRisks: true,
    closedRisks: true,
    consortia: true,
    organizations: true,
  });
  const [selectedRiskId, setSelectedRiskId] = useState<string>('');
  const [trackingRefreshKey, setTrackingRefreshKey] = useState(0);
  const [selectedRiskForStatus, setSelectedRiskForStatus] = useState<string>('');
  const [organizations, setOrganizations] = useState<Array<{ value: string; label: string }>>([]);
  const [consortia, setConsortia] = useState<Array<{ value: string; label: string }>>([]);
  const [organizationNamesCache, setOrganizationNamesCache] = useState<Record<string, string>>({});
  const organizationNamesCacheRef = useRef<Record<string, string>>({});
  const isInitialLoad = useRef(true);
  
  const isFullyLoaded = !loadingState.pendingRisks && !loadingState.approvedRisks && !loadingState.rejectedRisks && !loadingState.closedRisks && !loadingState.consortia && !loadingState.organizations;
  
  // Check if user has access to risk review (Facilitator level or higher)
  const hasRiskReviewAccess = user && getRoleLevel(user.role) >= 2;
  
  // Check if user is Admin or Super user (they should see everything)
  const isAdminOrSuper = user && (user.role === 'Admin' || user.role === 'Super_user');
  
  // Filter function to apply all filters
  const filterRisks = useCallback((risks: Risk[]) => {
    return risks.filter(risk => {
      // Admins and Super users can see all risks regardless of consortium/organization restrictions
      if (isAdminOrSuper) {
        // Only apply consortium filter if a specific consortium is selected
        if (consortium && consortium !== '') {
          const riskConsortiumIds = Array.isArray(risk.consortium) 
            ? risk.consortium.map(c => typeof c === 'object' ? c._id : c)
            : [];
          if (riskConsortiumIds.length === 0) {
            return false;
          }
          if (!riskConsortiumIds.includes(consortium)) {
            return false;
          }
        }
        // Skip organization filter for Admins and Super users
      } else {
        // Regular users (Facilitator, Organization User) - apply consortium restrictions
        if (consortium && consortium !== '') {
          // Specific consortium selected - filter by that consortium
          const riskConsortiumIds = Array.isArray(risk.consortium) 
            ? risk.consortium.map(c => typeof c === 'object' ? c._id : c)
            : [];
          // If risk has no consortium data and we're filtering by a specific consortium, exclude it
          if (riskConsortiumIds.length === 0) {
            return false;
          }
          if (!riskConsortiumIds.includes(consortium)) {
            return false;
          }
        } else {
          // "All Consortia" selected - filter to show only risks from available consortia
          // Only apply if consortia have loaded
          if (consortia.length > 1) { // > 1 because we always have "All Consortia" option
            const availableConsortiumIds = consortia
              .filter(c => c.value !== '') // Exclude the "All Consortia" option
              .map(c => c.value);
            const riskConsortiumIds = Array.isArray(risk.consortium) 
              ? risk.consortium.map(c => typeof c === 'object' ? c._id : c)
              : [];
            const hasAvailableConsortium = riskConsortiumIds.some(id => 
              availableConsortiumIds.includes(id)
            );
            if (!hasAvailableConsortium) {
              return false;
            }
          }
          // If consortia haven't loaded yet, show all risks temporarily
        }
      }

      // Filter by category
      if (category && category !== '') {
        if (risk.category !== category) {
          return false;
        }
      }

      // Filter by organization (skip for Admins and Super users)
      if (!isAdminOrSuper && organization && organization !== '') {
        // Check if risk has the selected organization in orgRoles
        const hasOrganization = risk.orgRoles?.some(orgRole => {
          // Add defensive checks for orgRole structure
          if (!orgRole || typeof orgRole !== 'object') return false;
          if (!orgRole.organization || typeof orgRole.organization !== 'object') return false;
          return orgRole.organization._id === organization;
        });
        if (!hasOrganization) {
          return false;
        }
      }

      // Filter by last-modified date range (inclusive of the whole "to" day)
      if (dateFrom || dateTo) {
        const updated = risk.updatedAt ? new Date(risk.updatedAt) : null;
        if (!updated) return false;
        if (dateFrom && updated < new Date(dateFrom)) return false;
        if (dateTo) {
          const toEnd = new Date(dateTo);
          toEnd.setHours(23, 59, 59, 999);
          if (updated > toEnd) return false;
        }
      }

      // Filter by search
      if (search && search.trim() !== '') {
        const searchLower = search.toLowerCase();
        const searchableFields = [
          risk.title,
          risk.statement,
          risk.category,
          risk.triggerIndicator,
          risk.mitigationMeasures || '',
          risk.preventiveMeasures,
          risk.reactiveMeasures,
          // Search in consortium names
          Array.isArray(risk.consortium) 
            ? risk.consortium.map(c => typeof c === 'object' ? c.name : c).join(' ')
            : '',
          // Search in organization names - with defensive checks
          risk.orgRoles?.map(orgRole => {
            if (!orgRole || typeof orgRole !== 'object') return '';
            if (!orgRole.organization || typeof orgRole.organization !== 'object') return '';
            return orgRole.organization.name || '';
          }).join(' ') || ''
        ];
        
        const hasMatch = searchableFields.some(field => 
          field && field.toLowerCase().includes(searchLower)
        );
        if (!hasMatch) {
          return false;
        }
      }

      return true;
    });
  }, [consortium, category, organization, search, isAdminOrSuper, consortia, dateFrom, dateTo]);

  // Apply filters to all risk arrays
  const pendingRisks = useMemo(() => filterRisks(allPendingRisks), [allPendingRisks, filterRisks]);
  const approvedRisks = useMemo(() => filterRisks(allApprovedRisks), [allApprovedRisks, filterRisks]);
  const rejectedRisks = useMemo(() => filterRisks(allRejectedRisks), [allRejectedRisks, filterRisks]);
  const closedRisks = useMemo(() => filterRisks(allClosedRisks), [allClosedRisks, filterRisks]);

  // Fetch organizations and consortia based on user role
  const fetchFilterData = useCallback(async () => {
    setLoadingState(prev => ({ ...prev, consortia: true, organizations: true }));
    try {
      
      // Fetch organizations
      const orgsData = await fetchOrganizationsByRole(user);
      const orgOptions = [
        { value: '', label: 'All Organizations' },
        ...orgsData.map(org => ({
          value: org._id || org.id || '',
          label: org.name || 'Unknown Organization'
        }))
      ];
      setOrganizations(orgOptions);
      setLoadingState(prev => ({ ...prev, organizations: false }));

      // Fetch consortia
      const consortiaData = await fetchConsortiaByRole(user);
      const consortiaOptions = [
        { value: '', label: 'All Consortia' },
        ...consortiaData.map(consortium => ({
          value: consortium._id || consortium.id || '',
          label: consortium.name || 'Unknown Consortium'
        }))
      ];
      setConsortia(consortiaOptions);
      setLoadingState(prev => ({ ...prev, consortia: false }));
    } catch (error) {
      console.error('Error fetching filter data:', error);
      setOrganizations([{ value: '', label: 'All Organizations' }]);
      setConsortia([{ value: '', label: 'All Consortia' }]);
      showToast.error('Failed to load filter options');
      setLoadingState(prev => ({ ...prev, consortia: false, organizations: false }));
    }
  }, [user, isAdminOrSuper]);

  useEffect(() => {
    if (user) {
      fetchFilterData();
    }
  }, [user, fetchFilterData]);

  // Shared by the mount-time URL read below and by in-page notification
  // clicks — a notification click on this same page is a same-route
  // router.push (no remount), so the deep-link target must also be applied
  // directly from the clicked link rather than relying on this effect
  // re-running.
  const applyDeepLinkFromSearch = useCallback((search: string) => {
    const params = new URLSearchParams(search);
    const tab = params.get('tab');
    const tabMap: Record<string, string> = { pending: 'Pending Review', approved: 'Approved', rejected: 'Rejected', closed: 'Closed' };
    if (tab && tabMap[tab]) setActiveTab(tabMap[tab]);
    const riskId = params.get('riskId');
    if (riskId) setTargetRiskId(riskId);

    // A mitigation-status-change notification also carries which
    // organization/measure changed -- open the risk directly in the Edit
    // Risk modal and scroll to that measure, matching what an Organization
    // User sees when they land on their own Mitigations tab, instead of
    // just highlighting the risk card and leaving it to be found manually.
    const measure = params.get('measure');
    const orgId = params.get('org');
    if (riskId && measure !== null) {
      setTargetMeasureIndex(Number(measure));
      setTargetOrgId(orgId);
      setSelectedRiskId(riskId);
      setEditModalOpen(true);
    }
  }, []);

  // Reactive to the URL's search params (unlike reading window.location.search
  // in a mount-only effect), so a notification clicked from the global
  // header bell while already on this page -- a same-route router.push with
  // no remount -- still re-applies the deep-link target instead of being
  // silently ignored.
  useEffect(() => {
    applyDeepLinkFromSearch(`?${searchParams.toString()}`);
  }, [searchParams, applyDeepLinkFromSearch]);

  // Scroll to and highlight the risk a notification deep-linked to.
  const scrollToRiskRef = (riskId: string) => (el: HTMLDivElement | null) => {
    if (el && riskId === targetRiskId) {
      setTimeout(() => el.scrollIntoView({ behavior: 'smooth', block: 'center' }), 100);
    }
  };
  const riskHighlightClass = (riskId: string) =>
    riskId === targetRiskId ? 'ring-2 ring-[#2a9d8f] ring-offset-2 rounded-xl' : '';

  // Fetch organization names for all risks when they load
  useEffect(() => {
    const fetchAllOrganizationNames = async () => {
      const allRisks = [...allPendingRisks, ...allApprovedRisks, ...allRejectedRisks, ...allClosedRisks];
      const orgIdsToFetch = new Set<string>();

      // Use ref to check cache — avoids re-triggering this effect when cache state updates
      allRisks.forEach(risk => {
        if (risk.createdBy?.organizations) {
          risk.createdBy.organizations.forEach(orgId => {
            if (!organizationNamesCacheRef.current[orgId]) {
              orgIdsToFetch.add(orgId);
            }
          });
        }
      });

      if (orgIdsToFetch.size === 0) return;

      // Fetch all uncached org names in parallel
      const entries = await Promise.all(
        Array.from(orgIdsToFetch).map(async orgId => {
          try {
            const response = await organizationsService.getOrganizationById(orgId);
            const name = response?.data?.data?.name;
            if (name) return [orgId, name] as [string, string];
          } catch (error) {
            console.error(`Error fetching organization name for ID ${orgId}:`, error);
          }
          return null;
        })
      );

      const newEntries = entries.filter((e): e is [string, string] => e !== null);
      if (newEntries.length > 0) {
        const newCache = Object.fromEntries(newEntries);
        // Update ref first so re-render doesn't re-trigger fetches
        organizationNamesCacheRef.current = { ...organizationNamesCacheRef.current, ...newCache };
        setOrganizationNamesCache(prev => ({ ...prev, ...newCache }));
      }
    };

    if (allPendingRisks.length > 0 || allApprovedRisks.length > 0 || allRejectedRisks.length > 0 || allClosedRisks.length > 0) {
      fetchAllOrganizationNames();
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allPendingRisks, allApprovedRisks, allRejectedRisks, allClosedRisks]);

  const handleMarkNotificationRead = (notificationId: string) => markNotifRead(notificationId);
  const handleMarkAllNotificationsRead = () => markAllNotifRead();
  const handleNotificationClick = (notification: AppNotification) => {
    if (!notification.read) markNotifRead(notification._id);
    if (!notification.link) return;
    const queryIndex = notification.link.indexOf('?');
    if (queryIndex !== -1) applyDeepLinkFromSearch(notification.link.slice(queryIndex));
    router.push(notification.link);
  };

  // Dynamically set tab counts
  const tabCounts = {
    'Pending Review': pendingRisks.length,
    'Approved': approvedRisks.length,
    'Rejected': rejectedRisks.length,
    'Closed': closedRisks.length,
  };

  const TABS = [
    { label: 'Pending Review', count: tabCounts['Pending Review'] },
    { label: 'Approved', count: tabCounts['Approved'] },
    { label: 'Rejected', count: tabCounts['Rejected'] },
    { label: 'Closed', count: tabCounts['Closed'] },
    { label: 'Notifications', count: unreadMitigationCount },
  ];

  const handleToggleTrigger = async (riskId: string, isCurrentlyTriggered: boolean) => {
    const newStatus = isCurrentlyTriggered ? 'Not Triggered' : 'Triggered';
    try {
      const response = await risksService.updateRisk(riskId, { triggerStatus: newStatus } as unknown as Partial<Risk>);
      if (!response.success) {
        showToast.error(response.error || 'Failed to update trigger status');
        return;
      }
      showToast.success(`Risk ${newStatus.toLowerCase()} successfully`);
      refetchAllRisks(true);
    } catch (error) {
      console.error('Error toggling trigger status:', error);
      showToast.error('Failed to update trigger status');
    }
  };

  // Refetch all risks for all tabs. `silent` skips the full-page loading
  // state so an in-place edit/status-change doesn't unmount the whole card
  // list (which would collapse expanded cards and reset scroll position —
  // forcing the user to re-find the risk they were just looking at).
  const refetchAllRisks = (silent = false) => {
    if (!silent) {
      setLoadingState(prev => ({ ...prev, pendingRisks: true, approvedRisks: true, rejectedRisks: true, closedRisks: true }));
    }
    Promise.all([
      risksService.getRisksByStatus('Pending'),
      risksService.getRisksByStatus('Approved'),
      risksService.getRisksByStatus('Rejected'),
      risksService.getRisksByStatus('Closed'),
    ]).then(([pendingRes, approvedRes, rejectedRes, closedRes]) => {
      if (pendingRes.data?.success && pendingRes.data?.data && Array.isArray(pendingRes.data.data)) {
        setAllPendingRisks(pendingRes.data.data);
      } else {
        setAllPendingRisks([]);
      }
      if (!silent) setLoadingState(prev => ({ ...prev, pendingRisks: false }));

      if (approvedRes.data?.success && approvedRes.data?.data && Array.isArray(approvedRes.data.data)) {
        setAllApprovedRisks(approvedRes.data.data);
      } else {
        setAllApprovedRisks([]);
      }
      if (!silent) setLoadingState(prev => ({ ...prev, approvedRisks: false }));

      if (rejectedRes.data?.success && rejectedRes.data?.data && Array.isArray(rejectedRes.data.data)) {
        setAllRejectedRisks(rejectedRes.data.data);
      } else {
        setAllRejectedRisks([]);
      }
      if (!silent) setLoadingState(prev => ({ ...prev, rejectedRisks: false }));

      if (closedRes.data?.success && closedRes.data?.data && Array.isArray(closedRes.data.data)) {
        setAllClosedRisks(closedRes.data.data);
      } else {
        setAllClosedRisks([]);
      }
      if (!silent) setLoadingState(prev => ({ ...prev, closedRisks: false }));
    }).catch((error) => {
      console.error('Error fetching risks:', error);
      showToast.error('Failed to refresh risks data');
      if (!silent) {
        setAllPendingRisks([]);
        setAllApprovedRisks([]);
        setAllRejectedRisks([]);
        setAllClosedRisks([]);
        setLoadingState(prev => ({ ...prev, pendingRisks: false, approvedRisks: false, rejectedRisks: false, closedRisks: false }));
      }
    });
  };

  useEffect(() => {
    const loadAllData = async () => {
      setLoadingState(prev => ({ ...prev, pendingRisks: true, approvedRisks: true, rejectedRisks: true, closedRisks: true }));

      try {
        const [pendingRes, approvedRes, rejectedRes, closedRes] = await Promise.all([
          risksService.getRisksByStatus('Pending'),
          risksService.getRisksByStatus('Approved'),
          risksService.getRisksByStatus('Rejected'),
          risksService.getRisksByStatus('Closed'),
        ]);

        if (pendingRes.data?.success && pendingRes.data?.data && Array.isArray(pendingRes.data.data)) {
          setAllPendingRisks(pendingRes.data.data);
        } else {
          setAllPendingRisks([]);
        }
        setLoadingState(prev => ({ ...prev, pendingRisks: false }));

        if (approvedRes.data?.success && approvedRes.data?.data && Array.isArray(approvedRes.data.data)) {
          setAllApprovedRisks(approvedRes.data.data);
        } else {
          setAllApprovedRisks([]);
        }
        setLoadingState(prev => ({ ...prev, approvedRisks: false }));

        if (rejectedRes.data?.success && rejectedRes.data?.data && Array.isArray(rejectedRes.data.data)) {
          setAllRejectedRisks(rejectedRes.data.data);
        } else {
          setAllRejectedRisks([]);
        }
        setLoadingState(prev => ({ ...prev, rejectedRisks: false }));

        if (closedRes.data?.success && closedRes.data?.data && Array.isArray(closedRes.data.data)) {
          setAllClosedRisks(closedRes.data.data);
        } else {
          setAllClosedRisks([]);
        }
        setLoadingState(prev => ({ ...prev, closedRisks: false }));
        
        if (isInitialLoad.current) {
          showToast.success('Risk review data loaded successfully');
          isInitialLoad.current = false;
        }
      } catch (error) {
        console.error('Error fetching risks:', error);
        setAllPendingRisks([]);
        setAllApprovedRisks([]);
        setAllRejectedRisks([]);
        setAllClosedRisks([]);
        showToast.error('Failed to load risk review data');
        setLoadingState(prev => ({ ...prev, pendingRisks: false, approvedRisks: false, rejectedRisks: false, closedRisks: false }));
      }
    };

    loadAllData();
  }, []);

  const handleEditRisk = (riskId: string) => {
    setSelectedRiskId(riskId);
    setEditModalOpen(true);
  };

  const handleChangeStatus = (riskId: string) => {
    setSelectedRiskForStatus(riskId);
    setStatusModalOpen(true);
  };

  // Helper function to render consortium names
  const renderConsortiumNames = (consortium: unknown) => {
    if (!Array.isArray(consortium)) return '';
    return consortium.map((c: { name?: string } | string) => 
      typeof c === 'object' && c !== null && 'name' in c ? c.name : String(c)
    ).join(', ');
  };



  // Helper function to render organization names for a risk card.
  // Primarily the organization(s) the risk's creator belongs to, but that's
  // sometimes empty -- the creator's own org membership can change after
  // the risk was created, or createdBy can come back null entirely if that
  // user was since deleted -- in which case this fell straight through to
  // "No Organization" even though the risk clearly has real organizational
  // context via orgRoles (and now ownerOrganization). Falls back to those.
  const renderOrganizationNames = (risk: Risk) => {
    const creatorOrgs = Array.isArray(risk.createdBy?.organizations) ? risk.createdBy!.organizations : [];
    const creatorNames = creatorOrgs
      .map((orgId) => organizationNamesCache[orgId] || null)
      .filter((name): name is string => !!name);
    if (creatorNames.length > 0) return creatorNames.join(', ');

    const orgRoleNames = (risk.orgRoles || [])
      .map((r) => r.organization?.name)
      .filter((name): name is string => !!name);
    if (orgRoleNames.length > 0) return orgRoleNames.join(', ');

    const ownerNames = (risk.ownerOrganizations || []).map((o) => o.name).filter(Boolean);
    if (ownerNames.length > 0) return ownerNames.join(', ');

    return 'No Organization';
  };



  // If user doesn't have access, show access restricted component
  if (!hasRiskReviewAccess) {
    return (
      <Layout>
        <AccessRestricted />
      </Layout>
    );
  }

  return (
    <Layout>
      <div className="min-h-screen px-2 sm:px-3 md:px-4 max-w-screen-xl mx-auto py-6">
        {/* Header and Filters Row */}
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 mb-6 w-full">
          <div className="flex flex-col gap-2">
            <h1 className="text-2xl sm:text-3xl font-bold text-black flex-shrink-0">Risk Review</h1>
            {isAdminOrSuper && (
              <div className="flex items-center gap-2 text-sm text-blue-600 bg-blue-50 px-3 py-1 rounded-full">
                <svg width="16" height="16" fill="currentColor" viewBox="0 0 16 16">
                  <path d="M8 16A8 8 0 1 0 8 0a8 8 0 0 0 0 16zm.93-9.412-1 4.705c-.07.34.029.533.304.533.194 0 .487-.07.686-.246l-.088.416c-.287.346-.92.598-1.465.598-.703 0-1.002-.422-.808-1.319l.738-3.468c.064-.293.006-.399-.287-.47l-.451-.081.082-.381 2.29-.287zM8 5.5a1 1 0 1 1 0-2 1 1 0 0 1 0 2z"/>
                </svg>
                <span className="font-medium">Admin Access - Viewing all risks across all consortia and organizations</span>
              </div>
            )}
          </div>
          <div className="flex flex-row flex-wrap gap-2 md:gap-3 w-full md:w-auto md:justify-end items-center">
            <Dropdown options={consortia} value={consortium} onChange={setConsortium} size="md" className="min-w-[160px] md:min-w-[180px] bg-white" />
            <Dropdown options={CATEGORIES} value={category} onChange={setCategory} size="md" className="min-w-[140px] md:min-w-[160px] bg-white" />
            <Dropdown options={STATUSES} value={status} onChange={setStatus} size="md" className="min-w-[100px] md:min-w-[120px] bg-white" />
            <Dropdown options={organizations} value={organization} onChange={setOrganization} size="md" className="min-w-[160px] md:min-w-[180px] bg-white" />
            <div className="flex items-center gap-1.5">
              <span className="text-xs text-gray-500 whitespace-nowrap">Modified</span>
              <InputField type="date" value={dateFrom} onChange={setDateFrom} size="md" className="bg-white min-w-[140px]" />
              <span className="text-xs text-gray-400">to</span>
              <InputField type="date" value={dateTo} onChange={setDateTo} size="md" className="bg-white min-w-[140px]" />
              {(dateFrom || dateTo) && (
                <button
                  type="button"
                  onClick={() => { setDateFrom(''); setDateTo(''); }}
                  className="text-xs text-gray-400 hover:text-gray-600 underline whitespace-nowrap"
                >
                  Clear
                </button>
              )}
            </div>
            <div className="relative w-full md:w-[220px]">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400">
                <svg width="18" height="18" fill="none" viewBox="0 0 24 24"><path stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" d="M21 21l-4.35-4.35m0 0A7.5 7.5 0 1 0 6.5 6.5a7.5 7.5 0 0 0 10.6 10.6z"/></svg>
              </span>
              <InputField
                placeholder="Search risks..."
                value={search}
                onChange={setSearch}
                size="md"
                className="w-full pl-10 bg-white"
              />
            </div>
          </div>
        </div>
        {/* Tabs */}
        <div className="w-full overflow-x-auto mb-6">
          <div className="flex flex-nowrap gap-2 rounded-lg bg-gray-100 p-1">
            {TABS.map(tab => (
              <button
                key={tab.label}
                className={`flex items-center gap-2 px-4 py-2 rounded-full font-medium text-sm sm:text-base transition-colors duration-150 focus:outline-none text-center cursor-pointer whitespace-nowrap ${
                  activeTab === tab.label
                    ? 'bg-white text-[#0b1320] shadow border border-gray-200 z-10'
                    : 'text-[#7b849b] hover:bg-white'
                }`}
                onClick={() => setActiveTab(tab.label)}
                type="button"
              >
                {tab.label === 'Notifications' && (
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
                  </svg>
                )}
                {tab.label}
                {tab.label === 'Notifications' ? (
                  tab.count > 0 && (
                    <span className="ml-1 bg-red-500 text-white rounded-full px-2 py-0.5 text-xs font-semibold">
                      {tab.count}
                    </span>
                  )
                ) : (
                  isFullyLoaded && (
                    <span className="ml-1 bg-gray-200 text-gray-700 rounded-full px-2 py-0.5 text-xs font-semibold">
                      {tab.count}
                    </span>
                  )
                )}
              </button>
            ))}
          </div>
        </div>
        {/* Risk Cards */}
        {!isFullyLoaded ? (
          <RotatingMessageLoader
            title="Loading Risk Review"
            messages={[
              'Preparing your risk insights…',
              'Analyzing risks across partners…',
              'Strengthening collaboration through risk sharing…',
              'Organizing risk review data…',
              'Gathering consortium information…',
              'Loading organization data…'
            ]}
          />
        ) : (
          <div className="space-y-4">
            {activeTab === 'Pending Review' && (
            pendingRisks.length === 0 ? (
                <div className="bg-white border border-gray-200 rounded-xl min-h-[200px] flex flex-col items-center justify-center text-gray-500">
                  <svg className="w-16 h-16 text-gray-300 mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                  </svg>
                  <p className="text-lg font-medium">No pending risks found</p>
                  <p className="text-sm text-gray-400">All risks have been reviewed</p>
                </div>
              ) : (
                pendingRisks.map((risk) => (
                  <div key={risk._id} ref={scrollToRiskRef(risk._id)} className={riskHighlightClass(risk._id)}>
                    <RiskCard
                      risk={risk}
                      status="pending"
                      onToggleTrigger={handleToggleTrigger}
                      onEditRisk={handleEditRisk}
                      onChangeStatus={handleChangeStatus}
                      renderConsortiumNames={renderConsortiumNames}
                      renderOrganizationNames={renderOrganizationNames}
                      organizationNamesCache={organizationNamesCache}
                      trackingRefreshKey={trackingRefreshKey}
                    />
                  </div>
                ))
          )
        )}
        {activeTab === 'Approved' && (
              approvedRisks.length === 0 ? (
                <div className="bg-white border border-gray-200 rounded-xl min-h-[200px] flex flex-col items-center justify-center text-gray-500">
                  <svg className="w-16 h-16 text-gray-300 mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                  <p className="text-lg font-medium">No approved risks found</p>
                  <p className="text-sm text-gray-400">No risks have been approved yet</p>
            </div>
          ) : (
                approvedRisks.map((risk) => (
                  <div key={risk._id} ref={scrollToRiskRef(risk._id)} className={riskHighlightClass(risk._id)}>
                    <RiskCard
                      risk={risk}
                      status="approved"
                      onToggleTrigger={handleToggleTrigger}
                      onEditRisk={handleEditRisk}
                      onChangeStatus={handleChangeStatus}
                      renderConsortiumNames={renderConsortiumNames}
                      renderOrganizationNames={renderOrganizationNames}
                      organizationNamesCache={organizationNamesCache}
                      trackingRefreshKey={trackingRefreshKey}
                    />
                  </div>
                ))
          )
        )}
        {activeTab === 'Rejected' && (
              rejectedRisks.length === 0 ? (
                <div className="bg-white border border-gray-200 rounded-xl min-h-[200px] flex flex-col items-center justify-center text-gray-500">
                  <svg className="w-16 h-16 text-gray-300 mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M10 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2m7-2a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                  <p className="text-lg font-medium">No rejected risks found</p>
                  <p className="text-sm text-gray-400">No risks have been rejected</p>
            </div>
          ) : (
                rejectedRisks.map((risk) => (
                  <div key={risk._id} ref={scrollToRiskRef(risk._id)} className={riskHighlightClass(risk._id)}>
                    <RiskCard
                      risk={risk}
                      status="rejected"
                      onToggleTrigger={handleToggleTrigger}
                      onEditRisk={handleEditRisk}
                      onChangeStatus={handleChangeStatus}
                      renderConsortiumNames={renderConsortiumNames}
                      renderOrganizationNames={renderOrganizationNames}
                      organizationNamesCache={organizationNamesCache}
                      trackingRefreshKey={trackingRefreshKey}
                    />
                  </div>
                ))
              )
                          )}
        {activeTab === 'Closed' && (
              closedRisks.length === 0 ? (
                <div className="bg-white border border-gray-200 rounded-xl min-h-[200px] flex flex-col items-center justify-center text-gray-500">
                  <svg className="w-16 h-16 text-gray-300 mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                  <p className="text-lg font-medium">No closed risks found</p>
                  <p className="text-sm text-gray-400">No risks have been closed yet</p>
                </div>
              ) : (
                closedRisks.map((risk) => (
                  <div key={risk._id} ref={scrollToRiskRef(risk._id)} className={riskHighlightClass(risk._id)}>
                    <RiskCard
                      risk={risk}
                      status="closed"
                      onToggleTrigger={handleToggleTrigger}
                      onEditRisk={handleEditRisk}
                      onChangeStatus={handleChangeStatus}
                      renderConsortiumNames={renderConsortiumNames}
                      renderOrganizationNames={renderOrganizationNames}
                      organizationNamesCache={organizationNamesCache}
                      trackingRefreshKey={trackingRefreshKey}
                    />
                  </div>
                ))
              )
            )}
            {activeTab === 'Notifications' && (
              <div>
                {/* Header row */}
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-lg font-semibold text-gray-900">Mitigation Status Notifications</h2>
                  {mitigationNotifications.some(n => !n.read) && (
                    <button
                      onClick={handleMarkAllNotificationsRead}
                      className="text-sm text-teal-600 hover:text-teal-800 font-medium"
                      type="button"
                    >
                      Mark all as read
                    </button>
                  )}
                </div>
                {notificationsLoading ? (
                  <div className="bg-white border border-gray-200 rounded-xl min-h-[200px] flex items-center justify-center text-gray-400">
                    Loading notifications…
                  </div>
                ) : mitigationNotifications.length === 0 ? (
                  <div className="bg-white border border-gray-200 rounded-xl min-h-[200px] flex flex-col items-center justify-center text-gray-500">
                    <svg className="w-16 h-16 text-gray-300 mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
                    </svg>
                    <p className="text-lg font-medium">No mitigation notifications</p>
                    <p className="text-sm text-gray-400">You&apos;ll be notified when mitigation statuses change in your organization</p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {mitigationNotifications.map(notification => (
                      <div
                        key={notification._id}
                        onClick={() => handleNotificationClick(notification)}
                        role={notification.link ? 'button' : undefined}
                        tabIndex={notification.link ? 0 : undefined}
                        onKeyDown={notification.link ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handleNotificationClick(notification); } } : undefined}
                        className={`bg-white border rounded-xl p-4 flex items-start gap-4 transition-colors ${notification.read ? 'border-gray-200 opacity-70' : 'border-teal-300 shadow-sm'} ${notification.link ? 'cursor-pointer hover:border-teal-400 hover:shadow-md' : ''}`}
                      >
                        {/* Icon */}
                        <div className={`flex-shrink-0 w-10 h-10 rounded-full flex items-center justify-center ${notification.read ? 'bg-gray-100' : 'bg-teal-50'}`}>
                          <svg className={`w-5 h-5 ${notification.read ? 'text-gray-400' : 'text-teal-600'}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
                          </svg>
                        </div>
                        {/* Content */}
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 mb-1">
                            <p className={`font-semibold text-sm ${notification.read ? 'text-gray-600' : 'text-gray-900'}`}>{notification.title}</p>
                            {!notification.read && (
                              <span className="inline-block w-2 h-2 bg-teal-500 rounded-full flex-shrink-0" />
                            )}
                          </div>
                          <p className="text-sm text-gray-600 leading-relaxed">{notification.body}</p>
                          <p className="text-xs text-gray-400 mt-1">{new Date(notification.createdAt).toLocaleString()}</p>
                        </div>
                        {/* Mark read */}
                        {!notification.read && (
                          <button
                            onClick={(e) => { e.stopPropagation(); handleMarkNotificationRead(notification._id); }}
                            className="flex-shrink-0 text-xs text-teal-600 hover:text-teal-800 font-medium mt-1"
                            type="button"
                          >
                            Mark read
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
                        </div>
        )}

        <EditRiskModal
          isOpen={editModalOpen}
          onClose={() => {
            setEditModalOpen(false);
            setSelectedRiskId('');
            setTargetOrgId(null);
            setTargetMeasureIndex(null);
          }}
          onSubmit={() => setEditModalOpen(false)}
          riskId={selectedRiskId}
          onUpdated={() => refetchAllRisks(true)}
          onTrackingUpdated={() => setTrackingRefreshKey(k => k + 1)}
          focusOrgId={targetOrgId}
          focusMeasureIndex={targetMeasureIndex}
        />
        <ChangeRiskStatusModal
          isOpen={statusModalOpen}
          onClose={() => setStatusModalOpen(false)}
          onSubmit={() => setStatusModalOpen(false)}
          riskId={selectedRiskForStatus}
          statusOptions={STATUS_OPTIONS}
          onUpdated={() => refetchAllRisks(true)}
        />
      </div>
    </Layout>
  );
}

export default function RiskReviewPage() {
  return (
    <Suspense fallback={<div>Loading...</div>}>
      <RiskReviewContent />
    </Suspense>
  );
} 