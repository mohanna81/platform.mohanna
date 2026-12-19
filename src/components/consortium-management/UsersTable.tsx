import React, { useState, useEffect, useCallback } from 'react';
import { userService, User } from '@/lib/api';
import { showToast } from '@/lib/utils/toast';
import Loader from '@/components/common/Loader';
import Pagination from '@/components/common/Pagination';
import PageSizeSelector from '@/components/common/PageSizeSelector';
import { useAuth } from '@/lib/auth/AuthContext';
import { canViewUser, normalizeRole } from '@/lib/utils/roleHierarchy';
import EditUserModal from './EditUserModal';
import AdminSetPasswordModal from './AdminSetPasswordModal';
import ConfirmationModal from '@/components/common/ConfirmationModal';
import { fetchConsortiaByRole } from '@/lib/api/services/consortia';
import { fetchOrganizationsByRole, Organization, organizationsService } from '@/lib/api/services/organizations';
import { Consortium } from '@/lib/api/services/consortia';

interface UsersTableProps {
  refreshKey: number;
}

const UsersTable: React.FC<UsersTableProps> = ({ refreshKey }) => {
  const { user: currentUser } = useAuth();
  const [users, setUsers] = useState<User[]>([]);
  const [filteredUsers, setFilteredUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [userToDelete, setUserToDelete] = useState<User | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [passwordUser, setPasswordUser] = useState<User | null>(null);
  const [roleOptions, setRoleOptions] = useState<{ value: string; label: string }[]>([]);
  const [organizationOptions, setOrganizationOptions] = useState<{ value: string; label: string }[]>([]);
  const [consortiumOptions, setConsortiumOptions] = useState<{ value: string; label: string }[]>([]);
  // Organization names by id for the Organization column and search --
  // GET /users returns each user's organizations as ids only. Uses the
  // full organization list (not the role-scoped options above) so a
  // visible user's organization always has a name.
  const [orgNameById, setOrgNameById] = useState<Map<string, string>>(new Map());

  // Check if user is Admin or Super User
  const canDelete = currentUser && (currentUser.role === 'Admin' || currentUser.role === 'Super_user');
  const canEditUsers = currentUser ? ['Admin', 'Super_user'].includes(normalizeRole(currentUser.role)) : false;
  const isOrgUser = currentUser ? normalizeRole(currentUser.role) === 'Organization User' : false;

  const fetchDropdownData = useCallback(async () => {
    if (!currentUser) return;
    
    try {
      // Set role options
      setRoleOptions([
        { value: 'Super_user', label: 'Super User' },
        { value: 'Admin', label: 'Admin' },
        { value: 'Facilitator', label: 'Facilitator' },
        { value: 'Organization User', label: 'Organization User' },
      ]);

      // Fetch consortia
      const consortia: Consortium[] = await fetchConsortiaByRole(currentUser);
      setConsortiumOptions(
        consortia.map((c: Consortium) => ({
          value: c.id || c._id,
          label: c.name,
        }))
      );

      // Organization names for the table (all organizations)
      organizationsService.getOrganizations().then((res) => {
        if (res.success && Array.isArray(res.data?.data)) {
          setOrgNameById(new Map(res.data.data.map((o: Organization) => [String(o.id || o._id), o.name])));
        }
      }).catch(() => { /* the column falls back to a dash */ });

      // Fetch organizations
      const organizations = await fetchOrganizationsByRole(currentUser);
      setOrganizationOptions(
        organizations.map((o: Organization) => ({
          value: o.id || o._id,
          label: o.name,
        }))
      );
    } catch (error) {
      console.error('Error fetching dropdown data:', error);
    }
  }, [currentUser]);

  useEffect(() => {
    fetchUsers();
    fetchDropdownData();
    setCurrentPage(1); // Reset to first page when refreshing
  }, [refreshKey, fetchDropdownData]);

  // Filter users based on role hierarchy and consortium access
  useEffect(() => {
    if (!currentUser || !users.length) {
      setFilteredUsers([]);
      return;
    }


    const filtered = users.filter(user => {
      // Don't show the current user in the table
      if (user._id === currentUser.id || user.id === currentUser.id) {
        return false;
      }

      const currentUserRole = normalizeRole(currentUser.role);
      const targetUserRole = normalizeRole(user.role);
      const canView = canViewUser(currentUserRole, targetUserRole);
      
      if (!canView) {
        return false;
      }

      // For facilitators and organization users, filter by consortium access
      if (currentUserRole === 'Facilitator' || currentUserRole === 'Organization User') {
        const availableConsortiumIds = consortiumOptions.map(c => c.value);
        const userConsortiumIds = user.consortia || [];
        const hasSharedConsortium = userConsortiumIds.some(consortiumId =>
          availableConsortiumIds.includes(consortiumId)
        );
        return hasSharedConsortium;
      }

      return true;
    });
    setFilteredUsers(filtered);
  }, [users, currentUser, consortiumOptions]);

  const fetchUsers = async () => {
    try {
      setLoading(true);
      setError(null);
      
      const response = await userService.getUsers();
      
      if (response.success && response.data) {
        setUsers(response.data);
      } else {
        setError(response.error || 'Failed to fetch users');
        showToast.error(response.error || 'Failed to fetch users');
      }
    } catch (error) {
      console.error('Error fetching users:', error);
      setError('An unexpected error occurred while fetching users');
      showToast.error('An unexpected error occurred while fetching users');
    } finally {
      setLoading(false);
    }
  };

  const handleEditUser = (user: User) => {
    if (!canEditUsers) return;
    setEditingUser(user);
    setEditModalOpen(true);
  };

  const handleUpdateUser = async (data: { name: string; email: string; role: string; organizations: string[]; consortia: string[]; roleAssignments?: { role: string; consortia: string[] }[] }) => {
    if (!editingUser) return;

    try {
      const response = await userService.updateUser(editingUser._id, {
        name: data.name,
        email: data.email,
        role: data.role,
        organizations: data.organizations,
        consortia: data.consortia,
        roleAssignments: data.roleAssignments,
      });

      if (response.success) {
        showToast.success('User updated successfully');
        setEditModalOpen(false);
        setEditingUser(null);
        fetchUsers(); // Refresh the users list
      } else {
        showToast.error(response.error || 'Failed to update user');
      }
    } catch (error) {
      console.error('Error updating user:', error);
      showToast.error('An unexpected error occurred while updating user');
    }
  };

  const handleDeleteClick = (user: User) => {
    setUserToDelete(user);
    setDeleteModalOpen(true);
  };

  const handleDeleteConfirm = async () => {
    if (!userToDelete) return;

    setIsDeleting(true);
    try {
      const response = await userService.deleteUser(userToDelete._id);
      
      if (response.success) {
        showToast.success('User deleted successfully');
        setDeleteModalOpen(false);
        setUserToDelete(null);
        fetchUsers(); // Refresh the users list
      } else {
        showToast.error(response.error || 'Failed to delete user');
      }
    } catch (error) {
      console.error('Error deleting user:', error);
      showToast.error('An unexpected error occurred while deleting user');
    } finally {
      setIsDeleting(false);
    }
  };

  const getRoleDisplayName = (role: string) => {
    const normalizedRole = normalizeRole(role);
    switch (normalizedRole) {
      case 'Super_user':
        return 'Super User';
      case 'Admin':
        return 'Admin';
      case 'Facilitator':
        return 'Facilitator';
      case 'Organization User':
        return 'Organization User';
      default:
        return role;
    }
  };

  const getStatusBadge = (status: string) => {
    const baseClasses = 'px-2 py-1 rounded-full text-xs font-medium';
    
    switch (status.toLowerCase()) {
      case 'active':
        return `${baseClasses} bg-green-100 text-green-800`;
      case 'inactive':
        return `${baseClasses} bg-red-100 text-red-800`;
      case 'pending':
        return `${baseClasses} bg-yellow-100 text-yellow-800`;
      default:
        return `${baseClasses} bg-gray-100 text-gray-800`;
    }
  };

  // Search (name/email) + role filter, applied on top of the role-hierarchy
  // visibility filter above -- matches the search box every other
  // Consortium Management tab (Organizations, Active/Closed Consortia)
  // already has, which this one was missing entirely.
  const orgNamesOf = (u: User): string[] =>
    (u.organizations || [])
      .map((o) => orgNameById.get(String(typeof o === 'object' && o !== null ? (o as { id?: string; _id?: string }).id || (o as { _id?: string })._id : o)) || '')
      .filter(Boolean);

  const searchedUsers = filteredUsers.filter(u => {
    if (roleFilter && normalizeRole(u.role) !== roleFilter) return false;
    const term = search.trim().toLowerCase();
    if (!term) return true;
    return u.name?.toLowerCase().includes(term)
      || u.email?.toLowerCase().includes(term)
      || orgNamesOf(u).some(n => n.toLowerCase().includes(term));
  });

  // Calculate pagination
  const totalPages = Math.ceil(searchedUsers.length / itemsPerPage);
  const startIndex = (currentPage - 1) * itemsPerPage;
  const endIndex = startIndex + itemsPerPage;
  const currentUsers = searchedUsers.slice(startIndex, endIndex);

  const handlePageChange = (page: number) => {
    setCurrentPage(page);
  };

  const handlePageSizeChange = (size: number) => {
    setItemsPerPage(size);
    setCurrentPage(1); // Reset to first page when changing page size
  };

  if (loading) {
    return (
      <div className="py-12">
        <Loader size="lg" variant="default" />
        <p className="text-center text-gray-500 mt-4">Loading users...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="text-center py-8">
        <p className="text-red-600 mb-4">{error}</p>
        <button
          onClick={fetchUsers}
          className="px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 transition-colors"
        >
          Try Again
        </button>
      </div>
    );
  }

  if (filteredUsers.length === 0) {
    const getMessage = () => {
      if (users.length === 0) {
        return 'No users found';
      }
      if (currentUser && normalizeRole(currentUser.role) === 'Facilitator') {
        return 'No users found in your consortia';
      }
      return 'No users available for your role level';
    };

    return (
      <div className="text-center py-8">
        <p className="text-gray-500 mb-4">
          {getMessage()}
        </p>
        <button
          onClick={fetchUsers}
          className="px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 transition-colors"
        >
          Refresh
        </button>
      </div>
    );
  }

  return (
    <>
      <div className="bg-white rounded-lg shadow overflow-hidden">
        <div className="flex flex-col sm:flex-row gap-3 p-4 border-b border-gray-200">
          <input
            type="text"
            placeholder="Search users by name, email or organization..."
            autoComplete="off"
            value={search}
            onChange={e => { setSearch(e.target.value); setCurrentPage(1); }}
            className="w-full sm:w-72 border border-gray-300 rounded-lg px-3 py-2 text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-[#2a9d8f]/40"
          />
          {!isOrgUser && (
            <select
              value={roleFilter}
              onChange={e => { setRoleFilter(e.target.value); setCurrentPage(1); }}
              className="w-full sm:w-56 border border-gray-300 rounded-lg px-3 py-2 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#2a9d8f]/40"
            >
              <option value="">All Roles</option>
              {roleOptions.map(opt => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </select>
          )}
        </div>
        {searchedUsers.length === 0 ? (
          <div className="text-center py-8">
            <p className="text-gray-500 mb-4">No users match your search or filter.</p>
            <button
              onClick={() => { setSearch(''); setRoleFilter(''); }}
              className="px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 transition-colors"
            >
              Clear Filters
            </button>
          </div>
        ) : (
        <>
        {/* Summary section */}
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Name
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Email
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Organization
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Role
                </th>
                {!isOrgUser && (
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    Status
                  </th>
                )}
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Created
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-200">
              {currentUsers.map((user) => (
                <tr key={user._id} className="hover:bg-gray-50">
                  <td className="px-6 py-4 whitespace-nowrap">
                    <div className="flex items-center">
                      <div className="flex-shrink-0 h-10 w-10">
                        <div className="h-10 w-10 rounded-full bg-blue-100 flex items-center justify-center">
                          <span className="text-sm font-medium text-blue-600">
                            {user.name.charAt(0).toUpperCase()}
                          </span>
                        </div>
                      </div>
                      <div className="ml-4">
                        <div className="text-sm font-medium text-gray-900">
                          {user.name}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    <div className="text-sm text-gray-900">{user.email}</div>
                  </td>
                  <td className="px-6 py-4">
                    <div className="text-sm text-gray-900 max-w-[16rem]">{orgNamesOf(user).join(', ') || '—'}</div>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    <div className="text-sm text-gray-900 flex items-center gap-1.5">
                      {getRoleDisplayName(user.role)}
                      {user.roleAssignments && user.roleAssignments.length > 1 && (
                        <span
                          className="inline-flex items-center px-1.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#2a9d8f]/10 text-[#2a9d8f] border border-[#2a9d8f]/20"
                          title={user.roleAssignments.map(a => getRoleDisplayName(a.role)).join(', ')}
                        >
                          +{user.roleAssignments.length - 1}
                        </span>
                      )}
                    </div>
                  </td>
                  {!isOrgUser && (
                    <td className="px-6 py-4 whitespace-nowrap">
                      <span className={getStatusBadge(user.status)}>
                        {user.status}
                      </span>
                    </td>
                  )}
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                    {new Date(user.createdAt).toLocaleDateString()}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-right">
                    <div className="flex items-center gap-3 justify-end">
                      {canEditUsers && (
                        <button
                          className="flex items-center gap-1 text-gray-700 hover:text-black text-sm font-medium cursor-pointer"
                          onClick={() => handleEditUser(user)}
                        >
                          <svg width="16" height="16" fill="none" viewBox="0 0 24 24">
                            <path stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" d="M12 20h9"/>
                            <path stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" d="M16.5 3.5a2.121 2.121 0 1 1 3 3L7 19.5 3 21l1.5-4L16.5 3.5Z"/>
                          </svg>
                          Edit
                        </button>
                      )}
                      {canEditUsers && (normalizeRole(user.role) !== 'Super_user' || normalizeRole(currentUser?.role || '') === 'Super_user') && (
                        <button
                          className="flex items-center gap-1 text-gray-700 hover:text-black text-sm font-medium cursor-pointer"
                          onClick={() => setPasswordUser(user)}
                          title="Set a new password and email it to this user"
                        >
                          <svg width="16" height="16" fill="none" viewBox="0 0 24 24">
                            <rect x="4" y="11" width="16" height="10" rx="2" stroke="currentColor" strokeWidth="2"/>
                            <path stroke="currentColor" strokeWidth="2" strokeLinecap="round" d="M8 11V7a4 4 0 0 1 8 0v4"/>
                          </svg>
                          Change Password
                        </button>
                      )}
                      {canDelete && (
                        <button
                          className="flex items-center gap-1 text-red-600 hover:text-red-800 text-sm font-medium cursor-pointer"
                          onClick={() => handleDeleteClick(user)}
                        >
                          <svg width="16" height="16" fill="none" viewBox="0 0 24 24">
                            <path stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2m3 0v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6h14z"/>
                            <path stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" d="M10 11v6M14 11v6"/>
                          </svg>
                          Delete
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        
        {/* Pagination */}
        {searchedUsers.length > 0 && (
          <div className="px-6 py-4 border-t border-gray-200">
            <div className="flex items-center justify-between">
              <PageSizeSelector
                currentSize={itemsPerPage}
                onSizeChange={handlePageSizeChange}
              />
              <Pagination
                currentPage={currentPage}
                totalPages={totalPages}
                totalItems={searchedUsers.length}
                itemsPerPage={itemsPerPage}
                onPageChange={handlePageChange}
              />
            </div>
          </div>
        )}
        </>
        )}
      </div>

      {/* Edit User Modal */}
      <EditUserModal
        isOpen={editModalOpen}
        onClose={() => {
          setEditModalOpen(false);
          setEditingUser(null);
        }}
        onSubmit={handleUpdateUser}
        user={editingUser}
        roleOptions={roleOptions}
        organizationOptions={organizationOptions}
        consortiumOptions={consortiumOptions}
      />

      {/* Admin: change a user's password (emailed to them immediately) */}
      <AdminSetPasswordModal
        isOpen={!!passwordUser}
        onClose={() => setPasswordUser(null)}
        user={passwordUser}
      />

      {/* Delete Confirmation Modal */}
      <ConfirmationModal
        isOpen={deleteModalOpen}
        onClose={() => {
          setDeleteModalOpen(false);
          setUserToDelete(null);
        }}
        onConfirm={handleDeleteConfirm}
        title="Delete User"
        message={`Are you sure you want to delete "${userToDelete?.name}"? This action cannot be undone and will remove all associated data.`}
        confirmText="Delete"
        cancelText="Cancel"
        loading={isDeleting}
      />
    </>
  );
};

export default UsersTable; 