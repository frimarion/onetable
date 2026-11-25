import type { ServerResponse } from 'node:http';
import type { Snapshot } from '../shared/model.ts';
import { buildPaymentWorkbook, type PaymentReport } from '../shared/paymentWorkbook.ts';
import { paymentReportName } from '../shared/payments.ts';
import { DomainError } from './validation.ts';

export function paymentReportIds(value: unknown): string[] {
  if (!Array.isArray(value) || !value.length ||
      !value.every(id => typeof id === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(id))) {
    throw new DomainError('Выберите турниры для отчёта', 400);
  }
  return [...new Set<string>(value)];
}

export async function paymentWorkbook(data: Snapshot | PaymentReport) {
  const report = 'tournaments' in data ? data : { ...data, tournaments: [data] };
  return Buffer.from(await buildPaymentWorkbook(report).xlsx.writeBuffer());
}

export async function sendPaymentWorkbook(res: ServerResponse, data: PaymentReport) {
  const file = await paymentWorkbook(data);
  const filename = paymentReportName(data.tournaments.map(({ tournament }) => tournament));
  res.writeHead(200, {
    'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'Content-Disposition': "attachment; filename*=UTF-8''" + encodeURIComponent(filename).replaceAll("'", '%27'),
    'Cache-Control': 'no-store',
  });
  res.end(file);
}
