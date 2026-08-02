import type { WorkspaceId } from '@/lib/workspaces'

type LineItem = {
  description?: string
  qty?: number
  unitPrice?: number
  lineType?: string
  total?: number
  jobId?: string
  jobNumber?: string
  jobTitle?: string
}

type DocKind = 'Quote' | 'Tax Invoice'

type JobDocSection = {
  id?: string
  jobNumber?: string
  jobTitle?: string
  siteAddress?: string
}

type BuildDocArgs = {
  kind: DocKind
  number: string
  status?: string
  date?: string
  dueDate?: string
  validUntil?: string
  linkedJobNumber?: string
  linkedJobs?: JobDocSection[]
  clientName?: string
  clientPhone?: string
  clientEmail?: string
  siteAddress?: string
  scopeOfWorks?: string
  lines?: LineItem[]
  gstEnabled?: boolean
  subtotal?: number
  gstAmount?: number
  total?: number
  amountPaid?: number
  balanceOwing?: number
  discountLabel?: string
  discountAmount?: number
  paymentDetails?: string
  terms?: string
  disclaimer?: string
  notes?: string
  workspaceId?: WorkspaceId | string
  /** true = customer summary only. false = customer summary first page + detailed charge page. */
  clientView?: boolean
  businessName?: string
  businessAbn?: string
  businessLicence?: string
  businessPhone?: string
  businessEmail?: string
  businessAddress?: string
}

const PRIVATE_CONTACT_FALLBACKS = {
  name: 'Demo Property Services',
  abn: '00 000 000 000',
  phone: '0400 000 000',
  email: 'hello@example.com',
  address: '',
  licence: '',
}

function escapeHtml(value: any) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;')
}

function money(value: any) {
  return new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD' }).format(Number(value || 0))
}

function clean(value: any) {
  return String(value ?? '').trim()
}

function typeLabel(type?: string) {
  if (type === 'material') return 'Materials / Parts'
  if (type === 'labour') return 'Labour'
  if (type === 'travel') return 'Travel'
  return 'Other'
}

function normalisedLineType(line?: LineItem) {
  const type = line?.lineType || 'labour'
  return ['labour', 'material', 'travel', 'other'].includes(type) ? type : 'other'
}

function visibleLines(lines: LineItem[]) {
  return lines.filter(l => Boolean(clean(l.description)) || Number(l.total || 0) > 0)
}

function isPrivateBusinessDoc(args: BuildDocArgs) {
  return !args.workspaceId || args.workspaceId === 'my-business'
}

function contactValue(args: BuildDocArgs, key: 'businessAbn' | 'businessPhone' | 'businessEmail' | 'businessAddress' | 'businessLicence') {
  const direct = clean((args as any)[key])
  if (direct) return direct
  // Private app fallback so older saved settings still print ABN/contact details on every quote/invoice PDF.
  if (!isPrivateBusinessDoc(args)) return ''
  if (key === 'businessAbn') return PRIVATE_CONTACT_FALLBACKS.abn
  if (key === 'businessPhone') return PRIVATE_CONTACT_FALLBACKS.phone
  if (key === 'businessEmail') return PRIVATE_CONTACT_FALLBACKS.email
  if (key === 'businessAddress') return PRIVATE_CONTACT_FALLBACKS.address
  if (key === 'businessLicence') return PRIVATE_CONTACT_FALLBACKS.licence
  return ''
}

function businessBlock(args: BuildDocArgs) {
  const businessName = clean(args.businessName) || (isPrivateBusinessDoc(args) ? PRIVATE_CONTACT_FALLBACKS.name : '')
  const abn = contactValue(args, 'businessAbn')
  const licence = contactValue(args, 'businessLicence')
  const phone = contactValue(args, 'businessPhone')
  const email = contactValue(args, 'businessEmail')
  const address = contactValue(args, 'businessAddress')
  if (!businessName && !abn && !licence && !phone && !email && !address) return ''
  const contactLine = [email, phone].filter(Boolean).map(escapeHtml).join(' · ')
  return `<div class="business">
    ${businessName ? `<strong>${escapeHtml(businessName)}</strong>` : ''}
    ${abn ? `<div>ABN: ${escapeHtml(abn)}</div>` : ''}
    ${licence ? `<div>Licence: ${escapeHtml(licence)}</div>` : ''}
    ${contactLine ? `<div>${contactLine}</div>` : ''}
    ${address ? `<div>${escapeHtml(address)}</div>` : ''}
  </div>`
}

