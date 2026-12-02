/**
 * Minimal, zero-dependency PDF 1.4 generator for certified lease agreements
 * using actual database records (Lease, Tenant, Property, PropertyUnit).
 */
function escapePdfText(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)')
    .replace(/[^\x20-\x7E]/g, ' ');
}

export function buildLeasePdfBuffer(lease: {
  id: string;
  status: string;
  startDate: Date | string;
  endDate: Date | string;
  monthlyRent: number | string;
  securityDeposit: number | string;
  tenantName: string;
  tenantEmail?: string | null;
  tenantPhone?: string | null;
  propertyName: string;
  propertyAddress?: string | null;
  unitNumber: string;
}): Buffer {
  const start =
    lease.startDate instanceof Date
      ? lease.startDate.toISOString().split('T')[0]
      : String(lease.startDate).split('T')[0];
  const end =
    lease.endDate instanceof Date
      ? lease.endDate.toISOString().split('T')[0]
      : String(lease.endDate).split('T')[0];

  const lines: string[] = [
    'WHATSLANDLORD - RESIDENTIAL LEASE AGREEMENT',
    '============================================================',
    `Lease Reference ID : ${lease.id}`,
    `Lease Status       : ${lease.status}`,
    '',
    '1. PROPERTY & UNIT DETAILS',
    `   Property        : ${lease.propertyName}`,
    `   Address         : ${lease.propertyAddress || 'On File'}`,
    `   Unit Number     : ${lease.unitNumber}`,
    '',
    '2. TENANT DETAILS',
    `   Tenant Name     : ${lease.tenantName}`,
    `   Email           : ${lease.tenantEmail || 'On File'}`,
    `   Phone           : ${lease.tenantPhone || 'On File'}`,
    '',
    '3. LEASE TERM & FINANCIALS',
    `   Start Date      : ${start}`,
    `   End Date        : ${end}`,
    `   Monthly Rent    : $${Number(lease.monthlyRent).toFixed(2)}`,
    `   Security Deposit: $${Number(lease.securityDeposit).toFixed(2)}`,
    '',
    '4. CERTIFICATION',
    '   Generated directly from verified database lease records.',
    `   Generated At    : ${new Date().toISOString()}`,
  ];

  const streamLines = ['BT', '/F1 11 Tf', '50 750 Td', '16 TL'];
  for (const line of lines) {
    streamLines.push(`(${escapePdfText(line)}) Tj T*`);
  }
  streamLines.push('ET');
  const contentStream = streamLines.join('\n');

  const objects: string[] = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n',
    `4 0 obj\n<< /Length ${Buffer.byteLength(contentStream, 'utf8')} >>\nstream\n${contentStream}\nendstream\nendobj\n`,
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>\nendobj\n',
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += obj;
  }

  const xrefOffset = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  return Buffer.from(pdf, 'utf8');
}
