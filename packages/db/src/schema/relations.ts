import { relations } from "drizzle-orm";
import { member, organization, session, user } from "./auth";
import {
  application, attendance, company, contract, course, document, evaluation, examResult, examSession, filEvent,
  formation, grade, invoice, jobOffer, learner, licence, licenceActivation, livretEntry, platformInvoice, room, site,
  supportMessage, supportTicket, tenant, trainingSession, tutor,
} from "./domain";

export const userRelations = relations(user, ({ many }) => ({
  members: many(member),
  sessions: many(session),
}));

export const organizationRelations = relations(organization, ({ one, many }) => ({
  tenant: one(tenant, { fields: [organization.id], references: [tenant.id] }),
  members: many(member),
  sites: many(site),
  formations: many(formation),
  licences: many(licence),
}));

export const memberRelations = relations(member, ({ one }) => ({
  organization: one(organization, { fields: [member.organizationId], references: [organization.id] }),
  user: one(user, { fields: [member.userId], references: [user.id] }),
}));

export const tenantRelations = relations(tenant, ({ one }) => ({
  organization: one(organization, { fields: [tenant.id], references: [organization.id] }),
}));

export const siteRelations = relations(site, ({ one, many }) => ({
  organization: one(organization, { fields: [site.organizationId], references: [organization.id] }),
  rooms: many(room),
}));

export const roomRelations = relations(room, ({ one }) => ({ site: one(site, { fields: [room.siteId], references: [site.id] }) }));

export const licenceRelations = relations(licence, ({ one, many }) => ({
  organization: one(organization, { fields: [licence.organizationId], references: [organization.id] }),
  activations: many(licenceActivation),
}));

export const licenceActivationRelations = relations(licenceActivation, ({ one }) => ({
  licence: one(licence, { fields: [licenceActivation.licenceId], references: [licence.id] }),
}));

export const platformInvoiceRelations = relations(platformInvoice, ({ one }) => ({
  organization: one(organization, { fields: [platformInvoice.organizationId], references: [organization.id] }),
}));

export const supportTicketRelations = relations(supportTicket, ({ one, many }) => ({
  organization: one(organization, { fields: [supportTicket.organizationId], references: [organization.id] }),
  messages: many(supportMessage),
}));

export const supportMessageRelations = relations(supportMessage, ({ one }) => ({
  ticket: one(supportTicket, { fields: [supportMessage.ticketId], references: [supportTicket.id] }),
}));

export const formationRelations = relations(formation, ({ one, many }) => ({
  organization: one(organization, { fields: [formation.organizationId], references: [organization.id] }),
  sessions: many(trainingSession),
  jobOffers: many(jobOffer),
}));

export const trainingSessionRelations = relations(trainingSession, ({ one, many }) => ({
  formation: one(formation, { fields: [trainingSession.formationId], references: [formation.id] }),
  site: one(site, { fields: [trainingSession.siteId], references: [site.id] }),
  learners: many(learner),
  courses: many(course),
  evaluations: many(evaluation),
}));

export const companyRelations = relations(company, ({ many }) => ({
  tutors: many(tutor),
  learners: many(learner),
  jobOffers: many(jobOffer),
}));

export const tutorRelations = relations(tutor, ({ one }) => ({
  company: one(company, { fields: [tutor.companyId], references: [company.id] }),
}));

export const learnerRelations = relations(learner, ({ one, many }) => ({
  formation: one(formation, { fields: [learner.formationId], references: [formation.id] }),
  session: one(trainingSession, { fields: [learner.sessionId], references: [trainingSession.id] }),
  company: one(company, { fields: [learner.companyId], references: [company.id] }),
  tutor: one(tutor, { fields: [learner.tutorId], references: [tutor.id] }),
  applications: many(application),
  contracts: many(contract),
  attendances: many(attendance),
  grades: many(grade),
  documents: many(document),
  events: many(filEvent),
  livret: many(livretEntry),
  examResults: many(examResult),
}));

export const filEventRelations = relations(filEvent, ({ one }) => ({
  learner: one(learner, { fields: [filEvent.learnerId], references: [learner.id] }),
}));

export const applicationRelations = relations(application, ({ one }) => ({
  learner: one(learner, { fields: [application.learnerId], references: [learner.id] }),
  formation: one(formation, { fields: [application.formationId], references: [formation.id] }),
  session: one(trainingSession, { fields: [application.sessionId], references: [trainingSession.id] }),
}));

export const jobOfferRelations = relations(jobOffer, ({ one }) => ({
  company: one(company, { fields: [jobOffer.companyId], references: [company.id] }),
  formation: one(formation, { fields: [jobOffer.formationId], references: [formation.id] }),
}));

export const contractRelations = relations(contract, ({ one }) => ({
  learner: one(learner, { fields: [contract.learnerId], references: [learner.id] }),
  company: one(company, { fields: [contract.companyId], references: [company.id] }),
  tutor: one(tutor, { fields: [contract.tutorId], references: [tutor.id] }),
}));

export const invoiceRelations = relations(invoice, ({ one }) => ({
  contract: one(contract, { fields: [invoice.contractId], references: [contract.id] }),
  learner: one(learner, { fields: [invoice.learnerId], references: [learner.id] }),
}));

export const courseRelations = relations(course, ({ one, many }) => ({
  session: one(trainingSession, { fields: [course.sessionId], references: [trainingSession.id] }),
  room: one(room, { fields: [course.roomId], references: [room.id] }),
  attendances: many(attendance),
}));

export const attendanceRelations = relations(attendance, ({ one }) => ({
  course: one(course, { fields: [attendance.courseId], references: [course.id] }),
  learner: one(learner, { fields: [attendance.learnerId], references: [learner.id] }),
}));

export const evaluationRelations = relations(evaluation, ({ one, many }) => ({
  session: one(trainingSession, { fields: [evaluation.sessionId], references: [trainingSession.id] }),
  grades: many(grade),
}));

export const gradeRelations = relations(grade, ({ one }) => ({
  evaluation: one(evaluation, { fields: [grade.evaluationId], references: [evaluation.id] }),
  learner: one(learner, { fields: [grade.learnerId], references: [learner.id] }),
}));

export const examSessionRelations = relations(examSession, ({ one, many }) => ({
  trainingSession: one(trainingSession, { fields: [examSession.trainingSessionId], references: [trainingSession.id] }),
  results: many(examResult),
}));

export const examResultRelations = relations(examResult, ({ one }) => ({
  examSession: one(examSession, { fields: [examResult.examSessionId], references: [examSession.id] }),
  learner: one(learner, { fields: [examResult.learnerId], references: [learner.id] }),
}));

export const documentRelations = relations(document, ({ one }) => ({
  learner: one(learner, { fields: [document.learnerId], references: [learner.id] }),
}));

export const livretEntryRelations = relations(livretEntry, ({ one }) => ({
  learner: one(learner, { fields: [livretEntry.learnerId], references: [learner.id] }),
}));
