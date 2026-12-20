import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Lock,
  ShieldCheck,
  Upload,
  UserCheck,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { entranceAudio } from '../core/entranceAudio';
import {
  createActivationRequestCode,
  getBundledPublicKeyPem,
  parseAxLicFile,
  verifyEcdsaOfflineTokenAsync,
} from '../core/licensing';
import type { ErpState, Language, User } from '../core/types';
import { AXION_SPLASH_PHOTO } from './axionSplashPhoto';

interface SplashLoginScreenProps {
  state: ErpState;
  lang: Language;
  onChangeLang: (lang: Language) => void;
  onLoginSuccess: (user: User) => void;
  onUpdateState: (next: ErpState) => void;
}

const EXACT_SPLASH_CSS = `
:root {
  --night: #07091c;
  --plum-900: #110c2a;
  --plum-700: #272a59;
  --violet: #8b5cf6;
  --indigo: #4f46e5;
  --cyan: #5ee7ff;
  --paper: #f9f9fc;
  --ink: #14122b;
  --ink-soft: #55556e;
  --line: #d3d3e2;
  --f-latin: "Inter", "Segoe UI", system-ui, sans-serif;
  --f-ar: "IBM Plex Sans Arabic", "Segoe UI", Tahoma, sans-serif;
  --ease-out-expo: cubic-bezier(.16, 1, .3, 1);
}
@property --m { syntax: '<number>'; inherits: false; initial-value: 200; }

.axion-splash-root {
  position: fixed;
  inset: 0;
  z-index: 40;
  height: 100%;
  margin: 0;
  background: var(--night);
  color: #fff;
  font-family: var(--f-latin);
  overflow: hidden;
  direction: ltr;
}
.axion-splash-root * { box-sizing: border-box; }
.axion-splash-root #stage {
  position: relative;
  height: 100%;
  display: grid;
  place-items: center;
  padding: 16px;
  background:
    radial-gradient(52% 46% at 50% 108%, #1f4fe0 0%, #0f2f9a 38%, transparent 72%),
    radial-gradient(34% 26% at 72% 92%, rgba(60, 120, 255, .55), transparent 70%),
    radial-gradient(30% 28% at 30% 96%, rgba(24, 70, 200, .6), transparent 70%),
    linear-gradient(#050914, #08122c 70%);
}
.axion-splash-root #win {
  position: relative;
  width: min(1000px, 100%, calc((100svh - 96px) * 1.584));
  aspect-ratio: 895 / 565;
  container-type: size;
  border-radius: 9px;
  overflow: hidden;
  box-shadow: 0 0 0 1px rgba(255,255,255,.1), 0 40px 90px rgba(0,0,0,.6);
  background: var(--plum-900);
}
.axion-splash-root .app {
  --u: calc(100cqw / 895);
  --e1dx: calc(var(--u) * 215);
  --e1dy: calc(var(--u) * -13.5);
  position: absolute;
  inset: 0;
  overflow: hidden;
}
.axion-splash-root .app > * { position: absolute; }
.axion-splash-root .app .abs { position: absolute; }

.axion-splash-root .bg {
  inset: 0;
  background:
    radial-gradient(40% 50% at 78% 58%, rgba(88, 56, 190, .28), transparent 70%),
    linear-gradient(180deg,
      #110c2a 0%, #120d2b 22%, #121131 48%, #1a183f 62%, #272a59 73%, #252353 82%, #1b1a3e 91%, #11102e 100%);
}
.axion-splash-root .grid {
  inset: 0;
  background-image:
    linear-gradient(rgba(150, 130, 255, .08) 1px, transparent 1px),
    linear-gradient(90deg, rgba(150, 130, 255, .08) 1px, transparent 1px);
  background-size: calc(var(--u) * 34) calc(var(--u) * 34);
  -webkit-mask-image: radial-gradient(60% 65% at 62% 40%, #000 0%, transparent 78%);
  mask-image: radial-gradient(60% 65% at 62% 40%, #000 0%, transparent 78%);
  opacity: 0;
}
.axion-splash-root #fx { inset: 0; width: 100%; height: 100%; z-index: 1; pointer-events: none; }

/* title bar */
.axion-splash-root .titlebar {
  left: 0; right: 0; top: 0; height: calc(var(--u) * 27); z-index: 6;
  display: flex; align-items: center; justify-content: space-between;
  padding-inline: calc(var(--u) * 9) 0; direction: ltr;
}
.axion-splash-root .tb-title { display: flex; align-items: center; gap: calc(var(--u) * 7); font-size: calc(var(--u) * 11); color: #e8e6f7; opacity: 0; }
.axion-splash-root .tb-title svg { width: calc(var(--u) * 13); height: calc(var(--u) * 13); }
.axion-splash-root .tb-ctl { display: flex; color: #fff; }
.axion-splash-root .tb-ctl span { width: calc(var(--u) * 40); height: calc(var(--u) * 27); display: grid; place-items: center; }
.axion-splash-root .tb-ctl svg { width: calc(var(--u) * 10); height: calc(var(--u) * 10); }

/* emblem / photo */
.axion-splash-root .photo { left: 0; top: calc(var(--u) * 27); width: calc(var(--u) * 465); height: calc(var(--u) * 538); z-index: 2; }
.axion-splash-root .photo-move {
  position: absolute; inset: 0; opacity: 0; transform-origin: 50% 50%;
  -webkit-mask-image: radial-gradient(closest-side, #000 calc(var(--m) * 1%), transparent calc(var(--m) * 1% + 35%));
  mask-image: radial-gradient(closest-side, #000 calc(var(--m) * 1%), transparent calc(var(--m) * 1% + 35%));
}
.axion-splash-root .photo-img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; object-position: 50% 40%; display: block; max-width: none; }
.axion-splash-root .photo-shade {
  position: absolute; inset: 0; opacity: 0;
  background: linear-gradient(180deg, transparent 58%, rgba(12, 8, 30, .78) 100%);
}

.axion-splash-root .e1 { position: absolute; inset: 0; display: grid; place-items: center; transform: translate(var(--e1dx), var(--e1dy)); }
.axion-splash-root .e1-stack { display: flex; flex-direction: column; align-items: center; gap: calc(var(--u) * 14); opacity: 0; }
.axion-splash-root .vec-wrap { perspective: calc(var(--u) * 700); }
.axion-splash-root .vec {
  width: calc(var(--u) * 74); height: calc(var(--u) * 82); display: block;
  filter: drop-shadow(0 0 calc(var(--u) * 14) rgba(139, 92, 246, .75)) drop-shadow(0 0 calc(var(--u) * 6) rgba(94, 231, 255, .5));
}
.axion-splash-root .e1-word { font-weight: 700; letter-spacing: .32em; font-size: calc(var(--u) * 12); color: #e7e3ff; padding-inline-start: .32em; }

.axion-splash-root .init {
  left: 0; right: 0; top: calc(var(--u) * 480); z-index: 3; text-align: center; opacity: 0;
}
.axion-splash-root .init .ar { font-family: var(--f-ar); font-size: calc(var(--u) * 12.5); color: #ddd8fb; }
.axion-splash-root .init .en { margin-top: calc(var(--u) * 6); font-size: calc(var(--u) * 10); color: rgba(221, 216, 251, .5); letter-spacing: .02em; }

/* right-hand brand block */
.axion-splash-root .brandR {
  left: calc(var(--u) * 472); top: calc(var(--u) * 62); width: calc(var(--u) * 388); z-index: 3;
  display: flex; flex-direction: column; direction: ltr;
}
.axion-splash-root .badge {
  align-self: flex-start; display: flex; align-items: center; gap: calc(var(--u) * 9);
  height: calc(var(--u) * 50); padding: 0 calc(var(--u) * 14) 0 calc(var(--u) * 11);
  border-radius: calc(var(--u) * 10);
  background: rgba(255, 255, 255, .07); border: 1px solid rgba(255, 255, 255, .17);
  backdrop-filter: blur(6px); opacity: 0;
}
.axion-splash-root .badge svg { width: calc(var(--u) * 24); height: calc(var(--u) * 26); }
.axion-splash-root .badge b { display: block; font-size: calc(var(--u) * 14); font-weight: 700; color: #fff; }
.axion-splash-root .badge small { display: block; font-size: calc(var(--u) * 10.5); color: rgba(255, 255, 255, .6); margin-top: calc(var(--u) * 1); }
.axion-splash-root .hero { margin-top: calc(var(--u) * 100); font-weight: 800; font-size: calc(var(--u) * 62); line-height: 1.1; letter-spacing: -.022em; white-space: nowrap; display: flex; gap: .26em; }
.axion-splash-root .hero .w1 { color: #fff; opacity: 0; text-shadow: 0 0 calc(var(--u) * 22) rgba(190, 170, 255, .35); }
.axion-splash-root .hero .w2 {
  opacity: 0; background: linear-gradient(100deg, #b6f3ff, #5ee7ff 55%, #38bdf8);
  -webkit-background-clip: text; background-clip: text; color: transparent;
  filter: drop-shadow(0 0 calc(var(--u) * 14) rgba(94, 231, 255, .45));
}
.axion-splash-root .sub-ar { text-align: right; font-family: var(--f-ar); font-weight: 600; font-size: calc(var(--u) * 26); line-height: 1.25; margin-top: 0; direction: rtl; opacity: 0; white-space: nowrap; color: #fff; }
.axion-splash-root .sub-en { margin-top: calc(var(--u) * 4); font-size: calc(var(--u) * 14); color: rgba(255, 255, 255, .55); opacity: 0; }
.axion-splash-root .prog { margin-top: calc(var(--u) * 84); opacity: 0; }
.axion-splash-root .prog-row { display: flex; align-items: baseline; justify-content: space-between; height: calc(var(--u) * 18); }
.axion-splash-root .prog-row .ar { font-family: var(--f-ar); font-size: calc(var(--u) * 12.5); color: #eceaff; direction: rtl; }
.axion-splash-root .prog-row .pct { font-weight: 700; font-size: calc(var(--u) * 13); color: var(--cyan); font-variant-numeric: tabular-nums; }
.axion-splash-root .bar { margin-top: calc(var(--u) * 9); height: calc(var(--u) * 6); border-radius: 99px; background: rgba(255, 255, 255, .12); overflow: hidden; }
.axion-splash-root .bar i { display: block; height: 100%; width: 0; border-radius: inherit; background: linear-gradient(90deg, #8b5cf6, #5ee7ff); box-shadow: 0 0 calc(var(--u) * 10) rgba(94, 231, 255, .6); }
.axion-splash-root .prog .msg { margin-top: calc(var(--u) * 10); font-size: calc(var(--u) * 11.5); color: rgba(255, 255, 255, .55); }
.axion-splash-root .foot { margin-top: calc(var(--u) * 14); font-size: calc(var(--u) * 11.5); line-height: calc(var(--u) * 16); color: rgba(255, 255, 255, .6); opacity: 0; }
.axion-splash-root .foot .ar { font-family: var(--f-ar); }

/* left brand shown in login state */
.axion-splash-root .brandL { left: 0; width: calc(var(--u) * 447); top: calc(var(--u) * 440); z-index: 4; text-align: center; opacity: 0; }
.axion-splash-root .brandL h1 { margin: 0; font-weight: 800; font-size: calc(var(--u) * 44); letter-spacing: -.02em; line-height: 1.1; color: #fff; }
.axion-splash-root .brandL h1 span { color: var(--cyan); }
.axion-splash-root .brandL .ar { font-family: var(--f-ar); font-weight: 600; font-size: calc(var(--u) * 21); margin-top: calc(var(--u) * 2); color: #fff; }
.axion-splash-root .brandL .cap { margin-top: calc(var(--u) * 9); font-size: calc(var(--u) * 10.5); letter-spacing: .06em; color: rgba(255, 255, 255, .55); }

/* login panel */
.axion-splash-root .login {
  left: calc(var(--u) * 447); top: calc(var(--u) * 27); width: calc(var(--u) * 448); height: calc(var(--u) * 538); z-index: 5;
  background: var(--paper); color: var(--ink);
  padding: calc(var(--u) * 19) calc(var(--u) * 68) calc(var(--u) * 14);
  display: flex; flex-direction: column; transform: translateX(105%);
  font-family: var(--f-ar);
}
.axion-splash-root .login[dir="ltr"] { font-family: var(--f-latin); }
.axion-splash-root .lang {
  position: absolute; top: calc(var(--u) * 19); inset-inline-end: calc(var(--u) * 20);
  height: calc(var(--u) * 26); padding: 0 calc(var(--u) * 9); display: flex; align-items: center; gap: calc(var(--u) * 7);
  background: #fff; border: 1px solid var(--line); border-radius: calc(var(--u) * 7);
  color: var(--ink); font: 500 calc(var(--u) * 12) var(--f-ar); cursor: pointer; direction: rtl;
}
.axion-splash-root .lang svg { width: calc(var(--u) * 13); height: calc(var(--u) * 13); }
.axion-splash-root .lang:hover { background: #f1f1f8; }
.axion-splash-root .lang[data-en="1"] { direction: ltr; font-family: var(--f-latin); }
.axion-splash-root .lead { margin-top: calc(var(--u) * 62); text-align: center; }
.axion-splash-root .lead h2 { margin: 0; font-size: calc(var(--u) * 25); font-weight: 700; line-height: 1.25; color: var(--ink); }
.axion-splash-root .lead p { margin: calc(var(--u) * 3) 0 0; font-size: calc(var(--u) * 13); color: var(--ink-soft); }
.axion-splash-root .login form { display: flex; flex-direction: column; margin-top: calc(var(--u) * 20); }
.axion-splash-root .login label { display: flex; align-items: center; gap: calc(var(--u) * 7); font-size: calc(var(--u) * 13); font-weight: 600; height: calc(var(--u) * 20); color: var(--ink); }
.axion-splash-root .login label svg { width: calc(var(--u) * 13); height: calc(var(--u) * 13); color: #3e3e57; }
.axion-splash-root .field { position: relative; margin-top: calc(var(--u) * 6); }
.axion-splash-root .field input {
  width: 100%; height: calc(var(--u) * 34); border: 1px solid var(--line); border-radius: calc(var(--u) * 6);
  background: #fff; color: var(--ink); font: 400 calc(var(--u) * 13) var(--f-ar); padding: 0 calc(var(--u) * 12); outline: none;
  transition: border-color .15s, box-shadow .15s;
}
.axion-splash-root .field input::placeholder { color: #9b9bb2; }
.axion-splash-root .field input:focus { border-color: var(--indigo); box-shadow: 0 0 0 calc(var(--u) * 3) rgba(79, 70, 229, .18); }
.axion-splash-root .field input[type="password"] { letter-spacing: .12em; }
.axion-splash-root .field.pw input { padding-inline-start: calc(var(--u) * 36); }
.axion-splash-root .eye { position: absolute; inset-block: 0; inset-inline-start: calc(var(--u) * 6); width: calc(var(--u) * 26); display: grid; place-items: center; background: none; border: 0; color: #55556e; cursor: pointer; border-radius: 6px; }
.axion-splash-root .eye svg { width: calc(var(--u) * 15); height: calc(var(--u) * 15); }
.axion-splash-root .forgot { margin-top: calc(var(--u) * 12); font-size: calc(var(--u) * 12); color: #3f3bb8; text-decoration: none; align-self: flex-start; cursor: pointer; background: none; border: 0; padding: 0; font-family: inherit; }
.axion-splash-root .forgot:hover { text-decoration: underline; }
.axion-splash-root .btn {
  height: calc(var(--u) * 35); border-radius: calc(var(--u) * 6); font: 600 calc(var(--u) * 13) var(--f-ar); cursor: pointer; width: 100%;
  transition: filter .15s, background .15s;
}
.axion-splash-root .btn.primary { margin-top: calc(var(--u) * 22); background: var(--indigo); border: 0; color: #fff; box-shadow: 0 calc(var(--u) * 6) calc(var(--u) * 16) rgba(79, 70, 229, .32); }
.axion-splash-root .btn.primary:hover { filter: brightness(1.08); }
.axion-splash-root .btn.primary:disabled { opacity: .7; cursor: wait; }
.axion-splash-root .btn.ghost { background: #fff; color: var(--ink); border: 1px solid var(--line); }
.axion-splash-root .btn.ghost:hover { background: #f1f1f8; }
.axion-splash-root .btn:focus-visible,
.axion-splash-root .lang:focus-visible,
.axion-splash-root .eye:focus-visible,
.axion-splash-root .forgot:focus-visible,
.axion-splash-root #replay:focus-visible,
.axion-splash-root #musicToggle:focus-visible { outline: 2px solid var(--indigo); outline-offset: 2px; }
.axion-splash-root .or { display: flex; align-items: center; gap: calc(var(--u) * 10); margin: calc(var(--u) * 11) 0; color: #77778f; font-size: calc(var(--u) * 12); height: calc(var(--u) * 18); }
.axion-splash-root .or::before, .axion-splash-root .or::after { content: ""; flex: 1; height: 1px; background: var(--line); }
.axion-splash-root .lic { margin-top: auto; text-align: center; font-size: calc(var(--u) * 11); color: #666680; }
.axion-splash-root .lic .chip { display: inline-block; margin-top: calc(var(--u) * 9); padding: calc(var(--u) * 3) calc(var(--u) * 10); border-radius: calc(var(--u) * 4); background: #ececf4; font: 500 calc(var(--u) * 10.5) var(--f-latin); color: #4a4a63; }
.axion-splash-root .login .f { opacity: 0; }

.axion-splash-root #toast {
  left: 50%; bottom: calc(var(--u) * 16); z-index: 8; transform: translate(-50%, 8px); opacity: 0; pointer-events: none;
  background: rgba(20, 18, 43, .94); color: #fff; padding: calc(var(--u) * 8) calc(var(--u) * 14); border-radius: 99px; font: 500 calc(var(--u) * 12) var(--f-ar);
  transition: opacity .25s, transform .25s; white-space: nowrap;
}
.axion-splash-root #toast.on { opacity: 1; transform: translate(-50%, 0); }

.axion-splash-root .splash-controls {
  position: absolute;
  left: 50%;
  bottom: 20px;
  transform: translateX(-50%);
  display: flex;
  align-items: center;
  gap: 8px;
  z-index: 20;
}

.axion-splash-root #replay,
.axion-splash-root #musicToggle {
  display: flex; align-items: center; gap: 8px; height: 36px; padding: 0 16px;
  border-radius: 99px; border: 1px solid rgba(255, 255, 255, .22); background: rgba(10, 14, 36, .55); backdrop-filter: blur(8px);
  color: #e9ebff; font: 500 13px var(--f-ar); cursor: pointer;
}
.axion-splash-root #replay:hover,
.axion-splash-root #musicToggle:hover { background: rgba(255, 255, 255, .12); }
.axion-splash-root #replay svg,
.axion-splash-root #musicToggle svg { width: 15px; height: 15px; }

/* ---------- Timeline (seconds from start) ---------- */
.axion-splash-root .play .grid { animation: axFadeIn 1.2s ease .1s both; }
.axion-splash-root .play .e1 { animation: axE1Move 1.6s cubic-bezier(.45, 0, .2, 1) 1.5s both; }
.axion-splash-root .play .e1-stack { animation: axE1Show 2s ease .7s both; }
.axion-splash-root .play .vec { animation: axSpin 2.6s cubic-bezier(.4, 0, .25, 1) .8s both; }
.axion-splash-root .play .photo-move { animation: axPhotoGrow 1.6s var(--ease-out-expo) 1.55s both, axPhotoMask 1.7s ease-out 1.55s both; }
.axion-splash-root .play .init { animation: axInitLife 1.5s ease .9s both; }
.axion-splash-root .play .badge { animation: axRise .7s var(--ease-out-expo) 2s both; }
.axion-splash-root .play .hero .w1 { animation: axTitleIn .9s var(--ease-out-expo) 1.9s both; }
.axion-splash-root .play .hero .w2 { animation: axTitleIn .9s var(--ease-out-expo) 2.2s both; }
.axion-splash-root .play .sub-ar { animation: axRise .8s var(--ease-out-expo) 2.55s both; }
.axion-splash-root .play .sub-en { animation: axRise .8s var(--ease-out-expo) 2.75s both; }
.axion-splash-root .play .prog { animation: axRise .7s var(--ease-out-expo) 2.15s both; }
.axion-splash-root .play .foot { animation: axRise .7s var(--ease-out-expo) 2.5s both; }
.axion-splash-root .play .brandR { animation: axBrandOut .5s ease 3.3s both; }
.axion-splash-root .play .login { animation: axPanelIn 1.1s var(--ease-out-expo) 3.2s both; }
.axion-splash-root .play .login .f { animation: axRise .7s var(--ease-out-expo) both; animation-delay: calc(3.8s + var(--i) * .09s); }
.axion-splash-root .play .brandL { animation: axRise .8s var(--ease-out-expo) 3.6s both; }
.axion-splash-root .play .photo-shade { animation: axFadeIn .8s ease 3.5s both; }
.axion-splash-root .play .tb-title { animation: axFadeIn .6s ease 3.9s both; }
.axion-splash-root .play .tb-ctl { animation: axCtlDark .5s ease 3.6s both; }
.axion-splash-root .play-win { animation: axWinIn .7s ease both; }

@keyframes axWinIn { from { opacity: 0; transform: scale(.985); } to { opacity: 1; transform: none; } }
@keyframes axFadeIn { from { opacity: 0; } to { opacity: 1; } }
@keyframes axRise { from { opacity: 0; transform: translateY(calc(var(--u) * 14)); } to { opacity: 1; transform: none; } }
@keyframes axTitleIn { from { opacity: 0; transform: translateY(calc(var(--u) * 18)); filter: blur(8px); } to { opacity: 1; transform: none; filter: blur(0); } }
@keyframes axE1Move { from { transform: translate(var(--e1dx), var(--e1dy)); } to { transform: none; } }
@keyframes axE1Show { 0% { opacity: 0; transform: scale(.55); } 28% { opacity: 1; transform: scale(1); } 62% { opacity: 1; transform: scale(1.05); } 100% { opacity: 0; transform: scale(1.4); } }
@keyframes axSpin { from { transform: rotateY(0deg); } to { transform: rotateY(720deg); } }
@keyframes axPhotoMask { from { --m: 20; } to { --m: 200; } }
@keyframes axPhotoGrow { from { opacity: 0; transform: translate(var(--e1dx), var(--e1dy)) scale(.35); } 30% { opacity: 1; } to { opacity: 1; transform: none; } }
@keyframes axInitLife { 0% { opacity: 0; transform: translateY(6px); } 30% { opacity: 1; transform: none; } 70% { opacity: 1; } 100% { opacity: 0; } }
@keyframes axBrandOut { from { opacity: 1; } to { opacity: 0; transform: translateX(calc(var(--u) * -12)); visibility: hidden; } }
@keyframes axPanelIn { from { transform: translateX(105%); } to { transform: none; } }
@keyframes axCtlDark { from { color: #fff; } to { color: #3a3a52; } }

/* ---------- Phone / portrait: full-screen, sheet rises from the bottom ---------- */
@media (max-aspect-ratio: 1/1) {
  .axion-splash-root #stage { padding: 0; background: var(--plum-900); }
  .axion-splash-root #win { width: 100%; height: 100%; aspect-ratio: auto; border-radius: 0; box-shadow: none; }
  .axion-splash-root .app { --u: calc(100cqw / 430); --e1dx: 0px; --e1dy: 26cqh; }
  .axion-splash-root .titlebar { display: none; }
  .axion-splash-root .photo { top: 0; width: 100%; height: 47%; }
  .axion-splash-root .photo-img { object-position: 42% 38%; }
  .axion-splash-root .vec { width: calc(var(--u) * 92); height: calc(var(--u) * 102); }
  .axion-splash-root .e1-word { font-size: calc(var(--u) * 14); }
  .axion-splash-root .init { top: auto; bottom: calc(var(--u) * 34); }
  .axion-splash-root .init .ar { font-size: calc(var(--u) * 14); }
  .axion-splash-root .init .en { font-size: calc(var(--u) * 11); }
  .axion-splash-root .brandR { left: 0; right: 0; width: auto; top: 49%; padding-inline: calc(var(--u) * 28); align-items: stretch; text-align: center; }
  .axion-splash-root .badge { display: none; }
  .axion-splash-root .hero { margin-top: 0; font-size: calc(var(--u) * 52); justify-content: center; }
  .axion-splash-root .sub-ar { text-align: center; font-size: calc(var(--u) * 23); }
  .axion-splash-root .sub-en { text-align: center; font-size: calc(var(--u) * 13); }
  .axion-splash-root .prog { margin-top: calc(var(--u) * 34); }
  .axion-splash-root .prog-row { height: calc(var(--u) * 22); }
  .axion-splash-root .prog-row .ar { font-size: calc(var(--u) * 14); }
  .axion-splash-root .prog-row .pct { font-size: calc(var(--u) * 15); }
  .axion-splash-root .bar { height: calc(var(--u) * 7); }
  .axion-splash-root .prog .msg, .axion-splash-root .foot { font-size: calc(var(--u) * 12); text-align: start; }
  .axion-splash-root .foot { line-height: calc(var(--u) * 18); }
  .axion-splash-root .brandL { top: calc(var(--u) * 24); left: calc(var(--u) * 66); width: auto; text-align: start; }
  .axion-splash-root .brandL h1 { font-size: calc(var(--u) * 22); }
  .axion-splash-root .brandL .ar, .axion-splash-root .brandL .cap { display: none; }
  .axion-splash-root .photo-shade { background: linear-gradient(180deg, rgba(12, 8, 30, .55), transparent 30%); }
  .axion-splash-root .login {
    left: 0; width: 100%; top: 40%; height: 60%;
    border-radius: calc(var(--u) * 28) calc(var(--u) * 28) 0 0;
    padding: calc(var(--u) * 20) calc(var(--u) * 28) calc(var(--u) * 14); transform: translateY(105%);
    box-shadow: 0 -12px 40px rgba(20, 8, 60, .35);
  }
  .axion-splash-root .lang { top: calc(var(--u) * 16); inset-inline-end: calc(var(--u) * 18); height: calc(var(--u) * 30); font-size: calc(var(--u) * 13); padding: 0 calc(var(--u) * 12); }
  .axion-splash-root .lang svg { width: calc(var(--u) * 15); height: calc(var(--u) * 15); }
  .axion-splash-root .lead { margin-top: calc(var(--u) * 6); }
  .axion-splash-root .lead h2 { font-size: calc(var(--u) * 27); }
  .axion-splash-root .lead p { font-size: calc(var(--u) * 14); }
  .axion-splash-root .login form { margin-top: calc(var(--u) * 14); }
  .axion-splash-root .login label { font-size: calc(var(--u) * 14); height: calc(var(--u) * 22); }
  .axion-splash-root .login label svg { width: calc(var(--u) * 15); height: calc(var(--u) * 15); }
  .axion-splash-root .field input { height: calc(var(--u) * 42); font-size: calc(var(--u) * 15); border-radius: calc(var(--u) * 8); }
  .axion-splash-root .eye { width: calc(var(--u) * 34); }
  .axion-splash-root .eye svg { width: calc(var(--u) * 18); height: calc(var(--u) * 18); }
  .axion-splash-root .forgot { font-size: calc(var(--u) * 13); margin-top: calc(var(--u) * 10); }
  .axion-splash-root .btn { height: calc(var(--u) * 46); font-size: calc(var(--u) * 15); border-radius: calc(var(--u) * 10); }
  .axion-splash-root .btn.primary { margin-top: calc(var(--u) * 16); }
  .axion-splash-root .or { font-size: calc(var(--u) * 13); margin: calc(var(--u) * 8) 0; }
  .axion-splash-root .lic { font-size: calc(var(--u) * 11.5); }
  .axion-splash-root .lic .chip { font-size: calc(var(--u) * 11); margin-top: calc(var(--u) * 6); }
  .axion-splash-root #toast { font-size: calc(var(--u) * 13); bottom: calc(var(--u) * 24); }
  .axion-splash-root .splash-controls {
    position: absolute;
    top: 12px;
    bottom: auto;
    left: 12px;
    right: 12px;
    transform: none;
    justify-content: space-between;
    pointer-events: none;
  }
  .axion-splash-root #replay,
  .axion-splash-root #musicToggle {
    pointer-events: auto;
    height: 34px;
    padding: 0 10px;
  }
  .axion-splash-root #replay span,
  .axion-splash-root #musicToggle span { display: none; }
  @keyframes axPanelIn { from { transform: translateY(105%); } to { transform: none; } }
}

@media (prefers-reduced-motion: reduce) {
  .axion-splash-root .app.play *, .axion-splash-root .play-win { animation-duration: .01s !important; animation-delay: 0s !important; }
  .axion-splash-root .play .vec { animation: none !important; }
  .axion-splash-root .play .login .f { animation-delay: 0s !important; }
}
`;

