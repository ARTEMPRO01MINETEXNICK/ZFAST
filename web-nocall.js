// Версия для сайта — без звонков.
// Кнопка звонка и экран вызова скрыты стилями; здесь глушим сами вызовы,
// а входящий звонок сразу отклоняем, чтобы у собеседника не висело «Звоним…».
(function () {
    'use strict';

    try { document.documentElement.classList.add('zchat-web'); } catch (e) {}

    function noop() {}
    try { window.startCall = noop; } catch (e) {}
    try { window.acceptCall = noop; } catch (e) {}
    try { window.endCall = function () {}; } catch (e) {}
    try { window.showCallModal = noop; } catch (e) {}

    // Входящий вызов: отклоняем сразу. В чате с этим же человеком остаётся
    // строка «Отклонённый звонок», как и в мобильном приложении.
    try {
        window.zOnCallSignal = async function (ev) {
            try {
                const payload = (ev && ev.message && typeof ev.message === 'object') ? ev.message : ev;
                if (!payload || payload.type !== 'zcall' || !payload.data) return;
                const bytes = await zDecryptBytes({ enc: payload.enc, iv: payload.iv, data: payload.data }, zCallSeed());
                const obj = JSON.parse(__ZTDEC.decode(bytes));
                if (!obj || !obj.from) return;
                if (currentUser && obj.from === currentUser.name) return;
                if (obj.action !== 'offer') return;
                const savedCallId = ZCALL.callId;
                ZCALL.callId = obj.callId || '';
                try { await zCallSend('reject', { to: obj.from }); } catch (e) {}
                try {
                    if (currentChat && currentChat.type === 'friend' && String(currentChat.id) === String(obj.from)) {
                        zWriteCallResult('rejected', 0);
                    }
                } catch (e) {}
                ZCALL.callId = savedCallId;
            } catch (e) {}
        };
    } catch (e) {}
})();
