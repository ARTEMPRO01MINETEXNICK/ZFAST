(function () {
    'use strict';

    var desktop = window.zchatDesktop;
    var supportsFieldSizing = false;

    var ICON_MINIMIZE = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.2 6h7.6"/></svg>';
    var ICON_MAXIMIZE = '<svg viewBox="0 0 12 12" aria-hidden="true"><rect x="2.6" y="2.6" width="6.8" height="6.8" rx="1"/></svg>';
    var ICON_RESTORE = '<svg viewBox="0 0 12 12" aria-hidden="true"><rect x="1.9" y="3.7" width="6.4" height="6.4" rx="1"/><path d="M3.7 2h4.3a2 2 0 0 1 2 2v4.3"/></svg>';
    var ICON_CLOSE = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.7 2.7l6.6 6.6M9.3 2.7l-6.6 6.6"/></svg>';

    var resizeSession = null;

    try {
        supportsFieldSizing = !!(window.CSS && CSS.supports && CSS.supports('field-sizing', 'content'));
    } catch (e) {
        supportsFieldSizing = false;
    }

    function installScannerFixes() {
        if (window.__zDbScannerFixesInstalled) return;
        // html5-qrcode теперь грузится по требованию: дорабатываем сканер, когда библиотека появится.
        if (typeof window.Html5Qrcode !== 'function') {
            if (!window.__zDbScannerLibHooked) {
                window.__zDbScannerLibHooked = true;
                window.addEventListener('zchat-libload', function (ev) {
                    if (ev && String(ev.detail || '').indexOf('html5-qrcode') >= 0) installScannerFixes();
                });
            }
            return;
        }
        window.__zDbScannerFixesInstalled = true;

        var instance = null;
        var running = false;

        function noop() {}

        function onSuccess(text) {
            if (typeof window.handleScannedPayload === 'function') {
                window.handleScannedPayload(text);
            }
        }

        function stop() {
            var cont = document.getElementById('qr-reader-container');
            if (cont) cont.style.display = 'none';
            if (instance && running) {
                running = false;
                try {
                    instance.stop().catch(noop);
                } catch (e) {}
            }
            try {
                window.qrRunning = false;
            } catch (e) {}
        }

        async function startByFacingMode() {
            await instance.start(
                { facingMode: 'environment' },
                {
                    fps: 10,
                    qrbox: function (vw, vh) {
                        var edge = Math.floor(Math.min(vw, vh) * 0.7);
                        return { width: edge, height: edge };
                    },
                    aspectRatio: 1.0,
                    disableFlip: false
                },
                onSuccess,
                noop
            );
        }

        async function startByDeviceId() {
            var cameras = await Html5Qrcode.getCameras();
            if (!cameras || !cameras.length) throw new Error('Нет доступных камер');
            var back = cameras.filter(function (cam) {
                return /back|rear|environment|задн/i.test(cam.label || '');
            })[0];
            var chosen = back || cameras[cameras.length - 1];
            await instance.start(
                chosen.id,
                {
                    fps: 10,
                    qrbox: function (vw, vh) {
                        var edge = Math.floor(Math.min(vw, vh) * 0.7);
                        return { width: edge, height: edge };
                    },
                    aspectRatio: 1.0,
                    disableFlip: false
                },
                onSuccess,
                noop
            );
        }

        window.startScanner = async function () {
            var cont = document.getElementById('qr-reader-container');
            if (!cont) return;
            cont.style.display = 'flex';

            // Даём браузеру разложить оверлей: без размеров камера не стартует.
            await new Promise(function (resolve) {
                requestAnimationFrame(function () {
                    setTimeout(resolve, 0);
                });
            });

            if (running) stop();

            try {
                instance = new Html5Qrcode('qr-reader', { verbose: false });
                await startByFacingMode();
                running = true;
                window.qrRunning = true;
                return;
            } catch (e1) {
                try {
                    if (!instance) instance = new Html5Qrcode('qr-reader', { verbose: false });
                    await startByDeviceId();
                    running = true;
                    window.qrRunning = true;
                    return;
                } catch (e2) {
                    var message = 'Не удалось включить камеру. Проверьте разрешение Windows: Параметры → Конфиденциальность → Камера.';
                    if (typeof window.uiAlert === 'function') window.uiAlert(message);
                    else alert(message);
                    stop();
                }
            }
        };

        window.__zDbStartScanner = window.startScanner;
        window.stopScanner = stop;

        async function decodeQrCanvas(canvas, instanceForScan) {
            var blob = await new Promise(function (resolve) {
                canvas.toBlob(resolve, 'image/png');
            });
            if (!blob) return null;
            var file = new File([blob], 'qr.png', { type: 'image/png' });
            try {
                var text = await instanceForScan.scanFile(file, false);
                return text || null;
            } catch (e) {
                return null;
            }
        }

        function makePaddedCanvas(bitmap) {
            var maxSide = Math.max(bitmap.width, bitmap.height);
            var scale = Math.min(1, 1400 / maxSide);
            var pad = Math.max(24, Math.round(maxSide * scale * 0.14));
            var canvas = document.createElement('canvas');
            canvas.width = Math.round(bitmap.width * scale) + pad * 2;
            canvas.height = Math.round(bitmap.height * scale) + pad * 2;
            var ctx = canvas.getContext('2d');
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(bitmap, pad, pad, Math.round(bitmap.width * scale), Math.round(bitmap.height * scale));
            return canvas;
        }

        function invertCanvas(source) {
            var canvas = document.createElement('canvas');
            canvas.width = source.width;
            canvas.height = source.height;
            var ctx = canvas.getContext('2d');
            ctx.drawImage(source, 0, 0);
            var image = ctx.getImageData(0, 0, canvas.width, canvas.height);
            var data = image.data;
            for (var i = 0; i < data.length; i += 4) {
                data[i] = 255 - data[i];
                data[i + 1] = 255 - data[i + 1];
                data[i + 2] = 255 - data[i + 2];
            }
            ctx.putImageData(image, 0, 0);
            return canvas;
        }

        window.scanQrFromFile = async function (event) {
            var input = event && event.target;
            var file = input && input.files && input.files[0];
            if (!file) return;

            if (typeof window.Html5Qrcode !== 'function' && typeof window.zEnsureLib === 'function') {
                await window.zEnsureLib('html5-qrcode.min.js');
            }
            if (typeof window.Html5Qrcode !== 'function') {
                try { input.value = ''; } catch (e) {}
                var loadMessage = 'Не удалось загрузить сканер QR-кода. Проверьте подключение к интернету.';
                if (typeof window.uiAlert === 'function') window.uiAlert(loadMessage);
                else alert(loadMessage);
                return;
            }

            var text = null;
            try {
                var bitmap = await createImageBitmap(file);
                var scanner = new Html5Qrcode('qr-reader', { verbose: false });
                var padded = makePaddedCanvas(bitmap);
                text = await decodeQrCanvas(padded, scanner);
                if (!text) text = await decodeQrCanvas(invertCanvas(padded), scanner);
                if (typeof bitmap.close === 'function') bitmap.close();
            } catch (e) {
                text = null;
            }

            try {
                input.value = '';
            } catch (e) {}

            if (text && typeof window.handleScannedPayload === 'function') {
                window.handleScannedPayload(text);
            } else {
                var message = 'QR-код не найден на фото. Попробуйте снимок без размытия и с белым полем вокруг кода.';
                if (typeof window.uiAlert === 'function') window.uiAlert(message);
                else alert(message);
            }
        };
    }

    function iconColorFor(text, light) {
        var value = String(text || '').toLowerCase();
        if (value.indexOf('забан') !== -1) return 'red';
        if (!light) return 'purple';
        if (value.indexOf('админ') !== -1) return 'orange';
        if (value.indexOf('уведомл') !== -1 || value.indexOf('запускать') !== -1) return 'green';
        if (value.indexOf('обои') !== -1 || value.indexOf('фон') !== -1) return 'orange';
        return 'blue';
    }

    function applySettingsIcons() {
        var modal = document.getElementById('profile-modal');
        if (!modal) return;
        var light = document.body.classList.contains('theme-white');

        Array.prototype.forEach.call(modal.querySelectorAll('.tg-item'), function (row) {
            var icon = row.querySelector('.tg-icon');
            if (!icon) return;
            var label = row.querySelector('.tg-text');
            var color = iconColorFor(label ? label.textContent : '', light);
            icon.classList.remove('zdb-ic-blue', 'zdb-ic-green', 'zdb-ic-orange', 'zdb-ic-red', 'zdb-ic-purple');
            icon.classList.add('zdb-ic', 'zdb-ic-' + color);
            icon.style.removeProperty('background');
            icon.style.removeProperty('box-shadow');
        });
    }

    function installSettingsIcons() {
        applySettingsIcons();
        if (typeof MutationObserver === 'function') {
            var observer = new MutationObserver(function () {
                applySettingsIcons();
            });
            observer.observe(document.body, { attributes: true, attributeFilter: ['class'] });
        }
    }
    function buildBackgroundControls() {
        var card = document.getElementById('profile-theme-options');
        if (!card || document.getElementById('zdb-bg-controls')) return;

        var fileRow = document.createElement('div');
        fileRow.className = 'tg-item';
        fileRow.id = 'zdb-bg-file-row';
        fileRow.innerHTML = [
            '<div class="tg-icon"><svg viewBox="0 0 24 24"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg></div>',
            '<div class="tg-text">Своё фото на обои<span class="zdb-sub">загрузить с компьютера</span></div>'
        ].join('');

        var resetRow = document.createElement('div');
        resetRow.className = 'tg-item';
        resetRow.id = 'zdb-bg-reset-row';
        resetRow.style.display = 'none';
        resetRow.innerHTML = [
            '<div class="tg-icon"><svg viewBox="0 0 24 24"><path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-15-6.7L3 13"/></svg></div>',
            '<div class="tg-text">Вернуть стандартный фон<span class="zdb-sub">свои обои убираются</span></div>'
        ].join('');

        var fileInput = document.createElement('input');
        fileInput.type = 'file';
        fileInput.accept = 'image/*';
        fileInput.style.display = 'none';
        fileInput.id = 'zdb-bg-file';

        function syncReset() {
            var custom = (localStorage.getItem('chat_bg') || '').trim();
            resetRow.style.display = custom ? 'flex' : 'none';
        }

        function applyFile(file) {
            if (!file) return;
            var reader = new FileReader();
            reader.onload = function (event) {
                var image = new Image();
                image.onload = function () {
                    var maxSide = 1920;
                    var scale = Math.min(1, maxSide / Math.max(image.width, image.height));
                    var canvas = document.createElement('canvas');
                    canvas.width = Math.round(image.width * scale);
                    canvas.height = Math.round(image.height * scale);
                    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
                    var dataUrl = canvas.toDataURL('image/jpeg', 0.82);
                    try {
                        localStorage.setItem('chat_bg', dataUrl);
                    } catch (e) {
                        if (typeof window.uiAlert === 'function') {
                            window.uiAlert('Не удалось сохранить фон: файл слишком большой. Выберите картинку поменьше.');
                        }
                        return;
                    }
                    if (typeof window.applyTheme === 'function') window.applyTheme();
                    syncReset();
                };
                image.onerror = function () {
                    if (typeof window.uiAlert === 'function') window.uiAlert('Не удалось прочитать изображение.');
                };
                image.src = event.target.result;
            };
            reader.readAsDataURL(file);
        }

        fileRow.addEventListener('click', function (event) {
            event.preventDefault();
            event.stopPropagation();
            fileInput.click();
        });

        fileInput.addEventListener('change', function (event) {
            var file = event.target.files && event.target.files[0];
            applyFile(file);
            event.target.value = '';
        });

        resetRow.addEventListener('click', function (event) {
            event.preventDefault();
            event.stopPropagation();
            localStorage.removeItem('chat_bg');
            if (typeof window.applyTheme === 'function') window.applyTheme();
            syncReset();
        });

        card.appendChild(fileRow);
        card.appendChild(resetRow);
        card.appendChild(fileInput);

        window.__zdbSyncBackground = syncReset;
        syncReset();
    }
    function setupGalleryArrows() {
        var viewer = document.getElementById('gallery-viewer');
        if (!viewer || document.getElementById('zdb-gallery-next')) return;

        function step(delta) {
            var track = document.getElementById('gallery-track');
            if (!track || !track.children.length) return;
            track.scrollBy({ left: delta * track.clientWidth, behavior: 'smooth' });
            setTimeout(function () {
                if (typeof window.galleryUpdate === 'function') window.galleryUpdate();
            }, 380);
        }

        function makeArrow(direction) {
            var button = document.createElement('button');
            button.type = 'button';
            button.id = 'zdb-gallery-' + (direction < 0 ? 'prev' : 'next');
            button.className = 'zdb-gallery-arrow ' + (direction < 0 ? 'prev' : 'next');
            button.setAttribute('aria-label', direction < 0 ? 'Предыдущее фото' : 'Следующее фото');
            button.innerHTML = direction < 0
                ? '<svg viewBox="0 0 24 24"><polyline points="15 18 9 12 15 6"/></svg>'
                : '<svg viewBox="0 0 24 24"><polyline points="9 18 15 12 9 6"/></svg>';
            button.addEventListener('click', function (event) {
                event.stopPropagation();
                step(direction);
            });
            return button;
        }

        viewer.appendChild(makeArrow(-1));
        viewer.appendChild(makeArrow(1));

        document.addEventListener('keydown', function (event) {
            if (getComputedStyle(viewer).display === 'none') return;
            if (event.key === 'ArrowLeft') {
                event.preventDefault();
                step(-1);
            } else if (event.key === 'ArrowRight') {
                event.preventDefault();
                step(1);
            } else if (event.key === 'Escape') {
                event.preventDefault();
                if (typeof window.closeGallery === 'function') window.closeGallery();
            }
        });

        var track = document.getElementById('gallery-track');
        if (track) {
            track.addEventListener('wheel', function (event) {
                if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
                event.preventDefault();
                track.scrollLeft += event.deltaY;
            }, { passive: false });
        }
    }

    function ready(fn) {
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', fn, { once: true });
        } else {
            fn();
        }
    }

    function upgradeComposer() {
        var input = document.getElementById('msg-input');
        if (!input || input.tagName === 'TEXTAREA') return;

        var area = document.createElement('textarea');
        area.id = 'msg-input';
        area.rows = 1;
        area.placeholder = input.getAttribute('placeholder') || 'Сообщение...';
        area.autocomplete = 'off';
        area.spellcheck = true;
        area.className = input.className;
        area.disabled = input.disabled;

        input.replaceWith(area);

        function resize() {
            if (supportsFieldSizing) return;
            area.style.height = 'auto';
            var height = Math.min(Math.max(area.scrollHeight + 2, 44), 168);
            area.style.height = height + 'px';
        }

        area.addEventListener('input', resize);
        area.addEventListener('keydown', function (event) {
            if (event.key !== 'Enter') return;
            if (event.shiftKey || event.ctrlKey || event.altKey) return;
            if (event.isComposing) return;
            event.preventDefault();
            if (!area.disabled) {
                window.sendMessage();
            }
        });

        if (typeof window.sendMessage === 'function') {
            var originalSend = window.sendMessage;
            window.sendMessage = function () {
                var result = originalSend.apply(this, arguments);
                setTimeout(function () {
                    resize();
                    try {
                        area.focus();
                    } catch (e) {}
                }, 0);
                return result;
            };
        }

        resize();
    }

    function placeContextMenu(event) {
        var msgMenu = document.getElementById('msg-context-menu');
        var chatMenu = document.getElementById('chat-context-menu');
        var menu = null;

        if (msgMenu && msgMenu.style.display === 'block') menu = msgMenu;
        else if (chatMenu && chatMenu.style.display === 'block') menu = chatMenu;
        if (!menu) return;

        if (window.innerWidth < 769) return;

        var x = event && typeof event.clientX === 'number' ? event.clientX : 24;
        var y = event && typeof event.clientY === 'number' ? event.clientY : 80;
        var rect = menu.getBoundingClientRect();
        var left = Math.max(10, Math.min(x, window.innerWidth - rect.width - 10));
        var top = Math.max(10, Math.min(y, window.innerHeight - rect.height - 10));

        menu.style.setProperty('--ctx-left', left + 'px');
        menu.style.setProperty('--ctx-top', top + 'px');
    }

    function patchContextMenus() {
        ['showContextMenu', 'showChatContextMenu'].forEach(function (name) {
            var original = window[name];
            if (typeof original !== 'function' || original.__zchatPatched) return;
            var patched = function (event) {
                var result = original.apply(this, arguments);
                try {
                    placeContextMenu(event);
                } catch (e) {}
                return result;
            };
            patched.__zchatPatched = true;
            window[name] = patched;
        });
    }

    function addFilesToComposer(files) {
        if (!files || !files.length) return false;
        var input = document.getElementById('file-input');
        if (!input) return false;

        try {
            var transfer = new DataTransfer();
            files.forEach(function (file) {
                if (file) transfer.items.add(file);
            });
            if (!transfer.items.length) return false;
            input.files = transfer.files;
            input.dispatchEvent(new Event('change', { bubbles: true }));
            return true;
        } catch (e) {
            return false;
        }
    }

    function setupDropZone() {
        window.addEventListener('dragover', function (event) {
            event.preventDefault();
            if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
        });

        window.addEventListener('drop', function (event) {
            event.preventDefault();
            var files = Array.prototype.slice.call((event.dataTransfer && event.dataTransfer.files) || [])
                .filter(function (file) { return !!file; });
            if (!files.length) return;
            addFilesToComposer(files);
        });
    }

    function setupShortcuts() {
        document.addEventListener('keydown', function (event) {
            if (event.key === 'Escape') {
                try {
                    window.hideAllContextMenus();
                } catch (e) {}
                return;
            }

            if ((event.ctrlKey || event.metaKey) && !event.shiftKey && (event.key === 'f' || event.key === 'F')) {
                event.preventDefault();
                if (typeof window.focusSearch === 'function') {
                    window.focusSearch();
                }
                return;
            }
        });

        document.addEventListener('paste', function (event) {
            if (!event.clipboardData) return;
            var files = Array.prototype.slice.call(event.clipboardData.files || []).filter(Boolean);
            if (!files.length) {
                Array.prototype.slice.call(event.clipboardData.items || []).forEach(function (item) {
                    if (item && item.kind === 'file') {
                        var file = item.getAsFile();
                        if (file) files.push(file);
                    }
                });
            }
            if (!files.length) return;
            if (addFilesToComposer(files)) event.preventDefault();
        }, true);
    }

    function applyWindowState(state) {
        var maximized = !!(state && (state.maximized || state.fullscreen));
        document.body.classList.toggle('is-maximized', maximized);

        var button = document.querySelector('#zchat-titlebar [data-action="maximize"]');
        if (button) {
            button.innerHTML = maximized ? ICON_RESTORE : ICON_MAXIMIZE;
            button.setAttribute('title', maximized ? 'Восстановить' : 'Развернуть');
            button.setAttribute('aria-label', maximized ? 'Восстановить' : 'Развернуть');
        }
    }

    function buildTitlebar() {
        var bar = document.createElement('div');
        bar.id = 'zchat-titlebar';
        bar.innerHTML = [
            '<div class="ztb-brand">',
            '    <div class="ztb-logo" aria-hidden="true">Z</div>',
            '    <div class="ztb-title">Zchat</div>',
            '</div>',
            '<div class="ztb-right">',
            '    <div class="ztb-controls">',
            '        <button type="button" class="ztb-btn" data-action="minimize" title="Свернуть" aria-label="Свернуть">' + ICON_MINIMIZE + '</button>',
            '        <button type="button" class="ztb-btn" data-action="maximize" title="Развернуть" aria-label="Развернуть">' + ICON_MAXIMIZE + '</button>',
            '        <button type="button" class="ztb-btn ztb-close" data-action="close" title="Закрыть" aria-label="Закрыть">' + ICON_CLOSE + '</button>',
            '    </div>',
            '</div>'
        ].join('');

        bar.addEventListener('click', function (event) {
            var button = event.target.closest ? event.target.closest('.ztb-btn') : null;
            if (!button || !desktop) return;
            var action = button.getAttribute('data-action');
            if (action === 'minimize' && desktop.minimizeWindow) desktop.minimizeWindow();
            else if (action === 'maximize' && desktop.toggleMaximize) desktop.toggleMaximize();
            else if (action === 'close' && desktop.closeWindow) desktop.closeWindow();
        });

        return bar;
    }

    function onResizeStart(event) {
        if (event.button !== 0) return;
        if (document.body.classList.contains('is-maximized')) return;
        if (!desktop || !desktop.resizeWindow) return;

        event.preventDefault();
        try {
            event.currentTarget.setPointerCapture(event.pointerId);
        } catch (e) {}

        resizeSession = {
            pointerId: event.pointerId,
            dir: event.currentTarget.getAttribute('data-dir')
        };
        desktop.resizeWindow({
            phase: 'start',
            dir: resizeSession.dir,
            x: event.screenX,
            y: event.screenY
        });
    }

    function onResizeMove(event) {
        if (!resizeSession || event.pointerId !== resizeSession.pointerId) return;
        desktop.resizeWindow({ phase: 'move', x: event.screenX, y: event.screenY });
    }

    function onResizeEnd() {
        if (!resizeSession) return;
        resizeSession = null;
        if (desktop && desktop.resizeWindow) desktop.resizeWindow({ phase: 'end' });
    }

    function addResizeHandles(shell) {
        ['w', 'e', 's', 'sw', 'se'].forEach(function (dir) {
            var handle = document.createElement('div');
            handle.className = 'zchat-resize';
            handle.setAttribute('data-dir', dir);
            handle.addEventListener('pointerdown', onResizeStart);
            handle.addEventListener('pointermove', onResizeMove);
            handle.addEventListener('pointerup', onResizeEnd);
            handle.addEventListener('pointercancel', onResizeEnd);
            handle.addEventListener('lostpointercapture', onResizeEnd);
            shell.appendChild(handle);
        });
    }

    function applyPrefs(prefs) {
        if (!prefs) return;
        ['closeToTray', 'notifications', 'startAtLogin'].forEach(function (key) {
            var input = document.querySelector('#zchat-desktop-settings input[data-pref="' + key + '"]');
            if (input) input.checked = !!prefs[key];
        });

        var autostart = document.querySelector('#zchat-desktop-settings input[data-pref="startAtLogin"]');
        if (autostart && prefs.canAutostart === false) {
            autostart.disabled = true;
            var row = autostart.closest('.zdb-row');
            if (row) row.classList.add('is-disabled');
        }
    }

    function refreshPrefs() {
        if (!desktop || typeof desktop.getPrefs !== 'function') return;
        desktop.getPrefs().then(applyPrefs).catch(function () {});
    }

    function buildDesktopSettings() {
        var content = document.querySelector('#profile-modal .modal-content');
        if (!content || document.getElementById('zchat-desktop-settings')) return;

        var section = document.createElement('div');
        section.id = 'zchat-desktop-settings';
        section.innerHTML = [
            '<div class="settings-section-title">Приложение</div>',
            '<div class="tg-card zdb-card">',
            '  <label class="tg-item zdb-row">',
            '    <div class="tg-icon"><svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 14h5l1 2h6l1-2h5"/></svg></div>',
            '    <div class="tg-text">Сворачивать в трей<span class="zdb-sub">при закрытии окна</span></div>',
            '    <span class="zdb-switch"><input type="checkbox" data-pref="closeToTray"><span class="zdb-slider"></span></span>',
            '  </label>',
            '  <label class="tg-item zdb-row">',
            '    <div class="tg-icon"><svg viewBox="0 0 24 24"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/></svg></div>',
            '    <div class="tg-text">Уведомления<span class="zdb-sub">всплывающие сообщения</span></div>',
            '    <span class="zdb-switch"><input type="checkbox" data-pref="notifications"><span class="zdb-slider"></span></span>',
            '  </label>',
            '  <label class="tg-item zdb-row">',
            '    <div class="tg-icon"><svg viewBox="0 0 24 24"><path d="M12 3v8"/><path d="M5.6 6.6a8 8 0 1 0 12.8 0"/></svg></div>',
            '    <div class="tg-text">Запускать при входе<span class="zdb-sub">в Windows</span></div>',
            '    <span class="zdb-switch"><input type="checkbox" data-pref="startAtLogin"><span class="zdb-slider"></span></span>',
            '  </label>',
            '</div>',
            '<div class="zdb-version">Zchat для Windows<span id="zdb-version-value"></span></div>'
        ].join('');

        var logout = document.getElementById('profile-logout-card');
        if (logout && logout.parentNode === content) content.insertBefore(section, logout);
        else content.appendChild(section);

        section.querySelectorAll('input[data-pref]').forEach(function (input) {
            input.addEventListener('change', function () {
                if (!desktop || typeof desktop.setPref !== 'function') return;
                desktop.setPref(input.getAttribute('data-pref'), input.checked)
                    .then(applyPrefs)
                    .catch(function () {});
            });
        });

        refreshPrefs();

        if (desktop && typeof desktop.info === 'function') {
            desktop.info().then(function (info) {
                var version = document.getElementById('zdb-version-value');
                if (version && info && info.version) version.textContent = ' · ' + info.version;
            }).catch(function () {});
        }

        if (typeof window.openProfile === 'function' && !window.openProfile.__zdbPatched) {
            var originalOpenProfile = window.openProfile;
            var patchedOpenProfile = function () {
                var result = originalOpenProfile.apply(this, arguments);
                var modalContent = document.querySelector('#profile-modal .modal-content');
                if (modalContent) {
                    modalContent.scrollTop = 0;

                    var stopPin = function () {
                        if (pinTop) clearInterval(pinTop);
                        pinTop = null;
                        window.removeEventListener('wheel', stopPin, true);
                        window.removeEventListener('pointerdown', stopPin, true);
                        window.removeEventListener('keydown', stopPin, true);
                    };
                    var pinTop = setInterval(function () {
                        if (modalContent.isConnected && modalContent.scrollTop !== 0) {
                            modalContent.scrollTop = 0;
                        }
                    }, 40);
                    setTimeout(stopPin, 2500);
                    window.addEventListener('wheel', stopPin, true);
                    window.addEventListener('pointerdown', stopPin, true);
                    window.addEventListener('keydown', stopPin, true);
                }
                setTimeout(function () {
                    refreshPrefs();
                    if (typeof window.__zdbSyncBackground === 'function') window.__zdbSyncBackground();
                    applySettingsIcons();
                }, 60);
                return result;
            };
            patchedOpenProfile.__zdbPatched = true;
            window.openProfile = patchedOpenProfile;
        }
    }

    function syncAuthState() {
        var appWrapper = document.getElementById('app-wrapper');
        var loginWindow = document.getElementById('loginWindow');
        var appVisible = !!(appWrapper && appWrapper.style.display === 'block');
        var loginVisible = !!(loginWindow && loginWindow.style.display !== 'none');
        var loggedIn = appVisible || !loginVisible;
        document.body.classList.toggle('zchat-logged-out', !loggedIn);
        if (!loggedIn) {
            var dropdown = document.getElementById('dropdown');
            if (dropdown) dropdown.style.display = 'none';
        }
    }

    function watchAuthState() {
        syncAuthState();
        if (typeof MutationObserver !== 'function') return;
        var observer = new MutationObserver(syncAuthState);
        ['app-wrapper', 'loginWindow'].forEach(function (id) {
            var element = document.getElementById(id);
            if (element) observer.observe(element, { attributes: true, attributeFilter: ['style', 'class'] });
        });
    }

    function buildWindowFrame() {
        if (document.getElementById('zchat-shell')) return;

        var shell = document.createElement('div');
        shell.id = 'zchat-shell';

        var content = document.createElement('div');
        content.id = 'zchat-content';

        var nodes = Array.prototype.slice.call(document.body.childNodes);
        nodes.forEach(function (node) {
            if (node.nodeType === 1 && node.tagName === 'SCRIPT') return;
            // Подсказка долгого нажатия остаётся прямым ребёнком <body>, чтобы её не резали
            // overflow/клип-путь оболочки. Саму панель переносим в #zchat-content: там она
            // живёт в одном контексте наложения с модалками (900 < 1000, а с zn-nav-top — 1001).
            if (node.nodeType === 1 && node.classList && node.classList.contains('zn-tip')) return;
            content.appendChild(node);
        });

        var bar = buildTitlebar();
        shell.appendChild(bar);
        shell.appendChild(content);

        var right = bar.querySelector('.ztb-right');
        var actions = content.querySelector('.sidebar .header-actions');
        if (actions && right) {
            actions.classList.add('ztb-actions');
            right.insertBefore(actions, right.firstChild);
        }

        var dropdown = content.querySelector('#dropdown');
        if (dropdown) shell.appendChild(dropdown);

        addResizeHandles(shell);
        document.body.appendChild(shell);

        buildDesktopSettings();

        if (desktop) {
            if (typeof desktop.onWindowState === 'function') {
                desktop.onWindowState(applyWindowState);
            }
            if (typeof desktop.requestWindowState === 'function') {
                desktop.requestWindowState();
            }
        }
    }

    ready(function () {
        document.body.classList.add('win-desktop');
        buildWindowFrame();
        installScannerFixes();
        buildBackgroundControls();
        installSettingsIcons();
        setupGalleryArrows();
        watchAuthState();

        upgradeComposer();
        patchContextMenus();
        setupDropZone();
        setupShortcuts();

        if (desktop && typeof desktop.onBack === 'function') {
            desktop.onBack(function () {
                if (typeof window.zchatHandleBack === 'function') {
                    window.zchatHandleBack();
                }
            });
        }

        if (desktop && typeof desktop.onOpenChat === 'function') {
            desktop.onOpenChat(function (payload) {
                var tag = payload && payload.tag;
                if (tag && typeof window.zchatOpenChatWhenReady === 'function') {
                    window.zchatOpenChatWhenReady(tag);
                }
            });
        }
    });
})();








