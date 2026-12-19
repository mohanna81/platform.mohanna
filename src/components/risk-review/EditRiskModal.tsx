import React, { useState, useEffect, useCallback, useRef } from 'react';
import Modal from '@/components/common/Modal';
import InputField from '@/components/common/InputField';
import TextArea from '@/components/common/TextArea';
import FormattedTextArea from '@/components/common/FormattedTextArea';
import Button from '@/components/common/Button';
import Toggle from '@/components/common/Toggle';
import Dropdown from '@/components/common/Dropdown';
import Loader from '@/components/common/Loader';
import ConfirmationModal from '@/components/common/ConfirmationModal';
import { risksService, Risk as BaseRisk, OrgRole } from '@/lib/api/services/risks';
import { fetchConsortiaByRole, Consortium } from '@/lib/api/services/consortia';
import { Organization, organizationsService } from '@/lib/api/services/organizations';
import { useAuth } from '@/lib/auth/AuthContext';
import { showToast } from '@/lib/utils/toast';
import { mitigationTrackingService, TrackingStatus, MitigationTracking } from '@/lib/api/services/mitigationTracking';
import { getConsortiumLifecycle } from '@/lib/utils/consortiumLifecycle';

export interface EditRiskFormData {
  title: string;
  category: string;
  statement: string;
  trigger: string;
  triggerActive: boolean;
  mitigation: string;
  preventive: string;
  reactive: string;
  orgRoles: { orgId: string; orgName: string; value: string; measures: string[] }[];
  likelihood: string;
  severity: string;
  consortium: string[];
}

// Extend Risk type to include the additional fields
interface ExtendedRisk extends BaseRisk {
  preventiveMeasures?: string;
  reactiveMeasures?: string;
  triggerStatus?: string;
  likelihood?: string;
  severity?: string;
}

const CATEGORY_OPTIONS = [
  { value: 'safety', label: 'Safety' },
  { value: 'security', label: 'Security' },
  { value: 'fiduciary', label: 'Fiduciary' },
  { value: 'legal_compliance', label: 'Legal / Compliance' },
  { value: 'operational', label: 'Operational' },
  { value: 'reputational', label: 'Reputational' },
  { value: 'information', label: 'Information' },
  { value: 'ethical', label: 'Ethical' },
];

const LIKELIHOOD_OPTIONS = [
  { value: '', label: 'Select Likelihood' },
  { value: '1', label: 'Rare: May occur only in exceptional cases' },
  { value: '2', label: 'Unlikely: Could occur at some time, but uncommon' },
  { value: '3', label: 'Possible: Might occur at some point' },
  { value: '4', label: 'Likely: Expected to occur in many cases' },
  { value: '5', label: 'Almost Certain: Will almost certainly occur' },
];

const SEVERITY_OPTIONS = [
  { value: '', label: 'Select Severity (Impact)' },
  { value: '1', label: 'Insignificant: Minimal impact; negligible consequences' },
  { value: '2', label: 'Minor: Limited impact, quickly recoverable' },
  { value: '3', label: 'Moderate: Noticeable impact on operations or outcomes' },
  { value: '4', label: 'Major: Serious impact; requires intervention' },
  { value: '5', label: 'Critical: Severe impact; threatens project success' },
];

