# Workspaces

Separa un Pi en workspaces, cada uno con sus captains, proyectos, sesiones, Working y Archivo. Se cambian desde el pie de la barra lateral.

## Uso

- **El por defecto:** «Principal», el primero, está desde que se instala. Es Root: muestra lo que no está en otro workspace, y lo que se crea ahí queda en Root. Su nombre, ícono y color se cambian como los demás; no se archiva ni se elimina.
- **Cambiar:** toca el ícono de un workspace. El actual muestra su nombre. Los que no entran están en **⋯**, que dice cuántos son. También con ⌘K, **Cambiar de workspace…**.
- **Marcas:** `!` es que algo falló; un número, cuántas cosas te esperan (una pregunta en la bandeja o una respuesta sin leer); un anillo que gira, que algo trabaja. El nombre de cada ícono lo dice en palabras.
- **⋯:** crear, editar nombre, ícono y color, personas y ajustes, archivar, restaurar y eliminar.
- **Lo que ya existe:** queda en el por defecto. Mover es opcional: **⋯ → Mover a «…» lo que está en «Principal»**. Los captains van con su tripulación y lo que trabaja sigue.
- **Mover una cosa:** **Mover a otro workspace…**, en el menú ⋯ de su fila; también de vuelta al por defecto.

Pi recuerda el último workspace por persona y dispositivo. Un enlace a una sesión abre su workspace.

## Reglas

- El por defecto lo ve quien tiene acceso a Root, y lo edita quien es Editor de Root.
- Cada workspace es un lugar de Pi: tiene sus personas, permisos, máquinas, modelos e instrucciones, y hereda los de Root.
- Crea, archiva y elimina quien es Editor de Root o del lugar «Workspaces». Editor de un workspace lo edita. Quien solo entra en uno no ve los demás.
- Se elimina solo vacío, contando lo archivado y lo privado de otras personas.
- Al archivar uno, lo que trabaja queda en pausa. Restaurado, cada sesión sigue cuando la abres o recibe un mensaje.

## Límites

- Con los Ajustes globales abiertos, la barra muestra Root. Al cerrarlos vuelve al workspace.
- El lugar «Workspaces» no se muestra en el árbol de Root, así nadie lo elimina desde ahí con todo lo que tiene. Pi no deja bloquearlo del todo: un agente con permiso todavía puede eliminarlo.
- En el por defecto, **Más** del Archivo puede no agregar nada a la vista: esa página era de otros workspaces.

## Instalar

```sh
git clone https://github.com/ram4-dev/rstack-pi-roam-plugins
pi-roam plugin install ./rstack-pi-roam-plugins/plugins/pi-workspaces
```

No necesita `npm install`. Al quitarlo, los datos quedan: Pi muestra todo desde Root y, al reinstalarlo, los workspaces vuelven.

## Desarrollo

Con Node 26.15.1 o posterior y un Pi Roam instalado fuera de la carpeta madre de este repo:

```sh
npm ci --ignore-scripts
npm run link-pi -- ~/.local/share/pi/install/current
npm run check
npm test                # con los plugins reales de al lado: pi-captains, pi-working-sessions, pi-balancer y pi-roam-mobile,
                        # o CAPTAINS_DIR, WORKING_DIR, BALANCER_DIR, MOBILE_DIR y SIDE_DIR; sin ellos, esos casos se saltan
npm run test:browser    # CHROMIUM_BIN y PI_ROAM_SHOTS; un nombre como argumento corre solo esos casos
```

Cómo está hecho y por qué: `docs/diseno.md`.
