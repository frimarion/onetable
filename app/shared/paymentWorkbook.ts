import ExcelJS from 'exceljs';
import type { Entry, Payment, Player, Snapshot, Tournament } from './model.ts';
import { methods } from './operations.ts';
import { isCashReceiptFor, paymentLabels, paymentMethodLabel } from './payments.ts';
import { moscowInput } from './schedule.ts';

export type ReportTournament = {
  tournament: Pick<Tournament, 'id' | 'name' | 'startsAt'>;
  entries: Pick<Entry, 'playerId' | 'name' | 'nickname' | 'status' | 'reentries'>[];
  stats: Pick<Snapshot['stats'], 'entered' | 'reentries'>;
};

export type PaymentReport = {
  club: Pick<Snapshot['club'], 'name'>;
  serverTime: number;
  tournaments: ReportTournament[];
  schedule: Pick<Tournament, 'id' | 'name'>[];
  roster: Pick<Player, 'id' | 'name' | 'nickname'>[];
  payments: Payment[];
};

const summaryFill = 'FFFFF2CC';
const headerFill = 'FFF1F3F5';
const grid = { style: 'thin', color: { argb: 'FFDDDDDD' } } as const;
const integerFormat = '#,##0;[Red]-#,##0;"–"';
const dateFormat = 'dd.mm.yyyy';

function formatRow(row: ExcelJS.Row, columns: number, background?: string, bold = false) {
  row.height = 15;
  for (let column = 1; column <= columns; column++) {
    const cell = row.getCell(column);
    if (background) fill(cell, background);
    cell.font = { name: 'Calibri', size: 11, color: { argb: 'FF202124' }, bold };
    cell.alignment = { vertical: 'middle' };
    cell.border = { bottom: grid, right: grid };
  }
}

function fill(cell: ExcelJS.Cell, argb: string) {
  cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb } };
}

function reportSheet(workbook: ExcelJS.Workbook, name: string, detail: string, headers: string[], widths: number[]) {
  const sheet = workbook.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 3, showGridLines: false }],
    pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: '1:3' } });
  sheet.columns = widths.map(width => ({ width }));
  for (const [row, value] of [[1, name], [2, detail]] as const) {
    sheet.mergeCells(row, 1, row, widths.length);
    const cell = sheet.getCell(row, 1);
    cell.value = value;
    cell.font = { name: 'Calibri', size: row === 1 ? 14 : 11, color: { argb: 'FF202124' }, bold: row === 1 };
    sheet.getRow(row).height = row === 1 ? 21 : 16;
  }
  const headings = sheet.addRow(headers);
  formatRow(headings, widths.length, headerFill, true);
  headings.height = 20;
  return sheet;
}

function sum(payments: Payment[]) {
  return payments.reduce((total, payment) => total + (payment.waived ? 0 : payment.amount), 0);
}

function sheetDate(time: number | string) {
  return new Date(moscowInput(new Date(time).toISOString()) + ':00Z');
}

function addTournament(
  sheet: ExcelJS.Worksheet, { tournament, entries, stats }: ReportTournament, payments: Payment[], names: Map<string, string>,
) {
  const { id, name, startsAt } = tournament;
  const columns = sheet.columns.length;
  const totals = sheet.addRow([startsAt ? sheetDate(startsAt) : null, name]);
  sheet.mergeCells(totals.number, 2, totals.number, 3);
  formatRow(totals, columns, summaryFill, true);
  totals.getCell(1).numFmt = dateFormat;
  totals.getCell(4).value = stats.entered + stats.reentries;
  totals.getCell(18).value = stats.entered;
  for (const [column, color] of [[11, 'FFD9EAD3'], [12, 'FFCFE2F3'], [13, 'FFFCE5CD']] as const) {
    fill(totals.getCell(column), color);
  }

  const byPlayer = new Map<string, Payment[]>();
  for (const item of payments) {
    const items = byPlayer.get(item.playerId);
    if (items) items.push(item);
    else byPlayer.set(item.playerId, [item]);
  }
  const attended = new Map(entries.filter(entry => entry.status !== 'registered').map(entry => [entry.playerId, entry]));
  const players = [...new Set([...attended.keys(), ...byPlayer.keys()])]
    .sort((a, b) => (names.get(a) ?? a).localeCompare(names.get(b) ?? b, 'ru'));
  const totalsByColumn: number[] = [];
  for (const playerId of players) {
    const entry = attended.get(playerId);
    const history = byPlayer.get(playerId) ?? [];
    const currentItems = history.filter(item => item.tournamentId === id);
    const charges = currentItems.filter(item => item.kind !== 'payment');
    const cashReceipts = history.filter(item => isCashReceiptFor(item, id));
    const priorDebtReceipts = cashReceipts.filter(item => item.tournamentId !== id);
    const offCashCurrent = currentItems.filter(item => item.kind === 'payment' && !isCashReceiptFor(item, id));
    const buyIn = charges.find(item => item.kind === 'buyin');
    const charged = sum(charges);
    const received = sum(cashReceipts);
    const priorDebtPaid = sum(priorDebtReceipts);
    const offCashPaid = sum(offCashCurrent);
    const paidCurrent = received - priorDebtPaid + offCashPaid;
    const due = Math.max(0, charged - paidCurrent);
    const rowValues = [entry ? 1 + entry.reentries : charges.filter(item => item.kind === 'buyin' || item.kind === 'reentry').length,
      sum(charges.filter(item => item.kind === 'addon')), buyIn?.amount ?? null,
      charges.filter(item => (item.kind === 'buyin' || item.kind === 'reentry') && (item.waived || !item.amount)).length,
      charged, received, due, sum(cashReceipts.filter(item => item.method === 'card')), sum(cashReceipts.filter(item => item.method === 'cash')),
      sum(cashReceipts.filter(item => item.method === 'transfer')), sum(cashReceipts.filter(item => item.method === null)),
      priorDebtPaid, offCashPaid, sum(charges.filter(item => item.kind === 'reentry'))];
    const row = sheet.addRow([null, null, names.get(playerId) ?? playerId, ...rowValues]);
    formatRow(row, columns);
    row.getCell(9).value = { formula: `SUM(K${row.number}:N${row.number})`, result: received };
    row.getCell(9).font = { ...row.getCell(9).font, bold: true };
    row.getCell(10).value = { formula: `MAX(0,H${row.number}-(I${row.number}-O${row.number}+P${row.number}))`, result: due };
    if (due) row.getCell(10).font = { ...row.getCell(10).font, bold: true, color: { argb: 'FF9C261F' } };
    rowValues.forEach((value, index) => {
      const col = index + 4;
      row.getCell(col).numFmt = integerFormat;
      totalsByColumn[col] = (totalsByColumn[col] ?? 0) + (value ?? 0);
    });
  }
  for (const col of [5, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17]) {
    const cell = totals.getCell(col);
    const letter = cell.address.replace(/\d+$/, '');
    cell.value = players.length
      ? { formula: `SUM(${letter}${totals.number + 1}:${letter}${sheet.rowCount})`, result: totalsByColumn[col] ?? 0 }
      : 0;
    cell.numFmt = integerFormat;
  }
  if (!players.length) {
    const row = sheet.addRow([null, null, 'Нет начислений и оплат']);
    formatRow(row, columns);
  }
}