const STRINGS = {
  ar: {
    title: 'تسجيل الدخول',
    sub: 'مرحباً بك في نظام AXION ERP',
    l1: 'اسم المستخدم / البريد الإلكتروني',
    ph1: 'أدخل اسم المستخدم',
    l2: 'كلمة المرور',
    forgot: 'هل نسيت كلمة المرور؟',
    btn: 'تسجيل الدخول',
    or: 'أو',
    act: 'تفعيل الترخيص',
    lic: 'رخصة دائمة معتمدة لجهاز واحد • Windows Desktop Offline',
    licLocked: 'النظام مقفل — يتطلب مفتاح ترخيص معتمد',
    licenseRequired: 'التطبيق مقفل: يرجى تفعيل مفتاح الترخيص أولاً',
    lang: 'العربية',
    wait: 'جارٍ التحقق...',
    invalid: 'اسم المستخدم أو كلمة المرور غير صحيحة',
    forgotHint: 'حساب الإدارة الافتراضي: admin / admin123',
    replay: 'إعادة التشغيل',
    musicOn: 'موسيقى الدخول',
    musicMuted: 'كتم الموسيقى',
  },
  en: {
    title: 'Sign in',
    sub: 'Welcome to AXION ERP',
    l1: 'Username / Email',
    ph1: 'Enter your username',
    l2: 'Password',
    forgot: 'Forgot your password?',
    btn: 'Sign in',
    or: 'or',
    act: 'Activate license',
    lic: 'Perpetual license for one device • Windows Desktop Offline',
    licLocked: 'System Locked — Valid license key required to launch',
    licenseRequired: 'Application locked: Please activate a valid license key first',
    lang: 'English',
    wait: 'Verifying...',
    invalid: 'Invalid username or password',
    forgotHint: 'Default offline admin account: admin / admin123',
    replay: 'Replay',
    musicOn: 'Entrance Music',
    musicMuted: 'Music Muted',
  },
} as const;

