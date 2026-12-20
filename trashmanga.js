// ==UserScript==
// @name         Manga Trash Genre Filter
// @namespace    http://tampermonkey.net/
// @version      0.8
// @description  try to take over the world!
// @author       You
// @match        https://mangapark.net/*
// @match        https://www.zinmanga.net/*
// @match        https://comix.st/*
// @match        https://comix.ws/*
// @match        https://comix.li/*
// @require      https://code.jquery.com/jquery-3.7.1.js
// @require      https://raw.githubusercontent.com/uzairfarooq/arrive/master/minified/arrive.min.js
// @grant        GM.setValue
// @grant        GM.getValue
// @grant        GM.deleteValue
// @run-at       document-idle
// ==/UserScript==

/* globals jQuery, $, waitForKeyElements */

// ============================================================
// Constants
// ============================================================

let MangaStateReading = "reading"
let MangaStateIgnore = "ignore"
let MangaStateUnknown = "unknown"

let mangaParkVer52LatestUrlRegex = /mangapark\.net/

const PULSE_STYLE_ID = "manga-trash-pulse-style"
const PULSE_CLASS = "manga-trash-pulse-green"
const PULSE_KEYFRAMES_NAME = "mangaTrashPulseGreen"
const FALLBACK_GREEN_RGB = [46, 204, 113]

// ============================================================
// Config
// ============================================================
// Filled in via getConfigs() at startup, then read off `window`
// by the rest of the script. DEFAULT_CONFIG guarantees every
// field is defined even if GM storage is empty or missing keys
// (e.g. first install, or a config schema change).

const DEFAULT_CONFIG = {
    Green: "#2ecc71",
    Red: "#e74c3c",

    ReadButtonFirst: false,
    LoadMoreThreshold: 800,

    ReadButtonWidth: "60px",
    ReadButtonTextColor: "#fff",
    ReadButtonBackground: "#2ecc71",
    ReadButtonText: "Read",

    IgnoreButtonWidth: "60px",
    IgnoreButtonHeight: "24px",
    IgnoreButtonTextColor: "#fff",
    IgnoreButtonBackground: "#e74c3c",
    IgnoreButtonOpacity: 0.85,
    IgnoreButtonText: "Ignore",

    UndoButtonText: "Undo",

    MangaImageHeight: "auto",
    BorderRadius: "6px",

    hiddenGenres: null
}

async function getConfigs() {
    let storedConfig = await gmGet("config")
    let hasStoredConfig = storedConfig && typeof storedConfig === "object"
    let config = Object.assign({}, DEFAULT_CONFIG, hasStoredConfig ? storedConfig : {})

    window.Green = config.Green
    window.Red = config.Red

    window.ReadButtonFirst = config.ReadButtonFirst
    window.LoadMoreThreshold = config.LoadMoreThreshold

    window.ReadButtonWidth = config.ReadButtonWidth
    window.ReadButtonTextColor = config.ReadButtonTextColor
    window.ReadButtonBackground = config.ReadButtonBackground
    window.ReadButtonText = config.ReadButtonText

    window.IgnoreButtonWidth = config.IgnoreButtonWidth
    window.IgnoreButtonHeight = config.IgnoreButtonHeight
    window.IgnoreButtonTextColor = config.IgnoreButtonTextColor
    window.IgnoreButtonBackground = config.IgnoreButtonBackground
    window.IgnoreButtonOpacity = config.IgnoreButtonOpacity
    window.IgnoreButtonText = config.IgnoreButtonText

    window.UndoButtonText = config.UndoButtonText

    window.MangaImageHeight = config.MangaImageHeight
    window.BorderRadius = config.BorderRadius

    window.hiddenGenres = config.hiddenGenres

    injectPulseStyle(hexToRgb(window.Green))
}

// ============================================================
// Storage (Tampermonkey GM API)
// ============================================================

function gmGet(name) {
    return GM.getValue(name.toLowerCase(), MangaStateUnknown)
}

function gmSet(name, value) {
    GM.setValue(name.toLowerCase(), value)
}

