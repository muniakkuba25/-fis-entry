/* Home Screen guide.
   The first time someone opens the page on a phone or tablet, a short sheet shows how to add it to the
   Home Screen, where it then opens full screen with its own icon, like an app. Inside Instagram, Facebook,
   TikTok and other apps it first shows how to open the page in Safari or Chrome, because only a browser
   can add it. Skip or Done hides it for good in that browser.
   - Elements with data-home-guide are shown only where the guide makes sense (a phone that has not added
     the page yet, or a browser that offers to install it); a click on [data-home-guide-open] opens it.
   - window.homeGuide.open() opens it from code.
   Settings on the script tag (all optional): data-key (remembers "seen", one key per app), data-lang
   ("en", "pl", "de", "it", "fr", "auto", or "app": the language chosen in the app, window.appLang, read each time
   the guide opens), data-lang-store (localStorage key holding the page's language for "auto"),
   data-again and data-again-pl (a line telling people where to find the guide again; with "app", data-again is
   translated with appLang.tr).
   The same settings can be given in window.homeGuideSettings ({ key, lang, again, ... }), which wins.
   The name under the icon and the icon come from the page's apple-mobile-web-app-title and apple-touch-icon. */
(() => {
  'use strict';
  if (window.homeGuide) return;
  const tag = document.currentScript || {};
  /* the page can also set them in window.homeGuideSettings, e.g. when one page is two apps */
  const D = Object.assign({}, tag.dataset || {}, window.homeGuideSettings || {});
  const KEY = 'homeGuide:' + (D.key || location.pathname);
  const APP = document.querySelector('meta[name="apple-mobile-web-app-title"]')?.content || document.title;
  const ICON = document.querySelector('link[rel="apple-touch-icon"]')?.href || '';
  /* this page's address, for "Copy link" and "Open in Safari": with Team races' sheet (?join=…) when it has one */
  const page = () => { const j = new URLSearchParams(location.search).get('join'); return location.origin + location.pathname + (j ? '?join=' + encodeURIComponent(j) : ''); };

  /* ---------- where are we? ---------- */
  const ua = navigator.userAgent || '';
  const mm = q => { try { return matchMedia(q).matches; } catch (e) { return false; } };
  const standalone = navigator.standalone === true || mm('(display-mode: standalone)') || mm('(display-mode: fullscreen)') || mm('(display-mode: minimal-ui)');
  const iPad = /iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const ios = iPad || /iPhone|iPod/.test(ua);
  const android = !ios && /Android/i.test(ua);
  const mobile = ios || android;
  /* apps that open links in their own browser, where "Add to Home Screen" is missing */
  const APPS = [['Messenger', /Messenger|Orca-Android/], ['Facebook', /FBAN|FBAV|FB_IAB|FBIOS|FB4A/], ['Threads', /Barcelona/],
    ['Instagram', /Instagram/], ['TikTok', /musical_ly|Bytedance|TikTok|trill_/i], ['Snapchat', /Snapchat/], ['LinkedIn', /LinkedInApp/],
    ['X', /Twitter/], ['Pinterest', /Pinterest/], ['WeChat', /MicroMessenger/], ['LINE', /\bLine\//], ['Telegram', /Telegram/], ['Google', /\bGSA\//]];
  let inApp = mobile && !standalone ? ((APPS.find(a => a[1].test(ua)) || [])[0] || '') : '';
  /* an app's own browser that says nothing about itself: no "Safari" on iPhone, "; wv)" on Android */
  if (!inApp && !standalone && ((ios && !/Safari\//.test(ua)) || (android && /; wv\)/.test(ua)))) inApp = '*';
  const browser = ios ? (/CriOS/.test(ua) ? 'chrome' : /FxiOS|EdgiOS|OPiOS|OPT\/|DuckDuckGo|YaBrowser/.test(ua) ? 'other' : 'safari')
    : android ? (/SamsungBrowser/.test(ua) ? 'samsung' : /Firefox\/|EdgA\/|OPR\/|YaBrowser|UCBrowser/.test(ua) ? 'other' : 'chrome') : 'desktop';

  const LANGS = ['en', 'pl', 'de', 'it', 'fr'];
  const curLang = () => {
    const l = (D.lang || 'en').toLowerCase();
    if (l === 'app') { const a = window.appLang && window.appLang.lang; return LANGS.includes(a) ? a : 'en'; }
    if (LANGS.includes(l)) return l;
    try { const s = D.langStore && localStorage.getItem(D.langStore); if (LANGS.includes(s)) return s; } catch (e) { /* no storage */ }
    const n = (navigator.language || '').slice(0, 2).toLowerCase();
    return LANGS.includes(n) ? n : 'en';
  };

  /* ---------- pictures of the buttons people have to find ---------- */
  const svg = (body, fill) => `<svg viewBox="0 0 24 24" aria-hidden="true" ${fill ? 'fill="currentColor"' : 'fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"'}>${body}</svg>`;
  const I = {
    share: svg('<path d="M12 14.5V3.5M8.5 7 12 3.5 15.5 7"/><path d="M8.5 10H7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7a2 2 0 0 0-2-2h-1.5"/>'),
    add: svg('<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M12 8.5v7M8.5 12h7"/>'),
    dots: svg('<circle cx="5.5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="18.5" cy="12" r="1.8"/>', true),
    kebab: svg('<circle cx="12" cy="5.5" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="12" cy="18.5" r="1.8"/>', true),
    menu: svg('<path d="M5 7h14M5 12h14M5 17h14"/>'),
  };
  const chip = (icon, label) => `<span class="hg-chip">${icon || ''}${label ? `<span>${label}</span>` : ''}</span>`;
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

  /* ---------- words ---------- */
  const T = {
    en: {
      kick: 'Use it like an app',
      title: a => `Add ${a} to your Home Screen`,
      lead: `It then opens full screen with its own icon, like an app. Free, no ${android ? 'Play Store' : 'App Store'} needed.`,
      inTitle: ios ? 'First, open it in Safari' : 'First, open it in Chrome',
      inLead: n => `You opened this link inside ${n === '*' ? 'an app' : n === 'Google' ? 'the Google app' : n}. Only ${ios ? 'Safari or Chrome' : 'Chrome'} can add it to your Home Screen.`,
      open: ios ? 'Open in Safari' : 'Open in Chrome',
      inHint: ios
        ? `Nothing happened? Tap ${chip(I.dots)} at the top or bottom and choose <b>Open in browser</b> (it may say <b>Open in Safari</b>).`
        : `Nothing happened? Tap ${chip(I.kebab)} at the top right and choose <b>Open in Chrome</b> or <b>Open in browser</b>.`,
      copy: 'Copy link',
      copied: `Link copied. Paste it into ${ios ? 'Safari' : 'Chrome'}, and this guide shows you the rest there.`,
      skip: 'Skip', done: 'Done', install: 'Install app', close: 'Close',
      installHint: `Tap <b>Install app</b>, then <b>Install</b>. Or use the browser menu: ${chip(I.kebab)} then <b>Install app</b>.`,
      desk: 'On your phone, open this page and add it to your Home Screen. It then works like an app.',
      steps: {
        safari: iPad
          ? [[`Tap ${chip(I.share, 'Share')} at the top right.`]]
          : [[`Tap ${chip(I.dots)} next to the address bar, then ${chip(I.share, 'Share')}.`, `On older iPhones, tap ${chip(I.share)} at the bottom of the screen.`]],
        chrome: [[`Tap ${chip(I.share, 'Share')} in the address bar.`, `Can’t see it? Tap ${chip(I.dots)}, then <b>Share</b>.`]],
        iosOther: [[`Open the browser menu and tap ${chip(I.share, 'Share')}.`]],
        iosAdd: [`Scroll down and tap ${chip(I.add, 'Add to Home Screen')}.`, browser === 'chrome' ? 'Not in the list? Tap <b>Edit Actions</b> at the bottom and add it.' : ''],
        iosEnd: ['Tap <b>Add</b>.', 'If you see <b>Open as Web App</b>, leave it on.'],
        iosOtherEnd: ['Tap <b>Add</b>.', 'Can’t find it? Open this page in Safari and try there.'],
        aChrome: [[`Tap ${chip(I.kebab)} at the top right.`], [`Tap ${chip(I.add, 'Add to Home screen')} or <b>Install app</b>.`], ['Tap <b>Install</b> or <b>Add</b>.']],
        aSamsung: [[`Tap ${chip(I.menu)} at the bottom right.`], ['Tap <b>Add page to</b>, then <b>Home screen</b>.'], ['Tap <b>Add</b>.']],
        aOther: [[`Open the browser menu ${chip(I.kebab)}.`], ['Tap <b>Add to Home screen</b> or <b>Install</b>.'], ['Tap <b>Add</b>.', 'Can’t find it? Open this page in Chrome and try there.']],
      },
    },
    pl: {
      kick: 'Używaj jak aplikacji',
      title: a => `Dodaj ${a} do ekranu początkowego`,
      lead: `Otworzy się na pełnym ekranie, z własną ikoną, jak aplikacja. Za darmo, bez ${android ? 'Sklepu Play' : 'App Store'}.`,
      inTitle: ios ? 'Najpierw otwórz w Safari' : 'Najpierw otwórz w Chrome',
      inLead: n => `Ten link otworzył się ${n === '*' ? 'w innej aplikacji' : `w aplikacji ${n}`}. Do ekranu początkowego doda go tylko ${ios ? 'Safari albo Chrome' : 'Chrome'}.`,
      open: ios ? 'Otwórz w Safari' : 'Otwórz w Chrome',
      inHint: ios
        ? `Nic się nie stało? Stuknij ${chip(I.dots)} u góry albo na dole i wybierz <b>Otwórz w przeglądarce</b> (może też być <b>Otwórz w Safari</b>).`
        : `Nic się nie stało? Stuknij ${chip(I.kebab)} w prawym górnym rogu i wybierz <b>Otwórz w Chrome</b> albo <b>Otwórz w przeglądarce</b>.`,
      copy: 'Kopiuj link',
      copied: `Skopiowano. Wklej link w ${ios ? 'Safari' : 'Chrome'}, a ten przewodnik pokaże resztę.`,
      skip: 'Pomiń', done: 'Gotowe', install: 'Zainstaluj aplikację', close: 'Zamknij',
      installHint: `Stuknij <b>Zainstaluj aplikację</b>, potem <b>Zainstaluj</b>. Albo w menu przeglądarki: ${chip(I.kebab)}, potem <b>Zainstaluj aplikację</b>.`,
      desk: 'Na telefonie otwórz tę stronę i dodaj ją do ekranu początkowego. Wtedy działa jak aplikacja.',
      steps: {
        safari: iPad
          ? [[`Stuknij ${chip(I.share, 'Udostępnij')} w prawym górnym rogu.`]]
          : [[`Stuknij ${chip(I.dots)} obok paska adresu, potem ${chip(I.share, 'Udostępnij')}.`, `Na starszych iPhone’ach stuknij ${chip(I.share)} na dole ekranu.`]],
        chrome: [[`Stuknij ${chip(I.share, 'Udostępnij')} w pasku adresu.`, `Nie widzisz? Stuknij ${chip(I.dots)}, potem <b>Udostępnij</b>.`]],
        iosOther: [[`Otwórz menu przeglądarki i stuknij ${chip(I.share, 'Udostępnij')}.`]],
        iosAdd: [`Przewiń w dół i stuknij ${chip(I.add, 'Do ekranu początkowego')}.`, browser === 'chrome' ? 'Nie ma na liście? Stuknij <b>Edytuj czynności</b> na dole i dodaj.' : ''],
        iosEnd: ['Stuknij <b>Dodaj</b>.', 'Jeśli widzisz <b>Otwórz jako aplikację webową</b>, zostaw włączone.'],
        iosOtherEnd: ['Stuknij <b>Dodaj</b>.', 'Nie możesz znaleźć? Otwórz tę stronę w Safari.'],
        aChrome: [[`Stuknij ${chip(I.kebab)} w prawym górnym rogu.`], [`Stuknij ${chip(I.add, 'Dodaj do ekranu głównego')} albo <b>Zainstaluj aplikację</b>.`], ['Stuknij <b>Zainstaluj</b> albo <b>Dodaj</b>.']],
        aSamsung: [[`Stuknij ${chip(I.menu)} w prawym dolnym rogu.`], ['Stuknij <b>Dodaj stronę do</b>, potem <b>Ekran startowy</b>.'], ['Stuknij <b>Dodaj</b>.']],
        aOther: [[`Otwórz menu przeglądarki ${chip(I.kebab)}.`], ['Stuknij <b>Dodaj do ekranu głównego</b> albo <b>Zainstaluj</b>.'], ['Stuknij <b>Dodaj</b>.', 'Nie możesz znaleźć? Otwórz tę stronę w Chrome.']],
      },
    },
    de: {
      kick: 'Wie eine App nutzen',
      title: a => `${a} zum Home-Bildschirm hinzufügen`,
      lead: `Dann öffnet es sich im Vollbild mit eigenem Symbol, wie eine App. Kostenlos, ohne ${android ? 'Play Store' : 'App Store'}.`,
      inTitle: ios ? 'Zuerst in Safari öffnen' : 'Zuerst in Chrome öffnen',
      inLead: n => `Du hast diesen Link in ${n === '*' ? 'einer App' : n === 'Google' ? 'der Google-App' : n} geöffnet. Nur ${ios ? 'Safari oder Chrome' : 'Chrome'} kann ihn zum Home-Bildschirm hinzufügen.`,
      open: ios ? 'In Safari öffnen' : 'In Chrome öffnen',
      inHint: ios
        ? `Nichts passiert? Tippe oben oder unten auf ${chip(I.dots)} und wähle <b>Im Browser öffnen</b> (vielleicht steht dort <b>In Safari öffnen</b>).`
        : `Nichts passiert? Tippe oben rechts auf ${chip(I.kebab)} und wähle <b>In Chrome öffnen</b> oder <b>Im Browser öffnen</b>.`,
      copy: 'Link kopieren',
      copied: `Link kopiert. Füge ihn in ${ios ? 'Safari' : 'Chrome'} ein, dort zeigt dir diese Anleitung den Rest.`,
      skip: 'Überspringen', done: 'Fertig', install: 'App installieren', close: 'Schließen',
      installHint: `Tippe auf <b>App installieren</b>, dann auf <b>Installieren</b>. Oder im Browsermenü: ${chip(I.kebab)}, dann <b>App installieren</b>.`,
      desk: 'Öffne diese Seite auf deinem Handy und füge sie zum Home-Bildschirm hinzu. Dann funktioniert sie wie eine App.',
      steps: {
        safari: iPad
          ? [[`Tippe oben rechts auf ${chip(I.share, 'Teilen')}.`]]
          : [[`Tippe neben der Adressleiste auf ${chip(I.dots)}, dann auf ${chip(I.share, 'Teilen')}.`, `Auf älteren iPhones tippe unten auf dem Bildschirm auf ${chip(I.share)}.`]],
        chrome: [[`Tippe in der Adressleiste auf ${chip(I.share, 'Teilen')}.`, `Nicht zu sehen? Tippe auf ${chip(I.dots)}, dann auf <b>Teilen</b>.`]],
        iosOther: [[`Öffne das Browsermenü und tippe auf ${chip(I.share, 'Teilen')}.`]],
        iosAdd: [`Scrolle nach unten und tippe auf ${chip(I.add, 'Zum Home-Bildschirm')}.`, browser === 'chrome' ? 'Nicht in der Liste? Tippe unten auf <b>Aktionen bearbeiten</b> und füge es hinzu.' : ''],
        iosEnd: ['Tippe auf <b>Hinzufügen</b>.', 'Wenn du <b>Als Web-App öffnen</b> siehst, lass es eingeschaltet.'],
        iosOtherEnd: ['Tippe auf <b>Hinzufügen</b>.', 'Nicht zu finden? Öffne diese Seite in Safari und versuche es dort.'],
        aChrome: [[`Tippe oben rechts auf ${chip(I.kebab)}.`], [`Tippe auf ${chip(I.add, 'Zum Startbildschirm hinzufügen')} oder <b>App installieren</b>.`], ['Tippe auf <b>Installieren</b> oder <b>Hinzufügen</b>.']],
        aSamsung: [[`Tippe unten rechts auf ${chip(I.menu)}.`], ['Tippe auf <b>Seite hinzufügen zu</b>, dann auf <b>Startbildschirm</b>.'], ['Tippe auf <b>Hinzufügen</b>.']],
        aOther: [[`Öffne das Browsermenü ${chip(I.kebab)}.`], ['Tippe auf <b>Zum Startbildschirm hinzufügen</b> oder <b>Installieren</b>.'], ['Tippe auf <b>Hinzufügen</b>.', 'Nicht zu finden? Öffne diese Seite in Chrome und versuche es dort.']],
      },
    },
    it: {
      kick: 'Usala come un’app',
      title: a => `Aggiungi ${a} alla schermata Home`,
      lead: `Poi si apre a tutto schermo con la sua icona, come un’app. Gratis, senza ${android ? 'Play Store' : 'App Store'}.`,
      inTitle: ios ? 'Prima aprila in Safari' : 'Prima aprila in Chrome',
      inLead: n => `Hai aperto questo link dentro ${n === '*' ? 'un’app' : n === 'Google' ? 'l’app Google' : n}. Solo ${ios ? 'Safari o Chrome può' : 'Chrome può'} aggiungerlo alla schermata Home.`,
      open: ios ? 'Apri in Safari' : 'Apri in Chrome',
      inHint: ios
        ? `Non è successo niente? Tocca ${chip(I.dots)} in alto o in basso e scegli <b>Apri nel browser</b> (oppure <b>Apri in Safari</b>).`
        : `Non è successo niente? Tocca ${chip(I.kebab)} in alto a destra e scegli <b>Apri in Chrome</b> o <b>Apri nel browser</b>.`,
      copy: 'Copia il link',
      copied: `Link copiato. Incollalo in ${ios ? 'Safari' : 'Chrome'}: lì questa guida ti mostra il resto.`,
      skip: 'Salta', done: 'Fatto', install: 'Installa l’app', close: 'Chiudi',
      installHint: `Tocca <b>Installa l’app</b>, poi <b>Installa</b>. Oppure dal menu del browser: ${chip(I.kebab)}, poi <b>Installa app</b>.`,
      desk: 'Apri questa pagina sul telefono e aggiungila alla schermata Home. Così funziona come un’app.',
      steps: {
        safari: iPad
          ? [[`Tocca ${chip(I.share, 'Condividi')} in alto a destra.`]]
          : [[`Tocca ${chip(I.dots)} accanto alla barra degli indirizzi, poi ${chip(I.share, 'Condividi')}.`, `Sugli iPhone meno recenti tocca ${chip(I.share)} in fondo allo schermo.`]],
        chrome: [[`Tocca ${chip(I.share, 'Condividi')} nella barra degli indirizzi.`, `Non lo vedi? Tocca ${chip(I.dots)}, poi <b>Condividi</b>.`]],
        iosOther: [[`Apri il menu del browser e tocca ${chip(I.share, 'Condividi')}.`]],
        iosAdd: [`Scorri verso il basso e tocca ${chip(I.add, 'Aggiungi alla schermata Home')}.`, browser === 'chrome' ? 'Non è nell’elenco? Tocca <b>Modifica azioni</b> in fondo e aggiungilo.' : ''],
        iosEnd: ['Tocca <b>Aggiungi</b>.', 'Se vedi <b>Apri come app web</b>, lascialo attivo.'],
        iosOtherEnd: ['Tocca <b>Aggiungi</b>.', 'Non lo trovi? Apri questa pagina in Safari e riprova lì.'],
        aChrome: [[`Tocca ${chip(I.kebab)} in alto a destra.`], [`Tocca ${chip(I.add, 'Aggiungi a schermata Home')} o <b>Installa app</b>.`], ['Tocca <b>Installa</b> o <b>Aggiungi</b>.']],
        aSamsung: [[`Tocca ${chip(I.menu)} in basso a destra.`], ['Tocca <b>Aggiungi pagina a</b>, poi <b>Schermata Home</b>.'], ['Tocca <b>Aggiungi</b>.']],
        aOther: [[`Apri il menu del browser ${chip(I.kebab)}.`], ['Tocca <b>Aggiungi a schermata Home</b> o <b>Installa</b>.'], ['Tocca <b>Aggiungi</b>.', 'Non lo trovi? Apri questa pagina in Chrome e riprova lì.']],
      },
    },
    fr: {
      kick: 'Utilise-la comme une app',
      title: a => `Ajoute ${a} à ton écran d’accueil`,
      lead: `Elle s’ouvre alors en plein écran avec sa propre icône, comme une app. Gratuit, sans ${android ? 'Play Store' : 'App Store'}.`,
      inTitle: ios ? 'D’abord, ouvre-la dans Safari' : 'D’abord, ouvre-la dans Chrome',
      inLead: n => `Tu as ouvert ce lien dans ${n === '*' ? 'une app' : n === 'Google' ? 'l’app Google' : n}. Seul ${ios ? 'Safari ou Chrome peut' : 'Chrome peut'} l’ajouter à l’écran d’accueil.`,
      open: ios ? 'Ouvrir dans Safari' : 'Ouvrir dans Chrome',
      inHint: ios
        ? `Rien ne s’est passé ? Touche ${chip(I.dots)} en haut ou en bas et choisis <b>Ouvrir dans le navigateur</b> (ou <b>Ouvrir dans Safari</b>).`
        : `Rien ne s’est passé ? Touche ${chip(I.kebab)} en haut à droite et choisis <b>Ouvrir dans Chrome</b> ou <b>Ouvrir dans le navigateur</b>.`,
      copy: 'Copier le lien',
      copied: `Lien copié. Colle-le dans ${ios ? 'Safari' : 'Chrome'} : ce guide t’y montre la suite.`,
      skip: 'Passer', done: 'Terminé', install: 'Installer l’app', close: 'Fermer',
      installHint: `Touche <b>Installer l’app</b>, puis <b>Installer</b>. Ou dans le menu du navigateur : ${chip(I.kebab)}, puis <b>Installer l’application</b>.`,
      desk: 'Sur ton téléphone, ouvre cette page et ajoute-la à l’écran d’accueil. Elle fonctionne alors comme une app.',
      steps: {
        safari: iPad
          ? [[`Touche ${chip(I.share, 'Partager')} en haut à droite.`]]
          : [[`Touche ${chip(I.dots)} à côté de la barre d’adresse, puis ${chip(I.share, 'Partager')}.`, `Sur les iPhone plus anciens, touche ${chip(I.share)} en bas de l’écran.`]],
        chrome: [[`Touche ${chip(I.share, 'Partager')} dans la barre d’adresse.`, `Tu ne le vois pas ? Touche ${chip(I.dots)}, puis <b>Partager</b>.`]],
        iosOther: [[`Ouvre le menu du navigateur et touche ${chip(I.share, 'Partager')}.`]],
        iosAdd: [`Fais défiler vers le bas et touche ${chip(I.add, 'Sur l’écran d’accueil')}.`, browser === 'chrome' ? 'Pas dans la liste ? Touche <b>Modifier les actions</b> en bas et ajoute-le.' : ''],
        iosEnd: ['Touche <b>Ajouter</b>.', 'Si tu vois <b>Ouvrir en tant qu’app web</b>, laisse-le activé.'],
        iosOtherEnd: ['Touche <b>Ajouter</b>.', 'Introuvable ? Ouvre cette page dans Safari et réessaie.'],
        aChrome: [[`Touche ${chip(I.kebab)} en haut à droite.`], [`Touche ${chip(I.add, 'Ajouter à l’écran d’accueil')} ou <b>Installer l’application</b>.`], ['Touche <b>Installer</b> ou <b>Ajouter</b>.']],
        aSamsung: [[`Touche ${chip(I.menu)} en bas à droite.`], ['Touche <b>Ajouter la page à</b>, puis <b>Écran d’accueil</b>.'], ['Touche <b>Ajouter</b>.']],
        aOther: [[`Ouvre le menu du navigateur ${chip(I.kebab)}.`], ['Touche <b>Ajouter à l’écran d’accueil</b> ou <b>Installer</b>.'], ['Touche <b>Ajouter</b>.', 'Introuvable ? Ouvre cette page dans Chrome et réessaie.']],
      },
    },
  };
  /* the words of the language in use: chosen again each time the guide is drawn */
  let t = T.en;
  const again = () => {
    if ((D.lang || '').toLowerCase() === 'app' && window.appLang) return D.again ? window.appLang.tr(D.again) : '';
    return (curLang() === 'pl' && D.againPl) || D.again || '';
  };

  function steps() {
    const s = t.steps;
    if (ios) {
      const first = browser === 'safari' ? s.safari : browser === 'chrome' ? s.chrome : s.iosOther;
      return [...first, s.iosAdd, browser === 'other' ? s.iosOtherEnd : s.iosEnd];
    }
    return browser === 'samsung' ? s.aSamsung : browser === 'other' ? s.aOther : s.aChrome;
  }

  /* ---------- remembering ---------- */
  const seen = () => { try { return localStorage.getItem(KEY) === '1' || sessionStorage.getItem(KEY) === '1'; } catch (e) { return false; } };
  const remember = () => { try { localStorage.setItem(KEY, '1'); } catch (e) { try { sessionStorage.setItem(KEY, '1'); } catch (e2) { /* nothing to keep it in */ } } };

  /* ---------- the sheet ---------- */
  const CSS = `
:where(.hg-root){--hg-bg:var(--paper,#fff);--hg-ink:var(--ink,#16191d);--hg-mute:var(--mute,#5f666e);--hg-line:var(--line,#e2e4e7);--hg-soft:var(--soft,#f4f5f6);
  --hg-accent:var(--red,#a3162b);--hg-accent-ink:#fff;--hg-ok:var(--ok,#2d6a4f);--hg-title-size:25px;--hg-sheet-radius:14px;--hg-btn-radius:6px}
.hg-root{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:flex-end;justify-content:center;color:var(--hg-ink);font:inherit;text-align:left}
.hg-back{position:absolute;inset:0;background:rgba(8,10,13,.5);-webkit-backdrop-filter:blur(3px);backdrop-filter:blur(3px);opacity:0;transition:opacity .25s ease}
.hg-sheet{position:relative;box-sizing:border-box;display:flex;flex-direction:column;width:min(100%,460px);max-height:min(92vh,760px);max-height:min(92dvh,760px);overflow:hidden;
  background:var(--hg-bg);border:1px solid var(--hg-line);border-bottom:0;border-radius:var(--hg-sheet-radius) var(--hg-sheet-radius) 0 0;
  box-shadow:0 -14px 44px rgba(0,0,0,.28);transform:translateY(28px);opacity:0;transition:transform .32s cubic-bezier(.2,.8,.2,1),opacity .25s ease}
/* the words scroll when the screen is small; Skip and Done always stay in view */
.hg-scroll{flex:1 1 auto;min-height:0;overflow:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;padding:22px 20px 6px}
.hg-root.hg-in .hg-back{opacity:1}.hg-root.hg-in .hg-sheet{transform:none;opacity:1}
.hg-sheet:focus{outline:none}
@media (min-width:640px){.hg-root{align-items:center;padding:24px}.hg-sheet{border-radius:var(--hg-sheet-radius);border-bottom:1px solid var(--hg-line)}.hg-acts{padding-bottom:18px}}
@media (prefers-reduced-motion:reduce){.hg-back,.hg-sheet{transition:none}}
.hg-head{display:flex;gap:16px;align-items:center;margin:0 0 12px}
.hg-app{flex:none;width:68px;text-align:center}
.hg-app img{display:block;width:58px;height:58px;margin:0 auto;border-radius:13px;box-shadow:0 1px 4px rgba(0,0,0,.25)}
.hg-app span{display:block;margin-top:5px;font-size:11px;line-height:1.2;color:var(--hg-mute);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.hg-kick{margin:0 0 5px;font-size:11.5px;font-weight:600;letter-spacing:.09em;text-transform:uppercase;color:var(--hg-accent)}
.hg-title{margin:0;font-family:var(--hg-title-font);font-weight:600;font-size:var(--hg-title-size);line-height:1.08;letter-spacing:-.01em;color:var(--hg-ink);text-wrap:balance}
.hg-lead{margin:0 0 16px;color:var(--hg-mute);font-size:15px;line-height:1.5}
.hg-steps{list-style:none;margin:0;padding:0;display:grid;gap:14px}
.hg-steps li{display:flex;gap:12px;align-items:flex-start;font-size:15.5px;line-height:1.5;margin:0}
.hg-n{flex:none;display:grid;place-items:center;width:26px;height:26px;margin-top:1px;border-radius:50%;background:var(--hg-ink);color:var(--hg-bg);font-size:13px;font-weight:600;line-height:1}
.hg-steps small{display:block;margin-top:3px;font-size:13px;line-height:1.45;color:var(--hg-mute)}
.hg-chip{display:inline-flex;align-items:center;gap:5px;vertical-align:middle;margin:1px 0;padding:1px 8px;border:1px solid var(--hg-line);border-radius:7px;background:var(--hg-soft);color:var(--hg-ink);font-weight:600;font-size:.93em;line-height:1.55;white-space:nowrap}
.hg-chip svg{width:17px;height:17px;flex:none}
.hg-hint{margin:0 0 14px;font-size:14px;line-height:1.55;color:var(--hg-mute)}
.hg-msg{margin:-4px 0 12px;font-size:14px;line-height:1.5;color:var(--hg-ok)}
.hg-note{margin:16px 0 0;font-size:13px;color:var(--hg-mute)}
.hg-acts{flex:none;display:flex;gap:10px;padding:14px 20px calc(14px + env(safe-area-inset-bottom));border-top:1px solid transparent}
.hg-sheet.hg-more .hg-acts{border-top-color:var(--hg-line)}
.hg-root button{box-sizing:border-box;min-width:0;min-height:48px;margin:0;padding:0 18px;border:1px solid var(--hg-line);border-radius:var(--hg-btn-radius);background:transparent;color:var(--hg-ink);
  font:inherit;font-size:15.5px;font-weight:600;letter-spacing:.01em;line-height:1.2;cursor:pointer;-webkit-tap-highlight-color:transparent;transition:filter .15s,background .15s}
.hg-root button:active{filter:brightness(.92)}
.hg-root button:focus-visible{outline:2px solid var(--hg-accent);outline-offset:2px}
.hg-root button.hg-main{flex:1;background:var(--hg-accent);border-color:var(--hg-accent);color:var(--hg-accent-ink)}
.hg-root button.hg-skip{flex:none;border-color:transparent;color:var(--hg-mute);padding:0 14px}
.hg-root button.hg-wide{width:100%;margin:0 0 14px}`;

  let root = null, deferred = null, lastFocus = null, oldOverflow = '';

  function body() {
    if (inApp) {
      return `<p class="hg-lead">${esc(t.inLead(inApp))}</p>
        <p class="hg-hint">${t.inHint}</p>
        <button type="button" class="hg-copy hg-wide">${t.copy}</button><p class="hg-msg" hidden></p>`;
    }
    if (deferred) return `<p class="hg-lead">${t.lead}</p><p class="hg-hint">${t.installHint}</p>`;
    if (!mobile) return `<p class="hg-lead">${t.desk}</p><button type="button" class="hg-copy hg-wide">${t.copy}</button><p class="hg-msg" hidden></p>`;
    return `<p class="hg-lead">${t.lead}</p><ol class="hg-steps">${steps().map((st, i) =>
      `<li><span class="hg-n">${i + 1}</span><span>${st[0]}${st[1] ? `<small>${st[1]}</small>` : ''}</span></li>`).join('')}</ol>`;
  }

  function render() {
    t = T[curLang()] || T.en;
    const AGAIN = again();
    const sheet = root.querySelector('.hg-sheet');
    sheet.lang = curLang();
    const main = inApp ? `<button type="button" class="hg-main hg-open">${t.open}</button>`
      : deferred ? `<button type="button" class="hg-main hg-install">${t.install}</button>`
      : `<button type="button" class="hg-main hg-done">${mobile ? t.done : t.close}</button>`;
    sheet.innerHTML = `<div class="hg-scroll">
        <div class="hg-head">
          ${ICON ? `<div class="hg-app" aria-hidden="true"><img src="${esc(ICON)}" alt=""><span>${esc(APP)}</span></div>` : ''}
          <div><p class="hg-kick">${t.kick}</p><h2 class="hg-title" id="hg-title">${inApp ? t.inTitle : esc(t.title(APP))}</h2></div>
        </div>
        ${body()}
        ${AGAIN && !inApp ? `<p class="hg-note">${esc(AGAIN)}</p>` : ''}
      </div>
      <div class="hg-acts"><button type="button" class="hg-skip">${t.skip}</button>${main}</div>`;
    const sc = sheet.querySelector('.hg-scroll');
    const edge = () => sheet.classList.toggle('hg-more', sc.scrollHeight - sc.scrollTop > sc.clientHeight + 2);
    sc.addEventListener('scroll', edge, { passive: true });
    requestAnimationFrame(edge);
  }

  function open() {
    if (root) return;
    if (!document.getElementById('hg-css')) {
      const st = document.createElement('style');
      st.id = 'hg-css';
      st.textContent = CSS;
      document.head.append(st);
    }
    lastFocus = document.activeElement;
    root = document.createElement('div');
    root.className = 'hg-root';
    root.innerHTML = '<div class="hg-back"></div><div class="hg-sheet" role="dialog" aria-modal="true" aria-labelledby="hg-title" tabindex="-1"></div>';
    document.body.append(root);
    render();
    root.addEventListener('click', onClick);
    root.addEventListener('keydown', onKey);
    oldOverflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    requestAnimationFrame(() => requestAnimationFrame(() => { if (root) root.classList.add('hg-in'); }));
    root.querySelector('.hg-sheet').focus({ preventScroll: true });
  }

  function close() {
    if (!root) return;
    remember();
    const r = root;
    root = null;
    r.classList.remove('hg-in');
    document.documentElement.style.overflow = oldOverflow;
    setTimeout(() => r.remove(), 320);
    if (lastFocus && lastFocus.focus) try { lastFocus.focus({ preventScroll: true }); } catch (e) { /* gone */ }
  }

  async function copyLink(btn) {
    const PAGE = page();
    let ok = false;
    try { await navigator.clipboard.writeText(PAGE); ok = true; } catch (e) {
      const ta = document.createElement('textarea');
      ta.value = PAGE;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
      document.body.append(ta);
      ta.select();
      ta.setSelectionRange(0, PAGE.length);
      try { ok = document.execCommand('copy'); } catch (e2) { ok = false; }
      ta.remove();
    }
    const msg = btn.nextElementSibling;
    if (msg) { msg.hidden = false; msg.textContent = ok ? t.copied : PAGE; }
  }

  function openInBrowser() {
    /* iPhone apps hand "x-safari-https://" links to Safari; Android apps hand intent links to Chrome */
    const PAGE = page();
    if (ios) { location.href = 'x-safari-' + PAGE; return; }
    const u = new URL(PAGE);
    location.href = `intent://${u.host}${u.pathname}${u.search}#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(PAGE)};end`;
  }

  async function install() {
    const ev = deferred;
    if (!ev) return;
    deferred = null;
    try {
      await ev.prompt();
      const choice = await ev.userChoice;
      if (choice && choice.outcome === 'accepted') { close(); return; }
    } catch (e) { /* the browser said no */ }
    if (root) render();
    updateTriggers();
  }

  function onClick(e) {
    const b = e.target.closest('button, .hg-back');
    if (!b) return;
    if (b.classList.contains('hg-back') || b.classList.contains('hg-skip') || b.classList.contains('hg-done')) close();
    else if (b.classList.contains('hg-copy')) copyLink(b);
    else if (b.classList.contains('hg-open')) openInBrowser();
    else if (b.classList.contains('hg-install')) install();
  }

  function onKey(e) {
    if (e.key === 'Escape') { e.preventDefault(); close(); return; }
    if (e.key !== 'Tab') return;
    const f = [...root.querySelectorAll('button:not([hidden])')];
    if (!f.length) return;
    const first = f[0], last = f[f.length - 1];
    if (e.shiftKey && (document.activeElement === first || !root.contains(document.activeElement))) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }

  /* ---------- the links that open it, and the first visit ---------- */
  function updateTriggers() {
    const show = !standalone && (mobile || !!deferred);
    document.querySelectorAll('[data-home-guide]').forEach(el => { el.hidden = !show; });
  }

  window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault();
    deferred = e;
    updateTriggers();
    if (root && !inApp) render();
  });
  window.addEventListener('appinstalled', () => { remember(); close(); });
  window.addEventListener('applang', () => { if (root) render(); });
  document.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('[data-home-guide-open]');
    if (b) { e.preventDefault(); open(); }
  });

  window.homeGuide = { open, standalone, canInstall: () => !!deferred };

  const start = () => {
    updateTriggers();
    if (standalone || !mobile || seen() || window.top !== window) return;
    setTimeout(() => { if (!root && !seen()) open(); }, 1200);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
