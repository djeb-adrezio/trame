/**
 * Contrat de l'API mobile `/api/v1/*`.
 * Types purs (aucun import) : partagés avec `apps/mobile` via `import type`.
 * Les dates sont des chaînes ISO 8601 ; les jours, « AAAA-MM-JJ » (fuseau Réunion).
 */

export type ApiErrorBody = { error: string; details?: unknown };

export type MobileArea = "apprenant" | "formateur" | "tuteur" | "direction" | "candidat";

/* ---------- /me ---------- */
export type Membership = {
  organizationId: string;
  name: string;
  slug: string;
  role: string;
  roleLabel: string;
  city: string | null;
  type: string;
  active: boolean;
};

export type LearnerProfile = {
  id: string;
  firstName: string;
  lastName: string;
  filStep: string;
  filStepIndex: number;
  filAlert: boolean;
  filAlertReason: string | null;
  formation: { id: string; title: string; slug: string } | null;
  session: { id: string; name: string; endDate: string } | null;
  company: { id: string; name: string; city: string | null } | null;
  tutorName: string | null;
  contractEnd: string | null;
};

export type MeResponse = {
  user: { id: string; name: string; email: string; image: string | null; initials: string };
  org: { id: string; name: string; slug: string; logo: string | null; type: string; city: string | null; tagline: string | null };
  role: string;
  roleLabel: string;
  area: MobileArea;
  memberships: Membership[];
  learner: LearnerProfile | null;
  tutor: { companyName: string; city: string | null; apprentices: number } | null;
  unreadNotifications: number;
  unreadMessages: number;
};

/* ---------- /planning ---------- */
export type AttendanceSummary = { expected: number; present: number; late: number; absent: number; excused: number; unmarked: number };

export type PlanningCourse = {
  id: string;
  title: string;
  module: string | null;
  startsAt: string;
  endsAt: string;
  day: string;
  mode: string; // presentiel | distanciel | entreprise
  status: string; // prevue | annulee | terminee
  room: string | null;
  site: string | null;
  trainerName: string | null;
  sessionName: string;
  /** Statut d'émargement de l'apprenant connecté (null si non émargé). */
  myAttendance: string | null;
  /** Pour le formateur et l'équipe : état de l'émargement. */
  summary?: AttendanceSummary;
  isMine?: boolean;
};

export type PlanningResponse = {
  from: string;
  to: string;
  courses: PlanningCourse[];
  /** Jours en entreprise de l'apprenant (alternance), pour la légende « Entreprise ». */
  companyDays: string[];
  company: { name: string; city: string | null } | null;
};

/* ---------- /attendance ---------- */
export type AbsenceItem = {
  id: string;
  courseId: string;
  courseTitle: string;
  startsAt: string;
  endsAt: string;
  hours: number;
  status: string; // absent | retard | excuse
  justification: string | null;
  justificationStatus: string | null; // en_attente | acceptee | refusee | null
  hasDocument: boolean;
  toJustify: boolean;
};

export type LearnerAttendanceResponse = {
  kind: "apprenant";
  rate: number | null;
  toJustify: number;
  justified: number;
  absences: AbsenceItem[];
};

export type RosterEntry = {
  learnerId: string;
  name: string;
  initials: string;
  status: string | null; // present | retard | absent | excuse | null
  method: string | null;
  signedAt: string | null;
  syncedFromOffline: boolean;
};

export type RosterResponse = {
  kind: "appel";
  course: PlanningCourse;
  roster: RosterEntry[];
  closed: boolean;
};

export type AttendanceSubmitResult = {
  ok: true;
  status: string;
  courseId: string;
  courseTitle: string;
  signedAt: string;
  duplicate: boolean;
};

export type RollCallResult = {
  ok: true;
  saved: number;
  unchanged: number;
  duplicates: number;
  rejected: { learnerId: string; reason: string }[];
  closed: boolean;
};

export type QrResponse = {
  courseId: string;
  payload: string;
  code: string;
  expiresInMs: number;
  size: number;
  /** Matrice du QR, ligne par ligne : « 1 » = module noir. */
  modules: string;
};