function jobDisplayValue(args: BuildDocArgs) {
  const linked = Array.isArray(args.linkedJobs) ? args.linkedJobs : []
  const fromLinked = linked.map(job => clean(job.jobNumber || job.jobTitle || job.id)).filter(Boolean).join(', ')
  return fromLinked || args.linkedJobNumber || ''
}

function metaRows(args: BuildDocArgs) {
  const isInvoice = args.kind === 'Tax Invoice'
  const rows: Array<[string, any]> = isInvoice
    ? [
        ['Invoice number', args.number],
        ['Invoice date', args.date],
        ['Due date', args.dueDate],
        ['Job', jobDisplayValue(args)],
        ['Status', args.status],
      ]
    : [
        ['Quote number', args.number],
        ['Quote date', args.date],
        ['Valid until', args.validUntil],
        ['Job', jobDisplayValue(args)],
        ['Status', args.status],
      ]
  return rows.filter(([, value]) => clean(value)).map(([label, value]) => {
    const isStatus = label === 'Status'
    return `<div class="label">${escapeHtml(label)}</div><div>${isStatus ? `<span class="status">${escapeHtml(value)}</span>` : escapeHtml(value)}</div>`
  }).join('')
}

function header(args: BuildDocArgs, heading?: string) {
  const label = heading || (args.kind === 'Tax Invoice' ? 'TAX INVOICE' : 'QUOTE')
  return `<div class="top">
    <div>
      <h1>${escapeHtml(label)}</h1>
      <div class="meta">${metaRows(args)}</div>
    </div>
    ${businessBlock(args)}
  </div>`
}

function billTo(args: BuildDocArgs) {
  return `<div class="billto"><div class="section-title">Bill To</div>
    <strong>${escapeHtml(args.clientName || 'Client')}</strong>
    ${args.clientPhone ? `<br>${escapeHtml(args.clientPhone)}` : ''}
    ${args.clientEmail ? `<br>${escapeHtml(args.clientEmail)}` : ''}
    ${args.siteAddress ? `<br>${escapeHtml(args.siteAddress)}` : ''}
  </div>`
}

function scopeBlock(args: BuildDocArgs) {
  if (!clean(args.scopeOfWorks)) return ''
  return `<div class="info-block"><div class="section-title">Scope of Works</div><div class="prewrap">${escapeHtml(args.scopeOfWorks)}</div></div>`
}

function sectionLabel(section: { jobNumber?: string; jobTitle?: string; id?: string }) {
  return [section.jobNumber || 'Job', section.jobTitle || ''].filter(Boolean).join(' - ') || section.id || 'Job'
}

function jobSections(args: BuildDocArgs) {
  const rows = visibleLines(args.lines || [])
  const linked = Array.isArray(args.linkedJobs) ? args.linkedJobs : []
  const hasJobData = linked.length > 1 || rows.some(line => clean(line.jobId) || clean(line.jobNumber) || clean(line.jobTitle))
  if (!hasJobData) return []
  const map = new Map<string, { id?: string; jobNumber?: string; jobTitle?: string; lines: LineItem[] }>()
  for (const job of linked) {
    const key = clean(job.id || job.jobNumber || job.jobTitle)
    if (key) map.set(key, { id: job.id, jobNumber: job.jobNumber, jobTitle: job.jobTitle, lines: [] })
  }
  for (const line of rows) {
    const key = clean(line.jobId || line.jobNumber || line.jobTitle) || 'general'
    if (!map.has(key)) map.set(key, { id: key === 'general' ? '' : line.jobId, jobNumber: key === 'general' ? 'General' : line.jobNumber, jobTitle: key === 'general' ? 'Unassigned charges' : line.jobTitle, lines: [] })
    map.get(key)!.lines.push(line)
  }
  return Array.from(map.values()).filter(section => section.lines.length > 0)
}

function summaryRowsForLines(lines: LineItem[]) {
  const rows = visibleLines(lines)
  const groups = ['labour', 'material', 'travel', 'other']
  return groups.map(group => {
    const groupLines = rows.filter(l => normalisedLineType(l) === group)
    if (!groupLines.length) return ''
    const groupTotal = groupLines.reduce((sum, l) => sum + Number(l.total || 0), 0)
    return `<tr><td><strong>${typeLabel(group)}</strong><br><span class="muted">${groupLines.length} charge${groupLines.length === 1 ? '' : 's'}</span></td><td class="num"><strong>${money(groupTotal)}</strong></td></tr>`
  }).join('') || '<tr><td colspan="2" class="muted center">No charges entered.</td></tr>'
}

