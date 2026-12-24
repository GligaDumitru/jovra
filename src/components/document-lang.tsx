import { getLocale } from "next-intl/server";

import { DocumentLangSync } from "@/components/document-lang-sync";
import { AppTextSync } from "@/lib/i18n/app-text";
import { getAppText } from "@/lib/i18n/ui-text";

// Spec 0013: <html lang> follows the UI locale. The root layout stays in the
// static shell (cacheComponents), so it keeps `lang="en"` and this reads the
// locale cookie inside its own Suspense, then sets the real value. The
// shared app text (app-text.tsx) switches to that locale here too.
export async function DocumentLang() {
  const [lang, appText] = await Promise.all([getLocale(), getAppText()]);
  return (
    <>
      <DocumentLangSync lang={lang} />
      <AppTextSync value={appText} />
    </>
  );
}