function gmDelete(name) {
    GM.deleteValue(name.toLowerCase())
}

// ============================================================
// Style / highlighting
// ============================================================

/* Turns "#2ecc71" (or "2ecc71") into [46, 204, 113]. Returns null if it can't parse. */
function hexToRgb(hex) {
    if (!hex) return null
    var match = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex.trim())
    if (!match) return null
    return [parseInt(match[1], 16), parseInt(match[2], 16), parseInt(match[3], 16)]
}

/* Injects a soft pulsing-opacity animation for the "reading" highlight. Safe to call multiple times. */
function injectPulseStyle(rgb) {
    if (document.getElementById(PULSE_STYLE_ID)) return

    var [r, g, b] = rgb || FALLBACK_GREEN_RGB
    var style = document.createElement("style")
    style.id = PULSE_STYLE_ID
    style.textContent = `
        @keyframes ${PULSE_KEYFRAMES_NAME} {
            0%, 100% { background-color: rgba(${r}, ${g}, ${b}, 0.1); }
            50% { background-color: rgba(${r}, ${g}, ${b}, 0.4); }
        }
        .${PULSE_CLASS} {
            animation: ${PULSE_KEYFRAMES_NAME} 2.4s ease-in-out infinite;
        }
    `
    appendToHead(style)
}

/* True on manga title/detail pages (e.g. comix.to/title/...), where the
   reading highlight should stay solid instead of pulsing. */
function isTitlePage() {
    return /\/title(\/|$)/.test(window.location.pathname)
}

/* Applies the visual state (reading / ignore / neutral) to an element.
   Reading pulses softly via CSS animation on listing pages; on title
   pages it stays a solid green so it doesn't distract while reading. */
function applyHighlight(element, state) {
    var $el = $(element)
    $el.css({
        "position": "relative",
        "border-radius": window.BorderRadius
    })
    $el.removeClass(PULSE_CLASS)

    if (state == MangaStateReading) {
        if (isTitlePage()) {
            $el.css("background-color", window.Green)
        } else {
            $el.css("background-color", "")
            $el.addClass(PULSE_CLASS)
        }
    } else if (state == MangaStateIgnore) {
        $el.css("background-color", window.Red)
    } else {
        $el.css("background-color", "transparent")
    }
}

// ============================================================
// Buttons
// ============================================================
// "Read" and "Ignore" buttons are structurally identical - only
// the label/color/storage-state differ - so both are driven by
// one addStateButton() using this per-state config.

const STATE_BUTTON_CONFIG = {
    [MangaStateReading]: {
        textKey: "ReadButtonText",
        textColorKey: "ReadButtonTextColor",
        backgroundKey: "ReadButtonBackground",
        positionRight: () => !window.ReadButtonFirst
    },
    [MangaStateIgnore]: {
        textKey: "IgnoreButtonText",
        textColorKey: "IgnoreButtonTextColor",
        backgroundKey: "IgnoreButtonBackground",
        positionRight: () => window.ReadButtonFirst
    }
}

function buttonTemplate(textColor, backgroundColor, position) {
    return {
        "color": textColor,
        "background": backgroundColor,
        "height": window.IgnoreButtonHeight,
        "width": window.IgnoreButtonWidth,
        "position": "absolute",
        "right": position ? 0 : window.ReadButtonWidth,
        "opacity": window.IgnoreButtonOpacity,
        "border-radius": window.BorderRadius,
        "border": "0"
    }
}

function addStateButton(mangaTitle, backgroundElement, buttonElement, state) {
    var config = STATE_BUTTON_CONFIG[state]

    var existing = $(backgroundElement).find(`button.${state}`)
    if (existing.length != 0) existing.remove()

    var button = document.createElement("button")
    button.className = state
    button.textContent = window[config.textKey]

    gmGet(mangaTitle).then(function(storedState) {
        button.textContent = (storedState == state ? window.UndoButtonText : window[config.textKey])
    })

    button.addEventListener("click", function(e) {
        e.stopPropagation();
        e.preventDefault();
        if (this.textContent == window[config.textKey]) {
            this.textContent = window.UndoButtonText
            gmSet(mangaTitle, state)
            applyHighlight(backgroundElement, state)
        } else {
            this.textContent = window[config.textKey]
            gmDelete(mangaTitle)
            applyHighlight(backgroundElement, MangaStateUnknown)
        }
    }, false)

    $(button).css(buttonTemplate(window[config.textColorKey], window[config.backgroundKey], config.positionRight()))
    buttonElement.appendChild(button)
}