/* ---------- /grades ---------- */
export type LearnerGradesResponse = {
  kind: "apprenant";
  average: number | null;
  previousAverage: number | null;
  period: string | null;
  appreciation: string | null;
  blocks: { block: string; average: number | null }[];
  recent: { id: string; title: string; block: string | null; date: string; score: number | null; absent: boolean; outOf: number; coefficient: number; comment: string | null }[];
  exams: { id: string; title: string; date: string; status: string; average: number | null; decision: string | null; mention: string | null; blocks: { block: string; score: number; validated: boolean }[] }[];
  documents: { id: string; title: string; kind: string; createdAt: string }[];
};

export type TrainerEvaluation = {
  id: string;
  title: string;
  block: string | null;
  kind: string;
  coefficient: number;
  outOf: number;
  date: string;
  sessionName: string;
  graded: number;
  total: number;
};

export type TrainerGradesResponse = {
  kind: "formateur";
  evaluations: TrainerEvaluation[];
  evaluation: TrainerEvaluation | null;
  rows: { learnerId: string; name: string; score: number | null; absent: boolean; comment: string | null }[];
};

/* ---------- /documents ---------- */
export type DocumentItem = {
  id: string;
  kind: string;
  kindLabel: string;
  title: string;
  status: string;
  url: string | null;
  hasContent: boolean;
  signedAt: string | null;
  createdAt: string;
  learnerName: string | null;
};

export type LivretSummary = {
  id: string;
  period: string;
  learnerName: string;
  skills: { skill: string; level: number }[];
  evaluated: number;
  total: number;
  tutorComment: string | null;
  tutorName: string | null;
  tutorSignedAt: string | null;
  learnerSignedAt: string | null;
};

export type DocumentsResponse = {
  livret: LivretSummary | null;
  toSign: DocumentItem[];
  recent: DocumentItem[];
  folders: { key: string; label: string; count: number }[];
};

/* ---------- /messages ---------- */
export type ThreadSummary = {
  key: string;
  title: string;
  subtitle: string | null;
  initials: string;
  group: boolean;
  lastBody: string;
  lastAt: string;
  lastFromMe: boolean;
  unread: number;
};

export type ChatMessage = { id: string; body: string; fromName: string; fromMe: boolean; createdAt: string; readAt: string | null };

export type MessagesResponse = { threads: ThreadSummary[] };
export type ThreadResponse = { thread: ThreadSummary; messages: ChatMessage[] };
export type ContactsResponse = { contacts: { userId: string; name: string; roleLabel: string; initials: string }[] };

/* ---------- /notifications ---------- */
export type NotificationItem = { id: string; kind: string; title: string; body: string | null; href: string | null; createdAt: string; read: boolean };
export type NotificationsResponse = { unread: number; items: NotificationItem[] };

/* ---------- /boost ---------- */
export type BoostQuiz = { question: string; options: string[]; answer: number; explanation: string };
export type BoostResponse = {
  answer: string;
  fallback: boolean;
  quiz?: BoostQuiz;
  suggestions?: string[];
  /** Actions proposées par Boost : rien n'est exécuté avant confirmation. */
  proposals?: BoostProposal[];
  /** Liens vers des écrans de l'application web. */
  links?: BoostLink[];
  /** Point d'entrée de confirmation des actions (POST { tool, args }). */
  actionEndpoint?: string;
};

/* ---------- Boost : actions à la volée ---------- */
export type BoostFieldType = "text" | "email" | "tel" | "date" | "time" | "number" | "textarea" | "select";
export type BoostField = {
  key: string;
  label: string;
  /** Valeur envoyée à la confirmation (identifiant pour une référence). */
  value: string;
  /** Libellé lisible de la valeur (nom d'une entreprise, d'une formation…). */
  display?: string;
  type: BoostFieldType;
  options?: { value: string; label: string }[];
  required?: boolean;
  readOnly?: boolean;
  hint?: string;
};
export type BoostProposal = {
  id: string;
  tool: string;
  title: string;
  summary: string;
  fields: BoostField[];
  args: Record<string, string>;
  /** Champs obligatoires encore vides : la carte s'ouvre en mode édition. */
  missing: string[];
  confirmLabel: string;
  /** Formulaire complet de l'application, pour aller plus loin. */
  formHref?: string;
  /** Avertissement non bloquant (ex. un élément du même nom existe déjà). */
  warning?: string;
};
export type BoostLink = { href: string; label: string };
/** Événements du flux NDJSON de l'assistant du back-office (une ligne JSON par événement). */
export type BoostStreamEvent =
  | { t: "text"; d: string }
  | { t: "step"; label: string }
  | { t: "proposal"; p: BoostProposal }
  | { t: "link"; l: BoostLink }
  | { t: "done"; fallback?: boolean }
  | { t: "error"; message: string };
