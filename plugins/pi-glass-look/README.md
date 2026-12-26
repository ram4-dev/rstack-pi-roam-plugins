# Glass look

Viste todo Pi de vidrio. Lo que flota (menús, ventanas, el campo de escribir) deja ver lo que tiene detrás, doblado en el canto y esmerilado adentro. Lo que se lee va siempre sobre algo firme. Azul: dónde estás y lo que se aprieta. Rojo: lo que te espera, y nada más.

**Viene apagado**: se enciende en Plugins. Vale para todas las personas de ese Pi.

## El ajuste

En tus Preferencias, debajo de Tema, **Vidrio**:

- **Automático**, el de fábrica. Si al deslizar un chat la página no llega, el campo de escribir pasa a ser firme y ya no cambia hasta que recargues. En un chat con código pasa antes, porque es lo más pesado de deslizar. Los menús y las ventanas siguen siendo de vidrio.
- **Completo**. Todo el vidrio, siempre.
- **Sin transparencia**. Las mismas formas, firmes.

Si en tu sistema pediste menos transparencia o más contraste, no hay vidrio, diga lo que diga el ajuste. Con menos movimiento, nada rebota.

## Qué se ve distinto en cada navegador

Solo Chrome, Edge y los demás basados en Chromium doblan la luz en el canto. Safari y Firefox lo muestran esmerilado, sin esa curva.

## Con RAM4 look

Encendidos los dos, se ve este. Quedan de RAM4 los íconos, el inicio y el collie mini; elegir otra paleta no cambia nada mientras tanto. Al apagarlo, RAM4 vuelve como estaba, sin recargar.

## Cómo está hecho

- `tokens.module.css` pone los colores sobre los tokens de Elanor, así que alcanza a los plugins que los usen. `npm test` dice si algún texto no se lee, también sobre el vidrio con cualquier color detrás.
- `pieces.module.css` viste las piezas. Las nombra por sus marcas `data-` y sus roles, nunca por clases: si una versión de Pi cambia una, ese detalle vuelve al de Pi y lo demás sigue.
- `air.module.css` pone el aire: una sola escala de cinco pasos para todo Pi. Lo resaltado nunca llega al borde de su pieza ni a lo de al lado; una esquina adentro de otra lleva el radio de afuera menos el aire. En el celular cada control tiene 44 px para el dedo, aunque se vea más chico. `test/crowded.browser.ts` lo mide en un Pi lleno.
- `lens.ts` calcula la lente de cada pieza desde su forma, como un filtro SVG. El texto nunca pasa por el filtro. La idea de calcularla y no estirar una imagen es de [shuding/liquid-glass](https://github.com/shuding/liquid-glass) (MIT); el código es propio.
- `place-glass.ts` encuentra las piezas, les pone la lente y al apagar deja la página como estaba.
- `budget.ts` decide cuándo Automático baja un escalón.
- La barra y los paneles no miran lo que tienen detrás: no pasa nada por ahí, y eran casi todo el costo.

## Desarrollo

Necesita Node 26.15.1 o posterior y un Pi Roam instalado. La carpeta madre del clon no puede contener esa instalación.

```sh
npm ci --ignore-scripts
npm run link-pi -- ~/.local/share/pi/install/current
npm run check && npm test
CHROMIUM_BIN=/ruta/a/chromium npm run test:browser
```

`PI_ROAM_SHOTS` dice dónde van las capturas.

## Licencias

El código es MIT, como el repo. La letra es Inter, OFL (`assets/fonts/LICENSE-Inter`); en una Mac o un iPhone se usa la del sistema.