// ============================================================
// Shared list / title processing
// ============================================================
// Used by both site integrations below to wire up highlighting
// and buttons for a single manga card or title-page header.

function base_process_latest(mangaTitle, backgroundElement, buttonElement) {
    gmGet(mangaTitle).then(function(state) {
        if (state == MangaStateIgnore) {
            var url = window.location.href
            Comix.urlRegex.test(url) ? $(backgroundElement).hide() : backgroundElement.remove()
            return
        }

        applyHighlight(backgroundElement, state)
        $(backgroundElement).css({"padding": "10px"})
        addStateButton(mangaTitle, backgroundElement, buttonElement, MangaStateIgnore)
        addStateButton(mangaTitle, backgroundElement, buttonElement, MangaStateReading)

        $(buttonElement).closest('img').css({
            "height": window.MangaImageHeight,
            "width": "unset",
            "max-width": "unset"
        })
    });
}

function addToTitle(mangaTitle, backgroundElement, buttonElement) {
    gmGet(mangaTitle).then(function(state) {
        applyHighlight(backgroundElement, state)
        addStateButton(mangaTitle, backgroundElement, buttonElement, MangaStateIgnore)
        addStateButton(mangaTitle, backgroundElement, buttonElement, MangaStateReading)
    })
}

// ============================================================
// Infinite scroll
// ============================================================

function loadMore() {
    var loadMoreButton = $("button:contains(\"Load More\")")
    if (loadMoreButton.length != 0 && !loadMoreButton.attr("class").includes("disabled")) {
        loadMoreButton.click()
    }

    var zinmangaLoadMoreButton = $(".load-title")
    if (zinmangaLoadMoreButton.length != 0) zinmangaLoadMoreButton.click()
}

function onScroll() {
    $(window).scroll(function() {
        var distanceToBottom = $(document).height() - ($(window).height() + $(this).scrollTop())
        if (distanceToBottom < window.LoadMoreThreshold * 5) loadMore()
    })
}

// ============================================================
// Keyboard
// ============================================================

function disable_arrows() {
    $( document ).ready(function() {
        window.addEventListener("keyup", function(event) {
            if (event.metaKey && (event.keyCode == 39 || event.keyCode == 37)){
                event.stopImmediatePropagation();
            }
        }, true);

        document.onkeyup=function(keyup){
            if ((keyup.key === "ArrowRight") || (keyup.key === "ArrowLeft")) {
                keyup.cancelBubble = true;
                keyup.preventDefault();
                return false;
            }
        };
    })
}

// ============================================================
// Site: ZinManga
// ============================================================

const ZinManga = {
    urlRegex: /zinmanga\.net\/?$/,
    detailsUrlRegex: /zinmanga\.net\/manga\//,

    frontpage: function() {
        function process(element) {
            var mangaTitle = $(element).find('a').text()
            var backgroundElement = $(element).parent().parent()[0]
            base_process_latest(mangaTitle, backgroundElement, backgroundElement)
        }

        $(document).arrive("div.post-title", process)
    },

    title: function() {
        var mangaTitle = $('div.post-title').find('h1').text()
        var itemElement = $('div.tab-summary')[0]
        $(document).arrive('div.post-status', function() {
            addToTitle(mangaTitle, itemElement, $(this)[0])
        })
    }
};

// ============================================================
// Site: Comix
// ============================================================

// ============================================================
// Comix: cumulative Latest Updates + infinite scroll
// ============================================================

function findComixLatestSection() {
    return Array.from(document.querySelectorAll("section.section"))
        .find(section => section.querySelector("h2.section__title")
            ?.textContent.trim() === "Latest Updates");
}