function summaryRows(args: BuildDocArgs) {
  const sections = jobSections(args)
  if (!sections.length) return summaryRowsForLines(args.lines || [])
  return sections.map(section => `<tr class="job-section"><td colspan="2">${escapeHtml(sectionLabel(section))}</td></tr>${summaryRowsForLines(section.lines)}`).join('')
}

function detailRowsForLines(lines: LineItem[]) {
  const rows = visibleLines(lines)
  const groups = ['labour', 'material', 'travel', 'other']
  return groups.map(group => {
    const groupLines = rows.filter(l => normalisedLineType(l) === group)
    if (!groupLines.length) return ''
    return groupLines.map(l => {
      const qty = Number(l.qty || 0)
      return `<tr>
        <td class="property">${escapeHtml(typeLabel(group))}</td>
        <td>${escapeHtml(l.description || '')}</td>
        <td class="num">${qty.toFixed(qty % 1 === 0 ? 0 : 2)}</td>
        <td class="num">${money(l.unitPrice)}</td>
        <td class="num"><strong>${money(l.total)}</strong></td>
      </tr>`
    }).join('')
  }).join('') || '<tr><td colspan="5" class="muted center">No detailed charges entered.</td></tr>'
}

function detailRows(args: BuildDocArgs) {
  const sections = jobSections(args)
  if (!sections.length) return detailRowsForLines(args.lines || [])
  return sections.map(section => `<tr class="job-section"><td colspan="5">${escapeHtml(sectionLabel(section))}</td></tr>${detailRowsForLines(section.lines)}`).join('')
}

function summaryTable(args: BuildDocArgs) {
  return `<table><thead><tr><th>Description</th><th class="num">Amount</th></tr></thead><tbody>${summaryRows(args)}</tbody></table>`
}

function detailTable(args: BuildDocArgs) {
  return `<table><thead><tr><th>Type</th><th>Description</th><th class="num">Qty</th><th class="num">Rate</th><th class="num">Amount</th></tr></thead><tbody>${detailRows(args)}</tbody></table>`
}

function totalsBlock(args: BuildDocArgs) {
  const isInvoice = args.kind === 'Tax Invoice'
  const discount = Number(args.discountAmount || 0)
  const balance = args.balanceOwing ?? Math.max(0, Number(args.total || 0) - Number(args.amountPaid || 0))
  return `<div class="totals">
    <div class="total-row"><span>Subtotal</span><span>${money(args.subtotal)}</span></div>
    ${discount > 0 ? `<div class="total-row"><span>${escapeHtml(args.discountLabel || 'Discount')}</span><span>-${money(discount)}</span></div>` : ''}
    <div class="total-row"><span>GST</span><span>${args.gstEnabled ? money(args.gstAmount) : 'No GST applies'}</span></div>
    <div class="total-row"><strong>Total ${isInvoice ? 'due' : ''}</strong><strong>${money(args.total)}</strong></div>
    ${isInvoice ? `<div class="total-row"><span>Amount paid</span><span>${money(args.amountPaid)}</span></div><div class="total-row balance"><strong>Balance owing</strong><strong>${money(balance)}</strong></div>` : ''}
  </div>`
}

function paymentAndNotes(args: BuildDocArgs) {
  const isInvoice = args.kind === 'Tax Invoice'
  const firstTitle = isInvoice ? 'Payment Details' : 'Terms & Conditions'
  const firstText = isInvoice ? args.paymentDetails : args.terms
  const secondTitle = isInvoice ? 'Invoice Notes' : 'Disclaimer'
  const secondText = isInvoice ? args.notes : args.disclaimer
  return `${clean(firstText) ? `<div class="payment"><div class="section-title">${escapeHtml(firstTitle)}</div><div class="prewrap">${escapeHtml(firstText)}</div></div>` : ''}
    ${clean(secondText) ? `<div class="notes"><div class="section-title">${escapeHtml(secondTitle)}</div><div class="prewrap">${escapeHtml(secondText)}</div></div>` : ''}
    ${!isInvoice && clean(args.notes) ? `<div class="notes"><div class="section-title">Additional Notes</div><div class="prewrap">${escapeHtml(args.notes)}</div></div>` : ''}`
}

