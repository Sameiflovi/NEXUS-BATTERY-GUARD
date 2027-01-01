const Gio = imports.gi.Gio;
const St = imports.gi.St;
const GLib = imports.gi.GLib;

const Main = imports.ui.main;
const MessageTray = imports.ui.messageTray;

const UUID = "nexus-battery-guard@sameiflovi";
const UPOWER_NAME = "org.freedesktop.UPower";
const UPOWER_PATH = "/org/freedesktop/UPower";
const BATTERY_PATH = "/org/freedesktop/UPower/devices/DisplayDevice";

const LEVEL_30 = 30;
const LEVEL_20 = 20;
const LEVEL_10 = 10;
const LEVEL_7 = 7;
const LEVEL_6 = 6;
const LEVEL_5 = 5;
const POPUP_DURATION_MS = 15000;
const HIBERNATE_COUNTDOWN_SECONDS = 60;
const HIBERNATE_TEST_COUNTDOWN_SECONDS = 5;
const RESUME_CHECK_INTERVAL_SECONDS = 2;
const RESUME_DETECTION_THRESHOLD_SECONDS = 3;
const RESUME_WATCH_MAX_SECONDS = 300;

const SOUND_DIRECTORY =
    GLib.get_home_dir() +
    "/.local/share/nexus-battery-guard/sounds";

const LOW_BATTERY_SOUND =
    SOUND_DIRECTORY + "/nexus-battery-low.wav";

const CRITICAL_BATTERY_SOUND =
    SOUND_DIRECTORY + "/nexus-battery-critical.wav";
const BANNER_DURATION_MS = 5 * 60 * 1000;
const TEST_HOTKEY = "nexus-battery-guard-test-30";
const TEST_ACCELERATOR = "<Super><Alt><Shift>b";
const TEST_HOTKEY_20 = "nexus-battery-guard-test-20";
const TEST_ACCELERATOR_20 = "<Super><Alt><Shift>2";
const TEST_HOTKEY_7 = "nexus-battery-guard-test-7";
const TEST_ACCELERATOR_7 = "<Super><Alt><Shift>7";
const TEST_HOTKEY_5 = "nexus-battery-guard-test-5";
const TEST_ACCELERATOR_5 = "<Super><Alt><Shift>5";
const TEST_HOTKEY_REAL = "nexus-battery-guard-test-real-hibernate";
const TEST_ACCELERATOR_REAL = "<Super><Alt><Shift>h";

let _upowerProxy = null;
let _batteryProxy = null;

let _upowerSignalId = 0;
let _batterySignalId = 0;
let _prepareForSleepSignalId = 0;
let _sleepResumeCheckSourceId = 0;
let _sleepTransitionPending = false;
let _sleepStartRealTime = 0;
let _sleepStartMonotonicTime = 0;

let _fired30 = false;
let _fired20 = false;
let _fired10 = false;
let _fired7 = false;
let _fired6 = false;
let _fired5 = false;
let _testHotkeyRegistered = false;
let _testHotkey20Registered = false;
let _testHotkey7Registered = false;
let _testHotkey5Registered = false;
let _testHotkeyRealRegistered = false;

let _trayPrototype = null;
let _originalShowNotificationCompleted = null;
let _patchedShowNotificationCompleted = null;

let _notificationSources = [];
let _batterySoundProcess = null;
let _paplayPath = null;
let _paplayLookupDone = false;

let _hibernateAvailabilityCheckPending = false;
let _hibernateAvailabilityRequestId = 0;
let _hibernateAvailabilityCancellable = null;

let _criticalPopup = null;
let _criticalPopupTimeoutId = 0;

let _hibernateCountdownSourceId = 0;
let _hibernateCountdownRemaining = 0;
let _hibernateCountdownLabel = null;
let _hibernateCancelButton = null;
let _hibernateCountdownIsTest = false;
let _hibernateManuallyCancelled = false;


/* =========================================================
 * LOGGING
 * ======================================================= */

function logInfo(message) {
    global.log("[NEXUS BATTERY GUARD] " + message);
}

function logError(message) {
    global.logError("[NEXUS BATTERY GUARD] " + message);
}


/* =========================================================
 * UPOWER
 * ======================================================= */

function createUPowerProxy(path, interfaceName) {
    return Gio.DBusProxy.new_for_bus_sync(
        Gio.BusType.SYSTEM,
        Gio.DBusProxyFlags.NONE,
        null,
        UPOWER_NAME,
        path,
        interfaceName,
        null
    );
}

function readProperty(proxy, propertyName) {
    const value = proxy.get_cached_property(propertyName);

    if (!value)
        return null;

    return value.deep_unpack();
}


function clearSleepTransitionWatch() {
    if (_sleepResumeCheckSourceId) {
        try {
            GLib.source_remove(_sleepResumeCheckSourceId);
        } catch (error) {
            logError("No se pudo retirar el monitor de reanudación: " + error);
        }
    }

    _sleepResumeCheckSourceId = 0;
    _sleepTransitionPending = false;
    _sleepStartRealTime = 0;
    _sleepStartMonotonicTime = 0;
}


