# NEXUS BATTERY GUARD

Extensión independiente para Cinnamon que monitoriza el estado de la batería y proporciona alertas inteligentes, notificaciones y protección ante niveles críticos de carga.

## Características

- Monitorización de batería mediante UPower.
- Detección de alimentación externa.
- Notificación personalizada al 30%.
- Alertas sonoras de batería baja y crítica.
- Cuenta regresiva de 60 segundos para solicitar la hibernación al alcanzar el nivel crítico configurado.
- Opción para cancelar la cuenta regresiva.
- Detección de suspensión y reanudación del sistema.
- Atajos de teclado para pruebas de desarrollo.

## Compatibilidad

- Cinnamon 6.8.

## Instalación de desarrollo

Clona el repositorio y ejecuta estos comandos:

    chmod +x install-dev.sh
    ./install-dev.sh

Después, activa NEXUS BATTERY GUARD desde la configuración de extensiones de Cinnamon.

## Atajos de desarrollo

| Atajo | Función |
|---|---|
| Super + Alt + Shift + B | Prueba de notificación del 30% |
| Super + Alt + Shift + 2 | Prueba de batería baja |
| Super + Alt + Shift + 7 | Prueba de batería crítica |
| Super + Alt + Shift + 5 | Simulación de cuenta regresiva |
| Super + Alt + Shift + H | Prueba de hibernación real |

**Importante:** el atajo H provoca una hibernación real del equipo.

## Proyecto independiente

NEXUS BATTERY GUARD es un proyecto independiente y no depende de NEXUS POWER MENU.

## Licencia

Este proyecto se distribuye bajo la licencia GNU General Public License v3.0.

Consulta el archivo LICENSE incluido en este repositorio.