function summaryPage(args: BuildDocArgs) {
  return `<div class="page">
    ${header(args)}
    ${billTo(args)}
    ${scopeBlock(args)}
    <div class="view-note"><strong>Customer summary</strong><br>Brief summary of charges and final price.</div>
    ${summaryTable(args)}
    ${totalsBlock(args)}
    ${paymentAndNotes(args)}
  </div>`
}

function detailPage(args: BuildDocArgs) {
  return `<div class="page detail-page">
    ${header(args, 'DETAILED CHARGES')}
    ${billTo(args)}
    <div class="view-note"><strong>Detailed view</strong><br>Full charge breakdown, including materials, labour, quantities, rates and line totals.</div>
    ${detailTable(args)}
    ${totalsBlock(args)}
  </div>`
}

export function buildProfessionalDocumentHtml(args: BuildDocArgs) {
  const isInvoice = args.kind === 'Tax Invoice'
  const docLabel = isInvoice ? 'Invoice' : 'Quote'
  const businessName = clean(args.businessName) || (isPrivateBusinessDoc(args) ? PRIVATE_CONTACT_FALLBACKS.name : '')
  const title = businessName ? `${businessName} ${docLabel} ${args.number}` : `${docLabel} ${args.number}`
  const includeDetailedSecondPage = args.clientView === false
  return `<!doctype html><html><head><meta charset="utf-8"/><title>${escapeHtml(title)}</title><style>
    *{box-sizing:border-box}body{font-family:Arial,Helvetica,sans-serif;color:#111827;background:#fff;margin:0;padding:32px;font-size:13px;line-height:1.45}.page{max-width:800px;margin:0 auto 18px}h1{font-size:30px;margin:0 0 18px;font-weight:800;letter-spacing:.5px}.top{display:flex;justify-content:space-between;gap:32px;margin-bottom:24px}.business{text-align:right;line-height:1.5;font-size:13px;max-width:380px}.business strong{display:block;font-size:18px;margin-bottom:2px}.meta{display:grid;grid-template-columns:150px 1fr;gap:6px 12px;max-width:390px}.label{color:#6b7280;font-weight:700}.section-title{color:#2563eb;font-weight:800;letter-spacing:1.5px;font-size:13px;margin-bottom:8px;text-transform:uppercase}.billto,.payment,.info-block{background:#eef7ff;border-radius:8px;padding:16px;margin-bottom:24px}.payment{margin-top:30px;line-height:1.6}.notes{margin-top:18px}.status{display:inline-block;border:1px solid #bfdbfe;border-radius:999px;padding:4px 10px;font-weight:800;color:#1d4ed8}.view-note{border-left:4px solid #2563eb;background:#f8fbff;border-radius:8px;padding:10px 12px;margin:0 0 14px;color:#1e3a8a}.prewrap{white-space:pre-wrap}table{width:100%;border-collapse:collapse;margin-top:8px}th{background:#eef7ff;color:#374151;text-align:left;padding:10px 8px;border-bottom:1px solid #dbeafe;font-size:12px;text-transform:uppercase;letter-spacing:.5px}td{padding:10px 8px;border-bottom:1px solid #e5e7eb;vertical-align:top}.job-section td{background:#f8fbff;color:#1d4ed8;font-weight:800;text-transform:uppercase;letter-spacing:.6px}.property{font-weight:700;color:#111827;white-space:nowrap}.num{text-align:right;white-space:nowrap}.muted{color:#6b7280}.center{text-align:center}.totals{margin-left:auto;margin-top:22px;width:315px}.total-row{display:flex;justify-content:space-between;gap:14px;padding:7px 0;border-bottom:1px solid #e5e7eb}.total-row strong{font-size:16px}.balance strong{font-size:18px}.print{position:fixed;right:20px;top:20px;padding:10px 14px;border:1px solid #9ca3af;background:#fff;border-radius:3px;cursor:pointer}.detail-page{page-break-before:always}@media print{body{padding:0}.page{max-width:none;padding:20mm}.print{display:none}.detail-page{page-break-before:always}}
  </style></head><body><button class="print" onclick="window.print()">Print / Save PDF</button>${summaryPage(args)}${includeDetailedSecondPage ? detailPage(args) : ''}</body></html>`
}
