// The help window on a page written like a library's documentation, with things in it that are no formatting, and
// a toolkit's README beside it (helpFormattingBrowser.test.ts).
import "../src/tokens.css";
import "../src/ui.css";
import { Fragment, createElement as h } from "react";
import { createRoot } from "react-dom/client";
import { HelpWindow } from "../src/help/Help.tsx";
import { ToolkitReadme } from "../src/toolkits/Toolkits.tsx";

const documentation = `<html><head><title>Marker title</title><style>.marker { color: red }</style></head><body>
<h4>Information</h4>
<p align="center" style="color: red" id="marker-id" data-marker="1" marker="1">A <b>bold</b> and <em>stressed</em> word, x<sub>1</sub><sup>2</sup>, <font color="#ff0000">red</font>.</p>
<!-- marker comment -->
<ul><li>one</li></ul><ol start="3"><li>three</li></ol><dl><dt>term</dt><dd>meaning</dd></dl>
<table border="1" cellpadding="2" summary="Values"><caption>Values</caption><thead><tr><th colspan="2">Head</th></tr></thead>
<tbody><tr><td valign="top">a</td><td bgcolor="#eeeeee">b</td></tr></tbody></table>
<pre><code>model M "kept" end M;  // a &lt;tag&gt; written as words</code></pre>
<div class="admonition marker"><p class="admonition-title marker">Note</p><p class="marker">Read this.</p></div>
<img src="modelica://Lab/Resources/picture.png" alt="A picture" width="20">
<img src="https://example.org/picture.png" alt="A picture from the web">
<img src="picture.png" alt="A picture beside nothing">
<p><a href="modelica://Modelica.Blocks">library</a> <a href="Modelica://Modelica.Math">capital</a>
<a href="https://example.org/">web</a> <a href="http://example.org/">plain web</a> <a href="mailto:lab@example.org">mail</a>
<a href="ftp://example.org/file">other scheme</a> <a href="other/page.html">relative</a> <a href="#part">part</a></p>
<marker-element>words of an unknown element</marker-element>
<custom title="Marker">words of another</custom>
<form><button type="button">words of a button</button><input value="marker input"></form>
<svg><title>marker drawing</title></svg>
<noscript><i>marker noscript</i></noscript>
<template><i>marker template</i></template>
<iframe title="marker frame"></iframe>
</body></html>`;

const provider = {
  items: () => [{ id: "class", title: "Lab.Part" }],
  page: () => ({ title: "Lab.Part", kind: "model", html: documentation }),
};
const readme = `<h1>Toolkit</h1><p><a href="docs/guide.md">guide</a> <img src="plot.png" alt="A plot">
<marker-element>words</marker-element></p>`;

createRoot(document.getElementById("root")!).render(
  h(
    Fragment,
    null,
    h(HelpWindow, { app: "Articula", provider, onClose: () => {} }),
    h(ToolkitReadme, { html: readme, base: "https://github.com/lab/toolkit/blob/main/README.md" }),
  ),
);
