# Automations

Mensajes y sesiones que arrancan solos en Pi Roam, a la hora que elijas, para vos o para un collie.

## Uso

- **Entrar:** **Automatizaciones** en la barra abre la lista. Cada una que tocás se abre en una pestaña al lado; en el celular ocupa la pantalla.
- **Crear:** **+** entre las pestañas o en el panel de un collie. Elegís cuándo y qué hace; el formulario lo dice en palabras y muestra las próximas tres ejecuciones.
- **Cuándo:** una vez, cada tanto, por días y hora, o cron. Como mínimo cada 5 minutos.
- **Qué hace:** manda un mensaje a un collie o a una sesión, o abre una sesión nueva con un encargo.
- **Probar ahora** la corre en el momento. El interruptor la pausa. **Pausar todas** frena todo el Pi.
- **Al abrirla** ves lo que sigue y las últimas ejecuciones: cuándo tocaba, cuándo corrió, cómo terminó y la sesión.
- **Sin guardar:** lo que escribiste queda aunque cambies de pestaña o recargues; la pestaña lo marca con •. Cerrarla pregunta.
- **Aviso en la barra:** `!` es que alguna se pausó sola, o falló y todavía no la abriste; `…`, que alguna espera lugar hace más de media hora.
- **Desde la lista:** al acercarte a una fila aparecen Probar ahora y Pausar o Reanudar.
- **Terminadas:** las que ya no van a correr se pliegan al final de la lista. Se borran todas juntas o de a una.
- **La sección muestra las del lugar actual** y las de más abajo. Desde Root, todas.

El collie tiene sus propias herramientas (`list_automations`, `save_automation`, `remove_automation`). Pedile «despertate cada 2 horas y mirá el CI» y la crea.

## Qué pasa si…

| Caso | Qué hace |
| --- | --- |
| Pi estaba apagado a esa hora | Corre una sola vez al volver, o se saltea si lo elegiste |
| La anterior sigue corriendo | Se saltea y queda anotado, o espera si lo elegiste. Espera una sola |
| No hay lugar en la máquina | Espera su turno. A la media hora te avisa una vez, y a las 24 horas falla |
| Falla 3 veces seguidas | Se pausa y te avisa |
| Quien la creó perdió el permiso, o el lugar o el destino está archivado | Se pausa y te avisa |
| La pausás o pausás todas | Lo que venció mientras tanto no se recupera, y lo que esperaba máquina sale de la cola |
| Cambia la hora | La hora que no existe corre apenas cambia el reloj; la repetida, una vez |

Los avisos llegan a la bandeja de entrada. **Avisarme cuando termina** agrega uno por ejecución.

**Lugar en la máquina.** Para abrir una sesión decide el Balancer, si está configurado: si no hay, espera en su cola con las de los collies y los agentes. Para despertar a un agente se mira la memoria del equipo donde corre Pi: hacen falta 250 MB libres. La CPU no frena un mensaje.

## Permisos

- Corre con los permisos de quien la creó, comprobados antes de cada ejecución.
- Una persona puede cambiar la de otra solo si ella también puede hacer lo que la automatización hace.
- La de un collie despierta solo a ese collie o a su rebaño, y él cambia solo las que creó. Si abre una sesión, vale el tamaño de su rebaño.
- El mensaje llega con el nombre de la automatización, nunca como de una persona.

## Si copiás o restaurás el Pi

El Pi restaurado o copiado no ejecuta nada hasta que toques **Que corran acá**. **El Pi original no se entera y sigue ejecutando**: apagalo o pausá todas ahí antes de confirmar. No se detecta el clon de un disco entero que conserve el identificador de la máquina.

## Ajustes

En la cosa **Automations** de Root, solo para personas: el tiempo mínimo entre ejecuciones (nunca menos de 5 minutos; se comprueba al guardar) y los fallos seguidos hasta pausarse.

## Límites

- No hay máximo de automatizaciones ni de ejecuciones por día.
- Cada ejecución que abre una sesión deja una sesión: hay que archivarlas.
- Se guardan las últimas 50 ejecuciones de cada una.
- El encabezado del celular dice «Automations» también en español: es el nombre de la cosa. Se cambia con **Renombrar**.

## Instalar

```sh
pi-roam plugin install ./pi-automations
```

No necesita `npm install`. Collies y Balancer son opcionales; para que se integren hacen falta sus versiones con `ram4.automations` en el CHANGELOG.

**Si usás `pi-recordatorios`,** pasa a mano los pendientes como «Una vez» y recién después quitá ese plugin y sus timers: si quedan los dos, el recordatorio llega dos veces.

## Desarrollo

Con Node 26.15.1 o posterior, y Collies y Balancer al lado (`../pi-captains`, `../pi-balancer`) o en `CAPTAINS_DIR` y `BALANCER_DIR`:

```sh
npm install --ignore-scripts
npm run check
npm test
CHROMIUM_BIN=/ruta/a/chromium npm run test:browser   # WORKSPACES_DIR suma el caso con Workspaces
```

Cómo está hecho y por qué: [DESIGN.md](DESIGN.md).
