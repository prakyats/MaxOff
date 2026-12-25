/**
 * Taps before hydration (task 2.8, ARCHITECTURE §14.2 l).
 *
 * Until React hydrates, every enhanced control is its server-rendered `<a href>`, and a tap is a
 * plain document navigation that **pushes**: the ‹ back control went forward to the parent
 * (detail → parent → detail…), and a view control or an installed tab stacked an entry it should
 * have replaced (found by the 2.7b tests; ~0.9 s of that on a mid-range phone). This script,
 * inline in `<head>` on every document, answers those taps with the same moves as the hydrated
 * app (`moves.ts`, one shared table of cases) and leaves each link alone once React has hydrated
 * it (`data-live`, `attributes.ts`). There is no slide before hydration; everything else matches.
 *
 * Which links it reads: `data-slot="page-back"` (`BackLink`, with its `data-back-from` origins), `data-view-link` (`ViewLink`),
 * `data-tab` inside the bar that carries `data-tab-home` / `data-tab-top` (`BottomNav`) and
 * `data-slot="header-bell"` (`HeaderBell`, a push; since 2026-10-07, see below). Any other link, a
 * modified click, another origin or a new-tab target keeps the browser's default.
 *
 * Every in-app link tap, before and after hydration, also starts the navigation progress bar
 * (`progress.ts`): `data-nav-pending` on `<html>` and `data-nav-target` on the tapped link, which
 * CSS draws at once, so a tap on a slow connection never looks dead (§14.2 i). `NavProgress`
 * finishes it when the new screen is there.
 *
 * **A press the page swapped out from under the pointer still moves (fix-held-press-back,
 * 26 Nov 2026), before hydration and after it.** A loading screen's back control (or a view
 * control, a tab, the bell) is replaced by the page's when the page streams in, and a mouse press
 * that went down on one and came up on the other fired no click. The script notes the enhanced link
 * a press goes down on; when the press comes up on a replacement of the same kind and address and
 * the pressed one has left the page, it clicks the replacement once, unless the browser's own click
 * reaches it first (`replaysPress` in `press-replay.ts` decides; its source is carried in).
 *
 * It also registers an empty passive `touchstart` listener: without one, iOS Safari never applies
 * `:active`, and the pressed state (`pressable`, `globals.css`) would not show on an iPhone. And it
 * hears every back or forward first, for `overlay-history` (`FIRST_ON_BACK`).
 */

import {
  BACK_FROM_ATTRIBUTE,
  FIRST_ON_BACK,
  HEADER_BELL_SLOT,
  HOLD_TAP_ATTRIBUTE,
  LIVE_ATTRIBUTE,
  TAB_ATTRIBUTE,
  TAB_HOME_ATTRIBUTE,
  TAB_TOP_ATTRIBUTE,
  VIEW_LINK_ATTRIBUTE,
} from "./attributes";
import { backSteps } from "./moves";
import { PRESS_REPLAY_WAIT_MS, replaysPress } from "./press-replay";
import {
  NAV_DONE_ATTRIBUTE,
  NAV_PENDING_ATTRIBUTE,
  NAV_TARGET_ATTRIBUTE,
  startsNavigation,
  staysHere,
} from "./progress";

export {
  HEADER_BELL_SLOT,
  HOLD_TAP_ATTRIBUTE,
  LIVE_ATTRIBUTE,
  TAB_ATTRIBUTE,
  TAB_HOME_ATTRIBUTE,
  TAB_TOP_ATTRIBUTE,
  VIEW_LINK_ATTRIBUTE,
} from "./attributes";

/**
 * How long a tap on an enhanced link that React has not hydrated yet waits for the hand-over
 * before the script makes the move itself with a full document load (see the script).
 */
export const PRE_HYDRATION_WAIT_MS = 2_000;
/** How often a held tap looks again. */
const HELD_TAP_POLL_MS = 50;
/**
 * A press on the same spot this soon after a kept tap was given back is that tap once more: "tap, nothing, tap
 * again" opened a request's panel and shut it in the same moment. (400 ms was too short on a slow phone.)
 */
const SAME_TAP_MS = 650;
const SAME_TAP_PX = 24;