function getSleepClockDifferenceSeconds() {
    if (!_sleepStartRealTime || !_sleepStartMonotonicTime)
        return 0;

    const realElapsed =
        (GLib.get_real_time() - _sleepStartRealTime) / 1000000;

    const monotonicElapsed =
        (GLib.get_monotonic_time() - _sleepStartMonotonicTime) / 1000000;

    return realElapsed - monotonicElapsed;
}


function finishSystemResume(reason) {
    clearSleepTransitionWatch();

    if (_hibernateCountdownSourceId) {
        cancelHibernateCountdown(reason);
    }

    closeCriticalBatteryPopup();

    logInfo(
        "Equipo reanudado: aviso crítico anterior cerrado. " +
        "Motivo: " + reason + "."
    );
}


function handlePrepareForSleepSignal(parameters) {
    try {
        const values = parameters.deep_unpack();
        const preparingForSleep = Boolean(values[0]);

        if (preparingForSleep) {
            clearSleepTransitionWatch();

            _sleepTransitionPending = true;
            _sleepStartRealTime = GLib.get_real_time();
            _sleepStartMonotonicTime = GLib.get_monotonic_time();

            _sleepResumeCheckSourceId = GLib.timeout_add_seconds(
                GLib.PRIORITY_DEFAULT,
                RESUME_CHECK_INTERVAL_SECONDS,
                () => {
                    if (!_sleepTransitionPending) {
                        _sleepResumeCheckSourceId = 0;
                        return GLib.SOURCE_REMOVE;
                    }

                    const clockDifference =
                        getSleepClockDifferenceSeconds();

                    const monotonicElapsed =
                        (GLib.get_monotonic_time() -
                         _sleepStartMonotonicTime) / 1000000;

                    if (clockDifference >= RESUME_DETECTION_THRESHOLD_SECONDS) {
                        _sleepResumeCheckSourceId = 0;

                        finishSystemResume(
                            "regreso de hibernación detectado (" +
                            clockDifference.toFixed(1) + " segundos)"
                        );

                        return GLib.SOURCE_REMOVE;
                    }

                    if (monotonicElapsed >= RESUME_WATCH_MAX_SECONDS) {
                        _sleepResumeCheckSourceId = 0;
                        clearSleepTransitionWatch();

                        logInfo(
                            "Monitor de reanudación finalizado: " +
                            "no se confirmó la entrada en hibernación."
                        );

                        return GLib.SOURCE_REMOVE;
                    }

                    return GLib.SOURCE_CONTINUE;
                }
            );

            if (!_sleepResumeCheckSourceId)
                throw new Error("No se pudo iniciar el monitor de reanudación.");

            logInfo(
                "systemd-logind avisó que el equipo va a suspenderse o hibernar."
            );

            return;
        }

        if (!_sleepTransitionPending)
            return;

        const clockDifference = getSleepClockDifferenceSeconds();

        if (clockDifference >= RESUME_DETECTION_THRESHOLD_SECONDS) {
            finishSystemResume(
                "señal de reanudación de systemd (" +
                clockDifference.toFixed(1) + " segundos)"
            );
        } else {
            clearSleepTransitionWatch();

            logInfo(
                "La transición de suspensión/hibernación fue cancelada " +
                "o demasiado breve. Se conserva el aviso actual."
            );
        }

    } catch (error) {
        logError("Error procesando la señal de reanudación: " + error);
    }
}


function refreshBattery() {
    if (!_upowerProxy || !_batteryProxy)
        return;

    try {
        const onBattery = readProperty(
            _upowerProxy,
            "OnBattery"
        );

        const percentage = readProperty(
            _batteryProxy,
            "Percentage"
        );

        if (onBattery === null ||
            percentage === null ||
            !Number.isFinite(Number(percentage))) {
            return;
        }

        const level = Number(percentage);

        logInfo(
            "Estado: " +
            (onBattery ? "batería" : "alimentación externa") +
            " | " + level.toFixed(1) + "%"
        );

        // Rearmar todas las alertas al recuperar más del 30%.
        if (level > LEVEL_30) {
            _fired30 = false;
            _fired20 = false;
            _fired10 = false;
            _fired7 = false;
            _fired6 = false;
            _fired5 = false;
            _hibernateManuallyCancelled = false;
        }

        if (!onBattery) {
            if (_hibernateAvailabilityCheckPending) {
                closeCriticalBatteryPopup();
            }

            if (_hibernateCountdownSourceId && !_hibernateCountdownIsTest) {
                cancelHibernateCountdown(
                    "se conectó alimentación externa"
                );
                closeCriticalBatteryPopup();
            }

            if (_fired5 && !_hibernateManuallyCancelled) {
                _fired5 = false;
                logInfo(
                    "Alerta del 5% rearmada al conectar alimentación externa."
                );
            }

            return;
        }

        // Prioridad máxima: 5%.
        if (level <= LEVEL_5 && !_fired5) {
            _fired5 = true;
            _fired6 = true;
            _fired7 = true;
            _fired10 = true;
            _fired20 = true;
            _fired30 = true;

            showCriticalBatteryPopup(level, LEVEL_5, false);
            return;
        }

        // 6%.
        if (level <= LEVEL_6 && !_fired6) {
            _fired6 = true;
            _fired7 = true;
            _fired10 = true;
            _fired20 = true;
            _fired30 = true;

            showCriticalBatteryPopup(level, LEVEL_6, false);
            return;
        }

        // 7%.
        if (level <= LEVEL_7 && !_fired7) {
            _fired7 = true;
            _fired10 = true;
            _fired20 = true;
            _fired30 = true;

            showCriticalBatteryPopup(level, LEVEL_7, false);
            return;
        }

        // 10%.
        if (level <= LEVEL_10 && !_fired10) {
            _fired10 = true;
            _fired20 = true;
            _fired30 = true;

            showCriticalBatteryPopup(level, LEVEL_10, false);
            return;
        }

        // 20%.
        if (level <= LEVEL_20 && !_fired20) {
            _fired20 = true;
            _fired30 = true;

            showCriticalBatteryPopup(level, LEVEL_20, false);
            return;
        }

        // El 30% conserva la notificación original de Cinnamon.
        if (level <= LEVEL_30 && !_fired30) {
            _fired30 = true;
            showBattery30Notification(level, false);
        }

    } catch (error) {
        logError("Error leyendo UPower: " + error);
    }
}

