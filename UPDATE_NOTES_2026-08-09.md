# The Accountant update — Quote/Invoice workflow

Implemented:
- Client Find search in Quotes and Invoices (name / phone / email).
- Job Find search in Quotes and Invoices (job number / job name).
- Quote Find & Prefill in Invoices.
- Selecting a quote copies client details, linked job, GST setting and all quote line items into the invoice for adjustment.
- Invoice stores linkedQuoteId / convertedFromQuote for traceability.
- Existing quotes now have a "Create Invoice from Quote" action.
- Quotes list has a one-click create-invoice action.
- Invoice new route accepts ?quoteId=... and auto-prefills from that quote.
- Includes the previously hardened AIQuotePage.tsx replacement that fixes [object Object] rendering.

Validation note:
- TypeScript syntax check passed for the modified files.
- Full npm typecheck could not be run in this environment because the configured package registry returned 404 for picomatch during npm install.
