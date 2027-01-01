/* eslint-env browser */
/**
 * Runs inside the website an article is on. It says when the page can be read, what its text is, and whether the website
 * asks its reader to sign in or subscribe. Such an article opens in the browser: the reader is only ever given what the
 * website is already showing to everyone.
 */
(function () {
  if (window.top !== window || window.samsaraPage) return;
  // The empty page that's there before the website isn't the one to answer.
  if (!/^https?:$/.test(location.protocol)) return;

  const post = message => {
    if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(JSON.stringify(message));
  };
  const all = (selector, within) => Array.from((within || document).querySelectorAll(selector));
  // Nobody sees this page, so nobody could answer it either.
  window.alert = window.confirm = window.prompt = () => null;
  const wordsOf = element => (element.innerText || element.textContent || '').replace(/\s+/g, ' ').trim();

  /* ---- What the website asks for ---- */

  /** Says outright that there's more to read for those who sign in or pay. */
  const GATE =
    /\bto (?:continue|keep) reading\b|\bcontinue reading (?:with|by|for)\b|\b(?:subscribe|sign in|sign up|log in|register|join)\b[^.!?]{0,50}\bto (?:read|continue|access|unlock|finish)\b|\b(?:article|story|essay|content|piece) is (?:only |exclusively |reserved )?(?:for|available to) (?:our |paid |paying )*(?:subscribers|members)\b|\b(?:subscriber|member)s?[- ](?:only|exclusive)\b|\bread(?:ing)? (?:the |this )?(?:full|whole|rest of (?:the|this)) (?:article|story|essay|piece)\b|\byou(?:['’]ve| have) (?:read|reached|used|hit)\b[^.!?]{0,40}\b(?:last|limit|all|free)\b|\bregister (?:now )?for free\b|\bunlock (?:this|the|all|unlimited)\b/i;
  /** On something that covers the page, less will do. */
  const OFFER =
    /\bsubscri(?:be|ption|ber)|\bsign (?:in|up)\b|\blog ?in\b|\bregister\b|\bcreate (?:an? |your )?(?:free )?account\b|\bmembership\b|\bfree trial\b/i;
  const LIKELY = [
    '[class*="paywall" i]',
    '[id*="paywall" i]',
    '[class*="regwall" i]',
    '[id*="regwall" i]',
    '[class*="barrier" i]',
    '[class*="gate" i]',
    '[class*="metered" i]',
    '[class*="tp-modal" i]',
    '[class*="tp-container" i]',
    '[class*="piano" i]',
    '[class*="subscri" i]',
    '[role="dialog"]',
    '[aria-modal="true"]',
    'dialog[open]',
  ].join(',');
  /** Offers that come in a frame of their own can't be read from here. */
  const FRAMES = 'iframe[src*="tinypass"],iframe[src*="piano.io"],iframe[src*="poool"],iframe[src*="zephr"]';

  const isShown = element => {
    const box = element.getBoundingClientRect();
    if (box.width < 2 || box.height < 2) return false;
    const style = getComputedStyle(element);
    return style.visibility !== 'hidden' && Number(style.opacity) > 0.05;
  };
  const isOver = element => {
    const { position } = getComputedStyle(element);
    if (position !== 'fixed' && position !== 'sticky') return false;
    const box = element.getBoundingClientRect();
    const high = Math.min(box.bottom, innerHeight) - Math.max(box.top, 0);
    return high > innerHeight * 0.3 && box.width > innerWidth * 0.5;
  };
  /** What lies over the page where someone would be reading. */
  const coversPage = () => {
    const found = new Set();
    for (const part of [0.35, 0.6, 0.85]) {
      let element = document.elementFromPoint(innerWidth / 2, innerHeight * part);
      while (element && element !== document.body && element !== document.documentElement) {
        if (isOver(element)) found.add(element);
        element = element.parentElement;
      }
    }
    return Array.from(found);
  };
  /** What it says, or nothing if it doesn't ask for anything. */
  function asksForMore() {
    if (all(FRAMES).some(frame => isShown(frame) && frame.getBoundingClientRect().height > 150)) return 'frame';
    const cover = coversPage().find(element => OFFER.test(wordsOf(element)));
    if (cover) return `over: ${wordsOf(cover).slice(0, 120)}`;
    for (const element of all(LIKELY)) {
      if (element === document.body || !isShown(element)) continue;
      const words = wordsOf(element);
      // Anything longer has the article in it.
      if (words.length < 1500 && GATE.test(words)) return `in: ${words.match(GATE)[0]} | ${words.slice(0, 120)}`;
    }
    return '';
  }

  /** What the publisher tells search engines: true, false, or null if it says nothing. */
  function isFree() {
    let free = null;
    for (const script of all('script[type="application/ld+json"]')) {
      for (const [, said] of script.textContent.matchAll(/"isAccessibleForFree"\s*:\s*"?(true|false)/gi)) {
        if (said.toLowerCase() === 'false') return false;
        free = true;
      }
    }
    return free;
  }

  /** Websites that may ask for something have the means for it in their page from the start, long before they do ask. */
  const mayAsk = () =>
    /paywall|regwall|poool|tinypass|piano\.io|zephr|pelcro/i.test(document.documentElement.innerHTML);

  /* ---- The text ---- */

  const TEXT = 'p, h2, h3, h4, li, blockquote, figure, pre';

  /** Text the website hides or cuts off isn't there to be read. */
  function markUnseen() {
    const cuts = new Map();
    // A box that's folded away altogether, like the one about the author, isn't a text that breaks off.
    const isFolded = element => {
      for (let e = element.parentElement; e && e !== document.body; e = e.parentElement) {
        if (/hidden|clip/.test(getComputedStyle(e).overflowY) && e.getBoundingClientRect().height < 2) return true;
      }
      return false;
    };
    const cutAt = element => {
      if (!element || element === document.body || element === document.documentElement) return Infinity;
      if (cuts.has(element)) return cuts.get(element);
      const { overflowY } = getComputedStyle(element);
      const own = /hidden|clip/.test(overflowY) ? element.getBoundingClientRect().bottom : Infinity;
      const cut = Math.min(own, cutAt(element.parentElement));
      cuts.set(element, cut);
      return cut;
    };
    let cutOff = false;
    for (const element of all(TEXT)) {
      const gone = element.getClientRects().length === 0;
      const below = !gone && element.getBoundingClientRect().top >= cutAt(element.parentElement) - 1;
      if (gone || below) element.setAttribute('data-samsara-unseen', '');
      if (below && wordsOf(element).length > 80 && !isFolded(element)) cutOff = true;
    }
    return cutOff;
  }

  /** Code as it's seen, with its lines and what they're set in by, and without the numbers beside them. */
  function codeOf(pre) {
    const beside = all('*', pre).filter(
      element =>
        element.tagName === 'BUTTON' ||
        (/^\s*\d+\s*$/.test(element.textContent) && getComputedStyle(element).userSelect === 'none'),
    );
    const was = beside.map(element => element.style.display);
    beside.forEach(element => (element.style.display = 'none'));
    const code = pre.innerText;
    beside.forEach((element, i) => (element.style.display = was[i]));
    return code;
  }

  /** Old tags that only change how words look. Readability would end the paragraph at each of them. */
  const ONLY_LOOKS = 'font, u, s, strike, big, tt, nobr, acronym';
  function unwrapLooks(copy) {
    for (const element of all(ONLY_LOOKS, copy)) {
      // A whole text may stand in one of them, and then it's a box.
      if (element.querySelector('p, div, table, ul, ol, pre, blockquote, h1, h2, h3, h4, br')) continue;
      const span = copy.createElement('span');
      if (element.id) span.id = element.id;
      span.append(...element.childNodes);
      element.replaceWith(span);
    }
  }

  function takeText() {
    const cutOff = markUnseen();
    const codes = all('pre').map(pre => (pre.querySelector('pre') ? null : codeOf(pre)));
    // The picture the website chose for this screen, rather than the first of the ones it could have.
    const pictures = all('img').map(img => (/^https:/.test(img.currentSrc) ? img.currentSrc : ''));
    const copy = document.cloneNode(true);
    all('[data-samsara-unseen]').forEach(element => element.removeAttribute('data-samsara-unseen'));
    all('img', copy).forEach((img, i) => {
      if (!pictures[i]) return;
      img.src = pictures[i];
      img.removeAttribute('srcset');
    });
    all('pre', copy).forEach((pre, i) => {
      if (codes[i] !== null) pre.textContent = codes[i];
    });
    all('[data-samsara-unseen]', copy).forEach(element => element.remove());
    unwrapLooks(copy);
    const article = new window.Readability(copy, { charThreshold: 400 }).parse();
    if (!article) return null;
    const body = new DOMParser().parseFromString(article.content, 'text/html').body;
    all('h1, button, form, input, select, textarea, svg, video, audio', body).forEach(element => element.remove());
    all('figure', body).forEach(figure => {
      const caption = figure.querySelector('figcaption');
      const img = figure.querySelector('img');
      if (caption && img) img.setAttribute('data-caption', caption.textContent.replace(/\s+/g, ' ').trim());
      if (caption) caption.remove();
    });
    all('img', body).forEach(img => {
      const small = Number(img.getAttribute('width')) || Infinity;
      if (!/^https:/.test(img.src) || small < 120) img.remove();
    });
    // A place on this same page, however the website writes it.
    all('a[href]', body).forEach(link => {
      const { href, hash } = link;
      if (hash && href.slice(0, -hash.length) === location.href.split('#')[0]) link.setAttribute('href', hash);
    });
    return {
      html: body.innerHTML,
      words: body.textContent.split(/\s+/).filter(Boolean).length,
      author: (article.byline || '').replace(/\s+/g, ' ').trim(),
      cutOff,
    };
  }

  /* ---- Telling the app ---- */

  const wait = time => new Promise(done => setTimeout(done, time));
  const loaded = new Promise(done => {
    if (document.readyState === 'complete') done();
    else addEventListener('load', done, { once: true });
  });

  /** The least that counts as an article. */
  const LEAST_WORDS = 250;

  /** What the website asks for until then, or nothing. */
  async function watch(until) {
    let over = false;
    until.then(() => (over = true));
    let why = asksForMore();
    while (!why && !over) {
      await wait(700);
      why = asksForMore();
    }
    return why;
  }
  /** This long after the page has loaded, and never longer than `most` in all. */
  const afterLoad = (time, most) => Promise.race([loaded.then(() => wait(time)), wait(most)]);

  async function read() {
    const free = isFree();
    if (free === false) return post({ type: 'notice', why: 'not free' });
    // Text that's taken away again after a few lines is worse than none. Where that could happen, the website gets its
    // time first. Any other is taken at its word if it says that an article is free.
    const late = mayAsk();
    if (!late && free !== true) await afterLoad(900, 6000);
    let why = late ? await watch(afterLoad(4000, 10_000)) : asksForMore();
    if (why) return post({ type: 'notice', why });
    let text = null;
    try {
      text = takeText();
    } catch (error) {
      return post({ type: 'nothing', why: String(error) });
    }
    if (!text || text.words < LEAST_WORDS) return post({ type: 'nothing', why: 'too short' });
    if (text.cutOff) return post({ type: 'notice', why: 'cut off' });
    post({ type: 'text', html: text.html, words: text.words, author: text.author });
    // Notices can come late, so the page is watched for a while longer.
    why = await watch(wait(late ? 5000 : 9000));
    post(why ? { type: 'notice', why } : { type: 'settled' });
  }

  window.samsaraPage = { read };
  const begin = () => post({ type: 'ready' });
  // The text is there before the scripts that were put off have run, and some websites take half a minute over those.
  if (document.readyState === 'loading') document.addEventListener('readystatechange', begin, { once: true });
  else begin();
})();