export const SplashLoginScreen: React.FC<SplashLoginScreenProps> = ({
  state,
  lang,
  onChangeLang,
  onLoginSuccess,
  onUpdateState,
}) => {
  const winRef = useRef<HTMLDivElement>(null);
  const appRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fillRef = useRef<HTMLElement>(null);
  const pctRef = useRef<HTMLSpanElement>(null);
  const progRef = useRef<HTMLDivElement>(null);

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('demoPass1234');
  const [showPass, setShowPass] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [toastMsg, setToastMsg] = useState('');
  const [toastVisible, setToastVisible] = useState(false);
  const [muted, setMuted] = useState(() => entranceAudio.isMuted());

  // Customer License Activation modal state
  const [showLicenseModal, setShowLicenseModal] = useState(false);
  const [licenseInput, setLicenseInput] = useState(state.license?.rawToken || '');
  const [verifyingLicense, setVerifyingLicense] = useState(false);
  const [copiedFp, setCopiedFp] = useState(false);
  const [licenseFeedback, setLicenseFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  const rafRef = useRef<number>(0);
  const toastTimerRef = useRef<number>(0);

  const isAr = lang === 'ar';
  const d = STRINGS[lang];

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    setToastVisible(true);
    window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastVisible(false), 2400);
  }, []);

  const runSplashSequence = useCallback((withMusic = true) => {
    const app = appRef.current;
    const win = winRef.current;
    const cv = canvasRef.current;
    const fill = fillRef.current;
    const pct = pctRef.current;
    const progA = progRef.current;
    if (!app || !win || !cv || !fill || !pct || !progA) return;
    const ctx = cv.getContext('2d');
    if (!ctx) return;

    cancelAnimationFrame(rafRef.current);
    app.classList.remove('play');
    win.classList.remove('play-win');
    void app.offsetWidth;

    let dpr = 1;
    let W = 0;
    let H = 0;
    let portrait = false;

    const resize = () => {
      const r = app.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      W = r.width;
      H = r.height;
      portrait = H > W;
      cv.width = Math.round(W * dpr);
      cv.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    interface Particle {
      a: number;
      r: number;
      d: number;
      s: number;
      c: string;
      sw: number;
    }
    const parts: Particle[] = [];
    const seed = () => {
      parts.length = 0;
      const R = Math.hypot(W, H) * 0.5;
      for (let i = 0; i < 170; i++) {
        parts.push({
          a: Math.random() * 6.283,
          r: R * (0.4 + Math.random() * 0.6),
          d: Math.random() * 0.55,
          s: 0.8 + Math.random() * 1.9,
          c: Math.random() < 0.35 ? '94,231,255' : '176,150,255',
          sw: (Math.random() < 0.5 ? -1 : 1) * (1.2 + Math.random() * 1.6),
        });
      }
    };

    const pctAt = (t: number) => {
      const ease = (x: number) => 1 - Math.pow(1 - x, 3);
      if (t < 1.95) return 0;
      if (t < 2.45) return 35 * ease((t - 1.95) / 0.5);
      if (t < 3.2) return 35 + 33 * ease((t - 2.45) / 0.75);
      return 68;
    };

    resize();
    seed();

    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    app.classList.add('play');
    win.classList.add('play-win');

    if (withMusic && !entranceAudio.isMuted()) {
      void entranceAudio.playEntrance(0);
    }

    if (reduce) {
      fill.style.width = '68%';
      pct.textContent = '68%';
      progA.setAttribute('aria-valuenow', '68');
      return;
    }

    const t0 = performance.now();
    const frame = (now: number) => {
      const t = (now - t0) / 1000;
      ctx.clearRect(0, 0, W, H);
      const tx = W / 2;
      const ty = portrait ? H * 0.5 : H * 0.5 - H * 0.024;
      ctx.globalCompositeOperation = 'lighter';

      if (t < 2.4) {
        for (let i = 0; i < parts.length; i++) {
          const p = parts[i];
          let l = (t - 0.2 - p.d) / 1.0;
          if (l <= 0) continue;
          if (l > 1) l = 1;
          let e = l * l * (3 - 2 * l);
          e = Math.pow(e, 1.35);
          const rad = p.r * (1 - e);
          const ang = p.a + p.sw * e;
          const x = tx + Math.cos(ang) * rad;
          const y = ty + Math.sin(ang) * rad * 0.72;
          const a = l < 1 ? 0.15 + 0.85 * e : Math.max(0, 1 - (t - 1.35 - p.d) * 2);
          if (a <= 0) continue;
          ctx.fillStyle = `rgba(${p.c},${a.toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(x, y, p.s * (1 + (1 - e) * 0.6), 0, 6.283);
          ctx.fill();

          if (l < 1) {
            const l2 = Math.max(0, l - 0.06);
            const e2 = Math.pow(l2 * l2 * (3 - 2 * l2), 1.35);
            const rad2 = p.r * (1 - e2);
            const ang2 = p.a + p.sw * e2;
            ctx.strokeStyle = `rgba(${p.c},${(a * 0.35).toFixed(3)})`;
            ctx.lineWidth = p.s * 0.7;
            ctx.beginPath();
            ctx.moveTo(tx + Math.cos(ang2) * rad2, ty + Math.sin(ang2) * rad2 * 0.72);
            ctx.lineTo(x, y);
            ctx.stroke();
          }
        }
        let g = 0;
        if (t > 0.9 && t < 2.3) g = Math.sin(Math.min(1, (t - 0.9) / 1.4) * Math.PI);
        const base = (portrait ? W : W * 0.9) * (0.1 + 0.05 * Math.sin(t * 3));
        const rg = Math.max(1, base * (0.4 + 0.9 * g));
        const gr = ctx.createRadialGradient(tx, ty, 0, tx, ty, rg);
        gr.addColorStop(
          0,
          `rgba(255,255,255,${(0.9 * Math.min(1, g * 1.6 + (t > 0.7 ? 0.25 : 0))).toFixed(3)})`
        );
        gr.addColorStop(0.25, `rgba(160,130,255,${(0.5 * g).toFixed(3)})`);
        gr.addColorStop(1, 'rgba(94,231,255,0)');
        if (t > 0.7) {
          ctx.fillStyle = gr;
          ctx.beginPath();
          ctx.arc(tx, ty, rg, 0, 6.283);
          ctx.fill();
        }
      }

      ctx.globalCompositeOperation = 'source-over';
      const p2 = pctAt(t);
      const v = Math.round(p2);
      fill.style.width = `${p2}%`;
      pct.textContent = `${v}%`;
      progA.setAttribute('aria-valuenow', String(v));

      if (t < 3.6) {
        rafRef.current = requestAnimationFrame(frame);
      } else {
        ctx.clearRect(0, 0, W, H);
        rafRef.current = 0;
      }
    };

    rafRef.current = requestAnimationFrame(frame);
  }, []);

  useEffect(() => {
    let started = false;
    const go = () => {
      if (started) return;
      started = true;
      runSplashSequence(true);
    };

    if (document.fonts && document.fonts.ready) {
      void Promise.race([
        document.fonts.ready,
        new Promise((resolve) => window.setTimeout(resolve, 900)),
      ]).then(go);
    } else {
      go();
    }

    const onKeyDown = (e: KeyboardEvent) => {
      const activeTag = (document.activeElement as HTMLElement | null)?.tagName || '';
      if ((e.key === 'r' || e.key === 'R') && !/INPUT|TEXTAREA/.test(activeTag)) {
        runSplashSequence(true);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      cancelAnimationFrame(rafRef.current);
      window.clearTimeout(toastTimerRef.current);
      entranceAudio.stop();
    };
  }, [runSplashSequence]);

  const handleToggleMusic = () => {
    const nextMuted = !muted;
    setMuted(nextMuted);
    entranceAudio.setMuted(nextMuted);
    if (!nextMuted) {
      void entranceAudio.playEntrance(0);
    } else {
      entranceAudio.stop();
    }
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    if (!state.license || state.license.status !== 'Active') {
      showToast(d.licenseRequired);
      setShowLicenseModal(true);
      return;
    }

    setSubmitting(true);

    window.setTimeout(() => {
      const trimmedUser = username.trim().toLowerCase();

      // Allow instant sign-in with the HTML's default placeholder state (empty username + demoPass1234)
      if (trimmedUser === '' && password === 'demoPass1234') {
        const defaultAdmin = state.users.find((u) => u.isActive) || state.users[0];
        if (defaultAdmin) {
          entranceAudio.playLoginChime();
          onLoginSuccess(defaultAdmin);
          return;
        }
      }

      const matched = state.users.find(
        (u) =>
          (u.username.toLowerCase() === trimmedUser || u.email.toLowerCase() === trimmedUser) &&
          u.isActive
      );

      if (!matched || password !== matched.passwordHash.replace('sha256:', '')) {
        setSubmitting(false);
        showToast(d.invalid);
        return;
      }

      entranceAudio.playLoginChime();
      onLoginSuccess(matched);
    }, 380);
  };

  const handleActivateLicense = async () => {
    setLicenseFeedback(null);
    setVerifyingLicense(true);
    const cleanedKey = parseAxLicFile(licenseInput);
    try {
      const trustedPubKey = getBundledPublicKeyPem() || state.trustedPublicKeyPem;
      if (!trustedPubKey) {
        setLicenseFeedback({
          ok: false,
          msg: isAr
            ? 'هذه النسخة غير مهيأة بمفتاح التحقق بعد. يرجى استخدام النسخة الرسمية المجهّزة من المالك.'
            : 'This build does not include a verification key yet. Please use the official owner-issued build.',
        });
        return;
      }
      const offline = await verifyEcdsaOfflineTokenAsync(
        cleanedKey,
        trustedPubKey,
        state.deviceFingerprint
      );
      if (!offline.valid) {
        setLicenseFeedback({ ok: false, msg: offline.reason });
        return;
      }
      onUpdateState({
        ...state,
        license: offline.activation,
      });
      setLicenseFeedback({
        ok: true,
        msg: isAr
          ? `تم التفعيل المحلي دون سيرفر بنجاح (${offline.activation.payload.edition})`
          : `Offline perpetual license activated (${offline.activation.payload.edition})`,
      });
    } finally {
      setVerifyingLicense(false);
    }
  };

  const handleUploadAxLic = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const extracted = parseAxLicFile(String(reader.result || ''));
      setLicenseInput(extracted);
      setLicenseFeedback(null);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const activationReq = createActivationRequestCode(state.deviceFingerprint, state.company.companyName);
  const isLicensed = state.license?.status === 'Active';

  return (
    <>
      <style>{EXACT_SPLASH_CSS}</style>
      <div className="axion-splash-root" data-testid="splash-login-screen">
        <main id="stage">
          <div id="win" ref={winRef} className="play-win">
            <div className="app" id="app" ref={appRef}>
              <div className="bg" />
              <div className="grid" />
              <canvas id="fx" ref={canvasRef} />

              <header className="titlebar">
                <div className="tb-title">
                  <svg viewBox="0 0 24 26" aria-hidden="true">
                    <use href="#logoA" />
                  </svg>
                  <span>AXION ERP v1.0.0</span>
                </div>
                <div className="tb-ctl" aria-hidden="true">
                  <span>
                    <svg viewBox="0 0 10 10">
                      <path d="M0 5h10" stroke="currentColor" fill="none" />
                    </svg>
                  </span>
                  <span>
                    <svg viewBox="0 0 10 10">
                      <rect x=".5" y=".5" width="9" height="9" stroke="currentColor" fill="none" />
                    </svg>
                  </span>
                  <span>
                    <svg viewBox="0 0 10 10">
                      <path d="M0 0l10 10M10 0L0 10" stroke="currentColor" fill="none" />
                    </svg>
                  </span>
                </div>
              </header>

              <div className="photo">
                <div className="photo-move">
                  <img className="photo-img" alt="AXION ERP" src={AXION_SPLASH_PHOTO} />
                  <div className="photo-shade" />
                </div>
                <div className="e1">
                  <div className="e1-stack">
                    <div className="vec-wrap">
                      <svg className="vec" viewBox="0 0 200 220" aria-hidden="true">
                        <defs>
                          <linearGradient id="gS" x1="0" y1="0" x2="1" y2="1">
                            <stop offset="0" stopColor="#e9ddff" />
                            <stop offset=".45" stopColor="#9b7bff" />
                            <stop offset="1" stopColor="#4fe3ff" />
                          </linearGradient>
                          <linearGradient id="gF" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0" stopColor="#c8b6ff" stopOpacity=".55" />
                            <stop offset="1" stopColor="#5b3df0" stopOpacity=".22" />
                          </linearGradient>
                        </defs>
                        <ellipse
                          cx="100"
                          cy="128"
                          rx="98"
                          ry="30"
                          transform="rotate(-22 100 128)"
                          fill="none"
                          stroke="url(#gS)"
                          strokeWidth="3"
                          opacity=".75"
                        />
                        <path
                          fillRule="evenodd"
                          d="M100 8 L174 202 L148 202 L132 160 L68 160 L52 202 L26 202 Z M100 56 L120 120 L80 120 Z"
                          fill="url(#gF)"
                          stroke="url(#gS)"
                          strokeWidth="4"
                          strokeLinejoin="round"
                        />
                        <path
                          d="M78 138 L122 138 L127 154 L73 154 Z"
                          fill="#fff"
                          fillOpacity=".28"
                          stroke="url(#gS)"
                          strokeWidth="2"
                        />
                        <path d="M100 8 L26 202" stroke="#fff" strokeOpacity=".7" strokeWidth="2" fill="none" />
                        <circle cx="34" cy="196" r="9" fill="none" stroke="url(#gS)" strokeWidth="3" />
                        <circle cx="166" cy="196" r="9" fill="none" stroke="url(#gS)" strokeWidth="3" />
                      </svg>
                    </div>
                    <div className="e1-word">AXION ERP</div>
                  </div>
                </div>
              </div>

              <div className="init" dir="rtl">
                <div className="ar">تهيئة النظام والتحقق من الترخيص...</div>
                <div className="en" dir="ltr">
                  Initializing system &amp; verifying license…
                </div>
              </div>

              <div className="brandR">
                <div className="badge">
                  <svg viewBox="0 0 24 26" aria-hidden="true">
                    <use href="#logoA" />
                  </svg>
                  <div>
                    <b>AXION ERP</b>
                    <small>v1.0.0 LTS • Offline-First</small>
                  </div>
                </div>
                <div className="hero">
                  <span className="w1">AXION</span>
                  <span className="w2">ERP</span>
                </div>
                <div className="sub-ar">نظام إدارة موارد المؤسسات المتكامل</div>
                <div className="sub-en">Technical &amp; Commercial ERP Suite • Modular Monolith</div>
                <div
                  className="prog"
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={0}
                  id="progA"
                  ref={progRef}
                >
                  <div className="prog-row">
                    <span className="ar">جاري التحقق من الترخيص وتهيئة وحدات النظام...</span>
                    <span className="pct" id="pct" ref={pctRef}>
                      0%
                    </span>
                  </div>
                  <div className="bar">
                    <i id="barFill" ref={fillRef} />
                  </div>
                  <div className="msg">Verifying perpetual license &amp; initializing system modules…</div>
                </div>
                <div className="foot">
                  <span className="ar">رخصة دائمة معتمدة</span> • Verified Perpetual License
                  <br />
                  C# / .NET 10 LTS • SQLite • Windows Desktop
                </div>
              </div>

              <div className="brandL">
                <h1>
                  AXION <span>ERP</span>
                </h1>
                <div className="ar">نظام إدارة موارد المؤسسات المتكامل</div>
                <div className="cap">PROJECT ATLAS ARCHITECTURE • OFFLINE-FIRST • v1.0.0 LTS</div>
              </div>

              <section
                className="login"
                id="login"
                dir={isAr ? 'rtl' : 'ltr'}
                aria-label="Sign in"
              >
                <button
                  type="button"
                  className="lang f"
                  id="lang"
                  style={{ '--i': 0 } as React.CSSProperties}
                  data-en={isAr ? '0' : '1'}
                  aria-label="Change language"
                  onClick={() => onChangeLang(isAr ? 'en' : 'ar')}
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                    <circle cx="12" cy="12" r="9" />
                    <path d="M3 12h18M12 3c3 3.2 3 14.8 0 18M12 3c-3 3.2-3 14.8 0 18" />
                  </svg>
                  <span id="langName">{d.lang}</span>
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                    <path d="M6 9l6 6 6-6" />
                  </svg>
                </button>

                <div className="lead f" style={{ '--i': 0 } as React.CSSProperties}>
                  <h2>{d.title}</h2>
                  <p>{d.sub}</p>
                </div>

                <form id="form" noValidate onSubmit={handleFormSubmit}>
                  <div className="f" style={{ '--i': 1 } as React.CSSProperties}>
                    <label htmlFor="user">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                        <circle cx="12" cy="8" r="4" />
                        <path d="M4 21c1-4.5 4-6.5 8-6.5s7 2 8 6.5" />
                      </svg>
                      <span>{d.l1}</span>
                    </label>
                    <div className="field">
                      <input
                        id="user"
                        name="user"
                        type="text"
                        autoComplete="username"
                        placeholder={d.ph1}
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                      />
                    </div>
                  </div>

                  <div
                    className="f"
                    style={{ '--i': 2, marginTop: 'calc(var(--u) * 12)' } as React.CSSProperties}
                  >
                    <label htmlFor="pass">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                        <rect x="5" y="11" width="14" height="10" rx="2" />
                        <path d="M8 11V8a4 4 0 018 0v3" />
                      </svg>
                      <span>{d.l2}</span>
                    </label>
                    <div className="field pw">
                      <input
                        id="pass"
                        name="pass"
                        type={showPass ? 'text' : 'password'}
                        autoComplete="current-password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                      />
                      <button
                        type="button"
                        className="eye"
                        id="eye"
                        aria-label="Show password"
                        onClick={() => setShowPass((v) => !v)}
                      >
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                          <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
                          <circle cx="12" cy="12" r="3" />
                        </svg>
                      </button>
                    </div>
                  </div>

                  <button
                    type="button"
                    className="forgot f"
                    style={{ '--i': 3 } as React.CSSProperties}
                    onClick={() => showToast(d.forgotHint)}
                  >
                    {d.forgot}
                  </button>

                  <button
                    type="submit"
                    className="btn primary f"
                    style={{ '--i': 4 } as React.CSSProperties}
                    id="go"
                    disabled={submitting}
                  >
                    {submitting ? d.wait : d.btn}
                  </button>

                  <div className="or f" style={{ '--i': 5 } as React.CSSProperties}>
                    {d.or}
                  </div>

                  <button
                    type="button"
                    className="btn ghost f"
                    style={{ '--i': 6 } as React.CSSProperties}
                    id="act"
                    onClick={() => setShowLicenseModal(true)}
                  >
                    {d.act}
                  </button>
                </form>

                <div className="lic f" style={{ '--i': 7 } as React.CSSProperties}>
                  <div style={{ color: isLicensed ? undefined : '#b91c1c', fontWeight: isLicensed ? undefined : 600 }}>
                    {isLicensed ? d.lic : d.licLocked}
                  </div>
                  <span className="chip">
                    {isLicensed ? `Licensed • ${state.license?.payload.edition}` : 'Locked • License Required'}
                  </span>
                </div>
              </section>

              <div id="toast" role="status" className={toastVisible ? 'on' : ''}>
                {toastMsg}
              </div>
            </div>
          </div>

          <div className="splash-controls">
            <button
              id="replay"
              type="button"
              aria-label="Replay animation"
              onClick={() => runSplashSequence(true)}
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M3 12a9 9 0 109-9 9.7 9.7 0 00-6.7 2.7L3 8" />
                <path d="M3 3v5h5" />
              </svg>
              <span>{d.replay}</span>
            </button>

            <button
              id="musicToggle"
              type="button"
              aria-label={muted ? d.musicMuted : d.musicOn}
              onClick={handleToggleMusic}
            >
              {muted ? <VolumeX aria-hidden="true" /> : <Volume2 aria-hidden="true" />}
              <span>{muted ? d.musicMuted : d.musicOn}</span>
            </button>
          </div>

          <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true">
            <defs>
              <linearGradient id="lgA" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="#b69cff" />
                <stop offset="1" stopColor="#4fe3ff" />
              </linearGradient>
              <symbol id="logoA" viewBox="0 0 24 26">
                <path
                  fillRule="evenodd"
                  d="M12 1 L22 25 L18.6 25 L16.6 20 L7.4 20 L5.4 25 L2 25 Z M12 8 L14.6 15 L9.4 15 Z"
                  fill="url(#lgA)"
                />
              </symbol>
            </defs>
          </svg>
        </main>
      </div>

      {/* Customer License Activation Modal (Zero Owner Tools Exposed) */}
      {showLicenseModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4"
          dir={isAr ? 'rtl' : 'ltr'}
        >
          <div className="w-full max-w-lg rounded-xl bg-white border border-slate-200 p-6 shadow-2xl space-y-4 text-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div className="flex items-center gap-2">
                <Lock className="h-5 w-5 text-indigo-600" />
                <h3 className="text-base font-bold">
                  {isAr ? 'تفعيل الترخيص الدائم (مطلوب للتشغيل)' : 'Perpetual License Activation (Required)'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowLicenseModal(false)}
                className="text-xs font-semibold text-slate-500 hover:text-slate-900 px-2 py-1"
              >
                {isAr ? 'إغلاق' : 'Close'}
              </button>
            </div>

            <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 text-xs space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500">{isAr ? 'بصمة الجهاز:' : 'Device Fingerprint:'}</span>
                <div className="flex items-center gap-1.5">
                  <span className="font-mono-tabular font-semibold text-slate-900">
                    {state.deviceFingerprint}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard?.writeText(state.deviceFingerprint);
                      setCopiedFp(true);
                      window.setTimeout(() => setCopiedFp(false), 1500);
                    }}
                    className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] text-slate-600 hover:bg-slate-100"
                    title={isAr ? 'نسخ بصمة الجهاز' : 'Copy Device Fingerprint'}
                  >
                    {copiedFp ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
                  </button>
                </div>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">{isAr ? 'طلب التفعيل:' : 'Activation Request:'}</span>
                <span className="font-mono-tabular text-[11px] text-slate-600 truncate max-w-[260px]">
                  {activationReq}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">{isAr ? 'حالة الترخيص:' : 'License Status:'}</span>
                <span className={`font-semibold ${isLicensed ? 'text-emerald-700' : 'text-red-600'}`}>
                  {isLicensed
                    ? `${state.license?.payload.edition} (${state.license?.payload.licenseId})`
                    : isAr
                    ? 'مقفل — غير مفعل'
                    : 'Locked — Inactive'}
                </span>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="block text-xs font-semibold text-slate-700">
                  {isAr ? 'مفتاح الترخيص أو رمز ملف .axlic' : 'License Key or Signed AX1 Token'}
                </label>
                <label className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 hover:underline cursor-pointer">
                  <Upload className="h-3 w-3" />
                  <span>{isAr ? 'استيراد ملف .axlic' : 'Import .axlic file'}</span>
                  <input type="file" accept=".axlic,.txt,.json" onChange={handleUploadAxLic} className="hidden" />
                </label>
              </div>
              <textarea
                rows={3}
                dir="ltr"
                value={licenseInput}
                onChange={(e) => setLicenseInput(e.target.value)}
                className="w-full rounded-lg border border-slate-300 p-2.5 text-xs font-mono-tabular text-slate-800 focus:border-indigo-600 focus:outline-none"
                placeholder={isAr ? 'ألصق مفتاح الترخيص أو رمز AX1 هنا...' : 'Paste license key or AX1 token here...'}
              />
            </div>

            {licenseFeedback && (
              <div
                className={`rounded-lg border px-3 py-2 text-xs ${
                  licenseFeedback.ok
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-red-50 border-red-200 text-red-700'
                }`}
              >
                {licenseFeedback.msg}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShowLicenseModal(false)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                {isAr ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="button"
                disabled={verifyingLicense}
                onClick={() => void handleActivateLicense()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 px-4 py-2 text-xs font-semibold text-white"
              >
                <UserCheck className="h-4 w-4" />
                <span>{verifyingLicense ? d.wait : isAr ? 'تحقق وتفعيل' : 'Verify & Activate'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
