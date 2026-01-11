// ==UserScript==
// @name         Manga Trash Genre Filter
// @namespace    http://tampermonkey.net/
// @version      0.1
// @description  try to take over the world!
// @author       You
// @match        https://mangapark.net/latest*
// @match        https://mangapark.net/v5x-latest*
// @match        https://mangapark.net/manga*
// @match        https://mangapark.net/comic/*
// @match        https://mangapark.net/chapter/*
// @match        https://mangapark.net/title/*
// @match        https://www.zinmanga.net/*
// @match        https://comix.to/*
// @require      https://code.jquery.com/jquery-3.7.1.js
// @require      https://raw.githubusercontent.com/uzairfarooq/arrive/master/minified/arrive.min.js
// @grant        GM.setValue
// @grant        GM.getValue
// @grant        GM.deleteValue
// ==/UserScript==

/* globals jQuery, $, waitForKeyElements */

/* Constants */
let MangaStateReading = "reading"
let MangaStateIgnore = "ignore"
let MangaStateUnknown = "unknown"

let mangaParkVer52 = "5.2"
let mangaParkVer51 = "5.1"
let mangaParkVer3x = "3.x"

let mangaParkVer52LatestUrlRegex = /mangapark\.net\/latest/
let mangaParkVer52DetailUrlRegex = /mangapark\.net\/title\/[^\/]*[^\/]+/
let mangaParkVer52ChapterUrlRegex = /mangapark\.net\/title[^\/]*\//

let comixUrlRegex = /comix.to\/home/
let comixTitleUrlRegex = /comix.to\/title/

let zinmangaUrlRegex = /zinmanga\.net\/?$/
let zinmangaDetailsUrlRegex = /zinmanga\.net\/manga\//

let mangaParkVer51LatestUrlRegex = /mangapark\.net\/v5x-latest/

let mangaParkVer3xLatestUrlRegex = /mangapark\.net\/v3x/
let mangaParkVer3xDetailUrlRegex = /mangapark\.net\/comic/

/* User Configuration */

function javaReset() {
    javascript: (function(e, s) {
        e.src = s
        e.onload = function() {
            jQuery.noConflict()
        }
        document.head.appendChild(e)
    })(document.createElement("script"), "//code.jquery.com/jquery-latest.min.js")

    jQuery(document).ready(function() {
        //
    })
}

function javaReset2() {
    var jq = document.createElement('script');
    jq.src = "https://code.jquery.com/jquery-3.7.1.js";
    document.getElementsByTagName('head')[0].appendChild(jq);
    // ... give time for script to load, then type (or see below for non wait option)
    jQuery.noConflict();
}

function sleep(time) {
    return new Promise((resolve) => setTimeout(resolve, time))
}

function gmGet(name) {
    return GM.getValue(name.toLowerCase(), MangaStateUnknown)
}

function gmSet(name, value) {
    GM.setValue(name.toLowerCase(), value)
}

function gmDelete(name) {
    GM.deleteValue(name.toLowerCase())
}

function addIgnore(mangaTitle, highlightElement) {
    var existing = $(highlightElement).find("button." + MangaStateIgnore)
    if (existing.length != 0) {
        existing.remove()
    }

    var button = document.createElement("button")
    button.className = MangaStateIgnore
    button.textContent = window.IgnoreButtonText

    gmGet(mangaTitle).then(function(state) {
        switch (state) {
            case MangaStateIgnore:
                button.textContent = window.UndoButtonText
                break
            default:
                button.textContent = window.IgnoreButtonText
        }
    })

    button.addEventListener("click", function() {
        if (this.textContent == window.IgnoreButtonText) {
            this.textContent = window.UndoButtonText
            gmSet(mangaTitle, MangaStateIgnore)
            highlightElement.style.background = window.Red
        } else {
            this.textContent = window.IgnoreButtonText
            gmDelete(mangaTitle)
            highlightElement.style.background = "none"
        }
    }, false)

    $(button).css({
        "color": window.IgnoreButtonTextColor,
        "background": window.IgnoreButtonBackground,
        "height": window.IgnoreButtonHeight,
        "width": window.IgnoreButtonWidth,
        "position": "absolute",
        "right": window.ReadButtonFirst ? 0 : window.ReadButtonWidth,
        "opacity": window.IgnoreButtonOpacity,
    })

    highlightElement.appendChild(button)
}