/*
 * `viewMove` and `tabMove` below are `moves.ts` written out in ES5 for a `<head>` script (no
 * bundler reaches it); `backSteps` is `moves.ts`'s own function, its source carried in as
 * `startsNavigation`'s is (2026-10-15: one tap always moves, over a spent overlay entry too). `pre-hydration.test.ts` runs them through `move-cases.ts`, the
 * table the app's own functions are tested against.
 *
 * **A tap is held, not loaded (owner 2026-10-01).** Until 2026-10-01 the script answered a tap on
 * a not-yet-hydrated link with the move at once, as a full document load (`location.replace`,
 * `history.back()` or the browser's own push). The root layout hydrates before a streamed page,
 * so a tap that landed in the gap between the shell and the page (hundreds of milliseconds on a
 * loaded phone, where the e2e helper `hydrated()` also stands) reloaded the whole document: the
 * scroll and any draft were lost and the back slide never ran (CI, `motion.spec` "opened
 * directly", 2 of 3 runs). Now the tap is **held**: the script prevents the browser's navigation,
 * starts the progress bar, and watches the link until React marks it `data-live`, then replays
 * the click so the app makes its own move (with its slide). Only if hydration has not come after
 * `PRE_HYDRATION_WAIT_MS` (the page's scripts failed or are still downloading) does the script
 * make the move itself, in full, as before. A link React swaps while streaming (a Suspense
 * fallback's back control replaced by the streamed header's) is found again by kind and address.
 * A second tap on the same link while one is held is ignored; one on another link takes its place (25 Dec 2026:
 * Leave, then Attendance, on a person's page marked Attendance and opened Leave), and so does one on the page one is
 * on. A file, or a place on the page, leaves it held: whoever taps that is still on the way. A tap on a marked
 * button lets go of it too, and of its bar: the bell, then Approve, went to Alerts with the approval lost, or
 * sent without its Undo.
 *
 * **The title bar's bell is held too (2026-10-07, issue #49).** The bell sits in every page's
 * title bar, which a streamed page renders inside its own Suspense boundary (`loading.tsx` draws
 * the fallback's, the page the real one), so it hydrates with the page, after the shell. A tap in
 * that gap reaches a link React does not own yet: React 19 tries once to hydrate the boundary
 * inside the click and, when that attempt suspends (a chunk still loading), drops the event
 * without `preventDefault`, so the browser loaded `/notifications` as a new document (CI, 1 of
 * 30 on `/my-day` at mobile-lg). Held like the others, with the app's own move, a push.
 *
 * **A marked button is held too (v2.0 X3 (d), 2026-11-10).** A button with `data-hold-tap` (the
 * calendar's handle and day boxes: the calendar's chunk lands after the shell has hydrated) is
 * not a link, so a tap in that gap had no default to fall back on: React could not answer it and
 * it was lost (the handle did not grow, a day box opened nothing; CI 42155785736). Its click is
 * stopped at the document before React sees it (so it is never half-answered and then replayed:
 * one toggle, not two), held until the same button (or, if React swapped it, the visible one with
 * the same `data-hold-tap` name) is `data-live`, then replayed. A button has no full-load move:
 * if React never takes it within `PRE_HYDRATION_WAIT_MS`, the tap is let go, as before.
 *
 * **Its own hold, never in a link's way (X6 review batch 4, 2026-11-11):** a held button tap has
 * its own timer, apart from a link's hold. A link tap (a tab, the bell, back) cancels a pending
 * button hold and is answered as always: it was swallowed when the two shared one flag. The hold
 * is also dropped when a click reaches the button once it is live (React answered it: a replay
 * would toggle it back), when the page goes (`pagehide`) or its address changes (a week→month
 * switch must not click the new screen's box for that date), and a swap with no visible match
 * finds nothing rather than a hidden copy. **The last tap counts (v7.1):** a tap on anything else lets
 * go of the one held, so Approve and then Review, or Reject, before the page is ready approves nothing.
 *
 * **Approve in a list is held too (v7.1, 23 Dec 2026), the one commit that is.** On a slow phone the
 * approval rows stand there for most of a second before their chunk has come, and a tap in it did
 * nothing. The tap belongs to the item as it was read: the button's name holds its id and its words
 * (`composites/approval-hold.ts`), and a button whose name has changed, or that is gone, gets no tap. (A row
 * changed in the very moment the page takes over is drawn as it was sent first, so it can still be approved: under
 * its new words, with its Undo, as by a tap just before a re-read.) It
 * is given back once, within the wait by the clock (a phone that slept meanwhile approves nothing) and
 * never once the app has been put away (its Undo would run out unseen), and what it starts is the row's own Approve, with its 6-second Undo.
 */