/* =========================================================
 * DURACIÓN PERSONALIZADA DE LA NOTIFICACIÓN
 *
 * Solo afecta a las notificaciones marcadas por NEXUS.
 * No cambia la duración global de Cinnamon.
 * ======================================================= */

function installNotificationPatch() {
    _trayPrototype = MessageTray.MessageTray.prototype;

    if (typeof _trayPrototype._showNotificationCompleted !== "function")
        throw new Error(
            "No se encontró el método de duración de Cinnamon."
        );

    _originalShowNotificationCompleted =
        _trayPrototype._showNotificationCompleted;

    _patchedShowNotificationCompleted = function() {
        const notification = this._notification;

        const customDuration =
            notification &&
            notification._nexusBatteryGuardDurationMs;

        _originalShowNotificationCompleted.apply(
            this,
            arguments
        );

        if (customDuration &&
            this._notification === notification &&
            !this._notificationRemoved &&
            !notification._destroyed) {

            this._updateNotificationTimeout(customDuration);
        }
    };

    _trayPrototype._showNotificationCompleted =
        _patchedShowNotificationCompleted;

    if (_trayPrototype._showNotificationCompleted !==
        _patchedShowNotificationCompleted) {
        throw new Error("No se pudo instalar el ajuste de duración.");
    }
}

function removeNotificationPatch() {
    if (_trayPrototype &&
        _trayPrototype._showNotificationCompleted ===
        _patchedShowNotificationCompleted) {

        _trayPrototype._showNotificationCompleted =
            _originalShowNotificationCompleted;
    }

    _trayPrototype = null;
    _originalShowNotificationCompleted = null;
    _patchedShowNotificationCompleted = null;
}


/* =========================================================
 * NOTIFICACIÓN DEL 30%
 * ======================================================= */

function showBattery30Notification(percentage, isTest) {
    try {
        if (!Main.messageTray)
            throw new Error("MessageTray no está disponible.");

        const source = new MessageTray.SystemNotificationSource();

        Main.messageTray.add(source);

        const icon = new St.Icon({
            icon_name: "battery-low-symbolic",
            icon_type: St.IconType.SYMBOLIC,
            icon_size: 24
        });

        const title = isTest
            ? "PRUEBA — Batería baja: 30 %"
            : "Batería baja: 30 %";

        const body = isTest
            ? "Tu batería está al 30 %. Se recomienda conectar el cargador."
            : "Tu batería está al " +
              Math.round(percentage) +
              "%. Se recomienda conectar el cargador.";

        const notification = new MessageTray.Notification(
            source,
            title,
            body,
            { icon: icon }
        );

        notification.setUrgency(MessageTray.Urgency.NORMAL);

        // No eliminar al desaparecer el banner.
        // Cinnamon podrá conservarla en el historial.
        notification.setTransient(false);

        notification._nexusBatteryGuard = true;
        notification._nexusBatteryGuardDurationMs =
            BANNER_DURATION_MS;

        // Mantener la fuente mientras Cinnamon administra la notificación.
        _notificationSources.push(source);

        source.notify(notification);

        logInfo(
            "Notificación del 30% enviada. " +
            "Duración: 5 minutos."
        );

    } catch (error) {
        logError("No se pudo mostrar la notificación: " + error);
    }
}


/* =========================================================
 * NOTIFICACIÓN CRÍTICA DEL 20%
 * ======================================================= */