export type BoostActionRequest = { tool: string; args: Record<string, string> };
export type BoostActionResult = { ok: boolean; message: string; href?: string; conflict?: boolean; fieldErrors?: Record<string, string> };

/* ---------- /tutor ---------- */
export type ApprenticeItem = {
  id: string;
  userId: string | null;
  name: string;
  initials: string;
  formation: string | null;
  sessionName: string | null;
  filStep: string;
  filStepIndex: number;
  contractEnd: string | null;
  attendanceRate: number | null;
  average: number | null;
  pendingAbsences: { attendanceId: string; courseTitle: string; startsAt: string; endsAt: string }[];
  week: { day: string; label: string; place: "C" | "E" | null; today: boolean }[];
  livret: { id: string | null; period: string; toEvaluate: number; signed: boolean } | null;
  nextCourse: { title: string; startsAt: string } | null;
};

export type TutorApprenticesResponse = {
  company: { name: string; city: string | null } | null;
  apprentices: ApprenticeItem[];
};

export type TutorLivretResponse = {
  learner: { id: string; name: string };
  entry: { id: string | null; period: string; activities: string | null; tutorComment: string | null; tutorSignedAt: string | null };
  skills: { skill: string; level: number }[];
};

/* ---------- /direction ---------- */
export type DirectionWidget = { id: string; type: string; size: "s" | "m" | "l" };

export type DirectionKpiResponse = {
  orgName: string;
  siteLabel: string | null;
  kpis: {
    activeLearners: number;
    newThisYear: number;
    attendanceWeek: number | null;
    contractsToDeposit: number;
    contractsLate: number;
    qualiopi: number | null;
    nextAudit: string | null;
    atRisk: number;
  };
  absenceAlerts: { learnerId: string; name: string; sessionName: string | null; count: number }[];
  widgets: DirectionWidget[];
};

export type ValidationItem = {
  id: string;
  kind: "absence" | "contrat" | "document";
  title: string;
  who: string;
  detail: string;
  boostHint: string | null;
  createdAt: string;
};

export type ValidationsResponse = { items: ValidationItem[] };

/* ---------- /cyclone ---------- */
export type CycloneResponse = {
  alert: { id: string; level: string; name: string | null; message: string; startsAt: string; endsAt: string | null } | null;
  impact: { date: string; courses: number; learners: number; trainers: number; employers: number; recipients: number } | null;
};

/* ---------- /public ---------- */
export type PublicFormation = {
  id: string;
  slug: string;
  title: string;
  subtitle: string | null;
  kind: string;
  domain: string;
  level: number | null;
  levelLabel: string | null;
  rncpCode: string | null;
  certifier: string | null;
  durationHours: number | null;
  durationLabel: string | null;
  rhythm: string | null;
  objectives: string[];
  prerequisites: string | null;
  audience: string | null;
  programme: { title: string; hours?: number; skills: string[] }[];
  methods: string | null;
  evaluationMethods: string | null;
  accessDelay: string | null;
  accessibility: string | null;
  outcomes: string | null;
  priceCents: number | null;
  priceLabel: string | null;
  fundings: string[];
  cpf: boolean;
  cities: string[];
  indicators: { reussite?: number; satisfaction?: number; insertion?: number; abandon?: number; annee?: number } | null;
  featured: boolean;
  nextSession: { id: string; name: string; startDate: string; city: string | null; placesLeft: number } | null;
};

export type PublicCatalogueResponse = {
  org: { name: string; slug: string; city: string | null; tagline: string | null; phone: string | null; email: string | null; handicapReferent: string | null };
  formations: PublicFormation[];
};

export type PreRegistrationResponse = { ok: true; already: boolean; formationTitle: string; orgName: string };
