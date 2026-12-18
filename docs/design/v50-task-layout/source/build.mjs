// Draws the task page (today's layout, direction A, direction B) with MaxOff's own class names,
// compiled against the app's real globals.css. Usage: node build.mjs <globals.css> <outDir>
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

const REPO = 'C:/Users/ASUS/Desktop/MaxOff';
const require = createRequire(REPO + '/package.json');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const L = require('lucide-react');
const { cn } = require('cn');
const [, , globalsPath, outDir] = process.argv;
const pagesDir = path.join(outDir, 'pages');
fs.mkdirSync(pagesDir, { recursive: true });

const ic = (name, cls = '', extra = {}) => {
  const C = L[name];
  if (!C) throw new Error('no icon ' + name);
  return renderToStaticMarkup(React.createElement(C, { className: cls, 'aria-hidden': true, ...extra }));
};
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

// ---- primitives (class strings copied from src/core/ui) -------------------------------------
const BTN_BASE =
  "group/button inline-flex shrink-0 items-center justify-center rounded-lg border border-transparent bg-clip-padding text-sm font-medium whitespace-nowrap pressable outline-none select-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4";
const BTN_VAR = {
  primary: 'bg-primary text-primary-foreground hover:bg-primary/90',
  approve: 'bg-approve text-approve-foreground hover:bg-approve/90',
  strong: 'bg-strong text-strong-foreground hover:bg-strong/85',
  secondary: 'border-control-border text-foreground hover:bg-muted',
  ghost: 'hover:bg-muted hover:text-foreground',
};
const BTN_SIZE = { default: 'h-8 gap-1.5 px-2.5', icon: 'size-8' };
const btn = (variant, inner, cls = '', size = 'default', attrs = '') =>
  `<button type="button" class="${cn(BTN_BASE, BTN_VAR[variant], BTN_SIZE[size], cls)}" ${attrs}>${inner}</button>`;
const ACTION = 'h-auto min-h-11 py-2 text-center whitespace-normal md:min-h-9 md:py-1.5';

const BADGE =
  'group/badge inline-flex h-5 w-fit shrink-0 items-center justify-center gap-1 overflow-hidden rounded-full border border-transparent px-2 py-0.5 text-xs font-medium whitespace-nowrap';
const TONE = {
  success: 'bg-success-soft text-success',
  info: 'bg-info-soft text-info',
  attention: 'bg-attention-soft text-attention',
  danger: 'bg-danger-soft text-danger',
  neutral: 'bg-neutral-soft text-neutral',
};
const chip = (tone, label) =>
  `<span data-slot="badge" class="${cn(BADGE, 'relative border-transparent pl-[18px]', TONE[tone])}"><span aria-hidden class="absolute top-1/2 left-2 size-1.5 -translate-y-1/2 rounded-full bg-current"></span><span>${label}</span></span>`;
const dot = (tone, label) =>
  `<span class="text-foreground inline-flex items-center gap-1.5 text-xs"><span aria-hidden class="size-2 shrink-0 rounded-full bg-${tone}"></span>${label}</span>`;

const PEOPLE = {
  crew: { name: 'PShetty', initials: 'PS', tone: 3 },
  owner: { name: 'Prishit Shetty', photo: 'av-prishit.png', initials: 'PS', tone: 1 },
  admin: { name: 'Prakyat', photo: 'av-prakyat.png', initials: 'P', tone: 3 },
};
const avatar = (who, size) => {
  const p = PEOPLE[who];
  return `<span data-slot="person-avatar" data-size="${size}" data-tone="${p.tone}" aria-hidden class="relative inline-grid shrink-0 place-items-center rounded-full select-none">${p.initials}${p.photo ? `<img src="../shell/${p.photo}" alt="" class="absolute inset-0 size-full rounded-full object-cover text-transparent">` : ''}</span>`;
};

// ---- the two study tasks ---------------------------------------------------------------------
const REASON =
  'Layout study: please re-export 20261119_090920.mp4 with the warm grade. Also add the graded hero still next to 20261119_090957.jpg for the album cover.';
const TITLE = { packed: 'Layout study: packed task — Sharma wedding highlight reel (long title on purpose)', simple: 'Layout study: simple task' };

function facts(task, role, state) {
  const f = { task, role, state, title: TITLE[task], manager: role !== 'crew', reviewer: role !== 'crew' };
  if (task === 'simple') {
    Object.assign(f, {
      chip: ['neutral', 'To do'], priority: 'Medium priority', due: 'Due tomorrow 6:00 pm · in 1 day',
      needed: role === 'crew' ? "Tap Task Noted to say you've seen it." : 'Nothing needed from you now. Waiting for PShetty to note it.',
      action: role === 'crew' ? 'note' : null, remind: role === 'crew' ? null : 'Remind PShetty', locked: false, final: false,
    });
    return f;
  }
  f.priority = 'High priority';
  if (state === 'a') {
    Object.assign(f, {
      chip: ['attention', 'Changes requested'], due: 'Due tomorrow 5:30 pm · in 1 day', locked: false, final: false,
      needed: role === 'crew' ? 'Changes were asked for. Fix them, then mark it done again.' : 'Nothing needed from you now. Changes requested. Back with PShetty.',
      action: role === 'crew' ? 'doneAgain' : null,
      remind: role === 'owner' ? 'Remind PShetty and Prakyat' : role === 'admin' ? 'Remind PShetty and Prishit Shetty' : null,
    });
  } else if (state === 'b') {
    Object.assign(f, {
      chip: ['attention', role === 'owner' ? 'Needs you' : 'Waiting for approval'], due: 'Due tomorrow 5:30 pm', locked: true, final: false,
      needed: role === 'owner' ? 'Approve it to complete the task, or ask for changes.' : "Nothing needed from you now. Done. Waiting for the Owner's approval.",
      action: role === 'owner' ? 'review' : null, remind: null,
    });
  } else {
    Object.assign(f, { chip: ['success', 'Completed'], due: 'Due tomorrow 5:30 pm', locked: true, final: true, needed: 'Completed on 18 Dec 2026.', action: null, remind: null });
  }
  return f;
}

