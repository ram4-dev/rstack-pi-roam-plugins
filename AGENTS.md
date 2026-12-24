# Reglas del repo

Este repo es la fuente de los plugins. El Pi que los usa los instala desde `main`.

Cómo preparar el entorno: [CONTRIBUTING.md](CONTRIBUTING.md).

- **Todo cambio entra por PR.** No edites la copia instalada en un Pi: la próxima actualización la pisa.
- **Trabajá en un clon propio**, en una rama por cambio.
- **Un cambio que se nota** lleva su línea en el `CHANGELOG.md` del plugin y, si hace falta, su README.
- **Si cambia lo que se guarda**, sumá una versión con su migración y una prueba que abra lo viejo.
- **El repo es público:** nada de claves, IPs, correos ni nombres de máquinas reales, tampoco en los tests.
- **Antes de la PR:** `pi-roam plugin check .` en la raíz, y `npm run check` y `npm test` en el plugin que tocaste. El CI corre solo el primero.
- **Después del merge**, el dueño actualiza su Pi desde Plugins, o con `pi-roam plugin update git:github.com/ram4-dev/rstack-pi-roam-plugins`.