function enableComixInfiniteUpdates(processCardTitle) {
    const SETTLE_MS = 150;
    const NEXT_TIMEOUT_MS = 20000;
    const AUTO_DELAY_MS = 350;
    // Start loading the next page before its Next button is visible.
    const PRELOAD_DISTANCE = 1600;
    const SCROLL_SETTLE_MS = 1200;
    const FLOATING_FILTER_BOTTOM = 24; // px
    const FLOATING_FILTER_RIGHT = 24;  // px
    const SCROLL_LOCK = "data-manga-trash-scroll-lock";
    const OWN_GRID = "data-manga-trash-feed";
    const NATIVE_GRID = "data-manga-trash-native-grid";

    const style = document.createElement("style");
    style.textContent = `
        [${NATIVE_GRID}],
        [${OWN_GRID}][data-feed-ready] ~ .grid-updates:not([${OWN_GRID}]) {
            display: none !important;
        }
        html:has([${OWN_GRID}][data-feed-ready]),
        html:has([${OWN_GRID}][data-feed-ready]) body {
            overflow-anchor: none !important;
        }
        html[${SCROLL_LOCK}], html[${SCROLL_LOCK}] body {
            scroll-behavior: auto !important;
        }

        /* Homepage only: remove the right column from the visual layout.
           Leave the site's managed DOM intact to avoid renderer conflicts. */
        main.layout.layout--top:has(> .main-col [${OWN_GRID}]) {
            grid-template-columns: minmax(0, 1fr) !important;
        }
        main.layout.layout--top:has(> .main-col [${OWN_GRID}]) > .side-col {
            display: none !important;
        }
        main.layout.layout--top:has(> .main-col [${OWN_GRID}]) > .main-col {
            grid-column: 1 / -1 !important;
            flex: 1 1 auto !important;
            width: 100% !important;
            max-width: none !important;
            min-width: 0 !important;
        }

        /* Float the original Hot/New tablist, not a cloned control.
           Native event handlers and active-tab styling are preserved. */
        section.section:has(> [${OWN_GRID}]) > .section__header
            .filter-group[role="tablist"] {
            position: fixed !important;
            inset: auto max(${FLOATING_FILTER_RIGHT}px, env(safe-area-inset-right))
                max(${FLOATING_FILTER_BOTTOM}px, env(safe-area-inset-bottom)) auto !important;
            z-index: 1000 !important;
            margin: 0 !important;
            display: flex !important;
            align-items: center !important;
            gap: 4px;
            padding: 6px !important;
            border: 1px solid color-mix(in srgb, CanvasText 20%, Canvas) !important;
            border-radius: 12px !important;
            background: Canvas !important;
            color: CanvasText !important;
            box-shadow: 0 4px 18px rgb(0 0 0 / 25%);
        }
        section.section:has(> [${OWN_GRID}]) > .section__header
            .filter-group[role="tablist"] > button.filter-btn {
            min-height: 36px;
            padding-inline: 16px;
            white-space: nowrap;
        }
    `;
    appendToHead(style);

    let state = null;
    let frame = 0;
    let observedNext = null;
    let autoTimer = 0;
    let settleTimer = 0;
    let timeoutTimer = 0;
    let filterTimer = 0;
    let scrollLock = null;
    let scrollReleaseTimer = 0;

    // Keep the position from before Next was clicked, including delayed
    // site scrolling and layout changes after the new cards were appended.
    function releaseScrollLock() {
        clearTimeout(scrollReleaseTimer);
        scrollReleaseTimer = 0;
        if (!scrollLock) return;
        scrollLock = null;
        document.documentElement.removeAttribute(SCROLL_LOCK);
        schedule();
    }

    function beginScrollLock() {
        releaseScrollLock();
        scrollLock = { top: window.scrollY };
        document.documentElement.setAttribute(SCROLL_LOCK, "");
    }

    function restoreScrollPosition() {
        if (!scrollLock || location.pathname !== "/") return;
        const scroller = document.scrollingElement || document.documentElement;
        const maxTop = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
        const top = Math.min(scrollLock.top, maxTop);
        if (Math.abs(window.scrollY - top) > 1) {
            window.scrollTo({ top, behavior: "instant" });
        }
    }

    function finishScrollLock() {
        if (!scrollLock) return;
        restoreScrollPosition();
        clearTimeout(scrollReleaseTimer);
        scrollReleaseTimer = setTimeout(() => {
            restoreScrollPosition();
            releaseScrollLock();
        }, SCROLL_SETTLE_MS);
    }

    const intersection = new IntersectionObserver(schedule, {
        rootMargin: `0px 0px ${PRELOAD_DISTANCE}px 0px`,
        threshold: 0
    });

    function schedule() {
        if (!frame) frame = requestAnimationFrame(sync);
    }

    function findNext(section) {
        return Array.from(section.querySelectorAll(".pager button.pager__btn"))
            .find(button => button.textContent.trim() === "Next") || null;
    }

    function isNearViewport(button) {
        if (!button || !button.isConnected) return false;
        const rect = button.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0 &&
            rect.bottom > 0 &&
            rect.top <= window.innerHeight + PRELOAD_DISTANCE &&
            rect.right > 0 && rect.left < window.innerWidth;
    }

    function isEnabled(button) {
        return button && !button.disabled &&
            button.getAttribute("aria-disabled") !== "true";
    }

    function watchNext(button) {
        if (button === observedNext) return;
        if (observedNext) intersection.unobserve(observedNext);
        observedNext = button;
        if (button) intersection.observe(button);
    }

    function stopPending() {
        clearTimeout(timeoutTimer);
        if (state) state.pending = false;
    }

    function finishFilterSwitch() {
        clearTimeout(filterTimer);
        filterTimer = 0;
        if (state) state.filterSwitch = false;
    }

    function runQueuedTab() {
        if (!state?.queuedTab) return;
        const label = state.queuedTab;
        state.queuedTab = null;
        const button = Array.from(state.section.querySelectorAll(".filter-group button.filter-btn"))
            .find(tab => tab.textContent.trim() === label);
        if (isEnabled(button) && button.getAttribute("aria-selected") !== "true") {
            button.click();
        }
    }

    function teardown() {
        finishFilterSwitch();
        clearTimeout(autoTimer);
        autoTimer = 0;
        clearTimeout(settleTimer);
        stopPending();
        releaseScrollLock();
        watchNext(null);
        if (state) {
            state.feed.remove();
            state.native?.removeAttribute(NATIVE_GRID);
        }
        state = null;
    }

    function nativeCards(grid) {
        return grid ? Array.from(grid.children).filter(card =>
            card.matches("a.card[href]") && card.querySelector(".card__title")) : [];
    }

    function pageKey(cards) {
        // Ignore userscript-added buttons/styles and relative timestamps.
        return JSON.stringify(cards.map(card => [
            card.getAttribute("href"),
            card.querySelector(".card__ch")?.textContent.trim()
        ]));
    }

    function appendCards(cards, reset) {
        if (reset) {
            state.feed.replaceChildren();
            state.seen.clear();
        }

        const fragment = document.createDocumentFragment();
        const added = [];

        for (const original of cards) {
            const href = new URL(original.getAttribute("href"), location.href).pathname;
            if (state.seen.has(href)) continue;
            state.seen.add(href);

            // Clone instead of moving the website's framework-owned elements.
            const card = original.cloneNode(true);
            card.querySelectorAll("button.ignore, button.reading, .card__menu")
                .forEach(node => node.remove());
            card.classList.remove(PULSE_CLASS);
            card.removeAttribute("style");
            fragment.appendChild(card);
            added.push(card);
        }

        state.feed.appendChild(fragment);
        for (const card of added) {
            processCardTitle(card.querySelector(".card__title"));
        }
    }

    function scheduleAuto(next) {
        if (!isNearViewport(next)) {
            clearTimeout(autoTimer);
            autoTimer = 0;
            if (state.pauseUntilOut) {
                state.pauseUntilOut = false;
                state.autoPaused = false;
            }
            return;
        }

        if (state.pending || state.filterSwitch || state.queuedTab || scrollLock || state.autoPaused || autoTimer || !isEnabled(next)) return;
        autoTimer = setTimeout(() => {
            autoTimer = 0;
            if (!state || state.pending || state.filterSwitch || state.queuedTab || scrollLock || state.autoPaused) return;
            const button = findNext(state.section);
            if (isNearViewport(button) && isEnabled(button)) button.click();
        }, AUTO_DELAY_MS);
    }

    function sync() {
        frame = 0;
        const section = location.pathname === "/" ? findComixLatestSection() : null;
        if (state && state.section !== section) teardown();
        if (!section) return;
        restoreScrollPosition();

        const native = section.querySelector(`.grid-updates:not([${OWN_GRID}])`);
        if (!state) {
            if (!native) return;
            const feed = document.createElement("div");
            feed.className = native.className;
            feed.setAttribute(OWN_GRID, "");
            state = {
                section, native: null, feed, seen: new Set(),
                key: null, candidate: null, changedAt: 0,
                pending: false, autoPaused: false, pauseUntilOut: false,
                filterSwitch: false, queuedTab: null
            };
        }

        if (native && (state.native !== native || !state.feed.isConnected)) {
            state.native?.removeAttribute(NATIVE_GRID);
            state.native = native;
            native.before(state.feed);
        }

        const cards = nativeCards(native);
        const key = pageKey(cards);

        if (cards.length && key !== state.key) {
            // Allow a framework render to finish before recording its new page.
            if (state.candidate !== key) {
                state.candidate = key;
                state.changedAt = performance.now();
            }
            const remaining = SETTLE_MS - (performance.now() - state.changedAt);
            if (remaining > 0) {
                clearTimeout(settleTimer);
                settleTimer = setTimeout(schedule, remaining + 10);
                return;
            }

            const append = state.pending;
            const switchedTab = state.filterSwitch;
            appendCards(cards, !append);
            state.key = key;
            state.candidate = null;
            state.feed.setAttribute("data-feed-ready", "");
            stopPending();

            if (append) finishScrollLock();
            if (switchedTab) {
                finishFilterSwitch();
                // The newly selected feed starts at its first page.
                state.section.scrollIntoView({ block: "start", behavior: "instant" });
            }
            runQueuedTab();
        } else if (cards.length) {
            state.candidate = null;
        }

        // Leave the website's grid mounted, but display only our cumulative grid.
        if (state.key !== null && native && !native.hasAttribute(NATIVE_GRID)) {
            native.setAttribute(NATIVE_GRID, "");
        }

        const next = findNext(section);
        watchNext(next);
        if (state.key !== null && cards.length) scheduleAuto(next);
    }

    // The website itself handles all requests. Both Next buttons work.
    document.addEventListener("click", event => {
        if (!state || !(event.target instanceof Element)) return;
        const button = event.target.closest("button");
        if (!button || !state.section.contains(button)) return;

        const isNext = button === findNext(state.section) ||
            button.matches('.nav-btn[aria-label="Next"]');
        const isPrevious = button.matches('.nav-btn[aria-label="Previous"]') ||
            (button.matches(".pager__btn") && button.textContent.trim() === "Previous");
        const isHotNew = button.matches(".filter-group button.filter-btn") &&
            ["Hot", "New"].includes(button.textContent.trim());
        const isFilter = button.matches(".filter-btn") ||
            !!button.closest('[role="menuitem"], [role="menuitemcheckbox"], [role="menuitemradio"]');

        if (isHotNew) {
            clearTimeout(autoTimer);
            autoTimer = 0;
            const label = button.textContent.trim();

            if (state.pending) {
                // Finish any in-flight Next request before switching feeds.
                state.queuedTab = button.getAttribute("aria-selected") === "true" ? null : label;
                event.preventDefault();
                event.stopImmediatePropagation();
                return;
            }
            if (!isEnabled(button) || button.getAttribute("aria-selected") === "true") return;

            releaseScrollLock();
            state.filterSwitch = true;
            state.autoPaused = false;
            state.pauseUntilOut = false;
            clearTimeout(filterTimer);
            filterTimer = setTimeout(() => {
                finishFilterSwitch();
                schedule();
            }, NEXT_TIMEOUT_MS);
            return; // Let Comix's own tab click handler run.
        }

        if (isNext) {
            if (state.pending || state.filterSwitch) {
                event.preventDefault();
                event.stopImmediatePropagation();
                return;
            }
            if (!isEnabled(button)) return;
            clearTimeout(autoTimer);
            autoTimer = 0;
            state.pending = true;
            beginScrollLock();
            state.autoPaused = false;
            state.pauseUntilOut = false;
            timeoutTimer = setTimeout(() => {
                if (!state?.pending) return;
                stopPending();
                releaseScrollLock();
                state.autoPaused = true;
                console.warn("[Comix] Next page did not arrive; click Next to retry.");
                runQueuedTab();
            }, NEXT_TIMEOUT_MS);
        } else if (isPrevious || isFilter) {
            finishFilterSwitch();
            state.queuedTab = null;
            clearTimeout(autoTimer);
            autoTimer = 0;
            stopPending();
            releaseScrollLock();
            state.autoPaused = isPrevious;
            state.pauseUntilOut = isPrevious;
        }
    }, true);

    const observer = new MutationObserver(schedule);
    observer.observe(document.documentElement, {
        childList: true, subtree: true, characterData: true,
        attributes: true, attributeFilter: ["href", "disabled", "aria-disabled", "aria-selected"]
    });

    // Real scrolling input immediately releases the lock so the user can
    // freely continue scrolling while the request is running.
    for (const event of ["wheel", "touchstart", "touchmove", "pointerdown"]) {
        window.addEventListener(event, releaseScrollLock, {
            passive: true, capture: true
        });
    }
    window.addEventListener("keydown", event => {
        if (["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "].includes(event.key)) {
            releaseScrollLock();
        }
    }, { passive: true, capture: true });

    window.addEventListener("scroll", () => {
        restoreScrollPosition();
        schedule();
    }, { passive: true });
    window.addEventListener("resize", schedule, { passive: true });
    window.addEventListener("popstate", schedule);
    schedule();
}