// ---- shell -----------------------------------------------------------------------------------
const NAV = {
  owner: [['Today', 'LayoutDashboard'], ['Approvals', 'ClipboardList', 15], ['Clients', 'Briefcase'], ['Tasks', 'SquareCheckBig'], ['Calendar', 'CalendarDays'], ['People', 'Users'], ['Reports', 'FileChartColumn'], ['Settings', 'Settings']],
  admin: [['Today', 'LayoutDashboard'], ['Approvals', 'ClipboardList'], ['Clients', 'Briefcase'], ['Tasks', 'SquareCheckBig', 1], ['Calendar', 'CalendarDays'], ['People', 'Users'], ['Reports', 'FileChartColumn'], ['Attendance & leave', 'CalendarCheck'], ['Extra work & expenses', 'Receipt'], ['Settings', 'Settings']],
  crew: [['My Day', 'Sunrise'], ['Tasks', 'SquareCheckBig', 2], ['Calendar', 'CalendarDays'], ['Attendance & leave', 'CalendarCheck'], ['Extra work & expenses', 'Receipt'], ['Me', 'CircleUser']],
};
const BOTTOM = {
  owner: [['Today', 'LayoutDashboard'], ['Approvals', 'ClipboardList', 15], ['Tasks', 'SquareCheckBig'], ['Calendar', 'CalendarDays'], ['More', 'Ellipsis']],
  admin: [['Today', 'LayoutDashboard'], ['Approvals', 'ClipboardList'], ['Tasks', 'SquareCheckBig'], ['Calendar', 'CalendarDays'], ['More', 'Ellipsis']],
  crew: [['My Day', 'Sunrise'], ['Tasks', 'SquareCheckBig'], ['Calendar', 'CalendarDays'], ['Leave', 'CalendarCheck'], ['More', 'Ellipsis']],
};
const bellBadge = `<span data-slot="nav-badge" class="bg-brand text-brand-foreground ring-background absolute -top-2.5 -right-3.5 flex h-[1.125rem] min-w-[1.125rem] items-center justify-center rounded-full px-1 text-xs leading-none font-semibold ring-2">99+</span>`;

function sidebar(role) {
  const items = NAV[role]
    .map(([label, icon, count]) => {
      const active = label === 'Tasks';
      return `<li><a class="${cn('pressable-row', 'text-sidebar-foreground/80 relative flex min-h-10 items-center gap-2.5 rounded-md px-2.5 text-sm transition-colors outline-none', active && 'bg-sidebar-accent text-sidebar-accent-foreground before:bg-foreground font-medium before:absolute before:inset-y-2 before:left-0 before:w-0.5 before:rounded-full')}">${ic(icon, 'size-4 shrink-0')}<span class="truncate">${esc(label)}</span>${count ? `<span class="bg-brand text-brand-foreground ml-auto flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-xs leading-none font-semibold tabular-nums">${count}</span>` : ''}</a></li>`;
    })
    .join('');
  return `<aside class="border-sidebar-border bg-sidebar text-sidebar-foreground sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-r md:flex">
  <div class="flex h-14 items-center px-4"><a class="flex items-center gap-2 rounded-md"><span class="bg-logo text-logo-foreground flex size-7 items-center justify-center rounded-md text-xs font-semibold">M</span><span class="text-sm font-semibold tracking-tight">MaxOff</span></a></div>
  <nav class="flex-1 overflow-y-auto px-3 py-2"><ul class="flex flex-col gap-0.5">${items}</ul></nav>
  <div class="border-sidebar-border flex flex-col gap-2 border-t p-3"><a class="text-sidebar-foreground/80 flex min-h-10 items-center gap-2.5 rounded-md px-2.5 text-sm">${ic('CircleQuestionMark', 'size-4 shrink-0')}Help</a></div>
</aside>`;
}
function topbar(role) {
  return `<header class="border-border bg-background/95 sticky top-0 z-30 hidden h-14 items-center gap-2 border-b px-4 backdrop-blur md:flex">
  <div class="ml-auto flex items-center gap-2 *:size-11">
    <a class="${cn(BTN_BASE, BTN_VAR.ghost, 'size-8', 'relative')}"><span class="relative flex size-5">${ic('Bell', 'size-5')}${bellBadge}</span></a>
    <button class="${cn(BTN_BASE, BTN_VAR.ghost, 'size-8')}">${ic('Sun', 'dark:hidden')}${ic('Moon', 'hidden dark:block')}</button>
    <a class="${cn(BTN_BASE, BTN_VAR.ghost, 'size-8', 'rounded-full')}">${avatar(role, 28)}</a>
  </div></header>`;
}
function bottomNav(role) {
  const items = BOTTOM[role]
    .map(([label, icon, count]) => {
      const active = label === 'Tasks';
      return `<li class="flex"><a class="@container/nav-item relative flex min-h-14 w-full flex-col items-center justify-center gap-1 px-1 text-xs leading-none outline-none pressable"><span class="${cn('relative flex h-7 w-12 max-w-full items-center justify-center rounded-full', active && 'bg-foreground/10')}">${ic(icon, cn('size-5', active ? 'text-foreground' : 'text-muted-foreground'), { strokeWidth: active ? 2.25 : 1.75 })}${count ? `<span class="bg-brand text-brand-foreground ring-background absolute -top-0.5 right-1.5 flex h-[1.125rem] min-w-[1.125rem] items-center justify-center rounded-full px-1 text-xs leading-none font-semibold ring-2">${count}</span>` : ''}</span><span class="${cn('max-w-full truncate', active ? 'text-foreground font-semibold' : 'text-muted-foreground')}">${label}</span></a></li>`;
    })
    .join('');
  return `<nav data-fixed aria-label="Main" class="border-border bg-background/95 fixed inset-x-0 bottom-0 z-40 border-t pb-[var(--app-safe-bottom)] backdrop-blur md:hidden"><ul class="grid" style="grid-template-columns:repeat(5,minmax(0,1fr))">${items}</ul></nav>`;
}

// ---- header and first glance -----------------------------------------------------------------
function actionButtons(f, { stacked = false } = {}) {
  const w = stacked ? 'w-full' : '';
  if (f.action === 'review')
    return stacked
      ? btn('approve', 'Approve', cn(ACTION, w)) + btn('secondary', 'Request changes', cn(ACTION, w))
      : btn('secondary', 'Request changes', ACTION) + btn('approve', 'Approve', ACTION);
  if (f.action === 'doneAgain') return btn('approve', 'Mark done again', cn(ACTION, w));
  if (f.action === 'note') return btn('primary', ic('Check') + 'Task Noted', cn(ACTION, w));
  return '';
}
const remindBtn = (f, cls = '') => btn('secondary', ic('Bell') + f.remind, cn('h-auto min-h-11 whitespace-normal', cls));

