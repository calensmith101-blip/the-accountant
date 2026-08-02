import { doc, getDoc } from 'firebase/firestore'
import { db, userCollectionPath } from '@/lib/firebase/client'

export const SETTINGS_LOCAL_KEY = 'the_accountant_business_settings_v1'

export const DEFAULT_INVOICE_PAYMENT_DETAILS = `Payment is due within 7 days of invoice date. Please pay via bank transfer.\n\nExample: Bank: Your bank name\nBSB: 000-000\nAccount: 1234 5678\nReference: Invoice number`
export const DEFAULT_INVOICE_NOTES = `Thank you for your business. Please contact us if anything on this invoice needs clarification.`
export const DEFAULT_QUOTE_TERMS = `This quote is valid for 14 days unless stated otherwise. Acceptance of this quote confirms approval to proceed with the listed works.`
export const DEFAULT_QUOTE_DISCLAIMER = `Final pricing may change if hidden damage, extra parts, poor access, unavailable parts or extra work is found. Any changes will be discussed before proceeding.`
export const DEFAULT_QUOTE_ADDITIONAL_NOTES = `Parts and materials are subject to supplier availability. Booking times are confirmed once the quote is accepted.`

export const defaultBusinessSettings = {
  businessName: '',
  accountName: '',
  phone: '',
  email: '',
  abn: '',
  licenceNumber: '',
  address: '',
  bsb: '',
  accountNumber: '',
  hourlyRate: 70,
  petletHourlyRate: 60,
  petletBillToName: 'Demo Client Accounts',
  petletBillToEmail: 'accounts@example.com',
  petletInvoicePrefix: 'PL',
  taxSetAsidePercent: 25,
  gstRegistered: false,
  atoKmRate: 0.88,
  invoiceDefaultPaymentDetails: DEFAULT_INVOICE_PAYMENT_DETAILS,
  invoiceDefaultNotes: DEFAULT_INVOICE_NOTES,
  quoteDefaultTerms: DEFAULT_QUOTE_TERMS,
  quoteDefaultDisclaimer: DEFAULT_QUOTE_DISCLAIMER,
  quoteDefaultAdditionalNotes: DEFAULT_QUOTE_ADDITIONAL_NOTES,
  defaultPaymentTerms: DEFAULT_INVOICE_PAYMENT_DETAILS,
  defaultDisclaimer: DEFAULT_QUOTE_DISCLAIMER,
  defaultAdditionalNotes: DEFAULT_QUOTE_ADDITIONAL_NOTES,
}

export type BusinessSettings = typeof defaultBusinessSettings & Record<string, any>

export function normalizeBusinessSettings(raw?: any): BusinessSettings {
  const legacyTerms = raw?.defaultPaymentTerms
  const invoicePaymentDetails = raw?.invoiceDefaultPaymentDetails || raw?.defaultInvoicePaymentDetails || legacyTerms || DEFAULT_INVOICE_PAYMENT_DETAILS
  const invoiceNotes = raw?.invoiceDefaultNotes || raw?.defaultInvoiceNotes || DEFAULT_INVOICE_NOTES
  const quoteTerms = raw?.quoteDefaultTerms || raw?.defaultQuoteTerms || legacyTerms || DEFAULT_QUOTE_TERMS
  const quoteDisclaimer = raw?.quoteDefaultDisclaimer || raw?.defaultQuoteDisclaimer || raw?.defaultDisclaimer || DEFAULT_QUOTE_DISCLAIMER
  const quoteAdditionalNotes = raw?.quoteDefaultAdditionalNotes || raw?.defaultQuoteAdditionalNotes || raw?.defaultAdditionalNotes || DEFAULT_QUOTE_ADDITIONAL_NOTES
  const businessName = raw?.businessName || raw?.companyName || raw?.tradingName || ''
  const abn = raw?.abn || raw?.ABN || raw?.businessAbn || raw?.businessABN || ''
  const licenceNumber = raw?.licenceNumber || raw?.licenseNumber || raw?.businessLicence || raw?.contractorNumber || ''
  const phone = raw?.phone || raw?.businessPhone || raw?.contactPhone || ''
  const email = raw?.email || raw?.businessEmail || raw?.contactEmail || ''
  const address = raw?.address || raw?.businessAddress || raw?.contactAddress || ''
  return {
    ...defaultBusinessSettings,
    ...(raw || {}),
    businessName,
    abn,
    licenceNumber,
    phone,
    email,
    address,
    invoiceDefaultPaymentDetails: invoicePaymentDetails,
    invoiceDefaultNotes: invoiceNotes,
    quoteDefaultTerms: quoteTerms,
    quoteDefaultDisclaimer: quoteDisclaimer,
    quoteDefaultAdditionalNotes: quoteAdditionalNotes,
    defaultPaymentTerms: invoicePaymentDetails,
    defaultDisclaimer: quoteDisclaimer,
    defaultAdditionalNotes: quoteAdditionalNotes,
  }
}

export function readLocalBusinessSettings(): BusinessSettings | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = JSON.parse(window.localStorage.getItem(SETTINGS_LOCAL_KEY) || 'null')
    return raw ? normalizeBusinessSettings(raw) : null
  } catch {
    return null
  }
}

export function writeLocalBusinessSettings(values: any) {
  if (typeof window === 'undefined') return
  window.localStorage.setItem(SETTINGS_LOCAL_KEY, JSON.stringify(values))
}

export async function loadBusinessSettings(uid?: string | null): Promise<BusinessSettings> {
  let settings: BusinessSettings = normalizeBusinessSettings(readLocalBusinessSettings() || {})
  if (!uid) return settings
  try {
    const snap = await getDoc(doc(db, userCollectionPath(uid, 'settings'), 'business'))
    if (snap.exists()) settings = normalizeBusinessSettings({ ...settings, ...snap.data() })
  } catch (err) {
    console.warn('Business settings load failed', err)
  }
  return settings
}