const Comix = {
    urlRegex: /comix.[^\/]+/,
    titleUrlRegex: /comix.[^\/]+\/title/,

    frontpage: function() {
        const bannerSelector = [
            'img[alt="Gotaku"]',
            'img[src*="gotaku-banner"]',
            'a.home-banner[href*="gotaku.to"]'
        ].join(", ");

        // Remove existing banners.
        $(bannerSelector).remove();

        // Remove dynamically loaded banners.
        $(document).arrive(bannerSelector, function() {
            $(this).remove();
        });

        const processedCards = new WeakSet();

        function process(element) {
            if (!element || Comix.titleUrlRegex.test(window.location.href)) return;

            const backgroundElement = element.closest("a.card");
            if (!backgroundElement || processedCards.has(backgroundElement)) return;

            // Latest Updates is rendered by the cumulative grid; leave the
            // site's native grid alone so it can paginate without interference.
            const grid = backgroundElement.closest(".grid-updates");
            if (grid && !grid.hasAttribute("data-manga-trash-feed") &&
                grid.closest("section.section") === findComixLatestSection() &&
                location.pathname === "/") return;

            processedCards.add(backgroundElement);
            base_process_latest(element.textContent.trim(), backgroundElement, backgroundElement);
        }

        function removeSection() {
            if (["Most Recent Popular", "Reading History", "Most Follows · New Comics", "User Collections", "Recommended for you"].includes($(this).text())) {
                $(this).closest("section.section").remove();
            }
        }

        $(document).arrive("h2.section__title", removeSection);
        $("h2.section__title").each(removeSection);

        $(document).arrive("div.card__title", process);
        $("div.card__title").each(function() { process(this); });

        $(document).arrive("div.card__menu", function() {
            $(this).remove();
        });
        $("div.card__menu").remove();

        enableComixInfiniteUpdates(process);

    },

    title: function() {
        function processTitle() {
            var mangaTitle = $(this).text()
            var backgroundElement = $(this).closest('div.mpage__hero-inner')[0]
            if (backgroundElement) addToTitle(mangaTitle, backgroundElement, backgroundElement)
        }
        $(document).arrive('h1.mpage__title', processTitle);
        $('h1.mpage__title').each(processTitle);

        function processReader() {
            var mangaTitle = $(this).text()
            var backgroundElement = $(this).closest('header.rpage-header')[0]
            var buttonElement = $('div.rpage-bottombar__controls')[0]

            if (backgroundElement && buttonElement) addToTitle(mangaTitle, backgroundElement, buttonElement)
        }
        $(document).arrive('span.rpage-header__title', processReader);
        $('span.rpage-header__title').each(processReader);
    }
};

