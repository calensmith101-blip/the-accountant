export type DemoUser = {
  uid: string
  email: string
  displayName: string
}

export const DEMO_USER: DemoUser = {
  uid: 'demo-user-the-accountant',
  email: 'demo.user@example.com',
  displayName: 'Demo User',
}

export const demoBusinessSettings = {
  businessName: 'Demo Property Services',
  accountName: 'Demo Property Services',
  phone: '0400 000 000',
  email: 'hello@example.com',
  abn: '00 000 000 000',
  licenceNumber: 'DEMO-0000',
  address: 'Demo suburb, SA',
  bsb: '000-000',
  accountNumber: '000000000',
  hourlyRate: 70,
  taxSetAsidePercent: 25,
  gstRegistered: false,
  atoKmRate: 0.88,
  invoiceDefaultPaymentDetails: 'Demo only: payment details are disabled in the trial.',
  invoiceDefaultNotes: 'Demo invoice only. No real invoice has been created or saved.',
  quoteDefaultTerms: 'Demo quote only. Nothing entered here is saved after refresh.',
  quoteDefaultDisclaimer: 'Final pricing may change after inspection. Demo data is not real customer data.',
  quoteDefaultAdditionalNotes: 'Use this demo to explore the workflow without entering real personal details.',
}

const today = new Date()
const isoDate = (offsetDays = 0) => {
  const d = new Date(today)
  d.setDate(d.getDate() + offsetDays)
  return d.toISOString().slice(0, 10)
}
const isoDateTime = (offsetDays = 0, hour = 9) => `${isoDate(offsetDays)}T${String(hour).padStart(2, '0')}:00`

