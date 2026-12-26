# Glass look

Viste todo Pi de vidrio. Lo que flota (menús, ventanas, el campo de escribir, la cabecera de un chat) deja ver lo que tiene detrás: esmerilado, con más luz y más color. Detrás de todo hay un fondo con cuatro luces suaves, y la barra y los paneles las dejan pasar. Azul: dónde estás y lo que se aprieta. Rojo: lo que te espera, y nada más.

**Viene apagado**: se enciende en Plugins. Vale para todas las personas de ese Pi.

## El ajuste

En tus Preferencias, debajo de Tema, **Vidrio**:

- **Automático**, el de fábrica. Si deslizar un chat se pone lento y sigue lento, el campo de escribir y la cabecera pasan a ser firmes; a los 20 segundos el vidrio vuelve. Si hizo falta sacarlo otra vez enseguida, descansa el doble. Un tirón suelto no cuenta, ni que el navegador dibuje menos cuadros para ahorrar batería. En un chat con código pasa antes, porque es lo más pesado de deslizar. Los menús y las ventanas siguen siendo de vidrio.
- **Completo**. Todo el vidrio, siempre.
- **Sin transparencia**. Las mismas formas, firmes, sobre un fondo liso.

Si en tu sistema pediste menos transparencia o más contraste, no hay vidrio, diga lo que diga el ajuste. Con menos movimiento, nada rebota.

## Qué se ve distinto en cada navegador

Solo Chrome, Edge y los demás basados en Chromium doblan la luz en el canto. En Safari y Firefox el grosor lo dice el canto: una línea clara donde entra la luz, una banda oscura y un resplandor adentro. En un iPhone el fondo no puede quedar fijo, así que el final del chat se funde en un color liso.

## Con RAM4 look

Encendidos los dos, se ve este. Quedan de RAM4 los íconos, el inicio y el collie mini; elegir otra paleta no cambia nada mientras tanto. Al apagarlo, RAM4 vuelve como estaba, sin recargar.

## Cómo está hecho

- `tokens.module.css` pone los colores sobre los tokens de Elanor, así que alcanza a los plugins que los usen. `npm test` dice si algún texto no se lee: sobre el vidrio con cualquier color detrás, y sobre las luces en cualquier punto de la ventana.
- **Qué tan fuerte es el fondo** es un solo número, `--glass-ambience`, en ese archivo: 0,6 es el de fábrica y 0, un fondo liso. `AMBIENCE=1.3 npm test` dice si con otro valor todo se sigue leyendo; hoy llega hasta 1,3.
- `pieces.module.css` viste las piezas. Las nombra por sus marcas `data-` y sus roles, nunca por clases: si una versión de Pi cambia una, ese detalle vuelve al de Pi y lo demás sigue.
- `air.module.css` pone el aire: una sola escala de cinco pasos para todo Pi. Lo resaltado nunca llega al borde de su pieza ni a lo de al lado; una esquina adentro de otra lleva el radio de afuera menos el aire. En el celular cada control tiene 44 px para el dedo, aunque se vea más chico. `test/crowded.browser.ts` lo mide en un Pi lleno.
- `lens.ts` calcula la lente de cada pieza desde su forma, como un filtro SVG. El texto nunca pasa por el filtro. La idea de calcularla y no estirar una imagen es de [shuding/liquid-glass](https://github.com/shuding/liquid-glass) (MIT); el código es propio.
- `place-glass.ts` encuentra las piezas, les pone la lente y al apagar deja la página como estaba.
- `--glass-gain` le da luz a lo que está detrás antes del tinte. El navegador la corta en blanco (en claro, en negro), así que se ve el doble de lo que pasa por detrás sin que el peor contraste cambie.
- `budget.ts` decide cuándo Automático baja un escalón y cuándo vuelve a subir.
- La barra y los paneles no llevan filtro: detrás solo tienen las luces, que no se mueven. Son translúcidos y se pintan una vez; con filtro eran casi todo el costo.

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
