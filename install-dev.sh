#!/usr/bin/env bash
set -Eeuo pipefail

UUID="nexus-battery-guard@sameiflovi"
ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"

if [[ -z "${HOME:-}" ]]; then
    echo "ERROR: no se pudo determinar el directorio personal."
    exit 1
fi

EXTENSION_DIR="$HOME/.local/share/cinnamon/extensions/$UUID"
SOUND_DIR="$HOME/.local/share/nexus-battery-guard/sounds"

fail() {
    echo "ERROR: $1" >&2
    exit 1
}

echo "========================================"
echo "       NEXUS BATTERY GUARD"
echo "       Instalador de desarrollo"
echo "========================================"
echo

# Comprobar herramientas básicas.
command -v install >/dev/null 2>&1 || fail "Falta el comando install."
command -v mkdir >/dev/null 2>&1 || fail "Falta el comando mkdir."

# Comprobar archivos necesarios.
for file in \
    extension.js \
    metadata.json \
    sounds/nexus-battery-low.wav \
    sounds/nexus-battery-critical.wav
do
    [[ -f "$ROOT/$file" ]] || fail "Falta el archivo: $file"
done

# Comprobar que el UUID corresponda al proyecto.
grep -Fq '"uuid": "nexus-battery-guard@sameiflovi"' \
    "$ROOT/metadata.json" ||
    fail "El UUID de metadata.json no coincide."

echo "[OK] Archivos del proyecto verificados."
echo

# Comprobar reproductor de audio.
if command -v paplay >/dev/null 2>&1; then
    echo "[OK] Reproductor de audio disponible: $(command -v paplay)"
else
    echo "[AVISO] No se encontró paplay."
    echo "Las alertas visuales funcionarán, pero no habrá sonido."
    echo "En Linux Mint puedes instalarlo con:"
    echo "sudo apt install pulseaudio-utils"
fi

# Diagnóstico opcional de servicios del sistema.
if command -v busctl >/dev/null 2>&1; then
    if busctl --system status org.freedesktop.UPower \
        >/dev/null 2>&1; then
        echo "[OK] Servicio UPower disponible."
    else
        echo "[AVISO] No se pudo comprobar el servicio UPower."
    fi

    HIBERNATE_RESULT="$(
        busctl --system call \
            org.freedesktop.login1 \
            /org/freedesktop/login1 \
            org.freedesktop.login1.Manager \
            CanHibernate 2>/dev/null || true
    )"

    case "$HIBERNATE_RESULT" in
        's "yes"')
            echo "[OK] El sistema informa que admite hibernación."
            ;;
        's "challenge"')
            echo "[AVISO] Hibernación disponible; puede requerir autorización."
            ;;
        's "no"')
            echo "[AVISO] El sistema informa que no admite hibernación."
            ;;
        's "na"')
            echo "[AVISO] El sistema no dispone de hibernación compatible."
            ;;
        *)
            echo "[AVISO] No se pudo verificar la disponibilidad de hibernación."
            ;;
    esac
else
    echo "[AVISO] busctl no está disponible; se omite el diagnóstico."
fi

echo
echo "Instalando archivos..."

mkdir -p "$EXTENSION_DIR" "$SOUND_DIR"

install -m 644 "$ROOT/extension.js" "$EXTENSION_DIR/extension.js"
install -m 644 "$ROOT/metadata.json" "$EXTENSION_DIR/metadata.json"
install -m 644 "$ROOT/sounds/nexus-battery-low.wav" "$SOUND_DIR/"
install -m 644 "$ROOT/sounds/nexus-battery-critical.wav" "$SOUND_DIR/"

echo
echo "[OK] Archivos instalados correctamente."
echo "Extensión: $EXTENSION_DIR"
echo "Sonidos:   $SOUND_DIR"
echo
echo "Activa o reinicia NEXUS BATTERY GUARD desde"
echo "la aplicación de extensiones de Cinnamon."