function addReading(mangaTitle, highlightElement) {
    (async () => {
        var existing = $(highlightElement).find("button." + MangaStateReading)
        if (existing.length != 0) {
            existing.remove()
        }

        var button = document.createElement("button")
        button.className = MangaStateReading

        gmGet(mangaTitle).then(function(state) {
            switch (state) {
                case MangaStateReading:
                    button.textContent = window.UndoButtonText
                    break
                default:
                    button.textContent = window.ReadButtonText
            }
        })

        button.addEventListener("click", function() {
            if (this.textContent == window.ReadButtonText) {
                this.textContent = window.UndoButtonText
                gmSet(mangaTitle, "reading")
                highlightElement.style.background = window.Green
            } else {
                this.textContent = window.ReadButtonText
                gmDelete(mangaTitle)
                highlightElement.style.background = "none"
            }
        }, false)

        $(button).css({
            "color": window.ReadButtonTextColor,
            "background": window.ReadButtonBackground,
            "height": window.ReadButtonHeight,
            "width": window.ReadButtonWidth,
            "position": "absolute",
            "right": window.ReadButtonFirst ? window.IgnoreButtonWidth : 0,
            "opacity": window.ReadButtonOpacity,
        })

        highlightElement.appendChild(button)
    })();
}

function loadMore() {
    var loadMoreButton = $("button:contains(\"Load More\")")

    if (loadMoreButton.length != 0 && !loadMoreButton.attr("class").includes("disabled")) {
        loadMoreButton.click()
    }

    var zinmangaLoadMoreButton = $(".load-title")
    if (zinmangaLoadMoreButton.length != 0) {
        zinmangaLoadMoreButton.click()
    }
}

function onScroll() {
    $(window).scroll(function() {
        var distanceToBottom = $(document).height() - ($(window).height() + $(this).scrollTop())
        if (distanceToBottom < window.LoadMoreThreshold * 5) {
            loadMore()
        }
    })
}

function addHiddenDiv() {
    console.log(window.hiddenGenres != null)
    if (window.hiddenGenres != null) {
        var hiddenDiv = document.createElement("div");
        hiddenDiv.id = 'hidden';
        $(hiddenDiv).css({
            "position": "fixed",
            "top": "0px",
            "left": "15%",
            "right": "15%",
            "color": "white",
            "background": "#181818",
            "width": "70%",
            "height": "100%",
            "visibility": "hidden",
            "z-index": 1000,
            "margin": "auto",
            "overflow": "auto",
            "scrollbar-width": "none"
        });

        if ($('#app-wrapper').length != 0) {
            $('#app-wrapper').prepend(hiddenDiv);
        }
    }
}

function addUnhideButton() {
    if (window.hiddenGenres != null) {
        var button = document.createElement("button");
        button.addEventListener("click", function() {
            var hiddenDiv = $('#hidden')
            if (hiddenDiv.css("visibility") == "hidden") {
                $('#hidden').css({
                    "visibility": "visible"
                })
            } else {
                $('#hidden').css({
                    "visibility": "hidden"
                })
            }

        }, false);
        $(button).css({
            "position": "fixed",
            "top": "0px",
            "left": "0px",
            "color": "white",
            "background": "none",
            "height": "30px",
            "width": "100px",
            "border": "none"
        });

        if ($('#app-wrapper').length != 0) {
            $('#app-wrapper').prepend(button);
        }
    }
}

function isLatest() {
    var url = window.location.href
    return mangaParkVer52LatestUrlRegex.test(url) || mangaParkVer51LatestUrlRegex.test(url)
}

function isDetailPage() {
    var url = window.location.href
    return mangaParkVer52DetailUrlRegex.test(url) || mangaParkVer3xDetailUrlRegex.test(url)
}

function mangaParkVersion() {
    var url = window.location.href

    if (mangaParkVer52LatestUrlRegex.test(url) || mangaParkVer52DetailUrlRegex.test(url)) {
        return mangaParkVer52
    }

    if (mangaParkVer51LatestUrlRegex.test(url)) {
        return mangaParkVer51
    }

    if (mangaParkVer3xLatestUrlRegex.test(url) || mangaParkVer3xDetailUrlRegex.test(url)) {
        return mangaParkVer3x
    }

    alert("Unsupported Page: " + url)

    return mangaParkVer52
}

function manga_details_title() {
    var mangaTitle = ""

    if (mangaParkVersion() == mangaParkVer3x) {
        return $("h3 > a").text()
    }

    if (mangaParkVersion() == mangaParkVer52) {
        return $("div > h3 > a")[0].innerText
    }

    return mangaTitle
}

