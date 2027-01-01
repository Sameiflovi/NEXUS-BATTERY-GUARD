# NEXUS BATTERY GUARD — Documentación técnica (BETA)

> **Borrador de trabajo.** Este documento es una versión ampliada para revisión y preparación de la futura documentación web. No es la guía principal para usuarios nuevos. Puede cambiar mientras se revisan el código, las pruebas y las capturas de pantalla.

## 1. Resumen

NEXUS BATTERY GUARD es una extensión de Cinnamon identificada por el UUID `nexus-battery-guard@sameiflovi`. La versión documentada en este borrador es **5.1.0** y el metadato del proyecto declara compatibilidad con **Cinnamon 6.8**.

La extensión obtiene el estado de batería desde UPower, presenta notificaciones y ventanas emergentes propias, reproduce alertas mediante `paplay` cuando está disponible y puede solicitar la hibernación a través de la integración de gestión de energía del sistema.

## 2. Dependencias y entorno

| Elemento | Uso |
|---|---|
| Cinnamon 6.8 | Entorno de escritorio y API de extensiones |
| UPower | Estado de alimentación y porcentaje de batería |
| D-Bus | Comunicación con UPower y systemd-logind |
| `paplay` | Reproducción de archivos WAV |
| `busctl` | Comprobaciones de diagnóstico opcionales del instalador |
| systemd-logind | Señal `PrepareForSleep` para observar suspensión/reanudación |

La ausencia de `paplay` no debería impedir las alertas visuales. El instalador informa de esta situación y sugiere instalar `pulseaudio-utils` en sistemas Debian/Ubuntu.

## 3. Umbrales y comportamiento

Los umbrales definidos en el código son:

- 30%: notificación de batería baja.
- 20%, 10%, 7%, 6% y 5%: alertas progresivas.
- 5%: nivel crítico que activa la ventana crítica y la cuenta regresiva real.

La cuenta regresiva real está definida por `HIBERNATE_COUNTDOWN_SECONDS = 60`. La simulación utiliza `HIBERNATE_TEST_COUNTDOWN_SECONDS = 5`.

La cuenta regresiva real puede cancelarse desde la interfaz. El código también la cancela si detecta que se conectó alimentación externa o si la extensión se desactiva. La extensión consulta la disponibilidad de hibernación; el resultado depende de la política y configuración del sistema anfitrión.

**No describir la hibernación como garantizada.** La extensión solicita la acción, pero no puede garantizar que el sistema la permita o complete.

## 4. Atajos de desarrollo

Estos atajos están registrados por la versión actual y se incluyen para pruebas. Deben identificarse como funciones de desarrollo, no como controles de uso cotidiano.

| Atajo | Función |
|---|---|
| `Super + Alt + Shift + B` | Notificación de prueba del 30% |
| `Super + Alt + Shift + 2` | Alerta de prueba del 20% |
| `Super + Alt + Shift + 7` | Alerta de prueba del 7% |
| `Super + Alt + Shift + 5` | Alerta del 5% con contador de prueba de 5 segundos |
| `Super + Alt + Shift + H` | Cuenta regresiva REAL de 60 segundos y solicitud de hibernación |

El atajo H no es una simulación segura: puede hibernar el equipo. Cualquier documentación o captura de esta función debe incluir una advertencia visible y recomendar guardar el trabajo.

## 5. Instalación y archivos

El instalador `install-dev.sh`:

1. Comprueba que exista el directorio personal.
2. Comprueba herramientas básicas y archivos obligatorios.
3. Comprueba que el UUID de `metadata.json` corresponda a la extensión.
4. Comprueba si `paplay` está disponible y muestra una recomendación si falta.
5. Intenta consultar UPower y la disponibilidad de hibernación mediante `busctl`.
6. Copia `extension.js` y `metadata.json` a `~/.local/share/cinnamon/extensions/nexus-battery-guard@sameiflovi`.
7. Copia los dos sonidos de NEXUS a `~/.local/share/nexus-battery-guard/sounds`.

Comandos de instalación desde una copia clonada:

```bash
git clone https://github.com/Sameiflovi/NEXUS-BATTERY-GUARD.git
cd NEXUS-BATTERY-GUARD
bash install-dev.sh
```

Después se debe activar o volver a activar la extensión desde la aplicación de Extensiones de Cinnamon.

## 6. Estructura conocida

```text
NEXUS-BATTERY-GUARD/
├── extension.js
├── metadata.json
├── install-dev.sh
├── README.md
├── LICENSE
└── sounds/
    ├── nexus-battery-low.wav
    └── nexus-battery-critical.wav
```

La estructura anterior enumera los archivos principales conocidos. No representa necesariamente todos los archivos auxiliares o locales del directorio de trabajo.

## 7. Capturas pendientes para la documentación

Cuando estén listas, se recomienda guardarlas en una carpeta de imágenes de documentación y enlazarlas desde el README principal. Capturas sugeridas:

1. Vista general de la extensión en Cinnamon.
2. Notificación del 30%.
3. Alerta de batería baja.
4. Alerta crítica del 5% con cuenta regresiva.
5. Cuenta regresiva de prueba, claramente identificada como simulación.
6. Vista de Extensiones de Cinnamon mostrando la extensión activada.

No usar una captura de la prueba real de hibernación como si fuera una simulación.

## 8. Preparación de la futura página web

La futura página web puede ser la puerta de entrada para usuarios que no quieran leer documentación técnica. Se recomienda que tenga:

- Una explicación breve y visual de qué hace el proyecto.
- Una sección de requisitos y compatibilidad.
- Una guía de instalación paso a paso, con capturas.
- Una explicación sencilla de las alertas y del comportamiento al 5%.
- Una sección de preguntas frecuentes y solución de problemas.
- Un acceso separado a la documentación técnica para desarrolladores.

Hasta que esa web exista y esté publicada, el README principal debe indicar claramente que la guía visual está en preparación y ofrecer instrucciones de instalación reales. No se debe enlazar a una dirección web inexistente.

## 9. Puntos por verificar antes de declarar estable esta documentación

- Confirmar en pruebas la secuencia completa de umbrales en equipos con distintos estados de batería.
- Verificar el comportamiento cuando la hibernación no está disponible o requiere autorización.
- Confirmar que las instrucciones de instalación y desinstalación coinciden con la versión publicada.
- Añadir capturas reales de la versión pública.
- Revisar si los atajos de desarrollo deben mantenerse en una versión destinada a usuarios finales.
