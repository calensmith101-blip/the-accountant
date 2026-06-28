export const runtime = 'nodejs'

import { NextResponse } from 'next/server'
import { verifyBearerToken } from '@/lib/firebase/admin'
import { requirePaidAccess } from '@/lib/billing/access'
import { enforceMinuteRateLimit } from '@/lib/billing/rateLimit'
import { createTransport } from 'nodemailer'
import PDFDocument from 'pdfkit'

type LineItem = { description?: string; qty?: number; unitPrice?: number; lineType?: string; total?: number; jobId?: string; jobNumber?: string; jobTitle?: string }
const PRIVATE_CONTACT_FALLBACKS = { name: 'Your Business', abn: '', phone: '', email: '', address: '', licence: '' }
function money(value: any) { return new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD' }).format(Number(value || 0)) }
function clean(value: any) { return String(value ?? '').trim() }
function typeLabel(type?: string) { if (type === 'material') return 'Materials / Parts'; if (type === 'labour') return 'Labour'; if (type === 'travel') return 'Travel'; return 'Other' }
function lineType(line?: LineItem) { const type = line?.lineType || 'labour'; return ['labour', 'material', 'travel', 'other'].includes(type) ? type : 'other' }
function visibleLines(lines: LineItem[]) { return lines.filter(l => clean(l.description) || Number(l.total || 0) > 0) }

function isPrivateBusinessDoc(document: any) { return !document.workspaceId || document.workspaceId === 'my-business' }
function businessNameFor(document: any) { return clean(document.businessName) || (isPrivateBusinessDoc(document) ? PRIVATE_CONTACT_FALLBACKS.name : '') }
function businessLines(document: any) {
  const useFallback = isPrivateBusinessDoc(document)
  const abn = clean(document.businessAbn) || (useFallback ? PRIVATE_CONTACT_FALLBACKS.abn : '')
  const phone = clean(document.businessPhone) || (useFallback ? PRIVATE_CONTACT_FALLBACKS.phone : '')
  const email = clean(document.businessEmail) || (useFallback ? PRIVATE_CONTACT_FALLBACKS.email : '')
  const address = clean(document.businessAddress) || (useFallback ? PRIVATE_CONTACT_FALLBACKS.address : '')
  const licence = clean(document.businessLicence) || (useFallback ? PRIVATE_CONTACT_FALLBACKS.licence : '')
  return [
    abn ? `ABN: ${abn}` : '',
    licence ? `Licence: ${licence}` : '',
    email || phone ? [email, phone].filter(Boolean).join(' · ') : '',
    address,
  ].filter(Boolean)
}

function jobDisplayValue(document: any) {
  const linked = Array.isArray(document.linkedJobs) ? document.linkedJobs : []
  const fromLinked = linked.map((job: any) => clean(job.jobNumber || job.jobTitle || job.id)).filter(Boolean).join(', ')
  return fromLinked || document.linkedJobNumber || ''
}

function sectionLabel(section: { jobNumber?: string; jobTitle?: string; id?: string }) {
  return [section.jobNumber || 'Job', section.jobTitle || ''].filter(Boolean).join(' - ') || section.id || 'Job'
}

function jobSections(document: any) {
  const rows: LineItem[] = Array.isArray(document.lines) ? visibleLines(document.lines) : []
  const linked = Array.isArray(document.linkedJobs) ? document.linkedJobs : []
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

function drawHeader(doc: PDFKit.PDFDocument, document: any, label: string, number: string) {
  const businessName = businessNameFor(document)
  doc.font('Helvetica-Bold').fontSize(22).fillColor('#111827').text(label, 48, 48, { width: 260 })
  doc.font('Helvetica-Bold').fontSize(10).fillColor('#111827').text(number, 48, 78, { width: 260 })
  if (document.status) doc.font('Helvetica').fontSize(8).fillColor('#2563eb').text(clean(document.status), 48, 94, { width: 260 })

  doc.font('Helvetica-Bold').fontSize(13).fillColor('#111827').text(businessName || '', 315, 48, { width: 230, align: 'right' })
  let y = businessName ? doc.y + 4 : 48
  doc.font('Helvetica').fontSize(9).fillColor('#111827')
  for (const line of businessLines(document)) { doc.text(line, 315, y, { width: 230, align: 'right' }); y = doc.y + 2 }
  doc.moveTo(48, 128).lineTo(545, 128).lineWidth(1).strokeColor('#dbeafe').stroke()
}

function drawClientDetails(doc: PDFKit.PDFDocument, document: any, startY = 148) {
  doc.font('Helvetica-Bold').fontSize(9).fillColor('#1d4ed8').text('BILL TO', 48, startY)
  doc.font('Helvetica-Bold').fontSize(11).fillColor('#111827').text(clean(document.clientName || 'Client'), 48, startY + 16, { width: 240 })
  doc.font('Helvetica').fontSize(9).fillColor('#475569')
  let clientY = doc.y + 3
  for (const line of [document.clientPhone, document.clientEmail, document.siteAddress].map(clean).filter(Boolean)) { doc.text(line, 48, clientY, { width: 240 }); clientY = doc.y + 2 }

  doc.font('Helvetica-Bold').fontSize(9).fillColor('#1d4ed8').text('DETAILS', 330, startY)
  doc.font('Helvetica').fontSize(9).fillColor('#111827')
  let detailsY = startY + 16
  for (const [label, value] of [['Date', document.date], ['Due', document.dueDate], ['Valid until', document.validUntil], ['Job', jobDisplayValue(document)]]) {
    if (!clean(value)) continue
    doc.font('Helvetica-Bold').text(`${label}: `, 330, detailsY, { continued: true })
    doc.font('Helvetica').text(clean(value))
    detailsY = doc.y + 3
  }
  return Math.max(clientY, detailsY) + 18
}

function ensureSpace(doc: PDFKit.PDFDocument, currentY: number, height = 80) {
  if (currentY + height < 760) return currentY
  doc.addPage()
  return 48
}

function drawInfoNote(doc: PDFKit.PDFDocument, text: string, currentY: number) {
  currentY = ensureSpace(doc, currentY, 48)
  doc.rect(48, currentY, 497, 38).fill('#eff6ff')
  doc.font('Helvetica').fontSize(9).fillColor('#1e3a8a').text(text, 60, currentY + 10, { width: 470 })
  return currentY + 50
}

function drawScope(doc: PDFKit.PDFDocument, document: any, currentY: number) {
  if (!document.scopeOfWorks) return currentY
  currentY = ensureSpace(doc, currentY, 95)
  doc.font('Helvetica-Bold').fontSize(9).fillColor('#1d4ed8').text('SCOPE OF WORKS', 48, currentY)
  currentY = doc.y + 6
  doc.font('Helvetica').fontSize(9).fillColor('#111827').text(clean(document.scopeOfWorks), 48, currentY, { width: 497, lineGap: 2 })
  return doc.y + 16
}

function drawSummaryRows(doc: PDFKit.PDFDocument, lines: LineItem[], currentY: number) {
  let wrote = false
  for (const group of ['labour', 'material', 'travel', 'other']) {
    const rows = lines.filter(l => lineType(l) === group)
    if (!rows.length) continue
    wrote = true
    currentY = ensureSpace(doc, currentY, 30)
    const groupTotal = rows.reduce((sum, l) => sum + Number(l.total || 0), 0)
    doc.fillColor('#111827').font('Helvetica-Bold').fontSize(9).text(typeLabel(group), 56, currentY + 8, { width: 250 })
    doc.fillColor('#64748b').font('Helvetica').fontSize(8).text(`${rows.length} charge${rows.length === 1 ? '' : 's'}`, 220, currentY + 8, { width: 120 })
    doc.fillColor('#111827').font('Helvetica-Bold').fontSize(9).text(money(groupTotal), 435, currentY + 8, { width: 90, align: 'right' })
    doc.moveTo(48, currentY + 26).lineTo(545, currentY + 26).strokeColor('#e5e7eb').lineWidth(1).stroke()
    currentY += 28
  }
  if (!wrote) {
    doc.fillColor('#64748b').font('Helvetica').fontSize(9).text('No charges entered.', 56, currentY + 8, { width: 469 })
    currentY += 28
  }
  return currentY
}

function drawSummaryTable(doc: PDFKit.PDFDocument, document: any, currentY: number) {
  const lines: LineItem[] = Array.isArray(document.lines) ? visibleLines(document.lines) : []
  currentY = ensureSpace(doc, currentY, 100)
  doc.rect(48, currentY, 497, 22).fill('#1d4ed8')
  doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(8)
  doc.text('DESCRIPTION', 56, currentY + 7, { width: 340 })
  doc.text('AMOUNT', 435, currentY + 7, { width: 90, align: 'right' })
  currentY += 22

  const sections = jobSections(document)
  if (!sections.length) return drawSummaryRows(doc, lines, currentY)
  for (const section of sections) {
    currentY = ensureSpace(doc, currentY, 26)
    doc.rect(48, currentY, 497, 20).fill('#eff6ff')
    doc.fillColor('#1d4ed8').font('Helvetica-Bold').fontSize(8).text(sectionLabel(section).toUpperCase(), 56, currentY + 6, { width: 460 })
    currentY += 20
    currentY = drawSummaryRows(doc, section.lines, currentY)
  }
  return currentY
}

function drawDetailRows(doc: PDFKit.PDFDocument, lines: LineItem[], currentY: number) {
  let wrote = false
  for (const group of ['labour', 'material', 'travel', 'other']) {
    const rows = lines.filter(l => lineType(l) === group)
    if (!rows.length) continue
    wrote = true
    currentY = ensureSpace(doc, currentY, 28)
    doc.rect(48, currentY, 497, 20).fill('#eff6ff')
    doc.fillColor('#1d4ed8').font('Helvetica-Bold').fontSize(8).text(typeLabel(group).toUpperCase(), 56, currentY + 6, { width: 250 })
    currentY += 20
    for (const line of rows) {
      currentY = ensureSpace(doc, currentY, 38)
      doc.fillColor('#111827').font('Helvetica').fontSize(9).text(clean(line.description), 56, currentY + 8, { width: 240 })
      doc.text(String(Number(line.qty || 0)), 320, currentY + 8, { width: 45, align: 'center' })
      doc.text(money(line.unitPrice), 370, currentY + 8, { width: 70, align: 'right' })
      doc.font('Helvetica-Bold').text(money(line.total), 455, currentY + 8, { width: 70, align: 'right' })
      doc.moveTo(48, currentY + 30).lineTo(545, currentY + 30).strokeColor('#e5e7eb').lineWidth(1).stroke()
      currentY += 32
    }
  }
  if (!wrote) {
    doc.fillColor('#64748b').font('Helvetica').fontSize(9).text('No detailed charges entered.', 56, currentY + 8, { width: 469 })
    currentY += 28
  }
  return currentY
}

function drawDetailTable(doc: PDFKit.PDFDocument, document: any, currentY: number) {
  const lines: LineItem[] = Array.isArray(document.lines) ? visibleLines(document.lines) : []
  currentY = ensureSpace(doc, currentY, 100)
  doc.rect(48, currentY, 497, 22).fill('#1d4ed8')
  doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(8)
  doc.text('DESCRIPTION', 56, currentY + 7, { width: 250 })
  doc.text('QTY', 320, currentY + 7, { width: 45, align: 'center' })
  doc.text('UNIT', 370, currentY + 7, { width: 70, align: 'right' })
  doc.text('AMOUNT', 455, currentY + 7, { width: 70, align: 'right' })
  currentY += 22

  const sections = jobSections(document)
  if (!sections.length) return drawDetailRows(doc, lines, currentY)
  for (const section of sections) {
    currentY = ensureSpace(doc, currentY, 26)
    doc.rect(48, currentY, 497, 20).fill('#dbeafe')
    doc.fillColor('#1d4ed8').font('Helvetica-Bold').fontSize(8).text(sectionLabel(section).toUpperCase(), 56, currentY + 6, { width: 460 })
    currentY += 20
    currentY = drawDetailRows(doc, section.lines, currentY)
  }
  return currentY
}

function drawTotals(doc: PDFKit.PDFDocument, document: any, currentY: number, includeBalance: boolean) {
  currentY += 12
  currentY = ensureSpace(doc, currentY, 120)
  const totals = [['Subtotal', money(document.subtotal)], Number(document.discountAmount || 0) > 0 ? [clean(document.discountLabel || 'Discount'), `-${money(document.discountAmount)}`] : null, ['GST', document.gstEnabled ? money(document.gstAmount) : 'No GST'], ['Total', money(document.total)]].filter(Boolean) as string[][]
  for (const [label, value] of totals) {
    doc.font(label === 'Total' ? 'Helvetica-Bold' : 'Helvetica').fontSize(label === 'Total' ? 13 : 10).fillColor('#111827')
    doc.text(label, 340, currentY, { width: 90 })
    doc.text(value, 430, currentY, { width: 100, align: 'right' })
    currentY += label === 'Total' ? 22 : 18
  }
  if (includeBalance) {
    const balance = Number(document.balanceOwing ?? Math.max(0, Number(document.total || 0) - Number(document.amountPaid || 0)))
    doc.moveDown(0.6)
    doc.font('Helvetica-Bold').fontSize(12).fillColor(balance <= 0 ? '#15803d' : '#92400e').text(balance <= 0 ? `Paid in Full — ${money(document.total)}` : `Balance Due — ${money(balance)}`, 48, currentY, { align: 'center', width: 497 })
    currentY = doc.y + 12
  }
  return currentY
}

function drawTextBlock(doc: PDFKit.PDFDocument, title: string, text?: string) {
  if (!clean(text)) return
  doc.moveDown(0.8)
  doc.font('Helvetica-Bold').fontSize(9).fillColor('#1d4ed8').text(title.toUpperCase())
  doc.moveDown(0.2)
  doc.font('Helvetica').fontSize(9).fillColor('#111827').text(clean(text), { width: 480, lineGap: 2 })
}

function drawFooterBlocks(doc: PDFKit.PDFDocument, document: any, isInvoice: boolean) {
  drawTextBlock(doc, isInvoice ? 'Payment / Terms' : 'Terms & Conditions', document.paymentDetails || document.terms)
  drawTextBlock(doc, isInvoice ? 'Invoice Notes' : 'Disclaimer', document.disclaimer || (isInvoice ? document.notes : ''))
  if (!isInvoice) drawTextBlock(doc, 'Additional Notes', document.notes)
}

async function pdfBuffer(document: any): Promise<Buffer> {
  const doc = new PDFDocument({ size: 'A4', margin: 48 })
  const chunks: Buffer[] = []
  doc.on('data', chunk => chunks.push(Buffer.from(chunk)))
  const done = new Promise<Buffer>((resolve, reject) => { doc.on('end', () => resolve(Buffer.concat(chunks))); doc.on('error', reject) })

  const kind = clean(document.kind || 'Document')
  const number = clean(document.number || '')
  const isInvoice = kind.toLowerCase().includes('invoice')
  const docLabel = isInvoice ? 'TAX INVOICE' : 'QUOTE'
  const includeDetailedSecondPage = document.clientView === false

  drawHeader(doc, document, docLabel, number)
  let currentY = drawClientDetails(doc, document)
  currentY = drawScope(doc, document, currentY)
  currentY = drawInfoNote(doc, 'Customer summary: clean charge summary and final price for the client.', currentY)
  currentY = drawSummaryTable(doc, document, currentY)
  currentY = drawTotals(doc, document, currentY, isInvoice)
  drawFooterBlocks(doc, document, isInvoice)

  if (includeDetailedSecondPage) {
    doc.addPage()
    drawHeader(doc, document, 'DETAILED CHARGES', number)
    currentY = drawClientDetails(doc, document)
    currentY = drawInfoNote(doc, 'Detailed view: full charge breakdown, quantities, unit prices and line totals.', currentY)
    currentY = drawDetailTable(doc, document, currentY)
    drawTotals(doc, document, currentY, false)
  }

  doc.end(); return done
}

export async function POST(request: Request) {
  try {
    const decoded = await verifyBearerToken(request)
    await requirePaidAccess(decoded.uid)
    await enforceMinuteRateLimit(decoded.uid, 'email-document', Number(process.env.EMAIL_RATE_LIMIT_PER_MINUTE || 20))

    const body = await request.json()
    const to = clean(body.to)
    const document = body.document || {}
    if (!to) return NextResponse.json({ error: 'Client email is missing.' }, { status: 400 })
    const host = process.env.SMTP_HOST
    const port = Number(process.env.SMTP_PORT || 587)
    const user = process.env.SMTP_USER
    const pass = process.env.SMTP_PASS
    const from = process.env.SMTP_FROM || user
    if (!host || !user || !pass || !from) return NextResponse.json({ error: 'Email sending is not configured. Add SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS and SMTP_FROM in Vercel environment variables.' }, { status: 501 })
    const buffer = await pdfBuffer(document)
    const kind = clean(document.kind || 'Document').toLowerCase().includes('invoice') ? 'Invoice' : 'Quote'
    const number = clean(document.number || '')
    const businessName = businessNameFor(document)
    const subject = clean(body.subject) || (businessName ? `${businessName} ${kind} ${number}` : `${kind} ${number}`)
    const filename = clean(body.filename) || `${kind}-${number || Date.now()}.pdf`
    const transporter = createTransport({ host, port, secure: port === 465, auth: { user, pass } })
    await transporter.sendMail({ from, to, subject, text: clean(body.message) || `Please find attached ${kind.toLowerCase()} ${number}.`, attachments: [{ filename, content: buffer, contentType: 'application/pdf' }] })
    return NextResponse.json({ ok: true })
  } catch (err: any) { console.error('Email document failed', err); return NextResponse.json({ error: err?.message || 'Could not send email.' }, { status: 500 }) }
}