export function buildPaymentWorkbook(data: PaymentReport) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'OneTable';
  workbook.created = new Date(data.serverTime);
  const main = reportSheet(workbook, 'Оплаты', data.club.name + ' · суммы в рублях',
    ['Дата', 'Турнир', 'Игрок', 'Входы', 'Аддон', 'Бай-ин', 'Беспл. входы', 'Начислено', 'В кассу', 'Долг',
      methods.card, methods.cash, methods.transfer, 'Без способа', 'Прошлые долги', 'Вне кассы', 'Реэнтри, ₽', 'Игроков'],
    [13, 22, 29, 8, 10, 10, 14, 13, 12, 11, 12, 12, 14, 14, 17, 12, 13, 10]);
  const tournaments = data.tournaments.slice().sort((a, b) =>
    (a.tournament.startsAt ?? '').localeCompare(b.tournament.startsAt ?? '') || a.tournament.id.localeCompare(b.tournament.id));
  const tournamentNames = new Map(data.schedule.map(({ id, name }) => [id, name]));
  const names = new Map(data.roster.map(player => [player.id, player.nickname || player.name]));
  const byTournament = new Map(tournaments.map(({ tournament }) => [tournament.id, [] as Payment[]]));
  for (const { entries } of tournaments) {
    for (const entry of entries) {
      if (!names.has(entry.playerId)) names.set(entry.playerId, entry.nickname || entry.name);
    }
  }
  const relevant = data.payments.filter(item => {
    byTournament.get(item.tournamentId)?.push(item);
    const collected = item.collectedAtTournament;
    if (collected && collected !== item.tournamentId) byTournament.get(collected)?.push(item);
    return byTournament.has(item.tournamentId) || (collected !== null && byTournament.has(collected));
  });
  for (const item of tournaments) addTournament(main, item, byTournament.get(item.tournament.id) ?? [], names);

  const ledger = reportSheet(workbook, 'Операции', 'Дата и время по Москве · суммы в рублях',
    ['Дата и время', 'Игрок', 'Турнир начисления', 'Операция', 'Способ', 'Сумма, ₽', 'Учёт', 'Турнир приёма оплаты'],
    [20, 29, 29, 13, 22, 13, 27, 29]);
  for (const item of relevant) {
    const collected = item.collectedAtTournament ?? item.tournamentId;
    const note = item.waived ? 'Льгота' : item.method === 'prior' ? 'Учтён ранее'
      : collected !== item.tournamentId ? 'Погашение прошлого долга' : null;
    const receivedAt = item.kind === 'payment' && item.method !== 'prior'
      ? (collected === item.tournamentId ? item.tournamentName : tournamentNames.get(collected) ?? collected)
      : null;
    const row = ledger.addRow([sheetDate(item.time), names.get(item.playerId) ?? item.playerId, item.tournamentName,
      paymentLabels[item.kind], item.kind === 'payment' ? paymentMethodLabel(item.method) : null, item.waived ? 0 : item.amount, note, receivedAt]);
    formatRow(row, ledger.columns.length);
    row.getCell(1).numFmt = dateFormat + ' hh:mm';
    row.getCell(6).numFmt = integerFormat;
  }
  if (relevant.length) ledger.autoFilter = `A3:H${ledger.rowCount}`;
  else formatRow(ledger.addRow(['Операций пока нет']), ledger.columns.length);
  return workbook;
}
