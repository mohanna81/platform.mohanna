'use client';
import React from 'react';
import { ProtectedRoute } from '@/components/common/ProtectedRoute';
import ReportsPageContent from '@/components/reports/ReportsPageContent';

export default function ReportsPage() {
  return (
    <ProtectedRoute requiredRole="Facilitator">
      <ReportsPageContent />
    </ProtectedRoute>
  );
}
