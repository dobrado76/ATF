export interface EngagementLike {
  id: string;
  providerId?: string;
  status?: string;
  contractAmount?: number;
  startDate?: string;
  endDate?: string;
}

export interface SubmissionLike {
  id: string;
  engagementId?: string;
  status?: string;
}

export interface PaymentLike {
  id: string;
  engagementId?: string;
  status?: string;
  amount?: number;
}

export interface ProviderPerformance {
  providerId: string;
  engagements: number;
  activeEngagements: number;
  completedEngagements: number;
  totalContractValue: number;
  totalPaid: number;
  submissions: number;
  acceptedSubmissions: number;
  rejectedSubmissions: number;
  /** Accepted / (accepted + rejected); null when no decisive reviews. */
  acceptanceRate: number | null;
  /** On-time completion proxy: completed engagements / total engagements. */
  completionRate: number | null;
}

export function providerAnalytics(
  providerId: string,
  engagements: EngagementLike[],
  submissions: SubmissionLike[],
  payments: PaymentLike[],
): ProviderPerformance {
  const myEngagements = engagements.filter((e) => e.providerId === providerId);
  const engagementIds = new Set(myEngagements.map((e) => e.id));
  const mySubmissions = submissions.filter((s) => s.engagementId && engagementIds.has(s.engagementId));
  const myPayments = payments.filter((p) => p.engagementId && engagementIds.has(p.engagementId));

  const completed = myEngagements.filter((e) => e.status === 'completed').length;
  const active = myEngagements.filter((e) => e.status === 'active').length;
  const accepted = mySubmissions.filter((s) => s.status === 'accepted').length;
  const rejected = mySubmissions.filter((s) => s.status === 'rejected').length;

  const totalContractValue = myEngagements.reduce((sum, e) => sum + (e.contractAmount ?? 0), 0);
  const totalPaid = myPayments
    .filter((p) => p.status === 'paid')
    .reduce((sum, p) => sum + (p.amount ?? 0), 0);

  return {
    providerId,
    engagements: myEngagements.length,
    activeEngagements: active,
    completedEngagements: completed,
    totalContractValue,
    totalPaid,
    submissions: mySubmissions.length,
    acceptedSubmissions: accepted,
    rejectedSubmissions: rejected,
    acceptanceRate: accepted + rejected > 0 ? Number((accepted / (accepted + rejected)).toFixed(3)) : null,
    completionRate: myEngagements.length > 0 ? Number((completed / myEngagements.length).toFixed(3)) : null,
  };
}
