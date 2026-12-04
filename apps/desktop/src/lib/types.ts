/** Types partagés avec le processus Rust (voir src-tauri/src/state.rs et commands.rs). */

export type LicenceStatus = "actif" | "revoque" | "suspendu" | "expire" | "verification_requise" | "inactif";
export type Layout = "full" | "bar";

export type DeviceInfo = { id: string; hostname: string; os: string; appVersion: string };
export type OrgInfo = { id: string; name: string; slug: string };
export type LicenceInfo = {
  plan: string;
  planLabel: string;
  expiresAt: string | null;
  maxActivations?: number | null;
  activeDevices?: number | null;
};
export type PackSummary = {
  generatedAt: string | null;
  expiresAt: string | null;
  fetchedMs: number | null;
  courses: number;
  learners: number;
  userName: string | null;
};
export type WebSession = {
  userName: string | null;
  initials: string | null;
  email: string | null;
  role: string | null;
  roleLabel: string | null;
  orgName: string | null;
  orgId: string | null;
  unreadNotifications: number | null;
  unreadMessages: number | null;
};

export type Snapshot = {
  appVersion: string;
  defaultServerUrl: string;
  serverUrl: string | null;
  activated: boolean;
  keyHint: string | null;
  device: DeviceInfo;
  deviceName: string | null;
  org: OrgInfo | null;
  licence: LicenceInfo | null;
  licenceStatus: LicenceStatus;
  licenceMessage: string | null;
  activatedAtMs: number | null;
  lastCheckMs: number | null;
  lastCheckOkMs: number | null;
  online: boolean;
  onlineKnown: boolean;
  pending: number;
  rejected: number;
  lastSyncMs: number | null;
  lastSyncMessage: string | null;
  pack: PackSummary | null;
  webSession: WebSession | null;
  layout: Layout;
  update: UpdateInfo;
};

/** Mises à jour de l'application (voir src-tauri/src/updates.rs). */
export type UpdatePhase = "idle" | "checking" | "available" | "downloading" | "ready" | "installing";
export type UpdateInfo = {
  /** faux dans une compilation de développement : la recherche marche, l'installation non */
  canInstall: boolean;
  phase: UpdatePhase;
  currentVersion: string;
  version: string | null;
  notes: string | null;
  date: string | null;
  downloaded: number;
  total: number | null;
  error: string | null;
  errorCode: string | null;
  lastCheckMs: number | null;
  autoInstall: boolean;
};

/** Erreur renvoyée par une commande Rust (`ApiError`). */
export type ApiError = { status: number; code: string; message: string; extra?: Record<string, unknown> };

export type AttendanceStatus = "present" | "absent" | "retard" | "excuse";

export type PackCourse = {
  id: string;
  title: string;
  module: string | null;
  sessionId: string;
  sessionName: string;
  formationTitle: string | null;
  trainerName: string | null;
  roomName: string | null;
  siteName: string | null;
  siteCity: string | null;
  startsAt: string;
  endsAt: string;
  mode: string;
  status: string;
  learnerIds: string[];
};
export type PackLearner = { id: string; firstName: string; lastName: string; disability: boolean };
export type PackAttendance = { courseId: string; learnerId: string; status: AttendanceStatus; method: string | null; signedAt: string | null };
export type OfflinePack = {
  generatedAt: string;
  expiresAt: string;
  period: { from: string; to: string; days: number };
  organization: OrgInfo | null;
  user: { id: string; name: string; role: string; ownCoursesOnly: boolean };
  courses: PackCourse[];
  learners: PackLearner[];
  attendance: PackAttendance[];
};
export type Mark = {
  clientId: string;
  courseId: string;
  learnerId: string;
  status: AttendanceStatus;
  signedAt: string;
  justification?: string | null;
  state: "pending" | "synced" | "rejected";
  message?: string | null;
};
export type OfflineData = {
  pack: OfflinePack | null;
  fetchedMs: number | null;
  marks: Mark[];
  lastSyncMs: number | null;
  lastSyncMessage: string | null;
};
export type SyncReport = { sent: number; synced: number; rejected: number; pending: number; message: string };
