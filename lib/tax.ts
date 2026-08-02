export const TAX_INCOME_CATEGORIES = [
  'Business invoices', 'PetLet / subcontracting', 'Cash income', 'Employment income',
  'Allowances', 'Bank interest', 'Government payments', 'Sale of business assets',
  'Refunds / reimbursements', 'Other income', 'Owner contribution (not income)',
]

export const TAX_DEDUCTION_CATEGORIES = [
  'Materials used on jobs', 'Uncharged / wasted materials', 'Tools & equipment',
  'Tool repairs & maintenance', 'Protective clothing / PPE', 'Eligible laundry',
  'Licences / registrations / permits', 'Training & education', 'Professional fees / union',
  'Insurance / public liability', 'Vehicle / fuel / rego / servicing', 'Parking / tolls',
  'Business travel / accommodation', 'Phone & internet', 'Computer equipment',
  'Software / subscriptions', 'Websites / domains / hosting', 'Advertising / marketing',
  'Printing / stationery / office', 'Bank / merchant fees', 'Accounting / tax agent',
  'Legal expenses', 'Home office', 'Rent / workspace', 'Interest / finance costs',
  'Bad debts', 'Donations', 'Other deduction', 'Private / non-deductible',
]

export const TAX_EVIDENCE_TYPES = [
  'Receipt / tax invoice', 'Income statement', 'Bank statement', 'Contract / agreement',
  'Vehicle logbook evidence', 'Odometer photo', 'Asset warranty / serial proof',
  'Calculation / business-use evidence', 'Other supporting document',
]

export function financialYearForDate(value: string | Date = new Date()) {
  const d = typeof value === 'string' ? new Date(`${value.slice(0, 10)}T12:00:00`) : value
  const y = d.getFullYear()
  const startYear = d.getMonth() >= 6 ? y : y - 1
  return `${startYear}-${String(startYear + 1).slice(-2)}`
}

export function financialYearRange(label: string) {
  const startYear = Number(label.split('-')[0])
  return { start: `${startYear}-07-01`, end: `${startYear + 1}-06-30`, label }
}

export function financialYearOptions(count = 7) {
  const now = new Date()
  const currentStart = now.getMonth() >= 6 ? now.getFullYear() : now.getFullYear() - 1
  return Array.from({ length: count }, (_, i) => `${currentStart - i}-${String(currentStart - i + 1).slice(-2)}`)
}
