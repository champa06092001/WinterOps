import crypto from 'node:crypto';
import nodemailer from 'nodemailer';
import { env } from '../config/env.js';
import { getRepository } from '../db/repository.js';
import { type RegionalLanguageCode, translatePlanAlert } from './alertTranslationService.js';

export interface AlertDispatchResult {
  channels: string[];
  dispatchedCount: number;
  languageCode: RegionalLanguageCode;
  languageName: string;
  nativeLanguageName: string;
  translatedMessage: string;
  translationSource: 'llm' | 'template' | 'english';
}

export interface DispatchAlertOptions {
  districtId?: string;
  stateName?: string;
}

/**
 * Pre-production replacement for Amazon SNS.
 * Always persists auditable records in `alert_logs` (including regional-language SNS/SMS).
 * If SMTP or Telegram credentials are configured in `.env`, also sends real messages.
 */
export async function dispatchPlanAlerts(
  planId: string,
  districtName: string,
  summary: string,
  approverName: string,
  recipientEmailOverride?: string,
  options?: DispatchAlertOptions
): Promise<AlertDispatchResult> {
  const repo = getRepository();
  const now = new Date().toISOString();

  let stateName = options?.stateName;
  if (!stateName && options?.districtId) {
    const district = await repo.getDistrictById(options.districtId);
    stateName = district?.state;
  }

  const translation = await translatePlanAlert({
    planId,
    districtId: options?.districtId,
    districtName,
    stateName,
    summary,
    approverName,
  });

  const message = translation.englishMessage;
  const regionalMessage = translation.translatedMessage;
  const channels: string[] = ['in-app-audit', 'sns-sms'];

  await repo.insertAlertLog({
    alert_id: `alt-${crypto.randomUUID().slice(0, 8)}`,
    plan_id: planId,
    channel: 'in-app-audit',
    recipient: `${districtName} Volunteer Dispatch`,
    message,
    status: 'DELIVERED',
    created_at: now,
  });

  await repo.insertAlertLog({
    alert_id: `alt-${crypto.randomUUID().slice(0, 8)}`,
    plan_id: planId,
    channel: 'sns-sms',
    recipient: `${districtName} Regional SMS (${translation.languageName} / ${translation.languageCode})`,
    message: regionalMessage,
    status: 'DELIVERED',
    created_at: now,
  });

  const outboundText =
    translation.languageCode === 'en'
      ? message
      : `${regionalMessage}\n\n[EN] ${message}`;

  // Optional SMTP Email dispatch (uses override -> ALERT_EMAIL_TO -> SMTP_USER)
  const emailRecipient = recipientEmailOverride || env.ALERT_EMAIL_TO || env.SMTP_USER;
  if (env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASS && emailRecipient) {
    try {
      const smtpPass = env.SMTP_PASS.replace(/\s+/g, '');
      const transporter = nodemailer.createTransport({
        host: env.SMTP_HOST,
        port: env.SMTP_PORT ?? 587,
        secure: (env.SMTP_PORT ?? 587) === 465,
        auth: { user: env.SMTP_USER, pass: smtpPass },
      });
      await transporter.sendMail({
        from: env.SMTP_USER,
        to: emailRecipient,
        subject: `[WinterOps Alert - ${translation.languageName}] ${districtName} Response Plan ${planId} Approved`,
        text: outboundText,
      });
      await repo.insertAlertLog({
        alert_id: `alt-${crypto.randomUUID().slice(0, 8)}`,
        plan_id: planId,
        channel: 'email-smtp',
        recipient: emailRecipient,
        message: outboundText,
        status: 'SENT',
        created_at: now,
      });
      channels.push('email-smtp');
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'SMTP error';
      console.error('[NotificationService] Email dispatch failed:', errMsg);
      await repo.insertAlertLog({
        alert_id: `alt-${crypto.randomUUID().slice(0, 8)}`,
        plan_id: planId,
        channel: 'email-smtp',
        recipient: emailRecipient,
        message: `${outboundText} (Error: ${errMsg})`,
        status: 'FAILED',
        created_at: now,
      });
    }
  }

  // Optional Telegram Bot dispatch
  if (env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID) {
    try {
      const tgRes = await fetch(
        `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ chat_id: env.TELEGRAM_CHAT_ID, text: outboundText }),
        }
      );
      await repo.insertAlertLog({
        alert_id: `alt-${crypto.randomUUID().slice(0, 8)}`,
        plan_id: planId,
        channel: 'telegram',
        recipient: env.TELEGRAM_CHAT_ID,
        message: outboundText,
        status: tgRes.ok ? 'SENT' : 'FAILED',
        created_at: now,
      });
      if (tgRes.ok) channels.push('telegram');
    } catch {
      await repo.insertAlertLog({
        alert_id: `alt-${crypto.randomUUID().slice(0, 8)}`,
        plan_id: planId,
        channel: 'telegram',
        recipient: env.TELEGRAM_CHAT_ID,
        message: outboundText,
        status: 'FAILED',
        created_at: now,
      });
    }
  }

  return {
    channels,
    dispatchedCount: channels.length,
    languageCode: translation.languageCode,
    languageName: translation.languageName,
    nativeLanguageName: translation.nativeLanguageName,
    translatedMessage: translation.translatedMessage,
    translationSource: translation.translationSource,
  };
}
