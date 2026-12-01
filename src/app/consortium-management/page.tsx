"use client";
import ConsortiumManagementHeader from '@/components/consortium-management/ConsortiumManagementHeader';

import AddOrganizationModal from '@/components/consortium-management/AddOrganizationModal';
import React, { useState, useMemo, useEffect, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import ConsortiumTabs, { ConsortiumTab } from '@/components/consortium-management/ConsortiumTabs';
import AddOrganizationToConsortium from '@/components/consortium-management/AddOrganizationToConsortium';
import OrganizationList from '@/components/consortium-management/OrganizationList';
import ActiveConsortiaTable from '@/components/consortium-management/ActiveConsortiumsTable';
import ClosedConsortiaTable from '@/components/consortium-management/ClosedConsortiumsTable';
import AddConsortiumModal from '@/components/consortium-management/AddConsortiumModal';
import EditOrganizationModal from '@/components/consortium-management/EditOrganizationModal';
import AddUserModal from '@/components/consortium-management/AddUserModal';
import UsersTable from '@/components/consortium-management/UsersTable';
import Layout from '@/components/common/Layout';
import { consortiaService, CreateConsortiumRequest, userService, CreateUserRequest, organizationsService, Organization } from '@/lib/api';
import { showToast } from '@/lib/utils/toast';
import { useAuth } from '@/lib/auth/AuthContext';
import { fetchConsortiaByRole } from '@/lib/api/services/consortia';
import { fetchOrganizationsByRole } from '@/lib/api/services/organizations';

function ConsortiumManagementContent() {
  const { user } = useAuth();
  const searchParams = useSearchParams();
  
  const [showAddOrgModal, setShowAddOrgModal] = useState(false);
  const [activeTab, setActiveTab] = useState<ConsortiumTab>(() => {
    const tabParam = searchParams.get('tab');
    if (tabParam === 'Users' || tabParam === 'Organizations' || tabParam === 'Active Consortia' || tabParam === 'Closed Consortia') {
      return tabParam as ConsortiumTab;
    }
    return 'Active Consortia';
  });
  const [showAddConsortiumModal, setShowAddConsortiumModal] = useState(false);
  const [showEditOrgModal, setShowEditOrgModal] = useState(false);
  const [selectedOrganization, setSelectedOrganization] = useState<Organization | null>(null);
  const [selectedOrgConsortiaIds, setSelectedOrgConsortiaIds] = useState<string[]>([]);
  const [showAddUserModal, setShowAddUserModal] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [consortiumOptions, setConsortiumOptions] = useState<{ value: string; label: string }[]>([]);
  const [organizationOptions, setOrganizationOptions] = useState<{ value: string; label: string }[]>([]);
  const [rawConsortia, setRawConsortia] = useState<import('@/lib/api/services/consortia').Consortium[]>([]);

  useEffect(() => {
    async function fetchData() {
      try {
        // Fetch organizations first
        if (user) {
          const organizations = await fetchOrganizationsByRole(user);
          const orgOptions = organizations.map((organization: { id?: string; _id?: string; name: string }) => ({
            value: organization.id || organization._id || '',
            label: organization.name,
          }));
          setOrganizationOptions(orgOptions);
        }

        // Fetch consortia based on user role
        if (user) {
          const consortia = await fetchConsortiaByRole(user);
          setRawConsortia(consortia);
          setConsortiumOptions(
            consortia.map((consortium: { id?: string; _id?: string; name: string }) => ({
              value: consortium.id || consortium._id || '',
              label: consortium.name,
            }))
          );
        }
      } catch (error) {
        console.error('Error fetching data:', error);
      }
    }
    fetchData();
  }, [refreshKey, user]);

  // Get role options based on current user's role
  const roleOptions = useMemo(() => {
    if (!user) return [];

    const allRoles = [
      { value: 'Super_user', label: 'Super User' },
      { value: 'Admin', label: 'Admin' },
      { value: 'Facilitator', label: 'Facilitator' },
      { value: 'Organization User', label: 'Organization User' },
    ];

    switch (user.role) {
      case 'Super_user':
        // Super user can add all roles
        return allRoles;
      case 'Admin':
        // Admin can add all roles except Super_user
        return allRoles.filter(role => role.value !== 'Super_user');
      case 'Facilitator':
        // Facilitator can only add organization user
        return allRoles.filter(role => role.value === 'Organization User');
      case 'Organization User':
        // Organization user cannot add any users
        return [];
      default:
        return [];
    }
  }, [user]);

  // Check if current user can add users
  // Only Super_user and Admin can add users (Facilitator now has same view as Organization User)
  const canAddUser = useMemo(() => {
    if (!user) return false;
    const canAdd = user.role === 'Super_user' || user.role === 'Admin';
    return canAdd;
  }, [user]);

  // Check if current user can add consortia
  const canAddConsortium = useMemo(() => {
    if (!user) return false;
    const canAdd = user.role === 'Super_user' || user.role === 'Admin';
    return canAdd;
  }, [user]);

  // Check if current user can add organizations
  const canAddOrganization = useMemo(() => {
    if (!user) return false;
    const canAdd = user.role === 'Super_user' || user.role === 'Admin';
    return canAdd;
  }, [user]);

  const handleOpenAddOrg = () => setShowAddOrgModal(true);
  const handleCloseAddOrg = () => setShowAddOrgModal(false);
  const handleOpenAddConsortium = () => setShowAddConsortiumModal(true);
  const handleCloseAddConsortium = () => setShowAddConsortiumModal(false);
  const handleOpenEditOrg = async (organization: Organization) => {
    const response = await organizationsService.getOrganizationById(organization._id || organization.id);
    if (response.success && response.data) {
      const org = response.data.data;
      const orgId = org._id || org.id;
      // Compute all consortia this org belongs to by checking from the consortium side
      const linkedIds = rawConsortia
        .filter(c => c.organizations?.some(o =>
          typeof o === 'string' ? o === orgId : (o._id || o.id) === orgId
        ))
        .map(c => c._id || c.id || '')
        .filter(Boolean);
      setSelectedOrganization(org);
      setSelectedOrgConsortiaIds(linkedIds);
      setShowEditOrgModal(true);
    } else {
      showToast.error('Failed to fetch organization data');
    }
  };
  const handleCloseEditOrg = () => {
    setShowEditOrgModal(false);
    setSelectedOrganization(null);
    setSelectedOrgConsortiaIds([]);
  };
  const handleCreateOrg = async (data: { name: string; description: string; contact_email: string; organization_type: string; consortiumIds: string[] }) => {
    try {
      // Validate required fields
      if (!data.name.trim()) {
        showToast.error('Organization name is required');
        return;
      }
      if (!data.contact_email.trim()) {
        showToast.error('Organization email is required');
        return;
      }
      if (!data.organization_type.trim()) {
        showToast.error('Organization type is required');
        return;
      }
      if (!data.consortiumIds || data.consortiumIds.length === 0) {
        showToast.error('At least one consortium is required');
        return;
      }

      // Create organization with the first consortium as the primary one
      const organizationData = {
        name: data.name.trim(),
        description: data.description.trim() || undefined,
        contact_email: data.contact_email.trim(),
        organization_type: data.organization_type.trim(),
        consortiumId: data.consortiumIds[0], // Use first consortium as primary
      };
      
      const response = await organizationsService.createOrganization(organizationData);
      if (response.success) {
        // After creating the organization, add it to all selected consortia
        const createdOrganization = response.data?.data;
        if (createdOrganization) {
          let successCount = 0;
          let failureCount = 0;
          
          // Add to all selected consortia
          for (const consortiumId of data.consortiumIds) {
            try {
              const addToConsortiumResponse = await consortiaService.addOrganizationToConsortium({
                organizationId: createdOrganization._id || createdOrganization.id,
                consortiumId: consortiumId,
              });
              
              if (addToConsortiumResponse.success) {
                successCount++;
              } else {
                failureCount++;
                console.error(`Failed to add organization to consortium ${consortiumId}:`, addToConsortiumResponse.error);
              }
            } catch (error) {
              failureCount++;
              console.error(`Error adding organization to consortium ${consortiumId}:`, error);
            }
          }
          
          if (failureCount === 0) {
            showToast.success(`Organization created and added to ${successCount} consortium(s) successfully!`);
          } else if (successCount > 0) {
            showToast.success(`Organization created successfully! Added to ${successCount} consortium(s), failed to add to ${failureCount} consortium(s)`);
          } else {
            showToast.success('Organization created successfully, but failed to add to any consortium');
          }
        } else {
          showToast.success('Organization created successfully, but failed to add to consortium - organization data not found');
        }
        setShowAddOrgModal(false);
        setRefreshKey(prev => prev + 1);
      } else {
        showToast.error(response.error || 'Failed to create organization');
      }
    } catch (error) {
      console.error('Error creating organization:', error);
      showToast.error('An unexpected error occurred while creating the organization');
    }
  };
  const handleCreateConsortium = async (data: { name: string; startDate: string; endDate: string; description: string }) => {
    try {
      // Validate required fields
      if (!data.name.trim()) {
        showToast.error('Consortium name is required');
        return;
      }

      if (!data.startDate || !data.endDate) {
        showToast.error('Start date and end date are required');
        return;
      }

      // Validate date range
      if (new Date(data.startDate) >= new Date(data.endDate)) {
        showToast.error('End date must be after start date');
        return;
      }

      const consortiumData: CreateConsortiumRequest = {
        name: data.name.trim(),
        description: data.description.trim() || undefined,
        start_date: data.startDate,
        end_date: data.endDate,
        status: 'Active',
      };

      const response = await consortiaService.createConsortium(consortiumData);
      
      if (response.success) {
        showToast.success('Consortium created successfully!');
        setShowAddConsortiumModal(false);
        // Refresh the consortia list
        setRefreshKey(prev => prev + 1);
      } else {
        showToast.error(response.error || 'Failed to create consortium');
      }
    } catch (error) {
      console.error('Error creating consortium:', error);
      showToast.error('An unexpected error occurred while creating the consortium');
    }
  };
  const handleOpenAddUser = () => {
    if (!canAddUser) {
      showToast.error('You do not have permission to add users');
      return;
    }
    setShowAddUserModal(true);
  };
  const handleCloseAddUser = () => setShowAddUserModal(false);
  const handleEditOrgSubmit = async (data: { name: string; description: string; contact_email: string; organization_type: string; consortiumIds: string[] }) => {
    if (!selectedOrganization) {
      showToast.error('No organization selected for editing');
      return;
    }
    try {
      // Validate required fields
      if (!data.name.trim()) {
        showToast.error('Organization name is required');
        return;
      }
      if (!data.contact_email.trim()) {
        showToast.error('Organization email is required');
        return;
      }
      if (!data.organization_type.trim()) {
        showToast.error('Organization type is required');
        return;
      }
      if (!data.consortiumIds || data.consortiumIds.length === 0) {
        showToast.error('At least one consortium is required');
        return;
      }

      // Update organization with the first consortium as the primary one
      const organizationData = {
        name: data.name.trim(),
        description: data.description.trim() || undefined,
        contact_email: data.contact_email.trim(),
        organization_type: data.organization_type.trim(),
        consortiumId: data.consortiumIds[0], // Use first consortium as primary
      };
      
      const response = await organizationsService.updateOrganization(
        selectedOrganization._id || selectedOrganization.id,
        organizationData
      );
      if (response.success) {
        const orgId = selectedOrganization._id || selectedOrganization.id;
        const existingConsortiaIds = new Set(selectedOrgConsortiaIds);
        const newConsortiaIds = new Set(data.consortiumIds);

        // Consortia to add (selected now but not before)
        const toAdd = data.consortiumIds.filter(id => !existingConsortiaIds.has(id));
        // Consortia to remove (were linked before but deselected now)
        const toRemove = selectedOrgConsortiaIds.filter(id => !newConsortiaIds.has(id));

        const errors: string[] = [];

        for (const consortiumId of toAdd) {
          try {
            const res = await consortiaService.addOrganizationToConsortium({ organizationId: orgId, consortiumId });
            if (!res.success) errors.push(`Failed to add to consortium`);
          } catch {
            errors.push('Failed to add to consortium');
          }
        }

        for (const consortiumId of toRemove) {
          try {
            const res = await consortiaService.removeOrganizationFromConsortium({ organizationId: orgId, consortiumId });
            if (!res.success) errors.push(`Failed to remove from consortium`);
          } catch {
            errors.push('Failed to remove from consortium');
          }
        }

        if (errors.length === 0) {
          showToast.success('Organization updated successfully!');
        } else {
          showToast.success('Organization updated with some errors.');
          errors.forEach(e => showToast.error(e));
        }
        handleCloseEditOrg();
        setRefreshKey(prev => prev + 1);
      } else {
        showToast.error(response.error || 'Failed to update organization');
      }
    } catch (error) {
      console.error('Error updating organization:', error);
      showToast.error('An unexpected error occurred while updating the organization');
    }
  };
  const handleAddUserSubmit = async (data: { name: string; email: string; password: string; role: string; organizations: string[]; consortia: string[]; roleAssignments?: { role: string; consortia: string[] }[] }) => {
    try {
      // Validate password
      if (!data.password.trim()) {
        showToast.error('Password is required');
        return;
      }
      
      // Validate that at least one organization is selected
      if (!data.organizations || data.organizations.length === 0) {
        showToast.error('At least one organization is required');
        return;
      }

      // Consortia is now role-scoped (only Facilitator role blocks carry
      // one) rather than required for every user -- an Organization User/
      // Admin/Super_user legitimately has none.

      // Map AddUserModal data to CreateUserRequest
      const userData: CreateUserRequest = {
        name: data.name,
        email: data.email,
        password: data.password,
        role: data.role,
        organizations: data.organizations,
        consortia: data.consortia,
        roleAssignments: data.roleAssignments,
      };
      const response = await userService.createUser(userData);
      if (response.success) {
        showToast.success('User created successfully!');
        setShowAddUserModal(false);
        setRefreshKey(prev => prev + 1); // Optionally refresh user/org list
      } else {
        showToast.error(response.error || 'Failed to create user');
      }
    } catch (error) {
      console.error('Error creating user:', error);
      showToast.error('An unexpected error occurred while creating the user');
    }
  };

  return (
    <Layout>
    <div className="p-4 sm:p-8 md:p-12">
      <ConsortiumManagementHeader onNewConsortium={handleOpenAddConsortium} onNewOrganization={handleOpenAddOrg} onNewUser={handleOpenAddUser} canAddUser={canAddUser} canAddConsortium={canAddConsortium} canAddOrganization={canAddOrganization} />
      <ConsortiumTabs activeTab={activeTab} onTabChange={setActiveTab} />
      {activeTab === 'Active Consortia' && <ActiveConsortiaTable key={refreshKey} refreshKey={refreshKey} />}
      {activeTab === 'Closed Consortia' && <ClosedConsortiaTable key={refreshKey} refreshKey={refreshKey} />}
      {activeTab === 'Organizations' && (
        <>
          <AddOrganizationToConsortium 
            refreshKey={refreshKey} 
            onSuccess={() => setRefreshKey(prev => prev + 1)} 
          />
          <OrganizationList onEdit={handleOpenEditOrg} refreshKey={refreshKey} />
        </>
      )}
      {activeTab === 'Users' && <UsersTable key={refreshKey} refreshKey={refreshKey} />}
      <AddOrganizationModal 
        isOpen={showAddOrgModal} 
        onClose={handleCloseAddOrg} 
        onSubmit={handleCreateOrg} 
        consortiumOptions={consortiumOptions}
      />
      <AddConsortiumModal isOpen={showAddConsortiumModal} onClose={handleCloseAddConsortium} onSubmit={handleCreateConsortium} />
      <EditOrganizationModal
        isOpen={showEditOrgModal}
        onClose={handleCloseEditOrg}
        onSubmit={handleEditOrgSubmit}
        initialData={selectedOrganization ? {
          name: selectedOrganization.name,
          contact_email: selectedOrganization.contactEmail || '',
          organization_type: selectedOrganization.organizationType || '',
          description: selectedOrganization.description || '',
          consortiumIds: selectedOrgConsortiaIds,
        } : {
          name: '',
          contact_email: '',
          organization_type: '',
          description: '',
          consortiumIds: [],
        }}
        consortiumOptions={consortiumOptions}
      />
      <AddUserModal
        isOpen={showAddUserModal}
        onClose={handleCloseAddUser}
        onSubmit={handleAddUserSubmit}
        roleOptions={roleOptions}
        organizationOptions={organizationOptions}
        consortiumOptions={consortiumOptions}
        consortiaData={rawConsortia}
      />
    </div>
    </Layout>
  );
}

export default function ConsortiumManagementPage() {
  return (
    <Suspense fallback={<div>Loading...</div>}>
      <ConsortiumManagementContent />
    </Suspense>
  );
} 