// outerElement is the element that will be removed if it considered Ignore
// itemElement is where the read/ignore buttons will be appended to
function base_process_latest(mangaTitle, outerElement, itemElement) {
    gmGet(mangaTitle).then(function(state) {
        if (state == MangaStateIgnore) {
            var url = window.location.href

            if (comixUrlRegex.test(url)) {
                $(outerElement).hide()
            } else {
                outerElement.remove()
            }
            return
        }

        if (state == MangaStateReading) {
            $(itemElement).css({"background-color": window.Green, "position": "relative" })
            $(itemElement).find('h3 > a > span').css({"color": window.MangaTitleReadingColor})
        } else {
            $(itemElement).css({"position": "relative" })
        }

        addIgnore(mangaTitle, itemElement)
        addReading(mangaTitle, itemElement)

        $(itemElement).find('img').css({
            "height": window.MangaImageHeight,
            "width": "unset",
            "max-width": "unset"
        })
    });
}

function process_latest(mangaTitle, itemElement) {
    gmGet(mangaTitle).then(function(state) {
        if (state == MangaStateIgnore) {
            itemElement.remove()
            return
        }

        if (state == MangaStateReading) {
            $(itemElement).css({"background-color": window.Green, "position": "relative" })
            $(itemElement).find('h3 > a > span').css({"color": window.MangaTitleReadingColor})
        } else {
            $(itemElement).css({"position": "relative" })
        }

        addIgnore(mangaTitle, itemElement)
        addReading(mangaTitle, itemElement)

        $(itemElement).find('img').css({
            "height": window.MangaImageHeight,
            "width": "unset",
            "max-width": "unset"
        })

        if (window.hiddenGenres != null) {
            var genres = $(itemElement).find('span')
            for (var i = 0; i < genres.length; i++) {
                if (window.hiddenGenres.includes(genres[i].innerText)) {
                    $(itemElement).detach().appendTo('#hidden');
                    break
                }
            }
        }
    })
}

function missing_load_more() {
    sleep(1500).then(() => {
        var loadMoreButton = $("button:contains(\"Load More\")")
        var loadingButton = $("button.btn-block")

        if (loadMoreButton.length == 0 && loadingButton.length == 0) {
            location.reload()
        } else {
            loadMore()
        }
    });
}

function manga_latest() {
    if (!isLatest()) return
    if (mangaParkVersion() !== mangaParkVer52) return

    missing_load_more()
    addHiddenDiv()
    addUnhideButton()
    onScroll()

    var remainingManga = $("div.grid").children()

    for (var i = 0; i < remainingManga.length; i++) {
        let mangaTitle = $(remainingManga[i]).find("h3 > a > span").text()
        if (mangaTitle == "") continue

        let itemElement = remainingManga[i].closest("div")
        process_latest(mangaTitle, itemElement)
    }

    $("main > div").arrive("div.flex.border-b", function() {
        let mangaTitle = $($(this)[0]).find("h3 > a > span").text()
        let itemElement = $(this)[0]

        process_latest(mangaTitle, itemElement)
    })
}

function addToTitle(mangaTitle, itemElement) {
    gmGet(mangaTitle).then(function(state) {
        if (state == MangaStateIgnore) {
            $(itemElement).css({"background-color": window.Red, "position": "relative" })
        } else if (state == MangaStateReading) {
            $(itemElement).css({"background-color": window.Green, "position": "relative" })
            $(itemElement).find('h3').parent().css({"color": window.MangaTitleReadingColor})
        } else {
            $(itemElement).css({"position": "relative" })
        }

        addIgnore(mangaTitle, itemElement)
        addReading(mangaTitle, itemElement)
    })
}

function manga_details() {
    if (!isDetailPage()) return

    if (mangaParkVersion() == mangaParkVer52) {
        var mangaTitle = manga_details_title()
        var itemElement = $('main > div')[0]
        addToTitle(mangaTitle, itemElement)
    }
}

function zinmanga_frontpage() {
    var elements = $('div.page-listing-item').find('div.page-item-detail')
    for (var i = 0; i < elements.length; i++) {
        var element = elements[i];
        var mangaTitle = $(element).find('.post-title').find('a').text()
        base_process_latest(mangaTitle, $(element).parent()[0], element)
    }

    $(".page-content-listing").arrive("div.page-listing-item", function() {
        var elements = $(this).find('div.page-item-detail')
        for (var i = 0; i < elements.length; i++) {
            var element = elements[i];
            var mangaTitle = $(element).find('.post-title').find('a').text()
            base_process_latest(mangaTitle, $(element).parent()[0], element)
        }
    })
}

function zinmanga_title() {
    var mangaTitle = $('div.post-title').find('h1').text()
    var itemElement = $('div.tab-summary')[0]
    addToTitle(mangaTitle, itemElement)
}

function comix_frontpage() {
    var elements = $('a.title')
    for (var i = 0; i < elements.length; i++) {
        var element = elements[i];
        var mangaTitle = $(element).text()
        base_process_latest(mangaTitle, $(element).closest('div.inner').parent()[0], $(element).closest('div.detail')[0])
    }

    $(document).arrive("a.title", function() {
        var element = this;
        var mangaTitle = $(element).text()
        base_process_latest(mangaTitle, $(element).closest('div.inner').parent()[0], $(element).closest('div.detail')[0])
    });
}

