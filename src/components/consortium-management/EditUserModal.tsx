import React from 'react';
import Button from '../common/Button';
import InputField from '../common/InputField';
import Dropdown from '../common/Dropdown';
import Modal from '../common/Modal';
import { User } from '@/lib/api';
import { useAuth } from '@/lib/auth/AuthContext';
import { fetchConsortiaByRole, Consortium } from '@/lib/api/services/consortia';
import { showToast } from '@/lib/utils/toast';

interface RoleBlock {
  role: string;
  consortia: string[];
}

interface EditUserModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: {
    name: string;
    email: string;
    role: string;
    organizations: string[];
    consortia: string[];
    roleAssignments?: RoleBlock[];
  }) => void;
  user: User | null;
  roleOptions: { value: string; label: string }[];
  organizationOptions: { value: string; label: string }[];
  consortiumOptions: { value: string; label: string }[];
}

const EditUserModal: React.FC<EditUserModalProps> = ({
  isOpen,
  onClose,
  onSubmit,
  user,
  roleOptions,
  organizationOptions,
  consortiumOptions,
}) => {
  const { user: currentUser } = useAuth();
  const [name, setName] = React.useState('');
  const [email, setEmail] = React.useState('');
  const [organizations, setOrganizations] = React.useState<string[]>([]);
  const [roleBlocks, setRoleBlocks] = React.useState<RoleBlock[]>([{ role: '', consortia: [] }]);
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  // Every block's consortia (every role carries consortia now, not just
  // Facilitator) feed the Organizations-filtering effect below.
  const consortia = React.useMemo(
    () => Array.from(new Set(roleBlocks.flatMap(b => b.consortia))),
    [roleBlocks]
  );
  const [filteredOrganizationOptions, setFilteredOrganizationOptions] = React.useState<{ value: string; label: string }[]>([]);
  const [allConsortia, setAllConsortia] = React.useState<Consortium[]>([]);

  // Fetch all consortia data for filtering
  React.useEffect(() => {
    const fetchConsortiaData = async () => {
      if (currentUser) {
        try {
          const consortiaData = await fetchConsortiaByRole(currentUser);
          setAllConsortia(consortiaData);
        } catch (error) {
          console.error('Error fetching consortia data:', error);
        }
      }
    };
    fetchConsortiaData();
  }, [currentUser]);

  // Filter organizations based on selected consortia
  React.useEffect(() => {
    if (consortia.length === 0) {
      setFilteredOrganizationOptions(organizationOptions);
      return;
    }
    try {
      const selectedConsortia = allConsortia.filter(c => consortia.includes(c._id || c.id || ''));
      const organizationsFromConsortia: { value: string; label: string }[] = [];
      selectedConsortia.forEach((c: Consortium) => {
        if (c.organizations && Array.isArray(c.organizations)) {
          c.organizations.forEach((org: string | { _id: string; name: string }) => {
            if (org && typeof org === 'object' && '_id' in org) {
              if (!organizationsFromConsortia.find(existing => existing.value === org._id)) {
                organizationsFromConsortia.push({ value: org._id, label: org.name });
              }
            }
          });
        }
      });
      // Keep every already-selected organization available even if its
      // consortium isn't (or is no longer) part of the selection above --
      // otherwise narrowing the consortia list would silently drop a
      // previously-saved organization from the options entirely.
      organizations.forEach(orgId => {
        if (organizationsFromConsortia.find(e => e.value === orgId)) return;
        const existingOrgOption = organizationOptions.find(opt => opt.value === orgId);
        if (existingOrgOption) organizationsFromConsortia.push(existingOrgOption);
      });
      setFilteredOrganizationOptions(organizationsFromConsortia);
    } catch (error) {
      console.error('Error filtering organizations:', error);
      setFilteredOrganizationOptions(organizationOptions);
    }
  }, [consortia, organizationOptions, allConsortia, organizations]);

  // Initialize form with user data when user changes -- pre-populate every
  // role block from the user's existing assignments if they have more than
  // one, else fall back to a single block built from their plain role.
  React.useEffect(() => {
    if (user) {
      setName(user.name || '');
      setEmail(user.email || '');
      setOrganizations(user.organizations || []);
      if (user.roleAssignments && user.roleAssignments.length > 1) {
        setRoleBlocks(user.roleAssignments.map(a => ({ role: a.role, consortia: a.consortia.map(c => c.id) })));
      } else {
        setRoleBlocks([{ role: user.role || '', consortia: user.consortia || [] }]);
      }
    }
  }, [user]);

  const updateRoleBlock = (index: number, changes: Partial<RoleBlock>) => {
    setRoleBlocks(blocks => blocks.map((b, i) => (i === index ? { ...b, ...changes } : b)));
  };

  const addRoleBlock = () => setRoleBlocks(blocks => [...blocks, { role: '', consortia: [] }]);

  const removeRoleBlock = (index: number) => setRoleBlocks(blocks => blocks.filter((_, i) => i !== index));

  // A role already used in another block can't be picked again -- anyone
  // needing more than one consortium under the same role just adds them all
  // to that one block's Consortia multi-select.
  const roleOptionsFor = (index: number) =>
    roleOptions.filter(opt => opt.value === roleBlocks[index].role || !roleBlocks.some((b, i) => i !== index && b.role === opt.value));

  // A consortium can only ever carry one role for this user -- once it's
  // picked in one block it's unavailable in every other block.
  const consortiumOptionsFor = (index: number) =>
    consortiumOptions.filter(opt =>
      !roleBlocks[index].consortia.includes(opt.value) &&
      !roleBlocks.some((b, i) => i !== index && b.consortia.includes(opt.value))
    );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const validBlocks = roleBlocks.filter(b => b.role);
    if (validBlocks.length === 0) {
      showToast.error('At least one role is required');
      return;
    }
    // Every user must be tied to at least one consortium, whatever their
    // role(s) -- there's no such thing as a consortium-less user.
    if (validBlocks.some(b => b.consortia.length === 0)) {
      showToast.error('Each role needs at least one consortium selected');
      return;
    }
    setIsSubmitting(true);
    try {
      const activeBlock = validBlocks[0];
      onSubmit({
        name,
        email,
        role: activeBlock.role,
        organizations,
        consortia: activeBlock.consortia,
        ...(validBlocks.length > 1 ? { roleAssignments: validBlocks } : {}),
      });
    } catch {
      // Error handling is done in the parent component
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal isOpen={isOpen && !!user} onClose={onClose} title="Edit User" size="lg">
      <p className="text-gray-600 mb-6 text-sm">Update user information and permissions</p>
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-semibold text-gray-900 mb-1">Full Name</label>
            <InputField
              placeholder="Enter full name"
              value={name}
              onChange={setName}
              required
              fullWidth
              disabled={isSubmitting}
            />
          </div>
          <div>
            <label className="block text-sm font-semibold text-gray-900 mb-1">Email Address</label>
            <InputField
              placeholder="Enter email address"
              value={email}
              onChange={setEmail}
              required
              type="email"
              fullWidth
              disabled={isSubmitting}
            />
          </div>
        </div>
        <div className="space-y-3">
          <label className="block text-sm font-semibold text-gray-900">
            Role{roleBlocks.length > 1 ? 's' : ''} &amp; Consortia <span className="text-red-500">*</span>
          </label>
          {roleBlocks.map((block, index) => (
            <div key={index} className="border border-gray-200 rounded-lg p-3 space-y-3">
              <div className="flex items-start gap-2">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 flex-1">
                  <Dropdown
                    placeholder="Select role"
                    options={roleOptionsFor(index)}
                    value={block.role}
                    onChange={v => updateRoleBlock(index, { role: v })}
                    fullWidth
                    disabled={isSubmitting}
                  />
                  <Dropdown
                    placeholder="Select consortia"
                    options={consortiumOptionsFor(index)}
                    value=""
                    onChange={v => { if (v && !block.consortia.includes(v)) updateRoleBlock(index, { consortia: [...block.consortia, v] }); }}
                    fullWidth
                    disabled={isSubmitting}
                    searchable
                  />
                </div>
                {roleBlocks.length > 1 && (
                  <Button type="button" variant="ghost" size="sm" onClick={() => removeRoleBlock(index)} disabled={isSubmitting} className="text-red-500 hover:text-red-700 !p-1 text-sm font-bold mt-1">×</Button>
                )}
              </div>
              {block.consortia.length > 0 && (
                <div className="space-y-1">
                  {block.consortia.map((consortiumId, cIndex) => {
                    const consortium = consortiumOptions.find(opt => opt.value === consortiumId);
                    return (
                      <div key={consortiumId} className="flex items-center justify-between bg-gray-50 px-2 py-1 rounded text-sm">
                        <span className="text-black font-medium">{consortium?.label || consortiumId}</span>
                        <Button type="button" variant="ghost" size="sm" onClick={() => updateRoleBlock(index, { consortia: block.consortia.filter((_, i) => i !== cIndex) })} disabled={isSubmitting} className="text-red-500 hover:text-red-700 !p-0 text-xs font-bold">×</Button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ))}
          {roleBlocks.length < roleOptions.length && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={addRoleBlock}
              disabled={isSubmitting || !roleBlocks[roleBlocks.length - 1].role}
            >
              + Add Role
            </Button>
          )}
        </div>
        <div>
          <Dropdown
            label="Organizations"
            placeholder={filteredOrganizationOptions.filter(opt => !organizations.includes(opt.value)).length === 0 ? 'No more organizations to add' : 'Select an organization to add'}
            options={filteredOrganizationOptions.filter(opt => !organizations.includes(opt.value))}
            value=""
            onChange={v => { if (v && !organizations.includes(v)) setOrganizations([...organizations, v]); }}
            fullWidth
            disabled={isSubmitting}
            searchable
          />
          {organizations.length > 0 && (
            <div className="mt-2 space-y-1">
              {organizations.map((orgId, index) => {
                const org = filteredOrganizationOptions.find(opt => opt.value === orgId) || organizationOptions.find(opt => opt.value === orgId);
                return (
                  <div key={orgId} className="flex items-center justify-between bg-gray-50 px-2 py-1 rounded text-sm">
                    <span className="text-black font-medium">{org?.label || orgId}</span>
                    <Button type="button" variant="ghost" size="sm" onClick={() => setOrganizations(organizations.filter((_, i) => i !== index))} disabled={isSubmitting} className="text-red-500 hover:text-red-700 !p-0 text-xs font-bold">×</Button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
        <div className="flex flex-col sm:flex-row justify-end gap-2 sm:gap-3 mt-2">
          <Button variant="outline" size="md" type="button" onClick={onClose} disabled={isSubmitting} className="border-gray-300 text-gray-900 w-full sm:w-auto text-sm md:text-base">Cancel</Button>
          <Button variant="primary" size="md" type="submit" disabled={isSubmitting} loading={isSubmitting} className="font-semibold w-full sm:w-auto text-sm md:text-base">Update User</Button>
        </div>
      </form>
    </Modal>
  );
};

export default EditUserModal;
