#!/usr/bin/env node
// Собирает сайт из content/: каждый .md файл — страница на одном языке.
// content/*.md → dist/index.html, content/<имя>/*.md → dist/<имя>.html.
// Использование: node scripts/build.mjs

import { readFile, readdir, mkdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Lexer, Parser, walkTokens } from 'marked';
import { faviconSvg, icoIcon, pngIcon } from './icons.mjs';
import { renderDiagram } from './diagrams.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const CONTENT_DIR = join(root, 'content');
const TEMPLATE = join(root, 'src', 'template.html');
const OUT_DIR = join(root, 'dist');

const LAYOUTS = new Set(['callout', 'security', 'checks', 'steps', 'numbered', 'points', 'cards', 'metrics', 'cta']);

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

// Контакты в подвале. Источник (первый найденный):
//   1) переменная окружения CONTACTS_JSON — в CI берётся из секрета репозитория;
//   2) локальный файл content/contacts.json (в .gitignore, для разработки).
// Формат — content/contacts.example.json. В HTML адреса попадают только в закодированном виде.
const CONTACTS_FILE = join(CONTENT_DIR, 'contacts.json');
const CONTACT_TYPES = {
  linkedin: {
    name: 'LinkedIn',
    host: /(^|\.)linkedin\.com$/,
    icon: '<path d="M4.98 3.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5zM3 9.75h4V21H3zM9.5 9.75h3.8v1.6h.06c.53-1 1.83-2.05 3.77-2.05 4.03 0 4.77 2.65 4.77 6.1V21h-4v-4.98c0-1.19-.02-2.72-1.66-2.72-1.66 0-1.91 1.3-1.91 2.63V21h-4z"/>',
  },
  github: {
    name: 'GitHub',
    host: /(^|\.)github\.com$/,
    icon: '<path d="M12 2a10 10 0 0 0-3.16 19.49c.5.09.68-.22.68-.48v-1.7c-2.78.6-3.37-1.34-3.37-1.34-.45-1.16-1.11-1.47-1.11-1.47-.91-.62.07-.6.07-.6 1 .07 1.53 1.03 1.53 1.03.9 1.52 2.34 1.08 2.91.83.09-.65.35-1.09.63-1.34-2.22-.25-4.55-1.11-4.55-4.94 0-1.09.39-1.98 1.03-2.68-.1-.25-.45-1.27.1-2.64 0 0 .84-.27 2.75 1.02a9.5 9.5 0 0 1 5 0c1.91-1.29 2.75-1.02 2.75-1.02.55 1.37.2 2.39.1 2.64.64.7 1.03 1.59 1.03 2.68 0 3.84-2.34 4.68-4.57 4.93.36.31.68.92.68 1.85v2.74c0 .27.18.58.69.48A10 10 0 0 0 12 2z"/>',
  },
  telegram: {
    name: 'Telegram',
    host: /^(t\.me|telegram\.me)$/,
    icon: '<path d="M21.94 4.6 18.9 19.02c-.23 1.02-.83 1.27-1.69.79l-4.66-3.43-2.25 2.16c-.25.25-.46.46-.94.46l.34-4.74 8.63-7.8c.38-.33-.08-.52-.58-.19L7.08 13.01l-4.6-1.44c-1-.31-1.02-1-.21-1.48L20.24 3.2c.83-.31 1.56.19 1.7 1.4z"/>',
  },
  email: {
    name: 'Email',
    email: true,
    icon: '<path fill-rule="evenodd" d="M3.5 5h17A1.5 1.5 0 0 1 22 6.5v11a1.5 1.5 0 0 1-1.5 1.5h-17A1.5 1.5 0 0 1 2 17.5v-11A1.5 1.5 0 0 1 3.5 5zM4 7.6v2.3l8 5.2 8-5.2V7.6l-8 5.2z"/>',
  },
};

const EMAIL_RE = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/;
const isPlaceholder = (v) => /your[-_.]/i.test(v) || /@example\.(com|org|net)$/i.test(v);

