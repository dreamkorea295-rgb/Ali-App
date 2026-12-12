export type Language = 'en' | 'si';

export type ActivityType = 'seen' | 'moving' | 'damaging_property';

export type ReportStatus = 'pending' | 'approved' | 'rejected';

export interface UserProfile {
  id: string;
  username: string;
  fullName: string;
  role: 'member' | 'admin';
  adminSeatTitle: string;
  adminSeatKey: string;
  createdAt: string;
}

export interface BootstrapSeat {
  seatKey: string;
  titleEn: string;
  titleSi: string;
  claimed: boolean;
  username: string | null;
}

export interface BootstrapStatus {
  requiresSetupPasscode: boolean;
  activeAdminCount: number;
  minimumRequiredAdmins: number;
  seats: BootstrapSeat[];
}

export interface SightingReport {
  id: string;
  reporterId: string;
  reporterUsername: string;
  locationText: string;
  observedAt: string;
  activity: ActivityType;
  photoUrl: string | null;
  status: ReportStatus;
  reviewedByUsername: string | null;
  reviewNote: string;
  reviewedAt: string | null;
  createdAt: string;
}

export interface VerifiedAlert {
  id: string;
  reportId: string;
  locationText: string;
  observedAt: string;
  activity: ActivityType;
  photoUrl: string | null;
  reviewNote: string;
  verifiedByUsername: string;
  verifiedAt: string;
}
