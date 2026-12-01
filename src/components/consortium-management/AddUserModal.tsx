import React from 'react';
import Button from '../common/Button';
import InputField from '../common/InputField';
import Dropdown from '../common/Dropdown';
import Modal from '../common/Modal';
import { Consortium } from '@/lib/api/services/consortia';
import { showToast } from '@/lib/utils/toast';

interface RoleBlock {
  role: string;
  consortia: string[];
}

interface AddUserModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: {
    name: string;
    email: string;
    password: string;
    role: string;
    organizations: string[];
    consortia: string[];
    roleAssignments?: RoleBlock[];
  }) => void;
  roleOptions: { value: string; label: string }[];
  organizationOptions: { value: string; label: string }[];
  consortiumOptions: { value: string; label: string }[];
  consortiaData: Consortium[];
}

const EMPTY_ROLE_BLOCKS: RoleBlock[] = [{ role: '', consortia: [] }];
const EMPTY_FORM = { name: '', email: '', password: '', organization: '' };

const AddUserModal: React.FC<AddUserModalProps> = ({
  isOpen,
  onClose,
  onSubmit,
  roleOptions,
  organizationOptions,
  consortiumOptions,
  consortiaData,
}) => {
  const [name, setName] = React.useState('');
  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [organization, setOrganization] = React.useState('');
  const [roleBlocks, setRoleBlocks] = React.useState<RoleBlock[]>(EMPTY_ROLE_BLOCKS);
  const [isSubmitting, setIsSubmitting] = React.useState(false);

  // Reset all fields when modal closes
  React.useEffect(() => {
    if (!isOpen) {
      setName(EMPTY_FORM.name);
      setEmail(EMPTY_FORM.email);
      setPassword(EMPTY_FORM.password);
      setOrganization(EMPTY_FORM.organization);
      setRoleBlocks(EMPTY_ROLE_BLOCKS);
      setIsSubmitting(false);
    }
  }, [isOpen]);

  // Derive consortium options filtered to the selected organization
  // Filter from the consortium side: which consortia contain the selected org
  const filteredConsortiumOptions = React.useMemo(() => {
    if (!organization) return [];
    return consortiumOptions.filter(opt => {
      const consortium = consortiaData.find(c => (c._id || c.id) === opt.value);
      if (!consortium?.organizations) return false;
      return consortium.organizations.some(org => {
        if (typeof org === 'string') return org === organization;
        return (org._id || org.id) === organization;
      });
    });
  }, [organization, consortiaData, consortiumOptions]);

  const handleOrganizationChange = (value: string) => {
    setOrganization(value);
    setRoleBlocks(EMPTY_ROLE_BLOCKS);
  };

  const resetForm = () => {
    setName('');
    setEmail('');
    setPassword('');
    setOrganization('');
    setRoleBlocks(EMPTY_ROLE_BLOCKS);
  };

  const updateRoleBlock = (index: number, changes: Partial<RoleBlock>) => {
    setRoleBlocks(blocks => blocks.map((b, i) => (i === index ? { ...b, ...changes } : b)));
  };

  const addRoleBlock = () => setRoleBlocks(blocks => [...blocks, { role: '', consortia: [] }]);

  const removeRoleBlock = (index: number) => setRoleBlocks(blocks => blocks.filter((_, i) => i !== index));

  // A role already used in another block can't be picked again -- anyone
  // needing more than one consortium under the same role just adds them all
  // to that one block's Consortia multi-select instead.
  const roleOptionsFor = (index: number) =>
    roleOptions.filter(opt => opt.value === roleBlocks[index].role || !roleBlocks.some((b, i) => i !== index && b.role === opt.value));

  // A consortium can only ever carry one role for this user -- once it's
  // picked in one block it's unavailable in every other block.
  const consortiumOptionsFor = (index: number) =>
    filteredConsortiumOptions.filter(opt =>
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
        password,
        role: activeBlock.role,
        organizations: organization ? [organization] : [],
        consortia: activeBlock.consortia,
        ...(validBlocks.length > 1 ? { roleAssignments: validBlocks } : {}),
      });
      resetForm();
    } catch {
      // Error handling is done in the parent component
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Add New User" size="lg">
      <p className="text-gray-600 mb-6 text-sm">Create a new user account and add them to an organization and consortium(s)</p>
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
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
        <div>
          <label className="block text-sm font-semibold text-gray-900 mb-1">Password</label>
          <InputField
            placeholder="Enter password"
            value={password}
            onChange={setPassword}
            required
            type="password"
            fullWidth
            disabled={isSubmitting}
          />
        </div>
        <div>
          <Dropdown
            label="Organization"
            placeholder="Select organization"
            options={organizationOptions}
            value={organization}
            onChange={handleOrganizationChange}
            required
            disabled={isSubmitting}
            fullWidth
            searchable
          />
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
                    placeholder={organization ? 'Select consortia' : 'Select an organization first'}
                    options={consortiumOptionsFor(index)}
                    value=""
                    onChange={v => { if (v && !block.consortia.includes(v)) updateRoleBlock(index, { consortia: [...block.consortia, v] }); }}
                    fullWidth
                    disabled={isSubmitting || !organization}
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
                    const consortium = filteredConsortiumOptions.find(opt => opt.value === consortiumId);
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
        <div className="flex flex-col sm:flex-row justify-end gap-2 sm:gap-3 mt-2">
          <Button variant="outline" size="md" type="button" onClick={onClose} disabled={isSubmitting} className="border-gray-300 text-gray-900 w-full sm:w-auto text-sm md:text-base">Cancel</Button>
          <Button variant="primary" size="md" type="submit" disabled={isSubmitting} loading={isSubmitting} className="font-semibold w-full sm:w-auto text-sm md:text-base">Add User</Button>
        </div>
      </form>
    </Modal>
  );
};

export default AddUserModal;
