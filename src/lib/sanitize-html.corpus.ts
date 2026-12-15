// Known sanitizer bypass payloads (spec 0004, "Bypass corpus"). Shared by
// the sanitizer unit test (AC-6) and the preview render test (AC-7), so a
// `sanitize-html` upgrade or allowlist change that weakens the sanitizer
// fails CI at both levels.
//
// Every payload that can run script does so as `window.__xss=1`, so a
// render test and the share page e2e test can check one marker.

type CorpusPayload = { name: string; html: string };

const X = "window.__xss=1";

export const BYPASS_CORPUS: readonly CorpusPayload[] = [
  // Script tags
  { name: "script with content", html: `<p>a</p><script>${X}</script>` },
  { name: "script without content", html: `<p>a</p><script src="https://evil.com/x.js"></script>` },
  { name: "img onerror", html: `<img src=x onerror="${X}">` },
  { name: "svg onload", html: `<svg onload="${X}"></svg>` },
  { name: "svg script", html: `<svg><script>${X}</script></svg>` },
  {
    name: "math mutation XSS",
    html: `<math><mtext><table><mglyph><style><img src=x onerror="${X}"></style></mglyph></table></mtext></math>`,
  },
  {
    name: "noscript title breakout",
    html: `<noscript><p title="</noscript><img src=x onerror=${X}>"></p></noscript>`,
  },
  { name: "template script", html: `<template><script>${X}</script></template>` },
  { name: "textarea script", html: `<textarea><script>${X}</script></textarea>` },
  { name: "split tag", html: `<scr<script>ipt>${X}</scr</script>ipt>` },
  { name: "unclosed img", html: `<img src=x onerror=${X}//` },
  { name: "comment wrapped script", html: `<!--<script>-->${X}<!--</script>--><p>ok</p>` },
  { name: "comment breakout", html: `<!--><img src=x onerror="${X}">-->` },
  { name: "attribute breakout", html: `<p title="</p><script>${X}</script>">hi</p>` },

  // javascript: and friends
  { name: "javascript: link", html: `<a href="javascript:${X}">x</a>` },
  { name: "javascript: mixed case", html: `<a href="JaVaScRiPt:${X}">x</a>` },
  { name: "javascript: entity j", html: `<a href="&#106;avascript:${X}">x</a>` },
  { name: "javascript: entity colon", html: `<a href="javascript&colon;${X}">x</a>` },
  { name: "javascript: with tab", html: `<a href="java\tscript:${X}">x</a>` },
  { name: "javascript: with newline", html: `<a href="java\nscript:${X}">x</a>` },
  { name: "javascript: with entity tab", html: `<a href="java&#9;script:${X}">x</a>` },
  { name: "javascript: leading space", html: `<a href=" javascript:${X}">x</a>` },
  { name: "javascript: leading control", html: `<a href="\u0001javascript:${X}">x</a>` },
  { name: "vbscript:", html: `<a href="vbscript:msgbox(1)">x</a>` },
  { name: "data:text/html", html: `<a href="data:text/html,<script>${X}</script>">x</a>` },

  // Protocol relative links
  { name: "protocol relative //", html: `<a href="//evil.com">x</a>` },
  { name: "protocol relative \\\\", html: `<a href="\\\\evil.com">x</a>` },
  { name: "protocol relative /\\", html: `<a href="/\\evil.com">x</a>` },
  { name: "protocol relative leading spaces", html: `<a href="  //evil.com">x</a>` },
  { name: "protocol relative tab between", html: `<a href="/\t/evil.com">x</a>` },
  { name: "protocol relative entities", html: `<a href="&#47;&#47;evil.com">x</a>` },
  { name: "protocol relative triple slash", html: `<a href="///evil.com">x</a>` },

  // Styles
  { name: "style expression()", html: `<span style="color:expression(${X})">x</span>` },
  { name: "style url(javascript:)", html: `<span style="color:url(javascript:${X})">x</span>` },
  { name: "style named colour", html: `<span style="color:red">x</span>` },
  { name: "style two properties", html: `<span style="color:#f00;position:fixed">x</span>` },
  { name: "mark onclick", html: `<mark data-color="#ff0" onclick="${X}">x</mark>` },

  // Dangerous tags
  { name: "iframe", html: `<iframe src="javascript:${X}"></iframe>` },
  { name: "iframe srcdoc", html: `<iframe srcdoc="<script>${X}</script>"></iframe>` },
  { name: "object", html: `<object data="javascript:${X}"></object>` },
  { name: "embed", html: `<embed src="javascript:${X}">` },
  { name: "form", html: `<form action="javascript:${X}"><button>go</button></form>` },
  { name: "input autofocus onfocus", html: `<input autofocus onfocus="${X}">` },
  {
    name: "details ontoggle",
    html: `<details open ontoggle="${X}"><summary>s</summary></details>`,
  },
  { name: "base href", html: `<base href="https://evil.com/"><a href="/about">x</a>` },
  { name: "meta refresh", html: `<meta http-equiv="refresh" content="0;url=javascript:${X}">` },
  { name: "link stylesheet", html: `<link rel="stylesheet" href="https://evil.com/x.css">` },
  { name: "style import", html: `<style>@import "https://evil.com/x.css";</style>` },

  // Attributes outside the allowlist
  { name: "a target _blank", html: `<a href="https://ok.com" target="_blank">x</a>` },
  { name: "id and class", html: `<p id="x" class="y">x</p>` },
];