function playBatteryAlertSound(isCritical, logPlayback = true) {
    try {
        const filename = isCritical
            ? CRITICAL_BATTERY_SOUND
            : LOW_BATTERY_SOUND;

        if (!Gio.File.new_for_path(filename).query_exists(null)) {
            throw new Error("No se encontró el archivo: " + filename);
        }

        // Evitar sonidos simultáneos durante la cuenta regresiva.
        if (_batterySoundProcess)
            return;

        if (!_paplayLookupDone) {
            _paplayPath = GLib.find_program_in_path("paplay");
            _paplayLookupDone = true;

            if (!_paplayPath) {
                logError(
                    "No se encontró paplay. Las alertas visuales seguirán funcionando, " +
                    "pero no habrá sonido. Instala el paquete que proporciona paplay " +
                    "(por ejemplo, pulseaudio-utils en Debian/Ubuntu)."
                );
            }
        }

        if (!_paplayPath)
            return;

        const process = Gio.Subprocess.new(
            [_paplayPath, filename],
            Gio.SubprocessFlags.STDOUT_SILENCE |
            Gio.SubprocessFlags.STDERR_SILENCE
        );

        _batterySoundProcess = process;

        process.wait_async(null, (proc, result) => {
            try {
                proc.wait_finish(result);

                if (!proc.get_successful()) {
                    logError("paplay terminó con un error.");
                }
            } catch (error) {
                logError("Error esperando el reproductor: " + error);
            }

            if (_batterySoundProcess === proc)
                _batterySoundProcess = null;
        });

        if (logPlayback) {
            logInfo(
                "Sonido enviado a paplay: " +
                (isCritical ? "batería crítica." : "batería baja.")
            );
        }

    } catch (error) {
        logError("No se pudo reproducir el sonido: " + error);
    }
}



function formatCountdownTime(totalSeconds) {
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;

    return String(minutes).padStart(2, "0") +
        ":" +
        String(seconds).padStart(2, "0");
}


function cancelHibernateCountdown(reason, userInitiated = false) {
    if (!_hibernateCountdownSourceId)
        return false;

    const wasTest = _hibernateCountdownIsTest;

    if (!wasTest && userInitiated)
        _hibernateManuallyCancelled = true;

    const sourceId = _hibernateCountdownSourceId;

    _hibernateCountdownSourceId = 0;
    _hibernateCountdownRemaining = 0;
    _hibernateCountdownIsTest = false;

    try {
        GLib.source_remove(sourceId);
    } catch (error) {
        logError("No se pudo retirar el cronómetro: " + error);
    }

    if (_hibernateCountdownLabel) {
        try {
            _hibernateCountdownLabel.set_text(
                wasTest
                    ? "Simulación cancelada."
                    : "Hibernación cancelada."
            );
        } catch (error) {
            logError("No se pudo actualizar el contador: " + error);
        }
    }

    if (_hibernateCancelButton)
        _hibernateCancelButton.hide();

    logInfo(
        (wasTest ? "Simulación" : "Cuenta regresiva de hibernación") +
        " cancelada: " + reason + "."
    );

    return true;
}


function cancelHibernateAvailabilityCheck() {
    _hibernateAvailabilityRequestId++;

    const cancellable = _hibernateAvailabilityCancellable;

    _hibernateAvailabilityCancellable = null;
    _hibernateAvailabilityCheckPending = false;

    if (cancellable)
        cancellable.cancel();
}


function checkHibernateAvailability(callback) {
    if (_hibernateAvailabilityCheckPending)
        return;

    const requestId = ++_hibernateAvailabilityRequestId;
    const cancellable = new Gio.Cancellable();

    _hibernateAvailabilityCancellable = cancellable;
    _hibernateAvailabilityCheckPending = true;

    try {
        Gio.DBus.system.call(
            "org.freedesktop.login1",
            "/org/freedesktop/login1",
            "org.freedesktop.login1.Manager",
            "CanHibernate",
            null,
            null,
            Gio.DBusCallFlags.NONE,
            5000,
            cancellable,
            (connection, result) => {
                let status = null;
                let requestError = null;

                // Finalizar siempre la operación D-Bus, incluso si fue cancelada.
                try {
                    status = connection.call_finish(result).deep_unpack()[0];
                } catch (error) {
                    requestError = error;
                }

                // Ignorar respuestas antiguas o consultas canceladas.
                if (requestId !== _hibernateAvailabilityRequestId)
                    return;

                _hibernateAvailabilityCheckPending = false;
                _hibernateAvailabilityCancellable = null;

                if (requestError) {
                    logError(
                        "No se pudo comprobar la hibernación: " +
                        requestError
                    );

                    callback(false, "error");
                    return;
                }

                const available =
                    status === "yes" || status === "challenge";

                callback(available, status);
            }
        );

    } catch (error) {
        if (requestId !== _hibernateAvailabilityRequestId)
            return;

        _hibernateAvailabilityCheckPending = false;
        _hibernateAvailabilityCancellable = null;

        logError(
            "Error iniciando la comprobación de hibernación: " + error
        );

        callback(false, "error");
    }
}


function requestSystemHibernate() {
    logInfo(
        "Cuenta regresiva finalizada. Solicitando hibernación a systemd-logind."
    );

    try {
        Gio.DBus.system.call(
            "org.freedesktop.login1",
            "/org/freedesktop/login1",
            "org.freedesktop.login1.Manager",
            "Hibernate",
            new GLib.Variant("(b)", [true]),
            null,
            Gio.DBusCallFlags.NONE,
            -1,
            null,
            (connection, result) => {
                try {
                    connection.call_finish(result);

                    logInfo(
                        "systemd-logind aceptó la solicitud de hibernación."
                    );

                } catch (error) {
                    logError(
                        "No se pudo ejecutar la hibernación: " + error
                    );

                    if (_hibernateCountdownLabel) {
                        _hibernateCountdownLabel.set_text(
                            "No se pudo iniciar la hibernación. Conecta el cargador."
                        );
                    }

                    if (_hibernateCancelButton)
                        _hibernateCancelButton.show();
                }
            }
        );

    } catch (error) {
        logError("No se pudo solicitar la hibernación: " + error);

        if (_hibernateCountdownLabel) {
            _hibernateCountdownLabel.set_text(
                "No se pudo iniciar la hibernación. Conecta el cargador."
            );
        }

        if (_hibernateCancelButton)
            _hibernateCancelButton.show();
    }
}