async function loadContacts() {
  let src, origin;
  if (process.env.CONTACTS_JSON?.trim()) {
    src = process.env.CONTACTS_JSON;
    origin = 'CONTACTS_JSON';
  } else {
    try {
      src = await readFile(CONTACTS_FILE, 'utf8');
      origin = 'contacts.json';
    } catch (e) {
      if (e.code !== 'ENOENT') throw e;
      console.warn('Предупреждение: контакты не заданы (нет CONTACTS_JSON и content/contacts.json) — подвал без контактов');
      return [];
    }
  }
  // Значения из секрета не выводим в лог: GitHub маскирует секрет целиком, но не его части.
  const secret = origin === 'CONTACTS_JSON';
  const show = (v) => (secret ? '<скрыто>' : `"${v}"`);

  let data;
  try { data = JSON.parse(src); } catch (e) {
    throw new ContentError(`${origin}: некорректный JSON${secret ? '' : ` — ${e.message}`}`);
  }
  if (!Array.isArray(data?.contacts)) throw new ContentError(`${origin}: ожидается объект с массивом "contacts"`);

  return data.contacts.map((c, i) => {
    const where = `${origin}, контакт #${i + 1}`;
    // hasOwn: иначе type вроде "constructor" нашёлся бы в прототипе объекта.
    const type = typeof c?.type === 'string' && Object.hasOwn(CONTACT_TYPES, c.type) ? CONTACT_TYPES[c.type] : null;
    if (!type) throw new ContentError(`${where}: неизвестный type ${show(c?.type)}. Доступны: ${Object.keys(CONTACT_TYPES).join(', ')}`);
    const extra = Object.keys(c).filter((k) => k !== 'type' && k !== 'url');
    // Имена полей из секрета тоже не показываем: по ошибке туда могло попасть значение.
    if (extra.length) throw new ContentError(`${where} (${c.type}): лишние поля ${secret ? `(${extra.length})` : extra.join(', ')} — допустимы только type и url`);
    if (typeof c.url !== 'string' || !c.url.trim()) {
      throw new ContentError(`${where} (${c.type}): не заполнен url. Чтобы не показывать контакт, удалите его`);
    }
    const raw = c.url.trim();
    if (isPlaceholder(raw)) console.warn(`Предупреждение: ${where} (${c.type}) — заглушка, замените на реальное значение`);
    let href;
    if (type.email) {
      const address = raw.replace(/^mailto:/i, '');
      if (!EMAIL_RE.test(address)) throw new ContentError(`${where}: некорректный email ${show(raw)}`);
      href = `mailto:${address}`;
    } else {
      let url;
      try { url = new URL(raw); } catch { throw new ContentError(`${where} (${c.type}): некорректный url ${show(raw)}`); }
      if (url.protocol !== 'https:') throw new ContentError(`${where} (${c.type}): url должен начинаться с https://`);
      if (!type.host.test(url.hostname)) throw new ContentError(`${where}: url ${show(raw)} не похож на ссылку ${type.name}`);
      href = url.href;
    }
    return { ...type, type: c.type, href };
  });
}

// Обфускация: ссылка хранится как base64 от перевёрнутой строки и собирается скриптом
// только при наведении, фокусе или клике. Простые сборщики адресов её не увидят.
const encodeHref = (href) => Buffer.from([...href].reverse().join(''), 'utf8').toString('base64');

// Ссылка для связи в тексте страницы ведёт на один контакт из подвала, первый по этому списку.
const CONTACT_PRIORITY = ['telegram', 'email', 'linkedin', 'github'];
let primaryContact = null;
const pickPrimaryContact = (contacts) => CONTACT_PRIORITY
  .map((type) => contacts.find((c) => c.type === type)).find(Boolean) ?? null;

// Абзац, в котором только ссылка "[текст](contact:)", становится ссылкой для связи.
// Если контактов нет, абзац не выводится совсем.
const CONTACT_LINK_RE = /^\[([^\]\n]+)\]\(contact:\)$/;
function renderContactButton(text) {
  if (!primaryContact) return '';
  const c = primaryContact;
  return `<p class="contact-action"><a href="#" data-type="${esc(c.type)}" data-c="${encodeHref(c.href)}">${inline(text)}</a></p>\n`;
}

function renderContacts(contacts) {
  if (!contacts.length) return '';
  const items = contacts.map((c) =>
    `<li><a href="#" data-type="${esc(c.type)}" data-c="${encodeHref(c.href)}" aria-label="${esc(c.name)}">` +
    `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${c.icon}</svg><span>${esc(c.name)}</span></a></li>`
  ).join('\n    ');
  return `<ul class="contacts">\n    ${items}\n  </ul>`;
}

