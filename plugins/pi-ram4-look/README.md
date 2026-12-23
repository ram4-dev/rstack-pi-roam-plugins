# RAM4 look

Viste todo Pi con la identidad de RAM4: sus dos temas, sus tipografías, sus movimientos y el collie mini, que cuenta en qué anda el agente.

- **Color.** El tema claro y el oscuro del sistema de marca. Siguen la preferencia Tema de cada persona (Sistema, Claro, Oscuro). El azul es la acción y el rosa el detalle. Los errores siguen en rojo: la marca no tiene un color para eso.
- **Tipografía.** Rubik para leer, Rubik cursiva para los títulos y JetBrains Mono para código. Vienen con el plugin: no se le pide nada a otro sitio.
- **El mini.** Camina mientras el agente trabaja, duerme cuando un subagente para, queda patas arriba si la sesión falló y olfatea donde no hay nada. Siempre a tamaño entero, y en oscuro sobre un panel claro.
- **El inicio.** El logo con el collie si la ventana tiene lugar para sus 200 px; si no, el mini.
- **El trazo.** Una línea a mano se dibuja debajo de la pregunta del inicio y de la pestaña activa.
- **Movimiento.** Menús y paneles entran con un rebote corto, el logo aparece por pasos, como píxeles, y los mensajes recién enviados entran desde abajo (al scrollear no se mueve nada). Cuando el agente termina, el mini festeja unos segundos al pie de la respuesta. Con "reducir movimiento" en el sistema, todo queda quieto.

Vale para todas las personas de ese Pi. Al apagarlo en Plugins, vuelve el aspecto original. No guarda nada.

## Cómo está hecho

- `colors.module.css` pisa los tokens de color de Elanor, así que alcanza también a otros plugins que los usen. Los que traen colores propios (GitHub PRs, los tonos de Workspaces) los conservan. Los widgets tampoco cambian: cada uno trae su página.
- `look.module.css` toca lo que no es un token. Nombra las piezas por el comienzo de sus clases (`button-module_root__`) o por sus marcas `data-`. Si una versión de Pi cambia una, ese detalle vuelve al de Pi y lo demás sigue.
- `server.ts` pone el fondo antes del primer dibujo, para que la página no parpadee en gris al cargar.

## Desarrollo

Necesita Node 26.15.1 o posterior y un Pi Roam instalado. La carpeta madre del clon no puede contener esa instalación.

```sh
npm ci --ignore-scripts
npm run link-pi -- ~/.local/share/pi/install/current
npm run check
CHROMIUM_BIN=/ruta/a/chromium npm run test:browser
```

`PI_ROAM_SHOTS` dice dónde van las capturas.

## Licencias

El código es MIT, como el repo. **El logo, el collie y el mini (`assets/*.png`, `assets/*.webp`) son la marca de RAM4 y no están bajo esa licencia.** Rubik y JetBrains Mono son OFL (`assets/fonts/LICENSE-*`).