/**
 * Where a `data-hold-tap` mark is never honoured (the advisor on #89, 2026-11-10): the mark is
 * for **view controls** (the calendar's handle, day boxes, tabs, toggles) and, since v7.1, for Approve in a
 * list, which can be undone (above; `tests/hold-tap.test.ts` refuses it on any other commit). A write
 * replayed up to 2 s after the tap would surprise people and would skip a confirm sheet not yet drawn, so a
 * submit button, or a button in a form or in a commit footer, is never held, marked or not.
 */
export const NEVER_HELD =
  "form,[data-slot=sticky-actions],[data-slot=dialog-footer],[data-slot=sheet-footer],[data-slot=alert-dialog-footer],[data-slot=detail-sheet-actions],[data-slot=review-sheet-actions]";

/**
 * The page header's actions (2 Dec 2026, the advisor's narrow exception): never held, except a
 * marked layer opener there (`data-hold-tap` and `type="button"`: Request leave, New task), whose
 * tap before hydration was lost (`split-leave.spec:78`). Its commit happens in the layer it opens.
 */
export const PAGE_ACTIONS = "[data-slot=page-actions]";

/**
 * A tap is held only when its own control is the marked one (X6 review batch 1): a button or link
 * inside a marked element answers for itself, so a tap on it is never swallowed by the mark.
 */
const INTERACTIVE = "button,a,[role=button],input,select,textarea";

