'use client';

import React, { useEffect, useState } from 'react';
import Modal from '@/components/common/Modal';
import Button from '@/components/common/Button';
import { userService } from '@/lib/api';
import { showToast } from '@/lib/utils/toast';

interface AdminSetPasswordModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: { _id: string; name: string; email: string } | null;
}

// No look-alike characters (0/O, 1/l/I) since the user will read it from an email.
const PASSWORD_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%&*?';

function generatePassword(length = 12): string {
  const values = new Uint32Array(length);
  crypto.getRandomValues(values);
  return Array.from(values, (v) => PASSWORD_CHARS[v % PASSWORD_CHARS.length]).join('');
}

/** Admin/Super_user sets a new password for another user. The backend
 *  emails the new password to that user immediately and signs them out of
 *  any existing sessions. */
export default function AdminSetPasswordModal({ isOpen, onClose, user }: AdminSetPasswordModalProps) {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setPassword('');
      setConfirm('');
      setShow(false);
      setError('');
      setSaving(false);
    }
  }, [isOpen, user?._id]);

  if (!user) return null;

  const handleGenerate = () => {
    const p = generatePassword();
    setPassword(p);
    setConfirm(p);
    setShow(true);
    setError('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password.length < 6) { setError('Password must be at least 6 characters.'); return; }
    if (/\s/.test(password)) { setError('Password cannot contain spaces.'); return; }
    if (password !== confirm) { setError('Passwords do not match.'); return; }

    setSaving(true);
    setError('');
    try {
      const res = await userService.adminSetPassword(user._id, password);
      if (!res.success) {
        setError(res.error || 'Failed to change password.');
        return;
      }
      if (res.data?.emailSent === false) {
        showToast.error(res.data.message || `Password changed, but the email to ${user.email} could not be sent.`);
      } else {
        showToast.success(`Password changed and emailed to ${user.email}.`);
      }
      onClose();
    } catch {
      setError('An unexpected error occurred while changing the password.');
    } finally {
      setSaving(false);
    }
  };

  const inputClass = 'w-full border border-gray-300 rounded-lg px-3 py-2 text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-[#2a9d8f]/40';

  return (
    <Modal isOpen={isOpen} onClose={() => { if (!saving) onClose(); }} title="Change Password" size="md" showCloseButton>
      <form onSubmit={handleSubmit} className="space-y-4 text-gray-900">
        <p className="text-sm text-gray-600">
          Set a new password for <span className="font-semibold text-gray-900">{user.name}</span>.
          It will be emailed to <span className="font-medium text-gray-900">{user.email}</span> immediately,
          and they will be signed out of any current sessions.
        </p>

        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <label htmlFor="admin-new-password" className="text-sm font-medium text-gray-700">New password</label>
            <button type="button" onClick={handleGenerate} className="text-xs font-medium text-[#2a9d8f] hover:underline cursor-pointer">
              Generate strong password
            </button>
          </div>
          <div className="relative">
            <input
              id="admin-new-password"
              type={show ? 'text' : 'password'}
              autoComplete="new-password"
              value={password}
              onChange={(e) => { setPassword(e.target.value); setError(''); }}
              className={`${inputClass} pr-16`}
              placeholder="At least 6 characters"
              disabled={saving}
            />
            <button
              type="button"
              onClick={() => setShow((s) => !s)}
              className="absolute inset-y-0 right-0 px-3 text-xs font-medium text-gray-500 hover:text-gray-800 cursor-pointer"
            >
              {show ? 'Hide' : 'Show'}
            </button>
          </div>
        </div>

        <div className="space-y-1">
          <label htmlFor="admin-confirm-password" className="text-sm font-medium text-gray-700">Confirm new password</label>
          <input
            id="admin-confirm-password"
            type={show ? 'text' : 'password'}
            autoComplete="new-password"
            value={confirm}
            onChange={(e) => { setConfirm(e.target.value); setError(''); }}
            className={inputClass}
            disabled={saving}
          />
        </div>

        {error && <p className="text-sm text-red-600">{error}</p>}

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" size="sm" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" size="sm" disabled={saving}>
            {saving ? 'Saving…' : 'Change & Email Password'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