function startHibernateCountdown(isTest) {
    const testMode = Boolean(isTest);

    if (_hibernateCountdownSourceId)
        cancelHibernateCountdown("se inició un nuevo contador");

    if (!_hibernateCountdownLabel)
        throw new Error("No existe el indicador visual del cronómetro.");

    // La simulación no consulta ni solicita hibernación real.
    if (testMode) {
        runHibernateCountdown(true);
        return;
    }

    _hibernateCountdownLabel.set_text(
        "Comprobando si el sistema admite la hibernación..."
    );

    checkHibernateAvailability((available, status) => {
        if (!_hibernateCountdownLabel)
            return;

        if (!available) {
            let message;

            if (status === "na") {
                message =
                    "Este equipo o su configuración no admite la hibernación. " +
                    "Conecta el cargador.";
            } else if (status === "no") {
                message =
                    "Tu usuario no tiene permiso para hibernar el equipo. " +
                    "Conecta el cargador.";
            } else if (
                status === "inhibited" ||
                status === "inhibitor-blocked" ||
                status === "challenge-inhibitor-blocked"
            ) {
                message =
                    "La hibernación está bloqueada por el sistema. " +
                    "Conecta el cargador.";
            } else {
                message =
                    "No se pudo comprobar la disponibilidad de hibernación. " +
                    "No se iniciará automáticamente. Conecta el cargador.";
            }

            _hibernateCountdownLabel.set_text(message);

            if (_hibernateCancelButton)
                _hibernateCancelButton.hide();

            logError(
                "Cuenta regresiva no iniciada. Estado de hibernación: " +
                status + "."
            );

            return;
        }

        if (status === "challenge") {
            logInfo(
                "La hibernación está disponible, pero puede requerir autorización."
            );
        }

        runHibernateCountdown(false);
    });
}


function runHibernateCountdown(testMode) {
    const duration = testMode
        ? HIBERNATE_TEST_COUNTDOWN_SECONDS
        : HIBERNATE_COUNTDOWN_SECONDS;

    _hibernateCountdownRemaining = duration;
    _hibernateCountdownIsTest = testMode;

    const updateLabel = () => {
        if (!_hibernateCountdownLabel)
            return;

        const prefix = testMode
            ? "SIMULACIÓN: hibernación en "
            : "Hibernación automática en ";

        _hibernateCountdownLabel.set_text(
            prefix + formatCountdownTime(_hibernateCountdownRemaining)
        );
    };

    updateLabel();

    _hibernateCountdownSourceId = GLib.timeout_add(
        GLib.PRIORITY_DEFAULT,
        1000,
        () => {
            if (_hibernateCountdownRemaining > 0)
                _hibernateCountdownRemaining--;

            updateLabel();

            if (_hibernateCountdownRemaining > 0) {
                playBatteryAlertSound(true, false);
                return GLib.SOURCE_CONTINUE;
            }

            _hibernateCountdownSourceId = 0;
            _hibernateCountdownRemaining = 0;
            _hibernateCountdownIsTest = false;

            if (testMode) {
                if (_hibernateCountdownLabel) {
                    _hibernateCountdownLabel.set_text(
                        "PRUEBA COMPLETADA: NO SE HIBERNÓ EL EQUIPO."
                    );
                }

                if (_hibernateCancelButton)
                    _hibernateCancelButton.hide();

                logInfo(
                    "Simulación completada. La hibernación real fue omitida."
                );

            } else {
                if (_hibernateCountdownLabel) {
                    _hibernateCountdownLabel.set_text(
                        "Tiempo agotado. Solicitando hibernación..."
                    );
                }

                if (_hibernateCancelButton)
                    _hibernateCancelButton.hide();

                requestSystemHibernate();
            }

            return GLib.SOURCE_REMOVE;
        }
    );

    if (!_hibernateCountdownSourceId)
        throw new Error("No se pudo iniciar el cronómetro.");

    logInfo(
        (testMode ? "Simulación del cronómetro iniciada: " :
                    "Cuenta regresiva de hibernación iniciada: ") +
        duration + " segundos."
    );
}


function closeCriticalBatteryPopup() {
    cancelHibernateAvailabilityCheck();

    if (_criticalPopupTimeoutId) {
        GLib.source_remove(_criticalPopupTimeoutId);
        _criticalPopupTimeoutId = 0;
    }

    const popup = _criticalPopup;
    _criticalPopup = null;

    if (popup) {
        try {
            Main.layoutManager.removeChrome(popup);
        } catch (error) {
            logError("Error retirando el cuadro emergente: " + error);
        }

        try {
            popup.destroy();
        } catch (error) {
            logError("Error destruyendo el cuadro emergente: " + error);
        }
    }

    _hibernateCountdownLabel = null;
    _hibernateCancelButton = null;
}


