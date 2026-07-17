/*!
 * Thai TTS Reader Widget
 * Adds an "อ่านให้ฟัง" (Read aloud) button that reads the human-readable
 * text of a target element using the browser's built-in SpeechSynthesis API.
 * Single-file, dependency-free. See README.md for embed instructions.
 */
(function (global) {
    'use strict';

    var STYLE_ID = 'ttsw-style';
    var THAI_REGEX = /[฀-๿]/;
    var LATIN_REGEX = /[a-zA-Z]/;
    var MAX_CHUNK_LENGTH = 180;
    var SKIP_TAGS = { SCRIPT: 1, STYLE: 1, NOSCRIPT: 1, TEMPLATE: 1, BUTTON: 1, TEXTAREA: 1, INPUT: 1, SELECT: 1 };
    var BLOCK_TAGS = {
        P: 1, DIV: 1, BR: 1, LI: 1, H1: 1, H2: 1, H3: 1, H4: 1, H5: 1, H6: 1,
        TR: 1, TABLE: 1, SECTION: 1, ARTICLE: 1, HEADER: 1, FOOTER: 1, BLOCKQUOTE: 1, UL: 1, OL: 1
    };

    var instances = [];
    var voicesCache = null;

    function isSupported() {
        return typeof global.speechSynthesis !== 'undefined' && typeof global.SpeechSynthesisUtterance !== 'undefined';
    }

    function injectStyles() {
        if (document.getElementById(STYLE_ID)) return;
        var style = document.createElement('style');
        style.id = STYLE_ID;
        style.textContent =
            '.ttsw-btn{display:inline-flex;align-items:center;gap:6px;' +
            'font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,"Sarabun",sans-serif;' +
            'font-size:14px;font-weight:600;line-height:1;cursor:pointer;' +
            'border:none;border-radius:20px;padding:9px 16px;' +
            'background:#2563eb;color:#fff;box-shadow:0 1px 3px rgba(0,0,0,.2);' +
            'transition:background .15s ease;user-select:none;}' +
            '.ttsw-btn:hover{background:#1d4ed8;}' +
            '.ttsw-btn[data-playing="true"]{background:#dc2626;}' +
            '.ttsw-btn[data-playing="true"]:hover{background:#b91c1c;}' +
            '.ttsw-btn:disabled{opacity:.5;cursor:not-allowed;}' +
            '.ttsw-btn .ttsw-icon{font-size:15px;}' +
            '.ttsw-floating{position:fixed;bottom:20px;right:20px;z-index:999999;}';
        document.head.appendChild(style);
    }

    function normalizeWhitespace(text) {
        return text
            .replace(/\r/g, '')
            .replace(/[ \t]+/g, ' ')
            .split('\n')
            .map(function (line) { return line.trim(); })
            .filter(Boolean)
            .join('. ');
    }

    function extractTextFallback(el) {
        var parts = [];
        (function walk(node) {
            if (node.nodeType === 3) {
                parts.push(node.nodeValue);
                return;
            }
            if (node.nodeType !== 1) return;
            var tag = node.tagName;
            if (SKIP_TAGS[tag]) return;
            var style = global.getComputedStyle ? global.getComputedStyle(node) : null;
            if (style && (style.display === 'none' || style.visibility === 'hidden')) return;
            if (node.getAttribute && node.getAttribute('aria-hidden') === 'true') return;
            for (var i = 0; i < node.childNodes.length; i++) walk(node.childNodes[i]);
            if (BLOCK_TAGS[tag]) parts.push('\n');
        })(el);
        return parts.join('');
    }

    function extractText(el) {
        if (!el) return '';
        if (typeof el.innerText === 'string' && el.innerText.trim()) {
            return normalizeWhitespace(el.innerText);
        }
        return normalizeWhitespace(extractTextFallback(el));
    }

    // Splits text into runs of Thai / non-Thai so each run can be spoken
    // with a matching voice and lang code.
    function segmentByLanguage(text) {
        var segments = [];
        var current = '';
        var currentLang = null;
        for (var i = 0; i < text.length; i++) {
            var ch = text[i];
            var charLang = THAI_REGEX.test(ch) ? 'th' : (LATIN_REGEX.test(ch) ? 'en' : null);
            if (charLang === null) {
                current += ch;
                continue;
            }
            if (currentLang === null) currentLang = charLang;
            if (charLang !== currentLang) {
                if (current.trim()) segments.push({ lang: currentLang, text: current });
                current = ch;
                currentLang = charLang;
            } else {
                current += ch;
            }
        }
        if (current.trim()) segments.push({ lang: currentLang || 'th', text: current });
        return segments;
    }

    function splitChunks(segments) {
        var chunks = [];
        segments.forEach(function (seg) {
            var text = seg.text.trim();
            while (text.length > MAX_CHUNK_LENGTH) {
                var cut = MAX_CHUNK_LENGTH;
                var spaceIdx = text.lastIndexOf(' ', cut);
                if (spaceIdx > 40) cut = spaceIdx;
                var piece = text.slice(0, cut).trim();
                if (piece) chunks.push({ lang: seg.lang, text: piece });
                text = text.slice(cut).trim();
            }
            if (text) chunks.push({ lang: seg.lang, text: text });
        });
        return chunks;
    }

    function loadVoices(callback) {
        var voices = global.speechSynthesis.getVoices();
        if (voices && voices.length) {
            voicesCache = voices;
            callback(voices);
            return;
        }
        var done = false;
        global.speechSynthesis.onvoiceschanged = function () {
            if (done) return;
            done = true;
            voicesCache = global.speechSynthesis.getVoices();
            callback(voicesCache);
        };
        setTimeout(function () {
            if (done) return;
            done = true;
            voicesCache = global.speechSynthesis.getVoices();
            callback(voicesCache);
        }, 500);
    }

    function pickVoice(lang) {
        var voices = voicesCache || [];
        var prefix = lang === 'th' ? 'th' : 'en';
        var matches = voices.filter(function (v) { return v.lang && v.lang.toLowerCase().indexOf(prefix) === 0; });
        if (!matches.length) return null;
        var google = matches.filter(function (v) { return /google/i.test(v.name); });
        return google[0] || matches[0];
    }

    function createButton(options, onClick) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'ttsw-btn';
        btn.setAttribute('data-playing', 'false');
        btn.addEventListener('click', onClick);

        var mount = options.mount
            ? (typeof options.mount === 'string' ? document.querySelector(options.mount) : options.mount)
            : null;
        var target = typeof options.target === 'string' ? document.querySelector(options.target) : options.target;

        if (mount) {
            mount.appendChild(btn);
        } else if (options.position === 'floating') {
            btn.classList.add('ttsw-floating');
            document.body.appendChild(btn);
        } else if (target && target.parentNode) {
            target.parentNode.insertBefore(btn, target);
        } else {
            document.body.appendChild(btn);
        }
        return btn;
    }

    function createController(options) {
        var target = typeof options.target === 'string' ? document.querySelector(options.target) : options.target;
        if (!target) {
            console.warn('[ThaiTTSWidget] target element not found:', options.target);
            return null;
        }

        var synth = global.speechSynthesis;
        var state = { playing: false, queue: [], index: 0 };

        function updateButton() {
            button.setAttribute('data-playing', state.playing ? 'true' : 'false');
            button.innerHTML = state.playing
                ? '<span class="ttsw-icon">&#9632;</span><span>' + (options.stopText || 'หยุดอ่าน') + '</span>'
                : '<span class="ttsw-icon">&#128266;</span><span>' + (options.buttonText || 'อ่านให้ฟัง') + '</span>';
        }

        function speakNext() {
            if (!state.playing || state.index >= state.queue.length) {
                stop();
                return;
            }
            var chunk = state.queue[state.index];
            var utter = new global.SpeechSynthesisUtterance(chunk.text);
            utter.lang = chunk.lang === 'th' ? 'th-TH' : 'en-US';
            var voice = pickVoice(chunk.lang);
            if (voice) utter.voice = voice;
            utter.rate = options.rate || 1;
            utter.pitch = options.pitch || 1;
            utter.onend = function () {
                state.index++;
                speakNext();
            };
            utter.onerror = function (e) {
                if (e.error === 'interrupted' || e.error === 'canceled') return;
                state.index++;
                speakNext();
            };
            synth.speak(utter);
        }

        function start() {
            if (state.playing) return;
            var text = extractText(target);
            if (!text) return;
            var chunks = splitChunks(segmentByLanguage(text));
            if (!chunks.length) return;
            state.queue = chunks;
            state.index = 0;
            state.playing = true;
            updateButton();
            loadVoices(function () { speakNext(); });
        }

        function stop() {
            synth.cancel();
            state.playing = false;
            state.queue = [];
            state.index = 0;
            updateButton();
        }

        function toggle() {
            if (state.playing) stop();
            else start();
        }

        var button = createButton(options, toggle);
        updateButton();

        global.addEventListener('beforeunload', stop);

        return { start: start, stop: stop, toggle: toggle, button: button };
    }

    function init(options) {
        options = options || {};
        if (!isSupported()) {
            console.warn('[ThaiTTSWidget] SpeechSynthesis API is not supported in this browser.');
            return null;
        }
        injectStyles();
        var controller = createController(options);
        if (controller) instances.push(controller);
        return controller;
    }

    function stopAll() {
        instances.forEach(function (i) { i.stop(); });
    }

    function autoInit() {
        var current = document.currentScript;
        if (!current) return;
        var target = current.getAttribute('data-target');
        if (!target) return;

        var options = { target: target };
        var buttonText = current.getAttribute('data-button-text');
        var stopText = current.getAttribute('data-stop-text');
        var position = current.getAttribute('data-position');
        var mount = current.getAttribute('data-mount');
        var rate = current.getAttribute('data-rate');
        var pitch = current.getAttribute('data-pitch');
        if (buttonText) options.buttonText = buttonText;
        if (stopText) options.stopText = stopText;
        if (position) options.position = position;
        if (mount) options.mount = mount;
        if (rate) options.rate = parseFloat(rate);
        if (pitch) options.pitch = parseFloat(pitch);

        function run() { init(options); }
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', run);
        } else {
            run();
        }
    }

    global.ThaiTTSWidget = { init: init, stopAll: stopAll };

    autoInit();
})(window);
