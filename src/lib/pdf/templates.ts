import Handlebars from "handlebars";
import "server-only";

// One shared structural template — sections all go through the same generic
// {{#each}} block regardless of type (employment/education/custom sections
// all become { items: [...] }, skills becomes { text: "..." }), so adding a
// new section type never means touching this template. Per-template look
// (minimal/modern/classic) comes entirely from the injected CSS.
const SOURCE = `
<!DOCTYPE html>
<html>
  <head>
    <meta charset="utf-8" />
    <style>{{{css}}}</style>
  </head>
  <body>
    <h1>{{fullName}}</h1>
    {{#if headline}}<p class="headline">{{headline}}</p>{{/if}}
    {{#if contactLine}}<p class="contact">{{contactLine}}</p>{{/if}}
    {{#if summary}}<p class="summary">{{summary}}</p>{{/if}}
    {{#each sections}}
      <section>
        <h3>{{title}}</h3>
        {{#if items}}
          {{#each items}}
            <div class="entry">
              <div class="entry-row">
                <span class="entry-title">{{title}}</span>
                {{#if meta}}<span class="entry-meta">{{meta}}</span>{{/if}}
              </div>
              {{#if description}}<p class="entry-desc">{{description}}</p>{{/if}}
            </div>
          {{/each}}
        {{else}}
          <p class="text">{{text}}</p>
        {{/if}}
      </section>
    {{/each}}
  </body>
</html>
`;

const compiled = Handlebars.compile(SOURCE);

export function renderResumeHtml(data: {
  css: string;
  fullName: string;
  headline: string;
  contactLine: string;
  summary: string;
  sections: unknown[];
}) {
  return compiled(data);
}

// The letter body comes from Tiptap, sanitized via DOMPurify at write time
// (saveCoverLetterAction) before it's ever persisted — injected unescaped via
// {{{body}}} (Handlebars' triple-stash) since it's already-safe HTML, not
// text that needs Handlebars' own escaping.
const COVER_LETTER_SOURCE = `
<!DOCTYPE html>
<html>
  <head>
    <meta charset="utf-8" />
    <style>{{{css}}}</style>
  </head>
  <body>
    <p class="sender">{{fullName}}</p>
    {{#if contactLine}}<p class="contact">{{contactLine}}</p>{{/if}}
    <p class="date">{{date}}</p>
    <div class="body">{{{body}}}</div>
  </body>
</html>
`;

const compiledCoverLetter = Handlebars.compile(COVER_LETTER_SOURCE);

export function renderCoverLetterHtml(data: {
  css: string;
  fullName: string;
  contactLine: string;
  date: string;
  body: string;
}) {
  return compiledCoverLetter(data);
}