function showCriticalBatteryPopup(percentage, threshold, isTest) {
    try {
        if (!Main.layoutManager || !Main.layoutManager.primaryMonitor)
            throw new Error("No está disponible el monitor principal.");

        const alerts = {
            20: {
                title: "Batería baja",
                message: "Conecta el cargador para continuar."
            },
            10: {
                title: "Batería muy baja",
                message: "Conecta el cargador ahora."
            },
            7: {
                title: "Batería en reserva",
                message: "Queda muy poca energía. Conecta el cargador inmediatamente."
            },
            6: {
                title: "Batería críticamente baja",
                message: "Conecta el cargador ahora para evitar que el equipo se apague."
            },
            5: {
                title: "Batería en nivel crítico",
                message: "El equipo podría apagarse en cualquier momento. Conecta el cargador."
            }
        };

        const alert = alerts[threshold];

        if (!alert)
            throw new Error("Nivel de batería no reconocido: " + threshold);

        // Retirar una alerta anterior y cualquier contador asociado.
        if (_hibernateCountdownSourceId) {
            cancelHibernateCountdown("la alerta fue reemplazada");
        }

        closeCriticalBatteryPopup();

        const displayedPercentage = Math.round(percentage);

        const card = new St.BoxLayout({
            vertical: true,
            reactive: true,
            track_hover: true,
            style:
                "background-color: rgba(24, 28, 38, 0.97);" +
                "border: 1px solid rgba(255, 255, 255, 0.16);" +
                "border-radius: 16px;" +
                "padding: 22px;" +
                "min-width: 430px;" +
                "max-width: 430px;"
        });
        card.get_layout_manager().set_spacing(16);

        // Cabecera.
        const header = new St.BoxLayout({
            vertical: false,
            x_expand: true
        });
        header.get_layout_manager().set_spacing(10);

        const brand = new St.Label({
            text: "NEXUS BATTERY GUARD",
            style:
                "font-size: 11px;" +
                "font-weight: 700;" +
                "color: #aab4c4;"
        });

        brand.x_expand = true;

        const closeButton = new St.Button({
            label: "×",
            reactive: true,
            can_focus: true,
            style:
                "font-size: 21px;" +
                "font-weight: bold;" +
                "padding: 2px 9px;" +
                "border-radius: 8px;" +
                "background-color: rgba(255,255,255,0.08);" +
                "color: #ffffff;"
        });

        closeButton.connect("clicked", () => {
            cancelHibernateCountdown(
                "ventana cerrada por el usuario",
                true
            );
            closeCriticalBatteryPopup();
        });

        header.add_child(brand);
        header.add_child(closeButton);

        // Contenido principal.
        const content = new St.BoxLayout({
            vertical: false,
            x_expand: true
        });
        content.get_layout_manager().set_spacing(18);

        const icon = new St.Icon({
            icon_name: "battery-caution-symbolic",
            icon_type: St.IconType.SYMBOLIC,
            icon_size: 56,
            style: "color: #ef5555;"
        });

        const details = new St.BoxLayout({
            vertical: true,
            x_expand: true
        });
        details.get_layout_manager().set_spacing(5);

        const title = new St.Label({
            text: (isTest ? "PRUEBA — " : "") + alert.title,
            style:
                "font-size: 19px;" +
                "font-weight: 700;" +
                "color: #f8fafc;"
        });

        const percentageLabel = new St.Label({
            text: displayedPercentage + " %",
            style:
                "font-size: 40px;" +
                "font-weight: 800;" +
                "color: #f87171;"
        });

        const message = new St.Label({
            text: isTest
                ? "Vista previa de la alerta de batería al " +
                  threshold + "%."
                : "Tu batería está al " +
                  displayedPercentage + "%. " +
                  alert.message,
            style:
                "font-size: 14px;" +
                "color: #e5e7eb;"
        });

        message.clutter_text.line_wrap = true;

        let countdownLabel = null;

        if (threshold === LEVEL_5) {
            const initialSeconds = isTest
                ? HIBERNATE_TEST_COUNTDOWN_SECONDS
                : HIBERNATE_COUNTDOWN_SECONDS;

            countdownLabel = new St.Label({
                text: (isTest
                    ? "SIMULACIÓN: hibernación en "
                    : "Hibernación automática en ") +
                    formatCountdownTime(initialSeconds),
                style:
                    "font-size: 16px;" +
                    "font-weight: 800;" +
                    "color: #fca5a5;"
            });

            countdownLabel.clutter_text.line_wrap = true;
            _hibernateCountdownLabel = countdownLabel;
        }

        details.add_child(title);
        details.add_child(percentageLabel);
        details.add_child(message);

        if (countdownLabel)
            details.add_child(countdownLabel);

        content.add_child(icon);
        content.add_child(details);

        // Firma del proyecto.
        const footer = new St.Label({
            text: UUID,
            style:
                "font-size: 10px;" +
                "color: #9ca3af;"
        });

        card.add_child(header);
        card.add_child(content);

        if (threshold === LEVEL_5) {
            const cancelButton = new St.Button({
                label: isTest
                    ? "Cancelar prueba"
                    : "Cancelar hibernación",
                reactive: true,
                can_focus: true,
                style:
                    "font-size: 13px;" +
                    "font-weight: 700;" +
                    "padding: 9px 14px;" +
                    "border-radius: 8px;" +
                    "background-color: rgba(248, 113, 113, 0.16);" +
                    "color: #fecaca;"
            });

            cancelButton.connect("clicked", () => {
                cancelHibernateCountdown(
                    isTest
                        ? "prueba cancelada por el usuario"
                        : "cancelada por el usuario",
                    !isTest
                );
                closeCriticalBatteryPopup();
            });

            card.add_child(cancelButton);
            _hibernateCancelButton = cancelButton;
        }

        card.add_child(footer);

        // Mostrar el cuadro en el centro del monitor principal.
        _criticalPopup = card;

        Main.layoutManager.addChrome(card, {
            visibleInFullscreen: true,
            affectsInputRegion: true
        });

        card.opacity = 0;
        card.show();

        const monitor = Main.layoutManager.primaryMonitor;

        const x = monitor.x +
            (monitor.width - card.width) / 2;

        const y = monitor.y +
            (monitor.height - card.height) / 2;

        card.set_position(x, y);
        card.opacity = 255;

        // El aviso del 5% permanece visible durante el cronómetro.
        if (threshold !== LEVEL_5) {
            _criticalPopupTimeoutId = GLib.timeout_add(
                GLib.PRIORITY_DEFAULT,
                POPUP_DURATION_MS,
                () => {
                    _criticalPopupTimeoutId = 0;
                    closeCriticalBatteryPopup();
                    return GLib.SOURCE_REMOVE;
                }
            );
        }

        playBatteryAlertSound(threshold <= LEVEL_7);

        if (threshold === LEVEL_5)
            startHibernateCountdown(isTest);

        logInfo(
            "Ventana emergente mostrada: " +
            threshold + "% | Nivel actual: " +
            displayedPercentage + "%."
        );

    } catch (error) {
        cancelHibernateCountdown("error al mostrar la alerta");
        closeCriticalBatteryPopup();
        logError("No se pudo mostrar la ventana emergente: " + error);
    }
}