function header(f, dir) {
  const primary = actionButtons(f);
  const inHeader = dir === 'now' && primary;
  return `
  <a class="text-muted-foreground hover:text-foreground mb-4 hidden items-center gap-1 text-sm md:inline-flex pressable">${ic('ChevronLeft', 'size-4')}<span>Tasks</span></a>
  <div data-slot="page-header" class="${cn('border-border bg-background sticky top-0 z-20 -mx-4 mb-4 flex min-h-11 items-center gap-1 border-b px-2 pt-[var(--app-safe-top)]', 'md:static md:mx-0 md:mb-6 md:min-h-0 md:items-start md:gap-3 md:border-0 md:px-0 md:pt-0', 'mb-0 flex-wrap md:mb-0')}">
    <a class="text-muted-foreground active:bg-muted -ml-1 flex size-11 shrink-0 items-center justify-center rounded-lg md:hidden pressable">${ic('ChevronLeft', 'size-5')}</a>
    <div class="flex min-w-0 flex-1 items-center gap-0.5 md:block"><div class="flex min-w-0 items-center gap-3">
      <h1 class="min-w-0 text-base font-semibold tracking-tight break-words md:text-2xl line-clamp-1 ${dir === 'now' ? 'md:line-clamp-2' : 'md:line-clamp-none'}">${esc(f.title)}</h1>
      ${dir === 'B' ? '' : `<span data-slot="page-status" class="hidden shrink-0 md:inline-flex">${chip(...f.chip)}</span>`}
    </div></div>
    ${inHeader ? `<div data-slot="page-primary" class="shrink-0 items-center gap-2 md:order-last md:flex max-md:hidden"><div class="flex gap-2">${primary}</div></div>` : ''}
    <div data-slot="page-menu" class="flex shrink-0 items-center md:order-last">
      ${btn('ghost', ic('History'), 'size-11', 'icon', 'aria-label="History"')}
      ${f.role === 'crew' ? '' : btn('ghost', ic('Ellipsis'), 'size-11 md:size-8', 'icon', 'aria-label="More"')}
    </div>
    <a class="pressable text-muted-foreground relative ml-1 flex size-11 shrink-0 items-center justify-center rounded-lg md:hidden"><span class="relative flex size-5">${ic('Bell', 'size-5')}${bellBadge}</span></a>
  </div>`;
}

function stickyBar(f) {
  const buttons = actionButtons(f);
  if (!buttons) return '';
  return `<div data-fixed data-slot="sticky-actions" class="border-border bg-card/95 shadow-floating fixed inset-x-0 bottom-[calc(var(--app-bottom-nav-h)+var(--app-safe-bottom)+var(--app-bands-h,0px))] z-30 flex gap-2 border-t py-3 pr-[max(1rem,env(safe-area-inset-right))] pl-[max(1rem,env(safe-area-inset-left))] backdrop-blur *:flex-1 md:hidden"><div class="flex min-w-0 flex-col gap-2"><div class="flex gap-2 *:flex-1">${buttons}</div></div></div>`;
}

function reasonBox() {
  return `<div data-slot="task-change-request" class="bg-attention-soft flex flex-col gap-1 rounded-lg px-3 py-2 text-sm"><span class="text-attention text-xs font-medium">Prishit Shetty asked for changes</span><span class="break-words">${esc(REASON)}</span></div>`;
}

function summary(f, dir) {
  // B on a laptop: the "what's needed" box and its action move to the top of the right column.
  const boxOnLaptop = dir !== 'B';
  const showDue = !(dir !== 'now' && f.final);
  const laptopActions = dir === 'A' ? actionButtons(f) : '';
  const trailing = f.remind || laptopActions;
  const box = `<div data-slot="task-next-box" class="${cn('md:border-border md:bg-muted/50 max-md:contents md:flex md:min-h-[2.875rem] md:min-w-0 md:items-center md:gap-2.5 md:rounded-lg md:border md:py-0 md:pl-3', trailing ? 'md:pr-1' : 'md:pr-3', !boxOnLaptop && 'md:hidden')}">
      <p data-slot="task-needed" class="border-border bg-muted/50 rounded-lg border px-3 py-2.5 text-sm font-medium break-words md:min-w-0 md:flex-1 md:rounded-none md:border-0 md:bg-transparent md:px-0 md:py-1.5">${esc(f.needed)}</p>
      ${f.remind ? `<div data-slot="task-remind" class="flex min-w-0 flex-col items-start gap-1 md:shrink-0 md:items-end">${remindBtn(f)}</div>` : ''}
      ${laptopActions ? `<div data-slot="task-next-step" class="hidden shrink-0 gap-2 md:flex">${laptopActions}</div>` : ''}
    </div>`;
  return `<section aria-label="Where the task stands" data-slot="task-summary" class="flex min-w-0 flex-col gap-2">
    <p aria-hidden class="text-lg leading-7 font-semibold tracking-tight break-words md:hidden">${esc(f.title)}</p>
    <div data-slot="task-meta" class="max-md:contents md:flex md:min-w-0 md:flex-wrap md:items-center md:gap-x-3.5 md:gap-y-1">
      <p data-slot="task-glance" class="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-sm"><span class="${dir === 'B' ? '' : 'md:hidden'}">${chip(...f.chip)}</span><span class="text-muted-foreground inline-flex items-center gap-1 text-xs">${ic('Flag', 'size-3.5 shrink-0')}${f.priority}</span></p>
      ${showDue ? `<p data-slot="task-deadline" class="flex min-w-0 items-center gap-1.5 text-sm break-words md:gap-1 md:text-xs text-foreground">${ic('CalendarClock', 'text-muted-foreground size-4 shrink-0 md:size-3.5')}<span class="min-w-0">${f.due}</span></p>` : ''}
    </div>
    ${box}
    ${f.state === 'a' && dir === 'now' ? reasonBox() : ''}
  </section>`;
}

function tabs(f, dir) {
  const TAB = 'pressable text-muted-foreground hover:text-foreground flex min-h-11 flex-1 shrink-0 items-center justify-center rounded-md px-3 text-sm font-medium whitespace-nowrap outline-none select-none md:flex-none md:px-4';
  const on = 'bg-background text-foreground shadow-sm';
  // B on a laptop: Work is always the left column, so the band is a phone-only control.
  return `<div data-slot="task-tabs-band" class="${cn('bg-background sticky top-[var(--app-page-header-h,2.75rem)] z-10 -mx-4 border-b px-4 py-2 md:top-(--app-top-bar-h) md:z-20 md:mx-0 md:flex md:min-w-0 md:items-center md:gap-2 md:border-transparent md:px-0 md:py-2', dir === 'B' && 'md:hidden')}">
    <div role="group" class="bg-muted flex gap-1 overflow-x-auto rounded-lg p-1 md:inline-flex md:max-w-full md:shrink-0">
      <button class="${cn(TAB, on)}">Work</button><button class="${TAB}">Chat</button><button class="${cn(TAB, 'md:hidden')}">Details</button>
    </div></div>`;
}

