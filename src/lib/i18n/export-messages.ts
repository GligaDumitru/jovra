import "server-only";

import { getLocale, getTranslations } from "next-intl/server";

import {
  EXPORT_MESSAGE_KEYS,
  type ExportMessageKey,
  type ExportMessages,
} from "./export-message-keys";

// The `Export` namespace for useExportDownload (spec 0006, AC-9), raw and
// with the locale, so the hook can format it on the client, ICU plurals
// included, with no NextIntlClientProvider (this app passes translated
// strings down as props, see src/lib/i18n/format.ts).
export async function getExportMessages(): Promise<ExportMessages> {
  const [t, locale] = await Promise.all([getTranslations("Export"), getLocale()]);
  const messages = Object.fromEntries(
    EXPORT_MESSAGE_KEYS.map((key) => [key, t.raw(key) as string]),
  ) as Record<ExportMessageKey, string>;
  return { locale, messages };
}
