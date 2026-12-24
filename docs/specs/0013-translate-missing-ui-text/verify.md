# Verify: Quality, missing translations · spec 0013 · updated 2026-12-24

_Steps derived from spec 0013 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones. Each slice appends its own._

## Slice 1: guard and builder UI

### UI / manual

- [ ] Set the language to Français, open a resume in the builder, expand every section → every label, placeholder, button and `aria-label` is French; the header says "Tout développer" → AC-3
- [ ] Edit a field and wait → the save toast reads "ENREGISTREMENT…" then "ENREGISTRÉ"; open the same resume in a second tab and save there, then save in the first → "MODIFIÉ AILLEURS" with a French description → AC-3
- [ ] In Personnaliser, the template names, filters ("Tous", "Deux colonnes"), font choices ("Sans empattement"; Inter, Lora, Lato unchanged) and the short month date sample ("mars 2022") are French → AC-3
- [ ] Target country list shows country names in French (États-Unis, Royaume-Uni, Allemagne) → AC-3 (country names come from `Intl.DisplayNames`)
- [ ] Repeat in Română and Español: spot check the same screens, Romanian first → AC-14
- [ ] With Română chosen, type ș ț ă î â in the full name → they render in the template font in the preview, not a fallback font → AC-11
- [ ] In any language, inspect `<html>` after the page loads → `lang` matches the chosen language → AC-4 (html lang)
- [ ] Switch back to English → every builder string reads word for word as before this change → AC-3

### Commands

- [ ] `pnpm vitest run src/lib/i18n` → the hardcoded text guard, catalog parity (including the English copy check) and `useUiText` tests pass → AC-1, AC-2
- [ ] Add `<span>Hello there</span>` to any builder component → the guard fails naming that file and line; remove it → AC-1
- [ ] Set any `fr` value equal to its `en` value → the parity test fails naming the key; revert → AC-2
- [ ] `pnpm vitest run src/lib/resume/font-subsets.test.ts` → every font loads `latin-ext` → AC-11
- [ ] `pnpm build && pnpm playwright test e2e/no-english.spec.ts --project=chromium` → the French builder check and the 375 px check pass → AC-12

## Acceptance criteria coverage (slice 1)

- AC-1 guard steps · AC-2 parity step · AC-3 builder UI steps · AC-11 font steps · AC-12 e2e step · AC-14 spot check step
- Not yet covered (later slices): AC-4 to AC-10, AC-12 for the other screens, AC-13

## Slice 5: emails

### UI / manual

- [ ] Set the language to Français, open "Mot de passe oublié", ask for a reset for a real account → the email arrives in French (subject "Réinitialisez votre mot de passe Jovra", French body and link note), though it is sent from `after()` → AC-10
- [ ] Still in Français, sign up, then sign in with a login link, then change the password → the verification, login link and "password changed" emails are all French; the change email shows the date French style plus `UTC` (for example "24 décembre 2026 à 14:05 UTC") → AC-10
- [ ] Locally with `EMAIL_TRANSPORT=noop`, repeat the reset in Română → the server log line `[email:noop] Resetează-ți parola Jovra -> …` shows the Romanian subject → AC-10

### Commands

- [ ] `pnpm vitest run src/lib/email.test.ts` → each email rendered in `fr` holds no `en` catalog value, values are HTML escaped, dates are in the locale plus `UTC` → AC-10
- [ ] `pnpm vitest run src/app/actions/auth.test.ts -t "reader's language"` → the reset goes out in `fr` even when the locale can no longer be read inside `after()` → AC-10

## Acceptance criteria coverage (slice 5)

- AC-10 manual and command steps above