// ---- Work view parts -------------------------------------------------------------------------
const section = (title, body, extra = '') =>
  `<section class="flex min-w-0 flex-col gap-2"><h2 class="text-sm font-semibold">${title}</h2>${body}${extra}</section>`;

function brief() {
  const fact = (label, body) => `<div class="flex min-w-0 flex-col gap-0.5"><dt class="text-muted-foreground shrink-0">${label}</dt><dd class="min-w-0 break-words">${body}</dd></div>`;
  const link = (u) => `<a class="font-medium underline underline-offset-4 break-all">${u}</a>`;
  return section(
    'Brief',
    `<dl class="flex min-w-0 flex-col gap-3 text-sm">
    ${fact('Description', `<span class="whitespace-pre-line">Layout study brief for a 3-minute wedding highlight reel.
Deliver in two formats:
- 16:9 master, 3 min, full quality
- 9:16 cut for Instagram, 60 s
- 5 still frames for the album cover
Mood board: ${link('https://drive.google.com/drive/folders/1p9sVkhEsP7tumhnKN9-SgmHzaNbbW5YJ')}
Reference site: ${link('https://example.com')}
Keep the colour warm; music is licensed and in the folder.</span>`)}
    ${fact('Event', 'Sat 19 Dec, 10:00 am – 1:00 pm · Layout study venue, MG Road, Bengaluru')}
    ${fact('Purpose', 'Layout study: capture couple entry, first look and family portraits for the highlight reel.')}
    </dl>`,
  );
}

const STAGES = [['Brief and shot list', 1], ['Shoot day', 1], ['Rough cut', 1], ['Colour and sound', 0], ['Client review', 0], ['Final export and delivery', 0]];
function stages(f, dir) {
  const canTick = !f.locked;
  const manage = f.manager && !f.final;
  const rowControls = manage && dir === 'now';
  const note = f.final ? 'The task is complete.' : f.locked ? "Locked while it's with the reviewers. Chat stays open." : null;
  const box = (done) =>
    `<span data-slot="checkbox" class="${cn('border-input relative flex size-4 shrink-0 items-center justify-center rounded-sm border', done && 'border-strong bg-strong text-strong-foreground', !canTick && 'opacity-50')}">${done ? ic('Check', 'size-3.5') : ''}</span>`;
  const rows = STAGES.map(
    ([name, done]) => `<li data-slot="task-stage" class="border-border flex items-center gap-1 border-t pr-1 first:border-t-0">
      <label class="flex min-h-12 min-w-0 flex-1 items-center gap-3 py-2 pl-3">${box(done)}<span class="flex min-w-0 flex-col"><span class="${cn('text-sm break-words', done && 'text-muted-foreground line-through')}">${name}</span>${done ? '<span class="text-muted-foreground text-xs break-words">Ticked by PShetty, 18 Dec, 9:25 am</span>' : ''}</span></label>
      ${rowControls ? btn('ghost', ic('Ellipsis'), 'size-11 shrink-0', 'icon') + (done ? '' : btn('ghost', ic('X'), 'size-11 shrink-0', 'icon')) + `<span class="text-muted-foreground flex size-11 shrink-0 items-center justify-center rounded-lg">${ic('GripVertical', 'size-4')}</span>` : ''}
    </li>`,
  ).join('');
  const list = `<ul class="border-border bg-card rounded-lg border">${rows}</ul>`;
  const noteLine = note ? `<p class="text-muted-foreground text-xs">${note}</p>` : '';
  if (dir !== 'now' && f.final) {
    // Finished: the checklist folds to one row (native details, no history step).
    return `<details data-slot="task-stages" class="group border-border bg-card min-w-0 rounded-lg border">
      <summary class="flex min-h-[52px] cursor-pointer items-center gap-2 px-3 text-sm outline-none"><span class="flex min-w-0 flex-1 flex-col"><span class="font-semibold">Stages</span><span class="text-muted-foreground text-xs">3 of 6 ticked when the task was completed</span></span>${ic('ChevronRight', 'text-muted-foreground size-4 shrink-0')}</summary></details>`;
  }
  const head = `<div class="flex flex-wrap items-center justify-between gap-x-3"><h2 class="text-sm font-semibold">Stages</h2><span class="flex items-center gap-2"><span class="text-muted-foreground text-xs">3 of 6 done</span>${manage && dir !== 'now' ? btn('ghost', ic('Pencil', 'size-3.5') + 'Edit stages', 'h-11 px-2 md:h-8 text-muted-foreground') : ''}</span></div>`;
  const headNow = `<div class="flex flex-wrap items-baseline justify-between gap-x-3"><h2 class="text-sm font-semibold">Stages</h2><span class="text-muted-foreground text-xs">3 of 6 done</span></div>`;
  return `<section data-slot="task-stages" class="flex flex-col gap-2">${dir === 'now' ? headNow : head}${list}${noteLine}${rowControls ? btn('secondary', ic('Plus') + 'Add stage', 'h-11 self-start') : ''}</section>`;
}

