/** Libellés de facturation (utilisables côté client et serveur). */
export const PAYER_TYPES = {
  opco: "OPCO",
  entreprise: "Entreprise",
  cpf: "CPF (Caisse des Dépôts)",
  region: "Région Réunion",
  france_travail: "France Travail",
  apprenant: "Apprenant / particulier",
} as const;
export type PayerType = keyof typeof PAYER_TYPES;

export const INVOICE_STATUSES = {
  brouillon: "Brouillon",
  emise: "Émise",
  en_retard: "En retard",
  payee: "Payée",
  annulee: "Annulée",
} as const;
export type InvoiceStatus = keyof typeof INVOICE_STATUSES;

export function isPayerType(v: string): v is PayerType {
  return v in PAYER_TYPES;
}
