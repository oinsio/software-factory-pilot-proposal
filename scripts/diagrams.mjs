// Схемы для страниц. Подписи приходят из контента (блок ```diagram <вид>), поэтому
// переводятся вместе с текстом. SVG встраивается в страницу и берёт цвета из темы сайта.

const esc = (s) => String(s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

let uid = 0;

// "ключ: Заголовок | строка | строка" → [ключ, [Заголовок, строка, строка]]
function parseSpec(text) {
  const out = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const m = line.match(/^([\w-]+)\s*:\s*(.+)$/);
    if (!m) throw new Error(`не удалось разобрать строку схемы: "${line}"`);
    const parts = m[2].split('|').map((s) => s.trim()).filter(Boolean);
    if (!parts.length) throw new Error(`в строке схемы "${m[1]}" нет текста`);
    out.push([m[1], parts]);
  }
  return out;
}

function takeLabel(spec) {
  const label = spec.find(([k]) => k === 'label');
  if (!label) throw new Error('в схеме нет строки "label:" — описания для программ чтения с экрана');
  return label[1].join(' ');
}

const open = (w, h, label) =>
  `<figure class="diagram"><svg viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(label)}">`;
const marker = (id) =>
  `<defs><marker id="${id}" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="9" markerHeight="9" markerUnits="userSpaceOnUse" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" class="d-head"/></marker></defs>`;

function text(x, anchor, [title, ...subs], titleY, subYs, titleSize = 16) {
  if (subs.length > subYs.length) {
    throw new Error(`в подписи "${title}" слишком много строк: помещается ${subYs.length} после заголовка`);
  }
  return `<text text-anchor="${anchor}" x="${x}"><tspan class="d-title" font-size="${titleSize}" y="${titleY}">${esc(title)}</tspan>` +
    subs.map((s, i) => `<tspan class="d-sub" font-size="12.5" x="${x}" y="${subYs[i]}">${esc(s)}</tspan>`).join('') +
    '</text>';
}

// Один этап: вход → этап → выход, управление сверху, механизм снизу, петля контроля качества.
function stageDiagram(spec) {
  const KEYS = ['quality', 'control', 'stage', 'mechanism', 'input', 'output'];
  const v = Object.fromEntries(spec);
  const missing = KEYS.filter((k) => !v[k]);
  if (missing.length) throw new Error(`в схеме stage не хватает строк: ${missing.join(', ')}`);
  const id = `arrow-${++uid}`;
  const end = `marker-end="url(#${id})"`;
  return open(760, 440, takeLabel(spec)) + marker(id) +
    `<line class="d-edge" x1="20" y1="222" x2="266" y2="222" ${end}/>` +
    `<line class="d-edge" x1="490" y1="222" x2="738" y2="222" ${end}/>` +
    `<line class="d-edge" x1="380" y1="96" x2="380" y2="176" ${end}/>` +
    `<line class="d-edge" x1="380" y1="344" x2="380" y2="268" ${end}/>` +
    `<line class="d-edge" x1="204" y1="116" x2="286" y2="176" marker-start="url(#${id})" ${end}/>` +
    '<rect class="d-box" x="20" y="20" width="220" height="92" rx="8"/>' +
    text(130, 'middle', v.quality, 50, [72, 90]) +
    '<rect class="d-box" x="270" y="20" width="220" height="76" rx="8"/>' +
    text(380, 'middle', v.control, 50, [70, 87]) +
    '<rect class="d-box d-main" x="270" y="180" width="220" height="84" rx="10"/>' +
    text(380, 'middle', v.stage, 218, [241], 19) +
    '<rect class="d-box" x="270" y="344" width="220" height="76" rx="8"/>' +
    text(380, 'middle', v.mechanism, 374, [394, 411]) +
    text(20, 'start', v.input, 207, [246, 264]) +
    text(520, 'start', v.output, 207, [246, 264]) +
    '</svg></figure>\n';
}

// Цепочка этапов: выход одного этапа — вход следующего, под каждым петля проверки.
function chainDiagram(spec) {
  const steps = spec.filter(([k]) => k === 'step').map(([, parts]) => parts);
  const check = spec.find(([k]) => k === 'check')?.[1][0];
  if (steps.length < 2 || steps.length > 5) throw new Error('в схеме chain должно быть от 2 до 5 строк "step:"');
  if (!check) throw new Error('в схеме chain нет строки "check:" — подписи под петлёй проверки');
  const W = 160, GAP = 42, PAD = 6;
  const width = PAD * 2 + steps.length * W + (steps.length - 1) * GAP;
  const id = `arrow-${++uid}`;
  const end = `marker-end="url(#${id})"`;
  let out = open(width, 150, takeLabel(spec)) + marker(id);
  steps.forEach((lines, i) => {
    if (lines.length > 2) throw new Error(`в этапе "${lines[0]}" больше двух строк`);
    const x = PAD + i * (W + GAP);
    const cx = x + W / 2;
    if (i) out += `<line class="d-edge" x1="${x - GAP + 3}" y1="52" x2="${x - 4}" y2="52" ${end}/>`;
    out += `<rect class="d-box" x="${x}" y="20" width="${W}" height="64" rx="8"/>`;
    const ys = lines.length === 1 ? [57] : [48, 67];
    out += `<text class="d-title" text-anchor="middle" font-size="15">` +
      lines.map((l, n) => `<tspan x="${cx}" y="${ys[n]}">${esc(l)}</tspan>`).join('') + '</text>';
    out += `<path class="d-edge" d="M${cx + 34},84 v20 a8,8 0 0 1 -8,8 h-52 a8,8 0 0 1 -8,-8 v-16" ${end}/>`;
    out += `<text class="d-sub" text-anchor="middle" font-size="12.5" x="${cx}" y="134">${esc(check)}</text>`;
  });
  return out + '</svg></figure>\n';
}

const KINDS = { stage: stageDiagram, chain: chainDiagram };

export function renderDiagram(kind, source) {
  if (!Object.hasOwn(KINDS, kind)) {
    throw new Error(`неизвестный вид схемы "${kind}". Доступны: ${Object.keys(KINDS).join(', ')}`);
  }
  return KINDS[kind](parseSpec(source));
}
