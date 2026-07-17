# Thai TTS Reader Widget

A single-file, dependency-free JavaScript widget that adds an **"อ่านให้ฟัง"** (Read aloud) button
to any web page. Clicking it reads the visible text of a target element out loud, using the
browser's built-in [Web Speech API](https://developer.mozilla.org/en-US/docs/Web/API/Web_Speech_API)
(`speechSynthesis`) — no API key, no server, no paid service required.

- Reads mixed Thai/English content by splitting text into language runs and speaking each run
  with a matching voice (`th-TH` / `en-US`), so English words inside Thai text are pronounced
  more naturally instead of being forced through a single voice.
- Ignores HTML markup, `<script>`/`<style>` content, and hidden elements — only reads
  human-visible text (via `innerText`, with a manual DOM-walk fallback).
- Same button toggles between **Read** and **Stop**.

## Quick start

Add one line to your page, pointing `data-target` at the element you want read aloud:

```html
<div id="content">
  ข้อความภาษาไทยของคุณอยู่ที่นี่ ...
</div>

<script src="thai-tts-widget.js" data-target="#content"></script>
```

That's it — the widget inserts an "อ่านให้ฟัง" button right before the target element.

Open `example.html` in a browser to see it working.

## Configuration (data attributes)

| Attribute | Description | Default |
|---|---|---|
| `data-target` | CSS selector of the element whose text should be read (required) | — |
| `data-button-text` | Label shown before reading starts | `อ่านให้ฟัง` |
| `data-stop-text` | Label shown while reading | `หยุดอ่าน` |
| `data-position` | Set to `floating` to pin the button to the bottom-right corner of the viewport | inline, placed before target |
| `data-mount` | CSS selector of a container to render the button into, instead of before the target | — |
| `data-rate` | Speech rate (0.5–2) | `1` |
| `data-pitch` | Speech pitch (0–2) | `1` |

## Programmatic / JS API

For multiple widgets on one page, or when you need more control, call `ThaiTTSWidget.init()`
directly instead of using data attributes:

```html
<script src="thai-tts-widget.js"></script>
<script>
  const reader = ThaiTTSWidget.init({
    target: '#article-body',
    buttonText: 'อ่านให้ฟัง',
    stopText: 'หยุดอ่าน',
    position: 'floating', // or omit for inline placement before the target
    rate: 1,
    pitch: 1
  });

  // Optional manual control:
  // reader.start();
  // reader.stop();
  // reader.toggle();

  // Stop every widget instance on the page (e.g. on SPA route change):
  // ThaiTTSWidget.stopAll();
</script>
```

## Notes

- Voice quality and Thai-language support depend on the browser/OS. Chrome on desktop/Android
  typically ships network-backed Google TTS voices with good Thai coverage; if no Thai voice is
  installed, the browser falls back to its default voice for the `th-TH` locale.
- The widget calls `speechSynthesis.cancel()` on `beforeunload` to stop any in-progress speech
  when the user navigates away.
- Long text is automatically split into ~180-character chunks (on word boundaries where possible)
  to work around per-utterance length quirks in some browsers.