// The Worker's bundler (OpenNext's esbuild, keepNames) wraps named inner functions in
// `__name(fn, "fn")`, which `backSteps.toString()` and `startsNavigation.toString()` carry into
// this inline script where no `__name` exists: "ReferenceError: __name is not defined" on every
// page (v4.5.0 owner check). The script defines its own, which only hands the function back. Since
// 22 Dec 2026 `keep_names` is off (`wrangler.jsonc`), so nothing is wrapped; this stays as a net.
export const PRE_HYDRATION_SCRIPT = `(function(){try{
var __name=function(f){return f};
var d=document,held=null;
d.addEventListener("touchstart",function(){},{passive:true});
var backSteps=${backSteps.toString()};
function entryPaths(nav,i){if(!nav||i===undefined||!nav.entries)return null;var es=nav.entries().slice(0,i+1),out=[];for(var k=0;k<es.length;k++)out.push(es[k].url?new URL(es[k].url).pathname:null);return out}
var startsNavigation=${startsNavigation.toString()};
var staysHere=${staysHere.toString()};
function startNav(a,u){try{var go=startsNavigation({origin:u.origin,pathname:u.pathname,search:u.search},location);if(!go&&!staysHere(u,location))return;if(held&&held.href!==u.href){clearInterval(held.timer);held=null}var old=d.querySelectorAll("[${NAV_TARGET_ATTRIBUTE}]");for(var k=0;k<old.length;k++)old[k].removeAttribute("${NAV_TARGET_ATTRIBUTE}");if(!go)return;var h=d.documentElement;h.removeAttribute("${NAV_DONE_ATTRIBUTE}");h.setAttribute("${NAV_PENDING_ATTRIBUTE}",String(Date.now()));a.setAttribute("${NAV_TARGET_ATTRIBUTE}",u.href)}catch(err){}}
function tabMove(href,path,home,top,standalone,pushed){if(!standalone||top.indexOf(href)<0||top.indexOf(path)<0)return null;if(href===path)return "replace";if(href===home)return pushed?"back":"replace";return path===home?"push":"replace"}
function sameLink(a,kind,href){if(a.isConnected!==false)return a;var all=d.querySelectorAll(kind),k;for(k=0;k<all.length;k++){if(all[k].href===href)return all[k]}return null}
function perform(move,href,steps){if(move==="back")history.go(-steps);else if(move==="replace")location.replace(href);else location.assign(href)}
function sameButton(b,key){if(b.isConnected!==false)return b.getAttribute("${HOLD_TAP_ATTRIBUTE}")===key?b:null;var all=d.querySelectorAll('[${HOLD_TAP_ATTRIBUTE}="'+key+'"]'),k;for(k=0;k<all.length;k++){if(all[k].getClientRects&&all[k].getClientRects().length)return all[k]}return null}
function neverHeld(b){if(b.type==="submit")return true;if(!b.closest)return false;if(b.closest("${NEVER_HELD}"))return true;return !!b.closest("${PAGE_ACTIONS}")&&!(b.type==="button"&&b.hasAttribute("${HOLD_TAP_ATTRIBUTE}"))}
function letLinkGo(){if(!held)return;clearInterval(held.timer);held=null;d.documentElement.removeAttribute("${NAV_PENDING_ATTRIBUTE}");var on=d.querySelectorAll("[${NAV_TARGET_ATTRIBUTE}]");for(var k=0;k<on.length;k++)on[k].removeAttribute("${NAV_TARGET_ATTRIBUTE}")}
var tapTimer=null,tapApproves=false,given=null,samePress=false;
function dropTap(){if(tapTimer!==null){clearInterval(tapTimer);tapTimer=null}}
d.addEventListener("visibilitychange",function(){if(tapApproves&&d.visibilityState==="hidden")dropTap()},true);
function sameTap(e){if(!given||!e.isTrusted)return;var near=e.timeStamp-given.at<${SAME_TAP_MS}&&Math.abs(e.clientX-given.x)<${SAME_TAP_PX}&&Math.abs(e.clientY-given.y)<${SAME_TAP_PX};if(e.type==="pointerdown")samePress=near;else{near=near||samePress;samePress=false}if(!near)return;e.preventDefault();e.stopImmediatePropagation()}
if(window.addEventListener){window.addEventListener("pointerdown",sameTap,true);window.addEventListener("click",sameTap,true);window.addEventListener("pagehide",dropTap);window.${FIRST_ON_BACK}=null;window.addEventListener("popstate",function(e){var f=window.${FIRST_ON_BACK};if(f)f(e)})}
function holdTap(b,e){dropTap();var key=b.getAttribute("${HOLD_TAP_ATTRIBUTE}"),approves=tapApproves=key.indexOf("approve:")===0,started=Date.now(),at=location.href;tapTimer=setInterval(function(){try{var late=Date.now()-started>${PRE_HYDRATION_WAIT_MS};if(location.href!==at||(late&&approves)){dropTap();return}var el=sameButton(b,key);if(el&&el.hasAttribute("${LIVE_ATTRIBUTE}")){dropTap();if(neverHeld(el))return;given={x:e.clientX,y:e.clientY,at:performance.now()};el.click();return}if(late)dropTap()}catch(err){dropTap()}},${HELD_TAP_POLL_MS})}
function hold(a,kind,move,href,steps){if(held)return;var started=Date.now();var timer=setInterval(function(){try{var link=sameLink(a,kind,href);if(link&&link.hasAttribute("${LIVE_ATTRIBUTE}")){clearInterval(timer);held=null;link.click();return}if(Date.now()-started>=${PRE_HYDRATION_WAIT_MS}){clearInterval(timer);held=null;perform(move,href,steps)}}catch(err){clearInterval(timer);held=null;perform(move,href,steps)}},${HELD_TAP_POLL_MS});held={timer:timer,href:href}}
var replaysPress=${replaysPress.toString()};
function linkKind(a){if(!a||!a.getAttribute)return null;var slot=a.getAttribute("data-slot");if(slot==="page-back")return "back";if(slot==="${HEADER_BELL_SLOT}")return "bell";if(a.hasAttribute("${VIEW_LINK_ATTRIBUTE}"))return "view";if(a.hasAttribute("${TAB_ATTRIBUTE}")&&a.closest&&a.closest("[${TAB_HOME_ATTRIBUTE}]"))return "tab";return null}
function linkIn(el){return el&&el.closest?el.closest("a[href]"):null}
function pressEnd(e,a){if(!a)return null;return{button:e.button,modified:!!(e.metaKey||e.ctrlKey||e.shiftKey||e.altKey),kind:linkKind(a),href:a.href,excluded:!!((a.target&&a.target!=="_self")||a.hasAttribute("download")||(a.closest&&a.closest("${NEVER_HELD}")))}}
var press=null,replay=null;
d.addEventListener("pointerdown",function(e){try{press=null;replay=null;if(e.isPrimary===false)return;var a=linkIn(e.target),end=pressEnd(e,a);if(end&&end.kind)press={link:a,end:end}}catch(err){press=null}},true);
d.addEventListener("pointercancel",function(){press=null},true);
d.addEventListener("pointerup",function(e){try{var p=press;press=null;if(!p||e.isPrimary===false)return;var t=linkIn(d.elementFromPoint?d.elementFromPoint(e.clientX,e.clientY):e.target);if(!t||t===p.link)return;if(!replaysPress(p.end,pressEnd(e,t),p.link.isConnected!==false))return;replay=t;setTimeout(function(){if(replay!==t)return;replay=null;if(t.isConnected!==false)t.click()},e.pointerType==="mouse"?0:${PRESS_REPLAY_WAIT_MS})}catch(err){replay=null}},true);
d.addEventListener("click",function(e){try{
if(replay){var c=linkIn(e.target);if(c&&(c===replay||(c.href===replay.href&&linkKind(c)===linkKind(replay))))replay=null}
if(e.defaultPrevented||e.button!==0||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;
var b=e.target&&e.target.closest?e.target.closest("[${HOLD_TAP_ATTRIBUTE}]"):null;
if(b&&(neverHeld(b)||e.target.closest("${INTERACTIVE}")!==b))b=null;
if(b){letLinkGo();if(b.hasAttribute("${LIVE_ATTRIBUTE}")){dropTap();return}e.preventDefault();if(e.stopImmediatePropagation)e.stopImmediatePropagation();holdTap(b,e);return}
dropTap();
var a=e.target&&e.target.closest?e.target.closest("a[href]"):null;
if(!a||(a.target&&a.target!=="_self")||a.hasAttribute("download"))return;
var u=new URL(a.href,location.href);if(u.origin!==location.origin)return;
startNav(a,u);
if(a.hasAttribute("${LIVE_ATTRIBUTE}"))return;
var nav=window.navigation,entry=nav&&nav.currentEntry,i=entry?entry.index:undefined,move=null,kind=null,steps=0;
if(a.getAttribute("data-slot")==="page-back"){kind='[data-slot="page-back"]';steps=backSteps(entryPaths(nav,i),u.pathname,(a.getAttribute("${BACK_FROM_ATTRIBUTE}")||"").split(" ").filter(function(p){return p}));move=steps>0?"back":"replace"}
else if(a.hasAttribute("${VIEW_LINK_ATTRIBUTE}")){kind="[${VIEW_LINK_ATTRIBUTE}]";move="replace"}
else if(a.hasAttribute("${TAB_ATTRIBUTE}")){var bar=a.closest("[${TAB_HOME_ATTRIBUTE}]");if(bar){kind="[${TAB_ATTRIBUTE}]";var home=bar.getAttribute("${TAB_HOME_ATTRIBUTE}");var below=nav&&i>0?nav.entries()[i-1]:null;var standalone=window.matchMedia("(display-mode: standalone)").matches||window.navigator.standalone===true;move=tabMove(u.pathname,location.pathname,home,(bar.getAttribute("${TAB_TOP_ATTRIBUTE}")||"").split(" "),standalone,!!(below&&below.url&&new URL(below.url).pathname===home));if(move==="back")steps=1}}
else if(a.getAttribute("data-slot")==="${HEADER_BELL_SLOT}"){kind='[data-slot="${HEADER_BELL_SLOT}"]';move="push"}
if(!kind)return;
e.preventDefault();
hold(a,kind,move||"push",u.href,steps);
}catch(err){}},true)}catch(err){}})();`;
