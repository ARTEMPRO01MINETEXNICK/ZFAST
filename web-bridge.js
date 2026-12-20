// Браузерный мост для сайта: заменяет нативные Android/Electron-интерфейсы,
// которые использует общий zchat.html.
(function () {
    'use strict';

    // ---------- Файлы: скачивание и открытие средствами браузера ----------
    var fileCache = Object.create(null);

    function b64ToBytes(b64) {
        var bin = atob(String(b64 || ''));
        var out = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
        return out;
    }

    function makeBlob(name, mime, b64) {
        return new Blob([b64ToBytes(b64)], { type: mime || 'application/octet-stream' });
    }

    function download(name, mime, b64) {
        var url;
        var a;
        try {
            url = URL.createObjectURL(makeBlob(name, mime, b64));
            a = document.createElement('a');
            a.href = url;
            a.download = String(name || 'file');
            a.rel = 'noopener';
            document.body.appendChild(a);
            a.click();
            a.remove();
        } catch (e) {}
        setTimeout(function () { try { URL.revokeObjectURL(url); } catch (e) {} }, 30000);
    }

    function openBlob(name, mime, b64) {
        var url;
        var win = null;
        try {
            url = URL.createObjectURL(makeBlob(name, mime, b64));
            win = window.open(url, '_blank', 'noopener');
        } catch (e) {}
        if (!win) { download(name, mime, b64); return; }
        setTimeout(function () { try { URL.revokeObjectURL(url); } catch (e) {} }, 300000);
    }

    // Открываем в новой вкладке только безопасные типы. HTML/SVG/JS не открываем:
    // blob-страница унаследовала бы origin сайта и получила доступ к его localStorage.
    var VIEWABLE = /^(image\/(png|jpe?g|gif|webp|bmp|avif)|application\/pdf|audio\/|video\/|text\/plain|application\/json)/i;

    function openAny(name, mime, b64) {
        if (VIEWABLE.test(String(mime || ''))) openBlob(name, mime, b64);
        else download(name, mime, b64);
    }

    window.AndroidFiles = {
        save: download,
        open: openAny,
        cached: function (key) {
            return fileCache[key] ? fileCache[key].name : '';
        },
        putCached: function (key, name, mime, b64) {
            fileCache[key] = { name: name, mime: mime, b64: b64 };
        },
        openCached: function (key) {
            var entry = fileCache[key];
            if (entry) openAny(entry.name, entry.mime, entry.b64);
        },
        openCachedChooser: function (key) {
            var entry = fileCache[key];
            if (entry) openAny(entry.name, entry.mime, entry.b64);
        },
        saveCachedToDownloads: function (key) {
            var entry = fileCache[key];
            if (entry) download(entry.name, entry.mime, entry.b64);
        }
    };

    // ---------- Внешние ссылки ----------
    window.AndroidOpen = {
        open: function (url) {
            try { window.open(String(url), '_blank', 'noopener'); } catch (e) {}
        }
    };

    // ---------- «Назад»: не выходим из вкладки на главном экране ----------
    window.AndroidNav = { exit: function () {} };

    // ---------- Тема: нативные контролы браузера в тон оформлению ----------
    window.AndroidTheme = {
        setLight: function (light) {
            try { document.documentElement.style.colorScheme = light ? 'light' : 'dark'; } catch (e) {}
        }
    };

    // ---------- Адаптивность: мобильная и десктопная раскладки ----------
    // На широком экране подключается desktop.css/desktop.js (панель заголовка,
    // контекстные меню, горячие клавиши). При пересечении границы 900px
    // перезагружаем страницу, чтобы раскладка пересобралась целиком.
    try {
        var desktopQuery = window.matchMedia('(min-width: 900px)');
        var desktopInitial = desktopQuery.matches;
        var reloadTimer = 0;
        var onDesktopChange = function (event) {
            if (event.matches === desktopInitial) return;
            clearTimeout(reloadTimer);
            reloadTimer = setTimeout(function () { try { location.reload(); } catch (e) {} }, 300);
        };
        if (desktopQuery.addEventListener) desktopQuery.addEventListener('change', onDesktopChange);
        else if (desktopQuery.addListener) desktopQuery.addListener(onDesktopChange);
    } catch (e) {}
})();