function switchComixDomain() {
    const domains = ["comix.li", "comix.st", "comix.ws", "comix.to"];

    const warningTexts = [
        "Domains can get blocked by your network or taken down without warning. This page always lists every working official Comix domain, so you are never more than one tap away from your library.",
        "Our server is currently undergoing maintenance."
    ];

    const RETRY_KEY = "comix_domain_retry_count";
    const BASE_DELAY = 1000;
    const MAX_DELAY = 60000;
    const SUCCESS_DELAY = 10000;

    const url = new URL(window.location.href);

    const currentIndex = domains.indexOf(url.hostname);

    if (currentIndex === -1) return;

    let redirecting = false;
    let successTimer;

    async function checkPage() {
        if (redirecting) return;

        const pageText = (document.body?.innerText || "")
            .replace(/\s+/g, " ");

        if (warningTexts.some(text => pageText.includes(text))) {
            redirecting = true;

            clearTimeout(successTimer);
            observer.disconnect();

            const retryCount = await GM.getValue(RETRY_KEY, 0);

            const delay = retryCount === 0
                ? 0
                : Math.min(
                    BASE_DELAY * Math.pow(2, retryCount),
                    MAX_DELAY
                );

            await GM.setValue(RETRY_KEY, retryCount + 1);

            let nextIndex = (currentIndex + 1) % domains.length;

            // Skip comix.to during retries.
            if (domains[nextIndex] === "comix.to") {
                nextIndex = (nextIndex + 1) % domains.length;
            }
            url.hostname = domains[nextIndex];

            console.log(
                `[Comix] Retry #${retryCount + 1}: ` +
                `Switching to ${url.hostname} in ${delay / 1000}s`
            );

            setTimeout(() => {
                window.location.replace(url.href);
            }, delay);
        }
    }

    const observer = new MutationObserver(checkPage);

    observer.observe(document.documentElement, {
        childList: true,
        subtree: true,
        characterData: true
    });

    // Reset retry count after 10 seconds without errors.
    successTimer = setTimeout(async () => {
        if (!redirecting && document.body?.innerText.trim()) {
            await GM.deleteValue(RETRY_KEY);
        }
    }, SUCCESS_DELAY);

    checkPage();
}

function appendToHead(element) {
    if (document.head) {
        document.head.appendChild(element);
        return;
    }

    const observer = new MutationObserver(() => {
        if (document.head) {
            observer.disconnect();
            document.head.appendChild(element);
        }
    });

    observer.observe(document, {
        childList: true,
        subtree: true
    });
}

// ============================================================
// Bootstrap
// ============================================================

(function() {
    (async () => {
        // Preserve the existing ZinManga startup timing. Comix now scans
        // existing elements as well as future arrivals, so it can safely
        // await configuration before processing or cloning the first page.
        const configsReady = getConfigs();

        var url = window.location.href
        if (ZinManga.urlRegex.test(url)) {
            ZinManga.frontpage()
            onScroll()
        } else if (ZinManga.detailsUrlRegex.test(url)) {
            ZinManga.title()
        } else if (mangaParkVer52LatestUrlRegex.test(url)) {
            window.location.href = "https://comix.li/"
        } else if (Comix.urlRegex.test(url)) {
            switchComixDomain()
            await configsReady;
            Comix.frontpage()
            Comix.title()
        }
    })();
})()
