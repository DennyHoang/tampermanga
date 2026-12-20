// ==UserScript==
// @name         Manga Trash Genre Filter
// @namespace    http://tampermonkey.net/
// @version      0.4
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

        function process(element) {
            if (Comix.titleUrlRegex.test(window.location.href)) return

            var mangaTitle = $(element).text()
            var backgroundElement = $(element).closest('a.card')[0]
            base_process_latest(mangaTitle, backgroundElement, backgroundElement)
        }

        $(document).arrive("h2.section__title", function() {
            if (["Most Recent Popular", "Reading History", "Most Follows · New Comics", "User Collections", "Recommended for you"].includes($(this).text())) {
                $(this).closest("section.section").remove()
            }
        })

        $(document).arrive("div.card__title", process);
        $(document).arrive("div.card__menu", function() {
            $(this).remove()
        });
    },

    title: function() {
        $(document).arrive('h1.mpage__title', function() {
            var mangaTitle = $(this).text()
            var backgroundElement = $(this).closest('div.mpage__hero-inner')[0]
            addToTitle(mangaTitle, backgroundElement, backgroundElement)
        })

        $(document).arrive('span.rpage-header__title', function() {
            var mangaTitle = $(this).text()
            var backgroundElement = $(this).closest('header.rpage-header')[0]
            var buttonElement = $('div.rpage-bottombar__controls')[0]

            addToTitle(mangaTitle, backgroundElement, buttonElement)
        })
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
        // Intentionally not awaited: getConfigs() already sequences its own
        // internal work correctly (injectPulseStyle runs after window.Green
        // is set, inside getConfigs() itself). Awaiting it here would delay
        // registering the arrive() watchers below until after GM.getValue()
        // resolves - by which time the page's own elements (h2.section__title,
        // div.card__menu, etc.) may have already rendered and arrive() only
        // fires for elements added *after* it's registered, so the genre
        // filtering would silently stop working.
        getConfigs();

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
            Comix.frontpage()
            Comix.title()
        }
    })();
})()
