import { jsPDF } from 'jspdf';
import * as XLSX from 'xlsx';
import type { Expense, Income, RationTransaction } from '../types.ts';

export interface WebReportPayload {
  familyName: string;
  familyCode: string;
  reportTitle: string;
  periodLabel: string;
  totalIncome: number;
  totalExpenses: number;
  totalRation: number;
  monthlyBudget: number;
  savings: number;
  categoryTotals: Array<{ name: string; amount: number }>;
  memberTotals: Array<{ name: string; amount: number }>;
  expenses: Expense[];
  rations: RationTransaction[];
  incomes: Income[];
}

function fmtMoney(n: number): string {
  return `Rs. ${n.toFixed(2)}`;
}

function fmtDate(ms: number): string {
  return new Date(ms).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function exportReportToPdf(payload: WebReportPayload) {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  let y = 44;

  const ensureSpace = (needed: number) => {
    if (y + needed > 800) {
      doc.addPage();
      y = 44;
    }
  };

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.setTextColor(15, 41, 74);
  doc.text(`Sintu and Parasant Smart Kharcha Home — ${payload.reportTitle}`, 40, y);
  y += 18;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(71, 85, 105);
  doc.text(`${payload.familyName} (${payload.familyCode})  |  Period: ${payload.periodLabel}`, 40, y);
  y += 12;
  doc.setDrawColor(220, 227, 238);
  doc.line(40, y, 555, y);
  y += 22;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 41, 74);
  doc.text('Financial Summary', 40, y);
  y += 18;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  const kpis = [
    `Monthly Budget: ${fmtMoney(payload.monthlyBudget)}`,
    `Total Income: ${fmtMoney(payload.totalIncome)}`,
    `Total Expenses: ${fmtMoney(payload.totalExpenses)}`,
    `Ration Expenses: ${fmtMoney(payload.totalRation)}`,
    `Net Savings: ${fmtMoney(payload.savings)}`,
  ];
  for (const line of kpis) {
    doc.text(line, 48, y);
    y += 15;
  }
  y += 10;

  if (payload.categoryTotals.length > 0) {
    ensureSpace(40);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(15, 41, 74);
    doc.text('Category Breakdown', 40, y);
    y += 16;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(15, 23, 42);
    for (const c of payload.categoryTotals) {
      ensureSpace(16);
      doc.text(c.name.slice(0, 42), 48, y);
      doc.text(fmtMoney(c.amount), 430, y);
      y += 14;
    }
    y += 10;
  }

  if (payload.memberTotals.length > 0) {
    ensureSpace(40);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(15, 41, 74);
    doc.text('Member Breakdown', 40, y);
    y += 16;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(15, 23, 42);
    for (const m of payload.memberTotals) {
      ensureSpace(16);
      doc.text(m.name.slice(0, 42), 48, y);
      doc.text(fmtMoney(m.amount), 430, y);
      y += 14;
    }
    y += 10;
  }

  if (payload.rations.length > 0) {
    ensureSpace(40);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(15, 41, 74);
    doc.text(`Ration Purchases (${payload.rations.length})`, 40, y);
    y += 16;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    for (const r of payload.rations) {
      ensureSpace(16);
      doc.text(`${fmtDate(r.purchaseDate)} | ${r.productName.slice(0, 22)} (${r.quantity} ${r.unit}) | ${r.addedByName.slice(0, 14)}`, 44, y);
      doc.text(fmtMoney(r.totalAmount), 455, y);
      y += 14;
    }
    y += 10;
  }

  if (payload.expenses.length > 0) {
    ensureSpace(40);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(15, 41, 74);
    doc.text(`Household Expenses (${payload.expenses.length})`, 40, y);
    y += 16;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    for (const e of payload.expenses) {
      ensureSpace(16);
      doc.text(`${fmtDate(e.expenseDate)} | ${e.categoryName.slice(0, 20)} - ${e.description.slice(0, 18)} | ${e.paymentMethod}`, 44, y);
      doc.text(fmtMoney(e.amount), 455, y);
      y += 14;
    }
  }

  const slug = payload.reportTitle.toLowerCase().replace(/[^a-z0-9]+/g, '_');
  doc.save(`smart_ghar_kharcha_${slug}.pdf`);
}

export function exportReportToExcel(payload: WebReportPayload) {
  const wb = XLSX.utils.book_new();

  const summaryRows = [
    ['Sintu and Parasant Smart Kharcha Home', payload.reportTitle],
    ['Family', `${payload.familyName} (${payload.familyCode})`],
    ['Period', payload.periodLabel],
    ['Monthly Budget', payload.monthlyBudget],
    ['Total Income', payload.totalIncome],
    ['Total Expenses', payload.totalExpenses],
    ['Ration Expenses', payload.totalRation],
    ['Net Savings', payload.savings],
    [],
    ['Category', 'Amount (INR)'],
    ...payload.categoryTotals.map((c) => [c.name, c.amount]),
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(summaryRows), 'Summary');

  const rationRows = [
    ['Date', 'Product', 'Category', 'Quantity', 'Unit', 'Rate', 'Total Amount', 'Shop', 'Added By', 'Notes'],
    ...payload.rations.map((r) => [
      fmtDate(r.purchaseDate),
      r.productName,
      r.categoryName,
      r.quantity,
      r.unit,
      r.ratePerUnit,
      r.totalAmount,
      r.shopName,
      r.addedByName,
      r.notes,
    ]),
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rationRows), 'Ration');

  const expenseRows = [
    ['Date', 'Category', 'Amount', 'Payment Method', 'Description', 'Added By'],
    ...payload.expenses.map((e) => [
      fmtDate(e.expenseDate),
      e.categoryName,
      e.amount,
      e.paymentMethod,
      e.description,
      e.addedByName,
    ]),
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(expenseRows), 'Expenses');

  const incomeRows = [
    ['Date', 'Source', 'Amount', 'Description', 'Added By'],
    ...payload.incomes.map((i) => [
      fmtDate(i.incomeDate),
      i.sourceName,
      i.amount,
      i.description,
      i.addedByName,
    ]),
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(incomeRows), 'Income');

  const slug = payload.reportTitle.toLowerCase().replace(/[^a-z0-9]+/g, '_');
  XLSX.writeFile(wb, `smart_ghar_kharcha_${slug}.xlsx`);
}
