import { Risk } from '@/lib/api/services/risks';
import { ActionItem } from '@/lib/api/services/actionitems';
import { Meeting } from '@/lib/api/services/meetings';
import { buildConsortiumBriefing, buildConsortiumStatTiles, StatTile } from './briefing';

const getEntityId = (value: unknown): string => {
  if (!value) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'object') {
    const v = value as { _id?: string; id?: string };
    if (typeof v._id === 'string') return v._id;
    if (typeof v.id === 'string') return v.id;
  }
  return '';
};

const consortiumIdsOf = (value: unknown): string[] => {
  const list = Array.isArray(value) ? value : [value];
  return list.map(getEntityId).filter(Boolean);
};

/** The full A-to-Z dossier for one consortium -- every risk, action item,
 *  and meeting belonging to it, already narrowed from whatever the
 *  Facilitator can otherwise see. */
export interface ConsortiumReportModel {
  consortiumId: string;
  consortiumName: string;
  filtersSummary: string[];
  risks: Risk[];
  actionItems: ActionItem[];
  meetings: Meeting[];
  generatedAt: Date;
  generatedBy: string;
  briefing: string;
  statTiles: StatTile[];
}

export function buildConsortiumReportModel(params: {
  consortiumId: string;
  consortiumName: string;
  allRisks: Risk[];
  allActionItems: ActionItem[];
  allMeetings: Meeting[];
  filtersSummary: string[];
  generatedBy: string;
}): ConsortiumReportModel {
  const { consortiumId, consortiumName, allRisks, allActionItems, allMeetings, filtersSummary, generatedBy } = params;
  const risks = allRisks.filter((risk) => consortiumIdsOf(risk.consortium).includes(consortiumId));
  const actionItems = allActionItems.filter((item) => consortiumIdsOf(item.consortium).includes(consortiumId));
  const meetings = allMeetings.filter((meeting) => consortiumIdsOf(meeting.consortium).includes(consortiumId));
  return {
    consortiumId,
    consortiumName,
    filtersSummary,
    risks,
    actionItems,
    meetings,
    generatedAt: new Date(),
    generatedBy,
    briefing: buildConsortiumBriefing(risks, actionItems, meetings),
    statTiles: buildConsortiumStatTiles(risks, actionItems, meetings),
  };
}
