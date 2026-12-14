import nodemailer from 'nodemailer';
import { formatCurrencyMinor } from './finance.ts';

export interface ReceiptDispatchInput {
  receiptNumber: string;
  workspaceName: string;
  groupName: string;
  recipientEmail: string;
  recipientName: string;
  currency: string;
  grossAmountMinor: number;
  platformFeeMinor: number;
  managementFeeMinor: number;
  netGroupFundMinor: number;
  roundNumber: number;
  paymentMethod: string;
}

export async function dispatchPaymentReceiptEmail(input: ReceiptDispatchInput): Promise<{
  deliveryStatus: 'sent_smtp' | 'recorded_outbox' | 'failed';
  deliveryNote: string;
}> {
  const smtpHost = process.env['SMTP_HOST']?.trim();
  const smtpUser = process.env['SMTP_USER']?.trim();
  const smtpPass = process.env['SMTP_PASS']?.trim();
  const smtpPort = Number(process.env['SMTP_PORT'] || '587');
  const smtpFrom = process.env['SMTP_FROM']?.trim() || 'receipts@aderaledger.local';

  if (!smtpHost) {
    return {
      deliveryStatus: 'recorded_outbox',
      deliveryNote: 'SMTP_HOST not configured; receipt stored in verifiable outbox ledger.',
    };
  }

  try {
    const transporter = nodemailer.createTransport({
      host: smtpHost,
      port: smtpPort,
      secure: smtpPort === 465,
      auth: smtpUser && smtpPass ? { user: smtpUser, pass: smtpPass } : undefined,
    });

    const textBody = [
      `${input.workspaceName} — Payment Receipt ${input.receiptNumber}`,
      `Member: ${input.recipientName} (${input.recipientEmail})`,
      `Group: ${input.groupName} · Round ${input.roundNumber}`,
      `Payment Method: ${input.paymentMethod}`,
      `Gross Contribution: ${formatCurrencyMinor(input.grossAmountMinor, input.currency)}`,
      `Platform Fee: ${formatCurrencyMinor(input.platformFeeMinor, input.currency)}`,
      `Management Fee: ${formatCurrencyMinor(input.managementFeeMinor, input.currency)}`,
      `Net Group Pool Credit: ${formatCurrencyMinor(input.netGroupFundMinor, input.currency)}`,
    ].join('\n');

    await transporter.sendMail({
      from: smtpFrom,
      to: input.recipientEmail,
      subject: `Payment Receipt ${input.receiptNumber} — ${input.groupName}`,
      text: textBody,
    });

    return {
      deliveryStatus: 'sent_smtp',
      deliveryNote: `Delivered via SMTP host ${smtpHost}`,
    };
  } catch (error) {
    console.error('Receipt email SMTP dispatch failed:', error);
    return {
      deliveryStatus: 'failed',
      deliveryNote: error instanceof Error ? error.message : 'SMTP delivery error',
    };
  }
}
