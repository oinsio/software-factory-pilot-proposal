#!/usr/bin/env node
// Собирает одностраничник из content/*.md: каждый файл — отдельный язык.
// Использование: node scripts/build.mjs  →  dist/index.html

import { readFile, readdir, mkdir, writeFile } from 'node:fs/promises';
import { join, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Lexer, marked, parseInline } from 'marked';
import { faviconSvg, icoIcon, pngIcon } from './icons.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const CONTENT_DIR = join(root, 'content');
const TEMPLATE = join(root, 'src', 'template.html');
const OUT_DIR = join(root, 'dist');

const LAYOUTS = new Set(['callout', 'security', 'checks', 'steps', 'cards', 'metrics', 'cta']);

// UI-строки по умолчанию: если в front matter языка их нет, берутся эти.
const UI_DEFAULTS = {
  ui_language: 'Language',
  ui_theme: 'Theme',
  ui_theme_system: 'System',
  ui_theme_light: 'Light',
  ui_theme_dark: 'Dark',
};

const CARD_ICONS = [
  '<circle cx="6" cy="6" r="2.5"/><circle cx="6" cy="18" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="M6 8.5v7M18 15.5V10a3 3 0 0 0-3-3h-4"/><path d="M13 5l-2 2 2 2"/>',
  '<rect x="3" y="4" width="18" height="14" rx="2"/><path d="M7 9l3 3-3 3M13 15h4"/>',
  '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h6"/>',
  '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  '<path d="M12 3l8 4v5c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V7z"/>',
  '<circle cx="12" cy="12" r="9"/><path d="M8 12l3 3 5-6"/>',
];

class ContentError extends Error {}