const esc = (s) => String(s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

// Контент вставляется в страницу как есть, поэтому сырой HTML и ссылки со схемами
// вроде javascript: запрещены: правка перевода не должна добавлять на сайт скрипты.
// Проверка стоит прямо перед рендером, в inline() и parseBlock(): сборка режет текст
// на части и разбирает их заново, и кусок, бывший кодом (`<b>`), после разрезания
// может стать тегом. Проверять только исходный разбор файла недостаточно.
const SAFE_URL = /^(https?:|mailto:|#|\/|\.{0,2}\/|[^:]*$)/i;
// Браузер раскодирует сущности в href: "javascript&#58;…" превратится в "javascript:…".
const URL_ENTITY = /&#|&[a-z][a-z0-9]*;/i;
let currentFile = 'content';
function checkSafe(tokens, { allowContact = false } = {}) {
  walkTokens(tokens, (t) => {
    if (t.type === 'html') {
      throw new ContentError(`${currentFile}: HTML-разметка в тексте запрещена: "${t.raw.trim().slice(0, 60)}"`);
    }
    if (t.type === 'link' || t.type === 'image') {
      const href = t.href.trim();
      // contact: допустим только как отдельный абзац (ссылка для связи), см. renderBlocks.
      if (allowContact && t.type === 'link' && href === 'contact:') return;
      if (!SAFE_URL.test(href) || URL_ENTITY.test(href)) {
        throw new ContentError(`${currentFile}: недопустимая ссылка "${t.href}" — разрешены https://, http://, mailto: и относительные, без HTML-сущностей (&#58; и т. п.)`);
      }
    }
  });
  return tokens;
}

const inline = (md) => Parser.parseInline(checkSafe(Lexer.lexInline(md.trim().replace(/ {2,}\n/g, '\n'))));
// Произвольный блок markdown (цитаты, код, таблицы) — стандартный рендер marked.
const parseBlock = (raw) => Parser.parse(checkSafe(Lexer.lex(raw)));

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
      const contact = t.text.trim().match(CONTACT_LINK_RE);
      if (contact) { out += renderContactButton(contact[1]); continue; }
      const note = layout === 'metrics' && seenList;
      out += `<p${note ? ' class="note"' : ''}>${inline(t.text)}</p>\n`;
    } else if (t.type === 'list') {
      seenList = true;
      out += renderList(t, { lang, layout });
    } else if (t.type === 'code' && /^diagram(\s|$)/.test(t.lang ?? '')) {
      // ```diagram <вид> — схема, подписи которой заданы в тексте (см. diagrams.mjs)
      try { out += renderDiagram(t.lang.split(/\s+/)[1] ?? '', t.text); }
      catch (e) { throw new ContentError(`${currentFile}: ${e.message}`); }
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
    case 'points':
      return `<ul class="points">\n${items.map((i) => `  <li>${inline(i)}</li>`).join('\n')}\n</ul>\n`;
    case 'steps':
    case 'numbered':
      return `<ol class="${layout}">\n${items.map((i) => {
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
  currentFile = file;
  const tokens = checkSafe(new Lexer().lex(body), { allowContact: true });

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
  let heroParagraphs = 0;
  for (const t of hero) {
    if (t === h1 || t.type === 'space') continue;
    if (t.type === 'paragraph' && ++heroParagraphs > 1) {
      // Второй и следующие абзацы шапки — короткие примечания мельче лида.
      heroHtml += `<p class="hero-note">${inline(t.text)}</p>\n`;
    } else if (t.type === 'paragraph') {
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

const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const pageHref = (slug) => (slug === 'index' ? './' : `${slug}.html`);

// Страница — набор .md файлов, по одному на язык. Главная лежит прямо в content/,
// остальные — в подпапках: content/<имя>/ru.md → dist/<имя>.html.
async function loadPage(slug, dir) {
  const prefix = slug === 'index' ? '' : `${slug}/`;
  const files = (await readdir(dir)).filter((f) => f.endsWith('.md')).sort();
  if (!files.length) throw new ContentError(`В content/${prefix} нет ни одного .md файла`);

  const langs = [];
  for (const f of files) {
    const file = prefix + f;
    const src = await readFile(join(dir, f), 'utf8');
    const parsed = parseFrontMatter(src, file);
    const meta = parsed.meta;
    meta.lang ||= basename(f, '.md');
    if (!/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(meta.lang)) {
      throw new ContentError(`${file}: некорректный код языка "${meta.lang}" (ожидается, например, ru, en, pt-BR)`);
    }
    for (const k of ['name', 'title']) {
      if (!meta[k]) throw new ContentError(`${file}: в front matter нет обязательного поля "${k}"`);
    }
    if (langs.some((l) => l.meta.lang === meta.lang)) {
      throw new ContentError(`${file}: язык "${meta.lang}" уже объявлен в другом файле этой страницы`);
    }
    langs.push({ file, meta, html: renderLanguage(parsed, file) });
  }
  return { slug, langs };
}

async function main() {
  const contactList = await loadContacts();
  primaryContact = pickPrimaryContact(contactList);
  const pages = [await loadPage('index', CONTENT_DIR)];
  const dirs = (await readdir(CONTENT_DIR, { withFileTypes: true }))
    .filter((e) => e.isDirectory()).map((e) => e.name).sort();
  for (const name of dirs) {
    if (name === 'index' || !SLUG_RE.test(name)) {
      throw new ContentError(`content/${name}/: имя папки страницы должно состоять из строчных латинских букв, цифр и дефисов и не может быть "index"`);
    }
    pages.push(await loadPage(name, join(CONTENT_DIR, name)));
  }

  // Язык по умолчанию задаёт главная страница. Набор языков у всех страниц одинаковый:
  // иначе переключатель языка на одной из них показал бы пустую страницу.
  const home = pages[0];
  const defaults = home.langs.filter((l) => l.meta.default === true);
  if (defaults.length > 1) {
    throw new ContentError(`"default: true" указан в нескольких файлах: ${defaults.map((l) => l.file).join(', ')}`);
  }
  const defLang = (defaults[0] ?? home.langs[0]).meta.lang;
  const codes = home.langs.map((l) => l.meta.lang);
  for (const page of pages.slice(1)) {
    const own = page.langs.map((l) => l.meta.lang);
    const missing = codes.filter((c) => !own.includes(c));
    const extra = own.filter((c) => !codes.includes(c));
    if (missing.length || extra.length) {
      throw new ContentError(`content/${page.slug}/: языки страницы должны совпадать с главной (${codes.join(', ')})` +
        (missing.length ? `; не хватает: ${missing.join(', ')}` : '') + (extra.length ? `; лишние: ${extra.join(', ')}` : ''));
    }
    page.langs.sort((a, b) => codes.indexOf(a.meta.lang) - codes.indexOf(b.meta.lang));
  }
  if (pages.length > 1) {
    for (const page of pages) for (const l of page.langs) {
      if (!l.meta.nav) throw new ContentError(`${l.file}: в front matter нет поля "nav" — названия страницы в меню`);
    }
  }

  // Порядок пунктов меню задаёт поле nav_order (целое число, одинаковое во всех языках страницы).
  // Страницы без него идут после остальных: сначала главная, потом по имени папки.
  for (const page of pages) {
    const values = [...new Set(page.langs.map((l) => l.meta.nav_order).filter((v) => v !== undefined))];
    if (values.length > 1) {
      throw new ContentError(`content/${page.slug === 'index' ? '' : `${page.slug}/`}: nav_order различается в языках страницы (${values.join(', ')})`);
    }
    if (values.length && !/^-?\d+$/.test(String(values[0]))) {
      throw new ContentError(`content/${page.slug === 'index' ? '' : `${page.slug}/`}: nav_order должен быть целым числом, а не "${values[0]}"`);
    }
    page.navOrder = values.length ? Number(values[0]) : Infinity;
  }
  // sort устойчивый; сравнение без вычитания, потому что Infinity - Infinity даёт NaN.
  const navPages = pages.slice().sort((a, b) => (a.navOrder < b.navOrder ? -1 : a.navOrder > b.navOrder ? 1 : 0));

  const CHECK = '<svg class="mi-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  const contacts = renderContacts(contactList);
  const template = await readFile(TEMPLATE, 'utf8');
  const countScripts = (s) => (s.match(/<script\b/gi) ?? []).length;
  await mkdir(OUT_DIR, { recursive: true });

  for (const page of pages) {
    const def = page.langs.find((l) => l.meta.lang === defLang);
    const i18n = Object.fromEntries(page.langs.map(({ meta }) => [meta.lang, {
      name: meta.name,
      title: meta.title,
      description: meta.description ?? '',
      ...Object.fromEntries(Object.keys(UI_DEFAULTS).map((k) => [k, meta[k] ?? UI_DEFAULTS[k]])),
    }]));

    const options = page.langs.map(({ meta }) =>
      `<button type="button" class="menu-item" role="menuitemradio" aria-checked="${meta === def.meta}" data-value="${esc(meta.lang)}" lang="${esc(meta.lang)}" tabindex="-1">` +
      `<span class="mi-label">${esc(meta.name)}</span><span class="mi-code">${esc(meta.lang)}</span>${CHECK}</button>`
    ).join('\n          ');
    const footers = page.langs.map(({ meta }) =>
      `<span lang="${esc(meta.lang)}" data-i18n>${esc(meta.footer ?? meta.title)}</span>`
    ).join('');
    // Меню страниц: названия на всех языках, лишние скрывает то же правило, что и тексты.
    const nav = pages.length > 1
      ? '<nav class="nav">\n      ' + navPages.map((p) =>
        `<a href="${pageHref(p.slug)}"${p === page ? ' aria-current="page"' : ''}>` +
        p.langs.map(({ meta }) => `<span lang="${esc(meta.lang)}" data-i18n>${esc(meta.nav)}</span>`).join('') + '</a>'
      ).join('\n      ') + '\n    </nav>'
      : '';

    const CSP_MARK = '\u0000CSP\u0000';
    const vars = {
      DEFAULT_LANG: esc(defLang),
      TITLE: esc(def.meta.title),
      DESCRIPTION: esc(def.meta.description ?? ''),
      LANG_OPTIONS: options,
      NAV: nav,
      ARTICLES: page.langs.map((l) => l.html).join('\n\n'),
      FOOTERS: footers,
      CONTACTS: contacts,
      // </ экранируем, чтобы JSON не закрыл тег <script>
      I18N_JSON: JSON.stringify(i18n).replace(/</g, '\\u003c'),
      DEFAULT_LANG_JSON: JSON.stringify(defLang),
      CSP: CSP_MARK,
    };
    let html = template.replace(/\{\{(\w+)\}\}/g, (all, k) => {
      if (!(k in vars)) throw new Error(`В шаблоне неизвестная переменная ${all}`);
      return vars[k];
    }).replace(/[ \t]+$/gm, ''); // пустая подстановка (например, без контактов) не оставляет пробелов в конце строки

    // Скрипты на странице — только те, что есть в шаблоне. Хеши ниже считаются по готовому
    // HTML, и без этой проверки скрипт, проскочивший через фильтр контента, попал бы в CSP.
    if (countScripts(html) !== countScripts(template)) {
      throw new ContentError(`в собранной странице ${page.slug}.html ${countScripts(html)} тегов <script>, а в шаблоне ${countScripts(template)} — лишний скрипт пришёл из контента`);
    }

    // Content-Security-Policy: выполняются только наши встроенные скрипты (по их sha256),
    // внешние ресурсы не загружаются. Хеши считаются по готовому HTML, поэтому — последним шагом.
    const scriptHashes = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)]
      .map((m) => `'sha256-${createHash('sha256').update(m[1]).digest('base64')}'`);
    const csp = [
      "default-src 'none'",
      `script-src ${scriptHashes.join(' ')}`,
      "style-src 'unsafe-inline'", // стиль языка меняется скриптом, хешем его не описать
      "img-src 'self'",
      "base-uri 'none'",
      "form-action 'none'",
    ].join('; ');
    html = html.replace(CSP_MARK, csp);
    await writeFile(join(OUT_DIR, `${page.slug}.html`), html);
  }

  await writeFile(join(OUT_DIR, 'favicon.svg'), faviconSvg());
  await writeFile(join(OUT_DIR, 'favicon.ico'), icoIcon());
  await writeFile(join(OUT_DIR, 'apple-touch-icon.png'), pngIcon(180, { rounded: false }));
  console.log(`Собрано dist/ (${pages.map((p) => `${p.slug}.html`).join(', ')}, иконки): ${codes.join(', ')} (по умолчанию: ${defLang})`);
}

main().catch((e) => {
  console.error(e instanceof ContentError ? `Ошибка контента: ${e.message}` : e);
  process.exit(1);
});
