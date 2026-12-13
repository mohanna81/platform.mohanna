import { Risk } from '@/lib/api/services/risks';
import { ActionItem } from '@/lib/api/services/actionitems';
import { Meeting } from '@/lib/api/services/meetings';
import { ReportEntityType } from './types';
import { riskHighPriority } from './riskData';
import { isActionItemOverdue } from './actionItemData';

/** Count occurrences of a key, dropping empty/undefined. */
function tally(values: Array<string | undefined | null>): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const value of values) {
    if (!value) continue;
    counts[value] = (counts[value] || 0) + 1;
  }
  return counts;
}

function topEntry(counts: Record<string, number>): { key: string; count: number } | null {
  let best: { key: string; count: number } | null = null;
  for (const [key, count] of Object.entries(counts)) {
    if (!best || count > best.count) best = { key, count };
  }
  return best;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

export interface RiskStats {
  total: number;
  byStatus: Record<string, number>;
  highPriorityCount: number;
  triggeredCount: number;
  rejectedCount: number;
  topCategory: { key: string; count: number } | null;
}

export function buildRiskStats(items: Risk[]): RiskStats {
  return {
    total: items.length,
    byStatus: tally(items.map((r) => r.status)),
    highPriorityCount: items.filter(riskHighPriority).length,
    triggeredCount: items.filter((r) => r.triggerStatus === 'Triggered').length,
    rejectedCount: items.filter((r) => r.status === 'Rejected').length,
    topCategory: topEntry(tally(items.map((r) => r.category))),
  };
}

export interface ActionItemStats {
  total: number;
  byStatus: Record<string, number>;
  overdueCount: number;
  completeCount: number;
}

export function buildActionItemStats(items: ActionItem[]): ActionItemStats {
  return {
    total: items.length,
    byStatus: tally(items.map((a) => a.status)),
    overdueCount: items.filter(isActionItemOverdue).length,
    completeCount: items.filter((a) => a.status === 'Complete').length,
  };
}

export interface MeetingStats {
  total: number;
  byStatus: Record<string, number>;
  byType: Record<string, number>;
  upcomingCount: number;
  pastCount: number;
}

export function buildMeetingStats(items: Meeting[]): MeetingStats {
  const now = Date.now();
  return {
    total: items.length,
    byStatus: tally(items.map((m) => m.status)),
    byType: tally(items.map((m) => m.meetingType)),
    upcomingCount: items.filter((m) => new Date(m.date).getTime() >= now).length,
    pastCount: items.filter((m) => new Date(m.date).getTime() < now).length,
  };
}

function composeRiskBriefing(stats: RiskStats): string {
  const sentences: string[] = [];
  sentences.push(`This report covers ${plural(stats.total, 'risk')} across the selected scope.`);

  const priorityClauses: string[] = [];
  if (stats.highPriorityCount > 0) {
    priorityClauses.push(`${plural(stats.highPriorityCount, 'risk')} classified high priority (likelihood x severity >= 10)`);
  }
  if (stats.triggeredCount > 0) {
    priorityClauses.push(`${plural(stats.triggeredCount, 'risk')} currently Triggered`);
  }
  if (priorityClauses.length > 0) {
    sentences.push(`${priorityClauses.join(', including ')}.`);
  }

  if (stats.topCategory) {
    sentences.push(`The most represented category is ${stats.topCategory.key} (${plural(stats.topCategory.count, 'risk')}).`);
  }

  const pending = stats.byStatus['Pending'] || 0;
  const statusClauses: string[] = [];
  if (pending > 0) statusClauses.push(`${plural(pending, 'risk')} remain pending review`);
  if (stats.rejectedCount > 0) statusClauses.push(`${plural(stats.rejectedCount, 'risk')} were rejected`);
  if (statusClauses.length > 0) {
    sentences.push(`${statusClauses.join(', and ')}.`);
  }

  return sentences.join(' ');
}

function composeActionItemBriefing(stats: ActionItemStats): string {
  const sentences: string[] = [];
  sentences.push(`This report covers ${plural(stats.total, 'action item')} across the selected scope.`);

  if (stats.overdueCount > 0) {
    const verb = stats.overdueCount === 1 ? 'is' : 'are';
    const possessive = stats.overdueCount === 1 ? 'its' : 'their';
    sentences.push(`${plural(stats.overdueCount, 'item')} ${verb} past ${possessive} implementation date and considered at risk.`);
  }

  const inProgress = stats.byStatus['In Progress'] || 0;
  const atRisk = stats.byStatus['At Risk'] || 0;
  const progressClauses: string[] = [];
  if (inProgress > 0) progressClauses.push(`${plural(inProgress, 'item')} in progress`);
  if (atRisk > 0) progressClauses.push(`${plural(atRisk, 'item')} flagged at risk`);
  if (stats.completeCount > 0) progressClauses.push(`${plural(stats.completeCount, 'item')} complete`);
  if (progressClauses.length > 0) {
    sentences.push(`Of these, ${progressClauses.join(', ')}.`);
  }

  return sentences.join(' ');
}

function composeMeetingBriefing(stats: MeetingStats): string {
  const sentences: string[] = [];
  sentences.push(`This report covers ${plural(stats.total, 'meeting')} across the selected scope.`);

  const timeClauses: string[] = [];
  if (stats.upcomingCount > 0) timeClauses.push(`${plural(stats.upcomingCount, 'meeting')} upcoming`);
  if (stats.pastCount > 0) timeClauses.push(`${plural(stats.pastCount, 'meeting')} already held`);
  if (timeClauses.length > 0) sentences.push(`${timeClauses.join(' and ')}.`);

  const topType = topEntry(stats.byType);
  if (topType) {
    sentences.push(`Most are ${topType.key.toLowerCase()} meetings (${plural(topType.count, 'meeting')}).`);
  }

  const cancelled = stats.byStatus['Cancelled'] || 0;
  if (cancelled > 0) {
    sentences.push(`${plural(cancelled, 'meeting')} were cancelled.`);
  }

  return sentences.join(' ');
}

export function composeBriefing(type: ReportEntityType, stats: RiskStats | ActionItemStats | MeetingStats): string {
  if (type === 'risk') return composeRiskBriefing(stats as RiskStats);
  if (type === 'actionItem') return composeActionItemBriefing(stats as ActionItemStats);
  return composeMeetingBriefing(stats as MeetingStats);
}

export interface StatTile {
  label: string;
  value: number;
}

/** A short, fixed set of headline numbers per type, rendered as tiles above
 *  the briefing paragraph in both the preview modal and the PDF. */
export function buildStatTiles(type: ReportEntityType, stats: RiskStats | ActionItemStats | MeetingStats): StatTile[] {
  if (type === 'risk') {
    const s = stats as RiskStats;
    return [
      { label: 'Total', value: s.total },
      { label: 'High Priority', value: s.highPriorityCount },
      { label: 'Triggered', value: s.triggeredCount },
      { label: 'Pending Review', value: s.byStatus['Pending'] || 0 },
    ];
  }
  if (type === 'actionItem') {
    const s = stats as ActionItemStats;
    return [
      { label: 'Total', value: s.total },
      { label: 'Overdue', value: s.overdueCount },
      { label: 'In Progress', value: s.byStatus['In Progress'] || 0 },
      { label: 'Complete', value: s.completeCount },
    ];
  }
  const s = stats as MeetingStats;
  return [
    { label: 'Total', value: s.total },
    { label: 'Upcoming', value: s.upcomingCount },
    { label: 'Past', value: s.pastCount },
    { label: 'Cancelled', value: s.byStatus['Cancelled'] || 0 },
  ];
}

export function buildStats(type: ReportEntityType, items: Risk[] | ActionItem[] | Meeting[]): RiskStats | ActionItemStats | MeetingStats {
  if (type === 'risk') return buildRiskStats(items as Risk[]);
  if (type === 'actionItem') return buildActionItemStats(items as ActionItem[]);
  return buildMeetingStats(items as Meeting[]);
}

export function buildConsortiumStatTiles(risks: Risk[], actionItems: ActionItem[], meetings: Meeting[]): StatTile[] {
  return [
    { label: 'Risks', value: risks.length },
    { label: 'Action Items', value: actionItems.length },
    { label: 'Meetings', value: meetings.length },
    { label: 'Overdue Items', value: actionItems.filter(isActionItemOverdue).length },
  ];
}

export function buildConsortiumBriefing(risks: Risk[], actionItems: ActionItem[], meetings: Meeting[]): string {
  const riskStats = buildRiskStats(risks);
  const actionItemStats = buildActionItemStats(actionItems);
  const meetingStats = buildMeetingStats(meetings);

  const parts: string[] = [];
  parts.push(
    `This consortium report bundles ${plural(riskStats.total, 'risk')}, ${plural(actionItemStats.total, 'action item')}, and ${plural(meetingStats.total, 'meeting')}.`
  );
  if (riskStats.total > 0) parts.push(composeRiskBriefing(riskStats));
  if (actionItemStats.total > 0) parts.push(composeActionItemBriefing(actionItemStats));
  if (meetingStats.total > 0) parts.push(composeMeetingBriefing(meetingStats));
  return parts.join(' ');
}
