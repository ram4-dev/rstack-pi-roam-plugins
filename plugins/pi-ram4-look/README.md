# RAM4 look

Viste todo Pi con la identidad de RAM4: sus íconos, sus tipografías, sus movimientos, siete paletas y el collie mini, que cuenta en qué anda el agente.

- **Paletas.** Siete, cada una completa en claro y en oscuro: RAM4, Medianoche, Brasa (cálida), Bosque, Arcade, Tinta y la original de Pi. Cada persona elige la suya en sus Preferencias, debajo de Tema, o con el comando Paleta. Ningún fondo oscuro es negro puro: son grises muy oscuros con un poco del color de su paleta. Los errores siguen en rojo en todas. El logo y el collie no cambian de color: es regla de la marca.
- **Un solo bloque.** El color va pleno en un lugar: donde estás, en la barra. Lo que queda al costado de la vista principal tiene un fondo apenas distinto.
- **Tipografía.** Rubik para leer, Rubik cursiva para títulos y botones, JetBrains Mono para código, horas y etiquetas. Vienen con el plugin: no se le pide nada a otro sitio.
- **Íconos.** Todos los que usa Pi, dibujados de nuevo con la receta de la marca: una forma gruesa y un detalle a mano. También los que Pi y los plugins dibujan en su código; el que elegís para un captain toma la misma receta. Siguen como son los logos de otras marcas (los proveedores de modelos, Radius) y el nombre de Pi en su intro.
- **Código.** En el marco terminal, oscuro en los dos temas.
- **El mini.** Camina mientras el agente trabaja, duerme cuando un subagente para, queda patas arriba si la sesión falló y olfatea donde no hay nada. Siempre a tamaño entero, y sin fondo: en oscuro lleva un borde claro que sigue su silueta.
- **El inicio.** El logo, la pregunta y el campo; al pie, colinas de ASCII por donde pasea el mini. Siguen mientras escribís, hasta que mandás el primer mensaje.
- **El chat.** Los números, Compartir y los botones de respuestas viejas esperan a que acerques el mouse o el teclado. En un celular están siempre, más tenues. Los números aparecen solos cuando el contexto está por llenarse.
- **Los controles.** Botones, listas, menús, interruptores, campos, etiquetas de estado, ventanas y cargas. El trazo a mano es «elegido»: va debajo de la pestaña, la opción o el segmento en uso. Los píxeles que corren son «trabajando».
- **El acento.** En la paleta RAM4, el rojo dice lo que te espera y nada más: el correo sin leer y el punto de la bandeja de entrada. «Te espera» sigue amarillo; «Falló» y borrar, coral. Las otras paletas usan su color de acción.
- **Esquinas.** Todas rectas. Redondo queda solo lo que lo es por lo que es: el botón de opción, los avatares y los puntos.
- **Los pedidos.** Cuando un agente pide permiso, la tarjeta no lleva ícono y dice que te espera.
- **Movimiento.** Poco y rápido: lo que se usa todo el día responde al instante, y solo lo raro tiene su escena. Mientras el agente trabaja corren píxeles por el borde del mensaje, y cuando termina el mini festeja. Con "reducir movimiento" en el sistema, todo queda quieto, también las colinas.

Vale para todas las personas de ese Pi; la paleta, para cada una. Al apagarlo en Plugins, vuelve el aspecto original. Lo único que guarda es la paleta de cada persona.

## Cómo está hecho

- `palettes.ts` tiene los colores de cada paleta, y nada más los tiene. Para sumar una: su nombre en `PALETTES`, sus colores en `COLORS` y su título en `messages.ts`. `npm test` dice si algún texto no se lee.
- `colors.module.css` pone la paleta sobre los tokens de color de Elanor, así que alcanza también a otros plugins que los usen. Los que tienen colores propios (los tonos de Workspaces) los conservan. Los widgets tampoco cambian: cada uno trae su página.
- `look.module.css` toca lo que no es un token. Nombra las piezas por el comienzo de sus clases (`button-module_root__`) o por sus marcas `data-`. Si una versión de Pi cambia una, ese detalle vuelve al de Pi y lo demás sigue.
- `accent`, en `palettes.ts`, es ese color: se cambia ahí, y otra paleta puede tener el suyo. En la página es `--ram4-accent`; un plugin lo usa con su color de siempre de respaldo.
- `--ram4-corner`, en `colors.module.css`, es el radio de todas las esquinas: se cambia ahí y nada más. Un plugin lo sigue si usa los tokens `--semantic-dimension-radius-small`, `-medium` o `-large`.
- `components.module.css` viste los controles. Todas sus reglas son `:where()`: le ganan a Elanor, que está en una capa, y ceden ante cualquier clase de Pi o de un plugin. Si tu plugin dibuja sus propias opciones en una lista de Elanor, poné `data-ram4-word` en la palabra que lleva el trazo.
- `icons.module.css` y `assets/icons.svg` los escribe `node scripts/icons.mjs`, donde están los dibujos. Pi no le pone nombre a sus íconos, así que cada uno se reconoce por su trazado. `npm run audit` recorre el código de Pi y de los plugins de al lado y dice si falta alguno: conviene correrlo al actualizar Pi.
- `ascii.ts` dibuja las colinas y `start-scene.tsx` las pone al pie del inicio, con las líneas que entren debajo del campo. La curva `--ram4-spring` es un resorte de [Motion](https://motion.dev) pasado a CSS: el plugin no carga ninguna librería.
- `assets/wordmark-*` son el logo a color y a una tinta. En las paletas que no son azules va a una tinta.
- Pi rechaza un plugin con direcciones `data:` en su CSS: las imágenes van en `assets/`.
- `server.ts` pone la paleta antes del primer dibujo, para que la página no parpadee al cargar.

## Desarrollo

Necesita Node 26.15.1 o posterior y un Pi Roam instalado. La carpeta madre del clon no puede contener esa instalación.

```sh
npm ci --ignore-scripts
npm run link-pi -- ~/.local/share/pi/install/current
npm run check && npm test && npm run audit
CHROMIUM_BIN=/ruta/a/chromium npm run test:browser
```

`PI_ROAM_SHOTS` dice dónde van las capturas.

## Licencias

El código es MIT, como el repo. **El logo, el collie y el mini (`assets/*.png`, `assets/*.webp`) son la marca de RAM4 y no están bajo esa licencia.** Rubik y JetBrains Mono son OFL (`assets/fonts/LICENSE-*`).