// Files (v5.0 HandinView with the builder's pending batch as the baseline)
const FILES = {
  1: [['MP4', '20261119_090920.mp4', '36.5 MB'], ['JPG', '20261119_090957.jpg', '2.8 MB']],
  2: [['JPG', '20261118_153910.jpg', '3.4 MB'], ['JPG', '20261118_153913.jpg', '3.4 MB']],
};
function fileRow(f, [type, name, size], { open = false } = {}) {
  const mine = f.role === 'crew';
  const where = [size, mine ? null : 'PShetty'].filter(Boolean).join(' · ');
  const right = f.reviewer
    ? `<a class="pressable inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1 text-sm underline underline-offset-4"><span class="hidden sm:inline">Open in Drive</span>${ic('ExternalLink', 'size-4')}</a>`
    : chip('success', 'In Drive');
  const leave = open && mine ? btn('ghost', 'Leave out', 'h-11 px-2 md:h-8 text-muted-foreground') : '';
  return `<li data-slot="handin-file" class="border-border flex min-h-[60px] min-w-0 items-center gap-3 border-t py-2 first:border-t-0"><span aria-hidden class="bg-muted text-muted-foreground grid size-9 shrink-0 place-items-center rounded-md text-xs font-semibold">${type}</span><span class="flex min-w-0 flex-1 flex-col gap-0.5"><span class="truncate text-sm font-medium">${name}</span><span class="text-muted-foreground truncate text-xs">${where}</span></span>${right}${leave}</li>`;
}
const fileList = (f, v, o) => `<ul class="flex min-w-0 flex-col">${FILES[v].map((x) => fileRow(f, x, o)).join('')}</ul>`;
function versionHead(f, v) {
  const line = v === 2 ? 'v2 · PShetty · 18 Dec, 9:36 am · 2 files · 6.8 MB' : 'v1 · PShetty · 18 Dec, 9:27 am · 2 files · 39.2 MB';
  return `<div class="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1"><span class="text-muted-foreground min-w-0 flex-1 text-xs break-words">${line}</span>${f.reviewer ? `<a class="pressable inline-flex min-h-11 items-center gap-1 text-sm underline underline-offset-4">Open the v${v} folder in Drive${ic('ExternalLink', 'size-3.5')}</a>` : ''}</div>`;
}
function adder(compact = false) {
  if (compact)
    return `<div data-slot="handin-adder" class="flex min-w-0 flex-wrap items-center gap-2">
      ${btn('secondary', '<span class="md:hidden">Add photos and videos</span><span class="hidden md:inline">Choose files</span>', 'h-11 md:h-8')}${btn('secondary', 'Choose a folder', 'hidden md:inline-flex')}
      <span class="text-muted-foreground hidden text-xs md:inline">or drop them anywhere on this page</span></div>`;
  return `<div data-slot="handin-adder" class="flex min-w-0 flex-col gap-3"><div class="border-control-border flex flex-col items-start gap-2 rounded-lg md:items-center md:border md:border-dashed md:px-4 md:py-5">
    <span class="hidden md:flex md:flex-col md:items-center md:gap-1">${ic('Upload', 'text-muted-foreground size-5')}<span class="text-sm">Drop files or folders here</span></span>
    <div class="flex flex-wrap gap-2 md:justify-center">${btn('secondary', '<span class="md:hidden">Add more</span><span class="hidden md:inline">Choose files</span>', 'h-11 md:h-8')}${btn('secondary', 'Choose a folder', 'hidden md:inline-flex')}</div>
    <span class="text-muted-foreground hidden text-xs md:inline">Any file, any size. Folders are kept as they are.</span></div></div>`;
}
const reasonBanner = (onV1) =>
  `<div data-slot="handin-change-reason" class="bg-attention-soft flex flex-col gap-1 rounded-md px-3 py-2 text-sm"><span class="text-attention font-medium">Changes requested by Prishit Shetty${onV1 ? ' on v1' : ''}</span><span class="break-words">${esc(REASON)}</span></div>`;
const whoHandsIn = (f) => (f.role === 'crew' ? '' : '<p class="text-muted-foreground text-xs">PShetty marks it done and hands it in.</p>');

function olderV1(f, { withReason }) {
  return `<details data-slot="handin-older" class="group border-border min-w-0 border-t"><summary class="flex min-h-[52px] cursor-pointer items-center gap-2 px-3 py-2 text-sm outline-none"><span class="flex min-w-0 flex-1 flex-col"><span class="font-medium">v1 · 2 files · 39.2 MB</span><span class="text-muted-foreground text-xs">Handed in 18 Dec, 9:27 am</span>${withReason ? `<span class="text-attention truncate text-xs">Changes requested: ${esc(REASON)}</span>` : ''}</span>${ic('ChevronRight', 'text-muted-foreground size-4 shrink-0')}</summary></details>`;
}
function filesCard(f, dir) {
  const HEAD = (c) => `<header class="border-border flex min-h-11 flex-wrap items-center gap-2 border-b px-3 py-2"><h2 class="text-sm font-semibold">Files</h2>${c}</header>`;
  const CARD = 'border-border bg-card flex min-w-0 flex-col rounded-lg border';
  if (f.task === 'simple') {
    if (f.role !== 'crew') return '';
    const text = "Add the photos and videos for this task. They go straight into the studio's Drive and stay full quality.";
    if (dir === 'now')
      return `<section data-slot="handin-card" class="${CARD}">${HEAD(chip('neutral', 'v1 · not handed in yet'))}<div class="flex min-w-0 flex-col gap-3 p-3"><p class="text-muted-foreground text-sm">${text}</p>${adder().replace('Add more', 'Add photos and videos')}</div></section>`;
    return `<section data-slot="handin-card" class="${CARD}">${HEAD(chip('neutral', 'v1 · not handed in yet'))}<div class="flex min-w-0 flex-col gap-3 p-3"><p class="text-muted-foreground text-sm">${text}</p>${adder(true)}</div></section>`;
  }
  if (f.state === 'a')
    return `<section data-slot="handin-card" class="${CARD}">${HEAD(chip('neutral', 'v2 · not handed in yet'))}
      <div class="flex min-w-0 flex-col gap-3 p-3" data-slot="handin-open">${reasonBanner(false)}${fileList(f, 2, { open: true })}${adder()}${whoHandsIn(f)}</div>
      ${olderV1(f, { withReason: true })}</section>`;
  return `<section data-slot="handin-card" class="${CARD}">${HEAD(chip('success', 'v2 handed in'))}
    <div class="flex min-w-0 flex-col gap-2 p-3" data-slot="handin-latest">${versionHead(f, 2)}${fileList(f, 2)}</div>
    ${olderV1(f, { withReason: true })}</section>`;
}

