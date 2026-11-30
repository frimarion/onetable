import ExcelJS from 'exceljs';

export type GuestsExcelRow = {
  id: string;
  nickname: string;
  fullName: string;
  statusId: string;
  membershipId: string;
  phone: string;
  telegram: string;
  instagram: string;
  telegramConsent: boolean;
  primarySource: string;
  lastCampaignSource: string;
  visitsCount: number;
  globalGames: number;
  seasonPts: number;
  barDeposit: number;
  netSpent: number;
  avgCheckPerVisit: number;
  firstVisitMsk: string;
  lastVisitMsk: string;
  registeredDateMsk: string;
};

export type GuestsExcelDataset = {
  clubId: string;
  generatedAt: number;
  rows: GuestsExcelRow[];
};

export type RetentionGuestExcelRow = {
  playerId: string;
  nickname: string;
  name: string;
  source: string;
  membershipId: string;
  telegramConsent: boolean;
  firstVisitMsk: string;
  lastVisitMsk: string;
  visitsInPeriod: number;
  totalVisitsUpToEnd: number;
  daysSinceLastVisit: number;
  isFirstInPeriod: boolean;
  returned7d: boolean;
  returned14d: boolean;
  returned30d: boolean;
  isInactive30d: boolean;
};

export type RetentionExcelDataset = {
  clubId: string;
  fromMsk: string;
  toMsk: string;
  generatedAt: number;
  retention: {
    totalVisitsInPeriod: number;
    uniqueGuestsInPeriod: number;
    firstTimeGuestsInPeriod: number;
    oneVisitCount: number;
    twoPlusVisitsCount: number;
    returnedIn7Days: number;
    returnedIn14Days: number;
    returnedIn30Days: number;
    returnedIn7DaysPct: number;
    returnedIn14DaysPct: number;
    returnedIn30DaysPct: number;
    inactiveCount: number;
    avgVisitsPerGuest: number;
    guestRows: RetentionGuestExcelRow[];
  };
  finance: {
    grossPurchases: number;
    confirmedRefunds: number;
    revenue: number;
    eligibleChecksCount: number;
    avgCheck: number;
    byCategory?: Record<string, number>;
    byMethod?: Record<string, number>;
  } | null;
};

const headerFill = 'FFF1F3F5';
const summaryFill = 'FFFFF2CC';
const gridBorder = { style: 'thin', color: { argb: 'FFDDDDDD' } } as const;
const intFmt = '#,##0;[Red]-#,##0;"0"';
const rubFmt = '#,##0" ₽";[Red]-#,##0" ₽";"0 ₽"';

function styleRow(row: ExcelJS.Row, colCount: number, bgArgb?: string, bold = false) {
  row.height = 18;
  for (let col = 1; col <= colCount; col++) {
    const cell = row.getCell(col);
    if (bgArgb) {
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bgArgb } };
    }
    cell.font = { name: 'Calibri', size: 11, color: { argb: 'FF202124' }, bold };
    cell.alignment = { vertical: 'middle' };
    cell.border = { bottom: gridBorder, right: gridBorder };
  }
}

function createSheetWithHeader(
  wb: ExcelJS.Workbook,
  title: string,
  subtitle: string,
  headers: string[],
  widths: number[],
): ExcelJS.Worksheet {
  const sheet = wb.addWorksheet(title, {
    views: [{ state: 'frozen', ySplit: 3, showGridLines: false }],
    pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: '1:3' },
  });
  sheet.columns = widths.map(width => ({ width }));

  sheet.mergeCells(1, 1, 1, widths.length);
  const tCell = sheet.getCell(1, 1);
  tCell.value = title;
  tCell.font = { name: 'Calibri', size: 14, bold: true, color: { argb: 'FF202124' } };
  sheet.getRow(1).height = 22;

  sheet.mergeCells(2, 1, 2, widths.length);
  const sCell = sheet.getCell(2, 1);
  sCell.value = subtitle;
  sCell.font = { name: 'Calibri', size: 11, color: { argb: 'FF5F6368' } };
  sheet.getRow(2).height = 17;

  const headRow = sheet.addRow(headers);
  styleRow(headRow, widths.length, headerFill, true);
  headRow.height = 21;
  return sheet;
}