const EditRiskModal = ({ isOpen, onClose, onSubmit, riskId, onUpdated, onTrackingUpdated, focusOrgId, focusMeasureIndex }: {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: () => void;
  riskId: string;
  onUpdated?: () => void;
  // Fired after a tracking status change is saved (separate from onUpdated,
  // which only fires on Save Changes/Delete) so the risk card behind this
  // modal — whose own MitigationTracker fetched tracking once on mount and
  // has no other way to learn it changed — can refetch to match.
  onTrackingUpdated?: () => void;
  // Set from a "Mitigation Status Updated" notification's deep-link so this
  // modal can scroll to and highlight the specific organization/measure
  // that changed, matching what an Organization User sees on their own
  // Mitigations tab.
  focusOrgId?: string | null;
  focusMeasureIndex?: number | null;
}) => {
  const { user } = useAuth();
  const [form, setForm] = useState<EditRiskFormData>({
    title: '',
    category: '',
    statement: '',
    trigger: '',
    triggerActive: false,
    mitigation: '',
    preventive: '',
    reactive: '',
    orgRoles: [],
    likelihood: '',
    severity: '',
    consortium: [],
  });
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [consortia, setConsortia] = useState<Array<{ value: string; label: string }>>([]);
  const [consortiumOrganizations, setConsortiumOrganizations] = useState<Organization[]>([]);
  const [loadingOrganizations, setLoadingOrganizations] = useState(false);
  const [riskStatus, setRiskStatus] = useState<string>('');
  // Facilitator-only: which organization(s) (from this risk's consortium)
  // own it. Independent of orgRoles/consortium selection above.
  const [ownerOrganizationIds, setOwnerOrganizationIds] = useState<string[]>([]);
  const [trackingData, setTrackingData] = useState<MitigationTracking[]>([]);
  const [savingTracking, setSavingTracking] = useState(false);
  // Whether this risk's consortium is still inside its 30-day grace period
  // (or Active) -- once past it, mitigation status becomes read-only for
  // everyone but an Admin, same as the backend enforces.
  const [consortiumWritable, setConsortiumWritable] = useState(true);
  const hasFetchedData = useRef(false);
  const rawConsortiaCache = useRef<Consortium[]>([]);
  const isInitialConsortiumSet = useRef(false);
  const focusedMeasureRef = useRef<HTMLDivElement | null>(null);

  // Scroll to and highlight the organization/measure a "Mitigation Status
  // Updated" notification deep-linked to, once the org roles have loaded.
  useEffect(() => {
    if (!isOpen || !focusOrgId || focusMeasureIndex == null) return;
    const timeout = setTimeout(() => {
      focusedMeasureRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 150);
    return () => clearTimeout(timeout);
  }, [isOpen, focusOrgId, focusMeasureIndex, form.orgRoles]);

  // Check if user can delete risks (Admin or Super User)
  const canDelete = user?.role === 'Admin' || user?.role === 'Super_user';

  // Check if user is a facilitator or admin (both can update tracking)
  const isFacilitator = user?.role === 'Facilitator' || user?.role === 'Admin' || user?.role === 'Super_user';

  // Organization Users can edit a risk's basic info (title, category,
  // statement, likelihood/severity, trigger indicator) while it's still a
  // Draft, and can revise it again once Rejected (to fix it up before
  // resubmitting) -- once submitted (Pending/Approved/Closed), those fields
  // become read-only for them. Facilitators/Admins are unaffected. The
  // Mitigation/Preventive/Reactive Measures fields (and everything in
  // Organization Roles below them) are Facilitator-only at every stage --
  // an Organization User never edits those, Draft included.
  const orgUserLocked = user?.role === 'Organization User' && riskStatus !== 'Draft' && riskStatus !== 'Rejected';

  // Before a risk has even been submitted for review there's nothing in
  // Mitigation/Response Measures/Organization Roles for a Facilitator to
  // have assigned yet -- an Organization User editing their own Draft or
  // Rejected risk doesn't just have these fields locked, they're hidden
  // entirely, since there's nothing there for them to see at this stage.
  const hideMitigationForOrgUser = user?.role === 'Organization User' && (riskStatus === 'Draft' || riskStatus === 'Rejected');

  // Who can update a given organization's mitigation tracking status
  // (enforced server-side too) — Facilitators/Admins oversee every org, but
  // an Organization User may only update their own. Everyone can still see
  // every organization's status; this only gates the update controls.
  const canUpdateOrgRole = (orgId: string) => isFacilitator || orgId === user?.organizationId;

  // Helper function to fetch organization details by ID
  const fetchOrganizationDetails = useCallback(async (orgId: string): Promise<{ _id: string; name: string } | null> => {
    try {
      const response = await organizationsService.getOrganizationById(orgId);
      
      if (response.success && response.data?.data) {
        const org = response.data.data;
        return {
          _id: org._id || org.id,
          name: org.name
        };
      } else {
      }
    } catch (error) {
      console.error(`Error fetching organization details for ID ${orgId}:`, error);
    }
    return null;
  }, []);

  // Helper function to map orgRoles from API format to form format.
  // `consortiumOrgs` must be the already-resolved, complete list of
  // organizations for the risk's consortium(s) (from
  // fetchConsortiumOrganizations) — not `risk.consortium` itself, whose
  // `.organizations` sub-array isn't reliably populated by GET /risk/:id,
  // which used to silently drop every org that didn't already have a saved
  // role/measure on this risk.
  const mapOrgRolesFromAPI = useCallback((orgRoles: OrgRole[] | undefined, consortiumOrgs: Array<{ _id?: string; id?: string; name?: string }>) => {
    // Create a map of existing orgRoles for quick lookup
    const existingOrgRolesMap = new Map();
    if (orgRoles && Array.isArray(orgRoles)) {
      orgRoles.forEach(orgRole => {
        if (orgRole.organization && orgRole.organization._id) {
          existingOrgRolesMap.set(orgRole.organization._id, orgRole.role || '');
        }
      });
    }

    const mappedOrgRoles: Array<{ orgId: string; orgName: string; value: string; measures: string[] }> = [];

    // First, existing orgRoles (with measures array support)
    if (orgRoles && Array.isArray(orgRoles)) {
      orgRoles.forEach(orgRole => {
        if (orgRole.organization?._id) {
          const existingMeasures = (orgRole as unknown as { measures?: string[] }).measures?.filter((m: string) => m?.trim()) || [];
          const measures = existingMeasures.length > 0 ? existingMeasures : (orgRole.role?.trim() ? [orgRole.role] : ['']);
          mappedOrgRoles.push({
            orgId: orgRole.organization._id,
            orgName: orgRole.organization.name || 'Unknown Organization',
            value: orgRole.role || '',
            measures,
          });
        }
      });
    }
    
    // Then, add all consortium organizations as empty fields, excluding those already in orgRoles
    consortiumOrgs.forEach((org) => {
      const orgId = org._id || org.id || '';
      const orgName = org.name || 'Unknown Organization';
      
      // Check if this organization is already in the mapped orgRoles (from existing data)
      const alreadyExists = mappedOrgRoles.some(mappedRole => mappedRole.orgId === orgId);
      
      if (!alreadyExists) {
        mappedOrgRoles.push({
          orgId,
          orgName: org.name || 'Unknown Organization',
          value: existingOrgRolesMap.get(orgId) || '',
          measures: [existingOrgRolesMap.get(orgId) || ''],
        });
      }
    });

    return mappedOrgRoles;
  }, []);

  // Fetch consortia based on user role
  const fetchConsortia = useCallback(async () => {
    try {
      const consortiaData = await fetchConsortiaByRole(user);
      const consortiaOptions = consortiaData.map(consortium => ({
        value: consortium._id || consortium.id || '',
        label: consortium.name || 'Unknown Consortium'
      }));
      setConsortia(consortiaOptions);
    } catch (error) {
      console.error('Error fetching consortia:', error);
      showToast.error('Failed to load consortia');
    }
  }, [user]);

  // Fetch organizations for the risk's consortia. Returns the resolved list
  // (in addition to storing it in state) so callers that need it
  // immediately — e.g. to build the full Organization Roles list — don't
  // have to wait on a re-render to read it back out of state.
  const fetchConsortiumOrganizations = useCallback(async (consortiumIds: string[]): Promise<Organization[]> => {
    if (!consortiumIds || consortiumIds.length === 0) {
      setConsortiumOrganizations([]);
      return [];
    }

    setLoadingOrganizations(true);
    try {

      // Get all consortia to find the specific consortia and their organizations
      const allConsortia = await fetchConsortiaByRole(user);

      // Find all consortia that the risk belongs to
      const riskConsortia = allConsortia.filter(c =>
        consortiumIds.includes(c._id || c.id || '')
      );

      if (riskConsortia.length === 0) {
        setConsortiumOrganizations([]);
        return [];
      }

      // Extract organizations from all consortia that the risk belongs to
      const consortiumOrgs: Organization[] = [];
      
      for (const consortium of riskConsortia) {
        if (consortium.organizations && Array.isArray(consortium.organizations)) {
          for (const org of consortium.organizations) {
            if (typeof org === 'object' && org !== null) {
              // Check if organization is already in the list to avoid duplicates
              const exists = consortiumOrgs.find(existing => 
                existing._id === org._id || existing.id === org.id
              );
              if (!exists) {
                consortiumOrgs.push(org as Organization);
              }
            } else if (typeof org === 'string') {
              // Handle string IDs - fetch organization details
              const exists = consortiumOrgs.find(existing => 
                existing._id === org || existing.id === org
              );
              if (!exists) {
                const orgDetails = await fetchOrganizationDetails(org);
                if (orgDetails) {
                  consortiumOrgs.push({
                    _id: orgDetails._id,
                    id: orgDetails._id,
                    name: orgDetails.name,
                    status: 'Active',
                    email: '',
                    createdAt: '',
                    updatedAt: ''
                  } as Organization);
                } else {
                  // Fallback if API call fails
                  consortiumOrgs.push({
                    _id: org,
                    id: org,
                    name: `Organization ${org.slice(-4)}`,
                    status: 'Active',
                    email: '',
                    createdAt: '',
                    updatedAt: ''
                  } as Organization);
                }
              }
            }
          }
        }
      }

      setConsortiumOrganizations(consortiumOrgs);
      return consortiumOrgs;
    } catch (error) {
      console.error('Error fetching consortium organizations:', error);
      showToast.error('Failed to load consortium organizations');
      setConsortiumOrganizations([]);
      return [];
    } finally {
      setLoadingOrganizations(false);
    }
  }, [user, fetchOrganizationDetails]);

  // Fetch risk data when modal opens
  const fetchRiskData = useCallback(async () => {
    if (!riskId) return;
    
    setLoading(true);
    setError(null);
    
    try {
      const response = await risksService.getRiskById(riskId);
      if (response.data?.success && response.data?.data) {
        const risk = response.data.data as ExtendedRisk;
        const consortiumIds = risk.consortium ? risk.consortium.map(c => c._id || '').filter(Boolean) : [];
        const firstConsortium = (risk.consortium || [])[0] as unknown as { status?: string; closedAt?: string | null } | undefined;
        const isAdminRole = user?.role === 'Admin' || user?.role === 'Super_user';
        setConsortiumWritable(isAdminRole || !getConsortiumLifecycle(firstConsortium || {}).isExpired);

        const orgs = consortiumIds.length > 0
          ? await fetchConsortiumOrganizations(consortiumIds)
          : [];
        const mappedOrgRoles = mapOrgRolesFromAPI(risk.orgRoles, orgs);

        isInitialConsortiumSet.current = true;
        setRiskStatus(risk.status || '');
        setOwnerOrganizationIds((risk.ownerOrganizations || []).map((o) => o._id || o.id || '').filter(Boolean));
        setForm({
          title: risk.title || '',
          category: risk.category || '',
          statement: risk.statement || '',
          trigger: risk.triggerIndicator || '',
          triggerActive: risk.triggerStatus === 'Triggered',
          mitigation: risk.mitigationMeasures || '',
          preventive: risk.preventiveMeasures || '',
          reactive: risk.reactiveMeasures || '',
          orgRoles: mappedOrgRoles,
          // The API returns these as numbers (Prisma Int columns), but the
          // Likelihood/Severity dropdown options use string values ('1'-'5')
          // — without this the Dropdown's strict `option.value === value`
          // match never fires, so it silently falls back to its placeholder
          // even though a value is set.
          likelihood: risk.likelihood != null ? String(risk.likelihood) : '',
          severity: risk.severity != null ? String(risk.severity) : '',
          consortium: risk.consortium ? risk.consortium.map(c => c._id || '').filter(id => id) : [],
        });

        // Fetch tracking data for approved risks
        if (risk.status === 'Approved') {
          mitigationTrackingService.getTrackingByRisk(riskId).then(res => {
            if (res.data?.success && Array.isArray(res.data.data)) {
              setTrackingData(res.data.data);
            }
          }).catch(() => {});
        }
      } else {
        setError('Failed to load risk data');
        showToast.error('Failed to load risk data');
      }
    } catch (error) {
      console.error('Error loading risk data:', error);
      setError('Error loading risk data');
      showToast.error('Error loading risk data');
    } finally {
      setLoading(false);
    }
  }, [riskId, fetchConsortiumOrganizations, mapOrgRolesFromAPI]);

  useEffect(() => {
    if (isOpen && riskId && user && !hasFetchedData.current) {
      hasFetchedData.current = true;
      fetchConsortia();
      fetchRiskData();
    }
  }, [isOpen, riskId, user, fetchConsortia, fetchRiskData]);

  // Reset fetch flag when modal closes
  useEffect(() => {
    if (!isOpen) {
      hasFetchedData.current = false;
    }
  }, [isOpen]);

  // Update organizations when consortium changes
  useEffect(() => {
    if (form.consortium && form.consortium.length > 0) {
      fetchConsortiumOrganizations(form.consortium);
    } else {
      setConsortiumOrganizations([]);
    }
  }, [form.consortium, fetchConsortiumOrganizations]);



  // Remove the conflicting updateOrgRolesFromOrganizations function and its useEffect
  // The mapOrgRolesFromAPI function already handles the proper mapping

  // Update orgRoles with proper organization names when consortiumOrganizations changes
  // This only updates names, doesn't change the structure
  useEffect(() => {
    if (consortiumOrganizations.length > 0 && form.orgRoles.length > 0) {
      setForm(prev => {
        const updatedOrgRoles = prev.orgRoles.map(role => {
          const org = consortiumOrganizations.find(org => org._id === role.orgId);
          if (org && org.name !== role.orgName) {
          }
          return {
            ...role,
            orgName: org?.name || role.orgName
          };
        });
        return { ...prev, orgRoles: updatedOrgRoles };
      });
    }
  }, [consortiumOrganizations, form.orgRoles.length]);

  const handleChange = (field: string, value: string) => {
    setForm(prev => {
      if (field === 'consortium') {
        // For consortium, we maintain the array structure but update the first element
        const newConsortium = prev.consortium.length > 0 ? [value] : [value];
        return { ...prev, [field]: newConsortium };
      }
      return { ...prev, [field]: value };
    });
  };

  const handleToggleChange = (checked: boolean) => {
    setForm(prev => ({ ...prev, triggerActive: checked }));
  };

  const handleOrgRoleChange = (index: number, value: string) => {
    setForm(prev => ({
      ...prev,
      orgRoles: prev.orgRoles.map((role, i) =>
        i === index ? { ...role, value, measures: [value] } : role
      )
    }));
  };

  const handleOrgMeasureChange = (roleIndex: number, measureIndex: number, value: string) => {
    setForm(prev => ({
      ...prev,
      orgRoles: prev.orgRoles.map((role, i) => {
        if (i !== roleIndex) return role;
        const measures = [...role.measures];
        measures[measureIndex] = value;
        return { ...role, measures, value: measures[0] || '' };
      })
    }));
  };

  const handleAddOrgMeasure = (roleIndex: number) => {
    setForm(prev => ({
      ...prev,
      orgRoles: prev.orgRoles.map((role, i) =>
        i === roleIndex ? { ...role, measures: [...role.measures, ''] } : role
      )
    }));
  };

  const handleRemoveOrgMeasure = (roleIndex: number, measureIndex: number) => {
    setForm(prev => ({
      ...prev,
      orgRoles: prev.orgRoles.map((role, i) => {
        if (i !== roleIndex) return role;
        const measures = role.measures.filter((_, mi) => mi !== measureIndex);
        return { ...role, measures: measures.length > 0 ? measures : [''], value: measures[0] || '' };
      })
    }));
  };

  // ── Tracking helpers ──────────────────────────────────────────────────────

  const STATUS_OPTIONS: { value: TrackingStatus; label: string; color: string; dot: string }[] = [
    { value: 'Not Started', label: 'Not Started', color: 'bg-gray-100 text-gray-600 border-gray-200', dot: 'bg-gray-400' },
    { value: 'In Progress', label: 'In Progress', color: 'bg-amber-50 text-amber-700 border-amber-200', dot: 'bg-amber-500' },
    { value: 'Applied',     label: 'Applied',     color: 'bg-emerald-50 text-emerald-700 border-emerald-200', dot: 'bg-emerald-500' },
  ];

  const getTrackingStatus = (orgId: string, measureIndex: number): TrackingStatus => {
    const entry = trackingData
      .filter(t => t.measureIndex === measureIndex && t.measureType === 'Mitigation' && t.organization?._id === orgId)
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())[0];
    return entry?.status ?? 'Not Started';
  };

  const handleUpdateTracking = async (orgId: string, measureIndex: number, status: TrackingStatus) => {
    const consortiumId = Array.isArray(form.consortium) ? form.consortium[0] : '';
    if (!consortiumId || !orgId) { showToast.error('Missing consortium or organization info.'); return; }
    setSavingTracking(true);
    try {
      // apiClient never rejects — a failed HTTP request resolves to
      // { success: false, error } — so the write must be verified via
      // response.success rather than assuming the try block only
      // completes on a real success.
      const response = await mitigationTrackingService.upsertTracking({ riskId, organizationId: orgId, consortiumId, measureIndex, status });
      if (!response.success) {
        showToast.error(response.error || 'Failed to update tracking status.');
        return;
      }
      showToast.success(`Status updated to "${status}"`);
      const refreshed = await mitigationTrackingService.getTrackingByRisk(riskId);
      if (refreshed.data?.success) setTrackingData(refreshed.data.data ?? []);
      onTrackingUpdated?.();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      showToast.error(msg || 'Failed to update tracking status.');
    } finally {
      setSavingTracking(false);
    }
  };

  // ─────────────────────────────────────────────────────────────────────────

  const handleSubmit = async (e: React.FormEvent, submitForReview = false) => {
    e.preventDefault();
    if (!riskId) return;
    setSubmitting(true);
    try {
      const formattedOrgRoles = form.orgRoles
        .filter(role => role.measures.some(m => m.trim()) || role.value.trim())
        .map(role => {
          const measures = role.measures.filter(m => m.trim());
          return {
            // Backend expects a plain organization ID here (it builds the
            // organizationId FK directly from this value) — not the
            // populated { _id, name, ... } object shape the API returns
            // when reading a risk's orgRoles.
            organization: role.orgId,
            role: measures[0] || role.value,
            measures,
          };
        });

      // Determine new status for org users — they can only edit/save while
      // still a Draft (enforced server-side too); Rejected/Pending/Approved
      // are read-only to them from here on.
      let newStatus: string | undefined;
      const isOrgUser = user?.role === 'Organization User';
      if (isOrgUser && riskStatus === 'Draft') {
        newStatus = submitForReview ? 'Pending' : 'Draft';
      } else if (isOrgUser && riskStatus === 'Rejected') {
        newStatus = submitForReview ? 'Pending' : 'Rejected';
      }

      const response = await risksService.updateRisk(riskId, {
        title: form.title,
        category: form.category,
        statement: form.statement,
        triggerIndicator: form.trigger,
        mitigationMeasures: form.mitigation,
        preventiveMeasures: form.preventive,
        reactiveMeasures: form.reactive,
        triggerStatus: form.triggerActive ? 'Triggered' : 'Not Triggered',
        orgRoles: formattedOrgRoles,
        likelihood: form.likelihood,
        severity: form.severity,
        consortium: form.consortium,
        ...(newStatus ? { status: newStatus } : {}),
        // Backend rejects this field outright for any non-Facilitator/Admin
        // role, so it's only ever included for the roles allowed to set it.
        // Accepts an array now that a risk can have multiple owners.
        ...(isFacilitator ? { ownerOrganization: ownerOrganizationIds } : {}),
      } as unknown as Partial<ExtendedRisk>);

      if (!response.success) {
        setSubmitting(false);
        setError(response.error || 'Failed to update risk');
        showToast.error(response.error || 'Failed to update risk');
        return;
      }

      showToast.success(submitForReview ? 'Risk submitted for review!' : 'Risk updated successfully');
      setSubmitting(false);
      onClose();
      onSubmit();
      if (onUpdated) onUpdated();
    } catch (err) {
      setSubmitting(false);
      setError('Failed to update risk');
      console.error('Error updating risk:', err);
      showToast.error('Failed to update risk');
    }
  };

  const handleDeleteClick = () => {
    setDeleteModalOpen(true);
  };

  const handleDeleteConfirm = async () => {
    if (!riskId) return;
    
    setDeleting(true);
    try {
      await risksService.deleteRisk(riskId);
      showToast.success('Risk deleted successfully');
      setDeleteModalOpen(false);
      onClose();
      onSubmit();
      if (onUpdated) onUpdated();
    } catch (error) {
      console.error('Error deleting risk:', error);
      showToast.error('Failed to delete risk');
    } finally {
      setDeleting(false);
    }
  };

  const handleDeleteCancel = () => {
    setDeleteModalOpen(false);
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Edit Risk" size="xl" showCloseButton>
      <p className="text-gray-700 mb-6 text-sm sm:text-base">Make changes to the risk information</p>
      
      {loading ? (
        <div className="py-8">
          <Loader size="md" variant="default" />
          <p className="text-center text-gray-500 mt-4">Loading risk data...</p>
        </div>
      ) : error ? (
        <div className="text-center py-8">
          <p className="text-red-600 mb-4">{error}</p>
          <Button onClick={fetchRiskData} variant="primary">Retry</Button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-6 text-black max-h-[70vh] overflow-y-auto pr-2">
          {!consortiumWritable && (
            <div className="flex items-start gap-2 text-sm text-gray-600 bg-gray-50 border border-gray-200 rounded-lg px-3 py-2.5">
              <svg className="w-4 h-4 mt-0.5 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
              </svg>
              <span>This consortium closed over 30 days ago and is now read-only. You can view this risk but not edit it -- your consortium Facilitator can request that an Admin reopen it.</span>
            </div>
          )}
          {/* Basic Information Section */}
          <div className="space-y-4">
            <h3 className="text-lg font-semibold text-gray-900 border-b border-gray-200 pb-2">Basic Information</h3>
            
            <InputField
              label="Title"
              value={form.title}
              onChange={val => handleChange('title', val)}
              required
              disabled={(!isFacilitator && orgUserLocked) || !consortiumWritable}
            />

            <Dropdown
              label="Consortium"
              options={consortia}
              value={form.consortium.length > 0 ? form.consortium[0] : ''}
              onChange={val => handleChange('consortium', val)}
              required
              fullWidth
              disabled
            />
            
            <Dropdown
              label="Category"
              options={CATEGORY_OPTIONS}
              value={form.category}
              onChange={val => handleChange('category', val)}
              required
              disabled={(!isFacilitator && orgUserLocked) || !consortiumWritable}
            />

            <TextArea
              label="Statement"
              value={form.statement}
              onChange={val => handleChange('statement', val)}
              required
              rows={3}
              disabled={(!isFacilitator && orgUserLocked) || !consortiumWritable}
            />
          </div>

          {/* Risk Indicators & Mitigation Section */}
          <div className="space-y-4">
            <h3 className="text-lg font-semibold text-gray-900 border-b border-gray-200 pb-2">Risk Indicators & Mitigation</h3>
            
            {/* Likelihood and Severity dropdowns */}
            <div className="flex flex-col gap-4">
              <Dropdown
                label="Likelihood"
                options={LIKELIHOOD_OPTIONS}
                value={form.likelihood}
                onChange={val => handleChange('likelihood', val)}
                required
                fullWidth
                disabled={(!isFacilitator && orgUserLocked) || !consortiumWritable}
              />
              <Dropdown
                label="Severity (Impact)"
                options={SEVERITY_OPTIONS}
                value={form.severity}
                onChange={val => handleChange('severity', val)}
                required
                fullWidth
                disabled={(!isFacilitator && orgUserLocked) || !consortiumWritable}
              />
              <InputField
                label="Risk Score"
                value={
                  form.likelihood && form.severity
                    ? String(Number(form.likelihood) * Number(form.severity))
                    : ''
                }
                disabled
                fullWidth
                helperText="Calculated as Likelihood × Severity (1-25)"
              />
            </div>
            
            <TextArea
              label="Trigger Indicator"
              value={form.trigger}
              onChange={val => handleChange('trigger', val)}
              rows={3}
              disabled={(!isFacilitator && orgUserLocked) || !consortiumWritable}
            />

            <Toggle
              label="Risk trigger status"
              checked={form.triggerActive}
              onChange={handleToggleChange}
              showWarningIcon={true}
              className="py-2"
              disabled={!consortiumWritable}
            />

            {!hideMitigationForOrgUser && (
              <FormattedTextArea
                label="Mitigation"
                value={form.mitigation}
                onChange={val => handleChange('mitigation', val)}
                rows={3}
                disabled={!isFacilitator || !consortiumWritable}
                autoBulletPlainLines={false}
              />
            )}
          </div>

          {/* Response Measures Section */}
          {!hideMitigationForOrgUser && (
          <div className="space-y-4">
            <h3 className="text-lg font-semibold text-gray-900 border-b border-gray-200 pb-2">Response Measures</h3>

            <FormattedTextArea
              label="Preventive Measures"
              value={form.preventive}
              onChange={val => handleChange('preventive', val)}
              rows={3}
              disabled={!isFacilitator || !consortiumWritable}
              autoBulletPlainLines={false}
            />

            <FormattedTextArea
              label="Reactive Measures"
              value={form.reactive}
              onChange={val => handleChange('reactive', val)}
              rows={3}
              disabled={!isFacilitator || !consortiumWritable}
              autoBulletPlainLines={false}
            />
          </div>
          )}

          {/* Organization Roles Section */}
          {!hideMitigationForOrgUser && (
          <div className="space-y-4">
            {isFacilitator && (
              <div className="pb-2">
                <label className="block text-sm font-semibold text-gray-800 mb-1">Owner Organization(s)</label>
                <Dropdown
                  placeholder={
                    consortiumOrganizations.length === 0
                      ? 'No organizations available'
                      : 'Select an organization to add as owner'
                  }
                  options={consortiumOrganizations
                    .filter((org) => !ownerOrganizationIds.includes(org._id || org.id || ''))
                    .map((org) => ({ value: org._id || org.id || '', label: org.name }))}
                  value=""
                  onChange={(v) => {
                    if (!v) return;
                    setOwnerOrganizationIds((prev) => [...prev, v]);
                  }}
                  fullWidth
                  disabled={consortiumOrganizations.length === 0 || !consortiumWritable}
                />
                {ownerOrganizationIds.length > 0 && (
                  <div className="mt-2 space-y-1">
                    {ownerOrganizationIds.map((orgId) => {
                      const org = consortiumOrganizations.find((o) => (o._id || o.id) === orgId);
                      return (
                        <div key={orgId} className="flex items-center justify-between bg-indigo-50 border border-indigo-200 px-3 py-1.5 rounded-lg text-sm">
                          <span className="text-gray-800 font-medium">{org?.name || orgId}</span>
                          {consortiumWritable && (
                            <button
                              type="button"
                              onClick={() => setOwnerOrganizationIds((prev) => prev.filter((id) => id !== orgId))}
                              className="text-red-500 hover:text-red-700 font-bold ml-2 text-base leading-none"
                            >×</button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
                <p className="text-xs text-gray-500 mt-1">
                  Owning organizations&apos; users can see this risk under &quot;Owned&quot; and trigger it once it&apos;s Approved.
                </p>
              </div>
            )}
            <div className="flex items-center justify-between border-b border-gray-200 pb-2">
              <h3 className="text-lg font-semibold text-gray-900">Organization Roles</h3>
              {riskStatus === 'Approved' && (
                consortiumWritable ? (
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-full">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                    Tracking enabled
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-gray-500 bg-gray-100 border border-gray-200 px-2.5 py-1 rounded-full">
                    This consortium closed over 30 days ago and is now read-only
                  </span>
                )
              )}
            </div>
            <p className="text-sm text-gray-600 mb-4">
              {form.consortium 
                ? `Define the role of each organization in the selected consortium for mitigating this risk.`
                : 'Please select a consortium first to see organization roles.'
              }
            </p>
            
            {(() => {
              
              if (loadingOrganizations) {
                return (
                  <div className="py-4">
                    <Loader size="sm" variant="default" />
                    <p className="text-center text-gray-500 mt-2 text-sm">Loading organizations...</p>
                  </div>
                );
              } else if (form.consortium && form.orgRoles.length > 0) {
                return form.orgRoles.map((role, roleIndex) => (
                  <div key={role.orgId || roleIndex} className="space-y-2 border border-gray-100 rounded-xl p-4 bg-gray-50/50">
                    <div className="flex items-center justify-between">
                      <label className="block text-sm font-semibold text-gray-800">
                        {role.orgName || `Organization ${roleIndex + 1}`}
                      </label>
                      {isFacilitator && consortiumWritable && (
                        <button
                          type="button"
                          onClick={() => handleAddOrgMeasure(roleIndex)}
                          className="text-xs text-[#2a9d8f] hover:text-[#1a6b61] font-medium flex items-center gap-1"
                        >
                          <span className="text-base leading-none">+</span> Add measure
                        </button>
                      )}
                    </div>
                    {(role.measures.length > 0 ? role.measures : ['']).map((measure, measureIndex) => {
                      const currentStatus = getTrackingStatus(role.orgId, measureIndex);
                      const isFocused = role.orgId === focusOrgId && measureIndex === focusMeasureIndex;
                      return (
                        <div
                          key={measureIndex}
                          ref={isFocused ? focusedMeasureRef : undefined}
                          className={`rounded-lg border p-3 space-y-2 transition-colors ${isFocused ? 'border-[#2a9d8f] ring-2 ring-[#2a9d8f]/40 bg-[#2a9d8f]/5' : 'border-gray-100 bg-white'}`}
                        >
                          <div className="flex gap-2 items-start">
                            <span className="inline-flex items-center justify-center w-5 h-5 bg-[#2a9d8f] text-white rounded-full text-[10px] font-bold flex-shrink-0 mt-2">{measureIndex + 1}</span>
                            <textarea
                              className="flex-1 border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#2a9d8f]/40 resize-none disabled:bg-gray-100 disabled:text-gray-500"
                              rows={2}
                              placeholder={`Measure ${measureIndex + 1} for ${role.orgName}`}
                              value={measure}
                              disabled={!isFacilitator || !consortiumWritable}
                              onChange={e => handleOrgMeasureChange(roleIndex, measureIndex, e.target.value)}
                            />
                            {isFacilitator && consortiumWritable && role.measures.length > 1 && (
                              <button
                                type="button"
                                onClick={() => handleRemoveOrgMeasure(roleIndex, measureIndex)}
                                className="mt-2 text-red-400 hover:text-red-600 font-bold text-lg leading-none"
                              >×</button>
                            )}
                          </div>

                          {/* Tracking status — only for approved risks. Same
                              pill style as the Risk Review mitigation
                              tracker: every status shown side by side, with
                              the current one filled in — no arrow implying
                              a fixed next step, since any status can be
                              picked directly. */}
                          {riskStatus === 'Approved' && (
                            canUpdateOrgRole(role.orgId) && consortiumWritable ? (
                              <div className="flex items-center gap-2 flex-wrap pl-7">
                                <span className="text-xs text-gray-400">Update:</span>
                                {STATUS_OPTIONS.map(opt => (
                                  <button
                                    key={opt.value}
                                    type="button"
                                    disabled={savingTracking || currentStatus === opt.value}
                                    onClick={() => handleUpdateTracking(role.orgId, measureIndex, opt.value)}
                                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium border transition-all ${
                                      currentStatus === opt.value
                                        ? `${opt.color} cursor-default`
                                        : 'bg-white text-gray-500 border-gray-200 hover:border-gray-400 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed'
                                    }`}
                                  >
                                    <span className={`w-1.5 h-1.5 rounded-full ${opt.dot}`} />
                                    {opt.label}
                                  </button>
                                ))}
                              </div>
                            ) : (
                              // Other organizations' status is visible but not
                              // editable -- only this org's own users (and
                              // Facilitators/Admins) can update it.
                              <div className="flex items-center gap-2 flex-wrap pl-7">
                                <span className="text-xs text-gray-400">Status:</span>
                                {(() => {
                                  const opt = STATUS_OPTIONS.find(o => o.value === currentStatus) ?? STATUS_OPTIONS[0];
                                  return (
                                    <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium border ${opt.color}`}>
                                      <span className={`w-1.5 h-1.5 rounded-full ${opt.dot}`} />
                                      {opt.label}
                                    </span>
                                  );
                                })()}
                              </div>
                            )
                          )}
                        </div>
                      );
                    })}
                  </div>
                ));
              } else if (form.consortium && form.orgRoles.length === 0) {
                return (
                  <div className="text-sm text-gray-500 italic">
                    No organizations found in the selected consortium.
                  </div>
                );
              } else {
                return (
                  <div className="text-sm text-gray-500 italic">
                    No consortium selected. Please select a consortium to see organization roles.
                  </div>
                );
              }
            })()}
          </div>
          )}

          {/* Action Buttons */}
          <div className="flex justify-end gap-2 mt-6 pt-4 border-t border-gray-200">
            {canDelete && (
              <Button 
                type="button" 
                variant="danger" 
                onClick={handleDeleteClick} 
                disabled={submitting || deleting}
                className="mr-auto"
              >
                Delete Risk
              </Button>
            )}
            <Button type="button" variant="secondary" onClick={onClose} disabled={submitting}>Cancel</Button>
            {user?.role === 'Organization User' ? (
              riskStatus === 'Draft' ? (
                <>
                  <Button type="submit" variant="outline" disabled={submitting || !consortiumWritable} onClick={(e) => handleSubmit(e, false)}>
                    {submitting ? 'Saving...' : 'Save as Draft'}
                  </Button>
                  <Button type="button" variant="primary" disabled={submitting || !consortiumWritable} onClick={(e) => handleSubmit(e, true)}>
                    {submitting ? 'Submitting...' : 'Submit for Review'}
                  </Button>
                </>
              ) : riskStatus === 'Rejected' ? (
                <>
                  <Button type="submit" variant="outline" disabled={submitting || !consortiumWritable} onClick={(e) => handleSubmit(e, false)}>
                    {submitting ? 'Saving...' : 'Save Changes'}
                  </Button>
                  <Button type="button" variant="primary" disabled={submitting || !consortiumWritable} onClick={(e) => handleSubmit(e, true)}>
                    {submitting ? 'Submitting...' : 'Resubmit for Review'}
                  </Button>
                </>
              ) : null /* Pending/Approved/Closed — nothing to save, fields are locked above */
            ) : (
              <Button type="submit" variant="primary" disabled={submitting || !consortiumWritable}>{submitting ? 'Saving...' : 'Save Changes'}</Button>
            )}
          </div>
        </form>
      )}
     
      {/* Delete Confirmation Modal */}
      <ConfirmationModal
        isOpen={deleteModalOpen}
        onClose={handleDeleteCancel}
        onConfirm={handleDeleteConfirm}
        title="Confirm Deletion"
        message={`Are you sure you want to delete the risk "${form.title}"? This action cannot be undone.`}
        confirmText="Delete"
        cancelText="Cancel"
        confirmVariant="danger"
        loading={deleting}
      />
    </Modal>
  );
};

export default EditRiskModal; 