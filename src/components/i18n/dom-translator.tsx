'use client';

import { useEffect } from 'react';
import { getLocale } from '@/lib/i18n/locale';
import { translateText } from '@/lib/i18n/translate';

/*
 * In Ukrainian, every screen is translated as it renders: text and a few attributes are looked up
 * in the dictionary when React puts them on the page, so components stay written in English.
 * Dates are formatted for uk-UA by switching the default locale of the Date/Intl formatters.
 */

const ATTRS = ['placeholder', 'aria-label', 'title', 'alt'];
const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'CODE', 'PRE', 'NOSCRIPT']);

type Rec = { orig: string; out: string };
const textRecs = new WeakMap<Text, Rec>();
const attrRecs = new WeakMap<Element, Map<string, Rec>>();

let datesPatched = false;
function patchDates() {
  if (datesPatched || typeof window === 'undefined') return;
  datesPatched = true;
  const swap = (loc: Intl.LocalesArgument) => (loc === undefined || loc === 'en-US' || loc === 'en' || loc === 'en-GB' ? 'uk-UA' : loc);
  const D = Date.prototype;
  const ld = D.toLocaleDateString, lt = D.toLocaleTimeString, ls = D.toLocaleString;
  D.toLocaleDateString = function (loc?: Intl.LocalesArgument, o?: Intl.DateTimeFormatOptions) { return ld.call(this, swap(loc), o); };
  D.toLocaleTimeString = function (loc?: Intl.LocalesArgument, o?: Intl.DateTimeFormatOptions) { return lt.call(this, swap(loc), o); };
  D.toLocaleString = function (loc?: Intl.LocalesArgument, o?: Intl.DateTimeFormatOptions) { return ls.call(this, swap(loc), o); };
  const Orig = Intl.DateTimeFormat;
  const Patched = function (this: unknown, loc?: Intl.LocalesArgument, o?: Intl.DateTimeFormatOptions) {
    return new Orig(swap(loc) as string, o);
  } as unknown as typeof Intl.DateTimeFormat;
  Object.assign(Patched, Orig);
  Object.defineProperty(Patched, 'prototype', { value: Orig.prototype });
  Patched.supportedLocalesOf = Orig.supportedLocalesOf;
  Intl.DateTimeFormat = Patched;
}

if (typeof window !== 'undefined' && getLocale() === 'uk') patchDates();

function skip(el: Element | null): boolean {
  for (let e = el; e; e = e.parentElement) {
    if (SKIP_TAGS.has(e.tagName)) return true;
    if (e.getAttribute('translate') === 'no' || e.hasAttribute('data-no-translate')) return true;
    if ((e as HTMLElement).isContentEditable) return true;
  }
  return false;
}
const ctxOf = (el: Element | null) => el?.closest('[data-i18n-ctx]')?.getAttribute('data-i18n-ctx') ?? undefined;

/** Original English of a text node: what React last wrote there. */
function origOf(t: Text): string {
  const r = textRecs.get(t);
  return r && t.data === r.out ? r.orig : t.data;
}

function doElementText(el: Element) {
  if (skip(el)) return;
  const nodes = Array.from(el.childNodes);
  const texts = nodes.filter((n): n is Text => n.nodeType === 3);
  if (texts.length === 0) return;
  const ctx = ctxOf(el);
  // React splits "{n} Foods" into several text nodes; translate them as one phrase first.
  if (texts.length >= 2 && texts.length === nodes.length) {
    const whole = texts.map(origOf).join('');
    const out = translateText(whole, ctx);
    if (out !== null) {
      texts.forEach((t, i) => {
        const o = origOf(t);
        const v = i === 0 ? out : '';
        if (t.data !== v) t.data = v;
        textRecs.set(t, { orig: o, out: v });
      });
      return;
    }
  }
  for (const t of texts) {
    const o = origOf(t);
    const out = translateText(o, ctx);
    const v = out ?? o;
    if (t.data !== v) t.data = v;
    textRecs.set(t, { orig: o, out: v });
  }
}

function doAttrs(el: Element) {
  if (skip(el)) return;
  for (const a of ATTRS) {
    const cur = el.getAttribute(a);
    if (cur === null) continue;
    let map = attrRecs.get(el);
    const r = map?.get(a);
    const orig = r && cur === r.out ? r.orig : cur;
    const out = translateText(orig, ctxOf(el)) ?? orig;
    if (cur !== out) el.setAttribute(a, out);
    if (!map) { map = new Map(); attrRecs.set(el, map); }
    map.set(a, { orig, out });
  }
}

function walk(root: Node) {
  if (root.nodeType === 3) { if (root.parentElement) doElementText(root.parentElement); return; }
  if (root.nodeType !== 1) return;
  const el = root as Element;
  doAttrs(el);
  doElementText(el);
  const all = el.querySelectorAll('*');
  for (let i = 0; i < all.length; i++) { doAttrs(all[i]); doElementText(all[i]); }
}

function translateTitle() {
  const t = translateText(document.title);
  if (t) document.title = t;
}

export function DomTranslator() {
  useEffect(() => {
    if (getLocale() !== 'uk') return;
    patchDates();
    document.documentElement.lang = 'uk';
    walk(document.body);
    translateTitle();
    const obs = new MutationObserver((muts) => {
      const els = new Set<Element>();
      for (const m of muts) {
        if (m.type === 'characterData') { if (m.target.parentElement) els.add(m.target.parentElement); }
        else if (m.type === 'attributes') { doAttrs(m.target as Element); }
        else {
          if (m.target.nodeType === 1) els.add(m.target as Element);
          m.addedNodes.forEach((n) => { if (n.nodeType === 1) walk(n); });
        }
      }
      els.forEach(doElementText);
    });
    obs.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
    const head = document.querySelector('title');
    const tobs = head ? new MutationObserver(translateTitle) : null;
    if (head && tobs) tobs.observe(head, { childList: true, characterData: true, subtree: true });
    return () => { obs.disconnect(); tobs?.disconnect(); };
  }, []);
  return null;
}