// Uploads card (v4.5), Owner and the task's Admins only
const UCARD = 'bg-card flex min-w-0 flex-col ring-foreground/10 shadow-raised rounded-xl ring-1';
function uploaderRow() {
  return `<ul class="border-border border-t"><li class="border-border border-t first:border-t-0"><button class="pressable-row flex min-h-11 w-full min-w-0 items-center gap-3 px-4 py-3 text-left"><span data-slot="person-avatar" data-size="28" data-tone="3" class="relative inline-grid shrink-0 place-items-center self-start rounded-full select-none">LO</span><span class="flex min-w-0 flex-1 flex-col gap-1.5"><span class="flex min-w-0 flex-wrap items-center gap-1.5"><span class="truncate font-semibold">Layout study camera op</span></span><span class="text-muted-foreground text-sm">6 of 6 done</span><span class="bg-neutral-soft relative flex h-1.5 max-w-xs overflow-hidden rounded-full"><span class="bg-success h-full" style="width:100%"></span></span><span class="text-muted-foreground text-xs">37.3 of 37.3 MB · 25 min ago</span></span>${ic('ChevronRight', 'text-muted-foreground size-4 shrink-0')}</button></li></ul>`;
}
function uploadsFoot(f) {
  return `<div class="border-border flex flex-wrap items-center gap-x-4 gap-y-2 border-t px-4 py-3">${btn('secondary', ic('ExternalLink') + 'Open folder in Drive', 'h-11 md:h-8')}<span class="text-muted-foreground text-xs">Files go straight to the studio's Drive.</span>${f.state === 'a' ? btn('secondary', 'Make a new link', 'h-11 md:h-8 md:ml-auto') : ''}</div>`;
}
function uploadsCard(f, dir) {
  if (!f.manager) return '';
  if (f.task === 'simple')
    return `<section data-slot="uploads-card" class="${UCARD}"><div class="flex min-w-0 flex-col gap-1 px-4 pt-3 pb-3"><div class="flex min-h-11 min-w-0 items-center gap-2 md:min-h-8"><h2 class="text-base font-semibold">Uploads</h2></div></div><div class="flex flex-col items-start gap-3 px-4 pb-4"><p class="text-muted-foreground text-sm">Make a private link so a freelancer or camera operator can send files straight into this task's Drive folder, with no login.</p>${btn('secondary', 'Get upload link', 'h-11 md:h-8')}</div></section>`;
  const head = (chev) => `<div class="flex min-w-0 flex-col gap-1 px-4 pt-3 pb-3"><div class="flex min-h-11 min-w-0 items-center gap-2 md:min-h-8"><h2 class="text-base font-semibold">Uploads</h2>${chev}</div><div class="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">${chip('neutral', 'Link stopped')}${dir === 'now' ? '' : '<span class="text-muted-foreground text-sm">6 files · 37.3 MB from 1 person</span>'}</div></div>`;
  const closed = `<div class="flex flex-col gap-1 px-4 pb-3"><p class="text-sm font-medium">6 files · 37.3 MB from 1 person</p><p class="text-muted-foreground text-sm">Stopped when the task was marked done, 18 Dec, 9:27 am. The link no longer works.</p></div>`;
  if (dir === 'now') return `<section data-slot="uploads-card" class="${UCARD}">${head('')}${closed}${uploaderRow()}${uploadsFoot(f)}</section>`;
  // A: the same card, in its fixed slot under Files, folded to its head once the link is closed.
  return `<details data-slot="uploads-card" class="${cn(UCARD, 'group')}"><summary class="cursor-pointer list-none outline-none">${head(`<span class="ml-auto flex size-11 items-center justify-center md:size-8">${ic('ChevronRight', 'text-muted-foreground size-4 shrink-0')}</span>`)}</summary></details>`;
}

// B: one state-aware Hand-in panel (versions as a segmented view control, the reason pinned to
// its version, the upload link's files as a source row at its foot).
function handinPanel(f) {
  const CARD = 'border-border bg-card flex min-w-0 flex-col rounded-lg border';
  const seg = (labels, onIndex) =>
    `<div role="group" aria-label="Versions" class="bg-muted ml-auto flex gap-1 rounded-lg p-1">${labels.map((l, i) => `<button class="${cn('pressable text-muted-foreground flex min-h-9 items-center justify-center rounded-md px-3 text-sm font-medium whitespace-nowrap md:min-h-7', i === onIndex && 'bg-background text-foreground shadow-sm')}">${l}</button>`).join('')}</div>`;
  const uploadsRow = () =>
    f.manager
      ? `<details class="group border-border min-w-0 border-t"><summary class="flex min-h-[52px] cursor-pointer items-center gap-2 px-3 py-2 text-sm outline-none"><span class="flex min-w-0 flex-1 flex-col"><span class="font-medium">Sent with the upload link</span><span class="text-muted-foreground text-xs">6 files · 37.3 MB from 1 person</span></span>${chip('neutral', 'Link stopped')}${ic('ChevronRight', 'text-muted-foreground size-4 shrink-0')}</summary></details>`
      : '';
  if (f.task === 'simple') {
    if (f.role === 'crew')
      return `<section data-slot="handin-panel" class="${CARD}"><header class="border-border flex min-h-11 flex-wrap items-center gap-2 border-b px-3 py-2"><h2 class="text-sm font-semibold">Hand-in</h2>${chip('neutral', 'v1 · not handed in yet')}</header><div class="flex min-w-0 flex-col gap-3 p-3"><p class="text-muted-foreground text-sm">Add the photos and videos for this task. They go straight into the studio's Drive and stay full quality.</p>${adder(true)}</div></section>`;
    return `<section data-slot="handin-panel" class="${CARD}"><header class="border-border flex min-h-11 flex-wrap items-center gap-2 border-b px-3 py-2"><h2 class="text-sm font-semibold">Hand-in</h2>${chip('neutral', 'Nothing handed in yet')}</header><div class="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 p-3"><p class="text-muted-foreground min-w-0 flex-1 basis-64 text-sm">Someone outside MaxOff has the files? Make a private link so they can send them straight into this task's Drive folder, with no login.</p>${btn('secondary', 'Get upload link', 'h-11 md:h-8')}</div></section>`;
  }
  const open = f.state === 'a';
  const head = `<header class="border-border flex min-h-11 flex-wrap items-center gap-2 border-b px-3 py-1.5"><h2 class="text-sm font-semibold">Hand-in</h2>${open ? chip('neutral', 'Not handed in yet') : chip('success', 'Handed in')}${seg(['v2', '<span aria-hidden class="bg-attention mr-1.5 size-1.5 rounded-full"></span>v1'], 0)}</header>`;
  const body = open
    ? `<div class="flex min-w-0 flex-col gap-3 p-3">${reasonBanner(true)}${fileList(f, 2, { open: true })}${adder()}${whoHandsIn(f)}</div>`
    : `<div class="flex min-w-0 flex-col gap-2 p-3">${versionHead(f, 2)}${fileList(f, 2)}</div>`;
  return `<section data-slot="handin-panel" class="${CARD}">${head}${body}${uploadsRow()}</section>`;
}

