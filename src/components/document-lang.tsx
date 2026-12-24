import { getLocale } from "next-intl/server";

import { DocumentLangSync } from "@/components/document-lang-sync";

// Spec 0013: <html lang> follows the UI locale. The root layout stays in the
// static shell (cacheComponents), so it keeps `lang="en"` and this reads the
// locale cookie inside its own Suspense, then sets the real value.
export async function DocumentLang() {
  return <DocumentLangSync lang={await getLocale()} />;
}