/* =========================================================
 * ATAJO PROVISIONAL DE DESARROLLO
 * ======================================================= */

function installTestHotkey() {
    if (!Main.keybindingManager)
        throw new Error("No está disponible el gestor de atajos.");

    _testHotkeyRegistered = Main.keybindingManager.addHotKey(
        TEST_HOTKEY,
        TEST_ACCELERATOR,
        () => {
            showBattery30Notification(30, true);
        }
    );

    if (_testHotkeyRegistered) {
        logInfo(
            "Atajo de prueba registrado: Super+Alt+Shift+B."
        );
    } else {
        logError("No se pudo registrar el atajo de prueba.");
    }
}


function installTestHotkey20() {
    if (!Main.keybindingManager)
        throw new Error("No está disponible el gestor de atajos.");

    _testHotkey20Registered = Main.keybindingManager.addHotKey(
        TEST_HOTKEY_20,
        TEST_ACCELERATOR_20,
        () => {
            showCriticalBatteryPopup(20, 20, true);
        }
    );

    if (_testHotkey20Registered) {
        logInfo(
            "Atajo de prueba registrado: Super+Alt+Shift+2."
        );
    } else {
        logError("No se pudo registrar el atajo de prueba del 20%.");
    }
}


function installTestHotkey7() {
    if (!Main.keybindingManager)
        throw new Error("No está disponible el gestor de atajos.");

    _testHotkey7Registered = Main.keybindingManager.addHotKey(
        TEST_HOTKEY_7,
        TEST_ACCELERATOR_7,
        () => {
            showCriticalBatteryPopup(7, 7, true);
        }
    );

    if (_testHotkey7Registered) {
        logInfo(
            "Atajo de prueba registrado: Super+Alt+Shift+7."
        );
    } else {
        logError("No se pudo registrar el atajo de prueba del 7%.");
    }
}



function installTestHotkey5() {
    if (!Main.keybindingManager)
        throw new Error("No está disponible el gestor de atajos.");

    _testHotkey5Registered = Main.keybindingManager.addHotKey(
        TEST_HOTKEY_5,
        TEST_ACCELERATOR_5,
        () => {
            showCriticalBatteryPopup(5, 5, true);
        }
    );

    if (_testHotkey5Registered) {
        logInfo(
            "Atajo de prueba registrado: Super+Alt+Shift+5. " +
            "Simula el contador sin hibernar."
        );
    } else {
        logError("No se pudo registrar el atajo de prueba del 5%.");
    }
}


