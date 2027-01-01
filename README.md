# NEXUS BATTERY GUARD

**Protege tu trabajo cuando la batería de tu portátil está por agotarse.** 💚

NEXUS BATTERY GUARD es una extensión para el escritorio **Cinnamon** de Linux. Vigila el nivel de batería y muestra avisos cuando queda poca carga. Cuando llega al nivel crítico configurado en esta versión, inicia una cuenta regresiva antes de solicitar la hibernación.

> **¿Solo quieres usarlo?** La página web con una guía visual y una instalación más sencilla está prevista para una próxima etapa. Todavía no está publicada. Mientras tanto, puedes instalarlo siguiendo los pasos de esta página.

## ¿Qué hace?

- Vigila el porcentaje de batería mediante UPower.
- Detecta si el portátil está usando la batería o está conectado a la corriente.
- Muestra un aviso al llegar al 30%.
- Presenta alertas visuales y sonoras en niveles bajos y críticos.
- Al llegar al 5%, inicia una cuenta regresiva real de **60 segundos** antes de solicitar la hibernación.
- Permite cancelar la cuenta regresiva.
- Controla los cambios de suspensión e hibernación para cerrar avisos antiguos al reanudar el equipo.

**Importante:** NEXUS solicita la hibernación; que el equipo pueda hibernar depende de la configuración y las capacidades del propio sistema. No todos los equipos tienen la hibernación disponible.

## Requisitos

- Linux con el escritorio **Cinnamon 6.8**.
- Servicio **UPower** disponible.
- Para escuchar las alertas: `paplay`. Si no está instalado, las alertas visuales pueden seguir funcionando sin sonido.
- Hibernación configurada y permitida por el sistema para poder utilizar esa función.

## Instalación

Por ahora, la instalación se realiza desde una terminal.

1. Abre una terminal.
2. Copia y ejecuta estos comandos, uno por uno:

```bash
git clone https://github.com/Sameiflovi/NEXUS-BATTERY-GUARD.git
cd NEXUS-BATTERY-GUARD
bash install-dev.sh
```

3. Cuando termine el instalador, abre **Configuración del sistema → Extensiones**.
4. Busca **NEXUS BATTERY GUARD** y actívala. Si ya estaba activada, desactívala y vuelve a activarla para cargar los archivos nuevos.

El instalador comprueba los archivos necesarios, revisa algunas dependencias y muestra si el sistema informa que la hibernación está disponible.

### ¿No se escuchan las alertas?

En Linux Mint y sistemas basados en Ubuntu puedes instalar la herramienta de sonido con:

```bash
sudo apt install pulseaudio-utils
```

Después, vuelve a activar la extensión.

## Niveles de batería

| Nivel | Comportamiento |
|---|---|
| 30% | Notificación de batería baja |
| 20%, 10%, 7% y 6% | Alertas de batería baja o crítica |
| 5% | Alerta crítica y cuenta regresiva real de 60 segundos |

Si conectas el cargador, la cuenta regresiva real se cancela. También puedes cancelarla desde la ventana de aviso.

## Pruebas de desarrollo

La versión actual incluye atajos de teclado destinados a probar las alertas. No son necesarios para el uso normal.

| Atajo | Acción |
|---|---|
| `Super + Alt + Shift + B` | Simula el aviso del 30% |
| `Super + Alt + Shift + 2` | Simula la alerta del 20% |
| `Super + Alt + Shift + 7` | Simula la alerta del 7% |
| `Super + Alt + Shift + 5` | Simula la alerta del 5% y una cuenta regresiva de prueba de 5 segundos |
| `Super + Alt + Shift + H` | Inicia una prueba que puede hibernar realmente el equipo tras 60 segundos |

<blockquote>
**⚠️ Atención:** no uses el atajo `Super + Alt + Shift + H` como una simulación inocua. Inicia una cuenta regresiva de hibernación real. Guarda tu trabajo antes de probarlo.
</blockquote>

## Solución de problemas

**La extensión no aparece en Cinnamon**
- Comprueba que el instalador terminó correctamente.
- Revisa que estás usando Cinnamon 6.8.
- Abre la aplicación de Extensiones y vuelve a cargar la extensión.

**Hay alertas visuales, pero no sonido**
- Instala `pulseaudio-utils`.
- Comprueba que `paplay` esté disponible.

**El equipo no hiberna**
- Comprueba primero si tu sistema permite la hibernación.
- La extensión no puede habilitar por sí sola una función que el sistema operativo o el equipo no admiten.

## Desinstalación

Puedes retirar la extensión desde la aplicación **Extensiones** de Cinnamon. Después, elimina sus archivos de usuario con:

```bash
rm -rf "$HOME/.local/share/cinnamon/extensions/nexus-battery-guard@sameiflovi"
rm -rf "$HOME/.local/share/nexus-battery-guard"
```

Estos comandos eliminan la extensión instalada y sus sonidos de usuario. No eliminan el repositorio que clonaste ni tus otros archivos.

## Proyecto independiente

NEXUS BATTERY GUARD es un proyecto independiente. No depende de NEXUS POWER MENU.

## Licencia

Este proyecto se distribuye bajo **GNU General Public License v3.0**. Consulta el archivo [LICENSE](LICENSE).