export const demoCollections: Record<string, any[]> = {
  customers: [
    { id: 'cust-1', name: 'Morgan Lee', customerName: 'Morgan Lee', phone: '0400 111 222', email: 'morgan@example.com', address: '12 Sample Street', suburb: 'Demo Park', notes: 'Prefers text updates.' },
    { id: 'cust-2', name: 'Taylor Brown', customerName: 'Taylor Brown', phone: '0400 333 444', email: 'taylor@example.com', address: '8 Example Avenue', suburb: 'Trial Bay', notes: 'Gate code removed for demo.' },
    { id: 'cust-3', name: 'Jordan Smith', customerName: 'Jordan Smith', phone: '0400 555 666', email: 'jordan@example.com', address: '44 Preview Road', suburb: 'Mockvale', notes: 'Has multiple small jobs grouped together.' },
  ],
  jobs: [
    {
      id: 'job-1', jobNumber: 'J-1001', jobTitle: 'Replace damaged internal door', title: 'Replace damaged internal door',
      customerName: 'Morgan Lee', customerPhone: '0400 111 222', customerEmail: 'morgan@example.com', clientId: 'cust-1',
      siteAddress: '12 Sample Street, Demo Park', address: '12 Sample Street, Demo Park', jobDescription: 'Measure, supply and install a replacement internal hollow-core door. Painting excluded in demo quote.',
      status: 'quoted', priority: 'normal', startDate: isoDate(2), dueDate: isoDate(12), workspaceId: 'my-business',
      totalQuoted: 485, totalInvoiced: 0, totalPaid: 0, totalMaterials: 185, totalLabour: 280, balanceDue: 0,
      createdAt: isoDate(-6), updatedAt: isoDate(-1),
    },
    {
      id: 'job-2', jobNumber: 'J-1002', jobTitle: 'TV wall mount and cable tidy', title: 'TV wall mount and cable tidy',
      customerName: 'Taylor Brown', customerPhone: '0400 333 444', customerEmail: 'taylor@example.com', clientId: 'cust-2',
      siteAddress: '8 Example Avenue, Trial Bay', address: '8 Example Avenue, Trial Bay', jobDescription: 'Install supplied TV bracket, route visible cables neatly and test equipment.',
      status: 'in_progress', priority: 'high', startDate: isoDate(1), dueDate: isoDate(5), workspaceId: 'my-business',
      totalQuoted: 320, totalInvoiced: 320, totalPaid: 150, totalMaterials: 35, totalLabour: 210, balanceDue: 170,
      createdAt: isoDate(-5), updatedAt: isoDate(0),
    },
    {
      id: 'job-3', jobNumber: 'J-1003', jobTitle: 'Irrigation leak diagnosis', title: 'Irrigation leak diagnosis',
      customerName: 'Jordan Smith', customerPhone: '0400 555 666', customerEmail: 'jordan@example.com', clientId: 'cust-3',
      siteAddress: '44 Preview Road, Mockvale', address: '44 Preview Road, Mockvale', jobDescription: 'Locate leak in front garden irrigation zone and allow for common fittings.',
      status: 'invoiced', priority: 'normal', startDate: isoDate(-2), dueDate: isoDate(7), workspaceId: 'my-business',
      totalQuoted: 620, totalInvoiced: 620, totalPaid: 0, totalMaterials: 140, totalLabour: 420, balanceDue: 620,
      createdAt: isoDate(-10), updatedAt: isoDate(-2),
    },
  ],
  quotes: [
    {
      id: 'quote-1', quoteNumber: 'Q-1001', status: 'SENT', clientId: 'cust-1', clientName: 'Morgan Lee', customerName: 'Morgan Lee',
      clientPhone: '0400 111 222', clientEmail: 'morgan@example.com', siteAddress: '12 Sample Street, Demo Park', linkedJobId: 'job-1', linkedJobNumber: 'J-1001', jobTitle: 'Replace damaged internal door',
      quoteDate: isoDate(-2), validUntil: isoDate(12), scopeOfWorks: 'Supply and install a demo replacement internal door. Painting and disposal excluded from this sample.',
      subtotal: 485, gstEnabled: false, gstAmount: 0, total: 485, balanceOwing: 0, workspaceId: 'my-business',
      lines: [
        { id: 'ql-1', description: 'Labour - remove and fit internal door', qty: 4, unitPrice: 70, total: 280, lineType: 'labour', jobId: 'job-1', jobNumber: 'J-1001', jobTitle: 'Replace damaged internal door' },
        { id: 'ql-2', description: 'Door and hinge allowance', qty: 1, unitPrice: 185, total: 185, lineType: 'material', jobId: 'job-1', jobNumber: 'J-1001', jobTitle: 'Replace damaged internal door' },
        { id: 'ql-3', description: 'Consumables', qty: 1, unitPrice: 20, total: 20, lineType: 'other', jobId: 'job-1', jobNumber: 'J-1001', jobTitle: 'Replace damaged internal door' },
      ],
    },
    {
      id: 'quote-2', quoteNumber: 'Q-1002', status: 'ACCEPTED', clientId: 'cust-2', clientName: 'Taylor Brown', customerName: 'Taylor Brown',
      siteAddress: '8 Example Avenue, Trial Bay', linkedJobId: 'job-2', linkedJobNumber: 'J-1002', jobTitle: 'TV wall mount and cable tidy',
      quoteDate: isoDate(-4), validUntil: isoDate(10), scopeOfWorks: 'Install supplied wall bracket and tidy visible AV leads.', subtotal: 320, gstEnabled: false, gstAmount: 0, total: 320, workspaceId: 'my-business',
      lines: [
        { id: 'ql-4', description: 'Labour - mount and test TV', qty: 3, unitPrice: 70, total: 210, lineType: 'labour', jobId: 'job-2', jobNumber: 'J-1002', jobTitle: 'TV wall mount and cable tidy' },
        { id: 'ql-5', description: 'Cable tidy and fixings allowance', qty: 1, unitPrice: 110, total: 110, lineType: 'material', jobId: 'job-2', jobNumber: 'J-1002', jobTitle: 'TV wall mount and cable tidy' },
      ],
    },
  ],
  invoices: [
    {
      id: 'inv-1', invoiceNumber: 'INV-1001', status: 'PART_PAID', clientId: 'cust-2', clientName: 'Taylor Brown', customerName: 'Taylor Brown',
      clientPhone: '0400 333 444', clientEmail: 'taylor@example.com', siteAddress: '8 Example Avenue, Trial Bay', linkedJobId: 'job-2', linkedJobNumber: 'J-1002', jobTitle: 'TV wall mount and cable tidy',
      invoiceDate: isoDate(-1), dueDate: isoDate(6), subtotal: 320, gstEnabled: false, gstAmount: 0, total: 320, amountPaid: 150, balanceOwing: 170, workspaceId: 'my-business',
      lines: [
        { id: 'il-1', description: 'Labour - TV wall mount', qty: 3, unitPrice: 70, total: 210, lineType: 'labour', jobId: 'job-2', jobNumber: 'J-1002', jobTitle: 'TV wall mount and cable tidy' },
        { id: 'il-2', description: 'Cable tidy and fixings', qty: 1, unitPrice: 110, total: 110, lineType: 'material', jobId: 'job-2', jobNumber: 'J-1002', jobTitle: 'TV wall mount and cable tidy' },
      ],
    },
    {
      id: 'inv-2', invoiceNumber: 'INV-1002', status: 'SENT', clientId: 'cust-3', clientName: 'Jordan Smith', customerName: 'Jordan Smith',
      clientPhone: '0400 555 666', clientEmail: 'jordan@example.com', siteAddress: '44 Preview Road, Mockvale', linkedJobId: 'job-3', linkedJobNumber: 'J-1003', jobTitle: 'Irrigation leak diagnosis',
      invoiceDate: isoDate(-2), dueDate: isoDate(5), subtotal: 620, gstEnabled: false, gstAmount: 0, total: 620, amountPaid: 0, balanceOwing: 620, workspaceId: 'my-business',
      lines: [
        { id: 'il-3', description: 'Labour - irrigation diagnosis and repair', qty: 6, unitPrice: 70, total: 420, lineType: 'labour', jobId: 'job-3', jobNumber: 'J-1003', jobTitle: 'Irrigation leak diagnosis' },
        { id: 'il-4', description: 'Irrigation parts allowance', qty: 1, unitPrice: 200, total: 200, lineType: 'material', jobId: 'job-3', jobNumber: 'J-1003', jobTitle: 'Irrigation leak diagnosis' },
      ],
    },
  ],
  invoicePayments: [
    { id: 'pay-1', invoiceId: 'inv-1', invoiceNumber: 'INV-1001', customerName: 'Taylor Brown', amount: 150, paymentDate: isoDate(0), method: 'Bank transfer', workspaceId: 'my-business' },
  ],
  expenses: [
    { id: 'exp-1', date: isoDate(-3), category: 'Materials', supplier: 'Demo Hardware', description: 'Door hinges and consumables', amount: 42, paymentMethod: 'Card', taxDeductible: true, linkedJobNumber: 'J-1001', jobTitle: 'Replace damaged internal door', workspaceId: 'my-business' },
    { id: 'exp-2', date: isoDate(-2), category: 'Vehicle & Fuel', supplier: 'Demo Fuel', description: 'Fuel for site visits', amount: 78, paymentMethod: 'Card', taxDeductible: true, workspaceId: 'my-business' },
  ],
  materials: [
    { id: 'mat-1', date: isoDate(-3), supplier: 'Demo Hardware', description: 'Door hardware allowance', name: 'Door hardware allowance', cost: 185, totalCost: 185, billableAmount: 220, markup: 20, billable: true, receiptAttached: false, linkedJobNumber: 'J-1001', jobTitle: 'Replace damaged internal door', workspaceId: 'my-business' },
    { id: 'mat-2', date: isoDate(-2), supplier: 'Demo Irrigation Supplies', description: 'Irrigation fittings allowance', name: 'Irrigation fittings allowance', cost: 140, totalCost: 140, billableAmount: 168, markup: 20, billable: true, receiptAttached: false, linkedJobNumber: 'J-1003', jobTitle: 'Irrigation leak diagnosis', workspaceId: 'my-business' },
  ],
  travelLogs: [
    { id: 'trav-1', date: isoDate(-1), fromLocation: 'Workshop', toLocation: 'Demo Park', distanceKm: 22, parkingCost: 0, tollsCost: 0, linkedJobNumber: 'J-1001', jobTitle: 'Replace damaged internal door', workspaceId: 'my-business' },
    { id: 'trav-2', date: isoDate(0), fromLocation: 'Workshop', toLocation: 'Trial Bay', distanceKm: 31, parkingCost: 4, tollsCost: 0, linkedJobNumber: 'J-1002', jobTitle: 'TV wall mount and cable tidy', workspaceId: 'my-business' },
  ],
  labourEntries: [
    { id: 'lab-1', date: isoDate(-1), startTime: '08:00', finishTime: '12:00', totalHours: 4, hours: 4, description: 'Door measure and preparation', worker: 'Demo User', hourlyRate: 70, totalCost: 280, billable: true, linkedJobNumber: 'J-1001', jobTitle: 'Replace damaged internal door', workspaceId: 'my-business' },
    { id: 'lab-2', date: isoDate(0), startTime: '09:00', finishTime: '12:00', totalHours: 3, hours: 3, description: 'Install TV bracket and test', worker: 'Demo User', hourlyRate: 70, totalCost: 210, billable: true, linkedJobNumber: 'J-1002', jobTitle: 'TV wall mount and cable tidy', workspaceId: 'my-business' },
  ],
  toolEntries: [
    { id: 'tool-1', name: 'Cordless driver kit', category: 'Power Tools', datePurchased: isoDate(-30), supplier: 'Demo Tools', cost: 249, warrantyExpiry: isoDate(335), taxDeductible: true, receiptAttached: false, workspaceId: 'my-business' },
    { id: 'tool-2', name: 'Laser distance measure', category: 'Measuring & Layout', datePurchased: isoDate(-20), supplier: 'Demo Tools', cost: 119, warrantyExpiry: isoDate(345), taxDeductible: true, receiptAttached: false, workspaceId: 'my-business' },
  ],
  vehicleEntries: [
    { id: 'veh-1', date: isoDate(-1), vehicleName: 'Van', tripPurpose: 'Demo site visits', odometerStart: 42000, odometerEnd: 42053, kilometres: 53, fuelCost: 38, parking: 4, tolls: 0, linkedJobNumber: 'J-1002', jobTitle: 'TV wall mount and cable tidy', workspaceId: 'my-business' },
  ],
  leads: [
    { id: 'lead-1', customerName: 'Alex Nguyen', phone: '0400 777 888', source: 'Website', jobType: 'Shelving install', status: 'NEW', address: 'Demo suburb', description: 'Install three floating shelves in study.', notes: 'Demo lead only.' },
    { id: 'lead-2', customerName: 'Sam Wilson', phone: '0400 999 000', source: 'Referral', jobType: 'Garden tidy', status: 'QUOTE_BOOKED', address: 'Example suburb', description: 'Small courtyard clean-up.', notes: 'Demo lead only.' },
  ],
  appointments: [
    { id: 'appt-1', title: 'Quote visit - shelving', customerName: 'Alex Nguyen', startTime: isoDateTime(1, 10), endTime: isoDateTime(1, 11), status: 'BOOKED', address: 'Demo suburb', notes: 'Demo appointment.' },
    { id: 'appt-2', title: 'Follow-up - TV mount', customerName: 'Taylor Brown', startTime: isoDateTime(2, 14), endTime: isoDateTime(2, 15), status: 'REQUESTED', address: 'Trial Bay', notes: 'Demo appointment.' },
  ],
  aiRoughQuotes: [
    { id: 'ai-1', customerName: 'Morgan Lee', jobType: 'Door replacement', priceLow: 420, priceHigh: 560, status: 'draft', createdAt: isoDate(-1), workspaceId: 'my-business' },
  ],
  payments: [
    { id: 'pay-1', invoiceId: 'inv-1', amount: 150, paymentDate: isoDate(0), method: 'Bank transfer', reference: 'DEMO-PAY', jobId: 'job-2' },
  ],
  events: [
    { id: 'evt-1', jobId: 'job-1', content: 'Demo note: customer approved quote wording.', eventType: 'note', createdAt: isoDate(-1) },
    { id: 'evt-2', jobId: 'job-2', content: 'Demo site visit completed. TV mounted and tested.', eventType: 'site_visit', createdAt: isoDate(0) },
  ],
  tasks: [
    { id: 'task-1', jobId: 'job-1', title: 'Confirm door size before ordering', done: false, dueDate: isoDate(1) },
    { id: 'task-2', jobId: 'job-3', title: 'Send follow-up invoice reminder', done: false, dueDate: isoDate(3) },
  ],
}

export function getDemoCollection(nameOrPath: string): any[] {
  const raw = String(nameOrPath || '')
  const parts = raw.split('/').filter(Boolean)
  const collectionName = parts[parts.length - 1] || raw
  const rows = demoCollections[collectionName] || []
  const jobIndex = parts.indexOf('jobs')
  const jobId = jobIndex >= 0 ? parts[jobIndex + 1] : ''
  if (jobId && ['quotes', 'invoices', 'materials', 'payments', 'labour', 'events', 'tasks', 'aiRoughQuotes'].includes(collectionName)) {
    return rows.filter((row) => row.jobId === jobId || row.linkedJobId === jobId)
  }
  return rows
}

export function findDemoDoc(pathOrId: string, explicitId?: string): any | null {
  const path = String(pathOrId || '')
  const parts = path.split('/').filter(Boolean)
  const id = explicitId || parts[parts.length - 1]
  if (path.includes('/settings/business') || id === 'business') return demoBusinessSettings
  for (const rows of Object.values(demoCollections)) {
    const found = rows.find((row) => row.id === id || row.jobNumber === id || row.quoteNumber === id || row.invoiceNumber === id)
    if (found) return found
  }
  return null
}

export function demoId(prefix = 'demo') {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}
