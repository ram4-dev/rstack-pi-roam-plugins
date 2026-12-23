# Side full screen

Un botón al final de las pestañas de todo lo que se abre al costado del chat (PRs, widgets, documentos, pizarras, archivos, cambios, terminales y lo de cualquier otro plugin): le da toda la pantalla, menos la barra izquierda, y vuelve.

- Vuelven también **Escape** y **Atrás**. En una terminal, Escape es de su programa; dentro de un widget las teclas son suyas: ahí, el botón o Atrás.
- Nada se dibuja de nuevo: un widget no se recarga, una terminal no se corta y el chat conserva su borrador y su lugar. Recargar la página conserva el modo.
- En un captain cubre también su panel derecho, igual que el botón de un issue.
- En celular no aparece: ahí cada vista ya ocupa todo.

## Cómo está hecho

Pi ya tiene el acto, el comando **Zoom pane** (`pi.layout.zoom`, `mod+;` `z`), que agranda el panel con foco, sin desmontar los otros, y lo guarda con la sesión. No tiene botón, ni un lugar para que un plugin ponga uno en la cabecera de un panel: `SessionParts` solo agrega vistas enteras o ítems de la cabecera de la sesión, y `PaneTabBar` se reemplaza entera, sin recibir la original ni el zoom entre sus acciones. Así que el plugin agrega su botón al final de cada franja de pestañas (`[data-pane-tabs]`) y corre ese mismo comando. Si una versión de Pi cambia esas marcas, el botón deja de aparecer y nada más se rompe.

Un plugin con un botón propio puede esconderlo mientras este está: `html[data-side-fullscreen]`.

## Desarrollo

Necesita Node 26.15.1 o posterior y un Pi Roam instalado. La carpeta madre del clon no puede contener esa instalación.

```sh
npm ci --ignore-scripts
npm run link-pi -- ~/.local/share/pi/install/current
npm run check
CHROMIUM_BIN=/ruta/a/chromium npm run test:browser
```

`CAPTAINS=/ruta/a/pi-captains` y `GITHUB_PRS=/ruta/a/pi-github-prs` suman las pruebas con esos plugins. `PI_ROAM_SHOTS` dice dónde van las capturas.

## Instalar

`pi-roam plugin install <carpeta>`, y `pi-roam apply`. No guarda nada propio.
