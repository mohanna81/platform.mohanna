"use client";
import React, { useState, useCallback, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import ActionItemsTabs from "@/components/action-items/ActionItemsTabs";
import ActionItemCard from "@/components/action-items/ActionItemCard";
import ActionItemsHeader from "@/components/action-items/ActionItemsHeader";
import AssignActionModal from "@/components/action-items/AssignActionModal";
import Layout from "@/components/common/Layout";
import { actionItemsService } from '@/lib/api/services/actionitems';
import { showToast } from '@/lib/utils/toast';
import type { AssignActionFormData } from '@/components/action-items/AssignActionModal';
import type { CreateActionItemRequest } from '@/lib/api/services/actionitems';
import type { ActionItem } from '@/lib/api/services/actionitems';
import EditActionModal, { EditActionFormData } from '@/components/action-items/EditActionModal';
import { authStorage, roleHelpers } from '@/lib/utils/authStorage';
import Modal from '@/components/common/Modal';
import Button from '@/components/common/Button';
import RotatingMessageLoader from '@/components/common/RotatingMessageLoader';
import { USER_ROLES } from '@/lib/utils/authStorage';
import { userService, User } from '@/lib/api/services/auth';
import { useAuth } from '@/lib/auth/AuthContext';
import { fetchConsortiaByRole, Consortium } from '@/lib/api/services/consortia';
import { fetchOrganizationsByRole, Organization, organizationsService } from '@/lib/api/services/organizations';
import type { UpdateActionItemRequest } from '@/lib/api/services/actionitems';
import { userBelongsToConsortium } from '@/lib/utils/multiRole';
import { useConsortium } from '@/lib/context/ConsortiumContext';


function ActionItemsContent() {
  const searchParams = useSearchParams();
  const [actionItems, setActionItems] = useState<ActionItem[]>([]);
  const [loadingState, setLoadingState] = useState({
    actionItems: true,
    userConsortia: true,
    consortia: true,
    organizations: true,
  });
  const [userConsortia, setUserConsortia] = useState<string[]>([]);
  const { user, loading: authLoading } = useAuth();
  const { effectiveConsortiumIds } = useConsortium();

  const isFullyLoaded = !loadingState.actionItems && !loadingState.userConsortia && !loadingState.consortia && !loadingState.organizations;

  // Deep link from a notification (e.g.
  // /action-items?actionItemId=...&openComments=1&commentId=...&replyId=...)
  const [targetActionItemId, setTargetActionItemId] = useState<string | null>(null);
  const [targetOpenComments, setTargetOpenComments] = useState(false);
  const [targetCommentId, setTargetCommentId] = useState<string | null>(null);
  const [targetReplyId, setTargetReplyId] = useState<string | null>(null);
  // Reactive to the URL's search params (unlike reading
  // window.location.search in a mount-only effect), so a notification
  // clicked from the global header bell while already on this page -- a
  // same-route router.push with no remount -- still re-applies the
  // deep-link target instead of being silently ignored.
  React.useEffect(() => {
    const actionItemId = searchParams.get('actionItemId');
    if (actionItemId) setTargetActionItemId(actionItemId);
    setTargetOpenComments(searchParams.get('openComments') === '1');
    setTargetCommentId(searchParams.get('commentId'));
    setTargetReplyId(searchParams.get('replyId'));
  }, [searchParams]);

  // Helper function to check if an item should be marked as "At Risk"
  const shouldBeAtRisk = (item: ActionItem): boolean => {
    if (item.status === 'Complete') return false;
    if (!item.implementationDate) return false;
    
    const today = new Date();
    const deadline = new Date(item.implementationDate);
    const diffTime = deadline.getTime() - today.getTime();
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    
    // Mark as "At Risk" if exactly 2 days before deadline and currently "In Progress"
    return item.status === 'In Progress' && diffDays === 2;
  };

  // Helper function to check if an item is overdue (past implementation date)
  const isOverdue = (item: ActionItem): boolean => {
    if (item.status === 'Complete') return false;
    if (!item.implementationDate) return false;
    
    const today = new Date();
    const deadline = new Date(item.implementationDate);
    const diffTime = deadline.getTime() - today.getTime();
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    
    // Item is overdue if it's past the implementation date
    return diffDays < 0;
  };

  // Function to update action items that should be marked as "At Risk"
  const updateAtRiskItems = useCallback(async (items: ActionItem[]) => {
    // Items that are exactly 2 days before deadline
    const itemsToUpdate = items.filter(shouldBeAtRisk);
    // Items that are overdue (past implementation date)
    const overdueItems = items.filter(isOverdue);
    
    const allItemsToUpdate = [...itemsToUpdate, ...overdueItems];
    
    if (allItemsToUpdate.length === 0) {
      return false;
    }
    
    // OPTIMIZATION: Update all items in parallel instead of sequentially
    const updatePromises = allItemsToUpdate.map(item => 
      actionItemsService.updateActionItem(item._id, {
        status: 'At Risk'
      }).then(() => {
        return true;
      }).catch(error => {
        console.error(`Failed to update action item ${item._id} to At Risk:`, error);
        return false;
      })
    );
    
    try {
      await Promise.all(updatePromises);
      return true;
    } catch (error) {
      console.error('Error updating at-risk items:', error);
      return false;
    }
  }, []);

  // Function to fetch user's consortium IDs
  const fetchUserConsortia = useCallback(async () => {
    if (!user?.id) {
      setUserConsortia([]);
      setLoadingState(prev => ({ ...prev, userConsortia: false }));
      return;
    }
    
    setLoadingState(prev => ({ ...prev, userConsortia: true }));
    try {
      const userProfile = await userService.getUserById(user.id);
      if (userProfile.success && userProfile.data) {
        const userData = userProfile.data as { consortia?: string[]; user?: { consortia?: string[] } };
        const userConsortia = userData.consortia || userData.user?.consortia || [];
        setUserConsortia(userConsortia);
      } else {
        console.warn('Failed to fetch user consortia:', userProfile);
        setUserConsortia([]);
      }
    } catch (error) {
      console.error('Error fetching user consortia:', error);
      setUserConsortia([]);
      showToast.error('Failed to load user consortium data');
    } finally {
      setLoadingState(prev => ({ ...prev, userConsortia: false }));
    }
  }, [user?.id]);

  const fetchActionItems = useCallback(async () => {
    if (loadingState.userConsortia) {
      return;
    }

    setLoadingState(prev => ({ ...prev, actionItems: true }));
    try {
      const res = await actionItemsService.getActionItems();
      
      if (res.success && res.data?.data) {
        let filteredItems = res.data.data;
        
        // OPTIMIZATION: Update at-risk items in parallel, then update state directly
        // instead of fetching again
        const itemsToCheck = [...filteredItems];
        const needsRefresh = await updateAtRiskItems(itemsToCheck);
        
        // If items were updated, update the status in-memory instead of re-fetching
        if (needsRefresh) {
          filteredItems = filteredItems.map(item => {
            if ((shouldBeAtRisk(item) || isOverdue(item)) && item.status !== 'Complete') {
              return { ...item, status: 'At Risk' as const };
            }
            return item;
          });
        }
        
        // Apply client-side filtering for non-admin users
        if (!roleHelpers.hasAdminPrivileges()) {
          // Narrow to whatever the header's consortium filter has selected
          const scopedUserConsortia = userConsortia.filter((id) => effectiveConsortiumIds.includes(id));
          filteredItems = filterActionItemsByUser(filteredItems, user, scopedUserConsortia);
        }
        
        setActionItems(filteredItems);
      } else {
        setActionItems([]);
      }
    } catch (error) {
      console.error('Error fetching action items:', error);
      setActionItems([]);
      showToast.error('Failed to load action items');
    } finally {
      setLoadingState(prev => ({ ...prev, actionItems: false }));
    }
  }, [user, userConsortia, updateAtRiskItems, loadingState.userConsortia, effectiveConsortiumIds]);

  // Client-side filtering function for action items (memoized)
  const filterActionItemsByUser = useCallback((items: ActionItem[], currentUser: { id?: string; _id?: string; role?: string; organizationId?: string } | null, userConsortiaIds: string[]): ActionItem[] => {
    if (!currentUser || roleHelpers.hasAdminPrivileges()) {
      return items;
    }

    const userId = currentUser.id || currentUser._id;
    const userRole = currentUser.role;
    const userOrganizationId = currentUser.organizationId;

    if (!userId) {
      return [];
    }

    return items.filter(item => {
      // For facilitators, only show action items from their consortium
      if (userRole === USER_ROLES.Facilitator) {
        // Check if the action item's consortium is in the user's consortium list
        if (Array.isArray(item.consortium)) {
          const itemConsortiumIds = item.consortium.map((c) => getId(c)).filter(Boolean);
          return itemConsortiumIds.some(consortiumId => userConsortiaIds.includes(consortiumId));
        } else if (typeof item.consortium === 'object' && item.consortium !== null) {
          const consortiumId = getId(item.consortium);
          return userConsortiaIds.includes(consortiumId);
        } else {
          return userConsortiaIds.includes(item.consortium as string);
        }
      }

      // Check if user is directly assigned to this action item (new structure)
      if (item.assignToModel === 'User') {
        const assignedUserId = typeof item.assignTo === 'object' 
          ? getId(item.assignTo)
          : item.assignTo;
        if (assignedUserId === userId) {
          return true;
        }
      }

      // Check if user's organization is assigned to this action item (new structure)
      if (item.assignToModel === 'Organization') {
        const assignedOrgId = typeof item.assignTo === 'object' 
          ? getId(item.assignTo)
          : item.assignTo;
        if (userOrganizationId && userOrganizationId === assignedOrgId) {
          return true;
        }
      }

      // Legacy check for assignToUser (for backward compatibility)
      if (item.assignToUser) {
        const assignedUserId = typeof item.assignToUser === 'object' 
          ? getId(item.assignToUser)
          : item.assignToUser;
        if (assignedUserId === userId) {
          return true;
        }
      }

      // Check if user is in the organizationUser array (one of several
      // specific people this item was assigned to)
      if (item.organizationUser && Array.isArray(item.organizationUser)) {
        const orgUserIds = item.organizationUser.map((orgUser: string | { _id: string; name: string } | null) => getId(orgUser)).filter(Boolean);
        if (orgUserIds.includes(userId)) {
          return true;
        }
      }

      // Check if user is one of the additional assignees -- the "Complete
      // Meeting" flow's multi-assignee picker puts every assignee past the
      // first here (assignTo only ever holds the primary one), so without
      // this a second/third assignee's item never showed up in their own
      // list at all even though they were genuinely assigned to it.
      if (item.additionalAssignees && Array.isArray(item.additionalAssignees)) {
        const additionalIds = item.additionalAssignees.map((assignee: string | { _id: string; name: string } | null) => getId(assignee)).filter(Boolean);
        if (additionalIds.includes(userId)) {
          return true;
        }
      }

      // Deliberately NOT matching on item.organization[] alone — that array
      // can carry broader/incidental org tagging (e.g. from meeting-created
      // action items) that doesn't mean this item was actually assigned to
      // the user or their org; only assignTo/assignToUser/assignToModel
      // 'Organization'/organizationUser above represent real assignment.

      return false;
    });
  }, []);

  // Initialize data loading
  React.useEffect(() => {
    if (!authLoading && user) {
      fetchUserConsortia();
    } else if (!authLoading && !user) {
      setLoadingState(prev => ({ ...prev, userConsortia: false }));
    }
  }, [authLoading, user, fetchUserConsortia]);

  // Fetch action items when user consortium data is ready
  React.useEffect(() => {
    if (!loadingState.userConsortia) {
      fetchActionItems();
    }
  }, [fetchActionItems, loadingState.userConsortia]);

  // Store latest actionItems in a ref so the interval can read it without being recreated
  const actionItemsRef = React.useRef<ActionItem[]>([]);
  React.useEffect(() => {
    actionItemsRef.current = actionItems;
  }, [actionItems]);

  // Set up periodic check for action items that need to be marked as "At Risk" (runs once, every hour)
  React.useEffect(() => {
    const checkAtRiskItems = async () => {
      const items = actionItemsRef.current;
      if (items.length > 0) {
        const needsRefresh = await updateAtRiskItems(items);
        if (needsRefresh) {
          fetchActionItems();
        }
      }
    };

    const interval = setInterval(checkAtRiskItems, 60 * 60 * 1000); // 1 hour
    return () => clearInterval(interval);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [activeTab, setActiveTab] = useState("All Actions");

  // Deep link from the dashboard's "Overdue Action Items" card
  // (/action-items?filter=overdue) -- overdue items are surfaced under the
  // "At Risk" tab (shouldBeAtRisk/isOverdue above bump their status to "At
  // Risk" client-side), so that's the tab this filter should land on.
  React.useEffect(() => {
    if (searchParams.get('filter') === 'overdue') {
      setActiveTab('At Risk');
    }
  }, [searchParams]);
  const [search, setSearch] = useState("");
  const [showAssignModal, setShowAssignModal] = useState(false);
  const [consortiumOptions, setConsortiumOptions] = useState<{ value: string; label: string }[]>([]);
  const [rawConsortia, setRawConsortia] = useState<Consortium[]>([]);
  const [orgOptions, setOrgOptions] = useState<{ value: string; label: string }[]>([]);
  const [userOptions, setUserOptions] = useState<{ value: string; label: string }[]>([]);
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<ActionItem | null>(null);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [itemToDelete, setItemToDelete] = useState<ActionItem | null>(null);
  const statusOptions = [
    { value: 'In Progress', label: 'In Progress' },
    { value: 'At Risk', label: 'At Risk' },
    { value: 'Complete', label: 'Complete' },
  ];

  // Function to fetch users by consortium, optionally narrowed further by
  // organization. Facilitators (and other non-org-scoped roles) always show
  // once in the consortium; only Organization User accounts are narrowed
  // down to the selected organization.
  const fetchUsersByConsortium = useCallback(async (consortiumId: string, organizationId: string | string[] = '') => {
    if (!consortiumId) {
      setUserOptions([]);
      return;
    }
    const organizationIds = (Array.isArray(organizationId) ? organizationId : [organizationId]).filter(Boolean);

    try {
      const usersRes = await userService.getUsers();
      if (usersRes.success && Array.isArray(usersRes.data)) {
        const filteredUsers = usersRes.data.filter((user: User) => {
          if (!userBelongsToConsortium(user, consortiumId)) return false;
          if (organizationIds.length > 0 && user.role === 'Organization User') {
            return Array.isArray(user.organizations) && organizationIds.some(id => user.organizations.includes(id));
          }
          return true;
        });

        const filteredUserOptions = filteredUsers.map((u: User) => ({
          value: u.id || u._id,
          label: u.name,
        }));

        setUserOptions(filteredUserOptions);
      } else {
        console.warn('Failed to fetch users or invalid response format');
        setUserOptions([]);
      }
    } catch (error) {
      console.error('Error fetching users by consortium:', error);
      showToast.error('Failed to load users for selected consortium');
      setUserOptions([]);
    }
  }, []);

  // Function to clear user options when no consortium is selected
  const clearUserOptions = useCallback(() => {
    setUserOptions([]);
  }, []);

  React.useEffect(() => {
    async function fetchDropdownData() {
      if (!user || loadingState.userConsortia) return;
      
      try {
        // Parallel data fetching for better performance
        const [consortiaData, organizationsData] = await Promise.all([
          (async () => {
            setLoadingState(prev => ({ ...prev, consortia: true }));
            try {
              const consortia: Consortium[] = await fetchConsortiaByRole(user);
              setRawConsortia(consortia);
              return consortia.filter(isConsortium).map((c: Consortium) => ({
                value: c.id || c._id,
                label: c.name,
              }));
            } catch (error) {
              console.error('Error fetching consortia:', error);
              return [];
            } finally {
              setLoadingState(prev => ({ ...prev, consortia: false }));
            }
          })(),
          (async () => {
            setLoadingState(prev => ({ ...prev, organizations: true }));
            try {
              let organizations: Organization[] = [];
              // Try the role-based fetch first
              organizations = await fetchOrganizationsByRole(user);
              
              // If no organizations found, try getting all organizations
              if (!organizations || organizations.length === 0) {
                const allOrgsResponse = await organizationsService.getOrganizations();
                if (allOrgsResponse.success && Array.isArray(allOrgsResponse.data?.data)) {
                  organizations = allOrgsResponse.data.data;
                }
              }
              
              
              return organizations.map((o: Organization) => {
                const option = {
                  value: o._id || o.id,
                  label: o.name,
                };
                return option;
              });
            } catch (error) {
              console.error('ActionItemsPage - Error fetching organizations:', error);
              return [];
            } finally {
              setLoadingState(prev => ({ ...prev, organizations: false }));
            }
          })(),
        ]);
        
        setConsortiumOptions(consortiaData);
        setOrgOptions(organizationsData);
        
      } catch (error) {
        console.error('Error fetching dropdown data:', error);
        showToast.error('Failed to load some dropdown options');
        setLoadingState(prev => ({ ...prev, consortia: false, organizations: false }));
      }
    }
    
    if (!loadingState.userConsortia) {
      fetchDropdownData();
    }
  }, [user, loadingState.userConsortia]);


  // Function to handle consortium/organization changes in the assign modal
  const handleAssignFilterChange = (consortiumId: string, organizationIds: string[]) => {
    if (consortiumId) {
      fetchUsersByConsortium(consortiumId, organizationIds);
    } else {
      clearUserOptions();
    }
  };

  // Function to handle consortium/organization changes in the edit modal
  const handleEditFilterChange = (consortiumId: string, organizationId: string) => {
    if (consortiumId) {
      fetchUsersByConsortium(consortiumId, organizationId);
    } else {
      clearUserOptions();
    }
  };

  // OPTIMIZATION: Memoize filtered items to prevent unnecessary re-filtering
  const filteredItems = React.useMemo(() => {
    return actionItems
      .filter((item) => {
        // Handle different tab filters
        if (activeTab === 'All Actions') {
          return true;
        } else if (activeTab === 'In Progress') {
          return item.status === 'In Progress' || item.status === 'At Risk';
        } else {
          return item.status === activeTab;
        }
      })
      .filter((item) => {
        // Apply the header's global consortium filter
        const itemConsortiumIds = Array.isArray(item.consortium)
          ? item.consortium.map((c) => (typeof c === 'object' && c !== null ? c._id : c)).filter(Boolean)
          : item.consortium
            ? [typeof item.consortium === 'object' ? (item.consortium as { _id: string })._id : item.consortium]
            : [];
        if (itemConsortiumIds.length === 0) return true;
        return itemConsortiumIds.some((id) => effectiveConsortiumIds.includes(id as string));
      })
      .filter((item) => {
        // Search filter (title, description, assignedTo)
        const lower = search.trim().toLowerCase();
        if (!lower) return true;
        const assignedTo = isNamedObject(item.assignTo) ? item.assignTo.name : (item.assignTo as string);
        return (
          (item.title || '').toLowerCase().includes(lower) ||
          (item.description || '').toLowerCase().includes(lower) ||
          (assignedTo || '').toLowerCase().includes(lower)
        );
      });
  }, [actionItems, activeTab, effectiveConsortiumIds, search]);

  const handleAssignAction = () => {
    setShowAssignModal(true);
  };
  const handleCloseAssignModal = () => setShowAssignModal(false);
  const handleSubmitAssign = async (form: AssignActionFormData) => {
    try {
      if (!form.assignTo || form.assignTo.length === 0) {
        showToast.error('Please select at least one organization to assign the action item to');
        return;
      }
      if (!form.assignToUsers || form.assignToUsers.length === 0) {
        showToast.error('Please select at least one user to assign the action item to');
        return;
      }
      // Belt-and-braces alongside the date picker's own min -- a new
      // action item's implementation date can't be in the past (editing an
      // existing, possibly already-overdue one has no such restriction).
      if (form.date && form.date < new Date().toISOString().slice(0, 10)) {
        showToast.error('Implementation date cannot be in the past');
        return;
      }

      const payload: CreateActionItemRequest = {
        title: form.title,
        description: form.description,
        consortium: form.consortium,
        assignTo: form.assignToUsers[0],
        assignToModel: 'User',
        organization: form.assignTo,
        organizationUser: form.assignToUsers,
        // Prisma's DateTime column requires a full ISO-8601 datetime — a
        // bare date-only string from the <input type="date"> is rejected.
        implementationDate: form.date ? new Date(`${form.date}T00:00:00`).toISOString() : form.date,
        status: 'In Progress',
        createdBy: authStorage.getUserId() || '',
        ...(form.relatedRisks && form.relatedRisks.length > 0 && { relatedRisks: form.relatedRisks }),
      };

      const res = await actionItemsService.createActionItem(payload);
      if (res.success) {
        showToast.success('Action item created successfully');
        setShowAssignModal(false);
        fetchActionItems();
      } else {
        showToast.error(res.message || 'Failed to create action item');
      }
    } catch {
      showToast.error('An error occurred while creating the action item');
    }
  };

  const handleEdit = (item: ActionItem) => {
    // Org field
    let assignToValue = '';
    if (item.assignToModel === 'Organization') {
      assignToValue = getId(item.assignTo);
    } else if (item.organization && item.organization.length > 0) {
      assignToValue = getId(item.organization[0]);
    }

    // Resolve assigned users: prefer organizationUser array, fall back to primary assignTo
    const resolvedUsers: string[] = item.organizationUser && item.organizationUser.length > 0
      ? item.organizationUser.map(u => getId(u)).filter(Boolean)
      : item.assignToModel === 'User' ? [getId(item.assignTo)].filter(Boolean) : [];

    setEditingItem(item);
    setEditModalOpen(true);
    
    // Fetch users for the consortium of the item being edited
    const itemConsortiumId = Array.isArray(item.consortium)
      ? getId(item.consortium[0])
      : getId(item.consortium);
    
    if (itemConsortiumId) {
      fetchUsersByConsortium(itemConsortiumId, assignToValue);
    }
  };

  const handleSubmitEdit = async (form: EditActionFormData) => {
    if (!editingItem) return;
    try {
      if (!form.assignToUsers || form.assignToUsers.length === 0) {
        showToast.error('Please select at least one user to assign the action item to');
        return;
      }

      const normalizedDate = form.date ? new Date(`${form.date}T00:00:00`).toISOString() : undefined;
      const existingOrganizationId =
        editingItem.organization && editingItem.organization.length > 0
          ? getId(editingItem.organization[0])
          : '';
      const organizationId = form.assignTo || existingOrganizationId;

      const payload: UpdateActionItemRequest = {
        title: form.title,
        description: form.description,
        consortium: form.consortium,
        assignTo: form.assignToUsers[0],
        assignToModel: 'User',
        organizationUser: form.assignToUsers,
        implementationDate: normalizedDate,
        status: form.status,
      };

      if (organizationId && organizationId !== '[object Object]') {
        payload.organization = organizationId;
      }
      
      const res = await actionItemsService.updateActionItem(editingItem._id, payload);
      if (res.success) {
        showToast.success('Action item updated successfully');
        setEditModalOpen(false);
        setEditingItem(null);
        fetchActionItems();
      } else {
        showToast.error(res.error || res.message || 'Failed to update action item');
      }
    } catch (error) {
      showToast.error(error instanceof Error ? error.message : 'An error occurred while updating the action item');
    }
  };

  const userId = user?.id || null;
  const userRole = user?.role;
  const canAssignOrEdit = userRole === USER_ROLES.Super_user || userRole === USER_ROLES.Admin || userRole === USER_ROLES.Facilitator;

  const handleDelete = async () => {
    if (!itemToDelete || !itemToDelete._id) return;
    if (typeof itemToDelete.createdBy === 'object' && itemToDelete.createdBy !== null) {
      if ((itemToDelete.createdBy as { _id: string })._id !== userId) {
        showToast.error('You can only delete action items you created.');
        setConfirmDeleteOpen(false);
        setItemToDelete(null);
        return;
      }
    } else if (itemToDelete.createdBy !== userId) {
      showToast.error('You can only delete action items you created.');
      setConfirmDeleteOpen(false);
      setItemToDelete(null);
      return;
    }
    try {
      const res = await actionItemsService.deleteActionItem(itemToDelete._id);
      if (res.success) {
        showToast.success('Action item deleted successfully');
        fetchActionItems();
      } else {
        showToast.error(res.message || 'Failed to delete action item');
      }
    } catch {
      showToast.error('An error occurred while deleting the action item');
    }
    setConfirmDeleteOpen(false);
    setItemToDelete(null);
  };

  function isNamedObject(val: unknown): val is { name: string } {
    return typeof val === 'object' && val !== null && 'name' in val && typeof (val as { name: unknown }).name === 'string';
  }

  function getId(val: unknown): string {
    if (typeof val === 'object' && val !== null && '_id' in val && typeof (val as { _id: unknown })._id === 'string') {
      return (val as { _id: string })._id;
    }
    if (typeof val === 'object' && val !== null && 'id' in val && typeof (val as { id: unknown }).id === 'string') {
      return (val as { id: string }).id;
    }
    return String(val || '');
  }

  // Action items assigned to a whole org (organizationUser) list every
  // member of that org; items assigned to individuals instead carry a
  // single primary assignee (assignTo) plus zero or more additionalAssignees
  // (e.g. action items created from a meeting, which can name several
  // people at once) — fold all of these into one de-duplicated name list.
  function getAssignedToNames(item: ActionItem): string[] {
    if (item.organizationUser && item.organizationUser.length > 0) {
      return item.organizationUser.map(u => isNamedObject(u) ? u.name : String(u)).filter(Boolean);
    }
    const names: string[] = [];
    const primaryName = isNamedObject(item.assignTo) ? item.assignTo.name : (item.assignTo ? String(item.assignTo) : '');
    if (primaryName) names.push(primaryName);
    (item.additionalAssignees || []).forEach(a => {
      const name = isNamedObject(a) ? a.name : String(a);
      if (name && !names.includes(name)) names.push(name);
    });
    return names;
  }

  function formatDate(dateStr: string) {
    if (!dateStr) return '';
    const date = new Date(dateStr);
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  function isCreatedBy(item: ActionItem, userId: string | null) {
    if (!userId) return false;
    if (typeof item.createdBy === 'object' && item.createdBy !== null) {
      return (item.createdBy as { _id: string })._id === userId;
    }
    return item.createdBy === userId;
  }

  function isConsortium(val: unknown): val is { _id: string; name: string } {
    return typeof val === 'object' && val !== null && '_id' in val && 'name' in val;
  }

  // Helper function to calculate days remaining until implementation date
  const getDaysRemaining = (implementationDate: string): number => {
    if (!implementationDate) return 0;
    
    const today = new Date();
    const deadline = new Date(implementationDate);
    const diffTime = deadline.getTime() - today.getTime();
    return Math.ceil(diffTime / (1000 * 60 * 60 * 24));
  };

  // Helper function to get status with visual indicators
  const getStatusWithIndicators = (item: ActionItem) => {
    const daysRemaining = getDaysRemaining(item.implementationDate);
    
    // If item is complete, return the status as is
    if (item.status === 'Complete') {
      return { status: item.status, daysRemaining, isUrgent: false };
    }
    
    // If item is overdue (past implementation date)
    if (daysRemaining < 0) {
      return { status: 'At Risk', daysRemaining, isUrgent: true };
    }
    
    // If item is 2 days or less before deadline
    if (daysRemaining <= 2 && item.status === 'In Progress') {
      return { status: 'At Risk', daysRemaining, isUrgent: true };
    }
    
    return { status: item.status, daysRemaining, isUrgent: false };
  };

  return (
    <Layout>
      <div className="space-y-6 p-4 sm:p-8 md:p-12">
        <ActionItemsHeader
          search={search}
          onSearchChange={setSearch}
        />
        {!authLoading && canAssignOrEdit && (
          <div className="mb-4 flex justify-end">
            <Button variant="primary" size="md" onClick={handleAssignAction}>
              Assign Action
            </Button>
          </div>
        )}
        <ActionItemsTabs activeTab={activeTab} onTabChange={setActiveTab} />
        <div className="bg-white rounded-xl border border-gray-200">
          {!isFullyLoaded || loadingState.actionItems ? (
            <RotatingMessageLoader
              title="Loading Action Items"
              messages={[
                'Preparing your action dashboard…',
                'Loading assignments and owners…',
                'Reviewing due dates and status…',
                'Collecting consortium action items…',
                'Syncing organizations and users…',
                'Finalizing your task view…',
              ]}
            />
          ) : filteredItems.length === 0 ? (
            <div className="text-center py-8 text-gray-500">No action items found.</div>
          ) : (
            filteredItems.map((item, idx) => {
              const statusInfo = getStatusWithIndicators(item);
              // For the "In Progress" tab, we show both In Progress and At Risk items
              // The ActionItemCard will display the appropriate status styling
              return (
              <ActionItemCard
                key={item._id}
                title={item.title}
                status={statusInfo.status as 'In Progress' | 'At Risk' | 'Complete'}
                id={(idx + 1).toString()}
                actionItemId={item._id}
                daysRemaining={statusInfo.daysRemaining}
                assignedTo={getAssignedToNames(item).join(', ') || 'Unassigned'}
                consortium={Array.isArray(item.consortium)
                  ? item.consortium.map((c) => {
                      if (isNamedObject(c)) {
                        return c.name;
                      } else if (typeof c === 'object' && c !== null) {
                        return String(c);
                      } else {
                        return String(c);
                      }
                    }).join(', ')
                  : isNamedObject(item.consortium)
                    ? item.consortium.name
                    : String(item.consortium || '')}
                description={item.description}
                implementationDate={formatDate(item.implementationDate)}
                // UTC calendar day, the same date the Periodic Risk Sharing Report shows.
                createdDate={item.createdAt ? item.createdAt.slice(0, 10) : undefined}
                relatedRisk={(() => {
                  if (typeof item.relatedRisk === 'object' && item.relatedRisk !== null) {
                    // Check if it has a title property (which is the correct property for risks)
                    if ('title' in item.relatedRisk && typeof item.relatedRisk.title === 'string') {
                      return item.relatedRisk.title;
                    }
                    // Fallback to name if title doesn't exist
                    if ('name' in item.relatedRisk && typeof item.relatedRisk.name === 'string') {
                      return item.relatedRisk.name;
                    }
                    // If neither exists, convert to string
                    return String(item.relatedRisk);
                  }
                  return String(item.relatedRisk || '');
                })()}
                relatedRisks={item.relatedRisks}
                commentCount={item.comments?.length ?? 0}
                onEdit={!authLoading && canAssignOrEdit ? () => handleEdit(item) : undefined}
                onDelete={!authLoading && isCreatedBy(item, userId) ? () => { setItemToDelete(item); setConfirmDeleteOpen(true); } : undefined}
                isTarget={targetActionItemId === item._id}
                openComments={targetActionItemId === item._id && targetOpenComments}
                targetCommentId={targetActionItemId === item._id ? targetCommentId : null}
                targetReplyId={targetActionItemId === item._id ? targetReplyId : null}
              />
              );
            })
          )}
        </div>
        <AssignActionModal
          isOpen={showAssignModal}
          onClose={handleCloseAssignModal}
          onSubmit={handleSubmitAssign}
          consortiumOptions={consortiumOptions}
          orgOptions={orgOptions}
          rawConsortia={rawConsortia}
          userOptions={userOptions}
          onFilterChange={handleAssignFilterChange}
        />
        <EditActionModal
          isOpen={editModalOpen}
          onClose={() => { setEditModalOpen(false); setEditingItem(null); }}
          onSubmit={handleSubmitEdit}
          initialData={editingItem ? {
            title: editingItem.title,
            description: editingItem.description,
            consortium: Array.isArray(editingItem.consortium)
              ? getId(editingItem.consortium[0])
              : getId(editingItem.consortium),
            assignTo: (() => {
              if (editingItem.assignToModel === 'Organization') {
                return getId(editingItem.assignTo);
              } else if (editingItem.organization && editingItem.organization.length > 0) {
                return getId(editingItem.organization[0]);
              }
              return '';
            })(),
            assignToUsers: (editingItem.organizationUser && editingItem.organizationUser.length > 0)
              ? editingItem.organizationUser.map(u => getId(u)).filter(Boolean)
              : editingItem.assignToModel === 'User' ? [getId(editingItem.assignTo)].filter(Boolean) : [],
            date: formatDate(editingItem.implementationDate),
            status: editingItem.status,
          } : {
            title: '', description: '', consortium: '', assignTo: '', assignToUsers: [], date: '', status: 'In Progress'
          }}
          consortiumOptions={consortiumOptions}
          orgOptions={orgOptions}
          userOptions={userOptions}
          statusOptions={statusOptions}
          onFilterChange={handleEditFilterChange}
        />
        <Modal isOpen={confirmDeleteOpen} onClose={() => { setConfirmDeleteOpen(false); setItemToDelete(null); }} title="Confirm Delete">
          <div className="py-4 text-black">Are you sure you want to delete this action item?</div>
          <div className="flex justify-end gap-2 mt-4">
            <button className="bg-white border border-gray-300 text-gray-700 font-medium px-6 py-2 rounded-lg hover:bg-gray-100 focus:ring-0 text-sm cursor-pointer" onClick={() => { setConfirmDeleteOpen(false); setItemToDelete(null); }}>Cancel</button>
            <button className="bg-red-600 text-white font-medium px-6 py-2 rounded-lg hover:bg-red-700 focus:ring-0 text-sm cursor-pointer" onClick={handleDelete}>Delete</button>
          </div>
        </Modal>
      </div>
    </Layout>
  );
}

export default function ActionItemsPage() {
  return (
    <Suspense fallback={<div>Loading...</div>}>
      <ActionItemsContent />
    </Suspense>
  );
} 