function comix_title() {
    $(document).arrive("section.comic-info", function() {
        var mangaTitle = $('h1.title').text()
        var itemElement = $('div.detail')[0]
        addToTitle(mangaTitle, itemElement)
    });
}


function mangapark_updateSrc(element) {
    if (element.naturalHeight != 0) return

    var original = $(element).attr("src")
    var index = original.match(/https:\/\/s(\d+)\./)[1]
    var number = Number(index) % 9 + 1
    var updatedSrc = original.replace(/https:\/\/s\d+\./, `https://s0${number}.`)

    $(element).attr("src", updatedSrc);
}

/*
 * Image auto-retry: iterate all <img>, detect not loaded, keep calling updateSrc
 * until it loads (or we hit max attempts).
 */

async function mangapark_ensureImageLoads(img, maxAttempts = 12, delayMs = 600) {
    return
    if (!img) return;

    // prevent multiple concurrent fix-loops on the same <img>
    if (img.dataset && img.dataset.mpFixing === "1") return;
    if (img.dataset) img.dataset.mpFixing = "1";

    try {
        for (let attempt = 0; attempt < maxAttempts; attempt++) {
            // success: browser says it's done and it has pixels
            if (img.complete && img.naturalHeight > 0) return;
            mangapark_updateSrc(img);
            await sleep(delayMs);
        }
    } finally {
        if (img.dataset) delete img.dataset.mpFixing;
    }
}

function mangapark_scanAndFixAllImages() {
    const imgs = document.querySelectorAll("img");
    for (const img of imgs) {
        // not loaded yet (broken, pending, or failed)
        if (!(img.complete && img.naturalHeight > 0)) {
            mangapark_ensureImageLoads(img);
        }
    }
}

function mangapark_fix_images() {
    $("img").on("error", function(el) {
        mangapark_updateSrc(el.target)
    });

    // NEW: initial sweep + keep retrying broken/unloaded images
    mangapark_scanAndFixAllImages();

    // retry when an image errors
    $(document).on("error", "img", function() {
        mangapark_ensureImageLoads(this);
    });

    // handle images added later (lazy-load, dynamic content)
    $(document).arrive("img", function() {
        if (!(this.complete && this.naturalHeight > 0)) {
            mangapark_ensureImageLoads(this);
        }
    });

    // optional periodic sweep (helps with lazy-loading edge cases)
    setInterval(mangapark_scanAndFixAllImages, 2500);
}
function mangapark_disable_arrows() {
    $( document ).ready(function() {
        manga_details()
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

async function getConfigs() {
    let config = await gmGet("config")
    window.Green = config.Green
    window.Red = config.Red

    window.ReadButtonFirst = config.ReadButtonFirst
    window.LoadMoreThreshold = config.LoadMoreThreshold

    window.ReadButtonWidth = config.ReadButtonWidth
    window.ReadButtonHeight = config.ReadButtonHeight
    window.ReadButtonTextColor = config.ReadButtonTextColor
    window.ReadButtonBackground = config.ReadButtonBackground
    window.ReadButtonOpacity = config.ReadButtonOpacity
    window.ReadButtonText = config.ReadButtonText

    window.IgnoreButtonWidth = config.IgnoreButtonWidth
    window.IgnoreButtonHeight = config.IgnoreButtonHeight
    window.IgnoreButtonTextColor = config.IgnoreButtonTextColor
    window.IgnoreButtonBackground = config.IgnoreButtonBackground
    window.IgnoreButtonOpacity = config.IgnoreButtonOpacity
    window.IgnoreButtonText = config.IgnoreButtonText

    window.UndoButtonText = config.UndoButtonText

    window.MangaImageHeight = config.MangaImageHeight
    window.MangaTitleReadingColor = config.MangaTitleReadingColor

    window.hiddenGenres = config.hiddenGenres
}
/*
 * Main
 */
(function() {
    (async () => {
        getConfigs();

        var url = window.location.href
        if (zinmangaUrlRegex.test(url)) {
            zinmanga_frontpage()
            onScroll()
        } else if (zinmangaDetailsUrlRegex.test(url)) {
            zinmanga_title()
        } else if (mangaParkVer52LatestUrlRegex.test(url)) {
            manga_latest()
        } else if (mangaParkVer52DetailUrlRegex.test(url)) {
            return
            mangapark_disable_arrows();
            mangapark_fix_images();
        } else if (comixUrlRegex.test(url)) {
            comix_frontpage()
        } else if (comixTitleUrlRegex.test(url)) {
            comix_title()
        }
    })();
})()
