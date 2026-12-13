import { apiClient } from '../client';
import { API_ENDPOINTS } from '../config';

export interface OrgRole {
  organization: { _id: string; name: string; type?: string; ref?: string };
  role: string;
  measures?: string[];
}

// Write-side shape: the backend takes a plain organization ID here, unlike
// the populated object shape returned when reading a risk's orgRoles.
export interface OrgRoleInput {
  organization: string;
  role: string;
  measures?: string[];
}

export interface Organization {
  _id: string;
  name: string;
  description?: string;
  contact_email?: string;
  status?: string;
  consortia?: string[];
  createdAt?: string;
  updatedAt?: string;
  __v?: number;
}

export interface Consortium {
  _id: string;
  name: string;
  start_date?: string;
  end_date?: string;
  description?: string;
  status?: string;
  organizations?: string[];
  createdAt?: string;
  updatedAt?: string;
  __v?: number;
}

export interface User {
  _id: string;
  name: string;
  email: string;
  role?: string;
  profilePhoto?: string;
  status?: string;
  organizations?: string[];
  consortia?: string[];
  createdAt?: string;
  updatedAt?: string;
  __v?: number;
}

export interface CreateRiskRequest {
  title: string;
  category: string;
  consortium: string[];
  organization: string[];
  statement: string;
  likelihood: string;
  severity: string;
  triggerIndicator: string;
  mitigationMeasures: string;
  preventiveMeasures?: string;
  reactiveMeasures?: string;
  status: string;
  triggerStatus: string;
  orgRoles: OrgRoleInput[];
  code?: string;
  createdBy: string;
}

export interface CreateRiskResponse {
  message: string;
  success: boolean;
  data?: unknown;
}

export interface Risk {
  _id: string;
  title: string;
  code: string;
  status: string;
  consortium: Consortium[];
  organization?: Organization[];
  createdAt: string;
  category: string;
  statement: string;
  triggerIndicator: string;
  mitigationMeasures: string;
  preventiveMeasures?: string;
  reactiveMeasures?: string;
  orgRoles?: OrgRole[];
  triggerStatus?: string;
  likelihood?: string;
  severity?: string;
  createdBy?: User;
  updatedAt?: string;
  rejectionReason?: string;
  closingComment?: string;
  mitigationSuccess?: string | number;
  lastEditedBy?: User;
  // The organization(s) a Facilitator has designated as this risk's
  // owner(s) -- independent of createdBy and of orgRoles (the orgs with
  // mitigation measures). Empty/undefined means no owner has been assigned.
  ownerOrganizations?: Array<{ _id: string; id?: string; name: string }>;
  __v?: number;
}

export interface GetRisksResponse {
  message: string;
  success: boolean;
  data: Risk[];
}

export interface GetRiskResponse {
  message: string;
  success: boolean;
  data: Risk;
}

export type RiskAuditAction =
  | 'Edited'
  | 'SubmittedForReview'
  | 'MitigationAssigned'
  | 'MitigationUpdated'
  | 'Approved'
  | 'Rejected'
  | 'Closed'
  | 'Triggered'
  | 'Deactivated';

export interface RiskAuditLogEntry {
  _id: string;
  action: RiskAuditAction;
  fromValue?: string | null;
  toValue?: string | null;
  actor?: { _id: string; name?: string; email?: string } | null;
  organization?: { _id: string; name?: string } | null;
  measureIndex?: number | null;
  createdAt: string;
}

export interface GetRiskAuditLogResponse {
  success: boolean;
  data: RiskAuditLogEntry[];
}

export const risksService = {
  async createRisk(riskData: CreateRiskRequest) {
    return apiClient.post<CreateRiskResponse>(
      API_ENDPOINTS.RISKS.CREATE,
      riskData
    );
  },
  async getRisks() {
    return apiClient.get<GetRisksResponse>('/risk');
  },
  async getMyRisks() {
    return apiClient.get<GetRisksResponse>('/risk/my-risks');
  },
  async getRiskById(id: string) {
    return apiClient.get<GetRiskResponse>(`/risk/${id}`);
  },
  async getRiskAuditLog(id: string) {
    return apiClient.get<GetRiskAuditLogResponse>(`/risk/${id}/audit`);
  },
  async updateRisk(id: string, data: Partial<Risk>) {
    return apiClient.patch<CreateRiskResponse>(`/risk/${id}`, data);
  },
  async getRisksByStatus(status: string) {
    return apiClient.get<GetRisksResponse>(`/risk/status/${status}`);
  },
  async getRisksByOrgRole(organizationId: string) {
    return apiClient.get<GetRisksResponse>(`/risk/orgrole/${organizationId}`);
  },
  async deleteRisk(id: string) {
    return apiClient.delete<{ message: string; success: boolean }>(`/risk/${id}`);
  },
}; 