export async function buildBigGameGuestsWorkbookBuffer(dataset: GuestsExcelDataset): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'OneTable × BIG GAME';
  const rows = Array.isArray(dataset.rows) ? dataset.rows : [];
  const genDate = new Date(dataset.generatedAt || Date.now()).toLocaleString('ru-RU', { timeZone: 'Europe/Moscow' });

  const headers = [
    'ID гостя',
    'Никнейм',
    'Имя и фамилия',
    'Карта клуба',
    'Спортивный статус',
    'Телефон',
    'Telegram',
    'Согласие TG',
    'Первичный источник',
    'Последняя кампания',
    'Визитов',
    'Турниров',
    'Очки сезона',
    'Депозит бара, ₽',
    'Потрачено, ₽',
    'Средний чек, ₽',
    'Первый визит',
    'Последний визит',
    'Регистрация',
  ];
  const widths = [12, 18, 24, 13, 16, 18, 16, 13, 22, 20, 10, 11, 13, 15, 15, 15, 14, 15, 14];

  const sheet = createSheetWithHeader(
    wb,
    'База гостей BIG GAME',
    `Сформировано: ${genDate} МСК · Активных профилей: ${rows.length}`,
    headers,
    widths,
  );

  for (const r of rows) {
    const row = sheet.addRow([
      r.id,
      r.nickname,
      r.fullName,
      r.membershipId,
      r.statusId,
      r.phone || '—',
      r.telegram || '—',
      r.telegramConsent ? 'Да' : 'Нет',
      r.primarySource || '—',
      r.lastCampaignSource || '—',
      r.visitsCount,
      r.globalGames,
      r.seasonPts,
      r.barDeposit,
      r.netSpent,
      r.avgCheckPerVisit,
      r.firstVisitMsk || '—',
      r.lastVisitMsk || '—',
      r.registeredDateMsk || '—',
    ]);
    styleRow(row, widths.length);
    row.getCell(11).numFmt = intFmt;
    row.getCell(12).numFmt = intFmt;
    row.getCell(13).numFmt = intFmt;
    row.getCell(14).numFmt = rubFmt;
    row.getCell(15).numFmt = rubFmt;
    row.getCell(16).numFmt = rubFmt;
  }

  return Buffer.from(await wb.xlsx.writeBuffer());
}

