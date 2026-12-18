"use client";
import { useEffect, useState } from "react";
import Layout from "@/components/common/Layout";
import { consortiaService, Consortium } from "@/lib/api";
import { Organization } from "@/lib/api/services/organizations";
import { userService, User } from "@/lib/api/services/auth";
import { useParams } from "next/navigation";
import { useRouter } from "next/navigation";
import Link from "next/link";
import EditConsortiumModal from '@/components/consortium-management/EditConsortiumModal';
import ConfirmationModal from '@/components/common/ConfirmationModal';
import Loader from '@/components/common/Loader';
import { useAuth } from '@/lib/auth/AuthContext';
import { normalizeRole } from '@/lib/utils/roleHierarchy';
import { getConsortiumLifecycle } from '@/lib/utils/consortiumLifecycle';

function isOrganization(obj: unknown): obj is Organization {
  return typeof obj === 'object' && obj !== null && '_id' in obj && 'name' in obj;
}

export default function ConsortiumDetailPage() {
  const { id } = useParams();
  const router = useRouter();
  const { user } = useAuth();
  const [consortium, setConsortium] = useState<Consortium | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [viewUsersOrg, setViewUsersOrg] = useState<Organization | null>(null);
  const [orgUsers, setOrgUsers] = useState<User[]>([]);
  const [orgUsersLoading, setOrgUsersLoading] = useState(false);

  const [usersLoading, setUsersLoading] = useState(true);
  const [facilitators, setFacilitators] = useState<User[]>([]);
  const [organizationUsers, setOrganizationUsers] = useState<User[]>([]);

  // Check if user can edit/delete consortium
  const canEditConsortium = user && (normalizeRole(user.role) === 'Super_user' || normalizeRole(user.role) === 'Admin');
  const canDeleteConsortium = user && (normalizeRole(user.role) === 'Super_user' || normalizeRole(user.role) === 'Admin');

  // Helper function to check if user is a facilitator (excluding admins and super users)
  const isFacilitator = (user: User) => {
    return user.role === 'Facilitator';
  };

  // Helper function to check if user is an organization user
  const isOrganizationUser = (user: User) => {
    return user.role === 'Organization User' || user.role === 'organization';
  };

  const fetchConsortium = () => {
    if (!id) return;
    setLoading(true);
    consortiaService.getConsortiumById(id as string)
      .then((response) => {
        if (response.success && response.data) {
          setConsortium(response.data.data);
        } else {
          setError("Consortium not found");
        }
      })
      .catch(() => setError("Error fetching consortium"))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchConsortium();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  useEffect(() => {
    if (!consortium) return;
    // Use organizations from consortium directly
    setOrganizations(Array.isArray(consortium.organizations) ? consortium.organizations.filter(isOrganization) : []);
  }, [consortium]);

  useEffect(() => {
    if (!consortium) return;
    setUsersLoading(true);
    userService.getUsers()
      .then((response) => {
        if (response.success && response.data) {
          const consortiumId = consortium._id || consortium.id;
          
          if (!consortiumId) {
            console.error('Consortium ID not found');
            return;
          }
          
          // Filter users who have this consortium in their consortia array
          const consortiumUsers = response.data.filter((user: User) => 
            (user.consortia || []).includes(consortiumId)
          );
          

          
          // Separate facilitators and organization users from consortium members
          const facilitatorUsers = consortiumUsers.filter(user => isFacilitator(user));
          const orgUsers = consortiumUsers.filter(user => isOrganizationUser(user));
          
          setFacilitators(facilitatorUsers);
          setOrganizationUsers(orgUsers);
        }
      })
      .finally(() => setUsersLoading(false));
  }, [organizations, consortium]);

  const handleDelete = async () => {
    if (!consortium) return;
    
    const consortiumId = consortium._id || consortium.id;
    if (!consortiumId) {
      setError("Invalid consortium ID");
      return;
    }
    
    setIsDeleting(true);
    try {
      const response = await consortiaService.deleteConsortium(consortiumId);
      if (response.success) {
        router.push('/consortiums');
      } else {
        setError("Failed to delete consortium");
      }
    } catch {
      setError("Error deleting consortium");
    } finally {
      setIsDeleting(false);
      setShowDeleteModal(false);
    }
  };

  const handleViewUsers = async (org: Organization) => {
    setViewUsersOrg(org);
    setOrgUsersLoading(true);
    try {
      const response = await userService.getUsers();
      if (response.success && response.data) {
        const orgId = org._id || org.id;
        const consortiumId = id as string;
        const matchesId = (o: unknown, targetId: string) =>
          typeof o === 'string' ? o === targetId : (o as { _id?: string; id?: string })?._id === targetId || (o as { _id?: string; id?: string })?.id === targetId;
        const filtered = response.data.filter((u: User) => {
          const inOrg = (u.organizations || []).some((o: unknown) => matchesId(o, orgId));
          if (!inOrg) return false;
          // Org membership alone isn't scoped to a consortium -- also
          // require this consortium, checked against both the user's
          // currently active consortia AND (for a multi-role user) any of
          // their other role assignments' consortia, so a user who's only
          // in this org+consortium via a non-active role still shows up.
          const inActiveConsortium = (u.consortia || []).some((c: unknown) => matchesId(c, consortiumId));
          const inAssignedConsortium = (u.roleAssignments || []).some(a =>
            (a.consortia || []).some(c => matchesId(c, consortiumId))
          );
          return inActiveConsortium || inAssignedConsortium;
        });
        setOrgUsers(filtered);
      }
    } catch {
      setOrgUsers([]);
    } finally {
      setOrgUsersLoading(false);
    }
  };

  if (loading) return (
    <Layout>
      <div className="p-8 flex justify-center items-center min-h-[400px]">
        <Loader size="lg" />
      </div>
    </Layout>
  );
  
  if (error || !consortium) return (
    <Layout>
      <div className="p-8 text-center text-red-500">{error || "Not found"}</div>
    </Layout>
  );

  return (
    <Layout>
      <div className="px-4 py-8 sm:px-8 md:px-12 md:py-12">
        <Link href="/consortiums" className="text-sm text-gray-500 hover:text-black flex items-center mb-6">&larr; Back to Consortia</Link>
        <div className="bg-white rounded-2xl shadow p-6 sm:p-10 w-full">
          <div className="flex items-center justify-between mb-2">
            <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
              {consortium.name}
              {(() => {
                const lifecycle = getConsortiumLifecycle(consortium);
                if (!lifecycle.isClosed) {
                  return (
                    <span className="text-xs px-2 py-0.5 rounded-full font-medium ml-2 align-middle bg-yellow-100 text-yellow-800">
                      {consortium.status || 'Active'}
                    </span>
                  );
                }
                if (!lifecycle.isExpired) {
                  return (
                    <span
                      title={`This consortium closed and will become read-only in ${lifecycle.daysRemaining} day(s).`}
                      className="text-xs px-2 py-0.5 rounded-full font-medium ml-2 align-middle bg-amber-100 text-amber-800"
                    >
                      Closes in {lifecycle.daysRemaining}d
                    </span>
                  );
                }
                return (
                  <span className="text-xs px-2 py-0.5 rounded-full font-medium ml-2 align-middle bg-gray-200 text-gray-600">
                    Closed
                  </span>
                );
              })()}
            </h1>
            {canEditConsortium && (
              <div className="flex gap-2">
                <button className="p-2 rounded-lg border border-yellow-400 text-yellow-700 hover:bg-yellow-50 hover:border-yellow-500 cursor-pointer transition" title="Edit" onClick={() => setShowEditModal(true)}>
                  <svg width="20" height="20" fill="none" viewBox="0 0 24 24"><path stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" d="M16.5 3.5a2.121 2.121 0 1 1 3 3L7 19.5 3 21l1.5-4L16.5 3.5Z"/></svg>
                </button>
                {canDeleteConsortium && (
                  <button 
                    className="p-2 rounded-lg bg-red-100 hover:bg-red-200 text-red-600 transition cursor-pointer" 
                    title="Delete" 
                    onClick={() => setShowDeleteModal(true)}
                  >
                    <svg width="20" height="20" fill="none" viewBox="0 0 24 24"><path stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" d="M6 7h12M9 7V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v3m2 0v12a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V7h12Z"/></svg>
                  </button>
                )}
              </div>
            )}
          </div>
          <div className="text-gray-500 text-xs mb-4">ID: {consortium._id || consortium.id}</div>
          <div className="mb-6">
            <h2 className="font-semibold text-gray-900 mb-1">Description</h2>
            <div className="text-gray-700 text-sm">{consortium.description || <span className="italic text-gray-400">No description</span>}</div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
            <div>
              <h3 className="font-semibold text-gray-900 mb-2 flex items-center gap-2"><svg width="20" height="20" fill="none" viewBox="0 0 24 24"><path stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" d="M8 7V3h8v4"/><rect width="16" height="13" x="4" y="7" rx="2" stroke="currentColor" strokeWidth="2"/></svg> Duration</h3>
              <div className="text-gray-700 text-sm">
                <div>Start Date<br/><span className="font-bold">{consortium.startDate ? new Date(consortium.startDate).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) : '-'}</span></div>
                <div className="mt-2">End Date<br/><span className="font-bold">{consortium.endDate ? new Date(consortium.endDate).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) : (consortium.status === 'Active' ? 'Active' : '-')}</span></div>
              </div>
            </div>
            <div>
              <h3 className="font-semibold text-gray-900 mb-2 flex items-center gap-2"><svg width="20" height="20" fill="none" viewBox="0 0 24 24"><path stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" d="M3 21V7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v14"/><path stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" d="M16 3v4M8 3v4"/></svg> Organizations</h3>
              <div className="text-gray-700 text-sm">
                {organizations.length === 0 ? (
                  <span className="italic text-gray-400">No organizations</span>
                ) : (
                  <div className="flex flex-col gap-2">
                    {organizations.map((org: Organization) => (
                      <div key={org._id} className="flex items-center justify-between border rounded-lg px-3 py-2 bg-gray-50">
                        <div>
                          <div className="font-medium">{org.name}</div>
                        </div>
                        <button
                          className="flex items-center gap-1 border border-gray-300 rounded px-2 py-1 text-xs hover:bg-gray-100 cursor-pointer"
                          onClick={() => handleViewUsers(org)}
                        >
                          <svg width="16" height="16" fill="none" viewBox="0 0 24 24"><path stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" d="M17 21v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4" stroke="currentColor" strokeWidth="2"/></svg>
                          View Users
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
          <div className="mb-6">
            <h3 className="font-semibold text-gray-900 mb-2 flex items-center gap-2"><svg width="20" height="20" fill="none" viewBox="0 0 24 24"><path stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" d="M17 21v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4" stroke="currentColor" strokeWidth="2"/></svg> Consortium Members</h3>
            <div className="text-gray-700 text-sm">
              {usersLoading ? (
                <div className="flex items-center gap-2"><Loader size="sm" /><span>Loading consortium members...</span></div>
              ) : organizationUsers.length === 0 ? (
                <span className="italic text-gray-400">No organization users in this consortium</span>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {organizationUsers.map((user: User) => (
                    <div key={user._id} className="border rounded px-2 py-1 bg-gray-50 text-xs">
                      {user.name} <span className="text-gray-400">({user.email})</span>
                      <span className="ml-1 text-xs text-blue-600 font-medium">({user.role})</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
          <div className="mb-6">
            <h3 className="font-semibold text-gray-900 mb-2 flex items-center gap-2"><svg width="20" height="20" fill="none" viewBox="0 0 24 24"><path stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" d="M5 12h14M12 5l7 7-7 7"/></svg> Consortium Facilitators</h3>
            <div className="text-gray-700 text-sm">
              {usersLoading ? (
                <div className="flex items-center gap-2"><Loader size="sm" /><span>Loading consortium facilitators...</span></div>
              ) : facilitators.length === 0 ? (
                <span className="italic text-gray-400">No facilitators in this consortium</span>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {facilitators.map((fac: User) => (
                    <div key={fac._id} className="border rounded px-2 py-1 bg-gray-50 text-xs">
                      {fac.name} <span className="text-gray-400">({fac.email})</span>
                      <span className="ml-1 text-xs text-blue-600 font-medium">({fac.role})</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
          <div className="flex items-center justify-between border-t pt-4 mt-6">
            <div className="text-gray-500 text-sm">Total Consortium Members: {organizationUsers.length + facilitators.length}</div>
            <button
              className="flex items-center gap-2 border border-yellow-400 bg-yellow-400 text-white rounded-lg px-4 py-2 text-sm font-medium hover:bg-yellow-500 transition cursor-pointer"
              onClick={() => router.push(`/shared-risks?consortiumId=${consortium._id || consortium.id}`)}
            >
              <svg width="16" height="16" fill="none" viewBox="0 0 24 24"><path stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" d="M5 12h14M12 5l7 7-7 7"/></svg>
              View Shared Risks
            </button>
          </div>
          {/* View Users Popup */}
          {viewUsersOrg && (
            <div
              className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm"
              onClick={() => setViewUsersOrg(null)}
            >
              <div
                className="bg-white rounded-2xl shadow-2xl w-full max-w-lg p-6 relative max-h-[80vh] flex flex-col"
                onClick={e => e.stopPropagation()}
              >
                <button
                  onClick={() => setViewUsersOrg(null)}
                  className="absolute top-4 right-4 p-1 rounded-full hover:bg-gray-100 text-gray-400 hover:text-gray-600 transition"
                >
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
                <h3 className="text-base font-semibold text-gray-900 mb-1">
                  Users — {viewUsersOrg.name}
                </h3>
                <p className="text-xs text-gray-500 mb-4">Members assigned to this organization</p>
                <div className="overflow-y-auto flex-1">
                  {orgUsersLoading ? (
                    <div className="flex items-center justify-center py-8">
                      <Loader size="sm" />
                    </div>
                  ) : orgUsers.length === 0 ? (
                    <p className="text-sm text-gray-400 italic text-center py-8">No users found for this organization.</p>
                  ) : (
                    <div className="divide-y divide-gray-100">
                      {orgUsers.map(u => (
                        <div key={u._id} className="flex items-center gap-3 py-3">
                          <div className="w-9 h-9 rounded-full bg-blue-100 flex items-center justify-center flex-shrink-0">
                            <span className="text-sm font-semibold text-blue-600">{u.name.charAt(0).toUpperCase()}</span>
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-medium text-gray-900 truncate">{u.name}</p>
                            <p className="text-xs text-gray-500 truncate">{u.email}</p>
                          </div>
                          {normalizeRole(user?.role ?? '') !== 'Organization User' && (
                            <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                              u.status === 'Active' ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-600'
                            }`}>{u.status}</span>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          <EditConsortiumModal
            isOpen={showEditModal}
            onClose={() => setShowEditModal(false)}
            consortiumId={consortium._id || consortium.id || ''}
            onUpdated={fetchConsortium}
          />
          <ConfirmationModal
            isOpen={showDeleteModal}
            onClose={() => setShowDeleteModal(false)}
            onConfirm={handleDelete}
            title="Delete Consortium"
            message={`Are you sure you want to delete "${consortium.name}"? This action cannot be undone.`}
            confirmText="Delete Consortium"
            cancelText="Cancel"
            confirmVariant="danger"
            loading={isDeleting}
          />
        </div>
      </div>
    </Layout>
  );
} 