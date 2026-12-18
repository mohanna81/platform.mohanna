import React from 'react';
import Button from '../common/Button';
import InputField from '../common/InputField';
import TextArea from '../common/TextArea';
import Modal from '../common/Modal';
import Dropdown from '../common/Dropdown';
import { ORGANIZATION_TYPE_OPTIONS } from '@/lib/api/services/organizations';

interface AddOrganizationModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: { name: string; description: string; contact_email: string; organization_type: string; consortiumIds: string[] }) => void;
  consortiumOptions: { value: string; label: string }[];
}

const AddOrganizationModal: React.FC<AddOrganizationModalProps> = ({ isOpen, onClose, onSubmit, consortiumOptions }) => {
  const [name, setName] = React.useState('');
  const [description, setDescription] = React.useState('');
  const [contactEmail, setContactEmail] = React.useState('');
  const [organizationType, setOrganizationType] = React.useState('');
  const [organizationTypeOther, setOrganizationTypeOther] = React.useState('');
  // The searchable dropdowns below don't take part in the browser's own
  // required-field check the plain <select>s did, so it's done on submit.
  const [typeError, setTypeError] = React.useState('');
  const [consortiaError, setConsortiaError] = React.useState('');
  const [consortiumIds, setConsortiumIds] = React.useState<string[]>([]);
  const [isSubmitting, setIsSubmitting] = React.useState(false);

  React.useEffect(() => {
    if (!isOpen) {
      setName('');
      setDescription('');
      setContactEmail('');
      setOrganizationType('');
      setOrganizationTypeOther('');
      setConsortiumIds([]);
      setIsSubmitting(false);
    }
  }, [isOpen]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const missingType = !organizationType;
    const missingConsortia = consortiumIds.length === 0;
    setTypeError(missingType ? 'Select an organization type' : '');
    setConsortiaError(missingConsortia ? 'Add at least one consortium' : '');
    if (missingType || missingConsortia) return;
    setIsSubmitting(true);
    try {
      const resolvedType = organizationType === 'Other' ? organizationTypeOther.trim() : organizationType;
      await onSubmit({ name, description, contact_email: contactEmail, organization_type: resolvedType, consortiumIds });
      setName('');
      setDescription('');
      setContactEmail('');
      setOrganizationType('');
      setOrganizationTypeOther('');
      setConsortiumIds([]);
    } catch {
      // Error handling is done in the parent component
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Add New Organization" size="lg">
      <p className="text-gray-600 mb-6 text-sm">Create a new organization and add it to consortia</p>
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <div>
          <label className="block text-sm font-semibold text-gray-900 mb-1">Organization Name</label>
          <InputField
            placeholder="Enter organization name"
            value={name}
            onChange={setName}
            required
            fullWidth
            disabled={isSubmitting}
          />
        </div>
        <div>
          <label className="block text-sm font-semibold text-gray-900 mb-1">Description</label>
          <TextArea
            placeholder="Enter organization description"
            value={description}
            onChange={setDescription}
            required
            rows={3}
            fullWidth
            disabled={isSubmitting}
          />
        </div>
        <div>
          <label className="block text-sm font-semibold text-gray-900 mb-1">Contact Email</label>
          <InputField
            placeholder="Enter contact email"
            value={contactEmail}
            onChange={setContactEmail}
            required
            type="email"
            fullWidth
            disabled={isSubmitting}
          />
        </div>
        <div>
          <label className="block text-sm font-semibold text-gray-900 mb-1">Organization Type</label>
          <Dropdown
            placeholder="Select organization type"
            options={ORGANIZATION_TYPE_OPTIONS.map(opt => ({ value: opt, label: opt }))}
            value={organizationType}
            onChange={(v) => { setOrganizationType(v); setTypeError(''); }}
            disabled={isSubmitting}
            error={typeError}
            searchable
            fullWidth
          />
          {organizationType === 'Other' && (
            <div className="mt-2">
              <InputField
                placeholder="Enter organization type"
                value={organizationTypeOther}
                onChange={setOrganizationTypeOther}
                required
                fullWidth
                disabled={isSubmitting}
              />
            </div>
          )}
        </div>
        <div>
          <label className="block text-sm font-semibold text-gray-900 mb-1">Consortia</label>
          <Dropdown
            placeholder="Select consortia"
            options={consortiumOptions.filter(opt => !consortiumIds.includes(opt.value))}
            value=""
            onChange={(v) => {
              if (v && !consortiumIds.includes(v)) setConsortiumIds([...consortiumIds, v]);
              setConsortiaError('');
            }}
            disabled={isSubmitting}
            error={consortiaError}
            searchable
            fullWidth
          />
          {consortiumIds.length > 0 && (
            <div className="mt-2 space-y-1">
              {consortiumIds.map((consortiumId, index) => {
                const consortium = consortiumOptions.find(opt => opt.value === consortiumId);
                return (
                  <div key={consortiumId} className="flex items-center justify-between bg-gray-50 px-2 py-1 rounded text-sm">
                    <span className="text-black font-medium">{consortium?.label || consortiumId}</span>
                    <button
                      type="button"
                      onClick={() => setConsortiumIds(consortiumIds.filter((_, i) => i !== index))}
                      className="text-red-500 hover:text-red-700 text-xs font-bold"
                      disabled={isSubmitting}
                    >
                      ×
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
        <div className="flex flex-col sm:flex-row justify-end gap-2 sm:gap-3 mt-2">
          <Button variant="outline" size="md" type="button" onClick={onClose} disabled={isSubmitting} className="border-gray-300 text-gray-900 w-full sm:w-auto text-sm md:text-base">Cancel</Button>
          <Button variant="primary" size="md" type="submit" disabled={isSubmitting} loading={isSubmitting} className="font-semibold w-full sm:w-auto text-sm md:text-base">Create Organization</Button>
        </div>
      </form>
    </Modal>
  );
};

export default AddOrganizationModal;
