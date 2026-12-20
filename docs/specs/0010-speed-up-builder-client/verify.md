# Verify: 0010 speed up the builder in the browser

Steps you can run by hand against a production build (`pnpm build && pnpm start`), signed in, on a resume with at least one employment entry. Each step names the acceptance criterion it checks.

## Slice 2: lazy editor

- [ ] **AC-3**: In DevTools, Network, reload `/builder/<id>`. The first load scripts carry no ProseMirror or linkifyjs code. The editor's chunks load a moment after the page is ready, without a click.
- [ ] **AC-4**: Throttle the network to "Slow 4G" and reload. Each description first shows the read only stand in: the editor's frame, a disabled toolbar and the stored text. An empty description shows one grey skeleton line. When the live editor swaps in, nothing on the page jumps. While it loads, the full name and the other fields still take typing, and the preview updates.
- [ ] **AC-5**: In DevTools, Network, block the request pattern for the editor's chunk (any `/_next/static/chunks/*.js` whose response contains `prosemirror`), or go offline after the page hydrates and before a description is opened. Add a position. After about a second, the note "Couldn't load the editor. Reload the page to edit this description." shows under the stand in, and the stand in can't take typing. Change the full name, and it still saves (reload to check).
- [ ] **AC-5**: Switch the app language to es, fr and ro, and repeat the step above once. The note shows in that language.
- [ ] **AC-9**: With the editor loaded, type in a description, and use bold, a list, a link, a text colour and a highlight. The preview shows each one, and after a reload the colour and highlight are still there (`hexStyleColors`).
- [ ] **AC-9**: Click "Insert example" and "Rewrite with AI" on a position. The description updates in place, as before.