const esc = (s) => String(s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

const inline = (md) => parseInline(md.trim().replace(/ {2,}\n/g, '\n'));
// Произвольный блок markdown (цитаты, код, таблицы) — стандартный рендер marked.
const parseBlock = (raw) => marked.parse(raw, { async: false });

function parseFrontMatter(src, file) {
  const m = src.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (!m) throw new ContentError(`${file}: нет front matter (блок --- ... --- в начале файла)`);
  const meta = {};
  for (const line of m[1].split(/\r?\n/)) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    const kv = line.match(/^([\w-]+)\s*:\s*(.*)$/);
    if (!kv) throw new ContentError(`${file}: не удалось разобрать строку front matter: "${line}"`);
    let v = kv[2].trim().replace(/^(['"])(.*)\1$/, '$2');
    if (v === 'true') v = true; else if (v === 'false') v = false;
    meta[kv[1]] = v;
  }
  return { meta, body: src.slice(m[0].length) };
}

// "Заголовок {.steps}" → { text: "Заголовок", classes: ["steps"] }
function splitHeading(text) {
  const m = text.match(/^(.*?)\s*\{([^}]*)\}\s*$/);
  if (!m) return { text, classes: [] };
  const classes = m[2].split(/\s+/).filter(Boolean).map((c) => c.replace(/^\./, ''));
  return { text: m[1], classes };
}

function renderBlocks(tokens, { lang, layout }) {
  let out = '';
  let seenList = false;
  for (const t of tokens) {
    if (t.type === 'space' || t.type === 'hr') continue;
    if (t.type === 'paragraph') {
      const note = layout === 'metrics' && seenList;
      out += `<p${note ? ' class="note"' : ''}>${inline(t.text)}</p>\n`;
    } else if (t.type === 'list') {
      seenList = true;
      out += renderList(t, { lang, layout });
    } else {
      out += parseBlock(t.raw);
    }
  }
  return out;
}

function renderList(list, { lang, layout }) {
  const items = list.items.map((it) => it.text.trim());
  switch (layout) {
    case 'checks':
      return `<ul class="checks">\n${items.map((i) => `  <li>${inline(i)}</li>`).join('\n')}\n</ul>\n`;
    case 'steps':
      return `<ol class="steps">\n${items.map((i) => {
        // "**Название:** текст" → карточка шага с заголовком
        const m = i.match(/^\*\*(.+?)\*\*\s*[:.—-]?\s*([\s\S]*)$/);
        if (!m) return `  <li>${inline(i)}</li>`;
        let rest = m[2].trim();
        rest = rest.charAt(0).toLocaleUpperCase(lang) + rest.slice(1);
        const title = m[1].replace(/[:.]\s*$/, '');
        return `  <li><strong>${inline(title)}</strong>${inline(rest)}</li>`;
      }).join('\n')}\n</ol>\n`;
    case 'cards':
      return `<div class="cards">\n${items.map((i, n) =>
        `  <div class="card"><svg class="card-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${CARD_ICONS[n % CARD_ICONS.length]}</svg>${inline(i)}</div>`
      ).join('\n')}\n</div>\n`;
    case 'metrics':
      return `<ul class="metrics">\n${items.map((i) => `  <li>${inline(i.replace(/[,;.]\s*$/, ''))}</li>`).join('\n')}\n</ul>\n`;
    default:
      return parseBlock(list.raw);
  }
}

function renderLanguage({ meta, body }, file) {
  const lang = meta.lang;
  const tokens = new Lexer().lex(body);

  // Делим документ: всё до первого "##" — шапка (hero), дальше — разделы.
  const hero = [];
  const sections = [];
  for (const t of tokens) {
    if (t.type === 'heading' && t.depth === 2) {
      const { text, classes } = splitHeading(t.text);
      const unknown = classes.filter((c) => !LAYOUTS.has(c));
      if (unknown.length) {
        throw new ContentError(`${file}: неизвестный тип раздела {.${unknown.join(' .')}} в "## ${t.text}". Доступны: ${[...LAYOUTS].join(', ')}`);
      }
      sections.push({ title: text, classes, tokens: [] });
    } else if (sections.length) {
      sections.at(-1).tokens.push(t);
    } else {
      hero.push(t);
    }
  }

  const h1 = hero.find((t) => t.type === 'heading' && t.depth === 1);
  if (!h1) throw new ContentError(`${file}: нет заголовка первого уровня (# ...)`);

  let heroHtml = '<div class="hero">\n';
  if (meta.eyebrow) heroHtml += `<span class="eyebrow">${esc(meta.eyebrow)}</span>\n`;
  // Жирный текст в заголовке выделяется акцентным цветом.
  heroHtml += `<h1>${inline(h1.text).replace(/<strong>/g, '<span class="accent">').replace(/<\/strong>/g, '</span>')}</h1>\n`;
  for (const t of hero) {
    if (t === h1 || t.type === 'space') continue;
    if (t.type === 'paragraph') {
      // "**Подпись**\nтекст" → лид с подписью
      const m = t.text.match(/^\*\*(.+?)\*\*[ \t]*\n([\s\S]+)$/);
      heroHtml += m
        ? `<p class="lead"><span class="lead-label">${inline(m[1])}</span>${inline(m[2])}</p>\n`
        : `<p class="lead">${inline(t.text)}</p>\n`;
    } else {
      heroHtml += parseBlock(t.raw);
    }
  }
  heroHtml += '</div>\n';

  let n = 0;
  const sectionsHtml = sections.map((s) => {
    const layout = s.classes.find((c) => c !== 'callout' && c !== 'security') ?? null;
    const isCallout = s.classes.includes('callout');
    if (layout === 'cta') {
      return `<div class="cta">\n<h2><span class="num" aria-hidden="true">→</span>${inline(s.title)}</h2>\n${renderBlocks(s.tokens, { lang, layout })}</div>\n`;
    }
    n += 1;
    let inner = renderBlocks(s.tokens, { lang, layout });
    if (isCallout) {
      const cls = ['callout', ...(s.classes.includes('security') ? ['security'] : [])].join(' ');
      inner = `<div class="${cls}">\n${inner}</div>\n`;
    }
    return `<section>\n<h2><span class="num">${String(n).padStart(2, '0')}</span>${inline(s.title)}</h2>\n${inner}</section>\n`;
  }).join('\n');

  return `<article class="content" lang="${esc(lang)}" data-i18n>\n${heroHtml}\n${sectionsHtml}</article>`;
}

async function main() {
  const files = (await readdir(CONTENT_DIR)).filter((f) => f.endsWith('.md')).sort();
  if (!files.length) throw new ContentError('В content/ нет ни одного .md файла');

  const langs = [];
  for (const f of files) {
    const src = await readFile(join(CONTENT_DIR, f), 'utf8');
    const parsed = parseFrontMatter(src, f);
    const meta = parsed.meta;
    meta.lang ||= basename(f, '.md');
    if (!/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(meta.lang)) {
      throw new ContentError(`${f}: некорректный код языка "${meta.lang}" (ожидается, например, ru, en, pt-BR)`);
    }
    for (const k of ['name', 'title']) {
      if (!meta[k]) throw new ContentError(`${f}: в front matter нет обязательного поля "${k}"`);
    }
    if (langs.some((l) => l.meta.lang === meta.lang)) {
      throw new ContentError(`${f}: язык "${meta.lang}" уже объявлен в другом файле`);
    }
    langs.push({ file: f, meta, html: renderLanguage(parsed, f) });
  }

  const defaults = langs.filter((l) => l.meta.default === true);
  if (defaults.length > 1) {
    throw new ContentError(`"default: true" указан в нескольких файлах: ${defaults.map((l) => l.file).join(', ')}`);
  }
  const def = defaults[0] ?? langs[0];

  const i18n = Object.fromEntries(langs.map(({ meta }) => [meta.lang, {
    name: meta.name,
    title: meta.title,
    description: meta.description ?? '',
    ...Object.fromEntries(Object.keys(UI_DEFAULTS).map((k) => [k, meta[k] ?? UI_DEFAULTS[k]])),
  }]));

  const CHECK = '<svg class="mi-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  const options = langs.map(({ meta }) =>
    `<button type="button" class="menu-item" role="menuitemradio" aria-checked="${meta === def.meta}" data-value="${esc(meta.lang)}" lang="${esc(meta.lang)}" tabindex="-1">` +
    `<span class="mi-label">${esc(meta.name)}</span><span class="mi-code">${esc(meta.lang)}</span>${CHECK}</button>`
  ).join('\n          ');
  const footers = langs.map(({ meta }) =>
    `<span lang="${esc(meta.lang)}" data-i18n>${esc(meta.footer ?? meta.title)}</span>`
  ).join('');

  const vars = {
    DEFAULT_LANG: esc(def.meta.lang),
    TITLE: esc(def.meta.title),
    DESCRIPTION: esc(def.meta.description ?? ''),
    LANG_OPTIONS: options,
    ARTICLES: langs.map((l) => l.html).join('\n\n'),
    FOOTERS: footers,
    // </ экранируем, чтобы JSON не закрыл тег <script>
    I18N_JSON: JSON.stringify(i18n).replace(/</g, '\\u003c'),
    DEFAULT_LANG_JSON: JSON.stringify(def.meta.lang),
  };
  const template = await readFile(TEMPLATE, 'utf8');
  const html = template.replace(/\{\{(\w+)\}\}/g, (all, k) => {
    if (!(k in vars)) throw new Error(`В шаблоне неизвестная переменная ${all}`);
    return vars[k];
  });

  await mkdir(OUT_DIR, { recursive: true });
  await writeFile(join(OUT_DIR, 'index.html'), html);
  await writeFile(join(OUT_DIR, 'favicon.svg'), faviconSvg());
  await writeFile(join(OUT_DIR, 'favicon.ico'), icoIcon());
  await writeFile(join(OUT_DIR, 'apple-touch-icon.png'), pngIcon(180, { rounded: false }));
  console.log(`Собрано dist/ (index.html, иконки): ${langs.map((l) => l.meta.lang).join(', ')} (по умолчанию: ${def.meta.lang})`);
}

main().catch((e) => {
  console.error(e instanceof ContentError ? `Ошибка контента: ${e.message}` : e);
  process.exit(1);
});
