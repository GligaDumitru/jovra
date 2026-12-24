import { HomeSignedInCta } from "@/components/marketing/home-signed-in-cta";
import { HomeSignedOutCta } from "@/components/marketing/home-signed-out-cta";
import { getSession } from "@/lib/auth/dal";
import { getUiText } from "@/lib/i18n/ui-text";
import { UiTextProvider } from "@/lib/i18n/ui-text-context";
import { getImportLabels, getUploadLabels } from "@/lib/i18n/upload-messages";

// Signed-in visitors get the exact same two CTAs as signed-out ones
// (Create my resume / Upload my CV) — no separate "go to your account"
// detour. The only difference is behind the click: signed-in versions
// skip straight to the real work (create/import) instead of routing
// through the anonymous onboarding wizard or the upload dialog's email
// step, since both are already satisfied by the existing session.
export async function HomeCta() {
  const [session, uploadLabels, importLabels, uiText] = await Promise.all([
    getSession(),
    getUploadLabels(),
    getImportLabels(),
    getUiText(["Marketing", "Header", "Dashboard"]),
  ]);
  return (
    <UiTextProvider value={uiText}>
      {session?.user ? (
        <HomeSignedInCta uploadLabels={uploadLabels} importLabels={importLabels} />
      ) : (
        <HomeSignedOutCta uploadLabels={uploadLabels} />
      )}
    </UiTextProvider>
  );
}