// ---- Details (the right panel) ---------------------------------------------------------------
function details(f) {
  const you = (r) => (r === f.role ? ' (you)' : '');
  const person = (r, sub, noted = true) =>
    `<li class="flex min-w-0 flex-col gap-0.5 px-1 py-2.5"><div class="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1"><span class="flex min-w-0 items-center gap-2 text-sm font-medium break-words">${avatar(r, 20)}<span class="min-w-0">${PEOPLE[r].name}${you(r)}</span></span>${dot(noted ? 'success' : 'attention', noted ? 'Noted' : 'Not noted')}</div><span class="text-muted-foreground pl-7 text-xs break-words">${sub}</span></li>`;
  const fact = (l, v) => `<dt class="text-muted-foreground">${l}</dt><dd class="min-w-0 break-words">${v}</dd>`;
  const packed = f.task === 'packed';
  const order = ['crew', 'owner', 'admin'];
  const names = order.map((r) => (r === f.role ? 'You' : PEOPLE[r].name));
  const sum = packed
    ? `<li class="flex min-w-0 items-center gap-2.5 px-1 py-2.5"><span data-slot="avatar-stack" aria-hidden class="inline-flex shrink-0">${order.map((r) => avatar(r, 28)).join('')}</span><span class="flex min-w-0 flex-1 flex-col gap-0.5"><span class="text-sm font-semibold break-words">${names.join(', ')}</span><span class="text-muted-foreground text-xs break-words">All noted · ${f.role === 'crew' ? 'You mark it done' : 'PShetty marks it done'}</span></span></li>`
    : `<li class="flex min-w-0 items-center gap-2.5 px-1 py-2.5"><span data-slot="avatar-stack" aria-hidden class="inline-flex shrink-0">${avatar('crew', 28)}</span><span class="flex min-w-0 flex-1 flex-col gap-0.5"><span class="text-sm font-semibold break-words">${f.role === 'crew' ? 'You' : 'PShetty'}</span><span class="text-muted-foreground text-xs break-words">0 of 1 noted · ${f.role === 'crew' ? 'You mark it done' : 'PShetty marks it done'}</span></span></li>`;
  const rows = packed
    ? person('crew', 'Primary owner · Noted 18 Dec, 9:24 am') + person('owner', 'Noted 18 Dec, 9:18 am') + person('admin', 'Noted 18 Dec, 9:23 am')
    : person('crew', 'Primary owner', false);
  const about = packed
    ? fact('Client', 'Shetty') + fact('Type', 'Shoot / Site Visit') + fact('Approval', 'The Owner approves it (Prakyat is on the task, so no Admin check)') + fact('Created by', 'Prishit Shetty, 18 Dec, 9:18 am')
    : fact('Type', 'Normal') + fact('Approval', 'The Owner approves it') + fact('Created by', 'Prishit Shetty, 18 Dec, 9:21 am');
  return `<div data-slot="task-about-card" class="border-border bg-card shadow-raised flex min-w-0 flex-col gap-5 rounded-lg border p-4">
    ${section('People', `<ul class="divide-border -mx-1 divide-y">${sum}${rows}</ul>`)}
    ${section('About the task', `<dl class="grid min-w-0 grid-cols-[minmax(5rem,auto)_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm">${about}</dl>`)}
  </div>`;
}

// B, laptop: what's needed and the role's action, pinned at the top of the right column.
function nowCard(f) {
  const buttons = actionButtons(f, { stacked: true });
  return `<section aria-label="What is needed now" data-slot="task-now" class="border-border bg-muted/50 flex min-w-0 flex-col gap-2.5 rounded-lg border p-3">
    <p class="text-sm font-medium break-words">${esc(f.needed)}</p>
    ${buttons ? `<div class="flex flex-col gap-2">${buttons}</div>` : ''}
    ${f.remind ? remindBtn(f, 'w-full') : ''}
  </section>`;
}
function sideSwitch(view) {
  const cell = 'pressable text-muted-foreground flex min-h-9 flex-1 items-center justify-center rounded-md px-3 text-sm font-medium whitespace-nowrap';
  const on = 'bg-background text-foreground shadow-sm';
  return `<div role="group" aria-label="Beside the work" class="bg-muted flex gap-1 rounded-lg p-1"><button class="${cn(cell, view === 'details' && on)}">Details</button><button class="${cn(cell, view === 'chat' && on)}">Chat</button></div>`;
}
function chatDock(f) {
  const mine = f.role === 'crew';
  const bubble = (t) => `<div class="${cn('max-w-[85%] rounded-2xl px-3 py-2 text-sm break-words', mine ? 'bg-primary text-primary-foreground self-end' : 'bg-muted self-start')}">${t}</div>`;
  const others = ['crew', 'admin', 'owner'].filter((r) => r !== f.role);
  return `<div data-slot="task-chat" class="bg-card border-border shadow-raised rounded-sheet flex h-[34rem] min-h-0 min-w-0 flex-col overflow-hidden border">
    <div class="border-border flex min-w-0 items-center gap-2.5 border-b py-1.5 pr-1.5 pl-4"><div aria-hidden class="flex shrink-0 -space-x-1.5">${[...others, f.role].map((r) => `<span class="ring-card rounded-full ring-2">${avatar(r, 28)}</span>`).join('')}</div><div class="flex min-w-0 flex-1 flex-col"><p class="text-sm font-semibold break-words">${others.map((r) => PEOPLE[r].name).join(', ')}, You</p><p class="text-muted-foreground text-xs">Everyone on the task sees this chat</p></div>${btn('ghost', ic('Maximize2'), 'text-muted-foreground size-11 shrink-0', 'icon')}</div>
    <div class="relative flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto px-4 py-3">
      <div class="text-muted-foreground before:bg-border after:bg-border mt-2.5 mb-2 flex items-center gap-2.5 text-xs font-semibold before:h-px before:flex-1 after:h-px after:flex-1">Today</div>
      <div class="text-muted-foreground bg-surface-2 border-border my-2 self-center rounded-full border px-2.5 py-0.5 text-center text-xs break-words">PShetty noted the task · 9:24 am</div>
      <div class="flex min-w-0 flex-col gap-0.5 ${mine ? 'items-end' : ''}">${mine ? '' : '<span class="text-muted-foreground mb-0.5 ml-2.5 text-xs">PShetty</span>'}${bubble('Layout study: shot list is in the brief folder. Shoot done, rough cut started.')}${bubble("Layout study: @Prakyat the DNG grade will take one more day, so I'll hand in the reel and the stills first and add the album cover in the next version.")}<span class="text-muted-foreground mx-2.5 mt-0.5 text-xs">9:25 am</span></div>
    </div>
    <div class="bg-card border-t px-3 pt-2.5 pb-2"><div class="flex items-end gap-2"><div class="border-input text-muted-foreground flex min-h-11 flex-1 items-center rounded-2xl border px-3 text-base md:text-sm">Message…</div><button class="${cn(BTN_BASE, BTN_VAR.secondary, 'size-11 rounded-full')}">${ic('SendHorizontal')}</button></div></div>
  </div>`;
}