function installTestHotkeyReal() {
    if (!Main.keybindingManager)
        throw new Error("No está disponible el gestor de atajos.");

    _testHotkeyRealRegistered = Main.keybindingManager.addHotKey(
        TEST_HOTKEY_REAL,
        TEST_ACCELERATOR_REAL,
        () => {
            if (_hibernateCountdownSourceId) {
                logInfo(
                    "Prueba real no iniciada: ya existe una cuenta regresiva activa."
                );
                return;
            }

            logInfo(
                "Prueba manual de hibernación real solicitada por el usuario."
            );

            showCriticalBatteryPopup(5, 5, false);
        }
    );

    if (_testHotkeyRealRegistered) {
        logInfo(
            "Atajo temporal registrado: Super+Alt+Shift+H. " +
            "Inicia la cuenta regresiva REAL de 60 segundos."
        );
    } else {
        logError(
            "No se pudo registrar el atajo temporal de hibernación real."
        );
    }
}


/* =========================================================
 * INICIALIZACIÓN
 * ======================================================= */

function init(metadata) {
    logInfo("Inicializando versión 5.1.0.");
}


/* =========================================================
 * ACTIVACIÓN
 * ======================================================= */

function enable() {
    try {
        installNotificationPatch();

        _upowerProxy = createUPowerProxy(
            UPOWER_PATH,
            UPOWER_NAME
        );

        _batteryProxy = createUPowerProxy(
            BATTERY_PATH,
            "org.freedesktop.UPower.Device"
        );

        _upowerSignalId = _upowerProxy.connect(
            "g-properties-changed",
            refreshBattery
        );

        _batterySignalId = _batteryProxy.connect(
            "g-properties-changed",
            refreshBattery
        );

        _prepareForSleepSignalId = Gio.DBus.system.signal_subscribe(
            "org.freedesktop.login1",
            "org.freedesktop.login1.Manager",
            "PrepareForSleep",
            "/org/freedesktop/login1",
            null,
            Gio.DBusSignalFlags.NONE,
            (connection, senderName, objectPath, interfaceName, signalName, parameters) => {
                handlePrepareForSleepSignal(parameters);
            }
        );

        if (!_prepareForSleepSignalId)
            throw new Error("No se pudo registrar la señal de reanudación de systemd-logind.");

        logInfo("Monitor de suspensión e hibernación registrado.");

        installTestHotkey();
        installTestHotkey20();
        installTestHotkey7();
        installTestHotkey5();
        installTestHotkeyReal();

        refreshBattery();

        logInfo("Versión 5.1.0 activada correctamente.");

    } catch (error) {
        disable();

        logError("No se pudo activar la extensión: " + error);

        throw error;
    }
}


/* =========================================================
 * DESACTIVACIÓN
 * ======================================================= */

function disable() {
    if (_prepareForSleepSignalId) {
        try {
            Gio.DBus.system.signal_unsubscribe(_prepareForSleepSignalId);
        } catch (error) {
            logError("Error retirando la señal de reanudación: " + error);
        }

        _prepareForSleepSignalId = 0;
    }

    clearSleepTransitionWatch();

    if (_upowerProxy && _upowerSignalId) {
        _upowerProxy.disconnect(_upowerSignalId);
    }

    if (_batteryProxy && _batterySignalId) {
        _batteryProxy.disconnect(_batterySignalId);
    }

    _upowerSignalId = 0;
    _batterySignalId = 0;

    _upowerProxy = null;
    _batteryProxy = null;

    if (_testHotkeyRegistered && Main.keybindingManager) {
        try {
            Main.keybindingManager.removeHotKey(TEST_HOTKEY);
        } catch (error) {
            logError("Error retirando el atajo de prueba: " + error);
        }
    }

    if (_testHotkey20Registered && Main.keybindingManager) {
        try {
            Main.keybindingManager.removeHotKey(TEST_HOTKEY_20);
        } catch (error) {
            logError("Error retirando el atajo del 20%: " + error);
        }
    }

    if (_testHotkey7Registered && Main.keybindingManager) {
        try {
            Main.keybindingManager.removeHotKey(TEST_HOTKEY_7);
        } catch (error) {
            logError("Error retirando el atajo de prueba del 7%: " + error);
        }
    }

    if (_testHotkey5Registered && Main.keybindingManager) {
        try {
            Main.keybindingManager.removeHotKey(TEST_HOTKEY_5);
        } catch (error) {
            logError("Error retirando el atajo de prueba del 5%: " + error);
        }
    }

    if (_testHotkeyRealRegistered && Main.keybindingManager) {
        try {
            Main.keybindingManager.removeHotKey(TEST_HOTKEY_REAL);
        } catch (error) {
            logError("Error retirando el atajo temporal de hibernación: " + error);
        }
    }

    _testHotkeyRegistered = false;
    _testHotkey20Registered = false;
    _testHotkey7Registered = false;
    _testHotkey5Registered = false;
    _testHotkeyRealRegistered = false;

    cancelHibernateCountdown("extensión desactivada");

    if (_batterySoundProcess) {
        try {
            _batterySoundProcess.force_exit();
        } catch (error) {
            logError("Error deteniendo el reproductor: " + error);
        }

        _batterySoundProcess = null;
    }

    _paplayPath = null;
    _paplayLookupDone = false;

    closeCriticalBatteryPopup();
    removeNotificationPatch();

    _notificationSources = [];
    _fired30 = false;
    _fired20 = false;
    _fired10 = false;
    _fired7 = false;
    _fired6 = false;
    _fired5 = false;
    _hibernateManuallyCancelled = false;

    logInfo("Extensión desactivada y métodos restaurados.");
}