export async function buildBigGameRetentionWorkbookBuffer(dataset: RetentionExcelDataset): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'OneTable × BIG GAME';
  const ret = dataset.retention;
  const fin = dataset.finance;

  // Лист 1: Сводка KPI удержания 7/14/30 и финансов
  const summarySheet = createSheetWithHeader(
    wb,
    'Сводка удержания и выручки',
    `Период МСК: ${dataset.fromMsk} — ${dataset.toMsk}`,
    ['Показатель', 'Значение', 'Комментарий'],
    [38, 20, 44],
  );

  const kpiRows: [string, string | number, string, string?][] = [
    ['Уникальных гостей за период', ret.uniqueGuestsInPeriod, 'Дедупликация: не более 1 визита в календарный день МСК', intFmt],
    ['Подтверждённых физических визитов', ret.totalVisitsInPeriod, 'Без учёта ре-энтри внутри одного дня', intFmt],
    ['Среднее число визитов на гостя', ret.avgVisitsPerGuest, 'За выбранный период'],
    ['Пришли 1 раз за период', ret.oneVisitCount, 'Гости с ровно 1 визитом в периоде', intFmt],
    ['Пришли 2+ раза за период', ret.twoPlusVisitsCount, 'Повторные посетители периода', intFmt],
    ['Новых гостей (1-й визит в периоде)', ret.firstTimeGuestsInPeriod, 'База для расчёта когорт возврата 7/14/30 дн.', intFmt],
    ['Вернулись за 7 дней', `${ret.returnedIn7Days} (${ret.returnedIn7DaysPct}%)`, 'Второй визит не позднее 7 дней после первого'],
    ['Вернулись за 14 дней', `${ret.returnedIn14Days} (${ret.returnedIn14DaysPct}%)`, 'Второй визит не позднее 14 дней после первого'],
    ['Вернулись за 30 дней', `${ret.returnedIn30Days} (${ret.returnedIn30DaysPct}%)`, 'Второй визит не позднее 30 дней после первого'],
    ['Неактивные 30+ дней на конец периода', ret.inactiveCount, 'Со дня последнего визита прошло >= 30 дней', intFmt],
  ];

  for (const [label, val, note, numFmt] of kpiRows) {
    const row = summarySheet.addRow([label, val, note]);
    styleRow(row, 3);
    if (numFmt && typeof val === 'number') row.getCell(2).numFmt = numFmt;
  }

  if (fin) {
    const sep = summarySheet.addRow(['Финансовая аналитика за период', fin.revenue, 'Чистая подтверждённая выручка за вычетом возвратов']);
    styleRow(sep, 3, summaryFill, true);
    sep.getCell(2).numFmt = rubFmt;

    const finRows: [string, number, string, string][] = [
      ['Валовые подтверждённые чеки', fin.grossPurchases, 'Только статус confirmed', rubFmt],
      ['Подтверждённые возвраты', fin.confirmedRefunds, 'Вычитаются на дату подтверждения возврата', rubFmt],
      ['Количество чеков в расчёте среднего', fin.eligibleChecksCount, 'Без полностью возвращённых операций', intFmt],
      ['Средний чек клуба', fin.avgCheck, 'По всем категориям услуг за период', rubFmt],
    ];
    for (const [label, val, note, fmtStr] of finRows) {
      const r = summarySheet.addRow([label, val, note]);
      styleRow(r, 3);
      r.getCell(2).numFmt = fmtStr;
    }

    if (fin.byCategory) {
      for (const [catName, catSum] of Object.entries(fin.byCategory)) {
        const r = summarySheet.addRow([`Категория: ${catName}`, Number(catSum || 0), 'Чистая выручка категории']);
        styleRow(r, 3);
        r.getCell(2).numFmt = rubFmt;
      }
    }
  }

  // Лист 2: Поимённая детализация гостей
  const detailHeaders = [
    'ID гостя',
    'Никнейм',
    'Имя',
    'Карта',
    'Источник',
    'Согласие TG',
    'Первый визит',
    'Последний визит',
    'Визитов в периоде',
    'Визитов всего',
    'Дней без визита',
    'Возврат 7д',
    'Возврат 14д',
    'Возврат 30д',
    'Спящий 30+д',
  ];
  const detailWidths = [12, 18, 18, 12, 22, 13, 14, 14, 16, 14, 15, 12, 12, 12, 13];
  const detailSheet = createSheetWithHeader(
    wb,
    'Детализация по гостям',
    `Период МСК: ${dataset.fromMsk} — ${dataset.toMsk} · Гостей в выборке: ${ret.guestRows.length}`,
    detailHeaders,
    detailWidths,
  );

  for (const g of ret.guestRows) {
    const row = detailSheet.addRow([
      g.playerId,
      g.nickname,
      g.name || '—',
      g.membershipId,
      g.source,
      g.telegramConsent ? 'Да' : 'Нет',
      g.firstVisitMsk,
      g.lastVisitMsk,
      g.visitsInPeriod,
      g.totalVisitsUpToEnd,
      g.daysSinceLastVisit,
      g.isFirstInPeriod ? (g.returned7d ? 'Да' : 'Нет') : '—',
      g.isFirstInPeriod ? (g.returned14d ? 'Да' : 'Нет') : '—',
      g.isFirstInPeriod ? (g.returned30d ? 'Да' : 'Нет') : '—',
      g.isInactive30d ? 'Да' : 'Нет',
    ]);
    styleRow(row, detailWidths.length);
    row.getCell(9).numFmt = intFmt;
    row.getCell(10).numFmt = intFmt;
    row.getCell(11).numFmt = intFmt;
  }

  return Buffer.from(await wb.xlsx.writeBuffer());
}