// ---- the page --------------------------------------------------------------------------------
function workParts(f, dir) {
  const packed = f.task === 'packed';
  if (dir === 'now') {
    const oldHandIn = packed && f.state !== 'a'
      ? section('Hand-in', `<div class="border-border bg-card flex min-w-0 flex-col gap-2 rounded-lg border p-3"><p class="text-muted-foreground text-xs">Version 2 · Marked done by PShetty, 18 Dec, 9:36 am</p><p class="text-muted-foreground text-sm">No note.</p></div><ol class="flex flex-col gap-2"><li class="text-sm"><p class="text-muted-foreground text-xs">Version 1 · PShetty, 18 Dec, 9:27 am</p></li></ol>`)
      : '';
    if (!packed)
      return f.role === 'crew'
        ? ['<p class="text-muted-foreground text-sm">No brief or stages on this task.</p>', filesCard(f, dir)]
        : [uploadsCard(f, dir), `<div class="text-muted-foreground flex min-h-11 items-center gap-2 text-sm"><p>No stages yet.</p>${btn('ghost', ic('Plus') + 'Add stage', 'h-11 px-2')}</div>`];
    return f.state === 'a' ? [uploadsCard(f, dir), brief(), stages(f, dir), filesCard(f, dir)] : [uploadsCard(f, dir), oldHandIn, filesCard(f, dir), brief(), stages(f, dir)];
  }
  // A and B: one order for every role and state. Hand-in, (Uploads), Brief, Stages.
  if (!packed) {
    const emptyStages = f.manager ? `<div class="text-muted-foreground flex min-h-11 items-center gap-2 text-sm"><p>No brief or stages yet.</p>${btn('ghost', ic('Plus') + 'Add stage', 'h-11 px-2')}</div>` : '<p class="text-muted-foreground text-sm">No brief or stages on this task.</p>';
    return dir === 'A' ? [filesCard(f, dir), uploadsCard(f, dir), emptyStages] : [handinPanel(f), emptyStages];
  }
  return dir === 'A' ? [filesCard(f, dir), uploadsCard(f, dir), brief(), stages(f, dir)] : [handinPanel(f), brief(), stages(f, dir)];
}

function page(f, dir, side = 'details') {
  const work = workParts(f, dir).filter(Boolean).join('\n');
  const aside =
    dir === 'B'
      ? `<aside class="max-md:hidden md:sticky md:top-20 md:flex md:w-64 md:shrink-0 md:flex-col md:gap-3 md:self-start lg:w-80">${nowCard(f)}${sideSwitch(side)}${side === 'chat' ? chatDock(f) : details(f)}</aside>`
      : `<aside class="max-md:hidden md:sticky md:top-6 md:flex md:w-64 md:shrink-0 md:flex-col md:self-start lg:w-80">${details(f)}</aside>`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${dir} · ${f.role} · ${f.task} ${f.state}</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600;700&display=swap">
<link rel="stylesheet" href="../mock.css">
<style>html{--font-sans:"Geist",ui-sans-serif,system-ui,sans-serif}summary::-webkit-details-marker{display:none}.shot-full [data-fixed]{display:none}</style>
<script>const q=location.search;if(q.includes('dark'))document.documentElement.classList.add('dark');if(q.includes('full'))document.documentElement.classList.add('shot-full');</script>
</head><body>
<div data-slot="app-shell" class="bg-background text-foreground flex min-h-dvh">
${sidebar(f.role)}
<div class="flex min-w-0 flex-1 flex-col">
${topbar(f.role)}
<main class="mx-auto w-full max-w-[80rem] flex-1 px-4 pt-0 pb-[calc(var(--app-bottom-nav-h)+1.5rem+var(--app-safe-bottom)+var(--app-bands-h,0px))] md:px-6 md:py-6 md:pb-[calc(1.5rem+var(--app-bands-h,0px))] lg:px-8">
<div data-slot="task-page" class="flex min-w-0 flex-col gap-4 md:flex-row md:items-start md:gap-8">
  <div class="max-md:contents md:flex md:min-w-0 md:flex-1 md:flex-col md:gap-4">
    ${header(f, dir)}
    ${summary(f, dir)}
    ${tabs(f, dir)}
    <section data-slot="task-panel-work" class="flex min-w-0 flex-col gap-6${stickyBar(f) ? ' max-md:pb-20' : ''}">${work}</section>
  </div>
  ${aside}
</div>
</main></div>
${stickyBar(f)}
${bottomNav(f.role)}
</div></body></html>`;
}

const scenarios = [];
for (const role of ['owner', 'admin', 'crew']) for (const state of ['a', 'b', 'c']) scenarios.push(['packed', role, state]);
scenarios.push(['simple', 'owner', 'todo'], ['simple', 'crew', 'todo']);
const made = [];
for (const [task, role, state] of scenarios) {
  const f = facts(task, role, state);
  for (const dir of ['now', 'A', 'B']) {
    const name = `${dir}-${role}-${task}-${state}`;
    fs.writeFileSync(path.join(pagesDir, name + '.html'), page(f, dir));
    made.push(name);
  }
}
fs.writeFileSync(path.join(pagesDir, 'B-owner-packed-b-chat.html'), page(facts('packed', 'owner', 'b'), 'B', 'chat'));
made.push('B-owner-packed-b-chat');
fs.writeFileSync(path.join(outDir, 'pages.json'), JSON.stringify(made));

// compile the app's real stylesheet for exactly the classes these pages use
const twReq = createRequire(require.resolve('@tailwindcss/postcss'));
const postcss = twReq('postcss');
const tw = require('@tailwindcss/postcss');
let css = fs.readFileSync(globalsPath, 'utf8').replace('@import "tailwindcss";', '@import "tailwindcss" source(none);');
css += `\n@source "${pagesDir.replace(/\\/g, '/')}/*.html";\n`;
fs.mkdirSync(REPO + '/node_modules/.cache/v50-sample', { recursive: true });
const result = await postcss([tw({ base: REPO, optimize: false })]).process(css, { from: REPO + '/node_modules/.cache/v50-sample/entry.css' });
fs.writeFileSync(path.join(outDir, 'mock.css'), result.css);
console.log('pages', made.length, 'css', result.css.length);
